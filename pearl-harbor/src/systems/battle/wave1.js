// The first attack wave: all 183 aircraft from brakes-off at 06:00 to the last trap, built from data/wave1.json
// (choreography parameters derived from research/wave1.json - regenerate with tools/w1-data.mjs) with the flight kit.
//
// How it is put together
//   launch      fleetops.launchSequence per carrier: fighters, then level / dive bombers, then torpedo planes.
//   guides      every group has a guide: an invisible Flight (never added to the plan) that flies the group's researched
//               route - left-hand form-up orbit ending over the 06:20 point, then the timed way-points.  Aircraft fly the
//               guide's own path with FlightBuilder.trail(): a lateral / vertical formation offset and a delay.  The delay
//               is a function of time ("same route, own schedule"): from the deployment on, each aircraft drops back along
//               the route by exactly what it needs to open its own attack at its own documented second.
//   attacks     wave1_attacks.js plans them backwards from the documented events (torpedo hits and bomb hits of the ships
//               dossier, first bombs and first strafing passes of the airfields dossier) and flies each aircraft's own run.
//   return      corridors clear of the mountains to the rendezvous north-west of Kaena Point, one return formation per
//               carrier behind a home guide, recovery through fleetops.recover (left-hand pattern, one trap every 45 s).
// Publishes plan.wave1 = { groups, signals, timeline, report } for the director, the HUD and tools/wave1-check.mjs.
// Renderer-free.
import * as THREE from 'three';
import { T, fmtClock } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { hdgX, hdgZ, bearing, mod360, clamp } from './flightkit_path.js';
import * as formations from './formations.js';
import * as fleetops from './fleetops.js';
import { planLevel, planTorpedo, planDive, planFighter } from './wave1_attacks.js';

const ROLE_ORDER = { fighter: 0, level_bomber: 1, dive_bomber: 1, torpedo: 2 };
const HOME_ORDER = { torpedo: 0, level_bomber: 1, dive_bomber: 1, fighter: 2 };
const V_NOM = 78;   // m/s: converts a formation "back" offset into a trail delay
const VSEP = { akagi: 0, kaga: 45, soryu: 90, hiryu: 135, shokaku: 0, zuikaku: 130 }, STAG = { torpedo: [16, 6], dive_bomber: [16, 9], fighter: [15, 5], level_bomber: [0, 1] };
const sm = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };

// ---- the withdrawing first wave and the Americans who flew into it (interpolated: WHICH aircraft; the meetings are researched) ----
// Fighters held back after their last strafing pass.  They are not finished by this builder: the American air builder,
// which runs last, calls plan.wave1.encounters.engage(victim, tHit) for each aircraft the record says Japanese fighters
// attacked (Enterprise's SBDs off Barbers Point and over Ewa 08:20-08:35, the B-17s on final at Hickam 08:10-08:30);
// whatever is still open when the plan is frozen simply flies home.  Their traps are booked in the normal sequence.
const HOLD_HICKAM = { lat: 21.3005, lon: -157.947, alt: 420, radius: 1500 }, HOLD_EWA = { lat: 21.292, lon: -158.085, alt: 520, radius: 1900 };      // off Hickam's approach; over the reef between Ewa and Barbers Point
const INTERCEPT = {
  w1_akagi_fighter_07: { tFree: '08:08:20', hold: HOLD_HICKAM }, w1_akagi_fighter_08: { tFree: '08:08:30', hold: HOLD_HICKAM }, w1_kaga_fighter_06: { tFree: '08:13:30', hold: HOLD_HICKAM },
  w1_hiryu_fighter_03: { tFree: '08:17:00', hold: HOLD_EWA }, w1_hiryu_fighter_04: { tFree: '08:17:10', hold: HOLD_EWA }, w1_hiryu_fighter_05: { tFree: '08:17:20', hold: HOLD_EWA }, w1_hiryu_fighter_06: { tFree: '08:17:30', hold: HOLD_EWA },
  w1_soryu_fighter_07: { tFree: '08:18:30', hold: HOLD_EWA }, w1_soryu_fighter_08: { tFree: '08:18:40', hold: HOLD_EWA },
};
// bt3: the two K-T Flying Service Cubs shot down "by fighters off the harbor entrance" about 07:55 (airfields.json civil_cubs_soldiers,
// low confidence; carrier not recorded).  No Zero of the plan is within 6 km then (all are over Ewa or Wheeler), so the LAST of Akagi's
// fighters leaves the formation at 07:53:00 instead of making the first of its Ewa passes: it comes up astern of each Cub on its course and
// fires the last three seconds before the fatal hit (range about 160 m), then strafes Ewa as soon as it can (four passes as before).
// The Cubs' times are usair's (07:55:20 / 07:56:05 fatal hits); WHICH fighter, the points (inside the dossier's estimate 21.29 N, 157.99 W)
// and the Cubs' last courses are interpolated.  usair.js routes the Cubs onto these points (plan.wave1.civilAttacks).
export const CIVIL_ATTACK = { by: 'w1_akagi_fighter_09', leave: '07:53:00', behind: 160, targets: [
  { victim: 'civ_cub_1', tHit: '07:55:20', x: -2557, z: 8245, alt: 150, heading: 100 },
  { victim: 'civ_cub_2', tHit: '07:56:05', x: -1180, z: 8090, alt: 180, heading: 95 },
] };
function civilAttack(W, b) {
  const A = CIVIL_ATTACK, out = [];
  b.phase('attack');
  for (const g of A.targets) {
    const tHit = T(g.tHit), dx = hdgX(g.heading), dz = hdgZ(g.heading), bk = A.behind;
    b.goto([g.x - dx * (bk + 1100), g.alt + 30, g.z - dz * (bk + 1100)], { alt: g.alt + 30, heading: g.heading, t: tHit - 12, endSpeed: 105 });
    b.goto([g.x - dx * bk, g.alt + 8, g.z - dz * bk], { alt: g.alt + 8, heading: g.heading, t: tHit, endSpeed: 92 });
    b.gunFire(tHit - 3, tHit, { target: g.victim });
    out.push({ by: A.by, victim: g.victim, tHit, pos: [g.x, g.alt, g.z], heading: g.heading, range: bk });
  }
  b.phase('cruise');
  W.civilAttacks = out;
  return out;
}
// Dive bombers that stay over Ewa, strafing and then circling, until about 08:50: the "dive bombers over Ewa" of Welch's and
// Taylor's first sortie (research clock 08:45-08:55; no first-wave dive bomber fell there - the four claims are not supported by losses).
const LINGER_EWA = { ids: ['w1_shokaku_dive_22', 'w1_shokaku_dive_23', 'w1_shokaku_dive_24', 'w1_shokaku_dive_25'], center: { lat: 21.3262, lon: -158.0445 }, radius: 1250, alt: 290, until: '08:50:10', strafeUntil: '08:26:00' };

