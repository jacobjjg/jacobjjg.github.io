#!/usr/bin/env node
// Editor's check of the film script, renderer-free: loads src/systems/director/script.js through the real
// director against the real registry (ships, places, battle plan, radar, vignettes built in node) and reports
//   * the director's own validate() problems (unknown entities, bad rigs, overlapping narration, ...)
//   * the shot table (describe()), chapter lengths, narration statistics against the brief
//   * framing sanity for every shot at three instants: subject in front of the lens and inside the frame,
//     camera above ground / sea, not inside a ship's hull box, subject active, reasonable distance
//   * continuity inside shots (no jumps), determinism of evaluate()
//
//   node --import ./tools/node-three.mjs tools/script-check.mjs [--table] [--narration] [--frames] [--shots FILE --per N]
//     --table       print the full shot table            --narration   print every line with its timing
//     --frames      print the camera / subject table     --strict      exit 1 on warnings as well
//     --shots DIR   write shot.mjs batch files (frames_NN.json, <= --per shots each, default 14) rendering one frame
//                   per shot at --at (fraction of the shot, default 0.55; or 'narr' = middle of its first narration line) into DIR
//     --only a,b    restrict --shots to these shot ids / chapter ids
//     --nomotion    skip the 24 fps camera motion / safe-area pass (tools/fq2-motion.mjs)   --motion-table  print it
//     --noclouds    skip the 24 fps camera / cloud scan (tools/f5-cloudscan.mjs: camera inside cloud, cloud between lens and subject)
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createFilmApp, loadDirector, ROOT } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';
import { spokenWords, WORDS_PER_SECOND } from '../src/systems/director/script_lib.js';

const args = process.argv.slice(2);
const flag = (k) => args.includes(`--${k}`);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const mmss = (s) => `${Math.floor(s / 60)}:${(s - Math.floor(s / 60) * 60).toFixed(1).padStart(4, '0')}`;

const app = await createFilmApp();
const dir = await loadDirector(app, val('script', 'src/systems/director/script.js'));
const fails = [], warns = [];
if (app.filmNotes.length) warns.push(`world built with gaps: ${app.filmNotes.join('; ')}`);

// ---- 1. the director's own validation ---------------------------------------------------------------
const problems = dir.validate();
for (const p of problems) {
  const line = `${p.shot ? `[${p.shot}] ` : ''}${p.msg}`;
  if (p.level === 'error') fails.push(line); else if (p.level === 'warn') warns.push(line);
}

// ---- 2. table, chapters -----------------------------------------------------------------------------
const table = dir.describe({ print: false });
if (flag('table')) console.log(table);
console.log(`\n${dir.scriptName}: ${dir.shots.length} shots, ${dir.chapters.length} chapters, ${mmss(dir.duration)} (${dir.duration.toFixed(0)} s)`);
console.log('\nchapter            start    len  shots  words  talk%');
for (const c of dir.chapters) {
  const shots = dir.shots.filter((s) => s.chapter === c.id), len = c.end - c.start;
  const lines = dir.narration.filter((n) => n.start >= c.start && n.start < c.end);
  const words = lines.reduce((a, n) => a + spokenWords(n.text), 0), talk = lines.reduce((a, n) => a + (n.end - n.start), 0);
  console.log(`${c.id.padEnd(16)} ${mmss(c.start).padStart(7)} ${len.toFixed(0).padStart(6)} ${String(shots.length).padStart(6)} ${String(words).padStart(6)} ${(100 * talk / len).toFixed(0).padStart(5)}%`);
}
if (dir.duration < 20 * 60 || dir.duration > 24 * 60) warns.push(`film length ${mmss(dir.duration)} is outside 20 - 24 minutes`);

// ---- 3. narration -------------------------------------------------------------------------------------
let words = 0, written = 0, prev = null;
for (const n of dir.narration) {
  const w = spokenWords(n.text), plain = n.text.split(/\s+/).filter(Boolean).length, d = n.end - n.start;
  words += w; written += plain;
  if (plain > 31) warns.push(`[${n.shot}] narration ${n.id} is ${plain} words (limit about 30)`);
  if (d < w / WORDS_PER_SECOND - 0.05) fails.push(`[${n.shot}] narration ${n.id}: ${d.toFixed(1)} s for ${w} spoken words is faster than ${WORDS_PER_SECOND} words/s`);
  if (prev && n.start < prev.end - 1e-6) fails.push(`[${n.shot}] narration ${n.id} overlaps ${prev.id} by ${(prev.end - n.start).toFixed(2)} s`);
  const shot = dir.shot(n.shot);
  if (shot && n.end > shot.end + 2.5) warns.push(`[${n.shot}] narration ${n.id} runs ${(n.end - shot.end).toFixed(1)} s past the cut`);
  if (shot && n.start > shot.end - 1.0) warns.push(`[${n.shot}] narration ${n.id} starts ${(shot.end - n.start).toFixed(1)} s before the cut (pushed by the previous line?)`);
  prev = n;
}
const talk = dir.narration.reduce((a, n) => a + (n.end - n.start), 0);
console.log(`\nnarration: ${dir.narration.length} lines, ${written} written words (${words} as spoken), ${talk.toFixed(0)} s = ${(100 * talk / dir.duration).toFixed(0)} % of the film`);
if (written < 2700 || written > 3300) warns.push(`narration is ${written} words (brief: about 2,700 - 3,300)`);
if (flag('narration')) for (const n of dir.narration) console.log(`${mmss(n.start).padStart(7)} ${(n.end - n.start).toFixed(1).padStart(5)}  ${n.id}  [${n.shot}]  ${n.text}`);

