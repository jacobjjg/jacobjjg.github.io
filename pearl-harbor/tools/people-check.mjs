#!/usr/bin/env node
// People system checks (renderer-free):   node --import ./tools/node-three.mjs tools/people-check.mjs [--quiet] [--dump file.json]
//   * every group builds; every timeline is continuous (no time gaps, no position jumps, sane speeds)
//   * positions are where they are meant to be: deck figures over the ship's deck rectangles (or on the hull while she
//     capsizes), land figures on dry land outside buildings, swimmers and boats in water
//   * counts against research/people.json; at least 20 staged vignettes; evaluation cost for a full 4,000-figure frame
import fs from 'node:fs';
import { createNodeApp } from './node-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { createFleet } from '../src/systems/ships/fleet.js';
import { createPopulation } from '../src/systems/people/vignettes.js';
import { evalPerson, makeOut, validateGroup, deckOf } from '../src/systems/people/behaviours.js';
import { CLIP_LIST, CLIPS, bakePoseTexture, NCLIPS } from '../src/systems/people/crowd_clips.js';
import * as THREE from 'three';

const quiet = process.argv.includes('--quiet'), dumpAt = process.argv.indexOf('--dump');
const app = await createNodeApp({ requireTerrain: true });
let fleet = null;
try { fleet = await createFleet(app); } catch (e) { console.log('ships system not available:', e.message); }
try { const inst = await app.loadJSON('data/installations.json'); for (const p of inst.places || []) if (!app.registry.has(p.id)) app.registry.addPoint(p.id, p.name, p.x, p.y || 0, p.z); } catch (e) { console.log('no installations.json'); }
const t00 = performance.now();
const pop = await createPopulation(app);
const fails = [], warn = [];
const assert = (ok, msg) => { if (!ok) fails.push(msg); };

const tex = bakePoseTexture();
console.log(`clips ${NCLIPS}, pose texture ${tex.width} x ${tex.height}; groups ${pop.groups.length} (${pop.groups.filter((g) => g.kind === 'vignette').length} vignettes), shells in ${(performance.now() - t00).toFixed(0)} ms`);
for (const c of ['idle', 'attention', 'salute', 'look_up', 'point_sky', 'walk', 'run', 'crouch', 'prone', 'climb', 'fall', 'swim', 'tread', 'gunner', 'carry_box', 'wave_cap', 'cheer', 'sit', 'row_l', 'lie_dead']) assert(CLIPS[c], 'missing clip ' + c);