/** delay(t) of an aircraft that keeps d0 behind its guide until tDep, then stretches so that it is at guide time tauArr at tArr. */
export function warp(d0, tDep, tArr, tauArr) {
  const dT = tArr - tDep, ramp = Math.min(30, dT / 3), base = tDep - d0;
  const s = (tauArr - base - ramp / 2) / (dT - ramp / 2);
  const f = (t) => {
    if (t <= tDep) return d0;
    if (t >= tArr) return tArr - tauArr;
    const u = t - tDep;
    const tau = u < ramp ? base + u + ((s - 1) * u * u) / (2 * ramp) : base + (ramp * (1 + s)) / 2 + s * (u - ramp);
    return t - tau;
  };
  f.rate = s;
  return f;
}

function makeContext(app, plan, kit, D, inst) {
  const ships = app.getSystem ? app.getSystem('ships') : null;
  const live = new Map(((ships && ships.hits) || []).map((h) => [h.id, h]));
  const W = {
    app, plan, kit, D, inst, T, groups: [], byId: new Map(), home: {}, landing: {}, fires: new Map(), rowsBurnt: new Map(), report: { groups: [], notes: [] }, claims: [], pending: [], encLog: [],
    xz(s) { if (Array.isArray(s)) return { x: s[0], z: s[1], y: s[2] }; const p = kit.pt(s); return { x: p.x, z: p.z, y: s.alt != null ? s.alt : p.y }; },
    /** documented hit: the live ships timeline when the ships system is loaded, else the copy in data/wave1.json */
    hit(id) {
      const h = live.get(id), d = D.hits[id];
      if (h) return { id, t: h.t, target: h.targetId, local: h.local.slice() };
      if (!d) throw new Error(`[wave1] unknown ship hit ${id}`);
      return { id, t: T(d.t), target: d.target, local: d.local.slice() };
    },
    rnd(id, k = 0) { return ((hashString(`${id}:${k}`) >>> 4) & 0xffff) / 0xffff; },
    sgn(id, k = 0) { return this.rnd(id, k) < 0.5 ? -1 : 1; },
    rows(base) { return inst ? inst.parkingRows.filter((r) => r.base === base) : []; },
    target(id) { return inst ? inst.targets.find((t) => t.id === id) : null; },
    problem(severity, id, msg) { plan.problems.push({ severity, code: 'wave1', id, t: null, msg }); },
    corridor(name, id) {
      // neighbours in a formation get neighbouring, parallel tracks (no crossing), every aircraft its own height
      const n = +(/(\d+)$/.exec(id) || [0, 0])[1], h = hashString(id.replace(/\d+$/, '')) % 5;
      return D.home.corridors[name].map((w) => { const p = kit.pt(w); return { x: p.x + ((n % 7) - 3) * 170 + (h - 2) * 60, z: p.z + ((n % 5) - 2) * 170 + (h - 2) * 60, alt: w.alt + 24 * (n % 6) + 12 * h }; });
    },
    /** a building set on fire by bombs (one Fire per building; later hits only enlarge it) */
    burnBuilding(tg, t, note) {
      const f = this.fires.get(tg.id);
      if (f) { f.n++; f.t = Math.min(f.t, t); return; }
      this.fires.set(tg.id, { tg, t, n: 1, note });
    },
    /** parked aircraft on a row caught by bombs or gunfire: marks plan.parked when the ground builder has placed them, else burns the row's places */
    burnRow(base, row, t, by, share = 0.34) {
      const key = `${base}:${row.x.toFixed(0)}:${row.z.toFixed(0)}`, done = this.rowsBurnt.get(key) || new Set();
      this.rowsBurnt.set(key, done);
      const ux = hdgX(row.headingDeg), uz = hdgZ(row.headingDeg), n = Math.max(1, row.count), sp = row.spacing || (row.length / Math.max(1, n - 1)) || 14;
      const parked = plan.parked.filter((p) => p.base === base && !p.fate && Math.abs((p.pos[0] - row.x) * uz - (p.pos[2] - row.z) * ux) < 9 && Math.abs((p.pos[0] - row.x) * ux + (p.pos[2] - row.z) * uz) < row.length / 2 + 12);
      let k = 0;
      // the ground builder owns the parked aircraft: claim what stands on the places this pass covers.  It keeps the
      // researched totals per base and type and lights one Fire per burning aircraft when the plan is frozen.
      const claim = typeof plan.claimParked === 'function' && plan.parked.some((q) => q.base === base) ? plan.claimParked : null;
      for (let i = 0; i < n; i++) {
        if (done.has(i) || this.rnd(`${key}:${i}:${by}`, 3) > share) continue;
        done.add(i);
        const x = row.x + ux * (i - (n - 1) / 2) * sp, z = row.z + uz * (i - (n - 1) / 2) * sp, tt = t + 0.4 + 2.5 * this.rnd(`${key}:${i}`, 4);
        const kind = this.rnd(`${key}:${i}`, 5) < 0.62 ? 'burned' : (this.rnd(`${key}:${i}`, 6) < 0.5 ? 'destroyed' : 'damaged');
        if (claim) { const got = claim([x, z], Math.max(8, sp * 0.7), tt, kind, { by, max: 1, base, spread: 0 }); k += got.length; this.claims.push(...got.map((c) => ({ id: c.id, t: c.t, kind: c.kind, by }))); continue; }
        const p = parked.find((q) => !q.fate && Math.hypot(q.pos[0] - x, q.pos[2] - z) < sp * 0.7);
        if (p) p.fate = { t: tt, kind };
        else if (plan.parked.some((q) => q.base === base)) continue;      // the ground builder placed this base: burn only what stands there
        if (kind === 'burned' && !row.afloat) plan.addFire({ id: `w1_fire_${key.replace(/[:.-]/g, '_')}_${i}`, kind: 'aircraft', pos: [x, (row.y || kit.ground(x, z)) + 1, z], t0: tt + 1, t1: tt + 1500, radius: 6, smoke: 0.95, plume: 110, intensity: [[tt + 1, 0], [tt + 14, 1], [tt + 700, 0.7], [tt + 1500, 0]], note: `parked ${row.type} set on fire (${by})` });
        if (kind === 'burned' && row.afloat) plan.addFire({ id: `w1_fire_${key.replace(/[:.-]/g, '_')}_${i}`, kind: 'aircraft', pos: [x, 1.5, z], t0: tt + 1, t1: tt + 600, radius: 7, smoke: 0.9, plume: 90, intensity: [[tt + 1, 0], [tt + 10, 1], [tt + 400, 0.6], [tt + 600, 0]], note: `moored ${row.type} burning at her buoy (${by})` });
        k++;
      }
      return k;
    },
  };
  return W;
}

