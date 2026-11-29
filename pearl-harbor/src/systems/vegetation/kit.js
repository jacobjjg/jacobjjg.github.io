// vegetation / kit - the procedural tree kit: low-poly models, the leaf sprite sheet and the impostor atlas.
//
// buildKit(app) -> { groups: [{ id, geometry, kinds: [kindA, kindB] }], leafTex, atlas, KA: Float32Array(12*4), KB: Float32Array(12*4) }
//
// Five model groups, each ONE geometry carrying two shapes (a morph pair chosen per instance, so that both share a
// draw call):   palm = coconut | royal,  broad = monkeypod | banyan,  kiawe,  ironwood,  forest = koa-ohia | eucalypt.
// Vertex attributes: position / aPos2 (shape A / B, metres, +Y up, trunk base at the origin), normal, uv / aUv2 (leaf
// sprite sheet; u < 0 = bark), aCol / aCol2 (albedo tint x baked occlusion), aW (sway weight, flutter metres, phase).
// The impostor atlas holds, per kind, two side views and a top view baked from those very models (so the card LOD has
// the model's silhouette) plus painted sprites for the card-only kinds (shrub, banana, cane tuft, canopy clump).
import * as THREE from 'three';
import { KINDS } from './field.js';

const TAU = Math.PI * 2;
function lcg(seed) { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; }; }
const lerp = (a, b, t) => a + (b - a) * t;
const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const srgb = (r, g, b) => { const c = new THREE.Color().setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace); return [c.r, c.g, c.b]; };

// ---- leaf sprite sheet (512 x 256): rects in pixels, v measured from the TOP of the canvas ------------------------
const SHEET_W = 512, SHEET_H = 256;
const SPR = {
  frond:  [0, 0, 256, 64],
  frond2: [0, 64, 256, 64],
  fine:   [256, 0, 128, 128],
  broad:  [384, 0, 128, 128],
  needle: [256, 128, 128, 128],
  sparse: [384, 128, 128, 128],
  hang:   [0, 128, 128, 128],
  koa:    [128, 128, 128, 128],
};
/** uv of a point (s, t in 0..1, t = 0 at the top of the sprite) inside a sprite rect; canvas textures are flipped (flipY) */
const suv = (r, s, t) => [(r[0] + 1 + s * (r[2] - 2)) / SHEET_W, 1 - (r[1] + 1 + t * (r[3] - 2)) / SHEET_H];

function paintLeafSheet() {
  const c = document.createElement('canvas'); c.width = SHEET_W; c.height = SHEET_H;
  const g = c.getContext('2d');
  const R = lcg(7);
  const col = (r, gg, b, v = 0.14) => { const k = 1 + (R() - 0.5) * 2 * v; return `rgb(${Math.min(255, r * k) | 0},${Math.min(255, gg * k) | 0},${Math.min(255, b * k) | 0})`; };
  // palm fronds: a rachis with leaflets swept toward the tip
  const frond = (r, base, dense) => {
    g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip();
    const cy = r[1] + r[3] / 2;
    g.lineCap = 'round';
    for (let x = 4; x < r[2] - 5; x += dense ? 2.2 : 2.7) {
      const t = x / r[2], len = (r[3] / 2 - 3) * Math.pow(Math.sin(Math.PI * (0.08 + 0.9 * t)), 0.55) * (0.82 + 0.18 * R());
      for (const s of [1, -1]) {
        if (R() < 0.06) continue;
        g.strokeStyle = col(base[0], base[1], base[2]); g.lineWidth = dense ? 1.6 : 2.0;
        g.beginPath(); g.moveTo(r[0] + x, cy); g.quadraticCurveTo(r[0] + x + 4, cy + s * len * 0.6, r[0] + x + 7 + R() * 3, cy + s * len); g.stroke();
      }
    }
    g.strokeStyle = 'rgb(104,106,62)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(r[0] + 2, cy); g.lineTo(r[0] + r[2] - 6, cy); g.stroke();
    g.restore();
  };
  frond(SPR.frond, [72, 96, 46], false);
  frond(SPR.frond2, [64, 90, 46], true);
  // foliage clusters: many small leaves, darker ones underneath
  const cluster = (r, n, lw, lh, base, fill, lobes) => {
    g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip();
    const cx = r[0] + r[2] / 2, cy = r[1] + r[3] / 2, rad = r[2] / 2 - 5;
    const L = []; for (let i = 0; i < lobes; i++) { const a = R() * TAU, d = Math.sqrt(R()) * rad * 0.55; L.push([cx + Math.cos(a) * d, cy + Math.sin(a) * d, rad * (0.3 + 0.25 * R())]); }
    for (let pass = 0; pass < 3; pass++) {
      const k = [0.62, 0.85, 1.08][pass];
      for (let i = 0; i < n; i++) {
        const lb = L[(R() * lobes) | 0], a = R() * TAU, d = Math.sqrt(R()) * lb[2];
        const x = lb[0] + Math.cos(a) * d, y = lb[1] + Math.sin(a) * d;
        if (Math.hypot(x - cx, y - cy) > rad || R() > fill) continue;
        g.fillStyle = col(base[0] * k, base[1] * k, base[2] * k, 0.16);
        g.beginPath(); g.ellipse(x, y, lw * (0.7 + 0.6 * R()), lh * (0.7 + 0.6 * R()), R() * Math.PI, 0, TAU); g.fill();
      }
    }
    g.restore();
  };
  cluster(SPR.fine, 520, 3.0, 1.5, [60, 86, 42], 0.9, 9);          // monkeypod: tiny leaflets, dense
  cluster(SPR.broad, 210, 6.5, 3.6, [44, 70, 38], 0.95, 7);        // banyan / ohia: broad dark leaves
  cluster(SPR.sparse, 300, 2.6, 1.1, [92, 104, 70], 0.6, 12);     // kiawe: feathery, grey-green, see-through
  cluster(SPR.koa, 300, 6.0, 2.0, [64, 84, 52], 0.85, 8);          // koa: sickle phyllodes, greyer
  // drooping sprays: ironwood needles and pendulous eucalyptus foliage hang from the top edge
  const hang = (r, n, base, w, curl) => {
    g.save(); g.beginPath(); g.rect(r[0], r[1], r[2], r[3]); g.clip(); g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = r[0] + 6 + R() * (r[2] - 12), y0 = r[1] + 3 + R() * r[3] * 0.35, len = r[3] * (0.3 + 0.55 * R());
      const edge = Math.min(1, Math.min(x - r[0], r[0] + r[2] - x) / (r[2] * 0.28));
      g.strokeStyle = col(base[0], base[1], base[2], 0.2); g.lineWidth = w * (0.7 + 0.6 * R());
      g.beginPath(); g.moveTo(x, y0); g.quadraticCurveTo(x + (R() - 0.5) * curl, y0 + len * 0.5, x + (R() - 0.5) * curl * 1.6, y0 + len * edge); g.stroke();
    }
    g.restore();
  };
  hang(SPR.needle, 150, [78, 94, 74], 1.4, 20);
  hang(SPR.hang, 150, [76, 92, 66], 2.4, 26);
  // fill the colour of transparent texels so that mip-maps do not darken the edges
  const im = g.getImageData(0, 0, SHEET_W, SHEET_H), d = im.data;
  for (const r of Object.values(SPR)) {
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) { const o = (y * SHEET_W + x) * 4; if (d[o + 3] > 200) { sr += d[o]; sg += d[o + 1]; sb += d[o + 2]; n++; } }
    if (!n) continue; sr /= n; sg /= n; sb /= n;
    for (let y = r[1]; y < r[1] + r[3]; y++) for (let x = r[0]; x < r[0] + r[2]; x++) { const o = (y * SHEET_W + x) * 4; if (d[o + 3] === 0) { d[o] = sr; d[o + 1] = sg; d[o + 2] = sb; } }
  }
  const data = new Uint8Array(d.buffer.slice(0));
  // rows are flipped by hand (flipY = false on DataTexture): v = 1 at the top of the canvas, matching suv()
  const flipped = new Uint8Array(data.length);
  for (let y = 0; y < SHEET_H; y++) flipped.set(data.subarray(y * SHEET_W * 4, (y + 1) * SHEET_W * 4), (SHEET_H - 1 - y) * SHEET_W * 4);
  const dt = new THREE.DataTexture(flipped, SHEET_W, SHEET_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  dt.colorSpace = THREE.SRGBColorSpace; dt.generateMipmaps = true; dt.minFilter = THREE.LinearMipmapLinearFilter; dt.magFilter = THREE.LinearFilter;
  dt.anisotropy = 4; dt.wrapS = dt.wrapT = THREE.ClampToEdgeWrapping; dt.flipY = false; dt.needsUpdate = true;
  return dt;
}

