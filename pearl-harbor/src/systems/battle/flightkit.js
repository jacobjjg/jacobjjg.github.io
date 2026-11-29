// Flight kit: FlightBuilder composes one aircraft's sortie from manoeuvres and produces a Flight whose
// getPosition / getVelocity / getQuaternion / state are pure functions of sim time (ARCHITECTURE sections 3, 7).
//
//   const kit = createKit(app, plan);
//   const lead = kit.flight({ id: 'w1_torp_akagi_01', type: 'b5n', load: 'torpedo', group: 'w1_torp_akagi', unit: 'akagi', wave: 1, role: 'torpedo', tail: 'AI-311' })
//     .onDeck('akagi', [0, 21, 95], { from: T('05:40') })
//     .carrierTakeoff('akagi', T('06:08:20'))
//     .orbit({ center: ..., radius: 2500, alt: 500, until: T('06:20'), exitHeading: 180 })
//     .route([{ lat: 23.594, lon: -157.93, alt: 2800, t: '07:02' }, ...])
//     .torpedoRun({ target: 'west_virginia', aim: [-16, -4, 10], bearing: 310, tRelease: T('07:57:10') })
//     .route([...]).carrierLanding('akagi', T('10:12'))
//     .build();
//
// This file holds the builder core (cursor, connectors, routes, orbits, formation flying, deck / runway
// operations).  Attack manoeuvres live in flightkit_attack.js and install themselves on the prototype.
// Renderer-free: three (maths), core helpers, sibling modules.
import * as THREE from 'three';
import * as geo from '../../core/geo.js';
import { T } from '../../core/timeutil.js';
import { Track, hashString } from '../../core/math.js';
import {
  KnotPath, Curve1D, Planar, speedProfile, profileDuration, monotoneCurve, turnToPoint, dubins, sampleKnots, integrate,
  DEG, G, mod360, dAng, hdgX, hdgZ, bearing, clamp, smooth,
} from './flightkit_path.js';
import {
  Flight, PathSeg, AttachSeg, FollowSeg, TrailSeg, LinTrack,
  entityHeading, entityQuat, entityPoint, entityPointLevel, entityVelocity, entityLocal,
} from './flightkit_flight.js';
import * as perf from './perf.js';
import * as ordnance from './ordnance.js';
import * as formations from './formations.js';
import { installAttack } from './flightkit_attack.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _jp = new THREE.Vector3();
const KT = geo.KT;

// =============================================================================================================
// Kit: shared context of one plan build (app, plan, wind, terrain access, point / entity resolution)
// =============================================================================================================
export class FlightKit {
  /**
   * @param {object} app   app or node app (geo, height, registry)
   * @param {object} plan  BattlePlan
   * @param {object} [o]   wind: THREE.Vector3 (m/s, direction the air moves toward; constant for the whole plan)
   */
  constructor(app, plan, o = {}) {
    this.app = app;
    this.plan = plan;
    this.geo = geo; this.T = T; this.perf = perf; this.ordnance = ordnance; this.formations = formations;
    this.THREE = THREE;
    this.KT = KT; this.NMI = geo.NMI; this.FT = geo.FT;
    this.FlightBuilder = FlightBuilder;
    this.Track = Track;
    // one fixed wind for the plan (stateless rule): the north-east trade of that morning, about 10 kn
    this.wind = o.wind || (plan && plan.wind) || new THREE.Vector3(-4.3, 0, 2.5);
    if (plan && !plan.wind) plan.wind = this.wind;
    this.h = app && app.height ? app.height : null;
  }
  /** Start a new flight.  meta: id, type, side, name, unit, group, wave, role, leader, tail, crew, load, info. */
  flight(meta) { return new FlightBuilder(this, meta); }
  /** Land elevation or sea level, whichever is higher (m). */
  ground(x, z) { return this.h ? Math.max(0, this.h.at(x, z)) : 0; }
  /** Raw terrain / sea-bed height (negative under water). */
  floor(x, z) { return this.h ? this.h.at(x, z) : -600; }
  isWater(x, z) { return this.h ? this.h.isWater(x, z) : true; }
  /** Resolve an entity id (or pass an entity through). Throws when missing so that typos surface at build time. */
  entity(e) {
    if (e && typeof e === 'object') return e;
    const r = this.app.registry.get(e);
    if (!r) throw new Error(`[battle] unknown entity "${e}"`);
    return r;
  }
  hasEntity(id) { return !!this.app.registry.get(id); }
  /**
   * Normalise a point: THREE.Vector3 | [x, y, z] | [x, z] | { x, z, y|alt } | { lat, lon, alt } -> { x, z, y }.
   * y is undefined when the source gave no altitude.
   */
  pt(s) {
    if (s == null) throw new Error('[battle] point is null');
    if (s.isVector3) return { x: s.x, y: s.y, z: s.z };
    if (Array.isArray(s)) return s.length >= 3 ? { x: s[0], y: s[1], z: s[2] } : { x: s[0], y: undefined, z: s[1] };
    if (s.lat != null) {
      const w = geo.toWorld(s.lat, s.lon, 0, _p);
      return { x: w.x, z: w.z, y: s.alt != null ? s.alt : s.altM != null ? s.altM : s.y };
    }
    return { x: s.x, z: s.z, y: s.alt != null ? s.alt : s.y };
  }
  /** Waypoint: a point plus optional t (number or 'HH:MM:SS'), speed (m/s), flyOver. */
  wp(s) {
    const p = this.pt(s);
    if (!Array.isArray(s) && !s.isVector3) {
      if (s.t != null) p.t = T(s.t);
      if (s.speed != null) p.speed = s.speed;
      if (s.flyOver) p.flyOver = true;
    }
    return p;
  }
  /** World point of a target at time t: { target: entity|id, aim: [x,y,z] model space } or a world point spec. */
  targetPoint(target, aim, t) {
    if (target) {
      const e = this.entity(target);
      if (aim) return entityPoint(e, t, aim, new THREE.Vector3());
      return e.getPosition(t, new THREE.Vector3());
    }
    const p = this.pt(aim);
    return new THREE.Vector3(p.x, p.y != null ? p.y : this.ground(p.x, p.z), p.z);
  }
  /** Flight deck rectangle of a carrier entity in model space: { y, xMin, xMax, zMin (bow end), zMax (stern end) }. */
  deckOf(e) {
    // r5: a carrier's model publishes its flight deck (anchors.flightDeck, the same rectangle as fleetops' CV fallback in node); the
    // largest of anchors.decks is another deck of the model, and the browser landed Akagi's aircraft forward of the island on it
    if (e.anchors && e.anchors.flightDeck && !e.anchors.flightDeckFallback) return e.anchors.flightDeck;
    const d = e.anchors && e.anchors.decks && e.anchors.decks.length ? e.anchors.decks.reduce((a, b) => ((b.zMax - b.zMin) * (b.xMax - b.xMin) > (a.zMax - a.zMin) * (a.xMax - a.xMin) ? b : a)) : null;
    if (d) return d;
    const L = e.length || 200, B = e.beam || 24;
    return { y: 0, xMin: -B / 2, xMax: B / 2, zMin: -L / 2, zMax: L / 2 };
  }
  /**
   * A gun round fired by a ship (or from a fixed point): adds the Ordnance and its shell_splash Impact to the plan.
   * @param {object} o  by (entity id), t, from: [x,y,z] muzzle in the firer's model space (or p0: world point),
   *                    at: world point spec, or target + aim (model space of the target), caliber ('4in' | '5in' | '3in'), result ('hit' | 'miss'), note, id
   */
  shell(o) {
    const t = T(o.t), E = o.by ? this.entity(o.by) : null;
    const p0 = o.p0 ? this.pt(o.p0) : entityPoint(E, t, o.from || [0, 8, 0], new THREE.Vector3());
    // time of flight is short: aim at where the target is when the round arrives (two passes)
    let p1 = this.targetPoint(o.target, o.target ? o.aim : o.at, t);
    const tof = Math.hypot(p1.x - p0.x, p1.z - p0.z) / 800;
    if (o.target) p1 = this.targetPoint(o.target, o.aim, t + tof);
    const id = o.id || this.plan.nextId(`${o.by || 'gun'}_shell`);
    const made = ordnance.makeShell({ id, by: o.by || null, t0: t, p0: [p0.x, p0.y, p0.z], p1: [p1.x, p1.y, p1.z], caliber: o.caliber, targetId: o.target ? this.entity(o.target).id : (o.targetId || null), result: o.result || 'miss', surface: o.surface, size: o.size, note: o.note });
    this.plan.addOrdnance(made.ordnance);
    made.impactRec = this.plan.addImpact({ ...made.impact, ...(o.impactId ? { id: o.impactId } : {}), by: o.by || null, local: o.target && made.impact.surface === 'ship' ? (o.aim || null) : null });   // r5: impactId (optional) names the impact instead of taking the next imp_NNNN
    return made;
  }
  /**
   * A depth charge rolled from a ship's stern rack or thrown by a K-gun: adds the Ordnance and its depth_charge Impact.
   * @param {object} o  by (ship entity id), t, from: [x,y,z] rack position in model space (default the stern),
   *                    throw: { bearing (deg relative to the bow, e.g. 90 = to starboard), speed (m/s, default 22), up (m/s, default 9) } for a K-gun,
   *                    depth (m, default 30), targetId, result, note, id
   */
  depthCharge(o) {
    const t = T(o.t), E = this.entity(o.by);
    const L = E.length || 100;
    const p0 = entityPoint(E, t, o.from || [0, 2.5, L / 2 - 1], new THREE.Vector3());
    const v = entityVelocity(E, t, new THREE.Vector3());
    if (o.throw) {
      const h = entityHeading(E, t) + (o.throw.bearing || 90), sp = o.throw.speed || 22;
      v.x += hdgX(h) * sp; v.z += hdgZ(h) * sp; v.y += o.throw.up != null ? o.throw.up : 9;
    }
    const id = o.id || this.plan.nextId(`${E.id}_dc`);
    const made = ordnance.makeDepthCharge({ id, by: E.id, t0: t, p0: [p0.x, p0.y, p0.z], v0: [v.x, v.y, v.z], depth: o.depth, floor: this.h ? (x, z) => this.floor(x, z) : undefined, targetId: o.targetId, result: o.result, note: o.note, size: o.size });
    this.plan.addOrdnance(made.ordnance);
    made.impactRec = this.plan.addImpact({ ...made.impact, by: E.id });
    return made;
  }
  entityHeading(e, t) { return entityHeading(this.entity(e), t); }
  entityPoint(e, t, local, out) { return entityPoint(this.entity(e), t, local, out); }
  entityLocal(e, t, world, out) { return entityLocal(this.entity(e), t, world, out); }
  entityVelocity(e, t, out) { return entityVelocity(this.entity(e), t, out); }
}

/** kit = createKit(app, plan): what the wave / US / ground builders receive. */
export function createKit(app, plan, o) { return new FlightKit(app, plan, o); }

