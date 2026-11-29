#!/usr/bin/env node
// Second-wave check: builds the plan in node with the real terrain and the ships system's entities, prints the tables and
// asserts the invariants against research/wave2.json (through data/wave2.json).
//
//   node --import ./tools/node-three.mjs tools/wave2-check.mjs [--all] [--dump FILE.json] [--max N]
//     --all    build every builder module present (default: wave2 only)      --dump   sampled paths, impacts, losses for tools/w2-plot.py
// Exit code 1 when an assertion fails.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createNodeApp, ROOT } from './node-env.mjs';
import pre from './w2-pre.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { validatePlan } from '../src/systems/battle/validate.js';
import { T, fmtClock } from '../src/core/timeutil.js';
import { toWorld, KT } from '../src/core/geo.js';

const args = process.argv.slice(2), flag = (k) => args.includes(`--${k}`), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const clock = (t) => (t == null ? '   -    ' : fmtClock(t, true)), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${msg}`); return c; };

const app = await createNodeApp({ requireTerrain: true });
await pre(app);
const cfg = await app.loadJSON('data/wave2.json');
const t0 = performance.now();
const { plan } = await buildPlan(app, { mode: flag('all') ? null : 'wave2' });
const buildMs = performance.now() - t0;
const W2 = plan.wave2, mine = plan.flights.filter((f) => f.wave === 2 && f.side === 'jp');
const p = new THREE.Vector3(), q = new THREE.Vector3(), H = app.height, ground = (x, z) => Math.max(0, H.at(x, z));
console.log(`\n== SECOND WAVE == built from [${plan.sources.join(', ')}] in ${buildMs.toFixed(0)} ms: ${mine.length} aircraft, ${plan.ordnance.length} ordnance, ${plan.impacts.length} impacts, ${plan.strafes.length} strafes, ${plan.fires.length} fires; fleetops.js ${W2.fleetops ? 'present' : 'absent (own deck staging)'}`);

// ---- 1. counts ---------------------------------------------------------------------------------------------------------
console.log('\n-- COUNTS (research/wave2.json) --');
const RT = cfg.meta.researchTotals, TY = { a6m: 'A6M2', d3a: 'D3A1', b5n: 'B5N2_level' };
for (const g of cfg.groups) { const n = mine.filter((f) => f.group === g.id).length; ok(n === g.count, `${pad(g.id, 26)} ${pad(g.carrier, 8)} ${g.type}  ${n} aircraft (research ${g.count} of ${g.planned} planned)`); }
for (const ty of ['a6m', 'd3a', 'b5n']) ok(mine.filter((f) => f.type === ty).length === RT.byType[TY[ty]], `${ty}: ${mine.filter((f) => f.type === ty).length} (research ${RT.byType[TY[ty]]})`);
ok(mine.length === RT.total, `total ${mine.length} (research ${RT.total})`);

// ---- 2. launch / recovery ------------------------------------------------------------------------------------------------
console.log('\n-- LAUNCH AND RECOVERY --');
for (const L of W2.launch) { const R = W2.recovery.find((r) => r.carrier === L.carrier); console.log(`  ${pad(L.carrier, 8)} ${lp(L.aircraft, 2)} off ${clock(L.first)} - ${clock(L.last)} every ${L.intervalS.toFixed(1)} s ${L.onDeck ? '' : '(no carrier entity: airborne start)'} | ${lp(R.recovered, 2)} back aboard ${clock(R.first)} - ${clock(R.last)}`); }
ok(W2.launch.every((L) => L.first >= T('07:15') && L.last <= T('07:25')), 'all take-offs between 07:15 and 07:25 (research: 07:15, all airborne 07:25)');
const recs = W2.recovery.filter((r) => r.recovered);
ok(recs.every((r) => r.first >= T('11:10') && r.last <= T('12:20')), `recovery ${clock(Math.min(...recs.map((r) => r.first)))} - ${clock(Math.max(...recs.map((r) => r.last)))} inside the researched window (${cfg.recovery.window})`);
const fates = {}; for (const f of mine) { const k = f.fate ? f.fate.kind : 'none'; fates[k] = (fates[k] || 0) + 1; }
console.log('  fates: ' + Object.entries(fates).map(([k, v]) => `${k} ${v}`).join(', '));
ok((fates.recovered || 0) === RT.total - RT.losses, `${fates.recovered || 0} recovered (research ${RT.total} - ${RT.losses} = ${RT.total - RT.losses})`);

// ---- 3. waypoint residuals ---------------------------------------------------------------------------------------------------
console.log('\n-- WAYPOINT RESIDUALS (lead of each group = its guide; closest passage to each research waypoint) --');
console.log('  group                      list   research   passes    dt(s)  miss(m)  alt  note');
let worst = 0;
for (const g of cfg.groups) {
  const gd = W2.guides.find((x) => x.group === g.id), sh = g.timeShiftS || 0;
  const rows = [];
  const one = (f, w, i, list) => {
    if (!f || w.launch || w.recovery) return;
    const wp = toWorld(w.lat, w.lon, 0, q), tw = T(w.t);
    let best = 1e12, tb = tw;
    for (let t = Math.max(f.t0, tw + sh - 420); t <= Math.min(f.t1, tw + sh + 420); t += 2) { f.getPosition(t, p); const d = Math.hypot(p.x - wp.x, p.z - wp.z); if (d < best) { best = d; tb = t; } }
    f.getPosition(tb, p);
    rows.push({ list, t: w.t, tb, dt: tb - tw, d: best, alt: p.y, hold: !!w.hold, note: (w.note || '').slice(0, 48), i });
  };
  g.route.forEach((w, i) => one(gd.out[0], w, i, 'route'));
  g.egress.forEach((w, i) => { if (i >= (g.backFrom || 0)) one(gd.back || gd.out[0], w, i, 'egress'); });
  for (const r of rows) {
    const dep = r.list === 'route' && r.i === 1, pinned = r.list === 'route' ? r.i >= g.deployIndex : true, far = r.d > 2500 || Math.abs(r.dt - (r.list === 'route' ? sh : 0)) > 75;
    if (pinned && !r.hold && r.list === 'route') worst = Math.max(worst, r.d);
    if (flag('wp') || far || r.i === g.deployIndex || r.i === g.route.length - 1) console.log(`  ${pad(g.id, 26)} ${pad(r.list, 6)} ${pad(r.t, 9)} ${clock(r.tb)} ${lp(r.dt.toFixed(0), 6)} ${lp(r.d.toFixed(0), 8)} ${lp(r.alt.toFixed(0), 5)} ${dep ? '[form-up at own carrier] ' : ''}${r.hold ? '[hold] ' : ''}${r.note}`);
  }
  if (sh) console.log(`  ${pad(g.id, 26)} declared time shift ${sh} s: ${g.shiftBasis}`);
}
ok(worst < 2500, `largest miss at a timed route waypoint from the deployment point on: ${worst.toFixed(0)} m (limit 2,500 m; add --wp for every waypoint)`);

// ---- 4. documented hits ------------------------------------------------------------------------------------------------------
console.log('\n-- DOCUMENTED SECOND-WAVE HITS (ships timeline) -> delivered by --');
const hits = app.getSystem('ships').hits.filter((h) => h.t >= T('08:30') && ['bomb', 'near_miss', 'crash'].includes(h.kind));
const KIND = { bomb: 'bomb_hit', near_miss: 'bomb_water', crash: 'aircraft_crash' };
let delivered = 0, moving = 0, expectUndeliverable = 0;
for (const h of hits) {
  const E = app.registry.get(h.targetId);
  const cands = plan.impacts.filter((i) => i.by && i.by.startsWith('w2_') && i.targetId === h.targetId && (i.kind === KIND[h.kind] || (h.kind === 'near_miss' && i.kind === 'bomb_ground')) && Math.abs(i.t - h.t) <= 30);   // bt3: a near miss on a dry dock's wall is a ground burst
  let best = null;
  for (const i of cands) { const w = E.localToWorld(i.t, h.local, new THREE.Vector3()); const d = Math.hypot(i.pos[0] - w.x, i.kind === 'bomb_ground' ? 0 : i.pos[1] - w.y, i.pos[2] - w.z); if (!best || d < best.d) best = { i, d }; }   // bt3: ground bursts sit on the coping, above the record's waterline point
  const und = cfg.dive.undeliverable.find((u) => u.target === h.targetId && u.t === clock(h.t));
  const mv = E.state(h.t).underway;
  if (best && best.d <= 15) { delivered++; if (mv) moving++; const f = plan.flightById.get(best.i.by); console.log(`  ${clock(h.t)} ${pad(h.targetId, 13)} ${pad(h.kind, 9)} ${pad(best.i.by, 20)} ${pad(f.tail, 8)} dt ${lp((best.i.t - h.t).toFixed(1), 5)} s  miss ${best.d.toFixed(1)} m ${mv ? `(under way, ${(E.state(h.t).speed / KT).toFixed(1)} kn)` : ''}`); }
  else if (und) { expectUndeliverable++; console.log(`  ${clock(h.t)} ${pad(h.targetId, 13)} ${pad(h.kind, 9)} -- not deliverable: ${und.why}`); }
  else ok(false, `${clock(h.t)} ${h.targetId} ${h.kind}: no second-wave impact within 30 s / 15 m${best ? ` (nearest ${best.d.toFixed(0)} m)` : ''}`);
}
ok(delivered + expectUndeliverable === hits.length, `${delivered} of ${hits.length} documented hits delivered within 30 s / 15 m (${moving} on ships under way); ${expectUndeliverable} precede the wave`);
const extra = plan.impacts.filter((i) => /from the ships system/.test(i.note) && i.t >= T('08:55') && i.t <= T('09:28') && i.kind !== 'magazine_explosion');
ok(extra.length === 0, `no documented hit of 08:55-09:28 is left to the ships system's stand-in impact (${extra.length}: ${extra.map((i) => i.targetId + ' ' + clock(i.t)).join(', ')})`);
const shaw = plan.impacts.find((i) => i.id === 'w2_shaw_magazine');
ok(shaw && shaw.kind === 'magazine_explosion' && !shaw.ordnanceId && Math.abs(shaw.size - 15) < 1 && plan.impacts.filter((i) => i.targetId === 'shaw' && i.kind === 'magazine_explosion').length === 1, `Shaw magazine explosion ${shaw ? clock(shaw.t) : '-'} size ${shaw ? shaw.size : '-'}, from the fire (no ordnance), once`);
console.log('  dive-bombing by unit: ' + cfg.groups.filter((g) => g.role === 'dive_bomber').map((g) => { const J = W2.jobs.filter((j) => j.group === g.id); return `${g.carrier} ${J.filter((j) => j.result === 'hit').length} hits / ${J.filter((j) => j.result === 'near_miss').length} near / ${J.filter((j) => j.result === 'miss').length} miss`; }).join('; '));
const jw = W2.jobs.map((j) => ({ j, dt: Math.abs(j.t - j.tWant), d: j.pos ? Math.hypot(j.pos[0] - j.want[0], j.pos[2] - j.want[2]) : 0 }));
ok(jw.every((x) => x.dt < 1.5 && x.d < 3), `all ${jw.length} dive bombs strike where and when planned (worst ${Math.max(...jw.map((x) => x.dt)).toFixed(2)} s, ${Math.max(...jw.map((x) => x.d)).toFixed(1)} m)`);
const dv = W2.jobs.map((j) => j.dive).filter(Boolean);
console.log(`  dives: angle ${Math.min(...dv.map((d) => d.diveAngle)).toFixed(0)}-${Math.max(...dv.map((d) => d.diveAngle)).toFixed(0)} deg, release ${Math.min(...dv.map((d) => d.releaseAlt)).toFixed(0)}-${Math.max(...dv.map((d) => d.releaseAlt)).toFixed(0)} m at ${(Math.min(...dv.map((d) => d.releaseSpeed)) / KT).toFixed(0)}-${(Math.max(...dv.map((d) => d.releaseSpeed)) / KT).toFixed(0)} kn, pull-out ${Math.min(...dv.map((d) => d.pullG)).toFixed(1)}-${Math.max(...dv.map((d) => d.pullG)).toFixed(1)} g bottoming at ${Math.min(...dv.map((d) => d.bottom)).toFixed(0)}-${Math.max(...dv.map((d) => d.bottom)).toFixed(0)} m`);

