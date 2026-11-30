// vegetation - trees, palms, shrubs and cane of Oahu, 7 December 1941.
//
// field.js (renderer-free) decides what grows where, lazily per 192 m terrain cell; kit.js builds five low-poly model
// groups (each a morph pair), a leaf sprite sheet and an impostor atlas baked from the models.  Here: instancing, LOD and
// shading.  Every instance lives in ONE interleaved instance buffer; the GPU picks the level of detail per instance:
//   full model  inside the instance's near range      (5 draw calls at most, one per model group, + 5 in the shadow pass)
//   card        crossed side views + a top view, out to the instance's far range, dithered cross-fade   (1 draw call)
//   shadow      a soft ground shadow thrown along the sun where the real shadow map does not reach        (1 draw call)
// The buffers are re-filled only when the camera has moved 24 m or a cell arrived - nothing per instance per frame.
//
// Public API (app.getSystem('vegetation')):  stats, field (see field.js: generate, blockedAt, wetAt...), kit, TUNE,
//   treesNear(x, z, r) -> [{ x, y, z, h, kind }]   plants of the generated cells within r metres (for other systems / tests)
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR } from '../../core/geo.js';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { createField, CELL, STRIDE, KINDS, NEAR_MAX, FAR_MAX, DETAIL_MAX } from './field.js';
import { buildKit } from './kit.js';

export const TUNE = {
  step: 24,            // m the camera may move before the instance buffers are re-filled
  margin: 40,          // m of slack on every range test done on the CPU (must exceed `step`)
  cardCap: 22000,      // card instances at foliage 1.0 ('high'); scaled by app.quality.foliage
  modelCap: 700,       // instances per model group
  maxCells: 4000,      // cached cells (LRU; about 2 kB each: the film's dozen vegetated places stay cached)
  cutNear: 300,        // m: after a cut (live playback) cells nearer than this are generated at once, the rest over the next frames
  cutBudget: 3,        // ms of cell generation per live frame while cells are missing
  prefetchBudget: 2,   // ms per frame for the next documentary shot's cells (app.prefetch), on frames with nothing else to do
  prefetch: 150,       // m beyond the drawing radius in which cells are generated ahead of need
  farScale: { low: 0.4, medium: 0.75, high: 1.0, ultra: 1.0 },
  nearScale: { low: 0.55, medium: 0.8, high: 1.0, ultra: 1.2 },
  wind: 1.0,           // sway multiplier
  tint: 1.0,           // how far cards drift toward the terrain colour with distance (0 = never)
  shadowOpacity: 1.0,  // fake ground shadows
};

const NK = KINDS.length;
const ign = /* glsl */`float vegIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
// r7 (g2-18): mip-level alpha scaling - a minified alpha-tested sprite loses coverage (its mip-mapped alpha falls under the
// test), so distant crowns turn see-through and the bright sky sparkles through them; scale alpha up with the mip level
float vegMipA(float a, vec2 uv, vec2 size) { vec2 d = fwidth(uv) * size; return a * (1.0 + 0.3 * max(0.0, log2(max(max(d.x, d.y), 1e-6)))); }`;

// ---- shared GLSL ---------------------------------------------------------------------------------------------------
const VERT_COMMON = /* glsl */`
attribute vec4 iPos; attribute vec4 iPar; attribute vec4 iLod;
uniform vec3 uCamPos; uniform vec2 uLodScale; uniform vec4 uKA[${NK}]; uniform vec4 uKB[${NK}]; uniform vec4 uKC[${NK}];
uniform float uVegT; uniform vec3 uWind; uniform vec3 uOrigin; uniform float uWindK;
uniform sampler2D uColI; uniform sampler2D uColH; uniform vec4 uIslandRect; uniform vec4 uHarborRect; uniform float uTintK;
uniform sampler2D uTerrShadow;
vec3 vegGround(vec2 g) {
  vec3 c;
  if (g.x > uHarborRect.x && g.x < uHarborRect.z && g.y > uHarborRect.y && g.y < uHarborRect.w) c = textureLod(uColH, (g - uHarborRect.xy) / (uHarborRect.zw - uHarborRect.xy), 2.5).rgb;
  else c = textureLod(uColI, (g - uIslandRect.xy) * uIslandRect.zw, 1.5).rgb;
  return c * 0.86;
}
float vegMountain(vec2 g) { return textureLod(uTerrShadow, (g - uIslandRect.xy) * uIslandRect.zw, 0.0).r; }
vec3 vegVary(float seed) {
  vec3 r = fract(seed * vec3(17.31, 43.77, 91.13) + vec3(0.13, 0.57, 0.31));
  return vec3(1.0 + 0.2 * (r.x - 0.5), 1.0 + 0.1 * (r.y - 0.5), 1.0 + 0.2 * (r.z - 0.5)) * (0.9 + 0.2 * fract(seed * 7.77));
}
vec2 vegRot(vec2 v, float a) { float c = cos(a), s = sin(a); return vec2(c * v.x + s * v.y, -s * v.x + c * v.y); }
`;
const FRAG_SHADE = /* glsl */`
${ign}
// the scene's sun shadow map, sampled by hand (hardware PCF): buildings, ships and the near trees shade the foliage.
// The lookup is pushed toward the sun so that a leaf card does not shade itself, only what lies deeper in the crown.
uniform highp sampler2DShadow uSunShadowMap; uniform mat4 uSunShadowMatrix; uniform vec2 uSunShadowOn;
float vegShadowMap(vec3 wp) {
  if (uSunShadowOn.x < 0.5) return 1.0;
  vec4 sc = uSunShadowMatrix * vec4(wp + uSunDir * uSunShadowOn.y, 1.0);
  vec3 c = sc.xyz / sc.w;
  if (c.x <= 0.003 || c.x >= 0.997 || c.y <= 0.003 || c.y >= 0.997 || c.z >= 1.0) return 1.0;
  return texture(uSunShadowMap, vec3(c.xy, c.z - 0.00015));
}
vec3 vegShade(vec3 albedo, vec3 n, float leaf, float sh, vec3 viewDir) {
  float w = 0.3 * leaf;
  float ndl = dot(n, uSunDir);
  float front = max((ndl + w) / (1.0 + w), 0.0);
  float vds = max(dot(viewDir, uSunDir), 0.0);
  float back = leaf * (0.3 * max(-ndl, 0.0) + 0.45 * vds * vds * vds * vds);     // light through the leaves, strongest toward the sun
  float mdl = max((dot(n, uMoonDir) + w) / (1.0 + w), 0.0);
  vec3 trans = albedo * vec3(1.2, 1.25, 0.55);
  // skylight also filters down through the leaves: foliage in open shade stays green, not black
  vec3 na = normalize(vec3(n.x, n.y * 0.6 + 0.4 * leaf, n.z));               // leaves: undersides still see scattered sky
  return albedo * (uSunColor * front * sh + uMoonColor * mdl + phAmbient(na) + leaf * 0.4 * uAmbientSky) + trans * uSunColor * back * sh * 0.32;
}
`;

