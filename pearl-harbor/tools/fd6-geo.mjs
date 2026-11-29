// fd6: positions / headings / speeds of entities over a sim-time range (renderer-free).
//   node --import ./tools/node-three.mjs tools/fd6-geo.mjs --ids nevada,vestal --from 08:45 --to 08:48 --step 15
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const app = await createFilmApp();
const ids = val('ids').split(',');
const t0 = T(val('from')), t1 = T(val('to', val('from'))), st = +val('step', 10);
for (let t = t0; t <= t1 + 1e-6; t += st) {
  const row = [];
  for (const id of ids) {
    const e = app.registry.get(id) || app.plan.flightById.get(id);
    if (!e) { row.push(`${id}: ?`); continue; }
    const p = e.getPosition(t, new THREE.Vector3());
    const s = e.state ? e.state(t) : null;
    row.push(`${id} ${p.x.toFixed(0)},${p.y.toFixed(0)},${p.z.toFixed(0)}${s && s.heading != null ? ' h' + s.heading.toFixed(0) : ''}${s && s.speed != null ? ' v' + (+s.speed).toFixed(1) : ''}${s && s.phase ? ' ' + s.phase : ''}${e.isActive && !e.isActive(t) ? ' (inactive)' : ''}`);
  }
  console.log(fmtClock(t, true), row.join(' | '));
}
