#!/usr/bin/env node
// Ships system - renderer-free checks.   node --import ./tools/node-three.mjs tools/ships-check.mjs [--kit] [--quiet]
//   every ship floats in water at every sample between 05:00 and 11:00, no two hulls intersect, nests are in
//   the documented order, tracks are physical, the capsizes follow the record, the lists for the battle plan
//   are well formed, the Kido Butai is where the research puts it.   --kit also builds every model spec headless.
import { createNodeApp } from './node-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { createFleet, footprint, quadsOverlap, HULL_SAMPLES } from '../src/systems/ships/fleet.js';
import { loadCatalogue, resolveSpec } from '../src/systems/ships/fleet_catalogue.js';
import fs from 'node:fs';
import * as THREE from 'three';

const args = process.argv.slice(2), quiet = args.includes('--quiet');
const app = await createNodeApp({ requireTerrain: true }), H = app.height, { DEG, KT, NMI, toWorld } = app.geo;
const fleet = await createFleet(app), data = fleet.data;
let fails = 0, warns = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  FAIL ' + msg); } return c; };
const warn = (c, msg) => { if (!c) { warns++; console.log('  warn ' + msg); } return c; };
const tbl = (rows) => { const w = rows[0].map((_, i) => Math.max(...rows.map((r) => String(r[i]).length))); for (const r of rows) console.log('  ' + r.map((c, i) => String(c).padEnd(w[i])).join('  ')); };

console.log(`\n== ships: ${data.ships.length} records (${fleet.ships.length} in the scene, ${fleet.notInScene.length} listed only) ==`);
{ const by = {}; for (const r of data.ships) { const k = `${r.side} ${r.type}`; by[k] = by[k] || [0, 0]; by[k][0]++; if (r.inScene !== false) by[k][1]++; }
  tbl([['side type', 'records', 'in scene'], ...Object.entries(by).sort().map(([k, v]) => [k, v[0], v[1]])]);
  const moor = {}; for (const r of data.ships) if (r.side === 'us') moor[r.mooring.kind] = (moor[r.mooring.kind] || 0) + 1; console.log('  US mooring kinds:', JSON.stringify(moor));
  const R = JSON.parse(fs.readFileSync(new URL('../research/us_ships.json', import.meta.url), 'utf8')), K = JSON.parse(fs.readFileSync(new URL('../research/kido_butai.json', import.meta.url), 'utf8'));
  ok(data.ships.filter((r) => r.side === 'us').length >= R.ships.length, `every US research ship has a record (${R.ships.length})`);
  ok(K.ships.every((s) => data.ships.some((r) => r.id === s.id)), 'every Kido Butai research ship has a record');
  ok(data.ships.filter((r) => r.type === 'BB' && r.side === 'us').length === R.summary.totals.battleshipsPresent, 'eight US battleships');
  ok(new Set(data.ships.map((r) => r.id)).size === data.ships.length, 'ids unique');
  // torpedo hits against the research totals
  const tot = R.summary.totals.torpedoHitsOnUSShips || {}, rows = [['ship', 'torpedo', 'bomb', 'near miss', 'other', 'research torpedoes']];
  for (const e of fleet.ships) { const h = e.rec.hits || []; if (!h.length) continue; const n = (k) => h.filter((x) => x.kind === k).length; rows.push([e.id, n('torpedo'), n('bomb'), n('near_miss'), h.length - n('torpedo') - n('bomb') - n('near_miss'), tot[e.id] != null ? JSON.stringify(tot[e.id]) : '']); }
  ok(fleet.hits.filter((h) => h.kind === 'torpedo').length === tot.total, `torpedo hits ${fleet.hits.filter((h) => h.kind === 'torpedo').length} = research total ${tot.total}`);
  if (!quiet) { console.log('\n== documented hits =='); tbl(rows); console.log('  research torpedo totals:', JSON.stringify(tot).slice(0, 400)); }
}

