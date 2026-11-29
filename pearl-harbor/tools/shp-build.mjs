#!/usr/bin/env node
// Ships system - data generator:  research/*.json  ->  data/ships.json
//
//   node --import ./tools/node-three.mjs tools/shp-build.mjs [--quiet]
//
// Derives the runtime ship list from the research dossiers and VERIFIES / CORRECTS every position against the
// terrain the app actually draws (assets/geo water mask, 8 m per pixel, with the 1941 shoreline corrections of
// assets/geo/harbor1941.json applied - tools/h41-build.mjs; re-run this tool after changing them):
//   - nests are rebuilt side by side from the nest order with a fender gap;
//   - every moored group is moved by the smallest translation that puts every hull in water clear of other hulls;
//   - track knots near a corrected berth move with it, knots on land are moved to the nearest clear water, and
//     departures from a nest get a short straight "slide" knot so a hull does not pivot through its neighbours;
// Each correction is recorded in data/ships.json -> corrections[] with its reason.  Re-run after editing the research.
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { T } from '../src/core/timeutil.js';
import { hashString } from '../src/core/math.js';
import { KnotTrack, quadsOverlap, HULL_SAMPLES } from '../src/systems/ships/fleet.js';
import { makeDepthCharge } from '../src/systems/battle/ordnance.js';   // bt3: the I-22 boat lies where Monaghan's depth charges burst

const quiet = process.argv.includes('--quiet');
const app = await createNodeApp({ requireTerrain: true });
const { toWorld, DEG } = app.geo, H = app.height;
const US = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/us_ships.json'), 'utf8'));
const KB = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/kido_butai.json'), 'utf8'));
const h01 = (s) => hashString(s) / 4294967296;
const r1 = (v) => +v.toFixed(1), r2 = (v) => +v.toFixed(2);
const pad = (n) => String(n).padStart(2, '0');
/** sim seconds -> 'HH:MM:SS' (7 December) or 'YYYY-MM-DD HH:MM:SS' */
function clock(t) {
  const day = Math.floor(t / 86400), s = Math.round(t - day * 86400), hh = `${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  if (day === 0) return hh;
  const d = new Date(Date.UTC(1941, 11, 7 + day)); return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${hh}`;
}
const corrections = [];
const fwd = (h) => [Math.sin(h * DEG), -Math.cos(h * DEG)], right = (h) => [Math.cos(h * DEG), Math.sin(h * DEG)];
const angDiff = (a, b) => { let d = ((b - a + 180) % 360 + 360) % 360 - 180; return d === -180 ? 180 : d; };

// ---------------------------------------------------------------------------------------------------------
// type tables
// ---------------------------------------------------------------------------------------------------------
const slug = (s) => String(s || 'x').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');
function usType(s) {
  const t = s.type, c = s.class || '';
  const G = (type, template, options = {}, draught, key) => ({ type, template, options: { template, ...options }, draught, classId: `gen_${type.toLowerCase()}_${key || slug(c)}` });
  if (t === 'battleship') return { type: 'BB', classId: s.id, options: {}, draught: 9.2, catalogue: true };
  if (t.startsWith('target ship')) return { type: 'AG', classId: s.id, options: {}, draught: 8.6, catalogue: true };
  if (t === 'heavy cruiser') return G('CA', 'cruiser', { layout: 'new_orleans' }, 6.9);
  if (t === 'light cruiser') return c === 'Omaha' ? G('CL', 'cruiser', { layout: 'omaha' }, 5.0) : G('CL', 'cruiser', { layout: 'brooklyn', twin5: c === 'St. Louis' }, 6.6);
  if (t === 'destroyer') {
    if (c === 'Wickes' || c === 'Clemson') return G('DD', 'destroyer', { flush: true }, 3.0, 'flush');
    return G('DD', 'destroyer', { funnels: c === 'Bagley' || c === 'Sampson' ? 1 : 2, guns: c === 'Bagley' ? 4 : 5, leader: c === 'Porter' || c === 'Sampson' }, 3.6);
  }
  if (t === 'light minelayer') return G('DM', 'destroyer', { flush: true, dm: true }, 3.0, 'flush');
  if (t === 'high-speed minesweeper') return G('DMS', 'destroyer', { flush: true, dms: true, gun: '3in50' }, 3.0, 'flush');
  if (t.startsWith('seaplane tender (destroyer)')) return G('AVD', 'destroyer', { flush: true, funnels: 2, gun: '3in50' }, 3.0, 'flush');
  if (t === 'minesweeper') return G('AM', 'small', { layout: 'bird' }, 3.0, 'lapwing');
  if (t === 'small seaplane tender') return G('AVP', 'small', { layout: 'bird' }, 3.0, 'lapwing');
  if (t === 'submarine rescue vessel') return G('ASR', 'small', { layout: 'bird' }, 3.0, 'lapwing');
  if (t === 'fleet tug') return G('AT', 'small', { layout: 'bird' }, 3.2);
  if (t === 'coastal minesweeper') return G('AMc', 'small', { layout: 'tug', armed: false }, 2.4);
  if (t === 'yard tug') return G('YT', 'small', { layout: 'tug', armed: false }, 2.8);
  if (t === 'garbage lighter') return G('YG', 'small', { layout: 'tug', armed: false }, 2.4);
  if (t === 'net gate vessel') return G('YNg', 'small', { layout: 'barge', funnel: false, houseF0: 0.3, houseF1: 0.7, armed: false }, 1.8);
  if (t.startsWith('dredge')) return G('YM', 'small', { layout: 'barge', gantry: true, houseH: 5, armed: false }, 2.4);
  if (t.startsWith('hulk')) return G('IX', 'small', { layout: 'barge', funnel: false, houseF0: 0.12, houseF1: 0.9, houseH: 5, armed: false, fb: 4.2 }, 5.2);
  if (t === 'submarine') return G('SS', 'submarine', { bigGun: c === 'Narwhal' }, 4.6);
  if (t === 'motor torpedo boat') return G('PT', 'pt', {}, 1.3);
  if (t === 'floating drydock') return G('YFD', 'floating_dock', { armed: false }, 2.6);
  if (t === 'fleet oiler') return G('AO', 'auxiliary', { layout: 'oiler' }, 8.6);
  if (t === 'hospital ship') return G('AH', 'auxiliary', { layout: 'liner', palette: 'us_hospital', armed: false }, 6.4);
  if (t.startsWith('seaplane tender')) return G('AV', 'auxiliary', { layout: 'tender', crane: true }, 6.4);
  if (t === 'minelayer') return G('CM', 'auxiliary', { layout: 'tender', houseF0: 0.24, houseF1: 0.8, fb: 5.2 }, 4.6);
  if (t === 'gunboat') return G('PG', 'auxiliary', { layout: 'tender', fb: 3.6, funnelH: 8 }, 3.7);
  if (t === 'Coast Guard cutter') return G('WPG', 'destroyer', { funnels: 1, guns: 4 }, 3.8);
  const code = { 'repair ship': 'AR', 'repair ship (converting)': 'AR', 'destroyer tender': 'AD', 'general stores issue ship': 'AKS', 'submarine tender': 'AS', 'ammunition ship': 'AE', 'cargo ship': 'AK', 'survey ship': 'AGS' }[t] || 'AG';
  return G(code, 'auxiliary', { layout: 'tender' }, s.lengthM > 130 ? 6.6 : 5.2);
}
const JP_CV = { // flight-deck heights and layouts (general knowledge of the classes; island side from the research)
  akagi: { height: 19.4, islandF: 0.47, funnelsAt: [0.44], draught: 8.7 }, kaga: { height: 20.2, islandF: 0.36, funnelsAt: [0.45], funnelLen: 0.07, draught: 9.5 },
  soryu: { height: 12.8, islandF: 0.3, funnelsAt: [0.42, 0.47], draught: 7.6 }, hiryu: { height: 12.9, islandF: 0.46, funnelsAt: [0.41, 0.46], draught: 7.8 },
  shokaku: { height: 14.2, islandF: 0.33, funnelsAt: [0.42, 0.48], draught: 8.9 }, zuikaku: { height: 14.2, islandF: 0.33, funnelsAt: [0.42, 0.48], draught: 8.9 },
};
function jpType(s) {
  const G = (type, template, options, draught, key) => ({ type, template, options: { template, ...options }, draught, classId: `gen_ijn_${key}` });
  if (s.type === 'aircraft_carrier') { const c = JP_CV[s.id]; return G('CV', 'carrier', { islandSide: s.islandSide, islandF: c.islandF, funnelsAt: c.funnelsAt, funnelLen: c.funnelLen, flightDeck: { length: s.flightDeckM?.length ?? s.flightDeckM?.lengthM ?? s.lengthM * 0.95, width: s.flightDeckM?.width ?? s.flightDeckM?.widthM ?? s.beamM * 0.95, height: c.height } }, c.draught, s.id === 'zuikaku' ? 'cv_shokaku' : `cv_${s.id}`); }
  if (s.type === 'battleship') return G('BB', 'kongo', {}, 9.7, 'bb_kongo');
  if (s.type === 'heavy_cruiser') return G('CA', 'cruiser', { layout: 'tone' }, 6.2, 'ca_tone');
  if (s.type === 'light_cruiser') return G('CL', 'cruiser', { layout: 'nagara' }, 4.8, 'cl_nagara');
  if (s.type === 'destroyer') return G('DD', 'destroyer', {}, 3.8, 'dd_kagero');
  if (s.type === 'submarine') return G('SS', 'submarine', {}, 5.3, 'ss_i_boat');
  return G('AO', 'auxiliary', { layout: 'oiler' }, 8.8, 'ao_tanker');
}

// ---------------------------------------------------------------------------------------------------------
// water tests
// ---------------------------------------------------------------------------------------------------------
/** hull rectangle sampled every ~7 m with a margin: { ok, frac, minDepth } */
function hullWater(x, z, hdg, L, B, margin = 2) {
  const [fx, fz] = fwd(hdg), [rx, rz] = right(hdg), hl = L / 2 + margin, hb = B / 2 + margin;
  const na = Math.max(2, Math.ceil(L / 7)), nb = Math.max(2, Math.ceil((B + 2 * margin) / 7));
  let n = 0, w = 0, minD = Infinity;
  for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
    const a = -hl + (2 * hl * i) / na, b = -hb + (2 * hb * j) / nb;
    if (Math.abs(a) > hl - L * 0.12 && Math.abs(b) > hb * 0.55) continue; // the ends are finer than the rectangle
    const px = x + fx * a + rx * b, pz = z + fz * a + rz * b; n++;
    if (H.isWater(px, pz)) { w++; const d = H.depth(px, pz); if (d < minD) minD = d; }
  }
  return { ok: w === n, frac: w / n, minDepth: minD };
}
function quad(x, z, hdg, L, B, grow = 0) {
  const [fx, fz] = fwd(hdg), [rx, rz] = right(hdg), hl = L / 2 + grow, hb = B / 2 + grow;
  return [[x + fx * hl - rx * hb, z + fz * hl - rz * hb], [x + fx * hl + rx * hb, z + fz * hl + rz * hb], [x - fx * hl + rx * hb, z - fz * hl + rz * hb], [x - fx * hl - rx * hb, z - fz * hl - rz * hb]];
}
function clearWater(x, z, c) { if (!H.isWater(x, z)) return false; for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; if (!H.isWater(x + Math.cos(a) * c, z + Math.sin(a) * c)) return false; } return true; }
function nearestClear(x, z, c, maxR = 400) {
  if (clearWater(x, z, c)) return [x, z];
  for (let r = 6; r <= maxR; r += 6) for (let i = 0, n = Math.max(8, Math.round(r / 3)); i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (clearWater(px, pz, c)) return [px, pz]; }
  return null;
}

