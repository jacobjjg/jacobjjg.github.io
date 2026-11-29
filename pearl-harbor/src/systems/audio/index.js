// Audio: the synthesised soundtrack.  Silent and inert until start() (the viewer's "begin", or the first user
// gesture in dev mode); a clean no-op without AudioContext and in manual / capture mode.
//
// Everything audible is a function of (sim time, listener): one-shots are derived from app.plan with their
// speed-of-sound delay, continuous voices follow the nearest sources, the score is generated from the cue position.
// See README.md for the public API and a description of every sound.
import * as THREE from 'three';
import { clamp, hash3, hashString } from '../../core/math.js';
import { AudioEngine, Music } from './engine.js';
import { Narration } from './narration.js';
import * as L from './logic.js';

const _p = new THREE.Vector3(), _q = new THREE.Vector3(), _v = new THREE.Vector3(), _right = new THREE.Vector3(), _fwd = new THREE.Vector3(), _d = new THREE.Vector3();
const keyAt = (k, t) => {
  if (!k || !k.length) return 0;
  if (t <= k[0][0]) return k[0][1];
  const n = k.length; if (t >= k[n - 1][0]) return k[n - 1][1];
  let i = 0; while (i < n - 2 && k[i + 1][0] <= t) i++;
  const a = k[i], b = k[i + 1]; return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0] || 1));
};
// iOS: Web Audio follows the ring / silent switch unless a media element is playing, and navigator.audioSession cannot
// change the session from a cross-origin iframe (the published preview).  A looping silent <audio> element, started in the
// viewer's click and kept playing while the film's sound is on, puts the page in the 'playback' session.
const IS_IOS = typeof navigator !== 'undefined' && (/iP(hone|od|ad)/.test(navigator.userAgent || '') || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1));
function silentWavURL() {
  const n = 4000, b = new Uint8Array(44 + n), v = new DataView(b.buffer), w = (o, t) => { for (let i = 0; i < t.length; i++) b[o + i] = t.charCodeAt(i); };
  w(0, 'RIFF'); v.setUint32(4, 36 + n, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, 8000, true); v.setUint32(28, 8000, true); v.setUint16(32, 1, true); v.setUint16(34, 8, true); w(36, 'data'); v.setUint32(40, n, true);
  b.fill(128, 44);                                          // 8-bit PCM silence, 0.5 s
  let bin = ''; for (let i = 0; i < b.length; i++) bin += String.fromCharCode(b[i]);
  return 'data:audio/wav;base64,' + btoa(bin);
}
const slowPitch = (scale) => clamp(Math.pow(Math.max(0.05, Math.abs(scale)), 0.3), 0.66, 1.2);

export class AudioSystem {
  constructor() {
    this.id = 'audio';
    this.started = false; this.disabled = false; this.userSuspended = false;
    this.voiceReady = false;             // the context and the narration bus exist (before the effect buffers are made)
    this.narration = new Narration(this);
    this.settings = { sound: true, voice: true };
    this.volume = { ...L.DEFAULT_VOLUME };
    this.manualCue = undefined;          // undefined = follow the director
    this.state = { started: false, running: false, voices: 0, maxVoices: 0, oneShots: 0, engines: 0, guns: 0, cue: null, narration: null, speaking: false, dropped: 0, jsMs: 0, jsMsMax: 0, fired: 0 };
    this._off = [];
    this._lis = { pos: new THREE.Vector3(), last: new THREE.Vector3(), vel: new THREE.Vector3(), have: false };
    this._flightScan = new L.NearScan((f, t, out) => f.getPosition(t, out), (f, t) => (f.isActive ? f.isActive(t) : t >= f.t0 && t <= f.t1));
    this._slots = new Array(L.LIMITS.engines).fill(null);
    this._slotD = new Float32Array(L.LIMITS.engines);
    this._aa = { sites: null, d: null, contrib: null, pos: null, i: 0, far: 0 };
    this._fireMix = { level: 0, pan: 0, lowpass: 8000 };
    this._amb = null; this._frame = 0; this._evT = null; this._lastSim = null; this._recent = [];
  }

