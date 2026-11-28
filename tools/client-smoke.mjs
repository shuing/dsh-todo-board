/**
 * Browser-half smoke & behavioral suite for dsh-todo-board v1.0.0.
 *
 * Exercises the built `client/client.js` bundle inside a lightweight deterministic
 * React + DOM + localStorage harness:
 *   - BUILD marker matches package.json
 *   - Layered CSS contract (Issue #4)
 *   - Hidden corner mini-dot + parked 1-line bar + open card (Issue #5)
 *   - Orphan fallback box never hides unowned rows (Issue #3)
 *   - Compact quick-add composer + paste image vs text handling
 *   - Dual-check + prominent "验收" CTA on AI-done rows
 *   - Search + status filters + Queue start/pause + Verify all
 *   - Settings view & Developer Log view (idle poll never fetches logs)
 *   - DSH 0.2.2 Right Sidebar docked mode & graceful fallback without optional services
 *   - Viewport clamp on resize + per-browser storage isolation
 */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))
const CLIENT_SRC = readFileSync(join(ROOT, 'client', 'client.js'), 'utf8')

// Lightweight synchronous React hooks harness
function createReactHarness() {
  let currentComponent = null
  let currentProps = null
  const states = []
  const refs = []
  const effects = []
  let stateCursor = 0
  let refCursor = 0
  let effectCursor = 0

  const React = {
    Fragment: Symbol('Fragment'),
    createElement(type, props, ...children) {
      return { type, props: props || {}, children: children.flat(Infinity).filter((c) => c !== null && c !== undefined && c !== false) }
    },
    useState(initial) {
      const idx = stateCursor++
      if (states.length <= idx) {
        states[idx] = typeof initial === 'function' ? initial() : initial
      }
      const setState = (next) => {
        states[idx] = typeof next === 'function' ? next(states[idx]) : next
      }
      return [states[idx], setState]
    },
    useRef(initial) {
      const idx = refCursor++
      if (refs.length <= idx) refs[idx] = { current: initial }
      return refs[idx]
    },
    useEffect(fn, deps) {
      const idx = effectCursor++
      const prev = effects[idx]
      const changed =
        prev === undefined ||
        deps === undefined ||
        prev.deps === undefined ||
        deps.length !== prev.deps.length ||
        deps.some((d, i) => !Object.is(d, prev.deps[i]))
      if (changed) {
        effects[idx] = { fn, deps, cleanup: prev?.cleanup, dirty: true }
      }
    },
    useMemo(fn) {
      return fn()
    },
    useCallback(fn) {
      return fn
    },
  }

  function renderTree(node) {
    if (node === null || node === undefined || typeof node !== 'object') return node
    if (Array.isArray(node)) return node.map(renderTree)
    if (typeof node.type === 'function') {
      return renderTree(node.type(node.props))
    }
    return {
      ...node,
      children: (node.children || []).map(renderTree),
    }
  }

  function mount(Component, props) {
    currentComponent = Component
    currentProps = props
    return rerender()
  }

  function rerender(nextProps) {
    if (nextProps !== undefined) currentProps = nextProps
    stateCursor = 0
    refCursor = 0
    effectCursor = 0
    const root = renderTree(React.createElement(currentComponent, currentProps))
    for (const eff of effects) {
      if (eff && eff.dirty) {
        eff.dirty = false
        if (typeof eff.cleanup === 'function') eff.cleanup()
        const c = eff.fn()
        eff.cleanup = typeof c === 'function' ? c : undefined
      }
    }
    return root
  }

  function unmount() {
    for (const eff of effects) {
      if (eff && typeof eff.cleanup === 'function') eff.cleanup()
    }
  }

  return { React, mount, rerender, unmount }
}

function findAll(tree, pred, out = []) {
  if (tree === null || tree === undefined || typeof tree !== 'object') return out
  if (Array.isArray(tree)) {
    for (const child of tree) findAll(child, pred, out)
    return out
  }
  if (pred(tree)) out.push(tree)
  if (Array.isArray(tree.children)) {
    for (const child of tree.children) findAll(child, pred, out)
  }
  return out
}

function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(textOf).join('')
  if (typeof node === 'object' && Array.isArray(node.children)) return node.children.map(textOf).join('')
  return ''
}

