// Instanced aircraft renderer + standalone hero builder.
//
//   const r = new AircraftRenderer(app, { capacityPerType: 96 });
//   each frame:  r.begin();  r.add({ type, position, quaternion, variant, load, gear, prop, wreck, ... }) ...;  r.end(app.camera);
//   const zero = buildAircraft('a6m', { app, variant: { carrier: 'akagi', number: 155, leader: 3 }, gear: 1, prop: 0 });
//
// One InstancedMesh per (type, level of detail), one for all spinning propeller discs and one for all far specks.
// Everything drawn is a pure function of what was add()ed this frame (plus app.time.sim for slow propellers).
// See README.md for the full API.
import * as THREE from 'three';
import { hashString } from '../../core/math.js';
import { VIS, visBit, PART } from './planekit.js';
import { TYPE_MODULES, resolveType, buildType } from './types/index.js';
import { makeTypeMaterials, makePropDiscMaterial, makeSpeckMaterial, packMarks, sharedUniforms } from './planekit_shader.js';
import { packGlyphs } from './planekit_atlas.js';
import { SCHEMES, SCHEME_INDEX, CARRIERS, IJN_NUMBER_BLOCK, MC, propDiscColors } from './palette.js';

const DEG = Math.PI / 180;

// ---------------------------------------------------------------------------------------------------------------
// Type metadata
// ---------------------------------------------------------------------------------------------------------------
const typeRT = new Map();   // id -> shared (renderer independent) runtime info
function typeShared(id) {
  let t = typeRT.get(id);
  if (t) return t;
  const meta = TYPE_MODULES[id].meta;
  const far = buildType(id, 0);
  const ground = far.ground || far.beach || { y: -far.bellyY, pitch: 0 };
  const th = ground.pitch * DEG;
  const drop = Math.max(0, ground.y + far.bellyY * Math.cos(th));
  t = {
    id, meta, ground, beach: far.beach, props: far.props, radius: Math.hypot(meta.span, meta.length) * 0.55,
    info: { marks: meta.marks || [], ground, panel: meta.panel, wreck: { drop, rootX: meta.wreck?.rootX ?? 0.6, zA: meta.wreck?.zA ?? -1, zB: meta.wreck?.zB ?? 2, halfSpan: meta.span / 2, halfTrack: (meta.gearTrack || meta.span * 0.25) / 2 } },
    mats: null,
  };
  typeRT.set(id, t);
  return t;
}
/** r7: strength of the exhaust staining on single-engine types (0 = off). */
export const EXHAUST_STAIN = 0.8;
function typeMaterials(app, id) {
  const t = typeShared(id);
  if (!t.mats && t.meta.engines === 1 && !t.info.exh) {
    // r7: exhaust staining of single-engine types from the first stub the hero model records (planekit_shader uExh)
    const ex = (buildType(id, 2).anchors.exhausts || []).find((e) => Math.abs(e[0]) > 0.05);
    if (ex) t.info.exh = [Math.abs(ex[0]), ex[1], ex[2], EXHAUST_STAIN];
  }
  if (!t.mats) t.mats = makeTypeMaterials(app, buildType(id, 0), t.info);     // the joint table is identical at every level of detail
  return t.mats;
}

/**
 * Static facts about every type:  { name, side, span, length, height, cruiseKn, maxKn, crew, gearTrack, propDiameter, engines,
 *   schemes[], loads[], fixedGear, floatplane,
 *   ground: { y, pitch }  resting attitude on its wheels (y = height of the model origin above the ground, pitch deg nose-up),
 *   water:  { y, pitch }  floating attitude (seaplanes),
 *   anchors: { engines[], cockpit, wingTanks[], guns[], exhausts[], loadStations{} }  model-space points (lazy getter) }
 */
export const AIRCRAFT_TYPES = {};
for (const id of Object.keys(TYPE_MODULES)) {
  const m = TYPE_MODULES[id].meta;
  const e = {
    id, name: m.name, side: m.side, span: m.span, length: m.length, height: m.height, cruiseKn: m.cruiseKn, maxKn: m.maxKn, crew: m.crew,
    gearTrack: m.gearTrack, propDiameter: m.propDiameter, engines: m.engines, schemes: m.schemes.slice(), loads: Object.keys(m.loads || {}),
    fixedGear: !!m.fixedGear, floatplane: !!m.floatplane, water: m.water || null,
  };
  Object.defineProperty(e, 'ground', { enumerable: true, get: () => typeShared(id).ground });
  Object.defineProperty(e, 'anchors', { enumerable: true, get: () => buildType(id, 2).anchors });
  Object.defineProperty(e, 'triangles', { enumerable: false, get: () => [buildType(id, 0).triangles, buildType(id, 1).triangles, buildType(id, 2).triangles] });
  AIRCRAFT_TYPES[id] = e;
}
export { resolveType };