const O = makeOut(), v3 = new THREE.Vector3(), rows = [], dump = [];
const FEET_SKIP = new Set(['climb', 'jump', 'dive', 'fall', 'sit', 'operate', 'sit_phone', 'hand_over_hand']); let feetWarn = 0; const feetTally = {};
let nPeople = 0, nSegs = 0, tb = 0, maxBuild = 0;
const tot = { deckOk: 0, deckOff: 0, hull: 0, landOk: 0, landWet: 0, landBlocked: 0, waterOk: 0, waterDry: 0, air: 0, boat: 0, feetOk: 0, feetOff: 0 };
for (const G of pop.groups) {
  const b0 = performance.now(); pop.ensureBuilt(G); const ms = performance.now() - b0; tb += ms; maxBuild = Math.max(maxBuild, ms);
  const bad = validateGroup(G); for (const m of bad.slice(0, 5)) fails.push(m); if (bad.length > 5) fails.push(`${G.id}: ${bad.length - 5} more`);
  const D = G.entity ? deckOf(G.entity) : null, c = { deckOk: 0, deckOff: 0, hull: 0, landOk: 0, landWet: 0, landBlocked: 0, waterOk: 0, waterDry: 0, air: 0, boat: 0 };
  let segs = 0, tMin = 1e12, tMax = -1e12;
  for (const p of G.people) {
    segs += p.segs.length; tMin = Math.min(tMin, p.segs[0].t0); tMax = Math.max(tMax, p.segs[p.segs.length - 1].t1);
    assert(p.segs[0].t0 >= G.t0 - 1 && p.segs[p.segs.length - 1].t1 <= G.t1 + 1, `${G.id}: timeline outside the group window (${fmtClock(p.segs[0].t0, true)} - ${fmtClock(p.segs[p.segs.length - 1].t1, true)})`);
    for (const s of p.segs) {
      const clip = CLIP_LIST[s.c];
      for (const u of [0.02, 0.5, 0.98]) {
        const t = s.t0 + (s.t1 - s.t0) * u;
        G.prepare(t); p.cur = 0;
        if (!evalPerson(p, t, G, O)) { fails.push(`${G.id}: evalPerson false inside a segment`); continue; }
        if (![O.x, O.y, O.z, O.qw, O.pA].every(Number.isFinite)) { fails.push(`${G.id}: non-finite evaluation`); continue; }
        if (s.f0 !== s.f1) { c.air++; continue; }
        if (s.f0 >= 2) { c.boat++; if (!app.height.isWater(O.x, O.z) && app.height.at(O.x, O.z) > 0.3) { c.waterDry++; if (!quiet && c.waterDry < 3) warn.push(`${G.id}: boat on land at ${O.x.toFixed(0)},${O.z.toFixed(0)} ${fmtClock(t, true)}`); } continue; }
        if (s.f0 === 1) {
          const lx = s.x0 + (s.x1 - s.x0) * u, ly = s.y0 + (s.y1 - s.y0) * u, lz = s.z0 + (s.z1 - s.z0) * u;
          if (ly < D.mainY - 3 || (['climb', 'walk', 'slide', 'crouch'].includes(clip.name) && Math.abs(lx) > D.edgeX(lz, Math.sign(lx)) - 0.7 && p.role === 'abandon')) c.hull++; else if (D.contains(lx, lz, 1.6)) c.deckOk++; else { c.deckOff++; if (!quiet && c.deckOff < 3) warn.push(`${G.id}: off deck at local ${lx.toFixed(1)},${ly.toFixed(1)},${lz.toFixed(1)} (${clip.name})`); }
          continue;
        }
        const wet = app.height.isWater(O.x, O.z) || app.height.at(O.x, O.z) < 0.05;
        if (clip.water) { if (wet) c.waterOk++; else { c.waterDry++; if (!quiet && c.waterDry < 3) warn.push(`${G.id}: ${clip.name} on land at ${O.x.toFixed(0)},${O.z.toFixed(0)}`); } }
        else if (wet && s.f0 === 0 && !(app.height.isWater(s.x1, s.z1) || app.height.at(s.x1, s.z1) < 0.05)) c.wade = (c.wade || 0) + 1;      // wading ashore
        else if (wet) { c.landWet++; if (!quiet && c.landWet < 3) warn.push(`${G.id}: ${clip.name} in water at ${O.x.toFixed(0)},${O.z.toFixed(0)} ${fmtClock(t, true)}`); }
        else if (pop.X.blocked && pop.X.blocked(O.x, O.z)) c.landBlocked++; else c.landOk++;
        // feet on the 1941 ground (app.height is the corrected field: restored quays, dry-dock basins, the 1941 shoreline)
        if (!wet && !clip.water && s.k === 1 && !s.arc && !FEET_SKIP.has(clip.name) && !(clip.name === 'lie_wounded' && (s.x0 !== s.x1 || s.z0 !== s.z1))) {   // (a casualty moving is carried on a litter)
          const e = O.y - Math.max(0, app.height.at(O.x, O.z));
          if (e < -0.08 || e > 0.3) { c.feetOff = (c.feetOff || 0) + 1; { const k = `${G.id} ${clip.name} ${s.x0 === s.x1 && s.z0 === s.z1 ? 'still' : 'moving'} g${s.g} ${e < 0 ? 'sunk' : 'float'}`; feetTally[k] = (feetTally[k] || 0) + 1; } if (!quiet && feetWarn++ < 6) warn.push(`${G.id}: feet ${e.toFixed(2)} m off the ground (${clip.name}) at ${O.x.toFixed(0)},${O.z.toFixed(0)} ${fmtClock(t, true)}`); } else c.feetOk = (c.feetOk || 0) + 1;
        }
      }
    }
    if (dumpAt > 0) dump.push({ g: G.id, k: G.kind, f: p.segs.map((s) => [Math.round(s.t0), s.f0, s.f1, +s.x0.toFixed(1), +s.z0.toFixed(1), +s.x1.toFixed(1), +s.z1.toFixed(1), CLIP_LIST[s.c].water ? 1 : 0]) });
  }
  if (dumpAt > 0 && G.entity) dump.push({ g: G.id, ship: [0, 1].map((k) => G.entity.localToWorld(G.t0, [0, 0, (k ? 0.5 : -0.5) * G.entity.length], v3).toArray().map((v) => +v.toFixed(1))) });
  if (dumpAt > 0) for (const b of G.boats) dump.push({ g: G.id, boat: b.knots.map((k) => [Math.round(k[0]), +k[1].toFixed(1), +k[2].toFixed(1)]) });
  for (const b of G.boats) for (const k of b.knots) if (!app.height.isWater(k[1], k[2])) { c.waterDry++; warn.push(`${G.id}: boat knot on land ${k[1].toFixed(0)},${k[2].toFixed(0)}`); }
  for (const k in c) tot[k] += c[k];
  nPeople += G.people.length; nSegs += segs;
  rows.push({ id: G.id, kind: G.kind, n: G.people.length, segs, boats: G.boats.length, t0: G.people.length ? fmtClock(tMin, true) : '-', t1: G.people.length ? fmtClock(tMax, true) : '-', ms: ms.toFixed(1), ...c });
}
if (!quiet) {
  console.log('\nid'.padEnd(52) + 'kind      n  segs boats  first     last      ms   deck  off hull  land  wet blkd water  dry  air');
  for (const r of rows.filter((r) => r.kind === 'vignette' || r.kind === 'base' || r.kind === 'town' || r.kind === 'carrier' || ['amb_arizona', 'amb_oklahoma', 'amb_utah', 'amb_nevada', 'amb_west_virginia', 'amb_helena', 'amb_ward', 'amb_monaghan'].includes(r.id)))
    console.log(r.id.padEnd(50) + r.kind.padEnd(9) + String(r.n).padStart(4) + String(r.segs).padStart(6) + String(r.boats).padStart(4) + '   ' + r.t0 + '  ' + r.t1 + String(r.ms).padStart(7) + [r.deckOk, r.deckOff, r.hull, r.landOk, r.landWet, r.landBlocked, r.waterOk, r.waterDry, r.air].map((v) => String(v).padStart(6)).join(''));
}
const kinds = {}; for (const r of rows) { const k = (kinds[r.kind] = kinds[r.kind] || { groups: 0, people: 0 }); k.groups++; k.people += r.n; }
console.log('\nby kind:', JSON.stringify(kinds));
console.log(`people ${nPeople}, segments ${nSegs}, build ${tb.toFixed(0)} ms total, worst group ${maxBuild.toFixed(1)} ms`);
console.log('samples:', JSON.stringify(tot));
for (const w of [...warn.slice(0, 30), ...pop.warnings]) console.log('  warn:', w);

