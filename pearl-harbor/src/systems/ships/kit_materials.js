// Ship construction kit - the small shared material set.
//
//   steel  : painted plating (albedo x vertex paint colour, normal + roughness maps)      opaque
//   deck   : planked wood (true-colour map x vertex tint)                                 opaque
//   detail : alpha cut-out atlas (railings, lattice, portholes, windows, doors)           double sided, alphaTest
//   cloth  : awnings + flags (flutter driven by aAux and uTime)                           double sided
//   lines  : rigging / halyards (distance-faded thin lines)                               transparent
//   far    : far-LOD ships, vertex colours only
//
// All PBR materials are MeshStandardMaterial patched (onBeforeCompile) with: object-space macro weathering that hides
// texture tiling, a waterline scum band, and per-ship burn zones (soot).  A ship that has never been damaged uses the
// shared set; ShipModel.setDamage() gives the ship its own material instances (same GL programs, own burn uniforms).
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { getShipTextures } from './kit_textures.js';

export const MAX_BURN_ZONES = 3;

const FRAG_COMMON = /* glsl */`
varying vec3 vShipPos;
uniform vec4 uBurn[${MAX_BURN_ZONES}];   // x: zone centre z (model m), y: half length (m), z: intensity 0..1, w: unused
float phsSoot = 0.0;
float phsHash(vec3 p){ p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
float phsNoise(vec3 p){
  vec3 i = floor(p), f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(mix(phsHash(i), phsHash(i + vec3(1,0,0)), u.x), mix(phsHash(i + vec3(0,1,0)), phsHash(i + vec3(1,1,0)), u.x), u.y),
             mix(mix(phsHash(i + vec3(0,0,1)), phsHash(i + vec3(1,0,1)), u.x), mix(phsHash(i + vec3(0,1,1)), phsHash(i + vec3(1,1,1)), u.x), u.y), u.z);
}
`;
const FRAG_WEATHER = /* glsl */`
{
  float n1 = phsNoise(vShipPos * 0.085), n2 = phsNoise(vShipPos * vec3(0.9, 0.35, 0.9) + 7.3);
  #ifdef PHS_WEATHER
    diffuseColor.rgb *= (0.86 + 0.2 * n1 + 0.12 * (n2 - 0.5)) * PHS_WEATHER;
  #endif
  #ifdef PHS_WATERLINE
    float wl = smoothstep(1.5, 0.1, vShipPos.y) * smoothstep(-0.7, 0.0, vShipPos.y);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.76, 0.66) + vec3(0.016, 0.015, 0.011), wl * (0.2 + 0.6 * n2));
    // below the waterline: slime, weed and scuffed anti-fouling
    float uw = smoothstep(0.1, -1.4, vShipPos.y);
    float n3 = phsNoise(vShipPos * vec3(0.35, 0.8, 0.12) + 3.1);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.5, 0.62, 0.5) + vec3(0.012, 0.018, 0.011), uw * (0.36 + 0.46 * n1 * n3 + 0.18 * smoothstep(-2.5, -0.3, vShipPos.y)));
    // r5: the deep bottom (seen only on the capsized hulls and in the dry dock): long fore-and-aft fouling and oil streaks and
    // mottled growth, so an upturned bottom does not read as an evenly lit flat slab of red
    float deep = smoothstep(-1.5, -4.0, vShipPos.y);
    float stk = phsNoise(vShipPos * vec3(0.55, 0.7, 0.016) + 11.7), mot = phsNoise(vShipPos * 0.23 + 5.3), mot2 = phsNoise(vShipPos * 1.1 + 2.9);
    float dark = deep * (0.34 * smoothstep(0.42, 0.8, stk) + 0.24 * smoothstep(0.3, 0.75, mot) + 0.1 * mot2 + 0.1);
    diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.4, 0.34, 0.29) + vec3(0.01, 0.008, 0.006), clamp(dark, 0.0, 0.85));
  #endif
  for (int i = 0; i < ${MAX_BURN_ZONES}; i++) {
    vec4 b = uBurn[i];
    float d = abs(vShipPos.z - b.x) / max(b.y, 1.0);
    phsSoot = max(phsSoot, b.z * smoothstep(1.3, 0.5, d + (n2 - 0.5) * 0.7));
  }
  phsSoot *= smoothstep(-1.0, 1.0, vShipPos.y);
  phsSoot = clamp(phsSoot * 1.15, 0.0, 1.0);
  // burnt plating is not uniformly black: char, with patches of scorched bare steel and red-brown burnt paint showing through
  vec3 phsChar = mix(vec3(0.014, 0.013, 0.012), vec3(0.072, 0.05, 0.036), smoothstep(0.45, 0.85, n2) * 0.75) + diffuseColor.rgb * 0.09 * n1;
  diffuseColor.rgb = mix(diffuseColor.rgb, phsChar, phsSoot * 0.94);
}
`;

