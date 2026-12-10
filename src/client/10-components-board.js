// Main TodoBoard component: runs seamlessly both as a floating overlay (card /
// parked pill / corner mini-dot) and docked natively inside DSH 0.2.2's Right Sidebar.

function buildBoxTree(list, currentId, currentCwd) {
  const present = new Set()
  for (const todo of list) present.add(todo.id)
  const childrenOf = new Map()
  const roots = []
  for (const todo of list) {
    const runIn = todo.runIn
    if (
      runIn !== undefined &&
      runIn !== null &&
      runIn.kind === 'after' &&
      present.has(runIn.id)
    ) {
      const bucket = childrenOf.get(runIn.id)
      if (bucket === undefined) childrenOf.set(runIn.id, [todo])
      else bucket.push(todo)
    } else {
      roots.push(todo)
    }
  }
  const walk = (todo, depth, seen) => {
    if (seen.has(todo.id)) return []
    seen.add(todo.id)
    const out = [{ todo, depth }]
    const kids = childrenOf.get(todo.id)
    if (kids !== undefined) for (const kid of kids) out.push(...walk(kid, depth + 1, seen))
    return out
  }

  const boxes = []
  const byKey = new Map()
  for (const root of roots) {
    // Issue #3 render safety net: NEVER drop rows with empty ownerSessionId.
    // Route them into an explicit fallback box so they stay visible, movable, and deletable.
    const rawKey = typeof root.ownerSessionId === 'string' ? root.ownerSessionId : ''
    const key = rawKey === '' ? '__unowned__' : rawKey
    let box = byKey.get(key)
    if (box === undefined) {
      box = {
        key: rawKey,
        mapKey: key,
        isOrphan: rawKey === '',
        entries: [],
        newest: 0,
        dirLabel: '',
      }
      byKey.set(key, box)
      boxes.push(box)
    }
    const entries = walk(root, 0, new Set())
    box.entries.push(...entries)
    for (const entry of entries) {
      const updated = entry.todo.updatedAt || 0
      if (updated > box.newest) box.newest = updated
    }
    if (box.dirLabel === '') box.dirLabel = root.dirLabel || '(未指定目录)'
  }

  boxes.sort((a, b) => {
    if (a.isOrphan !== b.isOrphan) return a.isOrphan ? 1 : -1
    if (currentId && a.key === currentId) return -1
    if (currentId && b.key === currentId) return 1
    return b.newest - a.newest || a.key.localeCompare(b.key)
  })

  if (currentId !== undefined && currentId !== '' && !byKey.has(currentId)) {
    boxes.unshift({
      key: currentId,
      mapKey: currentId,
      isOrphan: false,
      entries: [],
      newest: 0,
      dirLabel: currentCwd === '' ? '(当前会话)' : currentCwd,
    })
  }
  return boxes
}

function ownedBySession(list, sessionId) {
  const owned = new Set()
  if (!sessionId) return owned
  for (const row of list) if (row.ownerSessionId === sessionId) owned.add(row.id)
  let grew = true
  while (grew) {
    grew = false
    for (const row of list) {
      const runIn = row.runIn
      if (runIn === undefined || runIn === null || runIn.kind !== 'after') continue
      if (owned.has(row.id) || !owned.has(runIn.id)) continue
      owned.add(row.id)
      grew = true
    }
  }
  return owned
}

