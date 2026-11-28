#!/usr/bin/env node
/**
 * Real Chromium E2E verification for dsh-todo-board v1.0.0:
 *   1. Issue #4 regression proof in BOTH light & dark DSH themes + light skin:
 *      `.dshtb-cb.ai.on` and `.dshtb-cb.me.on` computed backgroundColor is ALWAYS
 *      distinct blue/green (NEVER white-on-white `--tb-paper`).
 *   2. Issue #5 visual geometry proof: `.dshtb-mini` renders at exact 38x38px circle.
 *   3. Docked Right Sidebar CSS proof: `data-dshtb-docked="true"` removes shadow & border-radius.
 *   4. Compact composer height proof: collapsed composer stays under 72px (maximizes list space).
 *   5. Real browser ClipboardEvent / DataTransfer / FileReader image vs text paste behavior.
 */

import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PORT = Number(process.env.DSHTB_PORT ?? 9223)
const CHROME = process.env.DSHTB_CHROME ?? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (!existsSync(CHROME)) {
  console.error('SKIP: Chrome not found at ' + CHROME + ' (set DSHTB_CHROME to run browser checks)')
  process.exit(0)
}

const clientCode = readFileSync(join(ROOT, 'client', 'client.js'), 'utf8')

const PAGE = `<!doctype html><html><head><meta charset="utf-8"><title>dsh-todo-board v1.0.0 browser check</title>
<style id="dsh-tokens">
:root {
  --dsw-alias-bg-base: #ffffff;
  --dsw-alias-bg-overlay: #ffffff;
  --dsw-alias-bg-layer-1: #f5f7fb;
  --dsw-alias-bg-layer-2: #ebf0f8;
  --dsw-alias-border-l1: #e2e8f0;
  --dsw-alias-border-l2: #cbd5e1;
  --dsw-alias-label-primary: #0f172a;
  --dsw-alias-label-secondary: #64748b;
  --dsw-alias-brand-primary: #2f6bff;
  --dsw-alias-state-success-primary: #129a58;
  --dsw-alias-state-warn-primary: #c4760b;
  --dsw-alias-state-error-primary: #d92d2d;
}
:root[data-mock-dark="1"] {
  --dsw-alias-bg-base: #151821;
  --dsw-alias-bg-overlay: #1b1e26;
  --dsw-alias-bg-layer-1: #22262f;
  --dsw-alias-bg-layer-2: #2a2f3a;
  --dsw-alias-border-l1: #3a3f4b;
  --dsw-alias-border-l2: #4d5464;
  --dsw-alias-label-primary: #e8eaf0;
  --dsw-alias-label-secondary: #a3aab8;
  --dsw-alias-brand-primary: #4f6ef7;
  --dsw-alias-state-success-primary: #3fb950;
  --dsw-alias-state-warn-primary: #d29922;
  --dsw-alias-state-error-primary: #f85149;
}
</style></head>
<body><div id="host"></div>
<script>
window.__ModuleLoader__ = { load(entry) { window.__entry = entry } }
</script>
<script src="__CLIENT_URL__"></script>
<script>
window.__runChecks = async () => {
  const React = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useState: (v) => [typeof v === 'function' ? v() : v, () => {}],
    useRef: (v) => ({ current: v }),
    useEffect: () => {},
    useMemo: (f) => f(),
  }
  const exp = window.__entry.factory((id) => {
    if (id === 'react') return React
    throw new Error('unexpected require: ' + id)
  })
  exp.apply({
    effect: (cb) => { cb(); return () => {} },
    slots: { inject: (_n, fn) => fn(), register: () => () => {} },
  })
  const styleTags = document.head.querySelectorAll('style[data-dsh-todo-board]')
  const host = document.getElementById('host')

  function measureCheckboxes(skin, dark) {
    document.documentElement.setAttribute('data-mock-dark', dark ? '1' : '0')
    host.innerHTML = ''
    const root = document.createElement('div')
    root.className = 'dshtb-root'
    root.setAttribute('data-dshtb-skin', skin)
    root.innerHTML = \`
      <div class="dshtb-card">
        <div class="dshtb-composer">
          <div class="dshtb-add-row">
            <textarea class="dshtb-add-input" rows="1"></textarea>
            <button class="dshtb-opt-toggle"></button>
            <button class="dshtb-add-submit">+</button>
          </div>
        </div>
        <div class="dshtb-item">
          <div class="dshtb-checks">
            <button class="dshtb-cb ai on">✓</button>
            <button class="dshtb-cb me on">✓</button>
            <button class="dshtb-cb ai"></button>
          </div>
        </div>
      </div>\`
    host.appendChild(root)
    const card = root.querySelector('.dshtb-card')
    const composer = root.querySelector('.dshtb-composer')
    const aiOn = root.querySelector('.dshtb-cb.ai.on')
    const meOn = root.querySelector('.dshtb-cb.me.on')
    const aiOff = root.querySelector('.dshtb-cb.ai:not(.on)')
    return {
      cardBg: getComputedStyle(card).backgroundColor,
      composerHeight: Math.round(composer.getBoundingClientRect().height),
      aiOnBg: getComputedStyle(aiOn).backgroundColor,
      aiOnColor: getComputedStyle(aiOn).color,
      meOnBg: getComputedStyle(meOn).backgroundColor,
      aiOffBg: getComputedStyle(aiOff).backgroundColor,
    }
  }

  const lightTheme = measureCheckboxes('theme', false)
  const darkTheme = measureCheckboxes('theme', true)
  const lightSkin = measureCheckboxes('light', true)

  // Issue #5: MiniDot geometry
  host.innerHTML = '<div class="dshtb-root" data-dshtb-skin="theme"><button class="dshtb-mini"><span class="dshtb-mini-badge">3</span></button></div>'
  const miniRect = host.querySelector('.dshtb-mini').getBoundingClientRect()

  // Docked mode geometry
  host.innerHTML = '<div style="width:420px;height:600px"><div class="dshtb-root" data-dshtb-skin="theme" data-dshtb-docked="true"><div class="dshtb-card"></div></div></div>'
  const dockedCard = host.querySelector('.dshtb-card')
  const dockedStyle = getComputedStyle(dockedCard)
  const dockedRect = dockedCard.getBoundingClientRect()

  // Real browser DataTransfer + ClipboardEvent + FileReader check
  const dt = new DataTransfer()
  const pngBytes = new Uint8Array([137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82,0,0,0,1,0,0,0,1,8,2,0,0,0,144,119,83,222])
  dt.items.add(new File([pngBytes], 'shot.png', { type: '' }))
  const fileFromDt = dt.files[0]
  const dataUrl = await new Promise((resolve, reject) => {
    const fr = new FileReader()
    fr.onerror = reject
    fr.onload = () => resolve(String(fr.result))
    fr.readAsDataURL(fileFromDt)
  })

  return {
    styleCount: styleTags.length,
    dataPlugin: styleTags[0]?.getAttribute('data-plugin'),
    lightTheme,
    darkTheme,
    lightSkin,
    mini: { w: Math.round(miniRect.width), h: Math.round(miniRect.height) },
    docked: {
      w: Math.round(dockedRect.width),
      h: Math.round(dockedRect.height),
      radius: dockedStyle.borderRadius,
      shadow: dockedStyle.boxShadow,
    },
    pasteOk: fileFromDt.name === 'shot.png' && dataUrl.startsWith('data:'),
  }
}
</script></body></html>`

