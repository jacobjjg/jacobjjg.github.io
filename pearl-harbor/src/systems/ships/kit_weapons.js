// Ship construction kit - armament: main-battery turrets, gun mounts (presets in GUNS), casemates, directors, searchlights.
import { DEG, IN } from './kit_geom.js';

/**
 * Gun-mount presets for the `gun` and `casemate` components.  Add your own:  GUNS['12.7cm_twin'] = { ... }.
 *   barrels, spacing (m), len (m, barrel beyond the trunnion), r (breech-end radius), r1 (muzzle radius), trunnion (m above the mount base),
 *   base: 'pedestal' | 'ring' | 'none', shield: null | 'plate' | 'house', house: [w, h, d], platform (radius m), caliber (label for anchors.aa), aa (bool), elev (default deg)
 */
export const GUNS = {
  '5in25':   { barrels: 1, len: 3.2, r: 0.16, r1: 0.10, trunnion: 1.75, base: 'pedestal', baseR: 0.62, platform: 1.9, breech: [0.62, 0.62, 1.5], caliber: '5in', aa: true, elev: 12 },
  '5in51':   { barrels: 1, len: 5.9, r: 0.20, r1: 0.11, trunnion: 1.25, base: 'pedestal', baseR: 0.55, breech: [0.6, 0.6, 1.4], caliber: '5in', aa: false, elev: 2 },
  '5in38':   { barrels: 1, len: 4.4, r: 0.17, r1: 0.10, trunnion: 1.55, base: 'ring', baseR: 1.3, shield: 'house', house: [2.9, 2.5, 3.6], caliber: '5in', aa: true, elev: 8 },
  '5in38open': { barrels: 1, len: 4.4, r: 0.17, r1: 0.10, trunnion: 1.55, base: 'ring', baseR: 1.25, breech: [0.8, 0.8, 1.7], platform: 1.9, caliber: '5in', aa: true, elev: 8 },
  '4in50':   { barrels: 1, len: 4.7, r: 0.14, r1: 0.08, trunnion: 1.3, base: 'pedestal', baseR: 0.5, breech: [0.5, 0.5, 1.2], caliber: '4in', aa: false, elev: 3 },
  '3in50':   { barrels: 1, len: 3.6, r: 0.10, r1: 0.06, trunnion: 1.45, base: 'pedestal', baseR: 0.42, breech: [0.4, 0.4, 0.9], platform: 1.4, caliber: '3in', aa: true, elev: 15 },
  '3in23':   { barrels: 1, len: 1.7, r: 0.09, r1: 0.06, trunnion: 1.3, base: 'pedestal', baseR: 0.35, breech: [0.35, 0.35, 0.6], caliber: '3in', aa: true, elev: 15 },
  '1.1in':   { barrels: 4, spacing: 0.28, len: 2.0, r: 0.05, r1: 0.035, trunnion: 1.35, base: 'pedestal', baseR: 0.7, breech: [1.5, 0.75, 1.3], platform: 1.8, caliber: '1.1in', aa: true, elev: 20 },
  '.50':     { barrels: 1, len: 1.15, r: 0.05, r1: 0.045, trunnion: 1.25, base: 'pedestal', baseR: 0.12, breech: [0.16, 0.2, 0.5], caliber: '.50', aa: true, elev: 25 },
  '.30':     { barrels: 1, len: 0.8, r: 0.03, r1: 0.025, trunnion: 1.2, base: 'pedestal', baseR: 0.08, breech: [0.1, 0.14, 0.35], caliber: '.30', aa: true, elev: 25 },
  // ---- IJN ----
  '12.7cm_twin_aa': { barrels: 2, spacing: 0.7, len: 4.6, r: 0.15, r1: 0.09, trunnion: 1.6, base: 'ring', baseR: 1.5, shield: 'plate', house: [3.3, 2.0, 2.4], platform: 2.3, caliber: '5in', aa: true, elev: 10 },
  '25mm_twin':  { barrels: 2, spacing: 0.3, len: 1.5, r: 0.04, r1: 0.025, trunnion: 1.25, base: 'pedestal', baseR: 0.4, breech: [0.7, 0.5, 0.9], caliber: '1.1in', aa: true, elev: 20 },
  '25mm_triple': { barrels: 3, spacing: 0.26, len: 1.5, r: 0.04, r1: 0.025, trunnion: 1.25, base: 'pedestal', baseR: 0.45, breech: [0.95, 0.5, 0.9], caliber: '1.1in', aa: true, elev: 20 },
  '14cm':    { barrels: 1, len: 6.2, r: 0.2, r1: 0.11, trunnion: 1.3, base: 'pedestal', baseR: 0.6, breech: [0.6, 0.6, 1.4], caliber: '5in', aa: false, elev: 3 },
  '15cm':    { barrels: 1, len: 6.6, r: 0.21, r1: 0.12, trunnion: 1.3, base: 'pedestal', baseR: 0.6, breech: [0.6, 0.6, 1.4], caliber: '5in', aa: false, elev: 3 },
};

