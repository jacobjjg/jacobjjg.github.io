// BattlePlan: the single source of truth for who is where and what explodes when (ARCHITECTURE section 7).
// Built once (deterministically) by the battle system, then frozen.  Renderer-free.
//
//   plan.flights / flightById / parked / ordnance / impacts (sorted by t) / fires / strafes / aa
//   plan.impactsBetween(t0, t1)   plan.firesActive(t)
// plus what the builders and the consumers need on top of the contract:
//   adders that validate and normalise, groups, time / space queries, freeze(), registerEntities(registry).
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';

const IMPACT_KINDS = ['torpedo_hit', 'bomb_hit', 'bomb_water', 'bomb_ground', 'magazine_explosion', 'aircraft_crash', 'depth_charge', 'shell_splash', 'ramming'];      // ramming: a ship striking a submarine / another hull (no explosion, no aircraft)
const ORD_KINDS = ['torpedo', 'bomb800', 'bomb250', 'bomb60', 'depth_charge', 'shell'];
const FIRE_KINDS = ['ship', 'oil', 'aircraft', 'building', 'fuel'];
const CALIBERS = ['5in', '3in', '1.1in', '.50', '.30', 'rifle'];
const SURFACES = ['ship', 'water', 'ground', 'building', 'air'];
const PARK_FATES = ['burned', 'destroyed', 'damaged'];
const DEFAULT_SIZE = { torpedo_hit: 2.5, bomb_hit: 1, bomb_water: 1, bomb_ground: 1, magazine_explosion: 40, aircraft_crash: 0.8, depth_charge: 1.5, shell_splash: 0.08, ramming: 0.4 };
const DEFAULT_RATE = { '5in': 0.25, '3in': 0.3, '1.1in': 2.5, '.50': 9, '.30': 8, rifle: 0.3 };

const vec3 = (v, what) => {
  if (v == null) return null;
  const a = v.isVector3 ? [v.x, v.y, v.z] : Array.isArray(v) ? [+v[0], +v[1], +v[2]] : null;
  if (!a || !a.every(Number.isFinite)) throw new Error(`${what}: bad vector ${JSON.stringify(v)}`);
  return a;
};
const keys = (k, what) => {
  if (!Array.isArray(k) || !k.length) throw new Error(`${what}: keyframes [[t, value], ...] required`);
  const out = k.map((p) => [T(p[0]), Math.min(1, Math.max(0, +p[1]))]).sort((a, b) => a[0] - b[0]);
  if (!out.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) throw new Error(`${what}: bad keyframes`);
  return out;
};
/** Linear interpolation of [[t, v], ...] keyframes (clamped). */
export function keyAt(k, t) {
  if (t <= k[0][0]) return k[0][1];
  const n = k.length;
  if (t >= k[n - 1][0]) return k[n - 1][1];
  let lo = 0, hi = n - 2;
  while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (k[mid][0] <= t) lo = mid; else hi = mid - 1; }
  const a = k[lo], b = k[lo + 1];
  return a[1] + (b[1] - a[1]) * ((t - a[0]) / (b[0] - a[0] || 1));
}
const lowerBound = (arr, t, key) => { let lo = 0, hi = arr.length; while (lo < hi) { const mid = (lo + hi) >> 1; if (arr[mid][key] < t) lo = mid + 1; else hi = mid; } return lo; };

export class BattlePlan {
  /** @param {object} [o] strict: throw on invalid input instead of recording a problem (node checks) */
  constructor(o = {}) {
    this.flights = []; this.flightById = new Map();
    this.parked = []; this.ordnance = []; this.impacts = []; this.fires = []; this.strafes = []; this.aa = [];
    this.groups = new Map();
    this.ordnanceById = new Map(); this.impactById = new Map();
    this.problems = [];          // build-time problems: { severity: 'error' | 'warning' | 'info', code, id, t, msg }
    this.sources = [];           // which builder modules contributed
    this.strict = !!o.strict;
    this.frozen = false;
    this.wind = null;            // THREE.Vector3 fixed for the whole plan (set by the kit)
    this.t0 = Infinity; this.t1 = -Infinity;
    this._seq = {};
    this._ids = new Set();
    this._active = { t: NaN, list: [] };
    this._fires = { t: NaN, list: [] };
    this._aim = { t: NaN, n: 0, list: [] };
    this._firesT0 = [];
  }

