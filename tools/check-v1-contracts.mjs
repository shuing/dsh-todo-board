/**
 * v1.0.0 comprehensive contract test suite:
 * - Issue #3: orphan child reparenting on removeTodo, clearVerified, nested chains,
 *   spawned containers, load-time dirty board.json recovery, and undo link restoration.
 * - Issue #4: layered CSS contract (@layer dshtb.base < dshtb.theme < dshtb.components < dshtb.states).
 * - Issue #5: client hidden mini-dot mode & per-browser localStorage isolation.
 * - Multi-image partial removal (`removeAttachmentId` & `images` preserving existing refs) + `appendImages`.
 * - Workflow controls: `autoContinue` pause/resume on turn-stopping & scheduler,
 *   `startQueue`, `verifyAllDone`, `handoffSummary` preserving user notes & idempotency.
 * - Model tool extensions: `action="remove"` (approval-gated!) & `update.parentId` (cycle-guarded!).
 * - Real SSE `/dsh-todo-board/events` trust fence + live push notification.
 * - DSH 0.2.2 optional client integrations (`sidebarRightTabs`, `uiWorkspace`, `shortcuts`) + graceful fallback.
 * - Cordis DOM hijack completely removed.
 */

import assert from 'node:assert/strict'
import { createServer, request as httpRequest } from 'node:http'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { HANDOFF_MARK } from '../lib/constants.js'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const mod = await import('../lib/index.js')

function makeHostHarness(homeDir, overrides = {}) {
  process.env.DSH_HOME = homeDir
  const routes = []
  const listeners = []
  const disposers = []
  let registeredTool = null
  const agentsMap = overrides.agentsMap ?? new Map()
  const attachmentsStore = overrides.attachments ?? {
    _seq: 0,
    async saveImage(input) {
      this._seq += 1
      return {
        attachmentId: 'att-' + this._seq,
        mediaType: input.mediaType,
        bytes: input.data.length,
        width: 10,
        height: 10,
        name: input.name || 'img.png',
      }
    },
    async readImage(ref) {
      return { ref, data: new Uint8Array([1, 2, 3]) }
    },
  }
  const services = new Map([
    [
      'webServer',
      {
        register(route) {
          routes.push(route)
          return () => {}
        },
      },
    ],
    [
      'tools',
      {
        register(def) {
          registeredTool = def
          return () => {}
        },
      },
    ],
    [
      'agents',
      {
        list: () => [...agentsMap.values()],
        get: (id) => agentsMap.get(id),
        async create(opts) {
          const msgs = []
          const ag = {
            id: opts.sessionId,
            status: 'idle',
            options: opts.agentOptions,
            session: { header: { id: opts.sessionId, cwd: opts.meta?.cwd || '' } },
            followup: (m) => msgs.push(m),
            steer: (m) => msgs.push(m),
            _msgs: msgs,
          }
          agentsMap.set(opts.sessionId, ag)
          return { agent: ag }
        },
      },
    ],
    ['attachments', attachmentsStore],
  ])
  if (overrides.llm) services.set('llm', overrides.llm)
  if (overrides.sessionQuery) services.set('sessionQuery', overrides.sessionQuery)
  if (overrides.connection) services.set('connection', overrides.connection)

  const ctx = {
    root: undefined,
    get: (k) => services.get(k),
    on(event, listener) {
      listeners.push({ event, listener })
      return () => {}
    },
    effect(cb) {
      const d = cb()
      if (typeof d === 'function') disposers.push(d)
      return () => {}
    },
    inject(names, cb) {
      const ok = names.every((n) => services.has(n))
      if (ok) {
        const sub = { ...ctx }
        for (const n of names) sub[n] = services.get(n)
        cb(sub)
      }
    },
    logger: { exporter: () => () => {}, error() {}, warn() {}, info() {}, debug() {} },
  }
  mod.apply(ctx)

  const apiRoute = routes.find((r) => r.path === '/dsh-todo-board/api')
  const eventsRoute = routes.find((r) => r.path === '/dsh-todo-board/events')

  async function api(method, body) {
    const req = {
      method,
      url: '/dsh-todo-board/api',
      headers: { host: '127.0.0.1:3080', 'content-type': 'application/json' },
      async *[Symbol.asyncIterator]() {
        if (body !== undefined) yield Buffer.from(JSON.stringify(body), 'utf8')
      },
    }
    const res = { status: 0, text: '' }
    await apiRoute.handler(req, {
      writeHead(s) {
        res.status = s
      },
      end(chunk) {
        res.text = chunk === undefined ? '' : String(chunk)
      },
    })
    return { status: res.status, json: JSON.parse(res.text) }
  }

  return {
    routes,
    apiRoute,
    eventsRoute,
    listeners,
    tool: () => registeredTool,
    api,
    agentsMap,
    teardown() {
      for (const d of disposers) d()
    },
  }
}

