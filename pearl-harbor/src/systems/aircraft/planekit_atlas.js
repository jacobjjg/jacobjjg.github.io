// Generated textures for the aircraft material: the paint palette (one row group per scheme, one column per PART)
// and the lettering atlas (signed-distance-field glyphs of a period block alphabet, drawn from strokes at init).
// No image files, no canvas font dependency: output is identical on every machine.
import * as THREE from 'three';
import { PART } from './planekit.js';
import { SCHEMES, SCHEME_NAMES } from './palette.js';

export const PAL_W = 32;
export const PAL_COL_PARAMS = 30, PAL_COL_MOTTLE = 31;

/** Float RGBA palette: rows 3s (upper colour), 3s+1 (lower colour), 3s+2 (roughU, metalU, roughL, metalL). */
export function buildPaletteTexture() {
  const n = SCHEME_NAMES.length, h = n * 3;
  const data = new Float32Array(PAL_W * h * 4);
  const col = new THREE.Color();
  const put = (x, y, r, g, b, a) => { const i = (y * PAL_W + x) * 4; data[i] = r; data[i + 1] = g; data[i + 2] = b; data[i + 3] = a; };
  SCHEME_NAMES.forEach((name, s) => {
    const sc = SCHEMES[name];
    for (let p = 0; p < PART.COUNT; p++) {
      const e = sc.parts[p] || sc.parts[PART.FUSE];
      col.set(e[0]); put(p, 3 * s, col.r, col.g, col.b, 1);
      col.set(e[3] ?? e[0]); put(p, 3 * s + 1, col.r, col.g, col.b, 1);
      put(p, 3 * s + 2, e[1], e[2], e[4] ?? e[1], e[5] ?? e[2]);
    }
    put(PAL_COL_PARAMS, 3 * s, sc.wear, sc.dirt, sc.soft, sc.mottle ? sc.mottle[1] : 0);
    if (sc.mottle) { col.set(sc.mottle[0]); put(PAL_COL_MOTTLE, 3 * s, col.r, col.g, col.b, 1); }
  });
  const tex = new THREE.DataTexture(data, PAL_W, h, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  tex.name = 'aircraft-palette';
  return tex;
}

// ---------------------------------------------------------------------------------------------------------------
// Block lettering.  Glyphs are polylines on a 4 x 6 unit grid (chamfered "military block" forms as painted on
// 1941 aircraft); the atlas stores the signed distance to the stroke so edges stay crisp at any magnification.
// ---------------------------------------------------------------------------------------------------------------
export const GLYPH_CHARS = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ-.';
const O = [[1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0]];
const P = [[0, 0], [0, 6], [3, 6], [4, 5], [4, 3.8], [3, 2.8], [0, 2.8]];
const STROKES = {
  '0': [O],
  '1': [[[1, 4.9], [2, 6], [2, 0]], [[1, 0], [3, 0]]],
  '2': [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 3.8], [0, 0], [4, 0]]],
  '3': [[[0, 5], [1, 6], [3, 6], [4, 5], [4, 4.1], [3, 3.2], [4, 2.3], [4, 1], [3, 0], [1, 0], [0, 1]], [[1.6, 3.2], [3, 3.2]]],
  '4': [[[3, 0], [3, 6], [0, 2], [4, 2]]],
  '5': [[[4, 6], [0, 6], [0, 3.4], [3, 3.4], [4, 2.4], [4, 1], [3, 0], [1, 0], [0, 1]]],
  '6': [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.4], [3, 3.4], [0, 3.4]]],
  '7': [[[0, 6], [4, 6], [1.6, 0]]],
  '8': [[[1, 3.2], [0, 4.1], [0, 5], [1, 6], [3, 6], [4, 5], [4, 4.1], [3, 3.2], [1, 3.2], [0, 2.3], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.3], [3, 3.2]]],
  '9': [[[0, 1], [1, 0], [3, 0], [4, 1], [4, 5], [3, 6], [1, 6], [0, 5], [0, 3.6], [1, 2.6], [4, 2.6]]],
  A: [[[0, 0], [0, 4.4], [1.6, 6], [2.4, 6], [4, 4.4], [4, 0]], [[0, 2.4], [4, 2.4]]],
  B: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 4.1], [3, 3.2], [4, 2.3], [4, 1], [3, 0], [0, 0]], [[0, 3.2], [3, 3.2]]],
  C: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1]]],
  D: [[[0, 0], [0, 6], [3, 6], [4, 5], [4, 1], [3, 0], [0, 0]]],
  E: [[[4, 6], [0, 6], [0, 0], [4, 0]], [[0, 3.2], [3, 3.2]]],
  F: [[[4, 6], [0, 6], [0, 0]], [[0, 3.2], [3, 3.2]]],
  G: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 1], [1, 0], [3, 0], [4, 1], [4, 2.8], [2.3, 2.8]]],
  H: [[[0, 0], [0, 6]], [[4, 0], [4, 6]], [[0, 3.2], [4, 3.2]]],
  I: [[[2, 0], [2, 6]], [[0.9, 6], [3.1, 6]], [[0.9, 0], [3.1, 0]]],
  J: [[[4, 6], [4, 1], [3, 0], [1, 0], [0, 1], [0, 2]]],
  K: [[[0, 0], [0, 6]], [[4, 6], [0, 2.5]], [[1.5, 3.7], [4, 0]]],
  L: [[[0, 6], [0, 0], [4, 0]]],
  M: [[[0, 0], [0, 6], [2, 3], [4, 6], [4, 0]]],
  N: [[[0, 0], [0, 6], [4, 0], [4, 6]]],
  O: [O],
  P: [P],
  Q: [O, [[2.4, 1.6], [4, 0]]],
  R: [P, [[2, 2.8], [4, 0]]],
  S: [[[4, 5], [3, 6], [1, 6], [0, 5], [0, 4.2], [1, 3.2], [3, 3.2], [4, 2.2], [4, 1], [3, 0], [1, 0], [0, 1]]],
  T: [[[0, 6], [4, 6]], [[2, 6], [2, 0]]],
  U: [[[0, 6], [0, 1], [1, 0], [3, 0], [4, 1], [4, 6]]],
  V: [[[0, 6], [2, 0], [4, 6]]],
  W: [[[0, 6], [1, 0], [2, 3.6], [3, 0], [4, 6]]],
  X: [[[0, 0], [4, 6]], [[0, 6], [4, 0]]],
  Y: [[[0, 6], [2, 3], [4, 6]], [[2, 3], [2, 0]]],
  Z: [[[0, 6], [4, 6], [0, 0], [4, 0]]],
  '-': [[[0.8, 3], [3.2, 3]]],
  '.': [[[2, 0.05], [2, 0.15]]],
};
export const GLYPH_CELL = 64, GLYPH_GRID = 8, GLYPH_PX_PER_UNIT = 8, GLYPH_ORIGIN = [16, 8], GLYPH_SPREAD = 8;
const STROKE_HALF = 0.42;

