// The weather of the morning of 7 December 1941 as a static map: WHERE cloud can form and how high.
// Renderer-free (runs in node: tools/cld-check.mjs).  The numbers come from research/environment.md section 2
// ("Weather over Oahu"); everything the dossier does not state is marked "interpolated" in REGIONS below and
// in the README's reconstruction notes.
//
// Texture layout (RGBA8, x east -> u, z south -> v):
//   R  cover     fraction of the sky covered at this place (the shape noise is equalised, so this is an area fraction)
//   G  base      cloud base altitude: 700 m + G * 600 m
//   B  terrain   mean ground height / 1280 m (rays stop there; it is deliberately a little low - never fat)
//   A  warp      slow static noise that displaces the shape-noise lookup (breaks the 10 km tiling)
// Round 2: the map is 512 km square (it now holds the launch area, 420 km north, instead of clamping the northern
// edge into streaks) and is sampled with MIRRORED REPEAT beyond its edges (open sea on every side); the film's
// ground scenes are kept mostly sunlit by KEEP_CLEAR (thin cloud where the sun's ray from the site crosses the layer).
import { fbm2 } from '../../core/noise.js';
import { sunPosition } from '../../core/geo.js';
import { T } from '../../core/timeutil.js';

export const WEATHER = {
  size: 1024,                      // texels (500 m each)
  x0: -256000, z0: -432000,        // north-west corner (world metres); mirrored repeat beyond the edges
  span: 512000,
  baseMin: 700, baseRange: 600,    // encoding of G
  terrainScale: 1280,              // encoding of B
  topLow: 1800, topHigh: 2100,     // cloud tops: scattered cumulus .. banked / decked cloud (by cover, see cloudTop)
  windFromDeg: 47.5,               // drift of the layer (dossier windAloft, 1000-2000 m: 045-050 deg, 15 kn - low confidence)
  windKn: 15,
  // growth of the lowland cumulus through the morning: +grow x (1 - cover) on low-cover areas
  // (dossier: Pearl Harbor 0.25 at 07:55 -> 0.5 during the second wave, 08:54-09:45; low confidence)
  growStart: '08:10', growEnd: '08:55', growMax: 0.2,
  jitter: 0.11,
  warpFine: 0.12,                  // 5 km component of the lookup warp (x CLOUDS.warp 0.5 = +-0.06 tile = +-600 m)                    // non-periodic cover variation at 2.5-6 km (families of cumulus; hides the tile's repeat)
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

// The film's ground scenes (README "Keep-clear areas"): around the point where the sun's ray from the site crosses the
// middle of the layer, sampled every 5 minutes through the window, the cover is cut by `depth` (gaussian, sigma `r`).
// The drifting field still carries small clouds through, so shadows pass nearby; the site is not parked in shadow.
export const KEEP_CLEAR = [
  { id: 'opana', at: [-5130, -35460], ground: 160, from: '06:55', to: '07:42', r: 1500, depth: 0.8 },
  { id: 'wheeler', at: [-8300, -12840], ground: 255, from: '07:45', to: '08:05', r: 1600, depth: 0.7 },
  { id: 'hickam', at: [900, 3600], ground: 5, from: '07:50', to: '08:20', r: 1400, depth: 0.6 },
  { id: 'hickam_second', at: [900, 3600], ground: 5, from: '08:55', to: '09:15', r: 1300, depth: 0.9 },
  { id: 'battleship_row', at: [200, 100], ground: 0, from: '07:45', to: '08:30', r: 1500, depth: 0.65 },
  { id: 'kaneohe', at: [19970, -8580], ground: 5, from: '07:45', to: '08:20', r: 1500, depth: 0.82 },
  { id: 'ewa', at: [-8800, 4270], ground: 15, from: '07:55', to: '08:10', r: 1500, depth: 0.7 },
  { id: 'navy_yard', at: [560, 1300], ground: 0, from: '08:55', to: '09:35', r: 1300, depth: 0.9 },
  // film cameras that fly inside the layer (found by tools/cl2-check-style scan with clouds.insideAt over all 130 shots):
  // the cover is cut where the camera is, so the shot is framed in a break of the cloud instead of in fog
  { id: 'cam_ln_sunrise', points: [[10265, -418458], [10310, -418176], [10353, -417880]], r: 2500, depth: 0.9 },
  { id: 'cam_tr_toto', points: [[-22817, -13805], [-22714, -13508], [-22613, -13210]], r: 1100, depth: 0.9 },
  { id: 'cam_br_bomb_fall', points: [[726, 258], [716, 270], [776, 219], [716, 400], [750, 700]], r: 400, depth: 1 },   // round 5: the first 1.5 s of the fall and the 500 m weather texel south of it (a puff stood 150 m from the lens at the cut)
  // round 5 (f5): the Hiryu level formation bombed Arizona visually (record); the bombardier's line of sight from the formation
  // (08:05:27-50, (-1040, 3000, 1738) -> (299, 3000, 615)) to Arizona (about (1020, 0, 20)) crosses the layer along one line over
  // the southern harbor, where it ran through 600 - 840 m of cumulus: a corridor is cut along it (interpolated: the record says
  // only that the target was seen).  It is held narrow (r 440 m on the 500 m weather texels): wider, it would take the harbor's
  // second-wave cover at Ford Island under the dossier-based floor of tools/cld-check.mjs (0.33); with the bomb-fall break's
  // texel south of it, at most about 65 m of thin cloud edge remains on the line (tools/f5-cloudscan.mjs SIGHTLINES)
  { id: 'los_hiryu_bombsight', points: [[-150, 990], [-10, 875], [130, 760], [265, 660], [400, 560], [520, 470], [640, 380], [735, 290], [830, 200]], r: 440, depth: 1 },
];
export const SHADOW_MID_ALT = 1350;     // m: where the cloud-shadow lookup crosses the layer (clouds.js CLOUDS.shadowMidAlt)

/** Where the sun's ray from a ground point crosses the middle of the layer at sim time t ([x, z]), or null at a low sun. */
export function shadowPoint(x, z, ground, t) {
  const s = sunPosition(t), el = s.elevation * Math.PI / 180, az = s.azimuth * Math.PI / 180;
  if (s.elevation < 2) return null;
  const run = (SHADOW_MID_ALT - ground) / Math.tan(Math.max(el, 2.5 * Math.PI / 180));
  return [x + Math.sin(az) * run, z - Math.cos(az) * run];
}

/** Map coordinate (0..1 inside the map) folded like GL's MIRRORED_REPEAT. */
export function mirror(u) { const f = ((u % 2) + 2) % 2; return f <= 1 ? f : 2 - f; }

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
  const cutMap = new Float32Array(N * N);                  // keep-clear cut (0..1), filled below
  // the two slow noises (14 km mesoscale cover, 45 km lookup warp) are smooth: evaluate them on a 4x coarser grid
  const NQ = (N >> 2) + 2, mq = new Float32Array(NQ * NQ), aq = new Float32Array(NQ * NQ);
  for (let j = 0; j < NQ; j++) for (let i = 0; i < NQ; i++) {
    const x = W.x0 + (i * 4 - 1.5) * cell, z = W.z0 + (j * 4 - 1.5) * cell;
    mq[j * NQ + i] = fbm2(x / 14000 + 3.1, z / 14000 + 7.9, 3, 2, 0.5, 11);
    aq[j * NQ + i] = fbm2(x / 45000 + 9.1, z / 45000 + 3.7, 3, 2, 0.5, 5);
  }
  // cover jitter at 2.5-6 km (non-periodic): the 10 km cumulus tile's puffs come and go differently in every repeat,
  // so the tile cannot be seen repeating from the overhead plates; it also clumps the cumulus into families
  const NJ = (N >> 1) + 2, jq = new Float32Array(NJ * NJ);
  for (let j = 0; j < NJ; j++) for (let i = 0; i < NJ; i++) {
    const x = W.x0 + (i * 2 - 0.5) * cell, z = W.z0 + (j * 2 - 0.5) * cell;
    jq[j * NJ + i] = fbm2(x / 5200 + 1.7, z / 5200 + 8.3, 2, 2.3, 0.5, 23);
  }
  const NW2 = NJ, wq = new Float32Array(NW2 * NW2);
  for (let j = 0; j < NW2; j++) for (let i = 0; i < NW2; i++) {
    const x = W.x0 + (i * 2 - 0.5) * cell, z = W.z0 + (j * 2 - 0.5) * cell;
    wq[j * NW2 + i] = fbm2(x / 6000 + 4.4, z / 6000 + 2.2, 2, 2.1, 0.5, 31);
  }
  const q2w = (i, j) => {
    const fx = (i + 0.5 + 0.5) / 2, fz = (j + 0.5 + 0.5) / 2, ii = Math.min(Math.floor(fx), NW2 - 2), jj = Math.min(Math.floor(fz), NW2 - 2), u = fx - ii, v = fz - jj, o = jj * NW2 + ii;
    return (wq[o] * (1 - u) + wq[o + 1] * u) * (1 - v) + (wq[o + NW2] * (1 - u) + wq[o + NW2 + 1] * u) * v;
  };
  const q2 = (i, j) => {
    const fx = (i + 0.5 + 0.5) / 2, fz = (j + 0.5 + 0.5) / 2, ii = Math.min(Math.floor(fx), NJ - 2), jj = Math.min(Math.floor(fz), NJ - 2), u = fx - ii, v = fz - jj, o = jj * NJ + ii;
    return (jq[o] * (1 - u) + jq[o + 1] * u) * (1 - v) + (jq[o + NJ] * (1 - u) + jq[o + NJ + 1] * u) * v;
  };
  const q4 = (f, i, j) => {
    const fx = (i + 0.5 + 1.5) / 4, fz = (j + 0.5 + 1.5) / 4, ii = Math.min(Math.floor(fx), NQ - 2), jj = Math.min(Math.floor(fz), NQ - 2), u = fx - ii, v = fz - jj, o = jj * NQ + ii;
    return (f[o] * (1 - u) + f[o + 1] * u) * (1 - v) + (f[o + NQ] * (1 - u) + f[o + NQ + 1] * u) * v;
  };
  // keep-clear points (shadow space) of the film's ground scenes
  const clearPts = [];
  for (const k of (opts.keepClear || KEEP_CLEAR)) {
    if (k.points) { for (const q of k.points) clearPts.push([q[0], q[1], k.r, k.depth]); continue; }   // a camera path: cleared where it is
    for (let t = T(k.from); t <= T(k.to) + 1; t += 300) {
      const q = shadowPoint(k.at[0], k.at[1], k.ground, t);
      if (q) clearPts.push([q[0], q[1], k.r, k.depth]);
    }
  }
  for (const p of clearPts) {                               // the strongest cut of the nearby points, within 3 sigma
    const R = 3 * p[2], ia = Math.max(0, Math.floor((p[0] - R - W.x0) / cell)), ib = Math.min(N - 1, Math.ceil((p[0] + R - W.x0) / cell));
    const ja = Math.max(0, Math.floor((p[1] - R - W.z0) / cell)), jb = Math.min(N - 1, Math.ceil((p[1] + R - W.z0) / cell));
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) {
      const dx = W.x0 + (i + 0.5) * cell - p[0], dz = W.z0 + (j + 0.5) * cell - p[1];
      const v = p[3] * Math.exp(-(dx * dx + dz * dz) / (2 * p[2] * p[2]));
      if (v > cutMap[j * N + i]) cutMap[j * N + i] = v;
    }
  }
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
    reg -= 0.02 * Math.exp(-(x * x + z * z) / (2 * 6000 * 6000));   // the harbor basin: photographs of about 08:00 show clear air over the ships, cumulus beyond                      // launch area: "broken to overcast", 0.7 (low confidence)
    // static mesoscale variation: open patches and solid patches the drifting field passes through; it also keeps the
    // 12 km shape tile from repeating visibly.  Damped near the harbor, where the dossier's figure is the best supported.
    reg += 0.16 * (q4(mq, i, j) - 0.5) * 2 * (1 - ridge) * (0.45 + 0.55 * sstep(12000, 40000, Math.hypot(x, z)));
    const wKoolau = sstep(-15, -11, x / 1000);             // 0 on the Waianae range, 1 on the Koolau range
    let c = Math.max(reg, ridge * lerp(0.5, 0.72, wKoolau));
    // the documented break near Kahuku Point (Fuchida saw the surf line through it about 07:30-07:40)
    const bx = x + 2000, bz = z + 39500;
    c *= 1 - 0.92 * Math.exp(-(bx * bx + bz * bz) / (2 * 3000 * 3000));
    c += WEATHER.jitter * (q2(i, j) - 0.5) * 2 * (1 - 0.6 * ridge) * Math.min(1, c / 0.15);
    // keep-clear areas of the film's ground scenes (the strongest cut of the nearby points)
    c *= 1 - cutMap[o];
    c = clamp(c, 0.03 * (1 - cutMap[o]), 0.9);              // round 5: the 3 % floor is cut too (a camera break / sight corridor is clear)
    let b = 1070 + 130 * north - 170 * windward * (1 - north);
    b = lerp(b, lerp(1000, 800, wKoolau), ridge);
    cover[o] = c; base[o] = b;
    data[o * 4] = Math.round(255 * c);
    data[o * 4 + 1] = Math.round(255 * clamp((b - W.baseMin) / W.baseRange, 0, 1));
    data[o * 4 + 2] = Math.round(255 * clamp((ter[o] - 25) / W.terrainScale, 0, 1));
    // lookup warp: the 45 km drift of the whole pattern plus a 5 km component of about +-600 m that displaces every repeat
    // of the 10 km cumulus tile differently (no lattice from the overhead plates); the core shadow uses the same channel
    data[o * 4 + 3] = Math.round(255 * clamp(0.5 + 0.8 * (q4(aq, i, j) - 0.5) + WEATHER.warpFine * (q2w(i, j) - 0.5) * 2, 0, 1));
  }

  // Catmull-Rom cubic, as the shader samples the map (clouds.js weatherTex): it passes through every texel value (the
  // keep-clear corridors and the checks' numbers stay as baked) with no creases along the texel lines (C1)
  const bw = (t, o) => { const t2 = t * t, t3 = t2 * t; o[0] = 0.5 * (-t3 + 2 * t2 - t); o[1] = 0.5 * (3 * t3 - 5 * t2 + 2); o[2] = 0.5 * (-3 * t3 + 4 * t2 + t); o[3] = 0.5 * (t3 - t2); };
  const wu = [0, 0, 0, 0], wv = [0, 0, 0, 0], cl = (k) => (k < 0 ? 0 : k > N - 1 ? N - 1 : k);
  const bil = (f, x, z) => {
    const fx = mirror((x - W.x0) / W.span) * N - 0.5, fz = mirror((z - W.z0) / W.span) * N - 0.5;
    const i = Math.floor(fx), j = Math.floor(fz);
    bw(fx - i, wu); bw(fz - j, wv);
    let s = 0;
    for (let b = 0; b < 4; b++) {
      const row = cl(j - 1 + b) * N;
      s += wv[b] * (wu[0] * f[row + cl(i - 1)] + wu[1] * f[row + cl(i)] + wu[2] * f[row + cl(i + 1)] + wu[3] * f[row + cl(i + 2)]);
    }
    return s < 0 ? 0 : s;
  };
  return {
    size: N, data, cover, base, terrain: ter, clearPts,
    /** What the map says at a world position: { cover, baseM, topM, terrainM } (grow = lowland growth 0..growMax). */
    sample(x, z, grow = 0) {
      const c = grownCover(bil(cover, x, z), grow);
      const inside = x >= W.x0 && x <= W.x0 + W.span && z >= W.z0 && z <= W.z0 + W.span;
      return { cover: c, baseM: bil(base, x, z), topM: cloudTop(c), terrainM: inside ? bil(ter, x, z) : 0 };
    },
  };
}
