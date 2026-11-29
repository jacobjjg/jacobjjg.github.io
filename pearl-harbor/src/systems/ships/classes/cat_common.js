// Ship catalogue - shared helpers for classes/ijn.js, classes/us_combatants.js and classes/us_auxiliaries.js.
// Importing this module registers the extra kit components and gun presets below (idempotent).  Nothing here edits the kit.
//
//   components: cv_flightdeck, cv_hangar, cv_pillars, cv_funnel, cv_gallery, pagoda, ttubes, hull_number, kingposts, derrick, catwalk,
//               cigar, sub_sail, hullband, hullmark, dock_walls, davits
//   presets:    GUNS['12.7cm_twin_dd' | '14cm_shield' | '5in38twin' | '6in53' | '13mm' | '8cm_aa' | '3in50sub'],  TURRETS
//   builders:   merchantSpec(o) (parametric auxiliary / merchant / small craft), carrierDeckSpots(fd, o), fitDD helpers
import { registerComponent, COMPONENTS, GUNS, plan, DEG, V, spline } from '../kit.js';
import { inPoly } from '../kit_util.js';
import { PAINT } from '../palette.js';

export const Zf = (L) => (f) => (f - 0.5) * L;
const nrm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return l < 1e-9 ? [0, 1, 0] : [v[0] / l, v[1] / l, v[2] / l]; };
/** rectangle outline centred on xc (plan [x, z] points). */
export const rectAt = (xc, z0, z1, hw) => [[xc - hw, z0], [xc + hw, z0], [xc + hw, z1], [xc - hw, z1]];
/** plan.block shifted sideways to xc. */
export const blockAt = (xc, shape) => plan.block(shape).map((p) => [p[0] + xc, p[1]]);

// ---------------------------------------------------------------------------------------------------------
// gun and turret presets
// ---------------------------------------------------------------------------------------------------------
Object.assign(GUNS, {
  '12.7cm_twin_dd': { barrels: 2, spacing: 0.9, len: 5.4, r: 0.16, r1: 0.1, trunnion: 1.45, base: 'ring', baseR: 1.7, shield: 'house', house: [3.3, 2.5, 4.6], caliber: '5in', aa: false, elev: 4 },
  '14cm_shield': { barrels: 1, len: 6.2, r: 0.2, r1: 0.11, trunnion: 1.35, base: 'ring', baseR: 1.2, shield: 'house', house: [2.7, 2.2, 2.6], caliber: '5in', aa: false, elev: 3 },
  '5in38twin': { barrels: 2, spacing: 0.75, len: 4.5, r: 0.17, r1: 0.1, trunnion: 1.6, base: 'ring', baseR: 1.8, shield: 'house', house: [3.7, 2.7, 4.7], caliber: '5in', aa: true, elev: 6 },
  '6in53': { barrels: 1, len: 7.2, r: 0.22, r1: 0.13, trunnion: 1.4, base: 'pedestal', baseR: 0.7, breech: [0.7, 0.7, 1.6], caliber: '5in', aa: false, elev: 3 },
  '13mm': { barrels: 2, spacing: 0.22, len: 1.2, r: 0.035, r1: 0.025, trunnion: 1.2, base: 'pedestal', baseR: 0.3, breech: [0.5, 0.35, 0.6], caliber: '.50', aa: true, elev: 20 },
  '8cm_aa': { barrels: 1, len: 3.2, r: 0.1, r1: 0.06, trunnion: 1.4, base: 'pedestal', baseR: 0.4, breech: [0.4, 0.4, 0.9], caliber: '3in', aa: true, elev: 15 },
});
/** main-battery gunhouses for the `turret` component: spread into the item. */
export const TURRETS = {
  '36cm_twin': { guns: 2, caliber: 14, size: { w: 8.4, l: 12.0, h: 2.9 }, barrelOut: 12.6, spacing: 2.3, barbette: { r: 4.3 } },
  '20cm_twin': { guns: 2, caliber: 8, size: { w: 5.4, l: 8.2, h: 2.5 }, barrelOut: 8.2, spacing: 1.25, barbette: { r: 2.6 } },
  '8in55_triple': { guns: 3, caliber: 8, size: { w: 6.6, l: 9.4, h: 2.5 }, barrelOut: 8.6, spacing: 1.17, barbette: { r: 3.1 } },
  '6in47_triple': { guns: 3, caliber: 6, size: { w: 5.5, l: 8.0, h: 2.25 }, barrelOut: 5.6, spacing: 0.95, barbette: { r: 2.6 } },
  '6in53_twin': { guns: 2, caliber: 6, size: { w: 4.2, l: 5.4, h: 2.3 }, barrelOut: 6.2, spacing: 1.0, barbette: { r: 1.9 } },
};

// ---------------------------------------------------------------------------------------------------------
// geometry helpers
// ---------------------------------------------------------------------------------------------------------
/** skin closed rings ([[x,y,z]..] each, same count); every quad is oriented away from the ring centres, so any ring order works. */
export function skinRings(b, rings, o = {}) {
  const n = rings[0].length, s = b.cur.uvScale;
  const cs = rings.map((r) => { const c = [0, 0, 0]; for (const p of r) { c[0] += p[0]; c[1] += p[1]; c[2] += p[2]; } return [c[0] / n, c[1] / n, c[2] / n]; });
  let vv = 0;
  const ids = rings.map((r, i) => {
    if (i) vv += V.len(V.sub(cs[i], cs[i - 1]));
    let g = 0; const row = [];
    for (let j = 0; j <= n; j++) { const p = r[j % n]; if (j) g += V.len(V.sub(p, r[j - 1])); const k = nrm(V.sub(p, cs[i])); row.push(b.v(p[0], p[1], p[2], k[0], k[1], k[2], g * s, vv * s)); }
    return row;
  });
  for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < n; j++) {
    const a = rings[i][j], c = rings[i][(j + 1) % n], d = rings[i + 1][(j + 1) % n], e = rings[i + 1][j];
    let fn = V.cross(V.sub(c, a), V.sub(e, a)); if (V.len(fn) < 1e-9) fn = V.cross(V.sub(d, a), V.sub(e, a));
    const m = [(a[0] + c[0] + d[0] + e[0]) / 4 - (cs[i][0] + cs[i + 1][0]) / 2, (a[1] + c[1] + d[1] + e[1]) / 4 - (cs[i][1] + cs[i + 1][1]) / 2, (a[2] + c[2] + d[2] + e[2]) / 4 - (cs[i][2] + cs[i + 1][2]) / 2];
    const A = ids[i][j], C = ids[i][j + 1], D = ids[i + 1][j + 1], E = ids[i + 1][j];
    if ((V.dot(fn, m) >= 0) !== !!o.inside) b.quadi(A, C, D, E); else b.quadi(A, E, D, C);
  }
  const cap = (i, k) => {
    const c = cs[i], dir = nrm(V.sub(c, cs[k])), ci = b.v(c[0], c[1], c[2], dir[0], dir[1], dir[2], 0, 0), r = rings[i];
    const row = r.map((p) => b.v(p[0], p[1], p[2], dir[0], dir[1], dir[2], 0, 0));
    for (let j = 0; j < n; j++) { const p = r[j], q = r[(j + 1) % n]; const fn = V.cross(V.sub(p, c), V.sub(q, c)); if (V.dot(fn, dir) >= 0) b.tri(ci, row[j], row[(j + 1) % n]); else b.tri(ci, row[(j + 1) % n], row[j]); }
  };
  if (o.capStart) cap(0, 1);
  if (o.capEnd) cap(rings.length - 1, rings.length - 2);
}
/** flat painted strip on a deck (normal up) between (ax, az) and (bx, bz), width w, at height y. */
export function deckLine(b, ax, az, bx, bz, w, y) {
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, px = (-dz / l) * w / 2, pz = (dx / l) * w / 2;
  const P = [[ax + px, y, az + pz], [ax - px, y, az - pz], [bx - px, y, bz - pz], [bx + px, y, bz + pz]];
  const n = V.cross(V.sub(P[1], P[0]), V.sub(P[3], P[0]));
  if (n[1] >= 0) b.quad(P[0], P[1], P[2], P[3], null, [0, 1, 0]); else b.quad(P[0], P[3], P[2], P[1], null, [0, 1, 0]);
}

