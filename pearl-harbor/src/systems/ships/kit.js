// Ship construction kit - public entry point.
//
//   import { initShipKit, buildShip, pickLod, registerComponent, LOD } from './kit.js';
//   initShipKit(app);
//   const ship = buildShip(spec, { variant: null });      // -> ShipModel
//   app.world.add(ship.object);  ship.setLod(pickLod(distance));
//
// A spec is plain data (see README.md "Kit"):  { name, key, palette, hull: {...}, parts: [ { kind, part?, ...params } ], regions, variants }.
// Ships with the same spec.key share geometry; every ShipModel owns only a Group, a few Meshes and (if damaged) its materials.
import * as THREE from 'three';
import { Builder, lin } from './kit_geom.js';
import { makeHull } from './kit_hull.js';
import { getShipMaterials, cloneShipMaterials, MAX_BURN_ZONES } from './kit_materials.js';
import { ATLAS } from './kit_textures.js';
import { resolvePalette } from './palette.js';
import { COMPONENTS } from './kit_parts.js';

export const LOD = { HERO: 0, MID: 1, FAR: 2 };
export const LOD_NAMES = ['hero', 'mid', 'far'];
/** switch distances (m) at a 35 degree vertical field of view; pickLod scales them for other lenses. */
export const LOD_DISTANCE = { hero: 480, mid: 2600 };

let _app = null;
/** Bind the kit to the App (shared uniforms for flags / rigging / fog, quality tier for texture size).  Call once before buildShip. */
export function initShipKit(app) { _app = app; getShipMaterials(app); return true; }

/** Register (or replace) a component builder:  fn(ctx, params).  See README for ctx. */
export function registerComponent(kind, fn) { COMPONENTS[kind] = fn; }

/** LOD level for a camera distance.  o: { fov (deg, vertical), bias (>1 keeps detail longer), length (ship length, m) } */
export function pickLod(distance, o = {}) {
  const k = (Math.tan(17.5 * Math.PI / 180) / Math.tan((o.fov || 35) * Math.PI / 360)) * (o.bias || 1) * Math.max(0.5, (o.length || 180) / 180);
  return distance < LOD_DISTANCE.hero * k ? 0 : distance < LOD_DISTANCE.mid * k ? 1 : 2;
}

const classCache = new Map();
/** drop cached class geometry (dev / hot reload). */
export function clearShipCache() { for (const c of classCache.values()) for (const l of c.lods) if (l) for (const k in l.geoms) l.geoms[k].dispose(); classCache.clear(); }

function funnelTop(spec) {
  let y = 0;
  for (const p of spec.parts) if (p.kind === 'funnel') y = Math.max(y, (p.at[1] ?? 0) + p.height);
  return y || 1e9;
}

function getClass(spec) {
  const key = spec.key || spec.name;
  let cls = classCache.get(key);
  if (cls) return cls;
  const pal = resolvePalette(spec.palette || 'us_ms1', spec.paint);
  if (pal.upperFrom == null) pal.upperFrom = spec.paintBreak ?? funnelTop(spec);
  for (const k in pal) if (typeof pal[k] === 'number' && k !== 'upperFrom' && k !== 'lights') pal[k] = lin(pal[k]);
  // far LOD has no textures: the plank tint must become the actual deck colour (research: teak #BBAA88)
  const teak = lin(0xbbaa88), palFar = { ...pal, deckWood: [pal.deckWood[0] * teak[0], pal.deckWood[1] * teak[1], pal.deckWood[2] * teak[2]] };
  cls = { key, spec, pal, palFar, hull: makeHull(spec.hull), lods: [null, null, null], anchors: null, dims: null, partPivot: {}, partNames: null };
  classCache.set(key, cls);
  return cls;
}

/** build a level of a class at once (or finish an incremental build started by stepLod: the result is the same). */
function buildLod(cls, lod) {
  if (cls.lods[lod]) return cls.lods[lod];
  const g = (cls.pending || (cls.pending = [null, null, null]))[lod] || buildLodSteps(cls, lod);
  let r; do r = g.next(); while (!r.done);
  cls.pending[lod] = null;
  return r.value;
}

