#!/usr/bin/env node
// Turn one generated narration clip into the file the film plays, and enter it in the ledger.
//
//   node tools/narrate-ingest.mjs <lineId> <audio file>  --flow F --generation G [--session S] [--node N] [--fit] [--force]
//   node tools/narrate-ingest.mjs <lineId> --url <https url of the generated audio> --flow F --generation G ...
//   node tools/narrate-ingest.mjs --url <content_url of a finished generation> [--fit]
//                                 the line, flow, session and generation are read from the url and from the pending
//                                 entry `narrate-plan.mjs --started` wrote - the form used in the full run
//   node tools/narrate-ingest.mjs --audition OUT.mp3 <audio file | --url URL> --text "the script text" [--spoken "the text sent"]
//                                 [--flow F --generation G] [--voice-id V --voice-name "..."] [--slot S --fit] [--dry]
//                                 a sample: not a line, not in the manifest; noted in state.json "auditions" (the spend
//                                 is on record) unless --dry
//
// What it does to the audio (settings: assets/audio/narration/voice.json "audio"):
//   mono 44.1 kHz; leading and trailing silence cut to a short pad (50 ms before the first sound, 150 ms after the
//   last, both faded); loudness set to -18 LUFS with a true-peak ceiling of -1.5 dB (ffmpeg loudnorm, two passes,
//   linear gain; if the peaks would pass the ceiling, the same gain and a fast limiter instead of loudnorm's dynamic
//   mode, which pumps on short clips); MP3 96 kbit/s, then loudness measured on the finished file and trimmed once
//   more (the encoder turns the level down by 0.45 dB); duration measured with ffprobe.
//   --fit    only when the speech would run past the line's slot (the player stops a clip at the slot's end): first
//            shorten the pauses inside the clip, never below audio.fit.minPause (0.30 s), then speed it up with the pitch
//            kept, by at most audio.fit.maxTempo (1.06).  What is still over is reported; it needs more time in the script.
// What it writes: assets/audio/narration/t_<take>.mp3, state.json (takes, lines, pending cleared), manifest.json.
// A line that already has its recording is refused; --force processes the given audio again (a new fit after a
// re-timing, or a deliberate re-record) - ingesting never costs credits, only generating does.
//   --url    the download goes through the session's HTTPS proxy with curl; a refusal is reported with the host name
//            and exit code 3 - it is never retried and never routed around
// NARRATION_SCRATCH=<dir> is where downloads and work files go (never inside the project).
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, DIR, SCRATCH, P, flag, val, positional, round, die, run, probeSeconds, probeStream, fileSha, readJSON,
  loadVoice, loadLines, loadState, saveState, loadManifest, saveManifest, linkLine, spokenWords, writtenWords, textHash } from './narrate-lib.mjs';

const VALUE_KEYS = ['url', 'flow', 'generation', 'session', 'node', 'audition', 'text', 'spoken', 'slot', 'voice-id', 'voice-name'];
const pos = positional(VALUE_KEYS);
const audition = val('audition');
const voice = loadVoice(), A = voice.audio;
// an audition may try another voice than the one in voice.json: --voice-id / --voice-name label the record (lines always use voice.json)
const who = audition ? { id: val('voice-id') || voice.voiceId, name: val('voice-name') || (val('voice-id') ? null : voice.voiceName) } : { id: voice.voiceId, name: voice.voiceName };
let lineId = audition ? null : pos.shift();
let source = pos.shift() || null;
if (!audition && !lineId && !val('url')) die('usage: narrate-ingest.mjs <lineId> <file | --url URL> --flow F --generation G   (see the header of this file)');