// ---------------------------------------------------------------------------------------------------------------
// Variants -> per-instance marking parameters
// ---------------------------------------------------------------------------------------------------------------
const LEADER = { hikotaicho: 3, buntaicho: 2, shotaicho: 1 };
/**
 * Resolve a variant { unit | carrier, number | tail | code, leader, scheme, seed, ring } for a type into instance parameters.
 * The result is cached on the variant object (variant.__ac); delete that property after changing a variant in place.
 */
export function resolveVariant(typeId, variant) {
  const v = variant || {};
  const meta = TYPE_MODULES[typeId].meta;
  let scheme = v.scheme && SCHEME_INDEX[v.scheme] != null ? v.scheme : null;
  let code1 = '', code2 = '', marks;
  const unit = String(v.carrier || v.unit || '').toLowerCase();
  const rawNum = v.number ?? v.tail ?? '';
  if (meta.nat === 'jp') {
    const C = CARRIERS[unit] || CARRIERS.akagi;
    let leader = typeof v.leader === 'string' ? (LEADER[v.leader] || 1) : (v.leader === true ? 1 : (v.leader | 0));
    if (typeof v.code === 'string') code1 = v.code;
    else if (typeof rawNum === 'string' && /[A-Z]/i.test(rawNum)) code1 = rawNum.toUpperCase();
    else if (rawNum !== '') { const n = +rawNum; code1 = C.prefix + String(n < 100 ? IJN_NUMBER_BLOCK[typeId] + n : n).padStart(3, '0'); }
    else code1 = C.prefix + String(IJN_NUMBER_BLOCK[typeId] + 1 + (hashString(unit + typeId + (v.seed ?? 0)) % 27)).padStart(3, '0');
    if (!scheme) {
      scheme = meta.schemes[0];
      // B5N2: 2nd Carrier Division aircraft are usually reconstructed with brown blotches [env]
      if (typeId === 'b5n' && (unit === 'soryu' || unit === 'hiryu')) scheme = 'ijn_green_brown';
    }
    const dark = scheme.startsWith('ijn_green');
    const redTail = scheme.endsWith('redtail');
    marks = packMarks({
      nat: 1, bands: C.bands, bandColor: C.band, stripes: Math.min(leader, 3),
      stripeColor: dark || redTail ? MC.yellow : C.stripe, codeColor: redTail ? MC.white : MC.red, ring: !!v.ring,
      edge: C.band === MC.white && !dark,        // white bands / stripes on grey aircraft carry a thin red edging [env]
    });
  } else if (meta.nat === 'army') {
    if (!scheme) scheme = meta.schemes[0];
    const metal = scheme === 'army_metal';
    code1 = rawNum !== '' ? String(rawNum).toUpperCase() : '';
    code2 = (v.unit ? String(v.unit) : (meta.defaultUnit || '')).toUpperCase();
    marks = packMarks({ nat: 2, codeColor: metal ? MC.black : MC.usYellow, rudder: metal, noFuseRoundel: metal });
  } else if (meta.nat === 'navy') {
    if (!scheme) scheme = meta.schemes[0];
    code1 = typeof v.code === 'string' ? v.code.toUpperCase() : (rawNum !== '' ? navyCode(String(v.unit || meta.defaultUnit || '').toUpperCase(), String(rawNum)) : '');
    marks = packMarks({ nat: 2, codeColor: scheme === 'navy_bluegray' ? MC.usWhite : MC.black });
  } else {
    if (!scheme) scheme = meta.schemes[0];
    marks = packMarks({ nat: 0 });
  }
  const seedKey = v.seed != null ? String(v.seed) : `${typeId}|${unit}|${code1}|${code2}`;
  const seed = (hashString(seedKey) % 9973) / 9973;
  const disc = propDiscColors(scheme);
  const up = new THREE.Color(SCHEMES[scheme].parts[PART.FUSE][0]);
  const r = {
    row: SCHEME_INDEX[scheme], scheme, seed, code: code1, code2,
    c1a: packGlyphs(code1.slice(0, 4)), c1b: packGlyphs(code1.slice(4, 8)), c2: packGlyphs(code2.slice(0, 4)), marks,
    disc: new THREE.Color(disc[0]), tip: new THREE.Color(disc[1]), speck: up.multiplyScalar(0.8), back: scheme.startsWith('ijn') ? 0.5 : 0,
  };
  if (variant) Object.defineProperty(variant, '__ac', { value: r, enumerable: false, configurable: true, writable: true });
  return r;
}
/**
 * Side code of a US Navy / Marine aircraft, at most eight glyphs: squadron-type-number.
 *   '6-S' + 4 -> '6-S-4', '14-P' + 1 -> '14-P-1';  Marine squadrons given by number only ('232') take the mission
 *   letters of their designation (VMSB-232 -> '232-MB-4'; two-digit numbers drop the first hyphen to fit).
 */
