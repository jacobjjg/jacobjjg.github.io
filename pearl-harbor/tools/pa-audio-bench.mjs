#!/usr/bin/env node
// Renders every synthesised sound offline in headless Chromium (dev/audio_bench.html, OfflineAudioContext through the
// real audio system), checks level statistics and saves spectrogram sheets.
//   node tools/pa-audio-bench.mjs --out /path/dir [--filter name-or-group]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 && process.argv[i + 1] ? process.argv[i + 1] : d; };
const outDir = path.resolve(arg('out', 'audio-bench')), filter = arg('filter', '');

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl'] });
const page = await browser.newPage({ viewport: { width: 1500, height: 900 } });
const errors = [];
page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', (e) => errors.push('[pageerror] ' + (e.stack || e.message)));
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  FAIL ' + msg); } };
try {
  await page.goto(`http://127.0.0.1:${server.address().port}/dev/audio_bench.html`, { waitUntil: 'load' });
  await page.waitForFunction('window.__bench');
  const t0 = Date.now();
  const results = await page.evaluate((f) => window.__bench.run(f || undefined), filter);
  console.log(`rendered ${results.length} cases in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  console.log('case                                 dur    peak   rms    dc         clip onset  voices drop  js ms (max)');
  for (const r of results) {
    console.log(`${r.name.padEnd(36)} ${String(r.dur).padStart(5)}  ${r.peak.toFixed(3)}  ${r.rms.toFixed(3)}  ${String(r.dc).padStart(9)}  ${String(r.clipped).padStart(3)}  ${r.onset.toFixed(2).padStart(5)}  ${String(r.maxVoices).padStart(4)}  ${String(r.dropped).padStart(3)}   ${r.jsMs.toFixed(3)} (${r.jsMsMax.toFixed(2)})`);
    ok(!r.nan, `${r.name}: non-finite samples`);
    ok(r.peak < 1.0 && r.clipped === 0, `${r.name}: clipping (peak ${r.peak}, ${r.clipped} samples)`);
    ok(Math.abs(r.dc) < 0.004, `${r.name}: DC offset ${r.dc}`);
    if (r.group !== 'gates' || r.expectFired) ok(r.rms > 0.002 && r.peak > 0.02, `${r.name}: (nearly) silent`);
    if (r.group === 'buffers' || r.group === 'scenes' || r.group === 'mix') ok(r.peak > 0.05, `${r.name}: too quiet (peak ${r.peak})`);
    if (r.expectOnset != null) ok(Math.abs(r.onset - r.expectOnset) < 0.12, `${r.name}: heard at ${r.onset} s, expected ${r.expectOnset} s (speed of sound)`);
    if (r.expectFired != null) ok(r.fired === r.expectFired, `${r.name}: ${r.fired} one-shots fired, expected ${r.expectFired}`);
    if (r.expectFired === 0) ok(r.peak < 0.02, `${r.name}: should be silent, peak ${r.peak}`);
    ok(r.maxVoices <= 40, `${r.name}: ${r.maxVoices} voices`);
    ok(r.jsMs < 0.7, `${r.name}: ${r.jsMs} ms JS per frame`);
  }
  fs.mkdirSync(outDir, { recursive: true });
  for (const id of await page.evaluate(() => window.__bench.sheets())) {
    const url = await page.evaluate((i) => window.__bench.sheet(i), id);
    const file = path.join(outDir, `pa_audio_${id}.png`);
    fs.writeFileSync(file, Buffer.from(url.split(',')[1], 'base64'));
    console.log('wrote ' + file);
  }
  fs.writeFileSync(path.join(outDir, 'pa_audio_results.json'), JSON.stringify(results, null, 1));
  // ---- live smoke test: the real app (battle demo plan + audio), a real AudioContext, play / pause / seek / API ----
  if (!filter) {
    const live = await browser.newPage({ viewport: { width: 480, height: 270 } });
    // other systems' boot noise (404 probes for systems not built yet, unfinished battle builders) is not ours to judge
    live.on('console', (m) => { if (m.type() === 'error' && /audio/i.test(m.text())) errors.push('[live] ' + m.text()); });
    live.on('pageerror', (e) => errors.push('[live pageerror] ' + (e.stack || e.message)));
    await live.goto(`http://127.0.0.1:${server.address().port}/index.html?dev=1&play=1&sys=battle,audio&t=07:55&q=low`, { waitUntil: 'load' });
    await live.waitForFunction('window.__ph && window.__ph.ready');
    const r = await live.evaluate(async () => {
      const ph = window.__ph; await ph.ready;
      const app = ph.app, au = app.getSystem('audio'), wait = (ms) => new Promise((res) => setTimeout(res, ms));
      const pick = (s) => ({ running: s.running, voices: s.voices, engines: s.engines, oneShots: s.oneShots, cue: s.cue, jsMs: +s.jsMs.toFixed(3), jsMsMax: +s.jsMsMax.toFixed(2), fired: s.fired });
      const out = { before: au.getState().started, flights: app.plan ? app.plan.flights.length : 0, impacts: app.plan ? app.plan.impacts.length : 0 };
      out.started = await au.start();
      if (app.plan && app.plan.impacts.length) { const i = app.plan.impacts[0]; app.seekSim(i.t - 1.5); app.setCamera([i.pos[0] + 250, 40, i.pos[2] + 150], i.pos, 40); app.play(); }
      await wait(4000); out.playing = pick(au.getState()); out.ctxPlaying = au.ctx.state;
      app.pause(); await wait(700); out.ctxPaused = au.ctx.state; out.paused = pick(au.getState());
      app.play(); await wait(500); out.ctxResumed = au.ctx.state;
      app.seekSim('06:00'); await wait(500); out.afterSeek = pick(au.getState());
      au.setMusicCue('elegy'); out.oneShot = !!au.playOneShot('torpedo_hit', { pos: [app.camera.position.x + 200, 0, app.camera.position.z], size: 2.5 });
      au.setVolume('music', 0.4); await wait(1500); out.end = pick(au.getState());
      app.events.emit('settings', { sound: false, voice: false }); await wait(500); out.ctxMuted = au.ctx.state;
      out.errors = app.errors.slice();
      return out;
    });
    console.log('live smoke test: ' + JSON.stringify(r));
    ok(r.before === false && r.started === true, 'live: start()');
    ok(r.ctxPlaying === 'running' && r.ctxPaused === 'suspended' && r.ctxResumed === 'running' && r.ctxMuted === 'suspended', `live: context states ${r.ctxPlaying}/${r.ctxPaused}/${r.ctxResumed}/${r.ctxMuted}`);
    ok(r.playing.running && r.playing.voices >= 8 && r.playing.voices <= 40, 'live: voices while playing');
    ok(r.afterSeek.oneShots === 0, 'live: one-shots survive a seek');
    ok(r.end.cue === 'elegy' && r.oneShot, 'live: setMusicCue / playOneShot');
    ok(r.errors.length === 0, 'live: app errors ' + r.errors.join(' | '));
    await live.close();
  }
} catch (e) { fails++; console.log('FATAL ' + (e && e.stack || e)); }
if (errors.length) { fails += errors.length; console.log('page errors:\n  ' + [...new Set(errors)].slice(0, 20).join('\n  ')); }
await browser.close(); server.close();
console.log(fails ? `${fails} FAILED` : 'audio bench passed');
process.exit(fails ? 1 : 0);