/** advance an incremental build of a level by roughly `ms` milliseconds (at least one step: the hull, or one spec item).
 *  Steps run the same code in the same order as buildLod, so the geometry is identical; only when it is ready changes. */
function stepLod(cls, lod, ms) {
  if (cls.lods[lod]) return true;
  const pend = cls.pending || (cls.pending = [null, null, null]), g = pend[lod] || (pend[lod] = buildLodSteps(cls, lod)), t0 = performance.now();
  let r; do r = g.next(); while (!r.done && performance.now() - t0 < ms);
  if (r.done) pend[lod] = null;
  return r.done;
}

function* buildLodSteps(cls, lod) {
  if (cls.lods[lod]) return cls.lods[lod];
  const { spec, hull } = cls, pal = lod === 2 ? cls.palFar : cls.pal;
  const b = new Builder(lod); b.atlas = ATLAS;
  const collect = !cls.anchors;
  const anchors = { bow: null, stern: null, bridge: null, funnels: [], turrets: [], aa: [], decks: [], boats: [], catapults: [], mooring: [], masts: [], flags: [], searchlights: [], cranes: [] };
  const walk = { decks: [], obstacles: [] };
  const frags = new Map();
  const ctx = {
    b, lod, spec, hull, pal, anchors, collect,
    /** paint for a vertical surface at height y (Measure 1: light grey above the funnel tops). */
    paint: (y) => (y >= pal.upperFrom ? pal.upper : pal.hull),
    /** record an anchor (only stored on the first build). */
    anchor: (kind, v) => { if (!collect) return; if (Array.isArray(anchors[kind])) anchors[kind].push(v); else anchors[kind] = v; },
    /** something standing on a deck: blocks crew placement.  r: { xMin, xMax, zMin, zMax, y0, y1 } */
    obstacle: (r) => { if (collect) walk.obstacles.push(r); },
    /** a walkable flat deck area (superstructure tops, platforms). */
    deck: (r) => { if (collect) walk.decks.push(r); },
    /** build-once fragment cache for repeated items (per LOD build). */
    frag: (key, fn) => { let f = frags.get(key); if (!f) { f = b.capture(fn); frags.set(key, f); } return f; },
    /** y of the main deck at model z. */
    deckY: (z) => hull.deckY(z),
    /** resolve a spec position: null / undefined y -> main-deck height at that z. */
    pos: (at) => [at[0], at[1] == null ? hull.deckY(at[2]) : at[1], at[2]],
  };
  if (hull.buildSteps) { for (const _ of hull.buildSteps(b, pal)) yield; } else hull.build(b, pal);
  if (spec.hull.portholes) hull.portholes(b, pal, spec.hull.portholes);
  yield;
  for (const item of spec.parts) {
    if (!item) continue;
    if (item.lod != null && lod > item.lod) continue;           // item.lod = coarsest LOD the item appears in
    const fn = typeof item.kind === 'function' ? item.kind : COMPONENTS[item.kind];
    if (!fn) throw new Error(`ship kit: unknown component kind "${item.kind}" in ${spec.name}`);
    if (item.part) b.part(item.part, () => fn(ctx, item), item.pivot || (item.at ? ctx.pos(item.at) : null)); else fn(ctx, item);
    yield;
  }
  const geoms = b.geometries();
  // bounds
  const R = Math.hypot(hull.length / 2 + 2, 45);
  for (const k in geoms) { geoms[k].boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 8, 0), R); geoms[k].boundingBox = new THREE.Box3(new THREE.Vector3(-hull.halfBeam - 12, -hull.draught - 1, -hull.length / 2 - 4), new THREE.Vector3(hull.halfBeam + 12, 60, hull.length / 2 + 4)); }
  let tris = 0; for (const k in geoms) tris += geoms[k].userData.triangles;
  const data = (cls.lods[lod] = { geoms, triangles: tris, calls: Object.keys(geoms).length, partRanges: null, regionLists: {} });
  if (collect) {
    let top = 0; for (const k in geoms) { const p = geoms[k].attributes.position.array; for (let i = 1; i < p.length; i += 3) if (p[i] > top) top = p[i]; }
    anchors.bow = anchors.bow || [0, hull.deckY(hull.zBow + 2), hull.zBow + 2];
    anchors.stern = anchors.stern || [0, hull.deckY(hull.zStern - 2), hull.zStern - 2];
    if (!anchors.bridge) anchors.bridge = [0, hull.deckY(-hull.length * 0.15) + 10, -hull.length * 0.15];
    anchors.decks = computeWalkable(hull, walk);
    if (!anchors.mooring.length) {
      for (const [f, st] of [[0.04, 'bow'], [0.2, 'fwd'], [0.8, 'aft'], [0.965, 'stern']]) {
        const z = hull.zBow + hull.length * f;
        for (const s of [1, -1]) anchors.mooring.push({ pos: [s * Math.max(0.3, hull.deckEdge(z) - 0.3), hull.deckY(z) + 0.15, z], side: s > 0 ? 'starboard' : 'port', station: st });
      }
    }
    cls.anchors = anchors;
    cls.dims = { length: hull.length, beam: hull.halfBeam * 2, draught: hull.draught, freeboard: hull.deckY(0), mastHeight: top };
  }
  cls.partNames = cls.partNames || b.partNames.slice();
  for (const n of b.partNames) if (!(n in cls.partPivot)) cls.partPivot[n] = b.partPivot[n] || null;
  // part ranges (runs of equal part id per bucket); ids are remapped to names because every LOD build numbers parts itself
  const ranges = {};
  for (const k in geoms) {
    const pa = geoms[k].userData.part; let s = 0;
    for (let i = 1; i <= pa.length; i++) if (i === pa.length || pa[i] !== pa[s]) { const name = b.partNames[pa[s]]; if (name) (ranges[name] = ranges[name] || []).push([k, s, i]); s = i; }
  }
  data.partRanges = ranges;
  return data;
}

