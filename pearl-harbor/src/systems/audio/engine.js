// The Web Audio graph: buses, limiter, pooled one-shot voices, sustained loops, engine voices, beds, radio.
// Works on an AudioContext or an OfflineAudioContext (dev/audio_bench.html renders through the same code).
//
//   source -> [lowpass (air)] -> gain -> StereoPanner -> bus gain -> duck gain -> master -> limiter -> fade -> out
//                                                        narration bus bypasses the duck gain
import { clamp } from '../../core/math.js';
import { BUSES, BEDS, DEFAULT_VOLUME, LIMITS, midiHz } from './logic.js';
import { SOUNDS, SOUND_NAMES, renderSound, SR } from './dsp.js';

const TC = 0.06;   // default smoothing time constant for per-frame parameter updates (s)

function resample(x, from, to) {
  if (from === to) return x;
  const n = Math.floor(x.length * to / from), o = new Float32Array(n), k = from / to;
  for (let i = 0; i < n; i++) { const p = i * k, i0 = Math.floor(p), f = p - i0; o[i] = x[i0] * (1 - f) + (x[Math.min(x.length - 1, i0 + 1)] || 0) * f; }
  return o;
}

export class AudioEngine {
  constructor(ctx) {
    this.ctx = ctx;
    this.offline = typeof ctx.startRendering === 'function';
    this.buffers = new Map();
    this.oneShots = [];        // active one-shot voices
    this.sustained = new Map(); // id -> looped voice (guns)
    this.musicNotes = 0;
    this.volume = { ...DEFAULT_VOLUME };
    this.dropped = 0;

    const g = (v = 1) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    this.out = g(0);                                   // fade (pause / start / mute)
    this.limiter = ctx.createDynamicsCompressor();
    this.limiter.threshold.value = -9; this.limiter.knee.value = 6; this.limiter.ratio.value = 12; this.limiter.attack.value = 0.003; this.limiter.release.value = 0.25;
    this.master = g(0.6);                              // headroom for the limiter's automatic make-up gain
    this.duck = g(1);
    this.live = g(1);                                  // diegetic gate (engines, weapons, explosions): closed in time-lapse / freeze
    this.dcBlock = ctx.createBiquadFilter(); this.dcBlock.type = 'highpass'; this.dcBlock.frequency.value = 18; this.dcBlock.Q.value = 0.5;   // the limiter rectifies asymmetric lows a little
    // brick wall after the limiter (its 3 ms attack lets the first millisecond of a blast through): linear to 0.7, saturating at 0.98
    this.clip = ctx.createWaveShaper();
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) { const x = (i / 1024 - 1) * 2, a = Math.abs(x); curve[i] = Math.sign(x) * (a <= 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }
    this.clip.curve = curve; this.clip.oversample = '2x';
    this.pre = g(0.5);                                  // the shaper's input range is -1..1: feed it x/2 against a curve defined over -2..2
    this.master.connect(this.dcBlock); this.dcBlock.connect(this.limiter); this.limiter.connect(this.pre); this.pre.connect(this.clip); this.clip.connect(this.out); this.out.connect(ctx.destination);
    this.duck.connect(this.master); this.live.connect(this.duck);
    this.bus = {};
    for (const b of BUSES) {
      this.bus[b] = g(this.volume[b]);
      this.bus[b].connect(b === 'narration' ? this.master : (b === 'engines' || b === 'weapons' || b === 'explosions') ? this.live : this.duck);
    }
  }

  get now() { return this.ctx.currentTime; }
  set(param, v, tc = TC) { param.setTargetAtTime(v, this.ctx.currentTime, tc); }

