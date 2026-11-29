#!/usr/bin/env node
// Film quality pass, first half (fq1): writes tools/shot.mjs batch files for contact sheets of the film's shots,
// with the HUD on and the director's dev banner hidden (a viewer never sees it).
//
//   node --import ./tools/node-three.mjs tools/fq1-shots.mjs --out DIR [--at 0.1,0.5,0.9] [--only id,id|chapter] [--per 20]
//        [--from co_island --to tr_wheeler_dive]   (default: the first half, co_island ... tr_wheeler_dive)
// Then: node tools/shot.mjs --shots DIR/batch_01.json --q medium --w 960 --h 540 --nosys controls --timeout 1200
import fs from 'node:fs';
import path from 'node:path';
import { createFilmApp, loadDirector } from './film-env.mjs';

const args = process.argv.slice(2);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const out = path.resolve(val('out', 'fq1-shots'));
const at = val('at', '0.1,0.5,0.9').split(',').map(Number);
const per = +val('per', 20);
const only = val('only') ? val('only').split(',') : null;
const from = val('from', 'co_island'), to = val('to', 'tr_wheeler_dive');

const app = await createFilmApp();
const dir = await loadDirector(app);
const i0 = dir.shots.findIndex((s) => s.id === from), i1 = dir.shots.findIndex((s) => s.id === to);
const EVAL = "document.documentElement.classList.remove('ph-dev');";
const list = [];
for (const s of dir.shots.slice(i0, i1 + 1)) {
  if (only && !only.includes(s.id) && !only.includes(s.chapter)) continue;
  at.forEach((u, k) => {
    const uu = Math.min(0.985, Math.max(0.01, u));
    list.push({ out: path.join(out, `${String(s.index + 1).padStart(3, '0')}_${s.id}${at.length > 1 ? '_' + 'abcdefgh'[k] : ''}.png`), doc: +(s.start + uu * s.dur).toFixed(2), frames: 2, eval: EVAL });
  });
}
fs.mkdirSync(out, { recursive: true });
let nb = 0;
for (let i = 0; i < list.length; i += per) { nb += 1; fs.writeFileSync(path.join(out, `batch_${String(nb).padStart(2, '0')}.json`), JSON.stringify(list.slice(i, i + per), null, 1)); }
console.log(`wrote ${nb} batch file(s), ${list.length} frames, into ${out}`);
