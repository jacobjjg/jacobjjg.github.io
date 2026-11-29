// Flight: one aircraft's whole sortie as a chain of time segments, every getter a pure function of sim time.
//
// Segment kinds
//   PathSeg    a KnotPath in world coordinates; mode 'air' (attitude from the flight mechanics) or 'ground'
//              (wheels on a runway / taxiway / the water: heading + pitch tracks)
//   AttachSeg  a point (or a local KnotPath) in the frame of a ship entity: 'rigid' (through entity.localToWorld:
//              follows pitch, roll, list) or 'level' (position + heading of the ship only: the landing groove),
//              with an optional blend from level to rigid over the last seconds before touchdown
//   FollowSeg  formation flying: an offset (right, up, back) from a leader in the leader's levelled heading frame
//   TrailSeg   the leader's own path flown `delay` seconds later with a lateral / vertical offset
//
// Renderer-free.  Imports three (maths) and core helpers only.
import * as THREE from 'three';
import { quatFromForward, Track, hashString } from '../../core/math.js';
import { attitudeQuat, vecToHeading } from '../../core/geo.js';
import { G, DEG, clamp, smooth, hdgX, hdgZ, mod360 } from './flightkit_path.js';
import { perfOf, stallSpeed, angleOfAttack } from './perf.js';

// Scratch objects.  Each group is private to one function family so that nested calls never alias:
//   _e*  entity helpers      _at*  AttachSeg      _n*  numeric velocities      _f/_r/_u/_q2  airAttitude
//   _pv/_pa  PathSeg         _fr*  Flight.frameAt
const V = () => new THREE.Vector3();
const _eA = V(), _eB = V(), _eQ = new THREE.Quaternion();
const _atP = V(), _atA = V(), _atV = V(), _atV0 = V(), _atV1 = V(), _atAcc = V();
const _f = V(), _r = V(), _u = V(), _q2 = new THREE.Quaternion();
const _pv = V(), _pa = V();
const _frP = V(), _frV = V(), _frF = V(), _frQ = new THREE.Quaternion();
const _sv = V();
const _X = new THREE.Vector3(1, 0, 0), _Zn = new THREE.Vector3(0, 0, -1), _Y = new THREE.Vector3(0, 1, 0);
const _loc = [0, 0, 0], _loc2 = [0, 0, 0];

// ---- entity frame helpers (ships and anything else with a moving frame) ------------------------------------
/** Heading (deg true) of an entity at time t: state(t).heading if present, else from its quaternion. */
export function entityHeading(e, t) {
  if (e.state) { const s = e.state(t); if (s && Number.isFinite(s.heading)) return s.heading; }
  if (e.getQuaternion) { _eA.set(0, 0, -1).applyQuaternion(e.getQuaternion(t, _eQ)); return vecToHeading(_eA.x, _eA.z); }
  return 0;
}
/** Orientation of an entity (model frame -> world). */
export function entityQuat(e, t, out = new THREE.Quaternion()) {
  if (e.getQuaternion) return e.getQuaternion(t, out);
  return attitudeQuat(entityHeading(e, t), 0, 0, out);
}
/** Model-space point -> world, rigidly (honours pitch / roll / list / sinking when the entity provides localToWorld). */
export function entityPoint(e, t, local, out = new THREE.Vector3()) {
  if (e.localToWorld) return e.localToWorld(t, local, out);
  out.set(local[0], local[1], local[2]).applyQuaternion(entityQuat(e, t, _eQ));
  return out.add(e.getPosition(t, _eB));
}
/** Model-space point -> world using only the entity's position and heading (a levelled, non-pitching frame). */
export function entityPointLevel(e, t, local, out = new THREE.Vector3()) {
  const h = entityHeading(e, t), fx = hdgX(h), fz = hdgZ(h);
  e.getPosition(t, out);
  // local +X = starboard = (-fz, fx); local -Z = forward
  out.x += -fz * local[0] - fx * local[2];
  out.z += fx * local[0] - fz * local[2];
  out.y = local[1]; // level frame rides at the design waterline: sea level
  return out;
}
/** Velocity of an entity (m/s): getVelocity if present, else a central difference. */
export function entityVelocity(e, t, out = new THREE.Vector3()) {
  if (e.getVelocity) return e.getVelocity(t, out);
  e.getPosition(t + 0.5, out); e.getPosition(t - 0.5, _eB);
  return out.sub(_eB);
}
/** World point -> entity model space (inverse of entityPoint for a rigid frame). */
export function entityLocal(e, t, world, out = [0, 0, 0]) {
  e.getPosition(t, _eB);
  _eA.set(world[0] - _eB.x, world[1] - _eB.y, world[2] - _eB.z).applyQuaternion(entityQuat(e, t, _eQ).invert());
  out[0] = _eA.x; out[1] = _eA.y; out[2] = _eA.z;
  return out;
}