  // ---- lifecycle --------------------------------------------------------------------------------------------
  init(app) {
    this.app = app;
    const P = app.params, g = typeof globalThis !== 'undefined' ? globalThis : {};
    this.AC = g.AudioContext || g.webkitAudioContext || null;
    this.disabled = !this.AC || P.bool('manual') || P.bool('capture') || P.bool('noaudio');
    if (this.disabled) return;
    // the list of recorded lines is read now, not after the click, so the first line is ready when the film starts
    if (typeof window !== 'undefined') this.narration.loadManifest(app);
    const on = (ev, fn) => { app.events.on(ev, fn); this._off.push(() => app.events.off(ev, fn)); };
    on('begin', () => this.start());
    on('settings', (s) => this._applySettings(s));
    on('play', () => this._sync());
    on('pause', () => this._sync());
    on('seek', () => { this._jump(false); if (this.narration) this.narration.onSeek(); });
    on('mode', () => { this._jump(false); if (this.narration) this.narration.cancel(); });
    if (typeof window !== 'undefined' && window.addEventListener) {
      // first user gesture: only in dev mode or without a HUD (the HUD's opening card emits 'begin' itself).  Later
      // gestures resume a context the browser holds suspended (Safari after a pause or a tab switch, an iOS interruption,
      // a resume() refused outside a gesture): that is only allowed inside a gesture.
      const gesture = (e) => {
        if (this.disabled && !this.voiceReady) return;
        if (!this.started && !this.voiceReady) { if (app.dev || !app.getSystem('hud')) this.start(); return; }
        if (!this._on || !this.ctx || (this.engine && this.engine.offline)) return;
        this._playUnlock();
        if (this.ctx.state !== 'running') {
          this.ctx.resume().catch(() => {});
          // the click that brings the sound back must not also pause the film (the HUD skips a click right after a swallowed tap)
          const hud = app.getSystem('hud');
          if (hud && e && e.type === 'pointerdown') hud._swallowTap = e.timeStamp;
        }
      };
      const vis = () => this._sync();
      const GESTURES = ['pointerdown', 'keydown', 'touchend', 'click'];
      for (const ev of GESTURES) window.addEventListener(ev, gesture, true);
      document.addEventListener('visibilitychange', vis);
      this._off.push(() => { for (const ev of GESTURES) window.removeEventListener(ev, gesture, true); document.removeEventListener('visibilitychange', vis); });
    }
  }

  /**
   * Create the AudioContext and the whole graph.  Must be called from a user gesture (the 'begin' event is one).
   * o.ctx: use this (Offline)AudioContext instead (dev bench).  Resolves true when sound is ready.
   */
  async start(o = {}) {
    if (this.started) return true;
    if (this._starting) return this._starting;
    if (this.disabled && !o.ctx) return false;
    this._starting = (async () => {
      try {
        // iOS: the 'playback' session plays through the ring / silent switch (Web Audio is otherwise muted by it).
        // audioSession works in a top-level page; inside a cross-origin iframe only a playing media element does it.
        if (!o.ctx) {
          try { const s = typeof navigator !== 'undefined' ? navigator.audioSession : null; if (s && s.type !== 'playback') s.type = 'playback'; } catch (e) { /* not supported */ }
          if (IS_IOS && typeof Audio !== 'undefined') {
            try { const el = new Audio(silentWavURL()); el.loop = true; el.preload = 'auto'; el.setAttribute('playsinline', ''); el.setAttribute('x-webkit-airplay', 'deny'); this._unlock = el; } catch (e) { this._unlock = null; }
            this._playUnlock();
          }
        }
        const ctx = (this.ctx = o.ctx || new this.AC({ latencyHint: 'interactive' }));
        const eng = (this.engine = new AudioEngine(ctx));
        if (!eng.offline && ctx.state === 'suspended') ctx.resume().catch(() => {});
        // the narrator can speak at once: the effect buffers below take a while on a slow device
        for (const b of L.BUSES) eng.setVolume(b, this.volume[b]);
        this.voiceReady = true; this._on = null; this._sync();
        await eng.loadBuffers(eng.offline || !!o.sync);
        eng.buildBeds();
        for (const b of L.BUSES) eng.setVolume(b, this.volume[b]);
        this.music = new Music(eng);
        this.started = true; this.state.started = true; this.disabled = false;
        this._on = null; this._evT = null; this._lastSim = null; this._lis.have = false;
        this._sync();
        return true;
      } catch (e) {
        console.warn('[audio] unavailable:', e && e.message ? e.message : e);
        // the narrator keeps working when only the effects failed (voiceReady); the gesture handler still resumes it
        this.disabled = true; this.started = false;
        if (!this.voiceReady && this._unlock) { try { this._unlock.pause(); } catch (e2) { /* */ } this._unlock = null; }
        return false;
      } finally { this._starting = null; }
    })();
    return this._starting;
  }

