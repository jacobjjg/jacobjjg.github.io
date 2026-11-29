// Ship construction kit - fittings: boats, cranes, catapults, floatplanes, awnings, flags, ground tackle, bitts, vents,
// accommodation ladders, boat booms, mooring hawsers.
import * as THREE from 'three';
import { Builder, DEG, V, lin } from './kit_geom.js';
import { ATLAS, CLOTH } from './kit_textures.js';
import { getShipMaterials } from './kit_materials.js';

/** ship's boats: L length, B beam, D depth (m). */
export const BOATS = {
  launch50: { L: 15.2, B: 3.7, D: 1.6 },        // 50-ft motor launch
  launch40: { L: 12.2, B: 3.4, D: 1.45 },       // 40-ft motor launch
  launch36: { L: 11.0, B: 3.1, D: 1.35 },
  motorboat40: { L: 12.2, B: 3.0, D: 1.5, cabin: true },   // 40-ft motor boat (officers)
  motorboat35: { L: 10.7, B: 2.8, D: 1.4, cabin: true },   // 35-ft motor boat / gig / barge
  whaleboat26: { L: 7.9, B: 2.2, D: 0.95, double: true },  // 26-ft motor whaleboat
  punt: { L: 4.3, B: 1.5, D: 0.5 },
  daihatsu: { L: 14.6, B: 3.4, D: 1.3 },        // IJN 14 m landing craft / cutter stand-in
  cutter9m: { L: 9.0, B: 2.5, D: 1.0, double: true },
};

/** square lattice girder between two points (crane jibs, catapult sides, radar frames) built from 4 'truss' ribbons. */
export function trussBeam(b, p0, p1, d0, d1 = d0, o = {}) {
  const a = V.norm(V.sub(p1, p0)), ref = Math.abs(a[1]) < 0.92 ? [0, 1, 0] : [0, 0, 1];
  const s = V.norm(V.cross(a, ref)), u = V.cross(s, a), band = b.atlas.bands.truss;
  const c = (p, d, i, j) => [p[0] + (s[0] * i + u[0] * j) * d / 2, p[1] + (s[1] * i + u[1] * j) * d / 2, p[2] + (s[2] * i + u[2] * j) * d / 2];
  const w = o.width ?? 1, k = [[-w, -1], [w, -1], [w, 1], [-w, 1]], upm = band.period / Math.max(0.3, (d0 + d1) / 2);
  for (let i = 0; i < 4; i++) { const e = k[i], f = k[(i + 1) % 4]; b.ribbon([c(p0, d0, e[0], e[1]), c(p1, d1, e[0], e[1])], [c(p0, d0, f[0], f[1]), c(p1, d1, f[0], f[1])], 'truss', { uPerM: upm }); }
}

function boatHull(b, t, lod, pal, cover) {
  const { L, B, D } = t, n = lod === 0 ? 9 : 4, rings = [], tops = [];
  for (let i = 0; i <= n; i++) {
    const s = i / n, z = -L / 2 + L * s;
    let hb = (B / 2) * (s < 0.42 ? 1 - Math.pow(1 - s / 0.42, 2.1) : 1);
    if (t.double) { if (s > 0.58) hb = (B / 2) * (1 - Math.pow((s - 0.58) / 0.42, 2.1)); } else if (s > 0.6) hb *= 1 - 0.22 * Math.pow((s - 0.6) / 0.4, 1.6);
    hb = Math.max(hb, 0.03);
    const rise = D * 0.5 * Math.pow(Math.max(0, 1 - s / 0.3), 2) + (t.double ? D * 0.5 * Math.pow(Math.max(0, (s - 0.7) / 0.3), 2) : 0);
    const sh = D + 0.25 * Math.pow(1 - s, 3) * D;
    rings.push([[-hb, sh, z], [-hb * 0.86, D * 0.4 + rise * 0.5, z], [0, rise, z], [hb * 0.86, D * 0.4 + rise * 0.5, z], [hb, sh, z]]);
    tops.push([[-hb, sh, z], [0, sh + (cover ? 0.32 * hb + 0.12 : -0.3 * D), z], [hb, sh, z]]);
  }
  b.mat('steel'); b.color(pal.boat);
  b.loft(rings, { capEnd: !t.double });
  if (cover) { b.mat('cloth'); b.color(lod === 0 ? 0xffffff : pal.canvas); const cv = CLOTH.canvas; b.loft(tops, { flip: true, uv: (j, i) => [j * 0.11, cv.v0 + 0.1 + 0.3 * i / 2] }); b.mat('steel'); }
  else { b.color(pal.boatInside); b.loft(tops, { flip: true }); }
  if (t.cabin && lod === 0) { b.color(pal.wood); b.box(-B * 0.34, B * 0.34, D, D + 0.95, -L * 0.12, L * 0.28, { skip: 'ny' }); b.color(pal.canvas); b.box(-B * 0.36, B * 0.36, D + 0.95, D + 1.02, -L * 0.14, L * 0.3, { skip: 'ny' }); }
}

