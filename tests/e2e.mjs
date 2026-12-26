// End-to-end tests: run the built userscript in headless Chromium with GM shims.
// Usage: npm run build && node tests/e2e.mjs
import { chromium } from 'playwright';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';

const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixturesDir = path.join(rootDir, 'tests/fixtures');
const scriptSource = fs.readFileSync(path.join(rootDir, 'dist/pocket-devtools.user.js'), 'utf8');
const VIEW = { width: 390, height: 844 };
const MIN_PANEL = Math.min(170, Math.round(VIEW.height * 0.425));
/** Visible width of the collapsed edge handle (46px ball tucked 26px off-screen). */
const FAB_VISIBLE = 20;

// ---------------------------------------------------------------------------
// Fixture server
// ---------------------------------------------------------------------------
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  let file = url.pathname === '/' ? '/basic.html' : url.pathname;
  const full = path.join(fixturesDir, path.normalize(file).replace(/^([/\\])+/, ''));
  if (!full.startsWith(fixturesDir) || !fs.existsSync(full)) {
    res.writeHead(404);
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'Content-Type': mime[path.extname(full)] || 'application/octet-stream' });
  res.end(fs.readFileSync(full));
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const base = `http://127.0.0.1:${server.address().port}`;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const gmShim = () => {
  window.__gmStore = {};
  window.__gmClipboard = '';
  window.__gmMenu = [];
  window.GM_getValue = (k, d) =>
    Object.prototype.hasOwnProperty.call(window.__gmStore, k) ? window.__gmStore[k] : d;
  window.GM_setValue = (k, v) => {
    window.__gmStore[k] = v;
  };
  window.GM_setClipboard = (t) => {
    window.__gmClipboard = t;
  };
  window.GM_addStyle = (css) => {
    const s = document.createElement('style');
    s.textContent = css;
    (document.head || document.documentElement).appendChild(s);
    return s;
  };
  window.GM_registerMenuCommand = (name, fn) => {
    window.__gmMenu.push({ name, fn });
    return name;
  };
};

/** GM shim for the light-DOM fallback test: GM_addStyle bypasses page CSP via adoptedStyleSheets. */
const gmShimNoConstructable = () => {
  const OrigSheet = window.CSSStyleSheet;
  const origReplace = OrigSheet.prototype.replaceSync;
  delete OrigSheet.prototype.replaceSync;
  window.__gmStore = {};
  window.__gmClipboard = '';
  window.__gmMenu = [];
  window.GM_getValue = (k, d) =>
    Object.prototype.hasOwnProperty.call(window.__gmStore, k) ? window.__gmStore[k] : d;
  window.GM_setValue = (k, v) => {
    window.__gmStore[k] = v;
  };
  window.GM_setClipboard = (t) => {
    window.__gmClipboard = t;
  };
  window.GM_addStyle = (css) => {
    const sheet = new OrigSheet();
    origReplace.call(sheet, css);
    document.adoptedStyleSheets = document.adoptedStyleSheets.concat([sheet]);
    return sheet;
  };
  window.GM_registerMenuCommand = (name, fn) => {
    window.__gmMenu.push({ name, fn });
    return name;
  };
};

let browser;
const results = [];

async function newPage(options = {}) {
  const context = await browser.newContext({
    viewport: options.viewport || VIEW,
    hasTouch: options.touch === true,
    isMobile: options.touch === true,
    deviceScaleFactor: options.touch ? 2 : 1,
  });
  await context.addInitScript(options.gmShim || gmShim);
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  page.on('pageerror', (err) => {
    page.__errors = page.__errors || [];
    page.__errors.push(String(err));
  });
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      page.__consoleErrors = page.__consoleErrors || [];
      page.__consoleErrors.push(msg.text());
    }
  });
  return { context, page };
}

async function inject(page) {
  await page.evaluate(() => document.documentElement.setAttribute('data-pt-open', '1'));
  try {
    await page.addScriptTag({ content: scriptSource });
  } catch (err) {
    // In the light-DOM fallback test the script probes a <style> tag first,
    // which the page CSP blocks; Playwright surfaces that violation as an
    // evaluation error even though the script itself completed.
    if (!String(err).includes('Content Security Policy')) throw err;
  }
  await page.locator('.pt-fab').waitFor({ state: 'visible', timeout: 4000 });
}

