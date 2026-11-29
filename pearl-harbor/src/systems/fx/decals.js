// Flat decals on water / ground for the fx system: crater scorch marks, foam rings and patches, the pressure
// wave of a magazine explosion racing across the water.  One instanced draw call; every decal animates in the
// shader as a pure function of uSimTime - t0, so the instance buffers are only rewritten when the SET changes.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { GLSL_NOISE } from '../../core/noise.js';
import { SIM_EPOCH } from '../../core/timeutil.js';

export const DECAL = { SCORCH: 0, FOAM: 1, SHOCK: 2, SLICK: 3, GLOW: 4 };
// params per type:
//   SCORCH  -                                   FOAM   [spread tau s, patch share]
//   SHOCK   [speed m/s, front width m, max radius m]
//   SLICK   [grow time s (radius 12 % -> 100 %), drift x m/s, drift z m/s, drift time limit s]   oil spreading and drifting on the water
//   GLOW    [decay tau s, rise time s]          additive: the light of a fireball on the water (colour = HDR radiance)

const VERT = /* glsl */`
${VERT_PARS}
attribute vec4 aPosR;    // xyz relative to the mesh, w = radius (m)
attribute vec4 aTime;    // t0 (sim - SIM_EPOCH), life (0 = permanent), type, seed
attribute vec4 aParam;   // per type
attribute vec4 aColor;   // linear rgb albedo, peak alpha
uniform float uSimTime;
uniform vec2 uLift;
varying vec2 vUv;
varying vec4 vInfo;      // age, life, type, seed
varying vec4 vPar;
varying vec4 vColor;
varying vec3 vWorld;     // xz world (render space), w = quad half size
void main() {
  float age = uSimTime - aTime.x;
  float ext = aPosR.w;
  if (aTime.z > 1.5 && aTime.z < 2.5) ext = min(aPosR.w, aParam.x * age + aParam.y * 3.0);
  vec3 ctr = aPosR.xyz;
  if (aTime.z > 2.5 && aTime.z < 3.5) {                 // slick: spreads from its source and drifts with wind and tide
    float gk = clamp(age / max(aParam.x, 1.0), 0.0, 1.0);
    ext = aPosR.w * (0.12 + 0.88 * sqrt(gk));
    ctr.xz += aParam.yz * clamp(age, 0.0, aParam.w);
  }
  vUv = position.xy; vInfo = vec4(age, aTime.y, aTime.z, aTime.w); vPar = aParam; vColor = aColor;
  vec3 p = ctr + vec3(position.x, 0.0, position.y) * ext;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  wp.y += uLift.x + uLift.y * length(wp.xyz - cameraPosition);
  vWorld = vec3(wp.xz, ext);
  vec4 mvPosition = viewMatrix * wp;
  gl_Position = projectionMatrix * mvPosition;
  if (age < 0.0 || (aTime.y > 0.0 && age > aTime.y)) gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  ${VERT_END}
}`;

