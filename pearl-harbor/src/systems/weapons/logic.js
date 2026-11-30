// Weapons logic (renderer-free, runs in node): everything here is a pure function of the battle plan and sim time.
//
//   Targets          snapshots of every active flight on a 4 s grid (shared by all guns)
//   makeSites()      one record per AASite (gun data, seed, caches)
//   flakWindow()     the heavy-AA bursts a site fires in one 4 s window          (immutable once computed)
//   aaChunk()        tracer rounds + muzzle flashes of a site in one 1 s chunk   (immutable once computed)
//   airChunk()       aircraft tracers in one chunk: strafes (plan.strafes) and air-to-air fire (state(t).firing)
//   strafeStrikes()  dust spurts / splashes along a strafe line
//   WakeTrack        past positions of a moving hull on a fixed time grid
//
// "Round k of a burst is a hash": no state is advanced anywhere; a gun's shots in a window depend only on
// (site id, window index), so any sim time can be shown first and a burst seen once is the same burst again
// after a seek.  Caches below only memoise those pure results.
import * as THREE from 'three';
import { hash3, hashString } from '../../core/math.js';

export const WIN = 4;       // s  targeting / flak window
export const CHUNK = 1;     // s  tracer chunk
export const FLAK_LIFE = 55;   // s  a burst is visible this long

/** Gun data per AASite.caliber.  v0 m/s, k drag (1/m): range(t) = ln(1 + k v0 t) / k, life = tracer burn time (s). */
export const GUNS = {
  '5in':   { heavy: true, range: 9000, vAvg: 620, puff: 20, flash: 5.5, nominal: 0.25 },
  '3in':   { heavy: true, range: 6500, vAvg: 560, puff: 13, flash: 3.6, nominal: 0.3 },
  '1.1in': { range: 3200, v0: 823, k: 0.00042, life: 3.6, tracer: 2.5, color: 1, width: 0.10, flash: 1.3, cone: 1.2, nominal: 2.5 },
  '.50':   { range: 1800, v0: 880, k: 0.00070, life: 2.5, tracer: 4.5, color: 0, width: 0.06, flash: 0.7, cone: 1.5, nominal: 9 },
  '.30':   { range: 1000, v0: 850, k: 0.0011, life: 1.5, tracer: 4.0, color: 0, width: 0.045, flash: 0.45, cone: 2.0, nominal: 8 },
  rifle:   { range: 500, v0: 820, k: 0.0012, life: 0, tracer: 0, color: 0, width: 0.03, flash: 0.28, cone: 3.0, nominal: 0.3 },
};
/** Aircraft guns (generic: the plan does not say which gun fires). */
export const AIR_GUN = { v0: 760, k: 0.0009, life: 1.25, tracer: 16, width: 0.05, halfSpan: 1.9 };

/** Flak aiming errors (m): sigma = a + b * slant range.  The burst also trails the target by lag seconds of its flight. */
export const FLAK_ERR = { along: [40, 0.035], lateral: [18, 0.014], vertical: [18, 0.012], lag: [0.25, 1.15], minAlt: 35,
  dud: 0.1 };   // share of heavy rounds that never burst in the air (basis: interpolated; research: unburst 5-inch shells fell on Honolulu)

/**
 * Heavy AA as it is DRAWN.
 *   rateScale     share of the plan's heavy-gun rate that becomes a visible burst.  The plan's sites sum to about 40 rounds per
 *                 second at full activity (every 5-inch and 3-inch barrel at its drill rate); the fleet's whole expenditure that
 *                 morning was a few thousand heavy rounds, and the photographs of the second wave show "well over a hundred"
 *                 puffs in the sky at once (research/environment.md section 3) - not two thousand.  basis: interpolated
 *   minTargetAlt  m above sea level: time-fuzed guns do not engage aircraft below this (machine guns do)
 *   minBurstAlt   m above the ground / water: no burst is placed lower (+ up to minBurstVar)
 *   salvoShare    share of the fuze-length error common to every round a gun fires in one 4 s window: bursts come in clusters
 *   lobes         billboards per burst (1 core + n - 1 lobes; draw.js) - a burst is a small 3D cluster, not one disc
 */
/** r6b: share of a heavy gun's plan rate that draws a muzzle flash without a drawn burst (aaChunk; near the camera only). */
export const FLASH_SHARE = 0.5;
/** r7: light-AA streams on plan.aaAim's aircraft converge: shareLead = one lead share per target and burst for every gun;
 *  burstErr = the burst's aim error in units of the gun's cone (0.8 before r7). */
export const TRACER_CONVERGE = { shareLead: true, burstErr: 0.4 };
const hashStr = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) % 100003; };
export const FLAK_TUNING = { rateScale: 0.08, minTargetAlt: 150, minBurstAlt: 180, minBurstVar: 120, salvoShare: 0.7, lobes: 4 };
/**
 * Aiming at the aircraft the plan says a site is tracking (plan.aaAim): the gunners of 7 December under-led their targets,
 * worst in the first half hour (no director solutions, fuzes cut by hand, crews firing in local control), so the bursts sit
 * BEHIND and BELOW the aircraft early and close up later.  Linear blend between `early` (until tEarly) and `late` (from tLate).
 *   lag    s of the target's flight the burst trails it (range per window)     low   m below it (mean)
 *   err    scale on FLAK_ERR (aiming at the real aircraft is tighter than the old linear predictor)
 *   lead   light AA: share of the correct lead held in a burst (range)
 * basis: interpolated (dossier: "near misses", Fuchida's "sky clouded with near misses"; the under-lead is the usual account
 * of untrained crews, not a measurement)
 */