// =============================================================================================================
// FlightBuilder
// =============================================================================================================
export class FlightBuilder {
  constructor(kit, meta) {
    if (!meta || !meta.id || !meta.type) throw new Error('[battle] flight needs an id and a type');
    this.kit = kit;
    this.plan = kit.plan;
    this.f = new Flight({ ...meta, wind: kit.wind });
    this.P = this.f.perf;
    this.type = meta.type;
    this.load = meta.load || null;
    this.f.vStallNow = perf.stallSpeed(this.type, this.load);
    this.kp = null;        // open KnotPath being appended to
    this.seg = null;       // its PathSeg
    this.c = null;         // cursor: { t, x, y, z, hdg, v (horizontal m/s), vs, on: 'air' | 'ground' | 'deck', entity, spot }
    this.done = false;
  }

  // ---- bookkeeping ----------------------------------------------------------------------------------------
  get t() { return this.c ? this.c.t : NaN; }
  get id() { return this.f.id; }
  /** Current cursor (end state of what has been built so far): { t, x, y, z, hdg, v, vs, on }. */
  cursor() { return { ...this.c }; }
  _problem(severity, code, msg) {
    const p = { severity, code, id: this.f.id, t: this.c ? this.c.t : null, msg };
    this.f.notes.push(p);
    if (this.plan && this.plan.problems) this.plan.problems.push(p);
    return this;
  }
  /** Record a manoeuvre summary on the flight (flight.log) for proofs, debugging and other systems' cues. */
  _log(type, data) { this.f.log.push({ type, ...data }); return this; }
  _note(msg) { this.f.notes.push({ severity: 'info', code: 'note', id: this.f.id, t: this.c ? this.c.t : null, msg }); return this; }
  _event(t, type, data) { this.f.events.push({ t, type, ...(data || {}) }); return this; }
  /** Add a custom event to flight.events (for audio / director cues). */
  event(type, data, t = this.c.t) { return this._event(T(t), type, data); }
  /** Set state(t).phase from time t on. */
  phase(name, t = this.c.t) { this.f._phase.set(T(t), name); return this; }
  /** Change the carried load from time t on (null = empty). */
  setLoad(load, t = this.c.t) {
    this.f._load.set(T(t), load); this.load = load;
    this.f.vStallNow = perf.stallSpeed(this.type, load);
    return this;
  }
  /** Gear position keyframe: 1 = down, 0 = up, moving over the type's gear time starting at t. */
  gear(down, t = this.c.t) {
    if (this.P.gear !== 'retract') return this;
    this.f._gear.ramp(T(t), T(t) + this.P.gearTime, down ? 1 : 0);
    return this;
  }
  /** Smoke / fire from battle damage without (yet) losing the aircraft. */
  damage({ t = this.c.t, smoke = 0.5, fire = 0, ramp = 2 } = {}) {
    t = T(t);
    this.f._smoke.ramp(t, t + ramp, smoke);
    this.f._fire.ramp(t, t + ramp, fire);
    return this._event(t, 'damage', { smoke, fire });
  }
  /** Gun-fire window: state(t).firing is true in [t0, t1]. */
  gunFire(t0, t1, data) { t0 = T(t0); t1 = T(t1); this.f._firing.add(t0, t1); return this._event(t0, 'gunfire', { t1, ...(data || {}) }); }
  /** Declare a stretch where flight close to the surface is intended (for the clearance checker). */
  low(t0, t1, min = 3) { this.f.lowWindows.push({ t0, t1, min }); return this; }

  _setCursorFromSeg(seg, on, extra) {
    const t = seg.t1;
    seg.position(t, _p);
    const px = _p.x, py = _p.y, pz = _p.z;
    seg.velocity(t - 1e-3, _v);
    const sp = Math.hypot(_v.x, _v.z);
    const prevH = this.c ? this.c.hdg : 0;
    this.c = { t, x: px, y: py, z: pz, hdg: sp > 0.5 ? geo.vecToHeading(_v.x, _v.z) : prevH, v: sp, vs: _v.y, on, ...(extra || {}) };
  }
  /** Keep flight.t0 / t1 current while building, so that a partly built leader can already be followed. */
  _sync() {
    const S = this.f.segs;
    if (S.length) { this.f.t0 = S[0].t0; this.f.t1 = S[S.length - 1].t1; this.f._si = 0; this.f._frame.t = NaN; }
  }
  _addSeg(seg, on, extra) {
    if (this.f.segs.length) {
      const last = this.f.segs[this.f.segs.length - 1];
      if (Math.abs(last.t1 - seg.t0) > 1e-4) this._problem('error', 'gap', `segment starts at ${seg.t0.toFixed(2)} but the previous one ends at ${last.t1.toFixed(2)}`);
    }
    this.kp = null; this.seg = null;
    this.f.segs.push(seg);
    this._sync();
    this._setCursorFromSeg(seg, on, extra);
    return seg;
  }
  /** Open (or continue) a world-space knot path of the given mode at the cursor. */
  _open(mode = 'air', o = {}) {
    if (this.kp && this.seg.mode === mode && !o.fresh) return this.kp;
    const c = this.c;
    const kp = new KnotPath(64);
    const seg = new PathSeg(kp, { mode, ...o });
    if (this.f.segs.length) seg.blendIn = o.blendIn != null ? o.blendIn : 0.6;
    this.f.segs.push(seg);
    this.kp = kp; this.seg = seg;
    if (c) kp.push(c.t, c.x, c.y, c.z, c.v * hdgX(c.hdg), c.vs, c.v * hdgZ(c.hdg));
    if (mode === 'ground') {
      seg.heading = o.heading || new LinTrack(c ? c.hdg : 0);
      seg.pitch = o.pitch || new LinTrack(this.P.groundPitch);
      this._gh = c ? c.hdg : 0;
      if (c) { seg.heading.key(c.t, this._gh); }
    }
    return kp;
  }
  _knots(knots, on = 'air') {
    const kp = this.kp;
    for (const k of knots) kp.push(k[0], k[1], k[2], k[3], k[4], k[5], k[6]);
    this._cursorFromKnot(on);
  }
  _cursorFromKnot(on = 'air') {
    const kp = this.kp, i = kp.n - 1;
    const vx = kp.v[3 * i], vy = kp.v[3 * i + 1], vz = kp.v[3 * i + 2], sp = Math.hypot(vx, vz);
    this.c = { t: kp.t[i], x: kp.p[3 * i], y: kp.p[3 * i + 1], z: kp.p[3 * i + 2], hdg: sp > 0.5 ? geo.vecToHeading(vx, vz) : (this.c ? this.c.hdg : 0), v: sp, vs: vy, on };
    this._sync();
  }
  /** Position / velocity of the partly built flight at a time already covered (used by dropOrdnance etc.). */
  _stateAt(t) {
    const S = this.f.segs;
    for (let i = S.length - 1; i >= 0; i--) {
      if (t >= S[i].t0 - 1e-6 && t <= S[i].t1 + 1e-6) {
        const p = S[i].position(t, new THREE.Vector3()), v = S[i].velocity(t, new THREE.Vector3());
        return { p, v };
      }
    }
    return null;
  }

  // ---- speeds -----------------------------------------------------------------------------------------------
  vMin() { return perf.minSpeed(this.type, this.load); }
  vMax(alt = this.c ? this.c.y : 0) { return perf.maxSpeed(this.type, this.load, alt); }
  vCruise() { return perf.cruiseSpeed(this.type, this.load); }

  // =========================================================================================================
  // Starting states
  // =========================================================================================================
  /**
   * Begin airborne.  @param {object} o  t, pos (point spec) or lat/lon/alt, heading (deg), speed (m/s; default cruise), vs (m/s), phase
   */
  startAt(o) {
    const p = this.kit.pt(o.pos || o), t = T(o.t);
    const v = o.speed != null ? o.speed : this.vCruise();
    this.c = { t, x: p.x, y: p.y != null ? p.y : (o.alt != null ? o.alt : 1000), z: p.z, hdg: mod360(o.heading || 0), v, vs: o.vs || 0, on: 'air' };
    this._open('air', { fresh: true });
    this.f._phase.set(t, o.phase || 'cruise');
    this.f._gear.key(t, this.P.gear === 'retract' ? 0 : 1);
    this.f._throttle.key(t, 0.65);
    return this;
  }
  /**
   * Begin parked on the ground (wheels on the terrain).  @param {object} o  t (from when the aircraft exists), pos, heading
   */
  onGround(o) {
    const p = this.kit.pt(o.pos || o), t = T(o.t);
    const y = this.kit.ground(p.x, p.z) + this.P.cgHeight;
    this.c = { t, x: p.x, y, z: p.z, hdg: mod360(o.heading || 0), v: 0, vs: 0, on: 'ground' };
    this._open('ground', { fresh: true });
    this.f._phase.set(t, 'deck');
    this.f._gear.key(t, 1);
    this.f._throttle.key(t, o.engine ? 0.15 : 0);
    return this;
  }
  /**
   * Begin (or continue) spotted on a ship's deck, rigidly attached until released by carrierTakeoff().
   * @param {string|object} ship   carrier entity or id
   * @param {number[]} spot        [x, y, z] or [x, z] in ship model space: where the wheels stand on the deck (y defaults to the deck height)
   * @param {object} [o]           from: time the aircraft appears on deck; heading: deg relative to the bow (0 = facing forward);
   *                               warmup: seconds before release at which the engine is started (default 900)
   */
  onDeck(ship, spot, o = {}) {
    const E = this.kit.entity(ship), deck = this.kit.deckOf(E);
    const s = spot.length >= 3 ? [spot[0], spot[1], spot[2]] : [spot[0], deck.y, spot[1]];
    const t = T(o.from != null ? o.from : (this.c ? this.c.t : 0));
    const seg = new AttachSeg(E, { t0: t, t1: t + 1, local: [s[0], s[1] + this.P.cgHeight, s[2]], frame: 'rigid', heading: o.heading || 0, pitch: this.P.groundPitch });
    if (this.c && Math.abs(this.c.t - t) > 1e-4) this._problem('error', 'gap', 'onDeck does not start at the cursor time');
    this.kp = null; this.seg = null;
    this.f.segs.push(seg);
    this.c = { t: t + 1, x: 0, y: 0, z: 0, hdg: 0, v: 0, vs: 0, on: 'deck', entity: E, spot: s, deckSeg: seg, warmup: o.warmup != null ? o.warmup : 900 };
    this._sync();
    this.f._phase.set(t, 'deck');
    this.f._gear.key(t, 1);
    this.f._throttle.key(t, 0);
    return this;
  }

