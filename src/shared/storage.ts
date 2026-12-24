import { DEFAULT_SETTINGS, type Settings } from '../types';

// Via's GM storage is shared between all scripts, so every key is namespaced.
const PREFIX = 'pocket-devtools:';
const SETTINGS_KEY = PREFIX + 'settings';

function readRaw(key: string): unknown {
  try {
    if (typeof GM_getValue === 'function') {
      const v = GM_getValue(key, undefined);
      if (v !== undefined && v !== null) return v;
    }
  } catch {
    /* ignore */
  }
  try {
    const raw = window.localStorage.getItem(key);
    return raw === null ? undefined : raw;
  } catch {
    return undefined;
  }
}

function writeRaw(key: string, value: unknown): void {
  try {
    if (typeof GM_setValue === 'function') {
      GM_setValue(key, value);
      return;
    }
  } catch {
    /* ignore */
  }
  try {
    window.localStorage.setItem(key, String(value));
  } catch {
    /* ignore */
  }
}

function readJson<T>(key: string, fallback: T): T {
  const raw = readRaw(key);
  if (typeof raw === 'string') {
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }
  if (raw && typeof raw === 'object') return raw as T;
  return fallback;
}

function sanitizeSettings(input: Partial<Settings>): Settings {
  const base = DEFAULT_SETTINGS;
  const fab = { ...base.fab, ...(input.fab || {}) };
  return {
    detail: input.detail === 'full' ? 'full' : 'compact',
    includeHtml: input.includeHtml !== false,
    stripUrlQuery: input.stripUrlQuery !== false,
    showBoxModel: input.showBoxModel !== false,
    fabVisible: input.fabVisible !== false,
    fabCollapsedOpacity:
      typeof input.fabCollapsedOpacity === 'number' && isFinite(input.fabCollapsedOpacity)
        ? Math.min(1, Math.max(0.2, input.fabCollapsedOpacity))
        : base.fabCollapsedOpacity,
    fabAutoCollapseMs:
      typeof input.fabAutoCollapseMs === 'number' && isFinite(input.fabAutoCollapseMs)
        ? Math.min(15000, Math.max(500, Math.round(input.fabAutoCollapseMs)))
        : base.fabAutoCollapseMs,
    disabledSites: Array.isArray(input.disabledSites)
      ? input.disabledSites.filter((s): s is string => typeof s === 'string')
      : [],
    fab: {
      side: fab.side === 'left' ? 'left' : 'right',
      yRatio: typeof fab.yRatio === 'number' && isFinite(fab.yRatio) ? Math.min(0.96, Math.max(0.04, fab.yRatio)) : base.fab.yRatio,
    },
    panelRatio:
      typeof input.panelRatio === 'number' && isFinite(input.panelRatio)
        ? Math.min(0.95, Math.max(0.2, input.panelRatio))
        : base.panelRatio,
    panelDock: input.panelDock === 'top' ? 'top' : 'bottom',
  };
}

export function loadSettings(): Settings {
  return sanitizeSettings(readJson<Partial<Settings>>(SETTINGS_KEY, {}));
}

export function saveSettings(settings: Settings): void {
  writeRaw(SETTINGS_KEY, JSON.stringify(settings));
}

/** Stable per-site key: origin, or protocol+host for opaque origins. */
export function siteKey(): string {
  const origin = location.origin;
  if (origin && origin !== 'null') return origin;
  return `${location.protocol}//${location.host}`;
}