// ---------------------------------------------------------------------------------------------------------
// US ships: records
// ---------------------------------------------------------------------------------------------------------
const recs = [], byId = new Map();
for (const s of US.ships) {
  const tp = usType(s), p = toWorld(s.lat, s.lon);
  const rec = {
    id: s.id, name: s.name, hull: s.hull || null, side: 'us', type: tp.type, typeName: s.type, classId: tp.classId, className: s.class || null,
    options: { ...tp.options, commissioned: s.commissioned !== false }, length: s.lengthM, beam: s.beamM, draught: tp.draught,
    berth: s.berth, x: p.x, z: p.z, headingDeg: s.headingDeg,
    mooring: { kind: 'buoy', with: [], order: null, side: null, note: s.mooring || null },
    research: { lat: s.lat, lon: s.lon, x: r1(p.x), z: r1(p.z), headingDeg: s.headingDeg },
    _s: s,
  };
  recs.push(rec); byId.set(rec.id, rec);
}
// mooring kinds
for (const rec of recs) {
  const s = rec._s, b = (s.berth || '').toLowerCase(), m = rec.mooring;
  if (s.nest && s.nest.order && s.nest.order.length > 1) { m.order = s.nest.order.filter((id) => byId.has(id)); m.with = m.order.filter((id) => id !== rec.id); m.side = s.nest.side || null; }
  if (/drydock no\. 1/.test(b)) { m.kind = 'drydock'; m.dock = 'drydock1'; }
  else if (s.onDeckOf) m.kind = 'cargo';
  else if (s.ashore || /on the pier/.test(b) || /marine railway/.test(b)) m.kind = 'ashore';
  else if (rec.id !== 'yfd_2' && /yfd-2/.test(b)) m.kind = 'floating_dock';
  else if (s.underway || /under way|at sea|offshore|off the entrance|arriving|on her rounds/.test(b)) m.kind = 'underway';
  else if (m.order && m.order[0] !== rec.id) m.kind = 'nest';
  else if (/^f-\d|quay|dock|pier|wharf|slip|b-\d|base|merry|point|railway|yard|honolulu/.test(b)) m.kind = /pier|slip|b-\d|base|honolulu/.test(b) ? 'pier' : 'quay';
  else if (/anchor|channel off|near x/.test(b)) m.kind = 'anchor';
}

// ---------------------------------------------------------------------------------------------------------
// position correction
// ---------------------------------------------------------------------------------------------------------
// 1. rebuild nests side by side
const groups = []; const grouped = new Set();
for (const rec of recs) {
  if (grouped.has(rec.id) || ['cargo', 'ashore', 'floating_dock'].includes(rec.mooring.kind)) continue;
  const order = rec.mooring.order && rec.mooring.order.length > 1 ? rec.mooring.order.map((id) => byId.get(id)) : [rec];
  if (order.some((r) => grouped.has(r.id))) { grouped.add(rec.id); groups.push([rec]); continue; }
  for (const r of order) grouped.add(r.id);
  for (let i = 1; i < order.length; i++) {
    const a = order[i - 1], b = order[i], [rx, rz] = right(a.headingDeg), [fx, fz] = fwd(a.headingDeg);
    const lat0 = (b.research.x - a.research.x) * rx + (b.research.z - a.research.z) * rz, along = (b.research.x - a.research.x) * fx + (b.research.z - a.research.z) * fz;
    const sideSign = Math.abs(lat0) < 0.5 ? 1 : Math.sign(lat0), gap = a.length > 150 && b.length > 150 ? 2.6 : 1.6, lat = sideSign * ((a.beam + b.beam) / 2 + gap);
    const al = Math.max(-0.4 * a.length, Math.min(0.4 * a.length, along));
    const nx = a.x + rx * lat + fx * al, nz = a.z + rz * lat + fz * al, moved = Math.hypot(nx - b.x, nz - b.z);
    b.x = nx; b.z = nz;
    // abreast direction relative to the inboard ship: the side of `a` the next ship lies on
    b.mooring.abreast = sideSign > 0 ? 'starboard of ' + a.id : 'port of ' + a.id;
    if (moved > 1.5) corrections.push({ id: b.id, kind: 'nest', dist: r1(moved), reason: `rebuilt abreast of ${a.id}: centre-line spacing = half beams + ${gap} m fender gap (research spacing differed by ${r1(moved)} m)` });
  }
  groups.push(order);
}
// Drydock No. 1 holds three ships that must move together
{ const dd = groups.filter((g) => g.some((r) => r.mooring.dock === 'drydock1')); if (dd.length > 1) { const merged = dd.flat(); for (const g of dd) groups.splice(groups.indexOf(g), 1); groups.push(merged); } }

// 2. smallest translation that floats each group clear of the others
const conf = { high: 0, medium: 1, low: 2 }, placed = [];
groups.sort((a, b) => (conf[a[0]._s.confidence] ?? 2) - (conf[b[0]._s.confidence] ?? 2) || b[0].length - a[0].length);
// channels other ships will use: research track points (away from their own berths) that a moored hull should not block
const corridorPts = [];
for (const rec of recs) { const mv = rec._s.movement || []; let prev = null;
  for (const m of mv) { const p = toWorld(m.lat, m.lon); if (prev) { const d = Math.hypot(p.x - prev.x, p.z - prev.z), n = Math.max(1, Math.ceil(d / 12)); for (let i = 1; i <= n; i++) { const x = prev.x + (p.x - prev.x) * i / n, z = prev.z + (p.z - prev.z) * i / n; if (Math.hypot(x - rec.research.x, z - rec.research.z) > 0.6 * rec.length) corridorPts.push({ id: rec.id, x, z, hw: rec.beam / 2 + 4 }); } } prev = p; } }
function blocksCorridor(g, r, x, z) { const [fx, fz] = fwd(r.headingDeg), [rx, rz] = right(r.headingDeg); for (const c of corridorPts) { if (g.some((q) => q.id === c.id)) continue; const dx = c.x - x, dz = c.z - z; if (Math.abs(dx) + Math.abs(dz) > r.length) continue; if (Math.abs(dx * fx + dz * fz) < r.length / 2 + c.hw && Math.abs(dx * rx + dz * rz) < r.beam / 2 + c.hw) return true; } return false; }
function groupCost(g, dx, dz) {
  let shallow = 0, block = 0;
  for (const r of g) {
    const w = hullWater(r.x + dx, r.z + dz, r.headingDeg, r.length, r.beam, 2);
    if (!w.ok) return Infinity;
    const q = quad(r.x + dx, r.z + dz, r.headingDeg, r.length, r.beam, 0.8);
    for (const o of placed) if (quadsOverlap(q, o.q)) return Infinity;
    shallow = Math.max(shallow, Math.min(r.draught, 3) - w.minDepth);
    if (Math.hypot(dx, dz) > 15 && !r._s.movement?.length && blocksCorridor(g, r, r.x + dx, r.z + dz)) block = 120; // a nudge off a quay wall does not change who blocks whom
  }
  const [fx, fz] = fwd(g[0].headingDeg);
  return Math.hypot(dx, dz) + 0.25 * Math.abs(dx * fx + dz * fz) + Math.max(0, shallow) * 4 + block;
}
for (const g of groups) {
  let best = [0, 0], bc = groupCost(g, 0, 0);
  const atSea = g.every((r) => r.mooring.kind === 'underway');
  if (bc > 0.01 && (!atSea || bc === Infinity)) for (let r = 3; r <= 240 && r < bc + 3; r += 3) for (let i = 0, n = Math.max(12, Math.round(r * 1.2)); i < n; i++) {
    const a = (i / n) * Math.PI * 2, dx = Math.cos(a) * r, dz = Math.sin(a) * r, c = groupCost(g, dx, dz);
    if (c < bc) { bc = c; best = [dx, dz]; }
  }
  const d = Math.hypot(best[0], best[1]);
  for (const r of g) {
    if (d > 0.1) {
      const w0 = hullWater(r.x, r.z, r.headingDeg, r.length, r.beam, 2);
      corrections.push({ id: r.id, kind: 'berth', dx: r1(best[0]), dz: r1(best[1]), dist: r1(d), reason: !w0.ok ? `research position has ${Math.round(w0.frac * 100)} % of the hull over water in the present-day terrain mask (modern piers / shoreline); moved ${r1(d)} m to the nearest clear water${g.length > 1 ? ' with its nest' : ''}` : (g.length > 1 ? `moved ${r1(d)} m with its nest (${g.map((x) => x.id).join(', ')})` : `moved ${r1(d)} m: shallow water or another hull at the research position`) });
    }
    r.shift = best; r.x += best[0]; r.z += best[1];
    placed.push({ id: r.id, q: quad(r.x, r.z, r.headingDeg, r.length, r.beam, 0.8) });
    if (bc === Infinity) corrections.push({ id: r.id, kind: 'unresolved', reason: 'no clear water found within 240 m of the research position' });
  }
}

// 3. docks, deck cargo, boats ashore
const penn = byId.get('pennsylvania'), cas = byId.get('cassin'), dow = byId.get('downes');
const dockAxis = US.meta.geometry.drydock1AxisDeg;
const docks = [];
{ // Dry Dock No. 1: the researched head and caisson (the same points the installations system builds the dock from)
  const bh = US.berths.find((b) => b.id === 'drydock_1_head'), bc = US.berths.find((b) => b.id === 'drydock_1_caisson');
  const head = toWorld(bh.lat, bh.lon), cais = toWorld(bc.lat, bc.lon), len = r1(Math.hypot(cais.x - head.x, cais.z - head.z)), [fx, fz] = fwd(dockAxis), [rx, rz] = right(dockAxis);
  docks.push({ id: 'drydock1', name: 'Dry Dock No. 1', x: r1((head.x + cais.x) / 2), z: r1((head.z + cais.z) / 2), axisDeg: dockAxis, length: len, width: 42, floorY: -10.4, blocksM: 1.4,
    water: [['00:00:00', -10.4], ['09:20:00', -10.4], ['09:45:00', -4.6], ['12:00:00', -4.6]],
    basis: 'interpolated', note: 'Position: us_ships.json drydock_1_head / drydock_1_caisson (axis 029.3). Dock dry with the three ships on keel blocks until it was flooded (about 09:20) to fight the fires; level and rate are estimates: at -4.6 m the destroyers (draught 3.6 m) are afloat and Pennsylvania (9.2 m) stays on the blocks.' });
  for (const r of [penn, cas, dow]) { const u = (r.x - head.x) * fx + (r.z - head.z) * fz, v = (r.x - head.x) * rx + (r.z - head.z) * rz;
    if (u - r.length / 2 < 2 || u + r.length / 2 > len - 2 || Math.abs(v) + r.beam / 2 > 20.5) corrections.push({ id: r.id, kind: 'unresolved', reason: `outside the Dry Dock No. 1 rectangle (along ${r1(u)} m, across ${r1(v)} m)` }); }
}
for (const rec of recs) {
  const m = rec.mooring, s = rec._s;
  if (m.kind === 'cargo') { // PT boats on Ramapo's deck: keep their researched places relative to the oiler
    const host = byId.get(s.onDeckOf) || byId.get('ramapo'), [fx, fz] = fwd(host.headingDeg), [rx, rz] = right(host.headingDeg);
    const dx = rec.research.x - host.research.x, dz = rec.research.z - host.research.z;
    rec.attach = { to: host.id, local: [r1(Math.max(-host.beam * 0.22, Math.min(host.beam * 0.22, dx * rx + dz * rz))), 4.2 + 0.5 + rec.draught, r1(-(dx * fx + dz * fz))], headingOffset: 0 };
    rec.x = host.x; rec.z = host.z; m.with = [host.id];
  } else if (m.kind === 'ashore' && /marine railway/.test((s.berth || '').toLowerCase())) { // hauled out: level on the cradle, keel clear of the yard level
    // on the cradle the installations system draws (data/installations.json, baked before this tool runs)
    const insFile = path.join(ROOT, 'data/installations.json'), cradle = fs.existsSync(insFile) ? JSON.parse(fs.readFileSync(insFile, 'utf8')).objects.find((o) => o.id === 'marine_railway_cradle') : null;
    if (cradle) { const d = Math.hypot(cradle.x - rec.x, cradle.z - rec.z); rec.x = cradle.x; rec.z = cradle.z; rec.headingDeg = cradle.h; if (d > 2) corrections.push({ id: rec.id, kind: 'ashore', dist: r1(d), reason: 'hauled out: placed on the cradle of the marine railway, on the centre line between the two narrow piers of the 1953 sheet' }); }
    rec.y = r2((cradle && cradle.keelY != null ? cradle.keelY : 3.3) + rec.draught); m.dock = 'marine_railway'; m.note = (m.note ? m.note + ' ' : '') + '(drawn on the cradle of the marine railway at the research position; keel height interpolated)';
  } else if (m.kind === 'ashore') { // on the pier in cradles: the nearest dry ground beside Ramapo
    const host = byId.get('ramapo'), dx = rec.research.x + host.shift[0], dz = rec.research.z + host.shift[1];
    let best = null;
    for (let r = 0; r <= 120 && !best; r += 4) for (let i = 0; i < 24 && !best; i++) { const a = (i / 24) * Math.PI * 2, px = dx + Math.cos(a) * r, pz = dz + Math.sin(a) * r; if (!H.isWater(px, pz) && !hullWater(px, pz, rec.headingDeg, rec.length, rec.beam, 1).frac) best = [px, pz]; }
    if (best) { const d = Math.hypot(best[0] - rec.research.x, best[1] - rec.research.z); rec.x = best[0]; rec.z = best[1]; rec.y = r2(H.at(best[0], best[1]) + rec.draught + 0.5); if (d > 2) corrections.push({ id: rec.id, kind: 'ashore', dist: r1(d), reason: 'boat in a cradle on the pier: moved to the nearest dry ground of the present-day terrain beside Ramapo' }); }
  } else if (m.kind === 'floating_dock') { // Shaw and the tug Sotoyomo on the blocks of YFD-2
    const host = byId.get('yfd_2'), [fx, fz] = fwd(host.headingDeg), [rx, rz] = right(host.headingDeg), dx = rec.research.x - host.research.x, dz = rec.research.z - host.research.z;
    rec.attach = { to: host.id, local: [r1(Math.max(-6, Math.min(6, dx * rx + dz * rz))), r2(0.9 + 1.2 + rec.draught), r1(-(dx * fx + dz * fz))], headingOffset: r1(angDiff(host.headingDeg, rec.headingDeg)) };
    rec.x = host.x; rec.z = host.z; m.with = [host.id]; m.dock = 'yfd_2';
  }
}