// ---- geometry builder ---------------------------------------------------------------------------------------------
class Builder {
  constructor() { this.p = []; this.p2 = []; this.n = []; this.uv = []; this.uv2 = []; this.c = []; this.c2 = []; this.w = []; this.i = []; this.nv = 0; }
  vert(pA, pB, n, uvA, uvB, cA, cB, w) {
    this.p.push(pA[0], pA[1], pA[2]); this.p2.push(pB[0], pB[1], pB[2]); this.n.push(n[0], n[1], n[2]);
    this.uv.push(uvA[0], uvA[1]); this.uv2.push(uvB[0], uvB[1]); this.c.push(cA[0], cA[1], cA[2]); this.c2.push(cB[0], cB[1], cB[2]); this.w.push(w[0], w[1], w[2]);
    return this.nv++;
  }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }
  /**
   * A tube through stations [{ p, r, col }] for shape A and B (same count).  sway(t, p) -> sway weight.
   * Bark is flagged by u = -1.
   */
  tube(SA, SB, sides, sway, phase = 0) {
    const frame = (S, k) => {
      const a = S[Math.max(0, k - 1)].p, b = S[Math.min(S.length - 1, k + 1)].p;
      let t = norm([b[0] - a[0], b[1] - a[1], b[2] - a[2]]); if (!(Math.hypot(t[0], t[1], t[2]) > 0.5)) t = [0, 1, 0];
      const ref = Math.abs(t[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
      const nn = norm(cross(t, ref)), bb = cross(t, nn);
      return [nn, bb];
    };
    const rings = [];
    for (let k = 0; k < SA.length; k++) {
      const [na, ba] = frame(SA, k), [nb, bb] = frame(SB, k), ring = [];
      for (let s = 0; s < sides; s++) {
        const a = s / sides * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const dA = [na[0] * ca + ba[0] * sa, na[1] * ca + ba[1] * sa, na[2] * ca + ba[2] * sa], dB = [nb[0] * ca + bb[0] * sa, nb[1] * ca + bb[1] * sa, nb[2] * ca + bb[2] * sa];
        ring.push(this.vert(add(SA[k].p, dA, SA[k].r), add(SB[k].p, dB, SB[k].r), dA, [-1, k / (SA.length - 1)], [-1, k / (SA.length - 1)], SA[k].col, SB[k].col, [sway(k / (SA.length - 1), SA[k].p), 0, phase]));
      }
      rings.push(ring);
    }
    for (let k = 0; k + 1 < rings.length; k++) for (let s = 0; s < sides; s++) { const s1 = (s + 1) % sides; this.quad(rings[k][s], rings[k + 1][s], rings[k + 1][s1], rings[k][s1]); }
  }
  /** a leaf card: centre, half vectors (right, up) for both shapes; shading normal n; sprite rects; tints; wind */
  card(cA, rA, uA, cB, rB, uB, n, sprA, sprB, colA, colB, w) {
    const corner = (c, r, u, sx, sy) => [c[0] + r[0] * sx + u[0] * sy, c[1] + r[1] * sx + u[1] * sy, c[2] + r[2] * sx + u[2] * sy];
    const q = [[-1, -1, 0, 1], [1, -1, 1, 1], [1, 1, 1, 0], [-1, 1, 0, 0]].map(([sx, sy, s, t]) =>
      this.vert(corner(cA, rA, uA, sx, sy), corner(cB, rB, uB, sx, sy), n, suv(sprA, s, t), suv(sprB, s, t), colA, colB, [w[0], w[1] * (sy > 0 ? 1 : 0.6), w[2]]));
    this.quad(q[0], q[1], q[2], q[3]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    const f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.p, 3)); g.setAttribute('aPos2', f(this.p2, 3)); g.setAttribute('normal', f(this.n, 3));
    g.setAttribute('uv', f(this.uv, 2)); g.setAttribute('aUv2', f(this.uv2, 2)); g.setAttribute('aCol', f(this.c, 3)); g.setAttribute('aCol2', f(this.c2, 3)); g.setAttribute('aW', f(this.w, 3));
    g.setIndex(new THREE.BufferAttribute(new (this.nv > 65535 ? Uint32Array : Uint16Array)(this.i), 1));
    return g;
  }
  /** size of shape A / B: [height, radial extent, mean leaf height, lean of the crown centre along +X] */
  metrics(second) {
    const P = second ? this.p2 : this.p; let H = 0, R = 0, sy = 0, sx = 0, n = 0;
    for (let i = 0; i < this.nv; i++) {
      const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
      if (y > H) H = y;
      if (this.uv[i * 2] >= 0) { sy += y; sx += x; n++; }
    }
    const cx = n ? sx / n : 0;
    for (let i = 0; i < this.nv; i++) { const r = Math.hypot(P[i * 3] - (this.uv[i * 2] >= 0 ? 0 : 0), P[i * 3 + 2]); if (r > R) R = r; }
    return { H, R, crownY: n ? sy / n : H * 0.7, lean: cx };
  }
}