/** a simple Vought OS2U Kingfisher floatplane in the model frame (nose -Z, origin at the centre of gravity). */
function kingfisher(b, lod, pal) {
  const up = pal.acUpper, lo = pal.acLower;
  b.mat('steel');
  if (lod >= 1) { // mid: fuselage box, wing slab, float
    b.color(up); b.box(-0.5, 0.5, -0.5, 0.6, -3.6, 5.4, { skip: '' }); b.box(-5.4, 5.4, -0.3, -0.12, -1.3, 0.6, { skip: '' });
    b.color(lo); b.box(-0.5, 0.5, -2.8, -1.8, -4.2, 3.9, { skip: '' });
    return;
  }
  const ring = (z, hw, yt, yb, n = 8) => { const r = []; for (let i = 0; i < n; i++) { const a = (i / n) * 2 * Math.PI; r.push([Math.sin(a) * hw, (yt + yb) / 2 + Math.cos(a) * (yt - yb) / 2, z]); } return r; };
  // fuselage (rings advance aft; points run clockwise seen from astern -> flip)
  b.color(up);
  b.loft([ring(-3.75, 0.5, 0.52, -0.52), ring(-3.55, 0.66, 0.68, -0.68), ring(-2.7, 0.67, 0.7, -0.68), ring(-1.2, 0.52, 0.72, -0.62), ring(1.6, 0.42, 0.6, -0.5), ring(4.0, 0.2, 0.42, -0.18), ring(5.55, 0.05, 0.36, 0.1)], { closed: true, flip: false, capStart: true, capEnd: true });
  // canopy (greenhouse)
  b.color(pal.glass);
  b.loft([[[-0.36, 0.62, -1.75], [-0.3, 1.02, -1.5], [0.3, 1.02, -1.5], [0.36, 0.62, -1.75]], [[-0.38, 0.6, 0.6], [-0.32, 1.1, 0.6], [0.32, 1.1, 0.6], [0.38, 0.6, 0.6]], [[-0.3, 0.55, 2.4], [-0.2, 0.82, 2.2], [0.2, 0.82, 2.2], [0.3, 0.55, 2.4]]], { flip: true, capStart: true, capEnd: true, smooth: false });
  // wings: upper skin blue-grey, lower light grey
  const dih = Math.tan(5.5 * DEG);
  for (const s of [-1, 1]) {
    const r = [s * 0.5, -0.2, 0], t = [s * 5.47, -0.2 + 4.97 * dih, 0.1];
    const rl = [r[0], r[1], -1.25], rt = [r[0], r[1], 0.85], tl = [t[0], t[1], -0.55], tt = [t[0], t[1], 0.55];
    const rm = [r[0], r[1] + 0.2, -0.4], tm = [t[0], t[1] + 0.09, -0.1], rb = [r[0], r[1] - 0.1, -0.4], tb = [t[0], t[1] - 0.04, -0.1];
    b.color(up);
    if (s > 0) { b.quad(rl, tl, tm, rm); b.quad(rm, tm, tt, rt); } else { b.quad(tl, rl, rm, tm); b.quad(tm, rm, rt, tt); }
    b.color(lo);
    if (s > 0) { b.quad(tl, rl, rb, tb); b.quad(tb, rb, rt, tt); } else { b.quad(rl, tl, tb, rb); b.quad(rb, tb, tt, rt); }
    // wing-tip float + struts
    const fx = s * 4.35, fy = -1.75;
    b.color(lo);
    b.loft([[[fx, fy + 0.1, -1.4], [fx, fy + 0.1, -1.4], [fx, fy + 0.1, -1.4]], [[fx - 0.2, fy + 0.3, -0.5], [fx, fy - 0.28, -0.5], [fx + 0.2, fy + 0.3, -0.5]], [[fx - 0.16, fy + 0.28, 0.5], [fx, fy - 0.1, 0.5], [fx + 0.16, fy + 0.28, 0.5]], [[fx, fy + 0.25, 1.3], [fx, fy + 0.2, 1.3], [fx, fy + 0.25, 1.3]]], { closed: true });
    b.color(up); b.tube([fx, fy + 0.3, -0.5], [fx, -0.2 + 4.35 * dih * 0.98, -0.45], 0.05, 0.05, 4); b.tube([fx, fy + 0.28, 0.4], [fx, -0.2 + 4.35 * dih * 0.98, 0.3], 0.05, 0.05, 4);
    // tailplane
    b.color(up);
    const hr = [s * 0.12, 0.42, 4.3], ht = [s * 2.1, 0.46, 4.75];
    const A = [hr[0], hr[1], 4.3], Bq = [ht[0], ht[1], 4.7], C = [ht[0], ht[1], 5.35], Dq = [hr[0], hr[1], 5.55];
    b.quad(A, Bq, C, Dq); b.quad(Bq, A, Dq, C);
  }
  // fin + rudder
  b.color(up);
  { const A = [0, 0.4, 4.0], Bq = [0, 1.95, 4.95], C = [0, 1.9, 5.7], Dq = [0, 0.3, 5.75]; b.quad(A, Bq, C, Dq); b.quad(Bq, A, Dq, C); }
  // main float
  b.color(lo);
  const fl = (z, hw, yt, yk) => [[-hw, yt, z], [-hw, yt - 0.35, z], [0, yk, z], [hw, yt - 0.35, z], [hw, yt, z]];
  b.loft([fl(-4.45, 0.04, -1.95, -2.15), fl(-3.6, 0.4, -1.78, -2.6), fl(-1.5, 0.55, -1.72, -2.85), fl(0.6, 0.55, -1.72, -2.8), fl(0.62, 0.5, -1.72, -2.55), fl(3.9, 0.06, -1.9, -2.1)], { closed: true, capEnd: true });
  b.color(up);
  for (const z of [-1.5, 0.7]) for (const s of [-1, 1]) b.tube([s * 0.3, -1.74, z], [s * 0.34, -0.55, z + 0.1], 0.06, 0.06, 4);
  b.tube([0, -1.74, -2.7], [0, -0.6, -2.2], 0.06, 0.06, 4);
  // propeller (two blades) + spinner
  b.color(0x1a1a1a);
  b.box(-0.09, 0.09, -1.35, 1.35, -3.9, -3.84, { skip: '' });
  b.color(up); b.tube([0, 0, -3.75], [0, 0, -4.0], 0.14, 0.05, 6, 'end');
  // national insignia (1941): fuselage sides, upper port wing, lower starboard wing
  for (const s of [-1, 1]) b.decal('star', [s * 0.47, 0.06, 2.3], [s, 0.12, 0], 0.85, 0.85, { lift: 0.02, color: 0xffffff });
  b.decal('star', [-3.9, -0.2 + 3.4 * dih + 0.2, -0.2], [0, 1, 0], 1.3, 1.3, { lift: 0.04, color: 0xffffff });
  b.decal('star', [3.9, -0.2 + 3.4 * dih - 0.12, -0.2], [0, -1, 0], 1.3, 1.3, { lift: 0.04, color: 0xffffff });
}

