// Path mathematics for the flight kit: time-stamped Hermite paths with pinned velocities, planar
// line/arc geometry with arc-length parametrisation (fillets, Dubins connectors), 1-D C1 profiles
// (speed and altitude ramps) and a small point-mass integrator for vertical-plane manoeuvres.
// Renderer-free; depends on three.js only for Vector3 in a few signatures.
//
// Conventions (docs/ARCHITECTURE.md section 2): world +X east, +Y up, +Z south; headings in degrees true,
// clockwise from north: heading h -> direction (sin h, -cos h) in (x, z).  A RIGHT turn increases the heading.
import * as THREE from 'three';

export const DEG = Math.PI / 180;
export const G = 9.80665;
const TAU = Math.PI * 2;

export const mod360 = (a) => ((a % 360) + 360) % 360;
/** shortest signed difference b - a in (-180, 180]. */
export const dAng = (a, b) => { const d = mod360(b - a + 180) - 180; return d === -180 ? 180 : d; };
export const hdgX = (h) => Math.sin(h * DEG);
export const hdgZ = (h) => -Math.cos(h * DEG);
export const bearing = (x0, z0, x1, z1) => mod360(Math.atan2(x1 - x0, -(z1 - z0)) / DEG);
export const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
export const smooth = (u) => { u = clamp(u, 0, 1); return u * u * (3 - 2 * u); };
export const smoother = (u) => { u = clamp(u, 0, 1); return u * u * u * (u * (u * 6 - 15) + 10); };

