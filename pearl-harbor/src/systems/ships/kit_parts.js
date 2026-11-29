// Ship construction kit - component registry + structural components.
//
// A component is  fn(ctx, o)  where o is the plain-data item from spec.parts and ctx = { b (Builder), lod, hull, pal,
// spec, paint(y), anchor(kind, value), obstacle(rect), deck(rect), frag(key, fn), deckY(z), pos(at) }.
// Rules for component authors:
//   - record anchors / obstacles / decks OUTSIDE any `if (lod ...)` branch (they are collected on the first build, which is the far LOD)
//   - lod 0 = hero (everything), lod 1 = mid (no small fittings, fewer segments), lod 2 = far (a few boxes; <= 600 triangles per ship)
//   - positions are model metres (bow -Z, starboard +X, y above the waterline); `at: [x, null, z]` means "on the main deck"
import { plan, DEG, V } from './kit_geom.js';
import { orient, eachWall, railAround, wants, inPoly } from './kit_util.js';
import { WEAPONS, GUNS } from './kit_weapons.js';
import { MASTS, bindComponents } from './kit_masts.js';
import { FITTINGS, makeHawsers } from './kit_fittings.js';

function wallFeatures(ctx, o, poly, y0, y1, col) {
  const { b } = ctx;
  b.color(col);
  for (const w of (o.windows || [])) {
    const band = b.atlas.bands.windows, yy = y0 + w.y, h = w.h || 0.8;
    eachWall(poly, (a, c, n, len) => {
      if (!wants(w.faces || 'front,sides', n) || len < 1.6) return;
      const m = Math.min(0.5, len * 0.15), ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len, L = 0.035;
      const A0 = [a[0] + ux * m + n[0] * L, yy, a[1] + uz * m + n[1] * L], A1 = [c[0] - ux * m + n[0] * L, yy, c[1] - uz * m + n[1] * L];
      b.aux((w.lit ?? 0.5) * (ctx.pal.lights ?? 1));
      b.ribbon([A0, A1], [[A0[0], yy + h, A0[2]], [A1[0], yy + h, A1[2]]], 'windows', { uPerM: band.period / (h * 1.05) });
      b.aux(0);
    });
  }
  let seed = Math.round((y0 + poly.length) * 977);
  for (const r of (o.portholes || [])) {
    const yy = y0 + r.y, sp = r.spacing || 2.6;
    eachWall(poly, (a, c, n, len) => {
      if (!wants(r.faces || 'sides,aft,front', n) || len < sp) return;
      const k = Math.floor(len / sp), off = (len - (k - 1) * sp) / 2;
      for (let i = 0; i < k; i++) {
        const f = (off + i * sp) / len; seed = (Math.imul(seed ^ (seed >>> 13), 1274126177) + 977) | 0;
        b.decal('porthole', [a[0] + (c[0] - a[0]) * f, yy, a[1] + (c[1] - a[1]) * f], [n[0], 0, n[1]], 0.48, 0.48, { aux: ((seed >>> 9) & 255) / 255 < (r.lit ?? 0.3) ? (ctx.pal.lights ?? 1) : 0 });
      }
    });
  }
  if (o.doors) {
    eachWall(poly, (a, c, n, len) => {
      if (!wants(o.doorFaces || 'sides,aft', n) || len < 3) return;
      const k = Math.max(1, Math.min(o.doors === true ? 1 : o.doors, Math.floor(len / 6)));
      for (let i = 0; i < k; i++) { const f = (i + 0.5) / k + (k === 1 ? 0.18 : 0); b.decal('door', [a[0] + (c[0] - a[0]) * f, y0 + 0.98, a[1] + (c[1] - a[1]) * f], [n[0], 0, n[1]], 0.95, 1.9); }
    });
  }
}