/** an all-round lamp: two crossed 'lamp' decals whose glass glows at night (aux = 1; the detail material scales it by
 *  1 - uDayFactor and the ship-lights switch).  Darkened ships (pal.lights = 0) get the fitting without the glow. */
export function lampAt(b, p, size, pal, o = {}) {
  const aux = (o.aux ?? 1) * (pal.lights ?? 1);
  b.decal('lamp', p, [1, 0, 0], size, size, { aux, lift: 0, color: 0xffffff });
  b.decal('lamp', p, [0, 0, 1], size, size, { aux, lift: 0, color: 0xffffff });
}

export const FITTINGS = {
  /** boat in its cradle.  { type (BOATS key), at: [x, y, z] (keel of the boat amidships), yaw, cover: true (canvas), cradle: true } */
  boat(ctx, o) {
    const { b, lod, pal } = ctx, t = BOATS[o.type || 'launch40'], p = ctx.pos(o.at);
    ctx.anchor('boats', [p[0], p[1] + t.D, p[2]]);
    const ex = Math.abs(Math.sin((o.yaw || 0) * DEG)), hx = (t.B / 2) * (1 - ex) + (t.L / 2) * ex, hz = (t.L / 2) * (1 - ex) + (t.B / 2) * ex;
    ctx.obstacle({ xMin: p[0] - hx, xMax: p[0] + hx, zMin: p[2] - hz, zMax: p[2] + hz, y0: p[1] - 0.5, y1: p[1] + t.D + 0.6 });
    if (lod === 2) return;
    const cover = o.cover !== false;
    const frag = ctx.frag(`boat:${o.type}:${cover}`, () => {
      boatHull(b, t, lod, pal, cover);
      if (o.cradle !== false && lod === 0) { b.mat('steel'); b.color(pal.deckSteel); for (const z of [-t.L * 0.25, t.L * 0.25]) b.box(-t.B * 0.4, t.B * 0.4, -0.45, t.D * 0.35, z - 0.12, z + 0.12, { skip: '' }); }
    });
    b.at(p[0], p[1] + 0.45, p[2], () => b.stamp(frag), o.yaw || 0);
  },

  /**
   * Crane / derrick.  { at, post (height of the king post), postR, jib (length), jibAngle (deg above horizontal), train (deg, 0 = jib toward the bow),
   *   jibFrom (height of the jib heel on the post), depth (lattice depth at the heel), house: [w, h, d] machinery house, type: 'boat' | 'aircraft' }
   */
  crane(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), H = o.post || 12, jl = o.jib || 14, ja = (o.jibAngle ?? 35) * DEG;
    ctx.anchor('cranes', [p[0], p[1] + H, p[2]]);
    ctx.obstacle({ xMin: p[0] - 1.2, xMax: p[0] + 1.2, zMin: p[2] - 1.2, zMax: p[2] + 1.2, y0: p[1], y1: p[1] + H });
    const col = o.color ?? ctx.paint(p[1] + H * 0.5);
    b.push(); b.translate(p[0], p[1], p[2]); b.yaw(o.train || 0);
    b.mat('steel'); b.color(col);
    const heel = [0, o.jibFrom ?? 1.6, -0.6], tip = [0, heel[1] + Math.sin(ja) * jl, heel[2] - Math.cos(ja) * jl], d = o.depth || 1.3;
    if (lod === 2) { if (H > 8) { b.tube([0, 0, 0], [0, H, 0], 0.45, 0.3, 3); b.tube(heel, tip, 0.4, 0.2, 3); } b.pop(); return; }
    if (o.house) { const [w, h, dd] = o.house; b.box(-w / 2, w / 2, 0, h, -dd / 2, dd / 2); }
    if (o.type === 'aircraft') trussBeam(b, [0, 0, 0], [0, H, 0], 1.5, 1.0); else b.tube([0, 0, 0], [0, H, 0], o.postR || 0.5, (o.postR || 0.5) * 0.7, lod === 0 ? 10 : 6);
    b.color(col);
    trussBeam(b, heel, tip, d, d * 0.45);
    b.mat('steel'); b.color(col);
    if (lod === 0) {
      b.box(-0.35, 0.35, tip[1] - 0.3, tip[1] + 0.3, tip[2] - 0.3, tip[2] + 0.3, { skip: '' });
      b.color(pal.rigging);
      b.line([0, H, 0], tip); b.line([0.25, H, 0], [0.25, tip[1], tip[2]]);       // topping lift
      b.line([0, tip[1] - 0.3, tip[2]], [0, Math.max(2.2, tip[1] - jl * 0.45), tip[2]]);                 // hoist fall
      b.mat('steel'); b.color(col); b.box(-0.18, 0.18, Math.max(1.7, tip[1] - jl * 0.45 - 0.5), Math.max(2.2, tip[1] - jl * 0.45), tip[2] - 0.18, tip[2] + 0.18, { skip: '' });
    }
    b.pop();
  },

  /**
   * Aircraft catapult (powder / compressed air, on a turntable).
   * { at: [x, y, z] pivot on the deck or turret top, length (20.7 = 68 ft), train (deg, 0 = toward the bow), height (rail above `at`), width,
   *   plane: 'os2u' | null, planeAt (0 aft end .. 1 forward end), planeYaw, part }
   */
  catapult(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), L = o.length || 20.7, h = o.height ?? 1.9, w = o.width || 1.5, d = Math.min(1.25, h * 0.7);
    ctx.anchor('catapults', { pos: [p[0], p[1] + h, p[2]], train: o.train || 0, length: L });
    ctx.obstacle({ xMin: p[0] - 2, xMax: p[0] + 2, zMin: p[2] - 2, zMax: p[2] + 2, y0: p[1], y1: p[1] + h });
    const col = o.color ?? ctx.paint(p[1]);
    b.push(); b.translate(p[0], p[1], p[2]); b.yaw(o.train || 0);
    b.mat('steel'); b.color(col);
    if (lod < 2) {
      b.cyl({ y0: 0, y1: h - d, r: 1.7, r1: 1.35, seg: lod === 0 ? 14 : 8 });
      // side lattice + solid track
      for (const s of [-1, 1]) b.ribbon([[s * w / 2, h - d, -L / 2 + 1.2], [s * w / 2, h - d, L / 2 - 1.2]], [[s * w / 2, h, -L / 2], [s * w / 2, h, L / 2]], 'truss', { uPerM: b.atlas.bands.truss.period / d });
      b.mat('steel'); b.color(col);
      b.box(-w / 2, w / 2, h - 0.08, h, -L / 2, L / 2, { skip: '' });
      b.box(-w / 2, w / 2, h - d - 0.06, h - d, -L / 2 + 1.2, L / 2 - 1.2, { skip: '' });
      if (lod === 0) { b.color(pal.deckSteel); for (const s of [-1, 1]) b.box(s * 0.42 - 0.05, s * 0.42 + 0.05, h, h + 0.09, -L / 2, L / 2, { skip: 'ny' }); }
    }
    if (o.plane && lod < 2) {
      const f = o.planeAt ?? 0.3, z = L / 2 - f * L;
      b.mat('steel'); b.color(col);
      if (lod === 0) b.box(-0.55, 0.55, h + 0.05, h + 0.5, z - 1.4, z + 1.4, { skip: 'ny' });   // launching car
      b.push(); b.translate(0, h + 0.5 + 2.86, z); b.yaw(o.planeYaw || 0);
      b.part(o.planePart || 'aircraft', () => kingfisher(b, lod, pal));
      b.pop();
    }
    b.pop();
  },

  /** floatplane parked on deck / dolly.  { type: 'os2u', at: [x, y, z] (float keel resting height), yaw } */
  floatplane(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at);
    if (lod === 2) return;
    b.push(); b.translate(p[0], p[1] + 2.86 + (o.lift ?? 0.4), p[2]); b.yaw(o.yaw || 0); kingfisher(b, lod, pal); b.pop();
  },

  /**
   * Canvas awning rigged over a stretch of the main deck (in-port routine).
   * { z0, z1, height (2.4 m above the deck), inset (edge distance inside the deck edge), halfWidth (cap), ridge (rise at the centreline), spacing (stanchions), y (deck override) }
   */
  awning(ctx, o) {
    const { b, lod, pal, hull } = ctx, z0 = o.z0, z1 = o.z1, hgt = o.height ?? 2.4, inset = o.inset ?? 0.5, ridge = o.ridge ?? 0.55, sp = o.spacing ?? 3.4;
    const nz = lod === 0 ? Math.max(2, Math.round((z1 - z0) / (sp / 2))) : lod === 1 ? Math.max(2, Math.round((z1 - z0) / 7)) : 1;
    const cv = CLOTH.canvas, rings = [], edge = [];
    const yDeck = (z) => o.y ?? hull.deckY(z);
    for (let j = 0; j <= nz; j++) {
      const z = z0 + (z1 - z0) * (j / nz), e = Math.max(0.5, Math.min(o.halfWidth ?? 1e9, hull.deckEdge(z) - inset)), yd = yDeck(z) + hgt;
      const sag = lod === 0 ? 0.1 * (j % 2) : 0;       // scallop between stanchions
      rings.push([[-e, yd - sag, z], [-e * 0.5, yd + ridge * 0.5 - 0.07 - sag * 0.5, z], [0, yd + ridge, z], [e * 0.5, yd + ridge * 0.5 - 0.07 - sag * 0.5, z], [e, yd - sag, z]]);
      edge.push([e, yd, z, yDeck(z)]);
    }
    b.mat('cloth'); b.color(o.color ?? (lod === 0 ? 0xffffff : pal.canvas));
    b.loft(rings, { flip: true, uv: (j, i) => [rings[j][0][2] * cv.uPerM, cv.v0 + (cv.v1 - cv.v0) * (0.08 + 0.84 * i / 4)] });
    if (lod === 0) {
      b.mat('steel'); b.color(pal.hull);
      for (let j = 0; j <= nz; j += 2) { const e = edge[j]; for (const s of [-1, 1]) b.tube([s * e[0], e[3], e[2]], [s * e[0], e[1] + 0.05, e[2]], 0.04, 0.04, 4); b.tube([0, e[3], e[2]], [0, e[1] + ridge, e[2]], 0.05, 0.05, 4); }
      b.color(pal.rigging);
      b.line([0, edge[0][1] + ridge + 0.03, z0], [0, edge[nz][1] + ridge + 0.03, z1]);
    }
    b.mat('steel');
  },

  /**
   * Flagstaff / jackstaff with a flag.  { at, height, rake (deg, + = leaning aft), flag: 'us48' | 'jack48' | 'ijn' | 'hinomaru' | null, size: [fly, hoist] m,
   *   fly: [x, y, z] direction the flag streams (default aft), flagPart: name of the part holding the flag (e.g. 'ensign') so it can be hidden before colours }
   */
  flagstaff(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), H = o.height || 6, dz = Math.tan((o.rake || 0) * DEG) * H, top = [p[0], p[1] + H, p[2] + dz];
    ctx.anchor('flags', { pos: top, flag: o.flag || null });
    if (lod === 2) return;
    b.mat('steel'); b.color(o.color ?? pal.hull);
    b.tube(p, top, 0.06, 0.035, 5);
    if (lod === 0) b.sphere(top, 0.07, { seg: 5, rings: 3 });
    if (o.light) lampAt(b, [top[0], top[1] + 0.22, top[2]], lod === 0 ? 0.34 : 0.7, pal);   // anchor light (all-round white)
    if (!o.flag) return;
    const [fw, fh] = o.size || [2.9, 1.52], uv = CLOTH.flags[o.flag], f = V.norm(o.fly || [0.25, 0, 1]);
    const draw = () => {
      if (lod === 1) { b.decal(o.flag.startsWith('us') || o.flag.startsWith('jack') ? 'usflag' : 'jpflag', [top[0] + f[0] * fw / 2, top[1] - fh / 2 - 0.1, top[2] + f[2] * fw / 2], [f[2], 0, -f[0]], fw, fh * 1.6, { lift: 0, color: 0xffffff }); return; }
      b.mat('cloth'); b.color(0xffffff);
      const nx = 8, ny = 3, n = [f[2], 0, -f[0]], ids = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const s = i / nx, t = j / ny, droop = 0.18 * fw * s * s;
        b.aux(s * fw);
        ids.push(b.v(top[0] + f[0] * fw * s, top[1] - 0.12 - fh * t - droop, top[2] + f[2] * fw * s, n[0], n[1], n[2], uv[0] + (uv[2] - uv[0]) * s, uv[3] + (uv[1] - uv[3]) * t));
      }
      b.aux(0);
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i; b.quadi(ids[a], ids[a + nx + 1], ids[a + nx + 2], ids[a + 1]); }
      b.mat('steel');
    };
    if (o.flagPart) b.part(o.flagPart, draw, top); else draw();
  },

  /**
   * Anchors in their hawse pipes, chain cables across the forecastle, capstans.
   * { z (hawse position), y (height above the waterline), sides: [1, -1] (which bows carry an anchor), capstanZ, lockerZ, chainX (half spacing on deck) }
   */
  groundTackle(ctx, o) {
    const { b, lod, pal, hull } = ctx;
    if (lod !== 0) return;
    const y = o.y ?? hull.deckY(o.z) * 0.55, cz = o.capstanZ ?? o.z + 14, lz = o.lockerZ ?? cz + 3.5;
    for (const s of (o.sides || [1, -1])) {
      const sd = hull.side(o.z, y), P = [s * sd.p[0], sd.p[1], sd.p[2]], N = [s * sd.n[0], sd.n[1], sd.n[2]];
      b.decal('vent', P, N, 1.5, 1.5, { lift: 0.05, color: pal.hull });
      // stockless anchor hanging at the hawse
      b.mat('steel'); b.color(0x2a2b2d);
      const o1 = [P[0] + N[0] * 0.28, P[1] - 0.2, P[2] + N[2] * 0.28], o2 = [o1[0] + N[0] * 0.05, o1[1] - 2.3, o1[2] + 0.5];
      b.tube(o1, o2, 0.17, 0.2, 6);
      for (const k of [-1, 1]) { const tx = -N[2] * k, tz = N[0] * k; b.tube([o2[0], o2[1], o2[2]], [o2[0] + tx * 0.9 + N[0] * 0.12, o2[1] + 1.25, o2[2] + tz * 0.9], 0.24, 0.07, 5); }
      b.tube([o2[0] - N[2] * 0.95, o2[1] - 0.05, o2[2] + N[0] * 0.95], [o2[0] + N[2] * 0.95, o2[1] - 0.05, o2[2] - N[0] * 0.95], 0.2, 0.2, 5, true);
      // chain on deck: hawse deck opening -> wildcat -> chain pipe
      const dy = (z) => hull.deckY(z) + 0.1, cx = o.chainX ?? Math.min(2.6, hull.deckEdge(cz) * 0.4);
      const hx = Math.max(0.5, hull.deckEdge(o.z + 2.5) - 1.3), a = [s * hx, dy(o.z + 2.5), o.z + 2.5], c = [s * cx, dy(cz), cz], e = [s * cx * 0.8, dy(lz), lz];
      b.color(0x232426); b.pipe([a, [(a[0] + c[0]) / 2, dy((a[2] + c[2]) / 2), (a[2] + c[2]) / 2], c, e], 0.1, 5);
      b.decal('hole', [a[0], a[1] - 0.06, a[2]], [0, 1, 0], 1.0, 1.4);
      b.color(pal.hull);
      b.at(c[0], hull.deckY(cz), c[2], () => b.lathe([[0.75, 0], [0.75, 0.12], [0.42, 0.3], [0.38, 0.75], [0.62, 0.95], [0.62, 1.08], [0, 1.12]], { seg: 10 }));
    }
  },

  /** mooring bitts and chocks along the deck edge.  { zs: [z, ...] (pairs on both sides), inset } */
  bitts(ctx, o) {
    const { b, lod, pal, hull } = ctx;
    if (lod !== 0) return;
    const frag = ctx.frag('bitts', () => {
      b.mat('steel'); b.color(pal.hull);
      b.box(-0.3, 0.3, 0, 0.08, -0.85, 0.85, { skip: 'ny' });
      for (const z of [-0.5, 0.5]) b.lathe([[0.19, 0.08], [0.19, 0.55], [0.27, 0.62], [0.27, 0.7], [0, 0.74]], { seg: 7, z });
    });
    const chock = ctx.frag('chock', () => { b.mat('steel'); b.color(pal.hull); b.box(-0.14, 0.14, 0, 0.3, -0.6, -0.4, { skip: 'ny' }); b.box(-0.14, 0.14, 0, 0.3, 0.4, 0.6, { skip: 'ny' }); b.box(-0.14, 0.14, 0, 0.1, -0.4, 0.4, { skip: 'ny' }); });
    for (const z of o.zs) for (const s of [-1, 1]) {
      const e = hull.deckEdge(z), y = hull.deckY(z);
      b.at(s * (e - (o.inset ?? 1.3)), y, z, () => b.stamp(frag));
      b.at(s * (e - 0.2), y, z + 1.6, () => b.stamp(chock));
    }
  },

  /** ventilators.  { type: 'mushroom' | 'cowl', at: [[x, y|null, z, height, radius, yaw], ...], mirror: true } */
  vents(ctx, o) {
    const { b, lod, pal } = ctx;
    if (lod !== 0) return;
    for (const v of o.at) {
      const h = v[3] || 1.2, r = v[4] || 0.35;
      const one = (x, yaw) => {
        const p = ctx.pos([x, v[1], v[2]]);
        b.mat('steel'); b.color(o.color ?? ctx.paint(p[1]));
        if (o.type === 'cowl') {
          b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + h, r: r * 0.7, seg: 7 });
          b.at(p[0], p[1] + h, p[2], () => { b.sphere([0, 0.1, 0], r * 1.25, { seg: 8, rings: 4, v0: 0.2 }); b.decal('hole', [0, 0.15, -r * 1.05], [0, 0.15, -1], r * 1.9, r * 1.9, { lift: 0.02 }); }, yaw);
        } else b.lathe([[r * 0.6, p[1]], [r * 0.6, p[1] + h * 0.72], [r * 1.25, p[1] + h * 0.78], [r * 1.1, p[1] + h * 0.94], [0, p[1] + h]], { seg: 8, x: p[0], z: p[2] });
      };
      one(v[0], v[5] || 0);
      if (o.mirror !== false && v[0] !== 0) one(-v[0], -(v[5] || 0));
    }
  },

  /** accommodation ladder down the ship's side.  { side: 1 | -1, z (top platform), len (horizontal run, m; the ladder leads aft for len > 0) } */
  accomLadder(ctx, o) {
    const { b, lod, pal, hull } = ctx;
    if (lod !== 0) return;
    const s = o.side || 1, z0 = o.z, run = o.len ?? 9, yd = hull.deckY(z0), x0 = hull.deckEdge(z0), xo = x0 + 0.75, yl = 0.75, n = 14;
    b.mat('steel'); b.color(pal.deckSteel);
    const X = (x) => s * x;
    b.box(Math.min(X(x0 - 0.1), X(xo + 0.55)), Math.max(X(x0 - 0.1), X(xo + 0.55)), yd - 0.1, yd, z0 - 1.3, z0 + 0.1, { skip: '' });
    b.box(Math.min(X(xo - 0.5), X(xo + 0.55)), Math.max(X(xo - 0.5), X(xo + 0.55)), yl - 0.1, yl, z0 + run, z0 + run + 1.5, { skip: '' });
    for (let i = 0; i < n; i++) { const f = (i + 0.5) / n, y = yd + (yl - yd) * f, z = z0 + run * f; b.box(Math.min(X(xo - 0.42), X(xo + 0.42)), Math.max(X(xo - 0.42), X(xo + 0.42)), y - 0.02, y + 0.02, z - 0.16, z + 0.16, { skip: '' }); }
    b.color(pal.hull);
    for (const dx of [-0.45, 0.45]) { b.tube([X(xo + dx), yd - 0.12, z0], [X(xo + dx), yl - 0.12, z0 + run], 0.06, 0.06, 4); b.fence([[X(xo + dx), yd, z0], [X(xo + dx), yl, z0 + run]], { height: 0.95, snap: false }); }
    b.color(pal.rigging); b.line([X(xo), yl, z0 + run + 0.7], [X(x0 - 0.3), yd + 2.6, z0 + run * 0.55]); b.line([X(x0 - 0.3), yd, z0 + run * 0.55], [X(x0 - 0.3), yd + 2.6, z0 + run * 0.55]);
    // gangway lamp on a stanchion at the head of the ladder (lit at night in port)
    b.mat('steel'); b.color(pal.hull); b.tube([X(x0 - 0.25), yd, z0 - 1.1], [X(x0 - 0.25), yd + 2.3, z0 - 1.1], 0.035, 0.035, 4);
    lampAt(b, [X(x0 - 0.25), yd + 2.42, z0 - 1.1], 0.3, pal);
  },

  /** boat boom rigged out from the ship's side.  { side, z, len (12), y (height above the waterline at the heel), boats: true | [BOATS keys] (boats afloat at the boom, part 'boomboats') } */
  boom(ctx, o) {
    const { b, lod, pal, hull } = ctx;
    if (lod !== 0) return;
    const s = o.side || 1, z = o.z, yd = hull.deckY(z), y = o.y ?? yd - 0.9, x0 = hull.halfBreadth(z, y), L = o.len || 12;
    b.mat('steel'); b.color(pal.hull);
    b.tube([s * x0, y, z], [s * (x0 + L), y + 0.4, z], 0.13, 0.08, 5);
    b.color(pal.rigging);
    b.line([s * (x0 + L), y + 0.4, z], [s * (hull.deckEdge(z) - 0.2), yd + 3.2, z]); b.line([s * (hull.deckEdge(z) - 0.2), yd, z], [s * (hull.deckEdge(z) - 0.2), yd + 3.2, z]);
    b.line([s * (x0 + L), y + 0.4, z], [s * hull.deckEdge(z - 14), hull.deckY(z - 14), z - 14]); b.line([s * (x0 + L), y + 0.4, z], [s * hull.deckEdge(z + 14), hull.deckY(z + 14), z + 14]);
    b.color(pal.manila || 0xa58e62);
    for (const f of [0.55, 0.9]) b.line([s * (x0 + L * f), y + 0.4 * f, z], [s * (x0 + L * f), 0.2, z]);
    // ship's boats lying at the boom on their painters (in-port routine): part 'boomboats', hidden by the ships system
    // once the ship lists, settles or gets under way (they are drawn at the model waterline)
    const boats = o.boats === true ? ['launch40', 'whaleboat26'] : (o.boats || []);
    if (boats.length) b.part(o.boatsPart || 'boomboats', () => {
      boats.forEach((type, i) => {
        const t = BOATS[type], f = boats.length === 1 ? 0.9 : 0.55 + 0.35 * (i / (boats.length - 1)), bx = s * (x0 + L * f + (i ? 0 : 0.4)), bz = z + t.L / 2 + 0.8 + i * 0.9;
        const frag = ctx.frag(`boat:${type}:afloat`, () => { boatHull(b, t, lod, pal, false); if (lod === 0) { b.mat('steel'); b.color(pal.wood); for (const zz of [-t.L * 0.2, t.L * 0.05, t.L * 0.28]) b.box(-t.B * 0.42, t.B * 0.42, t.D * 0.72, t.D * 0.78, zz - 0.14, zz + 0.14, { skip: '' }); } });
        b.at(bx, -t.D * 0.42, bz, () => b.stamp(frag), s * 4);
        b.color(pal.manila || 0xa58e62); b.line([s * (x0 + L * f), 0.2, z], [bx, t.D * 0.62, bz - t.L / 2]);
      });
    }, [s * (x0 + L), 0, z]);
  },
};