// ---- walkable deck rectangles ---------------------------------------------------------------------------
function computeWalkable(hull, walk) {
  const out = [], CELL = 2;
  const blocked = (x, z, y) => { for (const o of walk.obstacles) if (x > o.xMin - 0.7 && x < o.xMax + 0.7 && z > o.zMin - 0.7 && z < o.zMax + 0.7 && y >= o.y0 - 0.4 && y < o.y1 - 0.2) return true; return false; };
  const region = (xMin, xMax, zMin, zMax, yAt, inside, maxLen) => {
    const nx = Math.floor((xMax - xMin) / CELL), nz = Math.floor((zMax - zMin) / CELL); if (nx < 1 || nz < 1) return;
    const free = new Uint8Array(nx * nz);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = xMin + (i + 0.5) * CELL, z = zMin + (j + 0.5) * CELL; if (inside(x, z) && !blocked(x, z, yAt(z))) free[j * nx + i] = 1; }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      if (!free[j * nx + i]) continue;
      let w = 1; while (i + w < nx && free[j * nx + i + w]) w++;
      let d = 1;
      outer: while (j + d < nz && d * CELL < maxLen) { for (let k = 0; k < w; k++) if (!free[(j + d) * nx + i + k]) break outer; d++; }
      for (let dj = 0; dj < d; dj++) for (let k = 0; k < w; k++) free[(j + dj) * nx + i + k] = 0;
      if (w * d * CELL * CELL >= 12) { const z0 = zMin + j * CELL, z1 = z0 + d * CELL; out.push({ y: +yAt((z0 + z1) / 2).toFixed(2), xMin: +(xMin + i * CELL).toFixed(2), xMax: +(xMin + (i + w) * CELL).toFixed(2), zMin: +z0.toFixed(2), zMax: +z1.toFixed(2) }); }
    }
  };
  const hb = hull.halfBeam;
  region(-hb, hb, hull.zBow, hull.zStern, (z) => hull.deckY(z), (x, z) => Math.abs(x) < hull.deckEdge(z) - 1.2 && Math.abs(hull.deckY(z - 1) - hull.deckY(z + 1)) < 0.5, 12);
  for (const d of walk.decks) region(d.xMin + 0.6, d.xMax - 0.6, d.zMin + 0.6, d.zMax - 0.6, () => d.y, d.inside || (() => true), 40);
  return out;
}

