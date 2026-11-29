// fd6: parked aircraft of a base (centroid, extent, fates) - renderer-free.  node --import ./tools/node-three.mjs tools/fd6-parked.mjs kaneohe
import { createFilmApp } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';
const app = await createFilmApp();
const re = new RegExp(process.argv[2]);
const L = app.plan.parked.filter((p) => re.test(p.base) || re.test(p.id));
let sx = 0, sz = 0; const types = {};
for (const p of L) { sx += p.pos[0]; sz += p.pos[2]; types[p.type] = (types[p.type] || 0) + 1; }
console.log(L.length, 'parked', JSON.stringify(types), 'centroid', (sx / L.length).toFixed(0), (sz / L.length).toFixed(0));
for (const p of L.slice(0, +(process.argv[3] || 40))) console.log(p.id, p.type, p.pos.map(Math.round).join(','), 'hdg', p.heading, p.fate ? `${p.fate.kind} ${fmtClock(p.fate.t, true)}` : '-');
