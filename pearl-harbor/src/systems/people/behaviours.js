// People - behaviours: stateless timelines + deterministic generators.  Renderer-free (ARCHITECTURE section 11).
//
// A PERSON is a list of segments  { t0, t1, c (clip id), f0, f1 (frame of the start / end point), x0 y0 z0 -> x1 y1 z1,
// h (heading in the frame, deg), len (m), k (1 linear, 2 falling), arc (m) }  that is continuous by construction (class Tl).
// A GROUP owns people and FRAMES:  frame 0 = global world metres, frame 1 = the group's entity (a ship: model space,
// resolved every frame through entity.localToWorld(t, ...), so figures ride a listing or capsizing deck), frames 2.. =
// the group's own boats.  evalPerson(person, t, group, out) is a pure function of sim time.
import * as THREE from 'three';
import { DEG } from '../../core/geo.js';
import { rng, hashString } from '../../core/math.js';
import { CLIPS, CLIP_LIST, clipId } from './crowd_clips.js';

export const PROPS = ['none', 'cap', 'rifle', 'box', 'instrument', 'oar', 'plank', 'shell', 'stretcher', 'hose', 'mg', 'handset', 'desk'];
export const PROP = Object.fromEntries(PROPS.map((n, i) => [n, i]));
export const HATS = ['none', 'sailor', 'helmet', 'cap', 'flying', 'brim', 'nurse'];
export const HAT = Object.fromEntries(HATS.map((n, i) => [n, i]));
/** dress table: name -> { id, hat (default headgear) }.  Colours live in crowd.js (DRESS_COLORS, same order). */
export const DRESS_LIST = ['navy_whites', 'skivvies', 'dungarees', 'navy_khaki', 'army_khaki', 'marine_khaki', 'band', 'civilian_m', 'civilian_f',
  'jp_deck', 'jp_aircrew', 'nurse', 'dark_uniform', 'officer_whites', 'coveralls', 'pyjamas', 'evening', 'army_helmet'];
const DRESS_HAT = { navy_whites: 'sailor', skivvies: 'none', dungarees: 'sailor', navy_khaki: 'cap', army_khaki: 'cap', marine_khaki: 'brim', band: 'sailor', civilian_m: 'none',
  civilian_f: 'none', jp_deck: 'cap', jp_aircrew: 'flying', nurse: 'nurse', dark_uniform: 'cap', officer_whites: 'cap', coveralls: 'none', pyjamas: 'none', evening: 'none', army_helmet: 'helmet' };
export const DRESS = Object.fromEntries(DRESS_LIST.map((n, i) => [n, { id: i, name: n, hat: HAT[DRESS_HAT[n]] }]));
export function dressOf(name) { const d = DRESS[name]; if (!d) throw new Error(`people: unknown dress "${name}"`); return d; }

const fract = (x) => x - Math.floor(x);
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const sm = (x) => { x = sat(x); return x * x * (3 - 2 * x); };
const XF = 0.35;                 // clip cross-fade (s)
const C_TREAD = clipId('tread'), C_CROUCH = clipId('crouch'), C_PRONE = clipId('prone'), C_SPRINT = clipId('sprint_crouch');
const REACT_STILL = new Set(['idle', 'stand_ease', 'attention', 'salute', 'look_up', 'point_sky', 'wave_cap', 'cheer', 'sit', 'kneel', 'haul', 'push', 'carry_box', 'direct'].map(clipId));
const REACT_MOVE = new Set(['walk', 'run'].map(clipId));

// ---------------------------------------------------------------------------------------------------------------
// frames
// ---------------------------------------------------------------------------------------------------------------
const _o = new THREE.Vector3(), _a = new THREE.Vector3(), _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion();
/** frame record filled from an entity: origin + 3x3 basis + quaternion + heading + flat flag. */
export function makeFrame() { return { ox: 0, oy: 0, oz: 0, m: new Float64Array(9), qx: 0, qy: 0, qz: 0, qw: 1, heading: 0, flat: true, ok: true }; }
export function frameFromEntity(F, e, t) {
  e.localToWorld(t, [0, 0, 0], _o); F.ox = _o.x; F.oy = _o.y; F.oz = _o.z;
  const m = F.m;
  e.localToWorld(t, [1, 0, 0], _a); m[0] = _a.x - _o.x; m[3] = _a.y - _o.y; m[6] = _a.z - _o.z;
  e.localToWorld(t, [0, 1, 0], _a); m[1] = _a.x - _o.x; m[4] = _a.y - _o.y; m[7] = _a.z - _o.z;
  e.localToWorld(t, [0, 0, 1], _a); m[2] = _a.x - _o.x; m[5] = _a.y - _o.y; m[8] = _a.z - _o.z;
  _m4.set(m[0], m[1], m[2], 0, m[3], m[4], m[5], 0, m[6], m[7], m[8], 0, 0, 0, 0, 1);
  _q.setFromRotationMatrix(_m4); F.qx = _q.x; F.qy = _q.y; F.qz = _q.z; F.qw = _q.w;
  F.heading = Math.atan2(-m[2], m[8]) / DEG;      // world heading of the frame's -Z axis
  F.flat = m[4] > 0.9962;                          // deck within 5 deg of level: figures simply yaw with the ship
  return F;
}
/** a boat of a group: track of [t, x, z] knots over water; frame = position on the track, heading along it. */
export function frameFromBoat(F, b, t) {
  const k = b.knots; let i = 0; while (i < k.length - 2 && t > k[i + 1][0]) i++;
  const A = k[i], B = k[Math.min(i + 1, k.length - 1)], u = B[0] > A[0] ? sat((t - A[0]) / (B[0] - A[0])) : 0, e = sm(u) * 0.3 + u * 0.7;
  const x = A[1] + (B[1] - A[1]) * e, z = A[2] + (B[2] - A[2]) * e;
  let dx = B[1] - A[1], dz = B[2] - A[2];
  if (dx * dx + dz * dz < 1e-4) { const P = k[Math.max(0, i - 1)]; dx = A[1] - P[1]; dz = A[2] - P[2]; }
  let h = b.h0 != null && dx * dx + dz * dz < 1e-4 ? b.h0 : Math.atan2(dx, -dz) / DEG;
  // turn smoothly through a knot: blend toward the next leg's heading over the last 12 % of the leg
  if (i + 2 < k.length && u > 0.88) { const N = k[i + 2], h2 = Math.atan2(N[1] - B[1], -(N[2] - B[2])) / DEG; let d = ((h2 - h + 540) % 360) - 180; h += d * sm((u - 0.88) / 0.12) * 0.5; }
  else if (i > 0 && u < 0.12) { const P = k[i - 1], h0 = Math.atan2(A[1] - P[1], -(A[2] - P[2])) / DEG; let d = ((h0 - h + 540) % 360) - 180; h += d * (1 - sm(u / 0.12)) * 0.5; }
  const moving = t >= k[0][0] && t <= k[k.length - 1][0] && u > 0 && u < 1;
  F.ox = x; F.oz = z; F.oy = 0.04 * Math.sin(t * 1.3 + b.seed * 9) + (moving ? 0.03 * Math.sin(t * 4.1) : 0);
  const c = Math.cos(h * DEG), s = Math.sin(h * DEG), m = F.m;
  m[0] = c; m[1] = 0; m[2] = -s; m[3] = 0; m[4] = 1; m[5] = 0; m[6] = s; m[7] = 0; m[8] = c;
  F.qx = 0; F.qy = Math.sin(-h * DEG / 2); F.qz = 0; F.qw = Math.cos(-h * DEG / 2); F.heading = h; F.flat = true; F.moving = moving;
  return F;
}

