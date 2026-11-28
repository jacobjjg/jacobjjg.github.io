// Ship construction kit - geometry builder.
//
// Builder accumulates triangles into a handful of material "buckets" (steel, deck, detail, cloth, lines, far)
// with a transform stack, a current paint colour, a current part tag and port/starboard mirroring.
// Everything a ship is made of goes through it, so a finished ship is one merged BufferGeometry per material.
//
// Model frame (ARCHITECTURE section 2): bow -Z, starboard +X, up +Y, metres, origin amidships at the waterline.
import * as THREE from 'three';

export const DEG = Math.PI / 180;
export const FT = 0.3048;
export const IN = 0.0254;

/** real-world size (m) of one repeat of the tiling textures: UVs of the steel / deck buckets are metres / tile. */
export const STEEL_TILE = 9.6;
export const DECK_TILE = 3.2;

const _col = new THREE.Color();
const _colCache = new Map();
/** sRGB hex (0xRRGGBB) or [r,g,b] linear -> [r,g,b] linear working space (cached). */
export function lin(c) {
  if (Array.isArray(c)) return c;
  let v = _colCache.get(c);
  if (!v) { _col.set(c); v = [_col.r, _col.g, _col.b]; _colCache.set(c, v); }
  return v;
}
/** mix two colours (hex or linear triplets) in linear space. */
export function mixc(a, b, k) { a = lin(a); b = lin(b); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]; }
/** scale a colour's value. */
export function shade(c, k) { c = lin(c); return [c[0] * k, c[1] * k, c[2] * k]; }

class Bucket {
  constructor(name, uvScale, lines) {
    this.name = name; this.uvScale = uvScale; this.lines = !!lines;
    this.cap = 2048; this.icap = 4096; this.n = 0; this.ni = 0;
    this.pos = new Float32Array(this.cap * 3); this.nrm = new Float32Array(this.cap * 3);
    this.uv = new Float32Array(this.cap * 2); this.col = new Float32Array(this.cap * 3);
    this.aux = new Float32Array(this.cap); this.part = new Uint16Array(this.cap);
    this.idx = new Uint32Array(this.icap);
  }
  growV(need) {
    let cap = this.cap; while (cap < need) cap *= 2;
    const g = (a, k, T) => { const b = new T(cap * k); b.set(a.subarray(0, this.n * k)); return b; };
    this.pos = g(this.pos, 3, Float32Array); this.nrm = g(this.nrm, 3, Float32Array); this.uv = g(this.uv, 2, Float32Array);
    this.col = g(this.col, 3, Float32Array); this.aux = g(this.aux, 1, Float32Array); this.part = g(this.part, 1, Uint16Array);
    this.cap = cap;
  }
  growI(need) {
    let cap = this.icap; while (cap < need) cap *= 2;
    const b = new Uint32Array(cap); b.set(this.idx.subarray(0, this.ni)); this.idx = b; this.icap = cap;
  }
}

const BUCKET_DEFS = {
  steel: [1 / STEEL_TILE, false],   // painted steel, plating texture, vertex colour = paint
  deck: [1 / DECK_TILE, false],     // planked wood, vertex colour = tint
  detail: [1, false],               // alpha cut-out atlas: railings, lattice, portholes, windows, doors (double sided)
  cloth: [1, false],                // canvas awnings + flags (double sided, flutter weight in aux)
  lines: [1, true],                 // rigging: line segments
  far: [1, false],                  // far LOD: vertex colours only
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export const V = { sub, cross, norm, add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]], mul: (a, k) => [a[0] * k, a[1] * k, a[2] * k], lerp: (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k], len: (a) => Math.hypot(a[0], a[1], a[2]), dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2] };

export class Builder {
  /** @param {number} lod 0 hero, 1 mid, 2 far.  In lod 2 every bucket is redirected to 'far'; in lod 1 cloth -> steel and lines are dropped. */
  constructor(lod = 0) {
    this.lod = lod;
    this.buckets = {};
    this.M = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; // columns X, Y, Z, T
    this.stack = [];
    this.flip = false;
    this.rgb = [1, 1, 1];
    this.auxv = 0;
    this.partId = 0;
    this.partNames = [''];
    this.partIndex = new Map([['', 0]]);
    this.partPivot = {};
    this.atlas = null;        // set by the kit (detail atlas layout)
    this.mat('steel');
  }

