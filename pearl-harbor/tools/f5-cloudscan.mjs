#!/usr/bin/env node
// Camera and cloud (film QA, fifth round): every shot of the film sampled at 24 fps against the clouds system's own
// density law (clouds.insideAt, renderer-free through tools/f5-cloudlib.mjs).
//   node --import ./tools/node-three.mjs tools/f5-cloudscan.mjs [--only a,b] [--from ID --to ID] [--fps 24] [--table] [--lens] [--script path]
// Reports, per shot:
//   INSIDE  frames whose camera is inside cloud (insideAt > 0.02 at the camera)
//   NEAR    frames with cloud within 150 m of the camera (6 points on the axes; the sky README's camera rule)
//   SIGHT   frames with more than 100 m of cloud (integral of insideAt) between the camera and the shot's subject
//           (rig.subject, else the aim point); topdown / map plates look through the layer by design and are listed apart
//   LENS    (--lens) frames with more than 60 m of cloud in the first 400 m of five rays across the picture
//   LINE    a line of sight the record says was clear (SIGHTLINES) crosses more cloud than its `max` (100 m)
// Exit code 1 when an INSIDE, SIGHT or LINE finding exists.  Also imported by tools/script-check.mjs (cloudScan).
import * as THREE from 'three';
import { T, fmtClock } from '../src/core/timeutil.js';

const NEAR_R = 150, SIGHT_MAX = 100, INSIDE_MIN = 0.02, LENS_D = 400, LENS_MAX = 60;

// Lines of sight the record says were clear (checked every second of their window, whatever the cameras do):
// the Hiryu level formation bombed Arizona visually (clouds_weather.js KEEP_CLEAR los_hiryu_bombsight): a thin cloud edge may
// cross the line (at most about 65 m now), a cumulus (600 - 840 m before round 5) may not.
export const SIGHTLINES = [
  { id: 'hiryu_bombsight', from: 'w1_hiryu_level_01', to: 'arizona', t0: '08:05:27', t1: '08:05:50', max: SIGHT_MAX },
];

/**
 * dir: the director with the film loaded; clouds: makeNodeClouds(app).  Returns { rows, findings, plates, ms }.
 * opts: { fps = 24, only, from, to, lens = false, aspect = 16 / 9 }
 */
