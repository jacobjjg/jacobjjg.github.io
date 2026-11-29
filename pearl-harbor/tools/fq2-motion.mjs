#!/usr/bin/env node
// Camera motion and framing of the film at 24 fps, renderer-free (film QA, second round).
//   node --import ./tools/node-three.mjs tools/fq2-motion.mjs [--from SHOTID] [--to SHOTID] [--only a,b] [--table] [--fps 24]
// Also imported by tools/script-check.mjs (motionCheck), which turns the findings into warnings.
//
// Per shot, every frame: camera position, velocity, acceleration, view direction, angular velocity and
// acceleration, the explosion-shake amplitude, and the subject's place in the picture.  Reports
//   * velocity steps: a one-frame change of velocity far above the shot's own (a kink in the camera path)
//   * angular steps: a one-frame change of angular velocity (a jerk in pan / tilt), shake excluded
//   * speeds a camera platform could not do (ground / boat / helicopter rigs; chase rigs fly with aircraft)
//   * starts and stops: a camera that is already accelerating hard in the first or last 0.25 s
//   * safe area: the subject outside the 2.39:1 picture's action-safe area (90 %), or under the subtitle band
import * as THREE from 'three';

const DEG = 180 / Math.PI;
const G = 9.81;

/**
 * shots: the director's shots (dir.shots); returns { rows: [per-shot summary], warns: [strings] }.
 * opts: { fps = 24, from, to, only: [ids], aspect = 16 / 9, letterbox = true }
 */
