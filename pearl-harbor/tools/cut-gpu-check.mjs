#!/usr/bin/env node
// The two GPU bakes of the cut round against their CPU originals, byte for byte, in headless Chromium:
//   terrain normal maps (bakeNormalsGPU vs bakeNormals, island + harbor) and the vegetation impostor atlas
//   (GPU resolve vs the CPU read-back path, ?vegatlas=cpu).
//   node tools/cut-gpu-check.mjs [--q medium]
import { args, serve, launch, openPage } from './pf-lib.mjs';
const o = args();
const server = await serve();
const browser = await launch();
let bad = 0;
try {
  const { page, errors } = await openPage(browser, `http://127.0.0.1:${server.address().port}/index.html?manual=1&dev=1&q=${o.q || 'medium'}&sys=terrain,vegetation`, { w: 640, h: 360, timeout: 1200000 });
  page.setDefaultTimeout(1200000);
  const r = await page.evaluate(async () => {
    const ph = window.__ph, app = ph.app, R = app.renderer, out = {};
    const cmp = (a, b) => { let n = 0, mx = 0; for (let i = 0; i < a.length; i++) { const d = Math.abs(a[i] - b[i]); if (d) { n++; if (d > mx) mx = d; } } return { differing: n, of: a.length, max: mx }; };
    const T = await import('./src/systems/terrain/index.js');
    for (const name of ['harbor', 'island']) {
      const ras = app.height.raster(name);
      let t0 = performance.now(); const cpu = T.bakeNormals(ras); const cpuMs = performance.now() - t0;
      t0 = performance.now(); const gpu = T.bakeNormalsGPU(app, ras); const gpuMs = performance.now() - t0;
      const rt = gpu.userData.renderTarget, buf = new Uint8Array(ras.w * ras.h * 4);
      R.readRenderTargetPixels(rt, 0, 0, ras.w, ras.h, buf);
      out['normals_' + name] = { ...cmp(cpu.image.data, buf), cpuMs: Math.round(cpuMs), gpuMs: Math.round(gpuMs) };
      cpu.dispose(); rt.dispose();
    }
    const K = await import('./src/systems/vegetation/kit.js');
    const cpuApp = Object.create(app, { params: { value: { str: (k) => (k === 'vegatlas' ? 'cpu' : app.params.str(k)), bool: (k, d) => app.params.bool(k, d), num: (k) => app.params.num(k), has: (k) => app.params.has(k) } } });
    let t0 = performance.now(); const kc = K.buildKit(cpuApp); const cpuMs = performance.now() - t0;
    t0 = performance.now(); const kg = K.buildKit(app); const gpuMs = performance.now() - t0;
    const rt = kg.atlas.userData.renderTarget;
    if (!rt) out.atlas = { error: 'GPU path not taken' };
    else { const w = rt.width, h = rt.height, buf = new Uint8Array(w * h * 4); R.readRenderTargetPixels(rt, 0, 0, w, h, buf); out.atlas = { ...cmp(kc.atlas.image.data, buf), cpuKitMs: Math.round(cpuMs), gpuKitMs: Math.round(gpuMs) }; }
    out.terrainStats = app.getSystem('terrain').stats.normals;
    return out;
  });
  for (const [k, v] of Object.entries(r)) {
    console.log(k.padEnd(16), JSON.stringify(v));
    if (v && v.differing != null && v.differing / v.of > 1e-4) bad++;
    if (v && v.error) bad++;
  }
  if (errors.length) { console.log('page errors:', errors.slice(0, 5)); bad++; }
} finally { await browser.close(); server.close(); }
console.log(bad ? 'FAIL' : 'ok: GPU bakes match the CPU bakes (differing bytes <= 0.01 %)');
process.exit(bad ? 1 : 0);
