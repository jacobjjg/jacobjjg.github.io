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

// ---- kinematic finish (Flight.finalize, run for every flight when the plan is frozen) ---------------------------------------
// While a plan is being BUILT every getter behaves as it always did, so the builders' decisions (join times, connectors,
// release points) do not depend on any of this.  Once the plan is frozen each flight is finalised, leaders first:
//   1. frameAt() takes its direction from the chord of the track over +-FRAME_LAG s instead of the tangent (C1 wingmen);
//   2. formation segments get a small cubic correction over their first / last JOIN_TAU seconds that lands them on the
//      position AND velocity of the neighbouring segment (no velocity step where an aircraft joins or leaves a formation);
//   3. free-flight attitude comes from a bank schedule limited in roll rate and roll acceleration (bankChunk below).
// All three are pure functions of t.
export const FRAME_LAG = 2.0;      // s
export const JOIN_TAU = 5.0;       // s
const GROUND_YAW = 1.2;            // s: half-width of the mean taken of a ground heading track
const _sA = [0, 0, 0, 0, 0, 0, 0, 0, 0], _sB = [0, 0, 0, 0, 0, 0, 0, 0, 0], _es = V();
const isFormation = (s) => s.kind === 'follow' || s.kind === 'trail';
const isGroove = (s) => s.kind === 'attach' && s.frame === 'level';
/** State [x, y, z, vx, vy, vz] of a segment at one of its ends, seen from inside it (side -1: just before t, +1: just after). */
function endState(seg, t, side, out) {
  if (seg.kind === 'path') {
    seg.path.position(t, _es); out[0] = _es.x; out[1] = _es.y; out[2] = _es.z;
    seg.path.velocity(t, _es); out[3] = _es.x; out[4] = _es.y; out[5] = _es.z;
    if (out.length >= 9) { // bt5: and the acceleration (one-sided second difference)
      const h = 0.02 * side, P = seg.path;
      P.position(t + h, _es); const x1 = _es.x, y1 = _es.y, z1 = _es.z;
      P.position(t + 2 * h, _es);
      out[6] = (out[0] - 2 * x1 + _es.x) / (h * h); out[7] = (out[1] - 2 * y1 + _es.y) / (h * h); out[8] = (out[2] - 2 * z1 + _es.z) / (h * h);
    }
    return out;
  }
  // numeric, one-sided, second order: a central difference would reach across the end, where a stretching delay stops
  // stretching or a slot stops moving
  const h = 0.05 * side, pos = seg.base ? (tt) => seg.base(tt, _es) : (tt) => seg.position(tt, _es);
  pos(t); const x0 = _es.x, y0 = _es.y, z0 = _es.z;
  pos(t + h); const x1 = _es.x, y1 = _es.y, z1 = _es.z;
  pos(t + 2 * h);
  out[0] = x0; out[1] = y0; out[2] = z0;
  out[3] = (-3 * x0 + 4 * x1 - _es.x) / (2 * h); out[4] = (-3 * y0 + 4 * y1 - _es.y) / (2 * h); out[5] = (-3 * z0 + 4 * z1 - _es.z) / (2 * h);
  if (out.length >= 9) { out[6] = (x0 - 2 * x1 + _es.x) / (h * h); out[7] = (y0 - 2 * y1 + _es.y) / (h * h); out[8] = (z0 - 2 * z1 + _es.z) / (h * h); }
  return out;
}
/**
 * Vertical kinks of an air path: where one manoeuvre hands over to the next with a different rate of climb, the knot they
 * share took the new one and the whole change was squeezed into the last knot interval of the old (half a second: 9 g for
 * a P-36 levelling off from its climb-out).  An isolated spike like that is spread over the seconds before the knot by a
 * cubic that leaves the knot itself - position, velocity, time - where it is.  Returns the number of knots repaired.
 */
function easeVerticalKinks(path) {
  const T = path.t, P = path.p, Vv = path.v, n = path.n;
  let done = 0;
  for (let i = 2; i < n; i++) {
    const dt = T[i] - T[i - 1];
    if (dt > 1.2 || dt < 1e-3) continue;
    const dv = Vv[3 * i + 1] - Vv[3 * (i - 1) + 1];
    if (Math.abs(dv) < 2.5 || Math.abs(dv) / dt < 1.6 * G) continue;
    // isolated: the interval before is quiet, and so is the one after
    const dtb = T[i - 1] - T[i - 2], ab = Math.abs(Vv[3 * (i - 1) + 1] - Vv[3 * (i - 2) + 1]) / Math.max(dtb, 1e-3);
    if (ab > 0.35 * G) continue;
    if (i + 1 < n) { const da = T[i + 1] - T[i], aa = Math.abs(Vv[3 * (i + 1) + 1] - Vv[3 * i + 1]) / Math.max(da, 1e-3); if (aa > 0.8 * G) continue; }
    const tau = Math.min(Math.max(2.5, Math.abs(dv) / 2.5), T[i] - T[0]), tS = T[i] - tau;
    for (let k = i - 1; k > 0 && T[k] > tS; k--) {
      const u = (T[k] - tS) / tau;
      P[3 * k + 1] += dv * tau * (u * u * u - u * u);
      Vv[3 * k + 1] += dv * (3 * u * u - 2 * u);
    }
    done++;
  }
  return done;
}
/**
 * bt5: joins between two free paths (a manoeuvre handing over to the next: leaving the trail of a formation for a goto, the
 * first frame of a crash, a touchdown) are C1 - position and velocity agree, the acceleration steps.  A chase camera 30 m
 * behind inherits that step as a one-frame jolt of 5 to 50 g.  Where the step is over JOIN_STEP_G, the flight blends the two
 * sides over a short window: each side is continued past the join by its own second-order Taylor extension, and the two are
 * mixed with a C2 smootherstep.  The join point itself (position, time) is unchanged, so are the event times; a touchdown or a
 * liftoff is blended on the airborne side only (no wheel goes through the runway).  Pure functions of t.
 */
