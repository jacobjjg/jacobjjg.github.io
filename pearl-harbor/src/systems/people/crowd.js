// People - the crowd renderer: instanced low-poly figures animated entirely in the vertex shader.
//
// Draw calls: hero figures, mid figures, far figures, ground decals (sun shadow blobs + water ripples), boats = 5.
// Every figure vertex carries (bone, part, hat ring); every instance carries position + scale, orientation, two clips with
// their phases and a blend weight, dress / hat / prop ids, oil, skin tone, variation.  The pose of each bone comes from
// the float texture baked from the analytic clip functions in crowd_clips.js (two samples per clip, nlerp).
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { BONE, NBONES, NS, ROWS_PER_CLIP, NCLIPS, bakePoseTexture } from './crowd_clips.js';
import { DRESS_LIST, DRESS, PROPS } from './behaviours.js';

const TAU = Math.PI * 2;
const PART = { skin: 0, shirt: 1, trousers: 2, shoes: 3, hat: 4, hair: 5, prop: 6, forearm: 7, shin: 8, headFar: 9 };

/** dress colours (sRGB hex): shirt, trousers, hat, shoes + flags [long sleeves, 1 long trousers / 2 skirt, 1 varied shirt / 2 varied cap, shod]. Order = DRESS_LIST. */
export const DRESS_COLORS = {
  navy_whites:    [0xe6e3d8, 0xe2dfd3, 0xebe8de, 0x1c1b1a, 1, 1, 0, 1],
  skivvies:       [0xe2dfd4, 0xdcd9ce, 0xe6e3d8, 0x8a6a52, 0, 0, 0, 0],
  dungarees:      [0x7f97ad, 0x35435c, 0xe6e3d8, 0x1c1b1a, 1, 1, 0, 1],
  navy_khaki:     [0xb7a680, 0xb2a17a, 0xb7a680, 0x4a3323, 1, 1, 0, 1],
  army_khaki:     [0xb3a27a, 0xae9d75, 0xa9986f, 0x4a3323, 1, 1, 0, 1],
  marine_khaki:   [0xb09d72, 0xab986d, 0x8f7a4c, 0x3d2a1d, 1, 1, 0, 1],
  band:           [0xe6e3d8, 0xe2dfd3, 0xebe8de, 0x1c1b1a, 1, 1, 0, 1],
  civilian_m:     [0xa9b4b0, 0x6b6a5e, 0xb9a57c, 0x3a2a20, 0, 1, 1, 1],
  civilian_f:     [0xb8a8a0, 0xb8a8a0, 0xd8cfb8, 0x4a3a30, 0, 2, 1, 1],
  jp_deck:        [0xdcd8c8, 0xd6d2c2, 0xdcd8c8, 0x2a2622, 1, 1, 2, 1],
  jp_aircrew:     [0x5e4a31, 0x66523a, 0x3b2a1c, 0x2a1e16, 1, 1, 0, 1],
  nurse:          [0xe8e6de, 0xe8e6de, 0xeeece4, 0xdedbd0, 0, 2, 0, 1],
  dark_uniform:   [0x232a3a, 0x20263a, 0x1e2433, 0x161514, 1, 1, 0, 1],
  officer_whites: [0xe9e6dc, 0xe6e3d8, 0xece9e0, 0xdedbd0, 1, 1, 0, 1],
  coveralls:      [0x54698a, 0x4a5f80, 0x54698a, 0x2a2420, 1, 1, 0, 1],
  pyjamas:        [0x8d7dab, 0x8777a6, 0x8d7dab, 0x8a6a52, 1, 1, 0, 0],
  evening:        [0xe4e1d8, 0x1d1c1e, 0x1d1c1e, 0x141313, 1, 1, 0, 1],
  army_helmet:    [0xb3a27a, 0xae9d75, 0x4f4d36, 0x4a3323, 1, 1, 0, 1],
};
const GUN_PIVOT_Y = 1.36;      // = crowd_clips.js gunnerPose (pedestal head of the machine-gun mount)
/**
 * Props: up to three boxes each.  d = size (m), o = centre in prop space (the prop bone: -Z forward), c = colour (sRGB hex, or 'hat' =
 * the dress's hat colour), m = mode: 0 rides the prop bone, 1 stays upright at the bone's pivot (gun pedestal), 2 stands in the
 * figure's model space (furniture).
 */
