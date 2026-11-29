#!/usr/bin/env node
// The 1941 harbor: generator + checks for assets/geo/harbor1941.json (the shoreline corrections HeightField applies
// to the present-day rasters, see src/core/heightfield.js).
//
//   node --import ./tools/node-three.mjs tools/h41-build.mjs            # write assets/geo/harbor1941.json, print the table + checks
//   node --import ./tools/node-three.mjs tools/h41-build.mjs --check    # checks only (file in sync, berths afloat, quays in water)
//   node --import ./tools/node-three.mjs tools/h41-build.mjs --dump DIR # also dump the corrected harbor water mask for tools/h41-plot.py
//
// Every polygon is built from researched points (research/us_ships.json berths + geometry, research/geography.json
// landmarks) in a local frame along the researched quay line, so the file follows the research when it changes.
// Order of the bake:  h41-build  ->  ins-check --write  ->  shp-build  (installations and ships sample the corrected field).
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { toWorld, DEG } from '../src/core/geo.js';
import { HeightField } from '../src/core/heightfield.js';

const args = process.argv.slice(2), checkOnly = args.includes('--check'), dumpDir = args.includes('--dump') ? args[args.indexOf('--dump') + 1] : null;
const US = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/us_ships.json'), 'utf8'));
const GEO = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/geography.json'), 'utf8'));
const B = Object.fromEntries(US.berths.map((b) => [b.id, b])), G = Object.fromEntries(GEO.landmarks.map((l) => [l.id, l]));
const ll = (o) => { const p = toWorld(o.lat, o.lon); return [p.x, p.z]; };
const r1 = (v) => Math.round(v * 10) / 10;
/** local frame: u along `hdg`, v to the right of it */
const frame = (o, hdg) => { const f = [Math.sin(hdg * DEG), -Math.cos(hdg * DEG)], r = [Math.cos(hdg * DEG), Math.sin(hdg * DEG)]; return (u, v) => [r1(o[0] + f[0] * u + r[0] * v), r1(o[1] + f[1] * u + r[1] * v)]; };
const box = (F, u0, u1, v0, v1) => [F(u0, v0), F(u1, v0), F(u1, v1), F(u0, v1)];
const rectOf = (g, grow = 0) => { const F = frame(ll(g), g.orientationDeg); return box(F, -g.lengthM / 2 - grow, g.lengthM / 2 + grow, -g.widthM / 2 - grow, g.widthM / 2 + grow); };

const water = [], land = [];
const W = (id, polygon, depth, bank, basis, note) => water.push({ id, polygon, depth, bank, basis, note });
const Ld = (id, polygon, elevation, bank, basis, note) => land.push({ id, polygon, elevation, bank, basis, note });

// ---- Battleship Row: the present-day Missouri pier (Pier Foxtrot 5, 1998), the memorial landings and the fill behind them ----------
{ const g = US.meta.geometry, F = frame(ll(B['F-6']), g.battleshipRowBearingDeg); // v > 0 = toward the channel
  W('battleship_row_f4_f7', box(F, -565, 185, -72, 200), 12.8, 14,
    'research: geography.json notIn1941 "Battleship Missouri and Pier Foxtrot 5 (1998)" + mooring-quay note ("quays roughly 80 m off the shore"), us_ships.json geometry.terrainCaveat; shoreline interpolated',
    'Open water from the F-4 cove to F-7. 1941 shore drawn parallel to the measured quay line, 72 m inshore of it: the present-day shore is 68 m (south-west end) and 74-86 m (off F-7) inshore where no modern pier covers it. Depth = the dredged depth of the raster alongside.'); }

// ---- Ford Island, south-east side at F-2: the surviving quay stands 7 m off the present-day shore --------------------------------
{ const F = frame(ll(B['F-2-N quay']), 210); // along the measured F-2 / F-3 quay line; v > 0 = inshore
  W('ford_se_f2', box(F, -55, 125, -60, 28), 12, 10, 'research: us_ships.json F-2-N quay (measured), F-2 (low); geography.json quay_f2; shoreline interpolated',
    'Keeps 28 m of water inshore of the F-2 quay line so that both quays of the (empty) carrier berth stand in the water as free-standing quays; the present-day shore has been built out to the surviving quay.'); }

