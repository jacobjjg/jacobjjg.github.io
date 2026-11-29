// Audio logic that needs no AudioContext, DOM or renderer (runs in node: tools/pa-audio-check.mjs).
//   - acoustics: distance attenuation, air-absorption cutoff, Doppler factor, speed-of-sound delay
//   - what may sound when (the one-shot gate), deterministic gun / flak schedules
//   - wabun Morse timing ("TO TO TO", "TORA TORA TORA"), eight bells
//   - impact -> sound mapping, engine parameters per aircraft type
//   - the score: cue definitions and the per-bar note generator
//   - narration helpers: speech rate fitting, deterministic voice choice
import { clamp, hash3, hashString } from '../../core/math.js';
import { T } from '../../core/timeutil.js';

export const C_SOUND = 343;                 // m/s
export const BUSES = ['ambience', 'engines', 'weapons', 'explosions', 'music', 'narration'];
export const DEFAULT_VOLUME = { ambience: 0.8, engines: 0.8, weapons: 0.85, explosions: 1.0, music: 0.55, narration: 1.0 };
export const MAX_VOICES = 40;
// voice budget: 8 beds (wind, wash, lap, slipstream, fire roar, crackle, formation drone, radio) + the pools below = 39 (+1 melody note)
export const BEDS = 8;
export const LIMITS = { engines: 8, oneShots: 12, guns: 3, music: 8 };

// ---- acoustics ---------------------------------------------------------------------------------------
/** Amplitude gain at distance d (m) for a source whose level is "full" inside about d0 metres. ~1/d^1.15 far away. */
export const gainAt = (d, d0) => 1 / (1 + Math.pow(Math.max(0, d) / d0, 1.15));
/** Low-pass cutoff (Hz) standing in for atmospheric absorption: 10 kHz at 250 m, 3.2 kHz at 1 km, 0.5 kHz at 5 km. */
export const airCutoff = (d) => clamp(20000 / (1 + Math.pow(Math.max(0, d) / 250, 1.2)), 180, 20000);
/** Seconds of SIM time sound needs to cover d metres. */
export const soundDelay = (d) => d / C_SOUND;
/**
 * Doppler frequency factor.  n = unit vector from the source toward the listener; vs, vl = velocities (m/s) as
 * [x, y, z] or Vector3-likes.  f' = f (c - vl.n) / (c - vs.n), clamped to 0.5 .. 2.
 */
export function dopplerFactor(nx, ny, nz, vs, vl) {
  const s = vs ? (vs.x !== undefined ? vs.x * nx + vs.y * ny + vs.z * nz : vs[0] * nx + vs[1] * ny + vs[2] * nz) : 0;
  const l = vl ? (vl.x !== undefined ? vl.x * nx + vl.y * ny + vl.z * nz : vl[0] * nx + vl[1] * ny + vl[2] * nz) : 0;
  return clamp((C_SOUND - clamp(l, -300, 300)) / (C_SOUND - clamp(s, -300, 300)), 0.5, 2);
}

/** One-shot event sounds fire only while the film runs forward at 0.25x .. 4x and nothing jumped. */
export function oneShotsAllowed(time) {
  return !!time.playing && !time.jumped && time.dSim > 0 && time.scale >= 0.25 && time.scale <= 4;
}
/** Continuous diegetic beds (engines, guns, fire) follow the same speed window but survive a seek. */
export function diegeticLevel(time) {
  if (!time.playing) return 0;
  const s = Math.abs(time.scale);
  return s >= 0.25 && s <= 4 ? 1 : 0;
}

// ---- impacts -------------------------------------------------------------------------------------------
/**
 * Impact -> { buffer, gain, rate, d0 }.  size: 1 = 250 kg bomb, 800 kg = 2, torpedo 2.5, magazine 40.
 * Bigger events play lower and louder and carry further (d0 = distance at which the level has halved).
 */