  // ---- helpers --------------------------------------------------------------------------------------------
  _fail(what, e) {
    const msg = `${what}: ${e && e.message ? e.message : e}`;
    if (this.strict) throw new Error(`[plan] ${msg}`);
    this.problems.push({ severity: 'error', code: 'invalid', id: null, t: null, msg });
    if (typeof console !== 'undefined' && this.problems.length < 40) console.warn(`[plan] ${msg}`);
    return null;
  }
  _guard() { if (this.frozen) throw new Error('[plan] the plan is frozen - add everything before freeze()'); }
  /** Next free id with a prefix: nextId('imp') -> 'imp_0001'. */
  nextId(prefix) {
    let id;
    do { const n = (this._seq[prefix] = (this._seq[prefix] || 0) + 1); id = `${prefix}_${String(n).padStart(4, '0')}`; } while (this._ids.has(id));
    return id;
  }
  _claim(id, what) {
    if (typeof id !== 'string' || !/^[a-z0-9_]+$/.test(id)) throw new Error(`${what}: id must be lowercase snake_case (got ${JSON.stringify(id)})`);
    if (this._ids.has(id)) throw new Error(`${what}: duplicate id "${id}"`);
    this._ids.add(id);
    return id;
  }
  _span(t0, t1) { if (t0 < this.t0) this.t0 = t0; if (t1 > this.t1) this.t1 = t1; }