// ---- 5. level bombing ---------------------------------------------------------------------------------------------------------
console.log('\n-- LEVEL BOMBING --');
for (const r of cfg.level.runs) {
  const B = W2.level.filter((b) => b.group === r.group && b.chutai === r.chutai), n = B.length, tm = B.reduce((a, b) => a + b.t, 0) / n;
  const cx = B.reduce((a, b) => a + b.pos[0], 0) / n, cz = B.reduce((a, b) => a + b.pos[2], 0) / n, by = {};
  for (const b of B) if (b.building) by[b.building] = (by[b.building] || 0) + 1;
  const lead = B.reduce((a, b) => (Math.hypot(b.pos[0] - r.aim.x, b.pos[2] - r.aim.z) < Math.hypot(a.pos[0] - r.aim.x, a.pos[2] - r.aim.z) ? b : a));
  console.log(`  ${pad(r.group.slice(3), 22)} div ${r.chutai + 1}  ${clock(tm)} (want ${r.tHit})  ${n} bombs (${B.filter((b) => b.kind === 'bomb250').length} x 250 kg, ${B.filter((b) => b.kind === 'bomb60').length} x 60 kg): ${B.filter((b) => b.surface === 'building').length} on buildings, ${B.filter((b) => b.surface === 'ground').length} ground, ${B.filter((b) => b.surface === 'water').length} water; centre ${Math.hypot(cx - r.aim.x, cz - r.aim.z).toFixed(0)} m from the aim point; ${Object.entries(by).map(([k, v]) => `${k} x${v}`).join(', ')}`);
  ok(Math.abs(tm - T(r.tHit)) < 4 && Math.hypot(lead.pos[0] - r.aim.x, lead.pos[2] - r.aim.z) < 12, `   leader's bomb on the aim point (${Math.hypot(lead.pos[0] - r.aim.x, lead.pos[2] - r.aim.z).toFixed(1)} m), pattern at ${clock(tm)}`);
}
const h1 = W2.level.filter((b) => b.building === 'kaneohe_hangar_1').length;
ok(h1 >= 2, `Kaneohe Hangar 1 takes ${h1} bombs (research: direct hits, burns out)`);

