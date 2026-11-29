#!/usr/bin/env node
// First-wave check: builds fleetops + wave1 in node (real terrain, the ships fleet, the installations' places) and audits it
// against the research files.  Prints the tables; exit code 1 when an assertion fails.
//
//   node --import ./tools/node-three.mjs tools/wave1-check.mjs [--quick] [--dump FILE] [--flight ID] [--problems N]
//     --quick     skip the per-second terrain / envelope sweep       --dump FILE   sampled tracks + ordnance as JSON for tools/w1-plot.py
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { buildPlan } from '../src/systems/battle/index.js';
import { validatePlan, formatReport } from '../src/systems/battle/validate.js';
import { maxSpeed, perfOf } from '../src/systems/battle/perf.js';
import { fmtClock, T } from '../src/core/timeutil.js';

const args = process.argv.slice(2), flag = (k) => args.includes(`--${k}`), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const clock = (t) => (t == null || !Number.isFinite(t) ? '   --   ' : fmtClock(t, true));
const pad = (s, n) => String(s).padEnd(n), num = (v, n, d = 0) => (Number.isFinite(v) ? v.toFixed(d) : '-').padStart(n);
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log(`  FAIL  ${msg}`); } else console.log(`  ok    ${msg}`); return cond; };

const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/wave1.json'), 'utf8'));
const KB = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/kido_butai.json'), 'utf8'));
const app = await createNodeApp({ requireTerrain: true });
const fleet = await createFleet(app);
app._systems.set('ships', { fleet, hits: fleet.hits, fires: [], aaSites: [], getShip: (id) => fleet.getShip(id) });      // hits only: the plan is audited alone
const inst = await app.loadJSON('data/installations.json');
for (const p of inst.places) if (!app.registry.get(p.id)) app.registry.addPlace(p.id, p.name, p.lat, p.lon, p.y || 0);

const t0 = performance.now();
const { plan } = await buildPlan(app, { mode: 'fleetops,wave1' });
console.log(`\nplan built from [${plan.sources.join(', ')}] in ${(performance.now() - t0).toFixed(0)} ms: ${plan.flights.length} flights, ${plan.ordnance.length} ordnance, ${plan.impacts.length} impacts, ${plan.strafes.length} strafes, ${plan.fires.length} fires`);
const W1 = plan.wave1;
if (!W1) { console.log('plan.wave1 missing - builder failed:'); for (const p of plan.problems.filter((q) => q.severity === 'error')) console.log('  ', p.id, p.msg); process.exit(1); }
const flights = plan.flights.filter((f) => f.wave === 1), P = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Vector3();

// ---- 1. numbers ---------------------------------------------------------------------------------------------------------------
console.log('\n== 1. STRENGTH ==');
ok(flights.length === R.total, `${flights.length} first-wave aircraft (research ${R.total})`);
const count = (pred) => flights.filter(pred).length;
const byType = { B5N2_level_bomber: count((f) => f.role === 'level_bomber'), B5N2_torpedo: count((f) => f.role === 'torpedo'), D3A1_dive_bomber: count((f) => f.role === 'dive_bomber'), A6M2_fighter: count((f) => f.role === 'fighter') };
for (const k of Object.keys(R.byType)) ok(byType[k] === R.byType[k], `${k}: ${byType[k]} (research ${R.byType[k]})`);
console.log('  group             carrier   n   research');
for (const g of R.groups) { const n = count((f) => f.group === `w1_${g.id}`); console.log(`  ${pad(g.id, 17)} ${pad(g.carrier, 8)} ${num(n, 3)} ${num(g.count, 6)}`); if (n !== g.count) ok(false, `${g.id}: ${n} aircraft, research ${g.count}`); }
ok(plan.flights.filter((f) => f.type === 'e13a').length === 2, 'two E13A scouts (Tone, Chikuma)');