// katakana identification letters as stroke polylines in a unit box (x to the right, y up)
const KANA = {
  a: [[[0.1, 0.88], [0.9, 0.88], [0.62, 0.58]], [[0.5, 0.62], [0.47, 0.35], [0.2, 0.05]]],
  ka: [[[0.1, 0.7], [0.85, 0.7], [0.8, 0.1], [0.62, 0.14]], [[0.46, 0.95], [0.42, 0.5], [0.15, 0.05]]],
  sa: [[[0.05, 0.68], [0.95, 0.68]], [[0.3, 0.92], [0.3, 0.42]], [[0.7, 0.92], [0.7, 0.4], [0.45, 0.05]]],
  hi: [[[0.85, 0.7], [0.25, 0.55]], [[0.25, 0.92], [0.25, 0.15], [0.4, 0.08], [0.9, 0.08]]],
  shi: [[[0.12, 0.85], [0.3, 0.75]], [[0.08, 0.58], [0.26, 0.48]], [[0.12, 0.1], [0.6, 0.3], [0.92, 0.75]]],
  su: [[[0.15, 0.88], [0.8, 0.88], [0.5, 0.4], [0.1, 0.05]], [[0.55, 0.4], [0.9, 0.05]]],
};
export const DECK_WHITE = 0xedebe2, DECK_RED = 0xa8271e;

/**
 * Parking spots for a deck load ranged aft, wings spread: rows of two alternating with single aircraft on the centreline (wings overlap the
 * tails of the row ahead).  fd = { y, xMin, xMax, zMin (fore), zMax (aft) }.  Returns [[x, y, z, headingDeg], ...] in MODEL space,
 * index 0 = aftmost.  A deck load of n aircraft occupies spots[0 .. n-1] and takes off from index n-1 (foremost) down to 0.
 */
export function carrierDeckSpots(fd, o = {}) {
  const hw = (fd.xMax - fd.xMin) / 2, len = fd.zMax - fd.zMin, zAft = fd.zMax - (o.aftClear ?? 8.5), zFwd = fd.zMin + len / 3;
  let rows = Math.ceil((o.min ?? 41) / 1.5);
  const pitch = Math.min(o.pitch ?? 5.6, (zAft - zFwd) / (rows - 1));
  rows = Math.floor((zAft - zFwd) / pitch + 1e-6) + 1;
  const xo = Math.min(7.75, hw - (o.edge ?? 5.6)), out = [];
  for (let r = 0; r < rows; r++) { const z = zAft - r * pitch; for (const x of (r % 2 === 0 ? [xo, -xo] : [0])) out.push([+x.toFixed(2), fd.y, +z.toFixed(2), 0]); }
  return out;
}

// ---------------------------------------------------------------------------------------------------------
// aircraft-carrier components
// ---------------------------------------------------------------------------------------------------------
/**
 * Flight deck: unpainted planking, white centre / edge lines, wind-indicator fan at the bow, red-and-white striped round-down aft,
 * lifts, arrester wires, katakana letter.  Sets anchors.flightDeck / deckSpots / takeoffRun.
 * { y, z0, z1 (fore / aft ends incl. round-downs), w (half width), taperF: [len, halfWidthAtEnd], taperA, rdF, rdA (round-down lengths),
 *   lifts: [[zc, xc, w, l]..], wires: [z..], letter: 'a'|'ka'|'sa'|'hi'|'shi'|'su'|null, letterAt: [x, z], letterSize, spots: {..} }
 */
