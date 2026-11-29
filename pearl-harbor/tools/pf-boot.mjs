#!/usr/bin/env node
// Start-up cost: time to first frame and per-system init, over several cold runs (fresh page each; the machine is noisy,
// so read the median and the minimum).
//
//   node tools/pf-boot.mjs [--q low] [--runs 3] [--w 960 --h 540] [--live] [--profile] [--query "a=1"] [--out file.json] [--override src/main.js=/other/main.js,src/core/app.js=/other/app.js]
//     --live      the production boot path (no dev / manual parameters: real loop, warm-up frames, title card)
//     --profile   CPU-profile the first run and list the functions with the most self time (who to talk to about init cost)
import fs from 'node:fs';
import { args, serve, launch, openPage, median, pad } from './pf-lib.mjs';

const o = args();
const runs = +(o.runs || 3), W = +(o.w || 960), H = +(o.h || 540);
const q = new URLSearchParams(o.query || '');
if (!o.live) { q.set('manual', '1'); q.set('dev', '1'); }
q.set('q', o.q || 'low');
const overrides = {};
for (const kv of String(o.override || '').split(',').filter(Boolean)) { const i = kv.indexOf('='); overrides[kv.slice(0, i)] = kv.slice(i + 1); }
const server = await serve(overrides);
const url = `http://127.0.0.1:${server.address().port}/index.html?${q}`;
const results = [];
let profileTop = null, errors = [];
for (let r = 0; r < runs; r++) {
  const browser = await launch();
  try {
    const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 });
    const errs = [];
    page.on('pageerror', (e) => errs.push('[pageerror] ' + (e.stack || e.message)));
    const unusedPreload = [];
    page.on('console', (m) => {
      if (m.type() === 'error') errs.push(m.text());
      // Chromium says so when a <link rel=preload> response was never claimed by a matching request (a wasted download)
      else if (/preloaded using link preload but not used/i.test(m.text())) { const u = /(https?:\/\/\S+?)\s/.exec(m.text()); unusedPreload.push(u ? u[1].replace(/^http:\/\/[^/]+\//, '') : m.text()); }
    });
    let cdp = null;
    if (o.profile && r === 0) { cdp = await page.context().newCDPSession(page); await cdp.send('Profiler.enable'); await cdp.send('Profiler.setSamplingInterval', { interval: 500 }); await cdp.send('Profiler.start'); }
    const reqs = [];
    page.on('request', (r) => { if (r.method() === 'GET') reqs.push({ type: r.resourceType(), url: r.url().replace(/^http:\/\/[^/]+\//, '').split('?')[0] }); });
    const t0 = Date.now();
    await page.goto(url, { waitUntil: 'load', timeout: 900000 });
    await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: 900000 });
    const info = await page.evaluate(async () => { const i = await window.__ph.ready; return window.__ph.info ? window.__ph.info() : i; });
    const wallReady = Date.now() - t0;
    await page.waitForFunction('window.__ph.app && window.__ph.app.time.frame > 0', null, { timeout: 900000 });
    const boot = await page.evaluate(() => (window.__ph.info ? window.__ph.info().boot : null)) || {};
    const wall = Date.now() - t0;
    boot.wallReady = wallReady;
    if (o.live && r === 0) {
      // keep the preload table in src/main.js honest
      const pre = new Set(boot.preload || []);
      const assets = reqs.filter((q) => !/\.(js|css|html)$/.test(q.url) && q.type !== 'document');
      const count = new Map(); for (const a of assets) count.set(a.url, (count.get(a.url) || 0) + 1);
      const notPre = [...count.keys()].filter((u) => !pre.has(u));
      // a consumer that claims the preload does not show up as a second request; a second request of a preloaded file means
      // a second consumer (or a request that did not match the preload: different mode / credentials -> downloaded twice)
      const again = [...pre].filter((u) => (count.get(u) || 0) > 1);
      console.log(`preload table: ${pre.size} files; requested but not preloaded: ${notPre.join(', ') || 'none'}; preloaded and requested again: ${again.join(', ') || 'none'}; preloads the browser reports unused: ${unusedPreload.join(', ') || 'none'}`);
    }
    if (cdp) {
      const { profile } = await cdp.send('Profiler.stop');
      const self = new Map(), dtUs = profile.timeDeltas, byId = new Map(profile.nodes.map((n) => [n.id, n]));
      profile.samples.forEach((id, i) => {
        const n = byId.get(id); if (!n) return;
        const f = n.callFrame, file = (f.url || '').replace(/^.*\/pearl-harbor\//, '').replace(/^http:\/\/[^/]+\//, '') || '(native)';
        const key = `${file}:${f.functionName || '(anonymous)'}`;
        self.set(key, (self.get(key) || 0) + (dtUs[i] || 0) / 1000);
      });
      profileTop = [...self.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40);
      const byFile = new Map();
      for (const [k, ms] of self) { const f = k.slice(0, k.lastIndexOf(':')); byFile.set(f, (byFile.get(f) || 0) + ms); }
      profileTop.files = [...byFile.entries()].sort((a, b) => b[1] - a[1]).slice(0, 30);
    }
    results.push({ systems: info.systems, boot, wall, quality: info.quality });
    errors = errors.concat(info.errors || [], errs);
  } finally { await browser.close(); }
}
server.close();

const ids = results[0].systems.map((s) => s.id);
console.log(`boot at ${results[0].quality}, ${W}x${H}, ${runs} cold runs${o.live ? ' (production path)' : ' (dev, tool-stepped)'}; ms`);
console.log('system'.padEnd(16) + results.map((_, i) => pad('run' + (i + 1), 8)).join('') + pad('median', 9) + pad('min', 8));
const row = (name, vals) => console.log(name.padEnd(16) + vals.map((v) => pad(Math.round(v), 8)).join('') + pad(Math.round(median(vals)), 9) + pad(Math.round(Math.min(...vals)), 8));
for (const id of ids) row(id + (results.some((r) => r.systems.find((s) => s.id === id)?.failed) ? ' FAILED' : ''), results.map((r) => r.systems.find((s) => s.id === id)?.initMs || 0));
row('(sum of init)', results.map((r) => r.systems.reduce((a, s) => a + s.initMs, 0)));
if (results[0].boot && results[0].boot.readyAt) {
  row('modules', results.map((r) => r.boot.importMs));
  row('terrain data', results.map((r) => r.boot.heightMs));
  row('app.init', results.map((r) => r.boot.initMs));
  row('warm-up', results.map((r) => r.boot.warmMs));
  row('main.js at', results.map((r) => r.boot.mainAt));
  row('ready at', results.map((r) => r.boot.readyAt));
  row('first frame at', results.map((r) => r.boot.firstFrameAt));
  row('first frame ms', results.map((r) => r.boot.firstFrameMs));
}
row('wall: ready', results.map((r) => r.boot.wallReady));
row('wall: 1st frame', results.map((r) => r.wall));
if (profileTop) {
  console.log('\nCPU self time during boot, by file (run 1, ms):');
  for (const [f, ms] of profileTop.files) console.log(pad(Math.round(ms), 7) + '  ' + f);
  console.log('\nby function:');
  for (const [k, ms] of profileTop) console.log(pad(Math.round(ms), 7) + '  ' + k);
}
if (o.out) fs.writeFileSync(o.out, JSON.stringify({ url, results, profileTop, profileFiles: profileTop && profileTop.files }, null, 1));
const uniq = [...new Set(errors)];
console.log(`\nerrors: ${uniq.length}`); for (const e of uniq.slice(0, 10)) console.log('  ' + String(e).slice(0, 300));
process.exit(uniq.length ? 1 : 0);
