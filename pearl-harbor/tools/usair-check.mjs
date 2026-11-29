#!/usr/bin/env node
// American side check: parked aircraft, ground defence, sea incidents (ground.js) and every US aircraft in the air (usair.js).
// Builds the plan in node with the real terrain and the ships system's entities, prints tables, asserts the invariants
// against research/airfields.json and writes a dump for tools/usa-plot.py.
//   node --import ./tools/node-three.mjs tools/usair-check.mjs [--only ground,usair] [--dump FILE.json]
import fs from 'node:fs';
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import pre from './w2-pre.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { validatePlan } from '../src/systems/battle/validate.js';
import { inBuilding } from '../src/systems/battle/ground_parked.js';
import { T, fmtClock } from '../src/core/timeutil.js';
import { toWorld } from '../src/core/geo.js';

const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const ck = (t) => (t == null ? '    -   ' : fmtClock(t, true)), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${msg}`); return c; };

const app = await createNodeApp({ requireTerrain: true });
await pre(app);
const R = await app.loadJSON('research/airfields.json'), ins = await app.loadJSON('data/installations.json'), DG = await app.loadJSON('data/ground.json');
const t0 = performance.now();
const { plan } = await buildPlan(app, { mode: val('only') });
const buildMs = performance.now() - t0;
const G = plan.ground, U = plan.usair, H = app.height, mine = (id) => /^(us_|civ_)/.test(id || '');
console.log(`\n== AMERICAN SIDE == plan from [${plan.sources.join(', ')}] in ${buildMs.toFixed(0)} ms: ${plan.parked.length} parked, ${U ? U.flights.length : 0} US / civil flights, ${G.aa.length} ground AA sites`);
const errs = plan.problems.filter((p) => p.severity === 'error' && (/ground|usair/.test(p.code) || mine(p.id)));
ok(errs.length === 0, `no build errors in ground / usair (${errs.length})`); for (const e of errs.slice(0, 8)) console.log('        ', e.id, e.msg.slice(0, 160));

// ---- 1. parked aircraft: counts ---------------------------------------------------------------------------------------
console.log('\n-- PARKED AIRCRAFT: counts by base and type (research/airfields.json) --');
console.log('  base                  type      on hand  flew  parked  hangar | destroyed (research)  damaged (research)  burned  claimed by waves');
for (const c of G.counts) console.log(`  ${pad(c.base, 21)} ${pad(c.model, 9)} ${lp(c.onHand, 6)} ${lp(c.flown, 5)} ${lp(c.parked, 7)} ${lp(c.hangared, 7)} | ${lp(c.destroyed, 6)} (${lp(c.research.destroyed, 2)})          ${lp(c.damaged, 5)} (${lp(c.research.damaged, 2)})        ${lp(c.outdoors.burned, 4)}   ${lp(c.claimed, 4)}`);
ok(G.counts.every((c) => c.parked + c.hangared + c.flown === c.onHand), 'every group: parked + hangared + flown = on hand');
ok(G.counts.every((c) => c.destroyed === c.research.destroyed && c.damaged === c.research.damaged), 'every group: destroyed and damaged equal the data/ground.json research figures');
const flightLoss = { bellows_field: 2 };
for (const b of R.bases) {
  const cs = G.counts.filter((c) => c.base === b.id), un = G.unplaced.filter((u) => u.base === b.id);
  if (!cs.length) continue;
  const sum = (o) => Object.entries(o || {}).filter(([k]) => !/arriving|in the air/.test(k)).reduce((a, [, v]) => a + v, 0);
  const rd = sum(b.losses.destroyed), rm = sum(b.losses.damaged);
  const d = cs.reduce((a, c) => a + c.destroyed, 0) + un.reduce((a, u) => a + (u.destroyed || 0), 0) + (flightLoss[b.id] || 0), m = cs.reduce((a, c) => a + c.damaged, 0) + un.reduce((a, u) => a + (u.damaged || 0), 0);
  ok(d === rd && m === rm, `${pad(b.id, 21)} destroyed ${d} (research ${rd}), damaged ${m} (research ${rm})${flightLoss[b.id] ? ' - incl. the two P-40s shot down on take-off' : ''}${un.length ? ` - incl. unplaced: ${un.map((u) => `${u.count} ${u.researchType}`).join('; ')}` : ''}`);
  for (const a of b.aircraft) {
    const g = cs.filter((c) => c.researchType === a.type); if (!g.length) continue;
    const n = g.reduce((s, c) => s + c.onHand, 0), exp = b.id === 'kaneohe_nas' ? a.count - 3 : a.count;
    ok(n === exp, `    ${pad(a.type, 34)} on hand ${n} (research ${a.count}${exp !== a.count ? ', three on patrol' : ''})`);
  }
}
const tot = { d: G.counts.reduce((a, c) => a + c.destroyed, 0), m: G.counts.reduce((a, c) => a + c.damaged, 0) };
console.log(`  totals on the ground (placed groups): ${tot.d} destroyed, ${tot.m} damaged, of ${G.counts.reduce((a, c) => a + c.onHand, 0)} aircraft; research overall 188 destroyed / 159 damaged of 402 (incl. aircraft lost in the air and types without a parking position)`);

// ---- 2. parked aircraft: geometry ----------------------------------------------------------------------------------------
console.log('\n-- PARKED AIRCRAFT: geometry --');
const P = plan.parked.filter((p) => p.info && p.info.model), fp = (p) => G.footprint(p.pos[0], p.pos[2], p.heading, p.info.span, p.info.length);
let ov = 0, wet = 0, dry = 0, inB = 0, offApron = 0, worstApron = 0, float = 0;
const blds = (ins.targets || []).filter((b) => (b.height || 0) > 2.5);
const inPoly = (poly, x, z) => { let c = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) c = !c; } return c; };
const dPoly = (poly, x, z) => { let d = Infinity; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [ax, az] = poly[j], [bx, bz] = poly[i], u = Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / ((bx - ax) ** 2 + (bz - az) ** 2))); d = Math.min(d, Math.hypot(x - ax - u * (bx - ax), z - az - u * (bz - az))); } return d; };
for (let i = 0; i < P.length; i++) {
  const p = P[i], w = H.isWater(p.pos[0], p.pos[2]);
  if (p.info.afloat) { float++; if (!w) dry++; } else if (w) wet++;
  if (!p.info.afloat && blds.some((b) => inBuilding(b, p.pos[0], p.pos[2], 0))) inB++;
  const aps = ins.aprons.filter((a) => a.base === p.base);
  if (aps.length && !p.info.afloat && !aps.some((a) => inPoly(a.polygon, p.pos[0], p.pos[2]))) { offApron++; worstApron = Math.max(worstApron, Math.min(...aps.map((a) => dPoly(a.polygon, p.pos[0], p.pos[2])))); }
  for (let j = i + 1; j < P.length; j++) { const q = P[j]; if (q.base !== p.base || Math.hypot(p.pos[0] - q.pos[0], p.pos[2] - q.pos[2]) > 45) continue; if (G.fouls(fp(p), fp(q))) { ov++; console.log('      overlap', p.id, q.id); } }
}
ok(ov === 0, `no two parked aircraft overlap (true spans and lengths; ${P.length} aircraft)`);
ok(wet === 0 && dry === 0, `none in the water except the ${float} moored PBYs, which all float (${wet} wet, ${dry} moorings on land)`);
ok(inB === 0, `none inside a building footprint (${inB})`);
console.log(`  info  ${offApron} aircraft stand outside the apron polygons of data/installations.json (grass / coral beside the apron), at most ${worstApron.toFixed(0)} m from one`);
ok(P.every((p) => p.info.afloat || Math.abs(p.pos[1] - Math.max(0, H.at(p.pos[0], p.pos[2]))) < 0.05), 'wheels on the terrain (pos.y = ground height)');
for (const n of G.notes) console.log('  note ', n);
const stand = {}; for (const p of P) if (p.info.standIn) stand[p.info.model] = (stand[p.info.model] || 0) + 1;
console.log('  stand-in models: ' + Object.entries(stand).map(([k, v]) => `${v} ${k}`).join(', '));

// ---- 3. fates in time ------------------------------------------------------------------------------------------------------
console.log('\n-- PARKED AIRCRAFT: when they were hit (5-minute bins) --');
for (const [base, B] of Object.entries(DG.bases)) {
  const l = P.filter((p) => p.base === base && p.fate); if (!l.length) continue;
  const bins = {}; for (const p of l) { const k = fmtClock(Math.floor(p.fate.t / 300) * 300); bins[k] = (bins[k] || 0) + 1; }
  console.log(`  ${pad(base, 21)} ${Object.entries(bins).sort().map(([k, v]) => `${k} ${v}`).join('  ')}`);
  const first = Math.min(...B.attacks.map((a) => T(a.t0))), last = Math.max(...B.attacks.map((a) => T(a.t1)));
  ok(l.every((p) => p.info.by || (p.fate.t >= first - 1 && p.fate.t <= last + 30)), `    all inside the researched attacks ${ck(first)} - ${ck(last)} (aircraft claimed by a wave builder follow its pass)`);
}
const pf = plan.fires.filter((f) => /^fire_pk_/.test(f.id)), burned = P.filter((p) => p.fate && p.fate.kind === 'burned');
ok(burned.every((p) => plan.fires.some((f) => f.kind === 'aircraft' && f.pos && Math.hypot(f.pos[0] - p.pos[0], f.pos[2] - p.pos[2]) < 5 && Math.abs(f.t0 - p.fate.t) < 120)), `every burned aircraft has its Fire (${burned.length} burned, ${pf.length} fires from ground.js, ${(pf.reduce((a, f) => a + f.t1 - f.t0, 0) / Math.max(1, pf.length) / 60).toFixed(0)} min mean duration)`);

// ---- 4. ground defence -----------------------------------------------------------------------------------------------------
console.log('\n-- GROUND ANTI-AIRCRAFT FIRE (beyond the ships) --');
const gaa = new Set(G.aa.map((a) => a.id)), AA = plan.aa.filter((a) => gaa.has(a.id)), act = (t) => AA.reduce((s, a) => s + plan.aaActivity(a, T(t)) * a.rate, 0);
const cal = {}; for (const a of AA) cal[a.caliber] = (cal[a.caliber] || 0) + 1;
console.log(`  ${AA.length} sites: ${Object.entries(cal).map(([k, v]) => `${v} x ${k}`).join(', ')}`);
console.log('  rounds per second, all sites: ' + ['07:50', '07:55', '08:00', '08:10', '08:25', '08:40', '08:50', '09:00', '09:10', '09:20', '09:40', '10:00', '10:45'].map((t) => `${t} ${act(t).toFixed(0)}`).join('  '));
ok(act('07:47') === 0 && act('07:56') < 0.1 * act('09:10'), 'nothing before the attack, almost nothing in the first minute, the heaviest fire in the second wave');
ok(AA.every((a) => !H.isWater(a.pos[0], a.pos[2])), 'every site on land');
const finn = AA.find((a) => a.id === 'aa_kaneohe_finn'); ok(finn && plan.aaActivity(finn, T('07:59')) === 0 && plan.aaActivity(finn, T('09:05')) > 0.8, "John Finn's .50 at Kaneohe: silent before 08:00, firing through the second wave");
const hon = plan.impacts.filter((i) => /^hon_/.test(i.id));
ok(hon.length === DG.honolulu.total && hon.every((i) => !H.isWater(i.pos[0], i.pos[2]) && i.t >= T('08:10') && i.t <= T('10:30')), `${hon.length} American shells on Honolulu (research: about 40), all on land, 08:10 - 10:30; ${plan.fires.filter((f) => /^hon_fire/.test(f.id)).length} fires`);

// ---- 5. sea incidents --------------------------------------------------------------------------------------------------------
console.log('\n-- INCIDENTS AT SEA --');
const v3 = new THREE.Vector3(), S = G.sea;
if (S.ward) {
  const w = app.registry.get('ward').getPosition(S.ward.tHit, v3), rp = toWorld(21.25, -157.975, 0);
  console.log(`  Ward: first shot ${ck(S.ward.tFirstShot)}, hit ${ck(S.ward.tHit)}; midget ${Math.hypot(w.x - S.ward.pos[0], w.z - S.ward.pos[2]).toFixed(0)} m from Ward; ${Math.hypot(rp.x - S.ward.pos[0], rp.z - S.ward.pos[2]).toFixed(0)} m from the research position; depth charges ${S.ward.depthCharges.map(ck).join(' ')}`);
  ok(S.ward.tFirstShot === T('06:45') && Math.hypot(w.x - S.ward.pos[0], w.z - S.ward.pos[2]) < 60 && H.isWater(S.ward.pos[0], S.ward.pos[2]), 'Ward opens fire at 06:45 at a target within 60 m (research: 50 yards or less), in the water');
  ok(plan.ordnance.filter((o) => /^ward_dc/.test(o.id)).length === 9 && plan.ordnance.filter((o) => /^ward_shot/.test(o.id)).length === 2, 'two 4-inch rounds and 4 + 5 depth charges (06:45 and 07:05)');
}
if (S.helm) ok(plan.impacts.filter((i) => /helm_shot/.test(i.ordnanceId || '')).every((i) => H.isWater(i.pos[0], i.pos[2])) && S.helm.t0 === T('08:20'), `Helm: ${S.helm.rounds} rounds at 08:20 at the reef ${Math.hypot(S.helm.pos[0] - app.registry.get('helm').getPosition(S.helm.t0, v3).x, S.helm.pos[2] - v3.z).toFixed(0)} m off, all splashes in the water`);
if (S.monaghan) {
  ok(S.monaghan.bowMiss < 30, `Monaghan: bow ${S.monaghan.bowMiss.toFixed(1)} m from the ramming point at ${ck(S.monaghan.tRam)} (ships timeline hit_monaghan_1); depth charges ${S.monaghan.depthCharges.map(ck).join(' ')}; Curtiss ${S.monaghan.rounds.curtiss} rounds, Medusa ${S.monaghan.rounds.medusa}`);
  ok(S.monaghan.subTrack.every(([, x, z]) => H.isWater(x, z)), "the midget's track lies in the water");
  // bt3: one boat - the drawn entity is the boat that is fired at, rammed on Monaghan's stem, and fires both torpedoes
  ok(S.monaghan.boat === 'i22_tou' && S.monaghan.bowMiss < 6, `the rammed boat is the drawn i22_tou, ${S.monaghan.bowMiss.toFixed(1)} m from Monaghan's stem at the ram`);
  ok((S.monaghan.torpedoes || []).length === 2 && S.monaghan.torpedoes.every((q) => q.ended === 'shore' || q.ended === 'aground'), `the midget's two torpedoes miss and run ashore: ${(S.monaghan.torpedoes || []).map((q) => `${q.id} course ${q.course} ends ${ck(q.t1)} (${q.ended}, ${q.run} m)`).join('; ')}`);
}
const seaOrd = plan.ordnance.filter((o) => /^(ward|helm|curtiss|medusa|monaghan)_/.test(o.id));
console.log(`  ${seaOrd.length} ordnance records from ships; ${plan.impacts.filter((i) => /^midget_ford_torpedo/.test(i.id)).map((i) => `${i.id} ${i.surface}`).join(', ')}`);

