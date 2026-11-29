// planekit.js - procedural aircraft modelling kit (no external model files).
//
// A type module describes an aircraft with a handful of calls on a Kit:
//   k.body()    fuselage / nacelle / float / hull lofted from cross-section stations (superellipse or chined hull sections)
//   k.surf()    wing / tailplane / fin from aerofoil sections (taper, dihedral, arbitrary planform, rounded tips, control-surface lines)
//   k.canopy()  framed greenhouse fitted to a body's sill line          k.crew()   seated crew figure
//   k.lathe()   bodies of revolution (cowlings, spinners, bombs, wheels)  k.tube() / k.box() / k.ellipsoid() / k.plate()
//   k.prop()    hub + static blades + a registered spinning disc         k.gearLeg() / k.joint()  animated rigid sub-parts
// The same description is built at three levels of detail (0 far, 1 mid, 2 hero): every primitive picks its own
// tessellation from k.detail and small parts are simply skipped with `if (k.hero)`.
//
// MODEL FRAME: nose -Z, right wing +X, up +Y, metres, origin at the centre of gravity.
//
// VERTEX FORMAT (one merged geometry per level of detail, drawn with the material in planekit_shader.js):
//   position, normal
//   aA = (part id, upper/lower field, line field X, line field Y)
//   aB = (shade multiplier, joint id + 1, visibility group, 0)
// "upper/lower field": > 0.5 takes the upper camouflage colour, < 0.5 the lower; the isoline is the demarcation.
// "line fields": 1.0 at vertices on a strong line (control-surface gaps, cowl joints), 2.0 on a weak line (ribs, frames),
//   1.5 elsewhere; the fragment shader draws anti-aliased lines where the interpolated field passes 1.0 / 2.0.
//   Channel X carries lines running along a part (hinge lines, spars), channel Y lines running across it (ribs, frames).
import * as THREE from 'three';

export const PART = Object.freeze({
  FUSE: 0, WING: 1, TAILH: 2, FIN: 3, COWL: 4, ANTIGLARE: 5, METAL: 6, TYRE: 7, PROP: 8, SPIN: 9,
  GLASS: 10, FRAME: 11, INTERIOR: 12, SUIT: 13, HEAD: 14, ORD: 15, ORD2: 16, DARK: 17, FLOAT: 18,
  ENGINE: 19, TRIM: 20, PERF: 21, SKIN: 22, FABRIC: 23, COUNT: 24,
});
/** Visibility groups (per-instance bit mask; bit = group - 1). */
export const VIS = Object.freeze({ ALWAYS: 0, GEAR: 1, BLADES: 2, LOAD_A: 3, LOAD_B: 4, LOAD_C: 5, LOAD_D: 6, BEACH: 7, CREW: 8 });
export const visBit = (g) => (g > 0 ? 1 << (g - 1) : 0);
/** Animation channels (per-instance floats 0..1) that joints listen to. */
export const CH = Object.freeze({ GEAR: 0, FLAP: 1, BRAKE: 2, CANOPY: 3, HOOK: 4, PROP: 5, AUX: 6, NONE: 7 });
export const MAX_JOINTS = 24;

const DEG = Math.PI / 180;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const lerp = (a, b, t) => a + (b - a) * t;
const sgnpow = (v, e) => (v < 0 ? -Math.pow(-v, e) : Math.pow(v, e));

/** Transform helper: T * Ry * Rx * Rz * S  (degrees). */
export function xf({ t = [0, 0, 0], rx = 0, ry = 0, rz = 0, s = 1 } = {}) {
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx * DEG, ry * DEG, rz * DEG, 'YXZ'));
  const sv = Array.isArray(s) ? new THREE.Vector3(s[0], s[1], s[2]) : new THREE.Vector3(s, s, s);
  return m.compose(new THREE.Vector3(t[0], t[1], t[2]), q, sv);
}