registerComponent('cv_flightdeck', (ctx, o) => {
  const { b, lod, pal } = ctx, y = o.y, w = o.w, tF = o.taperF || [24, w * 0.62], tA = o.taperA || [20, w * 0.8], rdF = o.rdF ?? 4, rdA = o.rdA ?? 8, t = o.t ?? 0.55;
  const zf = o.z0 + rdF, za = o.z1 - rdA;
  const outline = [[-tF[1], zf], [tF[1], zf], [w, zf + tF[0]], [w, za - tA[0]], [tA[1], za], [-tA[1], za], [-w, za - tA[0]], [-w, zf + tF[0]]];
  const fd = { y, xMin: -w, xMax: w, zMin: zf, zMax: za };
  const spots = carrierDeckSpots(fd, o.spots);
  ctx.anchor('flightDeck', fd); ctx.anchor('deckSpots', spots);
  ctx.anchor('takeoffRun', { start: [0, y, spots[spots.length - 1][2] - 6], end: [0, y, zf] });
  ctx.anchor('windSteam', [0, y, zf + 3]);      // the steam jet of the wind indicator (apex of the white fan on the deck)
  ctx.deck({ y, xMin: -w, xMax: w, zMin: zf, zMax: za, inside: (x, z) => inPoly(outline, x, z) });
  b.mat('steel'); b.color(pal.hull);
  b.prism(outline, y - t, y, { top: { mat: 'deck', color: pal.deckWood }, bottom: lod < 2 });
  const lift = lod === 0 ? 0.035 : lod === 1 ? 0.08 : 0.2, ym = y + lift;
  // round-downs: fore (planked, slight), aft (steel, red / white stripes)
  const dF = o.dropF ?? 0.7, dA = o.dropA ?? 1.7;
  b.mat('deck'); b.color(pal.deckWood);
  b.quad([-tF[1], y, zf], [tF[1], y, zf], [tF[1] * 0.96, y - dF, o.z0], [-tF[1] * 0.96, y - dF, o.z0]);
  b.mat('steel'); b.color(pal.hull);
  if (lod < 2) { b.quad([-tF[1] * 0.96, y - dF, o.z0], [tF[1] * 0.96, y - dF, o.z0], [tF[1] * 0.96, y - dF - t, o.z0], [-tF[1] * 0.96, y - dF - t, o.z0]); b.quad([tA[1] * 0.94, y - dA, o.z1], [-tA[1] * 0.94, y - dA, o.z1], [-tA[1] * 0.94, y - dA - t, o.z1], [tA[1] * 0.94, y - dA - t, o.z1]); }
  const ns = lod === 2 ? 5 : (o.stripes ?? 11), segs = lod === 2 ? 1 : 3;
  for (let k = 0; k < segs; k++) {
    const f0 = k / segs, f1 = (k + 1) / segs, zA = za + rdA * f0, zB = za + rdA * f1, yA = y - dA * f0 * f0, yB = y - dA * f1 * f1, wA = tA[1] * (1 - 0.06 * f0), wB = tA[1] * (1 - 0.06 * f1);
    for (let i = 0; i < ns; i++) {
      b.color(i % 2 === 0 ? DECK_RED : DECK_WHITE);
      const u0 = -1 + 2 * i / ns, u1 = -1 + 2 * (i + 1) / ns;
      b.quad([u0 * wB, yB, zB], [u1 * wB, yB, zB], [u1 * wA, yA, zA], [u0 * wA, yA, zA]);
    }
  }
  // painted markings
  b.color(DECK_WHITE);
  deckLine(b, 0, zf + 1.5, 0, za, lod === 2 ? 0.9 : 0.5, ym);
  if (lod < 2) {
    for (const s of [-1, 1]) deckLine(b, s * (w - 1.7), zf + tF[0], s * (w - 1.7), za - tA[0], 0.3, ym);
    deckLine(b, -tA[1] + 1, za - 0.4, tA[1] - 1, za - 0.4, 0.5, ym);
    const vz = zf + 3;      // steam wind indicator: fan of lines
    for (const a of [-30, -20, -10, 10, 20, 30]) { const len = Math.min(26, (tF[1] - 1) / Math.abs(Math.sin(a * DEG))); deckLine(b, 0, vz, Math.sin(a * DEG) * len, vz + Math.cos(a * DEG) * len, 0.22, ym); }
    b.color(0x33332f);
    for (const [zc, xc, lw, ll] of (o.lifts || [])) {
      const x0 = xc - lw / 2, x1 = xc + lw / 2, z0 = zc - ll / 2, z1 = zc + ll / 2;
      deckLine(b, x0, z0, x1, z0, 0.16, ym - 0.005); deckLine(b, x0, z1, x1, z1, 0.16, ym - 0.005); deckLine(b, x0, z0, x0, z1, 0.16, ym - 0.005); deckLine(b, x1, z0, x1, z1, 0.16, ym - 0.005);
    }
    if (lod === 0) for (const z of (o.wires || [])) deckLine(b, -w + 2.2, z, w - 2.2, z, 0.07, ym + 0.03);
  }
  const g = o.letter && KANA[o.letter];
  if (g && (lod < 2 || o.letterFar)) {
    const S = o.letterSize ?? 7, [cx, cz] = o.letterAt || [0, za - 14];
    b.color(DECK_WHITE);
    for (const st of g) for (let i = 0; i < st.length - 1; i++) deckLine(b, cx + (st[i][0] - 0.5) * S, cz - (st[i][1] - 0.5) * S, cx + (st[i + 1][0] - 0.5) * S, cz - (st[i + 1][1] - 0.5) * S, S * 0.085, ym + 0.004);
  }
  // deck-edge gutters / catwalk lip and the girders under the overhangs
  if (lod === 0) {
    b.mat('steel'); b.color(pal.hull);
    for (const s of [-1, 1]) b.box(s * (w + 0.02) - 0.1, s * (w + 0.02) + 0.1, y - t - 0.25, y + 0.06, zf + tF[0], za - tA[0], { skip: '' });
    for (const [zA, zB, ww] of [[zf + 1, zf + tF[0] + 8, tF[1]], [za - tA[0] - 10, za - 1, tA[1]]]) for (const x of [-ww * 0.55, 0, ww * 0.55]) b.box(x - 0.25, x + 0.25, y - t - 1.0, y - t, zA, zB, { skip: 'py' });
  }
});

/** hangar walls following the hull side.  { z0, z1, y1, y0, inset, w (max half width), portholes, doors, recess: [[z0, z1, yLo, yHi]..] (dark openings, both sides) } */
registerComponent('cv_hangar', (ctx, o) => {
  const { b, hull, lod } = ctx, n = lod === 0 ? 16 : lod === 1 ? 9 : 4, st = [];
  const xe = (z) => Math.max(1.2, Math.min(o.w ?? 99, hull.deckEdge(z) - (o.inset ?? 0.2)));
  for (let i = 0; i <= n; i++) { const z = o.z0 + (o.z1 - o.z0) * i / n; st.push([xe(z), z]); }
  const outline = st.concat(st.slice().reverse().map((p) => [-p[0], p[1]]));
  const yb = o.y0 ?? Math.min(hull.deckY(o.z0), hull.deckY(o.z1), hull.deckY((o.z0 + o.z1) / 2)) - 0.1;
  COMPONENTS.deckhouse(ctx, { outline, y0: yb, y1: o.y1, top: o.top ?? 'steel', rail: false, walk: false, far: true, portholes: o.portholes, doors: o.doors, color: o.color, smooth: 50 });
  if (lod === 0) for (const [zA, zB, yA, yB] of (o.recess || [])) for (const s of [-1, 1]) b.decal('dark', [s * (xe((zA + zB) / 2) + 0.02), (yA + yB) / 2, (zA + zB) / 2], [s, 0, 0], zB - zA, yB - yA, { lift: 0.03 });
});

/** pillars carrying the flight-deck overhangs.  { zs: [z..], y1, inset, r, x } */
registerComponent('cv_pillars', (ctx, o) => {
  const { b, hull, lod, pal } = ctx; if (lod === 2) return;
  b.mat('steel'); b.color(o.color ?? pal.hull);
  for (const z of o.zs) {
    const x = Math.min(o.x ?? 99, Math.max(0.8, hull.deckEdge(z) - (o.inset ?? 1.6))), y0 = hull.deckY(z), r = o.r ?? 0.34;
    for (const s of [-1, 1]) b.tube([s * x, y0, z], [s * x, o.y1, z], r, r, lod === 0 ? 7 : 4);
    if (lod === 0 && x > 2) { b.tube([-x, o.y1 - 0.5, z], [x, o.y1 - 0.5, z], 0.22, 0.22, 4); b.tube([-x, y0 + (o.y1 - y0) * 0.5, z], [0, o.y1 - 0.5, z], 0.12, 0.12, 4); b.tube([x, y0 + (o.y1 - y0) * 0.5, z], [0, o.y1 - 0.5, z], 0.12, 0.12, 4); }
  }
});