// ---- 6. US flights ---------------------------------------------------------------------------------------------------------
if (U) {
  console.log('\n-- AMERICAN AIRCRAFT IN THE AIR: key times and places against the research --');
  console.log('  flight                 research record        take-off(s)          touchdown(s)         fate                  research end        dt(s)  miss(m)');
  const UD = await app.loadJSON('data/usair.json'), rec = new Map(UD.flights.map((f) => [f.id, f]));
  let worstT = 0, worstD = 0, worstQ = 0, nLand = 0;
  for (const r of U.flights) {
    const F = rec.get(r.research), f = plan.flightById.get(r.id), last = F.route[F.route.length - 1], lw = toWorld(last.lat, last.lon, 0);
    let dt = null, dd = null;
    const single = U.byResearch[r.research].length === 1 || /whiteman|bishop/.test(r.id);
    if (r.fate && single && !/patrol/.test(F.kind) && r.id !== 'us_p40_dains') {
      const tEnd = r.landings.length ? r.landings[r.landings.length - 1] : r.fate.t, pe = r.fate.pos || f.getPosition(f.t1, v3).toArray();
      dt = tEnd - T(last.t); dd = Math.hypot(pe[0] - lw.x, pe[2] - lw.z);
      // compared where the research's last point is the landing itself (the north-shore patrols end at Kaena Point in the research)
      if (r.landings.length || r.fate.kind === 'ditched') { if (/Kaena/.test(last.note || '')) { dt = null; dd = null; } else { nLand++; if (last.t === '09:45') worstQ = Math.max(worstQ, Math.abs(dt)); else worstT = Math.max(worstT, Math.abs(dt)); worstD = Math.max(worstD, dd); } }
    }
    console.log(`  ${pad(r.id, 22)} ${pad(r.research, 22)} ${pad(r.takeoffs.map(ck).join(' '), 20)} ${pad(r.landings.map(ck).join(' '), 20)} ${pad(r.fate ? `${r.fate.kind} ${ck(r.fate.t)}` : 'airborne at end', 21)} ${pad(`${last.t} ${(last.note || '').slice(0, 12)}`, 19)} ${lp(dt == null ? '-' : dt.toFixed(0), 5)} ${lp(dd == null ? '-' : dd.toFixed(0), 7)}`);
  }
  ok(worstT <= 90, `landings and ditchings: at most ${worstT.toFixed(0)} s from the research time (${nLand} aircraft)`);
  ok(worstQ <= 300, `the SBDs the research lands at Ford Island "at 09:45" touch down one after another from 09:45:00, the last ${worstQ.toFixed(0)} s later`);
  ok(worstD <= 1600, `   ... and at most ${worstD.toFixed(0)} m from the research position of the field (touchdown point on the runway used)`);
  const by = (re) => U.flights.filter((r) => re.test(r.id)), at = (l, rw) => l.filter((r) => r.landedAt && rw.test(r.landedAt)).length;
  const b17 = by(/^us_b17_/), RT = R.totals.b17Flight;
  ok(b17.length === RT.aircraft && at(b17, /hickam/) === RT.landedHickam && at(b17, /haleiwa/) === RT.landedHaleiwa && at(b17, /bellows/) === RT.landedBellows && at(b17, /kahuku/) === RT.landedKahukuGolfCourse, `B-17s: ${b17.length} (research ${RT.aircraft}); Hickam ${at(b17, /hickam/)} (${RT.landedHickam}), Haleiwa ${at(b17, /haleiwa/)} (${RT.landedHaleiwa}), Bellows ${at(b17, /bellows/)} (${RT.landedBellows}), Kahuku golf course ${at(b17, /kahuku/)} (${RT.landedKahukuGolfCourse})`);
  ok(b17.filter((r) => r.id === 'us_b17_swenson' && r.fate.kind === 'crashed').length === 1 && plan.fires.some((f) => f.id === 'us_b17_swenson_burning'), "Swenson's B-17C burns on the runway at Hickam (the one B-17 destroyed)");
  const sbd = by(/^us_sbd_/), RS = R.totals.enterpriseSbds, down = sbd.filter((r) => r.fate && /shot_down|crashed/.test(r.fate.kind)).length, ditched = sbd.filter((r) => r.fate && r.fate.kind === 'ditched').length;
  ok(sbd.length === RS.launched && down === RS.lostToJapanese && ditched === RS.lostToAmericanFire && at(sbd, /burns/) === RS.landedKauai && at(sbd, /ford|hickam/) === RS.landedOahu, `SBDs: ${sbd.length} (research ${RS.launched}); lost to the Japanese ${down} (${RS.lostToJapanese}), to American fire ${ditched} (${RS.lostToAmericanFire}), landed Kauai ${at(sbd, /burns/)} (${RS.landedKauai}), landed Oahu ${at(sbd, /ford|hickam/)} (${RS.landedOahu})`);
  const ftr = by(/^us_p(40|36)_/), lost = ftr.filter((r) => r.fate && /shot_down|crashed/.test(r.fate.kind)).map((r) => r.id);
  ok(lost.length === R.totals.armyFighters.lostInAir, `Army fighters: ${ftr.length} aircraft flights by ${new Set(ftr.map((r) => r.research)).size} pilots, ${ftr.reduce((a, r) => a + Math.max(1, r.takeoffs.length), 0)} sorties; lost in the air ${lost.length} (research ${R.totals.armyFighters.lostInAir}): ${lost.join(', ')}`);
  for (const [id, t, tol] of [['us_p40_welch', '08:30', 45], ['us_p40_taylor', '08:30', 45], ['us_p36_sanders', '08:50', 45], ['us_p36_brown', '09:10', 45], ['us_p36_moore', '09:05', 45], ['us_p40_dains', '08:50', 45], ['us_p40_whiteman', '09:05', 200], ['us_p40_bishop', '09:06', 200]]) { const r = U.flights.find((x) => x.id === id); ok(r && Math.abs(r.takeoffs[0] - T(t)) <= tol, `${pad(id, 18)} lifts off ${ck(r && r.takeoffs[0])} (research ${t}${tol > 60 ? '; follows the Zero pass of plan.wave2.handoff' : ''})`); }

  console.log('\n-- KILLS AND FIGHTS cross-referenced to the Japanese flights --');
  for (const k of U.kills) {
    const a = plan.flightById.get(k.by), v = plan.flightById.get(k.victim), pa = a.getPosition(k.t - 0.5, new THREE.Vector3()), pv = v.getPosition(k.t - 0.5, new THREE.Vector3()), vv = v.getVelocity(k.t - 0.5, new THREE.Vector3());
    const sep = pa.distanceTo(pv), behind = vv.dot(pv.clone().sub(pa)) > 0, lost = v.fate && /shot_down|crashed|ditched/.test(v.fate.kind);
    ok(sep < 350 && behind && lost && v.fate.t - k.t < 240 && a.state(k.t - 1).firing, `${pad(k.by, 17)} fires on ${pad(k.victim, 18)} at ${ck(k.t)}: ${sep.toFixed(0)} m astern, victim ${v.fate ? `${v.fate.kind} ${ck(v.fate.t)}` : 'has no fate'}${k.credited ? '' : ' (not an official credit)'}`);
  }
  const H2 = (plan.wave2 && plan.wave2.handoff) || [];
  if (H2.length) ok(H2.filter((h) => h.kind === 'kill').every((h) => U.kills.some((k) => k.victim === h.victim)), `every fighter kill of plan.wave2.handoff has its American attacker (${H2.filter((h) => h.kind === 'kill').length})`);
  console.log(`  research credits: ${JSON.stringify(R.totals.armyFighters.creditedTo)}; flown onto a Japanese victim: ${U.kills.length}; fired without a victim in the plan (meeting points for the wave builders):`);
  for (const m of U.meetings) console.log(`      ${pad(m.by, 17)} ${ck(m.t0)} - ${ck(m.t1)} ${m.pos ? `[${m.pos.map((x) => x.toFixed(0)).join(', ')}]` : ''} ${m.note}`);
  for (const n of U.notes) console.log('  note ', n);

  // ---- 7. physics, terrain, perf ---------------------------------------------------------------------------------------------
  console.log('\n-- TERRAIN CLEARANCE AND FLIGHT PHYSICS (validate.js, American flights only) --');
  const rep = validatePlan(plan, app, {}), pr = rep.problems.filter((p) => mine(p.id));
  const byCode = {}; for (const p of pr) (byCode[`${p.severity} ${p.code}`] = byCode[`${p.severity} ${p.code}`] || []).push(p);
  for (const [k, l] of Object.entries(byCode).sort()) console.log(`  ${pad(k, 24)} ${lp(l.length, 4)}  ${l.slice(0, 3).map((p) => `${p.id} ${p.t != null ? ck(p.t) : ''}`).join('; ')}`);
  ok(!pr.some((p) => p.code === 'underground'), 'no American aircraft flies through the terrain');
  ok(!pr.some((p) => p.severity === 'error' && /over_g|too_fast|overspeed|jump|gap/.test(p.code)), 'no over-g, overspeed or path jumps');
  const fl = plan.flights.filter((f) => mine(f.id)), q = new THREE.Quaternion(); let n = 0; const tp = performance.now();
  for (let k = 0; k < 40; k++) for (const f of fl) { const t = f.t0 + ((f.t1 - f.t0) * (k + 0.5)) / 40; f.getPosition(t, v3); f.getQuaternion(t, q); f.state(t); n++; }
  const us = ((performance.now() - tp) / n) * 1000;
  let peak = 0, tPeak = 0; for (let t = T('06:00'); t <= T('11:00'); t += 30) { const c = fl.filter((f) => t >= f.t0 && t <= f.t1).length; if (c > peak) { peak = c; tPeak = t; } }
  console.log(`\n-- PERFORMANCE --\n  build of the whole plan ${buildMs.toFixed(0)} ms; getters ${us.toFixed(2)} microseconds per aircraft (position + quaternion + state); at most ${peak} American flights active (${ck(tPeak)}); ${plan.parked.length} parked; ${AA.length} ground AA sites; ${pf.length} aircraft fires`);
  ok(us < 25 && plan.parked.length <= 400 && AA.length <= 200, 'within budget (getters < 25 us, parked <= 400, ground AA sites <= 200)');
}

