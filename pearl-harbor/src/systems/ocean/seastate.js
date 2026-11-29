// Shelter / exposure maps: how much wind sea and swell reaches each piece of water.
//
// Derived at init from the terrain rasters (app.height): for every water texel the open-water fetch
// is integrated upwind (a fan around the wind direction for the wind sea, a wider fan around the swell
// direction for the swell) and in 16 directions for "openness" (enclosure).  Two maps are baked:
//   regional  204.8 km square around Oahu, 800 m texels   (island wind shadow, leeward coasts)
//   harbor    RECT_HARBOR, 64 m texels                    (Pearl Harbor lochs, entrance channel, reef flats)
// Channels (0..1): R wind-sea exposure, G swell exposure, B enclosure (turbid harbor water), A openness.
// The same data is sampled on the CPU (sample()) and on the GPU (textures) - deterministic.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR, DEG } from '../../core/geo.js';
import { SEA } from './config.js';

const REG_N = 256, HAR_N = 256;
const BAKE_CACHE = 4;   // wind directions whose shelter maps are kept (bake() below)
export const RECT_REGION = Object.freeze({
  x0: -102400, x1: 102400,
  z0: (RECT_ISLAND.z0 + RECT_ISLAND.z1) / 2 - 102400, z1: (RECT_ISLAND.z0 + RECT_ISLAND.z1) / 2 + 102400,
});
const HARBOR_FEATHER = 600;   // m

function landFraction(height, rect, n) {
  // fraction of land in each texel, 3x3 supersampled from the water mask
  const lf = new Float32Array(n * n);
  const sx = (rect.x1 - rect.x0) / n, sz = (rect.z1 - rect.z0) / n;
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const x = rect.x0 + i * sx, z = rect.z0 + j * sz;
      if (x + sx < RECT_ISLAND.x0 || x > RECT_ISLAND.x1 || z + sz < RECT_ISLAND.z0 || z > RECT_ISLAND.z1) continue; // open ocean
      let land = 0;
      for (let b = 0; b < 3; b++) for (let a = 0; a < 3; a++) {
        if (!height.isWater(x + (a + 0.5) * sx / 3, z + (b + 0.5) * sz / 3)) land++;
      }
      lf[j * n + i] = land / 9;
    }
  }
  return lf;
}

/**
 * Fetch (m, capped at fmax) looking toward compass bearing `fromDeg`, by one semi-Lagrangian sweep.
 * boundary(x, z) gives the fetch arriving at the upwind edge of the map.
 */
function fetchSweep(lf, rect, n, fromDeg, fmax, boundary, out) {
  const ux = Math.sin(fromDeg * DEG), uz = -Math.cos(fromDeg * DEG);    // unit vector pointing upwind
  const cell = (rect.x1 - rect.x0) / n;
  const alongX = Math.abs(ux) >= Math.abs(uz);
  const major = alongX ? ux : uz, minor = alongX ? uz : ux;
  const step = cell / Math.abs(major);          // metres travelled per texel of the major axis
  const off = minor / Math.abs(major);          // texels of the minor axis per step
  const dir = major > 0 ? 1 : -1;               // upwind neighbour is at index + dir
  const start = dir > 0 ? n - 1 : 0, end = dir > 0 ? -1 : n;
  const at = (a, b) => (alongX ? b * n + a : a * n + b);   // a = major index, b = minor index
  for (let a = start; a !== end; a -= dir) {
    const ua = a + dir;
    for (let b = 0; b < n; b++) {
      const idx = at(a, b);
      const water = 1 - lf[idx];
      if (water <= 0) { out[idx] = 0; continue; }
      let prev;
      const fb = b + off, b0 = Math.floor(fb), t = fb - b0;
      if (ua < 0 || ua >= n || b0 < 0 || b0 + 1 >= n) {
        // upwind sample is outside the map
        const px = alongX ? rect.x0 + (ua + 0.5) * cell : rect.x0 + (fb + 0.5) * cell;
        const pz = alongX ? rect.z0 + (fb + 0.5) * cell : rect.z0 + (ua + 0.5) * cell;
        prev = boundary(px, pz);
      } else {
        prev = out[at(ua, b0)] * (1 - t) + out[at(ua, b0 + 1)] * t;
      }
      out[idx] = Math.min(fmax, prev + step) * water;
    }
  }
  return out;
}

