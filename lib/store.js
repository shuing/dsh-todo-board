/**
 * Durable board store: persistence, normalization, undo buffer, and board mutations.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import {
  DEFAULT_SETTINGS,
  MAX_IMAGES_PER_TODO,
  MAX_TURN_SESSIONS_RANGE,
  MEDIA_TYPES,
  MIN_CHARS_RANGE,
  MIN_ENTRIES_RANGE,
  MODES,
  boardFile,
  dirLabel,
  errText,
  normalizeDir,
  normalizeImages,
  normalizeLayout,
  normalizeSchedule,
  normalizeSettings,
  scheduleMs,
} from './constants.js'
import {
  effectiveTarget,
  findTodo,
  normalizeRunIn,
  reparentChildrenOfRemoved,
  repairOrphans,
  targetSessionId,
  todoState,
  wouldCycle,
} from './ownership.js'

const UNDO_TTL_MS = 120_000
const UNDO_MAX_ENTRIES = 10

export function createStore({ ctx, logger, onMutate }) {
  const board = {
    version: 1,
    seq: 0,
    todos: [],
    settings: { ...DEFAULT_SETTINGS },
    layout: null,
  }
  let revision = 0
  let storageError = ''
  const undoStack = []

  function touch(todo) {
    todo.updatedAt = Date.now()
  }

  function clearLost(todo) {
    todo.lostAt = 0
    todo.lostKind = ''
    todo.lostReason = ''
    todo.lostAttempts = 0
  }

  function markLost(todo, kind, reason) {
    const previous = todo.lostAt
    todo.lostAt = Date.now()
    todo.lostKind = kind
    todo.lostReason = reason
    todo.lostAttempts = previous === 0 ? 1 : todo.lostAttempts + 1
    touch(todo)
    afterChange()
    const level = kind === 'no-session' || kind === 'image' ? 'warn' : 'error'
    logger.log(
      level,
      'todo-board: 派发失败[' + kind + '] id=' + todo.id +
        ' 目录=' + (todo.dirPath || '(未指定)') +
        ' 模式=' + todo.mode +
        ' 目标会话=' + (todo.runSessionId || todo.sourceSessionId || '(无)') +
        ' 第 ' + todo.lostAttempts + ' 次' +
        ' 原因=' + reason,
    )
  }

  function normalize(raw) {
    if (raw === null || typeof raw !== 'object') return null
    const title = typeof raw.title === 'string' ? raw.title : ''
    if (title === '') return null
    const dirPath =
      typeof raw.dirPath === 'string' ? raw.dirPath : typeof raw.dir === 'string' ? raw.dir : ''
    const sourceSessionId = typeof raw.sourceSessionId === 'string' ? raw.sourceSessionId : ''
    return {
      id: typeof raw.id === 'string' && raw.id !== '' ? raw.id : randomUUID(),
      title,
      dir: normalizeDir(dirPath),
      dirPath,
      mode: MODES.indexOf(raw.mode) >= 0 ? raw.mode : 'remind',
      aiDone: raw.aiDone === true,
      verified: raw.verified === true,
      note: typeof raw.note === 'string' ? raw.note : '',
      images: normalizeImages(raw.images),
      schedule: normalizeSchedule(raw.schedule),
      remindedAt: typeof raw.remindedAt === 'number' ? raw.remindedAt : 0,
      order: typeof raw.order === 'number' && Number.isFinite(raw.order) ? raw.order : -1,
      sourceSessionId,
      runIn: normalizeRunIn(raw.runIn, sourceSessionId),
      sourceSessionTitle: typeof raw.sourceSessionTitle === 'string' ? raw.sourceSessionTitle : '',
      dispatchedAt: typeof raw.dispatchedAt === 'number' ? raw.dispatchedAt : 0,
      lostAt: typeof raw.lostAt === 'number' ? raw.lostAt : 0,
      lostKind: typeof raw.lostKind === 'string' ? raw.lostKind : '',
      lostReason: typeof raw.lostReason === 'string' ? raw.lostReason : '',
      lostAttempts: typeof raw.lostAttempts === 'number' ? raw.lostAttempts : 0,
      runSessionId: typeof raw.runSessionId === 'string' ? raw.runSessionId : '',
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      updatedAt: typeof raw.updatedAt === 'number' ? raw.updatedAt : Date.now(),
    }
  }

  function cloneTodo(todo) {
    return {
      ...todo,
      runIn: { kind: todo.runIn.kind, id: todo.runIn.id },
      images: todo.images.map((image) => ({ ...image })),
    }
  }

  function renumber() {
    for (let i = 0; i < board.todos.length; i++) board.todos[i].order = i
  }

  function nextOrder() {
    let max = -1
    for (const todo of board.todos) if (todo.order > max) max = todo.order
    return max + 1
  }

  function find(id) {
    return findTodo(board.todos, id)
  }

  function liveSessions() {
    const map = new Map()
    const agents = ctx.get('agents')
    if (agents === undefined) return map
    for (const agent of agents.list()) {
      map.set(agent.id, typeof agent.status === 'string' ? agent.status : 'idle')
    }
    return map
  }

  function plain(todo, live) {
    const sessions = live === undefined ? liveSessions() : live
    const target = targetSessionId(board.todos, todo)
    return {
      id: todo.id,
      title: todo.title,
      dir: todo.dir,
      dirPath: todo.dirPath,
      dirLabel: dirLabel(todo.dirPath || todo.dir),
      mode: todo.mode,
      aiDone: todo.aiDone === true,
      verified: todo.verified === true,
      note: todo.note,
      images: todo.images.map((image) => ({ ...image })),
      schedule: todo.schedule,
      dueAt: scheduleMs(todo.schedule),
      remindedAt: todo.remindedAt,
      order: todo.order,
      sourceSessionId: todo.sourceSessionId,
      runIn: { kind: todo.runIn.kind, id: todo.runIn.id },
      ownerSessionId: target !== '' ? target : effectiveTarget(board.todos, todo),
      sourceSessionTitle: todo.sourceSessionTitle,
      dispatchedAt: todo.dispatchedAt,
      lostAt: todo.lostAt,
      lostKind: todo.lostKind,
      lostReason: todo.lostReason,
      lostAttempts: todo.lostAttempts,
      state: todoState(board.todos, todo, sessions),
      targetAlive: target !== '' && sessions.has(target),
      runSessionId: todo.runSessionId,
      createdAt: todo.createdAt,
      updatedAt: todo.updatedAt,
    }
  }

  function toolTodo(todo, live) {
    const sessions = live === undefined ? liveSessions() : live
    return {
      id: todo.id,
      title: todo.title,
      dirLabel: dirLabel(todo.dirPath || todo.dir),
      mode: todo.mode,
      schedule: todo.schedule,
      imageCount: todo.images.length,
      aiDone: todo.aiDone === true,
      verified: todo.verified === true,
      state: todoState(board.todos, todo, sessions),
      parentId: todo.runIn.kind === 'after' ? todo.runIn.id : '',
    }
  }

  function save() {
    try {
      const file = boardFile()
      mkdirSync(dirname(file), { recursive: true })
      const tmp = file + '.tmp'
      writeFileSync(tmp, JSON.stringify(board, null, 2), 'utf8')
      renameSync(tmp, file)
      storageError = ''
    } catch (err) {
      storageError = '写入待办文件失败：' + errText(err)
      logger.log('error', 'todo-board: 写入待办文件失败：' + boardFile(), err)
    }
  }

  function afterChange() {
    revision += 1
    save()
    if (typeof onMutate === 'function') {
      try {
        onMutate(revision)
      } catch (err) {
        logger.log('error', 'todo-board: 变更通知回调失败', err)
      }
    }
  }

  function load() {
    try {
      const file = boardFile()
      if (!existsSync(file)) {
        save()
        return
      }
      const parsed = JSON.parse(readFileSync(file, 'utf8'))
      if (parsed === null || typeof parsed !== 'object' || !Array.isArray(parsed.todos)) {
        logger.log('error', 'todo-board: 待办文件结构不对，已忽略其内容：' + file)
        return
      }
      const kept = []
      for (const raw of parsed.todos) {
        const todo = normalize(raw)
        if (todo !== null) kept.push(todo)
      }
      if (kept.length !== parsed.todos.length) {
        logger.log(
          'warn',
          'todo-board: 读取待办时跳过了 ' + (parsed.todos.length - kept.length) +
            ' 条无法解析的记录（共 ' + parsed.todos.length + ' 条）',
        )
      }
      kept.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
      board.todos = kept
      renumber()
      const repaired = repairOrphans(board.todos, clearLost)
      board.seq = typeof parsed.seq === 'number' ? parsed.seq : kept.length
      board.settings = normalizeSettings(parsed.settings)
      board.layout = normalizeLayout(parsed.layout)
      storageError = ''
      if (repaired > 0) {
        logger.log('info', 'todo-board: 启动时自动修复了 ' + repaired + ' 条孤儿子待办的归属')
        save()
      }
    } catch (err) {
      storageError = '读取待办文件失败：' + errText(err)
      logger.log('error', 'todo-board: 读取待办文件失败：' + boardFile(), err)
    }
  }

  function pruneUndo() {
    const cutoff = Date.now() - UNDO_TTL_MS
    while (undoStack.length > 0 && undoStack[0].at < cutoff) undoStack.shift()
    while (undoStack.length > UNDO_MAX_ENTRIES) undoStack.shift()
  }

  function pushUndo(removedTodos, reparented) {
    pruneUndo()
    const undoId = randomUUID()
    undoStack.push({
      undoId,
      at: Date.now(),
      todos: removedTodos.map(cloneTodo),
      reparented,
    })
    return undoId
  }

  function snapshotPayload(options) {
    const dirs = {}
    const agents = ctx.get('agents')
    if (agents !== undefined) {
      for (const agent of agents.list()) {
        const header = agent.session === undefined ? undefined : agent.session.header
        const cwd = header === undefined ? undefined : header.cwd
        if (typeof cwd === 'string' && cwd !== '') dirs[normalizeDir(cwd)] = cwd
      }
    }
    const live = liveSessions()
    const payload = {
      ok: true,
      revision,
      storagePath: boardFile(),
      storageError,
      dirs,
      todos: board.todos.map((todo) => plain(todo, live)),
      settings: { ...board.settings },
      layout: board.layout === null ? null : { ...board.layout },
      logAlert: logger.getAlert(),
    }
    if (options === undefined || options.withLogs !== true) return payload
    payload.logs = logger.getLogsSince(options.since)
    return payload
  }

  async function admitImages(entries, existingRefs) {
    if (!Array.isArray(entries) || entries.length === 0) return { ok: true, images: [] }
    if (entries.length > MAX_IMAGES_PER_TODO) {
      return { ok: false, error: '一条待办最多带 ' + MAX_IMAGES_PER_TODO + ' 张图片' }
    }
    const existingById = new Map()
    if (Array.isArray(existingRefs)) {
      for (const ref of existingRefs) existingById.set(ref.attachmentId, ref)
    }

    const planned = []
    const toSave = []
    for (const entry of entries) {
      if (entry === null || typeof entry !== 'object') continue
      // Existing durable reference already owned by this todo (keeps multi-image
      // removal working cleanly without re-uploading bytes).
      if (
        typeof entry.attachmentId === 'string' &&
        entry.attachmentId !== '' &&
        existingById.has(entry.attachmentId)
      ) {
        planned.push({ kind: 'existing', ref: { ...existingById.get(entry.attachmentId) } })
        continue
      }
      const mediaType = typeof entry.mediaType === 'string' ? entry.mediaType : ''
      if (MEDIA_TYPES.indexOf(mediaType) < 0) {
        return { ok: false, error: '不支持的图片格式：' + (mediaType || '(未声明)') }
      }
      if (typeof entry.data === 'string' && entry.data !== '') {
        const input = {
          data: Buffer.from(entry.data, 'base64'),
          mediaType,
          name: typeof entry.name === 'string' ? entry.name : undefined,
        }
        planned.push({ kind: 'new', index: toSave.length })
        toSave.push(input)
        continue
      }
      if (typeof entry.path === 'string' && entry.path !== '') {
        let bytes
        try {
          bytes = new Uint8Array(readFileSync(entry.path))
        } catch (err) {
          return { ok: false, error: '读不到图片 ' + entry.path + '：' + errText(err) }
        }
        const input = { data: bytes, mediaType, name: entry.path }
        planned.push({ kind: 'new', index: toSave.length })
        toSave.push(input)
        continue
      }
      return { ok: false, error: '图片需要 data（base64）或 path' }
    }

    if (toSave.length === 0) {
      return { ok: true, images: planned.map((p) => p.ref) }
    }
    const attachmentStore = ctx.get('attachments')
    if (attachmentStore === undefined) {
      return { ok: false, error: '本部署没有 attachments 服务，无法保存图片' }
    }
    const saved = []
    try {
      for (const input of toSave) saved.push(await attachmentStore.saveImage(input))
    } catch (err) {
      logger.log(
        'warn',
        'todo-board: 图片入库失败（' + toSave.length + ' 张，首张 ' + (toSave[0].name ?? '(无名)') + '）',
        err,
      )
      return { ok: false, error: '图片被拒绝：' + errText(err) }
    }
    const images = planned.map((item) => (item.kind === 'existing' ? item.ref : saved[item.index]))
    return { ok: true, images }
  }

  async function createTodo(input) {
    const title = typeof input.title === 'string' ? input.title.trim() : ''
    if (title === '') return { ok: false, error: '待办内容不能为空' }
    const schedule = normalizeSchedule(input.schedule)
    if (typeof input.schedule === 'string' && input.schedule.trim() !== '' && schedule === '') {
      return { ok: false, error: '定时时间格式无效，请用 YYYY-MM-DDTHH:mm（本地时间）' }
    }
    const todo = normalize({
      title,
      dirPath: typeof input.dir === 'string' ? input.dir.trim() : '',
      mode: typeof input.mode === 'string' ? input.mode : 'remind',
      note: typeof input.note === 'string' ? input.note : '',
      schedule,
      sourceSessionId: typeof input.sessionId === 'string' ? input.sessionId : '',
      sourceSessionTitle: typeof input.sessionTitle === 'string' ? input.sessionTitle : '',
    })
    if (todo === null) return { ok: false, error: '无法创建待办' }
    if (typeof input.parentId === 'string' && input.parentId.trim() !== '') {
      const parent = find(input.parentId.trim())
      if (parent === undefined) return { ok: false, error: '找不到指定的父待办' }
      todo.runIn = { kind: 'after', id: parent.id }
    }
    const admitted = await admitImages(input.images)
    if (admitted.ok === false) return admitted
    todo.images = admitted.images
    todo.order = nextOrder()
    board.todos.push(todo)
    board.seq += 1
    afterChange()
    return { ok: true, todo: plain(todo), storageError }
  }

  async function patchTodo(input) {
    const todo = find(typeof input.id === 'string' ? input.id : '')
    if (todo === undefined) return { ok: false, error: '待办不存在' }
    const patch = input.patch !== null && typeof input.patch === 'object' ? input.patch : {}

    // Validate reparenting before mutating any field.
    let nextRunIn
    if (patch.runIn !== undefined && patch.runIn !== null) {
      const wanted = normalizeRunIn(patch.runIn, todo.sourceSessionId)
      if (wanted.kind === 'after') {
        if (find(wanted.id) === undefined) {
          return { ok: false, error: '找不到目标父容器待办' }
        }
        if (wouldCycle(board.todos, todo, wanted.id)) {
          return {
            ok: false,
            error: '这条待办不能挂到自己的子级下面：那会让整棵子树无处可去。请先把它移到别处，或换一个容器。',
          }
        }
      }
      nextRunIn = wanted
    }

    // Validate image operations before mutating any field.
    let nextImages
    if (Array.isArray(patch.appendImages) && patch.appendImages.length > 0) {
      const room = MAX_IMAGES_PER_TODO - todo.images.length
      if (room <= 0) {
        return { ok: false, error: '一条待办最多带 ' + MAX_IMAGES_PER_TODO + ' 张图片，先移除一张再添加' }
      }
      const admitted = await admitImages(patch.appendImages.slice(0, room))
      if (admitted.ok === false) return admitted
      nextImages = todo.images.concat(admitted.images).slice(0, MAX_IMAGES_PER_TODO)
    } else if (Array.isArray(patch.images) && patch.images.length > 0) {
      const admitted = await admitImages(patch.images, todo.images)
      if (admitted.ok === false) return admitted
      nextImages = admitted.images
    } else if (typeof patch.removeAttachmentId === 'string' && patch.removeAttachmentId !== '') {
      nextImages = todo.images.filter((img) => img.attachmentId !== patch.removeAttachmentId)
    }

    if (typeof patch.title === 'string' && patch.title.trim() !== '') todo.title = patch.title.trim()
    if (typeof patch.note === 'string') todo.note = patch.note
    if (typeof patch.mode === 'string' && MODES.indexOf(patch.mode) >= 0) {
      if (patch.mode !== todo.mode) {
        todo.mode = patch.mode
        clearLost(todo)
      }
    }
    if (typeof patch.schedule === 'string') {
      const next = normalizeSchedule(patch.schedule)
      if (next !== todo.schedule) {
        todo.schedule = next
        todo.remindedAt = 0
        todo.dispatchedAt = 0
      }
    }
    if (typeof patch.dir === 'string' && patch.dir.trim() !== '') {
      todo.dirPath = patch.dir.trim()
      todo.dir = normalizeDir(todo.dirPath)
      clearLost(todo)
    }
    if (nextRunIn !== undefined) {
      if (nextRunIn.kind !== todo.runIn.kind || nextRunIn.id !== todo.runIn.id) {
        todo.runIn = nextRunIn
        clearLost(todo)
      }
    }
    if (patch.aiDone === true) {
      todo.aiDone = true
      todo.dispatchedAt = 0
    }
    if (patch.aiDone === false) todo.aiDone = false
    if (patch.verified === true) todo.verified = true
    if (patch.verified === false) {
      todo.verified = false
      todo.aiDone = false
    }
    if (patch.redispatch === true) {
      todo.dispatchedAt = 0
      clearLost(todo)
    }
    if (nextImages !== undefined) todo.images = nextImages
    if (patch.clearImages === true) todo.images = []
    if (typeof patch.runSessionId === 'string') {
      todo.runSessionId = patch.runSessionId.trim()
      todo.dispatchedAt = 0
      clearLost(todo)
    }
    touch(todo)
    afterChange()
    return { ok: true, todo: plain(todo), storageError }
  }

  function reorderTodos(input) {
    const ids = Array.isArray(input.ids) ? input.ids : []
    if (ids.length === 0) return { ok: false, error: 'reorder 需要 ids' }
    const byId = new Map()
    for (const todo of board.todos) byId.set(todo.id, todo)
    const ordered = []
    const seen = new Set()
    for (const id of ids) {
      if (typeof id !== 'string') continue
      const todo = byId.get(id)
      if (todo === undefined || seen.has(id)) continue
      seen.add(id)
      ordered.push(todo)
    }
    for (const todo of board.todos) if (!seen.has(todo.id)) ordered.push(todo)
    board.todos = ordered
    renumber()
    afterChange()
    return { ok: true, count: ordered.length, storageError }
  }

  function removeTodo(input) {
    const id = typeof input.id === 'string' ? input.id : ''
    const target = find(id)
    if (target === undefined) return { ok: true, removedCount: 0, reparentedCount: 0, storageError }
    const removedIds = new Set([id])
    const reparented = reparentChildrenOfRemoved(board.todos, removedIds, clearLost)
    const undoId = pushUndo([target], reparented)
    board.todos = board.todos.filter((todo) => todo.id !== id)
    renumber()
    afterChange()
    return {
      ok: true,
      undoId,
      removedCount: 1,
      reparentedCount: reparented.length,
      storageError,
    }
  }

  function clearVerified() {
    const removed = board.todos.filter((todo) => todo.verified)
    if (removed.length === 0) {
      return { ok: true, removedCount: 0, reparentedCount: 0, storageError }
    }
    const removedIds = new Set(removed.map((todo) => todo.id))
    const reparented = reparentChildrenOfRemoved(board.todos, removedIds, clearLost)
    const undoId = pushUndo(removed, reparented)
    board.todos = board.todos.filter((todo) => !todo.verified)
    renumber()
    afterChange()
    return {
      ok: true,
      undoId,
      removedCount: removed.length,
      reparentedCount: reparented.length,
      storageError,
    }
  }

  function undoDelete(input) {
    pruneUndo()
    const undoId = typeof input.undoId === 'string' ? input.undoId : ''
    const index = undoStack.findIndex((entry) => entry.undoId === undoId)
    if (index < 0) return { ok: false, error: '该删除记录已过期或已撤销' }
    const entry = undoStack.splice(index, 1)[0]
    const existingIds = new Set(board.todos.map((t) => t.id))
    const restored = []
    for (const saved of entry.todos) {
      if (existingIds.has(saved.id)) continue
      const copy = cloneTodo(saved)
      board.todos.push(copy)
      existingIds.add(copy.id)
      restored.push(copy)
    }
    for (const link of entry.reparented) {
      const child = find(link.id)
      if (child === undefined) continue
      if (
        link.previousRunIn.kind === 'after' &&
        existingIds.has(link.previousRunIn.id) &&
        !wouldCycle(board.todos, child, link.previousRunIn.id)
      ) {
        child.runIn = { kind: 'after', id: link.previousRunIn.id }
        touch(child)
      }
    }
    board.todos.sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    renumber()
    afterChange()
    return { ok: true, restoredCount: restored.length, storageError }
  }

  function selectScopeTodos({ ids, filter, sessionId, dir }) {
    if (Array.isArray(ids) && ids.length > 0) {
      const wanted = new Set(ids.filter((id) => typeof id === 'string'))
      return board.todos.filter((t) => wanted.has(t.id))
    }
    if (filter === 'session' && typeof sessionId === 'string' && sessionId !== '') {
      const owned = new Set()
      for (const t of board.todos) {
        const target = targetSessionId(board.todos, t)
        const owner = target !== '' ? target : effectiveTarget(board.todos, t)
        if (owner === sessionId) owned.add(t.id)
      }
      let grew = true
      while (grew) {
        grew = false
        for (const t of board.todos) {
          if (t.runIn.kind === 'after' && owned.has(t.runIn.id) && !owned.has(t.id)) {
            owned.add(t.id)
            grew = true
          }
        }
      }
      return board.todos.filter((t) => owned.has(t.id))
    }
    if (filter === 'dir' && typeof dir === 'string' && dir !== '') {
      const key = normalizeDir(dir)
      return board.todos.filter((t) => t.dir === key)
    }
    return board.todos.slice()
  }

  /**
   * Flip pending `remind` items in scope to `resume`, ensure autoContinue is on,
   * and report the first ready item so the caller can dispatch it immediately.
   */
  function startQueue(input) {
    const scopeRows = selectScopeTodos(input || {})
    const now = Date.now()
    let updatedCount = 0
    let changed = false
    if (board.settings.autoContinue !== true) {
      board.settings.autoContinue = true
      changed = true
    }
    for (const todo of scopeRows) {
      if (todo.verified || todo.aiDone) continue
      if (todo.mode === 'remind') {
        todo.mode = 'resume'
        clearLost(todo)
        touch(todo)
        updatedCount += 1
        changed = true
      }
    }
    let firstTodoId = ''
    for (const todo of scopeRows) {
      if (todo.verified || todo.aiDone) continue
      if (todo.dispatchedAt > 0) continue
      if (todo.mode === 'remind') continue
      const ms = scheduleMs(todo.schedule)
      if (ms > 0 && ms > now) continue
      firstTodoId = todo.id
      break
    }
    if (changed) afterChange()
    return { ok: true, updatedCount, firstTodoId, storageError }
  }

  function verifyAllDone(input) {
    const scopeRows = selectScopeTodos(input || {})
    let verifiedCount = 0
    for (const todo of scopeRows) {
      if (todo.aiDone && !todo.verified) {
        todo.verified = true
        touch(todo)
        verifiedCount += 1
      }
    }
    if (verifiedCount > 0) afterChange()
    return { ok: true, verifiedCount, storageError }
  }

  function saveSettings(input) {
    const raw = input.settings !== null && typeof input.settings === 'object' ? input.settings : input
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      return { ok: false, error: 'settings 必须是一个对象' }
    }
    const next = { ...board.settings }
    const booleans = [
      ['nudge', 'nudge'],
      ['autoContinue', 'autoContinue'],
      ['handoffSummary', 'handoffSummary'],
    ]
    for (const [field, label] of booleans) {
      if (!Object.prototype.hasOwnProperty.call(raw, field)) continue
      if (typeof raw[field] !== 'boolean') return { ok: false, error: label + ' 必须是 true 或 false' }
      next[field] = raw[field]
    }
    const numeric = [
      ['minChars', MIN_CHARS_RANGE, '字数'],
      ['minEntries', MIN_ENTRIES_RANGE, '条目数'],
      ['maxTurnSessions', MAX_TURN_SESSIONS_RANGE, '单次回合最多新开会话数'],
    ]
    for (const [field, range, label] of numeric) {
      if (!Object.prototype.hasOwnProperty.call(raw, field)) continue
      const value = raw[field]
      if (!Number.isInteger(value)) return { ok: false, error: label + '必须是整数' }
      if (value < range.min || value > range.max) {
        return { ok: false, error: label + '必须在 ' + range.min + '–' + range.max + ' 之间' }
      }
      next[field] = value
    }
    board.settings = next
    afterChange()
    return { ok: true, settings: { ...board.settings }, storageError }
  }

  function saveLayout(input) {
    if (input.layout === null || input.layout === undefined) {
      board.layout = null
      afterChange()
      return { ok: true, layout: null, storageError }
    }
    const next = normalizeLayout(input.layout)
    if (next === null) return { ok: false, error: 'layout 必须是 { x, y, w?, h? }' }
    board.layout = next
    afterChange()
    return { ok: true, layout: { ...board.layout }, storageError }
  }

  function findImageRef(attachmentId) {
    for (const todo of board.todos) {
      for (const image of todo.images) {
        if (image.attachmentId === attachmentId) return image
      }
    }
    return undefined
  }

  load()

  return {
    board,
    revision: () => revision,
    getStorageError: () => storageError,
    touch,
    clearLost,
    markLost,
    normalize,
    renumber,
    nextOrder,
    find,
    liveSessions,
    plain,
    toolTodo,
    save,
    afterChange,
    snapshotPayload,
    admitImages,
    createTodo,
    patchTodo,
    reorderTodos,
    removeTodo,
    clearVerified,
    undoDelete,
    startQueue,
    verifyAllDone,
    saveSettings,
    saveLayout,
    findImageRef,
  }
}
