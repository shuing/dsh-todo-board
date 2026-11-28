/**
 * Model-facing surface: system prompt section, approval gate (`tools/pre-execute`),
 * `todo_board` tool, `todo-board-planning` skill, `/todo` slash command, and
 * deterministic planning nudge (`agent/pre-step`).
 */

import { extname } from 'node:path'
import {
  MAX_PLAN_ITEMS,
  MEDIA_TYPE_BY_EXTENSION,
  MODES,
  PLAN_TEMPLATE,
  STATE_LABEL,
  TOOL_NAME,
  TOOL_OUTPUT_SCHEMA,
  TOOL_PARAMETERS,
  dirLabel,
  normalizeDir,
  normalizeSchedule,
  scheduleLabel,
  scheduleMs,
  serviceNamed,
} from './constants.js'
import { todoState, wouldCycle } from './ownership.js'
import { noticeMessage } from './dispatch.js'

const STAGED_MARKERS = [
  /(^|\n)\s*\d+[.、)]\s*\S/g,
  /(^|\n)\s*[-*•]\s+\S/g,
  /(^|\n)\s*第[一二三四五六七八九十\d]+步/g,
  /首先|其次|再次|然后|接着|最后/g,
  /阶段|步骤|流程|里程碑/g,
]

const APPROVAL_FREE_ACTIONS = ['list', 'done', 'reopen', 'note']

function planningSkillBody() {
  return [
    '# 用 TODO 板拆解和执行长任务',
    '',
    '这个板子按从上到下的顺序自动接续任务，每完成一条再取下一条。适合需要分多步、跨多轮、或者会换会话继续的工作。',
    '',
    '## 拆分粒度',
    '',
    '- 每条只交付一件事，一句话说清，能独立验收；不要把「写完整个模块并测试上线」塞进一条；',
    '- 3–8 步是常见区间。一步能做完的事不需要板子；二十步以上请分批，`add` 的 `items` 上限是 ' +
      MAX_PLAN_ITEMS + ' 条；',
    '- **每条都用 note 写清验收标准与前置条件**：note 会和标题一起发给执行它的会话，' +
      '是唯一能跨会话传递上下文的地方（面板上用户也能看到它）。',
    '',
    '## 怎么建（一次调用、一次审批）',
    '',
    '用一次 `action="add"`，把整份计划放进 `items`：',
    '',
    '```json',
    '{"action":"add","dir":"<工作目录>","items":[',
    '  {"title":"第一步…","note":"验收标准：…","mode":"resume"},',
    '  {"title":"第二步…","note":"验收标准：…","mode":"resume"}',
    ']}',
    '```',
    '',
    '- 一次调用 = 一次审批框，框里会列出每一步的标题供用户过目；',
    '- **任意一条不合法，整批都不会写入**，修好再交一次；',
    '- 先给用户看拆分结果、得到确认，再调用 —— 别把「先写板子再解释」当成默认流程。',
    '',
    '## 怎么把后续步骤放进一个新会话',
    '',
    '在 `items` 里给某一条填 `"mode":"newSession"`，再给后面的条目填 `"parent":<它的下标>`，' +
      '它们就会被带走，在那个新会话里按顺序执行：',
    '',
    '```json',
    '{"action":"add","dir":"<工作目录>","items":[',
    '  {"title":"调研…","note":"…","mode":"resume"},',
    '  {"title":"开新会话做实现","note":"…","mode":"newSession"},',
    '  {"title":"实现主体","note":"…","mode":"resume","parent":1},',
    '  {"title":"补测试","note":"…","mode":"resume","parent":1}',
    ']}',
    '```',
    '',
    '- `parent` 只能指向**本批次里更靠前**的条目（0 起），不能指向自己或后面的条目；',
    '- 父条目是 `newSession` 时子条目跟着进新会话；父条目是别的模式时只作分组，子条目仍留在当前会话；',
    '- 用户之后在面板上拖动就能改归属 —— 你现在写死的只是起点。',
    '',
    '## 模式怎么选',
    '',
    '- `resume`：同一条会话连跑，上下文连续。**大部分步骤用它**；',
    '- `newSession`：这一步起一条新会话。适合「上下文已经很长、换个干净会话接着做」，' +
      '或者这一步之后的活会被别的步骤带偏；',
    '- `remind`：只建清单、由用户点面板 ▶ 或「一键启动队列」开始 —— 用户明确说「只列个清单」时用这个。' +
      '**读到 `remind` 时链条会停**：它是「先规划、暂不开始」的标记，所以它后面同会话的待办不会自动接着跑。',
    '',
    '## 建完之后',
    '',
    '1. 把这份列表复述给用户（标题 + 顺序即可，不要把 note 全文倒出来）；',
    '2. 用 `ask_user_question` 问一句，三个选项：',
    '   - `就按这个做（立刻开始）` —— 用户选它，就等于授权了第一步；',
    '   - `只建清单不开始` —— 不要派发，等用户自己点 ▶；',
    '   - `我再改改` —— 按用户说的改（`update` / `reorder` / `remove`），改完再问。',
    '3. 开始之后：每做完一条立刻 `action="done"`（左勾），再 `action="list"` 取同目录下一条继续，' +
      '不要停下来问用户 —— 这正是这个板子的用途。',
    '',
    '## 可粘贴给用户的模板',
    '',
    '```',
    PLAN_TEMPLATE,
    '```',
    '',
    '用户想主动让模型拆的时候，把上面这段（或 `/todo <目标>`）给他即可。',
  ].join('\n')
}