// ---- counts against the research -------------------------------------------------------------------------------
const staged = pop.vignettes.filter((v) => v.staged), present = pop.vignettes.filter((v) => v.present);
console.log(`\nvignettes: ${pop.vignettes.length} listed, ${staged.length} staged, ${present.length} present with the systems available here`);
if (!quiet) console.log('vignette'.padEnd(46) + 'research n   drawn   window');
for (const v of present) {
  const n = v.group.people.length, rn = v.research.count;
  if (!quiet) console.log(v.id.padEnd(46) + String(rn == null ? '-' : rn).padStart(8) + String(n).padStart(9) + `   ${v.t0} - ${v.t1}` + (v.standIn ? '  (stand-in deck)' : ''));
  assert(n > 0 || v.directives.some((d) => d.gen === 'operators'), `vignette ${v.id}: nobody generated`);
  if (rn != null && rn <= 40 && !['solace_boats_and_stretcher_parties', 'welch_and_taylor_drive_to_haleiwa' /* 2 pilots + the Haleiwa ground crew */].includes(v.id) && !v.directives.some((d) => d.gen === 'operators')) assert(Math.abs(n - rn) <= Math.max(3, rn * 0.5), `vignette ${v.id}: ${n} figures for a researched count of ${rn}`);
  const rt = T(v.research.t), re = v.research.tEnd ? T(v.research.tEnd) + (T(v.research.tEnd) < rt ? 86400 : 0) : rt + 6 * 3600;
  assert(T(v.t0) <= re + 60 && T(v.t1) >= rt - 300 && T(v.t0) >= rt - 20 * 60, `vignette ${v.id}: staged window ${v.t0}-${v.t1} does not match the researched ${v.research.t}-${v.research.tEnd}`);
}
assert(pop.vignettes.length === 88, `expected the 88 research vignettes, got ${pop.vignettes.length}`);
assert(staged.length >= 20, `only ${staged.length} staged vignettes`);
if (fleet) assert(present.length >= 20, `only ${present.length} vignettes present`);
for (const v of staged.filter((v) => !v.present && !v.ambient)) console.log(`  not present: ${v.id} (${v.skipped})`);
const off = tot.deckOff / Math.max(1, tot.deckOk + tot.deckOff), wet = tot.landWet / Math.max(1, tot.landOk + tot.landWet), dry = tot.waterDry / Math.max(1, tot.waterOk + tot.waterDry);
console.log(`off-deck ${(off * 100).toFixed(2)} %   land-in-water ${(wet * 100).toFixed(2)} %   swimmer-on-land ${(dry * 100).toFixed(2)} %   inside-building ${(100 * tot.landBlocked / Math.max(1, tot.landOk)).toFixed(2)} %`);
assert(off < 0.02, `too many deck figures off the deck: ${(off * 100).toFixed(1)} %`);
const feet = tot.feetOff / Math.max(1, tot.feetOk + tot.feetOff);
if (!quiet) for (const [k, n] of Object.entries(feetTally).sort((a, b) => b[1] - a[1]).slice(0, 14)) console.log('  feet off:', n, k);
console.log(`feet on the 1941 ground: ${tot.feetOk} samples ok, ${tot.feetOff} off by more than -0.08 / +0.3 m (${(feet * 100).toFixed(2)} %)`);
assert(feet < 0.005, `feet off the ground in ${(feet * 100).toFixed(2)} % of the land samples`);
assert(wet < 0.01, `too many land figures in the water: ${(wet * 100).toFixed(1)} %`);
assert(dry < 0.02, `too many swimmers / boats on land: ${(dry * 100).toFixed(1)} %`);