  /** iOS only: keep the silent media element playing while sound is wanted (see IS_IOS). */
  _playUnlock() {
    const el = this._unlock;
    if (!el || !el.paused) return;
    try { const p = el.play(); if (p && p.catch) p.catch(() => {}); } catch (e) { /* refused outside a gesture: the next tap retries */ }
  }

  /** Mute and suspend until resume() (independent of the film's own pause). */
  suspend() { this.userSuspended = true; this._sync(); }
  resume() { this.userSuspended = false; this._sync(); }

  _applySettings(s) {
    if (!s) return;
    if (s.sound != null) this.settings.sound = !!s.sound;
    if (s.voice != null) { this.settings.voice = !!s.voice; if (!s.voice && this.narration) this.narration.cancel(); }
    this._sync();
  }

  // output follows: started, sound setting, film playing, tab visible, not user-suspended
  _sync() {
    if (!this.started && !this.voiceReady) return;
    const app = this.app, eng = this.engine, hidden = typeof document !== 'undefined' && document.hidden;
    const want = this.settings.sound && !this.userSuspended && !!app.time.playing && !hidden;
    if (want === this._on) return;
    this._on = want; this.state.running = want;
    const token = (this._tok = (this._tok || 0) + 1);
    if (want) {
      if (!eng.offline && this.ctx.state !== 'running') this.ctx.resume().catch(() => {});
      this._playUnlock();
      eng.fade(1, 0.35);
      if (this.narration) this.narration.resume();
    } else {
      eng.fade(0, 0.12);                                  // fade on pause, then stop the clock so nothing scheduled plays on
      if (this._unlock) { try { this._unlock.pause(); } catch (e) { /* */ } }
      if (this.narration) this.narration.pause();
      if (!eng.offline) setTimeout(() => { if (this._tok === token && !this._on && this.ctx.state === 'running') this.ctx.suspend().catch(() => {}); }, 220);
    }
  }

  // ---- public API ---------------------------------------------------------------------------------------------
  /** Bus volume 0..2: 'ambience' | 'engines' | 'weapons' | 'explosions' | 'music' | 'narration'. */
  setVolume(bus, v) { if (!(bus in this.volume)) return false; this.volume[bus] = clamp(+v || 0, 0, 2); if (this.engine) this.engine.setVolume(bus, this.volume[bus]); return true; }
  /** Force a music cue ('dawn' | 'fleet' | 'tension' | 'attack' | 'elegy' | 'silence'); undefined / 'auto' = follow the director again. */
  setMusicCue(cue) { this.manualCue = cue === 'auto' || cue === undefined ? undefined : (cue === null ? 'silence' : String(cue)); this._manualAt = this.ctx ? this.ctx.currentTime : 0; }
  /**
   * Play a sound now.  name: an Impact kind ('bomb_hit', 'torpedo_hit', 'magazine_explosion' ...) or a buffer name
   * (see dsp.js SOUNDS).  o.pos [x,y,z] | Vector3 (global metres): positioned, with speed-of-sound delay; o.size as Impact.size.
   */
  playOneShot(name, o = {}) {
    if (!this.started || !this._on) return null;
    const size = o.size != null ? o.size : 1;
    const m = this.engine.buffers.has(name) ? { buffer: name, gain: clamp(0.62 * Math.pow(size, 0.4), 0.1, 1), rate: 1, d0: 380 * Math.sqrt(size) } : L.impactSound(name, size, o.surface || null, o.id || name);
    if (o.gain != null) m.gain *= o.gain;
    if (!o.pos) return this.engine.playOneShot(m.buffer, { gain: m.gain, rate: m.rate, bus: o.bus, delay: o.delay || 0 });
    const p = Array.isArray(o.pos) ? _q.set(o.pos[0], o.pos[1], o.pos[2]) : _q.copy(o.pos);
    return this._positioned(m.buffer, p, m.gain, m.d0, m.rate, o.bus || 'explosions', (o.delay || 0));
  }
  getState() { return { ...this.state, disabled: this.disabled, settings: { ...this.settings }, volume: { ...this.volume } }; }