export function registerModelSurface({ ctx, store, dispatcher, logger }) {
  // ------------------------------------------- planning: deterministic nudge
  const planningNudged = new WeakSet()

  function looksStaged(text, thresholds) {
    const body = typeof text === 'string' ? text : ''
    const settings = thresholds === undefined ? store.board.settings : thresholds
    if (body.length < settings.minChars) return false
    let hits = 0
    for (const pattern of STAGED_MARKERS) {
      const matches = body.match(pattern)
      hits += matches === null ? 0 : matches.length
    }
    return hits >= settings.minEntries
  }

  function userTextOf(message) {
    if (message === null || typeof message !== 'object') return ''
    if (message.role !== 'user') return ''
    const source = message.source
    if (source !== undefined && source !== null && source.kind !== 'user') return ''
    if (!Array.isArray(message.content)) return ''
    let text = ''
    for (const block of message.content) {
      if (block !== null && typeof block === 'object' && block.type === 'text' && typeof block.text === 'string') {
        text += block.text + '\n'
      }
    }
    return text
  }

  ctx.on('agent/pre-step', (payload, next) => {
    try {
      const agent = payload === undefined || payload === null ? undefined : payload.agent
      const messages = payload === undefined || payload === null ? undefined : payload.messages
      if (agent === undefined || agent === null || !Array.isArray(messages) || messages.length === 0) {
        return next()
      }
      const settings = store.board.settings
      if (settings.nudge !== true) return next()
      if (planningNudged.has(agent)) return next()
      const header = agent.session === undefined || agent.session === null ? undefined : agent.session.header
      const dir = normalizeDir(header === undefined ? undefined : header.cwd)
      if (dir === '') return next()
      if (dispatcher.pendingInDir(dir).length > 0) return next()
      let staged = false
      for (const message of messages) {
        if (looksStaged(userTextOf(message), settings)) {
          staged = true
          break
        }
      }
      if (!staged) return next()
      planningNudged.add(agent)
      return Promise.resolve(next()).then((downstream) => {
        if (downstream === null || typeof downstream !== 'object' || downstream.kind !== 'enter') {
          return downstream
        }
        return {
          ...downstream,
          messages: [
            ...downstream.messages,
            noticeMessage(
              [{
                type: 'text',
                text:
                  '【TODO 板 · 规划提示】这条请求看起来不止一步。如果确实要分多步做：' +
                  '先用一句话问用户要不要用 TODO 板拆成步骤、按顺序执行（可以用 ask_user_question 给出' +
                  '「拆成步骤并开始」「不用，直接做」两个选项），不要闷头开干。' +
                  '本轮已经问过或用户说不用，就不要再提。',
              }],
              'TODO 板规划提示',
            ),
          ],
        }
      })
    } catch (err) {
      logger.log('error', 'todo-board: 规划提示失败', err)
      return next()
    }
  })

  // -------------------------------------------------------- prompt section
  ctx.inject(['systemPrompt'], (promptCtx) => {
    const prompt = promptCtx.get('systemPrompt')
    if (prompt === undefined) return
    promptCtx.effect(
      () =>
        prompt.section({
          name: 'todo-board',
          order: 150,
          text: [
            '## TODO 板（跨会话待办）',
            '用户维护着一个按工作目录/会话归属组织的待办板，你可以用 `' + TOOL_NAME + '` 工具读写它。',
            '- 列表**从上到下就是执行顺序**（用户可拖动调整）；你应按这个顺序取任务。',
            '- 每完成一项工作，立刻用 `' + TOOL_NAME + '` action="done" 把对应待办标记为「AI 已完成」（左勾）。',
            '- 完成一项后，用 `' + TOOL_NAME + '` action="list" 查看**当前工作目录**下是否还有未完成待办；如果有，继续执行**列表最上面**那一条，不要停下来等待用户。',
            '- 你只能勾左勾（AI 已完成）；右勾（已验收）由用户自己勾，永远不要代勾。',
            '- 待办可以带**定时时间**（本地 `YYYY-MM-DDTHH:mm`）：带定时且还没到点的待办**先别做**，到点后 DSH 会自动派发它；你可以用 action="schedule" 给某条待办设置或取消时间。',
            '- 待办也可以带**图片**：面板上可直接附图；你用 action="add" 时传 `images`（主机上图片文件的绝对路径）即可，派发时这些图会作为真正的图片发给你。列表里会标注图片张数。',
            '- 如果用户给的任务不在待办板上，也可以先 action="add" 记一条再动手（新条目会被追加到最底下）。',
            '- 你也可以改板子：action="update" 改标题/模式/目录/备注/父容器（parentId），action="reorder" 传 `ids` 重排**同一个目录内**的顺序，action="dispatch" 立即派发一条尚未派发的待办，action="remove" 删除一条待办（其子条目会自动上提重挂）。',
            '- **除 list / done / reopen / note 外，所有写操作都会先弹给用户审批**（这是用户明确要求的）。被拒绝就停手，把情况告诉用户，不要换个说法反复重试同一件事。',
            '- **用户给的是多阶段/长任务时，先问一句再动手**：如果这件事明显要分几步做，而**当前目录下还没有**待办，先用一句话（或 ask_user_question）问用户：要不要用 TODO 板把它拆成步骤、按顺序执行？不要闷头开干。要拆就用一次 action="add" 的 `items` 把整份计划写进去（一次审批），每条 note 写清验收标准。',
            '- **当前目录下已经有待办时，不要再问**：直接按上面的顺序继续做即可。',
            '- **续跑按归属走，不按目录走**：每条待办属于一条会话（`runIn`），只会被那条会话接走；' +
              '同目录的另一条会话不会顺手把你的活干了。子条目（`parent`）归到父容器开的那个会话去。',
            '- **`remind` 是链条断点**：列表里读到 `remind` 就停下，不要越过它继续往下执行 —— ' +
              '它表示用户想先把计划摆出来、还没开始。',
          ].join('\n'),
        }),
      'dsh-todo-board: prompt section',
    )
  })

  // ----------------------------------------------------------- approval gate
  function approvalDetail(action, input) {
    const id = typeof input.id === 'string' ? input.id : ''
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    const where = title !== '' ? '「' + title + '」' : id !== '' ? '（id ' + id + '）' : ''
    if (action === 'add') {
      if (Array.isArray(input.items) && input.items.length > 0) {
        const titles = input.items.map((entry, at) => {
          const one = entry !== null && typeof entry === 'object' ? entry : {}
          const text = typeof one.title === 'string' ? one.title.trim() : ''
          return at + 1 + '. ' + (text === '' ? '(缺 title)' : text)
        })
        const modes = new Set()
        for (const entry of input.items) {
          const one = entry !== null && typeof entry === 'object' ? entry : {}
          if (typeof one.mode === 'string') modes.add(one.mode)
        }
        const auto = [...modes].some((mode) => mode !== 'remind')
        return (
          '新增计划（' + input.items.length + ' 步' +
          (auto ? '，含会自动派发的步骤' : '') + '）：\n' + titles.join('\n')
        )
      }
      const mode = typeof input.mode === 'string' ? input.mode : 'remind'
      return (
        '新增待办' + where + '，模式 ' + mode +
        (mode === 'remind' ? '' : '（这条会被自动派发执行）')
      )
    }
    if (action === 'note') return '改备注' + where
    if (action === 'schedule') {
      const at = typeof input.schedule === 'string' ? input.schedule.trim() : ''
      return at === '' ? '取消定时' + where : '设定时' + where + ' → ' + at
    }
    if (action === 'update') {
      const fields = []
      if (typeof input.title === 'string' && input.title.trim() !== '') fields.push('标题')
      if (typeof input.mode === 'string') fields.push('模式 ' + input.mode)
      if (typeof input.dir === 'string' && input.dir.trim() !== '') fields.push('目录 ' + input.dir.trim())
      if (typeof input.note === 'string') fields.push(input.note === '' ? '备注（清空）' : '备注')
      if (typeof input.parentId === 'string') {
        const trimmed = input.parentId.trim()
        if (trimmed === '') fields.push('归属（取消嵌套）')
        else {
          const parent = store.find(trimmed)
          fields.push('归属父容器 ' + (parent === undefined ? trimmed : '「' + parent.title + '」'))
        }
      }
      return '修改待办' + where + (fields.length === 0 ? '' : '：' + fields.join('、'))
    }
    if (action === 'reorder') {
      const ids = Array.isArray(input.ids) ? input.ids.filter((entry) => typeof entry === 'string') : []
      const top = ids.length === 0 ? undefined : store.find(ids[0])
      return (
        '调整待办顺序（' + ids.length + ' 条' +
        (top === undefined ? '' : '，最上面将是「' + top.title + '」') + '）'
      )
    }
    if (action === 'dispatch') {
      const todo = id === '' ? undefined : store.find(id)
      return '立即派发待办' + (todo === undefined ? where : '「' + todo.title + '」')
    }
    if (action === 'remove') {
      const todo = id === '' ? undefined : store.find(id)
      const kids =
        todo === undefined
          ? 0
          : store.board.todos.filter((row) => row.runIn.kind === 'after' && row.runIn.id === todo.id).length
      return (
        '删除待办' + (todo === undefined ? where : '「' + todo.title + '」') +
        (kids > 0 ? '（其下 ' + kids + ' 条子待办将自动上提重挂）' : '')
      )
    }
    return '执行 ' + action + where
  }

  function approvalPolicyOf(session) {
    if (session === undefined || session === null) return undefined
    try {
      const approval = serviceNamed(ctx, 'approval')
      if (approval === undefined || typeof approval.effectivePolicy !== 'function') return undefined
      const policy = approval.effectivePolicy(session)
      return policy === 'never' || policy === 'ask' ? policy : undefined
    } catch (err) {
      return undefined
    }
  }

  function presetSpecOf(presets, presetName) {
    if (typeof presets.resolve === 'function') {
      try {
        const spec = presets.resolve(presetName)
        return spec === undefined ? undefined : spec
      } catch (err) {
        return undefined
      }
    }
    if (typeof presets.specOf !== 'function') return undefined
    try {
      return presets.specOf(presetName)
    } catch (err) {
      return undefined
    }
  }

  function writeAlreadyUnrestricted(session) {
    if (approvalPolicyOf(session) !== 'never') return false
    try {
      const presets = serviceNamed(ctx, 'permissionPresets')
      if (presets === undefined || typeof presets.current !== 'function') return false
      const spec = presetSpecOf(presets, presets.current(session))
      if (spec === undefined || spec === null) return false
      return spec.sandbox === 'danger-full-access'
    } catch (err) {
      return false
    }
  }

  function noPromptsReason(action, input) {
    return (
      'AI 要修改待办板，但本会话的审批策略是 `never`：审批框被禁用，' +
      '需要审批的动作会被直接拒绝，所以这次写入没有发生（不是你点了拒绝）。' +
      '待办板由插件以宿主权限写盘，不经过 shell 沙箱，' +
      '因此在沙箱未放开完全文件访问时，审批是唯一的确认方式。' +
      '改用 `workspace-write` 预设、或把审批策略改回 `ask` 即可放行，' +
      '也可以直接在浮动面板里操作。本次尝试：' +
      approvalDetail(action, input)
    )
  }

  ctx.on('tools/pre-execute', (exec, next) => {
    if (exec === undefined || exec === null || exec.name !== TOOL_NAME) return next()
    const input = exec.arguments !== null && typeof exec.arguments === 'object' ? exec.arguments : {}
    const action = typeof input.action === 'string' ? input.action : 'list'
    if (APPROVAL_FREE_ACTIONS.indexOf(action) >= 0) return next()

    const agent = exec.agent
    const session = agent === undefined || agent === null ? undefined : agent.session

    if (writeAlreadyUnrestricted(session)) return next()
    if (approvalPolicyOf(session) === 'never') {
      return { kind: 'deny', reason: noPromptsReason(action, input) }
    }
    return { kind: 'ask', reason: 'AI 要修改待办板：' + approvalDetail(action, input) }
  })

  // ------------------------------------------------------------ model tool
  ctx.inject(['tools'], (toolsCtx) => {
    const tools = toolsCtx.get('tools')
    if (tools === undefined) return
    const definition = {
      name: TOOL_NAME,
      description:
        '读写跨会话 TODO 板。列表从上到下就是执行顺序（用户可拖动调整）。action=list 查看待办（默认当前工作目录），action=add 新增（追加到底部，可用 images 附主机上的图片文件），action=done 标记 AI 已完成（左勾），action=reopen 撤销左勾，action=note 更新备注，action=schedule 设置/取消定时执行时间，action=update 改标题/模式/目录/备注/父容器(parentId)，action=reorder 用 ids 重排同一目录内的顺序，action=dispatch 立即派发一条尚未派发的待办，action=remove 删除一条待办（子条目会自动上提重挂）。带 schedule 的待办到点后才会被派发。**除 list / done / reopen / note 外，所有写操作都会先弹给用户审批；被拒绝就停手，不要反复重试。** ' +
        '动作效果：done 只把该行标记为「AI 已完成」（翻转一个布尔），reopen 只撤销这个标记 —— 两者都不删除任何行、不改写标题或备注、不新建会话、不派发任务。',
      parameters: TOOL_PARAMETERS,
      output: {
        schema: TOOL_OUTPUT_SCHEMA,
        render: (_args, value) => [{ type: 'text', text: value.message }],
      },
      async execute(args, exec) {
        const input = args !== null && typeof args === 'object' ? args : {}
        const action = typeof input.action === 'string' ? input.action : 'list'
        const agent = exec === undefined || exec === null ? undefined : exec.agent
        const header = agent === undefined || agent === null ? undefined : agent.session.header
        const cwd = header !== undefined && typeof header.cwd === 'string' ? header.cwd : ''
        const live = store.liveSessions()

        if (action === 'add') {
          const requested =
            Array.isArray(input.items) && input.items.length > 0
              ? input.items
              : [{ title: input.title, note: input.note, mode: input.mode, schedule: input.schedule, images: input.images }]
          if (Array.isArray(input.items) && input.items.length > MAX_PLAN_ITEMS) {
            return {
              message:
                '一次最多创建 ' + MAX_PLAN_ITEMS + ' 条（收到 ' + input.items.length +
                ' 条）。请拆成两批：这样每次审批框里的计划都还是人读得完的。',
              todos: [],
            }
          }
          const dirPath = typeof input.dir === 'string' && input.dir !== '' ? input.dir : cwd

          const staged = []
          for (let at = 0; at < requested.length; at++) {
            const entry = requested[at] !== null && typeof requested[at] === 'object' ? requested[at] : {}
            const where = requested.length === 1 ? '' : '第 ' + (at + 1) + ' 条：'
            const title = typeof entry.title === 'string' ? entry.title.trim() : ''
            if (title === '') {
              return { message: where + 'add 需要提供 title，整批未创建（一条都没落库）。', todos: [] }
            }
            if (typeof entry.mode === 'string' && MODES.indexOf(entry.mode) < 0) {
              return {
                message: where + 'mode 只能是 ' + MODES.join(' / ') + '，整批未创建（一条都没落库）。',
                todos: [],
              }
            }
            const schedule = normalizeSchedule(entry.schedule)
            if (typeof entry.schedule === 'string' && entry.schedule.trim() !== '' && schedule === '') {
              return {
                message: where + 'schedule 格式无效，请用 YYYY-MM-DDTHH:mm（本地时间）；整批未创建（一条都没落库）。',
                todos: [],
              }
            }
            const imageEntries = []
            if (Array.isArray(entry.images) && entry.images.length > 0) {
              for (const path of entry.images) {
                if (typeof path !== 'string' || path.trim() === '') {
                  return { message: where + 'images 需要是图片文件的绝对路径数组；整批未创建（一条都没落库）。', todos: [] }
                }
                const trimmed = path.trim()
                const mediaType = MEDIA_TYPE_BY_EXTENSION[extname(trimmed).toLowerCase()]
                if (mediaType === undefined) {
                  return {
                    message:
                      where + '不支持的图片扩展名：' + trimmed +
                      '（支持 png / jpg / jpeg / webp / gif）；整批未创建（一条都没落库）。',
                    todos: [],
                  }
                }
                imageEntries.push({ path: trimmed, mediaType })
              }
            }
            let parentAt = -1
            if (entry.parent !== undefined && entry.parent !== null) {
              parentAt = typeof entry.parent === 'number' ? entry.parent : Number.NaN
              if (!Number.isInteger(parentAt) || parentAt < 0 || parentAt >= at) {
                return {
                  message:
                    where + 'parent 只能是本批次里更靠前的一条的下标（0 到 ' + (at - 1) +
                    ' 之间，不能指向自己或后面的条目）；整批未创建（一条都没落库）。',
                  todos: [],
                }
              }
            }
            staged.push({ title, schedule, imageEntries, parentAt, entry })
          }

          const admitted = []
          for (let at = 0; at < staged.length; at++) {
            const images = await store.admitImages(staged[at].imageEntries)
            if (images.ok === false) {
              return {
                message:
                  (staged.length === 1 ? '' : '第 ' + (at + 1) + ' 条：') + images.error +
                  '；整批未创建（一条都没落库）。',
                todos: [],
              }
            }
            admitted.push(images)
          }

          const created = []
          for (let at = 0; at < staged.length; at++) {
            const item = staged[at]
            const todo = store.normalize({
              title: item.title,
              dirPath,
              mode: typeof item.entry.mode === 'string' ? item.entry.mode : 'remind',
              note: typeof item.entry.note === 'string' ? item.entry.note : '',
              schedule: item.schedule,
              sourceSessionId: agent === undefined || agent === null ? '' : agent.id,
            })
            if (todo === null) {
              return { message: '无法创建这条待办。', todos: created.map((row) => store.toolTodo(row, live)) }
            }
            todo.images = admitted[at].images
            todo.order = store.nextOrder()
            store.board.todos.push(todo)
            store.board.seq += 1
            if (item.parentAt >= 0) todo.runIn = { kind: 'after', id: created[item.parentAt].id }
            created.push(todo)
          }
          if (created.length > 0) store.afterChange()

          if (created.length === 1) {
            const todo = created[0]
            return {
              message:
                '已新增待办「' + todo.title + '」（目录：' + (dirPath || '(未指定)') + '，模式：' +
                todo.mode +
                (todo.schedule === '' ? '' : '，定时：' + todo.schedule + '（' + scheduleLabel(todo.schedule) + '）') +
                (todo.images.length === 0 ? '' : '，图片：' + todo.images.length + ' 张') +
                '，追加到列表底部，id：' + todo.id + '）。',
              todos: [store.toolTodo(todo, live)],
            }
          }
          return {
            message:
              '已新增计划：' + created.length + ' 条，按顺序追加到列表底部（目录：' +
              (dirPath || '(未指定)') + '，模式：' + created[0].mode + '）。\n' +
              created.map((todo, at) => at + 1 + '. ' + todo.title + ' ｜ id=' + todo.id).join('\n') +
              '\n现在把这份列表复述给用户，然后按上面说的确认方式问一句是否开始。',
            todos: created.map((todo) => store.toolTodo(todo, live)),
          }
        }

        if (action === 'done' || action === 'reopen' || action === 'note' || action === 'schedule') {
          const id = typeof input.id === 'string' ? input.id : ''
          const todo = store.find(id)
          if (todo === undefined) return { message: '找不到 id 为 ' + (id || '(空)') + ' 的待办。', todos: [] }
          if (action === 'done') {
            todo.aiDone = true
            todo.dispatchedAt = 0
          } else if (action === 'reopen') {
            todo.aiDone = false
          } else if (action === 'schedule') {
            const next = normalizeSchedule(input.schedule)
            if (typeof input.schedule === 'string' && input.schedule.trim() !== '' && next === '') {
              return { message: 'schedule 格式无效，请用 YYYY-MM-DDTHH:mm（本地时间）。', todos: [] }
            }
            todo.schedule = next
            todo.remindedAt = 0
            todo.dispatchedAt = 0
          } else {
            todo.note = typeof input.note === 'string' ? input.note : ''
          }
          store.touch(todo)
          store.afterChange()
          const label =
            action === 'done'
              ? '已标记 AI 完成'
              : action === 'reopen'
                ? '已撤销 AI 完成'
                : action === 'schedule'
                  ? todo.schedule === ''
                    ? '已取消定时'
                    : '已设置定时 ' + todo.schedule + '（' + scheduleLabel(todo.schedule) + '）'
                  : '已更新备注'
          return { message: label + '：「' + todo.title + '」。', todos: [store.toolTodo(todo, live)] }
        }

        if (action === 'remove') {
          const id = typeof input.id === 'string' ? input.id : ''
          const todo = store.find(id)
          if (todo === undefined) return { message: '找不到 id 为 ' + (id || '(空)') + ' 的待办。', todos: [] }
          const title = todo.title
          const res = store.removeTodo({ id })
          return {
            message:
              '已删除待办「' + title + '」' +
              (res.reparentedCount > 0 ? '（其下 ' + res.reparentedCount + ' 条子待办已自动上提重挂）' : '') + '。',
            todos: [],
          }
        }

        if (action === 'dispatch') {
          const id = typeof input.id === 'string' ? input.id : ''
          const todo = store.find(id)
          if (todo === undefined) return { message: '找不到 id 为 ' + (id || '(空)') + ' 的待办。', todos: [] }
          const state = todoState(store.board.todos, todo, live)
          if (state !== 'pending') {
            return {
              message:
                '只有「未派发」的待办能派发；「' + todo.title + '」现在是「' + STATE_LABEL[state] + '」。',
              todos: [store.toolTodo(todo, live)],
            }
          }
          const result = await dispatcher.runTodo({
            id,
            sessionId: agent === undefined || agent === null ? '' : agent.id,
          })
          if (result.ok === false) return { message: result.error, todos: [store.toolTodo(todo, live)] }
          return {
            message:
              '已派发「' + todo.title + '」（' +
              (result.target === 'session' ? '会话 ' + result.sessionId : '新会话 ' + result.sessionId) +
              '）。',
            todos: [store.toolTodo(todo, live)],
          }
        }

        if (action === 'update') {
          const id = typeof input.id === 'string' ? input.id : ''
          const todo = store.find(id)
          if (todo === undefined) return { message: '找不到 id 为 ' + (id || '(空)') + ' 的待办。', todos: [] }
          const wantedMode = typeof input.mode === 'string' ? input.mode : ''
          if (wantedMode !== '' && MODES.indexOf(wantedMode) < 0) {
            return { message: 'mode 只能是 ' + MODES.join(' / ') + '，未做任何改动。', todos: [] }
          }
          const wantedTitle = typeof input.title === 'string' ? input.title.trim() : ''
          if (typeof input.title === 'string' && wantedTitle === '') {
            return { message: 'title 不能改成空字符串，未做任何改动。', todos: [] }
          }
          const wantedDir = typeof input.dir === 'string' ? input.dir.trim() : ''
          if (typeof input.dir === 'string' && wantedDir === '') {
            return { message: 'dir 不能改成空字符串，未做任何改动。', todos: [] }
          }
          let nextRunIn
          if (typeof input.parentId === 'string') {
            const pid = input.parentId.trim()
            if (pid === '') {
              nextRunIn = {
                kind: 'session',
                id: (agent !== undefined && agent !== null && agent.id) || todo.sourceSessionId || '',
              }
            } else {
              const parent = store.find(pid)
              if (parent === undefined) {
                return { message: '找不到父容器 id：' + pid + '，未做任何改动。', todos: [] }
              }
              if (wouldCycle(store.board.todos, todo, pid)) {
                return { message: '不能挂到自己或自己的子级下面（会形成循环），未做任何改动。', todos: [] }
              }
              nextRunIn = { kind: 'after', id: pid }
            }
          }

          const changes = []
          if (wantedTitle !== '' && wantedTitle !== todo.title) {
            todo.title = wantedTitle
            changes.push('标题')
          }
          if (wantedMode !== '' && wantedMode !== todo.mode) {
            todo.mode = wantedMode
            store.clearLost(todo)
            changes.push('模式 ' + wantedMode)
          }
          if (wantedDir !== '' && normalizeDir(wantedDir) !== todo.dir) {
            todo.dirPath = wantedDir
            todo.dir = normalizeDir(wantedDir)
            store.clearLost(todo)
            changes.push('目录 ' + dirLabel(wantedDir))
          }
          if (typeof input.note === 'string' && input.note !== todo.note) {
            todo.note = input.note
            changes.push(input.note === '' ? '备注（清空）' : '备注')
          }
          if (nextRunIn !== undefined && (nextRunIn.kind !== todo.runIn.kind || nextRunIn.id !== todo.runIn.id)) {
            todo.runIn = nextRunIn
            store.clearLost(todo)
            changes.push(nextRunIn.kind === 'after' ? '父容器' : '取消嵌套')
          }
          if (changes.length === 0) {
            return {
              message: 'update 至少要改一项（title / mode / dir / note / parentId），且新值要和现在不同。',
              todos: [store.toolTodo(todo, live)],
            }
          }
          store.touch(todo)
          store.afterChange()
          return {
            message: '已更新「' + todo.title + '」：' + changes.join('、') + '。',
            todos: [store.toolTodo(todo, live)],
          }
        }

        if (action === 'reorder') {
          const ids = Array.isArray(input.ids)
            ? input.ids.filter((entry) => typeof entry === 'string' && entry !== '')
            : []
          if (ids.length === 0) {
            return { message: 'reorder 需要 ids：新的从上到下顺序（待办 id 数组）。', todos: [] }
          }
          const rows = []
          for (const id of ids) {
            const todo = store.find(id)
            if (todo === undefined) {
              return { message: '找不到 id 为 ' + id + ' 的待办，顺序未改动。', todos: [] }
            }
            if (rows.indexOf(todo) >= 0) {
              return { message: 'ids 里重复出现 ' + id + '，顺序未改动。', todos: [] }
            }
            rows.push(todo)
          }
          const dirs = []
          for (const row of rows) if (dirs.indexOf(row.dir) < 0) dirs.push(row.dir)
          if (dirs.length > 1) {
            return {
              message: 'reorder 只接受同一个目录内的待办，这次跨了 ' + dirs.length + ' 个目录，顺序未改动。',
              todos: [],
            }
          }
          store.reorderTodos({ ids })
          return {
            message:
              '已调整顺序（' + rows.length + ' 条，目录 ' + dirLabel(rows[0].dirPath || rows[0].dir) + '）：' +
              rows.map((row) => row.title).join(' → ') + '。',
            todos: rows.map((row) => store.toolTodo(row, live)),
          }
        }

        // Default: list
        const all = input.all === true
        const wanted =
          typeof input.dir === 'string' && input.dir !== '' ? normalizeDir(input.dir) : normalizeDir(cwd)
        const list = []
        for (const todo of store.board.todos) {
          if (todo.verified) continue
          if (!all && wanted !== '' && todo.dir !== wanted) continue
          list.push(todo)
        }
        const shown = list.slice(0, 40)
        if (shown.length === 0) {
          return {
            message: all
              ? '待办板为空（没有未验收的条目）。'
              : '目录 ' + (cwd || '(未知)') + ' 下没有未完成的待办。',
            todos: [],
          }
        }
        const lines = [
          '未验收的待办共 ' + list.length + ' 条' +
            (all ? '' : '（目录 ' + (cwd || '(未知)') + '）') +
            '，从上到下就是执行顺序：',
        ]
        for (let i = 0; i < shown.length; i++) {
          const todo = shown[i]
          const ms = scheduleMs(todo.schedule)
          lines.push(
            i + 1 + '. [' + (todo.aiDone ? 'x' : ' ') + '] ' + todo.title +
              ' ｜ id=' + todo.id +
              ' ｜ 目录=' + dirLabel(todo.dirPath || todo.dir) +
              ' ｜ 模式=' + todo.mode +
              ' ｜ 状态=' + STATE_LABEL[todoState(store.board.todos, todo, live)] +
              (todo.images.length === 0 ? '' : ' ｜ 图片=' + todo.images.length + ' 张') +
              (ms === 0
                ? ''
                : ' ｜ 定时=' + todo.schedule + (ms > Date.now() ? '（未到点，先别做）' : '（已到点）')),
          )
        }
        return { message: lines.join('\n'), todos: shown.map((todo) => store.toolTodo(todo, live)) }
      },
    }
    toolsCtx.effect(() => tools.register(definition), 'dsh-todo-board: model tool')
  })

  // ----------------------------------------------------------- skill & /todo
  ctx.inject(['skills'], (skillCtx) => {
    const skills = skillCtx.get('skills')
    if (skills === undefined || typeof skills.register !== 'function') return
    skillCtx.effect(
      () =>
        skills.register({
          name: 'todo-board-planning',
          description:
            '把长任务/多阶段任务拆成 TODO 板的步骤并按顺序执行：拆分粒度、note 写什么、如何一次写入整份计划、' +
            '执行模式怎么选、建完怎么问用户。当用户给的任务分多步、或说「拆一下/规划一下/用 TODO 板做」时使用。',
          whenToUse:
            '用户交来明显可分步的长任务时；或用户提到 TODO 板、待办、按步执行、拆任务时。' +
            '当前目录下已经有待办时不要用（那说明计划已经建好了）。',
          content: planningSkillBody(),
          source: 'dsh-todo-board',
          invocation: { modelInvocable: true, userInvocable: true },
        }),
      'dsh-todo-board: planning skill',
    )
  })

  ctx.inject(['commands'], (commandCtx) => {
    const commands = commandCtx.get('commands')
    if (commands === undefined || typeof commands.register !== 'function') return
    commandCtx.effect(
      () =>
        commands.register({
          name: 'todo',
          description: '把一件事交给 TODO 板来规划和按步执行（注入拆分模板）',
          input: {
            hint: '[<目标>]',
            attachments: true,
          },
          handler: (invocation) => {
            const goal = typeof invocation.rawInput === 'string' ? invocation.rawInput.trim() : ''
            const agent = invocation.agent
            if (agent === undefined || agent === null || typeof agent.followup !== 'function') {
              return { kind: 'error', text: '这个会话暂时不能接收消息，无法注入拆分模板。' }
            }
            if (goal === '') {
              return {
                kind: 'error',
                text: '用法：/todo <目标>。例如 /todo 把日志模块拆成可验收的几步并做完。',
              }
            }
            const text = PLAN_TEMPLATE.replace('【目标】<一句话说清最终要什么>', '【目标】' + goal)
            const attachments = Array.isArray(invocation.attachments) ? invocation.attachments : []
            agent.followup(
              noticeMessage(
                [{ type: 'text', text }, ...attachments],
                'TODO 板拆分模板：' + goal,
              ),
            )
            return { kind: 'success', text: '已把「' + goal + '」交给模型拆分，稍等它给出计划。' }
          },
        }),
      'dsh-todo-board: /todo command',
    )
  })
}
