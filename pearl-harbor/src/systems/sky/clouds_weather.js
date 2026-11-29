// The weather of the morning of 7 December 1941 as a static map: WHERE cloud can form and how high.
// Renderer-free (runs in node: tools/cld-check.mjs).  The numbers come from research/environment.md section 2
// ("Weather over Oahu"); everything the dossier does not state is marked "interpolated" in REGIONS below and
// in the README's reconstruction notes.
//
// Texture layout (RGBA8, x east -> u, z south -> v):
//   R  cover     fraction of the sky covered at this place (the shape noise is equalised, so this is an area fraction)
//   G  base      cloud base altitude: 700 m + G * 600 m
//   B  terrain   mean ground height / 1280 m (rays stop there; it is deliberately a little low - never fat)
//   A  warp      slow static noise that displaces the shape-noise lookup (breaks the 24 km tiling)
import { fbm2 } from '../../core/noise.js';

export const WEATHER = {
  size: 512,                       // texels (500 m each)
  x0: -128000, z0: -176000,        // north-west corner (world metres); the map is clamped beyond its edges
  span: 256000,
  baseMin: 700, baseRange: 600,    // encoding of G
  terrainScale: 1280,              // encoding of B
  topLow: 1800, topHigh: 2100,     // cloud tops: scattered cumulus .. banked / decked cloud (by cover, see cloudTop)
  windFromDeg: 47.5,               // drift of the layer (dossier windAloft, 1000-2000 m: 045-050 deg, 15 kn - low confidence)
  windKn: 15,
  // growth of the lowland cumulus through the morning: +grow x (1 - cover) on low-cover areas
  // (dossier: Pearl Harbor 0.25 at 07:55 -> 0.5 during the second wave, 08:54-09:45; low confidence)
  growStart: '08:10', growEnd: '08:55', growMax: 0.33,
};

// Researched areas (research/environment.json weather.oahu.clouds) and where the check samples them.
// `at` is [x, z] in world metres; `tol` the accepted deviation of the modelled mean cover over `r` metres.
export const REGIONS = [
  { id: 'koolau_range', at: [9000, -11000], r: 2500, cover: 0.7, baseM: 800, topM: 2100, tol: 0.15, basis: 'dossier (medium)' },
  { id: 'waianae_range', at: [-19500, -15800], r: 2500, cover: 0.5, baseM: 1000, topM: 2000, tol: 0.15, basis: 'dossier (low)' },
  { id: 'north_shore_kahuku', at: [-9000, -40000], r: 3000, cover: 0.7, baseM: 1000, topM: 2000, tol: 0.15, basis: 'dossier (medium)' },
  { id: 'central_plateau_wheeler', at: [-8300, -12800], r: 3000, cover: 0.3, baseM: 1070, topM: 1800, tol: 0.1, basis: 'dossier (low)' },
  { id: 'pearl_harbor_0755', at: [0, 0], r: 4000, cover: 0.25, baseM: 1070, topM: 1800, tol: 0.08, basis: 'dossier (medium)' },
  { id: 'kaneohe_windward_coast', at: [20000, -8600], r: 3000, cover: 0.6, baseM: 900, topM: 2000, tol: 0.15, basis: 'dossier (low)' },
  { id: 'honolulu_hickam', at: [5000, 6000], r: 3000, cover: 0.2, baseM: 1070, topM: 1800, tol: 0.08, basis: 'dossier (low)' },
  { id: 'ocean_north_en_route', at: [3000, -110000], r: 12000, cover: 0.8, baseM: 1200, topM: 2000, tol: 0.1, basis: 'dossier (medium)' },
  { id: 'launch_area', at: [10000, -420000], r: 12000, cover: 0.7, baseM: 1200, topM: 2000, tol: 0.1, basis: 'dossier (low)' },
  { id: 'kahuku_break', at: [-2000, -39500], r: 1500, cover: 0.1, baseM: 1000, topM: 2000, tol: 0.12, basis: 'dossier: a break over the surf line (position / size interpolated)' },
  { id: 'sea_south_of_oahu', at: [-5000, 30000], r: 6000, cover: 0.3, baseM: 1070, topM: 1800, tol: 0.1, basis: 'interpolated (leeward sea)' },
];

