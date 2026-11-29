// Shared code of the narration pipeline (tools/narrate-*.mjs).  No renderer, no three.js, no network.
//
//   assets/audio/narration/voice.json      the voice, the model and the audio targets
//   assets/audio/narration/pronounce.json  spoken-text overrides (synthesis only; subtitles keep the real spelling)
//   assets/audio/narration/lines.json      the narration lines of the current script (written by narrate-lines.mjs)
//   assets/audio/narration/state.json      the ledger: what was generated, from which text, where it is
//   assets/audio/narration/manifest.json   what the audio system plays ({ base, files: { lineId: file } })
//
// Two hashes keep a line from ever being paid for twice:
//   textHash  = the line's text as written in the script            (changes only when the script text changes)
//   take key  = the text sent for synthesis + voice + model         (names the audio file: t_<take>.mp3)
// Line ids are sequence numbers and shift when a line is inserted; hashes do not, so a renumbered line
// finds its recording again without a new generation.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The narration folder.  NARRATION_DIR=<dir> points the tools at a copy (used to rehearse the pipeline without touching the real ledger). */
export const DIR = path.resolve(process.env.NARRATION_DIR || path.join(ROOT, 'assets/audio/narration'));
export const BASE = 'assets/audio/narration/';
const NAMES = { voice: 'voice.json', pronounce: 'pronounce.json', lines: 'lines.json', state: 'state.json', manifest: 'manifest.json' };
export const P = (name) => path.join(DIR, NAMES[name] || name);
/** Raw downloads and work files: never inside the project.  NARRATION_SCRATCH=<dir> (default: the system temp dir). */
export const SCRATCH = path.resolve(process.env.NARRATION_SCRATCH || path.join(os.tmpdir(), 'narration'));

// ---- small things ---------------------------------------------------------------------------------------
export const args = process.argv.slice(2);
export const flag = (k) => args.includes(`--${k}`);
export const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
/** Positional arguments (everything that is not --key or the value of a --key that takes one). */
export function positional(valueKeys = []) {
  const out = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i].startsWith('--')) { if (valueKeys.includes(args[i].slice(2))) i += 1; continue; }
    out.push(args[i]);
  }
  return out;
}
export const round = (x, n = 2) => Math.round(x * 10 ** n) / 10 ** n;
export const mmss = (s) => `${Math.floor(s / 60)}:${(s - Math.floor(s / 60) * 60).toFixed(1).padStart(4, '0')}`;
export const die = (msg, code = 1) => { console.error(`narrate: ${msg}`); process.exit(code); };

export function readJSON(file, fallback = undefined) {
  if (!fs.existsSync(file)) { if (fallback !== undefined) return fallback; throw new Error(`missing ${path.relative(ROOT, file)}`); }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}
/** Atomic write (a crash never leaves half a ledger). */
export function writeJSON(file, obj) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.tmp-${process.pid}`;
  fs.writeFileSync(tmp, JSON.stringify(obj, null, 1) + '\n');
  fs.renameSync(tmp, file);
}
const sortKeys = (o) => Object.fromEntries(Object.keys(o).sort().map((k) => [k, o[k]]));
export const sha = (s) => crypto.createHash('sha256').update(String(s), 'utf8').digest('hex');
export const fileSha = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');

// ---- configuration --------------------------------------------------------------------------------------
const AUDIO_DEFAULTS = {
  sampleRate: 44100, channels: 1, bitrate: '96k',
  lufs: -18, truePeak: -1.5,     // integrated loudness and true-peak ceiling of every line
  leadPad: 0.05,                 // s of silence kept before the first sound (the player fades in over about 30 ms)
  tailPad: 0.15,                 // s kept after the last sound
  silenceDb: -45,                // a 10 ms window quieter than this, relative to the loudest window, is silence
  fit: { minPause: 0.3, maxTempo: 1.06, margin: 0.03 },   // narrate-ingest --fit: pauses are never cut below minPause, tempo never above maxTempo
};
export function loadVoice() {
  const v = readJSON(P('voice'));
  if (!v.voiceId || !v.model) throw new Error('voice.json needs voiceId and model');
  const audio = { ...AUDIO_DEFAULTS, ...(v.audio || {}) };
  audio.fit = { ...AUDIO_DEFAULTS.fit, ...((v.audio || {}).fit || {}) };
  return { provider: 'elevenlabs', takes: 1, settings: null, creditsPerChar: 1, ...v, audio };
}
/** 'ipa' for the models that read IPA between slashes, 'respell' for the others (voice.json "pronounce" overrides). */
export const pronounceMode = (voice) => voice.pronounce || (/^eleven_v[34]$/.test(voice.model) ? 'ipa' : 'respell');
export const loadPronounce = () => readJSON(P('pronounce'), { clock: 'military', replace: [], names: [] });

// ---- script text -> spoken text -----------------------------------------------------------------------------
const ONES = ['zero', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'thirteen', 'fourteen', 'fifteen', 'sixteen', 'seventeen', 'eighteen', 'nineteen'];
const TENS = ['', '', 'twenty', 'thirty', 'forty', 'fifty'];
const num = (n) => (n < 20 ? ONES[n] : TENS[Math.floor(n / 10)] + (n % 10 ? `-${ONES[n % 10]}` : ''));
/** 07:55 -> "oh-seven fifty-five" (military) | "seven fifty-five" (plain);  08:00 -> "oh-eight hundred" | "eight o'clock". */
export function clockWords(h, m, style = 'military') {
  if (style === 'plain') {
    const hh = num(h === 0 ? 12 : h > 12 ? h - 12 : h);
    return m === 0 ? `${hh} o'clock` : `${hh} ${m < 10 ? `oh-${num(m)}` : num(m)}`;
  }
  const hh = h === 0 ? 'zero zero' : h < 10 ? `oh-${num(h)}` : num(h);
  return `${hh} ${m === 0 ? 'hundred' : m < 10 ? `oh-${num(m)}` : num(m)}`;
}
export const normText = (t) => String(t).normalize('NFC').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const wordRe = (w, ci) => new RegExp(`(?<![\\p{L}\\p{N}])${esc(w)}(?![\\p{L}\\p{N}])`, `gu${ci ? 'i' : ''}`);

