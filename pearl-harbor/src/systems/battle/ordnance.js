// Ordnance physics for the battle plan: forward models (release state -> trajectory -> impact) and inverse
// solvers (desired impact point + time -> where and when the weapon must be released).  Renderer-free.
//
//   torpedo       Type 91 Mod 2 aerial torpedo: air drop, water entry, plunge, run at depth until impact / end of run
//   bomb800       Type 99 No. 80 Mk 5 armour-piercing bomb (level bombing from about 3,000 m)
//   bomb250       Type 98 / Type 99 No. 25 bomb (dive bombing)             bomb60   Type 97 No. 6 land bomb
//   depth_charge  Mk 6 / Mk 9 class charge rolled or thrown from a destroyer
//   shell         flat-fire naval gun round (USS Ward's 4-inch/50 and similar)
//
// Every make*() returns { ordnance, impact }: `ordnance` satisfies the Ordnance contract of ARCHITECTURE
// section 7 (plus getVelocity and a few documented extras); `impact` is a ready Impact descriptor or null when
// nothing explodes (a torpedo that runs out, a dud).  Nothing here touches the plan: the flight kit / the
// choreography add both through plan.addOrdnance / plan.addImpact.
import * as THREE from 'three';
import { quatFromForward } from '../../core/math.js';
import { KnotPath, DEG, G, hdgX, hdgZ, clamp, bearing } from './flightkit_path.js';

export const KT = 0.514444;

// ---- constants (see README "Ordnance models" for the sources and what is estimated) ---------------------------
export const TORPEDO = {
  runSpeed: 42 * KT,      // 21.6 m/s
  runDepth: 6,            // m (research: 4 m or 6 m in different accounts)
  plungeDepth: 9.5,       // m, deepest point of the initial dive with the wooden fins (harbour depth 12-14 m)
  plungeTime: 1.2,        // s after water entry at which the plunge bottoms
  settleTime: 1.5,        // s e-folding time onto the run depth
  entryKeep: 0.62,        // fraction of the horizontal air speed kept just after water entry
  slowTime: 1.0,          // s e-folding time from entry speed down to run speed
  armDistance: 200,       // m of water run before the pistol arms
  maxRun: 2000,           // m
  size: 2.5,
  length: 5.47, diameter: 0.45, mass: 838,
};
export const BOMBS = {
  bomb800: { mass: 797, vTerm: 390, size: 2.0, length: 2.83, diameter: 0.41, name: 'Type 99 No. 80 Mk 5 AP' },
  bomb250: { mass: 250, vTerm: 300, size: 1.0, length: 1.81, diameter: 0.30, name: 'Type 98 No. 25 land' },
  bomb60:  { mass: 60,  vTerm: 240, size: 0.35, length: 1.08, diameter: 0.20, name: 'Type 97 No. 6 land' },
};
export const DEPTH_CHARGE = { sinkRate: 2.7, size: 1.5, mass: 190, defaultDepth: 30 };
export const SHELLS = {
  '4in': { muzzle: 884, k: 1.15e-4, size: 0.08, name: '4-inch/50' },
  '5in': { muzzle: 792, k: 0.95e-4, size: 0.14, name: '5-inch/38 and 5-inch/25' },
  '3in': { muzzle: 823, k: 1.5e-4, size: 0.05, name: '3-inch/50' },
};

const V3 = (a) => (Array.isArray(a) ? a.slice(0, 3) : [a.x, a.y, a.z]);
const _v = new THREE.Vector3(), _p = new THREE.Vector3();

/** An Ordnance record backed by a KnotPath.  getPosition clamps to the release / impact points outside [t0, t1]. */
export class Ordnance {
  constructor(fields, path) {
    Object.assign(this, fields);
    this.path = path;
  }
  getPosition(t, out = new THREE.Vector3()) {
    if (t <= this.t0) return out.set(this.p0[0], this.p0[1], this.p0[2]);
    if (t >= this.t1) return out.set(this.p1[0], this.p1[1], this.p1[2]);
    return this.path.position(t, out);
  }
  getVelocity(t, out = new THREE.Vector3()) {
    if (t > this.t1) return out.set(0, 0, 0);
    return this.path.velocity(clamp(t, this.t0, this.t1), out);
  }
  /** Nose (-Z of the weapon model) along the velocity. */
  getQuaternion(t, out = new THREE.Quaternion()) {
    this.path.velocity(clamp(t, this.t0, this.t1 - 1e-3), _v);
    if (this.kind === 'torpedo' && t >= this.tw) _v.y *= 0.35; // in the water the body stays flatter than its track
    return quatFromForward(_v, 0, out);
  }
  isActive(t) { return t >= this.t0 && t <= this.t1; }
}

