import type { ElementSnapshot, OutputFormat, Settings } from '../types';
import { serializeText } from '../core/serialize';
import { crumbLabel } from '../core/selector';
import { copyText } from '../shared/clipboard';
import { siteKey } from '../shared/storage';
import { clamp, h, truncate } from '../shared/util';
import type { ClipboardFallback } from './fallback';
import type { Toast } from './toast';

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
  private expandBtn: HTMLButtonElement;
  private closeBtn: HTMLButtonElement;
  private selectorEl: HTMLElement;
  private copySelBtn: HTMLButtonElement;
  private crumbsEl: HTMLDivElement;
  private noticeEl: HTMLDivElement;
  private textTab: HTMLButtonElement;
  private jsonTab: HTMLButtonElement;
  private settingsBtn: HTMLButtonElement;
  private previewEl: HTMLDivElement;
  private preEl: HTMLPreElement;
  private settingsEl: HTMLDivElement;
  private copyBtn: HTMLButtonElement;
  private reselectBtn: HTMLButtonElement;
  private locateBtn: HTMLButtonElement;

  private snapshot: ElementSnapshot | null = null;
  private format: OutputFormat = 'text';
  private expanded = false;
  private settingsOpen = false;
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

    // --- header ---
    const head = h('div', 'pt-panel-head');
    this.handleEl = h('div', 'pt-resize-handle');
    this.handleEl.setAttribute('role', 'separator');
    this.handleEl.setAttribute('aria-label', '拖动调整面板高度');
    this.handleEl.setAttribute('aria-orientation', 'horizontal');
    this.handleEl.appendChild(h('div', 'pt-grabber'));
    head.appendChild(this.handleEl);
    const titleRow = h('div', 'pt-title-row');
    this.tagEl = h('span', 'pt-tag', '<element>');
    this.badgeVerified = h('span', 'pt-badge', '唯一');
    this.badgeShadow = h('span', 'pt-badge pt-badge--shadow', 'Shadow DOM');
    this.badgeShadow.style.display = 'none';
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

    this.crumbsEl = h('div', 'pt-crumbs');
    head.appendChild(this.crumbsEl);
    this.el.appendChild(head);

    this.noticeEl = h('div', 'pt-notice');
    this.el.appendChild(this.noticeEl);

    // --- tabs ---
    const tabs = h('div', 'pt-tabs');
    this.textTab = h('button', 'pt-tab is-active', '文本');
    this.textTab.type = 'button';
    this.jsonTab = h('button', 'pt-tab', 'JSON');
    this.jsonTab.type = 'button';
    this.settingsBtn = h('button', 'pt-tab pt-tab-settings', '设置');
    this.settingsBtn.type = 'button';
    tabs.appendChild(this.textTab);
    tabs.appendChild(this.jsonTab);
    tabs.appendChild(this.settingsBtn);
    this.el.appendChild(tabs);

    // --- preview ---
    this.previewEl = h('div', 'pt-preview');
    this.preEl = h('pre', 'pt-pre');
    this.previewEl.appendChild(this.preEl);
    this.el.appendChild(this.previewEl);

    // --- settings ---
    this.settingsEl = h('div', 'pt-settings');
    this.el.appendChild(this.settingsEl);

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
    this.el.appendChild(actions);

    deps.root.appendChild(this.el);

    // --- events ---
    this.closeBtn.addEventListener('click', () => this.deps.onClose());
    this.expandBtn.addEventListener('click', () => this.toggleExpanded());
    this.copySelBtn.addEventListener('click', () => {
      if (!this.snapshot) return;
      this.doCopy(this.snapshot.element.selector, '已复制选择器');
    });
    this.copyBtn.addEventListener('click', () => {
      const text = this.previewText();
      if (text === null) return;
      this.doCopy(text, this.format === 'json' ? '已复制 JSON' : '已复制文本');
    });
    this.reselectBtn.addEventListener('click', () => this.deps.onReselect());
    this.locateBtn.addEventListener('click', () => this.deps.onLocate());
    this.textTab.addEventListener('click', () => this.setFormat('text', true));
    this.jsonTab.addEventListener('click', () => this.setFormat('json', true));
    this.settingsBtn.addEventListener('click', () => this.toggleSettings());
    this.handleEl.addEventListener('pointerdown', this.onHandlePointerDown);
    this.handleEl.addEventListener('pointermove', this.onHandlePointerMove);
    this.handleEl.addEventListener('pointerup', this.onHandlePointerUp);
    this.handleEl.addEventListener('pointercancel', this.onHandlePointerCancel);
    window.addEventListener('resize', this.onWindowResize, { passive: true });
    window.addEventListener('orientationchange', this.onWindowResize, { passive: true });
  }

  isOpen(): boolean {
    return this.el.classList.contains('is-open');
  }

  isSettingsOpen(): boolean {
    return this.settingsOpen;
  }

  show(snapshot: ElementSnapshot, element: Element, chain: Element[]): void {
    const settings = this.deps.getSettings();
    this.format = settings.lastFormat;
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
  }

  update(snapshot: ElementSnapshot, element: Element, chain: Element[]): void {
    this.snapshot = snapshot;
    const e = snapshot.element;

    this.tagEl.textContent = `<${e.tag}>`;
    this.tagEl.setAttribute('title', `<${e.tag}>`);
    this.badgeVerified.textContent = e.selectorVerified ? '唯一' : '未验证唯一';
    this.badgeVerified.classList.toggle('pt-badge--warn', !e.selectorVerified);
    this.badgeShadow.style.display = e.inShadowRoot ? '' : 'none';
    this.selectorEl.textContent = e.selector;
    this.selectorEl.scrollLeft = 0;

    this.renderCrumbs(chain, element);
    this.renderTabs();
    this.renderPreview();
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

  // -------------------------------------------------------------------------
  // Panel height (drag handle + expand toggle)

  private viewportHeight(): number {
    return window.innerHeight || document.documentElement.clientHeight || 640;
  }

  private minPanelPx(): number {
    return Math.min(280, Math.round(this.viewportHeight() * 0.6));
  }

  private maxPanelPx(): number {
    return Math.round(this.viewportHeight() * 0.92);
  }

  /** Dragging the handle below this height and releasing closes the panel. */
  private dismissThresholdPx(): number {
    return Math.max(72, Math.min(140, Math.round(this.viewportHeight() * 0.16)));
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
    const dy = this.dragStartY - e.clientY;
    // Follow the finger all the way down (below the normal minimum) so the
    // user can "pull the drawer away" to dismiss it.
    const px = Math.min(this.maxPanelPx(), Math.max(0, this.dragStartHeight + dy));
    this.dragCurrentPx = px;
    this.el.style.height = `${Math.round(px)}px`;
    this.handleEl.classList.toggle('is-dismissing', px < this.dismissThresholdPx());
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
    if (commit && px < this.dismissThresholdPx()) {
      // Pulled down far enough: close the panel and exit selection.
      this.deps.onClose();
      return;
    }
    if (commit) {
      // Snap to the allowed range first so the persisted ratio matches the
      // height the panel actually settles at.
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
    this.settingsBtn.classList.toggle('is-active', this.settingsOpen);
    if (this.settingsOpen) this.renderSettings();
  }

  private setFormat(format: OutputFormat, persist: boolean): void {
    this.format = format;
    if (this.settingsOpen) {
      this.settingsOpen = false;
      this.el.classList.remove('is-settings');
      this.settingsBtn.classList.remove('is-active');
    }
    this.renderTabs();
    this.renderPreview();
    if (persist) this.deps.updateSettings({ lastFormat: format });
  }

  private renderTabs(): void {
    this.textTab.classList.toggle('is-active', this.format === 'text');
    this.jsonTab.classList.toggle('is-active', this.format === 'json');
    this.copyBtn.textContent = this.format === 'json' ? '复制 JSON' : '复制文本';
  }

  private previewText(): string | null {
    if (!this.snapshot) return null;
    if (this.format === 'json') return JSON.stringify(this.snapshot, null, 2);
    return serializeText(this.snapshot);
  }

  private renderPreview(): void {
    const text = this.previewText();
    this.preEl.textContent = text === null ? '' : text;
    this.previewEl.scrollTop = 0;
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

  private toggleSwitch(on: boolean, onChange: (next: boolean) => void): HTMLElement {
    const btn = h('button', on ? 'pt-switch is-on' : 'pt-switch');
    btn.type = 'button';
    btn.setAttribute('role', 'switch');
    btn.setAttribute('aria-checked', on ? 'true' : 'false');
    btn.addEventListener('click', () => onChange(!on));
    return btn;
  }
}
