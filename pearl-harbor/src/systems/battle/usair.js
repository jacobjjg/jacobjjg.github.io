// American aircraft in the air (builder module of the battle system; runs LAST: see ORDER).
//
// Every American (and civil) aircraft aloft on the morning of 7 December, individually, built with the flight kit:
// the twelve B-17s from California, Enterprise's eighteen SBDs, the Army fighter sorties (usair_fighters.js),
// the PBYs of the dawn patrol and the light aircraft from John Rodgers.  Data: data/usair.json (tools/usair-data.mjs).
//
//   plan.usair = { flights: [{ id, research, kind, type, takeoffs, landings, fate }], kills, meetings, firing, notBuilt, notes }
//
// Japanese paths are fixed when this builder runs: where plan.wave2.handoff (or any Japanese flight near the researched
// place and time) offers an opponent the American aircraft is flown onto it; otherwise it flies to the researched time
// and place and the meeting point is listed in plan.usair.meetings for the wave builders.
// Renderer-free (ARCHITECTURE section 11).
import * as THREE from 'three';
import { T, fmtClock } from '../../core/timeutil.js';
import { toWorld, vecToHeading } from '../../core/geo.js';
import { hashString } from '../../core/math.js';
import { FIGHTERS } from './usair_fighters.js';

/** Position of this builder in the build order (ground, fleetops, wave1, wave2, usair): it reads the Japanese flights. */
export const ORDER = 4;
const DEG = Math.PI / 180;
const brg = (ax, az, bx, bz) => (Math.atan2(bx - ax, -(bz - az)) / DEG + 360) % 360;

export async function build(app, plan, kit) {
  const D = await app.loadJSON('data/usair.json');
  const U = plan.usair = { flights: [], kills: [], meetings: [], firing: [], notBuilt: D.notBuilt, notes: [], byResearch: {} };
  const C = makeContext(app, plan, kit, D, U);
  const KIND = { b17: b17, sbd: sbd, civil: civil, cubs: cubs, pby14p1: pby14p1, pbypair: pbyPair, pbyvp24: pbyVp24, ...FIGHTERS };
  for (const F of D.flights) {
    const fn = KIND[F.script.kind];
    try {
      if (!fn) throw new Error(`no builder for script kind "${F.script.kind}"`);
      fn(C, F);
    } catch (e) {
      plan.problems.push({ severity: 'error', code: 'usair', id: F.id, t: null, msg: `usair ${F.id} failed: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}` });
      if (plan.strict) throw e;
    }
  }
  try { japaneseAttackers(C); } catch (e) { plan.problems.push({ severity: 'error', code: 'usair', id: 'encounters', t: null, msg: `usair encounters failed: ${e && e.message}` }); }
  return U;
}

/**
 * The American aircraft that Japanese fighters attacked in the air between the waves get a real attacker: a fighter the
 * first wave held back (plan.wave1.encounters.engage) comes onto the victim's tail and fires as the damage / the fatal
 * hit happens.  U.attackers lists what was arranged; a victim nobody could reach is listed with by: null.
 * Which Japanese aircraft did it is interpolated; that fighters did, and when, is the research's (data/usair.json).
 */