export class Group {
  constructor(o) {
    this.id = o.id; this.kind = o.kind || 'ambient'; this.entityId = o.entityId || null; this.entity = o.entity || null;
    this.t0 = o.t0; this.t1 = o.t1; this.radius = o.radius || 60; this.center = o.center || null; this.local = o.local || null;
    this.people = []; this.boats = []; this.cars = []; this.events = []; this.frames = [null, makeFrame()]; this.built = false; this.buildFn = o.build || null;
    this.priority = o.priority || 0; this.posts = o.posts || null; this.isActiveFn = o.isActive || null; this.note = o.note || '';
  }
  /** world position of the group's centre at t. */
  getCenter(t, out = new THREE.Vector3()) {
    if (this.entity) return this.entity.localToWorld(t, this.local || [0, 6, 0], out);
    return out.set(this.center[0], this.center[1], this.center[2]);
  }
  isActive(t) { return t >= this.t0 && t <= this.t1 && (!this.isActiveFn || this.isActiveFn(t)) && (!this.entity || !this.entity.isActive || this.entity.isActive(t)); }
  /**
   * refresh the frames for sim time t (call once per frame before evalPerson).  tv = app.time.visual: idle / working LOOPS run
   * on it, so that a time-lapse does not make men fidget at 60 x speed; everything that moves a man or happens once (travel
   * clips, one-shots, which clip plays) stays a function of sim time.
   */
  prepare(t, tv) {
    TV = tv != null ? tv : null;
    if (this.entity) frameFromEntity(this.frames[1], this.entity, t);
    for (let i = 0; i < this.boats.length; i++) frameFromBoat(this.frames[2 + i], this.boats[i], t);
    this._act = null;
    if (this.events.length) { const ev = this.events; for (let i = 0; i < ev.length; i++) { const e = ev[i]; if (t >= e.t && t < e.t + e.dur + 1.6) (this._act || (this._act = [])).push(e); } }
  }
  addBoat(o) { // o: { knots: [[t, x, z]..], length, kind: 'launch' | 'whaleboat', h0 }
    const b = { knots: o.knots, length: o.length || 12, kind: o.kind || 'launch', h0: o.h0, seed: (this.boats.length * 0.37 + hashString(this.id) / 4294967296) % 1 };
    this.boats.push(b); this.frames.push(makeFrame());
    return 1 + this.boats.length;       // frame index
  }
}

// ---------------------------------------------------------------------------------------------------------------
// evaluation
// ---------------------------------------------------------------------------------------------------------------
let TV = null;          // visual ("ambient") clock for loop clips; null = sim time (node checks, callers that do not pass one)
function phaseOf(c, s, t, seed, u) {
  switch (c.kindId) {
    case 0: return fract(seed + (TV != null ? TV : t) / c.period);
    case 1: return fract(seed + (s.len * u) / c.stride);
    case 2: return c.fit ? u : Math.min(1, (t - s.t0) / c.dur);
    case 3: { const d = t - s.t0, r = s.t1 - t; if (d < c.tin) return 0.25 * d / c.tin; if (r < c.tin) return 1 - 0.25 * r / c.tin; return 0.25 + 0.5 * fract((d - c.tin) / c.period); }
    default: return fract(seed * 7.31);
  }
}
/** evaluation result (reused). */
export function makeOut() { return { x: 0, y: 0, z: 0, qx: 0, qy: 0, qz: 0, qw: 1, cA: 0, pA: 0, cB: 0, pB: 0, blend: 0, hat: 0, prop: 0, oil: 0, water: 0, seg: null, frame: null, lx: 0, ly: 0, up: true }; }

/**
 * Evaluate a person at sim time t.  group.prepare(t) must have been called.  Returns false when the person does not
 * exist at t (before the first / after the last segment).
 */
export function evalPerson(p, t, G, O) {
  const segs = p.segs, n = segs.length;
  let i = p.cur < n ? p.cur : 0, s = segs[i];
  if (t < s.t0 || t >= s.t1) {
    if (t < segs[0].t0 || t >= segs[n - 1].t1) return false;
    let lo = 0, hi = n - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (segs[m].t0 <= t) lo = m; else hi = m - 1; }
    i = lo; s = segs[i]; p.cur = i;
    if (t >= s.t1) return false;
  }
  const u = (t - s.t0) / (s.t1 - s.t0);
  let x, y, z, h = s.h, F = null, up = true;
  const clip = CLIP_LIST[s.c];
  if (s.f0 === s.f1) {
    const lx = s.x0 + (s.x1 - s.x0) * u, lz = s.z0 + (s.z1 - s.z0) * u;
    let ly = s.k === 2 ? s.y0 + (s.y1 - s.y0) * u * u : s.y0 + (s.y1 - s.y0) * u;
    if (s.arc) ly += s.arc * 4 * u * (1 - u);
    O.lx = lx; O.ly = ly;
    if (s.f0 === 0) { x = lx; z = lz; y = s.g === 1 ? Math.max(0, G.H.at(lx, lz)) + s.g0 + (s.g1 - s.g0) * u : s.g === 2 ? Math.max(ly, G.H.at(lx, lz) + 0.02) : ly; }
    else {
      F = G.frames[s.f0]; const m = F.m;
      x = F.ox + m[0] * lx + m[1] * ly + m[2] * lz; y = F.oy + m[3] * lx + m[4] * ly + m[5] * lz; z = F.oz + m[6] * lx + m[7] * ly + m[8] * lz;
    }
  } else {
    let ax = s.x0, ay = s.y0, az = s.z0, bx = s.x1, by = s.y1, bz = s.z1;
    if (s.f0 !== 0) { const A = G.frames[s.f0], m = A.m; ax = A.ox + m[0] * s.x0 + m[1] * s.y0 + m[2] * s.z0; ay = A.oy + m[3] * s.x0 + m[4] * s.y0 + m[5] * s.z0; az = A.oz + m[6] * s.x0 + m[7] * s.y0 + m[8] * s.z0; }
    if (s.f1 !== 0) { const B = G.frames[s.f1], m = B.m; bx = B.ox + m[0] * s.x1 + m[1] * s.y1 + m[2] * s.z1; by = B.oy + m[3] * s.x1 + m[4] * s.y1 + m[5] * s.z1; bz = B.oz + m[6] * s.x1 + m[7] * s.y1 + m[8] * s.z1; }
    x = ax + (bx - ax) * u; z = az + (bz - az) * u;
    y = (s.k === 2 ? ay + (by - ay) * u * u : ay + (by - ay) * u) + (s.arc ? s.arc * 4 * u * (1 - u) : 0);
    if (s.h !== s.h) { const dx = bx - ax, dz = bz - az; h = dx * dx + dz * dz > 1e-4 ? Math.atan2(dx, -dz) / DEG : 0; }
  }
  let cA = s.c, cl = clip;
  // a deck that has gone under: the man floats off
  if (F && y < -0.3 && !clip.water && G.entity) { cA = C_TREAD; cl = CLIP_LIST[cA]; y = 0; F = null; h = (h || 0) + (G.frames[1].heading || 0); }
  let pA = phaseOf(cl, s, t, p.seed, u), cB = cA, pB = pA, blend = 0;
  const d = t - s.t0;
  if (i > 0 && d < XF && cA === s.c) { const sp = segs[i - 1]; if (sp.c !== s.c && sp.t1 === s.t0) { cB = sp.c; pB = phaseOf(CLIP_LIST[cB], sp, t, p.seed, 1); blend = 1 - sm(d / XF); } }
  // duck / scatter near an impact or a strafing run (short hashed delay)
  const act = G._act;
  if (act && !p.steady && blend === 0) {
    for (let k = 0; k < act.length; k++) {
      const e = act[k], dx = x - e.x, dz = z - e.z;
      if (dx * dx + dz * dz > e.r * e.r) continue;
      const te = e.t + 0.25 + 0.9 * fract(p.seed * 13.7 + k * 0.31), w = Math.min(sat((t - te) / 0.3), sat((te + e.dur * (0.6 + 0.4 * fract(p.seed * 5.3)) - t) / 0.6));
      if (w <= 0) continue;
      let r = -1;
      if (REACT_STILL.has(cA)) r = fract(p.seed * 3.1) < 0.55 ? C_CROUCH : C_PRONE; else if (REACT_MOVE.has(cA)) r = C_SPRINT;
      if (r < 0) break;
      cB = cA; pB = pA; cA = r; cl = CLIP_LIST[r]; pA = phaseOf(cl, s, t, p.seed, u); blend = 1 - sm(w);
      break;
    }
  }
  // orientation
  const upright = cl.upright >= 0.5;
  if (!F) { const a = -h * DEG / 2; O.qx = 0; O.qy = Math.sin(a); O.qz = 0; O.qw = Math.cos(a); }
  else if (F.flat) { const a = -(h + F.heading) * DEG / 2; O.qx = 0; O.qy = Math.sin(a); O.qz = 0; O.qw = Math.cos(a); }
  else if (upright) {
    const fx = Math.sin(h * DEG), fz = -Math.cos(h * DEG), m = F.m, wx = m[0] * fx + m[2] * fz, wz = m[6] * fx + m[8] * fz;
    const a = -Math.atan2(wx, -wz) / 2; O.qx = 0; O.qy = Math.sin(a); O.qz = 0; O.qw = Math.cos(a);
  } else {
    const a = -h * DEG / 2, sy = Math.sin(a), cy = Math.cos(a);          // F.q * yaw
    O.qx = F.qx * cy - F.qz * sy; O.qy = F.qy * cy + F.qw * sy; O.qz = F.qz * cy + F.qx * sy; O.qw = F.qw * cy - F.qy * sy;
  }
  O.frame = s.f0 === s.f1 ? F : null; O.up = upright;
  O.x = x; O.y = y; O.z = z; O.cA = cA; O.pA = pA; O.cB = cB; O.pB = pB; O.blend = blend; O.seg = s; O.water = cl.water;
  O.hat = cl.hatOff || t >= p.hatOffT ? 0 : (p.helmetT != null && t >= p.helmetT ? HAT.helmet : p.hat);
  O.prop = s.prop >= 0 ? s.prop : p.prop >= 0 ? p.prop : (cl.prop ? PROP[cl.prop] : 0);
  O.oil = t >= p.oilT ? p.oil : 0;
  return true;
}