  // =========================================================================================================
  // Core path machinery
  // =========================================================================================================
  /**
   * Fly a planar path from the cursor.  Internal workhorse of route / connect / orbit / taxi.
   * @param {Planar} pl
   * @param {object} o  marks: [{ s, t }] timed points (ascending, the last may be at s = L);  vC: cruise speed for the
   *   untimed remainder;  vB: speed at the end;  altNodes: [[s, y], ...] (must start at s = 0);  slopeB: end gradient dh/ds;
   *   ground: true -> wheels follow the terrain;  aMax: longitudinal acceleration limit
   */
  _flyPlanar(pl, o = {}) {
    const c = this.c, L = pl.len;
    if (!(L > 0.01)) return { tB: c.t };
    // a climbing aircraft has little power left to accelerate: halve the longitudinal acceleration on climbing legs
    const an0 = o.altNodes, climbing = an0 && an0.length > 1 && an0[an0.length - 1][1] - an0[0][1] > 40;
    const aMax = o.aMax || this.P.accelAir * (climbing ? 0.45 : 1);
    const vFloor = o.ground ? 0 : this.vMin() * 0.97;
    const marks = (o.marks || []).filter((m) => m.s > 1e-3).sort((a, b) => a.s - b.s);
    const nodes = [{ s: 0, t: c.t }];
    for (const m of marks) {
      const last = nodes[nodes.length - 1];
      if (m.t <= last.t + 0.2 || m.s <= last.s + 0.5) { if (m.t <= last.t + 0.2) this._problem('error', 'time_order', `waypoint time ${m.t.toFixed(1)} is not after ${last.t.toFixed(1)}`); continue; }
      nodes.push({ s: Math.min(m.s, L), t: m.t });
    }
    const sOfT = new Curve1D();
    const avg = [];
    for (let i = 0; i + 1 < nodes.length; i++) avg.push((nodes[i + 1].s - nodes[i].s) / (nodes[i + 1].t - nodes[i].t));
    const lastNode = nodes[nodes.length - 1];
    const tail = L - lastNode.s > 0.5;
    const vTail = o.vC != null ? o.vC : (avg.length ? avg[avg.length - 1] : Math.max(c.v, o.ground ? 1 : this.vMin()));
    let vPrev = c.v;
    for (let i = 0; i + 1 < nodes.length; i++) {
      let vNext;
      if (i + 2 < nodes.length) vNext = 0.5 * (avg[i] + avg[i + 1]);
      else if (tail) vNext = 0.5 * (avg[i] + vTail);
      else vNext = o.vB != null ? o.vB : avg[i];
      speedProfile(sOfT, nodes[i].t, nodes[i + 1].t, nodes[i].s, nodes[i + 1].s - nodes[i].s, vPrev, vNext, aMax, vFloor);
      vPrev = vNext;
    }
    if (tail) {
      const Lr = L - lastNode.s, vB = o.vB != null ? o.vB : vTail;
      const dur = profileDuration(Lr, vPrev, vTail, vB, aMax);
      speedProfile(sOfT, lastNode.t, lastNode.t + dur, lastNode.s, Lr, vPrev, vB, aMax, vFloor);
    }
    const kp = this._open(o.ground ? 'ground' : 'air');
    const n0 = kp.n;
    if (o.ground) {
      const cg = this.P.cgHeight, kit = this.kit;
      sampleKnots(kp, pl, sOfT, (x, z) => kit.ground(x, z) + cg, { ground: true });
      // heading keys (unwrapped) so that a stopped aircraft keeps pointing where it rolled
      const pt = {};
      for (let i = Math.max(0, n0 - 1); i < kp.n; i++) {
        pl.at(clamp(sOfT.at(kp.t[i]), 0, L), pt);
        this._gh += dAng(this._gh, pt.h);
        this.seg.heading.key(kp.t[i], this._gh);
      }
      this._cursorFromKnot('ground');
      this.c.hdg = pl.h;
    } else {
      const an = (o.altNodes && o.altNodes.length ? o.altNodes : [[0, c.y], [L, c.y]]).slice();
      const slopeA = clamp(c.vs / Math.max(c.v, 8), -1.2, 1.2);
      const alt = monotoneCurve(an, slopeA, o.slopeB != null ? o.slopeB : 0);
      sampleKnots(kp, pl, sOfT, alt, { maxDt: o.maxDt, cruiseDt: o.cruiseDt });
      this._cursorFromKnot('air');
      this.c.hdg = pl.h;
    }
    return { tB: sOfT.x1, sOfT };
  }

  /**
   * Connect the cursor to a target state with a flyable path: turn, straight, turn (Dubins), speed profile to
   * meet the arrival time, smooth altitude change.  Too much time -> holding orbits or a dog-leg are inserted;
   * too little -> the leg is flown as fast as needed and reported ('rush').
   * @param {object} tg  { x, z, y?, hdg?, v? (horizontal speed), vs?, t? }
   * @param {object} [o] speed (when untimed), bank, turn (+1 right / -1 left: first turn), lastTurn, altNodes(L) -> nodes, quiet
   */
  _connect(tg, o = {}) {
    const c = this.c, type = this.type, load = this.load;
    if (c.on !== 'air') { this._problem('error', 'not_airborne', 'manoeuvre needs an airborne aircraft (take off first)'); }
    const ty = tg.y != null ? tg.y : c.y;
    const dist = Math.hypot(tg.x - c.x, tg.z - c.z);
    const dt = tg.t != null ? tg.t - c.t : null;
    if (dt != null && dt < 0.2) {
      if (dist > 5 || dt < -0.01) this._problem('error', 'late', `needs to be ${dist.toFixed(0)} m away ${(-dt).toFixed(1)} s ago (entry time ${tg.t.toFixed(1)} is before the cursor ${c.t.toFixed(1)})`);
      if (dt <= 1e-3) { this._open('air'); return { len: 0 }; }       // nothing to fly, but the caller appends knots: keep a path open at the cursor
    }
    const vmin = o.vMin || this.vMin(), vmax = this.vMax(Math.max(c.y, ty));
    const vCr = clamp(o.speed != null ? o.speed : Math.max(c.v, this.vCruise()), vmin, vmax);
    const vNom = dt != null ? clamp(dist / dt, vmin, vmax) : vCr;
    const bank0 = o.bank || this.P.bankStd;
    const R0 = perf.turnRadius(Math.max(vNom, c.v * 0.9), bank0);
    const Rmin = perf.turnRadius(vNom, perf.maxBankAt(type, load, vNom));
    const build = (R) => {
      const pl = new Planar(c.x, c.z, c.hdg);
      if (tg.hdg == null) {
        const s = turnToPoint(c.x, c.z, c.hdg, tg.x, tg.z, R, o.turn || 0);
        if (!s) return null;
        pl.append(s);
      } else {
        const s = dubins(c.x, c.z, c.hdg, tg.x, tg.z, tg.hdg, R, { first: o.turn || 0, last: o.lastTurn || 0 });
        if (!s) return null;
        pl.append(s);
      }
      return pl;
    };
    // choose the gentlest radius that still makes the schedule
    let pl = null, best = null;
    for (let k = 0, R = R0; k < 7; k++, R = Math.max(Rmin, R * 0.72)) {
      const cand = build(R);
      if (cand) {
        if (!best || cand.len < best.len) best = cand;
        const ok = dt != null ? cand.len / dt <= vmax * 0.98 : o.gentle || cand.len <= Math.max(dist * 1.5, dist + 2.2 * Math.PI * R);
        if (ok) { pl = cand; break; }
      }
      if (R <= Rmin * 1.001) break;
    }
    if (!pl) pl = best;
    if (!pl) {
      // target inside the turning circle and nothing fits: a straight line and a note
      pl = new Planar(c.x, c.z, bearing(c.x, c.z, tg.x, tg.z)).line(dist);
      if (dist > 20) this._problem('warning', 'tight', `target ${dist.toFixed(0)} m away is inside the turning circle; flown as a straight line`);
    }
    let holds = 0;
    if (dt != null) {
      const vReq = pl.len / dt;
      if (vReq > vmax * 1.03) this._problem('warning', 'rush', `leg of ${(pl.len / 1000).toFixed(2)} km in ${dt.toFixed(0)} s needs ${(vReq / KT).toFixed(0)} kn (max ${(vmax / KT).toFixed(0)} kn)`);
      else if (vReq < vmin) {
        // too early: lengthen the path.  Whole orbits at cruise speed, or a dog-leg when less than one orbit is spare.
        const dir = o.turn || (pl.els.length && pl.els[0].R ? pl.els[0].dir : -1);
        const vT = clamp(vCr, vmin * 1.05, vmax), Rh0 = perf.turnRadius(vT, bank0);
        const E = vT * dt - pl.len;
        if (E >= 2 * Math.PI * Rh0) {
          holds = Math.floor(E / (2 * Math.PI * Rh0));
          const Rh = E / (2 * Math.PI * holds);
          const hp = new Planar(c.x, c.z, c.hdg).arc(Rh, dir, 360 * holds);
          for (const e of pl.els) { if (e.R) hp.arc(e.R, e.dir, (e.len / e.R) / DEG); else hp.line(e.len); }
          pl = hp;
          if (!o.quiet) this._note(`hold: ${holds} orbit(s) of radius ${Rh.toFixed(0)} m inserted to absorb ${(E / vT).toFixed(0)} s`);
        } else {
          const want = vmin * 1.06 * dt, hm = bearing(c.x, c.z, tg.x, tg.z);
          const mx = 0.5 * (c.x + tg.x), mz = 0.5 * (c.z + tg.z);
          const Rd = perf.turnRadius(vmin * 1.06, bank0);
          const leg = (d) => {
            const x = mx + hdgX(hm + 90) * d * dir, z = mz + hdgZ(hm + 90) * d * dir;
            const a = dubins(c.x, c.z, c.hdg, x, z, hm, Rd), b = tg.hdg == null ? turnToPoint(x, z, hm, tg.x, tg.z, Rd) : dubins(x, z, hm, tg.x, tg.z, tg.hdg, Rd);
            if (!a || !b) return null;
            return new Planar(c.x, c.z, c.hdg).append(a).append(b);
          };
          let lo = 0, hi = Math.sqrt(Math.max(0, want * want - dist * dist)) * 0.5 + 4 * Rd, bestLeg = null;
          for (let k = 0; k < 24; k++) {
            const mid = 0.5 * (lo + hi), cand = leg(mid);
            if (cand && cand.len >= want) { hi = mid; if (!bestLeg || cand.len < bestLeg.len) bestLeg = cand; } else lo = mid;
          }
          // the length of a dog-leg is not continuous in its offset (a turn can flip into a full circle):
          // accept it only when it really is about the length wanted.  When the classic dog-leg (through a point
          // abeam the middle of the leg, on the leg's own heading) does not fit - the aircraft is pointing well
          // away from the target, or is only seconds out - try detours through a free via point on either side.
          if (!(bestLeg && bestLeg.len <= want * 1.25 && bestLeg.len / dt <= vmax)) {
            const via = (R) => {
              let bc = null;
              for (const sd of [dir, -dir]) for (let k = 1; k <= 30; k++) for (const fr of [0.5, 0.3, 0.7]) {
                const d = (k / 30) * hi, vx = c.x + (tg.x - c.x) * fr + hdgX(hm + 90) * d * sd, vz = c.z + (tg.z - c.z) * fr + hdgZ(hm + 90) * d * sd;
                const a = turnToPoint(c.x, c.z, c.hdg, vx, vz, R);
                if (!a) continue;
                const cand = new Planar(c.x, c.z, c.hdg).append(a);
                const b2 = tg.hdg == null ? turnToPoint(vx, vz, cand.h, tg.x, tg.z, R) : dubins(vx, vz, cand.h, tg.x, tg.z, tg.hdg, R);
                if (!b2) continue;
                cand.append(b2);
                if (cand.len >= want * 0.97 && cand.len <= want * 1.2 && (!bc || cand.len < bc.len)) bc = cand;
              }
              return bc;
            };
            // a few per cent to lose: the same connection flown with wider (or tighter) turns
            const wide = () => {
              let bc = null;
              for (let k = -8; k <= 60; k++) {
                const R = Rd * (1 + 0.05 * k), sol = tg.hdg == null ? turnToPoint(c.x, c.z, c.hdg, tg.x, tg.z, R) : dubins(c.x, c.z, c.hdg, tg.x, tg.z, tg.hdg, R);
                if (!sol) continue;
                const cand = new Planar(c.x, c.z, c.hdg).append(sol);
                if (cand.len >= want * 0.97 && cand.len <= want * 1.2 && (!bc || cand.len < bc.len)) bc = cand;
              }
              return bc;
            };
            // or: hold the present heading a little longer before turning in
            const lead = () => {
              let bc = null;
              for (let k = 1; k <= 48 && !bc; k++) {
                const x0 = (k / 48) * (want - dist + 3 * Rd), sx = c.x + hdgX(c.hdg) * x0, sz = c.z + hdgZ(c.hdg) * x0;
                const sol = tg.hdg == null ? turnToPoint(sx, sz, c.hdg, tg.x, tg.z, Rd) : dubins(sx, sz, c.hdg, tg.x, tg.z, tg.hdg, Rd);
                if (!sol) continue;
                const cand = new Planar(c.x, c.z, c.hdg).line(x0).append(sol);
                if (cand.len >= want * 0.97 && cand.len <= want * 1.2) bc = cand;
              }
              return bc;
            };
            const alt = wide() || lead() || via(Rd) || via(perf.turnRadius(vmin * 1.06, Math.min(40, perf.maxBankAt(type, load, vmin * 1.06))));
            if (alt) bestLeg = alt;
          }
          if (bestLeg && bestLeg.len <= want * 1.25 && bestLeg.len / dt <= vmax) { pl = bestLeg; if (!o.quiet) this._note(`dog-leg inserted to absorb ${(dt - best.len / vmin).toFixed(0)} s`); }
          else if (E / (2 * Math.PI) >= perf.turnRadius(vT, Math.min(45, perf.maxBankAt(type, load, vT)))) {
            // no dog-leg fits, but the spare distance is one orbit tighter than the standard one
            const Rh = E / (2 * Math.PI), hp = new Planar(c.x, c.z, c.hdg).arc(Rh, dir, 360);
            for (const e of pl.els) { if (e.R) hp.arc(e.R, e.dir, (e.len / e.R) / DEG); else hp.line(e.len); }
            pl = hp; holds = 1;
            if (!o.quiet) this._note(`hold: one orbit of radius ${Rh.toFixed(0)} m inserted to absorb ${(E / vT).toFixed(0)} s`);
          } else { if (typeof process !== 'undefined' && process.env.KITDBG) console.log('EARLY', this.f.id, 'dist', dist.toFixed(0), 'dt', dt.toFixed(1), 'pl.len', pl.len.toFixed(0), 'want', want.toFixed(0), 'best', bestLeg ? bestLeg.len.toFixed(0) : null, 'hdg', c.hdg.toFixed(0), 'brg', hm.toFixed(0), 'tghdg', tg.hdg != null ? tg.hdg.toFixed(0) : '-', 'Rd', Rd.toFixed(0), 'v', c.v.toFixed(0), 'dy', (ty - c.y).toFixed(0)); this._problem('warning', 'early', `arrives ${(dt - pl.len / vmin).toFixed(0)} s early for its next manoeuvre and has to fly at ${(vReq / KT).toFixed(0)} kn (minimum ${(vmin / KT).toFixed(0)} kn): give it more to do or a later time`); }
        }
      }
    }
    const L = pl.len;
    let altNodes = o.altNodes ? o.altNodes(L, c.y, ty) : [[0, c.y], [L, ty]];
    const vEnd = tg.v != null ? tg.v : (dt != null ? null : vCr);
    const slopeB = tg.vs != null ? clamp(tg.vs / Math.max(tg.v || vNom, 8), -1.2, 1.2) : 0;
    const marks = dt != null ? [{ s: L, t: tg.t }] : [];
    const r = this._flyPlanar(pl, { marks, vC: vCr, vB: vEnd != null ? vEnd : undefined, altNodes, slopeB, aMax: o.aMax });
    // a connection without length (the cursor already is the target, e.g. straight after a formation / deck segment)
    // flies nothing: open a path at the cursor so that the manoeuvre that follows has knots to append to
    if (!this.kp || !(L > 0.01)) { this._open('air'); return { len: 0, holds: 0, tB: this.c.t }; }
    // land exactly on the requested state (removes the centimetres of numerical drift of the geometry)
    const kp = this.kp, i = kp.n - 1;
    kp.p[3 * i] = tg.x; kp.p[3 * i + 1] = ty; kp.p[3 * i + 2] = tg.z;
    this.c.x = tg.x; this.c.y = ty; this.c.z = tg.z;
    if (tg.hdg != null) this.c.hdg = mod360(tg.hdg);
    return { len: L, holds, tB: r.tB };
  }