const JP_ATTACKED = [   // [flight id, 'crash' (fate.tHit) | 'damage' (first damage event), note]
  ['us_b17_swenson', 'damage', 'B-17C of Capt Raymond Swenson: strafed on final, the flare box set alight'], ['us_b17_richards', 'damage', "B-17C of 1st Lt Robert Richards: chased off Hickam's approach, lands downwind at Bellows"],
  ['us_sbd_6s2_teaff', 'damage', 'SBD 6-S-2 (Ens Teaff): attacked from astern off Barbers Point; the fighter breaks off'], ['us_sbd_6s15_willis', 'crash', 'SBD 6-S-15 (Ens Willis): last seen with fighters on the section'],
  ['us_b17_thacker', 'damage', 'B-17 of 1st Lt Robert Thacker: hit in the landing gear on the approach to Hickam'], ['us_sbd_6s9_mccarthy', 'crash', 'SBD 6-S-9 (Ens McCarthy): set on fire by fighters'],
  ['us_sbd_6s4_dickinson', 'crash', 'SBD 6-S-4 (Lt Dickinson): several fighters; set on fire'], ['us_sbd_6s3_vogt', 'crash', 'SBD 6-S-3 (Ens Vogt): turning with fighters over Ewa'],
  ['us_b17_bostrom', 'damage', 'B-17E of 1st Lt Frank Bostrom: chased along the south shore'], ['us_sbd_6b3_gonzalez', 'crash', 'SBD 6-B-3 (Ens Gonzalez): "Please don\'t shoot! This is an American plane"'],
];
function japaneseAttackers(C) {
  const { plan, U } = C, enc = plan.wave1 && plan.wave1.encounters;
  U.attackers = [];
  if (!enc || typeof enc.engage !== 'function') return;
  const jobs = [];
  for (const [id, mode, note] of JP_ATTACKED) {
    const f = plan.flightById.get(id);
    if (!f) continue;
    const dmg = f.events.find((e) => e.type === 'damage');
    const t = mode === 'crash' ? (f.fate && Number.isFinite(f.fate.tHit) ? f.fate.tHit : dmg ? dmg.t : null) : dmg ? dmg.t : null;
    if (t == null) continue;
    // the attack that sets an aircraft on fire comes first (its damage event), the fatal burst is the same pass
    jobs.push({ f, t: mode === 'crash' && dmg && dmg.t < t - 4 && dmg.t > t - 150 ? dmg.t : t, tFate: t, mode, note });
  }
  jobs.sort((a, b) => a.t - b.t);
  for (const j of jobs) {
    const r = enc.engage(j.f, j.t, { kill: j.mode === 'crash', burst: j.mode === 'crash' ? 3.5 : 2.5, note: j.note });
    U.attackers.push({ victim: j.f.id, t: j.t, mode: j.mode, by: r ? r.by : null, range: r ? r.range : null, note: j.note });
    if (r) U.firing.push({ by: r.by, target: j.f.id, t0: j.t - 3, t1: j.t, kill: j.mode === 'crash' });
    else U.notes.push(`${j.f.id}: no held-back first-wave fighter could reach it by ${fmtClock(j.t, true)} - it is hit with no attacker in sight`);
  }
}

