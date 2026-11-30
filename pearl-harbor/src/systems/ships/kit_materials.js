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
#ifdef PHS_WATERLINE
varying float vShipWY;                 // r6: height of the fragment above the sea (world y), for exposed underwater bodies
#endif
float phsWet = 0.0;
float phsFilm = 0.0;                    // r6b: water film on an exposed bottom right at the sea (glossy like the sea it rises out of)
uniform vec4 uBurn[${MAX_BURN_ZONES}];   // x: zone centre z (model m), y: half length (m), z: intensity 0..1, w: unused
float phsSoot = 0.0;
#ifdef PHS_GLOW
uniform vec4 uGlow[${MAX_BURN_ZONES}];   // r7: fire light on a burning ship: x centre z, y half length, z intensity now, w top of the flames (model y)
uniform float uPhsTime;
float phsGlow = 0.0;
#endif
#if defined(PHS_GLOW) || defined(PHS_PLATES)
varying vec3 vShipN;
#endif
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
    // r6: an underwater body lifted OUT of the water (Oklahoma and Utah bottom up, Oglala on her side, Cassin rolled over):
    // seen at a grazing angle the fine streaks above average out, so the read comes from large shapes - dull, dried, fouled
    // anti-fouling toward the keel, big fouling / rust patches 10-20 m long, the plating butts across the bottom (frame
    // spacing, anti-aliased) and a wet, oil-blackened band where the hull leaves the oily water.  Keyed to the model frame
    // (model y below the boot top) and to the height above the sea, so a ship floating upright never shows it.
    float expo = smoothstep(-1.0, -3.0, vShipPos.y) * smoothstep(-0.8, 0.3, vShipWY);
    if (expo > 0.0) {
      float pat = phsNoise(vShipPos * vec3(0.11, 0.22, 0.05) + 21.3), pat2 = phsNoise(vShipPos * vec3(0.3, 0.5, 0.13) + 4.1);
      vec3 dry = diffuseColor.rgb * vec3(0.47, 0.40, 0.38) + vec3(0.014, 0.011, 0.008);
      dry *= 0.72 + 0.5 * pat + 0.18 * (pat2 - 0.5);
      // rust-brown and grey-green fouling patches
      dry = mix(dry, vec3(0.045, 0.036, 0.024), smoothstep(0.5, 0.85, pat2) * 0.65);
      // plating butts every 7.3 m and strake seams every 2.4 m: thin dark lines, faded out once they are under a pixel
      float fz = max(fwidth(vShipPos.z), 1e-4), fx = max(fwidth(vShipPos.x) + fwidth(vShipPos.y), 1e-4);
      float bz = abs(fract(vShipPos.z / 7.3) - 0.5) * 7.3, bx = abs(fract((vShipPos.x + vShipPos.y * 0.5) / 2.4) - 0.5) * 2.4;
      float butt = (1.0 - smoothstep(0.1, 0.1 + 1.5 * fz, bz)) * (1.0 - smoothstep(0.35, 1.6, fz));
      float seam = (1.0 - smoothstep(0.06, 0.06 + 1.5 * fx, bx)) * (1.0 - smoothstep(0.25, 1.0, fx));
      dry *= 1.0 - 0.36 * max(butt, seam * 0.7);
      // r7: each bottom plate its own tone (touch-ups, fouling, scale): a patchwork that reads at any distance where the
      // 10 cm seams fade under a pixel, so an upturned bottom shows it is built of plates, not a flat slab (g3-02)
      vec2 plId = floor(vec2(vShipPos.z / 7.3, (vShipPos.x + vShipPos.y * 0.5) / 2.4));
      float plH = phsHash(vec3(plId, 17.0)), plH2 = phsHash(vec3(plId + 3.7, 5.0));
      dry *= 0.8 + 0.34 * plH;
      // r7: dried, sun-bleached and oil-fouled anti-fouling reads brown-grey, not paint red: desaturate and darken (g3-02 asked
      // for about #5a2a22 with dirt; in the low sun the r6 colour still rendered a saturated barn red)
      dry = mix(dry, vec3(dot(dry, vec3(0.3, 0.55, 0.15))), 0.42) * 0.78;
      dry = mix(dry, dry * vec3(1.25, 0.9, 0.7) + vec3(0.012, 0.004, 0.0), step(0.82, plH2) * 0.7);   // rust-scaled plates
      // the flat keel strip along the centreline and the bilge-keel roots: darker lines that give the bottom its structure
      float keelW = 0.7 + 1.2 * fx;
      dry *= 1.0 - 0.3 * (1.0 - smoothstep(keelW * 0.6, keelW, abs(vShipPos.x)));
      // wet and oil-coated near the water: nearly black, with a ragged upper edge
      phsWet = smoothstep(2.4, 0.2, vShipWY + (n1 - 0.5) * 1.6 + (pat - 0.5) * 1.2);
      dry = mix(dry, vec3(0.016, 0.014, 0.012) + dry * 0.12, phsWet * 0.9);
      diffuseColor.rgb = mix(diffuseColor.rgb, dry, expo);
      phsWet *= expo;
      // r6b: the last half metre above the sea is awash: dark and glossy, so it mirrors the sky like the water and the hull's
      // waterline edge (aliased at medium, no MSAA) no longer cuts a hard, stair-stepped line between dull red and blue sea
      phsFilm = expo * smoothstep(0.7, 0.05, vShipWY + (n2 - 0.5) * 0.35);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.012, 0.012), phsFilm * 0.8);
    }
  #endif
  #ifdef PHS_PLATES
  // sh7b (high / ultra): the plating of the topsides and the deckhouses - strake seams every 2.3 m, butts every 7.6 m staggered
  // strake by strake, each plate its own shade of paint (touch-ups) and thin weep / rust runs from the deck drains.  The lines are
  // anti-aliased against the pixel footprint and fade before the plate grid reaches the pixel scale, so nothing shimmers far off.
  {
    vec3 pn = normalize(vShipN);
    float side = smoothstep(0.55, 0.85, abs(pn.x)) * smoothstep(0.3, 0.9, vShipPos.y);
    if (side > 0.0) {
      float fy = max(fwidth(vShipPos.y), 1e-4), fz = max(fwidth(vShipPos.z), 1e-4);
      float sy = vShipPos.y / 2.3, row = floor(sy), zz = vShipPos.z / 7.6 + 0.5 * mod(row, 2.0);
      float by = (0.5 - abs(fract(sy) - 0.5)) * 2.3, bz = (0.5 - abs(fract(zz) - 0.5)) * 7.6;
      float lnY = (1.0 - smoothstep(0.0, 1.0, max(by - 0.035, 0.0) / fy)) * min(1.0, 0.1 / fy) * (1.0 - smoothstep(0.5, 1.1, fy));
      float lnZ = (1.0 - smoothstep(0.0, 1.0, max(bz - 0.035, 0.0) / fz)) * min(1.0, 0.1 / fz) * (1.0 - smoothstep(0.9, 2.2, fz));
      float ph = phsHash(vec3(floor(zz), row, 29.0 + sign(pn.x)));
      float tone = 1.0 + 0.1 * (ph - 0.5);
      float sk = phsNoise(vec3(vShipPos.z * 1.4, vShipPos.y * 0.11, pn.x * 3.0 + 1.7));
      float run = smoothstep(0.66, 0.9, sk) * (1.0 - smoothstep(0.25, 0.9, fz)) * smoothstep(0.0, 2.5, mod(vShipPos.y, 9.0));
      diffuseColor.rgb *= mix(1.0, (1.0 - 0.3 * max(lnY, 0.8 * lnZ)) * tone, side);
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.72, 0.6), 0.22 * run * side);
    }
  }
  #endif
  for (int i = 0; i < ${MAX_BURN_ZONES}; i++) {
    vec4 b = uBurn[i];
    float d = abs(vShipPos.z - b.x) / max(b.y, 1.0);
    phsSoot = max(phsSoot, b.z * smoothstep(1.3, 0.5, d + (n2 - 0.5) * 0.7));
  }
  phsSoot *= smoothstep(-1.0, 1.0, vShipPos.y);
  #ifdef PHS_GLOW
  // r7b: firelight on the plating round a fire: light from the flames (a line source along the fire zone, on the centreline,
  // a little above the deck) falling on the surfaces that FACE it - the inside of a dock wall, a bridge face, a deckhouse front -
  // with a smooth fall-off and a slow, low-frequency flicker.  Surfaces that face away (a hull side or the outside of a dock
  // wall) get nothing.  r7's thresholded "ember" noise drew hard-edged orange-and-black blocks on YFD-2's outer wall (sh7b).
  {
    vec3 phsN = normalize(vShipN);
    for (int i = 0; i < ${MAX_BURN_ZONES}; i++) {
      vec4 g = uGlow[i];
      if (g.z <= 0.0) continue;
      vec3 src = vec3(0.0, g.w - 2.0, clamp(vShipPos.z, g.x - 0.75 * g.y, g.x + 0.75 * g.y));
      vec3 L = src - vShipPos;
      float dl = max(length(L), 0.5);
      float ndl = dot(phsN, L / dl);
      #ifdef PHS_GLOW_2S
        ndl = abs(ndl);
      #endif
      float lam = smoothstep(-0.05, 0.7, ndl);
      float R = 5.0 + 0.45 * g.y;
      float att = 1.0 / (1.0 + (dl * dl) / (R * R));
      float fl = 0.72 + 0.28 * phsNoise(vec3(vShipPos.z * 0.06 + float(i) * 7.1, vShipPos.y * 0.08 - uPhsTime * 1.3, uPhsTime * 0.9));
      phsGlow = max(phsGlow, g.z * lam * att * fl * (0.85 + 0.3 * n1));
    }
  }
  #endif
  phsSoot = clamp(phsSoot * 1.15, 0.0, 1.0);
  // burnt plating is not uniformly black: char, with patches of scorched bare steel and red-brown burnt paint showing through
  vec3 phsChar = mix(vec3(0.014, 0.013, 0.012), vec3(0.072, 0.05, 0.036), smoothstep(0.45, 0.85, n2) * 0.75) + diffuseColor.rgb * 0.09 * n1;
  diffuseColor.rgb = mix(diffuseColor.rgb, phsChar, phsSoot * 0.94);
}
`;

function patch(mat, kind, burn, shared, glow = null) {
  mat.userData.uBurn = burn; mat.userData.uGlow = glow;
  mat.customProgramCacheKey = () => 'phship-' + kind + (glow && shared.glowOn && kind !== 'cloth' ? '-g' : '') + (kind === 'steel' && shared.platesOn ? '-p' : '');
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uBurn = burn;
    const glow = mat.userData.uGlow;
    if (glow && shared.glowOn && kind !== 'cloth') { shader.uniforms.uGlow = glow; shader.uniforms.uPhsTime = shared.uTime; }
    if (kind === 'cloth') shader.uniforms.uTime = shared.uTime;
    if (kind === 'detail') { shader.uniforms.uDayFactor = shared.uDayFactor; shader.uniforms.uShipLights = shared.uShipLights; }
    const defs = (kind === 'steel' ? '#define PHS_WEATHER 1.3\n#define PHS_WATERLINE\n' : kind === 'deck' ? '#define PHS_WEATHER 1.04\n' : kind === 'far' ? '#define PHS_WEATHER 1.0\n#define PHS_WATERLINE\n' : kind === 'cloth' ? '#define PHS_WEATHER 1.0\n' : '');
    let vs = shader.vertexShader, fs = shader.fragmentShader;
    const platesDef = kind === 'steel' && shared.platesOn ? '#define PHS_PLATES\n' : '';
    const wl = kind === 'steel' || kind === 'far';
    if (wl) shader.uniforms.uPhsOrigin = shared.uOrigin;
    const glowDefV = (glow && shared.glowOn && kind !== 'cloth') || (kind === 'steel' && shared.platesOn);
    vs = vs.replace('#include <common>', `#include <common>\nvarying vec3 vShipPos;\n${glowDefV ? 'varying vec3 vShipN;\n' : ''}${wl ? 'varying float vShipWY;\nuniform vec3 uPhsOrigin;\n' : ''}${kind === 'cloth' ? 'attribute float aAux;\nuniform float uTime;' : ''}${kind === 'detail' ? 'attribute float aAux;\nvarying float vAux;' : ''}`);
    vs = vs.replace('#include <begin_vertex>', `#include <begin_vertex>\nvShipPos = position;\n${glowDefV ? 'vShipN = objectNormal;\n' : ''}${wl ? `{ vec4 phsW = vec4(transformed, 1.0);
      #ifdef USE_BATCHING
        phsW = batchingMatrix * phsW;
      #endif
      vShipWY = (modelMatrix * phsW).y + uPhsOrigin.y; }\n` : ''}${kind === 'cloth' ? `
      if (aAux > 0.0) {
        float ph = uTime * 6.0 - aAux * 2.1 + position.y * 1.3;
        float amp = 0.11 * min(aAux, 3.0);
        transformed += normal * (sin(ph) * amp + sin(ph * 0.43 + 1.7) * amp * 0.6);
        transformed.y -= 0.06 * aAux * (0.6 + 0.4 * sin(uTime * 0.9 + position.x));
      }` : ''}${kind === 'detail' ? 'vAux = aAux;' : ''}`);
    const glowDef = glow && shared.glowOn && kind !== 'cloth' ? (kind === 'detail' ? '#define PHS_GLOW\n#define PHS_GLOW_2S\n' : '#define PHS_GLOW\n') : '';
    fs = fs.replace('#include <common>', `#include <common>\n${defs}${glowDef}${platesDef}${FRAG_COMMON}${kind === 'detail' ? 'varying float vAux;\nuniform float uDayFactor;\nuniform float uShipLights;\n' : ''}`);
    fs = fs.replace('#include <color_fragment>', `#include <color_fragment>\n${FRAG_WEATHER}`);
    fs = fs.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(mix(roughnessFactor, 0.5, phsWet), 0.14, phsFilm), 1.0, phsSoot);');
    if (glowDef && kind !== 'detail') fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef PHS_GLOW\ntotalEmissiveRadiance += phsGlow * vec3(1.7, 0.42, 0.07) * (0.18 + 2.4 * diffuseColor.rgb);\n#endif');
    if (kind === 'detail') {
      // lit glass: the dark glass texels of a decal whose aux > 0 glow at night.  Minified (a porthole a pixel or two across) the
      // glass and its frame blend in the mip chain, so the texel test fades into a flat share of the decal: lights stay lit far away.
      fs = fs.replace('#include <map_fragment>', '#include <map_fragment>\nfloat phsGlass = 0.0;\n#ifdef USE_MAP\n { float phsTpp = max(fwidth(vMapUv.x), fwidth(vMapUv.y)) * 2048.0;\n phsGlass = mix(1.0 - smoothstep(0.012, 0.05, sampledDiffuseColor.g), 0.6, smoothstep(1.2, 4.0, phsTpp)); }\n#endif');
      fs = fs.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vAux * phsGlass * (1.0 - uDayFactor) * uShipLights * (1.0 - phsSoot) * vec3(2.0, 1.3, 0.6);' + (glowDef ? '\n#ifdef PHS_GLOW\ntotalEmissiveRadiance += phsGlow * vec3(1.7, 0.42, 0.07) * (0.18 + 2.4 * diffuseColor.rgb);\n#endif' : ''));
    }
    shader.vertexShader = vs; shader.fragmentShader = fs;
  };
  return mat;
}

