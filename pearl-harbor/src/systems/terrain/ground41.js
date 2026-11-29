// ground41 - turns the 1941 ground plan (layout41.js) into the textures the terrain shader reads:
//
//   maskTex    RGB atlas of base patches at MASK_MPP m / texel: R concrete, G asphalt, B unpaved (coral / red dirt)
//   zoneTex    1941 land-use over RECT_ISLAND (80 m / texel, blurred): R town, G cane, B pineapple, min(G, B) military
//              base (1.0 inside the compact footprint of a modelled base, 0.5 inside the research polygons)
//   roadTex    RGBA32F segment grid (nearest): the cross-country roads and the railway as exact line segments
//   detailTex  256 x 256 tileable noise: RG height gradient, B height (grain), A cells (clumps / pebbles)
//
// Everything is rasterised at init from the live data/installations.json, so the ground follows a re-baked layout.
import * as THREE from 'three';
import { RECT_ISLAND } from '../../core/geo.js';
import { buildGround41, buildSegmentGrid, MASK_MPP } from './layout41.js';

const makeCanvas = (w, h) => (typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h }));
const CH = { R: '#ff0000', G: '#00ff00', B: '#0000ff' };

function ih(x, y, s) { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1440662683); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }

/** tileable detail noise: RG = gradient of the height, B = height, A = cells */
export function makeDetailTexture(anisotropy = 4) {
  const N = 256, hgt = new Float32Array(N * N), cel = new Float32Array(N * N);
  const oct = [[32, 1.0], [16, 0.62], [8, 0.40], [4, 0.22], [2, 0.12]];
  let norm = 0; for (const o of oct) norm += o[1];
  for (let k = 0; k < oct.length; k++) {
    const s = oct[k][0], a = oct[k][1] / norm, p = N / s, lat = new Float32Array(p * p);
    for (let i = 0; i < p * p; i++) lat[i] = ih(i % p, (i / p) | 0, 11 + k);
    for (let y = 0; y < N; y++) {
      const fy = y / s, y0 = Math.floor(fy), ty = fy - y0, v = ty * ty * (3 - 2 * ty), r0 = (y0 % p) * p, r1 = ((y0 + 1) % p) * p;
      for (let x = 0; x < N; x++) {
        const fx = x / s, x0 = Math.floor(fx), tx = fx - x0, u = tx * tx * (3 - 2 * tx), c0 = x0 % p, c1 = (x0 + 1) % p;
        hgt[y * N + x] += a * ((lat[r0 + c0] * (1 - u) + lat[r0 + c1] * u) * (1 - v) + (lat[r1 + c0] * (1 - u) + lat[r1 + c1] * u) * v);
      }
    }
  }
  // cells: jittered 16 x 16 points per tile, value 1 at a point falling to 0 at the cell walls
  const C = 16, cs = N / C, px = new Float32Array(C * C), py = new Float32Array(C * C);
  for (let j = 0; j < C; j++) for (let i = 0; i < C; i++) { px[j * C + i] = (i + 0.15 + 0.7 * ih(i, j, 91)) * cs; py[j * C + i] = (j + 0.15 + 0.7 * ih(i, j, 92)) * cs; }
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ci = Math.floor(x / cs), cj = Math.floor(y / cs);
    let d1 = 1e9, d2 = 1e9;
    for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const ii = (ci + a + C) % C, jj = (cj + b + C) % C;
      let dx = Math.abs(px[jj * C + ii] - x), dy = Math.abs(py[jj * C + ii] - y);
      if (dx > N / 2) dx = N - dx; if (dy > N / 2) dy = N - dy;
      const d = dx * dx + dy * dy;
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
    }
    cel[y * N + x] = Math.min(1, (Math.sqrt(d2) - Math.sqrt(d1)) / (cs * 0.75));
  }
  let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { lo = Math.min(lo, hgt[i]); hi = Math.max(hi, hgt[i]); }
  const data = new Uint8Array(N * N * 4), G = 5.5;
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, h = (hgt[i] - lo) / (hi - lo);
    const gx = (hgt[y * N + (x + 1) % N] - hgt[y * N + (x + N - 1) % N]) / (hi - lo), gy = (hgt[((y + 1) % N) * N + x] - hgt[((y + N - 1) % N) * N + x]) / (hi - lo);
    data[i * 4] = Math.max(0, Math.min(255, 127.5 + gx * G * 127.5)); data[i * 4 + 1] = Math.max(0, Math.min(255, 127.5 + gy * G * 127.5));
    data[i * 4 + 2] = h * 255; data[i * 4 + 3] = cel[i] * 255;
  }
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = anisotropy; t.colorSpace = THREE.NoColorSpace; t.flipY = false; t.needsUpdate = true;
  return t;
}

