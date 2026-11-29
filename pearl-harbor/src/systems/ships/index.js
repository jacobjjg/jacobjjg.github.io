// Ships system (id "ships", update order 12): every ship of 7 December 1941 as an entity with a model.
//
//   const ships = app.getSystem('ships');
//   ships.getShip('arizona')            -> ship entity (ARCHITECTURE section 6) with .model (Object3D) and .ship (kit ShipModel)
//   ships.list('us' | 'jp' | null)      -> entities
//   ships.fires / .aaSites / .hits      -> lists the battle system merges into app.plan (built at init)
//   ships.voyageTrack, .force (Kido Butai guide: centre(t), course(t), speed(t)), .docks, .berths, .berth(id), .places
//   ships.fleet                         -> the renderer-free fleet (fleet.js);   ships.sources: { id: 'catalogue' | 'generic' | 'bare' }
//   ships.stats                         -> { ships, visible, lods: [hero, mid, far], hidden, builds } of the last frame
//
// Everything drawn is a function of app.time.sim: transforms come from entity.state(t) (fleet.js), wreck variants,
// soot, flags, parted mooring lines and the hull shudder after a documented hit are all derived from t.
// URL parameters: shipsgeneric=1 (ignore the class catalogues), dockdry=0|1 (force the Dry Dock No. 1 model),
// shipslod=0|1|2 (force a LOD), shipslines=0 (no mooring lines).
import * as THREE from 'three';
import { T } from '../../core/timeutil.js';
import { DEG } from '../../core/geo.js';
import { initShipKit, buildShip, pickLod, makeHawsers, setShipLights } from './kit.js';
import { createFleet, keyAt } from './fleet.js';
import { loadCatalogue, resolveSpec } from './fleet_catalogue.js';
import { genericSpec, bareSpec } from './fleet_generic.js';

const COLOURS = T('08:00');           // morning colours: ensign and jack hoisted
const BLACKOUT = T('07:58');          // peacetime lighting (lit portholes, anchor and gangway lights) until the attack; darkened after
const BUILD_BUDGET = 2;               // LOD builds per frame while playing: a hero build costs 2, a mid build 1 (hitch <= one hero build)
const CULL_PX = 1.6;                  // ships smaller than this on screen are not drawn
const LINES_RANGE = 1300;             // mooring lines are drawn within this distance (m)
const SHUDDER = { torpedo: 0.55, bomb: 0.22, magazine: 1.6, crash: 0.12, near_miss: 0.18 }; // peak roll (deg) of the hull shudder
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _cam = new THREE.Vector3();
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** integral of a piecewise-linear [[t, v]] curve from its start to t */
function integral(keys, t) { let s = 0; for (let i = 1; i < keys.length; i++) { const a = keys[i - 1], b = keys[i]; if (t <= a[0]) break; const te = Math.min(t, b[0]), ve = a[1] + (b[1] - a[1]) * (te - a[0]) / Math.max(1e-6, b[0] - a[0]); s += (a[1] + ve) * 0.5 * (te - a[0]); } return s; }

