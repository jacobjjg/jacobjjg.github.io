// Carrier deck operations of the Kido Butai, shared by both attack waves, and the two cruiser scout planes.
//
//   import * as fleetops from './fleetops.js';        (or plan.fleetops once this builder has run)
//   fleetops.deckInfo(kit, 'akagi')                    -> { E, deck: { y, xMin, xMax, zMin, zMax }, spots: [[x, y, z, hdg] ...] }   index 0 = aftmost
//   fleetops.spotDeck(kit, 'akagi', specs)             -> [{ spec, spot: [x, y, z], heading, order }]    specs in TAKE-OFF order (first off stands furthest forward)
//   fleetops.launchSequence(kit, 'akagi', items, o)    -> [{ b, tRelease, spot }]    items: [{ b: FlightBuilder, gap?: s }] in take-off order
//         o: tStart (brakes off of the first aircraft), interval (s | { a6m, d3a, b5n, torpedo ... } by load or type), from (time the deck park exists),
//            warmup (s before release at which engines start), wod (m/s wind over deck at the launch position), turn (deg clearing turn; default a left turn)
//   fleetops.recover(kit, 'akagi', builders, o)        -> [{ b, tTouchdown }]   builders airborne, in landing order; queues behind earlier recoveries of the same ship
//         o: tFirst (earliest touchdown), interval (s between traps, default 45), strikeBelow (s on deck forward before the aircraft is struck below, default 240)
//   fleetops.queueOf(plan, 'akagi')                    -> time of the last touchdown booked so far (so that the second wave lands after the first)
//
// The deck park, the take-off run and the recovery are flown by the flight kit (onDeck / carrierTakeoff / carrierLanding): this
// module only decides who stands where and who goes when.  Deterministic; renderer-free.
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { hashString } from '../../core/math.js';
import { entityPoint, entityHeading, AttachSeg } from './flightkit_flight.js';
import { hdgX, hdgZ, mod360, KnotPath } from './flightkit_path.js';

export const CARRIERS = ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'];

// Flight-deck dimensions used when the ship model's anchors are not available (node checks): the same numbers as
// src/systems/ships/classes/ijn.js CV_DATA (L = hull length, fdL / fdW = deck length / width, fdFwd = deck start as a fraction of L from the bow).
const CV = {
  akagi: { L: 260.67, fdL: 249.2, fdW: 30.5, fdY: 20.2, fdFwd: 0.035, pitch: 5.6 },
  kaga: { L: 247.65, fdL: 248.6, fdW: 30.5, fdY: 21.2, fdFwd: 0.03, pitch: 5.6 },
  soryu: { L: 227.5, fdL: 216.9, fdW: 26.0, fdY: 12.8, fdFwd: 0.035, pitch: 5.3 },
  hiryu: { L: 227.35, fdL: 216.9, fdW: 27.0, fdY: 12.9, fdFwd: 0.035, pitch: 5.3 },
  shokaku: { L: 257.5, fdL: 242.2, fdW: 29.0, fdY: 14.2, fdFwd: 0.04, pitch: 5.6 },
  zuikaku: { L: 257.5, fdL: 242.2, fdW: 29.0, fdY: 14.2, fdFwd: 0.04, pitch: 5.6 },
};
/** Same pattern as the ships kit's carrierDeckSpots: rows of two alternating with one on the centreline, index 0 = aftmost. */
function deckSpots(fd, pitch0 = 5.6, min = 41) {
  const hw = (fd.xMax - fd.xMin) / 2, len = fd.zMax - fd.zMin, zAft = fd.zMax - 8.5, zFwd = fd.zMin + len / 3;
  let rows = Math.ceil(min / 1.5);
  const pitch = Math.min(pitch0, (zAft - zFwd) / (rows - 1));
  rows = Math.floor((zAft - zFwd) / pitch + 1e-6) + 1;
  const xo = Math.min(7.75, hw - 5.6), out = [];
  for (let r = 0; r < rows; r++) { const z = zAft - r * pitch; for (const x of (r % 2 === 0 ? [xo, -xo] : [0])) out.push([+x.toFixed(2), fd.y, +z.toFixed(2), 0]); }
  return out;
}

