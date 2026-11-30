// GLSL for the ocean system.
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { GLSL_NOISE } from '../../core/noise.js';
import { WAVES, N_SWELL, CASCADES, DETAIL, LOD, MAX_OIL, MAX_DRY } from './config.js';

// -----------------------------------------------------------------------------------------------------
// Shared wave field (vertex + fragment + other systems).  Exported as GLSL_OCEAN_DISPLACE.
// Needs the uniforms returned by ocean.getOceanUniforms().
// -----------------------------------------------------------------------------------------------------
export const GLSL_OCEAN_DISPLACE = /* glsl */`
#ifndef PH_OCEAN_DISPLACE
#define PH_OCEAN_DISPLACE
#define OC_NW ${WAVES.length}
#define OC_NSWELL ${N_SWELL}
uniform vec4 uOcWaveA[OC_NW];     // xy = k * dir (rad/m), z = phase at the ocean anchor for the current visual time, w = amplitude (m)
uniform vec4 uOcWaveB[OC_NW];     // xy = Q * dir, z = wavelength (m), w = omega (rad/s)
uniform vec4 uOcWaveM[OC_NW];     // weights on the sea-state vector (swell, long wind sea, short wind sea, chop)
uniform vec4 uOcWaveN[OC_NW];     // xyz = envelope weights on the three wave-group noises, w = cos(omega * foam lag 1)
uniform vec4 uOcWaveP[OC_NW];     // xyz = phase warps (rad) by the three wave-group noises, w = sin(omega * foam lag 1)
uniform vec2 uOcGroupPos[3];      // noise-space position of the anchor for the three group noises (drift included)
uniform vec3 uOcGroupScale;       // 1 / scale of the group noises
uniform vec2 uOcAnchor;           // GLOBAL xz of the ocean-local origin (a multiple of 4096 m: exact in float32)
uniform vec3 uOcRender;           // xy: render-space xz + this = ocean-local xz;  z: visual time the phases were computed for
uniform vec4 uOcLod;              // x = finest mesh cell (m), y = cell growth per metre from the focus, z/w = displacement fade start/end (m)
uniform vec2 uOcFocus;            // ocean-local xz of the clipmap focus
uniform vec4 uOcRegion;           // x = start of the northern sea (m north of Ford Island), y = 1 / width, z = swell factor around Oahu, w = wind-sea factor north
uniform vec4 uOcRegion2;          // x = chop factor north, y = wave samples lo, z = 1 / (hi - lo)
uniform sampler2D uOcStateReg;    // exposure map, regional   (R wind sea, G swell, B enclosure)
uniform sampler2D uOcStateHar;    // exposure map, harbor
uniform sampler2D uOcHeightIsl;   // app.height.texture('island')  (R metres, G water)
uniform sampler2D uOcHeightHar;   // app.height.texture('harbor')
uniform vec4 uOcRectReg;          // x0, z0, 1/(x1-x0), 1/(z1-z0)
uniform vec4 uOcRectHar;
uniform vec4 uOcRectIsl;

// value noise in [-1, 1] on an integer-hashed lattice (same lattice values as vnoise() in waves.js)
float phOcH(ivec2 p) {
  uint h = uint(p.x) * 374761393u + uint(p.y) * 668265263u;
  h = (h ^ (h >> 13u)) * 1274126177u;
  h ^= h >> 16u;
  return float(h >> 8u) * (1.0 / 16777216.0);
}
float phOcVN(vec2 x) {
  vec2 i = floor(x), f = x - i;
  f = f * f * (3.0 - 2.0 * f);
  ivec2 ip = ivec2(i);
  return mix(mix(phOcH(ip), phOcH(ip + ivec2(1, 0)), f.x), mix(phOcH(ip + ivec2(0, 1)), phOcH(ip + ivec2(1, 1)), f.x), f.y) * 2.0 - 1.0;
}
// wave-group noises at an ocean-local xz
vec3 phOcGroups(vec2 p) {
  return vec3(phOcVN(p * uOcGroupScale.x + uOcGroupPos[0]), phOcVN(p * uOcGroupScale.y + uOcGroupPos[1]), phOcVN(p * uOcGroupScale.z + uOcGroupPos[2]));
}
// terrain height (m, negative under water) and water mask at a GLOBAL xz
vec2 phOcTerrain(vec2 g) {
  vec2 r = vec2(-600.0, 1.0);
  vec2 ui = (g - uOcRectIsl.xy) * uOcRectIsl.zw;
  if (ui.x > 0.0 && ui.x < 1.0 && ui.y > 0.0 && ui.y < 1.0) {
    r = textureLod(uOcHeightIsl, ui, 0.0).rg;
    vec2 uh = (g - uOcRectHar.xy) * uOcRectHar.zw;
    if (uh.x > 0.0 && uh.x < 1.0 && uh.y > 0.0 && uh.y < 1.0) {
      vec2 hh = textureLod(uOcHeightHar, uh, 0.0).rg;
      vec2 ed = min(uh, 1.0 - uh) / uOcRectHar.zw;
      r = mix(r, hh, clamp(min(ed.x, ed.y) / 400.0, 0.0, 1.0));
    }
  }
  return r;
}
// (wind-sea exposure, swell exposure, enclosure) at a GLOBAL xz
vec3 phOcState(vec2 g) {
  vec3 r = vec3(1.0, 1.0, 0.0);
  vec2 ur = (g - uOcRectReg.xy) * uOcRectReg.zw;
  if (ur.x > 0.0 && ur.x < 1.0 && ur.y > 0.0 && ur.y < 1.0) {
    r = textureLod(uOcStateReg, ur, 0.0).rgb;
    vec2 uh = (g - uOcRectHar.xy) * uOcRectHar.zw;
    if (uh.x > 0.0 && uh.x < 1.0 && uh.y > 0.0 && uh.y < 1.0) {
      vec3 hh = textureLod(uOcStateHar, uh, 0.0).rgb;
      vec2 ed = min(uh, 1.0 - uh) / uOcRectHar.zw;
      r = mix(r, hh, clamp(min(ed.x, ed.y) / 600.0, 0.0, 1.0));
    }
  }
  return clamp(r, 0.0, 1.0);
}
float phOcNorth(float gz) { float t = clamp((-gz - uOcRegion.x) * uOcRegion.y, 0.0, 1.0); return t * t * (3.0 - 2.0 * t); }
float phOcShoal(vec3 st, float depth) {
  float t = clamp(depth / (1.0 + 5.0 * max(st.x, st.y)), 0.0, 1.0);
  return t * t * (3.0 - 2.0 * t);
}
// sea-state vector (swell, long wind sea, short wind sea, chop) without shoaling
vec4 phOcSea(vec3 st, float north) {
  float e = st.x;
  float wn = mix(1.0, uOcRegion.w, north);
  return vec4(st.y * mix(uOcRegion.z, 1.0, north), e * e * e * wn, e * sqrt(e) * wn, pow(e, 1.15) * mix(1.0, uOcRegion2.x, north));
}
// Gerstner sum.  p = ocean-local xz, invCell = 1 / (mesh cell size at p), dt = time - uOcRender.z
vec3 phOcWaveSum(vec2 p, vec4 S, float invCell, float dt) {
  vec3 d = vec3(0.0);
  vec3 gr = phOcGroups(p);
  for (int i = 0; i < OC_NW; i++) {
    vec4 B = uOcWaveB[i];
    float w = clamp((B.z * invCell - uOcRegion2.y) * uOcRegion2.z, 0.0, 1.0);
    if (w <= 0.0) break;                               // sorted by wavelength: all following waves are shorter
    vec4 A = uOcWaveA[i];
    float amp = A.w * dot(uOcWaveM[i], S) * (w * w * (3.0 - 2.0 * w)) * max(0.2, 1.0 + dot(uOcWaveN[i].xyz, gr));
    float ph = dot(A.xy, p) + A.z - B.w * dt + dot(uOcWaveP[i].xyz, gr);
    d.y += amp * cos(ph);
    d.xz -= B.xy * (amp * sin(ph));
  }
  return d;
}
vec3 phOceanDisplaceLocal(vec2 p, float dt) {
  float cheb = max(abs(p.x - uOcFocus.x), abs(p.y - uOcFocus.y));
  float guard = 1.0 - smoothstep(uOcLod.z, uOcLod.w, cheb);
  if (guard <= 0.0) return vec3(0.0);
  vec2 g = p + uOcAnchor;
  vec3 st = phOcState(g);
  float shoal = phOcShoal(st, -phOcTerrain(g).x);
  if (shoal <= 0.0) return vec3(0.0);
  vec4 S = phOcSea(st, phOcNorth(g.y)) * (shoal * guard);
  return phOcWaveSum(p, S, 1.0 / max(uOcLod.x, uOcLod.y * cheb), dt);
}
// Displacement of the sea surface point whose rest position is (x, 0, z): returns (dx, height, dz) in metres,
// exactly what the ocean mesh uses (including its distance filtering).  time = uniforms.uTime normally.
vec3 phOceanDisplaceRS(vec2 xzRender, float time) { return phOceanDisplaceLocal(xzRender + uOcRender.xy, time - uOcRender.z); }   // render space (modelMatrix * position)
vec3 phOceanDisplace(vec2 xzGlobal, float time) { return phOceanDisplaceLocal(xzGlobal - uOcAnchor, time - uOcRender.z); }        // global metres
#endif
`;