// ---- runtime model ----------------------------------------------------------------------------------------
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _piv = new THREE.Matrix4(), _n3 = new THREE.Matrix3();

class PartHandle {
  constructor(ship, name, pivot) { this.ship = ship; this.name = name; this._hasPivot = !!pivot; this.pivot = pivot || [0, 0, 0]; this.visible = true; this.position = [0, 0, 0]; this.rotation = [0, 0, 0]; this._active = false; }
  /** hide / show the part (hidden parts collapse to a point: no draw-call change). */
  setVisible(v) { v = !!v; if (v !== this.visible) { this.visible = v; this.ship._partsChanged(); } return this; }
  /** move the part: position [dx, dy, dz] m, rotation [pitch, yaw, roll] degrees about the pivot (model axes X, Y, Z). */
  setTransform(position = [0, 0, 0], rotation = [0, 0, 0], pivot = null) {
    this.position = position; this.rotation = rotation; if (pivot) this.pivot = pivot; this.ship._partsChanged(); return this;
  }
  reset() { this.visible = true; this.position = [0, 0, 0]; this.rotation = [0, 0, 0]; this.ship._partsChanged(); return this; }
  get identity() { const p = this.position, r = this.rotation; return this.visible && !p[0] && !p[1] && !p[2] && !r[0] && !r[1] && !r[2]; }
  matrix(out) {
    const r = this.rotation, p = this.position, c = this.pivot;
    _e.set(r[0] * Math.PI / 180, r[1] * Math.PI / 180, r[2] * Math.PI / 180, 'YXZ'); _q.setFromEuler(_e);
    out.compose(_p.set(c[0] + p[0], c[1] + p[1], c[2] + p[2]), _q, _s.set(1, 1, 1));
    return out.multiply(_piv.makeTranslation(-c[0], -c[1], -c[2]));
  }
}

export class ShipModel {
  constructor(cls, options) {
    this.cls = cls; this.spec = cls.spec; this.name = options.name || cls.spec.name;
    this.object = new THREE.Group(); this.object.name = this.name;
    this.lods = LOD_NAMES.map((n) => { const g = new THREE.Group(); g.name = n; g.visible = false; this.object.add(g); return g; });
    this.lods.hero = this.lods[0]; this.lods.mid = this.lods[1]; this.lods.far = this.lods[2];
    this.materials = getShipMaterials(_app);
    this._ownMaterials = false; this._ownGeom = [null, null, null]; this._built = [false, false, false];
    this.castShadow = options.castShadow !== false; this._castOn = true;
    this.lod = -1; this.variant = null; this.damage = [];
    buildLod(cls, 2);
    this.anchors = cls.anchors; this.dims = cls.dims;
    this.parts = {};
    const names = new Set([...cls.partNames.filter(Boolean), ...Object.keys(cls.spec.regions || {})]);
    // parts that only exist in the finer LODs (flags, aircraft, ...) get their handles now, so callers can hide them before any LOD is built
    for (const it of cls.spec.parts) { for (const k of ['part', 'flagPart', 'planePart']) if (it[k]) names.add(it[k]); if (it.kind === 'catapult' && it.plane) names.add(it.planePart || 'aircraft'); if (it.kind === 'boom' && it.boats) names.add(it.boatsPart || 'boomboats'); }
    for (const n of names) this.parts[n] = new PartHandle(this, n, (cls.spec.regions && cls.spec.regions[n] && cls.spec.regions[n].pivot) || cls.partPivot[n]);
    this.setLod(options.lod ?? 2);
    if (options.prebuild) this.prebuild(options.prebuild === true ? [0, 1, 2] : options.prebuild);
    if (options.variant) this.setVariant(options.variant, 1);
  }

  /** build LOD geometry ahead of time (otherwise a level is generated the first time it is shown). */
  prebuild(levels = [0, 1, 2]) { for (const l of levels) this._ensure(l); return this; }
  /** build a level ahead of time in slices of about `ms` milliseconds per call (true once it is ready; it stays hidden until setLod).
   *  Sister ships share the class build, so one call can make several ships ready. */
  buildAhead(level, ms = 4) { if (this._built[level]) return true; if (!stepLod(this.cls, level, ms)) return false; this._ensure(level); return true; }
  /** true when the class geometry of a level exists (this ship then only needs its meshes, which is cheap). */
  isReady(level) { return this._built[level] || !!this.cls.lods[level]; }

