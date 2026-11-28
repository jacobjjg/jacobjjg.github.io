// Demonstration battle plan: a compact, complete exercise of the battle kit, used by the other systems to test
// their renderers before (or without) the real waves.  Loaded when no builder module exists or with ?battle=demo.
//
// Everything is keyed to an "attack epoch" A0 (a few minutes after 07:50) so the action is in progress at the
// default dev time 07:55-08:05.  plan.demo holds the layout, the entity ids and a timeline for --look / --t.
//
//   demo_cv   carrier-sized moving entity (24 kn into the wind); six strike aircraft take off from it, two fighters fly CAP
//   demo_bb   static 180 m "battleship" (only when no real ship entities exist; otherwise a real battleship is used)
//   demo_dd   destroyer-sized entity that gets under way (only when no real ship entities exist)
//   demo_field  a flat piece of land: runway, a line of parked aircraft, a hangar, a fuel dump, ground AA
//
// It is a test pattern, not history: nothing here is taken from the record (basis: "interpolated").
// Renderer-free.
import * as THREE from 'three';
import { T, fmtClock } from '../../core/timeutil.js';
import { attitudeQuat, vecToHeading } from '../../core/geo.js';
import { hdgX, hdgZ, bearing, mod360, smooth, DEG } from './flightkit_path.js';
import * as formations from './formations.js';
import { perfOf } from './perf.js';

/**
 * A simple ship-like entity with the fields the kit relies on (ARCHITECTURE section 6): moving frame,
 * state(t), localToWorld, anchors.decks.  Straight course; optional get-under-way / stop times; deterministic
 * pitch / roll so that attachments are exercised on a moving deck.
 * @param {object} o  id, name, kind ('place' | 'ship'), side, type, length, beam, draught, start [x, z], heading (deg), speed (m/s),
 *                    tRef (time at which a constantly moving ship is at `start`), tGo / tStop (optional: under way only between them),
 *                    pitchAmp / rollAmp (deg), deckY, anchors, info
 */
export function makeShipEntity(o) {
  const hdg = mod360(o.heading || 0), fx = hdgX(hdg), fz = hdgZ(hdg), sp = o.speed || 0;
  const ramp = 30, g = (u) => (u <= 0 ? 0 : u >= ramp ? ramp * 0.5 + (u - ramp) : ramp * (Math.pow(u / ramp, 3) - 0.5 * Math.pow(u / ramp, 4)));
  const gd = (u) => (u <= 0 ? 0 : u >= ramp ? 1 : smooth(u / ramp));
  const dist = (t) => (o.tGo != null ? sp * (g(t - o.tGo) - (o.tStop != null ? g(t - o.tStop) : 0)) : sp * (t - (o.tRef || 0)));
  const speedAt = (t) => (o.tGo != null ? sp * (gd(t - o.tGo) - (o.tStop != null ? gd(t - o.tStop) : 0)) : sp);
  const pa = o.pitchAmp || 0, ra = o.rollAmp || 0;
  const pitch = (t) => pa * Math.sin(t * 0.71 + 1.3) * (0.7 + 0.3 * Math.sin(t * 0.13));
  const roll = (t) => ra * Math.sin(t * 0.47 + 0.4) * (0.7 + 0.3 * Math.sin(t * 0.09 + 2));
  const q = new THREE.Quaternion(), p = new THREE.Vector3();
  const L = o.length, B = o.beam, deckY = o.deckY != null ? o.deckY : 3;
  const e = {
    id: o.id, kind: o.kind || 'place', side: o.side || null, name: o.name || o.id, type: o.type || 'DD', class: o.class || 'demo',
    length: L, beam: B, draught: o.draught || 6, radius: L * 0.6, demo: true,
    getPosition: (t, out = new THREE.Vector3()) => { const d = dist(t); return out.set(o.start[0] + fx * d, 0, o.start[1] + fz * d); },
    getVelocity: (t, out = new THREE.Vector3()) => { const v = speedAt(t); return out.set(fx * v, 0, fz * v); },
    getQuaternion: (t, out = new THREE.Quaternion()) => attitudeQuat(hdg, pitch(t), roll(t), out),
    isActive: () => true,
    state: (t) => ({ heading: hdg, speed: speedAt(t), list: roll(t), trim: -pitch(t), sink: 0, capsized: 0, afloat: true, underway: speedAt(t) > 0.2 }),
    localToWorld: (t, l, out = new THREE.Vector3()) => { out.set(l[0], l[1], l[2]).applyQuaternion(e.getQuaternion(t, q)); return out.add(e.getPosition(t, p)); },
    anchors: o.anchors || {
      bow: [0, deckY, -L / 2], stern: [0, deckY, L / 2], bridge: [0, deckY + 8, -L * 0.1], funnels: [[0, deckY + 10, 0]], turrets: [],
      aa: [], decks: [{ y: deckY, xMin: -B / 2, xMax: B / 2, zMin: -L / 2, zMax: L / 2 }], boats: [],
    },
    info: { demo: true, basis: 'interpolated', ...(o.info || {}) },
  };
  return e;
}

