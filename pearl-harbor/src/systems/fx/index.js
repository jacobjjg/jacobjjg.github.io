// fx system: smoke, fire, explosions, debris, water columns - all stateless (pure functions of sim time).
// See README.md for the public API, data formats, tunables and reconstruction notes.
import * as THREE from 'three';
import { buildAtlas, TILE } from './atlas.js';
import { ParticleField, FxGroup, MODE, EMITTER_DEFAULTS, hashStr, BLOCK } from './particles.js';
import { DecalField, DECAL } from './decals.js';
import { FireLights } from './lights.js';
import { buildFire, EMITTER_PRESETS, COLOR, FIRE_KIND, FIRE_TUNING, FIRE_LIGHT } from './presets.js';
import { buildImpact, impactLinger, EXPLOSION_TUNING, MAGAZINE_TIMELINE, IMPACT_KINDS } from './explosions.js';

// =====================================================================================================
// TUNING: budgets
// =====================================================================================================
const BUDGET = {
  particlesHigh: 60000,     // pool size at quality.particles = 1 (scaled by the tier, capped at 96 k)
  emitters: 1024,           // emitter rows
  paths: 128,               // attached (possibly moving) anchors
  decals: 512,
  lights: 4,
  lodPx: 6,                 // LOD: target minimum sprite radius in pixels (larger = fewer particles)
  scorchMax: 400,           // persistent crater scorch marks taken from the plan
  maxLinger: 330,           // s: longest impact effect (see EXPLOSION_TUNING.linger)
};