// ---- shared helpers ---------------------------------------------------------------------------------------------------
function makeContext(app, plan, kit, D, U) {
  const G = plan.ground || null;
  const C = {
    app, plan, kit, D, U, G, T, used: new Set(), v: new THREE.Vector3(), w: new THREE.Vector3(),
    fid: (id) => (/^civil_/.test(id) ? `civ_${id.slice(6)}` : `us_${id}`),
    h01: (s, k = 0) => ((hashString(`${s}:${k}`) >>> 4) & 0xffffff) / 0xffffff,
    /** research / script waypoint -> kit waypoint */
    wp(w) { const p = w.lat != null ? toWorld(w.lat, w.lon, 0) : w; const o = { x: p.x, z: p.z, alt: w.altM != null ? w.altM : w.alt }; if (w.t != null) o.t = T(w.t); return o; },
    /** a runway used in one direction: point s metres along it from the approach end, `side` metres to the right */
    rw(name) {
      const r = D.runways[name];
      if (!r) throw new Error(`unknown runway ${name}`);
      const h = r.heading * DEG, hx = Math.sin(h), hz = -Math.cos(h);
      let x = r.x, z = r.z;
      if (r.lat != null) { const p = toWorld(r.lat, r.lon, 0); x = p.x - hx * (r.back || 0); z = p.z - hz * (r.back || 0); }
      return { name, heading: r.heading, length: r.length, hx, hz, at: (s, side = 0) => [x + hx * s + Math.cos(h) * side, z + hz * s + Math.sin(h) * side] };
    },
    meta(F, o = {}) {
      const S = F.script, id = o.id || C.fid(F.id), civ = /^civ_/.test(id);
      return {
        id, type: o.type || (S.variant === 'b17e' ? 'b17e' : S.type), side: civ ? 'civ' : 'us', name: o.name || `${F.aircraft.split(' (')[0]} - ${F.crew.split(';')[0].split(' and ')[0]}`, unit: F.unit, group: o.group || null, wave: null,
        role: o.role || F.kind, tail: o.tail != null ? o.tail : S.tail != null ? S.tail : 10 + (hashString(id) % 80), leader: o.leader || null,
        info: { crew: F.crew, model: F.aircraft, research: F.id, outcome: F.outcome, confidence: F.confidence, unitCode: o.unitCode || S.unitCode || null, variant: S.variant || null, ...(S.variant === 'b17e' || /^b17/.test(o.type || S.type || '') ? { scheme: 'army_od' } : {}) },   // r5: the B-17Cs too (environment.md: olive drab over neutral grey is the primary option for the B-17C/D, bare metal only 'possibly', open question 12; no rudder stripes on camouflaged Army aircraft)
      };
    },
    /** land on a runway, clear it and stop the engine */
    land(b, name, t, o = {}) {
      const r = C.rw(name), th = r.at(o.inset != null ? o.inset : Math.min(180, r.length * 0.14), o.side || 0);
      b.runwayLanding({ threshold: th, heading: r.heading, tTouchdown: T(t), rollout: o.rollout, finalLength: o.final });
      if (o.turnOff) { const c = b.cursor(), h = r.heading * DEG, s = Math.sign(o.turnOff), d = Math.abs(o.turnOff); b.taxi([[c.x + r.hx * 25 + Math.cos(h) * s * d * 0.5, c.z + r.hz * 25 + Math.sin(h) * s * d * 0.5], [c.x + r.hx * 40 + Math.cos(h) * s * d, c.z + r.hz * 40 + Math.sin(h) * s * d]]); }
      b.shutdown();
      return b;
    },
    /** take off from a runway: from its slot (parked there since `exists`) or from where it stands */
    takeoff(b, name, t, o = {}) {
      const r = C.rw(name), st = o.here ? [b.cursor().x, b.cursor().z] : r.at(o.inset != null ? o.inset : 25, o.side || 0);
      const c = b.cursor(), far = c && Math.hypot(c.x - st[0], c.z - st[1]) > 2;
      if (far) b.park(T(t) - Math.hypot(c.x - st[0], c.z - st[1]) / 6.5 - 25);
      b.runwayTakeoff({ start: st, heading: r.heading, tRelease: T(t), duration: o.duration, turn: o.turn });
      return b;
    },
    /** finish: build, record, optionally turn a landed aircraft into a wreck */
    done(b, F, o = {}) {
      const f = b.build(o.until != null ? { until: T(o.until) } : {});
      const ev = f.events || [];
      const rec = { id: f.id, research: F.id, kind: F.kind, type: f.type, takeoffs: ev.filter((e) => e.type === 'liftoff').map((e) => e.t), landings: ev.filter((e) => e.type === 'touchdown').map((e) => e.t), fate: f.fate ? { ...f.fate } : null, landedAt: o.landedAt || null };
      U.flights.push(rec); (U.byResearch[F.id] = U.byResearch[F.id] || []).push(f.id);
      return f;
    },
    /** route with an explicit speed for the untimed stretches (the kit would otherwise keep the speed of the last timed leg) */
    route(b, pts, speed) { return b.route(pts, { speed: speed || b.vCruise() * 0.9 }); },
    /** loss at time t: the path is flown on straight to that moment when it ends earlier */
    crashAt(b, o) {
      const c = b.cursor(), t = T(o.t);
      if (c.t < t + 0.6) { const d = (t + 1.2 - c.t) * Math.max(c.v, 25), h = c.hdg * DEG; b.goto([c.x + Math.sin(h) * d, Math.max(c.y, kit.ground(c.x + Math.sin(h) * d, c.z - Math.cos(h) * d) + 25), c.z - Math.cos(h) * d], { t: t + 1.2 }); }
      return b.crash(o);
    },
    damages(b, S) { for (const d of S.damage || []) b.damage({ t: T(d.t), smoke: d.smoke, fire: d.fire, ramp: 0.8 }); },   // r5: ramp 3 -> 0.8 s: the smoke shows at the hit (af_sbd, Dickinson 08:27:30)
    /** Japanese flights near a point through [t0, t1], nearest first, not yet taken by another American fighter */
    targets(center, radius, t0, t1, types = null) {
      const c = kit.pt(center), tm = (t0 + t1) / 2, out = [];
      for (const f of plan.flights) {
        if (f.side !== 'jp' || f.t0 > t0 || f.t1 < t1 + 5 || C.used.has(f.id) || (types && !types.includes(f.type))) continue;
        if (f.fate && (f.fate.kind === 'shot_down' || f.fate.kind === 'crashed') && f.fate.t < t1 + 20) continue;
        let ok = true, d = 0;
        for (const t of [t0, tm, t1]) { f.getPosition(t, C.v); const dd = Math.hypot(C.v.x - c.x, C.v.z - c.z); if (dd > radius) ok = false; d += dd; }
        if (ok) out.push({ flight: f, d });
      }
      return out.sort((a, b) => a.d - b.d).map((o) => o.flight);
    },
    /** fly onto the tail of `victim` by tA, hold it until tFire and fire the last `burst` seconds */
    attackRun(b, victim, tA, tFire, o = {}) {
      victim.getPosition(tA, C.v); victim.getVelocity(tA, C.w);
      const sp = Math.hypot(C.w.x, C.w.z) || 60, back = o.back != null ? o.back : 320;
      const x = C.v.x - (C.w.x / sp) * back, z = C.v.z - (C.w.z / sp) * back, alt = Math.max(C.v.y + (o.up != null ? o.up : 25), kit.ground(x, z) + 50, o.minAlt || 0);
      const c = b.cursor();
      if (!o.kill && tA - c.t < Math.hypot(x - c.x, z - c.z) / (b.vCruise() * 1.2)) return false;      // cannot get there in time: the caller falls back
      if (tA - c.t > 4) b.goto([x, alt, z], { t: tA, heading: vecToHeading(C.w.x, C.w.z), ...(o.endSpeed ? { endSpeed: o.endSpeed === true ? sp + 12 : o.endSpeed } : {}) });   // bt3: o.endSpeed - arrive just overtaking
      b.pursue(victim, { until: tFire + (o.after != null ? o.after : 0.3), range: o.range || 170, minAGL: o.minAGL != null ? o.minAGL : 35 });
      const burst = o.burst || 5;
      b.gunFire(tFire - burst, tFire, { target: victim.id });
      C.used.add(victim.id);
      U.firing.push({ by: b.f.id, target: victim.id, t0: tFire - burst, t1: tFire, kill: !!o.kill });
      if (o.kill) { victim.getPosition(tFire, C.v); U.kills.push({ by: b.f.id, victim: victim.id, t: tFire, pos: [C.v.x, C.v.y, C.v.z], credited: o.credited !== false, note: o.note || '' }); }
      return true;
    },
    /** no opponent in the plan: circle the researched place, fire the researched bursts and publish the meeting point */
    mockFight(b, where, t0, t1, bursts, note) {
      const p = C.wp(where);
      b.orbit({ center: [p.x, p.z], radius: where.orbit || 650, alt: p.alt, until: t1, speed: where.speed });
      for (const [a, z] of bursts || []) if (T(a) >= t0 && T(z) <= t1) { b.gunFire(T(a), T(z), {}); U.firing.push({ by: b.f.id, target: null, t0: T(a), t1: T(z), kill: false }); }
      U.meetings.push({ by: b.f.id, t0, t1, pos: [p.x, p.alt, p.z], radius: where.orbit || 650, note });
    },
    /** a stand-in "flight" that runs `dt` seconds ahead of f along f's own path: pursuing it puts f on our tail */
    ahead(f, dt) {
      return { id: f.id, t0: f.t0 - dt, t1: f.t1 - dt, isActive: (t) => f.isActive(t + dt), getPosition: (t, out) => f.getPosition(t + dt, out), getVelocity: (t, out) => f.getVelocity(t + dt, out), getQuaternion: (t, out) => f.getQuaternion(t + dt, out), state: (t) => f.state(t + dt) };
    },
    /** hold over a safe place until it is time to land, then land (the kit would otherwise stretch the approach over whatever lies below) */
    landVia(b, rwName, t, o = {}) {
      const H = D.tunables.holds[rwName];
      if (H) {
        const c = C.wp(H);
        if (H.via) C.route(b, H.via.map((w) => C.wp(w)));
        if (T(t) - (H.lead || 150) - b.cursor().t > 40) b.orbit({ center: [c.x + (o.holdSide || 0), c.z], radius: H.radius + (o.holdR || 0), alt: c.alt + (o.holdUp || 0), until: T(t) - (H.lead || 150) });
      }
      return C.land(b, rwName, t, o);
    },
    handoff(kind, test) { const H = plan.wave2 && plan.wave2.handoff; return H ? H.filter((h) => h.kind === kind && test(h)) : []; },
    slot(fid) { return G && G.reserved ? G.reserved[fid] || null : null; },
    /** begin on the ground: on the reserved slot of plan.ground, else at the start of the runway */
    parkedStart(b, fid, rwName, k = 0) {
      const s = C.slot(fid), t = T(D.tunables.fighters.exists);
      if (s) b.onGround({ t, pos: [s.pos[0], s.pos[2]], heading: s.heading });
      else { const r = C.rw(rwName), p = r.at(30 + 14 * k, -40); b.onGround({ t, pos: p, heading: r.heading + 90 }); }
      return b;
    },
  };
  return C;
}