  _ensure(level) {
    if (this._built[level]) return;
    const data = buildLod(this.cls, level), g = this.lods[level];
    for (const k in data.geoms) {
      const geo = data.geoms[k];
      const mesh = k === 'lines' ? new THREE.LineSegments(geo, this.materials.lines) : new THREE.Mesh(geo, this.materials[k]);
      mesh.name = k;
      // shadow casters: every surface of the hero level; at mid only the plating (the steel hull and upperworks give the
      // silhouette - planked tops lie inside it and the cut-out rails and decals are too fine to show at mid distance)
      if (k !== 'lines') { mesh.castShadow = this.castShadow && this._castOn && (level === 0 || (level === 1 && k === 'steel')); mesh.receiveShadow = true; }
      g.add(mesh);
    }
    for (const n in data.partRanges) { if (!this.parts[n]) this.parts[n] = new PartHandle(this, n, this.cls.partPivot[n]); else if (!this.parts[n]._hasPivot && this.cls.partPivot[n]) { this.parts[n].pivot = this.cls.partPivot[n]; this.parts[n]._hasPivot = true; } }
    this._built[level] = true;
    if (this._partsActive) this._applyParts(level);
  }

  /** switch shadow casting of the built levels on / off at run time (e.g. small craft far from the camera); cheap, call on change. */
  setCastShadow(on) {
    on = !!on; if (on === this._castOn) return this; this._castOn = on;
    for (let l = 0; l < 2; l++) for (const m of this.lods[l].children) if (m.name !== 'lines') m.castShadow = this.castShadow && on && (l === 0 || m.name === 'steel');
    return this;
  }

  /** show one LOD: 0 hero, 1 mid, 2 far (or 'hero' | 'mid' | 'far'); -1 hides the ship. */
  setLod(level) {
    if (typeof level === 'string') level = LOD_NAMES.indexOf(level);
    if (level === this.lod) return this;
    if (level >= 0) this._ensure(level);
    for (let i = 0; i < 3; i++) this.lods[i].visible = i === level;
    this.lod = level;
    return this;
  }
  /** choose the LOD from a camera distance (see pickLod). */
  setLodForDistance(distance, o = {}) { return this.setLod(pickLod(distance, { length: this.dims.length, ...o })); }

  /**
   * Soot / scorch darkening.  d: { burn: 0..1, zone } or an array of up to 3 of them.
   * zone: 'all' | 'fwd' | 'mid' | 'aft' | [zMin, zMax] (model metres) | { z, half }.   burn 0 clears.
   */
  setDamage(d) {
    const list = (Array.isArray(d) ? d : [d]).filter((x) => x && x.burn > 0).slice(0, MAX_BURN_ZONES);
    this.damage = list;
    if (!list.length && !this._ownMaterials) return this;
    if (!this._ownMaterials) {
      this.materials = cloneShipMaterials(); this._ownMaterials = true;
      for (const g of this.lods) for (const m of g.children) if (this.materials[m.name] && m.name !== 'lines') m.material = this.materials[m.name];
    }
    const L = this.dims.length, u = this.materials.burn.value;
    for (let i = 0; i < MAX_BURN_ZONES; i++) {
      const x = list[i];
      if (!x) { u[i].set(0, 1, 0, 0); continue; }
      let z0, z1; const zn = x.zone ?? 'all';
      if (zn === 'all') { z0 = -L; z1 = L; } else if (zn === 'fwd') { z0 = -L / 2; z1 = -L * 0.12; } else if (zn === 'mid') { z0 = -L * 0.2; z1 = L * 0.2; } else if (zn === 'aft') { z0 = L * 0.12; z1 = L / 2; }
      else if (Array.isArray(zn)) { z0 = zn[0]; z1 = zn[1]; } else { z0 = zn.z - zn.half; z1 = zn.z + zn.half; }
      u[i].set((z0 + z1) / 2, Math.abs(z1 - z0) / 2, Math.min(1, x.burn), 0);
    }
    return this;
  }