export function impactSound(kind, size = 1, surface = null, id = '') {
  const big = size >= 1.6;
  let buffer;
  switch (kind) {
    case 'magazine_explosion': buffer = 'magazine'; break;
    case 'torpedo_hit': buffer = 'torpedo'; break;
    case 'bomb_water': buffer = 'bomb_water'; break;
    case 'shell_splash': buffer = 'shell_splash'; break;
    case 'depth_charge': buffer = 'depth_charge'; break;
    case 'aircraft_crash': buffer = surface === 'water' ? 'crash_water' : 'crash'; break;
    // a hull collision (Monaghan rams the midget submarine): tearing, grinding metal and the rush of water - the crash-on-water
    // voice played slower and lower (a destroyer's stem, not an aircraft), no explosion
    case 'ramming': return { buffer: 'crash_water', gain: 0.75, rate: 0.6 * (0.97 + 0.06 * hash3(hashString(String(id)), 17, 3)), d0: 320 };
    case 'bomb_ground': buffer = big ? 'bomb_ground_l' : 'bomb_ground_s'; break;
    case 'bomb_hit': default:
      buffer = surface === 'ground' || surface === 'building' ? (big ? 'bomb_ground_l' : 'bomb_ground_s') : surface === 'water' ? 'bomb_water' : (big ? 'bomb_ship_l' : 'bomb_ship_s');
  }
  const vary = hash3(hashString(String(id)), 17, 3);
  const mag = kind === 'magazine_explosion';
  return {
    buffer,
    gain: mag ? 1.0 : clamp(0.62 * Math.pow(Math.max(0.02, size), 0.4), 0.12, 1.0),
    rate: mag ? 1 : clamp(Math.pow(Math.max(0.05, size), -0.1), 0.78, 1.3) * (0.95 + 0.1 * vary),
    d0: mag ? 2600 : 380 * Math.sqrt(Math.max(0.05, size)),
  };
}

// ---- guns ----------------------------------------------------------------------------------------------
// Automatic weapons play as loops (one voice per nearby source); heavy guns fire single reports on a
// deterministic schedule; everything beyond earshot of individual guns becomes a statistical bed of pops.
export const GUNS = {
  '5in':   { heavy: true, buffer: 'gun_heavy', rate: 1.0, gain: 1.0, d0: 500 },
  '3in':   { heavy: true, buffer: 'gun_heavy', rate: 1.28, gain: 0.8, d0: 400 },
  '1.1in': { loop: 'mg50_loop', rate: 0.62, gain: 0.9, d0: 220 },     // quad "Chicago piano", ~150 rpm per barrel
  '.50':   { loop: 'mg50_loop', rate: 1.0, gain: 0.75, d0: 170 },     // water-cooled M2, ~9 rounds/s
  '.30':   { loop: 'mg77_loop', rate: 0.7, gain: 0.55, d0: 130 },
  rifle:   { heavy: true, buffer: 'rifle', rate: 1.0, gain: 0.4, d0: 90 },
  mg77:    { loop: 'mg77_loop', rate: 1.0, gain: 0.7, d0: 150 },      // Type 97 7.7 mm, ~15 rounds/s
  cannon20:{ loop: 'cannon20_loop', rate: 1.0, gain: 0.85, d0: 200 }, // Type 99 20 mm, ~8.5 rounds/s
};
/** Which automatic weapon a strafing aircraft type sounds like. */
export const strafeGun = (type) => (type === 'a6m' ? 'cannon20' : type === 'p40' || type === 'p36' || type === 'f4f' || type === 'sbd' || /^b17/.test(type || '') ? '.50' : 'mg77');

/**
 * Deterministic shot times of a heavy gun in (t0, t1].  rate = rounds/s at activity 1, activity(t) -> 0..1.
 * Shot k nominally falls at k / rate, jittered by a hash; it fires when hash < activity.  Pure: any window
 * gives the same shots, so seeking and replaying reproduce the same reports.
 */