export const AA_AIM = {
  tEarly: 30600, tLate: 32400,                // 08:30, 09:00
  early: { lag: [1.0, 2.8], low: 55, err: 0.75, lead: [0.2, 0.85] },
  late:  { lag: [0.2, 1.2], low: 15, err: 0.6,  lead: [0.45, 1.05] },
};
const aimMix = (t, k) => { const A = AA_AIM, u = clamp((t - A.tEarly) / (A.tLate - A.tEarly), 0, 1), e = A.early[k], l = A.late[k];
  return Array.isArray(e) ? [e[0] + (l[0] - e[0]) * u, e[1] + (l[1] - e[1]) * u] : e + (l - e) * u; };
const _aimOut = {};
/** The plan's choice of target for a site at t (plan.aaAim, a pure function of floor(t)), or null. */
function planAim(ctx, site, t) {
  const plan = ctx.plan;
  if (!plan || typeof plan.aaAim !== 'function') return undefined;          // undefined: no aaAim in this plan, use the fallback
  let a = null;
  try { a = plan.aaAim(site, t, { out: _aimOut, registry: ctx.app && ctx.app.registry }); } catch (e) { a = null; }
  return a && a.flight ? a.flight : null;
}

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _q = new THREE.Quaternion(), _sp = new THREE.Vector3(), _a = new THREE.Vector3();
const EMPTY = Object.freeze([]);
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

/** Linear interpolation of [[t, v], ...] keyframes (clamped). */
export function keyAt(k, t) {
  if (!k || !k.length) return 0;
  if (t <= k[0][0]) return k[0][1];
  const n = k.length;
  if (t >= k[n - 1][0]) return k[n - 1][1];
  let i = 0;
  while (i < n - 2 && k[i + 1][0] <= t) i++;
  const a = k[i], b = k[i + 1];
  return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0] || 1));
}
/** roughly normal deviate (sigma 1) from three hashes */
const gauss = (a, b, c) => (hash3(a, b, c) + hash3(a, b, c + 7919) + hash3(a, b, c + 15485) - 1.5) * 2;