  // ---- state ---------------------------------------------------------------------------
  bucket(name) {
    if (this.lod === 2) name = 'far';
    else if (this.lod === 1 && name === 'cloth') name = 'steel';
    let b = this.buckets[name];
    if (!b) { const d = BUCKET_DEFS[name]; if (!d) throw new Error(`unknown bucket ${name}`); b = this.buckets[name] = new Bucket(name, d[0], d[1]); }
    return b;
  }
  /** select the material bucket for subsequent primitives; returns the previous name. */
  mat(name) { const prev = this.matName; this.matName = name; this.cur = this.bucket(name); return prev; }
  /** set the paint colour (sRGB hex or linear [r,g,b]); returns the previous colour. */
  color(c) { const prev = this.rgb; this.rgb = lin(c); return prev; }
  aux(v) { const p = this.auxv; this.auxv = v; return p; }
  /** run fn with everything it emits tagged as part `name` (pivot = model-space point the part hinges about). */
  part(name, fn, pivot) {
    const id = this._pid(name);
    if (pivot && !this.partPivot[name]) this.partPivot[name] = this.pt(pivot);
    const prev = this.partId; this.partId = id;
    try { fn && fn(); } finally { this.partId = prev; }
  }
  push() { this.stack.push(this.M.slice(), this.flip); return this; }
  pop() { this.flip = this.stack.pop(); this.M = this.stack.pop(); return this; }
  /** run fn inside a saved transform. */
  group(fn) { this.push(); try { fn(); } finally { this.pop(); } return this; }
  translate(x, y, z) { const m = this.M; m[9] += m[0] * x + m[3] * y + m[6] * z; m[10] += m[1] * x + m[4] * y + m[7] * z; m[11] += m[2] * x + m[5] * y + m[8] * z; return this; }
  _mul(a, b, c, d, e, f, g, h, i) { // M = M * [a d g; b e h; c f i] (columns)
    const m = this.M, x0 = m[0], x1 = m[1], x2 = m[2], y0 = m[3], y1 = m[4], y2 = m[5], z0 = m[6], z1 = m[7], z2 = m[8];
    m[0] = x0 * a + y0 * b + z0 * c; m[1] = x1 * a + y1 * b + z1 * c; m[2] = x2 * a + y2 * b + z2 * c;
    m[3] = x0 * d + y0 * e + z0 * f; m[4] = x1 * d + y1 * e + z1 * f; m[5] = x2 * d + y2 * e + z2 * f;
    m[6] = x0 * g + y0 * h + z0 * i; m[7] = x1 * g + y1 * h + z1 * i; m[8] = x2 * g + y2 * h + z2 * i;
    return this;
  }
  /** turn the local bow (-Z) toward starboard (+X) by deg (same sense as a compass heading / turret train). */
  yaw(deg) { const a = -deg * DEG, c = Math.cos(a), s = Math.sin(a); return this._mul(c, 0, -s, 0, 1, 0, s, 0, c); }
  /** raise the local -Z end by deg (gun elevation, nose up). */
  pitch(deg) { const a = deg * DEG, c = Math.cos(a), s = Math.sin(a); return this._mul(1, 0, 0, 0, c, s, 0, -s, c); }
  /** roll: positive = starboard (+X) side down. */
  roll(deg) { const a = -deg * DEG, c = Math.cos(a), s = Math.sin(a); return this._mul(c, s, 0, -s, c, 0, 0, 0, 1); }
  /** uniform scale (normals stay unit length). */
  scale(k) { const m = this.M; for (let i = 0; i < 9; i++) m[i] *= k; this._scaled = true; return this; }
  /** translate (+ optional yaw) then run fn. */
  at(x, y, z, fn, yawDeg = 0) { this.push(); this.translate(x, y, z); if (yawDeg) this.yaw(yawDeg); try { fn(); } finally { this.pop(); } return this; }
  /** run fn(side) twice: starboard (side = +1) and mirrored to port (side = -1; geometry is reflected in X). */
  mirror(fn) {
    fn(1);
    this.push(); const m = this.M; m[0] = -m[0]; m[1] = -m[1]; m[2] = -m[2]; this.flip = !this.flip;
    try { fn(-1); } finally { this.pop(); }
    return this;
  }
  /** transform a local point by the current matrix. */
  pt(p) { const m = this.M; return [m[0] * p[0] + m[3] * p[1] + m[6] * p[2] + m[9], m[1] * p[0] + m[4] * p[1] + m[7] * p[2] + m[10], m[2] * p[0] + m[5] * p[1] + m[8] * p[2] + m[11]]; }
  dir(p) { const m = this.M; return norm([m[0] * p[0] + m[3] * p[1] + m[6] * p[2], m[1] * p[0] + m[4] * p[1] + m[7] * p[2], m[2] * p[0] + m[5] * p[1] + m[8] * p[2]]); }