/**
 * The text sent to the synthesiser for a line of the script.  Returns { spoken, used } (used = the override keys that fired).
 *   1. clock times are written out (pronounce.clock: 'military' | 'plain' | 'keep')
 *   2. pronounce.replace: literal phrases ({ match, say, ci? })
 *   3. pronounce.names with apply: true: IPA between slashes ('ipa' models) or a respelling
 */
export function speak(text, pron, mode) {
  let s = normText(text);
  const used = [];
  if (pron.clock && pron.clock !== 'keep') {
    s = s.replace(/(?<![\d:.,])([01]?\d|2[0-3]):([0-5]\d)(?![\d:])/g, (m, h, mi, at) => {
      let w = clockWords(+h, +mi, pron.clock);
      if (at === 0 || /[.!?]["'”’)]?\s+$/.test(s.slice(0, at))) w = w[0].toUpperCase() + w.slice(1);
      used.push('clock');
      return w;
    });
  }
  for (const r of pron.replace || []) {
    if (r.apply === false) continue;
    const re = wordRe(r.match, r.ci);
    if (re.test(s)) { used.push(r.match); s = s.replace(wordRe(r.match, r.ci), r.say); }
  }
  for (const n of pron.names || []) {
    if (!n.apply) continue;
    const say = mode === 'ipa' && n.ipa ? n.ipa.split(/\s+/).map((w) => `/${w}/`).join(' ') : n.respell;
    if (!say) continue;
    const re = wordRe(n.match, n.ci);
    if (re.test(s)) { used.push(n.match); s = s.replace(wordRe(n.match, n.ci), say); }
  }
  return { spoken: s, used: [...new Set(used)] };
}

export const textHash = (text) => sha(normText(text)).slice(0, 12);
/** Names the recording of one spoken text by one voice with one model (and settings, when any are set). */
export function takeKey(spoken, voice) {
  const parts = [voice.provider, voice.voiceId, voice.model, spoken];
  if (voice.settings && Object.keys(voice.settings).length) parts.push(JSON.stringify(sortKeys(voice.settings)));
  return sha(JSON.stringify(parts)).slice(0, 12);
}

// The script's own word count (figures and clock times as spoken); a copy is used if the module cannot be imported.
let spokenWordsImpl = null;
export async function spokenWords(text) {
  if (!spokenWordsImpl) {
    try { spokenWordsImpl = (await import('../src/systems/director/script_lib.js')).spokenWords; } catch (e) { /* below */ }
    if (typeof spokenWordsImpl !== 'function') {
      spokenWordsImpl = (t) => {
        let n = 0;
        for (const raw of String(t).split(/\s+/)) {
          const w = raw.replace(/^[^\w]+|[^\w]+$/g, '');
          if (!w) continue;
          if (/^\d{1,2}:\d{2}$/.test(w)) n += 3; else if (/^\d{1,3}(,\d{3})+$/.test(w)) n += 5; else if (/^\d{3,4}$/.test(w)) n += 3;
          else if (/^\d+(\.\d+)?$/.test(w)) n += 1; else n += w.split(/[-–—]/).filter(Boolean).length;
        }
        return n;
      };
    }
  }
  return spokenWordsImpl(text);
}
export const writtenWords = (text) => normText(text).split(' ').filter(Boolean).length;
/**
 * Rough forecast of where the speech of a line ends in its clip, from the pace measured on recorded material
 * (voice.json "pace": words per second between pauses, the pause after a sentence, the pause at a comma).
 */
export function forecastSpeech(text, words, voice) {
  const p = { wordsPerSecond: 2.6, sentencePause: 0.45, commaPause: 0.14, ...(voice.pace || {}) }, t = normText(text);
  const sentences = (t.match(/[.!?:;]["'”’)]?\s+(?=\S)/g) || []).length, commas = (t.match(/[,–—]["'”’]?\s+(?=\S)/g) || []).length;
  return voice.audio.leadPad + words / p.wordsPerSecond + sentences * p.sentencePause + commas * p.commaPause;
}

// ---- the ledger -----------------------------------------------------------------------------------------------
export function loadState() {
  const s = readJSON(P('state'), {});
  return { version: 1, lines: {}, takes: {}, pending: {}, auditions: [], ...s };
}
export function saveState(state) {
  writeJSON(P('state'), { version: 1, voice: state.voice || null, lines: sortKeys(state.lines), takes: sortKeys(state.takes), pending: sortKeys(state.pending), auditions: state.auditions || [] });
}
export const loadManifest = () => { const m = readJSON(P('manifest'), null); return m && m.files ? m : { base: BASE, files: {} }; };
export const saveManifest = (m) => writeJSON(P('manifest'), { base: m.base || BASE, files: sortKeys(m.files) });
export function loadLines() {
  const L = readJSON(P('lines'), null);
  if (!L || !Array.isArray(L.lines)) throw new Error('no lines.json - run: node --import ./tools/node-three.mjs tools/narrate-lines.mjs');
  return L;
}
export const sameVoice = (take, voice) => take.voiceId === voice.voiceId && take.model === voice.model;
/**
 * The recording that already exists for a line, or null:  the exact take (same spoken text), else - text unchanged
 * but pronunciation overrides edited since - the newest take of the same script text by the same voice and model.
 */
export function findTake(state, line, voice) {
  const exact = state.takes[line.take];
  if (exact && fs.existsSync(path.join(DIR, exact.file))) return { key: line.take, take: exact, exact: true };
  let best = null;
  for (const [key, t] of Object.entries(state.takes)) {
    if (t.textHash !== line.textHash || !sameVoice(t, voice) || !fs.existsSync(path.join(DIR, t.file))) continue;
    if (!best || String(t.at) > String(best.take.at)) best = { key, take: t, exact: false };
  }
  return best;
}
/** Point a line id at a take in the ledger and the manifest (no audio work). */
export function linkLine(state, manifest, line, key) {
  const t = state.takes[key];
  const speech = t.speech != null ? t.speech : t.seconds;
  state.lines[line.id] = {
    textHash: line.textHash, spoken: t.spoken, voiceId: t.voiceId, model: t.model, flowId: t.flowId || null, generationId: t.generationId || null,
    take: key, file: t.file, seconds: t.seconds, speech, slot: line.slot, overrun: round(Math.max(0, speech - line.slot), 2),
  };
  manifest.files[line.id] = t.file;
}

// ---- ffmpeg ----------------------------------------------------------------------------------------------------
export function run(cmd, argv, opts = {}) {
  const r = spawnSync(cmd, argv, { encoding: opts.binary ? 'buffer' : 'utf8', maxBuffer: 1 << 30, ...opts });
  if (r.error) throw new Error(`${cmd}: ${r.error.message}`);
  if (r.status !== 0 && !opts.allowFail) throw new Error(`${cmd} exited ${r.status}: ${String(r.stderr).split('\n').slice(-6).join('\n')}`);
  return r;
}
/** Duration in seconds as ffprobe reports it. */
export function probeSeconds(file) {
  const r = run('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', file]);
  const s = parseFloat(r.stdout);
  if (!Number.isFinite(s)) throw new Error(`ffprobe gave no duration for ${file}`);
  return s;
}
export function probeStream(file) {
  const r = run('ffprobe', ['-v', 'error', '-select_streams', 'a:0', '-show_entries', 'stream=codec_name,sample_rate,channels,bit_rate', '-of', 'json', file]);
  return (JSON.parse(r.stdout).streams || [])[0] || null;
}