// ---------------------------------------------------------------------------------------------------------------
// timeline builder
// ---------------------------------------------------------------------------------------------------------------
/** Timeline of one person; every call appends a segment that starts where and when the previous one ended. */
export class Tl {
  constructor(G, o) {
    const d = typeof o.dress === 'string' ? dressOf(o.dress) : o.dress || DRESS.navy_whites;
    this.G = G;
    this.p = { segs: [], dress: d.id, hat: o.hat != null ? (typeof o.hat === 'string' ? HAT[o.hat] : o.hat) : d.hat, prop: o.prop != null ? (typeof o.prop === 'string' ? PROP[o.prop] : o.prop) : -1,
      seed: o.seed != null ? o.seed : 0.5, scale: o.scale || 1, skin: o.skin != null ? o.skin : 0.3, v: o.v != null ? o.v : 0.5, oilT: Infinity, oil: 0, hatOffT: Infinity, steady: !!o.steady, cur: 0, name: o.name || null, role: o.role || null };
    this.t = o.t; this.f = o.frame | 0; this.x = o.pos[0]; this.y = o.pos[1]; this.z = o.pos[2]; this.face = o.face || 0;
    G.people.push(this.p);
  }
  _seg(clip, t1, f1, x1, y1, z1, len, o) {
    const c = clipId(clip), s = { t0: this.t, t1, c, f0: this.f, f1, x0: this.x, y0: this.y, z0: this.z, x1, y1, z1, h: this.face, len: len || 0, k: o && o.fall ? 2 : 1, arc: (o && o.arc) || 0, prop: o && o.prop != null ? (typeof o.prop === 'string' ? PROP[o.prop] : o.prop) : -1, g: 0, g0: 0, g1: 0 };
    // a walk / run across open ground follows the terrain between its end points (feet neither sink into a rise nor float over a
    // dip): evalPerson adds the end points' clearance above the ground, interpolated, to the ground height under the man
    const H = this.G.H;
    if (H && f1 === 0 && this.f === 0 && s.k === 1 && !s.arc && (x1 - this.x) * (x1 - this.x) + (z1 - this.z) * (z1 - this.z) > 1) {
      const g0 = this.y - Math.max(0, H.at(this.x, this.z)), g1 = y1 - Math.max(0, H.at(x1, z1));
      if (Math.abs(g0) < 0.45 && Math.abs(g1) < 0.45) { s.g = 1; s.g0 = g0; s.g1 = g1; } else if (!CLIPS[clip].water) s.g = 2;   // wading out of the water / onto a step: never below the ground
    }
    if (f1 === this.f) { const dx = x1 - this.x, dz = z1 - this.z; if (dx * dx + dz * dz > 0.0025 && !(o && o.keepFace)) { s.h = Math.atan2(dx, -dz) / DEG; this.face = s.h; } }
    else { s.h = NaN; }
    this.p.segs.push(s); this.t = t1; this.f = f1; this.x = x1; this.y = y1; this.z = z1;
    return s;
  }
  /** stay here with a clip until absolute time `until`. */
  hold(clip, until, face, o) { if (!(until > this.t + 1e-3)) return this; if (face != null) this.face = face; this._seg(clip, until, this.f, this.x, this.y, this.z, 0, o); return this; }
  wait(clip, dur, face, o) { return this.hold(clip, this.t + dur, face, o); }
  /** move to `to` ([x,y,z] in frame o.frame, default the current one). o: speed | dur | until, frame, fall, arc, len, keepFace, prop */
  go(clip, to, o = {}) {
    const f1 = o.frame != null ? o.frame : this.f;
    const len = f1 === this.f ? Math.hypot(to[0] - this.x, to[1] - this.y, to[2] - this.z) : (o.len != null ? o.len : 3);
    const sp = o.speed || CLIPS[clip].speed || 1.4;
    const t1 = o.until != null ? Math.max(o.until, this.t + 0.05) : this.t + Math.max(0.25, o.dur != null ? o.dur : len / sp);
    const s = this._seg(clip, t1, f1, to[0], to[1], to[2], len, o);
    if (f1 !== s.f0 && o.face != null) { s.h = o.face; this.face = o.face; } else if (f1 !== s.f0) this.face = 0;
    return this;
  }
  path(clip, pts, o) { for (const q of pts) this.go(clip, q, o); return this; }
  oilAt(t, amount = 0.85) { this.p.oilT = t; this.p.oil = amount; return this; }
  get pos() { return [this.x, this.y, this.z]; }
}