// ---- 6. strafing ------------------------------------------------------------------------------------------------------------
console.log('\n-- STRAFING PASSES --');
const st = {}; for (const s of W2.strafes) { const k = `${s.group.slice(3)} -> ${s.target}`; st[k] = st[k] || { n: 0, a: new Set(), t0: 1e9, t1: 0 }; st[k].n++; st[k].a.add(s.flight); if (s.t0 != null) { st[k].t0 = Math.min(st[k].t0, s.t0); st[k].t1 = Math.max(st[k].t1, s.t1); } }
for (const [k, v] of Object.entries(st)) console.log(`  ${pad(k, 40)} ${lp(v.n, 3)} passes by ${lp(v.a.size, 2)} aircraft  ${clock(v.t0)} - ${clock(v.t1)}`);

// ---- 7. losses --------------------------------------------------------------------------------------------------------------
console.log('\n-- LOSSES (research: 20 second-wave aircraft) --');
console.log('   n flight               crew                         research   crash     dt(s)  site miss  surface  how / by');
let lossOk = true;
for (const l of W2.losses) {
  const f = plan.flightById.get(l.flight), tr = T(l.tResearch.length === 5 ? l.tResearch + ':00' : l.tResearch), dt = l.tCrash - tr;
  const dh = l.documentedHit ? app.getSystem('ships').hits.find((h) => h.id === l.documentedHit) : null;
  const dm = dh ? Math.hypot(l.pos[0] - dh.pos[0], l.pos[2] - dh.pos[2]) : l.site ? Math.hypot(l.pos[0] - l.site.x, l.pos[2] - l.site.z) : null, tol = l.tolM || (l.documentedHit ? 15 : 700);
  const good = f && f.fate && ['shot_down', 'crashed', 'ditched'].includes(f.fate.kind) && Math.abs(dt) <= 120 && (dm == null || dm <= tol) && Math.abs(f.t1 - l.tCrash) < 400;
  if (!good) lossOk = false;
  console.log(`  ${lp(l.n, 2)} ${pad(l.flight, 20)} ${pad((l.crew || '').slice(0, 28), 28)} ${pad(l.tResearch, 8)} ${clock(l.tCrash)} ${lp(dt.toFixed(0), 6)} ${lp(dm == null ? 'n/a' : dm.toFixed(0) + ' m', 9)}  ${pad(l.surface, 7)} ${pad(l.how, 11)} ${l.by || ''}${good ? '' : '  <-- FAIL'}${l.site ? '' : ' [site: ' + (l.siteBasis || 'interpolated').slice(0, 60) + ']'}`);
}
ok(W2.losses.length === RT.losses && lossOk, `${W2.losses.length} losses, each within 120 s of the researched time and at the researched site where one is known`);
const lt = {}; for (const l of W2.losses) { const f = plan.flightById.get(l.flight); lt[f.type] = (lt[f.type] || 0) + 1; }
ok(lt.d3a === RT.lossesByType.D3A1 && lt.a6m === RT.lossesByType.A6M2 && !lt.b5n, `by type: ${lt.d3a} D3A1, ${lt.a6m} A6M2, ${lt.b5n || 0} B5N2 (research ${RT.lossesByType.D3A1} / ${RT.lossesByType.A6M2} / ${RT.lossesByType.B5N2 || 0})`);
const lc = {}; for (const l of W2.losses) { const k = `${l.carrier} ${l.type}`; lc[k] = (lc[k] || 0) + 1; } const rc = {}; for (const l of cfg.losses) { const k = `${l.carrier} ${l.type}`; rc[k] = (rc[k] || 0) + 1; }
ok(JSON.stringify(Object.entries(lc).sort()) === JSON.stringify(Object.entries(rc).sort()), 'by carrier and type: ' + Object.entries(lc).map(([k, v]) => `${k} ${v}`).join(', '));
const crashFires = plan.fires.filter((f) => /_wreck$/.test(f.id) && f.id.startsWith('w2_')), crashImp = plan.impacts.filter((i) => i.kind === 'aircraft_crash' && i.by && i.by.startsWith('w2_'));
console.log(`  aircraft_crash impacts: ${crashImp.length}; wreck fires (on land / on Curtiss): ${crashFires.map((f) => f.id.replace('_wreck', '')).join(', ')}`);
console.log(`  hand-offs to the US air module (${W2.handoff.length}):`); for (const h of W2.handoff) console.log(`    ${clock(h.t)} ${pad(h.kind, 15)} ${h.victim && h.victim.startsWith('w2_') ? `${h.victim} <- ${h.by}` : `${h.by} -> ${String(h.victim).slice(0, 70)}`}`);
const smoky = mine.filter((f) => !['shot_down', 'crashed', 'ditched'].includes(f.fate ? f.fate.kind : '') && f.state(f.t1 - 400).smoke > 0.01).length;
ok(Math.abs(smoky - cfg.damaged.count) <= 2, `${smoky} surviving aircraft carry battle damage (state.smoke > 0) - research ${cfg.damaged.count} (${W2.damaged.filter((d) => d.heavy).length} of them trailing heavy smoke for a while)`);

