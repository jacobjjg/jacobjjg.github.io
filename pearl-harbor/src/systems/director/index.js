// DIRECTOR - documentary playback: shots, the documentary-time -> sim-time mapping, camera rigs,
// captions / narration / title / label state for the HUD, audio, map and post systems.
//
//   const dir = app.getSystem('director');
//   dir.duration, dir.chapters, dir.shots, dir.narration, dir.state
//   dir.evaluate(docSeconds)   pure: { shot, index, u, tau, sim, scale, visual, pose, state, ended }
//   dir.loadScript(obj)  dir.validate()  dir.describe()  dir.previewRig(rig, sim, seconds)
//   dir.seekShot(id)  dir.seekChapter(id)  dir.nextChapter()  dir.prevChapter()  dir.nextShot()  dir.prevShot()
//
// The script format and every rig are documented in README.md (this directory).
// Everything is a pure function of documentary time: evaluate(t) never depends on what was
// evaluated before, so seeking, scrubbing and frame-exact capture all give identical pictures.
import * as THREE from 'three';
import { T, fmtClock, fmtDate, tokyo } from '../../core/timeutil.js';
import { clamp, hashString } from '../../core/math.js';
import { compileRig, makePose, Param, Anchor, easeFn, lookupEntity, findImpacts, findImpact, RIG_TYPES, RIG_DEFAULTS, EASES } from './rigs.js';

// ================================================================================================
// TUNABLES
// ================================================================================================
export const DIRECTOR_DEFAULTS = {
  shot: { transitionIn: 'cut', look: 'colour', letterbox: 0, clock: true, tokyoClock: false, mapInset: false, shake: 1, labels: null, caption: null, title: null },
  narration: { wordsPerSecond: 2.5, pad: 0.6, min: 1.6 },   // estimate of a line's length when `dur` is not given
  titleDur: 5,                // s a title card stays up when `dur` is not given
  autoLabelStep: 0.5,         // s - automatic labels are re-ranked on this documentary-time grid (no per-frame flicker)
  visualRate: 8,              // samples per second of the per-shot visual-clock table
  // camera used by strategic-map shots that give no rig: straight down on Oahu from far above, north up
  mapRig: { type: 'topdown', target: [0, 0, 0], height: 600000, fov: 30, safety: false },
  fallbackRig: { type: 'orbit', target: [0, 0, 0], dist: 2500, el: 25, az: 150 },
};

const SHOT_KEYS = new Set(['id', 'chapter', 'dur', 'sim', 'rig', 'transitionIn', 'transitionOut', 'caption', 'title', 'narration', 'labels', 'music', 'look', 'letterbox',
  'clock', 'tokyoClock', 'mapInset', 'map', 'shake', 'black', 'data', 'notes', 'overlay']);
const SCRIPT_KEYS = new Set(['meta', 'cast', 'defaults', 'chapters', 'shots', 'setup']);
const LOOKS = ['colour', 'newsreel'];
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const fmtDoc = (s) => { const m = Math.floor(s / 60); return `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}`; };
const fmtSim = (t) => `${fmtClock(t, true)}${t < 0 || t >= 86400 ? ` (${fmtDate(t, false).replace(', 1941', '')})` : ''}`;

const exploreState = () => ({
  mode: 'explore', shot: null, shotIndex: -1, chapter: null, chapterIndex: -1, t: 0, u: 0, sim: 0, scale: 1, caption: null, narration: null, labels: [],
  title: null, letterbox: 0, fade: 0, mapInset: false, clockVisible: true, tokyoClock: false, look: 'colour', music: null, map: null, dissolve: null, focus: 0, data: null, overlay: null, ended: false,
});

// ================================================================================================
// documentary time -> sim time
// ================================================================================================
/**
 * sim spec -> { t0, t1, at(u), scaleAt(u), mode }
 *   [t0, t1] | [t0, t1, ease]       span covered by the shot (equal = freeze, longer than dur = time-lapse, shorter = slow motion)
 *   '07:55' | 28500 | { at }         freeze               { at, scale: 1 }  run from `at` at `scale` sim-s per doc-s
 *   { from, to, ease } | { from, scale }                  'continue' | undefined | { continue: true, scale }  carry on from the previous shot
 *   { keys: [[u, time, ease?], ...], unit: 'u' | 's' }    speed ramp
 * Wherever a time is expected it may be a number, 'HH:MM[:SS[.s]]', 'YYYY-MM-DD HH:MM', or an event reference
 * { impact: 'id' | { target, kind, n }, offset: seconds } resolved against the battle plan.
 */
function compileSim(spec, dur, prevEnd, bag, timeRef) {
  const time = (v, what) => {
    const t = v && typeof v === 'object' && !Array.isArray(v) ? (timeRef ? timeRef(v, bag) : NaN) : T(v);
    if (!Number.isFinite(t)) { if (t !== -Infinity) bag.push(['error', `sim: cannot read ${what} ${JSON.stringify(v)}`]); return prevEnd; }
    return t;
  };
  let t0 = prevEnd, t1 = prevEnd + dur, e = null, keys = null;
  const useEase = (name) => { if (name == null) return; e = easeFn(name); if (!e) bag.push(['error', `sim: unknown easing "${name}"`]); };
  if (spec == null || spec === 'continue') { /* real time from the end of the previous shot */ }
  else if (typeof spec === 'number' || typeof spec === 'string') t0 = t1 = time(spec, 'time');
  else if (Array.isArray(spec)) {
    if (spec.length < 2 || spec.length > 3) bag.push(['error', 'sim: expected [t0, t1] or [t0, t1, ease]']);
    t0 = time(spec[0], 't0'); t1 = spec.length > 1 ? time(spec[1], 't1') : t0; useEase(spec[2]);
  } else if (typeof spec === 'object') {
    if (Array.isArray(spec.keys)) {
      const list = spec.keys.map((k) => (Array.isArray(k) ? [k[0], time(k[1], 'key time'), k[2]] : k));
      keys = new Param(list.length === 1 ? [[0, list[0][1]], [1, list[0][1]]] : spec.interp ? { keys: list, unit: spec.unit, interp: spec.interp } : { keys: list, unit: spec.unit }, prevEnd, dur);
      for (const p of keys.problems) bag.push(['error', `sim keys: ${p}`]);
      t0 = keys.at(0, 0); t1 = keys.at(1, dur);
    } else {
      if (spec.impact != null) spec = { at: { impact: spec.impact, offset: spec.offset }, scale: spec.scale, to: spec.to, ease: spec.ease };   // { impact, offset, scale } shorthand
      const from = spec.at != null ? spec.at : spec.from;
      t0 = spec.continue || from == null ? prevEnd : time(from, 'start');
      if (spec.to != null) t1 = time(spec.to, 'end');
      else t1 = t0 + dur * (spec.scale != null ? +spec.scale || 0 : (spec.at != null ? 0 : 1));
      useEase(spec.ease);
      for (const k of Object.keys(spec)) if (!['at', 'from', 'to', 'scale', 'ease', 'continue'].includes(k)) bag.push(['warn', `sim: unknown field "${k}"`]);
    }
  } else bag.push(['error', `sim: cannot read ${JSON.stringify(spec)}`]);

  const at = keys ? (u) => keys.at(clamp(u, 0, 1), clamp(u, 0, 1) * dur) : e ? (u) => t0 + (t1 - t0) * e(clamp(u, 0, 1)) : (u) => t0 + (t1 - t0) * clamp(u, 0, 1);
  const linear = !keys && !e;
  const k0 = (t1 - t0) / dur;
  const scaleAt = linear ? () => k0 : (u) => { const a = clamp(u - 1e-3, 0, 1), b = clamp(u + 1e-3, 0, 1); return (at(b) - at(a)) / ((b - a) * dur); };
  // sanity: time must not run backwards inside a shot
  let back = false, prev = at(0);
  for (let i = 1; i <= 24; i++) { const v = at(i / 24); if (v < prev - 1e-6) back = true; prev = v; }
  if (back) bag.push(['error', `sim: time runs backwards inside the shot (${fmtSim(t0)} -> ${fmtSim(t1)})`]);
  const mean = k0;
  const mode = Math.abs(mean) < 1e-9 ? 'freeze' : Math.abs(mean - 1) < 1e-3 && linear ? 'real time' : mean > 1 ? 'time-lapse' : mean < 1 ? 'slow motion' : 'ramped';
  return { t0, t1, at, scaleAt, linear, mean, mode };
}