// ---------------------------------------------------------------------------------------------------------------
// Targets
// ---------------------------------------------------------------------------------------------------------------
export class Targets {
  constructor(plan) { this.plan = plan; this.snaps = new Map(); }
  /** Positions and velocities of every flight in the air at t = w * WIN. */
  snapshot(w) {
    let s = this.snaps.get(w);
    if (s) return s;
    const t = w * WIN, fl = [];
    for (const f of this.plan.flights) {
      if (f.t0 > t || f.t1 < t) continue;
      if (f.phaseAt ? f.phaseAt(t) === 'deck' : false) continue;
      fl.push(f);
    }
    const n = fl.length, pos = new Float64Array(n * 3), vel = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      fl[i].getPosition(t, _p); if (fl[i].getVelocity) fl[i].getVelocity(t, _v); else _v.set(0, 0, 0);
      pos[3 * i] = _p.x; pos[3 * i + 1] = _p.y; pos[3 * i + 2] = _p.z; vel[3 * i] = _v.x; vel[3 * i + 1] = _v.y; vel[3 * i + 2] = _v.z;
    }
    if (this.snaps.size > 96) this.snaps.clear();
    this.snaps.set(w, (s = { t, flights: fl, pos, vel, n }));
    return s;
  }
  /**
   * Build the snapshot of window w a slice of `n` flights at a time (pure memoisation: the result equals snapshot(w)).
   * Returns true once it is available.  Lets the renderer spread the cost over the frames before the window starts.
   */
  warm(w, n) {
    if (this.snaps.has(w)) return true;
    let p = this._pend;
    if (!p || p.w !== w) {
      const t = w * WIN, fl = [];
      for (const f of this.plan.flights) {
        if (f.t0 > t || f.t1 < t) continue;
        if (f.phaseAt ? f.phaseAt(t) === 'deck' : false) continue;
        fl.push(f);
      }
      p = this._pend = { w, t, flights: fl, pos: new Float64Array(fl.length * 3), vel: new Float32Array(fl.length * 3), n: fl.length, i: 0 };
      return false;
    }
    const end = Math.min(p.n, p.i + n), fl = p.flights;
    for (let i = p.i; i < end; i++) {
      fl[i].getPosition(p.t, _p); if (fl[i].getVelocity) fl[i].getVelocity(p.t, _v); else _v.set(0, 0, 0);
      p.pos[3 * i] = _p.x; p.pos[3 * i + 1] = _p.y; p.pos[3 * i + 2] = _p.z; p.vel[3 * i] = _v.x; p.vel[3 * i + 1] = _v.y; p.vel[3 * i + 2] = _v.z;
    }
    p.i = end;
    if (p.i < p.n) return false;
    if (this.snaps.size > 96) this.snaps.clear();
    this.snaps.set(w, { t: p.t, flights: fl, pos: p.pos, vel: p.vel, n: p.n });
    this._pend = null;
    return true;
  }
  /** Index of the nearest flight of the other side within range (3D), or -1. */
  nearest(s, x, y, z, range, ownSide, minY = -Infinity) {
    let best = -1, bd = range * range;
    for (let i = 0; i < s.n; i++) {
      if (s.flights[i].side === ownSide || s.pos[3 * i + 1] < minY) continue;
      const dx = s.pos[3 * i] - x, dy = s.pos[3 * i + 1] - y, dz = s.pos[3 * i + 2] - z, d = dx * dx + dy * dy + dz * dz;
      if (d < bd) { bd = d; best = i; }
    }
    return best;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// AA sites
// ---------------------------------------------------------------------------------------------------------------
export function makeSites(list) {
  const out = [];
  for (const site of list || []) {
    const gun = GUNS[site.caliber];
    if (!gun || !site.activity) continue;
    const act = site.activity;
    out.push({ site, gun, seed: hashString(site.id || 'aa') & 0x3fffff, ent: undefined, flak: new Map(), tOn: act[0][0], tOff: act[act.length - 1][0], rate: site.rate != null ? site.rate : gun.nominal });
  }
  return out;
}
/** Global position of a site's muzzle at t (null while its entity is unknown). */
export function sitePosition(app, S, t, out) {
  const site = S.site;
  if (site.attach) {
    if (S.ent === undefined || S.ent === null) S.ent = (app.registry && app.registry.get(site.attach)) || null;
    const e = S.ent;
    if (e) {
      const l = site.local || [0, 0, 0];
      if (e.localToWorld) return e.localToWorld(t, l, out);
      out.set(l[0], l[1], l[2]);
      if (e.getQuaternion) out.applyQuaternion(e.getQuaternion(t, _q));
      return out.add(e.getPosition(t, _a));
    }
    if (!site.pos) return null;
  }
  return out.set(site.pos[0], site.pos[1], site.pos[2]);
}

/**
 * Bursts of one heavy site in window w: [{ x, y, z, t (burst), tFire, size (m), seed, mx, my, mz (muzzle) }].
 * The gun fires at the nearest enemy flight in range with a linear predictor from the window start, so a manoeuvring
 * target is missed; range, deflection and fuze errors (FLAK_ERR) do the rest.
 */
export function flakWindow(ctx, S, w) {
  let list = S.flak.get(w);
  if (list) return list;
  list = EMPTY;
  const site = S.site, gun = S.gun, tw = w * WIN;
  const act = tw + WIN < S.tOn || tw > S.tOff ? 0 : keyAt(site.activity, tw + WIN * 0.5);
  const aimF = act > 0.004 && gun.heavy ? planAim(ctx, site, tw) : undefined;
  if (aimF) {
    // aimed at the aircraft the plan says this gun is tracking: the burst is placed at the aircraft's TRUE position at burst
    // time, minus the under-lead (behind and below it, AA_AIM), plus fuze and laying errors
    const p = sitePosition(ctx.app, S, tw, _sp);
    if (p) {
      const FT = FLAK_TUNING, rate = S.rate * FT.rateScale;
      const slots = Math.max(1, Math.ceil(rate * WIN)), prob = Math.min(1, (rate * WIN) / slots) * act;
      const px = p.x, py = p.y, pz = p.z, E = FLAK_ERR;
      const salvo = gauss(S.seed, w, 21), lagR = aimMix(tw, 'lag'), low = aimMix(tw, 'low'), es = aimMix(tw, 'err');
      for (let s = 0; s < slots; s++) {
        if (hash3(S.seed, w, s) >= prob) continue;
        const tFire = tw + ((s + hash3(S.seed + 1, w, s)) / slots) * WIN;
        if (tFire < aimF.t0 || tFire > aimF.t1) continue;
        aimF.getPosition(tFire, _p);
        let tof = Math.hypot(_p.x - px, _p.y - py, _p.z - pz) / gun.vAvg;
        const tb0 = Math.min(aimF.t1, tFire + tof);
        aimF.getPosition(tb0, _p);
        tof = Math.hypot(_p.x - px, _p.y - py, _p.z - pz) / gun.vAvg;
        const tb = tFire + tof;
        if (tb > aimF.t1) continue;
        aimF.getPosition(tb, _p);
        if (aimF.getVelocity) aimF.getVelocity(tb, _v); else _v.set(0, 0, 0);
        const d = Math.hypot(_p.x - px, _p.y - py, _p.z - pz);
        if (d < 150) continue;
        const lx = (_p.x - px) / d, ly = (_p.y - py) / d, lz = (_p.z - pz) / d;
        let rx = -lz, rz = lx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const k = w * 31 + s;
        const along = (salvo * FT.salvoShare + gauss(S.seed, k, 1) * (1 - FT.salvoShare)) * es * (E.along[0] + E.along[1] * d);
        const lat = gauss(S.seed, k, 2) * es * (E.lateral[0] + E.lateral[1] * d), vert = gauss(S.seed, k, 3) * es * (E.vertical[0] + E.vertical[1] * d);
        const lag = lagR[0] + (lagR[1] - lagR[0]) * hash3(S.seed, k, 4);
        const bx = _p.x - _v.x * lag + lx * along + rx * lat, bz = _p.z - _v.z * lag + lz * along + rz * lat;
        let by = _p.y - _v.y * lag + ly * along + vert - low * (0.4 + 1.2 * hash3(S.seed, k, 7));
        const floor = (ctx.app.height ? Math.max(0, ctx.app.height.at(bx, bz)) : 0) + Math.max(E.minAlt, FT.minBurstAlt) + FT.minBurstVar * hash3(S.seed, k, 5);
        if (by < floor) by = floor;
        if (list === EMPTY) list = [];
        list.push({ x: bx, y: by, z: bz, t: tb, tFire, size: gun.puff * (0.8 + 0.4 * hash3(S.seed, k, 6)), seed: hash3(S.seed, k, 8), mx: px, my: py, mz: pz, dud: hash3(S.seed, k, 9) < E.dud, target: aimF.id });
      }
    }
  } else if (aimF === undefined && act > 0.004 && gun.heavy) {
    const p = sitePosition(ctx.app, S, tw, _sp);
    const snap = p ? ctx.targets.snapshot(w) : null;
    const j = p ? ctx.targets.nearest(snap, p.x, p.y, p.z, gun.range, site.side || 'us', FLAK_TUNING.minTargetAlt) : -1;
    if (j >= 0) {
      const FT = FLAK_TUNING, rate = S.rate * FT.rateScale;
      const slots = Math.max(1, Math.ceil(rate * WIN)), prob = Math.min(1, (rate * WIN) / slots) * act;
      const px = p.x, py = p.y, pz = p.z, E = FLAK_ERR;
      const salvo = gauss(S.seed, w, 21);                            // fuze setting of this window (shared by its rounds)
      for (let s = 0; s < slots; s++) {
        if (hash3(S.seed, w, s) >= prob) continue;
        const tFire = tw + ((s + hash3(S.seed + 1, w, s)) / slots) * WIN, dt = tFire - tw;
        const vx = snap.vel[3 * j], vy = snap.vel[3 * j + 1], vz = snap.vel[3 * j + 2];
        let tx = snap.pos[3 * j] + vx * dt, ty = snap.pos[3 * j + 1] + vy * dt, tz = snap.pos[3 * j + 2] + vz * dt;
        let d = Math.hypot(tx - px, ty - py, tz - pz), tof = d / gun.vAvg;
        tx += vx * tof; ty += vy * tof; tz += vz * tof;
        d = Math.hypot(tx - px, ty - py, tz - pz); tof = d / gun.vAvg;
        if (d < 150) continue;
        const lx = (tx - px) / d, ly = (ty - py) / d, lz = (tz - pz) / d;
        let rx = -lz, rz = lx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
        const k = w * 31 + s;
        const along = (salvo * FT.salvoShare + gauss(S.seed, k, 1) * (1 - FT.salvoShare)) * 1.3 * (E.along[0] + E.along[1] * d), lat = gauss(S.seed, k, 2) * (E.lateral[0] + E.lateral[1] * d), vert = gauss(S.seed, k, 3) * (E.vertical[0] + E.vertical[1] * d);
        const lag = E.lag[0] + E.lag[1] * hash3(S.seed, k, 4);
        const bx = tx - vx * lag + lx * along + rx * lat, bz = tz - vz * lag + lz * along + rz * lat;
        let by = ty - vy * lag + ly * along + vert;
        const floor = (ctx.app.height ? Math.max(0, ctx.app.height.at(bx, bz)) : 0) + Math.max(E.minAlt, FT.minBurstAlt) + FT.minBurstVar * hash3(S.seed, k, 5);
        if (by < floor) by = floor;
        if (list === EMPTY) list = [];
        list.push({ x: bx, y: by, z: bz, t: tFire + tof, tFire, size: gun.puff * (0.8 + 0.4 * hash3(S.seed, k, 6)), seed: hash3(S.seed, k, 8), mx: px, my: py, mz: pz, dud: hash3(S.seed, k, 9) < E.dud });
      }
    }
  }
  if (S.flak.size > 80) S.flak.clear();
  S.flak.set(w, list);
  return list;
}

/** All bursts visible at t (burst time within [t - FLAK_LIFE, t + ahead]) for the given sites; calls cb(burst, S). */
export function flakVisible(ctx, sites, t, ahead, cb) {
  const w0 = Math.floor((t - FLAK_LIFE - 16) / WIN), w1 = Math.floor((t + ahead) / WIN);
  // window-major: every site of one window asks plan.aaAim for the same second, so the plan's one shared scan of the sky is
  // reused (site-major order rescanned the sky for every site and window: seconds on a cut)
  for (let w = w0; w <= w1; w++) {
    for (const S of sites) {
      if (!S.gun.heavy || t + ahead < S.tOn || t - FLAK_LIFE - 16 > S.tOff) continue;
      const l = flakWindow(ctx, S, w);
      for (let i = 0; i < l.length; i++) if (!l[i].dud && l[i].t > t - FLAK_LIFE && l[i].t <= t + ahead) cb(l[i], S);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Tracer rounds.  A chunk is a flat array of records of 12 numbers:
//   x, y, z (global muzzle), tFire, vx, vy, vz (m/s; all 0 = a muzzle flash), life (s), drag k, colour index, width (m), flash size (m)
// ---------------------------------------------------------------------------------------------------------------
export const REC = 12;
export const COLOR = { US: 0, US_HEAVY: 1, JP: 2, FLASH: 3, SHELL: 4, SMOKE: 5 };   // r7: SMOKE = a heavy gun's muzzle smoke puff (a flash-like record, alpha blended)
const round = (out, x, y, z, t, vx, vy, vz, life, k, color, width) => { out.push(x, y, z, t, vx, vy, vz, life, k, color, width, 0); };
const flash = (out, x, y, z, t, life, size) => { out.push(x, y, z, t, 0, 0, 0, life, 0, COLOR.FLASH, 0, size); };
/** r7 (g4-12): the muzzle smoke of a heavy AA round - a brown-grey puff thrown out along the line of fire with the flash, swelling and
 *  drifting down-wind for `life` s.  `size` = final radius / gun.flash; `out` = how far along the line of fire (m) it starts. */
export const GUN_SMOKE = { life: 3.4, size: 1.1, out: 6.5 };   // r7b: 4.2 s / 1.5 -> 3.4 s / 1.1 (a 5-inch puff 6 m, swelling to ~8.5 m; smokeless powder clears fast)
const smoke = (out, x, y, z, t, life, size) => { out.push(x, y, z, t, 0, 0, 0, life, 0, COLOR.SMOKE, 0, size); };

/** ctx.cull = { x, y, z, r2 } limits generation to sources near the camera (optional). */
const inRange = (c, x, y, z) => !c || (x - c.x) * (x - c.x) + (y - c.y) * (y - c.y) + (z - c.z) * (z - c.z) <= c.r2;
/** Rounds and flashes of one AA site in chunk c (time [c, c + CHUNK)). */
export function aaChunk(ctx, S, c, out) {
  const site = S.site, gun = S.gun;
  if (c + CHUNK < S.tOn || c > S.tOff) return;
  const act = keyAt(site.activity, c + 0.5 * CHUNK);
  if (act <= 0.004) return;
  const w = Math.floor(c / WIN);
  if (gun.heavy) {
    // r5: the flash is drawn 4.5 m out along the line of fire (ahead of the barrel, clear of the mount and its shield) and lasts
    // 0.16 s - at the mount centre it was hidden by the mount in a daylight close-up (fb_forgy)
    for (const b of flakWindow(ctx, S, w)) if (b.tFire >= c && b.tFire < c + CHUNK && inRange(ctx.cull, b.mx, b.my, b.mz)) {
      let fx = b.x - b.mx, fy = b.y - b.my, fz = b.z - b.mz; const fl = Math.hypot(fx, fy, fz) || 1; fx /= fl; fy /= fl; fz /= fl;
      flash(out, b.mx + fx * 4.5, b.my + fy * 4.5, b.mz + fz * 4.5, b.tFire, 0.16, gun.flash);
      if (GUN_SMOKE.life > 0) smoke(out, b.mx + fx * GUN_SMOKE.out, b.my + fy * GUN_SMOKE.out, b.mz + fz * GUN_SMOKE.out, b.tFire, GUN_SMOKE.life, gun.flash * GUN_SMOKE.size);
    }
    // r6b (g4-12): only FLAK_TUNING.rateScale (8 %) of the plan's heavy rounds become a drawn burst, so a 5-inch mount flashed
    // about once a minute and fb_forgy's 15 s close-up of New Orleans' guns showed none. The other rounds are fired too (their
    // bursts are lost in the sky): FLASH_SHARE of the plan's rate adds a flash, aimed at the aircraft the plan says the gun tracks,
    // drawn only near the camera (ctx.cull). Pure function of the chunk (hashed slots).
    if (FLASH_SHARE > 0) {
      const p = sitePosition(ctx.app, S, c + 0.5 * CHUNK, _sp);
      if (p && inRange(ctx.cull, p.x, p.y, p.z)) {
        const aimF = planAim(ctx, site, c);
        if (aimF) {
          const lam = S.rate * FLASH_SHARE * act * CHUNK, slots = Math.max(1, Math.ceil(lam)), prob = Math.min(1, lam / slots), ci = Math.round(c / CHUNK);
          const px = p.x, py = p.y, pz = p.z;
          for (let k = 0; k < slots; k++) {
            if (hash3(S.seed + 7, ci, k) >= prob) continue;
            const tFire = c + ((k + hash3(S.seed + 8, ci, k)) / slots) * CHUNK;
            if (tFire < aimF.t0 || tFire > aimF.t1) continue;
            aimF.getPosition(tFire, _a);
            let fx = _a.x - px, fy = _a.y - py, fz = _a.z - pz; const fl = Math.hypot(fx, fy, fz) || 1;
            if (fl > gun.range) continue;
            fx /= fl; fy /= fl; fz /= fl;
            flash(out, px + fx * 4.5, py + fy * 4.5, pz + fz * 4.5, tFire, 0.16, gun.flash);
            if (GUN_SMOKE.life > 0) smoke(out, px + fx * GUN_SMOKE.out, py + fy * GUN_SMOKE.out, pz + fz * GUN_SMOKE.out, tFire, GUN_SMOKE.life, gun.flash * GUN_SMOKE.size);
          }
        }
      }
    }
    return;
  }
  const p = sitePosition(ctx.app, S, c + 0.5 * CHUNK, _sp);
  if (!p || !inRange(ctx.cull, p.x, p.y, p.z)) return;
  const bi = Math.floor(c / 2.5);
  const aimF = planAim(ctx, site, c);
  if (aimF === null) return;                                         // the plan says this gun has nothing in reach
  if (aimF) {
    // tracer streams on the aircraft the plan says this gun tracks: aimed at its TRUE position a share of the time of flight
    // ahead (under-leading early, AA_AIM.lead), so the streams of several guns converge just behind a real aircraft
    if (hash3(S.seed, bi, 77) > 0.25 + 0.7 * act) return;           // guns fire in bursts with pauses
    const rate = gun.tracer > 0 ? gun.tracer * clamp(S.rate / gun.nominal, 0.4, 3) : Math.max(0.5, S.rate);
    const n = Math.max(1, Math.round(rate * CHUNK)), prob = 0.35 + 0.65 * act;
    // r7 (g5-04 / g3-19): the share of lead held in a burst is hashed on the TARGET and the 2.5 s burst index, so every gun
    // tracking one aircraft aims at the same point behind it and the streams converge there (it was hashed per gun: the aim
    // points spread 100 m and more along the flight path and the streams drew parallel); the burst's own aim error is smaller
    const ts = aimF.__aimSeed != null ? aimF.__aimSeed : (aimF.__aimSeed = hashStr(aimF.id || 'aim'));
    const lr = aimMix(c, 'lead'), lead = lr[0] + (lr[1] - lr[0]) * (TRACER_CONVERGE.shareLead ? hash3(ts, bi, 5) : hash3(S.seed, bi, 5));
    const cone = Math.tan((gun.cone * Math.PI) / 180), be = TRACER_CONVERGE.burstErr;
    const ox = gauss(S.seed, bi, 11) * cone * be, oy = gauss(S.seed, bi, 12) * cone * be;
    const px = p.x, py = p.y, pz = p.z, ci = Math.round(c / CHUNK);
    for (let s = 0; s < n; s++) {
      if (hash3(S.seed, ci, s) > prob) continue;
      const tFire = c + ((s + hash3(S.seed, ci, s + 100)) / n) * CHUNK;
      if (tFire < aimF.t0 || tFire > aimF.t1) continue;
      aimF.getPosition(tFire, _a);
      const tof = (Math.hypot(_a.x - px, _a.y - py, _a.z - pz) / (gun.v0 * 0.8)) * lead;
      aimF.getPosition(Math.min(aimF.t1, tFire + tof), _a);
      let dx = _a.x - px, dy = _a.y - py, dz = _a.z - pz; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
      let rx = -dz, rz = dx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
      const e1 = ox + gauss(S.seed, ci * 64 + s, 1) * cone * 0.35, e2 = oy + gauss(S.seed, ci * 64 + s, 2) * cone * 0.35;
      dx += rx * e1; dz += rz * e1; dy += e2;
      if (dy < 0.03) dy = 0.03;
      const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
      if (gun.tracer > 0) round(out, px, py, pz, tFire, dx * gun.v0, dy * gun.v0, dz * gun.v0, gun.life * (0.85 + 0.3 * hash3(S.seed, ci, s + 200)), gun.k, gun.color, gun.width);
      flash(out, px + dx * 1.2, py + dy * 1.2, pz + dz * 1.2, tFire, 0.05, gun.flash);
    }
    return;
  }
  const snap = ctx.targets.snapshot(w);
  const j = ctx.targets.nearest(snap, p.x, p.y, p.z, gun.range, site.side || 'us');
  if (j < 0) return;
  if (hash3(S.seed, bi, 77) > 0.25 + 0.7 * act) return;             // guns fire in bursts with pauses
  const rate = gun.tracer > 0 ? gun.tracer * clamp(S.rate / gun.nominal, 0.4, 3) : Math.max(0.5, S.rate);
  const n = Math.max(1, Math.round(rate * CHUNK)), prob = 0.35 + 0.65 * act;
  // r7b: as on the plan.aaAim path, the lead share is hashed on the TARGET (shared by every gun on it) and the burst error is
  // TRACER_CONVERGE.burstErr cones (it was per gun and 0.8: the fallback's streams drew parallel)
  const tf = snap.flights[j], ts = tf.__aimSeed != null ? tf.__aimSeed : (tf.__aimSeed = hashStr(tf.id || 'aim'));
  const lead = 0.3 + 0.8 * (TRACER_CONVERGE.shareLead ? hash3(ts, bi, 5) : hash3(S.seed, bi, 5));   // share of the correct lead held in this burst
  const cone = Math.tan((gun.cone * Math.PI) / 180), be = TRACER_CONVERGE.shareLead ? TRACER_CONVERGE.burstErr : 0.8;
  const ox = gauss(S.seed, bi, 11) * cone * be, oy = gauss(S.seed, bi, 12) * cone * be;   // aim error of the burst
  const px = p.x, py = p.y, pz = p.z;
  const ci = Math.round(c / CHUNK);
  for (let s = 0; s < n; s++) {
    if (hash3(S.seed, ci, s) > prob) continue;
    const tFire = c + ((s + hash3(S.seed, ci, s + 100)) / n) * CHUNK, dt = tFire - snap.t;
    const vx = snap.vel[3 * j], vy = snap.vel[3 * j + 1], vz = snap.vel[3 * j + 2];
    let tx = snap.pos[3 * j] + vx * dt, ty = snap.pos[3 * j + 1] + vy * dt, tz = snap.pos[3 * j + 2] + vz * dt;
    const tof = (Math.hypot(tx - px, ty - py, tz - pz) / (gun.v0 * 0.8)) * lead;
    tx += vx * tof; ty += vy * tof; tz += vz * tof;
    let dx = tx - px, dy = ty - py, dz = tz - pz; const d = Math.hypot(dx, dy, dz) || 1; dx /= d; dy /= d; dz /= d;
    let rx = -dz, rz = dx; const rl = Math.hypot(rx, rz) || 1; rx /= rl; rz /= rl;
    const e1 = ox + gauss(S.seed, ci * 64 + s, 1) * cone * 0.35, e2 = oy + gauss(S.seed, ci * 64 + s, 2) * cone * 0.35;
    dx += rx * e1; dz += rz * e1; dy += e2;
    if (dy < 0.03) dy = 0.03;                                        // never into the ground beside the gun
    const l = Math.hypot(dx, dy, dz); dx /= l; dy /= l; dz /= l;
    if (gun.tracer > 0) round(out, px, py, pz, tFire, dx * gun.v0, dy * gun.v0, dz * gun.v0, gun.life * (0.85 + 0.3 * hash3(S.seed, ci, s + 200)), gun.k, gun.color, gun.width);
    flash(out, px + dx * 1.2, py + dy * 1.2, pz + dz * 1.2, tFire, 0.05, gun.flash);
  }
}

const strafeAt = (list, t) => { if (list) for (const s of list) if (t >= s.t0 && t <= s.t1) return s; return null; };

/**
 * Aircraft tracers in chunk c near `cam` (Vector3): rounds toward the strafe line for plan.strafes, rounds along the
 * nose for state(t).firing without a strafe.
 */
export function airChunk(ctx, c, cam, range, out, extraStrafes = EMPTY) {
  const plan = ctx.plan, G = AIR_GUN, r2 = range * range;
  const byFlight = new Map();
  const n = Math.max(1, Math.round(G.tracer * CHUNK)), ci = Math.round(c / CHUNK);
  const lists = plan && plan.strafes ? [plan.strafes, extraStrafes] : [extraStrafes];
  for (const list of lists) for (const s of list) {
    if (s.t0 >= c + CHUNK || s.t1 < c) continue;
    const mx = (s.p0[0] + s.p1[0]) * 0.5 - cam.x, mz = (s.p0[2] + s.p1[2]) * 0.5 - cam.z;
    if (mx * mx + mz * mz > r2 * 2.5) continue;
    const f = s.by && plan && plan.flightById ? plan.flightById.get(s.by) : null;
    if (f) { if (!byFlight.has(f)) byFlight.set(f, []); byFlight.get(f).push(s); }
    const seed = hashString(s.id || 'strafe') & 0x3fffff, col = f && f.side === 'us' ? COLOR.US : COLOR.JP;
    const dxl = s.p1[0] - s.p0[0], dzl = s.p1[2] - s.p0[2], ll = Math.hypot(dxl, dzl) || 1;
    for (let k = 0; k < n; k++) {
      const tFire = c + ((k + hash3(seed, ci, k)) / n) * CHUNK;
      if (tFire < s.t0 || tFire > s.t1) continue;
      const u = (tFire - s.t0) / (s.t1 - s.t0), lane = k % 2 ? 1 : -1;
      const sc = (hash3(seed, ci, k + 50) - 0.5) * 1.6 + lane * 1.2;
      const tx = s.p0[0] + dxl * u + (-dzl / ll) * sc, ty = s.p0[1] + (s.p1[1] - s.p0[1]) * u, tz = s.p0[2] + dzl * u + (dxl / ll) * sc;
      let ox, oy, oz;
      if (f && tFire >= f.t0 && tFire <= f.t1) {
        f.getPosition(tFire, _p); f.getQuaternion(tFire, _q);
        _a.set(lane * G.halfSpan, -0.25, -1.3).applyQuaternion(_q);
        ox = _p.x + _a.x; oy = _p.y + _a.y; oz = _p.z + _a.z;
      } else { ox = tx - (dxl / ll) * 420; oy = ty + 130; oz = tz - (dzl / ll) * 420; }   // no aircraft known: a shallow dive along the line
      const dx = tx - ox, dy = ty - oy, dz = tz - oz, d = Math.hypot(dx, dy, dz);
      if (d < 5 || d > 2500) continue;
      const v = G.v0 / d;
      round(out, ox, oy, oz, tFire, dx * v, dy * v, dz * v, d / G.v0, 0, col, G.width);
    }
  }
  if (!plan || !plan.flights) return;
  for (const f of plan.flights) {
    if (f.t0 >= c + CHUNK || f.t1 < c || !f.state) continue;
    f.getPosition(c, _p);
    if (_p.distanceToSquared(cam) > r2) continue;
    const mine = byFlight.get(f), seed = hashString(f.id) & 0x3fffff, col = f.side === 'us' ? COLOR.US : COLOR.JP;
    // cheap reject (state() is the expensive call here): a flight that is not firing at any of four instants of this chunk
    // fires no rounds in it - a burst shorter than a quarter of a second between two samples is dropped
    let any = false;
    for (let q = 0; q < 4 && !any; q++) { const ts = c + (q + 0.5) * 0.25 * CHUNK; any = ts >= f.t0 && ts <= f.t1 && !!f.state(ts).firing; }
    if (!any) continue;
    for (let k = 0; k < n; k++) {
      const tFire = c + ((k + hash3(seed, ci, k)) / n) * CHUNK;
      if (tFire < f.t0 || tFire > f.t1 || !f.state(tFire).firing || strafeAt(mine, tFire)) continue;
      f.getPosition(tFire, _p); f.getQuaternion(tFire, _q); if (f.getVelocity) f.getVelocity(tFire, _v); else _v.set(0, 0, 0);
      const lane = k % 2 ? 1 : -1;
      _a.set((hash3(seed, ci, k + 50) - 0.5) * 0.012, (hash3(seed, ci, k + 60) - 0.5) * 0.012, -1).normalize().applyQuaternion(_q);
      const dx = _a.x, dy = _a.y, dz = _a.z;
      _a.set(lane * G.halfSpan, -0.25, -1.3).applyQuaternion(_q);
      round(out, _p.x + _a.x, _p.y + _a.y, _p.z + _a.z, tFire, dx * G.v0 + _v.x, dy * G.v0 + _v.y, dz * G.v0 + _v.z, G.life * (0.85 + 0.3 * hash3(seed, ci, k + 70)), G.k, col, G.width);
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Strike effects along a strafe line
// ---------------------------------------------------------------------------------------------------------------
const strikeCache = new WeakMap();
/** [{ x, y, z, t, kind: 1 dust | 2 splash, size, seed }] for a Strafe (two gun lanes, about 20 strikes per second). */
export function strafeStrikes(app, s) {
  let list = strikeCache.get(s);
  if (list) return list;
  list = [];
  const H = app.height, seed = hashString(s.id || 'strafe') & 0x3fffff;
  const N = clamp(Math.round((s.t1 - s.t0) * 20), 6, 90);
  const dx = s.p1[0] - s.p0[0], dz = s.p1[2] - s.p0[2], ll = Math.hypot(dx, dz) || 1;
  for (let j = 0; j < N; j++) {
    const u = (j + hash3(seed, j, 1)) / N, lane = (j % 2 ? 1 : -1) * 1.2 + (hash3(seed, j, 2) - 0.5) * 1.6;
    const x = s.p0[0] + dx * u + (-dz / ll) * lane, z = s.p0[2] + dz * u + (dx / ll) * lane;
    const t = s.t0 + u * (s.t1 - s.t0) + 0.04, dd = dryDockAt(app, x, z, t);
    const water = dd ? dd.wet : (H && H.isWater ? H.isWater(x, z) : false);
    const y = dd ? (dd.wet ? dd.level : dd.floor) : water ? 0 : (H && H.at ? H.at(x, z) : s.p0[1] + (s.p1[1] - s.p0[1]) * u);
    list.push({ x, y, z, t, kind: water ? 2 : 1, size: water ? 0.8 + 0.5 * hash3(seed, j, 3) : 1.3 + 0.9 * hash3(seed, j, 3), seed: hash3(seed, j, 4) });
  }
  strikeCache.set(s, list);
  return list;
}

/**
 * Inside a dry rectangle of the ocean (Dry Dock No. 1, dry until it floods about 09:20)?  -> { level, floor, wet } | null.
 * Uses only ocean.dryLevelAt (public): the level long before any flooding is the floor.  A pure function of (x, z, t).
 */
export function dryDockAt(app, x, z, t) {
  const oc = app && app.getSystem ? app.getSystem('ocean') : null;
  if (!oc || typeof oc.dryLevelAt !== 'function') return null;
  const level = oc.dryLevelAt(x, z, t);
  if (level == null) return null;
  const floor = Math.min(level, oc.dryLevelAt(x, z, -1e9));
  return { level, floor, wet: level > floor + 0.3 };
}

// ---------------------------------------------------------------------------------------------------------------
// Wakes
// ---------------------------------------------------------------------------------------------------------------
/**
 * Past positions of a hull on a fixed time grid: sample i is the entity position at (K - i) * dt, K = floor(t / dt).
 * A pure function of t (the ring only memoises it); a jump recomputes every sample.
 */
export class WakeTrack {
  constructor(entity, n = 30, dt = 6) {
    this.e = entity; this.n = n; this.dt = dt; this.K = NaN;
    this.x = new Float64Array(n); this.z = new Float64Array(n);
    this.moving = false;
  }
  update(t) {
    const K = Math.floor(t / this.dt), n = this.n, x = this.x, z = this.z, e = this.e;
    if (K === this.K) return this.moving;
    if (K === this.K + 1) {
      x.copyWithin(1, 0, n - 1); z.copyWithin(1, 0, n - 1);
      e.getPosition(K * this.dt, _p); x[0] = _p.x; z[0] = _p.z;
    } else for (let i = 0; i < n; i++) { e.getPosition((K - i) * this.dt, _p); x[i] = _p.x; z[i] = _p.z; }
    this.K = K;
    let m = 0;
    for (let i = 0; i < n - 1; i++) m = Math.max(m, Math.hypot(x[i] - x[i + 1], z[i] - z[i + 1]));
    e.getPosition((K + 1) * this.dt, _p);
    m = Math.max(m, Math.hypot(_p.x - x[0], _p.z - z[0]));
    this.moving = m > 0.4 * this.dt;      // faster than 0.4 m/s somewhere in the last n * dt seconds (or about to be)
    return this.moving;
  }
}
/** Entities that can leave a wake: ships (kind 'ship') and ship-like entities (state(t) + length), never aircraft. */
export function wakeSources(registry) {
  const out = [];
  if (!registry || !registry.list) return out;
  for (const e of registry.list()) {
    if (!e || e.kind === 'aircraft' || e.kind === 'group' || typeof e.getPosition !== 'function') continue;
    if (e.kind === 'ship' || e.kind === 'boat' || (typeof e.state === 'function' && e.length > 3)) out.push(e);
  }
  return out;
}