// ---- formation slots [right, up, back] ----------------------------------------------------------------------------------
function slotsFor(def) {
  if (def.role === 'torpedo') return formations.column(def.counts.map((n) => formations.vic(n, { span: 15.5 })), { gap: 160 });
  if (def.role === 'dive_bomber') return formations.diveBomberGroup(def.counts, { arrangement: 'column', gap: 170 });
  if (def.role === 'fighter') return formations.fighterGroup(def.count);
  return null; // level bombers: per chutai (wave1_attacks.js)
}

// ---- the guide of a group --------------------------------------------------------------------------------------------------
function buildGuide(W, G, need) {
  const { kit, D } = W, def = G.def, fu = D.launch.formUp;
  const pts = def.route.map((w) => ({ ...W.xz(w.lat != null ? { lat: w.lat, lon: w.lon } : [w.x, w.z]), y: w.alt, t: w.t ? T(w.t) : null, t0: w.t ? T(w.t) : null, research: !!w.research, note: w.note || '' }));
  const n = pts.length, len = (i) => Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].z - pts[i].z);
  if (def.retime && need != null) {
    const a = pts.findIndex((p) => p.t0 === T(def.retime.anchor));
    pts[n - 1].t = need;
    for (let i = n - 2; i > a; i--) pts[i].t = pts[i + 1].t - len(i) / (i >= n - 3 ? def.retime.vFinal : def.retime.v);
  }
  for (let i = 1; i < n; i++) if (pts[i].t == null) pts[i].t = pts[i - 1].t + len(i - 1) / 82;
  const g = kit.flight({ id: `w1_guide_${def.id}`, type: def.type, load: def.load, side: 'jp', name: `guide of ${def.id}` });
  const R = fu.radius[def.role], v0 = fu.speed[def.type], p0 = pts[0];
  g.startAt({ t: T(fu.start), pos: [p0.x + 2 * R, p0.y, p0.z], heading: 0, speed: v0 });
  g.orbit({ center: [p0.x + R, p0.z], radius: R, alt: p0.y, until: p0.t, exitHeading: bearing(p0.x, p0.z, pts[1].x, pts[1].z), speed: v0 });
  g.route(pts.slice(1).map((p) => ({ x: p.x, z: p.z, alt: p.y, t: p.t })), {});
  if (def.hold) {
    const c = W.xz(def.hold);
    g.orbit({ center: [c.x, c.z], radius: def.hold.radius, alt: def.hold.alt, until: T(def.hold.until), dir: 'left' });
    pts.push({ x: g.c.x, z: g.c.z, y: g.c.y, t: g.t, t0: T(def.hold.until), research: false, note: def.hold.note });
  }
  const c = g.cursor();
  g.goto([c.x + hdgX(c.hdg) * 3200, c.y, c.z + hdgZ(c.hdg) * 3200], { alt: c.y });
  G.guideB = g; G.guide = g.f; G.pts = pts;
  const si = pts.findIndex((p) => p.t0 === T(def.stretchFrom));
  G.tStretch = si >= 0 ? pts[si].t : T(def.stretchFrom);
}

