#!/usr/bin/env node
// Ad-hoc probe of one flight (segments, events, ordnance, speed / airspeed profile).  bt2 diagnostics.
//   node --import ./tools/node-three.mjs tools/bt2-probe.mjs --flight ID [--from 08:55 --to 08:57 --dt 1] [--guide]
import * as THREE from 'three';
import { buildNodePlan, val, flag, clock, T } from './bt2-lib.mjs';
const { plan, cpuMs } = await buildNodePlan();
const tt = (s) => { const m = /^(\d+):(\d+):([\d.]+)$/.exec(s); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : T(s); };
const f = plan.flightById.get(val('flight'));
console.log(`build ${cpuMs.toFixed(0)} ms CPU`);
console.log(`${f.id} ${f.type} ${clock(f.t0)}-${clock(f.t1)} leader ${f.leader} group ${f.group}`);
for (const s of f.segs) console.log(`  seg ${s.kind}${s.mode ? '/' + s.mode : ''} ${clock(s.t0)} .. ${clock(s.t1)}${s.leader ? ' leader ' + s.leader.id : ''}`);
for (const e of f.events) console.log(`  ev ${clock(e.t)} ${e.type}`);
for (const id of f.ordnanceIds) { const o = plan.ordnanceById.get(id); console.log(`  ord ${id} ${o.kind} rel ${clock(o.t0)} imp ${clock(o.t1)} ${o.result}`); }
const p = new THREE.Vector3(), v = new THREE.Vector3(), res = {}, q = new THREE.Quaternion();
const a = tt(val('from', clock(f.t0))), b = tt(val('to', clock(f.t1))), dt = +val('dt', 1);
let g = f;
if (flag('guide')) { const s = f._find(a); g = s.leader || f; console.log(`(probing leader ${g.id})`); }
for (let t = a; t <= b + 1e-9; t += dt) {
  g.getPosition(t, p); g.getVelocity(t, v); g.getQuaternion(t, q, res);
  const w = plan.wind, as = Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z);
  console.log(`  ${clock(t)} gs ${(v.length() / 0.514444).toFixed(1)} kn  as ${(as / 0.514444).toFixed(1)} kn  alt ${p.y.toFixed(0)}  bank ${(res.bank || 0).toFixed(1)}  n ${(res.n || 0).toFixed(2)}  ${g.segKindAt(t)} ${g.phaseAt(t)}`);
}