export const JOIN_STEP_G = 0.5, JOIN_BLEND = 0.5;      // g; s (half-width of a centred window, the width of a one-sided one is 2x)
const _jq = new THREE.Quaternion(), _jq2 = new THREE.Quaternion();
function segAcc(seg, t, side, out) {
  // one-sided second difference of a path segment's position at its end (side -1: from before t, +1: from after)
  const h = 0.02 * side, P = seg.path;
  P.position(t, _es); const x0 = _es.x, y0 = _es.y, z0 = _es.z;
  P.position(t + h, _es); const x1 = _es.x, y1 = _es.y, z1 = _es.z;
  P.position(t + 2 * h, _es);
  out[0] = (x0 - 2 * x1 + _es.x) / (h * h); out[1] = (y0 - 2 * y1 + _es.y) / (h * h); out[2] = (z0 - 2 * z1 + _es.z) / (h * h);
  return out;
}
const smoother = (u) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * u * (u * (u * 6 - 15) + 10));
const smootherD = (u) => (u <= 0 || u >= 1 ? 0 : 30 * u * u * (u - 1) * (u - 1));
/** Blend record of the join between path segments A and B at tj, or null when the acceleration barely steps there. */
function makeJoinBlend(A, B) {
  const tj = B.t0, sa = endState(A, tj, -1, [0, 0, 0, 0, 0, 0]), sb = endState(B, tj, 1, [0, 0, 0, 0, 0, 0]);
  const aa = segAcc(A, tj, -1, [0, 0, 0]), ab = segAcc(B, tj, 1, [0, 0, 0]);
  const da = Math.hypot(ab[0] - aa[0], ab[1] - aa[1], ab[2] - aa[2]);
  if (!(da > JOIN_STEP_G * G) || !Number.isFinite(da)) return null;
  const touch = A.mode === 'air' && B.mode === 'ground', lift = A.mode === 'ground' && B.mode === 'air';
  let w = JOIN_BLEND;
  if (touch) w = Math.min(2 * w, 0.45 * (A.t1 - A.t0)); else if (lift) w = Math.min(2 * w, 0.45 * (B.t1 - B.t0)); else w = Math.min(w, 0.45 * (A.t1 - A.t0), 0.45 * (B.t1 - B.t0));
  if (!(w > 0.06)) return null;
  const ta = touch ? tj - w : lift ? tj : tj - w, tb = touch ? tj : lift ? tj + w : tj + w;
  return { tj, ta, tb, A, B, pa: sa, pb: sb, aa, ab, da, quat: !touch && !lift };
}
/** Taylor extension of one side of a join at dt = t - tj (pos into o[0..2], vel into o[3..5]) */
function jExt(s, a, dt, o) { for (let k = 0; k < 3; k++) { o[k] = s[k] + s[3 + k] * dt + 0.5 * a[k] * dt * dt; o[3 + k] = s[3 + k] + a[k] * dt; } return o; }
const _jA = [0, 0, 0, 0, 0, 0], _jB = [0, 0, 0, 0, 0, 0];
/** Blended state of join J at t into _jA (pos + vel) */
function jState(J, t) {
  const dt = t - J.tj;
  if (t < J.tj) { J.A.position(t, _es); _jA[0] = _es.x; _jA[1] = _es.y; _jA[2] = _es.z; J.A.velocity(t, _es); _jA[3] = _es.x; _jA[4] = _es.y; _jA[5] = _es.z; } else jExt(J.pa, J.aa, dt, _jA);
  if (t > J.tj) { J.B.position(t, _es); _jB[0] = _es.x; _jB[1] = _es.y; _jB[2] = _es.z; J.B.velocity(t, _es); _jB[3] = _es.x; _jB[4] = _es.y; _jB[5] = _es.z; } else jExt(J.pb, J.ab, dt, _jB);
  const span = J.tb - J.ta, u = (t - J.ta) / span, w = smoother(u), dw = smootherD(u) / span;
  for (let k = 0; k < 3; k++) { const d = _jB[k] - _jA[k]; _jA[3 + k] += w * (_jB[3 + k] - _jA[3 + k]) + dw * d; _jA[k] += w * d; }
  return _jA;
}
/** Correction record: offset d (m) and velocity offset (m/s) to be reached at the end of the segment it belongs to. */
function makeCorr(want, own, tau, tA) {
  const c = { tau, ts: tA, te: tA + tau, px: want[0] - own[0], py: want[1] - own[1], pz: want[2] - own[2], vx: want[3] - own[3], vy: want[4] - own[4], vz: want[5] - own[5] };
  // bt5: and the acceleration - a quintic correction (C2 at both ends of its window) instead of the cubic, which left a step
  // in acceleration at the join and at the start of the window (5-15 g on a chase camera where an aircraft leaves its formation)
  c.ax = want.length >= 9 && own.length >= 9 ? want[6] - own[6] : 0; c.ay = want.length >= 9 && own.length >= 9 ? want[7] - own[7] : 0; c.az = want.length >= 9 && own.length >= 9 ? want[8] - own[8] : 0;
  if (!Number.isFinite(c.ax + c.ay + c.az)) c.ax = c.ay = c.az = 0;
  return Math.abs(c.px) + Math.abs(c.py) + Math.abs(c.pz) < 1e-4 && Math.abs(c.vx) + Math.abs(c.vy) + Math.abs(c.vz) < 1e-4 && Math.abs(c.ax) + Math.abs(c.ay) + Math.abs(c.az) < 1e-3 ? null : c;
}
// quintic Hermite bases on u in [0, 1], all zero with their first two derivatives at u = 0; at u = 1 the value / first / second
// derivative of hp, hv, ha are (1,0,0), (0,1,0), (0,0,1) (hv, ha per unit of u: scale by tau, tau^2)
const qHp = (u) => u * u * u * (10 + u * (-15 + 6 * u)), qHv = (u) => u * u * u * (-4 + u * (7 - 3 * u)), qHa = (u) => 0.5 * u * u * u * (1 - u) * (1 - u);
/** Add the entry (c0: full at t0, gone tau later) and exit (c1: nothing until t1 - tau, full at t1) corrections of a formation segment. */
function addCorr(seg, t, out) {
  const a = seg.c0, b = seg.c1;
  if (a !== null && t < a.te) {
    const d = t - a.ts;
    if (d <= 0) { const q = 0.5 * d * d; out.x += a.px + a.vx * d + a.ax * q; out.y += a.py + a.vy * d + a.ay * q; out.z += a.pz + a.vz * d + a.az * q; }
    else { const w = 1 - d / a.tau, hp = qHp(w), hv = -qHv(w) * a.tau, ha = qHa(w) * a.tau * a.tau; out.x += a.px * hp + a.vx * hv + a.ax * ha; out.y += a.py * hp + a.vy * hv + a.ay * ha; out.z += a.pz * hp + a.vz * hv + a.az * ha; }
  }
  if (b !== null && t > b.ts) {
    const d = t - b.te;
    if (d >= 0) { const q = 0.5 * d * d; out.x += b.px + b.vx * d + b.ax * q; out.y += b.py + b.vy * d + b.ay * q; out.z += b.pz + b.vz * d + b.az * q; }
    else { const u = (t - b.ts) / b.tau, hp = qHp(u), hv = qHv(u) * b.tau, ha = qHa(u) * b.tau * b.tau; out.x += b.px * hp + b.vx * hv + b.ax * ha; out.y += b.py * hp + b.vy * hv + b.ay * ha; out.z += b.pz * hp + b.vz * hv + b.az * ha; }
  }
  return out;
}