/**
 * Funnel led out of the hull side and curved downward (Japanese carriers).
 * { at: [x, y, z] where the trunk leaves the side (centre of the trunk), side: 1 | -1, radius (bend radius), bend (deg from horizontal, 90 = straight down),
 *   rz (half length fore-aft), rt (half thickness), stub (straight run outboard), flare, capLen }
 */
registerComponent('cv_funnel', (ctx, o) => {
  const { b, lod, pal } = ctx, p = ctx.pos(o.at), s = o.side ?? 1, R = o.radius ?? 6, th1 = (o.bend ?? 65) * DEG, rz = o.rz ?? 5, rt = o.rt ?? 2.2, stub = o.stub ?? 1.5;
  const n = lod === 0 ? 8 : lod === 1 ? 4 : 2, seg = lod === 0 ? 18 : lod === 1 ? 10 : 6, cap = o.capLen ?? 1.0;
  const ctr = (th, e) => [p[0] + s * (stub + R * Math.sin(th) + e * Math.cos(th)), p[1] - R * (1 - Math.cos(th)) - e * Math.sin(th)];
  const ring = (th, e, k) => { const c = ctr(th, e), N = [s * Math.sin(th), Math.cos(th)], r = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * 2 * Math.PI; r.push([c[0] + Math.cos(a) * rt * k * N[0], c[1] + Math.cos(a) * rt * k * N[1], p[2] + Math.sin(a) * rz * k]); } return r; };
  const fl = o.flare ?? 0.1, body = [ring(0, -stub - (o.inboard ?? 2.5), 1)];
  for (let i = 0; i <= n; i++) body.push(ring(th1 * i / n, 0, 1 + fl * i / n));
  const m = ctr(th1, cap);
  ctx.anchor('funnels', [m[0], m[1], p[2]]);
  b.mat('steel'); b.color(o.color ?? pal.hull);
  skinRings(b, body);
  b.color(pal.funnelCap);
  skinRings(b, [ring(th1, 0, 1 + fl + 0.02), ring(th1, cap, 1 + fl + 0.04)]);
  b.color(0x08090a);
  skinRings(b, [ring(th1, cap - 0.25, 1 + fl - 0.03), ring(th1, cap - 0.35, 1 + fl - 0.03)], { capStart: true });
  if (lod === 0) { b.color(o.color ?? pal.hull); for (const dz of [-rz * 0.5, rz * 0.5]) b.tube([p[0] + s * 0.2, p[1] - R * 0.9 - rt, p[2] + dz], ctr(th1 * 0.75, 0).concat([p[2] + dz]), 0.2, 0.2, 5); }
});

/** deck-edge gun gallery / sponson (one side; set mirror for both).  { side, z0, z1, y, x (inner edge), w (width outboard), guns: [{ type, z, x, train }], brace } */
registerComponent('cv_gallery', (ctx, o) => {
  const { b, lod, pal } = ctx;
  for (const s of (o.mirror ? [1, -1] : [o.side ?? 1])) {
    const xi = o.x, xo = o.x + o.w, c = Math.min(1.5, (o.z1 - o.z0) * 0.25);
    const outline = [[s * xi, o.z0], [s * xo, o.z0 + c], [s * xo, o.z1 - c], [s * xi, o.z1]];
    COMPONENTS.platform(ctx, { outline, y: o.y, t: 0.18, rail: o.rail ?? 'dodger', walk: false });
    if (lod < 2 && o.brace !== false) { b.mat('steel'); b.color(pal.hull); for (const z of [o.z0 + c, o.z1 - c]) b.tube([s * (xo - 0.3), o.y - 0.18, z], [s * (xi - 0.2), o.y - (o.drop ?? 3), z], 0.12, 0.12, 4); }
    for (const g of (o.guns || [])) COMPONENTS.gun(ctx, { type: g.type, at: [s * (g.x ?? (xi + o.w * 0.5)), o.y, g.z], train: s * (g.train ?? 90) });
  }
});

// ---------------------------------------------------------------------------------------------------------
// Japanese "pagoda" foremast: stacked bridge / control platforms on a heavy tripod.
// { at: [0, y0, z], top (height of the uppermost platform above the waterline), base: [halfWidth, length], tower: bool (Hiei: enclosed tower), part }
// ---------------------------------------------------------------------------------------------------------
registerComponent('pagoda', (ctx, o) => {
  const { b, lod, pal } = ctx, p = ctx.pos(o.at), top = o.top ?? 38, [bw, bl] = o.base || [5.2, 13], n = o.levels ?? 9, H = top - p[1], lh = H / n;
  ctx.anchor('bridge', [0, p[1] + lh * 2.4, p[2] - bl * 0.3]);
  ctx.anchor('masts', [0, top + 6, p[2]]);
  ctx.obstacle({ xMin: -bw, xMax: bw, zMin: p[2] - bl / 2, zMax: p[2] + bl / 2, y0: p[1], y1: top });
  b.mat('steel');
  if (lod === 2) {
    b.color(pal.hull);
    b.prism(plan.block({ z0: p[2] - bl / 2, z1: p[2] + bl / 2, w: bw }), p[1], top, { top: true, topOutline: plan.block({ z0: p[2] - bl * 0.34, z1: p[2] + bl * 0.18, w: bw * 0.68 }) });
    return;
  }
  // tripod behind the platforms
  b.color(pal.hull);
  b.tube([0, p[1], p[2] + 0.5], [0, top, p[2] + 0.5], 1.0, 0.8, lod === 0 ? 10 : 6);
  for (const s of [-1, 1]) b.tube([s * bw * 0.8, p[1], p[2] + bl * 0.55], [s * 0.4, top - lh, p[2] + 0.9], 0.6, 0.5, lod === 0 ? 8 : 5);
  for (let i = 0; i < n; i++) {
    const k = i / (n - 1), tp = o.taper ?? 0.3, y = p[1] + i * lh, hw = bw * (1 - tp * k) * (i % 2 && !o.tower ? 0.84 : 1), zf = p[2] - bl * (0.5 - 0.14 * k), zb = p[2] + bl * (0.36 - 0.2 * k);
    const shape = { z0: zf, z1: zb, w: hw, front: i > 1 ? 'round' : 'bevel', rf: hw * 0.7, back: 'bevel', rb: hw * 0.4 };
    const closed = o.tower ? i < n - 2 : (i < 3 || i % 2 === 0);
    if (closed) COMPONENTS.deckhouse(ctx, { shape, y0: y, h: lh, rail: false, walk: false, windows: lod === 0 && (i === 2 || i === 4 || i === n - 3) ? [{ y: lh * 0.45, h: 0.75, faces: 'front,sides' }] : null, portholes: i < 2 ? [{ y: 1.4, spacing: 2.4 }] : null });
    else { b.mat('steel'); b.color(pal.hull); b.prism(plan.block({ z0: zf + hw * 0.5, z1: zb - 0.4, w: hw * 0.5, front: 'round', rf: hw * 0.4 }), y, y + lh, {}); }
    if (!o.tower || i % 3 === 2 || i >= n - 2) COMPONENTS.platform(ctx, { shape: { ...shape, z0: zf - 0.9, z1: zb + 0.5, w: hw + 0.9, rf: hw * 0.75 }, y: y + lh, rail: 'dodger', walk: false });
  }
  // main-battery director and the 10 m rangefinder on top
  COMPONENTS.director(ctx, { type: 'mk19', at: [0, top, p[2] - 0.6], cab: [3.0, 2.2, 3.0], span: 0 });
  COMPONENTS.director(ctx, { type: 'rangefinder', at: [0, top + 2.6, p[2] - 0.2], span: o.rangefinder ?? 10 });
  b.mat('steel'); b.color(pal.hull); b.tube([0, top, p[2] + 1.6], [0, top + 9, p[2] + 2.2], 0.16, 0.08, 5);
  if (lod === 0) { b.tube([-4, top + 5, p[2] + 2], [4, top + 5, p[2] + 2], 0.07, 0.07, 4); for (const s of [-1, 1]) COMPONENTS.searchlight(ctx, { at: [s * (bw * 0.75), p[1] + lh * 5, p[2] + bl * 0.2], yaw: s * 80, size: 1.1 }); }
});

