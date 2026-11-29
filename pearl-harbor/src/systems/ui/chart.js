// Chart geometry shared by the minimap and its node check (renderer-free: no DOM, no three.js).
// The coast comes from data/coast1941.json, baked by tools/map-oahu.mjs from the corrected 1941 height field -
// the same water mask the terrain, the ocean and the ships use - so the chart cannot show a pier that the 3D world
// does not have.  Rings are closed, land rings and enclosed-water rings wind in opposite senses: non-zero fill = land.
import { PLACES } from './constants.js';

/** { rect, step, tol, q, rings: [[a0, b0, da, db ...]] } -> { rect: { x0, z0, x1, z1 }, rings: Float32Array[] (x, z metres) } | null */
export function decodeCoast(lod) {
  if (!lod || !Array.isArray(lod.rings) || !Array.isArray(lod.rect)) return null;
  const q = lod.q || 1;
  const rings = lod.rings.map((enc) => {
    const n = enc.length >> 1, o = new Float32Array(n * 2);
    let x = 0, z = 0;
    for (let i = 0; i < n; i++) { x += enc[i * 2]; z += enc[i * 2 + 1]; o[i * 2] = x / q; o[i * 2 + 1] = z / q; }
    return o;
  });
  return { rect: { x0: lod.rect[0], z0: lod.rect[1], x1: lod.rect[2], z1: lod.rect[3] }, rings };
}

/** Winding number of the rings around (x, z): non-zero = land. */
export function windingAt(rings, x, z) {
  let w = 0;
  for (let r = 0; r < rings.length; r++) {
    const p = rings[r], n = p.length >> 1;
    let ax = p[(n - 1) * 2], az = p[(n - 1) * 2 + 1];
    for (let i = 0; i < n; i++) {
      const bx = p[i * 2], bz = p[i * 2 + 1];
      if (az <= z) { if (bz > z && (bx - ax) * (z - az) - (x - ax) * (bz - az) > 0) w++; }
      else if (bz <= z && (bx - ax) * (z - az) - (x - ax) * (bz - az) < 0) w--;
      ax = bx; az = bz;
    }
  }
  return w;
}
export const isLandAt = (coast, x, z) => windingAt(coast.rings, x, z) !== 0;

/** Signed area of a ring (m2; the sign tells land rings from enclosed water once one land ring is known). */
export function ringArea(p) {
  let a = 0;
  const n = p.length >> 1;
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1]; }
  return a / 2;
}

/** Distance from (x, z) to the nearest point of a ring, and that point: { d, x, z }. */
export function nearestOnRing(p, x, z) {
  const n = p.length >> 1;
  let best = Infinity, qx = 0, qz = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ax = p[i * 2], az = p[i * 2 + 1], dx = p[j * 2] - ax, dz = p[j * 2 + 1] - az;
    let u = ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9);
    u = u < 0 ? 0 : u > 1 ? 1 : u;
    const cx = ax + u * dx, cz = az + u * dz, d = (x - cx) * (x - cx) + (z - cz) * (z - cz);
    if (d < best) { best = d; qx = cx; qz = cz; }
  }
  return { d: Math.sqrt(best), x: qx, z: qz };
}

/** Bilinear height / nearest water sampling of a raster from app.height.raster(name); null without one. */
export function sampler(r) {
  if (!r) return null;
  const { w, h, rect, heights, water } = r;
  const sx = w / (rect.x1 - rect.x0), sz = h / (rect.z1 - rect.z0);
  return {
    rect,
    inside: (x, z) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1,
    height(x, z) {
      const fx = (x - rect.x0) * sx - 0.5, fz = (z - rect.z0) * sz - 0.5;
      const i0 = Math.max(0, Math.min(w - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(h - 1, Math.floor(fz)));
      const i1 = Math.min(w - 1, i0 + 1), j1 = Math.min(h - 1, j0 + 1);
      const u = Math.max(0, Math.min(1, fx - i0)), v = Math.max(0, Math.min(1, fz - j0));
      const a = heights[j0 * w + i0], b = heights[j0 * w + i1], c = heights[j1 * w + i0], d = heights[j1 * w + i1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    },
    water(x, z) {
      const i = Math.max(0, Math.min(w - 1, Math.floor((x - rect.x0) * sx))), j = Math.max(0, Math.min(h - 1, Math.floor((z - rect.z0) * sz)));
      return water[j * w + i] === 1;
    },
  };
}

/** A place name that was plainly generated from its id ("Kuahua Sw Corner" for kuahua_sw_corner): a survey point, not a name. */
export function isAutoName(e) {
  const n = String((e && e.name) || '').trim();
  if (!n) return true;
  return n.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') === String(e.id) && /^[A-Z][a-z0-9]*( [A-Z0-9][a-z0-9]*)*$/.test(n) && /\b(Sw|Se|Nw|Ne|Tip|Corner|Point \d|\d+)\b/.test(n);
}

/**
 * Label / chart rank of a place entity: 1 major ... 3 only close up, 4 never labelled.  The editorial table (constants.js
 * PLACES) wins, then the entity's own info.rank; an unlisted place is minor (3), and one whose name was generated from the
 * id of a survey point ranks last (4).
 */
export function placeRank(e) {
  const c = PLACES[e.id];
  if (c && Number.isFinite(c.rank)) return c.rank;
  const r = e.info && Number.isFinite(e.info.rank) ? Math.max(1, Math.min(4, Math.round(e.info.rank))) : 3;
  return isAutoName(e) ? 4 : r;
}
