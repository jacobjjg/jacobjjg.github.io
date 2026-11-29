#!/usr/bin/env node
// Battle-plan check: builds the plan in node (no renderer), audits it with validate.js and prints the tables.
//
//   node --import ./tools/node-three.mjs tools/plan-check.mjs               # every builder module present (demo if none)
//   node --import ./tools/node-three.mjs tools/plan-check.mjs --demo        # the demonstration plan
//   ... --only wave1,usair      restrict to some builders          --no-physics   skip the per-flight envelope checks
//   ... --proofs                numeric proof of each manoeuvre (release geometry, dive angles, g, deck runs ...)
//   ... --ref                   print the performance table and the ordnance reference cases
//   ... --info                  list informational notes too        --max 200      problem lines per severity
//   ... --flight ID             per-second trace of one flight      --dump FILE    JSON of sampled paths for tools/btl-plot.py
//   ... --pre FILE.mjs          run `export default async (app) => {}` before building instead of the default pre-step
//                               (tools/w2-pre.mjs: the ships fleet and the installations' places, as in the browser);  --bare  no pre-step
//   ... --codes a,b             list only problems with these codes         --errors   list errors only
// Exit code 1 when the plan has errors.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createNodeApp, ROOT } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { validatePlan, formatReport, inHull } from '../src/systems/battle/validate.js';
import { perfTable, stallSpeed } from '../src/systems/battle/perf.js';
import { referenceTable } from '../src/systems/battle/ordnance.js';
import { fmtClock } from '../src/core/timeutil.js';
import { vecToHeading, KT } from '../src/core/geo.js';

const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const clock = (t) => fmtClock(t, true);
const kn = (v) => (v / KT).toFixed(0);
const DEG = Math.PI / 180;

const app = await createNodeApp();
if (val('pre')) { const m = await import(path.resolve(val('pre'))); await m.default(app); }
else if (!flag('demo') && !flag('bare')) { const m = await import('./w2-pre.mjs'); await m.default(app); }      // the whole plan needs the fleet and the installations' places (--bare: without)
const t0 = performance.now();
const { plan, kit } = await buildPlan(app, { mode: flag('demo') ? 'demo' : val('only'), strict: flag('strict') });
const buildMs = performance.now() - t0;

if (flag('ref')) {
  console.log('== AIRCRAFT PERFORMANCE (kn, m/s, g, deg) ==');
  console.log(perfTable());
  console.log('\n== ORDNANCE REFERENCE CASES ==');
  console.log(referenceTable().join('\n'));
}

console.log(`\nplan built from [${plan.sources.join(', ')}] in ${buildMs.toFixed(0)} ms; terrain: ${app.height.rasters.island ? (app.height.rasters.island.file || 'rasters') : 'none (flat sea level)'}; ship entities: ${app.registry.list('ship').length}`);
const t1 = performance.now();
const r = validatePlan(plan, app, { physics: !flag('no-physics') });
console.log(formatReport(r, { max: +(val('max', 80)), info: flag('info') }));
console.log(`(validated in ${(performance.now() - t1).toFixed(0)} ms)`);

// ---- per-call cost of the getters (what a renderer pays per aircraft per frame) -------------------------------------
{
  const p = new THREE.Vector3(), q = new THREE.Quaternion();
  const tm = 0.5 * (plan.t0 + plan.t1), N = 20000;
  let n = 0;
  const a = performance.now();
  for (let k = 0; k < N; k++) for (const f of plan.flights) { const t = f.t0 + ((k * 0.61803) % 1) * (f.t1 - f.t0); f.getPosition(t, p); f.getQuaternion(t, q); f.state(t); n++; if (n >= N) break; }
  const us = ((performance.now() - a) * 1000) / Math.max(1, n);
  console.log(`getPosition + getQuaternion + state: ${us.toFixed(2)} microseconds per aircraft (random access); active flights at mid-plan: ${plan.activeFlights(tm).length}`);
}

if (flag('proofs')) proofs();
if (val('flight')) trace(val('flight'));
if (val('dump')) dump(val('dump'));
process.exit(r.ok ? 0 : 1);

