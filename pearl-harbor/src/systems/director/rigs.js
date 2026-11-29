// Camera rigs for the director.
//
// Every rig is a PURE function of (shot-local time, sim time, world state):
//
//     const rig = compileRig(spec, { dur, resolve });        // once per shot
//     rig.eval(ctx, pose)                                    // any number of times, any order
//
//     ctx  = { u, sec, dur, sim, app, simAt(u) -> sim, aspect, seed, shake, scale }
//     pose = { position: Vector3 (GLOBAL metres), quaternion, target: Vector3, fov (deg, vertical), roll (deg) }
//
// Nothing here keeps frame-to-frame state.  Rigs that need "history" (chase lag, tripod operator
// lag) rebuild it on every call by sampling the entities' PAST positions, so a seek into the
// middle of a shot gives exactly the frame that playing through would have given.
//
// The authoring format (rig types, parameters, keyframes, anchors) is documented in README.md.
import * as THREE from 'three';
import { clamp, ease as CORE_EASE, TimedPath, hashString, quatFromForward } from '../../core/math.js';
import { wobble } from '../../core/noise.js';
import { toWorld, vecToHeading, attitudeQuat, DEG } from '../../core/geo.js';
import { T } from '../../core/timeutil.js';

// ================================================================================================
// TUNABLES - everything a cinematographer may want to re-balance lives here.
// ================================================================================================
export const RIG_DEFAULTS = {
  fov: 35,                 // vertical field of view (deg) when a rig gives none (~38 mm on a 35 mm still frame)
  fovMin: 1.5, fovMax: 95,
  filmGateHeight: 24,      // mm - `lens: 50` means a 50 mm lens on a 36 x 24 mm gate
  clearance: 1.0,          // m the camera is kept above terrain / sea level
  clearanceSoft: 0.5,      // m - softness of the clearance (smooth maximum, no kink in the camera path)
  solidMargin: 1.5,        // m kept outside the subject's bounding volume
  chase: { lag: 0.6, slack: 0.35, bank: 0.25, samples: 8 },
  tripod: { lag: 0.45, maxRate: 40, window: 6, steps: 24, rate: 15, maxSteps: 480 },   // operator time constant (s), pan/tilt rate limit (deg/s); integration grid
  flyby: { lag: 0.12, maxRate: Infinity },
  handheld: {              // amplitudes at amp = 1, for the default 35 deg lens
    yaw: 0.30, pitch: 0.24, roll: 0.16,   // deg
    pos: 0.035,                            // m
    breathe: 0.012,                        // m, vertical, 0.27 Hz
    freq: 0.9,                             // Hz - base frequency of the sway
  },
  shake: {                 // explosion shake (see explosionShake)
    window: 5,             // s of impacts considered
    refDist: 220,          // m at which a size-1 (250 kg) blast gives half its close-up amplitude
    deg: 1.0,              // deg of rotation per unit amplitude
    pos: 0.06,             // m of translation per unit amplitude
    maxAmp: 2.4,           // clamp of the summed amplitude
    freq: 11,              // Hz of the rattle
    decay: 0.28,           // s (x size^0.3, + 0.12)
    // shock-front delay: for these impact kinds the shake starts when the pressure wave reaches the camera,
    // fx.MAGAZINE_TIMELINE.shockAt(r) (340 m/s; fallback r / shockSpeed) - the same instant the audio system's
    // speed-of-sound delay brings the bang.  Other kinds hit at once (as before).
    shockKinds: ['magazine_explosion'],
    shockSpeed: 340,       // m/s, fallback when the fx system is absent (node, sandboxes)
    shockMaxDelay: 12,     // s - impacts this much older than the window are still looked at (4 km)
  },
};

const UP = new THREE.Vector3(0, 1, 0);
const _vp = Array.from({ length: 512 }, () => new THREE.Vector3()); let _vi = 0;
const tv = () => _vp[(_vi = (_vi + 1) & 511)];
const _qp = Array.from({ length: 128 }, () => new THREE.Quaternion()); let _qi = 0;
const tq = () => _qp[(_qi = (_qi + 1) & 127)];
const _m4 = new THREE.Matrix4();
const _arr3 = [0, 0, 0];

// ================================================================================================
// Easing
// ================================================================================================
export const EASES = {
  ...CORE_EASE,
  in: CORE_EASE.inQuad, out: CORE_EASE.outQuad, inOut: CORE_EASE.inOutSine, smooth: CORE_EASE.inOutSine,
  inSine: (t) => 1 - Math.cos((t * Math.PI) / 2), outSine: (t) => Math.sin((t * Math.PI) / 2),
  inOutCubic: CORE_EASE.inOutCubic, hold: () => 0,
};
/** name | function -> easing function, or null when unknown. */
export function easeFn(e) {
  if (typeof e === 'function') return e;
  if (e == null) return null;
  return EASES[e] || null;
}

// ================================================================================================
// Parameters: a number, or keyframes over the shot.
// ================================================================================================
const isNum = (x) => typeof x === 'number' && Number.isFinite(x);
const isNumArr = (a) => Array.isArray(a) && a.length > 0 && a.every(isNum);

/**
 * A scalar (dim 1) or vector (dim 2/3) parameter of a rig.  Accepted specs:
 *   5                                   constant
 *   [800, 300]                          (scalars only) from -> to across the shot, linear
 *   [800, 300, 'inOutSine']             (scalars only) from -> to with easing
 *   [[0, 800], [0.6, 300], [1, 250]]    keyframes [u, value, easeIntoThisKey?]; u = 0..1 through the shot
 *   { keys: [...], unit: 's', interp: 'linear' | 'spline' | 'step' }   keys in seconds / explicit interpolation
 *   { from: 800, to: 300, ease: 'outCubic' }
 *   { start: 120, rate: 4 }             start + rate * seconds   (e.g. azimuth in deg/s)
 *   (u, sec, ctx) => value              escape hatch
 * For vectors the value is an array: [x, y, z] constant or [[u, [x, y, z]], ...].
 * Interpolation default: 2 keys -> linear; 3+ keys without explicit easings -> a smooth monotone
 * spline through the keys (no overshoot, no stop-and-go); keys with easings -> eased segments.
 * Values clamp outside the first / last key.
 */
export class Param {
  constructor(spec, dflt = 0, dur = 1, dim = 1) {
    this.dim = dim; this.kind = 'const'; this.problems = [];
    this.v = dim === 1 ? 0 : new Array(dim).fill(0);
    this._o = dim === 1 ? null : new Array(dim).fill(0);
    if (spec == null) spec = dflt;
    const setConst = (c) => {
      if (dim === 1) this.v = isNum(c) ? c : 0;
      else if (isNum(c)) this.v.fill(c);
      else for (let i = 0; i < dim; i++) this.v[i] = isNum(c[i]) ? c[i] : 0;
    };
    if (isNum(spec)) setConst(spec);
    else if (typeof spec === 'function') { this.kind = 'fn'; this.fn = spec; }
    else if (dim > 1 && isNumArr(spec)) setConst(spec);
    else if (dim === 1 && isNumArr(spec) && spec.length === 2) this._keys([[0, spec[0]], [1, spec[1]]], 'u', null, dur);
    else if (dim === 1 && Array.isArray(spec) && spec.length === 3 && isNum(spec[0]) && isNum(spec[1]) && typeof spec[2] === 'string') this._keys([[0, spec[0]], [1, spec[1], spec[2]]], 'u', null, dur);
    else if (Array.isArray(spec)) this._keys(spec, 'u', null, dur);
    else if (spec && typeof spec === 'object') {
      if ('rate' in spec) { this.kind = 'rate'; this.rate = +spec.rate || 0; setConst(spec.start != null ? spec.start : dflt); }
      else if ('from' in spec || 'to' in spec) this._keys([[0, spec.from != null ? spec.from : dflt], [1, spec.to != null ? spec.to : dflt, spec.ease]], 'u', null, dur);
      else if (Array.isArray(spec.keys)) this._keys(spec.keys, spec.unit === 's' ? 's' : 'u', spec.interp || null, dur);
      else { this.problems.push('unrecognised parameter object'); setConst(dflt); }
    } else { this.problems.push(`unrecognised parameter value ${JSON.stringify(spec)}`); setConst(dflt); }
  }

