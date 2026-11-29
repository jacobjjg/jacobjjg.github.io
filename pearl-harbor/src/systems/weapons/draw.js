// Weapons rendering primitives: instanced ordnance models, tracer streaks + muzzle flashes, lit puffs (flak, dust, splashes).
// Each is one draw call.  The GPU animates streaks and puffs from their birth time, so the instance buffers are only
// rewritten when the set of live items changes (index.js decides when).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, FRAG_END_NOFOG, GLSL_LIGHTING } from '../../core/atmosphere.js';

// ---------------------------------------------------------------------------------------------------------------
// Ordnance models (model frame: nose -Z).  One merged geometry; a per-instance bit mask selects the shape.
// ---------------------------------------------------------------------------------------------------------------
export const SHAPE = { TORPEDO: 1, TORPEDO_FINS: 2, BOMB: 4, DRUM: 8 };
export const ORD_COLORS = { torpedo: 0x2b2d30, warhead: 0x1b1c1e, steel: 0x6a6e72, wood: 0xb39a6c, bomb: 0x5f6468, drum: 0x3c4042 };

function tag(g, shape, color) {
  const n = g.getAttribute('position').count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), sh = new Float32Array(n);
  for (let i = 0; i < n; i++) { col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b; sh[i] = shape; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aShape', new THREE.BufferAttribute(sh, 1));
  return g;
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).rotateX(-Math.PI / 2);   // +Y of the profile -> nose (-Z)

