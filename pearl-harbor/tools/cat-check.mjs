#!/usr/bin/env node
// Ship catalogue check: builds every class of classes/ijn.js, us_combatants.js, us_auxiliaries.js with the kit's Builder (no WebGL),
// prints triangle / draw-call tables per LOD and asserts budgets, research dimensions, anchors and catalogue completeness.
//   node --import ./tools/node-three.mjs tools/cat-check.mjs [ijn|us_combatants|us_auxiliaries] [--quiet]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Builder, makeHull, COMPONENTS, ATLAS, resolvePalette, lin } from '../src/systems/ships/kit.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2), only = args.find((a) => !a.startsWith('--')), quiet = args.includes('--quiet');
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log(`  FAIL  ${msg}`); } else if (!quiet) console.log(`  ok    ${msg}`); };
const pad = (s, w) => String(s).padEnd(w), num = (v, w) => String(v).padStart(w);

/** the kit's buildLod without materials / textures: { triangles, calls, anchors, bbox, nan } */
export function buildRaw(spec, lod) {
  const pal = resolvePalette(spec.palette || 'us_ms1', spec.paint);
  if (pal.upperFrom == null) { let y = 0; for (const p of spec.parts) if (p.kind === 'funnel') y = Math.max(y, (p.at[1] ?? 0) + p.height); pal.upperFrom = spec.paintBreak ?? (y || 1e9); }
  for (const k in pal) if (typeof pal[k] === 'number' && k !== 'upperFrom') pal[k] = lin(pal[k]);
  const hull = makeHull(spec.hull), b = new Builder(lod); b.atlas = ATLAS;
  const anchors = { bow: null, stern: null, bridge: null, funnels: [], turrets: [], aa: [], decks: [], boats: [], catapults: [], mooring: [], masts: [], flags: [], searchlights: [], cranes: [] };
  const frags = new Map(), walk = { decks: [], obstacles: [] };
  const ctx = {
    b, lod, spec, hull, pal, anchors, collect: true, paint: (y) => (y >= pal.upperFrom ? pal.upper : pal.hull),
    anchor: (kind, v) => { if (Array.isArray(anchors[kind])) anchors[kind].push(v); else anchors[kind] = v; },
    obstacle: (r) => walk.obstacles.push(r), deck: (r) => walk.decks.push(r),
    frag: (key, fn) => { let f = frags.get(key); if (!f) { f = b.capture(fn); frags.set(key, f); } return f; },
    deckY: (z) => hull.deckY(z), pos: (at) => [at[0], at[1] == null ? hull.deckY(at[2]) : at[1], at[2]],
  };
  hull.build(b, pal);
  if (spec.hull.portholes) hull.portholes(b, pal, spec.hull.portholes);
  for (const item of spec.parts) {
    if (!item) continue;
    if (item.lod != null && lod > item.lod) continue;
    const fn = typeof item.kind === 'function' ? item.kind : COMPONENTS[item.kind];
    if (!fn) throw new Error(`unknown component kind "${item.kind}" in ${spec.name}`);
    if (item.part) b.part(item.part, () => fn(ctx, item), item.pivot || (item.at ? ctx.pos(item.at) : null)); else fn(ctx, item);
  }
  const geoms = b.geometries();
  let tris = 0, nan = 0; const bb = [1e9, 1e9, 1e9, -1e9, -1e9, -1e9];
  for (const k in geoms) {
    tris += geoms[k].userData.triangles;
    const p = geoms[k].attributes.position.array;
    for (let i = 0; i < p.length; i += 3) { if (!(Number.isFinite(p[i]) && Number.isFinite(p[i + 1]) && Number.isFinite(p[i + 2]))) { nan++; continue; } for (let a = 0; a < 3; a++) { bb[a] = Math.min(bb[a], p[i + a]); bb[3 + a] = Math.max(bb[3 + a], p[i + a]); } }
    const nr = geoms[k].attributes.normal && geoms[k].attributes.normal.array; if (nr) for (let i = 0; i < nr.length; i++) if (!Number.isFinite(nr[i])) nan++;
  }
  return { triangles: tris, calls: Object.keys(geoms).length, anchors, bbox: bb, nan, hull, walk };
}

const budgetFor = (type, L) => (L < 40 ? { hero: 2000, calls: 5, heroLod: 1, label: 'small' } : (['CV', 'BB', 'CA', 'CL'].includes(type) || L >= 120) ? { hero: 45000, calls: 8, heroLod: 0, label: 'capital' } : { hero: 15000, calls: 5, heroLod: 0, label: 'dd' });

