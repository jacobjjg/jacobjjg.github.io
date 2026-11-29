// Narration playback: a recorded file when assets/audio/narration/manifest.json lists one for the line,
// otherwise the Web Speech API (when the viewer has the narration voice switched on).  Never two lines at once.
//
// manifest.json:  { "base": "assets/audio/narration/", "files": { "<line id>": "n_001.mp3" | { "file": "n_001.mp3", "gain": 1 } } }
import { fitSpeechRate, pickVoice } from './logic.js';

export class Narration {
  constructor(sys) {
    this.sys = sys;
    this.id = null;            // the line being handled (spoken, playing, or deliberately skipped)
    this.speaking = false;
    this.mode = null;          // 'file' | 'tts' | null
    this.manifest = null;
    this.cache = new Map();    // id -> Promise<AudioBuffer|null>
    this.src = null;
    this.lastDoc = null;
    this.synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
    this.voice = undefined;    // undefined = not chosen yet
    if (this.synth && this.synth.addEventListener) this.synth.addEventListener('voiceschanged', () => { this.voice = undefined; });
  }

  /** Look for recorded narration (called once from start(); a missing manifest is normal). */
  async loadManifest(app) {
    try {
      const url = app.asset('assets/audio/narration/manifest.json');
      const head = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
      if (!head.ok) return;
      const m = await (await fetch(url)).json();
      if (m && m.files && typeof m.files === 'object') this.manifest = { base: m.base || 'assets/audio/narration/', files: m.files };
    } catch (e) { /* no recorded narration */ }
  }

  _pickVoice() {
    if (this.voice !== undefined || !this.synth) return this.voice || null;
    const list = this.synth.getVoices ? this.synth.getVoices() : [];
    if (!list.length) return null;       // not loaded yet: try again on the next line
    this.voice = pickVoice(list);
    return this.voice;
  }

  _buffer(id) {
    const entry = this.manifest && this.manifest.files[id];
    if (!entry) return null;
    if (!this.cache.has(id)) {
      const file = typeof entry === 'string' ? entry : entry.file, app = this.sys.app, ctx = this.sys.ctx;
      this.cache.set(id, fetch(app.asset(this.manifest.base + file)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status)))).then((ab) => ctx.decodeAudioData(ab)).catch(() => null));
      if (this.cache.size > 24) this.cache.delete(this.cache.keys().next().value);
    }
    return this.cache.get(id);
  }

  /**
   * Call every frame.  narr = director.state.narration ({ id, text, start, end } in documentary seconds) or null.
   * Returns true while a voice is audible (the caller ducks the other buses).
   */
  update(narr, time, enabled) {
    const doc = time.doc;
    // a jump of the documentary clock (seek) restarts or drops the line; a camera cut does not
    const seeked = this.lastDoc != null && (doc < this.lastDoc - 0.05 || doc > this.lastDoc + 1.0);
    this.lastDoc = doc;
    const id = narr && enabled && time.mode === 'doc' ? narr.id : null;
    if (id !== this.id || (seeked && id)) {
      this.cancel();
      this.id = id;
      if (id) this._begin(narr, time);
    }
    return this.speaking;
  }

  _begin(narr, time) {
    const elapsed = Math.max(0, time.doc - narr.start), window = Math.max(0.5, narr.end - narr.start), rate = time.rate || 1, id = narr.id;
    const pending = this._buffer(id);
    if (pending) {
      this.mode = 'file';
      pending.then((buffer) => {
        if (this.id !== id) return;                       // the film moved on while decoding
        if (!buffer) { this.mode = null; this._speak(narr, time, elapsed, window, rate); return; }
        const sys = this.sys, ctx = sys.ctx, at = Math.max(0, sys.app.time.doc - narr.start);   // stay in sync with the picture
        if (at > buffer.duration - 0.25) return;
        const entry = this.manifest.files[id], src = ctx.createBufferSource(), g = ctx.createGain();
        src.buffer = buffer; src.playbackRate.value = rate;
        g.gain.value = 0; g.gain.setTargetAtTime((entry && entry.gain) || 1, ctx.currentTime, 0.015);
        src.connect(g); g.connect(sys.engine.bus.narration);
        src.onended = () => { if (this.src === src) { this.src = null; this.speaking = false; } try { g.disconnect(); } catch (e) { /* */ } };
        src.start(ctx.currentTime, at);
        this.src = src; this.gain = g; this.speaking = true;
      });
      return;
    }
    this._speak(narr, time, elapsed, window, rate);
  }

  _speak(narr, time, elapsed, window, rate) {
    const synth = this.synth;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || !narr.text) return;
    if (elapsed > Math.min(1.2, window * 0.3)) return;       // do not start a line late (after a seek into its middle)
    const id = narr.id, u = new SpeechSynthesisUtterance(String(narr.text));
    const v = this._pickVoice();
    if (v) { u.voice = v; u.lang = v.lang; } else u.lang = 'en-US';
    u.rate = fitSpeechRate(narr.text, window - elapsed, rate);
    u.pitch = 0.92;
    u.volume = Math.max(0, Math.min(1, this.sys.volume.narration));
    u.onstart = () => { if (this.id === id) this.speaking = true; };
    u.onend = u.onerror = () => { if (this.utter === u) { this.utter = null; this.speaking = false; } };
    this.mode = 'tts'; this.utter = u;
    try { synth.cancel(); synth.speak(u); this.speaking = true; } catch (e) { this.utter = null; this.speaking = false; }
  }

  pause() { if (this.mode === 'tts' && this.synth && this.utter) { try { this.synth.pause(); } catch (e) { /* */ } } }
  resume() {
    if (this.mode !== 'tts' || !this.synth) return;
    try { this.synth.resume(); } catch (e) { /* */ }
    // some engines drop a paused utterance: if nothing is speaking any more, forget the line rather than hang "speaking"
    if (this.utter && !this.synth.speaking && !this.synth.pending) { this.utter = null; this.speaking = false; }
  }
  /** Stop whatever is being said (seek, cut to another line, voice switched off, mode change). */
  cancel() {
    if (this.src) { const s = this.src, g = this.gain, ctx = this.sys.ctx; this.src = null; try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); s.stop(ctx.currentTime + 0.12); } catch (e) { /* */ } }
    if (this.utter || (this.mode === 'tts' && this.synth)) { this.utter = null; try { this.synth.cancel(); } catch (e) { /* */ } }
    this.id = null; this.mode = null; this.speaking = false;
  }
}