// ---- the twelve B-17s from Hamilton Field -----------------------------------------------------------------------------
function b17(C, F) {
  const { kit } = C, S = F.script;
  const pts = (S.via || F.route.slice(0, S.via ? undefined : F.route.length - (S.dropLast || 1))).map((w) => C.wp(w));
  const r = C.rw(S.land.rw), th = r.at(150);
  // the research's (estimated) time over the last point before the field must leave room for the approach
  { const last = pts[pts.length - 1], faf = r.at(150 - (S.land.final || 1500)); const need = (Math.hypot(last.x - faf[0], last.z - faf[1]) + (S.land.final || 1500)) / 68 + 45, lim = T(S.land.t) - need;
    if (last.t != null && last.t > lim) { const d = last.t - lim; for (const p of pts) if (p.t != null) p.t -= d; C.U.notes.push(`${F.id}: research waypoint times moved ${d.toFixed(0)} s earlier to leave room for the approach to ${S.land.rw}`); } }
  const first = pts[0], next = pts[1] || { x: th[0], z: th[1] };
  const b = kit.flight(C.meta(F, { group: /38th/.test(F.unit) ? 'us_b17_38rs' : 'us_b17_88rs', role: 'b17_arrival', unitCode: /38th/.test(F.unit) ? '38R' : '88R' }));
  b.startAt({ t: first.t, pos: [first.x, first.alt, first.z], heading: brg(first.x, first.z, next.x, next.z), speed: 82 });
  b.gear(false);
  if (S.loiter) { const o = C.wp(S.loiter); b.orbit({ center: [o.x, o.z], radius: S.loiter.radius, alt: o.alt, until: T(S.loiter.until) }); }
  if (pts.length > 1) C.route(b, pts.slice(1), 85);
  C.damages(b, S);
  C.land(b, S.land.rw, S.land.t, S.land);
  if (S.wreck) {
    const f = C.done(b, F, { until: T(S.land.t) + 75, landedAt: S.land.rw });
    const c = b.cursor();
    f.fate = { t: f.t1, kind: 'crashed', pos: [c.x, c.y, c.z], cause: S.wreck.note };
    C.U.flights[C.U.flights.length - 1].fate = { ...f.fate };
    if (S.wreck.burnMinutes) C.plan.addFire({ id: `${f.id}_burning`, kind: 'aircraft', pos: [c.x, kit.ground(c.x, c.z) + 1.5, c.z], t0: T(S.land.t) + 6, t1: T(S.land.t) + S.wreck.burnMinutes * 60, radius: 8, smoke: 0.9, plume: 140, intensity: [[T(S.land.t) + 6, 0.4], [T(S.land.t) + 60, 1], [T(S.land.t) + S.wreck.burnMinutes * 30, 0.7], [T(S.land.t) + S.wreck.burnMinutes * 60, 0]], note: `${F.aircraft}: ${S.wreck.note}` });
  } else C.done(b, F, { until: '12:00', landedAt: S.land.rw });
}

