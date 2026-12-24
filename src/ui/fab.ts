import { clamp } from '../shared/util';

export interface FabPosition {
  side: 'left' | 'right';
  yRatio: number;
}

export interface FabOptions {
  root: ParentNode;
  initial: FabPosition;
  collapsedOpacity: number;
  collapseDelayMs: number;
  onActivate(): void;
  onMove(pos: FabPosition): void;
}

const SIZE = 46;
const EDGE = 10;
/** How much of the collapsed handle is tucked beyond the screen edge (46 - 26 = 20px visible). */
const COLLAPSED_HIDDEN = 26;

function createFabIcon(): SVGSVGElement {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '2');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  const add = (tag: string, attrs: Record<string, string>) => {
    const node = document.createElementNS(NS, tag);
    for (const key of Object.keys(attrs)) node.setAttribute(key, attrs[key]);
    svg.appendChild(node);
  };
  add('circle', { cx: '12', cy: '12', r: '7' });
  add('line', { x1: '12', y1: '2', x2: '12', y2: '5' });
  add('line', { x1: '12', y1: '19', x2: '12', y2: '22' });
  add('line', { x1: '2', y1: '12', x2: '5', y2: '12' });
  add('line', { x1: '19', y1: '12', x2: '22', y2: '12' });
  add('circle', { cx: '12', cy: '12', r: '1.5', fill: 'currentColor', stroke: 'none' });
  return svg;
}

export class Fab {
  readonly el: HTMLButtonElement;
  private pos: FabPosition;
  private visible = false;
  private collapsed = true;
  private collapseTimer = 0;
  private collapsedOpacity: number;
  private collapseDelayMs: number;
  private pointerId: number | null = null;
  private dragging = false;
  private moved = false;
  private wasCollapsedAtDown = false;
  private startX = 0;
  private startY = 0;
  private startLeft = 0;
  private startTop = 0;
  private opts: FabOptions;

  constructor(opts: FabOptions) {
    this.opts = opts;
    this.pos = { side: opts.initial.side, yRatio: opts.initial.yRatio };
    this.collapsedOpacity = clamp(opts.collapsedOpacity, 0.2, 1);
    this.collapseDelayMs = clamp(opts.collapseDelayMs, 500, 15000);
    this.el = document.createElement('button');
    this.el.type = 'button';
    this.el.className = 'pt-fab';
    this.el.appendChild(createFabIcon());
    this.el.style.setProperty('--pt-fab-collapsed-opacity', String(this.collapsedOpacity));
    opts.root.appendChild(this.el);
    this.syncClasses();

    this.el.addEventListener('pointerdown', this.onPointerDown);
    this.el.addEventListener('pointermove', this.onPointerMove);
    this.el.addEventListener('pointerup', this.onPointerUp);
    this.el.addEventListener('pointercancel', this.onPointerCancel);
    this.el.addEventListener('click', (e) => {
      // Activation is handled on pointerup; prevent synthetic click issues.
      e.preventDefault();
      e.stopPropagation();
    });
    this.el.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('resize', this.onResize, { passive: true });
    window.addEventListener('orientationchange', this.onResize, { passive: true });
    this.layout();
  }

  private syncClasses(): void {
    this.el.classList.toggle('is-collapsed', this.collapsed);
    this.el.classList.toggle('is-side-left', this.pos.side === 'left');
    this.el.classList.toggle('is-side-right', this.pos.side === 'right');
    const label = this.collapsed ? '展开悬浮球' : '元素选择器';
    this.el.setAttribute('aria-label', label);
    this.el.setAttribute('title', label);
  }

  private clearCollapseTimer(): void {
    if (this.collapseTimer) {
      window.clearTimeout(this.collapseTimer);
      this.collapseTimer = 0;
    }
  }

  private scheduleCollapse(): void {
    this.clearCollapseTimer();
    if (!this.visible || this.collapsed || this.pointerId !== null) return;
    this.collapseTimer = window.setTimeout(() => {
      this.collapseTimer = 0;
      if (this.visible && !this.collapsed && this.pointerId === null) this.collapse();
    }, this.collapseDelayMs);
  }

  private expand(layoutNow = true): void {
    this.clearCollapseTimer();
    if (this.collapsed) {
      this.collapsed = false;
      this.syncClasses();
    }
    if (layoutNow && this.pointerId === null) this.layout();
    if (this.pointerId === null) this.scheduleCollapse();
  }

  private collapse(): void {
    this.clearCollapseTimer();
    if (this.collapsed) return;
    this.collapsed = true;
    this.syncClasses();
    this.layout();
  }

  private computeTop(): number {
    const h = window.innerHeight || document.documentElement.clientHeight || 640;
    return clamp(this.pos.yRatio * h - SIZE / 2, EDGE, Math.max(EDGE, h - SIZE - EDGE));
  }