// ---------------------------------------------------------------------------------------------------------
// fittings
// ---------------------------------------------------------------------------------------------------------
/** torpedo-tube mount.  { at, n (tubes: 2..5), len, train (0 = fore-and-aft), shield: bool (IJN weather shield), mirror } */
registerComponent('ttubes', (ctx, o) => {
  const { b, lod, pal } = ctx, n = o.n ?? 4, len = o.len ?? 7.2, sp = 0.72, w = n * sp;
  const place = (p, train) => {
    ctx.obstacle({ xMin: p[0] - w / 2 - 0.3, xMax: p[0] + w / 2 + 0.3, zMin: p[2] - len / 2, zMax: p[2] + len / 2, y0: p[1], y1: p[1] + 1.8 });
    if (lod === 2) return;
    const frag = ctx.frag(`tt:${n}:${len}:${!!o.shield}`, () => {
      b.mat('steel'); b.color(pal.hull);
      b.cyl({ y0: 0, y1: 0.55, r: Math.min(1.4, w * 0.45), seg: lod === 0 ? 10 : 6 });
      for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * sp; b.tube([x, 0.95, -len / 2], [x, 0.95, len / 2], 0.31, 0.31, lod === 0 ? 8 : 5, true); }
      if (o.shield) b.box(-w / 2 - 0.25, w / 2 + 0.25, 0.5, 2.3, -1.9, 1.3, { skip: '' }); else if (lod === 0) b.box(-0.5, 0.5, 1.2, 1.9, -0.6, 0.6, { skip: '' });
    });
    b.at(p[0], p[1], p[2], () => b.stamp(frag), train);
  };
  const p = ctx.pos(o.at); place(p, o.train || 0);
  if (o.mirror && p[0] !== 0) place([-p[0], p[1], p[2]], -(o.train || 0));
});

/** white hull number on both bows.  { text: '375', z (centre), below (m under the deck edge), h (digit height) } */
registerComponent('hull_number', (ctx, o) => {
  const { b, lod, hull } = ctx; if (lod === 2 || !o.text) return;
  const h = o.h ?? 1.7, w = h * 0.62, t = String(o.text), y = hull.deckY(o.z) - (o.below ?? 1.6);
  for (const s of [1, -1]) for (let i = 0; i < t.length; i++) {
    const k = (i - (t.length - 1) / 2) * w, z = o.z - s * k, sd = hull.side(z, y), d = t.charCodeAt(i) - 48;
    if (d < 0 || d > 9) continue;
    b.decal('d' + d, [s * sd.p[0], y, z], [s * sd.n[0], sd.n[1], sd.n[2]], w * 1.25, h * 1.25, { lift: 0.04, color: o.color ?? 0xffffff });
  }
});

/** pair of kingposts with cargo booms.  { z, x (half spacing, m), h, y0, r, bar: bool (cross tree), booms: n per post (0..2), boomLen, boomDir: 1 aft | -1 fwd | 0 both } */
registerComponent('kingposts', (ctx, o) => {
  const { b, lod, pal } = ctx, y0 = o.y0 ?? ctx.deckY(o.z), h = o.h ?? 12, r = o.r ?? 0.35, x = o.x ?? 4;
  ctx.anchor('masts', [0, y0 + h, o.z]);
  for (const s of (x ? [-1, 1] : [1])) ctx.obstacle({ xMin: s * x - 0.6, xMax: s * x + 0.6, zMin: o.z - 0.6, zMax: o.z + 0.6, y0, y1: y0 + h });
  b.mat('steel'); b.color(o.color ?? ctx.paint(y0 + h * 0.6));
  if (lod === 2) { if (h > 9) for (const s of (x ? [-1, 1] : [1])) b.tube([s * x, y0, o.z], [s * x, y0 + h, o.z], r * 1.3, r, 3); return; }
  for (const s of (x ? [-1, 1] : [1])) {
    b.tube([s * x, y0, o.z], [s * x, y0 + h, o.z], r, r * 0.8, lod === 0 ? 8 : 5, 'end');
    const dirs = o.boomDir === 0 ? [-1, 1] : [o.boomDir ?? 1];
    for (let k = 0; k < (o.booms ?? 1); k++) for (const d of dirs) {
      const L = o.boomLen ?? h * 0.95, el = (o.boomElev ?? 28) * DEG, tip = [s * x * (0.45 + 0.3 * k), y0 + 1.6 + Math.sin(el) * L, o.z + d * Math.cos(el) * L];
      b.tube([s * x, y0 + 1.6, o.z + d * 0.4], tip, 0.16, 0.1, 5);
      if (lod === 0) { const c = b.color(pal.rigging); b.line([s * x, y0 + h - 0.3, o.z], tip); b.color(c); }
    }
  }
  if (x && o.bar !== false) b.tube([-x, y0 + h - 0.6, o.z], [x, y0 + h - 0.6, o.z], r * 0.6, r * 0.6, 5);
  if (x && o.top) { b.tube([0, y0 + h - 0.6, o.z], [0, y0 + h + o.top, o.z], 0.16, 0.08, 5); }
});

