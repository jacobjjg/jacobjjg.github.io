// Cloud noise volumes, generated on the CPU at boot (deterministic, renderer-free: runs in node).
//
//   buildBaseNoise    the cloud SHAPE volume: Perlin-Worley after Schneider ("Real-time volumetric cloudscapes
//                     of Horizon Zero Dawn", 2015), tileable in x / z, NOT tileable in y (the vertical axis
//                     covers the whole cloud layer once).  The values are histogram-equalised, so a threshold
//                     of (1 - c) leaves exactly the fraction c of every horizontal slice inside cloud: that is
//                     what lets the weather map carry the researched cover fractions directly.
//   buildDetailNoise  the EROSION volume: inverted Worley fbm, tileable on all three axes.
//
// Both are single-channel 8-bit, laid out for THREE.Data3DTexture(data, nx, nz, ny): index = (y * nz + z) * nx + x.

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1013904223);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mod = (a, n) => ((a % n) + n) % n;

/** Feature points of a Worley lattice with `c` cells per tile horizontally (periodic) and `cy` layers vertically. */
function worleyPoints(c, cy, periodicY, seed) {
  const pts = new Float32Array(c * c * cy * 3);
  for (let j = 0; j < cy; j++) for (let k = 0; k < c; k++) for (let i = 0; i < c; i++) {
    const o = ((j * c + k) * c + i) * 3;
    pts[o] = hash3(i, j, k, seed); pts[o + 1] = hash3(i, j, k, seed + 101); pts[o + 2] = hash3(i, j, k, seed + 202);
  }
  return { c, cy, periodicY, pts };
}

/** Inverted F1 Worley value in 0..1 (1 at a feature point) at lattice coordinates (x, y, z) - y is the vertical. */
function worley(L, x, y, z) {
  const c = L.c, cy = L.cy, pts = L.pts;
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const fx = x - xi, fy = y - yi, fz = z - zi;
  let best = 4;
  for (let dj = -1; dj <= 1; dj++) {
    const j = yi + dj;
    const jj = L.periodicY ? mod(j, cy) : Math.min(Math.max(j + 1, 0), cy - 1);   // non-periodic: layers are stored with an offset of 1
    const ey0 = dj - fy;
    if (ey0 > 0 ? ey0 * ey0 >= best : (ey0 + 1) * (ey0 + 1) >= best && ey0 + 1 < 0) continue;
    for (let dk = -1; dk <= 1; dk++) {
      const row = (jj * c + mod(zi + dk, c)) * c, ez0 = dk - fz;
      for (let di = -1; di <= 1; di++) {
        const o = (row + mod(xi + di, c)) * 3;
        const ex = di + pts[o] - fx, ey = ey0 + pts[o + 1], ez = ez0 + pts[o + 2];
        const d = ex * ex + ey * ey + ez * ez;
        if (d < best) best = d;
      }
    }
  }
  return 1 - Math.min(Math.sqrt(best), 1);
}

const GRAD = [[1, 1, 0], [-1, 1, 0], [1, -1, 0], [-1, -1, 0], [1, 0, 1], [-1, 0, 1], [1, 0, -1], [-1, 0, -1], [0, 1, 1], [0, -1, 1], [0, 1, -1], [0, -1, -1]];
const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);

/** Gradient noise in about -1..1, periodic in x / z with period `p` lattice cells; y is free. */
function perlin(p, x, y, z, seed) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi, u = fade(xf), v = fade(yf), w = fade(zf);
  const g = (i, j, k) => {
    const q = GRAD[Math.floor(hash3(mod(xi + i, p), yi + j, mod(zi + k, p), seed) * 12) % 12];
    return q[0] * (xf - i) + q[1] * (yf - j) + q[2] * (zf - k);
  };
  const a = g(0, 0, 0) + (g(1, 0, 0) - g(0, 0, 0)) * u, b = g(0, 1, 0) + (g(1, 1, 0) - g(0, 1, 0)) * u;
  const c = g(0, 0, 1) + (g(1, 0, 1) - g(0, 0, 1)) * u, d = g(0, 1, 1) + (g(1, 1, 1) - g(0, 1, 1)) * u;
  const e = a + (b - a) * v, f = c + (d - c) * v;
  return e + (f - e) * w;
}

