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
import { evalPerson, makeOut, DRESS, HAT, PROP, dressOf } from './behaviours.js';
import * as behaviours from './behaviours.js';
import { CLIPS, clipId } from './crowd_clips.js';

const HERO_D = 46, MID_D = 190, FAR_D = 1500, SHADOW_D = 130, RIPPLE_D = 320;   // metres at a 35 deg lens
const POSE_CLIP = { sit: 'sit', sit_scope: 'operate', sit_plot: 'operate', phone: 'idle', stand: 'idle', walk: 'walk' };
const _c = new THREE.Vector3(), _s = new THREE.Sphere(), _fr = new THREE.Frustum(), _pm = new THREE.Matrix4(), _an = new THREE.Vector3(), _v = new THREE.Vector3();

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
    this.out = makeOut(); this.cand = [];
    this.stats = { groups: 0, active: 0, built: 0, people: 0, drawn: 0, hero: 0, mid: 0, far: 0, calls: 0, triangles: 0, cap: this.cap, buildMs: 0 };
    this.gen = behaviours; this.clips = CLIPS;
    // one entity per vignette so the director can point cameras at them
    for (const v of this.pop.vignettes) {
      const G = v.group, t0 = T(v.t0), t1 = v.t1 ? T(v.t1) : t0 + 1800, a = v.anchor;
      const h0 = a ? app.height.at(a.x, a.z) : 0, fixed = a ? new THREE.Vector3(a.x, (Number.isFinite(h0) ? Math.max(0, h0) : 0) + 1.2, a.z) : new THREE.Vector3();
      app.registry.add({ id: v.entityId, kind: 'group', side: v.research && /akagi|kido|fuchida|iida|sakamaki|niihau/.test(v.id) ? 'jp' : 'us', name: v.title, radius: G ? Math.min(G.radius, 80) : 30,
        getPosition: (t, out = new THREE.Vector3()) => (G ? G.getCenter(Math.max(t0, Math.min(t1, t)), out) : out.copy(fixed)), isActive: (t) => t >= t0 && t <= t1,
        info: { vignette: v.id, staged: !!G, confidence: v.research.confidence, posConfidence: v.research.posConfidence, count: v.research.count, text: (v.research.actions || [])[0] || '', camera: v.camera || null } });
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
    const sun = app.env.sunDir, elev = app.env.sunElevation != null ? app.env.sunElevation : 20, sh = Math.hypot(sun.x, sun.z) || 1;
    const shYaw = Math.atan2(-sun.z / sh, -sun.x / sh), shLen = Math.min(7, 1 / Math.tan(Math.max(8, elev) * DEG)), shA = 0.42 * Math.max(0, Math.min(1, (elev - 2) / 6)) * (app.env.dayFactor != null ? app.env.dayFactor : 1);
    const out = this.out, planes = _fr.planes;
    let drawn = 0, people = 0, built = 0; const b0 = app.dev ? performance.now() : 0;
    for (const G of cand) {
      if (drawn >= this.cap) break;
      if (!G.built) { pop.ensureBuilt(G); built++; }
      G.prepare(t);
      if (G.posts) { drawn += this._posted(G, t, cp, heroD, midD, maxD); continue; }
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
        if (out.water > 0) { if (d < RIPPLE_D / fovK) crowd.decal(1, out.x, 0.06, out.z, 2.4 * out.water, p.seed * 6.28, 0.55 * (1 - d / (RIPPLE_D / fovK)), 1 + 0.25 * p.seed); }
        else if (shA > 0.02 && d < SHADOW_D / fovK && (out.seg.f0 === 0 || G.frames[out.seg.f0].flat) && out.seg.f0 === out.seg.f1) {
          const up = CLIPS_UP[out.cA]; crowd.decal(0, out.x, out.y + 0.07, out.z, up ? 0.62 : 1.5, shYaw, shA * (1 - d / (SHADOW_D / fovK)), up ? (1.75 * shLen) / 0.62 : 1);
        }
      }
      for (let i = 0; i < G.boats.length; i++) { const F = G.frames[2 + i], b = G.boats[i]; if (t < b.knots[0][0] - 600 || t > b.knots[b.knots.length - 1][0] + 600) continue; if (_v.set(F.ox, 0, F.oz).distanceTo(cp) < maxD * 2) crowd.boat(F.ox, F.oy, F.oz, b.length, -F.heading * DEG); }
    }
    crowd.end();
    st.groups = pop.groups.length; st.active = active; st.near = cand.length; st.people = people; st.drawn = drawn; st.hero = crowd.stats.hero; st.mid = crowd.stats.mid; st.far = crowd.stats.far;
    st.calls = crowd.stats.calls; st.triangles = crowd.stats.triangles; st.built += built; if (built && app.dev) st.buildMs += performance.now() - b0;
  },

  /** groups whose members are posted by another system every frame (radar operators) */
  _posted(G, t, cp, heroD, midD, maxD) {
    let posts; try { posts = G.posts(t) || []; } catch (e) { return 0; }
    const out = this.out; let n = 0;
    for (let i = 0; i < posts.length; i++) {
      const q = posts[i], m = G.members[i] || G.members[0]; if (!m || q.pose === 'away' || !q.pos) continue;
      const x = q.pos.x != null ? q.pos.x : q.pos[0], y = q.pos.y != null ? q.pos.y : q.pos[1], z = q.pos.z != null ? q.pos.z : q.pos[2];
      const d = Math.hypot(x - cp.x, y - cp.y, z - cp.z); if (d > maxD) continue;
      const c = CLIPS[POSE_CLIP[q.pose] || 'idle'], a = -(q.headingDeg || 0) * DEG / 2;
      out.x = x; out.y = y; out.z = z; out.qx = 0; out.qy = Math.sin(a); out.qz = 0; out.qw = Math.cos(a);
      out.cA = out.cB = c.id; out.pA = out.pB = ((m.seed + t / c.period) % 1 + 1) % 1; out.blend = 0; out.hat = m.hat; out.prop = 0; out.oil = 0; out.water = 0;
      if (this.crowd.add(d < heroD ? 0 : d < midD ? 1 : 2, out, m)) n++;
    }
    return n;
  },

  dispose() { if (this.crowd) this.crowd.dispose(); this.crowd = null; },
};

// clip id -> stands upright (long shadow) or lies / sits (short blob)
const CLIPS_UP = Object.values(CLIPS).sort((a, b) => a.id - b.id).map((c) => c.upright >= 0.8 && !['crouch', 'kneel', 'sit', 'sit_ground', 'operate', 'slide'].includes(c.name));
void clipId; void PROP; void dressOf;