export function gunShots(seed, rate, activity, t0, t1, out = []) {
  out.length = 0;
  if (!(rate > 0) || !(t1 > t0)) return out;
  const r = Math.min(rate, 4);
  for (let k = Math.floor(t0 * r) - 1, k1 = Math.floor(t1 * r); k <= k1; k++) {
    const tk = (k + 0.7 * hash3(seed, k, 5)) / r;
    if (tk > t0 && tk <= t1 && hash3(seed, k, 9) < activity(tk)) out.push(tk);
  }
  return out;
}
/** Distant flak bed: pops in (t0, t1] for a summed far-field fire rate (rounds/s).  [{ t, u, v }] with hashes u, v. */
export function flakPops(rateSum, t0, t1, out = []) {
  out.length = 0;
  const slot = 0.2, p = clamp(rateSum * slot * 0.35, 0, 0.55);
  if (p <= 0 || !(t1 > t0)) return out;
  for (let s = Math.floor(t0 / slot), s1 = Math.floor(t1 / slot); s <= s1; s++) {
    const tk = (s + hash3(s, 31, 2)) * slot;
    if (tk > t0 && tk <= t1 && hash3(s, 77, 4) < p) out.push({ t: tk, u: hash3(s, 5, 6), v: hash3(s, 8, 1) });
  }
  return out;
}

// ---- radio: wabun Morse --------------------------------------------------------------------------------
// Japanese wabun code: ト (to) = ..-..   ラ (ra) = ...     Fuchida's radioman Mizuki keyed "to" repeatedly at 07:49
// (totsugeki: charge) and "to ra" three times at 07:53 (surprise achieved).   research/chronology.md, warnings.md
export const WABUN = { to: '..-..', ra: '...' };
export const RADIO_EVENTS = [
  { id: 'to_to_to', t: T('07:49:00'), words: [['to'], ['to'], ['to'], ['to'], ['to'], ['to'], ['to'], ['to'], ['to']], gap: 5 },
  { id: 'tora_tora_tora', t: T('07:53:00'), words: [['to', 'ra'], ['to', 'ra'], ['to', 'ra'], null, ['to', 'ra'], ['to', 'ra'], ['to', 'ra']], gap: 7 },
];
/**
 * Key-down segments for a list of words (each a list of kana; null = a long pause).
 * Standard timing: dot 1 unit, dash 3, gap inside a character 1, between characters 3, between words `gap` units.
 * Returns { segs: [[start, length] ...] (s), dur, unit }.
 */
export function morseTimeline(words, wpm = 17, gap = 7) {
  const u = 1.2 / wpm, segs = [];
  let t = 0;
  for (let w = 0; w < words.length; w++) {
    const word = words[w];
    if (!word) { t += 14 * u; continue; }
    for (let c = 0; c < word.length; c++) {
      const code = WABUN[word[c]];
      for (let i = 0; i < code.length; i++) {
        const len = code[i] === '-' ? 3 * u : u;
        segs.push([t, len]);
        t += len + (i < code.length - 1 ? u : 0);
      }
      if (c < word.length - 1) t += 3 * u;
    }
    if (w < words.length - 1) t += gap * u;
  }
  return { segs, dur: t, unit: u };
}

// ---- eight bells (08:00, end of the morning watch) -------------------------------------------------------
export const BELLS_T = T('08:00:00');
/** Strike times (s) of n bells rung in pairs: ding-ding, pause, ding-ding ... */
export function bellTimes(n = 8) {
  const out = [];
  for (let i = 0; i < n; i++) out.push(Math.floor(i / 2) * 2.1 + (i % 2) * 0.62);
  return out;
}