// ---------------------------------------------------------------------------------------------------------------
// Normals with crease splitting.  Vertices are welded by position for the purpose of smoothing, so separately
// generated pieces that share a boundary shade as one surface; faces meeting at more than `creaseDeg` get split normals.
// ---------------------------------------------------------------------------------------------------------------
function creaseNormals(P, T, creaseDeg, triParts) {
  const nV = P.length / 3, nT = T.length / 3;
  const cosC = Math.cos(creaseDeg * DEG);
  const canon = new Int32Array(nV);
  const map = new Map();
  let nC = 0;
  for (let i = 0; i < nV; i++) {
    const key = Math.round(P[3 * i] * 4000) + '_' + Math.round(P[3 * i + 1] * 4000) + '_' + Math.round(P[3 * i + 2] * 4000);
    let c = map.get(key);
    if (c === undefined) { c = nC++; map.set(key, c); }
    canon[i] = c;
  }
  const FN = new Float64Array(nT * 3), FA = new Float64Array(nT), ok = new Uint8Array(nT);
  const cnt = new Int32Array(nC + 1);
  for (let f = 0; f < nT; f++) {
    const a = T[3 * f] * 3, b = T[3 * f + 1] * 3, c = T[3 * f + 2] * 3;
    const ux = P[b] - P[a], uy = P[b + 1] - P[a + 1], uz = P[b + 2] - P[a + 2];
    const vx = P[c] - P[a], vy = P[c + 1] - P[a + 1], vz = P[c + 2] - P[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.hypot(nx, ny, nz);
    if (len < 1e-10) continue;
    ok[f] = 1; FA[f] = len; FN[3 * f] = nx / len; FN[3 * f + 1] = ny / len; FN[3 * f + 2] = nz / len;
    cnt[canon[T[3 * f]] + 1]++; cnt[canon[T[3 * f + 1]] + 1]++; cnt[canon[T[3 * f + 2]] + 1]++;
  }
  for (let i = 0; i < nC; i++) cnt[i + 1] += cnt[i];
  const adj = new Int32Array(cnt[nC]), fill = cnt.slice(0, nC);
  for (let f = 0; f < nT; f++) if (ok[f]) for (let c = 0; c < 3; c++) adj[fill[canon[T[3 * f + c]]]++] = f;

  const src = [], nrm = [], part = [], tris = [];
  const perV = new Array(nV);
  for (let f = 0; f < nT; f++) {
    if (!ok[f]) continue;
    const fx = FN[3 * f], fy = FN[3 * f + 1], fz = FN[3 * f + 2];
    const fp = triParts ? triParts[f] : -1;
    for (let c = 0; c < 3; c++) {
      const v = T[3 * f + c], cv = canon[v];
      let sx = 0, sy = 0, sz = 0;
      for (let q = cnt[cv]; q < cnt[cv + 1]; q++) {
        const g = adj[q];
        const d = fx * FN[3 * g] + fy * FN[3 * g + 1] + fz * FN[3 * g + 2];
        if (d >= cosC) { const w = FA[g]; sx += FN[3 * g] * w; sy += FN[3 * g + 1] * w; sz += FN[3 * g + 2] * w; }
      }
      let l = Math.hypot(sx, sy, sz);
      if (l < 1e-12) { sx = fx; sy = fy; sz = fz; l = 1; }
      sx /= l; sy /= l; sz /= l;
      let list = perV[v], found = -1;
      if (!list) list = perV[v] = [];
      for (let q = 0; q < list.length; q += 5) {
        if (list[q + 3] === fp && list[q] * sx + list[q + 1] * sy + list[q + 2] * sz > 0.9995) { found = list[q + 4]; break; }
      }
      if (found < 0) {
        found = src.length;
        src.push(v); nrm.push(sx, sy, sz); part.push(fp);
        list.push(sx, sy, sz, fp, found);
      }
      tris.push(found);
    }
  }
  return { src, nrm, part, tris };
}

// ---------------------------------------------------------------------------------------------------------------
// Station profiles (fuselage-like bodies)
// ---------------------------------------------------------------------------------------------------------------
/**
 * Build an interpolated profile from stations  [z, y, w, ht, hb?, opts?]:
 *   z station, y centre height, w half-width, ht height above centre, hb depth below centre (default ht)
 *   opts: { nt, nb: superellipse exponents of the top / bottom halves (2 = ellipse, larger = boxier),
 *           e: 1 = elliptical end cap between this (zero-size) end station and its neighbour,
 *           s: 1 = sharp (slope discontinuity),  ch: chine height fraction (hull mode), cw: chine width fraction }
 * Parameters are interpolated with monotone cubics (no overshoot).  Two stations at the same z make a step.
 */
export function makeProfile(stIn) {
  const K = stIn.map((s) => {
    const o = (typeof s[4] === 'object' ? s[4] : s[5]) || {};
    const hb = typeof s[4] === 'number' ? s[4] : s[3];
    return { z: s[0], y: s[1], w: s[2], ht: s[3], hb, nt: o.nt ?? 2, nb: o.nb ?? o.nt ?? 2, ch: o.ch ?? 0.4, cw: o.cw ?? 1, e: !!o.e, s: !!o.s };
  });
  const n = K.length;
  const capA = K[0].e, capB = K[n - 1].e;
  const a = capA ? 1 : 0, b = capB ? n - 2 : n - 1;
  const names = ['y', 'w', 'ht', 'hb', 'nt', 'nb', 'ch', 'cw'];
  // tangents (left / right) per key per parameter
  const mL = {}, mR = {};
  for (const p of names) {
    const L = (mL[p] = new Float64Array(n)), R = (mR[p] = new Float64Array(n));
    const d = new Float64Array(n);
    for (let i = a; i < b; i++) { const h = K[i + 1].z - K[i].z; d[i] = h > 1e-7 ? (K[i + 1][p] - K[i][p]) / h : 0; }
    for (let i = a; i <= b; i++) {
      const hasL = i > a && K[i].z - K[i - 1].z > 1e-7, hasR = i < b && K[i + 1].z - K[i].z > 1e-7;
      const dl = hasL ? d[i - 1] : (hasR ? d[i] : 0), dr = hasR ? d[i] : dl;
      if (K[i].s || !hasL || !hasR) { L[i] = dl; R[i] = dr; }
      else { const m = dl * dr <= 0 ? 0 : (2 * dl * dr) / (dl + dr); L[i] = R[i] = m; }
    }
  }
  const out = {};
  function core(z, side) {
    // locate interval in [a, b]
    if (z <= K[a].z) { for (const p of names) out[p] = K[a][p]; return out; }
    if (z >= K[b].z) { for (const p of names) out[p] = K[b][p]; return out; }
    let i = a;
    while (i < b - 1 && (K[i + 1].z < z || (K[i + 1].z === z && side > 0))) i++;
    const k0 = K[i], k1 = K[i + 1], h = k1.z - k0.z;
    if (h < 1e-7) { const k = side > 0 ? k1 : k0; for (const p of names) out[p] = k[p]; return out; }
    const u = (z - k0.z) / h, u2 = u * u, u3 = u2 * u;
    const h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    for (const p of names) out[p] = h00 * k0[p] + h10 * h * mR[p][i] + h01 * k1[p] + h11 * h * mL[p][i + 1];
    return out;
  }
  function cap(z, tipKey, baseIdx, slopeSign) {
    const base = K[baseIdx], L = Math.abs(base.z - tipKey.z);
    const t = clamp(Math.abs(z - tipKey.z) / L, 0, 1);
    const ell = Math.sqrt(Math.max(0, t * (2 - t)));
    for (const p of names) out[p] = base[p];
    for (const p of ['w', 'ht', 'hb']) {
      const m = (slopeSign > 0 ? mR[p][baseIdx] : -mL[p][baseIdx]);     // growth away from the tip
      const c = base[p] > 1e-6 ? clamp((m * L) / base[p], 0, 0.85) : 0;
      out[p] = base[p] * ((1 - c) * ell + c * t);
    }
    out.y = lerp(tipKey.y, base.y, t);
    return out;
  }
  const prof = {
    keys: K, z0: K[0].z, z1: K[n - 1].z,
    /** section parameters at z (side -1 / +1 picks a side of a step). */
    at(z, side = 0) {
      if (capA && z < K[1].z) return cap(z, K[0], 1, +1);
      if (capB && z > K[n - 2].z) return cap(z, K[n - 1], n - 2, -1);
      return core(z, side);
    },
    top(z) { const s = prof.at(z); return s.y + s.ht; },
    bot(z) { const s = prof.at(z); return s.y - s.hb; },
    /** half-width of the section at height y. */
    xAt(z, y) {
      const s = prof.at(z);
      const up = y >= s.y, h = up ? s.ht : s.hb, nn = up ? s.nt : s.nb;
      if (h < 1e-6) return s.w;
      const r = clamp(Math.abs(y - s.y) / h, 0, 1);
      return s.w * Math.pow(Math.max(0, 1 - Math.pow(r, nn)), 1 / nn);
    },
  };
  return prof;
}

/** Choose loft stations: all forced z, plus the samples needed to stay within `tol` metres (Douglas-Peucker), capped at maxN. */
function sampleStations(prof, tol, maxN, forced = []) {
  const K = prof.keys;
  const cand = [];
  const add = (z, side, must) => cand.push({ z, side, must });
  for (let i = 0; i < K.length; i++) {
    const dupPrev = i > 0 && Math.abs(K[i].z - K[i - 1].z) < 1e-7, dupNext = i < K.length - 1 && Math.abs(K[i + 1].z - K[i].z) < 1e-7;
    add(K[i].z, dupPrev ? 1 : dupNext ? -1 : 0, K[i].s || dupPrev || dupNext || i === 0 || i === K.length - 1);
  }
  for (const z of forced) if (z > prof.z0 + 1e-4 && z < prof.z1 - 1e-4) add(z, 0, true);
  const NS = 160;
  for (let i = 1; i < NS; i++) add(prof.z0 + ((prof.z1 - prof.z0) * i) / NS, 0, false);
  // extra samples near elliptical caps where curvature is high
  for (const [tip, base] of [[K[0], K[1]], [K[K.length - 1], K[K.length - 2]]]) {
    if (!tip.e) continue;
    for (const f of [0.004, 0.015, 0.04, 0.08, 0.14, 0.22, 0.33, 0.47, 0.64, 0.82]) add(lerp(tip.z, base.z, f), 0, false);
  }
  cand.sort((p, q) => p.z - q.z || p.side - q.side);
  // unique
  const C = [];
  for (const c of cand) {
    const last = C[C.length - 1];
    if (last && Math.abs(last.z - c.z) < 2e-4 && (last.side === c.side || last.side === 0 || c.side === 0)) { last.must = last.must || c.must; if (c.side) last.side = c.side; continue; }
    C.push(c);
  }
  const n = C.length;
  const F = C.map((c) => { const s = prof.at(c.z, c.side); return [s.y + s.ht, s.y - s.hb, s.w]; });
  const err = new Float64Array(n);
  const stack = [];
  // split at must-keep points first
  let prev = 0;
  err[0] = Infinity; err[n - 1] = Infinity;
  for (let i = 1; i < n; i++) if (C[i].must || i === n - 1) { err[i] = Infinity; stack.push([prev, i, Infinity]); prev = i; }
  while (stack.length) {
    const [i, j, parent] = stack.pop();
    if (j - i < 2) continue;
    let best = -1, bestE = -1;
    const zi = C[i].z, zj = C[j].z, dz = zj - zi;
    for (let k = i + 1; k < j; k++) {
      const u = dz > 1e-9 ? (C[k].z - zi) / dz : 0;
      let e = 0;
      for (let c = 0; c < 3; c++) e = Math.max(e, Math.abs(F[k][c] - lerp(F[i][c], F[j][c], u)));
      if (e > bestE) { bestE = e; best = k; }
    }
    const e = Math.min(bestE, parent);
    err[best] = e;
    stack.push([i, best, e], [best, j, e]);
  }
  const order = [];
  for (let i = 0; i < n; i++) if (err[i] !== Infinity && err[i] > tol) order.push(i);
  order.sort((p, q) => err[q] - err[p]);
  const keep = new Uint8Array(n);
  let count = 0;
  for (let i = 0; i < n; i++) if (err[i] === Infinity) { keep[i] = 1; count++; }
  for (const i of order) { if (count >= maxN) break; keep[i] = 1; count++; }
  return C.filter((_, i) => keep[i]);
}

// NACA-style thickness distribution (closed trailing edge), x in 0..1, returns half-thickness / chord for t = 1
const foilT = (x) => 5 * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x * x * x - 0.1036 * x * x * x * x);