/** single cargo boom / derrick from a mast foot.  { at: [x, y, z], len, elev (deg), train (deg, 0 = toward the bow), to: [x,y,z] (topping-lift point) } */
registerComponent('derrick', (ctx, o) => {
  const { b, lod, pal } = ctx; if (lod === 2) return;
  const p = ctx.pos(o.at), el = (o.elev ?? 30) * DEG, tr = (o.train ?? 180) * DEG, L = o.len ?? 12;
  const tip = [p[0] + Math.sin(tr) * Math.cos(el) * L, p[1] + 1.4 + Math.sin(el) * L, p[2] - Math.cos(tr) * Math.cos(el) * L];
  b.mat('steel'); b.color(o.color ?? ctx.paint(p[1] + 2));
  b.tube([p[0], p[1] + 1.4, p[2]], tip, o.r ?? 0.17, (o.r ?? 0.17) * 0.6, 5);
  if (lod === 0 && o.to) { b.color(pal.rigging); b.line(o.to, tip); }
});

/** fore-and-aft catwalk on stanchions (tankers).  { z0, z1, y (walkway height), x, w } */
registerComponent('catwalk', (ctx, o) => {
  const { b, lod, pal } = ctx; if (lod === 2) return;
  const x = o.x ?? 0, w = (o.w ?? 1.1) / 2, y = o.y;
  b.mat('steel'); b.color(pal.hull);
  b.box(x - w, x + w, y - 0.1, y, o.z0, o.z1, { skip: '' });
  const n = Math.max(2, Math.round((o.z1 - o.z0) / 7));
  for (let i = 0; i <= n; i++) { const z = o.z0 + (o.z1 - o.z0) * i / n, yd = ctx.deckY(z); if (y - yd > 0.4) b.box(x - 0.08, x + 0.08, yd, y - 0.1, z - 0.08, z + 0.08, { skip: 'py' }); }
  if (lod === 0) { b.fence([[x - w, y, o.z0], [x - w, y, o.z1]], {}); b.fence([[x + w, y, o.z1], [x + w, y, o.z0]], {}); }
});

/** horizontal body of revolution along the ship's axis (midget submarine, floats, tanks).  { at (centre), len, r, ry, nose (fraction), tail (fraction), color } */
registerComponent('cigar', (ctx, o) => {
  const { b, lod } = ctx, p = ctx.pos(o.at), L = o.len, r = o.r, n = lod === 0 ? 12 : lod === 1 ? 7 : 4, seg = lod === 0 ? 12 : lod === 1 ? 7 : 4;
  const nf = o.nose ?? 0.2, tf = o.tail ?? 0.38, rings = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n; let k = 1;
    if (u < nf) k = Math.sqrt(Math.max(0, 1 - Math.pow(1 - u / nf, 2))); else if (u > 1 - tf) k = Math.max(0.06, 1 - Math.pow((u - (1 - tf)) / tf, 1.5) * 0.94);
    k = Math.max(k, 0.05);
    const ring = []; for (let j = 0; j < seg; j++) { const a = (j / seg) * 2 * Math.PI; ring.push([p[0] + Math.cos(a) * r * k, p[1] + Math.sin(a) * (o.ry ?? r) * k, p[2] - L / 2 + L * u]); }
    rings.push(ring);
  }
  b.mat('steel'); b.color(o.color ?? ctx.pal.hull);
  skinRings(b, rings, { capStart: true, capEnd: true });
});

/** submarine conning tower / fairwater with periscope shears.  { at: [0, y, z] (z = centre), len, w (half width), h, deck: [lenAft, h] (cigarette deck), scopes, color } */
registerComponent('sub_sail', (ctx, o) => {
  const { b, lod, pal } = ctx, p = ctx.pos(o.at), L = o.len, w = o.w ?? 1.3, h = o.h ?? 4, col = o.color ?? pal.hull;
  ctx.obstacle({ xMin: -w, xMax: w, zMin: p[2] - L / 2, zMax: p[2] + L / 2, y0: p[1], y1: p[1] + h });
  ctx.anchor('bridge', [0, p[1] + h + 0.3, p[2] - L * 0.15]);
  b.mat('steel'); b.color(col);
  const shape = (z0, z1, ww) => plan.block({ z0, z1, w: ww, front: 'round', rf: ww * 1.6, back: 'round', rb: ww * 1.2, seg: lod === 0 ? 5 : 2 });
  b.prism(shape(p[2] - L / 2, p[2] + L / 2, w), p[1], p[1] + h * 0.62, { top: { color: col }, smooth: 60 });
  b.prism(shape(p[2] - L * 0.42, p[2] + L * 0.12, w * 0.86), p[1] + h * 0.62, p[1] + h, { top: { color: col }, smooth: 60 });
  if (lod === 2) return;
  for (let i = 0; i < (o.scopes ?? 2); i++) b.tube([0, p[1] + h, p[2] - L * 0.1 + i * 1.1], [0, p[1] + h + (o.scopeH ?? 4.2) - i * 0.6, p[2] - L * 0.1 + i * 1.1], 0.16, 0.09, 5, 'end');
  if (lod === 0) {
    b.fence(plan.block({ z0: p[2] + L * 0.12, z1: p[2] + L / 2 - 0.3, w: w * 0.85 }).map((q) => [q[0], p[1] + h * 0.62, q[1]]).reverse(), { closed: true, height: 0.95 });
    for (const s of [-1, 1]) b.decal('dark', [s * (w * 0.86 + 0.01), p[1] + h * 0.9, p[2] - L * 0.2], [s, 0, 0], 1.6, 0.3, { lift: 0.02 });
  }
});

/** painted band along both hull sides (hospital-ship green band).  { y0, y1, z0, z1, color, n } */
registerComponent('hullband', (ctx, o) => {
  const { b, lod, hull } = ctx, n = o.n ?? (lod === 0 ? 30 : lod === 1 ? 14 : 6), lift = lod === 2 ? 0.12 : 0.04;
  b.mat('steel'); b.color(o.color);
  for (const s of [1, -1]) for (let i = 0; i < n; i++) {
    const zA = o.z0 + (o.z1 - o.z0) * i / n, zB = o.z0 + (o.z1 - o.z0) * (i + 1) / n;
    const P = (z, y) => { const sd = hull.side(z, y); return [s * (sd.p[0] + lift), y, z]; };
    const a = P(zA, o.y0), c = P(zB, o.y0), d = P(zB, o.y1), e = P(zA, o.y1);
    if (Math.min(a[0] * s, c[0] * s, d[0] * s, e[0] * s) < 0.3) continue;
    if (s > 0) b.quad(c, a, e, d); else b.quad(a, c, d, e);
  }
});