// ---- aircraft engines ------------------------------------------------------------------------------------
// cyl: cylinders, rpm: crank rpm at cruise power, red: propeller reduction ratio, blades, n: engines.
// (ratios and rpm are typical service figures quoted from memory - see README "Reconstruction notes")
export const ENGINES = {
  a6m:  { cyl: 14, rpm: 2300, red: 0.6875, blades: 3, n: 1, gain: 0.9 },   // Nakajima Sakae 12
  b5n:  { cyl: 14, rpm: 2250, red: 0.6875, blades: 3, n: 1, gain: 1.0 },   // Sakae 11
  d3a:  { cyl: 14, rpm: 2300, red: 0.7, blades: 3, n: 1, gain: 1.0 },      // Mitsubishi Kinsei 44
  e13a: { cyl: 14, rpm: 2200, red: 0.7, blades: 3, n: 1, gain: 0.95 },     // Kinsei 43
  p40:  { cyl: 12, rpm: 2600, red: 0.5, blades: 3, n: 1, gain: 1.0, vee: true },  // Allison V-1710
  p36:  { cyl: 14, rpm: 2400, red: 0.5625, blades: 3, n: 1, gain: 1.0 },   // P&W R-1830
  f4f:  { cyl: 14, rpm: 2400, red: 0.5625, blades: 3, n: 1, gain: 1.0 },
  sbd:  { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 1, gain: 1.0 },    // Wright R-1820
  b17:  { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 4, gain: 1.5 },
  b17d: { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 4, gain: 1.5 },    // Wright R-1820-65 x 4
  b17e: { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 4, gain: 1.5 },    // Wright R-1820-65 x 4 (the eight arriving B-17Es)
  pby:  { cyl: 14, rpm: 2200, red: 0.5625, blades: 3, n: 2, gain: 1.25 },
  // types the plan has only on the ground (parked) - listed so any future flight of them has a voice
  b18:  { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 2, gain: 1.3 },    // B-18 Bolo: Wright R-1820 x 2
  a20:  { cyl: 14, rpm: 2300, red: 0.5625, blades: 3, n: 2, gain: 1.3 },   // A-20A: Wright R-2600 x 2
  j2f:  { cyl: 9, rpm: 2100, red: 0.5625, blades: 3, n: 1, gain: 1.0 },    // J2F Duck: Wright R-1820
  sb2u: { cyl: 14, rpm: 2400, red: 0.5625, blades: 3, n: 1, gain: 1.0 },   // SB2U Vindicator: P&W R-1535
  os2u: { cyl: 9, rpm: 2200, red: 0.6667, blades: 2, n: 1, gain: 0.85 },   // OS2U Kingfisher: P&W R-985
  soc:  { cyl: 9, rpm: 2200, red: 0.6667, blades: 2, n: 1, gain: 0.85 },   // SOC Seagull: P&W R-1340
  // the civil light aircraft (Piper Cub class: Continental A-65, a direct-drive flat four).  A four fires at about 75 Hz, below the
  // range the engine voice is built for (pa-audio-check: 100-320 Hz), so it is voiced as a six - the thin buzz is the blade pass
  civil: { cyl: 6, rpm: 2350, red: 1, blades: 2, n: 1, gain: 0.45 },
  cub:  { cyl: 6, rpm: 2350, red: 1, blades: 2, n: 1, gain: 0.45 },
  default: { cyl: 14, rpm: 2250, red: 0.6667, blades: 3, n: 1, gain: 1.0 },
};
const PHASE_POWER = { deck: 0.42, takeoff: 1.08, cruise: 0.92, attack: 1.04, egress: 1.0, landing: 0.68, crashing: 1.1, gone: 0 };
/**
 * Engine voice parameters for a flight: { exhaustHz (half crank order x cylinders / 2 pattern base), bladeHz, firingHz, power 0..1.1, gain, n }.
 * speed (m/s) nudges the rpm (a dive overspeeds the propeller: the classic rising howl).
 */
export function engineParams(type, phase = 'cruise', speed = 80, idHash = 0) {
  const e = ENGINES[type] || ENGINES.default;
  const power = PHASE_POWER[phase] != null ? PHASE_POWER[phase] : 0.92;
  const over = 1 + clamp((speed - 95) / 600, -0.05, 0.14);              // prop driven faster in a dive
  const rpm = e.rpm * (0.55 + 0.45 * Math.min(1, power)) * over * (0.985 + 0.03 * hash3(idHash, 3, 7));
  const crank = rpm / 60;
  return { halfOrder: crank / 2, firingHz: (crank * e.cyl) / 2, bladeHz: crank * e.red * e.blades, power, gain: e.gain * (0.35 + 0.65 * Math.min(1.1, power)), n: e.n, cyl: e.cyl, vee: !!e.vee };
}