// ---------------------------------------------------------------------------------------------------------------
// The kit
// ---------------------------------------------------------------------------------------------------------------
export class Kit {
  /** @param {number} detail 0 far, 1 mid, 2 hero */
  constructor(detail = 2) {
    this.detail = detail;
    this.hero = detail === 2; this.mid = detail === 1; this.far = detail === 0;
    this.splitGlass = this.hero;          // hero glazing goes to its own (transparent) index list
    this.P = []; this.N = []; this.A = []; this.B = [];
    this.I = []; this.IG = [];
    this.nv = 0;
    this.joints = [];
    this.props = [];
    this.contacts = []; this.beachContacts = [];
    this.anchors = { engines: [], cockpit: [0, 0, 0], wingTanks: [], guns: [], exhausts: [], loadStations: {} };
    this.s = { part: PART.FUSE, vis: 0, joint: 0, shade: 1, flag: 0, mirror: false, glass: false, crease: 42 };
    this.M = new THREE.Matrix4();
  }
  /** value by level of detail */
  pick(far, mid, hero) { return this.detail === 0 ? far : this.detail === 1 ? mid : hero; }
  /** run fn with temporary state (part, vis, joint, shade, mirror, crease, glass) */
  with(o, fn) { const prev = this.s; this.s = { ...prev, ...o }; try { return fn(); } finally { this.s = prev; } }
  /** run fn inside a local transform */
  at(m, fn) { const prev = this.M; this.M = prev.clone().multiply(m instanceof THREE.Matrix4 ? m : xf(m)); try { return fn(); } finally { this.M = prev; } }
  /** transform a local point by the current matrix */
  pt(p) { const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(this.M); return [v.x, v.y, v.z]; }

  // ---- joints ---------------------------------------------------------------------------------------------
  /**
   * Register an animated rigid joint.  Geometry emitted `with({ joint })` rotates about `axis` through `pivot`
   * (or slides along `axis` when type is 'slide') by lerp(a0, a1, remap(channel, c0, c1)); a0/a1 in degrees (metres for slides).
   * With mirror: true a twin joint for the left side is created and used automatically by mirrored geometry.
   */
  joint({ pivot = [0, 0, 0], axis = [1, 0, 0], a0 = 0, a1 = 0, ch = CH.GEAR, c0 = 0, c1 = 1, parent = 0, type = 'rot', mirror = false }) {
    const mk = (pv, ax, par) => {
      const l = Math.hypot(ax[0], ax[1], ax[2]) || 1;
      this.joints.push({ pivot: pv, axis: [ax[0] / l, ax[1] / l, ax[2] / l], a0: type === 'rot' ? a0 * DEG : a0, a1: type === 'rot' ? a1 * DEG : a1, ch, c0, c1, parent: par, type: type === 'rot' ? 0 : 1, twin: 0 });
      return this.joints.length;       // ids are 1-based; 0 = no joint
    };
    const P = this.pt(pivot);
    const Ad = new THREE.Vector3(axis[0], axis[1], axis[2]).transformDirection(this.M);
    const id = mk(P, [Ad.x, Ad.y, Ad.z], parent);
    if (mirror) {
      const parTwin = parent ? (this.joints[parent - 1].twin || parent) : 0;
      // mirror in the YZ plane: rotation axes are pseudo-vectors (x kept, y/z negated); slide directions are true vectors
      const ax = type === 'rot' ? [Ad.x, -Ad.y, -Ad.z] : [-Ad.x, Ad.y, Ad.z];
      const tw = mk([-P[0], P[1], P[2]], ax, parTwin);
      this.joints[id - 1].twin = tw; this.joints[tw - 1].twin = id;
    }
    if (this.joints.length > MAX_JOINTS) throw new Error('planekit: too many joints');
    return id;
  }

