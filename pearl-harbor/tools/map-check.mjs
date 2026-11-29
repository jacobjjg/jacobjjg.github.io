#!/usr/bin/env node
// MAP logic check (renderer-free):  node --import ./tools/node-three.mjs tools/map-check.mjs
// Prints the voyage table and asserts invariants against the research.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as THREE from 'three';
import { T, fmtClock } from '../src/core/timeutil.js';
import * as L from '../src/systems/map/logic.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const data = rd('data/map.json'), kb = rd('research/kido_butai.json'), ne = rd('assets/geo/ne_land.json');
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log(`  FAIL  ${msg}`); } else console.log(`  ok    ${msg}`); };
const f1 = (x) => x.toFixed(1), f2 = (x) => x.toFixed(2);

// ---- 1. sphere maths ---------------------------------------------------------------------------------------
console.log('\n== great-circle maths');
const dTS = L.gcDistanceNm(35.68, 139.77, 37.77, -122.42);
ok(Math.abs(dTS - 4470) < 40, `Tokyo - San Francisco ${f1(dTS)} nm (expected ~4,470)`);
const dest = L.gcDestination(21.3639, -157.9603, 0, 242);
ok(Math.abs(dest.lat - 25.4) < 0.05, `242 nm due north of Pearl Harbor = ${f2(dest.lat)} N (research launch point 25.4 N)`);
const mid = L.gcInterp(44.95, 147.68, 42, -170, 0.5);
ok(mid.lat > 44.95 && mid.lon > 160, `great circle Hitokappu -> standby point bows north of both ends (${f2(mid.lat)} N at ${f2(mid.lon)})`);
const v = L.llToVec(21.3, -157.9), ll = L.vecToLL(v);
ok(Math.abs(ll.lat - 21.3) < 1e-9 && Math.abs(ll.lon + 157.9) < 1e-9, 'llToVec / vecToLL round trip');

// ---- 2. the voyage -----------------------------------------------------------------------------------------
console.log('\n== voyage of the Kido Butai (12:00 Hawaii time positions; research positions are dead-reckoned estimates)');
const voy = L.buildVoyage(data.voyage);
console.log('  date (HST)   lat N    lon        course  kn    run nm  day nm   research noon position');
let prev = 0;
for (const tk of [{ t: voy.approach.t0, label: 'sortie' }, ...voy.ticks, { t: voy.launch.t, label: 'launch' }]) {
  const p = voy.approach.at(tk.t);
  const r = kb.voyage.find((x) => x.timeHST === '12:00' && T(`${x.date} 12:00`) === tk.t);
  const lon = p.lon < 0 ? `${f2(-p.lon)} W` : `${f2(p.lon)} E`;
  console.log(`  ${tk.label.padEnd(10)}  ${f2(p.lat).padStart(6)}  ${lon.padStart(9)}  ${f1(p.courseDeg).padStart(6)}  ${f1(p.speedKn).padStart(4)}  ${f1(p.cumNm).padStart(7)}  ${f1(p.cumNm - prev).padStart(6)}   ${r ? `${r.lat} ${r.lon} (${r.confidence})` : ''}`);
  if (r) { const e = L.gcDistanceNm(p.lat, p.lon, r.lat, r.lon); if (e > 0.5) ok(false, `tick ${tk.label} is ${f1(e)} nm from the research noon position`); }
  prev = p.cumNm;
}
const days = (voy.launch.t - voy.approach.t0) / 86400;
console.log(`  sortie -> launch: ${f1(voy.approach.totalNm)} nm in ${f2(days)} days = ${f2(voy.approach.totalNm / (days * 24))} kn made good`);
const statute = voy.approach.totalNm * L.MI_PER_NM;
ok(statute > 3350 && statute < 3750, `approach distance ${f1(voy.approach.totalNm)} nm = ${f1(statute)} statute miles (the usual "about 3,500 miles")`);
const rsum = kb.voyage.filter((x) => x.timeHST).concat(kb.dec7.filter((x) => T(x.t) <= T('06:00')).map((x) => ({ ...x }))).reduce((s, x, i, a) => s + (i ? L.gcDistanceNm(a[i - 1].lat, a[i - 1].lon, x.lat, x.lon) : 0), 0);
ok(Math.abs(rsum - voy.approach.totalNm) < 1, `equals the sum of the research legs (${f1(rsum)} nm)`);
const direct = L.gcDistanceNm(44.95, 147.68, 42, -170) + L.gcDistanceNm(42, -170, voy.launch.lat, voy.launch.lon);
console.log(`  great circles Hitokappu -> 42 N 170 W -> launch point: ${f1(direct)} nm`);
ok(voy.approach.totalNm >= direct - 5, 'track is not shorter than the great circles through the standby point');
ok(voy.ticks.length === 11, `${voy.ticks.length} date ticks (26 Nov .. 6 Dec)`);
ok(voy.ticks[0].label === '26 Nov' && voy.ticks[10].label === '6 Dec', `tick labels ${voy.ticks[0].label} .. ${voy.ticks[10].label}`);
const lp = voy.approach.at(voy.launch.t);
const dPH = L.gcDistanceNm(lp.lat, lp.lon, 21.3639, -157.9603);
ok(Math.abs(dPH - data.voyage.launch.distanceNmFromPearlHarbor) < 6, `launch point ${f1(dPH)} nm from Pearl Harbor (research ${data.voyage.launch.distanceNmFromPearlHarbor})`);
let maxKn = 0, tMax = 0;
for (let t = voy.all.t0 + 600; t < T('1941-12-07 23:50'); t += 1800) { const p = voy.all.at(t); if (p.speedKn > maxKn) { maxKn = p.speedKn; tMax = t; } }
ok(maxKn <= 27.5, `fastest leg to midnight 7 Dec: ${f1(maxKn)} kn at ${fmtClock(tMax)} (carriers: 26 kn withdrawal in the research)`);
let maxRet = 0;
for (let i = 1; i < voy.ret.points.length; i++) { const a = voy.ret.points[i - 1], b = voy.ret.points[i]; maxRet = Math.max(maxRet, L.gcDistanceNm(a.lat, a.lon, b.lat, b.lon) / ((b.t - a.t) / 3600)); }
ok(maxRet < 20, `schematic return track: fastest leg ${f1(maxRet)} kn (interpolated, low confidence)`);
console.log(`  return (schematic): ${f1(voy.ret.totalNm)} nm to Hashirajima by ${L.fmtDay(voy.ret.t1)}`);
// stateless: at() is a pure function
const a1 = voy.all.at(T('1941-12-02 00:30')), a2 = (voy.all.at(T('1941-11-28 12:00')), voy.all.at(T('1941-12-02 00:30')));
ok(a1.lat === a2.lat && a1.lon === a2.lon, 'voyage.at(t) is stateless');