// =============================================================================================================
function proofs() {
  const P = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), res = {};
  const st = (f, t) => { f.getPosition(t, P); f.getVelocity(t, V); f.getQuaternion(t, Q, res); return { x: P.x, y: P.y, z: P.z, v: V.length(), vh: Math.hypot(V.x, V.z), vy: V.y, hdg: vecToHeading(V.x, V.z), gam: Math.atan2(V.y, Math.hypot(V.x, V.z)) / DEG, bank: res.bank || 0, n: res.n || 1 }; };
  const maxOver = (f, ta, tb, fn, dt = 0.1) => { let m = -Infinity, tm = ta; for (let t = ta; t <= tb; t += dt) { const v = fn(st(f, t), t); if (v > m) { m = v; tm = t; } } return [m, tm]; };
  console.log('\n== MANOEUVRE PROOFS ==');
  for (const f of plan.flights) {
    const lines = [];
    const ev = (type) => f.events.filter((e) => e.type === type);
    // deck / runway take-off
    for (const e of ev('liftoff')) {
      const roll = f.events.find((x) => x.type === 'takeoff_roll' && x.t <= e.t);
      const s = st(f, e.t + 0.05), vs = stallSpeed(f.type, f.state(e.t - 1).load);
      let airspeed = s.v, deckY = null;
      if (e.ship) {
        const E = app.registry.get(e.ship), d = kit.deckOf(E), w = kit.wind;
        const h = kit.entityHeading(E, e.t), fx = Math.sin(h * DEG), fz = -Math.cos(h * DEG);
        airspeed = s.vh + -(w.x * fx + w.z * fz); deckY = d.y;
        const [dip] = maxOver(f, e.t, e.t + 8, (q) => -q.y);
        lines.push(`  deck take-off from ${e.ship} ${clock(roll.t)}: run ${e.deckRun.toFixed(0)} m in ${(e.t - roll.t).toFixed(1)} s, wind over deck ${kn(e.wod)} kn, airspeed at the bow ${kn(airspeed)} kn (stall ${kn(vs)} kn), lowest point ${(-dip - deckY - f.perf.cgHeight).toFixed(1)} m relative to the deck, ${st(f, e.t + 20).y.toFixed(0)} m at +20 s (climb ${st(f, e.t + 20).vy.toFixed(1)} m/s)`);
      } else lines.push(`  runway take-off ${clock(roll.t)}: run ${e.run.toFixed(0)} m in ${(e.t - roll.t).toFixed(1)} s, lift-off at ${kn(s.v)} kn (stall ${kn(vs)} kn), ${(st(f, e.t + 20).y - s.y).toFixed(0)} m gained at +20 s`);
    }
    // weapons
    for (const id of f.ordnanceIds || []) {
      const x = plan.ordnanceById.get(id);
      if (!x) continue;
      const s = st(f, x.t0 - 0.02), tgt = x.targetId ? app.registry.get(x.targetId) : null;
      const rng = Math.hypot(x.p1[0] - x.p0[0], x.p1[2] - x.p0[2]);
      if (x.kind === 'torpedo') {
        const [bank] = maxOver(f, x.t0 - 4.5, x.t0, (q) => Math.abs(q.bank));
        const [dalt] = maxOver(f, x.t0 - 4.5, x.t0, (q) => Math.abs(q.y - s.y));
        const hb = tgt ? inHull(tgt, x.t1, x.p1, 6) : null;
        lines.push(`  torpedo ${x.result.padEnd(4)} ${clock(x.t0)} -> ${clock(x.t1)}: released at ${s.y.toFixed(1)} m, ${kn(s.v)} kn, track ${s.hdg.toFixed(1)} deg (torpedo course ${x.course.toFixed(1)}), steady for the last 4.5 s (max bank ${bank.toFixed(1)} deg, height change ${dalt.toFixed(1)} m); falls ${(x.tw - x.t0).toFixed(2)} s, water run ${x.waterRun.toFixed(0)} m in ${(x.t1 - x.tw).toFixed(1)} s (${(x.waterRun / (x.t1 - x.tw) / KT).toFixed(0)} kn mean), release-to-end ${rng.toFixed(0)} m${hb ? `, strikes ${x.targetId} at model x=${hb.local[0].toFixed(1)} z=${hb.local[2].toFixed(1)} (${hb.inside ? 'on the hull' : 'OFF the hull'})` : ''}${x.result === 'miss' ? `, ends ${x.ended}` : ''}`);
      } else if (x.kind.startsWith('bomb')) {
        const dive = -s.gam;
        let extra = '';
        if (dive > 20) {
          const [g, tg] = maxOver(f, x.t0, x.t0 + 12, (q) => q.n);
          const [low] = maxOver(f, x.t0, x.t0 + 15, (q) => -q.y);
          const [top] = maxOver(f, x.t0 - 40, x.t0, (q) => q.y);
          const [vmax] = maxOver(f, x.t0 - 30, x.t0 + 8, (q) => q.v);
          const [bk] = maxOver(f, x.t0 - 30, x.t0, (q) => Math.abs(q.bank));
          extra = `; rolled in from ${top.toFixed(0)} m (max bank ${bk.toFixed(0)} deg), peak ${kn(vmax)} kn, pull-out ${g.toFixed(1)} g, bottoms at ${(-low - x.p1[1]).toFixed(0)} m above the target`;
        }
        const hb = tgt ? inHull(tgt, x.t1, x.p1, 3) : null;
        lines.push(`  ${x.kind} ${x.result.padEnd(9)} ${clock(x.t0)} -> ${clock(x.t1)}: released at ${(s.y - x.p1[1]).toFixed(0)} m above the target, ${kn(s.v)} kn, ${dive > 3 ? `dive ${dive.toFixed(1)} deg` : 'level'}, track ${s.hdg.toFixed(1)}; falls ${(x.t1 - x.t0).toFixed(2)} s, thrown ${rng.toFixed(0)} m, strikes at ${x.impactSpeed.toFixed(0)} m/s ${x.impactAngle.toFixed(0)} deg, steering correction ${x.nudge.toFixed(1)} m${hb ? `, model x=${hb.local[0].toFixed(1)} z=${hb.local[2].toFixed(1)} (${hb.inside ? 'on the hull' : 'off the hull'})` : ''}${extra}`);
      }
    }
    // strafing
    for (const s of plan.strafes.filter((q) => q.by === f.id)) {
      const a = st(f, s.t0), b = st(f, s.t1);
      const L = Math.hypot(s.p1[0] - s.p0[0], s.p1[2] - s.p0[2]);
      // bore-sight error: where the flight path meets the ground against the recorded fall of shot
      const err = (q, p) => { const d = (q.y - p[1]) / Math.max(1e-3, -q.vy / q.vh); const hx = Math.sin(q.hdg * DEG), hz = -Math.cos(q.hdg * DEG); return Math.hypot(q.x + hx * d - p[0], q.z + hz * d - p[2]); };
      lines.push(`  strafe ${clock(s.t0)} for ${(s.t1 - s.t0).toFixed(1)} s along ${L.toFixed(0)} m: ${kn(a.v)} kn, opens at ${(a.y - s.p0[1]).toFixed(0)} m in a ${(-a.gam).toFixed(1)} deg dive, ends at ${(b.y - s.p1[1]).toFixed(0)} m / ${(-b.gam).toFixed(1)} deg; flight-path-to-fall-of-shot error ${err(a, s.p0).toFixed(1)} m at the start, ${err(b, s.p1).toFixed(1)} m at the end`);
    }
    // formation keeping
    for (const sg of f.segs.filter((q) => q.kind === 'follow' || q.kind === 'trail')) {
      let mn = Infinity, mx = 0, sum = 0, n = 0;
      const A = new THREE.Vector3(), B2 = new THREE.Vector3();
      for (let t = sg.t0 + 2; t < sg.t1 - 1; t += 2) { f.getPosition(t, A); sg.leader.getPosition(t, B2); const d = A.distanceTo(B2); mn = Math.min(mn, d); mx = Math.max(mx, d); sum += d; n++; }
      if (n) lines.push(`  ${sg.kind} ${sg.leader.id} ${clock(sg.t0)}-${clock(sg.t1)}: distance to the leader ${mn.toFixed(1)}-${mx.toFixed(1)} m (mean ${(sum / n).toFixed(1)} m)`);
    }
    // gun fire in the air
    for (const e of ev('gunfire').filter((q) => q.target && plan.flightById.get(q.target))) {
      const tg = plan.flightById.get(e.target), A = new THREE.Vector3(), B2 = new THREE.Vector3();
      f.getPosition(e.t, A); tg.getPosition(e.t, B2);
      f.getVelocity(e.t, V); B2.sub(A);
      const off = Math.acos(Math.max(-1, Math.min(1, V.clone().normalize().dot(B2.clone().normalize())))) / DEG;
      lines.push(`  fires at ${e.target} ${clock(e.t)} for ${(e.t1 - e.t).toFixed(1)} s: range ${B2.length().toFixed(0)} m, target ${off.toFixed(1)} deg off the nose`);
    }
    // recovery
    for (const e of ev('touchdown')) {
      const s0 = st(f, e.t - 6), s1 = st(f, e.t - 0.05);
      if (e.ship) {
        const E = app.registry.get(e.ship), d = kit.deckOf(E), l = kit.entityLocal(E, e.t, [s1.x, s1.y, s1.z]);
        const sv = kit.entityVelocity(E, e.t, new THREE.Vector3());
        lines.push(`  trap on ${e.ship} ${clock(e.t)}: closure ${kn(e.closure)} kn over the deck (${kn(s1.vh)} kn over the sea, ship ${kn(sv.length())} kn), sink ${(-s1.vy).toFixed(1)} m/s, 6 s out ${(s0.y - d.y).toFixed(1)} m above the deck; touches at model x=${l[0].toFixed(2)} z=${l[2].toFixed(1)} wheels ${(l[1] - d.y - f.perf.cgHeight).toFixed(2)} m above the deck`);
      } else lines.push(`  runway landing ${clock(e.t)}: over the fence ${kn(s0.v)} kn descending ${(-s0.vy).toFixed(1)} m/s, touches at ${kn(s1.v)} kn, sink ${(-s1.vy).toFixed(2)} m/s`);
    }
    if (f.fate && f.fate.kind !== 'recovered' && f.fate.kind !== 'landed') {
      const tH = f.fate.tHit != null ? f.fate.tHit : f.fate.t;
      const a = st(f, tH), b = st(f, f.fate.t - 0.1);
      lines.push(`  ${f.fate.kind} ${clock(tH)} -> ${clock(f.fate.t)}: from ${a.y.toFixed(0)} m at ${kn(a.v)} kn, comes down ${Math.hypot(f.fate.pos[0] - a.x, f.fate.pos[2] - a.z).toFixed(0)} m away at ${kn(b.v)} kn, ${(-b.gam).toFixed(0)} deg below the horizon${f.fate.cause ? ` (${f.fate.cause})` : ''}`);
    }
    if (lines.length) console.log(`${f.id} (${f.type}, ${clock(f.t0)}-${clock(f.t1)})\n${lines.join('\n')}`);
    for (const n of f.notes.filter((q) => q.severity === 'info')) console.log(`  note ${clock(n.t)}: ${n.msg}`);
  }
  // surface ordnance
  for (const x of plan.ordnance.filter((q) => q.kind === 'depth_charge' || q.kind === 'shell')) {
    if (x.kind === 'shell') console.log(`${x.id}: ${x.caliber} round ${clock(x.t0)}, range ${x.range.toFixed(0)} m, time of flight ${(x.t1 - x.t0).toFixed(3)} s, muzzle ${Math.hypot(...x.v0).toFixed(0)} m/s`);
    else console.log(`${x.id}: depth charge ${clock(x.t0)}, hits the water after ${(x.tw - x.t0).toFixed(2)} s, sinks to ${x.depth.toFixed(0)} m and explodes ${(x.t1 - x.tw).toFixed(1)} s later, ${Math.hypot(x.p1[0] - x.p0[0], x.p1[2] - x.p0[2]).toFixed(0)} m from the drop point`);
  }
}

