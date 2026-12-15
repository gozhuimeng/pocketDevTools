import { build, context } from 'esbuild';
import { readFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = dirname(fileURLToPath(import.meta.url));
const pkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const watch = process.argv.includes('--watch');
const minify = process.env.MINIFY === '1';

const banner = `// ==UserScript==
// @name         Pocket DevTools
// @name:zh-CN   Pocket DevTools - 移动端元素检查器
// @namespace    https://github.com/gozhuimeng/pocketDevTools
// @version      ${pkg.version}
// @description  Mobile element inspector: tap an element to highlight it and copy its tag, unique selector, size, box model and key computed styles as text or JSON.
// @description:zh-CN  移动端元素检查器：点选页面元素，高亮并复制标签、唯一选择器、尺寸、盒模型与关键计算样式（文本 / JSON）。
// @author       Zephyr.M.
// @license      MIT
// @match        *://*/*
// @run-at       document-idle
// @noframes
// @grant        GM_setClipboard
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_registerMenuCommand
// @grant        GM_addStyle
// ==/UserScript==`;

const outfile = resolve(root, 'dist/pocket-devtools.user.js');
mkdirSync(dirname(outfile), { recursive: true });

const options = {
  entryPoints: [resolve(root, 'src/main.ts')],
  bundle: true,
  format: 'iife',
  target: ['es2018'],
  charset: 'utf8',
  outfile,
  banner: { js: banner },
  legalComments: 'none',
  minify,
  sourcemap: false,
  logLevel: 'info',
};

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
  console.log('[watch] building, Ctrl+C to stop');
} else {
  await build(options);
}