  // ---- helpers ------------------------------------------------------------------------------------------------
  _pan(p, out) {   // p global -> { d, pan, back }
    const l = this._lis.pos;
    _d.copy(p).sub(l);
    const d = _d.length();
    if (d < 1e-3) { out.d = 0; out.pan = 0; out.back = false; out.nx = 0; out.ny = 0; out.nz = 0; return out; }
    _d.multiplyScalar(1 / d);
    out.d = d; out.pan = clamp(_d.dot(_right) * 0.9, -1, 1) * clamp(d / 6, 0, 1); out.back = _d.dot(_fwd) < -0.2;
    out.nx = -_d.x; out.ny = -_d.y; out.nz = -_d.z;      // unit vector from the source toward the listener
    return out;
  }
  /** A positioned one-shot at global point p: attenuation, air absorption, pan, speed-of-sound delay (+ extra sim seconds). */
  _positioned(buffer, p, gain, d0, rate, bus, extraSim = 0, offsetSim = 0) {
    const o = this._pan(p, (this._po || (this._po = {}))), scale = clamp(Math.abs(this.app.time.scale) || 1, 0.25, 4);
    const g = gain * L.gainAt(o.d, d0);
    if (g < 0.004) return null;
    const delaySim = L.soundDelay(o.d) + extraSim - offsetSim;
    if (delaySim / scale > 40) return null;               // more than 40 s away in real time: it would arrive in another scene
    this.state.fired++;
    return this.engine.playOneShot(buffer, { gain: g, pan: o.pan, lowpass: L.airCutoff(o.d) * (o.back ? 0.75 : 1), rate: rate * slowPitch(scale), bus, delay: Math.max(0, delaySim) / scale, offset: delaySim < 0 ? (-delaySim / scale) * rate : 0 });
  }
  _sitePos(o, t, out) {
    if (o.attach) {
      const e = this.app.registry && this.app.registry.get(o.attach);
      if (e) { if (e.localToWorld && o.local) return e.localToWorld(t, o.local, out) || out; e.getPosition(t, out); if (o.local) out.y += o.local[1] || 0; return out; }
    }
    const p = o.pos || o.local || [0, 0, 0];
    return out.set(p[0], p[1], p[2]);
  }

  // seek / cut / mode change: nothing scheduled may fire late.  After a CUT with continuous sim time the sounds
  // still in flight are re-derived for the new camera position (an explosion's roll carries across the cut).
  _jump(continuous) {
    if (!this.started) return;
    const eng = this.engine, sim = this.app.time.sim;
    eng.cancelOneShots(0.12);
    this._flightScan.reset(); this._aa.i = 0; this._lis.have = false; this._full = true;
    if (!continuous) { eng.stopRadio(); this._recent.length = 0; }
    else if (this.app.plan && this.app.plan.impactsBetween) {
      for (const imp of this.app.plan.impactsBetween(sim - 16, sim)) this._impact(imp, sim, true);
    }
    this._evT = sim;
  }
  _impact(imp, sim, resume = false) {
    const m = L.impactSound(imp.kind, imp.size, imp.surface, imp.id);
    _q.set(imp.pos[0], imp.pos[1], imp.pos[2]);
    const age = sim - imp.t;                                   // sim seconds since the event (>= 0)
    if (resume) { const buf = this.engine.buffers.get(m.buffer); const heard = age - L.soundDelay(_q.distanceTo(this._lis.pos)); if (buf && heard > buf.duration / m.rate - 0.6) return; }
    this._positioned(m.buffer, _q, m.gain, m.d0, m.rate, 'explosions', 0, age);
  }

