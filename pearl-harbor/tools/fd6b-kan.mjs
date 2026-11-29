// fd6b: Kaneohe fires / parked fates / fighter track around the tr_kaneohe window (renderer-free).
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
const app = await createFilmApp();
const plan = app.plan, reg = app.registry;
const t0 = T('07:48:10'), t1 = T('07:48:40');
const kn = reg.get('kaneohe_nas').getPosition(t0, new THREE.Vector3());
console.log('kaneohe_nas', kn.toArray().map(Math.round));
for (const f of plan.fires) if (f.t0 < t1 && f.t0 > t0 - 60 && f.pos) { const d = Math.hypot(f.pos[0] - kn.x, f.pos[2] - kn.z); if (d < 3000) console.log('fire', f.id, fmtClock(f.t0, true), f.kind, f.pos.map(Math.round), 'r', f.radius); }
for (const p of plan.parked) if (p.fate && p.fate.t < t1 && p.fate.t > t0 - 30) { const d = Math.hypot(p.pos[0] - kn.x, p.pos[2] - kn.z); if (d < 3000) console.log('parked', p.id, fmtClock(p.fate.t, true), p.fate.kind, p.pos.map(Math.round)); }
for (const s of plan.strafes) if (s.t0 < t1 && s.t1 > t0) { const d = Math.hypot(s.p0[0] - kn.x, s.p0[2] - kn.z); if (d < 3000) console.log('strafe', s.id, s.by, fmtClock(s.t0, true), fmtClock(s.t1, true), s.p0.map(Math.round), s.p1.map(Math.round)); }
const f = plan.flightById.get('w1_shokaku_fighter_02'); const v = new THREE.Vector3();
for (let t = t0; t <= t1; t += 1) { f.getPosition(t, v); console.log(fmtClock(t, true), v.toArray().map(Math.round).join(','), f.state(t).phase, f.state(t).firing ? 'FIRE' : ''); }