// ---- water + intersections over time -----------------------------------------------------------------------
console.log('\n== in-water and hull-intersection checks, 05:00-11:00 every 10 s ==');
const exemptWater = (e) => e.rec.mooring.kind === 'ashore' || e.rec.attach;
function hullInWater(e, t) {
  const p = e._pose(t), hr = p.heading * DEG, fx = Math.sin(hr), fz = -Math.cos(hr), rx = Math.cos(hr), rz = Math.sin(hr), L = e.length, B = e.beam;
  let bad = 0, n = 0, minD = Infinity;
  for (const [a, b] of HULL_SAMPLES) {
    const x = p.x + fx * a * L + rx * b * B, z = p.z + fz * a * L + rz * b * B; n++;
    if (!H.isWater(x, z)) bad++; else minD = Math.min(minD, H.depth(x, z));
  }
  return { bad, n, minD };
}
const t0 = T('05:00'), t1 = T('11:00'), movers = fleet.ships.filter((e) => e.moves), statics = fleet.ships.filter((e) => !e.moves);
let waterFails = 0, shallow = [];
for (const e of statics) { if (exemptWater(e)) continue; const w = hullInWater(e, t0); if (w.bad) { waterFails++; ok(false, `${e.id}: ${w.bad}/${w.n} hull points on land at its berth`); } else if (w.minD < Math.min(2, e.draught * 0.5)) shallow.push(`${e.id} ${w.minD.toFixed(1)}`); }
const moverStats = [['ship', 'samples', 'on land', 'first', 'max kn', 'max turn deg/s', 'min depth m', 'path km']];
for (const e of movers) {
  if (e.rec.attach) continue;
  let bad = 0, first = null, n = 0, vmax = 0, wmax = 0, minD = Infinity, path = 0, ph = null, px = null, pz = null;
  for (let t = t0; t <= t1; t += 10) {
    if (!e.isActive(t)) { ph = null; continue; }
    const p = e._pose(t), st = e.state(t); n++;
    if (e.side !== 'jp' || e.rec.track) { const w = hullInWater(e, t); if (w.bad) { bad++; first = first ?? fmtClock(t, true); } minD = Math.min(minD, w.minD); }
    vmax = Math.max(vmax, st.speedKn);
    if (ph != null) { wmax = Math.max(wmax, Math.abs(((p.heading - ph + 540) % 360) - 180) / 10); path += Math.hypot(p.x - px, p.z - pz); }
    ph = p.heading; px = p.x; pz = p.z;
  }
  moverStats.push([e.id, n, bad, first || '', vmax.toFixed(1), wmax.toFixed(2), minD === Infinity ? '-' : minD.toFixed(1), (path / 1000).toFixed(1)]);
  if (bad) waterFails++;
  ok(bad === 0, `${e.id}: ${bad} samples with hull points on land (first ${first})`);
  ok(vmax < 42, `${e.id}: speed ${vmax.toFixed(1)} kn`); warn(vmax < 34, `${e.id}: speed ${vmax.toFixed(1)} kn`); warn(wmax < 3.2, `${e.id}: turn rate ${wmax.toFixed(2)} deg/s`);
}
if (!quiet) tbl(moverStats.filter((r, i) => i === 0 || r[0].length));
console.log(`  static ships in water: ${statics.filter((e) => !exemptWater(e)).length - waterFails >= 0 ? 'checked ' + statics.filter((e) => !exemptWater(e)).length : ''}; exempt (deck cargo / ashore / in the floating dock): ${fleet.ships.filter(exemptWater).map((e) => e.id).join(', ')}`);
if (shallow.length) console.log(`  note: modelled depth under ${shallow.length} moored hulls is less than 2 m (present-day raster): ${shallow.slice(0, 30).join(', ')}`);

