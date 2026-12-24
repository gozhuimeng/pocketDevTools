import type { ElementSnapshot, OutputFormat, Settings } from '../types';
import { serializeText } from '../core/serialize';
import { composedParent, crumbLabel } from '../core/selector';
import { copyText } from '../shared/clipboard';
import { siteKey } from '../shared/storage';
import { clamp, h, truncate } from '../shared/util';
import type { ClipboardFallback } from './fallback';
import type { Toast } from './toast';

const NON_VISUAL_TAGS = new Set(['style', 'script', 'link', 'meta', 'template', 'noscript', 'base', 'title']);

/** Attributes offered as one-tap copies in the "快捷" tab, in display order. */
const QUICK_ATTRS = [
  'id', 'name', 'class',
  'data-testid', 'data-test', 'data-cy', 'data-qa', 'data-id',
  'aria-label', 'placeholder', 'title', 'alt', 'type', 'role',
  'href', 'src', 'for',
];

function visualChildren(parent: ParentNode): Element[] {
  return Array.from(parent.children).filter((child) => !NON_VISUAL_TAGS.has(child.localName));
}

/** Visible element children, falling back to an open shadow root's top-level children. */
function childElements(el: Element): Element[] {
  const light = visualChildren(el);
  if (light.length > 0) return light;
  const sr = el.shadowRoot;
  if (sr) return visualChildren(sr);
  return [];
}

/**
 * Serialize the element's own tags only: opening tag with every attribute,
 * direct text nodes, an inline marker when child elements were omitted, and
 * the closing tag. Child element tags are never copied.
 */
function shallowOuterHtml(el: Element, hasChildren: boolean): string {
  const clone = el.cloneNode(false) as Element;
  const texts: string[] = [];
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) texts.push(text);
    }
  }
  if (texts.length > 0) clone.textContent = texts.join(' ');
  if (hasChildren) clone.appendChild(document.createComment(' 含子标签 '));
  return clone.outerHTML;
}

/** Label for a child candidate: selector-ish name plus a short text hint. */
function childChipLabel(child: Element): string {
  let label = crumbLabel(child);
  const text = (child.textContent || '').replace(/\s+/g, ' ').trim();
  if (text) {
    label += ` “${truncate(text, 9)}”`;
  } else {
    const testId = child.getAttribute('data-testid');
    if (testId) label += `[${testId}]`;
  }
  return label;
}

export interface PanelDeps {
  root: ParentNode;
  toast: Toast;
  fallback: ClipboardFallback;
  getSettings(): Settings;
  updateSettings(patch: Partial<Settings>): void;
  onReselect(): void;
  onClose(): void;
  onAncestorSelect(el: Element): void;
  onLocate(): void;
  onDisableSite(): void;
  onResetFab(): void;
  onPanelRatioChange(ratio: number): void;
}

export class Panel {
  private deps: PanelDeps;
  private el: HTMLDivElement;
  private tagEl: HTMLElement;
  private badgeVerified: HTMLElement;
  private badgeShadow: HTMLElement;
  private handleEl: HTMLDivElement;
  private scrollEl: HTMLDivElement;
  private dockBtn: HTMLButtonElement;
  private expandBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private selectorEl: HTMLElement;
  private copySelBtn: HTMLButtonElement;
  private crumbsEl: HTMLDivElement;
  private noticeEl: HTMLDivElement;
  private quickTab: HTMLButtonElement;
  private textTab: HTMLButtonElement;
  private jsonTab: HTMLButtonElement;
  private settingsBtn: HTMLButtonElement;
  private previewEl: HTMLDivElement;
  private quickEl: HTMLDivElement;
  private treeEl: HTMLDivElement;
  private preEl: HTMLPreElement;
  private settingsEl: HTMLDivElement;
  private childrenBar: HTMLDivElement;
  private copyBtn: HTMLButtonElement;
  private parentBtn: HTMLButtonElement;
  private childBtn: HTMLButtonElement;
  private treeBtn: HTMLButtonElement;
  private reselectBtn: HTMLButtonElement;
  private locateBtn: HTMLButtonElement;

  private snapshot: ElementSnapshot | null = null;
  private element: Element | null = null;
  private childrenOpen = false;
  private treeOpen = false;
  private format: OutputFormat = 'quick';
  private expanded = false;
  private settingsOpen = false;
  private dock: 'bottom' | 'top' = 'bottom';
  private ratio = 0.55;
  private dragPointerId: number | null = null;
  private dragStartY = 0;
  private dragStartHeight = 0;
  private dragCurrentPx = 0;

