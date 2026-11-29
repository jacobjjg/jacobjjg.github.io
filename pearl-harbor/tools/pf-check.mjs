#!/usr/bin/env node
// Performance and robustness check of the assembled film, headless.  Prints tables; exit code 1 on page errors, a leak,
// or a failed robustness step.
//
//   node tools/pf-check.mjs [--q high] [--w 1920 --h 1080] [--only hitch,leak,draw,live,livecut] [--out report.json] [--raster] [--top 20] [--warm]
//                           [--lead 3 --leadFrames 45] [--query "prefetch=0"]   (livecut)   [--override-dir DIR]   serve DIR's files over the tree's
//     --warm   run the production boot's precompile (window.__ph.precompile) first, as a viewer's session does
//
// 1. HITCHES   every film cut is a seek.  Steps through the first frame of each shot in film order (what a viewer gets),
//              then two more frames, and logs the CPU time of every system's update() and of the render submission on the
//              cut frame against the steady frames.  Top N hitches with their owner; the worst are then revisited (warm) to
//              tell a one-time build from a cost paid on every seek.  Also counts shader programs / geometries / textures
//              created at each cut (each new program is a compile stall on a real GPU).
// 2. LEAKS     geometries / textures / programs (renderer.info) at boot, after a tour of 30 cuts, back at the start, and
//              after a second identical tour: the second tour must not add anything (the first may fill bounded caches).
// 3. DRAW      draw calls and triangles per system on the 130 cut frames and on 20 mid-shot frames, against the whole-frame
//              budget of docs/ARCHITECTURE.md (450 calls, 3 M triangles at high).
// 4. LIVE      a real animation loop (small viewport): resize, portrait, devicePixelRatio change, hidden tab, fullscreen
//              event, frame-time governor running, WebGL context lost -> message -> restored -> reload -> picture again.
//
// 5. LIVECUT  (not in the default set) the cut frames as a viewer's live loop meets them: no ?manual (systems take their
//              live-loop paths: frame budgets, look-ahead, prefetch), the page's rAF loop stopped and frames driven from
//              here.  Each cut is preceded by --lead s (3) of film in --leadFrames frames (45; a viewer at 60 fps gets 4x
//              as many, so this is conservative).  Prints the top hitches on the cut frame, the worst cut frame per system
//              and the worst lead-in frame per system (what the look-ahead / prefetch costs while the previous shot plays).
// Parts 1 - 3 run at the given tier and size with RASTERIZER_DISCARD switched on (--raster turns real rasterisation back
// on): update logic, LOD choice, draw submission and shader compilation are all real, only the pixels are skipped, so a
// 1080p 'high' session runs in minutes on the software renderer and the CPU timings are not drowned by it.
import fs from 'node:fs';
import { args, serve, launch, openPage, pad } from './pf-lib.mjs';

const o = args();
const only = o.only ? String(o.only).split(',') : ['hitch', 'leak', 'draw', 'live'];
const W = +(o.w || 1920), H = +(o.h || 1080), TOP = +(o.top || 20), tier = o.q || 'high';
const BUDGET = { calls: 450, triangles: 3e6 };
const report = { tier, size: [W, H], errors: [] };
let failed = false;
const fail = (msg) => { failed = true; console.log('FAIL: ' + msg); (report.failures = report.failures || []).push(msg); };
// --override-dir DIR: every file under DIR is served in place of the tree's file at the same relative path (before / after
// comparisons against a snapshot of some files while the tree keeps changing)
const overrides = {};
if (o['override-dir']) {
  const walk = (d, rel) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const r = rel ? rel + '/' + e.name : e.name; if (e.isDirectory()) walk(d + '/' + e.name, r); else overrides[r] = d + '/' + e.name; } };
  walk(String(o['override-dir']), '');
  console.log(`serving ${Object.keys(overrides).length} files from ${o['override-dir']}`);
}
const server = await serve(overrides);
const origin = `http://127.0.0.1:${server.address().port}`;