// ---- the bank schedule of a free-flying aircraft -------------------------------------------------------------------------
// The bank a path demands (lift along the specific force) steps wherever the track's curvature steps: a straight meeting an
// arc snapped a Zero to 75 degrees at up to 345 deg/s, with the roll RATE jumping in a single frame.  What is drawn instead:
//     bank(t) = B-spline( box( E_p( E_2p( raw ) ) ) )      E_L(f) = (largest L-Lipschitz function below f + smallest above f) / 2
// E_2p turns a step into a ramp of slope p centred on the step (the pilot starts rolling before the turn point), E_p caps
// whatever is left at the type's roll rate p (perf.rollRate), the box and the cubic B-spline through samples 1/8 s apart bound
// the roll acceleration.  Every operator has finite support, so the schedule is a pure function of t; it is evaluated in
// chunks of 4 s that are cached per path segment (a cache of a pure function: any order of seeking gives the same values).
// The angle of attack (pitch of the body on the flight path, which follows the load factor) goes through the same box + spline.
const CH_DS = 0.125, CH_N = 32, CH_STRIDE = CH_N + 3, CH_MAX = 4096;      // 1/8 s samples, 4 s chunks (a random-access fill is mostly margin: shorter chunks cost less per seek)
const _chPool = new Array(CH_MAX).fill(null), _chFree = [];      // ring of cached chunks (oldest evicted first) and recycled arrays
let _chNext = 0;
let _w1 = new Float64Array(512), _w2 = new Float64Array(512), _w3 = new Float64Array(512), _w4 = new Float64Array(512), _wv = new Float64Array(1536);
const _bk = { bank: 0, aoa: 0 };
const _rv = V(), _ra = V(), _rr = { bank: 0, n: 1, aoa: 0, airspeed: 0 };
/** Bank and angle of attack from a ground velocity and an acceleration (the quantities airAttitude() works out, without a quaternion). */
function bankFromVA(F, vx, vy, vz, ax, ay, az, res) {
  const wind = F.wind;
  let fx = vx, fy = vy, fz = vz;
  if (wind) { fx -= wind.x; fy -= wind.y; fz -= wind.z; }
  const V0 = Math.sqrt(fx * fx + fy * fy + fz * fz);      // (not Math.hypot: this runs ~100 times per chunk)
  if (V0 < 1) { fx = 0; fy = 0; fz = -1; } else { fx /= V0; fy /= V0; fz /= V0; }
  let rx = -fz, rz = fx;
  const rl = Math.sqrt(rx * rx + rz * rz);
  if (rl < 1e-4) { rx = 1; rz = 0; } else { rx /= rl; rz /= rl; }
  // u = r x f  (r has no y component)
  const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;
  const sfR = ax * rx + az * rz, sfU = ax * ux + (ay + G) * uy + az * uz;
  let bank = Math.atan2(sfR, Math.max(sfU, 0.35 * G - 0.8 * Math.abs(sfR)));
  const bmax = F.bankLimit * DEG;
  bank = clamp(bank, -bmax, bmax);
  const n = Math.sqrt(sfR * sfR + sfU * sfU) / G;
  res.bank = bank / DEG; res.n = n; res.aoa = angleOfAttack(F.perf, V0, n, F.vStallNow || F.perf.vStall); res.airspeed = V0;
  return res;
}
/** Raw (kinematic) bank and angle of attack at t, exactly as airAttitude() has them (what the checkers are given). */
function rawBank(seg, F, t, res) {
  const vel = seg.path.velocity(t, _rv), vx = vel.x, vy = vel.y, vz = vel.z;
  const acc = seg.path.acceleration(t, _ra, F.bankLag);
  return bankFromVA(F, vx, vy, vz, acc.x, acc.y, acc.z, res);
}
/** (lower L-Lipschitz envelope + upper L-Lipschitz envelope) / 2 of x[0..n), step = L * ds; result in out. */
function lipMid(x, n, step, out, tmp) {
  let lo = x[0], hi = x[0];
  out[0] = lo; tmp[0] = hi;
  for (let i = 1; i < n; i++) { lo = Math.min(x[i], lo + step); hi = Math.max(x[i], hi - step); out[i] = lo; tmp[i] = hi; }
  for (let i = n - 2; i >= 0; i--) { if (out[i + 1] + step < out[i]) out[i] = out[i + 1] + step; if (tmp[i + 1] - step > tmp[i]) tmp[i] = tmp[i + 1] - step; }
  for (let i = 0; i < n; i++) out[i] = 0.5 * (out[i] + tmp[i]);
}
const _qj = new THREE.Quaternion(), _vj = V();
/** Bank (deg, + = right wing down) of an attitude. */
function bankOfQuat(q) {
  const ry = _vj.set(1, 0, 0).applyQuaternion(q).y, uy = _vj.set(0, 1, 0).applyQuaternion(q).y;
  return Math.atan2(-ry, uy) / DEG;
}
/**
 * The bank the neighbouring segments hold where this path begins and ends (null where the neighbour is a free-flight path
 * itself, or there is none).  The schedule is kept inside a cone of the roll rate opening from each of them, so the aircraft
 * leaves a formation with the wings where they were and has them where the next formation needs them when it joins.
 */
