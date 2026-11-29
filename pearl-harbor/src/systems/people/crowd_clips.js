// Crowd figure skeleton + animation clips.  Renderer-free (imports only three for maths) - runs in node.
//
// The figure is a 16-bone rigid-segment mannequin.  Every clip is an ANALYTIC pose function
//     pose = fn(phase 0..1)  ->  pose spec (joint angles, IK targets for hands / ankles)
// solved here with forward kinematics + analytic two-bone IK and baked into a float texture:
//     row    = clipId * ROWS_PER_CLIP + sample          (NS + 1 samples per clip; the last repeats the first for loops)
//     column = bone * 2      -> quaternion (x, y, z, w)  : rest model space -> posed model space
//              bone * 2 + 1  -> translation (x, y, z), w = bone scale (1; 0 hides the prop)
// The vertex shader fetches two samples (phase lerp) for the current clip and, during a 0.3 s cross-fade, two more
// for the previous clip.  Nothing here depends on the frame history: pose = f(clip, phase).
//
// Model frame (ARCHITECTURE section 2): the figure faces -Z, its right hand is +X, up +Y, origin on the ground
// between the feet (standing clips), at the water surface (water clips), at the seat floor (sitting clips) or on
// the line (hand_over_hand).  1 unit = 1 m; the rest figure is 1.76 m tall.
import * as THREE from 'three';