  // ---- low level -----------------------------------------------------------------------
  v(x, y, z, nx, ny, nz, u = 0, w = 0) {
    const b = this.cur; if (b.n >= b.cap) b.growV(b.n + 1);
    const m = this.M, i = b.n, i3 = i * 3;
    b.pos[i3] = m[0] * x + m[3] * y + m[6] * z + m[9];
    b.pos[i3 + 1] = m[1] * x + m[4] * y + m[7] * z + m[10];
    b.pos[i3 + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
    let a = m[0] * nx + m[3] * ny + m[6] * nz, c = m[1] * nx + m[4] * ny + m[7] * nz, d = m[2] * nx + m[5] * ny + m[8] * nz;
    if (this._scaled) { const l = Math.hypot(a, c, d) || 1; a /= l; c /= l; d /= l; }
    b.nrm[i3] = a; b.nrm[i3 + 1] = c; b.nrm[i3 + 2] = d;
    b.uv[i * 2] = u; b.uv[i * 2 + 1] = w;
    const r = this.rgb; b.col[i3] = r[0]; b.col[i3 + 1] = r[1]; b.col[i3 + 2] = r[2];
    b.aux[i] = this.auxv; b.part[i] = this.partId;
    return b.n++;
  }
  tri(a, b, c) {
    const k = this.cur; if (k.ni + 3 > k.icap) k.growI(k.ni + 3);
    if (this.flip) { k.idx[k.ni++] = a; k.idx[k.ni++] = c; k.idx[k.ni++] = b; } else { k.idx[k.ni++] = a; k.idx[k.ni++] = b; k.idx[k.ni++] = c; }
  }
  quadi(a, b, c, d) { this.tri(a, b, c); this.tri(a, c, d); }

  // ---- primitives ----------------------------------------------------------------------
  /** flat quad from 4 points (counter-clockwise seen from the front). uv: [u0,v0,u1,v1] or null (planar metres). */
  quad(p0, p1, p2, p3, uv = null, n = null) {
    if (!n) { n = norm(cross(sub(p1, p0), sub(p3, p0))); }
    let a, b, c, d;
    if (uv) {
      a = this.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], uv[0], uv[1]); b = this.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], uv[2], uv[1]);
      c = this.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], uv[2], uv[3]); d = this.v(p3[0], p3[1], p3[2], n[0], n[1], n[2], uv[0], uv[3]);
    } else {
      const s = this.cur.uvScale, w = V.len(sub(p1, p0)) * s, h = V.len(sub(p3, p0)) * s, u0 = (p0[0] + p0[2]) * s, v0 = p0[1] * s;
      a = this.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], u0, v0); b = this.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], u0 + w, v0);
      c = this.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], u0 + w, v0 + h); d = this.v(p3[0], p3[1], p3[2], n[0], n[1], n[2], u0, v0 + h);
    }
    this.quadi(a, b, c, d);
  }
  triangle(p0, p1, p2) {
    const n = norm(cross(sub(p1, p0), sub(p2, p0))), s = this.cur.uvScale;
    this.tri(this.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], p0[0] * s, p0[2] * s), this.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], p1[0] * s, p1[2] * s), this.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], p2[0] * s, p2[2] * s));
  }

  /** axis-aligned box by extents.  o.skip: string of faces to omit among 'px nx py ny pz nz' (e.g. 'ny' = no bottom). */
  box(x0, x1, y0, y1, z0, z1, o = {}) {
    const skip = o.skip || 'ny', s = this.cur.uvScale;
    const f = (n, p0, p1, p2, p3, ua, ub, va, vb) => {
      const a = this.v(p0[0], p0[1], p0[2], n[0], n[1], n[2], ua * s, va * s), b = this.v(p1[0], p1[1], p1[2], n[0], n[1], n[2], ub * s, va * s);
      const c = this.v(p2[0], p2[1], p2[2], n[0], n[1], n[2], ub * s, vb * s), d = this.v(p3[0], p3[1], p3[2], n[0], n[1], n[2], ua * s, vb * s);
      this.quadi(a, b, c, d);
    };
    if (!skip.includes('px')) f([1, 0, 0], [x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], z1, z0, y0, y1);
    if (!skip.includes('nx')) f([-1, 0, 0], [x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], z0, z1, y0, y1);
    if (!skip.includes('py')) f([0, 1, 0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], x0, x1, z1, z0);
    if (!skip.includes('ny')) f([0, -1, 0], [x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], x0, x1, z0, z1);
    if (!skip.includes('pz')) f([0, 0, 1], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], x0, x1, y0, y1);
    if (!skip.includes('nz')) f([0, 0, -1], [x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], x1, x0, y0, y1);
  }

  /**
   * Vertical prism from a plan outline [[x,z],...] (closed, either winding) between y0 and y1.
   * o.smooth: corners sharper than this (deg, default 35) are creased;  o.top: false | true | { mat, color } (cap at y1);
   * o.bottom: bool;  o.walls: false to omit;  o.topOutline: different outline at y1 (same point count) for sloped walls.
   */
  prism(poly, y0, y1, o = {}) {
    let P = poly, Q = o.topOutline || poly;
    let area = 0; const n = P.length;
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    if (area < 0) { P = P.slice().reverse(); Q = Q.slice().reverse(); }
    const s = this.cur.uvScale, cosT = Math.cos((o.smooth ?? 35) * DEG);
    if (o.walls !== false) {
      const en = [];
      for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n]; const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1; en.push([dz / l, -dx / l, l]); }
      let u = 0;
      for (let i = 0; i < n; i++) {
        const a = P[i], b = P[(i + 1) % n], at = Q[i], bt = Q[(i + 1) % n], e = en[i], ep = en[(i + n - 1) % n], en2 = en[(i + 1) % n];
        if (e[2] < 1e-5) continue;
        let n0 = e, n1 = e;
        if (e[0] * ep[0] + e[1] * ep[1] > cosT) { const l = Math.hypot(e[0] + ep[0], e[1] + ep[1]) || 1; n0 = [(e[0] + ep[0]) / l, (e[1] + ep[1]) / l]; }
        if (e[0] * en2[0] + e[1] * en2[1] > cosT) { const l = Math.hypot(e[0] + en2[0], e[1] + en2[1]) || 1; n1 = [(e[0] + en2[0]) / l, (e[1] + en2[1]) / l]; }
        const i0 = this.v(a[0], y0, a[1], n0[0], 0, n0[1], u * s, y0 * s), i1 = this.v(at[0], y1, at[1], n0[0], 0, n0[1], u * s, y1 * s);
        u += e[2];
        const i2 = this.v(bt[0], y1, bt[1], n1[0], 0, n1[1], u * s, y1 * s), i3 = this.v(b[0], y0, b[1], n1[0], 0, n1[1], u * s, y0 * s);
        this.quadi(i0, i1, i2, i3);
      }
    }
    const cap = (pts, y, up, spec) => {
      const pm = spec && spec.mat ? this.mat(spec.mat) : null, pc = spec && spec.color ? this.color(spec.color) : null;
      const cs = this.cur.uvScale, base = [];
      for (const p of pts) base.push(this.v(p[0], y, p[1], 0, up, 0, p[0] * cs, p[1] * cs));
      const tris = THREE.ShapeUtils.triangulateShape(pts.map((p) => new THREE.Vector2(p[0], p[1])), []);
      for (const t of tris) {
        const a = pts[t[0]], b = pts[t[1]], c = pts[t[2]];
        const ccw = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) > 0; // ccw in (x,z) -> normal -Y
        if (ccw === (up < 0)) this.tri(base[t[0]], base[t[1]], base[t[2]]); else this.tri(base[t[0]], base[t[2]], base[t[1]]);
      }
      if (pm) this.mat(pm); if (pc) this.color(pc);
    };
    if (o.top) cap(Q, y1, 1, o.top === true ? null : o.top);
    if (o.bottom) cap(P, y0, -1, null);
  }

  /**
   * Upright cylinder / cone frustum, optionally elliptical and raked.
   * o: { x, z, y0, y1, r | rx, rz (bottom radii), r1 | rx1, rz1 (top radii, default = bottom), seg, dx, dz (top centre offset),
   *      capTop, capBottom, a0, a1 (partial arc, deg, 0 = +X toward... measured from +X to +Z), inside: bool (inward facing) }
   */
  cyl(o) {
    const x = o.x || 0, z = o.z || 0, y0 = o.y0 || 0, y1 = o.y1;
    const rx0 = o.rx ?? o.r, rz0 = o.rz ?? o.r, rx1 = o.rx1 ?? o.r1 ?? rx0, rz1 = o.rz1 ?? o.r1 ?? rz0;
    const seg = o.seg || 12, dx = o.dx || 0, dz = o.dz || 0, s = this.cur.uvScale, h = y1 - y0;
    const a0 = (o.a0 ?? 0) * DEG, a1 = (o.a1 ?? 360) * DEG, full = Math.abs(a1 - a0 - 2 * Math.PI) < 1e-6;
    const slope = ((rx0 + rz0) - (rx1 + rz1)) * 0.5 / (h || 1), sgn = o.inside ? -1 : 1;
    const ring0 = [], ring1 = [];
    const circ = Math.PI * (rx0 + rz0);
    for (let i = 0; i <= seg; i++) {
      const t = i / seg, a = a0 + (a1 - a0) * t, c = Math.cos(a), sn = Math.sin(a);
      let nx = c / (rx0 || 1), nz = sn / (rz0 || 1); const l = Math.hypot(nx, nz) || 1; nx /= l; nz /= l;
      const nl = Math.hypot(1, slope), u = t * circ * s;
      ring0.push(this.v(x + c * rx0, y0, z + sn * rz0, sgn * nx / nl, sgn * slope / nl, sgn * nz / nl, u, y0 * s));
      ring1.push(this.v(x + dx + c * rx1, y1, z + dz + sn * rz1, sgn * nx / nl, sgn * slope / nl, sgn * nz / nl, u, y1 * s));
    }
    for (let i = 0; i < seg; i++) { if (o.inside) this.quadi(ring0[i], ring0[i + 1], ring1[i + 1], ring1[i]); else this.quadi(ring0[i], ring1[i], ring1[i + 1], ring0[i + 1]); }
    const capf = (yy, cx, cz, rx, rz, up, spec) => {
      const pm = spec && spec.mat ? this.mat(spec.mat) : null, pc = spec && spec.color ? this.color(spec.color) : null;
      const cs = this.cur.uvScale, ctr = this.v(cx, yy, cz, 0, up, 0, cx * cs, cz * cs); let prev = -1;
      for (let i = 0; i <= seg; i++) {
        const a = a0 + (a1 - a0) * (i / seg), px = cx + Math.cos(a) * rx, pz = cz + Math.sin(a) * rz;
        const id = this.v(px, yy, pz, 0, up, 0, px * cs, pz * cs);
        if (prev >= 0) { if (up > 0) this.tri(ctr, id, prev); else this.tri(ctr, prev, id); }
        prev = id;
      }
      if (pm) this.mat(pm); if (pc) this.color(pc);
    };
    if (o.capTop && full) capf(y1, x + dx, z + dz, rx1, rz1, 1, o.capTop === true ? null : o.capTop);
    if (o.capBottom && full) capf(y0, x, z, rx0, rz0, -1, null);
  }

  /** round tube between two points (barrels, struts, booms, legs).  r1 defaults to r0. */
  tube(p0, p1, r0, r1 = r0, seg = 8, caps = false) {
    const ax = sub(p1, p0), L = V.len(ax); if (L < 1e-6) return;
    const a = [ax[0] / L, ax[1] / L, ax[2] / L];
    const ref = Math.abs(a[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const u = norm(cross(ref, a)), w = cross(a, u), s = this.cur.uvScale;
    const A = [], B = [];
    for (let i = 0; i <= seg; i++) {
      const t = (i / seg) * 2 * Math.PI, c = Math.cos(t), sn = Math.sin(t);
      const nx = u[0] * c + w[0] * sn, ny = u[1] * c + w[1] * sn, nz = u[2] * c + w[2] * sn, uu = (i / seg) * 2 * Math.PI * r0 * s;
      A.push(this.v(p0[0] + nx * r0, p0[1] + ny * r0, p0[2] + nz * r0, nx, ny, nz, uu, 0));
      B.push(this.v(p1[0] + nx * r1, p1[1] + ny * r1, p1[2] + nz * r1, nx, ny, nz, uu, L * s));
    }
    for (let i = 0; i < seg; i++) this.quadi(A[i], A[i + 1], B[i + 1], B[i]);
    if (caps) {
      for (const [p, r, sg] of [[p0, r0, -1], [p1, r1, 1]]) {
        if (caps === 'end' && sg < 0) continue;
        const c = this.v(p[0], p[1], p[2], a[0] * sg, a[1] * sg, a[2] * sg, 0, 0); let prev = -1;
        for (let i = 0; i <= seg; i++) {
          const t = (i / seg) * 2 * Math.PI, cs = Math.cos(t), sn = Math.sin(t);
          const id = this.v(p[0] + (u[0] * cs + w[0] * sn) * r, p[1] + (u[1] * cs + w[1] * sn) * r, p[2] + (u[2] * cs + w[2] * sn) * r, a[0] * sg, a[1] * sg, a[2] * sg, 0, 0);
          if (prev >= 0) { if (sg > 0) this.tri(c, prev, id); else this.tri(c, id, prev); }
          prev = id;
        }
      }
    }
  }

  /** tube through a list of points (constant radius; no mitring - for chains, pipes, bent rails). */
  pipe(pts, r, seg = 5) { for (let i = 0; i < pts.length - 1; i++) this.tube(pts[i], pts[i + 1], r, r, seg); }

  /**
   * Solid of revolution about +Y.  profile: [[r, y], ...] from bottom to top.  o: { seg, x, z, sx, sz (ellipse scale), smooth (deg) }.
   * Radius 0 at an end closes the solid.
   */
  lathe(profile, o = {}) {
    const seg = o.seg || 12, x = o.x || 0, z = o.z || 0, sx = o.sx ?? 1, sz = o.sz ?? 1, s = this.cur.uvScale, cosT = Math.cos((o.smooth ?? 35) * DEG);
    const n = profile.length, sn = [];
    for (let i = 0; i < n - 1; i++) { const a = profile[i], b = profile[i + 1]; const dr = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dr, dy) || 1; sn.push([dy / l, -dr / l]); }
    let vv = 0;
    for (let i = 0; i < n - 1; i++) {
      const a = profile[i], b = profile[i + 1], e = sn[i];
      let n0 = e, n1 = e;
      if (i > 0 && e[0] * sn[i - 1][0] + e[1] * sn[i - 1][1] > cosT) n0 = norm([e[0] + sn[i - 1][0], e[1] + sn[i - 1][1], 0]);
      if (i < n - 2 && e[0] * sn[i + 1][0] + e[1] * sn[i + 1][1] > cosT) n1 = norm([e[0] + sn[i + 1][0], e[1] + sn[i + 1][1], 0]);
      const A = [], B = [], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let k = 0; k <= seg; k++) {
        const t = (k / seg) * 2 * Math.PI, c = Math.cos(t), si = Math.sin(t), uu = (k / seg) * 2 * Math.PI * Math.max(a[0], b[0]) * s;
        A.push(this.v(x + c * a[0] * sx, a[1], z + si * a[0] * sz, c * n0[0], n0[1], si * n0[0], uu, vv * s));
        B.push(this.v(x + c * b[0] * sx, b[1], z + si * b[0] * sz, c * n1[0], n1[1], si * n1[0], uu, (vv + len) * s));
      }
      vv += len;
      for (let k = 0; k < seg; k++) { if (a[0] < 1e-6) this.tri(A[k], B[k], B[k + 1]); else if (b[0] < 1e-6) this.tri(A[k], B[k], A[k + 1]); else this.quadi(A[k], B[k], B[k + 1], A[k + 1]); }
    }
  }

  /**
   * Skin a list of rings (each an array of [x,y,z], all the same length).
   * o: { closed (ring wraps), smooth (default true; false = faceted plates), flip, capStart, capEnd (fan to the ring centroid),
   *      uv: (j, i, p) => [u, v] optional }.  Default orientation: outward for rings that run counter-clockwise seen from the direction the rings advance.
   */
  loft(rings, o = {}) {
    const nr = rings.length, np = rings[0].length, closed = !!o.closed, s = this.cur.uvScale, smooth = o.smooth !== false;
    const flip = !!o.flip;
    const P = (j, i) => rings[j][closed ? ((i % np) + np) % np : Math.max(0, Math.min(np - 1, i))];
    // arc-length uv
    const U = [], Vv = []; let vacc = 0;
    for (let j = 0; j < nr; j++) {
      let u = 0; const row = [0];
      for (let i = 1; i <= np; i++) { const a = rings[j][i - 1], b = rings[j][i % np]; u += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); row.push(u); }
      U.push(row);
      if (j > 0) { const a = rings[j - 1][0], b = rings[j][0]; vacc += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
      Vv.push(vacc);
    }
    const cols = closed ? np + 1 : np;
    if (smooth) {
      const ids = [];
      for (let j = 0; j < nr; j++) {
        const row = [];
        for (let i = 0; i < cols; i++) {
          const p = P(j, i);
          const du = sub(P(j, i + 1), P(j, i - 1)), dv = sub(rings[Math.min(nr - 1, j + 1)][closed ? i % np : i], rings[Math.max(0, j - 1)][closed ? i % np : i]);
          let n = norm(cross(du, dv)); if (flip) n = [-n[0], -n[1], -n[2]];
          const uvp = o.uv ? o.uv(j, i, p) : [U[j][i] * s, Vv[j] * s];
          row.push(this.v(p[0], p[1], p[2], n[0], n[1], n[2], uvp[0], uvp[1]));
        }
        ids.push(row);
      }
      for (let j = 0; j < nr - 1; j++) for (let i = 0; i < cols - 1; i++) {
        if (flip) this.quadi(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1], ids[j][i + 1]); else this.quadi(ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j + 1][i]);
      }
    } else {
      for (let j = 0; j < nr - 1; j++) for (let i = 0; i < cols - 1; i++) {
        const a = P(j, i), b = P(j, i + 1), c = P(j + 1, i + 1), d = P(j + 1, i);
        let n = cross(sub(c, a), sub(d, b)); if (V.len(n) < 1e-9) continue; n = norm(n); if (flip) n = [-n[0], -n[1], -n[2]];
        const i0 = this.v(a[0], a[1], a[2], n[0], n[1], n[2], U[j][i] * s, Vv[j] * s), i1 = this.v(b[0], b[1], b[2], n[0], n[1], n[2], U[j][i + 1] * s, Vv[j] * s);
        const i2 = this.v(c[0], c[1], c[2], n[0], n[1], n[2], U[j + 1][i + 1] * s, Vv[j + 1] * s), i3 = this.v(d[0], d[1], d[2], n[0], n[1], n[2], U[j + 1][i] * s, Vv[j + 1] * s);
        if (flip) this.quadi(i0, i3, i2, i1); else this.quadi(i0, i1, i2, i3);
      }
    }
    const capf = (ring, dirSign) => {
      const c = [0, 0, 0]; for (const p of ring) { c[0] += p[0] / np; c[1] += p[1] / np; c[2] += p[2] / np; }
      let n = [0, 0, 0];
      for (let i = 0; i < np; i++) { const a = sub(ring[i], c), b = sub(ring[(i + 1) % np], c), x = cross(a, b); n[0] += x[0]; n[1] += x[1]; n[2] += x[2]; }
      n = norm(n); const k = dirSign * (flip ? -1 : 1); const nn = [n[0] * k, n[1] * k, n[2] * k];
      const ci = this.v(c[0], c[1], c[2], nn[0], nn[1], nn[2], c[0] * s, c[2] * s), ids = ring.map((p) => this.v(p[0], p[1], p[2], nn[0], nn[1], nn[2], p[0] * s, (p[2] + p[1]) * s));
      const m = closed ? np : np - 1;
      for (let i = 0; i < m; i++) { if (k > 0) this.tri(ci, ids[i], ids[(i + 1) % np]); else this.tri(ci, ids[(i + 1) % np], ids[i]); }
    };
    if (o.capStart) capf(rings[0], -1);
    if (o.capEnd) capf(rings[nr - 1], 1);
  }

  /** UV sphere / ellipsoid.  o: { rx, ry, rz, seg, rings, v0, v1 (latitude range 0 = bottom .. 1 = top) } */
  sphere(c, r, o = {}) {
    const rx = o.rx ?? r, ry = o.ry ?? r, rz = o.rz ?? r, seg = o.seg || 10, rings = o.rings || 6, v0 = o.v0 ?? 0, v1 = o.v1 ?? 1, s = this.cur.uvScale;
    const ids = [];
    for (let j = 0; j <= rings; j++) {
      const ph = (v0 + (v1 - v0) * (j / rings) - 0.5) * Math.PI, cy = Math.sin(ph), cr = Math.cos(ph), row = [];
      for (let i = 0; i <= seg; i++) {
        const t = (i / seg) * 2 * Math.PI, nx = Math.cos(t) * cr, nz = Math.sin(t) * cr;
        const n = norm([nx / rx, cy / ry, nz / rz]);
        row.push(this.v(c[0] + nx * rx, c[1] + cy * ry, c[2] + nz * rz, n[0], n[1], n[2], t * rx * s, ph * ry * s));
      }
      ids.push(row);
    }
    for (let j = 0; j < rings; j++) for (let i = 0; i < seg; i++) this.quadi(ids[j][i], ids[j + 1][i], ids[j + 1][i + 1], ids[j][i + 1]);
  }

  // ---- detail-atlas helpers (bucket 'detail') --------------------------------------------
  /** a flat decal from the atlas: cell name, centre p, facing normal n, size w x h (m).  o: { up, lift, aux, color } */
  decal(cell, p, n, w, h, o = {}) {
    const c = this.atlas.cells[cell]; if (!c) throw new Error(`unknown atlas cell ${cell}`);
    const pm = this.mat('detail'), pa = this.aux(o.aux || 0), pc = o.color ? this.color(o.color) : null;
    n = norm(n);
    let up = o.up || (Math.abs(n[1]) > 0.95 ? [0, 0, -1] : [0, 1, 0]);
    const r = norm(cross(up, n)); up = cross(n, r);
    const lift = o.lift ?? 0.03, hw = w / 2, hh = h / 2;
    const q = [p[0] + n[0] * lift, p[1] + n[1] * lift, p[2] + n[2] * lift];
    const P = (a, b) => [q[0] + r[0] * a + up[0] * b, q[1] + r[1] * a + up[1] * b, q[2] + r[2] * a + up[2] * b];
    this.quad(P(-hw, -hh), P(hw, -hh), P(hw, hh), P(-hw, hh), [c[0], c[1], c[2], c[3]], n);
    this.mat(pm); this.aux(pa); if (pc) this.color(pc);
  }
  /**
   * strip between two polylines A and B (same length) textured with a U-tiling atlas band (railings, trusses, lattice).
   * u advances with distance along A (metres * band.uPerM); v runs from A (band bottom) to B (band top).
   */
  ribbon(A, B, bandName, o = {}) {
    const band = this.atlas.bands[bandName]; if (!band) throw new Error(`unknown atlas band ${bandName}`);
    const pm = this.mat('detail'), upm = o.uPerM ?? band.uPerM;
    let u = o.u0 || 0;
    for (let i = 0; i < A.length - 1; i++) {
      const a0 = A[i], a1 = A[i + 1], b0 = B[i], b1 = B[i + 1], len = V.len(sub(a1, a0)); if (len < 1e-4) continue;
      let du = len * upm; if (o.snap !== false) du = Math.max(1, Math.round(du / band.period)) * band.period; // whole tiles per span -> posts land on corners
      const n = norm(cross(sub(a1, a0), sub(b0, a0)));
      const i0 = this.v(a0[0], a0[1], a0[2], n[0], n[1], n[2], u, band.v0), i1 = this.v(a1[0], a1[1], a1[2], n[0], n[1], n[2], u + du, band.v0);
      const i2 = this.v(b1[0], b1[1], b1[2], n[0], n[1], n[2], u + du, band.v1), i3 = this.v(b0[0], b0[1], b0[2], n[0], n[1], n[2], u, band.v1);
      this.quadi(i0, i1, i2, i3); u += du;
    }
    this.mat(pm);
  }
  /** railing / lifeline along a polyline of deck-edge points [[x,y,z],...].  o: { height (1.05), band ('rail'), closed } */
  fence(pts, o = {}) {
    const h = o.height ?? 1.05; if (o.closed) pts = pts.concat([pts[0]]);
    this.ribbon(pts, pts.map((p) => [p[0], p[1] + h, p[2]]), o.band || 'rail', o);
  }

  // ---- lines (bucket 'lines'; dropped in lod >= 1) ----------------------------------------
  _pid(name) { let id = this.partIndex.get(name); if (id === undefined) { id = this.partNames.length; this.partNames.push(name); this.partIndex.set(name, id); } return id; }
  /** one rigging line.  partB: the part the far end belongs to (so a stay stretches when a mast is moved). */
  line(a, b, partB = null) {
    if (this.lod > 0) return;
    const pm = this.mat('lines'), keep = this.partId;
    const i0 = this.v(a[0], a[1], a[2], 0, 1, 0);
    if (partB != null) this.partId = this._pid(partB);
    const i1 = this.v(b[0], b[1], b[2], 0, 1, 0); this.partId = keep;
    const k = this.cur; if (k.ni + 2 > k.icap) k.growI(k.ni + 2); k.idx[k.ni++] = i0; k.idx[k.ni++] = i1;
    this.mat(pm);
  }
  polyline(pts) { for (let i = 0; i < pts.length - 1; i++) this.line(pts[i], pts[i + 1]); }
  /** hanging line between two points with `sag` metres of droop at mid span. */
  catenary(a, b, sag = 0.3, n = 6, partB = null) {
    if (this.lod > 0) return;
    let prev = a;
    for (let i = 1; i <= n; i++) {
      const t = i / n, p = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      this.line(prev, p, i === n ? partB : (t > 0.5 ? partB : null)); prev = p;
    }
  }

  // ---- fragments: build once, stamp many times ---------------------------------------------
  /** run fn into a private set of buckets (identity transform) and return the result as a reusable fragment. */
  capture(fn) {
    const saved = { buckets: this.buckets, M: this.M, stack: this.stack, flip: this.flip, matName: this.matName, scaled: this._scaled };
    this.buckets = {}; this.M = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0]; this.stack = []; this.flip = false; this._scaled = false; this.mat(saved.matName);
    try { fn(); } finally {
      var frag = { buckets: this.buckets };
      this.buckets = saved.buckets; this.M = saved.M; this.stack = saved.stack; this.flip = saved.flip; this._scaled = saved.scaled; this.mat(saved.matName);
    }
    return frag;
  }
  /** append a captured fragment under the current transform (current part tag; colours as captured). */
  stamp(frag) {
    const m = this.M;
    for (const name in frag.buckets) {
      const src = frag.buckets[name], dst = this.bucket(name), n0 = dst.n;
      if (dst.n + src.n > dst.cap) dst.growV(dst.n + src.n);
      if (dst.ni + src.ni > dst.icap) dst.growI(dst.ni + src.ni);
      for (let i = 0; i < src.n; i++) {
        const i3 = i * 3, o3 = (n0 + i) * 3, x = src.pos[i3], y = src.pos[i3 + 1], z = src.pos[i3 + 2], nx = src.nrm[i3], ny = src.nrm[i3 + 1], nz = src.nrm[i3 + 2];
        dst.pos[o3] = m[0] * x + m[3] * y + m[6] * z + m[9]; dst.pos[o3 + 1] = m[1] * x + m[4] * y + m[7] * z + m[10]; dst.pos[o3 + 2] = m[2] * x + m[5] * y + m[8] * z + m[11];
        dst.nrm[o3] = m[0] * nx + m[3] * ny + m[6] * nz; dst.nrm[o3 + 1] = m[1] * nx + m[4] * ny + m[7] * nz; dst.nrm[o3 + 2] = m[2] * nx + m[5] * ny + m[8] * nz;
        dst.part[n0 + i] = this.partId;
      }
      dst.uv.set(src.uv.subarray(0, src.n * 2), n0 * 2); dst.col.set(src.col.subarray(0, src.n * 3), n0 * 3); dst.aux.set(src.aux.subarray(0, src.n), n0);
      if (src.lines || !this.flip) for (let i = 0; i < src.ni; i++) dst.idx[dst.ni++] = src.idx[i] + n0;
      else for (let i = 0; i < src.ni; i += 3) { dst.idx[dst.ni++] = src.idx[i] + n0; dst.idx[dst.ni++] = src.idx[i + 2] + n0; dst.idx[dst.ni++] = src.idx[i + 1] + n0; }
      dst.n += src.n;
    }
  }

  // ---- output ----------------------------------------------------------------------------
  /** { name: BufferGeometry } for every non-empty bucket.  geometry.userData.part = Uint16Array of part ids per vertex. */
  geometries() {
    const out = {};
    for (const name in this.buckets) {
      const b = this.buckets[name]; if (!b.n || !b.ni) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(b.pos.slice(0, b.n * 3), 3));
      if (!b.lines) {
        g.setAttribute('normal', new THREE.BufferAttribute(b.nrm.slice(0, b.n * 3), 3));
        if (name !== 'far') g.setAttribute('uv', new THREE.BufferAttribute(b.uv.slice(0, b.n * 2), 2));
        if (name === 'cloth' || name === 'detail') g.setAttribute('aAux', new THREE.BufferAttribute(b.aux.slice(0, b.n), 1));
      }
      g.setAttribute('color', new THREE.BufferAttribute(b.col.slice(0, b.n * 3), 3));
      g.setIndex(new THREE.BufferAttribute(b.n < 65536 ? new Uint16Array(b.idx.subarray(0, b.ni)) : b.idx.slice(0, b.ni), 1));
      g.userData.part = b.part.slice(0, b.n);
      g.userData.triangles = b.lines ? 0 : b.ni / 3;
      out[name] = g;
    }
    return out;
  }
}

