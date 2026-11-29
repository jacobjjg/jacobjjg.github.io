#!/usr/bin/env node
// Film QA (second half): narration timing against the RECORDED clips and the picture.  Renderer-free.
//   node --import ./tools/node-three.mjs tools/fq2-timing.mjs [--from SHOTID] [--all] [--quiet]
// For each line: start, slot (dur), measured speech (state.json), slack = slot - speech (must be >= 0.1),
// gap to the next line (start(next) - (start + speech), must be >= 0.35), where the speech ends relative to
// the cut of its shot and to the next shot's first line, and whether a cut or a music change lands while it speaks.
import fs from 'node:fs';
import path from 'node:path';
import { createFilmApp, loadDirector, ROOT } from './film-env.mjs';

const args = process.argv.slice(2);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const from = val('from', args.includes('--all') ? null : 'br_first_bomb');
const app = await createFilmApp();
const dir = await loadDirector(app, 'src/systems/director/script.js');
const state = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/narration/state.json'), 'utf8'));
const mmss = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;
const shots = dir.shots;
const i0 = from ? shots.findIndex((s) => s.id === from) : 0;
const t0 = shots[Math.max(0, i0)].start;
const cuts = shots.map((s) => s.start);
const musicChanges = [];
for (let i = 1; i < shots.length; i++) {
  const a = shots[i - 1].music, b = shots[i].music;
  const ka = a ? `${a.cue}@${a.start}` : 'none', kb = b ? `${b.cue}@${b.start}` : 'none';
  if (ka !== kb) musicChanges.push({ t: shots[i].start, cue: b ? b.cue : null, shot: shots[i].id });
}
const WATCH = new Set(['n_006', 'n_056', 'n_060', 'n_094', 'n_118', 'n_028', 'n_069']);
let problems = 0;
const lines = dir.narration;
const out = [];
out.push('line   start    slot  speech slack  gap>  shot                 endVsCut  notes');
for (let k = 0; k < lines.length; k++) {
  const n = lines[k];
  if (n.start < t0 - 1e-6) continue;
  const st = state.lines[n.id];
  const speech = st ? st.speech : null;
  const slot = n.end - n.start;
  const sEnd = n.start + (speech != null ? speech : slot);
  const next = lines[k + 1];
  const shot = dir.shot(n.shot);
  const notes = [];
  const slack = speech != null ? slot - speech : null;
  if (speech == null) notes.push('NO RECORDING');
  if (slack != null && slack < 0.1 - 1e-6) { notes.push(`SLOT SHORT by ${(0.1 - slack).toFixed(2)}`); problems++; }
  const gap = next ? next.start - sEnd : null;
  if (gap != null && gap < 0.35 - 1e-6) { notes.push(`GAP ${gap.toFixed(2)} < 0.35`); problems++; }
  // cuts while speaking (other than its own shot's start)
  const cutsIn = cuts.filter((c) => c > n.start + 0.05 && c < sEnd - 0.05);
  if (cutsIn.length) notes.push(`cut at +${(cutsIn[0] - n.start).toFixed(1)} s` + (WATCH.has(n.id) ? ' (WATCHED LINE)' : ''));
  const mus = musicChanges.filter((m) => m.t > n.start - 0.3 && m.t < sEnd + 0.3);
  if (mus.length) notes.push(`music -> ${mus[0].cue} at +${(mus[0].t - n.start).toFixed(1)} s` + (WATCH.has(n.id) ? ' (WATCHED LINE)' : ''));
  if (WATCH.has(n.id)) notes.push('watch (pace / clipped start)');
  // a line running into the next shot where that shot's own first line starts
  if (next && next.shot !== n.shot && sEnd > shot.end + 0.05) {
    notes.push(`runs ${(sEnd - shot.end).toFixed(1)} s into ${next.shot}`);
  }
  if (shot && n.start > shot.end - 1.0) notes.push('starts at the cut');
  out.push(`${n.id}  ${mmss(n.start).padStart(7)}  ${slot.toFixed(1).padStart(5)}  ${speech != null ? speech.toFixed(2).padStart(5) : '  -  '}  ${slack != null ? slack.toFixed(2).padStart(5) : '  -  '}  ${gap != null ? gap.toFixed(2).padStart(5) : '  -  '}  ${n.shot.padEnd(20)} ${(sEnd - shot.end).toFixed(1).padStart(6)}    ${notes.join('; ')}`);
}
// silences longer than 6 s inside the half (where the picture must carry the film)
const sil = [];
for (let k = 0; k < lines.length - 1; k++) {
  const a = lines[k], b = lines[k + 1];
  if (b.start < t0) continue;
  const st = state.lines[a.id], e = a.start + (st ? st.speech : a.end - a.start);
  if (b.start - e > 6) sil.push(`${mmss(e)} - ${mmss(b.start)}  ${(b.start - e).toFixed(1)} s  (after ${a.id} [${a.shot}], before ${b.id} [${b.shot}])`);
}
if (!args.includes('--quiet')) console.log(out.join('\n'));
console.log('\nsilences over 6 s:\n  ' + sil.join('\n  '));
console.log('\nmusic changes:\n  ' + musicChanges.filter((m) => m.t >= t0).map((m) => `${mmss(m.t)} ${m.cue} (${m.shot})`).join('\n  '));
console.log(`\n${problems} timing problem(s)`);
process.exitCode = problems ? 1 : 0;

// ---- --events: plan impacts on each shot's labelled / framed entities, at their documentary second ----------
if (args.includes('--events')) {
  const { fmtClock } = await import('../src/core/timeutil.js');
  const plan = app.plan;
  console.log('\nshot                 doc+s   sim        impact');
  for (const s of shots.slice(Math.max(0, i0))) {
    if (!s.sim || (s.map && !s.hasRig)) continue;
    const ids = new Set([...(s.labels || []), ...((s.rig && s.rig.ids) || [])].map((x) => dir.resolveId ? dir.resolveId(x) : x));
    const a = s.sim.at(0), b = s.sim.at(1);
    const lo = Math.min(a, b), hi = Math.max(a, b);
    const list = (plan.impactsBetween(lo, hi) || []).filter((im) => ids.has(im.targetId) || (im.size >= 20));
    // doc second of an impact: invert the shot's sim mapping by bisection (monotone shots)
    for (const im of list.slice(0, 12)) {
      let u0 = 0, u1 = 1;
      for (let k = 0; k < 40; k++) { const um = (u0 + u1) / 2; if ((s.sim.at(um) - im.t) * Math.sign(b - a || 1) < 0) u0 = um; else u1 = um; }
      const secIn = u0 * s.dur;
      const line = lines.find((n) => n.shot === s.id && n.start - s.start <= secIn + 0.05 && n.end - s.start >= secIn - 0.05);
      console.log(`${s.id.padEnd(20)} ${secIn.toFixed(1).padStart(5)}   ${fmtClock(im.t, true)}  ${im.kind} ${im.targetId} ${im.id}${line ? '   <- ' + line.id : ''}`);
    }
  }
}