const D = Math.PI / 180, TAU = Math.PI * 2;
const sin = Math.sin, cos = Math.cos;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const sat = (x) => clamp(x, 0, 1);
const lerp = (a, b, t) => a + (b - a) * t;
const sstep = (a, b, x) => { const t = sat((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const fract = (x) => x - Math.floor(x);
/** smooth bump: 0 outside [c - w, c + w] (cyclic in phase), 1 at c. */
const bump = (ph, c, w) => { let d = Math.abs(fract(ph - c + 0.5) - 0.5); return d >= w ? 0 : 0.5 + 0.5 * cos(Math.PI * d / w); };
const sn = (ph, k = 1, off = 0) => sin(TAU * (ph * k + off));
const cs = (ph, k = 1, off = 0) => cos(TAU * (ph * k + off));

// ---------------------------------------------------------------------------------------------------------------
// skeleton
// ---------------------------------------------------------------------------------------------------------------
export const BONE = { pelvis: 0, torso: 1, head: 2, uarmL: 3, larmL: 4, handL: 5, uarmR: 6, larmR: 7, handR: 8, ulegL: 9, llegL: 10, footL: 11, ulegR: 12, llegR: 13, footR: 14, prop: 15 };
export const NBONES = 16;
/** Proportions of the rest figure (metres).  A 1.76 m man. */
export const SK = {
  height: 1.76,
  pelvisY: 0.96, waistY: 1.06, neckY: 1.49, headY: 1.625, headZ: -0.012,
  shX: 0.195, shY: 1.42, UA: 0.29, LA: 0.26, HAND: 0.18,
  hipX: 0.085, hipY: 0.92, UL: 0.42, LL: 0.42, ankleY: 0.08, ball: 0.13, heel: 0.062, toe: 0.19,
};
const S = SK;
/** Rest pivot (model space) of every bone. */
export const REST_PIVOT = [
  [0, S.pelvisY, 0], [0, S.waistY, 0], [0, S.neckY, 0],
  [-S.shX, S.shY, 0], [-S.shX, S.shY - S.UA, 0], [-S.shX, S.shY - S.UA - S.LA, 0],
  [S.shX, S.shY, 0], [S.shX, S.shY - S.UA, 0], [S.shX, S.shY - S.UA - S.LA, 0],
  [-S.hipX, S.hipY, 0], [-S.hipX, S.hipY - S.UL, 0], [-S.hipX, S.ankleY, 0],
  [S.hipX, S.hipY, 0], [S.hipX, S.hipY - S.UL, 0], [S.hipX, S.ankleY, 0],
  [0, 0, 0],
];

// ---------------------------------------------------------------------------------------------------------------
// pose solver
// ---------------------------------------------------------------------------------------------------------------
// Pose spec (all optional; degrees and metres, model space):
//   root  [x, y, z]            pelvis pivot (default [0, 0.96, 0])
//   rootE [fwd, left, right]   lean forward +, turn left +, lean right +
//   spine [fwd, left, right]   relative to the pelvis
//   head  [up, left, tiltR]    relative to the torso
//   armL / armR  { e: [fwd, out, twistIn], el: flex, hand: [flex, 0, 0] }   forward kinematics
//             or { ik: [x, y, z] (wrist), pole: [x, y, z] (elbow direction hint) }
//   legL / legR  { e: [fwd, out], knee: flex, foot: toeUp }                 forward kinematics (follows the pelvis)
//             or { ik: [x, y, z] (ankle), pole: [x, y, z], foot: [toeUp, turnLeft] }  (foot orientation in model space)
//   prop  { parent: 'handR' | 'handL' | 'torso' | 'pelvis' | 'head' | 'model', pos: [x, y, z], e: [pitchUp, left, roll], world: bool, scale: 0 | 1 }
const _e = new THREE.Euler();
function qE(x, y, z, out = new THREE.Quaternion()) { _e.set(x * D, y * D, z * D, 'YXZ'); return out.setFromEuler(_e); }
const _m = new THREE.Matrix4(), _bx = new THREE.Vector3(), _bz = new THREE.Vector3(), _bu = new THREE.Vector3();
/** quaternion of a bone whose +Y points along `up` and whose front (-Z) faces `front` as nearly as possible. */
function qBasis(up, front, out) {
  _bu.copy(up).normalize();
  _bz.copy(front).multiplyScalar(-1);
  _bz.addScaledVector(_bu, -_bz.dot(_bu));
  if (_bz.lengthSq() < 1e-8) { _bz.set(0, 0, 1).addScaledVector(_bu, -_bu.z); if (_bz.lengthSq() < 1e-8) _bz.set(1, 0, 0); }
  _bz.normalize();
  _bx.crossVectors(_bu, _bz);
  _m.makeBasis(_bx, _bu, _bz);
  return out.setFromRotationMatrix(_m);
}
const _d = new THREE.Vector3(), _pp = new THREE.Vector3();
/** two-bone IK: joint position for root A, target T (clamped to reach; T is modified), pole hint. Returns the unit pole-perpendicular in ppOut. */
function ik2(A, T, l1, l2, pole, J, ppOut) {
  _d.subVectors(T, A);
  let d = _d.length();
  const dmax = (l1 + l2) * 0.9985, dmin = Math.abs(l1 - l2) + 0.03;
  if (d < 1e-5) { _d.set(0, -1, 0); d = 1e-5; }
  _d.multiplyScalar(1 / d);
  if (d > dmax) d = dmax; else if (d < dmin) d = dmin;
  T.copy(A).addScaledVector(_d, d);
  const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
  _pp.copy(pole).addScaledVector(_d, -pole.dot(_d));
  if (_pp.lengthSq() < 1e-8) { _pp.set(0, 0, -1).addScaledVector(_d, _d.z); if (_pp.lengthSq() < 1e-8) _pp.set(1, 0, 0); }
  _pp.normalize();
  J.copy(A).addScaledVector(_d, a).addScaledVector(_pp, h);
  ppOut.copy(_pp);
  return J;
}

const V = (a) => new THREE.Vector3(a[0], a[1], a[2]);
const Z3 = [0, 0, 0];
const _t1 = new THREE.Vector3(), _t2 = new THREE.Vector3(), _t3 = new THREE.Vector3(), _t4 = new THREE.Vector3(), _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion();

/** Solve a pose spec -> { q: Quaternion[16], p: Vector3[16] (posed pivots), scale: number[16] }. */
export function solvePose(P, out) {
  const R = out || { q: Array.from({ length: NBONES }, () => new THREE.Quaternion()), p: Array.from({ length: NBONES }, () => new THREE.Vector3()), scale: new Array(NBONES).fill(1) };
  const q = R.q, p = R.p, B = BONE;
  R.scale.fill(1);
  const rootE = P.rootE || Z3, spine = P.spine || Z3, head = P.head || Z3;
  // pelvis
  qE(-rootE[0], rootE[1], -rootE[2], q[B.pelvis]);
  const root = P.root || REST_PIVOT[0];
  p[B.pelvis].set(root[0], root[1], root[2]);
  // torso
  q[B.torso].copy(q[B.pelvis]).multiply(qE(-spine[0], spine[1], -spine[2], _q1));
  p[B.torso].set(0, S.waistY - S.pelvisY, 0).applyQuaternion(q[B.pelvis]).add(p[B.pelvis]);
  // head
  q[B.head].copy(q[B.torso]).multiply(qE(head[0], head[1], -head[2], _q1));
  p[B.head].set(0, S.neckY - S.waistY, 0).applyQuaternion(q[B.torso]).add(p[B.torso]);
  // arms
  for (let side = -1; side <= 1; side += 2) {
    const A = side < 0 ? (P.armL || {}) : (P.armR || {});
    const iu = side < 0 ? B.uarmL : B.uarmR, il = iu + 1, ih = iu + 2;
    p[iu].set(side * S.shX, S.shY - S.waistY, 0).applyQuaternion(q[B.torso]).add(p[B.torso]);
    if (A.ik) {
      const T = _t1.set(A.ik[0], A.ik[1], A.ik[2]);
      const pole = A.pole ? _t2.set(A.pole[0], A.pole[1], A.pole[2]) : _t2.set(side * 0.5, -0.3, 1.0);
      const J = ik2(p[iu], T, S.UA, S.LA, pole, _t3, _t4);
      _t2.copy(_t4).multiplyScalar(-1);
      qBasis(_d.subVectors(p[iu], J), _t2, q[iu]);
      qBasis(_d.subVectors(J, T), _t2, q[il]);
      p[il].copy(J); p[ih].copy(T);
    } else {
      const e = A.e || Z3;
      // pitch (swing forward) outermost, then abduction, then twist about the arm
      q[iu].copy(q[B.torso]).multiply(qE(e[0], 0, 0, _q1)).multiply(qE(0, 0, side * (e[1] || 0), _q2)).multiply(qE(0, side * (e[2] || 0), 0, _q1));
      p[il].set(0, -S.UA, 0).applyQuaternion(q[iu]).add(p[iu]);
      q[il].copy(q[iu]).multiply(qE(A.el || 0, 0, 0, _q1));
      p[ih].set(0, -S.LA, 0).applyQuaternion(q[il]).add(p[il]);
    }
    q[ih].copy(q[il]);
    if (A.hand) q[ih].multiply(qE(A.hand[0] || 0, side * (A.hand[1] || 0), side * (A.hand[2] || 0), _q1));
  }
  // legs
  for (let side = -1; side <= 1; side += 2) {
    const L = side < 0 ? (P.legL || {}) : (P.legR || {});
    const iu = side < 0 ? B.ulegL : B.ulegR, il = iu + 1, ifo = iu + 2;
    p[iu].set(side * S.hipX, S.hipY - S.pelvisY, 0).applyQuaternion(q[B.pelvis]).add(p[B.pelvis]);
    if (L.ik) {
      const T = _t1.set(L.ik[0], L.ik[1], L.ik[2]);
      const foot = L.foot || Z3;
      const yaw = (rootE[1] || 0) + (foot[1] || 0);
      const pole = L.pole ? _t2.set(L.pole[0], L.pole[1], L.pole[2]) : _t2.set(-sin(yaw * D) + side * 0.12, 0.05, -cos(yaw * D));
      const J = ik2(p[iu], T, S.UL, S.LL, pole, _t3, _t4);
      qBasis(_d.subVectors(p[iu], J), _t4, q[iu]);
      qBasis(_d.subVectors(J, T), _t4, q[il]);
      p[il].copy(J); p[ifo].copy(T);
      qE(foot[0] || 0, yaw, 0, q[ifo]);
    } else {
      const e = L.e || Z3;
      q[iu].copy(q[B.pelvis]).multiply(qE(e[0], 0, 0, _q1)).multiply(qE(0, 0, side * (e[1] || 0), _q2));
      p[il].set(0, -S.UL, 0).applyQuaternion(q[iu]).add(p[iu]);
      q[il].copy(q[iu]).multiply(qE(-(L.knee || 0), 0, 0, _q1));
      p[ifo].set(0, -S.LL, 0).applyQuaternion(q[il]).add(p[il]);
      q[ifo].copy(q[il]).multiply(qE(typeof L.foot === 'number' ? L.foot : 0, 0, 0, _q1));
    }
  }
  // prop
  const pr = P.prop || DEFAULT_PROP;
  const par = pr.parent === 'model' ? -1 : (B[pr.parent] ?? B.handR);
  const pe = pr.e || Z3, pp = pr.pos || Z3;
  qE(pe[0], pe[1], pe[2], q[B.prop]);
  if (par >= 0) {
    p[B.prop].set(pp[0], pp[1], pp[2]).applyQuaternion(q[par]).add(p[par]);
    if (!pr.world) q[B.prop].premultiply(q[par]);
  } else p[B.prop].set(pp[0], pp[1], pp[2]);
  R.scale[B.prop] = pr.scale != null ? pr.scale : 1;
  return R;
}
const DEFAULT_PROP = { parent: 'handR', pos: [0, -0.09, -0.02], e: [0, 0, 0] };

// ---------------------------------------------------------------------------------------------------------------
// pose building blocks
// ---------------------------------------------------------------------------------------------------------------
const HIP_DY = S.hipY - S.pelvisY; // -0.04
/** ankle position from the foot's flat-ground reference (fwd of the body, m) and the foot pitch (deg, + toe up). */
function ankleFrom(fwd, pitch, lift, out) {
  let f = fwd, y = S.ankleY + lift;
  if (pitch < 0) { // heel off: rotation about the ball of the foot
    const th = -pitch * D;
    f += S.ball - (S.ball * cos(th) - S.ankleY * sin(th));
    y += S.ball * sin(th) + S.ankleY * cos(th) - S.ankleY;
  } else if (pitch > 0) { // toe up: rotation about the heel
    const th = pitch * D;
    f += -S.heel + (S.heel * cos(th) - S.ankleY * sin(th));
    y += S.heel * sin(th) + S.ankleY * cos(th) - S.ankleY;
  }
  out[0] = f; out[1] = y;
  return out;
}
const _af = [0, 0];

/**
 * Bipedal gait in place.  ph: 0 = left heel strike, 0.5 = right heel strike.  The stance foot moves backwards at exactly
 * stride * dPhase, so a figure translated at speed = stride * cycles/s does not skate.
 */
function gait(ph, o) {
  const st = o.stride, beta = o.duty, travel = st * beta, front = o.front;
  const legs = [null, null];
  const pelvisYaw = -o.pelvisYaw * cs(ph);
  const leanR = o.list * sn(ph);
  let needDrop = 0;
  const rootX = (o.sway || 0) * -cs(ph, 1, -beta / 2);
  const bob = o.bob * cos(2 * TAU * (ph - o.bobPhase));
  const footInfo = [];
  for (let k = 0; k < 2; k++) {
    const side = k === 0 ? -1 : 1, u = fract(ph + (k === 0 ? 0 : 0.5));
    let fwd, pitch, lift = 0;
    if (u < beta) {
      const s = u / beta;
      fwd = front - travel * s;
      pitch = o.strike * (1 - sstep(0, 0.22, s)) - o.toeOff * sstep(o.heelRise, 1, s);
    } else {
      const s = (u - beta) / (1 - beta);
      const e = 0.5 - 0.5 * cos(Math.PI * Math.pow(s, o.swingSkew || 1));
      fwd = (front - travel) + travel * e;
      lift = o.lift * Math.pow(sin(Math.PI * Math.pow(s, o.liftSkew || 0.8)), 1.2);
      pitch = lerp(-o.toeOff, o.strike, sstep(0.15, 0.9, s)) - (o.swingToe || 0) * sin(Math.PI * s);
    }
    ankleFrom(fwd, pitch, lift, _af);
    footInfo.push({ side, f: _af[0], y: _af[1], pitch });
  }
  // pelvis height: as high as the legs allow (target extension) minus the clip's own crouch
  const hipFwd = o.hipFwd || 0;
  let rootY = S.pelvisY - (o.drop || 0) + bob;
  for (const F of footInfo) {
    // keep the stance leg within reach: lower the pelvis when needed (only matters at the ends of long strides)
    const dx = F.f - hipFwd, maxLen = (S.UL + S.LL) * (o.maxExt || 0.992);
    const dyMax = Math.sqrt(Math.max(0.01, maxLen * maxLen - dx * dx));
    const hipYMax = F.y + dyMax;
    const need = (rootY + HIP_DY) - hipYMax;
    if (need > needDrop) needDrop = need;
  }
  rootY -= needDrop * (o.reachFollow != null ? o.reachFollow : 0.85);
  const w = (o.width || 0.1) / 2;
  for (let k = 0; k < 2; k++) {
    const F = footInfo[k];
    legs[k] = { ik: [F.side * w + rootX * 0.3, F.y, -F.f], foot: [F.pitch, F.side * -(o.toeOut || 6)], pole: [F.side * (o.kneeOut != null ? o.kneeOut : 0.1), 0.0, -1] };
  }
  const armA = o.arm, c = cs(ph);
  const P = {
    root: [rootX, rootY, -hipFwd],
    rootE: [o.lean, pelvisYaw, leanR],
    spine: [o.spineFwd || 0, -pelvisYaw + o.shoulderYaw * cs(ph), -leanR * 0.8],
    head: [(o.lean + (o.spineFwd || 0)) * (o.headUp != null ? o.headUp : 0.7), -o.shoulderYaw * cs(ph) * 0.9, 0],
    armL: { e: [-armA * c + (o.armBias || 0), o.armOut || 5, o.armTwist || 0], el: o.elbow + o.elbowSwing * (-c * 0.5 + 0.5) },
    armR: { e: [armA * c + (o.armBias || 0), o.armOut || 5, o.armTwist || 0], el: o.elbow + o.elbowSwing * (c * 0.5 + 0.5) },
    legL: legs[0], legR: legs[1],
  };
  return P;
}
const WALK = { stride: 1.4, duty: 0.62, front: 0.31, strike: 16, toeOff: 52, heelRise: 0.62, lift: 0.085, liftSkew: 0.7, drop: 0.035, bob: 0.02, bobPhase: 0.27, sway: 0.02, pelvisYaw: 5, list: 2.5, lean: 2, spineFwd: 2, shoulderYaw: 4, arm: 22, armBias: 2, elbow: 10, elbowSwing: 14, width: 0.11, toeOut: 7 };
const RUN = { stride: 2.8, duty: 0.32, front: 0.25, strike: 4, toeOff: 62, heelRise: 0.45, lift: 0.34, liftSkew: 0.6, swingSkew: 0.9, swingToe: 18, drop: 0.07, bob: 0.042, bobPhase: 0.42, sway: 0.01, pelvisYaw: 9, list: 3, lean: 9, spineFwd: 7, shoulderYaw: 9, arm: 40, armBias: 6, armOut: 9, armTwist: 18, elbow: 78, elbowSwing: 16, width: 0.07, toeOut: 3, maxExt: 0.985 };
const SPRINT = { ...RUN, stride: 2.4, duty: 0.34, front: 0.3, drop: 0.2, bob: 0.03, lean: 16, spineFwd: 26, headUp: -0.75, arm: 34, elbow: 85, lift: 0.3, maxExt: 0.93 };

const standLegs = (w = 0.2, toe = 9, fz = 0) => ({ legL: { ik: [-w / 2, S.ankleY, fz], foot: [0, toe] }, legR: { ik: [w / 2, S.ankleY, -fz], foot: [0, -toe] } });
const hangArm = (fwd = 2, out = 5, el = 8, tw = 0) => ({ e: [fwd, out, tw], el });

/** numeric blend of two pose specs that use the same limb modes. */
function mixPose(a, b, w) {
  if (w <= 0) return a; if (w >= 1) return b;
  const mixV = (x, y) => (x && y ? x.map((v, i) => lerp(v, y[i] != null ? y[i] : v, w)) : (w < 0.5 ? x : y));
  const mixL = (x, y) => {
    if (!x || !y) return w < 0.5 ? x : y;
    if (!!x.ik !== !!y.ik) return w < 0.5 ? x : y;
    const o = {};
    for (const k of new Set([...Object.keys(x), ...Object.keys(y)])) {
      const u = x[k], v = y[k];
      if (Array.isArray(u) || Array.isArray(v)) o[k] = mixV(u || v, v || u);
      else if (typeof u === 'number' || typeof v === 'number') o[k] = lerp(u || 0, v || 0, w);
      else o[k] = w < 0.5 ? u : v;
    }
    return o;
  };
  return {
    root: mixV(a.root || REST_PIVOT[0], b.root || REST_PIVOT[0]), rootE: mixV(a.rootE || Z3, b.rootE || Z3), spine: mixV(a.spine || Z3, b.spine || Z3), head: mixV(a.head || Z3, b.head || Z3),
    armL: mixL(a.armL, b.armL), armR: mixL(a.armR, b.armR), legL: mixL(a.legL, b.legL), legR: mixL(a.legR, b.legR), prop: w < 0.5 ? a.prop : b.prop,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// the clips
// ---------------------------------------------------------------------------------------------------------------
const breathe = (ph, k = 1) => 0.6 * sn(ph, k);

function idlePose(ph) {
  // relaxed stand: weight shifts from one leg to the other, the shoulders counter it, the head wanders
  const sh = sn(ph), sl = sn(ph, 2, 0.13);
  return {
    root: [0.028 * sh, S.pelvisY - 0.012 - 0.006 * Math.abs(sh), 0.004 * sl], rootE: [1, 2 * sh, 3.2 * sh],
    spine: [2 + breathe(ph, 3), -3 * sh, -4 * sh], head: [2 * sn(ph, 1, 0.3), 14 * sn(ph, 1, 0.2) + 5 * sn(ph, 3, 0.4), 0],
    armL: hangArm(3 + 2 * sl, 6, 12), armR: hangArm(1 - 2 * sl, 6, 14),
    ...standLegs(0.24, 12, 0.02),
  };
}
function easePose(ph) {
  // parade rest: feet apart, hands clasped behind the back
  const b = breathe(ph, 2);
  return {
    root: [0.004 * sn(ph), S.pelvisY - 0.008, 0], rootE: [0, 0, 0], spine: [-2 + b, 0, 0], head: [1, 3 * sn(ph, 1, 0.3), 0],
    armL: { ik: [-0.05, 0.985, 0.135], pole: [-1, 0.1, 0.5] }, armR: { ik: [0.05, 0.985, 0.135], pole: [1, 0.1, 0.5] },
    ...standLegs(0.3, 10),
  };
}
function attentionPose(ph) {
  const b = breathe(ph, 2);
  return {
    root: [0, S.pelvisY - 0.002, 0], spine: [-3 + b * 0.6, 0, 0], head: [2, 0, 0],
    armL: hangArm(0, 3.5, 4), armR: hangArm(0, 3.5, 4),
    ...standLegs(0.1, 22),
  };
}
const SALUTE_HAND = [0.2, 1.585, -0.105], HANG_R = [S.shX + 0.02, S.shY - 0.545, 0.01];
function salutePose(ph) {
  // 0..0.25 raise, 0.25..0.75 hold, 0.75..1 lower
  const w = ph < 0.25 ? sstep(0, 0.25, ph) : ph > 0.75 ? 1 - sstep(0.75, 1, ph) : 1;
  const P = attentionPose(ph * 2);
  // the hand travels up an arc in front of the body
  const arc = sin(Math.PI * w) * 0.13;
  P.armR = {
    ik: [lerp(HANG_R[0], SALUTE_HAND[0], w) + arc * 0.5, lerp(HANG_R[1], SALUTE_HAND[1], w), lerp(HANG_R[2], SALUTE_HAND[2], w) - arc],
    pole: [lerp(0.3, 1, w), lerp(-0.2, -0.32, w), lerp(1, 0.1, w)],
  };
  P.head = [2 + 1 * w, 0, 0];
  return P;
}
function lookUpPose(ph) {
  // head back, a hand shading the eyes, slowly following something across the sky
  const tr = sn(ph), b = sn(ph, 2, 0.1);
  return {
    root: [0.012 * tr, S.pelvisY - 0.012, 0.02], rootE: [-3, 9 * tr, 1.5 * tr], spine: [-9 + b, 10 * tr, 0], head: [30 + 5 * b, 12 * tr, 0],
    armL: { ik: [-0.12 - 0.03 * tr, 1.6, -0.2], pole: [-1, -0.35, 0.1] }, armR: hangArm(2, 7, 16),
    ...standLegs(0.3, 12, 0.04),
  };
}
function pointSkyPose(ph) {
  const tr = sn(ph), b = sn(ph, 3, 0.2);
  const a = (-12 + 24 * tr) * D, el = (52 + 6 * b) * D;
  const r = 0.545, sx = S.shX, sy = S.shY - 0.02;
  return {
    root: [0, S.pelvisY - 0.014, 0.02], rootE: [-3, 6 * tr, 0], spine: [-8, 8 * tr, -2], head: [30 + 3 * b, 10 * tr, 0],
    armR: { ik: [sx + r * cos(el) * sin(a) * 1.0 + 0.02, sy + r * sin(el), -r * cos(el) * cos(a)], pole: [0.6, -1, 0.4] },
    armL: { e: [4, 20, 30], el: 70 },
    ...standLegs(0.32, 12, 0.05),
  };
}
function directPose(ph) {
  // giving orders: the right arm thrown out level and swept toward where the men are to go, twice per loop; the left beckons
  const u = fract(ph * 2), out = sstep(0.05, 0.25, u) * (1 - sstep(0.7, 0.95, u)), tr = sn(ph), a = (-25 + 50 * (0.5 + 0.5 * sn(ph, 1, 0.2))) * D;
  const r = lerp(0.3, 0.545, out), sy = S.shY - 0.03;
  return {
    root: [0.01 * tr, S.pelvisY - 0.016, 0.01], rootE: [3, 10 * tr, 0], spine: [5, 10 * tr, 0], head: [0, 14 * tr, 0],
    armR: { ik: [S.shX + r * sin(a) + 0.03, lerp(1.0, sy + 0.04, out), -r * cos(a) * lerp(0.5, 1, out)], pole: [0.8, -1, 0.3] },
    armL: { e: [18 + 14 * out, 12, 30], el: 60 + 25 * out },
    ...standLegs(0.36, 14, 0.06),
  };
}
function climbPose(ph) {
  // vertical ladder in front (-Z): diagonal limbs move together, 0.6 m (two rungs) per cycle
  const rise = 0.6, duty = 0.62;
  const limb = (u, top) => {
    u = fract(u);
    if (u < duty) return [top - rise * (u / duty) * duty / 1.0 * (1 / duty) * duty, 0]; // gripping: moves down with the body's climb
    const s = (u - duty) / (1 - duty);
    return [top - rise * duty + rise * duty * (0.5 - 0.5 * cos(Math.PI * s)), sin(Math.PI * s)];
  };
  const hl = limb(ph, 1.86), hr = limb(ph + 0.5, 1.86), fl = limb(ph + 0.5, 0.56), fr = limb(ph, 0.56);
  const sw = sn(ph);
  return {
    root: [0.02 * sw, 0.9, 0.0], rootE: [5, 3 * sw, 2 * sw], spine: [3, -4 * sw, 0], head: [22, 0, 0],
    armL: { ik: [-0.2, hl[0], -0.36 + 0.06 * hl[1]], pole: [-0.7, -1, 0.3] }, armR: { ik: [0.2, hr[0], -0.36 + 0.06 * hr[1]], pole: [0.7, -1, 0.3] },
    legL: { ik: [-0.14, fl[0], -0.2 + 0.07 * fl[1]], foot: [-8, 4], pole: [-0.45, 0, -1] }, legR: { ik: [0.14, fr[0], -0.2 + 0.07 * fr[1]], foot: [-8, -4], pole: [0.45, 0, -1] },
  };
}
function crouchPose(ph) {
  // taking cover: down on the right knee, bent over, arms over the head; glances up now and then
  const g = bump(ph, 0.55, 0.16), tr = sn(ph, 3);
  return {
    root: [0.0, 0.5 + 0.004 * tr, 0.06], rootE: [14, 0, 0], spine: [40 - 12 * g, 3 * tr * 0.3, 0], head: [-6 + 40 * g, 16 * g, 0],
    armL: { ik: [-0.13, 0.5 + 0.63 - 0.12 * g * 0 + 0.18, -0.42 + 0.0], pole: [-1, -0.4, -0.2] }, armR: { ik: [0.13, 0.5 + 0.63 + 0.17, -0.44], pole: [1, -0.4, -0.2] },
    legL: { ik: [-0.13, S.ankleY, -0.26], foot: [0, 8], pole: [-0.25, 0, -1] }, legR: { ik: [0.11, 0.1, 0.36], foot: [-62, -4], pole: [0.2, -0.3, -1] },
  };
}
function pronePose(ph) {
  // flat on the face, hands over the head
  const b = sn(ph, 2);
  return {
    root: [0, 0.125, 0.2], rootE: [88, 0, 0], spine: [-4 + 0.5 * b, 0, 0], head: [-6, 24, 0],
    armL: { e: [168, 26, 40], el: 108 }, armR: { e: [166, 30, 40], el: 112 },
    legL: { e: [-3, 10], knee: 6, foot: -62 }, legR: { e: [-2, 12], knee: 8, foot: -62 },
  };
}
function jumpPose(ph) {
  // feet-first jump over the side: crouch, spring, fall with the legs coming together and the arms up, brace for entry
  const crouch = bump(ph, 0.07, 0.09), air = sstep(0.14, 0.3, ph), fl = sn(ph, 3) * air, tuck = air * (1 - sstep(0.7, 0.95, ph));
  return {
    root: [0, S.pelvisY - 0.2 * crouch, 0], rootE: [10 * crouch + 5 * air, 0, 3 * fl], spine: [22 * crouch - 4 * air, 0, 0], head: [-10 * air + 6, 0, 0],
    armL: { e: [-30 * crouch + 150 * air + 14 * fl, 20 + 20 * air, 0], el: 30 + 30 * tuck },
    armR: { e: [-30 * crouch + 140 * air - 14 * fl, 22 + 22 * air, 0], el: 30 + 35 * tuck },
    legL: { e: [42 * crouch + 26 * tuck + 6 * fl, 4], knee: 80 * crouch + 48 * tuck, foot: -8 - 45 * air }, legR: { e: [42 * crouch + 10 * tuck - 6 * fl, 4], knee: 80 * crouch + 30 * tuck, foot: -8 - 45 * air },
  };
}
function divePose(ph) {
  // head-first dive: crouch, launch, rotate forward with the arms extended, legs straight
  const crouch = bump(ph, 0.07, 0.09), air = sstep(0.12, 0.3, ph), rot = sstep(0.14, 0.85, ph);
  return {
    root: [0, S.pelvisY - 0.22 * crouch + 0.0, -0.1 * air], rootE: [30 * crouch + 148 * rot, 0, 0], spine: [20 * crouch - 6 * air, 0, 0], head: [-12 + 22 * air, 0, 0],
    armL: { e: [-40 * crouch + 172 * air, 6, 0], el: 20 * (1 - air) + 6 }, armR: { e: [-40 * crouch + 172 * air, 6, 0], el: 20 * (1 - air) + 6 },
    legL: { e: [45 * crouch - 6 * air, 4], knee: 85 * crouch + 8 * air, foot: -8 - 50 * air }, legR: { e: [45 * crouch - 4 * air, 4], knee: 85 * crouch + 4 * air, foot: -8 - 50 * air },
  };
}
function fallPose(ph) {
  // uncontrolled fall: body tumbling slowly, limbs flailing
  const a = sn(ph), b = cs(ph), c = sn(ph, 2, 0.2);
  return {
    root: [0, S.pelvisY, 0], rootE: [38 + 20 * a, 14 * b, 16 * c], spine: [8 + 8 * c, 8 * a, 0], head: [10, 0, 0],
    armL: { e: [100 + 50 * a, 50 + 20 * c, 0], el: 30 + 20 * b }, armR: { e: [80 - 50 * b, 55 - 20 * c, 0], el: 35 - 20 * a },
    legL: { e: [22 + 28 * b, 14], knee: 40 + 30 * a, foot: -30 }, legR: { e: [16 - 28 * a, 16], knee: 46 - 30 * b, foot: -30 },
  };
}
function swimPose(ph) {
  // front crawl.  Right arm: pull 0..0.55 (through the water), recover 0.55..1 (over it).  Left arm half a cycle later.
  const warp = (u) => { u = fract(u); return u < 0.55 ? 0.5 * u / 0.55 : 0.5 + 0.5 * (u - 0.55) / 0.45; };
  const arm = (u) => {
    const w = warp(u), rec = sstep(0.5, 0.62, w) * (1 - sstep(0.86, 1, w));
    return { e: [180 - 360 * w, 12 + 16 * rec + 8 * bump(w, 0.25, 0.25), 20 * rec], el: 8 + 26 * bump(w, 0.26, 0.2) + 72 * rec };
  };
  const roll = -24 * cos(TAU * (warp(ph) - 0.75));
  const breath = bump(warp(ph), 0.74, 0.17);
  const kick = (off) => ({ e: [-7 + 13 * sn(ph, 3, off), 5], knee: 12 + 12 * sn(ph, 3, off + 0.2), foot: -58 });
  return {
    root: [0, -0.17 + 0.015 * sn(ph, 2), 0.2], rootE: [83, 0, roll], spine: [-6, 0, -roll * 0.25], head: [38 - 26 * breath, -62 * breath, 0],
    armR: arm(ph), armL: arm(ph + 0.5), legL: kick(0), legR: kick(0.5),
    prop: { parent: 'model', pos: [0, -3, 0], scale: 0 },
  };
}
function treadPose(ph) {
  // vertical in the water, chin just clear, hands sculling at the surface
  const b = sn(ph, 2), a = TAU * ph;
  const hand = (side) => [side * (0.4 + 0.1 * cos(a * 2 + (side > 0 ? 0 : 1.3))), -0.09 + 0.02 * sin(a * 4), -0.2 + 0.13 * sin(a * 2 + (side > 0 ? 0 : 1.3))];
  return {
    root: [0.02 * sn(ph), -0.5 + 0.03 * b, 0], rootE: [8, 5 * sn(ph), 0], spine: [-4, 0, 0], head: [14 - 5 * b, 12 * sn(ph, 1, 0.3), 0],
    armL: { ik: hand(-1), pole: [-0.4, -1, 0.5] }, armR: { ik: hand(1), pole: [0.4, -1, 0.5] },
    legL: { e: [28 + 22 * sn(ph, 2), 20], knee: 62 + 26 * cs(ph, 2), foot: -30 }, legR: { e: [28 + 22 * sn(ph, 2, 0.5), 20], knee: 62 + 26 * cs(ph, 2, 0.5), foot: -30 },
    prop: { parent: 'model', pos: [0, -3, 0], scale: 0 },
  };
}
function clingPose(ph) {
  // arms over a floating plank, head low, legs trailing
  const b = sn(ph), k = sn(ph, 2, 0.2);
  return {
    root: [0, -0.4 + 0.02 * b, 0.22], rootE: [34, 4 * k, 3 * b], spine: [-6, 0, 0], head: [22 + 6 * k, 14 * sn(ph, 1, 0.4), 0],
    armL: { ik: [-0.2, 0.07 + 0.015 * b, -0.37], pole: [-1, -0.5, 0.3] }, armR: { ik: [0.17, 0.07 + 0.015 * b, -0.42], pole: [1, -0.5, 0.3] },
    legL: { e: [10 + 10 * k, 8], knee: 22 + 10 * b, foot: -40 }, legR: { e: [4 - 10 * k, 8], knee: 26 - 10 * b, foot: -40 },
    prop: { parent: 'model', pos: [0.0, 0.015 + 0.015 * b, -0.52], e: [0, 12, 2 * k] },
  };
}
function floatDeadPose(v) {
  // face down, arms and legs hanging: pose family, v picks the variant
  const a = sn(v), b = cs(v, 2), c = sn(v, 3, 0.2);
  return {
    root: [0, -0.2, 0.1], rootE: [84 + 4 * a, 10 * b, 10 * c], spine: [12 + 6 * b, 6 * a, 0], head: [-24, 20 * a, 0],
    armL: { e: [120 + 30 * a, 40 + 20 * b, 0], el: 30 + 20 * c }, armR: { e: [100 - 30 * b, 46 + 20 * a, 0], el: 36 - 20 * c },
    legL: { e: [14 + 8 * c, 12 + 6 * a], knee: 20 + 10 * b, foot: -40 }, legR: { e: [10 - 8 * a, 14 + 6 * b], knee: 24 - 10 * c, foot: -40 },
    prop: { parent: 'model', pos: [0, -3, 0], scale: 0 },
  };
}
const GUN_PIVOT_Y = 1.36;
function gunnerPose(ph) {
  // standing at a pedestal machine gun elevated ~40 deg: hands on the spade grips, leaning back, tracking slowly
  const tr = sn(ph), el = 6 * sn(ph, 2, 0.15);
  const yaw = 20 * tr, c = cos(yaw * D), s = sin(yaw * D);
  const gp = (x, y, z) => { const zz = z + 0.6; return [x * c + zz * s * -1, y, -0.6 + (zz * c + x * s)]; }; // rotate grips about the pedestal (0, *, -0.6)
  return {
    root: [0.03 * tr, S.pelvisY - 0.1, 0.03], rootE: [-7, yaw * 0.45, 0], spine: [-11 - el * 0.3, yaw * 0.5, 0], head: [20 + el, 0, 3],
    armL: { ik: gp(-0.085, 1.2 - 0.004 * el, -0.345), pole: [-1, -0.6, 0.4] }, armR: { ik: gp(0.085, 1.2 - 0.004 * el, -0.345), pole: [1, -0.6, 0.4] },
    legL: { ik: [-0.2, S.ankleY, -0.12], foot: [0, 14], pole: [-0.25, 0, -1] }, legR: { ik: [0.2, S.ankleY, 0.2], foot: [0, -20], pole: [0.3, 0, -1] },
    // the gun (prop 'mg'): pivot on the pedestal head 0.6 m in front of the gunner, breech toward the grips, elevated ~38 deg
    prop: { parent: 'model', pos: [0, GUN_PIVOT_Y, -0.6], e: [38 + el, -yaw, 0] },
  };
}
function loaderPose(ph) {
  // passing shells: take one from the left (low), swing it across, hand it on to the right at chest height, come back empty
  const carry = sstep(0.05, 0.16, ph) * (1 - sstep(0.52, 0.6, ph));
  const sweep = ph < 0.6 ? sstep(0.12, 0.5, ph) : 1 - sstep(0.66, 0.96, ph); // 0 = left pick-up, 1 = right hand-off
  const yaw = lerp(55, -50, sweep), c = cos(yaw * D), s = sin(yaw * D);
  const reach = 0.36 + 0.1 * bump(ph, 0.08, 0.08) + 0.12 * bump(ph, 0.54, 0.08);
  const hy = lerp(0.98, 1.2, sweep) - 0.12 * bump(ph, 0.06, 0.07);
  const cx = -s * reach, cz = -c * reach;
  const dip = bump(ph, 0.06, 0.09);
  return {
    root: [0.03 * (0.5 - sweep), S.pelvisY - 0.07 - 0.08 * dip, 0], rootE: [5 + 6 * dip, yaw * 0.35, 0], spine: [12 + 10 * dip, yaw * 0.55, 0], head: [0, yaw * 0.15, 0],
    armL: { ik: [cx - c * 0.14, hy, cz + s * 0.14], pole: [-0.8, -0.8, 0.5] }, armR: { ik: [cx + c * 0.14, hy + 0.02, cz - s * 0.14], pole: [0.8, -0.8, 0.5] },
    ...standLegs(0.46, 16, 0.03),
    prop: { parent: 'model', pos: [cx, hy + 0.06, cz], e: [8, yaw + 90, 0], scale: carry > 0.5 ? 1 : 0 },
  };
}
function carryPose(ph) {
  // carrying an ammunition box against the belly: short quick steps, leaning back against the load
  const P = gait(ph, { ...WALK, stride: 1.25, lean: -3, spineFwd: -3, arm: 0, shoulderYaw: 1.5, bob: 0.018, drop: 0.05 });
  const y = P.root[1] + 0.07;
  P.armL = { ik: [-0.2, y, -0.27], pole: [-1, -0.5, 0.6] }; P.armR = { ik: [0.2, y, -0.27], pole: [1, -0.5, 0.6] };
  P.prop = { parent: 'model', pos: [P.root[0], y + 0.02, -0.33], e: [0, 0, 0] };
  return P;
}
function stretcherPose(ph, front) {
  const P = gait(ph, { ...WALK, stride: 1.2, lean: 4, spineFwd: 4, arm: 0, shoulderYaw: 1, bob: 0.012, sway: 0.012, drop: 0.045 });
  const y = P.root[1] - 0.2, z = front ? 0.08 : -0.1;
  P.armL = { ik: [-0.27, y, z], pole: [-1, 0, front ? 0.2 : 0.8] }; P.armR = { ik: [0.27, y, z], pole: [1, 0, front ? 0.2 : 0.8] };
  P.prop = { parent: 'model', pos: [0, y - 0.035, front ? 0.975 : -0.975], e: [0, 0, 0] };
  return P;
}
function pushPose(ph) {
  // shoving something heavy (an aircraft, a boat): body at 40 deg, arms straight ahead, legs driving
  const P = gait(ph, { ...WALK, stride: 1.1, duty: 0.66, front: 0.12, lean: 22, spineFwd: 20, arm: 0, drop: 0.14, bob: 0.014, toeOff: 58, headUp: -0.6, maxExt: 0.97 });
  const y = P.root[1] + 0.3;
  P.armL = { ik: [-0.2, y, -0.78], pole: [-1, -0.6, 0.2] }; P.armR = { ik: [0.2, y + 0.02, -0.78], pole: [1, -0.6, 0.2] };
  return P;
}
function waveCapPose(ph) {
  // cap swung in circles overhead (two turns per loop), up on the toes, the other fist pumping
  const a = TAU * ph * 2, b = sn(ph, 2), up = 0.5 + 0.5 * sn(ph, 2, 0.1);
  return {
    root: [0.01 * b, S.pelvisY - 0.012 + 0.016 * up, 0], rootE: [-2, 5 * sn(ph), 0], spine: [-7, 6 * b, -3], head: [16, 5 * b, 0],
    armR: { ik: [0.26 + 0.2 * cos(a), 1.99 + 0.05 * sin(a), -0.06 + 0.2 * sin(a)], pole: [1, -0.4, 0.3] },
    armL: { e: [28 + 22 * up, 14, 30], el: 88 + 20 * up },
    legL: { ik: [-0.14, S.ankleY + 0.02 * up, 0.02], foot: [-14 * up, 10] }, legR: { ik: [0.14, S.ankleY + 0.02 * up, -0.02], foot: [-14 * up, -10] },
    prop: { parent: 'handR', pos: [0, -0.13, 0], e: [90, 0, 0] },
  };
}
function cheerPose(ph) {
  // "banzai": both arms thrown up together, twice per loop
  const u = fract(ph * 2), up = sstep(0.05, 0.3, u) * (1 - sstep(0.62, 0.95, u));
  const hy = lerp(1.12, 2.06, up), hx = lerp(0.24, 0.3, up), hz = lerp(-0.22, -0.04, up);
  return {
    root: [0, S.pelvisY - 0.03 + 0.03 * up, 0], rootE: [1 - 4 * up, 0, 0], spine: [2 - 9 * up, 0, 0], head: [4 + 16 * up, 0, 0],
    armL: { ik: [-hx, hy, hz], pole: [-1, -0.7, 0.3] }, armR: { ik: [hx, hy, hz], pole: [1, -0.7, 0.3] },
    legL: { ik: [-0.13, S.ankleY + 0.022 * up, 0], foot: [-16 * up, 10] }, legR: { ik: [0.13, S.ankleY + 0.022 * up, 0], foot: [-16 * up, -10] },
  };
}
const SEAT = 0.42;
function sitPose(ph) {
  // on a thwart / bench: hands on the knees, looking about
  const b = sn(ph, 2), h = sn(ph, 1, 0.2);
  return {
    root: [0, SEAT + 0.1, 0.06], rootE: [-4, 0, 0], spine: [12 + b, 3 * h, 0], head: [-2, 22 * h, 0],
    armL: { ik: [-0.15, SEAT + 0.17, -0.3], pole: [-1, -0.2, 0.6] }, armR: { ik: [0.15, SEAT + 0.17, -0.3], pole: [1, -0.2, 0.6] },
    legL: { ik: [-0.13, S.ankleY, -0.4], foot: [0, 6], pole: [-0.1, 1, -0.6] }, legR: { ik: [0.13, S.ankleY, -0.42], foot: [0, -6], pole: [0.1, 1, -0.6] },
  };
}
function sitGroundPose(v) {
  // sitting on the deck / ground, knees drawn up, arms round them - a spent survivor.  Pose family.
  const a = sn(v), b = cs(v, 2);
  return {
    root: [0, 0.14, 0.18], rootE: [-16 + 4 * a, 0, 0], spine: [34 + 6 * b, 4 * a, 0], head: [-14 - 10 * b, 10 * a, 0],
    armL: { ik: [-0.12, 0.42 + 0.04 * a, -0.34], pole: [-1, -0.3, 0.5] }, armR: { ik: [0.12, 0.44 - 0.04 * a, -0.34], pole: [1, -0.3, 0.5] },
    legL: { ik: [-0.12, S.ankleY, -0.44 - 0.05 * a], foot: [0, 8], pole: [-0.15, 1, -0.3] }, legR: { ik: [0.12, S.ankleY, -0.42 + 0.05 * b], foot: [0, -8], pole: [0.15, 1, -0.3] },
  };
}
function operatePose(ph) {
  // seated at a scope / console: leaning in, hands on the controls, small adjustments
  const a = sn(ph, 2), b = sn(ph, 3, 0.3);
  return {
    root: [0, SEAT + 0.1, 0.06], rootE: [4, 0, 0], spine: [22 + a, 0, 0], head: [-2 + 3 * b, 6 * sn(ph), 0],
    armL: { ik: [-0.2 + 0.02 * b, SEAT + 0.42, -0.5], pole: [-1, -0.7, 0.4] }, armR: { ik: [0.18, SEAT + 0.36 + 0.03 * a, -0.52 + 0.02 * b], pole: [1, -0.7, 0.4] },
    legL: { ik: [-0.13, S.ankleY, -0.36], foot: [0, 6], pole: [-0.1, 1, -0.6] }, legR: { ik: [0.13, S.ankleY, -0.32], foot: [0, -6], pole: [0.1, 1, -0.6] },
  };
}
function phonePose(ph, seated) {
  // a handset held to the right ear, listening; the free hand rests (on the table when seated)
  const P = seated ? sitPose(ph) : idlePose(ph * 0.5), ry = P.root[1], nod = sn(ph, 2, 0.1);
  P.head = [-3 + 3 * nod, -8, 6];
  P.armR = { ik: [0.115 + P.root[0], ry + 0.69, -0.075 + (seated ? -0.05 : 0)], pole: [1, -0.75, 0.15] };
  if (seated) { P.spine = [16, 0, 0]; P.armL = { ik: [-0.2, SEAT + 0.36, -0.42], pole: [-1, -0.6, 0.4] }; }
  P.prop = seated ? { parent: 'model', pos: [0, 0, 0], e: [0, 0, 0] } : { parent: 'model', pos: [0.105 + P.root[0], ry + 0.66, -0.1], e: [78, 10, 0] };
  return P;
}
function rowPose(ph, side) {
  // single-banked pulling boat: one oar per man.  0 = catch (reaching forward, i.e. toward the stern he faces), drive to 0.45, recover.
  const drive = ph < 0.45 ? sstep(0, 0.45, ph) : 1 - sstep(0.5, 1, ph); // 0 at the catch, 1 at the finish
  const lean = lerp(30, -16, drive), hz = lerp(-0.66, -0.26, drive), feather = ph < 0.45 ? 0 : sin(Math.PI * (ph - 0.45) / 0.55);
  const hy = SEAT + 0.36 + 0.06 * feather - 0.02 * drive;
  // oar: pivots at the oarlock outboard; inboard end in the hands
  const lock = [side * 0.82, SEAT + 0.3, -0.42], grip = [side * 0.1, hy, hz];
  const ox = lock[0] - grip[0], oy = lock[1] - grip[1], oz = lock[2] - grip[2], ol = Math.hypot(ox, oy, oz);
  const yaw = Math.atan2(-ox, -oz) / D, pitch = Math.asin(oy / ol) / D;
  const mid = 1.55; // oar centre measured from the grip
  return {
    root: [0, SEAT + 0.1, 0.1], rootE: [0, 0, 0], spine: [lean, side * -4 * drive, 0], head: [lean * 0.5, 0, 0],
    armL: { ik: [grip[0] - 0.11, hy, hz], pole: [-1, -0.9, 0.3] }, armR: { ik: [grip[0] + 0.11, hy, hz], pole: [1, -0.9, 0.3] },
    legL: { ik: [-0.12, 0.12, -0.52], foot: [18, 5], pole: [-0.15, 1, -0.4] }, legR: { ik: [0.12, 0.12, -0.52], foot: [18, -5], pole: [0.15, 1, -0.4] },
    prop: { parent: 'model', pos: [grip[0] + ox / ol * mid, grip[1] + oy / ol * mid, grip[2] + oz / ol * mid], e: [pitch, yaw, 0] },
  };
}
function lieWoundedPose(ph) {
  // on the back, one knee drawn up, a hand on the chest; the head rolls, the free arm lifts weakly
  const a = sn(ph), b = bump(ph, 0.6, 0.2);
  return {
    root: [0, 0.115, 0.25], rootE: [-88, 0, 2 * a], spine: [-3, 0, 0], head: [-8, 26 * a, 0],
    armL: { e: [12 + 30 * b, 24, 20], el: 30 + 50 * b }, armR: { e: [34, 8, 62], el: 96 },
    legL: { e: [4, 9], knee: 6, foot: -28 }, legR: { e: [44 + 6 * a, 6], knee: 84 + 10 * a, foot: -8 },
  };
}
function lieDeadPose(v) {
  // pose family: v < 0.5 face down, v >= 0.5 on the back; limbs where they fell
  const a = sn(v, 2), b = cs(v, 3), c = sn(v, 5, 0.1);
  if (v < 0.5) {
    return {
      root: [0, 0.125, 0.2], rootE: [88, 0, 4 * a], spine: [-3 + 3 * b, 8 * a, 6 * c], head: [-8, 50 * a + 20, 0],
      armL: { e: [120 + 45 * a, 40 + 25 * b, 30], el: 50 + 40 * c }, armR: { e: [30 + 60 * b * b, 22 + 14 * c, 20], el: 24 + 30 * a * a },
      legL: { e: [-3 + 4 * c, 10 + 8 * a], knee: 8 + 30 * Math.max(0, b), foot: -60 }, legR: { e: [-2, 14 - 6 * a], knee: 10 + 40 * Math.max(0, -b), foot: -60 },
    };
  }
  return {
    root: [0, 0.115, 0.25], rootE: [-88, 0, 4 * a], spine: [-4 + 3 * b, 6 * a, 5 * c], head: [-10, 40 * b, 0],
    armL: { e: [20 + 110 * Math.max(0, a), 40 + 30 * b * b, 0], el: 20 + 50 * c * c }, armR: { e: [14 + 20 * c, 34 + 30 * a * a, 0], el: 16 + 40 * b * b },
    legL: { e: [6 + 20 * Math.max(0, c), 12 + 6 * a], knee: 12 + 50 * Math.max(0, c), foot: -30 }, legR: { e: [2, 16 - 6 * b], knee: 6 + 16 * a * a, foot: -30 },
  };
}
function collapsePose(ph, back) {
  // hit while upright: the knees go, the body folds and pitches onto the ground (ends exactly on lieDead(0.1) / lieDead(0.6))
  const end = lieDeadPose(back ? 0.6 : 0.1);
  const start = { root: [0, S.pelvisY - 0.04, 0], rootE: [back ? -2 : 6, 0, 0], spine: [back ? -8 : 10, 0, 0], head: [0, 0, 0], armL: { e: [10, 14, 0], el: 40 }, armR: { e: [-14, 12, 0], el: 50 }, legL: { e: [14, 4], knee: 18, foot: 0 }, legR: { e: [-10, 4], knee: 24, foot: -10 } };
  const mid = back
    ? { root: [0, 0.52, 0.2], rootE: [-40, 8, 6], spine: [20, 0, 0], head: [-20, 0, 0], armL: { e: [-40, 40, 0], el: 40 }, armR: { e: [-30, 50, 0], el: 30 }, legL: { e: [70, 10], knee: 100, foot: -10 }, legR: { e: [50, 12], knee: 90, foot: -10 } }
    : { root: [0, 0.48, -0.1], rootE: [36, -8, 8], spine: [28, 10, 0], head: [-10, 0, 0], armL: { e: [70, 30, 0], el: 70 }, armR: { e: [50, 26, 0], el: 80 }, legL: { e: [50, 8], knee: 108, foot: -30 }, legR: { e: [30, 10], knee: 100, foot: -40 } };
  const w = ph * ph * (3 - 2 * ph);
  return w < 0.5 ? mixPose(start, mid, sstep(0, 0.5, w)) : mixPose(mid, end, sstep(0.5, 1, w));
}
function playPose(ph) {
  // bandsman: instrument up, elbows out, a slight dip on each beat (four beats per loop)
  const beat = Math.pow(0.5 + 0.5 * cs(ph, 4), 3), sw = sn(ph);
  return {
    root: [0.004 * sw, S.pelvisY - 0.004 - 0.008 * beat, 0], spine: [-3, 2 * sw, 0], head: [3, 0, 0],
    armL: { ik: [-0.1, 1.4, -0.3], pole: [-1, -0.5, 0.1] }, armR: { ik: [0.09, 1.45, -0.21], pole: [1, -0.45, 0.1] },
    ...standLegs(0.16, 20),
    prop: { parent: 'model', pos: [0.0, 1.47 - 0.008 * beat, -0.36], e: [-4, 0, 0] },
  };
}
function slidePose(ph) {
  // sliding down a steep deck on the back / seat, arms scrabbling for a hold
  const a = sn(ph, 2), b = cs(ph, 2);
  return {
    root: [0, 0.2, 0.1], rootE: [-44, 0, 6 * a], spine: [20, 4 * a, 0], head: [-8, 0, 0],
    armL: { e: [-20 + 40 * a, 60 + 15 * b, 0], el: 40 + 20 * b }, armR: { e: [-10 - 40 * a, 64 - 15 * b, 0], el: 46 - 20 * b },
    legL: { e: [60 + 12 * b, 12], knee: 40 + 24 * a, foot: 10 }, legR: { e: [52 - 12 * b, 14], knee: 30 - 24 * a, foot: 10 },
  };
}
function kneelPose(ph) {
  // on both knees over a casualty / a job on the deck, hands working low in front
  const a = sn(ph, 2), b = sn(ph, 3, 0.2);
  return {
    root: [0, 0.47, 0.1], rootE: [10, 0, 0], spine: [38 + 4 * a, 5 * b, 0], head: [-18, 0, 0],
    armL: { ik: [-0.16 + 0.03 * b, 0.3 + 0.05 * a, -0.5], pole: [-1, 0.2, 0.3] }, armR: { ik: [0.15, 0.28 - 0.05 * a, -0.46 + 0.04 * b], pole: [1, 0.2, 0.3] },
    legL: { ik: [-0.12, 0.09, 0.42], foot: [-70, 4], pole: [-0.15, -0.5, -1] }, legR: { ik: [0.12, 0.09, 0.42], foot: [-70, -4], pole: [0.15, -0.5, -1] },
  };
}
function fireRiflePose(ph) {
  // standing, rifle at the shoulder aimed high, swinging with the target; fires at 0.3 (kick), works the bolt 0.42..0.7
  const tr = sn(ph), kick = bump(ph, 0.31, 0.035), bolt = bump(ph, 0.56, 0.14);
  const yaw = 14 * tr, el = 44 + 6 * sn(ph, 1, 0.3) - 16 * bolt;
  const cy = cos((yaw - 6) * D), sy = sin((yaw - 6) * D), ce = cos(el * D), se = sin(el * D);
  const dir = [-sy * ce, se, -cy * ce];
  const butt = [0.15 - 0.02 * kick, 1.41, -0.02 + 0.035 * kick];
  const at = (d, dx = 0, dy = 0) => [butt[0] + dir[0] * d + dx, butt[1] + dir[1] * d + dy, butt[2] + dir[2] * d];
  return {
    root: [0, S.pelvisY - 0.03, 0.03 + 0.01 * kick], rootE: [-5 - 2 * kick, 28 + yaw * 0.5, 0], spine: [-10 - el * 0.1, -18 + yaw * 0.5, 0], head: [el * 0.6, -6, 10],
    armL: { ik: at(0.6, 0, -0.04), pole: [-0.5, -1, 0.2] },
    armR: { ik: bolt > 0.05 ? at(0.3 - 0.07 * sin(Math.PI * bolt), 0.04, 0.02) : at(0.24, 0.02, -0.05), pole: [1, -0.5, 0.4] },
    legL: { ik: [-0.12, S.ankleY, -0.22], foot: [0, 8] }, legR: { ik: [0.16, S.ankleY, 0.2], foot: [0, -38] },
    prop: { parent: 'model', pos: at(0.42), e: [el, yaw - 6, 0] },
  };
}
function hosePose(ph) {
  // braced against the nozzle reaction, hose under the right arm, sweeping the jet
  const tr = sn(ph), b = sn(ph, 3);
  const yaw = 14 * tr;
  return {
    root: [0, S.pelvisY - 0.12, 0.05], rootE: [8, 18 + yaw * 0.5, 0], spine: [14, -14 + yaw * 0.5, 0], head: [6, -4, 0],
    armL: { ik: [-0.04 - 0.004 * yaw, 1.02 + 0.01 * b, -0.5], pole: [-1, -0.6, 0.2] }, armR: { ik: [0.2, 0.98, -0.16], pole: [1, -0.3, 0.8] },
    legL: { ik: [-0.14, S.ankleY, -0.34], foot: [0, 6] }, legR: { ik: [0.18, S.ankleY, 0.32], foot: [-6, -30] },
    prop: { parent: 'model', pos: [0.1 - 0.003 * yaw, 0.99, 0.12], e: [9, yaw * 0.6 + 8, 0] },
  };
}
function haulPose(ph) {
  // hoisting a flag: hand over hand on the halyard, looking up
  const h = (u) => { u = fract(u); return u < 0.6 ? lerp(1.74, 1.12, sstep(0, 0.6, u)) : lerp(1.12, 1.74, sstep(0.6, 1, u)); };
  const g = (u) => (fract(u) < 0.6 ? 0 : sin(Math.PI * (fract(u) - 0.6) / 0.4));
  return {
    root: [0, S.pelvisY - 0.02, 0.02], rootE: [-2, 0, 0], spine: [-5 + 3 * sn(ph, 2), 4 * sn(ph), 0], head: [30, 0, 0],
    armL: { ik: [-0.05 - 0.05 * g(ph), h(ph), -0.33 + 0.04 * g(ph)], pole: [-1, -0.7, 0.3] }, armR: { ik: [0.05 + 0.05 * g(ph + 0.5), h(ph + 0.5), -0.33 + 0.04 * g(ph + 0.5)], pole: [1, -0.7, 0.3] },
    ...standLegs(0.3, 12, 0.05),
  };
}
function handOverHandPose(ph) {
  // hanging under a line (origin ON the line), going along it hand over hand; 0.5 m per cycle, body swinging
  const hz = (u) => { u = fract(u); return u < 0.6 ? lerp(-0.22, 0.08, u / 0.6) : lerp(0.08, -0.22, sstep(0.6, 1, u)); };
  const hl = (u) => (fract(u) < 0.6 ? 0 : 0.05 * sin(Math.PI * (fract(u) - 0.6) / 0.4));
  const sw = sn(ph), k = sn(ph, 2, 0.1);
  return {
    root: [0.03 * sw, -1.02 + 0.02 * k, 0.05], rootE: [-4 + 6 * k, 10 * sw, 5 * sw], spine: [-2, -8 * sw, 0], head: [20, 0, 0],
    armL: { ik: [-0.03, hl(ph), hz(ph)], pole: [-1, 0, 0.4] }, armR: { ik: [0.03, hl(ph + 0.5), hz(ph + 0.5)], pole: [1, 0, 0.4] },
    legL: { e: [14 + 14 * sw, 6], knee: 30 + 20 * k, foot: -30 }, legR: { e: [10 - 14 * sw, 6], knee: 34 - 20 * k, foot: -30 },
  };
}

// ---------------------------------------------------------------------------------------------------------------
// clip table
// ---------------------------------------------------------------------------------------------------------------
// kind:    loop    phase = fract(offset + t / period)                     (offset hashed per person)
//          travel  phase advances with distance: one cycle per `stride` metres (feet do not skate); `speed` = default m/s
//          oneshot phase = clamp((t - t0) / dur): `fit` stretches it over the whole segment, else it holds its last pose
//          inout   0..0.25 over `tin` s, 0.25..0.75 looping every `period` s, 0.75..1 over the last `tin` s of the segment
//          pose    a family of static poses: phase is fixed per person
// upright: 1 = stays gravity-vertical on a heeling deck, 0 = lies on the surface
// water:   > 0 draws a ripple ring of about that radius (m) at the water surface
// prop:    default hand prop while the clip plays (people may carry their own); hatOff: headgear removed while it plays
// rifle:   how a person who carries a rifle holds it during this clip is baked into the clip's prop bone
const DEF = [
  ['idle', 'loop', idlePose, { period: 7.5 }],
  ['stand_ease', 'loop', easePose, { period: 9 }],
  ['attention', 'loop', attentionPose, { period: 8 }],
  ['salute', 'inout', salutePose, { tin: 0.55, period: 8 }],
  ['look_up', 'loop', lookUpPose, { period: 9 }],
  ['point_sky', 'loop', pointSkyPose, { period: 6 }],
  ['walk', 'travel', (p) => gait(p, WALK), { stride: WALK.stride, speed: 1.4 }],
  ['run', 'travel', (p) => gait(p, RUN), { stride: RUN.stride, speed: 4.6 }],
  ['sprint_crouch', 'travel', (p) => gait(p, SPRINT), { stride: SPRINT.stride, speed: 4.2 }],
  ['climb', 'travel', climbPose, { stride: 0.6, speed: 0.75 }],
  ['crouch', 'loop', crouchPose, { period: 6, upright: 0.8 }],
  ['prone', 'loop', pronePose, { period: 5, upright: 0 }],
  ['jump', 'oneshot', jumpPose, { dur: 1.6, fit: true }],
  ['dive', 'oneshot', divePose, { dur: 1.5, fit: true }],
  ['fall', 'loop', fallPose, { period: 1.3 }],
  ['swim', 'travel', swimPose, { stride: 1.45, speed: 0.9, water: 1.0, hatOff: true }],
  ['tread', 'loop', treadPose, { period: 2.2, water: 0.8, hatOff: true }],
  ['cling', 'loop', clingPose, { period: 4.5, water: 0.9, prop: 'plank', hatOff: true }],
  ['float_dead', 'pose', floatDeadPose, { water: 0.5, hatOff: true }],
  ['gunner', 'loop', gunnerPose, { period: 5.5 }],
  ['loader', 'loop', loaderPose, { period: 2.6, prop: 'shell' }],
  ['carry_box', 'travel', carryPose, { stride: 1.25, speed: 1.7, prop: 'box' }],
  ['stretcher_front', 'travel', (p) => stretcherPose(p, true), { stride: 1.2, speed: 1.5, prop: 'stretcher' }],
  ['stretcher_rear', 'travel', (p) => stretcherPose(p, false), { stride: 1.2, speed: 1.5, prop: 'stretcher' }],
  ['push', 'travel', pushPose, { stride: 1.1, speed: 0.9 }],
  ['wave_cap', 'loop', waveCapPose, { period: 1.7, prop: 'cap', hatOff: true }],
  ['cheer', 'loop', cheerPose, { period: 2.4 }],
  ['row_r', 'loop', (p) => rowPose(p, 1), { period: 2.3, prop: 'oar', upright: 0 }],
  ['row_l', 'loop', (p) => rowPose(p, -1), { period: 2.3, prop: 'oar', upright: 0 }],
  ['sit', 'loop', sitPose, { period: 8, upright: 0 }],
  ['sit_ground', 'pose', sitGroundPose, { upright: 0.5 }],
  ['operate', 'loop', operatePose, { period: 5, upright: 0 }],
  ['lie_wounded', 'loop', lieWoundedPose, { period: 6, upright: 0 }],
  ['lie_dead', 'pose', lieDeadPose, { upright: 0 }],
  ['collapse_fwd', 'oneshot', (p) => collapsePose(p, false), { dur: 1.05, upright: 0.5 }],
  ['collapse_back', 'oneshot', (p) => collapsePose(p, true), { dur: 1.15, upright: 0.5 }],
  ['play', 'loop', playPose, { period: 2.0, prop: 'instrument' }],
  ['slide', 'loop', slidePose, { period: 1.6, upright: 0 }],
  ['kneel', 'loop', kneelPose, { period: 4, upright: 0.7 }],
  ['fire_rifle', 'loop', fireRiflePose, { period: 3.6, prop: 'rifle' }],
  ['hose', 'loop', hosePose, { period: 5, prop: 'hose' }],
  ['haul', 'loop', haulPose, { period: 1.3 }],
  ['hand_over_hand', 'travel', handOverHandPose, { stride: 0.5, speed: 0.35 }],
  ['phone', 'loop', (p) => phonePose(p, false), { period: 7, prop: 'handset' }],
  ['sit_phone', 'loop', (p) => phonePose(p, true), { period: 7, upright: 0 }],
  ['direct', 'loop', directPose, { period: 4.4 }],
];

export const NS = 32;                     // phase samples per clip
export const ROWS_PER_CLIP = NS + 1;
export const POSE_TEX_WIDTH = NBONES * 2;
export const KIND = { loop: 0, travel: 1, oneshot: 2, inout: 3, pose: 4 };
/** name -> { id, name, kind, kindId, period, stride, speed, dur, fit, tin, upright, water, prop, hatOff } */
export const CLIPS = {};
export const CLIP_LIST = DEF.map(([name, kind, fn, o], id) => {
  const c = { id, name, kind, kindId: KIND[kind], fn, period: 6, stride: 1, speed: 0, dur: 1, fit: false, tin: 0.5, upright: 1, water: 0, prop: null, hatOff: false, ...o };
  CLIPS[name] = c;
  return c;
});
export const NCLIPS = CLIP_LIST.length;
/** clip id from a name or id (throws on an unknown name so that scripts fail loudly). */
export function clipId(c) {
  if (typeof c === 'number') return c;
  const d = CLIPS[c];
  if (!d) throw new Error(`people: unknown clip "${c}"`);
  return d.id;
}

// how a carried rifle sits in clips that do not define their own prop pose: slung at the trail in the right hand, level
const TRAIL = { parent: 'handR', pos: [0, -0.09, -0.12], e: [4, 0, 0], world: true };

/** Evaluate a clip's pose spec at a phase (0..1). */
export function clipPose(clip, phase) {
  const c = typeof clip === 'object' ? clip : CLIP_LIST[clipId(clip)];
  const P = c.fn(phase);
  if (!P.prop) P.prop = TRAIL;
  return P;
}

let baked = null;
/** Bake every clip: { data: Float32Array (RGBA), width, height }.  ~1 ms per clip. */
export function bakePoseTexture() {
  if (baked) return baked;
  const W = POSE_TEX_WIDTH, H = NCLIPS * ROWS_PER_CLIP;
  const data = new Float32Array(W * H * 4);
  const R = solvePose({});
  const rest = REST_PIVOT.map(V), t = new THREE.Vector3(), prev = Array.from({ length: NBONES }, () => new THREE.Quaternion());
  for (const c of CLIP_LIST) {
    for (let s = 0; s <= NS; s++) {
      const closed = c.kind === 'loop' || c.kind === 'travel';
      const ph = closed && s === NS ? 0 : s / NS;
      solvePose(clipPose(c, ph), R);
      const row = c.id * ROWS_PER_CLIP + s;
      for (let b = 0; b < NBONES; b++) {
        const q = R.q[b];
        if (s > 0 && !(closed && s === NS) && q.dot(prev[b]) < 0) q.set(-q.x, -q.y, -q.z, -q.w); // keep neighbouring samples in one hemisphere
        prev[b].copy(q);
        t.copy(rest[b]).multiplyScalar(R.scale[b]).applyQuaternion(q).multiplyScalar(-1).add(R.p[b]);
        const o = (row * W + b * 2) * 4;
        data[o] = q.x; data[o + 1] = q.y; data[o + 2] = q.z; data[o + 3] = q.w;
        data[o + 4] = t.x; data[o + 5] = t.y; data[o + 6] = t.z; data[o + 7] = R.scale[b];
      }
    }
  }
  for (let i = 0; i < data.length; i++) if (!Number.isFinite(data[i])) throw new Error('people: non-finite value in the baked pose texture');
  baked = { data, width: W, height: H };
  return baked;
}

/** Posed model-space position of a rest-space point bound to a bone (JS mirror of the vertex shader; tests + tools). */
export function posePoint(clip, phase, bone, restPoint, out = new THREE.Vector3()) {
  const R = solvePose(clipPose(clip, phase));
  const b = typeof bone === 'string' ? BONE[bone] : bone;
  return out.set(restPoint[0] - REST_PIVOT[b][0], restPoint[1] - REST_PIVOT[b][1], restPoint[2] - REST_PIVOT[b][2]).applyQuaternion(R.q[b]).add(R.p[b]);
}
