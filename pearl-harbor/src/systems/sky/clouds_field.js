// The CUMULUS FIELD (round 2): a tileable 2-D map of where the trade-wind cumulus stand and how tall they are,
// generated on the CPU at boot (deterministic, renderer-free: runs in node, tools/cl2-check.mjs).
//
// Why 2-D: fair-weather cumulus are flat-based domes.  A column at (x, z) holds cloud from the common base up to
// a height set by how far its field value lies above the cover threshold (clouds.js: s = n - 1 + cover x g(h)),
// so each cloud is a dome over its footprint; the 3-D erosion volume (clouds_noise.js) turns the dome into
// cauliflower.  A 2-D field can be fine (10 m texels) where a 3-D one could not, costs one 2-D fetch per sample,
// and its mip chain is under our control (far field, empty-space skipping, cloud shadows from orbit).
//
// What is in it (sparse convolution of dome kernels, not a lattice: no "mackerel" regularity):
//   - parent clouds at random places (a random 0-3 per 500 m cell), radius 110-950 m with many more small than
//     large ones, amplitude growing with size, grouped into loose families by a 3.5 km noise;
//   - turrets: every parent over 220 m gets 2-5 smaller lobes on its flanks, which make the outline lobed and the
//     top multi-domed;
//   - a low background (1.6 km and 220 m noise) that shapes the lanes between cells when the cover is high (deck);
//   - a 150 m domain warp that frays every outline;
//   - histogram equalisation: the fraction of the tile above (1 - c) is exactly c, so the weather map's cover is an
//     area fraction at the cloud base.
//
// Textures derived from it (buildFieldTextures):
//   field   RG8, n x n with a hand-made mip chain: R = mean (what the march samples), G = MAX of the level below
//           (a conservative bound: the march skips empty space where even the max cannot reach the threshold)
//   cover   RGBA8 m x m, column OPACITY of cloud for cover 0.2 / 0.4 / 0.6 / 0.8 (mean mips: the far-field layer)
//   shadow  RGBA8 m x m, column OPTICAL DEPTH / tauMax for the same covers, for the core cloud-shadow hook; its mips
//           hold the EFFECTIVE optical depth -ln(mean(exp(-tau))) so a distant island is darkened by the cover
//           fraction, not by the mean optical depth (which made it read black from the overhead plates)

function hash3(x, y, z, seed) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1440662683) ^ Math.imul(seed, 1013904223);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
const mod = (a, n) => ((a % n) + n) % n;
const sstep = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); };

