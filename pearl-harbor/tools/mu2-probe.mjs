#!/usr/bin/env node
// Small interactive probe of the production boot path (debug aid for tools/mu2-ui.mjs):
//   node tools/mu2-probe.mjs --w 1280 --h 720 "keys..."   e.g. "i Escape ArrowRight ArrowLeft Enter"
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2), o = {}, rest = [];
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = argv[++i]; else rest.push(argv[i]);
const W = +(o.w || 1280), H = +(o.h || 720);
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' }[path.extname(file)] || 'application/octet-stream' });
  if (req.method === 'HEAD') { res.end(); return; } fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H } })).newPage();
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.goto(`http://127.0.0.1:${server.address().port}/index.html?q=low&pr=1&nosys=${o.nosys || 'clouds,vegetation,terrain,ocean,fx,weapons,aircraft,sky'}`);
await page.waitForSelector('.ph-opening.ph-on', { timeout: 600000 });
await page.evaluate(() => { window.__ev = []; const app = window.__ph.app; for (const n of ['begin', 'seek']) app.events.on(n, (e) => window.__ev.push([n, JSON.stringify(e)])); document.addEventListener('keydown', (e) => window.__ev.push(['key', e.code, e.target && (e.target.className || e.target.tagName)]), true); });
const ae = () => page.evaluate(() => { const a = document.activeElement; return `${a && a.tagName}.${a && a.className} "${a && (a.textContent || '').slice(0, 30)}"`; });
console.log('focus', await ae());
for (const k of (rest[0] || '').split(' ').filter(Boolean)) { await page.keyboard.press(k); await page.waitForTimeout(600); console.log(k, '->', await ae()); }
console.log(JSON.stringify(await page.evaluate(() => window.__ev)));
await browser.close(); server.close();
