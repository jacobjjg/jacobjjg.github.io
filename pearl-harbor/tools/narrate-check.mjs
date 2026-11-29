#!/usr/bin/env node
// Recorded narration against the current script: what is missing, what is stale, what overruns its slot and by how much.
// Reads lines.json (run narrate-lines.mjs first), state.json, manifest.json and the audio files.
//
//   node tools/narrate-check.mjs [--problems] [--probe] [--tolerance 0.05] [--strict]
//     --problems   only the rows that are not ok          --probe    measure every file again with ffprobe
//     --strict     exit 1 also when lines are missing or overrun (default: only on errors that would play wrong audio)
//
// status   ok        recorded, in the manifest, fits its slot
//          OVER      the speech ends after the slot: the player stops the clip at the line's `end` (fast fade), so the
//                    last syllables are lost.  Fix the timing in the script (give the line `over` more seconds) or record again.
//          MISSING   not recorded: the film falls back to the browser's speech synthesis for this line
//          PENDING   a generation was started and not ingested: poll it, do not generate again
//          RELINK    its recording exists under another line id (the script was renumbered): narrate-plan.mjs --sync
//          RESPOKEN  recorded before a pronunciation override changed (plays; record again only if it sounds wrong)
//          STALE     the manifest plays a recording of older text for this id: narrate-plan.mjs --sync
//          NOFILE    the manifest names a file that is not on disk
// notes    pace?     the clip's words per second are far from the voice's usual: listen to it (cut short, or words added)
//          pause     a silence of more than 1.2 s inside the clip        loudness   more than 1 LU off the target
import fs from 'node:fs';
import path from 'node:path';
import { DIR, flag, val, round, mmss, loadVoice, loadLines, loadState, loadManifest, findTake, probeSeconds } from './narrate-lib.mjs';

const voice = loadVoice(), L = loadLines(), state = loadState(), manifest = loadManifest();
const tol = +(val('tolerance', 0.05));
const fileOf = (e) => (e == null ? null : typeof e === 'string' ? e : e.file);
const rows = [], errors = [], warns = [], suspects = [];

for (const line of L.lines) {
  const inManifest = fileOf(manifest.files[line.id]), found = findTake(state, line, voice), cur = state.lines[line.id];
  const r = { id: line.id, start: line.start, slot: line.slot, room: line.room, seconds: null, speech: null, over: 0, lufs: null, wps: null, status: 'ok', note: '' };
  if (inManifest && !fs.existsSync(path.join(DIR, inManifest))) { r.status = 'NOFILE'; r.note = inManifest; errors.push(`${line.id}: the manifest names ${inManifest}, which is not on disk`); }
  else if (inManifest && (!found || found.take.file !== inManifest)) { r.status = 'STALE'; r.note = 'manifest plays older text'; errors.push(`${line.id}: the manifest plays a recording of different text (${inManifest})`); }
  else if (found && (!inManifest || !cur || cur.take !== found.key)) { r.status = 'RELINK'; r.note = found.take.file; }
  else if (!found) { r.status = state.pending[line.take] ? 'PENDING' : 'MISSING'; if (state.pending[line.take]) r.note = `flow ${state.pending[line.take].flowId}`; }
  if (found && r.status !== 'NOFILE') {
    const t = found.take;
    r.seconds = t.seconds; r.speech = t.speech != null ? t.speech : t.seconds; r.lufs = t.lufs; r.wps = t.wordsPerSecond;
    if (flag('probe')) {
      const s = round(probeSeconds(path.join(DIR, t.file)), 3);
      if (Math.abs(s - t.seconds) > 0.03) { errors.push(`${line.id}: ${t.file} is ${s} s on disk, the ledger says ${t.seconds} s`); r.note += ' file changed'; }
    }
    r.over = round(Math.max(0, r.speech - line.slot), 2);
    if (r.status === 'ok' && !found.exact) r.status = 'RESPOKEN';
    if ((r.status === 'ok' || r.status === 'RESPOKEN') && r.over > tol) { r.status = 'OVER'; r.note = `+${r.over.toFixed(2)} s${line.room != null && r.speech <= line.room - 0.25 ? ' (fits before the next line)' : ''}`; }
    if (t.maxPause > 1.2) r.note += ` pause ${t.maxPause} s`;
    if (t.wordsPerSecond < 1.8 || t.wordsPerSecond > 3.5) { r.note += ' pace?'; suspects.push(line.id); }    // far from the voice's pace: cut short, or words added
    if (Number.isFinite(t.lufs) && Math.abs(t.lufs - voice.audio.lufs) > 1) r.note += ` loudness ${t.lufs}`;
  }
  rows.push(r);
}
const lineIds = new Set(L.lines.map((l) => l.id));
for (const id of Object.keys(manifest.files)) if (!lineIds.has(id)) errors.push(`manifest lists ${id}, which is not a line of the script (narrate-plan.mjs --sync)`);
const usedFiles = new Set(Object.values(manifest.files).map(fileOf));
const unused = fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => /\.(mp3|ogg|m4a|wav)$/i.test(f) && !usedFiles.has(f)) : [];