// ---- 8. terrain, physics, plan audit ----------------------------------------------------------------------------------------------
console.log('\n-- TERRAIN CLEARANCE AND PLAN AUDIT --');
const byRole = {};
for (const f of mine) {
  for (let t = Math.max(f.t0, T('08:44')); t <= Math.min(f.t1, T('09:02')); t += 2) {
    f.getPosition(t, p); const g = ground(p.x, p.z);
    if (g < 250) continue;
    const k = f.role; byRole[k] = byRole[k] || { min: 1e9, id: null, t: 0, g: 0 };
    if (p.y - g < byRole[k].min) byRole[k] = { min: p.y - g, id: f.id, t, g };
  }
}
for (const [k, v] of Object.entries(byRole)) console.log(`  Koolau crossing, ${pad(k, 12)} least clearance ${v.min.toFixed(0)} m over ${v.g.toFixed(0)} m terrain (${v.id} at ${clock(v.t)})`);
ok(Object.values(byRole).every((v) => v.min > 600), 'every aircraft crosses the Koolau Range more than 600 m above the terrain');
let lowest = { agl: 1e9 };
for (const f of mine) { if (f.fate && f.fate.kind !== 'recovered') continue; for (let t = Math.max(f.t0, T('08:40')); t <= Math.min(f.t1, T('10:00')); t += 1) { f.getPosition(t, p); const a = p.y - ground(p.x, p.z); if (a < lowest.agl) lowest = { agl: a, id: f.id, t, x: p.x, z: p.z }; } }
ok(lowest.agl > 6, `lowest point of any surviving aircraft over Oahu 08:40-10:00: ${lowest.agl.toFixed(1)} m above the surface (${lowest.id} at ${clock(lowest.t)}, x ${lowest.x.toFixed(0)} z ${lowest.z.toFixed(0)})`);
const tv = performance.now();
const rep = validatePlan(plan, app, { physics: true });
const others = rep.problems.filter((x) => !(x.id || '').startsWith('w2_') && x.severity === 'error').length;
rep.problems = rep.problems.filter((x) => (x.id || '').startsWith('w2_') || x.id === 'wave2');      // this check is about the second wave only
if (others) console.log(`  (${others} errors of other builders' records are not counted here: see tools/plan-check.mjs)`);
const cnt = {}; for (const pr of rep.problems) { const k = `${pr.severity}:${pr.code}`; (cnt[k] = cnt[k] || []).push(pr); }
console.log(`  validatePlan (${(performance.now() - tv).toFixed(0)} ms): ` + Object.entries(cnt).filter(([k]) => !k.startsWith('info')).map(([k, v]) => `${k} x${v.length}`).join(', '));
const maxShow = +(val('max', 3));
for (const [k, v] of Object.entries(cnt)) if (!k.startsWith('info')) for (const pr of v.slice(0, k.startsWith('error') ? Math.max(maxShow, 6) : maxShow)) console.log(`    ${pad(k, 22)} ${pad(pr.id || '', 22)} ${clock(pr.t)} ${String(pr.msg).slice(0, 190)}`);
const errs = rep.problems.filter((x) => x.severity === 'error'), prox = errs.filter((x) => x.code === 'proximity' || x.code === 'stall');
ok(errs.length === 0, `validatePlan: ${errs.length} errors in all (${errs.length - prox.length} other than proximity / stall: no underground, low, velocity or position jump, over-g, gap, late ...), ${rep.problems.filter((x) => x.severity === 'warning').length} warnings`);
console.log(`  note  known issues (README): ${prox.filter((x) => x.code === 'proximity').length} proximity errors (two aircraft closer than about half a wing span on a 5 s sample), ${prox.filter((x) => x.code === 'stall').length} aircraft below the stall for some seconds (${prox.filter((x) => x.code === 'stall' && x.t < T('07:30')).length} while joining up after take-off, the rest for a sample or two inside a formation turn)`);

