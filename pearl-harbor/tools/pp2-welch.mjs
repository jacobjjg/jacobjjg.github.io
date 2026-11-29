// pp2: where are Welch's and Taylor's P-40s before take-off (to put the pilots at their aircraft)
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { createFleet } from '../src/systems/ships/fleet.js';
import { T } from '../src/core/timeutil.js';
const app = await createNodeApp(); try { await createFleet(app); } catch (e) {}
const { plan } = await buildPlan(app, {});
const v = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler();
for (const id of ['us_p40_welch', 'us_p40_taylor']) {
  const f = plan.flightById.get(id); if (!f) { console.log('no', id); continue; }
  for (const ts of ['08:22:00', '08:26:00', '08:29:00', '08:30:04', '08:30:30']) { f.getPosition(T(ts), v); f.getQuaternion(T(ts), q); e.setFromQuaternion(q, 'YXZ'); console.log(id, ts, v.x.toFixed(1), v.y.toFixed(1), v.z.toFixed(1), 'hdg', (-e.y * 180 / Math.PI).toFixed(0), JSON.stringify(f.state(T(ts)))); }
  console.log(id, 't0', f.t0, 'tail', f.tail, 'type', f.type);
}
