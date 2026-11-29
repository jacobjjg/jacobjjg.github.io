// vegetation / field - the renderer-free placement field (ARCHITECTURE section 11: runs in node, see tools/veg-check.mjs).
//
// createField(env) -> field;  field.generate(cx, cz, tier) -> Float32Array of instances for one terrain cell.
// Everything is a pure function of position: a jittered grid whose candidates are accepted by a density that depends on
//   - the land-class raster (assets/geo/*_class.png: forest, grass, bare, built-up, pavement, beach),
//   - the 1941 land-use polygons of research/geography.json (towns and bases, cane, pineapple, kiawe scrub, wetland,
//     things that did not exist in 1941),
//   - a rainfall proxy (elevation + trade-wind exposure: windward wet forest, leeward dry kiawe),
//   - distance to the sea (coconut and ironwood shores),
// plus "authored" plantings derived from data/installations.json (yard trees and hedges round houses, palms and shrubs
// along barracks and hospital wards, the groves and avenues the research names).  Every instance is checked against
// water, building footprints, aprons, runway clear zones, parking rows, dry docks, quays, roads, railways and radar sites.
//
// Instance record (STRIDE floats, positions relative to the cell origin so float32 stays exact):
//   0 x   1 y   2 z   3 height (m)
//   4 rotation (rad)   5 seed 0..1   6 kind (+0.5 = tint toward the terrain colour allowed)   7 width multiplier
//   8 near range (m; full 3D model inside it, 0 = card only)   9 far range (m; nothing beyond)   10 dh/dx   11 dh/dz
import { toWorld, RECT_ISLAND, DEG } from '../../core/geo.js';

export const CELL = 192;            // m: side of one generation cell
export const STRIDE = 12;
export const NEAR_MAX = 250;        // m: longest full-model range
export const FAR_MAX = 2400;        // m: longest card range (isolated trees; members of dense stands stop much sooner)
export const DETAIL_MAX = 440;      // m: longest range of tier-1 instances (close-set forest trees, shrubs, scrub, cane, banana)

export const KIND = { COCONUT: 0, ROYAL: 1, MONKEYPOD: 2, BANYAN: 3, KIAWE: 4, IRONWOOD: 5, FOREST: 6, SHRUB: 7, BANANA: 8, CANE: 9, SCRUB: 10, EUCALYPT: 11 };
/** per kind: model group (-1 = card only), variant inside the group, height range (m), width multiplier range, clearance from
 *  walls (m), cr = crown radius (or card half-width) / height, cb = crown bottom / height (both at width multiplier 1) */
export const KINDS = [
  { id: 'coconut',   group: 0, variant: 0, h: [11, 21],  w: [0.9, 1.1],  clear: 2.2, cr: 0.40, cb: 0.78 },
  { id: 'royal',     group: 0, variant: 1, h: [13, 22],  w: [0.9, 1.05], clear: 2.2, cr: 0.27, cb: 0.82 },
  { id: 'monkeypod', group: 1, variant: 0, h: [11, 17],  w: [0.85, 1.2], clear: 6.5, cr: 0.95, cb: 0.45 },
  { id: 'banyan',    group: 1, variant: 1, h: [13, 19],  w: [0.9, 1.2],  clear: 7.5, cr: 0.78, cb: 0.30 },
  { id: 'kiawe',     group: 2, variant: 0, h: [4.2, 8.5], w: [0.75, 1.1], clear: 3.2, cr: 1.10, cb: 0.45 },
  { id: 'ironwood',  group: 3, variant: 0, h: [14, 25],  w: [0.85, 1.15], clear: 3.0, cr: 0.22, cb: 0.25 },
  { id: 'forest',    group: 4, variant: 0, h: [8, 17],   w: [0.85, 1.25], clear: 4.0, cr: 0.42, cb: 0.45 },
  { id: 'shrub',     group: -1, variant: 0, h: [1.2, 2.4], w: [0.9, 1.3], clear: 1.0, cr: 0.75, cb: 0.0 },
  { id: 'banana',    group: -1, variant: 0, h: [2.8, 4.4], w: [0.9, 1.2], clear: 1.6, cr: 0.55, cb: 0.2 },
  { id: 'cane',      group: -1, variant: 0, h: [3.0, 4.2], w: [0.9, 1.3], clear: 1.5, cr: 0.89, cb: 0.0 },
  { id: 'scrub',     group: -1, variant: 0, h: [1.6, 3.4], w: [0.9, 1.4], clear: 1.2, cr: 0.65, cb: 0.0 },
  { id: 'eucalypt',  group: 4, variant: 1, h: [18, 28],  w: [0.8, 1.0],  clear: 3.5, cr: 0.20, cb: 0.50 },
];

// mask bits (64 m raster over RECT_ISLAND)
const M_BUILT = 1, M_CANE = 2, M_PINE = 4, M_SCRUB = 8, M_FOREST = 16, M_WET = 32, M_GONE = 64;
const MW = 1280, MH = 1024, MPX = 64;
const WW = 256, WH = 205;

// Trade wind 7 December 1941: from about 040 deg (research/environment.md).  Unit vector the air moves TOWARD.
const WIND_TO = [Math.sin(220 * DEG), -Math.cos(220 * DEG)];

/** deterministic integer hash -> [0,1) */
export function hash(a, b = 0, c = 0) {
  let h = (Math.imul(a | 0, 374761393) + Math.imul(b | 0, 668265263) + Math.imul(c | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1103515245); h ^= h >>> 16;
  h = Math.imul(h, 2246822519); h ^= h >>> 13;
  return (h >>> 0) / 4294967296;
}
const sat = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a, b, t) => a + (b - a) * t;