const allowPair = (a, b) => { const k = [a.id, b.id].sort().join('|'); return a.rec.attach?.to === b.id || b.rec.attach?.to === a.id || (a.rec.attach && b.rec.attach && a.rec.attach.to === b.rec.attach.to && a.rec.mooring.kind === 'cargo') || a.rec.options.midget || b.rec.options.midget; };
const solid = (e, t) => e.isActive(t) && e._pose(t).depth < 2 && e.rec.mooring.kind !== 'ashore' && !(e.rec.attach && e.rec.mooring.kind === 'cargo');
let hitPairs = new Map();
const A = [], B = [];
function testPair(a, b, t) {
  if (allowPair(a, b) || !solid(a, t) || !solid(b, t)) return;
  const pa = a._pose(t), pb = b._pose(t); if (Math.hypot(pa.x - pb.x, pa.z - pb.z) > (a.length + b.length) / 2) return;
  if (quadsOverlap(footprint(a, t, 0.6, A), footprint(b, t, 0.6, B))) { const k = `${a.id}|${b.id}`; const r = hitPairs.get(k) || { n: 0, first: t, last: t }; r.n++; r.last = t; hitPairs.set(k, r); }
}
for (let i = 0; i < statics.length; i++) for (let j = i + 1; j < statics.length; j++) testPair(statics[i], statics[j], t0);
for (let t = t0; t <= t1; t += 10) for (let i = 0; i < movers.length; i++) { const a = movers[i]; if (a.side === 'jp' && !a.rec.track) continue; for (const b of statics) testPair(a, b, t); for (let j = i + 1; j < movers.length; j++) testPair(a, movers[j], t); }
{ const jp = movers.filter((e) => e.rec.formation); for (let i = 0; i < jp.length; i++) for (let j = i + 1; j < jp.length; j++) testPair(jp[i], jp[j], T('06:00')); }
for (const [k, r] of hitPairs) ok(false, `hulls intersect: ${k}  ${fmtClock(r.first, true)}-${fmtClock(r.last, true)} (${r.n} samples)`);
console.log(`  hull pairs intersecting: ${hitPairs.size}`);

// ---- berths and nests ----------------------------------------------------------------------------------------
console.log('\n== berths and nests ==');
const S = (id) => fleet.getShip(id), rel = (a, b, t = t0) => { const pa = S(a)._pose(t), pb = S(b)._pose(t), hr = pa.heading * DEG, dx = pb.x - pa.x, dz = pb.z - pa.z; return { ahead: dx * Math.sin(hr) - dz * Math.cos(hr), right: dx * Math.cos(hr) + dz * Math.sin(hr), d: Math.hypot(dx, dz) }; };
const rows = [['pair', 'abeam m', 'gap m', 'along m']];
for (const [inb, outb] of [['maryland', 'oklahoma'], ['tennessee', 'west_virginia'], ['arizona', 'vestal'], ['helena', 'oglala'], ['honolulu', 'st_louis'], ['downes', 'cassin']]) {
  const r = rel(inb, outb), gap = Math.abs(r.right) - (S(inb).beam + S(outb).beam) / 2; rows.push([`${inb} > ${outb}`, r.right.toFixed(1), gap.toFixed(1), r.ahead.toFixed(1)]);
  ok(gap > 0.5 && gap < 8, `${inb}/${outb}: gap ${gap.toFixed(1)} m`);
}
tbl(rows);
// outboard = away from Ford Island (bearing 141.5 from the row)
for (const [inb, outb] of [['maryland', 'oklahoma'], ['tennessee', 'west_virginia'], ['arizona', 'vestal']]) { const a = S(inb)._pose(t0), b = S(outb)._pose(t0), se = (b.x - a.x) * Math.sin(141.5 * DEG) - (b.z - a.z) * Math.cos(141.5 * DEG); ok(se > 15, `${outb} lies outboard (south-east) of ${inb}: ${se.toFixed(1)} m`); }
{ const row = ['california', 'maryland', 'tennessee', 'arizona', 'nevada'].map((id) => { const p = S(id)._pose(t0); return p.x * Math.sin(51.5 * DEG) - p.z * Math.cos(51.5 * DEG); }); ok(row.every((v, i) => i === 0 || v > row[i - 1] + 100), `Battleship Row order SW -> NE: California, Maryland, Tennessee, Arizona, Nevada (${row.map((v) => v.toFixed(0)).join(', ')})`); }
{ const r1 = rel('pennsylvania', 'cassin'), r2 = rel('pennsylvania', 'downes'); ok(r1.ahead > 100 && r2.ahead > 100, `Pennsylvania astern of Cassin (${r1.ahead.toFixed(0)} m ahead of her) and Downes (${r2.ahead.toFixed(0)} m)`);
  const dk = fleet.dockById.drydock1, hr = dk.axisDeg * DEG; for (const id of ['pennsylvania', 'cassin', 'downes']) { const p = S(id)._pose(t0), dx = p.x - dk.x, dz = p.z - dk.z, al = dx * Math.sin(hr) - dz * Math.cos(hr), ac = dx * Math.cos(hr) + dz * Math.sin(hr); ok(Math.abs(al) + S(id).length / 2 <= dk.length / 2 + 1 && Math.abs(ac) + S(id).beam / 2 <= dk.width / 2 + 1, `${id} inside the Dry Dock No. 1 rectangle (along ${al.toFixed(0)}, across ${ac.toFixed(1)})`); }
  const before = S('cassin').state(T('07:50')), after = S('cassin').state(T('10:00')); console.log(`  Dry Dock 1: Cassin sink ${before.sink.toFixed(1)} m on the blocks at 07:50 (dock dry, water ${fleet.dockWater('drydock1', T('07:50'))} m), ${after.sink.toFixed(1)} m and list ${after.list.toFixed(0)} deg at 10:00 (water ${fleet.dockWater('drydock1', T('10:00')).toFixed(1)} m); Pennsylvania sink ${S('pennsylvania').state(T('07:50')).sink.toFixed(1)} m`);
  ok(Math.abs(S('pennsylvania').state(T('07:50')).sink) < 1.5, 'Pennsylvania sits near her normal waterline on the blocks'); }
{ const sh = S('shaw').getPosition(t0), yf = S('yfd_2').getPosition(t0); ok(Math.hypot(sh.x - yf.x, sh.z - yf.z) < 40 && sh.y > 3, `Shaw rides on the blocks of YFD-2 (y ${sh.y.toFixed(1)} m)`); }
{ const ne = rel('maryland', 'neosho'); console.log(`  Neosho ${ne.d.toFixed(0)} m from Maryland at the fuel dock; California alone: nearest hull ${Math.min(...fleet.ships.filter((e) => e.id !== 'california' && e.side === 'us').map((e) => rel('california', e.id).d)).toFixed(0)} m`); }