function normTransition(t, bag, what) {
  if (t == null || t === 'cut') return { type: 'cut', dur: 0, out: 0 };
  if (t === 'fade') return { type: 'fade', dur: 1, out: 1 };
  if (t === 'dissolve') return { type: 'dissolve', dur: 1, out: 0 };
  if (typeof t === 'object') {
    if (isNum(t.fade) && t.fade >= 0) return { type: 'fade', dur: t.fade, out: isNum(t.out) ? Math.max(0, t.out) : t.fade };
    if (isNum(t.dissolve) && t.dissolve >= 0) return { type: 'dissolve', dur: t.dissolve, out: 0 };
  }
  bag.push(['error', `${what}: expected 'cut', { fade: seconds } or { dissolve: seconds }, got ${JSON.stringify(t)}`]);
  return { type: 'cut', dur: 0, out: 0 };
}

const ramp = (x) => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };

// ---- tactical overlays (shot field `overlay`) ---------------------------------------------------
// { routes: 'wave1' | 'wave2' | [groupIds] | { routes, mode, from, to, width, opacity },      -> map.setOverlay
//   radar:  true | { rings, lobe, plots, bearing, labels, opacity },                          -> radar.setOverlay
//   scope:  true | { visible, board, anchor, x, y, size, opacity } }                          -> radar.setScope
// Normalised once at compile time; `key` is what the director compares to know when to re-apply.
const OVERLAY_KEYS = ['routes', 'radar', 'scope'];
const RADAR_OFF = { rings: false, lobe: false, plots: false, bearing: false };
function normOverlay(o, bag) {
  if (o == null || o === false) return null;
  if (typeof o !== 'object' || Array.isArray(o)) { bag.push(['error', 'overlay must be an object { routes, radar, scope }']); return null; }
  for (const k of Object.keys(o)) if (!OVERLAY_KEYS.includes(k)) bag.push(['warn', `overlay: unknown field "${k}"`]);
  const out = { routes: null, radar: null, scope: null, key: '' };
  if (o.routes) out.routes = typeof o.routes === 'object' && !Array.isArray(o.routes) ? { mode: 'all', ...o.routes } : { routes: o.routes, mode: 'all' };
  if (out.routes) for (const k of ['from', 'to']) if (out.routes[k] != null) { const t = T(out.routes[k]); if (Number.isFinite(t)) out.routes[k] = t; else bag.push(['error', `overlay.routes.${k}: cannot read ${JSON.stringify(out.routes[k])}`]); }
  if (o.radar) out.radar = o.radar === true ? { rings: true, lobe: true, plots: true, bearing: true } : { ...RADAR_OFF, ...o.radar };
  if (o.scope) out.scope = o.scope === true ? { visible: true, board: false, anchor: 'br', x: 0.03, y: 0.05, size: 0.42 } : { visible: true, ...o.scope };
  out.key = JSON.stringify([out.routes, out.radar, out.scope]);
  return out.routes || out.radar || out.scope ? out : null;
}

// ================================================================================================
// The director system
// ================================================================================================
class Director {
  constructor() {
    this.id = 'director';
    this.order = 0;
    this.app = null;
    this.script = null; this.scriptName = null;
    this.duration = 0;
    this.chapters = [];        // [{ id, title, kicker, sub, start, end, index }]
    this.shots = [];           // compiled shots: { id, index, chapter, start, end, dur, sim: { t0, t1, at(u), scaleAt(u), mode, mean }, rigType, ... }
    this.narration = [];       // every narration line: [{ id, text, start, end, shot, ... }] (documentary seconds), sorted
    this.problems = [];        // last validate() result
    this.state = exploreState();
    this.options = { trueDissolve: true };
    this.pendingStart = null;  // documentary seconds requested by ?shot= / ?docu= (applied on the first frame)
    this._byId = new Map();
    this._starts = [];
    this._docState = { mode: 'doc' };
    this._ev = { pose: makePose(), state: this._docState };
    this._lastShot = null; this._lastChapter = null; this._ended = false; this._validated = false;
    this._cast = new Map(); this._castSize = -1;
    this._resolve = (id) => this.resolveId(id);
    this._auto = { key: '', list: [] };
    this._pose2 = makePose();
    this._dz = null;
  }

  // ---- lifecycle -----------------------------------------------------------------------------
  async init(app) {
    this.app = app;
    if (typeof window !== 'undefined' && window.__ph) window.__ph.director = this;
    const P = app.params;
    const forced = P && P.str ? P.str('script') : null;
    const here = (f) => new URL(f, import.meta.url).href;
    const candidates = forced
      ? [forced === 'demo' ? here('./script_demo.js') : new URL(forced, app.base || here('../../../')).href, here('./script_demo.js')]
      : [here('./script.js'), here('./script_demo.js')];
    for (const url of candidates) {
      try {
        // only 404 / 410 mean absent: a host that refuses HEAD (405, 501, or a probe the network turns down) still serves it
        let head = null;
        try { head = await fetch(url, { method: 'HEAD', cache: 'no-cache' }); } catch (e) { head = null; }
        if (head && !head.ok && (head.status === 404 || head.status === 410)) continue;
        const mod = await import(url);
        if (!mod.default || typeof mod.default !== 'object') throw new Error('script module must default-export the script object');
        this.loadScript(mod.default, { name: url.slice(url.lastIndexOf('/') + 1) });
        this._scriptUrl = url;
        break;
      } catch (e) {
        console.error(`[director] could not load ${url}:`, e);
        if (app.errors && app.dev) app.errors.push(`[director] could not load ${url}: ${e && e.message}`);
      }
    }
    if (!this.script) console.warn('[director] no script loaded');
    if (P && P.has) {
      if (P.has('shot')) this.pendingStart = { shot: P.str('shot') };
      else if (P.has('docu')) this.pendingStart = { t: P.num('docu', 0) };
    }
    app.events.on('ready', () => this._setup());
    if (app.dev) this._initDev(app);
  }

  dispose() {
    if (this._dom) { this._dom.root.remove(); this._dom = null; }
    if (this._onKey) window.removeEventListener('keydown', this._onKey);
    if (this._dz) this._disposeDissolve();
  }

  /** Replace the running script.  Returns the list of problems found (see validate()). */
  loadScript(script, { name = 'script' } = {}) {
    if (!script || typeof script !== 'object') throw new Error('loadScript: script object expected');
    this.script = script; this.scriptName = name;
    this._compile(script);
    this._lastShot = null; this._lastChapter = null; this._ended = false; this._validated = false;
    this._cast.clear(); this._castSize = -1; this._auto.key = '';
    if (this.app) {
      if (this.app.ready) this._setup();
      this.app.events.emit('director-script', { name, duration: this.duration, chapters: this.chapters });
    }
    return this.app && this.app.ready ? this.validate() : this._static.slice();
  }

  _setup() {
    const s = this.script;
    if (s && typeof s.setup === 'function') { try { s.setup(this.app, this); } catch (e) { console.error('[director] script setup failed', e); } }
    this._cast.clear(); this._castSize = -1;
    if (s && this._lateRefs) { this._compile(s); this._validated = false; }
  }

  /**
   * Re-resolve everything that depends on the world: runs the script's setup(), recompiles (event references in
   * sim times need app.plan) and re-validates on the next documentary frame.  Call it after registering entities
   * or setting app.plan later than the app's 'ready' event (dev fixtures do).
   */
  refresh() {
    if (!this.script) return;
    this._lateRefs = true;
    this._setup();
    this._auto.key = '';
  }

  /** Re-import the script module it was loaded from (authoring aid: edit the file, call reload(), keep your place). */
  async reload() {
    if (!this._scriptUrl) throw new Error('reload: the running script was not loaded from a module');
    this._reloads = (this._reloads || 0) + 1;
    const mod = await import(`${this._scriptUrl}?reload=${this._reloads}`);
    return this.loadScript(mod.default, { name: this.scriptName });
  }

  /** Impacts of the battle plan matching a query (see rigs.js findImpacts) - for anchoring shots to events. */
  findImpacts(query) { return findImpacts(this.app, query, this._resolve); }
  /** The roles of the script's cast and the entity ids they resolved to. */
  castList() { const o = {}; for (const k of Object.keys(this._castSpec || {})) o[k] = this.resolveId('@' + k); return o; }