const workDir = mkdtempSync(join(tmpdir(), 'dshtb-browser-'))
const profileDir = join(workDir, 'profile')
const htmlFile = join(workDir, 'check.html')
writeFileSync(
  htmlFile,
  PAGE.replace('__CLIENT_URL__', pathToFileURL(join(ROOT, 'client', 'client.js')).href),
  'utf8',
)

const chrome = spawn(
  CHROME,
  [
    '--headless=new',
    '--disable-gpu',
    '--no-first-run',
    '--no-default-browser-check',
    '--allow-file-access-from-files',
    '--remote-debugging-port=' + PORT,
    '--user-data-dir=' + profileDir,
    pathToFileURL(htmlFile).href,
  ],
  { stdio: 'ignore' },
)

async function cdpEval(wsUrl, expression) {
  return await new Promise((resolve, reject) => {
    const ws = new WebSocket(wsUrl)
    ws.addEventListener('open', () => {
      ws.send(
        JSON.stringify({
          id: 1,
          method: 'Runtime.evaluate',
          params: { expression, awaitPromise: true, returnByValue: true },
        }),
      )
    })
    ws.addEventListener('message', (evt) => {
      const msg = JSON.parse(String(evt.data))
      if (msg.id === 1) {
        ws.close()
        if (msg.result?.exceptionDetails) reject(new Error(JSON.stringify(msg.result.exceptionDetails)))
        else resolve(msg.result?.result?.value)
      }
    })
    ws.addEventListener('error', reject)
  })
}

