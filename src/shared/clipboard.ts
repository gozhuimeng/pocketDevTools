/**
 * Copy text to the clipboard with layered fallbacks:
 * GM_setClipboard -> navigator.clipboard -> execCommand('copy').
 * Returns false when every automatic path failed (caller shows a manual box).
 */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (typeof GM_setClipboard === 'function') {
      GM_setClipboard(text, 'text/plain');
      return true;
    }
  } catch {
    /* try next */
  }

  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* try next */
  }

  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none;';
    (document.body || document.documentElement).appendChild(ta);
    ta.focus();
    ta.select();
    try {
      ta.setSelectionRange(0, ta.value.length);
    } catch {
      /* ignore */
    }
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}