  // ---- compile -------------------------------------------------------------------------------
  _compile(script) {
    const problems = [];
    const add = (level, shot, msg) => problems.push({ level, shot, msg });
    for (const k of Object.keys(script)) if (!SCRIPT_KEYS.has(k)) add('warn', null, `unknown script field "${k}"`);
    const defaults = { ...DIRECTOR_DEFAULTS.shot, ...(script.defaults || {}) };
    // event references in sim times need the battle plan, which is built after the director initialises:
    // until it exists they compile to "previous shot's end" and the script is recompiled when the app is ready.
    this._lateRefs = false;
    const timeRef = (ref, bag) => {
      if (ref.impact == null) return NaN;
      if (!this.app || !this.app.plan) { this._lateRefs = true; if (this.app && this.app.ready) bag.push(['error', `sim: ${JSON.stringify(ref)} needs the battle plan, which is not loaded`]); return -Infinity; }
      const imp = findImpact(this.app, ref.impact, this._resolve);
      if (!imp) { bag.push(['error', `sim: no impact matches ${JSON.stringify(ref.impact)}`]); return -Infinity; }
      return imp.t + (+ref.offset || 0);
    };

    // chapters
    const chapters = [], chById = new Map();
    if (!Array.isArray(script.chapters) || !script.chapters.length) add('error', null, 'script has no chapters');
    for (const c of script.chapters || []) {
      if (!c || typeof c.id !== 'string' || !c.id) { add('error', null, `chapter without an id: ${JSON.stringify(c)}`); continue; }
      if (chById.has(c.id)) { add('error', null, `duplicate chapter id "${c.id}"`); continue; }
      if (!c.title) add('warn', null, `chapter "${c.id}" has no title`);
      const ch = { id: c.id, title: c.title || c.id, kicker: c.kicker || '', sub: c.sub || '', start: null, end: null, index: chapters.length, shots: 0 };
      chapters.push(ch); chById.set(c.id, ch);
    }

    // shots
    const shots = [], byId = new Map(), narration = [];
    if (!Array.isArray(script.shots) || !script.shots.length) add('error', null, 'script has no shots');
    let start = 0, prevEnd = T('07:55'), visual0 = 0, music = null, musicStart = 0, lastChapterIndex = -1;
    (script.shots || []).forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') { add('error', `#${i + 1}`, 'shot is not an object'); return; }
      let id = raw.id;
      if (typeof id !== 'string' || !id) { id = `shot_${i + 1}`; add('error', id, `shot #${i + 1} has no id`); }
      if (byId.has(id)) { add('error', id, `duplicate shot id "${id}"`); id = `${id}__${i + 1}`; }
      const bag = [];
      for (const k of Object.keys(raw)) if (!SHOT_KEYS.has(k)) bag.push(['warn', `unknown shot field "${k}"`]);
      const get = (k) => (raw[k] !== undefined ? raw[k] : defaults[k]);

      let dur = raw.dur;
      if (!isNum(dur) || dur <= 0) { bag.push(['error', `dur must be a positive number of seconds, got ${JSON.stringify(dur)}`]); dur = 5; }

      // chapter
      let ch = chById.get(raw.chapter);
      if (raw.chapter == null) bag.push(['error', 'shot has no chapter']);
      else if (!ch) bag.push(['error', `unknown chapter "${raw.chapter}"`]);
      if (!ch) ch = chapters[Math.max(0, lastChapterIndex)] || null;
      if (ch) {
        if (ch.index < lastChapterIndex) bag.push(['error', `chapter "${ch.id}" appears again after chapter "${chapters[lastChapterIndex].id}" - shots of a chapter must be contiguous and in chapter order`]);
        if (ch.start == null) ch.start = start;
        ch.shots++; ch.end = start + dur;
        lastChapterIndex = Math.max(lastChapterIndex, ch.index);
      }

      const sim = compileSim(raw.sim, dur, prevEnd, bag, timeRef);
      if (i > 0 && sim.t0 < prevEnd - 1e-6 && raw.sim != null) bag.push(['info', `sim time steps back ${Math.round(prevEnd - sim.t0)} s from the previous shot (flashback)`]);

      // visual clock: integral of clamp(|scale|, 0, 2) over the shot, tabulated
      const M = clamp(Math.ceil(dur * DIRECTOR_DEFAULTS.visualRate), 8, 1200), vtab = new Float64Array(M + 1);
      for (let k = 0; k < M; k++) vtab[k + 1] = vtab[k] + clamp(Math.abs(sim.scaleAt((k + 0.5) / M)), 0, 2) * (dur / M);

      // rig
      const map = get('map') || null;
      if (map && typeof map !== 'object') bag.push(['error', 'map must be an object (it is handed to the map system)']);
      let rigSpec = raw.rig;
      if (rigSpec == null) { rigSpec = map ? DIRECTOR_DEFAULTS.mapRig : DIRECTOR_DEFAULTS.fallbackRig; if (!map) bag.push(['error', 'shot has no rig (only strategic-map shots may omit it)']); }
      const rig = compileRig(rigSpec, { dur, resolve: this._resolve });
      for (const p of rig.problems) bag.push(['error', `rig: ${p}`]);

      const tin = normTransition(get('transitionIn'), bag, 'transitionIn');
      const tout = raw.transitionOut != null ? normTransition(raw.transitionOut, bag, 'transitionOut') : null;
      if (tout && tout.type === 'dissolve') bag.push(['error', 'transitionOut can only be a fade (put a dissolve on the next shot\'s transitionIn)']);
      if (tin.dur > dur) bag.push(['warn', `transitionIn (${tin.dur} s) is longer than the shot (${dur} s)`]);

      // look / letterbox / flags
      const look = get('look');
      if (!LOOKS.includes(look)) bag.push(['error', `look must be one of ${LOOKS.join(' | ')}, got ${JSON.stringify(look)}`]);
      const letterbox = new Param(get('letterbox'), 0, dur);
      for (const p of letterbox.problems) bag.push(['error', `letterbox: ${p}`]);
      if (letterbox.constant && (letterbox.v < 0 || letterbox.v > 1)) bag.push(['error', 'letterbox must be 0..1']);
      const black = new Param(raw.black === true ? 1 : raw.black === false ? 0 : raw.black, 0, dur);
      for (const p of black.problems) bag.push(['error', `black: ${p}`]);
      let shake = get('shake');
      if (!isNum(shake) || shake < 0 || shake > 1) { bag.push(['error', `shake must be 0..1, got ${JSON.stringify(shake)}`]); shake = clamp(+shake || 0, 0, 1); }

      // caption
      let caption = get('caption');
      if (typeof caption === 'string') caption = { place: caption };
      if (caption != null && (typeof caption !== 'object' || (!caption.place && !caption.time))) { bag.push(['error', 'caption must be { place, time } or null']); caption = null; }
      if (caption) {
        const at = isNum(caption.at) ? caption.at : 0;
        caption = { place: caption.place || '', time: caption.time == null ? null : caption.time, sub: caption.sub || '', at, end: isNum(caption.dur) ? at + caption.dur : Infinity, cache: null };
        if (caption.at >= dur) bag.push(['warn', 'caption starts after the shot ends']);
      }

      // title card
      let title = get('title');
      if (title === 'chapter' || (title && title.chapter)) {
        const o = title === 'chapter' ? {} : title;
        title = ch ? { kicker: ch.kicker, text: ch.title, sub: ch.sub, at: o.at, dur: o.dur } : null;
      } else if (typeof title === 'string') title = { text: title };
      if (title != null && (typeof title !== 'object' || !title.text)) { bag.push(['error', 'title must be { kicker, text, sub, at, dur }, "chapter" or null']); title = null; }
      if (title) {
        const at = isNum(title.at) ? title.at : 0, td = isNum(title.dur) ? title.dur : Math.min(DIRECTOR_DEFAULTS.titleDur, dur - at);
        if (at + td > dur + 1e-6) bag.push(['warn', `title card (${at} + ${td} s) runs past the end of the shot (${dur} s)`]);
        title = { id, kicker: title.kicker || '', text: title.text, sub: title.sub || '', start: start + at, end: start + at + td };
      }

      // narration
      const lines = raw.narration == null ? [] : Array.isArray(raw.narration) ? raw.narration : [raw.narration];
      lines.forEach((ln, k) => {
        if (typeof ln === 'string') ln = { text: ln };
        if (!ln || typeof ln.text !== 'string' || !ln.text.trim()) { bag.push(['error', `narration #${k + 1} has no text`]); return; }
        const N = DIRECTOR_DEFAULTS.narration;
        const at = isNum(ln.at) ? ln.at : 0;
        if (ln.at != null && !isNum(ln.at)) bag.push(['error', `narration "${ln.id || k + 1}": at must be seconds into the shot`]);
        if (at >= dur) bag.push(['warn', `narration "${ln.id || k + 1}" starts at ${at} s, after the shot ends (${dur} s)`]);
        const est = Math.max(N.min, ln.text.trim().split(/\s+/).length / N.wordsPerSecond + N.pad);
        const nd = isNum(ln.dur) && ln.dur > 0 ? ln.dur : est;
        if (!ln.id) bag.push(['warn', `narration #${k + 1} has no id (audio files and subtitles are keyed by id)`]);
        const { at: _a, dur: _d, ...rest } = ln;
        narration.push({ ...rest, id: ln.id || `${id}_n${k + 1}`, text: ln.text, start: start + at, end: start + at + nd, shot: id, estimated: !(isNum(ln.dur) && ln.dur > 0) });
      });

      // labels
      let labels = get('labels'), auto = null, labelOpts = null;
      if (labels == null) labels = [];
      else if (Array.isArray(labels)) {
        // round 6 (additive): an entry may be { id, pin: [x, y, z] (model frame of a ship: where its pin goes), text, sub }
        const ok = (x) => typeof x === 'string' || (x && typeof x === 'object' && typeof x.id === 'string');
        if (labels.some((x) => !ok(x))) { bag.push(['error', 'labels must be entity ids or { id, pin, text, sub }']); labels = labels.filter(ok); }
        for (const x of labels) if (typeof x === 'object') {
          (labelOpts || (labelOpts = {}))[x.id] = { pin: Array.isArray(x.pin) && x.pin.length === 3 && x.pin.every(isNum) ? x.pin.slice() : null, text: typeof x.text === 'string' ? x.text : null, sub: typeof x.sub === 'string' ? x.sub : null,
            at: isNum(x.at) ? x.at : 0, end: isNum(x.dur) ? (isNum(x.at) ? x.at : 0) + x.dur : Infinity };   // shown from `at` for `dur` s of the shot
        }
        labels = labels.map((x) => (typeof x === 'string' ? x : x.id));
      }
      else if (typeof labels === 'object' && (isNum(labels.auto) || Array.isArray(labels.ids))) {
        auto = isNum(labels.auto) && labels.auto > 0 ? { n: Math.floor(labels.auto), kinds: labels.kinds || ['ship', 'aircraft', 'place'], side: labels.side || null, maxDist: isNum(labels.maxDist) ? labels.maxDist : Infinity } : null;
        labels = Array.isArray(labels.ids) ? labels.ids.slice() : [];
      } else { bag.push(['error', 'labels must be [entityIds] or { auto: n }']); labels = []; }

      // music is sticky: an omitted cue continues the previous shot's, null is silence
      if (raw.music !== undefined && raw.music !== music) { music = raw.music; musicStart = start; }

      const shot = {
        id, index: shots.length, chapter: ch ? ch.id : null, chapterIndex: ch ? ch.index : -1, start, end: start + dur, dur, sim, scale: sim.mean,
        visual0, vtab, rig, rigType: rig.type, rigSpec, hasRig: raw.rig != null, tin, tout, look: LOOKS.includes(look) ? look : 'colour', letterbox, shake, black, data: raw.data !== undefined ? raw.data : null, overlay: normOverlay(get('overlay'), bag),
        clock: !!get('clock'), tokyoClock: !!get('tokyoClock'), mapInset: !!get('mapInset'), map: map && typeof map === 'object' ? { ...map, u: 0, t: 0, dur, shot: id } : null,
        caption, title, labels, labelOpts, auto, music: music == null ? null : { cue: music, start: musicStart },
        notes: raw.notes || '', seed: hashString(id) % 4093, raw, ctx: null, trueDissolve: false,
      };
      shots.push(shot); byId.set(id, shot);
      for (const [level, msg] of bag) add(level, id, msg);
      start += dur; prevEnd = sim.t1; visual0 += vtab[M];
    });

    // transitions that depend on the neighbour
    for (let i = 1; i < shots.length; i++) {
      const a = shots[i - 1], b = shots[i];
      if (b.tin.type === 'dissolve') {
        // a real cross-dissolve needs ONE world state: both shots must share the same sim time and be 3D shots
        b.sameSim = Math.abs(a.sim.t1 - b.sim.t0) < 0.05;
        b.trueDissolve = b.sameSim && !a.map && !b.map;
        if (b.tin.dur / 2 > a.dur) add('warn', b.id, 'dissolve is longer than the previous shot can cover');
      }
      if (b.tin.type === 'fade' && b.tin.out > a.dur) add('warn', b.id, 'fade-out is longer than the previous shot');
    }
    if (shots.length && shots[0].tin.type === 'dissolve') add('warn', shots[0].id, 'the first shot cannot dissolve in - it fades in from black');

    const duration = start;
    for (const ch of chapters) if (!ch.shots) add('warn', null, `chapter "${ch.id}" has no shots`);
    let next = duration;
    for (let i = chapters.length - 1; i >= 0; i--) { const c = chapters[i]; if (c.start == null) { c.start = next; c.end = next; } next = c.start; }

    // narration: sorted, unique ids, no overlaps
    narration.sort((a, b) => a.start - b.start);
    const seen = new Set();
    narration.forEach((n, i) => {
      if (seen.has(n.id)) add('error', n.shot, `duplicate narration id "${n.id}"`);
      seen.add(n.id);
      const nx = narration[i + 1];
      if (nx && n.end > nx.start + 1e-6) add('error', n.shot, `narration "${n.id}" (${fmtDoc(n.start)}-${fmtDoc(n.end)}${n.estimated ? ', length estimated from the text' : ''}) overlaps "${nx.id}" which starts at ${fmtDoc(nx.start)}`);
      if (n.end > duration + 1e-6) add('warn', n.shot, `narration "${n.id}" runs ${(n.end - duration).toFixed(1)} s past the end of the film`);
    });

    // cast
    this._castSpec = script.cast && typeof script.cast === 'object' ? script.cast : {};

    this.shots = shots; this._byId = byId; this._starts = shots.map((s) => s.start);
    this.chapters = chapters.map(({ shots: _n, ...c }) => c);
    this.narration = narration;
    this.duration = duration;
    this._static = problems;
    this.problems = problems.slice();
  }

  // ---- cast: named roles -> entity ids ---------------------------------------------------------
  /** '@role' -> the entity id cast in that role (first existing candidate); other ids pass through. */
  resolveId(id) {
    if (typeof id !== 'string' || id.charCodeAt(0) !== 64 /* @ */) return id;
    const reg = this.app && this.app.registry, size = reg ? reg.byId.size : 0;
    if (size !== this._castSize) { this._cast.clear(); this._castSize = size; }
    let r = this._cast.get(id);
    if (r !== undefined) return r;
    const spec = this._castSpec ? this._castSpec[id.slice(1)] : undefined;
    r = id;
    if (spec === undefined) r = id;
    else if (typeof spec === 'string') r = spec;
    else if (Array.isArray(spec)) r = spec.find((c) => reg && reg.has(c)) || spec[0] || id;
    else if (spec && typeof spec === 'object') r = this._castFind(spec) || (Array.isArray(spec.or) ? spec.or.find((c) => reg && reg.has(c)) || spec.or[0] : null) || id;
    this._cast.set(id, r);
    return r;
  }

  // { find: { kind, side, type, ... }, at: time, near: anchor, or: [fallback ids] } -> the matching entity that is active at `at`, nearest to `near`
  _castFind(spec) {
    const reg = this.app && this.app.registry;
    if (!reg || !spec.find) return null;
    const f = spec.find, at = spec.at != null ? T(spec.at) : T('07:55');
    const list = f.kind ? reg.list(f.kind) : reg.list();
    let near = null;
    if (spec.near != null) near = new Anchor(spec.near, {}).at({ u: 0, sec: 0, sim: at, app: this.app, resolve: (x) => x }, new THREE.Vector3());
    let best = null, bestD = Infinity;
    const p = new THREE.Vector3();
    for (const e of list) {
      let ok = true;
      for (const k in f) {
        const want = f[k], have = e[k] !== undefined ? e[k] : e.info ? e.info[k] : undefined;
        if (want instanceof RegExp ? !want.test(String(have)) : have !== want) { ok = false; break; }
      }
      if (!ok || (e.isActive && !e.isActive(at))) continue;
      const d = near ? e.getPosition(at, p).distanceTo(near) : (best ? (e.id < best.id ? -1 : 1) : 0);
      if (d < bestD) { best = e; bestD = near ? d : 0; }
    }
    return best ? best.id : null;
  }

  // ---- lookup helpers ---------------------------------------------------------------------------
  shot(id) { return this._byId.get(id) || null; }
  indexAt(docTime) {
    const s = this._starts; let lo = 0, hi = s.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (s[mid] <= docTime) lo = mid; else hi = mid - 1; }
    return lo;
  }
  shotAt(docTime) { return this.shots[this.indexAt(docTime)] || null; }
  chapterAt(docTime) { const s = this.shotAt(docTime); return s ? this.chapters[s.chapterIndex] || null : null; }
  /** documentary time of a sim instant inside a shot (or null) - handy for "jump to 08:06". */
  docTimeOfSim(sim, shotId) {
    for (const s of shotId ? [this.shot(shotId)].filter(Boolean) : this.shots) {
      if (sim < Math.min(s.sim.t0, s.sim.t1) || sim > Math.max(s.sim.t0, s.sim.t1)) continue;
      let lo = 0, hi = 1;
      for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (s.sim.at(m) < sim) lo = m; else hi = m; }
      return s.start + lo * s.dur;
    }
    return null;
  }

  // ---- transport helpers ------------------------------------------------------------------------
  seekShot(id, offset = 0) { const s = typeof id === 'number' ? this.shots[id] : this.shot(id); if (!s) { console.warn(`[director] unknown shot "${id}"`); return false; } this.app.seekDoc(s.start + clamp(offset, 0, s.dur)); return true; }
  seekChapter(id) { const c = typeof id === 'number' ? this.chapters[id] : this.chapters.find((x) => x.id === id); if (!c) { console.warn(`[director] unknown chapter "${id}"`); return false; } this.app.seekDoc(c.start); return true; }
  nextShot() { const i = this.indexAt(this.app.time.doc); if (i + 1 < this.shots.length) this.app.seekDoc(this.shots[i + 1].start); }
  prevShot() { const t = this.app.time.doc, i = this.indexAt(t); this.app.seekDoc(this.shots[t - this.shots[i].start > 1 || i === 0 ? i : i - 1].start); }
  nextChapter() { const c = this.chapterAt(this.app.time.doc); if (c && c.index + 1 < this.chapters.length) this.app.seekDoc(this.chapters[c.index + 1].start); }
  prevChapter() { const t = this.app.time.doc, c = this.chapterAt(t); if (!c) return; this.app.seekDoc(this.chapters[t - c.start > 2 || c.index === 0 ? c.index : c.index - 1].start); }

  // ---- evaluate (PURE) ----------------------------------------------------------------------------
  /**
   * Everything the film is at documentary time `docTime` (seconds).  Pure: no dependence on previous calls.
   * Returns { shot (compiled shot), index, u (0..1), tau (s into the shot), sim, scale, visual, pose, state, ended }.
   * Pass `out` (a previous result) to reuse its pose / state objects.
   */
  evaluate(docTime, out = {}) {
    const shots = this.shots;
    if (!shots.length) return null;
    const total = this.duration;
    const ended = docTime >= total;
    const d = clamp(Number.isFinite(docTime) ? docTime : 0, 0, total);
    const index = ended ? shots.length - 1 : this.indexAt(d), s = shots[index];
    const tau = clamp(d - s.start, 0, s.dur), u = tau / s.dur;
    const sim = s.sim.at(u), scale = ended ? 0 : s.sim.scaleAt(u);
    const M = s.vtab.length - 1, vx = u * M, vi = Math.min(M - 1, Math.floor(vx));
    const visual = s.visual0 + s.vtab[vi] + (s.vtab[vi + 1] - s.vtab[vi]) * (vx - vi);

    const pose = this._evalPose(s, u, tau, sim, scale, out.pose || makePose());

    // ---- transitions: black level and dissolve ------------------------------------------------
    let fade = 0, dissolve = null;
    const rem = s.dur - tau, next = shots[index + 1], prev = shots[index - 1];
    const tin = s.tin;
    if (tin.type === 'fade' && tau < tin.dur) fade = Math.max(fade, 1 - ramp(tau / tin.dur));
    if (tin.type === 'dissolve' && tin.dur > 0 && tau < tin.dur) {
      if (!prev) fade = Math.max(fade, 1 - ramp(tau / tin.dur));
      else if (s.trueDissolve && this.options.trueDissolve && this._dissolveOK !== false) {
        const mix = ramp(tau / tin.dur);
        dissolve = out.dissolve || {};
        dissolve.from = prev.id; dissolve.to = s.id; dissolve.mix = mix;
        dissolve.pose = this._evalPose(prev, (prev.dur + tau) / prev.dur, prev.dur + tau, sim, scale, dissolve.pose || makePose());
      } else if (tau < tin.dur / 2) fade = Math.max(fade, 1 - ramp(tau / (tin.dur / 2)));
    }
    if (s.tout && s.tout.type === 'fade' && rem < s.tout.dur) fade = Math.max(fade, 1 - ramp(rem / s.tout.dur));
    if (next && !ended) {
      const t = next.tin;
      if (t.type === 'fade' && t.out > 0 && rem < t.out) fade = Math.max(fade, 1 - ramp(rem / t.out));
      if (t.type === 'dissolve' && !(next.trueDissolve && this.options.trueDissolve && this._dissolveOK !== false) && rem < t.dur / 2) fade = Math.max(fade, 1 - ramp(rem / (t.dur / 2)));
    }

    // ---- state ----------------------------------------------------------------------------------
    const st = out.state || {};
    st.mode = 'doc';
    st.shot = s.id; st.shotIndex = index; st.chapter = s.chapter; st.chapterIndex = s.chapterIndex;
    st.t = d; st.u = u; st.duration = total; st.sim = sim; st.scale = scale;
    // caption
    let cap = null;
    const c = s.caption;
    if (c && tau >= c.at && tau < c.end) {
      const auto = typeof c.time === 'string' && c.time.startsWith('auto');
      const time = c.time == null ? '' : auto ? fmtClock(sim, c.time === 'auto:s') : String(c.time);
      const date = fmtDate(sim);
      cap = c.cache;
      if (!cap || cap.time !== time || cap.date !== date) cap = c.cache = { id: s.id, place: c.place, time, date, sub: c.sub, tokyo: tokyo(sim).clock };
    }
    st.caption = cap;
    st.narration = this.narrationAt(d);
    st.labels = s.auto ? this._autoLabels(s, d) : this._labelIds(s, tau);
    st.labelOpts = s.labelOpts ? this._labelOpts(s) : null;
    st.title = s.title && d >= s.title.start && d < s.title.end ? s.title : null;
    st.letterbox = clamp(s.letterbox.at(u, tau), 0, 1);
    st.fade = s.black.constant && s.black.v === 0 ? fade : Math.max(fade, clamp(s.black.at(u, tau), 0, 1));
    st.focus = pose.position.distanceTo(pose.target);
    st.data = s.data;
    st.overlay = s.overlay;
    st.mapInset = s.mapInset; st.clockVisible = s.clock; st.tokyoClock = s.tokyoClock;
    st.look = s.look; st.music = s.music;
    if (s.map) { s.map.u = u; s.map.t = tau; }
    st.map = s.map;
    st.dissolve = dissolve;
    st.ended = ended;

    out.shot = s; out.index = index; out.u = u; out.tau = tau; out.sim = sim; out.scale = scale; out.visual = visual;
    out.pose = pose; out.state = st; out.dissolve = dissolve || out.dissolve; out.ended = ended;
    return out;
  }

  _evalPose(s, u, tau, sim, scale, pose) {
    const app = this.app;
    const ctx = s.ctx || (s.ctx = { u: 0, sec: 0, dur: s.dur, sim: 0, app, simAt: (uu) => s.sim.at(uu), aspect: 16 / 9, seed: s.seed, shake: s.shake, scale: 1, resolve: this._resolve });
    ctx.app = app; ctx.u = u; ctx.sec = tau; ctx.sim = sim; ctx.scale = scale;
    ctx.aspect = app && app.camera ? app.camera.aspect : 16 / 9;
    return s.rig.eval(ctx, pose);
  }

  /** the narration line being spoken at documentary time t, or null. */
  narrationAt(t) {
    const n = this.narration;
    let lo = 0, hi = n.length - 1, i = -1;
    while (lo <= hi) { const mid = (lo + hi) >> 1; if (n[mid].start <= t) { i = mid; lo = mid + 1; } else hi = mid - 1; }
    return i >= 0 && t < n[i].end ? n[i] : null;
  }

  /** per-label options keyed by the resolved entity id ({ pin, text, sub }; round 6), or null. */
  _labelOpts(s) {
    const size = this.app && this.app.registry ? this.app.registry.byId.size : 0;
    if (!s._labelOptsR || s._labelOptsSize !== size) {
      s._labelOptsR = {};
      for (const raw in s.labelOpts) s._labelOptsR[this._resolve(raw)] = s.labelOpts[raw];
      s._labelOptsSize = size;
    }
    return s._labelOptsR;
  }

  _labelIds(s, tau) {
    const size = this.app && this.app.registry ? this.app.registry.byId.size : 0;
    if (!s._labels || s._labelsSize !== size) { s._labels = s.labels.map(this._resolve); s._labelsSize = size; s._labelsW = null; }
    if (!s.labelOpts || !Number.isFinite(tau)) return s._labels;
    // labels with an `at` / `dur` window (round 6): one cached array per visible subset, so no per-frame allocation
    let mask = 0;
    for (let i = 0; i < s.labels.length; i++) { const o = s.labelOpts[s.labels[i]]; if (!o || (tau >= o.at && tau < o.end)) mask |= 1 << i; }
    if (mask === (1 << s.labels.length) - 1) return s._labels;
    const cache = s._labelsW || (s._labelsW = new Map());
    let arr = cache.get(mask);
    if (!arr) { arr = s._labels.filter((_, i) => mask & (1 << i)); cache.set(mask, arr); }
    return arr;
  }

  // automatic labels: the n most prominent entities in frame, re-ranked on a coarse documentary-time grid
  _autoLabels(s, d) {
    const step = DIRECTOR_DEFAULTS.autoLabelStep;
    const q = Math.max(s.start, Math.floor(d / step) * step);
    const key = `${s.id}:${q.toFixed(3)}:${this.app.registry.byId.size}`;
    if (this._auto.key === key) return this._auto.list;
    const tau = q - s.start, u = tau / s.dur, sim = s.sim.at(u);
    const pose = this._evalPose(s, u, tau, sim, s.sim.scaleAt(u), this._pose2);
    const inv = _q1.copy(pose.quaternion).invert();
    const th = Math.tan((pose.fov * Math.PI) / 360), aspect = this.app.camera.aspect || 16 / 9;
    const fixed = this._labelIds(s), cands = [];
    for (const kind of s.auto.kinds) {
      for (const e of this.app.registry.list(kind)) {
        if (fixed.includes(e.id) || (s.auto.side && e.side !== s.auto.side) || (e.isActive && !e.isActive(sim))) continue;
        const p = _v1.copy(e.getPosition(sim, _v2)).sub(pose.position);
        const dist = p.length();
        if (dist > s.auto.maxDist) continue;
        p.applyQuaternion(inv);
        if (p.z > -1) continue;
        const nx = p.x / (-p.z * th * aspect), ny = p.y / (-p.z * th);
        if (Math.abs(nx) > 0.92 || Math.abs(ny) > 0.88) continue;
        const size = (e.radius || 10) / (dist * th);          // apparent radius as a fraction of the half frame height
        if (size < 0.004) continue;
        const centre = 1 - 0.5 * Math.hypot(nx, ny);
        cands.push({ id: e.id, score: Math.min(size, 0.5) * centre * (kind === 'aircraft' ? 1.6 : kind === 'place' ? 0.5 : 1) });
      }
    }
    cands.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    this._auto.key = key;
    return (this._auto.list = [...fixed, ...cands.slice(0, s.auto.n).map((c) => c.id)]);
  }

  // ---- per frame --------------------------------------------------------------------------------
  update(app) {
    const time = app.time;
    if (this.pendingStart && this.shots.length && (app.dev || time.mode === 'doc')) {
      const p = this.pendingStart; this.pendingStart = null;
      if (p.shot != null) { if (!this.seekShot(p.shot)) app.seekDoc(0); } else app.seekDoc(p.t || 0);
    }
    if (time.mode !== 'doc' || !this.shots.length) {
      this._applyOverlay(app, null);
      if (this.state.mode !== 'explore') { this.state = exploreState(); this._lastShot = null; this._lastChapter = null; this._ended = false; if (this._dz) this._dz.quad.visible = false; }
      if (this._dom) this._devUpdate(app, null);
      return;
    }
    if (!this._validated) {
      this._validated = true;
      const problems = this.validate();
      if (app.dev) this._report(problems);
    }
    if (time.doc >= this.duration) time.doc = this.duration;
    else if (time.doc < 0) time.doc = 0;
    const ev = this.evaluate(time.doc, this._ev);
    time.sim = ev.sim;
    time.scale = time.playing && !ev.ended ? ev.scale * time.rate : 0;
    time.visual = ev.visual;

    const cam = app.camera, pose = ev.pose;
    cam.position.copy(pose.position);
    cam.quaternion.copy(pose.quaternion);
    if (Math.abs(cam.fov - pose.fov) > 1e-6) { cam.fov = pose.fov; cam.updateProjectionMatrix(); }

    this.state = ev.state;
    const s = ev.shot;
    if (s.id !== this._lastShot) {
      const from = this._lastShot;
      this._lastShot = s.id;
      app._seekFlag = true;      // a cut is a discontinuity for every history-keeping system (time.jumped = true this frame)
      app.events.emit('cut', { shot: s.id, from, index: s.index, chapter: s.chapter, t: time.doc, sim: ev.sim, transition: s.tin.type });
      if (s.chapter !== this._lastChapter) { this._lastChapter = s.chapter; app.events.emit('chapter', { chapter: s.chapter, index: s.chapterIndex, t: time.doc }); }
    }
    if (ev.ended && !this._ended) { this._ended = true; app.events.emit('ended', { t: this.duration }); }
    else if (!ev.ended) this._ended = false;

    this._applyOverlay(app, s.overlay);
    this._updateDissolve(app, ev.state.dissolve);
    if (this._dom) this._devUpdate(app, ev);
  }

  /**
   * Switch the tactical overlays of the map and radar systems to what the current shot asks for (shot field
   * `overlay`).  A pure function of the current shot: applied when the wanted set changes, cleared when a shot
   * has none and when the film is left for explore mode.  Never touches overlays it did not switch on itself.
   */
  _applyOverlay(app, ov) {
    const key = ov ? ov.key : '';
    if (key === (this._ovKey || '')) return;
    const had = this._ovOn || { routes: false, radar: false, scope: false };
    const map = app.getSystem('map'), radar = app.getSystem('radar');
    try {
      if (map && map.setOverlay && ((ov && ov.routes) || had.routes)) map.setOverlay(ov && ov.routes ? ov.routes : { routes: null });
      if (radar && radar.setOverlay && ((ov && ov.radar) || had.radar)) radar.setOverlay(ov && ov.radar ? ov.radar : RADAR_OFF);
      if (radar && radar.setScope && ((ov && ov.scope) || had.scope)) radar.setScope(ov && ov.scope ? ov.scope : { visible: false });
    } catch (e) { console.warn('[director] overlay failed:', e); }
    this._ovKey = key;
    this._ovOn = { routes: !!(ov && ov.routes), radar: !!(ov && ov.radar), scope: !!(ov && ov.scope) };
  }

  // ---- true cross-dissolve (same sim time on both sides) -----------------------------------------
  // The outgoing shot's camera is rendered into an HDR target right before the frame's main render and
  // laid over the picture with falling opacity.  Costs one extra scene render per frame, only while a
  // dissolve is running.  If anything about it fails it switches itself off and dissolves dip through black.
  _updateDissolve(app, dz) {
    if (!dz) { if (this._dz) this._dz.quad.visible = false; return; }
    try {
      if (!this._dz) this._initDissolve(app);
      if (app.renderFn !== this._dz.hook) { this._dz.inner = app.renderFn; app.renderFn = this._dz.hook; }
      this._dz.active = dz;
    } catch (e) {
      console.warn('[director] cross-dissolve unavailable, using a dip to black:', e);
      this._dissolveOK = false;
    }
  }

  _initDissolve(app) {
    const size = app.renderer.getDrawingBufferSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(Math.max(2, size.x), Math.max(2, size.y), { type: THREE.HalfFloatType, depthBuffer: true, samples: (app.quality && app.quality.msaa) || 0 });
    rt.texture.colorSpace = THREE.LinearSRGBColorSpace;
    const mat = new THREE.MeshBasicMaterial({ map: rt.texture, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: true });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
    quad.frustumCulled = false; quad.renderOrder = 1e9; quad.visible = false; quad.name = 'director-dissolve';
    app.camera.add(quad);
    const dz = (this._dz = { rt, mat, quad, active: null, inner: null, hook: null });
    dz.hook = (a) => {
      const d = dz.active;
      dz.active = null;
      if (d && this._dissolveOK !== false) {
        try {
          const r = a.renderer, cam = a.camera;
          r.getDrawingBufferSize(size);
          if (rt.width !== size.x || rt.height !== size.y) rt.setSize(size.x, size.y);
          // outgoing camera (same projection apart from its lens)
          const keepP = _v1.copy(cam.position), keepQ = _q1.copy(cam.quaternion), keepF = cam.fov;
          cam.position.copy(d.pose.position); cam.quaternion.copy(d.pose.quaternion); cam.fov = d.pose.fov; cam.updateProjectionMatrix();
          quad.visible = false;
          cam.updateMatrixWorld(true);
          const prevTarget = r.getRenderTarget();
          r.setRenderTarget(rt); r.clear(); r.render(a.scene, cam); r.setRenderTarget(prevTarget);
          cam.position.copy(keepP); cam.quaternion.copy(keepQ); cam.fov = keepF; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
          // full-frame quad just in front of the near plane, in camera space
          const z = cam.near * 2, h = Math.tan((cam.fov * Math.PI) / 360) * z;
          quad.position.set(0, 0, -z); quad.scale.set(h * cam.aspect, h, 1); quad.updateMatrixWorld(true);
          mat.opacity = 1 - d.mix; quad.visible = mat.opacity > 0.002;
        } catch (e) {
          console.warn('[director] cross-dissolve failed, using a dip to black from now on:', e);
          this._dissolveOK = false; quad.visible = false;
        }
      } else quad.visible = false;
      if (dz.inner) dz.inner(a); else a.renderer.render(a.scene, a.camera);
    };
  }

  _disposeDissolve() {
    const dz = this._dz; this._dz = null;
    if (this.app && this.app.renderFn === dz.hook) this.app.renderFn = dz.inner;
    dz.quad.removeFromParent(); dz.quad.geometry.dispose(); dz.mat.dispose(); dz.rt.dispose();
  }

  // ---- validation ---------------------------------------------------------------------------------
  /**
   * Check the loaded script.  Returns [{ level: 'error' | 'warn' | 'info', shot: id | null, msg }].
   * Static checks (structure, times, narration overlaps, unknown fields) always run; entity checks need the
   * registry, so call it after the app is ready (the director does so itself on the first documentary frame).
   */
  validate() {
    const out = (this._static || []).slice();
    const add = (level, shot, msg) => out.push({ level, shot, msg });
    const reg = this.app && this.app.registry;
    if (!this.script) { add('error', null, 'no script loaded'); return (this.problems = out); }
    if (reg) {
      for (const name of Object.keys(this._castSpec || {})) {
        const id = this.resolveId('@' + name);
        if (!lookupEntity(this.app, id)) add('warn', null, `cast "@${name}": no candidate exists in the registry (${JSON.stringify(this._castSpec[name])})`);
      }
      const pose = makePose();
      for (const s of this.shots) {
        const ids = new Set([...s.rig.ids, ...s.labels]);
        for (const raw of ids) {
          const id = this.resolveId(raw);
          const e = lookupEntity(this.app, id);
          if (raw.startsWith('@') && !(raw.slice(1) in (this._castSpec || {}))) add('error', s.id, `"${raw}" is not in the script's cast`);
          else if (!e) add('error', s.id, `unknown entity "${raw}"${id !== raw ? ` (cast -> "${id}")` : ''}`);
          else if (!reg.has(id) && s.labels.includes(raw)) add('warn', s.id, `label "${raw}" is not a registry entity - the HUD cannot label it`);
          else if (e.isActive && s.rig.ids.includes(raw) && !e.isActive(s.sim.at(0)) && !e.isActive(s.sim.at(1)) && !e.isActive(s.sim.at(0.5))) {
            add('warn', s.id, `entity "${id}" is not active during the shot (${fmtSim(s.sim.t0)} - ${fmtSim(s.sim.t1)})`);
          }
        }
        // dry run: the rig must give finite numbers at both ends and in the middle
        for (const u of [0, 0.5, 1]) {
          try {
            const p = this._evalPose(s, u, u * s.dur, s.sim.at(u), s.sim.scaleAt(u), pose);
            const bad = ![p.position.x, p.position.y, p.position.z, p.quaternion.x, p.quaternion.y, p.quaternion.z, p.quaternion.w, p.fov].every(Number.isFinite);
            if (bad) { add('error', s.id, `rig produced a non-finite camera pose at u = ${u}`); break; }
            if (p.position.distanceTo(p.target) < 0.5 && s.rigType !== 'mount') { add('warn', s.id, `camera sits on its own target at u = ${u}`); break; }
          } catch (e) { add('error', s.id, `rig threw at u = ${u}: ${e && e.message}`); break; }
        }
        if (s.map && !this.app.getSystem('map')) add('info', s.id, 'strategic-map shot, but no map system is loaded');
      }
    } else add('info', null, 'entity checks skipped (no registry yet)');
    return (this.problems = out);
  }

  _report(problems) {
    const errs = problems.filter((p) => p.level === 'error'), warns = problems.filter((p) => p.level === 'warn');
    const line = (p) => `[director] ${this.scriptName}: ${p.shot ? `shot "${p.shot}": ` : ''}${p.msg}`;
    for (const p of errs) console.error(line(p));
    for (const p of warns) console.warn(line(p));
    if (!errs.length && !warns.length) console.info(`[director] ${this.scriptName}: ${this.shots.length} shots, ${fmtDoc(this.duration)}, no problems`);
  }

  // ---- authoring aids -------------------------------------------------------------------------------
  /** A table of every shot (start, length, sim span, time scale, rig, transition).  Printed and returned. */
  describe({ print = true } = {}) {
    const rows = [['#', 'start', 'dur', 'shot', 'chapter', 'sim span (HST)', 'scale', 'mode', 'rig', 'in', 'caption']];
    for (const s of this.shots) {
      const sc = s.sim.mean;
      rows.push([String(s.index + 1), fmtDoc(s.start), s.dur.toFixed(1), s.id, s.chapter || '-', s.sim.t0 === s.sim.t1 ? fmtSim(s.sim.t0) : `${fmtSim(s.sim.t0)} > ${fmtSim(s.sim.t1)}`,
        sc === 0 ? '0' : Math.abs(sc) >= 10 ? `x${sc.toFixed(0)}` : `x${sc.toFixed(2)}`, s.sim.linear ? s.sim.mode : `${s.sim.mode} (ramped)`, s.map && !s.hasRig ? 'map' : s.rigType,
        s.tin.type === 'cut' ? 'cut' : `${s.tin.type} ${s.tin.dur}${s.tin.type === 'dissolve' ? (s.trueDissolve ? ' (cross)' : ' (dip)') : ''}`, s.caption ? s.caption.place : '']);
    }
    const w = rows[0].map((_, c) => Math.max(...rows.map((r) => r[c].length)));
    const lines = rows.map((r) => r.map((x, c) => (c === 0 || c === 1 || c === 2 || c === 6 ? x.padStart(w[c]) : x.padEnd(w[c]))).join('  ').trimEnd());
    lines.splice(1, 0, w.map((n) => '-'.repeat(n)).join('  '));
    const head = `${this.scriptName}: ${this.shots.length} shots, ${this.chapters.length} chapters, ${fmtDoc(this.duration)} (${this.duration.toFixed(1)} s), ${this.narration.length} narration lines`;
    const chs = this.chapters.map((c) => `  ${fmtDoc(c.start).padStart(6)}  ${c.id} - ${c.title}`).join('\n');
    const text = `${head}\n\n${lines.join('\n')}\n\nchapters:\n${chs}`;
    if (print) console.log(text);
    return text;
  }

  /**
   * Evaluate a rig spec outside any script: poses over `seconds` starting at `simTime`.
   * opts: { fps = 5, scale = 1 (sim s per doc s), shake = 0, seed = 1 }.
   * Returns [{ sec, u, sim, position: [x, y, z], target: [x, y, z], quaternion: [x, y, z, w], fov, roll }].
   */
  previewRig(rigSpec, simTime = this.app ? this.app.time.sim : T('07:55'), seconds = 5, { fps = 5, scale = 1, shake = 0, seed = 1 } = {}) {
    const dur = Math.max(1e-3, seconds), sim0 = T(simTime);
    const rig = compileRig(rigSpec, { dur, resolve: this._resolve });
    if (rig.problems.length) console.warn('[director] previewRig:', rig.problems.join('; '));
    const n = Math.max(1, Math.round(dur * fps)), out = [], pose = makePose();
    const ctx = { u: 0, sec: 0, dur, sim: sim0, app: this.app, simAt: (u) => sim0 + u * dur * scale, aspect: this.app && this.app.camera ? this.app.camera.aspect : 16 / 9, seed, shake, scale, resolve: this._resolve };
    for (let i = 0; i <= n; i++) {
      ctx.u = i / n; ctx.sec = ctx.u * dur; ctx.sim = sim0 + ctx.sec * scale;
      rig.eval(ctx, pose);
      out.push({ sec: ctx.sec, u: ctx.u, sim: ctx.sim, position: pose.position.toArray(), target: pose.target.toArray(), quaternion: pose.quaternion.toArray(), fov: pose.fov, roll: pose.roll });
    }
    out.problems = rig.problems;
    return out;
  }

  // ---- dev overlay ------------------------------------------------------------------------------------
  _initDev(app) {
    if (typeof document === 'undefined') return;
    const P = app.params;
    const root = document.createElement('div');
    root.id = 'director-dev';
    root.style.cssText = 'position:absolute;inset:0;pointer-events:none;z-index:40;font:11px/1.35 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;color:#e8e2d2;';
    const el = (css, parent = root) => { const d = document.createElement('div'); d.style.cssText = css; parent.appendChild(d); return d; };
    const dom = { root, last: '' };
    // preview of the state the HUD / post systems will render (only while they are absent, or with ?dirpreview=1)
    dom.preview = el('position:absolute;inset:0;display:none;');
    dom.fade = el('position:absolute;inset:0;background:#000;opacity:0;', dom.preview);
    dom.barT = el('position:absolute;left:0;right:0;top:0;height:0;background:#000;', dom.preview);
    dom.barB = el('position:absolute;left:0;right:0;bottom:0;height:0;background:#000;', dom.preview);
    dom.caption = el('position:absolute;left:4%;bottom:15%;font:500 15px/1.3 Georgia,serif;letter-spacing:.14em;text-transform:uppercase;text-shadow:0 1px 3px #000c;', dom.preview);
    dom.narr = el('position:absolute;left:14%;right:14%;bottom:5.5%;text-align:center;font:15px/1.4 Georgia,serif;color:#f1ecdf;text-shadow:0 1px 3px #000,0 0 8px #0009;', dom.preview);
    dom.title = el('position:absolute;left:0;right:0;top:36%;text-align:center;font:600 34px/1.2 Georgia,serif;letter-spacing:.2em;text-shadow:0 2px 12px #000c;', dom.preview);
    dom.labels = el('position:absolute;inset:0;', dom.preview);
    dom.info = el('position:absolute;left:8px;top:8px;padding:6px 9px;background:rgba(8,10,12,.62);border-left:2px solid #c9b27c;white-space:pre;');
    if (P && P.bool && !P.bool('diroverlay', true)) dom.info.style.display = 'none';
    (app.hud || document.body).appendChild(root);
    this._dom = dom;
    this._previewForced = P && P.has && P.has('dirpreview') ? P.bool('dirpreview') : null;
    // dev keys: PageUp / PageDown previous / next shot, with Shift previous / next chapter, ` documentary <-> explore
    this._onKey = (e) => {
      if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
      if (e.code === 'PageDown') { if (e.shiftKey) this.nextChapter(); else this.nextShot(); }
      else if (e.code === 'PageUp') { if (e.shiftKey) this.prevChapter(); else this.prevShot(); }
      else if (e.code === 'Backquote') { if (app.time.mode === 'doc') app.setMode('explore'); else app.seekDoc(app.time.doc); }
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', this._onKey);
  }

  _devUpdate(app, ev) {
    const dom = this._dom, n = (v, d = 1) => v.toFixed(d);
    if (!ev) {
      const txt = `DIRECTOR  ${this.scriptName || '-'}  idle (explore mode)`;
      if (txt !== dom.last) { dom.info.textContent = dom.last = txt; dom.preview.style.display = 'none'; }
      return;
    }
    const s = ev.shot, st = ev.state, p = ev.pose, sc = ev.scale;
    const txt = [
      `DIRECTOR  ${this.scriptName}  shot ${s.index + 1}/${this.shots.length}  ${app.time.playing ? 'playing' : 'paused'}${st.ended ? '  ENDED' : ''}`,
      `shot   ${s.id}  [${s.chapter}]  u ${n(ev.u, 3)}  ${n(ev.tau, 2)}/${n(s.dur, 1)} s`,
      `doc    ${fmtDoc(st.t)} / ${fmtDoc(this.duration)}   visual ${n(ev.visual, 2)}`,
      `sim    ${fmtClock(ev.sim, true)}.${String(Math.floor((((ev.sim % 1) + 1) % 1) * 100)).padStart(2, '0')}  x${Math.abs(sc) >= 10 ? n(sc, 0) : n(sc, 2)}  ${s.sim.mode}`,
      `rig    ${s.map && !s.hasRig ? 'map' : s.rigType}  fov ${n(p.fov)}  roll ${n(p.roll)}  shake ${n(p.shake || 0, 2)}`,
      `cam    ${n(p.position.x)}, ${n(p.position.y)}, ${n(p.position.z)}`,
      `target ${n(p.target.x)}, ${n(p.target.y)}, ${n(p.target.z)}  (${n(p.position.distanceTo(p.target), 0)} m)`,
      `state  fade ${n(st.fade, 2)}  lbx ${n(st.letterbox, 2)}  ${st.look}${st.dissolve ? `  dissolve ${n(st.dissolve.mix, 2)}` : ''}${st.map ? '  MAP' : ''}${st.music ? `  music:${typeof st.music.cue === 'string' ? st.music.cue : 'cue'}` : ''}`,
    ].join('\n');
    if (txt !== dom.last) dom.info.textContent = dom.last = txt;

    const show = this._previewForced != null ? this._previewForced : !app.getSystem('hud');
    dom.preview.style.display = show ? 'block' : 'none';
    if (!show) return;
    const post = this._previewForced ? null : app.getSystem('post');
    dom.fade.style.opacity = post ? 0 : st.fade.toFixed(3);
    const bar = post ? 0 : st.letterbox * 12.2;          // 0..1 -> up to a 2.39:1 frame inside 16:9
    dom.barT.style.height = dom.barB.style.height = `${bar.toFixed(2)}%`;
    const cap = st.caption ? `${st.caption.place}${st.caption.time ? `  ·  ${st.caption.time}` : ''}` : '';
    if (dom.caption.textContent !== cap) dom.caption.textContent = cap;
    const nar = st.narration ? st.narration.text : '';
    if (dom.narr.textContent !== nar) dom.narr.textContent = nar;
    const key = st.title ? st.title.id : '';
    if (dom.titleKey !== key) {
      dom.titleKey = key; dom.title.textContent = '';
      if (st.title) {
        const mk = (t, css) => { if (!t) return; const d = document.createElement('div'); d.textContent = t; d.style.cssText = css; dom.title.appendChild(d); };
        mk(st.title.kicker, 'font:12px/1.4 Helvetica,Arial,sans-serif;letter-spacing:.5em;color:#c9b27c;margin-bottom:10px;');
        mk(st.title.text, '');
        mk(st.title.sub, 'font:italic 15px/1.5 Georgia,serif;letter-spacing:.06em;margin-top:10px;color:#d8d2c2;');
      }
    }
    if (st.title) { const a = Math.min(1, (st.t - st.title.start) / 0.8, (st.title.end - st.t) / 0.8); dom.title.style.opacity = clamp(a, 0, 1).toFixed(3); }
    // labels
    const ids = st.labels || [];
    while (dom.labels.children.length < ids.length) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;transform:translate(-50%,-140%);padding:1px 5px;border-bottom:1px solid #c9b27c;font:10px/1.3 Helvetica,Arial,sans-serif;letter-spacing:.12em;text-transform:uppercase;text-shadow:0 1px 2px #000;white-space:nowrap;'; dom.labels.appendChild(d); }
    for (let i = 0; i < dom.labels.children.length; i++) {
      const d = dom.labels.children[i], e = i < ids.length ? app.registry.get(ids[i]) : null;
      if (!e) { d.style.display = 'none'; continue; }
      // project with the pose just set (matrices are refreshed by core later in the frame)
      const v = _v1.copy(e.getPosition(ev.sim, _v2)).sub(p.position).applyQuaternion(_q1.copy(p.quaternion).invert());
      const th = Math.tan((p.fov * Math.PI) / 360);
      if (v.z > -1) { d.style.display = 'none'; continue; }
      const nx = v.x / (-v.z * th * app.camera.aspect), ny = v.y / (-v.z * th);
      if (Math.abs(nx) > 1 || Math.abs(ny) > 1) { d.style.display = 'none'; continue; }
      d.style.display = 'block'; d.style.left = `${((nx * 0.5 + 0.5) * 100).toFixed(2)}%`; d.style.top = `${((-ny * 0.5 + 0.5) * 100).toFixed(2)}%`;
      const name = e.name || e.id; if (d.textContent !== name) d.textContent = name;
    }
  }
}

const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q1 = new THREE.Quaternion();

export { RIG_TYPES, RIG_DEFAULTS, EASES };
export default new Director();