// ---------------------------------------------------------------------------------------------------------------
// decks
// ---------------------------------------------------------------------------------------------------------------
const deckCache = new WeakMap();
/** Walkable-deck helper for an entity (ship).  Uses anchors.decks when present, else a plane at 6 m. */
export function deckOf(e) {
  const an = e.anchors || {};
  if (an.decks && deckCache.has(an.decks)) return deckCache.get(an.decks);
  const L = e.length || 100, B = e.beam || L * 0.12;
  let all = (an.decks || []).filter((r) => r.xMax - r.xMin > 0.9 && r.zMax - r.zMin > 0.9), rects;
  const area = (r) => (r.xMax - r.xMin) * (r.zMax - r.zMin);
  const fd = an.flightDeck;
  if (fd) rects = all.filter((r) => Math.abs(r.y - fd.y) < 0.8);
  else if (all.length) {
    const big = all.filter((r) => area(r) >= 20).sort((a, b) => a.y - b.y), base = (big[0] || all[0]).y;
    rects = all.filter((r) => r.y <= base + 3.1);
  }
  if (!rects || !rects.length) rects = [{ y: 6, xMin: -B * 0.4, xMax: B * 0.4, zMin: -L * 0.42, zMax: L * 0.42 }];
  let tot = 0, zMin = 1e9, zMax = -1e9, ySum = 0;
  const cum = rects.map((r) => { const a = Math.max(0.01, (r.xMax - r.xMin - 0.7) * (r.zMax - r.zMin - 0.7)); tot += a; ySum += r.y * a; zMin = Math.min(zMin, r.zMin); zMax = Math.max(zMax, r.zMax); return tot; });
  const D = {
    rects, all: all.length ? all : rects, L, B, zMin, zMax, mainY: ySum / tot, carrier: !!fd,
    /** deck height under (x, z); hint = preferred level */
    yAt(x, z, hint) {
      let best = null, bd = 1e9;
      const src = hint != null ? D.all : rects;
      for (const r of src) {
        const ex = Math.max(r.xMin - x, 0, x - r.xMax), ez = Math.max(r.zMin - z, 0, z - r.zMax), d = Math.hypot(ex, ez) * 3 + (hint != null ? Math.abs(r.y - hint) : 0);
        if (d < bd) { bd = d; best = r; }
      }
      return best ? best.y : D.mainY;
    },
    /** |x| of the deck edge on a side (+1 starboard) at z */
    edgeX(z, side) {
      let m = 0;
      for (const r of rects) if (z >= r.zMin - 1 && z <= r.zMax + 1) m = Math.max(m, side > 0 ? r.xMax : -r.xMin);
      return m > 0.5 ? m : B * 0.3;
    },
    /** nearest point on the deck to (x, z) */
    clamp(x, z, mg = 0.5) {
      let best = null, bd = 1e9;
      for (const r of rects) { const cx = Math.max(r.xMin + mg, Math.min(r.xMax - mg, x)), cz = Math.max(r.zMin + mg, Math.min(r.zMax - mg, z)), d = Math.hypot(cx - x, cz - z); if (d < bd) { bd = d; best = [cx, r.y, cz]; } }
      return best;
    },
    /** the deck rectangle (any level) a point belongs to: nearest in plan, then in height */
    rectOf(p) {
      let best = null, bd = 1e9;
      for (const r of D.all) { const ex = Math.max(r.xMin - p[0], 0, p[0] - r.xMax), ez = Math.max(r.zMin - p[2], 0, p[2] - r.zMax), d = Math.hypot(ex, ez) * 3 + Math.abs(r.y - p[1]); if (d < bd) { bd = d; best = r; } }
      return best;
    },
    /** snap a point onto the deck or platform of its level, mg metres inside the edge: nobody stands in the air beside a platform or in a bulkhead */
    snap(p, mg = 0.4) {
      if (p[1] < D.mainY - 4) return p.slice();
      const r = D.rectOf(p), mx = Math.min(mg, (r.xMax - r.xMin) / 2), mz = Math.min(mg, (r.zMax - r.zMin) / 2);
      return [Math.max(r.xMin + mx, Math.min(r.xMax - mx, p[0])), r.y, Math.max(r.zMin + mz, Math.min(r.zMax - mz, p[2]))];
    },
    contains(x, z, tol = 0.6) { for (const r of rects) if (x >= r.xMin - tol && x <= r.xMax + tol && z >= r.zMin - tol && z <= r.zMax + tol) return true; return false; },
    /** random point on deck: o { z0, z1 (limits), side (+1 / -1 half), margin } */
    sample(rnd, o = {}) {
      for (let tries = 0; tries < 30; tries++) {
        const a = rnd() * tot; let i = 0; while (cum[i] < a) i++;
        const r = rects[i], mg = o.margin != null ? o.margin : 0.45;
        const x = r.xMin + mg + rnd() * Math.max(0.01, r.xMax - r.xMin - 2 * mg), z = r.zMin + mg + rnd() * Math.max(0.01, r.zMax - r.zMin - 2 * mg);
        if (o.z0 != null && z < o.z0) continue; if (o.z1 != null && z > o.z1) continue;
        if (o.side && x * o.side < 0) continue;
        return [x, r.y, z];
      }
      const z = Math.max(zMin + 2, Math.min(zMax - 2, o.z0 != null ? (o.z0 + (o.z1 != null ? o.z1 : o.z0)) / 2 : 0)), x = (o.side || 0) * D.edgeX(z, o.side || 1) * 0.5;
      return [x, D.yAt(x, z), z];
    },
    /** way points from a to b along the rail (keeps runners out of turrets and deckhouses) */
    route(a, b) {
      if (Math.abs(a[2] - b[2]) < 9) return [b];
      const side = Math.abs(a[0]) > 1 ? Math.sign(a[0]) : (Math.abs(b[0]) > 1 ? Math.sign(b[0]) : 1), pts = [];
      const n = Math.max(1, Math.round(Math.abs(b[2] - a[2]) / 14));
      for (let i = 0; i <= n; i++) { const z = a[2] + (b[2] - a[2]) * (i / n), x = side * Math.max(0.6, D.edgeX(z, side) - 1.3); pts.push([x, D.yAt(x, z), z]); }
      pts.push(b);
      return pts;
    },
    /** named spots: fantail, quarterdeck, forecastle, midships, bow, bridge */
    spot(name, dx = 0, dz = 0) {
      const zs = { fantail: zMax - Math.min(14, L * 0.07), quarterdeck: zMax - L * 0.17, forecastle: zMin + L * 0.14, bow: zMin + 5, midships: 0, gangway: L * 0.18 }[name];
      if (name === 'bridge' && an.bridge) return [an.bridge[0] + dx, D.yAt(an.bridge[0], an.bridge[2], an.bridge[1] - 1.5), an.bridge[2] + dz];
      const z = (zs != null ? zs : 0) + dz, x = dx;
      return [x, D.yAt(x, z), z];
    },
  };
  if (an.decks) deckCache.set(an.decks, D);
  return D;
}

/** A static stand-in "ship" (used when the ships system is absent): deck plane at 6 m at a fixed pose. */
export function staticDeckEntity(o) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -(o.headingDeg || 0) * DEG), p = new THREE.Vector3(o.x, 0, o.z);
  const L = o.length || 150, B = o.beam || 20;
  return { id: o.id, kind: 'ship', standIn: true, length: L, beam: B, draught: 8, anchors: { decks: [{ y: o.deckY || 6, xMin: -B * 0.4, xMax: B * 0.4, zMin: -L * 0.42, zMax: L * 0.42 }], aa: [] },
    getPosition: (t, out = new THREE.Vector3()) => out.copy(p), isActive: () => true,
    state: () => ({ heading: o.headingDeg || 0, speed: 0, list: 0, trim: 0, sink: 0, capsized: 0, afloat: true, underway: false }),
    localToWorld: (t, l, out = new THREE.Vector3()) => out.set(l[0], l[1], l[2]).applyQuaternion(q).add(p) };
}

// ---------------------------------------------------------------------------------------------------------------
// build context + generators
// ---------------------------------------------------------------------------------------------------------------
const WALKS = ['walk'];
/**
 * Build context of a group: C.man(o) -> Tl, C.rnd, C.ground(x, z), C.deck, C.E.
 * app needs: height.at / isWater.  `paved(x, z)` (optional) says whether a point is on an apron / runway (+0.2 m decal).
 */
export function makeCtx(app, G, extra = {}) {
  const rnd = rng(hashString('ppl:' + G.id));
  const H = app.height, paved = extra.paved || null, blocked = extra.blocked || null;
  // paved surfaces: +0.21 m clears the installations system's draped apron / runway decals; when the terrain paints the 1941
  // aprons itself (its default since the ground round, decals hidden) the feet stand on the terrain surface (+0.03 m)
  const pavedLift = extra.pavedLift != null ? extra.pavedLift : 0.21;
  if (H && !G.H) G.H = H;
  const C = {
    app, G, E: G.entity, deck: G.entity ? deckOf(G.entity) : null, rnd, paved, blocked,
    ground(x, z) { return (H ? Math.max(0, H.at(x, z)) : 0) + (paved && paved(x, z) ? pavedLift : 0.03); },
    isWater(x, z) { return H ? H.isWater(x, z) || H.at(x, z) < 0.05 : false; },
    /** a land point near (x, z): the point itself, else the nearest dry spot on a spiral (<= rMax) */
    land(x, z, rMax = 400) {
      const ok = (px, pz) => !C.isWater(px, pz) && !(blocked && blocked(px, pz));
      if (ok(x, z)) return [x, C.ground(x, z), z];
      for (let r = 6; r <= rMax; r += 6) for (let k = 0; k < 16; k++) { const a = (k / 16) * Math.PI * 2 + r * 0.37, px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r; if (ok(px, pz)) return [px, C.ground(px, pz), pz]; }
      return [x, C.ground(x, z), z];
    },
    /** world point [x, z] -> [x, y, z] on the ground */
    w(x, z) { return [x, C.ground(x, z), z]; },
    /** new person. o: { t, pos, frame, dress, hat, prop, face, steady, name } */
    man(o) {
      const seed = rnd();
      return new Tl(G, { seed, scale: 0.94 + 0.1 * rnd(), skin: rnd(), v: rnd(), ...o });
    },
    /** pick from a weighted table [[value, weight], ...] */
    pick(tab) { let tot = 0; for (const e of tab) tot += e[1]; let a = rnd() * tot; for (const e of tab) { a -= e[1]; if (a <= 0) return e[0]; } return tab[tab.length - 1][0]; },
  };
  return C;
}