// ---- 2. launch --------------------------------------------------------------------------------------------------------------------
console.log('\n== 2. LAUNCH (brakes off) ==');
const lo = (f) => { const e = f.events.find((x) => x.type === 'takeoff_roll'); return e ? e.t : NaN; };
console.log('  carrier    n   first     last      order on deck                                     longest deck run / deficit');
for (const c of ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku']) {
  const fs_ = flights.filter((f) => f.unit === c).sort((a, b) => lo(a) - lo(b));
  const order = []; for (const f of fs_) if (order[order.length - 1] !== f.role) order.push(f.role);
  const runs = fs_.map((f) => f.log.find((l) => l.type === 'carrierTakeoff')).filter(Boolean);
  console.log(`  ${pad(c, 9)} ${num(fs_.length, 3)}  ${clock(lo(fs_[0]))}  ${clock(lo(fs_[fs_.length - 1]))}  ${pad(order.join(' > '), 48)}  ${num(Math.max(...runs.map((r) => r.deckRun)), 4)} m / ${num(Math.max(...runs.map((r) => r.deficit / 0.514444)), 3)} kn`);
  const exp = KB.launchOps.wave1.order.filter((o) => o.carrier === c).map((o) => (/fighter/.test(o.type) ? 'fighter' : /torpedo/.test(o.type) ? 'torpedo' : /level/.test(o.type) ? 'level_bomber' : 'dive_bomber'));
  if (order.join() !== exp.join()) ok(false, `${c}: deck order ${order.join(' > ')} (research ${exp.join(' > ')})`);
}
const allLo = flights.map(lo), first = Math.min(...allLo), lastLo = Math.max(...allLo);
ok(Math.abs(first - T('06:00')) < 30, `first take-off ${clock(first)} (research 06:00)`);
ok(lastLo <= T('06:15:30') && lastLo > T('06:11'), `last take-off ${clock(lastLo)} (research: all airborne by 06:15)`);
for (const s of plan.flights.filter((f) => f.type === 'e13a')) ok(Math.abs(s.events.find((e) => e.type === 'catapult').t - T('05:30')) < 60, `${s.id} catapulted ${clock(s.events.find((e) => e.type === 'catapult').t)} (research 05:30)`);

// ---- 3. way-points ------------------------------------------------------------------------------------------------------------------
console.log('\n== 3. RESEARCHED WAY-POINTS: residual of each group leader (position at the researched time; time of closest approach) ==');
console.log('  group             t (research)  dPos m  dAlt m   dt s   conf    note');
let worstPos = 0, worstT = 0, nWp = 0;
const landfall = [];
for (const g of W1.report.groups) {
  const rg = R.groups.find((x) => x.id === g.id), f = plan.flightById.get(g.leaderId);
  const nKeep = g.guide.filter((p) => p.tResearch != null).length;
  rg.route.slice(0, nKeep).forEach((w, i) => {
    const t = T(w.t), p = app.geo.toWorld(w.lat, w.lon, 0);
    f.getPosition(t, P);
    const dPos = Math.hypot(P.x - p.x, P.z - p.z), dAlt = P.y - w.altM;
    let best = 1e12, tb = t;
    for (let u = t - 240; u <= t + 240; u += 1) { f.getPosition(u, Q); const d = Math.hypot(Q.x - p.x, Q.z - p.z); if (d < best) { best = d; tb = u; } }
    const firm = w.confidence !== 'low', lim = i === 0 ? 2500 : 4500;
    if (dPos < 700) { best = dPos; tb = t; }        // on the point at the researched time (an orbit passes it more than once)
    nWp++; worstPos = Math.max(worstPos, best); worstT = Math.max(worstT, Math.abs(tb - t));
    const flagP = best > 1200 || Math.abs(tb - t) > 150 || (firm && Math.abs(tb - t) > 75);
    console.log(`  ${pad(g.id, 17)} ${pad(w.t, 9)} ${num(dPos, 9)} ${num(dAlt, 7)} ${num(tb - t, 6)}   ${pad(w.confidence, 7)} ${flagP ? '<<  ' : ''}${(w.note || '').slice(0, 58)}`);
    if (best > lim) ok(false, `${g.id} passes ${best.toFixed(0)} m from its ${w.t} way-point`);
    if (Math.abs(tb - t) > 200) ok(false, `${g.id} passes its ${w.t} way-point ${(tb - t).toFixed(0)} s off`);
    if (w.t === '07:40') landfall.push(tb - t);
  });
}
ok(true, `${nWp} way-points; worst closest approach ${worstPos.toFixed(0)} m, worst time offset ${worstT.toFixed(0)} s`);
ok(landfall.length === 16 && Math.max(...landfall.map(Math.abs)) <= 60, `deployment off Kahuku Point at 07:40: all 16 groups within ${Math.max(...landfall.map(Math.abs)).toFixed(0)} s`);
{ const f = plan.flightById.get('w1_akagi_level_01'); f.getPosition(T('06:20'), P); const w = R.groups[0].route[0], p = app.geo.toWorld(w.lat, w.lon, 0); ok(Math.hypot(P.x - p.x, P.z - p.z) < 2500, `Fuchida over the form-up point at 06:20 (${Math.hypot(P.x - p.x, P.z - p.z).toFixed(0)} m off), heading ${app.geo.vecToHeading(f.getVelocity(T('06:20:20'), V).x, V.z).toFixed(0)} deg`); }