async function centerOf(locator) {
  const box = await locator.boundingBox();
  assert.ok(box, 'element has a bounding box');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function pageCenter(page, selector) {
  const box = await page.locator(selector).boundingBox();
  assert.ok(box, `page element ${selector} has a bounding box`);
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

async function collapsedFabPoint(fab) {
  const box = await fab.boundingBox();
  const sideLeft = await fab.evaluate((el) => el.classList.contains('is-side-left'));
  const x = sideLeft ? box.x + box.width - FAB_VISIBLE / 2 : box.x + FAB_VISIBLE / 2;
  return { x, y: box.y + box.height / 2 };
}

async function tapFab(page) {
  const fab = page.locator('.pt-fab');
  if (await fab.evaluate((el) => el.classList.contains('is-collapsed'))) {
    const pt = await collapsedFabPoint(fab);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(220);
  }
  await fab.click();
  await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible', timeout: 2000 });
}

async function tapFabTouch(page) {
  const fab = page.locator('.pt-fab');
  if (await fab.evaluate((el) => el.classList.contains('is-collapsed'))) {
    const pt = await collapsedFabPoint(fab);
    await page.touchscreen.tap(pt.x, pt.y);
    await page.waitForTimeout(220);
  }
  const box = await fab.boundingBox();
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible', timeout: 2000 });
}

async function pickSelector(page, selector) {
  // Make sure the target is not hidden behind the fixed footer or off-screen.
  await page.locator(selector).first().evaluate((el) => {
    el.scrollIntoView({ block: 'center', inline: 'nearest' });
  });
  await tapFab(page);
  const { x, y } = await pageCenter(page, selector);
  await page.mouse.click(x, y);
  await page.locator('.pt-panel.is-open').waitFor({ state: 'visible', timeout: 2000 });
}

async function preText(page) {
  return (await page.locator('.pt-pre').textContent()) || '';
}

async function preJson(page) {
  return JSON.parse(await preText(page));
}

async function switchTo(page, tab) {
  await page.locator('.pt-tab').filter({ hasText: tab }).first().click();
}

async function openSettings(page) {
  const panel = page.locator('.pt-panel');
  if ((await panel.getAttribute('class')).includes('is-settings')) return;
  await page.locator('.pt-tab-settings').click();
  await page.locator('.pt-settings').waitFor({ state: 'visible', timeout: 2000 });
}

async function settingRow(page, title) {
  return page.locator('.pt-set-row').filter({ has: page.locator('.pt-set-title', { hasText: title }) });
}

async function closePanel(page) {
  await page.locator('.pt-icon-btn[aria-label="关闭面板"]').click();
  await page.locator('.pt-panel.is-open').waitFor({ state: 'hidden', timeout: 2000 });
}

async function test(name, fn) {
  const started = Date.now();
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`  ok   ${name} (${Date.now() - started}ms)`);
  } catch (err) {
    results.push({ name, ok: false, err });
    const frame = err && err.stack ? String(err.stack).split('\n').find((l) => l.includes('e2e.mjs')) : '';
    console.log(`  FAIL ${name}\n       ${String(err && err.message ? err.message : err).split('\n').join('\n       ')}\n       ${(frame || '').trim()}`);
  }
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

async function basicFlow() {
  const { context, page } = await newPage();
  await page.goto(`${base}/basic.html`);
  await inject(page);

  await test('fab starts collapsed, tap expands, second tap opens overlay', async () => {
    const fab = page.locator('.pt-fab');
    assert.equal(await fab.isVisible(), true);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), true);
    assert.equal(await fab.getAttribute('aria-label'), '展开悬浮球');
    let box = await fab.boundingBox();
    assert.ok(box.x > VIEW.width - 30, `collapsed handle hugs right edge, x=${box.x}`);
    assert.equal(Math.round(box.height), 46);

    const pt = await collapsedFabPoint(fab);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(230);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), false);
    assert.equal(await fab.getAttribute('aria-label'), '元素选择器');
    box = await fab.boundingBox();
    assert.ok(box.x < VIEW.width - 50, `expanded ball slides into view, x=${box.x}`);
    assert.equal(await page.locator('.pt-overlay.is-active').count(), 0, 'first tap only expands');

    await fab.click();
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible' });
    assert.equal(await fab.isVisible(), false);
    const hint = (await page.locator('.pt-hint-text').textContent()).trim();
    assert.equal(hint, '点击选择元素');
  });

  await test('desktop hover previews the element under the mouse before clicking', async () => {
    const button = await pageCenter(page, '#submit-btn');
    await page.mouse.move(button.x, button.y);
    await page.locator('.pt-hl.is-visible').waitFor({ state: 'visible' });
    await page.waitForTimeout(60);
    assert.ok(
      (await page.locator('.pt-hl-label').textContent()).includes('button#submit-btn'),
      'hover label names the hovered button',
    );
    let outline = await page.locator('.pt-hl-outline').boundingBox();
    let rect = await page.evaluate(() => {
      const r = document.getElementById('submit-btn').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    assert.ok(Math.abs(outline.x - rect.x) < 2 && Math.abs(outline.width - rect.width) < 2);
    assert.ok(Math.abs(outline.y - rect.y) < 2 && Math.abs(outline.height - rect.height) < 2);

    const heading = await pageCenter(page, '#card h2');
    await page.mouse.move(heading.x, heading.y);
    await page.waitForTimeout(80);
    assert.ok(
      (await page.locator('.pt-hl-label').textContent()).startsWith('h2'),
      'hover preview follows the pointer to another element',
    );
    outline = await page.locator('.pt-hl-outline').boundingBox();
    rect = await page.evaluate(() => {
      const r = document.querySelector('#card h2').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    assert.ok(Math.abs(outline.x - rect.x) < 2 && Math.abs(outline.width - rect.width) < 2);

    // Leaving the overlay clears the preview.
    await page.locator('.pt-overlay').dispatchEvent('pointerleave', { pointerType: 'mouse' });
    await page.locator('.pt-hl.is-visible').waitFor({ state: 'hidden' });
  });

  await test('picking a button highlights it and does not trigger the page', async () => {
    const { x, y } = await pageCenter(page, '#submit-btn');
    await page.mouse.click(x, y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.__submitClicked || 0), 0);
    assert.equal(await page.evaluate(() => window.__pageClicks.length), 0);
    assert.equal(await page.locator('.pt-overlay.is-active').count(), 0);
    assert.equal((await page.locator('.pt-tag').textContent()).trim(), '<button>');
    assert.equal((await page.locator('.pt-badge').first().textContent()).trim(), '唯一');
    // highlight is positioned over the element
    const hl = await page.locator('.pt-hl').boundingBox();
    const rect = await page.evaluate(() => {
      const r = document.getElementById('submit-btn').getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    const outline = await page.locator('.pt-hl-outline').boundingBox();
    assert.ok(Math.abs(outline.x - rect.x) < 2 && Math.abs(outline.width - rect.width) < 2, 'outline matches element rect');
    assert.ok(Math.abs(hl.x) < 1 && Math.abs(hl.y) < 1, 'highlight layer covers viewport');
  });

  await test('quick tab: one-tap copy rows for tag, id, class, type and text', async () => {
    assert.equal((await page.locator('.pt-tab.is-active').textContent()).trim(), '快捷');
    assert.equal((await page.locator('.pt-actions .pt-btn--primary').textContent()).trim(), '复制完整文本');
    const rows = page.locator('.pt-quick-item');
    const keys = await rows.evaluateAll((els) => els.map((el) => el.getAttribute('data-pt-key')));
    assert.deepEqual(keys, ['tag', 'tagHtml', 'id', 'class', 'type', 'text']);
    const values = await rows.evaluateAll((els) => els.map((el) => el.querySelector('.pt-quick-val').textContent));
    assert.deepEqual(values, [
      'button',
      '<button id="submit-btn" class="btn btn-primary" type="button">提交订单</button>',
      'submit-btn',
      'btn btn-primary',
      'button',
      '提交订单',
    ]);
    assert.equal(await page.locator('.pt-quick-item[data-pt-key="tagHtml"] .pt-quick-key').textContent(), '完整标签');
    assert.equal(await page.locator('.pt-quick-item[data-pt-key="tagHtml"] .pt-quick-note').count(), 0, 'leaf element has no child-tag badge');

    const copyRow = async (key) => {
      await page.locator(`.pt-quick-item[data-pt-key="${key}"]`).click();
      return page.evaluate(() => window.__gmClipboard);
    };
    assert.equal(await copyRow('tag'), 'button');
    assert.equal(await copyRow('tagHtml'), '<button id="submit-btn" class="btn btn-primary" type="button">提交订单</button>');
    assert.equal(await copyRow('id'), 'submit-btn');
    assert.equal(await copyRow('class'), 'btn btn-primary');
    assert.equal(await copyRow('text'), '提交订单');
    await page.locator('.pt-toast.is-visible').waitFor({ state: 'visible' });

    // The primary button in the quick tab copies the full text snapshot
    await page.locator('.pt-actions .pt-btn--primary').click();
    const full = await page.evaluate(() => window.__gmClipboard);
    assert.ok(full.startsWith('[element]') && full.includes('selector: #submit-btn'), 'full text copied from quick tab');
    assert.ok(full.includes('\nlayout:'), 'full text includes style groups');
    await switchTo(page, '快捷');
  });

  await test('text output contains selector, box model and compact styles', async () => {
    await switchTo(page, '文本');
    const text = await preText(page);
    console.log('----- text preview -----\n' + text + '\n------------------------');
    assert.ok(text.includes('tag: button'));
    assert.ok(text.includes('selector: #submit-btn  (unique)'), 'selector line');
    assert.ok(text.includes('text: "提交订单"'));
    assert.ok(text.includes('margin: 4px 8px'), 'margin shorthand');
    assert.ok(text.includes('padding: 8px 16px'), 'padding shorthand');
    assert.ok(text.includes('border: 0'), 'border');
    assert.ok(text.includes('color=#ffffff'));
    assert.ok(text.includes('backgroundColor=#1677ff'));
    assert.ok(text.includes('display=inline-flex'));
    assert.ok(text.includes('borderRadius=8px'));
    assert.ok(text.includes('fontSize=16px'));
    assert.ok(text.includes('fontWeight=600'));
    assert.ok(text.includes('lineHeight=24px'));
    assert.ok(text.includes('textAlign=center'));
    assert.ok(!text.includes('opacity=1'), 'compact mode omits opacity default');
    assert.ok(text.includes('html: <button id="submit-btn"'), 'html snippet present');
  });

  await test('JSON tab shows verified snapshot and copies via GM_setClipboard', async () => {
    await switchTo(page, 'JSON');
    const snap = await preJson(page);
    assert.equal(snap.element.tag, 'button');
    assert.equal(snap.element.selector, '#submit-btn');
    assert.equal(snap.element.selectorType, 'id');
    assert.equal(snap.element.selectorVerified, true);
    assert.equal(snap.element.inShadowRoot, false);
    assert.equal(snap.element.text, '提交订单');
    assert.equal(snap.element.childCount, 0);
    assert.deepEqual(snap.element.box.margin, { top: 4, right: 8, bottom: 4, left: 8 });
    assert.deepEqual(snap.element.box.padding, { top: 8, right: 16, bottom: 8, left: 16 });
    assert.deepEqual(snap.element.box.border, { top: 0, right: 0, bottom: 0, left: 0 });
    assert.equal(snap.element.styles.backgroundColor, '#1677ff');
    assert.equal(snap.element.styles.color, '#ffffff');
    assert.equal(snap.element.styles.display, 'inline-flex');
    assert.equal(snap.url, `${base}/basic.html`);
    assert.equal(snap.viewport.width, VIEW.width);
    assert.equal(snap.viewport.height, VIEW.height);
    assert.ok(typeof snap.element.rect.width === 'number' && snap.element.rect.width > 0);
    assert.ok(snap.element.html.startsWith('<button id="submit-btn"'));

    const primary = page.locator('.pt-actions .pt-btn--primary');
    assert.equal((await primary.textContent()).trim(), '复制 JSON');
    await primary.click();
    assert.equal(await page.evaluate(() => window.__gmClipboard), await preText(page));
    await page.locator('.pt-toast.is-visible').waitFor({ state: 'visible' });

    await page.locator('.pt-selector-row .pt-mini-btn').click();
    assert.equal(await page.evaluate(() => window.__gmClipboard), '#submit-btn');
  });

  await test('breadcrumb selects ancestors and updates the panel', async () => {
    await page.locator('.pt-crumb').filter({ hasText: 'div#card' }).click();
    assert.equal((await page.locator('.pt-tag').textContent()).trim(), '<div>');
    const snap = await preJson(page);
    assert.equal(snap.element.selector, '#card');
    assert.equal(snap.element.selectorType, 'id');
    assert.equal(snap.element.childCount, 7);
    const current = await page.locator('.pt-crumb.is-current').textContent();
    assert.ok(current.includes('div#card'));
  });

  await test('panel: drag handle resizes the drawer, clamps, persists and expand toggle works', async () => {
    const panel = page.locator('.pt-panel');
    const vh = VIEW.height;
    let box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - Math.round(vh * 0.55)) <= 1, `default height ${box.height}`);
    const handle = page.locator('.pt-resize-handle');
    const hb = await handle.boundingBox();
    assert.ok(hb.height >= 20, 'handle has a comfortable hit area');

    // Drag up 120px -> taller
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb.x + hb.width / 2, hb.y + hb.height / 2 - 120, { steps: 6 });
    await page.mouse.up();
    box = await panel.boundingBox();
    const expected = Math.round(vh * 0.55) + 120;
    assert.ok(Math.abs(box.height - expected) <= 2, `resized height ${box.height} vs ${expected}`);
    let stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(stored.panelRatio - expected / vh) < 0.01, `stored ratio ${stored.panelRatio}`);

    // Drag far beyond the top -> clamps to 92% of viewport
    let hb2 = await handle.boundingBox();
    await page.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb2.x + hb2.width / 2, 5, { steps: 6 });
    await page.mouse.up();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - Math.round(vh * 0.92)) <= 2, `max clamp ${box.height}`);

    // Custom mid height: from 92% drag down by 336px to reach 440px
    hb2 = await handle.boundingBox();
    await page.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2 + 336, { steps: 8 });
    await page.mouse.up();
    const custom = (await panel.boundingBox()).height;
    assert.ok(custom >= 438 && custom <= 442, `custom height ${custom}`);

    // Expand button -> 92%, then back to custom height
    const expandBtn = page.locator('.pt-title-row .pt-mini-btn');
    assert.equal((await expandBtn.textContent()).trim(), '展开');
    await expandBtn.click();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - Math.round(vh * 0.92)) <= 2, `expanded height ${box.height}`);
    assert.equal((await expandBtn.textContent()).trim(), '收起');
    await expandBtn.click();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - custom) <= 2, `restored height ${box.height} vs ${custom}`);
    assert.equal((await expandBtn.textContent()).trim(), '展开');

    // Expanding then dragging exits expanded mode and saves the dragged height
    await expandBtn.click();
    hb2 = await handle.boundingBox();
    await page.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2);
    await page.mouse.down();
    await page.mouse.move(hb2.x + hb2.width / 2, hb2.y + hb2.height / 2 + 60, { steps: 6 });
    await page.mouse.up();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - (Math.round(vh * 0.92) - 60)) <= 2, `drag from expanded ${box.height}`);
    assert.equal((await expandBtn.textContent()).trim(), '展开');
    stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(stored.panelRatio - box.height / vh) < 0.01, 'ratio persisted after dragging from expanded');
  });

  await test('panel close restores the floating button', async () => {
    await closePanel(page);
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
  });

  await test('panel: parent/child quick buttons (single child, chooser, disabled states)', async () => {
    await pickSelector(page, '.lead');
    await switchTo(page, 'JSON');
    const parentBtn = page.locator('.pt-nav-btn').filter({ hasText: '父级' });
    const childBtn = page.locator('.pt-nav-btn').filter({ hasText: /^子级/ });
    assert.equal(await parentBtn.isDisabled(), false);
    assert.equal(await childBtn.isDisabled(), true, 'leaf element has no children');

    // Parent -> #card
    await parentBtn.click();
    assert.equal((await page.locator('.pt-tag').textContent()).trim(), '<div>');
    let snap = await preJson(page);
    assert.equal(snap.element.selector, '#card');
    assert.equal(await childBtn.isDisabled(), false);
    assert.equal((await childBtn.textContent()).trim(), '子级 7');

    // Multiple children -> chooser lists every child; pressing 子级 again toggles it closed
    await childBtn.click();
    const bar = page.locator('.pt-children-bar');
    await bar.waitFor({ state: 'visible' });
    assert.equal(await bar.locator('.pt-child-chip').count(), 7);
    const chipLabels = await bar.locator('.pt-child-chip').allTextContents();
    console.log('child chips:', chipLabels.join(' | '));
    assert.ok(chipLabels.some((l) => l.includes('取消')), 'chips include text hints to tell siblings apart');
    await childBtn.click();
    await bar.waitFor({ state: 'hidden' });
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#card', 'toggling the chooser does not change the selection');

    // Open again and pick the cancel button
    await childBtn.click();
    await bar.waitFor({ state: 'visible' });
    await bar.locator('.pt-child-chip').filter({ hasText: '取消' }).click();
    await bar.waitFor({ state: 'hidden' });
    snap = await preJson(page);
    assert.equal(snap.element.tag, 'button');
    assert.equal(snap.element.selector, '[data-testid="cancel-btn"]');
    assert.equal((await childBtn.textContent()).trim(), '子级');
    assert.equal(await childBtn.isDisabled(), true, 'button only contains text');

    // Opening settings hides the chooser
    await parentBtn.click();
    await childBtn.click();
    await bar.waitFor({ state: 'visible' });
    await page.locator('.pt-tab-settings').click();
    assert.equal(await bar.isVisible(), false);
    await switchTo(page, 'JSON');
    assert.equal(await bar.isVisible(), false, 'chooser stays closed after leaving settings');
    await closePanel(page);

    // Single child -> direct navigation, then back with 父级
    await pickSelector(page, '#single-parent');
    await switchTo(page, 'JSON');
    assert.equal((await childBtn.textContent()).trim(), '子级');
    assert.equal(await childBtn.isDisabled(), false);
    await childBtn.click();
    snap = await preJson(page);
    assert.equal(snap.element.tag, 'span');
    assert.equal(snap.element.selector, '#single-child');
    assert.equal(await childBtn.isDisabled(), true);
    await parentBtn.click();
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#single-parent');
    assert.equal(await parentBtn.isDisabled(), false);
    await closePanel(page);
  });

  await test('panel: 后代 tree selects deeply nested nodes and breadcrumbs auto-scroll to current', async () => {
    await pickSelector(page, '#deep-target');
    await page.waitForTimeout(80);
    const crumbsInfo = await page.locator('.pt-crumbs').evaluate((el) => {
      const cur = el.querySelector('.pt-crumb.is-current');
      if (!cur) return { scrollLeft: el.scrollLeft, visible: false };
      const cr = el.getBoundingClientRect();
      const br = cur.getBoundingClientRect();
      return { scrollLeft: el.scrollLeft, visible: br.left >= cr.left - 1 && br.right <= cr.right + 1 };
    });
    assert.ok(crumbsInfo.scrollLeft > 0, `deep breadcrumbs scrolled to the current crumb: ${JSON.stringify(crumbsInfo)}`);
    assert.equal(crumbsInfo.visible, true, 'current breadcrumb is visible without manual scrolling');

    const parentBtn = page.locator('.pt-nav-btn').filter({ hasText: '父级' });
    const treeBtn = page.locator('.pt-nav-btn').filter({ hasText: '后代' });
    assert.equal(await treeBtn.isDisabled(), true, 'leaf element has no descendants');
    for (let i = 0; i < 4; i++) await parentBtn.click();
    assert.equal((await page.locator('.pt-selector').textContent()).trim(), '#deep-root');
    assert.equal(await treeBtn.isDisabled(), false);
    assert.equal(await page.locator('.pt-nav-btn').filter({ hasText: '子级' }).textContent().then((t) => t.trim()), '子级');

    await treeBtn.click();
    await page.locator('.pt-preview.is-tree').waitFor({ state: 'visible' });
    assert.ok((await page.locator('.pt-tree-title').textContent()).includes('后代元素（4）'));
    const rows = page.locator('.pt-tree-row');
    assert.equal(await rows.count(), 4);
    const labels = await rows.allTextContents();
    console.log('tree labels:', labels.join(' | '));
    assert.ok(labels[0].includes('deep-2'), `first descendant: ${labels[0]}`);
    assert.ok(labels[3].includes('深层目标'), `deepest descendant: ${labels[3]}`);
    const indents = await page.locator('.pt-tree-row .pt-tree-indent').evaluateAll((els) => els.map((el) => el.style.width));
    assert.deepEqual(indents, ['0px', '12px', '24px', '36px']);

    await rows.last().click();
    await page.locator('.pt-preview.is-tree').waitFor({ state: 'hidden' });
    assert.equal((await page.locator('.pt-selector').textContent()).trim(), '#deep-target');
    assert.equal(await treeBtn.evaluate((el) => el.classList.contains('is-active')), false);
    await closePanel(page);
  });

  await test('panel: breadcrumb/child strips support mouse drag and wheel on desktop', async () => {
    await pickSelector(page, '.lead');
    await page.locator('.pt-nav-btn').filter({ hasText: '父级' }).click();
    await page.locator('.pt-nav-btn').filter({ hasText: /^子级/ }).click();
    const bar = page.locator('.pt-children-bar');
    await bar.waitFor({ state: 'visible' });
    let metrics = await bar.evaluate((el) => ({ sl: el.scrollLeft, sw: el.scrollWidth, cw: el.clientWidth }));
    assert.ok(metrics.sw > metrics.cw, `child strip must overflow: ${JSON.stringify(metrics)}`);
    await bar.evaluate((el) => { el.scrollLeft = 0; });
    const bb = await bar.boundingBox();
    const cy = bb.y + bb.height / 2;

    // Mouse drag pans horizontally and must not activate a child chip
    await page.mouse.move(bb.x + bb.width - 40, cy);
    await page.mouse.down();
    await page.mouse.move(bb.x + bb.width - 170, cy, { steps: 8 });
    await page.mouse.up();
    await page.waitForTimeout(80);
    metrics = await bar.evaluate((el) => ({ sl: el.scrollLeft }));
    assert.ok(metrics.sl > 40, `mouse drag panned the strip: ${metrics.sl}`);
    assert.equal((await page.locator('.pt-selector').textContent()).trim(), '#card', 'drag must not select a chip');

    // Wheel over the strip pans it horizontally
    const beforeWheel = await bar.evaluate((el) => el.scrollLeft);
    const bb2 = await bar.boundingBox();
    await page.mouse.move(bb2.x + bb2.width / 2, bb2.y + bb2.height / 2);
    await page.mouse.wheel(0, 120);
    await page.waitForTimeout(80);
    const afterWheel = await bar.evaluate((el) => el.scrollLeft);
    assert.ok(afterWheel > beforeWheel, `wheel panned the strip: ${beforeWheel} -> ${afterWheel}`);

    // A normal click after panning still works
    await bar.locator('.pt-child-chip').filter({ hasText: '取消' }).click();
    assert.equal((await page.locator('.pt-tag').textContent()).trim(), '<button>');
    assert.equal((await page.locator('.pt-selector').textContent()).trim(), '[data-testid="cancel-btn"]');
    await closePanel(page);
  });

  await test('quick tab: id/name/data-*/aria-label rows, long class ellipsis with full copy', async () => {
    await pickSelector(page, '#quick-attrs');
    assert.equal((await page.locator('.pt-tab.is-active').textContent()).trim(), '快捷', 'panel reopens on quick tab');
    // Switch to JSON and back to confirm format resets to quick on the next selection
    await switchTo(page, 'JSON');
    await closePanel(page);
    await pickSelector(page, '#quick-attrs');
    assert.equal((await page.locator('.pt-tab.is-active').textContent()).trim(), '快捷');
    const keys = await page.locator('.pt-quick-item').evaluateAll((els) => els.map((el) => el.getAttribute('data-pt-key')));
    assert.deepEqual(keys, ['tag', 'tagHtml', 'id', 'name', 'class', 'data-testid', 'data-id', 'aria-label', 'placeholder', 'title', 'role', 'text'], 'only present attributes are listed');
    const expectedClass = 'flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium shadow-sm';
    const copyRow = async (key) => {
      await page.locator(`.pt-quick-item[data-pt-key="${key}"]`).click();
      return page.evaluate(() => window.__gmClipboard);
    };
    assert.equal(await copyRow('id'), 'quick-attrs');
    assert.equal(await copyRow('name'), 'quickName');
    assert.equal(await copyRow('data-testid'), 'quick-target');
    assert.equal(await copyRow('aria-label'), '快速字段目标');
    assert.equal(await copyRow('class'), expectedClass, 'long class value copies in full');
    assert.equal(await copyRow('tagHtml'), `<div id="quick-attrs" class="${expectedClass}" data-testid="quick-target" data-id="q-1" aria-label="快速字段目标" name="quickName" title="提示文字" placeholder="占位符" role="group">快速字段</div>`);
    assert.equal(await page.locator('.pt-quick-item[data-pt-key="tagHtml"] .pt-quick-note').count(), 0, 'text-only element has no child-tag badge');
    assert.equal(await copyRow('tag'), 'div');
    // The long class is visually truncated (ellipsis), not overflowing
    const classVal = page.locator('.pt-quick-item[data-pt-key="class"] .pt-quick-val');
    const metrics = await classVal.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    assert.ok(metrics.sw > metrics.cw, 'long value truncated visually');
    const previewBox = await page.locator('.pt-preview').boundingBox();
    const itemBox = await page.locator('.pt-quick-item[data-pt-key="class"]').boundingBox();
    assert.ok(itemBox.x >= previewBox.x - 1 && itemBox.x + itemBox.width <= previewBox.x + previewBox.width + 1, 'row fits preview width');
    // Rows scroll inside the preview instead of expanding the panel
    const scrollMetrics = await page.locator('.pt-preview').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
    assert.ok(scrollMetrics.sh > scrollMetrics.ch, `quick rows scroll inside the preview: ${JSON.stringify(scrollMetrics)}`);
    const panelBox = await page.locator('.pt-panel').boundingBox();
    const storedRatio = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings'])).panelRatio;
    assert.ok(Math.abs(panelBox.height - Math.round(storedRatio * VIEW.height)) <= 2, 'panel keeps its saved height');
    await switchTo(page, '文本');
    const fullText = await preText(page);
    assert.ok(fullText.includes('selector: #quick-attrs  (unique)'), 'full text output still available');
    assert.ok(fullText.includes('html: <div id="quick-attrs"'), 'html snippet carries attributes');
    await closePanel(page);
  });

  await test('quick tab: 完整标签 copies own tag + direct text, marks child tags without copying them', async () => {
    await pickSelector(page, '.lead');
    await page.locator('.pt-nav-btn').filter({ hasText: '父级' }).click();
    const tagRow = page.locator('.pt-quick-item[data-pt-key="tagHtml"]');
    assert.equal(await tagRow.locator('.pt-quick-key').textContent(), '完整标签');
    assert.equal(await tagRow.locator('.pt-quick-note').textContent(), '含子标签', 'child elements are marked');
    await tagRow.click();
    let copied = await page.evaluate(() => window.__gmClipboard);
    assert.equal(copied, '<div id="card" class="card"><!-- 含子标签 --></div>', 'child tags are replaced by an inline marker');
    assert.ok(!copied.includes('<h2') && !copied.includes('<button'), 'no descendant markup in the copied tag');
    await closePanel(page);

    // Empty attribute values are preserved, and direct text is kept
    await pickSelector(page, '#empty-class');
    const row2 = page.locator('.pt-quick-item[data-pt-key="tagHtml"]');
    assert.equal(await row2.locator('.pt-quick-val').textContent(), '<div id="empty-class" class="">模型</div>');
    assert.equal(await row2.locator('.pt-quick-note').count(), 0, 'no badge for a leaf element');
    await row2.click();
    copied = await page.evaluate(() => window.__gmClipboard);
    assert.equal(copied, '<div id="empty-class" class="">模型</div>');
    await closePanel(page);

    // Direct text around child elements is kept and the marker sits inside the tag pair
    await pickSelector(page, '#mixed-parent');
    const row3 = page.locator('.pt-quick-item[data-pt-key="tagHtml"]');
    assert.equal(
      await row3.locator('.pt-quick-val').textContent(),
      '<div id="mixed-parent" class="mixed">前面的文本 后面的文本<!-- 含子标签 --></div>',
    );
    await row3.click();
    copied = await page.evaluate(() => window.__gmClipboard);
    assert.equal(copied, '<div id="mixed-parent" class="mixed">前面的文本 后面的文本<!-- 含子标签 --></div>');
    assert.equal(await row3.locator('.pt-quick-note').textContent(), '含子标签');
    await closePanel(page);
  });

  await test('panel: above the minimum stays open; below the minimum closes (no snap zone)', async () => {
    const vh = VIEW.height;
    const storedBefore = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    const savedRatio = storedBefore.panelRatio;
    await pickSelector(page, '#submit-btn');
    const panel = page.locator('.pt-panel');
    let box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - Math.round(savedRatio * vh)) <= 2, `reopened at saved height ${box.height}`);
    const handle = page.locator('.pt-resize-handle');
    let hb = await handle.boundingBox();
    const cx = hb.x + hb.width / 2;
    const startY = hb.y + hb.height / 2;

    // Drag to MIN_PANEL + 5: still a valid resting height, no dismiss hint.
    const validHeight = MIN_PANEL + 5;
    await page.mouse.move(cx, startY);
    await page.mouse.down();
    await page.mouse.move(cx, startY + (box.height - validHeight), { steps: 8 });
    assert.equal(
      await handle.evaluate((el) => el.classList.contains('is-dismissing')),
      false,
      'no dismiss hint at or above the minimum',
    );
    await page.mouse.up();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - validHeight) <= 2, `valid height kept: ${box.height}`);
    assert.equal(await panel.evaluate((el) => el.classList.contains('is-open')), true);
    let stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(stored.panelRatio - validHeight / vh) < 0.01, `saved ratio ${stored.panelRatio}`);
    // At the small minimum the panel content scrolls inside the panel while
    // the handle stays pinned to the edge.
    const scrollMetrics = await page.locator('.pt-panel-scroll').evaluate((el) => ({ sh: el.scrollHeight, ch: el.clientHeight }));
    assert.ok(scrollMetrics.sh > scrollMetrics.ch, `panel content scrolls at small heights: ${JSON.stringify(scrollMetrics)}`);
    await page.locator('.pt-panel-scroll').evaluate((el) => { el.scrollTop = el.scrollHeight; });
    const actionsBox = await page.locator('.pt-actions').boundingBox();
    assert.ok(actionsBox.y >= 0 && actionsBox.y + actionsBox.height <= VIEW.height + 1, `action bar reachable by scrolling: ${JSON.stringify(actionsBox)}`);

    // Below the minimum there is no snap-back: the handle turns red and
    // releasing closes the panel immediately.
    hb = await handle.boundingBox();
    await page.mouse.move(cx, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cx, hb.y + hb.height / 2 + (validHeight - 80), { steps: 8 });
    assert.equal(
      await handle.evaluate((el) => el.classList.contains('is-dismissing')),
      true,
      'dismiss hint active below the minimum',
    );
    await page.mouse.up();
    await page.locator('.pt-panel.is-open').waitFor({ state: 'hidden', timeout: 2000 });
    assert.equal(await page.locator('.pt-hl.is-visible').count(), 0, 'highlight hidden after dismiss');
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
    stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(stored.panelRatio - validHeight / vh) < 0.01, 'dismiss must not overwrite the saved ratio');

    // Selecting again reopens at the saved height.
    await pickSelector(page, '#submit-btn');
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - validHeight) <= 2, `reopened at saved height ${box.height}`);
    await closePanel(page);
  });

  await test('panel: dock toggle moves the drawer to the top so the footer stays visible', async () => {
    const vh = VIEW.height;
    const storedBase = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    const baseHeight = Math.round(storedBase.panelRatio * vh);
    const panel = page.locator('.pt-panel');
    await pickSelector(page, '#submit-btn');
    await switchTo(page, '快捷');
    assert.equal(await panel.evaluate((el) => el.classList.contains('is-docked-bottom')), true);

    // Move to top and keep the saved height
    await page.locator('.pt-title-row .pt-icon-btn[aria-label="面板移到顶部"]').click();
    await page.locator('.pt-panel.is-docked-top').waitFor({ state: 'visible' });
    let box = await panel.boundingBox();
    assert.ok(Math.abs(box.y) <= 1, `panel attached to top: y=${box.y}`);
    assert.ok(Math.abs(box.height - baseHeight) <= 2, `keeps saved height: ${box.height}`);

    // Footer is reachable / visible below the top-docked panel
    const footerY = await page.evaluate(() => document.querySelector('footer').getBoundingClientRect().y);
    const hitTag = await page.evaluate(({ x, y }) => {
      const el = document.elementFromPoint(x, y);
      return el ? el.tagName : null;
    }, { x: VIEW.width / 2, y: footerY + 10 });
    assert.equal(hitTag, 'FOOTER', 'footer is not covered by the top-docked panel');
    let stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.panelDock, 'top');

    // Settings control can move it back to the bottom
    await openSettings(page);
    const dockRow = await settingRow(page, '面板位置');
    await dockRow.locator('.pt-seg button', { hasText: '底部' }).click();
    assert.equal(await page.locator('.pt-panel.is-docked-top').count(), 0);
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.y + box.height - vh) <= 2, `back at the bottom: ${JSON.stringify(box)}`);
    stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.panelDock, 'bottom');

    // Top-docked drag direction: pull the bottom handle down to grow, up to dismiss
    await switchTo(page, '快捷');
    await page.locator('.pt-title-row .pt-icon-btn[aria-label="面板移到顶部"]').click();
    await page.locator('.pt-panel.is-docked-top').waitFor({ state: 'visible' });
    const handle = page.locator('.pt-resize-handle');
    let hb = await handle.boundingBox();
    const cx = hb.x + hb.width / 2;
    const cy = hb.y + hb.height / 2;
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx, cy + 80, { steps: 6 });
    await page.mouse.up();
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.y) <= 1 && Math.abs(box.height - (baseHeight + 80)) <= 2, `top dock grew downward: ${JSON.stringify(box)}`);
    hb = await handle.boundingBox();
    await page.mouse.move(cx, hb.y + hb.height / 2);
    await page.mouse.down();
    await page.mouse.move(cx, 5, { steps: 10 });
    await page.mouse.up();
    await page.locator('.pt-panel.is-open').waitFor({ state: 'hidden', timeout: 2000 });
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
    stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(stored.panelRatio - (baseHeight + 80) / vh) < 0.01, 'dismissing a top-docked panel keeps the saved height');

    // Reopen: dock position and height persist
    await pickSelector(page, '#submit-btn');
    assert.equal(await page.locator('.pt-panel.is-docked-top').count(), 1);
    box = await panel.boundingBox();
    assert.ok(Math.abs(box.height - (baseHeight + 80)) <= 2, `reopened at saved height: ${box.height}`);
    // reset dock to bottom for the tests that follow
    await page.locator('.pt-title-row .pt-icon-btn[aria-label="面板移到底部"]').click();
    await closePanel(page);
  });

  await test('selector generation: data-testid, dynamic classes, escaped Tailwind class', async () => {
    // data-testid
    await pickSelector(page, '[data-testid="cancel-btn"]');
    await switchTo(page, 'JSON');
    let snap = await preJson(page);
    assert.equal(snap.element.selector, '[data-testid="cancel-btn"]');
    assert.equal(snap.element.selectorType, 'attribute');
    assert.equal(snap.element.selectorVerified, true);
    await closePanel(page);

    // dynamic css-modules classes -> structural path anchored at #card
    const dyn = page.locator('#card button').filter({ hasText: '动态类名' });
    const dynBox = await dyn.boundingBox();
    await tapFab(page);
    await page.mouse.click(dynBox.x + dynBox.width / 2, dynBox.y + dynBox.height / 2);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await switchTo(page, 'JSON');
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#card > button:nth-of-type(3)');
    assert.equal(snap.element.selectorType, 'path');
    assert.equal(snap.element.selectorVerified, true);
    await closePanel(page);

    // Tailwind-style class with a slash must be escaped and still verified
    const linkPoint = await page.evaluate(() => {
      const rects = document.querySelector('a.w-1\\/2').getClientRects();
      const r = rects[rects.length - 1];
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await tapFab(page);
    await page.mouse.click(linkPoint.x, linkPoint.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await switchTo(page, 'JSON');
    snap = await preJson(page);
    assert.equal(snap.element.selector, 'a.w-1\\/2');
    assert.equal(snap.element.selectorType, 'class');
    assert.equal(snap.element.selectorVerified, true);
    await closePanel(page);
  });

  await test('box model values and colours are extracted correctly', async () => {
    await pickSelector(page, '#box-demo');
    await switchTo(page, 'JSON');
    const snap = await preJson(page);
    assert.deepEqual(snap.element.box.margin, { top: 12, right: 20, bottom: 8, left: 4 });
    assert.deepEqual(snap.element.box.padding, { top: 10, right: 14, bottom: 6, left: 18 });
    assert.deepEqual(snap.element.box.border, { top: 3, right: 3, bottom: 3, left: 3 });
    assert.equal(snap.element.styles.backgroundColor, '#fef3c7');
    assert.equal(snap.element.styles.borderColor, '#f59e0b');
    assert.equal(snap.element.styles.borderStyle, 'solid');
    assert.equal(snap.element.styles.margin, undefined);
    assert.equal(snap.element.styles.borderTopWidth, undefined);
    await closePanel(page);
  });

  await test('settings: full detail, HTML toggle, URL strip toggle', async () => {
    await page.goto(`${base}/basic.html?token=secret123#section`);
    await inject(page);
    await pickSelector(page, '#submit-btn');
    await switchTo(page, 'JSON');
    let snap = await preJson(page);
    assert.equal(snap.url, `${base}/basic.html`, 'query/hash stripped by default');

    await openSettings(page);
    assert.equal(await page.locator('.pt-tabs .pt-tab.is-active').count(), 1, 'only settings tab is active');
    assert.equal((await page.locator('.pt-tabs .pt-tab.is-active').textContent()).trim(), '设置');
    assert.equal(
      await page.locator('.pt-tab').filter({ hasText: '快捷' }).evaluate((el) => el.classList.contains('is-active')),
      false,
      'quick tab is no longer highlighted while settings is open',
    );
    // URL strip off
    const urlRow = await settingRow(page, 'URL 去掉参数');
    await urlRow.locator('.pt-switch').click();
    await switchTo(page, 'JSON');
    snap = await preJson(page);
    assert.equal(snap.url, `${base}/basic.html?token=secret123#section`, 'full URL when strip is off');

    // detail: full
    await openSettings(page);
    const detailRow = await settingRow(page, '输出档位');
    await detailRow.locator('.pt-seg button', { hasText: '完整' }).click();
    await switchTo(page, '文本');
    let text = await preText(page);
    assert.ok(text.includes('opacity=1'), 'full mode includes opacity default');
    assert.ok(text.includes('zIndex=auto'), 'full mode includes z-index default');
    assert.ok(text.includes('overflowX=visible'));

    // back to compact
    await openSettings(page);
    await (await settingRow(page, '输出档位')).locator('.pt-seg button', { hasText: '简洁' }).click();
    await switchTo(page, '文本');
    text = await preText(page);
    assert.ok(!text.includes('opacity=1'));

    // HTML snippet off
    await openSettings(page);
    await (await settingRow(page, 'HTML 片段')).locator('.pt-switch').click();
    await switchTo(page, 'JSON');
    snap = await preJson(page);
    assert.equal(snap.element.html, '');
    await switchTo(page, '文本');
    text = await preText(page);
    assert.ok(!text.includes('\nhtml:'), 'html line hidden');

    // persisted in GM store
    const stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.includeHtml, false);
    assert.equal(stored.stripUrlQuery, false);
    assert.equal(stored.detail, 'compact');
  });

  await test('removed element shows a notice instead of crashing', async () => {
    await switchTo(page, 'JSON');
    await page.evaluate(() => document.getElementById('submit-btn').remove());
    await page.locator('.pt-notice.is-visible').waitFor({ state: 'visible', timeout: 2000 });
    const notice = await page.locator('.pt-notice').textContent();
    assert.ok(notice.includes('元素已不在页面中'), `notice=${notice}`);
    const hlVisible = await page.locator('.pt-hl.is-visible').count();
    assert.equal(hlVisible, 0);
  });

  await test('site disable removes UI and script menu re-enables it', async () => {
    await closePanel(page);
    await tapFab(page);
    const { x, y } = await pageCenter(page, '#card');
    await page.mouse.click(x, y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await openSettings(page);
    await page.locator('.pt-set-action-btn--danger').click();
    await page.locator('.pt-fab').waitFor({ state: 'detached', timeout: 3000 });
    assert.equal(await page.locator('.pt-panel').count(), 0);
    assert.equal(await page.locator('[data-pt-host]').count(), 0);

    // menu command 1 re-enables the site and enters pick mode
    await page.evaluate(() => window.__gmMenu[0].fn());
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible', timeout: 3000 });
    const stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.deepEqual(stored.disabledSites, []);
    // exit pick mode so the floating button comes back
    await page.locator('.pt-hint-exit').click();
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible', timeout: 3000 });
  });

  await test('script menu toggles the floating button and state persists', async () => {
    assert.equal(await page.evaluate(() => window.__gmMenu.length), 2);
    await page.evaluate(() => window.__gmMenu[1].fn());
    await page.locator('.pt-fab').waitFor({ state: 'hidden' });
    let stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.fabVisible, false);
    await page.evaluate(() => window.__gmMenu[1].fn());
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
    stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.fabVisible, true);
  });

  await test('expanded fab auto-collapses after idle and can be expanded again', async () => {
    const fab = page.locator('.pt-fab');
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), true);
    const pt = await collapsedFabPoint(fab);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(230);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), false);
    await page.waitForTimeout(2750);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), true);
    assert.equal(await fab.getAttribute('aria-label'), '展开悬浮球');
    const box = await fab.boundingBox();
    assert.ok(box.x > VIEW.width - 30, `auto-collapsed back to edge, x=${box.x}`);
  });

  await test('settings: fab collapsed opacity and auto-collapse delay are configurable', async () => {
    await pickSelector(page, '#card');
    await openSettings(page);
    const opRow = await settingRow(page, '收起透明度');
    const timeRow = await settingRow(page, '自动收起时间');
    const opInput = opRow.locator('input[type="range"]');
    const timeInput = timeRow.locator('input[type="range"]');
    assert.equal(await opInput.inputValue(), '55');
    assert.equal(await timeInput.inputValue(), '2.5');
    await opInput.evaluate((el) => {
      el.value = '40';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await timeInput.evaluate((el) => {
      el.value = '1';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    assert.equal((await opRow.locator('.pt-set-range-val').textContent()).trim(), '40%');
    assert.equal((await timeRow.locator('.pt-set-range-val').textContent()).trim(), '1.0 秒');
    const stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.fabCollapsedOpacity, 0.4);
    assert.equal(stored.fabAutoCollapseMs, 1000);

    await closePanel(page);
    const fab = page.locator('.pt-fab');
    await fab.waitFor({ state: 'visible' });
    await page.waitForTimeout(240);
    assert.equal(await fab.evaluate((el) => getComputedStyle(el).opacity), '0.4');
    const pt = await collapsedFabPoint(fab);
    await page.mouse.click(pt.x, pt.y);
    await page.waitForTimeout(230);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), false);
    await page.waitForTimeout(1300);
    assert.equal(await fab.evaluate((el) => el.classList.contains('is-collapsed')), true);
  });

  await test('floating button can be dragged to the left edge and position is saved', async () => {
    const fab = page.locator('.pt-fab');
    const { x: sx, y: sy } = await collapsedFabPoint(fab);
    await page.mouse.move(sx, sy);
    await page.mouse.down();
    await page.mouse.move(sx - 80, sy - 40, { steps: 4 });
    await page.mouse.move(40, 420, { steps: 6 });
    await page.mouse.up();
    await page.waitForTimeout(260);
    assert.equal(
      await fab.evaluate((el) => el.classList.contains('is-collapsed')),
      false,
      'dragging expands the ball and it stays expanded briefly',
    );
    const after = await fab.boundingBox();
    assert.ok(after.x < 20, `fab snapped left, x=${after.x}`);
    const stored = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.equal(stored.fab.side, 'left');
    assert.ok(Math.abs(stored.fab.yRatio - (after.y + 23) / VIEW.height) < 0.03);
  });

  await test('page had no runtime errors', async () => {
    assert.deepEqual(page.__errors || [], []);
  });

  await context.close();
}

