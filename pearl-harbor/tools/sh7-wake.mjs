// sh7: which ships leave a wake ribbon at a sim time, and how strong (node, no WebGL).
//   node --import ./tools/node-three.mjs tools/sh7-wake.mjs 10:09:52 [ids]
import { createNodeApp } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { T } from '../src/core/timeutil.js';
import { buildShipWake } from '../src/systems/weapons/wakes.js';
import { WakeTrack } from '../src/systems/weapons/logic.js';
const [ts = '10:09:52', ids = 'akagi,kaga,soryu,hiryu,nevada'] = process.argv.slice(2);
const app = await createNodeApp(); const fleet = await createFleet(app); const t = T(ts);
const N = 72, D = { sx: new Float64Array(N), sz: new Float64Array(N), cx: new Float32Array(N), cz: new Float32Array(N), hw: new Float32Array(N), sd: new Float32Array(N), sa: new Float32Array(N), sk: new Float32Array(N),
  ribbon(n, M, kind, p0) { this.last = { n, kind, k: Array.from(this.sk.slice(0, n)).map((v) => +v.toFixed(2)), d: Array.from(this.sd.slice(0, n)).map((v) => Math.round(v)) }; return true; } };
for (const id of ids.split(',')) {
  const e = fleet.byId.get(id); if (!e) { console.log(id, 'missing'); continue; }
  const tr = new WakeTrack(e, 30, 6); const mv = tr.update(t); D.last = null;
  const ok = mv && buildShipWake(D, tr, e, t, 0.3);
  console.log(id, 'kn', (e.state(t).speedKn || 0).toFixed(2), 'moving', mv, 'ribbon', !!ok, D.last ? JSON.stringify({ n: D.last.n, boost: +(D.last.kind / 0.4).toFixed(2), k: D.last.k.slice(0, 6), d: D.last.d.slice(0, 6) }) : '');
}