// =============================================================================================================
// Torpedo
// =============================================================================================================
/** Horizontal distance run in the water tau seconds after entry at horizontal speed uE. */
function torpWaterDist(tau, uE) {
  const T = TORPEDO;
  return T.runSpeed * tau + (uE - T.runSpeed) * T.slowTime * (1 - Math.exp(-tau / T.slowTime));
}
function torpWaterSpeed(tau, uE) { return TORPEDO.runSpeed + (uE - TORPEDO.runSpeed) * Math.exp(-tau / TORPEDO.slowTime); }
/** Depth below the surface (positive metres) tau seconds after entry. */
function torpDepth(tau, depth, plunge) {
  const T = TORPEDO, a = tau / T.plungeTime;
  return depth * (1 - Math.exp(-tau / T.settleTime)) + Math.max(0, plunge - depth) * a * Math.exp(1 - a) * (1 + 0.6 * Math.exp(-tau / T.settleTime));
}
function torpDepthRate(tau, depth, plunge) { const e = 0.01; return (torpDepth(tau + e, depth, plunge) - torpDepth(Math.max(0, tau - e), depth, plunge)) / (tau < e ? tau + e : 2 * e); }

/**
 * Timeline of a drop: fall time, forward throw in the air, and the time needed to run a given water distance.
 * @param {object} o  alt (m above the water), speed (m/s, horizontal), vy (m/s, default 0), range (m, release -> impact, horizontal)
 */
export function torpedoTimeline({ alt = 20, speed = 160 * KT, vy = 0, range = 600 }) {
  const tFall = (vy + Math.sqrt(vy * vy + 2 * G * alt)) / G;
  const throwD = speed * tFall;
  const uE = speed * TORPEDO.entryKeep;
  const waterRun = range - throwD;
  let tRun = NaN;
  if (waterRun > 0) {
    let lo = 0, hi = waterRun / TORPEDO.runSpeed + 5;
    for (let k = 0; k < 50; k++) { const m = 0.5 * (lo + hi); if (torpWaterDist(m, uE) < waterRun) lo = m; else hi = m; }
    tRun = 0.5 * (lo + hi);
  }
  return { tFall, throw: throwD, waterRun, tRun, total: tFall + tRun, entrySpeed: uE, entryAngle: Math.atan2(G * tFall - vy, speed) / DEG, armed: waterRun >= TORPEDO.armDistance };
}

/**
 * INVERSE: where and when must the aircraft release so that the torpedo strikes `impact` at `tHit`?
 * @param {object} o
 * @param {number[]} o.impact   world point [x, y, z] of the strike (y negative = depth of the hit; default -4)
 * @param {number} o.tHit       sim time of the strike
 * @param {number} o.bearing    course of the aircraft and the torpedo (deg true)
 * @param {number} [o.range=600]   horizontal distance from the release point to the impact (m)
 * @param {number} [o.alt=20]      release height above the water (m)
 * @param {number} [o.speed]       release speed (m/s, default 160 kn)
 * @returns {{ t0, p0, v0, tw, pw, tFall, throw, waterRun, tRun, armed }}
 */
export function solveTorpedoRelease({ impact, tHit, bearing: brg, range = 600, alt = 20, speed = 160 * KT }) {
  const tl = torpedoTimeline({ alt, speed, range });
  if (!(tl.waterRun > 0)) throw new Error(`[ordnance] torpedo range ${range} m is shorter than the air throw (${tl.throw.toFixed(0)} m)`);
  const dx = hdgX(brg), dz = hdgZ(brg);
  const t0 = tHit - tl.total;
  const p0 = [impact[0] - dx * range, alt, impact[2] - dz * range];
  return {
    t0, p0, v0: [dx * speed, 0, dz * speed], tw: t0 + tl.tFall, pw: [p0[0] + dx * tl.throw, 0, p0[2] + dz * tl.throw],
    tFall: tl.tFall, throw: tl.throw, waterRun: tl.waterRun, tRun: tl.tRun, armed: tl.armed, entryAngle: tl.entryAngle,
  };
}