/** Put an aircraft on its guide: formation offset until the stretch, own schedule after it; ends at its break point at m.tArr. */
function attach(W, G, m) {
  const tauB = G.pts[m.breakIdx].t, d0 = m.slot[2] / V_NOM;
  const tDep = Math.min(G.tStretch, m.tArr - 150);
  const delay = warp(d0, tDep, m.tArr, tauB);
  if (delay.rate < 0.62 || delay.rate > 1.16) W.problem('warning', m.id, `needs ${(delay.rate * 100).toFixed(0)} % of the guide's speed between ${fmtClock(tDep, true)} and ${fmtClock(m.tArr, true)} to open its attack on time`);
  // from the stretch on, a stream closes up into a loose staggered file and every aircraft takes its own height band,
  // so that aircraft sliding back along the route never pass through one another
  const r = m.slot[0], r1 = m.stream ? Math.sign(r) * 24 : r, u0 = m.slot[1], u1 = u0 + (m.stagger != null ? m.stagger : 0);
  const lateral = r1 === r ? r : (t) => r + (r1 - r) * sm(tDep, tDep + 120, t), vertical = u1 === u0 ? u0 : (t) => u0 + (u1 - u0) * sm(tDep, tDep + 120, t);
  m.delay = delay; m.tDep = tDep;
  m.b.trail(G.guide, delay, { lateral, vertical, until: m.id === CIVIL_ATTACK.by ? Math.min(m.tArr, T(CIVIL_ATTACK.leave)) : m.tArr });
  m.b.phase('cruise');
  if (m.id === CIVIL_ATTACK.by) { m.civil = true; civilAttack(W, m.b); }
}

