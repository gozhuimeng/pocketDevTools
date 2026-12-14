import type { BoxSides } from '../types';
import { clamp, round2, truncate } from '../shared/util';

export interface BoxInfo {
  content: { width: number; height: number };
  padding: BoxSides;
  border: BoxSides;
  margin: BoxSides;
}

export interface StyleReadResult {
  styles: Record<string, string>;
  box: BoxInfo;
}

/** Text output groups; every key here is part of the computed-style whitelist. */
export const STYLE_GROUPS: { name: string; keys: string[] }[] = [
  {
    name: 'layout',
    keys: [
      'display', 'position', 'top', 'right', 'bottom', 'left', 'zIndex', 'float', 'boxSizing',
      'overflowX', 'overflowY', 'flexDirection', 'flexWrap', 'justifyContent', 'alignItems',
      'alignSelf', 'gap', 'gridTemplateColumns', 'gridTemplateRows', 'order', 'verticalAlign',
      'aspectRatio',
    ],
  },
  {
    name: 'paint',
    keys: [
      'color', 'backgroundColor', 'backgroundImage', 'opacity', 'visibility', 'borderRadius',
      'borderStyle', 'borderColor', 'boxShadow', 'transform', 'filter', 'clipPath',
      'mixBlendMode', 'objectFit', 'listStyleType',
    ],
  },
  {
    name: 'typography',
    keys: [
      'fontFamily', 'fontSize', 'fontWeight', 'fontStyle', 'lineHeight', 'letterSpacing',
      'textAlign', 'textDecoration', 'textTransform', 'textIndent', 'whiteSpace', 'wordBreak',
      'overflowWrap', 'textOverflow', 'lineClamp', 'webkitTextFillColor', 'textShadow',
      'writingMode',
    ],
  },
];

/** All keys in output order. */
export const STYLE_KEYS: string[] = STYLE_GROUPS.reduce<string[]>((acc, g) => acc.concat(g.keys), []);

// ---------------------------------------------------------------------------
// Colour normalisation
// ---------------------------------------------------------------------------

function hex2(n: number): string {
  return clamp(Math.round(n), 0, 255).toString(16).padStart(2, '0');
}

function convertRgbArgs(args: string): string | null {
  const parts = args.split(/[,\s/]+/).filter(Boolean);
  if (parts.length < 3) return null;
  const r = parseFloat(parts[0]);
  const g = parseFloat(parts[1]);
  const b = parseFloat(parts[2]);
  if (!isFinite(r) || !isFinite(g) || !isFinite(b)) return null;
  let a = 1;
  if (parts.length >= 4) {
    const raw = parts[3];
    a = raw.endsWith('%') ? parseFloat(raw) / 100 : parseFloat(raw);
    if (!isFinite(a)) a = 1;
  }
  if (a <= 0) return 'transparent';
  const base = `#${hex2(r)}${hex2(g)}${hex2(b)}`;
  if (a >= 1) return base;
  return base + hex2(a * 255);
}

/** Convert a single rgb()/rgba() colour to #rrggbb / #rrggbbaa / transparent. */
export function normalizeColor(value: string): string {
  const v = value.trim();
  const m = /^rgba?\(([^)]+)\)$/i.exec(v);
  if (m) return convertRgbArgs(m[1]) ?? v;
  return v;
}

/** Replace every rgb()/rgba() occurrence inside an arbitrary CSS value. */
function normalizeColorsInText(value: string): string {
  return value.replace(/rgba?\(([^)]+)\)/gi, (whole, args: string) => convertRgbArgs(args) ?? whole);
}

// ---------------------------------------------------------------------------
// Reading computed styles
// ---------------------------------------------------------------------------

function readSides(cs: CSSStyleDeclaration, prefix: 'padding' | 'margin' | 'border'): BoxSides {
  const read = (side: 'top' | 'right' | 'bottom' | 'left') => {
    const prop = prefix === 'border' ? `border-${side}-width` : `${prefix}-${side}`;
    const n = parseFloat(cs.getPropertyValue(prop));
    return isFinite(n) ? round2(n) : 0;
  };
  return { top: read('top'), right: read('right'), bottom: read('bottom'), left: read('left') };
}

