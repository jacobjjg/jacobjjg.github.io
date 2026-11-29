#!/usr/bin/env node
// Installations check + bake.   node --import ./tools/node-three.mjs tools/ins-check.mjs [--write]
// Builds the layout from src/systems/installations/sites/*.js on the real terrain, prints tables, asserts the
// invariants against the research and (with --write) bakes data/installations.json.  Without --write it also
// verifies that the baked file is in sync with the site modules.
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createLayout, SOLID, DECAL, corners, inRect } from '../src/systems/installations/layout.js';
import { buildAll } from '../src/systems/installations/sites/all.js';

const write = process.argv.includes('--write');
const app = await createNodeApp({ requireTerrain: true });
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const R = { geo: rd('research/geography.json'), air: rd('research/airfields.json'), ships: rd('research/us_ships.json') };
const t0 = performance.now();
const L = buildAll(createLayout(app), R);
const out = L.export({ title: 'Oahu installations as of 7 December 1941', generatedBy: 'tools/ins-check.mjs --write (from src/systems/installations/sites/*.js)',
  frame: 'world metres: +x east, +z south, origin Ford Island 21.3650 N 157.9600 W; headings degrees true',
  objectFields: 'id, site, kind (meaning), type (kit prototype), x, z, y (floor / deck level), y0 (foundation bottom), h (heading of the long axis), L, W, H, src (research id / map reading / interpolated), basis' });
const ms = performance.now() - t0;
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  FAIL  ' + m); } else console.log('  ok    ' + m); };
const pad = (s, n) => String(s).padEnd(n);

console.log(`layout built in ${ms.toFixed(0)} ms: ${out.objects.length} objects`);
console.log('\nSITES');
for (const s of out.sites) {
  const os = out.objects.filter((o) => o.site === s.id), by = {};
  for (const o of os) by[o.type] = (by[o.type] || 0) + 1;
  console.log(`  ${pad(s.id, 10)} ${pad(os.length, 5)} ${Object.entries(by).map(([k, v]) => `${k}:${v}`).join(' ')}`);
}
console.log('\nNOTES'); for (const n of L.notes) console.log('  ' + n);
console.log('\nWARNINGS'); for (const n of L.warnings) console.log('  ' + n);
console.log('\nKEY OBJECTS');
for (const o of out.objects) if (!/house|tent|_block_|quarters_|_shed_|ward/.test(o.id) && !DECAL.has(o.type)) console.log(`  ${pad(o.id, 32)} ${pad(o.type, 9)} x ${pad(o.x, 9)} z ${pad(o.z, 9)} y ${pad(o.y, 6)} h ${pad(o.h, 6)} ${o.L}x${o.W}x${o.H}${o.moved ? '  MOVED ' + o.moved : ''}`);
console.log('\nQUAYS'); for (const q of out.quays) console.log(`  ${pad(q.id, 6)} x ${pad(q.x, 8)} z ${pad(q.z, 8)} hdg ${pad(q.headingDeg, 6)} water:${app.height.isWater(q.x, q.z)} ${q.blocks.join(',')}`);
console.log('\nPARKING ROWS'); for (const p of out.parkingRows) console.log(`  ${pad(p.id, 34)} x ${pad(p.x, 9)} z ${pad(p.z, 9)} row ${pad(p.headingDeg, 4)} nose ${pad(p.aircraftHeadingDeg, 4)} n ${pad(p.count, 3)} len ${pad(p.length, 6)} shift ${p.shiftM}`);
console.log('\nRUNWAYS'); for (const r of out.runways) console.log(`  ${pad(r.id, 26)} ${pad(r.base, 16)} ${Math.hypot(r.x2 - r.x1, r.z2 - r.z1).toFixed(0)} x ${r.width} m  ${r.surface}`);
console.log('\nDRY DOCKS'); for (const d of out.dryDocks) console.log(`  ${d.id} x ${d.x} z ${d.z} hdg ${d.headingDeg} ${d.length}x${d.width} coping ${d.copingY} floor ${d.floorY} centre-is-water:${app.height.isWater(d.x, d.z)} depth ${app.height.at(d.x, d.z).toFixed(1)}`);