// ---- Ford Island, north-west side: wartime / modern wharves along the F-9 .. F-13 mooring line ---------------------------------
{ const F = frame(ll(B['F-11']), US.meta.geometry.northWestMooringLineBearingDeg); // v > 0 = inshore (south-east)
  W('ford_nw_f9_f13', [F(-565, 35), F(-440, 48), F(-110, 48), F(-20, 36), F(0, 20), F(60, 20), F(90, 36), F(440, 38), F(480, 25), F(520, 5), F(545, -25), F(545, -160), F(-565, -160)], 12.5, 12,
    'research: us_ships.json section 4 ("the piers on the 1953 sheet were built during the war; the 1941 quays are assumed to have stood on the same line") and open question 3; shoreline interpolated',
    'Removes the wharves that cover berths F-9, F-10, F-12 and F-13. Shore drawn 36-48 m inshore of the mooring line (the present-day shore between the wharves is 40-62 m inshore; 20 m at F-11 where it is natural and kept).'); }

// ---- Navy Yard: 1010 Dock face on the researched line ---------------------------------------------------------------------------
{ const a = ll(B['1010_dock_sw_end']), b = ll(B['1010_dock_ne_end']), len = Math.hypot(b[0] - a[0], b[1] - a[1]), F = frame(a, US.meta.geometry.tenTenDockBearingDeg); // v > 0 = inshore
  W('ten_ten_dock_berths', box(F, 0, len + 185, -90, 3), 12.5, 3, 'research: us_ships.json berths 1010_dock_sw_end / 1010_dock_ne_end (1953 sheet), B-1..B-3', 'Water up to the researched dock face (the raster face lies up to 12 m outboard of it at the north-east end and up to 10 m inshore at the south-west end).');
  Ld('ten_ten_dock', box(F, 0, len, 3, 34), 2.8, 3, 'research: same line; 1010 Dock existed in 1941 (geography.json ten_ten_dock)', 'The wharf itself, 3 m behind the face line (the wharf deck drawn by the installations system overhangs the terrain).'); }

// ---- Navy Yard: repair basin.  Frame at the root of the pier that continues 1010 Dock, u along the piers (032), v along the quay ---
{ const A = G.yard_pier_a, D = G.yard_pier_d, E = G.yard_pier_e, dA = [Math.sin(A.orientationDeg * DEG), -Math.cos(A.orientationDeg * DEG)], c = ll(A);
  const F = frame([c[0] - dA[0] * A.lengthM / 2, c[1] - dA[1] * A.lengthM / 2], A.orientationDeg), basis = 'research: geography.json yard_pier_a / _d / _e (1953 sheet), us_ships.json berths B-4 .. B-21';
  W('repair_basin_slips_1_2', box(F, 3, 255, 10, 245), 11.5, 3, basis + ', marine_railway; geography.json yard_pier_b / yard_pier_c (low)',
    'First and second repair slips between the pier continuing 1010 Dock and the first cruiser pier. The wide present-day pier between them is removed; the two narrow piers of the 1953 sheet (21 m apart, read as the approach jetties of the marine railway) are restored below.');
  W('repair_basin_slip_3', box(F, -30, 245, 266, 362), 11.5, 3, basis, 'Slip between the two cruiser piers (berths B-15 .. B-18).');
  W('repair_basin_u_slip', box(F, -180, 40, 266, 357), 11.5, 3, basis + '; geography.json yard_pier_e note (U-shaped slip, head at 21.35284 N 157.95340 W)', 'Inner (U-shaped) part of that slip: New Orleans at B-16 on its west wall, San Francisco at B-17.');
  W('repair_basin_east_slip', [F(-150, 388), F(165, 388), F(165, 484), F(104, 484), F(104, 506), F(-150, 506)], 11.5, 3, basis + ' (B-21: "east wall of the easternmost slip")', 'Easternmost slip: its east wall moved to the line Honolulu (port side to) and St. Louis need.');
  W('repair_basin_pier_heads', box(F, 150, 262, -40, 484), 11.5, 3, basis, 'Open water off the pier heads: the present-day piers are longer than the 1953 ones.');
  for (const [id, g] of [['yard_pier_a', A], ['yard_pier_b', G.yard_pier_b], ['yard_pier_c', G.yard_pier_c], ['yard_pier_d', D], ['yard_pier_e', E]]) Ld(id, rectOf(g, -1.5), 2.8, 3, `research: geography.json ${id} (1953 sheet, ${g.confidence})`, 'Repair-basin pier at its researched position and width (the installations system draws the deck 1.5 m wider all round).'); }