  /** Render (or fetch from the cache) every buffer.  `sync` = all at once (offline bench); otherwise yields between sounds. */
  async loadBuffers(sync = false) {
    for (const name of SOUND_NAMES) {
      if (this.buffers.has(name)) continue;
      const x = renderSound(name);
      const b = this.ctx.createBuffer(1, x.length, SR);
      b.getChannelData(0).set(x);
      this.buffers.set(name, b);
      if (!sync) await new Promise((r) => setTimeout(r, 0));
    }
    // the score's hall: stereo impulse response at the context rate (a ConvolverNode needs matching rates)
    const l = resample(renderSound('hall_l'), SR, this.ctx.sampleRate), r = resample(renderSound('hall_r'), SR, this.ctx.sampleRate);
    this.hallIR = this.ctx.createBuffer(2, l.length, this.ctx.sampleRate);
    this.hallIR.getChannelData(0).set(l); this.hallIR.getChannelData(1).set(r);
    this.ready = true;
  }

  setVolume(bus, v) { if (!(bus in this.volume)) return false; this.volume[bus] = clamp(+v || 0, 0, 2); if (this.bus[bus]) this.set(this.bus[bus].gain, this.volume[bus], 0.05); return true; }
  setDuck(v, tc = 0.15) { this.set(this.duck.gain, v, tc); }
  setLive(v) { if (v !== this._live) { this._live = v; this.set(this.live.gain, v, 0.12); } }
  /** Master fade: 0 = silent, 1 = full, over `sec` seconds. */
  fade(v, sec = 0.2) { const p = this.out.gain, t = this.ctx.currentTime; p.cancelScheduledValues(t); p.setTargetAtTime(v, t, Math.max(0.005, sec / 3)); this._fade = v; }

  get voiceCount() { return this.oneShots.length + this.sustained.size + this.musicNotes + (this.engineVoices ? this.engineVoices.filter((v) => v.id != null).length : 0) + (this.beds ? BEDS : 0); }

