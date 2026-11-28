#!/usr/bin/env node
/**
 * Regenerate the README / marketplace screenshots for dsh-todo-board v1.0.0
 * by rendering the REAL `client/client.js` React components + REAL `@layer` CSS
 * inside headless Chromium (2x HiDPI).
 *
 *   node tools/capture-fixture.mjs
 *
 * Why this never silently drifts:
 *   - Loads the actual compiled `client/client.js` bundle through its module loader.
 *   - Installs the actual `<style data-dsh-todo-board>` sheet via `apply()`.
 *   - Mounts the real `FloatingTodoBoardHost`, `DockedTodoBoardHost`, and
 *     `DockedTodoBoardTitle` components registered on `ctx.slots`.
 *   - Drives Settings / Log / Parked / MiniDot states through real button clicks
 *     or real localStorage keys — zero hand-transcribed duplicate HTML!
 */

import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const OUT = process.env.DSHTB_OUT ? resolve(process.env.DSHTB_OUT) : join(ROOT, 'assets')
const PORT = Number(process.env.DSHTB_PORT ?? 9224)
const CHROME =
  process.env.DSHTB_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const BUILD = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version
const CLIENT_URL = pathToFileURL(join(ROOT, 'client', 'client.js')).href
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (!existsSync(CHROME)) {
  throw new Error('Chrome not found at ' + CHROME + ' (override via DSHTB_CHROME)')
}

// --------------------------------------------------------------- demo dataset

const MAIN_SESSION = 'sess-main-01'
const MAIN_DIR = String.raw`D:\work\todo-board`
const MAIN_DIR_KEY = MAIN_DIR.toLowerCase()
const OTHER_DIR = String.raw`D:\work\mcp-manager`

