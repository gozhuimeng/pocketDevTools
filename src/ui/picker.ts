import { composedParent } from '../core/selector';
import { h } from '../shared/util';

export interface PickerDeps {
  root: ParentNode;
  /** Element at viewport coordinates, ignoring our own UI. */
  hitTest(x: number, y: number): Element | null;
  /** Desktop mouse hover preview; null clears the preview. */
  onHover(el: Element | null): void;
  onPick(el: Element): void;
  onExit(): void;
}

/** Walk the composed tree and collect scrollable containers, innermost first. */
function getScrollChain(start: Element | null): Element[] {
  const chain: Element[] = [];
  let el: Element | null = start;
  let guard = 0;
  while (el && guard++ < 200) {
    if (el !== document.documentElement && el !== document.body) {
      try {
        const cs = getComputedStyle(el);
        const canY =
          /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
        const canX =
          /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
        if (canY || canX) chain.push(el);
      } catch {
        /* ignore */
      }
    }
    el = composedParent(el);
  }
  const root = document.scrollingElement || document.documentElement;
  if (root) chain.push(root);
  return chain;
}

/** Scroll the chain innermost-first; leftovers bubble to outer containers. */
function applyScroll(chain: Element[], dx: number, dy: number): void {
  let rx = dx;
  let ry = dy;
  for (const el of chain) {
    if (Math.abs(rx) < 0.01 && Math.abs(ry) < 0.01) break;
    if (Math.abs(rx) >= 0.01) {
      const before = el.scrollLeft;
      el.scrollLeft = before + rx;
      rx -= el.scrollLeft - before;
    }
    if (Math.abs(ry) >= 0.01) {
      const before = el.scrollTop;
      el.scrollTop = before + ry;
      ry -= el.scrollTop - before;
    }
  }
}

/**
 * Full-screen picker overlay: tap/click selects the element under the point;
 * drag (touch) or wheel (mouse) scrolls the page or an inner scroll container
 * without leaking events to the page. A short momentum phase follows drags.
 */
export class Picker {
  private overlay: HTMLDivElement;
  private hintText: HTMLSpanElement;
  private exitBtn: HTMLButtonElement;
  private deps: PickerDeps;
  private active = false;

  private pointerId: number | null = null;
  private mode: 'idle' | 'pending' | 'scroll' = 'idle';
  private startX = 0;
  private startY = 0;
  private startT = 0;
  private lastX = 0;
  private lastY = 0;
  private lastMoveT = 0;
  private vx = 0;
  private vy = 0;
  private chain: Element[] = [];
  private hoverEl: Element | null = null;
  private momentumRaf: number | null = null;
  private suppressClicksUntil = 0;