const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const lerp = (a, b, t) => a + (b - a) * t;

/** Cloud-top altitude (m) for a cover fraction: scattered fair-weather cumulus stay lower than banked cloud. */
export function cloudTop(cover) { return WEATHER.topLow + (WEATHER.topHigh - WEATHER.topLow) * sstep(0.3, 0.6, cover); }

/** Lowland growth applied by the shader and by sample(): cover' = cover + grow * (1 - cover) * smoothstep(0.75, 0.3, cover). */
export function grownCover(cover, grow) { return cover + grow * (1 - cover) * sstep(0.75, 0.3, cover); }

/**
 * @param {object} height  app.height (HeightField): at(x, z) in metres, negative under water
 * @returns {{ size, data: Uint8Array, cover: Float32Array, base: Float32Array, terrain: Float32Array, sample(x, z, grow?) }}
 */
export function buildWeather(height, opts = {}) {
  const W = WEATHER, N = opts.size || W.size, cell = W.span / N;
  const wf = (opts.windFromDeg != null ? opts.windFromDeg : W.windFromDeg) * Math.PI / 180;
  const ux = Math.sin(wf), uz = -Math.cos(wf);            // unit vector pointing UPWIND (toward where the wind comes from)
  const ter = new Float32Array(N * N), blur = new Float32Array(N * N), tmp = new Float32Array(N * N);
  const hAt = (x, z) => Math.max(0, height && height.at ? height.at(x, z) : 0);
  // 1. mean terrain height per texel (only the island raster has land)
  const i0 = Math.max(0, Math.floor((-42000 - W.x0) / cell)), i1 = Math.min(N - 1, Math.ceil((42000 - W.x0) / cell));
  const j0 = Math.max(0, Math.floor((-46500 - W.z0) / cell)), j1 = Math.min(N - 1, Math.ceil((21000 - W.z0) / cell));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const x = W.x0 + (i + 0.5) * cell, z = W.z0 + (j + 0.5) * cell, q = cell * 0.25;
    ter[j * N + i] = 0.25 * (hAt(x - q, z - q) + hAt(x + q, z - q) + hAt(x - q, z + q) + hAt(x + q, z + q));
  }
  // 2. blurred relief (two box passes of radius 2 texels: sigma about 1 km) = "the mountain mass"
  const box = (src, dst, dx, dy) => {
    for (let j = j0 - 8; j <= j1 + 8; j++) for (let i = i0 - 8; i <= i1 + 8; i++) {
      let s = 0;
      for (let k = -2; k <= 2; k++) s += src[clamp(j + k * dy, 0, N - 1) * N + clamp(i + k * dx, 0, N - 1)];
      dst[j * N + i] = s / 5;
    }
  };
  box(ter, tmp, 1, 0); box(tmp, blur, 0, 1); box(blur, tmp, 1, 0); box(tmp, blur, 0, 1);
  const B = (x, z) => {
    const fx = clamp((x - W.x0) / cell - 0.5, 0, N - 1.001), fz = clamp((z - W.z0) / cell - 0.5, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * N + i;
    return (blur[o] * (1 - u) + blur[o + 1] * u) * (1 - v) + (blur[o + N] * (1 - u) + blur[o + N + 1] * u) * v;
  };
  const ridgeOf = (h) => sstep(170, 430, h);

  const cover = new Float32Array(N * N), base = new Float32Array(N * N), data = new Uint8Array(N * N * 4);
  const CX = -8000, CZ = -13000;                           // middle of the island
  const KX = -33000, KZ = -23400, NX = -0.436, NZ = -0.9;  // Kaena Point and the seaward normal of the north shore (Kaena - Kahuku line)
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = W.x0 + (i + 0.5) * cell, z = W.z0 + (j + 0.5) * cell, o = j * N + i;
    const nearIsland = i >= i0 - 40 && i <= i1 + 40 && j >= j0 - 40 && j <= j1 + 40;
    // orographic cloud: on the windward slope and the crest (terrain rising DOWNWIND of here), spilling ~2 km over the top
    let up = 0, lee = 0;
    if (nearIsland) {
      for (const s of [0, 1000, 2000, 3000, 4500, 6000]) up = Math.max(up, B(x - ux * s, z - uz * s) * (1 - s / 9000));
      up = Math.max(up, B(x + ux * 1000, z + uz * 1000) * 0.7, B(x + ux * 2000, z + uz * 2000) * 0.35);
      // lee side: mountains UPWIND of here within 20 km -> sinking, drier air
      for (const s of [3000, 5000, 7000, 9000, 11500, 14000, 17000]) lee = Math.max(lee, ridgeOf(B(x + ux * s, z + uz * s)) * (1 - s / 20000));
    }
    const ridge = ridgeOf(up);
    const sK = ((x - CX) * ux + (z - CZ) * uz) / 1000;     // km upwind of the island's middle
    const nK = ((x - KX) * NX + (z - KZ) * NZ) / 1000;     // km seaward (north) of the north shore
    const north = sstep(12, 40, nK), windward = sstep(2, 18, sK);
    let reg = Math.max(0.30 + 0.38 * windward, 0.30 + 0.42 * sstep(-3, 12, nK) + 0.08 * north) - 0.20 * lee;
    if (nearIsland) reg += 0.07 * sstep(120, 300, B(x, z));   // the high central plateau warms first: a little more cumulus than the coastal plain (interpolated)
    reg -= 0.10 * sstep(60, 110, nK);
    reg -= 0.07 * Math.exp(-(x * x + z * z) / (2 * 6000 * 6000));   // the harbor basin: photographs of about 08:00 show clear air over the ships, cumulus beyond                      // launch area: "broken to overcast", 0.7 (low confidence)
    // static mesoscale variation: open patches and solid patches the drifting field passes through; it also keeps the
    // 12 km shape tile from repeating visibly.  Damped near the harbor, where the dossier's figure is the best supported.
    reg += 0.16 * (fbm2(x / 14000 + 3.1, z / 14000 + 7.9, 3, 2, 0.5, 11) - 0.5) * 2 * (1 - ridge) * (0.45 + 0.55 * sstep(12000, 40000, Math.hypot(x, z)));
    const wKoolau = sstep(-15, -11, x / 1000);             // 0 on the Waianae range, 1 on the Koolau range
    let c = Math.max(reg, ridge * lerp(0.5, 0.72, wKoolau));
    // the documented break near Kahuku Point (Fuchida saw the surf line through it about 07:30-07:40)
    const bx = x + 2000, bz = z + 39500;
    c *= 1 - 0.92 * Math.exp(-(bx * bx + bz * bz) / (2 * 3000 * 3000));
    c = clamp(c, 0.03, 0.9);
    let b = 1070 + 130 * north - 170 * windward * (1 - north);
    b = lerp(b, lerp(1000, 800, wKoolau), ridge);
    cover[o] = c; base[o] = b;
    data[o * 4] = Math.round(255 * c);
    data[o * 4 + 1] = Math.round(255 * clamp((b - W.baseMin) / W.baseRange, 0, 1));
    data[o * 4 + 2] = Math.round(255 * clamp((ter[o] - 25) / W.terrainScale, 0, 1));
    data[o * 4 + 3] = Math.round(255 * clamp(fbm2(x / 45000 + 9.1, z / 45000 + 3.7, 3, 2, 0.5, 5), 0, 1));
  }

  const bil = (f, x, z) => {
    const fx = clamp((x - W.x0) / cell - 0.5, 0, N - 1.001), fz = clamp((z - W.z0) / cell - 0.5, 0, N - 1.001);
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, o = j * N + i;
    return (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + N] * (1 - u) + f[o + N + 1] * u) * v;
  };
  return {
    size: N, data, cover, base, terrain: ter,
    /** What the map says at a world position: { cover, baseM, topM, terrainM } (grow = lowland growth 0..growMax). */
    sample(x, z, grow = 0) {
      const c = grownCover(bil(cover, x, z), grow);
      return { cover: c, baseM: bil(base, x, z), topM: cloudTop(c), terrainM: bil(ter, x, z) };
    },
  };
}
