#!/usr/bin/env node
// vegetation placement field: tables + invariants + optional plots (renderer-free; ARCHITECTURE section 11).
//
//   node --import ./tools/node-three.mjs tools/veg-check.mjs
//   node --import ./tools/node-three.mjs tools/veg-check.mjs --plot hickam --out /tmp/veg_hickam.png [--span 1400]
//   node --import ./tools/node-three.mjs tools/veg-check.mjs --plot "x,z" --out file.png
//
// Checks: nothing in water, below the tide line, inside a building footprint, on an apron, on a runway or inside its
// clear zone, in a parking row, in a dry dock, on a research road or railway, at a radar site; generation is
// deterministic (same cell twice = same bytes); per-cell generation time; instance budgets at the named viewpoints.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createNodeApp, decodePNG, ROOT } from './node-env.mjs';
import { RECT_ISLAND, RECT_HARBOR, toWorld } from '../src/core/geo.js';
import { createField, CELL, STRIDE, KINDS, NEAR_MAX, FAR_MAX, DETAIL_MAX } from '../src/systems/vegetation/field.js';
import { inRect } from '../src/systems/installations/layout.js';

const args = {}; { const a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) args[a[i].slice(2)] = a[i + 1] && !a[i + 1].startsWith('--') ? a[++i] : true; }
const app = await createNodeApp();
const readJSON = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const cls = (file, rect) => { const p = decodePNG(path.join(ROOT, 'assets/geo', file)); return { data: p.channels === 1 ? p.data : p.data.filter((_, i) => i % p.channels === 0), w: p.w, h: p.h, rect }; };
const ins = readJSON('data/installations.json');
const env = {
  height: app.height,
  classRasters: { island: cls('island_class.png', RECT_ISLAND), harbor: cls('harbor_class.png', RECT_HARBOR) },
  geography: readJSON('research/geography.json'), installations: ins,
  radar: readJSON('data/radar.json'), vignettes: readJSON('data/vignettes.json'), ground: readJSON('data/ground.json'),
  ships: readJSON('data/ships.json'),
};
// the terrain's 1941 ground plan (streets, paved skirts, roads as drawn), when that module is present
try {
  const m = await import('../src/systems/terrain/layout41.js');
  env.ground41 = m.buildGround41({ ins, geoData: env.geography, height: app.height, toWorld });
  console.log(`ground plan: ${env.ground41.shapes.length} shapes, ${env.ground41.streets.length} streets, ${env.ground41.roads.length} roads`);
} catch (e) { console.log('ground plan (terrain/layout41.js) not available:', e.message); }
const t0 = performance.now();
const field = createField(env);
const initMs = performance.now() - t0;

const site = (id) => { const s = ins.sites.find((q) => q.id === id); return [s.x, s.z]; };
const opana = (() => { const s = env.radar.stations.find((q) => q.id === 'opana'), w = toWorld(s.lat, s.lon); return [w.x + (s.siteOffsetM?.east || 0), w.z + (s.siteOffsetM?.south || 0)]; })();
const VIEWS = {
  hickam: [120, 3140], hickam_hangars: [150, 3330], ford_quarters: [860, -180], hospital: [-700, 1830], yard: site('yard'), subbase: site('subbase'),
  opana, wheeler: site('wheeler'), schofield: [-10475, -14449], honolulu: [9990, 6420], waikiki: site('waikiki'), kaneohe: site('kaneohe'),
  ewa: site('ewa'), bellows: site('bellows'), haleiwa: site('haleiwa'), shafter: site('shafter'), ewa_kiawe: [-11000, 6500], cane_waipio: [-3500, -200],
  koolau_forest: [9300, -6500], pineapple: [-9500, -17500], pali: [15500, -1500], manoa: [14000, 5000], harbor_mid: [0, 800],
};