  // ---- adders ---------------------------------------------------------------------------------------------
  /** Add a built Flight (FlightBuilder.build() does this).  Registers it with its group when the group exists. */
  addFlight(f) {
    this._guard();
    try {
      if (!f || typeof f.getPosition !== 'function') throw new Error('not a Flight');
      this._claim(f.id, 'flight');
      if (!(f.t1 > f.t0)) throw new Error(`flight ${f.id}: empty time span`);
      this.flights.push(f); this.flightById.set(f.id, f);
      this._span(f.t0, f.t1);
      if (f.group) {
        let g = this.groups.get(f.group);
        if (!g) g = this.addGroup({ id: f.group, name: f.group, side: f.side, wave: f.wave, role: f.role, unit: f.unit });
        if (g) { g.memberIds.push(f.id); if (!g.leaderId) g.leaderId = f.id; }
      }
      return f;
    } catch (e) { return this._fail('addFlight', e); }
  }
  /**
   * Declare a group (a carrier's torpedo unit, a section of P-40s ...).  Members attach themselves through flight.group.
   * @param {object} g  id, name, side, wave, role, unit, leaderId (default: the first member added), info
   */
  addGroup(g) {
    this._guard();
    try {
      if (this.groups.has(g.id)) { Object.assign(this.groups.get(g.id), { ...g, memberIds: this.groups.get(g.id).memberIds }); return this.groups.get(g.id); }
      this._claim(g.id, 'group');
      const rec = { id: g.id, name: g.name || g.id, side: g.side || null, wave: g.wave != null ? g.wave : null, role: g.role || null, unit: g.unit || null, leaderId: g.leaderId || null, memberIds: [], info: g.info || {} };
      this.groups.set(rec.id, rec);
      return rec;
    } catch (e) { return this._fail('addGroup', e); }
  }
  /**
   * Aircraft that never fly: on the ground, on a ramp, moored.
   * @param {object} p  id, type, base (entity id of the field), pos [x, y, z] (wheels on the ground), heading (deg), fate: { t, kind } | null, side, name, info
   */
  addParked(p) {
    this._guard();
    try {
      const rec = {
        id: this._claim(p.id || this.nextId('parked'), 'parked'), type: p.type, base: p.base || null, pos: vec3(p.pos, 'parked.pos'), heading: (((+p.heading || 0) % 360) + 360) % 360,
        fate: null, side: p.side || 'us', name: p.name || null, info: p.info || {},
      };
      if (!rec.type) throw new Error(`parked ${rec.id}: type required`);
      if (p.fate) {
        if (!PARK_FATES.includes(p.fate.kind)) throw new Error(`parked ${rec.id}: fate.kind must be one of ${PARK_FATES.join(', ')}`);
        rec.fate = { t: T(p.fate.t), kind: p.fate.kind };
        if (!Number.isFinite(rec.fate.t)) throw new Error(`parked ${rec.id}: fate.t`);
      }
      this.parked.push(rec);
      return rec;
    } catch (e) { return this._fail('addParked', e); }
  }
  /** Add an Ordnance (objects from ordnance.js, or any object with the contract fields and getters). */
  addOrdnance(o) {
    this._guard();
    try {
      if (!o || typeof o.getPosition !== 'function') throw new Error('not an Ordnance');
      if (!o.id) o.id = this.nextId('ord');
      this._claim(o.id, 'ordnance');
      if (!ORD_KINDS.includes(o.kind)) throw new Error(`ordnance ${o.id}: unknown kind ${o.kind}`);
      if (!(o.t1 >= o.t0)) throw new Error(`ordnance ${o.id}: t1 < t0`);
      o.p0 = vec3(o.p0, 'ordnance.p0'); o.v0 = vec3(o.v0, 'ordnance.v0'); o.p1 = vec3(o.p1, 'ordnance.p1');
      if (!['hit', 'near_miss', 'miss', 'dud'].includes(o.result)) throw new Error(`ordnance ${o.id}: result ${o.result}`);
      if (o.tw === undefined) o.tw = null;
      this.ordnance.push(o); this.ordnanceById.set(o.id, o);
      this._span(o.t0, o.t1);
      return o;
    } catch (e) { return this._fail('addOrdnance', e); }
  }
  /**
   * @param {object} i  t, kind, pos [x,y,z], targetId, surface, size, ordnanceId, note, local ([x,y,z] in the target's model space, optional), id
   */
  addImpact(i) {
    this._guard();
    try {
      const rec = {
        id: this._claim(i.id || this.nextId('imp'), 'impact'), t: T(i.t), kind: i.kind, pos: vec3(i.pos, 'impact.pos'), targetId: i.targetId || null,
        surface: i.surface || (i.kind === 'bomb_water' || i.kind === 'depth_charge' || i.kind === 'shell_splash' ? 'water' : i.kind === 'bomb_ground' ? 'ground' : 'ship'),
        size: i.size != null ? +i.size : DEFAULT_SIZE[i.kind], ordnanceId: i.ordnanceId || null, note: i.note || '', local: i.local ? vec3(i.local, 'impact.local') : null, by: i.by || null,
      };
      if (!Number.isFinite(rec.t)) throw new Error(`impact ${rec.id}: t`);
      if (!IMPACT_KINDS.includes(rec.kind)) throw new Error(`impact ${rec.id}: unknown kind ${rec.kind}`);
      if (!SURFACES.includes(rec.surface)) throw new Error(`impact ${rec.id}: unknown surface ${rec.surface}`);
      if (!(rec.size > 0)) throw new Error(`impact ${rec.id}: size`);
      if (!rec.by && rec.ordnanceId && this.ordnanceById.has(rec.ordnanceId)) rec.by = this.ordnanceById.get(rec.ordnanceId).by || null;
      this.impacts.push(rec); this.impactById.set(rec.id, rec);
      this._span(rec.t, rec.t);
      return rec;
    } catch (e) { return this._fail('addImpact', e); }
  }
  /**
   * bt3: give an Impact the id of the ship record it delivers (before freeze).  The old automatic id is never reused
   * (it stays claimed) and is listed in plan.renamedImpacts { oldId: newId }.
   */
  renameImpact(oldId, newId) {
    this._guard();
    const im = this.impactById.get(oldId);
    if (!im) return null;
    this._claim(newId, 'impact');
    this.impactById.delete(oldId); im.id = newId; this.impactById.set(newId, im);
    (this.renamedImpacts = this.renamedImpacts || {})[oldId] = newId;
    return im;
  }
  /**
   * @param {object} f  t0, t1, attach (entity id | null), local [x,y,z] (model space, when attached), pos [x,y,z] (global, when not),
   *                    kind, radius (m), intensity [[t, 0..1], ...], smoke (0..1), plume (m), id, note
   */
  addFire(f) {
    this._guard();
    try {
      const rec = {
        id: this._claim(f.id || this.nextId('fire'), 'fire'), t0: T(f.t0), t1: T(f.t1), attach: f.attach || null,
        local: f.local ? vec3(f.local, 'fire.local') : null, pos: f.pos ? vec3(f.pos, 'fire.pos') : null, kind: f.kind || 'ship',
        radius: f.radius != null ? +f.radius : 8, intensity: null, smoke: f.smoke != null ? Math.min(1, Math.max(0, +f.smoke)) : 0.8, plume: f.plume != null ? +f.plume : 150, note: f.note || '',
      };
      if (!(rec.t1 > rec.t0)) throw new Error(`fire ${rec.id}: t1 must be after t0`);
      if (!FIRE_KINDS.includes(rec.kind)) throw new Error(`fire ${rec.id}: unknown kind ${rec.kind}`);
      if (rec.attach ? !rec.local : !rec.pos) throw new Error(`fire ${rec.id}: ${rec.attach ? 'local' : 'pos'} required`);
      rec.intensity = f.intensity ? keys(f.intensity, `fire ${rec.id}`) : [[rec.t0, 0], [rec.t0 + Math.min(30, (rec.t1 - rec.t0) * 0.1), 1], [rec.t1 - Math.min(120, (rec.t1 - rec.t0) * 0.3), 0.8], [rec.t1, 0]];
      this.fires.push(rec);
      this._span(rec.t0, rec.t1);
      return rec;
    } catch (e) { return this._fail('addFire', e); }
  }
  /** @param {object} s  id, by (flight id), t0, t1, p0 [x,y,z], p1 [x,y,z], targetId */
  addStrafe(s) {
    this._guard();
    try {
      const rec = { id: this._claim(s.id || this.nextId('strafe'), 'strafe'), by: s.by || null, t0: T(s.t0), t1: T(s.t1), p0: vec3(s.p0, 'strafe.p0'), p1: vec3(s.p1, 'strafe.p1'), targetId: s.targetId || null };
      if (!(rec.t1 > rec.t0)) throw new Error(`strafe ${rec.id}: t1 must be after t0`);
      this.strafes.push(rec);
      this._span(rec.t0, rec.t1);
      return rec;
    } catch (e) { return this._fail('addStrafe', e); }
  }
  /**
   * @param {object} a  id, attach (entity id | null), local | pos, caliber, activity [[t, 0..1], ...], rate (rounds per s at activity 1), side, note
   */
  addAASite(a) {
    this._guard();
    try {
      const rec = {
        id: this._claim(a.id || this.nextId('aa'), 'aa'), attach: a.attach || null, local: a.local ? vec3(a.local, 'aa.local') : null, pos: a.pos ? vec3(a.pos, 'aa.pos') : null,
        caliber: a.caliber, activity: keys(a.activity, 'aa.activity'), rate: a.rate != null ? +a.rate : DEFAULT_RATE[a.caliber], side: a.side || 'us', note: a.note || '',
      };
      if (!CALIBERS.includes(rec.caliber)) throw new Error(`aa ${rec.id}: unknown caliber ${rec.caliber}`);
      if (rec.attach ? !rec.local : !rec.pos) throw new Error(`aa ${rec.id}: ${rec.attach ? 'local' : 'pos'} required`);
      this.aa.push(rec);
      return rec;
    } catch (e) { return this._fail('addAASite', e); }
  }