// ---- Navy Yard quay wall on Southeast Loch (B-22 ...) ------------------------------------------------------------------------------
{ const F = frame(ll(B.navy_yard_corner), US.meta.geometry.southeastLochQuayWallBearingDeg); // v > 0 = inshore (south)
  W('southeast_loch_quay_b22', box(F, -8, 300, -70, 2), 11, 3, 'research: us_ships.json navy_yard_corner + geometry.southeastLochQuayWallBearingDeg (1953 sheet), B-22', 'Water up to the researched quay wall where Bagley lay starboard side to (the raster shore is up to 14 m outboard of it).'); }

// ---- Dry Docks No. 1 and No. 2 -----------------------------------------------------------------------------------------------------
{ const axis = US.meta.geometry.drydock1AxisDeg, head = ll(B.drydock_1_head), cais = ll(B.drydock_1_caisson), len = r1(Math.hypot(cais[0] - head[0], cais[1] - head[1]));
  const dock = (id, F, L, w, note) => {
    W(id, box(F, -2, L + 34, -w - 2.5, w + 2.5), 13.5, 2, 'research: us_ships.json drydock_1_head / drydock_1_caisson / drydock_2 + geometry.drydock1AxisDeg; geography.json drydock_1 / drydock_2 (width)', note);
    for (const s of [-1, 1]) Ld(`${id}_${s < 0 ? 'west' : 'east'}_wall`, box(F, -34, L + 4, s > 0 ? w + 2.5 : -w - 38, s > 0 ? w + 38 : -w - 2.5), 3.2, 3, 'same', 'Yard ground beside the dock (the 8 m raster shows the basin 66-72 m wide).');
    Ld(`${id}_head`, box(F, -34, -2, -w - 38, w + 38), 3.2, 3, 'same', 'Yard ground at the head of the dock.');
  };
  dock('dry_dock_1', frame(head, axis), len, G.drydock_1.widthM / 2, 'Basin of Dry Dock No. 1 below its floor (-10.4 m) and the entrance outside the caisson. The sea is kept out of it by the ocean system (dry rectangle); floor, walls and caisson are drawn by the installations system.');
  const c2 = ll(B.drydock_2), F2 = frame(c2, axis), L2 = G.drydock_2.lengthM;
  dock('dry_dock_2', (u, v) => F2(u - L2 / 2, v), L2, G.drydock_2.widthM / 2, 'Basin of Dry Dock No. 2 (complete and empty on 7 December; drawn flooded - the research does not say whether it was pumped out).'); }