  // ---- low level emission ---------------------------------------------------------------------------------
  /**
   * verts: [[x, y, z, up, lx, ly, shade?], ...]   tris: flat index list   o: state overrides + { triParts }
   */
  emit(verts, tris, o) {
    const st = o ? { ...this.s, ...o } : this.s;
    const n = verts.length;
    if (!n || !tris.length) return;
    const P = new Float64Array(n * 3), e = this.M.elements;
    for (let i = 0; i < n; i++) {
      const v = verts[i], x = v[0], y = v[1], z = v[2];
      P[3 * i] = e[0] * x + e[4] * y + e[8] * z + e[12];
      P[3 * i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13];
      P[3 * i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const r = creaseNormals(P, tris, st.crease, o && o.triParts);
    const toGlass = st.glass && this.splitGlass;
    const part = st.glass ? PART.GLASS : st.part;
    for (let pass = 0; pass < (st.mirror ? 2 : 1); pass++) {
      const sx = pass ? -1 : 1, base = this.nv;
      const joint = pass && st.joint ? (this.joints[st.joint - 1].twin || st.joint) : st.joint;
      for (let i = 0; i < r.src.length; i++) {
        const v = verts[r.src[i]], s3 = r.src[i] * 3;
        this.P.push(sx * P[s3], P[s3 + 1], P[s3 + 2]);
        this.N.push(sx * r.nrm[3 * i], r.nrm[3 * i + 1], r.nrm[3 * i + 2]);
        this.A.push(r.part[i] >= 0 ? r.part[i] : part, v[3] ?? 1, v[4] ?? 1.5, v[5] ?? 1.5);
        this.B.push((v[6] ?? 1) * st.shade, joint, st.vis, st.flag);
      }
      this.nv += r.src.length;
      const I = toGlass ? this.IG : this.I;
      for (let t = 0; t < r.tris.length; t += 3) {
        if (pass) I.push(base + r.tris[t], base + r.tris[t + 2], base + r.tris[t + 1]);
        else I.push(base + r.tris[t], base + r.tris[t + 1], base + r.tris[t + 2]);
      }
    }
  }

  /** Loft a list of rings (arrays of vertices, equal length).  closed: rings wrap around; capA / capB: close the ends with a fan. */
  rings(R, { closed = true, capA = false, capB = false, o = null, partOf = null } = {}) {
    const m = R[0].length, verts = [], tris = [];
    const hasA = capA !== false && capA != null, hasB = capB !== false && capB != null;
    const triParts = partOf || typeof capA === 'number' || typeof capB === 'number' ? [] : null;
    for (const ring of R) for (const v of ring) verts.push(v);
    const mm = closed ? m : m - 1;
    for (let i = 0; i < R.length - 1; i++) {
      for (let j = 0; j < mm; j++) {
        const a = i * m + j, b = i * m + ((j + 1) % m), c = (i + 1) * m + ((j + 1) % m), d = (i + 1) * m + j;
        tris.push(a, c, b, a, d, c);
        if (triParts) { const p = partOf ? partOf(i, j) : -1; triParts.push(p, p); }
      }
    }
    const fan = (ri, flip, capOpt) => {
      const ring = R[ri];
      let cx = 0, cy = 0, cz = 0;
      for (const v of ring) { cx += v[0]; cy += v[1]; cz += v[2]; }
      const c0 = verts.length;
      verts.push([cx / m, cy / m, cz / m, ring[0][3], 1.5, 1.5, ring[0][6]]);
      for (let j = 0; j < mm; j++) {
        const a = ri * m + j, b = ri * m + ((j + 1) % m);
        if (flip) tris.push(c0, b, a); else tris.push(c0, a, b);
        if (triParts) triParts.push(typeof capOpt === 'number' ? capOpt : (partOf ? partOf(Math.min(ri, R.length - 2), j) : -1));
      }
    };
    if (hasA) fan(0, false, capA);
    if (hasB) fan(R.length - 1, true, capB);
    this.emit(verts, tris, { ...(o || {}), triParts });
  }

  // ---- bodies ---------------------------------------------------------------------------------------------
  /**
   * Fuselage-like body lofted along Z.
   * o.st stations (see makeProfile) or o.prof;  o.seg [far, mid, hero] ring segments;  o.tol / o.max station budget;
   * o.dem demarcation (fraction of the section: -1 keel .. 0 centre .. 1 top; or function (z, sec) -> y);  o.up constant upper/lower value;
   * o.lines [z] strong ring lines (weak frame lines are procedural, see meta.panel);  o.deck { z0, z1, y } cockpit cut (top flattened to the sill, interior colour);
   * o.zPart (zMid) -> PART id per loft segment (e.g. a black cowling that is part of the far-LOD fuselage);
   * o.partFn (zMid, a) -> PART id | null per quad, a = 0 at the crown .. 0.5 at the keel (anti-glare panels, noses);
   * o.hull true = chined planing-bottom sections;  o.capA / o.capB true | PART id = flat end caps;  o.shade (z) -> multiplier.
   * Returns the profile (prof.at, prof.xAt, prof.top, prof.bot).
   */
  body(o) {
    const prof = o.prof || makeProfile(o.st);
    const seg = this.pick(...(o.seg || [6, 10, 20]));
    const tol = this.pick(...(o.tol || [0.12, 0.035, 0.006]));
    const maxN = this.pick(...(o.max || [6, 13, 44]));
    const forced = [], strong = new Set();
    const zk = (z) => Math.round(z * 2000);
    if (o.lines && !this.far) for (const z of o.lines) { forced.push(z); strong.add(zk(z)); }
    const decks = o.deck && !this.far ? (Array.isArray(o.deck) ? o.deck : [o.deck]) : [];
    for (const d of decks) forced.push(d.z0 - 0.012, d.z0, d.z1, d.z1 + 0.012);
    const sts = sampleStations(prof, tol, maxN + forced.length, forced);
    const deckAt = (z) => { for (const d of decks) if (z >= d.z0 - 1e-4 && z <= d.z1 + 1e-4) return typeof d.y === 'function' ? d.y(z) : d.y; return null; };
    const dem = o.dem ?? -0.5;
    const R = [], clampFlag = [];
    const q = Math.max(1, Math.round(seg / 4));
    for (const stn of sts) {
      const s = { ...prof.at(stn.z, stn.side) };
      const ring = [], cf = [];
      const ly = strong.has(zk(stn.z)) ? 1 : 1.5;
      const yd = typeof dem === 'function' ? dem(stn.z, s) : s.y + (dem >= 0 ? dem * s.ht : dem * s.hb);
      const H = Math.max(s.ht + s.hb, 0.05);
      const sh = o.shade ? o.shade(stn.z) : 1;
      const push = (x, y) => {
        const up = o.up != null ? o.up : clamp(0.5 + (y - yd) / (2 * H), 0, 1);
        ring.push([x, y, stn.z, up, 1.5, ly, sh]); cf.push(0);
      };
      if (o.hull) {
        const yc = s.y - s.hb * s.ch, xc = s.w * s.cw;
        const half = [];
        for (let j = 0; j <= q; j++) { const th = (Math.PI / 2) * (j / q); half.push([s.w * sgnpow(Math.sin(th), 2 / s.nt), s.y + s.ht * sgnpow(Math.cos(th), 2 / s.nt)]); }
        half.push([xc, yc]);
        if (this.hero) half.push([xc * 0.5, lerp(yc, s.y - s.hb, 0.5) - 0.03 * s.hb]);    // slight concave flare
        push(half[0][0], half[0][1]);
        for (let j = 1; j < half.length; j++) push(half[j][0], half[j][1]);
        push(0, s.y - s.hb);
        for (let j = half.length - 1; j >= 1; j--) push(-half[j][0], half[j][1]);
      } else {
        // width compensation for coarse rings that have no vertex at 90 degrees
        let ms = 0;
        for (let j = 0; j < seg; j++) ms = Math.max(ms, Math.abs(Math.sin((2 * Math.PI * j) / seg)));
        for (let j = 0; j < seg; j++) {
          const th = (2 * Math.PI * j) / seg, c = Math.cos(th), sn = Math.sin(th);
          const top = c >= 0, nn = top ? s.nt : s.nb, h = top ? s.ht : s.hb;
          push((s.w * sgnpow(sn, 2 / nn)) / Math.pow(ms, 2 / nn), s.y + h * sgnpow(c, 2 / nn));
        }
      }
      const dy = deckAt(stn.z);
      if (dy != null) {
        const xs = prof.xAt(stn.z, dy), m = ring.length;
        for (let j = 0; j < m; j++) if (ring[j][1] > dy + 1e-5) { ring[j][1] = dy; cf[j] = 1; ring[j][6] = 0.45; }
        for (let j = 0; j < m; j++) {
          if (!cf[j]) continue;
          const nb1 = cf[(j + 1) % m], nb0 = cf[(j + m - 1) % m];
          if (!nb1 || !nb0) ring[j][0] = Math.sign(ring[j][0] || 1) * xs;      // sill corner
        }
      }
      R.push(ring); clampFlag.push(cf);
    }
    const m = R[0].length;
    const basePart = this.s.part;
    const pf = o.partFn || (o.zPart ? (z) => o.zPart(z) : null);
    const partOf = decks.length || pf ? (i, j) => {
      const j1 = (j + 1) % m;
      const ci = clampFlag[i][j] + clampFlag[i][j1], cn = clampFlag[i + 1][j] + clampFlag[i + 1][j1];
      if (ci === 2 || cn === 2) return PART.INTERIOR;
      if (pf) { const a = (j + 0.5) / m; const p = pf((sts[i].z + sts[i + 1].z) / 2, a > 0.5 ? 1 - a : a); if (p != null) return p; }
      return basePart;
    } : null;
    this.rings(R, { closed: true, capA: o.capA, capB: o.capB, partOf, o: o.crease ? { crease: o.crease } : (o.hull ? { crease: 30 } : null) });
    return prof;
  }

  /**
   * Body of revolution about the local Z axis.  profile: [[z, r, flags?], ...]  flags: 'l' strong ring line, 'g' gill separation zone.
   * o.seg [far, mid, hero];  o.gills n: every seg/n-th meridian is a strong line where the profile is flagged 'g';
   * o.up constant, or o.dem (fraction of radius) for a camouflage demarcation;  o.capA / o.capB close the ends.
   */
  lathe(profile, o = {}) {
    const seg = this.pick(...(o.seg || [5, 8, 16]));
    const R = [];
    const gillStep = o.gills ? Math.max(1, Math.round(seg / o.gills)) : 0;
    for (const p of profile) {
      const ring = [], fl = p[2] || '';
      for (let j = 0; j < seg; j++) {
        const th = (2 * Math.PI * j) / seg, x = p[1] * Math.sin(th), y = p[1] * Math.cos(th);
        const up = o.up != null ? o.up : (o.dem != null ? clamp(0.5 + (y - o.dem * p[1]) / (4 * Math.max(p[1], 0.02)), 0, 1) : 1);
        ring.push([x, y, p[0], up, gillStep && fl.includes('g') && j % gillStep === 0 ? 1 : 1.5, fl.includes('l') ? 1 : fl.includes('w') ? 2 : 1.5, p[3] ?? 1]);
      }
      R.push(ring);
    }
    this.rings(R, { closed: true, capA: o.capA ?? false, capB: o.capB ?? false, o: o.crease ? { crease: o.crease } : null });
  }

  /** Tapered tube between two points (struts, legs, barrels, masts, wires). */
  tube(p0, p1, r0, r1 = r0, o = {}) {
    const seg = o.seg ?? this.pick(3, 4, 6);
    const d = new THREE.Vector3(p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]);
    const len = d.length();
    if (len < 1e-6) return;
    d.multiplyScalar(1 / len);
    const u = new THREE.Vector3(0, 1, 0);
    if (Math.abs(d.y) > 0.9) u.set(0, 0, 1);
    u.addScaledVector(d, -u.dot(d)).normalize();
    const v = new THREE.Vector3().crossVectors(u, d);
    const R = [];
    const squash = o.squash ?? 1;      // < 1: streamlined strut section (thin along v)
    for (const [p, r] of [[p0, r0], [p1, r1]]) {
      const ring = [];
      for (let j = 0; j < seg; j++) {
        const th = (2 * Math.PI * j) / seg, c = Math.cos(th) * r, s = Math.sin(th) * r * squash;
        ring.push([p[0] + u.x * c + v.x * s, p[1] + u.y * c + v.y * s, p[2] + u.z * c + v.z * s, o.up ?? 1, 1.5, 1.5, 1]);
      }
      R.push(ring);
    }
    this.rings(R, { closed: true, capA: o.cap !== false && r0 > 0.02, capB: o.cap !== false && r1 > 0.02, o: { crease: seg <= 4 ? 80 : 50 } });
  }

  /** Ellipsoid centred at c with radii r (optionally only the part with local z in [z0, z1] of -1..1). */
  ellipsoid(c, r, o = {}) {
    const su = o.su ?? this.pick(5, 6, 10), sv = o.sv ?? this.pick(3, 4, 7);
    const z0 = o.z0 ?? -1, z1 = o.z1 ?? 1;
    const R = [];
    for (let i = 0; i <= sv; i++) {
      const zz = lerp(z0, z1, i / sv);
      const ph = Math.acos(clamp(-zz, -1, 1)), sp = Math.sin(ph);
      const ring = [];
      for (let j = 0; j < su; j++) {
        const th = (2 * Math.PI * j) / su;
        ring.push([c[0] + r[0] * sp * Math.sin(th), c[1] + r[1] * sp * Math.cos(th), c[2] + r[2] * zz, o.up ?? 1, 1.5, 1.5, 1]);
      }
      R.push(ring);
    }
    this.rings(R, { closed: true, capA: z0 > -0.999, capB: z1 < 0.999, o: { crease: 60 } });
  }

  /** Axis-aligned box centred at c with full size s (use k.at() to orient). */
  box(c, s, o = {}) {
    const hx = s[0] / 2, hy = s[1] / 2, hz = s[2] / 2, up = o.up ?? 1;
    const tz = o.taperZ ?? 1, ty = o.taperY ?? 1;       // scale of the +Z end / of the top
    const v = [];
    for (const sz of [-1, 1]) for (const sy of [-1, 1]) for (const sx of [-1, 1]) {
      const kz = sz > 0 ? tz : 1, ky = sy > 0 ? ty : 1;
      v.push([c[0] + sx * hx * kz * ky, c[1] + sy * hy * kz, c[2] + sz * hz, up, 1.5, 1.5, 1]);
    }
    // vertex index = (sz>0?4:0) + (sy>0?2:0) + (sx>0?1:0)
    const quads = [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]];
    const t = [];
    for (const [a, b, c2, d] of quads) t.push(a, b, c2, a, c2, d);
    this.emit(v, t, { crease: 30 });
  }