const fwdOf = (h) => [Math.sin(h * DEG), -Math.cos(h * DEG)];
const rightOf = (h) => [Math.cos(h * DEG), Math.sin(h * DEG)];

/** Ranks of men: o { frame, origin [x,y,z], face, rows, cols, dx, dz, t, dress, hat, prop, clip, until, steady, jitter } -> Tl[] */
export function formation(C, o) {
  const f = fwdOf(o.face || 0), r = rightOf(o.face || 0), out = [], dx = o.dx || 0.9, dz = o.dz || 1.1, n = o.n != null ? o.n : o.rows * o.cols, j = o.jitter || 0;
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / o.cols), col = i % o.cols, cx = (col - (Math.min(o.cols, n - row * o.cols) - 1) / 2) * dx + (C.rnd() - 0.5) * j, cz = row * dz + (C.rnd() - 0.5) * j;
    const x = o.origin[0] + r[0] * cx - f[0] * cz, z = o.origin[2] + r[1] * cx - f[1] * cz;
    let pos = [x, (o.frame | 0) === 0 ? C.ground(x, z) : (C.deck && o.frame === 1 ? C.deck.yAt(x, z, o.origin[1]) : o.origin[1]), z];
    if (o.frame === 1 && C.deck && !C.deck.contains(x, z, -0.2)) pos = C.deck.clamp(x, z, 0.6);     // a rank that meets a turret or a catapult closes round it
    const tl = C.man({ t: o.t, pos, frame: o.frame | 0, dress: o.dress, hat: o.hat, prop: o.prop, face: o.face || 0, steady: o.steady });
    if (o.clip && o.until != null) tl.hold(o.clip, o.until, o.face || 0);
    out.push(tl);
  }
  return out;
}

/** Men dotted about: o { n, frame, at(i) -> [x,y,z] | circle {c:[x,z], r} | deck opts, t, dress (name | weighted table), clips (weighted table), until } -> Tl[] */
export function scatter(C, o) {
  const out = [];
  for (let i = 0; i < o.n; i++) {
    let pos;
    if (o.at) pos = o.at(i);
    else if (o.circle) { const a = C.rnd() * Math.PI * 2, r = Math.sqrt(C.rnd()) * o.circle.r; pos = C.land(o.circle.c[0] + Math.cos(a) * r, o.circle.c[1] + Math.sin(a) * r, 60); }
    else pos = C.deck.sample(C.rnd, o.deck || {});
    const dress = typeof o.dress === 'string' || !o.dress ? o.dress : C.pick(o.dress);
    const tl = C.man({ t: o.t, pos, frame: o.frame != null ? o.frame : (o.circle ? 0 : 1), dress, hat: o.hat, prop: o.prop, face: o.face != null ? o.face : C.rnd() * 360, steady: o.steady });
    if (o.clips && o.until != null) tl.hold(C.pick(o.clips), o.until);
    out.push(tl);
  }
  return out;
}

/** Wander between random nearby points until `until`.  next() -> [x,y,z] in the timeline's frame. */
export function walkAbout(C, tl, until, next, o = {}) {
  let guard = 0;
  while (tl.t < until - 4 && guard++ < 40) {
    const to = next(tl), d = Math.hypot(to[0] - tl.x, to[2] - tl.z);
    if (d > 0.5 && tl.t + d / 1.35 < until) tl.go('walk', to, { speed: 1.25 + 0.2 * C.rnd() });
    tl.hold(C.pick(o.rest || [['idle', 3], ['stand_ease', 1]]), Math.min(until, tl.t + 6 + C.rnd() * (o.pause || 30)));
  }
  return tl.hold('idle', until);
}

/** Stop and look at the sky from t (hashed delay) until `until`. */
export function crowdLookUp(C, tls, t, until, face) {
  for (const tl of tls) {
    const t1 = t + C.rnd() * 6;
    tl.hold('idle', t1);
    const tp = Math.min(until, tl.t + 4 + C.rnd() * 14);
    if (C.rnd() < 0.3) tl.hold('point_sky', tp, face); else tl.hold('look_up', tp, face);
    tl.hold(C.rnd() < 0.5 ? 'look_up' : 'point_sky', until, face);
  }
  return tls;
}

/** run along the deck (rail route) to a deck point */
export function runOnDeck(C, tl, to, clip = 'run', o) { for (const q of C.deck.route(tl.pos, to)) tl.go(clip, q, o); return tl; }

/**
 * Band + colour guard on a ship's fantail (or anywhere): o { frame, origin, face, n, cols, t, until, guard (n), dress, steady }
 * Bandsmen play from o.playFrom to o.until, the colour guard stands at attention and salutes.  -> { band: Tl[], guard: Tl[] }
 */
export function band(C, o) {
  const cols = o.cols || Math.ceil(Math.sqrt(o.n * 1.6)), rows = Math.ceil(o.n / cols);
  const bandTl = formation(C, { ...o, rows, cols, dx: 1.0, dz: 1.25, dress: o.dress || 'band', prop: 'instrument', clip: null });
  for (const tl of bandTl) { tl.hold('attention', Math.min(o.until, o.playFrom != null ? o.playFrom : o.t + 5), o.face); tl.hold('play', o.until, o.face); }
  const f = fwdOf(o.face || 0), r = rightOf(o.face || 0), guard = [];
  if (o.guard) {
    const go = [o.origin[0] + f[0] * 4.5 + r[0] * (o.guardSide || 0), o.origin[1], o.origin[2] + f[1] * 4.5 + r[1] * (o.guardSide || 0)];
    for (const tl of formation(C, { ...o, origin: go, n: o.guard, rows: 1, cols: o.guard, dx: 0.95, dress: o.guardDress || 'marine_khaki', prop: o.guardProp || 'rifle', clip: null })) {
      tl.hold('attention', Math.min(o.until, o.playFrom != null ? o.playFrom : o.until), o.face); tl.hold(tl.p.prop === PROP.rifle ? 'attention' : 'salute', o.until, o.face); guard.push(tl);
    }
  }
  return { band: bandTl, guard };
}
export const colourGuard = (C, o) => band(C, { ...o, n: 0, guard: o.n }).guard;

/**
 * Gun crews at the entity's AA mounts: o { t (alarm: men start running), from(i) -> deck point | null (already there), per ({caliber: n}),
 * dress, until, max }.  Gunners take the 'gunner' clip (facing outboard), the rest pass ammunition ('loader').  -> Tl[]
 */