// ---- 3. other layers ------------------------------------------------------------------------------------------
console.log('\n== waves, radar, carriers, operations');
for (const w of data.waves) {
  const tr = L.makeTrack(w.points);
  const kn = tr.totalNm / ((tr.t1 - tr.t0) / 3600);
  console.log(`  ${w.id}: ${w.count} aircraft, ${fmtClock(tr.t0)} -> ${fmtClock(tr.t1)}, ${f1(tr.totalNm)} nm, ${f1(kn)} kn ground speed`);
  ok(kn > 120 && kn < 185, `${w.id} ground speed ${f1(kn)} kn is physical for a B5N formation`);
}
ok(data.waves[0].count === 183 && data.waves[1].count === 167, 'wave strengths 183 + 167 = 350 (research)');
const p702 = L.makeTrack(data.waves[0].points).at(T('07:02'));
const rngMi = L.gcDistanceNm(data.radar.lat, data.radar.lon, p702.lat, p702.lon) * L.MI_PER_NM;
ok(Math.abs(rngMi - 132) < 6, `first wave at 07:02 is ${f1(rngMi)} statute miles from Opana (radar plot: 132)`);
const ring = L.rangeRing(data.radar.lat, data.radar.lon, data.radar.ringMi / L.MI_PER_NM);
ok(ring.every((p) => Math.abs(L.gcDistanceNm(data.radar.lat, data.radar.lon, p[0], p[1]) * L.MI_PER_NM - 132) < 0.01), 'radar ring radius 132 statute miles');
for (const c of data.carriers) { const p = c.points.find((x) => x.t >= T('07:55')) || c.points[0]; console.log(`  ${c.name.padEnd(15)} ${fmtClock(p.t)}  ${f2(p.lat)} ${f2(p.lon)}  ${f1(L.gcDistanceNm(p.lat, p.lon, 21.3639, -157.9603))} nm from Pearl Harbor (${p.confidence})`); }
const ent = data.carriers.find((c) => c.id === 'enterprise').points[0];
ok(Math.abs(L.gcDistanceNm(ent.lat, ent.lon, 21.3639, -157.9603) - 215) < 12, 'Enterprise about 215 nm west of Oahu at 06:18');
console.log('  operations in Hawaii time:');
for (const o of data.ops) console.log(`   ${L.fmtDay(o.t).padEnd(6)} ${fmtClock(o.t)}  ${o.label.padEnd(18)} ${o.from ? `from ${o.from.name} (${f1(L.gcDistanceNm(o.from.lat, o.from.lon, o.lat, o.lon))} nm; ${o.from.basis})` : '(marker only)'}`);
ok(data.ops.length === rd('research/chronology.json').simultaneousOps.length, `${data.ops.length} simultaneous operations, all from the research`);
ok(data.ops[0].id === 'kota_bharu' && data.ops[0].t < T('07:55'), 'Kota Bharu precedes Pearl Harbor');

