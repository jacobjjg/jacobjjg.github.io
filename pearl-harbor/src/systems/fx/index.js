// fx system: smoke, fire, explosions, debris, water columns - all stateless (pure functions of sim time).
// See README.md for the public API, data formats, tunables and reconstruction notes.
import * as THREE from 'three';
import { buildAtlas, TILE } from './atlas.js';
import { ParticleField, FxGroup, MODE, EMITTER_DEFAULTS, hashStr, BLOCK } from './particles.js';
import { DecalField, DECAL } from './decals.js';
import { FireLights } from './lights.js';
import { buildFire, EMITTER_PRESETS, COLOR, FIRE_KIND, FIRE_TUNING, FIRE_LIGHT, lin } from './presets.js';
import { buildImpact, impactLinger, EXPLOSION_TUNING, MAGAZINE_TIMELINE, IMPACT_KINDS } from './explosions.js';
import { SmokeShadowMap, SMOKE_SHADOW, SMOKE_SHADOW_TUNING, GLSL_SMOKE_SHADOW, smokeShadowUniforms } from './smokeshadow.js';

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
  scorchMax: 360,           // persistent crater scorch marks taken from the plan
  maxLinger: 330,           // s: longest impact effect (see EXPLOSION_TUNING.linger)
};

// =====================================================================================================
// TUNING: effects derived from plan data that has no record type of its own
// =====================================================================================================
/** Fuel oil on the water: one spreading, drifting slick per torpedoed / exploded ship (see README "Reconstruction notes"). */
const OIL_SLICK = {
  on: true,
  release: [0, 720, 1800, 3300],   // s after the first hit: patches let go one after the other form a streak down-wind
  radius: 46, perHit: 13,          // m: patch radius = radius + perHit * hits (x 1 .. 1.4 for the later patches)
  growTime: 1500,                  // s to spread to full size
  drift: 0.14,                     // m/s toward the wind (Row -> California, about 950 m between 08:10 and 10:00)
  driftTime: 9000,                 // s after which a patch has grounded / stopped
  color: lin(0x16110d), alpha: 0.6,
};
/** The "black dragon" signal flares (flight events of type 'flare'): a pistol shot from the observer's seat. */
const mix3c = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const SIGNAL_FLARE = {
  muzzle: [18, 62, 0],             // m/s in the aircraft's frame: right, up, forward (added to the aircraft's velocity)
  drag: 0.85, burn: 6.5,           // 1/s; s of smoke-making flight
  smokeLife: 50,                   // s the trail hangs in the air
  head: 0.3, trailEmis: [1.2, 0.3, 0.03],   // fs3: head radius 0.55 -> 0.3 m, trail glow [2.2, 0.5, 0.05] -> this (two big orange blobs near the lens in tr_flare)
};

/**
 * Burning oil drifting down the Row (plan fires of kind 'oil' have fixed positions; the record has the burning oil pushed
 * south-west along the Ford Island shore by the ebb and the breeze, engulfing the sterns of West Virginia and Tennessee and
 * drifting down on California about 10:00 - research/environment.md sections 2-3, chronology 10:02).  Patches let go from the
 * source fire one after the other follow a path through open water outboard of the Row (checked against app.height.isWater:
 * it keeps 40-60 m off every hull) at a constant speed that brings the first one to California's berth at `arrive`, thinning
 * as they go, and keep burning where they stop.  basis: interpolated (path, release times, sizes).
 */
const OIL_DRIFT = {
  on: true,
  source: 'oil_arizona_wv',                       // plan Fire id the patches come from (between and off the bows of West Virginia / Tennessee)
  path: [[821, 268], [741, 357], [671, 412], [499, 457], [238, 613]],   // WV's bow (outboard) -> outboard of Oklahoma -> off the F-4 wharf -> California (F-3)
  arrive: 36000,                                  // 10:00:00: the lead patch reaches the end of the path
  release: [300, 1200, 2400, 3600],               // s after the source fire's t0
  lateral: [0, 16, -14, 8],                       // m across the path, per patch
  radius: 15, plume: 380, hold: 2700,             // m patch radius; rise height (m); s a patch keeps burning once it has stopped
  thin: 0.55,                                     // intensity on arrival (1 at release)
};