// ---------------------------------------------------------------------------------------------------------
// tracks
// ---------------------------------------------------------------------------------------------------------
const staticQuads = () => recs.filter((r) => !r.attach && r.mooring.kind !== 'ashore').map((r) => ({ id: r.id, q: quad(r.x, r.z, r.headingDeg, r.length, r.beam, -0.4) }));
let SQ = staticQuads();
function buildTrack(rec) {
  const s = rec._s; if (!s.movement || !s.movement.length) return null;
  const sh = rec.shift || [0, 0], c = Math.min(rec.beam / 2 + 6, 22);
  let K = s.movement.map((m) => { const p = toWorld(m.lat, m.lon); return { t: T(m.t), x: p.x, z: p.z, headingDeg: m.headingDeg, speedKn: m.speedKn, astern: m.astern || undefined, note: m.note || undefined, basis: m.basis || undefined }; });
  K.sort((a, b) => a.t - b.t);
  const moored = rec.mooring.kind !== 'underway';
  for (const k of K) { // knots at the berth take the corrected berth pose; nearby knots follow the shift
    const d = Math.hypot(k.x - rec.research.x, k.z - rec.research.z);
    if (moored && d < 20) { k.x = rec.x; k.z = rec.z; k.headingDeg = rec.headingDeg; k.atBerth = true; }
    else if (moored) { const w = Math.max(0, 1 - d / 350); k.x += sh[0] * w; k.z += sh[1] * w; }
  }
  if (moored && !K[0].atBerth && Math.hypot(K[0].x - rec.x, K[0].z - rec.z) > 300) rec.startsAway = true; // at sea when her track begins (returns to the berth later)
  if (moored && !K[0].atBerth && !rec.startsAway) K.unshift({ t: K[0].t - 120, x: rec.x, z: rec.z, headingDeg: rec.headingDeg, speedKn: 0, atBerth: true, basis: 'interpolated', note: 'at the berth' });
  if (!moored) { rec.x = K[0].x; rec.z = K[0].z; rec.headingDeg = K[0].headingDeg; }
  // leaving a berth: slide clear along the ship's own heading before turning
  const iLast = K.reduce((a, k, i) => (k.atBerth ? i : a), -1);
  if (iLast >= 0 && iLast < K.length - 1) {
    const a = K[iLast], b = K[iLast + 1], [fx, fz] = fwd(rec.headingDeg), dist = Math.hypot(b.x - a.x, b.z - a.z);
    const turn = Math.abs(angDiff(rec.headingDeg, b.headingDeg)), al = (b.x - a.x) * fx + (b.z - a.z) * fz;
    a.speedKn = 0;
    if (dist > 1.5 * rec.length) {
      const others = SQ.filter((o) => o.id !== rec.id);
      const free = (sgn) => { const d = rec.length * 1.25 * sgn, mx = rec.x + fx * d / 2, mz = rec.z + fz * d / 2, q = quad(mx, mz, rec.headingDeg, rec.length * 2.25, rec.beam, -0.6); if (others.some((o) => quadsOverlap(q, o.q))) return false; return hullWater(rec.x + fx * d, rec.z + fz * d, rec.headingDeg, rec.length, rec.beam, 1).ok; };
      const pref = al >= 0 ? 1 : -1, sgn = free(pref) ? pref : free(-pref) ? -pref : 0;
      // a ship cannot be at speed the moment she lets go: cast off early enough to gather way over the first leg
      const nx = K[iLast + 2], vb = Math.max(1, (b.speedKn || 0) * 0.514444, nx ? Math.hypot(nx.x - b.x, nx.z - b.z) / Math.max(1, nx.t - b.t) : 0), need = Math.min(480, Math.max(2.0 * dist / vb, 1.25 * rec.length / 2.2 + 30));
      if (b.t - a.t < need) { const tNew = Math.max(iLast > 0 ? K[iLast - 1].t + 30 : -Infinity, b.t - need); if (tNew < a.t - 5) { corrections.push({ id: rec.id, kind: 'track', t: clock(a.t), reason: `casts off ${Math.round(a.t - tNew)} s before the researched time so that the first leg (${Math.round(dist)} m) can be covered from rest` }); a.t = Math.round(tNew); } }
      if (sgn) { const tau = Math.min(b.t - a.t - 15, Math.max(40, Math.min(0.6, Math.max(0.25, Math.sqrt(1.25 * rec.length / dist))) * (b.t - a.t))); K.splice(iLast + 1, 0, { t: a.t + tau, x: rec.x + fx * rec.length * 1.25 * sgn, z: rec.z + fz * rec.length * 1.25 * sgn, headingDeg: rec.headingDeg, speedKn: 3, straight: true, astern: sgn < 0 || undefined, basis: 'interpolated', note: sgn < 0 ? 'backs clear of the berth' : 'goes ahead clear of the berth' }); }
      else corrections.push({ id: rec.id, kind: 'track', reason: 'no straight slide clear of the berth found (ahead or astern); the hull turns close to its neighbours when leaving' });
    }
  }
  // knots must lie in clear water
  for (const k of K) { if (k.atBerth) continue; const p = nearestClear(k.x, k.z, c); if (p && (p[0] !== k.x || p[1] !== k.z)) { corrections.push({ id: rec.id, kind: 'track', t: clock(k.t), dist: r1(Math.hypot(p[0] - k.x, p[1] - k.z)), reason: 'track knot on land or too close to the shore in the terrain mask; moved to the nearest clear water' }); k.x = p[0]; k.z = p[1]; } }
  for (const p of EXTRA_KNOTS[rec.id] || []) { const q = toWorld(p[1], p[2]); K.push({ t: T(p[0]), x: q.x, z: q.z, headingDeg: p[3], speedKn: p[4], basis: 'interpolated', note: p[5] }); }
  K.sort((a, b) => a.t - b.t);
  // the last knot of a ship that leaves: let her lose way there (later movements are not reconstructed)
  const last = K[K.length - 1]; if (last.speedKn > 0) { last.speedKn = 0; last.note = (last.note ? last.note + ' ' : '') + '(end of the reconstructed track)'; }
  // a hull cannot spin faster than its rudder allows: spread large heading changes over the following knots
  const rate = rec.length > 150 ? 1.1 : 2.2;
  for (let i = 1; i < K.length; i++) { const a = K[i - 1], b = K[i]; if (b.atBerth || b.straight) continue; const d = angDiff(a.headingDeg, b.headingDeg), lim = rate * (b.t - a.t); if (Math.abs(d) > lim) b.headingDeg = a.headingDeg + Math.sign(d) * lim; }
  return K;
}
const EXTRA_KNOTS = { // schematic knots where two dead-reckoned research tracks would otherwise cross
  solace: [['09:22', 21.37367, -157.94496, 10, 3, 'passes west of Vestal, anchored off McGrew Point (schematic)']],
  ward: [['06:12', 21.2635, -157.9845, 185, 5, 'stands clear to the west of Antares and her tow (schematic)'], ...[['08:30', 21.262, -157.975, 250, 8], ['09:15', 21.272, -157.962, 60, 8], ['10:00', 21.262, -157.975, 250, 8], ['10:45', 21.272, -157.962, 60, 8], ['11:30', 21.262, -157.975, 250, 0]].map((k) => [...k, 'anti-submarine patrol off the entrance (schematic)'])],
};
const ASSIST = { hoga: [{ t0: '09:05', t1: '09:38', host: 'oglala', side: 1, along: 0.2, push: true, note: 'pushing on Oglala\'s outboard side as she is moved astern of Helena' }, { t0: '09:50', t1: '10:45', host: 'nevada', side: -1, along: -0.32, push: true, note: 'on Nevada\'s port bow, monitors playing on the forecastle fire' }] };
/** hull sample points on land at a pose */
function onLand(x, z, hdg, L, B) { const [fx, fz] = fwd(hdg), [rx, rz] = right(hdg); let n = 0; for (const [a, b] of HULL_SAMPLES) if (!H.isWater(x + fx * a * L + rx * b * B, z + fz * a * L + rz * b * B)) n++; return n; }
function nearestHullWater(x, z, hdg, L, B, maxR = 400) { if (!onLand(x, z, hdg, L, B)) return [x, z]; for (let r = 5; r <= maxR; r += 5) for (let i = 0, n = Math.max(8, Math.round(r / 3)); i < n; i++) { const a = (i / n) * Math.PI * 2, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (!onLand(px, pz, hdg, L, B)) return [px, pz]; } return null; }
const CAPSIZE = { oklahoma: { showM: 5.5, shiftM: 8 }, utah: { showM: 4, shiftM: 6 }, oglala: { showM: 3.4, shiftM: 3 } };
const finalTracks = new Map(); // id -> { tr: KnotTrack, rec }
function poseOf(o, t, out) { const f = finalTracks.get(o.id) || o._raw; if (f) { f.tr.at(t, out); return out; } out.x = o.x; out.z = o.z; out.heading = o.headingDeg; return out; }
/** a mover whose track is not settled yet counts as an obstacle only while she lies still (before her first / after her last knot) */
const present = (o, t) => !o._raw || finalTracks.has(o.id) || t < o._raw.tr.t0 || t > o._raw.tr.t1;
const grow = (r) => 0.2 + (CAPSIZE[r.id] ? CAPSIZE[r.id].shiftM + 1 : 0);
/** validate a track against the water mask and the other hulls; fix by moving / inserting knots. */
function settleTrack(rec, K) {
  const L = rec.length, B = rec.beam, midget = !!rec.options.midget, o = {}, ob = {};
  const obstacles = recs.filter((r) => r !== rec && r.side === 'us' && !r.attach && r.mooring.kind !== 'ashore');
  let unresolved = null, nSnap = 0; const sideMem = new Map();
  for (const A of ASSIST[rec.id] || []) { // a tug working a ship: knots laid alongside the (already settled) host every minute
    const host = byId.get(A.host), ta = T(A.t0), tb = T(A.t1), hp = {};
    for (let i = K.length - 1; i >= 0; i--) if (K[i].t >= ta - 1 && K[i].t <= tb + 1) K.splice(i, 1);
    for (let t = ta; t <= tb; t += 60) { poseOf(host, t, hp); const [fx, fz] = fwd(hp.heading), [rx, rz] = right(hp.heading), lat = A.side * (host.beam / 2 + (A.push ? L : B) / 2 + 2.5), al = -A.along * host.length;
      K.push({ t, x: hp.x + rx * lat + fx * al, z: hp.z + rz * lat + fz * al, headingDeg: hp.heading + (A.push ? (A.side < 0 ? 90 : -90) : 0), speedKn: t === tb ? 0 : 0.3, basis: 'interpolated', note: t === ta ? A.note : undefined }); }
    K.sort((a, b) => a.t - b.t);
  }
  const candsFor = (px, pz, hdg, t, r, bx, bz, bh) => {
    const [fx, fz] = fwd(bh), [rx, rz] = right(bh), dx = px - bx, dz = pz - bz, al = dx * fx + dz * fz, la = dx * rx + dz * rz;
    const dl = Math.abs(angDiff(bh, hdg)) * DEG, eLat = Math.abs(Math.cos(dl)) * B / 2 + Math.abs(Math.sin(dl)) * L / 2, eAl = Math.abs(Math.cos(dl)) * L / 2 + Math.abs(Math.sin(dl)) * B / 2;
    let c = [];
    for (const sg of [1, -1]) { const la2 = sg * (r.beam / 2 + eLat + 4 + grow(r)), al2 = sg * (r.length / 2 + eAl + 4 + grow(r)); c.push([bx + fx * al + rx * la2, bz + fz * al + rz * la2], [bx + fx * al2 + rx * la, bz + fz * al2 + rz * la]); }
    c = c.map((p, i) => [p[0], p[1], i]).filter((p) => !onLand(p[0], p[1], hdg, L, B) && !obstacles.some((q) => { if (q === r || !present(q, t)) return false; poseOf(q, t, ob); return Math.hypot(ob.x - p[0], ob.z - p[1]) < (L + q.length) / 2 + 2 && quadsOverlap(quad(p[0], p[1], hdg, L, B, 0.2), quad(ob.x, ob.z, ob.heading, q.length, q.beam, grow(q))); }));
    // stay on the side chosen the first time this hull was avoided (no zig-zag through it)
    const mem = sideMem.get(r.id); c.sort((p, q) => (p[2] === mem ? -1e6 : 0) - (q[2] === mem ? -1e6 : 0) + Math.hypot(p[0] - px, p[1] - pz) - Math.hypot(q[0] - px, q[1] - pz));
    if (c.length && mem == null) sideMem.set(r.id, c[0][2]);
    return c;
  };
  const hitAt = (x, z, hdg, t) => { const qa = quad(x, z, hdg, L, B, 0.2); for (const r of obstacles) { if (!present(r, t)) continue; poseOf(r, t, ob); if (Math.hypot(ob.x - x, ob.z - z) > (L + r.length) / 2 + 2) continue; if (quadsOverlap(qa, quad(ob.x, ob.z, ob.heading, r.length, r.beam, grow(r)))) return { r, bx: ob.x, bz: ob.z, bh: ob.heading }; } return null; };
  // knots first: every knot's whole hull in water; where the ship stops she lies alongside, not inside, another hull
  K.forEach((k, i) => {
    if (k.atBerth || k.straight) return;
    const p = nearestHullWater(k.x, k.z, k.headingDeg, L, B); if (p && (p[0] !== k.x || p[1] !== k.z)) { k.x = p[0]; k.z = p[1]; nSnap++; }
    if (!midget && (k.speedKn === 0 || i === K.length - 1)) for (let n = 0; n < 4; n++) { const h = hitAt(k.x, k.z, k.headingDeg, k.t); if (!h) break; const c = candsFor(k.x, k.z, k.headingDeg, k.t, h.r, h.bx, h.bz, h.bh); if (!c.length) break; k.x = c[0][0]; k.z = c[0][1]; k.note = (k.note ? k.note + ' ' : '') + `(placed alongside ${h.r.id})`; nSnap++; }
  });
  if (nSnap) corrections.push({ id: rec.id, kind: 'track', n: nSnap, reason: `${nSnap} knot(s) moved: hull over land in the terrain mask at the researched point, or stopped inside another hull (now alongside)` });
  for (let pass = 0; pass < 160; pass++) {
    const tr = new KnotTrack(K); let bad = null;
    for (let t = tr.t0; t <= tr.t1 + 5 && !bad; t += 5) {
      tr.at(t, o);
      if (onLand(o.x, o.z, o.heading, L, B)) { bad = { t, kind: 'land' }; break; }
      if (midget) continue;
      const qa = quad(o.x, o.z, o.heading, L, B, 0.2);
      for (const r of obstacles) { if (!present(r, t)) continue; poseOf(r, t, ob); if (Math.hypot(ob.x - o.x, ob.z - o.z) > (L + r.length) / 2 + 2) continue; if (quadsOverlap(qa, quad(ob.x, ob.z, ob.heading, r.length, r.beam, grow(r)))) { bad = { t, kind: 'hull', r, bx: ob.x, bz: ob.z, bh: ob.heading }; break; } }
    }
    if (!bad) { unresolved = null; break; }
    if (bad.kind === 'hull') { // aim at the middle of the overlap interval
      let tB = bad.t; for (let t = bad.t + 5; t <= Math.min(tr.t1, bad.t + 900); t += 5) { tr.at(t, o); poseOf(bad.r, t, ob); if (!quadsOverlap(quad(o.x, o.z, o.heading, L, B, 0.2), quad(ob.x, ob.z, ob.heading, bad.r.length, bad.r.beam, grow(bad.r)))) break; tB = t; }
      bad.t = Math.round((bad.t + tB) / 2); poseOf(bad.r, bad.t, ob); bad.bx = ob.x; bad.bz = ob.z; bad.bh = ob.heading; }
    tr.at(bad.t, o);
    // candidate positions
    let cands = [];
    if (bad.kind === 'land') { const p = nearestHullWater(o.x, o.z, o.heading, L, B); if (p) cands.push(p); }
    else cands = candsFor(o.x, o.z, o.heading, bad.t, bad.r, bad.bx, bad.bz, bad.bh);
    unresolved = bad;
    if (!cands.length) break;
    const p = cands[0];
    let i = K.findIndex((k) => Math.abs(k.t - bad.t) <= 12 && !k.atBerth && !k.straight);
    if (i >= 0) { K[i].x = p[0]; K[i].z = p[1]; }
    else { i = K.findIndex((k) => k.t > bad.t); if (i < 0) i = K.length; const prev = K[i - 1]; const tt = prev && bad.t - prev.t < 12 ? prev.t + 12 : bad.t; if (K[i] && K[i].t - tt < 6) { K[i].x = p[0]; K[i].z = p[1]; } else K.splice(i, 0, { t: Math.round(tt), x: p[0], z: p[1], headingDeg: o.heading, speedKn: r1(Math.max(0.5, Math.hypot(o.vx, o.vz) / 0.514444)), basis: 'interpolated', note: bad.kind === 'land' ? 'way-point added to keep the track in the channel' : `way-point added to pass clear of ${bad.r.id}` }); }
    corrections.push({ id: rec.id, kind: 'track', t: clock(bad.t), reason: bad.kind === 'land' ? 'reconstructed path crossed land in the terrain mask; knot moved / way-point added' : `reconstructed path ran through the hull of ${bad.r.id}; knot moved / way-point added to pass or lie alongside` });
  }
  if (unresolved) corrections.push({ id: rec.id, kind: 'unresolved', t: clock(unresolved.t), reason: unresolved.kind === 'land' ? 'track still touches land in the terrain mask' : `track still overlaps the hull of ${unresolved.r.id}` });
  finalTracks.set(rec.id, { tr: new KnotTrack(K), rec });
  return K.map((k) => ({ t: clock(k.t), x: r1(k.x), z: r1(k.z), headingDeg: r1(((k.headingDeg % 360) + 360) % 360), speedKn: k.speedKn, ...(k.astern ? { astern: true } : {}), ...(k.straight ? { straight: true } : {}), ...(k.depth != null ? { depth: k.depth } : {}), ...(k.note ? { note: k.note } : {}), ...(k.basis ? { basis: k.basis } : {}) }));
}