// ---- table ----------------------------------------------------------------------------------------------------------
const f = (x, n = 2, w = 6) => (x == null ? '-' : x.toFixed(n)).padStart(w);
console.log('line     start    slot   clip speech   over   room  w/s   LUFS  status');
for (const r of rows) {
  if (flag('problems') && r.status === 'ok') continue;
  console.log(`${r.id.padEnd(7)} ${mmss(r.start).padStart(7)} ${f(r.slot)} ${f(r.seconds)} ${f(r.speech)} ${r.over > 0 ? f(r.over) : '     .'} ${f(r.room)} ${f(r.wps, 2, 5)} ${f(r.lufs, 1, 6)}  ${r.status}${r.note ? '  ' + r.note.trim() : ''}`);
}

// ---- summary ----------------------------------------------------------------------------------------------------------
const n = (s) => rows.filter((r) => r.status === s).length;
const rec = rows.filter((r) => r.seconds != null), over = rows.filter((r) => r.status === 'OVER');
console.log(`\n${rows.length} lines: ${n('ok')} ok, ${over.length} over their slot, ${n('MISSING')} missing, ${n('PENDING')} pending, ${n('RELINK')} to relink, ${n('RESPOKEN')} respoken, ${n('STALE')} stale, ${n('NOFILE')} without file`);
if (rec.length) {
  const wps = rec.map((r) => r.wps).filter(Number.isFinite).sort((a, b) => a - b), lu = rec.map((r) => r.lufs).filter(Number.isFinite);
  const speech = rec.reduce((a, r) => a + r.speech, 0), slots = rec.reduce((a, r) => a + r.slot, 0);
  console.log(`recorded: ${rec.length} lines, ${speech.toFixed(0)} s of speech in ${slots.toFixed(0)} s of slots; pace median ${wps[wps.length >> 1]} words/s (${wps[0]} - ${wps[wps.length - 1]}); loudness ${Math.min(...lu)} .. ${Math.max(...lu)} LUFS`);
}
if (over.length) {
  const worst = over.slice().sort((a, b) => b.over - a.over).slice(0, 8);
  console.log(`overruns: ${over.reduce((a, r) => a + r.over, 0).toFixed(1)} s in all; worst ${worst.map((r) => `${r.id} +${r.over.toFixed(2)}`).join(', ')}`);
  console.log('          the script engineer can clear them by giving these lines `dur` >= speech + 0.1 s, or by lowering the words-per-second figure the slots are sized with');
}
if (suspects.length) warns.push(`listen to these first - their pace is far from the voice's usual (a clip cut short, or with words added): ${suspects.join(' ')}`);
if (unused.length) warns.push(`${unused.length} audio file(s) in the folder that the manifest does not use: ${unused.slice(0, 6).join(', ')}${unused.length > 6 ? ', ...' : ''}`);
for (const w of warns) console.log(`warn  ${w}`);
for (const e of errors) console.log(`ERROR ${e}`);
process.exit(errors.length || (flag('strict') && (over.length || n('MISSING') || n('PENDING') || n('RELINK'))) ? 1 : 0);