  _keys(list, unit, interp, dur) {
    const dim = this.dim, keys = [];
    let anyEase = false;
    for (const k of list) {
      if (!Array.isArray(k) || k.length < 2 || !isNum(k[0])) { this.problems.push(`bad keyframe ${JSON.stringify(k)}`); continue; }
      const v = k[1];
      if (dim === 1 ? !isNum(v) : !(isNumArr(v) && v.length >= dim)) { this.problems.push(`bad keyframe value ${JSON.stringify(k)}`); continue; }
      let e = null;
      if (k[2] != null) { e = easeFn(k[2]); if (!e) this.problems.push(`unknown easing "${k[2]}"`); else anyEase = true; }
      keys.push({ x: unit === 's' ? k[0] / Math.max(dur, 1e-9) : k[0], v: dim === 1 ? v : v.slice(0, dim), e });
    }
    if (!keys.length) { this.problems.push('no valid keyframes'); return; }
    for (let i = 1; i < keys.length; i++) if (keys[i].x < keys[i - 1].x) { this.problems.push('keyframes are not in ascending time order'); break; }
    keys.sort((a, b) => a.x - b.x);
    if (keys[0].x < -1e-6 || keys[keys.length - 1].x > 1 + 1e-6) this.problems.push('keyframe time outside the shot (u must be 0..1)');
    this.keys = keys;
    this.interp = interp || (anyEase ? 'linear' : keys.length >= 3 ? 'spline' : 'linear');
    if (!['linear', 'spline', 'step'].includes(this.interp)) { this.problems.push(`unknown interp "${this.interp}"`); this.interp = 'linear'; }
    if (keys.length === 1) { this.v = keys[0].v; return; }
    this.kind = 'keys';
    if (this.interp === 'spline') this._tangents();
  }

  // PCHIP (Fritsch-Carlson) tangents: C1, shape preserving, exact through every key.
  _tangents() {
    const k = this.keys, n = k.length, dim = this.dim;
    const val = (i, c) => (dim === 1 ? k[i].v : k[i].v[c]);
    for (let i = 0; i < n; i++) k[i].m = dim === 1 ? 0 : new Array(dim).fill(0);
    for (let c = 0; c < dim; c++) {
      const h = [], d = [];
      for (let i = 0; i < n - 1; i++) { h[i] = Math.max(k[i + 1].x - k[i].x, 1e-9); d[i] = (val(i + 1, c) - val(i, c)) / h[i]; }
      const m = new Array(n);
      m[0] = d[0]; m[n - 1] = d[n - 2];
      for (let i = 1; i < n - 1; i++) {
        if (d[i - 1] * d[i] <= 0) m[i] = 0;
        else { const w1 = 2 * h[i] + h[i - 1], w2 = h[i] + 2 * h[i - 1]; m[i] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]); }
      }
      for (let i = 0; i < n; i++) { if (dim === 1) k[i].m = m[i]; else k[i].m[c] = m[i]; }
    }
  }

  get constant() { return this.kind === 'const'; }

  /** scalar value (dim 1) or internal array (dim > 1) at shot progress u / seconds sec. */
  at(u, sec, ctx) {
    switch (this.kind) {
      case 'const': return this.v;
      case 'rate': {
        if (this.dim === 1) return this.v + this.rate * sec;
        for (let i = 0; i < this.dim; i++) this._o[i] = this.v[i] + this.rate * sec;
        return this._o;
      }
      case 'fn': return this.fn(u, sec, ctx);
      default: return this._evalKeys(u);
    }
  }

  _evalKeys(u) {
    const k = this.keys, n = k.length, dim = this.dim;
    if (u <= k[0].x) return k[0].v;
    if (u >= k[n - 1].x) return k[n - 1].v;
    let lo = 0, hi = n - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (k[mid].x <= u) lo = mid; else hi = mid - 1; }
    const a = k[lo], b = k[lo + 1], h = b.x - a.x;
    if (this.interp === 'step' || h <= 0) return a.v;
    let s = (u - a.x) / h;
    if (this.interp === 'spline') {
      const s2 = s * s, s3 = s2 * s;
      const h00 = 2 * s3 - 3 * s2 + 1, h10 = s3 - 2 * s2 + s, h01 = -2 * s3 + 3 * s2, h11 = s3 - s2;
      if (dim === 1) return h00 * a.v + h10 * h * a.m + h01 * b.v + h11 * h * b.m;
      for (let i = 0; i < dim; i++) this._o[i] = h00 * a.v[i] + h10 * h * a.m[i] + h01 * b.v[i] + h11 * h * b.m[i];
      return this._o;
    }
    if (b.e) s = b.e(s);
    if (dim === 1) return a.v + (b.v - a.v) * s;
    for (let i = 0; i < dim; i++) this._o[i] = a.v[i] + (b.v[i] - a.v[i]) * s;
    return this._o;
  }

  /** vector parameters: write into a Vector3. */
  vec(u, sec, out, ctx) { const a = this.at(u, sec, ctx); return out.set(a[0], a[1], a[2] || 0); }
}

// ================================================================================================
// Entities: pose helpers that work with the minimal entity contract (getPosition only).
// ================================================================================================
/** entity position at sim time t, tolerant of getters that return their own vector instead of filling `out`. */
export function entityPos(e, t, out) {
  const r = e.getPosition(t, out);
  if (r && r !== out && r.isVector3) out.copy(r);
  return out;
}
export function entityVel(e, t, out) {
  if (e.getVelocity) { const r = e.getVelocity(t, out); if (r && r !== out && r.isVector3) out.copy(r); return out; }
  const h = 0.25, a = entityPos(e, t - h, tv()), b = entityPos(e, t + h, tv());
  return out.subVectors(b, a).multiplyScalar(1 / (2 * h));
}
export function entityQuat(e, t, out) {
  if (e.getQuaternion) { const r = e.getQuaternion(t, out); if (r && r !== out && r.isQuaternion) out.copy(r); return out; }
  const v = entityVel(e, t, tv());
  if (v.lengthSq() > 0.04) return quatFromForward(v, 0, out);
  const st = typeof e.state === 'function' ? e.state(t) : null;
  if (st && isNum(st.heading)) return attitudeQuat(st.heading, 0, 0, out);
  return out.identity();
}
/** model-space point of an entity -> global (ships: honours list / trim / sinking through entity.localToWorld). */
export function entityLocalToWorld(e, t, local, out) {
  if (typeof e.localToWorld === 'function') {
    _arr3[0] = local.x; _arr3[1] = local.y; _arr3[2] = local.z;
    const r = e.localToWorld(t, _arr3, out);
    if (r && r.isVector3) return r === out ? out : out.copy(r);
    if (Array.isArray(r)) return out.set(r[0], r[1], r[2]);
    return out;
  }
  const q = entityQuat(e, t, tq()), p = entityPos(e, t, tv());
  return out.copy(local).applyQuaternion(q).add(p);
}
/** horizontal travel direction (unit) of an entity: velocity when it moves, else where its bow / nose points. */
function entityForward(e, t, out, level = true) {
  const v = entityVel(e, t, out);
  if (level) v.y = 0;
  if (v.lengthSq() < 0.25) { out.set(0, 0, -1).applyQuaternion(entityQuat(e, t, tq())); if (level) out.y = 0; }
  if (out.lengthSq() < 1e-8) out.set(0, 0, -1);
  return out.normalize();
}

/**
 * Anything with a pose that a rig may refer to by id: registry entities first, then the battle plan's flights
 * and ordnance (so a camera can ride a bomb or a torpedo: `entity: '<ordnance id>'`).
 */
export function lookupEntity(app, id) {
  if (!app || id == null) return null;
  const e = app.registry ? app.registry.get(id) : null;
  if (e) return e;
  const plan = app.plan;
  if (!plan) return null;
  if (plan.flightById && typeof plan.flightById.get === 'function') { const f = plan.flightById.get(id); if (f) return f; }
  if (Array.isArray(plan.ordnance) && plan.ordnance.length) {
    let m = plan._dirOrdnance;
    if (!m || m.size !== plan.ordnance.length) { m = plan._dirOrdnance = new Map(); for (const o of plan.ordnance) m.set(o.id, o); }
    const o = m.get(id);
    if (o && typeof o.getPosition === 'function') return o;
  }
  return null;
}

/**
 * Impacts of the battle plan matching a query, in time order.
 *   'imp_0421'                                              one impact by id
 *   { target: 'arizona', kind: 'magazine_explosion' }       by target entity / kind
 *   { target, kind, after: '08:00', before: '08:10', minSize: 2 }
 */
export function findImpacts(app, q, resolve = (x) => x) {
  const list = app && app.plan && Array.isArray(app.plan.impacts) ? app.plan.impacts : [];
  if (typeof q === 'string') return list.filter((i) => i.id === q);
  if (!q || typeof q !== 'object') return [];
  const target = q.target != null ? resolve(q.target) : null, after = q.after != null ? T(q.after) : -Infinity, before = q.before != null ? T(q.before) : Infinity;
  return list.filter((i) => (q.id == null || i.id === q.id) && (target == null || i.targetId === target) && (q.kind == null || i.kind === q.kind) && i.t >= after && i.t <= before && (q.minSize == null || i.size >= q.minSize));
}
/** the n-th (default first; negative = from the end) impact matching a query, or null. */
export function findImpact(app, q, resolve) {
  const m = findImpacts(app, q, resolve), n = q && typeof q === 'object' && Number.isInteger(q.n) ? q.n : 0;
  return m.length ? m[n < 0 ? Math.max(0, m.length + n) : Math.min(n, m.length - 1)] : null;
}

