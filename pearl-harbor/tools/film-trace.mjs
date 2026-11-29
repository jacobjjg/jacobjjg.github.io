#!/usr/bin/env node
// Editor's aid: phase / position trace of flights, ships or ordnance, to time shots against the plan.
//   node --import ./tools/node-three.mjs tools/film-trace.mjs <id>[,<id>...] <from HH:MM:SS> <to HH:MM:SS> [stepSeconds]
//   node --import ./tools/node-three.mjs tools/film-trace.mjs --ord <flightId>       ordnance and strafes of a flight
//   node --import ./tools/node-three.mjs tools/film-trace.mjs --imp <regex>          impacts whose target / note / attacker match
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { vecToHeading } from '../src/core/geo.js';
const a = process.argv.slice(2);
const app = await createFilmApp();
const plan = app.plan, c = (t) => fmtClock(t, true);
const find = (id) => app.registry.get(id) || (plan && (plan.flightById.get(id) || (plan.ordnanceById && plan.ordnanceById.get(id)))) || null;
if (a[0] === '--ord') {
  for (const o of plan.ordnance) if (o.by === a[1] || o.id.startsWith(a[1])) console.log(`${o.id}  ${o.kind}  release ${c(o.t0)}  ${o.tw ? 'water ' + c(o.tw) + '  ' : ''}impact ${c(o.t1)}  target ${o.targetId}  ${o.result}`);
  for (const s of plan.strafes) if (s.by === a[1]) console.log(`${s.id}  strafe ${c(s.t0)}-${c(s.t1)}  target ${s.targetId}`);
} else if (a[0] === '--imp') {
  const re = new RegExp(a[1], 'i');
  for (const i of plan.impacts) { const s = `${c(i.t)} ${String(i.kind).padEnd(18)} ${String(i.targetId || '-').padEnd(20)} size ${(+i.size).toFixed(1)} by ${i.by || i.ordnanceId || ''} [${i.pos.map((x) => x.toFixed(0)).join(',')}] ${i.note || ''}`; if (re.test(s)) console.log(s); }
} else {
  const ids = a[0].split(','), t0 = T(a[1]), t1 = T(a[2]), step = +(a[3] || 10);
  const p = new THREE.Vector3(), v = new THREE.Vector3();
  for (const id of ids) {
    const e = find(id);
    if (!e) { console.log(id, 'NOT FOUND'); continue; }
    console.log(`== ${id}  ${e.name || ''}`);
    for (let t = t0; t <= t1 + 1e-6; t += step) {
      e.getPosition(t, p); const st = e.state ? e.state(t) : {};
      let spd = '', hdg = '';
      if (e.getVelocity) { e.getVelocity(t, v); spd = (v.length() / 0.514444).toFixed(0) + 'kn'; hdg = vecToHeading(v.x, v.z).toFixed(0); }
      console.log(`${c(t)}  [${p.x.toFixed(0)}, ${p.y.toFixed(0)}, ${p.z.toFixed(0)}]  ${spd} hdg ${hdg}  ${e.isActive && !e.isActive(t) ? 'INACTIVE ' : ''}${st.phase || ''} ${st.load || ''} ${st.heading != null ? 'h' + (+st.heading).toFixed(0) : ''} ${st.list ? 'list' + (+st.list).toFixed(0) : ''} ${st.capsized ? 'caps' + (+st.capsized).toFixed(2) : ''} ${st.sink ? 'sink' + (+st.sink).toFixed(1) : ''} ${st.speedKn != null ? (+st.speedKn).toFixed(0) + 'kn' : ''}`);
    }
  }
}
