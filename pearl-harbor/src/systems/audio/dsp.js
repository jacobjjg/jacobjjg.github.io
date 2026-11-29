// Offline sound design in plain JS: every one-shot and loop of the soundtrack is synthesised into a
// Float32Array (mono, SR Hz) from seeded noise, sine sweeps, damped modes and biquad filters.
// No AudioContext needed - deterministic, identical in the browser and in node (tools/pa-audio-check.mjs).
import { rng } from '../../core/math.js';

export const SR = 32000;
const TAU = Math.PI * 2;

// ---- building blocks -------------------------------------------------------------------------------------
const buf = (sec) => new Float32Array(Math.max(1, Math.round(sec * SR)));
function white(n, r) { const o = new Float32Array(n); for (let i = 0; i < n; i++) o[i] = r() * 2 - 1; return o; }
function brown(n, r) { const o = new Float32Array(n); let y = 0; for (let i = 0; i < n; i++) { y = (y + 0.035 * (r() * 2 - 1)) * 0.9985; o[i] = y * 9; } return o; }

/** RBJ biquad over an array, in place.  type 'lp' | 'hp' | 'bp'.  f may be a number or (i) => Hz (updated every 32 samples). */
function biquad(x, type, f, q = 0.707) {
  let b0 = 0, b1 = 0, b2 = 0, a1 = 0, a2 = 0, x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  const set = (hz) => {
    const w = TAU * Math.min(Math.max(hz, 8), SR * 0.47) / SR, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al;
    if (type === 'lp') { b0 = (1 - c) / 2 / a0; b1 = (1 - c) / a0; b2 = b0; }
    else if (type === 'hp') { b0 = (1 + c) / 2 / a0; b1 = -(1 + c) / a0; b2 = b0; }
    else { b0 = al / a0; b1 = 0; b2 = -al / a0; }
    a1 = (-2 * c) / a0; a2 = (1 - al) / a0;
  };
  const dyn = typeof f === 'function';
  set(dyn ? f(0) : f);
  for (let i = 0; i < x.length; i++) {
    if (dyn && (i & 31) === 0) set(f(i));
    const xi = x[i], y = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    x2 = x1; x1 = xi; y2 = y1; y1 = y; x[i] = y;
  }
  return x;
}
/** dst += src * gain, starting at `at` seconds. */
function mix(dst, src, gain = 1, at = 0) {
  const o = Math.round(at * SR), n = Math.min(src.length, dst.length - o);
  for (let i = Math.max(0, -o); i < n; i++) dst[o + i] += src[i] * gain;
  return dst;
}
/** multiply by an envelope fn(tSeconds). */
function env(x, fn) { for (let i = 0; i < x.length; i++) x[i] *= fn(i / SR); return x; }
const adExp = (attack, tau) => (t) => (t < attack ? t / attack : Math.exp(-(t - attack) / tau));
/** exponential sine sweep f0 -> f1 with time constant tauF. */
function sweep(sec, f0, f1, tauF) {
  const o = buf(sec); let ph = 0;
  for (let i = 0; i < o.length; i++) { const f = f1 + (f0 - f1) * Math.exp(-(i / SR) / tauF); ph += TAU * f / SR; o[i] = Math.sin(ph); }
  return o;
}
/** sparse clicks: debris, droplets, crackle.  rate(t) events/s; nz 0 = pure tone bursts (droplets) .. 1 = noise bursts (snaps). */
function patter(sec, r, rate, fLo, fHi, decay = 0.004, nz = 0.5) {
  const o = buf(sec);
  let t = 0;
  for (;;) {
    const rt = Math.max(0.05, rate(t));
    t += -Math.log(1 - r() * 0.999) / rt;
    if (t >= sec - 0.05) break;
    const f = fLo * Math.pow(fHi / fLo, r()), a = 0.25 + 0.75 * r() * r(), tau = decay * SR * (0.5 + 1.5 * r()), n = Math.round(tau * 6), o0 = Math.round(t * SR), ph = r() * TAU;
    for (let i = 0; i < n && o0 + i < o.length; i++) o[o0 + i] += a * Math.exp(-i / tau) * ((1 - nz) * Math.sin(ph + TAU * f * i / SR) + nz * (r() * 2 - 1) * (0.5 + 0.5 * Math.sin(TAU * f * i / SR)));
  }
  return o;
}
/** remove DC / subsonics, soft-clip, normalise to `peak`, fade the ends. */
function finish(x, peak = 0.9, fadeOut = 0.08, drive = 1.6) {
  biquad(x, 'hp', 22);
  let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i]));
  const g = m > 0 ? drive / m : 1, norm = peak / Math.tanh(drive);
  for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g) * norm;
  const nf = Math.min(x.length, Math.round(fadeOut * SR)), ni = Math.min(x.length, 48);
  for (let i = 0; i < nf; i++) x[x.length - 1 - i] *= i / nf;
  for (let i = 0; i < ni; i++) x[i] *= i / ni;
  return x;
}
/** make a loop seamless: cross-fade the tail (xf seconds, rendered past the loop length) into the head. */
function loopify(x, sec, xf = 0.25) {
  const n = Math.round(sec * SR), nx = Math.min(Math.round(xf * SR), x.length - n), o = x.slice(0, n);
  for (let i = 0; i < nx; i++) { const k = i / nx; o[i] = o[i] * Math.sqrt(k) + x[n + i] * Math.sqrt(1 - k); }
  return o;
}
function peakNorm(x, peak) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); if (m > 0) for (let i = 0; i < x.length; i++) x[i] *= peak / m; return x; }