// ---- 4. torpedoes ---------------------------------------------------------------------------------------------------------------------
console.log('\n== 4. TORPEDOES ==');
const torps = plan.ordnance.filter((o) => o.kind === 'torpedo' && plan.flightById.get(o.by) && plan.flightById.get(o.by).wave === 1);
const per = {};
for (const o of torps) { const k = o.targetId || '?'; per[k] = per[k] || { launched: 0, hits: 0 }; per[k].launched++; if (o.result === 'hit') per[k].hits++; }
const RP = R.torpedoAttack.perShipHits;
console.log('  ship            launched (research)   hits (research)');
const merge = { utah: ['utah', 'raleigh'] };
for (const s of ['west_virginia', 'oklahoma', 'california', 'nevada', 'arizona', 'utah', 'helena']) {
  const ids = merge[s] || [s], L = ids.reduce((a, i) => a + ((per[i] || {}).launched || 0), 0);
  const expL = RP[s].launched;
  console.log(`  ${pad(ids.join('+'), 15)} ${num(L, 5)}    (${expL})            ${ids.map((i) => `${(per[i] || {}).hits || 0} (${RP[i].hits})`).join('  ')}`);
  if (L !== expL) ok(false, `${s}: ${L} torpedoes launched, research ${expL}`);
  for (const i of ids) if (((per[i] || {}).hits || 0) !== RP[i].hits) ok(false, `${i}: ${(per[i] || {}).hits || 0} torpedo hits, research ${RP[i].hits}`);
}
ok(torps.length === RP.totals.launched, `${torps.length} torpedoes released (research ${RP.totals.launched})`);
ok(torps.filter((o) => o.result === 'hit').length === RP.totals.hits, `${torps.filter((o) => o.result === 'hit').length} torpedo hits (research ${RP.totals.hits})`);
const noRel = flights.filter((f) => f.role === 'torpedo' && !f.ordnanceIds.length);
ok(noRel.length === 4 && noRel.every((f) => f.unit === 'kaga'), `${noRel.length} torpedo planes did not release (research: 4, all Kaga)`);
console.log('  release geometry: aircraft            target          release   alt m  kn   range m  course  run m  strike    result  ended');
let badRel = 0;
for (const o of torps.slice().sort((a, b) => a.t0 - b.t0)) {
  const f = plan.flightById.get(o.by); f.getVelocity(o.t0 - 0.2, V);
  const lg = f.log.find((l) => l.type === 'torpedoRun' && l.ordnance === o.id), kn = Math.hypot(V.x, V.z) / 0.514444;
  const bad = o.p0[1] < 8 || o.p0[1] > 32 || kn > 175 || kn < 140 || lg.range < 400 || lg.range > 1000 || (o.result === 'hit' && !o.armed);
  if (bad) badRel++;
  console.log(`    ${pad(o.by, 22)} ${pad(o.targetId, 14)} ${clock(o.t0)} ${num(o.p0[1], 5, 1)} ${num(kn, 4)} ${num(lg.range, 7)} ${num(o.course, 7)} ${num(o.waterRun, 6)}  ${clock(o.t1)}  ${pad(o.result, 6)}  ${o.ended}${bad ? '  <<' : ''}`);
}
ok(badRel === 0, `release envelope (10-30 m, 140-175 kn, 400-1,000 m, armed): ${badRel} outside`);

