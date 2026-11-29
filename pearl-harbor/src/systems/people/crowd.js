// People - the crowd renderer: instanced low-poly figures animated entirely in the vertex shader.
//
// Draw calls: hero figures, mid figures, far figures, ground decals (sun shadow blobs + water ripples), boats = 5.
// Every figure vertex carries (bone, part, hat ring); every instance carries position + scale, orientation, two clips with
// their phases and a blend weight, dress / hat / prop ids, oil, skin tone, variation.  The pose of each bone comes from
// the float texture baked from the analytic clip functions in crowd_clips.js (two samples per clip, nlerp).
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { BONE, NBONES, NS, ROWS_PER_CLIP, NCLIPS, bakePoseTexture } from './crowd_clips.js';
import { DRESS_LIST, PROPS } from './behaviours.js';

const TAU = Math.PI * 2;
const PART = { skin: 0, shirt: 1, trousers: 2, shoes: 3, hat: 4, hair: 5, prop: 6, forearm: 7, shin: 8, headFar: 9 };

/** dress colours (sRGB hex): shirt, trousers, hat, shoes + flags [long sleeves, long trousers, varied shirt, shod]. Order = DRESS_LIST. */
export const DRESS_COLORS = {
  navy_whites:    [0xe6e3d8, 0xe2dfd3, 0xebe8de, 0x1c1b1a, 1, 1, 0, 1],
  skivvies:       [0xe2dfd4, 0xdcd9ce, 0xe6e3d8, 0x8a6a52, 0, 0, 0, 0],
  dungarees:      [0x7f97ad, 0x35435c, 0xe6e3d8, 0x1c1b1a, 1, 1, 0, 1],
  navy_khaki:     [0xb09a6e, 0xab9568, 0xb09a6e, 0x4a3323, 1, 1, 0, 1],
  army_khaki:     [0xa8925f, 0xa38d5b, 0xa08a58, 0x4a3323, 1, 1, 0, 1],
  marine_khaki:   [0xa58d5a, 0xa08856, 0x8f7a4c, 0x3d2a1d, 1, 1, 0, 1],
  band:           [0xe6e3d8, 0xe2dfd3, 0xebe8de, 0x1c1b1a, 1, 1, 0, 1],
  civilian_m:     [0xa9b4b0, 0x6b6a5e, 0xb9a57c, 0x3a2a20, 0, 1, 1, 1],
  civilian_f:     [0xb8a8a0, 0xb8a8a0, 0xd8cfb8, 0x4a3a30, 0, 0, 1, 1],
  jp_deck:        [0xdcd8c8, 0xd6d2c2, 0xdcd8c8, 0x2a2622, 1, 1, 0, 1],
  jp_aircrew:     [0x5e4a31, 0x66523a, 0x3b2a1c, 0x2a1e16, 1, 1, 0, 1],
  nurse:          [0xe8e6de, 0xe8e6de, 0xeeece4, 0xdedbd0, 0, 0, 0, 1],
  dark_uniform:   [0x232a3a, 0x20263a, 0x1e2433, 0x161514, 1, 1, 0, 1],
  officer_whites: [0xe9e6dc, 0xe6e3d8, 0xece9e0, 0xdedbd0, 1, 1, 0, 1],
  coveralls:      [0x54698a, 0x4a5f80, 0x54698a, 0x2a2420, 1, 1, 0, 1],
  pyjamas:        [0x8d7dab, 0x8777a6, 0x8d7dab, 0x8a6a52, 1, 1, 0, 0],
  evening:        [0xe4e1d8, 0x1d1c1e, 0x1d1c1e, 0x141313, 1, 1, 0, 1],
  army_helmet:    [0xa8925f, 0xa38d5b, 0x4f4d36, 0x4a3323, 1, 1, 0, 1],
};
const PROP_DIM = { none: [0, 0, 0], cap: [0.2, 0.055, 0.2], rifle: [0.045, 0.075, 1.1], box: [0.42, 0.24, 0.3], instrument: [0.15, 0.15, 0.46], oar: [0.07, 0.05, 3.2], plank: [1.35, 0.05, 0.3], shell: [0.09, 0.09, 0.42], stretcher: [0.56, 0.05, 2.1], hose: [0.07, 0.07, 1.5] };
const PROP_COL = { none: 0x000000, cap: 0xebe8de, rifle: 0x3a2a1c, box: 0x5d5a3c, instrument: 0xb08a2e, oar: 0x9a8560, plank: 0x7a6a4c, shell: 0xa88a3a, stretcher: 0x8f8560, hose: 0x8a8578 };