// ---- layout: find water for the ships and flat land for the field, whatever terrain is loaded -----------------
function layout(app) {
  const H = app.height, has = !!(H && H.rasters && H.rasters.island);
  const deep = (x, z, d) => !has || (H.isWater(x, z) && H.at(x, z) < -d);
  const land = (x, z) => !has || (!H.isWater(x, z) && H.at(x, z) > 0.3);
  const disc = (pred, x, z, r, a) => {
    if (!pred(x, z, a)) return false;
    for (let k = 0; k < 8; k++) { const c = Math.cos(k * 0.785), s = Math.sin(k * 0.785); if (!pred(x + c * r, z + s * r, a) || !pred(x + c * r * 0.5, z + s * r * 0.5, a)) return false; }
    return true;
  };
  const lane = (x, z, hdg, len, r, d) => { for (let s = 0; s <= len; s += 300) if (!disc(deep, x + hdgX(hdg) * s, z + hdgZ(hdg) * s, r, d)) return false; return true; };
  const search = (x0, z0, test, maxR, step) => {
    if (test(x0, z0)) return [x0, z0];
    for (let r = step; r <= maxR; r += step) {
      const n = Math.max(8, Math.round((6.283 * r) / step));
      for (let k = 0; k < n; k++) { const a = (k / n) * 6.283, x = x0 + Math.sin(a) * r, z = z0 - Math.cos(a) * r; if (test(x, z)) return [x, z]; }
    }
    return null;
  };
  // field: flat land for a 760 m runway and a flight line
  let axis = 90;
  const flat = (x, z) => {
    if (!has) return true;
    let lo = 1e9, hi = -1e9;
    for (let k = 0; k < 12; k++) { const a = k * 0.5236, y = H.at(x + Math.cos(a) * 300, z + Math.sin(a) * 300); lo = Math.min(lo, y); hi = Math.max(hi, y); }
    return hi - lo < 9;
  };
  const fieldOk = (x, z) => {
    for (const ax of [90, 45, 135, 0]) {
      let ok = disc(land, x, z, 230) && flat(x, z);
      for (let s = -400; ok && s <= 400; s += 100) ok = land(x + hdgX(ax) * s + hdgX(ax + 90) * 70, z + hdgZ(ax) * s + hdgZ(ax + 90) * 70);
      if (ok) { axis = ax; return true; }
    }
    return false;
  };
  const F = search(0, 0, fieldOk, 9000, 250) || [0, 0];
  fieldOk(F[0], F[1]);
  const ships = app.registry.list('ship').filter((s) => !s.demo && s.length > 0);
  // battleship: 650 m of deep water all round (torpedo lanes)
  const B = search(F[0] + 1900, F[1] + 300, (x, z) => disc(deep, x, z, 650, 7), 14000, 300) || [F[0] + 1900, F[1] + 300];
  // destroyer track: 1.3 km of water
  let ddHdg = 90;
  const D = search(B[0] + 200, B[1] + 1300, (x, z) => { for (const h of [90, 180, 0, 270]) if (lane(x, z, h, 1300, 120, 5)) { ddHdg = h; return true; } return false; }, 9000, 300) || [B[0] + 200, B[1] + 1300];
  // carrier: 14 km of open sea on a course into the wind (060), else 090 / 075
  let cvHdg = 60;
  const cvOk = (x, z) => { for (const h of [60, 90, 75, 30]) if (lane(x, z, h, 14000, 450, 25)) { cvHdg = h; return true; } return false; };
  const C = search(0, -5000, cvOk, 0, 1) || search(B[0] - 4000, B[1] + 9000, cvOk, 30000, 1000) || [0, -5000];
  return { has, F, axis, B, D, ddHdg, C, cvHdg, ships };
}

