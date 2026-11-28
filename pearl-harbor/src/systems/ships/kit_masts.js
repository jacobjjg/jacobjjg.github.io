// Ship construction kit - masts: pole, tripod, hyperboloid lattice "cage" masts, fighting tops, yards, rigging, radar antennas.
import { plan, DEG, shade } from './kit_geom.js';
import { railAround, eachWall } from './kit_util.js';
import { CAGE_TOP_RATIO, cageRadius } from './kit_textures.js';

/**
 * Enclosed fighting / fire-control top built upward from (x, y, z).
 * top: { levels: [{ w, d, h, shape: 'oct'|'rect'|'round', windows: true, floor: overhang (m), gap: open height below this level }],
 *        roofRail: bool, rangefinder: span, birdbath: bool (.50-cal tub on the roof), color }
 * Returns the y of the roof.
 */
export function fightingTop(ctx, top, x, y, z) {
  const { b, lod, pal } = ctx;
  let yy = y;
  b.mat('steel');
  if (lod === 2) { let w = 0, h = 0; for (const L of top.levels) { w = Math.max(w, L.w); h += L.h + (L.gap || 0); } b.color(top.color ?? ctx.paint(y + h / 2)); b.box(x - w * 0.43, x + w * 0.43, y, y + h, z - w * 0.43, z + w * 0.43); return y + h; }
  for (const L of top.levels) {
    if (L.gap) { if (lod < 2) { b.color(ctx.paint(yy)); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.tube([x + sx * L.w * 0.32, yy, z + sz * L.d * 0.32], [x + sx * L.w * 0.32, yy + L.gap, z + sz * L.d * 0.32], 0.09, 0.09, 4); } yy += L.gap; }
    const shape = L.shape || 'oct';
    const out = shape === 'rect' ? plan.rect(z - L.d / 2, z + L.d / 2, L.w / 2).map((p) => [p[0] + x, p[1]]) : shape === 'round' ? plan.ellipse(x, z, L.w / 2, L.d / 2, lod === 0 ? 14 : 8) : plan.ngon(x, z, L.w / 2 * 1.08, L.d / 2 * 1.08, 8, true);
    const col = top.color ?? ctx.paint(yy + L.h / 2);
    if (lod === 2) { b.color(col); b.prism(out, yy, yy + L.h, { top: true, smooth: 60 }); yy += L.h; continue; }
    if (L.floor) {
      const fl = shape === 'round' ? plan.ellipse(x, z, L.w / 2 + L.floor, L.d / 2 + L.floor, 14) : shape === 'rect' ? plan.rect(z - L.d / 2 - L.floor, z + L.d / 2 + L.floor, L.w / 2 + L.floor).map((p) => [p[0] + x, p[1]]) : plan.ngon(x, z, (L.w / 2 + L.floor) * 1.08, (L.d / 2 + L.floor) * 1.08, 8, true);
      b.color(col); b.prism(fl, yy - 0.12, yy, { top: { color: pal.deckSteel }, bottom: true, smooth: 60 });
      if (lod === 0 && L.floor > 0.5) railAround(ctx, fl, yy, { inset: 0.05, color: col });
    }
    b.color(col);
    b.prism(out, yy, yy + L.h, { top: { color: shade(col, 0.8) }, smooth: shape === 'round' ? 60 : 30, bottom: !!L.gap });
    if (lod === 0 && L.windows !== false) {
      const band = b.atlas.bands.windows, wy = yy + L.h * 0.5, wh = Math.min(0.75, L.h * 0.34);
      eachWall(out, (a, c, n, len) => {
        const m = 0.12, ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len, K = 0.03;
        const A0 = [a[0] + ux * m + n[0] * K, wy, a[1] + uz * m + n[1] * K], A1 = [c[0] - ux * m + n[0] * K, wy, c[1] - uz * m + n[1] * K];
        b.ribbon([A0, A1], [[A0[0], wy + wh, A0[2]], [A1[0], wy + wh, A1[2]]], 'windows', { uPerM: band.period / (wh * 1.05) });
      });
    }
    yy += L.h;
  }
  if (lod < 2) {
    const L = top.levels[top.levels.length - 1], col = top.color ?? ctx.paint(yy);
    b.mat('steel'); b.color(col);
    if (top.roofRail && lod === 0) railAround(ctx, plan.ngon(x, z, L.w / 2, L.d / 2, 8, true), yy, { inset: 0.1, color: col });
    if (top.rangefinder) { b.cyl({ x, z, y0: yy, y1: yy + 0.7, r: 0.4, seg: 6 }); b.tube([x - top.rangefinder / 2, yy + 0.8, z], [x + top.rangefinder / 2, yy + 0.8, z], 0.2, 0.2, 6, true); }
    if (top.birdbath) { const r = top.birdbath === true ? 1.5 : top.birdbath; b.cyl({ x, z, y0: yy, y1: yy + 0.5, r: 0.5, seg: 6 }); b.cyl({ x, z, y0: yy + 0.5, y1: yy + 1.55, r: r * 0.9, r1: r, seg: 12 }); b.cyl({ x, z, y0: yy + 0.5, y1: yy + 1.55, r: r * 0.9 - 0.04, r1: r - 0.04, seg: 12, inside: true }); b.cyl({ x, z, y0: yy + 0.45, y1: yy + 0.5, r: r * 0.9, seg: 12, capTop: true, capBottom: true }); }
  }
  return yy;
}