// ---- Submarine Base ----------------------------------------------------------------------------------------------------------------
{ const g = G.sub_base_finger_piers, rootX = toWorld(21.3545, -157.9432).x; // "roots 21.3538-21.3551, -157.9432"
  W('sub_base_finger_pier_front', [[rootX - 20, 1038], [rootX + 10, 1085], [rootX + 10, 1264], [rootX - 42, 1280], [rootX - 227, 1280], [rootX - 227, 1232], [rootX - 130, 1052], [rootX - 92, 1030]].map((p) => [r1(p[0]), p[1]]), 10, 4,
    `research: geography.json sub_base_finger_piers (1953 sheet: four finger piers, roots at 157.9432 W), us_ships.json S-pier-1..4; outline interpolated`,
    'South-west shore of the Submarine Base moved back to the line of the pier roots; the present-day fill and long pier in front of it removed.');
  // the four finger piers exactly as src/systems/installations/sites/pearl.js places them (between the researched berth centres)
  [1080, 1132, 1184, 1228].forEach((z, i) => { const F = frame([1690 - (z - 1150) * 0.12, z], 77); Ld(`sub_base_pier_${i + 1}`, box(F, -52, 56, -3.5, 3.5), 2.2, 2, 'research: geography.json sub_base_finger_piers (L ' + g.lengthM + ' m) + us_ships.json S-pier-1..4; positions interpolated between the berth centres', 'Finger pier (mask only: narrower than a raster pixel in places).'); });
  const a = toWorld(21.35619, -157.94285), b = toWorld(21.35895, -157.94059), hdg = Math.atan2(b.x - a.x, -(b.z - a.z)) / DEG, F = frame([a.x, a.z], hdg); // v > 0 = inshore
  const qlen = Math.hypot(b.x - a.x, b.z - a.z);
  W('sub_base_quay_face', box(F, -30, qlen + 8, -70, 2), 10, 3, 'research: geography.json sub_base_quay (1953 sheet, medium: straight quay 385 m long), us_ships.json PT-20 .. PT-25 "north end of the quay" (low)',
    'Water up to the researched quay wall on Magazine Loch (20 m inshore of the raster shore) and along its whole researched length: the head of the loch in the present-day raster ends about 120 m short of the north-east end of the quay. Drawn as a 70 m wide arm beside the quay; its far shore is interpolated.'); }

const out = {
  meta: {
    generatedBy: 'tools/h41-build.mjs', sources: ['research/us_ships.json', 'research/geography.json'],
    about: 'What differed in 1941 from the present-day terrain rasters. Applied by HeightField.applyCorrections (src/core/heightfield.js) right after the rasters load: water entries in order, then land entries. World metres (x east, z south, origin Ford Island).',
    fields: 'water[]: polygon [[x,z]..], depth (m, full depth `bank` metres inside the edge; a 1:4 shelf next to it), bank (m). land[]: polygon, elevation (m), bank (m over which the edge rises to it).',
    counts: { water: water.length, land: land.length },
  },
  water, land,
};
const file = path.join(ROOT, 'assets/geo/harbor1941.json');
const text = JSON.stringify(out, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]').replace(/\[\s+((?:\[-?[\d.]+, -?[\d.]+\],?\s*)+)\]/g, (m, a) => '[' + a.replace(/\s+/g, ' ').trim() + ']') + '\n';
let fails = 0;
const fail = (m) => { fails++; console.log('  FAIL ' + m); };
if (checkOnly) { if (!fs.existsSync(file) || fs.readFileSync(file, 'utf8') !== text) fail('assets/geo/harbor1941.json is out of date: run tools/h41-build.mjs'); }
else fs.writeFileSync(file, text);