// ---- 5. documented hits ---------------------------------------------------------------------------------------------------------------
console.log('\n== 5. DOCUMENTED FIRST-WAVE HITS (research/us_ships.json as laid out by the ships system) ==');
console.log('  hit                      kind       t         matched by                              dt s    d m');
const KIND = { torpedo: 'torpedo_hit', bomb: 'bomb_hit', magazine: 'magazine_explosion', crash: 'aircraft_crash' };
let unmatched = 0;
for (const h of fleet.hits.filter((x) => x.t < T('08:20') && KIND[x.kind] && x.id !== 'hit_vestal_3')) {
  const e = app.registry.get(h.targetId), pos = e.localToWorld(h.t, h.local, new THREE.Vector3());
  let best = null;
  if (h.kind === 'torpedo' || h.kind === 'bomb') { // the weapon itself (a dud makes no Impact)
    for (const o of plan.ordnance) { if ((h.kind === 'torpedo') !== (o.kind === 'torpedo') || o.targetId !== h.targetId || Math.abs(o.t1 - h.t) > 60) continue; const d = Math.hypot(o.p1[0] - pos.x, o.p1[1] - pos.y, o.p1[2] - pos.z); if (!best || d < best.d) best = { i: { t: o.t1, by: `${o.by} (${o.result})`, ordnanceId: o.id }, d }; }
  } else for (const i of plan.impacts) { if (i.kind !== KIND[h.kind] || Math.abs(i.t - h.t) > 60) continue; const d = Math.hypot(i.pos[0] - pos.x, i.pos[1] - pos.y, i.pos[2] - pos.z); if (!best || d < best.d) best = { i, d }; }
  const lim = h.kind === 'crash' ? 45 : 15, good = best && best.d <= lim && Math.abs(best.i.t - h.t) <= 30 && (best.i.ordnanceId || best.i.by);
  if (!good) unmatched++;
  console.log(`  ${pad(h.id, 24)} ${pad(h.kind, 9)} ${clock(h.t)}  ${pad(best ? (best.i.by || best.i.ordnanceId || best.i.id) : 'NONE', 38)} ${num(best ? best.i.t - h.t : NaN, 5, 1)} ${num(best ? best.d : NaN, 6, 1)}${good ? '' : '  << UNMATCHED'}`);
}
ok(unmatched === 0, `every documented torpedo / bomb / magazine hit and aircraft crash before 08:20 is delivered by a first-wave aircraft within 30 s and 15 m (crashes 45 m): ${unmatched} unmatched`);
const mag = plan.impacts.find((i) => i.kind === 'magazine_explosion' && i.targetId === 'arizona' && i.ordnanceId);
ok(mag && mag.size === 40 && plan.ordnanceById.get(mag.ordnanceId).kind === 'bomb800', `Arizona magazine explosion ${mag ? clock(mag.t) : '-'} size ${mag ? mag.size : '-'} linked to ${mag ? mag.ordnanceId : '-'}`);
const lb = plan.ordnance.filter((o) => o.kind === 'bomb800'), lbHit = lb.filter((o) => o.result === 'hit' || o.result === 'dud');
ok(lb.length === 49, `${lb.length} 800 kg bombs released (research 49)`);
const lbBy = {}; for (const o of lbHit) lbBy[o.targetId] = (lbBy[o.targetId] || 0) + 1;
ok(Object.keys(R.levelBombing.hitsByShip).every((s) => lbBy[s] === R.levelBombing.hitsByShip[s]) && lbHit.length === 10, `level-bomb hits by ship ${JSON.stringify(lbBy)} (research ${JSON.stringify(R.levelBombing.hitsByShip)})`);
const db = plan.ordnance.filter((o) => o.kind === 'bomb250');
ok(db.length === 51, `${db.length} 250 kg bombs (research 51 dive bombers)`);
const fb = db.slice().sort((a, b) => a.t1 - b.t1).find((o) => plan.flightById.get(o.by).group === 'w1_dive_shokaku');
ok(fb && Math.abs(fb.t1 - T('07:55')) < 20, `first bomb on Ford Island ${clock(fb.t1)} at (${fb.p1[0].toFixed(0)}, ${fb.p1[2].toFixed(0)}) (research 07:55, seaplane ramp)`);
const wb = db.slice().sort((a, b) => a.t1 - b.t1)[0];
ok(Math.abs(wb.t1 - T('07:51')) < 30, `first bomb of the raid: ${wb.by} ${clock(wb.t1)} at Wheeler (research 07:51)`);
console.log('  strafing passes by base:');
const sb = {}; for (const s of plan.strafes) { sb[s.targetId] = sb[s.targetId] || { n: 0, t0: 1e9, t1: 0 }; sb[s.targetId].n++; sb[s.targetId].t0 = Math.min(sb[s.targetId].t0, s.t0); sb[s.targetId].t1 = Math.max(sb[s.targetId].t1, s.t1); }
for (const [k, v] of Object.entries(sb)) console.log(`    ${pad(k, 18)} ${num(v.n, 4)} passes  ${clock(v.t0)} - ${clock(v.t1)}`);
ok(sb.kaneohe_nas && Math.abs(sb.kaneohe_nas.t0 - T('07:48:20')) < 20, `first shots of the raid at Kaneohe ${clock(sb.kaneohe_nas ? sb.kaneohe_nas.t0 : NaN)} (research 07:48)`);
ok(sb.bellows_field && sb.bellows_field.n === 1 && Math.abs(sb.bellows_field.t0 - T('08:30')) < 60, `one fighter strafes Bellows ${clock(sb.bellows_field ? sb.bellows_field.t0 : NaN)} (research about 08:30)`);

