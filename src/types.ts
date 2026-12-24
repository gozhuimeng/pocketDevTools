export type DetailLevel = 'compact' | 'full';
export type OutputFormat = 'quick' | 'text' | 'json';

export interface Settings {
  detail: DetailLevel;
  includeHtml: boolean;
  stripUrlQuery: boolean;
  showBoxModel: boolean;
  fabVisible: boolean;
  /** Opacity of the collapsed floating-button handle (0.2 - 1). */
  fabCollapsedOpacity: number;
  /** Idle milliseconds before an expanded floating button collapses (500 - 15000). */
  fabAutoCollapseMs: number;
  disabledSites: string[];
  fab: { side: 'left' | 'right'; yRatio: number };
  /** Panel height as a ratio of the viewport height (0.2 - 0.95). */
  panelRatio: number;
  /** Which edge the info panel is attached to. */
  panelDock: 'bottom' | 'top';
}

export const DEFAULT_SETTINGS: Settings = {
  detail: 'compact',
  includeHtml: true,
  stripUrlQuery: true,
  showBoxModel: true,
  fabVisible: true,
  fabCollapsedOpacity: 0.55,
  fabAutoCollapseMs: 2500,
  disabledSites: [],
  fab: { side: 'right', yRatio: 0.62 },
  panelRatio: 0.55,
  panelDock: 'bottom',
};

export interface BoxSides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ElementSnapshot {
  url: string;
  title: string;
  viewport: {
    width: number;
    height: number;
    dpr: number;
    scrollX: number;
    scrollY: number;
  };
  element: {
    tag: string;
    selector: string;
    selectorType: 'id' | 'attribute' | 'class' | 'path' | 'shadow';
    selectorVerified: boolean;
    inShadowRoot: boolean;
    text: string;
    html: string;
    childCount: number;
    depth: number;
    rect: Rect;
    box: {
      content: { width: number; height: number };
      padding: BoxSides;
      border: BoxSides;
      margin: BoxSides;
    };
    styles: Record<string, string>;
  };
}
