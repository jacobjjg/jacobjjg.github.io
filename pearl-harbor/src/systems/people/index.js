// People system: crowds and vignettes.  See README.md.
//
// Every frame: pick the groups whose time window contains app.time.sim and that lie within figure range of the camera,
// build their timelines on first use (deterministic generators), evaluate every person (pure function of sim time) and
// write the instance buffers of the crowd renderer.  Nothing is carried from frame to frame.
import * as THREE from 'three';
import { DEG } from '../../core/geo.js';
import { T } from '../../core/timeutil.js';
import { createCrowd } from './crowd.js';
import { createPopulation } from './vignettes.js';
import { evalPerson, makeOut, deckOf, frameFromBoat, makeFrame, DRESS, HAT, PROP, dressOf } from './behaviours.js';
import * as behaviours from './behaviours.js';
import { CLIPS, clipId } from './crowd_clips.js';

const HERO_D = 46, MID_D = 190, FAR_D = 1500, SHADOW_D = 130, RIPPLE_D = 320;   // metres at a 35 deg lens
const SPLASH = { near: 70, far: 800, px: 4, minM: 1.4, alpha: 0.75 };          // r6: distant swimmers' splash patches (decal type 3)
const POSE_CLIP = { sit: 'sit', sit_scope: 'operate', sit_plot: 'operate', phone: 'phone', stand: 'idle', walk: 'walk' };
const _c = new THREE.Vector3(), _s = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _an = new THREE.Vector3(), _v = new THREE.Vector3(), _v2 = new THREE.Vector3();

