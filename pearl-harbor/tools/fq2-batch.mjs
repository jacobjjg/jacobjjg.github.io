#!/usr/bin/env node
// Film QA: write a tools/shot.mjs batch file for frames of named shots, at fractions of the shot or seconds into it,
// from the CURRENT script (documentary times shift whenever an earlier shot changes length).
//   node --import ./tools/node-three.mjs tools/fq2-batch.mjs OUT.json DIR shotId@0.1,0.5,0.9 shotId@s3.5 ... [--frames 2] [--clean]
//   shotId@...  fractions (0..1) or seconds into the shot prefixed with s;  'shotId' alone = 0.5
//   --clean     hide the dev banner and the paused transport bar, and render as if playing (what a viewer sees)
//   --from ID --to ID [--at 0.5]   every shot between two ids (inclusive) instead of a list
import fs from 'node:fs';
import path from 'node:path';
import { createFilmApp, loadDirector } from './film-env.mjs';

const args = process.argv.slice(2);
const flags = new Set(args.filter((a) => a.startsWith('--')));
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const pos = [];
for (let i = 0; i < args.length; i++) { if (args[i].startsWith('--')) { if (['--frames', '--from', '--to', '--at'].includes(args[i])) i++; continue; } pos.push(args[i]); }
const [outFile, dirOut, ...specs] = pos;
export const CLEAN_EVAL = "document.documentElement.classList.remove('ph-dev'); if (!document.getElementById('fq2css')) { const st = document.createElement('style'); st.id = 'fq2css'; st.textContent = '.ph-transport{display:none!important}'; document.head.appendChild(st); } app.time.playing = true;";
const app = await createFilmApp();
const dir = await loadDirector(app, 'src/systems/director/script.js');
const list = [];
const frames = +(val('frames', 2));
let items = specs;
if (val('from')) {
  const a = dir.shots.findIndex((s) => s.id === val('from')), b = val('to') ? dir.shots.findIndex((s) => s.id === val('to')) : dir.shots.length - 1;
  items = dir.shots.slice(a, b + 1).map((s) => `${s.id}@${val('at', '0.5')}`);
}
for (const spec of items) {
  const [id, at = '0.5'] = spec.split('@');
  const s = dir.shot(id);
  if (!s) { console.error('unknown shot', id); process.exit(2); }
  at.split(',').forEach((a, k) => {
    const sec = a.startsWith('s') ? +a.slice(1) : +a * s.dur;
    const doc = s.start + Math.min(s.dur - 0.05, Math.max(0.02, sec));
    const tag = a.startsWith('s') ? a : `u${Math.round(+a * 100).toString().padStart(2, '0')}`;
    const e = { out: path.join(path.resolve(dirOut), `${String(s.index + 1).padStart(3, '0')}_${id}_${tag}.png`), doc: +doc.toFixed(2), frames: k === 0 ? frames : 1 };
    if (flags.has('--clean')) e.eval = CLEAN_EVAL;
    list.push(e);
  });
}
fs.mkdirSync(path.dirname(path.resolve(outFile)), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify(list, null, 1));
console.log(`wrote ${list.length} frame(s) to ${outFile}`);
