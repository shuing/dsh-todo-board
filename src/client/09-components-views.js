// Settings view and Developer Log view rendered in-place inside the panel.

function SettingsView(props) {
  const {
    savedSettings,
    skin,
    density,
    dockMode,
    sidebarAvailable,
    busy,
    onChangeSkin,
    onChangeDensity,
    onChangeDockMode,
    onSaveHostSettings,
  } = props

  const [draft, setDraft] = React.useState(() => ({
    autoContinue: savedSettings.autoContinue !== false,
    handoffSummary: savedSettings.handoffSummary !== false,
    nudge: savedSettings.nudge !== false,
    minChars: String(savedSettings.minChars),
    minEntries: String(savedSettings.minEntries),
    maxTurnSessions: String(savedSettings.maxTurnSessions),
  }))
  const [formErr, setFormErr] = React.useState('')

  function parsePositiveInt(val) {
    const t = String(val === undefined || val === null ? '' : val).trim()
    if (!/^\d+$/.test(t)) return undefined
    const n = Number(t)
    return Number.isSafeInteger(n) ? n : undefined
  }

  function handleSave() {
    const minChars = parsePositiveInt(draft.minChars)
    const minEntries = parsePositiveInt(draft.minEntries)
    const maxTurnSessions = parsePositiveInt(draft.maxTurnSessions)
    if (minChars === undefined) return setFormErr('字数下限必须是整数')
    if (minEntries === undefined) return setFormErr('条目数下限必须是整数')
    if (maxTurnSessions === undefined) return setFormErr('单次回合最多新开会话必须是整数')
    setFormErr('')
    onSaveHostSettings({
      autoContinue: draft.autoContinue === true,
      handoffSummary: draft.handoffSummary === true,
      nudge: draft.nudge === true,
      minChars,
      minEntries,
      maxTurnSessions,
    })
  }

  function handleReset() {
    setDraft({
      autoContinue: true,
      handoffSummary: true,
      nudge: true,
      minChars: '200',
      minEntries: '2',
      maxTurnSessions: '10',
    })
    setFormErr('')
  }

  return h(
    'div',
    { className: 'dshtb-settingsview' },
    h(
      'div',
      { className: 'dshtb-setgroup' },
      h('div', { className: 'dshtb-setgroup-title' }, '外观与停靠（按当前浏览器独立记忆）'),
      h(
        'div',
        { className: 'dshtb-setrow' },
        h('span', null, '界面风格'),
        h(
          'div',
          { className: 'dshtb-modes' },
          SKINS.map((s) =>
            h(
              'button',
              {
                type: 'button',
                key: s.id,
                className: skin === s.id ? 'on' : '',
                title: s.hint,
                onClick: () => onChangeSkin(s.id),
              },
              s.name,
            ),
          ),
        ),
      ),
      h(
        'div',
        { className: 'dshtb-setrow' },
        h('span', null, '列表密度'),
        h(
          'div',
          { className: 'dshtb-modes' },
          DENSITIES.map((d) =>
            h(
              'button',
              {
                type: 'button',
                key: d.id,
                className: density === d.id ? 'on' : '',
                onClick: () => onChangeDensity(d.id),
              },
              d.name,
            ),
          ),
        ),
      ),
      sidebarAvailable
        ? h(
            'div',
            { className: 'dshtb-setrow' },
            h('span', null, '默认显示形态'),
            h(
              'div',
              { className: 'dshtb-modes' },
              h(
                'button',
                {
                  type: 'button',
                  className: dockMode === 'float' ? 'on' : '',
                  onClick: () => onChangeDockMode('float'),
                },
                '浮窗',
              ),
              h(
                'button',
                {
                  type: 'button',
                  className: dockMode === 'sidebar' ? 'on' : '',
                  onClick: () => onChangeDockMode('sidebar'),
                },
                '右侧栏',
              ),
            ),
          )
        : null,
    ),
    h(
      'div',
      { className: 'dshtb-setgroup' },
      h('div', { className: 'dshtb-setgroup-title' }, '自动接续与会话交接'),
      h(
        'label',
        { className: 'dshtb-setrow' },
        h('input', {
          type: 'checkbox',
          checked: draft.autoContinue,
          onChange: (e) => setDraft((c) => ({ ...c, autoContinue: e.target.checked })),
        }),
        '启用回合结束自动接续与定时自动派发',
      ),
      h(
        'label',
        { className: 'dshtb-setrow' },
        h('input', {
          type: 'checkbox',
          checked: draft.handoffSummary,
          onChange: (e) => setDraft((c) => ({ ...c, handoffSummary: e.target.checked })),
        }),
        '「自动新会话」时自动附带源会话交接摘要',
      ),
      h(
        'div',
        { className: 'dshtb-setrow' },
        h('span', null, '单次回合最多新开会话'),
        h('input', {
          className: 'dshtb-setnum',
          type: 'number',
          min: 1,
          max: 50,
          step: 1,
          'aria-label': '单次回合最多新开会话数',
          value: draft.maxTurnSessions,
          onChange: (e) => setDraft((c) => ({ ...c, maxTurnSessions: e.target.value })),
        }),
      ),
      h(
        'div',
        { className: 'dshtb-sethint' },
        '交接摘要会追加在独立区块下，不会覆盖你原本写的备注；若暂不想自动跑队列，可随时暂停。',
      ),
    ),
    h(
      'div',
      { className: 'dshtb-setgroup' },
      h('div', { className: 'dshtb-setgroup-title' }, '长任务拆分提醒'),
      h(
        'label',
        { className: 'dshtb-setrow' },
        h('input', {
          type: 'checkbox',
          checked: draft.nudge,
          onChange: (e) => setDraft((c) => ({ ...c, nudge: e.target.checked })),
        }),
        '检测到长任务时主动询问是否拆分到 TODO 板',
      ),
      h(
        'div',
        { className: 'dshtb-setrow' },
        h('span', null, '触发字数 ≥'),
        h('input', {
          className: 'dshtb-setnum',
          type: 'number',
          min: 10,
          max: 10000,
          step: 1,
          disabled: !draft.nudge,
          'aria-label': '触发字数下限',
          value: draft.minChars,
          onChange: (e) => setDraft((c) => ({ ...c, minChars: e.target.value })),
        }),
      ),
      h(
        'div',
        { className: 'dshtb-setrow' },
        h('span', null, '阶段标记数 ≥'),
        h('input', {
          className: 'dshtb-setnum',
          type: 'number',
          min: 1,
          max: 100,
          step: 1,
          disabled: !draft.nudge,
          'aria-label': '阶段标记数下限',
          value: draft.minEntries,
          onChange: (e) => setDraft((c) => ({ ...c, minEntries: e.target.value })),
        }),
      ),
    ),
    formErr !== '' ? h('div', { className: 'dshtb-seterr' }, formErr) : null,
    h(
      'div',
      { className: 'dshtb-setactions' },
      h(
        'button',
        { type: 'button', className: 'dshtb-btn-sm primary', disabled: busy, onClick: handleSave },
        '保存设置',
      ),
      h(
        'button',
        { type: 'button', className: 'dshtb-btn-sm', onClick: handleReset },
        '恢复默认',
      ),
    ),
  )
}