/** yards with signal halyards.  yards: [{ y, span, r, z }]  halyardTo: [x, y, z] (starboard point; mirrored) */
function yardsAndHalyards(ctx, o, x, z, yBase) {
  const { b, lod, pal } = ctx;
  if (lod === 2) return;
  for (const yd of (o.yards || [])) {
    const yy = yBase + yd.y, zz = z + (yd.z || 0), hs = yd.span / 2, r = yd.r || 0.11;
    b.mat('steel'); b.color(ctx.paint(yy));
    b.tube([x - hs, yy, zz], [x, yy, zz], r * 0.55, r, 5); b.tube([x, yy, zz], [x + hs, yy, zz], r, r * 0.55, 5);
    if (lod === 0) {
      b.color(pal.rigging);
      b.line([x - hs, yy, zz], [x, yy + 1.4, zz - 0.02]); b.line([x + hs, yy, zz], [x, yy + 1.4, zz - 0.02]);   // lifts
      if (o.halyardTo) {
        const h = o.halyardTo; b.color(pal.manila || 0xa58e62);
        for (const s of [-1, 1]) for (const f of (yd.halyards || [0.35, 0.62, 0.9])) b.line([x + s * hs * f, yy - 0.1, zz], [s * (h[0] * (0.5 + 0.5 * f)), h[1], h[2]]);
      }
    }
  }
}
function stays(ctx, o, from) {
  const { b, lod, pal } = ctx; if (lod !== 0 || !o.stays) return;
  b.color(pal.rigging);
  for (const s of o.stays) { b.line(from, s, ''); if (s[0] !== 0 && o.staysMirror !== false) b.line(from, [-s[0], s[1], s[2]], ''); }
}

