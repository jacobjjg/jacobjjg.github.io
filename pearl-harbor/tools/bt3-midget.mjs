#!/usr/bin/env node
// bt3: the midget submarine north-west of Ford Island (I-22's boat, entity i22_tou) against everything the plan fires at it.
//   node --import ./tools/node-three.mjs tools/bt3-midget.mjs [--from 08:28] [--to 08:47] [--step 15]
// Prints the drawn boat (ships entity: position, depth, active) beside Curtiss, Medusa and Monaghan, then every shell, torpedo,
// depth charge and the ramming against the boat's position at that instant (miss distances).  Exit 1 when the ram misses Monaghan's
// stem by more than 6 m or a hit lands more than 6 m from the boat.
import * as THREE from 'three';
import { buildNodePlan, clock, val, T } from './bt2-lib.mjs';
import { toLatLon } from '../src/core/geo.js';

const { app, plan } = await buildNodePlan();
const R = app.registry, sub = R.get('i22_tou'), mon = R.get('monaghan'), cur = R.get('curtiss'), med = R.get('medusa');
const P = new THREE.Vector3(), Q = new THREE.Vector3();
const f0 = (v) => v.toFixed(0).padStart(6);
const t0 = T(val('from', '08:28')), t1 = T(val('to', '08:47')), step = +val('step', 15);
let bad = 0;
console.log('time        sub x      z  depth act  | monaghan x     z  hdg   kn | bow->sub | curtiss->sub  medusa->sub');
for (let t = t0; t <= t1 + 1e-6; t += step) {
  sub.getPosition(t, P); const st = sub.state ? sub.state(t) : {};
  const m = mon.getPosition(t, new THREE.Vector3()), ms = mon.state(t), bow = mon.localToWorld(t, [0, 0, -mon.length / 2], new THREE.Vector3());
  const dc = cur.getPosition(t, Q).distanceTo(P), dm = med.getPosition(t, Q).distanceTo(P);
  console.log(`${clock(t)} ${f0(P.x)} ${f0(P.z)} ${(st.depth ?? -P.y).toFixed(1).padStart(5)} ${sub.isActive(t) ? ' on' : 'off'}  | ${f0(m.x)} ${f0(m.z)} ${ms.heading.toFixed(0).padStart(4)} ${ms.speed.toFixed(1).padStart(4)} | ${f0(Math.hypot(bow.x - P.x, bow.z - P.z))}   | ${f0(dc)}       ${f0(dm)}`);
}
const near = (o) => o.targetId === 'midget_ford' || o.targetId === 'i22_tou' || /sub_shot|monaghan_dc|midget_ford/.test(o.id);
console.log('\nordnance at the boat:');
for (const o of plan.ordnance.filter(near).sort((a, b) => a.t0 - b.t0)) {
  sub.getPosition(o.t1, P);
  const d = Math.hypot(o.p1[0] - P.x, o.p1[2] - P.z);
  if (o.result === 'hit' && o.kind === 'shell' && d > 6) bad++;
  console.log(`  ${o.id.padEnd(26)} ${o.kind.padEnd(13)} ${o.result.padEnd(9)} by ${String(o.by).padEnd(10)} fired ${clock(o.t0)} lands ${clock(o.t1)} at ${o.p1.map((x) => x.toFixed(0)).join(',')}  ${d.toFixed(0)} m from the boat`);
}
console.log('\nimpacts:');
for (const i of plan.impacts.filter((i) => near(i) || i.id === 'hit_monaghan_1' || i.targetId === 'curtiss' && i.t < T('09:00'))) {
  sub.getPosition(i.t, P);
  const ll = toLatLon(i.pos[0], i.pos[2]);
  console.log(`  ${i.id.padEnd(26)} ${i.kind.padEnd(13)} ${clock(i.t)} at ${i.pos.map((x) => x.toFixed(1)).join(',')} (${ll.lat.toFixed(4)}, ${ll.lon.toFixed(4)}) surface ${i.surface} ord ${i.ordnanceId || '-'}  ${Math.hypot(i.pos[0] - P.x, i.pos[2] - P.z).toFixed(0)} m from the boat`);
}
const g = plan.ground && plan.ground.sea && plan.ground.sea.monaghan;
if (g) {
  console.log(`\nG.sea.monaghan: tRam ${clock(g.tRam)} bowMiss ${g.bowMiss.toFixed(1)} m  rounds ${JSON.stringify(g.rounds)}  ${g.phases ? 'phases ' + JSON.stringify(g.phases) : ''}`);
  sub.getPosition(g.tRam, P); const bow = mon.localToWorld(g.tRam, [0, 0, -mon.length / 2], new THREE.Vector3());
  const miss = Math.hypot(bow.x - P.x, bow.z - P.z);
  console.log(`drawn boat vs Monaghan's stem at the ram: ${miss.toFixed(1)} m`);
  if (miss > 6 || g.bowMiss > 6) bad++;
}
console.log(bad ? `\nFAIL ${bad}` : '\nOK');
process.exit(bad ? 1 : 0);
