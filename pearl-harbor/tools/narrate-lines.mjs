#!/usr/bin/env node
// The narration lines of the film as the director lays them out, for the recording pipeline.
// Loads src/systems/director/script.js through the real director (tools/film-env.mjs) and writes
// assets/audio/narration/lines.json:
//   { script, voice, totals, lines: [{ id, text, start, end, slot, room, words, written, chars, shot, chapter,
//                                      spoken, spokenChars, textHash, take }] }
//   start / end   documentary seconds;  slot = end - start (the player stops a clip at `end`);
//   room          seconds until the next line starts (what the script could give the line without moving anything else)
//   words         as the script counts them (figures and clock times as spoken);  written = plain word count
//   spoken        the text sent for synthesis (pronounce.json applied);  take = its recording's key (see narrate-lib.mjs)
// Works on whatever the script contains now; run it again whenever the script changes.
//
//   node --import ./tools/node-three.mjs tools/narrate-lines.mjs [--script FILE] [--print] [--names] [--digits] [--forecast] [--dry]
//     --print    every line with timing and spoken text        --names   capitalised words and whether an override covers them
//     --digits   the lines that contain figures, as spoken     --dry     do not write lines.json
//     --plain    do not build the world: lay the lines out from the script module alone (also the fallback when the director fails)
//     --forecast which lines the voice will probably not fit into their slots, from the pace in voice.json "pace"
//                (measured on recorded material) - a rough guide for the script's timing before anything is generated
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { ROOT, P, flag, val, round, mmss, writeJSON, loadVoice, loadPronounce, pronounceMode, speak, textHash, takeKey, spokenWords, writtenWords, normText, forecastSpeech } from './narrate-lib.mjs';

const scriptPath = val('script', 'src/systems/director/script.js');
const voice = loadVoice(), pron = loadPronounce(), mode = pronounceMode(voice);

// ---- the lines: from the director, or (if the world cannot be built) straight from the script module ----------
let raw = null, source = 'director', meta = {};
try {
  if (flag('plain')) throw new Error('--plain');
  const { createFilmApp, loadDirector } = await import('./film-env.mjs');
  const app = await createFilmApp();
  const dir = await loadDirector(app, scriptPath);
  raw = dir.narration.map((n) => ({ id: n.id, text: n.text, start: n.start, end: n.end, shot: n.shot, chapter: (dir.shot(n.shot) || {}).chapter || null }));
  meta = { name: dir.scriptName, duration: round(dir.duration, 2), shots: dir.shots.length, chapters: dir.chapters.length };
} catch (e) {
  console.warn(`narrate-lines: the director could not be loaded (${e.message.split('\n')[0]}); laying the lines out from the script module`);
  source = 'script';
  const mod = (await import(pathToFileURL(path.resolve(ROOT, scriptPath)).href)).default;
  raw = []; let t = 0;
  for (const s of mod.shots) {
    if (!Number.isFinite(s.dur)) throw new Error(`shot ${s.id}: dur is not a number - the director is needed to time this script`);
    for (const n of s.narration || []) {
      const dur = Number.isFinite(n.dur) ? n.dur : Math.max(1.2, writtenWords(n.text) / 2.5 + 0.6);
      raw.push({ id: n.id, text: n.text, start: t + (n.at || 0), end: t + (n.at || 0) + dur, shot: s.id, chapter: s.chapter || null });
    }
    t += s.dur;
  }
  meta = { name: path.basename(scriptPath), duration: round(t, 2), shots: mod.shots.length, chapters: (mod.chapters || []).length };
}
raw.sort((a, b) => a.start - b.start);

// ---- per line -----------------------------------------------------------------------------------------------------
const lines = [], problems = [], seen = new Map();
for (let i = 0; i < raw.length; i++) {
  const n = raw[i], next = raw[i + 1];
  const { spoken, used } = speak(n.text, pron, mode);
  const L = {
    id: n.id, text: n.text, start: round(n.start, 2), end: round(n.end, 2), slot: round(n.end - n.start, 2),
    room: next ? round(next.start - n.start, 2) : null,
    words: await spokenWords(n.text), written: writtenWords(n.text), chars: normText(n.text).length,
    shot: n.shot, chapter: n.chapter, spoken, spokenChars: spoken.length, textHash: textHash(n.text), take: takeKey(spoken, voice),
  };
  if (used.length) L.overrides = used;
  if (seen.has(L.id)) problems.push(`duplicate line id ${L.id} (shots ${seen.get(L.id)} and ${L.shot}): audio is keyed by id`);
  seen.set(L.id, L.shot);
  if (next && n.end > next.start + 1e-6) problems.push(`${L.id} overlaps ${next.id} by ${(n.end - next.start).toFixed(2)} s`);
  lines.push(L);
}