// ---- explosions ---------------------------------------------------------------------------------------------
// o: dur; crack {g, tau, hp}; thump {g, f0, f1, tauF, tau}; rumble {g, hz, tau, attack}; body [[hz, tau, g]..];
//    hiss {g, lo, hi, at, rise, tau}; debris {g, at, dur, rate, lo, hi}; second {at, g}; echoes [[at, g, lpHz]..]
function explosion(o, seed) {
  const r = rng(seed), out = buf(o.dur), core = buf(Math.min(o.dur, 6));
  if (o.crack) {
    const c = white(Math.round(SR * Math.min(1.2, o.crack.tau * 9)), r);
    biquad(c, 'hp', o.crack.hp || 500); biquad(c, 'lp', o.crack.lp || 9000);
    env(c, adExp(0.0008, o.crack.tau));
    mix(core, c, o.crack.g);
    core[0] += 0.5 * o.crack.g; core[1] -= 0.3 * o.crack.g;       // the shock front itself
  }
  if (o.thump) {
    const t = sweep(Math.min(core.length / SR, o.thump.tau * 7), o.thump.f0, o.thump.f1, o.thump.tauF);
    env(t, adExp(0.004, o.thump.tau));
    for (let i = 0; i < t.length; i++) t[i] = Math.tanh(t[i] * 1.8) * 0.75;   // a little saturation: audible on small speakers
    mix(core, t, o.thump.g);
  }
  if (o.body) for (const [hz, tau, g] of o.body) {
    const m = buf(Math.min(core.length / SR, tau * 6)), ph = r() * TAU, f = hz * (0.97 + 0.06 * r());
    for (let i = 0; i < m.length; i++) m[i] = Math.sin(ph + TAU * f * i / SR) * Math.exp(-i / (tau * SR));
    env(m, (t) => Math.min(1, t / 0.003));
    mix(core, m, g, 0.004);
  }
  if (o.rumble) {
    const rb = brown(Math.round(SR * Math.min(core.length / SR, o.rumble.tau * 6)), r);
    biquad(rb, 'lp', o.rumble.hz, 0.6);
    const wob = [r() * 6, r() * 6, 2.2 + r(), 5.1 + 2 * r()];
    env(rb, (t) => (t < o.rumble.attack ? t / o.rumble.attack : Math.exp(-(t - o.rumble.attack) / o.rumble.tau)) * (0.7 + 0.2 * Math.sin(wob[0] + t * wob[2]) + 0.1 * Math.sin(wob[1] + t * wob[3])));
    mix(core, rb, o.rumble.g);
  }
  mix(out, core);
  if (o.second) mix(out, core, o.second.g, o.second.at);
  if (o.echoes) for (const [at, g, lp] of o.echoes) {            // returns from the hills, each duller and later
    const e = core.slice(); biquad(e, 'lp', lp, 0.6); mix(out, e, g, at);
  }
  if (o.hiss) {
    const h = white(Math.round(SR * (o.hiss.rise + o.hiss.tau * 5)), r);
    biquad(h, 'bp', (i) => o.hiss.lo + (o.hiss.hi - o.hiss.lo) * Math.min(1, i / (SR * (o.hiss.rise + o.hiss.tau))), 0.7);
    env(h, (t) => (t < o.hiss.rise ? Math.pow(t / o.hiss.rise, 1.5) : Math.exp(-(t - o.hiss.rise) / o.hiss.tau)));
    mix(out, h, o.hiss.g, o.hiss.at);
  }
  if (o.debris) {
    const d = patter(o.debris.dur, r, (t) => o.debris.rate * Math.exp(-t / (o.debris.dur * 0.4)), o.debris.lo, o.debris.hi, o.debris.decay || 0.004, o.debris.nz != null ? o.debris.nz : 0.5);
    mix(out, d, o.debris.g, o.debris.at);
  }
  return finish(out, o.peak || 0.9, 0.25);
}