  constructor(deps: PickerDeps) {
    this.deps = deps;
    this.overlay = h('div', 'pt-overlay');
    const hint = h('div', 'pt-hint');
    this.hintText = h('span', 'pt-hint-text', '轻点选择元素');
    this.exitBtn = h('button', 'pt-hint-exit', '退出');
    this.exitBtn.type = 'button';
    hint.appendChild(this.hintText);
    hint.appendChild(this.exitBtn);
    this.overlay.appendChild(hint);
    deps.root.appendChild(this.overlay);

    this.overlay.addEventListener('pointerdown', this.onPointerDown);
    this.overlay.addEventListener('pointermove', this.onPointerMove);
    this.overlay.addEventListener('pointerup', this.onPointerUp);
    this.overlay.addEventListener('pointercancel', this.onPointerCancel);
    this.overlay.addEventListener('pointerleave', this.onPointerLeave);
    this.overlay.addEventListener('wheel', this.onWheel, { passive: false });
    this.overlay.addEventListener('contextmenu', (e) => e.preventDefault());
    // Guard against native scrolling on older WebViews without touch-action.
    this.overlay.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });
    const stop = (e: Event) => e.stopPropagation();
    this.exitBtn.addEventListener('pointerdown', stop);
    this.exitBtn.addEventListener('pointermove', stop);
    this.exitBtn.addEventListener('pointerup', stop);
    this.exitBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.deps.onExit();
    });
    // Swallow the click the browser synthesizes right after the picking tap.
    // Without this, hiding the overlay during pointerup lets that click land
    // on the page element under the finger (activating buttons/links).
    window.addEventListener('click', this.onWindowClickCapture, true);
  }

  private onWindowClickCapture = (e: MouseEvent): void => {
    if (!this.active && performance.now() > this.suppressClicksUntil) return;
    const path = typeof e.composedPath === 'function' ? e.composedPath() : [];
    for (const node of path) {
      if (node instanceof Element && node.hasAttribute('data-pt-host')) return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (typeof e.stopImmediatePropagation === 'function') e.stopImmediatePropagation();
  };

  get isActive(): boolean {
    return this.active;
  }

  private setHover(el: Element | null): void {
    if (el === this.hoverEl) return;
    this.hoverEl = el;
    this.deps.onHover(el);
  }

  private updateHoverAt(x: number, y: number): void {
    this.setHover(this.hitTestAt(x, y));
  }

  enter(): void {
    if (this.active) return;
    this.active = true;
    this.cancelMomentum();
    this.pointerId = null;
    this.mode = 'idle';
    this.chain = [];
    this.hoverEl = null;
    const coarse =
      typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    this.hintText.textContent = coarse ? '轻点选择元素' : '点击选择元素';
    this.overlay.classList.add('is-active');
  }

  exit(): void {
    if (!this.active) return;
    this.active = false;
    // Keep swallowing synthetic clicks briefly (some WebViews delay them).
    this.suppressClicksUntil = performance.now() + 600;
    this.cancelMomentum();
    this.pointerId = null;
    this.mode = 'idle';
    this.chain = [];
    this.setHover(null);
    this.overlay.classList.remove('is-active');
  }

  private hitTestAt(x: number, y: number): Element | null {
    // The overlay ignores pointer-events for the duration of the hit test so
    // elementFromPoint sees the page element underneath.
    this.overlay.style.pointerEvents = 'none';
    let el: Element | null = null;
    try {
      el = this.deps.hitTest(x, y);
    } catch {
      el = null;
    }
    this.overlay.style.pointerEvents = '';
    return el;
  }

  private cancelMomentum(): void {
    if (this.momentumRaf !== null) {
      window.cancelAnimationFrame(this.momentumRaf);
      this.momentumRaf = null;
    }
  }

  private startMomentum(): void {
    if (Math.hypot(this.vx, this.vy) < 0.08) return;
    let last = performance.now();
    const step = (now: number) => {
      if (!this.active) {
        this.momentumRaf = null;
        return;
      }
      const dt = Math.min(32, Math.max(1, now - last));
      last = now;
      applyScroll(this.chain, this.vx * dt, this.vy * dt);
      const decay = Math.pow(0.95, dt / 16.7);
      this.vx *= decay;
      this.vy *= decay;
      if (Math.hypot(this.vx, this.vy) < 0.03) {
        this.momentumRaf = null;
        return;
      }
      this.momentumRaf = window.requestAnimationFrame(step);
    };
    this.momentumRaf = window.requestAnimationFrame(step);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (!this.active || this.pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    this.cancelMomentum();
    this.pointerId = e.pointerId;
    try {
      this.overlay.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    const now = performance.now();
    this.startX = this.lastX = e.clientX;
    this.startY = this.lastY = e.clientY;
    this.startT = now;
    this.lastMoveT = now;
    this.vx = 0;
    this.vy = 0;
    this.mode = 'pending';
    const hit = this.hitTestAt(e.clientX, e.clientY);
    this.chain = getScrollChain(hit);
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (!this.active) return;
    if (this.pointerId === null) {
      // Mouse hover preview: show what a click would select. Touch/pen
      // pointers are ignored so mobile picking stays tap-to-select.
      if (e.pointerType === 'mouse') this.updateHoverAt(e.clientX, e.clientY);
      return;
    }
    if (this.pointerId !== e.pointerId) return;
    e.preventDefault();
    const x = e.clientX;
    const y = e.clientY;
    const now = performance.now();
    if (this.mode === 'pending' && Math.hypot(x - this.startX, y - this.startY) > 8) {
      this.mode = 'scroll';
      this.setHover(null);
    }
    if (this.mode === 'scroll') {
      const dx = this.lastX - x;
      const dy = this.lastY - y;
      const dt = Math.max(1, now - this.lastMoveT);
      if (dt < 200) {
        this.vx = this.vx * 0.7 + (dx / dt) * 0.3;
        this.vy = this.vy * 0.7 + (dy / dt) * 0.3;
      }
      applyScroll(this.chain, dx, dy);
    }
    this.lastX = x;
    this.lastY = y;
    this.lastMoveT = now;
  };

  private finishPointer(e: PointerEvent): void {
    try {
      this.overlay.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.pointerId = null;
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.active || this.pointerId !== e.pointerId) return;
    e.preventDefault();
    const mode = this.mode;
    const now = performance.now();
    const moved = Math.hypot(e.clientX - this.startX, e.clientY - this.startY);
    this.finishPointer(e);
    this.mode = 'idle';

    if (mode === 'pending' && moved <= 10) {
      const el = this.hitTestAt(e.clientX, e.clientY);
      if (el) this.deps.onPick(el);
      return;
    }
    if (mode === 'scroll' && now - this.lastMoveT < 90 && now - this.startT > 0) {
      this.startMomentum();
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    this.finishPointer(e);
    this.mode = 'idle';
    this.cancelMomentum();
  };

  private onPointerLeave = (e: PointerEvent): void => {
    if (!this.active || e.pointerType !== 'mouse' || this.pointerId !== null) return;
    this.setHover(null);
  };

  private onWheel = (e: WheelEvent): void => {
    if (!this.active) return;
    e.preventDefault();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? window.innerHeight : 1;
    const dx = e.deltaX * unit;
    const dy = e.deltaY * unit;
    const hit = this.hitTestAt(e.clientX, e.clientY);
    const chain = getScrollChain(hit);
    applyScroll(chain, dx, dy);
    // Wheel scrolling can move a different element under the stationary cursor.
    if (this.pointerId === null) this.updateHoverAt(e.clientX, e.clientY);
  };

  destroy(): void {
    window.removeEventListener('click', this.onWindowClickCapture, true);
    this.cancelMomentum();
    this.overlay.remove();
  }
}