function makeSet(tex, shared, app) {
  const burn = { value: Array.from({ length: MAX_BURN_ZONES }, () => new THREE.Vector4(0, 1, 0, 0)) };
  const glow = { value: Array.from({ length: MAX_BURN_ZONES }, () => new THREE.Vector4(0, 1, 0, 0)) };
  const std = (o) => new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, ...o });
  const set = {
    burn, glow,
    steel: patch(std({ map: tex.steel, normalMap: tex.steelN, normalScale: new THREE.Vector2(0.55, 0.55), roughnessMap: tex.steelR, roughness: 0.92, metalness: 0.04 }), 'steel', burn, shared, glow),
    deck: patch(std({ map: tex.wood, roughness: 0.9 }), 'deck', burn, shared, glow),
    detail: patch(std({ map: tex.atlas, roughness: 0.75, alphaTest: 0.5, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'detail', burn, shared, glow),
    cloth: patch(std({ map: tex.cloth, roughness: 0.96, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide }), 'cloth', burn, shared),
    far: patch(std({ roughness: 0.88 }), 'far', burn, shared, glow),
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
    uOrigin: app && app.uniforms.uOrigin ? app.uniforms.uOrigin : { value: new THREE.Vector3() },   // floating origin (world y of the sea)
    lines: null,
    glowOn: !!app && (app.quality && app.quality.tier) !== 'low',   // r7: fire glow on burning ships (medium and above)
    platesOn: !!app && (tier === 'high' || tier === 'ultra') && !/(?:^|[?&])shipsplates=0/.test(globalThis.location?.search || ''),   // sh7b: plating seams (high / ultra)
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