  /**
   * Earliest time at which a moving state (formation slot, groove entry ...) can be reached from the cursor.
   * @param {function} stateFn  t -> { x, z, y, hdg?, v? }
   * @param {object} [o] speed (catch-up speed), margin (factor, default 1.03), start (earliest time), bank (deg, default the type's standard bank)
   */
  _asap(stateFn, o = {}) {
    const c = this.c;
    const vC = o.speed || Math.min(this.vMax() * 0.92, this.vCruise() * 1.3);
    const R = perf.turnRadius(vC, o.bank || this.P.bankStd);
    const climb = perf.climbRate(this.type, this.load, c.y), margin = o.margin || 1.03;
    const need = (t) => {
      const s = stateFn(t);
      let L;
      if (s.hdg == null) { const q = turnToPoint(c.x, c.z, c.hdg, s.x, s.z, R, o.turn || 0); L = q ? q.len : Math.hypot(s.x - c.x, s.z - c.z); }
      else { const q = dubins(c.x, c.z, c.hdg, s.x, s.z, s.hdg, R, { first: o.turn || 0 }); L = q ? q.len : Math.hypot(s.x - c.x, s.z - c.z); }
      const dy = (s.y != null ? s.y : c.y) - c.y;
      const tv = dy > 0 ? dy / Math.max(1, climb * 0.8) : -dy / this.P.descentMax;
      // mean speed over the leg: accelerate from the present speed toward the catch-up speed
      // (o.chase: a long stern chase - accelerate at the type's rate, then hold the catch-up speed)
      const v0 = Math.max(c.v, this.vMin()), vAvg = 0.5 * (v0 + vC);
      let th = L / Math.max(vAvg, 1);
      if (o.chase && vC > v0) {
        const a = this.P.accelAir * (dy > 40 ? 0.45 : 1), ta = (vC - v0) / a, da = 0.5 * (v0 + vC) * ta;
        th = L <= da ? (-v0 + Math.sqrt(v0 * v0 + 2 * a * L)) / a : ta + (L - da) / vC;
      }
      // chasing and climbing at once costs more than either alone
      return (Math.max(th, tv) + (dy > 0 ? 0.35 * Math.min(th, tv) : 0)) * margin;
    };
    // o.posFn(t) -> { x, y, z } (optional, cheap): a lower bound of need(t) from the straight-line distance (a Dubins path is never
    // shorter, and the time is monotone in the length).  Where even the bound says "not yet" the full solve is skipped: the
    // same grid points, the same answer, a fraction of the work (the formation joins of both waves spent ~0.5 s here).
    // A state function without parameters (a fixed entry point, the 180-degree point of a landing pattern) cannot depend on t,
    // and nor can need(): it is worked out once.
    const posFn = o.posFn || null, fixed = stateFn.length === 0;
    let needFixed = NaN;
    const notYet = (t) => {
      if (fixed) { if (needFixed !== needFixed) needFixed = need(t); return t - c.t < needFixed; }
      if (posFn) {
        const s = posFn(t), d = Math.hypot(s.x - c.x, s.z - c.z) * (1 - 1e-9);
        const dy = (s.y != null ? s.y : c.y) - c.y;
        const tv = dy > 0 ? dy / Math.max(1, climb * 0.8) : -dy / this.P.descentMax;
        const v0 = Math.max(c.v, this.vMin()), vAvg = 0.5 * (v0 + vC);
        let th = d / Math.max(vAvg, 1);
        if (o.chase && vC > v0) {
          const a = this.P.accelAir * (dy > 40 ? 0.45 : 1), ta = (vC - v0) / a, da = 0.5 * (v0 + vC) * ta;
          th = d <= da ? (-v0 + Math.sqrt(v0 * v0 + 2 * a * d)) / a : ta + (d - da) / vC;
        }
        if (t - c.t < (Math.max(th, tv) + (dy > 0 ? 0.35 * Math.min(th, tv) : 0)) * margin * (1 - 1e-9)) return true;
      }
      return t - c.t < need(t);
    };
    const limit = o.limit != null ? o.limit : Infinity;
    let t = Math.max(c.t + 2, o.start || 0), step = 4, guard = 0;
    while (notYet(t) && guard++ < 2000) { t += step; if (guard > 60) step = 15; if (t > limit) return Infinity; }
    if (guard >= 2000) return Infinity;                      // the state recedes as fast as the aircraft can chase it
    let lo = Math.max(c.t + 2, t - step), hi = t;
    for (let k = 0; k < 12; k++) { const m = 0.5 * (lo + hi); if (notYet(m)) lo = m; else hi = m; }
    return hi;
  }