// ---- 9. performance ------------------------------------------------------------------------------------------------------------------
console.log('\n-- PERFORMANCE --');
{
  const qq = new THREE.Quaternion(); let n = 0; const N = 40000, a = performance.now();
  for (let k = 0; n < N; k++) for (const f of mine) { const t = f.t0 + ((k * 0.61803 + n * 0.001) % 1) * (f.t1 - f.t0); f.getPosition(t, p); f.getQuaternion(t, qq); f.state(t); if (++n >= N) break; }
  const us = ((performance.now() - a) * 1000) / n;
  let maxAct = 0, tAct = 0, maxOrd = 0, tOrd = 0;
  for (let t = T('07:00'); t <= T('12:30'); t += 15) { const na = plan.activeFlights(t).filter((f) => f.wave === 2).length; if (na > maxAct) { maxAct = na; tAct = t; } }
  for (let t = T('08:54'); t <= T('09:25'); t += 0.5) { const no = plan.ordnanceActive(t).length; if (no > maxOrd) { maxOrd = no; tOrd = t; } }
  console.log(`  build ${buildMs.toFixed(0)} ms; getPosition + getQuaternion + state ${us.toFixed(2)} us per aircraft; most second-wave aircraft active at once ${maxAct} (${clock(tAct)}); most ordnance in the air ${maxOrd} (${clock(tOrd)})`);
  ok(buildMs < 4000, 'plan build under 4 s in node');
  ok(us < 25, 'getters under 25 microseconds per aircraft (167 aircraft = under 4.2 ms per frame worst case)');
  ok(maxOrd <= 110, 'at most 110 bombs in the air at once (two nine-plane patterns of seven bombs each overlap at 09:02:30)');
}