// ---- the terrain's cane blocks (terrain/groundshader.js), emulated in float32 so the standing cane keeps off the haul
// roads the terrain paints and leaves its cut blocks bare.  phHash12 / phNoise2 of src/core/noise.js.
const f32 = Math.fround;
const fr32 = (v) => f32(v - Math.floor(v));
function phHash12(px, py) {
  const x0 = fr32(f32(px * f32(0.1031))), y0 = fr32(f32(py * f32(0.1031))), z0 = x0;
  const d = f32(f32(f32(x0 * f32(y0 + f32(33.33))) + f32(y0 * f32(z0 + f32(33.33)))) + f32(z0 * f32(x0 + f32(33.33))));
  const x = f32(x0 + d), y = f32(y0 + d), z = f32(z0 + d);
  return fr32(f32(f32(x + y) * z));
}
function phNoise2(px, py) {
  const ix = Math.floor(px), iy = Math.floor(py), fx = px - ix, fy = py - iy;
  const ux = fx * fx * fx * (fx * (fx * 6 - 15) + 10), uy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
  const a = phHash12(ix, iy), b = phHash12(ix + 1, iy), c = phHash12(ix, iy + 1), d = phHash12(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}
/** the terrain's cane block at (x, z): tone (< 0.13 = cut to bare soil) and distance (m) to the block's haul-road edge line */
export function caneBlockAt(x, z) {
  const n = phNoise2(x / 1300, z / 1300) * 260;
  const cx = (0.94 * x - 0.342 * z + n) / 330, cz = (0.342 * x + 0.94 * z + n) / 250;
  const ix = Math.floor(cx), iz = Math.floor(cz), fx = cx - ix, fz = cz - iz;
  return { tone: phHash12(ix, iz), edge: Math.min(Math.min(fx, 1 - fx) * 330, Math.min(fz, 1 - fz) * 250) };
}

// ---- species tables: [kind, weight] -------------------------------------------------------------------------
const K = KIND;
const T = {
  kiawe:     [[K.KIAWE, 1]],
  dryMix:    [[K.KIAWE, 0.86], [K.MONKEYPOD, 0.04], [K.FOREST, 0.1]],
  mesic:     [[K.FOREST, 0.55], [K.KIAWE, 0.2], [K.MONKEYPOD, 0.1], [K.IRONWOOD, 0.07], [K.EUCALYPT, 0.08]],
  wet:       [[K.FOREST, 0.93], [K.EUCALYPT, 0.04], [K.IRONWOOD, 0.03]],
  mesicWood: [[K.FOREST, 0.72], [K.MONKEYPOD, 0.06], [K.KIAWE, 0.14], [K.EUCALYPT, 0.08]],
  wetWood:   [[K.FOREST, 0.96], [K.EUCALYPT, 0.04]],
  town:      [[K.MONKEYPOD, 0.24], [K.COCONUT, 0.2], [K.FOREST, 0.27], [K.ROYAL, 0.06], [K.BANYAN, 0.04], [K.KIAWE, 0.1], [K.IRONWOOD, 0.05], [K.EUCALYPT, 0.04]],
  townWet:   [[K.FOREST, 0.42], [K.COCONUT, 0.24], [K.MONKEYPOD, 0.2], [K.BANYAN, 0.04], [K.ROYAL, 0.04], [K.IRONWOOD, 0.06]],
  waikiki:   [[K.COCONUT, 0.62], [K.MONKEYPOD, 0.12], [K.FOREST, 0.14], [K.BANYAN, 0.04], [K.ROYAL, 0.05], [K.KIAWE, 0.03]],
  garrison:  [[K.EUCALYPT, 0.26], [K.MONKEYPOD, 0.22], [K.IRONWOOD, 0.14], [K.FOREST, 0.22], [K.ROYAL, 0.1], [K.BANYAN, 0.03], [K.COCONUT, 0.03]],
  navy:      [[K.COCONUT, 0.4], [K.MONKEYPOD, 0.22], [K.ROYAL, 0.1], [K.FOREST, 0.14], [K.BANYAN, 0.06], [K.KIAWE, 0.08]],
  newBase:   [[K.COCONUT, 0.45], [K.ROYAL, 0.2], [K.MONKEYPOD, 0.15], [K.KIAWE, 0.2]],
  kiaweBase: [[K.KIAWE, 0.7], [K.COCONUT, 0.2], [K.IRONWOOD, 0.1]],
  windBase:  [[K.IRONWOOD, 0.55], [K.COCONUT, 0.3], [K.KIAWE, 0.15]],
  shoreWind: [[K.IRONWOOD, 0.56], [K.COCONUT, 0.3], [K.KIAWE, 0.14]],
  shoreLee:  [[K.KIAWE, 0.7], [K.COCONUT, 0.3]],
  palms:     [[K.COCONUT, 0.92], [K.ROYAL, 0.08]],
  palmGrove: [[K.COCONUT, 0.78], [K.MONKEYPOD, 0.1], [K.FOREST, 0.12]],
  ironwood:  [[K.IRONWOOD, 0.85], [K.EUCALYPT, 0.15]],
};
function pick(tbl, u) { let a = 0; for (let i = 0; i < tbl.length; i++) { a += tbl[i][1]; if (u < a) return tbl[i][0]; } return tbl[tbl.length - 1][0]; }

// Per installation site: what grows there.  mode 'base' = an airfield / yard (open ground stays open: only authored
// plantings and existing woods), 'town' = scattered street and garden trees on built-up land.  `age` scales tree
// heights (Hickam and Kaneohe were new in 1941: young plantings).   All of it is interpolated (see README).
// `woods` scales the woods the present-day raster shows inside the base (Hickam and Kaneohe: today's mature stands were
// saplings in 1941), `avenue` is the species table of the street trees (default: the yard table).
const SITE = {
  ford:     { mode: 'base', age: 0.92, tbl: T.navy, yard: T.navy },
  yard:     { mode: 'base', age: 0.95, tbl: T.navy, yard: T.navy },
  subbase:  { mode: 'base', age: 0.9, tbl: T.navy, yard: T.palms },
  hickam:   { mode: 'base', age: 0.5, tbl: T.newBase, yard: T.newBase, woods: 0.12, avenue: [[K.COCONUT, 0.62], [K.ROYAL, 0.38]] },
  wheeler:  { mode: 'town', age: 1.0, tbl: T.garrison, yard: T.garrison, lush: 0.55 },
  kaneohe:  { mode: 'base', age: 0.5, tbl: T.newBase, yard: T.newBase, woods: 0.2, avenue: [[K.COCONUT, 0.7], [K.ROYAL, 0.3]] },
  ewa:      { mode: 'base', age: 0.7, tbl: T.kiaweBase, yard: T.kiaweBase },
  bellows:  { mode: 'base', age: 0.85, tbl: T.windBase, yard: T.windBase },
  haleiwa:  { mode: 'base', age: 0.9, tbl: T.windBase, yard: T.windBase },
  honolulu: { mode: 'town', age: 1.0, tbl: T.town, yard: T.town, lush: 1 },
  waikiki:  { mode: 'town', age: 1.0, tbl: T.waikiki, yard: T.waikiki, lush: 1.1 },
  shafter:  { mode: 'town', age: 1.0, tbl: T.garrison, yard: T.garrison, lush: 0.8 },
};

// Groves and plantings the research names (research/geography.json "character.vegetation" + landmark descriptions).
// Positions are the research landmarks; extents, densities and species shares are interpolated.
const GROVES = [
  { id: 'pearl_city_peninsula', x: -1141, z: -1439, r: 950, rho: 620, tbl: T.palmGrove, basis: 'research: beach houses, palms, a yacht club' },
  { id: 'fort_kamehameha', x: 207, z: 4927, r: 700, rx: 1500, hdg: 95, rho: 520, tbl: T.palms, basis: 'research: coconut palms on the Fort Kamehameha shore' },
  { id: 'haleiwa', x: -15371, z: -24680, r: 700, rho: 520, tbl: T.shoreWind, basis: 'research: coconut palms at Haleiwa' },
  // woodsOnly: only the species of the woods change (the open ground stays open)
  { id: 'haleiwa_field_strand', x: -14624, z: -26407, r: 1100, rho: 1400, woodsOnly: true, tbl: T.shoreWind, basis: 'interpolated: the strand round the "grass strip behind the beach" (ironwood, coconut, kiawe of the north shore) instead of today\'s forest class' },
  { id: 'fort_derussy', x: 13016, z: 9245, r: 330, rho: 700, tbl: T.palms, basis: 'research: lawns and palms' },
  { id: 'royal_hawaiian', x: 13566, z: 9699, r: 150, rho: 2600, tbl: T.palms, basis: 'research: hotel in a coconut grove' },
  { id: 'moana', x: 13846, z: 9799, r: 110, rho: 1500, tbl: T.palms, basis: 'research: Waikiki coconut palms' },
  { id: 'iolani_grounds', x: 10496, z: 6444, r: 130, rho: 900, tbl: [[K.MONKEYPOD, 0.4], [K.BANYAN, 0.25], [K.ROYAL, 0.25], [K.COCONUT, 0.1]], basis: 'interpolated: palace grounds' },
  { id: 'naval_hospital_lawns', x: -695, z: 1827, r: 230, rho: 520, tbl: [[K.MONKEYPOD, 0.4], [K.COCONUT, 0.35], [K.BANYAN, 0.1], [K.ROYAL, 0.15]], basis: 'research: ward buildings among lawns and trees' },
  { id: 'ford_nob_hill', x: 871, z: -166, r: 240, rho: 600, tbl: [[K.MONKEYPOD, 0.45], [K.BANYAN, 0.12], [K.COCONUT, 0.3], [K.FOREST, 0.13]], basis: 'research: bungalows with lawns and big shade trees' },
];

/** polygon scan fill into a bit mask raster over RECT_ISLAND */
function fillPoly(mask, pts, bit, clear = false) {
  const n = pts.length; if (n < 3) return;
  let z0 = Infinity, z1 = -Infinity;
  for (const p of pts) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
  const j0 = Math.max(0, Math.floor((z0 - RECT_ISLAND.z0) / MPX)), j1 = Math.min(MH - 1, Math.ceil((z1 - RECT_ISLAND.z0) / MPX));
  const xs = [];
  for (let j = j0; j <= j1; j++) {
    const z = RECT_ISLAND.z0 + (j + 0.5) * MPX; xs.length = 0;
    for (let a = 0, b = n - 1; a < n; b = a++) {
      const za = pts[a][1], zb = pts[b][1];
      if ((za <= z) !== (zb <= z)) xs.push(pts[a][0] + (z - za) / (zb - za) * (pts[b][0] - pts[a][0]));
    }
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const i0 = Math.max(0, Math.ceil((xs[k] - RECT_ISLAND.x0) / MPX - 0.5)), i1 = Math.min(MW - 1, Math.floor((xs[k + 1] - RECT_ISLAND.x0) / MPX - 0.5));
      for (let i = i0; i <= i1; i++) { if (clear) mask[j * MW + i] &= ~bit; else mask[j * MW + i] |= bit; }
    }
  }
}
function fillDisc(mask, x, z, r, bit) {
  const j0 = Math.max(0, Math.floor((z - r - RECT_ISLAND.z0) / MPX)), j1 = Math.min(MH - 1, Math.ceil((z + r - RECT_ISLAND.z0) / MPX));
  const i0 = Math.max(0, Math.floor((x - r - RECT_ISLAND.x0) / MPX)), i1 = Math.min(MW - 1, Math.ceil((x + r - RECT_ISLAND.x0) / MPX));
  for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
    const dx = RECT_ISLAND.x0 + (i + 0.5) * MPX - x, dz = RECT_ISLAND.z0 + (j + 0.5) * MPX - z;
    if (dx * dx + dz * dz <= r * r) mask[j * MW + i] |= bit;
  }
}