export const MASTS = {
  /**
   * Tripod mast (Nevada / Pennsylvania classes after modernisation; also IJN, RN styles).
   * { at: [x, yBase, z], height (base -> underside of the top), legR, strutR, spread: [dx, dz] (strut feet: +-dx athwartships, dz aft(+)/fwd(-)),
   *   strutBase (y of the strut feet, default = at.y), top: fightingTop spec, platforms: [{ y, shape|outline, rail, lights: [[x, z, yaw]..] }],
   *   topmast: { h, r }, yards, halyardTo, stays, part }
   */
  mast_tripod(ctx, o) {
    const { b, lod } = ctx, p = ctx.pos(o.at), H = o.height, yt = p[1] + H;
    const legR = o.legR || 0.6, sR = o.strutR || 0.42, [dx, dz] = o.spread || [4, 5], sb = o.strutBase ?? p[1];
    const seg = lod === 0 ? 12 : lod === 1 ? 6 : 3;
    b.mat('steel'); b.color(ctx.paint(p[1] + H * 0.4));
    b.tube([p[0], p[1], p[2]], [p[0], yt, p[2]], legR, legR * 0.92, seg);
    for (const s of [-1, 1]) b.tube([p[0] + s * dx, sb, p[2] + dz], [p[0] + s * legR * 0.4, yt - 0.6, p[2] + Math.sign(dz) * legR * 0.5], sR, sR * 0.9, seg);
    if (lod === 0) {
      const f = -Math.sign(dz) || 1, zl = p[2] + f * (legR + 0.06);
      b.ribbon([[p[0] - 0.22, p[1] + 1, zl], [p[0] - 0.22, yt - 0.3, zl]], [[p[0] + 0.22, p[1] + 1, zl], [p[0] + 0.22, yt - 0.3, zl]], 'ladder', { snap: false });
      b.mat('steel'); b.color(ctx.paint(p[1] + H * 0.5));
      const k = 0.52, yk = sb + (yt - 0.6 - sb) * k, xk = dx * (1 - k), zk = p[2] + dz * (1 - k);
      b.tube([p[0] - xk, yk, zk], [p[0] + xk, yk, zk], 0.14, 0.14, 5); b.tube([p[0], yk, p[2]], [p[0], yk, zk], 0.14, 0.14, 5);
    }
    for (const pf of (o.platforms || [])) {
      const poly = pf.outline || plan.block(pf.shape);
      MASTS._platform(ctx, poly, pf);
    }
    let top = yt;
    if (o.top) top = fightingTop(ctx, o.top, p[0], yt, p[2] + (o.top.dz || 0));
    ctx.anchor('masts', [p[0], top, p[2]]);
    if (o.topmast && lod < 2) { b.mat('steel'); b.color(ctx.paint(top)); b.tube([p[0], top, p[2] + (o.topmast.z || 0)], [p[0], top + o.topmast.h, p[2] + (o.topmast.z || 0)], o.topmast.r || 0.14, (o.topmast.r || 0.14) * 0.6, 5); }
    yardsAndHalyards(ctx, o, p[0], p[2] + ((o.topmast && o.topmast.z) || 0), top);
    stays(ctx, o, [p[0], top + (o.topmast ? o.topmast.h * 0.9 : 0), p[2]]);
  },

  _platform(ctx, poly, pf) {
    const { b, lod, pal } = ctx;
    if (lod === 2) return;
    b.mat('steel'); b.color(ctx.paint(pf.y));
    b.prism(poly, pf.y - 0.14, pf.y, { top: { color: pal.deckSteel }, bottom: true, smooth: 60 });
    if (pf.h) { b.color(ctx.paint(pf.y)); b.prism(plan.inset(poly, pf.inset ?? 0.9), pf.y, pf.y + pf.h, { top: true }); }
    if (lod === 0 && pf.rail !== false) railAround(ctx, poly, pf.y, { inset: 0.06, band: pf.rail === 'dodger' ? 'rail2' : 'rail' });
    for (const l of (pf.lights || [])) ctx.spec && MASTS._light(ctx, [l[0], pf.y, l[1]], l[2] || 0);
  },
  _light(ctx, at, yaw) { COMPONENTS_REF.searchlight(ctx, { at, yaw }); },

  /**
   * Hyperboloid lattice "cage" mast (US battleships 1908-1941).
   * { at: [x, yBase, z], height, rBase, top: fightingTop spec, platforms: [{ y (abs), r, lights: n }], topmast, yards, halyardTo, stays, part }
   * The lattice is a ruled hyperboloid: radius(s) = rBase * cageRadius(s) (top radius = ${CAGE_TOP_RATIO} rBase, waist ~0.34 rBase at 76 % height).
   */
  mast_cage(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), H = o.height, rB = o.rBase;
    const col = (y) => ctx.paint(y);
    if (lod === 2) {
      b.color(shade(pal.hull, 1.25));
      b.lathe([[rB * 0.9, p[1]], [rB * 0.4, p[1] + H * 0.7], [rB * 0.42, p[1] + H]], { seg: 5, x: p[0], z: p[2] });
    } else {
      const band = b.atlas.bands.cage, sides = lod === 0 ? 20 : 10, rows = lod === 0 ? 12 : 5;
      const pm = b.mat('detail'), ids = [];
      for (let j = 0; j <= rows; j++) {
        const s = j / rows, r = rB * cageRadius(s, CAGE_TOP_RATIO), y = p[1] + H * s, row = [];
        // slope for the normal
        const dr = rB * (cageRadius(Math.min(1, s + 0.02), CAGE_TOP_RATIO) - cageRadius(Math.max(0, s - 0.02), CAGE_TOP_RATIO)) / (H * (Math.min(1, s + 0.02) - Math.max(0, s - 0.02)));
        b.color(col(y));
        for (let i = 0; i <= sides; i++) {
          const a = (i / sides) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a), nl = Math.hypot(1, dr);
          row.push(b.v(p[0] + c * r, y, p[2] + sn * r, c / nl, -dr / nl, sn / nl, i / sides, band.v0 + (band.v1 - band.v0) * s));
        }
        ids.push(row);
      }
      for (let j = 0; j < rows; j++) for (let i = 0; i < sides; i++) b.quadi(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1], ids[j][i + 1]);
      b.mat(pm);
      // base ring and top ring (solid)
      b.mat('steel'); b.color(col(p[1]));
      b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + 0.35, r: rB + 0.05, seg: sides });
      for (const pf of (o.platforms || [])) {
        const s = (pf.y - p[1]) / H, r = rB * cageRadius(s, CAGE_TOP_RATIO) + (pf.grow ?? 1.3), out = plan.ellipse(p[0], p[2], r, r, lod === 0 ? 14 : 8);
        b.mat('steel'); b.color(col(pf.y));
        b.prism(out, pf.y - 0.12, pf.y, { top: { color: pal.deckSteel }, bottom: true, smooth: 60 });
        if (lod === 0) { railAround(ctx, out, pf.y, { inset: 0.05 }); const n = pf.lights || 0; for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * 2 * Math.PI; MASTS._light(ctx, [p[0] + Math.sin(a) * (r - 0.75), pf.y, p[2] - Math.cos(a) * (r - 0.75)], a / DEG); } }
      }
    }
    const yt = p[1] + H;
    let top = yt;
    if (o.top) top = fightingTop(ctx, o.top, p[0], yt, p[2]);
    ctx.anchor('masts', [p[0], top, p[2]]);
    if (o.topmast && lod < 2) { b.mat('steel'); b.color(ctx.paint(top)); b.tube([p[0], top, p[2] + (o.topmast.z || 0)], [p[0], top + o.topmast.h, p[2] + (o.topmast.z || 0)], o.topmast.r || 0.14, (o.topmast.r || 0.14) * 0.6, 5); }
    yardsAndHalyards(ctx, o, p[0], p[2] + ((o.topmast && o.topmast.z) || 0), top);
    stays(ctx, o, [p[0], top + (o.topmast ? o.topmast.h * 0.9 : 0), p[2]]);
  },

  /**
   * Pole mast.  { at, height, r, r1, rake (deg, + = aft), crow: { y, r } (crow's nest / lookout tub), gaff: { y, len }, yards, halyardTo, stays, part, platforms }
   */
  mast_pole(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), H = o.height, r = o.r || 0.25, dz = Math.tan((o.rake || 0) * DEG) * H;
    const tip = [p[0], p[1] + H, p[2] + dz];
    ctx.anchor('masts', tip);
    b.mat('steel'); b.color(o.color ?? ctx.paint(p[1] + H * 0.5));
    b.tube(p, tip, r, o.r1 ?? r * 0.45, lod === 0 ? 8 : lod === 1 ? 5 : 3);
    if (lod === 2) return;
    if (o.crow) { const k = o.crow.y / H, c = [p[0], p[1] + o.crow.y, p[2] + dz * k], cr = o.crow.r || 0.7; b.cyl({ x: c[0], z: c[2] - cr * 0.5, y0: c[1], y1: c[1] + 1.2, r: cr, seg: 8 }); b.cyl({ x: c[0], z: c[2] - cr * 0.5, y0: c[1] - 0.06, y1: c[1], r: cr, seg: 8, capBottom: true, capTop: true }); }
    for (const pf of (o.platforms || [])) MASTS._platform(ctx, pf.outline || plan.block(pf.shape), pf);
    if (o.gaff) { const k = o.gaff.y / H, g0 = [p[0], p[1] + o.gaff.y, p[2] + dz * k]; b.tube(g0, [g0[0], g0[1] + o.gaff.len * 0.5, g0[2] + o.gaff.len * 0.87], 0.07, 0.04, 4); if (lod === 0) { b.color(pal.rigging); b.line([g0[0], g0[1] + o.gaff.len * 0.5, g0[2] + o.gaff.len * 0.87], [tip[0], tip[1] - 0.5, tip[2]]); } }
    // yards are positioned relative to the base here
    yardsAndHalyards(ctx, { ...o, yards: (o.yards || []).map((y) => ({ ...y, z: (y.z || 0) + dz * (y.y / H) })) }, p[0], p[2], p[1]);
    stays(ctx, o, [tip[0], tip[1] - 0.6, tip[2]]);
  },

  /** free rigging lines.  { lines: [[p0, p1, sag]..], color, partB } */
  rigging(ctx, o) {
    const { b, lod, pal } = ctx; if (lod !== 0) return;
    b.color(o.color ?? pal.rigging);
    for (const l of o.lines) { if (l[2]) b.catenary(l[0], l[1], l[2], 6, o.partB ?? null); else b.line(l[0], l[1], o.partB ?? null); }
  },

  /**
   * Radar antenna.  { type: 'cxam' | 'sc' | 'mattress', at: [x, y, z] (foot of the pedestal), w, h, yaw, pedestal }
   * CXAM / CXAM-1 "bedspring": a flat open rectangular array about 5.2 x 5.5 m on a rotating pedestal.
   */
  radar(ctx, o) {
    const { b, lod } = ctx, p = ctx.pos(o.at);
    const T = { cxam: [5.2, 5.5, 1.6], sc: [4.6, 1.7, 1.2], mattress: [4.0, 2.0, 1.2] }[o.type || 'cxam'];
    const w = o.w ?? T[0], h = o.h ?? T[1], ped = o.pedestal ?? T[2];
    if (lod === 2) return;
    const col = o.color ?? ctx.paint(p[1] + ped);
    b.at(p[0], p[1], p[2], () => {
      b.mat('steel'); b.color(col);
      b.cyl({ y0: 0, y1: ped, r: 0.28, seg: 6 });
      const y0 = ped, y1 = ped + h, band = b.atlas.bands.mesh;
      b.color(col);
      b.ribbon([[-w / 2, y0, 0], [w / 2, y0, 0]], [[-w / 2, y1, 0], [w / 2, y1, 0]], 'mesh', { uPerM: band.period * 2 / (h / 2), snap: true });
      if (lod === 0) {
        b.mat('steel'); b.color(col);
        for (const x of [-w / 2, w / 2]) b.box(x - 0.05, x + 0.05, y0, y1, -0.05, 0.05, { skip: '' });
        for (const y of [y0, (y0 + y1) / 2, y1]) b.box(-w / 2, w / 2, y - 0.05, y + 0.05, -0.05, 0.05, { skip: '' });
        b.tube([0, y0 + h * 0.5, 0.02], [0, y0 + h * 0.25, 0.9], 0.06, 0.06, 4); b.tube([0, ped * 0.7, 0], [0, y0 + h * 0.25, 0.9], 0.06, 0.06, 4);
        // dipole rows standing off the reflector
        for (let i = 0; i < 4; i++) { const y = y0 + h * (i + 0.5) / 4; b.box(-w * 0.46, w * 0.46, y - 0.025, y + 0.025, -0.42, -0.37, { skip: '' }); }
      }
    }, o.yaw || 0);
  },
};

// late-bound reference to the full registry (set by kit_parts.js) so masts can place searchlights
let COMPONENTS_REF = {};
export function bindComponents(c) { COMPONENTS_REF = c; }
