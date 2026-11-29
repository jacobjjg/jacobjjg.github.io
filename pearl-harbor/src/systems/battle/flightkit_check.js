// Per-flight physics / continuity / clearance checker.  Renderer-free; used by validate.js and tools/plan-check.mjs.
//
//   const r = checkFlight(flight, { ground: (x, z) => metres });
//   r.stats   { maxSpeed, minAirSpeed, maxG, maxBank, maxClimb, maxDescent, minAGL, minAGLt, distance, airTime }
//   r.problems [{ severity, code, id, t, t1, msg }]   (runs of the same problem are merged into one entry)
import * as THREE from 'three';
import * as perf from './perf.js';

const KT = 0.514444, G = 9.80665, DEG = Math.PI / 180;
const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _p2 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _q = new THREE.Quaternion();
const AIR = { air: 1, follow: 1, trail: 1 };

/**
 * @param {Flight} f
 * @param {object} [o]  ground(x, z) -> surface height (default 0);  dtFine (default 0.25 s), dtCruise (default 3 s);
 *                      clearance (m demanded over terrain outside intended low flight, default 30)
 */
export function checkFlight(f, o = {}) {
  const ground = o.ground || (() => 0), P = f.perf, dtFine = o.dtFine || 0.25, dtCruise = o.dtCruise || 3, clear = o.clearance != null ? o.clearance : 30;
  const problems = [], open = new Map();
  const flag = (severity, code, t, value, msg) => {
    const k = code;
    const cur = open.get(k);
    if (cur && t - cur.t1 <= 6.5) { cur.t1 = t; cur.n++; if (Math.abs(value) > Math.abs(cur.value)) { cur.value = value; cur.msg = msg; cur.tw = t; } if (severity === 'error') cur.severity = 'error'; return; }
    const rec = { severity, code, id: f.id, t, t1: t, n: 1, value, msg, tw: t };
    open.set(k, rec); problems.push(rec);
  };
  const st = { maxSpeed: 0, minAirSpeed: Infinity, maxG: 0, minG: Infinity, maxBank: 0, maxClimb: 0, maxDescent: 0, minAGL: Infinity, minAGLt: null, minClear: Infinity, minCleart: null, distance: 0, airTime: 0, maxAccel: 0, samples: 0 };
  const res = {};
  const state = {};
  let t = f.t0, prevT = null, prevAir = false, prevSpeed = 0, prevY = 0;
  let win = []; // recent [t, y, speed] samples for sustained-rate checks
  let fastSince = null;
  while (t <= f.t1 + 1e-9) {
    const tc = Math.min(t, f.t1);
    f.getPosition(tc, _p); f.getVelocity(tc, _v);
    const kind = f.segKindAt(tc), phase = f.phaseAt(tc);
    const air = !!AIR[kind] || (kind === 'attach' && _p.y - ground(_p.x, _p.z) > 30);
    const speed = _v.length(), sh = Math.hypot(_v.x, _v.z), gam = Math.atan2(_v.y, Math.max(sh, 1e-3)) / DEG;
    // stall margins are judged on airspeed: ground speed corrected for the plan wind, plus the extra wind over deck a
    // carrier take-off declared for its launch position (fading out as the aircraft leaves the ship)
    const wb = f.wodBoost && tc >= f.wodBoost.t0 && tc < f.wodBoost.t1 ? f.wodBoost.dv * (1 - (tc - f.wodBoost.t0) / (f.wodBoost.t1 - f.wodBoost.t0)) : 0;
    const aspd = (f.wind ? Math.hypot(_v.x - f.wind.x, _v.y, _v.z - f.wind.z) : speed) + wb;
    f.state(tc, state);
    st.samples++;
    if (air) {
      f.getQuaternion(tc, _q, res);
      const n = res.n != null ? res.n : 1, bank = Math.abs(res.bank || 0);
      const load = state.load, vS = perf.stallSpeed(f.type, load), vMaxL = perf.maxSpeed(f.type, load, _p.y);
      const loose = phase === 'crashing' || phase === 'gone';
      if (speed > st.maxSpeed) st.maxSpeed = speed;
      if (!loose && phase !== 'takeoff' && phase !== 'landing' && speed < st.minAirSpeed) st.minAirSpeed = speed;
      if (!loose) {
        if (n > st.maxG) st.maxG = n;
        if (n < st.minG) st.minG = n;
        if (bank > st.maxBank) st.maxBank = bank;
        if (_v.y > st.maxClimb) st.maxClimb = _v.y;
        if (-_v.y > st.maxDescent) st.maxDescent = -_v.y;
        if (speed > P.vNe * 1.04) flag('error', 'overspeed', tc, speed, `${(speed / KT).toFixed(0)} kn exceeds the dive limit ${(P.vNe / KT).toFixed(0)} kn`);
        // level flight above the type's top speed is only a fault when it is held or still increasing:
        // an aircraft coming out of a dive is allowed to bleed the excess off
        else if (gam > -6 && speed > vMaxL * 1.1 && prevAir && prevT != null && (speed - prevSpeed) / Math.max(1e-3, tc - prevT) > -0.4) {
          if (fastSince == null) fastSince = tc;
        } else fastSince = null;
        if (fastSince != null && tc - fastSince >= 4) flag(speed > vMaxL * 1.25 ? 'error' : 'warning', 'too_fast', tc, speed, `${(speed / KT).toFixed(0)} kn in level flight; maximum with ${load || 'no load'} is ${(vMaxL / KT).toFixed(0)} kn`);
        if (phase !== 'takeoff' && phase !== 'landing' && phase !== 'deck') {
          if (aspd < vS * 0.8) flag('error', 'stall', tc, speed, `${(speed / KT).toFixed(0)} kn is below the stall (${(vS / KT).toFixed(0)} kn)`);
          else if (aspd < vS * 1.02) flag('warning', 'slow', tc, speed, `${(speed / KT).toFixed(0)} kn is at the stall (${(vS / KT).toFixed(0)} kn)`);
        }
        if (n > P.gMax * 1.12) flag('error', 'over_g', tc, n, `${n.toFixed(1)} g exceeds the limit load factor ${P.gMax}`);
        // demanded lift beyond what the wing gives at this speed
        if (phase !== 'takeoff' && phase !== 'landing' && n > 1.25 && n > Math.pow(res.airspeed / vS, 2) * 1.25) flag('warning', 'accelerated_stall', tc, n, `${n.toFixed(1)} g at ${(res.airspeed / KT).toFixed(0)} kn is more lift than the wing has`);
      }
      // clearance
      const agl = _p.y - ground(_p.x, _p.z);
      if (!loose && agl < st.minAGL) { st.minAGL = agl; st.minAGLt = tc; }
      const low = f.lowAt(tc);
      const need = low != null ? low : (phase === 'takeoff' || phase === 'landing' || phase === 'deck' ? -1e6 : clear);
      if (low == null && agl < st.minClear) { st.minClear = agl; st.minCleart = tc; }
      if (agl < need) flag(agl < Math.min(need, 0) + 0.01 || low != null ? 'error' : 'warning', agl < 0 ? 'underground' : 'low', tc, agl, agl < 0 ? `${(-agl).toFixed(0)} m below the surface` : `only ${agl.toFixed(0)} m above the surface (needs ${need} m here)`);
      if (prevT != null && prevAir) {
        const dt = tc - prevT;
        st.airTime += dt; st.distance += speed * dt;
        const acc = (speed - prevSpeed) / dt;
        if (!loose && Math.abs(gam) < 6 && dt <= dtFine * 1.01) { if (acc > st.maxAccel) st.maxAccel = acc; }
      }
      // sustained climb: mean over 40 s against the type's rate of climb (zoom climbs are short and allowed)
      win.push([tc, _p.y, speed]);
      while (win.length && tc - win[0][0] > 40) win.shift();
      if (!loose && win.length > 3 && tc - win[0][0] >= 35) {
        const rate = (_p.y - win[0][1]) / (tc - win[0][0]), dE = (speed * speed - win[0][2] * win[0][2]) / (2 * G) / (tc - win[0][0]);
        const lim = perf.climbRate(f.type, load, _p.y) * 1.6 + 1.5;
        if (rate + dE > lim) flag('warning', 'climb', tc, rate, `sustained climb ${rate.toFixed(1)} m/s (energy rate ${(rate + dE).toFixed(1)}) against ${perf.climbRate(f.type, load, _p.y).toFixed(1)} m/s available`);
      }
    } else win = [];
    // continuity against the previous sample (fine steps only)
    if (prevT != null && tc - prevT <= dtFine * 1.01 && tc - prevT > 1e-6) {
      const dt = tc - prevT;
      const ex = _p2.x + 0.5 * (_v2.x + _v.x) * dt, ey = _p2.y + 0.5 * (_v2.y + _v.y) * dt, ez = _p2.z + 0.5 * (_v2.z + _v.z) * dt;
      const err = Math.hypot(_p.x - ex, _p.y - ey, _p.z - ez), dv = Math.hypot(_v.x - _v2.x, _v.y - _v2.y, _v.z - _v2.z);
      const loose = phase === 'crashing';
      if (err > 1.2 + 0.5 * dv * dt) flag('error', 'pos_jump', tc, err, `position jumps ${err.toFixed(1)} m`);
      if (!loose && dv > (P.gMax + 1.5) * G * dt + 3) flag('error', 'vel_jump', tc, dv, `velocity changes ${dv.toFixed(1)} m/s in ${dt.toFixed(2)} s`);
    }
    _p2.copy(_p); _v2.copy(_v); prevT = tc; prevAir = air; prevSpeed = speed; prevY = _p.y;
    if (tc >= f.t1) break;
    const fine = air ? phase !== 'cruise' || Math.abs(gam) > 12 : phase === 'takeoff' || phase === 'landing';
    let step = fine ? dtFine : (air ? dtCruise : 5);
    // never step over a segment boundary: land on it with fine steps either side
    for (const s of f.segs) { if (s.t1 > tc + 1e-6 && s.t1 < tc + step) { step = Math.max(dtFine, s.t1 - tc); break; } }
    t = tc + step;
  }
  // segment joins: position and velocity either side
  for (let i = 0; i + 1 < f.segs.length; i++) {
    const a = f.segs[i], b = f.segs[i + 1], tb = a.t1;
    if (Math.abs(b.t0 - tb) > 1e-4) { problems.push({ severity: 'error', code: 'gap', id: f.id, t: tb, t1: b.t0, n: 1, value: b.t0 - tb, msg: `time gap of ${(b.t0 - tb).toFixed(3)} s between segments` }); continue; }
    a.position(tb, _p); b.position(tb, _p2);
    const dp = _p.distanceTo(_p2);
    a.velocity(tb - 1e-3, _v); b.velocity(tb + 1e-3, _v2);
    const dv = _v.distanceTo(_v2);
    if (dp > 0.6) problems.push({ severity: 'error', code: 'join_pos', id: f.id, t: tb, t1: tb, n: 1, value: dp, msg: `segments ${a.kind} -> ${b.kind} do not meet: ${dp.toFixed(2)} m apart` });
    if (dv > 5) problems.push({ severity: dv > 14 ? 'error' : 'warning', code: 'join_vel', id: f.id, t: tb, t1: tb, n: 1, value: dv, msg: `velocity step of ${dv.toFixed(1)} m/s at the ${a.kind} -> ${b.kind} join` });
  }
  if (!Number.isFinite(st.minAirSpeed)) st.minAirSpeed = 0;
  if (!Number.isFinite(st.minAGL)) st.minAGL = 0;
  if (!Number.isFinite(st.minG)) st.minG = 1;
  return { id: f.id, stats: st, problems };
}

/** One line of figures for a flight (knots, g, degrees, metres). */
export function statsLine(f, st) {
  const kn = (v) => (v / KT).toFixed(0).padStart(4);
  return `${f.id.padEnd(26)} ${f.type.padEnd(5)} ${kn(st.maxSpeed)} ${kn(st.minAirSpeed)}  ${st.maxG.toFixed(1).padStart(4)} ${st.maxBank.toFixed(0).padStart(4)}  ${st.maxClimb.toFixed(1).padStart(5)} ${st.maxDescent.toFixed(1).padStart(6)}  ${st.minAGL.toFixed(0).padStart(6)} ${(st.distance / 1000).toFixed(1).padStart(7)} ${(st.airTime / 60).toFixed(1).padStart(6)}`;
}
export const STATS_HEADER = `${'flight'.padEnd(26)} type  vmax vmin  maxG bank  climb   sink  minAGL    km    min`;