/**
 * @param {object} env
 * @param {object} env.height        app.height (at, isWater)
 * @param {object} [env.classRasters] { island: { data, w, h, rect }, harbor: { data, w, h, rect } } land classes (terrain_meta.json)
 * @param {function} [env.classAt]   fallback (x, z) -> class when no rasters are given
 * @param {object} [env.geography]   research/geography.json
 * @param {object} [env.installations] data/installations.json
 * @param {object} [env.radar]       data/radar.json
 * @param {object} [env.vignettes]   data/vignettes.json
 * @param {object} [env.ground]      data/ground.json
 * @param {object} [env.ground41]    the terrain's 1941 ground plan (terrain/layout41.js: shapes, streets, roads)
 * @param {boolean} [env.minimal]    low tier: palms and big trees near bases and towns only
 */
export function createField(env) {
  const Hf = env.height, minimal = !!env.minimal;
  const geoData = env.geography || {}, ins = env.installations || {};
  const stats = { maskMs: 0, authored: 0, authoredRejected: 0, shapes: 0, cells: 0, instances: 0, genMs: 0, genMaxMs: 0 };
  const now = () => (typeof performance !== 'undefined' ? performance.now() : 0);   // statistics only - never affects output
  const tInit = now();

  // ---- land classes --------------------------------------------------------------------------------------------
  const CR = env.classRasters || null;
  const har = CR && CR.harbor, isl = CR && CR.island;
  const classAt = CR ? (x, z) => {
    if (har) {
      const r = har.rect, i = Math.floor((x - r.x0) / (r.x1 - r.x0) * har.w), j = Math.floor((z - r.z0) / (r.z1 - r.z0) * har.h);
      if (i >= 0 && j >= 0 && i < har.w && j < har.h) return har.data[j * har.w + i];
    }
    if (isl) {
      const r = isl.rect, i = Math.floor((x - r.x0) / (r.x1 - r.x0) * isl.w), j = Math.floor((z - r.z0) / (r.z1 - r.z0) * isl.h);
      if (i >= 0 && j >= 0 && i < isl.w && j < isl.h) return isl.data[j * isl.w + i];
    }
    return 0;
  } : (env.classAt || ((x, z) => (Hf.isWater(x, z) ? 0 : 4)));

  // ---- 1941 land-use mask --------------------------------------------------------------------------------------
  const mask = new Uint8Array(MW * MH);
  const toXZ = (poly) => poly.map(([lat, lon]) => { const w = toWorld(lat, lon); return [w.x, w.z]; });
  const BIT = { urban_1941: M_BUILT, military: M_BUILT, sugar_cane: M_CANE, pineapple: M_PINE, dry_scrub: M_SCRUB, forest: M_FOREST, wetland: M_WET, fishpond: M_WET, reef: M_WET };
  for (const a of geoData.areas || []) {
    const bit = BIT[a.kind] || (a.id === 'salt_lake_1941' ? M_WET : 0);
    if (bit && a.polygon && a.polygon.length >= 3) fillPoly(mask, toXZ(a.polygon), bit);
  }
  for (const l of geoData.landmarks || []) {
    const r = l.kind === 'town' ? 900 : (l.kind === 'barracks' || l.kind === 'fort' || l.kind === 'mill') ? 450 : 0;
    if (!r || l.lat == null) continue;
    const w = toWorld(l.lat, l.lon); fillDisc(mask, w.x, w.z, r, M_BUILT);
  }
  for (const n of geoData.notIn1941 || []) {
    if (n.action !== 'remove' || !n.polygon || n.polygon.length < 3) continue;
    const p = toXZ(n.polygon); fillPoly(mask, p, M_GONE); fillPoly(mask, p, M_BUILT, true);
  }
  const maskAt = (x, z) => {
    const i = Math.floor((x - RECT_ISLAND.x0) / MPX), j = Math.floor((z - RECT_ISLAND.z0) / MPX);
    return (i < 0 || j < 0 || i >= MW || j >= MH) ? 0 : mask[j * MW + i];
  };

  // ---- rainfall proxy (0 dry leeward lowland .. 1 wet windward forest), 320 m raster --------------------------------
  const wetR = new Float32Array(WW * WH);
  {
    const dx = (RECT_ISLAND.x1 - RECT_ISLAND.x0) / WW, dz = (RECT_ISLAND.z1 - RECT_ISLAND.z0) / WH;
    const E = new Float32Array(WW * WH);
    for (let j = 0; j < WH; j++) for (let i = 0; i < WW; i++) E[j * WW + i] = Math.max(0, Hf.at(RECT_ISLAND.x0 + (i + 0.5) * dx, RECT_ISLAND.z0 + (j + 0.5) * dz));
    const sx = WIND_TO[0] > 0 ? 1 : -1, sz = WIND_TO[1] > 0 ? 1 : -1;   // diagonal marching step (the wind blows within 5 deg of the raster diagonal)
    for (let j = 0; j < WH; j++) for (let i = 0; i < WW; i++) {
      const e = E[j * WW + i];
      let leeFar = 0, leeNear = 0, wb = 0;
      for (let k = 1; k <= 50; k++) {                     // upwind (toward the north-east): mountains there cast a rain shadow
        const ii = i - sx * k, jj = j - sz * k; if (ii < 0 || jj < 0 || ii >= WW || jj >= WH) break;
        const d = E[jj * WW + ii] - e; if (d > leeFar) leeFar = d; if (k <= 9 && d > leeNear) leeNear = d;
      }
      for (let k = 1; k <= 26; k++) {                     // downwind: a barrier there forces the air to rise over this spot
        const ii = i + sx * k, jj = j + sz * k; if (ii < 0 || jj < 0 || ii >= WW || jj >= WH) break;
        const d = (E[jj * WW + ii] - e) * (1 - k / 30); if (d > wb) wb = d;
      }
      wetR[j * WW + i] = sat(0.25 + 0.45 * sat(e / 700) + 0.45 * sat(wb / 500) - 0.25 * sat(leeFar / 600) * (1 - sat(e / 400)) + 0.3 * sat(leeNear / 400));
    }
  }
  const wetAt = (x, z) => {
    const fx = (x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * WW - 0.5, fz = (z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * WH - 0.5;
    const i0 = Math.max(0, Math.min(WW - 2, Math.floor(fx))), j0 = Math.max(0, Math.min(WH - 2, Math.floor(fz)));
    const u = sat(fx - i0), v = sat(fz - j0), o = j0 * WW + i0;
    return lerp(lerp(wetR[o], wetR[o + 1], u), lerp(wetR[o + WW], wetR[o + WW + 1], u), v);
  };
  stats.maskMs = now() - tInit;

  // ---- exclusion shapes in a 64 m spatial hash -------------------------------------------------------------------
  // shape: [type, a, b, c, d, e, f, margin, padScale, extScale]   type 0 rect (cx, cz, ax, az, halfL, halfW), 1 disc (x, z, r),
  //        2 capsule (x1, z1, x2, z2, r), 3 convex quad (index into quads), 4 polygon (index into quads).
  // A plant is blocked when its trunk lies within  margin + padScale * pad + extScale * ext  of the shape, where pad is
  // its wall clearance and ext its visible extent (crown radius of a tree, card half-width + 2 m of cane): paved
  // surfaces, roads, streets, runways and berths count the whole crown, walls only the trunk clearance.
  const GX = 64, grid = new Map(), quads = [];
  const gkey = (i, j) => (i + 4096) * 8192 + (j + 4096);
  function addShape(s, x0, z0, x1, z1) {
    if (s.length < 10) s.push(0);
    const pad = s[7] + (s[9] > 0 ? 34 : 14);
    for (let j = Math.floor((z0 - pad) / GX); j <= Math.floor((z1 + pad) / GX); j++) for (let i = Math.floor((x0 - pad) / GX); i <= Math.floor((x1 + pad) / GX); i++) {
      const k = gkey(i, j); let a = grid.get(k); if (!a) grid.set(k, (a = [])); a.push(s);
    }
    stats.shapes++;
  }
  const addRect = (x, z, L, W, hdg, margin, ps = 1, es = 0) => {
    const ax = Math.sin(hdg * DEG), az = -Math.cos(hdg * DEG), r = Math.hypot(L, W) / 2;
    addShape([0, x, z, ax, az, L / 2, W / 2, margin, ps, es], x - r, z - r, x + r, z + r);
  };
  const addDisc = (x, z, r, margin = 0, ps = 0, es = 0) => addShape([1, x, z, r, 0, 0, 0, margin, ps, es], x - r, z - r, x + r, z + r);
  const addCapsule = (x1, z1, x2, z2, r, margin = 0, ps = 0.4, es = 0) => {
    // long segments are cut up so that each piece lands in few grid cells
    const len = Math.hypot(x2 - x1, z2 - z1), n = Math.max(1, Math.ceil(len / 96));
    for (let i = 0; i < n; i++) {
      const a = i / n, b = (i + 1) / n, ax = lerp(x1, x2, a), az = lerp(z1, z2, a), bx = lerp(x1, x2, b), bz = lerp(z1, z2, b);
      addShape([2, ax, az, bx, bz, r, 0, margin, ps, es], Math.min(ax, bx) - r, Math.min(az, bz) - r, Math.max(ax, bx) + r, Math.max(az, bz) + r);
    }
  };
  const SKIP_TYPES = new Set(['apron', 'runway', 'field']);
  const objById = new Map();
  for (const o of ins.objects || []) {
    objById.set(o.id, o);
    if (SKIP_TYPES.has(o.type) || !(o.L > 0) || !(o.W > 0)) continue;
    const small = o.type === 'flag' || o.type === 'vehicle';
    addRect(o.x, o.z, o.L, o.W, o.h || 0, small ? 1.5 : o.type === 'tank' ? 6 : o.type === 'tent' ? 1.5 : 0.6, small ? 0.3 : 1);
  }
  for (const a of ins.aprons || []) {
    const P = a.polygon; if (!P || P.length < 3) continue;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, area = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); area += p[0] * q[1] - q[0] * p[1]; }
    quads.push({ P, sign: area >= 0 ? 1 : -1 });
    addShape([3, quads.length - 1, 0, 0, 0, 0, 0, 3, 0, 1], x0, z0, x1, z1);
  }
  for (const r of ins.runways || []) {
    // the flight strip: the runway plus a clear zone either side and beyond the ends
    const L = Math.hypot(r.x2 - r.x1, r.z2 - r.z1), clear = r.surface === 'grass' ? 70 : 55;
    addRect((r.x1 + r.x2) / 2, (r.z1 + r.z2) / 2, L + 260, (r.width || 40) + 2 * clear, r.headingDeg != null ? r.headingDeg : Math.atan2(r.x2 - r.x1, -(r.z2 - r.z1)) / DEG, 0, 0.3, 0.6);
  }
  for (const p of ins.parkingRows || []) { if (!p.afloat) addRect(p.x, p.z, (p.length || (p.count - 1) * p.spacing) + 46, 48, p.headingDeg || 0, 3, 0, 1); }
  for (const d of ins.dryDocks || []) addRect(d.x, d.z, d.length + 36, d.width + 36, d.headingDeg || 0, 4, 0, 1);
  for (const q of ins.quays || []) addDisc(q.x, q.z, 16, 0, 0, 1);
  // ships at their berths (data/ships.json): no crown hangs over a deck from the quay or the dock side
  for (const sh of (env.ships && env.ships.ships) || []) {
    if (sh.x == null || !(sh.length > 0) || Math.abs(sh.x) > 12000 || sh.z < -9000 || sh.z > 14000) continue;
    addRect(sh.x, sh.z, sh.length + 8, (sh.beam || 10) + 8, sh.headingDeg || 0, 1, 0, 1);
  }
  for (const s of (env.radar && env.radar.stations) || []) {
    if (s.lat == null) continue;
    const w = toWorld(s.lat, s.lon), o = s.siteOffsetM || {};
    addDisc(w.x + (o.east || 0), w.z + (o.south || 0), 58, 0, 0, 1);
  }
  // people: every place a vignette's crowd stands, gathers or runs to (data/vignettes.json directives) and the ambient
  // town crowds; positions are resolved the way the people system does (objects, places, aprons, parking rows).
  const keep = [];      // [x, z, r] kept clear for people and guns (reported by `keepClear`)
  {
    const placeById = new Map((ins.places || []).map((p) => [p.id, p])), apronById = new Map((ins.aprons || []).map((p) => [p.id, p]));
    const rowsOf = new Map(); for (const p of ins.parkingRows || []) { if (!rowsOf.has(p.base)) rowsOf.set(p.base, []); rowsOf.get(p.base).push(p); }
    const resolve = (at, anchor) => {
      if (!at || typeof at !== 'object') return null;
      let x = null, z = null;
      if (at.anchor && anchor) { x = anchor[0]; z = anchor[1]; }
      else if (at.obj) { const o = objById.get(at.obj); if (o) { x = o.x; z = o.z; } }
      else if (at.place) { const p = placeById.get(at.place); if (p) { x = p.x; z = p.z; } }
      else if (at.apron) {
        const a = apronById.get(at.apron), P = a && a.polygon;
        if (P && P.length >= 4) { const u = at.u != null ? at.u : 0.5, v = at.v != null ? at.v : 0.5; x = P[0][0] + (P[1][0] - P[0][0]) * u + (P[3][0] - P[0][0]) * v; z = P[0][1] + (P[1][1] - P[0][1]) * u + (P[3][1] - P[0][1]) * v; }
      } else if (at.row) { const R = rowsOf.get(at.row); if (R && R.length) { x = 0; z = 0; for (const p of R) { x += p.x / R.length; z += p.z / R.length; } } }
      if (x == null) return null;
      return [x + (at.dx || 0), z + (at.dz || 0)];
    };
    const clear = (p, r) => { if (!p) return; const rr = Math.min(80, Math.max(6, r)); keep.push([p[0], p[1], rr]); addDisc(p[0], p[1], rr, 0, 0, 0.5); };
    for (const v of (env.vignettes && env.vignettes.vignettes) || []) {
      if (!v.anchor || v.anchor.x == null) continue;
      const world = v.frame && v.frame.world, anchor = [v.anchor.x, v.anchor.z];
      if (!world) { addDisc(anchor[0], anchor[1], 7); continue; }      // on a ship: only the anchor (it may lie ashore)
      clear(anchor, Math.min(v.radius || 25, 30));
      for (const d of v.directives || []) {
        clear(resolve(d.at, anchor), (d.r || 8) + 4);
        if (d.gen === 'gun') clear(resolve(d.at, anchor), 9);
        if (d.a) clear(resolve(d.a, anchor), 10);
        if (d.b) clear(resolve(d.b, anchor), 10);
        if (d.arriveFrom) clear(resolve(d.arriveFrom, anchor), 6);
        for (const st of d.steps || []) if (st && st.go && !st.go.away) clear(resolve(st.go, anchor), (st.r || 8) + 4);
      }
    }
    const amb = env.vignettes && env.vignettes.ambient;
    for (const h of (amb && amb.honolulu) || []) { const p = resolve({ place: h.place, dx: h.dx, dz: h.dz }, null) || resolve({ place: h.place === 'honolulu' ? 'honolulu_city' : h.place, dx: h.dx, dz: h.dz }, null); clear(p, 64); }
  }
  // ground anti-aircraft: small clusters whole, wide ones at their centre (the plan's own gun sites are added at run time
  // through addKeepClear, see index.js)
  for (const c of (env.ground && env.ground.aa && env.ground.aa.clusters) || []) {
    if (c.x == null) continue;
    const r = (c.r || 0) <= 40 ? (c.r || 0) + 8 : (c.r || 0) * 0.3 + 5;
    keep.push([c.x, c.z, r]); addDisc(c.x, c.z, r, 0, 0, 0.5);
  }
  // The terrain's 1941 ground plan (terrain/layout41.js: paved skirts and hardstands, base streets, the roads as drawn),
  // when the terrain system provides it; otherwise the research road paths as they are.
  const G41 = env.ground41 || null;
  const addPoly = (P, margin, ps, es = 0) => {
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const p of P) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    quads.push({ P, sign: 1 });
    addShape([4, quads.length - 1, 0, 0, 0, 0, 0, margin, ps, es], x0, z0, x1, z1);
  };
  const ROAD_HALF = { highway_two_lane: 3.4, mountain_road: 2.6, plantation_road: 1.8, military_road: 2.6, local_road: 2.6, rail: 2.2 };
  const roads = [];
  if (G41 && Array.isArray(G41.roads) && G41.roads.length) {
    for (const r of G41.roads) {
      // exact drawn half-width (the railway: bed plus ballast shoulder) + 0.6 m; the plant's crown / card on top
      const P = r.pts || [], rail = r.kind === 'rail' || r.k === 2, hw = rail ? 2.4 : (r.width || 5) / 2;
      for (let i = 0; i + 1 < P.length; i++) addCapsule(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], hw, 0.6, 0, 1);
      if (!rail && P.length > 1) roads.push({ P, hw, id: r.id });
    }
  } else for (const r of geoData.roads || []) {
    const P = toXZ(r.path || []), hw = ROAD_HALF[r.kind] || 2.6;
    for (let i = 0; i + 1 < P.length; i++) addCapsule(P[i][0], P[i][1], P[i + 1][0], P[i + 1][1], hw + 1.5, 0.6, 0, 1);
    if (r.kind !== 'rail' && P.length > 1) roads.push({ P, hw: hw + 1.5, id: r.id });
  }
  const streets = (G41 && Array.isArray(G41.streets)) ? G41.streets.filter((q) => q && q.a && q.b) : [];
  if (G41) {
    const SKIRT = new Set(['hangar', 'hangar2', 'saw', 'shed', 'block', 'hipblock', 'tower', 'tent', 'quad', 'house']);
    for (const q of G41.shapes || []) {
      const o = q.id ? objById.get(q.id) : null, skirt = !!(o && SKIRT.has(o.type));
      // a crown may shade a building's paved skirt, not an apron, runway, ramp, dock coping, berm or the yard paving
      if (q.circle) addDisc(q.circle.x, q.circle.z, q.circle.r, 1, 0, 1);
      else if (q.poly && q.poly.length >= 3) addPoly(q.poly, 0.8, skirt ? 0.35 : 0, skirt ? 0.2 : 1);
    }
    for (const q of streets) addCapsule(q.a[0], q.a[1], q.b[0], q.b[1], (q.w || 6) / 2, 0.6, 0, 1);
  }

  /** true when a plant with wall clearance `pad` and visible extent `ext` (m) may not stand at (x, z) */
  function blockedAt(x, z, pad = 0, ext = 0) {
    const a = grid.get(gkey(Math.floor(x / GX), Math.floor(z / GX)));
    if (!a) return false;
    for (let n = 0; n < a.length; n++) {
      const s = a[n], m = s[7] + s[8] * pad + s[9] * ext;
      if (s[0] === 0) {
        const dx = x - s[1], dz = z - s[2], u = dx * s[3] + dz * s[4], v = -dx * s[4] + dz * s[3];
        if (Math.abs(u) <= s[5] + m && Math.abs(v) <= s[6] + m) return true;
      } else if (s[0] === 1) {
        const dx = x - s[1], dz = z - s[2], r = s[3] + m; if (dx * dx + dz * dz <= r * r) return true;
      } else if (s[0] === 2) {
        const ex = s[3] - s[1], ez = s[4] - s[2], dx = x - s[1], dz = z - s[2], l2 = ex * ex + ez * ez;
        let t = l2 > 0 ? (dx * ex + dz * ez) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t;
        const qx = dx - ex * t, qz = dz - ez * t, r = s[5] + m; if (qx * qx + qz * qz <= r * r) return true;
      } else if (s[0] === 4) {
        const P = quads[s[1]].P;
        const inP = (px, pz) => { let c = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const zi = P[i][1], zj = P[j][1]; if ((zi > pz) !== (zj > pz) && px < (P[j][0] - P[i][0]) * (pz - zi) / (zj - zi) + P[i][0]) c = !c; } return c; };
        if (inP(x, z)) return true;
        if (m > 0.3) {
          if (inP(x + m, z) || inP(x - m, z) || inP(x, z + m) || inP(x, z - m)) return true;
          const k = m * 0.7071; if (inP(x + k, z + k) || inP(x - k, z + k) || inP(x + k, z - k) || inP(x - k, z - k)) return true;
        }
      } else {
        const q = quads[s[1]], P = q.P; let inside = true;
        for (let i = 0; i < P.length && inside; i++) {
          const p = P[i], w = P[(i + 1) % P.length], ex = w[0] - p[0], ez = w[1] - p[1], l = Math.hypot(ex, ez) || 1;
          if (q.sign * (ex * (z - p[1]) - ez * (x - p[0])) / l < -m) inside = false;
        }
        if (inside) return true;
      }
    }
    return false;
  }
  /** keep further discs [[x, z, r], ...] clear of plants (gun sites of the battle plan); cells generated before must be dropped */
  function addKeepClear(discs) {
    let n = 0;
    for (const d of discs || []) { if (!d || !(d[2] > 0)) continue; keep.push([d[0], d[1], d[2]]); addDisc(d[0], d[1], d[2], 0, 0, 0.5); n++; }
    return n;
  }
  // places where 1941 had open pasture although today's raster shows woods: Opana ("pasture on a spur ... with an open
  // view north", research/geography.json).  Natural trees thin to `keep` inside r, back to normal over the outer quarter.
  const OPEN = [];
  for (const s of (env.radar && env.radar.stations) || []) {
    if (s.id !== 'opana' || s.lat == null) continue;
    const w = toWorld(s.lat, s.lon), o = s.siteOffsetM || {};
    OPEN.push({ id: 'opana_pasture', x: w.x + (o.east || 0), z: w.z + (o.south || 0) - 250, r: 900, keep: 0.05, basis: 'research: pasture with an open view north' });
  }
  const openAt = (x, z) => {
    let k = 1;
    for (const q of OPEN) { const d = Math.hypot(x - q.x, z - q.z) / q.r; if (d < 1) k = Math.min(k, lerp(q.keep, 1, sat((d - 0.72) / 0.28))); }
    return k;
  };

  // ---- sites and groves -------------------------------------------------------------------------------------------
  const sites = (ins.sites || []).map((s) => ({ id: s.id, x: s.x, z: s.z, r: s.radius, par: SITE[s.id] || SITE.honolulu }));
  function siteAt(x, z) {
    let best = null, bd = 1;
    for (let i = 0; i < sites.length; i++) { const s = sites[i], d = Math.hypot(x - s.x, z - s.z) / s.r; if (d < bd) { bd = d; best = s; } }
    return best;
  }
  const groves = GROVES.map((g) => ({ ...g, ax: Math.sin((g.hdg || 0) * DEG), az: -Math.cos((g.hdg || 0) * DEG) }));
  function groveAt(x, z) {
    for (let i = 0; i < groves.length; i++) {
      const g = groves[i], dx = x - g.x, dz = z - g.z;
      if (g.rx) { const u = dx * g.ax + dz * g.az, v = -dx * g.az + dz * g.ax; if ((u / g.rx) * (u / g.rx) + (v / g.r) * (v / g.r) <= 1) return g; }
      else if (dx * dx + dz * dz <= g.r * g.r) return g;
    }
    return null;
  }
  // Pearl Harbor's own shores were mud flat, fishpond and cane in 1941 (today's mangrove is modern): no shore belt there
  const inLochs = (x, z) => x > -8200 && x < 3600 && z > -4800 && z < 3300;

  // ---- one instance ---------------------------------------------------------------------------------------------
  const scratch = [];   // flat list of accepted instances of the cell being generated (global coordinates)
  /** validate + append.  rho (plants per km2 of the stand) thins the model / card ranges of dense stands. */
  function put(x, z, kind, u, opts) {
    const KI = KINDS[kind];
    if (Hf.isWater(x, z)) return false;
    const y = Hf.at(x, z);
    if (y < (KI.group >= 0 ? 1.0 : 0.75)) return false;
    // size first: the exclusions count the plant's visible extent (crown radius; card half-width + 2 m for cane)
    const u2 = hash(Math.round(x * 7.3), Math.round(z * 7.3), 911 + kind), u3 = hash(Math.round(x * 5.1), Math.round(z * 5.1), 1777);
    const age = opts.age || 1;
    let h = lerp(KI.h[0], KI.h[1], u2 * u2 * 0.55 + u2 * 0.45) * (opts.hMul || 1) * (KI.group >= 0 && KI.group !== 2 ? age : 1);
    if (opts.h) h = opts.h;
    const w = lerp(KI.w[0], KI.w[1], u3);
    const ext = KI.cr * h * w + (kind === K.CANE ? 2 : KI.group < 0 ? 0.5 : 0);
    if (blockedAt(x, z, opts.pad != null ? opts.pad : KI.clear, ext)) return false;
    // ground slope (for the steepness test and to tilt the ground shadow); cane stands on level fields: not sampled
    const e = 3, flat = kind === K.CANE;
    const sxp = flat ? 0 : (Hf.at(x + e, z) - Hf.at(x - e, z)) / (2 * e), szp = flat ? 0 : (Hf.at(x, z + e) - Hf.at(x, z - e)) / (2 * e);
    const slope = Math.hypot(sxp, szp);
    if (slope > (kind === K.FOREST ? 1.9 : 0.9)) return false;
    if (KI.group >= 0 && (Hf.isWater(x + 3, z) || Hf.isWater(x - 3, z) || Hf.isWater(x, z + 3) || Hf.isWater(x, z - 3))) return false;
    if (KI.group >= 0 && !opts.far) {
      // keep trunks apart (a palm must not come up through a monkeypod): 2.6 m, 8 m when either crown is a wide one
      // (tier-0 trees only: the close-set forest fill of tier 1 is meant to interlock)
      const big = KI.group === 1;
      for (let i = 0; i < scratch.length; i += STRIDE) {
        const ok = scratch[i + 6] | 0, og = KINDS[ok].group; if (og < 0) continue;
        const dx = scratch[i] - x, dz = scratch[i + 2] - z, sep = big || og === 1 ? 8 : 2.6;
        if (dx * dx + dz * dz < sep * sep) return false;
      }
    }
    let near = 0, far;
    const rho = opts.rho || 200;
    if (KI.group >= 0) {
      near = Math.min(NEAR_MAX, 1000 * Math.sqrt((opts.nearK || 45) / (rho * Math.PI)) / Math.sqrt(Math.max(1e-4, hash(Math.round(x * 3.7), Math.round(z * 3.7), 29))));
      far = opts.far || Math.min(FAR_MAX, 1000 * Math.sqrt(900 / (rho * Math.PI)) / Math.sqrt(Math.max(1e-4, u)));
      if (opts.far) near = Math.min(near, far - 50); else far = Math.max(far, near + 60);
    } else far = opts.far || 300;
    scratch.push(x, y - Math.min(0.35, slope * 0.6), z, h, opts.rot != null ? opts.rot : u3 * 6.2832, u2, kind + (opts.tint ? 0.5 : 0), w, near, far, sxp, szp);
    return true;
  }

  // ---- authored plantings from the installations -------------------------------------------------------------------
  // Derived once (cheap: about 1,200 objects) and binned by cell; validated like everything else.
  const authored = new Map();   // cell key -> [x, z, kind, pad, hMul, rot, far, age] * n
  const ckey = (cx, cz) => (cx + 2048) * 4096 + (cz + 2048);
  function author(x, z, kind, o = {}) {
    const k = ckey(Math.floor(x / CELL), Math.floor(z / CELL)); let a = authored.get(k); if (!a) authored.set(k, (a = []));
    a.push(x, z, kind, o.pad != null ? o.pad : -1, o.hMul || 1, o.rot != null ? o.rot : -1, o.far || 0, o.age || 1);
    stats.authored++;
  }
  const PLANT_KINDS = new Set(['barracks', 'hospital', 'hq', 'hotel', 'quarters', 'house']);
  for (const o of ins.objects || []) {
    if (minimal && hash(o.x | 0, o.z | 0, 5) > 0.6) continue;
    const S = SITE[o.site] || SITE.honolulu, hs = (o.x * 13.7 + o.z * 7.1) | 0;
    const ax = Math.sin((o.h || 0) * DEG), az = -Math.cos((o.h || 0) * DEG), bx = -az, bz = ax;   // along L, across W
    if (o.type === 'house') {
      // a yard tree, a few foundation shrubs / a hedge, now and then a banana clump behind the house
      const side = hash(hs, 1) < 0.5 ? 1 : -1;
      if (hash(hs, 2) < 0.8) {
        const d = o.W / 2 + 4 + hash(hs, 3) * 7, a = (hash(hs, 4) - 0.5) * o.L;
        author(o.x + bx * d * side + ax * a, o.z + bz * d * side + az * a, pick(S.yard, hash(hs, 5)), { age: S.age });
      }
      if (hash(hs, 6) < 0.3) {
        const d = o.W / 2 + 5 + hash(hs, 7) * 6, a = (hash(hs, 8) - 0.5) * o.L * 1.6;
        author(o.x - bx * d * side + ax * a, o.z - bz * d * side + az * a, pick(S.yard, hash(hs, 9)), { age: S.age });
      }
      if (!minimal) {
        const n = 2 + Math.floor(hash(hs, 10) * 3);
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) / n - 0.5) * o.L * 0.9, d = o.W / 2 + 1.1;
          if (hash(hs, 20 + i) < 0.75) author(o.x + bx * d * side + ax * a, o.z + bz * d * side + az * a, K.SHRUB, { pad: 0.3, rot: (o.h || 0) * DEG, far: 260 });
        }
        if (hash(hs, 11) < 0.16) author(o.x - bx * (o.W / 2 + 2.2) * side + ax * (o.L / 2 - 1), o.z - bz * (o.W / 2 + 2.2) * side + az * (o.L / 2 - 1), K.BANANA, { pad: 0.8, far: 320 });
      }
    } else if ((o.type === 'block' || o.type === 'hipblock' || o.type === 'quad') && (PLANT_KINDS.has(o.kind) || o.type === 'quad') && o.L >= 24) {
      // palms in a row along both long sides, shrubs against the walls, a shade tree off each end
      const sp = 15 + hash(hs, 1) * 5, n = Math.max(1, Math.floor(o.L / sp)), palm = hash(hs, 2) < 0.3 ? K.ROYAL : K.COCONUT;
      for (const side of [1, -1]) {
        for (let i = 0; i < n; i++) {
          const a = ((i + 0.5) / n - 0.5) * o.L, d = o.W / 2 + 6.5;
          if (hash(hs, 30 + i, side) < 0.72) author(o.x + bx * d * side + ax * a, o.z + bz * d * side + az * a, palm, { age: S.age, pad: 2 });
        }
        if (!minimal) {
          const ns = Math.floor(o.L / 4.5);
          for (let i = 0; i < ns; i++) {
            const a = ((i + 0.5) / ns - 0.5) * o.L, d = o.W / 2 + (G41 ? 4.8 : 1.2);
            if (hash(hs, 60 + i, side) < 0.5) author(o.x + bx * d * side + ax * a, o.z + bz * d * side + az * a, K.SHRUB, { pad: 0.35, rot: (o.h || 0) * DEG, far: 280 });
          }
        }
      }
      for (const end of [1, -1]) if (hash(hs, 90, end) < 0.45) author(o.x + ax * (o.L / 2 + 11) * end + bx * (hash(hs, 91, end) - 0.5) * o.W, o.z + az * (o.L / 2 + 11) * end + bz * (hash(hs, 91, end) - 0.5) * o.W, pick(S.yard, hash(hs, 92, end)), { age: S.age });
    }
  }
  // base streets (terrain ground plan): an avenue species per street, a tree every 18 m or so on both verges
  {
    const STREET_P = { hickam: 0.32, wheeler: 0.55, ford: 0.4, subbase: 0.35, yard: 0.12, kaneohe: 0.25, ewa: 0.22, bellows: 0.3, haleiwa: 0.3 };
    const AVENUE = new Set([K.COCONUT, K.ROYAL, K.MONKEYPOD, K.EUCALYPT, K.IRONWOOD, K.KIAWE]);
    streets.forEach((q, si) => {
      const S = SITE[q.site] || SITE.honolulu, p = (STREET_P[q.site] || 0.3) * (minimal ? 0.5 : 1);
      const len = Math.hypot(q.b[0] - q.a[0], q.b[1] - q.a[1]); if (len < 30) return;
      const ex = (q.b[0] - q.a[0]) / len, ez = (q.b[1] - q.a[1]) / len;
      let kind = K.COCONUT; for (let t = 0; t < 6; t++) { kind = pick(S.avenue || S.yard, hash(si, t, 301)); if (AVENUE.has(kind)) break; }
      // the verge: the crown of a full-grown tree of the street's species stays off the asphalt (see blockedAt)
      const KI = KINDS[kind], crown = KI.cr * KI.h[1] * KI.w[1] * (KI.group !== 2 ? S.age : 1);
      const sp = kind === K.MONKEYPOD ? 26 : 18, n = Math.floor(len / sp), off = (q.w || 6) / 2 + 0.8 + crown;
      for (let i = 0; i < n; i++) for (const side of [1, -1]) {
        if (hash(si, i * 2 + (side > 0 ? 1 : 0), 302) > p) continue;
        const u = (i + 0.5 + (hash(si, i, 303) - 0.5) * 0.2) * sp;
        author(q.a[0] + ex * u - ez * off * side, q.a[1] + ez * u + ex * off * side, kind, { age: S.age, pad: 2 });
      }
    });
  }
  // Fort Shafter: the royal palms of Palm Circle (research: "royal palms at Fort Shafter"); oval size interpolated
  {
    const s = (ins.sites || []).find((q) => q.id === 'shafter');
    if (s) {
      const hd = 40 * DEG, ax = Math.sin(hd), az = -Math.cos(hd), n = 46;
      for (let i = 0; i < n; i++) { const t = i / n * 6.2832, u = Math.cos(t) * 150, v = Math.sin(t) * 62; author(s.x + ax * u - az * v, s.z + az * u + ax * v, K.ROYAL, { pad: 1.6, hMul: 1.05 }); }
    }
  }
  // Iolani Palace: royal palms along the four drives (interpolated)
  for (const o of ins.objects || []) {
    if (!/iolani/i.test(o.id)) continue;
    for (let q = 0; q < 4; q++) {
      const hd = ((o.h || 0) + q * 90) * DEG, ax = Math.sin(hd), az = -Math.cos(hd);
      for (let i = 0; i < 6; i++) for (const s of [1, -1]) author(o.x + ax * (34 + i * 13) - az * 7 * s, o.z + az * (34 + i * 13) + ax * 7 * s, K.ROYAL, { pad: 1.6 });
    }
    break;
  }
  // Hickam parade ground (research/airfields.json: 300 x 120 m, long axis 120 deg, at the flagpole): a border of young palms
  {
    const f = (ins.objects || []).find((o) => o.id === 'hickam_flagpole');
    if (f) {
      const hd = 120 * DEG, ax = Math.sin(hd), az = -Math.cos(hd), L = 150, W = 60, sp = 18;
      for (let u = -L; u <= L; u += sp) for (const s of [1, -1]) author(f.x + ax * u - az * W * s, f.z + az * u + ax * W * s, (Math.round(u / sp) & 1) ? K.ROYAL : K.COCONUT, { pad: 2, age: 0.62 });
      for (let v = -W + sp; v < W; v += sp) for (const s of [1, -1]) author(f.x + ax * L * s - az * v, f.z + az * L * s + ax * v, K.COCONUT, { pad: 2, age: 0.62 });
    }
  }
  // roadside trees along the research highways where they cross fields and open country (sparse; none in towns)
  if (!minimal) {
    for (const r of roads) {
      let acc = 0, seq = 0;
      for (let i = 0; i + 1 < r.P.length; i++) {
        const [x1, z1] = r.P[i], [x2, z2] = r.P[i + 1], len = Math.hypot(x2 - x1, z2 - z1); if (len < 1) continue;
        const ex = (x2 - x1) / len, ez = (z2 - z1) / len;
        let s = -acc;
        while (true) {
          const step = 26 + hash(seq, i, 71) * 44; s += step; seq++;
          if (s > len) { acc = len - (s - step); break; }
          if (hash(seq, i, 72) > 0.42) continue;
          const wv0 = wetAt(x1 + ex * s, z1 + ez * s), u = hash(seq, i, 75), kind = wv0 < 0.24 ? pick(T.dryMix, u) : wv0 < 0.5 ? pick(T.mesic, u) : pick(T.wet, u);
          const KI = KINDS[kind], side = hash(seq, i, 73) < 0.5 ? 1 : -1, off = r.hw + 1 + KI.cr * KI.h[1] * KI.w[1] + hash(seq, i, 74) * 5, x = x1 + ex * s - ez * off * side, z = z1 + ez * s + ex * off * side;
          const m = maskAt(x, z); if (m & (M_BUILT | M_GONE | M_WET)) continue;
          if (openAt(x, z) < 0.5) continue;
          author(x, z, kind, { pad: 2 });
        }
      }
    }
  }

  // ---- per-cell generation ----------------------------------------------------------------------------------------
  const N0 = 20, G0 = CELL / N0;      // tier 0 (trees): 9.6 m jittered grid
  const N1 = 40, G1 = CELL / N1;      // tier 1 (close-set forest trees, shrubs, scrub, cane, banana): 4.8 m jittered grid
  const A0 = G0 * G0 / 1e6, A1 = G1 * G1 / 1e6;   // km2 per candidate
  const shoreGrid = new Uint8Array(14 * 14);

  /**
   * Instances of one cell.  tier 0 = trees (drawn out to FAR_MAX), tier 1 = close detail (out to DETAIL_MAX).
   * Returns a Float32Array of STRIDE-float records sorted by far range, longest first; x / z relative to the cell origin.
   */
  function generate(cx, cz, tier = 0) {
    const t0 = now();
    scratch.length = 0;
    const ox = cx * CELL, oz = cz * CELL;
    if (ox + CELL < RECT_ISLAND.x0 || ox > RECT_ISLAND.x1 || oz + CELL < RECT_ISLAND.z0 || oz > RECT_ISLAND.z1) return new Float32Array(0);
    // coarse water grid (24 m, 72 m border): tells whether the cell is all sea and which candidates stand on a shore
    let wetCount = 0;
    for (let j = 0; j < 14; j++) for (let i = 0; i < 14; i++) { const w = Hf.isWater(ox + (i - 3 + 0.5) * 24, oz + (j - 3 + 0.5) * 24) ? 1 : 0; shoreGrid[j * 14 + i] = w; wetCount += w; }
    if (wetCount === 196) { stats.cells++; return new Float32Array(0); }
    const hasWater = wetCount > 0;
    const nearSea = (x, z) => {
      if (!hasWater) return false;
      const i = Math.floor((x - ox) / 24) + 3, j = Math.floor((z - oz) / 24) + 3;
      for (let b = j - 2; b <= j + 2; b++) for (let a = i - 2; a <= i + 2; a++) if (a >= 0 && b >= 0 && a < 14 && b < 14 && shoreGrid[b * 14 + a]) return true;
      return false;
    };

    if (tier === 0) {
      const A = authored.get(ckey(cx, cz));
      if (A) for (let i = 0; i < A.length; i += 8) {
        const kind = A[i + 2];
        if (KINDS[kind].group < 0) continue;
        if (!put(A[i], A[i + 1], kind, 0.0001, { pad: A[i + 3] >= 0 ? A[i + 3] : undefined, hMul: A[i + 4], rot: A[i + 5] >= 0 ? A[i + 5] : undefined, age: A[i + 7], rho: 150 })) stats.authoredRejected++;
      }
      for (let j = 0; j < N0; j++) for (let i = 0; i < N0; i++) {
        const gi = cx * N0 + i, gj = cz * N0 + j;
        const x = ox + (i + 0.12 + 0.76 * hash(gi, gj, 1)) * G0, z = oz + (j + 0.12 + 0.76 * hash(gi, gj, 2)) * G0;
        const cls = classAt(x, z);
        if (cls <= 1 || cls === 7) continue;
        const u = hash(gi, gj, 3);
        // soften the straight edges of the rough land-use polygons
        const mk = maskAt(x + (hash(gi >> 2, gj >> 2, 4) - 0.5) * 90, z + (hash(gi >> 2, gj >> 2, 5) - 0.5) * 90);
        if (mk & (M_GONE | M_WET)) continue;
        let rho = 0, tbl = null, age = 1, tint = cls === 3 || cls === 4;
        const built = mk & M_BUILT, field = mk & (M_CANE | M_PINE);
        const grove = groveAt(x, z);
        if (grove && cls !== 5 && (!grove.woodsOnly || cls === 3)) { rho = grove.rho * (cls === 3 && !grove.woodsOnly ? 1.5 : 1); tbl = grove.tbl; }
        else if (built) {
          const s = siteAt(x, z), P = s ? s.par : SITE.honolulu;
          age = P.age;
          if (P.mode === 'base') { if (cls === 3) { rho = 700 * (P.woods != null ? P.woods : 1); tbl = P.tbl; } }
          else {
            const wv = wetAt(x, z); tbl = s ? P.tbl : (wv > 0.45 ? T.townWet : T.town);
            const lush = (P.lush || 1) * (0.7 + 0.9 * sat((wv - 0.1) / 0.5));
            rho = (cls === 6 ? 1050 : cls === 3 ? 2600 : cls === 4 ? 520 : cls === 2 ? 700 : 60) * lush;
            // the commercial waterfront (wharves, transit sheds) is bare
            if ((!s || s.id === 'honolulu') && cls >= 5 && nearSea(x, z)) rho = 0;
          }
          if (!rho && cls === 2 && nearSea(x, z) && !inLochs(x, z)) { rho = 600; tbl = T.palms; }
        } else {
          if (minimal) continue;
          const wv = wetAt(x, z), y = Hf.at(x, z), shore = y < 6.5 && (cls === 2 || cls === 4 || cls === 3) && nearSea(x, z);
          if (shore && !inLochs(x, z)) { if (wv >= 0.4) { rho = 2100; tbl = T.shoreWind; } else { rho = 800; tbl = T.shoreLee; } }
          else if (cls >= 6) {                       // modern built-up land that the terrain repaints as field or scrub
            if (!field) { if (wv < 0.24) { rho = 1300; tbl = T.kiawe; } else if (wv < 0.5) { rho = 800; tbl = T.mesic; } else { rho = 1400; tbl = T.wet; } tint = false; }
            else if (mk & M_PINE) {
              // ironwood / eucalyptus windbreaks across the pineapple fields, at right angles to the trade wind
              const s = x * WIND_TO[0] + z * WIND_TO[1], t = -x * WIND_TO[1] + z * WIND_TO[0], row = Math.floor(s / 430);
              if (Math.abs(s - (row + 0.5) * 430) < 5 && hash(row, 0, 81) < 0.45 && hash(row, Math.floor(t / 380), 82) < 0.65) { rho = 9000; tbl = T.ironwood; tint = false; }
            }
          } else if (cls === 3) {
            const shoreMud = hasWater && inLochs(x, z) && y < 4 ? 0.15 : 1;     // today's mangrove fringe did not exist
            if (wv < 0.24) { rho = 3000 * shoreMud; tbl = (mk & M_SCRUB) ? T.kiawe : T.dryMix; }
            else if (wv < 0.5) { rho = 2700 * shoreMud; tbl = T.mesic; }
            else { rho = 2900; tbl = T.wet; }
          } else if (cls === 4) {
            if (field) {
              if (mk & M_PINE) {
                const s = x * WIND_TO[0] + z * WIND_TO[1], t = -x * WIND_TO[1] + z * WIND_TO[0], row = Math.floor(s / 430);
                if (Math.abs(s - (row + 0.5) * 430) < 5 && hash(row, 0, 81) < 0.45 && hash(row, Math.floor(t / 380), 82) < 0.65) { rho = 9000; tbl = T.ironwood; tint = false; }
              }
            } else if (wv < 0.24) { rho = (mk & M_SCRUB) ? 1300 : 420; tbl = T.kiawe; }
            else if (wv < 0.5) { rho = 200; tbl = T.mesic; }
            else { rho = 460; tbl = T.wet; }
          } else if (cls === 5) { if (wv < 0.3) { rho = 110; tbl = T.kiawe; } }
          if (y > 850) rho *= 0.5;
          if (OPEN.length) rho *= openAt(x, z);
        }
        if (!tbl || u >= rho * A0) continue;
        put(x, z, pick(tbl, hash(gi, gj, 6)), hash(gi, gj, 7), { rho, age, tint });
      }
    } else if (!minimal) {
      const A = authored.get(ckey(cx, cz));
      if (A) for (let i = 0; i < A.length; i += 8) {
        const kind = A[i + 2];
        if (KINDS[kind].group >= 0) continue;
        if (!put(A[i], A[i + 1], kind, 0.5, { pad: A[i + 3] >= 0 ? A[i + 3] : undefined, hMul: A[i + 4], rot: A[i + 5] >= 0 ? A[i + 5] : undefined, far: A[i + 6] || 280 })) stats.authoredRejected++;
      }
      for (let j = 0; j < N1; j++) for (let i = 0; i < N1; i++) {
        const gi = cx * N1 + i, gj = cz * N1 + j;
        const cls = classAt(ox + (i + 0.5) * G1, oz + (j + 0.5) * G1);
        if (cls <= 2 || cls === 7 || cls === 5) continue;
        const x = ox + (i + 0.1 + 0.8 * hash(gi, gj, 11)) * G1, z = oz + (j + 0.1 + 0.8 * hash(gi, gj, 12)) * G1;
        const u = hash(gi, gj, 13);
        const mk = maskAt(x + (hash(gi >> 3, gj >> 3, 4) - 0.5) * 90, z + (hash(gi >> 3, gj >> 3, 5) - 0.5) * 90);
        if (mk & (M_GONE | M_WET)) continue;
        const built = mk & M_BUILT, r1 = hash(gi, gj, 14);
        if (built) {
          const s = siteAt(x, z), P = s ? s.par : SITE.honolulu;
          // woods inside a base or a town: close-set trees (their crowns close the canopy), thinner where the base was new
          if (P.mode !== 'town') { if (cls === 3 && u < 0.2 * P.age * P.age * (P.woods != null ? P.woods : 1)) put(x, z, pick(P.tbl, hash(gi, gj, 16)), u, { far: 240 + r1 * 180, tint: true, rho: 9000, nearK: 10, age: P.age }); continue; }
          if (cls === 3) { if (u < 0.2) put(x, z, pick(s ? P.tbl : T.townWet, hash(gi, gj, 16)), u, { far: 240 + r1 * 180, tint: true, rho: 9000, nearK: 10 }); }
          else if (cls === 6 && u < 0.016) put(x, z, r1 < 0.12 && !s ? K.BANANA : K.SHRUB, u, { far: 150 + r1 * 170, pad: 1.2 });   // bananas in the suburbs and country towns, not downtown
          else if (cls === 4 && u < 0.008) put(x, z, K.SCRUB, u, { far: 150 + r1 * 150 });
          continue;
        }
        const wv = wetAt(x, z);
        if (OPEN.length && openAt(x, z) < 1 && hash(gi, gj, 17) > openAt(x, z)) continue;
        if ((mk & M_CANE) && (cls === 4 || cls >= 6)) {
          // standing cane: tufts close to the camera carry the field edge at eye level.  The blocks and haul roads are the
          // terrain's (caneBlockAt): a cut block stays bare red soil, the tufts keep their cards 2 m off the haul road.
          const blk = caneBlockAt(x, z);
          if (blk.tone < 0.13 || blk.edge < 2.8 + 2 + 0.94 * 3.6 * 0.8) continue;
          if (u < 0.82) put(x, z, K.CANE, u, { far: r1 < 0.55 ? 60 + r1 * 80 : 100 + r1 * 70, tint: cls === 4, pad: 2.5 });
        } else if (mk & M_PINE) { /* knee-high rows: the terrain texture carries them */ }
        else if (cls === 3) {
          const y = Hf.at(x, z), mud = hasWater && inLochs(x, z) && y < 4;
          if (mud) continue;
          // the forest canopy near the camera: trees at about 9 m, mostly cards (a few full models close by)
          const gw = groveAt(x, z), strand = gw && gw.woodsOnly ? gw.tbl : null;
          if (wv >= 0.24) { if (u < (strand ? 0.12 : 0.3)) put(x, z, pick(strand || (wv < 0.5 ? T.mesicWood : T.wetWood), hash(gi, gj, 16)), u, { far: 250 + r1 * (DETAIL_MAX - 250), tint: true, rho: 12000, nearK: 12, hMul: wv < 0.5 ? 0.9 : 1 }); }
          else if (u < 0.06) put(x, z, K.SCRUB, u, { far: 140 + r1 * 160, tint: true });
        } else if (cls === 4) {
          if (wv >= 0.5 ? u < 0.03 : wv >= 0.24 ? u < 0.012 : u < ((mk & M_SCRUB) ? 0.02 : 0.008)) put(x, z, K.SCRUB, u, { far: 140 + r1 * 160, tint: true });
        } else if (cls >= 6 && wv < 0.5 && u < 0.014) put(x, z, K.SCRUB, u, { far: 140 + r1 * 160 });
      }
    }

    // sort by far range (longest first) so that a prefix of the cell is "everything visible from distance d"
    const n = scratch.length / STRIDE, order = new Uint32Array(n);
    for (let i = 0; i < n; i++) order[i] = i;
    order.sort((a, b) => scratch[b * STRIDE + 9] - scratch[a * STRIDE + 9] || a - b);
    const out = new Float32Array(n * STRIDE);
    for (let i = 0; i < n; i++) {
      const s = order[i] * STRIDE, d = i * STRIDE;
      for (let k = 0; k < STRIDE; k++) out[d + k] = scratch[s + k];
      out[d] -= ox; out[d + 2] -= oz;
    }
    const dt = now() - t0;
    stats.cells++; stats.instances += n; stats.genMs += dt; if (dt > stats.genMaxMs) stats.genMaxMs = dt;
    return out;
  }

  return { CELL, STRIDE, generate, blockedAt, addKeepClear, keepClear: keep, openAt, open: OPEN, maskAt, wetAt, classAt, siteAt, groveAt, stats, groves: GROVES, tierSpacing: [G0, G1], A0, A1 };
}