export const COMPONENTS = {
  /**
   * Superstructure tier: a vertical prism from a plan outline.
   * { outline | shape (plan.block options), y0 (default: main deck), h | y1, color, top: 'steel'|'wood'|'none', rail: true|false|'dodger',
   *   windows: [{ y, h, faces, lit }], portholes: [{ y, spacing, faces, lit }], doors: n, doorFaces, walk: false, smooth }
   */
  deckhouse(ctx, o) {
    const { b, lod, pal } = ctx;
    const poly = o.outline || plan.block(o.shape), bb = plan.bounds(poly);
    const y0 = o.y0 ?? ctx.deckY((bb.zMin + bb.zMax) / 2), y1 = o.y1 ?? y0 + o.h;
    const col = o.color ?? ctx.paint((y0 + y1) / 2);
    ctx.obstacle({ ...bb, y0, y1 });
    const area = (bb.xMax - bb.xMin) * (bb.zMax - bb.zMin);
    if (o.walk !== false && o.top !== 'none' && area > 30) ctx.deck({ y: y1, ...bb, inside: o.outline || o.shape.front === 'round' || o.shape.front === 'point' ? ((x, z) => inPoly(poly, x, z)) : null });
    if (lod === 2 && area * (y1 - y0) < 240 && !o.far) return;
    b.mat('steel'); b.color(col);
    // a planked top stays planked in the far LOD (there the palette's deckWood is the actual teak colour, not a texture tint)
    const top = o.top === 'none' ? false : o.top === 'wood' ? (lod < 2 ? { mat: 'deck', color: pal.deckWood } : { color: pal.deckWood }) : { color: o.topColor || pal.deckSteel };
    b.prism(poly, y0, y1, { top, smooth: o.smooth, topOutline: o.topOutline });
    if (lod === 0) wallFeatures(ctx, o, poly, y0, y1, col);
    if (o.rail !== false && o.top !== 'none' && (lod === 0 || (lod === 1 && area > 120))) railAround(ctx, o.topOutline || poly, y1, { inset: 0.12, band: o.rail === 'dodger' ? 'rail2' : 'rail', color: col });
  },

  /** thin deck plate with a railing: bridge wings, searchlight and gun platforms.  { outline | shape, y, t, color, rail, braces: [[x,z]..] struts down by `drop` } */
  platform(ctx, o) {
    const { b, lod, pal } = ctx;
    const poly = o.outline || plan.block(o.shape), bb = plan.bounds(poly), y = o.y, t = o.t ?? 0.14;
    const col = o.color ?? ctx.paint(y);
    if ((bb.xMax - bb.xMin) * (bb.zMax - bb.zMin) > 30 && o.walk !== false) ctx.deck({ y, ...bb });
    if (lod === 2 && !o.far) return;
    b.mat('steel'); b.color(col);
    b.prism(poly, y - t, y, { top: { color: pal.deckSteel }, bottom: true, smooth: o.smooth });
    if (lod === 0) for (const p of (o.braces || [])) b.tube([p[0], y - t, p[1]], [p[2] ?? p[0] * 0.6, y - (o.drop || 2), p[3] ?? p[1]], 0.07, 0.07, 4);
    if (o.rail !== false && lod === 0) railAround(ctx, poly, y, { inset: 0.08, band: o.rail === 'dodger' ? 'rail2' : 'rail', color: col });
  },

  /** upright cylinder / cone: barbettes, conning towers, tubs, tanks.  { at, r | rx, rz, h, r1.., color, seg, top: 'steel'|'wood'|'none', tub: bool (open top, inner wall) } */
  cyl(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), rx = o.rx ?? o.r, rz = o.rz ?? o.r;
    const col = o.color ?? ctx.paint(p[1] + o.h / 2);
    if (o.obstacle !== false) ctx.obstacle({ xMin: p[0] - rx, xMax: p[0] + rx, zMin: p[2] - rz, zMax: p[2] + rz, y0: p[1], y1: p[1] + o.h });
    if (lod === 2 && o.h * rx < 20) return;
    b.mat('steel'); b.color(col);
    const seg = o.seg || (lod === 0 ? 26 : lod === 1 ? 10 : 6);
    b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + o.h, rx, rz, rx1: o.rx1 ?? o.r1, rz1: o.rz1 ?? o.r1, seg, capTop: o.tub || o.top === 'none' ? false : (o.top === 'wood' ? { mat: 'deck', color: pal.deckWood } : { color: o.topColor || pal.deckSteel }) });
    if (o.tub && lod < 2) b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + o.h, rx: rx - 0.05, rz: rz - 0.05, seg, inside: true });
    if (o.slits && lod === 0) for (let i = 0; i < o.slits; i++) { const a = (-70 + 140 * (i / (o.slits - 1))) * DEG; b.decal('dark', [p[0] + Math.sin(a) * rx, p[1] + o.h * 0.78, p[2] - Math.cos(a) * rz], [Math.sin(a), 0, -Math.cos(a)], 0.9, 0.16, { lift: 0.02 }); }
  },

  /** plain box: { at: [x, y, z] (centre of the base), size: [w, h, d], color, yaw, skip } */
  box(ctx, o) {
    const { b, lod } = ctx, p = ctx.pos(o.at), [w, h, d] = o.size;
    if (o.obstacle) ctx.obstacle({ xMin: p[0] - w / 2, xMax: p[0] + w / 2, zMin: p[2] - d / 2, zMax: p[2] + d / 2, y0: p[1], y1: p[1] + h });
    if (lod === 2 && w * h * d < 60) return;
    b.mat('steel'); b.color(o.color ?? ctx.paint(p[1] + h / 2));
    b.at(p[0], p[1], p[2], () => b.box(-w / 2, w / 2, 0, h, -d / 2, d / 2, { skip: o.skip ?? 'ny' }), o.yaw || 0);
    if (o.mirror && p[0] !== 0) b.at(-p[0], p[1], p[2], () => b.box(-w / 2, w / 2, 0, h, -d / 2, d / 2, { skip: o.skip ?? 'ny' }), -(o.yaw || 0));
  },

  /**
   * Funnel.  { at: [x, y, z] base centre, height, rx (athwartships half-width), rz (fore-aft half-length), rx1, rz1 (top), rake (deg, + = aft),
   *   cap: { h, grow } dark cap band, casing: { h, grow } wider base, pipes: [[x, z, r, topBelow]..] steam pipes, platform: { y, grow, lights } }
   */
  funnel(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), H = o.height, rx = o.rx, rz = o.rz ?? o.rx, rx1 = o.rx1 ?? rx, rz1 = o.rz1 ?? rz;
    const dz = Math.tan((o.rake || 0) * DEG) * H, seg = lod === 0 ? 28 : lod === 1 ? 12 : 6;
    ctx.anchor('funnels', [p[0], p[1] + H, p[2] + dz]);
    ctx.obstacle({ xMin: p[0] - rx, xMax: p[0] + rx, zMin: p[2] - rz, zMax: p[2] + rz + Math.max(0, dz), y0: p[1], y1: p[1] + H });
    b.mat('steel');
    const cap = o.cap === false ? null : { h: 0.9, grow: 0.12, ...(o.cap || {}) };
    const hb = cap && lod < 2 ? H - cap.h : H, f = hb / H;
    b.color(o.color ?? pal.hull);
    b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + hb, rx, rz, rx1: rx + (rx1 - rx) * f, rz1: rz + (rz1 - rz) * f, dz: dz * f, seg });
    if (lod === 2) { b.color(pal.funnelCap); b.cyl({ x: p[0], z: p[2] + dz, y0: p[1] + H - 0.05, y1: p[1] + H, rx: rx1, rz: rz1, seg, capTop: true }); return; }
    if (cap) {
      b.color(cap.color ?? pal.funnelCap);
      b.cyl({ x: p[0], z: p[2] + dz * f, y0: p[1] + hb, y1: p[1] + H, rx: rx1 + cap.grow, rz: rz1 + cap.grow, dz: dz * (1 - f), seg });
      const f2 = (hb - 0.2) / H;
      b.cyl({ x: p[0], z: p[2] + dz * f2, y0: p[1] + hb - 0.2, y1: p[1] + hb, rx: rx + (rx1 - rx) * f2, rz: rz + (rz1 - rz) * f2, rx1: rx1 + cap.grow, rz1: rz1 + cap.grow, dz: dz * (f - f2), seg });
    }
    // dark interior
    b.color(0x08090a);
    b.cyl({ x: p[0], z: p[2] + dz, y0: p[1] + H - 2.2, y1: p[1] + H, rx: rx1 * 0.9, rz: rz1 * 0.9, rx1: rx1 + (cap ? cap.grow : 0) - 0.04, rz1: rz1 + (cap ? cap.grow : 0) - 0.04, seg, inside: true });
    b.cyl({ x: p[0], z: p[2] + dz, y0: p[1] + H - 2.25, y1: p[1] + H - 2.2, rx: rx1 * 0.9, rz: rz1 * 0.9, seg, capTop: true });
    if (o.casing) { b.color(o.color ?? pal.hull); b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + o.casing.h, rx: rx + o.casing.grow, rz: rz + o.casing.grow, rx1: rx + o.casing.grow * 0.85, rz1: rz + o.casing.grow * 0.85, seg, capTop: true }); }
    if (lod === 0) {
      b.color(o.color ?? pal.hull);
      for (const s of (o.pipes || [])) { const top = H - (s[3] ?? 0.4), k = top / H; b.tube([p[0] + s[0], p[1], p[2] + s[1]], [p[0] + s[0] * (1 + (rx1 / rx - 1) * k), p[1] + top, p[2] + s[1] * (1 + (rz1 / rz - 1) * k) + dz * k], s[2] || 0.14, s[2] || 0.14, 6, 'end'); }
      // guy-wire band + grab rails
      for (const fy of (o.bandsAt || [0.55])) { const k = fy; b.cyl({ x: p[0], z: p[2] + dz * k, y0: p[1] + H * k, y1: p[1] + H * k + 0.14, rx: rx + (rx1 - rx) * k + 0.04, rz: rz + (rz1 - rz) * k + 0.04, seg }); }
    }
    const pf = o.platform;
    if (pf && lod < 2) {
      const k = (pf.y - p[1]) / H, ox = rx + (rx1 - rx) * k + (pf.grow || 1.6), oz = rz + (rz1 - rz) * k + (pf.grow || 1.6);
      const out = plan.ellipse(p[0], p[2] + dz * k, ox, oz, lod === 0 ? 16 : 10);
      b.color(pal.hull); b.prism(out, pf.y - 0.14, pf.y, { top: { color: pal.deckSteel }, bottom: true, smooth: 60 });
      if (lod === 0) railAround(ctx, out, pf.y, { inset: 0.06, color: pal.hull });
    }
  },

  /** railing.  { pts: [[x,y,z]..], closed } or { deckEdge: [z0, z1], inset } (both sides of the main deck), height, band */
  rail(ctx, o) {
    const { b, lod, hull } = ctx;
    if (lod === 2) return;
    b.color(o.color ?? ctx.pal.hull);
    if (o.deckEdge) {
      const [z0, z1] = o.deckEdge, n = Math.max(2, Math.round(Math.abs(z1 - z0) / (lod === 0 ? 4 : 14)));
      const line = hull.edgeLine(z0, z1, n, o.inset ?? 0.22);
      if (o.sides !== 'port') b.fence(line.slice().reverse(), { band: o.band, height: o.height });
      if (o.sides !== 'starboard') b.fence(line.map((p) => [-p[0], p[1], p[2]]), { band: o.band, height: o.height });
    } else b.fence(o.pts, { closed: o.closed, band: o.band, height: o.height });
  },

  /** thin wall / splinter shield / bulwark along a polyline.  { pts: [[x,y,z]..], h, color, closed } */
  wall(ctx, o) {
    const { b, lod } = ctx; if (lod === 2) return;
    b.mat('steel'); b.color(o.color ?? ctx.paint(o.pts[0][1]));
    const P = o.closed ? o.pts.concat([o.pts[0]]) : o.pts;
    for (let i = 0; i < P.length - 1; i++) { const a = P[i], c = P[i + 1], at = [a[0], a[1] + o.h, a[2]], ct = [c[0], c[1] + o.h, c[2]]; b.quad(a, c, ct, at); b.quad(c, a, at, ct); }
  },

  /** vertical / inclined ladder against a wall.  { from: [x,y,z], to: [x,y,z], n: [nx, nz] wall normal, width } */
  ladder(ctx, o) {
    const { b, lod } = ctx; if (lod !== 0) return;
    const w = (o.width || 0.45) / 2, n = o.n || [1, 0], t = [-n[1] * w, n[0] * w], k = 0.07;
    const f = [o.from[0] + n[0] * k, o.from[1], o.from[2] + n[1] * k], e = [o.to[0] + n[0] * k, o.to[1], o.to[2] + n[1] * k];
    b.color(o.color ?? ctx.paint((f[1] + e[1]) / 2));
    b.ribbon([[f[0] - t[0], f[1], f[2] - t[1]], [e[0] - t[0], e[1], e[2] - t[1]]], [[f[0] + t[0], f[1], f[2] + t[1]], [e[0] + t[0], e[1], e[2] + t[1]]], 'ladder', { snap: false });
  },

  /** small deck furniture: { hatches: [[x, z, size]..], lockers: [[x, z, w, h, d]..], y (default main deck), mirror: true } */
  deckItems(ctx, o) {
    const { b, lod, pal } = ctx; if (lod !== 0) return;
    const each = (list, fn) => { for (const it of (list || [])) { fn(it[0], it); if (o.mirror !== false && it[0] !== 0) fn(-it[0], it); } };
    each(o.hatches, (x, it) => { const y = o.y ?? ctx.deckY(it[1]), s = it[2] || 1.5; b.mat('steel'); b.color(pal.hull); b.box(x - s / 2, x + s / 2, y, y + 0.28, it[1] - s / 2, it[1] + s / 2); b.decal('hatch', [x, y + 0.28, it[1]], [0, 1, 0], s, s, { lift: 0.02, color: pal.hull }); });
    each(o.lockers, (x, it) => { const y = o.y ?? ctx.deckY(it[1]); b.mat('steel'); b.color(o.color ?? pal.hull); b.box(x - (it[2] || 1.6) / 2, x + (it[2] || 1.6) / 2, y, y + (it[3] || 0.9), it[1] - (it[4] || 0.8) / 2, it[1] + (it[4] || 0.8) / 2); });
  },

  /** named anchor point: { name: 'bridge', at } */
  anchor(ctx, o) { ctx.anchor(o.name, ctx.pos(o.at)); },

  /** escape hatch: { build(ctx, o) } - full access to the Builder. */
  custom(ctx, o) { o.build(ctx, o); },
};

Object.assign(COMPONENTS, WEAPONS, MASTS, FITTINGS);
bindComponents(COMPONENTS);
export { GUNS, makeHawsers, V, orient, eachWall, railAround };