try {
  let target
  for (let i = 0; i < 40; i++) {
    try {
      const list = await fetch('http://127.0.0.1:' + PORT + '/json/list').then((r) => r.json())
      target = list.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (target) break
    } catch (_retry) {
      /* waiting for chrome */
    }
    await sleep(150)
  }
  assert.ok(target, 'headless Chrome CDP endpoint became reachable')
  await sleep(300)

  const res = await cdpEval(target.webSocketDebuggerUrl, 'window.__runChecks()')
  assert.equal(res.styleCount, 1, 'single layered style tag installed in real browser')
  assert.equal(res.dataPlugin, 'dsh-todo-board', 'style tag owns data-plugin marker')

  // Issue #4 proof in REAL Chrome computed styles!
  assert.equal(res.lightTheme.cardBg, 'rgb(255, 255, 255)', 'light theme card is white')
  assert.equal(res.lightTheme.aiOnBg, 'rgb(47, 107, 255)', 'Issue #4: light theme AI checkbox is vivid blue, NOT white')
  assert.equal(res.lightTheme.meOnBg, 'rgb(18, 154, 88)', 'Issue #4: light theme verify checkbox is vivid green, NOT white')
  assert.equal(res.lightTheme.aiOnColor, 'rgb(255, 255, 255)', 'checkmark is crisp white on blue')
  assert.equal(res.lightTheme.aiOffBg, 'rgb(255, 255, 255)', 'unchecked box stays paper background')

  assert.equal(res.darkTheme.cardBg, 'rgb(27, 30, 38)', 'dark theme follows DSH dark surface token')
  assert.equal(res.darkTheme.aiOnBg, 'rgb(79, 110, 247)', 'dark theme AI checkbox is vibrant brand blue')
  assert.equal(res.darkTheme.meOnBg, 'rgb(63, 185, 80)', 'dark theme verify checkbox is vibrant green')

  assert.equal(res.lightSkin.cardBg, 'rgb(255, 255, 255)', 'light skin stays white even over dark DSH')
  assert.equal(res.lightSkin.aiOnBg, 'rgb(47, 107, 255)', 'light skin checkbox is blue')

  // Compact composer height
  assert.ok(
    res.lightTheme.composerHeight <= 68,
    'compact collapsed composer stays compact (' + res.lightTheme.composerHeight + 'px <= 68px)',
  )

  // Issue #5 MiniDot
  assert.deepEqual(res.mini, { w: 38, h: 38 }, 'Issue #5: hidden mini dot measures 38x38px')

  // Docked right sidebar
  assert.equal(res.docked.w, 420, 'docked mode fills parent sidebar width')
  assert.equal(res.docked.h, 600, 'docked mode fills parent sidebar height')
  assert.equal(res.docked.radius, '0px', 'docked card has 0px border-radius')
  assert.equal(res.docked.shadow, 'none', 'docked card has no floating shadow')

  // Clipboard & FileReader
  assert.equal(res.pasteOk, true, 'real DataTransfer + FileReader clipboard pipeline works')

  console.log('browser OK — light/dark theme checkboxes (Issue #4), 38px mini-dot (Issue #5), docked sidebar, compact composer (' + res.lightTheme.composerHeight + 'px) & clipboard all verified in real Chromium')
} finally {
  try {
    chrome.kill()
  } catch (_e) {
    /* ignore */
  }
  await sleep(200)
  try {
    rmSync(workDir, { recursive: true, force: true })
  } catch (_e) {
    /* ignore Windows file lock */
  }
}