/** Periodic value noise on a p x p lattice (x, z in lattice units), 0..1. */
function vnoiseP(x, z, p, seed) {
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const u = fx * fx * (3 - 2 * fx), v = fz * fz * (3 - 2 * fz);
  const x0 = mod(xi, p), x1 = mod(xi + 1, p), z0 = mod(zi, p), z1 = mod(zi + 1, p);
  const a = hash3(x0, z0, 0, seed), b = hash3(x1, z0, 0, seed), c = hash3(x0, z1, 0, seed), d = hash3(x1, z1, 0, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}
/** Periodic fbm: `p` lattice cells per tile at the first octave, doubling. */
function fbmP(x, z, p, oct, seed) {
  let s = 0, a = 0.5, w = 0;
  for (let i = 0; i < oct; i++) { s += a * vnoiseP(x * (1 << i), z * (1 << i), p << i, seed + i * 17); w += a; a *= 0.5; }
  return s / w;
}

export const FIELD = {
  tile: 10000,            // m: horizontal period (the march's tileBase)
  size: 1024,             // texels (9.8 m)
  cell: 380,              // m: placement cell of the parent clouds
  rMin: 100, rMax: 800,   // m: parent radius range
  rSkew: 1.7,             // > 1: many more small clouds than large
  turretMin: 220,         // m: parents larger than this get turrets
  family: 3500,           // m: scale of the grouping noise
  warp: 150,              // m: amplitude of the outline warp
  cone: 1,              // kernel profile (1 - d / r)^cone: a cone, so the iso-lines step inward with height and each cloud is a dome
  merge: 0.12,            // share of the overlapping kernels added to the strongest (complexes vs separate domes)
  bgAmp: 0.07, fineAmp: 0.018,   // background noise (1.6 km fbm, 220 m) that shapes the lanes of a deck
  seed: 1207,
  coverSize: 256,         // texels of the cover / shadow tiles (39 m)
};

/**
 * @returns {Uint8Array} n x n equalised field (row = z, column = x), periodic.
 */
export function buildCumulusField(opts = {}) {
  const F = { ...FIELD, ...opts }, n = F.size, T = F.tile, px = T / n, seed = F.seed;
  const sum = new Float32Array(n * n), mx = new Float32Array(n * n);
  const cells = Math.round(T / F.cell), fam = Math.max(1, Math.round(T / F.family));
  const splat = (cx, cz, r, A) => {
    const rp = r / px, ci = cx / px, cj = cz / px;
    const i0 = Math.floor(ci - rp), i1 = Math.ceil(ci + rp), j0 = Math.floor(cj - rp), j1 = Math.ceil(cj + rp), ir2 = 1 / (rp * rp);
    for (let j = j0; j <= j1; j++) {
      const dz = j + 0.5 - cj, row = mod(j, n) * n;
      for (let i = i0; i <= i1; i++) {
        const dx = i + 0.5 - ci, q = (dx * dx + dz * dz) * ir2;
        if (q >= 1) continue;
        const e = 1 - Math.sqrt(q), k = A * (F.cone === 1 ? e : Math.pow(e, F.cone)), o = row + mod(i, n);
        sum[o] += k; if (k > mx[o]) mx[o] = k;
      }
    }
  };
  let parents = 0, turrets = 0;
  for (let cj = 0; cj < cells; cj++) for (let ci = 0; ci < cells; ci++) {
    const h = hash3(ci, cj, 1, seed), count = h < 0.12 ? 0 : h < 0.55 ? 1 : h < 0.88 ? 2 : 3;
    for (let k = 0; k < count; k++) {
      const s = seed + 31 * k;
      const x = (ci + hash3(ci, cj, 2, s)) * F.cell, z = (cj + hash3(ci, cj, 3, s)) * F.cell;
      const r = F.rMin * Math.pow(F.rMax / F.rMin, Math.pow(hash3(ci, cj, 4, s), F.rSkew));
      const g = 0.7 + 0.6 * fbmP(x / T * fam, z / T * fam, fam, 2, seed + 5);
      const A = (r / F.rMax) * (0.8 + 0.4 * hash3(ci, cj, 5, s)) * g;   // amplitude ~ radius: the same slope for every cone, so height grows with width
      splat(x, z, r, A); parents++;
      if (r > F.turretMin) {
        const m = 2 + Math.floor(hash3(ci, cj, 6, s) * 4);
        for (let t = 0; t < m; t++) {
          const a = 6.2832 * (t / m + 0.35 * hash3(ci, cj, 7 + t, s)), d = r * (0.35 + 0.5 * hash3(ci, cj, 17 + t, s));
          const rr = r * (0.32 + 0.3 * hash3(ci, cj, 27 + t, s));
          splat(x + Math.cos(a) * d, z + Math.sin(a) * d, rr, A * (rr / r) * (1.5 + 0.6 * hash3(ci, cj, 37 + t, s)));
          turrets++;
        }
      }
    }
  }
  // aggregate (a soft max: neighbours merge into complexes but each dome keeps its own top) + background
  // background and outline warp: periodic noise computed at 1/4 resolution, bilinear
  const nw = n >> 2, wx = new Float32Array(nw * nw), wz = new Float32Array(nw * nw), bg = new Float32Array(nw * nw);
  const pw = Math.round(T / 900), pb = Math.round(T / 1600), pf = Math.round(T / 220);
  for (let j = 0; j < nw; j++) for (let i = 0; i < nw; i++) {
    const u = (i + 0.5) / nw, v = (j + 0.5) / nw, o = j * nw + i;
    wx[o] = (fbmP(u * pw, v * pw, pw, 2, seed + 70) - 0.5) * 2 * F.warp / px;
    wz[o] = (fbmP(u * pw, v * pw, pw, 2, seed + 80) - 0.5) * 2 * F.warp / px;
    bg[o] = F.bgAmp * (fbmP(u * pb, v * pb, pb, 3, seed + 50) - 0.5) + F.fineAmp * (vnoiseP(u * pf, v * pf, pf, seed + 60) - 0.5);
  }
  const bil = (f, m, x, z) => {
    const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
    const x0 = mod(xi, m), x1 = mod(xi + 1, m), z0 = mod(zi, m) * m, z1 = mod(zi + 1, m) * m;
    return (f[z0 + x0] * (1 - fx) + f[z0 + x1] * fx) * (1 - fz) + (f[z1 + x0] * (1 - fx) + f[z1 + x1] * fx) * fz;
  };
  const raw = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const o = j * n + i;
    raw[o] = mx[o] + F.merge * (sum[o] - mx[o]) + bil(bg, nw, (i + 0.5) / 4 - 0.5, (j + 0.5) / 4 - 0.5);
  }
  const out = new Float32Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const ws = (i + 0.5) / 4 - 0.5, vs = (j + 0.5) / 4 - 0.5;
    out[j * n + i] = bil(raw, n, i + bil(wx, nw, ws, vs), j + bil(wz, nw, ws, vs));
  }
  // histogram equalisation (rank transform through a 4096-bin CDF)
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < out.length; i++) { if (out[i] < lo) lo = out[i]; if (out[i] > hi) hi = out[i]; }
  const B = 4096, hist = new Float64Array(B + 1), kk = (B - 1e-6) / (hi - lo), N = out.length;
  for (let i = 0; i < N; i++) hist[Math.floor((out[i] - lo) * kk) + 1]++;
  for (let i = 1; i <= B; i++) hist[i] += hist[i - 1];
  const eq = new Uint8Array(N);
  for (let i = 0; i < N; i++) {
    const f = (out[i] - lo) * kk, b = Math.floor(f);
    eq[i] = Math.round(255 * (hist[b] + (hist[b + 1] - hist[b]) * (f - b)) / N);
  }
  eq.stats = { parents, turrets };
  return eq;
}