/** one barrel along local -Z from the origin: tapered, with a muzzle swell and (hero) a dark bore. */
function barrel(b, lod, len, r0, r1, o = {}) {
  const seg = lod === 0 ? (o.seg || 10) : lod === 1 ? 6 : 3;
  if (lod === 2) { b.tube([0, 0, 0.2], [0, 0, -len], r0 * 1.15, r1 * 1.2, 3); return; }
  const a = len * (o.step ?? 0.22);
  b.tube([0, 0, 0.3], [0, 0, -a], r0, r0 * 0.94, seg);
  b.tube([0, 0, -a], [0, 0, -len + 0.35], r0 * 0.86, r1, seg);
  b.tube([0, 0, -len + 0.35], [0, 0, -len], r1 * 1.14, r1 * 1.14, seg, lod === 0 ? 'end' : false);
  if (lod === 0 && r1 > 0.12) b.decal('hole', [0, 0, -len], [0, 0, -1], r1 * 1.3, r1 * 1.3, { lift: 0.012, color: 0x222222 });
}

export const WEAPONS = {
  /**
   * Main-battery turret on its barbette.
   * { at: [x, y, z] centre of the turret base (= barbette top), train (deg: 0 bow, 180 aft), guns: 2|3, caliber (inches), barrelOut (m beyond the face),
   *   size: { w, l, h }, spacing (m between guns), elev (deg), barbette: { r, h } (h = drop to the deck; default to the main deck),
   *   rangefinder: bool (hoods at the rear sides), topColor, faceSlope... }
   */
  turret(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), S = o.size, w = S.w, l = S.l, h = S.h;
    const cal = (o.caliber || 14) * IN, n = o.guns ?? 3, sp = o.spacing ?? (n === 3 ? 1.8 : 2.6);
    const top = o.topColor ?? pal.turretTop, col = o.color ?? ctx.paint(p[1]);
    const bbt = o.barbette === false ? null : { r: w * 0.43, ...(o.barbette || {}) };
    const deckY = ctx.deckY(p[2]);
    ctx.anchor('turrets', [p[0], p[1] + h, p[2]]);
    ctx.obstacle({ xMin: p[0] - w * 0.6, xMax: p[0] + w * 0.6, zMin: p[2] - l * 0.6, zMax: p[2] + l * 0.6, y0: Math.min(deckY, p[1] - 0.5), y1: p[1] + h });
    b.mat('steel');
    if (bbt) {
      const bh = bbt.h ?? (p[1] - deckY);
      if (bh > (lod === 2 ? 2.5 : 0.05)) { b.color(col); b.cyl({ x: p[0], z: p[2], y0: p[1] - bh, y1: p[1], r: bbt.r, seg: lod === 0 ? 32 : lod === 1 ? 12 : 5 }); }
    }
    b.push(); b.translate(p[0], p[1], p[2]); b.yaw(o.train || 0);
    // gunhouse stations: [z, yTop, halfWidth]
    const st = o.profile || [[-0.42 * l, 0.40 * h, 0.29 * w], [-0.335 * l, 0.82 * h, 0.35 * w], [-0.06 * l, h, 0.5 * w], [0.40 * l, h, 0.5 * w], [0.58 * l, 0.96 * h, 0.37 * w]];
    b.color(col);
    if (lod === 2) {
      const f = [st[0], st[2], st[st.length - 1]];
      b.prism(f.map((s) => [s[2], s[0]]).concat(f.slice().reverse().map((s) => [-s[2], s[0]])), 0, h * 0.95, { top: { color: top } });
      if (n) { b.color(col); const out = o.barrelOut ?? 12, hw = (n - 1) * sp / 2 + 0.35; b.box(-hw, hw, 0.35 * h, 0.35 * h + 0.6, -0.42 * l - out, -0.42 * l, { skip: 'pz' }); }
      b.pop(); return;
    } else {
      const c = 0.22;
      const rings = st.map(([z, y, hw]) => [[-hw, 0.02, z], [-hw, y - c, z], [-hw + c, y, z], [hw - c, y, z], [hw, y - c, z], [hw, 0.02, z]]);
      b.loft(rings, { closed: true, smooth: false, flip: true, capStart: true, capEnd: true });
      // roof plates in the identification colour
      b.color(top);
      for (let i = 1; i < st.length - 1; i++) { const a = st[i], d = st[i + 1]; b.quad([-a[2] + c, a[1] + 0.02, a[0]], [-d[2] + c, d[1] + 0.02, d[0]], [d[2] - c, d[1] + 0.02, d[0]], [a[2] - c, a[1] + 0.02, a[0]]); }
      b.color(col);
      if (o.rangefinder) {
        const z = 0.26 * l, y = h * 0.74, r = 0.36, x = w * 0.5 + (o.rfOut ?? 0.75);
        b.tube([-x, y, z], [x, y, z], r, r, lod === 0 ? 8 : 5, true);
        if (lod === 0) { b.box(-x - 0.05, -x + 0.5, y - 0.42, y + 0.42, z - 0.42, z + 0.42, { skip: '' }); b.box(x - 0.5, x + 0.05, y - 0.42, y + 0.42, z - 0.42, z + 0.42, { skip: '' }); }
      }
      if (lod === 0) {
        // sighting hoods, roof hatches and the access ladder on the rear overhang
        for (const sx of [-1, 1]) b.box(sx * (w * 0.5 - 0.02) - 0.22, sx * (w * 0.5 - 0.02) + 0.22, h * 0.45, h * 0.72, -0.05 * l, 0.03 * l, { skip: '' });
        b.color(top);
        for (const sx of [-0.28, 0, 0.28]) b.box(sx * w - 0.2, sx * w + 0.2, h, h + 0.22, -0.02 * l, 0.02 * l + 0.3, { skip: 'ny' });
        b.box(-0.45, 0.45, h, h + 0.12, 0.2 * l, 0.2 * l + 0.9, { skip: 'ny' });
        b.color(col);
        b.ribbon([[0.5, 0.05, 0.58 * l + 0.04], [0.5, h * 0.94, 0.58 * l + 0.04]], [[0.95, 0.05, 0.58 * l + 0.04], [0.95, h * 0.94, 0.58 * l + 0.04]], 'ladder', { snap: false });
      }
    }
    // guns
    const gy = 0.5 * h, gz = -0.36 * l, out = o.barrelOut ?? (o.caliber || 14) * IN * 34;
    const r0 = cal * 1.08, r1 = cal * 0.74;
    for (let i = 0; i < n; i++) {
      const gx = (i - (n - 1) / 2) * sp;
      b.push(); b.translate(gx, gy, gz); b.pitch(o.elev ?? 1.5);
      b.color(col);
      barrel(b, lod, out + 0.06 * l, r0, r1, { seg: 12, step: 0.3 });
      if (lod < 2) { // blast bag (bloomer)
        b.color(pal.bloomer);
        b.tube([0, 0, -0.02 * l], [0, 0, -0.06 * l - 0.5], r0 * 1.75, r0 * 1.55, lod === 0 ? 10 : 6);
        b.tube([0, 0, -0.06 * l - 0.5], [0, 0, -0.06 * l - 1.5], r0 * 1.55, r0 * 1.0, lod === 0 ? 10 : 6);
      }
      b.pop();
    }
    b.pop();
  },

  /**
   * Open or shielded gun mount from a GUNS preset.
   * { type, at, train (deg), elev, tub: { r, h } splinter shield ring, mirror: true (also at -x with mirrored train), part }
   */
  gun(ctx, o) {
    const { b, lod, pal } = ctx, g = typeof o.type === 'string' ? GUNS[o.type] : o.type;
    if (!g) throw new Error(`unknown gun type ${o.type}`);
    const place = (p, train) => {
      if (g.aa) ctx.anchor('aa', { pos: [p[0], p[1] + g.trunnion, p[2]], caliber: g.caliber });
      const R = Math.max(g.platform || 0, g.baseR || 0.5, o.tub ? o.tub.r : 0);
      ctx.obstacle({ xMin: p[0] - R, xMax: p[0] + R, zMin: p[2] - R, zMax: p[2] + R, y0: p[1], y1: p[1] + g.trunnion + 0.6 });
      if (lod === 2) return;
      const col = o.color ?? ctx.paint(p[1]);
      const key = `gun:${typeof o.type === 'string' ? o.type : 'x'}:${o.elev ?? ''}:${col}`;
      const frag = ctx.frag(key, () => {
        b.mat('steel'); b.color(col);
        const seg = lod === 0 ? 10 : 6;
        if (lod < 2) {
          if (g.base === 'pedestal') b.cyl({ y0: 0, y1: g.trunnion - 0.25, r: g.baseR, r1: g.baseR * 0.7, seg });
          else if (g.base === 'ring') b.cyl({ y0: 0, y1: 0.35, r: g.baseR, seg: seg + 4, capTop: true });
          if (g.shield === 'house') { const [hw, hh, hd] = g.house; b.loft([[[-hw / 2, 0.3, -hd * 0.42], [-hw / 2, hh * 0.62, -hd * 0.42], [-hw / 2 + 0.3, hh, -hd * 0.2], [hw / 2 - 0.3, hh, -hd * 0.2], [hw / 2, hh * 0.62, -hd * 0.42], [hw / 2, 0.3, -hd * 0.42]], [[-hw / 2, 0.3, hd * 0.5], [-hw / 2, hh * 0.9, hd * 0.5], [-hw / 2 + 0.2, hh, hd * 0.5], [hw / 2 - 0.2, hh, hd * 0.5], [hw / 2, hh * 0.9, hd * 0.5], [hw / 2, 0.3, hd * 0.5]]], { closed: true, smooth: false, flip: true, capStart: true, capEnd: true }); }
          else if (g.shield === 'plate') { const [hw, hh] = g.house; b.cyl({ y0: 0.4, y1: hh, r: hw / 2, seg: 8, a0: 200, a1: 340 }); b.cyl({ y0: 0.4, y1: hh, r: hw / 2 - 0.04, seg: 8, a0: 200, a1: 340, inside: true }); }
          else if (g.breech) { const [bw, bh, bd] = g.breech; b.box(-bw / 2, bw / 2, g.trunnion - bh / 2, g.trunnion + bh / 2, -bd * 0.35, bd * 0.65, { skip: '' }); }
          if (g.platform && lod === 0) { b.cyl({ y0: 0.02, y1: 0.1, r: g.platform, seg: 14, capTop: { color: pal.deckSteel } }); }
        }
        for (let i = 0; i < g.barrels; i++) {
          b.push(); b.translate((i - (g.barrels - 1) / 2) * (g.spacing || 0), g.trunnion, 0); b.pitch(o.elev ?? g.elev ?? 5);
          barrel(b, lod, g.len, g.r, g.r1, { seg: 8 });
          b.pop();
        }
      });
      b.at(p[0], p[1], p[2], () => b.stamp(frag), train);
      if (o.tub && lod < 2) {
        b.mat('steel'); b.color(col); const seg = lod === 0 ? 16 : 8;
        b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + o.tub.h, r: o.tub.r, seg });
        b.cyl({ x: p[0], z: p[2], y0: p[1], y1: p[1] + o.tub.h, r: o.tub.r - 0.04, seg, inside: true });
      }
    };
    const p = ctx.pos(o.at);
    place(p, o.train || 0);
    if (o.mirror && p[0] !== 0) place([-p[0], p[1], p[2]], -(o.train || 0));
  },

  /**
   * Casemate gun in a hull or deckhouse side: dark embrasure, curved shield and the barrel.
   * { type ('5in51'), at: [x, y, z] gun pivot on the wall surface (x > 0; use x: null to take the hull side at that height),
   *   facing (deg, 90 = abeam to starboard; the port twin is mirrored), train (deg offset from facing), mirror: true, open: [w, h] }
   */
  casemate(ctx, o) {
    const { b, lod, hull } = ctx, g = GUNS[o.type || '5in51'];
    let [x, y, z] = o.at; if (y == null) y = ctx.deckY(z) - 1.6;
    if (x == null) x = hull.halfBreadth(z, y);
    const face = o.facing ?? 90, tr = face + (o.train || 0), ow = (o.open || [2.6, 1.5])[0], oh = (o.open || [2.6, 1.5])[1];
    if (lod === 2) return;
    const one = () => {
      const col = o.color ?? ctx.paint(y);
      const nx = Math.sin(face * DEG), nz = -Math.cos(face * DEG);
      if (lod === 0) b.decal('dark', [x, y + 0.1, z], [nx, 0, nz], ow, oh, { lift: 0.03 });
      b.mat('steel'); b.color(col);
      b.push(); b.translate(x - nx * 0.55, y, z - nz * 0.55); b.yaw(tr);
      if (lod === 0) b.sphere([0, 0.1, 0], 0.95, { seg: 10, rings: 5, ry: 0.72 });
      barrel(b, lod, g.len - 0.4, g.r, g.r1, { seg: 8 });
      b.pop();
    };
    if (o.mirror === false) one(); else b.mirror(one);
  },

  /**
   * Fire-control director / rangefinder.
   * { type: 'rangefinder' | 'mk19' | 'mk33' | 'mk37' | 'mk28' | 'box', at, yaw, span (rangefinder length), cab: [w, h, d], pedestal }
   */
  director(ctx, o) {
    const { b, lod } = ctx, p = ctx.pos(o.at);
    if (lod === 2) return;
    const T = { rangefinder: { cab: [0.9, 0.7, 0.9], span: 6.1, ped: 0.9 }, mk19: { cab: [2.0, 1.7, 2.0], span: 4.6, ped: 0.5 }, mk33: { cab: [2.7, 2.3, 2.5], span: 4.6, ped: 0.6, round: true }, mk37: { cab: [3.1, 2.5, 2.9], span: 4.6, ped: 1.0 }, mk28: { cab: [2.4, 2.0, 2.4], span: 4.6, ped: 0.6 }, box: { cab: [1.6, 1.5, 1.6], span: 0, ped: 0.4 } }[o.type || 'mk19'];
    const [w, h, d] = o.cab || T.cab, span = o.span ?? T.span, ped = o.pedestal ?? T.ped;
    b.mat('steel'); b.color(o.color ?? ctx.paint(p[1] + ped));
    b.at(p[0], p[1], p[2], () => {
      b.cyl({ y0: 0, y1: ped, r: Math.min(w, d) * 0.36, seg: lod === 0 ? 10 : 6 });
      if (T.round && lod === 0) b.prism([[-w / 2, d / 2], [-w / 2, -d * 0.2], [-w * 0.3, -d / 2], [w * 0.3, -d / 2], [w / 2, -d * 0.2], [w / 2, d / 2]], ped, ped + h, { top: true });
      else b.box(-w / 2, w / 2, ped, ped + h, -d / 2, d / 2);
      if (span) { const y = ped + h * 0.72; b.tube([-span / 2, y, 0], [span / 2, y, 0], 0.2, 0.2, lod === 0 ? 8 : 4, true); }
      if (lod === 0 && o.type !== 'rangefinder') b.decal('window', [0, ped + h * 0.6, -d / 2], [0, 0, -1], w * 0.5, h * 0.25);
    }, o.yaw || 0);
  },

  /** searchlight on a yoke.  { at, yaw, elev, size (m lens diameter, 0.91 = 36 in) } */
  searchlight(ctx, o) {
    const { b, lod, pal } = ctx, p = ctx.pos(o.at), d = o.size || 0.91;
    ctx.anchor('searchlights', [p[0], p[1] + 1.2, p[2]]);
    if (lod > 0) { if (lod === 1) { b.mat('steel'); b.color(o.color ?? ctx.paint(p[1])); b.at(p[0], p[1], p[2], () => b.box(-d * 0.5, d * 0.5, 0.4, 0.4 + d, -d * 0.4, d * 0.4, { skip: '' })); } return; }
    const frag = ctx.frag(`sl:${d}:${o.elev || 0}:${ctx.paint(p[1])}`, () => {
      b.mat('steel'); b.color(o.color ?? ctx.paint(p[1]));
      b.cyl({ y0: 0, y1: 0.5, r: 0.22, seg: 6 });
      b.box(-d * 0.62, -d * 0.55, 0.45, 1.2, -0.08, 0.08, { skip: '' }); b.box(d * 0.55, d * 0.62, 0.45, 1.2, -0.08, 0.08, { skip: '' });
      b.push(); b.translate(0, 1.15, 0); b.pitch(o.elev ?? 8);
      b.tube([0, 0, -d * 0.36], [0, 0, d * 0.36], d * 0.52, d * 0.5, 10); b.tube([0, 0, d * 0.36], [0, 0, d * 0.55], d * 0.5, d * 0.2, 10, 'end');
      b.decal('lamp', [0, 0, -d * 0.36], [0, 0, -1], d * 1.04, d * 1.04, { lift: 0.005, color: pal.upper });
      b.pop();
    });
    b.at(p[0], p[1], p[2], () => b.stamp(frag), o.yaw || 0);
  },
};