export function cloudScan(dir, app, clouds, opts = {}) {
  const t0 = Date.now();
  const fps = opts.fps || 24, aspect = opts.aspect || 16 / 9;
  const shots = dir.shots;
  let i0 = 0, i1 = shots.length - 1;
  if (opts.from) i0 = Math.max(0, shots.findIndex((s) => s.id === opts.from));
  if (opts.to) { i1 = shots.findIndex((s) => s.id === opts.to); if (i1 < 0) i1 = shots.length - 1; }
  const cam = new THREE.PerspectiveCamera(35, aspect, 0.3, 3e6);
  const S = new THREE.Vector3(), Q = new THREE.Vector3(), R = new THREE.Vector3();
  const ev = {};
  const rows = [], findings = [], plates = [], lines = [];
  const offs = [[NEAR_R, 0, 0], [-NEAR_R, 0, 0], [0, NEAR_R, 0], [0, -NEAR_R, 0], [0, 0, NEAR_R], [0, 0, -NEAR_R]];
  const rays = [[0, 0], [0.7, 0.45], [-0.7, 0.45], [0.7, -0.45], [-0.7, -0.45]];
  const lo = clouds.layer.bottom - 200, hi = clouds.layer.top + 200;
  for (let si = i0; si <= i1; si++) {
    const s = shots[si];
    if (opts.only && !opts.only.includes(s.id)) continue;
    if (s.map && !s.hasRig) continue;
    const raw = dir.script.shots[s.index] || {};
    if (raw.black === true || s.black === true) continue;
    const plate = !!(raw.rig && /^(topdown|overhead|map)$/.test(raw.rig.type));
    const n = Math.max(2, Math.round(s.dur * fps));
    const row = { id: s.id, index: s.index, start: s.start, dur: s.dur, plate, frames: n + 1, inside: [], near: [], sight: [], lens: [], maxInside: 0, maxNear: 0, maxSight: 0, maxLens: 0, sightAt: null, camAt: null, minAlt: Infinity, maxAlt: -Infinity };
    for (let k = 0; k <= n; k++) {
      const tau = Math.min(s.dur - 1e-4, k / fps), d = s.start + tau;
      const e = dir.evaluate(d, ev);
      const sim = e.state.sim, P = e.pose.position;
      row.minAlt = Math.min(row.minAlt, P.y); row.maxAlt = Math.max(row.maxAlt, P.y);
      // (a) camera inside / near cloud
      if (P.y > lo - NEAR_R && P.y < hi + NEAR_R) {
        const d0 = clouds.insideAt(P, sim);
        if (d0 > INSIDE_MIN) { row.inside.push(tau); if (d0 > row.maxInside) { row.maxInside = d0; row.camAt = [Math.round(P.x), Math.round(P.y), Math.round(P.z), +tau.toFixed(2)]; } }
        let dn = 0;
        for (const o of offs) dn = Math.max(dn, clouds.insideAt(Q.set(P.x + o[0], P.y + o[1], P.z + o[2]), sim));
        if (dn > INSIDE_MIN) { row.near.push(tau); row.maxNear = Math.max(row.maxNear, dn); if (!row.camAt) row.camAt = [Math.round(P.x), Math.round(P.y), Math.round(P.z), +tau.toFixed(2)]; }
      }
      // (b) cloud between the camera and the subject
      let sp = null;
      const rig = s.rig;
      if (rig && rig.subject && s.ctx) { try { sp = rig.subject.at(s.ctx, S.set(0, 0, 0)); } catch (_) { sp = null; } }
      if (!sp || !Number.isFinite(sp.x)) sp = S.copy(e.pose.target);
      const along = clouds.cloudAlong(P, sp, sim, { step: plate ? 25 : 12 });
      if (along.metres > SIGHT_MAX) {
        if (!plate) row.sight.push(tau);
        if (along.metres > row.maxSight) { row.maxSight = along.metres; row.sightAt = [...(along.at || []), +tau.toFixed(2)]; }
      } else if (along.metres > row.maxSight) { row.maxSight = along.metres; row.sightAt = [...(along.at || []), +tau.toFixed(2)]; }
      // (c) cloud close to the lens anywhere in the picture
      if (opts.lens && P.y > lo - LENS_D && P.y < hi + LENS_D) {
        cam.position.copy(P); cam.quaternion.copy(e.pose.quaternion); cam.fov = e.pose.fov; cam.aspect = aspect;
        cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
        let worst = 0;
        for (const [x, y] of rays) {
          R.set(x, y, 0.5).unproject(cam).sub(P).normalize().multiplyScalar(LENS_D).add(P);
          worst = Math.max(worst, clouds.cloudAlong(P, R, sim, { step: 10 }).metres);
        }
        if (worst > LENS_MAX) row.lens.push(tau);
        row.maxLens = Math.max(row.maxLens, worst);
      }
    }
    rows.push(row);
    const span = (a) => (a.length ? `${a[0].toFixed(2)}-${a[a.length - 1].toFixed(2)} s` : '');
    if (row.inside.length) findings.push({ id: s.id, kind: 'INSIDE', frames: row.inside.length, msg: `${s.id}: camera inside cloud on ${row.inside.length}/${row.frames} frames (${span(row.inside)}), max density ${row.maxInside.toFixed(2)} at ${JSON.stringify(row.camAt)}` });
    if (row.sight.length) findings.push({ id: s.id, kind: 'SIGHT', frames: row.sight.length, msg: `${s.id}: ${row.maxSight.toFixed(0)} m of cloud between camera and subject on ${row.sight.length}/${row.frames} frames (${span(row.sight)}), densest at ${JSON.stringify(row.sightAt)}` });
    if (row.near.length && !row.inside.length) findings.push({ id: s.id, kind: 'NEAR', frames: row.near.length, msg: `${s.id}: cloud within ${NEAR_R} m of the camera on ${row.near.length}/${row.frames} frames (${span(row.near)}), max ${row.maxNear.toFixed(2)} at ${JSON.stringify(row.camAt)}` });
    if (row.lens.length) findings.push({ id: s.id, kind: 'LENS', frames: row.lens.length, msg: `${s.id}: ${row.maxLens.toFixed(0)} m of cloud within ${LENS_D} m of the lens on ${row.lens.length}/${row.frames} frames (${span(row.lens)})` });
    if (plate) plates.push({ id: s.id, maxSight: row.maxSight, at: row.sightAt });
  }
  // the record's clear lines of sight
  const A = new THREE.Vector3(), B = new THREE.Vector3();
  for (const L of opts.lines || SIGHTLINES) {
    const fa = app.plan && app.plan.flightById ? app.plan.flightById.get(L.from) : null, ea = fa || app.registry.get(L.from), eb = app.registry.get(L.to);
    if (!ea || !eb) { findings.push({ id: L.id, kind: 'LINE', frames: 0, msg: `sight line ${L.id}: unknown ${ea ? L.to : L.from}` }); continue; }
    let worst = 0, at = null;
    for (let t = T(L.t0); t <= T(L.t1) + 1e-6; t += 1) {
      ea.getPosition(t, A); eb.getPosition(t, B);
      const r = clouds.cloudAlong(A, B, t, { step: 10 });
      if (r.metres > worst) { worst = r.metres; at = fmtClock(t, true); }
    }
    if (worst > L.max) findings.push({ id: L.id, kind: 'LINE', frames: 1, msg: `sight line ${L.id} (${L.from} -> ${L.to}, ${L.t0}-${L.t1}): ${worst.toFixed(0)} m of cloud at ${at} (record: seen)` });
    lines.push({ id: L.id, worst, at });
  }
  return { rows, findings, plates, lines, ms: Date.now() - t0 };
}