// ---- 4. views: every key place of a view is in frame, on the near side of the globe ------------------------------
console.log('\n== views (16:9)');
const cam = new THREE.PerspectiveCamera();
const P = Object.fromEntries(data.places.map((p) => [p.id, p]));
const MUST = {
  pacific_overview: ['tokyo', 'hitokappu', 'pearl', 'midway', 'sanfrancisco', 'sandiego'],
  japan_expansion: ['tokyo', 'shanghai', 'hongkong', 'saigon', 'r_manchukuo', 'peking'],
  voyage: ['hitokappu', 'pearl', 'midway'],
  hawaii_approach: ['pearl', 'oahu', 'kauai'],
  simultaneous_ops: ['kotabharu', 'singapore', 'hongkong', 'manila', 'guam', 'wake', 'midway', 'pearl'],
  aftermath: ['pearl', 'midway', 'wake', 'hashirajima'],
};
for (const id of Object.keys(L.VIEWS)) {
  const seen = new Set();
  let line = `  ${id.padEnd(18)}`;
  for (const u of [0, 0.5, 1]) {
    const S = L.evalView({ view: id, u }, voy);
    L.placeCamera(cam, S.cam, 100, 16 / 9);
    for (const k of MUST[id]) if (L.projectLL(cam, P[k].lat, P[k].lon, 100).visible) seen.add(`${k}@${u}`);
    const on = L.LAYERS.filter((n) => S.L[n] && S.L[n].a > 0.01);
    line += ` u=${u}: ${f1(S.cam.lat)}N ${f1(S.cam.lon)}E alt ${f2(S.cam.alt)} [${on.join(',')}]`;
  }
  console.log(line);
  // every key place must be visible at the end of the move (u = 1); hawaii / voyage start close in
  ok(MUST[id].every((k) => seen.has(`${k}@1`) || (id === 'voyage' && k === 'hitokappu' && seen.has(`${k}@0`)) || (id === 'aftermath' && k === 'pearl' && seen.has(`${k}@0`))), `${id}: key places in frame (${MUST[id].join(', ')})`);
}
{
  const S = L.evalView({ view: 'hawaii_approach', u: 1 }, voy); L.placeCamera(cam, S.cam, 100, 16 / 9);
  const q = L.projectLL(cam, voy.launch.lat, voy.launch.lon, 100), e = L.projectLL(cam, 21.2, -161.2, 100);
  ok(q.visible && e.visible, 'hawaii_approach: launch point and Enterprise in frame');
  ok(L.rangeRing(data.radar.lat, data.radar.lon, 132 / L.MI_PER_NM, 24).filter((p) => L.projectLL(cam, p[0], p[1], 100).visible).length >= 10, 'hawaii_approach: the northern arc of the radar ring is in frame');
  const A = L.evalView({ view: 'north_pacific', u: 0.5, show: ['kido_butai_track'], from: '1941-11-26 06:00', to: '1941-12-07 06:00' }, voy);
  ok(A.view === 'pacific_overview' && A.L.track && Math.abs(A.L.track.t - (T('1941-11-26 06:00') + T('06:00')) / 2) < 1, "director demo spec { view: 'north_pacific', show: ['kido_butai_track'], from, to } resolves");
  const st = L.territoryStages(L.evalView({ view: 'japan_expansion', u: 0.5 }, voy).L.territory);
  ok(st[0] > 0.99 && st[1] > 0.99 && st[3] < 0.01, `japan_expansion u=0.5 stage weights ${st.map(f2).join(' ')}`);
}