// ============================================================================
// 1. Issue #3: Container removal, clearVerified, nested reparent, undo, boot heal
// ============================================================================
{
  const home = mkdtempSync(join(tmpdir(), 'dshtb-v1-i3-'))
  try {
    // Seed a dirty legacy board.json with an orphaned child pointing to a nonexistent container
    mkdirSync(join(home, 'todo-board'), { recursive: true })
    writeFileSync(
      join(home, 'todo-board', 'board.json'),
      JSON.stringify({
        version: 1,
        seq: 1,
        todos: [
          {
            id: 'legacy-orphan',
            title: '历史遗留孤儿子待办',
            dirPath: 'D:\\work',
            mode: 'resume',
            aiDone: true,
            verified: false,
            sourceSessionId: 'sess-legacy',
            runIn: { kind: 'after', id: 'deleted-container-id' },
          },
        ],
      }),
      'utf8',
    )

    const h = makeHostHarness(home)
    const initialSnap = (await h.api('GET')).json
    const healed = initialSnap.todos.find((t) => t.id === 'legacy-orphan')
    assert.ok(healed, 'legacy orphan row loaded')
    assert.equal(healed.runIn.kind, 'session', 'Issue #3 boot migration healed dangling after -> session')
    assert.equal(healed.ownerSessionId, 'sess-legacy', 'and restored its ownerSessionId so it is visible again')

    // Create container + nested child + grandchild via tool batch add
    const caller = { id: 'sess-A', session: { header: { id: 'sess-A', cwd: 'D:\\work' } } }
    const added = await h.tool().execute(
      {
        action: 'add',
        items: [
          { title: '容器 A', mode: 'newSession' },
          { title: '子项 B', mode: 'resume', parent: 0 },
          { title: '孙项 C', mode: 'resume', parent: 1 },
        ],
      },
      { agent: caller },
    )
    assert.equal(added.todos.length, 3)
    const [idA, idB, idC] = added.todos.map((t) => t.id)

    // Delete middle container B -> grandchild C must promote up to container A
    const delB = (await h.api('POST', { action: 'remove', id: idB })).json
    assert.equal(delB.ok, true)
    assert.equal(delB.reparentedCount, 1, 'removing middle container reports 1 reparented child')
    assert.ok(delB.undoId, 'returns undoId')
    const afterDelB = delB.snapshot.todos.find((t) => t.id === idC)
    assert.deepEqual(afterDelB.runIn, { kind: 'after', id: idA }, 'grandchild C promoted to surviving container A')

    // Undo deletion of B -> B restored AND C re-attached under B!
    const undone = (await h.api('POST', { action: 'undo', undoId: delB.undoId })).json
    assert.equal(undone.ok, true)
    assert.equal(undone.restoredCount, 1)
    assert.ok(undone.snapshot.todos.some((t) => t.id === idB), 'B restored')
    const afterUndoC = undone.snapshot.todos.find((t) => t.id === idC)
    assert.deepEqual(afterUndoC.runIn, { kind: 'after', id: idB }, 'undo restores C -> B parent link')

    // Now delete root container A -> B promotes to sess-A, C stays under B
    const delA = (await h.api('POST', { action: 'remove', id: idA })).json
    assert.equal(delA.reparentedCount, 1)
    const afterDelAB = delA.snapshot.todos.find((t) => t.id === idB)
    assert.deepEqual(afterDelAB.runIn, { kind: 'session', id: 'sess-A' })
    assert.equal(afterDelAB.ownerSessionId, 'sess-A', 'promoted child keeps visible ownerSessionId')

    // Verify B (container of C) and call clearVerified -> C must NOT become orphan!
    await h.api('POST', { action: 'patch', id: idB, patch: { verified: true } })
    const cleared = (await h.api('POST', { action: 'clearVerified' })).json
    assert.equal(cleared.ok, true)
    assert.equal(cleared.removedCount, 1)
    assert.equal(cleared.reparentedCount, 1, 'clearVerified reparents unverified child of verified container')
    const afterClearC = cleared.snapshot.todos.find((t) => t.id === idC)
    assert.equal(afterClearC.ownerSessionId, 'sess-A', 'child C stays owned & visible after clearVerified')

    h.teardown()
    console.log('v1-issue3 OK — remove, clearVerified, nested promotion, undo & boot orphan heal all verified')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

// ============================================================================
// 2. Multi-image single removal + appendImages (fixes 0.13.5 bug)
// ============================================================================
{
  const home = mkdtempSync(join(tmpdir(), 'dshtb-v1-img-'))
  try {
    const h = makeHostHarness(home)
    const created = (
      await h.api('POST', {
        action: 'create',
        title: '双图测试',
        images: [
          { data: Buffer.from('a').toString('base64'), mediaType: 'image/png', name: '1.png' },
          { data: Buffer.from('b').toString('base64'), mediaType: 'image/png', name: '2.png' },
        ],
      })
    ).json
    assert.equal(created.ok, true)
    assert.equal(created.todo.images.length, 2)
    const id = created.todo.id
    const [img1, img2] = created.todo.images

    // Remove only 1 of 2 images via removeAttachmentId
    const removed1 = (
      await h.api('POST', { action: 'patch', id, patch: { removeAttachmentId: img1.attachmentId } })
    ).json
    assert.equal(removed1.ok, true, 'removing 1 of 2 images succeeds')
    assert.equal(removed1.todo.images.length, 1)
    assert.equal(removed1.todo.images[0].attachmentId, img2.attachmentId)

    // Append a new image onto existing row
    const appended = (
      await h.api('POST', {
        action: 'patch',
        id,
        patch: {
          appendImages: [{ data: Buffer.from('c').toString('base64'), mediaType: 'image/webp', name: '3.webp' }],
        },
      })
    ).json
    assert.equal(appended.ok, true)
    assert.equal(appended.todo.images.length, 2)

    h.teardown()
    console.log('v1-images OK — single image removal on multi-image todo & appendImages verified')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

// ============================================================================
// 3. Workflow: autoContinue pause, startQueue, verifyAllDone, handoffSummary preserve note
// ============================================================================
{
  const home = mkdtempSync(join(tmpdir(), 'dshtb-v1-wf-'))
  try {
    const sent = []
    const agentsMap = new Map([
      [
        'sess-1',
        {
          id: 'sess-1',
          status: 'idle',
          options: { provider: 'deepseek', model: 'deepseek-chat' },
          session: { header: { id: 'sess-1', cwd: 'D:\\proj' } },
          followup: (m) => sent.push(m),
          steer: (m) => sent.push(m),
        },
      ],
    ])
    const llm = {
      async listModels() {
        return [{ id: 'deepseek-chat', inputModalities: ['text'] }]
      },
      async *stream() {
        yield { type: 'text-delta', text: '- 目标：完成交接测试\n- 已完成：前置步骤' }
      },
    }
    const sessionQuery = {
      async readSurface() {
        return { events: [{ message: { content: [{ type: 'text', text: '之前讨论了架构约束' }] } }] }
      },
    }

    const h = makeHostHarness(home, { agentsMap, llm, sessionQuery })

    // Create 2 remind todos in sess-1
    const t1 = (await h.api('POST', { action: 'create', title: '步骤1', mode: 'remind', dir: 'D:\\proj', sessionId: 'sess-1' })).json.todo
    const t2 = (await h.api('POST', { action: 'create', title: '步骤2', mode: 'remind', dir: 'D:\\proj', sessionId: 'sess-1' })).json.todo

    // startQueue converts remind -> resume and dispatches first item!
    const started = (
      await h.api('POST', {
        action: 'startQueue',
        filter: 'session',
        sessionId: 'sess-1',
        dispatchFirst: true,
      })
    ).json
    assert.equal(started.ok, true)
    assert.equal(started.updatedCount, 2)
    assert.equal(started.firstTodoId, t1.id)
    assert.equal(sent.length, 1, 'startQueue dispatched first item immediately')

    // Pause autoContinue -> turn-stopping must NOT dispatch t2
    await h.api('POST', { action: 'settings', settings: { autoContinue: false } })
    await h.api('POST', { action: 'patch', id: t1.id, patch: { aiDone: true } })
    const turnStop = h.listeners.find((l) => l.event === 'agent/turn-stopping')
    await turnStop.listener({ agent: agentsMap.get('sess-1'), signal: new AbortController().signal })
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(sent.length, 1, 'autoContinue=false pauses turn-end dispatch')

    // Resume autoContinue -> turn-stopping dispatches t2
    await h.api('POST', { action: 'settings', settings: { autoContinue: true } })
    await turnStop.listener({ agent: agentsMap.get('sess-1'), signal: new AbortController().signal })
    await new Promise((r) => setTimeout(r, 20))
    assert.equal(sent.length, 2, 'autoContinue=true resumes turn-end dispatch')

    // verifyAllDone verifies aiDone rows in scope
    await h.api('POST', { action: 'patch', id: t2.id, patch: { aiDone: true } })
    const verified = (await h.api('POST', { action: 'verifyAllDone', filter: 'session', sessionId: 'sess-1' })).json
    assert.equal(verified.ok, true)
    assert.equal(verified.verifiedCount, 2)

    // handoffSummary appends WITHOUT overwriting user's existing note
    const t3 = (
      await h.api('POST', {
        action: 'create',
        title: '换会话做收尾',
        mode: 'newSession',
        note: '用户手写的验收标准：必须跑通单测',
        dir: 'D:\\proj',
        sessionId: 'sess-1',
      })
    ).json.todo
    const runRes = (await h.api('POST', { action: 'run', id: t3.id, sessionId: 'sess-1' })).json
    assert.equal(runRes.ok, true)
    const afterT3 = runRes.snapshot.todos.find((t) => t.id === t3.id)
    assert.ok(afterT3.note.includes('用户手写的验收标准：必须跑通单测'), 'user note preserved')
    assert.ok(afterT3.note.includes(HANDOFF_MARK), 'handoff summary appended under marker')

    h.teardown()
    console.log('v1-workflow OK — startQueue, pause/resume autoContinue, verifyAllDone & non-destructive handoffSummary verified')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

// ============================================================================
// 4. Model tool: remove (approval-gated) + update.parentId (cycle-guarded)
// ============================================================================
{
  const home = mkdtempSync(join(tmpdir(), 'dshtb-v1-tool-'))
  try {
    const h = makeHostHarness(home)
    const gate = h.listeners.find((l) => l.event === 'tools/pre-execute').listener
    const remDecision = gate(
      { name: 'todo_board', arguments: { action: 'remove', id: 'abc' } },
      () => ({ kind: 'allow' }),
    )
    assert.equal(remDecision.kind, 'ask', 'tool action=remove requires approval')
    assert.ok(remDecision.reason.includes('删除待办'), 'approval dialog clearly states deletion')

    const caller = { id: 'sess-t', session: { header: { id: 'sess-t', cwd: 'D:\\t' } } }
    const addRes = await h.tool().execute(
      { action: 'add', items: [{ title: 'P' }, { title: 'Q' }] },
      { agent: caller },
    )
    const [pId, qId] = addRes.todos.map((t) => t.id)

    // Attach Q under P via update.parentId
    const upd1 = await h.tool().execute({ action: 'update', id: qId, parentId: pId }, { agent: caller })
    assert.equal(upd1.todos[0].parentId, pId, 'update.parentId sets container parent')

    // Reject cycle (P under Q)
    const cyc = await h.tool().execute({ action: 'update', id: pId, parentId: qId }, { agent: caller })
    assert.ok(cyc.message.includes('循环'), 'cycle rejected')

    // Remove P via tool -> Q reparented cleanly
    const rem = await h.tool().execute({ action: 'remove', id: pId }, { agent: caller })
    assert.ok(rem.message.includes('上提重挂'), 'tool remove reports reparented children')
    const listed = await h.tool().execute({ action: 'list' }, { agent: caller })
    assert.equal(listed.todos.length, 1)
    assert.equal(listed.todos[0].parentId, '', 'remaining child Q is cleanly promoted')

    h.teardown()
    console.log('v1-tool OK — approval-gated remove & cycle-guarded update.parentId verified')
  } finally {
    rmSync(home, { recursive: true, force: true })
  }
}

// ============================================================================
// 5. Real HTTP SSE `/dsh-todo-board/events`: trust fence + live push
// ============================================================================
{
  const home = mkdtempSync(join(tmpdir(), 'dshtb-v1-sse-'))
  const h = makeHostHarness(home)
  const server = createServer((req, res) => {
    const path = new URL(req.url, 'http://x').pathname
    const route = h.routes.find((r) => r.path === path)
    if (!route) {
      res.writeHead(404)
      res.end()
      return
    }
    route.handler(req, res)
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  const port = server.address().port
  try {
    // Rebound Host refused on SSE
    const badStatus = await new Promise((resolve, reject) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/dsh-todo-board/events', headers: { host: 'evil.example' } },
        (res) => {
          res.resume()
          resolve(res.statusCode)
        },
      )
      req.on('error', reject)
      req.end()
    })
    assert.equal(badStatus, 403, 'SSE refuses untrusted Host')

    // Live SSE receives `ready` then `board` when a todo is created
    const received = []
    await new Promise((resolve, reject) => {
      const req = httpRequest(
        { host: '127.0.0.1', port, path: '/dsh-todo-board/events', headers: { host: '127.0.0.1:' + port } },
        (res) => {
          assert.equal(res.statusCode, 200)
          assert.ok(String(res.headers['content-type']).includes('text/event-stream'))
          res.setEncoding('utf8')
          let buf = ''
          res.on('data', (chunk) => {
            buf += chunk
            if (buf.includes('event: ready') && received.length === 0) {
              received.push('ready')
              // Trigger a mutation over HTTP
              fetch('http://127.0.0.1:' + port + '/dsh-todo-board/api', {
                method: 'POST',
                headers: { 'content-type': 'application/json' },
                body: JSON.stringify({ action: 'create', title: 'SSE 推送验证' }),
              }).catch(reject)
            }
            if (buf.includes('event: board')) {
              received.push('board')
              req.destroy()
              resolve()
            }
          })
        },
      )
      req.on('error', (err) => {
        if (received.includes('board')) resolve()
        else reject(err)
      })
      req.end()
    })
    assert.deepEqual(received, ['ready', 'board'], 'SSE delivered initial ready and live board push')
    console.log('v1-sse OK — SSE trust fence and live mutation broadcast verified over real HTTP')
  } finally {
    h.teardown()
    await new Promise((r) => server.close(r))
    rmSync(home, { recursive: true, force: true })
  }
}

// ============================================================================
// 6. Client bundle structural & 0.2.2 integration checks
// ============================================================================
{
  const clientCode = readFileSync(join(ROOT, 'client', 'client.js'), 'utf8')
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
  assert.ok(clientCode.includes("const BUILD = '" + pkg.version + "'"), 'client BUILD matches package.json version')
  assert.ok(
    clientCode.includes('@layer dshtb.base, dshtb.theme, dshtb.components, dshtb.states;'),
    'Issue #4: layered CSS guarantees states layer always outranks theme tokens',
  )
  assert.ok(!clientCode.includes('data-cordis-badge'), 'Cordis DOM hijack removed')
  assert.ok(clientCode.includes('dshtb-mini'), 'Issue #5: hidden corner mini-dot implemented')

  // Execute client entry against a mock 0.2.2 context (with sidebarRightTabs, uiWorkspace, shortcuts)
  let captured
  const prevWin = globalThis.window
  const prevDoc = globalThis.document
  const headStyles = []
  globalThis.window = {
    __ModuleLoader__: { load: (e) => (captured = e) },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    innerWidth: 1280,
    innerHeight: 800,
  }
  globalThis.document = {
    createElement: (tag) => {
      const attrs = {}
      return {
        tagName: tag.toUpperCase(),
        textContent: '',
        setAttribute: (k, v) => (attrs[k] = v),
        getAttribute: (k) => attrs[k],
        remove() {},
      }
    },
    head: { appendChild: (el) => headStyles.push(el) },
  }
  try {
    new Function(clientCode)()
    const ReactStub = {
      Fragment: Symbol('Fragment'),
      createElement: (type, props, ...children) => ({ type, props, children }),
      useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
      useRef: (v) => ({ current: v }),
      useEffect: () => {},
      useMemo: (f) => f(),
    }
    const exp = captured.factory((id) => {
      if (id === 'react') return ReactStub
      throw new Error('unexpected require: ' + id)
    })
    assert.equal(exp.name, 'dsh-todo-board')
    assert.deepEqual(exp.inject, ['slots'], 'only slots is hard-required; 0.2.2 services are optional')

    const slotsReg = []
    const tabTypes = []
    const shortcutsReg = []
    const services = {
      uiWorkspace: { openSession() {} },
      sidebarRightTabs: { register: (d) => (tabTypes.push(d), () => {}) },
      sidebarRight: { openTab() {}, openTabIn() {}, tabsIn: () => [], closeIn() {} },
      shortcuts: { register: (d) => (shortcutsReg.push(d), () => {}) },
    }
    const mockCtx = {
      effect: (cb) => {
        const d = cb()
        return typeof d === 'function' ? d : () => {}
      },
      slots: {
        inject: (_name, fn) => fn(),
        register: (meta, comp) => {
          slotsReg.push({ meta, comp })
          return () => {}
        },
      },
      inject: (names, cb) => {
        const sub = { ...mockCtx, get: (k) => services[k] }
        for (const n of names) sub[n] = services[n]
        cb(sub)
      },
    }
    exp.apply(mockCtx)

    assert.equal(headStyles.length, 1, 'single layered style tag injected')
    assert.equal(headStyles[0].getAttribute('data-plugin'), 'dsh-todo-board', 'style tag carries data-plugin ownership')
    assert.ok(slotsReg.some((s) => s.meta.name === 'shell.overlay'), 'registers shell.overlay')
    assert.ok(slotsReg.some((s) => s.meta.name === 'sidebar.right.pane.tab' && s.meta.key === 'dsh-todo-board'), 'registers DSH 0.2.2 right sidebar tab body')
    assert.ok(slotsReg.some((s) => s.meta.name === 'sidebar.right.pane.tab.title' && s.meta.key === 'dsh-todo-board'), 'registers DSH 0.2.2 right sidebar tab title')
    assert.equal(tabTypes.length, 1, 'registers sidebarRightTabs type')
    assert.equal(tabTypes[0].kind, 'todo-board')
    assert.equal(shortcutsReg.length, 1, 'registers Alt+Shift+T shortcut')
    assert.equal(shortcutsReg[0].id, 'todo-board.toggle')

    console.log('v1-client-entry OK — 0.2.2 Right Sidebar, uiWorkspace, shortcuts & layered CSS verified')
  } finally {
    globalThis.window = prevWin
    globalThis.document = prevDoc
  }
}

console.log('\nall v1.0.0 contract checks passed')
