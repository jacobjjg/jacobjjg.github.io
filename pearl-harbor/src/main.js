// Boot: create the App, load whichever systems exist, wire URL parameters and the dev API.
//
// URL parameters (all optional):
//   dev=1            developer mode: no title screen, explore mode, paused
//   sys=a,b,c        load only these systems          nosys=a,b   skip these
//   q=low|medium|high|ultra   force a quality tier (the frame-time governor then only adapts the resolution)
//   gov=0            no frame-time governor at all (fixed tier, fixed resolution)      pr=1.0   force pixel ratio (also turns the governor off)
//   t=07:55:30       start at this sim time (explore mode)        doc=123.4   start at this documentary time
//   cam=x,y,z,tx,ty,tz[,fov]  camera position + target (world metres)
//   look=id[,dist,az,el[,fov]]  orbit view of an entity
//   scene=dev/scenes/foo.js   run a dev fixture module after init: export default async (app) => {}
//   play=1           keep the clock running in dev mode          rate=60   explore-mode sim seconds per second
//   manual=1         no animation loop; frames are driven through window.__ph.frames() (screenshot tool); nothing adaptive runs
//   warm=0           skip the shader precompile + warm-up views behind the loader (production boot only); warm=all  do them even on a slow device
//   preload=0        no early asset downloads
//   ctxreload=0      after a lost WebGL context, carry on in place instead of reloading (diagnosis)
import * as THREE from 'three';
import { App } from './core/app.js';
import { SYSTEMS } from './systems/index.js';

const base = new URL('../', import.meta.url).href;
const canvas = document.getElementById('view');
const hud = document.getElementById('hud');
const loader = document.getElementById('loader');
const loaderText = document.getElementById('loader-text');
const loaderBar = document.getElementById('loader-bar');

// ---- asset preload (production boot only) ------------------------------------------------------------------
// The big rasters and data files are discovered one system at a time during init: on a real connection that is a
// chain of downloads, each starting when the previous system has finished.  Declaring them here starts every
// download at once, while the modules load and the first systems build; the consumers' own fetch() / <img> requests
// are then answered from the preload cache.  [path, how its consumer requests it, needed late].  Dev and tool-stepped
// sessions skip this (local files).  tools/pf-boot.mjs --live lists files missing from, or unused in, this table.
const PRELOAD = [
  ['assets/geo/island_height.png', 'fetch'], ['assets/geo/harbor_height.png', 'fetch'], ['assets/geo/harbor1941.json', 'fetch'],
  ['assets/geo/island_class.png', 'fetch'], ['assets/geo/harbor_class.png', 'fetch'],
  ['assets/geo/island_color.jpg', 'image'], ['assets/geo/harbor_color.jpg', 'image'],
  ['research/environment.json', 'fetch'], ['research/geography.json', 'fetch'], ['data/installations.json', 'fetch'],
  ['data/radar.json', 'fetch'], ['data/vignettes.json', 'fetch'], ['data/ground.json', 'fetch'], ['data/ships.json', 'fetch'],
  ['data/wave1.json', 'fetch'], ['data/wave2.json', 'fetch'], ['data/usair.json', 'fetch'],
  ['data/map.json', 'fetch', true], ['data/coast1941.json', 'fetch', true], ['assets/geo/ne_land.json', 'fetch', true],
  ['assets/geo/pacific_relief.jpg', 'image', true], ['research/chronology.json', 'fetch', true],
];
function preloadAssets() {
  try {
    const q = new URLSearchParams(window.location.search);
    for (const k of ['dev', 'sys', 't', 'cam', 'look', 'scene', 'manual', 'capture']) if (q.has(k)) return false;
    if (q.get('preload') === '0') return false;
    for (const [rel, as, late] of PRELOAD) {
      const l = document.createElement('link');
      l.rel = 'preload'; l.as = as; l.crossOrigin = 'anonymous'; l.href = base + rel;
      if (late) l.fetchPriority = 'low';
      document.head.appendChild(l);
    }
    return true;
  } catch (e) { return false; }
}
const preloaded = preloadAssets();