function trace(id) {
  const f = plan.flightById.get(id);
  if (!f) { console.log(`no flight ${id}`); return; }
  const P = new THREE.Vector3(), V = new THREE.Vector3(), Q = new THREE.Quaternion(), res = {};
  const step = +(val('step', 1));
  console.log(`\n== TRACE ${id} (${f.type}) ==\n time      phase    seg      x        y        z      kn    vs   hdg  bank    g  load gear`);
  for (let t = f.t0; t <= f.t1 + 1e-6; t += step) {
    f.getPosition(t, P); f.getVelocity(t, V); res.bank = 0; res.n = 1; f.getQuaternion(t, Q, res);
    const s = f.state(t);
    console.log(`${clock(t)} ${s.phase.padEnd(8)} ${f.segKindAt(t).padEnd(6)} ${P.x.toFixed(0).padStart(8)} ${P.y.toFixed(1).padStart(8)} ${P.z.toFixed(0).padStart(8)} ${kn(V.length()).padStart(5)} ${V.y.toFixed(1).padStart(6)} ${vecToHeading(V.x, V.z).toFixed(0).padStart(4)} ${(res.bank || 0).toFixed(0).padStart(5)} ${(res.n || 1).toFixed(1).padStart(5)} ${String(s.load || '-').padEnd(8)} ${s.gear.toFixed(1)}${s.firing ? ' FIRING' : ''}${s.smoke > 0 ? ` smoke ${s.smoke.toFixed(1)}` : ''}`);
  }
}

