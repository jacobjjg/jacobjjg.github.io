// fd6b: position of flight B in flight A's level velocity frame (x starboard, y up, z astern) over a window.
//   node --import ./tools/node-three.mjs tools/fd6b-rel.mjs us_sbd_6s4_dickinson w1_hiryu_fighter_03 08:27:18 08:27:33
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
const app = await createFilmApp();
const [a, b, t0, t1] = process.argv.slice(2);
const A = app.plan.flightById.get(a) || app.registry.get(a), B = app.plan.flightById.get(b) || app.registry.get(b);
const pa = new THREE.Vector3(), pb = new THREE.Vector3(), va = new THREE.Vector3(), pa2 = new THREE.Vector3();
for (let t = T(t0); t <= T(t1) + 1e-6; t += 1) {
  A.getPosition(t, pa); A.getPosition(t + 0.1, pa2); va.subVectors(pa2, pa).setY(0).normalize();
  B.getPosition(t, pb); const d = pb.clone().sub(pa);
  const right = new THREE.Vector3(-va.z, 0, va.x);   // starboard of a heading vector (x east, z south): heading (sx,sz) -> starboard (-sz, sx)
  const st = B.state ? B.state(t) : {};
  console.log(fmtClock(t, true), `A y ${pa.y.toFixed(0)} spd ${(pa2.distanceTo(pa) * 10).toFixed(0)}`, `B rel x ${d.dot(right).toFixed(0)} y ${d.y.toFixed(0)} z ${(-d.dot(va)).toFixed(0)}`, st.firing ? 'FIRE' : '', A.state ? JSON.stringify(A.state(t)).slice(0, 80) : '');
}
