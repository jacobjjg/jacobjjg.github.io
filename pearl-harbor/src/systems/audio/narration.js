// Narration playback: a recorded file when assets/audio/narration/manifest.json lists one for the line,
// otherwise the Web Speech API (when the viewer has the narration voice switched on).  Never two lines at once.
//
// manifest.json:  { "base": "assets/audio/narration/", "files": { "<line id>": "n_001.mp3" | { "file": "n_001.mp3", "gain": 1 } } }
//
// Loading (fix of the "no narrator" report): the manifest is read when the system initialises (a plain GET, no HEAD probe),
// the files of the current and the next lines are fetched ahead of time (bytes before the AudioContext exists, decoded
// once it does), and a line whose recording is still on its way waits for it and then starts at the right offset instead
// of falling back to the browser's speech voice.  Web Speech is used only for a line that has no recording or whose
// recording failed to load.
import { fitSpeechRate, pickVoice } from './logic.js';

const AHEAD_S = 45;        // fetch the lines starting within this many documentary seconds
const AHEAD_N = 3;         // ... but at most this many lines ahead of the current one
const KEEP = 10;           // decoded buffers kept (about 1.5 MB each)
const DRIFT_S = 0.6;       // a playing line further than this from the picture is restarted at the right offset
const RETRY_S = 15;        // a recording that failed to load is tried again after this many seconds
const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now()) / 1000;

/** GET with a timeout and a few retries.  Resolves to the Response (ok) or null; 404 / 410 give up at once. */
async function getWithRetry(url, { tries = 3, timeoutMs = 15000, as = 'arrayBuffer' } = {}) {
  for (let attempt = 0; attempt < tries; attempt++) {
    const ac = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), timeoutMs) : null;
    try {
      const r = await fetch(url, ac ? { signal: ac.signal } : undefined);
      if (r.status === 404 || r.status === 410) return null;
      if (r.ok) return await (as === 'json' ? r.json() : r.arrayBuffer());
    } catch (e) { /* network error, timeout or bad body: try again */ }
    finally { if (timer) clearTimeout(timer); }
    if (attempt < tries - 1) await new Promise((res) => setTimeout(res, 700 * (attempt + 1)));
  }
  return null;
}

/** decodeAudioData in its callback form too (older Safari has no promise form). */
function decode(ctx, ab) {
  return new Promise((resolve, reject) => {
    try { const p = ctx.decodeAudioData(ab, resolve, reject); if (p && typeof p.then === 'function') p.then(resolve, reject); } catch (e) { reject(e); }
  });
}

export class Narration {
  constructor(sys) {
    this.sys = sys;
    this.id = null;            // the line being handled (spoken, playing, waiting for its file, or deliberately skipped)
    this.narr = null;
    this.tried = false;        // this line was started, handed to Web Speech, or skipped: do not try again
    this.speaking = false;
    this.mode = null;          // 'file' | 'tts' | 'wait' | null
    this.manifest = null;
    this.manifestState = 'idle';   // 'idle' | 'loading' | 'ok' | 'none'
    this._manifestP = null;
    this.bytes = new Map();    // id -> Promise<ArrayBuffer|null>   (fetched, not decoded)
    this.decoded = new Map();  // id -> AudioBuffer | null (null = failed); absent = not decoded yet
    this.decoding = new Map(); // id -> Promise
    this.failedAt = new Map(); // id -> time (s) a recording failed to load; retried after RETRY_S
    this.everFailed = new Set(); // lines whose file failed at least once: while a retry is in flight they are spoken, not awaited
    this._seekPending = false; // set by the app's 'seek' event (AudioSystem.onSeek), read by the next update()
    this.src = null; this.gain = null; this.utter = null;
    this._startCtx = 0; this._startAt = 0; this._rate = 1;
    this.lastDoc = null;
    this._prefetchKey = null;
    this.synth = typeof window !== 'undefined' && window.speechSynthesis ? window.speechSynthesis : null;
    this.voice = undefined;    // undefined = not chosen yet
    if (this.synth && this.synth.addEventListener) this.synth.addEventListener('voiceschanged', () => { this.voice = undefined; });
  }