/** the mask atlas: every patch is drawn with all shapes and streets (the canvas clips them) */
function drawMask(L) {
  const A = L.atlas, c = makeCanvas(A.w, A.h), ctx = c.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, A.w, A.h);
  ctx.globalCompositeOperation = 'lighter';
  const k = 1 / A.mpp;
  for (const p of L.patches) {
    ctx.save();
    ctx.beginPath(); ctx.rect(p.px, p.py, p.pw, p.ph); ctx.clip();
    ctx.setTransform(k, 0, 0, k, p.px - p.x0 * k, p.py - p.z0 * k);
    for (const ch of ['B', 'G', 'R']) {
      ctx.fillStyle = ctx.strokeStyle = CH[ch];
      ctx.beginPath();
      for (const s of L.shapes) {
        if (s.ch !== ch) continue;
        if (s.circle) { if (s.circle.x + s.circle.r < p.x0 || s.circle.x - s.circle.r > p.x1 || s.circle.z + s.circle.r < p.z0 || s.circle.z - s.circle.r > p.z1) continue; ctx.moveTo(s.circle.x + s.circle.r, s.circle.z); ctx.arc(s.circle.x, s.circle.z, s.circle.r, 0, Math.PI * 2); }
        else { const q = s.poly; if (q[0][0] < p.x0 - 2500 || q[0][0] > p.x1 + 2500 || q[0][1] < p.z0 - 2500 || q[0][1] > p.z1 + 2500) continue; ctx.moveTo(q[0][0], q[0][1]); for (let i = 1; i < q.length; i++) ctx.lineTo(q[i][0], q[i][1]); ctx.closePath(); }
      }
      ctx.fill('nonzero');
      for (const w of [5, 6.5]) {
        ctx.lineWidth = w; ctx.lineCap = 'round'; ctx.beginPath();
        let any = false;
        for (const s of L.streets) { if (s.ch !== ch || s.w !== w) continue; ctx.moveTo(s.a[0], s.a[1]); ctx.lineTo(s.b[0], s.b[1]); any = true; }
        if (any) ctx.stroke();
      }
    }
    ctx.restore();
  }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

