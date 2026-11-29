#!/usr/bin/env node
// Film quality pass (fq1): the editor's motion and sound-timing check of the film, renderer-free.
//
//   node --import ./tools/node-three.mjs tools/fq1-check.mjs [--from co_island --to tr_wheeler_dive] [--motion] [--timing] [--only id,id] [--fps 24]
//
// --timing  every narration line against its MEASURED recording (assets/audio/narration/state.json: speech = where the
//           last sound ends): slot >= speech + 0.1 s, >= 0.35 s of silence before the next line starts, how far the
//           speech runs past its shot's cut and what the next shot is, music cue changes and cuts that land while a
//           line is being spoken (the lines the recording check flagged are marked).
// --motion  every frame of every shot at --fps (default 24): camera speed, acceleration (g), angular velocity and
//           acceleration, the largest frame-to-frame step in velocity / angular velocity (a discontinuity shows as a
//           spike), and where the shot's subjects sit in the frame (16:9 with the 2.39:1 letterbox; the safe area keeps
//           clear of the letterbox, the frame edge and the subtitle band) - share of frames outside, worst NDC.
// Prints tables; exits 0 (it is a report, the judgement is the editor's); --strict exits 1 on any 'BAD' row.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createFilmApp, loadDirector, ROOT } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';

const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const FPS = +val('fps', 24);
const ASPECT = 16 / 9;
// safe area in NDC (x right, y up, -1..1 of the full 16:9 frame): letterbox at |y| > 0.744; subtitles + lower third
// below y = -0.42 at 960 x 540 (filmLayout: band top 89 px, captions above it); 5 % in from the side edges
const SAFE = { x: 0.86, yTop: 0.66, yBottom: -0.40 };
const FLAGGED = { n_006: 'pace', n_056: 'pace', n_060: 'pace', n_094: 'pace', n_118: 'pace', n_028: 'start', n_069: 'start' };

const app = await createFilmApp();
const dir = await loadDirector(app, val('script', 'src/systems/director/script.js'));   // --script PATH: another script (e.g. a saved copy, for before / after)
const from = val('from', 'co_island'), to = val('to', 'tr_wheeler_dive');
const i0 = dir.shots.findIndex((s) => s.id === from), i1 = dir.shots.findIndex((s) => s.id === to);
const only = val('only') ? val('only').split(',') : null;
const shots = dir.shots.slice(i0, i1 + 1).filter((s) => !only || only.includes(s.id) || only.includes(s.chapter));
const bad = [];
const f1 = (x) => (Number.isFinite(x) ? x.toFixed(1) : '-');
const f2 = (x) => (Number.isFinite(x) ? x.toFixed(2) : '-');

// ---------------------------------------------------------------------------------------------------------
if (flag('timing') || !flag('motion')) {
  const state = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/narration/state.json'), 'utf8')).lines;
  const ids = new Set(shots.map((s) => s.id));
  const N = dir.narration;
  console.log('\nline   shot               start   slot speech  s+0.1  silence  past-cut  next shot / notes');
  for (let k = 0; k < N.length; k++) {
    const n = N[k];
    if (!ids.has(n.shot)) continue;
    const rec = state[n.id] || {}, sp = rec.speech, slot = n.end - n.start;
    const shot = dir.shot(n.shot), next = N[k + 1];
    const spEnd = n.start + (Number.isFinite(sp) ? sp : slot);
    const silence = next ? next.start - spEnd : Infinity;
    const past = spEnd - shot.end;
    const notes = [];
    if (Number.isFinite(sp) && slot < sp + 0.1 - 1e-6) { notes.push(`BAD slot < speech + 0.1 (${f2(sp + 0.1)})`); bad.push(n.id); }
    if (silence < 0.35 - 1e-6) { notes.push(`BAD only ${f2(silence)} s before ${next.id}`); bad.push(n.id); }
    // cuts inside the spoken part of the line
    for (const s of dir.shots) {
      if (s.start > n.start + 0.05 && s.start < spEnd - 0.05) {
        const mus = s.music && s.music.start === s.start ? ` music->${s.music.cue}` : '';
        const ch = s.chapter !== shot.chapter ? ' CHAPTER' : '';
        notes.push(`cut to ${s.id} ${f1(s.start - n.start)} s into the line${mus}${ch}`);
        if (FLAGGED[n.id] || ch || mus || s.map || (s.title)) { notes.push('CHECK'); }
      }
    }
    if (FLAGGED[n.id]) notes.push(`flagged: ${FLAGGED[n.id]}`);
    if (shot.music && Math.abs(shot.music.start - n.start) < 0.3) notes.push(`music ${shot.music.cue} starts with the line`);
    console.log(`${n.id}  ${n.shot.padEnd(17)} ${f1(n.start).padStart(6)} ${f1(slot).padStart(6)} ${f2(sp).padStart(6)} ${f2(Number.isFinite(sp) ? sp + 0.1 : NaN).padStart(6)} ${f2(silence).padStart(8)} ${f1(past).padStart(9)}  ${notes.join('; ')}`);
  }
  console.log('\nmusic cues (shot start = cue start):');
  let prev = null;
  for (const s of shots) {
    const c = s.music ? s.music.cue : null;
    if (c !== prev) {
      const sp = N.find((n) => n.start < s.start && n.end > s.start);
      console.log(`  ${f1(s.start).padStart(6)}  ${String(c).padEnd(8)} at ${s.id}${sp ? `   (during ${sp.id}${FLAGGED[sp.id] ? ' FLAGGED' : ''})` : ''}`);
    }
    prev = c;
  }
}

