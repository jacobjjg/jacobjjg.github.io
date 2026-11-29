#!/usr/bin/env node
// Regression net for the battle plan: everything the film script frames by id and by time must stay where it is.
//   node --import ./tools/node-three.mjs tools/bt2-snapshot.mjs --write FILE.json     dump ids, times, fates, events, ordnance, impacts, strafes, fires
//                                                                                     and every flight's position every --step seconds (default 20)
//   node --import ./tools/node-three.mjs tools/bt2-snapshot.mjs --compare FILE.json   rebuild and report every difference (exit 1 on any that matters)
//     --tol 0.05      metres / seconds below which a difference is not reported        --posTol 3   metres a flight may have moved between events
import fs from 'node:fs';
import * as THREE from 'three';
import { buildNodePlan, val, clock } from './bt2-lib.mjs';

const { plan } = await buildNodePlan();
const step = +val('step', 20);
const r3 = (x) => Math.round(x * 1000) / 1000;
const snap = () => {
  const p = new THREE.Vector3(), out = { step, flights: {}, ordnance: {}, impacts: {}, strafes: {}, fires: {}, parked: {} };
  for (const f of plan.flights) {
    const pos = [];
    for (let t = Math.ceil(f.t0 / step) * step; t <= f.t1; t += step) { f.getPosition(t, p); pos.push(r3(p.x), r3(p.y), r3(p.z)); }
    const ev = f.events.map((e) => [r3(e.t), e.type]);
    // exact positions at the instants history pins (releases, gun bursts, touchdowns, fatal hits)
    const at = f.events.filter((e) => /release|gunfire|touchdown|liftoff|fatal_hit|crash|ditch|takeoff_roll/.test(e.type)).map((e) => { f.getPosition(e.t, p); return [r3(e.t), r3(p.x), r3(p.y), r3(p.z)]; });
    out.flights[f.id] = { type: f.type, t0: r3(f.t0), t1: r3(f.t1), leader: f.leader, group: f.group, wave: f.wave, role: f.role, tail: f.tail,
      fate: f.fate ? { t: r3(f.fate.t), kind: f.fate.kind, pos: f.fate.pos.map(r3) } : null, ev, at, ord: f.ordnanceIds.slice(), pos };
  }
  for (const o of plan.ordnance) out.ordnance[o.id] = { kind: o.kind, by: o.by, t0: r3(o.t0), t1: r3(o.t1), p0: o.p0.map(r3), p1: o.p1.map(r3), result: o.result, targetId: o.targetId };
  for (const i of plan.impacts) out.impacts[i.id] = { t: r3(i.t), kind: i.kind, pos: i.pos.map(r3), targetId: i.targetId, ordnanceId: i.ordnanceId || null, by: i.by || null };
  for (const s of plan.strafes) out.strafes[s.id] = { by: s.by, t0: r3(s.t0), t1: r3(s.t1), p0: s.p0.map(r3), p1: s.p1.map(r3) };
  for (const f of plan.fires) out.fires[f.id] = { t0: r3(f.t0), t1: r3(f.t1), attach: f.attach || null };
  for (const k of plan.parked) out.parked[k.id] = { type: k.type, fate: k.fate ? [r3(k.fate.t), k.fate.kind] : null };
  return out;
};
const now = snap();
if (val('write')) { fs.writeFileSync(val('write'), JSON.stringify(now)); console.log(`snapshot written: ${plan.flights.length} flights, ${plan.ordnance.length} ordnance, ${plan.impacts.length} impacts, ${plan.strafes.length} strafes, ${plan.fires.length} fires`); process.exit(0); }
if (!val('compare')) { console.log('give --write FILE or --compare FILE'); process.exit(2); }

