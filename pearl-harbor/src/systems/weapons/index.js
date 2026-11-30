// Weapons system (id "weapons", update order 48): everything that flies, runs or streaks between attacker and target,
// and what moving hulls do to the water.  All of it is a stateless function of sim time read from app.plan
// (ordnance, strafes, aa, flights) and the ship entities of app.registry.
//
//   draw call 1  ordnance in flight: torpedoes (wooden fins until water entry), 800 / 250 / 60 kg bombs, depth charges
//   draw call 2  tracers, muzzle flashes and shells (additive HDR streaks animated on the GPU)
//   draw call 3  puffs: flak bursts, dust spurts and splashes along strafe lines, torpedo entry splashes (lit, fogged)
//   draw call 4  water decals: ship wakes, torpedo bubble tracks, the dark shape of a running torpedo
//
// Explosions, water columns and fires at impact belong to the fx system.  README.md documents the API and the tunables.
import * as THREE from 'three';
import * as L from './logic.js';
import { OrdnanceMesh, Streaks, Puffs, SHAPE, PUFF, STREAK_COLORS, STREAK_TUNING, PUFF_TUNING, ORD_COLORS } from './draw.js';
import { WakeDecals, buildShipWake, buildTorpedoTrack, WAKE_TUNING } from './wakes.js';
import { hashString } from '../../core/math.js';
/** r7 (g3-13): ordnance kind -> drawn shape (Type 99 No. 80 Mk 5 AP; Type 98 No. 25 / Type 97 No. 6 land bombs). */
const BOMB_SHAPE = { bomb800: SHAPE.AP, bomb250: SHAPE.GP, bomb60: SHAPE.GP };
const _view = { m: new THREE.Matrix4(), ox: 0, oy: 0, oz: 0, ym: 1 }, _viewInv = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1);   // r6b

export const TUNING = {
  ordnanceRange: 9000,     // m from the camera: bombs and torpedoes beyond are not drawn
  tracerRange: 7000,       // m: guns / aircraft beyond do not generate tracers
  strikeRange: 6000,       // m: strafe strikes
  flakRange: 45000,        // m: flak bursts
  wakeRange: 30000,        // m: ship wakes
  maxTimeScale: 12,        // tracers and strikes are skipped in faster time-lapse
  shutter: 0.045,          // s of travel a tracer streak shows (film exposure; r5: 0.03 -> 0.045, longer streaks with the thinned far field)
  tracerChunksBack: 4,     // s of tracer history kept alive (longest burn time)
  wakeSamples: 30, wakeStep: 6,   // a wake remembers samples * step seconds of travel
  bombs: { bomb800: [0.41, 2.43], bomb250: [0.30, 1.8], bomb60: [0.20, 1.0] },   // diameter, length (m); r7: the carried bombs' dimensions (aircraft planekit_parts ORD), so nothing changes size at release
  depthCharge: [0.45, 0.70],
  entrySplash: 7,          // m: torpedo entry splash size
  tubeBoil: 2.2,           // m: r5 - the boil of a torpedo leaving a submerged tube (midget submarines)
  prewarmFrames: 24,       // the next tracer chunk / flak window is generated over this many frames ahead of its second
  lookAhead: 20,           // s before a documentary cut: the next shot's flak windows and tracer chunks are generated (look-ahead; fs3: was 8)
  lookAheadSites: 24,      // heavy sites per frame for the look-ahead (tool-stepped frames)
  lookAheadMs: 2.5,        // live frames: the look-ahead works in slices until this many ms are spent (fs3)
};

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _anchor = new THREE.Vector3(), _v = new THREE.Vector3();
const G = 9.81;

