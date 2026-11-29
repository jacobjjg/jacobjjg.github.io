// App: renderer, scene graph, clocks, shared environment state, system registry and main loop.
// See docs/ARCHITECTURE.md for the contract every system follows.
import * as THREE from 'three';
import { installAtmosphere, fogShared } from './atmosphere.js';
import { Emitter, Registry, parseParams, detectQuality, QUALITY_TIERS } from './util.js';
import { Governor, chooseTier, classifyGPU } from './governor.js';
import { HeightField } from './heightfield.js';
import * as geo from './geo.js';
import { T, SIM_EPOCH } from './timeutil.js';
import { clamp, smoothstep } from './math.js';

const _m4 = new THREE.Matrix4();
const _v3 = new THREE.Vector3();
const _v3b = new THREE.Vector3();
const toV3 = (v, out) => (Array.isArray(v) ? out.set(v[0], v[1], v[2]) : out.copy(v));
const PERF_KEY = 'ph.perf.v1';   // what the governor learnt about this GPU (localStorage; read at the next boot)
const DOC_CATCHUP_S = 4;         // a live frame gap up to this long is caught up by the documentary clock (see _tick)

/** Let the browser paint (loader animation) before the next block of init work.  Never stalls in a hidden tab. */
function yieldToPaint() {
  return new Promise((resolve) => {
    let done = false;
    const fin = () => { if (!done) { done = true; resolve(); } };
    if (typeof document !== 'undefined' && document.hidden) { Promise.resolve().then(fin); return; }
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => setTimeout(fin, 0));
    setTimeout(fin, 120);
  });
}

/** GPU time of a frame through EXT_disjoint_timer_query_webgl2 (Chrome / Edge on desktop); results arrive a few frames late. */
class GpuTimer {
  constructor(gl) {
    this.gl = gl; this.ext = null; this.pending = []; this.free = []; this.active = null;
    try { this.ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'); } catch (e) { this.ext = null; }
  }
  get ok() { return !!this.ext; }
  begin() {
    if (!this.ext || this.active || this.pending.length > 6) return;
    const gl = this.gl, q = this.free.pop() || gl.createQuery();
    gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.active = q;
  }
  end() { if (this.active) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null; } }
  /** newest finished measurement in ms, or -1 */
  poll() {
    if (!this.ext) return -1;
    const gl = this.gl; let ms = -1;
    while (this.pending.length) {
      const q = this.pending[0];
      if (!gl.getQueryParameter(q, gl.QUERY_RESULT_AVAILABLE)) break;
      if (!gl.getParameter(this.ext.GPU_DISJOINT_EXT)) ms = gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;
      this.pending.shift(); this.free.push(q);
    }
    return ms;
  }
  reset() { this.pending.length = 0; this.free.length = 0; this.active = null; }
}

