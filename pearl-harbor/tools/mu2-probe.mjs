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
// --snaps N: the HUD's cost on the frame after a cut (labels reset + one pure pass + chart redraw), N cuts across the film
if (o.snaps) {
  const r = await page.evaluate(async ({ n, mode }) => {
    const app = window.__ph.app, hud = app.getSystem('hud'), d = app.getSystem('director');
    hud.begin(mode === 'explore' ? 'explore' : 'doc');
    const frame = () => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(res)));
    const out = [];
    if (mode === 'explore') { app.setCamera([1500, 420, 1400], [500, 0, 300], 40); app.pause(); }
    for (let i = 0; i < n; i++) {
      const s = mode === 'explore' ? { id: `sim ${(7 * 3600 + 30 * 60 + i * 240)}`, start: 0, dur: 0 } : d.shots[Math.floor((i + 0.5) * d.shots.length / n)];
      if (mode === 'explore') app.seekSim(7 * 3600 + 30 * 60 + i * 240); else app.seekDoc(s.start + s.dur * 0.4);
      await frame();
      out.push([s.id, +(app.stats.system.hud || 0).toFixed(1)]);
      await frame(); await frame();
      out[out.length - 1].push(+(app.stats.system.hud || 0).toFixed(1));
    }
    return out;
  }, { n: +o.snaps, mode: o.mode || 'doc' });
  console.log('snaps', JSON.stringify(r));
}
// --perf SEC [--mode explore|doc] [--at HH:MM | doc seconds]: sample stats.system.hud every frame of the real loop
if (o.perf) {
  const r = await page.evaluate(async ({ sec, mode, at }) => {
    const app = window.__ph.app, hud = app.getSystem('hud');
    hud.begin(mode === 'doc' ? 'doc' : 'explore');
    if (mode === 'doc') app.seekDoc(+at || 20); else { const [h, m] = String(at || '07:58').split(':').map(Number); app.seekSim(h * 3600 + m * 60); app.time.simRate = 1; app.play(); }
    const v = [];
    const t0 = performance.now();
    await new Promise((res) => { const f = () => { if (app.stats && app.stats.system) v.push(app.stats.system.hud || 0); if (performance.now() - t0 < sec * 1000) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    v.sort((a, b) => a - b);
    const q = (p) => v[Math.min(v.length - 1, Math.floor(p * v.length))];
    return { frames: v.length, mean: +(v.reduce((a, b) => a + b, 0) / Math.max(1, v.length)).toFixed(3), median: q(0.5), p95: q(0.95), p99: q(0.99), max: v[v.length - 1] };
  }, { sec: +o.perf, mode: o.mode || 'explore', at: o.at });
  console.log('perf', o.mode || 'explore', o.at || '', JSON.stringify(r));
}
await browser.close(); server.close();
