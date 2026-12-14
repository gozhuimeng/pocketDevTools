#!/usr/bin/env node
// Temporary HTTP server for installing the built userscript on a phone over LAN.
// Usage: npm run serve [-- --port 8787]
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const distFile = path.join(root, 'dist', 'pocket-devtools.user.js');
const SCRIPT_NAME = 'pocket-devtools.user.js';
const SCRIPT_PATH = `/${SCRIPT_NAME}`;

const args = process.argv.slice(2);
const argValue = (name, fallback) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};

if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run serve -- [--port 8787] [--host 0.0.0.0]');
  console.log('Serves dist/pocket-devtools.user.js for installation on a phone.');
  process.exit(0);
}

const port = Number(argValue('--port', process.env.PORT || '8787'));
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid port: ${argValue('--port', process.env.PORT || '8787')}`);
  process.exit(1);
}
const host = argValue('--host', '0.0.0.0');

function lanAddresses() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const name of Object.keys(ifaces)) {
    for (const info of ifaces[name] || []) {
      if (info.family === 'IPv4' && !info.internal) out.push({ name, address: info.address });
    }
  }
  return out;
}

function isWsl() {
  if (process.env.WSL_DISTRO_NAME) return true;
  try {
    return /microsoft/i.test(fs.readFileSync('/proc/version', 'utf8'));
  } catch {
    return false;
  }
}

function windowsHostIp() {
  try {
    const text = fs.readFileSync('/etc/resolv.conf', 'utf8');
    const m = /^\s*nameserver\s+(\d+\.\d+\.\d+\.\d+)/m.exec(text);
    return m ? m[1] : null;
  } catch {
    return null;
  }
}

function readScriptInfo() {
  if (!fs.existsSync(distFile)) return null;
  const stat = fs.statSync(distFile);
  let version = 'unknown';
  try {
    const head = fs.readFileSync(distFile, 'utf8').slice(0, 2048);
    const m = /@version\s+([^\s]+)/.exec(head);
    if (m) version = m[1];
  } catch {
    /* ignore */
  }
  return { size: stat.size, mtime: stat.mtime, version };
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (ch) => {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
  });
}

function indexPage() {
  const info = readScriptInfo();
  const status = info
    ? `版本 ${escapeHtml(info.version)} · ${(info.size / 1024).toFixed(1)} KB · 更新于 ${escapeHtml(info.mtime.toLocaleString())}`
    : '尚未构建：请先在电脑上执行 npm run build';
  return `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Pocket DevTools 安装</title>