  private computeLeft(): number {
    const w = window.innerWidth || document.documentElement.clientWidth || 360;
    if (this.collapsed) {
      return this.pos.side === 'left' ? -COLLAPSED_HIDDEN : w - SIZE + COLLAPSED_HIDDEN;
    }
    return this.pos.side === 'left' ? EDGE : Math.max(EDGE, w - SIZE - EDGE);
  }

  private apply(left: number, top: number): void {
    this.el.style.left = `${Math.round(left)}px`;
    this.el.style.top = `${Math.round(top)}px`;
  }

  /** Recompute position from the stored side / yRatio. */
  layout(): void {
    if (this.pointerId !== null && this.dragging) return;
    this.apply(this.computeLeft(), this.computeTop());
  }

  setPosition(pos: FabPosition): void {
    this.pos = { side: pos.side, yRatio: pos.yRatio };
    this.syncClasses();
    window.requestAnimationFrame(() => this.layout());
  }

  setCollapsedOpacity(opacity: number): void {
    if (!isFinite(opacity)) return;
    this.collapsedOpacity = clamp(opacity, 0.2, 1);
    this.el.style.setProperty('--pt-fab-collapsed-opacity', String(this.collapsedOpacity));
  }

  setCollapseDelay(ms: number): void {
    if (!isFinite(ms)) return;
    this.collapseDelayMs = clamp(ms, 500, 15000);
    if (this.visible && !this.collapsed && this.pointerId === null) this.scheduleCollapse();
  }

  setVisible(visible: boolean): void {
    this.clearCollapseTimer();
    this.visible = visible;
    this.el.classList.toggle('is-visible', visible);
    if (visible) {
      // Every fresh appearance starts as the compact edge handle.
      this.collapsed = true;
      this.syncClasses();
      this.layout();
    } else {
      this.cancelDrag();
    }
  }

  isVisible(): boolean {
    return this.visible;
  }

  private cancelDrag(): void {
    if (this.pointerId !== null) {
      try {
        this.el.releasePointerCapture(this.pointerId);
      } catch {
        /* ignore */
      }
    }
    this.pointerId = null;
    this.dragging = false;
    this.moved = false;
    this.wasCollapsedAtDown = false;
    this.el.classList.remove('is-dragging');
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.pointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    this.clearCollapseTimer();
    this.pointerId = e.pointerId;
    this.dragging = false;
    this.moved = false;
    this.wasCollapsedAtDown = this.collapsed;
    this.startX = e.clientX;
    this.startY = e.clientY;
    const rect = this.el.getBoundingClientRect();
    this.startLeft = rect.left;
    this.startTop = rect.top;
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const dx = e.clientX - this.startX;
    const dy = e.clientY - this.startY;
    if (!this.moved && Math.hypot(dx, dy) > 6) {
      this.moved = true;
      this.dragging = true;
      this.el.classList.add('is-dragging');
      if (this.collapsed) this.expand(false);
    }
    if (!this.dragging) return;
    const w = window.innerWidth || 360;
    const h = window.innerHeight || 640;
    const left = clamp(this.startLeft + dx, 4, Math.max(4, w - SIZE - 4));
    const top = clamp(this.startTop + dy, 4, Math.max(4, h - SIZE - 4));
    this.apply(left, top);
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    const wasDragging = this.dragging;
    const wasCollapsed = this.wasCollapsedAtDown;
    try {
      this.el.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.pointerId = null;
    this.dragging = false;
    this.moved = false;
    this.wasCollapsedAtDown = false;
    this.el.classList.remove('is-dragging');
    if (wasDragging) {
      const rect = this.el.getBoundingClientRect();
      const w = window.innerWidth || 360;
      const h = window.innerHeight || 640;
      const side: 'left' | 'right' = rect.left + SIZE / 2 < w / 2 ? 'left' : 'right';
      // Snap to the nearest edge with a small transition.
      const targetLeft = side === 'left' ? EDGE : Math.max(EDGE, w - SIZE - EDGE);
      this.el.style.transition = 'left 0.16s ease-out';
      this.apply(targetLeft, rect.top);
      setTimeout(() => {
        this.el.style.transition = '';
      }, 180);
      this.pos = {
        side,
        yRatio: clamp((rect.top + SIZE / 2) / h, 0.04, 0.96),
      };
      this.syncClasses();
      this.opts.onMove({ ...this.pos });
      this.scheduleCollapse();
    } else if (wasCollapsed) {
      // First tap only slides the handle out; the next tap starts picking.
      this.expand();
    } else {
      this.opts.onActivate();
      this.scheduleCollapse();
    }
  };

  private onPointerCancel = (e: PointerEvent): void => {
    if (this.pointerId !== e.pointerId) return;
    this.cancelDrag();
    this.layout();
  };

  private onResize = (): void => {
    if (this.pointerId === null) this.layout();
  };

  destroy(): void {
    this.clearCollapseTimer();
    window.removeEventListener('resize', this.onResize);
    window.removeEventListener('orientationchange', this.onResize);
    this.el.remove();
  }
}