function makeThumbSvg(hue, accent, label) {
  return (
    'data:image/svg+xml;utf8,' +
    encodeURIComponent(
      `<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96" viewBox="0 0 96 96">` +
        `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
        `<stop offset="0%" stop-color="hsl(${hue} 42% 24%)"/>` +
        `<stop offset="100%" stop-color="hsl(${hue + 18} 38% 16%)"/>` +
        `</linearGradient></defs>` +
        `<rect width="96" height="96" rx="8" fill="url(#g)"/>` +
        `<rect x="10" y="14" width="76" height="10" rx="3" fill="hsl(${hue} 45% 36%)"/>` +
        `<rect x="10" y="32" width="50" height="8" rx="3" fill="${accent}" opacity="0.88"/>` +
        `<rect x="10" y="46" width="66" height="6" rx="2" fill="hsl(${hue} 30% 62%)" opacity="0.55"/>` +
        `<rect x="10" y="57" width="54" height="6" rx="2" fill="hsl(${hue} 30% 62%)" opacity="0.4"/>` +
        `<text x="10" y="82" font-family="Segoe UI,sans-serif" font-size="11" font-weight="700" fill="#e2e8f0" opacity="0.9">${label}</text>` +
        `</svg>`,
    )
  )
}

const THUMB_MAP = {
  'att-ui-1': makeThumbSvg(220, '#5b78ff', 'UI-1'),
  'att-ui-2': makeThumbSvg(156, '#3fb950', 'DIFF'),
  'att-err-1': makeThumbSvg(4, '#f85149', 'ERR'),
}

function demoSnapshot() {
  const now = Date.now()
  return {
    ok: true,
    revision: 18,
    storagePath: String.raw`D:\DSH\dsh-home\todo-board\board.json`,
    storageError: '',
    dirs: [MAIN_DIR, OTHER_DIR],
    settings: {
      autoContinue: true,
      handoffSummary: true,
      nudge: true,
      minChars: 200,
      minEntries: 2,
      maxTurnSessions: 10,
    },
    layout: null,
    logAlert: { sn: 3, at: now - 45_000 },
    todos: [
      {
        id: 't1',
        title: '重构宿主机模块化架构并修复父项删除孤儿（Issue #3）',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: true,
        verified: false,
        note: '验收：删容器待办后子项自动提升至存活父级，撤销后完整还原归属。',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 10,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: now - 600_000,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'done',
        targetAlive: true,
        runSessionId: MAIN_SESSION,
        createdAt: now - 3_600_000,
        updatedAt: now - 120_000,
      },
      {
        id: 't2',
        title: '接入 DSH 0.2.2 原生右侧栏 DockKit 与 Alt+Shift+T 快捷键',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: false,
        verified: false,
        note: '',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 20,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: now - 180_000,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'running',
        targetAlive: true,
        runSessionId: 'sess-a41f7c',
        createdAt: now - 3_000_000,
        updatedAt: now - 30_000,
      },
      {
        id: 't3',
        title: '独立会话执行 Chromium 浅深主题对比度验证（Issue #4）',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'newSession',
        aiDone: false,
        verified: false,
        note: '',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 30,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: now - 90_000,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'dispatched',
        targetAlive: true,
        runSessionId: 'sess-b82e10',
        createdAt: now - 2_400_000,
        updatedAt: now - 40_000,
      },
      {
        id: 't3-child',
        title: '补充角落 38px 迷你圆点与触屏焦点可见性测试（Issue #5）',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: false,
        verified: false,
        note: '',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 35,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'after', id: 't3' },
        ownerSessionId: 'sess-b82e10',
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: null,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'pending',
        targetAlive: true,
        runSessionId: '',
        createdAt: now - 2_100_000,
        updatedAt: now - 40_000,
      },
      {
        id: 't4',
        title: '发布前重拍 README 高清截图并核验 npm 打包体积',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'remind',
        aiDone: false,
        verified: false,
        note: '',
        images: [
          { attachmentId: 'att-ui-1', mediaType: 'image/png', name: 'theme-check.png' },
          { attachmentId: 'att-ui-2', mediaType: 'image/png', name: 'dock-diff.png' },
        ],
        schedule: '2026-11-29T09:30',
        dueAt: now + 43_200_000,
        remindedAt: null,
        order: 40,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: null,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'pending',
        targetAlive: true,
        runSessionId: '',
        createdAt: now - 1_800_000,
        updatedAt: now - 20_000,
      },
      {
        id: 't5',
        title: '视觉检查旧版文本模型附件拦截提示文案',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: false,
        verified: false,
        note: '',
        images: [{ attachmentId: 'att-err-1', mediaType: 'image/png', name: 'err.png' }],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 50,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: null,
        lostAt: now - 60_000,
        lostKind: 'image',
        lostReason: '目标模型未声明 image 输入能力',
        lostAttempts: 2,
        state: 'lost',
        targetAlive: true,
        runSessionId: '',
        createdAt: now - 1_200_000,
        updatedAt: now - 60_000,
      },
      {
        id: 't-done-1',
        title: '补齐 dsh-client-connection@0.2.2 信任围栏 162 项对表',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: true,
        verified: true,
        note: '',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 60,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: now - 7_200_000,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'done',
        targetAlive: true,
        runSessionId: MAIN_SESSION,
        createdAt: now - 7_500_000,
        updatedAt: now - 3_200_000,
      },
      {
        id: 't-done-2',
        title: '新增 SSE 实时推送路由 /dsh-todo-board/events 与心跳保活',
        dir: MAIN_DIR_KEY,
        dirPath: MAIN_DIR,
        dirLabel: MAIN_DIR,
        mode: 'resume',
        aiDone: true,
        verified: true,
        note: '',
        images: [],
        schedule: '',
        dueAt: null,
        remindedAt: null,
        order: 70,
        sourceSessionId: MAIN_SESSION,
        runIn: { kind: 'session', id: MAIN_SESSION },
        ownerSessionId: MAIN_SESSION,
        sourceSessionTitle: 'dsh-todo-board v1.0.0 升级',
        dispatchedAt: now - 5_400_000,
        lostAt: null,
        lostKind: '',
        lostReason: '',
        lostAttempts: 0,
        state: 'done',
        targetAlive: true,
        runSessionId: MAIN_SESSION,
        createdAt: now - 5_800_000,
        updatedAt: now - 2_800_000,
      },
    ],
  }
}

function demoLogs() {
  const base = Date.now() - 180_000
  return {
    cursor: 5,
    since: 0,
    truncated: false,
    dropped: 0,
    file: String.raw`D:\DSH\dsh-home\todo-board\log.ndjson`,
    fileOff: false,
    fileError: '',
    fileBytes: 4210,
    lines: [
      {
        sn: 1,
        ts: base + 1_000,
        level: 'info',
        source: 'dsh-todo-board',
        logger: 'dsh-todo-board',
        detail: 'SSE /dsh-todo-board/events connected · revision=18 (0.2.2 fence OK)',
      },
      {
        sn: 2,
        ts: base + 24_000,
        level: 'info',
        source: 'dsh-todo-board',
        logger: 'dsh-todo-board',
        detail: 'reparented 1 child todo after container removal (undo window 120s)',
      },
      {
        sn: 3,
        ts: base + 68_000,
        level: 'warn',
        source: 'dsh-todo-board',
        logger: 'dsh-todo-board',
        detail: 'dispatch failed attempt 2 · id=t5 · 图片被拒（目标模型不支持 image 输入）',
      },
      {
        sn: 4,
        ts: base + 112_000,
        level: 'warn',
        source: 'dsh-todo-board',
        logger: 'dsh-todo-board',
        detail: 'rejected untrusted request from 192.168.1.9 (suppressed duplicates by host; token=***)',
      },
      {
        sn: 5,
        ts: base + 150_000,
        level: 'error',
        source: 'dsh-todo-board',
        logger: 'dsh-todo-board',
        detail: 'dispatch aborted: model capabilities missing image modality · retry scheduled in 2m',
      },
    ],
  }
}

// --------------------------------------------------------------- theme tokens

const LIGHT_VARS = `
  --dsw-alias-bg-base: #f8fafc;
  --dsw-alias-bg-overlay: #ffffff;
  --dsw-alias-bg-layer-1: #f4f7fb;
  --dsw-alias-bg-layer-2: #e9eff7;
  --dsw-alias-border-l1: #e2e8f0;
  --dsw-alias-border-l2: #cbd5e1;
  --dsw-alias-label-primary: #0f172a;
  --dsw-alias-label-secondary: #64748b;
  --dsw-alias-brand-primary: #2f6bff;
  --dsw-alias-state-success-primary: #129a58;
  --dsw-alias-state-warn-primary: #c4760b;
  --dsw-alias-state-error-primary: #d92d2d;
`

const DARK_VARS = `
  --dsw-alias-bg-base: #13161e;
  --dsw-alias-bg-overlay: #1b1e26;
  --dsw-alias-bg-layer-1: #222631;
  --dsw-alias-bg-layer-2: #2b303e;
  --dsw-alias-border-l1: #343948;
  --dsw-alias-border-l2: #484f63;
  --dsw-alias-label-primary: #eceef4;
  --dsw-alias-label-secondary: #98a1b5;
  --dsw-alias-brand-primary: #5b78ff;
  --dsw-alias-state-success-primary: #3fb950;
  --dsw-alias-state-warn-primary: #d29922;
  --dsw-alias-state-error-primary: #f85149;
`

// --------------------------------------------------------------- micro-React runtime (in-page)

const MICRO_REACT_JS = `
(() => {
  const SVG_NS = 'http://www.w3.org/2000/svg';
  const SVG_TAGS = new Set(['svg','path','rect','circle','line','polyline','polygon','g','defs','linearGradient','stop','text']);
  const ATTR_MAP = {
    className: 'class',
    htmlFor: 'for',
    strokeWidth: 'stroke-width',
    strokeLinecap: 'stroke-linecap',
    strokeLinejoin: 'stroke-linejoin',
    viewBox: 'viewBox',
    tabIndex: 'tabindex',
    readOnly: 'readonly',
    autoFocus: 'autofocus',
  };

  const Fragment = Symbol('Fragment');
  const instances = new Map();
  const roots = [];
  let activeInst = null;
  let hookIdx = 0;
  let scheduled = false;

  function shallowDiff(a, b) {
    if (!a || !b || a.length !== b.length) return true;
    for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return true;
    return false;
  }

  function scheduleRender() {
    if (scheduled) return;
    scheduled = true;
    queueMicrotask(() => {
      scheduled = false;
      for (const r of roots) renderRoot(r);
    });
  }

  function getInst(key) {
    let inst = instances.get(key);
    if (!inst) {
      inst = { hooks: [], pendingEffects: [], cleanups: [] };
      instances.set(key, inst);
    }
    return inst;
  }

  const React = {
    Fragment,
    createElement(type, props, ...children) {
      const flat = [];
      const push = (c) => {
        if (c === null || c === undefined || c === false || c === true) return;
        if (Array.isArray(c)) { for (const x of c) push(x); return; }
        flat.push(c);
      };
      push(children);
      return { type, props: props || {}, children: flat };
    },
    useState(init) {
      const inst = activeInst;
      const idx = hookIdx++;
      if (!(idx in inst.hooks)) {
        inst.hooks[idx] = typeof init === 'function' ? init() : init;
      }
      const setState = (next) => {
        const prev = inst.hooks[idx];
        const val = typeof next === 'function' ? next(prev) : next;
        if (!Object.is(prev, val)) {
          inst.hooks[idx] = val;
          scheduleRender();
        }
      };
      return [inst.hooks[idx], setState];
    },
    useRef(init) {
      const inst = activeInst;
      const idx = hookIdx++;
      if (!(idx in inst.hooks)) inst.hooks[idx] = { current: init };
      return inst.hooks[idx];
    },
    useMemo(fn, deps) {
      const inst = activeInst;
      const idx = hookIdx++;
      const prev = inst.hooks[idx];
      if (!prev || shallowDiff(prev.deps, deps)) {
        const val = fn();
        inst.hooks[idx] = { deps, val };
        return val;
      }
      return prev.val;
    },
    useEffect(fn, deps) {
      const inst = activeInst;
      const idx = hookIdx++;
      const prev = inst.hooks[idx];
      if (!prev || deps === undefined || shallowDiff(prev.deps, deps)) {
        inst.hooks[idx] = { deps, fn };
        inst.pendingEffects.push({ idx, fn });
      }
    },
  };

  function toDom(vnode, path, inSvg) {
    if (vnode === null || vnode === undefined || vnode === false || vnode === true) {
      return document.createDocumentFragment();
    }
    if (typeof vnode === 'string' || typeof vnode === 'number') {
      return document.createTextNode(String(vnode));
    }
    if (Array.isArray(vnode)) {
      const frag = document.createDocumentFragment();
      vnode.forEach((child, i) => frag.appendChild(toDom(child, path + '.' + i, inSvg)));
      return frag;
    }
    if (vnode.type === Fragment) {
      const frag = document.createDocumentFragment();
      vnode.children.forEach((child, i) => frag.appendChild(toDom(child, path + '.f' + i, inSvg)));
      return frag;
    }
    if (typeof vnode.type === 'function') {
      const key = path + ':' + (vnode.type.name || 'fn') + (vnode.props && vnode.props.key != null ? '#' + vnode.props.key : '');
      const inst = getInst(key);
      const prevInst = activeInst;
      const prevIdx = hookIdx;
      activeInst = inst;
      hookIdx = 0;
      let rendered;
      try {
        rendered = vnode.type(Object.assign({}, vnode.props, { children: vnode.children }));
      } finally {
        activeInst = prevInst;
        hookIdx = prevIdx;
      }
      return toDom(rendered, key, inSvg);
    }

    const tag = vnode.type;
    const isSvg = inSvg || SVG_TAGS.has(tag);
    const el = isSvg ? document.createElementNS(SVG_NS, tag) : document.createElement(tag);
    const props = vnode.props || {};
    for (const [k, v] of Object.entries(props)) {
      if (k === 'key' || k === 'children' || v === undefined || v === null || v === false) continue;
      if (k === 'ref') {
        if (typeof v === 'function') v(el);
        else if (v && typeof v === 'object') v.current = el;
        continue;
      }
      if (k === 'style' && typeof v === 'object') {
        for (const [sk, sv] of Object.entries(v)) {
          if (sv !== undefined && sv !== null) el.style[sk] = String(sv);
        }
        continue;
      }
      if (k.startsWith('on') && typeof v === 'function') {
        el.addEventListener(k.slice(2).toLowerCase(), v);
        continue;
      }
      if (k === 'checked' || k === 'disabled' || k === 'value') {
        el[k] = v;
        if (k === 'checked' && v) el.setAttribute('checked', '');
        if (k === 'disabled' && v) el.setAttribute('disabled', '');
        if (k === 'value' && tag !== 'textarea') el.setAttribute('value', String(v));
        continue;
      }
      const attr = ATTR_MAP[k] || k;
      el.setAttribute(attr, v === true ? '' : String(v));
    }
    vnode.children.forEach((child, i) => {
      const k = child && typeof child === 'object' && child.props && child.props.key != null ? 'k' + child.props.key : String(i);
      el.appendChild(toDom(child, path + '/' + tag + ':' + k, isSvg));
    });
    return el;
  }

  function flushEffects() {
    for (const inst of instances.values()) {
      if (inst.pendingEffects.length === 0) continue;
      const list = inst.pendingEffects.splice(0);
      for (const eff of list) {
        if (typeof inst.cleanups[eff.idx] === 'function') {
          try { inst.cleanups[eff.idx](); } catch {}
        }
        try {
          const clean = eff.fn();
          inst.cleanups[eff.idx] = typeof clean === 'function' ? clean : null;
        } catch {}
      }
    }
  }

  function renderRoot(r) {
    r.container.innerHTML = '';
    r.container.appendChild(toDom(React.createElement(r.Comp, r.props), r.id, false));
    flushEffects();
  }

  window.__MiniReact = React;
  window.__mountComp = (id, container, Comp, props) => {
    const r = { id, container, Comp, props };
    roots.push(r);
    renderRoot(r);
  };
})();
`

// --------------------------------------------------------------- page builder

function buildPage({ title, extraCss, bodyHtml, initScript }) {
  const snap = demoSnapshot()
  const logs = demoLogs()
  return `<!doctype html>
<html>
<head>
<meta charset="utf-8">
<title>${title}</title>
<style>
  *, *::before, *::after { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    font: 13px/1.5 -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", system-ui, sans-serif;
    -webkit-font-smoothing: antialiased;
  }
  .theme-light { ${LIGHT_VARS} }
  .theme-dark  { ${DARK_VARS} }
  ${extraCss}
</style>
</head>
<body>
${bodyHtml}
<script>${MICRO_REACT_JS}</script>
<script>
  const SNAP = ${JSON.stringify(snap)};
  const LOGS = ${JSON.stringify(logs)};
  const THUMBS = ${JSON.stringify(THUMB_MAP)};

  // Mock EventSource so the live SSE green pulse activates authentically.
  window.EventSource = class MockEventSource {
    constructor() {
      this.readyState = 1;
      this._listeners = {};
      setTimeout(() => {
        if (typeof this.onopen === 'function') this.onopen({});
        for (const fn of (this._listeners.ready || [])) fn({ data: JSON.stringify({ revision: SNAP.revision }) });
      }, 15);
    }
    addEventListener(type, fn) {
      if (!this._listeners[type]) this._listeners[type] = [];
      this._listeners[type].push(fn);
    }
    close() { this.readyState = 2; }
  };

  // Mock fetch for board snapshot & logs.
  window.fetch = async (url) => {
    const u = String(url);
    if (u.includes('logs=1')) {
      return { ok: true, status: 200, json: async () => ({ ...SNAP, logs: LOGS }) };
    }
    return { ok: true, status: 200, json: async () => SNAP };
  };

  // Replace /dsh-todo-board/image?id=... src with inline SVG data URLs.
  const origSetAttribute = Element.prototype.setAttribute;
  Element.prototype.setAttribute = function(name, value) {
    if (name === 'src' && typeof value === 'string' && value.includes('/dsh-todo-board/image?id=')) {
      const id = decodeURIComponent(value.split('id=')[1].split('&')[0]);
      if (THUMBS[id]) value = THUMBS[id];
    }
    return origSetAttribute.call(this, name, value);
  };

  window.__ModuleLoader__ = { load(entry) { window.__entry = entry } };
</script>
<script src="${CLIENT_URL}"></script>
<script>
  window.__bootPlugin = () => {
    const registered = {};
    const exp = window.__entry.factory((id) => {
      if (id === 'react') return window.__MiniReact;
      throw new Error('unexpected require: ' + id);
    });
    const ctx = {
      effect: (cb) => { cb(); return () => {}; },
      slots: {
        inject: (_name, fn) => fn(),
        register: (meta, Comp) => {
          const k = meta.key ? meta.name + ':' + meta.key : meta.name;
          registered[k] = Comp;
          return () => {};
        },
      },
      inject: (deps, fn) => {
        if (deps.includes('uiWorkspace')) {
          fn({ effect: (cb) => { cb(); return () => {}; }, uiWorkspace: { openSession: () => {} } });
        }
        if (deps.includes('sidebarRightTabs')) {
          fn({
            effect: (cb) => { cb(); return () => {}; },
            slots: ctx.slots,
            sidebarRightTabs: { register: () => () => {} },
            sidebarRight: { openTab: () => {}, openTabIn: () => {}, tabsIn: () => [], closeIn: () => {}, isExpanded: () => true, toggleExpanded: () => {} },
          });
        }
        if (deps.includes('shortcuts')) {
          fn({ effect: (cb) => { cb(); return () => {}; }, shortcuts: { register: () => () => {} } });
        }
      },
    };
    exp.apply(ctx);
    return registered;
  };

  window.__sessionProps = (extra) => Object.assign({
    sessionId: ${JSON.stringify(MAIN_SESSION)},
    useSessions: (sel) => sel({
      byId: {
        ${JSON.stringify(MAIN_SESSION)}: { id: ${JSON.stringify(MAIN_SESSION)}, cwd: ${JSON.stringify(MAIN_DIR)}, title: 'dsh-todo-board v1.0.0 升级', retainedBy: { mainView: 1 } },
        'sess-a41f7c': { id: 'sess-a41f7c', cwd: ${JSON.stringify(MAIN_DIR)}, title: '右侧栏 DockKit 适配' },
        'sess-b82e10': { id: 'sess-b82e10', cwd: ${JSON.stringify(MAIN_DIR)}, title: 'Chromium 视觉验收' },
      },
    }),
  }, extra || null);
</script>
<script>
  (async () => {
    try {
      ${initScript}
      window.__ready = { ok: true };
    } catch (e) {
      window.__ready = { ok: false, error: String(e && e.stack ? e.stack : e) };
    }
  })();
</script>
</body>
</html>`
}

// --------------------------------------------------------------- 4 curated shots

const SHOTS = [
  {
    file: 'screenshot-1.png',
    title: 'hero — v1.0.0 dark native floating panel',
    view: { width: 1200, height: 920 },
    clip: '.hero-stage',
    page: () =>
      buildPage({
        title: 'dsh-todo-board v1.0.0 Hero',
        extraCss: `
          body { background: #0d1017; display: flex; justify-content: center; align-items: flex-start; padding: 0; }
          .hero-stage {
            position: relative;
            width: 1120px;
            padding: 36px 44px 36px 48px;
            background:
              radial-gradient(920px 580px at 74% 16%, #232a42 0%, #161a24 54%, #10131b 100%);
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 40px;
            overflow: hidden;
          }
          .hero-stage::before {
            content: '';
            position: absolute; inset: 0;
            background-image:
              linear-gradient(rgba(255,255,255,0.03) 1px, transparent 1px),
              linear-gradient(90deg, rgba(255,255,255,0.03) 1px, transparent 1px);
            background-size: 32px 32px;
            pointer-events: none;
          }
          .hero-copy {
            position: relative; z-index: 1;
            flex: 0 0 430px;
            color: #eef2ff;
          }
          .hero-pill {
            display: inline-flex; align-items: center; gap: 8px;
            padding: 5px 12px; border-radius: 999px;
            background: rgba(91, 120, 255, 0.16);
            border: 1px solid rgba(91, 120, 255, 0.38);
            color: #a5b8ff; font-size: 12px; font-weight: 600;
            letter-spacing: 0.02em; margin-bottom: 18px;
          }
          .hero-h1 {
            margin: 0 0 12px; font-size: 34px; line-height: 1.18; font-weight: 800;
            letter-spacing: -0.02em; color: #ffffff;
          }
          .hero-sub {
            margin: 0 0 24px; font-size: 15px; line-height: 1.65; color: #9ea8c2;
          }
          .hero-list {
            list-style: none; margin: 0 0 26px; padding: 0;
            display: flex; flex-direction: column; gap: 11px;
          }
          .hero-list li {
            display: flex; align-items: flex-start; gap: 10px;
            font-size: 13.5px; line-height: 1.45; color: #d6dcf0;
          }
          .hero-dot {
            flex: 0 0 7px; width: 7px; height: 7px; border-radius: 50%;
            margin-top: 6px; background: #5b78ff; box-shadow: 0 0 10px rgba(91,120,255,.7);
          }
          .hero-dot.ok { background: #3fb950; box-shadow: 0 0 10px rgba(63,185,80,.65); }
          .hero-kbd {
            display: inline-flex; align-items: center; gap: 8px;
            padding: 8px 13px; border-radius: 10px;
            background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.1);
            font-size: 12px; color: #a7b0c8;
          }
          .hero-kbd kbd {
            padding: 2px 6px; border-radius: 5px;
            background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.16);
            font: 600 11px/1.2 ui-monospace, Consolas, monospace; color: #f8fafc;
          }
          .hero-panel { position: relative; z-index: 1; flex: 0 0 510px; }
          .hero-panel .dshtb-root {
            position: relative !important; top: auto !important; left: auto !important;
            right: auto !important; bottom: auto !important;
            width: 510px !important; height: auto !important; max-height: none !important;
          }
          .hero-panel .dshtb-card { max-height: none !important; height: auto !important; }
          .hero-panel .dshtb-list { max-height: none !important; overflow: visible !important; }
        `,
        bodyHtml: `
          <div class="hero-stage theme-dark">
            <div class="hero-copy">
              <div class="hero-pill">v${BUILD} · DSH 0.2.2 Native Ready</div>
              <h1 class="hero-h1">dsh-todo-board</h1>
              <p class="hero-sub">给 DeepSeek Harness 的跨会话任务队列与验收板：一次只派一件事，AI 干完自动续跑下一件。</p>
              <ul class="hero-list">
                <li><span class="hero-dot"></span><span><b>四形态自由切换</b>：浮窗 / 停靠条 / 角落小圆点 / DSH 0.2.2 原生右侧栏</span></li>
                <li><span class="hero-dot ok"></span><span><b>双勾选显式验收</b>：AI 勾左框高亮「✓ 验收」，你勾右框才归档</span></li>
                <li><span class="hero-dot"></span><span><b>SSE 实时推送 + 撤销保护</b>：删父项自动提升子项，120 秒一键撤销</span></li>
                <li><span class="hero-dot ok"></span><span><b>全流程掌控</b>：一键启动队列、全局暂停、搜索筛选、Ctrl+V 贴图</span></li>
              </ul>
              <div class="hero-kbd"><span>随时呼出 / 隐藏</span><kbd>Alt</kbd>+<kbd>Shift</kbd>+<kbd>T</kbd></div>
            </div>
            <div class="hero-panel" id="mount-hero"></div>
          </div>
        `,
        initScript: `
          localStorage.clear();
          localStorage.setItem('dsh.todoBoard.skin.v1', 'theme');
          localStorage.setItem('dsh.todoBoard.density.v1', 'comfortable');
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'open');
          localStorage.setItem('dsh.todoBoard.dockMode.v1', 'float');
          localStorage.setItem('dsh.todoBoard.sections.v1', JSON.stringify({ list: true, done: true }));
          const regs = window.__bootPlugin();
          window.__mountComp('hero', document.getElementById('mount-hero'), regs['shell.overlay'], window.__sessionProps());
          await new Promise((r) => setTimeout(r, 180));
        `,
      }),
  },
  {
    file: 'screenshot-2.png',
    title: 'themes & density — light, dark, compact comparison',
    view: { width: 1360, height: 960 },
    clip: '.gallery-stage',
    page: () =>
      buildPage({
        title: 'dsh-todo-board v1.0.0 Themes & Density',
        extraCss: `
          body { background: #eef2f8; }
          .gallery-stage {
            width: 1320px;
            padding: 28px 28px 26px;
            background: linear-gradient(180deg, #f3f6fb 0%, #e9eef7 100%);
          }
          .gallery-head {
            display: flex; align-items: baseline; justify-content: space-between;
            margin: 0 0 18px;
          }
          .gallery-head h2 { margin: 0; font-size: 18px; font-weight: 700; color: #0f172a; }
          .gallery-head span { font-size: 12.5px; color: #475569; }
          .gallery-grid {
            display: grid; grid-template-columns: repeat(3, 1fr); gap: 20px; align-items: start;
          }
          .gal-card { display: flex; flex-direction: column; gap: 10px; }
          .gal-frame {
            border-radius: 14px; padding: 14px;
            box-shadow: 0 8px 24px rgba(15, 23, 42, 0.08);
          }
          .gal-frame.on-light { background: #e8eef7; border: 1px solid #d4dfee; }
          .gal-frame.on-dark  { background: #10131a; border: 1px solid #262c3d; }
          .gal-label {
            display: flex; align-items: center; justify-content: space-between;
            font-size: 12.5px; font-weight: 700; color: #1e293b; padding: 0 4px;
          }
          .gal-label small { font-weight: 500; color: #64748b; }
          .gal-mount .dshtb-root {
            position: relative !important; top: auto !important; left: auto !important;
            right: auto !important; bottom: auto !important;
            width: 100% !important; height: auto !important; max-height: none !important;
          }
          .gal-mount .dshtb-card { max-height: 750px !important; height: auto !important; }
        `,
        bodyHtml: `
          <div class="gallery-stage">
            <div class="gallery-head">
              <h2>原生跟随 DSH 深浅主题 + 正交密度体系</h2>
              <span>@layer 四层级联 + color-mix(in oklab) · 彻底解决浅色主题复选框白底白字（Issue #4）</span>
            </div>
            <div class="gallery-grid">
              <div class="gal-card">
                <div class="gal-frame on-light theme-light"><div class="gal-mount" id="m-light"></div></div>
                <div class="gal-label"><span>随主题 · 浅色 DSH（默认）</span><small>theme + comfortable</small></div>
              </div>
              <div class="gal-card">
                <div class="gal-frame on-dark theme-dark"><div class="gal-mount" id="m-dark"></div></div>
                <div class="gal-label"><span>随主题 · 深色 DSH</span><small>theme + comfortable</small></div>
              </div>
              <div class="gal-card">
                <div class="gal-frame on-dark theme-dark"><div class="gal-mount" id="m-compact"></div></div>
                <div class="gal-label"><span>清爽蓝白 · 紧凑密度</span><small>light + compact</small></div>
              </div>
            </div>
          </div>
        `,
        initScript: `
          // Show 3 crisp active items + 2 verified items so both blue AI tick & green verified tick shine without clipping
          SNAP.todos = SNAP.todos.filter((t) => ['t1', 't2', 't3', 't3-child', 't-done-1', 't-done-2'].includes(t.id));
          localStorage.clear();
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'open');
          localStorage.setItem('dsh.todoBoard.dockMode.v1', 'float');
          localStorage.setItem('dsh.todoBoard.sections.v1', JSON.stringify({ list: true, done: true }));
          const regs = window.__bootPlugin();

          localStorage.setItem('dsh.todoBoard.skin.v1', 'theme');
          localStorage.setItem('dsh.todoBoard.density.v1', 'comfortable');
          window.__mountComp('g-light', document.getElementById('m-light'), regs['shell.overlay'], window.__sessionProps());

          localStorage.setItem('dsh.todoBoard.skin.v1', 'theme');
          localStorage.setItem('dsh.todoBoard.density.v1', 'comfortable');
          window.__mountComp('g-dark', document.getElementById('m-dark'), regs['shell.overlay'], window.__sessionProps());

          localStorage.setItem('dsh.todoBoard.skin.v1', 'light');
          localStorage.setItem('dsh.todoBoard.density.v1', 'compact');
          window.__mountComp('g-compact', document.getElementById('m-compact'), regs['shell.overlay'], window.__sessionProps());

          await new Promise((r) => setTimeout(r, 220));
        `,
      }),
  },
  {
    file: 'screenshot-3.png',
    title: 'four form factors — 0.2.2 docked sidebar + parked bar + 38px mini-dot',
    view: { width: 1200, height: 820 },
    clip: '.forms-stage',
    page: () =>
      buildPage({
        title: 'dsh-todo-board v1.0.0 Form Factors',
        extraCss: `
          body { background: #0f131b; }
          .forms-stage {
            width: 1120px; padding: 30px 32px;
            background: radial-gradient(900px 560px at 22% 18%, #1e2436 0%, #131720 60%, #0e1118 100%);
            color: #e8ecf8;
          }
          .forms-head {
            display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 20px;
          }
          .forms-head h2 { margin: 0; font-size: 18px; font-weight: 700; color: #fff; }
          .forms-head span { font-size: 12.5px; color: #94a0bc; }
          .forms-grid {
            display: grid; grid-template-columns: 580px 1fr; gap: 26px; align-items: stretch;
          }
          .mock-window {
            border-radius: 14px; overflow: hidden;
            border: 1px solid #2e3446; background: #141720;
            box-shadow: 0 18px 42px rgba(0,0,0,0.42);
            display: flex; flex-direction: column; height: 640px;
          }
          .mock-topbar {
            height: 36px; flex: 0 0 36px;
            background: #1a1e28; border-bottom: 1px solid #2a3040;
            display: flex; align-items: center; justify-content: space-between; padding: 0 14px;
            font-size: 12px; color: #98a2ba;
          }
          .mock-dots { display: flex; gap: 6px; }
          .mock-dots i { width: 10px; height: 10px; border-radius: 50%; display: block; background: #373f54; }
          .mock-body { flex: 1; display: grid; grid-template-columns: 168px 1fr; min-height: 0; }
          .mock-chat {
            padding: 18px 14px; border-right: 1px solid #2a3040;
            background: #13161f; display: flex; flex-direction: column; gap: 12px;
          }
          .mock-chat .bub {
            border-radius: 10px; padding: 10px 11px; font-size: 11.5px; line-height: 1.5;
            background: #1d2230; color: #95a0b8; border: 1px solid #293044;
          }
          .mock-chat .bub.me { background: rgba(91,120,255,0.16); border-color: rgba(91,120,255,0.34); color: #cdd8ff; }
          .mock-sidebar { display: flex; flex-direction: column; min-width: 0; min-height: 0; background: #1b1e26; }
          .mock-tabs {
            height: 34px; flex: 0 0 34px;
            display: flex; align-items: center; gap: 4px; padding: 0 10px;
            background: #171a22; border-bottom: 1px solid #2c3140;
          }
          .mock-tab {
            padding: 4px 10px; border-radius: 7px; font-size: 12px; color: #8c96ae;
            display: inline-flex; align-items: center;
          }
          .mock-tab.on { background: #242937; color: #f1f5f9; font-weight: 600; border: 1px solid #353c4f; }
          .mock-dock-body { flex: 1; min-height: 0; position: relative; }
          .forms-right { display: flex; flex-direction: column; gap: 18px; }
          .form-box {
            border-radius: 14px; padding: 18px 20px;
            background: rgba(255,255,255,0.035); border: 1px solid #2c3244;
            display: flex; flex-direction: column; gap: 14px;
          }
          .form-box h3 { margin: 0; font-size: 14px; font-weight: 700; color: #f1f5f9; display: flex; align-items: center; justify-content: space-between; }
          .form-box h3 span { font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 999px; background: rgba(91,120,255,0.18); color: #a5b8ff; }
          .form-box p { margin: 0; font-size: 12.5px; line-height: 1.55; color: #9aa4bc; }
          .demo-well {
            border-radius: 11px; padding: 20px 18px;
            background: #10131b; border: 1px dashed #2f364a;
            display: flex; align-items: center; justify-content: center;
            min-height: 84px; position: relative;
          }
          .demo-well.mini-row { justify-content: space-around; min-height: 106px; }
          .demo-well .dshtb-root {
            position: relative !important; top: auto !important; left: auto !important;
            right: auto !important; bottom: auto !important; width: auto !important; height: auto !important;
          }
          .mini-demo-item { display: flex; flex-direction: column; align-items: center; gap: 10px; }
          .mini-demo-cap { font-size: 11.5px; color: #94a0bc; }
          .mini-light-pad {
            padding: 16px 26px; border-radius: 10px; background: #eef3fb;
            display: flex; align-items: center; justify-content: center;
          }
          .mini-dark-pad {
            padding: 16px 26px; border-radius: 10px; background: #191d28; border: 1px solid #2b3143;
            display: flex; align-items: center; justify-content: center;
          }
        `,
        bodyHtml: `
          <div class="forms-stage theme-dark">
            <div class="forms-head">
              <h2>四形态自由切换 · DSH 0.2.2 原生右侧栏 + 移动端角落圆点</h2>
              <span>同一份板子状态 · 按浏览器独立记忆显示形态 · 支持 Alt+Shift+T 一键呼出</span>
            </div>
            <div class="forms-grid">
              <div class="mock-window">
                <div class="mock-topbar">
                  <div class="mock-dots"><i></i><i></i><i></i></div>
                  <span>DeepSeek Harness 0.2.2 · 原生右侧栏 DockKit 停靠态</span>
                  <span>Alt+Shift+T</span>
                </div>
                <div class="mock-body">
                  <div class="mock-chat">
                    <div class="bub me">/todo 把 v1.0.0 升级拆成可执行步骤</div>
                    <div class="bub">已写入 5 条待办并开始自动执行，进度将通过 SSE 实时同步至右侧栏。</div>
                    <div class="bub">✓ 已完成第 1 步，自动续跑第 2 步…</div>
                  </div>
                  <div class="mock-sidebar">
                    <div class="mock-tabs">
                      <span class="mock-tab">文件</span>
                      <span class="mock-tab on" id="mount-tab-title"></span>
                    </div>
                    <div class="mock-dock-body" id="mount-docked"></div>
                  </div>
                </div>
              </div>
              <div class="forms-right">
                <div class="form-box">
                  <h3>一行停靠条（parked）<span>零遮挡摘要</span></h3>
                  <p>点标题栏收起按钮，整板折叠为单行摘要条，实时显示未完成数、当前待办与待验收数量；支持拖动，点击任意处展开。</p>
                  <div class="demo-well theme-dark" id="mount-parked"></div>
                </div>
                <div class="form-box">
                  <h3>角落悬浮圆点（hidden · Issue #5）<span>38 × 38 px</span></h3>
                  <p>专为窄屏 / 移动端与全屏专注模式打造：收为角落可拖拽圆点并带未完成角标，且窄屏（&lt; 768px）位置不覆盖桌面端配置。</p>
                  <div class="demo-well mini-row">
                    <div class="mini-demo-item">
                      <div class="mini-dark-pad theme-dark" id="mount-mini-dark"></div>
                      <span class="mini-demo-cap">深色主题圆点</span>
                    </div>
                    <div class="mini-demo-item">
                      <div class="mini-light-pad theme-light" id="mount-mini-light"></div>
                      <span class="mini-demo-cap">浅色主题圆点</span>
                    </div>
                  </div>
                </div>
                <div class="form-box">
                  <h3>向后兼容承诺<span>0.1.7 ~ 0.2.2+</span></h3>
                  <p>右侧栏、会话跳转与快捷键全部通过 <code>ctx.inject</code> 可选挂载：在 DSH 0.2.2+ 自动解锁完整原生体验，在旧版 DSH 自动平稳回退浮窗形态。</p>
                </div>
              </div>
            </div>
          </div>
        `,
        initScript: `
          localStorage.clear();
          localStorage.setItem('dsh.todoBoard.skin.v1', 'theme');
          localStorage.setItem('dsh.todoBoard.density.v1', 'compact');
          localStorage.setItem('dsh.todoBoard.sections.v1', JSON.stringify({ list: true, done: false }));
          const regs = window.__bootPlugin();

          // Docked sidebar tab title + body
          window.__mountComp('tab-title', document.getElementById('mount-tab-title'), regs['sidebar.right.pane.tab.title:dsh-todo-board'], {});
          localStorage.setItem('dsh.todoBoard.dockMode.v1', 'float');
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'open');
          window.__mountComp('docked', document.getElementById('mount-docked'), regs['sidebar.right.pane.tab:dsh-todo-board'], window.__sessionProps());

          // Parked one-line pill
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'parked');
          window.__mountComp('parked', document.getElementById('mount-parked'), regs['shell.overlay'], window.__sessionProps());

          // Hidden 38x38 mini-dot (dark & light)
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'hidden');
          window.__mountComp('mini-dark', document.getElementById('mount-mini-dark'), regs['shell.overlay'], window.__sessionProps());
          window.__mountComp('mini-light', document.getElementById('mount-mini-light'), regs['shell.overlay'], window.__sessionProps());

          await new Promise((r) => setTimeout(r, 220));
        `,
      }),
  },
  {
    file: 'screenshot-4.png',
    title: 'settings & developer log — workflow controls + redacted logs',
    view: { width: 1180, height: 860 },
    clip: '.dual-stage',
    page: () =>
      buildPage({
        title: 'dsh-todo-board v1.0.0 Settings & Developer Log',
        extraCss: `
          body { background: #10131b; }
          .dual-stage {
            width: 1100px; padding: 28px 30px;
            background: linear-gradient(180deg, #161a24 0%, #10131b 100%);
            color: #eef2ff;
          }
          .dual-head {
            display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 18px;
          }
          .dual-head h2 { margin: 0; font-size: 18px; font-weight: 700; color: #fff; }
          .dual-head span { font-size: 12.5px; color: #94a0bc; }
          .dual-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 24px; align-items: start; }
          .dual-col { display: flex; flex-direction: column; gap: 10px; }
          .dual-cap { font-size: 12.5px; font-weight: 700; color: #cbd5e1; padding: 0 4px; display: flex; justify-content: space-between; }
          .dual-cap small { font-weight: 500; color: #8c96ae; }
          .dual-mount .dshtb-root {
            position: relative !important; top: auto !important; left: auto !important;
            right: auto !important; bottom: auto !important;
            width: 100% !important; height: auto !important; max-height: none !important;
          }
          .dual-mount .dshtb-card { height: 616px !important; max-height: 616px !important; }
          .dual-mount .dshtb-logview { flex: 1 !important; }
          .dual-mount .dshtb-loglist { max-height: none !important; flex: 1 !important; }
        `,
        bodyHtml: `
          <div class="dual-stage theme-dark">
            <div class="dual-head">
              <h2>设置中心与按需开发者日志</h2>
              <span>工作流参数写入 board.json 跨端同步 · 日志平时零载荷，落盘与导出全路径脱敏</span>
            </div>
            <div class="dual-grid">
              <div class="dual-col">
                <div class="dual-mount" id="mount-settings"></div>
                <div class="dual-cap"><span>设置页（6 项宿主机参数 + 浏览器偏好）</span><small>自动接续 / 交接摘要 / 规划阈值</small></div>
              </div>
              <div class="dual-col">
                <div class="dual-mount" id="mount-logs"></div>
                <div class="dual-cap"><span>开发者日志页（按需拉取 + 凭证脱敏）</span><small>级别筛选 / 来源筛选 / 导出 .txt</small></div>
              </div>
            </div>
          </div>
        `,
        initScript: `
          localStorage.clear();
          localStorage.setItem('dsh.todoBoard.skin.v1', 'theme');
          localStorage.setItem('dsh.todoBoard.density.v1', 'comfortable');
          localStorage.setItem('dsh.todoBoard.viewMode.v2', 'open');
          localStorage.setItem('dsh.todoBoard.dockMode.v1', 'float');
          const regs = window.__bootPlugin();

          const sEl = document.getElementById('mount-settings');
          const lEl = document.getElementById('mount-logs');
          window.__mountComp('set', sEl, regs['shell.overlay'], window.__sessionProps());
          window.__mountComp('log', lEl, regs['shell.overlay'], window.__sessionProps());

          await new Promise((r) => setTimeout(r, 140));
          // Click real Settings button on left panel & real Log button on right panel
          const setBtn = sEl.querySelector('button[title*="设置"]');
          const logBtn = lEl.querySelector('button[title*="日志"]');
          if (!setBtn || !logBtn) throw new Error('missing settings/log header buttons');
          setBtn.click();
          logBtn.click();
          await new Promise((r) => setTimeout(r, 140));
          // Enable info level chip on the Log view so all 5 curated entries show cleanly
          const infoBtn = [...lEl.querySelectorAll('.dshtb-logbar button')].find((b) => b.textContent.trim() === 'info');
          if (infoBtn) infoBtn.click();
          await new Promise((r) => setTimeout(r, 140));
        `,
      }),
  },
]

// --------------------------------------------------------------- CDP driver

async function jsonOverHttp(path, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let last = 'no attempt'
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}${path}`)
      if (res.ok) return await res.json()
      last = `HTTP ${res.status}`
    } catch (err) {
      last = err.message
    }
    await sleep(200)
  }
  throw new Error(`DevTools endpoint :${PORT}${path} unreachable: ${last}`)
}

class Cdp {
  constructor(ws) {
    this.ws = ws
    this.seq = 0
    this.pending = new Map()
    ws.addEventListener('message', (event) => {
      let msg
      try {
        msg = JSON.parse(typeof event.data === 'string' ? event.data : '')
      } catch {
        return
      }
      const waiter = msg.id === undefined ? undefined : this.pending.get(msg.id)
      if (!waiter) return
      this.pending.delete(msg.id)
      if (msg.error) waiter.reject(new Error(`${msg.error.message} (${waiter.method})`))
      else waiter.resolve(msg.result)
    })
  }

  static async connect(url) {
    const ws = new WebSocket(url)
    await new Promise((res, rej) => {
      ws.addEventListener('open', res, { once: true })
      ws.addEventListener('error', () => rej(new Error('DevTools websocket failed')), { once: true })
    })
    return new Cdp(ws)
  }

  send(method, params = {}, timeoutMs = 30000) {
    const id = ++this.seq
    return new Promise((res, rej) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) rej(new Error(`${method} timed out`))
      }, timeoutMs)
      this.pending.set(id, {
        method,
        resolve: (v) => {
          clearTimeout(timer)
          res(v)
        },
        reject: (e) => {
          clearTimeout(timer)
          rej(e)
        },
      })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (res.exceptionDetails) {
      const text =
        res.exceptionDetails.exception?.description ?? res.exceptionDetails.text ?? 'unknown'
      throw new Error(`evaluate failed: ${text}`)
    }
    return res.result?.value
  }

  async navigate(url) {
    const loaded = new Promise((res) => {
      const once = (event) => {
        const msg = JSON.parse(typeof event.data === 'string' ? event.data : '{}')
        if (msg.method === 'Page.loadEventFired') {
          this.ws.removeEventListener('message', once)
          res()
        }
      }
      this.ws.addEventListener('message', once)
    })
    await this.send('Page.navigate', { url })
    await loaded
  }

  async shot(file, clip) {
    const params = { format: 'png' }
    if (clip) {
      params.clip = { ...clip, scale: 1 }
      params.captureBeyondViewport = true
    }
    const { data } = await this.send('Page.captureScreenshot', params)
    writeFileSync(file, Buffer.from(data, 'base64'))
    return file
  }
}

// --------------------------------------------------------------- main

async function main() {
  const workDir = mkdtempSync(join(tmpdir(), 'dshtb-capture-'))
  const profileDir = join(workDir, 'profile')

  const chrome = spawn(
    CHROME,
    [
      '--headless=new',
      '--no-sandbox',
      '--disable-gpu',
      '--hide-scrollbars',
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-extensions',
      '--disable-background-networking',
      '--allow-file-access-from-files',
      `--user-data-dir=${profileDir}`,
      `--remote-debugging-port=${PORT}`,
      '--window-size=1440,1080',
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  try {
    const version = await jsonOverHttp('/json/version')
    const targets = await jsonOverHttp('/json/list')
    const pageTarget = targets.find((t) => t.type === 'page')
    if (!pageTarget) throw new Error('no page target in Chromium')
    const cdp = await Cdp.connect(pageTarget.webSocketDebuggerUrl)
    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')

    mkdirSync(OUT, { recursive: true })
    const written = []

    for (const shot of SHOTS) {
      await cdp.send('Emulation.setDeviceMetricsOverride', {
        width: shot.view.width,
        height: shot.view.height,
        deviceScaleFactor: 2,
        mobile: false,
      })
      const htmlPath = join(workDir, shot.file.replace(/\.png$/, '.html'))
      writeFileSync(htmlPath, shot.page(), 'utf8')
      await cdp.navigate(pathToFileURL(htmlPath).href)

      // Wait for window.__ready
      let ready = null
      for (let i = 0; i < 40; i++) {
        ready = await cdp.evaluate('window.__ready || null')
        if (ready) break
        await sleep(100)
      }
      if (!ready || !ready.ok) {
        throw new Error(`${shot.file} failed to boot: ${ready ? ready.error : 'timeout'}`)
      }
      await sleep(150)

      const rect = await cdp.evaluate(`(() => {
        const el = document.querySelector(${JSON.stringify(shot.clip)});
        if (!el) return null;
        const r = el.getBoundingClientRect();
        return { x: Math.max(0, Math.floor(r.x)), y: Math.max(0, Math.floor(r.y)), width: Math.ceil(r.width), height: Math.ceil(r.height) };
      })()`)
      if (!rect) throw new Error(`${shot.file}: clip selector ${shot.clip} not found`)

      const outPath = join(OUT, shot.file)
      await cdp.shot(outPath, rect)
      const bytes = readFileSync(outPath).length
      written.push({ file: shot.file, title: shot.title, bytes, clip: rect })
      console.log(
        `${shot.file}  ${String(Math.round(bytes / 1024)).padStart(4)} KiB  ${rect.width}×${rect.height}@2x  (${shot.title})`,
      )
    }

    console.log(JSON.stringify({ ok: true, browser: version.Browser, files: written }, null, 2))
  } finally {
    try {
      chrome.kill()
    } catch {}
    await sleep(250)
    try {
      rmSync(workDir, { recursive: true, force: true })
    } catch {}
  }
}

main().catch((err) => {
  console.error('capture failed: ' + (err && err.stack ? err.stack : err))
  process.exitCode = 1
})
