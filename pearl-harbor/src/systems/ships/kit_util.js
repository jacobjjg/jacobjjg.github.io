// Ship construction kit - small helpers shared by the component files.
import { plan } from './kit_geom.js';

/** ensure positive (x,z) area so edge i -> i+1 has outward normal (dz, -dx). */
export function orient(poly) {
  let a = 0; for (let i = 0; i < poly.length; i++) { const p = poly[i], q = poly[(i + 1) % poly.length]; a += p[0] * q[1] - q[0] * p[1]; }
  return a < 0 ? poly.slice().reverse() : poly;
}
export const faceOf = (n) => (n[1] < -0.6 ? 'front' : n[1] > 0.6 ? 'aft' : 'sides');
export const wants = (faces, n) => !faces || faces === 'all' || faces.split(',').includes(faceOf(n));

/** walk the walls of an outline: cb(a, b, n, len) with a -> b ordered so that a ribbon a..b faces outward. */
export function eachWall(poly, cb) {
  const P = orient(poly), n = P.length;
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz);
    if (l < 0.3) continue;
    cb(b, a, [dz / l, -dx / l], l);
  }
}

/** railing around the top edge of an outline. */
export function railAround(ctx, poly, y, o = {}) {
  const P = orient(o.inset ? plan.inset(poly, o.inset) : poly).map((p) => [p[0], y, p[1]]).reverse();
  ctx.b.color(o.color || ctx.paint(y));
  ctx.b.fence(P, { closed: true, band: o.band || 'rail', height: o.height });
}


/** point-in-polygon for plan outlines. */
export function inPoly(poly, x, z) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a[1] > z) !== (b[1] > z) && x < (b[0] - a[0]) * (z - a[1]) / (b[1] - a[1]) + a[0]) c = !c; }
  return c;
}