/** flat-coloured mark on the hull side or a wall (red cross).  { shape: 'cross', at: [z, y], size, color, x (explicit wall x; default hull side), sides } */
registerComponent('hullmark', (ctx, o) => {
  const { b, lod, hull } = ctx, [z, y] = o.at, S = o.size ?? 3, a = S / 2, t = S / 6, lift = lod === 2 ? 0.2 : 0.07;
  b.mat('steel'); b.color(o.color ?? 0xb5231f);
  for (const s of (o.sides || [1, -1])) {
    const x = (o.x ?? hull.side(z, y).p[0]) + lift;
    const q = (z0, z1, y0, y1) => { const A = [s * x, y0, z0], B = [s * x, y0, z1], C = [s * x, y1, z1], D = [s * x, y1, z0]; if (s > 0) b.quad(B, A, D, C, null, [1, 0, 0]); else b.quad(A, B, C, D, null, [-1, 0, 0]); };
    q(z - a, z + a, y - t, y + t); q(z - t, z + t, y - a, y + a);
  }
});

/** wing walls of a floating dry dock (U section).  { z0, z1, w (wall thickness), h (above the pontoon deck), y0, cranes: [z..] } */
registerComponent('dock_walls', (ctx, o) => {
  const { b, lod, pal, hull } = ctx, hb = hull.halfBeam, y0 = o.y0 ?? ctx.deckY(0), y1 = y0 + o.h;
  for (const s of [-1, 1]) {
    const x0 = s > 0 ? hb - o.w : -hb, x1 = s > 0 ? hb : -hb + o.w;
    ctx.obstacle({ xMin: x0, xMax: x1, zMin: o.z0, zMax: o.z1, y0, y1 });
    ctx.deck({ y: y1, xMin: x0, xMax: x1, zMin: o.z0, zMax: o.z1 });
    b.mat('steel'); b.color(pal.hull);
    b.box(x0, x1, y0, y1, o.z0, o.z1, { skip: 'ny py' });
    b.color(pal.deckSteel); b.box(x0, x1, y1 - 0.02, y1, o.z0, o.z1, { skip: 'ny px nx pz nz' });
    if (lod === 2) continue;
    b.color(pal.hull);
    if (lod === 0) { b.fence([[x0 + 0.1, y1, o.z0], [x0 + 0.1, y1, o.z1]].slice(), {}); b.fence([[x1 - 0.1, y1, o.z1], [x1 - 0.1, y1, o.z0]], {}); for (let z = o.z0 + 6; z < o.z1 - 4; z += 12) b.decal('door', [s > 0 ? x0 : x1, y0 + 4, z], [-s, 0, 0], 1.0, 1.9); }
    for (const z of (o.houses || [])) b.box(x0 + 0.6, x1 - 0.6, y1, y1 + 2.4, z - 3, z + 3);
  }
});

/** boat under radial davits at the deck edge.  { type, z, side | mirror, y (deck), x } */
registerComponent('davits', (ctx, o) => {
  const { b, lod, hull } = ctx;
  for (const s of (o.mirror ? [1, -1] : [o.side ?? 1])) {
    const y = o.y ?? ctx.deckY(o.z), x = o.x ?? hull.deckEdge(o.z) - 0.2, len = o.len ?? 8;
    COMPONENTS.boat(ctx, { type: o.type || 'whaleboat26', at: [s * (x + 0.5), y + 1.3, o.z], cradle: false, cover: o.cover });
    if (lod === 2) continue;
    b.mat('steel'); b.color(ctx.paint(y + 2));
    for (const dz of [-len * 0.36, len * 0.36]) { b.tube([s * (x - 0.6), y, o.z + dz], [s * (x - 0.4), y + 3.2, o.z + dz], 0.09, 0.08, 4); b.tube([s * (x - 0.4), y + 3.2, o.z + dz], [s * (x + 0.6), y + 3.5, o.z + dz], 0.08, 0.06, 4); }
  }
});

// ---------------------------------------------------------------------------------------------------------
// Parametric merchant / auxiliary / small-craft spec.
// ---------------------------------------------------------------------------------------------------------
/**
 * o = { name, key, palette, paint, info, L, beam, draught, well (freeboard of the main deck amidships), sheerF, sheerA,
 *       fc: [tEnd, rise] raised forecastle, poop: [tStart, rise], bow, stern, hull: {...overrides},
 *       houses:  [{ f0, f1, w (fraction of the half beam), n (levels), lh (level height), y0, step: [dFwd, dAft, dW] per level (fractions / m),
 *                   front, back, wood, windows: 'top'|'all'|false, ports, far, part }],
 *       funnels: [{ f, h, rx, rz, rake, y0, x, cap, casing, part }],
 *       masts:   [{ f, h, y0, r, rake, crow, yards, booms: [train deg..], boomLen, stays, part }],
 *       posts:   [{ f, x (fraction of half beam), h, booms, boomLen, boomDir, bar, top }],
 *       guns:    [{ type, f, x, y, train, mirror, tub }],   boats: [{ type, f, x, y, davits }],   cranes: [{ f, x, y, ...crane params }],
 *       ensign: false | [staffHeight],  rails: false,  tackle: false,  extra: [parts] | (Z, deckAt, hb) => [parts],  variants, regions }
 * Fractions f / t are along the overall length from the stem.  Returns a kit spec.
 */