// Fallback sky radiance (used when the sky system does not export GLSL_SKY; also by the dev sky dome).
export const GLSL_OCEAN_SKY_FALLBACK = /* glsl */`
#ifndef PH_OCEAN_SKY_FALLBACK
#define PH_OCEAN_SKY_FALLBACK
uniform vec3 uSkyZenith;
uniform vec3 uSkyHorizon;
vec3 phOcSkyFallback(vec3 d, vec3 sunDir, vec3 sunCol, float disc) {
  float y = clamp(d.y, 0.0, 1.0);
  float t = 1.0 - y;
  vec3 c = mix(uSkyZenith, uSkyHorizon, t * t * t);
  float g = max(dot(d, sunDir), 0.0);
  float low = 1.0 - smoothstep(0.0, 0.5, sunDir.y);
  float up = smoothstep(-0.12, 0.02, sunDir.y);
  vec3 warm = sunCol * vec3(1.0, 0.82, 0.6);
  c += up * warm * (0.10 * pow(g, 6.0) * (0.4 + 0.6 * t * t) + 0.35 * pow(g, 48.0) * (0.3 + low));
  c += disc * up * sunCol * 60.0 * smoothstep(0.99996, 0.99999, g);
  return c;
}
#endif
`;

// -----------------------------------------------------------------------------------------------------
// Vertex shader
// -----------------------------------------------------------------------------------------------------
export function oceanVertex(levels, shadows = false) {
  return /* glsl */`
#define OC_LEVELS ${levels}
${shadows ? '#define OC_SHADOWMAP' : ''}
${VERT_PARS}
#ifdef OC_SHADOWMAP
#include <shadowmap_pars_vertex>
#endif
${GLSL_OCEAN_DISPLACE}
uniform vec4 uOcLevel[OC_LEVELS];   // xy = lattice origin (ocean-local), z = cell, w = extra morph (level 0 only)
uniform vec4 uOcHole[OC_LEVELS];    // footprint of the next finer level: minX, minZ, maxX, maxZ
uniform vec4 uOcSkirt;              // x = cell of the last level, y = ring growth
uniform vec2 uOcMorph;              // morph start / end in cells from the focus
varying vec3 vLocal;
varying vec2 vGrid;
void main() {
  float lf = position.y;
  int lvl = int(lf + 0.5);
  vec2 idx = position.xz;
  vec2 p;
  if (lvl < OC_LEVELS) {
    vec4 L = uOcLevel[lvl];
    float cell = L.z;
    p = L.xy + idx * cell;
    vec4 Hh = uOcHole[lvl];
    vec2 lo = p - Hh.xy, hi = Hh.zw - p;
    if (lo.x > 0.0 && lo.y > 0.0 && hi.x > 0.0 && hi.y > 0.0) {
      // strictly inside the finer level's footprint: weld onto its border (nearest point; ties go to the corner)
      float dx = min(lo.x, hi.x), dz = min(lo.y, hi.y);
      if (dx <= dz) p.x = lo.x < hi.x ? Hh.x : Hh.z;
      if (dz <= dx) p.y = lo.y < hi.y ? Hh.y : Hh.w;
    } else {
      // morph odd lattice points onto the next coarser lattice toward the edge of the level
      float cheb = max(abs(p.x - uOcFocus.x), abs(p.y - uOcFocus.y));
      float m = max(smoothstep(uOcMorph.x * cell, uOcMorph.y * cell, cheb), L.w);
      p -= fract(idx * 0.5) * 2.0 * cell * m;
    }
  } else {
    vec4 L = uOcLevel[OC_LEVELS - 1];
    float ring = lf - float(OC_LEVELS);
    float sc = ring < 0.5 ? 1.0 : pow(uOcSkirt.y, ring);
    p = L.xy + idx * (uOcSkirt.x * sc);
  }
  vGrid = p;
  vec3 disp = phOceanDisplaceLocal(p, 0.0);
  vec3 local = vec3(p.x + disp.x, disp.y, p.y + disp.z);
  vLocal = local;
  vec4 mvPosition = modelViewMatrix * vec4(local, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  ${VERT_END}
#ifdef OC_SHADOWMAP
  {
    // the sun's shadow map (ships, quays, hulls lying on the water): same coordinates built-in materials use
    vec4 worldPosition = modelMatrix * vec4(local, 1.0);
    vec3 transformedNormal = vec3(0.0);
    #include <shadowmap_vertex>
  }
#endif
}
`;
}