/** The loader's failure panel (index.html): what went wrong, in words, and that reloading is the remedy. */
function fail(title, body) {
  try {
    const t = document.getElementById('loader-fail-title'), b = document.getElementById('loader-fail-text');
    if (t && title) t.textContent = title;
    if (b && body) b.textContent = body;
    if (loader) { loader.style.display = ''; loader.classList.remove('done'); loader.classList.add('failed'); }
    if (loaderText) loaderText.textContent = 'Failed to start - see console.';
  } catch (e) { /* nothing more to do */ }
}

let app = null;
try { app = new App({ canvas, hud, base }); } catch (e) {
  console.error('[boot] renderer', e);
  fail('This film needs WebGL 2, which this browser or device did not provide.',
    'It runs in current versions of Chrome, Edge, Firefox and Safari. Check that hardware acceleration is switched on in the browser settings, close other tabs that use 3D graphics, then reload.');
  const msg = `[boot] ${e && e.stack ? e.stack : e}`;
  window.__ph = { app: null, THREE, errors: [msg], ready: Promise.resolve({ fatal: msg, systems: [], errors: [msg] }) };
}

if (app) {
const P = app.params;
const dev = P.bool('dev') || P.has('sys') || P.has('t') || P.has('cam') || P.has('look') || P.has('scene') || P.has('manual');
app.dev = dev;

let readyResolve;
const ph = (window.__ph = {
  app, THREE,
  ready: new Promise((r) => (readyResolve = r)),
  errors: app.errors,
  seekSim: (t) => app.seekSim(t),
  seekDoc: (s) => app.seekDoc(s),
  cam: (pos, target, fov) => app.setCamera(pos, target, fov),
  look: (id, opts) => app.lookAtEntity(id, opts),
  /** render n frames, advancing dt real seconds each (0 = frozen time). */
  frames: (n = 1, dt = 0) => { for (let i = 0; i < n; i++) app.frame(dt); return ph.info(); },
  info: () => ({
    time: { sim: app.time.sim, doc: app.time.doc, mode: app.time.mode, scale: app.time.scale },
    camera: { pos: app.camera.position.toArray().map((v) => +v.toFixed(1)), fov: app.camera.fov },
    stats: { frameMs: +app.stats.frameMs.toFixed(1), calls: app.stats.calls, triangles: app.stats.triangles, system: app.stats.system },
    systems: app.systems.map((s) => ({ id: s.id, failed: !!s.failed, initMs: Math.round(s.initMs || 0) })),
    quality: app.quality.tier, pixelRatio: app.pixelRatio, synthTerrain: app.height.synthetic,
    // boot timings in ms since navigation start; governor = the frame-time governor's state (disabled for tool-stepped frames)
    boot: { ...app.boot, ...bootMarks },
    governor: { ...app.governor.state, choice: app.qualityChoice },
    errors: app.errors.slice(),
  }),
});
const bootMarks = { mainAt: Math.round(performance.now()), importMs: 0, warmMs: 0, warmFrames: 0, preload: preloaded ? PRELOAD.map((p) => p[0]) : [] };

// ---- loader: real progress -------------------------------------------------------------------------------
// The bar moves in proportion to where the time goes (typical init cost of each system, measured with
// tools/pf-boot.mjs), not in equal steps; a system missing from the table counts as 2.
// Units of about 0.1 s: medians of three cold boots at 'low' (tools/pf-boot.mjs, software GL, 2026-11-29); 'the first
// frame' is the opening frame + shader precompile + one view per chapter behind the loader.
const WEIGHT = { 'terrain data': 3, director: 1, controls: 1, sky: 4, clouds: 5, terrain: 14, ocean: 6, installations: 4, vegetation: 12, ships: 5, battle: 17, aircraft: 6, people: 1, radar: 2, weapons: 1, fx: 1, map: 5, audio: 1, hud: 1, post: 1, 'the first frame': 24 };
const weightOf = (label) => WEIGHT[label] || 2;
let progressTotal = 1, progressDone = 0;
function setProgress(label, fraction) {
  if (loaderText) loaderText.textContent = `Loading ${label}…`;
  if (loaderBar) loaderBar.style.width = `${Math.max(0, Math.min(100, Math.round(fraction * 100)))}%`;
}
app.events.on('progress', ({ label, finished }) => {
  if (finished) { progressDone += weightOf(label); if (loaderBar) loaderBar.style.width = `${Math.round((progressDone / progressTotal) * 100)}%`; return; }
  setProgress(label, progressDone / progressTotal);
  if (label === 'terrain data') progressDone += weightOf(label);
});

// Only 404 / 410 mean "not present".  A host that refuses HEAD (405, 501 ...) or a probe that fails is not proof of absence:
// the import is tried and its own failure is reported.
async function exists(url) {
  try { const r = await fetch(url, { method: 'HEAD', cache: 'no-cache' }); return r.ok || (r.status !== 404 && r.status !== 410); } catch (e) { return true; }
}

// Systems the film cannot do without: when one of them fails to load the viewer is told, instead of being shown a broken picture.
const ESSENTIAL = ['director', 'sky', 'terrain', 'ocean', 'ships', 'battle'];

async function boot() {
  const only = P.list('sys'), skip = P.list('nosys') || [];
  const wanted = SYSTEMS.filter((s) => !(only && !only.includes(s.id)) && !skip.includes(s.id));
  // every module is fetched in parallel (one round trip instead of two per system in sequence); registration keeps the manifest order
  const tImport = performance.now();
  const missing = [];
  const mods = await Promise.all(wanted.map(async (s) => {
    const url = new URL(s.path, new URL('./systems/', import.meta.url)).href;
    if (!(await exists(url))) { if (dev) console.info(`[boot] system "${s.id}" not present - skipped`); missing.push(s.id); return null; }
    try { return await import(url); } catch (e) { app._err(`load ${s.id}`, e); missing.push(s.id); return null; }
  }));
  wanted.forEach((s, i) => {
    const mod = mods[i];
    if (!mod) return;
    try {
      const sys = mod.default;
      if (!sys || !sys.id) throw new Error(`${s.path} must default-export a system object with an id`);
      if (sys.order == null) sys.order = s.order;
      app.use(sys);
    } catch (e) { app._err(`load ${s.id}`, e); missing.push(s.id); }
  });
  bootMarks.importMs = Math.round(performance.now() - tImport);
  const production = !dev;
  const warm = production && !app.manual && P.bool('warm', true);
  progressTotal = weightOf('terrain data') + app.systems.reduce((a, s) => a + weightOf(s.id), 0) + (warm ? weightOf('the first frame') : 0);
  await app.init();

  // ---- URL-driven state ---------------------------------------------------------------
  if (P.has('rate')) app.time.simRate = P.num('rate', 1);
  if (P.has('doc')) app.seekDoc(P.num('doc', 0));
  else if (P.has('t')) app.seekSim(P.str('t'));
  else if (dev) app.seekSim('07:55');
  if (dev && !P.bool('play')) app.pause();

  const sceneMod = P.str('scene');
  if (sceneMod) {
    try { const m = await import(new URL(sceneMod, base).href); await m.default(app); } catch (e) { app._err('scene', e); }
  }
  const cam = P.nums('cam');
  if (cam && cam.length >= 6) app.setCamera(cam.slice(0, 3), cam.slice(3, 6), cam[6]);
  const look = P.list('look');
  if (look) {
    app.frame(0); // let entities settle so positions are valid
    app.lookAtEntity(look[0], { dist: +look[1] || 800, az: look[2] != null ? +look[2] : 135, el: look[3] != null ? +look[3] : 15, fov: look[4] ? +look[4] : undefined });
  }

  // ---- a film that cannot play says so ----------------------------------------------------
  const broken = ESSENTIAL.filter((id) => (!only || only.includes(id)) && !skip.includes(id) && (missing.includes(id) || (app.getSystem(id) && app.getSystem(id).failed)));
  if (production && broken.length) {
    console.error('[boot] essential systems failed:', broken.join(', '), app.errors);
    fail('The film could not load completely.',
      `Part of it did not arrive (${broken.join(', ')}). This is usually an interrupted download: check the connection and reload the page. If it happens every time, try a current version of Chrome, Edge, Firefox or Safari.`);
    readyResolve(ph.info());
    return;
  }

  // a system that is not essential and failed: the film plays without it; say which in the console and to the HUD
  bootMarks.failed = [...new Set(missing.concat(app.systems.filter((s) => s.failed).map((s) => s.id)))];
  if (bootMarks.failed.length) {
    console.warn('[boot] running without:', bootMarks.failed.join(', '), '- reloading the page may bring them back');
    app.events.emit('boot-degraded', { failed: bootMarks.failed.slice() });
  }

  // ---- warm-up behind the loader (production only) ----------------------------------------
  // The first frame of a view compiles its shaders and uploads its textures: seconds of stall on some drivers.
  // Spend that time while the loading screen is still up, on the opening view and on a few views the film cuts to
  // early, so the title card appears over a moving picture and the first cuts do not hitch.  Seeking around is safe
  // by the stateless rule; the opening state is restored afterwards.  Never in dev / tool-stepped sessions.
  if (warm) await warmUp();

  // resume after a reload forced by a lost WebGL context: the viewer gets back to where the film was
  let resume = null;
  try {
    resume = JSON.parse(window.sessionStorage.getItem('ph.resume') || 'null');
    window.sessionStorage.removeItem('ph.resume');
    if (resume && !(Date.now() - (resume.at || 0) < 5 * 60e3)) resume = null;
  } catch (e) { resume = null; }
  if (resume && resume.began && production) {
    const off = app.events.on('begin', (b) => {
      off();
      setTimeout(() => { if (b && b.mode === 'explore') app.seekSim(resume.sim); else if (resume.mode === 'doc') app.seekDoc(resume.doc); }, 0);
    });
  }

  if (loader) { if (dev) loader.style.display = 'none'; loader.classList.add('done'); }
  if (!dev) app.events.emit('boot-complete');   // the HUD shows the title card and starts the documentary on "begin"
  if (!P.bool('manual')) app.start(); else app.frame(0);
  readyResolve(ph.info());
}

const paint = () => new Promise((r) => { let d = false; const f = () => { if (!d) { d = true; r(); } }; if (!document.hidden) requestAnimationFrame(() => setTimeout(f, 0)); setTimeout(f, 120); });

/**
 * Hand every material of the world to the shader compiler at once (three.js compileAsync: with
 * KHR_parallel_shader_compile the driver links them on its own threads while the loader animates).  A material seen
 * for the first time at a cut otherwise compiles synchronously on that frame - the worst hitch a real GPU has
 * (50 - 500 ms per program on Windows / D3D).  Compiling changes nothing in the picture.  Resolves with the number of
 * programs added; gives up waiting after budgetMs (whatever is still linking finishes in the background).
 */
async function precompile(budgetMs = 4000) {
  const r = app.renderer, progs = () => r.info.programs || [];
  const n0 = progs().length, t0 = performance.now();
  let linked = 0;
  try {
    app.world.updateMatrixWorld(true);
    // compile for the target the world is really drawn into: with the post system that is its linear HDR target, and
    // three.js builds a different program variant for it (no tone mapping, linear output) than for the canvas
    const post = app.getSystem('post');
    const rt = post && !post.failed && post.sceneRT && (!post.getState || post.getState().enabled) ? post.sceneRT : null;
    const prevRT = r.getRenderTarget();
    let ready;
    r.setRenderTarget(rt);
    try { ready = r.compileAsync(app.scene, app.camera); } finally { r.setRenderTarget(prevRT); }
    await Promise.race([ready, new Promise((res) => setTimeout(res, budgetMs))]);
    // Without KHR_parallel_shader_compile (Safari, software GL) the link completes at a program's first use: take that
    // stall here, behind the loader and within the budget, instead of on the first frame of a shot.  With the
    // extension the links are done by now and this costs nothing.
    let lastPaint = performance.now();
    for (const p of progs().slice()) {
      if (performance.now() - t0 > budgetMs) break;
      if (p && typeof p.getUniforms === 'function') { p.getUniforms(); linked++; }
      if (performance.now() - lastPaint > 100) { await paint(); lastPaint = performance.now(); }
    }
  } catch (e) { console.warn('[boot] precompile skipped:', e && e.message ? e.message : e); }
  bootMarks.compileMs = Math.round(performance.now() - t0);
  bootMarks.linked = linked;
  return (bootMarks.compiled = progs().length - n0);
}
ph.precompile = precompile;

const WARM_TOTAL_MS = 7000;   // the whole warm-up (precompile + views) stops starting new work after this
const WARM_SLOW_MS = 1500;    // an opening frame slower than this: no precompile, no extra views

async function warmUp() {
  const t0 = performance.now();
  setProgress('the first frame', progressDone / progressTotal);
  await paint();
  const dir = app.getSystem('director');
  const saved = { mode: app.time.mode, sim: app.time.sim, doc: app.time.doc, playing: app.time.playing, pos: app.camera.position.clone(), quat: app.camera.quaternion.clone(), fov: app.camera.fov };
  let moved = false;
  try {
    // the opening view first (lights and shadows in the state the film starts with), then everything else in parallel
    const tf = performance.now();
    app.frame(0); bootMarks.warmFrames++;
    const openMs = performance.now() - tf;
    // A device that needs more than WARM_SLOW_MS for the opening frame (software GL, a very weak GPU) would spend tens of
    // seconds here compiling programs and building views that only some later cuts need: let it start the film now.
    if (openMs > WARM_SLOW_MS && P.str('warm') !== 'all') { bootMarks.warmSkipped = `opening frame ${Math.round(openMs)} ms`; throw null; }
    await precompile(Math.min(4000, WARM_TOTAL_MS));
    await paint();
    // film views first (they are what would otherwise hitch at a cut), the opening view last so it is what the card shows
    const shots = dir && !dir.failed && Array.isArray(dir.shots) ? dir.shots : [];
    const picks = [];
    if (shots.length) {
      // every shot of the cold open (the viewer's first minute: pf-check found its cuts to be the worst first-visit
      // hitches of the film - hero hulls, crowds, terrain tiles built on the cut frame), then the first shot of each
      // later chapter (the chapter menu jumps there; different places, different materials)
      const at = (s) => s.start + Math.min(1, (s.dur || 2) * 0.5), seen = new Set();
      const first = shots[0] && shots[0].chapter;
      for (const s of shots) if (s && typeof s.start === 'number' && s.chapter === first) picks.push(at(s));
      seen.add(first);
      for (const s of shots) { if (s && s.chapter != null && !seen.has(s.chapter) && typeof s.start === 'number') { seen.add(s.chapter); picks.push(at(s)); } }
    }
    for (const t of picks) {
      if (performance.now() - t0 > WARM_TOTAL_MS) break;     // never hold the title card back for longer than this
      moved = true; app.seekDoc(t); app.frame(0); bootMarks.warmFrames++;
      await paint();
    }
  } catch (e) { if (e) console.warn('[boot] warm-up skipped:', e && e.message ? e.message : e); }
  // back to the opening state (nothing to restore when no other view was visited)
  if (moved) {
    if (saved.mode === 'doc') app.seekDoc(saved.doc); else { app.seekSim(saved.sim); }
    if (!saved.playing) app.pause(); else app.time.playing = true;
    app.camera.position.copy(saved.pos); app.camera.quaternion.copy(saved.quat); app.camera.fov = saved.fov; app.camera.updateProjectionMatrix();
    try { app.frame(0); bootMarks.warmFrames++; } catch (e) { app._err('warm-up', e); }
  }
  progressDone += weightOf('the first frame');
  if (loaderBar) loaderBar.style.width = '100%';
  await paint();
  bootMarks.warmMs = Math.round(performance.now() - t0);
}

boot().catch((e) => {
  app._err('boot', e);
  fail('This film could not start.', 'Something went wrong while loading. Reloading the page usually helps; if it does not, try a current version of Chrome, Edge, Firefox or Safari.');
  readyResolve(ph.info());
});
}