// ---- staggered nearest-neighbour scan ----------------------------------------------------------------------
/**
 * Keeps approximate distances from the listener to a large set of moving things by re-evaluating only a slice per
 * frame; `top(k)` returns the k nearest from the cache.  reset() + step(.., Infinity) does a full pass (after a seek).
 */
export class NearScan {
  constructor(posFn, activeFn) { this.posFn = posFn; this.activeFn = activeFn; this.items = []; this.d = new Float32Array(0); this.i = 0; this._p = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } }; this._top = []; }
  setItems(items) { if (items === this.items && this.d.length === items.length) return; this.items = items; this.d = new Float32Array(items.length).fill(Infinity); this.i = 0; }
  reset() { this.d.fill(Infinity); this.i = 0; }
  step(t, lx, ly, lz, budget, vec) {
    const n = this.items.length;
    if (!n) return;
    const m = Math.min(n, budget), p = vec || this._p;
    for (let k = 0; k < m; k++) {
      const i = this.i; this.i = (i + 1) % n;
      const it = this.items[i];
      if (this.activeFn && !this.activeFn(it, t)) { this.d[i] = Infinity; continue; }
      const q = this.posFn(it, t, p) || p;
      const dx = q.x - lx, dy = q.y - ly, dz = q.z - lz;
      this.d[i] = Math.sqrt(dx * dx + dy * dy + dz * dz);
    }
  }
  /** k nearest within maxDist -> array of indices into items (nearest first; reuses one array). */
  top(k, maxDist = Infinity) {
    const d = this.d, out = this._top; out.length = 0;
    for (let i = 0; i < d.length; i++) {
      const di = d[i];
      if (!(di < maxDist)) continue;
      if (out.length < k) { out.push(i); for (let j = out.length - 1; j > 0 && d[out[j]] < d[out[j - 1]]; j--) { const s = out[j]; out[j] = out[j - 1]; out[j - 1] = s; } }
      else if (di < d[out[k - 1]]) { out[k - 1] = i; for (let j = k - 1; j > 0 && d[out[j]] < d[out[j - 1]]; j--) { const s = out[j]; out[j] = out[j - 1]; out[j - 1] = s; } }
    }
    return out;
  }
  /** Sum of w(d) over everything within maxDist (formation drone level). */
  weight(maxDist, d0) { let s = 0; const d = this.d; for (let i = 0; i < d.length; i++) if (d[i] < maxDist) s += 1 / (1 + (d[i] / d0) * (d[i] / d0)); return s; }
}

// ---- ambience ------------------------------------------------------------------------------------------------
/**
 * Ambience mix from where the listener is.  agl = metres above the surface below, water = over water, shore = metres to
 * the nearest land (approx.), speed = listener speed m/s, wind = wind speed m/s.
 * -> { wash (open-sea wash), lap (harbor lapping), wind (level), windHz (band centre), rush (slipstream) }
 */
export function ambienceMix(agl, water, shore, speed, wind = 5) {
  const low = 1 - clamp((agl - 20) / 380, 0, 1);              // 1 near the surface, 0 above 400 m
  const open = clamp((shore - 300) / 2500, 0, 1);            // 0 in the harbor / near shore, 1 well out to sea
  const high = clamp((agl - 150) / 1800, 0, 1);
  return {
    wash: water ? low * (0.25 + 0.75 * open) * 0.55 : low * 0.04,
    lap: water ? low * low * (1 - open) * 0.5 : low * 0.1 * (1 - clamp(shore / 400, 0, 1)),
    wind: 0.1 + 0.022 * wind + 0.32 * high + 0.1 * open * low,
    windHz: 260 + 520 * high + 6 * Math.min(speed, 150),
    rush: clamp((speed - 15) / 110, 0, 1) * 0.55,
  };
}