// =============================================================================================================
// KnotPath: C1 cubic Hermite through knots (t, position, velocity).  Position AND velocity are pinned at every
// knot, so straight constant-speed legs, constant-acceleration legs and (densely sampled) arcs are reproduced
// essentially exactly, and two paths that share an end knot join with continuous velocity.
// =============================================================================================================
export class KnotPath {
  constructor(capacity = 32) {
    this.n = 0;
    this.t = new Float64Array(capacity);
    this.p = new Float64Array(capacity * 3);
    this.v = new Float64Array(capacity * 3);
    this._i = 0;
  }
  _grow() {
    const c = this.t.length * 2;
    const t = new Float64Array(c), p = new Float64Array(c * 3), v = new Float64Array(c * 3);
    t.set(this.t); p.set(this.p); v.set(this.v);
    this.t = t; this.p = p; this.v = v;
  }
  /** Append a knot.  A knot at (almost) the same time as the last one replaces it. */
  push(t, px, py, pz, vx, vy, vz) {
    let i = this.n;
    if (i > 0) {
      const dt = t - this.t[i - 1];
      if (dt < -1e-6) throw new Error(`[KnotPath] knots must be pushed in time order (t=${t.toFixed(3)} after ${this.t[i - 1].toFixed(3)})`);
      if (dt < 1e-6) i = i - 1; else if (i === this.t.length) this._grow();
    }
    this.t[i] = t;
    this.p[3 * i] = px; this.p[3 * i + 1] = py; this.p[3 * i + 2] = pz;
    this.v[3 * i] = vx; this.v[3 * i + 1] = vy; this.v[3 * i + 2] = vz;
    this.n = i + 1;
    return this;
  }
  get start() { return this.t[0]; }
  get end() { return this.t[this.n - 1]; }
  get duration() { return this.end - this.start; }
  /** Drop every knot after time t and end the path exactly at t (state sampled from the curve). */
  truncate(t) {
    if (t >= this.end) return this;
    if (t <= this.start) { this.n = 1; return this; }
    const P = this.position(t, _a), V = this.velocity(t, _b);
    let k = 0;
    while (k < this.n && this.t[k] < t - 1e-6) k++;
    this.n = k;
    this.push(t, P.x, P.y, P.z, V.x, V.y, V.z);
    this._i = 0;
    return this;
  }
  _seg(t) {
    const T = this.t, n = this.n;
    let i = this._i;
    if (i > n - 2) i = n - 2;
    if (i >= 0 && T[i] <= t && t <= T[i + 1]) return i;
    if (i >= 0 && i + 2 < n && T[i + 1] <= t && t <= T[i + 2]) return (this._i = i + 1);
    let lo = 0, hi = n - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; }
    return (this._i = lo);
  }
  /** Position at time t.  Outside [start, end] the path continues in a straight line at its end velocity. */
  position(t, out = new THREE.Vector3()) {
    const n = this.n, T = this.t, P = this.p, V = this.v;
    if (n === 1 || t <= T[0]) { const d = n === 1 ? t - T[0] : t - T[0]; return out.set(P[0] + V[0] * d, P[1] + V[1] * d, P[2] + V[2] * d); }
    if (t >= T[n - 1]) { const j = 3 * (n - 1), d = t - T[n - 1]; return out.set(P[j] + V[j] * d, P[j + 1] + V[j + 1] * d, P[j + 2] + V[j + 2] * d); }
    const i = this._seg(t), a = 3 * i, b = a + 3, h = T[i + 1] - T[i], u = (t - T[i]) / h;
    const u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = (u3 - 2 * u2 + u) * h, h01 = -2 * u3 + 3 * u2, h11 = (u3 - u2) * h;
    return out.set(
      h00 * P[a] + h10 * V[a] + h01 * P[b] + h11 * V[b],
      h00 * P[a + 1] + h10 * V[a + 1] + h01 * P[b + 1] + h11 * V[b + 1],
      h00 * P[a + 2] + h10 * V[a + 2] + h01 * P[b + 2] + h11 * V[b + 2],
    );
  }
  velocity(t, out = new THREE.Vector3()) {
    const n = this.n, T = this.t, P = this.p, V = this.v;
    if (n === 1 || t <= T[0]) return out.set(V[0], V[1], V[2]);
    if (t >= T[n - 1]) { const j = 3 * (n - 1); return out.set(V[j], V[j + 1], V[j + 2]); }
    const i = this._seg(t), a = 3 * i, b = a + 3, h = T[i + 1] - T[i], u = (t - T[i]) / h;
    const u2 = u * u;
    const d00 = (6 * u2 - 6 * u) / h, d10 = 3 * u2 - 4 * u + 1, d01 = -d00, d11 = 3 * u2 - 2 * u;
    return out.set(
      d00 * P[a] + d10 * V[a] + d01 * P[b] + d11 * V[b],
      d00 * P[a + 1] + d10 * V[a + 1] + d01 * P[b + 1] + d11 * V[b + 1],
      d00 * P[a + 2] + d10 * V[a + 2] + d01 * P[b + 2] + d11 * V[b + 2],
    );
  }
  /** Acceleration smoothed over +-h seconds (central difference of the velocity): used for bank and load factor. */
  acceleration(t, out = new THREE.Vector3(), h = 0.4) {
    this.velocity(t - h, _a); this.velocity(t + h, _b);
    return out.subVectors(_b, _a).multiplyScalar(1 / (2 * h));
  }
  /** Knot i as plain numbers (debugging / plots). */
  knot(i) { return { t: this.t[i], p: [this.p[3 * i], this.p[3 * i + 1], this.p[3 * i + 2]], v: [this.v[3 * i], this.v[3 * i + 1], this.v[3 * i + 2]] }; }
}
const _a = new THREE.Vector3(), _b = new THREE.Vector3();

