// Browser-local preferences (isolated per client — never pollutes shared board.json)
// plus floating card / parked bar / mini-dot geometry clamping.

function storageGet(key) {
  try {
    return window.localStorage.getItem(key)
  } catch (err) {
    return null
  }
}

function storageSet(key, value) {
  try {
    if (value === null || value === undefined) window.localStorage.removeItem(key)
    else window.localStorage.setItem(key, value)
  } catch (err) {
    /* storage unavailable */
  }
}

const isSkin = (id) => SKINS.some((skin) => skin.id === id)
const isDensity = (id) => DENSITIES.some((d) => d.id === id)

function loadSkin() {
  const raw = storageGet(SKIN_KEY)
  if (raw === null) return 'theme'
  if (isSkin(raw)) return raw
  // Migrate legacy 0.13.x skins cleanly: ticket/plain/dense -> light; theme -> theme.
  if (raw === 'ticket' || raw === 'plain' || raw === 'dense') return 'light'
  return 'theme'
}

function saveSkin(id) {
  storageSet(SKIN_KEY, isSkin(id) ? id : 'theme')
}

function loadDensity() {
  const raw = storageGet(DENSITY_KEY)
  if (isDensity(raw)) return raw
  // Preserve dense preference for users upgrading from 0.13.x.
  if (storageGet(SKIN_KEY) === 'dense') return 'compact'
  return 'comfortable'
}

function saveDensity(id) {
  storageSet(DENSITY_KEY, isDensity(id) ? id : 'comfortable')
}

/** View mode for floating panel: 'open' | 'parked' | 'hidden' | 'edge'. */
function loadViewMode() {
  const raw = storageGet(VIEW_MODE_KEY)
  if (raw === 'open' || raw === 'parked' || raw === 'hidden' || raw === 'edge') return raw
  if (storageGet(LEGACY_HIDDEN_KEY) === '1' || storageGet(LEGACY_HIDDEN_KEY) === 'true') return 'hidden'
  return 'open'
}

function saveViewMode(mode) {
  const valid = mode === 'parked' || mode === 'hidden' || mode === 'edge' ? mode : 'open'
  storageSet(VIEW_MODE_KEY, valid)
  if (valid === 'hidden') storageSet(LEGACY_HIDDEN_KEY, '1')
  else storageSet(LEGACY_HIDDEN_KEY, null)
}

/** Vertical position (0..1 of viewport height) of the edge rail's top. */
function loadEdgeY() {
  const raw = storageGet(EDGE_Y_KEY)
  if (raw === null) return EDGE_DEFAULT_Y
  const ratio = Number(raw)
  if (!isFinite(ratio)) return EDGE_DEFAULT_Y
  return Math.min(Math.max(ratio, 0.04), 0.92)
}

function saveEdgeY(ratio) {
  const value = Number(ratio)
  storageSet(EDGE_Y_KEY, isFinite(value) ? String(Math.min(Math.max(value, 0.04), 0.92)) : String(EDGE_DEFAULT_Y))
}

/** Dock preference per browser: 'float' | 'sidebar'. */
function loadDockMode() {
  const raw = storageGet(DOCK_MODE_KEY)
  return raw === 'sidebar' ? 'sidebar' : 'float'
}

function saveDockMode(mode) {
  storageSet(DOCK_MODE_KEY, mode === 'sidebar' ? 'sidebar' : 'float')
}

function loadSections() {
  const state = { list: true, done: false }
  const raw = storageGet(SECTIONS_KEY)
  if (raw === null) return state
  try {
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object') {
      if (typeof parsed.list === 'boolean') state.list = parsed.list
      if (typeof parsed.done === 'boolean') state.done = parsed.done
    }
  } catch (err) {
    /* keep defaults */
  }
  return state
}

function saveSections(state) {
  storageSet(SECTIONS_KEY, JSON.stringify(state))
}

function loadLogSource() {
  const raw = storageGet(LOG_SOURCE_KEY)
  return raw === 'other' || raw === 'all' ? raw : 'self'
}

function saveLogSource(value) {
  storageSet(LOG_SOURCE_KEY, value)
}

function dimension(value) {
  const size = Number(value)
  return isFinite(size) && size > 0 ? size : null
}

function loadLayout() {
  const raw = storageGet(LAYOUT_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed === null || typeof parsed !== 'object') return null
    const x = Number(parsed.x)
    const y = Number(parsed.y)
    if (!isFinite(x) || !isFinite(y)) return null
    return { x, y, w: dimension(parsed.w), h: dimension(parsed.h) }
  } catch (err) {
    return null
  }
}

function layoutFromHost(value) {
  if (value === null || value === undefined || typeof value !== 'object') return null
  const x = Number(value.x)
  const y = Number(value.y)
  if (!isFinite(x) || !isFinite(y)) return null
  return { x, y, w: dimension(value.w), h: dimension(value.h) }
}