const MARINE = { 211: 'MF', 221: 'MF', 231: 'MB', 232: 'MB', 252: 'MJ' };
export function navyCode(unit, num) {
  if (!unit) return num;
  let c;
  const m = /^(\d+)([A-Z]{1,2})$/.exec(unit);                 // '21P' -> '21-P-n'
  if (m) c = `${m[1]}-${m[2]}-${num}`;
  else if (/^\d+-[A-Z]+$/.test(unit)) c = `${unit}-${num}`;
  else if (/^\d+$/.test(unit) && MARINE[unit]) { c = `${unit}-${MARINE[unit]}-${num}`; if (c.length > 8) c = `${unit}${MARINE[unit]}-${num}`; }
  else c = /[-]$/.test(unit) ? unit + num : `${unit}-${num}`;
  return c.length > 8 ? c.replace(/-/g, '').slice(0, 8) : c;
}
const DEFAULT_VARIANTS = new Map();
function variantOf(typeId, variant) {
  if (variant) return variant.__ac || resolveVariant(typeId, variant);
  let d = DEFAULT_VARIANTS.get(typeId);
  if (!d) DEFAULT_VARIANTS.set(typeId, (d = resolveVariant(typeId, null)));
  return d;
}

/** Visibility bit mask for a load description: string | string[] | { station: bool } | null. */
function loadMask(meta, load) {
  if (!load) return 0;
  const L = meta.loads || {};
  if (typeof load === 'string') return visBit(L[load] | 0) | (meta.loadAlso?.[load] ? visBit(L[meta.loadAlso[load]] | 0) : 0);
  let m = 0;
  if (Array.isArray(load)) { for (const l of load) m |= visBit(L[l] | 0); return m; }
  for (const l in load) if (load[l]) m |= visBit(L[l] | 0);
  return m;
}

function visMaskFor(meta, o, far) {
  const wreck = o.wreck | 0;
  const gear = o.gear ?? 0;
  let m = loadMask(meta, o.load);
  if (wreck !== 1 && (meta.fixedGear || gear > (far ? 0.5 : 0.02))) m |= visBit(VIS.GEAR);
  if ((o.prop ?? 0) < 0.3) m |= visBit(VIS.BLADES);
  if (o.crew ?? ((o.prop ?? 0) > 0 && !wreck)) m |= visBit(VIS.CREW);
  if (o.beach) m |= visBit(VIS.BEACH);
  return m;
}

function shallowGeometry(src) {
  const g = new THREE.BufferGeometry();
  for (const n of ['position', 'normal', 'aA', 'aB']) g.setAttribute(n, src.getAttribute(n));
  g.setIndex(src.index);
  g.boundingSphere = src.boundingSphere.clone();
  return g;
}
const INST = ['iA', 'iB', 'iC', 'iD'];