const system = {
  id: 'ships', order: 12,
  fleet: null, group: null, items: [], sources: {}, stats: { ships: 0, visible: 0, lods: [0, 0, 0], hidden: 0, builds: 0 },
  fires: [], aaSites: [], hits: [], voyageTrack: [], docks: [], berths: [], places: [], force: null,

  async init(app) {
    const t0 = performance.now(), P = app.params;
    initShipKit(app);
    // Dry Dock No. 1: the basin is cut into the terrain (assets/geo/harbor1941.json) and the ocean shuts the sea out of a
    // "dry rectangle" on our schedule, so the dock is modelled dry by default (?dockdry=0 floats the ships at sea level).
    const ocean = app.getSystem('ocean'), inst = app.getSystem('installations');
    const canDrain = !!((ocean && typeof ocean.setDryRects === 'function') || (inst && inst.data && inst.data.dryDocks) || !ocean);
    const fleet = this.fleet = await createFleet(app, { dockDry: P.has('dockdry') ? P.bool('dockdry') : canDrain });
    if (fleet.options.dockDry && ocean && ocean.setDryRects) try {
      // the rectangle the sea is kept out of: 2.5 m behind the walls and the head, up to the middle of the caisson
      ocean.setDryRects(fleet.docks.map((d) => { const a = d.axisDeg * DEG, sh = -2.75; return { id: d.id, x: d.x + Math.sin(a) * sh, z: d.z - Math.cos(a) * sh, axisDeg: d.axisDeg, length: d.length - 0.5, width: d.width + 5, floorY: d.floorY, water: d._water }; }));
    } catch (e) { console.warn('[ships] ocean.setDryRects failed', e); }
    const cat = P.bool('shipsgeneric') ? null : await loadCatalogue(app, fleet.data.classModules);
    const group = this.group = new THREE.Group(); group.name = 'ships'; app.world.add(group);
    const generic = [], failed = [];
    for (const e of fleet.ships) {
      const rec = e.rec; let r = resolveSpec(cat, rec), ship = null;
      for (const attempt of [() => r, () => ({ spec: genericSpec(rec), source: 'generic' }), () => ({ spec: bareSpec(rec), source: 'bare' })]) {
        try { r = attempt(); ship = buildShip(r.spec, { name: e.id, lod: 2 }); break; } catch (err) { failed.push(`${e.id} (${r.source}): ${err.message}`); ship = null; }
      }
      if (!ship) continue;
      // a catalogue model of the wrong size (a stand-in class) would break berths and nests: use the generic hull instead
      if (r.source === 'catalogue' && Math.abs(ship.dims.length - e.length) > e.length * 0.08 + 2) { failed.push(`${e.id}: catalogue model is ${ship.dims.length.toFixed(0)} m, ship is ${e.length} m - generic hull used`); ship.dispose(); r = { spec: genericSpec(rec), source: 'generic' }; ship = buildShip(r.spec, { name: e.id, lod: 2 }); }
      this.sources[e.id] = r.source; if (r.source !== 'catalogue') generic.push(e.id);
      const meta = cat && cat.meta(e.id), minLod = meta && meta.options && meta.options.minLod != null ? meta.options.minLod : (rec.options.midget ? 1 : 2);
      // finest LOD worth showing (catalogue: SHIPS[id].options.heroLod = 1 for small craft and midgets; generic boats likewise)
      const heroLod = r.source === 'catalogue' && meta && meta.options && meta.options.heroLod != null ? meta.options.heroLod : (e.length < 40 ? 1 : 0);
      ship.object.visible = false; group.add(ship.object);
      e.model = ship.object; e.ship = ship; fleet.setAnchors(e.id, ship.anchors);
      const variants = (rec.variants || []).filter((v) => ship.spec.variants && ship.spec.variants[v.name]).map((v) => ({ t: T(v.t), dur: v.dur || 10, name: v.name }));
      const fires = (rec.fires || []).map((f) => ({ z: f.local[2], half: Math.max(8, f.radius * 1.7), keys: f.intensity.map((k) => [T(k[0]), k[1]]) }));
      const hits = (rec.hits || []).map((h) => ({ t: T(h.t), amp: (SHUDDER[h.kind] || 0.15) * Math.min(1.6, Math.sqrt(h.size || 1)) * Math.min(1.5, 180 / e.length), side: h.local[0] < 0 ? -1 : 1, mag: h.kind === 'magazine' && h.size >= 30 })).sort((a, b) => a.t - b.t);
      this.items.push({ e, rec, ship, minLod, heroLod: Math.min(heroLod, minLod), variants, fires, hits, us: e.side === 'us', flags: null, boats: null, vKey: '', dKey: '', lines: null, partT: Infinity });
    }
    fleet.buildLists();
    this.fires = fleet.fires; this.aaSites = fleet.aaSites; this.hits = fleet.hits; this.voyageTrack = fleet.voyageTrack; this.docks = fleet.docks; this.berths = fleet.berths; this.places = fleet.places; this.force = fleet.force;
    this.getShip = (id) => fleet.getShip(id); this.list = (side) => fleet.list(side); this.berth = (id) => fleet.berth(id); this.catalogue = cat;
    if (P.bool('shipslines', true)) this._buildMoorings(app);
    this._forceLod = P.num('shipslod', null); this._manual = P.has('manual');
    this.initMs = performance.now() - t0;
    console.info(`[ships] ${this.items.length} ships (${fleet.list('us').length} US, ${fleet.list('jp').length} Japanese) in ${this.initMs.toFixed(0)} ms; catalogue modules: ${cat ? cat.modules.join(', ') : 'off'}; generic stand-ins for ${generic.length}: ${generic.join(' ')}`);
    if (failed.length) console.info('[ships] fallbacks: ' + failed.join(' | '));
    if (cat && cat.problems.length) console.info('[ships] catalogue problems: ' + cat.problems.join(' | '));
    if (!fleet.options.dockDry) console.info('[ships] Dry Dock No. 1 is drawn flooded to sea level (dockdry=0 or no draining system): docked ships float at their normal waterline');
  },

  /** mooring lines: nest-to-nest breast lines, lines to the bollards of the berth's mooring quays / wharf (installations data),
   *  lines to the quay wall where the terrain has one, bow / stern lines to buoys otherwise. */
  _buildMoorings(app) {
    const fleet = this.fleet, H = app.height, byId = new Map(this.items.map((it) => [it.e.id, it])), t0 = T('05:00');
    // the moment a ship's lines part: she gets under way, capsizes or sinks deep
    for (const it of this.items) {
      const rec = it.rec; let tp = Infinity;
      if (rec.track && rec.track.length > 1) { const k = rec.track, i = k.findIndex((q) => Math.hypot(q.x - k[0].x, q.z - k[0].z) > 3); if (i > 0) tp = Math.min(tp, T(k[i - 1].t) + 5); }
      for (const s of rec.state || []) if (Math.abs(s.listDeg || 0) > 22 || (s.sinkM || 0) > 4.5) { tp = Math.min(tp, T(s.t) - 60); break; }
      it.partT = rec.formation || rec.attach || rec.mooring.kind === 'underway' || rec.mooring.kind === 'ashore' || rec.side !== 'us' ? -Infinity : tp;
    }
    const chock = (it, station, side, out) => { const m = (it.e.anchors.mooring || []).find((q) => q.station === station && q.side === side); return m ? it.e.localToWorld(t0, m.pos, out) : null; };
    const buoys = [], staticPairs = [], A = new THREE.Vector3(), B = new THREE.Vector3();
    // bollards of the researched berths: the installations system's quays[] (F-1 .. F-13, B-1 .. B-3, S-1 .. S-4) and their blocks
    const inst = app.getSystem('installations'), quays = inst && inst.data && inst.data.quays ? inst.data.quays : null;
    const bollards = (rec) => {
      const m = quays && /^([FBS]-\d+)/.exec(rec.berth || ''), q = m && quays.find((k) => k.id === m[1]); if (!q) return null;
      const out = [];
      for (const id of new Set(q.blocks)) { const o = inst.getObject ? inst.getObject(id) : null; if (!o) continue;
        const hr = o.h * DEG, ax = Math.sin(hr), az = -Math.cos(hr), bx = Math.cos(hr), bz = Math.sin(hr), l = o.L / 2, w = o.W / 2;
        if (o.type === 'quay') for (const u of [-l + 2.2, l - 2.2]) out.push([o.x + ax * u, o.H + 0.7, o.z + az * u]);
        else { const top = Math.max((o.y || 0) + 0.12, o.wood ? o.H * 0.8 : o.H) + 0.55; for (let u = -l + 8; u <= l - 8; u += 24) for (const sd of [-1, 1]) out.push([o.x + ax * u + bx * sd * (w - 1.2), top, o.z + az * u + bz * sd * (w - 1.2)]); } }
      return out.length ? out : null;
    };
    for (const it of this.items) {
      if (it.partT === -Infinity) continue;
      const e = it.e, rec = it.rec, pairs = [], p = e._pose(t0), hr = p.heading * DEG, fx = Math.sin(hr), fz = -Math.cos(hr), rx = Math.cos(hr), rz = Math.sin(hr);
      let partner = null;
      const order = rec.mooring.order;
      if (order && order.indexOf(e.id) > 0) { // breast lines and springs to the next ship inboard
        partner = byId.get(order[order.indexOf(e.id) - 1]);
        if (partner) { const q = partner.e._pose(t0), side = (q.x - p.x) * rx + (q.z - p.z) * rz > 0 ? 'starboard' : 'port';
          const same = Math.cos((q.heading - p.heading) * DEG) > 0, oside = (side === 'starboard') === same ? 'port' : 'starboard';
          for (const [sa, sb] of [['bow', same ? 'bow' : 'stern'], ['fwd', same ? 'fwd' : 'aft'], ['aft', same ? 'aft' : 'fwd'], ['stern', same ? 'stern' : 'bow']]) { const a = chock(it, sa, side, A), b = a && chock(partner, sb, oside, B); if (a && b && a.distanceTo(b) < 60) pairs.push({ a: a.toArray(), b: b.toArray(), sag: 0.5 + a.distanceTo(b) * 0.05, segments: 5 }); } }
      } else if (rec.mooring.kind !== 'drydock') {
        // the berth's own mooring quays / wharf bollards (bow line + spring to one, spring + stern line to the other)
        const bol = (rec.mooring.kind === 'quay' || rec.mooring.kind === 'pier') ? bollards(rec) : null;
        if (bol) {
          let lat = 0; for (const b of bol) lat += (b[0] - p.x) * rx + (b[2] - p.z) * rz;
          const side = lat > 0 ? 'starboard' : 'port', got = [];
          for (const st of ['bow', 'fwd', 'aft', 'stern']) { const a = chock(it, st, side, A); if (!a) continue;
            let best = null, bd = 75; for (const b of bol) { const d = Math.hypot(b[0] - a.x, b[2] - a.z); if (d < bd && ((b[0] - p.x) * rx + (b[2] - p.z) * rz) * (lat > 0 ? 1 : -1) > e.beam / 2 - 1) { bd = d; best = b; } }
            if (best) got.push({ a: a.toArray(), b: best, sag: 0.6 + bd * 0.035, segments: 6 }); }
          if (got.length >= 2) pairs.push(...got);
        }
        // a quay within reach?  probe the terrain abeam on both sides
        let quay = 0, dq = 0;
        if (pairs.length) { /* moored to her quays */ } else
        if (rec.mooring.kind === 'quay' || rec.mooring.kind === 'pier') for (const s of [1, -1]) { for (let d = e.beam / 2 + 2; d <= e.beam / 2 + 26 && !quay; d += 2) { let land = 0; for (const a of [-0.3, 0, 0.3]) if (!H.isWater(p.x + fx * a * e.length + rx * s * d, p.z + fz * a * e.length + rz * s * d)) land++; if (land >= 2) { quay = s; dq = d + 1.5; } } if (quay) break; }
        if (pairs.length) { /* done */ } else if (quay) {
          const side = quay > 0 ? 'starboard' : 'port';
          for (const [st, da] of [['bow', -0.12], ['fwd', 0.06], ['aft', -0.06], ['stern', 0.12]]) { const a = chock(it, st, side, A); if (!a) continue; const al = (a.x - p.x) * fx + (a.z - p.z) * fz - da * e.length, bx = p.x + fx * al + rx * quay * dq, bz = p.z + fz * al + rz * quay * dq; pairs.push({ a: a.toArray(), b: [bx, Math.max(1.2, H.at(bx, bz) + 0.4), bz], sag: 1.2, segments: 6 }); }
        } else { // buoys (or the mooring quays of Battleship Row, which the terrain does not have): bow and stern lines
          for (const [st, sg] of [['bow', 1], ['stern', -1]]) { const d = e.length / 2 + Math.min(34, 12 + e.length * 0.12), bx = p.x + fx * sg * d, bz = p.z + fz * sg * d; if (!H.isWater(bx, bz)) continue; buoys.push([bx, bz]);
            for (const side of ['port', 'starboard']) { const a = chock(it, st, side, A); if (a) pairs.push({ a: a.toArray(), b: [bx, 0.9, bz], sag: 1.6, segments: 6 }); } }
        }
      }
      if (!pairs.length) continue;
      const tPart = Math.min(it.partT, partner ? partner.partT : Infinity);
      if (tPart === Infinity) staticPairs.push(...pairs);
      else { const m = makeHawsers(pairs, { radius: 0.07, origin: [p.x, 0, p.z] }); m.visible = false; m.frustumCulled = true; this.group.add(m); it.lines = m; it.linesT = tPart; }
    }
    if (staticPairs.length) { const m = makeHawsers(staticPairs, { radius: 0.07, origin: [0, 0, 0] }); m.name = 'hawsers_static'; m.frustumCulled = false; this.group.add(m); this._staticLines = m; }
    if (buoys.length) { // mooring buoys: one instanced draw call
      const g = new THREE.CylinderGeometry(1.5, 1.7, 1.5, 10), mat = new THREE.MeshStandardMaterial({ color: 0x8a8d86, roughness: 0.8, metalness: 0.1 });
      const im = new THREE.InstancedMesh(g, mat, buoys.length), M = new THREE.Matrix4(); im.name = 'mooring_buoys';
      buoys.forEach((b, i) => im.setMatrixAt(i, M.makeTranslation(b[0], 0.35, b[1]))); im.instanceMatrix.needsUpdate = true; im.castShadow = false; im.receiveShadow = true;
      im.computeBoundingSphere(); this.group.add(im); this._buoys = im;
    }
    this.moorings = { static: staticPairs.length, dynamic: this.items.filter((it) => it.lines).length, buoys: buoys.length };
  },

  update(app) {
    if (!this.fleet || app.worldVisible === false) return;
    const t = app.time.sim, cam = app.camera, st = this.stats;
    _cam.copy(cam.position);
    const fov = cam.fov || 40, pxPerRad = (app.renderer.domElement.height || 720) / (2 * Math.tan(fov * DEG / 2));
    // a seek or a camera cut: choose LODs afresh (no hysteresis from the previous view) so a frame depends only on t and the camera
    const cut = app.time.jumped || !this._prevCam || this._prevCam.distanceToSquared(_cam) > 2500;
    (this._prevCam || (this._prevCam = new THREE.Vector3())).copy(_cam);
    const free = cut || app.time.frame < 4 || this._manual; let builds = free ? 1e9 : BUILD_BUDGET;
    setShipLights(t < BLACKOUT ? 1 : 0);
    st.visible = 0; st.hidden = 0; st.lods[0] = st.lods[1] = st.lods[2] = 0; st.builds = 0; st.ships = this.items.length;
    const colours = t >= COLOURS;
    let nearLines = false;
    for (const it of this.items) {
      const e = it.e, ship = it.ship, obj = ship.object;
      if (!e.isActive(t)) { if (obj.visible) obj.visible = false; if (it.lines) it.lines.visible = false; st.hidden++; continue; }
      const p = e._pose(t);
      const dist = _v.copy(p.p).sub(_cam).length(), px = e.length / Math.max(1, dist) * pxPerRad;
      if (px < CULL_PX) { if (obj.visible) obj.visible = false; if (it.lines) it.lines.visible = false; st.hidden++; continue; }
      obj.visible = true; st.visible++;
      obj.position.copy(p.p); obj.quaternion.copy(p.q);
      // hull shudder after a documented hit: a damped oscillation in roll (away from the hit side) and a small heave
      for (const h of it.hits) {
        const dt = t - h.t; if (dt < 0) break; if (dt > 4) continue;
        const k = h.amp * Math.exp(-1.6 * dt) * Math.sin(dt * 9.5);
        _e.set(h.mag ? 0.03 * Math.exp(-1.2 * dt) * Math.sin(Math.min(dt, 1.1) / 1.1 * Math.PI) : 0, 0, -(-h.side) * k * DEG, 'YXZ'); obj.quaternion.multiply(_q.setFromEuler(_e));
        obj.position.y += (h.mag ? 0.9 : 0.12 * h.amp) * Math.exp(-1.4 * dt) * Math.sin(dt * 7);
      }
      // level of detail, with hysteresis
      let lod = ship.lod;
      if (this._forceLod != null) lod = this._forceLod;
      else if (lod < 0 || cut) lod = pickLod(dist, { fov, length: e.length });
      else { const finer = pickLod(dist * 1.08, { fov, length: e.length }), coarser = pickLod(dist * 0.92, { fov, length: e.length }); if (finer < lod) lod = finer; else if (coarser > lod) lod = coarser; }
      lod = Math.max(Math.min(lod, it.minLod), it.heroLod);
      if (lod !== ship.lod) {
        const cost = lod === 0 ? 2 : 1;
        if (ship._built[lod]) ship.setLod(lod);
        else if (builds >= cost) { builds -= cost; st.builds++; ship.setLod(lod); }
        else if (ship.lod < 0) ship.setLod(ship._built[1] && lod < 2 ? 1 : 2);   // not built yet: show the coarser level this frame
      }
      st.lods[ship.lod]++;
      // wreck variants (amount is a function of t; quantised so vertex buffers are rewritten rarely)
      if (it.variants.length) {
        let name = null, amount = 0; for (const v of it.variants) if (t >= v.t) { name = v.name; amount = Math.round(sat((t - v.t) / v.dur) * 24) / 24; }
        const key = name ? `${name}:${amount}` : '';
        if (key !== it.vKey) { it.vKey = key; ship.setVariant(name, amount || (name ? 1 / 24 : 1)); it.dKey = ''; it.flags = null; it.boats = null; } // setVariant resets part visibility: re-apply soot, flags and boats
      }
      // soot from the fire history
      if (it.fires.length && !(it.vKey && ship._variantDamage)) {
        const d = []; let key = '';
        for (const f of it.fires) { const b = Math.round(sat(integral(f.keys, t) / 900) * 18) / 18; if (b > 0) { d.push({ burn: Math.min(0.95, b), zone: { z: f.z, half: f.half } }); key += `${b.toFixed(2)},`; } }
        if (key !== it.dKey) { it.dKey = key; ship.setDamage(d.sort((a, b) => b.burn - a.burn).slice(0, 3)); }
      }
      // colours: the ensign and the jack go up at 08:00 on ships in harbour (ships under way fly the ensign)
      if (it.us && ship.lod < 2) { const want = colours || it.rec.mooring.kind === 'underway'; if (it.flags !== want) { it.flags = want; if (ship.parts.ensign) ship.parts.ensign.setVisible(want); if (ship.parts.jack) ship.parts.jack.setVisible(colours && it.rec.mooring.kind !== 'underway'); } }
      // boats lying at the boat booms: only while the ship lies quietly at her berth (they are drawn at the model waterline)
      if (ship.parts.boomboats && ship.lod === 0) { const calm = Math.abs(p.list) < 2.5 && p.sink < 0.6 && p.vx * p.vx + p.vz * p.vz < 0.01 && t < it.partT; if (it.boats !== calm) { it.boats = calm; ship.parts.boomboats.setVisible(calm); } }
      if (it.lines) { const on = t < it.linesT && dist < LINES_RANGE; if (it.lines.visible !== on) it.lines.visible = on; }
      if (it.us && dist < LINES_RANGE * 1.6 && it.partT !== -Infinity) nearLines = true;
    }
    if (this._staticLines) this._staticLines.visible = nearLines;
    if (this._buoys) this._buoys.visible = _cam.length() < 30000;
  },

  dispose(app) {
    for (const it of this.items) { it.ship.dispose(); if (it.lines) { it.lines.geometry.dispose(); it.lines.removeFromParent(); } }
    if (this.group) this.group.removeFromParent();
    this.items = []; void app; void keyAt;
  },
};

export default system;