/**
 * FORWARD: build a torpedo from its release state.
 * @param {object} o
 * @param {string} o.id  @param {string} o.by  aircraft id
 * @param {number} o.t0  release time     @param {number[]} o.p0  release point     @param {number[]} o.v0  release velocity
 * @param {number[]} [o.impact]   world point it strikes (a hit / dud): the run ends when it has covered the distance to it
 * @param {number} [o.depth]      run depth (m, positive); default = -impact.y clamped to 2..8, else 6
 * @param {number} [o.maxRun]     m; default 2,000
 * @param {function} [o.floor]    (x, z) -> sea-bed / ground height (m, negative under water): the run stops where the water is too shallow
 * @param {string} [o.targetId]   @param {'hit'|'miss'|'dud'|'near_miss'} [o.result]   @param {boolean} [o.explode]  misses that detonate on the shore
 * @param {number} [o.plunge]     deepest point of the initial dive (m; default TORPEDO.plungeDepth - an air drop)
 * @returns {{ ordnance: Ordnance, impact: object|null }}
 */
export function makeTorpedo(o) {
  const T = TORPEDO;
  const p0 = V3(o.p0), v0 = V3(o.v0), t0 = o.t0;
  const speed = Math.hypot(v0[0], v0[2]);
  const dx = v0[0] / speed, dz = v0[2] / speed;
  const tFall = (v0[1] + Math.sqrt(v0[1] * v0[1] + 2 * G * Math.max(0.1, p0[1]))) / G;
  const tw = t0 + tFall, uE = speed * T.entryKeep;
  const pw = [p0[0] + v0[0] * tFall, 0, p0[2] + v0[2] * tFall];
  const hit = !!o.impact && o.result !== 'miss';
  const depth = clamp(o.depth != null ? o.depth : (o.impact && o.impact[1] < 0 ? -o.impact[1] : T.runDepth), 1.5, 9);
  const plunge = Math.max(depth, o.plunge != null ? o.plunge : T.plungeDepth);   // o.plunge: a tube launch from a submarine has no air-drop plunge (bt3)
  const path = new KnotPath(64);
  for (let k = 0, n = Math.max(2, Math.ceil(tFall / 0.25)); k <= n; k++) {
    const tau = (tFall * k) / n;
    path.push(t0 + tau, p0[0] + v0[0] * tau, p0[1] + v0[1] * tau - 0.5 * G * tau * tau, p0[2] + v0[2] * tau, v0[0], v0[1] - G * tau, v0[2]);
  }
  // how far does it run?
  let runMax = o.maxRun || T.maxRun, result = o.result || (hit ? 'hit' : 'miss'), ended = 'run_out';
  if (o.impact) {
    const along = (o.impact[0] - pw[0]) * dx + (o.impact[2] - pw[2]) * dz;
    if (hit || along < runMax) { runMax = Math.max(1, along); ended = 'target'; }
  }
  if (o.floor && (ended !== 'target' || !hit)) {      // a miss sent to a point (runTo) still grounds where the bottom shoals first
    for (let d = 5; d < runMax; d += 5) {
      const fy = o.floor(pw[0] + dx * d, pw[2] + dz * d);
      if (fy > -Math.min(depth, 3)) { runMax = d; ended = fy >= 0 ? 'shore' : 'aground'; break; }
    }
  }
  let lo = 0, hi = runMax / T.runSpeed + 5;
  for (let k = 0; k < 50; k++) { const m = 0.5 * (lo + hi); if (torpWaterDist(m, uE) < runMax) lo = m; else hi = m; }
  const tRun = 0.5 * (lo + hi), t1 = tw + tRun;
  const yEnd = o.impact && ended === 'target' && o.impact[1] < 0 ? o.impact[1] : null;
  const emit = (tau) => {
    const d = torpWaterDist(tau, uE), u = torpWaterSpeed(tau, uE);
    let y = -torpDepth(tau, depth, plunge), vy = -torpDepthRate(tau, depth, plunge);
    if (o.floor) { const fy = o.floor(pw[0] + dx * d, pw[2] + dz * d); if (y < fy + 0.4) { y = Math.min(-0.3, fy + 0.4); vy = 0; } }
    if (yEnd != null && tRun - tau < 1.5) { const w = 1 - (tRun - tau) / 1.5; y += (yEnd - y) * w * w; }
    path.push(tw + tau, pw[0] + dx * d, y, pw[2] + dz * d, dx * u, vy, dz * u);
  };
  // dense through the plunge, then sparse (constant speed and depth)
  let tau = 0.02;
  while (tau < tRun) { emit(tau); tau += tau < 5 ? 0.2 : 2.5; }
  emit(tRun);
  const p1 = path.position(t1, _p).toArray();
  const waterRun = runMax;
  const armed = waterRun >= T.armDistance;
  if (result === 'hit' && !armed) result = 'dud';
  const ordnance = new Ordnance({
    id: o.id, kind: 'torpedo', by: o.by || null, t0, tw, t1, p0, v0, p1, pw, targetId: o.targetId || null, result,
    course: bearing(0, 0, dx, dz), depth, waterRun, armed, ended,
  }, path);
  let impact = null;
  if (result === 'hit' || (o.explode && (ended === 'shore' || ended === 'aground' || result === 'near_miss'))) {
    impact = {
      t: t1, kind: 'torpedo_hit', pos: p1.slice(), targetId: result === 'hit' ? (o.targetId || null) : null,
      surface: result === 'hit' ? 'ship' : (ended === 'shore' ? 'ground' : 'water'), size: T.size, ordnanceId: o.id, note: o.note || '',
    };
  }
  return { ordnance, impact };
}