// ---- 6. losses -------------------------------------------------------------------------------------------------------------------------
console.log('\n== 6. LOSSES ==');
const lost = flights.filter((f) => f.fate && f.fate.kind !== 'recovered');
console.log('  aircraft               type  carrier   fate       t         place (x, z)       cause');
for (const f of lost.sort((a, b) => a.fate.t - b.fate.t)) console.log(`  ${pad(f.id, 22)} ${pad(f.type, 5)} ${pad(f.unit, 8)}  ${pad(f.fate.kind, 9)}  ${clock(f.fate.t)}  ${num(f.fate.pos[0], 7)} ${num(f.fate.pos[2], 7)}   ${(f.fate.cause || '').slice(0, 70)}`);
ok(lost.length === R.losses.firstWaveTotal, `${lost.length} aircraft lost (research ${R.losses.firstWaveTotal})`);
const lt = { A6M2: lost.filter((f) => f.type === 'a6m').length, D3A1: lost.filter((f) => f.type === 'd3a').length, B5N2_torpedo: lost.filter((f) => f.role === 'torpedo').length, B5N2_level: lost.filter((f) => f.role === 'level_bomber').length };
ok(Object.keys(lt).every((k) => lt[k] === R.losses.byType[k]), `by type ${JSON.stringify(lt)} (research ${JSON.stringify(R.losses.byType)})`);
ok(Object.keys(R.losses.byCarrier).every((c) => lost.filter((f) => f.unit === c).length === R.losses.byCarrier[c]), `by carrier ${JSON.stringify(Object.fromEntries(Object.keys(R.losses.byCarrier).map((c) => [c, lost.filter((f) => f.unit === c).length])))} (research ${JSON.stringify(R.losses.byCarrier)})`);
for (const g of R.groups) for (const l of g.losses) {
  if (l.lat == null) continue;
  const p = app.geo.toWorld(l.lat, l.lon, 0), near = lost.map((f) => ({ f, d: Math.hypot(f.fate.pos[0] - p.x, f.fate.pos[2] - p.z) })).sort((a, b) => a.d - b.d)[0];
  ok(near.d < 700 && Math.abs(near.f.fate.t - T(l.t)) < 120, `researched loss ${l.t} at ${l.lat}, ${l.lon}: ${near.f.id} ${clock(near.f.fate.t)}, ${near.d.toFixed(0)} m away (positions in the dossier are estimates; see README)`);
}

