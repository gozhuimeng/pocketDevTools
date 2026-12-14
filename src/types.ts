export type DetailLevel = 'compact' | 'full';
export type OutputFormat = 'text' | 'json';

export interface Settings {
  detail: DetailLevel;
  includeHtml: boolean;
  stripUrlQuery: boolean;
  showBoxModel: boolean;
  fabVisible: boolean;
  lastFormat: OutputFormat;
  disabledSites: string[];
  fab: { side: 'left' | 'right'; yRatio: number };
}

export const DEFAULT_SETTINGS: Settings = {
  detail: 'compact',
  includeHtml: true,
  stripUrlQuery: true,
  showBoxModel: true,
  fabVisible: true,
  lastFormat: 'text',
  disabledSites: [],
  fab: { side: 'right', yRatio: 0.62 },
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
