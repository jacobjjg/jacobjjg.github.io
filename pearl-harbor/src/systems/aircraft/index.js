// Aircraft system (id "aircraft", update order 40): draws every aircraft of app.plan from sim time alone.
//
//   each frame:  flights active at app.time.sim  ->  AircraftRenderer.add({ position/quaternion from the flight's getters,
//                markings from its fields, load / gear / flaps / hook / dive brakes / propeller from state(t) })
//                plan.parked                      ->  static instances, swapped to a wreck variant at fate.t
//                flights that ended on land       ->  left where they stopped ('landed') or as a wreck ('crashed' / 'shot_down')
//   extras:      gun muzzle flashes while state(t).firing, exhaust flames before sunrise (glints.js, one draw call)
//
// Nothing is remembered between frames: a seek shows the right aircraft, loads and wrecks on the first frame.
// Public API and the kit / renderer documentation: README.md.
import * as THREE from 'three';
import { AircraftRenderer, AIRCRAFT_TYPES, resolveType, resolveVariant, buildAircraft } from './renderer.js';
import { CARRIERS } from './palette.js';
import { Glints } from './glints.js';
import { attitudeQuat, vecToHeading } from '../../core/geo.js';
import { hash3, hashString } from '../../core/math.js';

/** Tunables (change at run time through app.getSystem('aircraft').tuning). */
export const TUNING = {
  heroRange: 1.25,        // aircraft closer than (hero LOD distance x this) are handed to the renderer nearest-first
  shadowAgl: 260,         // m above the ground below which aircraft cast shadows
  shadowRange: 3500,      // m from the camera
  glintRange: 2200,       // m: muzzle flashes
  exhaustRange: 700,      // m: exhaust flames
  exhaustDay: 0.6,        // env.dayFactor above which exhaust flames are invisible
  idleProp: 0.28,         // renderer `prop` value of an idling engine (blades still visible through a faint disc)
};

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _a = new THREE.Vector3();
const STRIPES = { hikotaicho: 3, buntaicho: 2, shotaicho: 1 };
const DEAD_ON_LAND = { crashed: 1, shot_down: 1 };

/**
 * Marking variant of a flight for the AircraftRenderer.
 *   unit   -> carrier (Japanese: 'akagi' ... picks the tail-code prefix and fuselage bands) / squadron text (US, only short codes)
 *   tail   -> tail code ('AI-311', 'DI-301') or number ('160')
 *   leader stripes: info.stripes (0..3) or info.command ('hikotaicho' | 'buntaicho' | 'shotaicho'); otherwise 2 for the
 *            leader of a plan group, 1 for a flight that other flights name as their leader, 0 for wingmen
 *   scheme -> info.scheme (see palette.js SCHEMES)
 */
export function variantFor(f, plan, leaders) {
  const info = f.info || {};
  const v = { seed: f.id };
  const unit = f.unit ? String(f.unit).toLowerCase() : '';
  const side = f.side || (AIRCRAFT_TYPES[resolveType(f.type)] || {}).side;
  const tail = f.tail != null ? String(f.tail) : '';
  if (side === 'jp') {
    if (info.carrier || CARRIERS[unit]) v.carrier = info.carrier || unit;
    if (/[A-Za-z]/.test(tail)) v.code = tail.toUpperCase(); else if (tail !== '') v.number = +tail;
    let s = info.stripes != null ? info.stripes | 0 : (STRIPES[info.command] || 0);
    if (info.stripes == null && !info.command) {
      const g = f.group && plan && plan.groups ? plan.groups.get(f.group) : null;
      if (g && g.leaderId === f.id && g.memberIds && g.memberIds.length > 1) s = 2;
      else if (!f.leader && leaders && leaders.has(f.id)) s = 1;
    }
    v.leader = s;
  } else {
    const code = info.unitCode || (unit && unit.length <= 4 && /^[a-z0-9-]+$/.test(unit) ? unit : null);
    if (code) v.unit = String(code).toUpperCase();
    if (/[A-Za-z-]/.test(tail) && tail.length > 4) v.code = tail.toUpperCase(); else if (tail !== '') v.number = tail;
  }
  if (info.scheme) v.scheme = info.scheme;
  return v;
}