// ---------------------------------------------------------------------------------------------------------------
// figure geometry
// ---------------------------------------------------------------------------------------------------------------
function builder() {
  const P = [], N = [], I = [], idx = [];
  const b = {
    P, N, I, idx,
    v(x, y, z, nx, ny, nz, bone, part, hat = 0) { const l = Math.hypot(nx, ny, nz) || 1; P.push(x, y, z); N.push(nx / l, ny / l, nz / l); I.push(bone, part, hat); return P.length / 3 - 1; },
    /** rings top -> bottom: [y, rx, rz, cx = 0, cz = 0, part?]; n sides */
    loft(bone, part, rings, n, capTop, capBot, o = {}) {
      const rot = n === 4 ? Math.PI / 4 : (o.rot || 0), k = n === 4 ? 1.27 : n === 3 ? 1.45 : 1, base = [];
      rings.forEach((r) => {
        base.push(P.length / 3);
        for (let i = 0; i < n; i++) { const a = (i / n) * TAU + rot, c = Math.cos(a), s = Math.sin(a); b.v((r[3] || 0) + c * r[1] * k, r[0], (r[4] || 0) + s * r[2] * k, c * r[2], 0, s * r[1], bone, r[5] != null ? r[5] : part); }
      });
      for (let ri = 0; ri < rings.length - 1; ri++) for (let i = 0; i < n; i++) { const a = base[ri] + i, c = base[ri] + (i + 1) % n, d = base[ri + 1] + i, e = base[ri + 1] + (i + 1) % n; idx.push(a, c, d, c, e, d); }
      if (capTop) { const r = rings[0], cI = b.v(r[3] || 0, r[0] + (o.dome || 0), r[4] || 0, 0, 1, 0, bone, r[5] != null ? r[5] : part); for (let i = 0; i < n; i++) idx.push(cI, base[0] + (i + 1) % n, base[0] + i); }
      if (capBot) { const L = rings.length - 1, r = rings[L], cI = b.v(r[3] || 0, r[0], r[4] || 0, 0, -1, 0, bone, r[5] != null ? r[5] : part); for (let i = 0; i < n; i++) idx.push(cI, base[L] + i, base[L] + (i + 1) % n); }
    },
    box(bone, part, x0, x1, y0, y1, z0, z1, yFront) {
      const yf = yFront != null ? yFront : y1, c = [[x0, y0, z0], [x1, y0, z0], [x1, yf, z0], [x0, yf, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, s = P.length / 3;
      for (const p of c) b.v(p[0], p[1], p[2], (p[0] - cx) / (x1 - x0), (p[1] - cy) / (y1 - y0), (p[2] - cz) / (z1 - z0), bone, part);
      for (const f of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [3, 7, 6, 2], [0, 4, 7, 3], [1, 2, 6, 5]]) idx.push(s + f[0], s + f[1], s + f[2], s + f[0], s + f[2], s + f[3]);
    },
    hat(n) { // unit rings shaped per hat type in the shader: ring 1 brim, 2 crown base, 3 crown top, 4 centre
      const base = [];
      for (let ring = 1; ring <= 3; ring++) { base.push(P.length / 3); for (let i = 0; i < n; i++) { const a = (i / n) * TAU + (n === 4 ? Math.PI / 4 : 0); b.v(Math.cos(a), 0, Math.sin(a), Math.cos(a), ring === 1 ? 0.9 : 0.5, Math.sin(a), BONE.head, PART.hat, ring); } }
      for (let ri = 0; ri < 2; ri++) for (let i = 0; i < n; i++) { const a = base[ri] + i, c = base[ri] + (i + 1) % n, d = base[ri + 1] + i, e = base[ri + 1] + (i + 1) % n; idx.push(a, d, c, c, d, e); }
      const cI = b.v(0, 0, 0, 0, 1, 0, BONE.head, PART.hat, 4); for (let i = 0; i < n; i++) idx.push(cI, base[2] + (i + 1) % n, base[2] + i);
    },
    geometry() {
      const g = new THREE.InstancedBufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('aInfo', new THREE.Float32BufferAttribute(I, 3));
      g.setIndex(idx); g.userData.triangles = idx.length / 3;
      return g;
    },
  };
  return b;
}

/** level 0 hero (~330 triangles), 1 mid (~120), 2 far (~38). */
export function buildFigureGeometry(level) {
  const b = builder(), B = BONE, T = PART;
  if (level === 2) {
    b.loft(B.torso, T.shirt, [[1.46, 0.17, 0.105], [0.9, 0.15, 0.1, 0, 0, T.trousers]], 4);
    b.loft(B.head, T.headFar, [[1.76, 0.08, 0.09, 0, -0.01], [1.5, 0.068, 0.078, 0, -0.01, T.skin]], 4, true);
    for (const s of [-1, 1]) {
      b.loft(s < 0 ? B.ulegL : B.ulegR, T.trousers, [[0.95, 0.085, 0.09, s * 0.085], [0.02, 0.05, 0.065, s * 0.085, 0, T.shin]], 3);
      const bone = s < 0 ? B.uarmL : B.uarmR, x = s * 0.21, i0 = b.P.length / 3;     // arms: one quad each
      b.v(x, 1.44, -0.05, s, 0, 0, bone, T.shirt); b.v(x, 1.44, 0.05, s, 0, 0, bone, T.shirt); b.v(x, 0.8, 0.04, s, 0, 0, bone, T.forearm); b.v(x, 0.8, -0.04, s, 0, 0, bone, T.forearm);
      b.idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3);
    }
    return b.geometry();
  }
  const hero = level === 0, nT = hero ? 6 : 4, nL = hero ? 5 : 4, nA = hero ? 5 : 3;
  // trunk
  if (hero) {
    const rot = { rot: Math.PI / 6 };   // hexagons with a flat front and back
    b.loft(B.pelvis, T.trousers, [[1.09, 0.142, 0.1], [0.98, 0.165, 0.115], [0.85, 0.12, 0.095]], nT, false, true, rot);
    b.loft(B.torso, T.shirt, [[1.47, 0.09, 0.07], [1.43, 0.2, 0.105], [1.27, 0.176, 0.118], [1.05, 0.145, 0.1]], nT, true, false, rot);
    b.loft(B.head, T.skin, [[1.7, 0.086, 0.1, 0, -0.012], [1.625, 0.083, 0.096, 0, -0.014], [1.555, 0.062, 0.076, 0, -0.022], [1.45, 0.056, 0.058]], nT, false, false, rot);
    b.loft(B.head, T.hair, [[1.75, 0.07, 0.082, 0, -0.008], [1.695, 0.089, 0.103, 0, -0.01]], nT, true, false, { rot: Math.PI / 6, dome: 0.02 });
  } else {
    b.loft(B.pelvis, T.trousers, [[1.08, 0.15, 0.1], [0.86, 0.145, 0.1]], nT, false, true);
    b.loft(B.torso, T.shirt, [[1.47, 0.09, 0.07], [1.42, 0.18, 0.1], [1.05, 0.14, 0.095]], nT, true, false);
    b.loft(B.head, T.hair, [[1.76, 0.06, 0.07, 0, -0.01], [1.7, 0.08, 0.092, 0, -0.012, T.skin], [1.55, 0.06, 0.075, 0, -0.018, T.skin]], nT, true, true);
  }
  for (const s of [-1, 1]) {
    const ax = s * 0.195, lx = s * 0.085, ua = s < 0 ? B.uarmL : B.uarmR, ul = s < 0 ? B.ulegL : B.ulegR;
    if (hero) {
      b.loft(ua, T.shirt, [[1.46, 0.055, 0.06, ax], [1.3, 0.052, 0.054, ax], [1.115, 0.042, 0.045, ax]], nA, true, false);
      b.loft(ua + 1, T.forearm, [[1.15, 0.042, 0.044, ax], [0.862, 0.031, 0.033, ax]], nA);
      b.loft(ua + 2, T.skin, [[0.878, 0.026, 0.036, ax], [0.76, 0.028, 0.042, ax]], 4, false, true);
      b.loft(ul, T.trousers, [[0.95, 0.084, 0.092, lx], [0.49, 0.056, 0.06, lx]], nL);
      b.loft(ul + 1, T.shin, [[0.535, 0.056, 0.06, lx], [0.36, 0.053, 0.059, lx, 0.008], [0.09, 0.037, 0.041, lx]], nL);
      b.box(ul + 2, T.shoes, lx - 0.046, lx + 0.046, 0, 0.1, -0.19, 0.064, 0.05);
    } else {
      b.loft(ua, T.shirt, [[1.45, 0.05, 0.055, ax], [1.115, 0.04, 0.043, ax]], nA, true, false);
      b.loft(ua + 1, T.forearm, [[1.15, 0.04, 0.042, ax], [0.86, 0.032, 0.034, ax], [0.72, 0.026, 0.034, ax, 0, T.skin]], nA);
      b.loft(ul, T.trousers, [[0.95, 0.08, 0.088, lx], [0.49, 0.054, 0.058, lx]], nL);
      b.loft(ul + 1, T.shin, [[0.535, 0.054, 0.058, lx], [0.08, 0.04, 0.05, lx]], nL);
      b.box(ul + 2, T.shoes, lx - 0.046, lx + 0.046, 0, 0.09, -0.18, 0.06, 0.05);
    }
  }
  b.hat(hero ? 6 : 4);
  b.box(B.prop, T.prop, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5);
  return b.geometry();
}

