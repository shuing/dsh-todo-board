// Crisp inline SVG icon primitives (stroke-based, 16x16 viewBox, currentColor).

function svgIcon(size, paths, extraProps) {
  return h(
    'svg',
    Object.assign(
      {
        width: size,
        height: size,
        viewBox: '0 0 16 16',
        fill: 'none',
        stroke: 'currentColor',
        strokeWidth: 1.65,
        strokeLinecap: 'round',
        strokeLinejoin: 'round',
        'aria-hidden': 'true',
      },
      extraProps || null,
    ),
    ...paths,
  )
}

const Icons = {
  logo: (s = 15) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.2, y: 2.2, width: 11.6, height: 11.6, rx: 3 }),
      h('path', { key: 'p', d: 'M5.3 8.1l1.9 1.9 3.6-3.9' }),
    ]),
  check: (s = 12) =>
    svgIcon(s, [h('path', { key: 'p', d: 'M3.2 8.3l3 3.1 6.6-6.8' })], { strokeWidth: 2.1 }),
  verify: (s = 13) =>
    svgIcon(s, [
      h('circle', { key: 'c', cx: 8, cy: 8, r: 6 }),
      h('path', { key: 'p', d: 'M5.4 8.2l1.8 1.8 3.5-3.7' }),
    ]),
  play: (s = 13) =>
    svgIcon(
      s,
      [h('path', { key: 'p', d: 'M5 3.4l7.6 4.6L5 12.6V3.4z', fill: 'currentColor', stroke: 'none' })],
    ),
  pause: (s = 13) =>
    svgIcon(s, [
      h('rect', { key: 'a', x: 4, y: 3.2, width: 2.8, height: 9.6, rx: 0.9, fill: 'currentColor', stroke: 'none' }),
      h('rect', { key: 'b', x: 9.2, y: 3.2, width: 2.8, height: 9.6, rx: 0.9, fill: 'currentColor', stroke: 'none' }),
    ]),
  plus: (s = 15) =>
    svgIcon(s, [h('path', { key: 'p', d: 'M8 3.2v9.6M3.2 8h9.6' })], { strokeWidth: 1.9 }),
  sliders: (s = 14) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M2.5 4.5h11M2.5 11.5h11' }),
      h('circle', { key: 'b', cx: 5.5, cy: 4.5, r: 1.6, fill: 'var(--tb-paper)' }),
      h('circle', { key: 'c', cx: 10.5, cy: 11.5, r: 1.6, fill: 'var(--tb-paper)' }),
    ]),
  settings: (s = 14) =>
    svgIcon(s, [
      h('circle', { key: 'c', cx: 8, cy: 8, r: 2.3 }),
      h('path', {
        key: 'p',
        d: 'M8 2.2v1.3M8 12.5v1.3M2.2 8h1.3M12.5 8h1.3M3.9 3.9l.9.9M11.2 11.2l.9.9M12.1 3.9l-.9.9M4.8 11.2l-.9.9',
      }),
    ]),
  log: (s = 14) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.2, y: 2.6, width: 11.6, height: 10.8, rx: 2.2 }),
      h('path', { key: 'p', d: 'M5 6.3l2 1.7-2 1.7M8.4 9.7h2.6' }),
    ]),
  theme: (s = 14) =>
    svgIcon(s, [
      h('circle', { key: 'c', cx: 8, cy: 8, r: 5.5 }),
      h('path', { key: 'p', d: 'M8 2.5a5.5 5.5 0 0 1 0 11V2.5z', fill: 'currentColor', stroke: 'none' }),
    ]),
  dockRight: (s = 14) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.2, y: 2.8, width: 11.6, height: 10.4, rx: 2 }),
      h('path', { key: 'l', d: 'M9.6 2.8v10.4' }),
      h('rect', { key: 'f', x: 10.4, y: 4.1, width: 2.2, height: 7.8, rx: 0.7, fill: 'currentColor', stroke: 'none' }),
    ]),
  floatWin: (s = 14) =>
    svgIcon(s, [
      h('rect', { key: 'a', x: 2.2, y: 4.6, width: 8.8, height: 8.6, rx: 1.8 }),
      h('path', { key: 'b', d: 'M5.4 4.6V3.6a1.4 1.4 0 0 1 1.4-1.4h5.6a1.4 1.4 0 0 1 1.4 1.4v5.6a1.4 1.4 0 0 1-1.4 1.4H11' }),
    ]),
  collapseBar: (s = 14) =>
    svgIcon(s, [h('path', { key: 'p', d: 'M3.5 8h9' })], { strokeWidth: 1.9 }),
  edgeRail: (s = 14) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.4, y: 2.8, width: 11.2, height: 10.4, rx: 2 }),
      h('rect', { key: 'f', x: 3.4, y: 5.2, width: 2.4, height: 5.6, rx: 0.8, fill: 'currentColor', stroke: 'none' }),
      h('path', { key: 'l', d: 'M8.6 6.2h3.6M8.6 8h3.6M8.6 9.8h3.6' }),
    ]),
  miniDot: (s = 14) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M4 4l3.5 3.5M7.5 4.5v3h-3' }),
      h('circle', { key: 'b', cx: 11.2, cy: 11.2, r: 2.2, fill: 'currentColor', stroke: 'none' }),
    ]),
  back: (s = 14) =>
    svgIcon(s, [h('path', { key: 'p', d: 'M9.8 3.6L5.4 8l4.4 4.4' })], { strokeWidth: 1.8 }),
  close: (s = 12) =>
    svgIcon(s, [h('path', { key: 'p', d: 'M4 4l8 8M12 4l-8 8' })], { strokeWidth: 1.8 }),
  search: (s = 13) =>
    svgIcon(s, [
      h('circle', { key: 'c', cx: 7.2, cy: 7.2, r: 4.4 }),
      h('path', { key: 'p', d: 'M10.6 10.6L13.6 13.6' }),
    ]),
  clock: (s = 12) =>
    svgIcon(s, [
      h('circle', { key: 'c', cx: 8, cy: 8, r: 5.6 }),
      h('path', { key: 'p', d: 'M8 4.8V8l2.2 1.4' }),
    ]),
  note: (s = 12) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.8, y: 2.2, width: 10.4, height: 11.6, rx: 1.8 }),
      h('path', { key: 'p', d: 'M5.2 5.6h5.6M5.2 8.2h5.6M5.2 10.8h3.4' }),
    ]),
  more: (s = 14) =>
    svgIcon(s, [
      h('circle', { key: 'a', cx: 3.8, cy: 8, r: 1.15, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'b', cx: 8, cy: 8, r: 1.15, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'c', cx: 12.2, cy: 8, r: 1.15, fill: 'currentColor', stroke: 'none' }),
    ]),
  trash: (s = 13) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M3.2 4.5h9.6M6.2 4.5V3.1c0-.5.4-.9.9-.9h1.8c.5 0 .9.4.9.9v1.4' }),
      h('path', { key: 'b', d: 'M4.5 4.5l.6 8.3c.1.6.5 1 1.1 1h3.6c.6 0 1-.4 1.1-1l.6-8.3' }),
    ]),
  jump: (s = 12) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M6.5 3.5h6v6' }),
      h('path', { key: 'b', d: 'M12.3 3.7L5.6 10.4' }),
      h('path', { key: 'c', d: 'M10.5 10.2v2.3a1 1 0 0 1-1 1H3.5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1h2.3' }),
    ]),
  grip: (s = 12) =>
    svgIcon(s, [
      h('circle', { key: 'a', cx: 5.8, cy: 4, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'b', cx: 10.2, cy: 4, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'c', cx: 5.8, cy: 8, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'd', cx: 10.2, cy: 8, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'e', cx: 5.8, cy: 12, r: 1, fill: 'currentColor', stroke: 'none' }),
      h('circle', { key: 'f', cx: 10.2, cy: 12, r: 1, fill: 'currentColor', stroke: 'none' }),
    ]),
  chevronDown: (s = 12) => svgIcon(s, [h('path', { key: 'p', d: 'M4 6l4 4 4-4' })]),
  chevronRight: (s = 12) => svgIcon(s, [h('path', { key: 'p', d: 'M6 4l4 4-4 4' })]),
  arrowUp: (s = 12) => svgIcon(s, [h('path', { key: 'p', d: 'M8 12.5V3.5M4.4 7L8 3.5 11.6 7' })]),
  arrowDown: (s = 12) => svgIcon(s, [h('path', { key: 'p', d: 'M8 3.5v9M4.4 9L8 12.5 11.6 9' })]),
  outdent: (s = 12) => svgIcon(s, [h('path', { key: 'p', d: 'M12.5 8H4.5M7.5 5L4.5 8l3 3M3 3.5v9' })]),
  undo: (s = 13) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M4.5 6.5H10a3 3 0 1 1 0 6H7.5' }),
      h('path', { key: 'b', d: 'M6.8 4L4.2 6.5 6.8 9' }),
    ]),
  image: (s = 12) =>
    svgIcon(s, [
      h('rect', { key: 'r', x: 2.2, y: 2.8, width: 11.6, height: 10.4, rx: 1.8 }),
      h('circle', { key: 'c', cx: 5.6, cy: 6.1, r: 1.1, fill: 'currentColor', stroke: 'none' }),
      h('path', { key: 'p', d: 'M3.2 11.4l3-3.1 2.2 2.2 1.8-1.8 2.6 2.7' }),
    ]),
  edit: (s = 12) =>
    svgIcon(s, [
      h('path', { key: 'a', d: 'M9.8 3.1l3.1 3.1-7.2 7.2H2.6v-3.1l7.2-7.2z' }),
    ]),
}

/** Guide artwork icon for DSH 0.2.2 Right Sidebar guide page. */
function TodoBoardGuideIcon(props) {
  const size = props && typeof props.size === 'number' ? props.size : 24
  return Icons.logo(size)
}