  // ---- freeze ---------------------------------------------------------------------------------------------
  /** Sort and index everything.  After this the plan is read-only. */
  freeze() {
    if (this.frozen) return this;
    // kinematic finish of every flight (flightkit_flight.js Flight.finalize): C1 formation joins, rate-limited bank
    if (!this.raw) for (const f of this.flights) if (typeof f.finalize === 'function') f.finalize();
    this.flights.sort((a, b) => a.t0 - b.t0 || (a.id < b.id ? -1 : 1));
    this.ordnance.sort((a, b) => a.t0 - b.t0 || (a.id < b.id ? -1 : 1));
    this.impacts.sort((a, b) => a.t - b.t || (a.id < b.id ? -1 : 1));
    this.fires.sort((a, b) => a.t0 - b.t0 || (a.id < b.id ? -1 : 1));
    this.strafes.sort((a, b) => a.t0 - b.t0 || (a.id < b.id ? -1 : 1));
    this.parked.sort((a, b) => (a.id < b.id ? -1 : 1));
    this.aa.sort((a, b) => (a.id < b.id ? -1 : 1));
    for (const g of this.groups.values()) {
      g.memberIds = g.memberIds.filter((id) => this.flightById.has(id));
      if (!g.leaderId || !this.flightById.has(g.leaderId)) g.leaderId = g.memberIds[0] || null;
      g.count = g.memberIds.length;
    }
    // per-kind time indices
    this._flightT1Max = prefixMax(this.flights, 't1');
    this._ordT1Max = prefixMax(this.ordnance, 't1');
    this._fireT1Max = prefixMax(this.fires, 't1');
    this._strafeT1Max = prefixMax(this.strafes, 't1');
    if (!Number.isFinite(this.t0)) { this.t0 = 0; this.t1 = 0; }
    this.frozen = true;
    return this;
  }