console.log('\nINVARIANTS');
ok(L.warnings.length === 0, `no layout warnings (${L.warnings.length})`);
// dry structures on land, level
let wet = 0, steep = 0;
for (const o of out.objects) if (SOLID.has(o.type)) { for (const c of [...corners(o.x, o.z, o.L, o.W, o.h), [o.x, o.z]]) if (app.height.isWater(c[0], c[1])) { wet++; console.log('    in water: ' + o.id); break; } if (o.y - o.y0 > 6) { steep++; console.log(`    steep ground under ${o.id}: plinth ${(o.y - o.y0).toFixed(1)} m`); } }
ok(wet === 0, 'no dry structure stands in water');
ok(steep <= 3, `plinths over 6 m: ${steep}`);
const ids = new Set(); let dup = 0; for (const o of out.objects) { if (ids.has(o.id)) { dup++; console.log('    duplicate id ' + o.id); } ids.add(o.id); }
ok(dup === 0, 'object ids unique');
const count = (re) => out.objects.filter((o) => re.test(o.id)).length;
ok(count(/^lower_tank_/) === 16, `Lower Tank Farm has 16 tanks (${count(/^lower_tank_/)})`);
ok(count(/^upper_tank_/) === 10, `Upper Tank Farm has 10 tanks (${count(/^upper_tank_/)})`);
ok(count(/^hickam_hangar_|^hickam_air_depot_hangar/) === 5, 'Hickam: five double hangars on the line');
ok(count(/^wheeler_hangar_/) === 4, 'Wheeler: four hangars');
ok(count(/^kaneohe_hangar_/) === 3, 'Kaneohe: three hangars');
ok(count(/^navy_yard_shop_/) === 12, 'Navy Yard: twelve shops');
for (const f of ['F-1', 'F-2', 'F-3', 'F-4', 'F-5', 'F-6', 'F-7', 'F-8', 'F-9', 'F-10', 'F-11', 'F-12', 'F-13']) if (!out.quays.find((q) => q.id === f)) ok(false, `berth ${f} exported`);
const qb = out.objects.filter((o) => o.type === 'quay');
ok(qb.length === 22, `22 mooring quay blocks (${qb.length})`);
const qdry = qb.filter((o) => !app.height.isWater(o.x, o.z)).map((o) => o.id);
console.log(`    quay blocks on (modern) land in the raster: ${qdry.join(', ') || 'none'}`);
ok(qdry.length <= 11, `mooring quays stand in the water, except ${qdry.length} that coincide with present-day piers / fill in the modern raster`);
const need = ['ford_island_nas', 'hickam_field', 'wheeler_field', 'ewa_mcas', 'kaneohe_nas', 'bellows_field', 'haleiwa_field', 'battleship_row', 'navy_yard', 'dry_dock_1', 'ten_ten_dock', 'submarine_base', 'hospital_point', 'fuel_farm_upper', 'fuel_farm_lower', 'harbor_entrance', 'aloha_tower', 'honolulu', 'fort_shafter', 'schofield_barracks'];
for (const id of need) if (!out.places.find((p) => p.id === id)) ok(false, `place ${id}`);
ok(need.every((id) => out.places.find((p) => p.id === id)), 'all 20 place entities present');
// parking: counts against the research, spots dry and clear of buildings
let spots = 0, bad = 0, researched = 0;
for (const b of R.air.bases) for (const a of b.aircraft) for (const p of a.parking || []) researched += (p.rows || 1) * p.perRow;
const solids = out.objects.filter((o) => SOLID.has(o.type));
for (const p of out.parkingRows) for (let i = 0; i < p.count; i++) { if (p.afloat) { spots++; continue; } const u = (i - (p.count - 1) / 2) * p.spacing, a = p.headingDeg * Math.PI / 180, x = p.x + Math.sin(a) * u, z = p.z - Math.cos(a) * u; spots++;
  if (app.height.isWater(x, z) || solids.some((o) => inRect(x, z, o, 3))) { bad++; console.log(`    bad parking spot in ${p.id}`); } }
const jr = R.air.bases.find((b) => b.id === 'john_rodgers_airport').aircraft.reduce((s, a) => s + (a.parking || []).reduce((q, p) => q + (p.rows || 1) * p.perRow, 0), 0);
ok(spots === researched - jr, `parking spots ${spots} = researched modelled places ${researched} minus John Rodgers (${jr}, not built)`);
ok(bad === 0, 'every parking spot is on dry ground and clear of buildings');
// decals: share of each lying over water (clipped at render time)
for (const o of out.objects) if (DECAL.has(o.type)) { const g = L.ground(o.x, o.z, o.L, o.W, o.h); if (g.wet > 0.02 || g.max - g.min > 25) console.log(`    decal ${pad(o.id, 24)} water ${(g.wet * 100).toFixed(0)}%  relief ${(g.max - g.min).toFixed(1)} m`); }
const json = JSON.stringify(out).replace(/\},\{"/g, '},\n{"');
const file = path.join(ROOT, 'data/installations.json');
if (write) { fs.writeFileSync(file, json); console.log(`\nwrote data/installations.json (${(json.length / 1024).toFixed(0)} kB)`); }
else ok(fs.existsSync(file) && fs.readFileSync(file, 'utf8') === json, 'data/installations.json is in sync with the site modules (run with --write to re-bake)');
console.log(fail ? `\n${fail} FAILURE(S)` : '\nall checks passed');
process.exit(fail ? 1 : 0);