/** Complete a plain spec { kind, t0, t1, p0, p1, v0?, tw? } into an Ordnance with getters (bombs fall ballistically, the rest is linear). */
function completeOrdnance(o) {
  if (typeof o.getPosition === 'function') return o;
  const p0 = o.p0, p1 = o.p1 || o.p0, T = Math.max(1e-3, o.t1 - o.t0);
  const v0 = o.v0 || [(p1[0] - p0[0]) / T, (p1[1] - p0[1]) / T + (/^bomb/.test(o.kind) ? 0.5 * G * T : 0), (p1[2] - p0[2]) / T];
  const bomb = /^bomb/.test(o.kind);
  const vel = (t, out) => { const s = Math.min(Math.max(t - o.t0, 0), T); return out.set(v0[0], v0[1] - (bomb ? G * s : 0), v0[2]); };
  return {
    ...o, tw: o.tw != null ? o.tw : null,
    getPosition(t, out = new THREE.Vector3()) { const s = Math.min(Math.max(t - o.t0, 0), T); return out.set(p0[0] + v0[0] * s, p0[1] + v0[1] * s - (bomb ? 0.5 * G * s * s : 0), p0[2] + v0[2] * s); },
    getQuaternion(t, out = new THREE.Quaternion()) { vel(t, _v); if (_v.lengthSq() < 1e-6) _v.set(0, 0, -1); return out.setFromUnitVectors(_p.set(0, 0, -1), _v.normalize()); },
  };
}