  // ---- contract queries -----------------------------------------------------------------------------------
  /** Impacts with t0 <= t < t1, in time order (binary search). */
  impactsBetween(t0, t1) {
    const a = this.impacts, i0 = lowerBound(a, t0, 't'), i1 = lowerBound(a, t1, 't');
    return i1 > i0 ? a.slice(i0, i1) : EMPTY;
  }
  /** Fires burning at t (t0 <= t <= t1).  The returned array is cached per t: do not modify it. */
  firesActive(t) {
    const c = this._fires;
    if (c.t === t) return c.list;
    c.t = t; c.list = window_(this.fires, this._fireT1Max, t);
    return c.list;
  }
  /** Intensity (0..1) of a fire at t. */
  fireIntensity(fire, t) { return t < fire.t0 || t > fire.t1 ? 0 : keyAt(fire.intensity, t); }
  /** Activity (0..1) of an AA site at t. */
  aaActivity(site, t) { return keyAt(site.activity, t); }

  /**
   * What an AA site is shooting at: the enemy aircraft it would engage at time t (deterministic; a pure function of t).
   * Heavy guns (5in, 3in) take aircraft above 350 m out to 9 / 7 km slant range - the level bombers at 3,000 m during the
   * second wave are what puts their bursts high over the harbor; machine guns and rifles take what passes within 1.6 km / 800 m.
   * @param {object} site   an entry of plan.aa      @param {number} t
   * @param {object} [o]    registry (to place attached sites; default the one given to registerEntities), out: { pos: Vector3 }
   * @returns {{ flight, pos: Vector3 (the aircraft), range, alt }|null} null when the site is silent or nothing is in reach
   */
  aaAim(site, t, o = {}) {
    if (keyAt(site.activity, t) <= 0.02) return null;
    const reg = o.registry || this._registry, heavy = site.caliber === '5in' || site.caliber === '3in';
    const reach = site.caliber === '5in' ? 9000 : site.caliber === '3in' ? 7000 : site.caliber === '1.1in' ? 3000 : site.caliber === '.50' ? 1600 : 800, minAlt = heavy ? 350 : 0;
    let sx, sy, sz;
    if (site.attach) { const e = reg ? reg.get(site.attach) : null; if (!e) return null; e.getPosition(t, _p2); sx = _p2.x; sy = _p2.y + (site.local ? site.local[1] : 0); sz = _p2.z; }      // the ship's own position is near enough for choosing a target
    else { sx = site.pos[0]; sy = site.pos[1]; sz = site.pos[2]; }
    const enemy = site.side === 'jp' ? 'us' : 'jp';
    // The choice is made once per whole second of sim time (a pure function of floor(t): seeking gives the same answer),
    // from one scan of everything airborne that all sites share; within that second a call costs one getPosition.
    const tq = Math.floor(t);
    if (site._aq !== tq) {
      const C = this._aim;
      if (C.t !== tq) {
        C.t = tq; C.n = 0;
        for (const f of this.activeFlights(tq)) {
          const ph = f.phaseAt(tq);
          if (ph === 'deck' || ph === 'gone') continue;
          f.getPosition(tq, _p);
          const k = C.n++, a = C.list[k] || (C.list[k] = { f: null, x: 0, y: 0, z: 0, h: 0 });
          a.f = f; a.x = _p.x; a.y = _p.y; a.z = _p.z; a.h = f._aimH != null ? f._aimH : (f._aimH = hashId(f.id));
        }
      }
      let best = null, bd = Infinity, n = 0;
      // each site prefers its own aircraft among those in reach (a hash of site, aircraft and a six-second slot spreads the
      // fire over the raid); the heavy guns favour what flies high - the horizontal bombers
      const h = (site._h != null ? site._h : (site._h = hashId(site.id))), slot = Math.imul(Math.floor(tq / 6), 2654435761);
      for (let k = 0; k < C.n; k++) {
        const a = C.list[k];
        if (a.f.side !== enemy || a.y - sy < minAlt) continue;
        const d = Math.hypot(a.x - sx, a.y - sy, a.z - sz);
        if (d > reach) continue;
        const sc = d * (0.6 + 0.8 * (((h ^ a.h ^ slot) >>> 8) & 255) / 255) * (heavy && a.y > 1800 ? 0.45 : 1);
        n++;
        if (sc < bd) { bd = sc; best = a.f; }
      }
      site._aq = tq; site._af = best; site._an = n;
    }
    const f = site._af;
    if (!f || t < f.t0 || t > f.t1) return null;
    f.getPosition(t, _p);
    const out = o.out || {};
    out.flight = f; out.pos = (out.pos || new THREE.Vector3()).copy(_p); out.range = Math.hypot(_p.x - sx, _p.y - sy, _p.z - sz); out.alt = _p.y; out.inReach = site._an;
    return out;
  }