function ordnanceGeometry() {
  const parts = [];
  // Type 91 Mod 2: 5.47 m x 0.45 m.  Dark body, darker warhead, steel tail cone with cruciform fins.
  parts.push(tag(lathe([[0, -2.735], [0.05, -2.66], [0.1, -2.25], [0.225, -1.35], [0.225, 1.55]], 12), SHAPE.TORPEDO, ORD_COLORS.torpedo));
  parts.push(tag(lathe([[0.225, 1.55], [0.225, 2.2], [0.2, 2.48], [0.13, 2.67], [0, 2.735]], 12), SHAPE.TORPEDO, ORD_COLORS.warhead));
  parts.push(tag(new THREE.BoxGeometry(0.62, 0.014, 0.5).translate(0, 0, 2.2), SHAPE.TORPEDO, ORD_COLORS.steel));
  parts.push(tag(new THREE.BoxGeometry(0.014, 0.62, 0.5).translate(0, 0, 2.2), SHAPE.TORPEDO, ORD_COLORS.steel));
  // the wooden aerial tail (box fins) that breaks off at water entry
  parts.push(tag(new THREE.BoxGeometry(1.26, 0.022, 0.62).translate(0, 0, 2.5), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  parts.push(tag(new THREE.BoxGeometry(0.022, 1.26, 0.62).translate(0, 0, 2.5), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  parts.push(tag(new THREE.BoxGeometry(0.34, 0.02, 0.3).translate(0.36, 0.02, -0.2), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));   // roll stabiliser flippers
  parts.push(tag(new THREE.BoxGeometry(0.34, 0.02, 0.3).translate(-0.36, 0.02, -0.2), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  // unit bomb (length 1, diameter 1; scaled per kind): ogive nose, body, tail cone, four fins
  parts.push(tag(lathe([[0, -0.5], [0.1, -0.47], [0.3, -0.2], [0.5, -0.02], [0.5, 0.2], [0.42, 0.34], [0.26, 0.45], [0, 0.5]], 10), SHAPE.BOMB, ORD_COLORS.bomb));
  parts.push(tag(new THREE.BoxGeometry(1.0, 0.03, 0.26).translate(0, 0, 0.36), SHAPE.BOMB, ORD_COLORS.bomb));
  parts.push(tag(new THREE.BoxGeometry(0.03, 1.0, 0.26).translate(0, 0, 0.36), SHAPE.BOMB, ORD_COLORS.bomb));
  // depth charge ("ash can"): unit drum, axis along X
  parts.push(tag(new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateZ(Math.PI / 2), SHAPE.DRUM, ORD_COLORS.drum));
  return mergeGeometries(parts.map((g) => (g.index ? g : g)), false);
}

export class OrdnanceMesh {
  constructor(app, capacity = 256) {
    this.cap = capacity;
    const geo = ordnanceGeometry();
    this.aMask = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iMask', this.aMask);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShape;\nattribute float iMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (mod(floor(iMask / aShape + 0.001), 2.0) < 0.5) transformed = vec3(0.0);');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.name = 'weapons-ordnance';
    this.n = 0;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.triangles = geo.index.count / 3;
  }
  begin(anchor) { this.n = 0; this.mesh.position.copy(anchor); }
  /** p global, q orientation, mask SHAPE bits, sx/sy/sz scale */
  add(p, q, mask, sx = 1, sy = 1, sz = 1) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this._p.copy(p).sub(this.mesh.position);
    this._m.compose(this._p, q, this._s.set(sx, sy, sz));
    this._m.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.aMask.array[i] = mask;
  }
  end() {
    const n = this.n, m = this.mesh;
    m.count = n; m.visible = n > 0;
    if (n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; this.aMask.clearUpdateRanges(); this.aMask.addUpdateRange(0, n); this.aMask.needsUpdate = true; }
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Instanced quads helper
// ---------------------------------------------------------------------------------------------------------------
function instancedQuad(names, capacity) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', quad.getAttribute('position'));
  g.setIndex(quad.index);
  const attrs = names.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
  g.instanceCount = 0;
  return { g, attrs };
}
function upload(g, attrs, n) {
  g.instanceCount = n;
  if (n) for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
}

// ---------------------------------------------------------------------------------------------------------------
// Tracer streaks and muzzle flashes (additive, HDR, no fog)
// ---------------------------------------------------------------------------------------------------------------
/** HDR colours by logic.COLOR index: US .50/.30 red, US 1.1-inch, Japanese, muzzle flash, shell. */
export const STREAK_COLORS = [[4.6, 0.5, 0.1], [5.0, 1.3, 0.25], [4.0, 1.9, 0.3], [7.0, 4.4, 1.5], [2.4, 2.0, 1.5]];

export class Streaks {
  constructor(app, capacity = 2048) {
    this.cap = capacity;
    const { g, attrs } = instancedQuad(['iA', 'iB', 'iC'], capacity);
    this.geo = g; this.attrs = attrs;
    this.uniforms = app.makeUniforms({
      uNow: { value: 0 }, uPix: { value: 0.001 }, uShutter: { value: 0.03 },
      uCol: { value: STREAK_COLORS.map((c) => new THREE.Vector3(c[0], c[1], c[2])) },
    });
    const mat = new THREE.ShaderMaterial({
      fog: false, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: this.uniforms,   // premultiplied: the core covers the sky, so a tracer keeps its colour in daylight
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iA;   // muzzle xyz (relative to the mesh), fire time - base
        attribute vec4 iB;   // velocity (m/s; zero = flash), life (s)
        attribute vec4 iC;   // drag k, colour index, width (m), flash size (m)
        uniform float uNow, uPix, uShutter;
        uniform vec3 uCol[5];
        varying vec2 vUv; varying vec3 vCol; varying float vFlash;
        void main() {
          float age = uNow - iA.w;
          vUv = position.xy;
          vec3 col = uCol[int(iC.y + 0.5)];
          float sp = length(iB.xyz);
          vec4 mvPosition;
          if (age < 0.0 || age > iB.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); vFlash = 0.0; return; }
          if (sp > 1.0) {
            vec3 d = iB.xyz / sp;
            float k = iC.x;
            float s = k > 0.0 ? log(1.0 + k * sp * age) / k : sp * age;
            float vNow = sp / (1.0 + k * sp * age);
            vec3 vel = d * vNow + vec3(0.0, -9.81 * age, 0.0);
            vec3 dir = normalize(vel);
            float len = min(s, vNow * uShutter);
            vec3 head = iA.xyz + d * s + vec3(0.0, -4.905 * age * age, 0.0);
            vec3 hw = (modelMatrix * vec4(head, 1.0)).xyz;
            vec3 toCam = cameraPosition - hw;
            float dist = length(toCam);
            vec3 side = normalize(cross(dir, toCam));
            float wMin = dist * uPix * 0.9;
            float w = max(iC.z, wMin);
            vec3 p = hw - dir * len * (0.5 - 0.5 * position.y) + side * position.x * w;
            mvPosition = viewMatrix * vec4(p, 1.0);
            // a tracer burns bright, then dims toward burn-out; widened sub-pixel streaks keep their energy
            float burn = smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(iB.w * 0.75, iB.w, age));
            vCol = col * burn * min(1.0, iC.z / w * 3.0);
            vFlash = 0.0;
          } else {
            mvPosition = modelViewMatrix * vec4(iA.xyz, 1.0);
            float f = 1.0 - age / iB.w;
            mvPosition.xy += position.xy * iC.w * (0.6 + 0.4 * f);
            vCol = col * f * f;
            vFlash = 1.0;
          }
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS}
        varying vec2 vUv; varying vec3 vCol; varying float vFlash;
        void main() {
          ${FRAG_BEGIN}
          float a;
          if (vFlash > 0.5) { float r2 = dot(vUv, vUv); a = exp(-r2 * 6.0) * (1.0 - smoothstep(0.6, 1.0, r2)); }
          else { float x = 1.0 - abs(vUv.x); a = x * x * smoothstep(-1.0, 0.5, vUv.y) * (1.0 - smoothstep(0.85, 1.0, vUv.y)); }
          gl_FragColor = vec4(vCol * a, vFlash > 0.5 ? 0.0 : min(1.0, a * 1.6));   // flashes stay additive (alpha 0)
          ${FRAG_END_NOFOG}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 910; this.mesh.visible = false; this.mesh.name = 'weapons-tracers';
    this.n = 0;
  }
  /** chunks: arrays of 12-number records (logic.REC); base: sim time the stored fire times are relative to. */
  fill(chunks, base, anchor) {
    const [A, B, C] = this.attrs.map((a) => a.array);
    let n = 0;
    this.mesh.position.copy(anchor);
    for (const ch of chunks) {
      for (let i = 0; i + 11 < ch.length && n < this.cap; i += 12, n++) {
        const o = n * 4;
        A[o] = ch[i] - anchor.x; A[o + 1] = ch[i + 1] - anchor.y; A[o + 2] = ch[i + 2] - anchor.z; A[o + 3] = ch[i + 3] - base;
        B[o] = ch[i + 4]; B[o + 1] = ch[i + 5]; B[o + 2] = ch[i + 6]; B[o + 3] = ch[i + 7];
        C[o] = ch[i + 8]; C[o + 1] = ch[i + 9]; C[o + 2] = ch[i + 10]; C[o + 3] = ch[i + 11];
      }
    }
    this.n = n; this.base = base;
    upload(this.geo, this.attrs, n);
    this.mesh.visible = n > 0;
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Puffs: flak bursts, dust spurts, small splashes, torpedo entry splashes (alpha blended, lit, fogged)
// ---------------------------------------------------------------------------------------------------------------
export const PUFF = { FLAK: 0, DUST: 1, SPLASH: 2, ENTRY: 3 };
export const PUFF_TUNING = {
  flakAlbedo: [0.032, 0.028, 0.025], flakAged: [0.085, 0.08, 0.076], dust: [0.42, 0.36, 0.27], water: [0.82, 0.86, 0.88],
  flakLife: 55, flakGrow: 1.3, flakDrift: 0.9, flashGain: 26,
};

export class Puffs {
  constructor(app, capacity = 4096) {
    this.cap = capacity;
    const { g, attrs } = instancedQuad(['iA', 'iB'], capacity);
    this.geo = g; this.attrs = attrs;
    const T = PUFF_TUNING;
    this.uniforms = app.makeUniforms({
      uNow: { value: 0 },
      uFlakA: { value: new THREE.Vector3(...T.flakAlbedo) }, uFlakB: { value: new THREE.Vector3(...T.flakAged) },
      uDust: { value: new THREE.Vector3(...T.dust) }, uWater: { value: new THREE.Vector3(...T.water) },
      uFlak: { value: new THREE.Vector4(T.flakLife, T.flakGrow, T.flakDrift, T.flashGain) },
    });
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iA;   // xyz (relative to the mesh), birth time - base
        attribute vec4 iB;   // size (m), kind, seed, unused
        uniform float uNow; uniform vec3 uWind; uniform vec4 uFlak;
        varying vec2 vUv; varying vec4 vS;   // age, kind, seed, alpha
        void main() {
          float age = uNow - iA.w, kind = iB.y, size = iB.x;
          vUv = position.xy;
          vec3 c = iA.xyz; vec2 r = vec2(size); float alpha = 1.0, life = 1.0; vec2 pivot = vec2(0.0);
          if (kind < 0.5) {            // flak burst
            life = uFlak.x;
            float g = 1.0 - exp(-age / uFlak.y);
            r = vec2(size * 0.62 * (0.16 + 0.84 * g) * (1.0 + 0.012 * age)) * vec2(1.0 + 0.012 * age, 1.0);
            c += uWind * (age * uFlak.z) + vec3(0.0, 3.0 * (1.0 - exp(-age / 4.0)), 0.0);
            alpha = smoothstep(0.0, 0.06, age) * mix(0.97, 0.0, pow(smoothstep(5.0, life, age), 0.75));
          } else if (kind < 1.5) {     // dust spurt
            life = 2.4; float u = age / life;
            r = vec2(size * (0.22 + 0.78 * sqrt(u))) * vec2(0.95, 1.3);
            c.y += size * (0.25 + 1.2 * sqrt(u)); c += uWind * age * 0.6;
            alpha = 0.78 * smoothstep(0.0, 0.04, age) * (1.0 - u) * (1.0 - u * 0.5);
          } else if (kind < 2.5) {     // bullet splash: a thin column that rises and falls back
            life = 1.0; float u = age / life, h = sin(3.1416 * sqrt(u));
            r = vec2(size * 0.32 * (0.6 + 0.6 * u), size * 1.3 * max(h, 0.05)); pivot = vec2(0.0, 1.0);
            alpha = 0.8 * (1.0 - u * u);
          } else {                     // torpedo entry splash
            life = 2.6; float u = age / life, h = sin(3.1416 * pow(u, 0.6));
            r = vec2(size * (0.45 + 0.9 * u), size * 0.85 * max(h, 0.04)); pivot = vec2(0.0, 1.0);
            alpha = 0.85 * (1.0 - u * u);
          }
          vS = vec4(age, kind, iB.z, alpha);
          if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
          mvPosition.xy += (position.xy + pivot) * r;
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
        uniform vec3 uFlakA, uFlakB, uDust, uWater; uniform vec4 uFlak;
        varying vec2 vUv; varying vec4 vS;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main() {
          ${FRAG_BEGIN}
          float age = vS.x, kind = vS.y, seed = vS.z;
          vec2 p = vUv; float r = length(p);
          float n = vn(p * 2.6 + seed * 37.0) * 0.6 + vn(p * 5.7 - seed * 11.0) * 0.4;
          vec3 nV = normalize(vec3(p + (n - 0.5) * 0.5, sqrt(max(0.02, 1.0 - r * r))));
          vec3 nW = normalize(nV * mat3(viewMatrix));
          vec3 col; float a;
          if (kind < 0.5) {
            float ang = atan(p.y, p.x);
            float lobes = 0.84 + 0.085 * sin(ang * 3.0 + seed * 40.0) + 0.06 * sin(ang * 5.0 + seed * 91.0);
            float soft = 0.3 + 0.28 * smoothstep(1.0, 30.0, age);
            float rr = r / lobes + (n - 0.5) * 0.3;
            float edge = 1.0 - smoothstep(1.0 - soft * 1.6, 1.0, rr);
            float thin = smoothstep(10.0, uFlak.x, age);
            a = vS.w * edge * mix(1.0, smoothstep(0.15, 0.85, n) * 0.8 + 0.1, thin);
            col = mix(uFlakA, uFlakB, smoothstep(2.0, 40.0, age)) * phIrradianceWrap(nW, 0.75);
            col += vec3(1.0, 0.62, 0.25) * uFlak.w * exp(-age / 0.045) * exp(-r * r * 3.0);          // the flash
            col += vec3(0.9, 0.35, 0.08) * 1.5 * exp(-age / 0.25) * (1.0 - r);                        // hot core for a moment
          } else if (kind < 1.5) {
            a = vS.w * (1.0 - smoothstep(0.1 + 0.35 * n, 0.95, length(p * vec2(1.0, 0.85) + vec2(0.0, 0.15)))) * (0.5 + 0.5 * n);
            col = uDust * phIrradianceWrap(nW, 0.8);
          } else {
            // a ragged plume: wide at the base, narrowing and breaking up toward the top
            float hgt = p.y * 0.5 + 0.5;
            float wid = mix(0.9, 0.3, hgt) * (0.7 + 0.6 * n);
            float n2 = vn(vec2(p.x * 3.1 + seed * 5.0, p.y * 1.3 - age * 1.5));
            float body = (1.0 - smoothstep(0.15, 1.0, abs(p.x) / wid)) * (1.0 - smoothstep(0.25, 0.95, hgt + 0.5 * (n2 - 0.5))) * smoothstep(0.0, 0.06, hgt);
            a = vS.w * body * (0.4 + 0.6 * n2);
            col = uWater * phIrradianceWrap(nW, 0.9);
          }
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
          ${FRAG_END}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 890; this.mesh.visible = false; this.mesh.name = 'weapons-puffs';
    this.n = 0;
  }
  /** items: [{ x, y, z, t, kind, size, seed }] already sorted back to front; base: sim time the births are relative to. */
  fill(items, base, anchor) {
    const [A, B] = this.attrs.map((a) => a.array);
    const n = Math.min(items.length, this.cap);
    this.mesh.position.copy(anchor);
    for (let i = 0; i < n; i++) {
      const it = items[i], o = i * 4;
      A[o] = it.x - anchor.x; A[o + 1] = it.y - anchor.y; A[o + 2] = it.z - anchor.z; A[o + 3] = it.t - base;
      B[o] = it.size; B[o + 1] = it.kind || 0; B[o + 2] = it.seed || 0; B[o + 3] = 0;
    }
    this.n = n; this.base = base;
    upload(this.geo, this.attrs, n);
    this.mesh.visible = n > 0;
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}