  /** Read the list of recorded lines (once; called when the system initialises).  A missing manifest is normal. */
  loadManifest(app, background = false) {
    if (this._manifestP) return this._manifestP;
    if (typeof fetch !== 'function') { this.manifestState = 'none'; return (this._manifestP = Promise.resolve(false)); }
    this._app = app;
    if (!background) this.manifestState = 'loading';     // lines wait for it (a fraction of a second normally)
    const url = app.asset('assets/audio/narration/manifest.json');
    this._manifestP = (async () => {
      let gone = false;
      try {
        // one GET per attempt (no HEAD probe: some hosts refuse HEAD), 8 s timeout each
        for (let attempt = 0; attempt < 3 && !gone; attempt++) {
          const a = typeof AbortController !== 'undefined' ? new AbortController() : null, timer = a ? setTimeout(() => a.abort(), 8000) : null;
          try {
            const r = await fetch(url, a ? { signal: a.signal } : undefined);
            if (r.status === 404 || r.status === 410) { gone = true; break; }   // no recorded narration
            if (r.ok) {
              const m = await r.json();
              if (m && m.files && typeof m.files === 'object') {
                this.manifest = { base: m.base || 'assets/audio/narration/', files: m.files };
                this.manifestState = 'ok';
                this._prefetchKey = null;                              // fetch the lines around the current time now
                return true;
              }
              gone = true; break;                                     // not a manifest: nothing to retry
            }
          } catch (e) { /* network error or timeout */ }
          finally { if (timer) clearTimeout(timer); }
          if (attempt < 2) await new Promise((res) => setTimeout(res, 700 * (attempt + 1)));
        }
      } catch (e) { /* */ }
      // lines fall back to the browser's voice meanwhile; a transient failure is retried in the background later
      this.manifestState = 'none';
      this._manifestRetryAt = gone ? null : now() + RETRY_S;
      return false;
    })();
    return this._manifestP;
  }

  _entry(id) { return this.manifest && id ? this.manifest.files[id] : null; }

  _fetch(id) {
    if (this.bytes.has(id)) return this.bytes.get(id);
    const entry = this._entry(id);
    if (!entry) return null;
    const file = typeof entry === 'string' ? entry : entry.file;
    const p = getWithRetry(this.sys.app.asset(this.manifest.base + file)).catch(() => null);
    this.bytes.set(id, p);
    if (this.bytes.size > KEEP) for (const k of this.bytes.keys()) { if (k !== id && k !== this.id) { this.bytes.delete(k); break; } }
    return p;
  }

  /** Decode a line's file (needs the AudioContext).  The result lands in this.decoded. */
  _decode(id) {
    const ctx = this.sys.ctx;
    if (!ctx || !this._entry(id)) return;
    this._expireFailure(id);
    if (this.decoded.has(id) || this.decoding.has(id)) return;
    const p = Promise.resolve(this._fetch(id))
      .then((ab) => (ab ? decode(ctx, ab) : null))
      .then((buf) => buf || null, () => null)
      .then((buf) => {
        this.decoding.delete(id); this.bytes.delete(id);          // the bytes were consumed (decodeAudioData detaches them)
        this.decoded.set(id, buf);
        if (buf) this.failedAt.delete(id); else { this.failedAt.set(id, now()); this.everFailed.add(id); }
        if (this.decoded.size > KEEP) for (const k of this.decoded.keys()) { if (k !== id && k !== this.id) { this.decoded.delete(k); break; } }
        // the line is waiting for exactly this file, the film is playing and has not just jumped: start now rather than on
        // the next frame (after a seek the start waits for update(), which knows the new line)
        const app = this.sys.app, t = app && app.time, n = this.narr;
        if (this.id === id && !this.tried && n && this.sys._on && t && t.mode === 'doc' && !this._seekPending
          && t.doc >= n.start && t.doc < n.end) this._tryStart(t);
      });
    this.decoding.set(id, p);
  }

