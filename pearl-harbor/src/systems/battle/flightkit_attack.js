// Attack, combat and loss manoeuvres of the FlightBuilder (installed on its prototype by flightkit.js):
//   torpedoRun, diveBomb, levelBombRun, dropOrdnance, strafePass, racetrack, pursue, jink, crash, ditch.
// Each one is planned backwards from the event that history pins (the hit, the release, the first burst),
// derives the state the aircraft must have when the manoeuvre begins, and lets the builder's connector fly
// the aircraft there on time.  Each creates its Ordnance / Impact / Strafe / Fire records in the plan.
// Renderer-free.
import * as THREE from 'three';
import * as geo from '../../core/geo.js';
import { T } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { Planar, integrate, DEG, G, mod360, dAng, hdgX, hdgZ, bearing, clamp, smooth, KnotPath } from './flightkit_path.js';
import { LinTrack, entityPoint, entityLocal } from './flightkit_flight.js';
import * as perf from './perf.js';
import * as ord from './ordnance.js';

const KT = geo.KT;
const HANG = 1.1; // m: ordnance hangs this far below the aircraft's centre of gravity

/** Target of an attack: { target: entity | id, aim: [x, y, z] model space } or { point: world point spec }. */
function resolveTarget(b, o, t) {
  const kit = b.kit;
  if (o.target) {
    const E = kit.entity(o.target);
    const w = o.aim ? entityPoint(E, t, o.aim, new THREE.Vector3()) : E.getPosition(t, new THREE.Vector3());
    return { E, id: E.id, w, local: o.aim ? o.aim.slice(0, 3) : null };
  }
  const src = o.point != null ? o.point : o.aim;
  if (src == null) throw new Error(`[battle] ${b.f.id}: attack needs { target, aim } or { point }`);
  const p = kit.pt(src);
  return { E: null, id: o.targetId || null, w: new THREE.Vector3(p.x, p.y != null ? p.y : kit.ground(p.x, p.z), p.z), local: null };
}
function ordId(b, suffix) {
  const seq = b._ordSeq || (b._ordSeq = {});
  const n = (seq[suffix] = (seq[suffix] || 0) + 1);
  let id = n > 1 ? `${b.f.id}_${suffix}_${n}` : `${b.f.id}_${suffix}`;
  if (b.plan && b.plan._ids.has(id)) id = b.plan.nextId(`${b.f.id}_${suffix}`);
  return id;
}
function commit(b, made, tg, extra = {}) {
  const { ordnance, impact } = made;
  if (b.plan) {
    b.plan.addOrdnance(ordnance);
    if (impact) {
      const local = tg && tg.E && impact.targetId === tg.id ? (tg.local || entityLocal(tg.E, impact.t, impact.pos)) : null;
      made.impactRec = b.plan.addImpact({ ...impact, local, by: b.f.id, ...extra });
    }
  }
  b.f.ordnanceIds.push(ordnance.id);
  b.last = { ...made, tRelease: ordnance.t0, tHit: ordnance.t1 };
  return made;
}
const turnSign = (x) => (x === 'left' ? -1 : x === 'right' ? 1 : 0);

