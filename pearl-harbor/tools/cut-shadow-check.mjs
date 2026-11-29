// The terrain's mountain-shadow bake (src/systems/terrain/index.js _stepShadow: block-skipping horizon march, row slices)
// against the original full march, byte for byte, at several sun times; plus timings and the time-slicing invariance.
//   node --import ./tools/node-three.mjs tools/cut-shadow-check.mjs
import { createNodeApp } from './node-env.mjs';
import terrain, { TUNE } from '../src/systems/terrain/index.js';
import { RECT_ISLAND, sunPosition, azElToVec, LAT0, LON0 } from '../src/core/geo.js';
import { T } from '../src/core/timeutil.js';
import * as THREE from 'three';

const app = await createNodeApp();
const W = 640, Hh = 512, SB = 8, isl = app.height.raster('island');
const H = new Float32Array(W * Hh);
{ const sx = isl.w / W, sz = isl.h / Hh;
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { let mx = -1e9; const i0 = Math.floor(i * sx), j0 = Math.floor(j * sz);
    for (let b = 0; b < sz; b += 2) for (let a = 0; a < sx; a += 2) { const v = isl.heights[Math.min(isl.h - 1, j0 + b) * isl.w + Math.min(isl.w - 1, i0 + a)]; if (v > mx) mx = v; }
    H[j * W + i] = Math.max(0, mx); } }
const HB = new Float32Array((W / SB) * (Hh / SB));
for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) { const o = ((j / SB) | 0) * (W / SB) + ((i / SB) | 0); if (H[j * W + i] > HB[o]) HB[o] = H[j * W + i]; }

/** the original bake (terrain/index.js before the cut round), verbatim apart from its inputs */
function original(sunDir, el) {
  const out = new Uint8Array(W * Hh);
  if (!(el > 0.4)) { out.fill(255); return out; }
  const cell = (RECT_ISLAND.x1 - RECT_ISLAND.x0) / W;
  const hl = Math.hypot(sunDir.x, sunDir.z) || 1e-6;
  const dx = sunDir.x / hl, dz = sunDir.z / hl, tanSun = sunDir.y / hl;
  const maxSteps = Math.min(150, Math.ceil(1300 / Math.max(tanSun, 0.01) / cell));
  for (let j = 0; j < Hh; j++) for (let i = 0; i < W; i++) {
    const h0 = H[j * W + i]; let Tm = -1e9;
    const lim = Math.min(maxSteps, Math.ceil((1250 - h0) / Math.max(tanSun, 0.01) / cell) + 1);
    for (let k = 1; k <= lim; k++) {
      const fx = i + dx * k, fz = j + dz * k;
      if (fx < 0 || fz < 0 || fx > W - 1 || fz > Hh - 1) break;
      const hx = H[(fz | 0) * W + (fx | 0)], tk = (hx - h0) / (k * cell);
      if (tk > Tm) { Tm = tk; if (Tm > tanSun + 0.04) break; }
    }
    const v = (tanSun - (Tm - 0.012)) / 0.045;
    out[j * W + i] = v <= 0 ? 0 : v >= 1 ? 255 : (v * v * (3 - 2 * v) * 255) | 0;
  }
  return out;
}
const sys = Object.assign(Object.create(terrain), { _shadowH: H, _shadowHB: HB, _shJobs: new Map(), _shCache: new Map(), _shWant: [0, 0, 0], stats: { shadowMs: 0, shadowBakes: 0 } });
let bad = 0;
console.log('time      sun el   original ms   new ms   new sliced(2 ms) frames   differing bytes');
for (const hhmm of ['06:30', '06:50', '07:10', '07:30', '07:55', '08:40', '09:30', '11:00', '16:30', '17:50']) {
  const b = Math.floor(T(hhmm) / TUNE.shadowBucket), s = sunPosition(b * TUNE.shadowBucket, LAT0, LON0), dir = azElToVec(s.azimuth, s.elevation, new THREE.Vector3());
  let ref, got, mo = 1e9, mn = 1e9;
  for (let r = 0; r < 3; r++) {   // best of three (shared machine)
    let a = performance.now(); ref = original(dir, s.elevation); mo = Math.min(mo, performance.now() - a);
    sys._shCache.clear(); a = performance.now(); got = sys._stepShadow(b); mn = Math.min(mn, performance.now() - a);
  }
  const t0 = 0, t1 = mo, t2 = mo + mn;
  sys._shCache.clear(); let frames = 0, sl = null; while (!sl) { sl = sys._stepShadow(b, performance.now() + 2); frames++; }
  let diff = 0, diff2 = 0; for (let i = 0; i < ref.length; i++) { if (ref[i] !== got[i]) diff++; if (ref[i] !== sl[i]) diff2++; }
  if (diff || diff2) bad++;
  console.log(`${hhmm}    ${s.elevation.toFixed(1).padStart(5)}   ${(t1 - t0).toFixed(1).padStart(10)}   ${(t2 - t1).toFixed(1).padStart(6)}   ${String(frames).padStart(18)}   ${diff} / ${diff2}`);
}
console.log(bad ? `FAIL: ${bad} sun times differ` : 'ok: the block-skipping bake equals the original byte for byte (whole and sliced)');
process.exit(bad ? 1 : 0);
