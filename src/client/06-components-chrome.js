// Floating chrome components: MiniDot (Issue #5), ParkedPill, EdgeRail, UndoToast, Lightbox.

/**
 * Vertical strip parked against the host left sidebar's right edge.
 *
 * Collapsed: only the stacked letters T/O/D/O plus an open-count badge.
 * Hover (rail body or its hot zone): the 1-line parked bar slides out to the
 * right; leaving that zone collapses it again. Dragging the rail off the edge
 * hands the board back to the free-floating parked bar.
 */
function EdgeRail(props) {
  const {
    openCount,
    awaitingVerify,
    nextTitle,
    emptyText,
    skin,
    density,
    edgeX,
    edgeY,
    expanded,
    rootRef,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onRailClick,
    onClick,
    onPillPointerDown,
    onPillPointerMove,
    onPillPointerUp,
  } = props

  const titleText =
    'TODO 板（已贴边）· 鼠标靠近展开停靠条 · 拖动可移开\n' +
    '未验收 ' + openCount + (awaitingVerify > 0 ? ' · 待验 ' + awaitingVerify : '') +
    (nextTitle ? '\n下一条：' + nextTitle : '\n' + emptyText)

  const letters = ['T', 'O', 'D', 'O'].map((ch, i) =>
    h('span', { key: 'l' + i, className: 'dshtb-edge-ch' }, ch),
  )

  return h(
    'div',
    {
      className: 'dshtb-root',
      'data-dshtb-skin': skin,
      'data-dshtb-density': density,
      ref: rootRef,
      style: { left: edgeX + 'px', top: edgeY + 'px', right: 'auto', bottom: 'auto', width: 'auto', height: 'auto', maxWidth: 'none', maxHeight: 'none' },
    },
    h(
      'div',
      { className: 'dshtb-edge' + (expanded ? ' on' : '') },
      // Hover is tracked geometrically on document pointermove (rail ∪ bar), so
      // this wrapper carries no enter/leave handlers — it only hosts the rail.
      h(
        'div',
        { className: 'dshtb-edge-hot' },
        h(
          'button',
          {
            type: 'button',
            className: 'dshtb-edge-rail',
            title: titleText,
            'aria-label': 'TODO 板（已贴边）· 未验收 ' + openCount + ' 条',
            'aria-expanded': expanded ? 'true' : 'false',
            onPointerDown,
            onPointerMove,
            onPointerUp,
            onPointerCancel: onPointerUp,
            onClick: onRailClick,
          },
          h('span', { className: 'dshtb-edge-letters' }, letters),
          openCount > 0
            ? h(
                'span',
                { className: 'dshtb-edge-badge' + (awaitingVerify > 0 ? ' warn' : '') },
                openCount > 99 ? '99+' : String(openCount),
              )
            : null,
        ),
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-edge-pill',
          title: 'TODO 板 · 点击展开面板 · 拖动移开',
          'aria-label': '展开 TODO 板面板',
          tabIndex: expanded ? 0 : -1,
          onPointerDown: onPillPointerDown,
          onPointerMove: onPillPointerMove,
          onPointerUp: onPillPointerUp,
          onPointerCancel: onPillPointerUp,
          onClick,
        },
        h('span', { className: 'lbl' }, 'TODO'),
        h('span', { className: 'dshtb-badge' + (awaitingVerify > 0 ? ' warn' : '') }, String(openCount)),
        h('span', { className: 'next' }, nextTitle ? '下一条 · ' + nextTitle : emptyText),
        awaitingVerify > 0 ? h('span', { className: 'dshtb-badge warn' }, '待验 ' + awaitingVerify) : null,
      ),
    ),
  )
}