/** Build the demonstration plan.  Signature shared by all builder modules: build(app, plan, kit). */
export async function build(app, plan, kit) {
  const KT = kit.KT, reg = app.registry;
  const D0 = T('07:50:00');
  const lay = layout(app);
  const { F, axis } = lay;
  const fld = (a, c) => [F[0] + hdgX(axis) * a + hdgX(axis + 90) * c, F[1] + hdgZ(axis) * a + hdgZ(axis + 90) * c];
  const gy = (p) => kit.ground(p[0], p[1]);
  const P3 = (p, up = 0) => [p[0], gy(p) + up, p[1]];

  // ---- entities ------------------------------------------------------------------------------------------
  const cvSpeed = 24 * KT;
  const cv = reg.add(makeShipEntity({
    id: 'demo_cv', name: 'Demo carrier', type: 'CV', side: 'jp', length: 250, beam: 31, draught: 8, deckY: 20, start: lay.C, heading: lay.cvHdg, speed: cvSpeed, tRef: D0,
    pitchAmp: 0.7, rollAmp: 1.4,
    anchors: { bow: [0, 20, -125], stern: [0, 20, 125], bridge: [-13, 28, -20], funnels: [[14, 16, 5]], turrets: [], aa: [], boats: [], decks: [{ y: 20, xMin: -15, xMax: 15, zMin: -122, zMax: 122 }] },
  }));
  const real = (ids, type) => { for (const id of ids) { const e = reg.get(id); if (e && e.kind === 'ship') return e; } return lay.ships.find((s) => s.type === type) || null; };
  let bb = real(['west_virginia', 'oklahoma', 'california', 'nevada', 'arizona'], 'BB');
  let dd = real([], 'DD');
  const fake = !bb;
  if (!bb) bb = reg.add(makeShipEntity({ id: 'demo_bb', name: 'Demo battleship', type: 'BB', side: 'us', length: 180, beam: 28, draught: 9, deckY: 7, start: lay.B, heading: 0, speed: 0 }));
  if (!dd) dd = reg.add(makeShipEntity({ id: 'demo_dd', name: 'Demo destroyer', type: 'DD', side: 'us', length: 104, beam: 10.8, draught: 4, deckY: 3.5, start: lay.D, heading: lay.ddHdg, speed: 14 * KT, tGo: D0 + 380, tStop: D0 + 520, pitchAmp: 0.5, rollAmp: 2 }));
  reg.addPoint('demo_field', 'Demo airfield', F[0], gy(F), F[1], { radius: 500, info: { demo: true } });

  const bbPos = bb.getPosition(D0 + 600, new THREE.Vector3());
  const cvAt = (t) => cv.getPosition(t, new THREE.Vector3());
  // the open side of the battleship for the torpedo lane: try both beams, keep the one with more water
  const bbH = kit.entityHeading(bb, D0 + 600);
  const waterLen = (brg) => { let s = 0; for (; s < 1200; s += 50) { const x = bbPos.x - hdgX(brg) * (s + 30), z = bbPos.z - hdgZ(brg) * (s + 30); if (!kit.isWater(x, z) || kit.floor(x, z) > -3) break; } return s; };
  const brgA = mod360(bbH - 90), brgB = mod360(bbH + 90);      // torpedo course toward the starboard / port side
  const torpBrg = waterLen(brgA) >= waterLen(brgB) ? brgA : brgB;
  const sideX = (torpBrg === brgA ? 1 : -1) * (bb.beam / 2);   // model-space x of the side that is struck

  // ---- timing: the level bomber's run-in sets the attack epoch A0 -------------------------------------------------
  const c200 = cvAt(D0 + 290);
  const runHdg = bearing(c200.x, c200.z, bbPos.x, bbPos.z);
  const dCB = Math.hypot(bbPos.x - c200.x, bbPos.z - c200.z);
  const A0 = D0 + 300 + Math.max(170, (dCB + 1500) / 66);     // time the leader reaches the start of his bomb run
  const at = (s) => A0 + s;

  // ---- the strike: six aircraft from the carrier ---------------------------------------------------------------
  const deck = kit.deckOf(cv);
  const strike = [
    { key: 'lead', id: 'demo_b5n_lead', type: 'b5n', load: 'bomb800', role: 'level_bomber', tail: 'DI-301', name: "B5N2 'Kate' DI-301, demo carrier - level bomber, strike leader" },
    { key: 'd1', id: 'demo_d3a_01', type: 'd3a', load: 'bomb250', role: 'dive_bomber', tail: 'DI-201', name: "D3A1 'Val' DI-201, demo carrier" },
    { key: 'd2', id: 'demo_d3a_02', type: 'd3a', load: 'bomb250', role: 'dive_bomber', tail: 'DI-202', name: "D3A1 'Val' DI-202, demo carrier" },
    { key: 't1', id: 'demo_b5n_t1', type: 'b5n', load: 'torpedo', role: 'torpedo', tail: 'DI-311', name: "B5N2 'Kate' DI-311, demo carrier - torpedo leader" },
    { key: 't2', id: 'demo_b5n_t2', type: 'b5n', load: 'torpedo', role: 'torpedo', tail: 'DI-312', name: "B5N2 'Kate' DI-312, demo carrier" },
    { key: 't3', id: 'demo_b5n_t3', type: 'b5n', load: 'torpedo', role: 'torpedo', tail: 'DI-313', name: "B5N2 'Kate' DI-313, demo carrier" },
  ];
  const spots = formations.deckPark(deck, strike.map((s) => perfOf(s.type).length));
  const slots = formations.vic(6, { span: 15.5 });
  plan.addGroup({ id: 'demo_strike', name: 'Demo strike (6 aircraft)', side: 'jp', wave: 1, role: 'strike', unit: 'demo_cv', leaderId: 'demo_b5n_lead', info: { basis: 'interpolated' } });
  plan.addGroup({ id: 'demo_cap', name: 'Demo fighter pair', side: 'jp', wave: 1, role: 'fighter', unit: 'demo_cv', leaderId: 'demo_a6m_01', info: { basis: 'interpolated' } });
  plan.addGroup({ id: 'demo_us', name: 'Demo defenders', side: 'us', wave: null, role: 'fighter', unit: 'demo_field', leaderId: 'demo_p40', info: { basis: 'interpolated' } });
  const B = {};
  strike.forEach((s, i) => {
    B[s.key] = kit.flight({ id: s.id, type: s.type, load: s.load, side: 'jp', role: s.role, tail: s.tail, name: s.name, unit: 'demo_cv', group: 'demo_strike', wave: 1, info: { basis: 'interpolated' } })
      .onDeck(cv, spots[i].spot, { from: D0 - 240, warmup: 200 })
      .carrierTakeoff(cv, D0 + 4 + i * 15);
  });

  // leader: left-hand rendezvous orbit ahead of the ship, then out to the target and a level run at 1,500 m
  const cH = lay.cvHdg, c90 = cvAt(D0 + 110);
  const orbitC = [c90.x + hdgX(cH) * 2600 + hdgX(cH - 90) * 900, c90.z + hdgZ(cH) * 2600 + hdgZ(cH - 90) * 900];
  const mid = [0.5 * (c200.x + bbPos.x) + hdgX(runHdg - 90) * 900, 0.5 * (c200.z + bbPos.z) + hdgZ(runHdg - 90) * 900];
  const bombAlt = 1500, bombV = 70;
  B.lead.orbit({ center: orbitC, radius: 850, alt: 520, until: D0 + 300, exitHeading: bearing(orbitC[0], orbitC[1], mid[0], mid[1]) })
    .levelBombRun({ target: bb, aim: [1.5, bb.anchors && bb.anchors.decks ? bb.anchors.decks[0].y : 7, -bb.length * 0.22], alt: bombAlt, speed: bombV, runHeading: runHdg, runLength: 2300, tRelease: A0 + 2300 / bombV, after: 10, note: 'demo: 800 kg AP bomb reaches the forward magazines' });
  const tBombHit = B.lead.last.tHit;
  B.lead.route([{ x: bbPos.x + hdgX(runHdg) * 4200 + hdgX(runHdg - 90) * 2500, z: bbPos.z + hdgZ(runHdg) * 4200 + hdgZ(runHdg - 90) * 2500, alt: 900 }], { phase: 'egress' });
  const lead = B.lead; // (built after its landing is scheduled, below; the wingmen need the Flight object now)
  const leadF = lead.f;

  // The wingmen join in a six-plane vic and leave it for their own attacks.  Flights are evaluated lazily, so the
  // leader's Flight can be followed before build() as long as its path already covers the times used.
  const leaveT = at(-150), leaveD = at(-118);
  // torpedo planes: leave early, descend, three parallel runs on the battleship
  const hull = (zFrac, y = -4) => [sideX, y, bb.length * zFrac];
  B.t1.followLeader(leadF, slots[3], { until: leaveT })
    .torpedoRun({ target: bb, aim: hull(-0.2), bearing: torpBrg, tHit: at(78), breakaway: 'over', note: 'demo torpedo hit 1' });
  const t1F = B.t1.f;
  B.t2.followLeader(leadF, slots[4], { until: leaveT + 4 })
    .torpedoRun({ target: bb, aim: hull(0.18, -5), bearing: torpBrg, tHit: at(86), breakaway: torpBrg === brgA ? 'left' : 'right', range: 700, note: 'demo torpedo hit 2' });
  B.t3.followLeader(leadF, slots[5], { until: leaveT + 8 })
    .torpedoRun({ target: bb, aim: [sideX, -4, bb.length / 2 + 55], bearing: torpBrg, tRelease: at(72), breakaway: torpBrg === brgA ? 'right' : 'left', result: 'miss', range: 650, jink: false, note: 'demo torpedo miss: passes astern' });
  // ... and is shot down by the battleship's guns four seconds after release
  B.t3.crash({ t: B.t3.last.tRelease + 4.2, style: 'dive', cause: 'anti-aircraft fire from the demo battleship', fate: 'shot_down' });

  // dive bombers: climb to 1,750 m, wing over on the destroyer
  const ddAim = dd.getPosition(at(60), new THREE.Vector3());
  const diveHdg = bearing(c200.x, c200.z, ddAim.x, ddAim.z);
  B.d1.followLeader(leadF, slots[1], { until: leaveD })
    .diveBomb({ target: dd, aim: [0, (dd.anchors && dd.anchors.decks ? dd.anchors.decks[0].y : 3.5), dd.length * 0.08], tHit: at(60), rollInAlt: 1750, diveAngle: 55, diveHeading: diveHdg, rollIn: 'left', releaseAlt: 450, exit: 'right', exitAlt: 320, loadAfter: 'bomb60', note: 'demo dive-bomb hit on a moving ship' });
  B.d2.followLeader(leadF, slots[2], { until: leaveD + 3 })
    .diveBomb({ target: dd, aim: [dd.beam / 2 + 16, 0, -dd.length * 0.15], tHit: at(67), rollInAlt: 1750, diveAngle: 58, diveHeading: mod360(diveHdg + 12), rollIn: 'left', releaseAlt: 480, pullOutAlt: 170, exit: 'left', exitAlt: 150, result: 'near_miss', note: 'demo near miss in the water' });
  // d1 comes back with its two 60 kg bombs for the hangar
  const hangar = fld(0, -130), fuel = fld(170, -120);
  B.d1.diveBomb({ point: [hangar[0], gy(hangar) + 6, hangar[1]], kind: 'bomb60', rollInAlt: gy(hangar) + 700, diveAngle: 35, rollIn: 'right', rollInAngle: 50, releaseAlt: 230, exit: 'left', exitAlt: 120, result: 'hit', surface: 'building', targetId: 'demo_field', note: 'demo 60 kg bombs on the hangar' });
  const tHangar = B.d1.last.tHit;

  // ---- fighters: already airborne (CAP), strafe the flight line, then one fights a P-36 ------------------------------
  const lineA = fld(-75, -40), lineB = fld(75, -40);
  const types = ['p40', 'p40', 'p36', 'p40', 'sbd', 'f4f', 'p40', 'p36'];
  const tFire1 = at(45);
  const tF0 = tFire1 - Math.max(60, (Math.hypot(cvAt(tFire1 - 150).x - F[0], cvAt(tFire1 - 150).z - F[1]) + 1500) / 88);
  const cF = cvAt(tF0);
  const f1 = kit.flight({ id: 'demo_a6m_01', type: 'a6m', side: 'jp', role: 'fighter', tail: 'DI-101', name: "A6M2 'Zero' DI-101, demo carrier - fighter leader", unit: 'demo_cv', group: 'demo_cap', wave: 1, info: { basis: 'interpolated' } })
    .startAt({ t: tF0, pos: [cF.x + 400, 1200, cF.z - 300], heading: bearing(cF.x, cF.z, F[0], F[1]), speed: 88 })
    .strafePass({ lineStart: [lineA[0] - hdgX(axis) * 20, lineA[1] - hdgZ(axis) * 20], lineEnd: [lineB[0] + hdgX(axis) * 20, lineB[1] + hdgZ(axis) * 20], tFire: tFire1, targetId: 'demo_field', exit: 'left' });
  const pass1 = f1.last;
  const f1F = f1.f;
  const f2 = kit.flight({ id: 'demo_a6m_02', type: 'a6m', side: 'jp', role: 'fighter', tail: 'DI-102', name: "A6M2 'Zero' DI-102, demo carrier", unit: 'demo_cv', group: 'demo_cap', wave: 1, info: { basis: 'interpolated' } })
    .followLeader(f1F, formations.pair({ span: 12 })[1], { from: tF0, until: tFire1 - 45 })
    .strafePass({ lineStart: [lineA[0] - hdgX(axis) * 20, lineA[1] - hdgZ(axis) * 20], lineEnd: [lineB[0] + hdgX(axis) * 20, lineB[1] + hdgZ(axis) * 20], tFire: tFire1 + 7, targetId: 'demo_field', exit: 'left' });
  // second passes: the leader on the fuel dump, the wingman on the hangar apron - where a 3-inch shell finds him
  f1.strafePass({ lineStart: fld(250, -150), lineEnd: fld(120, -105), targetId: 'demo_field', turn: 'left', exit: 'right' });
  const tFuel = f1.last.tEnd;
  f2.strafePass({ lineStart: fld(-150, -150), lineEnd: fld(30, -125), targetId: 'demo_field', turn: 'left', exit: 'left' });
  f2.crash({ t: f2.last.tFire + 0.6 * (f2.last.tEnd - f2.last.tFire), style: 'disintegrate', cause: '3-inch anti-aircraft fire', fate: 'shot_down' });
  const f2F = f2.build();

  // ---- the defenders ---------------------------------------------------------------------------------------------
  const rwA = fld(-360, 70), rwB = fld(360, 70);
  const p40 = kit.flight({ id: 'demo_p40', type: 'p40', side: 'us', role: 'fighter', tail: '160', name: 'P-40B Tomahawk "160", demo field', unit: 'demo_field', group: 'demo_us', info: { basis: 'interpolated' } })
    .runwayTakeoff({ start: rwA, heading: axis, tRelease: at(-25), from: D0 - 240 });
  const p36 = kit.flight({ id: 'demo_p36', type: 'p36', side: 'us', role: 'fighter', tail: '86', name: 'P-36A Hawk "86", demo field', unit: 'demo_field', group: 'demo_us', info: { basis: 'interpolated' } })
    .onGround({ t: D0 - 240, pos: fld(-300, 25), heading: axis + 90 })
    .park(at(-12))
    .runwayTakeoff({ start: fld(-340, 70), heading: axis, tRelease: at(24) });
  // the second dive bomber runs for open water after its pull-out; the P-40 catches it and damages it
  const d2F = B.d2.f;
  const cvT = cvAt(at(150));
  const lowWay = (h) => { for (let d = 400; d <= 8000; d += 200) if (kit.ground(ddAim.x + hdgX(h) * d, ddAim.z + hdgZ(h) * d) > 30) return false; return [4200, 7600].every((d) => kit.isWater(ddAim.x + hdgX(h) * d, ddAim.z + hdgZ(h) * d)); };
  const dirs = [bearing(ddAim.x, ddAim.z, cvT.x, cvT.z), bearing(F[0], F[1], ddAim.x, ddAim.z), lay.ddHdg + 90, lay.ddHdg - 90, 180, 225, 135, 270, 90, 0];
  const seaDir = dirs.find(lowWay) ?? dirs[0];
  const sea = (d) => [ddAim.x + hdgX(seaDir) * d, ddAim.z + hdgZ(seaDir) * d];
  B.d2.jink({ duration: 8, amp: 14 }).goto([sea(4200)[0], 180, sea(4200)[1]], { alt: 180, speed: 88 });
  const tA = B.d2.t;                                            // the Val passes its first sea point: the P-40 is on its tail
  B.d2.goto([sea(7600)[0], 110, sea(7600)[1]], { alt: 110, speed: 84 })
    .damage({ t: tA - 9, smoke: 0.45 }).damage({ t: tA + 9, smoke: 0.8, fire: 0.15 })
    .ditch({ cause: 'engine hit by a P-40' });
  const d2Built = B.d2.build();
  const rel2 = d2Built.events.find((e) => e.type === 'release');
  const tChase = Math.max(p40.t + 28, (rel2 ? rel2.t : at(60)) - 20);
  p40.goto([ddAim.x - hdgX(seaDir) * 1500, gy(F) + 420, ddAim.z - hdgZ(seaDir) * 1500], { t: tChase, alt: gy(F) + 420 })
    .pursue(d2F, { until: tA + 12, mode: 'lead', range: 170 })
    .gunFire(tA - 12, tA - 9, { target: 'demo_d3a_02' }).gunFire(tA + 5.5, tA + 9, { target: 'demo_d3a_02' })
    .damage({ t: tA + 10, smoke: 0.4 });
  // the P-36 climbs out, the Zero leader comes round after his second pass and shoots it down
  p36.route([{ x: F[0] + hdgX(axis) * 2400 + hdgX(axis - 90) * 900, z: F[1] + hdgZ(axis) * 2400 + hdgZ(axis - 90) * 900, alt: gy(F) + 650 }, { x: F[0] + hdgX(axis - 90) * 2600, z: F[1] + hdgZ(axis - 90) * 2600, alt: gy(F) + 900 }, { x: F[0] - hdgX(axis) * 2600, z: F[1] - hdgZ(axis) * 2600, alt: gy(F) + 1000 }, { x: F[0] + hdgX(axis + 90) * 2800, z: F[1] + hdgZ(axis + 90) * 2800, alt: gy(F) + 1000 }]);
  const p36F = p36.f;
  const tKill = Math.min(p36.t - 8, Math.max(f1.t + 55, at(150)));
  f1.pursue(p36F, { until: tKill + 4, mode: 'lead', range: 170 }).gunFire(tKill - 6, tKill - 3.5, { target: 'demo_p36' }).gunFire(tKill - 1.5, tKill + 0.5, { target: 'demo_p36' });
  p36.crash({ t: tKill, style: 'spin', cause: 'shot down by an A6M', fate: 'shot_down' });
  const p36Built = p36.build();
  // the P-40, its engine failing, tries for the field and crashes short of it
  const short = fld(-560, 95), gate = fld(-2300, 120);
  p40.goto([gate[0], gy(short) + 190, gate[1]], { alt: gy(short) + 190, heading: axis, phase: 'egress' });
  p40.crash({ style: 'glide', impact: [short[0], gy(short) + 1, short[1]], cause: 'engine failure after combat: crash-landed short of the runway', fate: 'crashed', smoke: 0.6, fire: 0.05, burn: 500 });
  const p40Built = p40.build();
  // a B-17 arrives from the mainland in the middle of it all and lands
  const farOut = fld(-15500, 900);
  const b17 = kit.flight({ id: 'demo_b17', type: 'b17', side: 'us', role: 'transit', tail: '40-2074', name: 'B-17E 40-2074, arriving flight', unit: 'demo_field', group: null, info: { basis: 'interpolated' } })
    .startAt({ t: at(-60), pos: [farOut[0], gy(F) + 500, farOut[1]], heading: axis, speed: 75 })
    .runwayLanding({ threshold: fld(-330, 70), heading: axis, tTouchdown: at(175), exitSpeed: 8 })
    .taxi([fld(330, 70), fld(360, 20), fld(300, -10)])
    .shutdown();
  const b17Built = b17.build({ until: at(900) });

  // ---- recovery aboard the carrier, one aircraft every 50 s -------------------------------------------------------
  const back = (b, alt) => { const c = cvAt(b.t + 60); b.goto([c.x - hdgX(cH) * 1500, alt, c.z - hdgZ(cH) * 1500], { alt, phase: 'egress' }); return b; };
  back(B.t1, 250); back(B.t2, 300); back(B.d1, 350); back(f1, 400);
  const order = [B.t1, B.t2, B.lead, B.d1, f1].map((b) => ({ b, t: b.earliestCarrierLanding(cv) })).sort((a, c) => a.t - c.t);
  let tPrev = -1e9;
  const fwd = formations.deckPark({ ...deck, zMax: deck.zMin + 70 }, 5, { cols: 2, aft: 4 });
  order.forEach((r, i) => { const tTd = Math.max(r.t, tPrev + 50); tPrev = tTd; r.b.carrierLanding(cv, tTd, { spot: fwd[i].spot, until: tTd + 900 }); });
  const built = {};
  for (const k of ['lead', 't1', 't2', 't3', 'd1']) built[k] = B[k].build();
  const f1Built = f1.build();

  // ---- parked aircraft and what the strafing does to them ------------------------------------------------------------
  const fates = ['burned', 'burned', 'destroyed', 'burned', null, 'damaged', 'destroyed', null];
  const s1 = pass1.strafe;
  types.forEach((type, i) => {
    const p = fld(-70 + 20 * i, -40), u = (20 + 5 + 20 * i) / (150 + 40);
    const tHit = s1.t0 + u * (s1.t1 - s1.t0) + (i % 3 === 2 ? 7 : 0); // every third one is caught by the wingman's burst
    const fate = fates[i] ? { t: tHit, kind: fates[i] } : null;
    plan.addParked({ id: `demo_parked_${String(i + 1).padStart(2, '0')}`, type, base: 'demo_field', pos: [p[0], gy(p), p[1]], heading: mod360(axis + 180 + (i % 2 ? 4 : -3)), fate, side: 'us', info: { basis: 'interpolated' } });
    if (fates[i] === 'burned') plan.addFire({ id: `demo_fire_parked_${i + 1}`, kind: 'aircraft', pos: [p[0], gy(p) + 1, p[1]], t0: tHit + 1.5, t1: tHit + 700, radius: 6, smoke: 0.95, plume: 90, intensity: [[tHit + 1.5, 0], [tHit + 12, 1], [tHit + 400, 0.7], [tHit + 700, 0]], note: 'parked aircraft set on fire by strafing' });
  });

  // ---- explosions and fires that are not directly an Ordnance --------------------------------------------------------
  const dkY = bb.anchors && bb.anchors.decks ? bb.anchors.decks[0].y : 7;
  const magLocal = [0, dkY - 2, -bb.length * 0.24];
  plan.addImpact({ id: 'demo_magazine', t: tBombHit + 7, kind: 'magazine_explosion', pos: kit.entityPoint(bb, tBombHit + 7, magLocal), local: magLocal, targetId: bb.id, surface: 'ship', size: 40, by: 'demo_b5n_lead', note: 'demo: forward magazines detonate 7 s after the bomb hit' });
  if (fake) {
    plan.addFire({ id: 'demo_fire_bb', kind: 'ship', attach: bb.id, local: [0, dkY, -bb.length * 0.22], t0: tBombHit + 7, t1: tBombHit + 3600, radius: 32, smoke: 1, plume: 900, intensity: [[tBombHit + 7, 0.6], [tBombHit + 20, 1], [tBombHit + 2400, 0.85], [tBombHit + 3600, 0.5]], note: 'forward half burning after the magazine explosion' });
    plan.addFire({ id: 'demo_fire_bb_torp', kind: 'ship', attach: bb.id, local: [sideX * 0.6, dkY, bb.length * 0.15], t0: at(90), t1: at(900), radius: 9, smoke: 0.7, plume: 200, note: 'fire above the torpedo damage' });
  }
  const oil = kit.entityPoint(bb, tBombHit + 30, [sideX + Math.sign(sideX) * 45, 0.3, -bb.length * 0.1]);
  plan.addFire({ id: 'demo_fire_oil', kind: 'oil', pos: [oil.x, 0.3, oil.z], t0: tBombHit + 25, t1: tBombHit + 3000, radius: 55, smoke: 1, plume: 500, intensity: [[tBombHit + 25, 0], [tBombHit + 120, 1], [tBombHit + 2200, 0.8], [tBombHit + 3000, 0]], note: 'burning fuel oil on the water' });
  const ddHit = B.d1.f.ordnanceIds[0] && plan.ordnanceById.get(B.d1.f.ordnanceIds[0]);
  if (ddHit && fake) plan.addFire({ id: 'demo_fire_dd', kind: 'ship', attach: dd.id, local: [0, 4, dd.length * 0.08], t0: ddHit.t1 + 1, t1: ddHit.t1 + 420, radius: 7, smoke: 0.8, plume: 180, note: 'fire amidships after the bomb hit' });
  plan.addFire({ id: 'demo_fire_hangar', kind: 'building', pos: [hangar[0], gy(hangar) + 5, hangar[1]], t0: tHangar + 1, t1: tHangar + 2400, radius: 22, smoke: 0.85, plume: 350, note: 'hangar burning after the 60 kg bombs' });
  plan.addFire({ id: 'demo_fire_fuel', kind: 'fuel', pos: [fuel[0], gy(fuel) + 1, fuel[1]], t0: tFuel, t1: tFuel + 1500, radius: 14, smoke: 1, plume: 420, intensity: [[tFuel, 0], [tFuel + 6, 1], [tFuel + 1000, 0.9], [tFuel + 1500, 0]], note: 'fuel dump set alight by strafing' });

  // ---- anti-aircraft fire ---------------------------------------------------------------------------------------------
  const wake = (t0, peak) => [[t0 - 30, 0], [t0, 0.3], [t0 + 25, peak], [t0 + 240, peak * 0.8], [t0 + 600, 0.25], [t0 + 1200, 0]];
  if (fake) {
    plan.addAASite({ id: 'demo_aa_bb_5in', attach: bb.id, local: [9, dkY + 3, -18], caliber: '5in', activity: wake(at(55), 1), note: 'demo' });
    plan.addAASite({ id: 'demo_aa_bb_11', attach: bb.id, local: [-8, dkY + 5, 22], caliber: '1.1in', activity: wake(at(50), 1), note: 'demo' });
    plan.addAASite({ id: 'demo_aa_bb_50', attach: bb.id, local: [0, dkY + 14, -30], caliber: '.50', activity: wake(at(45), 1), note: 'demo' });
    plan.addAASite({ id: 'demo_aa_dd_3in', attach: dd.id, local: [0, 6, -30], caliber: '3in', activity: wake(at(40), 0.9), note: 'demo' });
    plan.addAASite({ id: 'demo_aa_dd_50', attach: dd.id, local: [2, 7, 20], caliber: '.50', activity: wake(at(40), 1), note: 'demo' });
  }
  plan.addAASite({ id: 'demo_aa_field_30', pos: P3(fld(-180, -100), 1.2), caliber: '.30', activity: wake(at(50), 1), note: 'demo' });
  plan.addAASite({ id: 'demo_aa_field_rifle', pos: P3(fld(200, -60), 1.5), caliber: 'rifle', activity: wake(at(55), 0.8), rate: 0.5, note: 'demo: riflemen' });
  plan.addAASite({ id: 'demo_aa_field_3in', pos: P3(fld(-60, -175), 2), caliber: '3in', activity: wake(at(70), 0.9), note: 'demo' });

  // ---- surface action: the destroyer fires on a contact and rolls depth charges (before the air attack) -----------------
  if (fake) {
    const tS = D0 + 150, h = lay.ddHdg;
    const sub = [lay.D[0] + hdgX(h + 35) * 110, -0.5, lay.D[1] + hdgZ(h + 35) * 110];
    kit.shell({ id: 'demo_shell_1', by: dd.id, t: tS, from: [0, 6, -38], at: [sub[0] + hdgX(h + 35) * 60, 0, sub[2] + hdgZ(h + 35) * 60], caliber: '4in', result: 'miss', note: 'demo: first round passes over' });
    kit.shell({ id: 'demo_shell_2', by: dd.id, t: tS + 28, from: [0, 7, 12], at: sub, caliber: '4in', result: 'miss', note: 'demo: second round strikes at the waterline of the contact' });
    kit.depthCharge({ id: 'demo_dc_1', by: dd.id, t: tS + 40, depth: 30, note: 'demo: rolled from the stern rack' });
    kit.depthCharge({ id: 'demo_dc_2', by: dd.id, t: tS + 46, throw: { bearing: 90, speed: 20 }, depth: 30, note: 'demo: thrown to starboard' });
  }

  // ---- description for the other systems' tests -----------------------------------------------------------------------
  const c = (t) => fmtClock(t, true);
  plan.demo = {
    basis: 'interpolated', D0, A0, center: [F[0], gy(F), F[1]], layout: lay,
    ids: { carrier: 'demo_cv', battleship: bb.id, destroyer: dd.id, field: 'demo_field', leader: 'demo_b5n_lead' },
    timeline: [
      { t: D0 + 4, what: 'first take-off from demo_cv (then one every 15 s)', look: 'demo_cv' },
      { t: D0 + 150, what: 'destroyer fires two shells and drops depth charges', look: dd.id },
      { t: D0 + 300, what: 'vic of six leaves the rendezvous orbit', look: 'demo_strike' },
      { t: tFire1, what: 'first strafing pass on the flight line', look: 'demo_field' },
      { t: tBombHit, what: '800 kg bomb hits the battleship; magazine explosion 7 s later', look: bb.id },
      { t: B.d1.f.ordnanceIds[0] ? plan.ordnanceById.get(B.d1.f.ordnanceIds[0]).t1 : at(60), what: 'dive-bomb hit on the destroyer, near miss 7 s later', look: dd.id },
      { t: at(78), what: 'torpedo hits (78 s and 86 s after A0); third torpedo misses astern; its aircraft is shot down', look: bb.id },
      { t: tHangar, what: '60 kg bombs on the hangar', look: 'demo_field' },
      { t: tKill, what: 'A6M shoots down the P-36 (spin)', look: 'demo_p36' },
      { t: at(175), what: 'B-17 lands on the field', look: 'demo_b17' },
      { t: order[0].t, what: 'first recovery aboard demo_cv (then every 50 s)', look: 'demo_cv' },
    ].sort((a, b) => a.t - b.t).map((e) => ({ ...e, clock: c(e.t) })),
  };
  return plan;
}