/** card frame facing direction n (unit): right / up half vectors of size s */
function frameOf(n, s, roll = 0) {
  const ref = Math.abs(n[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
  let r = norm(cross(ref, n)), u = cross(n, r);
  if (roll) { const c = Math.cos(roll), sn = Math.sin(roll); const r2 = [r[0] * c + u[0] * sn, r[1] * c + u[1] * sn, r[2] * c + u[2] * sn]; u = [u[0] * c - r[0] * sn, u[1] * c - r[1] * sn, u[2] * c - r[2] * sn]; r = r2; }
  return [[r[0] * s, r[1] * s, r[2] * s], [u[0] * s, u[1] * s, u[2] * s]];
}
const mul = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
const WHITE = [1, 1, 1];

// ---- palm: coconut (A) | royal (B) --------------------------------------------------------------------------------
function buildPalm() {
  const B = new Builder(), R = lcg(101);
  const barkA = srgb(128, 116, 100), barkB = srgb(172, 168, 156), shaft = srgb(96, 132, 66);
  const SA = [], SB = [], NS = 8, HA = 14.2, HB = 15.4, LEAN = 2.7;
  for (let k = 0; k < NS; k++) {
    const t = k / (NS - 1);
    SA.push({ p: [LEAN * Math.pow(t, 1.7), HA * t, 0], r: 0.165 + 0.16 * Math.pow(1 - t, 4) + (k === NS - 1 ? -0.02 : 0), col: mul(barkA, 0.82 + 0.18 * t) });
    const cs = t > 0.88;   // the royal palm's green crownshaft
    SB.push({ p: [0, HB * t, 0], r: cs ? 0.21 : 0.27 + 0.1 * Math.sin(Math.PI * Math.min(1, t * 1.25)) + 0.1 * Math.pow(1 - t, 6), col: cs ? shaft : mul(barkB, 0.85 + 0.15 * t) });
  }
  SB[NS - 2].p[1] = HB * 0.86; SB[NS - 2].col = barkB;
  B.tube(SA, SB, 7, (t) => t * t);
  const topA = [LEAN, HA, 0], topB = [0, HB, 0];
  const NF = 22, NSEG = 4, prof = [0.4, 0.92, 1.0, 0.74, 0.1];
  for (let f = 0; f < NF; f++) {
    const az = f * 2.39996 + R() * 0.3, q = f / (NF - 1), ca = Math.cos(az), sa = Math.sin(az);
    const old = Math.pow(q, 0.85);
    const mk = (top, e0, L, droop, hw, drop) => {
      const pts = []; let x = 0, y = 0;
      for (let s = 0; s <= NSEG; s++) {
        const t = s / NSEG, e = e0 - droop * t * (0.6 + 0.4 * t);
        if (s > 0) { const e1 = e0 - droop * (t - 0.5 / NSEG) * (0.6 + 0.4 * (t - 0.5 / NSEG)); x += Math.cos(e1) * L / NSEG; y += Math.sin(e1) * L / NSEG; }
        const c = [top[0] + ca * x, top[1] + y, top[2] + sa * x];
        const w = hw * prof[s], side = [-sa * w, 0, ca * w], dn = drop * prof[s] * hw;
        pts.push({ c, l: [c[0] - side[0], c[1] - dn, c[2] - side[2]], r: [c[0] + side[0], c[1] - dn, c[2] + side[2]], up: norm([-ca * Math.sin(e), Math.cos(e), -sa * Math.sin(e)]) });
      }
      return pts;
    };
    const A = mk(topA, lerp(1.3, -0.5, old), 5.6 * (0.7 + 0.3 * Math.min(1, q * 3)), lerp(1.15, 1.6, old), 0.8, lerp(0.5, 1.25, old));
    const Bp = mk(topB, lerp(1.25, -0.25, old), 4.0 * (0.75 + 0.25 * Math.min(1, q * 3)), lerp(1.3, 1.8, old), 0.6, lerp(0.4, 0.9, old));
    const tintA = old > 0.86 ? [1.25, 1.0, 0.62] : mul(WHITE, 0.9 + 0.2 * R()), tintB = mul(WHITE, 0.85 + 0.2 * R());
    const rows = [];
    for (let s = 0; s <= NSEG; s++) {
      const t = s / NSEG, ao = 0.62 + 0.38 * Math.min(1, t * 2.2), row = [];
      for (const [key, v] of [['l', 0], ['c', 0.5], ['r', 1]]) {
        const n = norm(add(A[s].up, [ca, 0.2, sa], 0.35));
        row.push(B.vert(A[s][key], Bp[s][key], n, suv(SPR.frond, t, v), suv(SPR.frond2, t, v), mul(tintA, ao), mul(tintB, ao), [1, 0.5 * t * t + (key === 'c' ? 0 : 0.12 * t), f * 1.7]));
      }
      rows.push(row);
    }
    for (let s = 0; s < NSEG; s++) { B.quad(rows[s][0], rows[s][1], rows[s + 1][1], rows[s + 1][0]); B.quad(rows[s][1], rows[s][2], rows[s + 1][2], rows[s + 1][1]); }
  }
  return B;
}

// ---- crown of leaf cards over a surface -----------------------------------------------------------------------------
/** N cards: place(i, u1, u2) -> { c: centre, o: outward unit, s: half size, tilt } for shape A and B */
function crownCards(B, N, R, placeA, placeB, sprA, sprB, tintA, tintB, flutter = 0.12) {
  for (let i = 0; i < N; i++) {
    const u1 = R(), u2 = R(), u3 = R(), u4 = R();
    const a = placeA(i, u1, u2, u3), b = placeB(i, u1, u2, u3);
    const nA = norm(add(a.o, [(R() - 0.5), (R() - 0.5) * 0.6, (R() - 0.5)], a.tilt)), nB = norm(add(b.o, [(u1 - 0.5), (u2 - 0.5) * 0.6, (u3 - 0.5)], b.tilt));
    const [rA, uA] = frameOf(nA, a.s, u4 * TAU), [rB, uB] = frameOf(nB, b.s, u4 * TAU);
    const shade = norm(add(a.o, nA, 0.3));
    const ao = (a.ao != null ? a.ao : 1) * (0.66 + 0.34 * (0.5 + 0.5 * a.o[1])), k = 0.86 + 0.26 * u4;
    B.card(a.c, rA, uA, b.c, rB, uB, shade, sprA, sprB, mul(tintA, ao * k), mul(tintB, (b.ao != null ? b.ao : 1) * (0.66 + 0.34 * (0.5 + 0.5 * b.o[1])) * k), [a.sway != null ? a.sway : 1, flutter, i * 0.91]);
  }
}

// ---- broad crown: monkeypod (A) | banyan (B) ---------------------------------------------------------------------
// The crown is not one dome of leaves but a dozen and a half leaf clumps carried at the ends of the boughs and their
// forks, with sky between them: a broken, lumpy umbrella whose limbs show from below and from the side.
function buildBroad() {
  const B = new Builder(), R = lcg(202);
  const barkA = srgb(88, 78, 66), barkB = srgb(120, 114, 104);
  const RA = 12.5, RB = 11.0, HA = 15, HB = 17.5;
  const domeA = (r) => HA - 1.4 - 4.2 * Math.pow(r / RA, 2.2), domeB = (r) => HB - 1.6 - 8.5 * Math.pow(r / RB, 2.4);
  // trunk
  B.tube([{ p: [0, 0, 0], r: 0.75, col: mul(barkA, 0.8) }, { p: [0.1, 1.6, 0], r: 0.52, col: barkA }, { p: [0.15, 3.4, 0.1], r: 0.5, col: barkA }],
    [{ p: [0, 0, 0], r: 1.7, col: mul(barkB, 0.75) }, { p: [0, 2.2, 0], r: 1.25, col: barkB }, { p: [0, 4.6, 0], r: 1.15, col: barkB }], 7, () => 0.02);
  const clA = [], clB = [];      // leaf clumps: [x, y, z, radius]
  const NL = 6;
  for (let l = 0; l < NL; l++) {
    const az = l / NL * TAU + 0.4 + R() * 0.5, ca = Math.cos(az), sa = Math.sin(az), reach = 0.5 + 0.18 * R();
    const limb = (R0, y0, dome, rad, rise) => {
      const S = [];
      for (let k = 0; k < 4; k++) { const t = k / 3, r = R0 * reach * Math.pow(t, 0.85); S.push({ p: [ca * r + (k === 2 ? sa * 0.6 : 0), lerp(y0, dome(r) - 2.2, Math.pow(t, rise)), sa * r - (k === 2 ? ca * 0.6 : 0)], r: rad * (1 - 0.72 * t) }); }
      return S;
    };
    const LA = limb(RA, 3.2, domeA, 0.32, 0.7).map((q) => ({ ...q, col: barkA })), LB = limb(RB, 4.4, domeB, 0.5, 0.5).map((q) => ({ ...q, col: barkB }));
    B.tube(LA, LB, 5, (t) => 0.05 + 0.25 * t, l);
    // a clump over the bough's own end, two over its forks
    { const a = LA[3].p, b = LB[3].p; clA.push([a[0], a[1] + 1.6, a[2], 3.0 + 0.5 * R()]); clB.push([b[0], b[1] + 1.4, b[2], 2.9 + 0.5 * R()]); }
    for (const sgn of [1, -1]) {
      const az2 = az + sgn * (0.42 + 0.22 * R()), c2 = Math.cos(az2), s2 = Math.sin(az2);
      const sub = (L, R0, dome, rad) => { const p0 = L[2].p, r1 = R0 * (0.8 + 0.12 * R()), p1 = [c2 * r1, dome(r1) - 1.9, s2 * r1]; return [{ p: p0, r: rad }, { p: [lerp(p0[0], p1[0], 0.55), lerp(p0[1], p1[1], 0.7), lerp(p0[2], p1[2], 0.55)], r: rad * 0.7 }, { p: p1, r: rad * 0.3 }]; };
      const TA = sub(LA, RA, domeA, 0.14).map((q) => ({ ...q, col: barkA })), TB = sub(LB, RB, domeB, 0.2).map((q) => ({ ...q, col: barkB }));
      B.tube(TA, TB, 4, (t) => 0.3 + 0.3 * t, l + sgn);
      const a = TA[2].p, b = TB[2].p;
      clA.push([a[0], a[1] + 1.3, a[2], 2.6 + 0.6 * R()]); clB.push([b[0], b[1] + 1.2, b[2], 2.5 + 0.5 * R()]);
    }
    // banyan aerial roots (collapsed inside the bough for the monkeypod)
    for (let k = 0; k < 2; k++) {
      const pa = LA[2].p, pb = LB[1 + k].p, off = [(R() - 0.5) * 0.8, 0, (R() - 0.5) * 0.8];
      B.tube([{ p: pa, r: 0, col: barkA }, { p: pa, r: 0, col: barkA }, { p: pa, r: 0, col: barkA }],
        [{ p: [pb[0] + off[0], pb[1] - 0.2, pb[2] + off[2]], r: 0.11, col: barkB }, { p: [pb[0] + off[0] * 1.3, pb[1] * 0.5, pb[2] + off[2] * 1.3], r: 0.09, col: barkB }, { p: [pb[0] + off[0] * 1.6, 0, pb[2] + off[2] * 1.6], r: 0.14, col: mul(barkB, 0.8) }], 4, () => 0.02);
    }
  }
  // the top of the umbrella: a few clumps over the centre, so that it is not a ring from above
  for (let k = 0; k < 4; k++) {
    const a = k / 4 * TAU + 0.9, rA = RA * (0.22 + 0.16 * R()), rB = RB * (0.2 + 0.16 * R());
    clA.push([Math.cos(a) * rA, domeA(rA) - 1.0, Math.sin(a) * rA, 3.0]); clB.push([Math.cos(a) * rB, domeB(rB) - 1.2, Math.sin(a) * rB, 2.8]);
  }
  const NC = clA.length, yLo = Math.min(...clA.map((c) => c[1])), yHi = Math.max(...clA.map((c) => c[1]));
  const tA = [1.0, 1.0, 1.0], tB = [0.86, 0.9, 0.86];
  // cards on the upper side of each clump (a lumpy cushion), the clump's underside darker; a few looser cards round it
  const onClump = (C, dome, flat) => (i, u1, u2, u3) => {
    const c = C[i % NC], j = Math.floor(i / NC), a = j * 2.39996 + i * 0.7 + u1 * 1.2, el = -0.35 + 1.45 * ((j + 0.5 * u2) / 7);
    const o = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], k = c[3] * (0.72 + 0.3 * u3);
    const lowness = (c[1] - yLo) / Math.max(1, yHi - yLo);
    return { c: [c[0] + o[0] * k, c[1] + o[1] * k * flat, c[2] + o[2] * k], o: norm([o[0], o[1] + 0.35, o[2]]), s: c[3] * 0.62 + 0.4 * u2, tilt: 0.3,
      ao: (0.72 + 0.28 * lowness) * (o[1] < -0.1 ? 0.78 : 1) };
  };
  crownCards(B, NC * 7, R, onClump(clA, domeA, 0.62), onClump(clB, domeB, 0.8), SPR.fine, SPR.broad, tA, tB);
  return B;
}

// ---- kiawe ----------------------------------------------------------------------------------------------------------
// Prosopis: several crooked stems leaning out from a low fork, limbs that spread and droop, and the thin grey-green
// foliage in flat, see-through pads at the limb ends: a wide, flat-topped, ragged crown, never a ball.
function buildKiawe() {
  const B = new Builder(), R = lcg(303), bark = srgb(70, 60, 50);
  const pads = [];
  const NT = 4;
  for (let s = 0; s < NT; s++) {
    const az = s / NT * TAU + (R() - 0.5) * 0.9, ca = Math.cos(az), sa = Math.sin(az), lean = 0.3 + 0.28 * R();
    let p = [ca * 0.12, 0, sa * 0.12], dir = [ca * Math.sin(lean), Math.cos(lean), sa * Math.sin(lean)];
    const S = [], len0 = 1.55 + 0.45 * R();
    for (let k = 0; k <= 4; k++) {
      S.push({ p: p.slice(), r: 0.16 * (1 - 0.75 * k / 4) + 0.025, col: mul(bark, 0.78 + 0.22 * k / 4) });
      dir = norm([dir[0] + (R() - 0.5) * 0.5 + ca * 0.1, dir[1] - (k < 2 ? 0.0 : 0.12), dir[2] + (R() - 0.5) * 0.5 + sa * 0.1]);
      p = add(p, dir, len0 * (1 - 0.1 * k));
    }
    B.tube(S, S, 5, (t) => 0.12 * t, s);
    pads.push([S[4].p[0], S[4].p[1] + 0.25, S[4].p[2], 1.9 + 0.5 * R()], [S[3].p[0] * 0.8, S[3].p[1] + 0.55, S[3].p[2] * 0.8, 1.5 + 0.4 * R()]);
    // a side limb from the second station, spreading flat and drooping at the tip
    const a2 = az + (R() < 0.5 ? 1 : -1) * (0.7 + 0.4 * R()), c2 = Math.cos(a2), s2 = Math.sin(a2), q0 = S[2].p;
    const q1 = [q0[0] + c2 * 1.3, q0[1] + 0.5, q0[2] + s2 * 1.3], q2 = [q0[0] + c2 * 2.4, q0[1] + 0.35, q0[2] + s2 * 2.4];
    B.tube([{ p: q0, r: 0.08, col: bark }, { p: q1, r: 0.055, col: bark }, { p: q2, r: 0.03, col: bark }], [{ p: q0, r: 0.08, col: bark }, { p: q1, r: 0.055, col: bark }, { p: q2, r: 0.03, col: bark }], 4, (t) => 0.2 + 0.3 * t, s + 4);
    pads.push([q2[0], q2[1] + 0.2, q2[2], 1.6 + 0.4 * R()]);
  }
  const NP = pads.length, yLo = Math.min(...pads.map((c) => c[1]));
  // per pad: flat cards facing the sky, a couple tilted outward and hanging under the pad's rim
  const place = (i, u1, u2, u3) => {
    const c = pads[i % NP], j = Math.floor(i / NP), rim = j >= 2, a = u1 * TAU, rr = c[3] * (rim ? 0.85 + 0.2 * u3 : 0.55 * Math.sqrt(u3));
    const o = rim ? norm([Math.cos(a), -0.25, Math.sin(a)]) : norm([Math.cos(a) * 0.35, 1, Math.sin(a) * 0.35]);
    return { c: [c[0] + Math.cos(a) * rr, c[1] + (rim ? -0.45 - 0.3 * u2 : (u2 - 0.5) * 0.5), c[2] + Math.sin(a) * rr], o, s: rim ? 0.9 + 0.35 * u2 : 1.15 + 0.45 * u2, tilt: rim ? 0.3 : 0.45, sway: 0.8,
      ao: (0.8 + 0.2 * Math.min(1, (c[1] - yLo) / 2)) * (rim ? 0.85 : 1) };
  };
  crownCards(B, NP * 5, R, place, place, SPR.sparse, SPR.sparse, [1, 1, 1], [1, 1, 1], 0.16);
  return B;
}

// ---- ironwood (casuarina) ---------------------------------------------------------------------------------------------
function buildIronwood() {
  const B = new Builder(), R = lcg(404), bark = srgb(96, 84, 74), H = 22;
  const S = []; for (let k = 0; k < 5; k++) { const t = k / 4; S.push({ p: [Math.sin(t * 2.2) * 0.25, H * t, 0], r: 0.34 * (1 - 0.86 * t) + 0.03, col: mul(bark, 0.8 + 0.2 * t) }); }
  B.tube(S, S, 6, (t) => t * t);
  const N = 40;
  for (let i = 0; i < N; i++) {
    const q = (i + 0.5) / N, y = lerp(5.5, H - 0.4, Math.pow(q, 0.8)) + (R() - 0.5) * 1.2, az = i * 2.39996, ca = Math.cos(az), sa = Math.sin(az);
    const L = lerp(4.6, 1.0, Math.pow(q, 1.2)) * (0.55 + 0.75 * R()), hh = lerp(4.4, 1.8, q) * (0.8 + 0.4 * R());
    const radial = i % 3 !== 2;
    const c = radial ? [ca * L * 0.5, y - hh * 0.25, sa * L * 0.5] : [ca * L * 0.55, y - hh * 0.3, sa * L * 0.55];
    const r = radial ? [ca * L * 0.55, L * 0.1, sa * L * 0.55] : [-sa * L * 0.6, 0, ca * L * 0.6];
    const u = [0, hh * 0.5, 0];
    const n = norm([ca, 0.5, sa]), ao = 0.6 + 0.4 * q, k = 0.85 + 0.3 * R();
    B.card(c, r, u, c, r, u, n, SPR.needle, SPR.needle, mul(WHITE, ao * k), mul(WHITE, ao * k), [Math.pow(y / H, 2), 0.22, i * 0.7]);
  }
  return B;
}

// ---- forest tree: koa / ohia (A) | eucalyptus (B) --------------------------------------------------------------------
function buildForest() {
  const B = new Builder(), R = lcg(505);
  const barkA = srgb(88, 78, 68), barkB = srgb(122, 104, 88);   // eucalyptus: the dark fibrous bark of the swamp mahogany (E. robusta) planted in Hawaii
  B.tube([{ p: [0, 0, 0], r: 0.42, col: mul(barkA, 0.8) }, { p: [0.1, 2.4, 0.05], r: 0.3, col: barkA }, { p: [0.25, 5.2, 0.1], r: 0.26, col: barkA }, { p: [0.3, 8.2, 0.1], r: 0.12, col: barkA }],
    [{ p: [0, 0, 0], r: 0.5, col: mul(barkB, 0.8) }, { p: [0.05, 5, 0], r: 0.38, col: barkB }, { p: [0.2, 11.5, 0.1], r: 0.3, col: barkB }, { p: [0.3, 18.5, 0.2], r: 0.12, col: barkB }], 6, (t) => t * t * 0.6);
  for (let l = 0; l < 4; l++) {
    const az = l / 4 * TAU + R(), ca = Math.cos(az), sa = Math.sin(az);
    B.tube([{ p: [0.2, 4.6 + l * 0.5, 0.1], r: 0.15, col: barkA }, { p: [ca * 1.6, 6.6 + l * 0.4, sa * 1.6], r: 0.1, col: barkA }, { p: [ca * 3.0, 8.6 + R(), sa * 3.0], r: 0.04, col: barkA }],
      [{ p: [0.2, 9.5 + l * 1.8, 0.1], r: 0.16, col: barkB }, { p: [ca * 1.6, 12.5 + l * 1.7, sa * 1.6], r: 0.1, col: barkB }, { p: [ca * 3.0, 15.5 + l * 1.6 + R(), sa * 3.0], r: 0.04, col: barkB }], 4, (t) => 0.3 + 0.4 * t, l);
  }
  // lumpy crowns: the cards sit on a handful of lobes, not on one ball
  const lobesA = [[0.3, 9.6, 0, 3.3], [2.5, 8.3, 1.1, 2.5], [-2.1, 8.8, -1.7, 2.7], [0.5, 11.4, 0.9, 2.2], [-0.9, 7.6, 2.5, 2.1], [1.3, 7.9, -2.5, 2.0]];
  const lobesB = [[0.4, 20.4, 0.3, 2.6], [2.6, 16.6, 1.2, 2.2], [-2.4, 18.4, -1.6, 2.3], [0.2, 23.6, 0.5, 1.9], [-1.6, 13.6, 2.2, 1.9], [1.8, 12.2, -2.2, 1.7]];
  const NL = lobesA.length, N = 54;
  const onLobe = (L, stretch, flat) => (i, u1, u2, u3) => {
    const l = L[i % NL], j = Math.floor(i / NL), a = j * 2.39996 + i * 1.3 + u1, el = Math.asin(Math.min(1, -0.35 + 1.35 * (j + 0.5) / (N / NL)));
    const o = [Math.cos(a) * Math.cos(el), Math.sin(el), Math.sin(a) * Math.cos(el)], k = 0.78 + 0.2 * u2;
    return { c: [l[0] + o[0] * l[3] * k, l[1] + o[1] * l[3] * k * stretch, l[2] + o[2] * l[3] * k], o: flat ? norm([o[0], o[1] * 0.3 + 0.05, o[2]]) : o, s: l[3] * 0.6 + 0.35 * u3, tilt: flat ? 0.3 : 0.5, ao: 0.82 + 0.18 * Math.min(1, (l[1] - L[4][1]) / 3) };
  };
  crownCards(B, N, R, onLobe(lobesA, 0.85, false), onLobe(lobesB, 1.3, true), SPR.koa, SPR.hang, [0.95, 1, 0.95], [1.12, 1.1, 1.05], 0.14);
  // ohia / koa: a few darker broad-leaved cards mixed in; for the eucalypt they repeat the hanging sprays
  crownCards(B, 12, R, onLobe(lobesA, 0.7, false), onLobe(lobesB, 1.0, true), SPR.broad, SPR.hang, [1, 1, 1], [1, 1, 1], 0.14);
  return B;
}

// ---- painted sprites for the card-only kinds ----------------------------------------------------------------------
// each returns { side(ctx, px), top(ctx, px), H0, S (side tile in metres), T (top tile in metres), crownY }
function paintedKinds() {
  const dabs = (g, R, n, inside, rad, base, v = 0.2) => {
    for (let pass = 0; pass < 3; pass++) {
      const k = [0.6, 0.85, 1.1][pass];
      for (let i = 0; i < n; i++) {
        const x = R(), y = R(); const m = inside(x, y); if (m <= 0) continue;
        const kk = k * (1 + (R() - 0.5) * 2 * v) * (0.72 + 0.4 * (1 - y));
        g.fillStyle = `rgb(${Math.min(255, base[0] * kk) | 0},${Math.min(255, base[1] * kk) | 0},${Math.min(255, base[2] * kk) | 0})`;
        g.beginPath(); g.ellipse(x, y, rad * (0.6 + 0.8 * R()), rad * 0.55 * (0.6 + 0.8 * R()), R() * Math.PI, 0, TAU); g.fill();
      }
    }
  };
  const lobed = (R, n, cx, cy, rx, ry) => { const L = []; for (let i = 0; i < n; i++) { const a = R() * TAU, d = Math.sqrt(R()) * 0.62; L.push([cx + Math.cos(a) * d * rx, cy + Math.sin(a) * d * ry, 0.3 + 0.2 * R()]); } return (x, y) => { for (const l of L) { const dx = (x - l[0]) / rx, dy = (y - l[1]) / ry; if (dx * dx + dy * dy < l[2] * l[2] * 1.7) return 1; } return 0; }; };
  // all painters work in a unit square, y down, ground at y = 1
  return {
    7: {  // hibiscus hedge / shrub
      H0: 1.8, S: 2.7, T: 2.7, crownY: 1.1,
      side(g) { const R = lcg(71), f = lobed(R, 9, 0.5, 0.7, 0.44, 0.3); dabs(g, R, 900, (x, y) => (y > 0.985 ? 0 : f(x, y) || (y > 0.72 && Math.abs(x - 0.5) < 0.4 ? 1 : 0)), 0.02, [46, 72, 38]); for (let i = 0; i < 16; i++) { const x = 0.12 + R() * 0.76, y = 0.42 + R() * 0.45; if (!f(x, y)) continue; g.fillStyle = i % 5 ? 'rgb(186,44,52)' : 'rgb(214,170,60)'; g.beginPath(); g.arc(x, y, 0.014, 0, TAU); g.fill(); } },
      top(g) { const R = lcg(72), f = lobed(R, 9, 0.5, 0.5, 0.45, 0.45); dabs(g, R, 900, f, 0.022, [48, 76, 40]); for (let i = 0; i < 10; i++) { const x = 0.15 + R() * 0.7, y = 0.15 + R() * 0.7; if (!f(x, y)) continue; g.fillStyle = 'rgb(186,44,52)'; g.beginPath(); g.arc(x, y, 0.014, 0, TAU); g.fill(); } },
    },
    8: {  // banana clump
      H0: 3.6, S: 4.0, T: 4.0, crownY: 2.6,
      side(g) {
        const R = lcg(81); g.lineCap = 'round';
        for (let s = 0; s < 5; s++) {
          const bx = 0.34 + s * 0.08 + (R() - 0.5) * 0.04, tx = bx + (s - 2) * 0.05, ty = 0.42 + R() * 0.12;
          g.strokeStyle = 'rgb(126,140,76)'; g.lineWidth = 0.035; g.beginPath(); g.moveTo(bx, 0.99); g.lineTo(tx, ty); g.stroke();
          for (let l = 0; l < 5; l++) {
            const a = -Math.PI / 2 + (l - 2) * 0.55 + (R() - 0.5) * 0.3, L = 0.3 + 0.1 * R(), ex = tx + Math.cos(a) * L, ey = ty + Math.sin(a) * L + 0.07 * Math.abs(l - 2);
            const k = 0.8 + 0.4 * R(); g.strokeStyle = `rgb(${70 * k | 0},${100 * k | 0},${46 * k | 0})`; g.lineWidth = 0.075;
            g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * L * 0.6, ty + Math.sin(a) * L * 0.8, ex, ey); g.stroke();
            g.strokeStyle = 'rgb(150,170,96)'; g.lineWidth = 0.008; g.beginPath(); g.moveTo(tx, ty); g.quadraticCurveTo(tx + Math.cos(a) * L * 0.6, ty + Math.sin(a) * L * 0.8, ex, ey); g.stroke();
          }
        }
      },
      top(g) { const R = lcg(82); g.lineCap = 'round'; for (let l = 0; l < 14; l++) { const a = l / 14 * TAU + R() * 0.3, L = 0.3 + 0.14 * R(), k = 0.8 + 0.4 * R(); g.strokeStyle = `rgb(${70 * k | 0},${100 * k | 0},${46 * k | 0})`; g.lineWidth = 0.085; g.beginPath(); g.moveTo(0.5 + Math.cos(a) * 0.05, 0.5 + Math.sin(a) * 0.05); g.lineTo(0.5 + Math.cos(a) * L, 0.5 + Math.sin(a) * L); g.stroke(); } },
    },
    9: {  // sugar cane in December (12-20 months old): jointed stalks, dry trash leaves hanging down the lower stalk, arching
          // green leaf crowns on top; wide enough to overlap its neighbours into a wall
      H0: 3.5, S: 6.2, T: 5.2, crownY: 2.7,
      side(g) {
        const R = lcg(91); g.lineCap = 'round';
        const top0 = 1 - 3.5 / 6.2;                         // ground at y = 1, the crop's top about 3.5 m up
        const stalks = [];
        for (let i = 0; i < 70; i++) {
          const bx = 0.05 + R() * 0.9, edge = Math.min(1, Math.min(bx, 1 - bx) / 0.2);
          const ty = 1 - (1 - top0) * (0.62 + 0.38 * R()) * (0.45 + 0.55 * edge), lean = (R() - 0.5) * 0.06 + (bx - 0.5) * 0.12 * (1 - edge);
          stalks.push([bx, ty, lean]);
        }
        // 1. stalks, darker toward the ground
        for (const [bx, ty, lean] of stalks) {
          const k = (0.7 + 0.4 * R()) * 0.55, purple = R() < 0.35;   // the inside of a dense crop is in shade
          g.strokeStyle = purple ? `rgb(${112 * k | 0},${86 * k | 0},${70 * k | 0})` : `rgb(${150 * k | 0},${146 * k | 0},${82 * k | 0})`; g.lineWidth = 0.006 + 0.003 * R();
          g.beginPath(); g.moveTo(bx, 0.997); g.lineTo(bx + lean, ty + 0.04); g.stroke();
        }
        // 2. dry trash leaves hanging from the lower stalk
        for (const [bx, ty, lean] of stalks) for (let l = 0; l < 3; l++) {
          const t = 0.45 + R() * 0.45, y0 = ty + (1 - ty) * t * 0.85, x0 = bx + lean * (1 - t), dx = (R() < 0.5 ? -1 : 1) * (0.03 + 0.05 * R()), k = (0.6 + 0.5 * R()) * 0.62;
          g.strokeStyle = `rgb(${142 * k | 0},${124 * k | 0},${84 * k | 0})`; g.lineWidth = 0.007 + 0.005 * R();
          g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + dx, y0 - 0.02, x0 + dx * 1.4, y0 + 0.08 + 0.06 * R()); g.stroke();
        }
        // 3. green leaf crowns: leaves rise from the top joints, arch out and droop at the tips
        for (let pass = 0; pass < 2; pass++) for (const [bx, ty, lean] of stalks) for (let l = 0; l < 6; l++) {
          const x0 = bx + lean * (1 - l * 0.08), y0 = ty + 0.03 + R() * (1 - ty) * (0.12 + 0.3 * l / 6), side = R() < 0.5 ? -1 : 1, reach = 0.05 + 0.1 * R(), rise = 0.07 + 0.14 * R();
          const k = (pass ? 0.95 : 0.65) * (0.8 + 0.4 * R()), dry = R() < 0.08;
          g.strokeStyle = dry ? `rgb(${140 * k | 0},${128 * k | 0},${78 * k | 0})` : `rgb(${74 * k | 0},${108 * k | 0},${44 * k | 0})`; g.lineWidth = 0.008 + 0.006 * R();
          g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo(x0 + side * reach * 0.4, y0 - rise, x0 + side * reach, y0 - rise * 0.45 + 0.05 * R()); g.stroke();
        }
      },
      top(g) { const R = lcg(92); g.lineCap = 'round'; for (let i = 0; i < 300; i++) { const a = R() * TAU, r0 = Math.sqrt(R()) * 0.38, L = 0.05 + 0.1 * R(), k = 0.7 + 0.5 * R(), dry = R() < 0.1; g.strokeStyle = dry ? `rgb(${140 * k | 0},${128 * k | 0},${78 * k | 0})` : `rgb(${76 * k | 0},${106 * k | 0},${46 * k | 0})`; g.lineWidth = 0.016; const x = 0.5 + Math.cos(a) * r0, y = 0.5 + Math.sin(a) * r0, b2 = R() * TAU; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(b2) * L, y + Math.sin(b2) * L); g.stroke(); } },
    },
    10: { // wild scrub bush (koa haole, lantana): twiggy, grey-green, no flowers
      H0: 2.6, S: 3.4, T: 3.2, crownY: 1.7,
      side(g) {
        const R = lcg(1001), f = lobed(R, 8, 0.5, 0.55, 0.4, 0.3); g.lineCap = 'round';
        for (let i = 0; i < 9; i++) { g.strokeStyle = 'rgb(74,64,52)'; g.lineWidth = 0.012; g.beginPath(); g.moveTo(0.5 + (R() - 0.5) * 0.1, 0.995); g.lineTo(0.5 + (R() - 0.5) * 0.6, 0.45 + R() * 0.25); g.stroke(); }
        dabs(g, R, 620, (x, y) => (y > 0.93 ? 0 : f(x, y)), 0.018, [72, 88, 54], 0.24);
      },
      top(g) { const R = lcg(1002), f = lobed(R, 8, 0.5, 0.5, 0.44, 0.44); dabs(g, R, 620, f, 0.02, [74, 90, 56], 0.24); },
    },
  };
}