const system = {
  id: 'aircraft',
  tuning: TUNING,
  types: AIRCRAFT_TYPES,
  buildAircraft, resolveVariant, variantFor,
  renderer: null,
  glints: null,
  plan: null,
  /** per-frame numbers: flights drawn, parked drawn, static (landed / wrecks), glints, cpuMs (whole update), plus renderer stats under .renderer */
  stats: { flights: 0, parked: 0, static: 0, glints: 0, cpuMs: 0, renderer: null },

  async init(app) {
    this._app = app;
    this._caps = { default: 32 };
    this._make(app);
    this._onPlan = (plan) => this._bind(app, plan || app.plan);
    app.events.on('plan-ready', this._onPlan);
    this._bind(app, app.plan);
  },

  _make(app, total = 0) {
    if (this.renderer) this.renderer.dispose();
    if (this.glints) this.glints.dispose();
    this.renderer = new AircraftRenderer(app, { capacityPerType: this._caps, maxAircraft: Math.max(1024, total + 64), shadows: 'near' });
    this.glints = new Glints(app, 512);
    app.world.add(this.glints.mesh);
    this.stats.renderer = this.renderer.stats;
  },

  /** (Re)build the per-plan tables.  Called on init, on 'plan-ready' and whenever app.plan is replaced. */
  _bind(app, plan) {
    this.plan = plan || null;
    this._recs = new Map(); this._parked = []; this._static = [];
    if (!plan) return;
    const H = app.height, warned = new Set();
    const counts = {};
    const typeOf = (t, id) => {
      const r = resolveType(t);
      if (!r && !warned.has(t)) { warned.add(t); console.warn(`[aircraft] unknown aircraft type "${t}" (${id}) - not drawn`); }
      if (r) counts[r] = (counts[r] || 0) + 1;
      return r;
    };
    const leaders = new Set();
    for (const f of plan.flights || []) if (f.leader) leaders.add(f.leader);
    for (const f of plan.flights || []) {
      const type = typeOf(f.type, f.id);
      if (!type) continue;
      const T = AIRCRAFT_TYPES[type];
      const rec = { f, type, variant: variantFor(f, plan, leaders), seed: hashString(f.id) & 0xffff, guns: null, exh: null };
      this._recs.set(f, rec);
      // what is left on the ground after the sortie
      const fate = f.fate;
      if (fate && (fate.kind === 'landed' || DEAD_ON_LAND[fate.kind])) {
        try {
          const p = f.getPosition(f.t1, new THREE.Vector3());
          const onLand = !H || !H.isWater(p.x, p.z);
          if (fate.kind === 'landed' && onLand) {
            this._static.push({ t: f.t1, type, position: p, quaternion: f.getQuaternion(f.t1, new THREE.Quaternion()), variant: rec.variant, wreck: 0, gear: 1 });
            counts[type]++;
          } else if (DEAD_ON_LAND[fate.kind] && onLand && T.ground) {
            const gy = H ? H.at(p.x, p.z) : p.y;
            if (p.y - gy < 30) {     // it reached the ground (an aircraft that blew up in the air leaves nothing)
              f.getVelocity(f.t1 - 0.5, _v);
              const hdg = _v.x * _v.x + _v.z * _v.z > 1 ? vecToHeading(_v.x, _v.z) : (hashString(f.id) % 360);
              p.y = gy + T.ground.y;
              this._static.push({ t: f.t1, type, position: p, quaternion: attitudeQuat(hdg, T.ground.pitch, 0, new THREE.Quaternion()), variant: rec.variant, wreck: 2, gear: 1 });
              counts[type]++;
            }
          }
        } catch (e) { /* a flight without a usable end state leaves nothing */ }
      }
    }
    for (const p of plan.parked || []) {
      const type = typeOf(p.type, p.id);
      if (!type) continue;
      const T = AIRCRAFT_TYPES[type];
      const afloat = T.floatplane && T.water && H && H.isWater(p.pos[0], p.pos[2]);
      const rest = afloat ? T.water : (T.ground || { y: 1.5, pitch: 0 });
      const info = p.info || {};
      const v = { seed: p.id };
      if (info.unitCode) v.unit = info.unitCode;
      if (info.tail != null) { if (T.side === 'jp') v.code = String(info.tail); else v.number = info.tail; }
      else if (T.side !== 'jp') v.number = 10 + (hashString(p.id) % 89);
      if (info.scheme) v.scheme = info.scheme;
      this._parked.push({
        type, position: new THREE.Vector3(p.pos[0], p.pos[1] + rest.y, p.pos[2]), quaternion: attitudeQuat(p.heading, rest.pitch, 0, new THREE.Quaternion()),
        variant: v, tFate: p.fate ? p.fate.t : Infinity, wreck: p.fate ? (p.fate.kind === 'burned' ? 1 : p.fate.kind === 'destroyed' ? 2 : 0) : 0,
        beach: !!T.floatplane && !afloat, gear: afloat ? 0 : 1,
      });
    }
    // renderer capacity: per type what the plan can ever show at once
    let need = false, total = 0;
    for (const id in counts) { const c = counts[id] + 8; total += counts[id]; if ((this._caps[id] || 0) < c) { this._caps[id] = c; if (this.renderer.types.has(id)) need = true; } }
    if (need || total + 64 > this.renderer.max) this._make(app, total);
  },

  _anchors(rec) {
    if (rec.guns) return;
    const A = AIRCRAFT_TYPES[rec.type].anchors || {};
    rec.guns = A.guns || [];
    let ex = (A.exhausts || []).slice();
    for (const e of A.exhausts || []) if (Math.abs(e[0]) > 0.05 && !ex.some((o) => Math.abs(o[0] + e[0]) < 0.02 && Math.abs(o[2] - e[2]) < 0.02)) ex.push([-e[0], e[1], e[2]]);
    if (!ex.length) ex = (A.engines || []).map((e) => [e[0], e[1] - 0.55, e[2] + 1.1]);
    rec.exh = ex;
  },

  update(app) {
    const r = this.renderer;
    if (!r) return;
    if (app.plan !== this.plan) this._bind(app, app.plan);
    const t0 = performance.now();
    const plan = this.plan, t = app.time.sim, cam = app.camera.position, H = app.height, TU = this.tuning;
    const st = this.stats;
    r.begin();
    // glints are written relative to their own anchor near the camera (floating-origin rule)
    const gm = this.glints.mesh.position.set(Math.round(cam.x / 1024) * 1024, Math.round(cam.y / 1024) * 1024, Math.round(cam.z / 1024) * 1024);
    this.glints.begin(gm);
    st.flights = st.parked = st.static = 0;
    const low = this._low || (this._low = new Set());
    low.clear();
    const near = this._near || (this._near = []);
    near.length = 0;
    if (plan && app.worldVisible !== false) {
      const resY = app.uniforms.uResolution.value.y || 720;
      const pxK = resY / (2 * Math.tan((app.camera.fov * Math.PI) / 360));
      const heroK = (pxK / r.lodPx.hero) * TU.heroRange;       // hero distance = span * heroK
      const o = this._o || (this._o = { type: '', position: _p, quaternion: _q, variant: null, load: null, gear: 0, prop: 1, wreck: 0, flaps: 0, brake: 0, canopy: 0, hook: 0, crew: undefined, beach: false });
      // ---- flights -----------------------------------------------------------------------------------
      const act = plan.activeFlights ? plan.activeFlights(t) : plan.flights;
      for (let i = 0; i < act.length; i++) {
        const f = act[i], rec = this._recs.get(f);
        if (!rec || t < f.t0 || t > f.t1) continue;
        f.getPosition(t, _p);
        const dx = _p.x - cam.x, dy = _p.y - cam.y, dz = _p.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        const hd = AIRCRAFT_TYPES[rec.type].span * heroK;
        if (d2 < hd * hd) { near.push({ rec, d2, parked: null }); continue; }
        this._addFlight(app, rec, t, d2, o, true);
      }
      // ---- parked -------------------------------------------------------------------------------------
      const pk = this._parked;
      for (let i = 0; i < pk.length; i++) {
        const p = pk[i], P = p.position;
        const dx = P.x - cam.x, dy = P.y - cam.y, dz = P.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        const hd = AIRCRAFT_TYPES[p.type].span * heroK;
        if (d2 < hd * hd) { near.push({ rec: null, d2, parked: p }); continue; }
        this._addStatic(p, t >= p.tFate ? p.wreck : 0, d2, o);
        st.parked++;
      }
      const sl = this._static;
      for (let i = 0; i < sl.length; i++) {
        const s = sl[i];
        if (t <= s.t) continue;
        this._addStatic(s, s.wreck, cam.distanceToSquared(s.position), o);
        st.static++;
      }
      // ---- hero candidates, nearest first (so that the per-type hero capacity goes to the closest aircraft) ----
      if (near.length > 1) near.sort((a, b) => a.d2 - b.d2);
      for (let i = 0; i < near.length; i++) {
        const n = near[i];
        if (n.rec) this._addFlight(app, n.rec, t, n.d2, o, false);
        else { this._addStatic(n.parked, t >= n.parked.tFate ? n.parked.wreck : 0, n.d2, o); st.parked++; }
      }
    }
    r.end(app.camera);
    // shadows only for types that have an aircraft near the ground and near the camera
    if (app.quality.shadows) {
      for (const rt of r.types.values()) { const c = low.has(rt.id); rt.lods[1].mesh.castShadow = c; rt.lods[2].mesh.castShadow = c; }
    }
    this.glints.end();
    st.glints = this.glints.n;
    st.cpuMs = performance.now() - t0;
  },

  _addStatic(s, wreck, d2, o) {
    o.type = s.type; o.position = s.position; o.quaternion = s.quaternion; o.variant = s.variant;
    o.load = null; o.gear = wreck === 1 ? 0 : s.gear; o.prop = 0; o.wreck = wreck; o.flaps = 0; o.brake = 0; o.canopy = 0; o.hook = 0; o.crew = false; o.beach = !!s.beach;
    this.renderer.add(o);
    if (d2 < this.tuning.shadowRange * this.tuning.shadowRange) this._low.add(s.type);
  },

  _addFlight(app, rec, t, d2, o, havePos) {
    const f = rec.f, TU = this.tuning;
    const s = f.state(t);
    if (s.phase === 'gone') return;
    if (!havePos) f.getPosition(t, _p);
    f.getQuaternion(t, _q);
    const thr = s.throttle == null ? 0.7 : s.throttle;
    let prop = thr <= 0.01 ? 0 : TU.idleProp + (1 - TU.idleProp) * Math.min(1, thr);
    const ground = s.phase === 'deck' || s.phase === 'landing' || s.phase === 'takeoff';
    if (!ground && s.phase !== 'crashing' && prop < 0.5) prop = 0.5;      // an aircraft in the air has a turning propeller
    o.type = rec.type; o.position = _p; o.quaternion = _q; o.variant = rec.variant;
    o.load = s.load || null; o.gear = s.gear || 0; o.prop = prop; o.wreck = 0;
    o.flaps = s.flaps || 0; o.brake = s.brake || 0; o.hook = s.hook || 0;
    o.canopy = s.phase === 'deck' || s.phase === 'takeoff' ? 1 : 0;       // canopies open on deck and for take-off
    o.crew = true; o.beach = false;
    this.renderer.add(o);
    this.stats.flights++;
    // shadows near the ground
    if (d2 < TU.shadowRange * TU.shadowRange && _p.y < 1600) {
      const gy = app.height ? Math.max(0, app.height.at(_p.x, _p.z)) : 0;
      if (_p.y - gy < TU.shadowAgl) this._low.add(rec.type);
    }
    // muzzle flashes and exhaust flames
    const firing = s.firing && d2 < TU.glintRange * TU.glintRange;
    const night = 1 - app.env.dayFactor / TU.exhaustDay;
    const exhaust = night > 0 && prop > 0.1 && d2 < TU.exhaustRange * TU.exhaustRange;
    if (!firing && !exhaust) return;
    this._anchors(rec);
    const G = this.glints;
    if (firing) {
      const k = Math.floor(t * 30);
      for (let g = 0; g < rec.guns.length; g++) {
        const h = hash3(k, g, rec.seed);
        if (h < 0.45) continue;
        const a = rec.guns[g];
        _a.set(a[0], a[1], a[2] - 0.25).applyQuaternion(_q).add(_p);
        G.add(_a, 0.45 + 0.5 * h, 9 * h, 6 * h, 2.2 * h, 1);
      }
    }
    if (exhaust) {
      const k = Math.floor(t * 20);
      for (let e = 0; e < rec.exh.length; e++) {
        const a = rec.exh[e], h = 0.7 + 0.3 * hash3(k, e, rec.seed);
        const I = night * h * (0.35 + 0.9 * prop);
        _a.set(a[0] * 1.08, a[1], a[2] + 0.25).applyQuaternion(_q).add(_p);
        G.add(_a, 0.28 + 0.12 * prop, 1.5 * I, 0.75 * I, 0.55 * I, 0);
      }
    }
  },

  dispose(app) {
    if (this._onPlan) app.events.off('plan-ready', this._onPlan);
    if (this.renderer) this.renderer.dispose();
    if (this.glints) this.glints.dispose();
    this.renderer = null;
  },
};

export default system;