/** Vertical profile of the march (clouds.js g(h)): 1 at the flat base, narrowing to `topWidth` at the top. */
export const PROFILE = { power: 1.4, topWidth: 0.05, fadeBase: 0.035, fadeTop: 0.9, baseInset: 0.1, baseRound: 0.12 };
export function profileG(hN) {
  const R = PROFILE.baseRound, r = Math.min(Math.max(hN / R, 0), 1), k = Math.max(hN - R, 0) / (1 - R);
  return (1 - (1 - PROFILE.topWidth) * Math.pow(k, PROFILE.power)) * (1 - PROFILE.baseInset * (1 - r * r * (3 - 2 * r)));
}

/**
 * Column optical depth (sigma x metres of cloud, no erosion) of the field at cover c for a cloud depth of `depthM`.
 * Same density law as the march: clamp((n - 1 + c g(h)) x edge, 0, 1) x fade(h).
 */
export function columnTau(nv, c, depthM, sigma, edge, steps = 24) {
  let tau = 0;
  for (let k = 0; k < steps; k++) {
    const h = (k + 0.5) / steps;
    const fade = sstep(0, PROFILE.fadeBase, h) * (1 - sstep(PROFILE.fadeTop, 1, h));
    const d = (nv - 1 + c * profileG(h)) * edge;
    if (d > 0) tau += Math.min(d, 1) * fade;
  }
  return tau * sigma * depthM / steps;
}

