#!/usr/bin/env node
// Trace one flight around a time: the chain of leaders, segment kinds, speeds, frame headings and second differences.
//   node --import ./tools/node-three.mjs tools/bt2-trace.mjs --flight ID --t 07:51:39.4 [--n 6] [--fps 24] [--up 1: trace its leader (2: the leader's leader) at the time it is seen]
import * as THREE from 'three';
import { buildNodePlan, val, clock, T } from './bt2-lib.mjs';
const { plan } = await buildNodePlan();
const ids = val('flight').split(','), fps = +val('fps', 24), dt = 1 / fps, n = +val('n', 6);
const tc = (() => { const s = val('t'); const m = /^(\d+):(\d+):([\d.]+)$/.exec(s); return m ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : T(s); })();
const p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3(), q = new THREE.Quaternion(), R = new THREE.Vector3(), U = new THREE.Vector3();
for (const id of ids) {
  let f = plan.flightById.get(id);
  if (!f) { console.log('no flight', id); continue; }
  console.log(`\n=== ${id} (${f.type}) life ${clock(f.t0)} - ${clock(f.t1)}`);
  // chain of leaders at tc
  let g = f, tt = tc, depth = 0, tcc = tc;
  const up = +val('up', 0);
  while (g && depth++ < 6) {
    if (depth - 1 === up) { f = g; tcc = tt; }
    const seg = g._find(Math.min(Math.max(tt, g.t0), g.t1));
    let extra = '';
    if (seg.kind === 'follow') extra = `slot ${seg._isTrack ? 'TRACK' : seg.slot.map((x) => x.toFixed(0))} lag ${seg.lag.toFixed(2)} exitDrop ${seg.exitDrop}`;
    if (seg.kind === 'trail') extra = `delay ${(seg._fd ? seg.delay(tt) : seg.delay).toFixed(2)}${seg._fd ? ' (fn)' : ''} lateral ${(seg._fl ? seg.lateral(tt) : seg.lateral).toFixed(1)}${seg._fl ? ' (fn)' : ''}`;
    if (seg.kind === 'path') { const k = seg.path, i = k._seg(tt); extra = `knots ${k.n}, interval ${clock(k.t[i])} .. ${clock(k.t[i + 1])}`; }
    console.log(`  ${'  '.repeat(depth - 1)}${g.id}: ${seg.kind}${seg.mode ? '/' + seg.mode : ''} [${clock(seg.t0)} .. ${clock(seg.t1)}] ${extra}`);
    if (seg.kind === 'follow') { tt -= seg.lag; g = seg.leader; } else if (seg.kind === 'trail') { tt -= seg._fd ? seg.delay(tt) : seg.delay; g = seg.leader; } else g = null;
  }
  console.log('     time          speed   hdg      alt    acc g   bank    frame.hdg  seg');
  for (let i = -n; i <= n; i++) {
    const t = tcc + i * dt;
    f.getPosition(t - dt, p0); f.getPosition(t, p1); f.getPosition(t + dt, p2);
    const a = Math.hypot(p2.x - 2 * p1.x + p0.x, p2.y - 2 * p1.y + p0.y, p2.z - 2 * p1.z + p0.z) / (dt * dt) / 9.80665;
    const vx = (p2.x - p0.x) / (2 * dt), vz = (p2.z - p0.z) / (2 * dt);
    f.getQuaternion(t, q); R.set(1, 0, 0).applyQuaternion(q); U.set(0, 1, 0).applyQuaternion(q);
    const fr = f.frameAt(t);
    console.log(`  ${clock(t)}  ${Math.hypot(vx, vz).toFixed(2).padStart(7)} ${(((Math.atan2(vx, -vz) * 180 / Math.PI) + 360) % 360).toFixed(2).padStart(7)} ${p1.y.toFixed(1).padStart(8)} ${a.toFixed(2).padStart(7)} ${(Math.atan2(-R.y, U.y) * 180 / Math.PI).toFixed(1).padStart(7)} ${fr.heading.toFixed(3).padStart(9)}  ${f.segKindAt(t)}`);
  }
}