const fx = {
  id: 'fx',
  order: 50,
  // re-exported for other systems / tests
  MODE, TILE, DECAL, COLOR, FIRE_KIND, FIRE_TUNING, EXPLOSION_TUNING, MAGAZINE_TIMELINE, EMITTER_DEFAULTS, IMPACT_KINDS, BUDGET, OIL_SLICK, SIGNAL_FLARE, OIL_DRIFT,
  /** smoke shadow on the world (see README "Smoke shadow"): shared uniforms, GLSL chunk, tunables */
  SMOKE_SHADOW, SMOKE_SHADOW_TUNING, GLSL_SMOKE_SHADOW, smokeShadowUniforms,
  /** live counters: { particles, blocks, emitters, groups, lights, decals, dropped, cpuMs } */
  stats: { particles: 0, blocks: 0, emitters: 0, groups: 0, lights: 0, decals: 0, dropped: 0, cpuMs: 0, shadowMs: 0, shadowBlobs: 0, peakMs: 0, recent: new Float32Array(8), frames: 0 },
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
    this.smokeShadow = new SmokeShadowMap(app, this.field);
    this.lights = new FireLights(app, BUDGET.lights);
    this._plan = null; this._planFires = []; this._planImpacts = new Map(); this._scorch = []; this._slicks = []; this._planExtra = [];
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
    if (spec.path && spec.path.length) {        // a fire / emitter that moves over the water: [[t, x, z], ...] (pure function of t)
      g.attachId = null; g.entity = pathEntity(spec.path, spec.pos ? spec.pos[1] : 0); g.missing = false;
      if (spec.pos) g.pos.set(spec.pos[0], spec.pos[1], spec.pos[2]);
      return;
    }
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
  /**
   * Water level / dock floor where an impact falls: { dry: {level, floor} | null, water: bool }.  Inside a dry rectangle of
   * the ocean (Dry Dock No. 1 until it floods about 09:20) there is no sea; a "water" impact on land is a ground burst.
   */
  _surfaceAt(x, z, t) {
    const oc = this.app.getSystem && this.app.getSystem('ocean');
    if (oc && typeof oc.dryLevelAt === 'function') {
      const level = oc.dryLevelAt(x, z, t);
      if (level != null) { const floor = Math.min(level, oc.dryLevelAt(x, z, -1e9)); return { dry: { level, floor, wet: level > floor + 0.3 }, water: level > floor + 0.3 }; }
    }
    const H = this.app.height;
    return { dry: null, water: H && H.isWater ? H.isWater(x, z) : true };
  },
  /** An impact as it must be drawn where it falls (dry dock floor, land under a "water" record, ground below the terrain). */
  _placeImpact(imp) {
    const WATERY = imp.kind === 'bomb_water' || imp.kind === 'shell_splash' || imp.kind === 'depth_charge' || (imp.kind === 'aircraft_crash' && imp.surface === 'water');
    const x = imp.pos[0], z = imp.pos[2], H = this.app.height;
    const S = this._surfaceAt(x, z, imp.t);
    if (S.dry) {
      if (!S.dry.wet) {                         // dry dock: dust, debris and fire on the floor instead of a water column
        if (WATERY || imp.surface === 'ground' || imp.surface === 'water') return { ...imp, kind: imp.kind === 'aircraft_crash' ? 'aircraft_crash' : 'bomb_ground', surface: 'ground', pos: [x, S.dry.floor, z], soil: 'concrete', _waterY: null };
        return imp;
      }
      return WATERY || imp.surface === 'water' ? { ...imp, pos: [x, S.dry.level, z], _waterY: S.dry.level } : imp;     // flooding: the water is lower than the sea
    }
    if (WATERY && !S.water && H && H.at && H.at(x, z) > 0.8 && !H.isWater(x + 5, z) && !H.isWater(x - 5, z) && !H.isWater(x, z + 5) && !H.isWater(x, z - 5)) {
      // a "water" record on land (the dock coping): a ground burst at the surface.  Only where the ground is clearly land all
      // round - the 8 m water mask can call the narrow water between a ship and her quay land
      const y = Math.max(imp.pos[1] || 0, H.at(x, z));
      return { ...imp, kind: imp.kind === 'aircraft_crash' ? 'aircraft_crash' : 'bomb_ground', surface: 'ground', pos: [x, y, z] };
    }
    if (imp.surface === 'ground' && H && H.at && !S.water) {
      const y = H.at(x, z);
      if (Number.isFinite(y) && y > (imp.pos[1] || 0)) return { ...imp, pos: [x, y, z] };      // never under the ground
    }
    return imp;
  },
  _createImpact(imp0, gid, planDriven) {
    const app = this.app;
    const imp = this._placeImpact(imp0);
    const g = new FxGroup(gid, 'impact');
    g.spec = imp;
    g.pos.set(imp.pos[0], imp.pos[1], imp.pos[2]);
    let floorY = 0;
    if (imp.surface === 'ground' || imp.surface === 'building') {
      floorY = imp.surface === 'ground' ? imp.pos[1] : Math.min(imp.pos[1], app.height && app.height.at ? app.height.at(imp.pos[0], imp.pos[2]) : imp.pos[1]);
    } else if (imp._waterY) { floorY = imp._waterY;
      if (!Number.isFinite(floorY)) floorY = imp.pos[1];
    }
    g.floorY = floorY;
    const built = buildImpact(imp, { floorY, seed: (hashStr(gid) % 1000) * 0.37, soil: imp.soil, waterY: imp._waterY || 0 });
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
    for (const g of this._planExtra) this.field.removeGroup(g.id);
    this._planFires = []; this._planImpacts.clear(); this._scorch = []; this._slicks = []; this._planExtra = []; this._impKey = NaN; this._decalsDirty = true;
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
    if (OIL_DRIFT.on) for (const f of buildOilDrift(plan, fires, this.app)) fires.push(f);
    for (const f of fires) {
      if (!(f.t0 > -Infinity)) continue;
      const b = buildFireWindow(f);
      this._planFires.push({ fire: f, tStart: f.t0 - 0.2, tEnd: b, group: null, failed: 0 });
    }
    // permanent scorch marks of every ground burst
    const sc = [];
    for (const imp0 of plan.impacts || []) {
      const imp = this._placeImpact(imp0);
      if (imp.surface !== 'ground') continue;
      if (imp.kind !== 'bomb_ground' && imp.kind !== 'bomb_hit' && imp.kind !== 'aircraft_crash') continue;
      const k = Math.pow(Math.max(0.05, imp.size != null ? imp.size : 1), EXPLOSION_TUNING.sizeExp);
      sc.push({ type: DECAL.SCORCH, pos: [imp.pos[0], imp.pos[1], imp.pos[2]], radius: (imp.kind === 'aircraft_crash' ? 12 : 8.5) * k, t0: imp.t, life: 0,
        seed: (hashStr(String(imp.id)) % 1000) * 0.37, params: [0, 0, 0, 0], color: COLOR.scorch, alpha: 0.8 });
    }
    sc.sort((a, b) => b.radius - a.radius);
    this._scorch = sc.slice(0, BUDGET.scorchMax);
    this._slicks = OIL_SLICK.on ? buildSlicks(plan) : [];
    this._bindFlares(plan);
  },

  /** Signal flares fired from aircraft: flight events of type 'flare' (Fuchida's two "black dragons" at 07:40). */
  _bindFlares(plan) {
    const F = SIGNAL_FLARE, p = new THREE.Vector3(), v = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Vector3();
    for (const fl of plan.flights || []) {
      if (!fl.events) continue;
      let k = 0;
      for (const ev of fl.events) {
        if (ev.type !== 'flare' || !(ev.t > -Infinity)) continue;
        try { fl.getPosition(ev.t, p); if (fl.getVelocity) fl.getVelocity(ev.t, v); else v.set(0, 0, 0); fl.getQuaternion(ev.t, q); } catch (e) { continue; }
        m.set(F.muzzle[0] * (k % 2 ? -1 : 1), F.muzzle[1], -F.muzzle[2]).applyQuaternion(q).add(v);     // the second shot goes out the other side
        const sp = m.length() || 1;
        const g = new FxGroup(`plan:flare:${fl.id}:${k++}`, 'emitter');
        g.pos.set(p.x, p.y + 1.2, p.z);
        this.field.addEmitter(g, {
          mode: MODE.STREAMER, t0: ev.t, count: 16 * 4, segs: 4, life: F.smokeLife, trailT: F.burn, delay: 0, headSize: F.head,
          radius: 0.05, srcHeight: 0, dir: [m.x / sp, m.y / sp, m.z / sp], cone: 0, coneMin: 0, speed: [sp, sp], gravity: 9.8, drag: F.drag,
          rise: 4, riseTau: 12, wind: 1, windTau: 2.5, betaH: 0.5, betaX: 0.06, turb: 0.4,
          size: 0.7, sizeGrow: 5.5, sizeTau: 9, sizeVar: 0.3, colA: COLOR.oilYoung, colB: COLOR.avgasOld, colTau: 30, alpha: 0.92,
          emis: F.trailEmis, emisTau: 0.08, fadeIn: 0.03, fadeOut: 0.55, erode: 0.7,
          tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 1.0, shadow: 0.6, lod: 0,
        });
        // r5: the shot itself - a brief muzzle flash and a puff of powder smoke at the observer's seat, so a still at the instant
        // shows WHICH aircraft fired (the trail's foot is left behind in the air as the formation flies on)
        this.field.addEmitter(g, { mode: MODE.BURST, t0: ev.t, count: 8, life: 0.35, delay: 0, radius: 0.25, srcHeight: 0, dir: [m.x / sp, m.y / sp, m.z / sp], cone: 1.2, speed: [0.5, 3],
          gravity: 0, drag: 2, size: 1.1, sizeGrow: 2.6, sizeTau: 0.08, sizeVar: 0.3, tile0: TILE.GLOW, tiles: 1, roll: 0,
          colA: [0, 0, 0], colB: [0, 0, 0], emis: [10, 5.5, 1.8], emisTau: 0.12, alpha: 0.9, fadeIn: 0.01, fadeOut: 0.6, additive: 1, shadow: 0, lod: 0 });
        this.field.addEmitter(g, { mode: MODE.BURST, t0: ev.t, count: 12, life: 7, delay: 0.04, radius: 0.4, srcHeight: 0, dir: [m.x / sp, m.y / sp, m.z / sp], cone: 0.7, speed: [2, 9],
          gravity: 0, drag: 1.6, rise: 0.4, riseTau: 3, wind: 1, windTau: 2, size: 0.7, sizeGrow: 3.2, sizeTau: 1.6, sizeVar: 0.3,
          colA: COLOR.powderOld, colB: mix3c(COLOR.powderOld, [0.5, 0.5, 0.5], 0.4), colTau: 3, alpha: 0.55, fadeIn: 0.03, fadeOut: 0.6, erode: 0.6,
          tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 1.0, shadow: 0.4, lod: 0 });
        // the head burns for only half of F.burn in the shortest case (see the streamer shader: 50-100 %); one streamer = one flare
        this._finish(g);
        this._planExtra.push(g);
      }
    }
  },

  _syncPlan(t, jumped) {
    const app = this.app, plan = app.plan || null;
    if (plan !== this._plan) this._bindPlan(plan);
    if (!plan) return;
    const pf = this._planFires;
    // release first, then create: after a seek the fires of the old time must not hold the emitter rows the new ones need
    // (the picture after a jump has to be complete on its first frame - THE STATELESS RULE)
    for (let i = 0; i < pf.length; i++) {
      const r = pf[i];
      if (r.group && !(t >= r.tStart && t <= r.tEnd)) { this.field.removeGroup(r.group.id); r.group = null; }
    }
    for (let i = 0; i < pf.length; i++) {
      const r = pf[i];
      if (r.group || !(t >= r.tStart && t <= r.tEnd)) continue;
      if (r.failed && !jumped && (app.time.frame & 63) !== 0) continue;
      r.group = this._createFire(r.fire, 'plan:fire:' + (r.fire.id != null ? r.fire.id : i));
      r.failed = r.group ? 0 : 1;
    }
    const key = Math.floor(t * 4);
    if (key === this._impKey && !jumped) return;
    this._impKey = key;
    const t0 = t - BUDGET.maxLinger, t1 = t + 0.5;
    const list = plan.impactsBetween ? plan.impactsBetween(t0, t1) : (plan.impacts || []).filter((i) => i.t >= t0 && i.t <= t1);
    const cur = this._planImpacts;
    for (const g of cur.values()) g._seen = false;
    const idOf = (imp) => (imp.id != null ? String(imp.id) : `${imp.kind}@${imp.t}`);
    for (let i = 0; i < list.length; i++) {
      const imp = list[i];
      if (t > imp.t + impactLinger(imp)) continue;
      const g = cur.get(idOf(imp));
      if (g) g._seen = true;
    }
    for (const [id, g] of cur) {              // release before creating (see the fires above)
      if (g._seen) continue;
      if (g.decals.length) this._decalsDirty = true;
      this.field.removeGroup(g.id); cur.delete(id);
    }
    for (let i = 0; i < list.length; i++) {
      const imp = list[i];
      if (t > imp.t + impactLinger(imp)) continue;
      const id = idOf(imp);
      if (cur.has(id)) continue;
      const g = this._createImpact(imp, 'plan:impact:' + id, true);
      if (g) cur.set(id, g);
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
    // live quality (frame-time governor, app.quality.dyn.particles <= 1): thin the plumes through the LOD instead of a reload
    const dyn = app.quality && app.quality.dyn, dp = dyn && dyn.particles > 0 ? Math.min(1, dyn.particles) : 1;
    if (this._lodPx0 == null) this._lodPx0 = this.field.lodPx;
    this.field.lodPx = this._lodPx0 / Math.max(0.3, dp);
    this.field.update(t);
    this.smokeShadow.update(t);

    const L = this.lights, groups = this.field.groups;
    L.begin();
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.light && !g.missing && t >= g.tStart && t <= g.tEnd) L.offerGroup(g, t);
    }
    L.end();

    if (this._decalsDirty) {
      this._decalsDirty = false;
      const items = this._slicks.concat(this._scorch);
      for (const g of groups) for (const d of g.decals) items.push(d);
      this.decals.set(items);
    }
    this.decals.update();

    const s = this.stats, fs = this.field.stats;
    s.particles = fs.particles; s.blocks = fs.blocks; s.emitters = fs.emitters; s.groups = fs.groups; s.dropped = fs.dropped * BLOCK;
    s.lights = L.active; s.decals = this.decals.count;
    s.shadowMs = this.smokeShadow.stats.ms; s.shadowBlobs = this.smokeShadow.stats.blobs;
    s.cpuMs = performance.now() - t0;
    if (s.cpuMs > s.peakMs) s.peakMs = s.cpuMs;          // the worst frame since a tool last reset it
    s.recent[(s.frames = (s.frames | 0) + 1) & 7] = s.cpuMs;       // ring of the last 8 frames' cost (tools read the cut frame)
  },

  dispose() {
    if (!this.field) return;
    this.field.dispose(); this.decals.dispose(); this.lights.dispose();
    this.atlas.target.dispose();
    this.field = null;
  },
};