/** the model builders (renderer-free geometry; for tools: metrics of each shape) */
export const BUILDERS = { buildPalm, buildBroad, buildKiawe, buildIronwood, buildForest };

// ---- impostor atlas ------------------------------------------------------------------------------------------------
// 2048 x 1024: side view A tiles (256 px) in columns 0-3, side view B in columns 4-7, three rows; top views (128 px)
// along the bottom.  v runs upward (row 0 of the data = bottom of the texture), tiles keep their "up" up.
export const ATLAS_W = 2048, ATLAS_H = 1024, TILE = 256, TOP = 128;
export function tileRect(kind, view) {   // view 0 side A, 1 side B, 2 top  ->  [u0, v0, du, dv]
  if (view === 2) return [(kind * TOP) / ATLAS_W, 0, TOP / ATLAS_W, TOP / ATLAS_H];
  const col = (kind % 4) + (view ? 4 : 0), row = Math.floor(kind / 4);
  return [(col * TILE) / ATLAS_W, (TOP * 2 + row * TILE) / ATLAS_H, TILE / ATLAS_W, TILE / ATLAS_H];
}

function bakeAtlas(app, groups, leafTex, painted, KA) {
  const renderer = app.renderer, SS = app.quality.tier === 'low' ? 1 : 2;   // supersampling, box-filtered on the CPU
  const rt = new THREE.WebGLRenderTarget(ATLAS_W * SS, ATLAS_H * SS, { depthBuffer: true, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const mat = new THREE.ShaderMaterial({
    uniforms: { uLeaf: { value: leafTex }, uVariant: { value: 0 } }, side: THREE.DoubleSide,
    vertexShader: /* glsl */`
      attribute vec3 aPos2; attribute vec2 aUv2; attribute vec3 aCol; attribute vec3 aCol2; uniform float uVariant;
      varying vec2 vUv; varying vec3 vCol; varying vec3 vObj;
      void main() { vec3 p = mix(position, aPos2, uVariant); vUv = mix(uv, aUv2, uVariant); vCol = mix(aCol, aCol2, uVariant); vObj = p;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0); }`,
    fragmentShader: /* glsl */`
      uniform sampler2D uLeaf; varying vec2 vUv; varying vec3 vCol; varying vec3 vObj;
      void main() {
        vec3 c;
        if (vUv.x >= 0.0) { vec4 t = texture2D(uLeaf, vUv); if (t.a < 0.42) discard; c = t.rgb * vCol; }
        else c = vCol * (0.86 + 0.28 * fract(sin(dot(floor(vObj * vec3(9.0, 2.5, 9.0)), vec3(12.99, 78.23, 37.72))) * 43758.55));
        c = mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
  const scene = new THREE.Scene(), cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 400);
  const meshes = groups.map((G) => { const m = new THREE.Mesh(G.geometry, mat); m.frustumCulled = false; m.visible = false; scene.add(m); return m; });
  const prev = { rt: renderer.getRenderTarget(), auto: renderer.autoClear, clear: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), tone: renderer.toneMapping, shadowAuto: renderer.shadowMap.autoUpdate };
  renderer.shadowMap.autoUpdate = false;
  renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.autoClear = false; renderer.clear(true, true, false);
  for (let kind = 0; kind < KINDS.length; kind++) {
    const KI = KINDS[kind]; if (KI.group < 0) continue;
    const S = KA[kind * 4] * KI._H0, Tm = KA[kind * 4 + 1] * KI._H0, lean = KI._lean;
    meshes.forEach((m, gi) => { m.visible = gi === KI.group; });
    mat.uniforms.uVariant.value = KI.variant;
    for (let view = 0; view < 3; view++) {
      const r = tileRect(kind, view);
      rt.viewport.set(r[0] * ATLAS_W * SS, r[1] * ATLAS_H * SS, r[2] * ATLAS_W * SS, r[3] * ATLAS_H * SS); rt.scissor.copy(rt.viewport); rt.scissorTest = true;
      renderer.setRenderTarget(rt);
      if (view === 0) { cam.left = -S / 2; cam.right = S / 2; cam.bottom = 0; cam.top = S; cam.position.set(0, 0, 200); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
      else if (view === 1) { cam.left = -S / 2; cam.right = S / 2; cam.bottom = 0; cam.top = S; cam.position.set(200, 0, 0); cam.up.set(0, 1, 0); cam.lookAt(0, 0, 0); }
      else { cam.left = -Tm / 2; cam.right = Tm / 2; cam.bottom = -Tm / 2; cam.top = Tm / 2; cam.position.set(lean, 200, 0); cam.up.set(0, 0, -1); cam.lookAt(lean, 0, 0); }
      cam.updateProjectionMatrix(); cam.updateMatrixWorld();
      renderer.render(scene, cam);
    }
  }
  rt.scissorTest = false; rt.viewport.set(0, 0, ATLAS_W * SS, ATLAS_H * SS);
  const gpu = renderer.capabilities && renderer.capabilities.isWebGL2 && renderer.extensions && renderer.extensions.has('EXT_color_buffer_float') && !(app.params && app.params.str && app.params.str('vegatlas') === 'cpu');
  let tex = null;
  if (gpu) { try { tex = resolveAtlasGPU(renderer, rt, SS, painted); } catch (e) { console.warn('[vegetation] GPU atlas resolve failed, using the CPU path', e); tex = null; } }
  if (!tex) tex = resolveAtlasCPU(renderer, rt, SS, painted);
  renderer.setRenderTarget(prev.rt); renderer.setClearColor(prev.clear, prev.alpha); renderer.autoClear = prev.auto; renderer.shadowMap.autoUpdate = prev.shadowAuto;
  rt.dispose(); mat.dispose();
  return tex;
}

/** the painted kinds' tiles (canvas 2D, CPU) written into an atlas-sized RGBA array (v upward) */
function paintTiles(painted, out) {
  const cv = document.createElement('canvas'); cv.width = TILE; cv.height = TILE;
  const g = cv.getContext('2d', { willReadFrequently: true });
  const blit = (paint, kind, view) => {
    const px = view === 2 ? TOP : TILE, r = tileRect(kind, view), x0 = Math.round(r[0] * ATLAS_W), y0 = Math.round(r[1] * ATLAS_H);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, TILE, TILE); g.setTransform(px, 0, 0, px, 0, 0);
    paint(g);
    const d = g.getImageData(0, 0, px, px).data;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const s = ((px - 1 - y) * px + x) * 4, o = ((y0 + y) * ATLAS_W + x0 + x) * 4; out[o] = d[s]; out[o + 1] = d[s + 1]; out[o + 2] = d[s + 2]; out[o + 3] = d[s + 3]; }
  };
  for (const [k, P] of Object.entries(painted)) { blit(P.side, +k, 0); blit(P.side, +k, 1); blit(P.top, +k, 2); }
}

function atlasTexture(tex) {
  tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 2; tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.flipY = false;
  return tex;
}

/**
 * The atlas resolved on the GPU (no read-back): 2x2 alpha-weighted box filter + painted tiles -> per-tile mean colour of
 * the opaque texels -> transparent texels take the mean -> an sRGB render target with mip-maps whose texture IS the atlas.
 * Same arithmetic as the CPU path (integer byte maths, truncation where the CPU stores into bytes).
 */
function resolveAtlasGPU(renderer, rt, SS, painted) {
  const paint = new Uint8Array(ATLAS_W * ATLAS_H * 4);
  paintTiles(painted, paint);
  const paintTex = new THREE.DataTexture(paint, ATLAS_W, ATLAS_H, THREE.RGBAFormat, THREE.UnsignedByteType);
  paintTex.minFilter = paintTex.magFilter = THREE.NearestFilter; paintTex.generateMipmaps = false; paintTex.flipY = false; paintTex.needsUpdate = true;
  let mask = 0; for (const k of Object.keys(painted)) mask |= 1 << +k;
  const NK = KINDS.length, NT = NK * 3;
  const base = new THREE.WebGLRenderTarget(ATLAS_W, ATLAS_H, { depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const means = new THREE.WebGLRenderTarget(NT, 1, { type: THREE.FloatType, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
  const final = new THREE.WebGLRenderTarget(ATLAS_W, ATLAS_H, { depthBuffer: false, stencilBuffer: false, generateMipmaps: true, colorSpace: THREE.SRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, anisotropy: 2 });
  const TILEOF = /* glsl */`
    const int NK = ${NK};
    // atlas texel -> tile index kind * 3 + view, or -1 (layout of tileRect)
    int tileOf(ivec2 p) {
      if (p.y < ${TOP}) { int k = p.x / ${TOP}; return k < NK ? k * 3 + 2 : -1; }
      if (p.y >= ${TOP * 2}) { int row = (p.y - ${TOP * 2}) / ${TILE}, col = p.x / ${TILE}, k = row * 4 + col % 4; if (row < 3 && k < NK) return k * 3 + (col >= 4 ? 1 : 0); }
      return -1;
    }`;
  const VS = /* glsl */`in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;
  const pass = (fs, uniforms) => new THREE.RawShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: VS,
    fragmentShader: `precision highp float; precision highp int; precision highp sampler2D;
${TILEOF}
${fs}` });
  const mBase = pass(/* glsl */`
    uniform sampler2D uBig; uniform sampler2D uPaint; uniform int uSS; uniform int uMask; out vec4 o;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy); int t = tileOf(p);
      if (t >= 0 && ((uMask >> (t / 3)) & 1) == 1) { o = texelFetch(uPaint, p, 0); return; }
      vec3 c = vec3(0.0); float a = 0.0;
      for (int j = 0; j < uSS; j++) for (int i = 0; i < uSS; i++) {
        vec4 s = floor(texelFetch(uBig, p * uSS + ivec2(i, j), 0) * 255.0 + 0.5);
        c += s.rgb * s.a; a += s.a;
      }
      o = a > 0.0 ? vec4(floor(c / a), floor(a / float(uSS * uSS))) / 255.0 : vec4(0.0);
    }`, { uBig: { value: rt.texture }, uPaint: { value: paintTex }, uSS: { value: SS }, uMask: { value: mask } });
  const mMean = pass(/* glsl */`
    uniform sampler2D uBase; out vec4 o;
    void main() {
      int t = int(gl_FragCoord.x), k = t / 3, v = t - k * 3, px = v == 2 ? ${TOP} : ${TILE};
      ivec2 o0 = v == 2 ? ivec2(k * ${TOP}, 0) : ivec2(((k % 4) + (v == 1 ? 4 : 0)) * ${TILE}, ${TOP * 2} + (k / 4) * ${TILE});
      vec4 s = vec4(0.0);
      for (int y = 0; y < px; y++) for (int x = 0; x < px; x++) {
        vec4 b = floor(texelFetch(uBase, o0 + ivec2(x, y), 0) * 255.0 + 0.5);
        if (b.a > 128.0) s += vec4(b.rgb, 1.0);
      }
      o = s;
    }`, { uBase: { value: base.texture } });
  const mFinal = pass(/* glsl */`
    uniform sampler2D uBase; uniform sampler2D uMeans; out vec4 o;
    vec3 dec(vec3 c) { return mix(c / 12.92, pow((c + 0.055) / 1.055, vec3(2.4)), step(0.04045, c)); }
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy); int t = tileOf(p);
      vec4 b = floor(texelFetch(uBase, p, 0) * 255.0 + 0.5);
      if (t >= 0) {
        vec4 m = texelFetch(uMeans, ivec2(t, 0), 0);
        if (m.a > 0.0) {
          vec3 mc = m.rgb / m.a;
          if (b.a == 0.0) b.rgb = floor(mc);
          else if (b.a < 255.0) { float k = b.a / 255.0; b.rgb = floor(b.rgb * k + mc * (1.0 - k)); }
        }
      }
      o = vec4(dec(b.rgb / 255.0), b.a / 255.0);   // the sRGB target encodes back to exactly these bytes
    }`, { uBase: { value: base.texture }, uMeans: { value: means.texture } });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const quad = new THREE.Mesh(geo, mBase); quad.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(quad);
  const cam = new THREE.Camera();
  for (const [m, target] of [[mBase, base], [mMean, means], [mFinal, final]]) { quad.material = m; renderer.setRenderTarget(target); renderer.render(scene, cam); }
  geo.dispose(); mBase.dispose(); mMean.dispose(); mFinal.dispose(); base.dispose(); means.dispose(); paintTex.dispose();
  const tex = atlasTexture(final.texture);
  tex.name = 'veg-atlas'; tex.userData.renderTarget = final;
  return tex;
}

/** the original CPU resolve (read-back of the supersampled render): fallback without float render targets, or ?vegatlas=cpu */
function resolveAtlasCPU(renderer, rt, SS, painted) {
  const big = new Uint8Array(ATLAS_W * SS * ATLAS_H * SS * 4);
  renderer.readRenderTargetPixels(rt, 0, 0, ATLAS_W * SS, ATLAS_H * SS, big);
  // box filter 2x2 (colour weighted by alpha)
  const out = new Uint8Array(ATLAS_W * ATLAS_H * 4), BW = ATLAS_W * SS;
  for (let y = 0; y < ATLAS_H; y++) for (let x = 0; x < ATLAS_W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const o = ((y * SS + j) * BW + x * SS + i) * 4, al = big[o + 3]; r += big[o] * al; g += big[o + 1] * al; b += big[o + 2] * al; a += al; }
    const o = (y * ATLAS_W + x) * 4;
    if (a > 0) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; out[o + 3] = a / (SS * SS); }
  }
  // painted kinds
  paintTiles(painted, out);
  // colour of fully transparent texels = mean colour of the tile (keeps mip-maps from bleeding black)
  for (let kind = 0; kind < KINDS.length; kind++) for (let view = 0; view < 3; view++) {
    const px = view === 2 ? TOP : TILE, r = tileRect(kind, view), x0 = Math.round(r[0] * ATLAS_W), y0 = Math.round(r[1] * ATLAS_H);
    let sr = 0, sg = 0, sb = 0, n = 0;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const o = ((y0 + y) * ATLAS_W + x0 + x) * 4; if (out[o + 3] > 128) { sr += out[o]; sg += out[o + 1]; sb += out[o + 2]; n++; } }
    if (!n) continue; sr /= n; sg /= n; sb /= n;
    for (let y = 0; y < px; y++) for (let x = 0; x < px; x++) { const o = ((y0 + y) * ATLAS_W + x0 + x) * 4; if (out[o + 3] === 0) { out[o] = sr; out[o + 1] = sg; out[o + 2] = sb; } else if (out[o + 3] < 255) { const k = out[o + 3] / 255; out[o] = out[o] * k + sr * (1 - k); out[o + 1] = out[o + 1] * k + sg * (1 - k); out[o + 2] = out[o + 2] * k + sb * (1 - k); } }
  }
  const tex = atlasTexture(new THREE.DataTexture(out, ATLAS_W, ATLAS_H, THREE.RGBAFormat, THREE.UnsignedByteType));
  tex.needsUpdate = true;
  return tex;
}

