import { DEFAULT_SETTINGS, type Settings } from './types';
import { buildSnapshot } from './core/serialize';
import { getAncestorChain } from './core/selector';
import { loadSettings, saveSettings, siteKey } from './shared/storage';
import { createHost, type UiHost } from './ui/host';
import { Fab } from './ui/fab';
import { Highlighter } from './ui/highlighter';
import { Picker } from './ui/picker';
import { Panel } from './ui/panel';
import { Toast } from './ui/toast';
import { ClipboardFallback } from './ui/fallback';

class PocketDevToolsApp {
  private settings: Settings;
  private host: UiHost | null = null;
  private fab: Fab | null = null;
  private highlighter: Highlighter | null = null;
  private picker: Picker | null = null;
  private panel: Panel | null = null;
  private toast: Toast | null = null;
  private fallback: ClipboardFallback | null = null;
  private selected: Element | null = null;

  constructor() {
    this.settings = loadSettings();
  }

  start(): void {
    this.registerMenu();
    if (this.isSiteDisabled()) return;
    this.mountUi();
  }

  // -------------------------------------------------------------------------
  // Script menu (Via cannot unregister menu commands, so keep them stable)

  private registerMenu(): void {
    if (typeof GM_registerMenuCommand !== 'function') return;
    try {
      GM_registerMenuCommand('元素选择：开始 / 退出', () => this.onMenuPick());
      GM_registerMenuCommand('显示 / 隐藏悬浮球', () => this.onMenuToggleFab());
    } catch {
      /* ignore */
    }
  }

  private onMenuPick(): void {
    if (this.isSiteDisabled()) {
      this.enableCurrentSite();
      this.mountUi();
      this.toast?.show('已在本站重新启用');
    }
    if (!this.host) this.mountUi();
    if (this.picker?.isActive) this.exitPicking();
    else this.startPicking();
  }

  private onMenuToggleFab(): void {
    if (this.isSiteDisabled()) {
      this.enableCurrentSite();
      this.settings.fabVisible = true;
      saveSettings(this.settings);
      this.mountUi();
      this.syncFabVisibility();
      this.toast?.show('已在本站重新启用');
      return;
    }
    if (!this.host) this.mountUi();
    this.applySettings({ fabVisible: !this.settings.fabVisible });
    this.toast?.show(
      this.settings.fabVisible ? '已显示悬浮球' : '已隐藏悬浮球，可通过脚本菜单重新显示',
    );
  }

  // -------------------------------------------------------------------------
  // Mount / teardown

  private mountUi(): void {
    if (this.host) return;
    const host = createHost();
    this.host = host;
    const root = host.root;

    this.toast = new Toast(root);
    this.fallback = new ClipboardFallback(root);
    this.highlighter = new Highlighter(root, () => this.onElementGone());
    this.highlighter.setShowBoxModel(this.settings.showBoxModel);

    this.picker = new Picker({
      root,
      hitTest: (x, y) => this.hitTest(x, y),
      onHover: (el) => {
        if (el) this.highlighter?.show(el);
        else this.highlighter?.hide();
      },
      onPick: (el) => this.onPick(el),
      onExit: () => this.exitPicking(),
    });

    this.panel = new Panel({
      root,
      toast: this.toast,
      fallback: this.fallback,
      getSettings: () => this.settings,
      updateSettings: (patch) => this.applySettings(patch),
      onReselect: () => this.reselect(),
      onClose: () => this.closePanel(),
      onAncestorSelect: (el) => this.selectAncestor(el),
      onLocate: () => this.locateSelected(),
      onDisableSite: () => this.disableCurrentSite(),
      onResetFab: () => this.resetFabPosition(),
      onPanelRatioChange: (ratio) => {
        this.settings.panelRatio = ratio;
        saveSettings(this.settings);
      },
    });

    this.fab = new Fab({
      root,
      initial: this.settings.fab,
      collapsedOpacity: this.settings.fabCollapsedOpacity,
      collapseDelayMs: this.settings.fabAutoCollapseMs,
      onActivate: () => this.startPicking(),
      onMove: (pos) => {
        this.settings.fab = pos;
        saveSettings(this.settings);
      },
    });

    this.syncFabVisibility();
  }

  private teardownUi(): void {
    this.picker?.exit();
    this.panel?.destroy();
    this.fab?.destroy();
    this.highlighter?.destroy();
    this.host?.destroy();
    this.host = null;
    this.fab = null;
    this.highlighter = null;
    this.picker = null;
    this.panel = null;
    this.toast = null;
    this.fallback = null;
    this.selected = null;
  }

  // -------------------------------------------------------------------------
  // Picking flow

  private startPicking(): void {
    if (!this.host || !this.picker) this.mountUi();
    if (!this.picker) return;
    this.fallback?.hide();
    if (this.panel?.isOpen()) this.panel.close();
    this.highlighter?.hide();
    this.selected = null;
    this.picker.enter();
    this.syncFabVisibility();
  }

