#!/usr/bin/env node
// Interface smoke test of the PRODUCTION boot path (no dev / manual parameters, real animation loop):
// loading screen -> title screen -> "Explore the morning" (the 'begin' event, audio start) -> H (clean frame) -> film -> end.
// tools/shot.mjs always runs in dev + manual mode and therefore never shows any of this.
//   node tools/uiq-boot.mjs --out DIR [--w 960 --h 540] [--query "script=demo"]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.md': 'text/markdown' };
const a = process.argv.slice(2), o = {};
for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) o[a[i].slice(2)] = i + 1 < a.length && !a[i + 1].startsWith('--') ? a[++i] : true;
const W = +(o.w || 960), H = +(o.h || 540), out = path.resolve(o.out || '.');
fs.mkdirSync(out, { recursive: true });

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const q = new URLSearchParams(o.query || 'script=demo');
if (!q.has('q')) q.set('q', 'low');
q.set('pr', '1');
const url = `http://127.0.0.1:${server.address().port}/index.html?${q}`;
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const report = { url, steps: [] };
const shot = async (name) => { const f = path.join(out, name); await page.screenshot({ path: f, timeout: 600000 }); return f; };
const T0 = Date.now(), step = (name, data) => { report.steps.push({ name, s: +((Date.now() - T0) / 1000).toFixed(1), ...data }); };
try {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 600000 });
  // the loading screen while systems initialise: sample its text a few times
  const seen = new Set();
  for (let i = 0; i < 400; i++) {
    const s = await page.evaluate(() => ({ stage: document.getElementById('loader-stage')?.textContent, pct: document.getElementById('loader-count')?.textContent, done: document.getElementById('loader')?.classList.contains('done'), failed: document.getElementById('loader')?.classList.contains('failed'), steps: document.querySelectorAll('#loader-steps li').length }));
    if (s.stage) seen.add(`${s.stage} ${s.pct}`);
    if (i === 8) await shot('boot_1_loading.png');
    if (s.done || s.failed) { step('loader finished', { ...s, stagesSeen: [...seen] }); break; }
    await page.waitForTimeout(150);
  }
  await page.waitForFunction('window.__ph && window.__ph.app && window.__ph.app.ready', null, { timeout: 600000 });
  await page.evaluate(() => { const app = window.__ph.app; window.__ev = []; for (const n of ['begin', 'mode', 'settings', 'play', 'seek']) app.events.on(n, (e) => window.__ev.push([n, e && typeof e === 'object' ? JSON.stringify(e).slice(0, 80) : e])); });
  await page.waitForSelector('.ph-opening.ph-on', { timeout: 600000 });
  await page.waitForTimeout(2500);
  step('title screen', await page.evaluate(() => ({ dev: window.__ph.app.dev, mode: window.__ph.app.time.mode, directorDevVisible: !!document.getElementById('director-dev') && getComputedStyle(document.getElementById('director-dev')).display !== 'none', buttons: [...document.querySelectorAll('.ph-opening .ph-cta')].map((b) => b.textContent), focus: document.activeElement && document.activeElement.textContent, loaderVisible: getComputedStyle(document.getElementById('loader')).visibility })));
  await shot('boot_2_title.png');
  await page.click('.ph-opening .ph-cta:not(.ph-cta-primary)', { timeout: 600000 });
  await page.waitForTimeout(4000);
  step('explore', await page.evaluate(() => { const app = window.__ph.app, au = app.getSystem('audio'); return { events: window.__ev.slice(0, 8), mode: app.time.mode, sim: Math.round(app.time.sim), playing: app.time.playing, audio: au && au.getState ? { started: au.getState().started, disabled: au.getState().disabled } : null, opening: document.querySelector('.ph-opening').classList.contains('ph-on'), labels: document.querySelectorAll('.ph-label').length, errors: app.errors.slice(0, 5) }; }));
  await shot('boot_3_explore.png');
  await page.keyboard.press('h');
  await page.waitForTimeout(2500);
  step('H pressed', await page.evaluate(() => ({ hidden: document.querySelector('.ph-ui').classList.contains('ph-ui-hidden'), clean: document.getElementById('hud').classList.contains('ph-clean') })));
  await shot('boot_4_clean.png');
  await page.keyboard.press('h');
  // back to the film from explore mode, then jump to the end card
  await page.evaluate(() => { const hud = window.__ph.app.getSystem('hud'); hud.returnToDocumentary(); });
  await page.waitForTimeout(3000);
  step('documentary', await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); return { mode: app.time.mode, doc: +app.time.doc.toFixed(1), duration: d && d.duration, caption: d && d.state && d.state.caption && d.state.caption.place, transportOn: document.querySelector('.ph-transport').classList.contains('ph-on') }; }));
  await shot('boot_5_film.png');
  await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); app.seekDoc((d && d.duration ? d.duration : 60) - 0.4); app.play(); });
  await page.waitForSelector('.ph-end.ph-on', { timeout: 600000 });
  await page.waitForTimeout(2500);
  step('end card', await page.evaluate(() => ({ figures: [...document.querySelectorAll('.ph-end-fig')].map((f) => f.textContent), sources: document.querySelectorAll('.ph-end-sources li').length, errors: window.__ph.app.errors.slice(0, 5) })));
  await shot('boot_6_end.png');
} catch (e) { report.fatal = String(e && e.stack || e); }
report.errors = [...new Set(errors)].slice(0, 20);
await browser.close();
server.close();
console.log(JSON.stringify(report, null, 1));
process.exit(report.fatal || report.errors.length ? 1 : 0);