  // ---- convenience queries ---------------------------------------------------------------------------------
  /** Flights with t0 <= t <= t1.  Cached per t (the battle system refreshes it every frame): do not modify. */
  activeFlights(t) {
    const c = this._active;
    if (c.t === t) return c.list;
    c.t = t; c.list = window_(this.flights, this._flightT1Max, t);
    return c.list;
  }
  /** Ordnance in flight / running at t. */
  ordnanceActive(t) { return window_(this.ordnance, this._ordT1Max, t); }
  /** Strafing bursts in progress at t. */
  strafesActive(t) { return window_(this.strafes, this._strafeT1Max, t); }
  flightsOfGroup(id) { const g = this.groups.get(id); return g ? g.memberIds.map((m) => this.flightById.get(m)) : []; }
  /**
   * The n active flights nearest to a point at time t.
   * @param {THREE.Vector3|number[]} pos   @param {number} t   @param {number} [n=1]   @param {'us'|'jp'|'civ'|null} [side]
   * @returns {Array<{flight, dist}>} nearest first
   */
  nearestFlights(pos, t, n = 1, side = null) {
    const px = pos.isVector3 ? pos.x : pos[0], py = pos.isVector3 ? pos.y : pos[1], pz = pos.isVector3 ? pos.z : pos[2];
    const out = [];
    for (const f of this.activeFlights(t)) {
      if (side && f.side !== side) continue;
      f.getPosition(t, _p);
      const d = Math.hypot(_p.x - px, _p.y - py, _p.z - pz);
      if (out.length < n) { out.push({ flight: f, dist: d }); out.sort(byDist); }
      else if (d < out[n - 1].dist) { out[n - 1] = { flight: f, dist: d }; out.sort(byDist); }
    }
    return out;
  }

