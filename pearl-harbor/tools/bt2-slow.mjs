#!/usr/bin/env node
// For every flight that follows a guide (w2 level divisions etc.): the guide's lowest airspeed in the minutes after the
// flight's last release, and the flight's own.  bt2 diagnostics.
import * as THREE from 'three';
import { buildNodePlan, val, clock } from './bt2-lib.mjs';
import { stallSpeed } from '../src/systems/battle/perf.js';
const { plan } = await buildNodePlan();
const v = new THREE.Vector3(), w = plan.wind, KT = 0.514444;
const as = (f, t) => { f.getVelocity(t, v); return Math.hypot(v.x - w.x, v.y - w.y, v.z - w.z); };
const seen = new Map();
for (const f of plan.flights) {
  if (!new RegExp(val('match', 'level')).test(f.id) || !f.ordnanceIds.length) continue;
  const tl = Math.max(...f.ordnanceIds.map((id) => plan.ordnanceById.get(id).t0));
  let mf = Infinity, tf = 0, mg = Infinity, tg = 0, gid = null;
  for (let t = tl; t < tl + 300 && t < f.t1; t += 0.5) {
    const a = as(f, t); if (a < mf) { mf = a; tf = t; }
    const s = f._find(t); if (s.leader) { gid = s.leader.id; const b = as(s.leader, t - (s.lag || 0)); if (b < mg) { mg = b; tg = t; } }
  }
  const vs = stallSpeed(f.type, null);
  if (mf < vs * 1.15 || mg < vs * 1.3) console.log(`${f.id.padEnd(24)} last release ${clock(tl)}  own min ${(mf / KT).toFixed(0)} kn at ${clock(tf)}   guide ${gid} min ${(mg / KT).toFixed(0)} kn at ${clock(tg)}  (stall ${(vs / KT).toFixed(0)})`);
}