// ---- key timelines -------------------------------------------------------------------------------------------
console.log('\n== capsizes and sinkings ==');
{ const rows = [['time', 'Oklahoma list', 'y', 'capsized', 'Utah list', 'Arizona sink', 'W.Virginia list/sink', 'California', 'Oglala list']];
  for (const c of ['07:55', '07:58', '08:00', '08:03', '08:05', '08:08', '08:10', '08:30', '09:00', '09:30', '10:00', '10:30']) { const t = T(c), o = S('oklahoma').state(t), u = S('utah').state(t), a = S('arizona').state(t), w = S('west_virginia').state(t), ca = S('california').state(t), og = S('oglala').state(t);
    rows.push([c, o.list.toFixed(0), S('oklahoma').getPosition(t).y.toFixed(1), o.capsized.toFixed(2), u.list.toFixed(0), a.sink.toFixed(1), `${w.list.toFixed(0)} / ${w.sink.toFixed(1)}`, `${ca.list.toFixed(0)} / ${ca.sink.toFixed(1)}`, og.list.toFixed(0)]); }
  tbl(rows);
  const o = S('oklahoma'); ok(Math.abs(o.state(T('08:10')).list + 151) < 2 && o.state(T('07:56')).list === 0, 'Oklahoma: upright at 07:56, 151 deg to port by 08:08-08:10');
  ok(!o.state(T('08:10')).afloat && o.state(T('07:56')).afloat, 'Oklahoma afloat flag');
  // capsized hull: highest point of the section a few metres above water, lowest at or below the mud line
  const top = new THREE.Vector3(); let hi = -99; // the hull section is rounded at the bilge (fleet.js settles the wreck on the same superellipse), so sample that, not the box corner
  for (const x of [-1, 1]) { o.localToWorld(T('08:30'), [x * o.beam / 2, 7, 0], top); hi = Math.max(hi, top.y); for (let i = 0; i <= 8; i++) { const th = (i / 8) * Math.PI / 2; o.localToWorld(T('08:30'), [x * o.beam / 2 * Math.sqrt(Math.cos(th)), -o.draught * Math.sqrt(Math.sin(th)), 0], top); hi = Math.max(hi, top.y); } }
  ok(hi > 3 && hi < 8, `Oklahoma capsized: bilge ${hi.toFixed(1)} m above water`);
  ok(Math.abs(S('utah').state(T('08:15')).list) > 150, 'Utah capsized by 08:12'); ok(Math.abs(S('oglala').state(T('10:05')).list) > 85, 'Oglala on her side at 10:00');
  ok(S('arizona').state(T('08:30')).sink > 4, 'Arizona on the bottom by 08:20'); }
{ const n = S('nevada'), rows = [['time', 'x', 'z', 'heading', 'kn', 'list', 'sink', 'in water']];
  for (const c of ['08:39', '08:41', '08:45', '08:50', '08:55', '09:00', '09:05', '09:08', '09:10', '10:00', '10:40', '10:50']) { const t = T(c), p = n._pose(t), s = n.state(t); rows.push([c, p.x.toFixed(0), p.z.toFixed(0), p.heading.toFixed(0), s.speedKn.toFixed(1), s.list.toFixed(1), s.sink.toFixed(1), hullInWater(n, t).bad ? 'NO' : 'yes']); }
  console.log('\n== Nevada sortie =='); tbl(rows);
  const hp = toWorld(21.3484, -157.9681), p = n._pose(T('09:15')); ok(Math.hypot(p.x - hp.x, p.z - hp.z) < 400, `Nevada aground near Hospital Point at 09:10 (${Math.hypot(p.x - hp.x, p.z - hp.z).toFixed(0)} m from the point)`);
  const wp = toWorld(21.3418, -157.9716), q = n._pose(T('10:50')); ok(Math.hypot(q.x - wp.x, q.z - wp.z) < 500, `Nevada beached near Waipio Point at 10:45 (${Math.hypot(q.x - wp.x, q.z - wp.z).toFixed(0)} m)`); }
{ const m = S('monaghan'), sub = S('i22_tou'), t = T('08:43'), a = m._pose(t), b = sub._pose(t); console.log(`\n== Monaghan / midget ==\n  08:43 Monaghan ${m.state(t).speedKn.toFixed(1)} kn, ${Math.hypot(a.x - b.x, a.z - b.z).toFixed(0)} m from the midget (depth ${b.depth.toFixed(1)} m)`); const tr = T('08:43:05'), bow = m.localToWorld(tr, [0, 0, -m.length / 2], new THREE.Vector3()), br = sub._pose(tr), miss = Math.hypot(bow.x - br.x, bow.z - br.z);   // bt3: the ram is on her stem at 08:43:05 (battle hit_monaghan_1)
  console.log(`  08:43:05 Monaghan's stem ${miss.toFixed(1)} m from the midget`); ok(miss < 8, 'Monaghan rams the midget with her stem at 08:43:05');
  const w = S('ward'), s2 = S('i20_tou'), tt = T('06:45'), c = w._pose(tt), d = s2._pose(tt); console.log(`  06:45 Ward ${w.state(tt).speedKn.toFixed(1)} kn heading ${c.heading.toFixed(0)}, midget ${Math.hypot(c.x - d.x, c.z - d.z).toFixed(0)} m off, depth ${d.depth.toFixed(1)} m, active ${s2.isActive(tt)}`); ok(Math.hypot(c.x - d.x, c.z - d.z) < 120, 'Ward within 120 m of the midget at 06:45'); }