// ---- 4. framing ---------------------------------------------------------------------------------------
const reg = app.registry, plan = app.plan;
const find = (id) => reg.get(id) || (plan && (plan.flightById.get(id) || (plan.ordnanceById && plan.ordnanceById.get(id)))) || null;
const rows = [];
const P = new THREE.Vector3(), V = new THREE.Vector3(), L = new THREE.Vector3(), Q = new THREE.Quaternion();
const ev = {};
for (const s of dir.shots) {
  if (s.map && !s.hasRig) { rows.push(`${s.id.padEnd(22)} map: ${s.map.view}`); continue; }
  const isBlack = !!(s.black === true || (dir.script.shots[s.index] && dir.script.shots[s.index].black === true));
  let prevPos = null, prevT = 0;
  const N = Math.max(8, Math.round(s.dur * 6));
  let maxStep = 0, minAgl = Infinity, note = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N, t = s.start + Math.min(s.dur - 1e-3, u * s.dur);
    const e = dir.evaluate(t, ev), cam = e.pose.position, tgt = e.pose.target;
    if (![cam.x, cam.y, cam.z, e.pose.fov].every(Number.isFinite)) { fails.push(`[${s.id}] non-finite camera at u = ${u.toFixed(2)}`); break; }
    const ground = Math.max(0, app.height.at(cam.x, cam.z) || 0), agl = cam.y - ground;
    minAgl = Math.min(minAgl, agl);
    if (prevPos) maxStep = Math.max(maxStep, prevPos.distanceTo(cam) / Math.max(1e-3, t - prevT));
    prevPos = (prevPos || new THREE.Vector3()).copy(cam); prevT = t;
    if (i === 0 || i === Math.round(N / 2) || i === N) {
      // subject(s) of the rig: in front, in frame, active, not inside a hull
      const fwd = V.set(0, 0, -1).applyQuaternion(e.pose.quaternion);
      const toT = L.copy(tgt).sub(cam), dist = toT.length();
      const off = dist > 1e-3 ? Math.acos(Math.max(-1, Math.min(1, toT.normalize().dot(fwd)))) * 180 / Math.PI : 0;
      if (!isBlack && s.rigType !== 'mount' && off > e.pose.fov * 0.9) note.push(`target ${off.toFixed(0)} deg off axis at u=${u.toFixed(1)}`);
      for (const raw of s.rig.ids) {
        const id = dir.resolveId(raw), ent = find(id);
        if (!ent) continue;
        if (ent.isActive && !ent.isActive(e.sim)) note.push(`${id} inactive at ${fmtClock(e.sim, true)}`);
        if (ent.kind === 'ship' && ent.length && s.rigType !== 'mount' && ent.worldToLocal) {
          ent.worldToLocal(e.sim, cam, P);
          if (Math.abs(P.x) < ent.beam / 2 + 1 && Math.abs(P.z) < ent.length / 2 + 1 && P.y < 12 && P.y > -20) note.push(`camera inside the hull box of ${id} at u=${u.toFixed(1)}`);
        }
      }
      if (i === Math.round(N / 2)) rows.push(`${s.id.padEnd(22)} ${fmtClock(e.sim, true)}  cam [${cam.x.toFixed(0)}, ${cam.y.toFixed(0)}, ${cam.z.toFixed(0)}]  agl ${agl.toFixed(0).padStart(5)}  d ${dist.toFixed(0).padStart(6)}  fov ${e.pose.fov.toFixed(0)}  ${s.rigType}`);
    }
  }
  if (!isBlack && minAgl < 0.8 && s.rigType !== 'mount') note.push(`camera ${minAgl.toFixed(1)} m above ground / sea`);
  // a camera should not move faster than its subject can plausibly be followed: flag teleports only
  const lim = s.rigType === 'chase' || s.rigType === 'mount' || s.rigType === 'flyby' ? 400 : 250;
  if (maxStep > Math.max(lim, 0.05 * minAgl) * Math.max(1, Math.abs(s.sim.mean))) note.push(`camera moves ${maxStep.toFixed(0)} m/s`);   // high overheads may zoom fast
  for (const n of [...new Set(note)]) warns.push(`[${s.id}] ${n}`);
}
if (flag('frames')) console.log('\n' + rows.join('\n'));

