#!/usr/bin/env node
// Neutrality of the cut machinery (prefetch, frame budgets, caches): renders film frames in tool-stepped mode, each reached
// by playing the last --lead seconds before it (so the prefetch of app.prefetch works as in playback), in a chosen order,
// and compares sets of frames pixel by pixel.
//
//   node tools/cut-frames.mjs --docs 150,532,568,836,913,1050 --out DIR [--query "prefetch=0"] [--order forward|reverse]
//        [--lead 2] [--leadFrames 12] [--q medium] [--w 960 --h 540] [--override-dir DIR] [--nosys hud,controls,audio]
//   node tools/cut-frames.mjs --compare DIR_A DIR_B        md5 equality + max / count of differing pixel values per frame
//
// --override-dir serves every file under DIR in place of the tree's (a snapshot of the files before a change).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { args, serve, launch, openPage } from './pf-lib.mjs';

const o = args();
const md5 = (f) => crypto.createHash('md5').update(fs.readFileSync(f)).digest('hex');

if (o.compare) {
  const A = String(o.compare), B = process.argv[process.argv.indexOf('--compare') + 2];
  const py = `
import sys, json
from PIL import Image
import numpy as np
a = np.asarray(Image.open(sys.argv[1]).convert('RGB')).astype(np.int16); b = np.asarray(Image.open(sys.argv[2]).convert('RGB')).astype(np.int16)
if a.shape != b.shape: print(json.dumps({'shape': [a.shape, b.shape]})); sys.exit()
d = np.abs(a - b).max(axis=2)
print(json.dumps({'max': int(d.max()), 'px': int((d > 0).sum()), 'px8': int((d > 8).sum()), 'mean': float(d.mean()), 'of': int(d.size)}))`;
  let same = 0, n = 0, worst = 0;
  for (const f of fs.readdirSync(A).filter((x) => x.endsWith('.png')).sort()) {
    const fb = path.join(B, f); if (!fs.existsSync(fb)) { console.log(`${f}: missing in ${B}`); continue; }
    n++;
    const ha = md5(path.join(A, f)), hb = md5(fb);
    if (ha === hb) { same++; console.log(`${f.padEnd(12)} identical bytes (md5 ${ha})`); continue; }
    const r = spawnSync('python3', ['-c', py, path.join(A, f), fb], { encoding: 'utf8' });
    let d = null; try { d = JSON.parse(r.stdout); } catch (e) { d = { error: r.stderr.slice(0, 200) }; }
    worst = Math.max(worst, d.max || 0);
    console.log(`${f.padEnd(12)} differ: max ${d.max} / 255, ${d.px} px differ (${(100 * d.px / d.of).toFixed(3)} %), ${d.px8} by more than 8, mean ${d.mean != null ? d.mean.toFixed(4) : '-'}`);
  }
  console.log(`${same} of ${n} frames byte-identical; worst pixel difference ${worst} / 255`);
  process.exit(0);
}

const docs = String(o.docs || '150,532,568,836,913,1050').split(',').map(Number);
const order = o.order === 'reverse' ? docs.slice().reverse() : docs;
const out = String(o.out || '/tmp/cut-frames'); fs.mkdirSync(out, { recursive: true });
const LEAD = +(o.lead != null ? o.lead : 2), NL = +(o.leadFrames || 12);
const overrides = {};
if (o['override-dir']) {
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(d + '/' + e.name, r); else overrides[r] = d + '/' + e.name; } };
  walk(String(o['override-dir']), '');
}
const server = await serve(overrides);
const browser = await launch();
const res = { docs: order, query: o.query || '', lead: LEAD, frames: {}, errors: [] };
try {
  const q = `manual=1&dev=1&q=${o.q || 'medium'}&nosys=${o.nosys || 'hud,controls,audio'}&doc=0${o.query ? '&' + o.query : ''}`;
  const { page, errors } = await openPage(browser, `http://127.0.0.1:${server.address().port}/index.html?${q}`, { w: +(o.w || 960), h: +(o.h || 540), timeout: 1500000 });
  page.setDefaultTimeout(1500000);
  for (const d of order) {
    const info = await page.evaluate(([doc, lead, nl]) => {
      const ph = window.__ph, app = ph.app;
      app.seekDoc(Math.max(0, doc - lead)); app.play(); ph.frames(1, 0);
      for (let k = 1; k < nl; k++) ph.frames(1, lead / nl);
      ph.frames(1, Math.max(0, doc - app.time.doc)); ph.frames(1, 0);
      const t = app.getSystem('terrain'), dir = app.getSystem('director');
      return { doc: app.time.doc, sim: app.time.sim, shot: dir && dir.state.shot, prefetch: app.prefetch ? { shot: app.prefetch.shot, active: app.prefetch.active } : null, calls: app.stats.calls, tris: app.stats.triangles, terrain: t && t.stats ? { calls: t.stats.calls, builds: t.stats.builds, bakes: t.stats.shadowBakes } : null };
    }, [d, LEAD, NL]);
    const f = path.join(out, `d${String(d).padStart(5, '0')}.png`);
    await page.screenshot({ path: f });
    info.md5 = md5(f); res.frames[d] = info;
    console.log(`doc ${d}: ${info.shot} sim ${info.sim.toFixed(1)}  ${info.calls} calls ${(info.tris / 1e6).toFixed(2)} M  md5 ${info.md5}`);
  }
  res.errors = [...(await page.evaluate(() => window.__ph.errors.slice())), ...errors];
  res.failed = await page.evaluate(() => window.__ph.app.systems.filter((s) => s.failed).map((s) => s.id));
} finally { await browser.close(); server.close(); }
fs.writeFileSync(path.join(out, 'index.json'), JSON.stringify(res, null, 1));
console.log(`page errors: ${res.errors.length}; failed systems: ${(res.failed || []).join(', ') || 'none'}`);
process.exit(res.errors.length ? 1 : 0);