// ---- Kido Butai ----------------------------------------------------------------------------------------------
console.log('\n== Kido Butai ==');
{ const f = fleet.force, v = new THREE.Vector3(), rows = [['time', 'lat', 'lon', 'course', 'kn', 'Akagi roll/pitch', 'nm N of Kahuku']];
  const kah = toWorld(21.71, -157.98);
  for (const c of ['05:00', '05:45', '05:52', '06:00', '06:10', '06:22', '07:00', '07:15', '07:40', '09:30', '10:30']) { const t = T(c); f.centre(t, v); const ll = app.geo.toLatLon(v.x, v.z), a = S('akagi').state(t); rows.push([c, (ll.lat ?? ll[0]).toFixed(3), (ll.lon ?? ll[1]).toFixed(3), f.course(t).toFixed(0), (f.speed(t) / KT).toFixed(1), `${a.roll.toFixed(1)} / ${a.pitch.toFixed(1)}`, (Math.hypot(v.x - kah.x, v.z - kah.z) / NMI).toFixed(0)]); }
  tbl(rows);
  ok(Math.abs(f.course(T('06:05')) - 70) < 2 && Math.abs(f.speed(T('06:05')) / KT - 24) < 1.5, 'launch course 070 at 24 kn during the first-wave launch'); ok(Math.abs(f.course(T('06:40')) - 180) < 2, 'course 180 between the launches'); ok(Math.abs(f.course(T('07:18')) - 70) < 2, 'course 070 for the second-wave launch');
  const jp = fleet.list('jp').filter((e) => e.rec.formation); ok(jp.length === 18, `18 ships in the launch disposition (${jp.length})`);
  const ak = S('akagi').getPosition(T('06:00')), kg = S('kaga').getPosition(T('06:00')); ok(Math.abs(kg.z - ak.z + 7000) < 5 && Math.abs(kg.x - ak.x) < 5, 'Kaga 7,000 m north of Akagi (astern in the base-course frame)');
  let rmax = 0, pmax = 0; for (let t = T('05:55'); t < T('06:20'); t += 1) { const s = S('akagi').state(t); rmax = Math.max(rmax, Math.abs(s.roll)); pmax = Math.max(pmax, Math.abs(s.pitch)); } console.log(`  Akagi during the launch: max roll ${rmax.toFixed(1)} deg, max pitch ${pmax.toFixed(1)} deg (bow +-${(Math.sin(pmax * DEG) * 130).toFixed(1)} m)`); ok(rmax < 15 && pmax < 4, 'carrier motion within the reported range');
  console.log(`  voyage track: ${fleet.voyageTrack.length} points ${fleet.voyageTrack[0].t} .. ; midgets ${fleet.ships.filter((e) => e.rec.options.midget).length}, mother submarines ${fleet.ships.filter((e) => e.rec.typeName === 'submarine (midget carrier)').length}; not in the scene: ${fleet.notInScene.map((r) => r.id).join(', ')}`); }