  constructor(deps: PanelDeps) {
    this.deps = deps;
    this.el = h('div', 'pt-panel');
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', '元素信息');

    // --- resize handle (visually top for a bottom dock; moved to the bottom
    // for a top dock via CSS order) ---
    this.handleEl = h('div', 'pt-resize-handle');
    this.handleEl.setAttribute('role', 'separator');
    this.handleEl.setAttribute('aria-label', '拖动调整面板高度');
    this.handleEl.setAttribute('aria-orientation', 'horizontal');
    this.handleEl.appendChild(h('div', 'pt-grabber'));
    this.el.appendChild(this.handleEl);

    // All panel content lives in an inner scroll container: when the panel is
    // pulled shorter than its natural height, everything can still be reached
    // without clipping while the resize handle stays pinned to the edge.
    this.scrollEl = h('div', 'pt-panel-scroll');
    this.el.appendChild(this.scrollEl);

    // --- header ---
    const head = h('div', 'pt-panel-head');
    const titleRow = h('div', 'pt-title-row');
    this.tagEl = h('span', 'pt-tag', '<element>');
    this.badgeVerified = h('span', 'pt-badge', '唯一');
    this.badgeShadow = h('span', 'pt-badge pt-badge--shadow', 'Shadow DOM');
    this.badgeShadow.style.display = 'none';
    this.dockBtn = h('button', 'pt-icon-btn', '⇧');
    this.dockBtn.type = 'button';
    this.dockBtn.setAttribute('aria-label', '面板移到顶部');
    this.dockBtn.setAttribute('title', '面板移到顶部');
    this.expandBtn = h('button', 'pt-mini-btn', '展开');
    this.expandBtn.type = 'button';
    this.expandBtn.style.marginLeft = '6px';
    this.expandBtn.setAttribute('aria-label', '展开或收起面板');
    this.closeBtn = h('button', 'pt-icon-btn', '✕');
    this.closeBtn.type = 'button';
    this.closeBtn.setAttribute('aria-label', '关闭面板');
    titleRow.appendChild(this.tagEl);
    titleRow.appendChild(this.badgeVerified);
    titleRow.appendChild(this.badgeShadow);
    titleRow.appendChild(h('span', 'pt-spacer'));
    titleRow.appendChild(this.dockBtn);
    titleRow.appendChild(this.expandBtn);
    titleRow.appendChild(this.closeBtn);
    head.appendChild(titleRow);

    const selectorRow = h('div', 'pt-selector-row');
    this.selectorEl = h('code', 'pt-selector', '');
    this.copySelBtn = h('button', 'pt-mini-btn', '复制');
    this.copySelBtn.type = 'button';
    this.copySelBtn.setAttribute('aria-label', '复制选择器');
    selectorRow.appendChild(this.selectorEl);
    selectorRow.appendChild(this.copySelBtn);
    head.appendChild(selectorRow);

    const crumbsRow = h('div', 'pt-crumbs-row');
    this.crumbsEl = h('div', 'pt-crumbs');
    this.parentBtn = h('button', 'pt-nav-btn', '父级');
    this.parentBtn.type = 'button';
    this.parentBtn.setAttribute('aria-label', '选择父级元素');
    this.childBtn = h('button', 'pt-nav-btn', '子级');
    this.childBtn.type = 'button';
    this.childBtn.setAttribute('aria-label', '选择子级元素');
    this.treeBtn = h('button', 'pt-nav-btn', '后代');
    this.treeBtn.type = 'button';
    this.treeBtn.setAttribute('aria-label', '浏览所有后代元素');
    this.treeBtn.setAttribute('title', '浏览所有后代元素');
    crumbsRow.appendChild(this.crumbsEl);
    crumbsRow.appendChild(this.parentBtn);
    crumbsRow.appendChild(this.childBtn);
    crumbsRow.appendChild(this.treeBtn);
    head.appendChild(crumbsRow);
    this.scrollEl.appendChild(head);

    this.noticeEl = h('div', 'pt-notice');
    this.scrollEl.appendChild(this.noticeEl);

    // --- tabs ---
    const tabs = h('div', 'pt-tabs');
    this.quickTab = h('button', 'pt-tab is-active', '快捷');
    this.quickTab.type = 'button';
    this.textTab = h('button', 'pt-tab', '文本');
    this.textTab.type = 'button';
    this.jsonTab = h('button', 'pt-tab', 'JSON');
    this.jsonTab.type = 'button';
    this.settingsBtn = h('button', 'pt-tab pt-tab-settings', '设置');
    this.settingsBtn.type = 'button';
    tabs.appendChild(this.quickTab);
    tabs.appendChild(this.textTab);
    tabs.appendChild(this.jsonTab);
    tabs.appendChild(this.settingsBtn);
    this.scrollEl.appendChild(tabs);

    // --- preview (quick copy rows, or full text / JSON) ---
    this.previewEl = h('div', 'pt-preview is-quick');
    this.quickEl = h('div', 'pt-quick');
    this.treeEl = h('div', 'pt-tree');
    this.preEl = h('pre', 'pt-pre');
    this.previewEl.appendChild(this.quickEl);
    this.previewEl.appendChild(this.treeEl);
    this.previewEl.appendChild(this.preEl);
    this.scrollEl.appendChild(this.previewEl);

    // --- settings ---
    this.settingsEl = h('div', 'pt-settings');
    this.scrollEl.appendChild(this.settingsEl);

    // --- child chooser (shown when the element has multiple children) ---
    this.childrenBar = h('div', 'pt-children-bar');
    this.scrollEl.appendChild(this.childrenBar);

    // --- actions ---
    const actions = h('div', 'pt-actions');
    this.copyBtn = h('button', 'pt-btn pt-btn--primary', '复制文本');
    this.copyBtn.type = 'button';
    this.reselectBtn = h('button', 'pt-btn pt-btn--spaced', '重选');
    this.reselectBtn.type = 'button';
    this.locateBtn = h('button', 'pt-btn pt-btn--spaced', '定位');
    this.locateBtn.type = 'button';
    actions.appendChild(this.copyBtn);
    actions.appendChild(this.reselectBtn);
    actions.appendChild(this.locateBtn);
    this.scrollEl.appendChild(actions);

    deps.root.appendChild(this.el);

    // --- events ---
    this.closeBtn.addEventListener('click', () => this.deps.onClose());
    this.expandBtn.addEventListener('click', () => this.toggleExpanded());
    this.dockBtn.addEventListener('click', () => {
      this.deps.updateSettings({ panelDock: this.dock === 'bottom' ? 'top' : 'bottom' });
      this.renderSettingsIfOpen();
    });
    this.copySelBtn.addEventListener('click', () => {
      if (!this.snapshot) return;
      this.doCopy(this.snapshot.element.selector, '已复制选择器');
    });
    this.copyBtn.addEventListener('click', () => {
      const text = this.previewText();
      if (text === null) return;
      const msg = this.format === 'json' ? '已复制 JSON' : this.format === 'text' ? '已复制文本' : '已复制完整文本';
      this.doCopy(text, msg);
    });
    this.reselectBtn.addEventListener('click', () => this.deps.onReselect());
    this.locateBtn.addEventListener('click', () => this.deps.onLocate());
    this.parentBtn.addEventListener('click', () => this.selectParent());
    this.childBtn.addEventListener('click', () => this.onChildButton());
    this.treeBtn.addEventListener('click', () => this.toggleTree());
    this.quickTab.addEventListener('click', () => this.setFormat('quick'));
    this.textTab.addEventListener('click', () => this.setFormat('text'));
    this.jsonTab.addEventListener('click', () => this.setFormat('json'));
    this.settingsBtn.addEventListener('click', () => this.toggleSettings());
    this.handleEl.addEventListener('pointerdown', this.onHandlePointerDown);
    this.handleEl.addEventListener('pointermove', this.onHandlePointerMove);
    this.handleEl.addEventListener('pointerup', this.onHandlePointerUp);
    this.handleEl.addEventListener('pointercancel', this.onHandlePointerCancel);
    this.enableHorizontalPan(this.crumbsEl);
    this.enableHorizontalPan(this.childrenBar);
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    window.addEventListener('orientationchange', this.onWindowResize, { passive: true });
  }