function joinBanks(seg, F) {
  seg._b0 = null; seg._b1 = null;
  const S = F.segs, i = S.indexOf(seg);
  if (i < 0) return;
  const pv = S[i - 1], nx = S[i + 1];
  if (pv && !(pv.kind === 'path' && pv.mode === 'air')) { pv.quaternion(pv.t1, _qj, F, null); seg._b0 = bankOfQuat(_qj); }
  if (nx && !(nx.kind === 'path' && nx.mode === 'air')) { nx.quaternion(nx.t0, _qj, F, null); seg._b1 = bankOfQuat(_qj); }
}
function fillChunk(seg, F, c) {
  const p = F.rollRate, nb = p >= 100 ? 1 : p >= 50 ? 2 : 3;              // half-width of the box in samples
  const m = Math.ceil((3 * F.bankLimit / p) / CH_DS) + nb + 1, n = CH_STRIDE + 2 * m;
  if (n > _w1.length) { _w1 = new Float64Array(n * 2); _w2 = new Float64Array(n * 2); _w3 = new Float64Array(n * 2); _w4 = new Float64Array(n * 2); }
  const raw = _w1, aoa = _w2, a = _w3, b = _w4, t0 = seg.path.start + (c * CH_N - 1 - m) * CH_DS;
  // one velocity per sample; the acceleration is the central difference over +-kv samples (the attitude's lag, F.bankLag,
  // rounded to the sample spacing): a third of the path evaluations of rawBank() per sample
  const kv = Math.max(1, Math.round(F.bankLag / CH_DS)), nv = n + 2 * kv;
  if (3 * nv > _wv.length) _wv = new Float64Array(6 * nv);
  const Wv = _wv, path = seg.path, inv = 1 / (2 * kv * CH_DS);
  for (let i = 0; i < nv; i++) { path.velocity(t0 + (i - kv) * CH_DS, _rv); Wv[3 * i] = _rv.x; Wv[3 * i + 1] = _rv.y; Wv[3 * i + 2] = _rv.z; }
  for (let i = 0; i < n; i++) {
    const j = 3 * (i + kv), jm = 3 * i, jp = 3 * (i + 2 * kv);
    bankFromVA(F, Wv[j], Wv[j + 1], Wv[j + 2], (Wv[jp] - Wv[jm]) * inv, (Wv[jp + 1] - Wv[jm + 1]) * inv, (Wv[jp + 2] - Wv[jm + 2]) * inv, _rr);
    raw[i] = _rr.bank; aoa[i] = _rr.aoa;
  }
  lipMid(raw, n, 2 * p * CH_DS, a, b);
  lipMid(a, n, p * CH_DS, raw, b);
  const b0 = seg._b0, b1 = seg._b1;
  if (b0 !== null || b1 !== null) {
    // the cone of the roll rate opening from each join (its tip rounded: the roll rate itself starts from nothing)
    const ps = seg.path.start, pe = seg.path.end, ta = p >= 100 ? 0.4 : 0.6;
    for (let i = 0; i < n; i++) {
      const tt = t0 + i * CH_DS;
      let v = raw[i];
      if (b1 !== null) { const d = pe - tt, lim = d <= 0 ? 0 : d < ta ? (p * d * d) / (2 * ta) : p * (d - 0.5 * ta); if (v > b1 + lim) v = b1 + lim; else if (v < b1 - lim) v = b1 - lim; }
      if (b0 !== null) { const d = tt - ps, lim = d <= 0 ? 0 : d < ta ? (p * d * d) / (2 * ta) : p * (d - 0.5 * ta); if (v > b0 + lim) v = b0 + lim; else if (v < b0 - lim) v = b0 - lim; }
      raw[i] = v;
    }
  }
  const out = _chFree.length ? _chFree.pop() : new Float32Array(2 * CH_STRIDE), k = 1 / (2 * nb + 1);
  for (let j = 0; j < CH_STRIDE; j++) {
    let sb = 0, sa = 0;
    for (let q = m + j - nb; q <= m + j + nb; q++) { sb += raw[q]; sa += aoa[q]; }
    out[j] = sb * k; out[CH_STRIDE + j] = sa * k;
  }
  return out;
}
/** Is the path a straight line (in three dimensions) from ta to tb?  Then the demanded bank is zero and nothing needs filtering. */
function straight(path, ta, tb) {
  const T = path.t, V3 = path.v, n = path.n;
  if (n < 2) return true;
  let i0 = path._seg(Math.max(ta, T[0])), i1 = path._seg(Math.min(tb, T[n - 1])) + 1;
  if (ta < T[0]) i0 = 0;
  if (i1 > n - 1) i1 = n - 1;
  const ax = V3[3 * i0], ay = V3[3 * i0 + 1], az = V3[3 * i0 + 2], al = Math.hypot(ax, ay, az);
  if (al < 1) return false;
  for (let i = i0 + 1; i <= i1; i++) {
    const bx = V3[3 * i], by = V3[3 * i + 1], bz = V3[3 * i + 2], bl = Math.hypot(bx, by, bz);
    if (bl < 1) return false;
    const cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx;
    if (cx * cx + cy * cy + cz * cz > 1e-12 * al * al * bl * bl || ax * bx + ay * by + az * bz < 0) return false;
  }
  return true;
}
/** Filtered bank and angle of attack (deg) of an air path segment at t -> _bk; false where the path is straight (use the raw values). */
function bankChunk(seg, F, t) {
  const x = (t - seg.path.start) / CH_DS, k = Math.floor(x), c = Math.floor(k / CH_N);
  let ch;
  if (seg._bcK === c) ch = seg._bcA;
  else {
    const map = seg._bc || (seg._bc = new Map());
    ch = map.get(c);
    if (ch === undefined) {
      if (seg._b0 === undefined) joinBanks(seg, F);
      const m = (3 * F.bankLimit / F.rollRate) + 1.5, ta = seg.path.start + c * CH_N * CH_DS, tb = ta + CH_N * CH_DS;
      const nearEnd = (seg._b0 !== null && Math.abs(seg._b0) > 0.3 && ta - m < seg.path.start) || (seg._b1 !== null && Math.abs(seg._b1) > 0.3 && tb + m > seg.path.end);
      if (!nearEnd && straight(seg.path, ta - m - F.bankLag, tb + m + F.bankLag)) ch = null;
      else {
        const old = _chPool[_chNext];
        if (old !== null) { const arr = old.map.get(old.c); old.map.delete(old.c); if (old.seg._bcK === old.c) { old.seg._bcK = NaN; old.seg._bcA = null; } if (arr) _chFree.push(arr); }
        _chPool[_chNext] = { map, c, seg }; _chNext = (_chNext + 1) % CH_MAX;
        ch = fillChunk(seg, F, c);
      }
      map.set(c, ch);
      if (ch === null && map.size > 4096) { for (const [key, val] of map) if (val === null) map.delete(key); }
    }
    seg._bcK = c; seg._bcA = ch;
  }
  if (ch === null) return false;
  const j = k - c * CH_N, u = x - k, u2 = u * u, u3 = u2 * u;
  const w0 = (1 - 3 * u + 3 * u2 - u3) / 6, w1 = (3 * u3 - 6 * u2 + 4) / 6, w2 = (-3 * u3 + 3 * u2 + 3 * u + 1) / 6, w3 = u3 / 6;
  _bk.bank = w0 * ch[j] + w1 * ch[j + 1] + w2 * ch[j + 2] + w3 * ch[j + 3];
  const q = CH_STRIDE + j;
  _bk.aoa = w0 * ch[q] + w1 * ch[q + 1] + w2 * ch[q + 2] + w3 * ch[q + 3];
  return true;
}