/**
 * Textures for the GPU, all periodic, with hand-made mip chains (arrays of { data, width, height }).
 * @param {Uint8Array} field  from buildCumulusField
 * @param {{ sigma, edge, tauMax, depth(c) }} law  the march's density law and the cloud depth (m) for a cover
 */
export function buildFieldTextures(field, n, law, m = FIELD.coverSize) {
  // ---- field: RG mips (R mean, G max) ----
  const fieldMips = [];
  let w = n, R = new Float32Array(n * n), G = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) R[i] = G[i] = field[i];
  for (;;) {
    const d = new Uint8Array(w * w * 2);
    for (let i = 0; i < w * w; i++) { d[i * 2] = Math.round(R[i]); d[i * 2 + 1] = Math.round(G[i]); }
    fieldMips.push({ data: d, width: w, height: w });
    if (w === 1) break;
    const h = w >> 1, R2 = new Float32Array(h * h), G2 = new Float32Array(h * h);
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) {
      const a = (2 * j) * w + 2 * i, b = a + 1, c = a + w, e = c + 1;
      R2[j * h + i] = 0.25 * (R[a] + R[b] + R[c] + R[e]);
      // the max pools the 2 x 2 block AND its ring, so the bound still holds for a bilinear lookup between texels
      let g = 0;
      for (let dj = -1; dj <= 2; dj++) for (let di = -1; di <= 2; di++) { const v = G[mod(2 * j + dj, w) * w + mod(2 * i + di, w)]; if (v > g) g = v; }
      G2[j * h + i] = g;
    }
    R = R2; G = G2; w = h;
  }
  // ---- column opacity and optical depth for cover 0.2 / 0.4 / 0.6 / 0.8 at m x m (box-filtered from the field) ----
  const tauF = new Float32Array(m * m * 4), s = n / m;
  const LUT = new Float32Array(256 * 4);
  for (let k = 0; k < 4; k++) { const c = 0.2 * (k + 1); for (let v = 0; v < 256; v++) LUT[v * 4 + k] = columnTau(v / 255, c, law.depth(c), law.sigma, law.edge); }
  for (let j = 0; j < m; j++) for (let i = 0; i < m; i++) {
    const acc = [0, 0, 0, 0];
    for (let b = 0; b < s; b++) for (let a = 0; a < s; a++) {
      const v = field[(j * s + b) * n + i * s + a];
      for (let k = 0; k < 4; k++) acc[k] += Math.exp(-LUT[v * 4 + k]);
    }
    for (let k = 0; k < 4; k++) tauF[(j * m + i) * 4 + k] = -Math.log(Math.max(acc[k] / (s * s), 1e-6));
  }
  const coverMips = [], shadowMips = [];
  let wm = m, Tr = new Float32Array(m * m * 4);
  for (let i = 0; i < Tr.length; i++) Tr[i] = Math.exp(-tauF[i]);
  for (;;) {
    const cd = new Uint8Array(wm * wm * 4), sd = new Uint8Array(wm * wm * 4);
    for (let i = 0; i < wm * wm * 4; i++) {
      cd[i] = Math.round(255 * (1 - Tr[i]));
      sd[i] = Math.round(255 * Math.min(-Math.log(Math.max(Tr[i], 1e-6)) / law.tauMax, 1));
    }
    coverMips.push({ data: cd, width: wm, height: wm }); shadowMips.push({ data: sd, width: wm, height: wm });
    if (wm === 1) break;
    const h = wm >> 1, T2 = new Float32Array(h * h * 4);
    for (let j = 0; j < h; j++) for (let i = 0; i < h; i++) for (let k = 0; k < 4; k++) {
      const a = ((2 * j) * wm + 2 * i) * 4 + k;
      T2[(j * h + i) * 4 + k] = 0.25 * (Tr[a] + Tr[a + 4] + Tr[a + wm * 4] + Tr[a + wm * 4 + 4]);
    }
    Tr = T2; wm = h;
  }
  return { fieldMips, coverMips, shadowMips, tau: tauF, m };
}