// ---- 7. recovery --------------------------------------------------------------------------------------------------------------------------
console.log('\n== 7. RECOVERY ==');
console.log('  carrier    aboard  first trap  last trap   min interval s   longest wait min');
let allRec = 0;
for (const c of ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku']) {
  const rec = flights.filter((f) => f.unit === c && f.fate && f.fate.kind === 'recovered' && f.id !== 'w1_akagi_level_01').sort((a, b) => a.fate.t - b.fate.t);
  allRec += rec.length;
  let minI = 1e9; for (let i = 1; i < rec.length; i++) minI = Math.min(minI, rec[i].fate.t - rec[i - 1].fate.t);
  console.log(`  ${pad(c, 9)} ${num(rec.length, 6)}   ${clock(rec[0].fate.t)}    ${clock(rec[rec.length - 1].fate.t)}  ${num(minI, 10, 1)}  ${num((W1.recovery[c].maxWait || 0) / 60, 14, 1)}`);
  if (minI < 30) ok(false, `${c}: traps only ${minI.toFixed(0)} s apart`);
}
const fu = plan.flightById.get('w1_akagi_level_01');
ok(allRec + 1 === 183 - 9 && fu.fate && fu.fate.kind === 'recovered', `${allRec + 1} recovered (183 - 9 lost = 174)`);
const recT = flights.filter((f) => f.fate && f.fate.kind === 'recovered' && f !== fu).map((f) => f.fate.t);
ok(Math.abs(Math.min(...recT) - T('10:10')) < 90 && Math.max(...recT) <= T('11:15'), `first trap ${clock(Math.min(...recT))} (research 10:10), last ${clock(Math.max(...recT))} (research: aboard by 11:15)`);
{ let over = null; for (let t = T('08:20'); t <= T('10:00'); t += 60) { fu.getPosition(t, P); const d = Math.hypot(P.x, P.z); over = over == null ? d : Math.max(over, d); }
  ok(over < 12000 && Math.abs(fu.fate.t - T('13:00')) < 300, `Fuchida stays within ${(over / 1000).toFixed(1)} km of Ford Island 08:20-10:00 and traps aboard Akagi at ${clock(fu.fate.t)} (research about 13:00)`); }