/** Collapse four per-side strings into CSS shorthand form. */
export function collapse4(t: string, r: string, b: string, l: string): string {
  if (t === r && r === b && b === l) return t;
  if (t === b && r === l) return `${t} ${r}`;
  if (r === l) return `${t} ${r} ${b}`;
  return `${t} ${r} ${b} ${l}`;
}

export function sidesTotal(s: BoxSides, axis: 'x' | 'y' | 'both' = 'both'): number {
  if (axis === 'x') return s.left + s.right;
  if (axis === 'y') return s.top + s.bottom;
  return s.left + s.right + s.top + s.bottom;
}

const TRUNCATE_LIMITS: Record<string, number> = {
  backgroundImage: 140,
  boxShadow: 180,
  transform: 160,
  filter: 140,
  clipPath: 140,
  textShadow: 120,
  fontFamily: 120,
  gridTemplateColumns: 140,
  gridTemplateRows: 140,
};

/** Fields that are always kept even in compact mode (they carry core meaning). */
const ALWAYS_KEEP = new Set([
  'display', 'position', 'color', 'backgroundColor', 'fontFamily', 'fontSize', 'fontWeight',
  'lineHeight', 'textAlign',
]);

/** Default values omitted in compact mode. */
const COMPACT_DEFAULTS: Record<string, string[]> = {
  top: ['auto'],
  right: ['auto'],
  bottom: ['auto'],
  left: ['auto'],
  zIndex: ['auto'],
  float: ['none'],
  boxSizing: ['content-box'],
  overflowX: ['visible'],
  overflowY: ['visible'],
  flexDirection: ['row'],
  flexWrap: ['nowrap'],
  justifyContent: ['normal', 'flex-start'],
  alignItems: ['normal'],
  alignSelf: ['auto'],
  gap: ['normal', '0px', 'normal normal', '0px 0px'],
  gridTemplateColumns: ['none'],
  gridTemplateRows: ['none'],
  order: ['0'],
  verticalAlign: ['baseline'],
  aspectRatio: ['auto'],
  backgroundImage: ['none'],
  opacity: ['1'],
  visibility: ['visible'],
  borderRadius: ['0px'],
  boxShadow: ['none'],
  transform: ['none'],
  filter: ['none'],
  clipPath: ['none'],
  mixBlendMode: ['normal'],
  objectFit: ['fill'],
  fontStyle: ['normal'],
  letterSpacing: ['normal'],
  textDecoration: ['none'],
  textTransform: ['none'],
  textIndent: ['0px'],
  whiteSpace: ['normal'],
  wordBreak: ['normal'],
  overflowWrap: ['normal'],
  textOverflow: ['clip'],
  lineClamp: ['none'],
  textShadow: ['none'],
  writingMode: ['horizontal-tb'],
};

function shouldKeepCompact(key: string, value: string, styles: Record<string, string>): boolean {
  if (ALWAYS_KEEP.has(key)) return true;
  if (key === 'borderStyle' || key === 'borderColor') {
    const bs = styles.borderWidthTotal ?? '';
    return parseFloat(bs) > 0;
  }
  if (key === 'listStyleType') return styles.display === 'list-item';
  if (key === 'webkitTextFillColor') return value !== styles.color;
  const defaults = COMPACT_DEFAULTS[key];
  if (!defaults) return true;
  return !defaults.includes(value);
}

