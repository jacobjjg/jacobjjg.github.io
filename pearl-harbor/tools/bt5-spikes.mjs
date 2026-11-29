#!/usr/bin/env node
// bt5: one-frame acceleration steps in every flight of the plan, as a chase camera at 24 fps would inherit them.
//   node --import ./tools/node-three.mjs tools/bt5-spikes.mjs [--fps 24] [--g 4] [--only id,id] [--match regex] [--from HH:MM] [--to HH:MM] [--top 40] [--table id] [--kind path,chase]
// Per flight, frames i = t0 .. t1 at 1/fps: v_i = (p_i+1 - p_i) * fps, a_i = (v_i - v_i-1) * fps.  A STEP is the part of a_i that its
// neighbours do not share: |a_i - (a_i-1 + a_i+1) / 2| (a kink in the path: an isolated spike of acceleration, or a velocity step).
// Reports every flight with a step over --g (default 4 g), worst first, with the phase there.  Exit 1 when any is found.
// Frames where the flight is not active, on a deck / parked (speed < 3 m/s on both sides) or in the frame of a fate (crash impact) are skipped.
import { build, THREE, T, clock } from './bt5-lib.mjs';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const fps = +val('fps', 24), G = +val('g', 4), top = +val('top', 40), h = 1 / fps;
const only = val('only') ? val('only').split(',') : null, match = val('match') ? new RegExp(val('match')) : null;
const KINDS = (val('kind', 'path,chase')).split(',');
const tFrom = val('from') ? T(val('from')) : -Infinity, tTo = val('to') ? T(val('to')) : Infinity, table = val('table');
const { plan } = await build();
// probe points per frame: the flight's own position, and a chase-camera point 30 m behind / 10 m beside / 5 m above it built from
// getVelocity (direction) the way the director's chase rig does - a step in that getter moves the camera (below 15 m/s: not probed)
const V3 = () => new THREE.Vector3(), Q = new THREE.Quaternion(), vel = V3(), up = V3(), rr = V3();
function probe(f, t, kind, out) {
  f.getPosition(t, out);
  out.slow = false;
  if (kind === 'path') return out;
  if (f.getVelocity) f.getVelocity(t, vel); else vel.set(0, 0, -1);
  // the director's chase rig (rigs.js chase, frame 'path'): forward from getVelocity, right horizontal, up = world up
  if (vel.lengthSq() < 15 * 15) { out.slow = true; return out; }     // taxiing / spinning in place: no direction worth following (frame skipped)
  out.slow = false;
  vel.normalize(); rr.set(-vel.z, 0, vel.x); if (rr.lengthSq() < 1e-6) rr.set(1, 0, 0); rr.normalize();
  return out.addScaledVector(vel, -30).addScaledVector(rr, 10).add(up.set(0, 5, 0));
}
const out = [];
for (const f of plan.flights) {
  if (only && !only.includes(f.id)) continue;
  if (match && !match.test(f.id)) continue;
  const a0 = Math.max(f.t0, tFrom), a1 = Math.min(f.t1, tTo);
  if (!(a1 > a0 + 6 * h)) continue;
  const n = Math.floor((a1 - a0) / h) - 1, fateT = f.fate && Number.isFinite(f.fate.t) ? f.fate.t : null;
  const worst = {}, count = { path: 0, chase: 0 };
  for (const kind of KINDS) {
    const P = [V3(), V3(), V3(), V3(), V3()];
    for (let k = 0; k < 4; k++) probe(f, a0 + k * h, kind, P[k]);
    for (let k = 4; k <= n; k++) {
      probe(f, a0 + k * h, kind, P[k % 5]);
      const p = (j) => P[(k - 4 + j) % 5];                // p(0..4) = frames k-4 .. k
      const tm = a0 + (k - 2) * h;
      const sp = p(3).distanceTo(p(1)) * fps / 2;
      if (sp < 3 || p(0).slow || p(1).slow || p(2).slow || p(3).slow || p(4).slow) continue;
      if (!f.isActive(tm - 2 * h) || !f.isActive(tm + 2 * h)) continue;
      if (fateT != null && Math.abs(tm - fateT) < 3 * h) continue;
      // second differences at frames k-3, k-2, k-1 (accelerations), step = middle minus mean of its neighbours
      let sx = 0, sy = 0, sz = 0, ax = 0, ay = 0, az = 0;
      for (const [j, w] of [[1, -0.5], [2, 1], [3, -0.5]]) {
        const A = p(j - 1), B = p(j), C = p(j + 1);
        const gx = (A.x - 2 * B.x + C.x) * fps * fps, gy = (A.y - 2 * B.y + C.y) * fps * fps, gz = (A.z - 2 * B.z + C.z) * fps * fps;
        sx += w * gx; sy += w * gy; sz += w * gz; if (j === 2) { ax = gx; ay = gy; az = gz; }
      }
      const g = Math.hypot(sx, sy, sz) / 9.81;
      if (table && f.id === table) console.log(`${kind.padEnd(5)} ${clock(tm)} +${((tm % 1) + 1) % 1 > 0 ? (tm % 1).toFixed(3) : '0'}  speed ${sp.toFixed(1)}  acc ${(Math.hypot(ax, ay, az) / 9.81).toFixed(2)} g  step ${g.toFixed(2)} g  ${f.state ? f.state(tm).phase : ''}`);
      if (g > G) { count[kind]++; if (!worst[kind] || g > worst[kind].g) worst[kind] = { g, t: tm, acc: Math.hypot(ax, ay, az) / 9.81, speed: sp, phase: f.state ? f.state(tm).phase : '?' }; }
    }
  }
  for (const kind of ['path', 'chase']) if (worst[kind]) out.push({ id: f.id, type: f.type, kind, frames: count[kind], ...worst[kind] });
}
out.sort((a, b) => b.g - a.g);
console.log(`bt5-spikes: ${out.length} flights with a one-frame step over ${G} g at ${fps} fps`);
for (const r of out.slice(0, top)) console.log(`${r.id.padEnd(34)} ${String(r.type).padEnd(5)} ${r.kind.padEnd(5)} ${clock(r.t)}  step ${r.g.toFixed(1)} g  (acc ${r.acc.toFixed(1)} g, ${r.speed.toFixed(0)} m/s, ${r.phase})  frames over: ${r.frames}`);
process.exit(out.length ? 1 : 0);
