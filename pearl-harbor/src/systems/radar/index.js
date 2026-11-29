// Radar system: the Army Aircraft Warning Service on Oahu, 7 December 1941.
//   - Opana's SCR-270-B in 3D (hero model with LODs) and simpler sets at the other five stations
//   - the "invisible" made visible: range rings, the antenna's main lobe, the logged plots, the bearing line, the echo
//   - the operator's A-scope and plotting sheet as a HUD inset
// All of it is a pure function of app.time.sim through ./logic.js (renderer-free, see README.md for the API).
import * as THREE from 'three';
import { createRadarLogic } from './logic.js';
import { buildAntenna, buildSiteStatic, LAYOUT } from './site.js';
import { makeEquipmentMaterial } from './kit.js';
import { createGroundPad } from './ground.js';
import { createOverlay } from './overlay.js';
import { createScope } from './scope.js';
import { DEG } from '../../core/geo.js';
import { smoothstep, clamp } from '../../core/math.js';
import { SIM_EPOCH, fmtClock } from '../../core/timeutil.js';
import { matteBarPx } from '../ui/layout.js';           // r5: the post matte's bar height (same formula as the HUD)

const LOD_NEAR = 150, LOD_MID = 1500, LOD_FAR = 9000;      // metres at a 35 degree lens; scaled with the field of view
const _v = new THREE.Vector3(), _c = new THREE.Vector3();