/** Flight deck and parking spots of a carrier (model space). Uses the model's anchors when the ships system built them. */
export function deckInfo(kit, carrier) {
  const E = kit.entity(carrier), a = E.anchors || {};
  if (a.flightDeck && a.deckSpots && a.deckSpots.length) return { E, deck: a.flightDeck, spots: a.deckSpots };
  const d = CV[E.id];
  if (d) {
    const z0 = -d.L / 2 + d.fdFwd * d.L, deck = { y: d.fdY, xMin: -d.fdW / 2, xMax: d.fdW / 2, zMin: z0 + 4, zMax: z0 + d.fdL - 8 };
    // node: the fleet's dimension-based fallback anchors know no flight deck - give the kit the same rectangle the model has
    if (a.fallback || !a.decks || !a.decks.length) { E.anchors = { ...a, decks: [deck], flightDeckFallback: true }; }
    return { E, deck, spots: deckSpots(deck, d.pitch) };
  }
  const deck = kit.deckOf(E);
  return { E, deck, spots: deckSpots(deck) };
}

/**
 * Range a deck load aft in take-off order.
 * @param {Array} specs  anything (flight metas, builders ...), index 0 takes off first
 * @returns {Array<{spec, spot:number[], heading:number, order:number}>}
 */
export function spotDeck(kit, carrier, specs) {
  const { E, deck, spots } = deckInfo(kit, carrier), n = specs.length;
  if (n > spots.length) kit.plan.problems.push({ severity: 'warning', code: 'deck_full', id: E.id, t: null, msg: `${n} aircraft for ${spots.length} deck spots on ${E.id}: the last ones share spots` });
  return specs.map((spec, i) => { const s = spots[Math.max(0, Math.min(spots.length - 1, n - 1 - i))]; return { spec, spot: [s[0], deck.y, s[2]], heading: s[3] || 0, order: i }; });
}

const DEFAULT_INTERVAL = { a6m: 12, d3a: 21, b5n: 25, bomb800: 25, torpedo: 27 };
/**
 * Spot a deck load and launch it: every builder is placed on its spot (onDeck) and released in turn (carrierTakeoff).
 * Afterwards each builder is airborne at the end of its climb-out, ready for a join / route.
 * @param {Array<{b:object, gap?:number}>} items   FlightBuilders in take-off order (gap: seconds after the previous release)
 * @param {object} o  tStart, interval, from, warmup, wod, turn - see the head of this file
 */
export function launchSequence(kit, carrier, items, o = {}) {
  const placed = spotDeck(kit, carrier, items), E = kit.entity(carrier);
  const iv = (b) => { const I = o.interval; if (typeof I === 'number') return I; const m = { ...DEFAULT_INTERVAL, ...(I || {}) }; return m[b.load] != null ? m[b.load] : (m[b.type] != null ? m[b.type] : 22); };
  const tStart = T(o.tStart), from = T(o.from != null ? o.from : tStart - 1800), out = [];
  let t = tStart;
  placed.forEach((p, i) => {
    const b = p.spec.b, hs = hashString(b.id);
    if (p.spec.abort) {      // ranged with the deck load but never released (engine trouble): stays on its spot, engine run up and cut
      b.onDeck(E, p.spot, { from, heading: p.heading, warmup: 900 });
      out.push({ b, tRelease: null, spot: p.spot, abort: true });
      return;
    }
    if (i > 0) t += (p.spec.gap != null ? p.spec.gap : iv(b)) * (0.92 + 0.16 * ((hs & 255) / 255));   // the deck crews are not a metronome
    const warm = (o.warmup != null ? o.warmup : 960) + (hs >> 8) % 240;
    b.onDeck(E, p.spot, { from, heading: p.heading, warmup: Math.min(warm, t - from - 5) });
    b.carrierTakeoff(E, t, { wod: o.wod, turn: o.turn != null ? o.turn : -(14 + (hs >> 4) % 10), turnAfter: 5 + (hs >> 12) % 3, lineUp: 0 });
    out.push({ b, tRelease: t, spot: p.spot });
  });
  return out;
}