// ---------------------------------------------------------------------------------------------------------------
// shaders
// ---------------------------------------------------------------------------------------------------------------
const ND = DRESS_LIST.length, NP = PROPS.length;
const glVec3 = (a) => `vec3(${a.map((v) => v.toFixed(4)).join(',')})`;
const lin = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
// hat shapes: radius / height of the brim, crown-base and crown-top rings (m), per hat type (HATS order)
const HAT_R = [[0, 0, 0], [0.108, 0.094, 0.078], [0.168, 0.1, 0.062], [0.1, 0.097, 0.086], [0.098, 0.1, 0.075], [0.172, 0.092, 0.076], [0.072, 0.072, 0.064]];
const HAT_H = [[-0.1, -0.1, -0.1], [0.042, -0.005, 0.07], [-0.012, 0.012, 0.066], [-0.012, -0.01, 0.058], [-0.1, -0.02, 0.05], [-0.004, 0.002, 0.082], [0.02, 0.02, 0.06]];

const VERT = /* glsl */`
${VERT_PARS}
uniform sampler2D uPose;
uniform vec3 uDress[${ND * 4}];
uniform vec4 uDressFlags[${ND}];
uniform float uFat;
attribute vec3 aInfo;
attribute vec4 iPos; attribute vec4 iQuat; attribute vec4 iAnim; attribute vec4 iMisc; attribute vec4 iAux;
varying vec3 vNormal; varying vec3 vColor; varying float vSub;
const vec3 HAT_R[7] = vec3[7](${HAT_R.map(glVec3).join(',')});
const vec3 HAT_H[7] = vec3[7](${HAT_H.map(glVec3).join(',')});
const vec3 PROP_DIM[${NP}] = vec3[${NP}](${PROPS.map((n) => glVec3(PROP_DIM[n])).join(',')});
const vec3 PROP_COL[${NP}] = vec3[${NP}](${PROPS.map((n) => glVec3(lin(PROP_COL[n]))).join(',')});
vec3 qrot(vec4 q, vec3 v) { return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
void boneAt(float clip, float ph, int bone, out vec4 q, out vec4 tr) {
  float fr = clamp(ph, 0.0, 1.0) * ${NS}.0, f0 = min(floor(fr), ${NS - 1}.0), f = fr - f0;
  int row = int(clip + 0.5) * ${ROWS_PER_CLIP} + int(f0), col = bone * 2;
  vec4 q0 = texelFetch(uPose, ivec2(col, row), 0), q1 = texelFetch(uPose, ivec2(col, row + 1), 0);
  if (dot(q0, q1) < 0.0) q1 = -q1;
  q = normalize(mix(q0, q1, f));
  tr = mix(texelFetch(uPose, ivec2(col + 1, row), 0), texelFetch(uPose, ivec2(col + 1, row + 1), 0), f);
}
void main() {
  int bone = int(aInfo.x + 0.5), part = int(aInfo.y + 0.5);
  int hat = int(mod(iMisc.z, 16.0) + 0.5), prop = int(floor(iMisc.z / 16.0) + 0.5), dress = int(iMisc.y + 0.5);
  vec3 rest = position, nrm = normal;
  if (aInfo.z > 0.5) {
    vec3 R = HAT_R[hat], Hh = HAT_H[hat];
    float r = aInfo.z < 1.5 ? R.x : aInfo.z < 2.5 ? R.y : aInfo.z < 3.5 ? R.z : 0.0, h = aInfo.z < 1.5 ? Hh.x : aInfo.z < 2.5 ? Hh.y : Hh.z;
    rest = vec3(position.x * r, 1.705 + h, position.z * r * 1.13 - 0.012);
  }
  if (part == 6) rest = position * PROP_DIM[prop];
  vec4 qa, ta; boneAt(iAnim.x, iAnim.y, bone, qa, ta);
  vec3 p = qrot(qa, rest * ta.w) + ta.xyz, n = qrot(qa, nrm);
  if (iMisc.x > 0.004) {
    vec4 qb, tb; boneAt(iAnim.z, iAnim.w, bone, qb, tb);
    p = mix(p, qrot(qb, rest * tb.w) + tb.xyz, iMisc.x); n = mix(n, qrot(qb, nrm), iMisc.x);
  }
  p = qrot(iQuat, p * iPos.w);
  if (uFat > 0.0) { // far figures: thicken as they shrink toward a pixel so that a distant crowd does not sparkle away
    float dist = length((modelMatrix * vec4(iPos.xyz, 1.0)).xyz - cameraPosition) * uFat;
    float k = smoothstep(220.0, 900.0, dist); p.xz *= 1.0 + 1.1 * k; p.y *= 1.0 + 0.3 * k;
  }
  vSub = iAux.w > 0.5 ? p.y + 0.03 : 1.0;
  vNormal = qrot(iQuat, n);
  // colour
  vec4 fl = uDressFlags[dress];
  vec3 shirt = uDress[dress * 4], trousers = uDress[dress * 4 + 1], hatc = uDress[dress * 4 + 2], shoes = uDress[dress * 4 + 3];
  float v = iAux.z;
  if (fl.z > 0.5) { vec3 hue = 0.5 + 0.5 * cos(6.2832 * (v * 3.0 + vec3(0.0, 0.33, 0.67))); shirt = mix(shirt, hue * hue, 0.42) * (0.55 + 0.6 * fract(v * 5.3)); if (fl.y < 0.5) trousers = shirt; }
  vec3 skin = mix(vec3(0.62, 0.36, 0.24), vec3(0.2, 0.1, 0.06), smoothstep(0.55, 1.0, iAux.y)) * (0.85 + 0.3 * fract(iAux.y * 9.1));
  vec3 hair = mix(vec3(0.03, 0.022, 0.016), vec3(0.16, 0.1, 0.05), step(0.8, fract(v * 3.7)));
  vec3 col = part == 0 ? skin : part == 1 ? shirt : part == 2 ? trousers : part == 3 ? (fl.w > 0.5 ? shoes : skin) : part == 4 ? hatc : part == 5 ? hair
    : part == 6 ? (prop == 1 ? hatc : PROP_COL[prop]) : part == 7 ? (fl.x > 0.5 ? shirt : skin) : part == 8 ? (fl.y > 0.5 ? trousers : skin) : (hat > 0 ? hatc : hair);
  col *= 0.93 + 0.14 * fract(v * 7.7);
  col = mix(col, vec3(0.012, 0.011, 0.01), iAux.x * (part == 6 ? 0.3 : 0.93));
  vColor = col;
  vec4 mvPosition = modelViewMatrix * vec4(p + iPos.xyz, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${VERT_END}
}`;
const FRAG = /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
varying vec3 vNormal; varying vec3 vColor; varying float vSub;
void main() {
  if (vSub < 0.0) discard;
  ${FRAG_BEGIN}
  vec3 n = normalize(vNormal);
  vec3 col = vColor * phIrradianceWrap(n, 0.22);
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_END}
}`;

const DECAL_VERT = /* glsl */`
${VERT_PARS}
attribute vec4 iD0; attribute vec4 iD1;
varying vec2 vUv; varying vec3 vK;
void main() {
  vUv = position.xz; vK = vec3(iD1.x, iD1.z, iD1.w);
  float c = cos(iD1.y), s = sin(iD1.y);
  vec2 q = vec2(position.x * iD0.w * iD1.w + (iD1.x < 0.5 ? 0.5 * iD0.w * iD1.w - 0.12 : 0.0), position.z * iD0.w);
  vec4 mvPosition = modelViewMatrix * vec4(iD0.x + q.x * c - q.y * s, iD0.y, iD0.z + q.x * s + q.y * c, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${VERT_END}
}`;
const DECAL_FRAG = /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
uniform float uTime;
varying vec2 vUv; varying vec3 vK;
void main() {
  ${FRAG_BEGIN}
  float r = length(vUv) * 2.0;
  if (r > 1.0) discard;
  vec3 col; float a;
  if (vK.x < 0.5) { a = vK.y * pow(1.0 - r, 0.8) * 1.3; col = vec3(0.0); }
  else { float w = 0.5 + 0.5 * sin(r * 11.0 - uTime * 3.2 + vK.z * 40.0); a = vK.y * w * w * smoothstep(1.0, 0.55, r) * smoothstep(0.12, 0.4, r); col = vec3(0.75) * phIrradiance(vec3(0.0, 1.0, 0.0)); }
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  ${FRAG_END}
}`;

const BOAT_VERT = /* glsl */`
${VERT_PARS}
attribute vec3 color;
attribute vec4 iB0; attribute vec4 iB1;
varying vec3 vNormal; varying vec3 vColor;
void main() {
  float c = cos(iB1.x), s = sin(iB1.x), L = iB0.w;
  vec3 p = vec3(position.x * L, position.y * (0.6 + L * 0.035), position.z * L);
  vec3 w = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) + iB0.xyz;
  vNormal = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c); vColor = color;
  vec4 mvPosition = modelViewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${VERT_END}
}`;
const BOAT_FRAG = /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
varying vec3 vNormal; varying vec3 vColor;
void main() {
  ${FRAG_BEGIN}
  vec3 n = normalize(vNormal);
  gl_FragColor = vec4(vColor * phIrradianceWrap(n, 0.5), 1.0);
  ${FRAG_END}
}`;

function boatGeometry() {
  // open pulling boat / launch, unit length along z (bow -0.5), y in metres: gunwale ~0.75, bottom boards 0.18, keel -0.35
  const P = [], N = [], Cc = [], idx = [], hull = lin(0x6f7376), wood = lin(0x7d6a4a);
  const st = [[-0.5, 0.004, 0.95], [-0.42, 0.06, 0.86], [-0.25, 0.108, 0.78], [0.05, 0.125, 0.74], [0.32, 0.118, 0.75], [0.5, 0.09, 0.8]];
  const v = (x, y, z, nx, ny, nz, c) => { P.push(x, y, z); N.push(nx, ny, nz); Cc.push(c[0], c[1], c[2]); return P.length / 3 - 1; };
  const rows = st.map(([z, hb, top]) => [v(-hb, top, z, -1, 0.2, 0, hull), v(-hb * 0.8, -0.05, z, -0.8, -0.6, 0, hull), v(0, -0.35, z, 0, -1, 0, hull), v(hb * 0.8, -0.05, z, 0.8, -0.6, 0, hull), v(hb, top, z, 1, 0.2, 0, hull)]);
  for (let i = 0; i < rows.length - 1; i++) for (let k = 0; k < 4; k++) { const a = rows[i][k], b = rows[i][k + 1], c = rows[i + 1][k], d = rows[i + 1][k + 1]; idx.push(a, c, b, b, c, d); }
  const L = rows.length - 1; idx.push(rows[L][0], rows[L][1], rows[L][2], rows[L][0], rows[L][2], rows[L][4], rows[L][2], rows[L][3], rows[L][4]);   // transom
  const fl = st.map(([z, hb]) => [v(-hb * 0.86, 0.18, z, 0, 1, 0, wood), v(hb * 0.86, 0.18, z, 0, 1, 0, wood)]);
  for (let i = 0; i < fl.length - 1; i++) idx.push(fl[i][0], fl[i + 1][0], fl[i][1], fl[i][1], fl[i + 1][0], fl[i + 1][1]);
  for (const z of [-0.3, -0.16, -0.02, 0.12, 0.26]) { const hb = 0.118, a = v(-hb, 0.56, z - 0.012, 0, 1, 0, wood), b = v(hb, 0.56, z - 0.012, 0, 1, 0, wood), c = v(-hb, 0.56, z + 0.012, 0, 1, 0, wood), d = v(hb, 0.56, z + 0.012, 0, 1, 0, wood); idx.push(a, c, b, b, c, d); }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  g.setIndex(idx); g.userData.triangles = idx.length / 3;
  return g;
}

// ---------------------------------------------------------------------------------------------------------------
// the crowd
// ---------------------------------------------------------------------------------------------------------------
function inst(g, name, cap, size = 4) { const a = new THREE.InstancedBufferAttribute(new Float32Array(cap * size), size); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(name, a); return a; }

/**
 * createCrowd(app, { cap }) -> crowd
 *   crowd.begin(anchor)                         start a frame; anchor = Vector3 (global) near the camera
 *   crowd.add(level, O, person)                 O = evalPerson output; level 0 hero / 1 mid / 2 far
 *   crowd.decal(type, x, y, z, size, yaw, alpha, stretch)      type 0 shadow, 1 ripple
 *   crowd.boat(x, y, z, length, headingRad)
 *   crowd.end()                                 upload
 */
export function createCrowd(app, o = {}) {
  const cap = o.cap || 4000, caps = [Math.min(cap, o.heroCap || 500), Math.min(cap, o.midCap || 1600), cap];
  const pose = bakePoseTexture();
  const tex = new THREE.DataTexture(pose.data, pose.width, pose.height, THREE.RGBAFormat, THREE.FloatType);
  tex.minFilter = tex.magFilter = THREE.NearestFilter; tex.generateMipmaps = false; tex.needsUpdate = true;
  const dress = new Float32Array(ND * 12), flags = new Float32Array(ND * 4);
  DRESS_LIST.forEach((n, i) => { const d = DRESS_COLORS[n]; for (let k = 0; k < 4; k++) dress.set(lin(d[k]), i * 12 + k * 3); flags.set(d.slice(4, 8), i * 4); });
  const mkMat = (fat) => new THREE.ShaderMaterial({ name: 'ph-crowd', uniforms: app.makeUniforms({ uPose: { value: tex }, uDress: { value: dress }, uDressFlags: { value: flags }, uFat: { value: fat } }), vertexShader: VERT, fragmentShader: FRAG, fog: true, side: THREE.DoubleSide });
  const mat = mkMat(0), matFar = mkMat(1);
  const root = new THREE.Group(); root.name = 'people';
  const levels = [0, 1, 2].map((lv) => {
    const g = buildFigureGeometry(lv), L = { g, n: 0, cap: caps[lv], tris: g.userData.triangles };
    L.pos = inst(g, 'iPos', L.cap); L.quat = inst(g, 'iQuat', L.cap); L.anim = inst(g, 'iAnim', L.cap); L.misc = inst(g, 'iMisc', L.cap); L.aux = inst(g, 'iAux', L.cap);
    L.mesh = new THREE.Mesh(g, lv === 2 ? matFar : mat); L.mesh.frustumCulled = false; L.mesh.name = 'people-lod' + lv; g.instanceCount = 0; root.add(L.mesh);
    return L;
  });
  // decals
  const dg = new THREE.InstancedBufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3)); dg.setIndex([0, 2, 1, 0, 3, 2]);
  const dcap = Math.min(cap, 1400), d0 = inst(dg, 'iD0', dcap), d1 = inst(dg, 'iD1', dcap);
  const dmat = new THREE.ShaderMaterial({ name: 'ph-crowd-decal', uniforms: app.makeUniforms({}), vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const decals = new THREE.Mesh(dg, dmat); decals.frustumCulled = false; decals.renderOrder = 3; decals.name = 'people-decals'; dg.instanceCount = 0; root.add(decals);
  // boats
  const bg = boatGeometry(), bcap = 64, b0 = inst(bg, 'iB0', bcap), b1 = inst(bg, 'iB1', bcap);
  const bmat = new THREE.ShaderMaterial({ name: 'ph-crowd-boat', uniforms: app.makeUniforms({}), vertexShader: BOAT_VERT, fragmentShader: BOAT_FRAG, fog: true, side: THREE.DoubleSide });
  const boats = new THREE.Mesh(bg, bmat); boats.frustumCulled = false; boats.name = 'people-boats'; bg.instanceCount = 0; root.add(boats);
  app.world.add(root);

  let ax = 0, ay = 0, az = 0, nd = 0, nb = 0;
  const crowd = {
    root, levels, cap, caps, material: mat, materialFar: matFar, texture: tex, triangles: [0, 1, 2].map((i) => levels[i].tris), stats: { hero: 0, mid: 0, far: 0, decals: 0, boats: 0, triangles: 0, calls: 0 },
    begin(anchor) { ax = anchor.x; ay = anchor.y; az = anchor.z; root.position.set(ax, ay, az); levels[0].n = levels[1].n = levels[2].n = 0; nd = 0; nb = 0; },
    /** true when the level (or a coarser one) still has room */
    add(level, O, p) {
      let L = levels[level];
      while (L.n >= L.cap) { if (level >= 2) return false; L = levels[++level]; }
      const i = L.n++ * 4, a = L.pos.array, q = L.quat.array, an = L.anim.array, m = L.misc.array, x = L.aux.array;
      a[i] = O.x - ax; a[i + 1] = O.y - ay; a[i + 2] = O.z - az; a[i + 3] = p.scale;
      q[i] = O.qx; q[i + 1] = O.qy; q[i + 2] = O.qz; q[i + 3] = O.qw;
      an[i] = O.cA; an[i + 1] = O.pA; an[i + 2] = O.cB; an[i + 3] = O.pB;
      m[i] = O.blend; m[i + 1] = p.dress; m[i + 2] = O.hat + 16 * O.prop; m[i + 3] = 0;
      x[i] = O.oil; x[i + 1] = p.skin; x[i + 2] = p.v; x[i + 3] = O.water > 0 ? 1 : 0;
      return true;
    },
    decal(type, x, y, z, size, yaw, alpha, stretch) {
      if (nd >= dcap) return; const i = nd++ * 4, a = d0.array, b = d1.array;
      a[i] = x - ax; a[i + 1] = y - ay; a[i + 2] = z - az; a[i + 3] = size; b[i] = type; b[i + 1] = yaw; b[i + 2] = alpha; b[i + 3] = stretch;
    },
    boat(x, y, z, length, heading) {
      if (nb >= bcap) return; const i = nb++ * 4;
      b0.array[i] = x - ax; b0.array[i + 1] = y - ay; b0.array[i + 2] = z - az; b0.array[i + 3] = length; b1.array[i] = heading;
    },
    end() {
      let tris = 0, calls = 0;
      for (const L of levels) {
        L.g.instanceCount = L.n; L.mesh.visible = L.n > 0;
        if (L.n) { for (const at of [L.pos, L.quat, L.anim, L.misc, L.aux]) { at.clearUpdateRanges(); at.addUpdateRange(0, L.n * 4); at.needsUpdate = true; } tris += L.n * L.tris; calls++; }
      }
      dg.instanceCount = nd; decals.visible = nd > 0; if (nd) { for (const at of [d0, d1]) { at.clearUpdateRanges(); at.addUpdateRange(0, nd * 4); at.needsUpdate = true; } calls++; tris += nd * 2; }
      bg.instanceCount = nb; boats.visible = nb > 0; if (nb) { for (const at of [b0, b1]) { at.clearUpdateRanges(); at.addUpdateRange(0, nb * 4); at.needsUpdate = true; } calls++; tris += nb * bg.userData.triangles; }
      const s = crowd.stats; s.hero = levels[0].n; s.mid = levels[1].n; s.far = levels[2].n; s.decals = nd; s.boats = nb; s.triangles = tris; s.calls = calls;
    },
    dispose() { app.world.remove(root); for (const L of levels) L.g.dispose(); dg.dispose(); bg.dispose(); mat.dispose(); matFar.dispose(); dmat.dispose(); bmat.dispose(); tex.dispose(); },
  };
  void NBONES; void NCLIPS;
  return crowd;
}