// ---- small time tracks ---------------------------------------------------------------------------------------
/** Piecewise-constant value track with sorted insertion. */
export class StepTrack {
  constructor(v0 = null) { this.t = [-Infinity]; this.v = [v0]; this._i = 0; }
  set(t, v) {
    let i = this.t.length;
    while (i > 1 && this.t[i - 1] > t) i--;
    if (this.t[i - 1] === t) { this.v[i - 1] = v; return this; }
    this.t.splice(i, 0, t); this.v.splice(i, 0, v);
    return this;
  }
  at(t) {
    const T = this.t;
    let i = this._i;
    if (i >= T.length) i = T.length - 1;
    if (!(T[i] <= t && (i === T.length - 1 || t < T[i + 1]))) {
      let lo = 0, hi = T.length - 1;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; }
      i = this._i = lo;
    }
    return this.v[i];
  }
  /** remove every entry later than t */
  cut(t) { while (this.t.length > 1 && this.t[this.t.length - 1] > t) { this.t.pop(); this.v.pop(); } this._i = 0; return this; }
  last() { return this.v[this.v.length - 1]; }
}
/** Piecewise-linear scalar track with sorted insertion (gear, smoke, fire, throttle ...). */
export class LinTrack {
  constructor(v0 = 0) { this.t = [-Infinity]; this.v = [v0]; this._i = 0; }
  key(t, v) {
    let i = this.t.length;
    while (i > 1 && this.t[i - 1] > t) i--;
    if (this.t[i - 1] === t) { this.v[i - 1] = v; return this; }
    this.t.splice(i, 0, t); this.v.splice(i, 0, v);
    return this;
  }
  /** ramp from the current value at t0 to v at t1 */
  ramp(t0, t1, v) { const cur = this.at(t0); this.cut(t0); this.key(t0, cur); this.key(Math.max(t1, t0 + 1e-3), v); return this; }
  at(t) {
    const T = this.t, V = this.v, n = T.length;
    if (n === 1 || t >= T[n - 1]) return V[n - 1];
    let i = this._i;
    if (i > n - 2) i = n - 2;
    if (!(T[i] <= t && t < T[i + 1])) {
      let lo = 0, hi = n - 2;
      while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; }
      i = this._i = lo;
    }
    if (i === 0) return V[0];
    return V[i] + (V[i + 1] - V[i]) * ((t - T[i]) / (T[i + 1] - T[i]));
  }
  cut(t) { while (this.t.length > 1 && this.t[this.t.length - 1] > t) { this.t.pop(); this.v.pop(); } this._i = 0; return this; }
  last() { return this.v[this.v.length - 1]; }
}
/** Sorted list of [t0, t1] windows (gun fire). */
export class Windows {
  constructor() { this.w = []; }
  add(t0, t1) { this.w.push([t0, t1]); this.w.sort((a, b) => a[0] - b[0]); return this; }
  has(t) { for (const w of this.w) { if (t < w[0]) return false; if (t <= w[1]) return true; } return false; }
  cut(t) { this.w = this.w.filter((w) => w[0] < t).map((w) => [w[0], Math.min(w[1], t)]); return this; }
}