/**
 * Shape volume.  @param {number} nx voxels along x and z  @param {number} ny voxels along the vertical
 * @param {number} aspect  vertical extent / horizontal tile size (0.1 = a 24 km tile, 2.4 km tall)
 * @returns {Uint8Array} nx * nx * ny values, equalised to a uniform distribution
 */
export function buildBaseNoise(nx = 128, ny = 24, aspect = 0.1, seed = 1941) {
  const n = nx * nx * ny, raw = new Float32Array(n);
  const PER = [3, 6, 12], W0 = [6, 12, 24], W1 = [10, 20, 40], AMP = [0.625, 0.25, 0.125];
  const L0 = W0.map((c, i) => worleyPoints(c, Math.ceil(c * aspect) + 3, false, seed + 10 + i));
  const L1 = W1.map((c, i) => worleyPoints(c, Math.ceil(c * aspect) + 3, false, seed + 20 + i));
  let o = 0;
  for (let y = 0; y < ny; y++) {
    const fy = (y + 0.5) / ny * aspect;
    for (let z = 0; z < nx; z++) {
      const fz = (z + 0.5) / nx;
      for (let x = 0; x < nx; x++, o++) {
        const fx = (x + 0.5) / nx;
        let p = 0, w0 = 0, w1 = 0;
        for (let i = 0; i < 3; i++) {
          p += perlin(PER[i], fx * PER[i], fy * PER[i] + 7.3 * i, fz * PER[i], seed + i) * (i === 0 ? 1 : i === 1 ? 0.5 : 0.25);
          w0 += worley(L0[i], fx * W0[i], fy * W0[i], fz * W0[i]) * AMP[i];
          w1 += worley(L1[i], fx * W1[i], fy * W1[i], fz * W1[i]) * AMP[i];
        }
        // Worley peaks = separate puffs (and, at high cover, closed cells with thin clear lanes between them);
        // the Perlin term varies their size over a few kilometres; the finer Worley octaves carve the flanks.
        const v = w0 + 0.5 * p;
        raw[o] = v - 0.22 * (1 - w1);
      }
    }
  }
  // histogram equalisation (rank transform through a 4096-bin CDF)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < n; i++) { if (raw[i] < lo) lo = raw[i]; if (raw[i] > hi) hi = raw[i]; }
  const B = 4096, hist = new Float64Array(B + 1), k = (B - 1e-6) / (hi - lo);
  for (let i = 0; i < n; i++) hist[Math.floor((raw[i] - lo) * k) + 1]++;
  for (let i = 1; i <= B; i++) hist[i] += hist[i - 1];
  const out = new Uint8Array(n);
  for (let i = 0; i < n; i++) {
    const f = (raw[i] - lo) * k, b = Math.floor(f);
    out[i] = Math.round(255 * (hist[b] + (hist[b + 1] - hist[b]) * (f - b)) / n);
  }
  return out;
}

/** Erosion volume: n^3 values, inverted Worley fbm (1 = centre of a billow), tileable on every axis. */
export function buildDetailNoise(n = 64, seed = 77) {
  const C = [4, 8, 16], AMP = [0.625, 0.25, 0.125];
  const L = C.map((c, i) => worleyPoints(c, c, true, seed + i));
  const out = new Uint8Array(n * n * n);
  let o = 0;
  for (let y = 0; y < n; y++) for (let z = 0; z < n; z++) for (let x = 0; x < n; x++, o++) {
    const fx = (x + 0.5) / n, fy = (y + 0.5) / n, fz = (z + 0.5) / n;
    let w = 0;
    for (let i = 0; i < 3; i++) w += worley(L[i], fx * C[i], fy * C[i], fz * C[i]) * AMP[i];
    out[o] = Math.round(255 * Math.min(Math.max((w - 0.12) / 0.62, 0), 1));
  }
  return out;
}