export default {
  id: 'people',
  order: 44,
  /** LOD distances (m at a 35 deg lens) - tunable */
  lod: { hero: HERO_D, mid: MID_D, far: FAR_D },

  async init(app) {
    this.app = app;
    this.cap = Math.max(200, Math.round(4000 * (app.quality.crowd != null ? app.quality.crowd : 1)));
    this.crowd = createCrowd(app, { cap: this.cap, heroCap: Math.round(this.cap * 0.15), midCap: Math.round(this.cap * 0.45) });
    this.pop = await createPopulation(app);
    this.out = makeOut(); this.out2 = makeOut(); this.cand = [];
    this.stats = { groups: 0, active: 0, built: 0, people: 0, drawn: 0, hero: 0, mid: 0, far: 0, calls: 0, triangles: 0, cap: this.cap, buildMs: 0 };
    this.gen = behaviours; this.clips = CLIPS;
    // one entity per vignette so the director can point cameras at them
    for (const v of this.pop.vignettes) {
      const G = v.group, t0 = T(v.t0), t1 = v.t1 ? T(v.t1) : t0 + 1800, a = v.anchor;
      const h0 = a ? app.height.at(a.x, a.z) : 0, fixed = a ? new THREE.Vector3(a.x, (Number.isFinite(h0) ? Math.max(0, h0) : 0) + 1.2, a.z) : new THREE.Vector3();
      app.registry.add({ id: v.entityId, kind: 'group', side: v.research && /akagi|kido|fuchida|iida|sakamaki|niihau/.test(v.id) ? 'jp' : 'us', name: v.title, radius: G ? Math.min(G.radius, 80) : 30,
        getPosition: (t, out = new THREE.Vector3()) => { const tt = Math.max(t0, Math.min(t1, t)); return (G && v.camera && v.camera.focus && this._focus(v, G, tt, out)) || (G ? G.getCenter(tt, out) : out.copy(fixed)); }, isActive: (t) => t >= t0 && t <= t1,
        info: { vignette: v.id, title: v.title, staged: !!G, confidence: v.research.confidence, posConfidence: v.research.posConfidence, count: v.research.count, text: (v.research.actions || [])[0] || '', camera: v.camera || null } });
    }
    // one entity per NAMED person of the staged vignettes (kind 'person', id person_<name>), so that the director can frame and
    // label Miller, Fuqua, Finn ... themselves.  A man who appears in two vignettes (Miller, White) is one entity.
    this.persons = new Map();
    const slug = (n) => 'person_' + n.toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
    for (const v of this.pop.vignettes) {
      if (!v.group) continue;
      for (const d of v.directives || []) for (const n of [...(d.name || []), ...(d.names || []), ...(d.casualty && d.casualty.name ? [d.casualty.name] : []), ...(d.riders && d.riders.name ? d.riders.name : [])]) {
        if (!n) continue;
        const id = slug(n); let P = this.persons.get(id);
        if (!P) {
          P = { id, name: n.replace(/\s*\(.*?\)/g, ''), groups: [], vignettes: [] }; this.persons.set(id, P);
          app.registry.add({ id, kind: 'person', side: v.entityId && /akagi|kido|fuchida/.test(v.id) ? 'jp' : 'us', name: P.name, radius: 1.5,
            getPosition: (t, out = new THREE.Vector3()) => this.personPosition(id, t, out) || out.copy(app.registry.get(v.entityId).getPosition(t, _v)), isActive: (t) => !!this.personPosition(id, t, _v2),
            info: { vignettes: P.vignettes, title: P.name, text: (v.research.actions || [])[0] || '' } });
        }
        if (!P.groups.includes(v.group)) { P.groups.push(v.group); P.vignettes.push(v.id); }
      }
    }
  },

  // ---- public API ---------------------------------------------------------------------------------------------
  /** [{ id, entityId, title, t0, t1 (sim s), staged, present, confidence, camera, people }] */
  listVignettes() { return this.pop.vignettes.map((v) => ({ id: v.id, entityId: v.entityId, title: v.title, t0: T(v.t0), t1: v.t1 ? T(v.t1) : null, staged: !!v.staged, present: !!v.present, confidence: v.research.confidence, camera: v.camera || null, people: v.group && v.group.built ? v.group.people.length : null })); },
  /** full record of data/vignettes.json + { group, entityId, present } */
  getVignette(id) { return this.pop.vignetteById.get(id) || null; },
  /**
   * Add a group.  Scripted: { id, anchor: entityId | [x,y,z], radius, t0, t1, build(C, G) } - build uses the generators in
   * `people.gen` (behaviours.js).  Posted (radar operators): { id, anchor, dress, members: [{ id, pos, headingDeg, pose }], isActive(t), posts(t) }.
   */
  addGroup(spec) {
    const G = this.pop.addGroup(spec);
    if (G.posts) G.members = (spec.members || []).map((m, i) => ({ seed: (i * 0.37 + 0.11) % 1, scale: 1, skin: (i * 0.53) % 1, v: (i * 0.71) % 1, dress: (DRESS[spec.dress] || DRESS.army_khaki).id, hat: HAT.none }));
    return G;
  },
  getGroup(id) { return this.pop.byId.get(id) || null; },
  /** the subject of a vignette (camera.focus: { person: name } | { boat: index } | { role: 'push' | 'overboard' | ... } | { first: true } | { entity: id }) at sim time t, or null: what its entity reports as its position */
  _focus(v, G, t, out) {
    const f = v.camera.focus;
    if (f.person) return this.personPosition(f.person, t, out);
    if (f.entity) { const e = this.app.registry.get(f.entity); return e && e.getPosition ? e.getPosition(t, out) : null; }   // another system's entity (the Opana set)
    if (f.role || f.first) { if (!G.built) this.pop.ensureBuilt(G); G.prepare(t, null); for (const p of G.people) if ((f.first || p.role === f.role) && evalPerson(p, t, G, this.out2)) return out.set(this.out2.x, this.out2.y + 1.0, this.out2.z); return null; }
    if (f.boat != null) { if (!G.built) this.pop.ensureBuilt(G); const b = G.boats[f.boat]; if (!b) return null; const F = frameFromBoat(this._bf || (this._bf = makeFrame()), b, t); return out.set(F.ox, 1.0, F.oz); }
    return null;
  },
  /** [{ id: 'person_doris_miller', name, vignettes: [ids] }] - the named people (each is also a registry entity of kind 'person') */
  listPeople() { return [...this.persons.values()].map((P) => ({ id: P.id, name: P.name, vignettes: P.vignettes.slice() })); },
  /** global position of a named person (entity id or name) at sim time t: chest height; null while he is not on stage. Pure function of t. */
  personPosition(idOrName, t, out = new THREE.Vector3()) {
    const P = this.persons.get(idOrName) || [...this.persons.values()].find((q) => q.name === idOrName); if (!P) return null;
    for (const G of P.groups) {
      if (t < G.t0 || t > G.t1) continue;
      if (!G.built) this.pop.ensureBuilt(G);
      G.prepare(t, null);
      for (const p of G.people) if (p.name && p.name.replace(/\s*\(.*?\)/g, '') === P.name && evalPerson(p, t, G, this.out2)) return out.set(this.out2.x, this.out2.y + (this.out2.up ? 1.1 : 0.4), this.out2.z);
    }
    return null;
  },
  /** dev: point the camera at a named person at sim time t (default: now) */
  lookAtPerson(idOrName, o = {}) {
    if (o.t != null) this.app.seekSim(o.t);
    const p = this.personPosition(idOrName, this.app.time.sim, new THREE.Vector3()); if (!p) return false;
    const az = (o.az != null ? o.az : 135) * DEG, el = (o.el != null ? o.el : 10) * DEG, d = o.dist || 12;
    this.app.setCamera([p.x + Math.sin(az) * Math.cos(el) * d, p.y + Math.sin(el) * d, p.z - Math.cos(az) * Math.cos(el) * d], [p.x, p.y, p.z], o.fov || 30);
    return true;
  },
  /** dev: point the camera at a vignette using its camera hint */
  lookAtVignette(id) { const v = this.getVignette(id); if (!v) return false; const c = v.camera || {}; if (c.t) this.app.seekSim(c.t); return this.app.lookAtEntity(v.entityId, { dist: c.dist || 80, az: c.az != null ? c.az : 135, el: c.el != null ? c.el : 12, fov: c.fov || 30 }); },

  // ---- per frame ----------------------------------------------------------------------------------------------
  update(app) {
    const crowd = this.crowd, pop = this.pop;
    if (!crowd) return;
    if (app.worldVisible === false) { crowd.root.visible = false; return; }
    crowd.root.visible = true;
    const t = app.time.sim, cam = app.camera, cp = cam.position, st = this.stats;
    const fovK = Math.tan((cam.fov * DEG) / 2) / Math.tan(17.5 * DEG), maxD = this.lod.far / fovK, heroD = this.lod.hero / fovK, midD = this.lod.mid / fovK;
    cam.updateMatrixWorld(); _pm.copy(cam.matrixWorld).invert(); _pm.premultiply(cam.projectionMatrix); _fr.setFromProjectionMatrix(_pm);
    const O = app.origin || { x: 0, y: 0, z: 0 };
    // candidate groups
    const cand = this.cand; cand.length = 0; let active = 0;
    for (const G of pop.groups) {
      if (!G.isActive(t)) continue;
      active++;
      G.getCenter(t, _c);
      const d = Math.max(0, _c.distanceTo(cp) - G.radius);
      if (d > maxD) continue;
      _s.center.set(_c.x - O.x, _c.y - O.y, _c.z - O.z); _s.radius = G.radius + 25;
      if (!_fr.intersectsSphere(_s)) continue;
      G._d = d - (G.priority || 0) * 40; cand.push(G);
    }
    cand.sort((a, b) => a._d - b._d);
    _an.set(Math.round(cp.x / 64) * 64, 0, Math.round(cp.z / 64) * 64);
    crowd.begin(_an);
    crowd.materialFar.uniforms.uFat.value = fovK;
    // contact shadows: strength = the share of a sunlit horizontal surface's light that comes straight from the sun
    const sun = app.env.sunDir, E = app.env, tv = app.time.visual != null ? app.time.visual : t;
    const lumS = E.sunColor ? 0.2126 * E.sunColor.r + 0.7152 * E.sunColor.g + 0.0722 * E.sunColor.b : 2, lumA = E.ambientSky ? 0.2126 * E.ambientSky.r + 0.7152 * E.ambientSky.g + 0.0722 * E.ambientSky.b : 0.6;
    const shOn = sun.y > 0.035 && lumS > 0.02, shD = SHADOW_D / fovK, ripD = RIPPLE_D / fovK;
    const pxM = 2 * Math.tan(((app.camera.fov || 35) * Math.PI) / 360) / Math.max(1, app.uniforms.uResolution ? app.uniforms.uResolution.value.y : 540);   // r6: metres per pixel per metre
    const out = this.out, planes = _fr.planes;
    let drawn = 0, people = 0, built = 0; const b0 = app.dev ? performance.now() : 0;
    // live relief: the frame-time governor's crowd multiplier (app.quality.dyn.crowd <= 1) trims the farthest groups' figures
    const dyn = app.quality && app.quality.dyn, cap = dyn && dyn.crowd > 0 && dyn.crowd < 1 ? Math.max(200, Math.round(this.cap * dyn.crowd)) : this.cap;
    for (const G of cand) {
      if (drawn >= cap) break;
      if (!G.built) { pop.ensureBuilt(G); built++; }
      G.prepare(t, tv);
      if (G.posts) { drawn += this._posted(G, t, tv, cp, heroD, midD, maxD); continue; }
      const P = G.people; people += P.length;
      for (let i = 0; i < P.length; i++) {
        const p = P[i];
        if (!evalPerson(p, t, G, out)) continue;
        const dx = out.x - cp.x, dy = out.y - cp.y, dz = out.z - cp.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz);
        if (d > maxD) continue;
        const rx = out.x - O.x, ry = out.y - O.y + 0.9, rz = out.z - O.z; let vis = true;
        for (let k = 0; k < 6; k++) { const pl = planes[k]; if (pl.normal.x * rx + pl.normal.y * ry + pl.normal.z * rz + pl.constant < -2.5) { vis = false; break; } }
        if (!vis) continue;
        if (!crowd.add(d < heroD ? 0 : d < midD ? 1 : 2, out, p)) break;
        drawn++;
        if (out.water > 0) {
          if (d < ripD) { const a = p.seed * 6.28; crowd.decal(1, out.x, 0.06, out.z, 2.6 * out.water, 0.26 * (1 - d / ripD) * (1 - 0.6 * out.oil), 1 + 0.25 * p.seed, 0, Math.cos(a), 0, Math.sin(a), 0, 1, 0); }
          // r6: beyond SPLASH.near a swimmer also churns a small white patch held at about SPLASH.px pixels (br_oil: the men in the
          // water did not read at 165-195 m); fades out beyond SPLASH.far
          if (d > SPLASH.near && d < SPLASH.far / fovK) {
            const k = Math.min(1, (d - SPLASH.near) / SPLASH.near) * (1 - Math.max(0, (d * fovK - SPLASH.far * 0.6) / (SPLASH.far * 0.4)));
            const w = Math.max(SPLASH.minM, d * pxM * SPLASH.px) * out.water;
            // upright, facing the camera: a flat patch on the water is foreshortened to under a pixel from a low camera
            const hl = Math.hypot(dx, dz) || 1, nx = -dx / hl, nz = -dz / hl;
            if (k > 0.01) crowd.decal(3, out.x, w * 0.28, out.z, w, SPLASH.alpha * k * (1 - 0.45 * out.oil), p.seed, 0, -nz, 0, nx, nx, 0, nz);
          }
        }
        else if (shOn && d < shD && out.seg.f0 === out.seg.f1 && (out.seg.f0 === 0 || out.frame)) {
          // the surface the man stands on: the ground, a deck (which may list), the side plating or the bottom of a capsized hull
          let nx = 0, ny = 1, nz = 0, lift = 0.07;
          const F = out.frame;
          if (F) {
            const m = F.m; lift = 0.045;
            if (out.seg.f0 === 1 && G.entity) {
              if (G._dl == null) { let lo = 1e9; for (const r of deckOf(G.entity).rects) lo = Math.min(lo, r.y); G._dl = lo; }
              if (out.ly < -(G.entity.draught || 8) + 0.9) { nx = -m[1]; ny = -m[4]; nz = -m[7]; } else if (out.ly < G._dl - 0.9) { const sg = out.lx < 0 ? -1 : 1; nx = sg * m[0]; ny = sg * m[3]; nz = sg * m[6]; } else { nx = m[1]; ny = m[4]; nz = m[7]; }
            } else { nx = m[1]; ny = m[4]; nz = m[7]; }
          }
          const nL = nx * sun.x + ny * sun.y + nz * sun.z;
          if (ny > 0.3 && nL > 0.05) {
            const up = out.up && CLIPS_UP[out.cA], h = up ? 1.72 * p.scale : CLIPS_LOW[out.cA] ? 0.32 : 0.85, k = (h * ny) / nL;
            let sx = -k * sun.x, sy = h - k * sun.y, sz = -k * sun.z, len = Math.sqrt(sx * sx + sy * sy + sz * sz);
            if (len < 0.05) { sx = 1 - nx * nx; sy = -nx * ny; sz = -nx * nz; const l = Math.hypot(sx, sy, sz) || 1; sx /= l; sy /= l; sz /= l; len = 0.05; } else { sx /= len; sy /= len; sz /= len; }
            const a = Math.min(0.88, (lumS * nL) / (lumS * nL + lumA) * 1.05) * (1 - d / shD) * (len > 7 ? Math.max(0, 1 - (len - 7) / 5) : 1);
            if (a > 0.02) crowd.decal(up ? 0 : 2, out.x + nx * lift, out.y + ny * lift, out.z + nz * lift, up ? 0.8 : CLIPS_LOW[out.cA] ? 1.5 : 0.95, a, p.seed, Math.min(len, 12), sx, sy, sz, nx, ny, nz);
          }
        }
      }
      for (let i = 0; i < G.cars.length; i++) this._car(G.cars[i], t, cp, maxD);
      for (let i = 0; i < G.boats.length; i++) { const F = G.frames[2 + i], b = G.boats[i]; if (t < b.knots[0][0] - 600 || t > b.knots[b.knots.length - 1][0] + 600) continue; if (_v.set(F.ox, 0, F.oz).distanceTo(cp) < maxD * 2) crowd.boat(F.ox, F.oy, F.oz, b.length, F.heading * DEG); }
    }
    crowd.end();
    this._prebuild(app);
    st.groups = pop.groups.length; st.active = active; st.near = cand.length; st.people = people; st.drawn = drawn; st.hero = crowd.stats.hero; st.mid = crowd.stats.mid; st.far = crowd.stats.far;
    st.calls = crowd.stats.calls; st.triangles = crowd.stats.triangles; st.built += built; if (built && app.dev) st.buildMs += performance.now() - b0;
  },

  /**
   * Look-ahead build (documentary playback): while a shot plays, build the groups the NEXT shot will show on its first
   * frame (app.prefetch: its sim time and camera; groups active then, within figure range of that camera or near its
   * target), nearest first, one group per frame, so the cut does not stall on a crowd build.  Builds are deterministic, so
   * when one happens never changes what is drawn.  Without app.prefetch (older core) the director's next shot is used.
   */
  _prebuild(app) {
    const pf = app.prefetch;
    let key = null;
    if (pf && pf.enabled !== false) { if (!pf.active) return; key = 'pf' + pf.seq; }
    else {
      const dir = app.getSystem && app.getSystem('director'), st = dir && dir.state;
      if (!st || st.mode !== 'doc' || !dir.shots) return;
      const nx = dir.shots[st.shotIndex + 1];
      if (!nx || nx.start - st.t > 8) return;
      key = nx.id;
    }
    if (app.time.jumped) return;                      // not on a cut frame
    if (this._pbShot !== key) { this._pbShot = key; this._pbList = null; try { this._pbList = pf && pf.enabled !== false ? this._prefetchList(pf) : this._prebuildList(app, app.getSystem('director').shots[app.getSystem('director').state.shotIndex + 1]); } catch (e) { this._pbList = null; } }
    const L = this._pbList; if (!L || !L.length) return;
    while (L.length) { const G = L.shift(); if (!G.built) { this.pop.ensureBuilt(G); this.stats.prebuilt = (this.stats.prebuilt || 0) + 1; break; } }   // one group per frame
  },
  /** the groups the prefetch camera will consider (same range test as update(), plus anything within 700 m of its target) */
  _prefetchList(pf) {
    const ts = pf.t, cp = pf.camPos, fovK = Math.tan(((pf.fov || 35) * DEG) / 2) / Math.tan(17.5 * DEG), maxD = this.lod.far / fovK, out = [];
    for (const G of this.pop.groups) {
      if (G.built || !G.isActive(ts)) continue;
      G.getCenter(ts, _c);
      const d = Math.max(0, _c.distanceTo(cp) - G.radius), dt = _c.distanceTo(pf.target) - G.radius;
      if (d <= maxD || dt < 700) { G._pd = Math.min(d, dt) - (G.priority || 0) * 40; out.push(G); }
    }
    return out.sort((a, b) => a._pd - b._pd);
  },
  /** a car of a group at sim time t: piecewise linear along its knots, parked at the last one until the group ends */
  _car(car, t, cp, maxD) {
    const K = car.knots, n = K.length; if (t < K[0][0] || t > car.until) return;
    let k = 0; while (k < n - 2 && t >= K[k + 1][0]) k++;
    const a = K[k], b = K[k + 1], u = Math.min(1, Math.max(0, (t - a[0]) / Math.max(1e-3, b[0] - a[0])));
    const x = a[1] + (b[1] - a[1]) * u, z = a[2] + (b[2] - a[2]) * u;
    if (Math.hypot(x - cp.x, z - cp.z) > maxD) return;
    const H = this.app.height, y = H ? Math.max(0, H.at(x, z)) : 0;
    this.crowd.car(x, y, z, Math.atan2(b[1] - a[1], -(b[2] - a[2])));
  },

  /** groups whose members are posted by another system every frame (radar operators) */
  _posted(G, t, tv, cp, heroD, midD, maxD) {
    let posts; try { posts = G.posts(t) || []; } catch (e) { return 0; }
    const out = this.out; let n = 0;
    for (let i = 0; i < posts.length; i++) {
      const q = posts[i], m = G.members[i] || G.members[0]; if (!m || q.pose === 'away' || !q.pos) continue;
      const x = q.pos.x != null ? q.pos.x : q.pos[0], y = q.pos.y != null ? q.pos.y : q.pos[1], z = q.pos.z != null ? q.pos.z : q.pos[2];
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z); if (d > maxD) continue;
      const c = CLIPS[POSE_CLIP[q.pose] || 'idle'], a = -(q.headingDeg || 0) * DEG / 2;
      out.x = x; out.y = y; out.z = z; out.qx = 0; out.qy = Math.sin(a); out.qz = 0; out.qw = Math.cos(a);
      out.cA = out.cB = c.id; out.pA = out.pB = ((m.seed + tv / c.period) % 1 + 1) % 1; out.blend = 0; out.hat = m.hat; out.prop = c.prop ? PROP[c.prop] : 0; out.oil = 0; out.water = 0;
      if (this.crowd.add(d < heroD ? 0 : d < midD ? 1 : 2, out, m)) n++;
    }
    return n;
  },

  dispose() { if (this.crowd) this.crowd.dispose(); this.crowd = null; },
};

// clip id -> stands upright (long shadow) or lies / sits (short blob)
const CLIPS_UP = Object.values(CLIPS).sort((a, b) => a.id - b.id).map((c) => c.upright >= 0.8 && !['crouch', 'kneel', 'sit', 'sit_ground', 'sit_phone', 'operate', 'slide', 'push'].includes(c.name));
// ... or lies flat (wide low blob)
const CLIPS_LOW = Object.values(CLIPS).sort((a, b) => a.id - b.id).map((c) => ['prone', 'lie_wounded', 'lie_dead', 'slide'].includes(c.name));
void clipId; void PROP; void dressOf;