// ---- return ------------------------------------------------------------------------------------------------------------------
function buildHomeGuides(W) {
  const { kit, D } = W, H = D.home, rv = W.xz(H.rv);
  fleetops.CARRIERS.forEach((c, k) => {
    const E = kit.entity(c), tFirst = T(H.firstTrap[c]), tOver = tFirst - 175;
    const sp = E.getPosition(tOver, new THREE.Vector3()), h = kit.entityHeading ? kit.entityHeading(E, tOver) : E.state(tOver).heading;
    const over = { x: sp.x - hdgX(h) * 2600 - hdgX(h + 90) * 1500, z: sp.z - hdgZ(h) * 2600 - hdgZ(h + 90) * 1500 };
    const C = { x: rv.x + Math.sin(k * 1.047) * 3400, z: rv.z - Math.cos(k * 1.047) * 3400 }, R = 2300;
    const dist = Math.hypot(over.x - C.x, over.z - C.z), tDepart = tOver - dist / H.speed - 20;
    const b = kit.flight({ id: `w1_home_${c}`, type: 'b5n', load: null, side: 'jp', name: `home guide of ${c}` });
    // leave the orbit already pointing at the carrier: a kink in the guide's track would whip the formation's flanks
    let hx = bearing(C.x, C.z, over.x, over.z);
    for (let i = 0; i < 4; i++) hx = bearing(C.x + R * Math.cos(hx * Math.PI / 180), C.z + R * Math.sin(hx * Math.PI / 180), over.x, over.z);
    b.startAt({ t: T(H.rvFrom), pos: [C.x + R, rv.y + 40 * k, C.z], heading: 0, speed: 66 });
    b.orbit({ center: [C.x, C.z], radius: R, alt: rv.y + 40 * k, until: tDepart, exitHeading: hx, speed: 66 });
    b.goto([b.c.x + hdgX(hx) * 6000, 1100, b.c.z + hdgZ(hx) * 6000], { alt: 1100, speed: H.speed });      // settle on the cruise speed before the timed leg
    b.route([{ x: b.c.x + (over.x - b.c.x) * 0.5, z: b.c.z + (over.z - b.c.z) * 0.5, alt: 1500 }, { x: over.x, z: over.z, alt: 420, t: tOver }], { speed: H.speed });
    // overhead: the formation circles to port of the carrier's track while its aircraft leave it one by one for the landing pattern
    // (the circle is tangent to the inbound track, so the formation rolls into it without a kink)
    const hIn = b.c.hdg, Ro = 3000;
    b.orbit({ center: [b.c.x - Math.cos(hIn * Math.PI / 180) * Ro, b.c.z - Math.sin(hIn * Math.PI / 180) * Ro], radius: Ro, alt: 420, until: tFirst + 3300, speed: 66 });
    W.home[c] = { f: b.f, b, tSplit: tOver, tDepart, tFirst, center: C };
    W.landing[c] = [];
  });
}
function homeSlot(W, m) {
  const o = HOME_ORDER[m.G.def.role], s = m.homeSlot || m.slot;
  // a narrow, long formation (it has to wheel over the carrier): four fifths of the attack formation's width, groups in trail and stepped up
  return { lateral: 0.8 * s[0] + (o - 1) * 150, vertical: s[1] + [0, 90, 380][o] + 30 * W.rnd(m.id, 9), delay: (s[2] + o * 900 + 60) / 70 };
}
/** Egress along a corridor, join the carrier's return formation, queue for the deck. */
export function goHome(W, m, corridor) {
  const b = m.b;
  if (!b.c || b.c.on !== 'air') return;
  const loss = W.D.losses.find((l) => l.ac === m.id && l.kind === 'ditch');
  const pts = W.corridor(corridor || 'west', m.id);
  if (loss && loss.point) {            // damaged: does not reach the rendezvous
    const p = W.xz(loss.point);
    b.damage({ t: Math.min(T(loss.t), b.t), smoke: 0.55 });
    b.route([{ x: pts[0].x * 0.5 + b.c.x * 0.5, z: pts[0].z * 0.5 + b.c.z * 0.5, alt: 260 }], { phase: 'egress' });
    b.ditch({ point: [p.x, p.z], cause: loss.cause });
    m.lost = true; return;
  }
  b.route(pts, { phase: 'egress' });
  const HG = W.home[m.G.def.carrier], hs = homeSlot(W, m);
  if (loss) {                         // lost at sea on the way back
    b.trail(HG.f, hs.delay, { lateral: hs.lateral, vertical: hs.vertical, until: T(loss.t) });
    b.damage({ t: T(loss.t) - 240, smoke: 0.35 });
    b.ditch({ cause: loss.cause });
    m.lost = true; return;
  }
  W.landing[m.G.def.carrier].push(m);      // joins the return formation in the recovery step, when its turn on deck is known
}