export function readComputed(el: Element, compact: boolean): StyleReadResult {
  const cs = getComputedStyle(el);
  const p = (name: string) => cs.getPropertyValue(name).trim();

  const padding = readSides(cs, 'padding');
  const margin = readSides(cs, 'margin');
  const border = readSides(cs, 'border');

  let rectW = 0;
  let rectH = 0;
  try {
    const r = el.getBoundingClientRect();
    rectW = r.width;
    rectH = r.height;
  } catch {
    /* ignore */
  }

  const isBorderBox = cs.boxSizing === 'border-box';
  const wRaw = parseFloat(cs.width);
  const hRaw = parseFloat(cs.height);
  let contentW = isFinite(wRaw) ? wRaw : rectW;
  let contentH = isFinite(hRaw) ? hRaw : rectH;
  if (isBorderBox) {
    contentW -= sidesTotal(padding, 'x') + sidesTotal(border, 'x');
    contentH -= sidesTotal(padding, 'y') + sidesTotal(border, 'y');
  }
  const box: BoxInfo = {
    content: { width: Math.max(0, round2(contentW)), height: Math.max(0, round2(contentH)) },
    padding,
    border,
    margin,
  };

  const raw: Record<string, string> = {};
  raw.display = p('display');
  raw.position = p('position');
  raw.top = p('top');
  raw.right = p('right');
  raw.bottom = p('bottom');
  raw.left = p('left');
  raw.zIndex = p('z-index');
  raw.float = p('float');
  raw.boxSizing = p('box-sizing');
  raw.overflowX = p('overflow-x');
  raw.overflowY = p('overflow-y');
  raw.flexDirection = p('flex-direction');
  raw.flexWrap = p('flex-wrap');
  raw.justifyContent = p('justify-content');
  raw.alignItems = p('align-items');
  raw.alignSelf = p('align-self');
  raw.gap = collapse4(p('row-gap') || 'normal', p('column-gap') || 'normal', p('row-gap') || 'normal', p('column-gap') || 'normal');
  raw.gridTemplateColumns = p('grid-template-columns') || 'none';
  raw.gridTemplateRows = p('grid-template-rows') || 'none';
  raw.order = p('order');
  raw.verticalAlign = p('vertical-align');
  raw.aspectRatio = p('aspect-ratio') || 'auto';

  raw.color = normalizeColor(p('color'));
  raw.backgroundColor = normalizeColor(p('background-color'));
  raw.backgroundImage = normalizeColorsInText(p('background-image'));
  raw.opacity = p('opacity');
  raw.visibility = p('visibility');
  raw.borderRadius = collapse4(
    p('border-top-left-radius'),
    p('border-top-right-radius'),
    p('border-bottom-right-radius'),
    p('border-bottom-left-radius'),
  );
  raw.borderStyle = collapse4(
    p('border-top-style'),
    p('border-right-style'),
    p('border-bottom-style'),
    p('border-left-style'),
  );
  raw.borderColor = collapse4(
    normalizeColor(p('border-top-color')),
    normalizeColor(p('border-right-color')),
    normalizeColor(p('border-bottom-color')),
    normalizeColor(p('border-left-color')),
  );
  raw.boxShadow = normalizeColorsInText(p('box-shadow'));
  raw.transform = p('transform');
  raw.filter = p('filter');
  raw.clipPath = p('clip-path');
  raw.mixBlendMode = p('mix-blend-mode');
  raw.objectFit = p('object-fit');
  raw.listStyleType = p('list-style-type');

  raw.fontFamily = p('font-family').replace(/\s+/g, ' ');
  raw.fontSize = p('font-size');
  raw.fontWeight = p('font-weight');
  raw.fontStyle = p('font-style');
  raw.lineHeight = p('line-height');
  raw.letterSpacing = p('letter-spacing');
  raw.textAlign = p('text-align');
  const decoLine = p('text-decoration-line') || 'none';
  raw.textDecoration =
    decoLine === 'none'
      ? 'none'
      : `${decoLine} ${p('text-decoration-style') || 'solid'} ${normalizeColor(p('text-decoration-color'))}`;
  raw.textTransform = p('text-transform');
  raw.textIndent = p('text-indent');
  raw.whiteSpace = p('white-space');
  raw.wordBreak = p('word-break');
  raw.overflowWrap = p('overflow-wrap') || p('word-wrap');
  raw.textOverflow = p('text-overflow');
  raw.lineClamp = p('-webkit-line-clamp') || 'none';
  raw.webkitTextFillColor = normalizeColor(p('-webkit-text-fill-color') || p('color'));
  raw.textShadow = normalizeColorsInText(p('text-shadow'));
  raw.writingMode = p('writing-mode');

  const styles: Record<string, string> = {};
  const context: Record<string, string> = {
    ...raw,
    borderWidthTotal: String(sidesTotal(border)),
  };
  for (const key of STYLE_KEYS) {
    let value = raw[key];
    if (value === undefined || value === '') value = '';
    const limit = TRUNCATE_LIMITS[key];
    if (limit) value = truncate(value, limit);
    if (compact && !shouldKeepCompact(key, value, context)) continue;
    styles[key] = value;
  }
  return { styles, box };
}
