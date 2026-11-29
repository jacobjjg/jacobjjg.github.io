#!/usr/bin/env node
// The whole morning in one table, from the built plan (all five builders, the ships fleet, the real terrain).
//
//   node --import ./tools/node-three.mjs tools/plan-report.mjs [--dump FILE.json] [--only ground,fleetops,wave1,wave2,usair]
//   python3 tools/plan-plot.py FILE.json OUTDIR          # 2D plots of the dump over the island / harbor rasters
//
// Sections: units (aircraft, take-off, landfall, attack window, targets, ordnance, hits, losses) - bases (parked, destroyed,
// damaged against research/airfields.json through plan.ground.counts) - documented ship hits against the plan - losses -
// the air encounters - carrier decks (both waves on one deck) - anti-aircraft fire over time - a sweep of every track
// (under water / inside the terrain).  Exit code 1 when a hard check fails.
import fs from 'node:fs';
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import pre from './w2-pre.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { T, fmtClock } from '../src/core/timeutil.js';
import { vecToHeading } from '../src/core/geo.js';

const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const ck = (t) => (t == null || !Number.isFinite(t) ? '   --   ' : fmtClock(t, true)), pad = (s, n) => String(s).padEnd(n), lp = (s, n) => String(s).padStart(n);
let fails = 0;
const ok = (c, msg) => { if (!c) fails++; console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${msg}`); return c; };

const app = await createNodeApp({ requireTerrain: true });
await pre(app);
const t0 = performance.now();
const { plan } = await buildPlan(app, { mode: val('only') });
const H = app.height, P = new THREE.Vector3(), V = new THREE.Vector3();
console.log(`\nPEARL HARBOR, 7 DECEMBER 1941 - THE PLAN AS BUILT   [${plan.sources.join(', ')}]  built in ${(performance.now() - t0).toFixed(0)} ms`);
console.log(`${plan.flights.length} flights, ${plan.parked.length} parked aircraft, ${plan.ordnance.length} ordnance, ${plan.impacts.length} impacts, ${plan.fires.length} fires, ${plan.strafes.length} strafing bursts, ${plan.aa.length} AA sites; ${ck(plan.t0)} - ${ck(plan.t1)}`);
const errs = plan.problems.filter((p) => p.severity === 'error');
ok(errs.length === 0, `no build errors (${errs.length})`); for (const e of errs.slice(0, 10)) console.log('        ', e.id, String(e.msg).slice(0, 200));

// ---- 1. units ----------------------------------------------------------------------------------------------------------
const ordBy = new Map(), strafeBy = new Map();
for (const x of plan.ordnance) (ordBy.get(x.by) || ordBy.set(x.by, []).get(x.by)).push(x);
for (const s of plan.strafes) (strafeBy.get(s.by) || strafeBy.set(s.by, []).get(s.by)).push(s);
const docBy = new Map(); for (const h of plan.hitsReport || []) if (h.delivered && h.by) docBy.set(h.by, (docBy.get(h.by) || 0) + 1);
const lostIds = new Set((plan.losses || []).map((l) => l.flight));
const landfall = (f) => {      // first moment over land inside the island raster (Japanese units coming from the sea)
  if (!f || f.side !== 'jp') return null;
  for (let t = Math.max(f.t0, T('06:30')); t < Math.min(f.t1, T('09:40')); t += 10) { f.getPosition(t, P); if (Math.abs(P.x) < 40000 && P.z > -45000 && P.z < 19000 && P.y > 30 && H.at(P.x, P.z) > 1) return t; }
  return null;
};
const units = [];
const seen = new Set();
for (const g of plan.groups.values()) { if (!g.memberIds.length) continue; units.push({ id: g.id, side: g.side, wave: g.wave, fl: g.memberIds.map((id) => plan.flightById.get(id)), leader: plan.flightById.get(g.leaderId) }); g.memberIds.forEach((id) => seen.add(id)); }
const loose = new Map(); for (const f of plan.flights) if (!seen.has(f.id)) { const k = `(${f.side}) ${f.role || f.type}`; (loose.get(k) || loose.set(k, []).get(k)).push(f); }
for (const [k, fl] of loose) units.push({ id: k, side: fl[0].side, wave: fl[0].wave, fl, leader: fl[0] });
units.sort((a, b) => (a.side === 'jp' ? 0 : 1) - (b.side === 'jp' ? 0 : 1) || (a.wave || 0) - (b.wave || 0) || (a.id < b.id ? -1 : 1));
console.log('\n== 1. UNITS ==');
console.log('  unit                       n  take-off            landfall  attack window       targets (weapons + strafing)                 ordnance              hit/near/miss  doc.hits  lost');
const tot = { n: 0, ord: 0, hit: 0, doc: 0, lost: 0 };
for (const u of units) {
  const offs = u.fl.map((f) => { const e = f.events.find((x) => x.type === 'takeoff_roll' || x.type === 'catapult'); return e ? e.t : null; }).filter((t) => t != null);
  const ord = u.fl.flatMap((f) => ordBy.get(f.id) || []), st = u.fl.flatMap((f) => strafeBy.get(f.id) || []);
  const times = [...ord.map((x) => x.t0), ...st.map((s) => s.t0)];
  const tg = new Map(); for (const x of [...ord, ...st]) { const k = x.targetId || '-'; tg.set(k, (tg.get(k) || 0) + 1); }
  const kinds = new Map(); for (const x of ord) kinds.set(x.kind, (kinds.get(x.kind) || 0) + 1);
  const res = (r) => ord.filter((x) => x.result === r).length, doc = u.fl.reduce((a, f) => a + (docBy.get(f.id) || 0), 0), lost = u.fl.filter((f) => lostIds.has(f.id)).length;
  tot.n += u.fl.length; tot.ord += ord.length; tot.hit += res('hit'); tot.doc += doc; tot.lost += lost;
  console.log(`  ${pad(u.id, 25)} ${lp(u.fl.length, 3)}  ${offs.length ? `${ck(Math.min(...offs))}-${ck(Math.max(...offs))}` : pad('(airborne at start)', 17)}  ${ck(landfall(u.leader))}  ${times.length ? `${ck(Math.min(...times))}-${ck(Math.max(...times))}` : pad('-', 17)}  ${pad([...tg.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} x${n}`).join(', ').slice(0, 44), 44)} ${pad([...kinds.entries()].map(([k, n]) => `${n} ${k}`).join(', ') + (st.length ? `${kinds.size ? ', ' : ''}${st.length} strafes` : ''), 21).slice(0, 21)} ${lp(`${res('hit') + res('dud')}/${res('near_miss')}/${res('miss')}`, 13)} ${lp(doc || '', 8)} ${lp(lost || '', 5)}`);
}
console.log(`  ${pad('TOTAL', 25)} ${lp(tot.n, 3)}  ordnance ${tot.ord}, hits ${tot.hit}, documented ship hits delivered ${tot.doc}, aircraft lost ${tot.lost}`);

// ---- 2. bases ----------------------------------------------------------------------------------------------------------
console.log('\n== 2. BASES: aircraft on the ground (plan.ground.counts; research/airfields.json through data/ground.json) ==');
if (plan.ground && plan.ground.counts) {
  const by = new Map();
  for (const c of plan.ground.counts) { const b = by.get(c.base) || by.set(c.base, { on: 0, flown: 0, parked: 0, hang: 0, d: 0, m: 0, rd: 0, rm: 0, burned: 0 }).get(c.base); b.on += c.onHand; b.flown += c.flown; b.parked += c.parked; b.hang += c.hangared; b.d += c.destroyed; b.m += c.damaged; b.rd += c.research.destroyed; b.rm += c.research.damaged; b.burned += c.outdoors ? c.outdoors.burned : 0; }
  console.log('  base                  on hand  flew  parked  hangar   destroyed (research)   damaged (research)   burning outdoors   claimed by the waves');
  const T2 = { on: 0, d: 0, m: 0, rd: 0, rm: 0 };
  for (const [base, b] of by) {
    const cl = plan.parked.filter((p) => p.base === base && p.info && p.info.by).length;
    console.log(`  ${pad(base, 21)} ${lp(b.on, 6)} ${lp(b.flown, 5)} ${lp(b.parked, 7)} ${lp(b.hang, 7)}   ${lp(b.d, 6)} (${lp(b.rd, 3)})          ${lp(b.m, 6)} (${lp(b.rm, 3)})        ${lp(b.burned, 6)}             ${lp(cl, 4)}`);
    T2.on += b.on; T2.d += b.d; T2.m += b.m; T2.rd += b.rd; T2.rm += b.rm;
  }
  console.log(`  ${pad('TOTAL', 21)} ${lp(T2.on, 6)}                         ${lp(T2.d, 6)} (${lp(T2.rd, 3)})          ${lp(T2.m, 6)} (${lp(T2.rm, 3)})`);
  ok(plan.ground.counts.every((c) => c.destroyed === c.research.destroyed && c.damaged === c.research.damaged), 'destroyed / damaged equal the research figures for every base and type');
  const burned = plan.parked.filter((p) => p.fate && p.fate.kind === 'burned'), fires = plan.fires.filter((f) => f.kind === 'aircraft' && !f.attach);
  const lit = burned.filter((p) => fires.filter((f) => Math.hypot(f.pos[0] - p.pos[0], f.pos[2] - p.pos[2]) < 5).length === 1).length;
  ok(lit === burned.length, `one Fire for each of the ${burned.length} aircraft that burn on the ground (${lit} have exactly one)`);
  ok(!plan.fires.some((f) => f.kind === 'aircraft' && /^w\d_fire_/.test(f.id)), 'no wave builder lights aircraft fires of its own');
} else console.log('  (ground builder not run)');

// ---- 3. documented ship hits ---------------------------------------------------------------------------------------------
console.log('\n== 3. DOCUMENTED HITS OF THE SHIPS SYSTEM AGAINST THE PLAN ==');
const HR = plan.hitsReport || [];
console.log(`  ${HR.filter((h) => h.delivered).length} of ${HR.length} records are delivered by an aircraft of the plan (weapon within 25 m and 30 s, or the aircraft itself for a crash)`);
for (const k of ['torpedo', 'bomb', 'near_miss', 'crash', 'magazine']) { const a = HR.filter((h) => h.kind === k); if (a.length) console.log(`    ${pad(k, 10)} ${lp(a.filter((h) => h.delivered).length, 3)} / ${lp(a.length, 3)}`); }
console.log('  not delivered:');
for (const h of HR.filter((x) => !x.delivered)) console.log(`    ${ck(h.t)}  ${pad(h.id, 22)} ${pad(h.kind, 10)} ${pad(h.target, 14)} ${h.why}`);
ok(HR.filter((h) => h.kind === 'torpedo' && !h.delivered).length === 0, 'every documented torpedo hit is delivered by an aircraft');
ok(plan.impacts.filter((i) => i.kind === 'magazine_explosion' && Math.abs(i.t - T('08:06:07')) < 30).length === 1, 'one magazine explosion at 08:06:07 (Arizona; Vestal is swept by it, not a second explosion)');
ok(!plan.impacts.some((i) => i.kind === 'aircraft_crash' && /monaghan/.test(i.id + (i.targetId || ''))), "Monaghan's ramming is not an aircraft crash");

// ---- 4. losses ----------------------------------------------------------------------------------------------------------
console.log('\n== 4. AIRCRAFT LOST (plan.losses) ==');
console.log('    #  down      hit       aircraft                 type  fate       by             attacker / nearest guns                         where');
for (const l of plan.losses || []) console.log(`  ${lp(l.n, 3)}  ${ck(l.t)}  ${ck(l.tHit)}  ${pad(l.flight, 24)} ${pad(l.type, 5)} ${pad(l.kind, 10)} ${pad(l.by, 14)} ${pad(l.byId || l.aaSites.slice(0, 2).join(', '), 46).slice(0, 46)}  ${String(l.site).slice(0, 34)}`);
const jl = (w) => (plan.losses || []).filter((l) => l.side === 'jp' && l.wave === w).length;
ok(jl(1) === 9 && jl(2) === 20, `Japanese losses: ${jl(1)} first wave, ${jl(2)} second wave (research 9 + 20 = 29)`);

// ---- 5. encounters ---------------------------------------------------------------------------------------------------------
console.log('\n== 5. AIR ENCOUNTERS: who fires at whom, range when the burst ends ==');
const U = plan.usair;
if (U) {
  let far = 0, blind = 0;
  for (const k of U.firing.slice().sort((a, b) => a.t0 - b.t0)) {
    let r = null; const a = plan.flightById.get(k.by), v = k.target ? plan.flightById.get(k.target) : null;
    if (a && v && a.isActive(k.t1 - 0.3) && v.isActive(k.t1 - 0.3)) { a.getPosition(k.t1 - 0.3, P); v.getPosition(k.t1 - 0.3, V); r = P.distanceTo(V); }
    if (!k.target) blind++; else if (r == null || r > 320) far++;
    console.log(`    ${ck(k.t0)}-${ck(k.t1).slice(3)}  ${pad(k.by, 22)} -> ${pad(k.target || '(nobody in the plan there)', 26)} ${r != null ? lp(r.toFixed(0), 5) + ' m' : '       '} ${k.kill ? 'shot down' : ''}`);
  }
  for (const h of (plan.wave2 && plan.wave2.handoff) || []) if (/shoots_down|strafes_takeoff|damages/.test(h.kind)) console.log(`    ${ck(h.t)}           ${pad(h.by, 22)} -> ${String(h.victim).slice(0, 70)}`);
  console.log(`  ${U.firing.length} bursts of the US air builder and the held-back first-wave fighters; ${blind} with no opponent in the plan, ${far} ending beyond 320 m`);
  console.log(`  still open (plan.usair.meetings without a Japanese aircraft): ${U.meetings.filter((m) => !/handoff/.test(m.note)).map((m) => `${m.by} ${ck(m.t0)}`).join('; ') || 'none'}`);
  ok(U.kills.every((k) => { const v = plan.flightById.get(k.victim); return v && v.fate && v.fate.kind === 'shot_down'; }), `each of the ${U.kills.length} American kills is a Japanese aircraft that falls`);
  ok((U.attackers || []).every((a) => a.by && a.range < 320), `each of the ${(U.attackers || []).length} American aircraft attacked in the air between the waves has a Japanese fighter firing within 320 m`);
}

// ---- 6. carrier decks -------------------------------------------------------------------------------------------------------
console.log('\n== 6. CARRIER DECKS (touchdown events of both waves) ==');
console.log('  carrier    wave 1: n  first     last       wave 2: n  first     last       gap between waves   closest two traps');
for (const c of ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku']) {
  const td = []; for (const f of plan.flights) for (const e of f.events) if (e.type === 'touchdown' && e.ship === c) td.push({ t: e.t, w: f.wave });
  td.sort((a, b) => a.t - b.t);
  const w1 = td.filter((x) => x.w === 1), w2 = td.filter((x) => x.w === 2);
  let gap = Infinity; for (let i = 1; i < td.length; i++) gap = Math.min(gap, td[i].t - td[i - 1].t);
  // Fuchida stays over the harbor and lands about 13:00, after the second wave: he is the one first-wave trap allowed behind it
  const late = w2.length ? w1.filter((x) => x.t > w2[0].t).length : 0, bulk = w1.slice(0, w1.length - late);
  const between = bulk.length && w2.length ? w2[0].t - bulk[bulk.length - 1].t : NaN;
  console.log(`  ${pad(c, 10)} ${lp(w1.length, 8)}  ${ck(w1.length ? w1[0].t : null)}  ${ck(w1.length ? w1[w1.length - 1].t : null)}  ${lp(w2.length, 8)}  ${ck(w2.length ? w2[0].t : null)}  ${ck(w2.length ? w2[w2.length - 1].t : null)}   ${lp((between / 60).toFixed(0), 6)} min       ${lp(gap.toFixed(0), 6)} s`);
  if (td.length) ok(gap >= 35 && !(between < 0) && late <= (c === 'akagi' ? 1 : 0), `${c}: no two traps closer than 35 s, the second wave lands after the first${late ? ` (${late} first-wave aircraft lands later: Fuchida, about 13:00)` : ''}`);
}
if (plan.wave2 && plan.wave2.aborts) console.log(`  second-wave aborts shown on deck: ${plan.wave2.aborts.map((a) => `${a.flight} (engine cut ${ck(a.t)}, struck below ${ck(a.struckBelow)})`).join('; ') || 'none'}`);
for (const f of plan.flights.filter((x) => x.type === 'e13a')) {
  const cat = f.events.find((e) => e.type === 'catapult'), E = app.registry.get(f.unit);
  let d = NaN; if (E && f.fate) { E.getPosition(f.fate.t, P); d = Math.hypot(P.x - f.fate.pos[0], P.z - f.fate.pos[2]); }
  console.log(`  scout ${pad(f.id, 14)} catapulted ${ck(cat && cat.t)} from ${f.unit}, alights ${ck(f.fate && f.fate.t)} ${d.toFixed(0)} m from her; reports ${f.events.filter((e) => e.type === 'radio_report').map((e) => ck(e.t)).join(', ')}`);
  ok(d < 900, `${f.id} is recovered beside her own ship`);
}

// ---- 7. anti-aircraft fire ---------------------------------------------------------------------------------------------------
if (plan.aaTimeline) {
  const A = plan.aaTimeline;
  console.log('\n== 7. ANTI-AIRCRAFT FIRE (rounds per second by caliber; sites firing) ==');
  console.log('  time     ' + A.calibers.map((c) => lp(c, 8)).join('') + '    sites');
  for (let i = 0; i < A.rows.length; i += 10) console.log(`  ${ck(A.t0 + i * A.dt)} ` + A.rows[i].map((v) => lp(v.toFixed(1), 8)).join('') + lp(A.sites[i], 9));
  const at = (c) => A.sites[Math.round((T(c) - A.t0) / A.dt)];
  ok(at('07:57') < 0.25 * at('08:10') && at('08:02') < at('08:10'), `the defence starts slowly: ${at('07:57')} sites firing at 07:57, ${at('08:02')} at 08:02, ${at('08:10')} at 08:10`);
  let hi = 0, n5 = 0; for (const a of plan.aa) if (a.caliber === '5in' || a.caliber === '3in') { const r = plan.aaAim(a, T('09:01')); if (r) { n5++; if (r.alt > 2000) hi++; } }
  console.log(`  09:01: ${n5} heavy guns have a target (plan.aaAim), ${hi} of them above 2,000 m (the horizontal bombers)`);
}

// ---- 8. sweep of every track ------------------------------------------------------------------------------------------------
console.log('\n== 8. SWEEP: every airborne aircraft every 5 s ==');
{
  let under = 0, inside = 0, n = 0; const bad = new Map();
  for (const f of plan.flights) for (let t = Math.ceil(f.t0 / 5) * 5; t <= f.t1; t += 5) {
    const ph = f.phaseAt(t); if (ph !== 'cruise' && ph !== 'attack' && ph !== 'egress') continue;
    f.getPosition(t, P); n++;
    const g = H.at(P.x, P.z);
    if (P.y < -0.5) { under++; bad.set(f.id, `under water ${ck(t)}`); } else if (g > 0 && P.y < g + 3) { inside++; bad.set(f.id, `inside the terrain ${ck(t)} (${(P.y - g).toFixed(0)} m)`); }
  }
  console.log(`  ${n} samples; ${under} under water, ${inside} below 3 m above the ground`);
  for (const [id, w] of [...bad].slice(0, 12)) console.log(`    ${id}: ${w}`);
  ok(under === 0 && inside === 0, 'nobody under water, no path through a mountain');
}

// ---- dump for the plots ---------------------------------------------------------------------------------------------------
if (val('dump')) {
  const snap = (tc, rect, trailS) => {
    const t = T(tc), out = [];
    for (const f of plan.activeFlights(t)) {
      const ph = f.phaseAt(t); if (ph === 'deck' || ph === 'gone') continue;
      f.getPosition(t, P); if (P.x < rect[0] || P.x > rect[1] || P.z < rect[2] || P.z > rect[3]) continue;
      f.getVelocity(t, V);
      const trail = []; for (let u = Math.max(f.t0, t - trailS); u <= t; u += trailS / 24) { f.getPosition(u, P); trail.push([Math.round(P.x), Math.round(P.z)]); }
      f.getPosition(t, P);
      out.push({ id: f.id, side: f.side, wave: f.wave, type: f.type, role: f.role, x: Math.round(P.x), y: Math.round(P.y), z: Math.round(P.z), hdg: Math.round(vecToHeading(V.x, V.z)), ph, trail });
    }
    return { t: tc, rect, flights: out };
  };
  const ISL = [-40960, 40960, -45568, 19968], HAR = [-4200, 4200, -2600, 5800];
  const ships = app.registry.list('ship').filter((s) => s.side === 'us' && s.length > 60).map((s) => { const p = s.getPosition(T('07:57')); return { id: s.id, x: p.x, z: p.z, hdg: s.state(T('07:57')).heading, len: s.length, beam: s.beam }; }).filter((s) => s.x > HAR[0] && s.x < HAR[1] && s.z > HAR[2] && s.z < HAR[3]);
  const D = { island: ['07:40', '07:55', '08:05', '08:25', '09:00', '09:20'].map((c) => snap(c, ISL, 480)), harbor: ['07:57', '09:02'].map((c) => snap(c, HAR, 60)), ships,
    torpedoes: plan.ordnance.filter((x) => x.kind === 'torpedo').map((x) => ({ p0: [x.p0[0], x.p0[2]], p1: [x.p1[0], x.p1[2]], t0: x.t0, result: x.result })) };
  fs.writeFileSync(val('dump'), JSON.stringify(D));
  console.log(`\ndump written: ${val('dump')}  (python3 tools/plan-plot.py ${val('dump')} OUTDIR)`);
}
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nall plan-report checks passed');
process.exit(fails ? 1 : 0);