export const PROP_PARTS = {
  none: [],
  cap: [{ d: [0.2, 0.055, 0.2], c: 'hat' }],
  rifle: [{ d: [0.03, 0.03, 0.52], o: [0, 0.012, -0.3], c: 0x1d1c1b }, { d: [0.042, 0.062, 0.62], o: [0, 0, 0], c: 0x43301f }, { d: [0.042, 0.115, 0.27], o: [0, -0.03, 0.42], c: 0x43301f }],
  box: [{ d: [0.42, 0.24, 0.3], c: 0x5d5a3c }],
  instrument: [{ d: [0.075, 0.075, 0.42], c: 0xb08a2e }, { d: [0.17, 0.17, 0.1], o: [0, 0, -0.25], c: 0xb08a2e }],
  oar: [{ d: [0.055, 0.05, 3.2], c: 0x9a8560 }, { d: [0.15, 0.025, 0.7], o: [0, 0, -1.3], c: 0x9a8560 }],
  plank: [{ d: [1.35, 0.05, 0.3], c: 0x7a6a4c }],
  shell: [{ d: [0.09, 0.09, 0.42], c: 0xa88a3a }],
  stretcher: [{ d: [0.5, 0.025, 1.85], c: 0x8f8560 }, { d: [0.035, 0.035, 2.3], o: [-0.265, 0, 0], c: 0x6f5a3c }, { d: [0.035, 0.035, 2.3], o: [0.265, 0, 0], c: 0x6f5a3c }],
  hose: [{ d: [0.07, 0.07, 1.5], c: 0x8a8578 }],
  mg: [{ d: [0.08, 0.08, 1.12], o: [0, 0.02, -0.5], c: 0x232526 }, { d: [0.13, 0.17, 0.44], o: [0, 0, 0.11], c: 0x2c2e2b }, { d: [0.1, GUN_PIVOT_Y - 0.04, 0.1], o: [0, -GUN_PIVOT_Y / 2 - 0.02, 0], c: 0x565b5e, m: 1 }],
  handset: [{ d: [0.045, 0.2, 0.05], c: 0x101010 }],
  desk: [{ d: [1.5, 0.05, 0.78], o: [0, 0.75, -0.66], c: 0x5a4630, m: 2 }, { d: [1.38, 0.72, 0.64], o: [0, 0.36, -0.68], c: 0x3d3122, m: 2 }, { d: [0.42, 0.47, 0.42], o: [0, 0.235, 0.1], c: 0x3d3122, m: 2 }],
};
const NSUB = 3;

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
    box(bone, part, x0, x1, y0, y1, z0, z1, yFront, sub = 0) {
      const yf = yFront != null ? yFront : y1, c = [[x0, y0, z0], [x1, y0, z0], [x1, yf, z0], [x0, yf, z0], [x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]];
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, cz = (z0 + z1) / 2, s = P.length / 3;
      for (const p of c) b.v(p[0], p[1], p[2], (p[0] - cx) / (x1 - x0), (p[1] - cy) / (y1 - y0), (p[2] - cz) / (z1 - z0), bone, part, sub);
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
    b.loft(B.pelvis, T.trousers, [[1.1, 0.15, 0.102], [0.99, 0.17, 0.118], [0.885, 0.16, 0.112]], nT, false, true, rot);     // a hip block the legs emerge from
    b.loft(B.torso, T.shirt, [[1.475, 0.085, 0.07], [1.435, 0.2, 0.108], [1.28, 0.182, 0.122], [1.06, 0.16, 0.108]], nT, true, false, rot);
    // head 0.24 m chin to crown, jaw, chin, neck (the back of the skull is coloured as hair in the shader)
    b.loft(B.head, T.skin, [[1.718, 0.08, 0.098, 0, -0.012], [1.64, 0.085, 0.103, 0, -0.014], [1.57, 0.074, 0.092, 0, -0.022], [1.525, 0.05, 0.064, 0, -0.032], [1.5, 0.056, 0.06, 0, -0.004], [1.43, 0.062, 0.064]], nT, false, false, rot);
    b.loft(B.head, T.hair, [[1.768, 0.066, 0.08, 0, -0.008], [1.714, 0.084, 0.101, 0, -0.011]], nT, true, false, { rot: Math.PI / 6, dome: 0.018 });
  } else {
    b.loft(B.pelvis, T.trousers, [[1.09, 0.15, 0.1], [0.88, 0.158, 0.108]], nT, false, true);
    b.loft(B.torso, T.shirt, [[1.47, 0.09, 0.07], [1.42, 0.185, 0.104], [1.06, 0.155, 0.1]], nT, true, false);
    b.loft(B.head, T.hair, [[1.77, 0.06, 0.072, 0, -0.01], [1.7, 0.082, 0.098, 0, -0.012, T.skin], [1.53, 0.058, 0.074, 0, -0.022, T.skin], [1.44, 0.058, 0.06, 0, 0, T.skin]], nT, true, false);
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
  for (let k = 0; k < NSUB; k++) b.box(B.prop, T.prop, -0.5, 0.5, -0.5, 0.5, -0.5, 0.5, undefined, k);     // prop: three boxes shaped per prop type in the shader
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

// props: per prop type NSUB boxes (size + mode, centre, colour)
const propTab = (f) => PROPS.flatMap((n) => { const P = PROP_PARTS[n] || []; return Array.from({ length: NSUB }, (_, k) => f(P[k] || { d: [0, 0, 0] })); });
const GL_PROP_DIM = propTab((q) => `vec4(${q.d.map((v) => v.toFixed(4)).join(',')},${(q.m || 0).toFixed(1)})`).join(',');
const GL_PROP_OFF = propTab((q) => glVec3(q.o || [0, 0, 0])).join(',');
const GL_PROP_COL = propTab((q) => (q.c === 'hat' ? 'vec3(-1.0)' : glVec3(lin(q.c || 0)))).join(',');

// sun / moon shadow map of the sky system's key light (a DirectionalLight) + the cloud-shadow hook: shared by figures and decals.
// The lookup point is pushed half a metre toward the light instead of along the normal, so the edge of a cast shadow does not move.
const SHADOW_VERT_PARS = /* glsl */`
#include <shadowmap_pars_vertex>
${GLSL_LIGHTING}
`;
const SHADOW_VERT = /* glsl */`
#if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
  {
    vec3 keyDir = dot( uSunColor, vec3( 1.0 ) ) >= dot( uMoonColor, vec3( 1.0 ) ) ? uSunDir : uMoonDir;
    vDirectionalShadowCoord[ 0 ] = directionalShadowMatrix[ 0 ] * ( worldPosition + vec4( keyDir * 0.5, 0.0 ) );
  }
#endif
`;
const SHADOW_FRAG_PARS = /* glsl */`
#include <packing>
#include <lights_pars_begin>
#include <shadowmap_pars_fragment>
#include <shadowmask_pars_fragment>
${GLSL_LIGHTING}
// fraction of the direct sun / moon light that reaches this fragment (shadow map x cloud shadows)
float phDirect() {
  float vis = getShadowMask();
  #if defined( USE_FOG ) && defined( PH_CLOUD_SHADOW )
    vis *= phCloudShadow( vFogViewPos );
  #endif
  return vis;
}
`;

const VERT = /* glsl */`
${VERT_PARS}
${SHADOW_VERT_PARS}
uniform sampler2D uPose;
uniform vec3 uDress[${ND * 4}];
uniform vec4 uDressFlags[${ND}];
uniform float uFat;
attribute vec3 aInfo;
attribute vec4 iPos; attribute vec4 iQuat; attribute vec4 iAnim; attribute vec4 iMisc; attribute vec4 iAux;
varying vec3 vNormal; varying vec3 vColor; varying float vSub;
#ifdef PH_HERO
varying vec3 vRest; varying vec3 vInfo;
#endif
const vec3 HAT_R[7] = vec3[7](${HAT_R.map(glVec3).join(',')});
const vec3 HAT_H[7] = vec3[7](${HAT_H.map(glVec3).join(',')});
const vec4 PROP_DIM[${NP * NSUB}] = vec4[${NP * NSUB}](${GL_PROP_DIM});
const vec3 PROP_OFF[${NP * NSUB}] = vec3[${NP * NSUB}](${GL_PROP_OFF});
const vec3 PROP_COL[${NP * NSUB}] = vec3[${NP * NSUB}](${GL_PROP_COL});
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
  float mode = 0.0; int pk = 0;
  if (part == 4) {
    vec3 R = HAT_R[hat], Hh = HAT_H[hat];
    float r = aInfo.z < 1.5 ? R.x : aInfo.z < 2.5 ? R.y : aInfo.z < 3.5 ? R.z : 0.0, h = aInfo.z < 1.5 ? Hh.x : aInfo.z < 2.5 ? Hh.y : Hh.z;
    rest = vec3(position.x * r, 1.705 + h, position.z * r * 1.13 - 0.012);
  } else if (part == 5 && hat > 0) {
    rest = vec3(position.x * 0.96, min(position.y, 1.7 + (position.y - 1.7) * 0.25), position.z * 0.96);     // hair flattened under headgear
  } else if (part == 7 && uDressFlags[dress].x > 0.5) {
    float cx = sign(position.x) * 0.195; rest = vec3(cx + (position.x - cx) * 1.2, position.y, position.z * 1.2);       // sleeve
  } else if (part == 8 && uDressFlags[dress].y > 0.5 && uDressFlags[dress].y < 1.5) {
    float cx = sign(position.x) * 0.085, k = mix(1.1, 1.3, smoothstep(0.45, 0.08, position.y)); rest = vec3(cx + (position.x - cx) * k, position.y, position.z * k);   // trouser leg (bell-bottomed; a modest flare: more reads as flapping hems at hero range)
  } else if (part == 2 && uDressFlags[dress].y > 1.5 && position.y < 0.96) {
    float cx = sign(position.x) * 0.085, k = mix(1.5, 2.3, smoothstep(0.95, 0.5, position.y)); rest = vec3(cx + (position.x - cx) * k, position.y, position.z * k * 0.92);   // skirt
  } else if (part == 6) {
    pk = prop * ${NSUB} + int(aInfo.z + 0.5);
    rest = position * PROP_DIM[pk].xyz + PROP_OFF[pk]; mode = PROP_DIM[pk].w;
  }
  #ifdef PH_HERO
  vRest = rest; vInfo = vec3(float(part), float(dress), float(hat));
  #endif
  vec4 qa, ta; boneAt(iAnim.x, iAnim.y, bone, qa, ta);
  vec3 p = mode < 0.5 ? qrot(qa, rest * ta.w) + ta.xyz : rest * ta.w + (mode < 1.5 ? ta.xyz : vec3(0.0));
  vec3 n = mode < 0.5 ? qrot(qa, nrm) : nrm;
  if (iMisc.x > 0.004) {
    vec4 qb, tb; boneAt(iAnim.z, iAnim.w, bone, qb, tb);
    vec3 p2 = mode < 0.5 ? qrot(qb, rest * tb.w) + tb.xyz : rest * tb.w + (mode < 1.5 ? tb.xyz : vec3(0.0));
    p = mix(p, p2, iMisc.x); n = mix(n, mode < 0.5 ? qrot(qb, nrm) : nrm, iMisc.x);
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
  if (fl.z > 0.5 && fl.z < 1.5) { vec3 hue = 0.5 + 0.5 * cos(6.2832 * (v * 3.0 + vec3(0.0, 0.33, 0.67))); shirt = mix(shirt, hue * hue, 0.42) * (0.55 + 0.6 * fract(v * 5.3)); if (fl.y < 0.5 || fl.y > 1.5) trousers = shirt; }
  if (fl.z > 1.5) { float hc = fract(v * 11.3); hatc = hc < 0.56 ? hatc : hc < 0.7 ? vec3(0.42, 0.34, 0.2) : hc < 0.83 ? vec3(0.42, 0.045, 0.035) : hc < 0.93 ? vec3(0.6, 0.47, 0.05) : vec3(0.04, 0.1, 0.3); }   // carrier deck crews: coloured caps
  if (hat == 2) hatc = (dress == ${DRESS.army_khaki.id} || dress == ${DRESS.marine_khaki.id} || dress == ${DRESS.army_helmet.id}) ? vec3(0.066, 0.064, 0.036) : vec3(0.1, 0.115, 0.13);   // M1917 steel helmet: olive drab (Army, Marines) or Navy grey
  if (hat == 5 && fl.z < 0.5) hatc = vec3(0.3, 0.22, 0.11);                          // campaign / field hat: olive drab felt
  vec3 skin = mix(vec3(0.62, 0.36, 0.24), vec3(0.2, 0.1, 0.06), smoothstep(0.55, 1.0, iAux.y)) * (0.85 + 0.3 * fract(iAux.y * 9.1));
  vec3 hair = mix(vec3(0.03, 0.022, 0.016), vec3(0.16, 0.1, 0.05), step(0.8, fract(v * 3.7)));
  vec3 pc = PROP_COL[pk];
  vec3 col = part == 0 ? skin : part == 1 ? shirt : part == 2 ? trousers : part == 3 ? (fl.w > 0.5 ? shoes : skin) : part == 4 ? hatc : part == 5 ? hair
    : part == 6 ? (pc.x < 0.0 ? hatc : pc) : part == 7 ? (fl.x > 0.5 ? shirt : skin) : part == 8 ? (fl.y > 0.5 && fl.y < 1.5 ? trousers : skin) : (hat > 0 ? hatc : hair);
  if (part == 0 && bone == ${BONE.head} && normal.z > 0.25 && position.y > 1.6) col = hair;      // the back of the head
  if (part != 6) col *= 0.93 + 0.14 * fract(v * 7.7);
  col = mix(col, vec3(0.012, 0.011, 0.01), iAux.x * (part == 6 ? 0.3 : 0.93));
  vColor = col;
  vec4 worldPosition = modelMatrix * vec4(p + iPos.xyz, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  ${SHADOW_VERT}
  ${VERT_END}
}`;
const FRAG = /* glsl */`
${FRAG_PARS}
${SHADOW_FRAG_PARS}
varying vec3 vNormal; varying vec3 vColor; varying float vSub;
#ifdef PH_HERO
varying vec3 vRest; varying vec3 vInfo;
// r7: hero-range clothing and face detail painted from the rest-pose position (it rides the limbs): belts and buckles, the
// undress jumper's V-neck and collar flap, shirt pockets and button plackets, rolled dungaree cuffs, cloth folds, brows and mouth.
vec3 heroDetail(vec3 c) {
  int part = int(vInfo.x + 0.5), dress = int(vInfo.y + 0.5);
  vec3 r = vRest; float ax = abs(r.x); bool front = r.z < -0.02;
  bool tucked = dress == ${DRESS.dungarees.id} || dress == ${DRESS.navy_khaki.id} || dress == ${DRESS.army_khaki.id} || dress == ${DRESS.marine_khaki.id} || dress == ${DRESS.army_helmet.id} || dress == ${DRESS.civilian_m.id} || dress == ${DRESS.evening.id};
  bool jumper = dress == ${DRESS.navy_whites.id} || dress == ${DRESS.band.id};
  bool khaki = dress == ${DRESS.navy_khaki.id} || dress == ${DRESS.army_khaki.id} || dress == ${DRESS.marine_khaki.id} || dress == ${DRESS.army_helmet.id};
  if (part == 2 || part == 1) {
    if (tucked && r.y > 0.965 && r.y < 1.03) {                                                    // belt, brass (Navy, Army) buckle in front
      c = (khaki && dress != ${DRESS.navy_khaki.id}) ? vec3(0.09, 0.075, 0.045) : vec3(0.035, 0.03, 0.025);
      if (front && ax < 0.03) c = vec3(0.42, 0.33, 0.12);
    }
    if (part == 1 && jumper) {
      if (front && r.y > 1.3 && ax < (r.y - 1.3) * 0.62) c = mix(c, vec3(0.86, 0.84, 0.8), 0.5) * 0.92;   // V-neck over the undershirt
      if (!front && r.y > 1.25 && ax < 0.16 && abs(r.y - 1.255) < 0.012) c *= 0.7;                      // lower edge of the collar flap
      if (abs(r.y - 1.07) < 0.03) c *= 0.88;                                                              // the jumper's waistband
    }
    if (part == 1 && (khaki || dress == ${DRESS.dungarees.id})) {
      if (front && ax > 0.05 && ax < 0.13 && r.y > 1.22 && r.y < 1.34) c *= (r.y > 1.31 ? 0.78 : 0.9);  // breast pockets and flaps
      if (front && ax < 0.008 && r.y < 1.42) c *= 0.8;                                                     // button placket
    }
  }
  if (part == 8 && dress == ${DRESS.dungarees.id} && r.y < 0.14) c = mix(c, vec3(0.42, 0.5, 0.6), 0.55);      // rolled-up cuffs show the lighter inside
  if (part == 2 || part == 8) c *= 1.0 - 0.07 * smoothstep(0.6, 1.0, sin(r.y * 58.0 + r.x * 21.0));          // cloth folds
  if (part == 0 && r.y > 1.55 && front) {
    if (abs(r.y - 1.672) < 0.011 && ax < 0.06) c *= 0.55;                                                 // brows / eye sockets
    if (abs(r.y - 1.592) < 0.006 && ax < 0.025) c *= 0.62;                                                // mouth
  }
  return c;
}
#endif
void main() {
  if (vSub < 0.0) discard;
  ${FRAG_BEGIN}
  vec3 n = normalize(vNormal);
  const float w = 0.22;
  float sN = max((dot(n, uSunDir) + w) / (1.0 + w), 0.0), mN = max((dot(n, uMoonDir) + w) / (1.0 + w), 0.0);
  vec3 alb = vColor;
  #ifdef PH_HERO
  alb = heroDetail(alb);
  #endif
  vec3 col = alb * ((uSunColor * sN + uMoonColor * mN) * phDirect() + phAmbient(n));
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_END}
}`;

// ground decals.  iD0: foot point (xyz) + width (m);  iD1: type (0 standing man's shadow, 1 water ripple, 2 low blob), alpha, seed,
// length (m);  iD2: unit direction of the shadow in the surface;  iD3: surface normal (a deck that lists carries its shadows with it).
const DECAL_VERT = /* glsl */`
${VERT_PARS}
${SHADOW_VERT_PARS}
attribute vec4 iD0; attribute vec4 iD1; attribute vec4 iD2; attribute vec4 iD3;
varying vec4 vUv; varying vec3 vK;
void main() {
  vec3 n = iD3.xyz, u = iD2.xyz, v = cross(n, u);
  float len = iD1.w, w = iD0.w, a, c = position.z * w;
  if ((iD1.x > 0.5 && iD1.x < 1.5) || iD1.x > 2.5) a = position.x * w; else a = (position.x + 0.5) * (len + 0.7) - 0.35;
  vUv = vec4(a, c, len, w); vK = iD1.xyz;
  vec4 worldPosition = modelMatrix * vec4(iD0.xyz + u * a + v * c, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  ${SHADOW_VERT}
  ${VERT_END}
}`;
const DECAL_FRAG = /* glsl */`
${FRAG_PARS}
${SHADOW_FRAG_PARS}
uniform float uTime;
varying vec4 vUv; varying vec3 vK;
void main() {
  ${FRAG_BEGIN}
  vec3 col = vec3(0.0); float a;
  if (vK.x < 0.5) {
    // the shadow of a standing man: legs, trunk, shoulders, neck, head - sharp at the feet, softer toward the head
    float s = vUv.x / max(vUv.z, 0.05), x = abs(vUv.y);
    float hw = s < 0.47 ? mix(0.125, 0.165, s / 0.47) : s < 0.8 ? mix(0.165, 0.21, (s - 0.47) / 0.33) : s < 0.855 ? mix(0.21, 0.06, (s - 0.8) / 0.055) : 0.06;
    float hd = 1.0 - (s - 0.925) * (s - 0.925) / 0.0064;
    if (s > 0.84) hw = max(s < 0.9 ? hw : 0.0, hd > 0.0 ? 0.105 * sqrt(hd) : 0.0);
    float soft = 0.03 + 0.03 * s * min(vUv.z, 6.0);
    a = smoothstep(hw + soft, hw - 0.5 * soft, x) * smoothstep(-0.1, 0.03, vUv.x) * step(s, 1.01);
    a *= vK.y * phDirect();
  } else if (vK.x < 1.5) {
    // a swimmer's disturbance of the surface: broken, uneven rings (angular wobble), faint - not a target painted on the sea
    float r = length(vUv.xy) * 2.0 / vUv.w, an = atan(vUv.y, vUv.x);
    float rw = r * (1.0 + 0.16 * sin(an * 3.0 + vK.z * 17.0) + 0.09 * sin(an * 7.0 - uTime * 0.7 + vK.z * 5.0));
    float wv = 0.5 + 0.5 * sin(rw * 13.0 - uTime * 2.6 + vK.z * 40.0), br = 0.55 + 0.45 * sin(an * 5.0 + rw * 4.0 + vK.z * 9.0);
    a = r > 1.0 ? 0.0 : vK.y * wv * wv * br * smoothstep(1.0, 0.45, r) * smoothstep(0.1, 0.35, r);
    col = vec3(0.6) * phIrradiance(vec3(0.0, 1.0, 0.0));
  } else if (vK.x > 2.5) {
    // r6: a distant swimmer's splashing (type 3): a small soft patch of broken white water that flickers as the arms work, sized
    // by the caller to stay a few pixels wide - at 150-300 m the rings above are under a pixel and the man himself is a dot
    float r = length(vUv.xy) * 2.0 / vUv.w, an = atan(vUv.y, vUv.x);
    float fl = 0.55 + 0.45 * sin(uTime * 3.1 + vK.z * 23.0 + an * 2.0);
    a = vK.y * (1.0 - smoothstep(0.25, 1.0, r * (1.0 + 0.25 * sin(an * 3.0 + vK.z * 11.0)))) * fl;
    col = vec3(0.85) * (phIrradiance(vec3(0.0, 1.0, 0.0)) + phAmbient(vec3(0.0, 1.0, 0.0)));
  } else {
    float r = length(vec2((vUv.x - 0.5 * vUv.z) / (0.5 * vUv.z + 0.3), vUv.y * 2.0 / vUv.w));
    a = vK.y * (1.0 - smoothstep(0.5, 1.0, r)) * phDirect();
  }
  if (a < 0.004) discard;
  gl_FragColor = vec4(col, clamp(a, 0.0, 1.0));
  ${FRAG_END}
}`;

const BOAT_VERT = /* glsl */`
${VERT_PARS}
${SHADOW_VERT_PARS}
attribute vec3 color;
attribute vec4 iB0; attribute vec4 iB1;
varying vec3 vNormal; varying vec3 vColor;
void main() {
  float c = cos(iB1.x), s = sin(iB1.x), L = iB0.w;
#ifdef PH_CAR
  vec3 p = position;          // a car: modelled in metres
#else
  vec3 p = vec3(position.x * L, position.y * (0.6 + L * 0.035), position.z * L);
#endif
  vec3 w = vec3(p.x * c - p.z * s, p.y, p.x * s + p.z * c) + iB0.xyz;
  vNormal = vec3(normal.x * c - normal.z * s, normal.y, normal.x * s + normal.z * c); vColor = color;
  vec4 worldPosition = modelMatrix * vec4(w, 1.0);
  vec4 mvPosition = viewMatrix * worldPosition;
  gl_Position = projectionMatrix * mvPosition;
  ${SHADOW_VERT}
  ${VERT_END}
}`;
const BOAT_FRAG = /* glsl */`
${FRAG_PARS}
${SHADOW_FRAG_PARS}
varying vec3 vNormal; varying vec3 vColor;
void main() {
  ${FRAG_BEGIN}
  vec3 n = normalize(vNormal);
  // wrap-lit like phIrradianceWrap(n, 0.5), with the key light shaded by the shadow map (a boat under a hull) and the clouds
  float sN = max((dot(n, uSunDir) + 0.5) / 1.5, 0.0), mN = max((dot(n, uMoonDir) + 0.5) / 1.5, 0.0);
  gl_FragColor = vec4(vColor * ((uSunColor * sN + uMoonColor * mN) * phDirect() + phAmbient(n)), 1.0);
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

/**
 * A late-1930s four-door sedan in metres, model frame (nose -Z): Welch and Taylor's Buick.  Boxes and octagonal wheels,
 * per-vertex colours (dark paint, glass, black tyres, bright bumpers): it is seen from 30-90 m, in passing.
 */
function carGeometry() {
  const P = [], N = [], Cc = [], idx = [];
  const paint = lin(0x23262b), glass = lin(0x161a1e), tyre = lin(0x0d0d0d), chrome = lin(0x9a9a96), grille = lin(0x55534f);
  const quad = (a, b, c, d, n, col) => { const i = P.length / 3; for (const v of [a, b, c, d]) { P.push(...v); N.push(...n); Cc.push(...col); } idx.push(i, i + 1, i + 2, i, i + 2, i + 3); };
  // box with optional taper of the top face (dxT, dzT0, dzT1 shrink the top in x and at each end)
  const box = (x0, x1, y0, y1, z0, z1, col, o = {}) => {
    const tx = o.tx || 0, tz0 = o.tz0 || 0, tz1 = o.tz1 || 0, top = o.top || col, side = o.side || col;
    const A = [x0, y0, z0], B = [x1, y0, z0], C2 = [x1, y0, z1], D = [x0, y0, z1];
    const E = [x0 + tx, y1, z0 + tz0], F = [x1 - tx, y1, z0 + tz0], G = [x1 - tx, y1, z1 - tz1], H = [x0 + tx, y1, z1 - tz1];
    quad(E, H, G, F, [0, 1, 0], top);
    quad(A, E, F, B, [0, 0.35, -1], o.front || side); quad(C2, G, H, D, [0, 0.35, 1], o.back || side);
    quad(D, H, E, A, [-1, 0.2, 0], side); quad(B, F, G, C2, [1, 0.2, 0], side);
  };
  box(-0.9, 0.9, 0.34, 0.98, -2.42, 2.38, paint, { tz0: 0.12, tz1: 0.25, front: grille });          // body
  box(-0.47, 0.47, 0.98, 1.06, -2.3, -0.75, paint, { tx: 0.06, tz0: 0.1 });                         // bonnet crown
  box(-0.84, 0.84, 0.98, 1.56, -0.62, 1.42, glass, { tx: 0.1, tz0: 0.32, tz1: 0.38, top: paint });  // cabin: glass sides, painted roof
  box(-0.96, -0.66, 0.3, 0.86, -2.2, -1.12, paint, { tx: 0.04, tz0: 0.18, tz1: 0.1 }); box(0.66, 0.96, 0.3, 0.86, -2.2, -1.12, paint, { tx: 0.04, tz0: 0.18, tz1: 0.1 });   // front wings
  box(-0.97, -0.7, 0.3, 0.84, 1.1, 2.12, paint, { tx: 0.04, tz0: 0.1, tz1: 0.2 }); box(0.7, 0.97, 0.3, 0.84, 1.1, 2.12, paint, { tx: 0.04, tz0: 0.1, tz1: 0.2 });       // rear wings
  box(-0.95, 0.95, 0.3, 0.42, -2.6, -2.44, chrome); box(-0.95, 0.95, 0.3, 0.42, 2.4, 2.56, chrome);                                              // bumpers
  for (const [wx, wz] of [[-0.8, -1.62], [0.8, -1.62], [-0.8, 1.6], [0.8, 1.6]]) {                                                               // wheels
    const r = 0.36, hw = 0.11, n = 8, sx = Math.sign(wx), ring = [];
    for (let k = 0; k < n; k++) { const a = (k / n) * Math.PI * 2; ring.push([Math.sin(a) * r, 0.36 + Math.cos(a) * r]); }
    for (let k = 0; k < n; k++) { const [z0, y0] = ring[k], [z1, y1] = ring[(k + 1) % n], a = ((k + 0.5) / n) * Math.PI * 2; quad([wx - hw, y0, wz + z0], [wx - hw, y1, wz + z1], [wx + hw, y1, wz + z1], [wx + hw, y0, wz + z0], [0, Math.cos(a), Math.sin(a)], tyre); }
    const i0 = P.length / 3; for (const [z, y] of ring) { P.push(wx + sx * hw, y, wz + z); N.push(sx, 0, 0); Cc.push(...tyre); }
    for (let k = 1; k < n - 1; k++) idx.push(i0, i0 + k, i0 + k + 1);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N.map((v, i) => v), 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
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
  const lit = (u) => Object.assign(app.makeUniforms(u), THREE.UniformsUtils.clone(THREE.UniformsLib.lights));      // lights: true -> the renderer feeds the key light's shadow map
  const mkMat = (fat, hero = false) => new THREE.ShaderMaterial({ name: 'ph-crowd', defines: hero ? { PH_HERO: 1 } : {}, uniforms: lit({ uPose: { value: tex }, uDress: { value: dress }, uDressFlags: { value: flags }, uFat: { value: fat } }), vertexShader: VERT, fragmentShader: FRAG, fog: true, lights: true, side: THREE.DoubleSide });
  const mat = mkMat(0), matFar = mkMat(1), matHero = app.quality.tier === 'low' ? mat : mkMat(0, true);    // r7: hero detail from medium up
  const root = new THREE.Group(); root.name = 'people';
  const levels = [0, 1, 2].map((lv) => {
    const g = buildFigureGeometry(lv), L = { g, n: 0, cap: caps[lv], tris: g.userData.triangles };
    L.pos = inst(g, 'iPos', L.cap); L.quat = inst(g, 'iQuat', L.cap); L.anim = inst(g, 'iAnim', L.cap); L.misc = inst(g, 'iMisc', L.cap); L.aux = inst(g, 'iAux', L.cap);
    L.mesh = new THREE.Mesh(g, lv === 2 ? matFar : lv === 0 ? matHero : mat); L.mesh.frustumCulled = false; L.mesh.receiveShadow = true; L.mesh.name = 'people-lod' + lv; g.instanceCount = 0; root.add(L.mesh);
    return L;
  });
  // decals
  const dg = new THREE.InstancedBufferGeometry();
  dg.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, 0, -0.5, 0.5, 0, -0.5, 0.5, 0, 0.5, -0.5, 0, 0.5], 3)); dg.setIndex([0, 2, 1, 0, 3, 2]);
  const dcap = Math.min(cap, 1400), d0 = inst(dg, 'iD0', dcap), d1 = inst(dg, 'iD1', dcap), d2 = inst(dg, 'iD2', dcap), d3 = inst(dg, 'iD3', dcap);
  const dmat = new THREE.ShaderMaterial({ name: 'ph-crowd-decal', uniforms: lit({}), vertexShader: DECAL_VERT, fragmentShader: DECAL_FRAG, fog: true, lights: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const decals = new THREE.Mesh(dg, dmat); decals.frustumCulled = false; decals.receiveShadow = true; decals.renderOrder = 3; decals.name = 'people-decals'; dg.instanceCount = 0; root.add(decals);
  // boats
  const bg = boatGeometry(), bcap = 64, b0 = inst(bg, 'iB0', bcap), b1 = inst(bg, 'iB1', bcap);
  const bmat = new THREE.ShaderMaterial({ name: 'ph-crowd-boat', uniforms: lit({}), vertexShader: BOAT_VERT, fragmentShader: BOAT_FRAG, fog: true, lights: true, side: THREE.DoubleSide });
  const boats = new THREE.Mesh(bg, bmat); boats.frustumCulled = false; boats.receiveShadow = true; boats.name = 'people-boats'; bg.instanceCount = 0; root.add(boats);
  // cars (a vehicle prop: Welch and Taylor's Buick); same shader as the boats, modelled in metres
  const cg = carGeometry(), ccap = 8, c0 = inst(cg, 'iB0', ccap), c1 = inst(cg, 'iB1', ccap);
  const cmat = new THREE.ShaderMaterial({ name: 'ph-crowd-car', defines: { PH_CAR: 1 }, uniforms: lit({}), vertexShader: BOAT_VERT, fragmentShader: BOAT_FRAG, fog: true, lights: true, side: THREE.DoubleSide });
  const cars = new THREE.Mesh(cg, cmat); cars.frustumCulled = false; cars.receiveShadow = true; cars.name = 'people-cars'; cg.instanceCount = 0; root.add(cars);
  app.world.add(root);

  let ax = 0, ay = 0, az = 0, nd = 0, nb = 0, nc = 0;
  const crowd = {
    root, levels, cap, caps, material: mat, materialFar: matFar, texture: tex, triangles: [0, 1, 2].map((i) => levels[i].tris), stats: { hero: 0, mid: 0, far: 0, decals: 0, boats: 0, cars: 0, triangles: 0, calls: 0 },
    begin(anchor) { ax = anchor.x; ay = anchor.y; az = anchor.z; root.position.set(ax, ay, az); levels[0].n = levels[1].n = levels[2].n = 0; nd = 0; nb = 0; nc = 0; },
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
    /** type 0 standing shadow / 1 ripple / 2 low blob; (x, y, z) foot point; width, length (m); (ux, uy, uz) unit direction in the surface; (nx, ny, nz) surface normal */
    decal(type, x, y, z, width, alpha, seed, len, ux, uy, uz, nx, ny, nz) {
      if (nd >= dcap) return; const i = nd++ * 4, a = d0.array, b = d1.array, c = d2.array, d = d3.array;
      a[i] = x - ax; a[i + 1] = y - ay; a[i + 2] = z - az; a[i + 3] = width; b[i] = type; b[i + 1] = alpha; b[i + 2] = seed; b[i + 3] = len;
      c[i] = ux; c[i + 1] = uy; c[i + 2] = uz; d[i] = nx; d[i + 1] = ny; d[i + 2] = nz;
    },
    boat(x, y, z, length, heading) {
      if (nb >= bcap) return; const i = nb++ * 4;
      b0.array[i] = x - ax; b0.array[i + 1] = y - ay; b0.array[i + 2] = z - az; b0.array[i + 3] = length; b1.array[i] = heading;
    },
    /** a car standing on the ground at (x, y, z), nose along headingRad (same convention as boat) */
    car(x, y, z, heading) {
      if (nc >= ccap) return; const i = nc++ * 4;
      c0.array[i] = x - ax; c0.array[i + 1] = y - ay; c0.array[i + 2] = z - az; c0.array[i + 3] = 1; c1.array[i] = heading;
    },
    end() {
      let tris = 0, calls = 0;
      for (const L of levels) {
        L.g.instanceCount = L.n; L.mesh.visible = L.n > 0;
        if (L.n) { for (const at of [L.pos, L.quat, L.anim, L.misc, L.aux]) { at.clearUpdateRanges(); at.addUpdateRange(0, L.n * 4); at.needsUpdate = true; } tris += L.n * L.tris; calls++; }
      }
      dg.instanceCount = nd; decals.visible = nd > 0; if (nd) { for (const at of [d0, d1, d2, d3]) { at.clearUpdateRanges(); at.addUpdateRange(0, nd * 4); at.needsUpdate = true; } calls++; tris += nd * 2; }
      bg.instanceCount = nb; boats.visible = nb > 0; if (nb) { for (const at of [b0, b1]) { at.clearUpdateRanges(); at.addUpdateRange(0, nb * 4); at.needsUpdate = true; } calls++; tris += nb * bg.userData.triangles; }
      cg.instanceCount = nc; cars.visible = nc > 0; if (nc) { for (const at of [c0, c1]) { at.clearUpdateRanges(); at.addUpdateRange(0, nc * 4); at.needsUpdate = true; } calls++; tris += nc * cg.userData.triangles; }
      const s = crowd.stats; s.hero = levels[0].n; s.mid = levels[1].n; s.far = levels[2].n; s.decals = nd; s.boats = nb; s.cars = nc; s.triangles = tris; s.calls = calls;
    },
    dispose() { app.world.remove(root); for (const L of levels) L.g.dispose(); dg.dispose(); bg.dispose(); cg.dispose(); mat.dispose(); matFar.dispose(); dmat.dispose(); bmat.dispose(); cmat.dispose(); tex.dispose(); },
  };
  void NBONES; void NCLIPS;
  return crowd;
}
