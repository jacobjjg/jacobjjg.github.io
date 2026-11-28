// Radar system - small procedural modelling kit (rendering side).
// An Acc accumulates transformed primitives into ONE BufferGeometry with per-vertex colour and surface
// attributes (aSurf = roughness, metalness, emissive, dirt; dirt = 2 flags an interior surface), so a whole radar site is a single draw call.
import * as THREE from 'three';
import { hash3 } from '../../core/math.js';
import { GLSL_NOISE } from '../../core/noise.js';

const _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _n3 = new THREE.Matrix3();
const _v = new THREE.Vector3(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
const Y = new THREE.Vector3(0, 1, 0);

/** surface preset from an sRGB hex colour. */
export function surf(hex, rough = 0.8, metal = 0, emis = 0, dirt = 1) {
  const c = new THREE.Color(hex);
  return { r: c.r, g: c.g, b: c.b, rough, metal, emis, dirt };
}

/** Period surfaces.  Albedos are deliberately dark and matt: 1941 lustreless olive drab, canvas, raw rubber. */
export const MAT = {
  od: surf(0x4d4a33, 0.82),          // lustreless olive drab, slightly sun-faded
  odDark: surf(0x3a3827, 0.86),
  odLight: surf(0x5b583d, 0.8),
  canvas: surf(0x6f6748, 0.96),      // OD cotton duck
  canvasDark: surf(0x4e4833, 0.97),
  tyre: surf(0x1c1c1b, 0.92),
  rubber: surf(0x151514, 0.7, 0, 0, 0.5),
  steel: surf(0x4a4a48, 0.55, 0.85),
  bare: surf(0x8a8478, 0.42, 0.9, 0, 0.2),    // weathered aluminium / tinned copper tubing
  copper: surf(0x8a5a3a, 0.5, 0.9, 0, 0.2),
  ceramic: surf(0xd1cbb8, 0.35, 0, 0, 0.2),
  glass: surf(0x0c1114, 0.06, 0, 0, 0.35),
  black: surf(0x121212, 0.6, 0, 0, 0.3),      // crackle-finish instrument panels
  wood: surf(0x7a6443, 0.88),
  woodDark: surf(0x57462d, 0.9),
  rope: surf(0x9a8c68, 0.95),
  paper: surf(0xd8cfb4, 0.9, 0, 0, 0),
  interior: surf(0x6c705c, 0.75, 0, 0, 0),    // light grey-green shop paint
  drum: surf(0x3f4136, 0.6, 0.3),
  rust: surf(0x5a3a26, 0.9),
  lamp: surf(0xffb866, 0.5, 0, 1.0, 0),       // emissive when the set is manned in the dark
  scope: surf(0x66ff8a, 0.3, 0, 0.55, 0),
  dial: surf(0xffd9a0, 0.5, 0, 0.35, 0),
  white: surf(0xcfc9b5, 0.8),
};

export class Acc {
  constructor() {
    this.pos = []; this.nor = []; this.col = []; this.srf = []; this.idx = [];
    this.count = 0;
    this.place = new THREE.Matrix4();   // element -> mesh frame (terrain placement); dirt is computed before it
    this.cur = new THREE.Matrix4();     // part -> element frame
    this._stack = [];
    this.seed = 1;
    this.dirtTop = 1.25;                // element-frame height above which dust no longer settles
    this.inside = 0;                    // 1 while emitting interiors: no sun, little sky, lit by the lamp (see makeEquipmentMaterial)
  }
  push(m) { this._stack.push(this.cur.clone()); this.cur.multiply(m); return this; }
  pop() { this.cur.copy(this._stack.pop()); return this; }
  /** append a BufferGeometry (indexed or not) transformed by `local` (part frame). */
  emit(geom, local, mat, jitter = 0.05) {
    const P = geom.attributes.position, N = geom.attributes.normal, I = geom.index;
    _m.copy(this.cur); if (local) _m.multiply(local);         // -> element frame
    _m2.multiplyMatrices(this.place, _m);                      // -> mesh frame
    _n3.getNormalMatrix(_m2);
    const j = 1 + (hash3(this.seed++, 17, 3) - 0.5) * 2 * jitter;
    const base = this.count;
    for (let i = 0; i < P.count; i++) {
      _v.fromBufferAttribute(P, i).applyMatrix4(_m);
      const dirt = this.inside ? 2 : mat.dirt * (1 - THREE.MathUtils.smoothstep(_v.y, 0.05, this.dirtTop));       // aSurf.w >= 1.5 flags an interior surface
      _v.applyMatrix4(this.place);
      this.pos.push(_v.x, _v.y, _v.z);
      _v.fromBufferAttribute(N, i).applyMatrix3(_n3).normalize();
      this.nor.push(_v.x, _v.y, _v.z);
      this.col.push(mat.r * j, mat.g * j, mat.b * j);
      this.srf.push(mat.rough, mat.metal, mat.emis, dirt);
    }
    if (I) for (let i = 0; i < I.count; i++) this.idx.push(base + I.getX(i));
    else for (let i = 0; i < P.count; i++) this.idx.push(base + i);
    this.count += P.count;
    return this;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('aSurf', new THREE.Float32BufferAttribute(this.srf, 4));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
  get triangles() { return this.idx.length / 3; }

  // ---- primitives (all in the current part frame) ---------------------------------------------
  /** box centred at (x, y, z) with size (sx, sy, sz); optional rotation (Euler XYZ, radians). */
  box(x, y, z, sx, sy, sz, mat, rx = 0, ry = 0, rz = 0) {
    _q.setFromEuler(_e.set(rx, ry, rz));
    return this.emit(UNIT.box, _l.compose(_a.set(x, y, z), _q, _s.set(sx, sy, sz)).clone(), mat);
  }
  /** vertical cylinder, base centre at (x, y, z). */
  cyl(x, y, z, r, h, seg, mat, rTop = r) {
    const g = rTop === r ? unitCyl(seg) : cone(seg, rTop / r);
    return this.emit(g, _l.compose(_a.set(x, y + h / 2, z), _q.identity(), _s.set(r, h, r)).clone(), mat);
  }
  /** round rod between two points. */
  rod(p0, p1, r, seg, mat, capped = false) {
    _a.set(p0[0], p0[1], p0[2]); _b.set(p1[0], p1[1], p1[2]);
    const len = _a.distanceTo(_b);
    if (len < 1e-6) return this;
    _v.subVectors(_b, _a).divideScalar(len);
    _q.setFromUnitVectors(Y, _v);
    _a.add(_b).multiplyScalar(0.5);
    return this.emit(capped ? unitCyl(seg) : unitTube(seg), _l.compose(_a, _q, _s.set(r, len, r)).clone(), mat, 0.03);
  }
  /** rectangular bar between two points (w across, h "up"). */
  bar(p0, p1, w, h, mat) {
    _a.set(p0[0], p0[1], p0[2]); _b.set(p1[0], p1[1], p1[2]);
    const len = _a.distanceTo(_b);
    if (len < 1e-6) return this;
    _v.subVectors(_b, _a).divideScalar(len);
    // keep the bar's local X horizontal where possible
    const up = Math.abs(_v.y) > 0.999 ? _b.set(1, 0, 0) : _b.set(0, 1, 0);
    const xAxis = new THREE.Vector3().crossVectors(up, _v).normalize(), yAxis = new THREE.Vector3().crossVectors(_v, xAxis);
    const m = new THREE.Matrix4().makeBasis(xAxis.multiplyScalar(w), yAxis.multiplyScalar(h), _v.clone().multiplyScalar(len));
    m.setPosition((p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2, (p0[2] + p1[2]) / 2);
    return this.emit(UNIT.box, m, mat, 0.03);
  }
  sphere(x, y, z, r, seg, mat, sy = 1) {
    return this.emit(unitSphere(seg), _l.compose(_a.set(x, y, z), _q.identity(), _s.set(r, r * sy, r)).clone(), mat);
  }
  /** lathe around the local Y axis; profile = [[radius, y], ...]; optional matrix. */
  lathe(profile, seg, mat, matrix = null) {
    const g = new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg);
    g.deleteAttribute('uv');
    this.emit(g, matrix, mat); g.dispose();
    return this;
  }
  /** smooth tube through points [[x,y,z],...]. */
  tube(points, r, seg, mat, tubular = 0) {
    const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(p[0], p[1], p[2])), false, 'centripetal');
    const g = new THREE.TubeGeometry(curve, tubular || Math.max(4, points.length * 4), r, seg, false);
    g.deleteAttribute('uv');
    this.emit(g, null, mat, 0.02); g.dispose();
    return this;
  }
  /**
   * skin through cross-sections.  sections = [[ [x,y,z], ... ], ...] each with the same point count.
   * closed: sections are closed loops.  caps: fan-fill the first / last section.  Smooth normals.
   */
  loft(sections, mat, { closed = false, caps = false, flat = false } = {}) {
    const n = sections[0].length, m = sections.length, pos = [], idx = [];
    for (const s of sections) for (const p of s) pos.push(p[0], p[1], p[2]);
    const ring = closed ? n : n - 1;
    for (let i = 0; i < m - 1; i++) for (let k = 0; k < ring; k++) {
      const a = i * n + k, b = i * n + ((k + 1) % n), c = (i + 1) * n + k, d = (i + 1) * n + ((k + 1) % n);
      idx.push(a, c, b, b, c, d);
    }
    if (caps) for (const [i, flip] of [[0, false], [m - 1, true]]) {
      const c0 = pos.length / 3; let cx = 0, cy = 0, cz = 0;
      for (const p of sections[i]) { cx += p[0]; cy += p[1]; cz += p[2]; }
      pos.push(cx / n, cy / n, cz / n);
      for (let k = 0; k < (closed ? n : n - 1); k++) { const a = i * n + k, b = i * n + ((k + 1) % n); if (flip) idx.push(c0, a, b); else idx.push(c0, b, a); }
    }
    let g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    if (flat) g = g.toNonIndexed();
    g.computeVertexNormals();
    this.emit(g, null, mat); g.dispose();
    return this;
  }
  /** flat polygon fan (convex), points [[x,y,z],...] */
  poly(points, mat) {
    const pos = [], idx = [];
    for (const p of points) pos.push(p[0], p[1], p[2]);
    for (let k = 1; k < points.length - 1; k++) idx.push(0, k, k + 1);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.emit(g, null, mat); g.dispose();
    return this;
  }
}
const _e = new THREE.Euler(), _l = new THREE.Matrix4();