function state(plan) { return plan._fleetops || (plan._fleetops = { queue: {}, park: {}, booked: {} }); }
const book = (st, id, t) => { (st.booked[id] || (st.booked[id] = [])).push(t); };
/** Time of the last touchdown booked on a carrier so far (-Infinity when none). */
export function queueOf(plan, carrier) { const q = state(plan).queue[carrier]; return q != null ? q : -Infinity; }

/**
 * Recover airborne aircraft aboard: left-hand pattern, trap, taxi forward, struck below.  Builders land in the order
 * given, never closer than `interval` to the previous trap on that deck (whoever booked it); an aircraft that arrives
 * before its turn holds (the kit inserts the orbits).
 */
export function recover(kit, carrier, builders, o = {}) {
  const { E, deck } = deckInfo(kit, carrier), st = state(kit.plan), interval = o.interval || 45, out = [];
  let last = st.queue[E.id] != null ? st.queue[E.id] : -Infinity;
  const tFirst = o.tFirst != null ? T(o.tFirst) : -Infinity;
  for (const b of builders) {
    if (!b.c || b.c.on !== 'air') continue;
    const earliest = b.earliestCarrierLanding(E);
    const tTd = Math.max(earliest, last + interval, tFirst);
    last = tTd; book(st, E.id, tTd);
    const k = (st.park[E.id] = ((st.park[E.id] != null ? st.park[E.id] : -1) + 1) % 8);
    const spot = [(k % 2 ? 1 : -1) * 6.2, deck.y, deck.zMin + 13 + Math.floor(k / 2) * 12.5];
    b.carrierLanding(E, tTd, { spot, until: tTd + (o.strikeBelow || 240) + 12 * (k % 3) });
    out.push({ b, tTouchdown: tTd, waited: tTd - earliest });
  }
  st.queue[E.id] = last;
  return out;
}

/** Book the next free trap on a deck without flying it yet (an aircraft whose way home is decided later): returns the touchdown time. */
export function reserve(kit, carrier, o = {}) {
  const { E } = deckInfo(kit, carrier), st = state(kit.plan), interval = o.interval || 45;
  const last = st.queue[E.id] != null ? st.queue[E.id] : -Infinity;
  const t = Math.max(last + interval, o.tFirst != null ? T(o.tFirst) : -Infinity);
  st.queue[E.id] = t; book(st, E.id, t);
  return t;
}
/** Fly a recovery booked with reserve(): touchdown at the reserved time (later only if the aircraft cannot be there). */
export function recoverAt(kit, carrier, b, tReserved, o = {}) {
  const { E, deck } = deckInfo(kit, carrier), st = state(kit.plan);
  if (!b.c || b.c.on !== 'air') return null;
  const earliest = b.earliestCarrierLanding(E), interval = o.interval || 45, bk = st.booked[E.id] || (st.booked[E.id] = []);
  const i0 = bk.indexOf(tReserved); if (i0 >= 0) bk.splice(i0, 1);
  // its own reserved trap when it can make it, else the first gap of a full interval after it gets there
  let tTd = Math.max(earliest, tReserved);
  for (let guard = 0; guard < 200; guard++) { const clash = bk.find((q) => Math.abs(q - tTd) < interval - 1e-6); if (clash == null) break; tTd = clash + interval; }
  bk.push(tTd);
  const k = (st.park[E.id] = ((st.park[E.id] != null ? st.park[E.id] : -1) + 1) % 8);
  const spot = [(k % 2 ? 1 : -1) * 6.2, deck.y, deck.zMin + 13 + Math.floor(k / 2) * 12.5];
  b.carrierLanding(E, tTd, { spot, until: tTd + (o.strikeBelow || 240) + 12 * (k % 3) });
  if (tTd > (st.queue[E.id] != null ? st.queue[E.id] : -Infinity)) st.queue[E.id] = tTd;
  return { b, tTouchdown: tTd, waited: tTd - earliest, late: tTd - tReserved };
}