// ---- Enterprise's eighteen SBDs ---------------------------------------------------------------------------------------
function sbd(C, F) {
  const { kit, D, plan } = C, S = F.script, Q = D.tunables.sbd;
  const n = S.tail || 0, off = (w, last) => (last ? w : { ...w, x: w.x + (((n * 37) % 9) - 4) * 120, z: w.z + (((n * 53) % 9) - 4) * 120, alt: w.alt != null ? w.alt + (n % 5) * 22 : w.alt });
  const R = F.route.map((w, i) => off(C.wp(w), i === F.route.length - 1)), launch = R[0];
  const b = kit.flight(C.meta(F, { group: 'us_sbd_enterprise', role: 'enterprise_sbd', unitCode: S.unitCode || '6-S' }));
  const leader = S.follow ? plan.flightById.get(C.fid(S.follow)) : null;
  const hold = C.wp(Q.barbersHold);
  if (leader) {
    const p = leader.getPosition(launch.t + 90, C.v);
    b.startAt({ t: launch.t + 90, pos: [p.x + 60, Math.max(120, p.y), p.z + 90], heading: 90, speed: 62 });
    b.followLeader(leader, [42, 2, 34], { until: T(S.followUntil), joinSpeed: 75 });
  } else {
    launch.z += (n % 11) * 140;
    b.startAt({ t: launch.t + 60, pos: [launch.x, Q.startAlt, launch.z], heading: 90, speed: 60 });
    // the search sector: out on a fan, then in to the first researched point
    const to = S.mids ? C.wp(S.mids[0]) : R[1], u = Q.fanAt;
    if (S.fan) C.route(b, [{ x: launch.x + (to.x - launch.x) * u, z: launch.z + (to.z - launch.z) * u - S.fan * 1000 * Q.fanKmPerUnit, alt: Q.cruiseAlt }]);
  }
  const mids = S.mids ? S.mids.map((w) => C.wp(w)) : R.slice(1, S.ewa ? -2 : S.crash || S.ditch || S.land ? -1 : undefined);
  const own = leader ? mids.filter((w) => w.t == null || w.t > T(S.followUntil) + 20) : mids;
  if (own.length) C.route(b, own);
  C.damages(b, S);
  let landedAt = null;
  if (S.loiter) { const o = C.wp(S.loiter); b.orbit({ center: [o.x, o.z], radius: S.loiter.radius, alt: o.alt, until: T(S.loiter.until) }); }
  if (S.hold) b.orbit({ center: [hold.x, hold.z], radius: S.hold.radius, alt: hold.alt, until: T(S.hold.until) });
  if (S.ewa) {
    C.land(b, 'ewa', S.ewa.tLand, {});
    b.park(T(S.ewa.tOff));
    C.takeoff(b, 'ewa', S.ewa.tOff, { here: true });
    b.gear(false);
  }
  if (S.hold2) b.orbit({ center: [hold.x + 2500, hold.z + 1500], radius: S.hold2.radius, alt: 250, until: T(S.hold2.until) });
  if (S.crash) {
    const last = R[R.length - 1], site = S.crash.basis ? 'ballistic' : [last.x, last.z];
    C.crashAt(b, { t: T(S.crash.t), style: S.crash.style, impact: site, fire: S.crash.fire, smoke: 0.8, cause: S.crash.cause, burn: 900 });
  } else if (S.ditch) {
    const last = R[R.length - 1];
    b.ditch({ point: [last.x, last.z], tTouch: T(S.ditch.t), cause: S.ditch.cause });
  } else if (S.land) { C.land(b, S.land.rw, S.land.t, S.land); landedAt = S.land.rw; }
  C.done(b, F, landedAt ? { until: '12:00', landedAt } : {});
}