const FRAG = /* glsl */`
#define GLOW_HEIGHT 0.2     // r6: height of the fireball as a share of the glow decal's radius
#define GLOW_SLOPE2 0.03    // r6: mean square wave slope of the harbour water for the fire's glitter column
${FRAG_PARS}
${GLSL_LIGHTING}
${GLSL_NOISE}
uniform vec3 uOrigin;
uniform vec3 uSkyZenith;
uniform float uDayFactor;
varying vec2 vUv;
varying vec4 vInfo;
varying vec4 vPar;
varying vec4 vColor;
varying vec3 vWorld;
void main() {
  ${FRAG_BEGIN}
  float r = length(vUv);
  if (r >= 1.0) discard;
  float age = vInfo.x, life = vInfo.y, type = vInfo.z, seed = vInfo.w;
  vec2 wxz = vWorld.xy + uOrigin.xz;
  float a = 0.0, add = 0.0, sheen = 0.0;
  if (type < 0.5) {                                  // scorch: ragged dark blot with radial streaks
    float n = phFbm2(vUv * 2.6 + seed);
    float ang = atan(vUv.y, vUv.x);
    float rays = phNoise2(vec2(ang * 4.0 + seed, seed * 3.1)) * 0.6 + phNoise2(vec2(ang * 11.0, seed)) * 0.4;
    float edge = r * (1.25 - 0.55 * rays) + (n - 0.5) * 0.45;
    a = (1.0 - smoothstep(0.22, 0.92, edge)) * smoothstep(0.0, 0.35, age);
    a *= 0.75 + 0.25 * phNoise2(wxz * 1.7);
  } else if (type < 1.5) {                           // foam: spreading ring + churned patch that breaks up
    float R = 1.0 - exp(-age / max(vPar.x, 1e-3));
    float n = phFbm2(wxz * 0.33 + seed);
    float n2 = phFbm2(wxz * 1.3 + seed * 2.0);
    float n3 = phFbm2(vec2(atan(vUv.y, vUv.x) * 2.5 + seed, seed * 0.7));
    // a ragged, broken edge of churned water - never a drawn circle (the old ring read as a white outline from the air)
    float rr = r / max(R, 1e-3) + (n3 - 0.5) * 0.45 + (n - 0.5) * 0.25;
    float ring = smoothstep(0.45, 0.8, rr) * (1.0 - smoothstep(0.84, 1.0, rr));
    float blot = 1.0 - smoothstep(0.0, 0.92, rr);
    float fade = 1.0 - smoothstep(0.15, 1.0, age / max(life, 1e-3));
    float thr = mix(0.34, 0.76, 1.0 - fade);
    a = (ring * 0.55 + blot * vPar.y) * smoothstep(thr, thr + 0.2, n * 0.55 + n2 * 0.45 + ring * 0.1) * fade * (0.6 + 0.4 * n2);
  } else if (type < 2.5) {                           // pressure wave: bright ruffled front + fading cat's-paw behind it
    float rm = r * vWorld.z, rf = vPar.x * age;
    float w = vPar.y * (1.0 + rf / 400.0);
    float band = exp(-pow((rm - rf) / w, 2.0));
    float trail = rm < rf ? exp(-(rf - rm) / (w * 9.0)) : 0.0;
    float n = phFbm2(wxz * 0.045 + seed);
    float n2 = phFbm2(wxz * 0.31 + seed * 3.0);
    float fadeR = (1.0 - smoothstep(0.35, 1.0, rf / vPar.z)) / (1.0 + rf / 500.0);
    // the front is a broken line of ruffled water (cat's-paws), not a drawn circle
    a = (band * smoothstep(0.30, 0.62, n * 0.6 + n2 * 0.4) + trail * 0.5 * smoothstep(0.42, 0.72, n * 0.5 + n2 * 0.5)) * fadeR;
  } else if (type < 3.5) {                           // slick: ragged streaky patch of fuel oil, thick near the middle, a thin sheen at the rim
    float n = phFbm2(wxz * 0.035 + seed);
    float n2 = phFbm2(wxz * 0.21 + seed * 1.7);
    float body = 1.0 - smoothstep(0.30, 0.95, r + (n - 0.5) * 0.75);
    a = body * (0.55 + 0.45 * smoothstep(0.3, 0.7, n2)) * smoothstep(0.0, 120.0, age);
    if (life > 0.0) a *= 1.0 - smoothstep(0.6, 1.0, age / life);
    sheen = (1.0 - body) * body * 4.0;
    a = max(a, sheen * 0.4 * smoothstep(0.0, 120.0, age));          // the thin film around the thick oil: smoother, brighter than the water
  } else {                                           // glow: light of a fireball on the water (additive)
    // r6: water is lit by a fireball mostly through its mirror: a glitter column on the camera's side of the fire, warm and
    // concentrated toward the light (a rough-sea specular lobe), plus a small pool right under the fire.  The old additive
    // disc spread a diffuse warm wash over hundreds of metres of blue water, which read as a flat beige / lilac tint.
    float env = (1.0 - exp(-age / max(vPar.y, 1e-3))) * exp(-age / max(vPar.x, 1e-3));
    float n = phFbm2(wxz * 0.11 + seed), n2 = phFbm2(wxz * 0.9 + seed * 1.3);
    vec2 cxz = vWorld.xy - vUv * vWorld.z;
    vec3 P = vec3(vWorld.x, -uOrigin.y, vWorld.y);
    vec3 Lp = vec3(cxz.x, P.y + GLOW_HEIGHT * vWorld.z, cxz.y);
    vec3 V = normalize(P - cameraPosition), Ld = normalize(Lp - P), Hh = normalize(Ld - V);
    float hy2 = max(Hh.y * Hh.y, 1e-4);
    float glint = exp(-(1.0 - hy2) / hy2 / GLOW_SLOPE2);
    float F = 0.02 + 0.98 * pow(1.0 - clamp(-V.y, 0.0, 1.0), 5.0);
    float pool = exp(-r * r * 22.0) * 0.35;
    a = (glint * clamp(F * 4.0, 0.12, 1.0) * 2.2 * (0.35 + 1.3 * smoothstep(0.32, 0.78, n2)) + pool) * exp(-r * r * 1.6) * env * (0.55 + 0.9 * n);
    a *= mix(1.0, 0.6, uDayFactor);
    add = 1.0;
  }
  a *= vColor.a * (1.0 - smoothstep(0.93, 1.0, r));
  if (a < 0.004) discard;
  vec3 col = add > 0.5 ? vColor.rgb : vColor.rgb * phIrradiance(vec3(0.0, 1.0, 0.0));
  col += sheen * (uSkyZenith * 0.7 + 0.03);
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_END}
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - add));
}`;