// ---------------------------------------------------------------------------------------------------------------------
// The two reconnaissance seaplanes (research/kido_butai.json scoutPlanes): catapulted at 05:30, Chikuma's to Pearl
// Harbor, Tone's to Lahaina Roads.  Routes are the dossier's dead-reckoned schematics ("confidence": low).
// ---------------------------------------------------------------------------------------------------------------------
const SCOUTS = [
  { id: 'scout_chikuma', ship: 'chikuma', tail: 'JII-1', name: "E13A1 'Jake' JII-1, Chikuma - scout to Pearl Harbor", tLaunch: '05:30:00',
    route: [{ t: '06:30', lat: 23.25, lon: -158.02, alt: 3000 }, { t: '07:15', lat: 21.75, lon: -157.98, alt: 3500 }, { lat: 21.44, lon: -157.95, alt: 3500 }],
    observe: { lat: 21.365, lon: -157.96, radius: 6500, until: '08:03:00' }, then: [{ t: '08:15', lat: 21.0, lon: -158.1, alt: 3000 }],
    reports: [{ t: '07:35', text: 'Enemy fleet at anchor in Pearl Harbor: nine battleships, one heavy cruiser, six light cruisers.' }, { t: '07:38', text: 'Wind direction 080 degrees, speed 14 metres per second; cloud over the enemy fleet at 1,700 metres, amount 7.' }],
    back: [{ lat: 21.0, lon: -158.75, alt: 3000 }, { lat: 22.4, lon: -158.6, alt: 2500 }], tLand: '10:42' },
  { id: 'scout_tone', ship: 'tone', tail: 'JI-1', name: "E13A1 'Jake' JI-1, Tone - scout to Lahaina Roads", tLaunch: '05:30:20',
    route: [{ t: '06:30', lat: 23.28, lon: -157.4, alt: 3000 }, { t: '07:00', lat: 22.17, lon: -157.07, alt: 3000 }, { t: '07:35', lat: 20.95, lon: -156.72, alt: 3000 }],
    observe: { lat: 20.92, lon: -156.7, radius: 5000, until: '07:46:00' }, then: [{ t: '08:15', lat: 20.6, lon: -157.5, alt: 3000 }],
    reports: [{ t: '07:35', text: 'The enemy fleet is not in Lahaina anchorage.' }],
    back: [{ lat: 21.2, lon: -158.75, alt: 3000 }, { lat: 22.5, lon: -158.5, alt: 2500 }], tLand: '10:50' },
];
function buildScouts(app, plan, kit) {
  if (!SCOUTS.every((s) => kit.hasEntity(s.ship))) return 0;
  plan.addGroup({ id: 'scouts', name: 'Reconnaissance seaplanes of Tone and Chikuma', side: 'jp', wave: 0, role: 'scout', unit: 'cruiser_division_8', leaderId: SCOUTS[0].id, info: { basis: 'research/kido_butai.json scoutPlanes (routes are dead-reckoned schematics)', confidence: 'low' } });
  for (const s of SCOUTS) {
    const E = kit.entity(s.ship), deck = kit.deckOf(E), tL = T(s.tLaunch);
    const b = kit.flight({ id: s.id, type: 'e13a', side: 'jp', role: 'scout', tail: s.tail, name: s.name, unit: s.ship, group: 'scouts', wave: 0, info: { basis: 'research/kido_butai.json scoutPlanes', confidence: 'low', reports: s.reports } });
    // on the starboard catapult abaft the mainmast, then shot off to starboard into the dark
    const spot = [5.2, deck.y + 2.6, E.length * 0.17];
    b.onDeck(E, spot, { from: tL - 1500, heading: 68, warmup: 600 });
    b.c.deckSeg.t1 = tL;
    // the catapult stroke, flown in the ship's frame: 19 m at about 4 g to 38 m/s
    const ux = Math.sin(68 * Math.PI / 180), uz = -Math.cos(68 * Math.PI / 180), acc = (38 * 38) / (2 * 19), y = spot[1] + b.P.cgHeight, lk = new KnotPath(10);
    for (let i = 0; i <= 8; i++) { const tau = i / 8, d = 0.5 * acc * tau * tau; lk.push(tL + tau, spot[0] + ux * d, y, spot[2] + uz * d, ux * acc * tau, 0, uz * acc * tau); }
    b._addSeg(new AttachSeg(E, { t0: tL, t1: tL + 1, local: lk, frame: 'rigid', heading: 68, pitch: 2 }), 'air');
    b.f._phase.set(tL, 'takeoff');
    b.f._throttle.ramp(tL - 20, tL - 3, 1.0);
    b.event('catapult', { ship: E.id }, tL);
    const hw = mod360(entityHeading(E, tL) + 68), p = entityPoint(E, tL + 1, [spot[0] + ux * 19, y, spot[2] + uz * 19], new THREE.Vector3());
    b.goto([p.x + hdgX(hw) * 1500, 70, p.z + hdgZ(hw) * 1500], { alt: 70, speed: 46 });
    b.phase('cruise');
    b.route(s.route.map((w) => ({ ...w })), {});
    // over the objective the dossier's two timed points are closer together than the aircraft can fly slowly: it circles (interpolated)
    { const o = kit.pt(s.observe); b.orbit({ center: [o.x, o.z], radius: s.observe.radius, alt: b.c.y, until: T(s.observe.until), dir: 'left' }); b.route(s.then.map((w) => ({ ...w })), {}); }
    for (const r of s.reports) b.event('radio_report', { text: r.text }, T(r.t));
    // return west of Oahu (clear of the returning strike), alight beside the ship and be hoisted in
    const V = 62, pts = s.back.map((w) => kit.pt(w));
    let tTd = T(s.tLand), th = null;
    for (let k = 0; k < 3; k++) {       // the ship moves while the aircraft flies home: settle the alighting point and time together
      const sp = E.getPosition(tTd, new THREE.Vector3()), h = entityHeading(E, tTd);
      th = [sp.x - hdgX(h + 90) * 260 - hdgX(h) * 350, sp.z - hdgZ(h + 90) * 260 - hdgZ(h) * 350];
      const chain = [{ x: b.c.x, z: b.c.z }, ...pts, { x: th[0] - hdgX(70) * 9000, z: th[1] - hdgZ(70) * 9000 }, { x: th[0], z: th[1] }];
      let d = 0; for (let i = 1; i < chain.length; i++) d += Math.hypot(chain[i].x - chain[i - 1].x, chain[i].z - chain[i - 1].z);
      tTd = Math.max(T(s.tLand), b.t + d / V + 150);
    }
    b.route([...s.back, { x: th[0] - hdgX(70) * 9000, z: th[1] - hdgZ(70) * 9000, alt: 500 }], { phase: 'egress', speed: V });
    b.runwayLanding({ threshold: th, heading: 70, tTouchdown: tTd, exitSpeed: 0 });
    b.f.fate = { t: tTd, kind: 'landed', pos: [th[0], 0, th[1]], ship: E.id };
    b.build({ until: tTd + 420 });
  }
  return SCOUTS.length;
}

/** Builder entry (run before the waves): publishes the helper API on the plan and flies the two scouts. */
export async function build(app, plan, kit) {
  plan.fleetops = { CARRIERS, deckInfo: (c) => deckInfo(kit, c), spotDeck: (c, specs) => spotDeck(kit, c, specs), launchSequence: (c, items, o) => launchSequence(kit, c, items, o), recover: (c, builders, o) => recover(kit, c, builders, o), queueOf: (c) => queueOf(plan, c) };
  try { buildScouts(app, plan, kit); } catch (e) { plan.problems.push({ severity: 'error', code: 'scouts', id: 'scouts', t: null, msg: `scout planes failed: ${e.message}` }); }
  return plan;
}