// ---- 5. determinism of evaluate() ------------------------------------------------------------------------
{
  const times = []; for (let i = 0; i < 40; i++) times.push((i * 37.31) % dir.duration);
  const snap = (t) => { const e = dir.evaluate(t, {}); return [e.sim, ...e.pose.position.toArray(), ...e.pose.quaternion.toArray(), e.pose.fov].map((x) => x.toFixed(6)).join(','); };
  const a = times.map(snap), b = times.slice().reverse().map(snap).reverse();
  if (a.some((x, i) => x !== b[i])) fails.push('evaluate() is not order-independent (stateless rule)');
}

// ---- 5b. camera motion and framing at 24 fps (tools/fq2-motion.mjs): kinks, pan / platform speeds, starts and
// stops, subject inside the 2.39:1 action-safe area on every frame.  Warnings; --nomotion skips it, --motion-table prints it.
if (!flag('nomotion')) {
  const { motionCheck } = await import('./fq2-motion.mjs');
  const m = motionCheck(dir, app, { fps: 24 });
  for (const w of m.warns) warns.push(`motion: ${w}`);
  if (flag('motion-table')) for (const r of m.rows) console.log(`${r.id.padEnd(22)} ${r.type.padEnd(7)} vmax ${r.maxSpeed.toFixed(0).padStart(5)} m/s  aMax ${(r.worstA / 9.81).toFixed(1).padStart(5)} g  pan ${r.maxOm.toFixed(0).padStart(4)} deg/s  out ${r.outPct.toFixed(0).padStart(3)} %`);
}

// ---- 5c. camera and cloud at 24 fps (tools/f5-cloudscan.mjs, fifth round): a camera inside cloud (clouds.insideAt) or more
// than 100 m of cloud between the camera and the shot's subject is an error; cloud within 150 m of the camera a warning.
// The overhead plates look down through the layer by design and are not checked for sight.  --noclouds skips it.
if (!flag('noclouds')) {
  try {
    const { cloudScan } = await import('./f5-cloudscan.mjs');
    const { makeNodeClouds } = await import('./f5-cloudlib.mjs');
    const c = cloudScan(dir, app, await makeNodeClouds(app), { fps: 24 });
    for (const f of c.findings) (f.kind === 'INSIDE' || f.kind === 'SIGHT' || f.kind === 'LINE' ? fails : warns).push(`clouds: ${f.msg}`);
  } catch (e) { warns.push(`clouds: scan failed: ${e.message}`); }
}

// ---- 6. shot.mjs batch files ---------------------------------------------------------------------------
if (val('shots')) {
  const out = path.resolve(val('shots')), per = +(val('per', 14)), at = val('at', '0.55');
  const only = val('only') ? val('only').split(',') : null;
  fs.mkdirSync(out, { recursive: true });
  const list = [];
  for (const s of dir.shots) {
    if (only && !only.includes(s.id) && !only.includes(s.chapter)) continue;
    const ats = at.split(',');
    ats.forEach((a, k) => {
      let u = +a;
      if (a === 'narr') { const n = dir.narration.find((x) => x.shot === s.id); u = n ? ((n.start + n.end) / 2 - s.start) / s.dur : 0.55; }
      u = Math.min(0.97, Math.max(0.02, u));
      list.push({ out: path.join(out, `${String(s.index + 1).padStart(3, '0')}_${s.id}${ats.length > 1 ? '_' + 'abcdef'[k] : ''}.png`), doc: +(s.start + u * s.dur).toFixed(2), frames: 2 });
    });
  }
  let nb = 0;
  for (let i = 0; i < list.length; i += per) { nb += 1; fs.writeFileSync(path.join(out, `frames_${String(nb).padStart(2, '0')}.json`), JSON.stringify(list.slice(i, i + per), null, 1)); }
  console.log(`\nwrote ${nb} batch file(s) for ${list.length} frames into ${out}`);
}

// ---- report ---------------------------------------------------------------------------------------------
console.log(`\n${fails.length} error(s), ${warns.length} warning(s)`);
for (const f of fails) console.log('  ERROR ' + f);
for (const w of warns) console.log('  warn  ' + w);
process.exit(fails.length || (flag('strict') && warns.length) ? 1 : 0);