const base = JSON.parse(fs.readFileSync(val('compare'), 'utf8'));
const tol = +val('tol', 0.05), posTol = +val('posTol', 3);
let hard = 0, soft = 0;
const say = (sev, msg) => { if (sev === 'HARD') hard++; else soft++; console.log(`${sev}  ${msg}`); };
const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
for (const kind of ['flights', 'ordnance', 'impacts', 'strafes', 'fires', 'parked']) {
  const A = base[kind], B = now[kind];
  for (const id in A) if (!(id in B)) say('HARD', `${kind}: ${id} is gone`);
  for (const id in B) if (!(id in A)) say(kind === 'fires' ? 'soft' : 'NOTE', `${kind}: ${id} is new`);
}
for (const id in base.ordnance) {
  const a = base.ordnance[id], b = now.ordnance[id]; if (!b) continue;
  if (Math.abs(a.t0 - b.t0) > tol) say('HARD', `ordnance ${id}: release ${clock(a.t0)} -> ${clock(b.t0)}`);
  if (Math.abs(a.t1 - b.t1) > tol) say('HARD', `ordnance ${id}: impact time ${clock(a.t1)} -> ${clock(b.t1)}`);
  if (d3(a.p0, b.p0) > tol) say('HARD', `ordnance ${id}: release point moved ${d3(a.p0, b.p0).toFixed(2)} m`);
  if (d3(a.p1, b.p1) > tol) say('HARD', `ordnance ${id}: impact point moved ${d3(a.p1, b.p1).toFixed(2)} m`);
  if (a.result !== b.result || a.targetId !== b.targetId || a.by !== b.by) say('HARD', `ordnance ${id}: result / target / by changed`);
}
for (const id in base.impacts) {
  const a = base.impacts[id], b = now.impacts[id]; if (!b) continue;
  if (Math.abs(a.t - b.t) > tol) say('HARD', `impact ${id}: ${clock(a.t)} -> ${clock(b.t)}`);
  if (d3(a.pos, b.pos) > tol) say('HARD', `impact ${id}: moved ${d3(a.pos, b.pos).toFixed(2)} m`);
  if (a.kind !== b.kind || a.targetId !== b.targetId) say('HARD', `impact ${id}: kind / target changed (${a.kind} ${a.targetId} -> ${b.kind} ${b.targetId})`);
  if (a.ordnanceId !== b.ordnanceId || a.by !== b.by) say('NOTE', `impact ${id}: delivered by ${a.by || '-'} / ${a.ordnanceId || '-'} -> ${b.by || '-'} / ${b.ordnanceId || '-'}`);
}
for (const id in base.strafes) {
  const a = base.strafes[id], b = now.strafes[id]; if (!b) continue;
  if (Math.abs(a.t0 - b.t0) > tol || Math.abs(a.t1 - b.t1) > tol) say('HARD', `strafe ${id}: ${clock(a.t0)}-${clock(a.t1)} -> ${clock(b.t0)}-${clock(b.t1)}`);
  if (d3(a.p0, b.p0) > tol || d3(a.p1, b.p1) > tol) say('HARD', `strafe ${id}: line moved`);
}
for (const id in base.fires) { const a = base.fires[id], b = now.fires[id]; if (b && (Math.abs(a.t0 - b.t0) > tol || Math.abs(a.t1 - b.t1) > tol)) say('HARD', `fire ${id}: times changed`); }
for (const id in base.parked) { const a = base.parked[id], b = now.parked[id]; if (b && JSON.stringify(a) !== JSON.stringify(b)) say('HARD', `parked ${id}: ${JSON.stringify(a)} -> ${JSON.stringify(b)}`); }
const moved = [];
for (const id in base.flights) {
  const a = base.flights[id], b = now.flights[id]; if (!b) continue;
  if (Math.abs(a.t0 - b.t0) > tol || Math.abs(a.t1 - b.t1) > tol) say('HARD', `flight ${id}: life ${clock(a.t0)}-${clock(a.t1)} -> ${clock(b.t0)}-${clock(b.t1)}`);
  for (const k of ['type', 'leader', 'group', 'wave', 'role', 'tail']) if (a[k] !== b[k]) say('HARD', `flight ${id}: ${k} ${a[k]} -> ${b[k]}`);
  if (JSON.stringify(a.fate && [a.fate.kind]) !== JSON.stringify(b.fate && [b.fate.kind])) say('HARD', `flight ${id}: fate ${a.fate && a.fate.kind} -> ${b.fate && b.fate.kind}`);
  else if (a.fate && (Math.abs(a.fate.t - b.fate.t) > tol || d3(a.fate.pos, b.fate.pos) > tol)) say('HARD', `flight ${id}: fate moved ${(b.fate.t - a.fate.t).toFixed(2)} s, ${d3(a.fate.pos, b.fate.pos).toFixed(2)} m`);
  if (a.ord.join() !== b.ord.join()) say('HARD', `flight ${id}: ordnance list ${a.ord.join()} -> ${b.ord.join()}`);
  const ea = a.ev.filter((e) => !/note|drop_tank/.test(e[1])), eb = b.ev.filter((e) => !/note|drop_tank/.test(e[1]));      // (drop_tank: additive, bt2 round)
  if (ea.length !== eb.length) say('HARD', `flight ${id}: ${ea.length} events -> ${eb.length}`);
  else for (let i = 0; i < ea.length; i++) if (ea[i][1] !== eb[i][1] || Math.abs(ea[i][0] - eb[i][0]) > tol) { say('HARD', `flight ${id}: event ${ea[i][1]} ${clock(ea[i][0])} -> ${eb[i][1]} ${clock(eb[i][0])}`); break; }
  if (a.at.length === b.at.length) for (let i = 0; i < a.at.length; i++) { const d = d3(a.at[i].slice(1), b.at[i].slice(1)); if (d > tol) { say('HARD', `flight ${id}: position at its event of ${clock(a.at[i][0])} moved ${d.toFixed(2)} m`); break; } }
  let worst = 0, tw = 0;
  const n = Math.min(a.pos.length, b.pos.length);
  for (let i = 0; i < n; i += 3) { const d = Math.hypot(a.pos[i] - b.pos[i], a.pos[i + 1] - b.pos[i + 1], a.pos[i + 2] - b.pos[i + 2]); if (d > worst) { worst = d; tw = Math.ceil(a.t0 / base.step) * base.step + (i / 3) * base.step; } }
  if (worst > tol) moved.push({ id, worst, tw });
}
moved.sort((x, y) => y.worst - x.worst);
console.log(`\nflights whose sampled track moved by more than ${tol} m: ${moved.length} of ${Object.keys(base.flights).length}`);
for (const m of moved.slice(0, +val('top', 40))) console.log(`  ${m.id.padEnd(28)} ${m.worst.toFixed(2).padStart(9)} m at ${clock(m.tw)}${m.worst > posTol ? '   (> posTol)' : ''}`);
console.log(`\n${hard} hard difference(s), ${soft} note(s); ${moved.filter((m) => m.worst > posTol).length} flight(s) moved more than ${posTol} m somewhere`);
process.exit(hard ? 1 : 0);
