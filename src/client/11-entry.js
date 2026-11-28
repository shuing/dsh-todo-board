// Plugin client entry: layered style injection, floating shell.overlay host,
// optional DSH 0.2.2 Right Sidebar docking, uiWorkspace session jump, and shortcuts.

const hostBridge = {
  openSession: null,
  sidebarAvailable: false,
  openSidebarTab: null,
  closeSidebarTab: null,
  dockedMountedCount: 0,
  listeners: new Set(),
  shortcutListeners: new Set(),
  dockSyncListeners: new Set(),
}

function emitBridge() {
  for (const fn of hostBridge.listeners) {
    try {
      fn()
    } catch (e) {
      /* ignore */
    }
  }
}

function notifyDockModeChange(mode) {
  for (const fn of hostBridge.dockSyncListeners) {
    try {
      fn(mode)
    } catch (e) {
      /* ignore */
    }
  }
}

function subscribeUiBus({ onShortcut, onDockSync }) {
  if (typeof onShortcut === 'function') hostBridge.shortcutListeners.add(onShortcut)
  if (typeof onDockSync === 'function') hostBridge.dockSyncListeners.add(onDockSync)
  return () => {
    if (typeof onShortcut === 'function') hostBridge.shortcutListeners.delete(onShortcut)
    if (typeof onDockSync === 'function') hostBridge.dockSyncListeners.delete(onDockSync)
  }
}

function useHostBridge() {
  const [, setTick] = React.useState(0)
  React.useEffect(() => {
    const bump = () => setTick((n) => n + 1)
    hostBridge.listeners.add(bump)
    return () => {
      hostBridge.listeners.delete(bump)
    }
  }, [])
  return hostBridge
}

/**
 * Floating overlay wrapper: hides automatically while a docked right-sidebar
 * TODO tab is mounted and the user's preferred mode is `sidebar`, avoiding
 * duplicate panels on screen.
 */
function FloatingTodoBoardHost(props) {
  const bridge = useHostBridge()
  const [dockMode, setDockMode] = React.useState(loadDockMode)

  React.useEffect(() => {
    return subscribeUiBus({ onDockSync: setDockMode })
  }, [])

  if (dockMode === 'sidebar' && bridge.dockedMountedCount > 0) {
    return null
  }
  return h(TodoBoard, Object.assign({}, props, { docked: false }))
}

/**
 * Native DSH 0.2.2 Right Sidebar tab body wrapper.
 */
function DockedTodoBoardHost(props) {
  React.useEffect(() => {
    hostBridge.dockedMountedCount += 1
    emitBridge()
    return () => {
      hostBridge.dockedMountedCount = Math.max(0, hostBridge.dockedMountedCount - 1)
      emitBridge()
    }
  }, [])
  return h(TodoBoard, Object.assign({}, props, { docked: true }))
}

function DockedTodoBoardTitle() {
  return h(
    React.Fragment,
    null,
    h('span', { style: { display: 'inline-flex', marginRight: '5px', verticalAlign: 'middle' } }, Icons.logo(14)),
    'TODO 板',
  )
}

exports.name = 'dsh-todo-board'
exports.inject = ['slots']