function MiniDot(props) {
  const {
    openCount,
    awaitingVerify,
    nextTitle,
    skin,
    density,
    pos,
    onDragMove,
    onDragEnd,
    onRestore,
  } = props

  const dragRef = React.useRef(null)

  function onPointerDown(e) {
    if (e.button !== 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    dragRef.current = {
      active: true,
      moved: false,
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      originX: rect.left,
      originY: rect.top,
    }
    if (typeof e.currentTarget.setPointerCapture === 'function') {
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch (err) {
        /* ignore in synthetic environments */
      }
    }
  }

  function onPointerMove(e) {
    const d = dragRef.current
    if (d === null || !d.active || d.pointerId !== e.pointerId) return
    const dx = e.clientX - d.startX
    const dy = e.clientY - d.startY
    if (!d.moved) {
      if (Math.abs(dx) < PARK_SLOP && Math.abs(dy) < PARK_SLOP) return
      d.moved = true
    }
    onDragMove(clampMini({ x: d.originX + dx, y: d.originY + dy }))
  }

  function onPointerUp(e) {
    const d = dragRef.current
    if (d === null || !d.active) return
    d.active = false
    if (d.moved) {
      onDragEnd()
    }
  }

  function onClick() {
    const d = dragRef.current
    if (d !== null && d.moved) {
      d.moved = false
      return
    }
    onRestore()
  }

  const rootStyle =
    pos === null
      ? {
          left: 'auto',
          top: 'auto',
          right: '16px',
          bottom: '20px',
          width: 'auto',
          height: 'auto',
          maxWidth: 'none',
          maxHeight: 'none',
        }
      : {
          left: pos.x + 'px',
          top: pos.y + 'px',
          right: 'auto',
          bottom: 'auto',
          width: 'auto',
          height: 'auto',
          maxWidth: 'none',
          maxHeight: 'none',
        }

  const titleText =
    'TODO 板（已隐藏）· 点击展开 · 拖动贴边\n' +
    '未验收 ' + openCount + (awaitingVerify > 0 ? ' · 待验 ' + awaitingVerify : '') +
    (nextTitle ? '\n下一条：' + nextTitle : '')

  return h(
    'div',
    {
      className: 'dshtb-root',
      'data-dshtb-skin': skin,
      'data-dshtb-density': density,
      style: rootStyle,
    },
    h(
      'button',
      {
        type: 'button',
        className: 'dshtb-mini',
        title: titleText,
        'aria-label': '展开 TODO 板（未验收 ' + openCount + ' 条）',
        onPointerDown,
        onPointerMove,
        onPointerUp,
        onPointerCancel: onPointerUp,
        onClick,
      },
      Icons.logo(18),
      openCount > 0
        ? h(
            'span',
            { className: 'dshtb-mini-badge' + (awaitingVerify > 0 ? ' warn' : '') },
            openCount > 99 ? '99+' : String(openCount),
          )
        : null,
    ),
  )
}

function ParkedPill(props) {
  const {
    skin,
    density,
    layout,
    pillRef,
    openCount,
    awaitingVerify,
    nextTitle,
    emptyText,
    storagePath,
    onPointerDown,
    onPointerMove,
    onPointerUp,
    onClick,
    onHideToMini,
    onPinEdge,
  } = props

  const rootStyle =
    layout === null
      ? { width: 'auto', height: 'auto', maxWidth: 'none', maxHeight: 'none' }
      : {
          left: layout.x + 'px',
          top: layout.y + 'px',
          right: 'auto',
          width: 'auto',
          height: 'auto',
          maxWidth: 'none',
          maxHeight: 'none',
        }

  return h(
    'div',
    {
      className: 'dshtb-root',
      'data-dshtb-skin': skin,
      'data-dshtb-density': density,
      style: rootStyle,
    },
    h(
      'div',
      { className: 'dshtb-pill-wrap', ref: pillRef },
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-pill',
          title:
            'TODO 板 · 点击展开 · 拖动移动' +
            (nextTitle ? '：' + nextTitle : '（' + emptyText + '）') +
            (storagePath ? '\n存储：' + storagePath : ''),
          onPointerDown,
          onPointerMove,
          onPointerUp,
          onPointerCancel: onPointerUp,
          onClick,
        },
        h('span', { className: 'lbl' }, 'TODO'),
        h('span', { className: 'dshtb-badge' + (awaitingVerify > 0 ? ' warn' : '') }, String(openCount)),
        h('span', { className: 'next' }, nextTitle ? '下一条 · ' + nextTitle : emptyText),
        awaitingVerify > 0 ? h('span', { className: 'dshtb-badge warn' }, '待验 ' + awaitingVerify) : null,
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-toolbtn dshtb-pin-left',
          title: '贴到左侧栏',
          'aria-label': '贴到左侧栏',
          onClick: onPinEdge,
        },
        Icons.edgeRail(13),
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-toolbtn dshtb-hide',
          title: '隐藏为角落小圆点',
          'aria-label': '隐藏为角落小圆点',
          onClick: onHideToMini,
        },
        Icons.miniDot(13),
      ),
    ),
  )
}

function UndoToast(props) {
  const { toast, onUndo, onDismiss } = props
  if (toast === null) return null
  return h(
    'div',
    { className: 'dshtb-toast', role: 'status', 'aria-live': 'polite' },
    h('span', null, toast.label),
    h(
      'div',
      { style: { display: 'inline-flex', alignItems: 'center', gap: '4px' } },
      toast.undoId
        ? h(
            'button',
            { type: 'button', onClick: () => onUndo(toast.undoId) },
            Icons.undo(12),
            '撤销',
          )
        : null,
      h(
        'button',
        {
          type: 'button',
          style: { background: 'transparent', color: 'inherit', padding: '2px 4px' },
          'aria-label': '关闭提示',
          onClick: onDismiss,
        },
        Icons.close(11),
      ),
    ),
  )
}

function Lightbox(props) {
  const { image, onClose } = props
  React.useEffect(() => {
    if (image === null) return
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [image, onClose])

  if (image === null) return null
  return h(
    'div',
    {
      className: 'dshtb-light',
      role: 'dialog',
      'aria-modal': 'true',
      'aria-label': '图片预览',
      onClick: onClose,
    },
    h('img', {
      src: imageUrl(image.attachmentId),
      alt: image.name || '附图',
      onClick: (e) => e.stopPropagation(),
    }),
    h(
      'div',
      { className: 'dshtb-lightcap' },
      (image.name || '附图') + ' · ' + image.width + '×' + image.height + ' · 点空白处或按 Esc 关闭',
    ),
  )
}