const strip = (g) => { g.deleteAttribute('uv'); return g; };
const UNIT = { box: strip(new THREE.BoxGeometry(1, 1, 1)) };
const cache = new Map();
function unitCyl(seg) { const k = 'c' + seg; if (!cache.has(k)) cache.set(k, strip(new THREE.CylinderGeometry(1, 1, 1, seg, 1, false))); return cache.get(k); }
function unitTube(seg) { const k = 't' + seg; if (!cache.has(k)) cache.set(k, strip(new THREE.CylinderGeometry(1, 1, 1, seg, 1, true))); return cache.get(k); }
function cone(seg, ratio) { const k = 'k' + seg + '_' + ratio.toFixed(3); if (!cache.has(k)) cache.set(k, strip(new THREE.CylinderGeometry(ratio, 1, 1, seg, 1, false))); return cache.get(k); }
function unitSphere(seg) { const k = 's' + seg; if (!cache.has(k)) cache.set(k, strip(new THREE.SphereGeometry(1, seg, Math.max(3, seg >> 1)))); return cache.get(k); }

export const M4 = {
  t: (x, y, z) => new THREE.Matrix4().makeTranslation(x, y, z),
  ry: (deg) => new THREE.Matrix4().makeRotationY((deg * Math.PI) / 180),
  rx: (deg) => new THREE.Matrix4().makeRotationX((deg * Math.PI) / 180),
  rz: (deg) => new THREE.Matrix4().makeRotationZ((deg * Math.PI) / 180),
  /** translate then yaw (heading: 0 = -Z, clockwise seen from above, like a compass). */
  at: (x, y, z, headingDeg = 0) => new THREE.Matrix4().makeTranslation(x, y, z).multiply(new THREE.Matrix4().makeRotationY((-headingDeg * Math.PI) / 180)),
};

