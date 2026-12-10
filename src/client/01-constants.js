// Client constants, labels, skins, densities, and quick schedule presets.

const BUILD = '__DSHTB_VERSION__'
const ROUTE = '/dsh-todo-board/api'
const EVENTS_ROUTE = '/dsh-todo-board/events'
const SIDEBAR_TAB_ID = 'dsh-todo-board'
const SIDEBAR_TAB_KIND = 'todo-board'

const MODES = ['remind', 'resume', 'newSession']
const MAX_IMAGES = 4

const MEDIA_TYPE_BY_EXTENSION = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
}

const MODE_LABEL = {
  remind: '提醒（仅记录）',
  resume: '自动续跑（同会话）',
  newSession: '自动新会话',
}

const MODE_SHORT = {
  remind: '提醒',
  resume: '续跑',
  newSession: '新会话',
}

const MODE_HINT = {
  remind: '仅作记录与到点提醒，不自动发消息；在队列中作为暂停断点。',
  resume: '当前会话回合结束时，自动把这条注入同一会话继续执行。',
  newSession: '当前会话回合结束时，自动新开同目录会话执行（并可附带交接摘要）。',
}

const STATE_CHIP = {
  pending: { label: '未派发', cls: 'idle', hint: '尚未交给会话；点 ▶ 可立即执行。' },
  dispatched: { label: '已派发', cls: 'sent', hint: '已派发给目标会话，等待执行或完成。' },
  running: { label: '进行中', cls: 'run', hint: '目标会话正在执行这条待办。' },
  done: { label: '待验收', cls: 'wait', hint: 'AI 已完成，等待你验收归档。' },
  lost: { label: '目标会话丢失', cls: 'bad', hint: '派发受阻，已暂挂等待处理。' },
}

const LOST_CHIP = {
  'no-session': {
    label: '会话丢失',
    hint: '目标会话不存在或容器未启动。可改模式、移入当前会话，或等待退避重试。',
  },
  image: {
    label: '图片被拒',
    hint: '目标模型不支持图片输入：请换支持视觉的模型，或移除该条目的图片。',
  },
  spawn: { label: '建会话失败', hint: '新建会话失败；稍后将按退避间隔自动重试。' },
  preset: { label: '预设失败', hint: '解析 Agent Preset 失败；恢复后将自动重试。' },
  agents: { label: '服务不可用', hint: 'agents 服务不可用；恢复后将自动重试。' },
}

const MONO = 'var(--ds-font-family-code,var(--dsh-font-family-code,ui-monospace,"Cascadia Mono","SF Mono",Menlo,Consolas,monospace))'

/**
 * Two focused palettes:
 * - `theme` (default): binds cleanly to DSH `--dsw-alias-*` tokens (follows light & dark automatically).
 * - `light`: crisp independent blue-on-white card palette.
 * Density (`comfortable` | `compact`) is an orthogonal preference.
 */
const SKINS = [
  { id: 'theme', name: '随主题', hint: '跟随 DSH 浅/深色主题令牌，原生融入界面（默认）' },
  { id: 'light', name: '清爽蓝白', hint: '独立白底蓝字卡片风格，高对比清爽易读' },
]

const DENSITIES = [
  { id: 'comfortable', name: '标准' },
  { id: 'compact', name: '紧凑' },
]

const STATUS_FILTERS = [
  { id: 'all', label: '全部' },
  { id: 'awaiting', label: '待验收' },
  { id: 'active', label: '执行中' },
  { id: 'lost', label: '异常' },
]

const POLL_MS = 2500
const SSE_FALLBACK_POLL_MS = 15000
const LOG_LEVELS = ['error', 'warn', 'info', 'debug']
const LOG_KEEP = 400

const LAYOUT_KEY = 'dsh.todoBoard.layout.v1'
const VIEW_MODE_KEY = 'dsh.todoBoard.viewMode.v2'
const DOCK_MODE_KEY = 'dsh.todoBoard.dockMode.v1'
const MINI_POS_KEY = 'dsh.todoBoard.miniPos.v1'
const EDGE_Y_KEY = 'dsh.todoBoard.edgeY.v1'
const SECTIONS_KEY = 'dsh.todoBoard.sections.v1'
const SKIN_KEY = 'dsh.todoBoard.skin.v1'
const DENSITY_KEY = 'dsh.todoBoard.density.v1'
const LOG_SOURCE_KEY = 'dsh.todoBoard.logSource.v1'
// Legacy key kept read-only for one-time migration from Issue #5 local patches if present.
const LEGACY_HIDDEN_KEY = 'dsh.todoBoard.hidden.v1'

const MIN_W = 300
const MIN_H = 280
const DEFAULT_W = 392
const PILL_H = 40
const MINI_SIZE = 38
const PARK_SLOP = 4

/* Edge rail (4th view mode): a vertical strip parked against the host left
   sidebar's right edge. Collapsed it shows only the stacked letters T/O/D/O;
   hovering reveals the 1-line parked bar, clicking that bar opens the panel. */
const EDGE_W = 20
const EDGE_H = 74
const EDGE_SNAP = 64
const EDGE_HOT = 8
const EDGE_LEAVE_MS = 300
const EDGE_DEFAULT_Y = 0.42

const QUICK_SCHEDULES = [
  { id: '30m', label: '+30分', compute: () => Date.now() + 30 * 60 * 1000 },
  { id: '1h', label: '+1小时', compute: () => Date.now() + 60 * 60 * 1000 },
  {
    id: 'tonight',
    label: '今晚20:00',
    compute: () => {
      const d = new Date()
      d.setHours(20, 0, 0, 0)
      if (d.getTime() <= Date.now() + 60000) d.setDate(d.getDate() + 1)
      return d.getTime()
    },
  },
  {
    id: 'tomorrow',
    label: '明早09:00',
    compute: () => {
      const d = new Date()
      d.setDate(d.getDate() + 1)
      d.setHours(9, 0, 0, 0)
      return d.getTime()
    },
  },
]