// ---------------------------------------------------------------------------------------------------------
if (flag('motion')) {
  const reg = app.registry, plan = app.plan;
  const find = (id) => reg.get(id) || (plan && (plan.flightById.get(id) || (plan.ordnanceById && plan.ordnanceById.get(id)))) || null;
  const P = new THREE.Vector3(), Qi = new THREE.Quaternion(), D = new THREE.Vector3(), W = new THREE.Vector3(), dq = new THREE.Quaternion();
  console.log('\nshot               rig      vmax  amax(g) dv-step  wmax  dw-step  fov    subject: out%  xmin  xmax  ymin  ymax   (m/s, g, m/s/frame, deg/s, deg/s/frame)');
  for (const s of shots) {
    if (s.map && !s.hasRig) { console.log(`${s.id.padEnd(18)} map`); continue; }
    const n = Math.max(2, Math.round(s.dur * FPS));
    let pPrev = null, vPrev = null, qPrev = null, wPrev = null;
    let vmax = 0, amax = 0, dvmax = 0, wmax = 0, dwmax = 0, dvAt = 0, dwAt = 0, amAt = 0, fovMin = 1e9, fovMax = 0;
    const subj = [...new Set(s.rig.ids.map((r) => dir.resolveId(r)))].filter((id) => find(id));
    const st = subj.map(() => ({ out: 0, n: 0, xmin: 9, xmax: -9, ymin: 9, ymax: -9 }));
    const tgtSt = { out: 0, n: 0, xmin: 9, xmax: -9, ymin: 9, ymax: -9 };
    const isBlack = s.black === true || (dir.script.shots[s.index] && dir.script.shots[s.index].black === true);
    const v = new THREE.Vector3(), w = new THREE.Vector3();
    const proj = (pt, cam, q, fov, acc) => {
      D.copy(pt).sub(cam).applyQuaternion(Qi.copy(q).invert());
      if (D.z > -1e-3) { acc.out++; acc.n++; acc.ymin = Math.min(acc.ymin, -9); return; }
      const ty = Math.tan(fov * Math.PI / 360), x = D.x / -D.z / (ty * ASPECT), y = D.y / -D.z / ty;
      acc.n++; acc.xmin = Math.min(acc.xmin, x); acc.xmax = Math.max(acc.xmax, x); acc.ymin = Math.min(acc.ymin, y); acc.ymax = Math.max(acc.ymax, y);
      if (Math.abs(x) > SAFE.x || y > SAFE.yTop || y < SAFE.yBottom) acc.out++;
    };
    for (let i = 0; i < n; i++) {
      const t = s.start + i / FPS;
      const e = dir.evaluate(t, {});
      const cam = e.pose.position.clone(), q = e.pose.quaternion.clone();
      fovMin = Math.min(fovMin, e.pose.fov); fovMax = Math.max(fovMax, e.pose.fov);
      if (pPrev) {
        v.copy(cam).sub(pPrev).multiplyScalar(FPS);
        vmax = Math.max(vmax, v.length());
        dq.copy(qPrev).invert().multiply(q);
        const ang = 2 * Math.acos(Math.min(1, Math.abs(dq.w)));
        w.set(dq.x, dq.y, dq.z); if (w.lengthSq() > 1e-16) w.normalize(); w.multiplyScalar(ang * FPS * 180 / Math.PI * Math.sign(dq.w || 1));
        w.applyQuaternion(qPrev);            // world axes
        wmax = Math.max(wmax, w.length());
        if (vPrev) {
          const dv = W.copy(v).sub(vPrev).length();
          if (dv > dvmax) { dvmax = dv; dvAt = i / n; }
          const a = dv * FPS / 9.81; if (a > amax) { amax = a; amAt = i / n; }
          const dw = W.copy(w).sub(wPrev).length();
          if (dw > dwmax) { dwmax = dw; dwAt = i / n; }
        }
        vPrev = (vPrev || new THREE.Vector3()).copy(v); wPrev = (wPrev || new THREE.Vector3()).copy(w);
      }
      pPrev = cam; qPrev = q;
      if (!isBlack && s.rigType !== 'mount') proj(e.pose.target, cam, q, e.pose.fov, tgtSt);
      if (!isBlack) subj.forEach((id, k) => { const ent = find(id); if (ent.isActive && !ent.isActive(e.sim)) return; ent.getPosition(e.sim, P); if (s.rigType === 'mount' && ent === find(s.rig.ids[0]) && !s.rig.spec?.lookAt) return; proj(P, cam, q, e.pose.fov, st[k]); });
    }
    const fmtS = (a, id) => (a.n ? `${(id || '').slice(0, 18).padEnd(18)} ${String(Math.round(100 * a.out / a.n)).padStart(3)}% ${f2(a.xmin).padStart(5)} ${f2(a.xmax).padStart(5)} ${f2(a.ymin).padStart(5)} ${f2(a.ymax).padStart(5)}` : '');
    const subjTxt = subj.map((id, k) => fmtS(st[k], id)).filter(Boolean);
    const flags = [];
    if (dvmax > Math.max(1.5, 0.12 * vmax)) flags.push(`v-step at u=${f2(dvAt)}`);
    if (dwmax > Math.max(4, 0.25 * wmax)) flags.push(`w-step at u=${f2(dwAt)}`);
    console.log(`${s.id.padEnd(18)} ${String(s.rigType).padEnd(7)} ${f1(vmax).padStart(6)} ${f2(amax).padStart(7)} ${f2(dvmax).padStart(7)} ${f1(wmax).padStart(5)} ${f2(dwmax).padStart(8)} ${f1(fovMin)}-${f1(fovMax)}  ${flags.join(' ')}`);
    if (tgtSt.n) console.log(`${''.padEnd(52)}aim  ${fmtS(tgtSt, '(aim point)')}`);
    for (const t of subjTxt) console.log(`${''.padEnd(52)}     ${t}`);
  }
}
if (flag('strict') && bad.length) process.exit(1);