/**
 * Mooring hawsers between pairs of points (use from the ships system: ship chocks -> quay bollards).
 * pairs: [{ a: [x,y,z], b: [x,y,z], sag (m) }]  in any common frame;  o: { radius (0.06), color, origin: [x,y,z] subtracted from all points }
 * Returns a THREE.Mesh (one draw call, steel material) positioned at o.origin.
 */
export function makeHawsers(pairs, o = {}) {
  const bld = new Builder(0); bld.atlas = ATLAS;
  const org = o.origin || [0, 0, 0], r = o.radius || 0.06;
  bld.mat('steel'); bld.color(o.color ?? 0xa58e62);
  for (const pr of pairs) {
    const a = V.sub(pr.a, org), c = V.sub(pr.b, org), n = pr.segments || 8, sag = pr.sag ?? V.len(V.sub(c, a)) * 0.05, pts = [];
    for (let i = 0; i <= n; i++) { const t = i / n; pts.push([a[0] + (c[0] - a[0]) * t, a[1] + (c[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (c[2] - a[2]) * t]); }
    bld.pipe(pts, r, 5);
  }
  const g = bld.geometries().steel;
  const mesh = new THREE.Mesh(g, getShipMaterials().steel);
  mesh.position.set(org[0], org[1], org[2]); mesh.name = 'hawsers'; mesh.castShadow = false; mesh.receiveShadow = true;
  return mesh;
}
void lin;