const system = {
  id: 'weapons',
  tuning: TUNING,
  GUNS: L.GUNS, AIR_GUN: L.AIR_GUN, FLAK_ERR: L.FLAK_ERR, FLAK_TUNING: L.FLAK_TUNING, AA_AIM: L.AA_AIM, STREAK_TUNING, PUFF_TUNING, WAKE_TUNING, STREAK_COLORS, ORD_COLORS, PUFF, COLOR: L.COLOR, logic: L,
  plan: null,
  /** per frame: ordnance drawn, tracers (rounds + flashes in the buffer), puffs in the buffer (flak / other), wake ribbons, wake triangles, cpuMs */
  stats: { ordnance: 0, tracers: 0, puffs: 0, flak: 0, wakes: 0, wakeTris: 0, sites: 0, cpuMs: 0, rebuildMs: 0, peakMs: 0, lookAhead: 0, recent: new Float32Array(8), frames: 0 },

  async init(app) {
    this._app = app;
    const q = app.quality.particles || 1;
    this.ord = new OrdnanceMesh(app, 256);
    this.streaks = new Streaks(app, Math.max(256, Math.round(2048 * q)));
    this.puffs = new Puffs(app, Math.max(384, Math.round(4096 * q)));
    this.decals = new WakeDecals(app, { ocean: app.getSystem('ocean'), life: TUNING.wakeSamples * TUNING.wakeStep - 12 });
    this.streaks.uniforms.uShutter.value = TUNING.shutter;
    for (const m of [this.ord.mesh, this.streaks.mesh, this.puffs.mesh, this.decals.mesh]) app.world.add(m);
    this.extra = { ordnance: [], strafes: [], aa: [], puffs: [], rounds: [], wakes: [] };
    this._onPlan = (plan) => this._bind(app, plan || app.plan);
    app.events.on('plan-ready', this._onPlan);
    this._bind(app, app.plan);
  },

  _bind(app, plan) {
    this.plan = plan || null;
    const flights = plan && plan.flights ? plan.flights : [];
    this.targets = new L.Targets({ flights });
    this.sites = L.makeSites([...(plan && plan.aa ? plan.aa : []), ...this.extra.aa]);
    this.ctx = { app, plan: this.plan, targets: this.targets, cull: { x: 0, y: 0, z: 0, r2: 0 } };
    this.torps = [...(plan && plan.ordnance ? plan.ordnance : []), ...this.extra.ordnance].filter((o) => o.kind === 'torpedo' && o.tw != null);
    this.shells = [...(plan && plan.ordnance ? plan.ordnance : []), ...this.extra.ordnance].filter((o) => o.kind === 'shell');
    this.stats.sites = this.sites.length;
    this._chunks = new Map(); this._c = NaN; this._w = NaN; this._cullKey = ''; this._dirty = true; this._job = null; this._fw = NaN; this._fi = 0;
    this._tracks = new Map(); this._regSize = -1;
  },

  // ---- imperative API (tests, vignettes); everything added is merged with the plan's data ---------------------
  /** Ordnance contract object, or a plain spec { kind, t0, t1, p0, p1, v0?, tw? }. */
  addOrdnance(o) { const r = completeOrdnance(o); this.extra.ordnance.push(r); this._bind(this._app, this.plan); return r; },
  /** Strafe: { id?, by?, t0, t1, p0, p1 }. */
  addStrafe(s) { const r = { id: s.id || `x_strafe_${this.extra.strafes.length}`, ...s }; this.extra.strafes.push(r); this._dirty = true; return r; },
  /** AASite: { id?, attach?, local?, pos?, caliber, activity: [[t, 0..1], ...], rate?, side? }. */
  addAASite(a) { const r = { id: a.id || `x_aa_${this.extra.aa.length}`, side: 'us', ...a }; this.extra.aa.push(r); this._bind(this._app, this.plan); return r; },
  /** One flak burst: { pos: [x, y, z], t, size? (m, default 20) }. */
  addBurst(b) { return this.addPuff({ ...b, kind: PUFF.FLAK, size: b.size || 20 }); },
  /** One puff: { pos, t, kind: PUFF.FLAK | DUST | SPLASH | ENTRY, size }. */
  addPuff(b) { const r = { x: b.pos[0], y: b.pos[1], z: b.pos[2], t: b.t, kind: b.kind || 0, size: b.size || 2, seed: (hashString(`p${this.extra.puffs.length}`) % 1000) / 1000 }; this.extra.puffs.push(r); this._dirty = true; return r; },
  /** One tracer round: { p0, v: [vx, vy, vz], t, life?, color? (COLOR index), width?, k? }. */
  addTracer(r) { this.extra.rounds.push([r.p0[0], r.p0[1], r.p0[2], r.t, r.v[0], r.v[1], r.v[2], r.life || 2, r.k || 0, r.color || 0, r.width || 0.06, 0]); this._dirty = true; },
  /** Give any entity (id or object with getPosition, length, beam) a wake - small craft that are not ship entities. */
  addWake(e) { const ent = typeof e === 'string' ? this._app.registry.get(e) : e; if (ent) { this.extra.wakes.push(ent); this._regSize = -1; } return ent; },
  clear() { this.extra = { ordnance: [], strafes: [], aa: [], puffs: [], rounds: [], wakes: [] }; this._bind(this._app, this.plan); },

  // ---- per frame ----------------------------------------------------------------------------------------------
  update(app) {
    if (!this.ord) return;
    if (app.plan !== this.plan) this._bind(app, app.plan);
    if (app.worldVisible === false) return;
    const t0 = performance.now();
    const t = app.time.sim, cam = app.camera.position, TU = this.tuning, st = this.stats, plan = this.plan;
    _anchor.set(Math.round(cam.x / 1024) * 1024, Math.round(cam.y / 1024) * 1024, Math.round(cam.z / 1024) * 1024);
    const cullKey = `${_anchor.x},${_anchor.y},${_anchor.z}`;
    const moved = cullKey !== this._cullKey;
    if (moved) {
      this._cullKey = cullKey; this._chunks.clear(); this._job = null;
      // a documentary cut to the camera the look-ahead prepared: take over the tracer chunks it generated for that camera
      // (same records as the synchronous path; generated from the next shot's first-frame camera, so only a site at the very
      // edge of tracerRange can differ, and only if the cut frame's camera is not the prepared one - checked to 25 m)
      const P = this._pfTr;
      if (P && P.key === cullKey && P.cam.distanceToSquared(cam) < 625) for (const [cc, ch] of P.chunks) this._chunks.set(cc, ch);
      this.stats.adopted = P && P.key === cullKey ? P.chunks.size : 0;
    }
    const dirty = this._dirty || moved;
    this._dirty = false;

    // ---- 1. ordnance in flight ----------------------------------------------------------------------------
    const om = this.ord;
    om.begin(_anchor);
    const r2 = TU.ordnanceRange * TU.ordnanceRange;
    const drawOrd = (o) => {
      if (t < o.t0 || t > o.t1 || o.kind === 'shell') return;
      o.getPosition(t, _p);
      if (_p.distanceToSquared(cam) > r2) return;
      o.getQuaternion(t, _q);
      if (o.kind === 'torpedo') om.add(_p, _q, SHAPE.TORPEDO | (o.tw == null || t < o.tw ? SHAPE.TORPEDO_FINS : 0));
      else if (o.kind === 'depth_charge') om.add(_p, _q, SHAPE.DRUM, TU.depthCharge[1], TU.depthCharge[0], TU.depthCharge[0]);
      else { const d = TU.bombs[o.kind] || TU.bombs.bomb250; om.add(_p, _q, BOMB_SHAPE[o.kind] || SHAPE.BOMB, d[0], d[0], d[1]); }   // r7: Japanese bomb shapes
    };
    if (plan && plan.ordnance) { const act = plan.ordnanceActive ? plan.ordnanceActive(t) : plan.ordnance; for (let i = 0; i < act.length; i++) drawOrd(act[i]); }
    for (const o of this.extra.ordnance) drawOrd(o);
    om.end();
    st.ordnance = om.n;

    // ---- 2. tracers, muzzle flashes, shells ----------------------------------------------------------------
    const fast = Math.abs(app.time.scale) > TU.maxTimeScale;
    const tr0 = performance.now();
    const c = Math.floor(t / L.CHUNK);
    if (c !== this._c || dirty || app.time.jumped) {     // r6b: + a cut (the selection depends on the picture)
      this._c = c;
      const lists = [];
      if (!fast) {
        const cull = this.ctx.cull; cull.x = cam.x; cull.y = cam.y; cull.z = cam.z; cull.r2 = TU.tracerRange * TU.tracerRange;
        for (let cc = c - TU.tracerChunksBack; cc <= c + 1; cc++) {
          let ch = this._chunks.get(cc);
          if (!ch) {
            // normally chunk c + 1 was generated over the frames of the second before (see the pre-warm below); after a
            // seek or a cut everything missing is generated here, at once
            const job = this._job && this._job.cc === cc ? this._job : { cc, ch: [], i: 0 };
            this._chunkStep(job, cam, Infinity);
            if (this._job === job) this._job = null;
            ch = job.ch;
            if (this._chunks.size > 24) this._chunks.clear();
            this._chunks.set(cc, ch);
          }
          lists.push(ch);
        }
      }
      this.streaks.day = app.env && app.env.dayFactor != null ? app.env.dayFactor : 1;     // r5: day-time thinning of the far field (draw.js STREAK_THIN)
      // r6b: the picture the rounds are selected for (draw.js STREAK_THIN.keepOff): camera projection x view, render space
      //   (global frame: the camera's position is global and app.world has no rotation, so no floating-origin matrix is involved)
      const camO = app.camera; _viewInv.compose(camO.position, camO.quaternion, _one).invert();
      _view.m.multiplyMatrices(camO.projectionMatrix, _viewInv); this.streaks.view = _view;
      //   the director's letterbox (2.39:1 at letterbox 1) hides the top and bottom of the frame: a gun under the bar is out of the picture
      const dirS = app.getSystem && app.getSystem('director'), lb = (dirS && dirS.state && app.time.mode === 'doc' && dirS.state.letterbox) || 0;
      _view.ym = 1 + lb * (Math.min(1, (camO.aspect || 1.78) / 2.39) - 1);
      this.streaks.fill(lists, c * L.CHUNK, _anchor, cam); st.tracersDropped = this.streaks.dropped;
    }
    // pre-warm (pure memoisation, same records as the synchronous path): spread the generation of the chunk after next and
    // of the next flak window over the frames before they are needed, so a second boundary does not cost a frame
    if (!fast && this.sites.length) {
      const cull = this.ctx.cull; cull.x = cam.x; cull.y = cam.y; cull.z = cam.z; cull.r2 = TU.tracerRange * TU.tracerRange;
      const cn = c + 2, per = Math.ceil(this.sites.length / TU.prewarmFrames);
      const wn = Math.floor(t / L.WIN) + 1;
      // the target snapshot of the next window first (40 flights a frame), then whatever needs it
      const snapReady = this.targets.warm(wn, 40);
      if (!this._chunks.has(cn) && (snapReady || Math.floor((cn * L.CHUNK) / L.WIN) < wn)) {
        if (!this._job || this._job.cc !== cn) this._job = { cc: cn, ch: [], i: 0 };
        if (this._chunkStep(this._job, cam, per)) { if (this._chunks.size > 24) this._chunks.clear(); this._chunks.set(cn, this._job.ch); this._job = null; }
      }
      if (this._fw !== wn) { this._fw = wn; this._fi = 0; }
      for (let n = 0; snapReady && n < per && this._fi < this.sites.length; this._fi++) { const S = this.sites[this._fi]; if (S.gun.heavy) { L.flakWindow(this.ctx, S, wn); n++; } }
    }
    this.streaks.uniforms.uNow.value = t - this.streaks.base;
    this.streaks.uniforms.uPix.value = (2 * Math.tan((app.camera.fov * Math.PI) / 360)) / (app.uniforms.uResolution.value.y || 720);
    st.tracers = this.streaks.n;

    // ---- 3. puffs: flak, strafe strikes, torpedo entry splashes --------------------------------------------
    const w = Math.floor(t / L.WIN);
    if (w !== this._w || dirty) {
      this._w = w;
      const tRef = w * L.WIN, ahead = L.WIN + 0.5, items = [];
      const fr2 = TU.flakRange * TU.flakRange;
      const bursts = [];
      L.flakVisible(this.ctx, this.sites, tRef, ahead, (b) => { const dx = b.x - cam.x, dz = b.z - cam.z; if (dx * dx + dz * dz < fr2) bursts.push(b); });
      // too many for the buffer: thin deterministically (a burst is kept or dropped by its own seed)
      const dyn = app.quality && app.quality.dyn, dp = dyn && dyn.particles > 0 ? Math.min(1, dyn.particles) : 1;   // live quality (governor)
      const lobes = Math.max(1, L.FLAK_TUNING.lobes | 0), room = Math.floor(((this.puffs.cap - 160) / lobes) * Math.max(0.3, dp));
      let flak = bursts.length;
      if (flak > room) { const keep = room / flak; let n = 0; for (let i = 0; i < bursts.length; i++) if (bursts[i].seed < keep) bursts[n++] = bursts[i]; bursts.length = n; flak = n; }
      // a burst is a small cluster: the core + lobes share position, birth and seed (the shader spreads them)
      for (const b of bursts) for (let l = 0; l < lobes; l++) items.push({ x: b.x, y: b.y, z: b.z, t: b.t, kind: PUFF.FLAK, size: b.size, seed: b.seed, lobe: l });
      if (!fast) {
        const sr2 = TU.strikeRange * TU.strikeRange;
        const strafes = plan && plan.strafes ? [plan.strafes, this.extra.strafes] : [this.extra.strafes];
        for (const list of strafes) for (const s of list) {
          if (s.t0 > tRef + ahead || s.t1 + 3 < tRef) continue;
          const dx = s.p0[0] - cam.x, dz = s.p0[2] - cam.z;
          if (dx * dx + dz * dz > sr2) continue;
          for (const k of L.strafeStrikes(app, s)) if (k.t > tRef - 3 && k.t <= tRef + ahead) items.push(k);
        }
        for (const o of this.torps) {
          if (o.tw <= tRef - 3 || o.tw > tRef + ahead) continue;
          o.getPosition(o.tw, _p);
          // r5: a torpedo dropped from an aircraft throws up the 7 m entry column; one fired from a submerged tube (the midget's, 'by'
          // not a flight) only boils the surface - a low burst of about 2 m (the column read as a shell near miss in fb_curtiss)
          const fromAir = !!(app.plan && app.plan.flightById && app.plan.flightById.has(o.by));
          items.push({ x: _p.x, y: 0, z: _p.z, t: o.tw, kind: PUFF.ENTRY, size: fromAir ? TU.entrySplash : TU.tubeBoil, seed: (hashString(o.id || 'torp') % 997) / 997 });
        }
      }
      for (const p of this.extra.puffs) if (p.t > tRef - L.FLAK_LIFE && p.t <= tRef + ahead) items.push(p);
      for (const it of items) it.d = (it.x - cam.x) * (it.x - cam.x) + (it.y - cam.y) * (it.y - cam.y) + (it.z - cam.z) * (it.z - cam.z);
      items.sort((a, b) => (b.d - a.d) || ((a.lobe || 0) - (b.lobe || 0)));
      if (items.length > this.puffs.cap) items.splice(0, items.length - this.puffs.cap);
      this.puffs.fill(items, tRef, _anchor);
      st.flak = flak;
    }
    this.puffs.uniforms.uNow.value = t - this.puffs.base;
    st.puffs = this.puffs.n;
    st.rebuildMs = performance.now() - tr0;

    // ---- 4. wakes and torpedo tracks ------------------------------------------------------------------------
    const D = this.decals;
    D.begin(_anchor.x, _anchor.z);
    const reg = app.registry;
    const size = reg && reg.byId ? reg.byId.size : 0;
    if (size !== this._regSize) {
      this._regSize = size;
      const src = [...L.wakeSources(reg), ...this.extra.wakes];
      const old = this._tracks; this._tracks = new Map();
      for (const e of src) this._tracks.set(e, old.get(e) || { track: new L.WakeTrack(e, TU.wakeSamples, TU.wakeStep), seed: (hashString(e.id || 'w') % 997) / 997 });
    }
    const wr2 = TU.wakeRange * TU.wakeRange;
    for (const [e, rec] of this._tracks) {
      e.getPosition(t, _p);
      const dx = _p.x - cam.x, dz = _p.z - cam.z;
      if (dx * dx + dz * dz > wr2) continue;
      if (!rec.track.update(t)) continue;
      buildShipWake(D, rec.track, e, t, rec.seed);
    }
    for (const o of this.torps) {
      if (t < o.tw || t > o.t1 + WAKE_TUNING.torpTrackLife + 2) continue;
      if (Math.hypot(o.p1[0] - cam.x, o.p1[2] - cam.z) > TU.wakeRange) continue;
      buildTorpedoTrack(D, o, t, (hashString(o.id || 'torp') % 997) / 997, !(app.plan && app.plan.flightById && app.plan.flightById.has(o.by)));
    }
    D.end();
    st.wakes = D.ribbons; st.wakeTris = D.ni / 3;
    this._lookAhead(app);
    st.cpuMs = performance.now() - t0;
    if (st.cpuMs > st.peakMs) st.peakMs = st.cpuMs;           // the worst frame since a tool last reset it (cut / seek costs)
    st.recent[(st.frames = (st.frames | 0) + 1) & 7] = st.cpuMs;       // ring of the last 8 frames' cost (tools read the cut frame)
  },

  /**
   * Documentary look-ahead: in the last seconds of a shot, generate the flak windows the NEXT shot shows on its first frame
   * (every burst alive then was fired in the 71 s before), a window at a time for a slice of the heavy sites per frame, so a
   * cut does not pay for them.  Pure memoisation: the bursts are the same whenever they are computed.
   */
  _lookAhead(app) {
    // the next shot: the core's app.prefetch (its first sim time and camera) where it exists, else the director's shot list
    // (sim time only: the tracer chunks need the camera, so without app.prefetch only the flak windows are prepared)
    const pf = app.prefetch, TU = this.tuning;
    let id, ts, inS, camP = null, scale = 1;
    if (pf && pf.active) { id = `${pf.shot}:${pf.seq}`; ts = pf.t; inS = pf.inSeconds; camP = pf.camPos; scale = pf.scale; }
    else {
      const dir = app.getSystem && app.getSystem('director'), ds = dir && dir.state;
      if (!ds || ds.mode !== 'doc' || !dir.shots) return;
      const nx = dir.shots[ds.shotIndex + 1];
      if (!nx || !nx.sim || !Number.isFinite(nx.sim.t0)) return;
      id = nx.id; ts = nx.sim.t0; inS = nx.start - ds.t;
    }
    if (!this.sites.length || !Number.isFinite(ts) || !(inS <= TU.lookAhead) || inS < 0) return;
    if (app.time.jumped) return;                    // never on a cut frame
    let J = this._la;
    if (!J || J.id !== id) J = this._la = { id, w: Math.floor((ts - L.FLAK_LIFE - 16) / L.WIN), w1: Math.floor((ts + L.WIN + 0.5) / L.WIN), i: 0 };
    // live frames work against a clock (so the work spreads over the whole look-ahead and still finishes on a slow machine);
    // tool-stepped frames by counts, as before (what is drawn never depends on either: pure memoisation)
    const live = !app.manual, tStart = performance.now(), spent = () => live && performance.now() - tStart > TU.lookAheadMs;   // app.manual: ?manual / ?capture tool stepping
    let n = live ? Infinity : TU.lookAheadSites;
    while (n > 0 && J.w <= J.w1) {
      if (J.i >= this.sites.length) { J.i = 0; J.w++; continue; }
      const S = this.sites[J.i++];
      if (!S.gun.heavy || J.w * L.WIN + L.WIN < S.tOn || J.w * L.WIN > S.tOff) continue;
      L.flakWindow(this.ctx, S, J.w); n--; this.stats.lookAhead++;
      if (spent()) return;
    }
    // ... then the tracer chunks the next shot's first frame draws (c - tracerChunksBack .. c + 1), for its camera, a slice of
    // the sites per frame (as the pre-warm does); adopted on the cut frame when the camera lands in the same 1 km cell
    if (!camP || Math.abs(scale) > TU.maxTimeScale || (n <= 0 && J.w <= J.w1)) return;
    let P = this._pfTr;
    if (!P || P.id !== id) {
      const a = (v) => Math.round(v / 1024) * 1024, c0 = Math.floor(ts / L.CHUNK);
      P = this._pfTr = { id, key: `${a(camP.x)},${a(camP.y)},${a(camP.z)}`, cam: camP.clone(), chunks: new Map(), cc: c0 - TU.tracerChunksBack, c1: c0 + 1, job: null };
    }
    const cull = this.ctx.cull; cull.x = P.cam.x; cull.y = P.cam.y; cull.z = P.cam.z; cull.r2 = TU.tracerRange * TU.tracerRange;
    const per = live ? 8 : Math.ceil(this.sites.length / TU.prewarmFrames);
    do {
      if (P.cc > P.c1) break;
      const job = P.job || (P.job = { cc: P.cc, ch: [], i: 0 });
      if (this._chunkStep(job, P.cam, per)) { P.chunks.set(job.cc, job.ch); P.cc++; P.job = null; }
    } while (live && !spent());
    this.stats.lookAheadChunks = P.chunks.size;
  },

  /** Generate up to `nSites` more AA sites of a tracer-chunk job { cc, ch, i }; the aircraft, shells and extra rounds follow the last site.  True when complete. */
  _chunkStep(job, cam, nSites) {
    const tc = job.cc * L.CHUNK, sites = this.sites, TU = this.tuning;
    if (job.i > sites.length) return true;
    const end = Math.min(sites.length, job.i + nSites);
    for (; job.i < end; job.i++) L.aaChunk(this.ctx, sites[job.i], tc, job.ch);
    if (job.i < sites.length) return false;
    const ch = job.ch;
    L.airChunk(this.ctx, tc, cam, TU.tracerRange, ch, this.extra.strafes);
    for (const o of this.shells) {
      if (o.t0 < tc || o.t0 >= tc + L.CHUNK) continue;
      const T = o.t1 - o.t0;
      if (T > 0.02) ch.push(o.p0[0], o.p0[1], o.p0[2], o.t0, (o.p1[0] - o.p0[0]) / T, (o.p1[1] - o.p0[1]) / T + 0.5 * G * T, (o.p1[2] - o.p0[2]) / T, T, 0, L.COLOR.SHELL, 0.12, 0);
      ch.push(o.p0[0], o.p0[1], o.p0[2], o.t0, 0, 0, 0, 0.12, 0, L.COLOR.FLASH, 0, 4.5);
    }
    for (const r of this.extra.rounds) if (r[3] >= tc && r[3] < tc + L.CHUNK) ch.push(...r);
    job.i = sites.length + 1;
    return true;
  },

  dispose(app) {
    if (this._onPlan) app.events.off('plan-ready', this._onPlan);
    for (const o of [this.ord, this.streaks, this.puffs, this.decals]) if (o) o.dispose();
    this.ord = null;
  },
};

export default system;