// ---- music ----------------------------------------------------------------------------------------------------
// Original score, generated bar by bar from a hash of (cue, bar): the same film time always gives the same notes.
// Note = { inst: 'pad'|'horn'|'bass'|'bell'|'breath'|'drum'|'tick', midi, beat (0-based, fractional), len (beats), vel 0..1 }
export const CUES = {
  dawn:    { bpm: 46, beats: 4, level: 0.8 },
  fleet:   { bpm: 58, beats: 4, level: 0.9 },
  tension: { bpm: 72, beats: 4, level: 0.85 },
  attack:  { bpm: 126, beats: 4, level: 0.8 },
  elegy:   { bpm: 48, beats: 4, level: 0.95 },
  silence: { bpm: 60, beats: 4, level: 0 },
};
export const CUE_NAMES = Object.keys(CUES);
const DAWN_CH = [[50, 57, 64, 66], [43, 55, 62, 66], [47, 54, 62, 66], [45, 57, 61, 64]];             // Dadd9, Gmaj7, Bm, A
const DAWN_MEL = [62, 64, 66, 69, 71, 74, 76];                                                           // D major pentatonic
const IN_SCALE = [62, 63, 67, 69, 70, 74, 75];                                                           // in-sen on D: D Eb G A Bb
const ATTACK_OST = [38, 38, 41, 38, 39, 38, 36, 38, 38, 38, 41, 38, 43, 41, 39, 36];
const ATTACK_CH = [[50, 53, 57], [50, 53, 58], [50, 55, 58], [49, 52, 57]];                             // Dm, Bb/D, Gm/D, A/C#
const ELEGY_CH = [[38, 50, 57, 62, 65], [34, 46, 53, 62, 65], [41, 53, 57, 60, 65], [36, 48, 55, 60, 64], [43, 55, 58, 62, 67], [45, 57, 62, 65], [45, 52, 57, 61, 64], [38, 50, 57, 62, 65]];
const ELEGY_MEL = [[[69, 0, 2], [74, 2, 2]], [[74, 0, 3], [70, 3, 1]], [[72, 0, 2], [69, 2, 2]], [[67, 0, 1.5], [64, 1.5, 2.5]], [[67, 0, 2], [70, 2, 2]], [[69, 0, 3], [65, 3, 1]], [[64, 0, 4]], [[62, 0, 4]]];