async function touchFlow() {
  const { context, page } = await newPage({ touch: true });
  await page.goto(`${base}/basic.html`);
  await inject(page);
  const client = await context.newCDPSession(page);

  async function touchDrag(x0, y0, x1, y1, steps = 8) {
    await client.send('Input.dispatchTouchEvent', {
      type: 'touchStart',
      touchPoints: [{ x: x0, y: y0, id: 1 }],
    });
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      await client.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: x0 + (x1 - x0) * t, y: y0 + (y1 - y0) * t, id: 1 }],
      });
      await page.waitForTimeout(12);
    }
    // small pause before lifting so no momentum is applied
    await page.waitForTimeout(120);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(120);
  }

  await test('touch: tap FAB, drag scrolls the page, tap picks without page clicks', async () => {
    await tapFabTouch(page);
    assert.equal(await page.locator('.pt-hl.is-visible').count(), 0, 'touch picking has no hover preview');

    const before = await page.evaluate(() => window.scrollY);
    await touchDrag(200, 560, 200, 380);
    const after = await page.evaluate(() => window.scrollY);
    assert.ok(after - before > 100, `scroll moved: ${before} -> ${after}`);
    assert.equal(await page.locator('.pt-panel.is-open').count(), 0, 'drag must not pick');
    assert.equal(await page.evaluate(() => window.__pageClicks.length), 0, 'no page clicks during drag');
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible' });

    // The drag already proved scrolling; center the target explicitly so this
    // test is independent of fixture height changes.
    await page.evaluate(() => document.getElementById('scroll-card').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(100);
    const h2Box = await pageCenter(page, '#scroll-card h2');
    await page.touchscreen.tap(h2Box.x, h2Box.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });

    // drag the drawer handle with touch to make the panel taller
    const panel = page.locator('.pt-panel');
    const beforeH = (await panel.boundingBox()).height;
    const hb = await page.locator('.pt-resize-handle').boundingBox();
    const cx = hb.x + hb.width / 2;
    const cy = hb.y + hb.height / 2;
    await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy, id: 1 }] });
    for (let i = 1; i <= 6; i++) {
      await client.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: cx, y: cy - (90 * i) / 6, id: 1 }] });
      await page.waitForTimeout(12);
    }
    await page.waitForTimeout(120);
    await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await page.waitForTimeout(80);
    const afterH = (await panel.boundingBox()).height;
    assert.ok(afterH - beforeH > 70 && afterH - beforeH < 110, `touch resize: ${beforeH} -> ${afterH}`);
    const storedTouch = JSON.parse(await page.evaluate(() => window.__gmStore['pocket-devtools:settings']));
    assert.ok(Math.abs(storedTouch.panelRatio - afterH / VIEW.height) < 0.02, 'touch-resized ratio saved');

    // the picker tap earlier was a real tap and UI interactions stay isolated
    assert.equal(await page.evaluate(() => window.__pageClicks.length), 0);
    await page.locator('.pt-tab').filter({ hasText: 'JSON' }).click();
    let snap = await preJson(page);
    assert.equal(snap.element.tag, 'h2');
    assert.equal(snap.element.selector, '#scroll-card > h2');
    await page.locator('.pt-icon-btn[aria-label="关闭面板"]').click();
  });

  await test('touch: dragging inside an inner scroll container scrolls it first', async () => {
    await tapFabTouch(page);
    const box = await page.locator('#scroll-box').boundingBox();
    // make sure the box is inside the viewport
    await page.evaluate(() => document.getElementById('scroll-box').scrollIntoView({ block: 'center' }));
    await page.waitForTimeout(100);
    const b2 = await page.locator('#scroll-box').boundingBox();
    const pageBefore = await page.evaluate(() => window.scrollY);
    const innerBefore = await page.evaluate(() => document.getElementById('scroll-box').scrollTop);
    await touchDrag(200, b2.y + b2.height - 20, 200, b2.y + 20);
    const innerAfter = await page.evaluate(() => document.getElementById('scroll-box').scrollTop);
    const pageAfter = await page.evaluate(() => window.scrollY);
    assert.ok(innerAfter - innerBefore > 40, `inner scrolled: ${innerBefore} -> ${innerAfter}`);
    assert.ok(Math.abs(pageAfter - pageBefore) <= 2, `page stayed put: ${pageBefore} -> ${pageAfter}`);

    // bring the last item into view inside the container, then tap it
    await page.evaluate(() => {
      const box = document.getElementById('scroll-box');
      box.scrollTop = box.scrollHeight;
    });
    await page.waitForTimeout(80);
    const last = await pageCenter(page, '#inner-last');
    await page.touchscreen.tap(last.x, last.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await page.locator('.pt-tab').filter({ hasText: 'JSON' }).click();
    const snap = await preJson(page);
    assert.equal(snap.element.selector, '#inner-last');
    void box;
  });

  await test('touch: picker can select an element far below after programmatic scroll', async () => {
    await page.locator('.pt-btn--spaced', { hasText: '重选' }).click();
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible' });
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await page.waitForTimeout(120);
    const target = await pageCenter(page, '#far-btn');
    await page.touchscreen.tap(target.x, target.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await page.locator('.pt-tab').filter({ hasText: 'JSON' }).click();
    const snap = await preJson(page);
    assert.equal(snap.element.selector, '#far-btn');
    assert.ok(snap.viewport.scrollY > 300, `scrollY=${snap.viewport.scrollY}`);
  });

  await test('touch: exit button in hint bar leaves pick mode', async () => {
    await page.locator('.pt-btn--spaced', { hasText: '重选' }).click();
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'visible' });
    const exitBox = await page.locator('.pt-hint-exit').boundingBox();
    await page.touchscreen.tap(exitBox.x + exitBox.width / 2, exitBox.y + exitBox.height / 2);
    await page.locator('.pt-overlay.is-active').waitFor({ state: 'detached', timeout: 2000 }).catch(() => {});
    assert.equal(await page.locator('.pt-overlay.is-active').count(), 0);
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
    assert.equal(
      await page.locator('.pt-fab').evaluate((el) => el.classList.contains('is-collapsed')),
      true,
      'fab returns collapsed after leaving pick mode',
    );
  });

  await test('touch: pulling the drawer handle far down closes and exits', async () => {
    await page.evaluate(() => window.scrollTo(0, 0));
    await tapFabTouch(page);
    const target = await pageCenter(page, '#submit-btn');
    await page.touchscreen.tap(target.x, target.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    const handleBox = await page.locator('.pt-resize-handle').boundingBox();
    const cx = handleBox.x + handleBox.width / 2;
    await touchDrag(cx, handleBox.y + handleBox.height / 2, cx, VIEW.height - 6, 10);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'hidden', timeout: 2000 });
    assert.equal(await page.locator('.pt-hl.is-visible').count(), 0, 'highlight hidden after touch dismiss');
    await page.locator('.pt-fab.is-visible').waitFor({ state: 'visible' });
    assert.equal(await page.evaluate(() => window.scrollY), 0, 'dragging the handle must not scroll the page');
    assert.equal(await page.evaluate(() => window.__pageClicks.length), 0, 'no page clicks leaked');
  });

  await test('touch: no runtime errors', async () => {
    assert.deepEqual(page.__errors || [], []);
  });

  await context.close();
}