  // ---- narration ---------------------------------------------------------------------------------------------------
  _prefetch(app, time) {
    // before the click the opening card runs the explore attract view: fetch the film's first lines (it starts at 0)
    const doc = time.mode === 'doc' ? time.doc : (!this.voiceReady ? 0 : null);
    if (doc == null) return;
    const dir = app.getSystem('director');
    if (dir && dir.narration) this.narration.prefetch(dir.narration, doc);
  }
  _narrate(app, ds, time) {
    this._prefetch(app, time);
    const narr = ds ? ds.narration : null, st = this.state;
    const speaking = this.narration.update(narr, time, this.settings.voice);
    if (speaking !== this._ducked) { this._ducked = speaking; this.engine.setDuck(speaking ? 0.42 : 1, speaking ? 0.1 : 0.45); }
    st.narration = this.narration.id; st.speaking = speaking;
  }
  /** Between the click and the end of start(): only the narrator (and the fade / suspend logic) runs. */
  _voiceOnly(app) {
    this._sync();
    if (!this._on) { this._blockedSince = null; return; }
    this._watchBlocked(app);
    const time = app.time, dir = app.getSystem('director'), ds = dir && dir.state && time.mode === 'doc' ? dir.state : null;
    this._narrate(app, ds, time);
  }
  /**
   * Sound should be playing but the browser keeps the context suspended (autoplay rules, an iOS interruption): try again
   * and, after 1.5 s, tell the viewer that a tap brings the sound back (the gesture handler resumes the context).
   */
  _watchBlocked(app) {
    const ctx = this.ctx;
    if (!ctx || (this.engine && this.engine.offline) || ctx.state === 'running') { this._blockedSince = null; return; }
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this._blockedSince == null) { this._blockedSince = now; try { ctx.resume().catch(() => {}); } catch (e) { /* */ } return; }
    if (now - this._blockedSince > 1500 && (this._blockedToast == null || now - this._blockedToast > 20000)) {
      this._blockedToast = now;
      const hud = app.getSystem('hud');
      if (hud && typeof hud.toast === 'function') hud.toast('The browser is holding the sound back — click or tap anywhere to turn it on', 5);
    }
  }

  // ---- per frame ------------------------------------------------------------------------------------------------
  update(app) {
    if (!this.started) {
      if (this.voiceReady) this._voiceOnly(app);                       // effects still being made: narration only
      else if (!this.disabled) this._prefetch(app, app.time);           // before the click: fetch the first lines
      return;
    }
    // the narrator first and on its own: nothing that goes wrong in the effects below may silence it
    this._voiceOnly(app);
    try { this._effects(app); } catch (e) {
      if (!this._effectsErr) { this._effectsErr = true; console.warn('[audio] effects update failed (narration continues):', e); }
    }
  }

  _effects(app) {
    const t0 = performance.now();
    this._sync();
    const time = app.time, eng = this.engine, sim = time.sim, st = this.state;
    const dir = app.getSystem('director'), ds = dir && dir.state && time.mode === 'doc' ? dir.state : null;
    if (!this._on) { this._lastSim = sim; this._evT = sim; this._blockedSince = null; return; }
    this._frame++;
    this._watchBlocked(app);

    // ---- listener ----
    const cam = app.camera, lis = this._lis;
    lis.pos.copy(cam.position);
    _right.set(1, 0, 0).applyQuaternion(cam.quaternion); _fwd.set(0, 0, -1).applyQuaternion(cam.quaternion);
    if (time.jumped || !lis.have || !(time.dSim > 1e-5)) lis.vel.set(0, 0, 0);
    else { _v.copy(lis.pos).sub(lis.last).multiplyScalar(1 / time.dSim); if (_v.length() > 260) _v.setLength(260); lis.vel.lerp(_v, 0.25); }
    lis.last.copy(lis.pos); lis.have = true;

    // ---- discontinuities ----
    if (time.jumped) this._jump(this._lastSim != null && sim >= this._lastSim && sim - this._lastSim <= 1.5 && Math.abs(time.scale) >= 0.25 && Math.abs(time.scale) <= 4 && time.playing);
    this._lastSim = sim;
    const plan = app.plan, scale = clamp(Math.abs(time.scale) || 1, 0.25, 4), pitch = slowPitch(time.scale || 1);
    const live = L.diegeticLevel(time);
    eng.setLive(live);

    // ---- staggered scans: flights and AA sites ----
    const full = this._full; this._full = false;
    const flights = plan && plan.flights ? plan.flights : null;
    if (flights) { this._flightScan.setItems(flights); this._flightScan.step(sim, lis.pos.x, lis.pos.y, lis.pos.z, full ? Infinity : 24, _p); }
    if (plan && plan.aa) this._scanAA(plan, sim, full ? Infinity : 20);

    // ---- one-shot events in [evT, sim) ----
    if (L.oneShotsAllowed(time) && this._evT != null && sim > this._evT && sim - this._evT < 6) {
      const a = this._evT, b = sim;
      if (plan && plan.impactsBetween) for (const imp of plan.impactsBetween(a, b)) this._impact(imp, b);
      if (plan && plan.aa) this._guns(plan, a, b);
      for (const ev of L.RADIO_EVENTS) if (ev.t >= a && ev.t < b) { const tl = L.morseTimeline(ev.words, 17, ev.gap); eng.keyRadio(tl.segs, tl.dur); st.radio = ev.id; }
      if (L.BELLS_T >= a && L.BELLS_T < b) this._bells(sim);
    }
    this._evT = sim;

    // ---- engines: the nearest aircraft get individual voices, the rest make the drone ----
    let engines = 0;
    if (flights && live) {
      const top = this._flightScan.top(L.LIMITS.engines, 7000), slots = this._slots;
      for (let s = 0; s < slots.length; s++) { let keep = false; if (slots[s]) for (let k = 0; k < top.length; k++) if (flights[top[k]] === slots[s]) { keep = true; break; } if (!keep && slots[s]) { slots[s] = null; eng.setEngine(s, null); } }
      for (let k = 0; k < top.length; k++) { const f = flights[top[k]]; if (slots.indexOf(f) >= 0) continue; const s = slots.indexOf(null); if (s < 0) break; slots[s] = f; this._slotD[s] = 0; }
      const po = this._po || (this._po = {});
      for (let s = 0; s < slots.length; s++) {
        const f = slots[s]; if (!f) continue;
        const tr = Math.max(f.t0 != null ? f.t0 : -Infinity, sim - L.soundDelay(this._slotD[s]));   // what we hear left the aircraft earlier (last frame's distance is close enough)
        f.getPosition(tr, _p); this._pan(_p, po); this._slotD[s] = po.d;
        if (f.getVelocity) f.getVelocity(tr, _v); else _v.set(0, 0, 0);
        const phase = f.state ? f.state(tr).phase : 'cruise';
        if (phase === 'gone') { eng.setEngine(s, null); slots[s] = null; continue; }
        const e = L.engineParams(f.type, phase, _v.length(), f._ah || (f._ah = hashString(f.id)));
        eng.setEngine(s, { id: f.id, cyl: e.cyl, bladeHz: e.bladeHz * pitch, halfOrder: e.halfOrder * pitch, power: e.power, doppler: L.dopplerFactor(po.nx, po.ny, po.nz, _v, lis.vel),
          gain: 0.42 * e.gain * L.gainAt(po.d, 150), pan: po.pan, lowpass: L.airCutoff(po.d) * (po.back ? 0.7 : 1) });
        engines++;
      }
      eng.setDrone(clamp(0.05 * Math.sqrt(this._flightScan.weight(6000, 1500)), 0, 0.4), pitch);
    } else { for (let s = 0; s < this._slots.length; s++) if (this._slots[s]) { this._slots[s] = null; eng.setEngine(s, null); } eng.setDrone(0); }
    st.engines = engines;

    // ---- automatic weapons near the camera: strafing aircraft and AA machine guns, loudest three ----
    let guns = 0;
    if (plan && live) {
      const cand = this._cand || (this._cand = []); cand.length = 0;
      const po = this._po || (this._po = {});
      if (plan.strafesActive) for (const s of plan.strafesActive(sim)) {
        const f = plan.flightById && plan.flightById.get(s.by);
        if (f) f.getPosition(sim, _p); else { const u = clamp((sim - s.t0) / Math.max(0.01, s.t1 - s.t0), 0, 1); _p.set(s.p0[0] + (s.p1[0] - s.p0[0]) * u, s.p0[1] + (s.p1[1] - s.p0[1]) * u + 2, s.p0[2] + (s.p1[2] - s.p0[2]) * u); }
        this._pan(_p, po); if (po.d > 2500) continue;
        const gun = L.GUNS[L.strafeGun(f ? f.type : '')];
        cand.push({ id: 's:' + s.id, gun, gain: gun.gain * L.gainAt(po.d, gun.d0) * 0.7, pan: po.pan, lowpass: L.airCutoff(po.d), d: po.d });
      }
      const aa = this._aa;
      if (aa.sites) for (let i = 0; i < aa.sites.length; i++) {
        if (!(aa.d[i] < 1800)) continue;
        const site = aa.sites[i], gun = L.GUNS[site.caliber];
        if (!gun || !gun.loop) continue;
        const act = keyAt(site.activity, sim);
        if (act < 0.03 || hash3(aa.seed[i], Math.floor(sim / 1.9), 3) > act) continue;      // bursts, not a continuous hose
        _p.set(aa.pos[i * 3], aa.pos[i * 3 + 1], aa.pos[i * 3 + 2]); this._pan(_p, po);
        cand.push({ id: 'a:' + site.id, gun, gain: gun.gain * L.gainAt(po.d, gun.d0) * 0.6, pan: po.pan, lowpass: L.airCutoff(po.d), d: po.d });
      }
      cand.sort((x, y) => y.gain - x.gain);
      for (let i = 0; i < cand.length && i < L.LIMITS.guns; i++) { const c = cand[i]; if (c.gain < 0.004) break; eng.sustain(c.id, c.gun.loop, { gain: c.gain, pan: c.pan, lowpass: c.lowpass, rate: c.gun.rate * pitch, bus: 'weapons' }); guns++; }
    }
    eng.sweepSustained();
    st.guns = guns;

    // ---- fire and ambience (10 Hz is plenty) ----
    if (this._frame % 6 === 1 || full) this._fire(plan, sim);
    eng.setFire(live ? this._fireMix.level : 0, this._fireMix.pan, this._fireMix.lowpass);
    if (this._frame % 6 === 4 || full || !this._amb) this._ambience(app);
    eng.setAmbience(this._amb);

    // ---- music ----
    let cue = null, pos = 0;
    if (this.manualCue !== undefined) { cue = this.manualCue; pos = this.ctx.currentTime - (this._manualAt || 0); }
    else if (ds && ds.music) { const c = ds.music.cue; cue = typeof c === 'string' ? c : c && (c.id || c.cue || c.name) || null; pos = Math.max(0, time.doc - (ds.music.start || 0)); }
    if (cue === 'silence' || !L.CUES[cue]) cue = null;
    const m = this.music;
    if (cue !== m.cue) m.setCue(cue, pos, 2.5, L.CUES);
    else if (cue) { const l = m.layers.get(cue); if (l && Math.abs((this.ctx.currentTime - l.anchor) - pos) > 0.8) m.setCue(cue, pos, 0.6, L.CUES, true); }   // the film was scrubbed inside the cue
    m.update(L.CUES, L.cueBar);
    st.cue = cue;

    // (narration + ducking: run first, in update())

    st.oneShots = eng.oneShots.length; st.voices = eng.voiceCount; st.maxVoices = Math.max(st.maxVoices, st.voices); st.dropped = eng.dropped;
    const ms = performance.now() - t0; st.jsMs += (ms - st.jsMs) * 0.05; if (ms > st.jsMsMax && this._frame > 3) st.jsMsMax = ms;
  }

  // AA sites: cached positions and distances, refreshed a slice per frame; far heavy guns feed the flak bed
  _scanAA(plan, sim, budget) {
    const aa = this._aa, sites = plan.aa, n = sites.length, lis = this._lis.pos;
    if (aa.sites !== sites || aa.n !== n) { aa.sites = sites; aa.n = n; aa.d = new Float32Array(n).fill(Infinity); aa.contrib = new Float32Array(n); aa.pos = new Float32Array(n * 3); aa.seed = sites.map((s) => hashString(String(s.id)) & 0xfffff); aa.i = 0; aa.far = 0; }
    for (let k = Math.min(n, budget); k > 0; k--) {
      const i = aa.i; aa.i = (i + 1) % n;
      const s = sites[i]; this._sitePos(s, sim, _p);
      aa.pos[i * 3] = _p.x; aa.pos[i * 3 + 1] = _p.y; aa.pos[i * 3 + 2] = _p.z;
      const d = (aa.d[i] = _p.distanceTo(lis));
      const heavy = s.caliber === '5in' || s.caliber === '3in';
      const c = d > 1500 && d < 16000 ? keyAt(s.activity, sim) * (s.rate || 0.2) * (heavy ? 1 : 0.15) / (1 + (d / 5000) * (d / 5000)) : 0;
      aa.far += c - aa.contrib[i]; aa.contrib[i] = c;
    }
    if (aa.far < 1e-6) aa.far = 0;
  }
  // heavy guns within earshot fire single reports on their deterministic schedule; the far field becomes pops
  _guns(plan, a, b) {
    const aa = this._aa; if (!aa.sites) return;
    const shots = this._shots || (this._shots = []);
    for (let i = 0; i < aa.sites.length; i++) {
      if (!(aa.d[i] < 2500)) continue;                      // beyond that a gun is part of the flak bed
      const s = aa.sites[i], gun = L.GUNS[s.caliber];
      if (!gun || !gun.heavy) continue;
      L.gunShots(aa.seed[i], s.rate || 0.2, (t) => keyAt(s.activity, t), a, b, shots);
      for (const ts of shots) { _q.set(aa.pos[i * 3], aa.pos[i * 3 + 1], aa.pos[i * 3 + 2]); this._positioned(gun.buffer, _q, gun.gain * 0.8, gun.d0, gun.rate * (0.96 + 0.08 * hash3(aa.seed[i], Math.floor(ts * 10), 1)), 'weapons', ts - b); }
    }
    const pops = L.flakPops(aa.far, a, b, this._pops || (this._pops = []));
    for (const pp of pops) this.engine.playOneShot('flak_pop', { gain: 0.05 + 0.1 * pp.u * pp.u, pan: pp.v * 1.6 - 0.8, lowpass: 350 + 1300 * pp.u, rate: (0.75 + 0.5 * pp.v) * slowPitch(this.app.time.scale), bus: 'weapons', delay: 0 });
  }
  // eight bells from the nearest ship (or Ford Island)
  _bells(sim) {
    const reg = this.app.registry, lis = this._lis.pos;
    let best = null, bd = 2500;
    if (reg && reg.list) for (const e of reg.list('ship') || []) { if (e.side && e.side !== 'us') continue; e.getPosition(sim, _p); const d = _p.distanceTo(lis); if (d < bd) { bd = d; best = _q.copy(_p); } }
    if (!best) best = _q.set(0, 12, 0);
    best.y += 12;
    const p = best.clone(), scale = clamp(Math.abs(this.app.time.scale) || 1, 0.25, 4);
    for (const t of L.bellTimes(8)) this._positioned('bell', p, 0.55, 260, 1, 'ambience', t * scale);   // rung in real time
  }
  _fire(plan, sim) {
    const mix = this._fireMix; let level = 0, px = 0, low = 0;
    if (plan && plan.firesActive) {
      const po = this._po || (this._po = {});
      for (const f of plan.firesActive(sim)) {
        const inten = plan.fireIntensity ? plan.fireIntensity(f, sim) : keyAt(f.intensity, sim);
        if (inten < 0.02) continue;
        this._sitePos(f, sim, _p); this._pan(_p, po);
        const r = f.radius || 10, g = inten * Math.min(2.5, r / 14) * L.gainAt(po.d, 50 + 3 * r);
        level += g * g; px += g * g * po.pan; low += g * g * L.airCutoff(po.d);
      }
    }
    if (level > 1e-6) { mix.pan = px / level; mix.lowpass = low / level; mix.level = Math.sqrt(level); } else { mix.level = 0; }
  }
  _ambience(app) {
    const lis = this._lis.pos, h = app.height;
    let ground = 0, water = true, shore = 9000;
    if (h && h.at) {
      ground = h.at(lis.x, lis.z); water = h.isWater ? h.isWater(lis.x, lis.z) : ground <= 0;
      if (!water) shore = 0;
      else for (const r of [250, 800, 2500, 6000]) { let land = false; for (let k = 0; k < 8 && !land; k++) { const a = k * Math.PI / 4 + r; land = h.at(lis.x + Math.cos(a) * r, lis.z + Math.sin(a) * r) > 0.5; } if (land) { shore = r; break; } }
    }
    const wind = app.env && app.env.wind ? app.env.wind.length() : 5;
    this._amb = L.ambienceMix(lis.y - Math.max(0, ground), water, shore, this._lis.vel.length() * L.diegeticLevel(app.time), wind);
  }

  dispose() {
    for (const f of this._off) f(); this._off.length = 0;
    if (this.narration) this.narration.cancel();
    if (this._unlock) { try { this._unlock.pause(); this._unlock.removeAttribute('src'); } catch (e) { /* */ } this._unlock = null; }
    if (this.ctx && !this.engine.offline && this.ctx.close) this.ctx.close().catch(() => {});
    this.started = false; this.voiceReady = false; this.state.started = false; this.ctx = null; this.engine = null;
  }
}

export default new AudioSystem();
