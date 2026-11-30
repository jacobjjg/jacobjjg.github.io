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
import { BlobShadows } from './blobs.js';
import { smoothQuaternion } from './smooth.js';
import { attitudeQuat, vecToHeading } from '../../core/geo.js';
import { hash3, hashString } from '../../core/math.js';

/** Tunables (change at run time through app.getSystem('aircraft').tuning). */
export const TUNING = {
  deckHeroRange: 150,     // m: aircraft spotted on a flight deck farther than this are drawn at most at the mid level of detail
  heroRange: 1.25,        // aircraft closer than (hero LOD distance x this) are handed to the renderer nearest-first
  shadowAgl: 260,         // m above the ground below which aircraft cast shadows
  shadowRange: 3500,      // m from the camera
  glintRange: 2200,       // m: muzzle flashes
  exhaustRange: 700,      // m: exhaust flames
  exhaustDay: 0.6,        // env.dayFactor above which exhaust flames are invisible
  idleProp: 0.28,         // renderer `prop` value of an idling engine (blades still visible through a faint disc)
  blobAgl: 240,           // m above the ground below which an aircraft gets a projected (blob) shadow
  blobRange: 7500,        // m from the camera
  blobWater: 0.5,         // opacity factor of blob shadows on water (a shadow only removes the sun's part of the light)
  smooth: 0.12,           // s: half width of the attitude smoothing window for aircraft at mid / hero distance (0 = off, see smooth.js)
  dropTankLead: 40,       // s before a Zero's first attack phase at which its drop tank is gone
  // r7 (g2-11): position lights of aircraft in the air before sunrise (glints.js), so a formation forming up in the twilight
  // reads at 2-10 km where the aircraft themselves are sub-pixel silhouettes.  Drawn at least navMinPx pixels across; the
  // light per lamp falls with the square of the enlargement but never below navFloor of its near value.
  navDay: 0.42,           // env.dayFactor at which position lights are no longer drawn (they fade in below it)
  navRange: 12000,        // m from the camera
  navSize: 0.3,           // m: radius of the glow of one lamp seen from close by
  navMinPx: 2.2,          // px: smallest drawn radius of a lamp
  navGain: 3.2,           // HDR intensity of a lamp seen from close by
  navFloor: 0.16,         // share of navGain kept however far the lamp is (an enlarged far lamp keeps reading as a point of light)
  navExt: 16000,          // m: e-folding distance of the lamps' extinction in the haze
};

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _a = new THREE.Vector3();
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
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
    // the plan names its leaders (battle/crews.js: info.command on the leaders the dossiers name): nobody else wears
    // stripes.  Only a plan without command titles (dev scenes, an older plan) has them inferred from its group structure.
    if (info.stripes == null && !info.command && !(leaders && leaders.hasCommand)) {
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
  stats: { flights: 0, parked: 0, static: 0, glints: 0, blobs: 0, cpuMs: 0, renderer: null },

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
    this.glints = new Glints(app, 1024);   // r7: 512 -> 1024 (position lights of a whole wave forming up)
    app.world.add(this.glints.mesh);
    if (this.blobs) this.blobs.dispose();
    this.blobs = new BlobShadows(app, Math.max(768, total + 64));
    app.world.add(this.blobs.mesh);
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
    leaders.hasCommand = (plan.flights || []).some((f) => f.info && f.info.command);
    for (const f of plan.flights || []) {
      const type = typeOf(f.type, f.id);
      if (!type) continue;
      const T = AIRCRAFT_TYPES[type];
      const rec = { f, type, variant: variantFor(f, plan, leaders), seed: hashString(f.id) & 0xffff, guns: null, exh: null, tTank: -Infinity };
      this._recs.set(f, rec);
      // Zeros launched with the 330 litre drop tank and let it go before combat.  The plan carries it (state(t).load === 'tank'
      // until info.tankRelease, battle/crews.js); only for a plan without tank state is it inferred: shown until shortly
      // before the flight's first attack phase, kept by a fighter that never attacks.
      if (type === 'a6m' && f.side === 'jp' && !(f.info && (f.info.tank === false || f.info.tank === true || 'tankRelease' in f.info))) {
        let tA = Infinity;
        try { for (let tt = f.t0; tt <= f.t1; tt += 15) if (f.state(tt).phase === 'attack') { tA = tt; break; } } catch (e) { tA = -Infinity; }
        rec.tTank = tA - TUNING.dropTankLead;
      }
      // what is left on the ground after the sortie
      const fate = f.fate;
      if (fate && (fate.kind === 'landed' || DEAD_ON_LAND[fate.kind])) {
        try {
          const p = f.getPosition(f.t1, new THREE.Vector3());
          const onLand = !H || !H.isWater(p.x, p.z);
          if (fate.kind === 'landed' && onLand) {
            this._static.push({ t: f.t1, type, position: p, quaternion: f.getQuaternion(f.t1, new THREE.Quaternion()), variant: rec.variant, wreck: 0, gear: 1, gy: H ? Math.max(0, H.at(p.x, p.z)) : p.y - (T.ground ? T.ground.y : 1.5), water: false });
            counts[type]++;
          } else if (DEAD_ON_LAND[fate.kind] && onLand && T.ground) {
            const gy = H ? H.at(p.x, p.z) : p.y;
            if (p.y - gy < 30) {     // it reached the ground (an aircraft that blew up in the air leaves nothing)
              f.getVelocity(f.t1 - 0.5, _v);
              const hdg = _v.x * _v.x + _v.z * _v.z > 1 ? vecToHeading(_v.x, _v.z) : (hashString(f.id) % 360);
              p.y = gy + T.ground.y;
              // what is left: shot down -> a burnt-out heap; a crash that burned (the fate's cause says so) -> burnt in
              // two on its wheels (Swenson's B-17C on the Hickam mat); any other crash -> broken, lying on one wing
              const wreck = fate.kind === 'shot_down' ? 1 : (/burn/i.test(fate.cause || '') ? 3 : 2);
              this._static.push({ t: f.t1, type, position: p, quaternion: attitudeQuat(hdg, T.ground.pitch, 0, new THREE.Quaternion()), variant: rec.variant, wreck, gear: 1, gy, water: false });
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
        variant: v, tFate: p.fate ? p.fate.t + (p.fate.kind === 'burned' ? burnDelay(p.id) : 0) : Infinity, wreck: p.fate ? (p.fate.kind === 'burned' ? 1 : p.fate.kind === 'destroyed' ? 2 : 0) : 0,
        beach: !!T.floatplane && !afloat, gear: afloat ? 0 : 1, gy: afloat ? 0 : p.pos[1], water: !!afloat,
      });
    }
    // renderer capacity: per type what the plan can ever show at once
    let need = false, total = 0;
    for (const id in counts) { const c = counts[id] + 8; total += counts[id]; if ((this._caps[id] || 0) < c) { this._caps[id] = c; if (this.renderer.types.has(id)) need = true; } }
    if (need || total + 64 > this.renderer.max) this._make(app, total);
    // build the geometry of every type of the plan now (otherwise the first appearance of a type costs a 20-60 ms hitch)
    for (const id in counts) this.renderer._typeRT(id);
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
    this._blobFrame(app, gm);
    st.flights = st.parked = st.static = 0;
    const low = this._low || (this._low = new Set());
    low.clear();
    const near = this._near || (this._near = []);
    near.length = 0;
    if (plan && app.worldVisible !== false) {
      const resY = app.uniforms.uResolution.value.y || 720;
      const pxK = resY / (2 * Math.tan((app.camera.fov * Math.PI) / 360));
      const heroK = (pxK / r.lodPx.hero) * TU.heroRange;       // hero distance = span * heroK
      this._midK = pxK / r.lodPx.mid;                          // mid-LOD distance = span * _midK (nearer than this an aircraft can cast into the shadow map)
      const o = this._o || (this._o = { type: '', position: _p, quaternion: _q, variant: null, load: null, gear: 0, prop: 1, wreck: 0, flaps: 0, brake: 0, canopy: 0, hook: 0, crew: undefined, beach: false });
      // ---- flights -----------------------------------------------------------------------------------
      const act = plan.activeFlights ? plan.activeFlights(t) : plan.flights;
      // camera basis for an early frustum test: an aircraft far away and out of view needs neither its attitude nor its
      // state (the most expensive getters of formation members); nearer than 4 km everything is processed, because a
      // low aircraft just outside the frame can still throw its shadow into it
      const cq = app.camera.quaternion, qx = cq.x, qy = cq.y, qz = cq.z, qw = cq.w;
      const rx = 1 - 2 * (qy * qy + qz * qz), ry = 2 * (qx * qy + qz * qw), rz = 2 * (qx * qz - qy * qw);
      const ux = 2 * (qx * qy - qz * qw), uy = 1 - 2 * (qx * qx + qz * qz), uz = 2 * (qy * qz + qx * qw);
      const bx = 2 * (qx * qz + qy * qw), by = 2 * (qy * qz - qx * qw), bz = 1 - 2 * (qx * qx + qy * qy);
      const tanY = Math.tan((app.camera.fov * Math.PI) / 360) / (app.camera.zoom || 1), tanX = tanY * app.camera.aspect;
      const secX = Math.hypot(1, tanX), secY = Math.hypot(1, tanY), KEEP2 = 4000 * 4000;
      this._pxW = (2 * tanY) / resY;                          // metres per pixel at 1 m (position lights' smallest size)
      for (let i = 0; i < act.length; i++) {
        const f = act[i], rec = this._recs.get(f);
        if (!rec || t < f.t0 || t > f.t1) continue;
        f.getPosition(t, _p);
        const dx = _p.x - cam.x, dy = _p.y - cam.y, dz = _p.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > KEEP2) {
          const R = AIRCRAFT_TYPES[rec.type].span, depth = -(dx * bx + dy * by + dz * bz);
          if (depth < -R || Math.abs(dx * rx + dy * ry + dz * rz) > depth * tanX + R * secX || Math.abs(dx * ux + dy * uy + dz * uz) > depth * tanY + R * secY) continue;
        }
        const hd = AIRCRAFT_TYPES[rec.type].span * heroK;
        if (d2 < hd * hd) { near.push({ rec, d2, parked: null }); continue; }
        this._addFlight(app, rec, t, d2, o, true);
      }
      // ---- parked -------------------------------------------------------------------------------------
      const pk = this._parked, far2 = (40 * pxK / r.lodPx.cull) ** 2;      // beyond this even a 40 m span is under the cull size
      for (let i = 0; i < pk.length; i++) {
        const p = pk[i], P = p.position;
        const dx = P.x - cam.x, dy = P.y - cam.y, dz = P.z - cam.z, d2 = dx * dx + dy * dy + dz * dz;
        if (d2 > far2) continue;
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
    this.blobs.end();
    st.glints = this.glints.n; st.blobs = this.blobs.n;
    st.cpuMs = performance.now() - t0;
  },

  /** Per-frame constants of the blob shadows: sun direction, darkness, where the shadow map already does the job. */
  _blobFrame(app, anchor) {
    const S = this._sh || (this._sh = { on: false, lx: 0, ly: 1, lz: 0, dark: 0, range2: 0, map: false, cx: 0, cy: 0, cz: 0, R: 0, texel: 1, rx: 1, rz: 0, ux: 0, uy: 0, uz: 0 });
    const B = this.blobs, env = app.env, L = env.sunDir, TU = this.tuning;
    B.mesh.position.copy(anchor);
    B.begin(anchor);
    S.on = !!(L && L.y > 0.045 && app.worldVisible !== false);
    if (!S.on) return;
    S.lx = L.x; S.ly = L.y; S.lz = L.z; S.range2 = TU.blobRange * TU.blobRange;
    const eSun = lum(env.sunColor) * L.y, eAmb = lum(env.ambientSky);
    S.dark = Math.min(0.8, (eSun / Math.max(eSun + eAmb, 1e-4)) * 0.92);
    // the fitted sun shadow map (sky system): inside it, and where its texels are fine enough, the real shadow is used
    const sky = app.getSystem && app.getSystem('sky'), sm = sky && sky.shadow;
    S.map = !!(app.quality.shadows && sm && sm.texel > 0 && sm.radius > 0);
    if (S.map) {
      S.cx = sm.center.x; S.cy = sm.center.y; S.cz = sm.center.z; S.R = sm.radius; S.texel = sm.texel;
      // light-view axes as three.js derives them: right = up x dir, up = dir x right
      const n = Math.hypot(L.z, L.x) || 1;
      S.rx = L.z / n; S.rz = -L.x / n;
      S.ux = L.y * S.rz; S.uy = L.z * S.rx - L.x * S.rz; S.uz = -L.y * S.rx;
    }
  },

  /**
   * Blob shadow of one aircraft: its planform projected along the sun onto the ground / sea.
   *   gy: ground height under the aircraft;  cast: the aircraft can cast into the shadow map this frame;
   *   water: over water;  flat: parked (no terrain sampling, the ground is the apron)
   */
  _blob(type, P, Q, gy, d2, cast, water, flat) {
    const S = this._sh, TU = this.tuning, T = AIRCRAFT_TYPES[type], H = this._app.height;
    const hs = T.span * 0.5, hl = T.length * 0.5;
    let h = Math.max(0.2, P.y - gy), gs = gy;
    let sx = P.x - (S.lx / S.ly) * h, sz = P.z - (S.lz / S.ly) * h;
    let gx = 0, gz = 0;
    if (!flat && H) {
      gs = Math.max(0, H.at(sx, sz));
      h = Math.max(0.2, P.y - gs);
      sx = P.x - (S.lx / S.ly) * h; sz = P.z - (S.lz / S.ly) * h;
      if (gs > 0.05) { gx = (H.at(sx + 8, sz) - H.at(sx - 8, sz)) / 16; gz = (H.at(sx, sz + 8) - H.at(sx, sz - 8)) / 16; water = false; }
      else water = true;
    }
    // weight: 1 where the shadow map cannot show this aircraft, 0 where it does
    let w = 1;
    if (S.map && cast && !water && d2 < T.span * this._midK * T.span * this._midK) {
      const dx = sx - S.cx, dy = gs - S.cy, dz = sz - S.cz;
      const lr = Math.abs(dx * S.rx + dz * S.rz), lu = Math.abs(dx * S.ux + dy * S.uy + dz * S.uz);
      const inside = 1 - smooth(0.86 * S.R, 0.98 * S.R, Math.max(lr, lu));
      const fine = 1 - smooth(T.span * 0.035, T.span * 0.075, S.texel);
      w = 1 - inside * fine;
    }
    if (w <= 0.01) return;

    // right and forward axes of the aircraft, sheared along the sun onto the horizontal plane
    const x = Q.x, y = Q.y, z = Q.z, qw = Q.w;
    let rx = 1 - 2 * (y * y + z * z), ry = 2 * (x * y + z * qw), rz = 2 * (x * z - y * qw);
    let fx = -2 * (x * z + y * qw), fy = -2 * (y * z - x * qw), fz = -(1 - 2 * (x * x + y * y));
    let k = ry / S.ly; rx -= S.lx * k; rz -= S.lz * k;
    k = fy / S.ly; fx -= S.lx * k; fz -= S.lz * k;
    let lr = Math.hypot(rx, rz), lf = Math.hypot(fx, fz);
    if (lr > 3) { rx *= 3 / lr; rz *= 3 / lr; lr = 3; }
    if (lf > 3) { fx *= 3 / lf; fz *= 3 / lf; lf = 3; }
    if (lr < 0.05 || lf < 0.05) return;
    // lifted clear of the terrain mesh (whose distant levels of detail differ from the height raster); parked aircraft
    // stand on flat aprons and must not be overdrawn by their own shadow, so theirs stays low and fades out earlier
    const dist = Math.sqrt(d2), lift = flat ? 0.1 + dist * 0.0005 : (water ? 0.3 : 0.14) + dist * 0.0016;
    if (flat) w *= 1 - smooth(3000, 4500, dist);
    const soft = 0.1 + (h / S.ly) * 0.0047 + dist * 0.0006;      // sun penumbra + a pixel of softness far away
    const dark = S.dark * w * (water ? TU.blobWater : 1) * (1 - smooth(0.65 * TU.blobAgl, TU.blobAgl, h));
    rx *= hs; rz *= hs; fx *= hl; fz *= hl;
    this.blobs.add(sx, gs + lift, sz, rx, gx * rx + gz * rz, rz, fx, gx * fx + gz * fz, fz, dark, soft, T.span / 13);
  },

  _addStatic(s, wreck, d2, o) {
    o.type = s.type; o.position = s.position; o.quaternion = s.quaternion; o.variant = s.variant;
    o.load = null; o.gear = wreck === 1 ? 0 : s.gear; o.prop = 0; o.wreck = wreck; o.flaps = 0; o.brake = 0; o.canopy = 0; o.hook = 0; o.crew = false; o.beach = !!s.beach; o.maxDetail = 2;
    this.renderer.add(o);
    const near = d2 < this.tuning.shadowRange * this.tuning.shadowRange;
    if (near) this._low.add(s.type);
    if (this._sh.on && d2 < this._sh.range2) this._blob(s.type, s.position, s.quaternion, s.gy, d2, near, s.water, true);
  },

  _addFlight(app, rec, t, d2, o, havePos) {
    const f = rec.f, TU = this.tuning;
    const s = f.state(t);
    if (s.phase === 'gone') return;
    if (!havePos) f.getPosition(t, _p);
    // near aircraft: a short symmetric average of the plan's attitude (segment joins can step the bank angle);
    // aircraft on a deck follow the ship exactly
    const mk = AIRCRAFT_TYPES[rec.type].span * this._midK;
    if (TU.smooth > 0 && d2 < mk * mk && s.phase !== 'deck') smoothQuaternion(f, t, TU.smooth, _q); else f.getQuaternion(t, _q);
    const thr = s.throttle == null ? 0.7 : s.throttle;
    let prop = thr <= 0.01 ? 0 : TU.idleProp + (1 - TU.idleProp) * Math.min(1, thr);
    const ground = s.phase === 'deck' || s.phase === 'landing' || s.phase === 'takeoff';
    if (!ground && s.phase !== 'crashing' && prop < 0.5) prop = 0.5;      // an aircraft in the air has a turning propeller
    o.type = rec.type; o.position = _p; o.quaternion = _q; o.variant = rec.variant;
    o.load = s.load || (t < rec.tTank ? 'tank' : null); o.gear = s.gear || 0; o.prop = prop; o.wreck = 0;
    o.flaps = s.flaps || 0; o.brake = s.brake || 0; o.hook = s.hook || 0;
    o.canopy = s.phase === 'deck' || s.phase === 'takeoff' ? 1 : 0;       // canopies open on deck and for take-off
    o.crew = true; o.beach = false;
    // a deck full of aircraft: only the nearest are worth the hero level (ln_deck had 300 k triangles of hero aircraft)
    o.maxDetail = s.phase === 'deck' && d2 > TU.deckHeroRange * TU.deckHeroRange ? 1 : 2;
    this.renderer.add(o);
    this.stats.flights++;
    // shadows near the ground
    const SH = this._sh;
    if ((d2 < TU.shadowRange * TU.shadowRange || (SH.on && d2 < SH.range2)) && _p.y < 1600) {
      const g0 = app.height ? app.height.at(_p.x, _p.z) : 0, gy = Math.max(0, g0), agl = _p.y - gy;
      const cast = d2 < TU.shadowRange * TU.shadowRange && agl < TU.shadowAgl;
      if (cast) this._low.add(rec.type);
      if (SH.on && d2 < SH.range2 && agl < TU.blobAgl && s.phase !== 'deck') this._blob(rec.type, _p, _q, gy, d2, cast, g0 <= 0, false);
    }
    // muzzle flashes and exhaust flames
    const firing = s.firing && d2 < TU.glintRange * TU.glintRange;
    const night = 1 - app.env.dayFactor / TU.exhaustDay;
    const exhaust = night > 0 && prop > 0.1 && d2 < TU.exhaustRange * TU.exhaustRange;
    const nav = TU.navDay > 0 && !ground && s.phase !== 'crashing' && d2 < TU.navRange * TU.navRange ? 1 - app.env.dayFactor / TU.navDay : 0;
    if (nav > 0) this._navLights(rec, _p, _q, Math.sqrt(d2), Math.min(1, nav * 1.6));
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
        G.add(_a, 0.2 + 0.3 * h, 5 * h, 3.4 * h, 1.3 * h, 1);
      }
    }
    if (exhaust) {
      const k = Math.floor(t * 20);
      for (let e = 0; e < rec.exh.length; e++) {
        const a = rec.exh[e], h = 0.7 + 0.3 * hash3(k, e, rec.seed);
        const I = night * h * (0.35 + 0.9 * prop);
        _a.set(a[0] * 1.08, a[1], a[2] + 0.25).applyQuaternion(_q).add(_p);
        // short stub flames: orange at idle (rich mixture), paler and bluer at take-off power
        G.add(_a, 0.12 + 0.1 * prop, (1.25 - 0.35 * prop) * I, (0.5 + 0.15 * prop) * I, (0.22 + 0.5 * prop) * I, 0);
      }
    }
  },

  /** r7: red (port) / blue-green (starboard) wing-tip lamps and a white tail lamp of an aircraft in the air before sunrise. */
  _navLights(rec, p, q, dist, nav) {
    const m = AIRCRAFT_TYPES[rec.type], TU = this.tuning, G = this.glints;
    const size = Math.max(TU.navSize, (this._pxW || 0.001) * dist * TU.navMinPx);
    const k = TU.navSize / size;
    const I = nav * TU.navGain * Math.max(k * k, TU.navFloor) * Math.exp(-dist / TU.navExt);
    if (I < 0.01) return;
    const hs = m.span * 0.49;
    _a.set(-hs, 0.05, 0.1).applyQuaternion(q).add(p); G.add(_a, size, 1.0 * I, 0.07 * I, 0.03 * I, 0);
    _a.set(hs, 0.05, 0.1).applyQuaternion(q).add(p); G.add(_a, size, 0.08 * I, 0.75 * I, 0.7 * I, 0);
    _a.set(0, m.height * 0.45, m.length * 0.49).applyQuaternion(q).add(p); G.add(_a, size * 0.8, 0.55 * I, 0.5 * I, 0.42 * I, 0);
  },

  dispose(app) {
    if (this._onPlan) app.events.off('plan-ready', this._onPlan);
    if (this.renderer) this.renderer.dispose();
    if (this.glints) this.glints.dispose();
    if (this.blobs) this.blobs.dispose();
    this.renderer = null;
  },
};

// r5: a parked aircraft set on fire keeps its shape for 2-4 min while it burns (hashed per aircraft) before it is drawn burnt out
// (wreck 1); it collapsed the instant it ignited, so the fires at Kaneohe read as bonfires on flat hulks.  'destroyed' stays immediate.
const BURN_DELAY = [120, 240];
function burnDelay(id) { let h = 2166136261; for (let i = 0; i < id.length; i++) { h ^= id.charCodeAt(i); h = Math.imul(h, 16777619); } return BURN_DELAY[0] + (BURN_DELAY[1] - BURN_DELAY[0]) * ((h >>> 0) / 4294967296); }

export default system;
