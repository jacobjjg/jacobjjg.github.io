// Shared by the tools/pf-*.mjs performance tools: static server, headless Chromium (software WebGL), argument parsing.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.bin': 'application/octet-stream', '.md': 'text/markdown', '.woff2': 'font/woff2' };

export function args() {
  const a = process.argv.slice(2), o = {};
  for (let i = 0; i < a.length; i++) {
    if (!a[i].startsWith('--')) continue;
    const k = a[i].slice(2);
    if (i + 1 < a.length && !a[i + 1].startsWith('--')) o[k] = a[++i]; else o[k] = true;
  }
  return o;
}

/** overrides: { 'src/main.js': '/abs/other/file.js' } serves another file under that path (before / after comparisons without touching the tree). */
export function serve(overrides = {}) {
  const server = http.createServer((req, res) => {
    try {
      let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
      if (p.endsWith('/')) p += 'index.html';
      const rel = p.replace(/^\/+/, '');
      const file = overrides[rel] ? path.resolve(overrides[rel]) : path.join(ROOT, p);
      if ((!overrides[rel] && !file.startsWith(ROOT)) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
      res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
      if (req.method === 'HEAD') { res.end(); return; }
      fs.createReadStream(file).pipe(res);
    } catch (e) { res.writeHead(500); res.end(String(e)); }
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

export async function launch() {
  const { chromium } = require('playwright');
  return chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--disable-gpu-vsync', '--mute-audio'] });
}

/** Open the app; returns { page, errors (console + page errors, live array) }. */
export async function openPage(browser, url, { w = 960, h = 540, timeout = 600000, dpr = 1 } = {}) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push('[pageerror] ' + (e.stack || e.message)));
  page.on('response', (r) => { if (r.status() >= 400 && r.request().method() !== 'HEAD') errors.push(`[http ${r.status()}] ${r.url()}`); });
  await page.goto(url, { waitUntil: 'load', timeout });
  await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout });
  const boot = await page.evaluate(() => window.__ph.ready);
  return { page, errors, boot };
}

export const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
export const pad = (v, n) => String(v).padStart(n);