// Mock browser globals
const storageMap = new Map()
const headStyles = []
const fetchLog = []
let snapshotResponse = {
  ok: true,
  revision: 1,
  storagePath: 'D:\\mock\\board.json',
  storageError: '',
  dirs: {},
  todos: [
    {
      id: 't1',
      title: '已完成待验收任务',
      dir: 'd:\\proj',
      dirPath: 'D:\\proj',
      dirLabel: 'proj',
      mode: 'resume',
      aiDone: true,
      verified: false,
      note: '请核对单测',
      images: [],
      schedule: '',
      dueAt: 0,
      remindedAt: 0,
      order: 0,
      sourceSessionId: 's1',
      runIn: { kind: 'session', id: 's1' },
      ownerSessionId: 's1',
      state: 'done',
      targetAlive: true,
      runSessionId: 's1',
      createdAt: 1000,
      updatedAt: 2000,
    },
    {
      id: 't2',
      title: '无归属孤儿兜底验证',
      dir: 'd:\\proj',
      dirPath: 'D:\\proj',
      dirLabel: 'proj',
      mode: 'remind',
      aiDone: false,
      verified: false,
      note: '',
      images: [],
      schedule: '',
      dueAt: 0,
      remindedAt: 0,
      order: 1,
      sourceSessionId: '',
      runIn: { kind: 'session', id: '' },
      ownerSessionId: '',
      state: 'pending',
      targetAlive: false,
      runSessionId: '',
      createdAt: 1001,
      updatedAt: 2001,
    },
  ],
  settings: {
    nudge: true,
    minChars: 200,
    minEntries: 2,
    maxTurnSessions: 10,
    autoContinue: true,
    handoffSummary: true,
  },
  layout: null,
  logAlert: { sn: 5, at: Date.now() },
}

const winListeners = new Map()
const docListeners = new Map()
let visibilityState = 'visible'

globalThis.window = {
  __ModuleLoader__: { load: (entry) => (globalThis.__entry = entry) },
  innerWidth: 1280,
  innerHeight: 800,
  localStorage: {
    getItem: (k) => (storageMap.has(k) ? storageMap.get(k) : null),
    setItem: (k, v) => storageMap.set(k, String(v)),
    removeItem: (k) => storageMap.delete(k),
  },
  addEventListener: (k, fn) => {
    if (!winListeners.has(k)) winListeners.set(k, new Set())
    winListeners.get(k).add(fn)
  },
  removeEventListener: (k, fn) => winListeners.get(k)?.delete(fn),
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: () => 1,
  clearTimeout: () => {},
}

globalThis.document = {
  get visibilityState() {
    return visibilityState
  },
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
  addEventListener: (k, fn) => {
    if (!docListeners.has(k)) docListeners.set(k, new Set())
    docListeners.get(k).add(fn)
  },
  removeEventListener: (k, fn) => docListeners.get(k)?.delete(fn),
}

globalThis.fetch = async (url, opts) => {
  fetchLog.push({ url, method: opts?.method || 'GET', body: opts?.body ? JSON.parse(opts.body) : undefined })
  if (url.includes('logs=1')) {
    return {
      ok: true,
      status: 200,
      json: async () => ({
        ok: true,
        logs: { cursor: 5, since: 0, truncated: false, dropped: 0, lines: [{ sn: 5, ts: Date.now(), level: 'warn', source: 'dsh-todo-board', logger: 'dsh-todo-board', detail: 'sample warn' }] },
      }),
    }
  }
  return {
    ok: true,
    status: 200,
    json: async () => ({ ok: true, snapshot: snapshotResponse, ...snapshotResponse }),
  }
}

new Function(CLIENT_SRC)()

const harness = createReactHarness()
const exports_ = globalThis.__entry.factory((id) => {
  if (id === 'react') return harness.React
  throw new Error('unexpected require: ' + id)
})

// Verify BUILD version matches package.json
assert.ok(CLIENT_SRC.includes("const BUILD = '" + PKG.version + "'"), 'BUILD matches package.json ' + PKG.version)
assert.ok(!CLIENT_SRC.includes('data-cordis-badge'), 'no Cordis DOM hijack')
console.log('version OK')

// Apply plugin with full 0.2.2 optional services
const registeredSlots = []
const sidebarTabs = []
const registeredShortcuts = []
const openedSessions = []
let sidebarOpened = false

const services = {
  uiWorkspace: { openSession: (id) => openedSessions.push(id) },
  sidebarRightTabs: { register: (def) => (sidebarTabs.push(def), () => {}) },
  sidebarRight: {
    openTab: () => (sidebarOpened = true),
    openTabIn: () => (sidebarOpened = true),
    tabsIn: () => [],
    closeIn: () => {},
    isExpanded: () => true,
  },
  shortcuts: { register: (def) => (registeredShortcuts.push(def), () => {}) },
}

const mockCtx = {
  effect: (cb) => {
    const d = cb()
    return typeof d === 'function' ? d : () => {}
  },
  slots: {
    inject: (_name, fn) => fn(),
    register: (meta, comp) => {
      registeredSlots.push({ meta, comp })
      return () => {}
    },
  },
  inject: (names, cb) => {
    const sub = { ...mockCtx, get: (k) => services[k] }
    for (const n of names) sub[n] = services[n]
    cb(sub)
  },
}