// ---- 5. land triangulation -----------------------------------------------------------------------------------
console.log('\n== land mesh');
const t0 = performance.now();
const coast = fs.existsSync(path.join(ROOT, 'data/coast1941.json')) ? rd('data/coast1941.json') : null;
const swap = L.landWith1941(ne, coast);
ok(coast && swap.replaced >= 1 && swap.added >= 2, `Oahu swapped for the 1941 coast: ${swap.replaced} Natural Earth polygons out, ${swap.added} in (Oahu, Ford Island, islets)`);
console.log(`  1941 Oahu: ${swap.replaced} Natural Earth polygon(s) replaced by ${swap.added} from data/coast1941.json`);
const land = L.triangulateLand(swap.land, ne.q, 3);
const ms = performance.now() - t0;
let maxE = 0;
for (let i = 0; i < land.index.length; i += 3) for (let k = 0; k < 3; k++) {
  const a = land.index[i + k], b = land.index[i + ((k + 1) % 3)];
  maxE = Math.max(maxE, Math.hypot((land.ll[a * 2] - land.ll[b * 2]) * Math.cos(land.ll[a * 2 + 1] * Math.PI / 180), land.ll[a * 2 + 1] - land.ll[b * 2 + 1]));
}
console.log(`  ${ne.land.length} polygons -> ${land.ll.length / 2} vertices, ${land.index.length / 3} triangles in ${ms.toFixed(0)} ms; longest edge ${f2(maxE)} deg`);
ok(maxE < 3.6, 'no triangle edge longer than ~3 degrees (flat triangles hug the sphere)');
const inPoly = (lon, lat) => { for (let i = 0; i < land.index.length; i += 3) { const [a, b, c] = [land.index[i], land.index[i + 1], land.index[i + 2]]; const x1 = land.ll[a * 2] - lon, y1 = land.ll[a * 2 + 1] - lat, x2 = land.ll[b * 2] - lon, y2 = land.ll[b * 2 + 1] - lat, x3 = land.ll[c * 2] - lon, y3 = land.ll[c * 2 + 1] - lat; const d1 = x1 * y2 - x2 * y1, d2 = x2 * y3 - x3 * y2, d3 = x3 * y1 - x1 * y3; if ((d1 >= 0 && d2 >= 0 && d3 >= 0) || (d1 <= 0 && d2 <= 0 && d3 <= 0)) return true; } return false; };
ok(inPoly(139.7, 35.9) && inPoly(-157.95, 21.48) && inPoly(147.9, 45.1), 'land at Tokyo plain, central Oahu, Etorofu');
ok(!inPoly(-157.96, 21.2) && !inPoly(170, 35) && !inPoly(-158, 25.4), 'sea south of Pearl Harbor, in mid-Pacific, at the launch point');
// the 1941 harbor on the globe (world metres -> lon / lat with the core's own conversion)
if (coast) {
  const { toLatLon } = await import('../src/core/geo.js');
  const at = (x, z) => { const p = toLatLon(x, z); return inPoly(p.lon, p.lat); };
  ok(at(300, 300), 'Ford Island is land on the strategic map');
  const wet = { 'channel off Battleship Row': [1250, 450], 'East Loch': [1500, -1500], 'entrance channel': [-750, 4200], 'Middle Loch': [-2400, -1800] };
  for (const [name, [x, z]] of Object.entries(wet)) ok(!at(x, z), `${name} is water on the strategic map`);
}

// ---- 6. overlay routes (research fallback) ----------------------------------------------------------------------
console.log('\n== tactical overlay routes (research fallback, no battle plan)');
for (const sel of ['wave1', 'wave2']) {
  const r = L.overlayRoutes(null, data, sel);
  const roles = {}; for (const x of r) roles[x.role] = (roles[x.role] || 0) + 1;
  console.log(`  ${sel}: ${r.length} groups ${JSON.stringify(roles)}, ${r.reduce((s, x) => s + x.pts.length, 0)} points`);
  ok(r.length === data.routes[sel].length && r.every((x) => x.pts.length > 8 && x.role !== 'other'), `${sel}: every research group has a route and a role`);
  ok(r.every((x) => x.pts.every((p) => p[1] >= 20 && p[1] < 5000 && Number.isFinite(p[0] + p[2]))), `${sel}: altitudes 20 m .. 5 km`);
}
ok(L.overlayRoutes(null, data, ['torpedo_akagi', 'w2_dive_kaga']).length === 2, 'selection by group id');

console.log(fails ? `\n${fails} FAILED` : '\nall checks passed');
process.exit(fails ? 1 : 0);