// ---------------------------------------------------------------------------------------------------------
// state, hits, fires, AA
// ---------------------------------------------------------------------------------------------------------
const EXTRA_STATE = { // values the research leaves open (basis: interpolated)
  shaw: [['09:12:00', 0, 0, 0], ['09:30:00', 0, 0, 0], ['09:32:00', -6, 5, 3]], yfd_2: [['09:15:00', 0, 0, 0], ['09:35:00', 5, 1.5, 5]], sotoyomo: [['09:15:00', 0, 0, 0], ['09:35:00', 0, 0, 3.5]],
  downes: [['09:06:00', 0, 0, 0], ['09:20:00', 0, 0, 0], ['09:41:00', 3, 0, 0.7], ['09:45:00', 3, 0, 0.8]], // flooded and wrecked: stays on the dock floor when the water would float her
};
function buildState(rec) {
  const s = rec._s; let keys = [];
  if (EXTRA_STATE[rec.id]) keys = EXTRA_STATE[rec.id].map((k) => ({ t: k[0], listDeg: k[1], trimDeg: k[2], sinkM: k[3], basis: 'interpolated' }));
  else {
    let last = 0;
    for (const k of s.state || []) { const l = k.listDegSigned ?? last; last = l; keys.push({ t: clock(T(k.t)), listDeg: l, trimDeg: 0, sinkM: k.settleM || 0, ...(k.capsized ? { capsized: true } : {}), ...(k.basis ? { basis: k.basis } : {}), ...(k.note ? { note: k.note } : {}) }); }
  }
  if (rec.id === 'nevada') for (const k of keys) { const t = T(k.t); if (t >= T('09:05')) { k.trimDeg = t >= T('09:10') ? 1.4 : 1.0; } } // "down by the head" (interpolated value)
  if (keys.length && (keys[0].listDeg || keys[0].sinkM)) { // undamaged a minute before the first recorded state
    const firstHit = Math.min(...(s.damage || []).map((d) => T(d.t)).filter((t) => t > 0 && t < T(keys[0].t) + 1), T(keys[0].t) - 60);
    keys.unshift({ t: clock(Math.min(firstHit, T(keys[0].t) - 45)), listDeg: 0, trimDeg: 0, sinkM: 0, basis: 'interpolated' });
  }
  return keys.filter((k) => k.listDeg || k.trimDeg || k.sinkM || true);
}
const sideSign = (side, i = 0) => (side === 'port' || side === 'port and stern' ? -1 : side === 'starboard' ? 1 : side === 'centreline' || side === 'bow' || side === 'stern' ? 0 : (i % 2 ? 1 : -1));
function fracOf(d) { if (d.alongFrac != null) return d.alongFrac; const l = (d.location || '').toLowerCase(); return /stern|aft|quarterdeck|fantail/.test(l) ? 0.85 : /bow|forecastle|forward|fore/.test(l) ? 0.16 : 0.5; }
function deckOf(rec) { return rec.type === 'BB' || rec.type === 'AG' ? 7.2 : rec.type === 'CA' || rec.type === 'CL' ? 6.4 : Math.max(1.5, Math.min(8, rec.length * 0.045)); }
function buildHits(rec) {
  const out = [], L = rec.length, B = rec.beam, dy = deckOf(rec);
  for (const d of rec._s.damage || []) {
    const kind = { torpedo: 'torpedo', bomb: 'bomb', near_miss: 'near_miss', crash: 'crash', explosion: 'magazine' }[d.type]; if (!kind) continue;
    if (rec.id === 'oglala' && kind === 'torpedo') continue; // the torpedo that ran under Oglala burst against Helena: one explosion, recorded on Helena
    const n = Math.max(1, Math.min(9, d.count || (d.countRange ? d.countRange[0] : 1))), f0 = fracOf(d), t0 = T(d.t);
    for (let i = 0; i < n; i++) {
      const h = h01(`${rec.id}${d.t}${d.type}${i}`), f = Math.max(0.04, Math.min(0.96, f0 + (n > 1 ? (i - (n - 1) / 2) * 0.07 : 0))), sg = sideSign(d.side, i + Math.floor(h * 2));
      // bt5: a single hit whose research time carries seconds (re-timed to the battle plan's Impact, timeNote) is taken as it stands
      const exact = n === 1 && kind !== 'magazine' && /^\d\d:\d\d:\d\d/.test(String(d.t));
      const t = exact ? t0 : t0 + (kind === 'magazine' ? 7 : i * (kind === 'torpedo' ? 28 : 16) + (n > 1 || kind === 'magazine' ? 0 : Math.floor(h * 20)));
      const local = kind === 'torpedo' ? [(sg || -1) * (B / 2 - 0.3), -3.4, (f - 0.5) * L] : kind === 'near_miss' ? [(sg || 1) * (d.offsetM != null ? d.offsetM : B / 2 + 10 + h * 14), 0, (f - 0.5) * L] : kind === 'magazine' ? [0, dy - 4, (f - 0.5) * L] : [sg * B * 0.2, dy + (kind === 'crash' ? 2 : 0.4), (f - 0.5) * L];
      const big = /800|armou?r-piercing|\bAP\b/i.test(d.detail || '');
      out.push({ t: exact ? String(d.t) : clock(t), kind, side: d.side || null, local: local.map(r1), size: kind === 'torpedo' ? 2.5 : kind === 'magazine' ? (rec.id === 'arizona' ? 40 : rec.id === 'shaw' ? 14 : 6) : kind === 'crash' ? 1.2 : big ? 2 : 1, note: `${d.location}${n > 1 ? ` (${i + 1} of ${n})` : ''}`, confidence: d.confidence || 'medium', ...(n > 1 || d.alongFrac == null ? { basis: 'interpolated' } : {}) });
    }
  }
  out.sort((a, b) => T(a.t) - T(b.t));
  return out;
}
const FIRE = { // radius m, plume m, smoke blackness for the big fires; others by type
  arizona: [28, 1800, 1], west_virginia: [20, 900, 1], california: [14, 500, 0.9], nevada: [14, 500, 0.85], shaw: [14, 700, 0.9], cassin: [12, 600, 0.95], downes: [12, 600, 0.95], tennessee: [10, 350, 0.9], pennsylvania: [6, 150, 0.6], vestal: [7, 200, 0.7], curtiss: [8, 250, 0.7], yfd_2: [8, 250, 0.8], helena: [5, 120, 0.5] };