const numOrTrack = (x, t) => (typeof x === 'number' ? x : x ? x.at(t) : 0);

// ---- attitude of a free-flying aircraft from its velocity and acceleration --------------------------------------
/**
 * Nose along the air-relative velocity, wings banked so that the lift vector carries the specific force
 * (a + g): level coordinated turns bank by atan(v^2 / R g), a pull-out stays wings-level under g, a wing-over
 * rolls toward the turn.  Then the body is pitched up by the angle of attack for the speed and load factor.
 * @param {THREE.Vector3} vel  ground velocity (m/s)     @param {THREE.Vector3} acc  acceleration (m/s^2)
 * @param {object} F  flight (perf, wind, bankMax)
 * @param {object} [res]  optional { bank, n, aoa } filled in (degrees / g) for the checkers
 */
export function airAttitude(vel, acc, F, out = new THREE.Quaternion(), res = null) {
  const wind = F.wind;
  _f.copy(vel);
  if (wind) _f.sub(wind);
  const V = _f.length();
  if (V < 1) { _f.set(0, 0, -1); }
  _f.multiplyScalar(1 / Math.max(V, 1e-6));
  // level right and "level up" (perpendicular to the nose in the vertical plane)
  _r.set(-_f.z, 0, _f.x);
  const rl = _r.length();
  if (rl < 1e-4) _r.set(1, 0, 0); else _r.multiplyScalar(1 / rl);
  _u.crossVectors(_r, _f);
  const sfR = acc.x * _r.x + acc.z * _r.z;                          // lateral specific force
  const sfU = acc.x * _u.x + (acc.y + G) * _u.y + acc.z * _u.z;     // specific force in the vertical plane of the nose
  // With no lateral force the wings stay level even in a push-over (floor on the vertical term); with a strong
  // lateral force the floor relaxes, so a wing-over into a dive rolls past the vertical as it does in life.
  let bank = Math.atan2(sfR, Math.max(sfU, 0.35 * G - 0.8 * Math.abs(sfR)));
  const bmax = F.bankLimit * DEG;
  bank = clamp(bank, -bmax, bmax);
  const n = Math.hypot(sfR, sfU) / G;
  const aoa = angleOfAttack(F.perf, V, n, F.vStallNow || F.perf.vStall);
  if (res) { res.bank = bank / DEG; res.n = n; res.aoa = aoa; res.airspeed = V; }
  quatFromForward(_f, bank, out);
  if (Math.abs(aoa) > 1e-3) out.multiply(_q2.setFromAxisAngle(_X, aoa * DEG));
  return out;
}

// =============================================================================================================
export class PathSeg {
  /**
   * @param {KnotPath} path
   * @param {object} [o] mode: 'air' | 'ground'; heading / pitch: Track (ground mode, degrees); roll / pitchAdd / yawAdd:
   *   Track (deg) of extra body rotations applied after the base attitude (spins, tumbling wreckage)
   */
  constructor(path, o = {}) {
    this.kind = 'path';
    this.path = path;
    this.mode = o.mode || 'air';
    this.heading = o.heading || null;
    this.pitch = o.pitch || null;
    this.extra = o.extra || null;
    this.blendIn = o.blendIn || 0;
  }
  get t0() { return this.path.start; }
  get t1() { return this.path.end; }
  position(t, out) { return this.path.position(t, out); }
  velocity(t, out) { return this.path.velocity(t, out); }
  quaternion(t, out, F, res) {
    const v = this.path.velocity(t, _pv);
    if (this.mode === 'ground') {
      const sp = Math.hypot(v.x, v.z);
      const hdg = this.heading ? this.heading.at(t) : (sp > 0.3 ? vecToHeading(v.x, v.z) : 0);
      const slope = sp > 1 ? Math.atan2(v.y, sp) / DEG : 0;
      attitudeQuat(hdg, numOrTrack(this.pitch, t) + slope, 0, out);
      if (res) { res.bank = 0; res.n = 1; res.aoa = 0; res.airspeed = sp; }
      return out;
    }
    const acc = this.path.acceleration(t, _pa, F.bankLag);
    airAttitude(v, acc, F, out, res);
    const x = this.extra;
    if (x) {
      if (x.yaw) out.multiply(_q2.setFromAxisAngle(_Y, -x.yaw.at(t) * DEG));
      if (x.pitch) out.multiply(_q2.setFromAxisAngle(_X, x.pitch.at(t) * DEG));
      if (x.roll) out.multiply(_q2.setFromAxisAngle(_Zn, x.roll.at(t) * DEG));
    }
    return out;
  }
}