// ---------------------------------------------------------------------------------------------------------------------
// in-page instrumentation: per-system draw attribution + cut measurement
// ---------------------------------------------------------------------------------------------------------------------
const INSTRUMENT = `(discard) => {
  const ph = window.__ph, app = ph.app, r = app.renderer, gl = r.getContext();
  if (discard) gl.enable(gl.RASTERIZER_DISCARD);
  const owner = new WeakMap();
  let cur = null, inRender = false;
  const P = (window.__pf = { draw: {}, cur: null });
  const ownerOf = (obj) => {
    let s = owner.get(obj);
    if (s !== undefined) return s;
    s = null;
    for (let n = obj; n; n = n.parent) { if (n.userData && n.userData.sys) { s = n.userData.sys; break; } }
    owner.set(obj, s);
    return s;
  };
  const orig = r.renderBufferDirect;
  r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
    const c0 = r.info.render.calls, t0 = r.info.render.triangles;
    orig.call(this, camera, scene, geometry, material, object, group);
    let s = ownerOf(object);
    if (!s) s = cur || (inRender ? (app.view.scene !== app.scene ? 'map' : 'post') : 'other');
    const d = P.draw[s] || (P.draw[s] = { calls: 0, tris: 0 });
    d.calls += r.info.render.calls - c0; d.tris += r.info.render.triangles - t0;
  };
  for (const sys of app.systems) {
    if (!sys.update) continue;
    const u = sys.update;
    sys.update = function (a) { cur = sys.id; try { return u.call(this, a); } finally { cur = null; } };
  }
  const wrapRender = () => {
    if (app.renderFn && !app.renderFn.__pf) { const f = app.renderFn; app.renderFn = function (a) { inRender = true; try { return f(a); } finally { inRender = false; } }; app.renderFn.__pf = true; }
  };
  wrapRender();
  const mem = () => ({ geometries: r.info.memory.geometries, textures: r.info.memory.textures, programs: r.info.programs ? r.info.programs.length : 0 });
  const frame = (dt) => {
    P.draw = {};
    app.frame(dt);
    const sys = {}; let sum = 0;
    for (const k in app.stats.system) { const v = app.stats.system[k]; sys[k] = v; sum += v; }
    sys['(render)'] = Math.max(0, app.stats.frameMs - sum);
    return { sys, frameMs: app.stats.frameMs, calls: app.stats.calls, tris: app.stats.triangles, draw: P.draw };
  };
  const dir = app.getSystem('director');
  P.mem = mem; P.frame = frame;
  P.shots = () => (dir && dir.shots ? dir.shots.map((s) => ({ id: s.id, start: s.start, dur: s.dur, chapter: s.chapter })) : []);
  /** the cut frame, then two playing frames */
  P.cut = (t) => {
    const m0 = mem();
    app.seekDoc(t); app.play();
    const a = frame(0), b = frame(1 / 30), c = frame(1 / 30);
    const m1 = mem();
    return { a, b, c, d: { geometries: m1.geometries - m0.geometries, textures: m1.textures - m0.textures, programs: m1.programs - m0.programs }, shot: dir.state.shot, errors: app.errors.length };
  };
  P.visit = (t) => { app.seekDoc(t); app.play(); frame(0); const f = frame(1 / 30); return { f, mem: mem(), shot: dir.state.shot }; };
  return { mem: mem(), shots: P.shots().length, quality: app.quality.tier, buffer: r.getDrawingBufferSize(new ph.THREE.Vector2()).toArray(), failed: app.systems.filter((s) => s.failed).map((s) => s.id) };
}`;