// ---- named checks ----------------------------------------------------------------------------------------------
if (fleet) {
  const ok = pop.byId.get('vig_oklahoma_capsizes_men_walk_the_hull');
  if (ok) { // men on the upturned hull at 08:20 are above water
    const t = T('08:20'); ok.prepare(t); let up = 0, n = 0, wetN = 0;
    for (const p of ok.people) { p.cur = 0; if (!evalPerson(p, t, ok, O)) continue; n++; if (O.seg.f0 === 1 && O.y > 0.2) up++; if (O.water) wetN++; }
    console.log(`Oklahoma 08:20: ${n} figures, ${up} on the hull above water, ${wetN} in the water`);
    assert(up >= 20, 'nobody on Oklahoma\'s upturned hull at 08:20');
  }
  const nb = pop.byId.get('vig_nevada_band_national_anthem');
  if (nb) { const t = T('08:00:40'); nb.prepare(t); let play = 0; for (const p of nb.people) { p.cur = 0; if (evalPerson(p, t, nb, O) && O.cA === CLIPS.play.id) play++; } console.log(`Nevada band 08:00:40: ${play} playing`); assert(play === 23, `Nevada band: ${play} playing at 08:00:40, expected 23`); }
  // polish-round scenarios: Bennion carried on a litter by Miller and White; Vestal's men blown overboard and climbing back; new clips
  for (const c of ['phone', 'sit_phone', 'direct']) assert(CLIPS[c], 'missing clip ' + c);
  const at = (G, ts) => { const t = T(ts), n = {}, by = {}; G.prepare(t); for (const p of G.people) { p.cur = 0; if (!evalPerson(p, t, G, O)) continue; const c = CLIP_LIST[O.cA].name; n[c] = (n[c] || 0) + 1; if (p.name) by[p.name] = { clip: c, y: O.y, ly: O.ly, water: O.water }; } return { n, by }; };
  const gb = pop.byId.get('vig_west_virginia_captain_bennion');
  if (gb) {
    const a = at(gb, '08:10:23'), b = at(gb, '08:20:00'), cb = a.by['Mervyn S. Bennion'], cm = a.by['Doris Miller'];
    console.log(`Bennion 08:10:23: ${cb && cb.clip} ${(cb ? cb.ly - cm.ly : 0).toFixed(2)} m above the bearers' deck, Miller ${cm && cm.clip}; 08:20: ${b.by['Mervyn S. Bennion'] && b.by['Mervyn S. Bennion'].clip}, Miller on stage here: ${!!b.by['Doris Miller']}`);
    assert(cb && cb.clip === 'lie_wounded' && cm && cm.clip === 'stretcher_front' && Math.abs(cb.ly - cm.ly - 0.7) < 0.05, 'Bennion is not carried on the litter at 08:10:23');
    assert(b.by['Mervyn S. Bennion'] && !b.by['Doris Miller'], 'Bennion vignette: wrong cast at 08:20');
    const gm = pop.byId.get('vig_west_virginia_doris_miller'); if (gm) { const m = at(gm, '08:15:00').by['Doris Miller']; assert(m && m.clip === 'gunner', 'Miller is not at the machine gun at 08:15'); }
  }
  const gv = pop.byId.get('vig_vestal_cassin_young_swims_back');
  if (gv) {
    const a = at(gv, '08:06:40'), b = at(gv, '08:12:00'), wet = (a.n.tread || 0) + (a.n.swim || 0) + (a.n.cling || 0), wet2 = (b.n.tread || 0) + (b.n.swim || 0) + (b.n.cling || 0), y = b.by['Cassin Young'];
    console.log(`Vestal 08:06:40: ${wet} in the water; 08:12:00: ${wet2} in the water, Young ${y && y.clip}`);
    assert(wet >= 12 && wet2 <= 8 && y && y.clip === 'direct', 'Vestal: overboard / swim-back staging is off');
  }
}