export class AttachSeg {
  /**
   * @param {object} entity  ship entity (getPosition, localToWorld, state ...)
   * @param {object} o  t0, t1, local: [x,y,z] | KnotPath (in model space), frame: 'rigid' | 'level',
   *   rigidFrom: time at which a 'level' frame starts blending into the rigid one (reaching it at t1),
   *   heading: number | Track (deg relative to the bow), pitch: number | Track (deg nose-up)
   */
  constructor(entity, o) {
    this.kind = 'attach';
    this.entity = entity;
    this.t0 = o.t0; this.t1 = o.t1;
    this.local = o.local;
    this.frame = o.frame || 'rigid';
    this.rigidFrom = o.rigidFrom != null ? o.rigidFrom : null;
    this.heading = o.heading || 0;
    this.pitch = o.pitch || 0;
    this.blendIn = o.blendIn || 0;
    this._isPath = !Array.isArray(o.local);
  }
  localAt(t, out = _loc) {
    // (no clamping: a KnotPath continues linearly past its ends, which keeps numeric velocities exact at the joins)
    if (this._isPath) { const p = this.local.position(t, _atP); out[0] = p.x; out[1] = p.y; out[2] = p.z; }
    else { out[0] = this.local[0]; out[1] = this.local[1]; out[2] = this.local[2]; }
    return out;
  }
  position(t, out) {
    const l = this.localAt(t);
    if (this.frame === 'rigid') return entityPoint(this.entity, t, l, out);
    entityPointLevel(this.entity, t, l, out);
    if (this.rigidFrom != null && t > this.rigidFrom) {
      const w = smooth((t - this.rigidFrom) / Math.max(1e-3, this.t1 - this.rigidFrom));
      _loc2[0] = l[0]; _loc2[1] = l[1]; _loc2[2] = l[2];
      out.lerp(entityPoint(this.entity, t, _loc2, _atA), w);
    }
    return out;
  }
  velocity(t, out) {
    // central difference; no shared scratch vectors (leaders may themselves be numeric segments)
    const h = 0.1;
    this.position(t + h, out);
    const x = out.x, y = out.y, z = out.z;
    this.position(t - h, out);
    return out.set((x - out.x) / (2 * h), (y - out.y) / (2 * h), (z - out.z) / (2 * h));
  }
  quaternion(t, out, F, res) {
    if (this.frame === 'rigid') {
      entityQuat(this.entity, t, out);
      out.multiply(attitudeQuat(numOrTrack(this.heading, t), numOrTrack(this.pitch, t), 0, _q2));
      if (res) { res.bank = 0; res.n = 1; res.aoa = 0; res.airspeed = 0; }
      return out;
    }
    // level frame: a free-flying aircraft described relative to the ship -> attitude from the motion
    const h = Math.max(0.25, F.bankLag);
    this.velocity(t, _atV); this.velocity(t - h, _atV0); this.velocity(t + h, _atV1);
    _atAcc.subVectors(_atV1, _atV0).multiplyScalar(1 / (2 * h));
    return airAttitude(_atV, _atAcc, F, out, res);
  }
}

/** Deterministic slow wander of a wingman around his slot (metres, in the leader frame: right, up, back). */
function bob(seed, t, amp, out) {
  const a = (seed & 1023) / 1023 * 6.283, b = ((seed >> 10) & 1023) / 1023 * 6.283, c = ((seed >> 20) & 1023) / 1023 * 6.283;
  out[0] = amp * (0.9 * Math.sin(t * 0.61 + a) + 0.45 * Math.sin(t * 1.37 + b));
  out[1] = amp * (0.6 * Math.sin(t * 0.83 + b) + 0.3 * Math.sin(t * 1.71 + c));
  out[2] = amp * (1.1 * Math.sin(t * 0.47 + c) + 0.5 * Math.sin(t * 1.13 + a));
  return out;
}
const _bob = [0, 0, 0], _slot = [0, 0, 0];