  /**
   * r7: fire light on the ship's plating (medium and above; nothing at low): up to MAX_BURN_ZONES zones
   * [{ z, half, y (top of the flames, model m), intensity 0..1 }].  Uniform writes only (no buffers); an empty list clears.
   * The first non-empty call gives the ship private materials (same programs), like setDamage.
   */
  setFireGlow(list) {
    list = (list || []).filter((x) => x && x.intensity > 0.01).slice(0, MAX_BURN_ZONES);
    if (!list.length && !this._ownMaterials) return this;
    if (!this._ownMaterials) {
      this.materials = cloneShipMaterials(); this._ownMaterials = true;
      for (const g of this.lods) for (const m of g.children) if (this.materials[m.name] && m.name !== 'lines') m.material = this.materials[m.name];
    }
    const u = this.materials.glow && this.materials.glow.value; if (!u) return this;
    for (let i = 0; i < MAX_BURN_ZONES; i++) { const x = list[i]; if (x) u[i].set(x.z, Math.max(1, x.half), Math.min(1, x.intensity), x.y); else u[i].set(0, 1, 0, 0); }
    return this;
  }

  /** apply a named variant from spec.variants (amount 0..1 blends the part transforms: collapse animation as f(t)). null = intact. */
  setVariant(name, amount = 1) {
    const v = name ? (this.spec.variants || {})[name] : null;
    if (name && !v) throw new Error(`${this.name}: unknown variant ${name}`);
    if (name === this.variant && amount === this._variantAmount) return this;
    this.variant = name; this._variantAmount = amount;
    this._partsBatch = true;
    for (const n in this.parts) { const p = this.parts[n]; p.visible = true; p.position = [0, 0, 0]; p.rotation = [0, 0, 0]; }
    if (this._variantDamage && !(v && v.damage)) { this.setDamage([]); this._variantDamage = false; }
    if (v) {
      for (const n in (v.parts || {})) {
        const p = this.parts[n], t = v.parts[n]; if (!p) continue;
        if (t.visible === false && amount >= (t.at ?? 0.5)) p.visible = false;
        const k = Math.max(0, Math.min(1, t.from != null ? (amount - t.from) / (1 - t.from) : amount));
        if (t.position) p.position = t.position.map((x) => x * k);
        if (t.rotation) p.rotation = t.rotation.map((x) => x * k);
        if (t.pivot) p.pivot = t.pivot;
      }
      if (v.damage) { this.setDamage(v.damage.map((x) => ({ ...x, burn: x.burn * amount }))); this._variantDamage = true; }
    }
    this._partsBatch = false; this._partsChanged();
    return this;
  }

  _partsChanged() {
    if (this._partsBatch) return;
    this._partsActive = Object.values(this.parts).some((p) => !p.identity);
    for (let l = 0; l < 3; l++) if (this._built[l] && (this._partsActive || this._ownGeom[l])) this._applyParts(l);
  }

  /** does any moved / hidden part (or region) touch the geometry of this level? */
  _levelAffected(level) {
    const data = this.cls.lods[level], regions = this.spec.regions || {};
    for (const n in this.parts) { const p = this.parts[n]; if (p.identity) continue; if (regions[n] || (data.partRanges[n] && data.partRanges[n].length)) return true; }
    return false;
  }

