#!/usr/bin/env node
// Quarters versus the terrain's inferred base streets (wd2 QA).   node --import ./tools/node-three.mjs tools/wd2-quarters.mjs [--baked] [--json OUT]
// Builds the installations layout from the site modules (or reads the baked data/installations.json with --baked), runs
// the terrain's street inference on it (terrain/layout41.js) and reports, per quarters group: houses a street runs through,
// houses with no street within 26 m of their centre (not fronting a street), and the spread of the setbacks.
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createLayout, corners } from '../src/systems/installations/layout.js';
import { buildAll } from '../src/systems/installations/sites/all.js';
import { buildGround41 } from '../src/systems/terrain/layout41.js';

const args = process.argv.slice(2);
const app = await createNodeApp({ requireTerrain: true });
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
let ins;
if (args.includes('--baked')) ins = rd('data/installations.json');
else { const R = { geo: rd('research/geography.json'), air: rd('research/airfields.json'), ships: rd('research/us_ships.json') }; ins = buildAll(createLayout(app), R).export({}); }
const G = buildGround41({ ins, geoData: null, height: null, toWorld: app.geo.toWorld });
const segDist = (x, z, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz; const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0; return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t); };
let fail = 0;
for (const pre of ['hickam_quarters_', 'wheeler_quarters_', 'fort_kamehameha_quarters_']) {
  const hs = ins.objects.filter((o) => o.id.startsWith(pre)), site = hs[0] && hs[0].site;
  const st = G.streets.filter((s) => s.site === site);
  let clipped = 0, loose = 0; const set = [];
  for (const o of hs) {
    const pts = [[o.x, o.z], ...corners(o.x, o.z, o.L, o.W, o.h)];
    let hit = false, dmin = Infinity;
    for (const s of st) {
      for (const p of pts) if (segDist(p[0], p[1], s.a, s.b) < s.w / 2 + 0.5) hit = true;
      dmin = Math.min(dmin, segDist(o.x, o.z, s.a, s.b));
    }
    if (hit) clipped++;
    if (dmin > 26) loose++;
    set.push(dmin);
  }
  set.sort((a, b) => a - b);
  const q = (f) => (set.length ? set[Math.floor((set.length - 1) * f)].toFixed(1) : '-');
  console.log(`${pre.padEnd(28)} houses ${String(hs.length).padStart(3)}  streets ${String(st.length).padStart(3)}  clipped ${clipped}  not fronting (> 26 m) ${loose}  centre-to-street m: min ${q(0)} median ${q(0.5)} max ${q(1)}`);
  if (pre !== 'fort_kamehameha_quarters_' && (clipped || loose > hs.length * 0.1)) fail++;
}
const i = args.indexOf('--json');
if (i >= 0) fs.writeFileSync(args[i + 1], JSON.stringify({ streets: G.streets.filter((s) => s.site === 'hickam' || s.site === 'wheeler'), houses: ins.objects.filter((o) => /quarters_/.test(o.id)).map((o) => ({ id: o.id, c: corners(o.x, o.z, o.L, o.W, o.h) })) }));
console.log(fail ? 'FAIL' : 'OK');
process.exit(fail ? 1 : 0);
