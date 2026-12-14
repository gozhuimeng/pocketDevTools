export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Format a number for the compact text output (up to 2 decimals, no trailing zeros). */
export function fmtNum(value: number): string {
  const rounded = Math.round(value * 100) / 100;
  return String(rounded);
}

export function truncate(value: string, max: number): string {
  if (value.length <= max) return value;
  return value.slice(0, Math.max(0, max - 1)) + '…';
}

/** CSS identifier escaping, with a small polyfill for older WebViews. */
export function cssEscape(value: string): string {
  if (typeof CSS !== 'undefined' && typeof CSS.escape === 'function') {
    return CSS.escape(value);
  }
  let out = '';
  for (let i = 0; i < value.length; i++) {
    const ch = value.charCodeAt(i);
    if (ch === 0) {
      out += '\uFFFD';
    } else if (
      (ch >= 0x01 && ch <= 0x1f) ||
      ch === 0x7f ||
      (i === 0 && ch >= 0x30 && ch <= 0x39) ||
      (i === 1 && ch >= 0x30 && ch <= 0x39 && value.charCodeAt(0) === 0x2d)
    ) {
      out += '\\' + ch.toString(16) + ' ';
    } else if (i === 0 && value.length === 1 && ch === 0x2d) {
      out += '\\' + value.charAt(i);
    } else if (
      ch >= 0x80 ||
      ch === 0x2d ||
      ch === 0x5f ||
      (ch >= 0x30 && ch <= 0x39) ||
      (ch >= 0x41 && ch <= 0x5a) ||
      (ch >= 0x61 && ch <= 0x7a)
    ) {
      out += value.charAt(i);
    } else {
      out += '\\' + value.charAt(i);
    }
  }
  return out;
}

/** Escape a string for use inside a double-quoted CSS attribute selector value. */
export function escapeAttrValue(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/"/g, '\\"')
    .replace(/\n/g, '\\a ')
    .replace(/\r/g, '\\d ');
}

/** Create an element with optional class name and text. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className?: string,
  text?: string,
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  if (className) el.className = className;
  if (text !== undefined) el.textContent = text;
  return el;
}