function gather(x, z, R, tier) {
  const out = [];
  const c0x = Math.floor((x - R) / CELL), c1x = Math.floor((x + R) / CELL), c0z = Math.floor((z - R) / CELL), c1z = Math.floor((z + R) / CELL);
  for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
    const d = field.generate(cx, cz, tier);
    for (let i = 0; i < d.length; i += STRIDE) out.push([d[i] + cx * CELL, d[i + 1], d[i + 2] + cz * CELL, d[i + 3], d[i + 4], d[i + 5], d[i + 6], d[i + 7], d[i + 8], d[i + 9]]);
  }
  return out;
}

// ---- invariants over every instance near every viewpoint -------------------------------------------------------------
let fail = 0, total = 0, extentFail = 0;
const bad = (msg) => { if (fail++ < 25) console.log('  FAIL', msg); };
const solidTypes = new Set(['hangar', 'hangar2', 'shed', 'saw', 'block', 'hipblock', 'house', 'tent', 'tank', 'tower', 'quad', 'pier', 'quay', 'drydock', 'ramp', 'gantry', 'hammerhead']);
const rows = [];
let worstCards = 0, worstModels = 0;
for (const [name, [vx, vz]] of Object.entries(VIEWS)) {
  const A = gather(vx, vz, FAR_MAX, 0), B = gather(vx, vz, DETAIL_MAX, 1);
  const kinds = new Array(KINDS.length).fill(0);
  let cards = 0, models = 0;
  for (const p of [...A, ...B]) {
    total++;
    const [x, y, z, h, , , kf, , near, far] = p, kind = Math.floor(kf), d = Math.hypot(x - vx, z - vz);
    if (d < far) { cards++; kinds[kind]++; }
    if (d < near) models++;
    if (app.height.isWater(x, z)) bad(`${name}: ${KINDS[kind].id} in water at ${x.toFixed(0)},${z.toFixed(0)}`);
    if (app.height.at(x, z) < 0.7) bad(`${name}: ${KINDS[kind].id} below the tide line at ${x.toFixed(0)},${z.toFixed(0)}`);
    if (!(h > 0.5 && h < 40) || !(far > 20) || near > NEAR_MAX + 1e-3 || far > FAR_MAX + 1e-3) bad(`${name}: bad record ${p.map((v) => +v.toFixed(2))}`);
    if (env.ground41 && d < 500 && env.ground41.surfaceAt(x, z)) bad(`${name}: ${KINDS[kind].id} on ${env.ground41.surfaceAt(x, z)} at ${x.toFixed(0)},${z.toFixed(0)}`);
    if (field.blockedAt(x, z, 0)) bad(`${name}: ${KINDS[kind].id} inside an exclusion shape at ${x.toFixed(0)},${z.toFixed(0)}`);
    // the visible extent (crown radius; card half-width + 2 m for cane) stays off roads, the railway and asphalt
    // (streets, runways), independently of the spatial hash: eight points round the trunk through terrain surfaceAt
    if (env.ground41 && d < 500) {
      const K = KINDS[kind], ext = K.cr * h * p[7] * 0.97 + (kind === 9 ? 2 : 0);
      for (let k = 0; k < 8; k++) {
        const sx = x + Math.cos(k * Math.PI / 4) * ext, sz = z + Math.sin(k * Math.PI / 4) * ext, sf = env.ground41.surfaceAt(sx, sz);
        if (sf === 'road' || sf === 'rail' || sf === 'asphalt') { extentFail++; if (extentFail <= 12) bad(`${name}: ${K.id} (h ${h.toFixed(1)}) reaches onto ${sf} at ${sx.toFixed(0)},${sz.toFixed(0)}`); break; }
      }
    }
    for (const [kx, kz, kr] of field.keepClear) if (d < 600 && Math.hypot(x - kx, z - kz) < kr) { bad(`${name}: ${KINDS[kind].id} in a people / gun keep-clear disc at ${x.toFixed(0)},${z.toFixed(0)}`); break; }
  }
  // independent test against the installations data (not through the spatial hash)
  const near = ins.objects.filter((o) => Math.hypot(o.x - vx, o.z - vz) < FAR_MAX + 200 && solidTypes.has(o.type));
  for (const p of [...A, ...B]) for (const o of near) if (inRect(p[0], p[2], o, 0)) { bad(`${name}: ${KINDS[Math.floor(p[6])].id} inside ${o.id}`); break; }
  for (const r of ins.runways) {
    const L = Math.hypot(r.x2 - r.x1, r.z2 - r.z1), o = { x: (r.x1 + r.x2) / 2, z: (r.z1 + r.z2) / 2, L, W: r.width + 30, h: r.headingDeg };
    if (Math.hypot(o.x - vx, o.z - vz) > FAR_MAX + L) continue;
    for (const p of [...A, ...B]) if (inRect(p[0], p[2], o, 0)) { bad(`${name}: ${KINDS[Math.floor(p[6])].id} on runway ${r.id}`); break; }
  }
  for (const r of ins.parkingRows) {
    if (r.afloat) continue;
    const o = { x: r.x, z: r.z, L: (r.length || (r.count - 1) * r.spacing) + 30, W: 30, h: r.headingDeg };
    for (const p of [...A, ...B]) if (inRect(p[0], p[2], o, 0)) { bad(`${name}: ${KINDS[Math.floor(p[6])].id} in parking row ${r.id}`); break; }
  }
  worstCards = Math.max(worstCards, cards); worstModels = Math.max(worstModels, models);
  rows.push([name, A.length, B.length, cards, models, ...kinds]);
}
console.log(`field init ${initMs.toFixed(0)} ms (masks + rain proxy ${field.stats.maskMs.toFixed(0)} ms), ${field.stats.shapes} exclusion shapes, ${field.stats.authored} authored plantings`);
console.log(['view', 'tier0', 'tier1', 'inRange', 'models', ...KINDS.map((k) => k.id.slice(0, 6))].map((s) => String(s).padStart(8)).join(' '));
for (const r of rows) console.log(r.map((s, i) => String(s).padStart(i ? 8 : 14)).join(' '));
console.log(`cells generated ${field.stats.cells}, instances ${field.stats.instances}, avg ${(field.stats.genMs / field.stats.cells).toFixed(3)} ms / cell (first pass, cold JIT included: max ${field.stats.genMaxMs.toFixed(1)} ms)`);
// warm per-cell generation time (the budget is one cell per tier per frame, no hitch above 4 ms)
for (const tier of [0, 1]) {
  const ts = [];
  for (const name of ['hickam', 'cane_waipio', 'koolau_forest', 'opana', 'honolulu']) {
    const [x, z] = VIEWS[name], R = tier ? DETAIL_MAX : 1200;
    for (let cz = Math.floor((z - R) / CELL); cz <= Math.floor((z + R) / CELL); cz++) for (let cx = Math.floor((x - R) / CELL); cx <= Math.floor((x + R) / CELL); cx++) { const t1 = performance.now(); field.generate(cx, cz, tier); ts.push(performance.now() - t1); }
  }
  ts.sort((a, b) => a - b);
  const p = (q) => ts[Math.min(ts.length - 1, Math.floor(ts.length * q))];
  console.log(`warm generation, tier ${tier}: ${ts.length} cells, median ${p(0.5).toFixed(2)} ms, 95 % ${p(0.95).toFixed(2)} ms, 99 % ${p(0.99).toFixed(2)} ms, max ${ts[ts.length - 1].toFixed(2)} ms`);
  if (p(0.99) > 4) console.log('  WARNING: 99th percentile above the 4 ms hitch budget (machine under load?)');
}
console.log(`worst viewpoint: ${worstCards} instances in range (cap 22,000 at 'high'), ${worstModels} full models`);