// =============================================================================================================
// Curve1D: C1 piecewise-cubic y(x) through nodes with pinned slopes (used for s(t) and altitude(s)).
// =============================================================================================================
export class Curve1D {
  constructor() { this.x = []; this.y = []; this.m = []; this._i = 0; }
  add(x, y, m) {
    const n = this.x.length;
    if (n && x <= this.x[n - 1] + 1e-9) { this.y[n - 1] = y; this.m[n - 1] = m; return this; }
    this.x.push(x); this.y.push(y); this.m.push(m);
    return this;
  }
  get x0() { return this.x[0]; }
  get x1() { return this.x[this.x.length - 1]; }
  get y1() { return this.y[this.y.length - 1]; }
  _seg(x) {
    const X = this.x, n = X.length;
    let i = this._i;
    if (i > n - 2) i = n - 2;
    if (i >= 0 && X[i] <= x && x <= X[i + 1]) return i;
    let lo = 0, hi = n - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (X[mid] <= x) lo = mid; else hi = mid - 1; }
    return (this._i = lo);
  }
  at(x) {
    const X = this.x, Y = this.y, M = this.m, n = X.length;
    if (n === 1 || x <= X[0]) return Y[0] + M[0] * (x - X[0]);
    if (x >= X[n - 1]) return Y[n - 1] + M[n - 1] * (x - X[n - 1]);
    const i = this._seg(x), h = X[i + 1] - X[i], u = (x - X[i]) / h, u2 = u * u, u3 = u2 * u;
    return (2 * u3 - 3 * u2 + 1) * Y[i] + (u3 - 2 * u2 + u) * h * M[i] + (-2 * u3 + 3 * u2) * Y[i + 1] + (u3 - u2) * h * M[i + 1];
  }
  d(x) {
    const X = this.x, Y = this.y, M = this.m, n = X.length;
    if (n === 1 || x <= X[0]) return M[0];
    if (x >= X[n - 1]) return M[n - 1];
    const i = this._seg(x), h = X[i + 1] - X[i], u = (x - X[i]) / h, u2 = u * u;
    return ((6 * u2 - 6 * u) / h) * (Y[i] - Y[i + 1]) + (3 * u2 - 4 * u + 1) * M[i] + (3 * u2 - 2 * u) * M[i + 1];
  }
  /** x such that at(x) = y, for a non-decreasing curve (bisection; exact enough for knot placement). */
  inv(y) {
    const X = this.x, Y = this.y, n = X.length;
    if (y <= Y[0]) return X[0];
    if (y >= Y[n - 1]) return X[n - 1];
    let lo = 0, hi = n - 1;
    while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (Y[mid] <= y) lo = mid; else hi = mid; }
    let a = X[lo], b = X[hi];
    for (let k = 0; k < 48; k++) { const m = 0.5 * (a + b); if (this.at(m) < y) a = m; else b = m; }
    return 0.5 * (a + b);
  }
}

/**
 * Three-piece C1 ramp from (x0, y0, slope m0) to (x1, y1, slope m1): slope changes linearly over d0 at the
 * start and d1 at the end and is constant in between (constant "cruise" slope solved so the end value is exact).
 * Used both for distance-versus-time (slope = speed) and altitude-versus-distance (slope = climb gradient).
 * Appends nodes to `curve` (which must already end at (x0, y0) or be empty).  Returns the cruise slope.
 */
export function ramp(curve, x0, x1, y0, y1, m0, m1, d0, d1) {
  const L = x1 - x0;
  if (!(L > 1e-9)) { curve.add(x1, y1, m1); return m1; }
  d0 = clamp(d0, 0, L * 0.5); d1 = clamp(d1, 0, L * 0.5);
  let mc = (y1 - y0 - 0.5 * d0 * m0 - 0.5 * d1 * m1) / (L - 0.5 * d0 - 0.5 * d1);
  if (curve.x.length === 0) curve.add(x0, y0, m0);
  if (d0 > 1e-6) curve.add(x0 + d0, y0 + 0.5 * d0 * (m0 + mc), mc);
  if (d1 > 1e-6 && L - d1 > d0 + 1e-6) curve.add(x1 - d1, y1 - 0.5 * d1 * (mc + m1), mc);
  curve.add(x1, y1, m1);
  return mc;
}

/**
 * Speed profile s(t) over [tA, tB] covering distance L, starting at speed vA and ending at vB, with speed
 * changes limited to about aMax.  Returns { curve, vCruise }.  Never lets the cruise speed fall below 5 % of the
 * mean speed (a path that would need the aircraft to stop is the caller's problem and is reported upstream).
 */