export function merchantSpec(o) {
  const L = o.L, Z = Zf(L), hb = o.beam / 2, well = o.well ?? 3.6, fcR = o.fc ? o.fc[1] : 0;
  const fb = [[0, well + fcR + (o.sheerF ?? 1.4)], [0.2, well + fcR + (o.sheerF ?? 1.4) * 0.22], [0.5, well + fcR], [1, well + fcR + (o.sheerA ?? 0.5)]];
  const breaks = []; if (o.fc) breaks.push({ t: o.fc[0], drop: fcR }); if (o.poop) breaks.push({ t: o.poop[0], drop: -o.poop[1] });
  const deckAt = (f) => { let y = spline(fb, f); for (const k of breaks) if (f > k.t) y -= k.drop; return y; };
  const spec = {
    name: o.name, key: o.key || o.name, palette: o.palette || 'us_ms1', paint: o.paint, paintBreak: o.paintBreak, info: o.info, regions: o.regions, variants: o.variants,
    hull: {
      length: L, beam: o.beam, draught: o.draught ?? L * 0.045, freeboard: fb, breaks,
      bow: typeof o.bow === 'object' ? o.bow : { type: o.bow || 'straight', overhang: o.bow === 'clipper' ? L * 0.03 : o.bow === 'raked' ? L * 0.022 : 0.5, forefoot: L * 0.02 },
      stern: typeof o.stern === 'object' ? o.stern : { type: o.stern || 'counter', overhang: L * (o.stern === 'cruiser' ? 0.02 : 0.03), cutaway: L * 0.07 },
      entrance: 0.22, entranceN: 1.9, run: 0.24, deckEntrance: 0.17, deckEntranceN: 2.4, deckRun: 0.14, bilge: 7, flare: 1.4,
      shafts: L < 45 ? 0 : 1, propDia: Math.min(5.5, L * 0.035), deck: 'steel', boot: { lo: -0.4, hi: 0.5 }, ...(o.hull || {}),
    },
  };
  const parts = [];
  for (const h of (o.houses || [])) {
    const n = h.n ?? 1, lh = h.lh ?? 2.5, st = h.step || [0.012, 0.012, 0.7], yb = h.y0 ?? Math.min(deckAt(h.f0 + 0.002), deckAt(h.f1 - 0.002));
    for (let i = 0; i < n; i++) {
      const w = hb * (h.w ?? 0.8) - i * st[2], top = i === n - 1;
      parts.push({
        kind: 'deckhouse', part: h.part, shape: { z0: Z(h.f0 + i * st[0]), z1: Z(h.f1 - i * st[1]), w, front: h.front || (top && n > 1 ? 'round' : 'flat'), rf: h.rf ?? Math.min(w * 0.6, 3), back: h.back || 'flat', rb: h.rb },
        y0: yb + i * lh, h: lh, top: h.wood ? 'wood' : 'steel', far: h.far ?? (i === 0), color: h.color,
        windows: (h.windows === 'all' || (h.windows !== false && top && n > 1)) ? [{ y: lh * 0.45, h: 0.8, faces: h.windows === 'all' ? 'front,sides,aft' : 'front,sides' }] : null,
        portholes: h.ports === false || (top && n > 1 && h.windows !== false) ? null : [{ y: 1.45, spacing: h.portSpacing ?? 2.8 }], doors: h.doors ?? 1, rail: h.rail ?? (top ? 'dodger' : true),
      });
    }
  }
  for (const f of (o.funnels || [])) parts.push({ kind: 'funnel', part: f.part, at: [f.x || 0, f.y0 ?? null, Z(f.f)], height: f.h, rx: f.rx, rz: f.rz ?? f.rx, rx1: f.rx1, rz1: f.rz1, rake: f.rake || 0, cap: f.cap, casing: f.casing, color: f.color, pipes: f.pipes });
  for (const m of (o.masts || [])) {
    const y0 = m.y0 ?? deckAt(m.f), z = Z(m.f);
    parts.push({ kind: 'mast_pole', part: m.part, at: [0, y0, z], height: m.h, r: m.r ?? Math.max(0.2, m.h * 0.016), r1: 0.08, rake: m.rake || 0, crow: m.crow ? { y: m.h * 0.62, r: 0.7 } : null, yards: m.yards ?? [{ y: m.h * 0.78, span: m.h * 0.3 }], gaff: m.gaff ? { y: m.h * 0.6, len: 3.5 } : null, stays: m.stays ?? [[hb * 0.8, deckAt(m.f), z + 4], [hb * 0.8, deckAt(m.f), z - 4]] });
    for (const tr of (m.booms || [])) parts.push({ kind: 'derrick', at: [0, y0, z + (Math.abs(tr) > 90 ? 0.5 : -0.5)], len: m.boomLen ?? m.h * 0.7, elev: m.boomElev ?? 32, train: tr, to: [0, y0 + m.h * 0.72, z] });
  }
  for (const p of (o.posts || [])) parts.push({ kind: 'kingposts', z: Z(p.f), x: hb * (p.x ?? 0.5), h: p.h ?? 11, y0: p.y0, booms: p.booms ?? 1, boomLen: p.boomLen, boomDir: p.boomDir, bar: p.bar, top: p.top });
  for (const g of (o.guns || [])) parts.push({ kind: 'gun', type: g.type, at: [g.x || 0, g.y ?? null, Z(g.f)], train: g.train ?? 0, mirror: g.mirror, tub: g.tub, part: g.part });
  for (const c of (o.cranes || [])) parts.push({ kind: 'crane', ...c, at: [c.x || 0, c.y ?? null, Z(c.f)] });
  for (const bt of (o.boats || [])) parts.push(bt.davits ? { kind: 'davits', type: bt.type, z: Z(bt.f), y: bt.y, x: bt.x, mirror: bt.mirror ?? true } : { kind: 'boat', type: bt.type, at: [bt.x || 0, bt.y ?? null, Z(bt.f)], yaw: bt.yaw, cover: bt.cover });
  const ex = typeof o.extra === 'function' ? o.extra(Z, deckAt, hb) : o.extra;
  if (ex) parts.push(...ex);
  if (o.rails !== false) {
    const cuts = [0.012, ...breaks.map((k) => k.t), 0.99];
    for (let i = 0; i < cuts.length - 1; i++) parts.push({ kind: 'rail', deckEdge: [Z(cuts[i]) + 0.5, Z(cuts[i + 1]) - 0.5] });
  }
  if (o.tackle !== false) parts.push({ kind: 'groundTackle', z: Z(0.04), capstanZ: Z(0.085), lockerZ: Z(0.1) }, { kind: 'bitts', zs: [Z(0.07), Z(0.3), Z(0.7), Z(0.94)], inset: 0.6 });
  if (o.ensign !== false) parts.push({ kind: 'flagstaff', at: [0, null, Z(0.992)], height: (o.ensign && o.ensign[0]) || Math.max(2.4, Math.min(5.5, L * 0.035)), rake: 10, flag: o.flag || 'us48', size: L > 80 ? [2.9, 1.5] : [1.6, 0.85], flagPart: 'ensign' });
  if (o.number) parts.push({ kind: 'hull_number', text: o.number, z: Z(o.numberAt ?? 0.07), h: o.numberH ?? Math.max(0.9, Math.min(1.8, L * 0.016)), below: o.numberBelow ?? Math.max(0.9, well * 0.3) });
  spec.parts = parts.filter(Boolean);
  spec.deckAt = deckAt;
  return spec;
}

/** standard "whole ship" region + capsize variant helper: returns { regions, variants } rolling the model about the keel line. */
export function capsizeVariant(name, rollDeg, o = {}) {
  return {
    regions: { whole: { pivot: o.pivot || [0, 0, 0] } },
    variants: { [name]: { parts: { whole: { rotation: [o.pitch || 0, 0, -rollDeg], position: o.position || [0, 0, 0] }, ensign: { visible: false }, jack: { visible: false } }, damage: o.damage } },
  };
}
export { PAINT };
