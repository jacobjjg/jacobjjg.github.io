// Terrain / bathymetry sampling from the baked rasters in assets/geo/.
//
//   app.height.at(x, z)        elevation in metres (negative = sea floor), bilinear
//   app.height.isWater(x, z)   true where the surface is sea / harbor water
//   app.height.depth(x, z)     water depth in metres (0 on land)
//   app.height.normal(x, z, out)
//   app.height.raster('island' | 'harbor')  -> { w, h, rect, heights: Float32Array, water: Uint8Array }
//   app.height.texture('island' | 'harbor') -> THREE.DataTexture, RG half-float: R = metres, G = water (0..1)
//   app.height.corrections     the parsed assets/geo/harbor1941.json once applied (null otherwise)
//
// The rasters are the PRESENT-DAY shoreline.  assets/geo/harbor1941.json lists what differed in 1941
// ({ water: [{ id, polygon [[x,z]..], depth, bank?, basis, note }], land: [{ id, polygon, elevation, bank?, basis, note }] },
// world metres); applyCorrections() burns it into the rasters right after they load - in the browser (load) and in
// node (tools/node-env.mjs) alike - so at / isWater / depth / raster() / texture() all describe the 1941 harbor.
//
// Height PNG encoding: v = R*256 + G ; metres = v*0.05 - 600 ; B = 255 on water.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR } from './geo.js';
import { fbm2 } from './noise.js';

const DEEP = -600;

async function decodePNG(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const blob = await res.blob();
  const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const w = bmp.width, h = bmp.height;
  const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(w, h) : Object.assign(document.createElement('canvas'), { width: w, height: h });
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const px = ctx.getImageData(0, 0, w, h).data;
  bmp.close?.();
  return { w, h, px };
}

function decodeHeight({ w, h, px }, rect) {
  const heights = new Float32Array(w * h);
  const water = new Uint8Array(w * h);
  for (let i = 0, j = 0; i < w * h; i++, j += 4) {
    heights[i] = (px[j] * 256 + px[j + 1]) * 0.05 - 600;
    water[i] = px[j + 2] > 127 ? 1 : 0;
  }
  return { w, h, rect, heights, water, synthetic: false };
}

/** Stand-in island used only when the real rasters are missing (keeps dev sandboxes alive). */
function synthetic(rect, w, h) {
  const heights = new Float32Array(w * h), water = new Uint8Array(w * h);
  for (let j = 0; j < h; j++) {
    for (let i = 0; i < w; i++) {
      const x = rect.x0 + (i + 0.5) * (rect.x1 - rect.x0) / w, z = rect.z0 + (j + 0.5) * (rect.z1 - rect.z0) / h;
      const cx = (x + 2000) / 30000, cz = (z + 13000) / 24000;
      const r = Math.hypot(cx, cz);
      let e = (1 - r) * 500 + (fbm2(x / 6000, z / 6000, 5) - 0.5) * 700;
      // carve a harbor-like basin around the origin
      const hb = Math.hypot(x / 3500, (z - 500) / 3000);
      if (hb < 1) e = Math.min(e, -12 * (1 - hb) - 0.5);
      const fi = Math.hypot(x / 900, z / 600); if (fi < 1) e = 4; // "Ford Island"
      heights[j * w + i] = Math.max(DEEP, e < 0.5 && e > -0.5 ? (e < 0 ? -0.5 : 0.5) : e);
      water[j * w + i] = heights[j * w + i] < 0 ? 1 : 0;
    }
  }
  return { w, h, rect, heights, water, synthetic: true };
}