  private exitPicking(): void {
    this.picker?.exit();
    this.syncFabVisibility();
  }

  private hitTest(x: number, y: number): Element | null {
    let el: Element | null = document.elementFromPoint(x, y);
    let guard = 0;
    while (el && guard++ < 20) {
      const sr = el.shadowRoot;
      if (!sr) break;
      let inner: Element | null = null;
      try {
        inner = sr.elementFromPoint(x, y);
      } catch {
        inner = null;
      }
      if (!inner || inner === el) break;
      el = inner;
    }
    if (el && this.host && (el === this.host.outer || this.host.outer.contains(el))) return null;
    return el;
  }

  private onPick(el: Element): void {
    this.picker?.exit();
    this.selected = el;
    this.highlighter?.show(el);
    if (!this.panel) return;
    const snapshot = buildSnapshot(el, this.settings);
    const chain = getAncestorChain(el);
    this.panel.show(snapshot, el, chain);
    this.highlighter?.updateNow();
    this.syncFabVisibility();
  }

  private selectAncestor(el: Element): void {
    if (!this.panel || !this.highlighter) return;
    this.selected = el;
    this.highlighter.show(el);
    const snapshot = buildSnapshot(el, this.settings);
    const chain = getAncestorChain(el);
    this.panel.update(snapshot, el, chain);
  }

  private onElementGone(): void {
    if (this.panel?.isOpen()) {
      this.panel.showNotice('元素已不在页面中（可能被页面动态移除或替换）');
    }
  }

  private locateSelected(): void {
    const el = this.selected;
    if (!el) return;
    if (!el.isConnected) {
      this.panel?.showNotice('元素已不在页面中，无法定位');
      return;
    }
    try {
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'smooth' });
    } catch {
      el.scrollIntoView();
    }
    this.highlighter?.refresh();
  }

  private reselect(): void {
    this.panel?.close();
    this.highlighter?.hide();
    this.selected = null;
    this.startPicking();
  }

  private closePanel(): void {
    this.panel?.close();
    this.highlighter?.hide();
    this.selected = null;
    this.syncFabVisibility();
  }

  private syncFabVisibility(): void {
    if (!this.fab) return;
    const show =
      this.settings.fabVisible && !(this.picker?.isActive) && !(this.panel?.isOpen());
    this.fab.setVisible(show);
  }

  // -------------------------------------------------------------------------
  // Settings & site switches

  private applySettings(patch: Partial<Settings>): void {
    this.settings = {
      ...this.settings,
      ...patch,
      fab: patch.fab ? { ...this.settings.fab, ...patch.fab } : this.settings.fab,
    };
    saveSettings(this.settings);
    this.highlighter?.setShowBoxModel(this.settings.showBoxModel);
    this.fab?.setCollapsedOpacity(this.settings.fabCollapsedOpacity);
    this.fab?.setCollapseDelay(this.settings.fabAutoCollapseMs);
    this.syncFabVisibility();
    const affectsPanel =
      'detail' in patch ||
      'includeHtml' in patch ||
      'stripUrlQuery' in patch ||
      'showBoxModel' in patch ||
      'panelDock' in patch;
    if (
      affectsPanel &&
      this.selected &&
      this.selected.isConnected &&
      this.panel?.isOpen()
    ) {
      const snapshot = buildSnapshot(this.selected, this.settings);
      const chain = getAncestorChain(this.selected);
      this.panel.update(snapshot, this.selected, chain);
    }
  }

  private resetFabPosition(): void {
    this.settings.fab = { side: 'right', yRatio: DEFAULT_SETTINGS.fab.yRatio };
    saveSettings(this.settings);
    this.fab?.setPosition(this.settings.fab);
  }

  private disableCurrentSite(): void {
    const key = siteKey();
    if (this.settings.disabledSites.indexOf(key) < 0) {
      this.settings.disabledSites = this.settings.disabledSites.concat([key]);
      saveSettings(this.settings);
    }
    this.toast?.show('已在当前站点停用，可通过脚本菜单重新启用');
    window.setTimeout(() => {
      if (this.isSiteDisabled()) this.teardownUi();
    }, 1000);
  }

  private enableCurrentSite(): void {
    const key = siteKey();
    this.settings.disabledSites = this.settings.disabledSites.filter((s) => s !== key);
    saveSettings(this.settings);
  }

  private isSiteDisabled(): boolean {
    return this.settings.disabledSites.indexOf(siteKey()) >= 0;
  }
}

(function main(): void {
  if (!document.documentElement) return;
  try {
    const app = new PocketDevToolsApp();
    app.start();
  } catch (err) {
    // Never break the host page.
    try {
      console.warn('[Pocket DevTools] init failed:', err);
    } catch {
      /* ignore */
    }
  }
})();