/**
 * Velocity of a numeric segment (formation, ship frame) by differences of its position.  While the plan is being built:
 * the central difference every builder decision was made with.  In the finished plan (seg._final): one-sided, second
 * order, within h of either end - a central difference reaches across the end (where a stretching delay stops stretching or
 * a slot stops moving) and reported a velocity the aircraft never flies there.
 */
function numVel(seg, t, out) {
  let h = 0.1;
  // bt5: near an end of a finished segment the central difference narrows with the distance to the end (it switched to a
  // one-sided difference 0.1 s before the end: a 0.5 m/s step in the velocity a chase camera turns into an 11 g jolt)
  if (seg._final && seg.t1 - seg.t0 > 4 * h) { const d = Math.min(t - seg.t0, seg.t1 - t); if (d < h && d > 2e-3) h = d; }
  if (seg._final && seg.t1 - seg.t0 > 0.4 && (t - h < seg.t0 || t + h > seg.t1)) {
    h = 2e-3;
    const s = t - h < seg.t0 ? 1 : -1;
    seg.position(t, out); const x0 = out.x, y0 = out.y, z0 = out.z;
    seg.position(t + s * h, out); const x1 = out.x, y1 = out.y, z1 = out.z;
    seg.position(t + 2 * s * h, out);
    const k = s / (2 * h);
    return out.set((-3 * x0 + 4 * x1 - out.x) * k, (-3 * y0 + 4 * y1 - out.y) * k, (-3 * z0 + 4 * z1 - out.z) * k);
  }
  seg.position(t + h, out);
  const x = out.x, y = out.y, z = out.z;
  seg.position(t - h, out);
  return out.set((x - out.x) / (2 * h), (y - out.y) / (2 * h), (z - out.z) / (2 * h));
}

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
  constructor(v0 = 0) { this.t = [-Infinity]; this.v = [v0]; this._i = 0; this._I = null; }
  key(t, v) {
    let i = this.t.length;
    while (i > 1 && this.t[i - 1] > t) i--;
    this._I = null;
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
  cut(t) { while (this.t.length > 1 && this.t[this.t.length - 1] > t) { this.t.pop(); this.v.pop(); } this._i = 0; this._I = null; return this; }
  last() { return this.v[this.v.length - 1]; }
  /** Integral of the track from its first key to t (exact: the track is piecewise linear). */
  _int(t) {
    const T = this.t, V = this.v, n = T.length;
    if (n === 1) return V[0] * t;
    let I = this._I;
    if (!I || I.length !== n) { I = this._I = new Float64Array(n); for (let i = 2; i < n; i++) I[i] = I[i - 1] + 0.5 * (V[i - 1] + V[i]) * (T[i] - T[i - 1]); }
    if (t < T[1]) return (t - T[1]) * V[0];
    if (t >= T[n - 1]) return I[n - 1] + (t - T[n - 1]) * V[n - 1];
    let lo = 1, hi = n - 2;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (T[mid] <= t) lo = mid; else hi = mid - 1; }
    const d = t - T[lo], vt = V[lo] + (V[lo + 1] - V[lo]) * (d / (T[lo + 1] - T[lo]));
    return I[lo] + 0.5 * (V[lo] + vt) * d;
  }
  /** Mean of the track over [t - w, t + w]: a step becomes a ramp, a kink a smooth bend. */
  mean(t, w) { return this.t.length === 1 ? this.v[0] : (this._int(t + w) - this._int(t - w)) / (2 * w); }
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
    this._bc = null; this._bcK = NaN; this._bcA = null;      // bank schedule cache (bankChunk)
    this._b0 = undefined; this._b1 = undefined;              // bank of the neighbouring segments at the joins (joinBanks)
  }
  get t0() { return this.path.start; }
  get t1() { return this.path.end; }
  position(t, out) { return this.path.position(t, out); }
  velocity(t, out) { return this.path.velocity(t, out); }
  quaternion(t, out, F, res) {
    const v = this.path.velocity(t, _pv);
    if (this.mode === 'ground') {
      const sp = Math.hypot(v.x, v.z);
      // (finished plan: the heading is averaged over +-GROUND_YAW s - a taxi path may pivot on the spot in half a second)
      const hdg = this.heading ? (F._final && this.heading.mean ? this.heading.mean(t, GROUND_YAW) : this.heading.at(t)) : (sp > 0.3 ? vecToHeading(v.x, v.z) : 0);
      const slope = sp > 1 ? Math.atan2(v.y, sp) / DEG : 0;
      attitudeQuat(hdg, numOrTrack(this.pitch, t) + slope, 0, out);
      if (res) { res.bank = 0; res.n = 1; res.aoa = 0; res.airspeed = sp; }
      return out;
    }
    if (F._final && bankChunk(this, F, t)) {
      // the finished plan: bank and angle of attack from the rate-limited schedule (the checkers still get the raw demand)
      if (res) { rawBank(this, F, t, res); res.bankDrawn = _bk.bank; }
      this.path.velocity(t, v);      // (again: working out a new chunk may have evaluated other segments through the shared scratch)
      _f.copy(v);
      if (F.wind) _f.sub(F.wind);
      if (_f.lengthSq() < 1) _f.set(0, 0, -1);
      quatFromForward(_f.normalize(), _bk.bank * DEG, out);
      if (Math.abs(_bk.aoa) > 1e-3) out.multiply(_q2.setFromAxisAngle(_X, _bk.aoa * DEG));
    } else {
      this.path.velocity(t, v);
      const acc = this.path.acceleration(t, _pa, F.bankLag);
      airAttitude(v, acc, F, out, res);
    }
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
    this.c0 = null; this.c1 = null;                                         // C1 corrections at the ends (Flight.finalize; airborne 'level' frame only)
  }
  localAt(t, out = _loc) {
    // (no clamping: a KnotPath continues linearly past its ends, which keeps numeric velocities exact at the joins)
    if (this._isPath) { const p = this.local.position(t, _atP); out[0] = p.x; out[1] = p.y; out[2] = p.z; }
    else { out[0] = this.local[0]; out[1] = this.local[1]; out[2] = this.local[2]; }
    return out;
  }
  position(t, out) { this.base(t, out); return this.c0 !== null || this.c1 !== null ? addCorr(this, t, out) : out; }
  base(t, out) {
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
  velocity(t, out) { return numVel(this, t, out); }      // (no shared scratch vectors: leaders may themselves be numeric segments)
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
    this.c0 = null; this.c1 = null;                                         // C1 corrections at the ends (Flight.finalize)
  }
  slotAt(t, out = _slot) {
    if (this._isTrack) return this.slot.at(t, out);
    out[0] = this.slot[0]; out[1] = this.slot[1]; out[2] = this.slot[2];
    return out;
  }
  position(t, out) { this.base(t, out); return this.c0 !== null || this.c1 !== null ? addCorr(this, t, out) : out; }
  /** The slot itself (position() adds the corrections that join it to the neighbouring segments). */
  base(t, out) {
    const tl = t - this.lag;
    const fr = this.leader.frameAt(tl);
    const s = this.slotAt(t), b = bob(this.seed, t, this.bob, _bob);
    const R = s[0] + b[0], B = s[2] + b[2];
    let U = s[1] + b[1];
    if (this.exitDrop) { const u = (t - (this.t1 - this.exitOver)) / this.exitOver; if (u > 0) U -= this.exitDrop * (u >= 1 ? 1 : u * u * (3 - 2 * u)); }
    // right = (-fz, fx), forward = (fx, fz)
    return out.set(fr.x - fr.fz * R - fr.fx * B, fr.y + U, fr.z + fr.fx * R - fr.fz * B);
  }
  velocity(t, out) { return numVel(this, t, out); }      // (no shared scratch vectors: leaders may themselves be numeric segments)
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
    this.c0 = null; this.c1 = null;
  }
  position(t, out) { this.base(t, out); return this.c0 !== null || this.c1 !== null ? addCorr(this, t, out) : out; }
  base(t, out) {
    const fr = this.leader.frameAt(t - (this._fd ? this.delay(t) : this.delay));
    const b = bob(this.seed, t, this.bob, _bob);
    const R = (this._fl ? this.lateral(t) : this.lateral) + b[0];
    let U = (this._fv ? this.vertical(t) : this.vertical) + b[1];
    if (this.exitDrop) { const u = (t - (this.t1 - this.exitOver)) / this.exitOver; if (u > 0) U -= this.exitDrop * (u >= 1 ? 1 : u * u * (3 - 2 * u)); }
    return out.set(fr.x - fr.fz * R - fr.fx * b[2], fr.y + U, fr.z + fr.fx * R - fr.fz * b[2]);
  }
  velocity(t, out) { return numVel(this, t, out); }      // (no shared scratch vectors: leaders may themselves be numeric segments)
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
    this.frameLag = 0;                 // s: half-width of the chord that gives the formation frame its direction (0 while building: the tangent)
    this.rollRate = this.perf.rollRate || 60;      // deg/s: cap of the drawn roll rate (bankChunk)
    this._final = false;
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

  /**
   * Kinematic finish, run once for every flight when the plan is frozen (BattlePlan.freeze), leaders first: switches the
   * formation frame to the chord, joins formation segments to their neighbours in position and velocity, and turns on the
   * rate-limited bank schedule.  Nothing the builders decided depends on it; path segments are not touched.
   */
  finalize() {
    if (this._final) return this;
    this._final = true;
    const S = this.segs;
    for (const s of S) if (s.leader && typeof s.leader.finalize === 'function') s.leader.finalize();
    this.frameLag = FRAME_LAG; this._frame.t = NaN;
    for (const s of S) if (s.kind === 'path' && s.mode === 'air') this.kinksEased = (this.kinksEased || 0) + easeVerticalKinks(s.path);
    for (const s of S) if (s.kind !== 'path') s._final = true;
    // bt5: C2 blends at the joins of two free paths (see makeJoinBlend)
    this._joins = null;
    for (let i = 0; i + 1 < S.length; i++) {
      const A = S[i], B = S[i + 1];
      if (A.kind !== 'path' || B.kind !== 'path' || A.mode === 'ground' && B.mode === 'ground') continue;
      const J = makeJoinBlend(A, B);
      if (!J) continue;
      const prev = this._joins && this._joins[this._joins.length - 1];
      if (prev && J.ta < prev.tb) continue;            // overlapping windows: the first one stands
      (this._joins = this._joins || []).push(J);
    }
    this.joinsBlended = this._joins ? this._joins.length : 0;
    for (let i = 0; i + 1 < S.length; i++) {
      const A = S[i], B = S[i + 1];
      // formation segments give way to their neighbours; so does the airborne part of a deck landing (the groove, flown in the
      // ship's levelled frame) to the free-flight path it starts from or hands back to
      const fa = isFormation(A) || (isGroove(A) && B.kind === 'path'), fb = isFormation(B) || (isGroove(B) && A.kind === 'path');
      if (!fa && !fb) continue;
      if (fa) {
        // the formation segment gives way: over its last seconds it eases onto the state the next segment starts from
        const tau = Math.min(JOIN_TAU, 0.5 * (A.t1 - A.t0));
        if (tau > 0.05) A.c1 = makeCorr(endState(B, B.t0, 1, _sB), endState(A, A.t1, -1, _sA), tau, A.t1 - tau);
      } else {
        const tau = Math.min(JOIN_TAU, 0.5 * (B.t1 - B.t0));
        if (tau > 0.05) B.c0 = makeCorr(endState(A, A.t1, -1, _sA), endState(B, B.t0, 1, _sB), tau, B.t0);
      }
    }
    return this;
  }

  /** World position at sim time t (clamped to the sortie: before t0 the first point, after t1 the last). */
  getPosition(t, out = new THREE.Vector3()) {
    if (t < this.t0) t = this.t0; else if (t > this.t1) t = this.t1;
    const J = this._joins !== null && this._joins !== undefined ? this._joinAt(t) : null;
    if (J) { const s = jState(J, t); return out.set(s[0], s[1], s[2]); }
    return this._find(t).position(t, out);
  }
  getVelocity(t, out = new THREE.Vector3()) {
    if (t < this.t0 || t > this.t1) return out.set(0, 0, 0);
    const J = this._joins !== null && this._joins !== undefined ? this._joinAt(t) : null;
    if (J) { const s = jState(J, t); return out.set(s[3], s[4], s[5]); }
    return this._find(t).velocity(t, out);
  }
  /** bt5: the join blend whose window holds t (open at both ends), or null */
  _joinAt(t) {
    const L = this._joins;
    for (let i = 0; i < L.length; i++) { const J = L[i]; if (t <= J.ta) return null; if (t < J.tb) return J; }
    return null;
  }
  /** Model orientation (nose -Z, up +Y) at sim time t.  `res` (optional) receives { bank, n, aoa, airspeed }. */
  getQuaternion(t, out = new THREE.Quaternion(), res = null) {
    if (t < this.t0) t = this.t0; else if (t > this.t1) t = this.t1;
    const J = this._joins !== null && this._joins !== undefined ? this._joinAt(t) : null;
    if (J && J.quat) {
      // bt5: across a blended join the attitude is the slerp of the two sides' (each held at the join on the far side)
      const u = smoother((t - J.ta) / (J.tb - J.ta));
      this._rawQuaternion(Math.min(t, J.tj - 1e-3), _jq, t < J.tj ? res : null);
      this._rawQuaternion(Math.max(t, J.tj + 1e-3), _jq2, t >= J.tj ? res : null);
      if (_jq.dot(_jq2) < 0) _jq2.set(-_jq2.x, -_jq2.y, -_jq2.z, -_jq2.w);
      return out.copy(_jq).slerp(_jq2, u);
    }
    return this._rawQuaternion(t, out, res);
  }
  _rawQuaternion(t, out, res) {
    const seg = this._find(t);
    seg.quaternion(t, out, this, res);
    if (seg.blendIn > 0) {
      const i = this._si;
      if (i === 0) return out;
      if (!this._final) {
        // (while the plan is being built: the plain blend from the attitude the previous segment ended in)
        if (t - seg.t0 < seg.blendIn) {
          const prev = this.segs[i - 1], q0 = _qPool[14];
          prev.quaternion(prev.t1, q0, this, null);
          this._si = i;
          out.slerp(q0, 1 - smooth((t - seg.t0) / seg.blendIn));
        }
        return out;
      }
      // The finished plan: the difference between the attitude the previous segment ended in and the one this segment
      // starts with is a constant of the join.  It is laid over the segment's own (moving) attitude and fades out over the
      // time the type needs to roll through it - blending toward a moving target instead rolled an aircraft leaving a
      // formation for a hard turn at more than 200 deg/s.
      let dq = seg._bq;
      if (dq === undefined) {
        if (_qDepth > 12) return out;
        // (scratch by nesting depth: the previous segment may be a formation segment whose leader has a join of its own here)
        const qa = _qPool[_qDepth], qb = _qPool[_qDepth + 1], prev = this.segs[i - 1];
        _qDepth += 2;
        prev.quaternion(prev.t1, qa, this, null);
        seg.quaternion(seg.t0, qb, this, null);
        _qDepth -= 2;
        const ang = 2 * Math.acos(Math.min(1, Math.abs(qa.dot(qb)))) / DEG;
        if (ang < 0.02) dq = seg._bq = null;
        else {
          dq = seg._bq = qb.clone().invert().multiply(qa);
          seg._bt = Math.min(Math.max(seg.blendIn, (1.5 * ang) / this.rollRate), Math.max(seg.blendIn, 0.8 * (seg.t1 - seg.t0)), 6);
        }
        this._si = i;
        seg.quaternion(t, out, this, res);
      }
      if (dq !== null && t - seg.t0 < seg._bt) {
        const w = 1 - smooth((t - seg.t0) / seg._bt), qi = _qPool[15];
        out.multiply(qi.identity().slerp(dq, w));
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
    if (w === 0) {
      // while the plan is being built: the tangent (what every builder's decision was made with)
      seg.velocity(tc, _frV);
      const vx = _frV.x, vy = _frV.y, vz = _frV.z;
      if (t !== tc) { px += vx * (t - tc); py += vy * (t - tc); pz += vz * (t - tc); }
      fx = vx; fz = vz; sp = Math.hypot(vx, vz);
      if (sp > 2) { fx /= sp; fz /= sp; }
    } else if (t === tc && tc - w >= t0 && tc + w <= t1) {
      this._find(tc - w).position(tc - w, _frP);
      const ax = _frP.x, az = _frP.z;
      this._find(tc + w).position(tc + w, _frP);
      fx = _frP.x - ax; fz = _frP.z - az;
      sp = Math.hypot(fx, fz) / (2 * w);
    } else if (w !== 0) {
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
    if (w !== 0 && sp > 2) { fx /= sp * 2 * w; fz /= sp * 2 * w; }
    if (!(sp > 2)) {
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
const _qPool = Array.from({ length: 16 }, () => new THREE.Quaternion());
let _qDepth = 0;
export { PHASES, hashString, Track, mod360 };
