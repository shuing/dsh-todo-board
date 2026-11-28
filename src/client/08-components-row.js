// Refined TodoRow component:
// - De-duplicated directory badge
// - Clear AI-done -> "✓ 验收" verification CTA (retains dual-check contract)
// - 3-zone drag-and-drop indicators (before / inside / after)
// - Accessible overflow menu with Move Up / Move Down / Unnest / Move to Current Session
// - Inline title/note/schedule editing + Ctrl+V append images on existing rows

function TodoRow(props) {
  const {
    todo,
    completed,
    depth,
    showDirBadge,
    currentId,
    isFirst,
    isLast,
    hasParent,
    dragId,
    dropTarget,
    menuOpen,
    onToggleMenu,
    onCloseMenu,
    onPatch,
    onRun,
    onRemove,
    onMoveStep,
    onOpenSession,
    onViewImage,
    onDragStart,
    onDragOverZone,
    onDropZone,
    onDragEnd,
    onAppendImages,
    busy,
  } = props

  const [editingTitle, setEditingTitle] = React.useState(false)
  const [titleDraft, setTitleDraft] = React.useState('')
  const [editingNote, setEditingNote] = React.useState(false)
  const [noteDraft, setNoteDraft] = React.useState('')
  const [editingWhen, setEditingWhen] = React.useState(false)
  const [whenDraft, setWhenDraft] = React.useState('')
  const editRef = React.useRef(null)
  const menuRef = React.useRef(null)

  React.useEffect(() => {
    if (!menuOpen) return
    const onDocDown = (e) => {
      if (menuRef.current !== null && !menuRef.current.contains(e.target)) {
        onCloseMenu()
      }
    }
    const onDocKey = (e) => {
      if (e.key === 'Escape') onCloseMenu()
    }
    document.addEventListener('pointerdown', onDocDown)
    document.addEventListener('keydown', onDocKey)
    return () => {
      document.removeEventListener('pointerdown', onDocDown)
      document.removeEventListener('keydown', onDocKey)
    }
  }, [menuOpen, onCloseMenu])

  React.useEffect(() => {
    const el = editRef.current
    if (!editingTitle || el === null) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 200) + 'px'
  }, [editingTitle, titleDraft])

  const finished = completed === true
  const state =
    typeof todo.state === 'string' ? todo.state : todo.dispatchedAt > 0 ? 'dispatched' : 'pending'
  const runnable = state === 'pending'
  const awaiting = todo.aiDone && !todo.verified
  const noteText = typeof todo.note === 'string' ? todo.note : ''
  const images = Array.isArray(todo.images) ? todo.images : []
  const nest = typeof depth === 'number' && depth > 0 ? Math.min(depth, 4) : 0

  const isDropSelf = dropTarget !== null && dropTarget.id === todo.id && dragId !== '' && dragId !== todo.id
  const dropZone = isDropSelf ? dropTarget.zone : ''

  let cls = 'dshtb-item'
  if (todo.verified) cls += ' done'
  else if (awaiting) cls += ' awaiting'
  if (dragId === todo.id) cls += ' dragging'
  if (dropZone === 'before') cls += ' drop-before'
  else if (dropZone === 'after') cls += ' drop-after'
  else if (dropZone === 'inside') cls += ' drop-inside'
  if (menuOpen) cls += ' menu-open'

  function startEditTitle() {
    setTitleDraft(todo.title)
    setEditingTitle(true)
    onCloseMenu()
  }

  function saveEditTitle() {
    const next = titleDraft.trim()
    setEditingTitle(false)
    if (next !== '' && next !== todo.title) onPatch(todo.id, { title: next })
  }

  function startEditNote() {
    setNoteDraft(noteText)
    setEditingNote(true)
    onCloseMenu()
  }

  function saveEditNote() {
    const next = noteDraft
    setEditingNote(false)
    if (next !== noteText) onPatch(todo.id, { note: next })
  }

  function startEditWhen() {
    setWhenDraft(todo.schedule || '')
    setEditingWhen(true)
    onCloseMenu()
  }

  function saveEditWhen(val) {
    const next = typeof val === 'string' ? val : whenDraft
    setEditingWhen(false)
    onPatch(todo.id, { schedule: next })
  }

  function handlePasteAppend(e) {
    const files = clipboardImages(e.clipboardData)
    if (files.length === 0) return
    e.preventDefault()
    onAppendImages(todo, files)
  }

  function cycleMode() {
    const next = MODES[(MODES.indexOf(todo.mode) + 1) % MODES.length]
    onPatch(todo.id, { mode: next })
  }

  const dropLabel =
    dropZone === 'before'
      ? '移到此行前'
      : dropZone === 'after'
        ? '移到此行后'
        : dropZone === 'inside'
          ? '设为子待办'
          : ''

  // Build compact high-signal metadata chips
  const meta = []
  meta.push(
    h(
      'button',
      {
        type: 'button',
        key: 'mode',
        className: 'dshtb-chip',
        title: '点击切换执行模式（当前：' + MODE_LABEL[todo.mode] + '）',
        onClick: cycleMode,
      },
      MODE_SHORT[todo.mode],
    ),
  )

  if (state === 'lost') {
    const attempts =
      typeof todo.lostAttempts === 'number' && todo.lostAttempts > 1
        ? '（已退避重试 ' + todo.lostAttempts + ' 次）'
        : ''
    const lost = LOST_CHIP[todo.lostKind] || LOST_CHIP['no-session']
    meta.push(
      h(
        'span',
        {
          key: 'state',
          className: 'dshtb-chip bad',
          title: (todo.lostReason || '目标会话已不存在') + attempts + '\n' + lost.hint,
        },
        lost.label,
      ),
    )
  } else if (!todo.verified) {
    const chip = STATE_CHIP[state] || STATE_CHIP.pending
    const hint =
      state === 'dispatched' && todo.targetAlive === false
        ? chip.hint + '\n目标会话已关闭，不会自动重试；可在菜单里「重置派发」或改模式重跑。'
        : chip.hint
    meta.push(
      h(
        'span',
        { key: 'state', className: 'dshtb-chip ' + chip.cls, title: hint },
        state === 'running' ? h('span', { className: 'dshtb-pulse' }) : null,
        chip.label,
      ),
    )
  }

  if (todo.schedule) {
    const due = typeof todo.dueAt === 'number' && todo.dueAt > 0 && todo.dueAt <= Date.now()
    meta.push(
      h(
        'button',
        {
          type: 'button',
          key: 'when',
          className: 'dshtb-chip' + (due ? ' due' : ''),
          title: (due ? '已到时间：' : '定时执行：') + todo.schedule + '\n点击修改时间',
          onClick: startEditWhen,
        },
        Icons.clock(11),
        todo.schedule.slice(5).replace('T', ' '),
      ),
    )
  }

  if (showDirBadge && (todo.dirLabel || todo.dirPath)) {
    meta.push(
      h(
        'span',
        { key: 'dir', className: 'dshtb-chip dir', title: '工作目录：' + (todo.dirPath || todo.dir) },
        todo.dirLabel || '(未指定)',
      ),
    )
  }

  if (todo.runSessionId && todo.runSessionId !== currentId && typeof onOpenSession === 'function') {
    meta.push(
      h(
        'button',
        {
          type: 'button',
          key: 'sess',
          className: 'dshtb-chip sess',
          title: '点击跳转到执行会话 ' + todo.runSessionId,
          onClick: () => onOpenSession(todo.runSessionId),
        },
        Icons.jump(10),
        '会话 ' + todo.runSessionId.slice(-6),
      ),
    )
  }

  const dragProps = finished
    ? {}
    : {
        onDragStart: (e) => {
          onDragStart(todo.id)
          if (e.dataTransfer) {
            e.dataTransfer.effectAllowed = 'move'
            e.dataTransfer.setData('text/plain', todo.id)
          }
        },
        onDragOver: (e) => {
          e.preventDefault()
          if (e.dataTransfer) e.dataTransfer.dropEffect = 'move'
          if (dragId === '' || dragId === todo.id) return
          const rect = e.currentTarget.getBoundingClientRect()
          const rel = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5
          const zone = rel < 0.28 ? 'before' : rel > 0.72 ? 'after' : 'inside'
          onDragOverZone(todo.id, zone)
        },
        onDrop: (e) => {
          e.preventDefault()
          if (dragId === '' || dragId === todo.id) return
          const rect = e.currentTarget.getBoundingClientRect()
          const rel = rect.height > 0 ? (e.clientY - rect.top) / rect.height : 0.5
          const zone = rel < 0.28 ? 'before' : rel > 0.72 ? 'after' : 'inside'
          onDropZone(todo.id, zone)
        },
        onDragEnd,
      }

  return h(
    'div',
    Object.assign(
      {
        className: cls,
        'data-dshtb-nest': String(nest),
        'data-dshtb-id': todo.id,
        draggable: finished ? false : !editingTitle && !editingNote && !editingWhen,
      },
      dragProps,
    ),
    dropLabel !== '' ? h('span', { className: 'dshtb-drop-tag' }, dropLabel) : null,
    finished
      ? null
      : h(
          'span',
          { className: 'dshtb-grip', title: '拖动排序（拖至行中间可设为子待办）' },
          Icons.grip(12),
        ),
    h(
      'div',
      { className: 'dshtb-checks' },
      todo.verified
        ? h(
            'button',
            {
              type: 'button',
              className: 'dshtb-cb me on',
              'aria-label': '取消验收并重新打开',
              'aria-pressed': 'true',
              title: '已验收 — 点击撤销并重新打开',
              onClick: () => onPatch(todo.id, { verified: false }),
            },
            Icons.check(11),
          )
        : [
            h(
              'button',
              {
                type: 'button',
                key: 'ai',
                className: 'dshtb-cb ai' + (todo.aiDone ? ' on' : ''),
                'aria-label': todo.aiDone ? '撤销 AI 已完成' : '标记 AI 已完成',
                'aria-pressed': todo.aiDone ? 'true' : 'false',
                title: todo.aiDone ? 'AI 已完成（左勾）— 点击撤销' : 'AI 已完成（左勾，可手动切换）',
                onClick: () => onPatch(todo.id, { aiDone: !todo.aiDone }),
              },
              todo.aiDone ? Icons.check(11) : null,
            ),
            h(
              'button',
              {
                type: 'button',
                key: 'me',
                className: 'dshtb-cb me',
                'aria-label': '标记用户已验收',
                'aria-pressed': 'false',
                title: '用户验收（圆勾，勾选后移入已完成）',
                onClick: () => onPatch(todo.id, { verified: true }),
              },
              null,
            ),
          ],
    ),
    h(
      'div',
      { className: 'dshtb-body' },
      editingTitle
        ? h(
            'div',
            null,
            h('textarea', {
              ref: editRef,
              className: 'dshtb-edit',
              autoFocus: true,
              rows: 2,
              'aria-label': '编辑待办标题',
              value: titleDraft,
              onChange: (e) => setTitleDraft(e.target.value),
              onPaste: handlePasteAppend,
              onBlur: saveEditTitle,
              onKeyDown: (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  saveEditTitle()
                }
                if (e.key === 'Escape') setEditingTitle(false)
              },
            }),
          )
        : h(
            'div',
            { className: 'dshtb-title-line' },
            h(
              'div',
              { className: 'dshtb-t', title: '双击编辑标题', onDoubleClick: startEditTitle },
              todo.title,
            ),
            awaiting
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshtb-verify-cta',
                    title: '确认 AI 工作无误，验收归档',
                    onClick: () => onPatch(todo.id, { verified: true }),
                  },
                  Icons.check(11),
                  '验收',
                )
              : null,
          ),
      editingNote
        ? h(
            'div',
            null,
            h('textarea', {
              className: 'dshtb-notearea',
              autoFocus: true,
              rows: 3,
              'aria-label': '编辑备注',
              placeholder: '写给执行会话的上下文或验收标准（支持 Ctrl+V 追加截图）…',
              value: noteDraft,
              onChange: (e) => setNoteDraft(e.target.value),
              onPaste: handlePasteAppend,
              onKeyDown: (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault()
                  saveEditNote()
                }
                if (e.key === 'Escape') setEditingNote(false)
              },
            }),
            h(
              'div',
              { className: 'dshtb-edit-actions' },
              h(
                'button',
                { type: 'button', className: 'dshtb-btn-sm primary', onClick: saveEditNote },
                '保存备注',
              ),
              h(
                'button',
                { type: 'button', className: 'dshtb-btn-sm', onClick: () => setEditingNote(false) },
                '取消',
              ),
              h('span', { className: 'dshtb-hint' }, 'Ctrl+V 可直接追加图片'),
            ),
          )
        : noteText !== ''
          ? h(
              'div',
              { className: 'dshtb-note', title: '点击编辑备注\n\n' + noteText, onClick: startEditNote },
              noteText,
            )
          : null,
      editingWhen
        ? h(
            'div',
            { className: 'dshtb-whenpop' },
            h(
              'div',
              { className: 'dshtb-quick-times' },
              QUICK_SCHEDULES.map((preset) =>
                h(
                  'button',
                  {
                    type: 'button',
                    key: preset.id,
                    className: 'dshtb-qbtn',
                    onClick: () => saveEditWhen(formatLocalDatetime(preset.compute())),
                  },
                  preset.label,
                ),
              ),
            ),
            h(
              'div',
              { className: 'dshtb-opt-line' },
              h('input', {
                type: 'datetime-local',
                className: 'dshtb-field-input',
                autoFocus: true,
                'aria-label': '编辑定时时间',
                value: whenDraft,
                onChange: (e) => setWhenDraft(e.target.value),
                onKeyDown: (e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    saveEditWhen()
                  }
                  if (e.key === 'Escape') setEditingWhen(false)
                },
              }),
              h(
                'button',
                { type: 'button', className: 'dshtb-btn-sm primary', onClick: () => saveEditWhen() },
                '确定',
              ),
              todo.schedule
                ? h(
                    'button',
                    { type: 'button', className: 'dshtb-btn-sm', onClick: () => saveEditWhen('') },
                    '清除',
                  )
                : null,
              h(
                'button',
                { type: 'button', className: 'dshtb-btn-sm', onClick: () => setEditingWhen(false) },
                '取消',
              ),
            ),
          )
        : null,
      images.length > 0
        ? h(
            'div',
            { className: 'dshtb-imgs' },
            images.map((image, at) =>
              h(
                'span',
                { className: 'dshtb-imgwrap', key: image.attachmentId || 'i' + at },
                h('img', {
                  className: 'dshtb-img',
                  src: imageUrl(image.attachmentId),
                  alt: image.name || '附图',
                  title: (image.name || '附图') + ' · ' + image.width + '×' + image.height + '（点击放大）',
                  onClick: () => onViewImage(image),
                }),
                h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshtb-imgx',
                    'aria-label': '移除图片',
                    title: '移除这张图片',
                    onClick: () => onPatch(todo.id, { removeAttachmentId: image.attachmentId }),
                  },
                  Icons.close(9),
                ),
              ),
            ),
          )
        : null,
      h('div', { className: 'dshtb-meta' }, meta),
    ),
    h(
      'div',
      { className: 'dshtb-acts', ref: menuRef },
      !finished && runnable
        ? h(
            'button',
            {
              type: 'button',
              className: 'dshtb-ic',
              'aria-label': '立即派发执行',
              title: '立即派发到当前会话',
              disabled: busy,
              onClick: () => onRun(todo.id),
            },
            Icons.play(12),
          )
        : null,
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-ic',
          'aria-label': '更多操作',
          'aria-expanded': menuOpen ? 'true' : 'false',
          title: '更多操作',
          onClick: () => onToggleMenu(todo.id),
        },
        Icons.more(14),
      ),
      menuOpen
        ? h(
            'div',
            { className: 'dshtb-menu', role: 'menu' },
            h('button', { type: 'button', role: 'menuitem', onClick: startEditTitle }, Icons.edit(12), '编辑标题'),
            h(
              'button',
              { type: 'button', role: 'menuitem', onClick: startEditNote },
              Icons.note(12),
              noteText === '' ? '添加备注 / 补图' : '编辑备注 / 补图',
            ),
            h(
              'button',
              { type: 'button', role: 'menuitem', onClick: startEditWhen },
              Icons.clock(12),
              todo.schedule ? '修改定时' : '设置定时',
            ),
            !finished ? h('div', { className: 'dshtb-menu-sep' }) : null,
            !finished && !isFirst
              ? h(
                  'button',
                  {
                    type: 'button',
                    role: 'menuitem',
                    onClick: () => {
                      onCloseMenu()
                      onMoveStep(todo.id, -1)
                    },
                  },
                  Icons.arrowUp(12),
                  '上移一位',
                )
              : null,
            !finished && !isLast
              ? h(
                  'button',
                  {
                    type: 'button',
                    role: 'menuitem',
                    onClick: () => {
                      onCloseMenu()
                      onMoveStep(todo.id, 1)
                    },
                  },
                  Icons.arrowDown(12),
                  '下移一位',
                )
              : null,
            !finished && hasParent
              ? h(
                  'button',
                  {
                    type: 'button',
                    role: 'menuitem',
                    onClick: () => {
                      onCloseMenu()
                      onPatch(todo.id, {
                        runIn: { kind: 'session', id: currentId || todo.sourceSessionId || '' },
                      })
                    },
                  },
                  Icons.outdent(12),
                  '取消嵌套（移回顶层）',
                )
              : null,
            !finished && currentId && todo.ownerSessionId !== currentId
              ? h(
                  'button',
                  {
                    type: 'button',
                    role: 'menuitem',
                    onClick: () => {
                      onCloseMenu()
                      onPatch(todo.id, { runIn: { kind: 'session', id: currentId } })
                    },
                  },
                  Icons.jump(12),
                  '移入当前会话',
                )
              : null,
            !finished && (state === 'dispatched' || state === 'lost')
              ? h(
                  'button',
                  {
                    type: 'button',
                    role: 'menuitem',
                    onClick: () => {
                      onCloseMenu()
                      onPatch(todo.id, { redispatch: true })
                    },
                  },
                  Icons.play(12),
                  '重置状态以便重跑',
                )
              : null,
            h('div', { className: 'dshtb-menu-sep' }),
            h(
              'button',
              {
                type: 'button',
                role: 'menuitem',
                className: 'danger',
                onClick: () => {
                  onCloseMenu()
                  onRemove(todo)
                },
              },
              Icons.trash(12),
              '删除待办',
            ),
          )
        : null,
    ),
  )
}