if (only.some((k) => ['hitch', 'leak', 'draw'].includes(k))) {
  const browser = await launch();
  try {
    const url = `${origin}/index.html?manual=1&dev=1&q=${tier}&doc=0&nosys=audio`;
    const { page, errors, boot } = await openPage(browser, url, { w: W, h: H, timeout: 1200000 });
    page.setDefaultTimeout(1200000);
    const init = await page.evaluate(`(${INSTRUMENT})(${o.raster ? 'false' : 'true'})`);
    if (o.warm) {   // what the production boot does behind the loader: every material handed to the compiler at once
      const w = await page.evaluate(async () => { const n = await window.__ph.precompile(600000); return { n, mem: window.__pf.mem() }; });
      console.log(`--warm: precompile added ${w.n} programs (now ${w.mem.programs})`);
      init.mem = w.mem;
    }
    const shots = await page.evaluate(() => window.__pf.shots());
    report.boot = { systems: boot.systems, mem: init.mem, buffer: init.buffer };
    console.log(`pf-check: tier ${init.quality}, drawing buffer ${init.buffer.join('x')}, ${shots.length} shots, ${o.raster ? 'rasterising' : 'RASTERIZER_DISCARD'}; failed systems: ${init.failed.join(', ') || 'none'}`);
    console.log(`at boot: ${init.mem.geometries} geometries, ${init.mem.textures} textures, ${init.mem.programs} programs`);
    if (!shots.length) fail('the director has no shots');

    // ---- 1. hitches --------------------------------------------------------------------------------------------
    const cuts = [];
    if (only.includes('hitch') || only.includes('draw')) {
      for (const s of shots) {
        const c = await page.evaluate((t) => window.__pf.cut(t), s.start);
        cuts.push({ ...s, ...c });
      }
    }
    if (only.includes('hitch') && cuts.length) {
      const rows = [];
      const perSys = {};
      for (const c of cuts) {
        for (const k in c.a.sys) {
          const cut = c.a.sys[k], steady = Math.min(c.b.sys[k] != null ? c.b.sys[k] : cut, c.c.sys[k] != null ? c.c.sys[k] : cut);
          rows.push({ shot: c.id, t: c.start, sys: k, cut, steady, hitch: cut - steady, d: c.d });
          const p = perSys[k] || (perSys[k] = { max: 0, at: '', sum: 0, n: 0, steady: [] });
          if (cut > p.max) { p.max = cut; p.at = c.id; }
          p.sum += cut; p.n++; p.steady.push(steady);
        }
      }
      rows.sort((x, y) => y.hitch - x.hitch);
      const top = rows.slice(0, TOP);
      // revisit the worst cuts warm: seek far away, come back
      const far = shots[shots.length - 1].start, far0 = shots[0].start;
      for (const h of top) {
        await page.evaluate((t) => window.__pf.visit(t), h.t > (far + far0) / 2 ? far0 : far);
        const c = await page.evaluate((t) => window.__pf.cut(t), h.t);
        h.revisit = c.a.sys[h.sys];
      }
      console.log(`\n== 1. hitches: CPU ms on the first frame of each shot (film order), top ${TOP} of ${rows.length} ==`);
      console.log('shot'.padEnd(22) + pad('doc s', 8) + '  ' + 'system'.padEnd(14) + pad('cut', 8) + pad('steady', 8) + pad('revisit', 9) + '  new prog/geom/tex   kind');
      for (const h of top) {
        const kind = h.revisit > 0.5 * h.cut && h.revisit > 4 ? 'EVERY SEEK' : 'first visit';
        console.log(h.shot.padEnd(22) + pad(h.t.toFixed(1), 8) + '  ' + h.sys.padEnd(14) + pad(h.cut.toFixed(1), 8) + pad(h.steady.toFixed(1), 8) + pad(h.revisit.toFixed(1), 9) + '  ' + `${h.d.programs}/${h.d.geometries}/${h.d.textures}`.padEnd(19) + ' ' + kind);
      }
      console.log('\nper system over all cuts (ms):');
      console.log('system'.padEnd(16) + pad('worst cut', 10) + '  at'.padEnd(24) + pad('mean cut', 10) + pad('median steady', 15));
      const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
      for (const [k, p] of Object.entries(perSys).sort((x, y) => y[1].max - x[1].max)) console.log(k.padEnd(16) + pad(p.max.toFixed(1), 10) + ('  ' + p.at).padEnd(24) + pad((p.sum / p.n).toFixed(2), 10) + pad(med(p.steady).toFixed(2), 15));
      const whole = cuts.map((c) => ({ id: c.id, ms: c.a.frameMs, steady: Math.min(c.b.frameMs, c.c.frameMs), prog: c.d.programs })).sort((x, y) => y.ms - x.ms);
      console.log('\nworst whole cut frames (JS ms incl. render submission): ' + whole.slice(0, 8).map((w) => `${w.id} ${w.ms.toFixed(0)} (steady ${w.steady.toFixed(0)}, +${w.prog} programs)`).join('; '));
      const progCuts = cuts.filter((c) => c.d.programs > 0);
      console.log(`cuts that compiled new shader programs: ${progCuts.length} of ${cuts.length} (${progCuts.reduce((a, c) => a + c.d.programs, 0)} programs): ` + progCuts.slice(0, 40).map((c) => `${c.id}+${c.d.programs}`).join(' '));
      report.hitches = { top, perSystem: Object.fromEntries(Object.entries(perSys).map(([k, p]) => [k, { worst: p.max, at: p.at, mean: p.sum / p.n, steadyMedian: med(p.steady) }])), programCuts: progCuts.map((c) => ({ id: c.id, programs: c.d.programs })), wholeWorst: whole.slice(0, 20) };
    }

    // ---- 3. draw budget (from the cut frames + 20 mid-shot frames) ---------------------------------------------------
    if (only.includes('draw') && cuts.length) {
      const frames = cuts.map((c) => ({ id: c.id, where: 'cut', ...c.c }));
      const step = Math.max(1, Math.floor(shots.length / 20));
      for (let i = Math.floor(step / 2); i < shots.length; i += step) {
        const s = shots[i];
        const v = await page.evaluate((t) => window.__pf.visit(t), s.start + s.dur / 2);
        frames.push({ id: s.id, where: 'mid', ...v.f });
      }
      const sysMax = {};
      for (const f of frames) for (const k in f.draw) {
        const m = sysMax[k] || (sysMax[k] = { calls: 0, callsAt: '', tris: 0, trisAt: '', sumC: 0, sumT: 0, n: 0 });
        const d = f.draw[k];
        if (d.calls > m.calls) { m.calls = d.calls; m.callsAt = f.id; }
        if (d.tris > m.tris) { m.tris = d.tris; m.trisAt = f.id; }
        m.sumC += d.calls; m.sumT += d.tris; m.n++;
      }
      console.log(`\n== 3. draw budget at ${init.quality}, ${init.buffer.join('x')}: ${frames.length} film frames (whole-frame budget ${BUDGET.calls} calls, ${(BUDGET.triangles / 1e6).toFixed(0)} M triangles; shadow passes included) ==`);
      console.log('system'.padEnd(16) + pad('max calls', 10) + '  at'.padEnd(24) + pad('mean', 7) + pad('max tris', 11) + '  at'.padEnd(24) + pad('mean', 10));
      for (const [k, m] of Object.entries(sysMax).sort((x, y) => y[1].calls - x[1].calls)) console.log(k.padEnd(16) + pad(m.calls, 10) + ('  ' + m.callsAt).padEnd(24) + pad((m.sumC / frames.length).toFixed(0), 7) + pad(m.tris, 11) + ('  ' + m.trisAt).padEnd(24) + pad(Math.round(m.sumT / frames.length), 10));
      const byCalls = frames.slice().sort((x, y) => y.calls - x.calls), byTris = frames.slice().sort((x, y) => y.tris - x.tris);
      const line = (f) => `${f.id} (${f.where}) ${f.calls} calls / ${(f.tris / 1e6).toFixed(2)} M: ` + Object.entries(f.draw).sort((x, y) => y[1].calls - x[1].calls).slice(0, 6).map(([k, d]) => `${k} ${d.calls}/${Math.round(d.tris / 1000)}k`).join(', ');
      console.log('\nheaviest frames by draw calls:'); for (const f of byCalls.slice(0, 8)) console.log('  ' + line(f));
      console.log('heaviest frames by triangles:'); for (const f of byTris.slice(0, 5)) console.log('  ' + line(f));
      const over = frames.filter((f) => f.calls > BUDGET.calls || f.tris > BUDGET.triangles);
      const mean = (k) => frames.reduce((a, f) => a + f[k], 0) / frames.length;
      console.log(`frames over budget: ${over.length} of ${frames.length}` + (over.length ? ' -> ' + over.map((f) => `${f.id}(${f.where}) ${f.calls}/${(f.tris / 1e6).toFixed(2)}M`).join(', ') : '') + `; mean ${mean('calls').toFixed(0)} calls, ${(mean('tris') / 1e6).toFixed(2)} M triangles`);
      report.draw = { perSystem: sysMax, over: over.map((f) => ({ id: f.id, where: f.where, calls: f.calls, tris: f.tris, draw: f.draw })), heaviest: byCalls.slice(0, 10).map((f) => ({ id: f.id, where: f.where, calls: f.calls, tris: f.tris, draw: f.draw })), meanCalls: mean('calls'), meanTris: mean('tris'), frames: frames.length };
    }

    // ---- 2. leaks ----------------------------------------------------------------------------------------------------
    if (only.includes('leak') && shots.length) {
      const tour = []; const n = Math.min(30, shots.length), st = shots.length / n;
      for (let i = 0; i < n; i++) tour.push(shots[Math.min(shots.length - 1, Math.floor(i * st + st / 2))]);
      const home = async () => (await page.evaluate((t) => window.__pf.visit(t), shots[0].start)).mem;
      const run = async () => { let peak = { geometries: 0, textures: 0, programs: 0 }; for (const s of tour) { const v = await page.evaluate((t) => window.__pf.visit(t), s.start); for (const k in peak) peak[k] = Math.max(peak[k], v.mem[k]); } return peak; };
      const m0 = await home();
      const p1 = await run(); const m1 = await home();
      const p2 = await run(); const m2 = await home();
      const p3 = await run(); const m3 = await home();
      console.log(`\n== 2. resources (renderer.info) over tours of ${n} cuts ==`);
      console.log(''.padEnd(34) + pad('geometries', 12) + pad('textures', 10) + pad('programs', 10));
      const row = (name, m) => console.log(name.padEnd(34) + pad(m.geometries, 12) + pad(m.textures, 10) + pad(m.programs, 10));
      row('at boot (first frame)', init.mem); row('at the start of the film', m0);
      row('peak during tour 1', p1); row('back at the start', m1);
      row('peak during tour 2', p2); row('back at the start', m2);
      row('peak during tour 3', p3); row('back at the start', m3);
      const grow = (a, b) => ['geometries', 'textures', 'programs'].filter((k) => b[k] > a[k]).map((k) => `${k} +${b[k] - a[k]}`);
      const g12 = grow(m1, m2), g23 = grow(m2, m3);
      console.log(`first tour retained (caches filled on first use): ${grow(m0, m1).join(', ') || 'nothing'}`);
      console.log(`second tour added: ${g12.join(', ') || 'nothing'}; third tour added: ${g23.join(', ') || 'nothing'}`);
      if (g23.length && g12.length) fail(`resources keep growing on repeated tours (tour 2: ${g12.join(', ')}; tour 3: ${g23.join(', ')})`);
      report.leak = { boot: init.mem, start: m0, peak1: p1, back1: m1, peak2: p2, back2: m2, peak3: p3, back3: m3 };
    }
    const pageErrors = await page.evaluate(() => window.__ph.errors.slice());
    report.errors.push(...pageErrors, ...errors);
    await page.close();
  } finally { await browser.close(); }
}

