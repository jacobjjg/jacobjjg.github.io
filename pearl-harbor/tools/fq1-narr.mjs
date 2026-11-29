#!/usr/bin/env node
// Film quality pass (fq1): set the timing of narration lines in script_part1.js WITHOUT touching their text.
//
//   node --import ./tools/node-three.mjs tools/fq1-narr.mjs --set '{"n_024": {"dur": 11.4}, "n_072": {"at": 0.5}}' [--fit] [--dry]
//     --set JSON   per line id: dur (s) and / or at (s into its shot); null removes the field
//     --fit        every line of part 1 whose slot is shorter than its MEASURED speech + 0.1 s (assets/audio/narration/state.json)
//                  gets dur = speech + 0.1 rounded up to 0.1 s
// The line is found in the source by its exact text literal; a string or [at, text] entry is rewritten as an object
// { at, text, dur } with the very same literal, so the recording stays linked (check with narrate-check: 0 stale).
import fs from 'node:fs';
import path from 'node:path';
import { createFilmApp, loadDirector, ROOT } from './film-env.mjs';

const args = process.argv.slice(2);
const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const FILE = path.join(ROOT, 'src/systems/director/script_part1.js');
const set = JSON.parse(val('set', '{}'));

const app = await createFilmApp();
const dir = await loadDirector(app);
const part1 = (await import(path.join(ROOT, 'src/systems/director/script_part1.js') + `?v=${Date.now()}`)).default;
const ids1 = new Set(part1.map((s) => s.id));
if (args.includes('--fit')) {
  const state = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets/audio/narration/state.json'), 'utf8')).lines;
  for (const n of dir.narration) {
    if (!ids1.has(n.shot)) continue;
    const sp = state[n.id] && state[n.id].speech;
    if (!Number.isFinite(sp)) continue;
    const need = Math.ceil((sp + 0.1) * 10 - 1e-6) / 10;
    if (n.end - n.start < need - 1e-6) set[n.id] = { ...(set[n.id] || {}), dur: Math.max(need, (set[n.id] && set[n.id].dur) || 0) };
  }
}
let src = fs.readFileSync(FILE, 'utf8');
const lit = (t) => `'${t.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`;
const num = (x) => String(Math.round(x * 100) / 100);
for (const [id, ch] of Object.entries(set)) {
  const n = dir.narration.find((x) => x.id === id);
  if (!n || !ids1.has(n.shot)) { console.log(`${id}: not a line of part 1`); continue; }
  const L = lit(n.text);
  const k = src.indexOf(L);
  if (k < 0 || src.indexOf(L, k + 1) >= 0) { console.log(`${id}: text literal not found exactly once`); continue; }
  // the entry around the literal: object { ... text: L ... }, pair [at, L], or a bare literal
  const before = src.slice(0, k), after = src.slice(k + L.length);
  let start, end, at = null, dur = null, kind;
  const mObj = before.match(/\{\s*(?:at:\s*([\d.]+),\s*)?text:\s*$/);
  const mPair = before.match(/\[\s*([\d.]+),\s*$/);
  if (mObj) {
    kind = 'obj'; start = k - mObj[0].length; at = mObj[1] != null ? +mObj[1] : null;
    const m2 = after.match(/^(?:,\s*dur:\s*([\d.]+))?\s*\}/);
    if (!m2) { console.log(`${id}: unexpected object form`); continue; }
    dur = m2[1] != null ? +m2[1] : null; end = k + L.length + m2[0].length;
  } else if (mPair) {
    kind = 'pair'; start = k - mPair[0].length; at = +mPair[1];
    const m2 = after.match(/^\s*\]/); if (!m2) { console.log(`${id}: unexpected pair form`); continue; }
    end = k + L.length + m2[0].length;
  } else { kind = 'bare'; start = k; end = k + L.length; }
  if ('at' in ch) at = ch.at; if ('dur' in ch) dur = ch.dur;
  const parts = []; if (at != null) parts.push(`at: ${num(at)}`); parts.push(`text: ${L}`); if (dur != null) parts.push(`dur: ${num(dur)}`);
  const rep = parts.length === 1 ? L : `{ ${parts.join(', ')} }`;
  console.log(`${id} [${n.shot}] ${kind} -> ${rep.length > 90 ? rep.slice(0, 40) + ' ... ' + rep.slice(-30) : rep}`);
  src = src.slice(0, start) + rep + src.slice(end);
}
if (!args.includes('--dry')) { fs.writeFileSync(FILE, src); console.log('written', FILE); }