async function shadowFlow() {
  const { context, page } = await newPage();
  await page.goto(`${base}/shadow.html`);
  await inject(page);

  await test('open shadow root: inner element is picked with >>> selector', async () => {
    const rect = await page.evaluate(() => {
      const host = document.querySelector('#open-host');
      const btn = host.shadowRoot.querySelector('[data-testid="inner-btn"]');
      const r = btn.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    await tapFab(page);
    await page.mouse.click(rect.x + rect.width / 2, rect.y + rect.height / 2);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    assert.ok((await page.locator('.pt-badge--shadow').isVisible()), 'shadow badge visible');
    await switchTo(page, 'JSON');
    const snap = await preJson(page);
    assert.equal(snap.element.inShadowRoot, true);
    assert.equal(snap.element.selectorType, 'shadow');
    assert.equal(snap.element.selectorVerified, true);
    assert.equal(snap.element.selector, '#open-host >>> [data-testid="inner-btn"]');
    assert.equal(snap.element.styles.backgroundColor, '#7c3aed');
    assert.deepEqual(snap.element.box.padding, { top: 8, right: 14, bottom: 8, left: 14 });
    assert.equal(snap.element.text, '影子按钮');
    console.log('shadow selector:', snap.element.selector);
  });

  await test('shadow breadcrumb includes host and inner ancestors', async () => {
    const labels = await page.locator('.pt-crumb').allTextContents();
    console.log('shadow crumbs:', labels.join(' › '));
    assert.ok(labels.some((l) => l.includes('div#open-host')));
    assert.ok(labels.some((l) => l.includes('div.wrap')));
    const wrapCrumb = page.locator('.pt-crumb').filter({ hasText: 'div.wrap' });
    await wrapCrumb.click();
    const snap = await preJson(page);
    assert.equal(snap.element.selector, '#open-host >>> div.wrap');
    assert.equal((await page.locator('.pt-tag').textContent()).trim(), '<div>');
  });

  await test('shadow: parent/child buttons cross the shadow boundary and list shadow children', async () => {
    const parentBtn = page.locator('.pt-nav-btn').filter({ hasText: '父级' });
    const childBtn = page.locator('.pt-nav-btn').filter({ hasText: /^子级/ });
    // currently div.wrap is selected from the breadcrumb test
    assert.equal((await childBtn.textContent()).trim(), '子级 2');
    await childBtn.click();
    const bar = page.locator('.pt-children-bar');
    await bar.waitFor({ state: 'visible' });
    const chips = await bar.locator('.pt-child-chip').allTextContents();
    console.log('shadow child chips:', chips.join(' | '));
    assert.equal(chips.length, 2);
    assert.ok(chips.some((c) => c.includes('影子按钮')));
    await bar.locator('.pt-child-chip').filter({ hasText: '影子按钮' }).click();
    let snap = await preJson(page);
    assert.equal(snap.element.selector, '#open-host >>> [data-testid="inner-btn"]');
    // parent of the inner button is div.wrap; parent again is the host in the light DOM
    await parentBtn.click();
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#open-host >>> div.wrap');
    await parentBtn.click();
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#open-host');
    assert.equal(snap.element.tag, 'div');
    assert.equal(snap.element.inShadowRoot, false);
    // host has no light children; its open shadow root's top-level child is div.wrap
    assert.equal((await childBtn.textContent()).trim(), '子级');
    await childBtn.click();
    snap = await preJson(page);
    assert.equal(snap.element.selector, '#open-host >>> div.wrap');
  });

  await test('shadow: scrolling an inner container inside shadow DOM works', async () => {
    await page.locator('.pt-icon-btn[aria-label="关闭面板"]').click();
    await tapFab(page);
    const box = await page.evaluate(() => {
      const host = document.querySelector('#open-host');
      const el = host.shadowRoot.querySelector('#inner-scroll');
      const r = el.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    });
    await page.mouse.move(box.x + 30, box.y + box.height - 10);
    await page.mouse.down();
    await page.mouse.move(box.x + 30, box.y + 5, { steps: 6 });
    await page.waitForTimeout(120);
    await page.mouse.up();
    await page.waitForTimeout(100);
    const scrollTop = await page.evaluate(() => {
      return document.querySelector('#open-host').shadowRoot.querySelector('#inner-scroll').scrollTop;
    });
    assert.ok(scrollTop > 0, `inner shadow container scrolled: ${scrollTop}`);
    // exit picker
    await page.locator('.pt-hint-exit').click();
  });

  await test('closed shadow root: host element is picked instead of crashing', async () => {
    await tapFab(page);
    const box = await page.locator('#closed-host').boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + 12);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    await switchTo(page, 'JSON');
    const snap = await preJson(page);
    assert.equal(snap.element.tag, 'div');
    assert.equal(snap.element.selector, '#closed-host');
    assert.equal(snap.element.inShadowRoot, false);
  });

  await test('shadow flow: no runtime errors', async () => {
    assert.deepEqual(page.__errors || [], []);
  });

  await context.close();
}

async function cspFlow(name, gmShimChoice, expectMode) {
  const { context, page } = await newPage({ gmShim: gmShimChoice });
  await page.goto(`${base}/csp.html`);
  await inject(page);

  await test(`${name}: UI is styled and pick flow works (expect ${expectMode})`, async () => {
    const info = await page.evaluate(() => {
      const host = document.querySelector('[data-pt-host]');
      return {
        hasShadow: !!(host && host.shadowRoot),
        hostId: host ? host.id : '',
        hostClass: host ? host.className : '',
      };
    });
    if (expectMode === 'shadow') {
      assert.equal(info.hasShadow, true, 'shadow root present');
    } else {
      assert.equal(info.hasShadow, false, 'light DOM fallback');
      assert.equal(info.hostId, '__pt_root');
    }
    const fab = page.locator('.pt-fab');
    assert.equal(await fab.isVisible(), true);
    const bg = await fab.evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(bg, 'rgb(37, 99, 235)', 'fab styles applied');
    const box = await fab.boundingBox();
    assert.ok(box.x > VIEW.width - 70, `fab positioned at right edge, x=${box.x}`);

    await tapFab(page);
    const hint = await page.locator('.pt-hint').boundingBox();
    assert.ok(hint && hint.y < 40, 'hint bar positioned at top');
    const target = await pageCenter(page, '#csp-btn');
    await page.mouse.click(target.x, target.y);
    await page.locator('.pt-panel.is-open').waitFor({ state: 'visible' });
    const panelBg = await page.locator('.pt-panel').evaluate((el) => getComputedStyle(el).backgroundColor);
    assert.equal(panelBg, 'rgb(255, 255, 255)', 'panel styles applied');
    assert.equal((await page.locator('.pt-quick-item[data-pt-key="tag"] .pt-quick-val').textContent()).trim(), 'button', 'quick tab works under CSP');
    await switchTo(page, '文本');
    const text = await preText(page);
    assert.ok(text.includes('selector: #csp-btn  (unique)'), 'snapshot built');
    await page.locator('.pt-actions .pt-btn--primary').click();
    assert.ok((await page.evaluate(() => window.__gmClipboard)).includes('selector: #csp-btn'));
  });

  await test(`${name}: no runtime errors`, async () => {
    assert.deepEqual(page.__errors || [], []);
  });

  await context.close();
}

async function narrowFlow() {
  const { context, page } = await newPage({ viewport: { width: 320, height: 640 } });
  await page.goto(`${base}/basic.html`);
  await inject(page);

  await test('narrow screen (320px): action bar and child chooser do not clip', async () => {
    await pickSelector(page, '#card');
    const actions = await page.locator('.pt-actions').boundingBox();
    const buttons = await page.locator('.pt-actions .pt-btn').all();
    assert.equal(buttons.length, 3, 'copy, reselect, locate');
    for (const btn of buttons) {
      const bb = await btn.boundingBox();
      assert.ok(bb.x >= actions.x - 1 && bb.x + bb.width <= actions.x + actions.width + 1, `button within bar: ${JSON.stringify(bb)}`);
      const clipped = await btn.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      assert.equal(clipped, false, `button text not clipped: ${await btn.textContent()}`);
    }
    const navButtons = await page.locator('.pt-nav-btn').all();
    assert.equal(navButtons.length, 3, 'parent, child and descendants buttons');
    for (const btn of navButtons) {
      const bb = await btn.boundingBox();
      assert.ok(bb.x >= 0 && bb.x + bb.width <= 320, `nav button within viewport: ${JSON.stringify(bb)}`);
      const clipped = await btn.evaluate((el) => el.scrollWidth > el.clientWidth + 1);
      assert.equal(clipped, false, `nav button text not clipped: ${await btn.textContent()}`);
    }
    const crumbs = await page.locator('.pt-crumbs').boundingBox();
    assert.ok(crumbs.width >= 120, `breadcrumbs still have room: ${crumbs.width}`);
    const titleMetrics = await page.locator('.pt-title-row').evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    assert.ok(titleMetrics.sw <= titleMetrics.cw + 1, `title row fits without overflow: ${JSON.stringify(titleMetrics)}`);
    const dockBtn = page.locator('.pt-title-row .pt-icon-btn[aria-label="面板移到顶部"]');
    const db = await dockBtn.boundingBox();
    assert.ok(db.x >= 0 && db.x + db.width <= 320, 'dock toggle visible on narrow screens');
    const tagHtmlRow = page.locator('.pt-quick-item[data-pt-key="tagHtml"]');
    const rowMetrics = await tagHtmlRow.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    assert.ok(rowMetrics.sw <= rowMetrics.cw + 1, `tagHtml row fits on narrow screens: ${JSON.stringify(rowMetrics)}`);
    assert.ok(await tagHtmlRow.locator('.pt-quick-note').isVisible(), '含子标签 badge visible on narrow screens');
    // Panel default height (55% of 640 = 352px) leaves a usable preview
    const panelBox = await page.locator('.pt-panel').boundingBox();
    assert.ok(Math.abs(panelBox.height - 352) <= 2, `panel height ${panelBox.height}`);
    const previewBox = await page.locator('.pt-preview').boundingBox();
    assert.ok(previewBox.height >= 60, `preview height ${previewBox.height}`);

    // Child chooser appears and scrolls horizontally rather than wrapping
    await page.locator('.pt-nav-btn').filter({ hasText: /^子级/ }).click();
    const bar = page.locator('.pt-children-bar');
    await bar.waitFor({ state: 'visible' });
    const barBox = await bar.boundingBox();
    assert.ok(barBox.width <= 320 && barBox.x >= -1, 'chooser bar fits panel width');
    const scrollable = await bar.evaluate((el) => el.scrollWidth > el.clientWidth);
    assert.equal(scrollable, true, 'chooser content scrolls horizontally on narrow screens');
    const barMetrics = await bar.evaluate((el) => ({ sw: el.scrollWidth, cw: el.clientWidth }));
    assert.ok(barMetrics.sw > barMetrics.cw);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= 320), 'page is not pushed horizontally');
  });

  await test('narrow screen: no runtime errors', async () => {
    assert.deepEqual(page.__errors || [], []);
  });

  await context.close();
}

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
browser = await chromium.launch();
console.log('basic flow (mouse):');
await basicFlow();
console.log('touch flow:');
await touchFlow();
console.log('shadow DOM flow:');
await shadowFlow();
console.log('CSP flow (constructed stylesheet):');
await cspFlow('csp + constructed stylesheet', gmShim, 'shadow');
console.log('CSP flow (light DOM fallback):');
await cspFlow('csp + no constructable stylesheet', gmShimNoConstructable, 'light');
console.log('narrow screen flow:');
await narrowFlow();
await browser.close();
server.close();

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} tests passed`);
if (failed.length > 0) {
  console.log('failed: ' + failed.map((f) => f.name).join('; '));
  process.exit(1);
}