/** Notes of one bar of a cue (pure, deterministic). */
export function cueBar(cue, bar) {
  const n = [], h = (k) => hash3(bar, hashString(cue) & 0xffff, k), B = ((bar % 1e6) + 1e6) % 1e6;
  const add = (inst, midi, beat, len, vel) => n.push({ inst, midi, beat, len, vel });
  switch (cue) {
    case 'dawn': {
      if (B % 2 === 0) { const ch = DAWN_CH[(B / 2) % 4]; ch.forEach((m, i) => add('pad', m, i * 0.12, 8.6, 0.42 - i * 0.03)); add('bass', ch[0] - 12, 0, 8, 0.3); }
      if (B % 2 === 1 || h(1) < 0.3) { const a = Math.floor(h(2) * 5); add('horn', DAWN_MEL[a], 0.5, 2.2, 0.34); if (h(3) < 0.7) add('horn', DAWN_MEL[a + 1 + (h(4) < 0.4 ? 1 : 0)], 2.7, 1.3 + 2 * h(5), 0.3); }
      if (h(6) < 0.35) add('bell', DAWN_MEL[2 + Math.floor(h(7) * 5)] + 12, 1 + Math.floor(h(8) * 3), 3, 0.2);
      break;
    }
    case 'fleet': {
      add('drum', 38, 0, 1, 0.8); if (B % 2 === 1) add('drum', 38, 2.5, 1, 0.42);
      if (B % 2 === 0) { add('bass', 26, 0, 8, 0.5); add('bass', 33, 0, 8, 0.28); }
      if (B % 4 === 0) { add('pad', 50, 0, 15, 0.3); add('pad', 57, 0.3, 15, 0.26); }
      if (B % 4 !== 3) { let a = Math.floor(h(1) * 4), beat = h(2) < 0.5 ? 0 : 1; const cnt = 2 + (h(3) < 0.45 ? 1 : 0);
        for (let i = 0; i < cnt; i++) { const len = i === cnt - 1 ? 2.2 : 0.75 + 0.5 * Math.floor(h(10 + i) * 2); add('breath', IN_SCALE[a], beat, len, 0.36); beat += len; a = clamp(a + (h(20 + i) < 0.6 ? 1 : -1) * (1 + Math.floor(h(30 + i) * 2)), 0, 6); } }
      break;
    }
    case 'tension': {
      for (let b = 0; b < 4; b++) { add('tick', 80, b, 0.2, 0.34); add('tick', 76, b + 0.5, 0.2, 0.15); }
      const swell = 0.22 + 0.2 * ((B % 8) / 7);
      if (B % 2 === 0) { const hi = (B / 2) % 2 === 0 ? [74, 75] : [69, 70]; hi.forEach((m) => add('pad', m, 0, 8.4, swell)); add('pad', 50, 0, 8.4, 0.2); }
      add('bass', 26, 0, 1.6, 0.4 + 0.25 * ((B % 8) / 7)); add('bass', 26, 2, 1.6, 0.3 + 0.25 * ((B % 8) / 7));
      if (B % 4 === 3) add('drum', 36, 3, 1, 0.6);
      break;
    }
    case 'attack': {
      for (let i = 0; i < 8; i++) add('bass', ATTACK_OST[(B % 2) * 8 + i], i * 0.5, 0.42, i % 4 === 0 ? 0.6 : 0.44);
      add('drum', 36, 0, 1, 0.85); add('drum', 36, 2.5, 1, 0.5); if (B % 4 === 3) add('drum', 36, 3.5, 1, 0.6);
      if (B % 2 === 0) { ATTACK_CH[(B / 2) % 4].forEach((m) => add('pad', m, 0, 8.2, 0.3)); }
      if (B % 4 === 2) add('horn', [69, 65, 74, 68][(B >> 2) % 4], 0, 6, 0.36);
      break;
    }
    case 'elegy': {
      const k = B % 8;
      ELEGY_CH[k].forEach((m, i) => add('pad', m, i * 0.1, 4.6, i === 0 ? 0.34 : 0.3));
      for (const m of ELEGY_MEL[k]) add('horn', m[0], m[1], m[2], 0.4);
      if (k === 0) add('bell', 86, 0, 4, 0.2); if (k === 4) add('bell', 82, 2, 4, 0.16);
      break;
    }
    default: break;   // silence
  }
  return n;
}
export const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);

// ---- narration ---------------------------------------------------------------------------------------------------
/** Web Speech rate (0.8 .. 1.4) that fits `text` into `window` seconds; about 2.6 words/s at rate 1. */
export function fitSpeechRate(text, window, playbackRate = 1) {
  const words = String(text || '').trim().split(/\s+/).filter(Boolean).length;
  const commas = (String(text).match(/[,;:.!?—-]/g) || []).length;
  const natural = words / 2.6 + commas * 0.18 + 0.25;
  if (!(window > 0.3)) return 1;
  return clamp((natural / Math.max(0.5, window - 0.25)) * playbackRate, 0.8, 1.4);
}
const VOICE_PREF = [/natural.*(guy|davis|ryan|christopher|eric|brian|andrew)/i, /google uk english male/i, /\b(daniel|alex|oliver|arthur)\b/i, /natural/i, /google us english/i, /(david|mark|george|james|tom|fred|aaron)\b/i, /google/i, /(samantha|karen|zira|hazel|susan)/i];
/** Deterministic choice of the best English voice from speechSynthesis.getVoices()-like objects (null if none). */
export function pickVoice(voices) {
  let best = null, bestScore = -1;
  for (const v of voices || []) {
    const lang = String(v.lang || '').replace('_', '-').toLowerCase();
    if (!lang.startsWith('en')) continue;
    let s = lang === 'en-us' ? 30 : lang === 'en-gb' ? 28 : 20;
    const name = String(v.name || '');
    for (let i = 0; i < VOICE_PREF.length; i++) if (VOICE_PREF[i].test(name)) { s += 100 - i * 10; break; }
    if (v.localService) s += 3;
    if (best === null || s > bestScore || (s === bestScore && name < String(best.name))) { best = v; bestScore = s; }
  }
  return best;
}
