import { UI_CSS } from './css';

export type HostMode = 'shadow' | 'light';

export interface UiHost {
  /** Where UI nodes are mounted: the `.pt-ui` root element (inside the shadow root, or the light-DOM host). */
  root: HTMLElement;
  /** The element placed in the page DOM. */
  outer: HTMLElement;
  mode: HostMode;
  destroy(): void;
}

const PROBE_CLASS = '__pt_probe_9f3c';
const LIGHT_ROOT_ID = '__pt_root';

function applyHostBoxStyles(el: HTMLElement): void {
  const s = el.style;
  const set = (prop: string, value: string) => s.setProperty(prop, value, 'important');
  set('all', 'initial');
  set('position', 'fixed');
  set('top', '0');
  set('right', '0');
  set('bottom', '0');
  set('left', '0');
  set('width', '100%');
  set('height', '100%');
  set('display', 'block');
  set('visibility', 'visible');
  set('opacity', '1');
  set('pointer-events', 'none');
  set('z-index', '2147483647');
  set('margin', '0');
  set('padding', '0');
  set('border', '0');
  set('background', 'transparent');
  set('overflow', 'visible');
  set('transform', 'none');
  set('filter', 'none');
  set('contain', 'none');
  set('float', 'none');
  set('clip', 'auto');
  set('clip-path', 'none');
  set('mask', 'none');
}

const SHIELDED_EVENTS = [
  'pointerdown', 'pointermove', 'pointerup', 'pointercancel',
  'mousedown', 'mouseup', 'click', 'dblclick',
  'touchstart', 'touchmove', 'touchend', 'touchcancel',
  'contextmenu', 'wheel', 'input', 'keydown', 'keyup',
];

/**
 * Keep interactions with our UI from bubbling out to page-level listeners.
 * (Capture-phase listeners on window/document can still observe the events;
 * that is a platform limitation.)
 */
function attachEventShield(root: HTMLElement): void {
  for (const type of SHIELDED_EVENTS) {
    root.addEventListener(type, (e) => e.stopPropagation());
  }
}

/** Injects CSS into a shadow root and reports whether it actually took effect. */
function mountShadowStyles(shadow: ShadowRoot, container: HTMLElement): boolean {
  try {
    if (typeof CSSStyleSheet !== 'undefined' && 'replaceSync' in CSSStyleSheet.prototype) {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(UI_CSS);
      // Constructable stylesheets are not subject to style-src CSP in Chromium.
      (shadow as unknown as { adoptedStyleSheets: CSSStyleSheet[] }).adoptedStyleSheets = [sheet];
    }
  } catch {
    /* fall through to <style> */
  }

  if (!probeStyles(container)) {
    try {
      const styleEl = document.createElement('style');
      styleEl.setAttribute('data-pt-style', '1');
      styleEl.textContent = UI_CSS;
      shadow.appendChild(styleEl);
    } catch {
      /* ignore */
    }
  }
  return probeStyles(container);
}

function probeStyles(container: HTMLElement): boolean {
  const probe = document.createElement('div');
  probe.className = PROBE_CLASS;
  container.appendChild(probe);
  let ok = false;
  try {
    const cs = getComputedStyle(probe);
    ok = cs.position === 'absolute' && probe.getBoundingClientRect().width === 7;
  } catch {
    ok = false;
  }
  if (probe.parentNode) probe.parentNode.removeChild(probe);
  return ok;
}

/** Light-DOM fallback: styles are injected into the document via GM_addStyle. */
function mountLightStyles(): HTMLStyleElement | null {
  const css = UI_CSS.split('.pt-ui').join(`#${LIGHT_ROOT_ID}.pt-ui`);
  try {
    if (typeof GM_addStyle === 'function') {
      GM_addStyle(css);
      return null;
    }
  } catch {
    /* fall through */
  }
  try {
    const styleEl = document.createElement('style');
    styleEl.setAttribute('data-pt-style', 'light');
    styleEl.textContent = css;
    (document.head || document.documentElement).appendChild(styleEl);
    return styleEl;
  } catch {
    return null;
  }
}

/**
 * Create the isolated UI host. Prefers Shadow DOM + constructed stylesheets
 * (CSP-safe), falls back to light DOM + GM_addStyle when inline styles are
 * blocked by the page's CSP.
 */
export function createHost(): UiHost {
  const outer = document.createElement('div');
  outer.setAttribute('data-pt-host', '1');
  applyHostBoxStyles(outer);
  const parent = document.documentElement || document.body;
  parent.appendChild(outer);

  let shadow: ShadowRoot | null = null;
  try {
    // Closed by default; the `data-pt-open` attribute is an opt-in hook for
    // the automated browser tests (and for local debugging).
    const open = document.documentElement.getAttribute('data-pt-open') === '1';
    shadow = outer.attachShadow({ mode: open ? 'open' : 'closed' });
  } catch {
    shadow = null;
  }

  if (shadow) {
    const ui = document.createElement('div');
    ui.className = 'pt-ui';
    shadow.appendChild(ui);
    if (mountShadowStyles(shadow, ui)) {
      attachEventShield(ui);
      return {
        root: ui,
        outer,
        mode: 'shadow',
        destroy() {
          outer.remove();
        },
      };
    }
  }

  // Shadow styling failed (strict CSP): discard the host element entirely and
  // rebuild in light DOM. A new element is required because an element that
  // once had a shadow root does not render light-DOM children.
  outer.remove();
  const lightOuter = document.createElement('div');
  lightOuter.setAttribute('data-pt-host', '1');
  lightOuter.className = 'pt-ui';
  lightOuter.id = LIGHT_ROOT_ID;
  applyHostBoxStyles(lightOuter);
  (document.documentElement || document.body).appendChild(lightOuter);
  const lightStyle = mountLightStyles();
  probeStyles(lightOuter);
  attachEventShield(lightOuter);

  return {
    root: lightOuter,
    outer: lightOuter,
    mode: 'light',
    destroy() {
      lightOuter.remove();
      if (lightStyle && lightStyle.parentNode) lightStyle.parentNode.removeChild(lightStyle);
    },
  };
}