function modelShaders(depthOnly) {
  const vertexShader = /* glsl */`
${VERT_PARS}
${VERT_COMMON}
attribute vec3 aPos2; attribute vec2 aUv2; attribute vec3 aCol; attribute vec3 aCol2; attribute vec3 aW;
varying vec2 vUv; varying float vFade;
${depthOnly ? '' : 'varying vec3 vCol; varying vec3 vN; varying vec3 vObj; varying vec3 vWp; varying vec4 vGround; varying float vMt;'}
void main() {
  float kind = floor(iPar.z + 0.01); int ki = int(kind);
  vec4 KA = uKA[ki]; vec4 KB = uKB[ki]; vec4 KC = uKC[ki];
  vec3 p = mix(position, aPos2, KC.x);
  vUv = mix(uv, aUv2, KC.x);
  float s = iPos.w / KB.w;
  p.xz *= iPar.w; p *= s;
  p.xz = vegRot(p.xz, iPar.x);
  float wsp = length(uWind.xz) * uWindK; vec2 wd = uWind.xz / max(length(uWind.xz), 0.01);
  float ph = iPar.y * 31.0;
  float gust = 0.6 * sin(uVegT * 0.83078 + ph) + 0.4 * sin(uVegT * 1.31074 + ph * 1.7 + iPos.x * 0.05);
  p.xz += wd * (aW.x * iPos.w * wsp * (0.0035 + 0.003 * gust));
  p += vec3(sin(uVegT * 2.30034 + aW.z + ph), 0.6 * cos(uVegT * 1.90066 + aW.z * 1.3 + ph), sin(uVegT * 2.69991 + aW.z * 0.7 + ph)) * (aW.y * s * wsp * 0.16);
  vec3 basePos = (modelMatrix * vec4(iPos.xyz, 1.0)).xyz;
  vec3 wpos = basePos + p;
  float dist = distance(uCamPos, basePos + vec3(0.0, iPos.w * 0.5, 0.0));
  float near = iLod.x * uLodScale.x;
  vFade = smoothstep(near * 0.94, near, dist);   // r7: band 0.88 -> 0.94 of the near range (g2-18)
  vec4 mvPosition = viewMatrix * vec4(wpos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (vFade > 0.999) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${depthOnly ? '' : /* glsl */`
  vCol = mix(aCol, aCol2, KC.x) * vegVary(iPar.y);
  vec3 n = normal; n.xz = vegRot(n.xz, iPar.x); vN = n;
  vObj = mix(position, aPos2, KC.x); vWp = wpos;
  vec2 g = basePos.xz + uOrigin.xz;
  vGround = vec4(vegGround(g), step(0.25, fract(iPar.z)) * uTintK * 0.12);
  vMt = vegMountain(g);`}
  ${VERT_END}
}`;
  const fragmentShader = depthOnly ? /* glsl */`
${FRAG_PARS}
${ign}
uniform sampler2D uLeaf; varying vec2 vUv; varying float vFade;
void main() {
  if (vegIgn(gl_FragCoord.xy) < vFade) discard;
  if (vUv.x >= 0.0 && vegMipA(texture2D(uLeaf, vUv).a, vUv, vec2(512.0, 256.0)) < 0.4) discard;
  ${FRAG_BEGIN}
  gl_FragColor = vec4(1.0);
}` : /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
${FRAG_SHADE}
uniform sampler2D uLeaf; uniform vec3 uCamPos;
varying vec2 vUv; varying float vFade; varying vec3 vCol; varying vec3 vN; varying vec3 vObj; varying vec3 vWp; varying vec4 vGround; varying float vMt;
void main() {
  if (vegIgn(gl_FragCoord.xy) < vFade) discard;
  vec3 albedo; float leaf = 0.0; float alpha = 1.0;
  if (vUv.x >= 0.0) {
    vec4 t = texture2D(uLeaf, vUv);
    t.a = vegMipA(t.a, vUv, vec2(512.0, 256.0));
    #ifdef ALPHA_TO_COVERAGE
      alpha = clamp((t.a - 0.4) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
      if (alpha < 0.02) discard;
    #else
      if (t.a < 0.4) discard;
    #endif
    albedo = t.rgb * vCol; leaf = 1.0;
    albedo = mix(albedo, vGround.rgb, vGround.a);
  } else {
    albedo = vCol * (0.84 + 0.32 * fract(sin(dot(floor(vObj * vec3(9.0, 2.5, 9.0)), vec3(12.99, 78.23, 37.72))) * 43758.55));
  }
  ${FRAG_BEGIN}
  float sh = vMt * vegShadowMap(vWp);
  #if defined( USE_FOG ) && defined( PH_CLOUD_SHADOW )
    sh *= phCloudShadow(vFogViewPos);
  #endif
  vec3 nn = dot(vN, vN) > 1e-8 ? normalize(vN) : vec3(0.0, 1.0, 0.0);      // r7: a zero normal gave NaN sparkle (g2-18)
  vec3 col = vegShade(albedo, nn, leaf, sh, normalize(vWp - uCamPos));
  col = max(col, vec3(0.0)); if (any(isnan(col)) || any(isinf(col))) col = albedo * phAmbient(vec3(0.0, 1.0, 0.0));
  gl_FragColor = vec4(col, alpha);
  ${FRAG_END}
}`;
  return { vertexShader, fragmentShader };
}

const CARD_VERT = /* glsl */`
${VERT_PARS}
${VERT_COMMON}
attribute float aCard;
varying vec2 vUv; varying vec3 vFx; varying vec3 vNb; varying vec3 vFace; varying vec4 vGround; varying vec3 vTint; varying vec3 vWp;
void main() {
  float kind = floor(iPar.z + 0.01); int ki = int(kind);
  vec4 KA = uKA[ki];
  float H = iPos.w, S = H * KA.x, T = H * KA.y, cy = KA.z * H, lean = KA.w * H * iPar.w;
  vec3 basePos = (modelMatrix * vec4(iPos.xyz, 1.0)).xyz;
  vec3 p; vec2 uvl; vec4 rect; vec3 right; vec3 face;
  float row = floor(kind / 4.0), col = kind - row * 4.0;
  if (aCard < 0.5) {
    p = vec3(position.x * S * iPar.w, position.y * S, 0.0); uvl = vec2(position.x + 0.5, position.y);
    rect = vec4(col / 8.0, (1.0 + row) / 4.0, 1.0 / 8.0, 1.0 / 4.0); right = vec3(1.0, 0.0, 0.0); face = vec3(0.0, 0.0, 1.0);
  } else if (aCard < 1.5) {
    p = vec3(lean * position.y * S / max(cy, 0.01), position.y * S, position.z * S * iPar.w); uvl = vec2(0.5 - position.z, position.y);
    rect = vec4((col + 4.0) / 8.0, (1.0 + row) / 4.0, 1.0 / 8.0, 1.0 / 4.0); right = vec3(0.0, 0.0, -1.0); face = vec3(1.0, 0.0, 0.0);
  } else {
    p = vec3(position.x * T * iPar.w + lean, cy, position.z * T * iPar.w); uvl = vec2(position.x + 0.5, 0.5 - position.z);
    rect = vec4(kind / 16.0, 0.0, 1.0 / 16.0, 1.0 / 8.0); right = vec3(1.0, 0.0, 0.0); face = vec3(0.0, 1.0, 0.0);
  }
  vUv = rect.xy + clamp(uvl, 0.006, 0.994) * rect.zw;
  p.xz = vegRot(p.xz, iPar.x); right.xz = vegRot(right.xz, iPar.x); face.xz = vegRot(face.xz, iPar.x);
  float wsp = length(uWind.xz) * uWindK; vec2 wd = uWind.xz / max(length(uWind.xz), 0.01);
  float ph = iPar.y * 31.0;
  float gust = 0.6 * sin(uVegT * 0.83078 + ph) + 0.4 * sin(uVegT * 1.31074 + ph * 1.7 + iPos.x * 0.05);
  float hy = clamp(p.y / max(H, 0.1), 0.0, 1.0);
  p.xz += wd * (hy * hy * H * wsp * (0.0035 + 0.003 * gust));
  vec3 wpos = basePos + p; vWp = wpos;
  float dist = distance(uCamPos, basePos + vec3(0.0, H * 0.5, 0.0));
  float near = iLod.x * uLodScale.x, far = iLod.y * uLodScale.y;
  // plants without a full model step out of the lens when the camera is on top of them (crossed planes at arm's length)
  float nearFade = near > 0.5 ? smoothstep(near * 0.94, near, dist) : smoothstep(1.6, 4.5, dist);
  float vis = 1.0 - smoothstep(far * 0.86, far, dist);
  float sinE = (uCamPos.y - (basePos.y + cy)) / max(dist, 1.0);
  vis *= aCard > 1.5 ? smoothstep(0.12, 0.34, sinE) : 1.0 - smoothstep(0.52, 0.74, sinE);
  vFx = vec3(nearFade, vis, 0.0);
  // a rounded pseudo normal: the card is lit like the crown it stands for
  float cv = KA.z / KA.x;
  // (the same function of position on both crossed cards, plus a lean toward the viewer that is the same for the whole
  //  plant - so the two cards shade alike and their intersection shows no seam)
  vec3 toCam = uCamPos - (basePos + vec3(0.0, cy, 0.0));
  vFace = normalize(vec3(toCam.x, 0.0, toCam.z) + vec3(1e-4)) * 0.55;
  if (aCard > 1.5) { vNb = vec3(0.0, 1.0, 0.0) + (right * (uvl.x * 2.0 - 1.0) + cross(right, face) * (uvl.y * 2.0 - 1.0)) * 0.7; vFace = vec3(0.0); }
  else vNb = right * (uvl.x * 2.0 - 1.0) * 0.9 + vec3(0.0, 1.0, 0.0) * ((uvl.y - cv) * 2.4 + 0.25);
  vec2 g = basePos.xz + uOrigin.xz;
  float trust = step(0.25, fract(iPar.z));
  vGround = vec4(vegGround(g), trust * uTintK * (0.12 + 0.42 * smoothstep(0.3 * far, far, dist)));
  vFx.z = vegMountain(g);
  vTint = vegVary(iPar.y);
  vec4 mvPosition = viewMatrix * vec4(wpos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (nearFade < 0.001 || vis < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${VERT_END}
}`;
const CARD_FRAG = /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
${FRAG_SHADE}
uniform sampler2D uAtlas; uniform vec3 uCamPos;
varying vec2 vUv; varying vec3 vFx; varying vec3 vNb; varying vec3 vFace; varying vec4 vGround; varying vec3 vTint; varying vec3 vWp;
void main() {
  float d = vegIgn(gl_FragCoord.xy);
  if (d >= vFx.x) discard;
  if (fract(d * 5.37 + 0.31) >= vFx.y) discard;
  vec4 t = texture2D(uAtlas, vUv);
  t.a = vegMipA(t.a, vUv, vec2(2048.0, 1024.0));
  float alpha = 1.0;
  #ifdef ALPHA_TO_COVERAGE
    alpha = clamp((t.a - 0.36) / max(fwidth(t.a), 0.0001) + 0.5, 0.0, 1.0);
    if (alpha < 0.02) discard;
  #else
    if (t.a < 0.36) discard;
  #endif
  vec3 albedo = mix(t.rgb * vTint, vGround.rgb, vGround.a);
  vec3 viewDir = normalize(vWp - uCamPos);
  vec3 n = normalize(vNb + vFace);
  ${FRAG_BEGIN}
  float sh = vFx.z * vegShadowMap(vWp);
  #if defined( USE_FOG ) && defined( PH_CLOUD_SHADOW )
    sh *= phCloudShadow(vFogViewPos);
  #endif
  vec3 col = vegShade(albedo, n, 1.0, sh, viewDir);
  gl_FragColor = vec4(col, alpha);
  ${FRAG_END}
}`;

// soft ground shadow thrown along the sun (and a contact patch under the crown)
const SHADOW_VERT = /* glsl */`
${VERT_PARS}
${VERT_COMMON}
uniform vec3 uSunDir; uniform vec4 uShadowCov; uniform vec2 uShadowK; uniform sampler2D uHeightI; uniform sampler2D uHeightH;
varying vec4 vS; varying vec4 vP; varying vec3 vQ; varying vec2 vG;
float vegHeight(vec2 g) {
  return (g.x > uHarborRect.x && g.x < uHarborRect.z && g.y > uHarborRect.y && g.y < uHarborRect.w)
    ? textureLod(uHeightH, (g - uHarborRect.xy) / (uHarborRect.zw - uHarborRect.xy), 0.0).r : textureLod(uHeightI, (g - uIslandRect.xy) * uIslandRect.zw, 0.0).r;
}
void main() {
  float kind = floor(iPar.z + 0.01); int ki = int(kind);
  vec4 KA = uKA[ki]; vec4 KB = uKB[ki];
  float H = iPos.w, R = 0.5 * H * KA.y * iPar.w * 0.92;
  vec2 sd = -normalize(uSunDir.xz + vec2(1e-5));
  float L = min(H * length(uSunDir.xz) / max(uSunDir.y, 0.07), 9.0 * H) * uShadowK.y;
  float a = mix(-R * 1.1, L + R * 1.1, position.y), c = position.x * R * 1.15;
  vec2 off = sd * a + vec2(-sd.y, sd.x) * c + sd * (KA.w * H * iPar.w) * 0.0;
  vec3 basePos = (modelMatrix * vec4(iPos.xyz, 1.0)).xyz;
  float dist = distance(uCamPos, basePos + vec3(0.0, H * 0.5, 0.0));
  // lifted a little more with distance: the coarser terrain LODs deviate from the height field the plants stand on
  // (each corner of the quad is put on the height field where it lies - a long morning shadow follows the ground)
  vec2 gq = basePos.xz + off + uOrigin.xz;
  vec3 wpos = vec3(basePos.x + off.x, max(vegHeight(gq), 0.0) + 0.14 + 0.003 * dist, basePos.z + off.y);
  float near = iLod.x * uLodScale.x, far = iLod.y * uLodScale.y;
  float vis = 1.0 - smoothstep(far * 0.86, far, dist);
  // where the real shadow map covers a full model the sun part of the fake is not drawn
  float isModel = near > 0.5 ? 1.0 - smoothstep(near * 0.94, near, dist) : 0.0;
  float inMap = uShadowCov.w * (1.0 - smoothstep(uShadowCov.z * 0.78, uShadowCov.z * 0.94, distance(basePos.xz, uShadowCov.xy)));
  vS = vec4(a, c, vis, 1.0 - isModel * inMap);
  vP = vec4(R, L, KB.x, KB.y);
  vQ = vec3(KB.z, max(0.16, 0.014 * H), vegMountain(basePos.xz + uOrigin.xz));
  vG = wpos.xz + uOrigin.xz;
  vec4 mvPosition = viewMatrix * vec4(wpos, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  if (vis < 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  ${VERT_END}
}`;
const SHADOW_FRAG = /* glsl */`
${FRAG_PARS}
uniform vec2 uShadowK; uniform sampler2D uHeightI; uniform sampler2D uHeightH; uniform vec4 uIslandRect; uniform vec4 uHarborRect;
varying vec4 vS; varying vec4 vP; varying vec3 vQ; varying vec2 vG;
void main() {
  float R = vP.x, L = vP.y;
  float a0 = L * mix(vP.z, 1.0, 0.5), la = R + L * (1.0 - vP.z) * 0.5;
  float d = length(vec2((vS.x - a0) / la, vS.y / R));
  float crown = 1.0 - smoothstep(0.55, 1.0, d);
  float trunk = (1.0 - smoothstep(vQ.y * 0.6, vQ.y * 1.6, abs(vS.y))) * step(0.0, vS.x) * (1.0 - smoothstep(a0 - la * 0.3, a0, vS.x)) * 0.8;
  float sun = max(crown, trunk) * vP.w * uShadowK.x * vS.w * vQ.z;
  #if defined( USE_FOG ) && defined( PH_CLOUD_SHADOW )
    sun *= phCloudShadow(vFogViewPos);
  #endif
  float contact = (1.0 - smoothstep(0.25, 1.05, length(vS.xy) / R)) * vQ.x;
  float alpha = max(sun, contact) * vS.z;
  if (alpha < 0.004) discard;
  // never on water
  float wet = (vG.x > uHarborRect.x && vG.x < uHarborRect.z && vG.y > uHarborRect.y && vG.y < uHarborRect.w)
    ? texture2D(uHeightH, (vG - uHarborRect.xy) / (uHarborRect.zw - uHarborRect.xy)).g : texture2D(uHeightI, (vG - uIslandRect.xy) * uIslandRect.zw).g;
  alpha *= 1.0 - smoothstep(0.15, 0.5, wet);
  #ifdef USE_FOG
    alpha *= 1.0 - phFog(vFogViewPos).a;
  #endif
  #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
    gl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2(vFragDepth * 0.9965) * logDepthBufFC * 0.5;
  #endif
  gl_FragColor = vec4(0.0, 0.0, 0.0, alpha);
}`;

function instanced(base, cap, share) {
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  for (const k of Object.keys(base.attributes)) g.setAttribute(k, base.attributes[k]);
  const arr = share ? share.arr : new Float32Array(cap * STRIDE);
  const ib = share ? share.ib : new THREE.InstancedInterleavedBuffer(arr, STRIDE, 1);
  if (!share) ib.setUsage(THREE.DynamicDrawUsage);
  g.setAttribute('iPos', new THREE.InterleavedBufferAttribute(ib, 4, 0));
  g.setAttribute('iPar', new THREE.InterleavedBufferAttribute(ib, 4, 4));
  g.setAttribute('iLod', new THREE.InterleavedBufferAttribute(ib, 4, 8));
  g.instanceCount = 0;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
  return { g, arr, ib, cap, n: 0 };
}
function cardTemplate() {
  // 12 vertices: card 0 in the X-Y plane, card 1 in the Z-Y plane, card 2 horizontal
  const p = [], c = [], idx = [];
  const quad = (vs, id) => { const o = p.length / 3; for (const v of vs) { p.push(v[0], v[1], v[2]); c.push(id); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
  quad([[-0.5, 0, 0], [0.5, 0, 0], [0.5, 1, 0], [-0.5, 1, 0]], 0);
  quad([[0, 0, 0.5], [0, 0, -0.5], [0, 1, -0.5], [0, 1, 0.5]], 1);
  quad([[-0.5, 0, 0.5], [0.5, 0, 0.5], [0.5, 0, -0.5], [-0.5, 0, -0.5]], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(p), 3));
  g.setAttribute('aCard', new THREE.BufferAttribute(new Float32Array(c), 1));
  g.setIndex(idx);
  return g;
}
function shadowTemplate() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0]), 3));
  g.setIndex([0, 1, 2, 0, 2, 3]);
  return g;
}
const pixel = (r, g, b, a = 255) => { const t = new THREE.DataTexture(new Uint8Array([r, g, b, a]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

async function loadClassRaster(app, file, rect) {
  const res = await fetch(app.asset('assets/geo/' + file));
  if (!res.ok) throw new Error(file);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const ctx = c.getContext('2d', { willReadFrequently: true }); ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height).data, data = new Uint8Array(bmp.width * bmp.height);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4];
  return { data, w: bmp.width, h: bmp.height, rect };
}

const _v = new THREE.Vector3();

const sys = {
  id: 'vegetation',
  order: 36,
  TUNE,
  stats: { prefetched: 0, initMs: 0, kitMs: 0, cards: 0, models: 0, modelsByGroup: [], cells: 0, cached: 0, generated: 0, rebuilds: 0, rebuildMs: 0, genMs: 0, triangles: 0, drawCalls: 0, maxSurveyMs: 0, maxGenMs: 0, maxRebuildMs: 0 },

  async init(app) {
    const t0 = performance.now();
    this.app = app;
    const tier = app.quality.tier, minimal = tier === 'low';
    this.minimal = minimal;
    this.farScale = TUNE.farScale[tier] || 1; this.nearScale = TUNE.nearScale[tier] || 1;
    const opt = async (rel) => { try { return await app.loadJSON(rel); } catch (e) { return null; } };
    const [geography, installations, radar, vignettes, ground, ships] = await Promise.all([opt('research/geography.json'), opt('data/installations.json'), opt('data/radar.json'), opt('data/vignettes.json'), opt('data/ground.json'), opt('data/ships.json')]);
    const terrain = app.getSystem('terrain');
    let classRasters = null;
    if (terrain && terrain.regions && terrain.regions.island && terrain.regions.island.cls) {
      classRasters = { island: { ...terrain.regions.island.cls, rect: RECT_ISLAND }, harbor: { ...terrain.regions.harbor.cls, rect: RECT_HARBOR } };
    } else {
      try { const [island, harbor] = await Promise.all([loadClassRaster(app, 'island_class.png', RECT_ISLAND), loadClassRaster(app, 'harbor_class.png', RECT_HARBOR)]); classRasters = { island, harbor }; } catch (e) { classRasters = null; }
    }
    this.field = createField({ height: app.height, classRasters, classAt: terrain && terrain.getClassAt ? (x, z) => terrain.getClassAt(x, z) : null, geography, installations, radar, vignettes, ground, ships, minimal,
      ground41: (terrain && terrain.ground && terrain.ground.layout) || null });

    const kit = (this.kit = buildKit(app));
    this.stats.kitMs = Math.round(kit.ms);

    const colI = (terrain && terrain.getColorTexture && terrain.getColorTexture('island')) || null, colH = (terrain && terrain.getColorTexture && terrain.getColorTexture('harbor')) || null;
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true;
    const KC = new Float32Array(NK * 4); for (let k = 0; k < NK; k++) KC[k * 4] = KINDS[k].variant;
    const vec4s = (a) => { const out = []; for (let i = 0; i < a.length; i += 4) out.push(new THREE.Vector4(a[i], a[i + 1], a[i + 2], a[i + 3])); return out; };
    const hI = app.height.texture('island'), hH = app.height.texture('harbor');
    const U = (this.U = {
      uCamPos: { value: new THREE.Vector3() }, uLodScale: { value: new THREE.Vector2(this.nearScale, this.farScale) },
      uKA: { value: vec4s(kit.KA) }, uKB: { value: vec4s(kit.KB) }, uKC: { value: vec4s(KC) },
      uWindK: { value: TUNE.wind }, uVegT: { value: 0 }, uTintK: { value: colI && colH ? TUNE.tint : 0 },
      uColI: { value: colI || pixel(70, 95, 60) }, uColH: { value: colH || pixel(70, 95, 60) },
      uIslandRect: { value: new THREE.Vector4(RECT_ISLAND.x0, RECT_ISLAND.z0, 1 / (RECT_ISLAND.x1 - RECT_ISLAND.x0), 1 / (RECT_ISLAND.z1 - RECT_ISLAND.z0)) },
      uHarborRect: { value: new THREE.Vector4(RECT_HARBOR.x0, RECT_HARBOR.z0, RECT_HARBOR.x1, RECT_HARBOR.z1) },
      uTerrShadow: { value: (terrain && terrain.shadowTex) || white },
      uLeaf: { value: kit.leafTex }, uAtlas: { value: kit.atlas },
      uShadowCov: { value: new THREE.Vector4(0, 0, 250, 0) }, uShadowK: { value: new THREE.Vector2(0.5, 1) },
      uHeightI: { value: hI }, uHeightH: { value: hH },
      uSunShadowMap: { value: null }, uSunShadowMatrix: { value: new THREE.Matrix4() }, uSunShadowOn: { value: new THREE.Vector2(0, 0.8) },
    });
    const a2c = (app.quality.msaa || 0) > 0;
    const mk = (sh, extra = {}) => new THREE.ShaderMaterial({ uniforms: app.makeUniforms(U), fog: true, side: THREE.DoubleSide, ...sh, ...extra });
    const mModel = mk(modelShaders(false), { alphaToCoverage: a2c });
    const mDepth = mk(modelShaders(true), { fog: false });
    const mCard = mk({ vertexShader: CARD_VERT, fragmentShader: CARD_FRAG }, { alphaToCoverage: a2c });
    const mShadow = mk({ vertexShader: SHADOW_VERT, fragmentShader: SHADOW_FRAG }, { transparent: true, depthWrite: false });
    this.materials = [mModel, mDepth, mCard, mShadow];

    const root = (this.root = new THREE.Group()); root.name = 'vegetation';
    app.world.add(root);
    this.cardCap = Math.round(TUNE.cardCap * (app.quality.foliage || 1));
    this.models = kit.groups.map((G) => {
      const inst = instanced(G.geometry, TUNE.modelCap);
      const m = new THREE.Mesh(inst.g, mModel); m.name = `veg:${G.id}`; m.frustumCulled = false; m.castShadow = true; m.receiveShadow = false;
      m.customDepthMaterial = mDepth; m.visible = false; m.matrixAutoUpdate = false;
      root.add(m);
      return { ...inst, mesh: m, tris: G.triangles, id: G.id };
    });
    const cards = (this.cards = instanced(cardTemplate(), this.cardCap));
    cards.mesh = new THREE.Mesh(cards.g, mCard); cards.mesh.name = 'veg:cards'; cards.mesh.frustumCulled = false; cards.mesh.visible = false; cards.mesh.matrixAutoUpdate = false;
    const shadow = (this.shadow = instanced(shadowTemplate(), this.cardCap, cards));
    shadow.mesh = new THREE.Mesh(shadow.g, mShadow); shadow.mesh.name = 'veg:shadows'; shadow.mesh.frustumCulled = false; shadow.mesh.visible = false; shadow.mesh.renderOrder = -4; shadow.mesh.matrixAutoUpdate = false;
    root.add(cards.mesh, shadow.mesh);

    this._manual = app.manual != null ? !!app.manual : app.params.bool('manual');   // tool-stepped frames (shot / capture)
    this.needPf = []; this._pfSt = { _hEff: 0, _rh0: 0, _rh1: 0 }; this._pfSeq = -1; this._pfDone = true; this._dynFol = 1;
    this.cells = new Map();
    this.need = [];
    this._last = new THREE.Vector3(1e9, 1e9, 1e9);
    this._stamp = 0; this._dirty = true; this._pending = 0; this._sinceBuild = 0; this._hEff = 0; this._rh0 = 0; this._rh1 = 0;
    this._planBound = null; this._probe = new Map();
    this.stats.initMs = Math.round(performance.now() - t0);
  },

  _cell(cx, cz) {
    const k = (cx + 2048) * 4096 + (cz + 2048);
    let c = this.cells.get(k);
    if (!c) { c = { cx, cz, t0: null, t1: null, stamp: 0, d: 0 }; this.cells.set(k, c); }
    return c;
  },

  /** which cells matter from here (sorted near to far) */
  _survey(cam, need = this.need, st = this) {
    const H = this.app.height, R0 = FAR_MAX * this.farScale, R1 = this.minimal ? 0 : DETAIL_MAX * this.farScale;
    // the highest ground within reach decides how far down the ranges still touch the terrain
    let hmax = H.at(cam.x, cam.z);
    for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4; hmax = Math.max(hmax, H.at(cam.x + Math.cos(a) * R0 * 0.7, cam.z + Math.sin(a) * R0 * 0.7), H.at(cam.x + Math.cos(a) * R0 * 0.3, cam.z + Math.sin(a) * R0 * 0.3)); }
    const hEff = Math.max(0, cam.y - Math.max(0, hmax) - 30);
    st._hEff = hEff;
    const rh0 = Math.sqrt(Math.max(0, R0 * R0 - hEff * hEff)), rh1 = Math.sqrt(Math.max(0, R1 * R1 - hEff * hEff));
    st._rh0 = rh0; st._rh1 = rh1;
    need.length = 0;
    if (rh0 <= 0 || cam.x < RECT_ISLAND.x0 - R0 || cam.x > RECT_ISLAND.x1 + R0 || cam.z < RECT_ISLAND.z0 - R0 || cam.z > RECT_ISLAND.z1 + R0) return;
    const R = rh0 + TUNE.prefetch, stamp = ++this._stamp;
    const c0x = Math.floor((cam.x - R) / CELL), c1x = Math.floor((cam.x + R) / CELL), c0z = Math.floor((cam.z - R) / CELL), c1z = Math.floor((cam.z + R) / CELL);
    for (let cz = c0z; cz <= c1z; cz++) for (let cx = c0x; cx <= c1x; cx++) {
      const dx = Math.max(cx * CELL - cam.x, 0, cam.x - (cx + 1) * CELL), dz = Math.max(cz * CELL - cam.z, 0, cam.z - (cz + 1) * CELL), d = Math.hypot(dx, dz);
      if (d > R) continue;
      const c = this._cell(cx, cz); c.d = d; c.stamp = stamp; need.push(c);
    }
    need.sort((a, b) => a.d - b.d || a.cx - b.cx || a.cz - b.cz);
  },

  /**
   * generate missing cells, nearest first.  sync === true (screenshots, first frames): everything at once; a live cut
   * (sync === 'cut'): the cells within TUNE.cutNear at once, the rest within the per-frame time budget; otherwise one cell.
   */
  _generate(sync) {
    const all = sync === true, cut = sync === 'cut';
    let budget = 1e9, pending = 0, made = 0;
    const t0 = performance.now(), wantDetail = this._rh1 > 0;
    for (const c of this.need) {          // near to far: the cells around the camera come first
      // (performance.now only decides how many cells this frame makes, never what a cell holds)
      if (!all && budget > 0 && made > 0 && !(cut && c.d <= TUNE.cutNear) && performance.now() - t0 > TUNE.cutBudget) budget = 0;
      if (!c.t0) { if (budget > 0) { c.t0 = this.field.generate(c.cx, c.cz, 0); budget--; made++; } else pending++; }
      if (wantDetail && !c.t1 && c.d < this._rh1 + TUNE.prefetch) { if (budget > 0) { c.t1 = this.field.generate(c.cx, c.cz, 1); budget--; made++; } else pending++; }
      if (!all && budget <= 0 && pending) break;
    }
    const s = this.stats;
    if (made) { this._dirty = true; s.generated += made; s.genMs = performance.now() - t0; if (!all && s.genMs > s.maxGenMs) s.maxGenMs = s.genMs; }
    this._pending = pending;
    return made;
  },

  /**
   * Prefetch (documentary playback): generate the cells the NEXT shot's first frame will survey (app.prefetch camera),
   * nearest first, until the deadline.  Cells are a pure function of their position, so when they are made never changes
   * what is drawn.  True when all are there.
   */
  _prefetchCells(deadline) {
    const st = this._pfSt, wantDetail = st._rh1 > 0;
    for (const c of this.needPf) {
      if ((c.t0 && (!wantDetail || c.t1 || c.d >= st._rh1 + TUNE.prefetch))) { c.stamp = this._stamp; continue; }
      if (performance.now() > deadline) return false;
      c.stamp = this._stamp;
      if (!c.t0) { c.t0 = this.field.generate(c.cx, c.cz, 0); this.stats.prefetched++; }
      if (wantDetail && !c.t1 && c.d < st._rh1 + TUNE.prefetch) { c.t1 = this.field.generate(c.cx, c.cz, 1); this.stats.prefetched++; }
    }
    return true;
  },

  /** prefetch the next documentary shot's cells: live, on frames that did nothing else; tool-stepped frames, a little each */
  _prefetch(app, busy) {
    const pf = app.prefetch;
    if (!pf || !pf.active || app.time.jumped || (busy && !this._manual) || !this.field) return;
    if (this._pfSeq !== pf.seq) { this._pfSeq = pf.seq; this._survey(pf.camPos, this.needPf, this._pfSt); this._pfDone = !this.needPf.length; }
    else if (!this._pfDone) this._pfDone = this._prefetchCells(performance.now() + TUNE.prefetchBudget);
  },

  /** fill the instance buffers from the cached cells */
  _rebuild(cam) {
    const t0 = performance.now(), fs = this.farScale, ns = this.nearScale, M = TUNE.margin;
    const ax = Math.round(cam.x / 1024) * 1024, az = Math.round(cam.z / 1024) * 1024;
    this.root.position.set(ax, 0, az); this.root.updateMatrix();
    for (const m of this.models) { m.n = 0; m.mesh.position.set(0, 0, 0); }
    const dyn = this.app.quality && this.app.quality.dyn, A = this.cards.arr, hEff = this._hEff, rh0 = this._rh0, rh1 = this._rh1;
    const fol = dyn && dyn.foliage > 0 ? Math.min(1, dyn.foliage) : 1;
    this._dynFol = fol;
    const cap = Math.max(1, Math.round(this.cardCap * fol));   // the live frame-time governor
    let n = 0;
    const nearR = NEAR_MAX * ns + M;
    for (const c of this.need) {
      if (c.d > rh0 + M) break;
      const ox = c.cx * CELL, oz = c.cz * CELL, offx = ox - ax, offz = oz - az, lx = cam.x - ox, lz = cam.z - oz;
      const dmin = Math.hypot(c.d, hEff) - M;
      for (let tier = 0; tier < 2; tier++) {
        const D = tier ? c.t1 : c.t0;
        if (!D || (tier && c.d > rh1 + M)) continue;
        for (let i = 0; i < D.length; i += STRIDE) {
          const far = D[i + 9] * fs;
          if (far < dmin) break;                                   // sorted by far range: nothing further in this cell is visible
          const dx = D[i] - lx, dy = D[i + 1] + D[i + 3] * 0.5 - cam.y, dz = D[i + 2] - lz, d2 = dx * dx + dy * dy + dz * dz;
          if (d2 > (far + M) * (far + M)) continue;
          if (n < cap) {
            const o = n * STRIDE;
            A[o] = D[i] + offx; A[o + 1] = D[i + 1]; A[o + 2] = D[i + 2] + offz; A[o + 3] = D[i + 3]; A[o + 4] = D[i + 4]; A[o + 5] = D[i + 5];
            A[o + 6] = D[i + 6]; A[o + 7] = D[i + 7]; A[o + 8] = D[i + 8]; A[o + 9] = D[i + 9]; A[o + 10] = D[i + 10]; A[o + 11] = D[i + 11];
            n++;
          }
          const near = D[i + 8] * ns;
          if (near > 0 && d2 < (near + M) * (near + M) && d2 < nearR * nearR) {
            const G = this.models[KINDS[D[i + 6] | 0].group];
            if (G.n < G.cap) {
              const B = G.arr, o = G.n * STRIDE;
              B[o] = D[i] + offx; B[o + 1] = D[i + 1]; B[o + 2] = D[i + 2] + offz; B[o + 3] = D[i + 3]; B[o + 4] = D[i + 4]; B[o + 5] = D[i + 5];
              B[o + 6] = D[i + 6]; B[o + 7] = D[i + 7]; B[o + 8] = D[i + 8]; B[o + 9] = D[i + 9]; B[o + 10] = D[i + 10]; B[o + 11] = D[i + 11];
              G.n++;
            }
          }
        }
      }
    }
    const push = (inst, count) => {
      inst.g.instanceCount = count;
      if (count > 0) { inst.ib.clearUpdateRanges(); inst.ib.addUpdateRange(0, count * STRIDE); inst.ib.needsUpdate = true; }
    };
    this.cards.n = n; push(this.cards, n); this.shadow.g.instanceCount = n;
    let models = 0, tris = n * 8;
    const by = [];
    for (const m of this.models) { push(m, m.n); m.mesh.visible = m.n > 0; models += m.n; tris += m.n * m.tris; by.push(m.n); }
    this.cards.mesh.visible = n > 0; this.shadow.mesh.visible = n > 0;
    // forget cells that have not been needed for a while
    if (this.cells.size > TUNE.maxCells) {
      const old = this._stamp - 6;
      for (const [k, c] of this.cells) if (c.stamp < old) this.cells.delete(k);
      if (this.cells.size > TUNE.maxCells) for (const [k, c] of this.cells) if (c.stamp < this._stamp) this.cells.delete(k);
    }
    const s = this.stats;
    s.cards = n; s.models = models; s.modelsByGroup = by; s.cells = this.need.length; s.cached = this.cells.size; s.triangles = tris; s.rebuilds++;
    s.drawCalls = (n > 0 ? 2 : 0) + by.filter((v) => v > 0).length * (this.app.quality.shadows ? 2 : 1);
    s.rebuildMs = performance.now() - t0;
    this._dirty = false; this._sinceBuild = 0;
  },

  update(app) {
    if (!this.root) return;
    if (app.plan !== this._planBound) this._bindPlan(app.plan || null);
    if (app.worldVisible === false) { this.root.visible = false; this._prefetch(app, false); return; }
    const cam = app.camera.position, U = this.U;
    U.uCamPos.value.copy(cam).sub(app.origin);
    // wind sway: a pure function of sim time (one-hour period; the shader's frequencies are whole cycles per hour), damped
    // in time-lapse so a fast shot does not look frantic (a function of the playback rate, not of history)
    const sim = app.time.sim || 0, rate = Math.abs(app.time.scale != null ? app.time.scale : 1);
    U.uVegT.value = ((sim % 3600) + 3600) % 3600;
    U.uWindK.value = TUNE.wind / Math.max(1, rate / 2);
    const moved = _v.copy(cam).sub(this._last).lengthSq(), first = app.time.frame < 4 || this._stamp === 0;
    // screenshot / capture mode (manual frames): exact for every camera position; live: re-survey every `step` metres
    const stepped = moved > (this._manual ? 0.01 : TUNE.step * TUNE.step) || first;
    const sync = first || this._manual ? true : (app.time.jumped || moved > 160 * 160) ? 'cut' : false;
    // live, a frame does survey or generation (within TUNE.cutBudget) or a buffer re-fill; after a cut all of it at once
    // for the cells within TUNE.cutNear
    let busy = false;
    // the live frame-time governor lowered (or restored) the foliage multiplier: re-fill the buffers with the new card cap
    const dyn = app.quality && app.quality.dyn, fol = dyn && dyn.foliage > 0 ? Math.min(1, dyn.foliage) : 1;
    if (fol !== this._dynFol) this._dirty = true;
    if (stepped || (app.time.jumped && moved > 0)) {
      const t0 = performance.now();
      this._survey(cam); this._last.copy(cam); this._dirty = true; this._pending = 1; busy = !sync;
      const dt = performance.now() - t0; if (!sync && dt > this.stats.maxSurveyMs) this.stats.maxSurveyMs = dt;
    }
    this.root.visible = this.need.length > 0;
    if (!this.root.visible) { const st = this.stats; if (st.cards || st.models || st.triangles) { st.cards = 0; st.models = 0; st.triangles = 0; st.drawCalls = 0; st.modelsByGroup = [0, 0, 0, 0, 0]; } this._prefetch(app, false); return; }
    // while cells are still coming (after a live cut or a fast move), every 5th frame shows what has arrived
    const showNow = this._dirty && this._pending && this._sinceBuild > 4;
    if (this._pending && !busy && !showNow) busy = this._generate(sync) > 0 && !sync;
    this._sinceBuild++;
    let rebuilt = false;
    if (this._dirty && (sync || (!busy && (!this._pending || this._sinceBuild > 4)))) { this._rebuild(cam); rebuilt = true; if (!sync && this.stats.rebuildMs > this.stats.maxRebuildMs) this.stats.maxRebuildMs = this.stats.rebuildMs; }
    this._prefetch(app, busy || rebuilt || this._pending > 0);

    // fake ground shadows: strength of the direct light on level ground, and where the real shadow map takes over
    const env = app.env, sky = app.getSystem('sky');
    const sunL = lum(env.sunColor) * Math.max(0, env.sunDir.y), ambL = lum(env.ambientSky) * 0.85 + lum(env.ambientGround) * 0.15;
    const el = env.sunElevation;
    U.uShadowK.value.set(TUNE.shadowOpacity * (sunL > 1e-5 ? sunL / (sunL + ambL) : 0) * Math.min(1, Math.max(0, (el - 1.5) / 4)), 1);
    const cov = U.uShadowCov.value;
    const key = sky && sky.keyLight, sm = key && key.castShadow && key.shadow && key.shadow.map;
    if (app.quality.shadows && sky && sky.shadow && sky.shadow.center && sm && sm.depthTexture && env.sunElevation > 0.5) {
      cov.set(sky.shadow.center.x - app.origin.x, sky.shadow.center.z - app.origin.z, sky.shadow.radius || 250, 1);
      U.uSunShadowMap.value = sm.depthTexture; U.uSunShadowMatrix.value = key.shadow.matrix; U.uSunShadowOn.value.x = 1;
    } else { cov.w = 0; U.uSunShadowOn.value.x = 0; }
  },

  /** the battle plan's own ground gun sites (plan.aa, not attached to a ship) are kept clear of plants; cached cells are dropped */
  _bindPlan(plan) {
    this._planBound = plan;
    if (!plan || !Array.isArray(plan.aa) || !this.field) return;
    const discs = [];
    for (const a of plan.aa) if (!a.attach && Array.isArray(a.pos)) discs.push([a.pos[0], a.pos[2], a.caliber === '5in' || a.caliber === '3in' ? 14 : 8]);
    if (this.field.addKeepClear(discs) > 0) { this.cells.clear(); this._probe.clear(); this._stamp = 0; this._dirty = true; }
  },

  /** pure: the instances of one cell (both tiers) for queries, independent of what the renderer has cached */
  _probeCell(cx, cz) {
    const k = (cx + 2048) * 4096 + (cz + 2048);
    let c = this._probe.get(k);
    if (!c) {
      const r = this.cells && this.cells.get(k);
      c = { t0: (r && r.t0) || this.field.generate(cx, cz, 0), t1: (r && r.t1) || (this.minimal ? null : this.field.generate(cx, cz, 1)) };
      if (this._probe.size > 96) this._probe.delete(this._probe.keys().next().value);
      this._probe.set(k, c);
    }
    return c;
  },

  /**
   * For the film's cameras: true when a sphere of `radius` metres round the global point `pos` is clear of every trunk
   * and crown (crowns as ellipsoids: radius KINDS.cr x height x width, from KINDS.cb x height to the top; cane, shrubs and
   * scrub as their card boxes).  With `out` (Vector3) it also writes the nearest clear position: pushed sideways out of
   * the crown, or lifted over it when that is shorter.  A pure function of the position (cells are generated on demand).
   */
  clearOf(pos, radius = 1.5, out = null) {
    if (out) out.copy(pos);
    if (!this.field) return true;
    const R = 22 + radius;
    let clear = true;
    const px = pos.x, py = pos.y, pz = pos.z;
    const cur = out ? out : { x: px, y: py, z: pz };
    for (let cz = Math.floor((pz - R) / CELL); cz <= Math.floor((pz + R) / CELL); cz++) for (let cx = Math.floor((px - R) / CELL); cx <= Math.floor((px + R) / CELL); cx++) {
      const c = this._probeCell(cx, cz);
      for (const D of [c.t0, c.t1]) if (D) for (let i = 0; i < D.length; i += STRIDE) {
        const tx = D[i] + cx * CELL, tz = D[i + 2] + cz * CELL, dx = cur.x - tx, dz = cur.z - tz;
        if (Math.abs(dx) > R || Math.abs(dz) > R) continue;
        const K = KINDS[D[i + 6] | 0], h = D[i + 3], w = D[i + 7], ty = D[i + 1];
        const cr = K.cr * h * w + radius, c0 = ty + K.cb * h, top = ty + h + radius;
        const hd = Math.hypot(dx, dz);
        let inside = false, push = 0, lift = 0;
        if (K.group < 0) { inside = hd < cr && cur.y < top; push = cr - hd; lift = top - cur.y; }
        else {
          // trunk (0.5 m) below the crown, ellipsoid crown above
          if (cur.y < c0 && cur.y > ty - radius && hd < 0.5 + radius) { inside = true; push = 0.5 + radius - hd; lift = top - cur.y; }
          const cy = (c0 + ty + h) / 2, ry = (ty + h - c0) / 2 + radius, e = (hd / cr) * (hd / cr) + ((cur.y - cy) / ry) * ((cur.y - cy) / ry);
          if (e < 1) { inside = true; push = Math.max(push, cr * Math.sqrt(Math.max(0, 1 - ((cur.y - cy) / ry) ** 2)) - hd); lift = Math.max(lift, cy + ry - cur.y); }
        }
        if (!inside) continue;
        clear = false;
        if (!out) return false;
        if (push <= lift && hd > 1e-3) { cur.x += dx / hd * (push + 0.05); cur.z += dz / hd * (push + 0.05); }
        else cur.y += lift + 0.05;
      }
    }
    return clear;
  },

  /** plants of the generated cells within r metres of (x, z): [{ x, y, z, h, kind }] (kind = index into field KINDS) */
  treesNear(x, z, r = 50) {
    const out = [];
    if (!this.cells) return out;
    for (let cz = Math.floor((z - r) / CELL); cz <= Math.floor((z + r) / CELL); cz++) for (let cx = Math.floor((x - r) / CELL); cx <= Math.floor((x + r) / CELL); cx++) {
      const c = this.cells.get((cx + 2048) * 4096 + (cz + 2048)); if (!c) continue;
      for (const D of [c.t0, c.t1]) if (D) for (let i = 0; i < D.length; i += STRIDE) {
        const px = D[i] + cx * CELL, pz = D[i + 2] + cz * CELL;
        if ((px - x) * (px - x) + (pz - z) * (pz - z) <= r * r) out.push({ x: px, y: D[i + 1], z: pz, h: D[i + 3], kind: D[i + 6] | 0 });
      }
    }
    return out;
  },

  dispose(app) {
    if (!this.root) return;
    app.world.remove(this.root);
    for (const m of this.models) m.g.dispose();
    this.cards.g.dispose(); this.shadow.g.dispose();
    for (const m of this.materials) m.dispose();
    this.kit.leafTex.dispose(); this.kit.atlas.dispose();
    for (const G of this.kit.groups) G.geometry.dispose();
    this.cells.clear(); this.root = null;
  },
};
export default sys;