export function installAttack(FlightBuilder) {
  Object.assign(FlightBuilder.prototype, {

    // =======================================================================================================
    /**
     * Torpedo attack (Type 91 Mod 2): descend to the release height, steady on the bearing for the last seconds,
     * release, then break away over or around the target and jink away low.
     * @param {object} o
     *   target, aim    ship entity (or id) and the point of the hull to strike in MODEL space, e.g. [-16, -4, 20]
     *                  (port side, 4 m below the waterline, 20 m aft of amidships) - or  point: world point
     *   bearing        course of the aircraft and of the torpedo (deg true)
     *   tHit | tRelease   pin one of them; neither = as soon as the aircraft can get there
     *   releaseAlt     m above the water (default 20)      releaseSpeed  m/s (default 160 kn)
     *   range          horizontal distance release -> target (default 600 m; research band 400-1,000)
     *   steady         seconds straight and level before release (default 5)
     *   breakaway      'over' (default: pull up across the target) | 'left' | 'right'
     *   overAlt        m, height over the target for 'over' (default 48)      breakAngle  deg for left / right (default 55)
     *   egressAlt      m after the breakaway (default 25)      jink  false to skip the S-turns afterwards
     *   result         'hit' (default) | 'miss' | 'dud';  miss: the torpedo runs on past the aim point until it runs out or grounds
     *                  (runTo: world point where a miss ends; explode: true if it detonates there)
     *   depth          run depth m (default from the aim point, else 6)      note
     */
    torpedoRun(o) {
      const b = this, kit = b.kit, f = b.f;
      const relAlt = o.releaseAlt != null ? o.releaseAlt : 20, vRel = o.releaseSpeed || 160 * KT, range = o.range || 600, steady = o.steady != null ? o.steady : 5;
      const brg = mod360(o.bearing), dx = hdgX(brg), dz = hdgZ(brg);
      const tl = ord.torpedoTimeline({ alt: relAlt - HANG, speed: vRel, range });
      if (!(tl.waterRun > 0)) { b._problem('error', 'torpedo_range', `range ${range} m is shorter than the air throw`); return b; }
      const result = o.result || 'hit';
      // the gate is reached one roll-response time before the steady stretch, so the wings are level throughout it
      const lead = steady + b.P.rollTime;
      const gateAt = (tGate) => {
        const tg = resolveTarget(b, o, tGate + lead + tl.total);
        return { x: tg.w.x - dx * (range + vRel * lead), z: tg.w.z - dz * (range + vRel * lead), y: relAlt, hdg: brg, v: vRel, vs: 0, t: tGate };
      };
      let tGate;
      if (o.tHit != null) tGate = T(o.tHit) - tl.total - lead;
      else if (o.tRelease != null) tGate = T(o.tRelease) - lead;
      else tGate = b._asap(gateAt, { speed: Math.min(b.vMax() * 0.95, vRel) });
      const tRel = tGate + lead, tHit = tRel + tl.total;
      const tg = resolveTarget(b, o, tHit);
      const tStart = b.c.t;
      // r5: lowFor (m): fly the last stretch before the gate at release height + 3 m (descend early at about 3 deg, then hold low),
      // instead of a straight glide from the previous point that left the Southeast Loch run at 160-215 ft against 'some sixty feet'
      const lowFor = o.lowFor || 0;
      const altNodes = lowFor > 0 ? (L, y0, y1) => {
        const hold = Math.min(lowFor, 0.7 * L), sDown = L - hold, sStart = Math.max(0, sDown - Math.max(300, 19 * (y0 - y1 - 3)));
        if (!(y0 - y1 > 8) || sDown < 60) return [[0, y0], [L, y1]];
        return sStart > 1 ? [[0, y0], [sStart, y0], [sDown, y1 + 3], [L, y1]] : [[0, y0], [sDown, y1 + 3], [L, y1]];
      } : undefined;
      b._connect(gateAt(tGate), { quiet: !!o.quiet, ...(altNodes ? { altNodes } : {}) });
      // steady run to the release point
      const rx = tg.w.x - dx * range, rz = tg.w.z - dz * range;
      const kp = b._open('air');
      kp.push(tRel, rx, relAlt, rz, dx * vRel, 0, dz * vRel);
      b._cursorFromKnot('air');
      // the weapon
      const impactY = tg.local && tg.local[1] < 0 ? tg.w.y : -(o.depth || 4);
      const made = ord.makeTorpedo({
        id: ordId(b, 'torp'), by: f.id, t0: tRel, p0: [rx, relAlt - HANG, rz], v0: [dx * vRel, 0, dz * vRel],
        impact: result === 'miss' ? (o.runTo ? [kit.pt(o.runTo).x, -2, kit.pt(o.runTo).z] : undefined) : [tg.w.x, impactY, tg.w.z],
        depth: o.depth, floor: kit.h ? (x, z) => kit.floor(x, z) : undefined, targetId: tg.id, result, explode: !!o.explode, note: o.note,
      });
      commit(b, made, tg);
      b.setLoad(null, tRel);
      b._event(tRel, 'release', { ordnance: made.ordnance.id, kind: 'torpedo' });
      // breakaway
      const mode = o.breakaway || 'over', egAlt = o.egressAlt != null ? o.egressAlt : 25;
      const vEg = Math.min(perf.maxSpeed(b.type, null, 0) * 0.93, vRel * 1.18);
      const pl = new Planar(rx, rz, brg);
      let an;
      if (mode === 'over') {
        const over = o.overAlt != null ? o.overAlt : 48, beyond = 420;
        pl.line(range + beyond);
        an = [[0, relAlt], [Math.max(60, range - 70), over], [range + 60, over], [range + beyond, egAlt]];
      } else {
        const sgn = mode === 'left' ? -1 : 1, ang = o.breakAngle || 55;
        const R = perf.turnRadius(vRel, Math.min(b.P.bankMax - 5, 52));
        pl.line(25).arc(R, sgn, ang).line(520);
        an = [[0, relAlt], [pl.len * 0.5, Math.max(relAlt, egAlt)], [pl.len, egAlt]];
      }
      b._flyPlanar(pl, { vC: vEg, altNodes: an });
      if (o.jink !== false) b.jink({ duration: 7, amp: 10, period: 4.5 });
      f._phase.set(Math.max(tStart, tGate - 35), 'attack'); f._phase.set(tRel + 1.5, 'egress');
      f._throttle.ramp(tRel, tRel + 1, 1.0);
      b.low(Math.max(tStart, tGate - 90), b.c.t + 25, 4);
      b.last.tGate = tGate; b.last.timeline = tl;
      b._log('torpedoRun', { ordnance: made.ordnance.id, target: tg.id, result: made.ordnance.result, tGate, tRelease: tRel, tHit: made.ordnance.t1, bearing: brg, range, releaseAlt: relAlt, releaseSpeed: vRel, steady, fall: tl.tFall, waterRun: made.ordnance.waterRun, breakaway: mode });
      return b;
    },

    // =======================================================================================================
    /**
     * Release ordnance from wherever the aircraft is at time t (which must lie inside what has been built):
     * wingmen dropping on their leader's signal, pattern bombing, salvoes.  The bomb falls ballistically from the
     * aircraft's own position and velocity; if the documented strike point is given the fall is steered onto it.
     * @param {object} o  t, kind ('bomb800' | 'bomb250' | 'bomb60'; default = the carried load), target + aim | point (optional strike point),
     *                    result ('hit' | 'near_miss' | 'miss' | 'dud'), surface, size, note, loadAfter (load still carried afterwards, default null)
     */
    dropOrdnance(o) {
      const b = this, kit = b.kit, f = b.f, t = T(o.t != null ? o.t : b.c.t);
      const st = b._stateAt(t);
      if (!st) { b._problem('error', 'drop_time', `dropOrdnance at ${t.toFixed(1)} is outside the built path`); return b; }
      const kind = o.kind || f._load.at(t) || 'bomb250';
      const want = o.target || o.point || o.aim ? (() => { const fall = ord.bombFall(kind, Math.hypot(st.v.x, st.v.z), st.v.y, Math.max(1, st.p.y - HANG)).tFall; return resolveTarget(b, o, t + fall); })() : null;
      const result = o.result || (want && want.E ? 'hit' : 'miss');
      const made = ord.makeBomb({
        id: ordId(b, kind === 'bomb800' ? 'b800' : kind === 'bomb60' ? 'b60' : 'b250'), kind, by: f.id, t0: t, p0: [st.p.x, st.p.y - HANG, st.p.z], v0: [st.v.x, st.v.y, st.v.z],
        ground: (x, z) => kit.ground(x, z), impactAt: want ? [want.w.x, want.w.y, want.w.z] : undefined,
        targetId: want ? want.id : (o.targetId || null), result, surface: o.surface, size: o.size, note: o.note,
      });
      fixSurface(kit, made, o, want, result);
      commit(b, made, want);
      if (made.ordnance.nudge > (o.nudgeMax || 60)) b._problem('warning', 'nudge', `bomb ${made.ordnance.id} had to be steered ${made.ordnance.nudge.toFixed(0)} m onto its strike point`);
      f._load.set(t, o.loadAfter !== undefined ? o.loadAfter : null);
      if (t >= b.c.t - 1e-6) { b.load = o.loadAfter !== undefined ? o.loadAfter : null; f.vStallNow = perf.stallSpeed(b.type, b.load); }
      b._event(t, 'release', { ordnance: made.ordnance.id, kind });
      return b;
    },

    // =======================================================================================================
    /**
     * Level bombing run: straight and level over the run-in, release point solved from the ballistic fall
     * (800 kg from 3,000 m falls about 26 s and is thrown about 1.9 km forward), then straight on for a few seconds.
     * @param {object} o
     *   target, aim | point     what to hit       tHit | tRelease (neither = as soon as possible)
     *   alt        bombing altitude, world y (default: the present altitude)      speed  m/s ground speed (default: present speed)
     *   runHeading deg (default: the bearing from the aircraft to the target)     runLength  m of straight run before release (default 45 s worth)
     *   after      seconds straight and level after release (default 8)
     *   kind, result, surface, size, note  as dropOrdnance      release: false = fly the run but drop nothing (an aborted pass)
     */
    levelBombRun(o) {
      const b = this, kit = b.kit, f = b.f, c0 = b.c;
      const kind = o.kind || b.load || 'bomb800';
      const alt = o.alt != null ? o.alt : c0.y, v = o.speed || Math.max(c0.v, b.vMin());
      const first = resolveTarget(b, o, o.tHit != null ? T(o.tHit) : c0.t);
      const hdg = o.runHeading != null ? mod360(o.runHeading) : bearing(c0.x, c0.z, first.w.x, first.w.z);
      const dx = hdgX(hdg), dz = hdgZ(hdg), runLen = o.runLength || v * 45;
      const solve = (tHit) => { const tg = resolveTarget(b, o, tHit); return { tg, s: ord.solveBombRelease({ kind, impact: [tg.w.x, tg.w.y, tg.w.z], tHit, heading: hdg, speed: v, gamma: 0, alt: alt - HANG }) }; };
      const ipAt = (tIP) => { // run-in start for a given arrival time there
        const tRel = tIP + runLen / v;
        let q = solve(tRel + 26);
        for (let k = 0; k < 2; k++) q = solve(tRel + q.s.tFall);
        return { x: q.s.p0[0] - dx * runLen, z: q.s.p0[2] - dz * runLen, y: alt, hdg, v, vs: 0, t: tIP, q };
      };
      let ip;
      if (o.tHit != null) { const q = solve(T(o.tHit)); ip = { x: q.s.p0[0] - dx * runLen, z: q.s.p0[2] - dz * runLen, y: alt, hdg, v, vs: 0, t: q.s.t0 - runLen / v, q }; }
      else if (o.tRelease != null) ip = ipAt(T(o.tRelease) - runLen / v);
      else ip = ipAt(b._asap((t) => ipAt(t), { speed: v }));
      const { tg, s } = ip.q;
      const tStart = c0.t;
      b._connect(ip, { quiet: !!o.quiet });
      const kp = b._open('air'), after = o.after != null ? o.after : 8;
      kp.push(s.t0, s.p0[0], alt, s.p0[2], dx * v, 0, dz * v);
      kp.push(s.t0 + after, s.p0[0] + dx * v * after, alt, s.p0[2] + dz * v * after, dx * v, 0, dz * v);
      b._cursorFromKnot('air');
      f._phase.set(Math.max(tStart, ip.t - 5), 'attack'); f._phase.set(s.t0 + 2, 'egress');
      if (o.release !== false) {
        const result = o.result || (tg.E ? 'hit' : 'miss');
        const made = ord.makeBomb({ id: ordId(b, kind === 'bomb800' ? 'b800' : kind === 'bomb60' ? 'b60' : 'b250'), kind, by: f.id, t0: s.t0, p0: s.p0, v0: s.v0, impactAt: [tg.w.x, tg.w.y, tg.w.z], targetId: tg.id, result, surface: o.surface, size: o.size, note: o.note });
        fixSurface(kit, made, o, tg, result);
        commit(b, made, tg);
        b.setLoad(o.loadAfter !== undefined ? o.loadAfter : null, s.t0);
        b._event(s.t0, 'release', { ordnance: made.ordnance.id, kind });
        b.last.fall = s;
      } else b.last = { tRelease: s.t0, tHit: s.t0 + s.tFall, fall: s, aborted: true };
      b.last.tIP = ip.t;
      b._log('levelBombRun', { target: tg.id, tIP: ip.t, tRelease: s.t0, tHit: s.t0 + s.tFall, alt, speed: v, heading: hdg, runLength: runLen, fall: s.tFall, throw: s.throw, released: o.release !== false });
      return b;
    },

    // =======================================================================================================
    /**
     * Dive-bombing attack: wing-over into the dive, dive brakes out, release, pull out, low egress.
     * @param {object} o
     *   target, aim | point      what to hit;   tHit | tRelease (neither = as soon as possible)
     *   rollInAlt   world y at which the dive starts (default: the present altitude, at least 1,500 m above the target)
     *   diveAngle   deg below the horizon (default 55)       diveHeading  deg: direction of travel in the dive (default: bearing aircraft -> target)
     *   rollIn      'left' | 'right' | 'straight' and rollInAngle (deg, default 70): the turn made while nosing over
     *   releaseAlt  m above the target (default 450)          pullOutAlt  m above the target at the bottom of the pull-out (default: from the type's gStd)
     *   exit        'straight' | 'left' | 'right' | heading (deg): the turn after the pull-out;   exitAlt  m above the target (default 60)
     *   kind ('bomb250'), result, surface, size, note, loadAfter
     */
    diveBomb(o) {
      const b = this, kit = b.kit, f = b.f, P = b.P, c0 = b.c;
      const kind = o.kind || b.load || 'bomb250';
      const delta = o.diveAngle || 55;
      const tg0 = resolveTarget(b, o, o.tHit != null ? T(o.tHit) : c0.t);
      const yT = tg0.w.y;
      const relH = (o.releaseAlt != null ? o.releaseAlt : 450), yRel = yT + relH;
      const rollInAlt = o.rollInAlt != null ? o.rollInAlt : Math.max(c0.y, yT + 1500);
      const psi = o.diveHeading != null ? mod360(o.diveHeading) : bearing(c0.x, c0.z, tg0.w.x, tg0.w.z);
      const A = o.rollIn === 'straight' ? 0 : (o.rollIn === 'right' ? 1 : -1) * (o.rollInAngle != null ? o.rollInAngle : 70);
      const vEntry = clamp(o.entrySpeed || Math.min(c0.v, b.vCruise()), b.vMin() * 1.1, b.vCruise() * 1.1);
      const vTerm = P.vDive;
      // 1. simulate the entry and the dive from a local origin
      const Te = Math.max(4.5, Math.abs(A) / 13, delta / 10);
      const sim = integrate({ t: 0, x: 0, y: rollInAlt, z: 0, hdg: psi - A, gam: 0, v: vEntry }, 120, (tau, s, u) => {
        if (tau < Te) { const q = tau / Te, w = (6 * q * (1 - q)) / Te; u.hdgRate = A * w; u.gamRate = -delta * w; }
        else { u.hdgRate = 0; u.gamRate = (-delta - s.gam) / 0.3; }
        u.acc = -G * Math.sin(s.gam * DEG) * Math.max(0, 1 - (s.v / vTerm) * (s.v / vTerm)) - 0.4 * (s.gam > -5 ? 1 : 0);
        return u;
      }, { dt: 0.02, emit: 0.4, until: (s) => s.y <= yRel });
      const e = sim.end;
      if (e.y > yRel + 5) { b._problem('error', 'dive', 'dive did not reach the release altitude'); return b; }
      const Td = e.t, vRel = e.v;
      // 2. where must the release happen?
      const solve = (tHit) => { const tg = resolveTarget(b, o, tHit); return { tg, s: ord.solveBombRelease({ kind, impact: [tg.w.x, tg.w.y, tg.w.z], tHit, heading: psi, speed: vRel, gamma: -delta, alt: e.y - HANG }) }; };
      const entryAt = (tEntry) => {
        let q = solve(tEntry + Td + 4);
        for (let k = 0; k < 2; k++) q = solve(tEntry + Td + q.s.tFall);
        return { x: q.s.p0[0] - e.x, z: q.s.p0[2] - e.z, y: rollInAlt, hdg: mod360(psi - A), v: vEntry, vs: 0, t: tEntry, q };
      };
      let en;
      if (o.tHit != null) { const q = solve(T(o.tHit)); en = { x: q.s.p0[0] - e.x, z: q.s.p0[2] - e.z, y: rollInAlt, hdg: mod360(psi - A), v: vEntry, vs: 0, t: q.s.t0 - Td, q }; }
      else if (o.tRelease != null) en = entryAt(T(o.tRelease) - Td);
      else en = entryAt(b._asap((t) => entryAt(t), { speed: b.vCruise() }));
      const { tg, s } = en.q;
      const tStart = c0.t;
      b._connect(en, { quiet: !!o.quiet });
      // 3. entry + dive knots
      const kp = b._open('air');
      for (let i = 1; i < sim.knots.length; i++) { const k = sim.knots[i]; kp.push(k[0] + en.t, k[1] + en.x, k[2], k[3] + en.z, k[4], k[5], k[6]); }
      b._cursorFromKnot('air');
      const tRel = b.c.t;
      // 4. the bomb
      const result = o.result || (tg.E ? 'hit' : 'miss');
      const made = ord.makeBomb({ id: ordId(b, kind === 'bomb800' ? 'b800' : kind === 'bomb60' ? 'b60' : 'b250'), kind, by: f.id, t0: tRel, p0: [b.c.x, b.c.y - HANG, b.c.z], v0: s.v0, impactAt: [tg.w.x, tg.w.y, tg.w.z], targetId: tg.id, result, surface: o.surface, size: o.size, note: o.note });
      fixSurface(kit, made, o, tg, result);
      commit(b, made, tg);
      b.setLoad(o.loadAfter !== undefined ? o.loadAfter : null, tRel);
      b._event(tRel, 'release', { ordnance: made.ordnance.id, kind });
      // 5. pull-out: constant load factor until level; n solved for the requested bottom height when given
      const st0 = { t: tRel, x: b.c.x, y: b.c.y, z: b.c.z, hdg: psi, gam: -delta, v: vRel };
      const pull = (n) => integrate(st0, 40, (tau, sN, u) => {
        const nn = 1 + (n - 1) * smooth((tau - 0.35) / 0.7);
        u.gamRate = ((nn - Math.cos(sN.gam * DEG)) * G / sN.v) / DEG;
        u.acc = -G * Math.sin(sN.gam * DEG) * 0.55 - 0.02 * (sN.v - vRel);
        u.hdgRate = 0;
        return u;
      }, { dt: 0.02, emit: 0.3, until: (sN) => sN.gam >= -0.2 });
      let n = Math.min(P.gStd, P.gMax), po = pull(n);
      if (o.pullOutAlt != null) {
        const want = yT + o.pullOutAlt;
        let lo = 1.6, hi = P.gMax;
        if (pull(hi).end.y < want) b._problem('warning', 'pullout', `cannot bottom out at ${o.pullOutAlt} m even at ${hi} g (reaches ${(pull(hi).end.y - yT).toFixed(0)} m)`);
        for (let k = 0; k < 22; k++) { const m = 0.5 * (lo + hi); if (pull(m).end.y < want) lo = m; else hi = m; }
        n = hi; po = pull(n);
      }
      b._knots(po.knots.slice(1));
      const tBottom = b.c.t, yBottom = b.c.y;
      b.c.vs = 0;
      // 6. low egress
      const exitAlt = yT + (o.exitAlt != null ? o.exitAlt : 60);
      const vEg = Math.min(perf.maxSpeed(b.type, null, 0) * 0.95, b.c.v);
      const R = perf.turnRadius(b.c.v, Math.min(P.bankMax - 10, 50));
      const pl = new Planar(b.c.x, b.c.z, psi);
      const ex = o.exit;
      let ang = 0, sgn = 0;
      if (typeof ex === 'number') { const d = dAng(psi, ex); ang = Math.abs(d); sgn = Math.sign(d) || 1; } else if (ex === 'left' || ex === 'right') { ang = o.exitAngle || 60; sgn = ex === 'left' ? -1 : 1; }
      pl.line(120);
      if (ang > 0.5) pl.arc(R, sgn, ang);
      pl.line(900);
      b._flyPlanar(pl, { vC: vEg, aMax: 3.2, altNodes: [[0, yBottom], [pl.len * 0.75, Math.min(yBottom, exitAlt)], [pl.len, Math.min(yBottom, exitAlt)]] });
      f._brake.ramp(en.t - 1, en.t + 1.5, 1); f._brake.ramp(tRel + 0.3, tRel + 1.5, 0);
      f._throttle.ramp(en.t, en.t + 2, 0.25); f._throttle.ramp(tRel + 0.5, tRel + 2, 1.0);
      f._phase.set(Math.max(tStart, en.t - 8), 'attack'); f._phase.set(tBottom, 'egress');
      b.low(tRel, b.c.t + 25, 12);
      b.last.dive = { tEntry: en.t, tRelease: tRel, releaseSpeed: vRel, releaseAlt: e.y - yT, diveAngle: delta, pullG: n, bottom: yBottom - yT, tBottom, fall: s, duration: Td };
      b._log('diveBomb', { ordnance: made.ordnance.id, target: tg.id, result, tEntry: en.t, tRelease: tRel, tHit: made.ordnance.t1, rollInAlt, diveAngle: delta, diveHeading: psi, releaseAlt: e.y - yT, releaseSpeed: vRel, pullG: n, bottom: yBottom - yT, tBottom, fall: s.tFall, throw: s.throw });
      return b;
    },

    // =======================================================================================================
    /**
     * Strafing pass: shallow dive onto a line on the ground / water, the fall of shot walking from lineStart to
     * lineEnd while the aircraft flattens out to altFire, then a climbing break.  Emits a Strafe with the firing window.
     * @param {object} o
     *   lineStart, lineEnd   world points (the burst sweeps from the first to the second)
     *   tFire      time the guns open (default: as soon as the aircraft can get there)
     *   altIn      m above the ground at the push-over (default 220)     altFire  m above the ground when the burst ends (default 18)
     *   speed      m/s (default: a fast cruise)      lead  m between the aircraft and its fall of shot (default 260)
     *   pullUpTo   m above the ground after the pass (default 140)       exit  'straight' | 'left' | 'right'  (+ exitAngle, default 45)
     *   targetId   entity being strafed (for the Strafe record)          turn  'left' | 'right': force the direction of the turn-in
     *   bank       deg used for the turn-in (default the type's standard bank; fighters reversing over a field use 50-60)
     *   strict     true: a pinned tFire that cannot be met is an error (default: the pass is flown as soon as possible and noted)
     */
    strafePass(o) {
      const b = this, kit = b.kit, f = b.f, P = b.P;
      const A = kit.pt(o.lineStart), B = kit.pt(o.lineEnd);
      const gA = A.y != null ? A.y : kit.ground(A.x, A.z), gB = B.y != null ? B.y : kit.ground(B.x, B.z);
      const L = Math.hypot(B.x - A.x, B.z - A.z), h = bearing(A.x, A.z, B.x, B.z), dx = hdgX(h), dz = hdgZ(h);
      if (L < 5) { b._problem('error', 'strafe', 'strafing line shorter than 5 m'); return b; }
      const v = o.speed || Math.min(perf.maxSpeed(b.type, b.load, 0) * 0.85, b.vCruise() * 1.3);
      const altFire = o.altFire != null ? o.altFire : 18, Tf = L / v;
      const maxDive = Math.tan((o.maxDive || 20) * DEG);
      let lead = o.lead || 260;
      if ((altFire * Math.exp(L / lead)) / lead > maxDive) { // lengthen the lead until the opening dive is acceptable
        let lo = lead, hi = 6000;
        for (let k = 0; k < 40; k++) { const m = 0.5 * (lo + hi); if ((altFire * Math.exp(L / m)) / m > maxDive) lo = m; else hi = m; }
        lead = hi;
      }
      const k = v / lead, hS = altFire * Math.exp(k * Tf), tanS = hS / lead;
      const altIn = Math.max(o.altIn != null ? o.altIn : 220, hS + 20);
      const dPre = (altIn - hS) / tanS;
      const gnd = (x) => gA + (gB - gA) * clamp(x / L, 0, 1);
      const entry = { x: A.x - dx * (lead + dPre), z: A.z - dz * (lead + dPre), y: gA + altIn, hdg: h, v, vs: -v * tanS };
      const turn = turnSign(o.turn);
      let tP;
      if (o.tFire != null) {
        tP = T(o.tFire) - dPre / v;
        // a pinned time the aircraft cannot make is flown as soon as possible instead (and noted) unless o.strict
        if (!o.strict && tP < b.c.t + 20) { const tE = b._asap(() => entry, { speed: v, turn, bank: o.bank, margin: 1.0 }); if (tE > tP) { b._note(`strafing pass pinned for ${T(o.tFire).toFixed(0)} flown ${(tE - tP).toFixed(0)} s late: could not get there in time`); tP = tE; } }
      } else tP = b._asap(() => entry, { speed: v, turn, bank: o.bank });
      entry.t = tP;
      const tFire = tP + dPre / v, tStart = b.c.t;
      b._connect(entry, { turn, quiet: true, speed: v, bank: o.bank });
      const kp = b._open('air');
      kp.push(tFire, A.x - dx * lead, gA + hS, A.z - dz * lead, v * dx, -v * tanS, v * dz);
      for (let i = 1, n = Math.max(3, Math.ceil(Tf / 0.25)); i <= n; i++) {
        const tau = (Tf * i) / n, x = -lead + v * tau, hh = altFire * Math.exp(k * (Tf - tau));
        const slope = x > 0 && x < L ? (gB - gA) / L : 0;
        kp.push(tFire + tau, A.x + dx * x, gnd(x) + hh, A.z + dz * x, v * dx, -k * hh + slope * v, v * dz);
      }
      b._cursorFromKnot('air');
      const tEnd = tFire + Tf;
      // pull up and break
      const up = o.pullUpTo != null ? o.pullUpTo : 140, sgn = turnSign(o.exit), ang = sgn ? (o.exitAngle || 45) : 0;
      const pl = new Planar(b.c.x, b.c.z, h).line(140);
      if (ang) pl.arc(perf.turnRadius(v, Math.min(P.bankMax - 15, 50)), sgn, ang);
      pl.line(520);
      const gE = kit.ground(pl.x, pl.z);
      b._flyPlanar(pl, { vC: v * 0.94, altNodes: [[0, b.c.y], [pl.len, Math.max(gE, gB) + up]] });
      const rec = { id: `${f.id}_strafe${(b._strafeSeq = (b._strafeSeq || 0) + 1)}`, by: f.id, t0: tFire, t1: tEnd, p0: [A.x, gA, A.z], p1: [B.x, gB, B.z], targetId: o.targetId || null };
      if (b.plan) b.plan.addStrafe(rec);
      f._firing.add(tFire, tEnd);
      b._event(tFire, 'gunfire', { t1: tEnd, strafe: rec.id });
      f._phase.set(Math.max(tStart, tP - 4), 'attack'); f._phase.set(tEnd + 0.5, 'egress');
      b.low(Math.max(tStart, tP - 15), b.c.t + 20, 4);
      b.last = { strafe: rec, tFire, tEnd, lead, startDive: Math.atan(tanS) / DEG, hStart: hS };
      b._log('strafePass', { strafe: rec.id, tPushOver: tP, tFire, tEnd, speed: v, lead, startDive: Math.atan(tanS) / DEG, altStart: hS, altEnd: altFire, length: L });
      return b;
    },

    /**
     * Repeated passes on a racetrack: each pass is flown as soon as the aircraft can come round again.
     * @param {Array<object>|function} passes  strafePass options per pass, or (i) => options
     * @param {object} [o]  n (when `passes` is a function), turn: 'left' | 'right' (direction of the pattern, default 'left')
     */
    racetrack(passes, o = {}) {
      const n = typeof passes === 'function' ? (o.n || 2) : passes.length, turn = o.turn || 'left';
      for (let i = 0; i < n; i++) {
        const p = typeof passes === 'function' ? passes(i) : passes[i];
        this.strafePass({ exit: turn, turn: i > 0 ? turn : undefined, ...p });
      }
      return this;
    },

    // =======================================================================================================
    /**
     * Pursuit of another flight (dogfight): a rate-limited pursuit curve integrated against the target's path.
     * @param {Flight} target   built Flight
     * @param {object} o  until (time, required);  mode: 'lead' (default) | 'pure' | 'lag';  range (m to hold behind the target, default 200);
     *                    up (m above the target, default 0);  g (load factor limit, default the type's gStd);  minAGL (m kept above the terrain, default 45)
     */
    pursue(target, o = {}) {
      const b = this, f = b.f, P = b.P, c = b.c, kit = b.kit;
      const until = T(o.until), mode = o.mode || 'lead', range = o.range || 200, up = o.up || 0, floorAGL = o.minAGL != null ? o.minAGL : 45;
      if (!(until > c.t + 0.5)) { b._problem('warning', 'pursue', 'pursue: until is not after the cursor'); return b; }
      const gLim = Math.min(o.g || P.gStd, P.gMax);
      const tp = new THREE.Vector3(), tv = new THREE.Vector3();
      const vmin = b.vMin(), vmax = b.vMax() * 0.97;
      const r = integrate({ t: c.t, x: c.x, y: c.y, z: c.z, hdg: c.hdg, gam: Math.atan2(c.vs, Math.max(c.v, 1)) / DEG, v: Math.hypot(c.v, c.vs) }, until - c.t, (tau, s, u) => {
        target.getPosition(s.t, tp); target.getVelocity(s.t, tv);
        const tvh = Math.hypot(tv.x, tv.z) || 1;
        let ax = tp.x, az = tp.z, ay = tp.y + up;
        const d0 = Math.hypot(tp.x - s.x, tp.z - s.z);
        if (mode === 'lead') { const lt = clamp(d0 / 320, 0, 1.4); ax += tv.x * lt; az += tv.z * lt; ay += tv.y * lt; }
        else if (mode === 'lag') { ax -= (tv.x / tvh) * 70; az -= (tv.z / tvh) * 70; }
        const dh = Math.hypot(ax - s.x, az - s.z);
        const want = bearing(s.x, s.z, ax, az), dA = dAng(s.hdg, want);
        const nAvail = Math.min(gLim, Math.max(1.05, Math.pow(s.v / b.f.vStallNow, 2) * 0.9));
        const rate = (G * Math.sqrt(Math.max(0.01, nAvail * nAvail - 1)) / s.v) / DEG;
        u.hdgRate = clamp(dA * 1.5, -rate, rate);
        const vDes = clamp(tvh + clamp((d0 - range) * 0.16, -18, 60), vmin, vmax);
        u.acc = clamp((vDes - s.v) * 0.8, -3.5, P.accelAir * 1.6);
        let gamDes = clamp((Math.atan2(ay - s.y, Math.max(dh, 60)) / DEG) * 1.4, -40, 32);
        // never chase into the ground: look at the terrain under and a few seconds ahead
        const cg = Math.cos(s.gam * DEG), ah = s.v * cg * 4;
        const gnd = Math.max(kit.ground(s.x, s.z), kit.ground(s.x + hdgX(s.hdg) * ah, s.z + hdgZ(s.hdg) * ah), kit.ground(s.x + hdgX(s.hdg) * ah * 2, s.z + hdgZ(s.hdg) * ah * 2));
        const room = s.y - gnd - floorAGL;
        if (room < 60) gamDes = Math.max(gamDes, clamp((60 - room) * 0.35, 0, 22));
        // energy: climbing costs speed (a zoom) once the rate of climb exceeds what the engine gives
        const climbNow = perf.climbRate(b.type, b.load, s.y);
        u.acc = Math.min(u.acc, G * ((1.25 * climbNow) / s.v - Math.sin(s.gam * DEG)));
        if (s.v < vmin * 1.08) gamDes = Math.min(gamDes, Math.asin(clamp(climbNow / s.v, 0, 0.5)) / DEG);
        const pr = (((nAvail - 1) * G) / s.v) / DEG;
        u.gamRate = clamp((gamDes - s.gam) * 1.3, -pr, pr);
        return u;
      }, { dt: 0.05, emit: 0.4 });
      b._open('air');
      b._knots(r.knots.slice(1));
      f._phase.set(c.t, o.phase || 'attack');
      f._throttle.ramp(c.t, c.t + 1.5, 1.0);
      b._log('pursue', { target: target.id, t0: c.t, t1: until, mode, range });
      return b;
    },

    /**
     * Evasive S-turns along the present track.
     * @param {object} [o] duration (s, default 6), amp (deg of heading swing, default 12), period (s, default 4), climb (deg flight-path angle to hold, default 0)
     */
    jink(o = {}) {
      const b = this, c = b.c, P = b.P;
      const dur = o.duration || 6, period = o.period || 4, w = (2 * Math.PI) / period;
      const rateMax = perf.turnRate(Math.max(c.v, 20), perf.maxBankAt(b.type, b.load, c.v)) * 0.8;
      const amp = Math.min(o.amp != null ? o.amp : 12, rateMax / w);
      const sgn = hashString(b.f.id) & 1 ? 1 : -1, gT = o.climb || 0;
      const r = integrate({ t: c.t, x: c.x, y: c.y, z: c.z, hdg: c.hdg, gam: Math.atan2(c.vs, Math.max(c.v, 1)) / DEG, v: Math.hypot(c.v, c.vs) }, dur, (tau, s, u) => {
        const env = smooth(tau / 1.2) * smooth((dur - tau) / 1.2);
        u.hdgRate = sgn * amp * w * Math.cos(w * tau) * env;
        u.gamRate = clamp((gT - s.gam) / 0.8, -4, 4);
        u.acc = 0;
        return u;
      }, { dt: 0.05, emit: 0.35 });
      b._open('air');
      b._knots(r.knots.slice(1));
      return b;
    },

    // =======================================================================================================
    /** Cut the built flight at time t (it is hit there): later path, state changes and events are discarded. */
    _truncate(t) {
      const b = this, f = b.f, S = f.segs;
      while (S.length > 1 && S[S.length - 1].t0 >= t - 1e-6) S.pop();
      const last = S[S.length - 1];
      if (last.kind === 'path') {
        last.path.truncate(t);
        b.kp = last.path; b.seg = last;
        b._cursorFromKnot(last.mode === 'ground' ? 'ground' : 'air');
      } else {
        last.t1 = Math.min(last.t1, t);
        b.kp = null; b.seg = null;
        b._setCursorFromSeg(last, 'air');
      }
      for (const tr of [f._phase, f._load, f._gear, f._smoke, f._fire, f._throttle, f._flaps, f._hook, f._brake]) tr.cut(t);
      f._firing.cut(t);
      const lost = f.events.filter((e) => e.t > t && e.type === 'release');
      if (lost.length) b._problem('error', 'release_after_loss', `${lost.length} ordnance release(s) are scheduled after the aircraft is lost at ${t.toFixed(1)}`);
      f.events = f.events.filter((e) => e.t <= t);
      f.lowWindows = f.lowWindows.filter((w) => w.t0 < t).map((w) => ({ ...w, t1: Math.min(w.t1, t) }));
      f.fate = null;
      b.load = f._load.last();
      return b;
    },

    /**
     * Loss of the aircraft.  From the fatal damage at `t` the aircraft trails smoke / fire and follows the chosen
     * style to the surface; an aircraft_crash Impact (and, on land or a ship, a Fire) is added and the flight ends.
     * @param {object} o
     *   t        time of the fatal damage (default: the cursor; an earlier time cuts the path already built)
     *   style    'dive' (default: nose drops, steepening) | 'spin' | 'glide' (under control, shallow) | 'disintegrate' (explodes in the air)
     *   impact   world point to come down on, or 'ballistic' (default: wherever the motion ends)
     *   target   entity (id) struck, with optional  aim: [x, y, z] model-space point (crash into a ship / building)
     *   smoke, fire   0..1 levels reached within ~1.5 s (defaults by style)
     *   fate     'shot_down' (default) | 'crashed'        cause, note
     *   burn     seconds the wreck burns on land (default 900; 0 = no Fire)       size  Impact size (default from the aircraft mass)
     */
    crash(o = {}) {
      const b = this, kit = b.kit, f = b.f, P = b.P;
      const tH = o.t != null ? T(o.t) : b.c.t;
      if (tH < b.c.t - 1e-6) b._truncate(tH);
      else if (tH > b.c.t + 0.05) { b._problem('error', 'crash_time', `crash at ${tH.toFixed(1)} is after the end of the built path (${b.c.t.toFixed(1)}): fly there first`); return b; }
      const c = b.c, style = o.style || 'dive', hs = hashString(f.id);
      const rnd = (k) => ((hs >>> (k * 5)) & 31) / 31; // deterministic per-aircraft variety
      let tgt = null;
      if (o.target) tgt = resolveTarget(b, { target: o.target, aim: o.aim }, tH + 6);
      else if (o.impact && o.impact !== 'ballistic') { const p = kit.pt(o.impact); tgt = { E: null, id: o.targetId || null, w: new THREE.Vector3(p.x, p.y != null ? p.y : kit.ground(p.x, p.z), p.z), local: null }; }
      const surfY = (x, z) => kit.ground(x, z);
      const s0 = { t: c.t, x: c.x, y: c.y, z: c.z, hdg: c.hdg, gam: Math.atan2(c.vs, Math.max(c.v, 1)) / DEG, v: Math.hypot(c.v, c.vs) };
      const hit = (s) => s.y <= surfY(s.x, s.z) + 0.3 || (tgt && Math.hypot(s.x - tgt.w.x, s.z - tgt.w.z) < 10 && s.y <= tgt.w.y + 3);
      const side = o.side === 'left' ? -1 : o.side === 'right' ? 1 : (hs & 1 ? 1 : -1);
      let r, extra = null, airburst = null;
      if (style === 'spin') {
        const yaw = side * (150 + 60 * rnd(1));
        r = integrate(s0, 240, (tau, s, u) => {
          u.hdgRate = yaw * smooth(tau / 1.6);
          u.gamRate = clamp((-72 - s.gam) / 0.9, -38, 10);
          u.acc = clamp((48 - s.v) / 1.2, -12, 9);
          return u;
        }, { dt: 0.02, emit: 0.1, until: hit });
        const roll = new LinTrack(0); roll.key(s0.t, 0); roll.key(s0.t + 400, side * 400 * 70);
        extra = { roll };
      } else if (style === 'disintegrate') {
        airburst = { t: tH, pos: [c.x, c.y, c.z] };
        r = integrate(s0, 400, (tau, s, u) => {
          u.hdgRate = side * 6;
          u.gamRate = (-(G * Math.cos(s.gam * DEG)) / Math.max(s.v, 12)) / DEG;
          u.acc = -G * Math.sin(s.gam * DEG) - (G * s.v * s.v) / (75 * 75);
          return u;
        }, { dt: 0.02, emit: 0.25, until: hit });
        const roll = new LinTrack(0), pit = new LinTrack(0);
        roll.key(s0.t, 0); roll.key(s0.t + 400, side * 400 * 260); pit.key(s0.t, 0); pit.key(s0.t + 400, 400 * 190);
        extra = { roll, pitch: pit };
      } else if (style === 'glide') {
        const vG = perf.stallSpeed(b.type, b.load) * 1.3;
        const rate = perf.turnRate(Math.max(vG, s0.v * 0.8), 25);
        r = integrate(s0, 900, (tau, s, u) => {
          let gT = -5.5;
          u.hdgRate = 0;
          if (tgt) {
            const dh = Math.hypot(tgt.w.x - s.x, tgt.w.z - s.z);
            u.hdgRate = dh > 40 ? clamp(dAng(s.hdg, bearing(s.x, s.z, tgt.w.x, tgt.w.z)) * 1.2, -rate, rate) : 0;
            gT = clamp(Math.atan2(tgt.w.y - s.y, Math.max(dh, 15)) / DEG, -14, 1.5);
          }
          u.gamRate = clamp((gT - s.gam) / 1.0, -5, 4);
          u.acc = clamp((vG - s.v) / 3, -2.5, 1.0);
          return u;
        }, { dt: 0.05, emit: 0.5, until: hit });
      } else { // 'dive'
        const nose = -(52 + 22 * rnd(2)), pr = 7 + 7 * rnd(3), drift = side * (2 + 6 * rnd(4));
        const rate = perf.turnRate(Math.max(s0.v, 30), 40);
        r = integrate(s0, 400, (tau, s, u) => {
          let gT = nose;
          u.hdgRate = drift * smooth(tau / 2);
          if (tgt) {
            const dh = Math.hypot(tgt.w.x - s.x, tgt.w.z - s.z);
            u.hdgRate = dh > 30 ? clamp(dAng(s.hdg, bearing(s.x, s.z, tgt.w.x, tgt.w.z)) * 1.5, -rate, rate) : 0;
            gT = clamp(Math.atan2(tgt.w.y - s.y, Math.max(dh, 8)) / DEG, -80, 5);
          }
          u.gamRate = clamp((gT - s.gam) / 0.6, -pr, tgt ? pr : 2);
          u.acc = clamp(-G * Math.sin(s.gam * DEG) * 0.8 - 0.012 * Math.max(0, s.v - P.vNe * 0.8) * s.v, -3, 8);
          return u;
        }, { dt: 0.02, emit: 0.3, until: hit });
        const roll = new LinTrack(0); roll.key(s0.t, 0); roll.key(s0.t + 2, 0); roll.key(s0.t + 400, side * 398 * (18 + 30 * rnd(5)));
        extra = { roll };
      }
      // steer the end of the fall onto the requested point (small corrections only; large ones are reported)
      const K = r.knots, kN = K[K.length - 1], T0 = K[0][0], TT = Math.max(0.05, kN[0] - T0);
      const end = tgt ? [tgt.w.x, tgt.w.y, tgt.w.z] : [kN[1], surfY(kN[1], kN[3]), kN[3]];
      const ex = end[0] - kN[1], ey = end[1] - kN[2], ez = end[2] - kN[3], miss = Math.hypot(ex, ez);
      if (tgt && miss > 25 + 0.15 * Math.hypot(kN[1] - s0.x, kN[3] - s0.z)) b._problem('warning', 'crash_point', `${style} crash comes down ${miss.toFixed(0)} m from the requested point; trajectory bent onto it`);
      for (const k of K) { const q = (k[0] - T0) / TT, w = q * q, dw = (2 * q) / TT; k[1] += ex * w; k[2] += ey * w; k[3] += ez * w; k[4] += ex * dw; k[5] += ey * dw; k[6] += ez * dw; }
      b._open('air', { fresh: true, blendIn: 0.8, extra });
      b._knots(K.slice(1));
      const tI = b.c.t, pos = [b.c.x, b.c.y, b.c.z];
      const surface = o.surface || (tgt && tgt.E ? (tgt.E.kind === 'ship' || tgt.E.type ? 'ship' : 'building') : (kit.isWater(pos[0], pos[2]) && pos[1] < 1.5 ? 'water' : 'ground'));
      const size = o.size != null ? o.size : 0.45 + perf.massWith(b.type, b.load) / 7000;
      const smokeLv = o.smoke != null ? o.smoke : (style === 'glide' ? 0.6 : 1), fireLv = o.fire != null ? o.fire : (style === 'glide' ? 0.15 : style === 'disintegrate' ? 1 : 0.75);
      f._smoke.ramp(tH, tH + 1.5, smokeLv); f._fire.ramp(tH, tH + 1.5, fireLv);
      f._throttle.ramp(tH, tH + 2, style === 'glide' ? 0.15 : 0.5);
      f._phase.set(tH, 'crashing');
      if (b.plan) {
        if (airburst) b.plan.addImpact({ t: airburst.t, kind: 'aircraft_crash', pos: airburst.pos, targetId: null, surface: 'air', size: size * 0.9, note: `${f.id} explodes in the air${o.cause ? ': ' + o.cause : ''}`, by: f.id });
        const local = tgt && tgt.E ? entityLocal(tgt.E, tI, pos) : null;
        b.plan.addImpact({ t: tI, kind: 'aircraft_crash', pos, targetId: tgt ? tgt.id : null, surface, size: airburst ? size * 0.4 : size, note: o.note || `${f.id} ${o.fate || 'shot_down'}${o.cause ? ': ' + o.cause : ''}`, local, by: f.id });
        const burn = o.burn != null ? o.burn : 900;
        if (surface !== 'water' && burn > 0) {
          const fire = { id: `${f.id}_wreck`, kind: 'aircraft', t0: tI, t1: tI + burn, radius: 4 + P.span * 0.35, smoke: 0.9, plume: 70, intensity: [[tI, 0.9], [tI + 20, 1], [tI + burn * 0.5, 0.6], [tI + burn, 0]], note: `wreck of ${f.id}` };
          if (local && tgt.E) b.plan.addFire({ ...fire, attach: tgt.E.id, local }); else b.plan.addFire({ ...fire, pos });
        }
      }
      f.fate = { t: tI, kind: o.fate || 'shot_down', pos, cause: o.cause || null, tHit: tH };
      b._event(tH, 'fatal_hit', { cause: o.cause || null }); b._event(tI, 'crash', { surface });
      b.low(tH, tI + 1, -1e6);
      b.c.on = 'gone';
      b.last = { tHit: tH, tImpact: tI, pos, surface };
      b._log('crash', { style, tHit: tH, tImpact: tI, pos, surface, cause: o.cause || null });
      return b;
    },

    /**
     * Ditching: a controlled water landing; the aircraft floats for a while, then sinks.
     * @param {object} [o]  point (world point to put down at; default 1.8 km ahead), heading (deg at touchdown; default: as flown),
     *                      tTouch (time; default as soon as possible), float (s afloat, default 55), cause
     */
    ditch(o = {}) {
      const b = this, kit = b.kit, f = b.f, P = b.P, c0 = b.c;
      const hd = o.heading != null ? mod360(o.heading) : c0.hdg;
      const p = o.point ? kit.pt(o.point) : { x: c0.x + hdgX(c0.hdg) * 1800, z: c0.z + hdgZ(c0.hdg) * 1800 };
      const vT = perf.stallSpeed(b.type, b.load, true) * 1.06, yW = P.cgHeight * 0.55;
      const td = { x: p.x, z: p.z, y: yW + 0.6, hdg: o.heading != null || o.point ? (o.heading != null ? hd : undefined) : hd, v: vT, vs: -1.2 };
      const tStart = c0.t;
      if (o.tTouch != null) td.t = T(o.tTouch);
      b._connect(td, { speed: Math.max(vT * 1.25, Math.min(c0.v, b.vCruise())), quiet: true, altNodes: (L, y0, y1) => (L > 900 ? [[0, y0], [L - 500, y1 + 28], [L, y1]] : [[0, y0], [L, y1]]) });
      const c = b.c, tT = c.t, h = c.hdg, dx = hdgX(h), dz = hdgZ(h);
      // run out on the water, nose digging in; then afloat and sinking
      const run = (vT * 2.4) / 2, tRun = 2.4, dec = vT / tRun, afloat = o.float || 55;
      b.c = { ...c, on: 'ground', vs: 0 };
      const pitch = new LinTrack(7);
      const kp = b._open('ground', { fresh: true, blendIn: 0.4, pitch });
      pitch.key(tT, 7); pitch.key(tT + 0.6, 2); pitch.key(tT + tRun, -9); pitch.key(tT + tRun + 4, -4); pitch.key(tT + tRun + afloat * 0.6, -10); pitch.key(tT + tRun + afloat, -38);
      for (let i = 1; i <= 8; i++) {
        const tau = (tRun * i) / 8, s = vT * tau - 0.5 * dec * tau * tau, vv = vT - dec * tau;
        kp.push(tT + tau, c.x + dx * s, yW + 0.6 - 0.9 * smooth(tau / tRun), c.z + dz * s, vv * dx, 0, vv * dz);
        b.seg.heading.key(tT + tau, b._gh);
      }
      const xE = c.x + dx * run, zE = c.z + dz * run, yF = yW - 0.3;
      kp.push(tT + tRun + afloat * 0.6, xE, yF - 0.5, zE, 0, -0.02, 0);
      kp.push(tT + tRun + afloat, xE, yF - P.length * 0.45, zE, 0, -0.25, 0);
      b.seg.heading.key(tT + tRun + afloat, b._gh + 25 * ((hashString(f.id) & 1) ? 1 : -1));
      b._cursorFromKnot('ground');
      if (b.plan) b.plan.addImpact({ t: tT, kind: 'aircraft_crash', pos: [c.x, 0, c.z], targetId: null, surface: 'water', size: 0.25, note: `${f.id} ditches${o.cause ? ': ' + o.cause : ''}`, by: f.id });
      f.fate = { t: tT, kind: 'ditched', pos: [c.x, 0, c.z], cause: o.cause || null };
      f._phase.set(Math.max(tStart, tT - 40), 'landing'); f._phase.set(tT, 'crashing');
      f._flaps.ramp(tT - 25, tT - 18, 1); f._throttle.ramp(tT - 30, tT - 20, 0.2); f._throttle.ramp(tT, tT + 0.5, 0);
      b._event(tT, 'ditch', {});
      b.low(tStart, b.c.t + 1, -1e6);
      b.c.on = 'gone';
      return b;
    },
  });
}

/** Decide the surface (and so the Impact kind) of a bomb when the caller did not: ship hit, water, or ground. */
function fixSurface(kit, made, o, tg, result) {
  const im = made.impact;
  if (!im || o.surface) return;
  if (tg && tg.E && result === 'hit') { im.surface = 'ship'; im.kind = 'bomb_hit'; return; }
  const water = kit.isWater(im.pos[0], im.pos[2]) && im.pos[1] < 1.5;
  im.surface = water ? 'water' : 'ground';
  im.kind = water ? 'bomb_water' : 'bomb_ground';
  if (result !== 'hit') im.targetId = result === 'near_miss' && tg ? tg.id : null;
}