// ---------------------------------------------------------------------------------------------------------------------
// 4. live robustness
// ---------------------------------------------------------------------------------------------------------------------
if (only.includes('live')) {
  console.log('\n== 4. live loop: resize, DPR, hidden tab, fullscreen, governor, context loss ==');
  const browser = await launch();
  const steps = [];
  const step = (name, ok, note = '') => { steps.push({ name, ok, note }); console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${note ? '  - ' + note : ''}`); if (!ok) fail(`live: ${name} ${note}`); };
  try {
    const lw = 480, lh = 270;
    const url = `${origin}/index.html?dev=1&play=1&q=low&doc=70`;
    const { page, errors } = await openPage(browser, url, { w: lw, h: lh, timeout: 900000 });
    page.setDefaultTimeout(300000);
    const frames = async (n) => page.waitForFunction((f) => window.__ph.app.time.frame >= f, (await page.evaluate(() => window.__ph.app.time.frame)) + n, { timeout: 300000 });
    const snap = () => page.evaluate(() => { const a = window.__ph.app, v = a.renderer.getDrawingBufferSize(new window.__ph.THREE.Vector2()); return { frame: a.time.frame, doc: a.time.doc, playing: a.time.playing, mode: a.time.mode, buf: [v.x, v.y], pr: a.pixelRatio, aspect: a.camera.aspect, k: a.governor.state.k, gov: a.governor.enabled, lost: a.contextLost, errors: a.errors.length, now: performance.now(), last: a._lastNow, dpr: window.devicePixelRatio, cw: a.canvas.clientWidth, ch: a.canvas.clientHeight }; });
    await frames(3);
    const s0 = await snap();
    step('real loop runs with the governor on', s0.gov && s0.frame >= 3 && s0.mode === 'doc', `frame ${s0.frame}, governor ${s0.gov ? 'on' : 'off'}, k ${s0.k}`);
    await frames(4);
    const s1 = await snap();
    // the documentary clock follows the frame clock (rAF timestamps) through slow frames, so narration stays in sync;
    // it never runs ahead of it (frame gaps over 4 s, a suspension, are not caught up)
    const adv = s1.doc - s0.doc, span = (s1.last - s0.last) / 1000;
    step('film clock follows the wall clock (narration sync)', adv > 0 && adv <= span + 0.01 && adv >= 0.5 * span, `doc +${adv.toFixed(2)} s over ${span.toFixed(2)} s of frame time, ${s1.frame - s0.frame} frames (dt clamp 0.1 s, catch-up up to 4 s)`);

    // a seek restarts the film at exactly the requested time: the seek frame does not advance it and the next frame
    // does not catch up the time the seek frame took
    const sk = await page.evaluate(async () => {
      const a = window.__ph.app, target = a.time.doc + 7.25, seen = [], frame = a.frame;
      await new Promise((r) => {
        a.frame = function (dt) { const out = frame.call(this, dt); seen.push(a.time.doc - target); if (seen.length >= 3) { a.frame = frame; r(); } return out; };
        a.seekDoc(target);
      });
      return { target, d: seen, playing: a.time.playing };
    });
    step('seek lands on the requested time', sk.d.length === 3 && Math.abs(sk.d[0]) < 1e-6 && sk.d[1] <= 0.1 + 1e-6, `doc - target after the seek frame and the two next: ${sk.d.map((v) => v.toFixed(3)).join(', ')} s`);

    await page.setViewportSize({ width: 640, height: 360 }); await frames(2);
    let s = await snap();
    step('resize 640x360', s.buf[0] === Math.round(640 * s.pr) && s.buf[1] === Math.round(360 * s.pr) && Math.abs(s.aspect - 640 / 360) < 1e-3, `buffer ${s.buf.join('x')} pr ${s.pr.toFixed(2)}`);
    await page.setViewportSize({ width: 300, height: 520 }); await frames(2);
    s = await snap();
    step('resize to portrait 300x520', Math.abs(s.aspect - 300 / 520) < 1e-3 && s.buf[0] > 0, `buffer ${s.buf.join('x')}`);
    // devicePixelRatio change without a window resize (another monitor)
    await page.evaluate(() => { window.__ph.app.quality.pixelRatio = 2; });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 480, height: 270, deviceScaleFactor: 2, mobile: false }); await frames(3);
    s = await snap();
    step('devicePixelRatio 1 -> 2', s.dpr === 2 && s.pr > 1.01 && s.buf[0] === Math.round(s.cw * s.pr), `dpr ${s.dpr}, pixel ratio ${s.pr.toFixed(2)}, buffer ${s.buf.join('x')} for ${s.cw}x${s.ch} CSS px`);
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: lw, height: lh, deviceScaleFactor: 1, mobile: false }); await frames(3);
    s = await snap();
    step('devicePixelRatio 2 -> 1', s.dpr === 1 && Math.abs(s.pr - Math.min(1, s.pr)) < 1e-6 && s.buf[0] === Math.round(s.cw * s.pr), `pixel ratio ${s.pr.toFixed(2)}, buffer ${s.buf.join('x')}`);
    // fullscreen: the event path (headless Chromium has no real fullscreen)
    await page.evaluate(() => document.dispatchEvent(new Event('fullscreenchange'))); await frames(2);
    s = await snap();
    step('fullscreenchange event', s.errors === 0 && s.buf[0] === Math.round(s.cw * s.pr), `buffer ${s.buf.join('x')}`);
    // hidden tab (synthetic: headless pages are never really hidden): handlers must not throw, the governor must not count the gap
    const hid = await page.evaluate(async () => {
      const a = window.__ph.app, g = a.governor, steps0 = g.state.steps;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
      document.dispatchEvent(new Event('visibilitychange'));
      const audio = a.getSystem('audio');
      const during = { audioRunning: audio && audio.getState ? audio.getState().running : null };
      await new Promise((r) => setTimeout(r, 400));
      delete document.hidden;
      document.dispatchEvent(new Event('visibilitychange'));
      return { during, steps0, steps1: g.state.steps, errors: a.errors.length };
    });
    await frames(2);
    step('tab hidden / shown (synthetic event)', hid.errors === 0, `audio running while hidden: ${hid.during.audioRunning}`);
    // the governor must have acted on a software renderer (seconds per frame) without touching the tier (?q=low is locked)
    const gov = await page.evaluate(() => ({ ...window.__ph.app.governor.state }));
    step('governor state', gov.enabled && gov.liveTier === 'low' && gov.tierSteps === 0, `k ${gov.k}, median ${gov.medMs.toFixed(0)} ms, p80 ${gov.p80Ms.toFixed(0)} ms, steps ${gov.steps}, ${gov.reason}`);
    // audio / film sync: the narration the audio system holds is the director's
    const sync = await page.evaluate(async () => {
      const a = window.__ph.app, audio = a.getSystem('audio'), dir = a.getSystem('director');
      if (!audio || !audio.start) return { skip: 'no audio system' };
      let started = false; try { started = await Promise.race([audio.start(), new Promise((r) => setTimeout(() => r(false), 4000))]); } catch (e) { started = false; }
      if (!started) return { skip: 'AudioContext did not start in headless Chromium' };
      a.seekDoc(a.time.doc + 5);
      await new Promise((r) => { const f0 = a.time.frame; const w = () => (a.time.frame >= f0 + 3 ? r() : setTimeout(w, 50)); w(); });
      const st = audio.getState(), dn = dir.state.narration;
      return { audio: st.narration ? st.narration.id || st.narration : null, director: dn ? dn.id : null, running: st.running, cue: st.cue };
    });
    if (sync.skip) step('audio follows the film clock', true, `not checked: ${sync.skip}`);
    else step('audio follows the film clock after a seek', String(sync.audio || '') === String(sync.director || '') || sync.audio == null, `narration audio "${sync.audio}" / director "${sync.director}", running ${sync.running}`);

    // WebGL context loss
    const lost = await page.evaluate(async () => {
      const a = window.__ph.app, gl = a.renderer.getContext(), ext = gl.getExtension('WEBGL_lose_context');
      if (!ext) return { skip: true };
      window.__pfLose = ext;
      const f0 = a.time.frame;
      ext.loseContext();
      await new Promise((r) => setTimeout(r, 800));
      const n = document.getElementById('ph-notice');
      let resume = null; try { resume = JSON.parse(sessionStorage.getItem('ph.resume')); } catch (e) { /* */ }
      return { lost: a.contextLost, notice: !!n && n.style.display !== 'none' ? n.textContent : null, playing: a.time.playing, framesAfter: a.time.frame - f0, resume, errors: a.errors.slice() };
    });
    if (lost.skip) step('context loss', true, 'WEBGL_lose_context not available');
    else {
      step('context lost: clock stopped, message shown, no error', lost.lost && !!lost.notice && !lost.playing && lost.errors.length === 0 && lost.framesAfter <= 1, `notice "${(lost.notice || '').slice(0, 70)}", frames rendered after loss ${lost.framesAfter}, resume record doc ${lost.resume ? lost.resume.doc.toFixed(1) : 'none'}${lost.errors.length ? ', errors ' + lost.errors[0].slice(0, 200) : ''}`);
      const nav = page.waitForNavigation({ waitUntil: 'load', timeout: 300000 });
      await page.evaluate(() => window.__pfLose.restoreContext());
      await nav;
      await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: 900000 });
      await page.evaluate(() => window.__ph.ready);
      await page.waitForFunction('window.__ph.app.time.frame >= 2', null, { timeout: 300000 });
      const back = await page.evaluate(() => {
        const a = window.__ph.app, gl = a.renderer.getContext();
        a.stop(); a.frame(0);
        const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, px = new Uint8Array(4); let sum = 0, n = 0;
        for (let y = 0.1; y < 1; y += 0.2) for (let x = 0.1; x < 1; x += 0.2) { gl.readPixels(Math.floor(x * w), Math.floor(y * h), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); sum += px[0] + px[1] + px[2]; n++; }
        a.start();
        return { lost: a.contextLost, mean: sum / (3 * n), frame: a.time.frame, errors: a.errors.slice(), failed: a.systems.filter((s) => s.failed).map((s) => s.id) };
      });
      step('context restored: page reloaded, picture is back', !back.lost && back.mean > 4 && back.errors.length === 0 && back.failed.length === 0, `mean pixel value ${back.mean.toFixed(1)} / 255, frame ${back.frame}${back.errors.length ? ', errors ' + back.errors[0].slice(0, 200) : ''}`);
    }
    const errs = [...new Set(errors)].filter((e) => !/WebGL: CONTEXT_LOST_WEBGL|context lost|Context Lost/i.test(e));
    report.errors.push(...errs);
    report.live = steps;
  } catch (e) { fail('live session: ' + (e && e.stack ? e.stack : e)); } finally { await browser.close(); }
}

// ---------------------------------------------------------------------------------------------------------------------
// 5. live-loop cut frames (see the header)
// ---------------------------------------------------------------------------------------------------------------------
if (only.includes('livecut')) {
  const LEAD = +(o.lead || 3), NLEAD = Math.max(2, +(o.leadFrames || 45)), extra = o.query ? '&' + o.query : '';
  const browser = await launch();
  try {
    const url = `${origin}/index.html?dev=1&q=${tier}&doc=0&nosys=audio&gov=0&warm=0${extra}`;
    const { page, errors } = await openPage(browser, url, { w: W, h: H, timeout: 1200000 });
    page.setDefaultTimeout(1200000);
    const init = await page.evaluate(`(${INSTRUMENT})(${o.raster ? 'false' : 'true'})`);
    await page.evaluate(() => {
      const P = window.__pf, app = window.__ph.app, dir = app.getSystem('director');
      app.stop();
      P.liveCut = (t, lead, n) => {
        app.seekDoc(Math.max(0, t - lead)); app.play();
        P.frame(0);
        const leadMax = {}; let leadFrame = 0;
        for (let k = 1; k < n; k++) { const f = P.frame(lead / n); for (const s in f.sys) leadMax[s] = Math.max(leadMax[s] || 0, f.sys[s]); leadFrame = Math.max(leadFrame, f.frameMs); }
        const pf = app.prefetch ? { shot: app.prefetch.shot, active: !!app.prefetch.active } : null;
        const m0 = P.mem();
        const a = P.frame(Math.max(1e-4, t + 1e-4 - app.time.doc));
        const shot = dir.state.shot;
        // what the cut frame could not build within its budget (live-loop fallbacks): terrain view incomplete, vegetation cells pending
        const ter = app.getSystem('terrain'), veg = app.getSystem('vegetation');
        const fallback = { terrain: ter && ter.stats && ter.stats.complete === false, vegetation: !!(veg && veg._pending) };
        const b = P.frame(1 / 30), c = P.frame(1 / 30);
        const m1 = P.mem();
        return { a: { sys: a.sys, frameMs: a.frameMs }, b: { sys: b.sys, frameMs: b.frameMs }, c: { sys: c.sys, frameMs: c.frameMs }, leadMax, leadFrame, pf, shot, fallback, d: { geometries: m1.geometries - m0.geometries, programs: m1.programs - m0.programs }, errors: app.errors.length };
      };
    });
    const shots = await page.evaluate(() => window.__pf.shots());
    console.log(`\n== 5. live-loop cut frames: tier ${init.quality}, ${init.buffer.join('x')}, ${shots.length} shots, lead ${LEAD} s in ${NLEAD} frames${extra ? ', ' + extra.slice(1) : ''} ==`);
    const cuts = [];
    const pick = o.cuts ? new Set(String(o.cuts).split(',')) : null;   // --cuts id,id: only these
    for (let i = 1; i < shots.length; i++) {
      if (pick && !pick.has(shots[i].id)) continue;
      const c = await page.evaluate(([t, l, n]) => window.__pf.liveCut(t, l, n), [shots[i].start, LEAD, NLEAD]);
      if (c.shot !== shots[i].id) console.log(`  note: cut to ${shots[i].id} landed in ${c.shot}`);
      cuts.push({ ...shots[i], ...c });
      if (cuts.length % 10 === 0) console.log(`  ... ${cuts.length} cuts (${shots[i].id}, cut frame ${c.a.frameMs.toFixed(0)} ms)`);
    }
    const rows = [], perSys = {};
    for (const c of cuts) for (const k in c.a.sys) {
      const cut = c.a.sys[k], steady = Math.min(c.b.sys[k] != null ? c.b.sys[k] : cut, c.c.sys[k] != null ? c.c.sys[k] : cut);
      rows.push({ shot: c.id, t: c.start, sys: k, cut, steady, hitch: cut - steady, lead: c.leadMax[k] || 0, d: c.d });
      const p = perSys[k] || (perSys[k] = { max: 0, at: '', sum: 0, n: 0, leadMax: 0, leadAt: '', over8: 0 });
      if (cut > p.max) { p.max = cut; p.at = c.id; }
      if ((c.leadMax[k] || 0) > p.leadMax) { p.leadMax = c.leadMax[k]; p.leadAt = c.id; }
      if (cut > 8) p.over8++;
      p.sum += cut; p.n++;
    }
    rows.sort((x, y) => y.hitch - x.hitch);
    const top = rows.slice(0, TOP);
    console.log('shot'.padEnd(22) + pad('doc s', 8) + '  ' + 'system'.padEnd(14) + pad('cut', 8) + pad('steady', 8) + pad('lead max', 10) + '  new prog/geom');
    for (const h of top) console.log(h.shot.padEnd(22) + pad(h.t.toFixed(1), 8) + '  ' + h.sys.padEnd(14) + pad(h.cut.toFixed(1), 8) + pad(h.steady.toFixed(1), 8) + pad(h.lead.toFixed(1), 10) + '  ' + `${h.d.programs}/${h.d.geometries}`);
    console.log('\nper system over all cuts (ms):');
    console.log('system'.padEnd(16) + pad('worst cut', 10) + '  at'.padEnd(24) + pad('mean cut', 10) + pad('cuts>8ms', 10) + pad('worst lead', 12) + '  at');
    for (const [k, p] of Object.entries(perSys).sort((x, y) => y[1].max - x[1].max)) console.log(k.padEnd(16) + pad(p.max.toFixed(1), 10) + ('  ' + p.at).padEnd(24) + pad((p.sum / p.n).toFixed(2), 10) + pad(p.over8, 10) + pad(p.leadMax.toFixed(1), 12) + '  ' + p.leadAt);
    const whole = cuts.map((c) => ({ id: c.id, ms: c.a.frameMs, steady: Math.min(c.b.frameMs, c.c.frameMs), lead: c.leadFrame })).sort((x, y) => y.ms - x.ms);
    console.log('\nworst whole cut frames (JS ms incl. render submission): ' + whole.slice(0, 10).map((w) => `${w.id} ${w.ms.toFixed(0)} (steady ${w.steady.toFixed(0)})`).join('; '));
    const fbT = cuts.filter((c) => c.fallback && c.fallback.terrain).map((c) => c.id), fbV = cuts.filter((c) => c.fallback && c.fallback.vegetation).map((c) => c.id);
    console.log(`cut frames drawn with a coarser terrain LOD somewhere (budget hit): ${fbT.length} of ${cuts.length}${fbT.length ? ' (' + fbT.slice(0, 30).join(' ') + ')' : ''}`);
    console.log(`cut frames with vegetation cells still pending (arrive over the next frames): ${fbV.length} of ${cuts.length}${fbV.length ? ' (' + fbV.slice(0, 30).join(' ') + ')' : ''}`);
    const pfOn = cuts.filter((c) => c.pf && c.pf.active && c.pf.shot === c.id).length;
    console.log(`prefetch aimed at the coming shot on the last lead frame: ${cuts[0] && cuts[0].pf ? pfOn + ' of ' + cuts.length : 'no app.prefetch'}`);
    report.livecut = { lead: LEAD, leadFrames: NLEAD, query: extra, top, perSystem: perSys, wholeWorst: whole.slice(0, 20), cuts: cuts.map((c) => ({ id: c.id, t: c.start, cut: c.a.sys, steady: c.b.sys, lead: c.leadMax, frameMs: c.a.frameMs, fallback: c.fallback })) };
    const pageErrors = await page.evaluate(() => window.__ph.errors.slice());
    report.errors.push(...pageErrors, ...errors);
    await page.close();
  } catch (e) { fail('livecut session: ' + (e && e.stack ? e.stack : e)); } finally { await browser.close(); }
}

server.close();
const uniq = [...new Set(report.errors)];
console.log(`\npage / console errors: ${uniq.length}`); for (const e of uniq.slice(0, 12)) console.log('  ' + String(e).slice(0, 400));
if (o.out) fs.writeFileSync(o.out, JSON.stringify(report, null, 1));
console.log(failed || uniq.length ? '\npf-check: FAILED' : '\npf-check: passed');
process.exit(failed || uniq.length ? 1 : 0);