// =============================================================================================================
// Bombs (point mass with quadratic drag; the motion is planar: along-track distance and height)
// =============================================================================================================
/**
 * Fall of a bomb released with horizontal speed u and vertical speed w (m/s, + up) through a height `drop` (m).
 * @returns {{ tFall:number, dist:number, u1:number, w1:number, samples:number[][] }} samples = [tau, dist, dy, u, w]
 */
export function bombFall(kind, u, w, drop, every = 0.25) {
  const B = BOMBS[kind] || BOMBS.bomb250, k = G / (B.vTerm * B.vTerm), h = 0.02;
  let x = 0, y = 0, tau = 0, nextS = every;
  const samples = [[0, 0, 0, u, w]];
  const acc = (uu, ww) => { const s = Math.hypot(uu, ww); return [-k * s * uu, -G - k * s * ww]; };
  for (let guard = 0; guard < 200000; guard++) {
    const [a1x, a1y] = acc(u, w);
    const um = u + 0.5 * h * a1x, wm = w + 0.5 * h * a1y;
    const [a2x, a2y] = acc(um, wm);
    const nx = x + um * h, ny = y + wm * h;
    if (ny <= -drop) {
      const f = (y + drop) / Math.max(1e-9, y - ny);
      x += um * h * f; y = -drop; tau += h * f; u += a2x * h * f; w += a2y * h * f;
      samples.push([tau, x, y, u, w]);
      return { tFall: tau, dist: x, u1: u, w1: w, samples };
    }
    x = nx; y = ny; u += a2x * h; w += a2y * h; tau += h;
    if (tau >= nextS - 1e-9) { samples.push([tau, x, y, u, w]); nextS += every; }
  }
  throw new Error('[ordnance] bombFall did not terminate');
}

/**
 * INVERSE: release point and time so that a bomb strikes `impact` at `tHit`.
 * @param {object} o
 * @param {string} o.kind       'bomb800' | 'bomb250' | 'bomb60'
 * @param {number[]} o.impact   world point [x, y, z]
 * @param {number} o.tHit
 * @param {number} o.heading    aircraft track at release (deg true)
 * @param {number} o.speed      aircraft speed at release (m/s, along its flight path)
 * @param {number} [o.gamma=0]  flight-path angle at release (deg, negative in a dive)
 * @param {number} o.alt        release altitude (world y)
 * @returns {{ t0, p0, v0, tFall, throw, impactSpeed, impactAngle }}
 */