function TodoBoard(props) {
  const docked = props.docked === true
  const bridge = useHostBridge()

  // Defensively read session info whether mounted in `shell.overlay` or `sidebar.right.pane.tab`.
  const safeUseSessions =
    typeof props.useSessions === 'function' ? props.useSessions : () => ({ byId: {} })

  const sessionRows = safeUseSessions((s) => {
    const byId = s === undefined || s === null ? undefined : s.byId
    return byId === undefined || byId === null ? {} : byId
  })

  const currentSummary = React.useMemo(() => {
    if (typeof props.sessionId === 'string' && props.sessionId !== '' && sessionRows[props.sessionId]) {
      return sessionRows[props.sessionId]
    }
    for (const row of Object.values(sessionRows)) {
      if (row !== null && typeof row === 'object' && ((row.retainedBy ?? {}).mainView ?? 0) > 0) {
        return row
      }
    }
    return undefined
  }, [props.sessionId, sessionRows])

  const currentId =
    typeof props.sessionId === 'string' && props.sessionId !== ''
      ? props.sessionId
      : currentSummary !== undefined && currentSummary !== null
        ? currentSummary.id
        : undefined
  const cwd =
    currentSummary !== undefined && currentSummary !== null && typeof currentSummary.cwd === 'string'
      ? currentSummary.cwd
      : ''
  const currentTitle =
    currentSummary !== undefined && currentSummary !== null && typeof currentSummary.title === 'string'
      ? currentSummary.title
      : ''

  const [viewMode, setViewModeState] = React.useState(loadViewMode)
  const [skin, setSkinState] = React.useState(loadSkin)
  const [density, setDensityState] = React.useState(loadDensity)
  const [dockMode, setDockModeState] = React.useState(loadDockMode)
  const [sections, setSections] = React.useState(loadSections)
  const [data, setData] = React.useState(null)
  const [err, setErr] = React.useState('')
  const [busy, setBusy] = React.useState(false)
  const [sseLive, setSseLive] = React.useState(false)
  const [filter, setFilter] = React.useState('session')
  const [statusFilter, setStatusFilter] = React.useState('all')
  const [searchQuery, setSearchQuery] = React.useState('')
  const [page, setPage] = React.useState('board') // 'board' | 'settings' | 'log'
  const [openMenuId, setOpenMenuId] = React.useState('')
  const [viewing, setViewing] = React.useState(null)
  const [toast, setToast] = React.useState(null)
  const toastTimerRef = React.useRef(null)

  // Drag state
  const [dragId, setDragId] = React.useState('')
  const [dropTarget, setDropTarget] = React.useState(null) // { id, zone }
  const [overBoxKey, setOverBoxKey] = React.useState('')

  // Floating geometry
  const initial = React.useState(initialGeometry)[0]
  const [layout, setLayout] = React.useState(initial.clamped)
  const [miniPos, setMiniPos] = React.useState(loadMiniPos)
  const [edgeX, setEdgeX] = React.useState(sidebarRightEdge)
  const [edgeY, setEdgeY] = React.useState(() => clampEdgeY(loadEdgeY()))
  const [edgePeek, setEdgePeek] = React.useState(false)
  const preferredRef = React.useRef(initial.preferred)
  const layoutRef = React.useRef(initial.clamped)
  const miniPosRef = React.useRef(miniPos)
  const edgeYRef = React.useRef(edgeY)
  const edgeDragRef = React.useRef(null)
  const edgePillDragRef = React.useRef(null)
  const edgeRootRef = React.useRef(null)
  const edgeLeaveTimerRef = React.useRef(null)
  const dragRef = React.useRef(null)
  const parkRef = React.useRef(null)
  const pillRef = React.useRef(null)
  const adoptedHostLayout = React.useRef(false)
  const seenReminders = React.useRef({})

  // Log view state
  const [logLevels, setLogLevels] = React.useState({ error: true, warn: true, info: false, debug: false })
  const [logSource, setLogSource] = React.useState(loadLogSource)
  const [logQuery, setLogQuery] = React.useState('')
  const [logLines, setLogLines] = React.useState([])
  const [logNote, setLogNote] = React.useState('')
  const [logCopied, setLogCopied] = React.useState('')
  const logCursorRef = React.useRef(0)
  const logSeenRef = React.useRef(0)
  const pageRef = React.useRef('board')
  const lastRevisionRef = React.useRef(-1)

  function setViewMode(next) {
    saveViewMode(next)
    setViewModeState(next)
  }

  function setSkin(next) {
    saveSkin(next)
    setSkinState(next)
  }

  function setDensity(next) {
    saveDensity(next)
    setDensityState(next)
  }

  function setDockMode(next) {
    saveDockMode(next)
    setDockModeState(next)
    notifyDockModeChange(next)
  }

  function showToast(label, undoId) {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToast({ label, undoId: undoId || '' })
    toastTimerRef.current = window.setTimeout(() => {
      setToast(null)
      toastTimerRef.current = null
    }, 7000)
  }

  React.useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  // Subscribe to cross-instance skin/density/dock sync and global shortcut toggle.
  React.useEffect(() => {
    const onShortcut = () => {
      if (docked) return
      setViewModeState((cur) => {
        // From the edge rail the shortcut jumps straight to the full panel.
        const next = cur === 'open' ? 'hidden' : 'open'
        saveViewMode(next)
        return next
      })
    }
    const onDockSync = (mode) => setDockModeState(mode)
    return subscribeUiBus({ onShortcut, onDockSync })
  }, [docked])

  function notifyDue(list) {
    for (const todo of list) {
      const stamp = typeof todo.remindedAt === 'number' ? todo.remindedAt : 0
      if (stamp === 0) {
        delete seenReminders.current[todo.id]
        continue
      }
      if (seenReminders.current[todo.id] === stamp) continue
      seenReminders.current[todo.id] = stamp
      if (todo.verified) continue
      try {
        if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
          new Notification('TODO 到时间了', { body: todo.title, tag: 'dshtb-' + todo.id })
        }
      } catch (e) {
        /* notifications unavailable */
      }
    }
  }

  function applySnapshot(result) {
    if (result === null || result === undefined) return
    setData(result)
    setErr('')
    if (typeof result.revision === 'number') lastRevisionRef.current = result.revision
    if (Array.isArray(result.todos)) notifyDue(result.todos)
  }

  function refreshLogs() {
    transport.logs(logCursorRef.current).then(
      (result) => {
        const info = result === null || result === undefined ? undefined : result.logs
        if (info === undefined) {
          setLogNote('主机没有返回日志内容')
          return
        }
        if (typeof info.cursor === 'number' && info.cursor > logCursorRef.current) {
          logCursorRef.current = info.cursor
        }
        logSeenRef.current = Math.max(logSeenRef.current, logCursorRef.current)
        const fresh = Array.isArray(info.lines) ? info.lines : []
        if (fresh.length > 0) {
          setLogLines((cur) => {
            const merged = cur.concat(fresh)
            return merged.length > LOG_KEEP ? merged.slice(merged.length - LOG_KEEP) : merged
          })
        }
        const notes = []
        if (info.truncated === true) notes.push('更早的记录已被内存环回收')
        if (info.dropped > 0) notes.push('已丢弃 ' + info.dropped + ' 条')
        if (info.fileOff === true) notes.push('日志落盘已停用（' + (info.fileError || '未知') + '）')
        else if (typeof info.file === 'string' && info.file !== '') notes.push('落盘：' + info.file)
        setLogNote(notes.join(' · '))
      },
      (failure) => setLogNote('读取日志失败：' + describe(failure)),
    )
  }

  function refresh() {
    transport.snapshot().then(applySnapshot, (failure) => setErr(describe(failure)))
    if (pageRef.current === 'log') refreshLogs()
  }

  const refreshRef = React.useRef(refresh)
  React.useEffect(() => {
    refreshRef.current = refresh
  })

  // SSE live subscription with automatic visibility suspension + fallback polling.
  React.useEffect(() => {
    let timer = null
    let es = null
    let connected = false

    const isVisible = () => typeof document === 'undefined' || document.visibilityState !== 'hidden'

    const startPoll = (ms) => {
      if (timer !== null) window.clearInterval(timer)
      timer = window.setInterval(() => refreshRef.current(), ms)
    }

    const stopPoll = () => {
      if (timer !== null) {
        window.clearInterval(timer)
        timer = null
      }
    }

    const closeSse = () => {
      if (es !== null) {
        try {
          es.close()
        } catch (e) {
          /* ignore */
        }
        es = null
      }
      connected = false
      setSseLive(false)
    }

    const openSse = () => {
      if (typeof EventSource !== 'function') {
        startPoll(POLL_MS)
        return
      }
      closeSse()
      try {
        es = new EventSource(EVENTS_ROUTE)
        es.addEventListener('ready', () => {
          connected = true
          setSseLive(true)
          startPoll(SSE_FALLBACK_POLL_MS)
        })
        es.addEventListener('board', (evt) => {
          try {
            const payload = JSON.parse(evt.data)
            if (typeof payload.revision !== 'number' || payload.revision !== lastRevisionRef.current) {
              refreshRef.current()
            } else if (pageRef.current === 'log') {
              refreshLogs()
            }
          } catch (e) {
            refreshRef.current()
          }
        })
        es.onerror = () => {
          if (connected) {
            connected = false
            setSseLive(false)
          }
          startPoll(POLL_MS)
        }
      } catch (e) {
        startPoll(POLL_MS)
      }
    }

    const onVisibility = () => {
      if (isVisible()) {
        refreshRef.current()
        openSse()
      } else {
        stopPoll()
        closeSse()
      }
    }

    refreshRef.current()
    if (isVisible()) openSse()
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      stopPoll()
      closeSse()
    }
  }, [])

  React.useEffect(() => {
    pageRef.current = page
    if (page === 'log') refreshLogs()
  }, [page])

  React.useEffect(() => {
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'default') {
        Notification.requestPermission().catch(() => {})
      }
    } catch (e) {
      /* ignore */
    }
  }, [])

  // Host geometry adoption (desktop float only).
  React.useEffect(() => {
    if (docked || adoptedHostLayout.current || data === null || data === undefined) return
    if (window.innerWidth < 768) {
      adoptedHostLayout.current = true
      return
    }
    const fromHost = layoutFromHost(data.layout)
    if (fromHost === null) return
    adoptedHostLayout.current = true
    const clamped = clampLayout(fromHost)
    preferredRef.current = clamped
    layoutRef.current = clamped
    setLayout(clamped)
  }, [data, docked])

  React.useEffect(() => {
    if (docked) return
    hostSaveLayout = (geometry) => {
      transport.call('layout', { layout: geometry }).catch(() => {})
    }
    return () => {
      hostSaveLayout = null
    }
  }, [docked])

  // Viewport resize re-clamping for card, parked pill, and corner mini-dot.
  React.useEffect(() => {
    if (docked) return
    const reclamp = () => {
      setLayout((current) => {
        if (current === null) return current
        const source = preferredRef.current === null ? current : preferredRef.current
        const next =
          viewMode === 'parked' ? clampParked(source, pillBox(pillRef.current)) : clampLayout(source)
        return sameLayout(next, current) ? current : next
      })
      setMiniPos((cur) => {
        if (cur === null) return null
        const next = clampMini(cur)
        return next.x === cur.x && next.y === cur.y ? cur : next
      })
    }
    window.addEventListener('resize', reclamp)
    if (window.visualViewport !== undefined && window.visualViewport !== null) {
      window.visualViewport.addEventListener('resize', reclamp)
    }
    reclamp()
    return () => {
      window.removeEventListener('resize', reclamp)
      if (window.visualViewport !== undefined && window.visualViewport !== null) {
        window.visualViewport.removeEventListener('resize', reclamp)
      }
    }
  }, [docked, viewMode])

  React.useEffect(() => {
    layoutRef.current = layout
  }, [layout])

  React.useEffect(() => {
    miniPosRef.current = miniPos
  }, [miniPos])

  // Edge rail: follow the host left sidebar's right edge live (resize, collapse
  // animation, drawer toggles) without ever touching the host's own state.
  React.useEffect(() => {
    if (docked) return
    let frame = null
    let observer = null
    let watched = null
    let pollTimer = null
    const sync = () => {
      frame = null
      const next = sidebarRightEdge()
      setEdgeX((cur) => (cur === next ? cur : next))
      setEdgeY((cur) => {
        const clamped = clampEdgeY(loadEdgeY())
        return clamped === cur ? cur : clamped
      })
    }
    const schedule = () => {
      if (frame !== null) return
      frame = window.requestAnimationFrame(sync)
    }
    // Observe the sidebar column itself: the host animates grid-template-columns
    // on the app frame, which never resizes documentElement, so watching the
    // root would miss every collapse/expand. Re-bind when the column is replaced.
    const bind = () => {
      const column = document.querySelector('[class*="sidebarCol"]')
      if (column === watched) return
      if (observer !== null) observer.disconnect()
      watched = column
      if (column !== null && typeof ResizeObserver === 'function') {
        observer = new ResizeObserver(schedule)
        observer.observe(column)
      }
      schedule()
    }
    bind()
    // Cheap fallback for a column that is swapped out while the observer holds
    // the old node (host re-mount on drawer change).
    pollTimer = window.setInterval(bind, 800)
    window.addEventListener('resize', schedule)
    return () => {
      if (frame !== null) window.cancelAnimationFrame(frame)
      window.removeEventListener('resize', schedule)
      if (pollTimer !== null) window.clearInterval(pollTimer)
      if (observer !== null) observer.disconnect()
    }
  }, [docked])

  // Edge rail hover: reveal the 1-line bar on enter, collapse it once the
  // pointer leaves the UNION of rail + bar. Geometry (not pointerenter/leave on
  // a wrapper) is the only reliable way here: the bar is absolutely positioned,
  // so any wrapper that contains both would also swallow the bar's clicks.
  function clearEdgeLeave() {
    if (edgeLeaveTimerRef.current !== null) {
      window.clearTimeout(edgeLeaveTimerRef.current)
      edgeLeaveTimerRef.current = null
    }
  }

  function peekEdge(on) {
    clearEdgeLeave()
    if (on) {
      setEdgePeek(true)
      return
    }
    edgeLeaveTimerRef.current = window.setTimeout(() => {
      edgeLeaveTimerRef.current = null
      setEdgePeek(false)
    }, EDGE_LEAVE_MS)
  }

  // Document-level pointer tracking while the rail is mounted.
  React.useEffect(() => {
    if (docked || viewMode !== 'edge') return
    const onMove = (event) => {
      const root = edgeRootRef.current
      if (root === null) return
      const rail = root.querySelector('.dshtb-edge-rail')
      const pill = root.querySelector('.dshtb-edge-pill')
      const boxes = [rail, pill].filter((el) => el !== null).map((el) => el.getBoundingClientRect())
      if (boxes.length === 0) return
      // Union of rail + bar, padded by EDGE_HOT vertically.
      let left = Infinity
      let right = -Infinity
      let top = Infinity
      let bottom = -Infinity
      for (const box of boxes) {
        if (box.width === 0) continue
        left = Math.min(left, box.left)
        right = Math.max(right, box.right)
        top = Math.min(top, box.top)
        bottom = Math.max(bottom, box.bottom)
      }
      if (left === Infinity) return
      const inside =
        event.clientX >= left - EDGE_HOT &&
        event.clientX <= right + EDGE_HOT &&
        event.clientY >= top - EDGE_HOT &&
        event.clientY <= bottom + EDGE_HOT
      peekEdge(inside)
    }
    document.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      document.removeEventListener('pointermove', onMove)
      clearEdgeLeave()
    }
  }, [docked, viewMode])

  React.useEffect(() => {
    return () => clearEdgeLeave()
  }, [])

  // Edge rail drag: pull it off the sidebar edge to hand the board back to the
  // free-floating parked bar; a plain click on the revealed bar opens the panel.
  function beginEdgeDrag(event) {
    if (event.button !== 0) return
    clearEdgeLeave()
    edgeDragRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originY: edgeYRef.current,
    }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch (err) {
        /* ignore in synthetic environments */
      }
    }
  }

  function moveEdgeDrag(event) {
    const drag = edgeDragRef.current
    if (drag === null || !drag.active || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.abs(dx) < PARK_SLOP && Math.abs(dy) < PARK_SLOP) return
      drag.moved = true
    }
    // Vertical-only while still pinned to the edge; horizontal travel is what
    // tears the rail off, handled on pointer release.
    const nextY = Math.min(
      Math.max(drag.originY + dy, 8),
      Math.max(8, window.innerHeight - EDGE_H - 8),
    )
    edgeYRef.current = nextY
    setEdgeY(nextY)
  }

  function endEdgeDrag(event) {
    const drag = edgeDragRef.current
    if (drag === null || !drag.active) return
    drag.active = false
    if (!drag.moved) return
    const dx = event.clientX - drag.startX
    saveEdgeY(edgeYRef.current / Math.max(1, window.innerHeight))
    if (dx > EDGE_SNAP) {
      const target = clampParked(
        { x: edgeX + dx, y: edgeYRef.current, w: null, h: null },
        { width: Math.min(DEFAULT_W, window.innerWidth - 16), height: PILL_H },
      )
      preferredRef.current = target
      layoutRef.current = target
      setLayout(target)
      saveLayout(target)
      setViewMode('parked')
    }
  }

  // Clicking the rail opens the full panel directly; a click that follows a real
  // drag is swallowed so a drag never opens it by accident.
  function edgeRailClick() {
    const drag = edgeDragRef.current
    if (drag !== null && drag.moved) {
      drag.moved = false
      return
    }
    setViewMode('open')
  }

  /**
   * Collapse to the 1-line bar. The bar is clamped so it never starts left of
   * the sidebar edge, and a board that is already hugging the edge folds into
   * the rail instead of a bar that overlaps the sidebar.
   */
  function foldToParked() {
    const edge = sidebarRightEdge()
    const current = layoutRef.current
    const width = Math.min(DEFAULT_W, Math.max(0, window.innerWidth - 16))
    if (current !== null && nearSidebarEdge(current.x)) {
      snapToEdge(current.y + 24)
      return
    }
    const next = clampParked(
      {
        x: current !== null ? Math.max(current.x, edge) : edge + 16,
        y: current !== null ? current.y : Math.max(8, window.innerHeight * EDGE_DEFAULT_Y),
        w: null,
        h: null,
      },
      { width, height: PILL_H },
    )
    preferredRef.current = next
    layoutRef.current = next
    setLayout(next)
    saveLayout(next)
    setViewMode('parked')
  }

  /** Explicit entry point: shrink the board straight into the edge rail. */
  function pinToEdge() {
    snapToEdge(layoutRef.current !== null ? layoutRef.current.y + 24 : window.innerHeight * EDGE_DEFAULT_Y)
  }

  /**
   * Collapse into the edge rail at a given vertical seed. Always re-measures the
   * sidebar edge — a stale edgeX would leave the rail floating where the dragged
   * panel/bar used to be instead of against the sidebar.
   */
  function snapToEdge(seedY) {
    setEdgeX(sidebarRightEdge())
    setEdgeY(clampEdgeY(seedY / Math.max(1, window.innerHeight)))
    setEdgePeek(false)
    setViewMode('edge')
  }

  // Dragging the expanded bar itself tears it off the edge: past the slop it
  // becomes a free-floating parked bar that follows the pointer, and releasing
  // saves that geometry. A drag never counts as a click.
  function beginPillDrag(event) {
    if (event.button !== 0) return
    clearEdgeLeave()
    const rect = event.currentTarget.getBoundingClientRect()
    edgePillDragRef.current = {
      active: true,
      moved: false,
      pending: null,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      originX: rect.left,
      originY: rect.top,
      width: rect.width,
      height: rect.height,
    }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch (err) {
        /* ignore in synthetic environments */
      }
    }
  }

  function movePillDrag(event) {
    const drag = edgePillDragRef.current
    if (drag === null || !drag.active || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.abs(dx) < PARK_SLOP && Math.abs(dy) < PARK_SLOP) return
      drag.moved = true
    }
    // Stay in edge mode for the whole drag: switching to `parked` mid-gesture
    // unmounts this button, so the pointer capture and these handlers die and
    // the bar freezes after the first move. The mode flips on release instead.
    drag.pending = clampParked(
      { x: drag.originX + dx, y: drag.originY + dy, w: null, h: null },
      { width: drag.width, height: drag.height },
    )
    setEdgeX(drag.pending.x)
    setEdgeY(drag.pending.y)
  }

  function endPillDrag() {
    const drag = edgePillDragRef.current
    if (drag === null || !drag.active) return
    drag.active = false
    if (!drag.moved) return
    const target = drag.pending !== null ? drag.pending : null
    clearEdgeLeave()
    setEdgePeek(false)
    if (target !== null) {
      preferredRef.current = target
      layoutRef.current = target
      setLayout(target)
      saveLayout(target)
      // Released near the sidebar again: stay collapsed as the edge rail.
      if (nearSidebarEdge(target.x)) {
        snapToEdge(target.y + 16)
        return
      }
    }
    setViewMode('parked')
  }

  /** A click that follows a real bar drag must not open the panel. */
  function pillClick() {
    const drag = edgePillDragRef.current
    if (drag !== null && drag.moved) {
      drag.moved = false
      return
    }
    setViewMode('open')
  }
  // Floating drag / resize handlers
  function applyLayout(next) {
    const clamped = clampLayout(next)
    preferredRef.current = clamped
    layoutRef.current = clamped
    setLayout(clamped)
  }

  function applyParkedLayout(next, rect) {
    const clamped = clampParked(next, rect)
    preferredRef.current = clamped
    layoutRef.current = clamped
    setLayout(clamped)
  }

  function seedFrom(event, mode) {
    if (docked || event.button !== 0) return null
    const root = event.currentTarget.closest('.dshtb-root')
    if (root === null) return null
    const rect = root.getBoundingClientRect()
    const origin = { x: rect.left, y: rect.top, w: rect.width, h: rect.height }
    layoutRef.current = clampLayout(origin)
    setLayout(layoutRef.current)
    dragRef.current = { mode, pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, origin }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch (e) {
        /* ignore */
      }
    }
    event.preventDefault()
    return origin
  }

  function beginDrag(event) {
    if (docked) return
    if (event.target !== null && typeof event.target.closest === 'function') {
      if (event.target.closest('button, input, textarea') !== null) return
    }
    seedFrom(event, 'move')
  }

  function beginResize(event) {
    seedFrom(event, 'resize')
  }

  function movePointer(event) {
    const drag = dragRef.current
    if (drag === null || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (drag.mode === 'move') {
      applyLayout({ x: drag.origin.x + dx, y: drag.origin.y + dy, w: drag.origin.w, h: drag.origin.h })
    } else {
      applyLayout({ x: drag.origin.x, y: drag.origin.y, w: drag.origin.w + dx, h: drag.origin.h + dy })
    }
  }

  function endPointer() {
    if (dragRef.current === null) return
    const drag = dragRef.current
    dragRef.current = null
    saveLayout(layoutRef.current)
    // Dropped close to the host left sidebar's edge: collapse into the edge rail.
    // Only a real drag may snap — a press without movement (e.g. the reclamp
    // effect firing on resize) leaves the view mode untouched.
    const moved = Math.abs(drag.origin.x - layoutRef.current.x) > 0 || Math.abs(drag.origin.y - layoutRef.current.y) > 0
    if (moved && layoutRef.current !== null && nearSidebarEdge(layoutRef.current.x)) {
      snapToEdge(layoutRef.current.y + 24)
    }
  }

  function resetLayout() {
    if (docked) return
    preferredRef.current = null
    layoutRef.current = null
    setLayout(null)
    saveLayout(null)
  }

  function beginParkDrag(event) {
    if (event.button !== 0) return
    const pill = pillRef.current
    if (pill === null) return
    const rect = pill.getBoundingClientRect()
    const base = layoutRef.current
    parkRef.current = {
      active: true,
      moved: false,
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      rect: { width: rect.width, height: rect.height },
      origin: {
        x: rect.left,
        y: rect.top,
        w: base === null ? null : base.w,
        h: base === null ? null : base.h,
      },
    }
    if (typeof event.currentTarget.setPointerCapture === 'function') {
      try {
        event.currentTarget.setPointerCapture(event.pointerId)
      } catch (e) {
        /* ignore */
      }
    }
  }

  function moveParkDrag(event) {
    const drag = parkRef.current
    if (drag === null || !drag.active || drag.pointerId !== event.pointerId) return
    const dx = event.clientX - drag.startX
    const dy = event.clientY - drag.startY
    if (!drag.moved) {
      if (Math.abs(dx) < PARK_SLOP && Math.abs(dy) < PARK_SLOP) return
      drag.moved = true
    }
    applyParkedLayout(
      { x: drag.origin.x + dx, y: drag.origin.y + dy, w: drag.origin.w, h: drag.origin.h },
      drag.rect,
    )
  }

  function endParkDrag() {
    const drag = parkRef.current
    if (drag === null || !drag.active) return
    drag.active = false
    if (drag.moved) {
      saveLayout(layoutRef.current)
      // Parked bar dropped near the sidebar edge snaps into the edge rail.
      if (layoutRef.current !== null && nearSidebarEdge(layoutRef.current.x)) {
        snapToEdge(layoutRef.current.y + 16)
      }
    }
  }

  function unparkOnClick() {
    const drag = parkRef.current
    if (drag !== null && drag.moved) {
      drag.moved = false
      return
    }
    setViewMode('open')
  }

  // Board mutations with single-round-trip snapshot sync + optional optimistic preview
  async function mutate(method, args, optimisticFn) {
    const previous = data
    if (typeof optimisticFn === 'function' && previous !== null) {
      setData((cur) => (cur === null ? cur : optimisticFn(cur)))
    }
    try {
      const result = await transport.call(method, args)
      if (result !== null && result !== undefined && result.ok === false) {
        if (typeof optimisticFn === 'function') setData(previous)
        setErr(typeof result.error === 'string' ? result.error : '操作失败')
        return result
      }
      if (result !== null && result !== undefined && result.snapshot) {
        applySnapshot(result.snapshot)
      } else {
        refresh()
      }
      return result
    } catch (failure) {
      if (typeof optimisticFn === 'function') setData(previous)
      setErr(describe(failure))
      return { ok: false, error: describe(failure) }
    }
  }

  function handleCreate(payload) {
    setBusy(true)
    mutate('create', {
      ...payload,
      sessionId: currentId === undefined ? '' : currentId,
      sessionTitle: currentTitle,
    }).finally(() => setBusy(false))
  }

  function handlePatch(id, patch) {
    mutate('patch', { id, patch }, (cur) => ({
      ...cur,
      todos: cur.todos.map((t) => {
        if (t.id !== id) return t
        const next = { ...t }
        if (typeof patch.aiDone === 'boolean') next.aiDone = patch.aiDone
        if (typeof patch.verified === 'boolean') {
          next.verified = patch.verified
          if (!patch.verified) next.aiDone = false
        }
        if (typeof patch.mode === 'string') next.mode = patch.mode
        if (typeof patch.title === 'string') next.title = patch.title
        if (typeof patch.note === 'string') next.note = patch.note
        if (typeof patch.schedule === 'string') next.schedule = patch.schedule
        if (typeof patch.removeAttachmentId === 'string') {
          next.images = next.images.filter((i) => i.attachmentId !== patch.removeAttachmentId)
        }
        if (next.verified || next.aiDone) next.state = 'done'
        return next
      }),
    }))
  }

  function handleRemove(todo) {
    mutate('remove', { id: todo.id }, (cur) => ({
      ...cur,
      todos: cur.todos.filter((t) => t.id !== todo.id),
    })).then((res) => {
      if (res && res.ok) {
        const suffix = res.reparentedCount > 0 ? '（' + res.reparentedCount + ' 条子项已上提）' : ''
        showToast('已删除「' + todo.title.slice(0, 20) + '」' + suffix, res.undoId)
      }
    })
  }

  function handleClearVerified() {
    mutate('clearVerified', {}).then((res) => {
      if (res && res.ok && res.removedCount > 0) {
        showToast('已清理 ' + res.removedCount + ' 条已验收待办', res.undoId)
      }
    })
  }

  function handleUndo(undoId) {
    setToast(null)
    mutate('undo', { undoId })
  }

  function handleRun(id) {
    setBusy(true)
    mutate('run', { id, sessionId: currentId === undefined ? '' : currentId }).finally(() => setBusy(false))
  }

  function handleAppendImages(todo, files) {
    const existing = Array.isArray(todo.images) ? todo.images.length : 0
    const room = MAX_IMAGES - existing
    if (room <= 0) {
      setErr('一条待办最多带 ' + MAX_IMAGES + ' 张图片，先移除一张再粘贴')
      return
    }
    const wanted = files.slice(0, room)
    Promise.all(wanted.map(readImageFile)).then(
      (encoded) => {
        mutate('patch', { id: todo.id, patch: { appendImages: encoded } })
        if (files.length > room) {
          setErr('只追加了前 ' + room + ' 张（上限 ' + MAX_IMAGES + ' 张）')
        }
      },
      (failure) => setErr(describe(failure)),
    )
  }

  function handleToggleAutoContinue() {
    const next = !(savedSettings.autoContinue !== false)
    mutate('settings', { settings: { autoContinue: next } }, (cur) => ({
      ...cur,
      settings: { ...cur.settings, autoContinue: next },
    }))
  }

  function handleStartQueue() {
    setBusy(true)
    mutate('startQueue', {
      filter,
      sessionId: currentId || '',
      dir: cwd,
      dispatchFirst: true,
    }).finally(() => setBusy(false))
  }

  function handleVerifyAllDone() {
    mutate('verifyAllDone', {
      filter,
      sessionId: currentId || '',
      dir: cwd,
    }).then((res) => {
      if (res && res.ok && res.verifiedCount > 0) {
        showToast('已一键验收 ' + res.verifiedCount + ' 条待办')
      }
    })
  }

  function handleToggleDock() {
    if (docked) {
      setDockMode('float')
      setViewMode('open')
      if (bridge.closeSidebarTab && currentId) bridge.closeSidebarTab(currentId)
    } else if (bridge.openSidebarTab) {
      const opened = bridge.openSidebarTab(currentId)
      if (opened) setDockMode('sidebar')
      else setErr('请先打开一个会话，再停靠到右侧栏')
    }
  }

  // Derived data & filters
  const todos = data !== null && data !== undefined && Array.isArray(data.todos) ? data.todos : []
  const savedSettings =
    data !== null && data !== undefined && data.settings !== null && typeof data.settings === 'object'
      ? data.settings
      : { nudge: true, minChars: 200, minEntries: 2, maxTurnSessions: 10, autoContinue: true, handoffSummary: true }

  const cwdKey = cwd === '' ? '' : cwd.replace(/\//g, '\\').replace(/\\+$/, '').toLowerCase()
  const byDir = todos.filter((t) => t.dir === cwdKey)
  const currentOwned = ownedBySession(todos, currentId)
  const bySession = todos.filter((t) => currentOwned.has(t.id))
  const scope = filter === 'dir' ? byDir : filter === 'session' ? bySession : todos

  const allOpenInScope = scope
    .filter((t) => !t.verified)
    .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  const completed = scope
    .filter((t) => t.verified)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0) || b.order - a.order)

  const needle = searchQuery.trim().toLowerCase()
  const filteredOpen = allOpenInScope.filter((t) => {
    if (statusFilter === 'awaiting' && !(t.aiDone && !t.verified)) return false
    if (statusFilter === 'active' && t.state !== 'running' && t.state !== 'dispatched') return false
    if (statusFilter === 'lost' && t.state !== 'lost') return false
    if (needle !== '') {
      const hay = (t.title + ' ' + (t.note || '') + ' ' + (t.dirPath || '')).toLowerCase()
      if (!hay.includes(needle)) return false
    }
    return true
  })

  const openCount = todos.filter((t) => !t.verified).length
  const awaitingVerify = todos.filter((t) => t.aiDone && !t.verified).length
  const verifiedCount = todos.filter((t) => t.verified).length
  const scopeRemindCount = allOpenInScope.filter((t) => !t.aiDone && t.mode === 'remind').length
  const scopeAwaitingCount = allOpenInScope.filter((t) => t.aiDone && !t.verified).length
  const scopeLostCount = allOpenInScope.filter((t) => t.state === 'lost').length
  const autoContinueOn = savedSettings.autoContinue !== false

  const alertSn =
    data !== null && data !== undefined && data.logAlert && typeof data.logAlert.sn === 'number'
      ? data.logAlert.sn
      : 0
  const logAlert = page !== 'log' && alertSn > logSeenRef.current && alertSn > 0

  // Drag & explicit reorder handlers
  function clearDrag() {
    setDragId('')
    setDropTarget(null)
    setOverBoxKey('')
  }

  function handleDropZone(targetId, zone) {
    const from = dragId
    clearDrag()
    if (from === '' || from === targetId) return
    if (zone === 'inside') {
      mutate('patch', { id: from, patch: { runIn: { kind: 'after', id: targetId } } })
      return
    }
    const ids = allOpenInScope.map((t) => t.id)
    const fromIdx = ids.indexOf(from)
    if (fromIdx < 0) return
    ids.splice(fromIdx, 1)
    const targetIdx = ids.indexOf(targetId)
    if (targetIdx < 0) return
    const insertAt = zone === 'before' ? targetIdx : targetIdx + 1
    ids.splice(insertAt, 0, from)
    mutate('reorder', { ids })
  }

  function handleDropOnBox(sessionId) {
    const from = dragId
    clearDrag()
    if (from === '' || !sessionId) return
    mutate('patch', { id: from, patch: { runIn: { kind: 'session', id: sessionId } } })
  }

  function handleMoveStep(id, delta) {
    const ids = allOpenInScope.map((t) => t.id)
    const idx = ids.indexOf(id)
    const nextIdx = idx + delta
    if (idx < 0 || nextIdx < 0 || nextIdx >= ids.length) return
    const copy = ids.slice()
    const item = copy.splice(idx, 1)[0]
    copy.splice(nextIdx, 0, item)
    mutate('reorder', { ids: copy })
  }

  // Floating-only collapsed modes (Issue #5: hidden corner mini-dot + parked 1-line bar)
  if (!docked && viewMode === 'edge') {
    const nextTodo = allOpenInScope.find((t) => !t.aiDone)
    const emptyText =
      filter === 'session' ? '当前会话已清空' : filter === 'dir' ? '当前目录已清空' : '没有未完成待办'
    return h(EdgeRail, {
      openCount,
      awaitingVerify,
      nextTitle: nextTodo ? nextTodo.title : '',
      emptyText,
      skin,
      density,
      edgeX,
      edgeY,
      expanded: edgePeek,
      rootRef: edgeRootRef,
      onPointerDown: beginEdgeDrag,
      onPointerMove: moveEdgeDrag,
      onPointerUp: endEdgeDrag,
      onRailClick: edgeRailClick,
      onClick: pillClick,
      onPillPointerDown: beginPillDrag,
      onPillPointerMove: movePillDrag,
      onPillPointerUp: endPillDrag,
    })
  }

  if (!docked && viewMode === 'hidden') {
    const nextTodo = allOpenInScope.find((t) => !t.aiDone)
    return h(MiniDot, {
      openCount,
      awaitingVerify,
      nextTitle: nextTodo ? nextTodo.title : '',
      skin,
      density,
      pos: miniPos,
      onDragMove: (pos) => {
        miniPosRef.current = pos
        setMiniPos(pos)
      },
      onDragEnd: () => saveMiniPos(miniPosRef.current),
      onRestore: () => setViewMode('open'),
    })
  }

  if (!docked && viewMode === 'parked') {
    const nextTodo = allOpenInScope.find((t) => !t.aiDone)
    const emptyText =
      filter === 'session' ? '当前会话已清空' : filter === 'dir' ? '当前目录已清空' : '没有未完成待办'
    return h(ParkedPill, {
      skin,
      density,
      layout,
      pillRef,
      openCount,
      awaitingVerify,
      nextTitle: nextTodo ? nextTodo.title : '',
      emptyText,
      storagePath: data && data.storagePath ? data.storagePath : '',
      onPointerDown: beginParkDrag,
      onPointerMove: moveParkDrag,
      onPointerUp: endParkDrag,
      onClick: unparkOnClick,
      onHideToMini: () => setViewMode('hidden'),
      onPinEdge: pinToEdge,
    })
  }

  const boxes = buildBoxTree(filteredOpen, filter === 'session' ? currentId : undefined, cwd)
  const openRowCount = boxes.reduce((sum, box) => sum + box.entries.length, 0)

  function boxLabel(box) {
    if (box.isOrphan) return '未归属会话（可拖入或移入当前会话）'
    const row = sessionRows[box.key]
    const title = row && typeof row.title === 'string' && row.title !== '' ? row.title : '会话 ' + box.key.slice(-6)
    return filter === 'session' ? title : title + ' · ' + box.dirLabel
  }

  const rootStyle =
    docked || layout === null
      ? {}
      : {
          left: layout.x + 'px',
          top: layout.y + 'px',
          right: 'auto',
          ...(layout.w === null ? {} : { width: layout.w + 'px', maxWidth: 'none' }),
          ...(layout.h === null ? {} : { height: layout.h + 'px', maxHeight: 'none' }),
        }

  const segments = [
    { id: 'session', label: '当前会话', count: bySession.filter((t) => !t.verified).length },
    { id: 'dir', label: '当前目录', count: byDir.filter((t) => !t.verified).length },
    { id: 'all', label: '全部', count: openCount },
  ]

  const flatVisibleIds = allOpenInScope.map((t) => t.id)

  return h(
    'div',
    {
      className: 'dshtb-root',
      'data-dshtb-skin': skin,
      'data-dshtb-density': density,
      'data-dshtb-docked': docked ? 'true' : 'false',
      style: rootStyle,
    },
    h(
      'div',
      { className: 'dshtb-card' },
      // Header bar
      h(
        'header',
        {
          className: 'dshtb-head',
          title: docked ? 'TODO 板（右侧栏停靠）' : '拖动移动 · 双击还原默认位置',
          onPointerDown: beginDrag,
          onPointerMove: movePointer,
          onPointerUp: endPointer,
          onPointerCancel: endPointer,
          onDoubleClick: resetLayout,
        },
        h(
          'span',
          {
            className: 'dshtb-brand',
            title: (data && data.storagePath ? '存储：' + data.storagePath + '\n' : '') + 'Alt+Shift+T 快速切换显隐',
          },
          h('span', { className: 'dshtb-brand-ic' }, Icons.logo(15)),
          'TODO',
        ),
        h(
          'span',
          { className: 'dshtb-stats' },
          h('span', { className: 'dshtb-stat', title: '全部未验收待办' }, String(openCount)),
          awaitingVerify > 0
            ? h('span', { className: 'dshtb-stat warn', title: 'AI 已完成，等你验收' }, '待验 ' + awaitingVerify)
            : null,
        ),
        h('span', { className: 'dshtb-sp' }),
        h(
          'div',
          { className: 'dshtb-head-acts' },
          h(
            'button',
            {
              type: 'button',
              className: 'dshtb-toolbtn dshtb-skin',
              title: '切换主题风格（当前：' + (skin === 'theme' ? '随主题' : '清爽蓝白') + '）',
              'aria-label': '切换主题风格',
              onClick: () => setSkin(skin === 'theme' ? 'light' : 'theme'),
            },
            Icons.theme(14),
          ),
          bridge.sidebarAvailable || docked
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dshtb-toolbtn dshtb-dock',
                  title: docked ? '切换为浮窗模式' : '停靠到 DSH 右侧栏',
                  'aria-label': docked ? '切换为浮窗模式' : '停靠到 DSH 右侧栏',
                  onClick: handleToggleDock,
                },
                docked ? Icons.floatWin(14) : Icons.dockRight(14),
              )
            : null,
          h(
            'button',
            {
              type: 'button',
              className: 'dshtb-toolbtn dshtb-log' + (page === 'log' ? ' on' : ''),
              title: page === 'log' ? '返回待办列表' : '开发者日志' + (logAlert ? '（有新错误/警告）' : ''),
              'aria-label': page === 'log' ? '返回待办列表' : '打开开发者日志',
              'aria-pressed': page === 'log' ? 'true' : 'false',
              onClick: () => setPage((p) => (p === 'log' ? 'board' : 'log')),
            },
            page === 'log' ? Icons.back(14) : Icons.log(14),
            logAlert ? h('span', { className: 'dshtb-dot' }) : null,
          ),
          h(
            'button',
            {
              type: 'button',
              className: 'dshtb-toolbtn dshtb-settings' + (page === 'settings' ? ' on' : ''),
              title: page === 'settings' ? '返回待办列表' : '设置',
              'aria-label': page === 'settings' ? '返回待办列表' : '打开设置',
              'aria-pressed': page === 'settings' ? 'true' : 'false',
              onClick: () => setPage((p) => (p === 'settings' ? 'board' : 'settings')),
            },
            page === 'settings' ? Icons.back(14) : Icons.settings(14),
          ),
          !docked
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dshtb-toolbtn dshtb-fold',
                  title: '折叠为一行停靠条',
                  'aria-label': '折叠为一行停靠条',
                  onClick: foldToParked,
                },
                Icons.collapseBar(14),
              )
            : null,
          !docked
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dshtb-toolbtn dshtb-pin-left',
                  title: '贴到左侧栏（收成竖条，鼠标靠近展开）',
                  'aria-label': '贴到左侧栏',
                  onClick: () => pinToEdge(),
                },
                Icons.edgeRail(14),
              )
            : null,
          !docked
            ? h(
                'button',
                {
                  type: 'button',
                  className: 'dshtb-toolbtn dshtb-hide',
                  title: '隐藏为角落小圆点（不影响后台自动接续）',
                  'aria-label': '隐藏为角落小圆点',
                  onClick: () => setViewMode('hidden'),
                },
                Icons.miniDot(14),
              )
            : null,
        ),
      ),

      // Main page swap: Settings / Log / Board
      page === 'settings'
        ? h(SettingsView, {
            savedSettings,
            skin,
            density,
            dockMode,
            sidebarAvailable: bridge.sidebarAvailable,
            busy,
            onChangeSkin: setSkin,
            onChangeDensity: setDensity,
            onChangeDockMode: (next) => {
              if (next === 'sidebar' && !docked) handleToggleDock()
              else if (next === 'float' && docked) handleToggleDock()
              else setDockMode(next)
            },
            onSaveHostSettings: (settings) => {
              setBusy(true)
              mutate('settings', { settings }).then((res) => {
                setBusy(false)
                if (res && res.ok) showToast('设置已保存')
              })
            },
          })
        : page === 'log'
          ? h(LogView, {
              logLines,
              logNote,
              logLevels,
              logSource,
              logQuery,
              logCopied,
              onToggleLevel: (lv) =>
                setLogLevels((cur) => {
                  const next = { ...cur, [lv]: !cur[lv] }
                  return LOG_LEVELS.some((k) => next[k] === true) ? next : cur
                }),
              onCycleSource: () =>
                setLogSource((cur) => {
                  const next = cur === 'self' ? 'other' : cur === 'other' ? 'all' : 'self'
                  saveLogSource(next)
                  return next
                }),
              onChangeQuery: setLogQuery,
              onCopy: (rendered) =>
                copyText(logAsText({ render: rendered })).then((ok) => {
                  setLogCopied(ok ? '已复制 ' + rendered.length + ' 条' : '复制失败')
                  window.setTimeout(() => setLogCopied(''), 2000)
                }),
              onExport: (rendered) => {
                const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
                const ok = downloadText('dsh-todo-board-log-' + stamp + '.txt', logAsText({ render: rendered }))
                setLogCopied(ok ? '已导出' : '导出失败')
                window.setTimeout(() => setLogCopied(''), 2000)
              },
              onClear: () => {
                setLogLines([])
                setLogCopied('已清空本面板显示')
                window.setTimeout(() => setLogCopied(''), 2000)
              },
            })
          : [
              // Scope tabs
              h(
                'nav',
                { key: 'seg', className: 'dshtb-seg', 'aria-label': '待办范围切换' },
                segments.map((seg) =>
                  h(
                    'button',
                    {
                      type: 'button',
                      key: seg.id,
                      className: filter === seg.id ? 'on' : '',
                      'aria-pressed': filter === seg.id ? 'true' : 'false',
                      onClick: () => setFilter(seg.id),
                    },
                    seg.label,
                    h('em', null, String(seg.count)),
                  ),
                ),
              ),
              // Compact quick-add composer
              h(Composer, {
                key: 'composer',
                cwd,
                busy,
                onCreate: handleCreate,
                onError: setErr,
              }),
              // Search, status filters & queue control bar
              h(
                'div',
                { key: 'bar', className: 'dshtb-bar' },
                h(
                  'div',
                  { className: 'dshtb-bar-row' },
                  h(
                    'div',
                    { className: 'dshtb-search' },
                    Icons.search(12),
                    h('input', {
                      type: 'text',
                      'aria-label': '搜索待办',
                      placeholder: '搜索标题、备注或目录…',
                      value: searchQuery,
                      onChange: (e) => setSearchQuery(e.target.value),
                    }),
                    searchQuery !== ''
                      ? h(
                          'button',
                          {
                            type: 'button',
                            className: 'dshtb-ic',
                            style: { width: '18px', height: '18px' },
                            'aria-label': '清空搜索',
                            onClick: () => setSearchQuery(''),
                          },
                          Icons.close(10),
                        )
                      : null,
                  ),
                  STATUS_FILTERS.map((sf) => {
                    const count =
                      sf.id === 'awaiting'
                        ? scopeAwaitingCount
                        : sf.id === 'lost'
                          ? scopeLostCount
                          : 0
                    if ((sf.id === 'lost' && count === 0) && statusFilter !== 'lost') return null
                    return h(
                      'button',
                      {
                        type: 'button',
                        key: sf.id,
                        className: 'dshtb-fchip' + (statusFilter === sf.id ? ' on' : ''),
                        onClick: () => setStatusFilter(sf.id),
                      },
                      sf.label,
                      count > 0 ? h('span', null, String(count)) : null,
                    )
                  }),
                ),
                h(
                  'div',
                  { className: 'dshtb-qctrl' },
                  h(
                    'button',
                    {
                      type: 'button',
                      className: 'dshtb-qbtn-act' + (autoContinueOn ? '' : ' paused'),
                      title: autoContinueOn
                        ? '自动接续运行中：点击可全局暂停后续自动派发'
                        : '自动接续已暂停：点击恢复自动派发',
                      'aria-pressed': autoContinueOn ? 'true' : 'false',
                      onClick: handleToggleAutoContinue,
                    },
                    autoContinueOn ? Icons.pause(11) : Icons.play(11),
                    autoContinueOn ? '接续中' : '已暂停',
                  ),
                  scopeRemindCount > 0
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'dshtb-qbtn-act primary',
                          disabled: busy,
                          title: '把当前列表里所有「提醒」转为「自动续跑」并立即执行第一条',
                          onClick: handleStartQueue,
                        },
                        Icons.play(11),
                        '启动队列 (' + scopeRemindCount + ')',
                      )
                    : null,
                  scopeAwaitingCount > 1
                    ? h(
                        'button',
                        {
                          type: 'button',
                          className: 'dshtb-qbtn-act ok',
                          title: '一键验收当前视图内全部 AI 已完成条目',
                          onClick: handleVerifyAllDone,
                        },
                        Icons.verify(12),
                        '全部验收 (' + scopeAwaitingCount + ')',
                      )
                    : null,
                ),
              ),
              // Scrollable task list + completed list
              h(
                'div',
                { key: 'scroll', className: 'dshtb-scroll' },
                openRowCount === 0
                  ? h(
                      'div',
                      { className: 'dshtb-empty' },
                      needle !== '' || statusFilter !== 'all'
                        ? '没有符合当前筛选条件的待办'
                        : completed.length > 0
                          ? '待办已全部清空（已验收条目在下方）'
                          : filter === 'session'
                            ? '当前会话还没有待办，在上方输入或用 /todo 拆分长任务'
                            : filter === 'dir'
                              ? '当前目录还没有待办'
                              : '待办板为空',
                    )
                  : boxes.map((box) =>
                      h(
                        'section',
                        { key: 'box-' + box.mapKey },
                        // In single-session view with only current session box, hide redundant box header unless dragging or orphan
                        boxes.length > 1 || filter !== 'session' || box.isOrphan || dragId !== ''
                          ? h(
                              'div',
                              {
                                className:
                                  'dshtb-group' +
                                  (overBoxKey === box.mapKey && dragId !== '' ? ' drop-over' : ''),
                                title: box.isOrphan
                                  ? '原父容器已失效，可在行菜单点击「移入当前会话」'
                                  : '拖待办到这里可将其交由此会话执行',
                                onDragOver: (e) => {
                                  if (box.isOrphan) return
                                  e.preventDefault()
                                  if (overBoxKey !== box.mapKey) setOverBoxKey(box.mapKey)
                                },
                                onDragLeave: () => {
                                  if (overBoxKey === box.mapKey) setOverBoxKey('')
                                },
                                onDrop: (e) => {
                                  e.preventDefault()
                                  if (!box.isOrphan) handleDropOnBox(box.key)
                                },
                              },
                              h('span', { className: 'dshtb-group-name' }, boxLabel(box)),
                              h('span', { className: 'dshtb-group-line' }),
                              !box.isOrphan && box.key !== currentId && bridge.openSession
                                ? h(
                                    'button',
                                    {
                                      type: 'button',
                                      className: 'dshtb-group-jump',
                                      title: '切换到该会话',
                                      onClick: () => bridge.openSession(box.key),
                                    },
                                    Icons.jump(11),
                                    '跳转',
                                  )
                                : null,
                            )
                          : null,
                        box.entries.length === 0
                          ? h('div', { className: 'dshtb-boxempty' }, '这个会话还没有待办')
                          : box.entries.map((entry) => {
                              const pos = flatVisibleIds.indexOf(entry.todo.id)
                              const showDir =
                                filter === 'all' || (cwdKey !== '' && entry.todo.dir !== cwdKey)
                              return h(TodoRow, {
                                key: entry.todo.id,
                                todo: entry.todo,
                                completed: false,
                                depth: entry.depth,
                                showDirBadge: showDir,
                                currentId,
                                isFirst: pos <= 0,
                                isLast: pos < 0 || pos >= flatVisibleIds.length - 1,
                                hasParent: entry.todo.runIn && entry.todo.runIn.kind === 'after',
                                dragId,
                                dropTarget,
                                menuOpen: openMenuId === entry.todo.id,
                                onToggleMenu: (id) => setOpenMenuId((cur) => (cur === id ? '' : id)),
                                onCloseMenu: () => setOpenMenuId(''),
                                onPatch: handlePatch,
                                onRun: handleRun,
                                onRemove: handleRemove,
                                onMoveStep: handleMoveStep,
                                onOpenSession: bridge.openSession,
                                onViewImage: setViewing,
                                onDragStart: setDragId,
                                onDragOverZone: (id, zone) =>
                                  setDropTarget((cur) =>
                                    cur !== null && cur.id === id && cur.zone === zone ? cur : { id, zone },
                                  ),
                                onDropZone: handleDropZone,
                                onDragEnd: clearDrag,
                                onAppendImages: handleAppendImages,
                                busy,
                              })
                            }),
                      ),
                    ),
                // Completed section
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshtb-sect',
                    'aria-expanded': sections.done ? 'true' : 'false',
                    onClick: () =>
                      setSections((cur) => {
                        const next = { ...cur, done: !cur.done }
                        saveSections(next)
                        return next
                      }),
                  },
                  sections.done ? Icons.chevronDown(12) : Icons.chevronRight(12),
                  '已完成 ' + completed.length,
                ),
                sections.done
                  ? completed.length === 0
                    ? h('div', { className: 'dshtb-doneempty' }, '还没有已验收的待办。点击「验收」即可归档到这里。')
                    : completed.map((todo) =>
                        h(TodoRow, {
                          key: todo.id,
                          todo,
                          completed: true,
                          depth: 0,
                          showDirBadge: filter === 'all',
                          currentId,
                          isFirst: true,
                          isLast: true,
                          hasParent: false,
                          dragId: '',
                          dropTarget: null,
                          menuOpen: openMenuId === todo.id,
                          onToggleMenu: (id) => setOpenMenuId((cur) => (cur === id ? '' : id)),
                          onCloseMenu: () => setOpenMenuId(''),
                          onPatch: handlePatch,
                          onRun: handleRun,
                          onRemove: handleRemove,
                          onMoveStep: () => {},
                          onOpenSession: bridge.openSession,
                          onViewImage: setViewing,
                          onDragStart: () => {},
                          onDragOverZone: () => {},
                          onDropZone: () => {},
                          onDragEnd: () => {},
                          onAppendImages: handleAppendImages,
                          busy,
                        }),
                      )
                  : null,
              ),
            ],

      // Undo toast & error bars
      h(UndoToast, { toast, onUndo: handleUndo, onDismiss: () => setToast(null) }),
      err !== ''
        ? h(
            'div',
            { className: 'dshtb-err', role: 'alert' },
            h('span', { style: { flex: 1 } }, err),
            h(
              'button',
              {
                type: 'button',
                className: 'dshtb-ic',
                'aria-label': '关闭错误提示',
                onClick: () => setErr(''),
              },
              Icons.close(10),
            ),
          )
        : null,
      data && data.storageError ? h('div', { className: 'dshtb-err', role: 'alert' }, data.storageError) : null,

      // Clean footer (Cordis DOM hijack removed!)
      page === 'board'
        ? h(
            'footer',
            { className: 'dshtb-foot' },
            h('span', {
              className: 'dshtb-live-dot' + (sseLive ? ' on' : ''),
              title: sseLive ? '实时事件流已连接' : '轮询同步中',
            }),
            h('span', { title: '插件客户端构建版本' }, 'v' + BUILD),
            h('span', { className: 'dshtb-sp' }),
            verifiedCount > 0
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshtb-link',
                    title: '删除全部已验收条目（支持撤销）',
                    onClick: handleClearVerified,
                  },
                  '清理已验收 ' + verifiedCount,
                )
              : null,
          )
        : null,

      !docked
        ? h('div', {
            className: 'dshtb-resize',
            title: '拖动缩放 · 双击还原默认尺寸',
            onPointerDown: beginResize,
            onPointerMove: movePointer,
            onPointerUp: endPointer,
            onPointerCancel: endPointer,
            onDoubleClick: resetLayout,
          })
        : null,
      h(Lightbox, { image: viewing, onClose: () => setViewing(null) }),
    ),
  )
}
