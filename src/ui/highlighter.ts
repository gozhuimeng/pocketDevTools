import { clamp, h } from '../shared/util';

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

function setBox(el: HTMLElement, box: Box, visible: boolean): void {
  el.classList.toggle('is-visible', visible);
  if (!visible) return;
  el.style.left = `${box.left}px`;
  el.style.top = `${box.top}px`;
  el.style.width = `${Math.max(0, box.width)}px`;
  el.style.height = `${Math.max(0, box.height)}px`;
}

function num(value: string): number {
  const n = parseFloat(value);
  return isFinite(n) ? n : 0;
}

/**
 * Draws the DevTools-style box model layers (margin / border / padding /
 * content) plus an outline and a label on top of the selected element.
 */
export class Highlighter {
  private container: HTMLDivElement;
  private marginBox: HTMLDivElement;
  private borderBox: HTMLDivElement;
  private paddingBox: HTMLDivElement;
  private contentBox: HTMLDivElement;
  private outline: HTMLDivElement;
  private label: HTMLDivElement;
  private el: Element | null = null;
  private rafId: number | null = null;
  private showBoxModel = true;
  private onGone: (() => void) | null = null;
  private observer: MutationObserver | null = null;

  constructor(root: ParentNode, onGone?: () => void) {
    this.onGone = onGone || null;
    this.container = h('div', 'pt-hl');
    this.marginBox = h('div', 'pt-hl-box pt-hl-margin');
    this.borderBox = h('div', 'pt-hl-box pt-hl-border');
    this.paddingBox = h('div', 'pt-hl-box pt-hl-padding');
    this.contentBox = h('div', 'pt-hl-box pt-hl-content');
    this.outline = h('div', 'pt-hl-outline');
    this.label = h('div', 'pt-hl-label');
    this.container.appendChild(this.marginBox);
    this.container.appendChild(this.borderBox);
    this.container.appendChild(this.paddingBox);
    this.container.appendChild(this.contentBox);
    this.container.appendChild(this.outline);
    this.container.appendChild(this.label);
    root.appendChild(this.container);

    window.addEventListener('scroll', this.schedule, true);
    window.addEventListener('resize', this.schedule, { passive: true });
    window.addEventListener('orientationchange', this.schedule, { passive: true });
    // Watch DOM mutations so a removed/replaced element is noticed immediately
    // and layout changes keep the highlight aligned.
    if (typeof MutationObserver !== 'undefined' && document.documentElement) {
      try {
        this.observer = new MutationObserver(this.onMutations);
        this.observer.observe(document.documentElement, { childList: true, subtree: true });
      } catch {
        this.observer = null;
      }
    }
  }

  private onMutations = (): void => {
    if (!this.el) return;
    if (!this.el.isConnected) {
      this.handleGone();
      return;
    }
    this.schedule();
  };

  private handleGone(): void {
    if (!this.el) return;
    this.el = null;
    this.container.classList.remove('is-visible');
    const cb = this.onGone;
    if (cb) {
      try {
        cb();
      } catch {
        /* ignore */
      }
    }
  }

  setShowBoxModel(show: boolean): void {
    this.showBoxModel = show;
    this.refresh();
  }

  show(el: Element): void {
    this.el = el;
    this.container.classList.add('is-visible');
    this.refresh();
  }

  hide(): void {
    this.el = null;
    this.container.classList.remove('is-visible');
  }

  /** Force an immediate synchronous update (e.g. right after a selection). */
  updateNow(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.update();
  }

  refresh(): void {
    this.schedule();
  }

  private schedule = (): void => {
    if (this.el === null || this.rafId !== null) return;
    this.rafId = window.requestAnimationFrame(() => {
      this.rafId = null;
      this.update();
    });
  };

  private update(): void {
    const el = this.el;
    if (!el) return;
    if (!el.isConnected) {
      this.handleGone();
      return;
    }

    const rect = el.getBoundingClientRect();
    let cs: CSSStyleDeclaration;
    try {
      cs = getComputedStyle(el);
    } catch {
      return;
    }

    const mt = num(cs.marginTop);
    const mr = num(cs.marginRight);
    const mb = num(cs.marginBottom);
    const ml = num(cs.marginLeft);
    const bt = num(cs.borderTopWidth);
    const br = num(cs.borderRightWidth);
    const bb = num(cs.borderBottomWidth);
    const bl = num(cs.borderLeftWidth);
    const pt = num(cs.paddingTop);
    const pr = num(cs.paddingRight);
    const pb = num(cs.paddingBottom);
    const pl = num(cs.paddingLeft);

    const outer: Box = {
      left: rect.left - ml,
      top: rect.top - mt,
      width: rect.width + ml + mr,
      height: rect.height + mt + mb,
    };
    const borderArea: Box = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
    const paddingArea: Box = {
      left: rect.left + bl,
      top: rect.top + bt,
      width: Math.max(0, rect.width - bl - br),
      height: Math.max(0, rect.height - bt - bb),
    };
    const contentArea: Box = {
      left: paddingArea.left + pl,
      top: paddingArea.top + pt,
      width: Math.max(0, paddingArea.width - pl - pr),
      height: Math.max(0, paddingArea.height - pt - pb),
    };

    const boxOn = this.showBoxModel;
    setBox(this.marginBox, outer, boxOn && mt + mr + mb + ml > 0);
    setBox(this.borderBox, borderArea, boxOn && bt + br + bb + bl > 0);
    setBox(this.paddingBox, paddingArea, boxOn && pt + pr + pb + pl > 0);
    setBox(this.contentBox, contentArea, boxOn);
    setBox(this.outline, borderArea, true);

    let name = el.localName;
    const id = el.getAttribute('id');
    if (id) name += `#${id}`;
    const w = Math.round(rect.width);
    const hgt = Math.round(rect.height);
    const text = `${name}  ${w}×${hgt}`;
    this.label.textContent = text.length > 42 ? text.slice(0, 41) + '…' : text;
    const lw = this.label.offsetWidth || 120;
    const lh = this.label.offsetHeight || 20;
    const vw = window.innerWidth || 360;
    let labelTop = rect.top - lh - 3;
    if (labelTop < 3) labelTop = Math.max(3, rect.top + 3);
    let labelLeft = clamp(rect.left, 3, Math.max(3, vw - lw - 3));
    if (!isFinite(labelLeft)) labelLeft = 3;
    this.label.style.left = `${Math.round(labelLeft)}px`;
    this.label.style.top = `${Math.round(labelTop)}px`;
  }

  destroy(): void {
    window.removeEventListener('scroll', this.schedule, true);
    window.removeEventListener('resize', this.schedule);
    window.removeEventListener('orientationchange', this.schedule);
    if (this.observer) {
      this.observer.disconnect();
      this.observer = null;
    }
    if (this.rafId !== null) window.cancelAnimationFrame(this.rafId);
    this.container.remove();
  }
}