export function solveBombRelease({ kind, impact, tHit, heading, speed, gamma = 0, alt }) {
  const u = speed * Math.cos(gamma * DEG), w = speed * Math.sin(gamma * DEG);
  const drop = alt - impact[1];
  if (!(drop > 0)) throw new Error(`[ordnance] release altitude ${alt} is not above the impact point (${impact[1]})`);
  const f = bombFall(kind, u, w, drop);
  const dx = hdgX(heading), dz = hdgZ(heading);
  return {
    t0: tHit - f.tFall, p0: [impact[0] - dx * f.dist, alt, impact[2] - dz * f.dist], v0: [dx * u, w, dz * u],
    tFall: f.tFall, throw: f.dist, impactSpeed: Math.hypot(f.u1, f.w1), impactAngle: Math.atan2(-f.w1, f.u1) / DEG,
  };
}

/**
 * FORWARD: build a bomb from its release state.  It falls until it meets `ground(x, z)` (default sea level) or,
 * when `impactAt` is given, the level of that point.
 * @param {object} o  id, kind, by, t0, p0, v0, [ground(x,z)->y], [impactAt:[x,y,z]], [targetId], [result], [surface], [size], [note]
 *   impactAt: the documented strike point.  The natural ballistic end point is steered onto it by a correction that
 *   grows as u^2 along the fall (invisible for the few tens of metres of pattern scatter); ordnance.nudge records
 *   how far the trajectory had to be bent so that validation can flag unreasonable corrections.
 * @returns {{ ordnance: Ordnance, impact: object }}
 */
export function makeBomb(o) {
  const kind = o.kind || 'bomb250', B = BOMBS[kind];
  if (!B) throw new Error(`[ordnance] unknown bomb kind "${kind}"`);
  const p0 = V3(o.p0), v0 = V3(o.v0), t0 = o.t0;
  const u = Math.hypot(v0[0], v0[2]);
  const dx = u > 1e-6 ? v0[0] / u : 0, dz = u > 1e-6 ? v0[2] / u : -1;
  let level = o.impactAt ? o.impactAt[1] : 0;
  let f = bombFall(kind, u, v0[1], Math.max(0.5, p0[1] - level));
  if (!o.impactAt && o.ground) {
    for (let it = 0; it < 4; it++) {
      const gy = Math.max(0, o.ground(p0[0] + dx * f.dist, p0[2] + dz * f.dist));
      if (Math.abs(gy - level) < 0.25) break;
      level = gy; f = bombFall(kind, u, v0[1], Math.max(0.5, p0[1] - level));
    }
  }
  const nat = [p0[0] + dx * f.dist, level, p0[2] + dz * f.dist];
  const end = o.impactAt ? V3(o.impactAt) : nat;
  const nx = end[0] - nat[0], nz = end[2] - nat[2], nudge = Math.hypot(nx, nz);
  const path = new KnotPath(Math.max(8, f.samples.length + 2));
  const T = f.tFall;
  for (const [tau, d, dy, uu, ww] of f.samples) {
    const q = tau / T, k = q * q, dk = (2 * q) / T;
    path.push(t0 + tau, p0[0] + dx * d + nx * k, p0[1] + dy, p0[2] + dz * d + nz * k, dx * uu + nx * dk, ww, dz * uu + nz * dk);
  }
  const t1 = t0 + T;
  const result = o.result || 'hit';
  const surface = o.surface || (o.targetId && result === 'hit' ? 'ship' : 'water');
  const ordnance = new Ordnance({
    id: o.id, kind, by: o.by || null, t0, tw: null, t1, p0, v0, p1: end.slice(), targetId: o.targetId || null, result,
    nudge, tFall: T, impactSpeed: Math.hypot(f.u1, f.w1), impactAngle: Math.atan2(-f.w1, f.u1) / DEG,
  }, path);
  // a dud still strikes: a small Impact (structural damage, no blast) so that the hit is seen and heard
  const impact = {
    t: t1, kind: surface === 'water' ? 'bomb_water' : (surface === 'ship' ? 'bomb_hit' : 'bomb_ground'), pos: end.slice(),
    targetId: o.targetId || null, surface, size: o.size != null ? o.size : (result === 'dud' ? B.size * 0.15 : B.size), ordnanceId: o.id, note: o.note || '',
  };
  return { ordnance, impact };
}