/** glyph id of a character (0 = blank). */
export function glyphId(ch) { const i = GLYPH_CHARS.indexOf(ch); return i < 0 ? 0 : i; }
/** pack up to 4 characters into one float (6 bits each, first character in the low bits). */
export function packGlyphs(str) { let v = 0; for (let i = 0; i < 4 && i < str.length; i++) v += glyphId(str[i]) * Math.pow(64, i); return v; }

export function buildGlyphTexture() {
  const size = GLYPH_CELL * GLYPH_GRID;
  const data = new Uint8Array(size * size);
  data.fill(0);
  for (let g = 1; g < GLYPH_CHARS.length; g++) {
    const strokes = STROKES[GLYPH_CHARS[g]];
    if (!strokes) continue;
    const segs = [];
    for (const pl of strokes) for (let i = 0; i < pl.length - 1; i++) segs.push([pl[i][0], pl[i][1], pl[i + 1][0], pl[i + 1][1]]);
    const cx = (g % GLYPH_GRID) * GLYPH_CELL, cy = Math.floor(g / GLYPH_GRID) * GLYPH_CELL;
    for (let py = 0; py < GLYPH_CELL; py++) for (let px = 0; px < GLYPH_CELL; px++) {
      const ux = (px + 0.5 - GLYPH_ORIGIN[0]) / GLYPH_PX_PER_UNIT, uy = (py + 0.5 - GLYPH_ORIGIN[1]) / GLYPH_PX_PER_UNIT;
      let d = 1e9;
      for (const s of segs) {
        const ax = s[0], ay = s[1], bx = s[2] - ax, by = s[3] - ay;
        const t = Math.max(0, Math.min(1, ((ux - ax) * bx + (uy - ay) * by) / (bx * bx + by * by + 1e-12)));
        // Chebyshev-blended distance keeps stroke ends and corners square-ish like hand-cut stencils
        const dx = Math.abs(ux - ax - bx * t), dy = Math.abs(uy - ay - by * t);
        d = Math.min(d, 0.6 * Math.hypot(dx, dy) + 0.4 * Math.max(dx, dy));
      }
      const sd = (STROKE_HALF - d) * GLYPH_PX_PER_UNIT;      // + inside, in texels
      data[(cy + py) * size + cx + px] = Math.max(0, Math.min(255, Math.round((0.5 + sd / (2 * GLYPH_SPREAD)) * 255)));
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RedFormat, THREE.UnsignedByteType);
  tex.minFilter = tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.unpackAlignment = 1;
  tex.needsUpdate = true;
  tex.name = 'aircraft-lettering';
  return tex;
}