  // ---- one-shots ----------------------------------------------------------------------------------------
  /**
   * Play a buffer once.  o: { bus, gain, pan (-1..1), lowpass (Hz), rate, delay (s from now), offset (s into the buffer) }.
   * Returns the voice or null when the pool is full and this sound is quieter than everything playing.
   */
  playOneShot(name, o = {}) {
    const buffer = this.buffers.get(name);
    if (!buffer) return null;
    const ctx = this.ctx, gain = o.gain != null ? o.gain : 1;
    if (gain < 0.003) return null;
    if (this.oneShots.length >= LIMITS.oneShots) {
      let q = null;
      for (const v of this.oneShots) if (!q || v.level < q.level) q = v;
      if (!q || q.level >= gain) { this.dropped++; return null; }
      this._stopVoice(q, 0.04);
    }
    const src = ctx.createBufferSource(); src.buffer = buffer; src.playbackRate.value = o.rate || 1;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = clamp(o.lowpass || 20000, 120, 20000); lp.Q.value = 0.5;
    const g = ctx.createGain(); g.gain.value = gain;
    const pan = ctx.createStereoPanner(); pan.pan.value = clamp(o.pan || 0, -1, 1);
    src.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.bus[o.bus || 'explosions'] || this.bus.explosions);
    const when = ctx.currentTime + Math.max(0, o.delay || 0);
    const voice = { src, g, pan, level: gain, when, end: when + buffer.duration / (o.rate || 1), name, done: false };
    src.onended = () => { voice.done = true; const i = this.oneShots.indexOf(voice); if (i >= 0) this.oneShots.splice(i, 1); try { pan.disconnect(); } catch (e) { /* already gone */ } };
    src.start(when, Math.max(0, o.offset || 0));
    this.oneShots.push(voice);
    return voice;
  }
  _stopVoice(v, sec = 0.1) {
    const t = this.ctx.currentTime, i = this.oneShots.indexOf(v);
    if (i >= 0) this.oneShots.splice(i, 1);
    try {
      if (v.when > t) { v.src.onended = null; v.src.stop(); v.pan.disconnect(); }      // never started: just drop it
      else { v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, sec / 3); v.src.stop(t + sec); }
    } catch (e) { /* stopped already */ }
  }
  /** Seek / cut: nothing scheduled may fire late; what is sounding fades in `sec`. */
  cancelOneShots(sec = 0.15) { for (const v of this.oneShots.slice()) this._stopVoice(v, sec); this.oneShots.length = 0; }

  // ---- sustained loops (automatic weapons) ---------------------------------------------------------------
  /** Start or update a looping voice keyed by id.  o: { gain, pan, lowpass, rate, bus }. */
  sustain(id, name, o) {
    let v = this.sustained.get(id);
    const ctx = this.ctx;
    if (!v) {
      const buffer = this.buffers.get(name);
      if (!buffer || this.sustained.size >= LIMITS.guns) return null;
      const src = ctx.createBufferSource(); src.buffer = buffer; src.loop = true; src.playbackRate.value = o.rate || 1;
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 0.5; lp.frequency.value = clamp(o.lowpass || 20000, 120, 20000);
      const g = ctx.createGain(); g.gain.value = 0;
      const pan = ctx.createStereoPanner(); pan.pan.value = clamp(o.pan || 0, -1, 1);
      src.connect(lp); lp.connect(g); g.connect(pan); pan.connect(this.bus[o.bus || 'weapons']);
      src.start(ctx.currentTime, (id.length * 0.137) % buffer.duration);
      v = { src, lp, g, pan, seen: 0 };
      this.sustained.set(id, v);
    }
    v.seen = this._tick;
    this.set(v.g.gain, o.gain, 0.03); this.set(v.pan.pan, clamp(o.pan || 0, -1, 1)); this.set(v.lp.frequency, clamp(o.lowpass || 20000, 120, 20000));
    return v;
  }
  /** Call once per update after the sustain() calls: loops not refreshed this tick fade out and stop. */
  sweepSustained() {
    for (const [id, v] of this.sustained) if (v.seen !== this._tick) {
      const t = this.ctx.currentTime;
      v.g.gain.cancelScheduledValues(t); v.g.gain.setTargetAtTime(0, t, 0.025);
      try { v.src.stop(t + 0.15); } catch (e) { /* */ }
      v.src.onended = () => { try { v.pan.disconnect(); } catch (e) { /* */ } };
      this.sustained.delete(id);
    }
    this._tick = (this._tick || 0) + 1;
  }

  // ---- continuous sources -------------------------------------------------------------------------------------
  /** Build the engine voices and the beds (ambience, fire, formation drone, radio).  Call after loadBuffers(). */
  buildBeds() {
    const ctx = this.ctx, B = this.bus;
    const g = (v = 0) => { const n = ctx.createGain(); n.gain.value = v; return n; };
    const loop = (name, rate = 1) => { const s = ctx.createBufferSource(); s.buffer = this.buffers.get(name); s.loop = true; s.playbackRate.value = rate; s.start(); return s; };
    const filt = (type, hz, q = 0.7) => { const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = hz; f.Q.value = q; return f; };
    const lfo = (hz, depth, target) => { const o = ctx.createOscillator(); o.frequency.value = hz; const d = g(depth); o.connect(d); d.connect(target); o.start(); return o; };
    const white = loop('noise_white'), brown = loop('noise_brown');

    // periodic waves: propeller (blade-pass fundamental, falling harmonics) and exhaust (half-order comb, lumpy)
    const mk = (amps) => { const re = new Float32Array(amps.length + 1), im = new Float32Array(amps.length + 1); for (let i = 0; i < amps.length; i++) im[i + 1] = amps[i]; return ctx.createPeriodicWave(re, im, { disableNormalization: false }); };
    this.waveProp = mk([1, 0.62, 0.4, 0.27, 0.17, 0.11, 0.07, 0.045, 0.03, 0.02]);
    // exhaust: fundamental = crank half order; energy at the firing order (harmonic = cyl) and its multiples,
    // weaker uneven half orders in between give the radial its loping, slightly ragged throb
    const exh = (cyl, rough) => { const a = []; for (let h = 1; h <= 3 * cyl + 2; h++) { const m = h % cyl === 0 ? 1 / (h / cyl) : 0; const side = (h % cyl === 1 || h % cyl === cyl - 1) ? 0.22 / Math.ceil(h / cyl) : 0; const low = h <= 6 ? rough * [0.5, 0.75, 0.3, 0.55, 0.2, 0.3][h - 1] : rough * 0.08 * ((h * 7) % 5) / 4; a.push(m + side + low); } return mk(a); };
    this.waveExh = { 14: exh(14, 0.5), 9: exh(9, 0.65), 12: exh(12, 0.18) };

    // ---- engine voices ----
    this.engineVoices = [];
    for (let i = 0; i < LIMITS.engines; i++) {
      const prop = ctx.createOscillator(); prop.setPeriodicWave(this.waveProp); prop.frequency.value = 72;
      const ex = ctx.createOscillator(); ex.setPeriodicWave(this.waveExh[14]); ex.frequency.value = 18;
      const gp = g(0.5), ge = g(0.5), rasp = g(0), raspBP = filt('bandpass', 900, 0.6), raspDC = g(0.25), sum = g(1), lp = filt('lowpass', 12000, 0.5), vg = g(0), pan = ctx.createStereoPanner();
      const n = ctx.createBufferSource(); n.buffer = this.buffers.get('noise_white'); n.loop = true; n.start(0, (i * 0.31) % 2);
      prop.connect(gp); gp.connect(sum); ex.connect(ge); ge.connect(sum);
      n.connect(rasp); ex.connect(rasp.gain); n.connect(raspDC); raspDC.connect(raspBP); rasp.connect(raspBP); raspBP.connect(sum);   // noise amplitude-modulated by the exhaust pulses
      sum.connect(lp); lp.connect(vg); vg.connect(pan); pan.connect(B.engines);
      prop.start(); ex.start();
      this.engineVoices.push({ prop, ex, gp, ge, raspBP, lp, vg, pan, noise: n, id: null, cyl: 14, level: 0 });
    }
    // ---- formation drone: three slightly detuned pairs -> slow beating, the sound of a large formation far off ----
    const dr = (this.drone = { g: g(0), lp: filt('lowpass', 520, 0.5), oscs: [] });
    [70.5, 71.3, 73.1, 74.0, 141.9, 147.4].forEach((hz, i) => { const o = ctx.createOscillator(); o.setPeriodicWave(this.waveProp); o.frequency.value = hz; const og = g(i < 4 ? 0.22 : 0.1); o.connect(og); og.connect(dr.lp); o.start(); dr.oscs.push(o); });
    const dn = g(0.5), dbp = filt('bandpass', 240, 0.5); brown.connect(dn); dn.connect(dbp); dbp.connect(dr.lp);
    dr.lp.connect(dr.g); dr.g.connect(B.engines);

    // ---- ambience: wind (band-passed noise, centre follows height / speed), sea wash (slow swell), harbor lapping ----
    const a = (this.amb = { wind: g(0), windBP: filt('bandpass', 300, 0.45), wash: g(0), washSwell: g(0.6), washLP: filt('lowpass', 520, 0.5), washHiss: filt('bandpass', 2600, 0.5), washHissG: g(0.1), lap: g(0), lapSrc: loop('lap_loop'), rush: g(0), rushHP: filt('highpass', 500, 0.5) });
    white.connect(a.windBP); a.windBP.connect(a.wind); a.wind.connect(B.ambience);
    lfo(0.07, 60, a.windBP.frequency); lfo(0.13, 0.12, a.wind.gain);                                  // gusts
    brown.connect(a.washLP); white.connect(a.washHiss); a.washHiss.connect(a.washHissG); a.washHissG.connect(a.washSwell); a.washLP.connect(a.washSwell); a.washSwell.connect(a.wash); a.wash.connect(B.ambience);
    lfo(0.11, 0.3, a.washSwell.gain); lfo(0.043, 0.15, a.washSwell.gain);                             // the swell coming and going
    a.lapSrc.connect(a.lap); a.lap.connect(B.ambience);
    white.connect(a.rushHP); a.rushHP.connect(a.rush); a.rush.connect(B.ambience);                    // slipstream when the camera flies

    // ---- fire: roar (low noise with flutter) + crackle ----
    const f = (this.fire = { roar: g(0), roarLP: filt('lowpass', 340, 0.6), crackle: g(0), crackleSrc: loop('crackle_loop'), crackleHP: filt('highpass', 700, 0.5), pan: ctx.createStereoPanner() });
    brown.connect(f.roarLP); f.roarLP.connect(f.roar); f.roar.connect(f.pan);
    lfo(5.3, 60, f.roarLP.frequency); lfo(0.9, 40, f.roarLP.frequency);
    f.crackleSrc.connect(f.crackleHP); f.crackleHP.connect(f.crackle); f.crackle.connect(f.pan); f.pan.connect(B.ambience);

    // ---- radio: keyed CW tone through a narrow receiver filter, with band noise while the carrier is up ----
    const r = (this.radio = { osc: ctx.createOscillator(), key: g(0), bp: filt('bandpass', 760, 5), hiss: g(0), hissBP: filt('bandpass', 1100, 0.8), out: g(0.3) });
    r.osc.type = 'sine'; r.osc.frequency.value = 760; r.osc.connect(r.key); r.key.connect(r.bp); r.bp.connect(r.out);
    white.connect(r.hissBP); r.hissBP.connect(r.hiss); r.hiss.connect(r.out); r.out.connect(B.music); r.osc.start();
    this.beds = true;
  }

  /** Per-frame update of one engine voice.  p: { id, cyl, bladeHz, halfOrder, gain, pan, lowpass, doppler, power }. */
  setEngine(i, p) {
    const v = this.engineVoices[i], t = this.ctx.currentTime;
    if (!p) { if (v.id != null) { v.id = null; v.vg.gain.setTargetAtTime(0, t, 0.12); v.level = 0; } return; }
    if (v.cyl !== p.cyl && this.waveExh[p.cyl]) { v.ex.setPeriodicWave(this.waveExh[p.cyl]); v.cyl = p.cyl; }
    const fresh = v.id !== p.id; v.id = p.id;
    const tc = fresh ? 0.01 : TC;
    v.prop.frequency.setTargetAtTime(p.bladeHz * p.doppler, t, tc);
    v.ex.frequency.setTargetAtTime(p.halfOrder * p.doppler, t, tc);
    v.raspBP.frequency.setTargetAtTime(clamp((500 + 700 * p.power) * p.doppler, 200, 4000), t, tc);
    v.gp.gain.setTargetAtTime(0.5, t, tc); v.ge.gain.setTargetAtTime(0.28 + 0.3 * p.power, t, tc);
    v.lp.frequency.setTargetAtTime(clamp(p.lowpass, 150, 16000), t, tc);
    v.pan.pan.setTargetAtTime(clamp(p.pan, -1, 1), t, tc);
    v.vg.gain.setTargetAtTime(p.gain, t, fresh ? 0.15 : TC);
    v.level = p.gain;
  }
  setDrone(level, pitch = 1) { const t = this.ctx.currentTime; this.drone.g.gain.setTargetAtTime(level, t, 0.4); if (pitch !== this._dp) { this._dp = pitch; this.drone.oscs.forEach((o, i) => o.detune.setTargetAtTime(1200 * Math.log2(pitch), t, 0.5)); } }
  setAmbience(m) {
    const a = this.amb, t = this.ctx.currentTime;
    a.wind.gain.setTargetAtTime(m.wind * 0.3, t, 0.5); a.windBP.frequency.setTargetAtTime(m.windHz, t, 0.5);
    a.wash.gain.setTargetAtTime(m.wash * 0.9, t, 0.5); a.lap.gain.setTargetAtTime(m.lap, t, 0.5); a.rush.gain.setTargetAtTime(m.rush * 0.22, t, 0.25);
  }
  setFire(level, pan, lowpass) {
    const f = this.fire, t = this.ctx.currentTime;
    f.roar.gain.setTargetAtTime(Math.min(1.2, level) * 0.75, t, 0.3); f.crackle.gain.setTargetAtTime(Math.min(1, level * 1.6) * clamp(lowpass / 6000, 0, 1) * 0.5, t, 0.3); f.pan.pan.setTargetAtTime(clamp(pan, -1, 1), t, 0.2);
  }
  /** Key a Morse message on the radio: segs [[start, len]..] seconds from `delay`.  Returns its duration. */
  keyRadio(segs, dur, delay = 0.05) {
    const r = this.radio, t0 = this.ctx.currentTime + delay, k = r.key.gain, h = r.hiss.gain;
    k.cancelScheduledValues(t0); h.cancelScheduledValues(t0);
    h.setValueAtTime(0, t0); h.linearRampToValueAtTime(0.05, t0 + 0.3); h.setValueAtTime(0.05, t0 + dur + 0.6); h.linearRampToValueAtTime(0, t0 + dur + 1.4);
    k.setValueAtTime(0, t0);
    for (const [s, len] of segs) { const a = t0 + 0.4 + s; k.setValueAtTime(0, a); k.linearRampToValueAtTime(1, a + 0.004); k.setValueAtTime(1, a + len - 0.004); k.linearRampToValueAtTime(0, a + len); }
    this.radioUntil = t0 + dur + 1.4;
    return dur + 1.8;
  }
  stopRadio() { if (!this.radio) return; const t = this.ctx.currentTime; this.radio.key.gain.cancelScheduledValues(t); this.radio.key.gain.setTargetAtTime(0, t, 0.01); this.radio.hiss.gain.cancelScheduledValues(t); this.radio.hiss.gain.setTargetAtTime(0, t, 0.05); this.radioUntil = 0; }
}