let line = null, state = null, manifest = null;
const ids = { flow: val('flow'), node: val('node'), session: val('session'), generation: val('generation') };
if (!audition) {
  const L = loadLines();
  if (L.voice && (L.voice.voiceId !== voice.voiceId || L.voice.model !== voice.model)) die('lines.json was written for another voice or model: run narrate-lines.mjs again');
  state = loadState(); manifest = loadManifest();
  if ((!lineId || lineId === 'auto') && val('url')) {
    // the result url names its session and generation; the pending entry written by `narrate-plan.mjs --started` names the line
    const m = new URL(val('url')).pathname.match(/\/content_generation\/([^/]+)\/([^/]+)\//);
    if (!m) die('cannot read the session and generation ids from this url: give the line id, --flow and --generation');
    const hit = Object.entries(state.pending).find(([, p]) => (p.sessions || []).includes(m[1]));
    if (!hit) die(`no pending generation with session ${m[1]} in state.json (run narrate-plan.mjs --started when a generation starts)`);
    line = L.lines.find((l) => l.take === hit[0]) || die(`the text ${hit[1].id} was generated from is no longer in the script; its audio stays on flow ${hit[1].flowId}`);
    lineId = line.id;
    ids.flow = ids.flow || hit[1].flowId; ids.node = ids.node || hit[1].nodeId; ids.session = m[1]; ids.generation = ids.generation || m[2];
  } else line = L.lines.find((l) => l.id === lineId) || die(`no line ${lineId} in lines.json (run narrate-lines.mjs)`);
  const pend = state.pending[line.take];
  if (pend) { ids.flow = ids.flow || pend.flowId; ids.node = ids.node || pend.nodeId; ids.session = ids.session || (pend.sessions || [])[0] || null; }
  const have = state.takes[line.take];
  if (have && fs.existsSync(path.join(DIR, have.file)) && !flag('force')) die(`${lineId} is already recorded as ${have.file} (generation ${have.generationId}); --force replaces it`);
  if (!ids.generation || !ids.flow) die('--flow and --generation are required: the ledger must be able to find the audio again without generating it');
}
const text = audition ? (val('text') || die('--audition needs --text')) : line.text;
const slot = line ? line.slot : val('slot') != null ? +val('slot') : null;

// ---- 1. get the source file -------------------------------------------------------------------------------------------
fs.mkdirSync(path.join(SCRATCH, 'raw'), { recursive: true });
fs.mkdirSync(path.join(SCRATCH, 'work'), { recursive: true });
if (val('url')) {
  const url = new URL(val('url'));
  if (url.protocol !== 'https:') die('--url must be https');
  // every download in its own new directory, away from the tools
  const dir = fs.mkdtempSync(path.join(SCRATCH, 'raw', `${audition ? 'audition' : `${line.id}-${line.take}`}-`));
  const ext = (path.extname(url.pathname).match(/^\.(mp3|wav|ogg|opus|flac|m4a|aac)$/i) || ['.bin'])[0].toLowerCase();
  source = path.join(dir, `source${ext}`);
  const r = run('curl', ['-sS', '--max-time', '180', '-o', source, '-w', '%{http_code} %{content_type} %{size_download}', url.href], { allowFail: true });
  const [code, ctype] = String(r.stdout).trim().split(' ');
  if (r.status !== 0 || code !== '200') {
    console.error(`narrate: download refused or failed - host ${url.hostname}, HTTP ${code || '-'}, curl exit ${r.status}: ${String(r.stderr).trim()}`);
    console.error('narrate: not retried. If the proxy refused the host, report the host name; do not route around it.');
    process.exit(3);
  }
  if (!/^audio\/|octet-stream/.test(ctype || '')) console.warn(`narrate: unexpected content type ${ctype}`);
}
if (!source || !fs.existsSync(source)) die(`no audio file${source ? ` at ${source}` : ' (give a path or --url)'}`);
const srcStream = probeStream(source) || die(`${source} has no audio stream`);
const srcSeconds = probeSeconds(source);

// ---- 2. find the speech and the pauses inside it ------------------------------------------------------------------------
const SR = A.sampleRate;
const pcm = run('ffmpeg', ['-v', 'error', '-i', source, '-map', '0:a:0', '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { binary: true }).stdout;
const x = new Float32Array(pcm.buffer.slice(pcm.byteOffset, pcm.byteOffset + Math.floor(pcm.length / 4) * 4));
const W = Math.round(SR * 0.01), nW = Math.floor(x.length / W);                // 10 ms windows
if (nW < 20) die(`${source}: only ${(x.length / SR).toFixed(2)} s of audio`);
const db = new Float64Array(nW);
let peakDb = -200;
for (let i = 0; i < nW; i++) { let e = 0; for (let k = i * W; k < (i + 1) * W; k++) e += x[k] * x[k]; db[i] = 10 * Math.log10(e / W + 1e-20); if (db[i] > peakDb) peakDb = db[i]; }
const thr = Math.max(peakDb + A.silenceDb, -62);
const loud = (i) => i >= 0 && i < nW && db[i] > thr;
let w0 = 0; while (w0 < nW && !(loud(w0) && loud(w0 + 1) && loud(w0 + 2))) w0 += 1;
let w1 = nW - 1; while (w1 > w0 && !(loud(w1) && loud(w1 - 1) && loud(w1 - 2))) w1 -= 1;
if (w0 >= nW - 3 || w1 <= w0) die(`${source}: no speech found (loudest window ${peakDb.toFixed(1)} dBFS)`);
const pauses = [];                                                                // [first silent window, first loud window after it)
for (let i = w0, a = -1; i <= w1 + 1; i++) { if (i <= w1 && !loud(i)) { if (a < 0) a = i; } else if (a >= 0) { pauses.push([a, i]); a = -1; } }
const maxPause = pauses.reduce((m, [a, b]) => Math.max(m, b - a), 0) * 0.01;
const s0 = w0 * W, s1 = Math.min(x.length, (w1 + 1) * W);                        // speech = samples [s0, s1)
const lead = Math.round(A.leadPad * SR), tail = Math.round(A.tailPad * SR);
const natural = A.leadPad + (s1 - s0) / SR;                                       // where the last sound ends, before any fitting

// ---- 3. fit to the slot (only on request, only when needed): pauses first, then tempo -----------------------------------------
const FIT = A.fit;
const cuts = [];                                                                  // sample ranges removed from the pauses
let pauseCut = 0, tempo = 1;
if (flag('fit') && slot != null && natural > slot - FIT.margin) {
  const need = natural - (slot - FIT.margin), keepW = Math.round(FIT.minPause / 0.01);
  const spare = pauses.map(([a, b]) => Math.max(0, b - a - keepW)), total = spare.reduce((p, q) => p + q, 0) * 0.01;
  if (total > 0) {
    const f = Math.min(1, need / total);
    pauses.forEach(([a, b], k) => {
      const n = Math.floor(spare[k] * f);
      if (n < 2) return;
      const mid = (a + b) >> 1, c0 = (mid - (n >> 1)) * W;
      cuts.push([c0, c0 + n * W]); pauseCut += n * 0.01;
    });
  }
  const left = natural - pauseCut - (slot - FIT.margin);
  if (left > 0.005) tempo = Math.min(FIT.maxTempo, (natural - pauseCut) / (slot - FIT.margin));
}
const keep = [];                                                                  // the speech, with the cuts taken out
{ let cur = s0; for (const [c0, c1] of cuts) { keep.push([cur, c0]); cur = c1; } keep.push([cur, s1]); }
const body = keep.reduce((n, [a, b]) => n + (b - a), 0);
const out = new Float32Array(lead + body + tail);
for (let k = 0; k < lead; k++) { const j = s0 - lead + k; out[k] = j >= 0 ? x[j] : 0; }
{
  let o = lead; const ramp = Math.round(SR * 0.005);
  keep.forEach(([a, b], idx) => {
    out.set(x.subarray(a, b), o);
    if (idx > 0) for (let k = 0; k < ramp && k < b - a; k++) out[o + k] *= k / ramp;                      // joints lie in silence: fade across them
    if (idx < keep.length - 1) for (let k = 0; k < ramp && k < b - a; k++) out[o + (b - a) - 1 - k] *= k / ramp;
    o += b - a;
  });
  for (let k = 0; k < tail; k++) { const j = s1 + k; out[o + k] = j < x.length ? x[j] : 0; }
}
const fin = Math.min(lead, Math.round(SR * 0.012)), fout = Math.min(tail, Math.round(SR * 0.09));
for (let k = 0; k < fin; k++) out[k] *= k / fin;
for (let k = 0; k < fout; k++) out[out.length - 1 - k] *= k / fout;
const speechLen = body / SR / tempo;                                               // first sound to last sound, as it will play

const tag = audition ? 'audition' : line.take;
const wav = path.join(SCRATCH, 'work', `${tag}-${process.pid}.wav`);
{
  const data = Buffer.from(out.buffer, out.byteOffset, out.byteLength), h = Buffer.alloc(44);
  h.write('RIFF', 0); h.writeUInt32LE(36 + data.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(3, 20); h.writeUInt16LE(1, 22);
  h.writeUInt32LE(SR, 24); h.writeUInt32LE(SR * 4, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(32, 34); h.write('data', 36); h.writeUInt32LE(data.length, 40);
  fs.writeFileSync(wav, Buffer.concat([h, data]));
}

// ---- 4. loudness, encode -----------------------------------------------------------------------------------------------------
const pre = tempo > 1.0005 ? [`atempo=${tempo.toFixed(4)}`] : [];
const ln = `loudnorm=I=${A.lufs}:TP=${A.truePeak}:LRA=20`;
/** Loudness of `input` after `filters`, by loudnorm's own meter: { input_i, input_tp, input_lra, input_thresh, target_offset }. */
const measure = (filters, input = wav) => {
  const s = run('ffmpeg', ['-hide_banner', '-nostats', '-i', input, '-af', [...filters, `${ln}:print_format=json`].join(','), '-f', 'null', '-']).stderr;
  return JSON.parse(s.slice(s.lastIndexOf('{'), s.lastIndexOf('}') + 1));
};
const m = measure(pre), inI = parseFloat(m.input_i), inTP = parseFloat(m.input_tp);
if (!Number.isFinite(inI)) die(`${source}: loudness could not be measured (${m.input_i})`);
let gain = A.lufs - inI, norm, chain;
if (inTP + gain <= A.truePeak) {
  norm = 'linear';
  chain = [...pre, `${ln}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`];
} else {
  norm = 'limited';         // the peaks would pass the ceiling: the same gain, then a fast limiter just under it; the gain is trimmed until the loudness is on target
  const lim = `alimiter=level_in=1:level_out=1:limit=${(10 ** ((A.truePeak - 0.7) / 20)).toFixed(4)}:attack=2:release=40:level=0`;
  for (let it = 0; it < 3; it++) {
    chain = [...pre, `volume=${gain.toFixed(2)}dB`, lim];
    const err = A.lufs - parseFloat(measure(chain).input_i);
    if (!Number.isFinite(err) || Math.abs(err) < 0.08) break;
    gain += Math.max(-1.5, Math.min(1.5, err));
  }
  chain = [...pre, `volume=${gain.toFixed(2)}dB`, lim];
}
const file = audition ? path.resolve(audition) : path.join(DIR, `t_${line.take}.mp3`);
fs.mkdirSync(path.dirname(file), { recursive: true });
const tmp = path.join(SCRATCH, 'work', `${tag}-${process.pid}.mp3`);
const encode = (extra) => run('ffmpeg', ['-hide_banner', '-nostats', '-y', '-i', wav, '-af', [...chain, ...extra].join(','), '-ar', String(SR), '-ac', String(A.channels), '-c:a', 'libmp3lame', '-b:a', A.bitrate,
  '-map_metadata', '-1', '-fflags', '+bitexact', '-flags:a', '+bitexact', '-id3v2_version', '0', tmp]);
// The MP3 encoder itself turns the level down a little (LAME scales its input by 0.95 at this bitrate: -0.45 dB), so the
// loop is closed on the finished file: measure it, trim, encode once more.
encode([]);
let done = measure([], tmp), trim = A.lufs - parseFloat(done.input_i);
if (Number.isFinite(trim) && Math.abs(trim) > 0.05) { trim = Math.max(-2, Math.min(2, trim)); encode([`volume=${trim.toFixed(2)}dB`]); done = measure([], tmp); } else trim = 0;

// ---- 5. measure what was made ---------------------------------------------------------------------------------------------
const seconds = round(probeSeconds(tmp), 3);
const lufs = parseFloat(done.input_i), peak = parseFloat(done.input_tp);
const st = probeStream(tmp);
if (+st.sample_rate !== SR || +st.channels !== A.channels) die(`encoder produced ${st.sample_rate} Hz / ${st.channels} ch`);
const speech = round(A.leadPad / tempo + speechLen, 3);                     // seconds into the clip at which the last sound ends
const words = await spokenWords(text), written = writtenWords(text);
fs.copyFileSync(tmp, file); fs.unlinkSync(tmp); fs.unlinkSync(wav);

const take = {
  textHash: textHash(text), spoken: line ? line.spoken : (val('spoken') || text), voiceId: who.id, model: voice.model, settings: voice.settings || null,
  flowId: ids.flow || null, nodeId: ids.node || null, sessionId: ids.session || null, generationId: ids.generation || null,
  file: path.basename(file), seconds, speech, natural: round(natural, 3), lufs: round(lufs, 1), peak: round(peak, 1), norm,
  pauseCut: round(pauseCut, 2), tempo: round(tempo, 4), maxPause: round(maxPause, 2),
  words, wordsPerSecond: round(words / ((s1 - s0) / SR), 2), bytes: fs.statSync(file).size,
  source: { seconds: round(srcSeconds, 3), codec: srcStream.codec_name, sampleRate: +srcStream.sample_rate, sha256: fileSha(source).slice(0, 16), leadCut: round(s0 / SR, 3), tailCut: round((x.length - s1) / SR, 3) },
  at: new Date().toISOString(),
};

// ---- 6. the ledger ------------------------------------------------------------------------------------------------------------
if (audition) {
  const pauseSum = pauses.reduce((a, [p, q]) => a + (q - p), 0) * 0.01;
  const rec = { ...take, voiceName: who.name, text, written, writtenWordsPerSecond: round(written / ((s1 - s0) / SR), 2), pauses: pauses.map(([a, b]) => round((b - a) * 0.01, 2)).filter((p) => p >= 0.12),
    wordsPerSecondWithoutPauses: round(words / ((s1 - s0) / SR - pauseSum), 2), chars: (val('spoken') || text).length, slot, file: path.resolve(file) };
  fs.writeFileSync(file.replace(/\.mp3$/, '.json'), JSON.stringify(rec, null, 1) + '\n');
  if (!flag('dry')) {
    const s = loadState();
    if (rec.generationId) s.auditions = s.auditions.filter((a) => a.generationId !== rec.generationId);      // the same sample processed again is still one spend
    s.auditions.push({ textHash: rec.textHash, text, spoken: rec.spoken, chars: rec.chars, voiceId: who.id, voiceName: who.name, file: path.basename(file), model: voice.model, flowId: rec.flowId, nodeId: rec.nodeId, sessionId: rec.sessionId, generationId: rec.generationId, seconds, speech, wordsPerSecond: rec.wordsPerSecond, at: rec.at });
    saveState(s);
  }
  console.log(JSON.stringify(rec, null, 1));
  process.exit(0);
}
state.takes[line.take] = take;
delete state.pending[line.take];
const linked = [];
for (const l of readJSON(P('lines')).lines) if (l.take === line.take) { linkLine(state, manifest, l, line.take); linked.push(l.id); }
state.voice = { voiceId: voice.voiceId, voiceName: voice.voiceName, model: voice.model, flowId: voice.flowId || null };
saveState(state); saveManifest(manifest);
const over = state.lines[line.id].overrun;
console.log(`${linked.join(', ')} -> ${path.relative(ROOT, file)}  ${seconds.toFixed(2)} s (speech ends at ${speech.toFixed(2)} s, slot ${line.slot.toFixed(2)} s${over > 0.05 ? `, OVERRUNS BY ${over.toFixed(2)} s` : ''}), ${take.wordsPerSecond} words/s, ${take.lufs} LUFS, peak ${take.peak} dB, ${norm}`
  + `${pauseCut > 0 ? `, pauses -${pauseCut.toFixed(2)} s` : ''}${tempo > 1.0005 ? `, tempo x${tempo.toFixed(3)}` : ''}${take.maxPause > 1.2 ? `, LONG PAUSE ${take.maxPause} s` : ''}`);