async function checkFile(file, idsName, specName, research) {
  const full = path.join(ROOT, 'src/systems/ships/classes', file);
  if (!fs.existsSync(full)) { console.log(`\n${file}: not present - skipped`); return null; }
  const mod = await import(full);
  const ids = mod[idsName] || mod.ids, specOf = mod[specName] || mod.spec, SHIPS = mod.SHIPS;
  console.log(`\n=== ${file}: ${ids.length} ships, ${new Set(ids.map((i) => SHIPS[i].classId)).size} classes ===`);
  ok(Array.isArray(ids) && typeof specOf === 'function' && SHIPS && typeof SHIPS === 'object', `${file} exports an ids list, a spec(id) function and SHIPS`);
  for (const id of ids) ok(SHIPS[id] && typeof SHIPS[id].classId === 'string' && SHIPS[id].options, `SHIPS.${id} = { classId, options }`);
  console.log(`${pad('spec key', 26)} ${pad('ships', 6)} ${pad('L x B (m)', 14)} ${pad('hero', 12)} ${pad('mid', 11)} ${pad('far', 9)} mast  budget`);
  const seen = new Map(), out = {};
  for (const id of ids) {
    const spec = specOf(id), key = spec.key || spec.name;
    if (seen.has(key)) { seen.get(key).push(id); continue; }
    seen.set(key, [id]);
  }
  for (const [key, list] of seen) {
    const id = list[0], spec = specOf(id), opt = SHIPS[id].options;
    let r;
    try { r = [0, 1, 2].map((l) => buildRaw(spec, l)); } catch (e) { failures++; console.log(`  FAIL  ${key}: build threw ${e.stack.split('\n').slice(0, 3).join(' | ')}`); continue; }
    const L = r[2].hull.length, B = r[2].hull.halfBeam * 2, bud = budgetFor(opt.type, L), h = r[opt.heroLod != null ? opt.heroLod : bud.heroLod];
    const pass = h.triangles <= bud.hero && h.calls <= bud.calls && r[2].triangles <= 600 && r[2].calls === 1 && !r.some((x) => x.nan);
    console.log(`${pad(key, 26)} ${pad(list.length, 6)} ${pad(L.toFixed(1) + ' x ' + B.toFixed(1), 14)} ${pad(r[0].triangles + '/' + r[0].calls, 12)} ${pad(r[1].triangles + '/' + r[1].calls, 11)} ${pad(r[2].triangles + '/' + r[2].calls, 9)} ${num(r[0].bbox[4].toFixed(0), 4)}  ${bud.label}${(opt.heroLod != null ? opt.heroLod : bud.heroLod) ? '(mid=hero)' : ''} ${pass ? 'ok' : 'OVER'}`);
    if (!pass) { failures++; console.log(`  FAIL  ${key}: hero ${h.triangles}/${h.calls} (budget ${bud.hero}/${bud.calls}), far ${r[2].triangles}/${r[2].calls} (600/1), nan ${r.map((x) => x.nan)}`); }
    // r5: the Type A midgets are hero subjects (fs_midget, fs_ward_*, fb_curtiss, fb_ram) and carry heroLod 0 (ships README); the
    // budget above is then checked on the level actually shown (r[opt.heroLod]).
    if (L < 40) ok(opt.type === 'SSm' ? opt.heroLod === 0 : opt.heroLod === 1, `${key}: small craft carries options.heroLod = ${opt.type === 'SSm' ? '0 (midget: hero subject)' : 1}`);
    ok(Math.abs(r[0].bbox[2] + L / 2) < 6 && Math.abs(r[0].bbox[5] - L / 2) < 12, `${key}: geometry spans the hull length (z ${r[0].bbox[2].toFixed(1)} .. ${r[0].bbox[5].toFixed(1)})`);
    for (const sid of list) out[sid] = { key, L, B, anchors: r[2].anchors, type: opt.type };
    // research dimensions
    for (const sid of list) {
      const rs = research[sid]; if (!rs || SHIPS[sid].options.standIn) continue;
      ok(Math.abs(L - rs.lengthM) / rs.lengthM < 0.05, `${sid}: length ${L.toFixed(1)} m vs research ${rs.lengthM}`);
      ok(Math.abs(B - rs.beamM) / rs.beamM < 0.12, `${sid}: beam ${B.toFixed(1)} m vs research ${rs.beamM}`);
    }
  }
  return { mod, out, ids, SHIPS };
}