<style>
  body { margin: 0; padding: 28px 20px; font-family: -apple-system, BlinkMacSystemFont, "PingFang SC", "Noto Sans SC", sans-serif; color: #111827; background: #f8fafc; line-height: 1.6; }
  .card { max-width: 520px; margin: 0 auto; background: #fff; border-radius: 16px; padding: 24px 20px; box-shadow: 0 6px 24px rgba(0,0,0,.08); }
  h1 { font-size: 20px; margin: 0 0 6px; }
  .meta { color: #6b7280; font-size: 13px; margin-bottom: 18px; word-break: break-all; }
  .btn { display: block; text-align: center; background: #2563eb; color: #fff; text-decoration: none; font-weight: 600; font-size: 16px; padding: 13px 16px; border-radius: 10px; margin: 16px 0; }
  .btn[aria-disabled="true"] { background: #9ca3af; pointer-events: none; }
  .tip { font-size: 13px; color: #374151; background: #f3f4f6; border-radius: 10px; padding: 10px 12px; margin-top: 14px; }
  code { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 12px; word-break: break-all; }
</style>
</head>
<body>
  <div class="card">
    <h1>Pocket DevTools</h1>
    <div class="meta">${status}</div>
    <a class="btn" href="${SCRIPT_PATH}" ${info ? '' : 'aria-disabled="true"'}>安装 / 更新油猴脚本</a>
    <div class="tip">
      在 Via 中点击上方按钮，弹出脚本安装页后确认安装或更新即可。<br>
      若点击后只显示源码，请确认地址以 <code>.user.js</code> 结尾，或在 Via 中改用“打开链接”方式重新打开。<br>
      安装完成后，电脑上的这个临时服务就可以关闭了（终端 Ctrl+C）。
    </div>
  </div>
</body>
</html>`;
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
  const pathname = decodeURIComponent(url.pathname);
  const isHead = req.method === 'HEAD';
  const send = (status, headers, body) => {
    res.writeHead(status, { 'Cache-Control': 'no-store, no-cache, must-revalidate', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(isHead ? undefined : body);
  };

  if (req.method !== 'GET' && req.method !== 'HEAD') {
    send(405, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Method Not Allowed');
    return;
  }

  if (pathname === SCRIPT_PATH) {
    let body;
    try {
      body = fs.readFileSync(distFile);
    } catch {
      send(404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'dist/pocket-devtools.user.js 不存在，请先在电脑上执行 npm run build');
      return;
    }
    send(
      200,
      {
        'Content-Type': 'text/javascript; charset=utf-8',
        'Content-Disposition': `inline; filename="${SCRIPT_NAME}"`,
        'Content-Length': String(body.length),
      },
      body,
    );
    return;
  }

  if (pathname === '/' || pathname === '/index.html') {
    const body = Buffer.from(indexPage(), 'utf8');
    send(200, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': String(body.length) }, body);
    return;
  }

  if (pathname === '/healthz') {
    send(200, { 'Content-Type': 'application/json; charset=utf-8' }, JSON.stringify({ ok: true, hasBuild: fs.existsSync(distFile) }));
    return;
  }

  send(404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not Found');
});

server.on('error', (err) => {
  if (err && err.code === 'EADDRINUSE') {
    console.error(`端口 ${port} 已被占用，换一个端口试试：npm run serve -- --port ${port + 1}`);
  } else {
    console.error('服务启动失败：', err);
  }
  process.exit(1);
});

server.listen(port, host, () => {
  const addrs = lanAddresses();
  const info = readScriptInfo();
  console.log('');
  console.log('Pocket DevTools 临时安装服务已启动（Ctrl+C 停止）');
  console.log(info ? `构建：v${info.version}，${(info.size / 1024).toFixed(1)} KB` : '警告：dist/pocket-devtools.user.js 不存在，请先执行 npm run build');
  console.log('');
  console.log('手机与电脑在同一局域网时，用手机浏览器打开：');
  if (addrs.length === 0) {
    console.log(`  http://<本机 IP>:${port}/`);
  } else {
    for (const a of addrs) console.log(`  http://${a.address}:${port}/    （${a.name}）`);
  }
  console.log(`  本机访问：http://localhost:${port}/`);
  console.log(`  脚本直链：http://<上面的地址>:${port}${SCRIPT_PATH}`);
  console.log('');

  if (isWsl()) {
    const ip = addrs.length > 0 ? addrs[0].address : '<WSL IP>';
    const winIp = windowsHostIp();
    console.log('检测到当前在 WSL 中运行。Windows 11 镜像网络模式下上面的地址通常可直接访问；');
    console.log('如果是默认 NAT 模式（手机打不开上面的地址），请在 Windows 管理员 PowerShell 中执行端口转发与防火墙放行：');
    console.log(`  netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=${port} connectaddress=${ip} connectport=${port}`);
    console.log(`  New-NetFirewallRule -DisplayName "PocketDevTools ${port}" -Direction Inbound -Protocol TCP -LocalPort ${port} -Action Allow`);
    console.log('然后用手机浏览器打开：http://<Windows 电脑的局域网 IP>:' + port + '/');
    console.log('（Windows 局域网 IP 可用 ipconfig 查看；安装完成后可删除转发：');
    console.log(`  netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=${port}）`);
    if (winIp) console.log(`（/etc/resolv.conf 中的 Windows 宿主地址为 ${winIp}，仅用于参考）`);
    console.log('');
  }
});

const shutdown = () => {
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 500).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