// ---------------------------------------------------------------------------------------------------------------
// The renderer
// ---------------------------------------------------------------------------------------------------------------
export class AircraftRenderer {
  /**
   * @param app
   * @param {object} o
   * @param {number|object} o.capacityPerType  instances per type (number, or { a6m: 80, b5n: 150, default: 32 })
   * @param {number} o.heroCapacity            max hero-LOD instances per type (default 24)
   * @param {'near'|'all'|false} o.shadows     which levels of detail cast shadows (default 'near' = hero + mid)
   * @param {number} o.maxDrawCalls            draw-call budget of the main pass (default 40); levels of detail are merged to keep it
   * @param {string[]} o.types                 types to prepare at construction (default: built lazily on first add)
   */
  constructor(app, { capacityPerType = 64, heroCapacity = 24, shadows = 'near', maxDrawCalls = 40, types = null, maxAircraft = 1024 } = {}) {
    this.app = app;
    this.capacity = capacityPerType;
    this.heroCapacity = heroCapacity;
    this.shadows = shadows;
    this.maxDrawCalls = maxDrawCalls;
    this.root = new THREE.Group();
    this.root.name = 'aircraft';
    app.world.add(this.root);
    this.types = new Map();
    // LOD thresholds in pixels of projected wing span, scaled by quality
    const q = { low: 1.5, medium: 1.2, high: 1.0, ultra: 0.8 }[app.quality.tier] ?? 1;
    this.lodPx = { hero: 150 * q, mid: 34 * q, far: 5, cull: 0.2 };
    // per-frame list (structure of arrays)
    this.max = maxAircraft;
    this.n = 0;
    this._type = new Array(maxAircraft);
    this._var = new Array(maxAircraft);
    this._pos = new Float64Array(maxAircraft * 3);
    this._quat = new Float32Array(maxAircraft * 4);
    this._st = new Float32Array(maxAircraft * 12);   // gear flap brake canopy hook prop wreck visNear visFar aux alpha _
    this._lod = new Int8Array(maxAircraft);
    this._px = new Float32Array(maxAircraft);
    this._maxl = new Int8Array(maxAircraft);         // finest level allowed per instance (o.maxDetail: 2 hero, 1 mid, 0 far)
    // propeller discs
    const discCap = Math.max(256, maxAircraft * 2);
    const quad = new THREE.PlaneGeometry(2, 2);
    this.discCap = discCap;
    this.discGeo = quad.clone();
    this.discGeo.setAttribute('iHub', new THREE.InstancedBufferAttribute(new Float32Array(discCap * 4), 4));
    this.discGeo.setAttribute('iTint', new THREE.InstancedBufferAttribute(new Float32Array(discCap * 4), 4));
    this.discGeo.setAttribute('iTip', new THREE.InstancedBufferAttribute(new Float32Array(discCap * 4), 4));
    this.disc = new THREE.InstancedMesh(this.discGeo, makePropDiscMaterial(app), discCap);
    this.disc.frustumCulled = false; this.disc.count = 0; this.disc.renderOrder = 955; this.disc.name = 'aircraft-prop-discs';   // after the cloud composite (860 / 950), which writes depth
    for (const n of ['iHub', 'iTint', 'iTip']) this.discGeo.getAttribute(n).setUsage(THREE.DynamicDrawUsage);
    this.disc.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.root.add(this.disc);
    // specks
    this.speckGeo = new THREE.InstancedBufferGeometry();
    this.speckGeo.setAttribute('position', quad.getAttribute('position'));
    this.speckGeo.setIndex(quad.index);
    this.speckGeo.setAttribute('iPos', new THREE.InstancedBufferAttribute(new Float32Array(maxAircraft * 4), 4).setUsage(THREE.DynamicDrawUsage));
    this.speckGeo.setAttribute('iRight', new THREE.InstancedBufferAttribute(new Float32Array(maxAircraft * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.speckGeo.setAttribute('iFwd', new THREE.InstancedBufferAttribute(new Float32Array(maxAircraft * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.speckGeo.setAttribute('iCol', new THREE.InstancedBufferAttribute(new Float32Array(maxAircraft * 3), 3).setUsage(THREE.DynamicDrawUsage));
    this.speckGeo.instanceCount = 0;
    this.specks = new THREE.Mesh(this.speckGeo, makeSpeckMaterial(app));
    this.specks.frustumCulled = false; this.specks.renderOrder = 1; this.specks.name = 'aircraft-specks';
    this.root.add(this.specks);
    this.stats = { added: 0, hero: 0, mid: 0, far: 0, speck: 0, culled: 0, discs: 0, buckets: 0, cpuMs: 0 };
    if (types) for (const t of types) this._typeRT(resolveType(t));
  }

  _cap(id) { return typeof this.capacity === 'number' ? this.capacity : (this.capacity[id] ?? this.capacity.default ?? 32); }

  _typeRT(id) {
    let rt = this.types.get(id);
    if (rt) return rt;
    const sh = typeShared(id), mats = typeMaterials(this.app, id);
    const cap = this._cap(id), caps = [cap, cap, Math.min(cap, this.heroCapacity)];
    rt = { id, sh, meta: sh.meta, lods: [], glass: null, n: [0, 0, 0] };
    for (let d = 0; d < 3; d++) {
      const built = buildType(id, d);
      const geo = shallowGeometry(built.geometry);
      for (const n of INST) geo.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(caps[d] * 4), 4).setUsage(THREE.DynamicDrawUsage));
      const mesh = new THREE.InstancedMesh(geo, mats.body, caps[d]);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      mesh.frustumCulled = false; mesh.count = 0; mesh.visible = false;
      mesh.name = `aircraft-${id}-${['far', 'mid', 'hero'][d]}`;
      const cast = this.app.quality.shadows && (this.shadows === 'all' || (this.shadows === 'near' && d > 0));
      mesh.castShadow = !!cast; mesh.receiveShadow = d > 0;
      mesh.customDepthMaterial = mats.depth;
      this.root.add(mesh);
      rt.lods.push({ mesh, cap: caps[d], count: 0, m: mesh.instanceMatrix.array, a: INST.map((n) => geo.getAttribute(n).array), attrs: INST.map((n) => geo.getAttribute(n)) });
      if (d === 2 && built.glass) {
        const gg = shallowGeometry(built.glass);
        for (const n of INST) gg.setAttribute(n, geo.getAttribute(n));
        const gm = new THREE.InstancedMesh(gg, mats.glass, caps[d]);
        gm.instanceMatrix = mesh.instanceMatrix;
        gm.frustumCulled = false; gm.count = 0; gm.visible = false; gm.renderOrder = -5;   // before smoke and other transparents
        gm.name = `aircraft-${id}-glazing`;
        this.root.add(gm);
        rt.glass = gm;
      }
    }
    this.types.set(id, rt);
    return rt;
  }

  /** Start a frame. */
  begin() { this.n = 0; }

  /**
   * Queue one aircraft for this frame.
   * @param {object} o
   *   type        type id or alias ('a6m', 'b5n', 'd3a', 'e13a', 'p40', 'p36', 'b17d', 'b17e', 'b18', 'a20', 'pby', 'sbd', 'f4f', 'sb2u', 'os2u', 'soc', 'j2f', 'cub')
   *   position    THREE.Vector3, GLOBAL metres (model origin = centre of gravity)
   *   quaternion  THREE.Quaternion (model frame: nose -Z, right wing +X, up +Y)
   *   variant     { carrier | unit, number | tail | code, leader, scheme, seed, ring }  - keep the same object from frame to frame
   *   load        null | 'torpedo' | 'bomb800' | 'bomb250' | 'bomb60' | 'tank' | ... (see AIRCRAFT_TYPES[type].loads) | string[]
   *   gear        0 retracted .. 1 down (default 0)       prop   0 stopped .. 1 full power (default 1)
   *   wreck       0 | 1 burnt-out | 2 broken (parked attitude expected)
   *   flaps, brake (dive brakes), canopy (open), hook: 0..1;  crew: bool (default: prop > 0);  beach: bool (beaching gear);  alpha: 0..1 speck fade
   *   maxDetail   finest level of detail allowed: 2 hero (default), 1 mid, 0 far
   */
  add(o) {
    const id = TYPE_MODULES[o.type] ? o.type : resolveType(o.type);
    if (!id || this.n >= this.max) return false;
    const i = this.n++, rt = this.types.get(id) || this._typeRT(id);
    this._type[i] = rt; this._var[i] = variantOf(id, o.variant);
    const p = o.position, q = o.quaternion;
    this._pos[3 * i] = p.x; this._pos[3 * i + 1] = p.y; this._pos[3 * i + 2] = p.z;
    this._quat[4 * i] = q.x; this._quat[4 * i + 1] = q.y; this._quat[4 * i + 2] = q.z; this._quat[4 * i + 3] = q.w;
    const s = this._st, k = 12 * i, meta = rt.meta;
    s[k] = o.gear ?? 0; s[k + 1] = o.flaps ?? 0; s[k + 2] = o.brake ?? 0; s[k + 3] = o.canopy ?? 0; s[k + 4] = o.hook ?? 0;
    s[k + 5] = o.prop ?? 1; s[k + 6] = o.wreck | 0;
    s[k + 7] = visMaskFor(meta, o, false); s[k + 8] = visMaskFor(meta, o, true);
    s[k + 9] = o.aux ?? 0; s[k + 10] = o.alpha ?? 1;
    this._maxl[i] = o.maxDetail == null ? 2 : o.maxDetail;
    return true;
  }

  /** Finish the frame: cull, pick levels of detail, write the instance buffers. */
  end(camera = this.app.camera) {
    const t0 = performance.now();
    const app = this.app, n = this.n, st = this.stats;
    const cp = camera.position, cq = camera.quaternion;
    // anchor near the camera (floating-origin rule): instance matrices are written relative to it
    const ax = Math.round(cp.x / 1024) * 1024, ay = Math.round(cp.y / 1024) * 1024, az = Math.round(cp.z / 1024) * 1024;
    this.root.position.set(ax, ay, az);
    // camera basis (global): right, up, back
    const x = cq.x, y = cq.y, z = cq.z, w = cq.w;
    const rx = 1 - 2 * (y * y + z * z), ry = 2 * (x * y + z * w), rz = 2 * (x * z - y * w);
    const ux = 2 * (x * y - z * w), uy = 1 - 2 * (x * x + z * z), uz = 2 * (y * z + x * w);
    const bx = 2 * (x * z + y * w), by = 2 * (y * z - x * w), bz = 1 - 2 * (x * x + y * y);
    const tanY = Math.tan((camera.fov * DEG) / 2) / (camera.zoom || 1), tanX = tanY * camera.aspect;
    const secX = Math.hypot(1, tanX), secY = Math.hypot(1, tanY);
    const resY = app.uniforms.uResolution.value.y || 720;
    const pxK = resY / (2 * tanY);
    const L = this.lodPx;
    for (const rt of this.types.values()) { rt.n[0] = rt.n[1] = rt.n[2] = 0; }
    sharedUniforms(app).uFine.value.x = (2 * tanY) / resY;
    let speckN = 0, culled = 0;
    const lod = this._lod, pxs = this._px;
    // ---- pass 1: cull + choose level of detail
    for (let i = 0; i < n; i++) {
      const rt = this._type[i];
      const dx = this._pos[3 * i] - cp.x, dy = this._pos[3 * i + 1] - cp.y, dz = this._pos[3 * i + 2] - cp.z;
      const depth = -(dx * bx + dy * by + dz * bz);
      const r = rt.sh.radius;
      if (depth < -r) { lod[i] = -2; culled++; continue; }
      const vx = dx * rx + dy * ry + dz * rz, vy = dx * ux + dy * uy + dz * uz;
      if (Math.abs(vx) > depth * tanX + r * secX || Math.abs(vy) > depth * tanY + r * secY) { lod[i] = -2; culled++; continue; }
      const dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const px = (rt.meta.span * pxK) / Math.max(dist, 1);
      pxs[i] = px;
      if (px < L.cull) { lod[i] = -2; culled++; continue; }
      let l = px >= L.hero ? 2 : px >= L.mid ? 1 : px >= L.far ? 0 : -1;
      if (l > this._maxl[i]) l = this._maxl[i];
      if (l === 2 && rt.n[2] >= rt.lods[2].cap) l = 1;
      if (l >= 0 && rt.n[l] >= rt.lods[l].cap) { l = l > 0 && rt.n[l - 1] < rt.lods[l - 1].cap ? l - 1 : -1; }
      lod[i] = l;
      if (l >= 0) rt.n[l]++; else speckN++;
    }
    // ---- draw-call budget: merge levels of detail of the least populated buckets
    let buckets = 2;
    for (const rt of this.types.values()) buckets += (rt.n[2] ? (rt.glass ? 2 : 1) : 0) + (rt.n[1] ? 1 : 0) + (rt.n[0] ? 1 : 0);
    let remap = null;
    if (buckets > this.maxDrawCalls) {
      remap = new Map();
      const cands = [];
      for (const rt of this.types.values()) {
        if (rt.n[2]) cands.push({ rt, from: 2, to: 1, cost: rt.n[2] * 4, save: (rt.glass ? 2 : 1) - (rt.n[1] ? 0 : 1) });
        if (rt.n[1]) cands.push({ rt, from: 1, to: 0, cost: rt.n[1], save: rt.n[0] ? 1 : 0 });
      }
      cands.sort((a, b) => a.cost - b.cost);
      for (const c of cands) {
        if (buckets <= this.maxDrawCalls) break;
        if (c.save <= 0) continue;
        const m = remap.get(c.rt) || [0, 1, 2];
        if (c.from === 1 && m[2] === 1) continue;       // hero already merged into mid: keep mid
        if (c.rt.n[c.to] + c.rt.n[c.from] > c.rt.lods[c.to].cap) continue;
        m[c.from] = c.to; remap.set(c.rt, m);
        buckets -= c.save;
      }
    }
    for (const rt of this.types.values()) for (const b of rt.lods) b.count = 0;
    // ---- pass 2: write
    const simT = app.time.sim;
    const disc = this.disc, dm = disc.instanceMatrix.array;
    const dHub = this.discGeo.getAttribute('iHub').array, dTint = this.discGeo.getAttribute('iTint').array, dTip = this.discGeo.getAttribute('iTip').array;
    const sPos = this.speckGeo.getAttribute('iPos').array, sR = this.speckGeo.getAttribute('iRight').array, sF = this.speckGeo.getAttribute('iFwd').array, sC = this.speckGeo.getAttribute('iCol').array;
    let nd = 0, ns = 0, nHero = 0, nMid = 0, nFar = 0;
    const S = this._st, Q = this._quat, P = this._pos;
    for (let i = 0; i < n; i++) {
      let l = lod[i];
      if (l === -2) continue;
      const rt = this._type[i], v = this._var[i];
      if (l >= 0 && remap) { const m = remap.get(rt); if (m) l = m[l]; }
      const qx = Q[4 * i], qy = Q[4 * i + 1], qz = Q[4 * i + 2], qw = Q[4 * i + 3];
      const px_ = P[3 * i] - ax, py_ = P[3 * i + 1] - ay, pz_ = P[3 * i + 2] - az;
      const x2 = qx + qx, y2 = qy + qy, z2 = qz + qz;
      const xx = qx * x2, xy = qx * y2, xz = qx * z2, yy = qy * y2, yz = qy * z2, zz = qz * z2, wx = qw * x2, wy = qw * y2, wz = qw * z2;
      const k = 12 * i;
      if (l < 0) {
        // speck
        const hs = rt.meta.span * 0.5, hl = rt.meta.length * 0.5;
        const fade = Math.min(1, (pxs[i] - L.cull) / (L.far * 0.25)) * S[k + 10];
        sPos[4 * ns] = px_; sPos[4 * ns + 1] = py_; sPos[4 * ns + 2] = pz_; sPos[4 * ns + 3] = fade;
        sR[3 * ns] = (1 - (yy + zz)) * hs; sR[3 * ns + 1] = (xy + wz) * hs; sR[3 * ns + 2] = (xz - wy) * hs;
        sF[3 * ns] = -(xz + wy) * hl; sF[3 * ns + 1] = -(yz - wx) * hl; sF[3 * ns + 2] = -(1 - (xx + yy)) * hl;
        sC[3 * ns] = v.speck.r; sC[3 * ns + 1] = v.speck.g; sC[3 * ns + 2] = v.speck.b;
        ns++;
        continue;
      }
      const b = rt.lods[l], j = b.count++, m = b.m, o = j * 16;
      m[o] = 1 - (yy + zz); m[o + 1] = xy + wz; m[o + 2] = xz - wy; m[o + 3] = 0;
      m[o + 4] = xy - wz; m[o + 5] = 1 - (xx + zz); m[o + 6] = yz + wx; m[o + 7] = 0;
      m[o + 8] = xz + wy; m[o + 9] = yz - wx; m[o + 10] = 1 - (xx + yy); m[o + 11] = 0;
      m[o + 12] = px_; m[o + 13] = py_; m[o + 14] = pz_; m[o + 15] = 1;
      const prop = S[k + 5], j4 = j * 4;
      const propAngle = prop < 0.02 ? v.seed * 7.31 % 1 : (v.seed + simT * prop * 2.2) % 1;
      const A = b.a[0], B = b.a[1], C = b.a[2], D = b.a[3];
      A[j4] = v.row; A[j4 + 1] = v.seed; A[j4 + 2] = S[k + (l === 0 ? 8 : 7)]; A[j4 + 3] = S[k + 6];
      B[j4] = S[k]; B[j4 + 1] = S[k + 1]; B[j4 + 2] = S[k + 2]; B[j4 + 3] = S[k + 3];
      C[j4] = S[k + 4]; C[j4 + 1] = propAngle; C[j4 + 2] = S[k + 9]; C[j4 + 3] = 0;
      D[j4] = v.c1a; D[j4 + 1] = v.c1b; D[j4 + 2] = v.c2; D[j4 + 3] = v.marks;
      if (l === 2) nHero++; else if (l === 1) nMid++; else nFar++;
      // spinning propeller discs
      if (prop > 0.08 && S[k + 6] === 0) {
        const props = rt.sh.props, op = Math.min(1, (prop - 0.08) / 0.3) * (l === 0 ? 0.8 : 1);
        for (let e = 0; e < props.length && nd < this.discCap; e++) {
          const pr = props[e], d16 = nd * 16, d4 = nd * 4;
          for (let c = 0; c < 16; c++) dm[d16 + c] = m[o + c];
          dHub[d4] = pr.c[0]; dHub[d4 + 1] = pr.c[1]; dHub[d4 + 2] = pr.c[2] - 0.03; dHub[d4 + 3] = pr.r;
          dTint[d4] = v.disc.r; dTint[d4 + 1] = v.disc.g; dTint[d4 + 2] = v.disc.b; dTint[d4 + 3] = op;
          dTip[d4] = v.tip.r; dTip[d4 + 1] = v.tip.g; dTip[d4 + 2] = v.tip.b; dTip[d4 + 3] = pr.n + v.back;
          nd++;
        }
      }
    }
    // ---- upload
    let used = 0;
    for (const rt of this.types.values()) {
      for (let d = 0; d < 3; d++) {
        const b = rt.lods[d], mesh = b.mesh;
        mesh.count = b.count; mesh.visible = b.count > 0;
        if (b.count) {
          used++;
          const im = mesh.instanceMatrix;
          im.clearUpdateRanges(); im.addUpdateRange(0, b.count * 16); im.needsUpdate = true;
          for (const at of b.attrs) { at.clearUpdateRanges(); at.addUpdateRange(0, b.count * 4); at.needsUpdate = true; }
        }
      }
      if (rt.glass) { rt.glass.count = rt.lods[2].count; rt.glass.visible = rt.glass.count > 0; if (rt.glass.visible) used++; }
    }
    disc.count = nd; disc.visible = nd > 0;
    if (nd) {
      disc.instanceMatrix.clearUpdateRanges(); disc.instanceMatrix.addUpdateRange(0, nd * 16); disc.instanceMatrix.needsUpdate = true;
      for (const nme of ['iHub', 'iTint', 'iTip']) { const at = this.discGeo.getAttribute(nme); at.clearUpdateRanges(); at.addUpdateRange(0, nd * 4); at.needsUpdate = true; }
      used++;
    }
    this.speckGeo.instanceCount = ns; this.specks.visible = ns > 0;
    if (ns) {
      for (const [nme, sz] of [['iPos', 4], ['iRight', 3], ['iFwd', 3], ['iCol', 3]]) { const at = this.speckGeo.getAttribute(nme); at.clearUpdateRanges(); at.addUpdateRange(0, ns * sz); at.needsUpdate = true; }
      used++;
    }
    st.added = n; st.hero = nHero; st.mid = nMid; st.far = nFar; st.speck = ns; st.culled = culled; st.discs = nd; st.buckets = used;
    st.cpuMs = performance.now() - t0;
  }

  dispose() {
    this.app.world.remove(this.root);
    for (const rt of this.types.values()) { for (const b of rt.lods) b.mesh.geometry.dispose(); if (rt.glass) rt.glass.geometry.dispose(); }
    this.discGeo.dispose(); this.speckGeo.dispose(); this.disc.material.dispose(); this.specks.material.dispose();
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Standalone aircraft (close-ups, deck spotting tests, static parked aircraft)
// ---------------------------------------------------------------------------------------------------------------
/**
 * Build one aircraft as an Object3D (a Group in the model frame: nose -Z, right wing +X, origin at the centre of gravity).
 * options: { app, detail = 2 (0 far, 1 mid, 2 hero), variant, load, gear = 0, prop = 0, wreck = 0, flaps, brake, canopy, hook, crew, beach, shadows = true }
 * The group has userData.setState(partialOptions) to change the state later and userData.anchors / userData.type.
 * With `app` given a spinning propeller shows its disc; without it the model is still complete and lit by any scene.
 */
export function buildAircraft(type, options = {}) {
  const id = TYPE_MODULES[type] ? type : resolveType(type);
  if (!id) throw new Error(`buildAircraft: unknown type "${type}"`);
  const app = options.app || null;
  const detail = options.detail ?? 2;
  const sh = typeShared(id), mats = typeMaterials(app, id), built = buildType(id, detail);
  const group = new THREE.Group();
  group.name = `aircraft:${id}`;
  const geo = shallowGeometry(built.geometry);
  const attrs = INST.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(4), 4); geo.setAttribute(n, a); return a; });
  const body = new THREE.InstancedMesh(geo, mats.body, 1);
  body.customDepthMaterial = mats.depth;
  body.castShadow = options.shadows !== false; body.receiveShadow = true;
  group.add(body);
  let glass = null;
  if (built.glass) {
    const gg = shallowGeometry(built.glass);
    INST.forEach((n, i) => gg.setAttribute(n, attrs[i]));
    glass = new THREE.InstancedMesh(gg, mats.glass, 1);
    glass.renderOrder = -5;
    group.add(glass);
  }
  let disc = null, discGeo = null;
  if (app && sh.props.length) {
    discGeo = new THREE.PlaneGeometry(2, 2);
    for (const n of ['iHub', 'iTint', 'iTip']) discGeo.setAttribute(n, new THREE.InstancedBufferAttribute(new Float32Array(sh.props.length * 4), 4));
    disc = new THREE.InstancedMesh(discGeo, makePropDiscMaterial(app), sh.props.length);
    disc.renderOrder = 955;
    group.add(disc);
  }
  const state = { variant: options.variant || null, load: null, gear: 0, prop: 0, wreck: 0, flaps: 0, brake: 0, canopy: 0, hook: 0, aux: 0, crew: undefined, beach: false };
  const setState = (o = {}) => {
    Object.assign(state, o);
    const v = variantOf(id, state.variant);
    const A = attrs[0].array, B = attrs[1].array, C = attrs[2].array, D = attrs[3].array;
    A[0] = v.row; A[1] = v.seed; A[2] = visMaskFor(sh.meta, state, detail === 0); A[3] = state.wreck | 0;
    B[0] = state.gear; B[1] = state.flaps; B[2] = state.brake; B[3] = state.canopy;
    C[0] = state.hook; C[1] = (v.seed * 7.31) % 1; C[2] = state.aux; C[3] = 0;
    D[0] = v.c1a; D[1] = v.c1b; D[2] = v.c2; D[3] = v.marks;
    for (const a of attrs) a.needsUpdate = true;
    if (disc) {
      const on = state.prop > 0.08 && !state.wreck;
      disc.visible = on;
      const op = Math.min(1, (state.prop - 0.08) / 0.3);
      sh.props.forEach((pr, e) => {
        discGeo.getAttribute('iHub').setXYZW(e, pr.c[0], pr.c[1], pr.c[2] - 0.03, pr.r);
        discGeo.getAttribute('iTint').setXYZW(e, v.disc.r, v.disc.g, v.disc.b, op);
        discGeo.getAttribute('iTip').setXYZW(e, v.tip.r, v.tip.g, v.tip.b, pr.n + v.back);
        disc.setMatrixAt(e, new THREE.Matrix4());
      });
      for (const n of ['iHub', 'iTint', 'iTip']) discGeo.getAttribute(n).needsUpdate = true;
    }
    return group;
  };
  setState(options);
  group.userData = { type: id, setState, state, anchors: built.anchors, ground: sh.ground, triangles: built.triangles };
  return group;
}