// determinism
{
  const a = field.generate(1, 16, 0), b = field.generate(1, 16, 0), c = field.generate(51, 33, 1), d = field.generate(51, 33, 1);
  const same = (p, q) => p.length === q.length && p.every((v, i) => v === q[i]);
  if (!same(a, b) || !same(c, d)) bad('generation is not deterministic');
}
// the Opana clearing
{
  const A = gather(opana[0], opana[1], 80, 0).concat(gather(opana[0], opana[1], 80, 1));
  const inside = A.filter((p) => Math.hypot(p[0] - opana[0], p[2] - opana[1]) < 50).length;
  if (inside) bad(`${inside} plants inside the Opana clearing`);
}
console.log(fail ? `FAILED: ${fail} violations in ${total} instances` : `OK: ${total} instances checked, no violations`);

// ---- optional plot -----------------------------------------------------------------------------------------------------
if (args.plot) {
  const c = VIEWS[args.plot] || String(args.plot).split(',').map(Number), span = +(args.span || 1400), S = 1000, mpp = span / S;
  const img = new Uint8Array(S * S * 3);
  const CC = [[40, 70, 110], [70, 110, 140], [215, 205, 170], [60, 95, 60], [150, 165, 110], [170, 120, 90], [185, 180, 175], [120, 120, 125]];
  for (let j = 0; j < S; j++) for (let i = 0; i < S; i++) {
    const x = c[0] - span / 2 + (i + 0.5) * mpp, z = c[1] - span / 2 + (j + 0.5) * mpp;
    let col = CC[field.classAt(x, z)] || [0, 0, 0];
    if (app.height.isWater(x, z)) col = [40, 70, 110];
    else if (field.blockedAt(x, z, 0)) col = col.map((v) => v * 0.55 + 90);
    img.set(col, (j * S + i) * 3);
  }
  const dot = (x, z, r, col) => {
    const pi = Math.round((x - c[0] + span / 2) / mpp), pj = Math.round((z - c[1] + span / 2) / mpp), rr = Math.max(1, Math.round(r / mpp));
    for (let b = -rr; b <= rr; b++) for (let a = -rr; a <= rr; a++) if (a * a + b * b <= rr * rr && pi + a >= 0 && pj + b >= 0 && pi + a < S && pj + b < S) img.set(col, ((pj + b) * S + pi + a) * 3);
  };
  const KC = [[255, 230, 60], [255, 150, 40], [10, 120, 30], [0, 70, 20], [120, 140, 60], [20, 60, 90], [20, 90, 50], [220, 60, 160], [150, 255, 80], [200, 255, 150], [70, 130, 70], [90, 60, 140]];
  const KR = [2.5, 2.5, 8, 9, 3.5, 3, 5, 1, 1.5, 1.2, 5, 4];
  for (const p of gather(c[0], c[1], span / 2, 1)) dot(p[0], p[2], KR[Math.floor(p[6])], KC[Math.floor(p[6])]);
  for (const p of gather(c[0], c[1], span / 2, 0)) dot(p[0], p[2], KR[Math.floor(p[6])] * p[7], KC[Math.floor(p[6])]);
  const raw = Buffer.alloc(S * (S * 3 + 1));
  for (let j = 0; j < S; j++) { raw[j * (S * 3 + 1)] = 0; Buffer.from(img.buffer, j * S * 3, S * 3).copy(raw, j * (S * 3 + 1) + 1); }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const crc = Buffer.alloc(4); crc.writeUInt32BE(zlib.crc32(td) >>> 0); return Buffer.concat([len, td, crc]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(S, 0); ihdr.writeUInt32BE(S, 4); ihdr[8] = 8; ihdr[9] = 2;
  const out = path.resolve(args.out || 'veg_plot.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  console.log(`plot ${out}: ${span} m across, north up; yellow coconut, orange royal, green monkeypod, dark green banyan, olive kiawe, blue-grey ironwood, teal forest, magenta shrub, lime banana / cane, grey-green scrub, violet eucalypt; grey wash = exclusion shapes`);
}
process.exit(fail ? 1 : 0);
