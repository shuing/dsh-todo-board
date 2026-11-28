// Compact quick-add composer: single row by default, expandable options tray for
// mode / quick-schedule / directory / initial note, plus Ctrl+V screenshot paste.

function Composer(props) {
  const { cwd, busy, onCreate, onError } = props
  const [draft, setDraft] = React.useState('')
  const [mode, setMode] = React.useState('remind')
  const [when, setWhen] = React.useState('')
  const [dirInput, setDirInput] = React.useState('')
  const [noteInput, setNoteInput] = React.useState('')
  const [pending, setPending] = React.useState([])
  const [optsOpen, setOptsOpen] = React.useState(false)
  const [pasting, setPasting] = React.useState(false)
  const inputRef = React.useRef(null)

  React.useEffect(() => {
    const el = inputRef.current
    if (el === null) return
    el.style.height = 'auto'
    el.style.height = Math.min(Math.max(el.scrollHeight, 36), 132) + 'px'
  }, [draft])

  const hasCustomOpts =
    mode !== 'remind' || when !== '' || dirInput.trim() !== '' || noteInput.trim() !== ''

  function submit() {
    const title = draft.trim()
    if (title === '' || busy || pasting) return
    const payload = {
      title,
      mode,
      dir: dirInput.trim() !== '' ? dirInput.trim() : cwd,
      schedule: when,
      note: noteInput,
      images: pending,
    }
    setDraft('')
    setWhen('')
    setNoteInput('')
    setPending([])
    onCreate(payload)
  }

  function handlePaste(event) {
    const files = clipboardImages(event.clipboardData)
    if (files.length === 0) return
    event.preventDefault()
    if (pending.length >= MAX_IMAGES) {
      onError('一条待办最多带 ' + MAX_IMAGES + ' 张图片，先移除一张再粘贴')
      return
    }
    const room = MAX_IMAGES - pending.length
    const wanted = files.slice(0, room)
    setPasting(true)
    Promise.all(wanted.map(readImageFile)).then(
      (encoded) => {
        setPending((current) => current.concat(encoded).slice(0, MAX_IMAGES))
        onError(
          files.length > room
            ? '只粘贴了前 ' + room + ' 张（上限 ' + MAX_IMAGES + ' 张），其余已忽略'
            : '',
        )
        setPasting(false)
      },
      (failure) => {
        onError(describe(failure))
        setPasting(false)
      },
    )
  }

  return h(
    'div',
    { className: 'dshtb-composer' },
    h(
      'div',
      { className: 'dshtb-add-row' },
      h('textarea', {
        ref: inputRef,
        className: 'dshtb-add-input',
        rows: 1,
        'aria-label': '新增待办',
        placeholder: '新增待办…（Enter 添加，Ctrl+V 贴图）',
        value: draft,
        onChange: (e) => setDraft(e.target.value),
        onPaste: handlePaste,
        onKeyDown: (e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            submit()
          }
        },
      }),
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-opt-toggle' + (optsOpen ? ' on' : ''),
          'aria-expanded': optsOpen ? 'true' : 'false',
          'aria-label': optsOpen ? '收起更多选项' : '展开执行模式、定时、目录与备注选项',
          title: '设置执行模式 / 定时 / 目录 / 备注',
          onClick: () => setOptsOpen((v) => !v),
        },
        Icons.sliders(14),
        hasCustomOpts && !optsOpen ? h('span', { className: 'dshtb-opt-badge' }) : null,
      ),
      h(
        'button',
        {
          type: 'button',
          className: 'dshtb-add-submit',
          'aria-label': '添加待办',
          title: '添加（Enter）',
          disabled: busy || pasting || draft.trim() === '',
          onClick: submit,
        },
        Icons.plus(15),
      ),
    ),
    !optsOpen && hasCustomOpts
      ? h(
          'div',
          { className: 'dshtb-composer-summary' },
          mode !== 'remind' ? h('span', { className: 'dshtb-pill-tag' }, MODE_SHORT[mode]) : null,
          when !== ''
            ? h('span', { className: 'dshtb-pill-tag' }, Icons.clock(11), when.slice(5).replace('T', ' '))
            : null,
          dirInput.trim() !== ''
            ? h('span', { className: 'dshtb-pill-tag' }, '目录 ' + dirInput.trim().split(/[\\/]/).filter(Boolean).pop())
            : null,
          noteInput.trim() !== '' ? h('span', { className: 'dshtb-pill-tag' }, Icons.note(11), '已填备注') : null,
        )
      : null,
    pending.length > 0
      ? h(
          'div',
          { className: 'dshtb-attach' },
          h('div', { className: 'dshtb-hint' }, '已附 ' + pending.length + ' / ' + MAX_IMAGES + ' 张 · 点缩略图移除'),
          h(
            'div',
            { className: 'dshtb-thumbs' },
            pending.map((image, at) =>
              h(
                'button',
                {
                  type: 'button',
                  key: 'p' + at,
                  className: 'dshtb-thumb',
                  title: (image.name || '图片') + '（点击移除）',
                  onClick: () => setPending((current) => current.filter((_, i) => i !== at)),
                },
                h('img', { src: 'data:' + image.mediaType + ';base64,' + image.data, alt: image.name || '' }),
                h('span', { className: 'x' }, '×'),
              ),
            ),
          ),
        )
      : null,
    optsOpen
      ? h(
          'div',
          { className: 'dshtb-composer-opts' },
          h(
            'div',
            { className: 'dshtb-opt-line' },
            h('span', { className: 'dshtb-opt-lbl' }, '模式'),
            h(
              'div',
              { className: 'dshtb-modes', role: 'group', 'aria-label': '执行模式' },
              MODES.map((id) =>
                h(
                  'button',
                  {
                    type: 'button',
                    key: id,
                    className: mode === id ? 'on' : '',
                    title: MODE_LABEL[id] + '：' + MODE_HINT[id],
                    'aria-pressed': mode === id ? 'true' : 'false',
                    onClick: () => setMode(id),
                  },
                  MODE_SHORT[id],
                ),
              ),
            ),
          ),
          h('div', { className: 'dshtb-hint' }, MODE_HINT[mode]),
          h(
            'div',
            { className: 'dshtb-opt-line' },
            h('span', { className: 'dshtb-opt-lbl' }, '定时'),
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
                    onClick: () => setWhen(formatLocalDatetime(preset.compute())),
                  },
                  preset.label,
                ),
              ),
            ),
          ),
          h(
            'div',
            { className: 'dshtb-opt-line' },
            h('span', { className: 'dshtb-opt-lbl' }, ''),
            h('input', {
              type: 'datetime-local',
              className: 'dshtb-field-input',
              'aria-label': '自定义定时执行时间',
              title: '到点后才执行（留空 = 不定时）',
              value: when,
              onChange: (e) => setWhen(e.target.value),
            }),
            when !== ''
              ? h(
                  'button',
                  {
                    type: 'button',
                    className: 'dshtb-ic',
                    title: '取消定时',
                    'aria-label': '取消定时',
                    onClick: () => setWhen(''),
                  },
                  Icons.close(11),
                )
              : null,
          ),
          h(
            'div',
            { className: 'dshtb-opt-line' },
            h('span', { className: 'dshtb-opt-lbl' }, '目录'),
            h('input', {
              type: 'text',
              className: 'dshtb-field-input',
              'aria-label': '归属目录',
              placeholder: cwd === '' ? '留空 = 当前会话的工作目录' : '留空 = ' + cwd,
              title: '决定这条待办归属的工作目录（新建会话时也作为 cwd）',
              value: dirInput,
              onChange: (e) => setDirInput(e.target.value),
            }),
          ),
          h('textarea', {
            className: 'dshtb-note-input',
            rows: 2,
            'aria-label': '待办备注',
            placeholder: '备注（可选）：写给模型的验收标准或前置上下文…',
            value: noteInput,
            onChange: (e) => setNoteInput(e.target.value),
          }),
        )
      : null,
  )
}