// ---- plan-outline helpers (arrays of [x, z], symmetric about the centreline) -------------------
export const plan = {
  /** rectangle z0 (fore) .. z1 (aft), half width w. */
  rect(z0, z1, w) { return [[-w, z0], [w, z0], [w, z1], [-w, z1]]; },
  /** tapered: half width w0 at z0, w1 at z1. */
  taper(z0, z1, w0, w1) { return [[-w0, z0], [w0, z0], [w1, z1], [-w1, z1]]; },
  /**
   * general superstructure block.  o: { z0, z1, w (half width) | w0, w1, front: 'flat'|'round'|'bevel'|'point', back: same, rf, rb (corner size m), seg }
   */
  block(o) {
    const z0 = o.z0, z1 = o.z1, w0 = o.w0 ?? o.w, w1 = o.w1 ?? o.w, seg = o.seg || 5;
    const wAt = (z) => w0 + (w1 - w0) * ((z - z0) / (z1 - z0 || 1));
    const half = []; // starboard side from fore centreline to aft centreline
    const end = (kind, r, zc, dir) => { // dir -1 fore, +1 aft ; returns points from centreline outward (fore) or inward (aft)
      const w = wAt(zc), pts = [];
      r = Math.min(r ?? Math.min(w, 2.5), w);
      if (kind === 'round') { for (let i = 0; i <= seg; i++) { const a = (i / seg) * Math.PI / 2; pts.push([w - r + Math.sin(a) * r, zc - dir * (Math.cos(a) * r - r)]); } if (w - r > 1e-3) pts.unshift([0, zc]); }
      else if (kind === 'bevel') { pts.push([0, zc], [w - r, zc], [w, zc - dir * -r]); }
      else if (kind === 'point') { pts.push([0, zc], [w, zc - dir * -(r)]); }
      else pts.push([0, zc], [w, zc]);
      return pts;
    };
    const f = end(o.front || 'flat', o.rf, z0, -1), b = end(o.back || 'flat', o.rb, z1, 1).reverse();
    for (const p of f) half.push(p);
    for (const p of b) half.push(p);
    // dedupe, then mirror
    const st = []; for (const p of half) { const q = st[st.length - 1]; if (!q || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-4) st.push(p); }
    const out = st.slice();
    for (let i = st.length - 1; i >= 0; i--) { const p = st[i]; if (p[0] > 1e-4) out.push([-p[0], p[1]]); }
    return out;
  },
  /** ellipse / circle outline. */
  ellipse(cx, cz, rx, rz, seg = 16) { const o = []; for (let i = 0; i < seg; i++) { const a = (i / seg) * 2 * Math.PI; o.push([cx + Math.cos(a) * rx, cz + Math.sin(a) * rz]); } return o; },
  /** regular polygon / octagon etc. (flat side facing fore/aft when `flat` is true). */
  ngon(cx, cz, rx, rz, n = 8, flat = true) { const o = []; for (let i = 0; i < n; i++) { const a = ((i + (flat ? 0.5 : 0)) / n) * 2 * Math.PI; o.push([cx + Math.sin(a) * rx, cz - Math.cos(a) * rz]); } return o; },
  /** offset a symmetric convex-ish outline inward by d (simple scale about its centroid span). */
  inset(poly, d) {
    let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
    const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, sx = Math.max(0.05, (x1 - x0 - 2 * d) / (x1 - x0 || 1)), sz = Math.max(0.05, (z1 - z0 - 2 * d) / (z1 - z0 || 1));
    return poly.map((p) => [cx + (p[0] - cx) * sx, cz + (p[1] - cz) * sz]);
  },
  bounds(poly) { let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9; for (const p of poly) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); } return { xMin: x0, xMax: x1, zMin: z0, zMax: z1 }; },
};