  /**
   * Native horizontal touch swiping works on mobile; desktop mice cannot drag
   * an overflow-x strip, so add mouse drag-to-pan plus wheel translation.
   * Clicks are preserved unless the pointer actually moved.
   */
  private enableHorizontalPan(el: HTMLElement): void {
    let down = false;
    let dragging = false;
    let pointerId: number | null = null;
    let startX = 0;
    let startLeft = 0;
    let suppressClick = false;
    const canScroll = () => el.scrollWidth > el.clientWidth + 1;

    el.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0 || !canScroll()) return;
      down = true;
      dragging = false;
      pointerId = e.pointerId;
      startX = e.clientX;
      startLeft = el.scrollLeft;
      suppressClick = false;
    });

    el.addEventListener('pointermove', (e) => {
      if (!down || e.pointerId !== pointerId) return;
      const dx = e.clientX - startX;
      if (!dragging) {
        if (Math.abs(dx) < 6) return;
        dragging = true;
        el.classList.add('is-panning');
        try {
          el.setPointerCapture(e.pointerId);
        } catch {
          /* ignore */
        }
      }
      e.preventDefault();
      el.scrollLeft = startLeft - dx;
    });

    const endPan = (e: PointerEvent): void => {
      if (!down || e.pointerId !== pointerId) return;
      if (dragging) {
        suppressClick = true;
        window.setTimeout(() => {
          suppressClick = false;
        }, 350);
      }
      down = false;
      dragging = false;
      pointerId = null;
      el.classList.remove('is-panning');
      try {
        el.releasePointerCapture(e.pointerId);
      } catch {
        /* ignore */
      }
    };
    el.addEventListener('pointerup', endPan);
    el.addEventListener('pointercancel', endPan);

    el.addEventListener(
      'click',
      (e) => {
        if (!suppressClick) return;
        suppressClick = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );

    el.addEventListener(
      'wheel',
      (e) => {
        if (!canScroll()) return;
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        if (delta === 0) return;
        e.preventDefault();
        const max = el.scrollWidth - el.clientWidth;
        el.scrollLeft = Math.max(0, Math.min(max, el.scrollLeft + delta));
      },
      { passive: false },
    );
  }

  isOpen(): boolean {
    return this.el.classList.contains('is-open');
  }

  isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  show(snapshot: ElementSnapshot, element: Element, chain: Element[]): void {
    const settings = this.deps.getSettings();
    // Always open on the quick-copy tab; full text / JSON stay one tap away.
    this.format = 'quick';
    this.ratio = clamp(settings.panelRatio, 0.2, 0.95);
    this.expanded = false;
    this.settingsOpen = false;
    this.el.classList.remove('is-expanded');
    this.el.classList.remove('is-settings');
    this.settingsBtn.classList.remove('is-active');
    this.expandBtn.textContent = '展开';
    this.hideNotice();
    this.update(snapshot, element, chain);
    this.el.classList.add('is-open');
    this.applyHeight();
    this.scheduleCrumbsScroll();
  }

  update(snapshot: ElementSnapshot, element: Element, chain: Element[]): void {
    this.snapshot = snapshot;
    this.element = element;
    this.closeChildrenChooser();
    this.exitTree();
    const children = childElements(element);
    this.parentBtn.disabled = composedParent(element) === null;
    this.childBtn.disabled = children.length === 0;
    this.childBtn.textContent = children.length > 1 ? `子级 ${children.length}` : '子级';
    this.treeBtn.disabled = children.length === 0;
    const e = snapshot.element;

    this.tagEl.textContent = `<${e.tag}>`;
    this.tagEl.setAttribute('title', `<${e.tag}>`);
    this.badgeVerified.textContent = e.selectorVerified ? '唯一' : '未验证唯一';
    this.badgeVerified.classList.toggle('pt-badge--warn', !e.selectorVerified);
    this.badgeShadow.style.display = e.inShadowRoot ? '' : 'none';
    this.selectorEl.textContent = e.selector;
    this.selectorEl.scrollLeft = 0;

    this.renderCrumbs(chain, element);
    this.syncDock();
    this.renderTabs();
    this.renderPreview();
    this.scheduleCrumbsScroll();
    if (this.settingsOpen) this.renderSettings();
  }

  close(): void {
    this.el.classList.remove('is-open');
    this.el.classList.remove('is-settings');
    this.el.classList.remove('is-expanded');
    this.settingsOpen = false;
    this.settingsBtn.classList.remove('is-active');
    this.expanded = false;
    this.expandBtn.textContent = '展开';
    this.hideNotice();
    this.closeChildrenChooser();
    this.exitTree();
  }

  showNotice(text: string): void {
    this.noticeEl.textContent = text;
    this.noticeEl.classList.add('is-visible');
  }

  hideNotice(): void {
    this.noticeEl.classList.remove('is-visible');
  }

  // -------------------------------------------------------------------------

  private toggleExpanded(): void {
    this.expanded = !this.expanded;
    this.el.classList.toggle('is-expanded', this.expanded);
    this.expandBtn.textContent = this.expanded ? '收起' : '展开';
    this.applyHeight();
  }

  private syncDock(): void {
    this.setDock(this.deps.getSettings().panelDock);
  }

  private setDock(dock: 'bottom' | 'top'): void {
    this.dock = dock;
    this.el.classList.toggle('is-docked-top', dock === 'top');
    this.el.classList.toggle('is-docked-bottom', dock === 'bottom');
    const toTop = dock === 'bottom';
    const label = toTop ? '面板移到顶部' : '面板移到底部';
    this.dockBtn.textContent = toTop ? '⇧' : '⇩';
    this.dockBtn.setAttribute('aria-label', label);
    this.dockBtn.setAttribute('title', label);
  }

  private renderSettingsIfOpen(): void {
    if (this.settingsOpen) this.renderSettings();
  }

  // -------------------------------------------------------------------------
  // Panel height (drag handle + expand toggle)

  private viewportHeight(): number {
    return window.innerHeight || document.documentElement.clientHeight || 640;
  }

  private minPanelPx(): number {
    // Half of the previous 340px floor. Below the content's natural height the
    // panel scrolls internally, so every control stays reachable.
    return Math.min(170, Math.round(this.viewportHeight() * 0.425));
  }

  private maxPanelPx(): number {
    return Math.round(this.viewportHeight() * 0.92);
  }



  private setHeightPx(px: number): void {
    const h = Math.round(clamp(px, this.minPanelPx(), this.maxPanelPx()));
    this.el.style.height = `${h}px`;
  }

  private applyHeight(): void {
    const vh = this.viewportHeight();
    this.setHeightPx(this.expanded ? vh * 0.92 : this.ratio * vh);
  }

  private onWindowResize = (): void => {
    if (!this.isOpen() || this.dragPointerId !== null) return;
    this.applyHeight();
  };

  private onHandlePointerDown = (e: PointerEvent): void => {
    if (this.dragPointerId !== null) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    this.dragPointerId = e.pointerId;
    try {
      this.handleEl.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.dragStartY = e.clientY;
    this.dragStartHeight = this.el.getBoundingClientRect().height || this.ratio * this.viewportHeight();
    this.dragCurrentPx = this.dragStartHeight;
    if (this.expanded) {
      this.expanded = false;
      this.el.classList.remove('is-expanded');
      this.expandBtn.textContent = '展开';
    }
    this.handleEl.classList.add('is-resizing');
  };

  private onHandlePointerMove = (e: PointerEvent): void => {
    if (this.dragPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    // Bottom dock: pull the top handle up to grow. Top dock: pull the bottom
    // handle down to grow. In both cases the panel can be pulled all the way
    // shut (below the normal minimum) to dismiss it.
    const dy = this.dock === 'top' ? e.clientY - this.dragStartY : this.dragStartY - e.clientY;
    const px = Math.min(this.maxPanelPx(), Math.max(0, this.dragStartHeight + dy));
    this.dragCurrentPx = px;
    this.el.style.height = `${Math.round(px)}px`;
    // No snap-back zone: anything below the minimum height means "release to
    // close", so the panel never comes to rest in a clipped, unusable state.
    this.handleEl.classList.toggle('is-dismissing', px < this.minPanelPx());
  };

  private finishHandleDrag(e: PointerEvent, commit: boolean): void {
    if (this.dragPointerId !== e.pointerId) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      this.handleEl.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.dragPointerId = null;
    this.handleEl.classList.remove('is-resizing');
    this.handleEl.classList.remove('is-dismissing');
    const vh = this.viewportHeight();
    const px = this.dragCurrentPx;
    if (commit && px < this.minPanelPx()) {
      // Dragged below the minimum: close the panel and exit selection.
      this.deps.onClose();
      return;
    }
    if (commit) {
      // Only heights that fit all chrome can be saved; this also normalizes
      // rounding at the minimum boundary.
      const settled = clamp(px, this.minPanelPx(), this.maxPanelPx());
      this.ratio = clamp(settled / vh, 0.2, 0.95);
      this.deps.onPanelRatioChange(this.ratio);
    }
    this.applyHeight();
  }

  private onHandlePointerUp = (e: PointerEvent): void => {
    this.finishHandleDrag(e, true);
  };

  private onHandlePointerCancel = (e: PointerEvent): void => {
    this.finishHandleDrag(e, false);
  };

  destroy(): void {
    window.removeEventListener('resize', this.onWindowResize);
    window.removeEventListener('orientationchange', this.onWindowResize);
  }

  private toggleSettings(): void {
    this.settingsOpen = !this.settingsOpen;
    this.el.classList.toggle('is-settings', this.settingsOpen);
    if (this.settingsOpen) {
      this.closeChildrenChooser();
      this.exitTree();
      this.renderSettings();
    }
    this.renderTabs();
  }

  private setFormat(format: OutputFormat): void {
    this.format = format;
    if (this.settingsOpen) {
      this.settingsOpen = false;
      this.el.classList.remove('is-settings');
      this.settingsBtn.classList.remove('is-active');
    }
    this.exitTree();
    this.renderTabs();
    this.renderPreview();
  }

  // -------------------------------------------------------------------------
  // Parent / child quick navigation

  private selectParent(): void {
    if (!this.element) return;
    const parent = composedParent(this.element);
    if (parent) this.deps.onAncestorSelect(parent);
  }

  private onChildButton(): void {
    if (!this.element) return;
    const children = childElements(this.element);
    if (children.length === 0) return;
    if (children.length === 1) {
      this.deps.onAncestorSelect(children[0]);
      return;
    }
    if (this.childrenOpen) {
      this.closeChildrenChooser();
      return;
    }
    this.openChildrenChooser(children);
  }

  private openChildrenChooser(children: Element[]): void {
    this.childrenOpen = true;
    this.childrenBar.textContent = '';
    this.childrenBar.appendChild(h('span', 'pt-children-label', '选择子级：'));
    for (const child of children) {
      const full = childChipLabel(child);
      const chip = h('button', 'pt-child-chip', truncate(full, 26));
      chip.type = 'button';
      chip.setAttribute('title', full);
      chip.addEventListener('click', () => {
        this.deps.onAncestorSelect(child);
      });
      this.childrenBar.appendChild(chip);
    }
    this.childrenBar.classList.add('is-open');
    this.childrenBar.scrollLeft = 0;
  }

  private closeChildrenChooser(): void {
    if (!this.childrenOpen && this.childrenBar.childNodes.length === 0) return;
    this.childrenOpen = false;
    this.childrenBar.classList.remove('is-open');
    this.childrenBar.textContent = '';
  }

  // -------------------------------------------------------------------------
  // Descendant tree (for deeply nested markup)

  private collectDescendants(rootEl: Element): { items: { el: Element; depth: number }[]; capped: boolean } {
    const MAX = 400;
    const items: { el: Element; depth: number }[] = [];
    const stack: { el: Element; depth: number }[] = [];
    const pushChildren = (parent: Element, depth: number): void => {
      const kids = childElements(parent);
      for (let i = kids.length - 1; i >= 0; i--) stack.push({ el: kids[i], depth });
    };
    pushChildren(rootEl, 0);
    while (stack.length > 0) {
      if (items.length >= MAX) return { items, capped: true };
      const item = stack.pop();
      if (!item) break;
      items.push(item);
      pushChildren(item.el, item.depth + 1);
    }
    return { items, capped: false };
  }

  private toggleTree(): void {
    if (!this.element) return;
    if (this.treeOpen) {
      this.closeTreeView();
      return;
    }
    if (childElements(this.element).length === 0) return;
    if (this.settingsOpen) {
      this.settingsOpen = false;
      this.el.classList.remove('is-settings');
      this.settingsBtn.classList.remove('is-active');
    }
    this.closeChildrenChooser();
    this.treeOpen = true;
    this.renderTree();
    this.previewEl.classList.add('is-tree');
    this.treeBtn.classList.add('is-active');
    this.previewEl.scrollTop = 0;
  }

  private exitTree(): void {
    if (!this.treeOpen) return;
    this.treeOpen = false;
    this.treeBtn.classList.remove('is-active');
    this.previewEl.classList.remove('is-tree');
  }

  private closeTreeView(): void {
    this.exitTree();
    this.renderPreview();
  }

  private renderTree(): void {
    this.treeEl.textContent = '';
    const rootEl = this.element;
    if (!rootEl) return;
    const { items, capped } = this.collectDescendants(rootEl);

    const head = h('div', 'pt-tree-head');
    head.appendChild(h('span', 'pt-tree-title', `后代元素（${items.length}${capped ? '+' : ''}）`));
    const closeBtn = h('button', 'pt-mini-btn pt-tree-close', '关闭');
    closeBtn.type = 'button';
    closeBtn.setAttribute('aria-label', '关闭后代元素列表');
    closeBtn.addEventListener('click', () => this.closeTreeView());
    head.appendChild(closeBtn);
    this.treeEl.appendChild(head);

    for (const item of items) {
      const full = childChipLabel(item.el);
      const row = h('button', 'pt-tree-row');
      row.type = 'button';
      row.setAttribute('title', full);
      const indent = h('span', 'pt-tree-indent');
      indent.style.width = `${Math.min(item.depth, 7) * 12}px`;
      row.appendChild(indent);
      row.appendChild(h('span', 'pt-tree-label', truncate(full, 120)));
      row.addEventListener('click', () => this.deps.onAncestorSelect(item.el));
      this.treeEl.appendChild(row);
    }

    if (capped) {
      this.treeEl.appendChild(
        h('div', 'pt-tree-note', '仅显示前 400 个后代；可以先用「子级」逐层进入，再查看更深的节点。'),
      );
    }
  }

  private scheduleCrumbsScroll(): void {
    window.requestAnimationFrame(() => {
      if (!this.isOpen()) return;
      // Keep the current element visible even in very deep ancestor chains.
      this.crumbsEl.scrollLeft = this.crumbsEl.scrollWidth;
    });
  }

  private renderTabs(): void {
    const showFormat = !this.settingsOpen;
    this.quickTab.classList.toggle('is-active', showFormat && this.format === 'quick');
    this.textTab.classList.toggle('is-active', showFormat && this.format === 'text');
    this.jsonTab.classList.toggle('is-active', showFormat && this.format === 'json');
    this.settingsBtn.classList.toggle('is-active', this.settingsOpen);
    this.copyBtn.textContent =
      this.format === 'json' ? '复制 JSON' : this.format === 'text' ? '复制文本' : '复制完整文本';
  }

  /** Full text or JSON for the current snapshot (the quick tab copies full text too). */
  private previewText(): string | null {
    if (!this.snapshot) return null;
    if (this.format === 'json') return JSON.stringify(this.snapshot, null, 2);
    return serializeText(this.snapshot);
  }

  private renderPreview(): void {
    this.previewEl.classList.toggle('is-quick', this.format === 'quick');
    this.previewEl.classList.toggle('is-text', this.format === 'text');
    this.previewEl.classList.toggle('is-json', this.format === 'json');
    this.previewEl.classList.toggle('is-tree', this.treeOpen);
    if (this.format === 'quick') {
      this.renderQuick();
    } else {
      const text = this.previewText();
      this.preEl.textContent = text === null ? '' : text;
    }
    this.previewEl.scrollTop = 0;
  }

  /** One-tap copy rows: tag, common attributes and a text snippet. */
  private renderQuick(): void {
    this.quickEl.textContent = '';
    const el = this.element;
    const snap = this.snapshot;
    if (!el || !snap) return;
    const hasChildren = childElements(el).length > 0;
    const fields: { key: string; value: string; note?: string }[] = [
      { key: 'tag', value: el.localName },
      { key: 'tagHtml', value: shallowOuterHtml(el, hasChildren), note: hasChildren ? '含子标签' : undefined },
    ];
    for (const attr of QUICK_ATTRS) {
      const value = el.getAttribute(attr);
      if (value !== null && value.trim() !== '') fields.push({ key: attr, value });
    }
    if (snap.element.text) fields.push({ key: 'text', value: snap.element.text });

    for (const field of fields) {
      const row = h('button', 'pt-quick-item');
      row.type = 'button';
      row.setAttribute('data-pt-key', field.key);
      row.setAttribute('title', field.value);
      const label = field.key === 'tagHtml' ? '完整标签' : field.key;
      row.appendChild(h('span', 'pt-quick-key', label));
      row.appendChild(h('span', 'pt-quick-val', field.value));
      if (field.note) row.appendChild(h('span', 'pt-quick-note', field.note));
      row.appendChild(h('span', 'pt-quick-copy', '复制'));
      row.addEventListener('click', () => this.doCopy(field.value, `已复制 ${label}`));
      this.quickEl.appendChild(row);
    }
  }

  private renderCrumbs(chain: Element[], current: Element): void {
    this.crumbsEl.textContent = '';
    for (let i = 0; i < chain.length; i++) {
      if (i > 0) this.crumbsEl.appendChild(h('span', 'pt-crumb-sep', '›'));
      const anc = chain[i];
      const isCurrent = anc === current;
      const label = truncate(crumbLabel(anc), 26);
      const btn = h('button', isCurrent ? 'pt-crumb is-current' : 'pt-crumb', label);
      btn.type = 'button';
      btn.setAttribute('title', crumbLabel(anc));
      if (!isCurrent) {
        btn.addEventListener('click', () => this.deps.onAncestorSelect(anc));
      }
      this.crumbsEl.appendChild(btn);
    }
    this.crumbsEl.scrollLeft = this.crumbsEl.scrollWidth;
  }

  private doCopy(text: string, okMessage: string): void {
    void copyText(text).then((ok) => {
      if (ok) {
        this.deps.toast.show(okMessage);
      } else {
        this.deps.toast.show('自动复制失败，请手动复制');
        this.deps.fallback.show(text);
      }
    });
  }

  // -------------------------------------------------------------------------
  // Settings view

  private renderSettings(): void {
    const s = this.deps.getSettings();
    const box = this.settingsEl;
    box.textContent = '';

    const detailSeg = this.segmented(
      ['简洁', '完整'],
      s.detail === 'compact' ? 0 : 1,
      (index) => {
        this.deps.updateSettings({ detail: index === 0 ? 'compact' : 'full' });
        this.renderSettings();
      },
    );
    box.appendChild(
      this.setRow('输出档位', '简洁档省略默认值，适合直接粘给模型；完整档输出全部白名单字段。', detailSeg),
    );

    const dockSeg = this.segmented(
      ['底部', '顶部'],
      s.panelDock === 'top' ? 1 : 0,
      (index) => {
        this.deps.updateSettings({ panelDock: index === 0 ? 'bottom' : 'top' });
        this.renderSettings();
      },
    );
    box.appendChild(
      this.setRow('面板位置', '底部抽屉或顶部抽屉。查看页脚、底部标签栏时可在标题栏切到顶部。', dockSeg),
    );

    box.appendChild(
      this.setRow(
        'HTML 片段',
        '附带 outerHTML 摘要（200 字符以内）。',
        this.toggleSwitch(s.includeHtml, (on) => {
          this.deps.updateSettings({ includeHtml: on });
          this.renderSettings();
        }),
      ),
    );

    box.appendChild(
      this.setRow(
        'URL 去掉参数',
        '隐藏 ?query 与 #hash，避免把 token 粘给模型。',
        this.toggleSwitch(s.stripUrlQuery, (on) => {
          this.deps.updateSettings({ stripUrlQuery: on });
          this.renderSettings();
        }),
      ),
    );

    box.appendChild(
      this.setRow(
        '盒模型高亮层',
        '选中时显示 margin / border / padding / content 色块。',
        this.toggleSwitch(s.showBoxModel, (on) => {
          this.deps.updateSettings({ showBoxModel: on });
          this.renderSettings();
        }),
      ),
    );

    box.appendChild(
      this.setRow(
        '悬浮球',
        '隐藏后可通过 Via 脚本菜单「显示/隐藏悬浮球」重新显示。',
        this.toggleSwitch(s.fabVisible, (on) => {
          this.deps.updateSettings({ fabVisible: on });
          this.renderSettings();
        }),
      ),
    );

    const opacityPct = Math.round(s.fabCollapsedOpacity * 100);
    box.appendChild(
      this.setRow(
        '收起透明度',
        '贴边收起时的不透明度，数值越低越透明（默认 55%）。',
        this.rangeSetting(20, 100, 5, opacityPct, (v) => `${v}%`, '收起透明度', (v) => {
          this.deps.updateSettings({ fabCollapsedOpacity: v / 100 });
        }),
      ),
    );

    const collapseSec = s.fabAutoCollapseMs / 1000;
    box.appendChild(
      this.setRow(
        '自动收起时间',
        '悬浮球展开后闲置多久自动收回贴边（默认 2.5 秒）。',
        this.rangeSetting(0.5, 15, 0.5, collapseSec, (v) => `${v.toFixed(1)} 秒`, '自动收起时间', (v) => {
          this.deps.updateSettings({ fabAutoCollapseMs: Math.round(v * 1000) });
        }),
      ),
    );

    const disabled = s.disabledSites.indexOf(siteKey()) >= 0;
    const siteBtn = h(
      'button',
      'pt-set-action-btn' + (disabled ? '' : ' pt-set-action-btn--danger'),
      disabled ? '启用' : '停用',
    );
    siteBtn.type = 'button';
    siteBtn.addEventListener('click', () => this.deps.onDisableSite());
    box.appendChild(
      this.setRow('当前站点', '停用后本页不再显示悬浮球；之后可通过脚本菜单「元素选择」或「显示/隐藏悬浮球」在本站重新启用。', siteBtn),
    );

    const resetBtn = h('button', 'pt-set-action-btn', '重置位置');
    resetBtn.type = 'button';
    resetBtn.addEventListener('click', () => {
      this.deps.onResetFab();
      this.deps.toast.show('悬浮球位置已重置');
      this.renderSettings();
    });
    box.appendChild(this.setRow('悬浮球位置', '拖到别处后可以恢复默认位置。', resetBtn));

    const tip = h(
      'div',
      'pt-set-desc',
      '提示：面板打开后页面仍可正常滚动，高亮会跟随元素；滚动出视口后可使用「定位」。',
    );
    tip.style.padding = '10px 0 2px';
    box.appendChild(tip);
  }

  private setRow(title: string, desc: string, control: HTMLElement): HTMLElement {
    const row = h('div', 'pt-set-row');
    const label = h('div', 'pt-set-label');
    label.appendChild(h('div', 'pt-set-title', title));
    label.appendChild(h('div', 'pt-set-desc', desc));
    row.appendChild(label);
    row.appendChild(control);
    return row;
  }

  private segmented(labels: string[], activeIndex: number, onPick: (index: number) => void): HTMLElement {
    const wrap = h('div', 'pt-seg');
    labels.forEach((label, index) => {
      const btn = h('button', index === activeIndex ? 'is-active' : '', label);
      btn.type = 'button';
      btn.addEventListener('click', () => onPick(index));
      wrap.appendChild(btn);
    });
    return wrap;
  }

  private rangeSetting(
    min: number,
    max: number,
    step: number,
    value: number,
    format: (value: number) => string,
    label: string,
    onInput: (value: number) => void,
  ): HTMLElement {
    const wrap = h('div', 'pt-set-range');
    const input = document.createElement('input');
    input.type = 'range';
    input.className = 'pt-range';
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.setAttribute('aria-label', label);
    const out = h('span', 'pt-set-range-val', format(value));
    input.addEventListener('input', () => {
      const next = Number(input.value);
      if (!isFinite(next)) return;
      out.textContent = format(next);
      onInput(next);
    });
    wrap.appendChild(input);
    wrap.appendChild(out);
    return wrap;
  }

  private toggleSwitch(on: boolean, onChange: (next: boolean) => void): HTMLElement {
    const btn = h('button', on ? 'pt-switch is-on' : 'pt-switch');
    btn.type = 'button';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    btn.addEventListener('click', () => onChange(!on));
    return btn;
  }
}