const _warned = new Set();
function warnOnce(key, msg) { if (_warned.has(key)) return; _warned.add(key); console.warn(`[director] ${msg}`); }

function groundY(app, x, z) {
  const h = app && app.height && app.height.at ? app.height.at(x, z) : 0;
  return h > 0 ? h : 0;
}

// ================================================================================================
// Anchors: "where" in a rig spec - an entity, a point, or something derived from them.
// ================================================================================================
/**
 * Accepted specs:
 *   'arizona' | '@lead_kate'           an entity id (or a cast name, see README "cast")
 *   [x, y, z]                          a global point in world metres (+X east, +Y up, +Z south)
 *   { lat, lon, alt }                  a geographic point; `agl: 20` instead of alt = metres above the terrain / sea
 *   { entity, offset: [x, y, z], at: 'bridge', world: [x, y, z], lead: seconds }
 *                                      offset in the entity's MODEL frame (x starboard, y up, z astern), a named ship anchor,
 *                                      a world-axes offset, and/or the entity's position `lead` seconds in the future (past if negative)
 *   { blend: [A, B], k: 0..1 }         a point moving from anchor A (k = 0) to anchor B (k = 1); k is keyframable
 *   { centroid: [A, B, C, ...] }       the mean of several anchors (a formation, a row of ships)
 *   { impact: 'id' | { target, kind, n } }   where an impact of the battle plan happens (see findImpacts)
 *   { path: [waypoints...] }           a point travelling along waypoints over the shot (same waypoint format as the dolly rig)
 *   [[u, [x, y, z]], ...]              keyframed global point
 * Every object form also takes `world: [x, y, z]` (keyframable world-axes offset) and `ground: metres`
 * (keep the point at least that far above terrain / sea).
 */
export class Anchor {
  constructor(spec, env = {}) {
    this.spec = spec; this.env = env; this.ids = []; this.problems = [];
    this.kind = 'point'; this.p = new THREE.Vector3(); this.world = null; this.ground = null; this.agl = null;
    const dur = env.dur || 1;
    if (spec == null) { this.problems.push('missing anchor'); return; }
    if (typeof spec === 'string') { this.kind = 'entity'; this.id = spec; this.ids.push(spec); return; }
    if (spec.isVector3) { this.p.copy(spec); return; }
    if (Array.isArray(spec)) {
      if (isNumArr(spec) && spec.length >= 3) this.p.set(spec[0], spec[1], spec[2]);
      else if (spec.length && Array.isArray(spec[0])) { this.kind = 'keys'; this.param = new Param(spec, [0, 0, 0], dur, 3); this.problems.push(...this.param.problems); }
      else this.problems.push(`bad point ${JSON.stringify(spec)}`);
      return;
    }
    if (typeof spec !== 'object') { this.problems.push(`bad anchor ${JSON.stringify(spec)}`); return; }
    if (spec.blend) {
      this.kind = 'blend';
      if (!Array.isArray(spec.blend) || spec.blend.length !== 2) this.problems.push('blend needs exactly two anchors');
      this.a = new Anchor(spec.blend[0], env); this.b = new Anchor(spec.blend[1], env);
      this.k = new Param(spec.k, 0.5, dur);
      this.ids.push(...this.a.ids, ...this.b.ids); this.problems.push(...this.a.problems, ...this.b.problems, ...this.k.problems);
    } else if (spec.centroid) {
      this.kind = 'centroid';
      this.list = (Array.isArray(spec.centroid) ? spec.centroid : []).map((s) => new Anchor(s, env));
      if (!this.list.length) this.problems.push('centroid needs a list of anchors');
      for (const a of this.list) { this.ids.push(...a.ids); this.problems.push(...a.problems); }
    } else if (spec.path) {
      this.kind = 'path';
      this.path = new WaypointPath(spec.path, env, spec.frame, spec.frameMode);
      this.ids.push(...this.path.ids); this.problems.push(...this.path.problems);
    } else if (spec.entity != null) {
      this.kind = 'entity'; this.id = String(spec.entity); this.ids.push(this.id);
      if (spec.offset != null) { this.offset = new Param(spec.offset, [0, 0, 0], dur, 3); this.problems.push(...this.offset.problems); }
      if (spec.at != null) this.named = String(spec.at);
      if (spec.lead != null) { this.lead = new Param(spec.lead, 0, dur); this.problems.push(...this.lead.problems); }
    } else if (spec.impact != null) {
      this.kind = 'impact'; this.impact = spec.impact;
      if (spec.impact && typeof spec.impact === 'object' && spec.impact.target != null) this.ids.push(String(spec.impact.target));
    } else if (spec.lat != null && spec.lon != null) {
      toWorld(+spec.lat, +spec.lon, +spec.alt || 0, this.p);
      if (spec.agl != null) this.agl = +spec.agl;
    } else if (spec.point) {
      if (isNumArr(spec.point) && spec.point.length >= 3) this.p.set(spec.point[0], spec.point[1], spec.point[2]); else this.problems.push('bad point');
      if (spec.agl != null) this.agl = +spec.agl;
    } else if (isNum(spec.x) && isNum(spec.z)) {
      this.p.set(spec.x, +spec.y || 0, spec.z);
      if (spec.agl != null) this.agl = +spec.agl;
    } else this.problems.push(`unrecognised anchor ${JSON.stringify(spec)}`);
    if (spec.world != null) { this.world = new Param(spec.world, [0, 0, 0], dur, 3); this.problems.push(...this.world.problems); }
    if (spec.ground != null) this.ground = spec.ground === true ? RIG_DEFAULTS.clearance : +spec.ground;
  }

  /** the entity object behind this anchor (null for points, blends and centroids). */
  entity(ctx) {
    if (this.kind !== 'entity') return null;
    const id = ctx.resolve ? ctx.resolve(this.id) : this.id;
    const e = lookupEntity(ctx.app, id);
    if (!e) warnOnce(`ent:${this.id}`, `unknown entity "${this.id}"${id !== this.id ? ` (cast -> "${id}")` : ''} - using the world origin`);
    return e;
  }

  /** global position at ctx (optionally at another sim time). */
  at(ctx, out, sim = ctx.sim) {
    const u = ctx.u, sec = ctx.sec;
    switch (this.kind) {
      case 'entity': {
        const e = this.entity(ctx);
        if (!e) { out.set(0, 0, 0); break; }
        const t = this.lead ? sim + this.lead.at(u, sec, ctx) : sim;
        let local = null;
        if (this.named) {
          const a = e.anchors && e.anchors[this.named];
          if (isNumArr(a)) local = tv().set(a[0], a[1], a[2]);
          else warnOnce(`anc:${this.id}:${this.named}`, `entity "${this.id}" has no anchor "${this.named}"`);
        }
        if (this.offset) { const o = this.offset.vec(u, sec, tv(), ctx); local = local ? local.add(o) : o; }
        if (local) entityLocalToWorld(e, t, local, out); else entityPos(e, t, out);
        break;
      }
      case 'keys': this.param.vec(u, sec, out, ctx); break;
      case 'blend': {
        this.a.at(ctx, out, sim);
        const b = this.b.at(ctx, tv(), sim);
        out.lerp(b, clamp(this.k.at(u, sec, ctx), 0, 1));
        break;
      }
      case 'centroid': {
        out.set(0, 0, 0);
        for (const a of this.list) out.add(a.at(ctx, tv(), sim));
        if (this.list.length) out.multiplyScalar(1 / this.list.length);
        break;
      }
      case 'path': this.path.position(ctx, u, out, sim); break;
      case 'impact': {
        const imp = findImpact(ctx.app, this.impact, ctx.resolve);
        if (imp && imp.pos) out.set(imp.pos[0], imp.pos[1], imp.pos[2]);
        else { out.set(0, 0, 0); warnOnce(`imp:${JSON.stringify(this.impact)}`, `no impact matches ${JSON.stringify(this.impact)} - using the world origin`); }
        break;
      }
      default:
        out.copy(this.p);
        if (this.agl != null) out.y = groundY(ctx.app, out.x, out.z) + this.agl;
    }
    if (this.world) { const w = this.world.at(u, sec, ctx); out.x += w[0]; out.y += w[1]; out.z += w[2]; }
    if (this.ground != null) out.y = Math.max(out.y, groundY(ctx.app, out.x, out.z) + this.ground);
    return out;
  }

  /** approximate radius (m) of what this anchor points at (0 for bare points). */
  radius(ctx) {
    if (this.kind === 'entity') { const e = this.entity(ctx); return e && isNum(e.radius) ? e.radius : 0; }
    if (this.kind === 'blend') { const k = clamp(this.k.at(ctx.u, ctx.sec, ctx), 0, 1); return this.a.radius(ctx) * (1 - k) + this.b.radius(ctx) * k; }
    return 0;
  }