export function manStations(C, o) {
  const an = (C.E && C.E.anchors) || {}, D = C.deck, out = [];
  const per = { '5in': 5, '3in': 4, '1.1in': 4, '.50': 2, '.30': 1, ...(o.per || {}) };
  let mounts = (an.aa || []).slice();
  if (o.max && mounts.length > o.max) mounts = mounts.filter((_, i) => (i * o.max) % mounts.length < o.max);
  for (const g of mounts) {
    const n = per[g.caliber] != null ? per[g.caliber] : 2, side = Math.abs(g.pos[0]) > 0.8 ? Math.sign(g.pos[0]) : (C.rnd() < 0.5 ? -1 : 1), face = side > 0 ? 90 : 270;
    const y = D.yAt(g.pos[0], g.pos[2], g.pos[1] - 1.25);
    for (let k = 0; k < n; k++) {
      const a = (k / Math.max(1, n - 1) - 0.5) * 2.4, post = D.snap(k === 0 ? [g.pos[0] - side * 0.6, y, g.pos[2]] : [g.pos[0] - side * (1.5 + 0.5 * (k % 2)), y, g.pos[2] + a * 1.3], 0.3);
      const start = o.from ? o.from(out.length, post) : null;
      const tl = C.man({ t: start ? o.t0 : o.t, pos: start || post, frame: 1, dress: o.dress ? (typeof o.dress === 'string' ? o.dress : C.pick(o.dress)) : 'dungarees', face });
      if (start) { tl.hold(C.pick(o.before || [['idle', 1]]), o.t + C.rnd() * (o.spread != null ? o.spread : 25)); runOnDeck(C, tl, post); }
      tl.hold(k === 0 ? 'gunner' : (g.caliber === '.50' || g.caliber === '.30' ? 'kneel' : 'loader'), o.until, k === 0 ? face : face + (a > 0 ? -60 : 60));
      tl.p.role = 'gun';
      // r7: steel helmets come up to the guns a few minutes after the crews close up (3-12 min, hashed per man without
      // drawing from the group's random stream, so nobody else's choreography moves)
      { const h = Math.abs(Math.sin((out.length + 1) * 12.9898 + (g.pos[2] || 0) * 0.7311) * 43758.5453) % 1; tl.p.helmetT = o.t + 180 + 540 * h; }
      out.push(tl);
    }
  }
  return out;
}

/** sample |list| of the entity: first times it exceeds the thresholds (null if never) + the final angle and low side. */
export function listProfile(e, t0, t1, step = 10) {
  const R = { t8: null, t20: null, t40: null, t75: null, t110: null, tEnd: null, max: 0, side: 0, sinkT: null, sinkMax: 0 };
  if (!e.state) return R;
  let prev = 0;
  for (let t = t0; t <= t1; t += step) {
    const s = e.state(t), a = Math.abs(s.list || 0);
    if (a > R.max + 0.05) { R.max = a; R.tEnd = t; R.side = Math.sign(s.list); }
    if (R.t8 == null && a >= 8) R.t8 = t; if (R.t20 == null && a >= 20) R.t20 = t; if (R.t40 == null && a >= 40) R.t40 = t; if (R.t75 == null && a >= 75) R.t75 = t; if (R.t110 == null && a >= 110) R.t110 = t;
    const sk = s.sink || 0; if (R.sinkT == null && sk >= 2 && a < 20) R.sinkT = t; R.sinkMax = Math.max(R.sinkMax, sk);
    prev = a;
  }
  void prev;
  return R;
}

/** nearest shore for a swimmer starting at world (x, z): marches rays, prefers `toward` ([x, z]) when given. -> [x, z] | null */
export function findShore(C, x, z, toward, rMax = 700) {
  let best = null, bd = 1e9;
  for (let k = 0; k < 24; k++) {
    const a = (k / 24) * Math.PI * 2, c = Math.cos(a), s = Math.sin(a);
    for (let r = 10; r <= rMax; r += 8) {
      const px = x + c * r, pz = z + s * r;
      if (!C.isWater(px, pz)) { let cost = r; if (toward) cost += 0.6 * Math.hypot(px - toward[0], pz - toward[1]); if (cost < bd) { bd = cost; best = [px, pz, r]; } break; }
    }
  }
  return best;
}

/**
 * Swim from the timeline's position (world frame, y = 0) to a shore point, wade out and sit / stand.  o { shore [x,z] | null, until, oil, around: [[x,z]..] }
 */
export function swimAshore(C, tl, o = {}) {
  if (o.oil) tl.oilAt(tl.t + 1, o.oil);
  tl.wait('tread', 2 + C.rnd() * 5);
  for (const wp of o.around || []) tl.go('swim', [wp[0], 0, wp[1]], { speed: 0.75 + 0.3 * C.rnd() });
  const sh = o.shore || findShore(C, tl.x, tl.z, o.toward);
  if (!sh) return tl.hold('tread', o.until);
  const dx = sh[0] - tl.x, dz = sh[1] - tl.z, d = Math.hypot(dx, dz) || 1, sp = 0.7 + 0.35 * C.rnd();
  const lat = (C.rnd() - 0.5) * Math.min(30, d * 0.3), ex = sh[0] - (dx / d) * 2.5 - (dz / d) * lat, ez = sh[1] - (dz / d) * 2.5 + (dx / d) * lat;
  let wx = ex, wz = ez; for (let k = 0; k < 8 && !C.isWater(wx, wz); k++) { wx -= (dx / d) * 2; wz -= (dz / d) * 2; }
  if (tl.t + d / sp > o.until - 5) return tl.go('swim', [wx, 0, wz], { until: o.until });
  tl.go('swim', [wx, 0, wz], { speed: sp });
  let lx = wx, lz = wz; for (let k = 0; k < 14 && C.isWater(lx, lz); k++) { lx += (dx / d) * 2; lz += (dz / d) * 2; }
  lx += (dx / d) * (2 + C.rnd() * 9); lz += (dz / d) * (2 + C.rnd() * 9);
  if (C.isWater(lx, lz)) return tl.hold('tread', o.until);
  tl.go('walk', [lx, C.ground(lx, lz), lz], { speed: 0.8 });
  return tl.hold(C.pick([['sit_ground', 3], ['idle', 2], ['kneel', 1], ['look_up', 1]]), o.until);
}

/**
 * Abandon ship.  Men already on deck (tls, entity frame) - or n new men who come up from below between t0 and t1 - go over the
 * side: o { side (+1 starboard / -1 port / 0 either: the low side for sliders, the high side for hull walkers), t0, t1, n, tls,
 *           until, mode: 'jump' | 'capsize', oil, toward [x,z] (shore hint), z0, z1 }
 * mode 'capsize' uses the entity's list history: early men jump from the high side, late men slide to the low side, and a
 * share climb over the rail and walk the hull round onto the bottom as she rolls (Oklahoma, Utah).
 */
