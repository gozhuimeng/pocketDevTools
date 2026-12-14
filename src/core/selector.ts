import { cssEscape, escapeAttrValue } from '../shared/util';

export type SelectorType = 'id' | 'attribute' | 'class' | 'path';

export interface RootSelectorResult {
  selector: string;
  type: SelectorType;
  verified: boolean;
}

export interface SelectorResult {
  selector: string;
  type: 'id' | 'attribute' | 'class' | 'path' | 'shadow';
  verified: boolean;
  inShadowRoot: boolean;
}

/** Attributes that tend to be stable and human-authored, in priority order. */
const STABLE_ATTRS = [
  'data-testid',
  'data-test',
  'data-cy',
  'data-qa',
  'data-test-id',
  'data-id',
  'name',
  'aria-label',
  'title',
  'alt',
  'placeholder',
  'for',
];

/**
 * Heuristic: does this token look auto-generated / likely to change between
 * renders (timestamps, counters, UUIDs, framework ids, hashes)?
 */
export function looksDynamic(value: string): boolean {
  if (!value) return true;
  if (value.length > 80) return true;
  // React useId (:r0:, :R2m:), Vue scope ids, Angular/Ember generated ids
  if (/^:.*:$/.test(value) || /^«.*»$/.test(value)) return true;
  if (/^ember\d+$/i.test(value) || /^_r_[a-z0-9]+_$/i.test(value)) return true;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) return true;
  // long digit runs: timestamps, counters, random numeric suffixes
  if (/\d{4,}/.test(value)) return true;
  // hash-like suffix such as "el-1a2b3c" (mixed letters + digits, 5+ chars)
  const m = /[-_]([a-z0-9]{5,})$/i.exec(value);
  if (m && /\d/.test(m[1]) && /[a-z]/i.test(m[1])) return true;
  return false;
}

function isStableClass(cls: string): boolean {
  if (!cls || cls.length > 40) return false;
  if (looksDynamic(cls)) return false;
  // CSS-in-JS / CSS Modules generated class names
  if (/^(css|sc|jsx|emotion|styled|svelte|v|jss|makeStyles|MuiBox|MuiTypography)-[A-Za-z0-9_-]+$/i.test(cls)) return false;
  if (/__[A-Za-z0-9_-]{5,}$/.test(cls)) return false;
  if (/^[A-Za-z]+_[A-Za-z0-9]+__[A-Za-z0-9]{4,}$/.test(cls)) return false;
  // any chunk that looks like a hash (letters + digits, 6+ chars)
  const chunks = cls.split(/[-_:./]+/);
  for (const chunk of chunks) {
    if (chunk.length >= 6 && /[a-z]/i.test(chunk) && /\d/.test(chunk)) return false;
  }
  return true;
}

function matchesOnly(root: ParentNode, selector: string, el: Element): boolean {
  try {
    const list = root.querySelectorAll(selector);
    return list.length === 1 && list[0] === el;
  } catch {
    return false;
  }
}

/** tag + :nth-of-type(k) when the element has same-type siblings. */
function segment(el: Element): string {
  const tag = el.localName;
  const parent = el.parentNode;
  const children: Element[] =
    parent && (parent.nodeType === 1 || parent.nodeType === 11)
      ? Array.from((parent as ParentNode).children)
      : [];
  let index = 0;
  let count = 0;
  for (const sib of children) {
    if (sib.localName === tag && sib.namespaceURI === el.namespaceURI) {
      count++;
      if (sib === el) index = count;
    }
  }
  return count > 1 ? `${tag}:nth-of-type(${index})` : tag;
}

function ancestorsWithin(el: Element, root: ParentNode): Element[] {
  const out: Element[] = [];
  let cur = el.parentElement;
  while (cur) {
    out.push(cur);
    if (root instanceof Document && cur === root.documentElement) break;
    if (root instanceof ShadowRoot && cur.parentNode === root) break;
    cur = cur.parentElement;
  }
  return out;
}