  /** compass heading (deg) of the entity behind the anchor, 0 for points. */
  heading(ctx) {
    const e = this.kind === 'entity' ? this.entity(ctx) : null;
    if (!e) return 0;
    const f = entityForward(e, ctx.sim, tv());
    return vecToHeading(f.x, f.z);
  }
}

// ================================================================================================
// Waypoint paths (dolly / track rigs and `{ path }` anchors)
// ================================================================================================
/**
 * waypoints: [ [x, y, z] | { lat, lon, alt | agl } | { p: <either>, u: 0..1 | s: seconds, v: [vx, vy, vz] m/s }, ... ]
 * Waypoints without a time are spread evenly between their timed neighbours (first = 0, last = 1).
 * frame: an entity id -> waypoints are offsets in that entity's frame and the whole path travels with it.
 * frameMode: 'heading' (default: follows position + compass heading, horizon stays level) | 'full' (also pitch / roll / list) | 'position'.
 */
export class WaypointPath {
  constructor(list, env = {}, frame = null, frameMode = 'heading') {
    this.env = env; this.ids = []; this.problems = []; this.raw = Array.isArray(list) ? list : [];
    this.frame = frame != null ? new Anchor(frame, env) : null;
    this.frameMode = frameMode || 'heading';
    if (this.frame) { this.ids.push(...this.frame.ids); this.problems.push(...this.frame.problems); if (this.frame.kind !== 'entity') this.problems.push('path frame must be an entity id'); }
    if (!['heading', 'full', 'position'].includes(this.frameMode)) { this.problems.push(`unknown frameMode "${this.frameMode}"`); this.frameMode = 'heading'; }
    if (this.raw.length < 2) this.problems.push('a path needs at least two waypoints');
    const dur = env.dur || 1;
    this.wp = this.raw.map((w) => {
      const o = { u: null, p: null, agl: null, v: null };
      let p = w;
      if (w && !Array.isArray(w) && typeof w === 'object' && w.p != null) {
        p = w.p;
        if (isNum(w.u)) o.u = w.u; else if (isNum(w.s)) o.u = w.s / dur;
        if (isNumArr(w.v) && w.v.length >= 3) o.v = new THREE.Vector3(w.v[0], w.v[1], w.v[2]).multiplyScalar(dur); // m/s -> m per unit u
      }
      if (isNumArr(p) && p.length >= 3) o.p = new THREE.Vector3(p[0], p[1], p[2]);
      else if (p && typeof p === 'object' && p.lat != null && p.lon != null) { o.p = toWorld(+p.lat, +p.lon, +p.alt || 0); if (p.agl != null) o.agl = +p.agl; }
      else if (p && typeof p === 'object' && isNum(p.x) && isNum(p.z)) { o.p = new THREE.Vector3(p.x, +p.y || 0, p.z); if (p.agl != null) o.agl = +p.agl; }
      else { this.problems.push(`bad waypoint ${JSON.stringify(w)}`); o.p = new THREE.Vector3(); }
      return o;
    });
    // distribute untimed waypoints
    const n = this.wp.length;
    if (n) {
      if (this.wp[0].u == null) this.wp[0].u = 0;
      if (this.wp[n - 1].u == null) this.wp[n - 1].u = n > 1 ? 1 : 0;
      let i = 0;
      while (i < n) {
        if (this.wp[i].u != null) { i++; continue; }
        let j = i; while (this.wp[j].u == null) j++;
        const a = this.wp[i - 1].u, b = this.wp[j].u;
        for (let k = i; k < j; k++) this.wp[k].u = a + (b - a) * ((k - i + 1) / (j - i + 1));
        i = j;
      }
      for (let k = 1; k < n; k++) if (this.wp[k].u <= this.wp[k - 1].u) { this.problems.push('waypoint times must increase'); break; }
    }
    this._path = null;
  }

  _build(app) {
    const pts = this.wp.map((w) => {
      const p = w.p.clone();
      if (w.agl != null && !this.frame) p.y = groundY(app, p.x, p.z) + w.agl;
      const o = { t: w.u, p };
      if (w.v) o.v = w.v;
      return o;
    });
    while (pts.length < 2) pts.push({ t: (pts.length ? pts[pts.length - 1].t : 0) + 1, p: pts.length ? pts[0].p.clone() : new THREE.Vector3() });
    return (this._path = new TimedPath(pts, { extrapolate: true }));
  }

  _toWorld(ctx, local, out, sim, isDir) {
    if (!this.frame) return out.copy(local);
    const e = this.frame.entity(ctx);
    if (!e) return out.copy(local);
    if (this.frameMode === 'position') { out.copy(local); if (!isDir) out.add(entityPos(e, sim, tv())); return out; }
    if (this.frameMode === 'full') {
      if (!isDir) return entityLocalToWorld(e, sim, local, out);
      return out.copy(local).applyQuaternion(entityQuat(e, sim, tq()));
    }
    // heading: yaw only
    const f = tv().set(0, 0, -1).applyQuaternion(entityQuat(e, sim, tq())); f.y = 0;
    if (f.lengthSq() < 1e-8) f.set(0, 0, -1); f.normalize();
    // local -Z -> f, local +X -> right = (-f.z, 0, f.x)
    const x = local.x, y = local.y, z = local.z;
    out.set(-f.z * x - f.x * z, y, f.x * x - f.z * z);
    if (!isDir) out.add(entityPos(e, sim, tv()));
    return out;
  }

  /** global position at path parameter u (0..1; extrapolates beyond). */
  position(ctx, u, out, sim = ctx.sim) {
    const path = this._path || this._build(ctx.app);
    return this._toWorld(ctx, path.position(u, tv()), out, sim, false);
  }
  /** global direction of travel (not normalised; per unit u). */
  direction(ctx, u, out, sim = ctx.sim) {
    const path = this._path || this._build(ctx.app);
    return this._toWorld(ctx, path.velocity(clamp(u, this.wp[0].u + 1e-4, this.wp[this.wp.length - 1].u - 1e-4), tv()), out, sim, true);
  }
}

// ================================================================================================
// Explosion shake - stateless: derived from the battle plan's impacts in the last few seconds.
// ================================================================================================
function impactsIn(plan, t0, t1) {
  if (!plan) return null;
  if (typeof plan.impactsBetween === 'function') return plan.impactsBetween(t0, t1);
  const a = plan.impacts;
  if (!Array.isArray(a) || !a.length) return null;
  let lo = 0, hi = a.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (a[mid].t < t0) lo = mid + 1; else hi = mid; }
  const out = [];
  for (let i = lo; i < a.length && a[i].t <= t1; i++) out.push(a[i]);
  return out;
}

/** Seconds the pressure wave of a magazine explosion takes to reach r metres (fx.MAGAZINE_TIMELINE.shockAt). */
function shockDelay(app, r, S) {
  const fx = app.getSystem ? app.getSystem('fx') : null;
  const tl = fx && (fx.MAGAZINE_TIMELINE || (typeof fx.magazineTimeline === 'function' ? fx.magazineTimeline() : null));
  const d = tl && typeof tl.shockAt === 'function' ? tl.shockAt(r) : r / S.shockSpeed;
  return Math.min(S.shockMaxDelay, Math.max(0, d));
}

/**
 * Camera shake caused by nearby impacts.  out = { yaw, pitch, roll (deg), x, y, z (m), amp }.
 * amplitude = sqrt(size) / (1 + (distance / refDist)^2), hitting instantly - or, for RIG_DEFAULTS.shake.shockKinds
 * (magazine explosions), when the shock front arrives (fx.MAGAZINE_TIMELINE.shockAt(distance)) - and decaying
 * exponentially (bigger blasts rumble longer).  A pure function of (sim time, camera position).
 */