  // =========================================================================================================
  // Navigation
  // =========================================================================================================
  /**
   * Fly a route of waypoints with turn anticipation: corners are flown as arcs tangent to both legs (fly-by),
   * `flyOver: true` passes over the point first.  Waypoints may pin times (speed is then solved leg by leg and
   * blended at about the type's comfortable acceleration) and altitudes (smooth, never overshooting).
   * @param {Array} wps  point specs with optional t ('HH:MM:SS' | s), alt, speed, flyOver
   * @param {object} [o]  speed (m/s for untimed stretches; default the present speed or cruise), bank (deg), finalHeading (deg),
   *                      endSpeed (m/s at the last waypoint), phase
   */
  route(wps, o = {}) {
    const kit = this.kit, c = this.c;
    if (c.on !== 'air') { this._problem('error', 'not_airborne', 'route() needs an airborne aircraft'); return this; }
    let pts = wps.map((w) => kit.wp(w));
    while (pts.length && Math.hypot(pts[0].x - c.x, pts[0].z - c.z) < 2) {
      if (pts[0].y != null && Math.abs(pts[0].y - c.y) > 1) break;
      pts.shift();
    }
    if (!pts.length) return this;
    if (o.phase) this.phase(o.phase);
    const n = pts.length, bank = o.bank || this.P.bankStd, vmin = this.vMin();
    // leg speed estimates (for turn radii)
    const vEst = [];
    {
      let px = c.x, pz = c.z, pt = c.t, vPrev = o.speed || Math.max(c.v, this.vCruise());
      let acc = 0, j0 = 0;
      for (let i = 0; i < n; i++) {
        acc += Math.hypot(pts[i].x - px, pts[i].z - pz); px = pts[i].x; pz = pts[i].z;
        if (pts[i].t != null) { const v = acc / Math.max(1, pts[i].t - pt); for (let j = j0; j <= i; j++) vEst[j] = v; vPrev = v; pt = pts[i].t; acc = 0; j0 = i + 1; }
      }
      for (let j = j0; j < n; j++) vEst[j] = o.speed || vPrev;
    }
    const pl = new Planar(c.x, c.z, c.hdg);
    const sMark = new Array(n);
    const ttp = (x, z, h, P, v) => {
      let R = perf.turnRadius(Math.max(v, vmin), bank), s = null;
      for (let k = 0; k < 8 && !s; k++) { s = turnToPoint(x, z, h, P.x, P.z, R); if (!s) R *= 0.6; }
      return s;
    };
    let avail;
    {
      const s = ttp(c.x, c.z, c.hdg, pts[0], vEst[0]);
      if (s) { pl.arc(s.segs[0].R, s.segs[0].dir, s.segs[0].ang); avail = s.segs[1].len; }
      else { pl.h = bearing(c.x, c.z, pts[0].x, pts[0].z); avail = Math.hypot(pts[0].x - c.x, pts[0].z - c.z); }
    }
    for (let i = 0; i < n; i++) {
      const P = pts[i], N = pts[i + 1];
      if (!N) {
        if (o.finalHeading != null) {
          const R = perf.turnRadius(Math.max(vEst[i], vmin), bank);
          let s = null;
          for (let k = 0, r = R; k < 6 && !s; k++, r *= 0.7) s = dubins(pl.x, pl.z, pl.h, P.x, P.z, o.finalHeading, r);
          if (s) pl.append(s); else pl.line(avail);
        } else pl.line(avail);
        sMark[i] = pl.len;
        break;
      }
      const h2 = bearing(P.x, P.z, N.x, N.z), d2 = Math.hypot(N.x - P.x, N.z - P.z), dl = dAng(pl.h, h2), ad = Math.abs(dl);
      if (d2 < 1) { sMark[i] = pl.len + avail; continue; }
      if (ad < 0.3) { pl.line(avail); sMark[i] = pl.len; pl.h = h2; avail = d2; continue; }
      if (P.flyOver || ad > 120) {
        pl.line(avail); sMark[i] = pl.len;
        const s = ttp(pl.x, pl.z, pl.h, N, vEst[i + 1]);
        if (s) { pl.arc(s.segs[0].R, s.segs[0].dir, s.segs[0].ang); avail = s.segs[1].len; } else { pl.h = h2; avail = d2; }
        continue;
      }
      let R = perf.turnRadius(Math.max(0.5 * (vEst[i] + vEst[i + 1]), vmin), bank);
      const tan = Math.tan(0.5 * ad * DEG);
      let d = R * tan;
      const dMax = Math.max(0, Math.min(avail, pts[i + 2] ? d2 * 0.5 : d2 * 0.9));
      if (d > dMax) { d = dMax; R = d / tan; }
      pl.line(avail - d);
      const s0 = pl.len;
      pl.arc(R, Math.sign(dl), ad);
      sMark[i] = s0 + 0.5 * (pl.len - s0);
      // the arc ends on the next leg, d metres past the corner
      avail = d2 - d;
    }
    const marks = [], an = [[0, c.y]];
    let yLast = c.y;
    for (let i = 0; i < n; i++) {
      if (pts[i].t != null) marks.push({ s: sMark[i], t: pts[i].t });
      if (pts[i].y != null && sMark[i] > an[an.length - 1][0] + 0.5) { an.push([sMark[i], pts[i].y]); yLast = pts[i].y; }
    }
    if (an[an.length - 1][0] < pl.len - 0.5) an.push([pl.len, yLast]);
    this._flyPlanar(pl, { marks, vC: o.speed, vB: o.endSpeed, altNodes: an });
    return this;
  }

  /** Fly to one point: goto(point, { t, heading, speed, alt, turn, vs }).  A thin wrapper over the connector. */
  goto(point, o = {}) {
    const p = this.kit.pt(point);
    this._connect({ x: p.x, z: p.z, y: o.alt != null ? o.alt : p.y, hdg: o.heading, v: o.endSpeed, vs: o.vs, t: o.t != null ? T(o.t) : undefined }, { speed: o.speed, bank: o.bank, turn: o.turn === 'left' ? -1 : o.turn === 'right' ? 1 : 0 });
    if (o.phase) this.phase(o.phase);
    return this;
  }

  /**
   * Orbit a point (rendezvous / holding).  Joins the circle tangentially, then circles until `until`.
   * @param {object} o  center (point spec), radius (m), alt (m; climbs or descends to it while circling), until (time),
   *                    dir: 'left' (default) | 'right', speed (m/s), exitHeading (deg: the speed is trimmed so the orbit ends on it),
   *                    climbRate (m/s; default from perf), gentle (true: never tighten the joining turn - for leaders of formations)
   */
  orbit(o) {
    const kit = this.kit, c0 = this.c;
    const C = kit.pt(o.center), R = o.radius || 1500, d = o.dir === 'right' ? 1 : -1, until = T(o.until);
    const v = clamp(o.speed != null ? o.speed : Math.max(c0.v, this.vCruise() * 0.9), this.vMin(), this.vMax());
    const altT = o.alt != null ? o.alt : c0.y;
    const rate = o.climbRate || (altT > c0.y ? perf.climbRate(this.type, this.load, c0.y) * 0.8 : this.P.descent);
    // tangent entry point
    const D = Math.hypot(C.x - c0.x, C.z - c0.z);
    let tx, tz, th;
    if (D > R * 1.05) {
      const l = Math.sqrt(D * D - R * R), beta = bearing(c0.x, c0.z, C.x, C.z);
      th = mod360(beta - d * Math.atan2(R, l) / DEG);
      tx = c0.x + hdgX(th) * l; tz = c0.z + hdgZ(th) * l;
    } else {
      const ax = c0.x + hdgX(c0.hdg) * 1.5 * R - C.x, az = c0.z + hdgZ(c0.hdg) * 1.5 * R - C.z, al = Math.hypot(ax, az) || 1;
      tx = C.x + (ax / al) * R; tz = C.z + (az / al) * R;
      th = mod360(bearing(tx, tz, C.x, C.z) - d * 90);
    }
    const dEntry = Math.hypot(tx - c0.x, tz - c0.z), tE = dEntry / v;
    const yE = c0.y + clamp(altT - c0.y, -rate * tE, rate * tE);
    if (dEntry > 3) this._connect({ x: tx, z: tz, y: yE, hdg: th, v }, { speed: v, quiet: true, gentle: !!o.gentle });      // gentle: join at the standard rate of turn however long that takes (a formation hangs on this path)
    const c = this.c, dur = until - c.t;
    if (dur < 1) { if (dur < -1) this._problem('warning', 'orbit', `orbit entry at ${c.t.toFixed(0)} is after its end time ${until.toFixed(0)}`); return this; }
    let ang = (v * dur) / R / DEG, vv = v, Ro = R;
    if (o.exitHeading != null) {
      // end the orbit on a heading: pick the number of turns closest to the nominal one, then trim the speed
      // (within 15 %) and, for the rest, the radius (the circle stays tangent at the entry point)
      const base = mod360(d * (o.exitHeading - th));
      let a2 = base + 360 * Math.max(0, Math.floor((ang - base) / 360));
      if (a2 < 30 || Math.abs(Math.log(ang / (a2 + 360))) < Math.abs(Math.log(ang / a2))) a2 += 360;
      const sv = clamp(a2 / ang, Math.max(0.85, this.vMin() / v), Math.min(1.15, (this.vMax() * 0.97) / v));
      vv = v * sv;
      Ro = (vv * dur) / (a2 * DEG);
      ang = a2;
    }
    const pl = new Planar(c.x, c.z, th).arc(Ro, d, ang);
    const L = pl.len, sNeed = (Math.abs(altT - c.y) / Math.max(0.5, rate)) * vv;
    const an = [[0, c.y]];
    if (Math.abs(altT - c.y) <= 0.5) an.push([L, c.y]);
    else if (sNeed <= L) { an.push([Math.max(1, sNeed), altT]); if (sNeed < L - 1) an.push([L, altT]); }
    else {
      // the orbit is shorter than the climb / descent needs: go only as far as the rate allows and say so
      const yEnd = c.y + Math.sign(altT - c.y) * rate * dur;
      an.push([L, yEnd]);
      this._note(`orbit of ${dur.toFixed(0)} s is too short to reach ${altT.toFixed(0)} m at ${rate.toFixed(1)} m/s: leaves it at ${yEnd.toFixed(0)} m`);
    }
    this._flyPlanar(pl, { marks: [{ s: L, t: until }], vB: vv, altNodes: an });
    return this;
  }