export class FollowSeg {
  /**
   * @param {Flight} leader
   * @param {object} o  t0, t1, slot: [right, up, back] | Track of such arrays, lag (s), bob (m amplitude), seed
   */
  constructor(leader, o) {
    this.kind = 'follow';
    this.leader = leader;
    this.t0 = o.t0; this.t1 = o.t1;
    this.slot = o.slot;
    this._isTrack = !Array.isArray(o.slot);
    this.lag = o.lag || 0;
    this.bob = o.bob != null ? o.bob : 1.2;
    this.seed = o.seed || 1;
    this.blendIn = o.blendIn || 0;
    this.exitDrop = o.exitDrop || 0; this.exitOver = o.exitOver || 10;      // sink (m) below the slot over the last seconds: peel off under the formation
  }
  slotAt(t, out = _slot) {
    if (this._isTrack) return this.slot.at(t, out);
    out[0] = this.slot[0]; out[1] = this.slot[1]; out[2] = this.slot[2];
    return out;
  }
  position(t, out) {
    const tl = t - this.lag;
    const fr = this.leader.frameAt(tl);
    const s = this.slotAt(t), b = bob(this.seed, t, this.bob, _bob);
    const R = s[0] + b[0], B = s[2] + b[2];
    let U = s[1] + b[1];
    if (this.exitDrop) { const u = (t - (this.t1 - this.exitOver)) / this.exitOver; if (u > 0) U -= this.exitDrop * (u >= 1 ? 1 : u * u * (3 - 2 * u)); }
    // right = (-fz, fx), forward = (fx, fz)
    return out.set(fr.x - fr.fz * R - fr.fx * B, fr.y + U, fr.z + fr.fx * R - fr.fz * B);
  }
  velocity(t, out) {
    // central difference; no shared scratch vectors (leaders may themselves be numeric segments)
    const h = 0.1;
    this.position(t + h, out);
    const x = out.x, y = out.y, z = out.z;
    this.position(t - h, out);
    return out.set((x - out.x) / (2 * h), (y - out.y) / (2 * h), (z - out.z) / (2 * h));
  }
  quaternion(t, out, F, res) {
    this.leader.getQuaternion(t - this.lag, out, res);
    // a wingman is never perfectly still on his leader: small independent roll / pitch corrections
    const s = this.seed, w = this.bob / 1.2;
    const roll = w * 2.2 * Math.sin(t * 0.9 + (s & 255)) + w * 1.1 * Math.sin(t * 2.1 + ((s >> 8) & 255));
    const pit = w * 0.6 * Math.sin(t * 0.7 + ((s >> 16) & 255));
    out.multiply(_q2.setFromAxisAngle(_Zn, roll * DEG)).multiply(_q2.setFromAxisAngle(_X, pit * DEG));
    return out;
  }
}