/**
 * Build everything.  Per-kind constants (relative to the instance height h):
 *   KA[k] = (side tile size / H0, top tile size / H0, top card height / H0, lean of the crown centre / H0)
 *   KB[k] = (crown bottom / H0 for the fake shadow, shadow opacity, contact occlusion, model H0 in metres)
 */
export function buildKit(app) {
  const t0 = performance.now();
  const leafTex = paintLeafSheet();
  const builders = [buildPalm(), buildBroad(), buildKiawe(), buildIronwood(), buildForest()];
  const ids = ['palm', 'broad', 'kiawe', 'ironwood', 'forest'];
  const groups = builders.map((b, i) => ({ id: ids[i], geometry: b.build(), triangles: b.i.length / 3, vertices: b.nv, kinds: [] }));
  const KA = new Float32Array(KINDS.length * 4), KB = new Float32Array(KINDS.length * 4);
  const SHADOW = { 0: [0.8, 0.6, 0.0], 1: [0.84, 0.58, 0.0], 2: [0.5, 0.78, 0.3], 3: [0.3, 0.85, 0.36], 4: [0.4, 0.55, 0.2], 5: [0.25, 0.6, 0.1], 6: [0.4, 0.75, 0.25], 7: [0.0, 0.7, 0.3], 8: [0.2, 0.6, 0.2], 9: [0.0, 0.6, 0.2], 10: [0.0, 0.7, 0.3], 11: [0.5, 0.6, 0.12] };
  const painted = paintedKinds();
  for (let k = 0; k < KINDS.length; k++) {
    const KI = KINDS[k]; let H0, S, T, crownY, lean = 0;
    if (KI.group >= 0) {
      const m = builders[KI.group].metrics(KI.variant === 1);
      H0 = m.H; lean = Math.abs(m.lean) > 0.5 ? m.lean : 0; S = Math.max(m.H, 2 * (m.R + 0.2)) * 1.04; T = 2 * (m.R - Math.abs(lean) * 0.5 + 0.3) * 1.04; crownY = m.crownY;
      if (KI.group === 1) crownY += 0.45 * (H0 - crownY);      // the top view of a wide crown sits near the top of the dome
      groups[KI.group].kinds[KI.variant] = k;
    } else { const P = painted[k]; H0 = P.H0; S = P.S; T = P.T; crownY = P.crownY; }
    KI._H0 = H0; KI._lean = lean;
    KA.set([S / H0, T / H0, crownY / H0, lean / H0], k * 4);
    KB.set([SHADOW[k][0], SHADOW[k][1], SHADOW[k][2], H0], k * 4);
  }
  const atlas = bakeAtlas(app, groups, leafTex, painted, KA);
  return { groups, leafTex, atlas, KA, KB, ms: performance.now() - t0 };
}