  /** Flat (double-sided) plate through 3 or 4 points. */
  plate(pts, o = {}) {
    const v = pts.map((p) => [p[0], p[1], p[2], o.up ?? 1, o.lx ?? 1.5, o.ly ?? 1.5, 1]);
    this.emit(v, pts.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2], { crease: 30 });
  }

  // ---- lifting surfaces -----------------------------------------------------------------------------------
  /**
   * Wing / tailplane / fin in the local frame: span along +X, chord along +Z (leading edge at smaller z), thickness along Y.
   * o.st stations root -> tip: [x, zLE, chord, y, t (thickness ratio), incidenceDeg]   (linear between stations)
   * o.tip rounding length at the tip in metres (default 0.5 * tip chord);  o.tipBias 0..1 where the rounded tip ends along the chord (0 = at the LE);
   * o.camber (default 0.015);  o.hinge chord fraction of the control-surface hinge line (default 0.72);
   * o.cs [{ x0, x1 }] control surfaces (strong hinge + end lines; rib lines are procedural, see meta.panel);
   * o.up constant upper/lower value (fins: 1);  o.mirror handled through k.with({ mirror: true }).
   * Returns { at(x) -> { le, c, y, t }, pt(x, chordFrac, side) -> model-space point on the surface (side +1 upper, -1 lower, 0 chord line) }.
   */
  surf(o) {
    const K = o.st.map((s) => ({ x: s[0], le: s[1], c: s[2], y: s[3] ?? 0, t: s[4] ?? 0.12, inc: s[5] ?? 0 }));
    const xr = K[0].x, xt = K[K.length - 1].x;
    const at = (x) => {
      let i = 0;
      while (i < K.length - 2 && K[i + 1].x < x) i++;
      const a = K[i], b = K[i + 1], u = clamp((x - a.x) / Math.max(b.x - a.x, 1e-9), 0, 1);
      return { x, le: lerp(a.le, b.le, u), c: lerp(a.c, b.c, u), y: lerp(a.y, b.y, u), t: lerp(a.t, b.t, u), inc: lerp(a.inc, b.inc, u) };
    };
    const hinge = o.hinge ?? 0.72;
    const samples = this.pick([0, 0.3, 1], [0, 0.07, 0.33, hinge, 1], [0, 0.02, 0.09, 0.25, 0.47, hinge, 1]);
    const ns = samples.length;
    const tipC = K[K.length - 1].c;
    const tipR = Math.min(o.tip ?? 0.5 * tipC, (xt - xr) * 0.5);
    const tipBias = o.tipBias ?? 0.5;
    const camber = o.camber ?? 0.015;
    const cs = o.cs || [];
    // --- span stations
    const X = new Map();   // x -> flags
    const add = (x, f = 0) => { const k = Math.round(x * 5000); X.set(k, { x, f: (X.get(k)?.f || 0) | f }); };
    const RIB = 1, CSEND = 2;
    if (this.far) { add(xr); for (const k of K) if (k !== K[0] && k !== K[K.length - 1] && o.st[K.indexOf(k)][6]) add(k.x); add(xt); }
    else {
      for (const k of K) add(k.x, RIB);
      if (this.hero) for (const c of cs) { add(c.x0, CSEND); add(c.x1, CSEND); }
      if (tipR > 0.02) for (const u of this.pick([], [0, 0.62], [0, 0.42, 0.72, 0.9])) add(xt - tipR * (1 - u));
    }
    const xs = [...X.values()].sort((a, b) => a.x - b.x);
    // drop stations that are too close to a neighbour (keeps control-surface ends)
    const S = [];
    for (const s of xs) { const l = S[S.length - 1]; if (l && s.x - l.x < 0.012) { l.f |= s.f; continue; } S.push(s); }
    const inCs = (x) => cs.some((c) => x >= c.x0 - 1e-4 && x <= c.x1 + 1e-4);
    const section = (x, f) => {
      const s = at(x);
      let c = s.c, le = s.le;
      if (tipR > 0.02 && x > xt - tipR) {
        const u = (x - (xt - tipR)) / tipR;
        const k = this.far ? 0.7 : Math.max(Math.sqrt(Math.max(0, 1 - u * u)), 0.14);
        le += s.c * (1 - k) * tipBias; c *= k;
      }
      const ring = [];
      const ti = Math.tan(s.inc * DEG);
      const mk = (xc, side) => {
        const yt = foilT(xc) * s.t * c, yc = 4 * camber * xc * (1 - xc) * c;
        const y = s.y + yc + side * yt - (xc - 0.25) * c * ti;
        const upv = o.up != null ? o.up : (xc === 0 ? 0.72 : side > 0 ? 1 : 0);
        let lx = 1.5, ly = 1.5;
        if (this.hero) {
          const csHere = inCs(x);
          if (xc === hinge && csHere) lx = 1;
          else if (this.hero && xc === 0.25) lx = 2;
          if ((f & CSEND) && xc >= hinge && csHere) ly = 1;
        }
        return [x, y, le + xc * c, upv, lx, ly, 1];
      };
      for (let i = ns - 1; i >= 1; i--) ring.push(mk(samples[i], +1));
      ring.push(mk(0, 0));
      for (let i = 1; i < ns; i++) ring.push(mk(samples[i], -1));
      return ring;
    };
    const R = S.map((s) => section(s.x, s.f));
    // close the tip
    const verts = [], tris = [];
    const m = R[0].length;
    for (const ring of R) for (const v of ring) verts.push(v);
    for (let i = 0; i < R.length - 1; i++) for (let j = 0; j < m - 1; j++) {
      const a = i * m + j, b = i * m + j + 1, c = (i + 1) * m + j + 1, d = (i + 1) * m + j;
      tris.push(a, c, b, a, d, c);
    }
    if (!this.far) {
      const b0 = (R.length - 1) * m;
      for (let j = 0; j < ns - 1; j++) { const a = b0 + j, b = b0 + j + 1, c = b0 + m - 2 - j, d = b0 + m - 1 - j; tris.push(a, b, c, a, c, d); }
    }
    if (o.rootCap) { for (let j = 0; j < ns - 1; j++) { const a = j, b = j + 1, c = m - 2 - j, d = m - 1 - j; tris.push(a, c, b, a, d, c); } }
    this.emit(verts, tris, { crease: o.crease ?? 50 });
    const M = this.M.clone();
    return {
      at,
      pt: (x, cf = 0.3, side = 0) => {
        const s = at(x);
        const y = s.y + 4 * camber * cf * (1 - cf) * s.c + side * foilT(cf) * s.t * s.c - (cf - 0.25) * s.c * Math.tan(s.inc * DEG);
        const v = new THREE.Vector3(x, y, s.le + cf * s.c).applyMatrix4(M);
        return [v.x, v.y, v.z];
      },
    };
  }

  // ---- canopy & crew --------------------------------------------------------------------------------------
  /**
   * Framed greenhouse on top of a body whose top was cut with `deck`.
   * o.z0, o.z1 extent;  o.sill y (number or fn of z);  o.top [[z, height above sill], ...] ('fus' = fuselage top line);
   * o.n arch exponent;  o.frames [z] hoop frames;  o.rails [fractions 0 (crown) .. 1 (sill)] longitudinal frames each side (0 = centre spine);
   * o.fw frame width (m);  o.slide { z0, z1, d } sliding section (moves aft by d on channel CANOPY);  o.wScale width factor at the sill.
   */
  canopy(prof, o) {
    const sill = typeof o.sill === 'function' ? o.sill : () => o.sill;
    const tk = o.top.map(([z, h]) => [z, h === 'fus' ? Math.max(prof.top(z) - sill(z), 0.01) : h]);
    const H = (z) => { let i = 0; while (i < tk.length - 2 && tk[i + 1][0] < z) i++; const a = tk[i], b = tk[i + 1]; return lerp(a[1], b[1], clamp((z - a[0]) / Math.max(b[0] - a[0], 1e-9), 0, 1)); };
    const n = o.n ?? 2.6, fw = o.fw ?? 0.045, ws = o.wScale ?? 1;
    const seg = this.pick(2, 4, 8);            // arch segments
    const arch = (z, grow = 0) => {
      const ys = sill(z), w = prof.xAt(z, ys) * ws + grow, h = H(z) + grow;
      const pts = [];
      for (let j = 0; j <= seg; j++) {
        const ph = -Math.PI / 2 + (Math.PI * j) / seg;
        pts.push([w * sgnpow(Math.sin(ph), 2 / n), ys + h * Math.pow(Math.abs(Math.cos(ph)), 2 / n), z]);
      }
      return pts;
    };
    const frames = (o.frames || []).filter((z) => z > o.z0 - 1e-4 && z < o.z1 + 1e-4);
    const slide = o.slide;
    let slideJoint = 0;
    if (slide) slideJoint = this.joint({ pivot: [0, 0, 0], axis: [0, 0.035, 1], a0: 0, a1: slide.d, ch: CH.CANOPY, type: 'slide' });
    const inSlide = (za, zb) => slide && za >= slide.z0 - 1e-4 && zb <= slide.z1 + 1e-4;
    // stations
    const zs = new Set([o.z0, o.z1]);
    if (this.far) { let best = tk[0]; for (const t of tk) if (t[1] > best[1]) best = t; zs.add(best[0]); }
    else for (const [z] of tk) if (z > o.z0 && z < o.z1) zs.add(z);
    if (!this.far) for (const z of frames) zs.add(z);
    if (slide && !this.far) { zs.add(slide.z0); zs.add(slide.z1); }
    const Z = [...zs].sort((a, b) => a - b);
    const frameSet = new Set(frames.map((z) => Math.round(z * 2000)));
    // glass (one strip per station interval so that sliding sections can carry their joint)
    for (let i = 0; i < Z.length - 1; i++) {
      const za = Z[i], zb = Z[i + 1];
      // line field along the canopy: 1 at a frame that starts the panel, 2 at a frame that ends it, 1.5 elsewhere, so
      // that the field always ramps across a panel (a panel between two frames used to be 1 throughout and was
      // painted as one solid frame)
      const isFr = (z) => frameSet.has(Math.round(z * 2000)) || z === o.z0 || z === o.z1;
      const mkRing = (z, end) => arch(z).map((p, j) => [p[0], p[1], p[2], 1, (j === 0 || j === seg) ? 1 : 1.5, isFr(z) ? (end ? 2 : 1) : 1.5, 1]);
      this.with({ glass: true, joint: inSlide(za, zb) ? slideJoint : this.s.joint, crease: 60 }, () => this.rings([mkRing(za, false), mkRing(zb, true)], { closed: false }));
    }
    if (!this.hero) return;
    // frames as raised strips (double-sided material shows them from inside too)
    const strip = (pa, pb, joint) => {       // pa, pb: polylines of equal length -> quad strip
      const v = [], t = [];
      for (let j = 0; j < pa.length; j++) { v.push([...pa[j], 1, 1.5, 1.5, 1], [...pb[j], 1, 1.5, 1.5, 1]); }
      for (let j = 0; j < pa.length - 1; j++) { const a = 2 * j; t.push(a, a + 2, a + 1, a + 1, a + 2, a + 3); }
      this.with({ part: PART.FRAME, joint, crease: 70 }, () => this.emit(v, t));
    };
    const g = 0.007;
    const allHoops = [...new Set([o.z0, ...frames, o.z1])].sort((a, b) => a - b);
    for (const z of allHoops) {
      if (H(z) < 0.03) continue;
      const za = Math.max(o.z0, z - fw / 2), zb = Math.min(o.z1, z + fw / 2);
      const j = slide && z >= slide.z0 - 1e-4 && z <= slide.z1 + 1e-4 ? slideJoint : this.s.joint;
      strip(arch(za, g), arch(zb, g), j);
    }
    const rails = o.rails ?? [1];
    for (let i = 0; i < Z.length - 1; i++) {
      const za = Z[i], zb = Z[i + 1];
      const j = inSlide(za, zb) ? slideJoint : this.s.joint;
      for (const r of rails) {
        for (const side of r === 0 ? [1] : [-1, 1]) {
          const line = (z, off) => {
            const ys = sill(z), w = prof.xAt(z, ys) * ws + g, h = H(z) + g;
            const ph = side * (Math.PI / 2) * clamp(r + off / Math.max(h + w, 0.2), -1, 1);
            return [w * sgnpow(Math.sin(ph), 2 / n), ys + h * Math.pow(Math.abs(Math.cos(ph)), 2 / n), z];
          };
          const o0 = r === 1 ? -fw * 1.2 : -fw / 2, o1 = r === 1 ? 0 : fw / 2;
          strip([line(za, o0), line(zb, o0)], [line(za, o1), line(zb, o1)], j);
        }
      }
    }
  }

  /** Seated crew figure: (x, y, z) = shoulder line height (cockpit sill).  o.face +1 looks aft.  Seat / headrest always shown. */
  crew(x, y, z, o = {}) {
    const s = o.s ?? 1, f = o.face ?? -1;
    if (this.far) return;
    this.with({ part: PART.INTERIOR }, () => { if (this.hero) this.box([x, y - 0.12 * s, z + 0.2 * s * (f < 0 ? 1 : -1)], [0.4 * s, 0.5 * s, 0.05], {}); });
    this.with({ vis: VIS.CREW }, () => {
      if (this.hero) {
        this.with({ part: PART.SUIT }, () => {
          this.ellipsoid([x, y - 0.1 * s, z], [0.21 * s, 0.24 * s, 0.14 * s], { su: 8, sv: 4, up: 1 });
          this.ellipsoid([x, y + 0.0 * s, z + 0.05 * f * s], [0.17 * s, 0.11 * s, 0.12 * s], { su: 8, sv: 3, up: 0 });   // life jacket / harness
        });
        this.with({ part: PART.HEAD }, () => this.ellipsoid([x, y + 0.27 * s, z], [0.105 * s, 0.12 * s, 0.115 * s], { su: 8, sv: 5 }));
        this.with({ part: PART.SKIN }, () => this.ellipsoid([x, y + 0.245 * s, z + 0.055 * f * s], [0.075 * s, 0.08 * s, 0.07 * s], { su: 6, sv: 3 }));
      } else {
        this.with({ part: PART.HEAD }, () => this.ellipsoid([x, y + 0.2 * s, z], [0.13 * s, 0.2 * s, 0.13 * s], { su: 4, sv: 2 }));
      }
    });
  }

  // ---- engines, propellers, undercarriage --------------------------------------------------------------------
  /**
   * Propeller: hub or spinner, static blades (vis group BLADES, random rest angle from channel PROP) and a spinning disc entry.
   * o.c hub centre (front face of the blades' plane), o.dia, o.n blades, o.spinner { len, r } | o.hub r, o.chord (fraction of diameter).
   */
  prop(o) {
    const c = o.c, R = o.dia / 2, nb = o.n ?? 3;
    const cP = this.pt(c);
    this.props.push({ c: cP, r: R, n: nb });
    this.anchors.engines.push([cP[0], cP[1], cP[2] + 0.9]);
    const sp = o.spinner;
    this.at({ t: c }, () => {
      const j = this.joint({ pivot: [0, 0, 0], axis: [0, 0, 1], a0: 0, a1: 360, ch: CH.PROP });
      if (this.far) { if (sp) this.with({ part: PART.SPIN }, () => this.lathe([[-sp.len, 0.001], [-sp.len * 0.4, sp.r * 0.8], [0.05, sp.r]], { seg: [4, 4, 4] })); return; }
      this.with({ part: PART.SPIN }, () => {
        if (sp) {
          const L = sp.len, r = sp.r, pr = [];
          const nn = this.pick(3, 4, 7);
          for (let i = 0; i <= nn; i++) { const u = i / nn; pr.push([-L + L * u, r * Math.pow(Math.sin((u * Math.PI) / 2), sp.pow ?? 0.75)]); }
          pr.push([0.06, r]);
          this.lathe(pr, { seg: [5, 7, 14] });
        } else if (!this.far) {
          const r = o.hub ?? 0.12;
          this.lathe(this.mid ? [[-0.2, 0.001], [-0.1, r], [0.1, r]] : [[-0.2, 0.0], [-0.19, r * 0.55], [-0.1, r], [0.08, r], [0.1, r * 0.8]], { seg: [5, 5, 10] });
        }
      });
      const cmax = (o.chord ?? 0.075) * o.dia;
      const hubR = sp ? sp.r * 0.75 : (o.hub ?? 0.12) * 0.8;
      // radial stations: [r/R, chord factor, pitch deg, thickness factor]
      const full = [[0, 0.5, 62, 1.0], [0.3, 0.92, 44, 0.8], [0.55, 1.0, 30, 0.55], [0.78, 0.86, 21, 0.4], [0.885, 0.7, 18, 0.33], [0.9, 0.67, 18, 0.33], [1.0, 0.3, 15, 0.25]];
      const stn = this.pick([full[0], full[2], full[6]], [full[0], full[2], full[4], full[5], full[6]], full);
      const flat = !this.hero;
      this.with({ part: PART.PROP, vis: VIS.BLADES, joint: j, crease: 60 }, () => {
        for (let b = 0; b < nb; b++) {
          this.at({ rz: (360 * b) / nb }, () => {
            const Rg = stn.map(([u, cf, pitch, tf]) => {
              const rr = hubR + (R - hubR) * u, ch = cmax * cf, th = cmax * 0.16 * tf, p = pitch * DEG;
              const up = u > 0.89 ? 0 : 1;
              // blade along +Y, chord in the X/Z plane tilted by the pitch angle
              const ex = Math.cos(p) * ch * 0.5, ez = Math.sin(p) * ch * 0.5, tx = -Math.sin(p) * th, tz2 = Math.cos(p) * th;
              return flat
                ? [[-ex, rr, -ez, up, 1.5, 1.5, 1], [ex, rr, ez, up, 1.5, 1.5, 1]]
                : [[-ex, rr, -ez, up, 1.5, 1.5, 1], [tx, rr, tz2, up, 1.5, 1.5, 1], [ex, rr, ez, up, 1.5, 1.5, 1], [-tx, rr, -tz2, up, 1.5, 1.5, 1]];
            });
            this.rings(Rg, { closed: !flat });
          });
        }
      });
    });
  }

  /**
   * Radial engine cowling at the local origin (front lip at z = 0, extends aft along +Z).
   * o.r max radius, o.len, o.open radius of the front opening, o.rEnd radius at the rear edge, o.gills number of cooling gills (0 none),
   * o.gillLen, o.gillOpen flare (m), o.dem camouflage demarcation (fraction of radius) or o.up.
   */
  cowl(o) {
    const { r, len } = o, open = o.open ?? r * 0.7, rEnd = o.rEnd ?? r * 0.97, gl = o.gills ? (o.gillLen ?? len * 0.16) : 0;
    const lip = r * 0.13;
    const prof = this.far
      ? [[0.0, open], [lip * 1.6, r * 0.97], [len * 0.45, r], [len, rEnd]]
      : this.mid ? [[lip * 0.9, open - lip * 0.25], [0.0, open + lip * 0.1], [lip * 1.1, r * 0.9], [len * 0.42, r], [len, rEnd + (o.gills ? (o.gillOpen ?? 0.02) : 0)]]
      : [[lip * 0.9, open - lip * 0.25], [0.0, open + lip * 0.1], [lip * 0.25, open + lip * 0.55], [lip * 1.1, r * 0.9], [len * 0.2, r * 0.985], [len * 0.42, r], [len - gl, lerp(r, rEnd, 0.6), o.gills ? 'lg' : ''], [len, rEnd + (o.gillOpen ?? 0.02), o.gills ? 'g' : '']];
    this.lathe(prof, { seg: [6, 8, 20], gills: o.gills || 0, up: o.up, dem: o.dem });
    // engine face
    const zf = len * 0.24;
    this.with({ part: PART.DARK }, () => this.lathe([[zf, 0.001], [zf, open * 1.02]], { seg: [6, 8, 20], up: 1 }));
    if (this.hero) {
      this.with({ part: PART.ENGINE }, () => {
        this.lathe([[zf - 0.22, 0.001], [zf - 0.2, r * 0.2], [zf - 0.02, r * 0.3]], { seg: [5, 8, 12] });
        const nc = o.cyl ?? 7;
        for (let i = 0; i < nc; i++) this.at({ rz: (360 * i) / nc + 360 / nc / 2 }, () => this.box([0, r * 0.56, zf - 0.09], [r * 0.2, r * 0.46, 0.15], {}));
      });
    }
  }

  /**
   * Retractable main undercarriage leg built in the gear-DOWN pose.
   * o.pivot retraction pivot, o.axle wheel centre, o.R wheel radius, o.W wheel width, o.retract { axis, angle deg, c0, c1 },
   * o.legR, o.door 'leg' (fairing plate carried by the leg) | null, o.doorW, o.fork side offset of the leg relative to the wheel (+1 outboard).
   * Returns the joint id (use it for extra doors).  Mirrored when the kit state has mirror: true.
   */
  gearLeg(o) {
    const mirror = this.s.mirror;
    const rt = o.retract;
    const j = rt ? this.joint({ pivot: o.pivot, axis: rt.axis, a0: rt.angle, a1: 0, ch: CH.GEAR, c0: rt.c0 ?? 0.12, c1: rt.c1 ?? 1, mirror }) : 0;
    const R = o.R, W = o.W ?? R * 0.56, legR = o.legR ?? 0.045;
    const ax = o.axle, pv = o.pivot;
    const cP = this.pt([ax[0], ax[1] - R, ax[2]]);
    (o.beach ? this.beachContacts : this.contacts).push([cP[2], cP[1], Math.abs(cP[0])]);
    if (this.far && o.beach) return j;
    this.with({ vis: o.vis ?? VIS.GEAR, joint: j }, () => {
      const off = (o.fork ?? 0) * (W * 0.5 + legR * 1.2);
      const top = [pv[0], pv[1], pv[2]], bot = [ax[0] + off, ax[1] + (off ? 0 : R * 0.3), ax[2]];
      this.with({ part: PART.TRIM }, () => {
        if (this.far) this.plate([[top[0], top[1], top[2] - legR * 2], [top[0], top[1], top[2] + legR * 2], [ax[0], ax[1], ax[2] + legR * 2], [ax[0], ax[1], ax[2] - legR * 2]]);
        else {
          const midp = [lerp(top[0], bot[0], 0.55), lerp(top[1], bot[1], 0.55), lerp(top[2], bot[2], 0.55)];
          this.tube(top, midp, legR, legR, { cap: false });
          this.with({ part: PART.METAL }, () => this.tube(midp, bot, legR * 0.68, legR * 0.68, { cap: false }));
          if (off) this.tube(bot, [ax[0], ax[1], ax[2]], legR * 0.7, legR * 0.7, { cap: false });
        }
      });
      this.wheel(ax, R, W);
      if (o.door === 'leg' && !this.far) {
        const dw = o.doorW ?? R * 0.9, side = o.doorSide ?? 1;
        const dx = side * (o.doorOff ?? legR * 1.9);
        const fwd = o.doorAxis ?? [0, 0, 1];
        const a = [top[0] + dx, top[1] - 0.02, top[2]], b = [bot[0] + dx, ax[1] - R * (o.doorLow ?? 0.1), bot[2]];
        this.with({ part: o.doorPart ?? PART.WING }, () => this.plate([
          [a[0] - fwd[0] * dw * 0.5, a[1], a[2] - fwd[2] * dw * 0.5], [a[0] + fwd[0] * dw * 0.5, a[1], a[2] + fwd[2] * dw * 0.5],
          [b[0] + fwd[0] * dw * 0.5, b[1], b[2] + fwd[2] * dw * 0.5], [b[0] - fwd[0] * dw * 0.5, b[1], b[2] - fwd[2] * dw * 0.5]], { up: 0 }));
      }
    });
    return j;
  }

  /** Wheel with tyre profile, axis along local X, centred at c. */
  wheel(c, R, W) {
    this.at({ t: c, ry: 90 }, () => {
      const h = W / 2;
      if (this.far) { this.with({ part: PART.TYRE }, () => this.lathe([[-h, R * 0.92], [h, R * 0.92]], { seg: [5, 6, 12] })); return; }
      if (this.mid) { this.with({ part: PART.TYRE }, () => this.lathe([[-h, 0.001], [-h, R * 0.8], [-h * 0.5, R], [h * 0.5, R], [h, R * 0.8], [h, 0.001]], { seg: [5, 6, 12], crease: 50 })); return; }
      this.with({ part: PART.TYRE }, () => this.lathe([[-h * 0.75, R * 0.56], [-h, R * 0.78], [-h * 0.8, R * 0.95], [0, R], [h * 0.8, R * 0.95], [h, R * 0.78], [h * 0.75, R * 0.56]], { seg: [5, 8, 14], crease: 70 }));
      this.with({ part: PART.TRIM }, () => this.lathe([[-h * 0.8, 0.001], [-h * 0.78, R * 0.56], [h * 0.78, R * 0.56], [h * 0.8, 0.001]], { seg: [5, 8, 14], crease: 40 }));
    });
  }

  /** Small tail wheel (always down unless o.retract). */
  tailWheel(o) {
    const R = o.R ?? 0.1, W = o.W ?? R * 0.7;
    const j = o.retract ? this.joint({ pivot: o.pivot, axis: o.retract.axis ?? [1, 0, 0], a0: o.retract.angle, a1: 0, ch: CH.GEAR }) : 0;
    const cP = this.pt([o.axle[0], o.axle[1] - R, o.axle[2]]);
    this.contacts.push([cP[2], cP[1], 0]);
    if (this.far) return;
    this.with({ vis: VIS.GEAR, joint: j }, () => {
      this.with({ part: PART.METAL }, () => this.tube(o.pivot, o.axle, 0.028, 0.022, { cap: false }));
      this.wheel(o.axle, R, W);
    });
  }

  // ---- output ------------------------------------------------------------------------------------------------
  finish() {
    const mkGeo = (idx) => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.P), 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(this.N), 3));
      g.setAttribute('aA', new THREE.BufferAttribute(new Float32Array(this.A), 4));
      g.setAttribute('aB', new THREE.BufferAttribute(new Float32Array(this.B), 4));
      g.setIndex(this.nv > 65535 ? new THREE.BufferAttribute(new Uint32Array(idx), 1) : new THREE.BufferAttribute(new Uint16Array(idx), 1));
      return g;
    };
    // bounds
    let r2 = 0, minY = Infinity;
    const bb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (let i = 0; i < this.P.length; i += 3) {
      const x = this.P[i], y = this.P[i + 1], z = this.P[i + 2];
      r2 = Math.max(r2, x * x + y * y + z * z);
      bb.min[0] = Math.min(bb.min[0], x); bb.min[1] = Math.min(bb.min[1], y); bb.min[2] = Math.min(bb.min[2], z);
      bb.max[0] = Math.max(bb.max[0], x); bb.max[1] = Math.max(bb.max[1], y); bb.max[2] = Math.max(bb.max[2], z);
      const part = this.A[(i / 3) * 4], vis = this.B[(i / 3) * 4 + 2];
      if (vis === 0 && (part === PART.FUSE || part === PART.FLOAT || part === PART.COWL) && y < minY) minY = y;
    }
    const geometry = mkGeo(this.I);
    geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Math.sqrt(r2));
    let glass = null;
    if (this.IG.length) { glass = mkGeo(this.IG); glass.boundingSphere = geometry.boundingSphere; }
    // joints packed as 3 vec4 each
    const J = new Float32Array(MAX_JOINTS * 12);
    this.joints.forEach((j, i) => {
      J.set([j.pivot[0], j.pivot[1], j.pivot[2], j.ch + 8 * j.type, j.axis[0], j.axis[1], j.axis[2], j.parent, j.a0, j.a1, j.c0, j.c1], i * 12);
    });
    return {
      geometry, glass, joints: J, jointCount: this.joints.length, props: this.props, anchors: this.anchors,
      triangles: (this.I.length + this.IG.length) / 3, vertices: this.nv, radius: Math.sqrt(r2), bbox: bb, bellyY: minY,
      ground: groundFrom(this.contacts), beach: groundFrom(this.beachContacts),
    };
  }
}

/** Resting attitude from wheel contact points [z, y]: { y: height of the model origin above the ground, pitch: degrees nose-up }. */
function groundFrom(contacts) {
  if (contacts.length < 2) return null;
  let fwd = contacts[0], aft = contacts[0];
  for (const c of contacts) { if (c[0] < fwd[0]) fwd = c; if (c[0] > aft[0]) aft = c; }
  if (aft[0] - fwd[0] < 0.3) return { y: -fwd[1], pitch: 0 };
  const th = Math.atan2(aft[1] - fwd[1], aft[0] - fwd[0]);
  return { y: -(fwd[1] * Math.cos(th) - fwd[0] * Math.sin(th)), pitch: th / DEG };
}
