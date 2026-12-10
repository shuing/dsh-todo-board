// Layered modern CSS architecture:
// @layer dshtb.base < dshtb.theme < dshtb.components < dshtb.states
//
// Why cascade layers matter (Issue #4 root fix):
// A theme/skin block can ONLY rebind design tokens in `dshtb.theme` and can
// NEVER accidentally clobber interactive states (`.dshtb-cb.ai.on`, focus rings,
// drop indicators) which live in the strictly higher `dshtb.states` layer.

const CSS = `
@layer dshtb.base, dshtb.theme, dshtb.components, dshtb.states;

@layer dshtb.base {
  .dshtb-root {
    /* Default palette: follows DSH 0.2.2 --dsw-alias-* tokens seamlessly in light & dark mode,
       with clean fallbacks when previewed outside DSH. */
    --tb-paper: var(--dsw-alias-bg-overlay, #ffffff);
    --tb-mist: var(--dsw-alias-bg-layer-1, #f4f7fc);
    --tb-haze: var(--dsw-alias-bg-layer-2, #e9f0fc);
    --tb-line: var(--dsw-alias-border-l1, #e3e9f3);
    --tb-edge: var(--dsw-alias-border-l2, #cdd9ea);
    --tb-ink: var(--dsw-alias-label-primary, #122240);
    --tb-dim: var(--dsw-alias-label-secondary, #5a6f92);
    --tb-faint: color-mix(in oklab, var(--tb-dim) 74%, transparent);
    --tb-blue: var(--dsw-alias-brand-primary, #2f6bff);
    --tb-blue-deep: color-mix(in oklab, var(--tb-blue) 88%, var(--tb-ink));
    --tb-blue-wash: color-mix(in oklab, var(--tb-blue) 15%, transparent);
    --tb-green: var(--dsw-alias-state-success-primary, #129a58);
    --tb-green-wash: color-mix(in oklab, var(--tb-green) 16%, transparent);
    --tb-amber: var(--dsw-alias-state-warn-primary, #c4760b);
    --tb-amber-wash: color-mix(in oklab, var(--tb-amber) 17%, transparent);
    --tb-red: var(--dsw-alias-state-error-primary, #d92d2d);
    --tb-red-wash: color-mix(in oklab, var(--tb-red) 16%, transparent);
    --tb-ring: color-mix(in oklab, var(--tb-blue) 32%, transparent);
    --tb-shadow: 0 18px 46px -18px rgba(0, 0, 0, .34), 0 2px 8px -2px rgba(0, 0, 0, .14);
    --tb-lift: 0 1px 2px rgba(0, 0, 0, .12);
    --tb-font: var(--dsw-font-family, var(--dsh-font-family-text, system-ui, -apple-system, "Segoe UI", sans-serif));
    --tb-radius: 14px;
    --tb-pad-x: 12px;
    --tb-row-py: 8px;
    --tb-fs: 13px;
    --tb-fs-sm: 11.5px;
    /* Foreground for text/icons sitting on a saturated fill (blue / green /
       amber). Light mode is white on #2f6bff; dark mode flips to near-black
       because the accent itself becomes a bright blue. */
    --tb-on-accent: #ffffff;

    position: fixed;
    top: 56px;
    right: 16px;
    z-index: 2147482000;
    pointer-events: auto;
    display: flex;
    flex-direction: column;
    width: 392px;
    max-width: calc(100vw - 24px);
    max-height: min(82vh, 720px);
    font-family: var(--tb-font);
    font-size: var(--tb-fs);
    line-height: 1.48;
    color: var(--tb-ink);
    color-scheme: light dark;
  }

  .dshtb-root[data-dshtb-docked="true"] {
    position: relative;
    top: auto;
    right: auto;
    left: auto;
    z-index: auto;
    width: 100%;
    height: 100%;
    max-width: none;
    max-height: none;
    --tb-paper: var(--dsw-alias-bg-base, var(--dsw-alias-bg-overlay, #ffffff));
    --tb-shadow: none;
  }

  .dshtb-root button,
  .dshtb-root input,
  .dshtb-root textarea {
    box-sizing: border-box;
    font-family: inherit;
  }

  .dshtb-root div,
  .dshtb-root span,
  .dshtb-root header,
  .dshtb-root footer,
  .dshtb-root section,
  .dshtb-root nav {
    box-sizing: border-box;
  }
}

@layer dshtb.theme {
  .dshtb-root[data-dshtb-skin="light"] {
    --tb-paper: #ffffff;
    --tb-mist: #f4f7fc;
    --tb-haze: #eaf1fd;
    --tb-line: #e2e8f3;
    --tb-edge: #c8d6eb;
    --tb-ink: #122240;
    --tb-dim: #5d7296;
    --tb-faint: #8f9fb8;
    --tb-blue: #2f6bff;
    --tb-blue-deep: #1b53d6;
    --tb-blue-wash: #eaf1ff;
    --tb-green: #0f9d58;
    --tb-green-wash: #e7f6ee;
    --tb-amber: #bd740a;
    --tb-amber-wash: #fdf2e0;
    --tb-red: #d92d2d;
    --tb-red-wash: #fdecec;
    --tb-ring: rgba(47, 107, 255, .2);
    --tb-shadow: 0 18px 44px -20px rgba(18, 42, 86, .30), 0 2px 6px -2px rgba(18, 42, 86, .08);
    --tb-lift: 0 1px 2px rgba(18, 42, 86, .08);
    color-scheme: light;
  }

  .dshtb-root[data-dshtb-density="compact"] {
    --tb-pad-x: 10px;
    --tb-row-py: 5px;
    --tb-fs: 12px;
    --tb-fs-sm: 11px;
    --tb-radius: 12px;
  }

  /* --- Dark parity (DSH 0.2.2) ---
     Two DSH dark-mode facts broke this panel:
       1. '--dsw-alias-brand-primary' resolves to neutral-bluish-50 (#f9fafb),
          i.e. WHITE, so every 'background: var(--tb-blue)' became a white fill
          under a hard-coded #ffffff foreground -> 1.04:1, an invisible button.
       2. '--dsw-alias-bg-overlay' resolves to #61666b (mid grey) while
          '--dsw-alias-bg-layer-1' is #232324, so a mid-grey card carried near
          black wells and '--tb-dim' text sat at 3.85:1 on its own surface.
     Fix: bind the accent to '--dsw-alias-link' (a real blue in both themes),
     give saturated fills '--tb-on-accent', build '--tb-blue-wash' by mixing
     into the surface instead of 'transparent', and rebuild the surface ramp
     as well(mist) < card(paper) < raised(haze). */
  :is(body, html)[data-ds-dark-theme] .dshtb-root:not([data-dshtb-skin="light"]) {
    --tb-paper: var(--dsw-alias-bg-layer-1, #232324);
    --tb-mist: var(--dsw-alias-bg-base, #151517);
    --tb-haze: var(--dsw-alias-bg-layer-2, #2c2c2e);
    --tb-line: var(--dsw-alias-border-l2, #ffffff1f);
    --tb-edge: var(--dsw-alias-border-l3, #ffffff29);
    --tb-ink: var(--dsw-alias-label-primary, #f9fafb);
    --tb-dim: var(--dsw-alias-label-secondary, #cfd3d6);
    --tb-faint: var(--dsw-alias-label-tertiary, #adb2b8);
    --tb-blue: var(--dsw-alias-link, #7aaaff);
    --tb-blue-deep: color-mix(in oklab, var(--tb-blue) 82%, var(--tb-ink));
    --tb-blue-wash: color-mix(in oklab, var(--tb-blue) 20%, var(--tb-paper));
    --tb-on-accent: #0b1014;
    --tb-ring: color-mix(in oklab, var(--tb-blue) 42%, transparent);
    --tb-shadow: 0 18px 46px -18px rgba(0, 0, 0, .62), 0 2px 8px -2px rgba(0, 0, 0, .42);
    --tb-lift: 0 1px 2px rgba(0, 0, 0, .55);
  }

  /* Docked into the right sidebar: hug the shell surface, keep wells one step
     deeper than the panel so inputs still read as inset. */
  :is(body, html)[data-ds-dark-theme] .dshtb-root[data-dshtb-docked="true"]:not([data-dshtb-skin="light"]) {
    --tb-paper: var(--dsw-alias-bg-base, #151517);
    --tb-mist: var(--dsw-static-neutral-bluish-1000, #0f1115);
    --tb-haze: var(--dsw-alias-bg-layer-3, #353638);
  }
}

@layer dshtb.components {
  .dshtb-card {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    border-radius: var(--tb-radius);
    background: var(--tb-paper);
    border: 1px solid var(--tb-line);
    overflow: hidden;
    box-shadow: var(--tb-shadow);
    animation: dshtb-in .15s ease-out;
  }

  .dshtb-root[data-dshtb-docked="true"] .dshtb-card {
    border: 0;
    border-radius: 0;
    box-shadow: none;
    animation: none;
  }

  @keyframes dshtb-in {
    from { opacity: 0; transform: translateY(-4px) scale(.99); }
    to { opacity: 1; transform: none; }
  }

  /* Header */
  .dshtb-head {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 9px var(--tb-pad-x);
    border-bottom: 1px solid var(--tb-line);
    cursor: move;
    -webkit-user-select: none;
    user-select: none;
    flex-shrink: 0;
  }

  .dshtb-root[data-dshtb-docked="true"] .dshtb-head {
    cursor: default;
  }

  .dshtb-brand {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-weight: 700;
    letter-spacing: .01em;
    white-space: nowrap;
  }

  .dshtb-brand-ic {
    color: var(--tb-blue);
    display: inline-flex;
  }

  .dshtb-stats {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font: 600 11px/1 ${MONO};
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .dshtb-stat {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 3px 7px;
    border-radius: 999px;
    background: var(--tb-blue-wash);
    color: var(--tb-blue-deep);
  }

  .dshtb-stat.warn {
    background: var(--tb-amber-wash);
    color: var(--tb-amber);
  }

  .dshtb-sp { flex: 1; min-width: 4px; }

  .dshtb-head-acts {
    display: inline-flex;
    align-items: center;
    gap: 2px;
  }

  .dshtb-toolbtn {
    position: relative;
    width: 26px;
    height: 26px;
    padding: 0;
    border: 1px solid transparent;
    border-radius: 7px;
    background: transparent;
    color: var(--tb-dim);
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    transition: background .12s ease-out, color .12s ease-out, scale .1s ease-out;
  }

  .dshtb-dot {
    position: absolute;
    top: 3px;
    right: 3px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--tb-red);
    box-shadow: 0 0 0 1.5px var(--tb-paper);
  }

  /* Scope segmented bar */
  .dshtb-seg {
    display: flex;
    gap: 2px;
    margin: 8px var(--tb-pad-x) 4px;
    padding: 3px;
    border-radius: 10px;
    background: var(--tb-mist);
    flex-shrink: 0;
  }

  .dshtb-seg button {
    flex: 1;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 4px;
    padding: 5px 4px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--tb-dim);
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
    transition: background .12s, color .12s, box-shadow .12s;
  }

  .dshtb-seg em {
    font-style: normal;
    font: 600 10.5px/1 ${MONO};
    font-variant-numeric: tabular-nums;
    color: var(--tb-faint);
  }

  /* Compact quick-add composer (~52px collapsed) */
  .dshtb-composer {
    padding: 6px var(--tb-pad-x) 8px;
    border-bottom: 1px solid var(--tb-line);
    display: flex;
    flex-direction: column;
    gap: 7px;
    flex-shrink: 0;
  }

  .dshtb-add-row {
    display: flex;
    align-items: flex-end;
    gap: 6px;
  }

  .dshtb-add-input {
    flex: 1;
    min-width: 0;
    min-height: 36px;
    max-height: 132px;
    resize: none;
    padding: 8px 10px;
    border-radius: 9px;
    border: 1px solid var(--tb-line);
    background: var(--tb-mist);
    color: var(--tb-ink);
    font-size: var(--tb-fs);
    line-height: 1.4;
    transition: border-color .12s, background .12s, box-shadow .12s;
  }

  .dshtb-add-input::placeholder { color: var(--tb-faint); }

  .dshtb-opt-toggle {
    flex: 0 0 auto;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 1px solid var(--tb-line);
    border-radius: 9px;
    background: var(--tb-mist);
    color: var(--tb-dim);
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    position: relative;
    transition: background .12s, color .12s, border-color .12s;
  }

  .dshtb-opt-badge {
    position: absolute;
    top: 4px;
    right: 4px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background: var(--tb-blue);
  }

  .dshtb-add-submit {
    flex: 0 0 auto;
    width: 34px;
    height: 34px;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    transition: background .12s, scale .1s;
  }

  .dshtb-composer-summary {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 5px;
    font-size: 11px;
    color: var(--tb-dim);
  }

  .dshtb-pill-tag {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 2px 7px;
    border-radius: 6px;
    background: var(--tb-blue-wash);
    color: var(--tb-blue-deep);
    font-size: 11px;
  }

  .dshtb-composer-opts {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 8px;
    border-radius: 10px;
    background: var(--tb-mist);
    border: 1px solid var(--tb-line);
  }

  .dshtb-opt-line {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .dshtb-opt-lbl {
    font: 600 11px/1 ${MONO};
    color: var(--tb-dim);
    flex: 0 0 auto;
    min-width: 34px;
  }

  .dshtb-modes {
    display: inline-flex;
    gap: 2px;
    padding: 2px;
    border-radius: 8px;
    background: var(--tb-paper);
    border: 1px solid var(--tb-line);
  }

  .dshtb-modes button {
    padding: 4px 10px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--tb-dim);
    font-size: 11.5px;
    cursor: pointer;
    white-space: nowrap;
    transition: background .12s, color .12s;
  }

  .dshtb-hint {
    font-size: 11px;
    color: var(--tb-faint);
    line-height: 1.4;
  }

  .dshtb-quick-times {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    flex: 1;
    min-width: 0;
  }

  .dshtb-qbtn {
    padding: 3px 7px;
    border-radius: 6px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-dim);
    font-size: 11px;
    cursor: pointer;
    white-space: nowrap;
    transition: border-color .12s, color .12s, background .12s;
  }

  .dshtb-field-input {
    flex: 1;
    min-width: 120px;
    max-width: 100%;
    padding: 5px 8px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-ink);
    font-size: 11.5px;
  }

  .dshtb-field-input::placeholder { color: var(--tb-faint); }

  .dshtb-note-input {
    width: 100%;
    min-height: 44px;
    max-height: 120px;
    resize: vertical;
    padding: 6px 8px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-ink);
    font-size: 11.5px;
    line-height: 1.45;
  }

  .dshtb-note-input::placeholder { color: var(--tb-faint); }

  /* Toolbar: search, status filters, queue controls */
  .dshtb-bar {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 6px var(--tb-pad-x);
    border-bottom: 1px solid var(--tb-line);
    flex-shrink: 0;
  }

  .dshtb-bar-row {
    display: flex;
    align-items: center;
    gap: 5px;
    flex-wrap: wrap;
  }

  .dshtb-search {
    flex: 1;
    min-width: 110px;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 8px;
    border: 1px solid var(--tb-line);
    background: var(--tb-mist);
    color: var(--tb-dim);
  }

  .dshtb-search input {
    flex: 1;
    min-width: 0;
    border: 0;
    background: transparent;
    color: var(--tb-ink);
    font-size: 11.5px;
    outline: none;
  }

  .dshtb-search input::placeholder { color: var(--tb-faint); }

  .dshtb-fchip {
    padding: 3px 7px;
    border-radius: 7px;
    border: 1px solid transparent;
    background: var(--tb-mist);
    color: var(--tb-dim);
    font-size: 11px;
    cursor: pointer;
    white-space: nowrap;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: background .12s, color .12s, border-color .12s;
  }

  .dshtb-qctrl {
    display: flex;
    align-items: center;
    gap: 6px;
    flex-wrap: wrap;
  }

  .dshtb-qbtn-act {
    padding: 3px 8px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-ink);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    white-space: nowrap;
    transition: background .12s, border-color .12s, color .12s;
  }

  .dshtb-qbtn-act.primary {
    background: var(--tb-blue);
    border-color: var(--tb-blue);
    color: var(--tb-on-accent);
  }

  .dshtb-qbtn-act.paused {
    background: var(--tb-amber-wash);
    border-color: transparent;
    color: var(--tb-amber);
  }

  .dshtb-qbtn-act.ok {
    background: var(--tb-green-wash);
    border-color: transparent;
    color: var(--tb-green);
  }

  /* Scrollable main body */
  .dshtb-scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    overflow-x: hidden;
    scrollbar-width: thin;
    padding-bottom: 10px;
  }

  .dshtb-scroll::-webkit-scrollbar { width: 8px; }
  .dshtb-scroll::-webkit-scrollbar-thumb {
    background: var(--tb-edge);
    border-radius: 4px;
    border: 2px solid transparent;
    background-clip: content-box;
  }

  /* Foldable section header */
  .dshtb-sect {
    display: flex;
    align-items: center;
    gap: 5px;
    width: 100%;
    padding: 9px var(--tb-pad-x) 4px;
    border: 0;
    background: transparent;
    cursor: pointer;
    text-align: left;
    font-size: 11px;
    font-weight: 600;
    letter-spacing: .02em;
    color: var(--tb-dim);
  }

  .dshtb-sect::after {
    content: '';
    flex: 1;
    height: 1px;
    background: var(--tb-line);
  }

  /* Execution box header */
  .dshtb-group {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 7px var(--tb-pad-x) 3px;
    font: 600 11px/1.2 ${MONO};
    color: var(--tb-dim);
    transition: background .12s;
  }

  .dshtb-group-name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    min-width: 0;
  }

  .dshtb-group-line {
    flex: 1;
    height: 1px;
    background: var(--tb-line);
    min-width: 12px;
  }

  .dshtb-group-jump {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 6px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--tb-blue);
    font: 600 10.5px/1.2 var(--tb-font);
    cursor: pointer;
    white-space: nowrap;
  }

  .dshtb-boxempty {
    padding: 8px var(--tb-pad-x) 10px;
    font-size: 11.5px;
    color: var(--tb-faint);
  }

  /* Todo row */
  .dshtb-item {
    position: relative;
    display: flex;
    align-items: flex-start;
    gap: 7px;
    padding: var(--tb-row-py) var(--tb-pad-x);
    border-top: 2px solid transparent;
    border-bottom: 2px solid transparent;
    transition: background .12s;
  }

  .dshtb-item::before {
    content: '';
    position: absolute;
    left: 0;
    top: 3px;
    bottom: 3px;
    width: 2.5px;
    border-radius: 2px;
    background: transparent;
    transition: background .12s;
  }

  .dshtb-item[data-dshtb-nest="1"] { margin-left: 14px; border-left: 2px solid var(--tb-line); }
  .dshtb-item[data-dshtb-nest="2"] { margin-left: 28px; border-left: 2px solid var(--tb-line); }
  .dshtb-item[data-dshtb-nest="3"] { margin-left: 42px; border-left: 2px solid var(--tb-line); }
  .dshtb-item[data-dshtb-nest="4"] { margin-left: 56px; border-left: 2px solid var(--tb-line); }

  .dshtb-grip {
    flex: 0 0 auto;
    width: 12px;
    padding-top: 3px;
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    color: var(--tb-faint);
    opacity: 0;
    display: inline-grid;
    place-items: center;
    transition: opacity .12s;
  }

  .dshtb-checks {
    display: flex;
    flex-direction: column;
    gap: 5px;
    padding-top: 1px;
    flex: 0 0 auto;
  }

  .dshtb-cb {
    width: 17px;
    height: 17px;
    padding: 0;
    border: 1.5px solid var(--tb-edge);
    background: var(--tb-paper);
    cursor: pointer;
    display: grid;
    place-items: center;
    color: transparent;
    transition: background .14s, border-color .14s, color .14s, scale .12s;
  }

  .dshtb-cb.ai { border-radius: 5px; }
  .dshtb-cb.me { border-radius: 50%; }

  .dshtb-body {
    flex: 1;
    min-width: 0;
  }

  .dshtb-title-line {
    display: flex;
    align-items: flex-start;
    gap: 6px;
  }

  .dshtb-t {
    flex: 1;
    min-width: 0;
    font-size: var(--tb-fs);
    line-height: 1.42;
    word-break: break-word;
    white-space: pre-wrap;
  }

  .dshtb-verify-cta {
    flex: 0 0 auto;
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 2px 8px;
    border-radius: 999px;
    border: 1px solid var(--tb-green);
    background: var(--tb-green-wash);
    color: var(--tb-green);
    font-size: 11px;
    font-weight: 600;
    cursor: pointer;
    white-space: nowrap;
    transition: background .12s, color .12s;
  }

  .dshtb-note {
    margin-top: 3px;
    font-size: var(--tb-fs-sm);
    line-height: 1.42;
    color: var(--tb-dim);
    white-space: pre-wrap;
    overflow-wrap: anywhere;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    overflow: hidden;
    cursor: pointer;
  }

  .dshtb-root[data-dshtb-density="compact"] .dshtb-note {
    -webkit-line-clamp: 1;
  }

  .dshtb-meta {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    margin-top: 4px;
    font-size: 11px;
  }

  .dshtb-chip {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    padding: 1.5px 6px;
    border-radius: 6px;
    background: var(--tb-mist);
    border: 1px solid transparent;
    color: var(--tb-dim);
    font-size: 11px;
    line-height: 1.35;
    white-space: nowrap;
    max-width: 100%;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  button.dshtb-chip { cursor: pointer; }

  .dshtb-chip.sent { background: var(--tb-green-wash); color: var(--tb-green); }
  .dshtb-chip.idle { opacity: .82; }
  .dshtb-chip.wait { background: var(--tb-amber-wash); color: var(--tb-amber); font-weight: 600; }
  .dshtb-chip.ok { background: var(--tb-green-wash); color: var(--tb-green); }
  .dshtb-chip.due { background: var(--tb-amber-wash); color: var(--tb-amber); font-weight: 600; }
  .dshtb-chip.run { background: var(--tb-blue-wash); color: var(--tb-blue-deep); font-weight: 600; }
  .dshtb-chip.bad { background: var(--tb-red-wash); color: var(--tb-red); font-weight: 600; cursor: help; }
  .dshtb-chip.dir { font-family: ${MONO}; font-size: 10.5px; max-width: 150px; }
  .dshtb-chip.sess { color: var(--tb-blue); background: var(--tb-blue-wash); }

  .dshtb-pulse {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: currentColor;
    animation: dshtb-pulse 1.4s ease-in-out infinite;
  }

  @keyframes dshtb-pulse {
    0%, 100% { opacity: 1; transform: scale(1); }
    50% { opacity: .35; transform: scale(.75); }
  }

  /* Row hover actions & overflow menu */
  .dshtb-acts {
    position: relative;
    display: flex;
    align-items: center;
    gap: 1px;
    flex: 0 0 auto;
    opacity: 0;
    transition: opacity .12s;
  }

  .dshtb-ic {
    width: 24px;
    height: 24px;
    padding: 0;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--tb-dim);
    cursor: pointer;
    display: inline-grid;
    place-items: center;
    transition: background .12s, color .12s;
  }

  .dshtb-menu {
    position: absolute;
    right: 0;
    top: calc(100% + 4px);
    z-index: 40;
    min-width: 158px;
    padding: 4px;
    border-radius: 10px;
    background: var(--tb-paper);
    border: 1px solid var(--tb-edge);
    box-shadow: var(--tb-shadow);
    display: flex;
    flex-direction: column;
    gap: 1px;
  }

  .dshtb-menu button {
    display: flex;
    align-items: center;
    gap: 7px;
    width: 100%;
    padding: 6px 8px;
    border: 0;
    border-radius: 7px;
    background: transparent;
    color: var(--tb-ink);
    font-size: 12px;
    text-align: left;
    cursor: pointer;
    white-space: nowrap;
  }

  .dshtb-menu button.danger { color: var(--tb-red); }
  .dshtb-menu-sep { height: 1px; background: var(--tb-line); margin: 3px 4px; }

  /* Inline editors */
  .dshtb-edit,
  .dshtb-notearea {
    display: block;
    width: 100%;
    min-height: 58px;
    max-height: 200px;
    resize: vertical;
    padding: 7px 9px;
    border-radius: 8px;
    border: 1px solid var(--tb-blue);
    background: var(--tb-paper);
    color: var(--tb-ink);
    font-size: var(--tb-fs);
    line-height: 1.45;
    box-shadow: 0 0 0 3px var(--tb-ring);
  }

  .dshtb-edit-actions {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 5px;
    flex-wrap: wrap;
  }

  .dshtb-btn-sm {
    padding: 4px 10px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-dim);
    font-size: 11.5px;
    cursor: pointer;
  }

  .dshtb-btn-sm.primary {
    background: var(--tb-blue);
    border-color: var(--tb-blue);
    color: var(--tb-on-accent);
  }

  .dshtb-whenpop {
    margin-top: 6px;
    padding: 7px;
    border-radius: 9px;
    background: var(--tb-mist);
    border: 1px solid var(--tb-line);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  /* Images */
  .dshtb-attach { display: flex; flex-direction: column; gap: 5px; }
  .dshtb-thumbs, .dshtb-imgs { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 5px; }
  .dshtb-thumb {
    position: relative;
    width: 48px;
    height: 48px;
    padding: 0;
    border: 1px solid var(--tb-line);
    border-radius: 8px;
    background: var(--tb-mist);
    cursor: pointer;
    overflow: hidden;
  }
  .dshtb-thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
  .dshtb-thumb .x {
    position: absolute;
    top: 0;
    right: 0;
    padding: 0 4px;
    background: rgba(14, 24, 44, .72);
    color: #ffffff;
    font: 700 10px/1.4 ${MONO};
    border-bottom-left-radius: 6px;
  }
  .dshtb-imgwrap { position: relative; display: inline-flex; }
  .dshtb-img {
    width: 56px;
    height: 56px;
    object-fit: cover;
    border-radius: 8px;
    border: 1px solid var(--tb-line);
    cursor: zoom-in;
    display: block;
  }
  .dshtb-imgx {
    position: absolute;
    top: -5px;
    right: -5px;
    width: 17px;
    height: 17px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: var(--tb-paper);
    color: var(--tb-dim);
    box-shadow: 0 0 0 1px var(--tb-edge);
    cursor: pointer;
    display: grid;
    place-items: center;
  }

  /* Lightbox */
  .dshtb-light {
    position: fixed;
    inset: 0;
    z-index: 2147483000;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 10px;
    background: rgba(10, 18, 34, .76);
    cursor: zoom-out;
  }
  .dshtb-light img {
    max-width: 88vw;
    max-height: 82vh;
    border-radius: 12px;
    box-shadow: 0 24px 60px rgba(0, 0, 0, .6);
    cursor: default;
  }
  .dshtb-lightcap { font: 600 11.5px/1.4 ${MONO}; color: #ffffff; opacity: .88; }

  /* Empty, error, toast, footer */
  .dshtb-empty { padding: 28px 16px; text-align: center; color: var(--tb-faint); font-size: 12px; }
  .dshtb-doneempty { padding: 6px var(--tb-pad-x) 8px; font-size: 11.5px; color: var(--tb-faint); }

  .dshtb-err {
    padding: 6px var(--tb-pad-x);
    background: var(--tb-red-wash);
    color: var(--tb-red);
    font: 500 11px/1.4 ${MONO};
    word-break: break-word;
    border-top: 1px solid var(--tb-line);
    display: flex;
    align-items: center;
    gap: 6px;
  }

  .dshtb-toast {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin: 6px var(--tb-pad-x);
    padding: 7px 10px;
    border-radius: 9px;
    background: var(--tb-haze);
    color: var(--tb-ink);
    border: 1px solid var(--tb-line);
    font-size: 12px;
    box-shadow: var(--tb-lift);
    flex-shrink: 0;
  }

  .dshtb-toast button {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border: 0;
    border-radius: 6px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    font-size: 11.5px;
    font-weight: 600;
    cursor: pointer;
  }

  .dshtb-foot {
    display: flex;
    align-items: center;
    gap: 7px;
    padding: 7px var(--tb-pad-x);
    border-top: 1px solid var(--tb-line);
    font: 500 11px/1 ${MONO};
    font-variant-numeric: tabular-nums;
    color: var(--tb-dim);
    flex-shrink: 0;
  }

  .dshtb-live-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--tb-faint);
    flex: 0 0 auto;
  }

  .dshtb-live-dot.on { background: var(--tb-green); }

  .dshtb-link {
    padding: 3px 7px;
    border: 0;
    border-radius: 6px;
    background: transparent;
    color: var(--tb-dim);
    font: 600 11px/1 var(--tb-font);
    cursor: pointer;
  }

  .dshtb-resize {
    position: absolute;
    right: 2px;
    bottom: 2px;
    width: 14px;
    height: 14px;
    cursor: nwse-resize;
    opacity: .45;
    background:
      linear-gradient(135deg, transparent 46%, currentColor 46%, currentColor 54%, transparent 54%),
      linear-gradient(135deg, transparent 70%, currentColor 70%, currentColor 78%, transparent 78%);
    color: var(--tb-faint);
  }

  /* Parked 1-line bar */
  .dshtb-pill-wrap {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    max-width: calc(100vw - 24px);
    padding: 4px 6px 4px 10px;
    border-radius: 999px;
    background: var(--tb-paper);
    border: 1px solid var(--tb-edge);
    box-shadow: var(--tb-shadow);
  }

  .dshtb-pill {
    display: inline-flex;
    align-items: center;
    gap: 7px;
    min-width: 0;
    padding: 2px 4px;
    border: 0;
    background: transparent;
    color: var(--tb-ink);
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    text-align: left;
  }

  .dshtb-pill .lbl { font: 700 11px/1 ${MONO}; color: var(--tb-blue); }
  .dshtb-pill .next {
    flex: 1;
    min-width: 0;
    max-width: 210px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--tb-dim);
  }

  .dshtb-badge {
    min-width: 18px;
    height: 18px;
    padding: 0 5px;
    border-radius: 999px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    font: 700 10px/1 ${MONO};
    display: inline-grid;
    place-items: center;
  }
  .dshtb-badge.warn { background: var(--tb-amber); color: var(--tb-on-accent); }

  /* Issue #5: Hidden corner mini-dot (38x38) */
  .dshtb-mini {
    position: relative;
    width: ${MINI_SIZE}px;
    height: ${MINI_SIZE}px;
    padding: 0;
    border-radius: 50%;
    border: 1.5px solid var(--tb-edge);
    background: var(--tb-paper);
    color: var(--tb-blue);
    box-shadow: var(--tb-shadow);
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    display: grid;
    place-items: center;
    transition: transform .14s ease-out, border-color .14s;
  }

  .dshtb-mini-badge {
    position: absolute;
    top: -4px;
    right: -4px;
    min-width: 18px;
    height: 18px;
    padding: 0 4px;
    border-radius: 999px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    font: 700 10px/1 ${MONO};
    display: grid;
    place-items: center;
    box-shadow: 0 0 0 2px var(--tb-paper);
  }

  .dshtb-mini-badge.warn { background: var(--tb-amber); }

  /* Edge rail (4th view mode): vertical strip hugging the left sidebar edge */
  .dshtb-edge {
    position: relative;
    display: inline-flex;
    align-items: center;
    gap: 0;
  }

  /* Hover target: the rail's 20px footprint. It stays pointer-events:none so the
     parked bar underneath keeps receiving clicks; hover tracking is done on the
     wrapper by geometry (see the board's pointermove listener), not by CSS. */
  .dshtb-edge-hot {
    position: relative;
    width: ${EDGE_W}px;
    height: ${EDGE_H}px;
    flex: none;
    pointer-events: none;
  }

  /* The rail itself accepts its own pointer events. */
  .dshtb-edge-rail {
    pointer-events: auto;
  }

  .dshtb-edge-hot::before {
    content: "";
    position: absolute;
    top: -${EDGE_HOT}px;
    bottom: -${EDGE_HOT}px;
    left: 0;
    right: -${EDGE_HOT}px;
    transition: right .16s ease-out;
  }

  /* Expanded: extend the invisible hit area over the whole parked bar. */
  .dshtb-edge.on .dshtb-edge-hot::before {
    right: -340px;
  }

  .dshtb-edge-rail {
    position: relative;
    width: ${EDGE_W}px;
    height: ${EDGE_H}px;
    padding: 0;
    border: 1px solid var(--tb-edge);
    border-radius: 0 8px 8px 0;
    border-left: 0;
    background: var(--tb-paper);
    color: var(--tb-blue);
    box-shadow: var(--tb-shadow);
    cursor: pointer;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    overflow: hidden;
    display: flex;
    align-items: center;
    justify-content: center;
    transition: width .14s ease-out, opacity .1s ease-out, border-color .14s;
  }

  /* Hovered: the strip itself gives way — the parked bar takes over its spot. */
  .dshtb-edge.on .dshtb-edge-rail {
    width: 0;
    opacity: 0;
    border-width: 0;
    box-shadow: none;
    pointer-events: none;
  }

  .dshtb-edge-letters {
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 3px;
  }

  .dshtb-edge-ch {
    font: 700 10px/1 ${MONO};
    color: var(--tb-blue);
  }

  .dshtb-edge-badge {
    position: absolute;
    top: -5px;
    right: -5px;
    min-width: 16px;
    height: 16px;
    padding: 0 3px;
    border-radius: 999px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    font: 700 9px/1 ${MONO};
    display: grid;
    place-items: center;
    box-shadow: 0 0 0 2px var(--tb-paper);
  }

  .dshtb-edge-badge.warn { background: var(--tb-amber); }

  .dshtb-edge-pill {
    position: absolute;
    left: 0;
    top: 50%;
    transform: translateY(-50%);
    display: inline-flex;
    align-items: center;
    gap: 7px;
    height: ${PILL_H - 8}px;
    max-width: 0;
    min-width: 0;
    padding: 0;
    overflow: hidden;
    opacity: 0;
    pointer-events: none;
    border: 1px solid var(--tb-edge);
    border-radius: 0 999px 999px 0;
    background: var(--tb-paper);
    color: var(--tb-ink);
    box-shadow: var(--tb-shadow);
    cursor: grab;
    touch-action: none;
    -webkit-user-select: none;
    user-select: none;
    text-align: left;
    white-space: nowrap;
    transition: max-width .16s ease-out, opacity .12s ease-out, padding .16s ease-out;
  }

  .dshtb-edge.on .dshtb-edge-pill {
    max-width: 320px;
    padding: 0 14px 0 10px;
    opacity: 1;
    pointer-events: auto;
  }

  .dshtb-edge-pill .lbl { font: 700 11px/1 ${MONO}; color: var(--tb-blue); }
  .dshtb-edge-pill .next {
    min-width: 0;
    max-width: 190px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 12px;
    color: var(--tb-dim);
  }

  /* Settings view */
  .dshtb-settingsview {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    padding: 12px var(--tb-pad-x);
    display: flex;
    flex-direction: column;
    gap: 12px;
  }

  .dshtb-setgroup {
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 10px;
    border-radius: 10px;
    background: var(--tb-mist);
    border: 1px solid var(--tb-line);
  }

  .dshtb-setgroup-title {
    font-size: 11px;
    font-weight: 700;
    color: var(--tb-dim);
    letter-spacing: .03em;
  }

  .dshtb-setrow {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    font-size: 12.5px;
    color: var(--tb-ink);
  }

  label.dshtb-setrow { cursor: pointer; justify-content: flex-start; }
  .dshtb-settingsview input[type="checkbox"] {
    width: 15px;
    height: 15px;
    accent-color: var(--tb-blue);
    cursor: pointer;
  }

  .dshtb-setnum {
    width: 80px;
    padding: 4px 8px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-paper);
    color: var(--tb-ink);
    font-size: 12px;
  }

  .dshtb-sethint { font-size: 11px; color: var(--tb-faint); line-height: 1.45; }
  .dshtb-setactions { display: flex; align-items: center; gap: 8px; }
  .dshtb-seterr { font-size: 11.5px; color: var(--tb-red); }

  /* Developer Log view */
  .dshtb-logview { display: flex; flex-direction: column; min-height: 0; flex: 1; }
  .dshtb-logbar {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 5px;
    padding: 7px var(--tb-pad-x);
    border-bottom: 1px solid var(--tb-line);
  }
  .dshtb-logbar button {
    padding: 3px 8px;
    border-radius: 6px;
    border: 1px solid transparent;
    background: var(--tb-mist);
    color: var(--tb-dim);
    font: 600 10.5px/1.4 ${MONO};
    cursor: pointer;
  }
  .dshtb-logfilter {
    flex: 1;
    min-width: 85px;
    padding: 4px 8px;
    border-radius: 7px;
    border: 1px solid var(--tb-line);
    background: var(--tb-mist);
    color: var(--tb-ink);
    font: 400 11px/1.4 ${MONO};
  }
  .dshtb-logmeta {
    padding: 5px var(--tb-pad-x);
    border-bottom: 1px solid var(--tb-line);
    font: 400 10px/1.45 ${MONO};
    color: var(--tb-faint);
    word-break: break-all;
  }
  .dshtb-loglist { flex: 1; min-height: 0; overflow: auto; }
  .dshtb-logrow {
    display: flex;
    gap: 8px;
    padding: 5px var(--tb-pad-x);
    border-bottom: 1px solid var(--tb-line);
    font: 400 10.5px/1.5 ${MONO};
    align-items: flex-start;
  }
  .dshtb-logrow .at { flex: 0 0 auto; opacity: .65; font-variant-numeric: tabular-nums; }
  .dshtb-logrow .lv { flex: 0 0 auto; font-weight: 700; text-transform: uppercase; }
  .dshtb-logrow.error .lv { color: var(--tb-red); }
  .dshtb-logrow.warn .lv { color: var(--tb-amber); }
  .dshtb-logrow.info .lv { color: var(--tb-dim); }
  .dshtb-logrow.debug .lv { opacity: .6; }
  .dshtb-logrow .body { flex: 1; min-width: 0; white-space: pre-wrap; word-break: break-word; }
  .dshtb-logrow .src { opacity: .65; }
  .dshtb-logempty { padding: 22px 14px; text-align: center; color: var(--tb-faint); font: 400 11.5px/1.6 ${MONO}; }
}

@layer dshtb.states {
  /* Hover, press, focus-visible, and active states strictly outrank theme tokens */
  .dshtb-root button:active:not(:disabled) { scale: .97; }
  .dshtb-root :is(button, input, textarea):focus-visible {
    outline: 2px solid var(--tb-blue);
    outline-offset: 2px;
  }

  .dshtb-toolbtn:hover:not(:disabled) { background: var(--tb-haze); color: var(--tb-ink); }
  .dshtb-toolbtn.on { background: var(--tb-blue-wash); color: var(--tb-blue); }

  .dshtb-seg button:hover:not(.on) { color: var(--tb-ink); }
  .dshtb-seg button.on {
    background: var(--tb-paper);
    color: var(--tb-blue-deep);
    font-weight: 600;
    box-shadow: var(--tb-lift);
  }
  .dshtb-seg button.on em { color: var(--tb-blue); }

  .dshtb-add-input:focus,
  .dshtb-field-input:focus,
  .dshtb-note-input:focus,
  .dshtb-setnum:focus,
  .dshtb-logfilter:focus {
    outline: none;
    background: var(--tb-paper);
    border-color: var(--tb-blue);
    box-shadow: 0 0 0 3px var(--tb-ring);
  }

  .dshtb-opt-toggle:hover:not(:disabled),
  .dshtb-opt-toggle.on {
    background: var(--tb-blue-wash);
    border-color: var(--tb-blue);
    color: var(--tb-blue);
  }

  .dshtb-add-submit:hover:not(:disabled) { background: var(--tb-blue-deep); }
  .dshtb-add-submit:disabled { background: var(--tb-mist); color: var(--tb-faint); cursor: default; }

  .dshtb-modes button:hover:not(.on) { color: var(--tb-ink); }
  .dshtb-modes button.on { background: var(--tb-blue-wash); color: var(--tb-blue-deep); font-weight: 600; }

  .dshtb-qbtn:hover:not(:disabled) { border-color: var(--tb-blue); color: var(--tb-blue); }
  .dshtb-fchip:hover:not(.on) { color: var(--tb-ink); background: var(--tb-haze); }
  .dshtb-fchip.on { background: var(--tb-blue-wash); color: var(--tb-blue-deep); font-weight: 600; }

  .dshtb-qbtn-act:hover:not(:disabled) { border-color: var(--tb-blue); color: var(--tb-blue); }
  .dshtb-qbtn-act.primary:hover:not(:disabled) { background: var(--tb-blue-deep); color: var(--tb-on-accent); }
  .dshtb-qbtn-act:disabled { opacity: .45; cursor: not-allowed; }

  .dshtb-sect:hover { color: var(--tb-blue-deep); }
  .dshtb-group-jump:hover { background: var(--tb-blue-wash); }
  .dshtb-group.drop-over { background: var(--tb-blue-wash); border-radius: 7px; color: var(--tb-blue-deep); }

  .dshtb-item:hover { background: var(--tb-haze); }
  .dshtb-item:hover::before { background: var(--tb-blue); }
  .dshtb-item:hover .dshtb-grip,
  .dshtb-item:focus-within .dshtb-grip,
  .dshtb-item.dragging .dshtb-grip { opacity: .85; }
  .dshtb-item:hover .dshtb-acts,
  .dshtb-item:focus-within .dshtb-acts,
  .dshtb-item.menu-open .dshtb-acts { opacity: 1; }

  .dshtb-item.awaiting { background: color-mix(in oklab, var(--tb-amber-wash) 45%, transparent); }
  .dshtb-item.awaiting::before { background: var(--tb-amber); }
  .dshtb-item.done { opacity: .62; }
  .dshtb-item.done .dshtb-t { text-decoration: line-through; }
  .dshtb-item.dragging { opacity: .35; }

  /* Clear drag-and-drop visual indicators */
  .dshtb-item.drop-before { border-top-color: var(--tb-blue); }
  .dshtb-item.drop-after { border-bottom-color: var(--tb-blue); }
  .dshtb-item.drop-inside {
    background: var(--tb-blue-wash);
    outline: 1.5px dashed var(--tb-blue);
    outline-offset: -2px;
    border-radius: 8px;
  }

  .dshtb-drop-tag {
    position: absolute;
    right: 10px;
    top: 2px;
    padding: 1px 6px;
    border-radius: 999px;
    background: var(--tb-blue);
    color: var(--tb-on-accent);
    font-size: 10px;
    font-weight: 600;
    pointer-events: none;
    z-index: 10;
  }

  /* Issue #4 permanent fix: checkbox active state sits in dshtb.states layer! */
  .dshtb-cb:hover:not(:disabled) { border-color: var(--tb-blue); }
  .dshtb-cb.ai.on {
    background: var(--tb-blue);
    border-color: var(--tb-blue);
    color: var(--tb-on-accent);
  }
  .dshtb-cb.me.on {
    background: var(--tb-green);
    border-color: var(--tb-green);
    color: var(--tb-on-accent);
  }
  .dshtb-cb.on { animation: dshtb-pop .16s ease-out; }
  @keyframes dshtb-pop {
    0% { transform: scale(.65); }
    60% { transform: scale(1.15); }
    100% { transform: scale(1); }
  }

  .dshtb-verify-cta:hover { background: var(--tb-green); color: var(--tb-on-accent); }
  button.dshtb-chip:hover:not(:disabled) { background: var(--tb-haze); color: var(--tb-ink); }
  .dshtb-ic:hover:not(:disabled) { background: var(--tb-paper); color: var(--tb-ink); }
  .dshtb-ic:disabled { opacity: .38; cursor: not-allowed; }
  .dshtb-menu button:hover:not(:disabled) { background: var(--tb-haze); }
  .dshtb-menu button.danger:hover:not(:disabled) { background: var(--tb-red-wash); }
  .dshtb-imgx:hover { color: var(--tb-red); }
  .dshtb-link:hover { background: var(--tb-haze); color: var(--tb-blue-deep); }
  .dshtb-resize:hover { opacity: 1; color: var(--tb-blue); }
  .dshtb-mini:hover { transform: scale(1.06); border-color: var(--tb-blue); }
  .dshtb-edge-rail:hover { border-color: var(--tb-blue); }
  .dshtb-edge.on .dshtb-edge-rail { border-color: var(--tb-blue); }
  .dshtb-edge-pill:hover { background: var(--tb-haze); }
  .dshtb-logbar button.on { background: var(--tb-blue-wash); color: var(--tb-blue-deep); }
  .dshtb-logbar button:hover:not(.on) { color: var(--tb-ink); }
  .dshtb-logrow:hover { background: var(--tb-haze); }
  .dshtb-btn-sm:hover:not(:disabled) { border-color: var(--tb-blue); color: var(--tb-ink); }
  .dshtb-btn-sm.primary:hover:not(:disabled) { background: var(--tb-blue-deep); color: var(--tb-on-accent); }
  .dshtb-btn-sm:disabled { opacity: .45; cursor: not-allowed; }

  /* Touch devices: reveal row actions and drag grips without requiring hover */
  @media (hover: none) {
    .dshtb-item .dshtb-acts,
    .dshtb-item .dshtb-grip { opacity: 1; }
  }

  /* Reduced motion accessibility */
  @media (prefers-reduced-motion: reduce) {
    .dshtb-card,
    .dshtb-cb.on,
    .dshtb-pulse { animation: none; }
    .dshtb-root * { transition-duration: 0.01ms !important; }
  }

  /* Forced Colors / High Contrast Mode */
  @media (forced-colors: active) {
    .dshtb-card,
    .dshtb-pill-wrap,
    .dshtb-mini,
    .dshtb-edge-rail,
    .dshtb-edge-pill,
    .dshtb-menu { border: 1.5px solid CanvasText; }
    .dshtb-cb.ai.on,
    .dshtb-cb.me.on { background: Highlight; border-color: Highlight; color: HighlightText; forced-color-adjust: none; }
    .dshtb-item.drop-before { border-top-color: Highlight; }
    .dshtb-item.drop-after { border-bottom-color: Highlight; }
    .dshtb-item.drop-inside { outline-color: Highlight; }
  }
}
`