export class TrailSeg {
  /**
   * @param {object} o t0, t1, delay (s), lateral (m, + right of the leader's track), vertical (m), bob, seed.
   *   delay / lateral / vertical may each be a function of t ("same route, own schedule": a delay that grows over time
   *   lets an aircraft drop back along its leader's track - attack streams, staggered arrivals)
   */
  constructor(leader, o) {
    this.kind = 'trail';
    this.leader = leader;
    this.t0 = o.t0; this.t1 = o.t1;
    this.delay = o.delay || 0;
    this.lateral = o.lateral || 0;
    this.vertical = o.vertical || 0;
    this._fd = typeof this.delay === 'function'; this._fl = typeof this.lateral === 'function'; this._fv = typeof this.vertical === 'function';
    this.bob = o.bob != null ? o.bob : 1.0;
    this.seed = o.seed || 1;
    this.blendIn = o.blendIn || 0;
    this.exitDrop = o.exitDrop || 0; this.exitOver = o.exitOver || 10;      // as FollowSeg
  }
  position(t, out) {
    const fr = this.leader.frameAt(t - (this._fd ? this.delay(t) : this.delay));
    const b = bob(this.seed, t, this.bob, _bob);
    const R = (this._fl ? this.lateral(t) : this.lateral) + b[0];
    let U = (this._fv ? this.vertical(t) : this.vertical) + b[1];
    if (this.exitDrop) { const u = (t - (this.t1 - this.exitOver)) / this.exitOver; if (u > 0) U -= this.exitDrop * (u >= 1 ? 1 : u * u * (3 - 2 * u)); }
    return out.set(fr.x - fr.fz * R - fr.fx * b[2], fr.y + U, fr.z + fr.fx * R - fr.fz * b[2]);
  }
  velocity(t, out) {
    // central difference; no shared scratch vectors (leaders may themselves be numeric segments)
    const h = 0.1;
    this.position(t + h, out);
    const x = out.x, y = out.y, z = out.z;
    this.position(t - h, out);
    return out.set((x - out.x) / (2 * h), (y - out.y) / (2 * h), (z - out.z) / (2 * h));
  }
  quaternion(t, out, F, res) { return this.leader.getQuaternion(t - (this._fd ? this.delay(t) : this.delay), out, res); }
}

// =============================================================================================================
const PHASES = ['deck', 'takeoff', 'cruise', 'attack', 'egress', 'landing', 'crashing', 'gone'];
let _stateScratch = null;

export class Flight {
  /**
   * @param {object} m  id, type, side, name, unit, group, wave, role, leader, tail, info, wind (Vector3, shared)
   */
  constructor(m) {
    this.id = m.id;
    this.kind = 'aircraft';
    this.type = m.type;
    this.perf = perfOf(m.type);
    this.side = m.side || this.perf.side;
    this.name = m.name || `${this.perf.name} ${m.tail || m.id}`;
    this.unit = m.unit || null;        // carrier / squadron / base
    this.group = m.group || null;      // plan group id
    this.wave = m.wave != null ? m.wave : null;
    this.role = m.role || null;        // 'torpedo' | 'level_bomber' | 'dive_bomber' | 'fighter' | 'scout' | 'patrol' | ...
    this.leader = m.leader || null;    // id of the formation leader (null for a leader)
    this.tail = m.tail || null;        // tail code, e.g. 'AI-311'
    this.crew = m.crew || null;
    this.info = m.info || {};
    this.radius = Math.max(this.perf.span, this.perf.length) * 0.6;
    this.wind = m.wind || null;
    this.bankLag = this.perf.rollTime;
    this.frameLag = 2.0;               // s: half-width of the chord that gives the formation frame its direction (frameAt)
    this.bankLimit = this.perf.gMax >= 6 ? 118 : Math.min(88, this.perf.bankMax + 10); // aerobatic types may roll past the vertical
    this.vStallNow = this.perf.vStall;
    this.t0 = 0; this.t1 = 0;
    this.segs = [];
    this._si = 0;
    this.fate = null;
    this.events = [];                  // [{ t, type, ... }] sorted by t at build()
    this.lowWindows = [];              // [{ t0, t1, min }] stretches where low flight is intended (checker)
    this.notes = [];                   // build notes (holds inserted, rushed legs ...)
    this.log = [];                     // manoeuvre summaries: [{ type: 'torpedoRun' | 'diveBomb' | ..., tRelease, ... }]
    this.ordnanceIds = [];             // ids of the Ordnance this aircraft released
    // state tracks
    this._phase = new StepTrack('gone');
    this._load = new StepTrack(m.load || null);
    this._gear = new LinTrack(this.perf.gear === 'retract' ? 0 : 1);
    this._smoke = new LinTrack(0);
    this._fire = new LinTrack(0);
    this._throttle = new LinTrack(0.6);
    this._flaps = new LinTrack(0);
    this._hook = new LinTrack(0);
    this._brake = new LinTrack(0);
    this._firing = new Windows();
    this._frame = { t: NaN, x: 0, y: 0, z: 0, fx: 0, fz: -1, heading: 0 };
    this._lastHdg = 0;
    this._state = { phase: 'gone', load: null, gear: 0, smoke: 0, fire: 0, firing: false, throttle: 0, flaps: 0, hook: 0, brake: 0 };
  }