function buildInRoot(el: Element, root: ParentNode): RootSelectorResult {
  const tag = el.localName;

  // 1. Stable, unique id
  const id = el.getAttribute('id');
  if (id && !looksDynamic(id)) {
    const sel = '#' + cssEscape(id);
    if (matchesOnly(root, sel, el)) {
      return { selector: sel, type: 'id', verified: true };
    }
  }

  // 2. Stable attributes
  for (const attr of STABLE_ATTRS) {
    const val = el.getAttribute(attr);
    if (!val || val.length > 80 || /[\r\n]/.test(val)) continue;
    const escaped = escapeAttrValue(val);
    const attrSel = `[${attr}="${escaped}"]`;
    const tagSel = tag + attrSel;
    if (matchesOnly(root, attrSel, el)) {
      return { selector: attrSel, type: 'attribute', verified: true };
    }
    if (matchesOnly(root, tagSel, el)) {
      return { selector: tagSel, type: 'attribute', verified: true };
    }
  }

  // 3. Tag + stable classes
  const classes = Array.from(el.classList).filter(isStableClass).slice(0, 8);
  if (classes.length > 0) {
    for (const cls of classes) {
      const sel = `${tag}.${cssEscape(cls)}`;
      if (matchesOnly(root, sel, el)) {
        return { selector: sel, type: 'class', verified: true };
      }
    }
    const build = (list: string[]) => `${tag}.${list.map(cssEscape).join('.')}`;
    if (matchesOnly(root, build(classes), el)) {
      let kept = classes.slice();
      while (kept.length > 1) {
        const trial = kept.slice(1);
        if (matchesOnly(root, build(trial), el)) kept = trial;
        else break;
      }
      return { selector: build(kept), type: 'class', verified: true };
    }
  }

  // 4. Nearest stable-id ancestor + child path
  const ancestors = ancestorsWithin(el, root);
  for (const anc of ancestors) {
    const aid = anc.getAttribute('id');
    if (!aid || looksDynamic(aid)) continue;
    const anchorSel = '#' + cssEscape(aid);
    if (!matchesOnly(root, anchorSel, anc)) continue;
    const segs: string[] = [];
    let cur: Element | null = el;
    while (cur && cur !== anc) {
      segs.unshift(segment(cur));
      cur = cur.parentElement;
    }
    if (cur !== anc) continue;
    const sel = `${anchorSel} > ${segs.join(' > ')}`;
    if (matchesOnly(root, sel, el)) {
      return { selector: sel, type: 'path', verified: true };
    }
    break;
  }

  // 5. Full structural path from the root
  const segs: string[] = [];
  let cur: Element | null = el;
  while (cur) {
    segs.unshift(segment(cur));
    cur = cur.parentElement;
  }
  const pathSel = segs.join(' > ');
  return { selector: pathSel, type: 'path', verified: matchesOnly(root, pathSel, el) };
}

/**
 * Build a unique selector for an element. Open shadow roots are supported:
 * parts are joined with " >>> " (hostSelector >>> innerSelector).
 */
export function buildSelector(el: Element): SelectorResult {
  const parts: RootSelectorResult[] = [];
  let cur: Element = el;
  let inShadow = false;

  for (let guard = 0; guard < 20; guard++) {
    const rootNode = cur.getRootNode();
    if (typeof ShadowRoot !== 'undefined' && rootNode instanceof ShadowRoot) {
      inShadow = true;
      parts.unshift(buildInRoot(cur, rootNode));
      cur = rootNode.host;
      continue;
    }
    const doc = rootNode instanceof Document ? rootNode : document;
    parts.unshift(buildInRoot(cur, doc));
    break;
  }

  const selector = parts.map((p) => p.selector).join(' >>> ');
  const verified = parts.every((p) => p.verified);
  const type = inShadow ? 'shadow' : parts[0].type;
  return { selector, type, verified, inShadowRoot: inShadow };
}

/** Composed ancestor chain from the outermost root element down to `el`. */
export function getAncestorChain(el: Element): Element[] {
  const chain: Element[] = [];
  let cur: Element | null = el;
  let guard = 0;
  while (cur && guard++ < 500) {
    chain.unshift(cur);
    if (cur.parentElement) {
      cur = cur.parentElement;
      continue;
    }
    const parent: Node | null = cur.parentNode;
    if (parent && parent.nodeType === 11 && typeof ShadowRoot !== 'undefined' && parent instanceof ShadowRoot) {
      cur = parent.host;
      continue;
    }
    cur = null;
  }
  return chain;
}

/** Short label for a breadcrumb button. */
export function crumbLabel(el: Element): string {
  const tag = el.localName;
  const id = el.getAttribute('id');
  if (id && !looksDynamic(id)) {
    const cls = Array.from(el.classList).find(isStableClass);
    return cls ? `${tag}#${id}.${cls}` : `${tag}#${id}`;
  }
  const cls = Array.from(el.classList).find(isStableClass);
  return cls ? `${tag}.${cls}` : tag;
}

/** Walk up the composed tree (crossing open shadow boundaries). */
export function composedParent(el: Element): Element | null {
  if (el.parentElement) return el.parentElement;
  const parent = el.parentNode;
  if (parent && parent.nodeType === 11 && typeof ShadowRoot !== 'undefined' && parent instanceof ShadowRoot) {
    return parent.host;
  }
  return null;
}