// ---- held back for the American aircraft; the stragglers over Ewa ------------------------------------------------------------------
function holdBack(W, m) {
  const b = m.b, h = m.enc.hold, c = W.xz(h), k = W.pending.length, far = Math.hypot(c.x - b.c.x, c.z - b.c.z);
  b.phase('cruise');
  b.orbit({ center: [c.x + 260 * (k % 3), c.z + 200 * (k % 2)], radius: h.radius + 90 * (k % 4), alt: h.alt + 45 * (k % 5), until: Math.max(b.t + 45 + far / 55, T(m.enc.tFree) + 20), dir: 'left' });
  m.pending = true; W.pending.push(m);
}
function lingerEwa(W, b, k, pass) {
  const L = LINGER_EWA, c = W.xz(L.center);
  for (let j = 0; j < 6 && b.t < T(L.strafeUntil) - 70; j++) pass(2 + j + k, j % 2 ? 300 : 120);
  b.phase('egress');
  b.orbit({ center: [c.x + 180 * (k % 2), c.z - 150 * (k >> 1)], radius: L.radius + 110 * k, alt: L.alt + 38 * k, until: T(L.until) + 9 * k, dir: 'left', speed: 72 });
}
function makeEncounters(W, recLog) {
  const { plan, kit, D } = W, P = new THREE.Vector3(), V = new THREE.Vector3();
  const finishOne = (m) => {
    if (m.encDone) return; m.encDone = true;
    const b = m.b, c = m.G.def.carrier, HG = W.home[c];
    try {
      b.route(W.corridor(m.egress || 'west', m.id), { phase: 'egress' });
      const hs = homeSlot(W, m);
      try { b.trail(HG.f, hs.delay, { lateral: hs.lateral, vertical: hs.vertical, until: Math.max(HG.tSplit, m.tSlot - 185), exitDrop: 62, exitOver: 12 }); b.phase('egress'); } catch (e) { W.problem('warning', m.id, `could not join the return formation: ${e.message}`); }
      const r = fleetops.recoverAt(kit, c, b, m.tSlot);
      if (r && recLog[c]) { recLog[c].n++; recLog[c].last = Math.max(recLog[c].last || 0, r.tTouchdown); recLog[c].maxWait = Math.max(recLog[c].maxWait || 0, r.waited); }
      b.f.leader = null;
      b.build();
    } catch (e) { W.problem('error', m.id, `interceptor could not be finished: ${e.message}`); try { b.build(); } catch (e2) { /* reported above */ } }
  };
  const api = {
    basis: 'interpolated: which aircraft; the meetings are researched (README, Reconstruction notes)',
    pending: W.pending.map((m) => m.id), log: W.encLog, lingerEwa: LINGER_EWA.ids.slice(),
    /**
     * A held-back fighter attacks an American aircraft: on its tail by tHit - lead, firing the last `burst` seconds before tHit.
     * @param {Flight} victim  a built flight   @param {number} tHit   @param {object} [o] kill (bool, for the log), burst (s, 3), lead (s, 14), range (m, 150)
     * @returns {{ by, t, range }|null} null when no held-back fighter can be there in time
     */
    engage(victim, tHit, o = {}) {
      if (plan.frozen || !victim || !victim.isActive(tHit)) return null;
      const lead = o.lead || 14, burst = o.burst || 3, tA = tHit - lead;
      victim.getPosition(tA, P); victim.getVelocity(tA, V);
      const sp = Math.hypot(V.x, V.z) || 50, ux = V.x / sp, uz = V.z / sp, x = P.x - ux * 300, z = P.z - uz * 300, alt = Math.max(P.y + 25, kit.ground(x, z) + 45);
      let best = null;
      // not across the mountains: a straight line must clear the ground by 120 m at the height flown; failing that, round Barbers Point by sea
      const clearLine = (x0, y0, z0, x1, y1, z1) => { for (let q = 0.03; q < 1; q += 0.03) if (kit.ground(x0 + (x1 - x0) * q, z0 + (z1 - z0) * q) + 120 > y0 + (y1 - y0) * q) return false; return true; };
      const sea = W.xz({ lat: 21.268, lon: -158.142 });
      for (const m of W.pending) {
        if (m.encDone || m.b.t > tA - 22) continue;
        const c = m.b.c;
        let d = Math.hypot(c.x - x, c.z - z), via = null;
        if (!clearLine(c.x, c.y, c.z, x, alt, z)) {
          if (!clearLine(c.x, c.y, c.z, sea.x, c.y, sea.z) || !clearLine(sea.x, c.y, sea.z, x, alt, z)) continue;
          via = sea; d = Math.hypot(c.x - sea.x, c.z - sea.z) + Math.hypot(sea.x - x, sea.z - z);
        }
        const need = d / (m.b.vMax() * 0.8) + 12 + Math.abs(alt - c.y) / 12 + (via ? 15 : 0);
        if (need > tA - c.t || d > 65000) continue;
        const sc = d + (need * 1.6 > tA - c.t ? 1e6 : 0);       // prefer a fighter that gets there without a rush
        if (!best || sc < best.sc) best = { m, d, sc, via };
      }
      if (!best) return null;
      const m = best.m, b = m.b;
      if (best.via) b.goto([best.via.x, b.c.y, best.via.z], { alt: b.c.y, speed: b.vMax() * 0.85 });
      b.goto([x, alt, z], { t: tA, alt, heading: Math.atan2(ux, -uz) * 180 / Math.PI, endSpeed: Math.min(b.vMax(alt) * 0.9, sp + 12) });      // arrives overtaking, not at the mean speed of the leg
      b.phase('attack', tA - 6);
      b.pursue(victim, { until: tHit + 0.6, range: o.range || 150, minAGL: 28 });
      b.gunFire(tHit - burst, tHit, { target: victim.id });
      b.f.getPosition(tHit, P); victim.getPosition(tHit, V);
      const range = P.distanceTo(V);
      // break away in a climbing turn, clear of the falling aircraft
      const c2 = b.cursor(), th = c2.hdg + (W.sgn(m.id, 41 + W.encLog.length) < 0 ? -70 : 70);
      b.goto([c2.x + hdgX(th) * 1500, Math.max(c2.y + 220, kit.ground(c2.x + hdgX(th) * 1500, c2.z + hdgZ(th) * 1500) + 250), c2.z + hdgZ(th) * 1500], {});
      b.phase('cruise');
      const rec = { by: m.id, victim: victim.id, t: tHit, range, kill: !!o.kill, note: o.note || '' };
      W.encLog.push(rec);
      return rec;
    },
    /** fly home whoever is still held back (called when the plan is frozen) */
    finish() { for (const m of W.pending) finishOne(m); },
  };
  // the plan is frozen by index.js after the last builder: finish the held-back aircraft just before that
  const freeze = plan.freeze.bind(plan);
  plan.freeze = function () { if (!plan.frozen) { try { api.finish(); } catch (e) { W.problem('error', 'wave1', `encounters.finish failed: ${e.message}`); } } return freeze(); };
  return api;
}