/**
 * Fuel oil on the water, derived from the plan: every ship that takes a torpedo (or blows up) leaks; the oil spreads and
 * drifts down-wind in a streak of overlapping patches.  Returns SLICK decals (permanent, time-gated in the shader).
 */
function buildSlicks(plan) {
  const S = OIL_SLICK, by = new Map();
  for (const imp of plan.impacts || []) {
    if (imp.surface !== 'ship' || !imp.targetId) continue;
    if (imp.kind !== 'torpedo_hit' && !(imp.kind === 'magazine_explosion' && imp.size >= 10)) continue;
    let r = by.get(imp.targetId);
    if (!r) by.set(imp.targetId, (r = { t: imp.t, n: 0, x: 0, z: 0 }));
    const w = imp.kind === 'magazine_explosion' ? 4 : 1;
    r.t = Math.min(r.t, imp.t); r.n += w; r.x += imp.pos[0] * w; r.z += imp.pos[2] * w;
  }
  const w = plan.wind || { x: -4.3, z: 2.5 }, wl = Math.hypot(w.x, w.z) || 1;
  const dx = (w.x / wl) * S.drift, dz = (w.z / wl) * S.drift, out = [];
  for (const [id, r] of by) {
    const x = r.x / r.n, z = r.z / r.n, R = S.radius + S.perHit * Math.min(r.n, 9), seed0 = (hashStr(String(id)) % 1000) * 0.37;
    for (let k = 0; k < S.release.length; k++) {
      out.push({ type: DECAL.SLICK, pos: [x, 0, z], radius: R * (1 + 0.13 * k), t0: r.t + 20 + S.release[k], life: 0, seed: seed0 + k * 3.1,
        params: [S.growTime, dx, dz, S.driftTime], color: S.color, alpha: S.alpha });
    }
  }
  return out;
}