  _applyParts(level) {
    const data = this.cls.lods[level], group = this.lods[level];
    // a level no active part touches draws the shared class geometry (e.g. the far level while only the flags are struck:
    // it has no flags) - private buffers only where something actually moves, and given back when everything is reset
    if (!this._levelAffected(level)) {
      const own = this._ownGeom[level];
      if (own) { for (const mesh of group.children) if (data.geoms[mesh.name]) mesh.geometry = data.geoms[mesh.name]; for (const k in own) own[k].dispose(); this._ownGeom[level] = null; }
      return;
    }
    // copy-on-write: this ship gets its own position / normal buffers for the level
    if (!this._ownGeom[level]) {
      const own = {};
      for (const mesh of group.children) {
        const src = data.geoms[mesh.name], g = new THREE.BufferGeometry();
        for (const a in src.attributes) g.setAttribute(a, (a === 'position' || a === 'normal') ? src.attributes[a].clone() : src.attributes[a]);
        g.setIndex(src.index); g.boundingSphere = src.boundingSphere.clone(); g.boundingSphere.radius *= 1.3; g.boundingBox = src.boundingBox; g.userData = src.userData;
        mesh.geometry = g; own[mesh.name] = g;
      }
      this._ownGeom[level] = own;
    }
    const own = this._ownGeom[level];
    for (const k in own) { own[k].attributes.position.array.set(data.geoms[k].attributes.position.array); if (own[k].attributes.normal) own[k].attributes.normal.array.set(data.geoms[k].attributes.normal.array); }
    const xform = (k, i, hide, piv) => {
      const g = own[k], pos = g.attributes.position.array, nr = g.attributes.normal ? g.attributes.normal.array : null, j = i * 3;
      if (hide) { pos[j] = piv[0]; pos[j + 1] = Math.min(piv[1], -2); pos[j + 2] = piv[2]; return; }
      _p.set(pos[j], pos[j + 1], pos[j + 2]).applyMatrix4(_m); pos[j] = _p.x; pos[j + 1] = _p.y; pos[j + 2] = _p.z;
      if (nr) { _p.set(nr[j], nr[j + 1], nr[j + 2]).applyMatrix3(_n3); nr[j] = _p.x; nr[j + 1] = _p.y; nr[j + 2] = _p.z; }
    };
    const regions = this.spec.regions || {};
    // explicit parts first, then region parts (a region moves everything inside it, including already-moved parts)
    for (const pass of [0, 1]) for (const n in this.parts) {
      const p = this.parts[n], isRegion = !!regions[n];
      if ((pass === 1) !== isRegion || p.identity) continue;
      p.matrix(_m); _n3.setFromMatrix4(_m);
      if (!isRegion) { for (const [k, s, e] of (data.partRanges[n] || [])) if (own[k]) for (let i = s; i < e; i++) xform(k, i, !p.visible, p.pivot); }
      else {
        let lists = data.regionLists[n];
        if (!lists) {
          lists = data.regionLists[n] = {}; const r = regions[n];
          for (const k in data.geoms) { const src = data.geoms[k].attributes.position.array, arr = []; for (let i = 0; i < src.length / 3; i++) { const x = src[i * 3], y = src[i * 3 + 1], z = src[i * 3 + 2]; if ((r.zMax == null || z <= r.zMax) && (r.zMin == null || z >= r.zMin) && (r.yMin == null || y >= r.yMin) && (r.yMax == null || y <= r.yMax) && (r.xMin == null || x >= r.xMin) && (r.xMax == null || x <= r.xMax)) arr.push(i); } lists[k] = arr; }
        }
        for (const k in lists) if (own[k]) for (const i of lists[k]) xform(k, i, !p.visible, p.pivot);
      }
    }
    for (const k in own) { own[k].attributes.position.needsUpdate = true; if (own[k].attributes.normal) own[k].attributes.normal.needsUpdate = true; }
  }

  /** triangles / draw calls of a level (builds it if needed). */
  stats(level) { const d = buildLod(this.cls, level); return { triangles: d.triangles, calls: d.calls }; }

  dispose() {
    for (const o of this._ownGeom) if (o) for (const k in o) o[k].dispose();
    if (this._ownMaterials) for (const k of ['steel', 'deck', 'detail', 'cloth', 'far']) this.materials[k].dispose();
    this.object.removeFromParent();
  }
}

/**
 * Build (or clone from the class cache) a ship.
 * options: { name, lod (initial level, default 2), prebuild: true | [levels], variant, castShadow }
 */
export function buildShip(spec, options = {}) {
  return new ShipModel(getClass(spec), options);
}

export { Builder, plan, lin, mixc, shade, interp, spline, DEG, FT, IN, V, STEEL_TILE, DECK_TILE } from './kit_geom.js';
export { makeHull } from './kit_hull.js';
export { PAINT, PALETTES, resolvePalette } from './palette.js';
export { COMPONENTS, GUNS, makeHawsers } from './kit_parts.js';
export { getShipMaterials, setShipLights } from './kit_materials.js';
export { ATLAS, CLOTH } from './kit_textures.js';