// ---- checks ------------------------------------------------------------------------------------------------------------------------
const raw = await createNodeApp({ requireTerrain: true, corrections: false }), app = await createNodeApp({ requireTerrain: true, corrections: false });
const copyField = () => { const h = new HeightField(); for (const k of ['island', 'harbor']) { const r = raw.height.rasters[k]; h.rasters[k] = { ...r, heights: r.heights.slice(), water: r.water.slice() }; } h.synthetic = false; return h; };
const times = []; for (let i = 0; i < 7; i++) { const h = copyField(), t0 = performance.now(); h.applyCorrections(out); times.push(performance.now() - t0); }
times.sort((a, b) => a - b); const ms = times[3]; app.height.applyCorrections(out);
const H0 = raw.height, H = app.height, har = H.raster('harbor'), har0 = H0.raster('harbor');
let toWater = 0, toLand = 0; for (let i = 0; i < har.water.length; i++) { if (har.water[i] && !har0.water[i]) toWater++; else if (!har.water[i] && har0.water[i]) toLand++; }
console.log(`harbor1941.json: ${water.length} water + ${land.length} land polygons, ${(text.length / 1024).toFixed(1)} kB; applied in ${ms.toFixed(1)} ms (median of 7, min ${times[0].toFixed(1)}); harbor raster: ${toWater} px land -> water (${(toWater * 64 / 1e4).toFixed(1)} ha), ${toLand} px water -> land (${(toLand * 64 / 1e4).toFixed(1)} ha)`);
if (ms > 60) fail(`applyCorrections took ${ms.toFixed(0)} ms (budget 60)`);
// consistency: mask and height agree, guarantee land >= 0.5 / water <= -0.5 where we painted
{ let bad = 0; for (let i = 0; i < har.water.length; i++) if ((har.water[i] === 1) !== (har.heights[i] < 0)) bad++; let bad0 = 0; for (let i = 0; i < har0.water.length; i++) if ((har0.water[i] === 1) !== (har0.heights[i] < 0)) bad0++; if (bad > bad0) fail(`${bad - bad0} harbor pixels where the water mask and the sign of the height disagree`); }
// research berth footprints: fraction of the hull over water before / after, least depth
const hullFrac = (Hf, x, z, hdg, L, Bm) => { const f = [Math.sin(hdg * DEG), -Math.cos(hdg * DEG)], r = [Math.cos(hdg * DEG), Math.sin(hdg * DEG)]; let n = 0, w = 0, dmin = Infinity; for (let a = -0.5; a <= 0.5001; a += 0.05) for (let b = -0.5; b <= 0.5001; b += 0.25) { if (Math.abs(a) > 0.38 && Math.abs(b) > 0.3) continue; const px = x + f[0] * a * L + r[0] * b * Bm, pz = z + f[1] * a * L + r[1] * b * Bm; n++; if (Hf.isWater(px, pz)) { w++; dmin = Math.min(dmin, Hf.depth(px, pz)); } } return { frac: w / n, dmin }; };
console.log('\nresearch berths (hull over water, present-day -> 1941; least depth under the hull):');
const rows = [];
for (const s of US.ships) { if (s.lat == null || s.onDeckOf || s.ashore) continue; const p = toWorld(s.lat, s.lon); if (Math.abs(p.x) > 4000 || Math.abs(p.z) > 4000 || /drydock|yfd|railway/i.test(s.berth || '')) continue;
  const a = hullFrac(H0, p.x, p.z, s.headingDeg, s.lengthM, s.beamM), b = hullFrac(H, p.x, p.z, s.headingDeg, s.lengthM, s.beamM);
  if (a.frac < 1 || b.frac < 1) rows.push(`  ${s.id.padEnd(15)} ${(s.berth || '').slice(0, 26).padEnd(26)} ${String(s.confidence).padEnd(6)} ${(a.frac * 100).toFixed(0).padStart(4)} % -> ${(b.frac * 100).toFixed(0).padStart(3)} %   ${b.dmin === Infinity ? '' : b.dmin.toFixed(1) + ' m'}`);
  if (/^(california|neosho|maryland|oklahoma|tennessee|west_virginia|arizona|vestal|nevada|helena|oglala|utah|raleigh|detroit|tangier)$/.test(s.id)) { if (b.frac < 1) fail(`${s.id}: research berth still ${(100 - b.frac * 100).toFixed(0)} % on land`); else if (b.dmin < 9) fail(`${s.id}: only ${b.dmin.toFixed(1)} m of water at the research berth`); } }
console.log(rows.join('\n') || '  (all afloat)');
// mooring quays of the research (measured ones) must stand in water
for (const b of US.berths) if (/quay$/.test(b.id)) { const p = ll(b); if (!H.isWater(p[0], p[1])) fail(`${b.id} stands on land`); }
console.log(fails ? `\n${fails} FAILURE(S)` : '\nh41: all checks passed');
if (dumpDir) { fs.mkdirSync(dumpDir, { recursive: true }); fs.writeFileSync(path.join(dumpDir, 'harbor_water.bin'), Buffer.from(har.water)); fs.writeFileSync(path.join(dumpDir, 'harbor_height.f32'), Buffer.from(har.heights.buffer)); console.log('dumped to', dumpDir); }
process.exit(fails ? 1 : 0);