const fx = {
  id: 'fx',
  order: 50,
  // re-exported for other systems / tests
  MODE, TILE, DECAL, COLOR, FIRE_KIND, FIRE_TUNING, EXPLOSION_TUNING, MAGAZINE_TIMELINE, EMITTER_DEFAULTS, IMPACT_KINDS, BUDGET,
  /** live counters: { particles, blocks, emitters, groups, lights, decals, dropped, cpuMs } */
  stats: { particles: 0, blocks: 0, emitters: 0, groups: 0, lights: 0, decals: 0, dropped: 0, cpuMs: 0 },
  /** set false before a plan is bound to disable the automatic effects derived from plan.parked / plan.flights */
  autoParkedFires: true,
  autoFlightTrails: true,

  async init(app) {
    this.app = app;
    const q = app.quality;
    const qp = Math.min(1.6, Math.max(0.25, q.particles != null ? q.particles : 1));
    this.atlas = buildAtlas(app.renderer, q.tier === 'low' ? 512 : 1024);
    this.field = new ParticleField(app, this.atlas.texture, {
      maxParticles: Math.min(96000, Math.round(BUDGET.particlesHigh * qp)), maxEmitters: BUDGET.emitters, maxPaths: BUDGET.paths,
      lodPx: BUDGET.lodPx * (qp < 0.5 ? 1.5 : qp < 0.8 ? 1.2 : 1), qScale: qp,
    });
    this.decals = new DecalField(app, BUDGET.decals);
    this.lights = new FireLights(app, BUDGET.lights);
    this._plan = null; this._planFires = []; this._planImpacts = new Map(); this._scorch = [];
    this._impKey = NaN; this._decalsDirty = true; this._uid = 0; this._retry = 0;
    this._user = new Map();          // id -> group id (imperative API)
  },

  // ---- imperative API ----------------------------------------------------------------------------------
  /**
   * Add a fire (Fire shape of ARCHITECTURE section 7).  Returns its id.
   * { id?, t0, t1?, attach?: entityId, local?: [x,y,z], pos?: [x,y,z], kind?: 'ship'|'oil'|'aircraft'|'building'|'fuel',
   *   radius?, intensity?: [[t, 0..1], ...], smoke?: 0..1, plume?: m, trail?: bool }
   */
  addFire(spec) {
    const id = spec.id || `fire_${++this._uid}`;
    this.remove(id);
    const g = this._createFire(spec, 'user:' + id);
    if (g) this._user.set(id, g.id);
    return id;
  },
  /** Add an explosion (Impact shape of ARCHITECTURE section 7).  Returns its id. */
  addImpact(spec) {
    const id = spec.id || `impact_${++this._uid}`;
    this.remove(id);
    const g = this._createImpact(spec, 'user:' + id, false);
    if (g) this._user.set(id, g.id);
    return id;
  },
  /**
   * Add a custom emitter set.  Returns its id.
   * { id?, preset?: 'funnel'|'steam'|'dust'|'smoke', attach?, local?, pos?, t0? (omit = always on), t1?, intensity?: keys,
   *   radius?, rise?, strength?, smoke?, dir?, floorY?, def?: {overrides applied to every emitter of the preset}, emitters?: [raw definitions] }
   */
  addEmitter(spec) {
    const id = spec.id || `emitter_${++this._uid}`;
    this.remove(id);
    let defs = spec.emitters ? spec.emitters.map((d) => ({ ...d })) : (EMITTER_PRESETS[spec.preset || 'smoke'] || EMITTER_PRESETS.smoke)(spec);
    const g = new FxGroup('user:' + id, 'emitter');
    g.spec = spec;
    this._anchor(g, spec);
    g.floorY = spec.floorY != null ? spec.floorY : -1e6;
    const steady = spec.t0 == null;
    for (const d of defs) {
      const def = { ...d, ...(spec.def || {}) };
      def.t0 = steady ? -Infinity : spec.t0 + (d.t0 || 0);
      def.t1 = steady ? Infinity : (spec.t1 != null ? spec.t1 : Infinity);
      if (spec.intensity && !steady) def.keys = spec.intensity;
      this.field.addEmitter(g, def);
    }
    this._finish(g);
    this._user.set(id, g.id);
    return id;
  },
  /** Remove a fire / impact / emitter added through the imperative API. */
  remove(id) {
    const gid = this._user.get(id);
    if (!gid) return false;
    this._user.delete(id);
    const g = this.field.groupById.get(gid);
    if (g && g.decals.length) this._decalsDirty = true;
    return this.field.removeGroup(gid);
  },
  /** Remove everything added through the imperative API (plan-driven effects are re-derived from app.plan). */
  clear() {
    for (const id of [...this._user.keys()]) this.remove(id);
  },
  /** Timing hooks of the magazine explosion choreography (seconds after Impact.t). */
  magazineTimeline() { return MAGAZINE_TIMELINE; },

  // ---- internals ---------------------------------------------------------------------------------------
  _resolve(id) {
    const app = this.app;
    return app.registry.get(id) || (app.plan && app.plan.flightById && app.plan.flightById.get(id)) || null;
  },
  _anchor(g, spec) {
    g.attachId = spec.attach || null;
    if (spec.local) g.local = [spec.local[0] || 0, spec.local[1] || 0, spec.local[2] || 0];
    if (spec.pos) g.pos.set(spec.pos[0], spec.pos[1], spec.pos[2]);
    if (g.attachId) {
      g.entity = this._resolve(g.attachId);
      g.missing = !g.entity && !spec.pos;
    }
  },
  _finish(g) {
    let a = Infinity, b = -Infinity;
    for (const em of g.emitters) { a = Math.min(a, em.steady ? -Infinity : em.t0); b = Math.max(b, em.end); }
    for (const d of g.decals) { a = Math.min(a, d.t0); b = Math.max(b, d.life ? d.t0 + d.life : Infinity); }
    const L = g.light;
    if (L) {
      if (L.power) { a = Math.min(a, L.t0); b = Math.max(b, L.t1 != null ? L.t1 : Infinity); }
      if (L.flash) { a = Math.min(a, L.flash.t0); b = Math.max(b, L.flash.t0 + L.flash.tau * 8); }
      L.seed = hashStr(g.id) % 977;
    }
    g.tStart = a - 0.05; g.tEnd = b;
    this.field.addGroup(g);
    if (g.decals.length) this._decalsDirty = true;
    return g;
  },
  _createFire(f, gid) {
    const app = this.app;
    const g = new FxGroup(gid, 'fire');
    g.spec = f;
    this._anchor(g, f);
    const ent = g.entity;
    const trail = f.trail != null ? !!f.trail : !!(ent && ent.kind === 'aircraft');
    let floorY = -1e6;
    if (f.kind === 'oil' || (ent && ent.kind === 'ship')) floorY = 0;
    else if (!g.attachId && f.pos) floorY = f.pos[1] - 0.4;
    g.floorY = floorY;
    const built = buildFire(f, { trail, floorY });
    if (this.field.freeRows.length < built.emitters.length) return null;
    for (const d of built.emitters) this.field.addEmitter(g, d);
    g.light = built.light ? { ...built.light } : null;
    return this._finish(g);
  },
  _createImpact(imp, gid, planDriven) {
    const app = this.app;
    const g = new FxGroup(gid, 'impact');
    g.spec = imp;
    g.pos.set(imp.pos[0], imp.pos[1], imp.pos[2]);
    let floorY = 0;
    if (imp.surface === 'ground' || imp.surface === 'building') {
      floorY = imp.surface === 'ground' ? imp.pos[1] : Math.min(imp.pos[1], app.height && app.height.at ? app.height.at(imp.pos[0], imp.pos[2]) : imp.pos[1]);
      if (!Number.isFinite(floorY)) floorY = imp.pos[1];
    }
    g.floorY = floorY;
    const built = buildImpact(imp, { floorY, seed: (hashStr(gid) % 1000) * 0.37, soil: imp.soil });
    if (!built) return null;
    if (this.field.freeRows.length < built.emitters.length) return null;
    for (const d of built.emitters) this.field.addEmitter(g, d);
    g.decals = planDriven ? built.decals.filter((d) => d.type !== DECAL.SCORCH) : built.decals;
    g.light = built.light ? { ...built.light } : null;
    return this._finish(g);
  },

  _bindPlan(plan) {
    // drop everything derived from the previous plan
    for (const r of this._planFires) if (r.group) this.field.removeGroup(r.group.id);
    for (const g of this._planImpacts.values()) this.field.removeGroup(g.id);
    this._planFires = []; this._planImpacts.clear(); this._scorch = []; this._impKey = NaN; this._decalsDirty = true;
    this._plan = plan;
    if (!plan) return;
    const fires = (plan.fires || []).slice();
    // burning parked aircraft that the plan lists without a Fire entry
    if (this.autoParkedFires && plan.parked) {
      for (const p of plan.parked) {
        if (!p.fate || p.fate.kind !== 'burned' || !p.pos) continue;
        if (fires.some((f) => !f.attach && f.pos && Math.hypot(f.pos[0] - p.pos[0], f.pos[2] - p.pos[2]) < 14 && Math.abs(f.t0 - p.fate.t) < 600)) continue;
        const t = p.fate.t, dur = 900 + (hashStr(p.id) % 600);
        fires.push({ id: `auto_parked_${p.id}`, t0: t, t1: t + dur, attach: null, pos: [p.pos[0], p.pos[1] + 1.2, p.pos[2]], kind: 'aircraft', radius: 5.5,
          intensity: [[t, 0], [t + 8, 1], [t + dur * 0.35, 0.85], [t + dur * 0.8, 0.3], [t + dur, 0]], smoke: 1, plume: 95, auto: true });
      }
    }
    // smoke / flame trails of aircraft going down (from Flight.state(t).smoke / .fire)
    if (this.autoFlightTrails && plan.flights) {
      for (const fl of plan.flights) {
        if (!fl.fate || (fl.fate.kind !== 'shot_down' && fl.fate.kind !== 'crashed') || !fl.state) continue;
        if (fires.some((f) => f.attach === fl.id)) continue;
        const tEnd = fl.fate.t, keys = [];
        let tOn = null;
        for (let t = tEnd - 90; t <= tEnd; t += 1.5) {
          let st; try { st = fl.state(t); } catch (e) { st = null; }
          const v = st ? Math.max(st.smoke || 0, st.fire || 0) : 0;
          if (v > 0.02 && tOn == null) { tOn = t - 1.5; keys.push([tOn, 0]); }
          if (tOn != null) keys.push([t, Math.min(1, v)]);
        }
        if (tOn == null) continue;
        fires.push({ id: `auto_trail_${fl.id}`, t0: tOn, t1: tEnd, attach: fl.id, local: [0, 0, 0.5], kind: 'aircraft', radius: 2, intensity: keys, smoke: 0.9, plume: 12, trail: true, auto: true });
      }
    }
    for (const f of fires) {
      if (!(f.t0 > -Infinity)) continue;
      const b = buildFireWindow(f);
      this._planFires.push({ fire: f, tStart: f.t0 - 0.2, tEnd: b, group: null, failed: 0 });
    }
    // permanent scorch marks of every ground burst
    const sc = [];
    for (const imp of plan.impacts || []) {
      if (imp.surface !== 'ground') continue;
      if (imp.kind !== 'bomb_ground' && imp.kind !== 'bomb_hit' && imp.kind !== 'aircraft_crash') continue;
      const k = Math.pow(Math.max(0.05, imp.size != null ? imp.size : 1), EXPLOSION_TUNING.sizeExp);
      sc.push({ type: DECAL.SCORCH, pos: [imp.pos[0], imp.pos[1], imp.pos[2]], radius: (imp.kind === 'aircraft_crash' ? 12 : 8.5) * k, t0: imp.t, life: 0,
        seed: (hashStr(String(imp.id)) % 1000) * 0.37, params: [0, 0, 0, 0], color: COLOR.scorch, alpha: 0.8 });
    }
    sc.sort((a, b) => b.radius - a.radius);
    this._scorch = sc.slice(0, BUDGET.scorchMax);
  },

  _syncPlan(t, jumped) {
    const app = this.app, plan = app.plan || null;
    if (plan !== this._plan) this._bindPlan(plan);
    if (!plan) return;
    const pf = this._planFires;
    for (let i = 0; i < pf.length; i++) {
      const r = pf[i], on = t >= r.tStart && t <= r.tEnd;
      if (on && !r.group) {
        if (r.failed && (app.time.frame & 63) !== 0) continue;
        r.group = this._createFire(r.fire, 'plan:fire:' + (r.fire.id != null ? r.fire.id : i));
        r.failed = r.group ? 0 : 1;
      } else if (!on && r.group) { this.field.removeGroup(r.group.id); r.group = null; }
    }
    const key = Math.floor(t * 4);
    if (key === this._impKey && !jumped) return;
    this._impKey = key;
    const t0 = t - BUDGET.maxLinger, t1 = t + 0.5;
    const list = plan.impactsBetween ? plan.impactsBetween(t0, t1) : (plan.impacts || []).filter((i) => i.t >= t0 && i.t <= t1);
    const cur = this._planImpacts;
    for (const g of cur.values()) g._seen = false;
    for (let i = 0; i < list.length; i++) {
      const imp = list[i];
      if (t > imp.t + impactLinger(imp)) continue;
      const id = imp.id != null ? String(imp.id) : `${imp.kind}@${imp.t}`;
      let g = cur.get(id);
      if (!g) {
        g = this._createImpact(imp, 'plan:impact:' + id, true);
        if (!g) continue;
        cur.set(id, g);
      }
      g._seen = true;
    }
    for (const [id, g] of cur) {
      if (g._seen) continue;
      if (g.decals.length) this._decalsDirty = true;
      this.field.removeGroup(g.id); cur.delete(id);
    }
  },

  update(app) {
    if (!this.field) return;
    const t0 = performance.now();
    const t = app.time.sim;
    this._syncPlan(t, app.time.jumped);
    // late entity resolution (systems that register entities after us, dev fixtures)
    if ((this._retry++ & 31) === 0) {
      for (const g of this.field.groups) {
        if (g.attachId && !g.entity) { g.entity = this._resolve(g.attachId); if (g.entity) g.missing = false; }
      }
    }
    this.field.update(t);

    const L = this.lights, groups = this.field.groups;
    L.begin();
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.light && !g.missing && t >= g.tStart && t <= g.tEnd) L.offerGroup(g, t);
    }
    L.end();

    if (this._decalsDirty) {
      this._decalsDirty = false;
      const items = this._scorch.slice();
      for (const g of groups) for (const d of g.decals) items.push(d);
      this.decals.set(items);
    }
    this.decals.update();

    const s = this.stats, fs = this.field.stats;
    s.particles = fs.particles; s.blocks = fs.blocks; s.emitters = fs.emitters; s.groups = fs.groups; s.dropped = fs.dropped * BLOCK;
    s.lights = L.active; s.decals = this.decals.count;
    s.cpuMs = performance.now() - t0;
  },

  dispose() {
    if (!this.field) return;
    this.field.dispose(); this.decals.dispose(); this.lights.dispose();
    this.atlas.target.dispose();
    this.field = null;
  },
};

/** Sim time until which a fire can still show something (smoke outlives the flames by one particle lifetime). */
function buildFireWindow(f) {
  if (f.t1 == null || !Number.isFinite(f.t1)) return Infinity;
  const H = f.plume != null ? f.plume : (FIRE_KIND[f.kind] || FIRE_KIND.ship).plume;
  return f.t1 + Math.min(FIRE_TUNING.smokeLifeMax, Math.max(FIRE_TUNING.smokeLifeMin, H * FIRE_TUNING.smokeLifePerRise)) + 2;
}

export default fx;