  // =========================================================================================================
  // Formation flying
  // =========================================================================================================
  _slot(slot) {
    if (slot && !Array.isArray(slot) && typeof slot.at === 'function') return slot;      // a Track (arrays have Array.prototype.at too)
    if (Array.isArray(slot) && Array.isArray(slot[0])) return new Track(slot.map((k) => [T(k[0]), k[1].slice(0, 3)]), 'smooth');
    if (slot && !Array.isArray(slot) && Array.isArray(slot.keys)) return new Track(slot.keys.map((k) => [T(k[0]), k[1].slice(0, 3)]), 'smooth');
    return [slot[0] || 0, slot[1] || 0, slot[2] || 0];
  }
  _joinState(seg, t) {
    const p = seg.position(t, new THREE.Vector3()), v = seg.velocity(t, new THREE.Vector3());
    const sp = Math.hypot(v.x, v.z);
    return { x: p.x, y: p.y, z: p.z, hdg: sp > 1 ? geo.vecToHeading(v.x, v.z) : undefined, v: sp, vs: v.y, t };
  }
  /**
   * Formation flying: hold a slot relative to a leader in the leader's levelled heading frame.
   * @param {Flight} leader   a built Flight (leaders are built first)
   * @param {number[]|Array|Track} slot   [right, up, back] metres, or keyframes [[t, [r, u, b]], ...] to reshape over time
   * @param {object} o  until (time, required);  from (time; default: join as soon as the aircraft can get there);
   *                    exitDrop (m) / exitOver (s, default 10): sink below the slot over the last seconds, to leave the formation underneath it;
   *                    lag (s, default by distance from the leader), bob (m amplitude of the deterministic wander, default 1.2),
   *                    joinSpeed (m/s for the catch-up)
   */
  followLeader(leader, slot, o = {}) {
    if (!leader || !leader.frameAt) throw new Error(`[battle] ${this.f.id}: followLeader needs a built leader Flight`);
    const sl = this._slot(slot), until = T(o.until != null ? o.until : leader.t1);
    const s0 = Array.isArray(sl) ? sl : sl.at(until, [0, 0, 0]);
    const lag = o.lag != null ? o.lag : clamp(0.12 + Math.hypot(s0[0], s0[2]) / 900, 0.12, 0.8);
    const seg = new FollowSeg(leader, { t0: 0, t1: until, slot: sl, lag, bob: o.bob, seed: hashString(this.f.id), exitDrop: o.exitDrop, exitOver: o.exitOver });
    let from;
    if (!this.c) {
      if (o.from == null) throw new Error(`[battle] ${this.f.id}: followLeader as the first manoeuvre needs o.from`);
      from = T(o.from);
      this.f._phase.set(from, o.phase || 'cruise');
      this.f._gear.key(from, this.P.gear === 'retract' ? 0 : 1);
    } else if (this.c.on !== 'air') {
      this._problem('error', 'not_airborne', 'followLeader needs an airborne aircraft'); return this;
    } else {
      // earliest join: the usual estimate first; when the slot recedes too fast for it (a leader already at cruise
      // speed, far ahead) a second search flies a real chase - accelerate, then close at nearly the type's maximum
      let js = o.joinSpeed;
      from = o.from != null ? T(o.from) : this._asap((t) => this._joinState(seg, t), { speed: js, start: leader.t0, limit: until, posFn: (t) => seg.position(t, _jp) });
      if (o.from == null && !(from <= until - 0.5)) {
        js = Math.max(js || 0, this.vMax() * 0.95);
        from = this._asap((t) => this._joinState(seg, t), { speed: js, start: leader.t0, limit: until, chase: true, posFn: (t) => seg.position(t, _jp) });
      }
      if (!(from <= until - 0.5)) { this._problem('warning', 'join', `cannot join ${leader.id} before ${until.toFixed(0)}${Number.isFinite(from) ? ` (earliest ${from.toFixed(0)})` : ' (the leader recedes faster than this aircraft can close)'}`); return this; }
      this._connect(this._joinState(seg, from), { speed: js, quiet: true });
    }
    seg.t0 = from;
    seg.blendIn = this.c ? 1.0 : 0;
    this._addSeg(seg, 'air');
    if (!this.f.leader) this.f.leader = leader.id;
    if (o.phase) this.phase(o.phase, from);
    return this;
  }
  /**
   * Fly the leader's own path `delay` seconds behind (attack streams in line astern).
   * @param {object} o  until (time, required), from, lateral (m, + right), vertical (m), bob, joinSpeed.
   *   delay, lateral and vertical may be functions of t (see TrailSeg): e.g. a delay growing from 2 s to 90 s stretches a formation into a stream.
   */
  trail(leader, delay, o = {}) {
    if (!leader || !leader.frameAt) throw new Error(`[battle] ${this.f.id}: trail needs a built leader Flight`);
    const dAt = (t) => (typeof delay === 'function' ? delay(t) : delay);
    const until = T(o.until != null ? o.until : leader.t1 + dAt(leader.t1));
    const seg = new TrailSeg(leader, { t0: 0, t1: until, delay, lateral: o.lateral || 0, vertical: o.vertical || 0, bob: o.bob, seed: hashString(this.f.id), exitDrop: o.exitDrop, exitOver: o.exitOver });
    let from;
    if (!this.c) {
      if (o.from == null) throw new Error(`[battle] ${this.f.id}: trail as the first manoeuvre needs o.from`);
      from = T(o.from);
      this.f._phase.set(from, o.phase || 'cruise');
      this.f._gear.key(from, this.P.gear === 'retract' ? 0 : 1);
    } else {
      let js = o.joinSpeed;
      from = o.from != null ? T(o.from) : this._asap((t) => this._joinState(seg, t), { speed: js, start: leader.t0 + dAt(leader.t0), limit: until, posFn: (t) => seg.position(t, _jp) });
      if (o.from == null && !(from <= until - 0.5)) {        // a long stern chase (see followLeader)
        js = Math.max(js || 0, this.vMax() * 0.95);
        from = this._asap((t) => this._joinState(seg, t), { speed: js, start: leader.t0 + dAt(leader.t0), limit: until, chase: true, posFn: (t) => seg.position(t, _jp) });
      }
      if (!(from <= until - 0.5)) { this._problem('warning', 'join', `cannot fall into trail behind ${leader.id} before ${until.toFixed(0)}`); return this; }
      this._connect(this._joinState(seg, from), { speed: js, quiet: true });
    }
    seg.t0 = from;
    seg.blendIn = this.c ? 1.0 : 0;
    this._addSeg(seg, 'air');
    if (!this.f.leader) this.f.leader = leader.id;
    return this;
  }

  // =========================================================================================================
  // Carrier operations
  // =========================================================================================================
  /** Wind over deck (m/s) and related quantities for a ship at time t. */
  _wod(E, t) {
    const h = entityHeading(E, t), fx = hdgX(h), fz = hdgZ(h);
    const vs = entityVelocity(E, t, _w);
    const shipSpeed = vs.x * fx + vs.z * fz;
    const headwind = -(this.kit.wind.x * fx + this.kit.wind.z * fz);
    return { heading: h, fx, fz, shipSpeed, headwind, wod: shipSpeed + headwind };
  }
  /** Climb-away after lift-off (shared by carrier and runway take-offs).  s0: integrator state at lift-off. */
  _flyAway(s0, o) {
    const P = this.P, type = this.type, load = this.load;
    const vs = perf.stallSpeed(type, load);
    const vClimbG = Math.max(1.32 * vs - o.headwind, s0.v + 2);
    const climb = perf.climbRate(type, load, 0);
    const gamClimb = Math.asin(clamp(climb / Math.max(vClimbG, 1), 0, 0.5)) / DEG;
    const deficit = Math.max(0, o.deficit || 0);                 // airspeed short of the ideal lift-off speed
    const tSink = deficit > 0.5 ? 0.9 + 0.22 * deficit : 0;
    const gamSink = -Math.min(3.5, 0.6 + 0.45 * deficit);
    const turn = o.turn || 0, tTurn = o.turnAfter != null ? o.turnAfter : 7;
    const rate = perf.turnRate(vClimbG, Math.min(P.bankStd, 20));
    const dur = o.duration || 22;
    const r = integrate(s0, dur, (tau, s, u) => {
      const gT = tau < tSink ? gamSink : gamClimb * smooth((tau - tSink) / 3.5);
      u.gamRate = clamp((gT - s.gam) / 0.7, -5, 5);
      u.acc = clamp((vClimbG - s.v) / 2.5, -0.5, P.accelAir * 1.25);
      const turned = dAng(s0.hdg, s.hdg);
      u.hdgRate = tau > tTurn && Math.abs(turn - turned) > 0.5 ? clamp((turn - turned) / 1.5, -rate, rate) * smooth((tau - tTurn) / 1.5) : 0;
      return u;
    }, { dt: 0.05, emit: 0.5 });
    return r;
  }
  /**
   * Deck take-off: accelerate along the deck from the spot, lift off (or run off the bow below flying speed and
   * sink), climb away.  The deck run is flown in the ship's own frame, so the aircraft stays on the moving,
   * pitching deck; the wind over deck (ship speed + the plan wind along the deck) shortens the run.
   * @param {string|object} ship
   * @param {number|string} tRelease   brakes off
   * @param {object} [o]  run (m: force the length of the deck run), liftoffSpeed (m/s airspeed), duration (s of climb-out, default 22), wod (m/s: override the wind over deck),
   *                      turn (deg, + right: clearing turn after lift-off), turnAfter (s), lineUp (x in model space to converge on; default: 40 % toward the centreline)
   */
  carrierTakeoff(ship, tRelease, o = {}) {
    const E = this.kit.entity(ship), c = this.c, P = this.P, tR = T(tRelease);
    if (!c || c.on !== 'deck' || c.entity !== E) { this._problem('error', 'not_on_deck', `carrierTakeoff: ${this.f.id} is not spotted on ${E.id}`); return this; }
    if (tR < c.deckSeg.t0 + 0.5) { this._problem('error', 'time_order', 'carrierTakeoff before the aircraft is on deck'); return this; }
    c.deckSeg.t1 = tR;
    const deck = this.kit.deckOf(E), spot = c.spot, cg = P.cgHeight;
    const w = this._wod(E, tR);
    if (o.wod != null) { this.f.wodBoost = { t0: tR, t1: tR + 90, dv: o.wod - w.wod }; w.headwind += o.wod - w.wod; w.wod = o.wod; }   // local wind at the launch position (the plan wind is the trade over Oahu)
    const dr = perf.deckRun(this.type, this.load, w.wod);
    let vd = o.liftoffSpeed ? Math.max(5, o.liftoffSpeed - w.wod) : dr.deckSpeed;
    let acc = dr.accel, run = o.run || (vd * vd) / (2 * acc);
    if (o.run) acc = (vd * vd) / (2 * run);
    const avail = spot[2] - deck.zMin - 3;
    let deficit = 0;
    if (run > avail) {
      run = Math.max(8, avail);
      const vd2 = Math.sqrt(2 * acc * run);
      deficit = vd - vd2; vd = vd2;
      this._note(`deck run limited to ${run.toFixed(0)} m: leaves the bow ${(deficit / KT).toFixed(0)} kn below lift-off speed`);
    }
    const tRun = (2 * run) / vd;
    const xT = o.lineUp != null ? o.lineUp : spot[0] * 0.6;
    const lk = new KnotPath(32);
    const n = Math.max(4, Math.ceil(tRun / 0.5));
    for (let i = 0; i <= n; i++) {
      const tau = (tRun * i) / n, q = tau / tRun, e = smooth(q), de = (6 * q * (1 - q)) / tRun;
      lk.push(tR + tau, spot[0] + (xT - spot[0]) * e, spot[1] + cg, spot[2] - 0.5 * acc * tau * tau, (xT - spot[0]) * de, 0, -acc * tau);
    }
    const pitch = new LinTrack(P.groundPitch);
    pitch.key(tR + 0.25 * tRun, P.groundPitch); pitch.key(tR + 0.6 * tRun, Math.min(P.groundPitch, 2.5)); pitch.key(tR + tRun, Math.min(P.groundPitch, 4));
    const seg = new AttachSeg(E, { t0: tR, t1: tR + tRun, local: lk, frame: 'rigid', heading: 0, pitch });
    this._addSeg(seg, 'air');
    // climb away in the world frame, starting with the velocity the deck gave it
    const cc = this.c, tLo = cc.t;
    const s0 = { t: tLo, x: cc.x, y: cc.y, z: cc.z, hdg: cc.hdg, gam: Math.atan2(cc.vs, Math.max(cc.v, 1)) / DEG, v: Math.hypot(cc.v, cc.vs) };
    const r = this._flyAway(s0, { headwind: w.headwind, deficit, duration: o.duration, turn: o.turn, turnAfter: o.turnAfter });
    this._open('air', { fresh: true, blendIn: 0.7 });
    this._knots(r.knots.slice(1));
    const f = this.f, tEnd = this.c.t;
    f._phase.set(tR, 'takeoff'); f._phase.set(tEnd, 'cruise');
    f._throttle.ramp(tR - c.warmup, tR - c.warmup + 20, 0.2); f._throttle.ramp(tR - 3, tR - 0.5, 1.0); f._throttle.ramp(tEnd, tEnd + 20, 0.75);
    f._flaps.ramp(tR - 30, tR - 25, 0.5); f._flaps.ramp(tLo + 8, tLo + 14, 0);
    if (P.gear === 'retract') f._gear.ramp(tLo + 2.5, tLo + 2.5 + P.gearTime, 0);
    this._event(tR, 'takeoff_roll', { ship: E.id }); this._event(tLo, 'liftoff', { ship: E.id, deckRun: run, wod: w.wod });
    this.low(tR, tEnd, -50);
    this._log('carrierTakeoff', { ship: E.id, tRelease: tR, tLiftoff: tLo, deckRun: run, tRun, wod: w.wod, deckSpeed: vd, liftoffAirspeed: vd + w.wod, deficit, deckY: deck.y });
    return this;
  }