// ---- builder ---------------------------------------------------------------------------------------------------------------------
export async function build(app, plan, kit) {
  const D = await app.loadJSON('data/wave1.json');
  let inst = null;
  try { inst = await app.loadJSON('data/installations.json'); } catch (e) { /* strafing and dive targets need it */ }
  if (!fleetops.CARRIERS.every((c) => kit.hasEntity(c))) { plan.problems.push({ severity: 'error', code: 'wave1', id: 'wave1', t: null, msg: 'the carriers are not registered (ships system missing): first wave not built' }); return plan; }
  const W = makeContext(app, plan, kit, D, inst);
  const CAP = (s) => s[0].toUpperCase() + s.slice(1);

  // ---- 1. groups and aircraft ---------------------------------------------------------------------------------------------
  for (const def of D.groups) {
    const gid = `w1_${def.id}`, slots = slotsFor(def);
    const G = { def, gid, members: [], slots };
    def.tails.forEach((tail, i) => {
      const n = i + 1, id = `w1_${def.carrier}_${def.short}_${String(n).padStart(2, '0')}`;
      const b = kit.flight({ id, type: def.type, load: def.load, side: 'jp', role: def.role, tail, unit: def.carrier, group: gid, wave: 1, leader: n === 1 ? undefined : `w1_${def.carrier}_${def.short}_01`,
        name: `${def.typeName} ${tail}, ${CAP(def.carrier)}${n === 1 ? ' - ' + def.leader : ''}`,
        info: { carrier: def.carrier, number: n, leader: n === 1 ? def.leader : null, basis: 'research/wave1.json; individual aircraft numbers interpolated', confidence: def.confidence } });
      const up = VSEP[def.carrier] + (def.role === 'torpedo' ? 24 * (W.rnd(id, 7) - 0.5) : 0);       // height separation between the carriers' groups on the shared route
      const li = LINGER_EWA.ids.indexOf(id);
      G.members.push({ G, n, id, b, slot: slots ? [slots[i][0], slots[i][1] + up, slots[i][2]] : [0, up, 0], stagger: STAG[def.role][0] * (n % STAG[def.role][1]), breakIdx: null, tArr: null, fly: null,
        enc: INTERCEPT[id] || null, linger: li < 0 ? null : (bb, pass) => lingerEwa(W, bb, li, pass) });
    });
    plan.addGroup({ id: gid, name: `${def.unitName} (${def.count} ${def.typeName})`, side: 'jp', wave: 1, role: def.role, unit: def.carrier, leaderId: G.members[0].id, info: { leader: def.leader, planned: def.planned, launched: def.count, confidence: def.confidence } });
    W.groups.push(G); W.byId.set(def.id, G);
    for (const m of G.members) W.byId.set(m.id, m);
  }

  // ---- 2. launch: one deck load per carrier ---------------------------------------------------------------------------------
  const L = D.launch, launchLog = {};
  for (const c of fleetops.CARRIERS) {
    const gs = W.groups.filter((G) => G.def.carrier === c).sort((a, b) => ROLE_ORDER[a.def.role] - ROLE_ORDER[b.def.role]);
    const items = [];
    for (const G of gs) G.members.forEach((m, i) => items.push({ b: m.b, m, gap: i === 0 && items.length ? 30 : undefined }));
    const seq = fleetops.launchSequence(kit, c, items, { tStart: T(L.tStart) + (L.carrierOffsetS[c] || 0), interval: L.interval, from: T(L.deckFrom), wod: L.wodMs });
    seq.forEach((s, i) => { items[i].m.tRelease = s.tRelease; });
    launchLog[c] = { n: seq.length, first: seq[0].tRelease, last: seq[seq.length - 1].tRelease };
  }

  // ---- 3. return formations ---------------------------------------------------------------------------------------------------
  buildHomeGuides(W);

  // ---- 4. guides, attacks ---------------------------------------------------------------------------------------------------
  const PLAN = { level_bomber: planLevel, torpedo: planTorpedo, dive_bomber: planDive, fighter: planFighter };
  for (const G of W.groups) {
    G.pts = G.def.route.map((w) => W.xz(w.lat != null ? { lat: w.lat, lon: w.lon } : [w.x, w.z]));   // positions (times follow in buildGuide)
    PLAN[G.def.role](W, G);
    const last = G.def.route.length - 1 + (G.def.hold ? 1 : 0);
    for (const m of G.members) if (!m.follow && m.breakIdx == null) m.breakIdx = last;
    const ends = G.members.filter((m) => !m.follow && m.breakIdx === last).map((m) => m.tArr - m.slot[2] / V_NOM);
    buildGuide(W, G, ends.length ? Math.min(...ends) : null);
    const fin = (m) => {
      try { m.fly(m.b, m); if (m.enc && !m.lost && !m.homeDone) holdBack(W, m); else if (!m.lost && !m.homeDone) goHome(W, m, m.egress); } catch (e) { W.problem('error', m.id, `attack choreography failed: ${e.message}`); }
    };
    for (const m of G.members) if (!m.follow) { attach(W, G, m); fin(m); }
    for (const m of G.members) if (m.follow) {
      m.b.followLeader(m.follow.lead.b.f, m.follow.slot, { until: m.follow.until });
      fin(m);
    }
    W.report.groups.push({ id: G.def.id, planGroupId: G.gid, carrier: G.def.carrier, role: G.def.role, leaderId: G.members[0].id,
      guide: G.pts.map((p) => ({ x: p.x, z: p.z, alt: p.y, t: p.t, tResearch: p.research ? p.t0 : null, note: p.note })) });
  }

  // ---- 5. fires on the buildings that were bombed ----------------------------------------------------------------------------
  for (const f of W.fires.values()) {
    const g = f.tg, r = Math.min(28, 7 + 0.14 * Math.min(g.length || 30, g.width || 30) * Math.sqrt(f.n)), t0 = f.t + 2;
    plan.addFire({ id: `w1_fire_${g.id}`, kind: 'building', pos: [g.x, (g.y || kit.ground(g.x, g.z)) + (g.height || 8) * 0.7, g.z], t0, t1: t0 + 3 * 3600, radius: r, smoke: 0.85, plume: 220 + 90 * Math.min(4, f.n),
      intensity: [[t0, 0.15], [t0 + 90, 0.8], [t0 + 600, 1], [t0 + 4200, 0.7], [t0 + 3 * 3600, 0.25]], note: f.note || `${g.name || g.id} burning after ${f.n} bomb hit(s)` });
  }

  // ---- 6. recovery ---------------------------------------------------------------------------------------------------------------
  const recLog = {};
  for (const c of fleetops.CARRIERS) {
    const ms = W.landing[c].sort((a, b) => HOME_ORDER[a.G.def.role] - HOME_ORDER[b.G.def.role] || a.n - b.n), HG = W.home[c];
    ms.forEach((m, i) => {       // home with the carrier's formation; each aircraft leaves the overhead orbit about three minutes before its trap
      const hs = homeSlot(W, m);
      try { m.b.trail(HG.f, hs.delay, { lateral: hs.lateral, vertical: hs.vertical, until: Math.max(HG.tSplit, HG.tFirst + i * D.home.interval - 185), exitDrop: 62, exitOver: 12 }); m.b.phase('egress'); } catch (e) { W.problem('warning', m.id, `could not join the return formation: ${e.message}`); }
    });
    const r = fleetops.recover(kit, c, ms.map((m) => m.b), { tFirst: W.home[c].tFirst, interval: D.home.interval });
    for (const m of W.pending.filter((q) => q.G.def.carrier === c)) m.tSlot = fleetops.reserve(kit, c, { interval: D.home.interval, tFirst: W.home[c].tFirst });
    recLog[c] = { n: r.length, first: r.length ? r[0].tTouchdown : null, last: r.length ? r[r.length - 1].tTouchdown : null, maxWait: Math.max(0, ...r.map((x) => x.waited)), reserved: W.pending.filter((q) => q.G.def.carrier === c).length };
  }
  for (const G of W.groups) for (const m of G.members) { if (m.n === 1 || /^w1_(guide|home)_/.test(m.b.f.leader || '')) m.b.f.leader = null; }
  for (const G of W.groups) for (const m of G.members) { if (m.pending) continue; try { m.b.build(); } catch (e) { W.problem('error', m.id, `build failed: ${e.message}`); } }
  const encounters = makeEncounters(W, recLog);

  // ---- 7. what the other systems may want to know ----------------------------------------------------------------------------
  const fu = W.byId.get('w1_akagi_level_01');
  plan.wave1 = {
    signals: D.signals.map((s) => ({ ...s, t: T(s.t), by: fu ? fu.id : null })),
    launch: launchLog, recovery: recLog, report: W.report, encounters, parkedClaims: W.claims, civilAttacks: W.civilAttacks || [],
    groups: W.groups.map((G) => ({ id: G.gid, research: G.def.id, carrier: G.def.carrier, role: G.def.role, count: G.def.count, leaderId: G.members[0].id, memberIds: G.members.map((m) => m.id) })),
    timeline: [
      { t: T(L.tStart), what: 'first wave: brakes off, fighters first', look: 'akagi' },
      { t: T('06:20'), what: 'formed up; departure south', look: 'w1_akagi_level_01' },
      { t: T('07:40'), what: 'landfall off Kahuku Point; the flare signals', look: 'w1_akagi_level_01' },
      { t: T('07:49'), what: 'To-To-To', look: 'w1_akagi_level_01' }, { t: T('07:53'), what: 'Tora Tora Tora', look: 'w1_akagi_level_01' },
      { t: T('07:55'), what: 'first bomb on Ford Island; first torpedoes at the carrier berths', look: 'ford_island_nas' },
      { t: T('07:57'), what: 'torpedoes into West Virginia and Oklahoma', look: 'west_virginia' },
      { t: W.hit('hit_arizona_4').t, what: "Arizona's forward magazines explode", look: 'arizona' },
    ],
  };
  return plan;
}