export function explosionShake(app, sim, pos, strength, out = {}) {
  out.yaw = out.pitch = out.roll = out.x = out.y = out.z = out.amp = 0;
  if (!(strength > 0) || !app || !app.plan) return out;
  const S = RIG_DEFAULTS.shake;
  const kinds = S.shockKinds || null;
  const list = impactsIn(app.plan, sim - S.window - (kinds && kinds.length ? S.shockMaxDelay : 0), sim);
  if (!list || !list.length) return out;
  let total = 0;
  for (let i = 0; i < list.length; i++) {
    const imp = list[i];
    if (!imp.pos) continue;
    const size = imp.size > 0 ? imp.size : 1;
    const dx = pos.x - imp.pos[0], dy = pos.y - imp.pos[1], dz = pos.z - imp.pos[2];
    const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
    const age = sim - imp.t - (kinds && kinds.includes(imp.kind) ? shockDelay(app, r, S) : 0);
    if (!(age >= 0) || age > S.window) continue;
    const d = r / S.refDist;
    const tau = S.decay * Math.pow(size, 0.3) + 0.12;
    const a = (Math.sqrt(size) / (1 + d * d)) * Math.exp(-age / tau);
    if (a < 2e-3) continue;
    const seed = (hashString(String(imp.id != null ? imp.id : imp.t)) % 9973) + 1;
    const ph = age * S.freq;
    const kick = Math.exp(-age / 0.09);                      // the first jolt: up and away
    out.pitch += a * (wobble(ph, seed) + 0.9 * kick);
    out.yaw += a * 0.8 * wobble(ph * 1.13 + 7.1, seed + 1);
    out.roll += a * 0.55 * wobble(ph * 0.87 + 3.3, seed + 2);
    out.x += a * wobble(ph * 1.31 + 1.7, seed + 3);
    out.y += a * (wobble(ph * 1.07 + 5.9, seed + 4) + 0.6 * kick);
    out.z += a * wobble(ph * 0.93 + 9.2, seed + 5);
    total += a;
  }
  if (total <= 0) return out;
  const k = strength * (total > S.maxAmp ? S.maxAmp / total : 1);
  out.amp = total * k;
  out.pitch *= k * S.deg; out.yaw *= k * S.deg; out.roll *= k * S.deg;
  out.x *= k * S.pos; out.y *= k * S.pos; out.z *= k * S.pos;
  return out;
}

// ================================================================================================
// Safety
// ================================================================================================
const smoothMax = (y, floor, k) => 0.5 * (y + floor + Math.sqrt((y - floor) * (y - floor) + k * k));

/** keep `pos` outside the bounding volume of entity e (ships: tapered hull box up to deck level; others: sphere). */
function pushOutOfSolid(e, sim, pos, margin, scale) {
  if (!e || (e.kind !== 'ship' && e.kind !== 'aircraft')) return;
  const c = entityPos(e, sim, tv());
  if (e.kind === 'ship' && isNum(e.length) && isNum(e.beam)) {
    const f = tv().set(0, 0, -1).applyQuaternion(entityQuat(e, sim, tq())); f.y = 0;
    if (f.lengthSq() < 1e-8) f.set(0, 0, -1); f.normalize();
    const dx = pos.x - c.x, dz = pos.z - c.z;
    const lz = -(dx * f.x + dz * f.z);            // local z (+ astern)
    const lx = -dx * f.z + dz * f.x;              // local x (+ starboard)
    const ly = pos.y - c.y;
    const halfL = e.length * 0.5 * scale + margin;
    const s = Math.min(1, Math.abs(lz) / halfL);
    const halfB = (e.beam * 0.5 * scale) * Math.sqrt(Math.max(0, 1 - s * s * s * s)) + margin;
    const deck = (isNum(e.freeboard) ? e.freeboard : clamp(e.beam * 0.28, 2, 9)) + margin;
    if (Math.abs(lz) >= halfL || Math.abs(lx) >= halfB || ly >= deck || ly < -12) return;
    const upD = deck - ly, sideD = halfB - Math.abs(lx);
    if (upD <= sideD) { pos.y = c.y + deck; return; }
    const nx = (lx >= 0 ? 1 : -1) * halfB;
    // back to world: right = (-f.z, 0, f.x), forward = f
    pos.x = c.x + (-f.z) * nx + f.x * -lz;
    pos.z = c.z + f.x * nx + f.z * -lz;
    return;
  }
  const r = (isNum(e.radius) ? e.radius : 0) * scale + margin;
  if (r <= 0) return;
  const d = tv().subVectors(pos, c), len = d.length();
  if (len >= r) return;
  if (len < 1e-3) d.set(0, 1, 0); else d.multiplyScalar(1 / len);
  pos.copy(c).addScaledVector(d, r);
}

// ================================================================================================
// Rig types.  Each returns { place(ctx, st), anchors: [Anchor...], subject: Anchor|null, safety: bool }
//   st = { pos, target, up, quat, hasQuat }   (st.up defaults to world up before place() runs)
// ================================================================================================
const P = (spec, dflt, env, dim = 1, bag) => { const p = new Param(spec, dflt, env.dur || 1, dim); if (bag && p.problems.length) bag.push(...p.problems); return p; };

function basisOf(e, t, body, f, r, uu) {
  if (body || !e) {
    const q = e ? entityQuat(e, t, tq()) : tq().identity();
    f.set(0, 0, -1).applyQuaternion(q); r.set(1, 0, 0).applyQuaternion(q); uu.set(0, 1, 0).applyQuaternion(q);
    return;
  }
  const v = entityVel(e, t, f);
  if (v.lengthSq() < 0.25) f.set(0, 0, -1).applyQuaternion(entityQuat(e, t, tq()));
  f.normalize();
  r.set(-f.z, 0, f.x);
  if (r.lengthSq() < 1e-6) r.set(1, 0, 0).applyQuaternion(entityQuat(e, t, tq()));
  r.normalize();
  uu.set(0, 1, 0);
}

/**
 * Direction from a (possibly moving) camera point to a target as a human operator would hold it:
 * a first-order lag (time constant `lag`) plus a pan / tilt rate limit (`maxRateDeg` per second).
 *
 * Stateless: the operator's "memory" is rebuilt on every call.
 *   1. pre-roll - the operator is assumed on target a few lag-times before the shot starts and is
 *      stepped up to the shot's first frame;
 *   2. when a rate limit is set, the follow is then integrated on a FIXED grid of documentary time
 *      from the start of the shot to now (plus one partial step), so the limit really holds from
 *      frame to frame and the result is the same whether the shot is played or seeked into.
 * Lag and rate are in sim seconds (a camera in the scene): slow motion slows the operator too.
 */
function operatorAim(ctx, posAnchor, posFixed, target, lag, maxRateDeg, out) {
  const C = RIG_DEFAULTS.tripod, sim = ctx.sim;
  const desired = (t, o) => {
    const p = posAnchor ? posAnchor.at(ctx, tv(), t) : posFixed;
    target.at(ctx, o, t).sub(p);
    if (o.lengthSq() < 1e-8) o.set(0, 0, -1);
    return o.normalize();
  };
  const limited = maxRateDeg < 1e4;
  if (!(lag > 1e-4) && !limited) return desired(sim, out);
  const maxRate = (limited ? maxRateDeg : 1e7) * DEG, d = tv();
  const follow = (a, t, dt) => {
    if (!(dt > 0)) return;
    desired(t, d);
    const th = Math.acos(clamp(a.dot(d), -1, 1));
    if (th < 1e-7) return;
    const f = Math.min(th * (lag > 1e-4 ? 1 - Math.exp(-dt / lag) : 1), maxRate * dt) / th, s = Math.sin(th);
    if (s < 1e-6) { a.lerp(d, f).normalize(); return; }
    const wa = Math.sin((1 - f) * th) / s, wb = Math.sin(f * th) / s;
    a.set(a.x * wa + d.x * wb, a.y * wa + d.y * wb, a.z * wa + d.z * wb).normalize();
  };
  const u = ctx.rawU != null ? ctx.rawU : ctx.u, sec = ctx.rawSec != null ? ctx.rawSec : ctx.sec;
  const anchored = limited && u > 0 && typeof ctx.simAt === 'function';
  const t0 = anchored ? ctx.simAt(0) : sim;
  const W = clamp(Math.max(lag, 0.05) * 7, 2, C.window), N = C.steps;
  const a = desired(t0 - W, out);
  for (let k = 1; k <= N; k++) follow(a, t0 - W + (k * W) / N, W / N);
  if (anchored) {
    const dur = ctx.dur || 1, rate = Math.min(C.rate, C.maxSteps / dur), n = Math.floor(sec * rate + 1e-9);
    let tp = t0;
    for (let k = 1; k <= n; k++) { const tk = ctx.simAt(k / (rate * dur)); follow(a, tk, tk - tp); tp = tk; }
    follow(a, sim, sim - tp);
  }
  return out;
}