// ---- dump for the plots ---------------------------------------------------------------------------------------------------------------
if (val('dump')) {
  const out = { flights: [], impacts: [], losses: W2.losses, strafes: W2.strafes, jobs: W2.jobs.map((j) => ({ flight: j.flight, group: j.group, target: j.target, result: j.result, doc: !!j.doc, t: j.t, pos: j.pos })), level: W2.level, ships: [] };
  for (const f of mine) {
    const pts = [];
    for (let t = f.t0; t <= f.t1; t += (t >= T('08:38') && t <= T('09:50') ? 4 : 90)) { f.getPosition(t, p); pts.push([Math.round(t), Math.round(p.x), Math.round(p.y), Math.round(p.z), f.state(t).phase[0]]); }
    out.flights.push({ id: f.id, type: f.type, group: f.group, unit: f.unit, fate: f.fate ? f.fate.kind : null, pts });
  }
  for (const i of plan.impacts) if (i.by && i.by.startsWith('w2_') || i.id === 'w2_shaw_magazine') out.impacts.push({ t: i.t, kind: i.kind, pos: i.pos.map(Math.round), surface: i.surface, size: i.size, targetId: i.targetId });
  for (const id of ['nevada', 'akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku']) { const e = app.registry.get(id), tr = []; for (let t = T('07:00'); t <= T('12:30'); t += (id === 'nevada' ? 30 : 300)) { e.getPosition(t, p); tr.push([t, Math.round(p.x), Math.round(p.z)]); } out.ships.push({ id, tr }); }
  fs.writeFileSync(path.resolve(val('dump')), JSON.stringify(out));
  console.log(`\ndump written to ${val('dump')}`);
}
console.log(`\n${fails ? `${fails} ASSERTION(S) FAILED` : 'all second-wave assertions passed'}`);
process.exit(fails ? 1 : 0);
