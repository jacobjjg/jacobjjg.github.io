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
import { initShipKit, buildShip, pickLod, makeHawsers, setShipLights, LOD_DISTANCE } from './kit.js';
import { createFleet, keyAt } from './fleet.js';
import { loadCatalogue, resolveSpec } from './fleet_catalogue.js';
import { genericSpec, bareSpec } from './fleet_generic.js';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';
import { WakeDecals, buildHullFoam } from '../weapons/wakes.js';

const COLOURS = T('08:00');           // morning colours: ensign and jack hoisted
// r5 (g1-17): the ships at sea before sunrise steamed darkened (Ward at general quarters hunting a submarine, Condor sweeping, Antares
// towing): their models are built from a ':dark' copy of the class with palette lights 0 (no lit ports, windows or lamps)
const DARKENED_AT_SEA = new Set(['ward', 'condor', 'antares']);
function darkened(spec, id) { return spec && DARKENED_AT_SEA.has(id) ? { ...spec, key: (spec.key || spec.name) + ':dark', paint: { ...(spec.paint || {}), lights: 0 } } : spec; }
const BLACKOUT = T('07:58');          // peacetime lighting (lit portholes, anchor and gangway lights) until the attack; darkened after
// wind-indicator steam on the carriers' bows: the fx 'deck_steam' preset (nozzle radius, strength 0..1)
const WIND_STEAM = { preset: 'deck_steam', radius: 0.32, strength: 0.6 };
// Kido Butai funnel haze at 24 kn by type (destroyers: none drawn): oil-fired boilers at steady high power make a thin
// grey-brown veil, not a black plume - the fx 'funnel_haze' preset (colours and opacity live there), strength 0..1 by type
const FUNNEL_HAZE = { CV: 0.5, BB: 0.8, CA: 0.5, CL: 0.5 };
// US ships that got under way: the fx 'funnel_smoke_underway' preset, strength by type (a destroyer at speed: a thin light haze)
const FUNNEL_US = { types: ['BB', 'CA', 'CL'], ids: ['monaghan', 'helm', 'ward', 'blue', 'aylwin'], strength: { BB: 0.5, CA: 0.35, CL: 0.35, DD: 0.2 } };
const BUILD_BUDGET = 2;               // LOD builds per live frame (a cut frame too): a hero build costs 2, a mid build 1 (hitch <= one hero build)
const READY_COST = 0.25;              // a level whose class geometry exists (a sister or a prefetch built it): meshes + private part buffers only
const PREFETCH_MS = 4;                // ahead-of-time building per frame (ms slices of an incremental build; ?shipsprefetch=0 switches it off)
const PREFETCH_AT = [[1, 0], [0, 1], [1, 0.5], [1, 1]];   // views built ahead, in priority order: [0 current | 1 next shot, u]
const SMALL_SHADOW = { length: 70, range: 350 };   // ships shorter than `length` m cast shadows only within `range` m of the camera
const CULL_PX = 1.6;                  // ships smaller than this on screen are not drawn
const LINES_RANGE = 1300;             // mooring lines are drawn within this distance (m)
const AWNING_LIST_MAX = 30;           // r6: awnings are struck (hidden) on a ship listing further than this (deg)
// r7: the hero level (portholes, galleries, rails, boats, rigging) is shown this much further away at the higher tiers - a carrier
// filling half the frame at 850 m (kb_akagi) was a plain mid-LOD box; low / medium unchanged (phones)
export const HERO_BIAS = { low: 1, medium: 1, high: 1.6, ultra: 2.0 };
// r7: hull-contact band (lapping foam where the sea meets a hull; a dark oil slick round wrecks and burning ships): one extra
// draw call at medium and above (none at low), ships within HULL_FOAM.range m that are at least HULL_FOAM.px pixels long
export const HULL_FOAM = { tiers: { medium: 1, high: 1, ultra: 1 }, range: 1800, px: 60, harbor: 0.42, sea: 0.85, width: [2.2, 5.0], maxShips: 40 };
// r7: oil on the water (ocean.setOilPatches, up to 16 nearest the camera; none at low): bunker oil leaking from every ship that
// settles, lists or capsizes (from her first state key with sink >= 0.5 m or |list| >= 4 deg) and under the burning-oil fires;
// the slick spreads as sqrt(time) up to `maxR` and stays (photographs of 7-8 December: the whole row in black oil)
export const OIL = { tiers: { medium: 16, high: 16, ultra: 16 }, r0: 20, spread: 7.5, maxR: [260, 0.95], strength: 0.62, fireStrength: 0.8, fade: 90 };
const GLOW_GAIN = 0.55;                // r7: peak strength of the fire light on a burning ship's plating (kit setFireGlow)
const SHUDDER = { torpedo: 0.55, bomb: 0.22, magazine: 1.6, crash: 0.12, near_miss: 0.18 }; // peak roll (deg) of the hull shudder
const _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _cam = new THREE.Vector3(), _fwd = new THREE.Vector3();
/** pickLod with the tier's hero bias: the hero / mid decision uses dist / heroBias, mid / far is unchanged */
const pickLodT = (dist, fov, length, hb) => { const l = pickLod(dist, { fov, length }); return l === 1 && hb > 1 && pickLod(dist / hb, { fov, length }) === 0 ? 0 : l; };
const sat = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** distance at which pickLod switches from `lod` to the next coarser level (same formula as kit.pickLod) */
function switchDistance(lod, fov, length) { return (lod === 0 ? LOD_DISTANCE.hero : LOD_DISTANCE.mid) * (Math.tan(17.5 * DEG) / Math.tan(fov * DEG / 2)) * Math.max(0.5, length / 180); }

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
        try { r = attempt(); ship = buildShip(darkened(r.spec, e.id), { name: e.id, lod: 2 }); break; } catch (err) { failed.push(`${e.id} (${r.source}): ${err.message}`); ship = null; }
      }
      if (!ship) continue;
      // a catalogue model of the wrong size (a stand-in class) would break berths and nests: use the generic hull instead
      if (r.source === 'catalogue' && Math.abs(ship.dims.length - e.length) > e.length * 0.08 + 2) { failed.push(`${e.id}: catalogue model is ${ship.dims.length.toFixed(0)} m, ship is ${e.length} m - generic hull used`); ship.dispose(); r = { spec: genericSpec(rec), source: 'generic' }; ship = buildShip(darkened(r.spec, e.id), { name: e.id, lod: 2 }); }
      this.sources[e.id] = r.source; if (r.source !== 'catalogue') generic.push(e.id);
      const meta = cat && cat.meta(e.id), minLod = meta && meta.options && meta.options.minLod != null ? meta.options.minLod : (rec.options.midget ? 1 : 2);
      // finest LOD worth showing (catalogue: SHIPS[id].options.heroLod = 1 for small craft and midgets; generic boats likewise)
      const heroLod = r.source === 'catalogue' && meta && meta.options && meta.options.heroLod != null ? meta.options.heroLod : (e.length < 40 ? 1 : 0);
      ship.object.visible = false; group.add(ship.object);
      e.model = ship.object; e.ship = ship; fleet.setAnchors(e.id, ship.anchors);
      const variants = (rec.variants || []).filter((v) => ship.spec.variants && ship.spec.variants[v.name]).map((v) => ({ t: T(v.t), dur: v.dur || 10, name: v.name }));
      const fires = (rec.fires || []).map((f) => ({ z: f.local[2], y: f.local[1] || 0, half: Math.max(8, f.radius * 1.7), keys: f.intensity.map((k) => [T(k[0]), k[1]]) }));
      const hits = (rec.hits || []).map((h, i) => ({ id: `hit_${e.id}_${i + 1}`, t: T(h.t), amp: (SHUDDER[h.kind] || 0.15) * Math.min(1.6, Math.sqrt(h.size || 1)) * Math.min(1.5, 180 / e.length), side: h.local[0] < 0 ? -1 : 1, mag: h.kind === 'magazine' && h.size >= 30 })).sort((a, b) => a.t - b.t);
      // the moment she first moves (awnings are struck, boats cast off): -Infinity for ships under way from the start
      let tMove = Infinity;
      if (rec.formation || rec.mooring.kind === 'underway') tMove = -Infinity;
      else if (rec.track && rec.track.length > 1) { const k = rec.track, i = k.findIndex((q) => Math.hypot(q.x - k[0].x, q.z - k[0].z) > 3); if (i > 0) tMove = T(k[i - 1].t); }
      const rolls = (rec.state || []).some((s) => Math.abs(s.listDeg || 0) >= AWNING_LIST_MAX);   // r6: she lists past the awning limit
      this.items.push({ e, rec, ship, minLod, heroLod: Math.min(heroLod, minLod), variants, fires, hits, us: e.side === 'us', flags: null, boats: null, awn: null, tMove, rolls, vKey: '', dKey: '', lines: null, partT: Infinity });
    }
    fleet.buildLists();
    this.fires = fleet.fires; this.aaSites = fleet.aaSites; this.hits = fleet.hits; this.voyageTrack = fleet.voyageTrack; this.docks = fleet.docks; this.berths = fleet.berths; this.places = fleet.places; this.force = fleet.force;
    this.getShip = (id) => fleet.getShip(id); this.list = (side) => fleet.list(side); this.berth = (id) => fleet.berth(id); this.catalogue = cat;
    if (P.bool('shipslines', true)) this._buildMoorings(app);
    if (P.bool('shipslights', true)) this._buildLights(app);
    if (P.bool('shipsbatch', true)) try { this._buildFarBatch(app); } catch (e) { console.warn('[ships] far batch not built', e); this._far = null; }
    if (HULL_FOAM.tiers[app.quality && app.quality.tier] && P.bool('shipsfoam', true)) try {
      const oc = app.getSystem('ocean');
      this._hull = new WakeDecals(app, { maxVerts: HULL_FOAM.maxShips * 41 * 3, ocean: oc && oc.GLSL_OCEAN_DISPLACE ? oc : null });
      this._hull.mesh.name = 'ships-hull-foam'; this._hull.mesh.renderOrder = 869; app.world.add(this._hull.mesh);
    } catch (e) { console.warn('[ships] hull foam not built', e); this._hull = null; }
    // r7: oil slick sources (stateless: start time from the researched state keys / fire records)
    this._oilMax = P.bool('shipsoil', true) ? (OIL.tiers[app.quality && app.quality.tier] || 0) : 0;
    this._oilSrc = [];
    if (this._oilMax && app.getSystem('ocean') && app.getSystem('ocean').setOilPatches) {
      for (const it of this.items) {
        const r = it.rec; if (r.side !== 'us' || (r.track && r.track.length > 1) || r.attach || (r.mooring && r.mooring.dock)) continue;
        const k = (r.state || []).find((q) => (q.sinkM || 0) >= 0.5 || Math.abs(q.listDeg || 0) >= 4);
        if (k) this._oilSrc.push({ e: it.e, t0: T(k.t), maxR: Math.min(OIL.maxR[0], OIL.maxR[1] * it.e.length), s: OIL.strength });
      }
      for (const f of fleet.fires) if (f.kind === 'oil' && f.pos) this._oilSrc.push({ pos: f.pos, t0: T(f.t0), maxR: Math.max(60, f.radius * 3.2), s: OIL.fireStrength });
    } else this._oilMax = 0;
    this._glowOn = (app.quality && app.quality.tier) !== 'low' && P.bool('shipsglow', true);
    this._forceLod = P.num('shipslod', null); this._manual = !!app.manual || P.has('manual') || P.bool('capture'); this._prefetchOn = P.bool('shipsprefetch', true);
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

  /**
   * Anchor and gangway lights of the US ships lying in harbour before the attack, as one Points draw call (night only).
   * The lit portholes of the models are too small to see beyond a mile; these keep the peacetime harbour lit from any
   * distance.  Static: only ships that do not move before the blackout carry them (a ship under way shows none here).
   */
  _buildLights(app) {
    const pos = [], col = [], t0 = T('05:00'), v = new THREE.Vector3();
    const put = (e, l, warm) => { e.localToWorld(t0, l, v); pos.push(v.x, v.y, v.z); col.push(1, warm ? 0.72 : 0.9, warm ? 0.4 : 0.72); };
    for (const it of this.items) {
      const e = it.e, rec = it.rec, k = rec.track, a = e.anchors || {};
      if (!it.us || rec.attach || rec.formation || ['underway', 'ashore', 'cargo'].includes(rec.mooring.kind)) continue;
      if (k && k.length > 1 && T(k[0].t) < BLACKOUT) continue;
      if (rec.type === 'SS' || rec.options.midget) continue;
      const bow = a.bow || [0, 4, -e.length * 0.47], stern = a.stern || [0, 3, e.length * 0.47];
      if (e.length < 50) { const br = a.bridge || [0, 4, 0]; put(e, [0, br[1] + 1.5, br[2]], false); continue; }
      put(e, [0, bow[1] + 5.2, bow[2] + 1], false); put(e, [0, stern[1] + 4.2, stern[2] - 1], false);     // anchor lights: forward (higher) and aft
      if (e.length > 140) for (const sx of [-1, 1]) put(e, [sx * e.beam * 0.42, stern[1] + 2.6, e.length * 0.2], true);   // quarterdeck / gangway lamps
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeBoundingSphere();
    const mat = new THREE.ShaderMaterial({
      name: 'ship-harbor-lights', fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: app.makeUniforms({ uGain: { value: 1 } }),
      vertexShader: `${VERT_PARS}
        attribute vec3 color; uniform vec2 uResolution; uniform float uDayFactor, uGain; varying vec3 vCol;
        void main(){ vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          float px = 0.5 * uResolution.y * projectionMatrix[1][1] * 0.5 / max(-mvPosition.z, 1.0);       // a 0.5 m glow in pixels
          gl_PointSize = clamp(px, 2.0, 7.0);
          vCol = color * uGain * (1.0 - uDayFactor) * clamp(px / 2.0, 0.12, 1.0);                         // beyond ~200 m the point stays 2 px and dims
          gl_Position = projectionMatrix * mvPosition; ${VERT_END} }`,
      fragmentShader: `${FRAG_PARS} varying vec3 vCol;
        void main(){ ${FRAG_BEGIN} float d = length(gl_PointCoord - 0.5) * 2.0; float a = smoothstep(1.0, 0.15, d);
          gl_FragColor = vec4(vCol * a * 3.2, a); ${FRAG_END_NOFOG} }`,
    });
    const pts = this._lights = new THREE.Points(g, mat); pts.name = 'harbor_lights'; pts.frustumCulled = false; pts.visible = false; pts.renderOrder = 3;
    this.group.add(pts);
    this.lights = { points: pos.length / 3 };
  },

  /**
   * Far level of the harbour's ships as ONE BatchedMesh (one draw call with WEBGL_multi_draw; the 90 - 110 far hulls of a
   * Battleship Row frame were as many calls).  A ship is drawn from the batch while she shows her far level with the shared
   * material and geometry; one with private materials (soot) or private geometry (a wreck variant) draws her own far mesh.
   * The Kido Butai (400 km away, moving) keeps its own meshes.  Same geometry, material and transform: the picture is unchanged.
   */
  _buildFarBatch(app) {
    const its = this.items.filter((it) => !it.rec.formation && it.ship.cls && it.ship.cls.lods[2] && it.ship.cls.lods[2].geoms.far);
    if (its.length < 8) return;
    const geos = new Map(); let nv = 0, ni = 0;
    for (const it of its) { const g = it.ship.cls.lods[2].geoms.far; if (!geos.has(g)) { geos.set(g, -1); nv += g.attributes.position.count; ni += g.index.count; } }
    const mat = this.items[0].ship.materials.far;
    const bm = new THREE.BatchedMesh(its.length, nv, ni, mat);
    bm.name = 'ships_far_batch'; bm.castShadow = false; bm.receiveShadow = true; bm.frustumCulled = false; bm.perObjectFrustumCulled = true; bm.sortObjects = false;
    for (const g of geos.keys()) geos.set(g, bm.addGeometry(g));
    for (const it of its) { it.farId = bm.addInstance(geos.get(it.ship.cls.lods[2].geoms.far)); bm.setVisibleAt(it.farId, false); it.farOn = false; it.farKey = NaN; }
    this.group.add(bm);
    this._far = { mesh: bm, ships: its.length, geometries: geos.size, m: new THREE.Matrix4(), one: new THREE.Vector3(1, 1, 1) };
  },

  /** draw a ship's far level from the batch (true) or from her own mesh (false); call after her level is chosen */
  _farShow(it, on, obj) {
    const F = this._far, bm = F.mesh, ship = it.ship;
    if (on) {
      if (ship.lods[2].visible) ship.lods[2].visible = false;
      const p = obj.position, q = obj.quaternion, key = p.x + p.y * 7.1 + p.z * 13.3 + q.x * 101 + q.y * 211 + q.z * 307 + q.w * 401;
      if (key !== it.farKey) { it.farKey = key; bm.setMatrixAt(it.farId, F.m.compose(p, q, F.one)); }
      if (!it.farOn) { it.farOn = true; bm.setVisibleAt(it.farId, true); }
    } else if (it.farOn) { it.farOn = false; bm.setVisibleAt(it.farId, false); if (ship.lod === 2) ship.lods[2].visible = true; }
  },

  /**
   * Steam and funnel haze that belong to the ships, drawn by the fx system through its public addEmitter() (stateless,
   * attached to the entity, trailing behind a ship under way):
   *  - the wind-indicator steam jet at the bow of each Japanese carrier's flight deck while she steams into the wind
   *    (both launches, the recovery);
   *  - thin funnel haze of the Kido Butai's carriers and heavy ships at 24 knots (steady: right at any date);
   *  - funnel smoke of the US heavy ships that got under way (Nevada's sortie, St. Louis, ...) while they move.
   */
  _attachFx(app) {
    const fx = app.getSystem('fx');
    if (!fx || typeof fx.addEmitter !== 'function' || app.params.bool('shipsfx', true) === false) return;
    const ids = this._fxIds = [], add = (spec) => { try { ids.push(fx.addEmitter(spec)); } catch (e) { console.warn('[ships] fx emitter refused', spec.id, e.message); } };
    const mean = (pts) => { const o = [0, 0, 0]; for (const q of pts) { o[0] += q[0] / pts.length; o[1] += q[1] / pts.length; o[2] += q[2] / pts.length; } return o; };
    for (const it of this.items) {
      const e = it.e, a = e.anchors || {}, fun = (a.funnels || []).filter(Boolean);
      if (e.side === 'jp' && it.rec.formation) {
        if (e.type === 'CV' && a.windSteam) {
          const local = [a.windSteam[0], a.windSteam[1] + 0.25, a.windSteam[2]], w = { preset: WIND_STEAM.preset, attach: e.id, local, radius: WIND_STEAM.radius, strength: WIND_STEAM.strength };
          add({ ...w, id: `ships_steam_${e.id}_launch`, t0: T('05:52'), t1: T('07:32'),
            intensity: [[T('05:52'), 0], [T('05:53'), 1], [T('06:21'), 1], [T('06:22'), 0], [T('07:05'), 0], [T('07:06'), 1], [T('07:31'), 1], [T('07:32'), 0]] });
          add({ ...w, id: `ships_steam_${e.id}_recovery`, t0: T('10:10'), t1: T('13:30') });
        }
        if (fun.length && FUNNEL_HAZE[e.type] != null) add({ id: `ships_funnel_${e.id}`, preset: 'funnel_haze', attach: e.id, local: mean(fun), radius: e.type === 'CV' ? 2.6 : 2.0, rise: e.type === 'CV' ? 14 : 30, strength: FUNNEL_HAZE[e.type] });
      } else if (e.side === 'us' && e.track && fun.length && (FUNNEL_US.types.includes(e.type) || FUNNEL_US.ids.includes(e.id))) {
        // under way between the first knot that moves her and the last: raising steam two minutes before, dying away after
        const k = it.rec.track, i0 = k.findIndex((q) => (q.speedKn || 0) > 0.5); if (i0 < 0) continue;
        let i1 = k.length - 1; while (i1 > i0 && !((k[i1 - 1].speedKn || 0) > 0.5)) i1--;
        const t0 = T(k[Math.max(0, i0 - 1)].t) - 120, t1 = T(k[i1].t) + 60, dd = !FUNNEL_US.types.includes(e.type);
        const strength = FUNNEL_US.strength[dd ? 'DD' : e.type] ?? 0.35;
        // a destroyer's haze leaves the middle of her funnel row (a four-stacker's four mouths blur into one thin veil)
        add({ id: `ships_funnel_${e.id}`, preset: 'funnel_smoke_underway', attach: e.id, local: dd ? mean(fun) : fun[0], radius: e.type === 'BB' ? 2.4 : dd ? 1.4 + 0.6 * (fun.length - 1) : 1.6, rise: dd ? 30 : 45, strength, t0, t1, intensity: [[t0, 0], [t0 + 120, 1], [t1 - 60, 1], [t1, 0]] });
      }
    }
    if (ids.length) console.info(`[ships] ${ids.length} steam / funnel emitters handed to fx`);
  },

  /** The views the film will need next: the core's app.prefetch hook when present ({ sim, position, fov, quaternion? } or an
   *  array of them), else the director's pure evaluate() at points of the rest of this shot and of the next one. */
  _nextViews(app) {
    const out = this._nv || (this._nv = { key: '', list: [] }), pf = app.prefetch;
    const list = [];
    // 1. the core's app.prefetch: { active, t, camPos, quat, fov, seq } = the first frame of the next shot (or an array / older
    //    { sim, position, fov, quaternion } shape)
    if (pf && typeof pf === 'object' && (Array.isArray(pf) || pf.active !== false)) {
      for (const v of Array.isArray(pf) ? pf : [pf]) {
        const pos = v && (v.camPos || v.position || (v.camera && v.camera.position)), sim = v && (v.sim ?? v.t);
        if (!pos || !Number.isFinite(sim) || (v.active === false)) continue;
        list.push({ sim, x: pos.x ?? pos[0], y: pos.y ?? pos[1], z: pos.z ?? pos[2], fov: v.fov || (v.camera && v.camera.fov) || 40, q: v.quat || v.quaternion || (v.camera && v.camera.quaternion) || null });
      }
    }
    // 2. the director's pure evaluate() at the rest of this shot and the middle / end of the next one (the whole next shot, not
    //    only its first frame: a camera that travels needs other heroes later on)
    const dir = app.getSystem('director');
    const docOk = dir && !dir.failed && app.time.mode === 'doc' && dir.state && Array.isArray(dir.shots) && typeof dir.evaluate === 'function';
    const i = docOk ? dir.state.shotIndex : -1;
    const key = (list.length ? 'p' + list.map((v) => `${v.sim.toFixed(1)},${Math.round(v.x)},${Math.round(v.z)}`).join(';') : '') + '|d' + i;
    if (key === out.key) return out;
    out.key = key;
    if (docOk) for (const [k, u] of PREFETCH_AT) {
      if (list.length && k === 1 && u === 0) continue;           // app.prefetch already gives the next shot's first frame
      const s = dir.shots[i + k]; if (!s) continue;
      const ev = dir.evaluate(s.start + Math.max(0.02, Math.min(s.dur - 0.02, u * s.dur)), {});
      if (!ev || !ev.pose || !ev.pose.position) continue;
      const P = ev.pose.position;
      list.push({ sim: ev.sim, x: P.x, y: P.y, z: P.z, fov: ev.pose.fov || 40, q: ev.pose.quaternion ? ev.pose.quaternion.clone() : null });
    }
    // views in priority order: the next shot's first frame (app.prefetch), then the rest of this shot, then the rest of the next one
    out.list = list.map((v) => ({ ...v, q: v.q && v.q.clone ? v.q.clone() : v.q }));
    return out;
  },

  /** ships whose hero / mid level a coming view needs and that is not built yet, in build order (rebuilt when the views change) */
  _prefetchQueue(app) {
    const views = this._nextViews(app);
    if (views.key === this._pqKey) return this._pq;
    this._pqKey = views.key; const q = this._pq = [];
    const W = app.renderer.domElement.width || 1280, H = app.renderer.domElement.height || 720, seen = new Set();
    views.list.forEach((v, vi) => {
      const tanH = Math.tan(v.fov * DEG / 2), pxPerRad = H / (2 * tanH), cosHalf = Math.cos(Math.atan(tanH * Math.hypot(1, W / H)));
      const fwd = v.q ? _v.set(0, 0, -1).applyQuaternion(v.q).clone() : null;
      for (const it of this.items) {
        const e = it.e; if (!e.isActive(v.sim)) continue;
        const p = e._pose(v.sim), dx = p.x - v.x, dy = p.y - v.y, dz = p.z - v.z, dist = Math.hypot(dx, dy, dz), px = e.length / Math.max(1, dist) * pxPerRad;
        if (px < CULL_PX) continue;
        if (fwd && dist > e.length) { const c = (dx * fwd.x + dy * fwd.y + dz * fwd.z) / dist, m = Math.asin(Math.min(1, e.length * 0.6 / dist)); if (Math.acos(Math.max(-1, Math.min(1, c))) > Math.acos(cosHalf) + m + 0.05) continue; }
        const lod = Math.max(Math.min(pickLod(dist, { fov: v.fov, length: e.length }), it.minLod), it.heroLod);
        if (lod >= 2 || it.ship._built[lod] || seen.has(it.e.id + ':' + lod)) continue;
        seen.add(it.e.id + ':' + lod); q.push({ it, lod, pri: vi * 1e6 - px });   // views in order, biggest on screen first
      }
    });
    q.sort((a, b) => a.pri - b.pri);
    return q;
  },

  /**
   * What the battle plan does to a midget submarine, as transients on top of its track (the track carries position, heading and
   * depth): a shell hit shakes it; the ram (plan Impact kind 'ramming' within 15 m of the boat) knocks it over - the stem strikes
   * the conning tower, the boat heels hard away from the blow and goes down by the head as the forefoot rides over it (the
   * track takes it under: depth 0.3 -> 1.8 m in 10 s).  Pure functions of t; bound once per plan.
   */
  _bindPlanReactions(app, plan) {
    this._rxPlan = plan;
    // the hull shudder follows the plan's time for a documented hit when the plan reconciled the record with a weapon
    // (battle: impactById / renamedImpacts; seven records moved, e.g. hit_tangier_1 08:00:19 -> 09:12:04); a record the plan
    // now gives to another target (hit_curtiss_1: Curtiss's own shell hitting the midget) shakes nothing
    const byId = plan && plan.impactById && typeof plan.impactById.get === 'function' ? plan.impactById : null;
    this.retimed = [];
    if (byId) for (const it of this.items) {
      let changed = false;
      for (const h of it.hits) {
        if (h.lift) continue;
        if (h.t0 == null) h.t0 = h.t;
        const imp = byId.get(h.id);
        if (!imp) { h.t = h.t0; h.off = false; continue; }
        const off = imp.targetId != null && imp.targetId !== it.e.id, t = Number.isFinite(imp.t) ? imp.t : h.t0;
        if (t !== h.t || off !== !!h.off) { changed = true; if (Math.abs(t - h.t0) > 0.5 || off) this.retimed.push({ id: h.id, from: h.t0, to: t, off }); }
        h.t = t; h.off = off;
      }
      if (changed) it.hits.sort((a, b) => a.t - b.t);
    }
    // a ship's own depth charges exploding close astern lift her stern (Monaghan, 08:43:29 / :33: 'which lift her stern')
    if (plan && Array.isArray(plan.impacts) && plan.ordnanceById) for (const imp of plan.impacts) {
      if (imp.kind !== 'depth_charge') continue;
      const o = imp.ordnanceId && plan.ordnanceById.get(imp.ordnanceId), it = o && this.items.find((q) => q.e.id === o.by);
      if (!it || !it.e.isActive(imp.t) || it.hits.some((h) => h.lift && h.t === imp.t)) continue;
      const p = it.e._pose(imp.t), d = Math.hypot(imp.pos[0] - p.x, imp.pos[2] - p.z);
      if (d > it.e.length * 0.5 + 40) continue;
      it.hits.push({ id: imp.id, t: imp.t, amp: 1.3 * Math.max(0.3, 1 - d / (it.e.length * 0.5 + 40)), side: 1, mag: false, lift: true });
      it.hits.sort((a, b) => a.t - b.t);
    }
    const mids = this.items.filter((it) => it.rec.options && it.rec.options.midget);
    for (const it of mids) it.rx = [];
    if (!plan || !Array.isArray(plan.impacts) || !mids.length) return;
    const R = app.registry, fwd = new THREE.Vector3(), q = new THREE.Quaternion();
    for (const imp of plan.impacts) {
      if (imp.kind !== 'ramming' && imp.kind !== 'shell_splash') continue;
      for (const it of mids) {
        const e = it.e; if (!e.isActive(imp.t)) continue;
        const p = e._pose(imp.t), d = Math.hypot(imp.pos[0] - p.x, imp.pos[2] - p.z);
        if (imp.kind === 'ramming' && d < 15) {
          // the rammer: the ship whose stem made the impact (its target), else the nearest moving ship
          let ram = imp.targetId && R.get(imp.targetId);
          if (!ram || ram === e || ram.kind !== 'ship') ram = null;
          let side = 1;
          if (ram && ram.getQuaternion) { ram.getQuaternion(imp.t, q); fwd.set(0, 0, -1).applyQuaternion(q); const hr = p.heading * DEG; side = fwd.x * Math.cos(hr) + fwd.z * Math.sin(hr) >= 0 ? 1 : -1; }
          it.rx.push({ t: imp.t, kind: 'ram', side });     // side +1: the stem pushes toward her starboard (she heels to starboard)
        } else if (imp.kind === 'shell_splash' && d < 4) it.rx.push({ t: imp.t, kind: 'hit', side: imp.pos[0] - p.x >= 0 ? 1 : -1 });
      }
    }
    for (const it of mids) it.rx.sort((a, b) => a.t - b.t);
  },

  _midgetReact(it, t, obj) {
    for (const r of it.rx) {
      const dt = t - r.t; if (dt < 0) break;
      if (r.kind === 'hit') { if (dt > 5) continue; _e.set(0, 0, r.side * 7 * DEG * Math.exp(-1.3 * dt) * Math.sin(dt * 8), 'YXZ'); obj.quaternion.multiply(_q.setFromEuler(_e)); continue; }
      // the ram: heel ~50 deg away from the blow within a second, bow down 9 deg, and a 0.5 m shove under at the moment of impact
      const k = 1 - Math.exp(-dt / 0.45), w = Math.exp(-1.5 * dt) * Math.sin(dt * 6.5);
      _e.set(-9 * DEG * k, 0, -r.side * (50 * k + 9 * w) * DEG, 'YXZ'); obj.quaternion.multiply(_q.setFromEuler(_e));
      obj.position.y -= 0.5 * Math.sin(Math.min(1, dt / 0.7) * Math.PI) ;
    }
  },

  update(app) {
    if (!this.fleet || app.worldVisible === false) return;
    if (!this._fxTried) { this._fxTried = true; this._attachFx(app); }
    if (app.plan && app.plan !== this._rxPlan) this._bindPlanReactions(app, app.plan);
    const t = app.time.sim, cam = app.camera, st = this.stats, hb = HERO_BIAS[app.quality && app.quality.tier] || 1;
    _cam.copy(cam.position);
    const fov = cam.fov || 40, pxPerRad = (app.renderer.domElement.height || 720) / (2 * Math.tan(fov * DEG / 2));
    const halfDiag = Math.atan(Math.tan(fov * DEG / 2) * Math.hypot(1, cam.aspect || 16 / 9)); cam.getWorldDirection(_fwd);
    // a seek or a camera cut: choose LODs afresh (no hysteresis from the previous view) so a frame depends only on t and the camera
    const cut = app.time.jumped || !this._prevCam || this._prevCam.distanceToSquared(_cam) > 2500;
    (this._prevCam || (this._prevCam = new THREE.Vector3())).copy(_cam);
    // Builds: tool-stepped frames (screenshots, capture, warm-up behind the loader) build everything a frame needs at once, so
    // they are exact.  In the live loop a frame - a cut frame too - spends at most BUILD_BUDGET units (biggest ship on screen
    // first) and the rest show the level they already have until the next frames; the next shot's levels are built ahead of
    // the cut during the current one (_prefetch), so a cut normally finds them ready.
    const live = app._live === true && !this._manual && app.time.frame >= 4;
    let builds = live ? BUILD_BUDGET : 1e9;
    setShipLights(t < BLACKOUT ? 1 : 0);
    if (this._lights) this._lights.visible = t < BLACKOUT && app.env.dayFactor < 0.97;
    st.visible = 0; st.hidden = 0; st.lods[0] = st.lods[1] = st.lods[2] = 0; st.builds = 0; st.ships = this.items.length; st.deferred = 0;
    const colours = t >= COLOURS, vis = this._vis || (this._vis = []), need = this._need || (this._need = []);
    vis.length = 0; need.length = 0;
    let nearLines = false, warm = null, warmLod = 0, warmK = 1.6;
    // pass 1: pose, culling, the level each visible ship wants
    for (const it of this.items) {
      const e = it.e, ship = it.ship, obj = ship.object;
      if (!e.isActive(t)) { if (obj.visible) obj.visible = false; if (it.farOn) this._farShow(it, false); if (it.lines) it.lines.visible = false; st.hidden++; continue; }
      const p = e._pose(t);
      const dist = _v.copy(p.p).sub(_cam).length(), px = e.length / Math.max(1, dist) * pxPerRad;
      if (px < CULL_PX) { if (obj.visible) obj.visible = false; if (it.farOn) this._farShow(it, false); if (it.lines) it.lines.visible = false; st.hidden++; continue; }
      obj.visible = true; st.visible++;
      obj.position.copy(p.p); obj.quaternion.copy(p.q);
      // hull shudder after a documented hit: a damped oscillation in roll (away from the hit side) and a small heave
      for (const h of it.hits) {
        const dt = t - h.t; if (dt < 0) break; if (dt > 4 || h.off) continue;
        if (h.lift) { const k = h.amp * Math.exp(-1.3 * dt) * Math.sin(Math.min(dt * 2.6, Math.PI)); _e.set(-k * DEG, 0, 0, 'YXZ'); obj.quaternion.multiply(_q.setFromEuler(_e)); obj.position.y += 0.25 * h.amp * Math.exp(-1.5 * dt) * Math.sin(dt * 5); continue; }
        const k = h.amp * Math.exp(-1.6 * dt) * Math.sin(dt * 9.5);
        _e.set(h.mag ? 0.03 * Math.exp(-1.2 * dt) * Math.sin(Math.min(dt, 1.1) / 1.1 * Math.PI) : 0, 0, -(-h.side) * k * DEG, 'YXZ'); obj.quaternion.multiply(_q.setFromEuler(_e));
        obj.position.y += (h.mag ? 0.9 : 0.12 * h.amp) * Math.exp(-1.4 * dt) * Math.sin(dt * 7);
      }
      if (it.rx && it.rx.length) this._midgetReact(it, t, obj);
      // level of detail, with hysteresis
      let lod = ship.lod;
      if (this._forceLod != null) lod = this._forceLod;
      else if (lod < 0 || cut) lod = pickLodT(dist, fov, e.length, hb);
      else { const finer = pickLodT(dist * 1.08, fov, e.length, hb), coarser = pickLodT(dist * 0.92, fov, e.length, hb); if (finer < lod) lod = finer; else if (coarser > lod) lod = coarser; }
      // a ship outside the view (it can still cast into the frame's shadow map) never needs its hero level: a long lens put
      // 32 heroes into br_first_bomb's first frame of which 7 meshes were on screen
      if (lod === 0 && this._forceLod == null && dist > e.length) { const c = (_v.x * _fwd.x + _v.y * _fwd.y + _v.z * _fwd.z) / dist; if (Math.acos(Math.max(-1, Math.min(1, c))) > halfDiag + Math.asin(Math.min(1, e.length * 0.6 / dist)) + 0.05) lod = 1; }
      lod = Math.max(Math.min(lod, it.minLod), it.heroLod);
      it._want = lod; it._dist = dist; it._px = px; it._p = p; vis.push(it);
      if (lod !== ship.lod && !ship._built[lod]) need.push(it);
    }
    // builds this frame: everything (tool frames) or the biggest ships on screen within the budget (live loop)
    if (need.length > 1 && live) need.sort((a, b) => b._px - a._px);
    for (const it of need) { const cost = it.ship.isReady(it._want) ? READY_COST : it._want === 0 ? 2 : 1; if (builds >= cost) { builds -= cost; st.builds++; it.ship.setLod(it._want); } else st.deferred++; }
    // pass 2: level shown, outfit and damage as functions of t
    for (const it of vis) {
      const e = it.e, ship = it.ship, lod = it._want, dist = it._dist, p = it._p;
      if (lod !== ship.lod) {
        if (ship._built[lod]) ship.setLod(lod);
        else if (ship.lod < 0) ship.setLod(ship._built[1] && lod < 2 ? 1 : 2);   // not built yet: show the coarser level this frame
      }
      st.lods[ship.lod]++;
      // small craft cast no shadow beyond SMALL_SHADOW m (their shadow is a few pixels there; each costs a shadow-pass draw)
      if (e.length < SMALL_SHADOW.length) { const on = dist < SMALL_SHADOW.range; if (it.cast !== on) { it.cast = on; ship.setCastShadow(on); } }
      // anticipation: the nearest ship whose next finer level is not built yet and that is within 1.6 x its switch distance
      if (ship.lod > it.heroLod && !ship._built[ship.lod - 1] && this._forceLod == null) {
        const k = dist / Math.max(1, switchDistance(ship.lod - 1, fov, e.length));
        if (k < warmK) { warmK = k; warm = ship; warmLod = ship.lod - 1; }
      }
      // wreck variants (amount is a function of t; quantised so vertex buffers are rewritten rarely)
      if (it.variants.length) {
        let name = null, amount = 0; for (const v of it.variants) if (t >= v.t) { name = v.name; amount = Math.round(sat((t - v.t) / v.dur) * 24) / 24; }
        const key = name ? `${name}:${amount}` : '';
        if (key !== it.vKey) { it.vKey = key; ship.setVariant(name, amount || (name ? 1 / 24 : 1)); it.dKey = ''; it.flags = null; it.boats = null; it.awn = null; } // setVariant resets part visibility: re-apply soot, flags, boats and awnings
      }
      // soot from the fire history
      if (it.fires.length && !(it.vKey && ship._variantDamage)) {
        const d = []; let key = '';
        for (const f of it.fires) { const b = Math.round(sat(integral(f.keys, t) / 900) * 18) / 18; if (b > 0) { d.push({ burn: Math.min(0.95, b), zone: { z: f.z, half: f.half } }); key += `${b.toFixed(2)},`; } }
        if (key !== it.dKey) { it.dKey = key; ship.setDamage(d.sort((a, b) => b.burn - a.burn).slice(0, 3)); }
      }
      // r7: fire light on the plating while a fire burns (uniforms only; medium and above - the materials ignore it at low)
      if (it.fires.length && this._glowOn && ship.lod < 2) {
        let key = ''; const gl = it._gl || (it._gl = []); gl.length = 0;
        for (const f of it.fires) { const v = Math.round(sat(keyAt(f.keys, t)) * 16) / 16; if (v > 0) { gl.push({ z: f.z, half: f.half * 1.15, y: f.y + 3, intensity: v * GLOW_GAIN }); key += v + ','; } }
        if (key !== it.gKey) { it.gKey = key; ship.setFireGlow(gl.sort((a, b) => b.intensity - a.intensity)); }
      }
      if (it.farId != null) this._farShow(it, ship.lod === 2 && !ship._ownMaterials && !ship._ownGeom[2], ship.object);
      // colours: the ensign and the jack go up at 08:00 on ships in harbour (ships under way fly the ensign)
      if (it.us && ship.lod < 2) { const want = colours || it.rec.mooring.kind === 'underway', key = want ? (t < it.tMove ? 2 : 1) : 0; if (it.flags !== key) { it.flags = key; if (ship.parts.ensign) ship.parts.ensign.setVisible(want); if (ship.parts.jack) ship.parts.jack.setVisible(colours && t < it.tMove); } }   // the jack flies only while moored or at anchor
      // boats lying at the boat booms: only while the ship lies quietly at her berth (they are drawn at the model waterline)
      if (ship.parts.boomboats && ship.lod === 0) { const calm = Math.abs(p.list) < 2.5 && p.sink < 0.6 && t < it.tMove && t < it.partT; if (it.boats !== calm) { it.boats = calm; ship.parts.boomboats.setVisible(calm); } }
      // harbour awnings come down when a ship gets under way (Nevada's sortie), unless a wreck variant has already removed them;
      // r6: and once a ship lists past AWNING_LIST_MAX (Oklahoma rolling over) - a rigid awning would stand up like a white board
      if (ship.parts.awnings && !it.vKey && (it.tMove !== Infinity || it.rolls)) { const up = t < it.tMove && Math.abs(p.list) < AWNING_LIST_MAX; if (it.awn !== up) { it.awn = up; ship.parts.awnings.setVisible(up); } }
      if (it.lines) { const on = t < it.linesT && dist < LINES_RANGE; if (it.lines.visible !== on) it.lines.visible = on; }
      if (it.us && dist < LINES_RANGE * 1.6 && it.partT !== -Infinity) nearLines = true;
    }
    // ahead of time, on frames that built nothing: the levels the next shot needs (director / app.prefetch), else the finer
    // level of the nearest ship the camera is approaching - in slices of PREFETCH_MS, so neither the cut nor the switch frame
    // has to build.  Hidden until shown: what a frame draws never depends on whether this ran (tool frames build what they need).
    st.ahead = 0;
    if (!st.builds && !cut && this._prefetchOn && this._forceLod == null) {
      const q = this._prefetchQueue(app);
      while (q.length && q[0].it.ship._built[q[0].lod]) q.shift();
      if (q.length) {
        // several queue entries per frame while the slice lasts: a sister's level is ready at once and only needs its meshes
        st.ahead = q.length; const t0 = performance.now();
        while (q.length) { const r = q[0]; if (r.it.ship._built[r.lod] || r.it.ship.buildAhead(r.lod, Math.max(0.5, PREFETCH_MS - (performance.now() - t0)))) q.shift(); else break; if (performance.now() - t0 >= PREFETCH_MS) break; }
      }
      else if (warm) { st.ahead = 1; warm.buildAhead(warmLod, PREFETCH_MS); }
    }
    if (this._hull) this._hullFoam(app, t, vis);
    if (this._oilMax) this._oilPatches(app, t);
    if (this._staticLines) this._staticLines.visible = nearLines;
    if (this._buoys) this._buoys.visible = _cam.length() < 30000;
  },

  /** r7: oil slicks on the water (a pure function of t; the nearest OIL.tiers[tier] to the camera) */
  _oilPatches(app, t) {
    const ocean = app.getSystem('ocean'), out = this._oilOut || (this._oilOut = []);
    out.length = 0;
    if (_cam.length() < 40000) for (const o of this._oilSrc) {
      const dt = t - o.t0; if (dt <= 0) continue;
      let x, z; if (o.e) { const p = o.e._pose(t); x = p.p.x; z = p.p.z; } else { x = o.pos[0]; z = o.pos[2]; }
      const radius = Math.min(o.maxR, OIL.r0 + OIL.spread * Math.sqrt(dt));
      out.push({ x, z, radius, strength: o.s * sat(dt / OIL.fade), d: Math.hypot(x - _cam.x, z - _cam.z) - radius });
    }
    if (out.length > this._oilMax) { out.sort((a, b) => a.d - b.d); out.length = this._oilMax; }
    ocean.setOilPatches(out);
    this.stats.oil = out.length;
  },

  /** r7: the hull-contact band of the near ships (pure function of t and the camera; rebuilt every frame like the wakes) */
  _hullFoam(app, t, vis) {
    const D = this._hull, H = HULL_FOAM, ocean = app.getSystem('ocean');
    D.begin(Math.round(_cam.x / 1024) * 1024, Math.round(_cam.z / 1024) * 1024);
    let n = 0;
    for (const it of vis) {
      if (n >= H.maxShips || it._dist > H.range || it._px < H.px) continue;
      const e = it.e, rec = it.rec;
      if (rec.attach || (rec.mooring && rec.mooring.dock) || (rec.y || 0) > 0.5 || !(e.length > 12)) continue;
      const p = it._p;
      if (ocean && ocean.dryLevelAt && ocean.dryLevelAt(p.p.x, p.p.z, t) != null) continue;
      const sea = !!rec.seaway;
      // oil: a wreck on the bottom, a capsized hull, a ship whose fire is burning now
      let fire = 0; for (const f of it.fires) fire = Math.max(fire, keyAt(f.keys, t) || 0);
      const st = e.state(t), wreck = st.afloat === false || st.capsized > 0.5 ? 1 : 0;
      const oily = Math.min(0.9, Math.max(wreck * 0.85, fire * 0.7));
      const w = Math.min(sea ? H.width[1] : H.width[0], 0.04 * e.length + 0.6) * (oily > 0.3 ? 2.2 : 1);
      if (buildHullFoam(D, e, t, { seed: (n * 0.137) % 1, strength: sea ? H.sea : H.harbor, oily, width: w })) n++;
    }
    D.end();
    this.stats.hullFoam = n;
  },

  dispose(app) {
    const fx = app.getSystem('fx'); if (fx && fx.remove) for (const id of this._fxIds || []) fx.remove(id);
    for (const it of this.items) { it.ship.dispose(); if (it.lines) { it.lines.geometry.dispose(); it.lines.removeFromParent(); } }
    if (this._far) { this._far.mesh.removeFromParent(); this._far.mesh.dispose(); this._far = null; }
    if (this.group) this.group.removeFromParent();
    if (this._hull) { this._hull.dispose(); this._hull = null; }
    this.items = []; void app; void keyAt;
  },
};

export default system;