// =============================================================================================================
// Depth charge
// =============================================================================================================
/**
 * A depth charge rolled off the stern racks (v0 = ship velocity) or thrown by a K-gun (v0 = ship velocity + throw).
 * @param {object} o  id, by (ship id), t0, p0 [x,y,z] (rack / thrower position), v0, [depth=30 m], [floor(x,z)], [targetId], [result]
 * @returns {{ ordnance: Ordnance, impact: object }}  impact.pos is the detonation point under water
 */
export function makeDepthCharge(o) {
  const p0 = V3(o.p0), v0 = V3(o.v0), t0 = o.t0, D = DEPTH_CHARGE;
  const tFall = (v0[1] + Math.sqrt(v0[1] * v0[1] + 2 * G * Math.max(0.05, p0[1]))) / G;
  const tw = t0 + tFall;
  const path = new KnotPath(48);
  for (let k = 0, n = Math.max(2, Math.ceil(tFall / 0.2)); k <= n; k++) {
    const tau = (tFall * k) / n;
    path.push(t0 + tau, p0[0] + v0[0] * tau, p0[1] + v0[1] * tau - 0.5 * G * tau * tau, p0[2] + v0[2] * tau, v0[0], v0[1] - G * tau, v0[2]);
  }
  const pw = [p0[0] + v0[0] * tFall, 0, p0[2] + v0[2] * tFall];
  let depth = o.depth || D.defaultDepth;
  const tauH = 0.6, drift = (tau) => tauH * (1 - Math.exp(-tau / tauH)); // horizontal carry in the water
  const sinkT = (d) => d / D.sinkRate + 0.6;
  if (o.floor) { const fy = o.floor(pw[0] + v0[0] * tauH, pw[2] + v0[2] * tauH); if (fy < 0 && -fy < depth) depth = Math.max(2, -fy - 0.5); }
  const tSink = sinkT(depth);
  for (let k = 1, n = Math.max(4, Math.ceil(tSink / 0.5)); k <= n; k++) {
    const tau = (tSink * k) / n, e = Math.exp(-tau / tauH), s = 1 - Math.exp(-tau / 0.6);
    // depth(tau) = sinkRate * (tau - 0.6 (1 - exp(-tau/0.6))) scaled so that depth(tSink) = depth
    const raw = D.sinkRate * (tau - 0.6 * s), rawEnd = D.sinkRate * (tSink - 0.6 * (1 - Math.exp(-tSink / 0.6)));
    const kf = depth / rawEnd;
    path.push(tw + tau, pw[0] + v0[0] * drift(tau), -raw * kf, pw[2] + v0[2] * drift(tau), v0[0] * e, -D.sinkRate * s * kf, v0[2] * e);
  }
  const t1 = tw + tSink, p1 = path.position(t1, _p).toArray();
  const ordnance = new Ordnance({ id: o.id, kind: 'depth_charge', by: o.by || null, t0, tw, t1, p0, v0, p1, pw, targetId: o.targetId || null, result: o.result || 'miss', depth }, path);
  const impact = { t: t1, kind: 'depth_charge', pos: p1.slice(), targetId: o.targetId || null, surface: 'water', size: o.size != null ? o.size : D.size, ordnanceId: o.id, note: o.note || '' };
  return { ordnance, impact };
}

// =============================================================================================================
// Gun shell (flat fire with exponential velocity decay; adequate to a few thousand metres)
// =============================================================================================================
/**
 * @param {object} o  id, by, t0 (the gun fires), p0 (muzzle), p1 (point struck), [caliber='4in'], [muzzle m/s], [targetId], [result], [surface]
 *   result 'hit' with surface 'ship' produces a shell_splash Impact flagged surface:'ship' (a strike on the target);
 *   a miss produces the splash at p1.
 * @returns {{ ordnance: Ordnance, impact: object }}
 */