export function speedProfile(curve, tA, tB, sA, L, vA, vB, aMax = 1.5, vFloor = 0) {
  const dt = tB - tA, mean = L / dt;
  const lim = (v, vc, a) => Math.min(dt * 0.45, Math.max(0.6, Math.abs(vc - v) / a));
  const solve = (d0, d1) => (L - 0.5 * d0 * vA - 0.5 * d1 * vB) / (dt - 0.5 * d0 - 0.5 * d1);
  let a0 = aMax, a1 = aMax, d0 = lim(vA, mean, a0), d1 = lim(vB, mean, a1), vc = mean;
  for (let it = 0; it < 12; it++) {
    for (let k = 0; k < 4; k++) { vc = solve(d0, d1); d0 = lim(vA, vc, a0); d1 = lim(vB, vc, a1); }
    vc = solve(d0, d1);
    // a long, gentle deceleration from a fast start (or up to a fast end) can drag the cruise speed below the
    // stall: brake / accelerate harder instead (throttle back, dive brakes) - up to 3x the comfortable rate
    if (vc >= Math.min(vFloor, mean * 0.98) || it === 11) break;
    if (vA > vc && a0 < aMax * 3) a0 *= 1.3;
    if (vB > vc && a1 < aMax * 3) a1 *= 1.3;
    if (!(vA > vc && a0 < aMax * 3) && !(vB > vc && a1 < aMax * 3)) break;
  }
  if (vc < 0.05 * mean) {
    // cannot ramp that fast: spread the speed change over the whole interval (two half ramps)
    d0 = d1 = dt * 0.5;
    vc = (L - 0.25 * dt * (vA + vB)) / (0.5 * dt);
    if (vc < 0.05 * mean) {
      // still infeasible: scale the end speeds down (a visible speed step, reported by the continuity check)
      const k = (0.95 * L) / (0.25 * dt * (vA + vB));
      vA *= k; vB *= k; vc = (L - 0.25 * dt * (vA + vB)) / (0.5 * dt);
    }
  }
  if (curve.x.length === 0) curve.add(tA, sA, vA);
  if (d0 > 1e-6) curve.add(tA + d0, sA + 0.5 * d0 * (vA + vc), vc);
  if (dt - d1 > d0 + 1e-6) curve.add(tB - d1, sA + L - 0.5 * d1 * (vc + vB), vc);
  curve.add(tB, sA + L, vB);
  return vc;
}

/** Duration needed to cover L starting at vA, cruising at vC and ending at vB with accelerations of aMax. */
export function profileDuration(L, vA, vC, vB, aMax = 1.5) {
  const tA = Math.abs(vC - vA) / aMax, tB = Math.abs(vC - vB) / aMax;
  const dA = 0.5 * tA * (vA + vC), dB = 0.5 * tB * (vC + vB);
  if (dA + dB <= L) return tA + tB + (L - dA - dB) / Math.max(1, vC);
  return (2 * L) / Math.max(1, vA + vB); // too short to reach the cruise speed: straight ramp from vA to vB
}

/**
 * Monotone C1 interpolation (Fritsch-Carlson) through nodes [[x, y], ...] with optional pinned end slopes.
 * No overshoot: level stretches stay level, and a climb never dips first.
 */
export function monotoneCurve(nodes, m0 = null, m1 = null) {
  const n = nodes.length, c = new Curve1D();
  if (n === 1) { c.add(nodes[0][0], nodes[0][1], m0 || 0); return c; }
  const d = [];
  for (let i = 0; i < n - 1; i++) d.push((nodes[i + 1][1] - nodes[i][1]) / Math.max(1e-9, nodes[i + 1][0] - nodes[i][0]));
  const m = new Array(n);
  m[0] = m0 == null ? d[0] : m0;
  m[n - 1] = m1 == null ? d[n - 2] : m1;
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (2 * d[i - 1] * d[i]) / (d[i - 1] + d[i]);
  for (let i = 0; i < n - 1; i++) {
    if (Math.abs(d[i]) < 1e-12) {
      // a level stretch: interior slopes must vanish; pinned end slopes are kept (a brief, bounded bulge)
      if (i > 0) m[i] = 0;
      if (i + 1 < n - 1) m[i + 1] = 0;
      continue;
    }
    let a = m[i] / d[i], b = m[i + 1] / d[i];
    if (a < 0 && !(i === 0 && m0 != null)) { m[i] = 0; a = 0; }
    if (b < 0 && !(i + 1 === n - 1 && m1 != null)) { m[i + 1] = 0; b = 0; }
    const s = a * a + b * b;
    if (s > 9 && a >= 0 && b >= 0) { const k = 3 / Math.sqrt(s); m[i] = k * a * d[i]; m[i + 1] = k * b * d[i]; }
  }
  for (let i = 0; i < n; i++) c.add(nodes[i][0], nodes[i][1], m[i]);
  return c;
}