// ---- reactions: a fake impact beside a flight line makes standing men duck and runners sprint crouched ------------
{
  const { collectEvents } = await import('../src/systems/people/behaviours.js');
  const g = pop.byId.get('amb_hickam_field');
  if (g && g.people.length) {
    const t = T('07:50'), c = g.getCenter(t), plan = { impacts: [{ t, pos: [c.x, 0, c.z], size: 2 }], strafes: [] };
    let ref = null; g.prepare(t); for (const p of g.people) { p.cur = 0; if (evalPerson(p, t, g, O)) { ref = [O.x, O.z]; break; } }
    plan.impacts[0].pos = [ref[0], 0, ref[1]];
    const saved = g.events; g.events = collectEvents(plan, g, g.t0, g.t1);
    let before = 0, during = 0, after = 0; const duck = new Set([CLIPS.crouch.id, CLIPS.prone.id, CLIPS.sprint_crouch.id]);
    for (const [dt, k] of [[-1, 0], [2.5, 1], [40, 2]]) { g.prepare(t + dt); for (const p of g.people) { p.cur = 0; if (evalPerson(p, t + dt, g, O) && duck.has(O.cA)) { if (k === 0) before++; else if (k === 1) during++; else after++; } } }
    console.log(`reaction test (fake impact at Hickam 07:50): ducking before ${before}, 2.5 s after ${during}, 40 s after ${after} (events ${g.events.length})`);
    assert(g.events.length === 1 && during > before && after <= before + 1, 'people near an impact do not duck / recover');
    g.events = saved;
  }
}

