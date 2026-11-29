// fw6b: muzzle flashes of a ship's AA sites over a sim-time range (node; sites as the node plan has them).
//   node --import ./tools/node-three.mjs tools/fw6b-flashes.mjs new_orleans 29980 29996
import { createFilmApp } from './film-env.mjs';
import * as L from '../src/systems/weapons/logic.js';
const app = await createFilmApp();
const [id, a, b] = [process.argv[2] || 'new_orleans', +process.argv[3], +process.argv[4]];
const ctx = { app, plan: app.plan, targets: new L.Targets(app.plan), cull: null };
const S6 = L.makeSites(app.plan.aa.filter((s) => s.attach === id));
for (const S of S6) {
  const fl = [];
  for (let c = Math.floor(a); c < b; c++) { const r = []; L.aaChunk(ctx, S, c, r); for (let i = 0; i < r.length; i += 12) if (r[i + 9] === L.COLOR.FLASH) fl.push(r[i + 3].toFixed(2)); }
  console.log(S.site.id, S.site.caliber, 'act', L.keyAt ? '' : '', 'flashes', fl.join(' '));
}