function sample(r, x, z) {
  const fx = (x - r.rect.x0) / (r.rect.x1 - r.rect.x0) * r.w - 0.5;
  const fz = (z - r.rect.z0) / (r.rect.z1 - r.rect.z0) * r.h - 0.5;
  const i0 = Math.max(0, Math.min(r.w - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(r.h - 1, Math.floor(fz)));
  const i1 = Math.min(r.w - 1, i0 + 1), j1 = Math.min(r.h - 1, j0 + 1);
  const u = Math.max(0, Math.min(1, fx - i0)), v = Math.max(0, Math.min(1, fz - j0));
  const H = r.heights, w = r.w;
  const a = H[j0 * w + i0], b = H[j0 * w + i1], c = H[j1 * w + i0], d = H[j1 * w + i1];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function sampleWater(r, x, z) {
  const i = Math.max(0, Math.min(r.w - 1, Math.floor((x - r.rect.x0) / (r.rect.x1 - r.rect.x0) * r.w)));
  const j = Math.max(0, Math.min(r.h - 1, Math.floor((z - r.rect.z0) / (r.rect.z1 - r.rect.z0) * r.h)));
  return r.water[j * r.w + i] === 1;
}

/**
 * Burn one correction polygon into a raster.  Water: pixel centres inside become water, the bed follows a bank profile
 * (a 1:4 shelf next to the edge, full `depth` from `bank` metres in), land pixels just outside are trimmed to the same
 * 1:4 plane so that the bilinear zero contour - the shoreline the terrain mesh draws - runs along the polygon edge
 * instead of the pixel stair-steps.  Land: pixel centres inside become land at `elevation` (0.5 m at the very edge).
 */
function paintPolygon(r, c, water) {
  const P = c.polygon, n = P.length;
  if (!P || n < 3) return 0;
  const px = (r.rect.x1 - r.rect.x0) / r.w, pz = (r.rect.z1 - r.rect.z0) / r.h;
  const bank = Math.max(1, c.bank ?? (water ? 12 : 3)), band = water ? Math.max(px, pz) * 1.5 : 0;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const p of P) { if (p[0] < x0) x0 = p[0]; if (p[0] > x1) x1 = p[0]; if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
  const i0 = Math.max(0, Math.floor((x0 - band - r.rect.x0) / px)), i1 = Math.min(r.w - 1, Math.ceil((x1 + band - r.rect.x0) / px));
  const j0 = Math.max(0, Math.floor((z0 - band - r.rect.z0) / pz)), j1 = Math.min(r.h - 1, Math.ceil((z1 + band - r.rect.z0) / pz));
  const K = 0.25, shelf = Math.min(8, bank * 0.5), shelfD = Math.max(0.5, K * shelf), depth = Math.max(0.6, c.depth ?? 12), elev = Math.max(0.5, c.elevation ?? 2);
  // edges once: start, vector, 1 / length^2, and the slope used by the even-odd crossing test
  const E = new Float64Array(n * 6);
  for (let a = 0, b = n - 1; a < n; b = a++) { const ex = P[b][0] - P[a][0], ez = P[b][1] - P[a][1], l2 = ex * ex + ez * ez; E.set([P[a][0], P[a][1], ex, ez, l2 > 0 ? 1 / l2 : 0, ez !== 0 ? ex / ez : 0], a * 6); }
  let changed = 0;
  for (let j = j0; j <= j1; j++) {
    const z = r.rect.z0 + (j + 0.5) * pz;
    for (let i = i0; i <= i1; i++) {
      const x = r.rect.x0 + (i + 0.5) * px;
      let ins = false, d2 = Infinity;
      for (let e = 0; e < n * 6; e += 6) {
        const dx = x - E[e], dz = z - E[e + 1], ex = E[e + 2], ez = E[e + 3];
        if ((dz < 0) !== (dz < ez) && dx < E[e + 5] * dz) ins = !ins;
        let t = (dx * ex + dz * ez) * E[e + 4]; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = ex * t - dx, qz = ez * t - dz, q2 = qx * qx + qz * qz;
        if (q2 < d2) d2 = q2;
      }
      const d = Math.sqrt(d2), k = j * r.w + i;
      if (water) {
        if (ins) {
          let u = (d - shelf) / Math.max(0.01, bank - shelf); u = u < 0 ? 0 : u > 1 ? 1 : u;
          const bed = d <= shelf ? Math.max(0.5, K * d) : shelfD + (depth - shelfD) * u * u * (3 - 2 * u);
          if (r.water[k] !== 1 || r.heights[k] > -bed) changed++;
          r.water[k] = 1; if (r.heights[k] > -bed) r.heights[k] = -bed;
        } else if (d < band && r.water[k] !== 1) { const top = Math.max(0.5, K * d); if (r.heights[k] > top) r.heights[k] = top; }
      } else if (ins) {
        const top = Math.max(0.5, elev * Math.min(1, d / bank));
        if (r.water[k] !== 0) changed++;
        r.water[k] = 0; if (r.heights[k] < top) r.heights[k] = top;
      }
    }
  }
  return changed;
}
const inside = (rect, x, z, margin = 0) => x >= rect.x0 + margin && x <= rect.x1 - margin && z >= rect.z0 + margin && z <= rect.z1 - margin;

export class HeightField {
  constructor() {
    this.rasters = {};
    this.textures = {};
    this.synthetic = true;
    this.feather = 400; // metres over which the harbor raster blends into the island raster at its edge
    this.corrections = null; // assets/geo/harbor1941.json once applied
  }

  /** baseUrl ends with '/'.  Tries the 1941-corrected rasters first. */
  async load(baseUrl, { lowMemory = false } = {}) {
    const tryLoad = async (names, rect, fw, fh) => {
      for (const n of names) {
        try { return decodeHeight(await decodePNG(baseUrl + n), rect); } catch (e) { /* try next */ }
      }
      console.warn(`[height] ${names[0]} not found - using synthetic stand-in terrain`);
      return synthetic(rect, fw, fh);
    };
    const [island, harbor, corrections] = await Promise.all([
      tryLoad(['island_height.png', 'island_height41.png'], RECT_ISLAND, lowMemory ? 320 : 640, lowMemory ? 256 : 512),
      tryLoad(['harbor_height.png', 'harbor_height41.png'], RECT_HARBOR, 512, 512),
      fetch(baseUrl + 'harbor1941.json').then((res) => (res.ok ? res.json() : null)).catch(() => null),
    ]);
    this.rasters.island = island;
    this.rasters.harbor = harbor;
    this.synthetic = island.synthetic || harbor.synthetic;
    if (corrections) this.applyCorrections(corrections); else console.warn('[height] harbor1941.json not found - present-day shoreline');
    return this;
  }

  /**
   * Apply the 1941 shoreline corrections (see the header) to the loaded rasters: all `water` entries in order, then all
   * `land` entries (land wins where they overlap - a pier standing in a re-opened slip).  Synthetic stand-in terrain is
   * left alone.  Call before anything samples the field; cached textures are dropped.
   */
  applyCorrections(c) {
    if (!c || this.corrections) return this;
    const stats = { water: 0, land: 0, pixels: 0 };
    for (const name of ['harbor', 'island']) {
      const r = this.rasters[name];
      if (!r || r.synthetic) continue;
      for (const w of c.water || []) { stats.pixels += paintPolygon(r, w, true); if (name === 'harbor') stats.water++; }
      for (const l of c.land || []) { stats.pixels += paintPolygon(r, l, false); if (name === 'harbor') stats.land++; }
    }
    for (const k of Object.keys(this.textures)) { this.textures[k].dispose(); delete this.textures[k]; }
    this.corrections = c; this.correctionStats = stats;
    return this;
  }

  raster(name) { return this.rasters[name]; }

  at(x, z) {
    const isl = this.rasters.island, har = this.rasters.harbor;
    if (!isl) return 0;
    if (har && inside(har.rect, x, z)) {
      const hh = sample(har, x, z);
      const r = har.rect;
      const edge = Math.min(x - r.x0, r.x1 - x, z - r.z0, r.z1 - z);
      if (edge >= this.feather) return hh;
      const k = edge / this.feather;
      return sample(isl, x, z) * (1 - k) + hh * k;
    }
    if (inside(isl.rect, x, z)) return sample(isl, x, z);
    return DEEP;
  }

  isWater(x, z) {
    const isl = this.rasters.island, har = this.rasters.harbor;
    if (!isl) return true;
    if (har && inside(har.rect, x, z)) return sampleWater(har, x, z);
    if (inside(isl.rect, x, z)) return sampleWater(isl, x, z);
    return true;
  }

  depth(x, z) { return Math.max(0, -this.at(x, z)); }

  normal(x, z, out = new THREE.Vector3(), eps = 12) {
    const hx = this.at(x + eps, z) - this.at(x - eps, z);
    const hz = this.at(x, z + eps) - this.at(x, z - eps);
    return out.set(-hx, 2 * eps, -hz).normalize();
  }

  /** RG half-float texture (R = metres, G = water mask) for shaders; created lazily. uv = (x - x0)/(x1 - x0), (z - z0)/(z1 - z0). */
  texture(name) {
    if (this.textures[name]) return this.textures[name];
    const r = this.rasters[name];
    const data = new Uint16Array(r.w * r.h * 2);
    for (let i = 0; i < r.w * r.h; i++) {
      data[i * 2] = THREE.DataUtils.toHalfFloat(r.heights[i]);
      data[i * 2 + 1] = THREE.DataUtils.toHalfFloat(r.water[i]);
    }
    const tex = new THREE.DataTexture(data, r.w, r.h, THREE.RGFormat, THREE.HalfFloatType);
    tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.flipY = false;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    return (this.textures[name] = tex);
  }
}