  /** Geometry of a recovery for a given touchdown time: the groove segment, its entry state and the "180". */
  _landingPlan(E, tTd, o = {}) {
    const P = this.P, deck = this.kit.deckOf(E), cg = P.cgHeight, deckLen = deck.zMax - deck.zMin;
    const vsL = perf.stallSpeed(this.type, this.load, true), vApp = 1.22 * vsL;
    const Tg = o.groove || 14;
    const zT = o.wire != null ? o.wire : deck.zMax - 0.17 * deckLen, yT = deck.y + cg;
    const w = this._wod(E, tTd);
    const closure = Math.max(9, vApp - w.wod);
    const lk = new KnotPath(40);
    const hgt = (r) => (r <= 2 ? 1.1 * r + 0.475 * r * r : 4.1 + 3.0 * (r - 2));
    const sink = (r) => (r <= 2 ? 1.1 + 0.95 * r : 3.0);
    for (let i = 0, n = Math.ceil(Tg / 0.5); i <= n; i++) {
      const tau = (Tg * i) / n, r = Tg - tau;
      lk.push(tTd - Tg + tau, 0, yT + hgt(r), zT + closure * r, 0, -sink(r), -closure);
    }
    const groove = new AttachSeg(E, { t0: tTd - Tg, t1: tTd, local: lk, frame: 'level', rigidFrom: tTd - 3.5 });
    const g0 = this._joinState(groove, tTd - Tg);
    const vFinalG = Math.max(closure + w.shipSpeed, 12), vDwG = Math.max(1.42 * vsL + w.headwind, vFinalG + 4);
    const Rb = o.patternRadius || Math.max(300, perf.turnRadius(0.5 * (vDwG + vFinalG), 27));
    const t180 = tTd - Tg - (Math.PI * Rb) / (0.5 * (vDwG + vFinalG));
    // the "180": abeam to port, heading downwind
    const lx = w.fz, lz = -w.fx; // unit vector to port
    const p180 = { x: g0.x + lx * 2 * Rb, z: g0.z + lz * 2 * Rb, y: deck.y + (o.patternAlt || 85), hdg: mod360(w.heading + 180), v: vDwG, vs: 0, t: t180 };
    return { w, closure, groove, g0, p180, t180, Rb, vDwG, vFinalG };
  }
  /** Earliest touchdown time on a carrier from the present cursor (use it to sequence a recovery: one aircraft every 40-60 s). */
  earliestCarrierLanding(ship, o = {}) {
    const E = this.kit.entity(ship);
    let tTd = this.c.t + 120, pl;
    for (let k = 0; k < 6; k++) {
      pl = this._landingPlan(E, tTd, o);
      const tArr = this._asap(() => pl.p180, { speed: this.vCruise() });
      const d = tArr - pl.t180;
      if (Math.abs(d) < 0.5) break;
      tTd += d + 1.0;
    }
    return tTd;
  }

  /**
   * Carrier recovery: downwind, left-hand 180, the groove, trap, then taxi forward to a parking spot and stay
   * attached to the ship.  The groove is flown in the ship's (levelled) frame so the aircraft arrives on the
   * moving deck, blending onto the pitching deck over the last seconds.
   * @param {string|object} ship
   * @param {number|string|null} tTouchdown   null / undefined = as soon as the pattern can be flown
   * @param {object} [o]  spot: [x, y, z] parking spot forward (default: forward of the barrier, staggered by a hash of the id),
   *                      until (time the aircraft is struck below = end of the flight; default 20 min after parking),
   *                      wire (z of the touchdown point in model space), groove (s, default 14), patternAlt (m above the deck, default 85),
   *                      patternRadius (m)
   */
  carrierLanding(ship, tTouchdown, o = {}) {
    const E = this.kit.entity(ship), P = this.P, kit = this.kit, f = this.f;
    if (!this.c || this.c.on !== 'air') { this._problem('error', 'not_airborne', 'carrierLanding needs an airborne aircraft'); return this; }
    const deck = kit.deckOf(E), cg = P.cgHeight, deckLen = deck.zMax - deck.zMin;
    const zT = o.wire != null ? o.wire : deck.zMax - 0.17 * deckLen, yT = deck.y + cg;
    const tTd = tTouchdown == null ? this.earliestCarrierLanding(E, o) : T(tTouchdown);
    const pl = this._landingPlan(E, tTd, o);
    const tStart = this.c.t;
    const vLow = 1.12 * perf.stallSpeed(this.type, this.load, true);
    this._connect(pl.p180, { quiet: false, vMin: vLow });
    const t180 = this.c.t;
    // the base turn: one continuous left-hand 180 of the pattern radius, descending, slowing to approach speed
    {
      const g0 = pl.g0, c = this.c;
      const arc = new Planar(c.x, c.z, c.hdg).arc(pl.Rb, -1, 180);
      const L = arc.len;
      this._flyPlanar(arc, { marks: [{ s: L, t: g0.t }], vB: g0.v, altNodes: [[0, c.y], [L * 0.25, c.y - (c.y - g0.y) * 0.12], [L, g0.y]], slopeB: g0.vs / Math.max(g0.v, 8), aMax: 2.5 });
      const kp = this.kp, i = kp.n - 1;
      kp.p[3 * i] = g0.x; kp.p[3 * i + 1] = g0.y; kp.p[3 * i + 2] = g0.z;
      this.c.x = g0.x; this.c.y = g0.y; this.c.z = g0.z;
    }
    pl.groove.blendIn = 0.5;
    this._addSeg(pl.groove, 'deck');
    // trap, pause, taxi forward, park
    const lk = new KnotPath(48), cl = pl.closure;
    const wireRun = o.wireRun || 24, tStop = (2 * wireRun) / cl, dec = cl / tStop;
    for (let i = 0, n = 6; i <= n; i++) { const tau = (tStop * i) / n; lk.push(tTd + tau, 0, yT, zT - (cl * tau - 0.5 * dec * tau * tau), 0, 0, -(cl - dec * tau)); }
    const zStop = zT - wireRun;
    const hs = hashString(f.id);
    const spot = o.spot ? (o.spot.length >= 3 ? o.spot.slice() : [o.spot[0], deck.y, o.spot[1]]) : [((hs % 5) - 2) * 0.16 * (deck.xMax - deck.xMin), deck.y, deck.zMin + 12 + ((hs >> 4) % 6) * 11];
    const tGo = tTd + tStop + 6, vTaxi = 4.5, dz = Math.max(1, zStop - spot[2]), tTaxi = dz / vTaxi + 4;
    lk.push(tGo, 0, yT, zStop, 0, 0, 0);
    for (let i = 1, n = Math.max(4, Math.ceil(tTaxi / 2)); i <= n; i++) {
      const q = i / n, e = smooth(q), de = (6 * q * (1 - q)) / tTaxi;
      lk.push(tGo + tTaxi * q, spot[0] * e, yT, zStop - dz * e, spot[0] * de, 0, -dz * de);
    }
    const tPark = tGo + tTaxi;
    const until = o.until != null ? T(o.until) : tPark + 1200;
    lk.push(Math.max(until, tPark + 1), spot[0], yT, spot[2], 0, 0, 0);
    const pitch = new LinTrack(P.groundPitch);
    const seg = new AttachSeg(E, { t0: tTd, t1: Math.max(until, tPark + 1), local: lk, frame: 'rigid', heading: 0, pitch, blendIn: 0.35 });
    this._addSeg(seg, 'deck', { entity: E, spot, deckSeg: seg, warmup: 900 });
    const pos = entityPoint(E, tTd, [0, yT, zT], new THREE.Vector3());
    f.fate = { t: tTd, kind: 'recovered', pos: pos.toArray(), ship: E.id };
    f._phase.set(Math.max(tStart, t180 - 25), 'landing'); f._phase.set(tTd + tStop, 'deck');
    if (P.gear === 'retract') f._gear.ramp(t180 - 12, t180 - 12 + P.gearTime, 1);
    f._hook.ramp(t180 - 8, t180 - 5, 1); f._hook.ramp(tGo - 3, tGo, 0);
    f._flaps.ramp(t180 - 4, t180 + 4, 1); f._flaps.ramp(tGo, tGo + 5, 0);
    f._throttle.ramp(t180 - 10, t180, 0.4); f._throttle.ramp(tTd - 0.3, tTd + 0.6, 0.05); f._throttle.ramp(tGo, tGo + 2, 0.2); f._throttle.ramp(tPark + 10, tPark + 16, 0);
    this._event(t180, 'pattern_180', { ship: E.id }); this._event(tTd, 'touchdown', { ship: E.id, closure: cl }); this._event(tPark, 'parked', { ship: E.id });
    this.low(t180 - 30, seg.t1, -50);
    this._log('carrierLanding', { ship: E.id, tTouchdown: tTd, t180, closure: cl, patternRadius: pl.Rb, wod: pl.w.wod, tStop: tTd + tStop, tParked: tPark, spot });
    return this;
  }

