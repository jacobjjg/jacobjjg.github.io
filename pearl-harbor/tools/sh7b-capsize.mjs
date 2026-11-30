// sh7b: where the bottom fittings of a capsized hull stand relative to the sea.  node --import ./tools/node-three.mjs tools/sh7b-capsize.mjs id HH:MM:SS
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { T } from '../src/core/timeutil.js';
const [id = 'oklahoma', ts = '08:20:00'] = process.argv.slice(2);
const app = await createNodeApp();
const fleet = await createFleet(app);
const e = fleet.byId.get(id), t = T(ts), p = e._pose(t);
console.log(id, ts, 'list', p.list.toFixed(1), 'y', p.p.y.toFixed(2), 'B', e.beam, 'D', e.draught, 'L', e.length);
const hb = e.beam / 2, D = e.draught;
const pts = { keel: [0, -D, 0], bilgeStbd: [hb * 0.93, -D * 0.72, 0], bilgePort: [-hb * 0.93, -D * 0.72, 0], bkStbd: [hb * 0.98, -D * 0.6, 0], deckStbd: [hb, 6, 0], deckPort: [-hb, 6, 0],
  propOutStbd: [0.52 * hb, -D + 2.4, e.length / 2 - 10], propInStbd: [0.2 * hb, -D + 2.4, e.length / 2 - 15], rudder: [0, -D + 3, e.length / 2 - 4] };
for (const [k, v] of Object.entries(pts)) { const w = new THREE.Vector3(...v).applyQuaternion(p.q).add(p.p); console.log(k.padEnd(12), 'world y', w.y.toFixed(2)); }
// the two ends (model z = +-L/2 at the keel) in world metres, for a --cam close look
for (const zz of [-e.length / 2 + 12, e.length / 2 - 12]) { const w = new THREE.Vector3(0, -D + 3, zz).applyQuaternion(p.q).add(p.p); console.log('end z', zz.toFixed(1), 'world', w.x.toFixed(1), w.y.toFixed(1), w.z.toFixed(1)); }
const up = new THREE.Vector3(1, 0, 0).applyQuaternion(p.q); console.log('model +x in world', up.x.toFixed(2), up.y.toFixed(2), up.z.toFixed(2));