function LogView(props) {
  const {
    logLines,
    logNote,
    logLevels,
    logSource,
    logQuery,
    logCopied,
    onToggleLevel,
    onCycleSource,
    onChangeQuery,
    onCopy,
    onExport,
    onClear,
  } = props

  const activeLevels = LOG_LEVELS.filter((level) => logLevels[level] === true)
  const q = logQuery.trim().toLowerCase()
  const rendered = logLines
    .filter((line) => {
      if (activeLevels.indexOf(String(line.level)) < 0) return false
      const src = logSourceOf(line)
      if (logSource === 'self' && src !== 'self') return false
      if (logSource === 'other' && src !== 'other') return false
      if (q !== '' && !logHaystack(line).includes(q)) return false
      return true
    })
    .slice()
    .reverse()
  const errCount = logLines.filter((l) => l.level === 'error').length

  return h(
    'div',
    { className: 'dshtb-logview' },
    h(
      'div',
      { className: 'dshtb-logbar' },
      LOG_LEVELS.map((level) =>
        h(
          'button',
          {
            type: 'button',
            key: level,
            className: logLevels[level] === true ? 'on' : '',
            onClick: () => onToggleLevel(level),
          },
          level,
        ),
      ),
      h(
        'button',
        { type: 'button', className: 'dshtb-logsrc', onClick: onCycleSource },
        logSource === 'self' ? '本插件' : logSource === 'other' ? '其他插件' : '全部',
      ),
      h('input', {
        type: 'text',
        className: 'dshtb-logfilter',
        placeholder: '过滤关键字…',
        'aria-label': '过滤日志关键字',
        value: logQuery,
        onChange: (e) => onChangeQuery(e.target.value),
      }),
    ),
    h(
      'div',
      { className: 'dshtb-logbar' },
      h('button', { type: 'button', onClick: () => onCopy(rendered) }, '复制'),
      h('button', { type: 'button', onClick: () => onExport(rendered) }, '导出 .txt'),
      h('button', { type: 'button', onClick: onClear }, '清空显示'),
      logCopied !== '' ? h('span', { className: 'dshtb-hint' }, logCopied) : null,
    ),
    h(
      'div',
      { className: 'dshtb-logmeta' },
      '显示 ' + rendered.length + ' / ' + logLines.length + ' 条（错误 ' + errCount + '）',
      logNote === '' ? null : ' · ' + logNote,
    ),
    rendered.length === 0
      ? h(
          'div',
          { className: 'dshtb-logempty' },
          logLines.length === 0
            ? '还没有日志。这里记录本插件的运行事件与失败诊断。'
            : '当前筛选下没有记录，可放宽级别或切换来源。',
        )
      : h(
          'div',
          { className: 'dshtb-loglist' },
          rendered.map((line, at) =>
            h(
              'div',
              { key: String(line.sn) + '-' + at, className: 'dshtb-logrow ' + String(line.level) },
              h('span', { className: 'at' }, logClock(line.ts)),
              h('span', { className: 'lv' }, String(line.level)),
              h(
                'span',
                { className: 'body' },
                line.detail,
                line.source === '' || line.source === 'dsh-todo-board'
                  ? null
                  : h('span', { className: 'src' }, '  ← ' + line.source),
              ),
            ),
          ),
        ),
  )
}