// =============================================================================================================
// Planar: a path in the horizontal plane made of straight lines and circular arcs, parametrised by arc length.
// =============================================================================================================
export class Planar {
  constructor(x, z, h) {
    this.x0 = x; this.z0 = z; this.h0 = h;
    this.x = x; this.z = z; this.h = h; // running end state
    this.els = [];                       // { s0, len, x, z, h, R, dir }  (R = 0 for a line)
    this.len = 0;
    this.marks = [];                     // user marks: { s, tag }
  }
  line(len) {
    if (len > 1e-6) {
      this.els.push({ s0: this.len, len, x: this.x, z: this.z, h: this.h, R: 0, dir: 0 });
      this.x += hdgX(this.h) * len; this.z += hdgZ(this.h) * len; this.len += len;
    }
    return this;
  }
  /** Arc of radius R turning `dir` (+1 right / -1 left) through `ang` degrees (may exceed 360). */
  arc(R, dir, ang) {
    if (ang > 1e-6 && R > 1e-6) {
      const len = R * ang * DEG;
      this.els.push({ s0: this.len, len, x: this.x, z: this.z, h: this.h, R, dir });
      // centre is R to the right (dir=+1) or left (dir=-1) of the aircraft
      const cx = this.x + hdgX(this.h + 90) * R * dir, cz = this.z + hdgZ(this.h + 90) * R * dir;
      this.h = mod360(this.h + dir * ang);
      this.x = cx - hdgX(this.h + 90) * R * dir; this.z = cz - hdgZ(this.h + 90) * R * dir;
      this.len += len;
    }
    return this;
  }
  mark(tag, s = this.len) { this.marks.push({ s, tag }); return this; }
  /** Point at arc length s: out = { x, z, h (deg), k (signed curvature 1/m, + = right turn), arc (bool) }. */
  at(s, out = {}) {
    const E = this.els, n = E.length;
    if (n === 0) { out.x = this.x0 + hdgX(this.h0) * s; out.z = this.z0 + hdgZ(this.h0) * s; out.h = this.h0; out.k = 0; out.arc = false; return out; }
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (E[mid].s0 <= s) lo = mid; else hi = mid - 1; }
    const e = E[lo], d = s - e.s0;
    if (e.R === 0) { out.x = e.x + hdgX(e.h) * d; out.z = e.z + hdgZ(e.h) * d; out.h = e.h; out.k = 0; out.arc = false; return out; }
    const cx = e.x + hdgX(e.h + 90) * e.R * e.dir, cz = e.z + hdgZ(e.h + 90) * e.R * e.dir;
    const h = e.h + e.dir * (d / e.R) / DEG;
    out.x = cx - hdgX(h + 90) * e.R * e.dir; out.z = cz - hdgZ(h + 90) * e.R * e.dir; out.h = mod360(h); out.k = e.dir / e.R; out.arc = true;
    return out;
  }
  /** Arc lengths at which the geometry changes (element boundaries). */
  breaks() { return this.els.map((e) => e.s0).concat(this.len); }
  /** Append the elements of a Dubins / turn-to-point solution. */
  append(sol) {
    for (const s of sol.segs) { if (s.R) this.arc(s.R, s.dir, s.ang); else this.line(s.len); }
    return this;
  }
}

/**
 * Turn then fly straight to a point (no heading constraint at the end).
 * Returns { len, segs:[arc, line], hs (straight heading) } for the shorter of the two turn directions,
 * or null when the point lies inside both turning circles.
 * @param {number} dirPref  0 = shorter, +1 force right, -1 force left
 */
export function turnToPoint(x0, z0, h0, x1, z1, R, dirPref = 0) {
  let best = null;
  for (const dir of dirPref ? [dirPref] : [1, -1]) {
    const cx = x0 + hdgX(h0 + 90) * R * dir, cz = z0 + hdgZ(h0 + 90) * R * dir;
    const D = Math.hypot(x1 - cx, z1 - cz);
    if (D < R * 1.0001) continue;
    const l = Math.sqrt(D * D - R * R), beta = bearing(cx, cz, x1, z1);
    const hs = mod360(beta + dir * Math.atan2(R, l) / DEG);
    let ang = mod360(dir * (hs - h0));
    if (ang > 359.999) ang = 0;
    const len = R * ang * DEG + l;
    if (!best || len < best.len) best = { len, hs, segs: [{ R, dir, ang }, { len: l }] };
  }
  return best;
}