// -----------------------------------------------------------------------------------------------------
// Fragment shader
// -----------------------------------------------------------------------------------------------------
/**
 * @param {object} o
 * @param {number} o.cascades       number of detail cascades (1..4)
 * @param {string} [o.skyChunk]     GLSL defining vec3 phSkyRadiance(vec3 dir)
 * @param {string} [o.cloudChunk]   unused since round 2 (cloud shadows come from the core hook phCloudShadow(vFogViewPos))
 * @param {boolean} [o.shadows]     sample the key light's shadow map (needs lights: true + UniformsLib.lights on the material)
 */
export function oceanFragment({ cascades = CASCADES.length, skyChunk = '', cloudChunk = '', shadows = false } = {}) {
  return /* glsl */`
#define OC_NC ${cascades}
${shadows ? '#define OC_SHADOWMAP' : ''}
#define OC_MAX_OIL ${MAX_OIL}
#define OC_MAX_DRY ${MAX_DRY}
#define OC_SLOPE_RANGE ${DETAIL.slopeRange.toFixed(2)}
${skyChunk ? '#define OC_USE_SKY' : ''}
${cloudChunk ? '#define OC_USE_CLOUD_SHADOW' : ''}
${FRAG_PARS}
#ifdef OC_SHADOWMAP
#include <shadowmap_pars_fragment>
#endif
${GLSL_LIGHTING}
${GLSL_NOISE}
${GLSL_OCEAN_DISPLACE}
${skyChunk ? '' : GLSL_OCEAN_SKY_FALLBACK}
${skyChunk}
${cloudChunk}
uniform float uTime;
uniform vec2 uResolution;
uniform vec3 uOcCamLocal;           // camera position, ocean-local
uniform vec2 uOcTanFov;             // tan(fovX / 2), tan(fovY / 2)
uniform vec4 uOcWind;               // xy = unit vector the wind blows toward, z = wind speed (m/s)
uniform sampler2DArray uOcDetail;
uniform sampler2D uOcFoam;
uniform vec4 uOcDetailInfo;         // x = texture size (texels), y = frames, z = max anisotropy, w = micro slope variance (windy)
uniform vec4 uOcDetailLod;          // x = lod below which a cascade is fully resolved, y = 1 / lod range, z = domain warp, w unused
uniform vec4 uOcCascA[4];           // xy = uv at the anchor, z = 1 / patch size, w = RMS slope
uniform vec4 uOcCascB[4];           // xy = unit vector of the patch u axis (world xz), z = first layer, w = blend to the next layer
uniform vec4 uOcCascW[4];           // xy = warp-noise position of the anchor, z = 1 / warp scale
uniform vec4 uOcWaveL[OC_NW];       // xy = cos/sin(omega * foam lag 2)  (foam left behind breaking crests)
uniform vec4 uOcVarTail[OC_NW];     // slope variance of waves i.. per sea-state component
uniform vec4 uOcHs2;                // 16 * sum(0.5 a^2) per sea-state component
uniform vec4 uOcFoamUV;             // xy / zw = anchor offsets of the two foam tilings
uniform vec4 uOcFoamParams;         // x = whitecap threshold, y = softness, z = micro slope variance (calm), w = shore fade depth (m)
uniform vec4 uOcFoamParams2;        // x = whitecap threshold multiplier in the northern sea
uniform vec4 uOcOil[OC_MAX_OIL];    // xy = ocean-local centre, z = radius, w = strength
uniform vec4 uOcOilBounds;          // xy = ocean-local centre, z = radius of everything, w = count
uniform vec3 uOcBodyDeep;
uniform vec3 uOcBodyCoast;
uniform vec3 uOcBodyTurbid;
uniform vec4 uOcBodyReef;           // rgb: clear water over reef flats and sand (turquoise), a: 1 / e-folding depth (1/m)
uniform vec4 uOcBodyShoal;          // rgb: turbid water over harbor mud flats (pale olive), a: 1 / e-folding depth (1/m)
uniform vec4 uOcCloud;              // x: optical depth scale of the cloud mask (0 = no cloud in the mirror), y: lit-side gain, z: base gain, w: sky-light gain
uniform vec4 uOcKey;                // x: 1 when the key (shadow-casting) light is the sun, 0 when it is the moon; y: overhead texture gain; z: max cloud-mirror opacity
uniform vec4 uOcOvercast;           // rgb: zenith radiance of the overcast sky (env.overcastZenith / sky SkyState.overcast), a: overcast weight x params.overcastMirror
uniform vec3 uOcExtClear;
uniform vec3 uOcExtTurbid;
uniform vec3 uOcBedAlbedo;
uniform vec3 uOcFoamAlbedo;
uniform vec3 uOcOilBody;
uniform vec4 uOcOptics;             // x = 1 / shelf depth, y = bed tint, z = oil F0, w = water F0
uniform vec4 uOcTune;               // x = sky reflection gain, y = glitter gain, z = glitter clamp, w = debug view
uniform vec4 uOcDryA[OC_MAX_DRY];   // dry rectangles (graving docks): xy = ocean-local centre, z = half length, w = half width
uniform vec4 uOcDryB[OC_MAX_DRY];   // xy = unit vector of the long axis, z = water level inside (m), w = 1 while the sea is shut out
uniform vec4 uOcDryBounds;          // xy = ocean-local centre of all of them, z = radius, w = count
varying vec3 vLocal;
varying vec2 vGrid;

float phOcErfc(float x) { return 2.0 * exp(-x * x) / (2.319 * x + sqrt(4.0 + 1.52 * x * x)); }
float phOcLambda(float cosT, float s2) {
  float v = cosT / sqrt(max((1.0 - cosT * cosT) * 2.0 * s2, 1e-9));
  return max(0.0, (exp(-v * v) - v * 1.7724539 * phOcErfc(v)) / (2.0 * v * 1.7724539));
}
// Ross / Cox-Munk sun glitter: reflected radiance per unit sun irradiance; s2 = slope variance per axis
float phOcGlitter(vec3 L, vec3 V, vec3 N, float s2, float f0) {
  vec3 Hv = normalize(L + V);
  float zH = dot(Hv, N);
  if (zH <= 0.02) return 0.0;
  float zL = max(dot(L, N), 0.01), zV = max(dot(V, N), 0.01);
  float zH2 = zH * zH;
  float p = exp(-0.5 * (1.0 - zH2) / (zH2 * s2)) / (6.2831853 * s2);
  float fres = f0 + (1.0 - f0) * pow(1.0 - max(dot(V, Hv), 0.0), 5.0);
  float G = 1.0 / (1.0 + phOcLambda(zL, s2) + phOcLambda(zV, s2));
  return fres * p * G / (4.0 * zV * zH2 * zH2);
}
// mean Fresnel reflectance of a rough sea (Bruneton et al. 2010)
float phOcMeanFresnel(float cosV, float sigma) {
  return pow(1.0 - cosV, 5.0 * exp(-2.69 * sigma)) / (1.0 + 22.7 * pow(sigma, 1.5));
}
vec3 phOcSky(vec3 d) {
#ifdef OC_USE_SKY
  return phSkyRadiance(d);
#else
  return phOcSkyFallback(d, uSunDir, uSunColor * 3.14159265, 0.0);
#endif
}
#ifdef PH_CLOUD_SHADOW
// The cloud layer in the mirror of the sea: opacity of the cloud where a ray leaving render-space point wp toward r
// (r.y > 0) crosses the middle of the layer.  Same two static textures as the core cloud-shadow hook (2 fetches).
float phOcCloudMirror(vec3 wp, vec3 r) {
  if (uOcCloud.x <= 0.0 || phCloudA.z <= 0.0) return 0.0;
  float ry = max(r.y, 0.03);
  vec2 q = wp.xz + r.xz * (max(phCloudB.z - wp.y, 0.0) / ry);
  vec4 w = texture2D(phCloudWeather, (q - phCloudA.xy) * phCloudA.z);
  float c = w.r;
  c += phCloudC.z * (1.0 - c) * smoothstep(0.75, 0.3, c);
  vec4 t = texture2D(phCloudTile, q * phCloudB.w - phCloudC.xy + (w.a - 0.5) * phCloudD.x);
  float x = c * 5.0 - 1.0;
  float tau = x < 0.0 ? t.r * (x + 1.0) : (x < 1.0 ? mix(t.r, t.g, x) : (x < 2.0 ? mix(t.g, t.b, x - 1.0) : mix(t.b, t.a, min(x - 2.0, 1.0))));
  // toward the horizon the layer is seen edge-on (more cloud in the line of sight) and finally melts into the sky's own horizon
  return (1.0 - exp(-tau * uOcCloud.x * min(0.3 / ry, 2.0))) * smoothstep(0.02, 0.10, r.y);
}
#endif
// one octave of far-field whitecaps: a world-anchored cell holds a short-lived patch of foam with probability ~ coverage
float phOcSpeck(vec2 g, float cell, float coverage, float t) {
  vec2 q = g / cell;
  ivec2 ic = ivec2(floor(q));
  vec2 f = q - floor(q);
  float h0 = phOcH(ic + ivec2(911, 37));
  float life = t / 4.5 + h0;
  float h = phOcH(ic * 3 + ivec2(int(floor(life)) * 7919, 13));
  float prob = min(coverage * cell * cell / 34.0, 0.7);       // a whitecap covers about 34 m^2
  if (h > prob) return 0.0;
  float fade = sin(3.14159265 * fract(life));
  vec2 c = vec2(0.3) + 0.4 * vec2(phOcH(ic + ivec2(5, 71)), phOcH(ic + ivec2(-33, 9)));
  vec2 d = (f - c) * vec2(1.0, 1.9);                          // elongated along the crest
  float bump = max(0.0, 1.0 - dot(d, d) * 14.0);
  return min(coverage / max(prob, 1e-5) * 6.0 * bump * bump * fade, 1.0);
}

void main() {
  ${FRAG_BEGIN}
  vec3 toCam = uOcCamLocal - vLocal;
  float D = length(toCam);
  vec3 V = toCam / D;
  vec2 g = vLocal.xz + uOcAnchor;

  // ---- dry rectangles: a pumped-out graving dock holds no sea (its own water level is drawn by a separate flat mesh) ----
  if (uOcDryBounds.w > 0.5) {
    vec2 db = vLocal.xz - uOcDryBounds.xy;
    if (dot(db, db) < uOcDryBounds.z * uOcDryBounds.z) {
      for (int i = 0; i < OC_MAX_DRY; i++) {
        vec4 dB = uOcDryB[i];
        if (dB.w < 0.5) continue;
        vec2 dd = vLocal.xz - uOcDryA[i].xy;
        if (abs(dot(dd, dB.xy)) < uOcDryA[i].z && abs(dd.x * dB.y - dd.y * dB.x) < uOcDryA[i].w) discard;
      }
    }
  }

  // ---- sea bed / shoreline ---------------------------------------------------------------------
  vec2 terr = phOcTerrain(g);
  float depth = -terr.x;
  if (depth < -1.5 - 0.004 * D) discard;                 // certainly under the land
  float shore = smoothstep(0.0, uOcFoamParams.w, depth);
  if (shore < 0.004) discard;

  // ---- footprint of one pixel on the sea plane (analytic: smooth, exact for a flat sea) -----------
  vec3 cr = vec3(viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0]);
  vec3 cu = vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]);
  vec3 cf = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
  float rf = max(dot(-V, cf), 1e-3);
  vec3 rr = -V / rf;
  float tt = D * rf;
  float iry = 1.0 / (abs(rr.y) > 3e-4 ? rr.y : -3e-4);
  vec2 pxs = 2.0 * uOcTanFov / uResolution;
  vec2 dPdx = tt * (cr.xz - rr.xz * (cr.y * iry)) * pxs.x;
  vec2 dPdy = tt * (cu.xz - rr.xz * (cu.y * iry)) * pxs.y;
  float lx = length(dPdx), ly = length(dPdy);
  float fMaj = max(lx, ly), fMin = max(min(lx, ly), 1e-4);

  // ---- local sea state ------------------------------------------------------------------------
  vec3 st = phOcState(g);
  float north = phOcNorth(g.y);
  float shoal = sqrt(phOcShoal(st, depth));
  vec4 Soff = phOcSea(st, north);                         // offshore (unshoaled) sea
  vec4 S = Soff * shoal;
  vec4 S2 = S * S;
  float e = st.x, turb = st.z;
  float hs = sqrt(dot(uOcHs2, S2));                       // local significant wave height (m)
  float hsOff = sqrt(dot(uOcHs2, Soff * Soff));
  vec3 gr = phOcGroups(vGrid);

  // ---- oil ------------------------------------------------------------------------------------
  float oil = 0.0;
  if (uOcOilBounds.w > 0.5) {
    vec2 ob = vLocal.xz - uOcOilBounds.xy;
    if (dot(ob, ob) < uOcOilBounds.z * uOcOilBounds.z) {
      float en = phFbm2(g * 0.021 + 3.7) - 0.5;
      float en2 = phNoise2(g * 0.11) - 0.5;
      for (int i = 0; i < OC_MAX_OIL; i++) {
        if (float(i) >= uOcOilBounds.w) break;
        vec4 o = uOcOil[i];
        float q = length(vLocal.xz - o.xy) / o.z * (1.0 + 0.7 * en + 0.18 * en2);
        oil += o.w * (1.0 - smoothstep(0.5, 1.0, q));
      }
      oil = clamp(oil, 0.0, 1.0);
    }
  }

  // ---- wind on the water: cat's paws on sheltered water, mottling and streaks on the open sea -------
  vec2 gw = g / 120.0 + uOcWind.xy * (uTime * 0.02);
  float gn = phNoise2(gw) * 0.58 + phNoise2(gw * 3.1 + 11.3) * 0.42;
  float gustAmt = mix(1.0, 0.2, smoothstep(0.08, 0.7, e));
  float gust = mix(1.0, mix(0.10, 1.5, smoothstep(0.34, 0.68, gn)), gustAmt);
  vec2 wv = vec2(-uOcWind.y, uOcWind.x);
  float streak = phNoise2(vec2(dot(g, wv) / 140.0, dot(g, uOcWind.xy) / 2600.0) + 31.7) - 0.5;   // windrows
  float broad = phNoise2(g / 5200.0 + uOcWind.xy * (uTime * 0.0006)) - 0.5;
  gust *= 1.0 + (1.0 - gustAmt) * (0.5 * broad + 0.35 * streak + 0.22 * gr.z + 0.12 * gr.y);
  float calm = 1.0 - 0.55 * oil;          // sh7b: oil damps the capillary ripples, not the wind waves (r7: 0.94 left a dead, speckled sheet)
  float wn = mix(1.0, uOcRegion.w, north);
  vec4 Rr = vec4(
    gust * mix(0.25, 1.0, sqrt(e)) * calm,
    gust * mix(0.12, 1.0, pow(e, 0.7)) * calm * shoal,
    pow(e, 1.3) * wn * shoal * (1.0 - 0.7 * oil) * mix(1.0, gust, 0.5),
    e * e * wn * shoal);

  // ---- resolved Gerstner waves: slopes, crest measure, unresolved slope variance --------------------
  vec2 slope = vec2(0.0);
  float jac = 0.0, hgt = 0.0, mss = 0.0;
  vec3 jacW = vec3(0.0);                                  // wind-sea crest measure now and at two earlier times
  for (int i = 0; i < OC_NW; i++) {
    vec4 B = uOcWaveB[i];
    if (B.z < 2.0 * fMin) { mss += dot(uOcVarTail[i], S2); break; }   // this wave and every shorter one is sub-pixel
    vec4 A = uOcWaveA[i];
    vec4 Nn = uOcWaveN[i];
    vec4 Pp = uOcWaveP[i];
    vec2 dn = A.xy * (B.z * 0.15915494);
    float f = length(vec2(dot(dPdx, dn), dot(dPdy, dn)));
    float w = 1.0 - smoothstep(0.2, 0.5, f / B.z);
    float amp = A.w * dot(uOcWaveM[i], S) * max(0.2, 1.0 + dot(Nn.xyz, gr));
    float ka = amp * 6.2831853 / B.z;
    mss += 0.5 * ka * ka * (1.0 - w * w);
    if (w > 0.0) {
      float ph = dot(A.xy, vGrid) + A.z + dot(Pp.xyz, gr);
      float sn = sin(ph), cs = cos(ph);
      slope += A.xy * (amp * w * sn);
      float kc = ka * w;
      jac += kc * cs;
      hgt += amp * w * cs;
      if (i >= OC_NSWELL) {
        vec2 Lg = uOcWaveL[i].xy;
        jacW += kc * vec3(cs, cs * Nn.w - sn * Pp.w, cs * Lg.x - sn * Lg.y);
      }
    }
  }

  // ---- detail cascades (looping FFT texture) ---------------------------------------------------
  float crestTex = 0.0;
  float fTex = max(fMin, fMaj / uOcDetailInfo.z);
  for (int c = 0; c < OC_NC; c++) {
    vec4 CA = uOcCascA[c];
    vec4 CB = uOcCascB[c];
    float sigma = CA.w * Rr[c];
    float lod = log2(max(fTex * CA.z * uOcDetailInfo.x, 1e-6));
    float res = clamp(1.0 - (lod - uOcDetailLod.x) * uOcDetailLod.y, 0.0, 1.0);
    mss += sigma * sigma * (1.0 - res);
    if (res > 0.0 && sigma > 2e-4) {
      vec2 uh = CB.xy, vh = vec2(-CB.y, CB.x);
      vec4 CW = uOcCascW[c];
      vec2 wq = vGrid * CW.z + CW.xy;
      vec2 warp = vec2(phOcVN(wq), phOcVN(wq + vec2(37.1, 91.7))) * uOcDetailLod.z;     // breaks the periodicity of the tile
      vec2 uv = vec2(dot(vGrid, uh), dot(vGrid, vh)) * CA.z + CA.xy + warp;
      vec2 gx = vec2(dot(dPdx, uh), dot(dPdx, vh)) * CA.z;
      vec2 gy = vec2(dot(dPdy, uh), dot(dPdy, vh)) * CA.z;
      float l1 = CB.z + 1.0; if (l1 > uOcDetailInfo.y - 0.5) l1 = 0.0;
      vec4 tx = mix(textureGrad(uOcDetail, vec3(uv, CB.z), gx, gy), textureGrad(uOcDetail, vec3(uv, l1), gx, gy), CB.w);
      vec2 sl = (tx.rg - 0.5) * (2.0 * OC_SLOPE_RANGE * sigma);
      slope -= uh * sl.x + vh * sl.y;
      if (c >= 2) crestTex += (tx.a - 0.5) * Rr[c];
    }
  }

  vec3 N = normalize(vec3(slope.x, max(1.0 - jac, 0.25), slope.y));
  float micro = mix(uOcFoamParams.z, uOcDetailInfo.w, clamp(Rr.x, 0.0, 1.0)) * (1.0 - 0.6 * oil);
  mss += micro;
  float sigmaS = sqrt(mss);

  // ---- foam: whitecaps, surf, swash ------------------------------------------------------------
  vec4 fo1 = texture(uOcFoam, vGrid / 9.0 + uOcFoamUV.xy);
  vec4 fo2 = texture(uOcFoam, vGrid / 31.0 + uOcFoamUV.zw);
  float lace = clamp(fo1.r * 0.8 + fo2.g * 0.6, 0.0, 1.0);
  // are individual crests resolved?  (round 2: hand over to the specks sooner - between 2.4 and 6 m footprints the resolved
  // crests, without the shorter waves that steepen them, hardly break, and the open sea seen from 1-3 km had no whitecaps at all)
  float capRes = 1.0 - smoothstep(0.1, 0.3, fMaj / 12.0);
  float thr = uOcFoamParams.x * mix(1.0, uOcFoamParams2.x, north), soft = uOcFoamParams.y;
  float rag = (lace - 0.45) * 0.05 + (fo2.b - 0.5) * 0.035;       // ragged edges
  vec3 crest = jacW + 0.25 * crestTex + rag;
  float cap = smoothstep(thr, thr + soft, crest.x) * mix(0.8, 1.0, fo1.a);                            // the breaking crest
  cap = max(cap, smoothstep(thr - 0.02, thr + soft, crest.y) * (0.3 + 0.7 * lace) * 0.85);            // fresh foam just behind it
  cap = max(cap, smoothstep(thr - 0.03, thr + soft * 1.5, crest.z) * lace * lace * 0.6);              // older foam breaking up into lace
  float sj = sqrt(max(dot(uOcVarTail[OC_NSWELL], S2), 1e-8));
  float capMean = 0.75 * phOcErfc(thr / (sj * 1.41421));                          // expected coverage (crest + trailing foam)
  float foam = 0.0;
  if (capRes < 1.0) {
    // crests too small on screen: world-anchored short-lived specks at the pixel scale, converging to the mean coverage
    float fl = log2(max(1.6 * sqrt(fMaj * fMin), 6.0));
    float c0 = exp2(floor(fl));
    float specks = mix(phOcSpeck(g, c0, capMean, uTime), phOcSpeck(g, c0 * 2.0, capMean, uTime + 2.0), fract(fl));
    foam = mix(specks, capMean, smoothstep(180.0, 700.0, c0));
  }
  foam = mix(foam, cap, capRes) * (1.0 - oil);
  // surf on exposed shallows: bands that travel shoreward along the depth gradient
  float db = 1.25 * hsOff + 0.2;                                                 // breaker depth from the offshore wave height
  float surfAmt = smoothstep(0.35, 0.9, hsOff) * (1.0 - smoothstep(0.85 * db, 1.5 * db, depth));
  if (surfAmt > 0.001) {
    float an = phNoise2(g / 37.0) * 1.7 + phNoise2(g / 9.0 + 5.1) * 0.5;
    float bph = fract(depth / db * 2.6 + uTime * 0.13 + an);
    float line = smoothstep(0.0, 0.07, bph) * exp(-3.2 * bph);
    float inner = 1.0 - smoothstep(0.0, 0.5 * db, depth);                        // white water inshore of the break
    foam += surfAmt * clamp(1.5 * line * (0.55 + 0.45 * fo2.b) + (0.22 + 0.5 * inner) * lace, 0.0, 1.0);
    foam += surfAmt * (1.0 - smoothstep(0.0, 0.35, depth)) * (0.55 + 0.35 * sin(uTime * 0.7 + an * 6.0));
  }
  foam = clamp(foam, 0.0, 1.0);

  // ---- light ----------------------------------------------------------------------------------
  // shadow of the key light (sun, or the moon at night): the cloud layer (core hook) and the shadow map (ships, quays)
  float kshadow = 1.0;
#ifdef PH_CLOUD_SHADOW
  kshadow = phCloudShadow(vFogViewPos);
#endif
#if defined(OC_SHADOWMAP) && defined(USE_SHADOWMAP)
  #if NUM_DIR_LIGHT_SHADOWS > 0
  {
    vec4 sc = vDirectionalShadowCoord[0];
    sc.xyz /= sc.w;
    #ifdef USE_REVERSED_DEPTH_BUFFER
      sc.z -= directionalLightShadows[0].shadowBias;
    #else
      sc.z += directionalLightShadows[0].shadowBias;
    #endif
    if (sc.x > 0.0 && sc.x < 1.0 && sc.y > 0.0 && sc.y < 1.0 && sc.z > 0.0 && sc.z < 1.0) {
      #if defined(SHADOWMAP_TYPE_PCF)
        float ms = texture(directionalShadowMap[0], sc.xyz);          // one hardware-filtered tap: soft enough on water
        vec2 ed = min(sc.xy, 1.0 - sc.xy);
        kshadow *= mix(1.0, ms, smoothstep(0.0, 0.03, min(ed.x, ed.y)));
      #endif
    }
  }
  #endif
#endif
  float cshadow = mix(1.0, kshadow, uOcKey.x);            // on the sun's light
  float mshadow = mix(kshadow, 1.0, uOcKey.x);            // on the moon's light
  // downwelling irradiance / pi; the sun part follows the facet a little so waves read from above
  float sunUp = max(uSunDir.y, 0.0);
  // (round 2: 0.65 -> 0.9 - the wave relief is what the sea shows from altitude, where the mirror only holds the even zenith sky)
  float sunFacet = mix(sunUp, max(dot(N, uSunDir), 0.0), 0.9 * smoothstep(-0.02, 0.06, uSunDir.y));
  vec3 Esun = uSunColor * (sunFacet * cshadow) + uMoonColor * (max(uMoonDir.y, 0.0) * mshadow);
  vec3 E = Esun + uAmbientSky;

  // ---- water body: colour, transparency over the sea bed -----------------------------------------
  vec3 body = mix(mix(uOcBodyCoast, uOcBodyDeep, smoothstep(0.0, 1.0, depth * uOcOptics.x)), uOcBodyTurbid, turb);
  // shallows: the bright bed lights the water from below - turquoise over reef flats and sand, pale olive over harbor mud
  float dpos = max(depth, 0.0);
  // patchiness of the bed (sand lanes, coral and weed) and of the water itself (plumes of silt in the harbor, the mottling
  // of the open sea under the trade wind): what keeps the sea from being a flat tint when seen from straight above
  float bedN = phNoise2(g / 85.0 + 7.3) * 0.6 + phNoise2(g / 23.0 + 1.9) * 0.4;
  body = mix(body, uOcBodyReef.rgb * (0.72 + 0.56 * bedN), exp(-dpos * uOcBodyReef.a) * (1.0 - turb) * (0.62 + 0.38 * smoothstep(0.25, 0.7, bedN)));
  body = mix(body, uOcBodyShoal.rgb, exp(-dpos * uOcBodyShoal.a) * turb);
  // open sea: km-scale patches, wave groups and the windrows (streaks along the wind, 100-200 m apart) that give it texture from altitude
  body *= 1.0 + uOcKey.y * (mix(0.30 * broad + 0.10 * gr.z + 0.28 * streak + 0.10 * (gn - 0.5), 0.8 * (gn - 0.5) + 0.4 * broad + 0.3 * streak, turb));
  vec3 ext = mix(uOcExtClear, uOcExtTurbid, turb);
  body = mix(body, uOcOilBody, oil * 0.95);
  float cosT = sqrt(1.0 - (1.0 - V.y * V.y) / 1.7689);
  float path = max(depth, 0.0) * (1.0 / max(cosT, 0.3) + 1.15);
  vec3 Trgb = exp(-ext * path);
  float Tlum = dot(Trgb, vec3(0.25, 0.55, 0.20));
  float Ta = mix(Tlum, sqrt(Trgb.r * Trgb.g), uOcOptics.y) * (1.0 - oil);
  vec3 colBody = body * E * (1.0 - Tlum * (1.0 - oil)) + uOcBedAlbedo * E * max(Trgb - Ta, 0.0) * (uOcOptics.y * (1.0 - oil));
  // light scattered through steep sunlit crests when looking up-sun
  float crestH = smoothstep(0.1, 1.0, hgt / (0.3 * hs + 0.08)) * capRes;
  colBody += uSunColor * cshadow * vec3(0.012, 0.085, 0.075) * (crestH * pow(max(dot(-V, uSunDir), 0.0), 3.0) * (1.0 - turb) * (1.0 - oil));

  // ---- surface reflection -----------------------------------------------------------------------
  float f0 = mix(uOcOptics.w, uOcOptics.z, oil);
  float cosV = clamp(dot(N, V), 0.0, 1.0);
  float F = f0 + (1.0 - f0) * phOcMeanFresnel(cosV, sigmaS);
  vec3 Rv = reflect(-V, N);
  Rv.y = abs(Rv.y);
  float graze = 1.0 - clamp(V.y, 0.0, 1.0);
  Rv = normalize(Rv + vec3(0.0, 1.8 * sigmaS * graze * graze, 0.0));             // rough water at grazing angles mirrors higher sky
  vec3 refl = phOcSky(Rv);
  // under a cloud deck (round 4, env.overcast): the clear sky in the mirror gives way to the grey CIE overcast sky the sky system
  // lights the scene with (Lz (1 + 2 sin el) / 3); the cloud mirror below still draws the cloud field's own pattern on top
  // toward the horizon the deck's base melts into the haze (the sky system's fog colour), as the visible sky does
#ifdef OC_USE_SKY
  if (uOcOvercast.a > 0.0) refl = mix(refl, mix(phSkyFog(Rv), uOcOvercast.rgb * ((1.0 + 2.0 * Rv.y) / 3.0), smoothstep(0.0, 0.5, Rv.y)), uOcOvercast.a);
#endif
#ifdef PH_CLOUD_SHADOW
  if (F > 0.03) {
    // the morning's cumulus in the mirror: grey bases overhead, sunlit sides toward the horizon (skipped where the sea is seen
    // steeply from above: the reflection there is 2 % of a dim zenith and the four texture reads would buy nothing)
    // looked up along the mirror direction of a nearly flat sea: every ripple would throw the lookup kilometres across the
    // layer (pixel noise); the real smear of the image by the waves is what the roughness lift below stands for
    vec3 Nc = normalize(vec3(N.x * 0.12, 1.0, N.z * 0.12));
    vec3 Rc = reflect(-V, Nc);
    Rc.y = abs(Rc.y);
    Rc = normalize(Rc + vec3(0.0, 1.8 * sigmaS * graze * graze, 0.0));
    // the waves smear the image along the line of sight (two lookups spread in elevation by the slope spread), and a
    // ruffled sea never mirrors a cloud as a white cut-out: the opacity is capped (uOcKey.z)
    vec3 wpr = vec3(vLocal.x - uOcRender.x, vLocal.y, vLocal.z - uOcRender.y);
    float sp = clamp(1.4 * sigmaS, 0.015, 0.2);
    float cm = 0.5 * (phOcCloudMirror(wpr, normalize(Rc + vec3(0.0, sp, 0.0))) + phOcCloudMirror(wpr, normalize(vec3(Rc.x, max(Rc.y - sp, 0.0), Rc.z))));
    cm *= uOcKey.z;
    if (cm > 0.001) {
      float side = 1.0 - Rc.y;
      vec3 beam = uSunColor * smoothstep(-0.02, 0.1, uSunDir.y) + uMoonColor;
      beam = mix(beam, vec3(dot(beam, vec3(0.2126, 0.7152, 0.0722))), 0.5);
      vec3 cl = beam * mix(uOcCloud.z, uOcCloud.y, side * side) + uAmbientSky * uOcCloud.w;
      refl = mix(refl, cl, cm);
    }
  }
#endif
  refl *= uOcTune.x;
  // thin-film sheen where the oil is thin
  // sh7b: only the thin fringe of a slick shows interference colours (the body of a bunker-oil slick is a thick brown-black film),
  // and the bands are filtered by the pixel footprint: r7's 0.6 m / 3 m colour noise aliased into grainy purple-blue speckle
  // over every 260 m patch once the ships system fed the patches (br_utah_over, br_oil).  Where the bands are sub-pixel their
  // colours average out to no tint at all, so the sheen fades rather than flickering.
  float sheen = smoothstep(0.0, 0.1, oil) * (1.0 - smoothstep(0.16, 0.4, oil));
  if (sheen > 0.01) {
    float wB = 1.0 - smoothstep(0.35, 1.0, fMaj * 0.1), wF = 1.0 - smoothstep(0.35, 1.0, fMaj * 0.4);
    float thick = 2.2 + 3.0 * mix(0.5, phNoise2(g * 0.1 + 3.1), wB) + 1.0 * mix(0.5, phNoise2(g * 0.4 + 7.0), wF);
    vec3 iri = 0.5 + 0.5 * cos(6.2831853 * (thick * (0.6 + 0.4 * cosV) + vec3(0.0, 0.33, 0.67)));
    refl *= mix(vec3(1.0), 0.6 + 0.8 * iri, 0.45 * sheen * wB);
  }
  float s2 = max(0.5 * mss, 1.5e-4);
  vec3 spec = vec3(0.0);
  if (uSunDir.y > -0.02) spec += uSunColor * (3.14159265 * cshadow * phOcGlitter(uSunDir, V, N, s2, f0));
  if (uMoonDir.y > 0.0 && uMoonColor.g > 1e-5) spec += uMoonColor * (3.14159265 * mshadow * phOcGlitter(uMoonDir, V, N, s2, f0));
  spec = min(spec * uOcTune.y, vec3(uOcTune.z));

  vec3 col = refl * F + spec + (1.0 - F) * colBody;

  // ---- foam shading ------------------------------------------------------------------------------
  vec3 Nf = normalize(mix(vec3(0.0, 1.0, 0.0), N, 0.5));
  vec3 foamCol = uOcFoamAlbedo * (uSunColor * (max(dot(Nf, uSunDir), 0.0) * cshadow) + uMoonColor * (max(dot(Nf, uMoonDir), 0.0) * mshadow) + phAmbient(Nf));
  col = mix(col, foamCol, foam);

  float aw = 1.0 - (1.0 - F) * Ta * (1.0 - foam);                                // opacity of the water over the sea bed
  col /= max(aw, 0.02);
  float alpha = max(aw * shore, 0.002);

  if (uOcTune.w > 0.5) {                                                        // debug views
    if (uOcTune.w < 1.5) col = vec3(st.x, st.y, st.z);
    else if (uOcTune.w < 2.5) col = vec3(clamp(depth / 30.0, 0.0, 1.0), foam, oil);
    else if (uOcTune.w < 3.5) col = N.xzy * 0.5 + 0.5;
    else col = vec3(sqrt(mss) * 3.0, hs / 4.0, capRes);
    alpha = 1.0;
  }
  gl_FragColor = vec4(col, alpha);
  ${FRAG_END}
}
`;
}

export { LOD };