/** piecewise-linear interpolation through [[x, y], ...] (sorted by x), clamped. */
export function interp(tbl, x) {
  if (x <= tbl[0][0]) return tbl[0][1];
  for (let i = 1; i < tbl.length; i++) if (x <= tbl[i][0]) { const a = tbl[i - 1], b = tbl[i]; return a[1] + (b[1] - a[1]) * ((x - a[0]) / (b[0] - a[0] || 1)); }
  return tbl[tbl.length - 1][1];
}
/** smooth (monotone-ish Catmull-Rom) interpolation through [[x, y], ...]. */
export function spline(tbl, x) {
  const n = tbl.length;
  if (x <= tbl[0][0]) return tbl[0][1];
  if (x >= tbl[n - 1][0]) return tbl[n - 1][1];
  let i = 1; while (tbl[i][0] < x) i++;
  const p1 = tbl[i - 1], p2 = tbl[i], p0 = tbl[Math.max(0, i - 2)], p3 = tbl[Math.min(n - 1, i + 1)];
  const h = p2[0] - p1[0], t = (x - p1[0]) / h;
  const m1 = (p2[1] - p0[1]) / ((p2[0] - p0[0]) || 1) * h, m2 = (p3[1] - p1[1]) / ((p3[0] - p1[0]) || 1) * h;
  const t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * p1[1] + (t3 - 2 * t2 + t) * m1 + (-2 * t3 + 3 * t2) * p2[1] + (t3 - t2) * m2;
}
export const sstep = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a || 1))); return t * t * (3 - 2 * t); };