exports.apply = function apply(ctx) {
  // Single layered stylesheet with data-plugin ownership tag.
  ctx.effect(
    () => {
      const style = document.createElement('style')
      style.setAttribute('data-dsh-todo-board', '')
      style.setAttribute('data-plugin', 'dsh-todo-board')
      style.textContent = CSS
      document.head.appendChild(style)
      return () => style.remove()
    },
    'dsh-todo-board: styles',
  )

  // Always register floating overlay so the plugin works on every DSH version & viewport.
  ctx.slots.inject('shell.overlay', () =>
    ctx.slots.register(
      { name: 'shell.overlay', id: 'todo-board', order: 40, label: 'TODO 板' },
      FloatingTodoBoardHost,
    ),
  )

  // Optional: click-to-jump to target session via uiWorkspace (DSH 0.2.2+).
  if (typeof ctx.inject === 'function') {
    ctx.inject(['uiWorkspace'], (wsCtx) => {
      const ws = wsCtx.uiWorkspace || (typeof wsCtx.get === 'function' ? wsCtx.get('uiWorkspace') : undefined)
      if (!ws || typeof ws.openSession !== 'function') return
      wsCtx.effect(() => {
        hostBridge.openSession = (sessionId) => {
          try {
            ws.openSession(sessionId)
          } catch (e) {
            /* session no longer openable */
          }
        }
        emitBridge()
        return () => {
          hostBridge.openSession = null
          emitBridge()
        }
      }, 'dsh-todo-board: uiWorkspace bridge')
    })

    // Optional: native Right Sidebar DockKit tab (DSH 0.2.2+).
    ctx.inject(['sidebarRightTabs', 'sidebarRight'], (srCtx) => {
      const tabs = srCtx.sidebarRightTabs || (typeof srCtx.get === 'function' ? srCtx.get('sidebarRightTabs') : undefined)
      const controller = srCtx.sidebarRight || (typeof srCtx.get === 'function' ? srCtx.get('sidebarRight') : undefined)
      if (!tabs || typeof tabs.register !== 'function' || !controller) return

      srCtx.effect(() => {
        hostBridge.sidebarAvailable = true
        hostBridge.openSidebarTab = (sessionId) => {
          try {
            if (sessionId && typeof controller.openTabIn === 'function') {
              controller.openTabIn(sessionId, SIDEBAR_TAB_KIND)
              if (typeof controller.isExpanded === 'function' && !controller.isExpanded() && typeof controller.toggleExpanded === 'function') {
                controller.toggleExpanded()
              }
              return true
            }
            if (typeof controller.openTab === 'function') {
              controller.openTab(SIDEBAR_TAB_KIND)
              return true
            }
            return false
          } catch (e) {
            return false
          }
        }
        hostBridge.closeSidebarTab = (sessionId) => {
          try {
            if (!sessionId || typeof controller.tabsIn !== 'function' || typeof controller.closeIn !== 'function') return
            const list = controller.tabsIn(sessionId)
            for (const tab of list) {
              if (tab.kind === SIDEBAR_TAB_KIND) controller.closeIn(sessionId, tab.id)
            }
          } catch (e) {
            /* ignore */
          }
        }
        emitBridge()
        return () => {
          hostBridge.sidebarAvailable = false
          hostBridge.openSidebarTab = null
          hostBridge.closeSidebarTab = null
          emitBridge()
        }
      }, 'dsh-todo-board: sidebarRight bridge')

      srCtx.effect(
        () =>
          tabs.register({
            id: SIDEBAR_TAB_ID,
            kind: SIDEBAR_TAB_KIND,
            multiple: false,
            keepMounted: false,
            title: () => 'TODO 板',
            guide: [
              {
                id: 'todo-board',
                commandId: 'todo-board.toggle',
                order: 40,
                title: () => 'TODO 板',
                description: () => '跨会话待办队列、自动接续与验收板',
                icon: TodoBoardGuideIcon,
              },
            ],
          }),
        'dsh-todo-board: sidebarRight tab type',
      )

      srCtx.effect(
        () =>
          srCtx.slots.inject('sidebar.right.pane.tab', () =>
            srCtx.slots.register(
              { name: 'sidebar.right.pane.tab', key: SIDEBAR_TAB_ID },
              DockedTodoBoardHost,
            ),
          ),
        'dsh-todo-board: sidebarRight tab body',
      )

      srCtx.effect(
        () =>
          srCtx.slots.inject('sidebar.right.pane.tab.title', () =>
            srCtx.slots.register(
              { name: 'sidebar.right.pane.tab.title', key: SIDEBAR_TAB_ID },
              DockedTodoBoardTitle,
            ),
          ),
        'dsh-todo-board: sidebarRight tab title',
      )
    })

    // Optional: native keyboard shortcut Alt+Shift+T (DSH 0.2.2+).
    ctx.inject(['shortcuts'], (scCtx) => {
      const shortcuts = scCtx.shortcuts || (typeof scCtx.get === 'function' ? scCtx.get('shortcuts') : undefined)
      if (!shortcuts || typeof shortcuts.register !== 'function') return
      const binding = { code: 'KeyT', modifiers: ['alt', 'shift'] }
      scCtx.effect(
        () =>
          shortcuts.register({
            id: 'todo-board.toggle',
            label: () => '显示 / 隐藏 TODO 板',
            aliases: ['todo', 'todo board', '待办板'],
            defaults: {
              'desktop:macos': binding,
              'desktop:windows': binding,
              'desktop:linux': binding,
              'web:macos': binding,
              'web:windows': binding,
              'web:linux': binding,
            },
            regions: ['page', 'editable', 'terminal'],
            modals: [],
            resolve: () => ({
              status: 'handled',
              run: () => {
                if (loadDockMode() === 'sidebar' && hostBridge.sidebarAvailable && hostBridge.openSidebarTab) {
                  hostBridge.openSidebarTab()
                  return
                }
                for (const fn of hostBridge.shortcutListeners) {
                  try {
                    fn()
                  } catch (e) {
                    /* ignore */
                  }
                }
              },
            }),
          }),
        'dsh-todo-board: shortcut',
      )
    })
  }
}