export function abandonShip(C, o) {
  const E = C.E, D = C.deck, G = C.G, out = [], hb = (E.beam || 20) / 2, dr = E.draught || 8;
  const P = o.profile || listProfile(E, o.t0 - 60, o.t1 + 900), low = o.low != null ? o.low : (P.side || o.side || 1), cap = o.mode === 'capsize' && P.max > 60;
  const tls = (o.tls || []).slice();
  for (let i = tls.length; i < (o.n || 0); i++) {
    const pos = D.sample(C.rnd, { z0: o.z0, z1: o.z1 }); pos[0] *= 0.35;
    tls.push(C.man({ t: o.t0 + (o.t1 - o.t0) * Math.pow(C.rnd(), 1.4), pos, frame: 1, dress: C.pick(o.dress || [['skivvies', 4], ['dungarees', 3], ['navy_whites', 3]]) }));
  }
  const around = (x, z, sideNow) => { // way points round the nearer end of the ship when the shore lies on the other side
    if (!o.toward) return [];
    const lt = E.worldToLocal ? E.worldToLocal(o.t0, new THREE.Vector3(o.toward[0], 0, o.toward[1])) : null;
    if (!lt || Math.sign(lt.x) === sideNow || Math.abs(lt.x) < hb) return [];
    const end = z > 0 ? 1 : -1, zz = end * (E.length / 2 + 14 + C.rnd() * 10), w = [];
    for (const xx of [sideNow * (hb + 12), -sideNow * (hb + 10)]) { const p = E.localToWorld(o.t0, [xx, 0, zz], new THREE.Vector3()); w.push([p.x, p.z]); }
    return w;
  };
  const jumpOff = (tl, side, tJump) => {
    const z = tl.z, ex = side * (D.edgeX(z, side) - 0.25), y = D.yAt(ex, z);
    tl.go('run', [ex, y, z], { speed: 3.2 + C.rnd() });
    tl.hold('crouch', Math.max(tl.t + 0.6, tJump));
    const tj = tl.t, wp = E.localToWorld(tj + 1.3, [side * (hb + 2.2 + C.rnd() * 2.5), 0, z], new THREE.Vector3());
    const h = Math.max(0.5, E.localToWorld(tj, [ex, y, z], new THREE.Vector3()).y), dur = Math.sqrt(2 * h / 9.81) + 0.45;
    if (C.isWater(wp.x, wp.z)) {
      tl.go(C.rnd() < 0.25 ? 'dive' : 'jump', [wp.x, 0, wp.z], { frame: 0, dur, fall: true, arc: 0.35, len: h });
      swimAshore(C, tl, { until: o.until, oil: o.oil ? o.oil * (0.6 + 0.4 * C.rnd()) : 0, toward: o.toward, around: around(ex, z, side) });
    } else { // moored against a quay: step across
      tl.go('jump', [wp.x, C.ground(wp.x, wp.z), wp.z], { frame: 0, dur, fall: true, arc: 0.3, len: h });
      tl.hold(C.pick([['idle', 2], ['look_up', 2], ['sit_ground', 1]]), o.until);
    }
  };
  for (const tl of tls) {
    const r = C.rnd();
    tl.p.role = 'abandon';
    if (!cap) { // settling upright or ordered off: over whichever side is asked (or the nearer)
      const side = o.side || (Math.abs(tl.x) > 0.5 ? Math.sign(tl.x) : low);
      const tGo = Math.max(tl.t, o.t0 + (o.t1 - o.t0) * C.rnd());
      tl.hold(C.pick([['idle', 2], ['look_up', 1], ['crouch', 1]]), tGo);
      jumpOff(tl, side, tl.t + 1 + C.rnd() * 6);
      out.push(tl); continue;
    }
    const high = -low, t8 = P.t8 || o.t0, t20 = P.t20 || t8 + 60, t40 = P.t40 || t20 + 60, t75 = P.t75 || t40 + 60, tEnd = P.tEnd || t75 + 60;
    if (r < 0.34) { // jump early from the high side
      const tGo = Math.max(tl.t, t8 + (t40 - t8) * C.rnd());
      tl.hold('idle', tGo); jumpOff(tl, high, tl.t + 1 + C.rnd() * 5);
    } else if (r < 0.52) { // caught on the low side: slide down the deck into the water
      const tGo = Math.max(tl.t + 0.5, t20 + (t40 - t20) * C.rnd());
      tl.hold(C.pick([['crouch', 2], ['idle', 1]]), tGo);
      const ex = low * (D.edgeX(tl.z, low) + 0.4), y = D.yAt(ex, tl.z);
      tl.go('slide', [ex, y, tl.z], { speed: 3.5 + 2 * C.rnd(), keepFace: true });
      const wp = E.localToWorld(tl.t + 1, [low * (hb + 2 + 3 * C.rnd()), 0, tl.z], new THREE.Vector3());
      tl.go('fall', [wp.x, 0, wp.z], { frame: 0, dur: 0.9, fall: true, len: 2 });
      swimAshore(C, tl, { until: o.until, oil: o.oil, toward: o.toward, around: around(ex, tl.z, low) });
    } else { // over the high rail and round the hull as she rolls, ending on the bottom
      const zLim = (E.length || 100) * 0.27, z = Math.max(-zLim, Math.min(zLim, tl.z)) + (Math.abs(tl.z) > zLim ? (C.rnd() - 0.5) * 12 : 0);
      const ex = high * (D.edgeX(z, high) - 0.4), y = D.yAt(ex, z), tRail = Math.max(tl.t + 1, t8 + (t20 - t8) * C.rnd());
      tl.hold('idle', Math.min(tRail, tl.t + 60 + 200 * C.rnd()));
      runOnDeck(C, tl, [ex, y, z], 'run', { speed: 2.6 + C.rnd() }); tl.hold('crouch', Math.max(tl.t + 0.5, t20 + (t40 - t20) * C.rnd() * 0.7), high > 0 ? 90 : 270);
      // hull side: from the deck edge down to the turn of the bilge while the list goes 40 -> 95 deg
      const xs = high * (hb + 0.15);
      tl.go('climb', [xs, y - 0.4, z], { until: tl.t + 3, keepFace: true });
      tl.go('walk', [xs, -dr * 0.55, z + (C.rnd() - 0.5) * 6], { until: Math.max(tl.t + 6, t75 + (C.rnd() - 0.5) * 20), keepFace: true });
      if (P.max > 110) {
        const tB = Math.max(tl.t + 4, (P.t110 || tEnd) + C.rnd() * 20);
        let bx = high * hb * 0.92;   // only the bilge of the high side stays above water: pick a dry spot on the bottom
        for (let k = 0; k < 8; k++) { const c = high * hb * (0.3 + 0.65 * C.rnd()); if (E.localToWorld(tEnd + 120, [c, -dr, tl.z], new THREE.Vector3()).y > 0.35) { bx = c; break; } }
        tl.go('walk', [high * (hb - 0.6), -dr + 0.1, tl.z], { until: Math.max(tl.t + 4, Math.min(tB, tl.t + 40)), keepFace: true });
        tl.go('walk', [bx, -dr - 0.05, tl.z + (C.rnd() - 0.5) * 8], { until: Math.max(tl.t + 8, tEnd + 5 + C.rnd() * 40) });
        if (C.rnd() < 0.2) { // some slip off the bilge into the water
          tl.hold('idle', tl.t + 20 + C.rnd() * 200);
          const wp = E.localToWorld(tEnd + 600, [high * (hb + 4), 0, tl.z], new THREE.Vector3());
          tl.go('slide', [high * (hb - 0.2), -dr * 0.8, tl.z], { speed: 2 }); tl.go('fall', [wp.x, 0, wp.z], { frame: 0, dur: 0.9, fall: true, len: 2 });
          swimAshore(C, tl, { until: o.until, oil: o.oil, toward: o.toward });
        } else tl.hold(C.pick([['sit_ground', 3], ['idle', 3], ['kneel', 2], ['look_up', 1], ['wave_cap', 0.4]]), o.until, C.rnd() * 360, { prop: 0 });
      } else tl.hold(C.pick([['sit_ground', 3], ['crouch', 2], ['idle', 1]]), o.until);
    }
    out.push(tl);
  }
  void G;
  return out;
}

/**
 * Carrier deck crews: lines along both deck edges abreast of the take-off run, cheering in the launch windows; a few
 * handlers kneel at the chocks by the aircraft pack and run clear.  o { n, windows: [[t0, t1]..], t0, t1, dress }
 */
export function deckCrewCheer(C, o) {
  const D = C.deck, an = C.E.anchors || {}, fd = an.flightDeck || D.rects[0], out = [];
  const zA = fd.zMin + (fd.zMax - fd.zMin) * 0.05, zB = fd.zMin + (fd.zMax - fd.zMin) * 0.62, n = o.n || 120, isl = an.island || an.bridge;
  for (let i = 0; i < n; i++) {
    // men bunch in knots along the edge (photographs of the launch), not in an even file: the even spacing is warped by a hashed wave
    const side = i % 2 ? 1 : -1;
    let u = (Math.floor(i / 2) + C.rnd() * 0.7) / (n / 2); u = Math.min(1, Math.max(0, u + 0.022 * Math.sin(u * 59 + side * 1.7) + 0.012 * Math.sin(u * 151 + side)));
    const z = zA + (zB - zA) * u, row = C.rnd() < 0.35 ? 1 + (C.rnd() < 0.3 ? 1 : 0) : 0;
    if (isl && Math.sign(isl[0]) === side && Math.abs(z - isl[2]) < 16) continue;
    const x = side * (D.edgeX(z, side) - 0.7 - row * 0.9 - C.rnd() * 0.5), face = (side > 0 ? 270 : 90) + (C.rnd() - 0.5) * 30 + 25 * -side;
    const tl = C.man({ t: o.t0, pos: [x, fd.y, z], frame: 1, dress: C.pick(o.dress || [['jp_deck', 5], ['navy_khaki', 1]]), face });
    for (const w of o.windows) {
      tl.hold(C.pick([['stand_ease', 2], ['idle', 2], ['attention', 1]]), w[0] + C.rnd() * 20, face);
      while (tl.t < w[1] - 8) { tl.wait(C.rnd() < 0.62 ? 'wave_cap' : 'cheer', 14 + C.rnd() * 30, face, { prop: 'cap' }); if (C.rnd() < 0.6) tl.wait('idle', 4 + C.rnd() * 14, face); }
    }
    tl.hold('idle', o.t1, face); out.push(tl);
  }
  // chock men by the pack: kneel, then run clear to the deck edge as the aircraft start to roll
  const spots = an.deckSpots || [], m = Math.min(o.handlers != null ? o.handlers : 16, spots.length);
  for (let i = 0; i < m; i++) {
    const sp = spots[Math.floor((i / m) * Math.min(spots.length, 30))], side = i % 2 ? 1 : -1, pos = [sp[0] + side * 1.6, fd.y, sp[2] - 0.6];
    if (Math.abs(pos[0]) > D.edgeX(pos[2], side) - 1) pos[0] = side * (D.edgeX(pos[2], side) - 1.2);
    const tl = C.man({ t: o.t0, pos, frame: 1, dress: 'jp_deck', face: side > 0 ? 270 : 90 });
    for (const w of o.windows) {
      const tGo = w[0] + (w[1] - w[0]) * (0.05 + 0.8 * (1 - i / m)) + C.rnd() * 10;   // the pack empties from the front
      if (tl.x !== pos[0]) { tl.hold('idle', w[0] - 240 - C.rnd() * 120); tl.go('walk', pos); }
      tl.hold('kneel', tGo, side > 0 ? 270 : 90);
      tl.go('sprint_crouch', [side * (D.edgeX(pos[2], side) - 0.8), fd.y, pos[2] + 1.5], {});
      tl.wait('wave_cap', 12 + C.rnd() * 20, side > 0 ? 300 : 60, { prop: 'cap' });
    }
    tl.hold('idle', o.t1); out.push(tl);
  }
  return out;
}