  /** A recording that failed more than RETRY_S ago may be tried again (a transient network error). */
  _expireFailure(id) {
    const t = this.failedAt.get(id);
    if (t != null && now() - t > RETRY_S && this.decoded.get(id) === null) { this.decoded.delete(id); this.bytes.delete(id); this.failedAt.delete(id); }
  }

  /** The app's 'seek' event: the next update() treats the line as interrupted (restart at the new offset). */
  onSeek() { this._seekPending = true; }

  /**
   * Fetch (and, once there is an AudioContext, decode) the current line and the next few, so a line starts on its
   * first syllable.  lines = director.narration (sorted by start).  Cheap: recomputed twice a documentary second.
   */
  prefetch(lines, doc) {
    if (this.manifestState !== 'ok' || !lines || !lines.length) return;
    const key = `${Math.floor(doc * 2)}|${this.sys.ctx ? 1 : 0}`;
    if (key === this._prefetchKey) return;
    this._prefetchKey = key;
    let lo = 0, hi = lines.length - 1, i = lines.length;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (lines[mid].end > doc) { i = mid; hi = mid - 1; } else lo = mid + 1; }
    for (let k = i, n = 0; k < lines.length && n < AHEAD_N; k++) {
      const l = lines[k];
      if (l.start > doc + AHEAD_S && n > 0) break;
      if (!this._entry(l.id)) continue;
      n++;
      if (this.sys.ctx) this._decode(l.id); else this._fetch(l.id);
    }
  }

  _pickVoice() {
    if (this.voice !== undefined || !this.synth) return this.voice || null;
    const list = this.synth.getVoices ? this.synth.getVoices() : [];
    if (!list.length) return null;       // not loaded yet: try again on the next line
    this.voice = pickVoice(list);
    return this.voice;
  }

  /**
   * Call every frame.  narr = director.state.narration ({ id, text, start, end } in documentary seconds) or null.
   * Returns true while a voice is audible (the caller ducks the other buses).
   */
  update(narr, time, enabled) {
    const doc = time.doc;
    // a seek (the app's event, or the clock running backwards) restarts or drops the line; a camera cut does not, and
    // neither does the clock catching up after a slow frame (real drift is _keepInSync's business)
    const seeked = this._seekPending || (this.lastDoc != null && doc < this.lastDoc - 0.05);
    this._seekPending = false;
    this.lastDoc = doc;
    if (this.manifestState === 'none' && this._manifestRetryAt != null && now() > this._manifestRetryAt && this._app) {
      this._manifestRetryAt = null; this._manifestP = null; this.loadManifest(this._app, true);
    }
    const id = narr && enabled && time.mode === 'doc' ? narr.id : null;
    if (id !== this.id || (seeked && id)) {
      this.cancel();
      this.id = id; this.narr = id ? narr : null; this.tried = false;
    }
    // on a seek frame the documentary clock does not count the frame's (long) render: start on the next frame, in step
    // with the picture.  A camera cut does not need this: the documentary clock runs on through it.
    if (this.id && !this.tried) { if (!seeked) this._tryStart(time); }
    else if (this.src) this._keepInSync(time);
    return this.speaking;
  }

  _tryStart(time) {
    const narr = this.narr, id = narr.id, ctx = this.sys.ctx;
    const at = Math.max(0, time.doc - narr.start), window = Math.max(0.5, narr.end - narr.start), rate = time.rate || 1;
    // the list of recordings is still loading (a fraction of a second): wait for it rather than speak with another voice
    if (this.manifestState === 'idle' || this.manifestState === 'loading') { this.mode = 'wait'; return; }
    const entry = this._entry(id);
    if (entry) {
      if (!ctx) { this.mode = 'wait'; return; }                     // the context comes with the viewer's first tap
      // a context still suspended (resume() is asynchronous; a pause, a held-back autoplay): start on the first running
      // frame, at the picture's offset then, not on a frozen clock that would leave the voice behind
      if (!(this.sys.engine && this.sys.engine.offline) && ctx.state !== 'running') { this.mode = 'wait'; return; }
      this._expireFailure(id);
      if (!this.decoded.has(id)) {
        this._decode(id);
        // a file that already failed once and is being retried: speak this line now rather than risk losing it
        if (!(this.everFailed.has(id) && this.decoding.has(id))) { this.mode = 'wait'; return; }
      } else {
        const buffer = this.decoded.get(id);
        if (buffer) {
          this.tried = true;
          if (at > buffer.duration - 0.25) { this.mode = null; return; }   // too late for this line: wait for the next
          this._play(buffer, entry, at, rate);
          return;
        }
      }
      // the file failed to load or decode: fall through to the browser's voice
    }
    this.tried = true;
    this._speak(narr, time, at, window, rate);
  }

  _play(buffer, entry, at, rate) {
    const sys = this.sys, ctx = sys.ctx, src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = buffer; src.playbackRate.value = rate;
    g.gain.value = 0; g.gain.setTargetAtTime((entry && entry.gain) || 1, ctx.currentTime, 0.015);
    src.connect(g); g.connect(sys.engine.bus.narration);
    src.onended = () => { if (this.src === src) { this.src = null; this.speaking = false; } try { g.disconnect(); } catch (e) { /* */ } };
    src.start(ctx.currentTime, at);
    this.src = src; this.gain = g; this.speaking = true; this.mode = 'file';
    this._startCtx = ctx.currentTime; this._startAt = at; this._rate = rate;
  }

  /** A playing line follows the picture: a speed change retunes it, a drift (a context the browser held back) restarts it. */
  _keepInSync(time) {
    const ctx = this.sys.ctx, narr = this.narr;
    if (!ctx || !narr || ctx.state !== 'running') return;
    const rate = time.rate || 1;
    const heard = this._startAt + (ctx.currentTime - this._startCtx) * this._rate;
    if (rate !== this._rate) {                                        // re-anchor at the new speed
      try { this.src.playbackRate.value = rate; } catch (e) { /* */ }
      this._startAt = heard; this._startCtx = ctx.currentTime; this._rate = rate;
      return;
    }
    const want = time.doc - narr.start;
    if (Math.abs(heard - want) > DRIFT_S && this.src.buffer && want < this.src.buffer.duration - 0.25) {
      this._stopSource();
      this.tried = false;                                             // start again at the right offset next frame
    }
  }

  _speak(narr, time, elapsed, window, rate) {
    const synth = this.synth;
    if (!synth || typeof SpeechSynthesisUtterance === 'undefined' || !narr.text) { this.mode = null; return; }
    if (elapsed > Math.min(1.2, window * 0.3)) { this.mode = null; return; }   // do not start a line late (after a seek into its middle)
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

  pause() {
    // a recorded line stops now and starts again at the picture's offset on resume (buffers are cached): the context is
    // only suspended 220 ms after the fade, and the voice would otherwise come back that much ahead of the picture
    if (this.mode === 'file' && this.src) { this._stopSource(); this.tried = false; this.mode = null; return; }
    if (this.mode === 'tts' && this.synth && this.utter) { try { this.synth.pause(); } catch (e) { /* */ } }
  }
  resume() {
    if (this.mode !== 'tts' || !this.synth) return;
    try { this.synth.resume(); } catch (e) { /* */ }
    // some engines drop a paused utterance: if nothing is speaking any more, forget the line rather than hang "speaking"
    if (this.utter && !this.synth.speaking && !this.synth.pending) { this.utter = null; this.speaking = false; }
  }

  _stopSource() {
    if (!this.src) return;
    const s = this.src, g = this.gain, ctx = this.sys.ctx;
    this.src = null; this.speaking = false;
    try { g.gain.cancelScheduledValues(ctx.currentTime); g.gain.setTargetAtTime(0, ctx.currentTime, 0.03); s.stop(ctx.currentTime + 0.12); } catch (e) { /* */ }
  }

  /** Stop whatever is being said (seek, cut to another line, voice switched off, mode change). */
  cancel() {
    this._stopSource();
    if (this.utter || (this.mode === 'tts' && this.synth)) { this.utter = null; try { this.synth.cancel(); } catch (e) { /* */ } }
    this.id = null; this.narr = null; this.tried = false; this.mode = null; this.speaking = false;
  }
}