if (path.resolve(process.argv[1] || '') !== fileURLToPath(import.meta.url)) await new Promise(() => {});      // imported as a module: only buildRaw is wanted
const kb = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/kido_butai.json'), 'utf8'));
const us = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/us_ships.json'), 'utf8'));
const kbShips = Object.fromEntries(kb.ships.map((s) => [s.id, s])), usShips = Object.fromEntries(us.ships.map((s) => [s.id, s]));
for (const m of kb.submarines.mothers) kbShips[m.id] = m;

if (!only || only === 'ijn') {
  const r = await checkFile('ijn.js', 'IJN_SHIPS', 'ijnSpec', kbShips);
  if (r) {
    for (const s of kb.ships) ok(!!r.SHIPS[s.id], `research ship ${s.id} is in the IJN catalogue`);
    for (const m of kb.submarines.mothers) ok(!!r.SHIPS[m.id] && !!r.SHIPS[m.midget], `mother boat ${m.id} and midget ${m.midget} are in the catalogue`);
    console.log('\ncarrier        deck L x W     y     spots  island side  funnel mouths (x,y,z)            takeoff run (m)');
    for (const id of ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku']) {
      const a = r.out[id].anchors, fd = a.flightDeck, rs = kbShips[id];
      console.log(`${pad(id, 14)} ${pad((fd.zMax - fd.zMin).toFixed(1) + ' x ' + (fd.xMax - fd.xMin).toFixed(1), 14)} ${fd.y.toFixed(1)}  ${num(a.deckSpots.length, 5)}  ${pad(a.island[0] > 0 ? 'starboard' : 'port', 11)}  ${pad(a.funnels.map((f) => f.map((v) => v.toFixed(0)).join(',')).join('  '), 32)} ${(a.takeoffRun.start[2] - a.takeoffRun.end[2]).toFixed(0)}`);
      ok(a.deckSpots.length >= 40, `${id}: ${a.deckSpots.length} deck spots (>= 40)`);
      ok(a.deckSpots.every((p) => p.length === 4 && p[0] >= fd.xMin + 5 && p[0] <= fd.xMax - 5 && p[2] <= fd.zMax - 6 && p[2] >= fd.zMin + (fd.zMax - fd.zMin) / 3 - 0.5 && p[1] === fd.y), `${id}: all spots lie on the after two thirds of the flight deck`);
      ok((a.island[0] > 0 ? 'starboard' : 'port') === rs.islandSide, `${id}: island on the ${rs.islandSide} side`);
      ok(a.funnels.length >= 1 && a.funnels.every((f) => f[0] > 0 && f[1] < fd.y), `${id}: funnels discharge to starboard below the flight deck`);
      ok(Math.abs((fd.xMax - fd.xMin) - rs.flightDeckM.width) < 0.6 && Math.abs((fd.zMax - fd.zMin) - rs.flightDeckM.length) < 14, `${id}: flight deck ${rs.flightDeckM.length} x ${rs.flightDeckM.width} m (flat part ${(fd.zMax - fd.zMin).toFixed(0)} m + round-downs)`);
      ok(a.takeoffRun && a.takeoffRun.start[2] > a.takeoffRun.end[2], `${id}: take-off run points forward`);
    }
  }
}
const usSeen = new Set();
for (const [file, idsName, specName] of [['us_combatants.js', 'US_COMBATANTS', 'usCombatantSpec'], ['us_auxiliaries.js', 'US_AUXILIARIES', 'usAuxiliarySpec']]) {
  if (only && only !== file.replace('.js', '')) continue;
  const r = await checkFile(file, idsName, specName, usShips);
  if (!r) continue;
  for (const id of r.ids) usSeen.add(id);
  for (const id of r.ids) { const rs = usShips[id], o = r.SHIPS[id].options; if (rs && o.hull) ok(o.hull === rs.hull, `${id}: hull number ${o.hull} = research ${rs.hull}`); }
}
if (!only) {
  let bbIds = [];
  try { bbIds = (await import(path.join(ROOT, 'src/systems/ships/classes/us_battleships.js'))).US_BATTLESHIPS; } catch { /* optional */ }
  const missing = us.ships.map((s) => s.id).filter((id) => !usSeen.has(id) && !bbIds.includes(id));
  ok(missing.length === 0, `every US ship of research/us_ships.json has a class (${us.ships.length} ships; missing: ${missing.join(', ') || 'none'})`);
}
console.log(failures ? `\n${failures} FAILURE(S)` : '\nall checks passed');
process.exit(failures ? 1 : 0);