  // =========================================================================================================
  // Runway / ground operations (American aircraft)
  // =========================================================================================================
  /**
   * Taxi along ground points (wheels follow the terrain).  Ends stopped unless o.rolling.
   * @param {Array} points  point specs   @param {object} [o] speed (m/s, default 7), radius (m of the corners, default 14), rolling (end speed m/s)
   */
  taxi(points, o = {}) {
    const c = this.c, kit = this.kit;
    if (!c || c.on !== 'ground') { this._problem('error', 'not_on_ground', 'taxi needs an aircraft on the ground'); return this; }
    const pts = points.map((p) => kit.pt(p)).filter((p, i, a) => i > 0 || Math.hypot(p.x - c.x, p.z - c.z) > 1);
    if (!pts.length) return this;
    const R = o.radius || 14, v = o.speed || 7;
    const pl = new Planar(c.x, c.z, c.hdg);
    let s = turnToPoint(c.x, c.z, c.hdg, pts[0].x, pts[0].z, R) || turnToPoint(c.x, c.z, c.hdg, pts[0].x, pts[0].z, R * 0.4);
    let avail;
    if (s) { pl.arc(s.segs[0].R, s.segs[0].dir, s.segs[0].ang); avail = s.segs[1].len; } else { pl.h = bearing(c.x, c.z, pts[0].x, pts[0].z); avail = Math.hypot(pts[0].x - c.x, pts[0].z - c.z); }
    for (let i = 0; i < pts.length; i++) {
      const P0 = pts[i], N = pts[i + 1];
      if (!N) { pl.line(avail); break; }
      const h2 = bearing(P0.x, P0.z, N.x, N.z), d2 = Math.hypot(N.x - P0.x, N.z - P0.z), dl = dAng(pl.h, h2), ad = Math.abs(dl);
      if (ad < 0.5) { pl.line(avail); pl.h = h2; avail = d2; continue; }
      const tan = Math.tan(0.5 * Math.min(ad, 170) * DEG);
      let r = R, d = r * tan;
      const dMax = Math.min(avail, d2 * 0.5);
      if (d > dMax) { d = dMax; r = d / tan; }
      pl.line(avail - d); pl.arc(Math.max(r, 0.5), Math.sign(dl), ad); avail = d2 - d;
    }
    this._flyPlanar(pl, { ground: true, vC: v, vB: o.rolling || 0, aMax: 1.2 });
    this.f._throttle.ramp(c.t, c.t + 2, 0.25);
    return this;
  }
  /** Stay where the aircraft stands (on the ground) until a time. */
  park(until) {
    const c = this.c, t = T(until);
    if (!c || c.on !== 'ground') { this._problem('error', 'not_on_ground', 'park needs an aircraft on the ground'); return this; }
    if (t <= c.t) return this;
    const kp = this._open('ground');
    kp.push(t, c.x, c.y, c.z, 0, 0, 0);
    this.seg.heading.key(t, this._gh);
    this.c = { ...c, t, v: 0, vs: 0 };
    this._sync();
    return this;
  }
  /**
   * Take off from a runway / field.  The aircraft must stand at (or near) the start point; it is taxied there if not.
   * @param {object} o  start (point spec), heading (deg) or toward (point), tRelease (time), duration (s climb-out, default 22),
   *                    turn (deg clearing turn), from (time the aircraft exists, when this is the first manoeuvre)
   */
  runwayTakeoff(o) {
    const kit = this.kit, P = this.P, f = this.f, tR = T(o.tRelease);
    const st = kit.pt(o.start);
    const hdg = o.heading != null ? mod360(o.heading) : bearing(st.x, st.z, kit.pt(o.toward).x, kit.pt(o.toward).z);
    if (!this.c) this.onGround({ t: o.from != null ? T(o.from) : tR - 120, pos: st, heading: hdg });
    if (this.c.on !== 'ground') { this._problem('error', 'not_on_ground', 'runwayTakeoff needs an aircraft on the ground'); return this; }
    if (Math.hypot(this.c.x - st.x, this.c.z - st.z) > 2) {
      // line up: taxi to a point a little behind the start, then onto the runway heading
      this.taxi([[st.x - hdgX(hdg) * 18, st.z - hdgZ(hdg) * 18], [st.x, st.z]]);
    }
    if (this.c.t > tR + 0.01) this._problem('warning', 'late', `reaches the runway ${(this.c.t - tR).toFixed(0)} s after its release time`);
    const t0 = Math.max(tR, this.c.t);
    this.park(t0);
    const headwind = -(kit.wind.x * hdgX(hdg) + kit.wind.z * hdgZ(hdg));
    const rr = perf.runwayRun(this.type, this.load, headwind);
    const run = o.run || rr.run, vg = rr.groundSpeed, acc = (vg * vg) / (2 * run), tRun = (2 * run) / vg;
    const kp = this._open('ground');
    const cg = P.cgHeight, c = this.c;
    // if the aircraft does not yet point down the runway, swing onto the heading during the first seconds of the roll
    const dh = dAng(this._gh, hdg);
    const gy = (s) => kit.ground(c.x + hdgX(hdg) * s, c.z + hdgZ(hdg) * s) + cg;
    for (let i = 1, n = Math.max(6, Math.ceil(run / 15)); i <= n; i++) {
      const s = (run * i) / n, tau = Math.sqrt((2 * s) / acc), v = acc * tau;
      const slope = (gy(s + 3) - gy(s - 3)) / 6;
      kp.push(t0 + tau, c.x + hdgX(hdg) * s, gy(s), c.z + hdgZ(hdg) * s, v * hdgX(hdg), v * slope, v * hdgZ(hdg));
      this.seg.heading.key(t0 + tau, this._gh + dh * smooth(tau / Math.min(3, tRun)));
    }
    this._gh += dh;
    const pt = this.seg.pitch;
    pt.key(t0, P.groundPitch); pt.key(t0 + 0.3 * tRun, P.groundPitch); pt.key(t0 + 0.6 * tRun, Math.min(P.groundPitch, 2.5)); pt.key(t0 + tRun, Math.min(Math.max(P.groundPitch, 6), 6));
    this._cursorFromKnot('air');
    const cc = this.c, tLo = cc.t;
    const s0 = { t: tLo, x: cc.x, y: cc.y, z: cc.z, hdg, gam: 0, v: cc.v };
    const r = this._flyAway(s0, { headwind, deficit: 0, duration: o.duration, turn: o.turn, turnAfter: o.turnAfter });
    this._open('air', { fresh: true, blendIn: 0.8 });
    this._knots(r.knots.slice(1));
    const tEnd = this.c.t;
    f._phase.set(t0, 'takeoff'); f._phase.set(tEnd, 'cruise');
    f._throttle.ramp(t0 - 60, t0 - 50, 0.2); f._throttle.ramp(t0 - 2, t0, 1.0); f._throttle.ramp(tEnd, tEnd + 20, 0.8);
    if (P.gear === 'retract') f._gear.ramp(tLo + 3, tLo + 3 + P.gearTime, 0);
    this._event(t0, 'takeoff_roll', {}); this._event(tLo, 'liftoff', { run });
    this.low(f.segs[0].t0, tEnd, -50);
    this._log('runwayTakeoff', { tRelease: t0, tLiftoff: tLo, run, tRun, headwind, liftoffAirspeed: rr.liftoff });
    return this;
  }
  /**
   * Land on a runway / field: straight-in final on a steady glide path, flare, touchdown, roll-out.
   * @param {object} o  threshold (point spec: the touchdown point), heading (deg landing direction), tTouchdown (time; default as soon as possible),
   *                    glide (deg, default 3.5), finalLength (m, default 1500), rollout (m; default from perf), exitSpeed (m/s at the end of the roll, default 0)
   */
  runwayLanding(o) {
    const kit = this.kit, P = this.P, f = this.f;
    if (!this.c || this.c.on !== 'air') { this._problem('error', 'not_airborne', 'runwayLanding needs an airborne aircraft'); return this; }
    const th = kit.pt(o.threshold), hdg = mod360(o.heading), fx = hdgX(hdg), fz = hdgZ(hdg);
    const headwind = -(kit.wind.x * fx + kit.wind.z * fz);
    const vsL = perf.stallSpeed(this.type, this.load, true);
    const vApp = Math.max(8, 1.25 * vsL - headwind), vTd = Math.max(6, 1.07 * vsL - headwind);
    const Lf = o.finalLength || 1500, glide = Math.tan((o.glide || 3.5) * DEG), cg = P.cgHeight;
    const gy = kit.ground(th.x, th.z) + cg;
    const flareS = 90, flareH = 4.5;
    const yFaf = gy + flareH + (Lf - flareS) * glide;
    // time on final: glide at vApp, flare decelerating to vTd
    const tFinal = (Lf - flareS) / vApp + (2 * flareS) / (vApp + vTd);
    const faf = (tTd) => ({ x: th.x - fx * Lf, z: th.z - fz * Lf, y: yFaf, hdg, v: vApp, vs: -vApp * glide, t: tTd - tFinal });
    let tTd;
    if (o.tTouchdown == null) { const s = faf(0); tTd = this._asap(() => s, { speed: this.vCruise() }) + tFinal; } else tTd = T(o.tTouchdown);
    const tStart = this.c.t;
    this._connect(faf(tTd), {});
    const tFaf = this.c.t;
    const pl = new Planar(this.c.x, this.c.z, hdg).line(Lf);
    this._flyPlanar(pl, { marks: [{ s: Lf, t: tTd }], vB: vTd, altNodes: [[0, yFaf], [Lf - flareS, gy + flareH], [Lf, gy]], slopeB: -0.012, aMax: 2.5, maxDt: 3 });
    // roll-out on the wheels
    const roll = o.rollout || perf.landingRoll(this.type, vTd).run, vEx = o.exitSpeed || 0;
    const pl2 = new Planar(this.c.x, this.c.z, hdg).line(roll);
    const c = this.c;
    this.c = { ...c, on: 'ground', y: gy, vs: 0, hdg };
    const tA = c.t, dur = (2 * roll) / (vTd + vEx);
    const kp = this._open('ground', { fresh: true, blendIn: 0.5 });
    const dec = (vTd - vEx) / dur;
    for (let i = 1, n = Math.max(6, Math.ceil(roll / 15)); i <= n; i++) {
      const tau = (dur * i) / n, s = vTd * tau - 0.5 * dec * tau * tau, v = vTd - dec * tau;
      const x = c.x + fx * s, z = c.z + fz * s, y = kit.ground(x, z) + cg;
      const slope = (kit.ground(x + fx * 3, z + fz * 3) - kit.ground(x - fx * 3, z - fz * 3)) / 6;
      kp.push(tA + tau, x, y, z, v * fx, v * slope, v * fz);
      this.seg.heading.key(tA + tau, this._gh);
    }
    const pt = this.seg.pitch;
    pt.key(tA, Math.min(P.groundPitch, P.groundPitch * 0.8 + 1)); pt.key(tA + dur * 0.5, P.groundPitch);
    this._cursorFromKnot('ground');
    this.c.hdg = hdg;
    f.fate = { t: tTd, kind: 'landed', pos: [th.x, gy, th.z] };
    f._phase.set(Math.max(tStart, tFaf - 30), 'landing'); f._phase.set(tA + dur, 'deck');
    if (P.gear === 'retract') f._gear.ramp(tFaf - 15, tFaf - 15 + P.gearTime, 1);
    f._flaps.ramp(tFaf - 5, tFaf + 3, 1); f._flaps.ramp(tA + dur, tA + dur + 5, 0);
    f._throttle.ramp(tFaf - 10, tFaf, 0.35); f._throttle.ramp(tTd - 1.5, tTd, 0.05); f._throttle.ramp(tA + dur, tA + dur + 2, 0.15);
    this._event(tTd, 'touchdown', { runway: true });
    this.low(tFaf - 5, tA + dur + 1e6, -50);
    this._log('runwayLanding', { tTouchdown: tTd, tFinal: tFaf, vApproach: vApp, vTouchdown: vTd, rollout: roll, headwind });
    return this;
  }
  /** Shut down the engine at time t (propeller stops): state(t).throttle -> 0. */
  shutdown(t = this.c.t) { t = T(t); this.f._throttle.ramp(t, t + 6, 0); return this._event(t, 'shutdown', {}); }

  // =========================================================================================================
  /**
   * Finish: fixes t0 / t1, sorts events, adds the Flight to the plan and returns it.
   * @param {object} [o] until: extend a parked / deck-bound end state to this time
   */
  build(o = {}) {
    if (this.done) return this.f;
    const f = this.f, S = f.segs;
    if (!S.length) throw new Error(`[battle] flight ${f.id} has no segments`);
    if (o.until != null && this.c) {
      const t = T(o.until);
      if (this.c.on === 'ground') this.park(t);
      else if (this.c.on === 'deck' && this.c.deckSeg && this.c.deckSeg.t1 < t) this.c.deckSeg.t1 = t;
    }
    // drop empty path segments (a path opened and immediately superseded)
    f.segs = S.filter((s) => !(s.kind === 'path' && s.path.n < 2) || S.length === 1);
    f.t0 = f.segs[0].t0;
    f.t1 = f.segs[f.segs.length - 1].t1;
    if (f.fate && (f.fate.kind === 'shot_down' || f.fate.kind === 'crashed') && f.fate.t < f.t1) f.t1 = f.fate.t;
    f.events.sort((a, b) => a.t - b.t);
    f.lowWindows.sort((a, b) => a.t0 - b.t0);
    if (!f.fate) f.fate = null;
    f._si = 0;
    this.done = true;
    if (this.plan) this.plan.addFlight(f);
    return f;
  }
}

installAttack(FlightBuilder);

export { Flight, perf, ordnance, formations, geo, T, entityHeading, entityQuat, entityPoint, entityPointLevel, entityVelocity, entityLocal };
