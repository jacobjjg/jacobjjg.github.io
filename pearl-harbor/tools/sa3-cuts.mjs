#!/usr/bin/env node
// Ships / aircraft cut cost and draw calls on chosen film shots (sa3 round).  Headless, RASTERIZER_DISCARD like pf-check.
//
//   node tools/sa3-cuts.mjs [--q high] [--w 1920 --h 1080] [--shots co_harbor,co_row,...] [--play 0|N] [--query "shipsprefetch=0"]
//     --play N   before each listed shot, play the PREVIOUS shot's last N frames (dt 1/30) so anticipatory builds
//                (the ships system's next-shot prefetch) get the time a viewer gives them; 0 = cut cold (pf-check style)
//     --fast N   instead: call only the ships system's update N times in the middle of the previous shot (its prefetch slices,
//                PREFETCH_MS each), no rendering - quick
//     --mid      also report draw stats at the middle of each shot
//
// Prints per shot: ships / aircraft update ms on the cut frame and steady, LOD builds on the cut frame, and the draw calls /
// triangles of ships and aircraft split into main pass and shadow pass (on the third frame of the shot).
import { args, serve, launch, openPage, pad } from './pf-lib.mjs';

const o = args();
const W = +(o.w || 1920), H = +(o.h || 1080), tier = o.q || 'high', PLAY = +(o.play ?? 0), FAST = +(o.fast ?? 0);
const LIST = String(o.shots || 'co_harbor,co_row,co_arizona_band,br_first_bomb,tr_church,br_cockpit,fs_chain,co_black,br_harbor_burning,ln_deck').split(',');
const server = await serve();
const url = `http://127.0.0.1:${server.address().port}/index.html?manual=1&dev=1&q=${tier}&doc=0&nosys=audio${o.query ? '&' + o.query : ''}`;
const browser = await launch();
try {
  const { page, errors } = await openPage(browser, url, { w: W, h: H, timeout: 1200000 });
  page.setDefaultTimeout(1200000);
  await page.evaluate(() => {
    const app = window.__ph.app, r = app.renderer, gl = r.getContext(); gl.enable(gl.RASTERIZER_DISCARD);
    const ships = app.getSystem('ships'), air = app.getSystem('aircraft');
    const roots = { ships: ships && ships.group, aircraft: air && (air.group || air.root || air.object) };
    const own = new WeakMap();
    const ownerOf = (obj) => { let s = own.get(obj); if (s !== undefined) return s; s = null; for (let n = obj; n; n = n.parent) { if (n === roots.ships) { s = 'ships'; break; } if (roots.aircraft && n === roots.aircraft) { s = 'aircraft'; break; } if (n.userData && n.userData.sys === 'aircraft') { s = 'aircraft'; break; } } own.set(obj, s); return s; };
    const P = window.__sa3 = { d: {} };
    const orig = r.renderBufferDirect;
    r.renderBufferDirect = function (camera, scene, geometry, material, object, group) {
      const c0 = r.info.render.calls, t0 = r.info.render.triangles; orig.call(this, camera, scene, geometry, material, object, group);
      const s = ownerOf(object); if (!s) return;
      const k = s + (material.isMeshDepthMaterial || material.isMeshDistanceMaterial || (material.name || '').includes('depth') ? '_shadow' : '_main');
      const d = P.d[k] || (P.d[k] = { calls: 0, tris: 0 }); d.calls += r.info.render.calls - c0; d.tris += r.info.render.triangles - t0;
    };
    const frame = (dt) => { P.d = {}; app.frame(dt); return { ships: app.stats.system.ships || 0, aircraft: app.stats.system.aircraft || 0, frameMs: app.stats.frameMs, builds: ships ? ships.stats.builds : 0, lods: ships ? ships.stats.lods.slice() : null, d: JSON.parse(JSON.stringify(P.d)), calls: app.stats.calls, tris: app.stats.triangles }; };
    const dir = app.getSystem('director');
    P.shots = () => dir.shots.map((s) => ({ id: s.id, start: s.start, dur: s.dur }));
    P.play = (t0, n) => { app.seekDoc(t0); app.play(); frame(0); for (let i = 0; i < n; i++) frame(1 / 30); };
    // the ships system's per-frame ahead-of-time building only (no render, time held): n frames' worth of prefetch slices
    P.fast = (t0, n) => { app.seekDoc(t0); app.play(); frame(0); frame(1 / 30); let k = 0; for (let i = 0; i < n; i++) { ships.update(app); k += ships.stats.ahead ? 1 : 0; } return k; };
    P.cut = (t) => { app.seekDoc(t); app.play(); const a = frame(0), b = frame(1 / 30), c = frame(1 / 30); return { a, b, c, shot: dir.state.shot }; };
    P.mid = (t) => { app.seekDoc(t); app.play(); frame(0); return frame(1 / 30); };
  });
  const shots = await page.evaluate(() => window.__sa3.shots());
  const byId = new Map(shots.map((s, i) => [s.id, { ...s, i }]));
  console.log(`sa3-cuts: tier ${tier} ${W}x${H}, play ${PLAY} frames before each cut, query "${o.query || ''}"`);
  console.log('shot'.padEnd(20) + pad('doc', 7) + pad('shipsCut', 10) + pad('steady', 8) + pad('builds', 7) + pad('airCut', 8) + '   ships main/shadow calls  tris(k)      aircraft main/shadow calls  tris(k)   lods h/m/f');
  const rows = [];
  for (const id of LIST) {
    const s = byId.get(id); if (!s) { console.log(id + ': no such shot'); continue; }
    if (FAST > 0 && s.i > 0) { const p = shots[s.i - 1]; await page.evaluate(([t, n]) => window.__sa3.fast(t, n), [p.start + p.dur * 0.5, FAST]); }
    else if (PLAY > 0 && s.i > 0) { const p = shots[s.i - 1]; await page.evaluate(([t, n]) => window.__sa3.play(t, n), [Math.max(p.start, p.start + p.dur - PLAY / 30 - 0.05), PLAY]); }
    else { const far = shots[s.i > 60 ? 0 : shots.length - 1]; await page.evaluate((t) => window.__sa3.play(t, 0), far.start + 0.5); }
    const c = await page.evaluate((t) => window.__sa3.cut(t), s.start);
    let f = c.c;
    if (o.mid) f = await page.evaluate((t) => window.__sa3.mid(t), s.start + s.dur / 2);
    const g = (k) => f.d[k] || { calls: 0, tris: 0 };
    const sm = g('ships_main'), ss = g('ships_shadow'), am = g('aircraft_main'), as = g('aircraft_shadow');
    rows.push({ id, doc: s.start, shipsCut: c.a.ships, steady: Math.min(c.b.ships, c.c.ships), builds: c.a.builds, airCut: c.a.aircraft, ships: [sm, ss], aircraft: [am, as], lods: f.lods, calls: f.calls, tris: f.tris });
    console.log(id.padEnd(20) + pad(s.start.toFixed(1), 7) + pad(c.a.ships.toFixed(1), 10) + pad(Math.min(c.b.ships, c.c.ships).toFixed(1), 8) + pad(c.a.builds, 7) + pad(c.a.aircraft.toFixed(1), 8) +
      `   ${pad(sm.calls, 4)} /${pad(ss.calls, 4)}  ${pad(Math.round(sm.tris / 1000), 5)} /${pad(Math.round(ss.tris / 1000), 5)}      ${pad(am.calls, 4)} /${pad(as.calls, 4)}  ${pad(Math.round(am.tris / 1000), 5)} /${pad(Math.round(as.tris / 1000), 5)}   ${(f.lods || []).join('/')}   frame ${f.calls} calls ${(f.tris / 1e6).toFixed(2)} M`);
  }
  if (o.out) (await import('node:fs')).writeFileSync(o.out, JSON.stringify(rows, null, 1));
  console.log('errors: ' + errors.length + (errors.length ? '\n' + errors.slice(0, 8).join('\n') : ''));
} finally { await browser.close(); server.close(); }