const EXPLOSIONS = {
  // 250 kg bomb on a ship: steel-plate crack, hollow hull modes, short heavy thump, a roll that dies in 2-3 s
  bomb_ship_s: { dur: 4.0, crack: { g: 0.9, tau: 0.035, hp: 700 }, thump: { g: 1.0, f0: 95, f1: 38, tauF: 0.09, tau: 0.22 }, body: [[210, 0.22, 0.25], [342, 0.16, 0.18], [515, 0.1, 0.12]], rumble: { g: 0.7, hz: 190, tau: 0.75, attack: 0.03 }, debris: { g: 0.12, at: 0.5, dur: 2.4, rate: 40, lo: 900, hi: 5000 } },
  // 800 kg armour-piercing bomb: deeper, longer, a muffled inner detonation after the strike
  bomb_ship_l: { dur: 5.5, crack: { g: 0.75, tau: 0.05, hp: 500 }, thump: { g: 1.15, f0: 78, f1: 30, tauF: 0.12, tau: 0.34 }, body: [[150, 0.35, 0.3], [236, 0.25, 0.2], [401, 0.14, 0.12]], rumble: { g: 0.9, hz: 150, tau: 1.1, attack: 0.04 }, second: { at: 0.11, g: 0.55 }, debris: { g: 0.12, at: 0.7, dur: 3.2, rate: 45, lo: 700, hi: 4500 } },
  // bomb on an apron / hangar: dry crack, earth thump, falling dirt and fragments
  bomb_ground_s: { dur: 4.2, crack: { g: 1.0, tau: 0.04, hp: 400 }, thump: { g: 0.95, f0: 110, f1: 42, tauF: 0.07, tau: 0.2 }, rumble: { g: 0.75, hz: 240, tau: 0.7, attack: 0.02 }, hiss: { g: 0.2, lo: 1500, hi: 700, at: 0.15, rise: 0.25, tau: 0.6 }, debris: { g: 0.2, at: 0.45, dur: 3.0, rate: 70, lo: 500, hi: 3500, decay: 0.006 } },
  bomb_ground_l: { dur: 5.5, crack: { g: 0.9, tau: 0.055, hp: 300 }, thump: { g: 1.1, f0: 85, f1: 32, tauF: 0.1, tau: 0.32 }, rumble: { g: 0.95, hz: 180, tau: 1.0, attack: 0.03 }, hiss: { g: 0.22, lo: 1200, hi: 500, at: 0.2, rise: 0.35, tau: 0.9 }, debris: { g: 0.2, at: 0.6, dur: 4.0, rate: 80, lo: 400, hi: 3000, decay: 0.007 } },
  // bomb in the water (near miss): dull underwater thud, the column hissing up, then the fall-back
  bomb_water: { dur: 5.5, crack: { g: 0.25, tau: 0.03, hp: 300, lp: 2500 }, thump: { g: 1.0, f0: 70, f1: 34, tauF: 0.1, tau: 0.25 }, rumble: { g: 0.5, hz: 120, tau: 0.6, attack: 0.03 }, hiss: { g: 0.55, lo: 900, hi: 3800, at: 0.12, rise: 0.7, tau: 1.0 }, debris: { g: 0.22, at: 1.6, dur: 3.4, rate: 160, lo: 1500, hi: 7000, decay: 0.002, nz: 0.15 } },
  // aerial torpedo: the heavy double blow through the hull (shock, then the gas bubble), a tall column
  torpedo: { dur: 7.0, crack: { g: 0.35, tau: 0.045, hp: 250, lp: 3000 }, thump: { g: 1.2, f0: 62, f1: 26, tauF: 0.14, tau: 0.42 }, body: [[96, 0.5, 0.3], [171, 0.3, 0.2], [262, 0.2, 0.1]], rumble: { g: 0.9, hz: 110, tau: 1.2, attack: 0.05 }, second: { at: 0.19, g: 0.7 }, hiss: { g: 0.5, lo: 700, hi: 3200, at: 0.25, rise: 1.0, tau: 1.3 }, debris: { g: 0.22, at: 2.4, dur: 4.2, rate: 190, lo: 1400, hi: 7000, decay: 0.002, nz: 0.15 } },
  // forward magazines (Arizona): a sharp first concussion, the far greater second ~0.4 s later, a roll that goes on for 12 s
  magazine: { dur: 15, crack: { g: 0.8, tau: 0.09, hp: 200 }, thump: { g: 1.3, f0: 58, f1: 21, tauF: 0.25, tau: 0.85 }, body: [[74, 0.8, 0.25], [123, 0.5, 0.15]], rumble: { g: 1.2, hz: 130, tau: 2.2, attack: 0.08 }, second: { at: 0.42, g: 1.5 },
    echoes: [[2.1, 0.55, 300], [3.6, 0.42, 220], [5.3, 0.34, 170], [7.4, 0.24, 130], [9.6, 0.15, 100]], debris: { g: 0.14, at: 2.5, dur: 9, rate: 60, lo: 400, hi: 4000, decay: 0.008 }, peak: 0.93 },
  // aircraft into the ground: tearing metal, then the fuel going up with a soft whoomp
  crash: { dur: 4.5, crack: { g: 0.7, tau: 0.07, hp: 600 }, thump: { g: 0.7, f0: 120, f1: 50, tauF: 0.08, tau: 0.16 }, body: [[430, 0.09, 0.2], [690, 0.07, 0.15], [1130, 0.05, 0.12]], rumble: { g: 0.9, hz: 260, tau: 0.9, attack: 0.22 }, debris: { g: 0.3, at: 0.02, dur: 1.6, rate: 120, lo: 600, hi: 5000, decay: 0.006 } },
  crash_water: { dur: 4.5, crack: { g: 0.5, tau: 0.05, hp: 500, lp: 5000 }, thump: { g: 0.8, f0: 90, f1: 40, tauF: 0.08, tau: 0.2 }, rumble: { g: 0.4, hz: 150, tau: 0.5, attack: 0.03 }, hiss: { g: 0.6, lo: 1000, hi: 4200, at: 0.05, rise: 0.45, tau: 0.8 }, debris: { g: 0.2, at: 1.0, dur: 3.0, rate: 150, lo: 1500, hi: 7000, decay: 0.002, nz: 0.15 } },
  depth_charge: { dur: 6.0, thump: { g: 1.2, f0: 55, f1: 24, tauF: 0.16, tau: 0.45 }, rumble: { g: 0.8, hz: 90, tau: 1.0, attack: 0.06 }, hiss: { g: 0.5, lo: 600, hi: 3000, at: 0.7, rise: 0.9, tau: 1.1 }, debris: { g: 0.18, at: 2.6, dur: 3.2, rate: 170, lo: 1400, hi: 6500, decay: 0.002, nz: 0.15 } },
  shell_splash: { dur: 2.6, crack: { g: 0.3, tau: 0.02, hp: 800, lp: 5000 }, thump: { g: 0.5, f0: 140, f1: 70, tauF: 0.05, tau: 0.08 }, hiss: { g: 0.8, lo: 1500, hi: 4500, at: 0.02, rise: 0.25, tau: 0.45 }, debris: { g: 0.25, at: 0.6, dur: 1.8, rate: 140, lo: 1800, hi: 7500, decay: 0.002, nz: 0.15 } },
  // 5-inch / 3-inch AA gun report: hard muzzle crack, chest thump, short slap-back
  gun_heavy: { dur: 2.2, crack: { g: 1.1, tau: 0.022, hp: 500 }, thump: { g: 0.9, f0: 150, f1: 55, tauF: 0.04, tau: 0.11 }, rumble: { g: 0.45, hz: 320, tau: 0.35, attack: 0.01 }, echoes: [[0.31, 0.16, 900]] },
  // a distant AA shell bursting / a far gun: a soft "pok"
  flak_pop: { dur: 1.2, crack: { g: 0.5, tau: 0.02, hp: 300, lp: 3000 }, thump: { g: 0.9, f0: 160, f1: 80, tauF: 0.03, tau: 0.07 }, rumble: { g: 0.35, hz: 260, tau: 0.25, attack: 0.01 } },
  rifle: { dur: 0.9, crack: { g: 1.0, tau: 0.012, hp: 900 }, thump: { g: 0.3, f0: 240, f1: 120, tauF: 0.02, tau: 0.03 }, rumble: { g: 0.2, hz: 600, tau: 0.15, attack: 0.005 } },
};