// ---- 8. physics: terrain, sea, masts, speeds, load factors -----------------------------------------------------------------------------
if (!flag('quick')) {
  console.log('\n== 8. FLIGHT ENVELOPE AND CLEARANCE (every aircraft, sampled each second while airborne) ==');
  const us = app.registry.list('ship').filter((s) => s.side === 'us' && s.length > 90), res = {};
  const inst2 = inst.targets.filter((t) => t.height > 20 || /crane|tower|tank|mast/.test(t.kind));
  let worst = [], nS = 0, vBad = 0, gBad = 0, mastBad = [], craneBad = [];
  const tA = performance.now();
  for (const f of flights) {
    const pf = perfOf(f.type); let minAgl = 1e9, tMin = 0, vMaxR = 0, gMax = 0;
    for (let t = Math.ceil(f.t0); t < f.t1; t += 1) {
      const st = f.state(t);
      if (st.phase === 'deck' || st.phase === 'gone') { if (t < T('06:20') || t > T('10:00')) { t += 4; } continue; }
      if (st.phase === 'crashing' || st.phase === 'landing' || st.phase === 'takeoff') continue;
      f.getPosition(t, P); nS++;
      const cruising = P.y > 900 && (t < T('07:38') || t > T('08:50'));
      const agl = P.y - Math.max(0, app.height.at(P.x, P.z));
      if (agl < minAgl) { minAgl = agl; tMin = t; }
      if (!cruising || (t % 5 === 0)) {
        f.getVelocity(t, V); const sp = V.length(), lim = (Math.abs(V.y) > 3 || st.phase === 'attack' || st.phase === 'egress' ? pf.vNe : maxSpeed(f.type, st.load, P.y) * 1.06) * 1.02;
        if (sp > lim) vBad++; vMaxR = Math.max(vMaxR, sp / lim);
        f.getQuaternion(t, new THREE.Quaternion(), res); if (res.n > gMax) gMax = res.n; if (res.n > pf.gMax + 0.3) gBad++;
      }
      if (P.y < 70 && Math.abs(P.x) < 4000 && P.z > -2500 && P.z < 4000) {
        for (const s of us) { s.getPosition(t, Q); if (Math.hypot(Q.x - P.x, Q.z - P.z) > s.length * 0.55) continue; const l = s.worldToLocal ? s.worldToLocal(t, P.clone(), new THREE.Vector3()) : null; if (l && Math.abs(l.x) < s.beam / 2 + 2 && Math.abs(l.z) < s.length / 2 && P.y < (s.type === 'BB' ? 44 : 30)) mastBad.push(`${f.id} over ${s.id} at ${P.y.toFixed(0)} m ${clock(t)}`); }
        for (const g of inst2) if (Math.hypot(g.x - P.x, g.z - P.z) < Math.max(g.length || 10, g.width || 10) * 0.5 && P.y < (g.y || 0) + g.height + 4) craneBad.push(`${f.id} ${P.y.toFixed(0)} m over ${g.id} (${g.height} m) ${clock(t)}`);
      }
    }
    worst.push({ id: f.id, minAgl, tMin, vMaxR, gMax });
  }
  worst.sort((a, b) => a.minAgl - b.minAgl);
  console.log(`  ${nS} samples in ${(performance.now() - tA).toFixed(0)} ms.  Lowest passes (outside take-off, landing and crash):`);
  for (const w of worst.slice(0, 8)) console.log(`    ${pad(w.id, 22)} ${num(w.minAgl, 6, 1)} m above the surface at ${clock(w.tMin)}`);
  ok(worst[0].minAgl > 3, `no terrain or sea penetration: lowest ${worst[0].minAgl.toFixed(1)} m (${worst[0].id})`);
  ok(vBad === 0, `speeds within the type limits (level cruise: max speed at altitude + 6 %; climbing, descending, attacking: Vne): ${vBad} samples over; highest ratio ${Math.max(...worst.map((w) => w.vMaxR)).toFixed(2)}`);
  ok(gBad === 0, `load factors within the type limits: ${gBad} samples over; highest ${Math.max(...worst.map((w) => w.gMax)).toFixed(1)} g`);
  const uniq = (a) => [...new Set(a.map((s) => s.split(' at ')[0].replace(/ \d+ m.*/, '')))];
  ok(mastBad.length === 0, `masts: no aircraft below mast height over a ship (${uniq(mastBad).length} cases${mastBad.length ? ': ' + [...new Set(mastBad.map((s) => s.replace(/ \d\d:\d\d:\d\d$/, '')))].slice(0, 14).join('; ') : ''})`);
  ok(craneBad.length === 0, `cranes, towers, tall buildings: clear (${craneBad.length} samples${craneBad.length ? ': ' + craneBad.slice(0, 4).join('; ') : ''})`);
}