// ---- lists for the battle plan -------------------------------------------------------------------------------
console.log('\n== lists for the battle plan ==');
{ const kinds = {}; for (const h of fleet.hits) kinds[h.kind] = (kinds[h.kind] || 0) + 1;
  console.log(`  hits ${fleet.hits.length} ${JSON.stringify(kinds)}; fires ${fleet.fires.length} (attached ${fleet.fires.filter((f) => f.attach).length}); AA sites ${fleet.aaSites.length} on ${new Set(fleet.aaSites.map((a) => a.attach)).size} ships`);
  ok(fleet.hits.every((h) => Number.isFinite(h.t) && h.pos.every(Number.isFinite) && fleet.getShip(h.targetId)), 'hits well formed');
  ok(fleet.fires.every((f) => f.t1 > f.t0 && f.radius > 0 && f.intensity.length >= 2 && (f.attach ? fleet.getShip(f.attach) && f.local : f.pos)), 'fires well formed');
  ok(fleet.aaSites.every((a) => a.activity.length && a.activity.every((k, i, arr) => i === 0 || k[0] > arr[i - 1][0]) && a.rate > 0), 'AA sites well formed');
  const first = Math.min(...fleet.aaSites.map((a) => a.activity.find((k) => k[1] > 0)[0])); ok(first >= T('07:56') && first <= T('08:02'), `first AA fire at ${fmtClock(first, true)}`);
  const act = (t) => fleet.ships.reduce((s, e) => s + e.state(t).aa, 0); console.log(`  summed AA activity: 07:55 ${act(T('07:55')).toFixed(1)}, 08:10 ${act(T('08:10')).toFixed(1)}, 08:40 ${act(T('08:40')).toFixed(1)}, 09:05 ${act(T('09:05')).toFixed(1)}, 10:15 ${act(T('10:15')).toFixed(1)}`);
  ok(act(T('09:05')) > act(T('08:10')), 'AA heavier in the second wave than in the first');
  // every torpedo hit is on the hull side below the waterline, every hit inside the ship's length
  ok(fleet.hits.every((h) => Math.abs(h.local[2]) <= fleet.getShip(h.targetId).length / 2 + 1), 'hits lie within the hull length');
  // stateless: same answer whatever the order of queries
  const e = S('nevada'), a1 = e.getPosition(T('08:50')).toArray(); e.getPosition(T('09:30')); e.getPosition(T('07:00')); const a2 = e.getPosition(T('08:50')).toArray(); ok(a1.every((v, i) => v === a2[i]), 'state is a pure function of t'); }