function buildFires(rec, hits) {
  const s = rec._s, L = rec.length, dy = deckOf(rec), out = [];
  const zAt = (t) => { let z = -0.15 * L; for (const h of hits) if (T(h.t) <= t + 30 && (h.kind === 'bomb' || h.kind === 'magazine' || h.kind === 'crash')) z = h.local[2]; return z; };
  const P = FIRE[rec.id] || [rec.length > 150 ? 8 : 6, 220, 0.7];
  const mk = (t0, t1, z, radius, note) => { const d = t1 - t0, up = Math.min(360, d * 0.3); out.push({ t0: clock(t0), t1: clock(t1), local: [0, r1(dy + 1.5), r1(z)], kind: 'ship', radius, intensity: [[clock(t0), 0], [clock(t0 + up * 0.25), 0.6], [clock(t0 + up), 1], [clock(t1 - d * 0.25), 0.7], [clock(t1), 0]], smoke: P[2], plume: P[1], note }); };
  const recsF = (s.damage || []).filter((d) => d.type === 'fire');
  for (const d of recsF) {
    const t0 = T(d.t), t1 = d.until ? T(d.until) + 12 * 3600 : t0 + 3 * 3600;
    if (rec.id === 'arizona') { mk(t0 + 8, t1, -0.22 * L, 28, d.location); mk(t0 + 20, t1, 0.02 * L, 18, 'amidships, boat deck to the mainmast'); }
    else { mk(t0, t1, zAt(t0), P[0], d.location); if (rec.type === 'BB') mk(t0 + 120, t1, 0.12 * L, P[0] * 0.7, d.location); }
  }
  if (!recsF.length) { // from the state flags: burning between the first `fire: true` and the next `false`
    let on = null;
    for (const k of s.state || []) { const t = T(k.t); if (k.fire && on == null) on = t; if (!k.fire && on != null) { mk(on, Math.max(t, on + 600), zAt(on), P[0], 'fire (from the state log)'); on = null; } }
    if (on != null) mk(on, on + 3 * 3600, zAt(on), P[0], 'fire (from the state log; end time not recorded)');
  }
  // r5: fires the state log cannot place (one fire per record sits on the LAST hit before it): appended, so the ids of the fires
  // above (fire_<ship>_1 ..) do not move
  for (const f of EXTRA_FIRES[rec.id] || []) {
    const z = f.zFromHits ? (() => { const hs = hits.filter((h) => h.kind === 'bomb' && h.local[2] >= f.zFromHits[0] && h.local[2] <= f.zFromHits[1]); return hs.length ? hs.reduce((a, h) => a + h.local[2], 0) / hs.length : f.z; })() : f.z;
    mk(T(f.t0), T(f.t1), z, f.radius || P[0], f.note);
  }
  return out;
}
// r5: Nevada's forecastle fire.  The plan's three forecastle bomb hits (09:00:14, 09:01:07, 09:02:16; local z -71 .. -51) start a
// gasoline fire forward (research/wave2.json 'starts a gasoline fire forward'; us_ships.json state 09:05 'forecastle and bridge on
// fire'; Hoga's monitors on the forecastle fires); the state-log fire (fire_nevada_1, 09:05) sits on the last hit, amidships.
const EXTRA_FIRES = {
  nevada: [{ t0: '09:00:22', t1: '14:00:00', zFromHits: [-80, -40], z: -60, radius: 12, note: 'forecastle: gasoline fire forward of turret I after the three forecastle bomb hits (wave2.json; us_ships.json state 09:05)' }],
};
const AA_OVERRIDE = { utah: null, oklahoma: ['07:58', '08:03'], arizona: ['07:59', '08:06:07'], west_virginia: ['07:59', '08:35'], california: ['08:00', '10:02'], oglala: ['08:00', '09:40'], nevada: ['08:02', '09:15'], shaw: ['08:05', '09:25'], cassin: ['08:05', '09:15'], downes: ['08:05', '09:15'],
  ward: null, antares: null, keosanqua: null, navajo: null, vega: null, condor: null, crossbill: null, cockatoo: null, reedbird: null, baltimore: null, yfd_2: null, sotoyomo: null, turbine: null, yg_17: null, yng_17: null, solace: null };
function buildAA(rec) {
  if (rec.options.armed === false || rec.options.commissioned === false || rec.id in AA_OVERRIDE && AA_OVERRIDE[rec.id] === null) return [];
  const ov = AA_OVERRIDE[rec.id], first = ov ? T(ov[0]) : T('07:58') + Math.round(h01(rec.id + 'aa') * 420), cut = ov ? T(ov[1]) : null;
  let K = [[first - 20, 0], [first + 60, 0.45], [first + 240, 0.8], [T('08:25'), 0.75], [T('08:35'), 0.25], [T('08:50'), 0.2], [T('08:55'), 0.9], [T('09:05'), 1], [T('09:40'), 0.9], [T('09:50'), 0.3], [T('10:00'), 0.05], [T('10:10'), 0]].filter((k, i, a) => i === 0 || k[0] > a[i - 1][0]);
  K = K.filter((k, i) => i < 3 || k[0] > first + 240);
  if (cut != null) { const v = (t) => { for (let i = 1; i < K.length; i++) if (t <= K[i][0]) return K[i - 1][1] + (K[i][1] - K[i - 1][1]) * (t - K[i - 1][0]) / (K[i][0] - K[i - 1][0]); return 0; }; const vc = Math.max(0, v(cut)); K = K.filter((k) => k[0] < cut); K.push([cut, vc], [cut + 45, 0]); }
  return K.map((k) => [clock(k[0]), r2(k[1])]);
}

for (const rec of recs) { const K = buildTrack(rec); if (K) { rec._K = K; rec._raw = { tr: new KnotTrack(K) }; } }
for (const rec of recs.filter((r) => r._K).sort((a, b) => b.length - a.length)) rec.track = settleTrack(rec, rec._K);
for (const rec of recs) {
  const s = rec._s;
  rec.state = buildState(rec);
  if (CAPSIZE[rec.id]) rec.capsize = { ...CAPSIZE[rec.id], basis: 'interpolated' };
  const g = (s.damage || []).filter((d) => ['sink', 'capsize', 'beach'].includes(d.type)).map((d) => T(d.t)); if (g.length) rec.groundedAt = clock(Math.min(...g));
  rec.variants = { arizona: [{ t: '08:06:07', name: 'arizona_wreck', dur: 14, note: 'forward magazines detonate about seven seconds after the hit' }], shaw: [{ t: '09:30:07', name: 'shaw_bow_blown_off', dur: 4, note: 'forward magazines explode; bow severed forward of the bridge' }], downes: [{ t: '09:10:00', name: 'downes_burned', dur: 1800 }] }[rec.id] || [];
  rec.hits = buildHits(rec); rec.fires = buildFires(rec, rec.hits); rec.aa = buildAA(rec);
  rec.crew = null; rec.casualties = s.casualties || null; rec.fate = s.fate || null;
  rec.info = { commander: s.commander || null, mooring: s.mooring || null, paint: s.paint || null, casualtyNote: s.casualtyNote || undefined, movementNote: s.movementNote || undefined, strafed: (s.damage || []).some((d) => d.type === 'strafing') || undefined };
  rec.basis = s.basis || null; rec.confidence = s.confidence || 'low'; rec.eventConfidence = s.eventConfidence || undefined;
  if (rec.mooring.kind === 'underway' || ['ward', 'antares', 'keosanqua', 'navajo'].includes(rec.id)) rec.seaway = rec.z > 4200 ? { rollDeg: rec.length < 60 ? 4 : 2.5, pitchDeg: rec.length < 60 ? 1.8 : 1.0, heaveM: 0.3, swellFromDeg: 60 } : undefined;
}
// Antares tows a lighter
{ const a = byId.get('antares'); if (a) recs.push({ id: 'antares_lighter', name: 'steel lighter in tow of Antares', hull: null, side: 'us', type: 'YC', typeName: 'towed lighter (500-ton steel barge)', classId: 'gen_yc_lighter', className: 'lighter', options: { template: 'small', layout: 'barge', funnel: false, houseF0: 0.7, houseF1: 0.9, houseH: 2.2, armed: false, commissioned: false }, length: 41, beam: 10.4, draught: 1.8,
    berth: 'in tow of Antares', x: a.x, z: a.z, headingDeg: a.headingDeg, mooring: { kind: 'underway', with: ['antares'], order: null, side: null, note: 'towed on a hawser about 180 m astern (rigid tow in this model)' }, attach: { to: 'antares', local: [0, 0, r1(a.length / 2 + 180)], headingOffset: 0 },
    state: [], variants: [], hits: [], fires: [], aa: [], crew: null, casualties: null, fate: null, info: {}, basis: 'interpolated', confidence: 'low' }); }