function aimedRig(spec, env, bag, dflt) {
  const target = new Anchor(spec.target != null ? spec.target : spec.entity, env);
  const posA = spec.pos != null ? new Anchor(spec.pos, env) : null;
  const place = spec.place || {};
  if (!posA && target.kind !== 'entity') bag.push('needs `pos` (a fixed camera point) or an entity target to place the camera automatically');
  const lag = isNum(spec.lag) ? spec.lag : dflt.lag, maxRate = isNum(spec.maxRate) ? spec.maxRate : dflt.maxRate;
  const height = isNum(spec.height) ? spec.height : null;
  const fixed = new THREE.Vector3();
  const moving = posA && (posA.kind !== 'point' || posA.world);
  return {
    anchors: [target, posA], subject: target, safety: true,
    place(ctx, st) {
      if (posA) {
        posA.at(ctx, st.pos);
        if (height != null) st.pos.y = groundY(ctx.app, st.pos.x, st.pos.z) + height;
      } else {
        // automatic placement: beside the subject's track at the moment it is abeam
        const e = target.entity(ctx);
        const tRef = ctx.simAt ? ctx.simAt(isNum(place.at) ? place.at : 0.5) : ctx.sim;
        const p = target.at(ctx, tv(), tRef);
        const f = e ? entityForward(e, tRef, tv()) : tv().set(0, 0, -1);
        const side = isNum(place.side) ? place.side : 40, ahead = +place.ahead || 0;
        st.pos.set(p.x + f.x * ahead - f.z * side, p.y + (+place.up || 0), p.z + f.z * ahead + f.x * side);
        if (place.ground != null) st.pos.y = groundY(ctx.app, st.pos.x, st.pos.z) + (place.ground === true ? 1.7 : +place.ground);
      }
      fixed.copy(st.pos);
      const dir = operatorAim(ctx, moving ? posA : null, fixed, target, lag, maxRate, tv());
      const dist = Math.max(1, target.at(ctx, tv()).distanceTo(st.pos));
      st.target.copy(st.pos).addScaledVector(dir, dist);
      st.subjectDist = dist;
    },
  };
}

const TYPES = {
  // ---- orbit: around an entity or point -------------------------------------------------------
  orbit(spec, env, bag) {
    const target = new Anchor(spec.target != null ? spec.target : spec.entity, env);
    const lookAt = spec.lookAt != null ? new Anchor(spec.lookAt, env) : null;
    const az = P(spec.az, 135, env, 1, bag), el = P(spec.el, 12, env, 1, bag), dist = P(spec.dist, 600, env, 1, bag);
    const height = spec.height != null ? P(spec.height, 50, env, 1, bag) : null;
    const azRate = +spec.azRate || 0, rel = !!spec.relative;
    return {
      anchors: [target, lookAt], subject: lookAt || target, safety: true,
      place(ctx, st) {
        const c = target.at(ctx, st.target);
        let a = az.at(ctx.u, ctx.sec, ctx) + azRate * ctx.sec;
        if (rel) a += target.heading(ctx);
        a *= DEG;
        const d = Math.max(0.01, dist.at(ctx.u, ctx.sec, ctx));
        if (height) st.pos.set(c.x + Math.sin(a) * d, c.y + height.at(ctx.u, ctx.sec, ctx), c.z - Math.cos(a) * d);
        else {
          const e = el.at(ctx.u, ctx.sec, ctx) * DEG;
          st.pos.set(c.x + Math.sin(a) * Math.cos(e) * d, c.y + Math.sin(e) * d, c.z - Math.cos(a) * Math.cos(e) * d);
        }
        if (lookAt) lookAt.at(ctx, st.target);
      },
    };
  },

  // ---- chase: behind / above / beside a moving entity, with stateless lag -------------------------
  chase(spec, env, bag) {
    const subj = new Anchor(spec.entity != null ? spec.entity : spec.target, env);
    if (subj.kind !== 'entity') bag.push('chase needs `entity`');
    const back = P(spec.back, 30, env, 1, bag), up = P(spec.up, 6, env, 1, bag), side = P(spec.side, 0, env, 1, bag);
    const lookAhead = P(spec.lookAhead, 0, env, 1, bag), lookUp = P(spec.lookUp, 0, env, 1, bag);
    const C = RIG_DEFAULTS.chase;
    const lag = isNum(spec.lag) ? Math.max(0, spec.lag) : C.lag, slack = isNum(spec.slack) ? Math.max(0, spec.slack) : C.slack;
    const bank = isNum(spec.bank) ? spec.bank : C.bank, body = spec.frame === 'body';
    // optional `lookAt` (an anchor) with `aim` 0..1 (keyframable, default 1): the view direction turns from ahead of the
    // subject toward the anchor by that fraction of the angle between them (round 5: tr_tora, tr_wheeler_dive)
    const look = spec.lookAt != null ? new Anchor(spec.lookAt, env) : null, aim = P(spec.aim, 1, env, 1, bag);
    const N = C.samples, S = Array.from({ length: N }, (_, i) => -Math.log(1 - (i + 0.5) / N));   // quantiles of an exponential kernel
    const f = new THREE.Vector3(), r = new THREE.Vector3(), uu = new THREE.Vector3(), off = new THREE.Vector3(), upAvg = new THREE.Vector3();
    const la = new THREE.Vector3(), da = new THREE.Vector3(), db = new THREE.Vector3();
    return {
      anchors: look ? [subj, look] : [subj], subject: subj, safety: true,
      place(ctx, st) {
        const e = subj.entity(ctx), t = ctx.sim, u = ctx.u, sec = ctx.sec;
        const p0 = subj.at(ctx, tv());
        const b = back.at(u, sec, ctx), h = up.at(u, sec, ctx), s = side.at(u, sec, ctx);
        off.set(0, 0, 0); upAvg.set(0, 0, 0);
        const n = lag > 1e-4 ? N : 1;
        for (let i = 0; i < n; i++) {
          const ti = n === 1 ? t : t - lag * S[i];
          basisOf(e, ti, body, f, r, uu);
          off.addScaledVector(f, -b).addScaledVector(r, s).addScaledVector(uu, h);
          if (e) upAvg.add(tv().set(0, 1, 0).applyQuaternion(entityQuat(e, ti, tq()))); else upAvg.y += 1;
        }
        off.multiplyScalar(1 / n);
        st.pos.copy(p0).add(off);
        if (e && slack > 0) {
          // the camera "ship" is elastic: it falls behind under acceleration and swings wide in turns
          const hh = 0.5, a = entityPos(e, t - hh, tv()), c = entityPos(e, t + hh, tv()), m = entityPos(e, t, tv());
          const acc = tv().copy(a).add(c).addScaledVector(m, -2).multiplyScalar(1 / (hh * hh));
          const lim = 0.3 * off.length(), d = acc.multiplyScalar(slack * slack), dl = d.length();
          if (dl > lim && dl > 0) d.multiplyScalar(lim / dl);
          st.pos.sub(d);
        }
        basisOf(e, t, body, f, r, uu);
        st.target.copy(p0).addScaledVector(f, lookAhead.at(u, sec, ctx)).addScaledVector(UP, lookUp.at(u, sec, ctx));
        if (look) {
          const k = clamp(aim.at(u, sec, ctx), 0, 1);
          if (k > 0) {
            look.at(ctx, la);
            da.copy(st.target).sub(st.pos); const dl = da.length();
            db.copy(la).sub(st.pos);
            if (dl > 1e-6 && db.lengthSq() > 1e-6) { da.multiplyScalar(1 / dl); db.normalize(); da.lerp(db, k).normalize(); st.target.copy(st.pos).addScaledVector(da, Math.max(dl, 1)); }
          }
        }
        if (bank > 0 && upAvg.lengthSq() > 1e-6) { upAvg.normalize(); st.up.set(0, 1, 0).lerp(upAvg, clamp(bank, 0, 1)).normalize(); }
      },
    };
  },

  // ---- mount: rigidly on an entity (cockpit, bomb bay, deck) ----------------------------------------
  mount(spec, env, bag) {
    const subj = new Anchor(spec.entity, env);
    if (subj.kind !== 'entity') bag.push('mount needs `entity`');
    const pos = P(spec.pos, [0, 0, 0], env, 3, bag), look = P(spec.look, [0, 0, -1], env, 3, bag);
    const lookAt = spec.lookAt != null ? new Anchor(spec.lookAt, env) : null;
    const yaw = P(spec.yaw, 0, env, 1, bag), pitch = P(spec.pitch, 0, env, 1, bag), level = P(spec.level, 0, env, 1, bag);
    const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), ax = new THREE.Vector3();
    return {
      anchors: [subj, lookAt], subject: null, safety: false,
      place(ctx, st) {
        const e = subj.entity(ctx), t = ctx.sim, u = ctx.u, sec = ctx.sec;
        const q = e ? entityQuat(e, t, tq()) : tq().identity();
        const local = pos.vec(u, sec, tv(), ctx);
        if (e) entityLocalToWorld(e, t, local, st.pos); else st.pos.copy(local);
        const lv = clamp(level.at(u, sec, ctx), 0, 1);
        if (lookAt) {
          lookAt.at(ctx, st.target);
          st.up.set(0, 1, 0).applyQuaternion(q).lerp(UP, lv).normalize();
          return;
        }
        const dir = look.vec(u, sec, tv(), ctx);
        quatFromForward(dir, 0, qa);                                     // model-frame look direction
        qa.multiply(qb.setFromAxisAngle(ax.set(0, 1, 0), -yaw.at(u, sec, ctx) * DEG));    // pan right = +yaw
        qa.multiply(qb.setFromAxisAngle(ax.set(1, 0, 0), pitch.at(u, sec, ctx) * DEG));   // tilt up = +pitch
        st.quat.copy(q).multiply(qa);
        const fwd = tv().set(0, 0, -1).applyQuaternion(st.quat);
        if (lv > 0) st.quat.slerp(quatFromForward(fwd, 0, qb), lv);
        st.hasQuat = true;
        st.target.copy(st.pos).addScaledVector(fwd, 100);
      },
    };
  },

  // ---- flyby: a fixed point the subject passes; the camera stays locked on it ---------------------
  flyby(spec, env, bag) { return aimedRig(spec, env, bag, RIG_DEFAULTS.flyby); },
  // ---- tripod: a fixed position with a human operator panning / tilting after the subject -------------
  tripod(spec, env, bag) { return aimedRig(spec, env, bag, RIG_DEFAULTS.tripod); },
  // ---- fixed: locked-off camera, position and target given explicitly (both may be keyframed anchors) --
  fixed(spec, env, bag) {
    const pos = new Anchor(spec.pos, env), target = new Anchor(spec.target != null ? spec.target : spec.entity, env);
    return { anchors: [pos, target], subject: target, safety: true, place(ctx, st) { pos.at(ctx, st.pos); target.at(ctx, st.target); } };
  },

  // ---- dolly / track: the camera travels along waypoints ----------------------------------------------
  dolly(spec, env, bag) {
    const path = new WaypointPath(spec.path, env, spec.frame, spec.frameMode);
    bag.push(...path.problems);
    const ahead = spec.lookAt == null || spec.lookAt === 'ahead' || spec.lookAt === 'path';
    const lookAt = ahead ? null : new Anchor(spec.lookAt, env);
    const laU = (isNum(spec.lookAhead) ? spec.lookAhead : 1.5) / (env.dur || 1);
    const frameAnchor = path.frame;
    return {
      anchors: [lookAt, frameAnchor], subject: lookAt, extraIds: path.ids, safety: true, solids: frameAnchor ? [frameAnchor] : [],
      place(ctx, st) {
        path.position(ctx, ctx.u, st.pos);
        if (lookAt) { lookAt.at(ctx, st.target); return; }
        if (laU > 1e-6) {
          path.position(ctx, ctx.u + laU, st.target);
          if (st.target.distanceToSquared(st.pos) > 1e-4) return;
        }
        const d = path.direction(ctx, ctx.u, tv());
        if (d.lengthSq() < 1e-10) d.set(0, 0, -1);
        st.target.copy(st.pos).addScaledVector(d.normalize(), 50);
      },
    };
  },

  // ---- crane: a jib arm on a pivot ------------------------------------------------------------------
  crane(spec, env, bag) {
    const base = new Anchor(spec.base != null ? spec.base : spec.entity, env);
    const lookAt = spec.lookAt != null ? new Anchor(spec.lookAt, env) : (spec.target != null ? new Anchor(spec.target, env) : null);
    const arm = P(spec.arm, 12, env, 1, bag), swing = P(spec.swing, 0, env, 1, bag), boom = P(spec.boom, 20, env, 1, bag);
    const pivot = P(spec.pivot, 2, env, 1, bag);
    const height = spec.height != null ? P(spec.height, 5, env, 1, bag) : null, reach = spec.reach != null ? P(spec.reach, 10, env, 1, bag) : null;
    const pan = P(spec.pan, 0, env, 1, bag), tilt = P(spec.tilt, 0, env, 1, bag);
    const rel = !!spec.relative;
    return {
      anchors: [base, lookAt], subject: lookAt, safety: true, solids: [base],
      place(ctx, st) {
        const u = ctx.u, sec = ctx.sec;
        const b = base.at(ctx, tv());
        let sw = swing.at(u, sec, ctx); if (rel) sw += base.heading(ctx);
        const s = sw * DEG, bo = boom.at(u, sec, ctx) * DEG, L = arm.at(u, sec, ctx);
        const hz = reach ? reach.at(u, sec, ctx) : L * Math.cos(bo);
        const y = height ? height.at(u, sec, ctx) : pivot.at(u, sec, ctx) + L * Math.sin(bo);
        st.pos.set(b.x + Math.sin(s) * hz, b.y + y, b.z - Math.cos(s) * hz);
        if (lookAt) { lookAt.at(ctx, st.target); return; }
        // no target: look outward along the arm, level, with pan / tilt
        const a = (sw + pan.at(u, sec, ctx)) * DEG, t = tilt.at(u, sec, ctx) * DEG;
        st.target.set(st.pos.x + Math.sin(a) * Math.cos(t) * 100, st.pos.y + Math.sin(t) * 100, st.pos.z - Math.cos(a) * Math.cos(t) * 100);
      },
    };
  },

  // ---- topdown: high vertical (or near-vertical) view, north-up unless a heading is given ----------------
  topdown(spec, env, bag) {
    const target = new Anchor(spec.target != null ? spec.target : (spec.entity != null ? spec.entity : [0, 0, 0]), env);
    const height = P(spec.height, 3000, env, 1, bag), span = spec.span != null ? P(spec.span, 5000, env, 1, bag) : null;
    const heading = P(spec.northUp ? 0 : spec.heading, 0, env, 1, bag), tilt = P(spec.tilt, 0, env, 1, bag);
    const rel = !!spec.relative;
    return {
      anchors: [target], subject: null, safety: true,
      place(ctx, st) {
        const u = ctx.u, sec = ctx.sec;
        const c = target.at(ctx, st.target);
        let hd = heading.at(u, sec, ctx); if (rel) hd += target.heading(ctx);
        const a = hd * DEG, ti = clamp(tilt.at(u, sec, ctx), 0, 85) * DEG;
        let h = height.at(u, sec, ctx);
        if (span) {
          // metres of ground across the frame WIDTH -> distance for the current lens
          const half = Math.tan((st.fov * DEG) / 2) * (ctx.aspect || 16 / 9);
          h = (span.at(u, sec, ctx) / 2 / half) * Math.cos(ti);
        }
        const d = h / Math.cos(ti);
        // camera sits "behind" the target relative to the screen-up bearing when tilted
        st.pos.set(c.x - Math.sin(a) * Math.sin(ti) * d, c.y + h, c.z + Math.cos(a) * Math.sin(ti) * d);
        st.up.set(Math.sin(a), ti > 1e-3 ? 1 : 0, -Math.cos(a)).normalize();
      },
    };
  },
};
TYPES.track = TYPES.dolly;
TYPES.overhead = TYPES.topdown;
TYPES.map = TYPES.topdown;
TYPES.locked = TYPES.fixed;