let hostSaveLayout = null

function saveLayout(layout) {
  storageSet(LAYOUT_KEY, layout === null ? null : JSON.stringify(layout))
  try {
    // Only sync geometry back to shared board.json on desktop-width viewports so
    // narrow mobile screens never overwrite the desktop parking spot.
    if (typeof hostSaveLayout === 'function' && window.innerWidth >= 768) {
      hostSaveLayout(layout)
    }
  } catch (err) {
    /* host channel unavailable */
  }
}

function loadMiniPos() {
  const raw = storageGet(MINI_POS_KEY)
  if (raw === null) return null
  try {
    const parsed = JSON.parse(raw)
    if (parsed !== null && typeof parsed === 'object' && isFinite(Number(parsed.x)) && isFinite(Number(parsed.y))) {
      return { x: Number(parsed.x), y: Number(parsed.y) }
    }
  } catch (err) {
    /* default corner */
  }
  return null
}

function saveMiniPos(pos) {
  storageSet(MINI_POS_KEY, pos === null ? null : JSON.stringify(pos))
}

function clampLayout(layout) {
  const maxW = Math.max(MIN_W, window.innerWidth - 16)
  const maxH = Math.max(MIN_H, window.innerHeight - 16)
  const w = layout.w === null ? null : Math.min(Math.max(layout.w, MIN_W), maxW)
  const h = layout.h === null ? null : Math.min(Math.max(layout.h, MIN_H), maxH)
  const boxW = w === null ? Math.min(DEFAULT_W, Math.max(0, window.innerWidth - 16)) : w
  const boxH = h === null ? Math.min(720, Math.max(0, window.innerHeight * 0.82)) : h
  const x = Math.min(Math.max(layout.x, 8), Math.max(8, window.innerWidth - boxW - 8))
  const y = Math.min(Math.max(layout.y, 8), Math.max(8, window.innerHeight - boxH - 8))
  return { x, y, w, h }
}

function clampParked(layout, rect) {
  const boxW = Math.min(rect.width, Math.max(0, window.innerWidth - 16))
  const boxH = Math.min(rect.height, Math.max(0, window.innerHeight - 16))
  const x = Math.min(Math.max(layout.x, 8), Math.max(8, window.innerWidth - boxW - 8))
  const y = Math.min(Math.max(layout.y, 8), Math.max(8, window.innerHeight - boxH - 8))
  return { x, y, w: layout.w, h: layout.h }
}

function clampMini(pos) {
  const x = Math.min(Math.max(pos.x, 8), Math.max(8, window.innerWidth - MINI_SIZE - 8))
  const y = Math.min(Math.max(pos.y, 8), Math.max(8, window.innerHeight - MINI_SIZE - 8))
  return { x, y }
}

/**
 * X coordinate where the edge rail is anchored: the sidebar's right edge, so the
 * strip hangs OUTSIDE the sidebar and hangs over the main column's left margin.
 * Returns 0 when the sidebar is a drawer overlay (narrow viewport) or cannot be
 * measured — the rail then hugs the screen.
 *
 * The host writes `data-sidebar-collapsed` only while collapsed, so that
 * attribute cannot be used to find the frame; the column class is stable.
 */
function sidebarRightEdge() {
  try {
    // Narrow viewports turn the sidebar into an overlay drawer: hug the screen.
    if (window.innerWidth < 768) return 0
    const columns = document.querySelectorAll('[class*="sidebarCol"]')
    for (const column of columns) {
      const rect = column.getBoundingClientRect()
      if (rect.width > 0 && rect.right > 0 && rect.right < window.innerWidth) return Math.round(rect.right)
    }
  } catch (err) {
    /* host sidebar not measurable */
  }
  return 0
}

function clampEdgeY(ratio) {
  const min = 8
  const max = Math.max(min, window.innerHeight - EDGE_H - 8)
  return Math.min(Math.max(Math.round(window.innerHeight * ratio), min), max)
}

/** True when a dragged box at x is close enough to the sidebar edge to snap. */
function nearSidebarEdge(x) {
  return x - sidebarRightEdge() <= EDGE_SNAP
}

function sameLayout(a, b) {
  if (a === b) return true
  if (a === null || b === null) return false
  return a.x === b.x && a.y === b.y && a.w === b.w && a.h === b.h
}

function pillBox(element) {
  if (element !== null && element !== undefined && typeof element.getBoundingClientRect === 'function') {
    const rect = element.getBoundingClientRect()
    if (rect.width > 0 && rect.height > 0) return { width: rect.width, height: rect.height }
  }
  return { width: Math.min(DEFAULT_W, window.innerWidth - 16), height: PILL_H }
}

function initialGeometry() {
  const stored = loadLayout()
  return { preferred: stored, clamped: stored === null ? null : clampLayout(stored) }
}