// ---------------------------------------------------------------------------------------------------------
// Japanese ships
// ---------------------------------------------------------------------------------------------------------
const unwrap = (lon) => (lon > 0 ? lon - 360 : lon);
// r5: the research's class strings carry their history in brackets ('Akagi (converted Amagi-class battlecruiser, rebuilt 1935-38)'):
// the label read it as a data dump.  className keeps the class name; the bracket goes to classNote (and info.classNote).
const jpClass = (c) => { const m = /^([^()]+?)\s*\((.+)\)\s*$/.exec(String(c || '')); return m ? { name: m[1], note: m[2] } : { name: c || null, note: null }; };
const dayT = (date, hm) => T(`${date} ${hm || '00:00'}`);
const voyageTrack = KB.voyage.map((v) => { const p = toWorld(v.lat, unwrap(v.lon)); return { t: clock(dayT(v.date, v.timeHST)), lat: v.lat, lon: v.lon, x: Math.round(p.x), z: Math.round(p.z), courseDeg: v.courseDeg ?? null, speedKn: v.speedKn ?? null, event: v.event, confidence: v.confidence }; });
const dec7 = KB.dec7.map((v) => { const p = toWorld(v.lat, v.lon); return { t: clock(T(v.t)), lat: v.lat, lon: v.lon, x: Math.round(p.x), z: Math.round(p.z), courseDeg: v.courseDeg, speedKn: v.speedKn, event: v.event, confidence: v.confidence }; });
// The research holds the force at ONE point while it waits for its aircraft (09:00 -> 10:10, "10 kn"): a carrier force does not
// lie stopped at sea, and a ship with zero velocity draws no wake.  The guide therefore marks time: it steams away on the reciprocal
// of its course for half the wait (north: it stays inside the researched 180-190 nm band) and comes back, and is at the researched
// point again for the next knot (interpolated).
for (let i = dec7.length - 2; i >= 0; i--) {
  const a = dec7[i], b = dec7[i + 1], dt = T(b.t) - T(a.t);
  if (a.x !== b.x || a.z !== b.z || !(a.speedKn > 0) || dt < 1200 || a.courseDeg == null) continue;
  // back at the point KB_HOLD_S before the next knot and holding there: from then on the guide's position, velocity and course are
  // exactly what they were without the loop, so the recovery (aircraft joining the deck from 10:10) is untouched
  const KB_HOLD_S = 300, dm = dt - KB_HOLD_S;
  const d = a.speedKn * 0.514444 * dm / 2, recip = (a.courseDeg + 180) % 360, hr = recip * DEG, x = a.x + Math.sin(hr) * d, z = a.z - Math.cos(hr) * d, ll = app.geo.toLatLon(x, z);
  dec7.splice(i + 1, 0, { ...a, t: clock(T(a.t) + dm), speedKn: 0, event: 'Back at the waiting position; the force slows before turning into the wind for the recovery (interpolated).', confidence: 'low', basis: 'interpolated' });
  dec7[i] = { ...a, courseDeg: recip, courseNote: `marking time on ${String(recip).padStart(3, '0')} (interpolated); the record gives ${String(a.courseDeg).padStart(3, '0')} and one position for the whole wait` };
  dec7.splice(i + 1, 0, { t: clock(T(a.t) + dm / 2), lat: +ll.lat.toFixed(4), lon: +ll.lon.toFixed(4), x: Math.round(x), z: Math.round(z), courseDeg: a.courseDeg, speedKn: a.speedKn,
    event: 'Marking time in the recovery area: the force reverses course and steams back to its waiting position (interpolated; the record gives one position for the whole wait).', confidence: 'low', basis: 'interpolated' });
}
const kbTrack = [...voyageTrack.filter((v) => T(v.t) < 0), ...dec7];
for (let i = 0; i < kbTrack.length - 1; i++) if (kbTrack[i].courseDeg == null) { const a = kbTrack[i], b = kbTrack[i + 1]; kbTrack[i] = { ...a, courseDeg: r1((Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG + 360) % 360) }; }
const wx = KB.weatherAtLaunch, SWELL = 50;
// r5: pitch / heave raised (CV 1.5 -> 3.5 deg, 1.1 -> 2.0 m ...): kido_butai.md 5.1 has a rough sea and a heavy swell, decks pitching and
// tilting up to 15 deg; on the launch course (070, swell from 050) Akagi pitched only +-0.5 deg in ln_deck
const SEA = { CV: [10, 3.5, 2.0], BB: [6, 3.0, 1.8], CA: [8, 4.0, 2.0], CL: [10, 4.5, 2.0], DD: [12, 5.5, 2.2], SS: [9, 3, 1.2], AO: [8, 3.5, 1.8] };
const kb0600 = dec7.find((k) => k.t === '06:00:00') || dec7[0];
for (const s of KB.ships) {
  const tp = jpType(s), f = s.formation || {}, inF = f.rightM != null;
  const rec = { id: s.id, name: s.name, kanji: s.kanji, hull: null, side: 'jp', type: tp.type, typeName: s.type.replace(/_/g, ' '), classId: tp.classId, className: jpClass(s.class).name, ...(jpClass(s.class).note ? { classNote: jpClass(s.class).note } : {}), options: { ...tp.options, commissioned: true }, length: s.lengthM, beam: s.beamM, draught: tp.draught,
    berth: inF ? 'Kido Butai launch disposition' : null, x: inF ? kb0600.x - f.rightM : null, z: inF ? kb0600.z + f.aheadM : null, headingDeg: inF ? kb0600.courseDeg : null, /* pose at 06:00; the entity follows the formation track */ mooring: { kind: 'underway', with: [], order: null, side: null },
    ...(inF ? { formation: { dx: -f.rightM, dz: f.aheadM, lagS: Math.round(h01(s.id) * 14), basis: f.basis || null }, seaway: { rollDeg: SEA[tp.type][0], pitchDeg: SEA[tp.type][1], heaveM: SEA[tp.type][2], swellFromDeg: SWELL, basis: 'amplitude from the researched sea state (rolls of 11-15 degrees reported in the beam swell); period from hull length and beam' } } : { inScene: false, reason: f.basis || 'not with the striking force on 7 December' }),
    state: [], variants: [], hits: [], fires: [], aa: [], crew: null, casualties: null, fate: null,
    info: { unit: s.unit || null, commander: s.commander || null, classNote: jpClass(s.class).note || undefined, tailCode: s.tailCode || undefined, islandSide: s.islandSide || undefined, wave1: s.wave1 || undefined, wave2: s.wave2 || undefined, note: s.note || null }, basis: f.basis || null, confidence: s.confidence || 'low' };
  recs.push(rec);
}
// mother submarines and midgets
const ENT = toWorld(21.317, -157.967);
for (const m of KB.submarines.mothers) {
  const p = toWorld(m.launch.lat, m.launch.lon), t = T(m.launch.t), hdg = r1((Math.atan2(ENT.x - p.x, -(ENT.z - p.z)) / DEG + 360) % 360);
  recs.push({ id: m.id, name: m.name, hull: null, side: 'jp', type: 'SS', typeName: 'submarine (midget carrier)', classId: 'gen_ijn_ss_i_boat', className: m.class, options: { template: 'submarine', commissioned: true }, length: m.lengthM, beam: m.beamM, draught: 5.3,
    berth: 'launch point off the harbour entrance', x: r1(p.x), z: r1(p.z), headingDeg: hdg, mooring: { kind: 'underway', with: [], order: null, side: null }, active: ['00:00:00', clock(t + 600)],
    track: [{ t: clock(t - 1800), x: r1(p.x), z: r1(p.z), headingDeg: hdg, speedKn: 0, depth: 0 }, { t: clock(t + 300), x: r1(p.x), z: r1(p.z), headingDeg: hdg, speedKn: 0, depth: 0, note: 'midget released; dives' }, { t: clock(t + 600), x: r1(p.x), z: r1(p.z), headingDeg: hdg, speedKn: 0, depth: 30 }],
    seaway: { rollDeg: 3, pitchDeg: 1.2, heaveM: 0.3, swellFromDeg: 60 }, state: [], variants: [], hits: [], fires: [], aa: [], crew: null, casualties: null, fate: null, info: { commander: m.commander, midget: m.midget, note: m.note }, basis: m.launch.basis || null, confidence: m.confidence });
}
const WP = US.routes.wayPoints, wp = (n) => toWorld(WP[n].lat, WP[n].lon);
let I22 = null;     // bt3: the I-22 boat's in-harbour geometry (printed)
const GROUND = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/ground.json'), 'utf8'));   // bt3: Monaghan's depth-charge schedule (battle input)
function midgetTrack(id, m) {
  const K = [], add = (t, lat, lon, depth, note, basis) => { const p = lat != null ? toWorld(lat, lon) : null; K.push({ t: T(t), x: p ? p.x : null, z: p ? p.z : null, depth, note, basis }); };
  const L = m.launch;
  if (id === 'i20_tou') { // reconciled with Ward's track (us_ships.json): the two dossiers put them 1 km apart at 06:45
    const w = byId.get('ward')._s.movement.find((k) => k.t === '06:45'), wpz = toWorld(w.lat, w.lon), [rx, rz] = right(w.headingDeg), hdg = 20, [fx, fz] = fwd(hdg), v = 5 * 0.514444;
    const hit = { x: wpz.x + rx * 42, z: wpz.z + rz * 42 };   // bt5: was 75 m; research 'No. 3 gun at 50 yards or less' (data/ground.json sea.ward) - the drawn boat is the one Ward hits
    add(L.t, L.lat, L.lon, 0, 'released by I-20'); K.push({ t: T(L.t) + 300, x: K[0].x, z: K[0].z, depth: 3 });
    // r5 (g1-01): Condor 'sights a periscope close aboard' at 03:42 (warnings.md sec. 5).  Which boat it was is not known; the one
    // drawn boat outside the harbour is laid there: at periscope depth (2.2 m: only the scope and its feather show) on Condor's
    // starboard bow, 45-60 m off, keeping pace with her for a minute, then down (3.6 m) and away.  Interpolated.
    const cr = recs.find((r) => r.id === 'condor');
    if (cr && cr.track) {
      const ct = new KnotTrack(cr.track), q = {};
      const rel = (t, side, ahead) => { ct.at(T(t), q); const [qx, qz] = fwd(q.heading), [sx, sz] = right(q.heading); return { x: q.x + sx * side + qx * ahead, z: q.z + sz * side + qz * ahead }; };
      for (const [t, side, ahead, d, note] of [['03:40:40', 40, 62, 2.2, undefined], ['03:42:00', 45, 25, 2.2, 'periscope close aboard Condor\'s starboard bow (warnings.md: sighted 03:42); boat interpolated'], ['03:43:00', 50, -10, 2.2, undefined], ['03:44:10', 62, -45, 3.6, 'scope down; turns away']]) {
        const p = rel(t, side, ahead); K.push({ t: T(t), x: p.x, z: p.z, depth: d, note, basis: 'interpolated' });
      }
    }
    // r5 (g1-03): at 06:30 Antares sights the small conning tower about 1,500 yd on her STARBOARD quarter (warnings.md; the plan's own
    // Antares 06:30 note): the 06:30 knot is laid 1,370 m from Antares' baked 06:30 position at 150 deg relative (was 3.1 km astern);
    // from there it closes the point where Ward hits it at about 1 kn (06:37 on the straight line between).  Interpolated.
    const ar = recs.find((r) => r.id === 'antares'); let p630 = null;
    if (ar && ar.track) { const at = new KnotTrack(ar.track), q = {}; at.at(T('06:30'), q); const [qx, qz] = fwd(q.heading), [sx, sz] = right(q.heading), rb = 150 * DEG, D = 1370;
      p630 = { x: q.x + (qx * Math.cos(rb) + sx * Math.sin(rb)) * D, z: q.z + (qz * Math.cos(rb) + sz * Math.sin(rb)) * D }; }
    if (p630) K.push({ t: T('06:20'), x: p630.x - (hit.x - p630.x) * 0.4, z: p630.z - (hit.z - p630.z) * 0.4, depth: 3, basis: 'interpolated' });
    for (const [t, d, note] of [['06:30', 0.6, 'conning tower awash about 1,500 yd on Antares\' starboard quarter (Antares signals Ward)'], ['06:37', 0.6, 'sighted by Ward'], ['06:45', 0.6, 'Ward opens fire at 50-100 yd; holed at the base of the conning tower, then depth-charged']]) {
      const dt = T('06:45') - T(t), u = p630 ? (T(t) - T('06:30')) / (T('06:45') - T('06:30')) : 0;
      K.push(p630 ? { t: T(t), x: p630.x + (hit.x - p630.x) * u, z: p630.z + (hit.z - p630.z) * u, depth: d, note, basis: 'interpolated' } : { t: T(t), x: hit.x - fx * v * dt, z: hit.z - fz * v * dt, depth: d, note, basis: 'interpolated' });
    }
    // bt5: it goes down under Ward's four depth charges (data/ground.json sea.ward.depthCharges, dropped from her stern rack by the
    // battle plan with the same model, src/systems/battle/ordnance.js makeDepthCharge): it rests at the centroid of their bursts
    let rest = { x: hit.x + fx * 110, z: hit.z + fz * 110 };
    const wr = recs.find((r) => r.id === 'ward'), WD = GROUND.sea && GROUND.sea.ward && GROUND.sea.ward.depthCharges;
    if (wr && wr.track && WD) {
      const wt = new KnotTrack(wr.track), ps = [];
      for (let i = 0; i < WD.n; i++) { const t = T(WD.t0) + i * WD.intervalS, q = {}; wt.at(t, q); const [qx, qz] = fwd(q.heading), a = wr.length / 2 - 1; ps.push(makeDepthCharge({ id: 'wdc' + i, by: 'ward', t0: t, p0: [q.x - qx * a, 2.5, q.z - qz * a], v0: [q.vx, 0, q.vz], depth: WD.depth, floor: (x, z) => H.at(x, z) }).ordnance.p1); }
      rest = { x: ps.reduce((a, p) => a + p[0], 0) / ps.length, z: ps.reduce((a, p) => a + p[2], 0) / ps.length };
    }
    K.push({ t: T('06:45:40'), x: hit.x + (rest.x - hit.x) * 0.55, z: hit.z + (rest.z - hit.z) * 0.55, depth: 1.5, note: 'heels over and sinks', basis: 'interpolated' }, { t: T('06:47'), x: rest.x, z: rest.z, depth: 30, note: 'on the bottom under Ward\'s depth charges', basis: 'the burst points of the plan\'s depth charges' });
    corrections.push({ id, kind: 'track', reason: 'kido_butai.json and us_ships.json put the midget and Ward about 1 km apart at 06:45; the midget track was laid 42 m (50 yd or less) off Ward\'s starboard beam at 06:45 and back along course 020 at 5 kn' });
    return { K, hdg0: hdg, active: [L.t, '06:47:00'] };
  }
  if (id === 'i22_tou') { // harbour penetration; in-harbour knots from the us_ships.json cross-file note (the kido_butai.json ones are on land)
    add(L.t, L.lat, L.lon, 0, 'released by I-22'); K.push({ t: T(L.t) + 300, x: K[0].x, z: K[0].z, depth: 3 });
    const names = ['sea', 'm10', 'm9', 'm8', 'm7', 'gate', 'm5', 'm4', 'm3', 'm2', 'hp', 'n8', 'n7', 'n6', 'n5', 'ml'], pts = names.map(wp), tGate = T('05:30'), iG = names.indexOf('gate');
    let d = 0; const dist = [0]; for (let i = 1; i < pts.length; i++) { d += pts[i].distanceTo(pts[i - 1]); dist.push(d); }
    const tSea = tGate - (dist[iG] / (4 * 0.514444)), tEnd = T('08:26');
    pts.forEach((p, i) => K.push({ t: Math.round(i <= iG ? tSea + (tGate - tSea) * dist[i] / dist[iG] : tGate + (tEnd - tGate) * (dist[i] - dist[iG]) / (d - dist[iG])), x: p.x, z: p.z, depth: 3, basis: 'interpolated', note: names[i] === 'gate' ? 'passes the open net gate (estimated)' : undefined }));
    add('08:30', 21.3680, -157.9739, 0.6, 'conning tower sighted astern of Medusa (Zane)');
    // bt3: ONE track for the boat that is drawn and the boat the battle plan fires at (src/systems/battle/ground_defence.js reads
    // this entity for Curtiss's, Medusa's and Monaghan's rounds, the two torpedoes - fired along the boat's heading - the ramming
    // and the depth charges).  Laid against Monaghan's and Curtiss's baked tracks so that the ram falls exactly on Monaghan's stem.
    // depth: 0.15 broached, 0.3 surfaced (hull top awash), 0.6 conning tower only, > 1.2 submerged (state.submerged), >= 6 not drawn.
    const mon = recs.find((r) => r.id === 'monaghan'), cur = recs.find((r) => r.id === 'curtiss');
    const mt = new KnotTrack(mon.track), mo = {}, tRam = T('08:43:05');
    mt.at(tRam, mo); const hM = mo.heading, [mfx, mfz] = fwd(hM), [mrx, mrz] = right(hM);
    const SR = { x: mo.x + mfx * mon.length / 2, z: mo.z + mfz * mon.length / 2 };          // Monaghan's stem at the ram
    const at = (a, b) => ({ x: SR.x + mfx * a + mrx * b, z: SR.z + mfz * a + mrz * b }), brg = (p, q) => (Math.atan2(q.x - p.x, -(q.z - p.z)) / DEG + 360) % 360;
    const shoreAlong = (p, c, max = 1600) => { const [dx, dz] = fwd(c); for (let d = 10; d < max; d += 5) if (H.at(p.x + dx * d, p.z + dz * d) > -2) return { d, x: p.x + dx * d, z: p.z + dz * d }; return null; };
    // torpedo 1, 08:40:00: fired at Curtiss from about 300 yd off her starboard quarter, it passes about 35 m astern of her and runs on to
    // the south shore of the Pearl City peninsula ("missed Curtiss and hit a dock at Pearl City")
    const [cfx, cfz] = fwd(cur.headingDeg), stern = { x: cur.x - cfx * cur.length / 2, z: cur.z - cfz * cur.length / 2 };
    const L1 = at(-15, 8), c1 = r1((brg(L1, stern) - Math.atan2(35, Math.hypot(stern.x - L1.x, stern.z - L1.z)) / DEG + 360) % 360);
    // torpedo 2, 08:42:00: fired at the oncoming Monaghan; it misses to her right and runs on to the north-west shore of Ford Island
    const P2 = at(-6, 3), m2 = {}; mt.at(T('08:42:00'), m2);
    const stem2 = { x: m2.x + fwd(m2.heading)[0] * mon.length / 2, z: m2.z + fwd(m2.heading)[1] * mon.length / 2 };
    let c2 = null;
    for (let off = 12; off <= 50 && c2 == null; off += 1) { const c = (brg(P2, stem2) + off) % 360, s = shoreAlong(P2, c); if (s && s.x > -800 && s.z > -480 && s.d > 250) c2 = r1(c); }
    if (c2 == null) c2 = r1((brg(P2, stem2) + 30) % 360);
    const pre = K[K.length - 1], mid = { x: pre.x + (L1.x - pre.x) * 0.62, z: pre.z + (L1.z - pre.z) * 0.62 };
    // Monaghan's two depth charges (data/ground.json sea.monaghan.depthCharges, dropped from her stern rack by the battle plan with the
    // same model, src/systems/battle/ordnance.js makeDepthCharge): the boat, rolled under her, lies along the line of the two bursts
    const DC = GROUND.sea.monaghan.depthCharges, dcs = [];
    for (let i = 0; i < DC.n; i++) {
      const t = T(DC.t0) + i * DC.intervalS, q = {}; mt.at(t, q); const [qx, qz] = fwd(q.heading), a = mon.length / 2 - 1;
      dcs.push(makeDepthCharge({ id: 'dc' + i, by: 'monaghan', t0: t, p0: [q.x - qx * a, 2.5, q.z - qz * a], v0: [q.vx, 0, q.vz], depth: DC.depth, floor: (x, z) => H.at(x, z) }).ordnance);
    }
    const dcp = { x: dcs.reduce((a, o) => a + o.p1[0], 0) / dcs.length, z: dcs.reduce((a, o) => a + o.p1[2], 0) / dcs.length };
    const dcH = dcs.length > 1 ? brg({ x: dcs[1].p1[0], z: dcs[1].p1[2] }, { x: dcs[0].p1[0], z: dcs[0].p1[2] }) : hM;
    const hdgPre = brg(pre, L1), u = { x: SR.x + (dcp.x - SR.x) * 0.3 + mrx * 2, z: SR.z + (dcp.z - SR.z) * 0.3 + mrz * 2 };
    K.push(
      { t: T('08:36:00'), x: mid.x, z: mid.z, depth: 0.6, hdg: hdgPre, note: 'conning tower awash, closing Curtiss; Curtiss sights it', basis: 'interpolated' },
      { t: T('08:39:20'), x: L1.x - fwd(hdgPre)[0] * 6, z: L1.z - fwd(hdgPre)[1] * 6, depth: 0.6, hdg: (c1 + (((hdgPre - c1) % 360 + 540) % 360 - 180) / 2 + 360) % 360, note: 'under fire from Curtiss and Medusa (from 08:37)', basis: 'interpolated' },
      { t: T('08:40:00'), x: L1.x, z: L1.z, depth: 0.15, hdg: c1, note: 'broaches and fires her first torpedo at Curtiss (course ' + c1 + ')', basis: 'us_ships.json crossFileNotes 08:40; position laid against Curtiss and Monaghan' },
      { t: T('08:40:18'), x: L1.x + fwd(c1)[0] * 2, z: L1.z + fwd(c1)[1] * 2, depth: 0.3, hdg: c1, note: 'hit in the conning tower by a 5-inch shell from Curtiss', basis: 'interpolated' },
      { t: T('08:42:00'), x: P2.x, z: P2.z, depth: 0.3, hdg: c2, note: 'fires her second torpedo at the oncoming Monaghan (course ' + c2 + ')', basis: 'interpolated' },
      { t: tRam, x: SR.x, z: SR.z, depth: 0.3, hdg: (hM + 240) % 360, note: 'rammed by Monaghan: a glancing blow of her stem at the conning tower', basis: "Monaghan's stem at 08:43:05 on her baked track" },
      { t: T('08:43:15'), x: u.x, z: u.z, depth: 1.8, hdg: (dcH + 30) % 360, note: 'rolled under Monaghan\'s forefoot as she rides over it', basis: 'interpolated' },
      { t: dcs[0].t1 - 1.5, x: dcp.x, z: dcp.z, depth: 4, hdg: dcH, note: 'under Monaghan\'s stern: two depth charges set shallow explode over it', basis: 'the burst points of the plan\'s depth charges' },
      { t: dcs[dcs.length - 1].t1 + 1.5, x: dcp.x + mfx * 1, z: dcp.z + mfz * 1, depth: 4.6, hdg: dcH, basis: 'interpolated' },
      { t: T('08:44:30'), x: dcp.x + mfx * 3, z: dcp.z + mfz * 3, depth: 9, hdg: (dcH + 8) % 360, note: 'sunk in about 9 m of water', basis: 'interpolated' });
    I22 = { ramT: tRam, ram: [r1(SR.x), r1(SR.z)], course1: c1, course2: c2, torpedo1End: shoreAlong(L1, c1), torpedo2End: shoreAlong(P2, c2), depthCharges: dcs.map((o) => [clock(o.t1), r1(o.p1[0]), r1(o.p1[2])]) };
    corrections.push({ id, kind: 'track', reason: 'kido_butai.json knots for 08:30-08:43 fall on the Pearl City peninsula; 08:30 from us_ships.json crossFileNotes; 08:36-08:45 laid against the baked tracks of Monaghan (the ram on her stem at 08:43:05) and Curtiss (torpedo 1 passes astern of her to the Pearl City shore) so that the drawn boat is the boat the battle plan fires at (bt3); the submerged run up the channel follows the researched channel way-points' });
    return { K, active: [L.t, '08:45:00'] };
  }
  add(L.t, L.lat, L.lon, 0, 'released by the mother submarine'); K.push({ t: T(L.t) + 300, x: K[0].x, z: K[0].z, depth: 3 });
  if (id === 'i24_tou_ha19') { for (const k of m.track.slice(1, 5)) add(k.t, k.lat, k.lon, /surfaces|stranded|reef/.test(k.event) ? 0.2 : 3, k.event.slice(0, 120)); K[K.length - 1].depth = 3; return { K, active: [L.t, '18:00:00'] }; }
  return { K, active: [L.t, clock(T(L.t) + 420)] };
}
for (const m of KB.submarines.midgets) {
  const { K, active, hdg0 } = midgetTrack(m.id, m);
  for (let i = 0; i < K.length; i++) { const a = K[i], b = K[Math.min(K.length - 1, i + 1)], p = K[Math.max(0, i - 1)]; const dx = (b.x - p.x), dz = (b.z - p.z); a.headingDeg = a.hdg != null ? a.hdg : Math.hypot(dx, dz) > 1 ? (Math.atan2(dx, -dz) / DEG + 360) % 360 : (i ? K[i - 1].headingDeg : hdg0 ?? 0); }
  for (let i = 0; i < K.length; i++) { const a = K[i], b = K[i + 1]; a.speedKn = b ? r1(Math.hypot(b.x - a.x, b.z - a.z) / Math.max(1, b.t - a.t) / 0.514444) : 0; }
  for (const k of K) { const p = nearestClear(k.x, k.z, 8, 600); if (p && (p[0] !== k.x || p[1] !== k.z)) { corrections.push({ id: m.id, kind: 'track', t: clock(k.t), dist: r1(Math.hypot(p[0] - k.x, p[1] - k.z)), reason: 'midget knot on land / reef in the terrain mask; moved to the nearest water' }); k.x = p[0]; k.z = p[1]; } }
  const track = K.map((k) => ({ t: clock(k.t), x: r1(k.x), z: r1(k.z), headingDeg: r1(k.headingDeg), speedKn: k.speedKn, depth: k.depth, ...(k.note ? { note: k.note } : {}), ...(k.basis ? { basis: k.basis } : {}) }));
  recs.push({ id: m.id, name: `Type A midget submarine (${m.mother.toUpperCase().replace('I', 'I-')})`, hull: null, side: 'jp', type: 'SS', typeName: 'midget submarine (Type A)', classId: 'gen_ijn_ss_type_a', className: 'Type A (Ko-hyoteki)', options: { template: 'submarine', midget: true, commissioned: true }, length: KB.submarines.typeA.lengthM, beam: KB.submarines.typeA.beamM, draught: 1.6,
    berth: null, x: track[0].x, z: track[0].z, headingDeg: track[0].headingDeg, mooring: { kind: 'underway', with: [], order: null, side: null }, active: active.map((t) => clock(T(t))), track,
    state: [], variants: [], hits: [], fires: [], aa: [], crew: 2, casualties: null, fate: m.fate, info: { crew: m.crew, mother: m.mother, wreck: m.wreck || undefined }, basis: 'research/kido_butai.json submarines.midgets', confidence: m.confidence });
}