// ---- 9. the kit's own audit ----------------------------------------------------------------------------------------------------------------
console.log('\n== 9. KIT VALIDATION (validate.js) ==');
const tv = performance.now();
const rep = validatePlan(plan, app, { physics: !flag('quick') });
{ const txt = formatReport(rep, { max: +(val('problems', 12)) }), cut = txt.indexOf('== IMPACTS BY TARGET'), cut2 = txt.indexOf('== LOSSES'); console.log(cut > 0 && cut2 > cut ? txt.slice(0, cut) + txt.slice(txt.indexOf('==', cut2 + 10) > 0 ? txt.indexOf('== FATES') : cut2) : txt);
  const byCode = {}; for (const p of plan.problems) { const k = `${p.severity}:${p.code}`; byCode[k] = (byCode[k] || 0) + 1; } console.log('builder problems by code:', JSON.stringify(byCode)); const vc = {}; for (const p of rep.problems || []) { const k = `${p.severity}:${p.code}`; vc[k] = (vc[k] || 0) + 1; } console.log('validator findings by code:', JSON.stringify(vc)); }
console.log(`(validated in ${(performance.now() - tv).toFixed(0)} ms)`);
{ const errs = (rep.problems || []).filter((p) => p.severity === 'error'); for (const p of errs) console.log(`  validator error: [${p.code}] ${p.id}: ${p.msg}`);
  ok(errs.length <= 4 && errs.every((p) => p.code === 'proximity'), `validatePlan: ${errs.length} error(s) (allowed: up to four momentary single-sample proximity findings, nothing else)`); }
const mine = plan.problems.filter((p) => p.code === 'wave1' || p.code === 'builder');
for (const p of mine.slice(0, 30)) console.log(`  [${p.severity}] ${p.id}: ${p.msg}`);

if (val('flight')) { const f = plan.flightById.get(val('flight')); console.log(`\n${f.id} ${clock(f.t0)}-${clock(f.t1)} fate ${JSON.stringify(f.fate)}`); for (const l of f.log) console.log('  ', JSON.stringify(l).slice(0, 300)); for (const n of f.notes) console.log('  note', n.severity, n.code, n.msg); }

if (val('dump')) {
  const out = { tracks: [], ordnance: [], strafes: plan.strafes.map((s) => ({ p0: [s.p0[0], s.p0[2]], p1: [s.p1[0], s.p1[2]], t: s.t0, by: s.by })), impacts: plan.impacts.map((i) => ({ t: i.t, kind: i.kind, x: i.pos[0], z: i.pos[2], size: i.size })), guides: W1.report.groups, research: R.groups.map((g) => ({ id: g.id, route: g.route.map((w) => { const p = app.geo.toWorld(w.lat, w.lon, 0); return [p.x, p.z]; }) })) };
  for (const f of plan.flights) {
    const pts = []; let step = 20;
    for (let t = f.t0; t <= f.t1; t += step) { f.getPosition(t, P); const near = Math.abs(P.x) < 30000 && P.z > -30000 && P.z < 16000; step = near ? (P.y < 1200 ? 2 : 5) : 30; pts.push([+P.x.toFixed(0), +P.z.toFixed(0), +P.y.toFixed(0), +t.toFixed(0)]); }
    out.tracks.push({ id: f.id, unit: f.unit, role: f.role, type: f.type, fate: f.fate ? f.fate.kind : null, pts });
  }
  for (const o of plan.ordnance) out.ordnance.push({ kind: o.kind, by: o.by, unit: (plan.flightById.get(o.by) || {}).unit, result: o.result, p0: [o.p0[0], o.p0[2]], pw: o.pw ? [o.pw[0], o.pw[2]] : null, p1: [o.p1[0], o.p1[2]], t0: o.t0, t1: o.t1 });
  fs.writeFileSync(val('dump'), JSON.stringify(out));
  console.log(`dump written: ${val('dump')}`);
}
console.log(`\n${fails ? fails + ' ASSERTION(S) FAILED' : 'ALL ASSERTIONS PASSED'}`);
process.exit(fails ? 1 : 0);