// ---- automatic weapons (seamless loops) -------------------------------------------------------------------------
function gunLoop(seed, sec, rps, o) {
  const r = rng(seed), x = buf(sec + 0.3), n = Math.round(sec * rps), per = sec / n;
  for (let k = 0; k < n + 2; k++) {
    const kk = k % n, jit = (hashK(seed, kk) - 0.5) * per * 0.07, at = k * per + jit, a = 0.85 + 0.3 * hashK(seed + 9, kk);
    const c = white(Math.round(SR * o.tau * 7), r); biquad(c, 'bp', o.hz * (0.95 + 0.1 * hashK(seed + 3, kk)), 0.8); env(c, adExp(0.0005, o.tau));
    mix(x, c, a * o.crack, at);
    const t = sweep(o.thumpTau * 6, o.f0, o.f0 * 0.55, o.thumpTau); env(t, adExp(0.001, o.thumpTau));
    mix(x, t, a * o.thump, at);
    if (o.clank) { const m = buf(0.03), cf = o.clank * (0.85 + 0.3 * hashK(seed + 5, kk)); for (let i = 0; i < m.length; i++) m[i] = Math.sin(TAU * cf * i / SR) * Math.exp(-i / (0.005 * SR)); mix(x, m, 0.06 * a, at + per * 0.45); }   // the action cycling
  }
  biquad(x, 'hp', 60);
  return peakNorm(softclip(loopify(x, sec, 0.3 - 0.02), 1.4), 0.85);
}
const hashK = (a, b) => { let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function softclip(x, drive) { let m = 0; for (let i = 0; i < x.length; i++) m = Math.max(m, Math.abs(x[i])); const g = m > 0 ? drive / m : 1; for (let i = 0; i < x.length; i++) x[i] = Math.tanh(x[i] * g); return x; }

// ---- beds and loops ---------------------------------------------------------------------------------------------
function noiseLoop(seed, sec, kind) {
  const r = rng(seed), n = Math.round((sec + 0.5) * SR), x = kind === 'brown' ? brown(n, r) : white(n, r);
  if (kind === 'brown') biquad(x, 'hp', 25);
  return peakNorm(loopify(x, sec, 0.45), 0.8);
}
function crackleLoop(seed, sec) {
  const r = rng(seed), x = patter(sec + 0.4, r, () => 34, 1200, 6500, 0.0012, 0.8);
  mix(x, patter(sec + 0.4, r, () => 3.5, 300, 1200, 0.006, 0.7), 1.6);          // the occasional heavier pop
  biquad(x, 'hp', 250);
  return peakNorm(softclip(loopify(x, sec, 0.3), 1.2), 0.8);
}
function lapLoop(seed, sec) {
  const r = rng(seed), x = buf(sec + 0.6);
  let t = 0.2;
  while (t < sec) {
    const len = 0.9 + 0.9 * r(), w = white(Math.round(len * SR), r), f0 = 380 + 300 * r(), f1 = 900 + 900 * r(), rise = 0.25 + 0.25 * r();
    biquad(w, 'bp', (i) => f0 + (f1 - f0) * Math.pow(i / w.length, 0.7), 0.9);
    env(w, (tt) => (tt < rise ? Math.pow(Math.sin((tt / rise) * Math.PI / 2), 2) : Math.pow(Math.max(0, 1 - (tt - rise) / (len - rise)), 2.2)));
    mix(x, w, 0.5 + 0.5 * r(), t);
    if (r() < 0.6) mix(x, patter(0.5, r, () => 30, 1500, 5000, 0.0015), 0.12, t + rise);   // a little slap and drip
    t += 0.9 + 1.5 * r();
  }
  return peakNorm(loopify(x, sec, 0.5), 0.7);
}

// ---- instruments ----------------------------------------------------------------------------------------------------
// ship's bell (about 30 cm, brass): inharmonic partials of a struck bell + the clapper's click
function bell(seed) {
  const r = rng(seed), x = buf(4.0), f = 810;
  const parts = [[0.5, 3.0, 0.18], [1.0, 2.2, 1.0], [1.183, 1.5, 0.55], [1.506, 1.1, 0.3], [2.0, 0.9, 0.5], [2.514, 0.55, 0.28], [2.662, 0.5, 0.2], [3.011, 0.4, 0.2], [4.166, 0.25, 0.12], [5.433, 0.16, 0.08]];
  for (const [ratio, tau, g] of parts) { const ph = r() * TAU, w = TAU * f * ratio / SR, beat = 1 + 0.0012 * (r() - 0.5);
    for (let i = 0; i < x.length; i++) x[i] += g * Math.exp(-i / (tau * SR)) * (Math.sin(ph + w * i) + 0.5 * Math.sin(ph * 1.7 + w * beat * i)); }
  const c = white(Math.round(0.012 * SR), r); biquad(c, 'hp', 2500); env(c, adExp(0.0003, 0.002)); mix(x, c, 1.5);
  return finish(x, 0.8, 0.5, 0.9);
}
// large low drum for the score
function drum(seed) {
  const r = rng(seed), x = buf(1.8), t = sweep(1.6, 92, 46, 0.06); env(t, adExp(0.003, 0.36)); mix(x, t, 1);
  const s = white(Math.round(0.25 * SR), r); biquad(s, 'lp', 900); env(s, adExp(0.001, 0.03)); mix(x, s, 0.5);
  const m = buf(1.2); for (let i = 0; i < m.length; i++) m[i] = Math.sin(TAU * 131 * i / SR) * Math.exp(-i / (0.18 * SR)); mix(x, m, 0.2);
  return finish(x, 0.85, 0.2, 1.2);
}
function tick(seed) {
  const r = rng(seed), x = buf(0.18), c = white(Math.round(0.02 * SR), r); biquad(c, 'bp', 2400, 3); env(c, adExp(0.0003, 0.004)); mix(x, c, 1);
  for (let i = 0; i < x.length; i++) x[i] += 0.4 * Math.sin(TAU * 1250 * i / SR) * Math.exp(-i / (0.012 * SR));
  return finish(x, 0.7, 0.02, 0.8);
}
// impulse response for the score's hall (stereo decorrelation comes from two seeds)
function hall(seed) {
  const r = rng(seed), x = white(Math.round(2.6 * SR), r);
  biquad(x, 'lp', (i) => 6000 * Math.exp(-i / (0.9 * SR)) + 900, 0.6);
  env(x, (t) => (t < 0.012 ? 0 : Math.exp(-(t - 0.012) / 0.55)));
  return peakNorm(x, 0.5);
}

// ---- catalogue ----------------------------------------------------------------------------------------------------------
/** name -> { loop: bool, make(): Float32Array }.  Everything the engine plays from a buffer. */
export const SOUNDS = {};
let _seed = 1000;
for (const k of Object.keys(EXPLOSIONS)) { const s = ++_seed * 7919; SOUNDS[k] = { loop: false, make: () => explosion(EXPLOSIONS[k], s) }; }
Object.assign(SOUNDS, {
  mg77_loop: { loop: true, make: () => gunLoop(4101, 1.0, 15, { hz: 2600, tau: 0.007, crack: 1.0, f0: 190, thumpTau: 0.012, thump: 0.6, clank: 3100 }) },
  cannon20_loop: { loop: true, make: () => gunLoop(4102, 0.94, 8.5, { hz: 1500, tau: 0.014, crack: 0.9, f0: 120, thumpTau: 0.03, thump: 1.0, clank: 1900 }) },
  mg50_loop: { loop: true, make: () => gunLoop(4103, 1.0, 9, { hz: 1900, tau: 0.011, crack: 1.0, f0: 150, thumpTau: 0.022, thump: 0.85, clank: 2300 }) },
  noise_white: { loop: true, make: () => noiseLoop(4201, 2.5, 'white') },
  noise_brown: { loop: true, make: () => noiseLoop(4202, 5.0, 'brown') },
  crackle_loop: { loop: true, make: () => crackleLoop(4203, 4.0) },
  lap_loop: { loop: true, make: () => lapLoop(4204, 9.0) },
  bell: { loop: false, make: () => bell(4301) },
  drum: { loop: false, make: () => drum(4302) },
  tick: { loop: false, make: () => tick(4303) },
  hall_l: { loop: false, make: () => hall(4401) },
  hall_r: { loop: false, make: () => hall(4402) },
});
export const SOUND_NAMES = Object.keys(SOUNDS);

const _cache = new Map();
/** Rendered samples of a sound (cached per page / process). */
export function renderSound(name) {
  let b = _cache.get(name);
  if (!b) { const s = SOUNDS[name]; if (!s) return null; b = s.make(); _cache.set(name, b); }
  return b;
}
/** Level statistics of a sample array: { peak, rms, dc, clipped, dur }. */
export function stats(x, sr = SR) {
  let peak = 0, sum = 0, sq = 0, clipped = 0;
  for (let i = 0; i < x.length; i++) { const v = x[i], a = Math.abs(v); if (a > peak) peak = a; if (a >= 0.999) clipped++; sum += v; sq += v * v; }
  return { peak, rms: Math.sqrt(sq / x.length), dc: sum / x.length, clipped, dur: x.length / sr };
}