  // ---- entities --------------------------------------------------------------------------------------------
  /**
   * Register every flight (kind 'aircraft') and every group (kind 'group') with the app registry.
   * Group position = the leader while he is active, else the centroid of the active members (else the last known).
   */
  registerEntities(registry) {
    this._registry = registry;
    for (const f of this.flights) registry.add(f);
    for (const g of this.groups.values()) {
      if (!g.memberIds.length) continue;
      registry.add(groupEntity(this, g));
    }
    return this;
  }
}

const EMPTY = Object.freeze([]);
const _p = new THREE.Vector3(), _p2 = new THREE.Vector3();
const hashId = (s) => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const byDist = (a, b) => a.dist - b.dist;
function prefixMax(arr, key) { const out = new Float64Array(arr.length); let m = -Infinity; for (let i = 0; i < arr.length; i++) { if (arr[i][key] > m) m = arr[i][key]; out[i] = m; } return out; }
/** Items (sorted by t0) alive at t.  prefMax[i] = max t1 of items 0..i lets the scan stop early going backwards. */
function window_(arr, prefMax, t) {
  let hi = lowerBound(arr, t + 1e-9, 't0'); // first index with t0 > t
  const out = [];
  for (let i = hi - 1; i >= 0; i--) {
    if (prefMax && prefMax[i] < t) break;
    if (arr[i].t1 >= t) out.push(arr[i]);
  }
  return out.reverse();
}

function groupEntity(plan, g) {
  const members = g.memberIds.map((id) => plan.flightById.get(id));
  const leader = plan.flightById.get(g.leaderId) || members[0];
  const t0 = Math.min(...members.map((m) => m.t0)), t1 = Math.max(...members.map((m) => m.t1));
  const tmp = new THREE.Vector3();
  const getPosition = (t, out = new THREE.Vector3()) => {
    if (leader.isActive(t)) return leader.getPosition(t, out);
    let n = 0; out.set(0, 0, 0);
    for (const m of members) if (m.isActive(t)) { out.add(m.getPosition(t, tmp)); n++; }
    if (n) return out.multiplyScalar(1 / n);
    return leader.getPosition(t, out);
  };
  return {
    id: g.id, kind: 'group', side: g.side, name: g.name, radius: 60 + 25 * Math.sqrt(members.length),
    getPosition,
    getVelocity: (t, out = new THREE.Vector3()) => {
      if (leader.isActive(t)) return leader.getVelocity(t, out);
      for (const m of members) if (m.isActive(t)) return m.getVelocity(t, out);
      return out.set(0, 0, 0);
    },
    getQuaternion: (t, out = new THREE.Quaternion()) => {
      if (leader.isActive(t)) return leader.getQuaternion(t, out);
      for (const m of members) if (m.isActive(t)) return m.getQuaternion(t, out);
      return leader.getQuaternion(t, out);
    },
    isActive: (t) => t >= t0 && t <= t1,
    info: { ...g.info, wave: g.wave, role: g.role, unit: g.unit, count: members.length, leaderId: g.leaderId, memberIds: g.memberIds.slice() },
    group: g,
  };
}

export { IMPACT_KINDS, ORD_KINDS, FIRE_KINDS, CALIBERS, SURFACES };