// ---- the score -----------------------------------------------------------------------------------------------------
// Notes are built from native oscillators at schedule time (a fraction of a second ahead) and free themselves.
export class Music {
  constructor(engine) {
    const ctx = (this.ctx = engine.ctx);
    this.engine = engine;
    this.layers = new Map();     // cue -> { gain, nextBar, anchor (audio time of bar 0), cue }
    this.dry = ctx.createGain(); this.dry.gain.value = 0.8;
    this.wet = ctx.createGain(); this.wet.gain.value = 0.5;
    this.hall = ctx.createConvolver(); this.hall.normalize = true; this.hall.buffer = engine.hallIR;
    this.dry.connect(engine.bus.music); this.wet.connect(this.hall); this.hall.connect(engine.bus.music);
    this.notes = [];             // [start, end] of scheduled notes (polyphony cap, voice count)
    this.cue = null;
  }
  _layer(cue) {
    let l = this.layers.get(cue);
    if (!l) { const gain = this.ctx.createGain(); gain.gain.value = 0; gain.connect(this.dry); gain.connect(this.wet); l = { cue, gain, nextBar: 0, anchor: 0, on: false }; this.layers.set(cue, l); }
    return l;
  }
  /** Switch to `cue` (or null / 'silence'), positioned `pos` seconds into it; cross-fades over `xf` seconds. */
  setCue(cue, pos = 0, xf = 2.5, defs, restart = false) {
    if (cue === 'silence' || !defs[cue]) cue = null;
    const t = this.ctx.currentTime;
    if (cue === this.cue && !restart) return;
    for (const l of this.layers.values()) if (l.on && (l.cue !== cue || restart)) { l.on = false; l.gain.gain.cancelScheduledValues(t); l.gain.gain.setTargetAtTime(0, t, (restart ? 0.4 : xf) / 3); }
    this.cue = cue;
    if (!cue) return;
    const def = defs[cue];
    // a restarted cue gets a fresh layer so the old notes die away under their own fade
    if (restart && this.layers.has(cue)) { const old = this.layers.get(cue); this.layers.delete(cue); this.layers.set(cue + '#' + t, old); }
    const l = this._layer(cue), bar = (60 / def.bpm) * def.beats;
    l.on = true; l.anchor = t + 0.08 - pos; l.nextBar = Math.max(0, Math.floor(pos / bar));
    l.gain.gain.cancelScheduledValues(t); l.gain.gain.setTargetAtTime(def.level, t, xf / 3);
  }
  /** Schedule everything that starts within `ahead` seconds. */
  update(defs, cueBar, ahead = 0.5) {
    const now = this.ctx.currentTime;
    const N = this.notes; let w = 0, sounding = 0;
    for (let i = 0; i < N.length; i++) { const n = N[i]; if (n[1] > now) { N[w++] = n; if (n[0] <= now) sounding++; } }
    N.length = w;
    this.engine.musicNotes = sounding;
    for (const [key, l] of this.layers) {
      if (!l.on) { if (key !== l.cue && now > (l.dead || (l.dead = now + 6))) { l.gain.disconnect(); this.layers.delete(key); } continue; }
      const def = defs[l.cue], beat = 60 / def.bpm, bar = beat * def.beats;
      while (l.anchor + l.nextBar * bar < now + ahead) {
        const t0 = l.anchor + l.nextBar * bar;
        let chord = null;
        for (const n of cueBar(l.cue, l.nextBar)) {
          const at = t0 + n.beat * beat; if (at < now - 0.02) continue;
          if (n.inst === 'pad') (chord || (chord = [])).push(n); else this._note(l, n, Math.max(at, now + 0.005), n.len * beat);
        }
        if (chord) this._chord(l, chord, t0, beat, now);
        l.nextBar++;
      }
    }
  }
  _track(at, stopAt) { this.notes.push([at, stopAt]); }
  /** how many scheduled notes sound at time `at` */
  _busy(at) { let c = 0; for (const n of this.notes) if (n[0] <= at && n[1] > at) c++; return c; }
  // the string pad: all notes of a bar's chord share one filter and one envelope = one voice
  _chord(layer, notes, t0, beat, now) {
    const ctx = this.ctx, g = ctx.createGain(), lp = ctx.createBiquadFilter(), srcs = [];
    let at = Infinity, dur = 0, vel = 0, hzSum = 0;
    for (const n of notes) { at = Math.min(at, t0 + n.beat * beat); dur = Math.max(dur, n.len * beat); vel = Math.max(vel, n.vel); hzSum += midiHz(n.midi); }
    at = Math.max(at, now + 0.005);
    lp.type = 'lowpass'; lp.Q.value = 0.4; lp.frequency.value = Math.min(2400, 500 + (hzSum / notes.length) * 2.2);
    for (const n of notes) {
      const hz = midiHz(n.midi), ng = ctx.createGain(), start = Math.max(at, t0 + n.beat * beat); ng.gain.value = n.vel / vel;
      for (const det of [-7, 6]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = hz; o.detune.value = det; o.connect(ng); o.start(start); srcs.push(o); }
      ng.connect(lp);
    }
    lp.connect(g);
    const a = Math.min(1.6, dur * 0.3), peak = vel * 0.12, stopAt = at + dur + 2.25;
    g.gain.value = 0; g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setValueAtTime(peak, Math.max(at + a, at + dur)); g.gain.linearRampToValueAtTime(0, at + dur + 2.2);
    const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 4.6 + (notes[0].midi % 5) * 0.2; lg.gain.value = vel * 0.012; l.connect(lg); lg.connect(g.gain); l.start(at); srcs.push(l);   // slow tremolo of the bows
    g.connect(layer.gain);
    for (const s of srcs) s.stop(stopAt);
    srcs[0].onended = () => g.disconnect();
    this._track(at, stopAt);
  }
  _note(layer, n, at, dur) {
    const ctx = this.ctx, out = layer.gain, hz = midiHz(n.midi), v = n.vel;
    const busy = this._busy(at + 0.01);
    if (busy >= LIMITS.music + (n.inst === 'horn' || n.inst === 'breath' ? 1 : 0)) return;      // polyphony cap: the melody goes last
    if (n.inst === 'drum' || n.inst === 'tick') {
      const s = ctx.createBufferSource(); s.buffer = this.engine.buffers.get(n.inst); s.playbackRate.value = n.inst === 'drum' ? Math.pow(2, (n.midi - 36) / 24) : Math.pow(2, (n.midi - 78) / 24);
      const g = ctx.createGain(); g.gain.value = v * (n.inst === 'drum' ? 0.6 : 0.3); s.connect(g); g.connect(out); s.start(at); s.onended = () => g.disconnect();
      this._track(at, at + Math.min(0.7, s.buffer.duration));
      return;
    }
    const g = ctx.createGain(); g.gain.value = 0;
    const end = (rel) => at + dur + rel;
    const osc = (type, f, det = 0) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = det; o.start(at); return o; };
    let stopAt, srcs;
    const env = (a, peak, rel) => { g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(peak, at + a); g.gain.setValueAtTime(peak, Math.max(at + a, at + dur)); g.gain.linearRampToValueAtTime(0, end(rel)); stopAt = end(rel) + 0.05; };
    if (n.inst === 'pad') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(2400, 500 + hz * 2.2); lp.Q.value = 0.4;
      srcs = [osc('sawtooth', hz, -7), osc('sawtooth', hz, 6)]; srcs.forEach((o) => o.connect(lp)); lp.connect(g);
      env(Math.min(1.6, dur * 0.3), v * 0.12, 2.2);
      // slow tremolo of the bow
      const l = ctx.createOscillator(), lg = ctx.createGain(); l.frequency.value = 4.6 + (n.midi % 5) * 0.2; lg.gain.value = v * 0.012; l.connect(lg); lg.connect(g.gain); l.start(at); srcs.push(l);
    } else if (n.inst === 'bass') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260; lp.Q.value = 0.5;
      srcs = [osc('triangle', hz), osc('sine', hz / 2 > 42 ? hz / 2 : hz * 2), osc('sawtooth', hz, 4)];   // no inaudible sub-octave under very low notes const sg = ctx.createGain(); sg.gain.value = 0.25; srcs[0].connect(lp); srcs[1].connect(lp); srcs[2].connect(sg); sg.connect(lp); lp.connect(g);
      env(Math.min(0.08, dur * 0.2), v * 0.3, Math.min(0.6, dur * 0.5));
    } else if (n.inst === 'horn') {
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = Math.min(3000, hz * 3.2); lp.Q.value = 0.5;
      srcs = [osc('triangle', hz), osc('sawtooth', hz, 3)]; const sg = ctx.createGain(); sg.gain.value = 0.3; srcs[0].connect(lp); srcs[1].connect(sg); sg.connect(lp); lp.connect(g);
      const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.1; vg.gain.setValueAtTime(0, at); vg.gain.linearRampToValueAtTime(hz * 0.004, at + Math.min(1.2, dur)); vib.connect(vg); vg.connect(srcs[0].frequency); vg.connect(srcs[1].frequency); vib.start(at); srcs.push(vib);
      env(Math.min(0.22, dur * 0.3), v * 0.3, 0.7);
    } else if (n.inst === 'breath') {
      srcs = [osc('sine', hz), osc('sine', hz * 2.005)]; const h2 = ctx.createGain(); h2.gain.value = 0.18; srcs[0].connect(g); srcs[1].connect(h2); h2.connect(g);
      const ns = ctx.createBufferSource(); ns.buffer = this.engine.buffers.get('noise_white'); ns.loop = true; const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = hz * 2; bp.Q.value = 6; const ng = ctx.createGain(); ng.gain.value = 0.5; ns.connect(bp); bp.connect(ng); ng.connect(g); ns.start(at, (n.midi * 0.071) % 2); srcs.push(ns);
      // the pitch scoops up into the note, as on an end-blown flute
      srcs[0].frequency.setValueAtTime(hz * 0.972, at); srcs[0].frequency.exponentialRampToValueAtTime(hz, at + 0.16);
      env(Math.min(0.18, dur * 0.4), v * 0.3, 0.5);
    } else {   // bell: soft struck tone
      srcs = [osc('sine', hz), osc('sine', hz * 2.76), osc('sine', hz * 5.4)]; const g2 = ctx.createGain(), g3 = ctx.createGain(); g2.gain.value = 0.25; g3.gain.value = 0.08; srcs[0].connect(g); srcs[1].connect(g2); g2.connect(g); srcs[2].connect(g3); g3.connect(g);
      g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(v * 0.3, at + 0.006); g.gain.setTargetAtTime(0, at + 0.01, Math.max(0.5, dur * 0.3)); stopAt = at + Math.max(2.5, dur * 1.5);
    }
    g.connect(out);
    for (const s of srcs) s.stop(stopAt);
    srcs[0].onended = () => g.disconnect();
    this._track(at, stopAt);
  }
  stop(sec = 0.3) { this.setCue(null, 0, sec, {}); }
}