// ---------------------------------------------------------------------------------------------------------
// output
// ---------------------------------------------------------------------------------------------------------
// harbour landmarks of research/us_ships.json: display name, label rank (ui/constants.js PLACES: 1 major .. 4 never labelled) and
// whether the point is only a survey reference (kept here for berths and checks, not registered as a place entity)
const LANDMARK_NAMES = {
  hospital_point: ['Hospital Point', 2], waipio_point: ['Waipio Point', 3], beckoning_point: ['Beckoning Point', 3], iroquois_point: ['Iroquois Point', 3],
  bishops_point: ['Bishop\u2019s Point', 3], mcgrew_point: ['McGrew Point', 3], pearl_city_peninsula_tip: ['Pearl City Peninsula', 3], mokunui: ['Mokunui', 4],
  ford_island_ferry_landing: ['Ford Island ferry landing', 3],
  ford_island_north_tip: ['Ford Island, north point', 4, true], ford_island_south_tip: ['Ford Island, south point', 4, true],
  kuahua_sw_corner: ['Kuahua, south-west corner', 4, true], entrance_buoys: ['Entrance channel buoys', 4, true],
};
const berths = US.berths.map((b) => { const p = toWorld(b.lat, b.lon); return { id: b.id, x: r1(p.x), z: r1(p.z), headingDeg: b.headingDeg, note: b.note, confidence: b.confidence }; });
const places = [
  { id: 'kido_butai_launch_point', name: 'First-wave launch point', lat: KB.launchPointAnalysis.adopted.lat, lon: KB.launchPointAnalysis.adopted.lon, side: 'jp', info: { t: '06:00', errorNm: KB.launchPointAnalysis.adopted.errorNm, confidence: KB.launchPointAnalysis.confidence, rank: 1 } },
  { id: 'kido_butai_recovery_area', name: 'Recovery area', lat: KB.launchOps.recovery.position.lat, lon: KB.launchOps.recovery.position.lon, side: 'jp', info: { radiusNm: KB.launchOps.recovery.position.radiusNm, confidence: 'low', rank: 2 } },
  { id: 'enterprise_tf8', name: 'USS Enterprise (Task Force 8)', lat: 21.35, lon: -161.82, side: 'us', info: { t: '06:15', note: 'About 215 nm west of Oahu at dawn, returning from Wake; launched 18 SBDs toward Ford Island at about 06:15. Position is an estimate from that distance, not from a log.', basis: 'interpolated', confidence: 'low', rank: 2 } },
  ...US.landmarks.map((l) => { const n = LANDMARK_NAMES[l.id] || [l.id.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), 3];
    return { id: l.id, name: n[0], lat: l.lat, lon: l.lon, ...(n[2] ? { survey: true } : {}), info: { note: l.note, confidence: l.confidence, rank: n[1] } }; }),
];
const fires = [ // burning oil on the water along Battleship Row (not attached to a ship)
  ['oil_arizona_fwd', 'arizona', [-24, 0, -40], 34, '08:07:00', '1941-12-08 12:00:00'], ['oil_arizona_wv', 'west_virginia', [22, 0, -70], 26, '08:15:00', '1941-12-08 06:00:00'], ['oil_tennessee_stern', 'tennessee', [-6, 0, 105], 16, '08:20:00', '13:00:00'],
].map(([id, ref, l, radius, t0, t1]) => { const r = byId.get(ref), [fx, fz] = fwd(r.headingDeg), [rx, rz] = right(r.headingDeg); return { id, attach: null, pos: [r1(r.x + rx * l[0] - fx * l[2]), 0, r1(r.z + rz * l[0] - fz * l[2])], kind: 'oil', radius, t0, t1, intensity: [[t0, 0], [clock(T(t0) + 240), 1], [clock(T(t1) - 3600), 0.6], [t1, 0]], smoke: 1, plume: 450, basis: 'interpolated', note: 'burning fuel oil on the water (extent schematic)' }; });