export function makeShell(o) {
  const S = SHELLS[o.caliber || '4in'] || SHELLS['4in'];
  const p0 = V3(o.p0), p1 = V3(o.p1), t0 = o.t0, v0m = o.muzzle || S.muzzle, k = S.k;
  const R = Math.max(1, Math.hypot(p1[0] - p0[0], p1[2] - p0[2]));
  const dx = (p1[0] - p0[0]) / R, dz = (p1[2] - p0[2]) / R;
  const T = (Math.exp(k * R) - 1) / (k * v0m);
  const path = new KnotPath(16);
  const n = Math.max(2, Math.min(12, Math.ceil(T / 0.25)));
  for (let i = 0; i <= n; i++) {
    const tau = (T * i) / n, x = Math.log(1 + k * v0m * tau) / k, u = v0m / (1 + k * v0m * tau);
    const y = p0[1] + (p1[1] - p0[1]) * (x / R) + 0.5 * G * tau * (T - tau);
    const vy = (p1[1] - p0[1]) * (u / R) + 0.5 * G * (T - 2 * tau);
    path.push(t0 + tau, p0[0] + dx * x, y, p0[2] + dz * x, dx * u, vy, dz * u);
  }
  const first = path.velocity(t0, _v);
  const result = o.result || 'miss';
  const surface = o.surface || (result === 'hit' ? 'ship' : 'water');
  const ordnance = new Ordnance({ id: o.id, kind: 'shell', by: o.by || null, t0, tw: null, t1: t0 + T, p0, v0: [first.x, first.y, first.z], p1, targetId: o.targetId || null, result, caliber: o.caliber || '4in', range: R }, path);
  const impact = { t: t0 + T, kind: 'shell_splash', pos: p1.slice(), targetId: o.targetId || null, surface, size: o.size != null ? o.size : S.size, ordnanceId: o.id, note: o.note || '' };
  return { ordnance, impact };
}

/** Summary of the reference cases quoted in the brief (printed by tools/plan-check.mjs). */
export function referenceTable() {
  const t = torpedoTimeline({ alt: 20, speed: 160 * KT, range: 600 });
  const far = torpedoTimeline({ alt: 20, speed: 160 * KT, range: 1000 });
  const b = bombFall('bomb800', 158 * KT, 0, 3000);
  const d = bombFall('bomb250', 240 * KT * Math.cos(55 * DEG), -240 * KT * Math.sin(55 * DEG), 450);
  const s = bombFall('bomb60', 200 * KT * Math.cos(30 * DEG), -200 * KT * Math.sin(30 * DEG), 300);
  return [
    `Type 91 torpedo, 20 m / 160 kn, 600 m range : fall ${t.tFall.toFixed(2)} s, air throw ${t.throw.toFixed(0)} m, entry ${t.entryAngle.toFixed(1)} deg, water run ${t.waterRun.toFixed(0)} m in ${t.tRun.toFixed(1)} s, release-to-hit ${t.total.toFixed(1)} s`,
    `Type 91 torpedo, 20 m / 160 kn, 1000 m range: water run ${far.waterRun.toFixed(0)} m in ${far.tRun.toFixed(1)} s, release-to-hit ${far.total.toFixed(1)} s`,
    `No. 80 800 kg AP, level 3,000 m / 158 kn   : fall ${b.tFall.toFixed(1)} s, forward throw ${b.dist.toFixed(0)} m, strikes at ${Math.hypot(b.u1, b.w1).toFixed(0)} m/s, ${(Math.atan2(-b.w1, b.u1) / DEG).toFixed(0)} deg from horizontal`,
    `No. 25 250 kg, 55 deg dive, 450 m / 240 kn  : fall ${d.tFall.toFixed(2)} s, forward throw ${d.dist.toFixed(0)} m, strikes at ${Math.hypot(d.u1, d.w1).toFixed(0)} m/s, ${(Math.atan2(-d.w1, d.u1) / DEG).toFixed(0)} deg`,
    `No. 6 60 kg, 30 deg glide, 300 m / 200 kn   : fall ${s.tFall.toFixed(2)} s, forward throw ${s.dist.toFixed(0)} m`,
  ];
}