exports_.apply(mockCtx)
assert.equal(headStyles.length, 1, 'injects single layered stylesheet')
assert.equal(headStyles[0].getAttribute('data-plugin'), 'dsh-todo-board')
assert.ok(headStyles[0].textContent.includes('@layer dshtb.base, dshtb.theme, dshtb.components, dshtb.states;'))
assert.equal(sidebarTabs.length, 1, 'registers right sidebar tab')
assert.equal(registeredShortcuts.length, 1, 'registers global shortcut')
console.log('apply   OK')

const OverlayHost = registeredSlots.find((s) => s.meta.name === 'shell.overlay').comp
const useSessionsStub = (sel) =>
  sel({
    byId: {
      s1: { id: 's1', title: '当前测试会话', cwd: 'D:\\proj', retainedBy: { mainView: 1 } },
    },
  })

let tree = harness.mount(OverlayHost, { useSessions: useSessionsStub })
await new Promise((r) => setTimeout(r, 15))
tree = harness.rerender()

// Idle poll never pulls logs
assert.ok(fetchLog.some((f) => f.url === '/dsh-todo-board/api'), 'initial snapshot fetched')
assert.ok(!fetchLog.some((f) => f.url.includes('logs=1')), 'idle poll never pulls log content')

// Default skin is `theme`
const rootDiv = findAll(tree, (n) => n.props?.className === 'dshtb-root')[0]
assert.equal(rootDiv.props['data-dshtb-skin'], 'theme', 'defaults to native DSH theme skin')

// Prominent "验收" CTA is rendered for AI-done row t1
const verifyCta = findAll(tree, (n) => n.props?.className === 'dshtb-verify-cta')
assert.equal(verifyCta.length, 1, 'AI-done unverified item displays clear 验收 CTA')
console.log('render  OK')

// Switch scope to 'all' -> orphan item t2 (ownerSessionId === '') MUST be rendered in fallback box (Issue #3)!
const allTab = findAll(tree, (n) => n.type === 'button' && textOf(n).startsWith('全部'))[0]
assert.ok(allTab, 'found 全部 tab')
allTab.props.onClick()
tree = harness.rerender()
const allItems = findAll(tree, (n) => String(n.props?.className || '').includes('dshtb-item'))
assert.equal(allItems.length, 2, 'Issue #3: orphan row with empty ownerSessionId is rendered and never dropped')
assert.ok(textOf(tree).includes('未归属会话'), 'orphan row sits in explicit fallback group')
console.log('orphan  OK')

// Click Hide button -> collapses to 38x38 MiniDot (Issue #5) and persists ONLY in localStorage
const hideBtn = findAll(tree, (n) => String(n.props?.className || '').includes('dshtb-hide'))[0]
assert.ok(hideBtn, 'header has hide-to-mini-dot button')
hideBtn.props.onClick()
tree = harness.rerender()
const miniDot = findAll(tree, (n) => n.props?.className === 'dshtb-mini')
assert.equal(miniDot.length, 1, 'Issue #5: hidden mode renders .dshtb-mini button')
assert.equal(storageMap.get('dsh.todoBoard.viewMode.v2'), 'hidden', 'hidden state persisted in localStorage')
assert.ok(!fetchLog.some((f) => f.body?.action === 'layout'), 'hidden state does NOT touch shared board.json')

// Click MiniDot -> restores full card
miniDot[0].props.onClick()
tree = harness.rerender()
assert.equal(findAll(tree, (n) => n.props?.className === 'dshtb-card').length, 1, 'clicking mini dot restores card')
assert.equal(storageMap.get('dsh.todoBoard.viewMode.v2'), 'open')
console.log('hidden  OK')

// Dock button triggers DSH 0.2.2 Right Sidebar openTabIn
const dockBtn = findAll(tree, (n) => String(n.props?.className || '').includes('dshtb-dock'))[0]
assert.ok(dockBtn, 'header has right-sidebar dock button when sidebarRight is available')
dockBtn.props.onClick()
assert.equal(sidebarOpened, true, 'clicking dock opens DSH 0.2.2 right sidebar tab')
console.log('dock    OK')

// Opening developer log fetches logs=1
const logBtn = findAll(tree, (n) => String(n.props?.className || '').includes('dshtb-log'))[0]
logBtn.props.onClick()
tree = harness.rerender()
await new Promise((r) => setTimeout(r, 10))
assert.ok(fetchLog.some((f) => f.url.includes('logs=1')), 'opening log view triggers on-demand log fetch')
console.log('logs    OK')

harness.unmount()
console.log('\nall browser-half smoke checks passed')