for (const r of recs) { delete r._s; delete r.shift; delete r._K; delete r._raw; if (r.x != null) { r.x = r1(r.x); r.z = r1(r.z); } }
const out = {
  meta: {
    generatedBy: 'tools/shp-build.mjs', sources: ['research/us_ships.json', 'research/kido_butai.json'],
    conventions: 'World frame metres (x east, z south, origin Ford Island). headingDeg = direction of the bow, degrees true. Times: Hawaii time of 7 December 1941 as HH:MM:SS, other days as YYYY-MM-DD HH:MM:SS. listDeg + = starboard down, trimDeg + = bow down, sinkM = metres below normal draught. hits[].local / fires[].local are ship model space (bow -Z, starboard +X, y = 0 at the waterline). track[].depth = metres the boat is submerged below surfaced trim.',
    counts: { ships: recs.length, us: recs.filter((r) => r.side === 'us').length, jp: recs.filter((r) => r.side === 'jp').length, inScene: recs.filter((r) => r.inScene !== false).length, corrections: corrections.length },
    weatherAtLaunch: { windFromDeg: wx.windFromDeg, windKn: wx.windKn, seaState: wx.seaState, swellFromDeg: SWELL },
  },
  // class catalogue modules present when this file was generated (the browser cannot list a directory): re-run this tool, or add the name here, after adding one
  classModules: fs.readdirSync(path.join(ROOT, 'src/systems/ships/classes')).filter((f) => f.endsWith('.js')).map((f) => f.slice(0, -3)).sort(),
  docks, berths, places, fires,
  kidoButai: { guide: KB.formation.guide, baseCourseDeg: KB.formation.baseCourseDeg, courseDegAtLaunch: KB.formation.courseDegAtLaunch, speedKnAtLaunch: KB.formation.speedKnAtLaunch, confidence: KB.formation.confidence, track: kbTrack },
  voyageTrack, corrections, ships: recs,
};
fs.writeFileSync(path.join(ROOT, 'data/ships.json'), JSON.stringify(out, null, 1).replace(/\n\s+(?=[-\d."\]])/g, ' ').replace(/\[ /g, '[').replace(/(\d|") \]/g, '$1]'));
for (const [id, f] of finalTracks) { let vm = 0, tm = 0; const o = {}; for (let t = f.tr.t0; t <= f.tr.t1; t += 2) { f.tr.at(t, o); const v = Math.hypot(o.vx, o.vz) / 0.514444; if (v > vm) { vm = v; tm = t; } } if (vm > 36) console.log(`  fast: ${id} ${vm.toFixed(1)} kn at ${clock(tm)}: ` + f.rec.track.filter((k) => Math.abs(T(k.t) - tm) < 120).map((k) => `${k.t} (${k.x},${k.z}) ${k.speedKn}kn ${k.note ? k.note.slice(0, 30) : ''}`).join(' | ')); }
if (!quiet) {
  const by = {}; for (const c of corrections) by[c.kind] = (by[c.kind] || 0) + 1;
  console.log('ships', out.meta.counts, 'corrections by kind', by);
  for (const c of corrections.filter((c) => c.kind === 'berth' || c.kind === 'unresolved' || c.kind === 'ashore')) console.log(` ${c.kind.padEnd(10)} ${c.id.padEnd(16)} ${String(c.dist ?? '').padStart(6)} m  ${c.reason.slice(0, 120)}`);
  if (I22) console.log('i22_tou in the harbour (bt3):', JSON.stringify(I22));
  console.log('track corrections:', corrections.filter((c) => c.kind === 'track').map((c) => `${c.id}${c.t ? '@' + c.t : ''}${c.dist ? ' ' + c.dist + 'm' : ''}`).join(', '));
}