function bilinear(arr, n, rect, x, z, stride = 1, ch = 0) {
  let fx = (x - rect.x0) / (rect.x1 - rect.x0) * n - 0.5, fz = (z - rect.z0) / (rect.z1 - rect.z0) * n - 0.5;
  fx = fx < 0 ? 0 : fx > n - 1 ? n - 1 : fx; fz = fz < 0 ? 0 : fz > n - 1 ? n - 1 : fz;
  const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(n - 1, i0 + 1), j1 = Math.min(n - 1, j0 + 1);
  const u = fx - i0, v = fz - j0;
  const a = arr[(j0 * n + i0) * stride + ch], b = arr[(j0 * n + i1) * stride + ch], c = arr[(j1 * n + i0) * stride + ch], d = arr[(j1 * n + i1) * stride + ch];
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function blurWater(src, lf, n, passes) {
  // binomial blur that ignores land, then dilation of water values into the land so the shoreline samples cleanly
  const tmp = new Float32Array(n * n);
  let a = src, b = tmp;
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      let s = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const k = jj * n + ii, ww = (di === 0 ? 2 : 1) * (dj === 0 ? 2 : 1) * (1 - lf[k]);
        s += a[k] * ww; w += ww;
      }
      b[j * n + i] = w > 0 ? s / w : a[j * n + i];
    }
    const t = a; a = b; b = t;
  }
  if (a !== src) src.set(a);
  return src;
}

function dilate(arr, lf, n, iters) {
  const known = new Uint8Array(n * n);
  for (let i = 0; i < n * n; i++) known[i] = lf[i] < 0.75 ? 1 : 0;
  const tmp = new Float32Array(arr);
  for (let it = 0; it < iters; it++) {
    const add = [];
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i;
      if (known[k]) continue;
      let s = 0, w = 0;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const ii = i + di, jj = j + dj;
        if (ii < 0 || jj < 0 || ii >= n || jj >= n) continue;
        const kk = jj * n + ii;
        if (known[kk]) { s += tmp[kk]; w++; }
      }
      if (w > 0) add.push(k, s / w);
    }
    if (!add.length) break;
    for (let q = 0; q < add.length; q += 2) { tmp[add[q]] = add[q + 1]; known[add[q]] = 1; }
  }
  arr.set(tmp);
}

function bakeLevel(lf, rect, n, windFromDeg, parent) {
  const N = n * n;
  const f = new Float32Array(N);
  const wind = new Float32Array(N), swellMax = new Float32Array(N), swellMean = new Float32Array(N), open = new Float32Array(N);
  const bnd = (name, k, fmax) => (parent ? (x, z) => bilinear(parent.fetch[name][k], parent.n, parent.rect, x, z) : () => fmax);
  const keep = { wind: [], swell: [], open: [] };

  // wind sea: fan around the wind direction
  const windFan = [[0, 0.30], [-20, 0.22], [20, 0.22], [-40, 0.13], [40, 0.13]];
  windFan.forEach(([d, w], k) => {
    fetchSweep(lf, rect, n, windFromDeg + d, SEA.windFetchRef, bnd('wind', k, SEA.windFetchRef), f);
    for (let i = 0; i < N; i++) wind[i] += w * f[i];
    keep.wind.push(new Float32Array(f));
  });
  // swell: wider fan around the (fixed) swell direction; energy arrives from whichever side is open
  const swellFan = [0, -17, 17, -34, 34, -51, 51];
  swellFan.forEach((d, k) => {
    fetchSweep(lf, rect, n, SEA.swellFromDeg + d, SEA.swellFetchRef, bnd('swell', k, SEA.swellFetchRef), f);
    for (let i = 0; i < N; i++) { swellMean[i] += f[i] / swellFan.length; if (f[i] > swellMax[i]) swellMax[i] = f[i]; }
    keep.swell.push(new Float32Array(f));
  });
  // openness: 16 directions
  for (let k = 0; k < 16; k++) {
    fetchSweep(lf, rect, n, k * 22.5, SEA.opennessRadius, bnd('open', k, SEA.opennessRadius), f);
    for (let i = 0; i < N; i++) open[i] += f[i] / (16 * SEA.opennessRadius);
    keep.open.push(new Float32Array(f));
  }

  const data = new Float32Array(N * 4);
  const e = new Float32Array(N), s = new Float32Array(N), enc = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const o = open[i];
    let t = (o - SEA.enclosedLo) / (SEA.enclosedHi - SEA.enclosedLo); t = t < 0 ? 0 : t > 1 ? 1 : t;
    const enclosed = 1 - t * t * (3 - 2 * t);
    const ew = Math.pow(Math.min(1, wind[i] / SEA.windFetchRef), SEA.windFetchPow);
    const sw = Math.pow(Math.min(1, (0.55 * swellMax[i] + 0.45 * swellMean[i]) / SEA.swellFetchRef), SEA.swellFetchPow);
    e[i] = ew * (1 + (SEA.enclosedWindCap - 1) * enclosed);
    s[i] = sw * (1 - enclosed) * (1 - enclosed);
    enc[i] = enclosed;
  }
  for (const a of [e, s, enc, open]) { blurWater(a, lf, n, 2); dilate(a, lf, n, 6); }
  for (let i = 0; i < N; i++) { data[i * 4] = e[i]; data[i * 4 + 1] = s[i]; data[i * 4 + 2] = enc[i]; data[i * 4 + 3] = open[i]; }
  return { rect, n, data, fetch: keep, lf };
}