export class DecalField {
  constructor(app, max = 512) {
    this.app = app; this.max = max; this.count = 0;
    this.items = [];                 // current decal set (objects, see set())
    this._ox = NaN; this._oz = NaN; this._dirty = true;
    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 2, 1, 0, 3, 2]);
    this.aPosR = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.aTime = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.aParam = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    this.aColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4);
    for (const a of [this.aPosR, this.aTime, this.aParam, this.aColor]) a.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aPosR', this.aPosR); geo.setAttribute('aTime', this.aTime); geo.setAttribute('aParam', this.aParam); geo.setAttribute('aColor', this.aColor);
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.uniforms = app.makeUniforms({ uLift: { value: new THREE.Vector2(0.3, 0.0011) } });
    this.material = new THREE.ShaderMaterial({
      name: 'fx-decals', uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      fog: true, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,      // premultiplied: glow decals are additive
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'fx-decals';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 880;
    this.mesh.visible = false;
    app.world.add(this.mesh);
  }

  /**
   * Replace the decal set.  Each item: { type, pos:[x,y,z] (global), radius, t0 (sim s), life (s, 0 = permanent),
   *   seed, params:[a,b,c,d], color:[r,g,b] (linear), alpha }.
   */
  set(items) { this.items = items; this._dirty = true; }

  update() {
    const o = this.app.origin;
    if (!this._dirty && o.x === this._ox && o.z === this._oz) return;
    this._dirty = false; this._ox = o.x; this._oz = o.z;
    this.mesh.position.set(o.x, 0, o.z);
    const n = Math.min(this.items.length, this.max);
    const P = this.aPosR.array, T = this.aTime.array, Q = this.aParam.array, C = this.aColor.array;
    for (let i = 0; i < n; i++) {
      const d = this.items[i], k = i * 4, p = d.params || [0, 0, 0, 0], c = d.color || [0, 0, 0];
      P[k] = d.pos[0] - o.x; P[k + 1] = d.pos[1]; P[k + 2] = d.pos[2] - o.z; P[k + 3] = d.radius;
      T[k] = d.t0 - SIM_EPOCH; T[k + 1] = d.life || 0; T[k + 2] = d.type; T[k + 3] = d.seed || 0;
      Q[k] = p[0] || 0; Q[k + 1] = p[1] || 0; Q[k + 2] = p[2] || 0; Q[k + 3] = p[3] || 0;
      C[k] = c[0]; C[k + 1] = c[1]; C[k + 2] = c[2]; C[k + 3] = d.alpha != null ? d.alpha : 1;
    }
    this.aPosR.needsUpdate = this.aTime.needsUpdate = this.aParam.needsUpdate = this.aColor.needsUpdate = true;
    this.count = n;
    this.mesh.geometry.instanceCount = n;
    this.mesh.visible = n > 0;
  }

  dispose() { this.app.world.remove(this.mesh); this.mesh.geometry.dispose(); this.material.dispose(); }
}