/** A pseudo-entity moving along [[t, x, z], ...] (linear between keys, clamped): the anchor of a drifting fire. */
function pathEntity(path, y = 0) {
  const k = path.slice().sort((a, b) => a[0] - b[0]);
  return {
    kind: 'drift',
    getPosition(t, out) {
      let i = 0;
      if (t <= k[0][0]) return out.set(k[0][1], y, k[0][2]);
      while (i < k.length - 1 && k[i + 1][0] < t) i++;
      if (i >= k.length - 1) return out.set(k[k.length - 1][1], y, k[k.length - 1][2]);
      const a = k[i], b = k[i + 1], u = (t - a[0]) / Math.max(b[0] - a[0], 1e-6);
      return out.set(a[1] + (b[1] - a[1]) * u, y, a[2] + (b[2] - a[2]) * u);
    },
  };
}

/** Burning oil patches drifting from the OIL_DRIFT source fire down the Row (see OIL_DRIFT). */
function buildOilDrift(plan, fires, app) {
  const D = OIL_DRIFT, src = fires.find((f) => f.id === D.source && f.kind === 'oil');
  if (!src || !(src.t0 > -Infinity)) return [];
  const P = D.path;
  let L = 0; const seg = [];
  for (let i = 0; i < P.length - 1; i++) { const l = Math.hypot(P[i + 1][0] - P[i][0], P[i + 1][1] - P[i][1]); seg.push(l); L += l; }
  const tLead = src.t0 + D.release[0], v = L / Math.max(600, D.arrive - tLead);
  const H = app && app.height;
  const out = [];
  for (let n = 0; n < D.release.length; n++) {
    const tr = src.t0 + D.release[n], tA = tr + L / v, lat = D.lateral[n] || 0;
    // key points at the path corners, offset across the path (the offset fades in over the first leg)
    const keys = [];
    let acc = 0;
    for (let i = 0; i < P.length; i++) {
      const a = P[Math.max(0, i - 1)], b = P[Math.min(P.length - 1, i + 1)], dx = b[0] - a[0], dz = b[1] - a[1], dl = Math.hypot(dx, dz) || 1;
      const off = lat * Math.min(1, acc / 80);
      let x = P[i][0] + (-dz / dl) * off, z = P[i][1] + (dx / dl) * off;
      if (H && H.isWater && !H.isWater(x, z)) { x = P[i][0]; z = P[i][1]; }
      keys.push([tr + acc / v, x, z]);
      if (i < seg.length) acc += seg[i];
    }
    const tEnd = tA + D.hold, id = `oil_drift_${n}`;
    out.push({ id, t0: tr, t1: tEnd, kind: 'oil', radius: D.radius * (1 - 0.12 * n), plume: D.plume, smoke: 1, path: keys, pos: [P[0][0], 0, P[0][1]],
      intensity: [[tr, 0], [tr + 150, 1], [tA, D.thin], [tA + D.hold * 0.6, D.thin * 0.7], [tEnd, 0]], auto: true, drift: true });
  }
  return out;
}

/** Sim time until which a fire can still show something (smoke outlives the flames by one particle lifetime). */
function buildFireWindow(f) {
  if (f.t1 == null || !Number.isFinite(f.t1)) return Infinity;
  const H = f.plume != null ? f.plume : (FIRE_KIND[f.kind] || FIRE_KIND.ship).plume;
  return f.t1 + Math.min(FIRE_TUNING.smokeLifeMax, Math.max(FIRE_TUNING.smokeLifeMin, H * FIRE_TUNING.smokeLifePerRise)) + 2;
}

export default fx;