function toTexture(level) {
  const { n, data } = level;
  const half = new Uint16Array(n * n * 4);
  for (let i = 0; i < half.length; i++) half[i] = THREE.DataUtils.toHalfFloat(data[i]);
  const tex = new THREE.DataTexture(half, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = false;
  tex.flipY = false;
  tex.needsUpdate = true;
  return tex;
}

export class SeaState {
  constructor(height) {
    this.height = height;
    this.windFromDeg = null;
    this.regional = null;
    this.harbor = null;
    this.texRegional = null;
    this.texHarbor = null;
    this._lfReg = landFraction(height, RECT_REGION, REG_N);
    this._lfHar = landFraction(height, RECT_HARBOR, HAR_N);
  }

  /** (Re)bake for a wind coming FROM windFromDeg.  Returns true if the maps changed. */
  bake(windFromDeg) {
    if (windFromDeg === this.windFromDeg) return false;
    this.windFromDeg = windFromDeg;
    // The bake is a pure function of the direction (about 0.25 s of CPU): every film cut between two times or places
    // whose wind rounds to different 5-degree steps paid it again.  The last BAKE_CACHE directions are kept
    // (about 1.5 MB each), so a cut back to one costs a copy and a texture upload.  Same data, same picture.
    if (!this._cache) this._cache = new Map();
    let c = this._cache.get(windFromDeg);
    if (c) this._cache.delete(windFromDeg);
    else {
      const reg = bakeLevel(this._lfReg, RECT_REGION, REG_N, windFromDeg, null);
      const har = bakeLevel(this._lfHar, RECT_HARBOR, HAR_N, windFromDeg, reg);
      reg.fetch = har.fetch = null;   // free the per-direction buffers
      const half = (level) => { const h = new Uint16Array(level.data.length); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(level.data[i]); return h; };
      c = { reg, har, hReg: half(reg), hHar: half(har) };
    }
    this._cache.set(windFromDeg, c);
    while (this._cache.size > BAKE_CACHE) this._cache.delete(this._cache.keys().next().value);
    this.regional = c.reg; this.harbor = c.har;
    const upd = (tex, level, half) => {
      if (!tex) return toTexture(level);
      tex.image.data.set(half);
      tex.needsUpdate = true;
      return tex;
    };
    this.texRegional = upd(this.texRegional, c.reg, c.hReg);
    this.texHarbor = upd(this.texHarbor, c.har, c.hHar);
    return true;
  }

  /** out = [windExposure, swellExposure, enclosure] at global (x, z).  Mirrors phOcState() in the shaders. */
  sample(x, z, out) {
    let e = 1, s = 1, t = 0;
    const R = RECT_REGION, H = RECT_HARBOR;
    if (x > R.x0 && x < R.x1 && z > R.z0 && z < R.z1) {
      const d = this.regional.data;
      e = bilinear(d, REG_N, R, x, z, 4, 0); s = bilinear(d, REG_N, R, x, z, 4, 1); t = bilinear(d, REG_N, R, x, z, 4, 2);
      if (x > H.x0 && x < H.x1 && z > H.z0 && z < H.z1) {
        const h = this.harbor.data;
        let k = Math.min(x - H.x0, H.x1 - x, z - H.z0, H.z1 - z) / HARBOR_FEATHER; k = k > 1 ? 1 : k;
        e += (bilinear(h, HAR_N, H, x, z, 4, 0) - e) * k;
        s += (bilinear(h, HAR_N, H, x, z, 4, 1) - s) * k;
        t += (bilinear(h, HAR_N, H, x, z, 4, 2) - t) * k;
      }
    }
    out[0] = e; out[1] = s; out[2] = t;
    return out;
  }

  dispose() { this.texRegional?.dispose(); this.texHarbor?.dispose(); }
}

export { HARBOR_FEATHER };