// ---- CLI ------------------------------------------------------------------------------------------------
const isMain = import.meta.url === `file://${process.argv[1]}` || (process.argv[1] || '').endsWith('f5-cloudscan.mjs');
if (isMain) {
  const args = process.argv.slice(2);
  const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
  const flag = (k) => args.includes(`--${k}`);
  const { createFilmApp, loadDirector } = await import('./film-env.mjs');
  const { makeNodeClouds } = await import('./f5-cloudlib.mjs');
  const app = await createFilmApp();
  const dir = await loadDirector(app, val('script', 'src/systems/director/script.js'));
  const clouds = await makeNodeClouds(app);
  const r = cloudScan(dir, app, clouds, { fps: +val('fps', 24), only: val('only') ? val('only').split(',') : null, from: val('from'), to: val('to'), lens: flag('lens') });
  const frames = r.rows.reduce((a, x) => a + x.frames, 0);
  console.log(`CLOUD SCAN  ${r.rows.length} shots, ${frames} frames at ${+val('fps', 24)} fps in ${(r.ms / 1000).toFixed(1)} s`);
  if (flag('table')) {
    console.log('  shot                   alt min..max (m)   inside  near  sight(max m)  lens(max m)');
    for (const x of r.rows) {
      if (x.maxAlt < clouds.layer.bottom - 400 && !x.maxSight && !x.plate) continue;
      console.log(`  ${x.id.padEnd(22)} ${x.minAlt.toFixed(0).padStart(7)}..${x.maxAlt.toFixed(0).padEnd(8)} ${String(x.inside.length).padStart(6)} ${String(x.near.length).padStart(5)} ${x.maxSight.toFixed(0).padStart(8)}${x.plate ? ' (plate)' : '        '} ${x.maxLens.toFixed(0).padStart(8)}`);
    }
  }
  for (const f of r.findings) console.log(`  ${f.kind.padEnd(6)} ${f.msg}`);
  if (r.plates.length) console.log(`  plates (look down through the layer by design): ${r.plates.map((p) => `${p.id} ${p.maxSight.toFixed(0)} m`).join(', ')}`);
  for (const l of r.lines) console.log(`  sight line ${l.id}: at most ${l.worst.toFixed(0)} m of cloud (${l.at})`);
  const bad = r.findings.filter((f) => f.kind === 'INSIDE' || f.kind === 'SIGHT' || f.kind === 'LINE');
  console.log(bad.length ? `${bad.length} finding(s) to fix` : 'clean: no camera inside cloud, no subject behind more than 100 m of cloud');
  process.exit(bad.length ? 1 : 0);
}