/** 1941 land-use zones over RECT_ISLAND (see the header) */
function drawZones(app, geoData, L) {
  const W = 1024, H = 820, c = makeCanvas(W, H), ctx = c.getContext('2d');
  const R = RECT_ISLAND, X = (x) => (x - R.x0) / (R.x1 - R.x0) * W, Z = (z) => (z - R.z0) / (R.z1 - R.z0) * H;
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
  ctx.globalCompositeOperation = 'lighter';
  const canBlur = 'filter' in ctx;
  if (canBlur) ctx.filter = 'blur(2.5px)';
  const fillLL = (poly) => { ctx.beginPath(); poly.forEach(([lat, lon], i) => { const w = app.geo.toWorld(lat, lon); if (i) ctx.lineTo(X(w.x), Z(w.z)); else ctx.moveTo(X(w.x), Z(w.z)); }); ctx.closePath(); ctx.fill(); };
  const colour = { urban_1941: '#ff0000', military: '#008080', sugar_cane: '#00ff00', pineapple: '#0000ff' };
  for (const a of (geoData && geoData.areas) || []) {
    const col = colour[a.kind];
    if (!col || !a.polygon || a.polygon.length < 3) continue;
    ctx.fillStyle = col; fillLL(a.polygon);
  }
  for (const l of (geoData && geoData.landmarks) || []) {
    const town = l.kind === 'town' || l.kind === 'mill', r = l.kind === 'town' ? 900 : (l.kind === 'barracks' || l.kind === 'fort' || l.kind === 'mill') ? 450 : 0;
    if (!r || l.lat == null) continue;
    const w = app.geo.toWorld(l.lat, l.lon);
    ctx.fillStyle = town ? '#ff0000' : '#008080'; ctx.beginPath(); ctx.arc(X(w.x), Z(w.z), r / 80, 0, Math.PI * 2); ctx.fill();
  }
  // things the research lists as not existing in 1941 (airport, freeways, stadium...): never a town
  ctx.globalCompositeOperation = 'multiply'; if (canBlur) ctx.filter = 'blur(1.5px)';
  ctx.fillStyle = '#00ffff';
  for (const n of (geoData && geoData.notIn1941) || []) if (n.polygon && n.polygon.length >= 3) fillLL(n.polygon);
  // the modelled bases: full "base ground" inside their compact footprints
  ctx.globalCompositeOperation = 'lighter'; if (canBlur) ctx.filter = 'blur(1.2px)';
  ctx.fillStyle = '#00ffff';
  for (const h of L.hulls) { ctx.beginPath(); h.poly.forEach(([x, z], i) => { if (i) ctx.lineTo(X(x), Z(z)); else ctx.moveTo(X(x), Z(z)); }); ctx.closePath(); ctx.fill(); }
  const t = new THREE.CanvasTexture(c);
  t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

export async function createGround41(app) {
  const t0 = performance.now();
  const [ins, geoData] = await Promise.all([
    app.loadJSON('data/installations.json').catch(() => null),
    app.loadJSON('research/geography.json').catch((e) => { console.warn('[terrain] research/geography.json not available - no 1941 zones / roads', e.message); return null; }),
  ]);
  const tj = performance.now();
  const L = buildGround41({ ins: ins || { objects: [], sites: [], runways: [] }, geoData, height: app.height, toWorld: app.geo.toWorld });
  const t1 = performance.now();
  const maskTex = drawMask(L), zoneTex = drawZones(app, geoData, L);
  const t2 = performance.now();
  const grid = buildSegmentGrid(L.segments);
  const roadTex = new THREE.DataTexture(grid.data, grid.w, grid.h, THREE.RGBAFormat, THREE.FloatType);
  roadTex.minFilter = roadTex.magFilter = THREE.NearestFilter; roadTex.generateMipmaps = false; roadTex.flipY = false; roadTex.colorSpace = THREE.NoColorSpace; roadTex.needsUpdate = true;
  const detailTex = makeDetailTexture(Math.min(8, app.quality.anisotropy || 4));
  // uniforms: patch rectangles and their atlas transforms, joint headings
  const patchRect = new Float32Array(32).fill(1e9), patchUV = new Float32Array(32);
  L.patches.slice(0, 8).forEach((p, i) => {
    patchRect.set([p.x0, p.z0, p.x0 + p.pw * MASK_MPP, p.z0 + p.ph * MASK_MPP], i * 4);
    patchUV.set([1 / (MASK_MPP * L.atlas.w), 1 / (MASK_MPP * L.atlas.h), p.px / L.atlas.w, p.py / L.atlas.h], i * 4);
  });
  const joint = new Float32Array(40);
  L.joints.slice(0, 10).forEach((j, i) => joint.set([j.x, j.z, j.r, j.deg * Math.PI / 180], i * 4));
  const t3 = performance.now();
  return {
    layout: L, maskTex, zoneTex, roadTex, detailTex,
    uniforms: {
      uMaskTex: { value: maskTex }, uRoadTex: { value: roadTex }, uDetailTex: { value: detailTex },
      uPatchRect: { value: patchRect }, uPatchUV: { value: patchUV }, uJoint: { value: joint },
      uRoadGrid: { value: new THREE.Vector4(1 / grid.cell, grid.gw, grid.gh, grid.K) },
      uMaskSize: { value: new THREE.Vector2(L.atlas.w, L.atlas.h) },
    },
    stats: { jsonMs: +(tj - t0).toFixed(1), layoutMs: +(t1 - tj).toFixed(1), rasterMs: +(t2 - t1).toFixed(1), texMs: +(t3 - t2).toFixed(1), atlas: [L.atlas.w, L.atlas.h], patches: L.patches.length,
      shapes: L.shapes.length, streets: L.streets.length, roads: L.roads.length, roadSegments: L.segments.length / 5,
      gpuMB: +((L.atlas.w * L.atlas.h * 4 * 1.34 + grid.data.byteLength + 256 * 256 * 4 * 1.34) / 1048576).toFixed(1) },
  };
}