/**
 * Dubins connector (turn - straight - turn) from pose (x0, z0, h0) to pose (x1, z1, h1) with turn radius R.
 * @param {object} [o]  first: +1 | -1 force the direction of the first turn; last: same for the last turn
 * @returns {{ len:number, type:string, segs:Array }} the shortest admissible path
 */
export function dubins(x0, z0, h0, x1, z1, h1, R, o = {}) {
  let best = null;
  const c0 = (dir) => [x0 + hdgX(h0 + 90) * R * dir, z0 + hdgZ(h0 + 90) * R * dir];
  const c1 = (dir) => [x1 + hdgX(h1 + 90) * R * dir, z1 + hdgZ(h1 + 90) * R * dir];
  for (const d0 of o.first ? [o.first] : [1, -1]) {
    for (const d1 of o.last ? [o.last] : [1, -1]) {
      const [ax, az] = c0(d0), [bx, bz] = c1(d1);
      const D = Math.hypot(bx - ax, bz - az), beta = bearing(ax, az, bx, bz);
      let hs, l;
      if (d0 === d1) { hs = D < 1e-6 ? h0 : beta; l = D; }
      else {
        if (D < 2 * R) continue;
        l = Math.sqrt(D * D - 4 * R * R);
        hs = mod360(beta + d0 * Math.atan2(2 * R, l) / DEG);
      }
      let a0 = mod360(d0 * (hs - h0)), a1 = mod360(d1 * (h1 - hs));
      if (a0 > 359.99) a0 = 0;
      if (a1 > 359.99) a1 = 0;
      const len = R * (a0 + a1) * DEG + l;
      if (!best || len < best.len) best = { len, hs, type: (d0 > 0 ? 'R' : 'L') + 'S' + (d1 > 0 ? 'R' : 'L'), segs: [{ R, dir: d0, ang: a0 }, { len: l }, { R, dir: d1, ang: a1 }] };
    }
  }
  return best;
}

// =============================================================================================================
// Sampling a planar path + s(t) + altitude(s) into knots.
// =============================================================================================================
const _pt = {};
/**
 * @param {KnotPath} out
 * @param {Planar} planar
 * @param {Curve1D} sOfT       arc length versus time (non-decreasing)
 * @param {Curve1D|function} alt   altitude versus arc length (Curve1D) or (x, z, s) -> y (terrain following)
 * @param {object} [o]  maxDt (straight legs, default 15), arcDeg (default 4), arcDt (default 1.5), ground (bool: alt is a function)
 */
export function sampleKnots(out, planar, sOfT, alt, o = {}) {
  const arcDeg = o.arcDeg || 4, arcDt = o.arcDt || 1.5, maxDt = o.maxDt || 15, cruiseDt = o.cruiseDt || 120;
  const tA = sOfT.x0, tB = sOfT.x1, L = planar.len;
  const isFn = typeof alt === 'function';
  const times = new Set(sOfT.x);
  for (const s of planar.breaks()) if (s > 1e-6 && s < L - 1e-6) times.add(sOfT.inv(s));
  if (!isFn) for (const s of alt.x) if (s > 1e-6 && s < L - 1e-6) times.add(sOfT.inv(s));
  for (const m of planar.marks) if (m.s > 1e-6 && m.s < L - 1e-6) times.add(sOfT.inv(m.s));
  const ts = [...times].filter((t) => t >= tA - 1e-9 && t <= tB + 1e-9).sort((a, b) => a - b);
  const emit = (t) => {
    const s = clamp(sOfT.at(t), 0, L), v = Math.max(0, sOfT.d(t));
    planar.at(s, _pt);
    let y, dy;
    if (isFn) {
      y = alt(_pt.x, _pt.z, s);
      const e = 4, y2 = alt(_pt.x + hdgX(_pt.h) * e, _pt.z + hdgZ(_pt.h) * e, s + e), y1 = alt(_pt.x - hdgX(_pt.h) * e, _pt.z - hdgZ(_pt.h) * e, s - e);
      dy = (y2 - y1) / (2 * e);
    } else { y = alt.at(s); dy = alt.d(s); }
    out.push(t, _pt.x, y, _pt.z, v * hdgX(_pt.h), v * dy, v * hdgZ(_pt.h));
  };
  for (let i = 0; i < ts.length; i++) {
    const t0 = ts[i];
    emit(t0);
    if (i === ts.length - 1) break;
    const t1 = ts[i + 1], dt = t1 - t0;
    if (dt < 1e-6) continue;
    const s0 = sOfT.at(t0), s1 = sOfT.at(t1), sm = 0.5 * (s0 + s1);
    planar.at(sm, _pt);
    let n;
    if (_pt.arc) n = Math.ceil(Math.max(Math.abs((s1 - s0) * _pt.k) / (arcDeg * DEG), dt / arcDt));
    else if (isFn) n = Math.ceil(Math.max(dt / 2, (s1 - s0) / 20));
    else {
      const flat = Math.abs(alt.d(s0)) < 1e-6 && Math.abs(alt.d(s1)) < 1e-6 && Math.abs(alt.at(s1) - alt.at(s0)) < 0.01;
      const steady = Math.abs(sOfT.d(t0) - sOfT.d(t1)) < 0.01;
      n = Math.ceil(dt / (flat && steady ? cruiseDt : maxDt));
    }
    for (let k = 1; k < n; k++) emit(t0 + (dt * k) / n);
  }
  return out;
}