export const RIG_TYPES = Object.keys(TYPES);

const COMMON_KEYS = ['type', 'fov', 'lens', 'fill', 'fillRadius', 'roll', 'compose', 'handheld', 'safety', 'ease', 'shake', 'notes'];
const TYPE_KEYS = {
  orbit: ['target', 'entity', 'lookAt', 'az', 'el', 'dist', 'height', 'azRate', 'relative'],
  chase: ['entity', 'target', 'back', 'up', 'side', 'lookAhead', 'lookUp', 'lag', 'slack', 'bank', 'frame', 'lookAt', 'aim'],
  mount: ['entity', 'pos', 'look', 'lookAt', 'yaw', 'pitch', 'level'],
  flyby: ['target', 'entity', 'pos', 'place', 'lag', 'maxRate', 'height'],
  tripod: ['target', 'entity', 'pos', 'place', 'lag', 'maxRate', 'height'],
  fixed: ['pos', 'target', 'entity'],
  dolly: ['path', 'frame', 'frameMode', 'lookAt', 'lookAhead'],
  crane: ['base', 'entity', 'lookAt', 'target', 'arm', 'swing', 'boom', 'pivot', 'height', 'reach', 'pan', 'tilt', 'relative'],
  topdown: ['target', 'entity', 'height', 'span', 'heading', 'northUp', 'tilt', 'relative'],
};
TYPE_KEYS.track = TYPE_KEYS.dolly; TYPE_KEYS.overhead = TYPE_KEYS.topdown; TYPE_KEYS.map = TYPE_KEYS.topdown; TYPE_KEYS.locked = TYPE_KEYS.fixed;

// ================================================================================================
// compileRig
// ================================================================================================
const _st = { pos: new THREE.Vector3(), target: new THREE.Vector3(), up: new THREE.Vector3(), quat: new THREE.Quaternion(), hasQuat: false, fov: 35, subjectDist: 0 };
const _qr = new THREE.Quaternion(), _ax = new THREE.Vector3(), _sh = {};

/**
 * Compile a rig spec.  env = { dur (shot seconds), resolve(id) -> entity id (cast lookup) }.
 * Returns { type, spec, problems: [strings], ids: [entity ids referenced], eval(ctx, pose) -> pose }.
 * A broken spec never throws: it compiles to something safe and lists its problems.
 */
