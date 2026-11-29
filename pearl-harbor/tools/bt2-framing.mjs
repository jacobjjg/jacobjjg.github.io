#!/usr/bin/env node
// Framing deltas of the film script between two battle plans (bt2 round): for every shot with a rig, at the three instants
// script-check judges (start, middle, end), the camera, its target and each rig subject.
//   node --import ./tools/node-three.mjs tools/bt2-framing.mjs --write FILE.json          (BT2_RAW=1: the plan as the builders left it)
//   node --import ./tools/node-three.mjs tools/bt2-framing.mjs --compare A.json B.json [--min 3]
import fs from 'node:fs';
import * as THREE from 'three';
import { fmtClock } from '../src/core/timeutil.js';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
if (val('compare')) {
  const A = JSON.parse(fs.readFileSync(val('compare'), 'utf8')), B = JSON.parse(fs.readFileSync(args[args.indexOf('--compare') + 2], 'utf8')), min = +val('min', 3);
  const d3 = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  let n = 0, worst = [];
  for (const k in A) {
    const a = A[k], b = B[k]; if (!b) { console.log(`missing in B: ${k}`); continue; }
    n++;
    const dc = d3(a.cam, b.cam), dt = d3(a.tgt, b.tgt);
    let ds = 0, sid = '';
    for (const id in a.subj) if (b.subj[id]) { const d = d3(a.subj[id], b.subj[id]); if (d > ds) { ds = d; sid = id; } }
    if (ds > min || dc > min) worst.push({ k, sim: a.sim, ds, sid, dc, dt, dist: a.dist });
  }
  worst.sort((x, y) => y.ds - x.ds);
  console.log(`${n} framed instants compared; ${worst.length} where a subject or the camera moved more than ${min} m:`);
  for (const w of worst) console.log(`  ${w.k.padEnd(28)} sim ${fmtClock(w.sim, true)}  subject ${w.sid.padEnd(24)} ${w.ds.toFixed(1).padStart(7)} m   camera ${w.dc.toFixed(1).padStart(7)} m   target ${w.dt.toFixed(1).padStart(7)} m   (camera-subject ${w.dist.toFixed(0)} m)`);
  process.exit(0);
}
const { createFilmApp, loadDirector } = await import('./film-env.mjs');
const app = await createFilmApp();
const dir = await loadDirector(app, val('script', 'src/systems/director/script.js'));
const reg = app.registry, plan = app.plan, out = {}, ev = {}, P = new THREE.Vector3();
const find = (id) => reg.get(id) || (plan && plan.flightById.get(id)) || null;
for (const s of dir.shots) {
  if (s.map && !s.hasRig) continue;
  const N = Math.max(8, Math.round(s.dur * 6));
  for (const i of [0, Math.round(N / 2), N]) {
    const u = i / N, t = s.start + Math.min(s.dur - 1e-3, u * s.dur);
    const e = dir.evaluate(t, ev), subj = {};
    for (const raw of s.rig.ids || []) { const id = dir.resolveId(raw), ent = find(id); if (ent && ent.getPosition) subj[id] = ent.getPosition(e.sim, P).toArray(); }
    out[`${s.id}@${u.toFixed(1)}`] = { sim: e.sim, cam: e.pose.position.toArray(), tgt: e.pose.target.toArray(), dist: e.pose.position.distanceTo(e.pose.target), subj };
  }
}
fs.writeFileSync(val('write'), JSON.stringify(out));
console.log(`${Object.keys(out).length} framed instants written (plan ${plan.raw ? 'RAW' : 'finished'})`);