/**
 * The shared equipment material: MeshStandardMaterial with vertex colours, per-vertex roughness / metalness / emissive / dirt
 * (aSurf) and a little procedural weathering so flat-shaded panels do not look like CG primitives.
 * uniforms (material.userData.u): uGlow (emissive level of lamps and the tube), uDust (dust colour), uLamp (xyz = lamp position
 * in the mesh frame, w = power: interior surfaces are lit by it and shielded from sun and sky), uLampCol.
 */
export function makeEquipmentMaterial() {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0, side: THREE.DoubleSide });
  const u = { uGlow: { value: 0 }, uDust: { value: new THREE.Color(0x7a5a43) }, uLamp: { value: new THREE.Vector4(0, -1000, 0, 0) }, uLampCol: { value: new THREE.Color(1.0, 0.62, 0.30) } };
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSurf;\nvarying vec4 vSurf;\nvarying vec3 vObjP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf = aSurf;\nvObjP = position;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSurf;\nvarying vec3 vObjP;\nuniform float uGlow;\nuniform vec3 uDust;\nuniform vec4 uLamp;\nuniform vec3 uLampCol;\n${GLSL_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        float rdGrime = phFbm3( vObjP * 2.3 );
        float rdFine = phNoise3( vObjP * 31.0 );
        float rdStreak = phNoise3( vec3( vObjP.x * 9.0, vObjP.y * 1.3, vObjP.z * 9.0 ) );
        diffuseColor.rgb *= 0.84 + 0.30 * rdGrime + 0.06 * ( rdFine - 0.5 );
        diffuseColor.rgb *= 1.0 - 0.10 * smoothstep( 0.55, 0.9, rdStreak ) * ( 1.0 - vSurf.y );
        float rdInside = step( 1.5, vSurf.w );
        float rdDust = clamp( ( vSurf.w - 2.0 * rdInside ) * ( 0.35 + 0.9 * rdGrime ), 0.0, 0.85 );
        diffuseColor.rgb = mix( diffuseColor.rgb, uDust * ( 0.8 + 0.4 * rdFine ), rdDust * ( 1.0 - vSurf.z ) );`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( vSurf.x + 0.12 * ( rdGrime - 0.5 ) + 0.25 * rdDust, 0.04, 1.0 );')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vSurf.y * ( 1.0 - rdDust );')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vColor.rgb * vSurf.z * uGlow;')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          // interiors: shielded from the sun and most of the sky (no shadow map needed), lit by the lamp when it is on
          reflectedLight.directDiffuse *= 1.0 - 0.95 * rdInside;
          reflectedLight.directSpecular *= 1.0 - 0.95 * rdInside;
          reflectedLight.indirectDiffuse *= 1.0 - 0.70 * rdInside;
          reflectedLight.indirectSpecular *= 1.0 - 0.90 * rdInside;
          vec3 rdL = uLamp.xyz - vObjP;
          reflectedLight.directDiffuse += rdInside * uLamp.w * uLampCol * diffuseColor.rgb * RECIPROCAL_PI / ( 0.35 + dot( rdL, rdL ) );
        }`);
  };
  mat.customProgramCacheKey = () => 'ph-radar-equipment-2';
  return mat;
}