function dump(file) {
  const P = new THREE.Vector3();
  const out = { sources: plan.sources, t0: plan.t0, t1: plan.t1, demo: plan.demo ? { D0: plan.demo.D0, A0: plan.demo.A0, center: plan.demo.center, ids: plan.demo.ids, timeline: plan.demo.timeline } : null, flights: [], ordnance: [], impacts: plan.impacts, strafes: plan.strafes, fires: plan.fires, parked: plan.parked, aa: [], entities: [] };
  for (const f of plan.flights) {
    const pts = [];
    let t = f.t0;
    while (t <= f.t1) {
      f.getPosition(t, P);
      const ph = f.phaseAt(t);
      pts.push([+t.toFixed(2), +P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1), ph]);
      if (t >= f.t1) break;
      t = Math.min(f.t1, t + (ph === 'cruise' ? 2 : ph === 'deck' ? 5 : 0.5));
    }
    out.flights.push({ id: f.id, type: f.type, side: f.side, t0: f.t0, t1: f.t1, fate: f.fate, pts, events: f.events });
  }
  for (const x of plan.ordnance) {
    const pts = [];
    const n = Math.max(8, Math.min(120, Math.ceil((x.t1 - x.t0) / 0.25)));
    for (let i = 0; i <= n; i++) { const t = x.t0 + ((x.t1 - x.t0) * i) / n; x.getPosition(t, P); pts.push([+t.toFixed(2), +P.x.toFixed(1), +P.y.toFixed(1), +P.z.toFixed(1)]); }
    out.ordnance.push({ id: x.id, kind: x.kind, by: x.by, result: x.result, t0: x.t0, tw: x.tw, t1: x.t1, pts });
  }
  for (const a of plan.aa) { const e = a.attach ? app.registry.get(a.attach) : null; const p = e ? e.localToWorld(plan.t0, a.local).toArray() : a.pos; out.aa.push({ id: a.id, caliber: a.caliber, pos: p }); }
  for (const e of app.registry.list()) {
    if (e.kind === 'aircraft' || e.kind === 'group') continue;
    const track = [];
    for (let t = plan.t0; t <= plan.t1; t += 20) { e.getPosition(t, P); track.push([t, +P.x.toFixed(1), +P.z.toFixed(1), e.state ? e.state(t).heading : 0]); }
    out.entities.push({ id: e.id, kind: e.kind, type: e.type || null, length: e.length || 0, beam: e.beam || 0, track });
  }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(out));
  console.log(`dumped ${out.flights.length} flights, ${out.ordnance.length} ordnance to ${file}`);
}