export function motionCheck(dir, app, opts = {}) {
  const fps = opts.fps || 24, aspect = opts.aspect || 16 / 9;
  const shots = dir.shots;
  let i0 = 0, i1 = shots.length - 1;
  if (opts.from) i0 = Math.max(0, shots.findIndex((s) => s.id === opts.from));
  if (opts.to) i1 = shots.findIndex((s) => s.id === opts.to); if (i1 < 0) i1 = shots.length - 1;
  const cam = new THREE.PerspectiveCamera(35, aspect, 0.3, 3e6);
  const P = new THREE.Vector3(), F = new THREE.Vector3(), S = new THREE.Vector3();
  const rows = [], warns = [];
  const ev = {};
  // picture band of a 2.39:1 letterbox inside a 16:9 frame, in NDC; action-safe = 90 % of it
  const band = Math.min(1, aspect / 2.39 * 1);
  for (let si = i0; si <= i1; si++) {
    const s = shots[si];
    if (opts.only && !opts.only.includes(s.id)) continue;
    if (s.map && !s.hasRig) continue;
    const raw = dir.script.shots[s.index] || {};
    if (raw.black === true || s.black === true) continue;
    const n = Math.max(2, Math.round(s.dur * fps));
    const pos = [], fwd = [], shake = [], subj = [], fovs = [], ts = [], dists = [];
    for (let k = 0; k <= n; k++) {
      const t = s.start + Math.min(s.dur - 1e-4, k / fps);
      ts.push(t);
      const e = dir.evaluate(t, ev);
      pos.push(e.pose.position.clone());
      fwd.push(F.set(0, 0, -1).applyQuaternion(e.pose.quaternion).clone());
      shake.push(e.pose.shake || 0);
      fovs.push(e.pose.fov);
      // subject in the picture
      let sp = null;
      const rig = s.rig;
      if (rig && rig.subject && s.ctx) { try { sp = rig.subject.at(s.ctx, S.set(0, 0, 0)); } catch (_) { sp = null; } }
      if (!sp) sp = S.copy(e.pose.target);
      cam.position.copy(e.pose.position); cam.quaternion.copy(e.pose.quaternion); cam.fov = e.pose.fov; cam.aspect = aspect;
      cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
      const v = sp.clone().project(cam);
      const behind = sp.clone().sub(cam.position).dot(fwd[k]) < 0;
      subj.push({ x: v.x, y: v.y, behind });
      dists.push(sp.distanceTo(cam.position));
    }
    // kinematics
    const vel = [], acc = [], om = [], dom = [];
    const dt = (k) => Math.max(1e-4, ts[k + 1] - ts[k]);
    for (let k = 0; k < n; k++) vel.push(pos[k + 1].clone().sub(pos[k]).multiplyScalar(1 / dt(k)));
    for (let k = 0; k < n - 1; k++) acc.push(vel[k + 1].clone().sub(vel[k]).multiplyScalar(2 / (dt(k) + dt(k + 1))));
    for (let k = 0; k < n; k++) om.push(Math.acos(Math.max(-1, Math.min(1, fwd[k].dot(fwd[k + 1])))) * DEG / dt(k));
    for (let k = 0; k < n - 1; k++) dom.push((om[k + 1] - om[k]) * 2 / (dt(k) + dt(k + 1)));
    const meanDist = dists.reduce((a, b) => a + b, 0) / Math.max(1, dists.length);
    const scale = Math.max(1, meanDist / 600);     // a far camera may move proportionally faster (same angular effect)
    const speeds = vel.map((v) => v.length());
    const accs = acc.map((a) => a.length());
    const med = (a) => { const b = a.slice().sort((x, y) => x - y); return b.length ? b[b.length >> 1] : 0; };
    const medAcc = med(accs), medOm = med(om);
    const quiet = (k) => shake[k] < 0.03 && shake[k + 1] < 0.03 && shake[k + 2] < 0.03 && (k < 1 || shake[k - 1] < 0.03);
    // velocity steps: acceleration spikes far above the shot's own level
    // a kink = an isolated spike of acceleration (a velocity step), not a sustained pull: compare with the frames 2 away
    let worstA = 0, worstAk = -1;
    for (let k = 0; k < accs.length; k++) {
      const nb = Math.max(k >= 2 ? accs[k - 2] : 0, k + 2 < accs.length ? accs[k + 2] : 0, 0.3 * G);
      if (quiet(k) && accs[k] > 3 * nb && accs[k] > worstA) { worstA = accs[k]; worstAk = k; }
    }
    let worstDom = 0, worstDomK = -1;
    for (let k = 0; k < dom.length; k++) if (quiet(k) && Math.abs(dom[k]) > worstDom) { worstDom = Math.abs(dom[k]); worstDomK = k; }
    const maxSpeed = Math.max(...speeds), maxOm = Math.max(...om.filter((_, k) => quiet(Math.min(k, om.length - 1))), 0);
    const agl = Math.min(...pos.map((p) => p.y - Math.max(0, app.height.at(p.x, p.z) || 0)));
    const startA = Math.max(...accs.slice(0, Math.max(1, Math.round(0.25 * fps)))), endA = Math.max(...accs.slice(-Math.max(1, Math.round(0.25 * fps))));
    // framing
    const bandY = (raw.letterbox === 0 ? 1 : band);
    let out = 0, under = 0, behind = 0, xMax = 0, yMin = 1, yMax = -1;
    for (const q of subj) {
      if (q.behind) { behind++; continue; }
      xMax = Math.max(xMax, Math.abs(q.x)); yMin = Math.min(yMin, q.y); yMax = Math.max(yMax, q.y);
      if (Math.abs(q.x) > 0.9 || Math.abs(q.y) > 0.9 * bandY) out++;
      else if (q.y < -0.62 * bandY && s.narration && s.narration.length) under++;   // lower 19 % of the picture: subtitle band
    }
    const N = subj.length;
    const row = { id: s.id, type: s.rigType, dur: s.dur, maxSpeed, medAcc, worstA, worstAu: worstAk / n, maxOm, worstDom, worstDomU: worstDomK / n, startA, endA, agl, outPct: 100 * out / N, underPct: 100 * under / N, behindPct: 100 * behind / N, xMax, yMin, yMax, fov0: fovs[0], fov1: fovs[fovs.length - 1] };
    rows.push(row);
    // ---- findings ----
    const W = (m) => warns.push(`[${s.id}] ${m}`);
    const air = s.rigType === 'chase' || s.rigType === 'mount' || s.rigType === 'flyby';
    if (s.rigType === 'topdown') { /* strategic plates: zooms of tens of km, judged on the map */ }
    else {
    // a kink: one frame with an acceleration over 4 g and over 6x the shot's median
    if (worstA > 4 * G * scale && worstA > 6 * Math.max(medAcc, 1)) W(`velocity step (isolated acceleration spike): ${(worstA / G).toFixed(1)} g in one frame at u=${row.worstAu.toFixed(2)} (shot median ${(medAcc / G).toFixed(2)} g)`);
    if (worstDom > 400 && !air) W(`angular step: ${worstDom.toFixed(0)} deg/s^2 at u=${row.worstDomU.toFixed(2)}`);
    else if (worstDom > 1500) W(`angular step: ${worstDom.toFixed(0)} deg/s^2 at u=${row.worstDomU.toFixed(2)}`);
    if (!air && maxSpeed > 120 * scale && agl < 3000) W(`camera at ${maxSpeed.toFixed(0)} m/s ${agl.toFixed(0)} m above ground (faster than a helicopter)`);
    if (maxOm > 45 && s.rigType !== 'flyby') W(`pan at ${maxOm.toFixed(0)} deg/s (shake excluded)`);
    if (!air && (startA > 3 * G * scale || endA > 3 * G * scale)) W(`hard ${startA > endA ? 'start' : 'stop'}: ${(Math.max(startA, endA) / G).toFixed(1)} g`);
    if (s.rigType !== 'mount' && behind) W(`subject behind the camera in ${(100 * behind / N).toFixed(0)} % of frames`);
    if (s.rigType !== 'mount' && out / N > 0.02) W(`subject outside the action-safe area in ${(100 * out / N).toFixed(0)} % of frames (|x| max ${xMax.toFixed(2)}, y ${yMin.toFixed(2)}..${yMax.toFixed(2)})`);
    if (under / N > 0.25) W(`subject in the subtitle band in ${(100 * under / N).toFixed(0)} % of frames`);
    }
    if (air && maxSpeed > 260 && s.rigType !== 'chase') W(`camera at ${maxSpeed.toFixed(0)} m/s`);
  }
  return { rows, warns };
}