// ---- Navy patrol planes -------------------------------------------------------------------------------------------------
function pby14p1(C, F) {
  const { kit, D, plan, G } = C, Q = D.tunables.pby.p14p1, R = F.route.map((w) => C.wp(w));
  const sub = G && G.sea && G.sea.ward ? G.sea.ward.pos : [R[2].x, 0, R[2].z];
  const b = kit.flight(C.meta(F, { id: 'us_pby_14p1', role: 'navy_patrol' }));
  const s0 = C.wp(Q.start);
  b.startAt({ t: s0.t, pos: [s0.x, s0.alt, s0.z], heading: 120, speed: 48 });
  C.route(b, [{ lat: 21.40, lon: -157.70, alt: 250 }, { lat: 21.30, lon: -157.63, alt: 300 }, { lat: 21.235, lon: -157.80, alt: 300 }].map((w) => C.wp(w)).concat([{ x: sub[0] + 300, z: sub[2] - 500, alt: 300 }]), 47);
  b.event('smoke_floats', { pos: [sub[0], 0, sub[2]] }, R[1].t + 20);
  const tDrop = T(Q.tDrop), wardHdg = kit.hasEntity('ward') ? kit.entityHeading('ward', tDrop) : 120;
  b.orbit({ center: [sub[0], sub[2]], radius: Q.orbitRadius, alt: Q.orbitAlt, until: tDrop - 75 });
  // the depth-bomb run: low along Ward's wake, over the spot
  const h = wardHdg * DEG, hx = Math.sin(h), hz = -Math.cos(h);
  b.goto([sub[0] - hx * 900, Q.dropAlt + 15, sub[2] - hz * 900], { t: tDrop - 16, heading: wardHdg });
  b.goto([sub[0] + hx * 500, Q.dropAlt, sub[2] + hz * 500], { heading: wardHdg });
  b.low(tDrop - 40, tDrop + 30, 15);
  b.orbit({ center: [sub[0] + 400, sub[2] + 300], radius: 1300, alt: 250, until: T('07:02') });
  const af = C.wp(Q.after);
  C.route(b, [{ x: af.x, z: af.z - 5000, alt: af.alt }], 47);
  b.orbit({ center: [af.x, af.z], radius: 5000, alt: af.alt, until: af.t });
  const f = C.done(b, F, {});
  // two depth bombs released over the spot
  for (let i = 0; i < 2; i++) {
    const t = tDrop - 2.4 + i * 0.7, p = f.getPosition(t, new THREE.Vector3()), v = f.getVelocity(t, new THREE.Vector3());
    try {
      const made = kit.ordnance.makeDepthCharge({ id: `us_pby_14p1_depth_bomb_${i + 1}`, by: f.id, t0: t, p0: [p.x, p.y - 1.1, p.z], v0: [v.x, v.y, v.z], depth: 9, floor: (x, z) => kit.floor(x, z), targetId: kit.hasEntity('midget_ward') ? 'midget_ward' : null, result: 'near_miss', note: 'PBY 14-P-1 (Ens Tanner): depth bombs on the spot after Ward\'s attack' });
      plan.addOrdnance(made.ordnance); plan.addImpact({ ...made.impact, by: f.id });
    } catch (e) { plan.addImpact({ id: `us_pby_14p1_depth_bomb_${i + 1}_imp`, t: t + 3, kind: 'depth_charge', pos: [sub[0] + 15 * i, 0, sub[2] + 10], surface: 'water', by: f.id, note: 'PBY 14-P-1: depth bomb' }); }
  }
}
function pbyPair(C, F) {
  const { kit } = C, R = F.route.map((w) => C.wp(w));
  let lead = null;
  for (const [i, n] of ['14p2', '14p3'].entries()) {
    const b = kit.flight(C.meta(F, { id: `us_pby_${n}`, role: 'navy_patrol', tail: 2 + i, name: `PBY-5 14-P-${2 + i}` }));
    b.startAt({ t: T('06:06:00') + 150 * i, pos: [R[0].x + 800, 90, R[0].z + 400 + 300 * i], heading: 120, speed: 48 });
    if (!lead) {
      C.route(b, [{ lat: 21.40, lon: -157.69, alt: 250 }, { lat: 21.29, lon: -157.62, alt: 300 }, { lat: 21.2, lon: -157.8, alt: 300 }].map((w) => C.wp(w)), 47);
      b.orbit({ center: [R[1].x, R[1].z], radius: 6000, alt: 300, until: R[1].t });
      C.route(b, [{ lat: 20.95, lon: -158.35, alt: 300 }, { lat: 21.35, lon: -158.6, alt: 300 }, { lat: 21.75, lon: -158.35, alt: 300 }].map((w) => C.wp(w)), 47);
      b.orbit({ center: [R[2].x, R[2].z], radius: 6000, alt: 300, until: T('09:40') });
      b.damage({ t: T('09:21:30'), smoke: 0.2, fire: 0 });
      lead = C.done(b, F, {});
    } else {
      C.route(b, [{ lat: 21.40, lon: -157.68, alt: 250 }, { lat: 21.28, lon: -157.6, alt: 300 }, { lat: 21.1, lon: -157.7, alt: 300 }].map((w) => C.wp(w)), 47);
      const c1 = C.wp({ lat: 20.9, lon: -157.9 }), c2 = C.wp({ lat: 21.1, lon: -158.6 });
      b.orbit({ center: [c1.x, c1.z], radius: 7000, alt: 300, until: T('07:50') });
      C.route(b, [C.wp({ lat: 20.8, lon: -158.3, alt: 300 })], 47);
      b.orbit({ center: [c2.x, c2.z], radius: 7000, alt: 300, until: T('09:40') });
      C.done(b, F, {});
    }
  }
}
function pbyVp24(C, F) {
  const { kit } = C, R = F.route.map((w) => C.wp(w));
  let lead = null;
  for (let i = 0; i < 4; i++) {
    const b = kit.flight(C.meta(F, { id: `us_pby_vp24_${i + 1}`, role: 'navy_patrol', tail: 1 + i, name: `PBY-5 24-P-${1 + i}`, group: 'us_pby_vp24' }));
    if (!lead) {
      b.startAt({ t: T('07:03:00'), pos: [-900, 60, 2600], heading: 190, speed: 46 });
      C.route(b, [{ x: -900, z: 6500, alt: 200 }, C.wp({ lat: 21.2, lon: -157.85, alt: 300 }), { x: R[1].x - 3000, z: R[1].z, alt: 300 }], 47);
      b.orbit({ center: [R[1].x, R[1].z], radius: 3000, alt: 300, until: T('08:16') });
      C.route(b, [{ lat: 21.25, lon: -157.3, alt: 400 }, { lat: 21.9, lon: -157.6, alt: 400 }, { lat: 22.3, lon: -158.4, alt: 400 }, { lat: 22.5, lon: -159.2, alt: 400 }].map((w) => C.wp(w)), 47);
      lead = C.done(b, F, {});
    } else {
      b.startAt({ t: T('07:03:00') + 55 * i, pos: [-900 + 40 * i, 60, 2600 - 150 * i], heading: 190, speed: 46 });
      b.followLeader(lead, [[90, 0, 110], [-90, 0, 110], [0, 0, 230]][i - 1], { until: lead.t1 - 1 });
      C.done(b, F, {});
    }
  }
}