/** Men in the water: o { n, at(i) -> [x, z], t0, until, clips, oil, toward, ashore (share that swims ashore) } */
export function swimmers(C, o) {
  const out = [];
  for (let i = 0; i < o.n; i++) {
    let p = o.at(i), tries = 0;
    while (!C.isWater(p[0], p[1]) && tries++ < 12) p = o.at(i + 1000 * tries);
    if (!C.isWater(p[0], p[1])) continue;
    const tl = C.man({ t: o.t0 + (o.spread || 0) * C.rnd(), pos: [p[0], 0, p[1]], frame: 0, dress: C.pick(o.dress || [['skivvies', 3], ['dungarees', 2], ['navy_whites', 2]]), hat: 0, face: C.rnd() * 360 });
    if (o.oil) tl.oilAt(tl.t, o.oil * (0.5 + 0.5 * C.rnd()));
    if (C.rnd() < (o.ashore != null ? o.ashore : 0.5)) swimAshore(C, tl, { until: o.until, toward: o.toward });
    else { tl.hold(C.pick(o.clips || [['tread', 3], ['cling', 1.2]]), o.until); }
    out.push(tl);
  }
  return out;
}

/**
 * A boat with its crew: o { knots: [[t, x, z]..] (over water), kind: 'launch' | 'whaleboat', length, crew (n), rowers (bool), dress, t0, until, passengers, passengerDress }
 * Men sit on the thwarts (rowers pull), a coxswain stands aft.  The hull is drawn by the crowd renderer.  -> { frame, tls }
 */
export function boatCrew(C, o) {
  const len = o.length || (o.kind === 'whaleboat' ? 7.9 : 12), f = C.G.addBoat({ knots: o.knots, length: len, kind: o.kind || 'launch', h0: o.h0 }), tls = [];
  const t0 = o.t0 != null ? o.t0 : o.knots[0][0], until = o.until != null ? o.until : o.knots[o.knots.length - 1][0], n = o.crew || 6, bw = len * 0.115;
  const cox = C.man({ t: t0, pos: [0, 0.55, len * 0.36], frame: f, dress: o.dress || 'navy_whites', face: 0 }); cox.hold('idle', until, 0); tls.push(cox);
  for (let i = 0; i < n + (o.passengers || 0); i++) {
    const pass = i >= n, row = Math.floor(i / 2), side = i % 2 ? 1 : -1, z = len * 0.24 - row * Math.min(1.05, (len * 0.6) / Math.ceil((n + (o.passengers || 0)) / 2));
    const tl = C.man({ t: t0, pos: [side * bw, 0.18, z], frame: f, dress: pass ? C.pick(o.passengerDress || [['navy_whites', 1]]) : (o.dress || 'navy_whites'), face: o.rowers && !pass ? 180 : 0 });
    if (pass && o.passengerOil) tl.oilAt(t0, o.passengerOil);
    tl.hold(o.rowers && !pass ? (side > 0 ? 'row_r' : 'row_l') : (pass && C.rnd() < 0.3 ? 'sit_ground' : 'sit'), until); tls.push(tl);
  }
  return { frame: f, tls };
}

/** Threat events near a group from the battle plan (impacts + strafing runs): [{ t, x, z, r, dur }] sorted by t. */
export function collectEvents(plan, G, t0, t1) {
  const ev = [];
  if (!plan) return ev;
  const c = new THREE.Vector3(), R = G.radius;
  const near = (t, x, z, pad) => { G.getCenter(Math.max(G.t0, Math.min(G.t1, t)), c); return Math.hypot(x - c.x, z - c.z) < R + pad; };
  for (const im of (plan.impactsBetween ? plan.impactsBetween(t0, t1) : plan.impacts || [])) {
    if (im.t < t0 || im.t > t1) continue;
    const r = 35 + 25 * Math.sqrt(Math.min(40, im.size || 1));
    if (near(im.t, im.pos[0], im.pos[2], r)) ev.push({ t: im.t, x: im.pos[0], z: im.pos[2], r, dur: 7 + 3 * Math.min(4, im.size || 1) });
  }
  for (const s of plan.strafes || []) {
    if (s.t1 < t0 || s.t0 > t1) continue;
    const n = Math.max(1, Math.ceil(Math.hypot(s.p1[0] - s.p0[0], s.p1[2] - s.p0[2]) / 30));
    for (let i = 0; i <= n; i++) { const u = i / n, x = s.p0[0] + (s.p1[0] - s.p0[0]) * u, z = s.p0[2] + (s.p1[2] - s.p0[2]) * u, t = s.t0 + (s.t1 - s.t0) * u; if (near(t, x, z, 30)) ev.push({ t: t - 0.4, x, z, r: 30, dur: 6 }); }
  }
  ev.sort((a, b) => a.t - b.t);
  return ev.slice(0, 400);
}

/** Checks a built group: every timeline continuous (no gaps / jumps), times increasing.  Returns a list of problems. */
export function validateGroup(G) {
  const bad = [];
  G.people.forEach((p, i) => {
    if (!p.segs.length) { bad.push(`${G.id}#${i}: no segments`); return; }
    for (let k = 0; k < p.segs.length; k++) {
      const s = p.segs[k];
      if (!(s.t1 > s.t0)) bad.push(`${G.id}#${i} seg ${k}: t1 <= t0`);
      for (const v of [s.x0, s.y0, s.z0, s.x1, s.y1, s.z1, s.t0, s.t1]) if (!Number.isFinite(v)) { bad.push(`${G.id}#${i} seg ${k}: non-finite`); break; }
      if (k > 0) { const q = p.segs[k - 1]; if (Math.abs(q.t1 - s.t0) > 1e-6) bad.push(`${G.id}#${i} seg ${k}: time gap ${(s.t0 - q.t1).toFixed(3)}`); if (q.f1 !== s.f0 || Math.hypot(q.x1 - s.x0, q.y1 - s.y0, q.z1 - s.z0) > 1e-6) bad.push(`${G.id}#${i} seg ${k}: position jump`); }
      if (s.f0 === s.f1 && s.len > 0.5) { const v = s.len / (s.t1 - s.t0); if (v > (s.f0 === 0 && CLIP_LIST[s.c].name === 'sit' ? 25 : 9)) bad.push(`${G.id}#${i} seg ${k}: speed ${v.toFixed(1)} m/s (${CLIP_LIST[s.c].name})`); }
    }
  });
  return bad;
}