function patch(mat, kind, burn, shared) {
  mat.userData.uBurn = burn;
  mat.customProgramCacheKey = () => 'phship-' + kind;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBurn = burn;
    if (kind === 'cloth') shader.uniforms.uTime = shared.uTime;
    if (kind === 'detail') { shader.uniforms.uDayFactor = shared.uDayFactor; shader.uniforms.uShipLights = shared.uShipLights; }
    const defs = (kind === 'steel' ? '#define PHS_WEATHER 1.3\n#define PHS_WATERLINE\n' : kind === 'deck' ? '#define PHS_WEATHER 1.04\n' : kind === 'far' ? '#define PHS_WEATHER 1.0\n#define PHS_WATERLINE\n' : kind === 'cloth' ? '#define PHS_WEATHER 1.0\n' : '');
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    vs = vs.replace('#include <common>', `#include <common>\nvarying vec3 vShipPos;\n${kind === 'cloth' ? 'attribute float aAux;\nuniform float uTime;' : ''}${kind === 'detail' ? 'attribute float aAux;\nvarying float vAux;' : ''}`);
    vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\nvShipPos = position;\n${kind === 'cloth' ? `
      if (aAux > 0.0) {
        float ph = uTime * 6.0 - aAux * 2.1 + position.y * 1.3;
        float amp = 0.11 * min(aAux, 3.0);
        transformed += normal * (sin(ph) * amp + sin(ph * 0.43 + 1.7) * amp * 0.6);
        transformed.y -= 0.06 * aAux * (0.6 + 0.4 * sin(uTime * 0.9 + position.x));
      }` : ''}${kind === 'detail' ? 'vAux = aAux;' : ''}`);
    fs = fs.replace('#include <common>', `#include <common>\n${defs}${FRAG_COMMON}${kind === 'detail' ? 'varying float vAux;\nuniform float uDayFactor;\nuniform float uShipLights;\n' : ''}`);
    fs = fs.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_WEATHER}`);
    fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 1.0, phsSoot);');
    if (kind === 'detail') {
      // lit glass: the dark glass texels of a decal whose aux > 0 glow at night.  Minified (a porthole a pixel or two across) the
      // glass and its frame blend in the mip chain, so the texel test fades into a flat share of the decal: lights stay lit far away.
      fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\nfloat phsGlass = 0.0;\n#ifdef USE_MAP\n { float phsTpp = max(fwidth(vMapUv.x), fwidth(vMapUv.y)) * 2048.0;\n phsGlass = mix(1.0 - smoothstep(0.012, 0.05, sampledDiffuseColor.g), 0.6, smoothstep(1.2, 4.0, phsTpp)); }\n#endif');
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vAux * phsGlass * (1.0 - uDayFactor) * uShipLights * (1.0 - phsSoot) * vec3(2.0, 1.3, 0.6);');
    }
    shader.vertexShader = vs; shader.fragmentShader = fs;
  };
  return mat;
}

function makeSet(tex, shared, app) {
  const burn = { value: Array.from({ length: MAX_BURN_ZONES }, () => new THREE.Vector4(0, 1, 0, 0)) };
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
  const set = {
    burn,
    steel: patch(std({ map: tex.steel, normalMap: tex.steelN, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: tex.steelR, roughness: 0.92, metalness: 0.04 }), 'steel', burn, shared),
    deck: patch(std({ map: tex.wood, roughness: 0.9 }), 'deck', burn, shared),
    detail: patch(std({ map: tex.atlas, roughness: 0.75, alphaTest: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'detail', burn, shared),
    cloth: patch(std({ map: tex.cloth, roughness: 0.96, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'cloth', burn, shared),
    far: patch(std({ roughness: 0.88 }), 'far', burn, shared),
    lines: shared.lines,
  };
  for (const k of ['steel', 'deck', 'detail', 'cloth', 'far']) set[k].name = 'ship-' + k;
  void app;
  return set;
}

let _shared = null, _set = null, _tex = null;

/** The shared material set (created on first use).  Pass the App once so flags, rigging and fog use the shared uniforms. */
export function getShipMaterials(app = null) {
  if (_set) return _set;
  const tier = app?.quality?.tier || 'high';
  _tex = getShipTextures({ size: tier === 'low' ? 512 : 1024, anisotropy: app?.quality?.anisotropy || 4 });
  _shared = {
    uTime: app ? app.uniforms.uTime : { value: 0 },
    uDayFactor: app ? app.uniforms.uDayFactor : { value: 1 },
    uShipLights: { value: 1 },      // 1 = peacetime lighting (lit portholes / windows glow at night), 0 = darkened ship / blackout
    lines: null,
  };
  if (app) {
    _shared.lines = new THREE.ShaderMaterial({
      name: 'ship-lines', fog: true, transparent: true, depthWrite: false,
      uniforms: app.makeUniforms({ uThick: { value: 0.03 } }),
      vertexShader: `${VERT_PARS}
        attribute vec3 color; uniform vec2 uResolution; uniform float uThick; varying vec3 vCol; varying float vA;
        void main(){ vCol = color; vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          vA = clamp(uThick * uResolution.y * projectionMatrix[1][1] * 0.5 / max(-mvPosition.z, 0.5), 0.0, 1.0);
          gl_Position = projectionMatrix * mvPosition; ${VERT_END} }`,
      fragmentShader: `${FRAG_PARS} ${GLSL_LIGHTING} varying vec3 vCol; varying float vA;
        void main(){ ${FRAG_BEGIN} if (vA < 0.02) discard;
          vec3 col = vCol * (phAmbient(vec3(0.0, 1.0, 0.0)) + 0.45 * uSunColor + 0.45 * uMoonColor);
          gl_FragColor = vec4(col, vA); ${FRAG_END} }`,
    });
  } else {
    _shared.lines = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.7 });
  }
  _set = makeSet(_tex, _shared, app);
  return _set;
}

/** Master switch for the night lighting of every ship (lit portholes, bridge windows, deck lamps): 1 peacetime, 0 blackout.
 *  Ships whose palette has `lights: 0` (the darkened Japanese force) never show a light, whatever this is. */
export function setShipLights(v) { if (_shared) _shared.uShipLights.value = v; }

/** A private material set for one damaged ship: same programs and textures, its own burn uniforms. */
export function cloneShipMaterials() {
  if (!_set) throw new Error('getShipMaterials() first');
  return makeSet(_tex, _shared, null);
}