export function compileRig(spec, env = {}) {
  const problems = [];
  if (!spec || typeof spec !== 'object') { problems.push('missing rig'); spec = { type: 'orbit', target: [0, 0, 0], dist: 2500, el: 25 }; }
  let type = spec.type;
  if (!TYPES[type]) { problems.push(`unknown rig type "${type}" (known: ${RIG_TYPES.join(', ')})`); type = 'orbit'; }
  const known = new Set([...COMMON_KEYS, ...TYPE_KEYS[type]]);
  for (const k of Object.keys(spec)) if (!known.has(k)) problems.push(`unknown ${type} rig field "${k}"`);

  const core = TYPES[type](spec, env, problems);
  const dur = env.dur || 1;
  const fovSpec = spec.fov != null ? spec.fov : null;
  const fov = P(fovSpec, RIG_DEFAULTS.fov, env, 1, problems);
  const lens = spec.lens != null ? P(spec.lens, 40, env, 1, problems) : null;
  const fill = spec.fill != null ? P(spec.fill, 0.5, env, 1, problems) : null;
  const roll = P(spec.roll, 0, env, 1, problems);
  const compose = spec.compose != null ? P(spec.compose, [0, 0], env, 2, problems) : null;
  const easing = spec.ease != null ? easeFn(spec.ease) : null;
  if (spec.ease != null && !easing) problems.push(`unknown easing "${spec.ease}"`);
  let hh = null;
  if (spec.handheld != null && spec.handheld !== false && spec.handheld !== 0) {
    const h = typeof spec.handheld === 'object' ? spec.handheld : { amp: spec.handheld === true ? 1 : +spec.handheld };
    hh = { amp: P(h.amp, 1, env, 1, problems), freq: isNum(h.freq) ? h.freq : RIG_DEFAULTS.handheld.freq, breathe: isNum(h.breathe) ? h.breathe : 1, seed: isNum(h.seed) ? h.seed : null };
  }
  let safety = core.safety, clearance = RIG_DEFAULTS.clearance, solid = true, solidScale = 1, margin = RIG_DEFAULTS.solidMargin;
  if (spec.safety === false) safety = false;
  else if (spec.safety === true) safety = true;
  else if (spec.safety && typeof spec.safety === 'object') {
    safety = true;
    if (isNum(spec.safety.clearance)) clearance = spec.safety.clearance;
    if (spec.safety.solid === false) solid = false;
    if (isNum(spec.safety.solidScale)) solidScale = spec.safety.solidScale;
    if (isNum(spec.safety.margin)) margin = spec.safety.margin;
  }
  const rigShake = isNum(spec.shake) ? spec.shake : 1;

  const anchors = (core.anchors || []).filter(Boolean);
  const ids = [...new Set([...anchors.flatMap((a) => a.ids), ...(core.extraIds || [])])];
  for (const a of anchors) problems.push(...a.problems);
  const solids = [...new Set([core.subject, ...(core.solids || [])].filter(Boolean))];
  const ectx = {};

  return {
    type, spec, problems: [...new Set(problems)], ids, anchors,
    subject: core.subject || null,   // the Anchor the rig frames (null: none) - read by tools (framing / safe-area checks)
    eval(ctx0, pose) {
      // rig-level easing re-times every keyframed parameter of the move
      let ctx = ctx0;
      ctx0.rawU = ctx0.u; ctx0.rawSec = ctx0.sec;
      if (easing) {
        const uc = clamp(ctx0.u, 0, 1), ue = easing(uc) + (ctx0.u - uc);
        ctx = Object.assign(ectx, ctx0); ctx.u = ue; ctx.sec = ue * dur;
      }
      const u = ctx.u, sec = ctx.sec, st = _st;
      st.up.set(0, 1, 0); st.hasQuat = false; st.subjectDist = 0;

      // lens first (topdown `span` needs it)
      let f = lens ? 2 * Math.atan(RIG_DEFAULTS.filmGateHeight / 2 / Math.max(1, lens.at(u, sec, ctx))) / DEG : fov.at(u, sec, ctx);
      st.fov = f;
      core.place(ctx, st);

      // safety: terrain / sea clearance, then the subject's bounding volume
      if (safety) {
        if (solid) for (const a of solids) pushOutOfSolid(a.entity ? a.entity(ctx) : null, ctx.sim, st.pos, margin, solidScale);
        const floor = groundY(ctx.app, st.pos.x, st.pos.z) + clearance;
        if (st.pos.y < floor + 30) st.pos.y = smoothMax(st.pos.y, floor, RIG_DEFAULTS.clearanceSoft);
      }

      if (fill && core.subject) {
        const R = isNum(spec.fillRadius) ? spec.fillRadius : core.subject.radius(ctx);
        const d = st.target.distanceTo(st.pos);
        if (R > 0 && d > 0) f = 2 * Math.atan(R / (d * Math.max(0.02, fill.at(u, sec, ctx)))) / DEG;
      }
      f = clamp(f, RIG_DEFAULTS.fovMin, RIG_DEFAULTS.fovMax);

      const q = pose.quaternion;
      if (st.hasQuat) q.copy(st.quat);
      else { _m4.lookAt(st.pos, st.target, st.up); q.setFromRotationMatrix(_m4); }

      // composition: where the target sits in the frame (x right, y up, -1..1)
      if (compose) {
        const c = compose.at(u, sec, ctx), th = Math.tan((f * DEG) / 2);
        q.multiply(_qr.setFromAxisAngle(_ax.set(0, 1, 0), Math.atan(c[0] * th * (ctx.aspect || 16 / 9))));
        q.multiply(_qr.setFromAxisAngle(_ax.set(1, 0, 0), -Math.atan(c[1] * th)));
      }
      let rollDeg = roll.at(u, sec, ctx);

      pose.position.copy(st.pos);

      // handheld overlay: a function of shot-local documentary seconds (never of frame history)
      const rs = ctx0.sec, seed = (ctx0.seed | 0) % 4096;
      let yawDeg = 0, pitchDeg = 0;
      if (hh) {
        const H = RIG_DEFAULTS.handheld, amp = hh.amp.at(u, sec, ctx), s0 = hh.seed != null ? hh.seed : seed, w = rs * hh.freq;
        const k = amp * Math.pow(clamp(f / 35, 0.08, 2), 0.5);
        yawDeg += k * H.yaw * (wobble(w, s0 + 11) + 0.5 * wobble(w * 2.3 + 4.1, s0 + 12) + 0.2 * wobble(w * 5.9, s0 + 13));
        pitchDeg += k * H.pitch * (wobble(w * 1.1 + 2.7, s0 + 14) + 0.5 * wobble(w * 2.7 + 8.3, s0 + 15) + 0.2 * wobble(w * 6.3, s0 + 16));
        rollDeg += k * H.roll * wobble(w * 0.7 + 5.5, s0 + 17);
        _ax.set(wobble(w * 0.8 + 1.3, s0 + 18), wobble(w * 0.9 + 6.1, s0 + 19) + (H.breathe / H.pos) * hh.breathe * Math.sin(rs * 2 * Math.PI * 0.27), wobble(w * 0.6 + 9.9, s0 + 20));
        pose.position.addScaledVector(_ax.applyQuaternion(q), amp * H.pos);
      }
      // explosion shake (sim time based: slows down with slow motion, fades out in time-lapse)
      const sk = (ctx0.shake != null ? ctx0.shake : 0) * rigShake * clamp(2 - Math.abs(ctx0.scale != null ? ctx0.scale : 1), 0, 1);
      if (sk > 0) {
        const s = explosionShake(ctx0.app, ctx0.sim, pose.position, sk, _sh);
        if (s.amp > 0) {
          yawDeg += s.yaw; pitchDeg += s.pitch; rollDeg += s.roll;
          pose.position.x += s.x; pose.position.y += s.y; pose.position.z += s.z;
        }
        pose.shake = s.amp;
      } else pose.shake = 0;

      if (yawDeg) q.multiply(_qr.setFromAxisAngle(_ax.set(0, 1, 0), yawDeg * DEG));
      if (pitchDeg) q.multiply(_qr.setFromAxisAngle(_ax.set(1, 0, 0), pitchDeg * DEG));
      if (rollDeg) q.multiply(_qr.setFromAxisAngle(_ax.set(0, 0, 1), -rollDeg * DEG));
      q.normalize();

      pose.target.copy(st.target);
      pose.fov = f; pose.roll = rollDeg;
      return pose;
    },
  };
}

/** a fresh pose object for rig.eval. */
export function makePose() {
  return { position: new THREE.Vector3(), quaternion: new THREE.Quaternion(), target: new THREE.Vector3(), fov: RIG_DEFAULTS.fov, roll: 0, shake: 0 };
}