export class App {
  /**
   * @param {object} o
   * @param {HTMLCanvasElement} o.canvas
   * @param {HTMLElement} o.hud        overlay root for DOM UI
   * @param {string} o.base            URL of the pearl-harbor/ directory, ending in '/'
   */
  constructor({ canvas, hud, base }) {
    installAtmosphere();
    this.THREE = THREE;
    this.geo = geo;
    this.canvas = canvas;
    this.hud = hud;
    this.base = base;
    this.params = parseParams();
    this.events = new Emitter();
    this.registry = new Registry();
    this.height = new HeightField();
    this.data = {};
    this.plan = null;
    this.systems = [];
    this._systemById = new Map();
    this.errors = [];
    this.stats = { fps: 0, frameMs: 0, calls: 0, triangles: 0, system: {} };
    // boot timings (ms since the page started loading): tools/pf-boot.mjs prints them
    this.boot = { created: performance.now(), heightMs: 0, initMs: 0, readyAt: 0, firstFrameAt: 0, firstFrameMs: 0, yields: 0 };

    // ---- renderer ---------------------------------------------------------------------
    const capture = this.params.bool('capture');
    this.renderer = new THREE.WebGLRenderer({
      canvas, antialias: true, alpha: false, stencil: false,
      logarithmicDepthBuffer: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: capture,
    });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.info.autoReset = false;
    // manual = frames are stepped by a tool (screenshots, capture): nothing adaptive may touch the picture
    this.manual = this.params.bool('manual') || capture;
    this._chooseQuality();
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.renderer.shadowMap.type = THREE.PCFShadowMap; // r187: the soft variant was removed (PCF is now the filtered one)

    // ---- scene graph ------------------------------------------------------------------
    // Everything lives in `world`, positioned in GLOBAL metres.  `world` itself is shifted by
    // -origin (floating origin) so the GPU only ever sees coordinates near the camera.
    this.scene = new THREE.Scene();
    this.world = new THREE.Group();
    this.world.name = 'world';
    this.scene.add(this.world);
    this.origin = new THREE.Vector3();
    this.scene.fog = new THREE.FogExp2(0xa9bccb, 2.5e-5);

    this.camera = new THREE.PerspectiveCamera(35, 16 / 9, 0.3, 3.0e6);
    this.camera.position.set(1500, 400, 2500);
    this.world.add(this.camera);
    // lookAt in GLOBAL coordinates (the stock implementation would mix global and render space).
    this.camera.lookAt = function lookAtGlobal(x, y, z) {
      if (x && x.isVector3) _v3.copy(x); else _v3.set(x, y, z);
      _m4.lookAt(this.position, _v3, this.up);
      this.quaternion.setFromRotationMatrix(_m4);
    };
    this.camera.lookAt(0, 0, 0);

    // ---- clocks -----------------------------------------------------------------------
    this.time = {
      sim: T('07:50'),   // seconds after 00:00 HST 7 Dec 1941
      prevSim: T('07:50'),
      dSim: 0,           // sim seconds elapsed this frame
      scale: 1,          // sim seconds per real second right now (time-lapse > 1, slow motion < 1)
      doc: 0,            // documentary playback position (s)
      visual: 0,         // "ambient motion" clock (s): waves, flags, clouds.  Never races in time-lapse.
      dt: 0,             // real seconds since the previous frame
      frame: 0,
      mode: 'explore',   // 'doc' (director drives sim time + camera) | 'explore' (free time + camera)
      playing: true,
      rate: 1,           // doc-mode playback rate
      simRate: 1,        // explore-mode sim seconds per real second
      jumped: true,      // true on frames where sim time changed discontinuously (seek, cut, reverse)
    };
    this._seekFlag = true;

    // ---- documentary prefetch (see docs/PERFORMANCE.md "Prefetch") -----------------------------------------------------
    // In doc mode the director knows the next shot: its first frame (sim time + camera) is published here every frame so
    // that systems can build what it will need while the current shot plays, a few ms per frame, and the cut frame finds it
    // ready.  A pure function of documentary time.  Prefetching may only change WHEN something is built, never what is
    // drawn.  ?prefetch=0 switches it off (active stays false).
    this.prefetch = {
      enabled: this.params.bool('prefetch', true),
      active: false,              // true in doc mode while a next shot exists
      shot: null, index: -1,      // the next shot (director id and index)
      docT: 0,                    // its documentary start time (s)
      inSeconds: Infinity,        // documentary seconds until the cut
      t: 0, scale: 1,             // its first sim time and sim rate
      camPos: new THREE.Vector3(), target: new THREE.Vector3(), fov: 35,   // its first camera (global metres, degrees)
      quat: new THREE.Quaternion(),                                         // ... and its orientation
      seq: 0,                     // incremented whenever the prefetch target changes
    };

    // ---- environment (written by the sky system; sane defaults otherwise) ------------------
    this.env = {
      sunDir: new THREE.Vector3(0.5, 0.4, 0.7).normalize(), sunAzimuth: 120, sunElevation: 18,
      moonDir: new THREE.Vector3(-0.5, 0.4, -0.7).normalize(), moonElevation: -30, moonIllumination: 0.85,
      sunColor: new THREE.Color(3.2, 2.9, 2.5),      // DirectionalLight colour x intensity for the sun
      moonColor: new THREE.Color(0, 0, 0),
      ambientSky: new THREE.Color(0.55, 0.7, 0.95),  // HemisphereLight sky colour x intensity
      ambientGround: new THREE.Color(0.25, 0.24, 0.2),
      skyZenith: new THREE.Color(0.18, 0.36, 0.75),  // approximate sky radiance for cheap reflections
      skyHorizon: new THREE.Color(0.62, 0.74, 0.86),
      fogColor: new THREE.Color(0.66, 0.74, 0.82),
      fogSunColor: new THREE.Color(1.0, 0.86, 0.66),
      fogDensity: 2.5e-5,        // extinction per metre at sea level
      fogHeightFalloff: 1 / 1800, // 1/m
      fogSunPower: 6,
      wind: new THREE.Vector3(-4.3, 0, 2.5), // m/s, direction the air moves TOWARD (NE trade wind -> blows to the SW)
      exposure: 1.0,
      dayFactor: 1,              // 0 night .. 1 full day
    };
    this.envProvider = null;     // the sky system sets this to itself; otherwise the built-in fallback lights are used

    // ---- shared uniforms (use the SAME objects in ShaderMaterials via makeUniforms) ---------
    this.uniforms = {
      uTime: { value: 0 },                       // = time.visual
      uSimTime: { value: 0 },                    // = time.sim - SIM_EPOCH
      uSunDir: { value: this.env.sunDir },
      uMoonDir: { value: this.env.moonDir },
      uSunColor: { value: new THREE.Color() },   // env.sunColor / PI
      uMoonColor: { value: new THREE.Color() },
      uAmbientSky: { value: new THREE.Color() }, // env.ambientSky / PI
      uAmbientGround: { value: new THREE.Color() },
      uSkyZenith: { value: this.env.skyZenith },
      uSkyHorizon: { value: this.env.skyHorizon },
      uWind: { value: this.env.wind },
      uOrigin: { value: this.origin },           // global position of render-space (0,0,0)
      uResolution: { value: new THREE.Vector2(1, 1) },
      uDayFactor: { value: 1 },
    };

    // The view that gets rendered.  Normally the 3D world; the map system swaps in its own scene + camera
    // for strategic-map shots via setView() and restores it with resetView().  The post system renders app.view.
    this.view = { scene: this.scene, camera: this.camera };

    this._fallback = null;
    this._raf = 0;
    this._lastNow = 0;
    this.renderFn = null; // a post-processing system may replace the final render: (app) => void
    this.ready = false;
    this._resize = this._resize.bind(this);
    this._tick = this._tick.bind(this);
    this._queueResize = this._queueResize.bind(this);
    this._canvasK = 1;            // governor: canvas pixel-ratio factor (below the post system's own floor)
    this._ceil = null;            // governor: live tier ceilings { pixelRatio, maxPixels }
    this._resizeDirty = false; this._sizeKey = '';
    this.contextLost = false;
    this._watchDisplay();
    this._watchContext();
    window.addEventListener('error', (e) => this._err('window', e.error || e.message));
    window.addEventListener('unhandledrejection', (e) => this._err('promise', e.reason));
  }