console.log(`  corrections recorded: ${data.corrections.length} (${data.corrections.filter((c) => c.kind === 'unresolved').length} unresolved)`); for (const c of data.corrections.filter((c) => c.kind === 'unresolved')) warn(false, `unresolved: ${c.id} ${c.reason}`);

// ---- optional: build every model spec headless ---------------------------------------------------------------
if (args.includes('--kit')) {
  console.log('\n== model specs (kit, headless) ==');
  const img = (w, h) => ({ data: new Uint8ClampedArray(w * h * 4), width: w, height: h });
  const ctx = () => new Proxy({}, { get: (o, k) => (k === 'getImageData' || k === 'createImageData' ? (a, b, c, d) => img(c || a, d || b) : k === 'measureText' ? () => ({ width: 8 }) : /Gradient|Pattern/.test(String(k)) ? () => ({ addColorStop() {} }) : () => undefined), set: () => true });
  globalThis.document = { createElement: () => { const c = { width: 1, height: 1, style: {} }; c.getContext = () => ctx(); return c; } };
  const kit = await import('../src/systems/ships/kit.js'); kit.initShipKit({ quality: app.quality, uniforms: {}, makeUniforms: (x) => x || {}, env: app.env, time: app.time });
  const cat = await loadCatalogue(app, data.classModules), seen = new Map(), rows = [['key', 'source', 'ships', 'far tris', 'mid tris/calls', 'hero tris/calls', 'aa', 'decks', 'L x B']];
  console.log('  catalogue modules:', cat.modules.join(', ') || '(none)', cat.problems.length ? 'problems: ' + cat.problems.join('; ') : '');
  for (const e of fleet.ships) {
    const r = resolveSpec(cat, e.rec), key = r.spec.key || r.spec.name;
    if (seen.has(key)) { seen.get(key).n++; continue; }
    const row = { n: 1 }; seen.set(key, row);
    try { const m = kit.buildShip(r.spec, { lod: 2 }), s = [m.stats(2), m.stats(1), m.stats(0)]; row.r = [key, r.source + (r.note ? '!' : ''), 0, s[0].triangles, `${s[1].triangles}/${s[1].calls}`, `${s[2].triangles}/${s[2].calls}`, m.anchors.aa.length, m.anchors.decks.length, `${m.dims.length.toFixed(0)} x ${m.dims.beam.toFixed(1)}`];
      ok(Math.abs(m.dims.length - e.length) < e.length * 0.06 + 1, `${key}: model length ${m.dims.length.toFixed(1)} vs ${e.length}`);
    } catch (err) { ok(false, `${key}: spec does not build: ${err.message}`); row.r = [key, r.source, 0, 'ERR', '', '', '', '', '']; if (args.includes('--trace')) console.log(err.stack.split('\n').slice(0, 6).join('\n')); }
  }
  for (const v of seen.values()) { v.r[2] = v.n; rows.push(v.r); } tbl(rows);
}
console.log(`\n${fails ? 'FAILED' : 'OK'}: ${fails} failures, ${warns} warnings`);
process.exit(fails ? 1 : 0);