  _find(t) {
    const S = this.segs, n = S.length;
    let i = this._si;
    if (i >= n) i = n - 1;
    if (S[i].t0 <= t && t <= S[i].t1) return S[i];
    if (i + 1 < n && S[i + 1].t0 <= t && t <= S[i + 1].t1) return S[(this._si = i + 1)];
    let lo = 0, hi = n - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (S[mid].t0 <= t) lo = mid; else hi = mid - 1; }
    return S[(this._si = lo)];
  }
  _segIndex(seg) { return this.segs.indexOf(seg); }

  isActive(t) { return t >= this.t0 && t <= this.t1; }

  /** World position at sim time t (clamped to the sortie: before t0 the first point, after t1 the last). */
  getPosition(t, out = new THREE.Vector3()) {
    if (t < this.t0) t = this.t0; else if (t > this.t1) t = this.t1;
    return this._find(t).position(t, out);
  }
  getVelocity(t, out = new THREE.Vector3()) {
    if (t < this.t0 || t > this.t1) return out.set(0, 0, 0);
    return this._find(t).velocity(t, out);
  }
  /** Model orientation (nose -Z, up +Y) at sim time t.  `res` (optional) receives { bank, n, aoa, airspeed }. */
  getQuaternion(t, out = new THREE.Quaternion(), res = null) {
    if (t < this.t0) t = this.t0; else if (t > this.t1) t = this.t1;
    const seg = this._find(t);
    seg.quaternion(t, out, this, res);
    if (seg.blendIn > 0 && t - seg.t0 < seg.blendIn) {
      const i = this._si;
      if (i > 0) {
        const prev = this.segs[i - 1];
        const q0 = _qBlend;
        prev.quaternion(prev.t1, q0, this, null);
        this._si = i;
        out.slerp(q0, 1 - smooth((t - seg.t0) / seg.blendIn));
      }
    }
    return out;
  }
  /**
   * Levelled heading frame used by wingmen: position + unit horizontal direction of travel.
   * The direction is that of the CHORD of the track over +-frameLag seconds (the mean velocity), not the instantaneous
   * tangent: on a straight leg and in a steady turn the two are the same, but where the track's curvature steps (a line
   * meeting an arc, a join between two segments) the chord swings round smoothly.  A wingman's position is this frame
   * plus a rigid offset, so with the tangent a 200 m lateral slot changed speed by 20 m/s in one frame at every such join
   * (a "48 g" step by finite differences); with the chord his position is C1 wherever the leader's is C0.
   * Cached for the last t, so a whole formation costs one evaluation of the leader per frame.
   */
  frameAt(t) {
    const fr = this._frame;
    if (fr.t === t) return fr;
    const t0 = this.t0, t1 = this.t1;
    const tc = t < t0 ? t0 : t > t1 ? t1 : t;
    const seg = this._find(tc);
    // (results are copied to locals at once: nested leaders share the module scratch vectors)
    seg.position(tc, _frP);
    let px = _frP.x, py = _frP.y, pz = _frP.z;
    const w = this.frameLag;
    let fx = 0, fz = 0, sp = 0;
    if (t === tc && tc - w >= t0 && tc + w <= t1) {
      this._find(tc - w).position(tc - w, _frP);
      const ax = _frP.x, az = _frP.z;
      this._find(tc + w).position(tc + w, _frP);
      fx = _frP.x - ax; fz = _frP.z - az;
      sp = Math.hypot(fx, fz) / (2 * w);
    } else {
      // within frameLag of either end of the sortie (or outside it): the track is continued in a straight line at its end
      // velocity, which keeps the chord - and the wingmen - C1 through the ends as well
      this._find(tc).velocity(tc, _frV);
      const vx = _frV.x, vy = _frV.y, vz = _frV.z;
      if (t !== tc) { px += vx * (t - tc); py += vy * (t - tc); pz += vz * (t - tc); }
      let ax, az, bx, bz;
      const ta = t - w, tb = t + w;
      if (ta >= t0 && ta <= t1) { this._find(ta).position(ta, _frP); ax = _frP.x; az = _frP.z; }
      else {
        const te = ta < t0 ? t0 : t1, sg = this._find(te);
        sg.position(te, _frP); ax = _frP.x; az = _frP.z;
        sg.velocity(te, _frV); ax += _frV.x * (ta - te); az += _frV.z * (ta - te);
      }
      if (tb >= t0 && tb <= t1) { this._find(tb).position(tb, _frP); bx = _frP.x; bz = _frP.z; }
      else {
        const te = tb < t0 ? t0 : t1, sg = this._find(te);
        sg.position(te, _frP); bx = _frP.x; bz = _frP.z;
        sg.velocity(te, _frV); bx += _frV.x * (tb - te); bz += _frV.z * (tb - te);
      }
      fx = bx - ax; fz = bz - az;
      sp = Math.hypot(fx, fz) / (2 * w);
    }
    if (sp > 2) { fx /= sp * 2 * w; fz /= sp * 2 * w; }
    else {
      // (almost) standing still: point where the aircraft points
      const q = this._find(tc).quaternion(tc, _frQ, this, null);
      _frF.set(0, 0, -1).applyQuaternion(q);
      const l = Math.hypot(_frF.x, _frF.z) || 1;
      fx = _frF.x / l; fz = _frF.z / l;
    }
    fr.fx = fx; fr.fz = fz; fr.heading = vecToHeading(fx, fz);
    fr.t = t; fr.x = px; fr.y = py; fr.z = pz;
    return fr;
  }
  headingAt(t) { return this.frameAt(t).heading; }
  speedAt(t) { return this.getVelocity(t, _sv).length(); }

  /**
   * Discrete + animated state at sim time t.  Returns a scratch object owned by the flight unless `out` is given.
   * { phase, load, gear 0..1 (1 = down), smoke 0..1, fire 0..1, firing, throttle 0..1, flaps 0..1, hook 0..1, brake 0..1 (dive brakes) }
   */
  state(t, out = this._state) {
    if (t < this.t0 || t > this.t1) {
      out.phase = 'gone'; out.load = t < this.t0 ? this._load.v[0] : this._load.last(); out.gear = this._gear.at(t);
      out.smoke = t > this.t1 ? this._smoke.last() : 0; out.fire = t > this.t1 ? this._fire.last() : 0; out.firing = false;
      out.throttle = 0; out.flaps = 0; out.hook = 0; out.brake = 0;
      return out;
    }
    out.phase = this._phase.at(t);
    out.load = this._load.at(t);
    out.gear = this._gear.at(t);
    out.smoke = this._smoke.at(t);
    out.fire = this._fire.at(t);
    out.firing = this._firing.has(t);
    out.throttle = this._throttle.at(t);
    out.flaps = this._flaps.at(t);
    out.hook = this._hook.at(t);
    out.brake = this._brake.at(t);
    return out;
  }
  phaseAt(t) { return t < this.t0 || t > this.t1 ? 'gone' : this._phase.at(t); }
  /** Segment kind active at t ('path' | 'attach' | 'follow' | 'trail') - diagnostics. */
  segKindAt(t) { const s = this._find(clamp(t, this.t0, this.t1)); return s.kind === 'path' ? s.mode : s.kind; }
  /** Minimum intended clearance (m) at t, or null where normal terrain clearance applies. */
  lowAt(t) { for (const w of this.lowWindows) if (t >= w.t0 && t <= w.t1) return w.min; return null; }
}
const _qBlend = new THREE.Quaternion();
export { PHASES, hashString, Track, mod360 };