const sum = (f) => lines.reduce((a, l) => a + f(l), 0);
const totals = {
  lines: lines.length, words: sum((l) => l.words), written: sum((l) => l.written), chars: sum((l) => l.chars), spokenChars: sum((l) => l.spokenChars),
  slotSeconds: round(sum((l) => l.slot), 1), wordsPerSecondOfSlot: lines.length ? round(sum((l) => l.words) / sum((l) => l.slot), 2) : 0,
  uniqueTakes: new Set(lines.map((l) => l.take)).size, credits: Math.ceil(sum((l) => l.spokenChars) * voice.creditsPerChar * voice.takes),
};
const out = {
  about: 'Narration lines of the current script, written by tools/narrate-lines.mjs. Do not edit: run the tool again.',
  script: { ...meta, source },
  voice: { provider: voice.provider, voiceId: voice.voiceId, voiceName: voice.voiceName, model: voice.model, pronounce: mode, clock: pron.clock },
  totals, lines,
};
if (!flag('dry')) writeJSON(P('lines'), out);

// ---- report -------------------------------------------------------------------------------------------------------
console.log(`${meta.name} (${source}): ${meta.shots} shots, ${mmss(meta.duration)}`);
console.log(`narration: ${totals.lines} lines, ${totals.written} written words (${totals.words} as spoken), ${totals.chars} characters as written, ${totals.spokenChars} as sent`);
console.log(`           ${totals.slotSeconds} s of slots (${totals.wordsPerSecondOfSlot} words per second of slot), ${totals.uniqueTakes} distinct recordings`);
console.log(`voice:     ${voice.voiceName} (${voice.voiceId}), ${voice.model}, pronunciation by ${mode}, clock times ${pron.clock}`);
console.log(`cost:      about ${totals.credits} credits for all of it at ${voice.creditsPerChar} credit(s) per character, ${voice.takes} take(s) per line`);
if (flag('print')) for (const l of lines) console.log(`${mmss(l.start).padStart(7)} ${l.slot.toFixed(1).padStart(5)}  ${l.id}  ${l.spoken}`);
if (flag('digits')) { console.log('\nlines with figures (written -> spoken):'); for (const l of lines) if (/\d/.test(l.text)) console.log(`  ${l.id}  ${l.text}\n         ${l.spoken}`); }
if (flag('names')) {
  // capitalised words that do not open a sentence: mostly names.  '*' = an override is applied, '.' = a reference entry exists.
  const names = new Map();
  for (const l of lines) {
    const words = normText(l.text).split(' ');
    words.forEach((w, k) => {
      const bare = w.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '').replace(/['’]s$/, '');
      if (!/^\p{Lu}\p{Ll}{2,}$/u.test(bare)) return;
      if (k === 0 || /[.!?:]["'”’)]?$/.test(words[k - 1])) return;
      names.set(bare, (names.get(bare) || 0) + 1);
    });
  }
  const entry = (w) => (pron.names || []).find((n) => n.match.split(' ').includes(w));
  console.log('\ncapitalised words (count):');
  console.log([...names.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([w, c]) => `${entry(w) ? (entry(w).apply ? '*' : '.') : ' '}${w} (${c})`).join('  '));
}
if (flag('forecast')) {
  const F = voice.audio.fit, pace = voice.pace || {};
  const rows = lines.map((l) => {
    const speech = forecastSpeech(l.text, l.words, voice), over = speech - l.slot;
    // what narrate-ingest --fit can take out: the pauses down to minPause, then the tempo
    const t = normText(l.text), breaks = (t.match(/[.!?:;]["'”’)]?\s+(?=\S)/g) || []).length;
    const fitted = (speech - breaks * Math.max(0, (pace.sentencePause || 0.45) - F.minPause)) / F.maxTempo;
    return { l, speech, over, overFit: fitted - (l.slot - F.margin), overRoom: l.room != null ? speech + 0.25 - l.room : -1 };
  });
  const over = rows.filter((r) => r.over > 0.05), overFit = rows.filter((r) => r.overFit > 0.05), overRoom = rows.filter((r) => r.overRoom > 0);
  console.log(`\nforecast at ${pace.wordsPerSecond || 2.6} words/s between pauses, ${pace.sentencePause || 0.45} s after a sentence, ${pace.commaPause || 0.14} s at a comma:`);
  console.log(`  ${over.length} of ${lines.length} lines would end after their slot (${over.reduce((a, r) => a + r.over, 0).toFixed(1)} s in all, median ${over.length ? over.map((r) => r.over).sort((a, b) => a - b)[over.length >> 1].toFixed(2) : 0} s)`);
  console.log(`  ${overFit.length} would still be over after --fit (pauses to ${F.minPause} s, tempo up to x${F.maxTempo})`);
  console.log(`  ${overRoom.length} would run into the next line's start (less than 0.25 s before it)`);
  for (const r of over.sort((a, b) => b.over - a.over).slice(0, flag('print') ? 999 : 15)) console.log(`  ${r.l.id}  slot ${r.l.slot.toFixed(1)}  speech ~${r.speech.toFixed(1)}  +${r.over.toFixed(2)}${r.overFit > 0.05 ? `  (after fit +${r.overFit.toFixed(2)})` : ''}  ${r.l.text.slice(0, 70)}`);
}
for (const p of problems) console.log(`  PROBLEM ${p}`);
if (!flag('dry')) console.log(`wrote ${path.relative(ROOT, P('lines'))}`);
process.exit(problems.length ? 1 : 0);