// ---- evaluation cost -------------------------------------------------------------------------------------------
{
  const t = T('08:03'), list = pop.groups.filter((g) => g.isActive(t) && g.people.length).slice(); let n = 0; const use = [];
  for (const g of list) { if (n >= 4000) break; use.push(g); n += g.people.length; }
  // Load-robust cost check.  The shared test machine is often heavily loaded (load average 10-20 on 4 cores), so wall-clock
  // milliseconds measure the load as much as the code.  Each frame is timed next to a fixed calibration workload (float
  // maths and property reads, like evalPerson) and the assertion is on the median RATIO of the two, which machine load
  // scales alike; the operation count (segment look-ups per frame) is asserted exactly, and the absolute best frame only
  // against a generous ceiling that catches a gross regression.
  const calib = new Float64Array(4096); for (let i = 0; i < calib.length; i++) calib[i] = (i * 0.618) % 1;
  const calibrate = () => { let acc = 0; const objs = use[0].people; for (let r = 0; r < 60; r++) for (let i = 0; i < calib.length; i++) { const v = calib[i], q = objs[i % objs.length]; acc += Math.sqrt(v * v + q.seed) * Math.sin(v * 3.1 + r) + q.scale; } return acc; };
  const N = 31, each = [], ratio = [], cal = []; let vis = 0, sink = 0, ops = 0;
  for (let k = 0; k < N; k++) {
    const c0 = performance.now(); sink += calibrate(); const c1 = performance.now();
    for (const g of use) { g.prepare(t + k * 0.033); for (const p of g.people) { ops++; if (evalPerson(p, t + k * 0.033, g, O)) vis++; } }
    const c2 = performance.now(); each.push(c2 - c1); cal.push(c1 - c0); ratio.push((c2 - c1) / Math.max(1e-3, c1 - c0));
  }
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  const best = Math.min(...each), mR = med(ratio);
  console.log(`\nevaluation: ${n} people in ${use.length} groups at 08:03 -> best ${best.toFixed(2)} ms / frame, median ${med(each).toFixed(2)} ms (${(vis / N) | 0} active, ${ops / N} evaluations per frame); calibration median ${med(cal).toFixed(2)} ms, cost ratio ${mR.toFixed(2)}`); void sink;
  assert(ops / N === n, `evaluation: ${ops / N} evaluations per frame for ${n} people`);
  assert(mR < 1.6 * Math.max(1, n / 4000), `evaluation too slow: ${mR.toFixed(2)} x the calibration workload (median of ${N} frames; about 0.5 measured)`);
  assert(best < 8 * Math.max(1, n / 4000), `evaluation grossly slow: best frame ${best.toFixed(2)} ms`);
  // statelessness: same t reached directly or after other times
  const g = use[0], p = g.people[0]; g.prepare(t); p.cur = 0; evalPerson(p, t, g, O); const a = [O.x, O.y, O.z, O.pA];
  g.prepare(t + 500); evalPerson(p, t + 500, g, O); g.prepare(t - 300); evalPerson(p, t - 300, g, O); g.prepare(t); evalPerson(p, t, g, O);
  assert(a.every((v, i) => v === [O.x, O.y, O.z, O.pA][i]), 'evaluation depends on history');
}
if (dumpAt > 0) fs.writeFileSync(process.argv[dumpAt + 1], JSON.stringify(dump));
if (fails.length) { console.log(`\nFAILED (${fails.length})`); for (const f of fails.slice(0, 40)) console.log('  ' + f); process.exit(1); }
console.log('\nOK');