  // ---- quality tier, frame-time governor ---------------------------------------------------
  /** ?q= fixes the tier.  Otherwise: the GPU class, CPU cores, memory, canvas size and what an earlier session learnt. */
  _chooseQuality() {
    const P = this.params, q = P.str('q');
    let name = '';
    try {
      const gl = this.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
      name = String((ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)) || '');
    } catch (e) { /* masked */ }
    this.gpuName = name;
    const nav = typeof navigator !== 'undefined' ? navigator : {};
    const forced = !!(q && QUALITY_TIERS[q]);
    let choice;
    if (forced) choice = { tier: q, k: 1, cls: classifyGPU(name, nav.userAgent || '', nav.maxTouchPoints || 0), why: '?q=' + q };
    else {
      let stored = null;
      try { stored = JSON.parse(window.localStorage.getItem(PERF_KEY) || 'null'); } catch (e) { stored = null; }
      if (stored && !(Date.now() - (stored.at || 0) < 30 * 86400e3)) stored = null;        // a month old: measure again
      this._perfStored = stored;
      const w = this.canvas.clientWidth || window.innerWidth || 1280, h = this.canvas.clientHeight || window.innerHeight || 720;
      choice = chooseTier({ renderer: name, ua: nav.userAgent || '', touch: nav.maxTouchPoints || 0, dpr: window.devicePixelRatio || 1, w, h,
        cores: nav.hardwareConcurrency || 0, memory: nav.deviceMemory || 0, tiers: QUALITY_TIERS, stored });
    }
    this.quality = forced ? detectQuality(this.renderer, q) : { ...QUALITY_TIERS[choice.tier] };
    // live multipliers (<= 1) the governor lowers when it steps the tier down without a reload; a system that
    // multiplies a per-frame count by quality.dyn.<field> follows it at once (see README "Performance")
    this.quality.dyn = { tier: this.quality.tier, scale: 1, particles: 1, crowd: 1, foliage: 1, cloud: 1 };
    this.qualityChoice = { ...choice, forced, gpu: name };
    const explicitRes = P.has('pr') || P.has('scale');
    const govOn = !this.manual && !explicitRes && P.bool('gov', true);
    // ?gov=0 / tool-stepped / explicit resolution: full resolution of the tier, nothing adaptive
    this.governor = new Governor({ tier: this.quality.tier, lockTier: forced, k: govOn ? choice.k : 1, enabled: govOn });
  }

  /** Apply what the governor decided.  Resolution is live; a tier step is live for the pixel ceilings and quality.dyn only. */
  _applyGovernor(a) {
    const g = this.governor.state;
    if (a.type === 'tier') {
      const built = QUALITY_TIERS[this.quality.tier], live = QUALITY_TIERS[a.tier], d = this.quality.dyn;
      this._ceil = a.tier === this.quality.tier ? null : { pixelRatio: Math.min(built.pixelRatio, live.pixelRatio), maxPixels: Math.min(built.maxPixels, live.maxPixels) };
      d.tier = a.tier;
      d.particles = Math.min(1, live.particles / built.particles); d.crowd = Math.min(1, live.crowd / built.crowd);
      d.foliage = Math.min(1, live.foliage / built.foliage); d.cloud = Math.min(1, live.cloudDetail / built.cloudDetail);
    }
    if (a.type !== 'recommend') this._applyRenderScale(g.k, a.type === 'tier');
    this._persistPerf();
    this.events.emit('quality', { type: a.type, tier: this.quality.tier, liveTier: g.liveTier, recommend: g.recommend, scale: g.k, needsReload: g.liveTier !== this.quality.tier });
  }

  /** k = linear render scale.  Down to 0.6 it is the post system's internal HDR target (canvas, HUD and grain keep their size); below that the canvas itself shrinks. */
  _applyRenderScale(k, force = false) {
    const post = this.getSystem('post');
    let postK = 1;
    if (post && !post.failed && post.setScale && post.getState && post.getState().enabled) {
      postK = Math.max(0.6, k);
      if (Math.abs((post.scale || 1) - postK) > 1e-3) post.setScale(postK);
    }
    const canvasK = Math.min(1, k / postK);
    this.quality.dyn.scale = k;
    if (force || Math.abs(canvasK - this._canvasK) > 1e-3) { this._canvasK = canvasK; this._resize(); }
  }

  /** Remember the tier this GPU can hold, for the next session's first-run choice (never when the tier was forced). */
  _persistPerf() {
    if (!this.qualityChoice || this.qualityChoice.forced || this.qualityChoice.cls === 'software') return;
    const g = this.governor.state, prev = this._perfStored, order = Object.keys(QUALITY_TIERS);
    const tier = g.recommend || this.quality.tier;
    const down = order.indexOf(tier) < order.indexOf(this.quality.tier);
    // a tier that was stepped down on this GPU is not raised again by a later "headroom" verdict (hysteresis across sessions)
    if (prev && prev.noUp && prev.gpu === this.gpuName && order.indexOf(tier) > order.indexOf(prev.tier)) return;
    const rec = { gpu: this.gpuName, tier, noUp: down || !!(prev && prev.noUp && prev.gpu === this.gpuName), k: g.k, at: Date.now() };
    this._perfStored = rec;
    try { window.localStorage.setItem(PERF_KEY, JSON.stringify(rec)); } catch (e) { /* storage disabled: the choice lasts for the session */ }
  }

  /** One live frame's measurements -> governor.  Never called for tool-stepped frames. */
  _govern(now, rawMs) {
    const gov = this.governor;
    const dir = this._dirSys === undefined ? (this._dirSys = this.getSystem('director')) : this._dirSys;
    const shot = dir && dir.state ? dir.state.shotIndex : -1;
    if (this.time.jumped || shot !== this._govShot) { this._govShot = shot; gov.note('cut', now); }
    if (typeof document !== 'undefined' && document.hidden) { gov.note('stall', now); return; }
    const gpu = this._gpuTimer ? this._gpuTimer.poll() : -1;
    const a = gov.sample(now, rawMs, this.stats.frameMs, gpu);
    if (a) this._applyGovernor(a);
    if (this._govDom && now - this._govDomAt > 250) this._showGovernor(now);
  }

  _showGovernor(now) {
    const g = this.governor.state, s = this.stats;
    this._govDomAt = now;
    this._govDom.textContent = `gov ${g.tier}${g.liveTier !== g.tier ? '>' + g.liveTier : ''}${g.recommend ? ' next:' + g.recommend : ''}${g.lockTier ? ' (q=)' : ''}  k ${g.k.toFixed(2)}`
      + `  ${g.fps.toFixed(0)} fps  med ${g.medMs.toFixed(1)} p80 ${g.p80Ms.toFixed(1)} ms  cpu ${g.cpuMs.toFixed(1)}${g.gpuMs != null ? ' gpu ' + g.gpuMs.toFixed(1) : ''}`
      + `  ${g.bound}  steps ${g.steps}/${g.tierSteps}  ${s.calls} calls ${(s.triangles / 1e6).toFixed(2)} M  pr ${(this.pixelRatio || 1).toFixed(2)}  ${g.reason}`;
  }

  // ---- display changes: resize, DPR (moving between monitors), fullscreen, tab hidden ----------
  _watchDisplay() {
    window.addEventListener('resize', this._queueResize);
    window.addEventListener('orientationchange', this._queueResize);
    document.addEventListener('fullscreenchange', this._queueResize);
    document.addEventListener('webkitfullscreenchange', this._queueResize);
    try { if (typeof ResizeObserver === 'function') { this._ro = new ResizeObserver(this._queueResize); this._ro.observe(this.canvas); } } catch (e) { /* window resize still works */ }
    // devicePixelRatio changes without a resize event when the window moves to another monitor or the page is zoomed
    const watchDPR = () => {
      if (!window.matchMedia) return;
      try {
        const mq = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
        const on = () => { if (mq.removeEventListener) mq.removeEventListener('change', on); else if (mq.removeListener) mq.removeListener(on); this._queueResize(); watchDPR(); };
        if (mq.addEventListener) mq.addEventListener('change', on); else if (mq.addListener) mq.addListener(on);
      } catch (e) { /* no DPR watch */ }
    };
    watchDPR();
    // rAF stops in a hidden tab, so the film clock stops with it (the audio system suspends itself on the same event);
    // on return the first interval is not a frame time
    document.addEventListener('visibilitychange', () => {
      this._lastNow = performance.now();
      this.governor.note('stall', this._lastNow);
      this.events.emit('visibility', { hidden: document.hidden });
    });
  }
  /** Resize at the start of the next frame (several events per frame cost one reallocation); at once when no loop runs. */
  _queueResize() {
    if (this._raf && !this.contextLost) this._resizeDirty = true; else this._resize(false);
  }

  // ---- WebGL context loss ----------------------------------------------------------------------
  // GPU-baked data (environment map, cloud noise, vegetation atlas, render targets) cannot be rebuilt in place, so a
  // lost context ends in a reload: say so, stop the clock, and come back at the same place in the film (main.js).
  _watchContext() {
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      if (this.contextLost) return;
      this.contextLost = true;
      this._ctxWasPlaying = this.time.playing;
      if (this.time.playing) this.pause();
      if (this._gpuTimer) this._gpuTimer.reset();
      try { window.sessionStorage.setItem('ph.resume', JSON.stringify({ doc: this.time.doc, sim: this.time.sim, mode: this.time.mode, began: !!this._began, at: Date.now() })); } catch (err) { /* no resume */ }
      this._notice('The graphics device was reset.', 'Waiting for the browser to restore it. If the picture does not come back in a few seconds, reload the page.', true);
      this.events.emit('contextlost');
      console.warn('[app] WebGL context lost');
    });
    this.canvas.addEventListener('webglcontextrestored', () => {
      console.warn('[app] WebGL context restored');
      this.events.emit('contextrestored');
      if (this.params.bool('ctxreload', true)) {
        this._notice('The graphics device was reset.', 'Reloading the film…', false);
        setTimeout(() => { try { window.location.reload(); } catch (e) { /* stay on the notice */ } }, 150);
        return;
      }
      // ?ctxreload=0 (diagnosis): carry on in place with whatever three.js can re-upload
      this.contextLost = false;
      this._notice(null);
      this._resize();
      if (this._ctxWasPlaying) this.play();
    });
  }
  /** A plain message over the picture (context loss); title null removes it. */
  _notice(title, body, button) {
    if (typeof document === 'undefined') return;
    let n = this._noticeDom;
    if (title == null) { if (n) n.style.display = 'none'; return; }
    if (!n) {
      n = this._noticeDom = document.createElement('div');
      n.id = 'ph-notice'; n.setAttribute('role', 'alert');
      n.style.cssText = 'position:fixed;inset:0;z-index:10000;display:flex;align-items:center;justify-content:center;background:rgba(5,6,7,.86);color:#e9e4d6;font:16px/1.5 Georgia,serif;text-align:center;padding:24px';
      document.body.appendChild(n);
    }
    n.textContent = '';
    const box = document.createElement('div'); box.style.maxWidth = '34em';
    const h = document.createElement('h2'); h.textContent = title; h.style.cssText = 'font-weight:normal;font-size:22px;margin:0 0 10px';
    const p = document.createElement('p'); p.textContent = body || ''; p.style.cssText = 'margin:0 0 18px;opacity:.85';
    box.appendChild(h); box.appendChild(p);
    if (button) {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Reload';
      b.style.cssText = 'font:inherit;padding:8px 22px;background:#c9b27c;color:#111;border:0;border-radius:2px;cursor:pointer';
      b.addEventListener('click', () => window.location.reload());
      box.appendChild(b);
    }
    n.appendChild(box); n.style.display = 'flex';
  }

  // ---- helpers ------------------------------------------------------------------------
  asset(rel) { return this.base + rel; }
  async loadJSON(rel) {
    if (this.data[rel]) return this.data[rel];
    const res = await fetch(this.asset(rel));
    if (!res.ok) throw new Error(`${rel}: HTTP ${res.status}`);
    return (this.data[rel] = await res.json());
  }
  _err(where, e) {
    const msg = e && e.stack ? e.stack : String(e);
    if (this.errors.length < 200) this.errors.push(`[${where}] ${msg}`);
    console.error(`[${where}]`, e);
  }

  /** Uniforms for a custom ShaderMaterial: fog uniforms + all shared uniforms (by reference) + your own. */
  makeUniforms(extra = {}) {
    return { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), ...this.uniforms, ...extra };
  }

  getSystem(id) { return this._systemById.get(id) || null; }

  /** Render a different scene/camera (e.g. the strategic map) through the normal pipeline until resetView(). */
  setView(scene, camera) { this.view.scene = scene; this.view.camera = camera; }
  resetView() { this.view.scene = this.scene; this.view.camera = this.camera; }
  /** true while the 3D world is what is being shown (systems may skip heavy work when false). */
  get worldVisible() { return this.view.scene === this.scene; }

  /** Register a system: { id, order?, init?(app), update?(app), resize?(app,w,h), dispose?(app) }. */
  use(system) {
    if (!system || !system.id) throw new Error('system needs an id');
    if (system.order == null) system.order = 50;
    this.systems.push(system);
    this._systemById.set(system.id, system);
    return this;
  }

  // ---- camera --------------------------------------------------------------------------
  /** Place the camera (global coords) looking at a target (global coords). */
  setCamera(pos, target, fov) {
    toV3(pos, this.camera.position);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(toV3(target, _v3b));
    if (fov) { this.camera.fov = fov; this.camera.updateProjectionMatrix(); }
  }
  /** Orbit view of an entity (or world point): camera `dist` metres away toward compass bearing `az`, `el` degrees above the horizon. */
  lookAtEntity(idOrPoint, { dist = 800, az = 135, el = 15, fov, yOffset = 0 } = {}) {
    const target = new THREE.Vector3();
    if (typeof idOrPoint === 'string') {
      const e = this.registry.get(idOrPoint);
      if (!e) { console.warn(`lookAtEntity: unknown entity ${idOrPoint}`); return false; }
      e.getPosition(this.time.sim, target);
    } else toV3(idOrPoint, target);
    target.y += yOffset;
    const a = az * geo.DEG, e = el * geo.DEG;
    const pos = new THREE.Vector3(target.x + Math.sin(a) * Math.cos(e) * dist, target.y + Math.sin(e) * dist, target.z - Math.cos(a) * Math.cos(e) * dist);
    // bt5 (stateless camera): the same request frames the same picture whatever came before it.  Without `fov` the lens is
    // the default 35 deg (it used to keep whatever lens the previous view had set, so a lookAtEntity after a shot or a --look
    // with another fov framed the entity differently); and the move is a cut: the next frame is flagged time.jumped, so
    // camera-dependent history (the sky's environment map, rebuilt where the camera is; trails) is rebuilt for the new view.
    this.setCamera(pos, target, fov != null && fov > 0 ? fov : 35);
    this._seekFlag = true;
    return true;
  }
  /** Project a GLOBAL point to CSS pixels: { x, y, depth (m along view), visible }. */
  project(p, out = {}) {
    _v3.copy(p).sub(this.origin).applyMatrix4(this.camera.matrixWorldInverse);
    const depth = -_v3.z;
    _v3.applyMatrix4(this.camera.projectionMatrix);
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    out.x = (_v3.x * 0.5 + 0.5) * w;
    out.y = (-_v3.y * 0.5 + 0.5) * h;
    out.depth = depth;
    out.visible = depth > 0 && Math.abs(_v3.x) <= 1.05 && Math.abs(_v3.y) <= 1.05;
    return out;
  }

  // ---- clocks --------------------------------------------------------------------------
  setMode(mode) { if (this.time.mode !== mode) { this.time.mode = mode; this._seekFlag = true; this.events.emit('mode', mode); } }
  play() { this.time.playing = true; this.events.emit('play'); }
  pause() { this.time.playing = false; this.events.emit('pause'); }
  /** Jump to a sim time (number or 'HH:MM[:SS]').  Switches to explore mode. */
  seekSim(t) {
    this.setMode('explore');
    this.time.sim = T(t);
    this.time.visual = (((this.time.sim % 3600) + 3600) % 3600);
    this._seekFlag = true;
    this.events.emit('seek', { sim: this.time.sim });
  }
  /** Jump to a documentary time (seconds).  Switches to doc mode; the director maps it to sim time + camera. */
  seekDoc(sec) {
    this.setMode('doc');
    this.time.doc = Math.max(0, sec);
    this._seekFlag = true;
    this.events.emit('seek', { doc: this.time.doc });
  }

  // ---- lifecycle -----------------------------------------------------------------------
  async init() {
    const boot = this.boot, tInit = performance.now();
    this._resize();
    this.events.emit('progress', { label: 'terrain data', id: null, done: 0, total: this.systems.length + 1 });
    await yieldToPaint();
    const th = performance.now();
    await this.height.load(this.asset('assets/geo/'), { lowMemory: this.quality.tier === 'low' });
    boot.heightMs = performance.now() - th;
    let i = 0, lastYield = performance.now();
    for (const sys of this.systems) {
      this.events.emit('progress', { label: sys.id, id: sys.id, done: ++i, total: this.systems.length + 1 });
      // let the loader paint the stage it is about to spend time on (skipped while the previous stages were quick)
      if (performance.now() - lastYield > 24) { await yieldToPaint(); boot.yields++; lastYield = performance.now(); }
      const t0 = performance.now();
      try { if (sys.init) await sys.init(this); } catch (e) { sys.failed = true; this._err(`init ${sys.id}`, e); }
      sys.initMs = performance.now() - t0;
      this._tagOwner(sys.id);
      this.events.emit('progress', { label: sys.id, id: sys.id, done: i, total: this.systems.length + 1, ms: sys.initMs, failed: !!sys.failed, finished: true });
    }
    this._ordered = this.systems.slice().sort((a, b) => a.order - b.order);
    if (!this.envProvider) this._installFallbackEnv();
    // one frame-time controller: the post system's own adaptive scale is replaced by the governor (or by nothing with ?gov=0)
    const post = this.getSystem('post');
    if (post && 'adaptive' in post && !this.params.has('scale')) post.adaptive = false;
    if (this.governor.enabled) {
      const gl = this.renderer.getContext();
      this._gpuTimer = new GpuTimer(gl);
      if (!this._gpuTimer.ok) this._gpuTimer = null;
      if (this.governor.state.k < 1) this._applyRenderScale(this.governor.state.k);
      if (this.params.bool('dev') && typeof document !== 'undefined') {
        const d = (this._govDom = document.createElement('div'));
        d.id = 'ph-gov'; this._govDomAt = 0;
        d.style.cssText = 'position:fixed;left:6px;bottom:6px;z-index:9999;font:11px/1.3 ui-monospace,Menlo,monospace;color:#cfe;background:rgba(0,0,0,.6);padding:3px 7px;pointer-events:none;white-space:pre';
        document.body.appendChild(d);
      }
    }
    this.events.on('begin', () => { this._began = true; });
    this._resize();
    this.ready = true;
    boot.initMs = performance.now() - tInit;
    boot.readyAt = performance.now();
    this.events.emit('ready');
  }

  /** Remember which system added which top-level object (tools/pf-check.mjs attributes draw calls with it). */
  _tagOwner(id) {
    const w = this.world.children, sc = this.scene.children;
    for (let j = this._taggedW || 0; j < w.length; j++) if (!w[j].userData.sys) w[j].userData.sys = id;
    for (let j = this._taggedS || 0; j < sc.length; j++) if (!sc[j].userData.sys && sc[j] !== this.world) sc[j].userData.sys = id;
    this._taggedW = w.length; this._taggedS = sc.length;
  }

  start() {
    if (this._raf) return;
    this._lastNow = performance.now();
    this.governor.note('tier', this._lastNow);      // the first two seconds compile shaders: not a frame rate
    this._raf = requestAnimationFrame(this._tick);
  }
  stop() { cancelAnimationFrame(this._raf); this._raf = 0; }
  _tick(now) {
    this._raf = requestAnimationFrame(this._tick);
    if (this.contextLost) { this._lastNow = now; return; }
    const raw = now - this._lastNow;
    this._lastNow = now;
    // devicePixelRatio is also polled (one property read per frame): the matchMedia watch does not fire for every DPR
    // change (pf-check: an emulated 2 -> 1 change at constant CSS size went unnoticed until the next resize event)
    const dpr = window.devicePixelRatio || 1;
    if (dpr !== this._dpr) { if (this._dpr !== undefined) this._resizeDirty = true; this._dpr = dpr; }
    if (this._resizeDirty) { this._resizeDirty = false; this._resize(false); this.governor.note('resize', now); }
    this._live = true;
    // time.dt (smoothing, UI fades) is clamped to 0.1 s, but the documentary clock follows the wall clock through slow
    // frames and hitches of up to DOC_CATCHUP_S: narration plays on the audio clock in real time, so a film clock that
    // lost 0.1 s at every slow cut (or ran at 0.8x on an 8 fps machine) would drift away from it.  Longer gaps are a
    // suspension (debugger, system sleep; a hidden tab stops rAF and audio together) and are not caught up.
    // A seek (scrub, chapter jump, mode change) restarts the film at exactly the requested time: the seek frame does not
    // advance it, and the frame after it does not catch up the time the seek frame took to build (the narration line,
    // if one starts there, is only started after that frame).
    const seeking = this._seekFlag;
    const real = Math.max(0, raw / 1000), dt = Math.min(real, 0.1);
    this._docExtra = seeking ? -dt : real <= DOC_CATCHUP_S && !this._afterSeek ? real - dt : 0;
    try { this.frame(dt); } finally { this._live = false; this._docExtra = 0; this._afterSeek = seeking; }
    if (this.governor.enabled) this._govern(now, raw);
  }

  /** Advance by dt real seconds and render one frame.  Safe to call manually (capture / tests). */
  frame(dt = 1 / 60) {
    const t0 = performance.now();
    const time = this.time;
    time.dt = dt;
    time.frame++;
    // live loop only: wall time beyond the 0.1 s dt clamp that the documentary clock still has to cover (see _tick)
    const docDt = time.mode === 'doc' ? dt + (this._docExtra || 0) : dt;
    if (time.playing) {
      if (time.mode === 'doc') time.doc += docDt * time.rate;
      else {
        time.sim += dt * time.simRate;
        time.visual += dt * clamp(Math.abs(time.simRate), 0, 2);
        time.scale = time.simRate;
      }
    } else if (time.mode === 'explore') time.scale = 0;

    const ordered = this._ordered || this.systems;
    // phase 1: time + camera owners (director, controls): order < 10
    let k = 0;
    for (; k < ordered.length && ordered[k].order < 10; k++) this._update(ordered[k]);
    this._updatePrefetch();

    // bookkeeping between the phases
    time.dSim = time.sim - time.prevSim;
    time.jumped = this._seekFlag || time.dSim < 0 || Math.abs(time.dSim) > Math.max(2, Math.abs(time.scale) * docDt * 4 + 1);
    this._seekFlag = false;
    time.prevSim = time.sim;
    this._updateOrigin();
    this._updateAstronomy();
    if (!this.envProvider) this._fallbackEnv();

    // phase 2: everything else
    for (; k < ordered.length; k++) this._update(ordered[k]);

    this._syncUniforms();
    this.camera.updateMatrixWorld();
    this.renderer.info.reset();
    const timer = this._live ? this._gpuTimer : null;   // GPU time is measured on live frames only
    if (timer) timer.begin();
    if (this.renderFn) this.renderFn(this); else this.renderer.render(this.view.scene, this.view.camera);
    if (timer) timer.end();

    const s = this.stats;
    s.frameMs = performance.now() - t0;
    if (!this.boot.firstFrameAt) { this.boot.firstFrameAt = performance.now(); this.boot.firstFrameMs = s.frameMs; }
    s.fps = s.fps ? s.fps * 0.95 + (1 / Math.max(dt, 1e-3)) * 0.05 : 1 / Math.max(dt, 1e-3);
    s.calls = this.renderer.info.render.calls;
    s.triangles = this.renderer.info.render.triangles;
  }

  _update(sys) {
    if (sys.failed || !sys.update) return;
    const t0 = performance.now();
    try { sys.update(this); } catch (e) {
      sys._errors = (sys._errors || 0) + 1;
      if (sys._errors <= 3) this._err(`update ${sys.id}`, e);
      if (sys._errors > 120) { sys.failed = true; this._err(`update ${sys.id}`, 'disabled after repeated errors'); }
    }
    this.stats.system[sys.id] = performance.now() - t0;
    if (this.world.children.length !== this._taggedW || this.scene.children.length !== this._taggedS) this._tagOwner(sys.id);   // objects added lazily
  }

  /** app.prefetch <- the first frame of the director's next shot (its pure evaluate(); once per shot). */
  _updatePrefetch() {
    const pf = this.prefetch;
    if (!pf.enabled || this.time.mode !== 'doc') { pf.active = false; return; }
    const dir = this._dirSys === undefined ? (this._dirSys = this.getSystem('director')) : this._dirSys;
    const st = dir && !dir.failed ? dir.state : null;
    const nx = st && st.mode === 'doc' && dir.shots && typeof dir.evaluate === 'function' ? dir.shots[st.shotIndex + 1] : null;
    if (!nx) { pf.active = false; return; }
    if (pf.shot !== nx.id) {
      let ev = null;
      try { ev = dir.evaluate(nx.start, this._pfEv || (this._pfEv = {})); } catch (e) { ev = null; }
      if (!ev || !ev.pose || !ev.pose.position) { pf.active = false; return; }
      const P = ev.pose;
      pf.shot = nx.id; pf.index = st.shotIndex + 1; pf.docT = nx.start; pf.t = ev.sim; pf.scale = ev.scale;
      pf.camPos.copy(P.position); pf.fov = P.fov || 35;
      if (P.quaternion) pf.quat.copy(P.quaternion);
      if (P.target && P.target.isVector3) pf.target.copy(P.target);
      else if (P.quaternion) pf.target.set(0, 0, -100).applyQuaternion(P.quaternion).add(P.position);
      if (!P.quaternion) { _m4.lookAt(pf.camPos, pf.target, this.camera.up); pf.quat.setFromRotationMatrix(_m4); }
      pf.seq++;
    }
    pf.inSeconds = nx.start - st.t;
    pf.active = true;
  }

  _updateOrigin() {
    const p = this.camera.position;
    if (Math.hypot(p.x, p.z) < 90000) this.origin.set(0, 0, 0);
    else this.origin.set(Math.round(p.x / 4000) * 4000, 0, Math.round(p.z / 4000) * 4000);
    this.world.position.copy(this.origin).negate();
  }

  _updateAstronomy() {
    const env = this.env, cam = this.camera.position;
    const ll = geo.toLatLon(cam.x, cam.z);
    const s = geo.sunPosition(this.time.sim, ll.lat, ll.lon);
    env.sunAzimuth = s.azimuth; env.sunElevation = s.elevation;
    geo.azElToVec(s.azimuth, s.elevation, env.sunDir);
    const m = geo.moonPosition(this.time.sim, ll.lat, ll.lon);
    env.moonAzimuth = m.azimuth; env.moonElevation = m.elevation; env.moonIllumination = m.illumination;
    geo.azElToVec(m.azimuth, m.elevation, env.moonDir);
    env.dayFactor = smoothstep(-6, 4, s.elevation);
  }

  _syncUniforms() {
    const env = this.env, u = this.uniforms, time = this.time;
    u.uTime.value = time.visual;
    u.uSimTime.value = time.sim - SIM_EPOCH;
    u.uSunColor.value.copy(env.sunColor).multiplyScalar(1 / Math.PI);
    u.uMoonColor.value.copy(env.moonColor).multiplyScalar(1 / Math.PI);
    u.uAmbientSky.value.copy(env.ambientSky).multiplyScalar(1 / Math.PI);
    u.uAmbientGround.value.copy(env.ambientGround).multiplyScalar(1 / Math.PI);
    u.uDayFactor.value = env.dayFactor;
    const fog = this.scene.fog;
    if (fog) { fog.color.copy(env.fogColor); if (fog.isFogExp2) fog.density = env.fogDensity; }
    // the fog glow follows the sun by day and the moon at night
    const glowDir = env.sunElevation > -8 ? env.sunDir : env.moonDir;
    fogShared.sunDir[0] = glowDir.x; fogShared.sunDir[1] = glowDir.y; fogShared.sunDir[2] = glowDir.z;
    fogShared.sunColor[0] = env.fogSunColor.r; fogShared.sunColor[1] = env.fogSunColor.g; fogShared.sunColor[2] = env.fogSunColor.b;
    fogShared.params[0] = env.fogHeightFalloff; fogShared.params[1] = 0; fogShared.params[2] = env.fogSunPower; fogShared.params[3] = 1;
    this.renderer.toneMappingExposure = env.exposure;
  }

  // Minimal lighting + background used only when no sky system is loaded (dev sandboxes).
  _installFallbackEnv() {
    const sun = new THREE.DirectionalLight(0xffffff, 1);
    const hemi = new THREE.HemisphereLight(0xffffff, 0xffffff, 1);
    this.world.add(sun, sun.target, hemi);
    this._fallback = { sun, hemi };
    this.scene.background = new THREE.Color(0x8fb0d0);
  }
  _fallbackEnv() {
    const env = this.env, f = this._fallback;
    if (!f) return;
    const e = env.sunElevation;
    const day = smoothstep(-4, 8, e), warm = 1 - smoothstep(2, 30, e);
    env.sunColor.setRGB(3.4, 3.4 - 1.1 * warm, 3.3 - 2.2 * warm).multiplyScalar(smoothstep(-1, 6, e));
    env.ambientSky.setRGB(0.5, 0.66, 0.95).multiplyScalar(0.08 + 1.0 * day);
    env.ambientGround.setRGB(0.28, 0.26, 0.22).multiplyScalar(0.05 + 0.9 * day);
    env.skyZenith.setRGB(0.16, 0.34, 0.75).multiplyScalar(0.03 + day);
    env.skyHorizon.setRGB(0.6 + 0.3 * warm, 0.72, 0.86 - 0.2 * warm).multiplyScalar(0.04 + day);
    env.fogColor.copy(env.skyHorizon).multiplyScalar(0.9);
    env.fogSunColor.setRGB(1.0, 0.82, 0.6).multiplyScalar(0.05 + day);
    const c = this.camera.position;
    f.sun.color.copy(env.sunColor); f.sun.intensity = 1;
    f.sun.target.position.set(c.x, 0, c.z);
    f.sun.position.copy(f.sun.target.position).addScaledVector(env.sunDir, 1000);
    f.hemi.color.copy(env.ambientSky); f.hemi.groundColor.copy(env.ambientGround); f.hemi.intensity = 1;
    this.scene.background.copy(env.skyHorizon).lerp(env.skyZenith, 0.5);
  }

  /** force = false: skip when neither the size nor the pixel ratio changed (queued events: resize, DPR, fullscreen). */
  _resize(force = true) {
    if (this.contextLost) return;
    const w = Math.max(1, this.canvas.clientWidth || window.innerWidth), h = Math.max(1, this.canvas.clientHeight || window.innerHeight);
    const ceil = this._ceil || this.quality;            // the governor may lower the pixel ceilings live (tier step)
    let pr = Math.min(window.devicePixelRatio || 1, ceil.pixelRatio);
    const forced = this.params.num('pr');
    if (forced) pr = forced;
    else {
      if (w * h * pr * pr > ceil.maxPixels) pr = Math.sqrt(ceil.maxPixels / (w * h));
      pr *= this._canvasK;                              // governor: below the post system's floor the canvas itself shrinks
    }
    const key = `${w}x${h}@${pr.toFixed(4)}`;
    if (!force && key === this._sizeKey) return;
    this._sizeKey = key;
    this.pixelRatio = pr;
    this.renderer.setPixelRatio(pr);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.getDrawingBufferSize(this.uniforms.uResolution.value);
    for (const sys of this.systems) { try { if (!sys.failed && sys.resize) sys.resize(this, w, h, pr); } catch (e) { this._err(`resize ${sys.id}`, e); } }
  }
}
