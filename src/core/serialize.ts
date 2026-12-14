import type { BoxSides, ElementSnapshot, Settings } from '../types';
import { fmtNum, round2, truncate } from '../shared/util';
import { buildSelector, getAncestorChain } from './selector';
import { collapse4, readComputed, STYLE_GROUPS } from './styles';

function summarizeText(el: Element): string {
  let text = '';
  const inner = (el as HTMLElement).innerText;
  if (typeof inner === 'string' && inner.trim()) text = inner;
  else text = el.textContent || '';
  text = text.replace(/\s+/g, ' ').trim();
  return truncate(text, 80);
}

function cleanHtml(el: Element): string {
  let src = '';
  try {
    src = el.outerHTML;
  } catch {
    return '';
  }
  if (!src) return '';
  src = src.slice(0, 4000);
  // Collapse long base64 data URIs
  src = src.replace(/data:([a-z0-9.+-]+\/[a-z0-9.+-]+)?;base64,[A-Za-z0-9+/=]+/gi, (_m, mime?: string) => {
    return `data:${mime || ''};base64,…`;
  });
  // Shorten bulky SVG / inline style attributes
  src = src.replace(/(\s(?:d|points|style|srcset)=")([^"]{48})[^"]*(")/gi, '$1$2…$3');
  // Shorten any remaining very long attribute value
  src = src.replace(/="([^"]{120})[^"]*"/g, '="$1…"');
  src = src.replace(/\s+/g, ' ').trim();
  return truncate(src, 200);
}

function pageUrl(strip: boolean): string {
  const href = location.href;
  if (!strip) return href;
  try {
    const u = new URL(href);
    if (u.origin && u.origin !== 'null') return u.origin + u.pathname;
    return u.protocol + '//' + u.host + u.pathname;
  } catch {
    return href.split(/[?#]/)[0];
  }
}

export function buildSnapshot(el: Element, settings: Settings): ElementSnapshot {
  const compact = settings.detail === 'compact';
  const { styles, box } = readComputed(el, compact);
  const sel = buildSelector(el);
  const chain = getAncestorChain(el);
  const r = el.getBoundingClientRect();

  return {
    url: pageUrl(settings.stripUrlQuery),
    title: truncate(document.title || '', 120),
    viewport: {
      width: window.innerWidth,
      height: window.innerHeight,
      dpr: round2(window.devicePixelRatio || 1),
      scrollX: round2(window.scrollX ?? document.documentElement.scrollLeft ?? 0),
      scrollY: round2(window.scrollY ?? document.documentElement.scrollTop ?? 0),
    },
    element: {
      tag: el.localName,
      selector: sel.selector,
      selectorType: sel.type,
      selectorVerified: sel.verified,
      inShadowRoot: sel.inShadowRoot,
      text: summarizeText(el),
      html: settings.includeHtml ? cleanHtml(el) : '',
      childCount: el.children.length,
      depth: chain.length,
      rect: {
        x: round2(r.x),
        y: round2(r.y),
        width: round2(r.width),
        height: round2(r.height),
      },
      box,
      styles,
    },
  };
}

function fmtSides(s: BoxSides): string {
  if (s.top === 0 && s.right === 0 && s.bottom === 0 && s.left === 0) return '0';
  const f = (n: number) => `${fmtNum(n)}px`;
  return collapse4(f(s.top), f(s.right), f(s.bottom), f(s.left));
}

export function serializeText(snap: ElementSnapshot): string {
  const e = snap.element;
  const v = snap.viewport;
  const lines: string[] = ['[element]'];
  lines.push(`tag: ${e.tag}`);
  const flags = [e.selectorVerified ? 'unique' : 'unverified'];
  if (e.inShadowRoot) flags.push('shadow DOM');
  lines.push(`selector: ${e.selector}  (${flags.join(', ')})`);
  if (e.text) lines.push(`text: ${JSON.stringify(e.text)}`);
  lines.push(
    `size: ${fmtNum(e.rect.width)}x${fmtNum(e.rect.height)}  (content ${fmtNum(e.box.content.width)}x${fmtNum(e.box.content.height)})`,
  );
  lines.push(
    `rect: x=${fmtNum(e.rect.x)}, y=${fmtNum(e.rect.y)}  (viewport ${v.width}x${v.height}, dpr ${fmtNum(v.dpr)}, scroll ${fmtNum(v.scrollX)},${fmtNum(v.scrollY)})`,
  );
  lines.push(`margin: ${fmtSides(e.box.margin)}`);
  lines.push(`padding: ${fmtSides(e.box.padding)}`);
  lines.push(`border: ${fmtSides(e.box.border)}`);

  for (const group of STYLE_GROUPS) {
    const pairs: string[] = [];
    for (const key of group.keys) {
      const value = e.styles[key];
      if (value === undefined || value === '') continue;
      pairs.push(`${key}=${value}`);
    }
    if (pairs.length > 0) lines.push(`${group.name}: ${pairs.join(', ')}`);
  }

  if (e.html) lines.push(`html: ${e.html}`);
  return lines.join('\n');
}
