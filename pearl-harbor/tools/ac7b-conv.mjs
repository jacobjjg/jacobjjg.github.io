// r7b: do the light-AA streams of one ship converge?  For every 1 s chunk with two or more of a ship's light guns firing,
// the spread of the guns' aim points at 600 m along their lines of fire (median / p25 / p90 over chunks) and the chunks in
// which two guns' mean lines of fire differ by more than 6 degrees, with TRACER_CONVERGE.shareLead off (pre-r7) and on.
//   node --import ./tools/node-three.mjs tools/ac7b-conv.mjs [--ship nevada] [--from 09:00:00 --to 09:12:00]
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T } from '../src/core/timeutil.js';
import * as L from '../src/systems/weapons/logic.js';
const argv = process.argv.slice(2), arg = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const app = await createFilmApp();          // ships (their AA sites), places and the battle plan, as in the browser
const plan = app.plan;
const ship = arg('ship', 'nevada'), t0 = T(arg('from', '08:55:00')), t1 = T(arg('to', '09:12:00'));
const run = (share) => {
  L.TRACER_CONVERGE.shareLead = share; L.TRACER_CONVERGE.burstErr = share ? 0.4 : 0.8;
  const ctx = { app, plan, targets: new L.Targets(plan), cull: null };
  const sites = L.makeSites(plan.aa).filter((S) => S.site.attach === ship && !S.gun.heavy);
  const spreads = []; let rounds = 0, chunks = 0, diverge = 0;
  for (let c = Math.floor(t0); c < t1; c++) {
    const pts = [];
    for (const S of sites) {
      const out = []; L.aaChunk(ctx, S, c, out);
      for (let i = 0; i + 11 < out.length; i += 12) {
        const vx = out[i + 4], vy = out[i + 5], vz = out[i + 6], v = Math.hypot(vx, vy, vz); if (v < 1) continue;
        rounds++; pts.push([out[i] + vx / v * 600, out[i + 1] + vy / v * 600, out[i + 2] + vz / v * 600, S.site.id]);
      }
    }
    if (new Set(pts.map((p) => p[3])).size < 2) continue;
    chunks++;
    // mean direction per gun; the chunk 'diverges' when two guns' mean lines of fire differ by more than 6 degrees
    const by = new Map(); for (const q of pts) { const a = by.get(q[3]) || [0, 0, 0, 0]; a[0] += q[0]; a[1] += q[1]; a[2] += q[2]; a[3]++; by.set(q[3], a); }
    const ms = [...by.values()].map((a) => [a[0] / a[3], a[1] / a[3], a[2] / a[3]]);
    let dmax = 0; for (let i = 0; i < ms.length; i++) for (let j = i + 1; j < ms.length; j++) dmax = Math.max(dmax, Math.hypot(ms[i][0] - ms[j][0], ms[i][1] - ms[j][1], ms[i][2] - ms[j][2]));
    if (dmax > 600 * Math.tan(6 * Math.PI / 180)) diverge++;
    const m = [0, 1, 2].map((k) => pts.reduce((s, p) => s + p[k], 0) / pts.length);
    spreads.push(Math.sqrt(pts.reduce((s, p) => s + (p[0] - m[0]) ** 2 + (p[1] - m[1]) ** 2 + (p[2] - m[2]) ** 2, 0) / pts.length));
  }
  spreads.sort((a, b) => a - b);
  return { sites: sites.length, rounds, chunksWith2Guns: chunks, medianSpreadAt600m: Math.round(spreads[spreads.length >> 1] || 0), p25: Math.round(spreads[spreads.length >> 2] || 0), p90: Math.round(spreads[Math.floor(spreads.length * 0.9)] || 0), divergingChunks: diverge };
};
const a = run(false), b = run(true);
console.log(JSON.stringify({ ship, perGunLead: a, sharedLead: b }));
console.log(b.medianSpreadAt600m < a.medianSpreadAt600m ? 'AC7B CONV OK' : 'AC7B CONV: no tighter');