// ---- CLI ---------------------------------------------------------------------------------------------
if (import.meta.url === `file://${process.argv[1]}`) {
  const { createFilmApp, loadDirector } = await import('./film-env.mjs');
  const args = process.argv.slice(2);
  const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
  const app = await createFilmApp();
  const dir = await loadDirector(app, 'src/systems/director/script.js');
  const { rows, warns } = motionCheck(dir, app, { fps: +val('fps', 24), from: val('from', 'br_first_bomb'), to: val('to'), only: val('only') ? val('only').split(',') : null });
  if (args.includes('--table')) {
    console.log('shot                   type     vmax  aMed(g) aMax(g)@u    wMax  dw/dt@u        agl  out%  sub%  x|max  y range');
    for (const r of rows) console.log(`${r.id.padEnd(22)} ${r.type.padEnd(7)} ${r.maxSpeed.toFixed(0).padStart(5)} ${(r.medAcc / G).toFixed(2).padStart(7)} ${(r.worstA / G).toFixed(1).padStart(6)}@${r.worstAu.toFixed(2)} ${r.maxOm.toFixed(0).padStart(6)} ${r.worstDom.toFixed(0).padStart(6)}@${r.worstDomU.toFixed(2)} ${r.agl.toFixed(0).padStart(6)} ${r.outPct.toFixed(0).padStart(4)} ${r.underPct.toFixed(0).padStart(5)}  ${r.xMax.toFixed(2)}  ${r.yMin.toFixed(2)}..${r.yMax.toFixed(2)}`);
  }
  console.log(`\n${warns.length} motion / framing finding(s)`);
  for (const w of warns) console.log('  ' + w);
}