// ---- dump for the plots ------------------------------------------------------------------------------------------------------
if (val('dump')) {
  const tracks = [];
  for (const f of plan.flights.filter((x) => mine(x.id))) { const pts = []; for (let t = Math.max(f.t0, T('06:00')); t <= Math.min(f.t1, T('11:00')); t += 15) { f.getPosition(t, v3); pts.push([Math.round(v3.x), Math.round(v3.z), Math.round(v3.y), t]); } tracks.push({ id: f.id, type: f.type, fate: f.fate ? f.fate.kind : null, pts }); }
  fs.writeFileSync(val('dump'), JSON.stringify({
    parked: P.map((p) => ({ id: p.id, base: p.base, type: p.type, model: p.info.model, pos: p.pos, heading: p.heading, span: p.info.span, length: p.info.length, fate: p.fate, afloat: !!p.info.afloat })),
    reserved: G.reserved, aprons: ins.aprons, runways: ins.runways, aa: G.aa, honolulu: G.honolulu, sea: G.sea, tracks, kills: U ? U.kills : [], meetings: U ? U.meetings : [],
    buildings: blds.map((b) => ({ x: b.x, z: b.z, h: b.headingDeg, L: b.length, W: b.width })),
  }));
  console.log(`\ndump written: ${val('dump')}`);
}
console.log(`\n${fails ? `${fails} ASSERTION(S) FAILED` : 'ALL ASSERTIONS PASSED'}`);
process.exit(fails ? 1 : 0);