const system = {
  id: 'radar',
  order: 46,
  logic: null,
  overlayFlags: { rings: 0, lobe: 0, plots: 0, bearing: 0, labels: true, opacity: 1 },

  async init(app) {
    const data = await app.loadJSON('data/radar.json');
    const logic = (this.logic = createRadarLogic(app, data));
    this.app = app;
    this.entityIds = logic.registerEntities(app.registry);

    // ---- public data (README) -------------------------------------------------------------
    this.stations = logic.stations;
    this.infoCenter = logic.infoCenter;
    this.plots = logic.plots;
    this.events = logic.events;
    this.rings = logic.rings;

    // ---- the sets -----------------------------------------------------------------------------
    const mat = (this.material = makeEquipmentMaterial());
    const spec = data.scr270;
    const antennaGeom = [buildAntenna(spec, 0), buildAntenna(spec, 1), buildAntenna(spec, 2)];
    const shadows = app.quality.shadows;
    const mk = (geom, name) => { const m = new THREE.Mesh(geom, mat); m.name = name; m.castShadow = shadows; m.receiveShadow = shadows; m.visible = false; return m; };
    this.sites = [];
    let tris = 0;
    for (const st of logic.stations) {
      const hero = st.detail === 'hero';
      const group = new THREE.Group();
      group.name = `radar-site-${st.id}`;
      group.position.copy(st.pos);
      group.rotation.y = -st.layoutHeadingDeg * DEG;
      const h = st.layoutHeadingDeg * DEG, ch = Math.cos(h), sh = Math.sin(h);
      // site-local (x right, z back) -> ground height relative to the site origin
      const ground = (lx, lz) => app.height.at(st.pos.x + ch * lx - sh * lz, st.pos.z + sh * lx + ch * lz) - st.pos.y;
      const lods = hero ? [0, 1, 2] : [1, 2];
      const site = { st, group, statics: [], antennas: [], pivot: null, posts: null, pad: null, hero, ground };
      for (const lod of lods) {
        const b = buildSiteStatic({ spec, lod, ground, camp: hero });
        const sm = mk(b.geometry, `radar-${st.id}-static-lod${lod}`);
        const am = mk(antennaGeom[lod], `radar-${st.id}-antenna-lod${lod}`);
        am.position.set(b.pivot[0], b.pivot[1], b.pivot[2]);
        group.add(sm, am);
        site.statics[lod] = sm; site.antennas[lod] = am;
        if (!site.pivot) { site.pivot = b.pivot; site.posts = b.posts; site.footprints = b.footprints; }
        tris += b.triangles;
      }
      if (hero) {
        site.pad = createGroundPad(ground, site.posts);
        site.pad.mesh.visible = false;
        group.add(site.pad.mesh);
      }
      app.world.add(group);
      this.sites.push(site);
    }
    this.opanaSite = this.sites.find((s) => s.st.id === 'opana');
    this._registerVanAnchors(app);

    // ---- overlay + scope -------------------------------------------------------------------------
    this.overlay = createOverlay(app, logic);
    this.overlay.group.visible = false;
    app.world.add(this.overlay.group);
    this.scope = createScope(app, logic);

    // dev / explore conveniences: ?radar=rings,lobe,plots,bearing  ?scope=1  ?scope=board
    const P = app.params;
    if (P && P.has('radar')) { const l = P.list('radar') || ['rings', 'lobe', 'plots', 'bearing']; const o = {}; for (const k of ['rings', 'lobe', 'plots', 'bearing']) o[k] = l.includes(k) || l.includes('1') || l.includes('all'); this.setOverlay(o); }
    if (P && P.has('scope')) this.setScope({ visible: true, board: P.str('scope') === 'board', x: 24, y: 24, size: 0.36 });

    this._attachPeople(app);
    this.info = { triangles: tris, heroTriangles: this.opanaSite.statics[0].geometry.index.count / 3 + antennaGeom[0].index.count / 3 };
  },

  // ---- public API -------------------------------------------------------------------------------
  /** The tracked echo at sim time t: { rangeMi, rangeM, bearingDeg, pos, speedMph, strength, ... } or null (before 07:02 / after 07:39). */
  contactAt(t) { return this.logic.contactAt(t); },
  /** Plots made so far (oldest first): [{ id, track, t, clock, rangeMi, bearingDeg, pos, lat, lon, ... }]. */
  getPlots(t, opts) { return this.logic.getPlots(t, opts); },
  plotPosition(i, out) { return this.logic.plotPosition(i, out); },
  antennaAzimuth(t, id) { return this.logic.antennaAzimuth(t, id); },
  stationsOnAir(t) { return this.logic.stationsOnAir(t); },
  eventAt(t, holdS) { return this.logic.eventAt(t, holdS); },
  scopeState(t) { return this.logic.scopeState(t); },
  compareWithPlan(plan) { return this.logic.compareWithPlan(plan || this.app.plan); },
  /**
   * Overlay flags: setOverlay({ rings, lobe, plots, bearing, labels, opacity }).  Each of the first four is a boolean or an
   * opacity 0..1; labels (default true) lets the system draw its own ring / plot labels; opacity scales everything.
   */
  setOverlay(o = {}) {
    const f = this.overlayFlags;
    for (const k of ['rings', 'lobe', 'plots', 'bearing']) if (o[k] !== undefined) f[k] = o[k] === true ? 1 : o[k] === false ? 0 : clamp(+o[k] || 0, 0, 1);
    if (o.labels !== undefined) f.labels = !!o.labels;
    if (o.opacity !== undefined) f.opacity = clamp(+o.opacity, 0, 1);
    return f;
  },
  /** A-scope inset: setScope({ visible, x, y, size, board, anchor, opacity }). */
  setScope(o) { return this.scope ? this.scope.set(o) : null; },
  /** For the HUD chart: { station: Vector3, range (m), sweep (deg true, NaN off the air), plots: [{ t, pos, ... }], active } */
  getMinimap(t) {
    const st = this.logic.antennaState(t);
    return { station: this.logic.opana.pos, range: this.logic.spec.maxRangeMi * this.logic.MILE, sweep: st.onAir ? st.azimuthDeg : NaN, plots: this.logic.getPlots(t), active: true, onAir: st.onAir };
  },
  /**
   * Label anchors for the HUD (when it wants to draw them itself; then call setOverlay({ labels: false })):
   * [{ kind: 'ring' | 'plot' | 'station', text, pos: Vector3 (global), t? }]
   */
  getLabels(t) {
    const out = [];
    for (const r of this.logic.ringLabels()) out.push({ kind: 'ring', text: r.text, pos: r.pos });
    for (const p of this.logic.getPlots(t)) if (p.track === 'wave1' || p.label === '0645') out.push({ kind: 'plot', text: `${p.clock}  ${p.rangeMi} mi`, pos: p.pos, t: p.t, doubtful: p.timeDoubtful });
    return out;
  },
  /**
   * Where the two operators are at t (documented hook for the people system), global coordinates:
   * [{ id, name, pos: Vector3, headingDeg, pose: 'sit_scope' | 'sit_plot' | 'phone' | 'stand' | 'away', inside: bool }]
   */
  operatorPosts(t) {
    const site = this.opanaSite, T = this.logic.times, out = [];
    if (!site || !site.posts.scopeSeat) return out;
    const toGlobal = (p) => this._siteToGlobal(site, p, new THREE.Vector3());     // bt5: pure (no matrixWorld, no floating origin)
    const vanH = site.posts.vanHeading + site.st.layoutHeadingDeg;
    const gone = t >= T.shutdown + 180;                               // left on the breakfast truck about 07:45
    // before 07:00 Lockard is on the scope and Elliott plots; after 07:00 Elliott is at the scope under instruction, Lockard beside him
    const elliottOnScope = t >= 7 * 3600 && t < T.firstDetection + 40;
    const elliottPhone = t >= T.firstDetection + 240 && t < T.firstDetection + 480;      // 07:06-07:10
    const lockardPhone = t >= 7 * 3600 + 19 * 60 && t < 7 * 3600 + 22 * 60;              // about 07:20
    const lockardPose = gone ? 'away' : lockardPhone ? 'phone' : elliottOnScope ? 'stand' : 'sit_scope';
    const lockardSeat = elliottOnScope ? site.posts.plotterSeat : site.posts.scopeSeat;
    // r5: standing, his feet go on the van floor (posts.plotterStand), not on the stool top; seat keeps the old point for the
    // opana_operators anchor so the director's framing does not move
    out.push({ id: 'lockard', name: 'Pvt Joseph L. Lockard', pos: toGlobal(lockardPose === 'stand' && site.posts.plotterStand ? site.posts.plotterStand : lockardSeat), seat: toGlobal(lockardSeat), headingDeg: vanH - 90, pose: lockardPose, inside: true });
    out.push({ id: 'elliott', name: 'Pvt George E. Elliott Jr.', pos: toGlobal(elliottOnScope ? site.posts.scopeSeat : site.posts.plotterSeat), headingDeg: elliottOnScope ? vanH - 90 : vanH + 90, pose: gone ? 'away' : elliottPhone ? 'phone' : elliottOnScope ? 'sit_scope' : 'sit_plot', inside: true });
    return out;
  },

  /** Site-local point (metres) -> GLOBAL world point, from the site group's own position and heading only (pure). */
  _siteToGlobal(site, p, out) {
    const h = site.st.layoutHeadingDeg * DEG, c = Math.cos(h), s = Math.sin(h);
    // group.rotation.y = -heading: local (x, z) -> (c x - s z, s x + c z)
    return out.set(site.st.pos.x + c * p[0] - s * p[2], site.st.pos.y + p[1], site.st.pos.z + s * p[0] + c * p[2]);
  },
  /**
   * bt5: registry anchors for the K-30 operations van and the two men in it, so the director can frame them by id:
   *   opana_van        (place)  the van's open rear doorway, 1.5 m above its floor; info: { vanHeadingDeg, doorFacingDeg, centre }
   *   opana_operators  (group)  the midpoint of Lockard's and Elliott's heads (operatorPosts(t), +0.75 m over the seats), active
   *                             while they are at the set (to about 07:45)
   */
  _registerVanAnchors(app) {
    const site = this.opanaSite, R = app.registry;
    if (!site || !site.posts || !site.posts.vanDoor || !R) return;
    const P = site.posts, vanH = ((P.vanHeading + site.st.layoutHeadingDeg) % 360 + 360) % 360;
    const door = this._siteToGlobal(site, [P.vanDoor[0], P.vanDoor[1] + 1.5, P.vanDoor[2]], new THREE.Vector3());
    const centre = this._siteToGlobal(site, [LAYOUT.van.x, (P.vanDoor[1] || 0) + 1.5, LAYOUT.van.z], new THREE.Vector3());
    const info = { type: 'radar_van', vanHeadingDeg: +vanH.toFixed(1), doorFacingDeg: +((vanH + 180) % 360).toFixed(1), centre: centre.toArray().map((v) => +v.toFixed(2)),
      note: 'K-30 operating van of the SCR-270-B at Opana; open rear door toward the crew tent. Vehicle placement interpolated (radar README, Reconstruction notes 1).' };
    if (!R.get('opana_van')) R.add({ id: 'opana_van', kind: 'place', side: 'us', name: 'SCR-270 operations van, Opana', radius: 4, getPosition: (_t, out = new THREE.Vector3()) => out.copy(door), isActive: () => true, info });
    const self = this, A = new THREE.Vector3(), B = new THREE.Vector3(), tOff = this.logic.times.shutdown + 180;
    if (!R.get('opana_operators')) R.add({
      id: 'opana_operators', kind: 'group', side: 'us', name: 'Pvts Lockard and Elliott', radius: 1.5,
      getPosition(t, out = new THREE.Vector3()) {
        const posts = self.operatorPosts(Math.min(t, tOff - 1));
        if (posts.length < 2) return out.copy(door);
        A.copy(posts[0].seat || posts[0].pos); B.copy(posts[1].seat || posts[1].pos);
        return out.copy(A).add(B).multiplyScalar(0.5).setY(Math.max(A.y, B.y) + 0.75);
      },
      isActive: (t) => t < tOff,
      info: { type: 'radar_operators', members: ['lockard', 'elliott'], van: 'opana_van', note: 'seats from operatorPosts(t); before 07:00 Lockard on the scope, Elliott plotting; after 07:00 Elliott on the scope, Lockard beside him' },
    });
    (this.entityIds || (this.entityIds = [])).push('opana_van', 'opana_operators');
  },

  // ---- people hook ------------------------------------------------------------------------------
  _attachPeople(app) {
    // The people system (when present) can place the two operators itself from operatorPosts(t); if it exposes addGroup we
    // register a two-man group at the van so they exist even without a dedicated vignette.
    const people = app.getSystem('people');
    this.peopleGroup = null;
    if (!people || typeof people.addGroup !== 'function') return;
    try {
      const posts = this.operatorPosts(7 * 3600 + 5 * 60);
      this.peopleGroup = people.addGroup({
        id: 'opana_operators', count: 2, side: 'us', dress: 'army_khaki', anchor: 'opana_radar',
        members: posts.map((p) => ({ id: p.id, name: p.name, pos: p.pos.toArray(), headingDeg: p.headingDeg, pose: 'sit' })),
        isActive: (t) => t < this.logic.times.shutdown + 180,
        posts: (t) => this.operatorPosts(t),
      });
    } catch (e) { console.warn('[radar] people.addGroup failed - operators left to the people system', e); }
  },

  // ---- per frame --------------------------------------------------------------------------------
  update(app) {
    const logic = this.logic;
    if (!logic) return;
    const t = app.time.sim, cam = app.camera;
    const fovK = Math.tan((cam.fov * DEG) / 2) / Math.tan(17.5 * DEG);
    const world = app.worldVisible !== false;

    // sets: LOD by distance, antenna azimuth, lamp level
    const dark = 1 - smoothstep(0.55, 0.98, app.env.dayFactor);
    for (const site of this.sites) {
      const d = _v.copy(site.st.pos).sub(cam.position).length() * fovK;
      let lod = d < LOD_NEAR ? 0 : d < LOD_MID ? 1 : d < LOD_FAR ? 2 : 3;
      if (!site.hero && lod === 0) lod = 1;
      if (!world) lod = 3;
      const az = logic.antennaAzimuth(t, site.st.id);
      for (let k = 0; k < 3; k++) {
        const on = k === lod;
        if (site.statics[k]) { site.statics[k].visible = on; site.antennas[k].visible = on; if (on) site.antennas[k].rotation.y = -(az - site.st.layoutHeadingDeg) * DEG; }
      }
      if (site.pad) {
        site.pad.mesh.visible = lod <= 1;
        const manned = logic.isOnAir('opana', t) || (t > logic.times.shutdown && t < logic.times.shutdown + 180) ? 1 : 0;
        const glow = manned * (0.25 + 0.75 * dark);
        const mu = this.material.userData.u;
        mu.uGlow.value = 5.0 * glow;
        if (site.posts.lamp) mu.uLamp.value.set(site.posts.lamp[0], site.posts.lamp[1], site.posts.lamp[2], 3.2 * manned * (0.35 + 0.65 * dark));
        site.pad.uniforms.uPadGlow.value = 0.9 * manned * dark;
      }
    }

    // overlay
    const f = this.overlayFlags, ov = this.overlay;
    const any = world && f.opacity > 0 && (f.rings > 0 || f.lobe > 0 || f.plots > 0 || f.bearing > 0);
    ov.group.visible = any;
    if (any) {
      const sh = ov.shared, O = logic.opana.pos, T = logic.times;
      sh.uShow.value.set(f.rings, f.lobe, f.plots, f.bearing);
      sh.uOpacity.value = f.opacity;
      sh.uPx.value = app.pixelRatio || 1;
      sh.uPxAngle.value = (2 * Math.tan((cam.fov * DEG) / 2)) / Math.max(1, app.uniforms.uResolution.value.y);
      // the echo being followed: the first wave while held (fading for 20 s after it is lost), or the scout
      let c = null, alpha = 0;
      if (t >= T.firstDetection && t <= T.lost + 20) { c = logic.trackAt(t); alpha = smoothstep(0, 2, t - T.firstDetection) * (1 - smoothstep(0, 20, t - T.lost)); }
      else { c = logic.scoutAt(t); if (c) alpha = 0.7 * smoothstep(T.scoutFrom, T.scoutFrom + 15, t) * (1 - smoothstep(T.scoutTo - 15, T.scoutTo, t)); }
      if (c) { sh.uP1.value.set(c.pos.x - O.x, 0, c.pos.z - O.z); sh.uEcho.value.set(c.strength, alpha); } else sh.uEcho.value.set(0, 0);
      sh.uBearing.value = alpha;
      const st = logic.antennaState(t);
      ov.lobeUniforms.uAz.value = st.azimuthDeg;
      ov.lobeUniforms.uLobe.value = st.onAir ? 1 : 0;
      ov.lobe.visible = f.lobe > 0 && st.onAir;
      if (f.labels && (f.rings > 0 || f.plots > 0)) this._labels(app, t, f); else ov.hideLabels();
    } else ov.hideLabels();

    // scope (does nothing while hidden)
    this.scope.update(t);
  },

  _labels(app, t, f) {
    const cam = app.camera.position, camH = Math.max(cam.y, 25), list = (this._labelList ||= []);
    list.length = 0;
    const fade = (pos, grazeLo, grazeHi) => {
      const d = _c.copy(pos).sub(cam).length();
      return smoothstep(30, 320, d) * (1 - smoothstep(grazeLo, grazeHi, d / camH));
    };
    // priority order for the de-clutter: newest plot first, then older ones, then the rings from the station outward
    if (f.plots > 0) for (let i = this.logic.plots.length - 1; i >= 0; i--) {
      const p = this.logic.plots[i];
      if (p.t > t || (p.track !== 'wave1' && p.label !== '0645')) continue;
      const scout = p.track !== 'wave1';      // the early marks are labelled on the left so the two tracks do not collide
      list.push({ pos: p.pos, text: `${p.clock} · ${p.rangeMi} mi`, alpha: f.plots * f.opacity * (p.timeDoubtful ? 0.55 : scout ? 0.7 : 0.95) * smoothstep(0, 1.5, t - p.t) * fade(p.pos, 120, 520), dx: scout ? -12 : 12, dy: 0, align: scout ? 'right' : 'left', kind: 'plot' });
    }
    if (f.rings > 0) for (const r of (this._ringLabels ||= this.logic.ringLabels())) list.push({ pos: r.pos, text: r.text, alpha: f.rings * f.opacity * 0.9 * fade(r.pos, 60, 260), dx: 6, dy: -7, kind: 'ring' });
    this.overlay.drawLabels(list, this._labelClip(app));
  },

  /** r5: the picture area inside the director's letterbox bars and the HUD boxes (clock, entity labels) the plot labels keep clear of. */
  _labelClip(app) {
    const cv = app.canvas, vw = (cv && cv.clientWidth) || 0, vh = (cv && cv.clientHeight) || 0;
    if (!vw || !vh) return null;
    const dir = app.time.mode === 'doc' ? app.getSystem('director') : null;
    const lb = dir && dir.state ? Math.min(1, Math.max(0, +dir.state.letterbox || 0)) : 0;
    const bar = matteBarPx(vw, vh, lb) + 4;
    const clip = (this._clip ||= { top: 0, bottom: 0, left: 0, right: 0, rects: [] });
    clip.top = bar; clip.bottom = vh - bar; clip.left = 4; clip.right = vw - 4; clip.rects.length = 0;
    const hud = app.hud;
    if (hud && hud.querySelectorAll) {
      const o = hud.getBoundingClientRect();
      for (const el of hud.querySelectorAll('.ph-clock.ph-on, .ph-label-text')) {
        const host = el.classList.contains('ph-label-text') ? el.parentElement : null;
        if (host && !(parseFloat(host.style.opacity) > 0.05)) continue;
        const r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) clip.rects.push(r.left - o.left - 4, r.top - o.top - 3, r.width + 8, r.height + 6);
      }
    }
    return clip;
  },

  resize() { if (this.scope) this.scope.resize(); },

  dispose(app) {
    for (const s of this.sites || []) { app.world.remove(s.group); s.statics.forEach((m) => m && m.geometry.dispose()); if (s.pad) { s.pad.mesh.geometry.dispose(); s.pad.mesh.material.dispose(); } }
    if (this.overlay) { app.world.remove(this.overlay.group); this.overlay.dispose(); }
    if (this.scope) this.scope.dispose();
    if (this.material) this.material.dispose();
  },
};

export default system;
export { LAYOUT, SIM_EPOCH, fmtClock };