// ---- light aircraft from John Rodgers ------------------------------------------------------------------------------------
function civil(C, F) {
  const { kit } = C, S = F.script, R = F.route.map((w) => C.wp(w)), first = S.start ? { ...C.wp(S.start), t: R[0].t } : R[0];
  const mids = (S.mids || []).map((w) => C.wp(w)), nx = mids[0] || R[1];
  const b = kit.flight(C.meta(F, { role: 'civil', name: `${F.aircraft} - ${F.crew.split(',')[0].split(';')[0]}` }));
  b.startAt({ t: first.t, pos: [first.x, first.alt, first.z], heading: brg(first.x, first.z, nx.x, nx.z), speed: 31 });
  if (S.loiter) b.orbit({ center: [first.x + 450, first.z + 300], radius: S.loiter.radius || 550, alt: first.alt, until: T(S.loiter.until) });
  if (mids.length) C.route(b, mids, 30);
  if (S.orbit) { const o = C.wp(S.orbit); b.orbit({ center: [o.x, o.z], radius: S.orbit.radius, alt: o.alt, until: T(S.orbit.until) }); b.low(first.t, T(S.orbit.until) + 60, 12); }
  if (S.mids2) C.route(b, S.mids2.map((w) => C.wp(w)), 31);
  C.land(b, S.land.rw, S.land.t, { ...S.land, inset: 120 });
  C.done(b, F, { until: '12:00', landedAt: S.land.rw });
}
function cubs(C, F) {
  const { kit, plan } = C, S = F.script, R = F.route.map((w) => C.wp(w)), r = C.rw('john_rodgers');
  for (let i = 0; i < 2; i++) {
    const b = kit.flight(C.meta(F, { id: `civ_cub_${i + 1}`, role: 'civil', name: `Piper J-3 Cub (K-T Flying Service) ${i + 1}`, tail: 31 + i }));
    const st = r.at(40, 0);
    b.onGround({ t: T(S.tOff[i]) - 240, pos: r.at(30 + 20 * i, -35), heading: r.heading + 90 });
    b.park(T(S.tOff[i]) - 60);
    b.runwayTakeoff({ start: st, heading: r.heading, tRelease: T(S.tOff[i]), turn: 90 });
    C.route(b, [{ lat: 21.3, lon: -157.915, alt: 200 }, { lat: 21.262, lon: -157.93, alt: 300 }, { lat: 21.255, lon: -157.985, alt: 250 }].map((w) => C.wp(w)), 30);
    // bt3: the first-wave fighter that shoots them down (wave1.js CIVIL_ATTACK) is on its own course to these points; each Cub flies
    // the last 25 s straight on the course it is attacked on, the Zero astern of it firing the last 3 s
    const A = ((plan.wave1 && plan.wave1.civilAttacks) || []).find((a) => a.victim === b.f.id && Math.abs(a.tHit - T(S.crash[i])) < 0.5);
    if (A) {
      const dx = Math.sin(A.heading * DEG), dz = -Math.cos(A.heading * DEG), run = 30 * 40, lx = A.pos[0] - dx * run, lz = A.pos[2] - dz * run;
      b.orbit({ center: [lx - dx * 400, lz - dz * 400], radius: 350 + 40 * i, alt: A.pos[1], until: A.tHit - 62, speed: 30 });
      C.route(b, [{ x: lx, z: lz, alt: A.pos[1] }, { x: A.pos[0], z: A.pos[2], alt: A.pos[1], t: A.tHit }], 30);
      b.damage({ t: A.tHit - 2.5, smoke: 0.5, fire: 0.3 });
      b.f.info.attackedBy = A.by;
    } else {
      b.orbit({ center: [R[1].x + 900, R[1].z + 1500 + 500 * i], radius: 700 + 150 * i, alt: 180 + 40 * i, until: T(S.crash[i]) - 70, speed: 30 });
      C.route(b, [{ x: R[1].x + 600 - 500 * i, z: R[1].z + 300 * i, alt: 150 + 30 * i, t: T(S.crash[i]) - 3 }], 30);
      b.damage({ t: T(S.crash[i]) - 6, smoke: 0.5, fire: 0.3 });
    }
    C.crashAt(b, { t: T(S.crash[i]), style: i ? 'dive' : 'spin', impact: 'ballistic', fire: 0.4, cause: 'shot down by fighters off the harbor entrance', burn: 0 });
    C.done(b, F, {});
  }
}