// =============================================================================================================
// Point-mass integrator for manoeuvres that are easier to state as control histories (dives, pull-outs,
// take-off fly-aways, pursuit curves).  State: position, heading psi (deg), flight-path angle gam (deg, + up),
// true speed v (m/s).  ctrl(tau, state) -> { hdgRate (deg/s), gamRate (deg/s), acc (m/s^2 along the path) }.
// =============================================================================================================
/**
 * @param {{t:number,x:number,y:number,z:number,hdg:number,gam:number,v:number}} s0
 * @param {number} duration  seconds (or an upper bound when `until` is given)
 * @param {function} ctrl
 * @param {object} [o]  dt (default 0.05), emit (knot spacing, default 0.5), until(state) -> true to stop
 * @returns {{ knots:number[][], end:object }} knots as [t, x, y, z, vx, vy, vz]
 */
export function integrate(s0, duration, ctrl, o = {}) {
  const dt = o.dt || 0.05, emitDt = o.emit || 0.5;
  const s = { t: s0.t, x: s0.x, y: s0.y, z: s0.z, hdg: s0.hdg, gam: s0.gam || 0, v: s0.v };
  const knots = [];
  const push = () => {
    const cg = Math.cos(s.gam * DEG);
    knots.push([s.t, s.x, s.y, s.z, s.v * cg * hdgX(s.hdg), s.v * Math.sin(s.gam * DEG), s.v * cg * hdgZ(s.hdg)]);
  };
  push();
  let tau = 0, nextEmit = emitDt;
  const c = { hdgRate: 0, gamRate: 0, acc: 0 };
  while (tau < duration - 1e-9) {
    const h = Math.min(dt, duration - tau);
    const u = ctrl(tau, s, c) || c;
    // midpoint rule
    const hm = s.hdg + 0.5 * h * (u.hdgRate || 0), gm = s.gam + 0.5 * h * (u.gamRate || 0), vm = Math.max(1, s.v + 0.5 * h * (u.acc || 0));
    const cg = Math.cos(gm * DEG);
    s.x += vm * cg * hdgX(hm) * h; s.y += vm * Math.sin(gm * DEG) * h; s.z += vm * cg * hdgZ(hm) * h;
    s.hdg += h * (u.hdgRate || 0); s.gam = clamp(s.gam + h * (u.gamRate || 0), -89, 89); s.v = Math.max(1, s.v + h * (u.acc || 0));
    tau += h; s.t = s0.t + tau;
    const stop = o.until && o.until(s, tau);
    if (stop || tau >= nextEmit - 1e-9 || tau >= duration - 1e-9) { push(); nextEmit = tau + emitDt; }
    if (stop) break;
  }
  s.hdg = mod360(s.hdg);
  return { knots, end: s };
}

/** Shift integrator knots by a displacement and a time offset (manoeuvres simulated at the origin, then placed). */
export function shiftKnots(knots, dx, dy, dz, dt = 0) {
  for (const k of knots) { k[0] += dt; k[1] += dx; k[2] += dy; k[3] += dz; }
  return knots;
}
