// CLOUDS - the trade-wind cloud of the morning of 7 December 1941 (system id 'clouds', update order 22).
//
// Technique (see README.md "Clouds" for the reasoning and the cost estimate):
//   1. a ray-marched volume, rendered ONCE per frame into a small off-screen target (a fraction of the drawing
//      buffer by quality tier).  Density = weather map (where cloud can be: clouds_weather.js, from the research
//      dossier + the terrain) x a tileable Perlin-Worley shape volume drifting with the trade wind
//      (clouds_noise.js) eroded by a Worley detail volume.  Lit by the real sun or moon with a short light
//      march (self-shadowing), a three-octave multiple-scattering approximation with a forward lobe (silver
//      lining), sky light from above and sea / land light from below.  The Earth's curvature is applied to the
//      layer (cloud sinks below the horizon with distance); the scene fog is applied to the result.
//   2. one full-screen triangle in the transparent queue of the scene composites that target.  It writes
//      gl_FragDepth (logarithmic, like every other material) from the cloud's own distance, chosen per pixel
//      between the front and the back of the cloud by ordered dither, so aircraft, ships, masts and mountains
//      in front of, inside and behind cloud are resolved by the ordinary depth test without the scene depth
//      being readable.  Rays stop at the terrain (weather map), so cloud behind a ridge never bleeds over it.
//
// Stateless: the field is a pure function of app.time.sim and the camera.  No history, no temporal filter.
import * as THREE from 'three';
import * as geo from '../../core/geo.js';
import { T } from '../../core/timeutil.js';
import * as atmosphere from '../../core/atmosphere.js';
import { buildBaseNoise, buildDetailNoise } from './clouds_noise.js';
import { buildWeather, WEATHER, REGIONS, grownCover, cloudTop } from './clouds_weather.js';

const { VERT_PARS, VERT_END, FRAG_PARS, FRAG_END_NOFOG } = atmosphere;

const DEG = Math.PI / 180;
const clamp = THREE.MathUtils.clamp, sstep = THREE.MathUtils.smoothstep;
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

// ---- tunables (README "Cloud tunables") ----------------------------------------------------------------
export const CLOUDS = {
  slabBottom: 780, slabTop: 2115,       // m: the marched layer (lowest base .. highest top of the weather map)
  maxDistance: 190000,                  // m: nothing is marched beyond this
  earthRadius: 6.36e6,                  // m: the layer follows the curved Earth (alt = y + d^2 / 2R)
  tileBase: 12000, tileDetail: 2000,    // m: horizontal period of the shape / erosion volumes
  noiseBottom: 600, noiseHeight: 2400,  // m: vertical extent of the shape volume
  sigma: 0.013,                         // 1/m: extinction of full-density cloud (visibility inside ~ 75 m)
  edge: 13.0,                           // sharpness of the cloud boundary (density per unit of shape noise above threshold)
  erode: 0.24,                          // how far the erosion volume moves the cloud boundary (in units of shape noise)
  baseRuffle: 0.09,                     // the erosion volume moves the cloud base up / down by this fraction of the cloud depth
  warp: 0.5,                            // displacement of the shape lookup by the weather map's warp channel (tiles)
  sunGain: 0.72,                        // sunlit cloud radiance relative to a white card facing the sun
  ambientGain: 1.5,                     // sky / ground light on the cloud
  glowGain: 0.5,                        // twilight: share of the horizon glow that lights the cloud like a low sun
  cloudAltKm: 1.5,                      // altitude at which the cloud's own sunlight is evaluated (sunrise comes earlier up there)
  epoch: T('07:55'),                    // drift is zero at this sim time
  detailDrift: 1.25, detailVeer: 8,     // the erosion volume moves a little faster and veered: edges evolve
  // off-screen target scale, march steps, light steps by tier
  tiers: {
    low: { scale: 0.25, steps: 44, light: 4, fine: 0.02, coarse: 0.045 },
    medium: { scale: 0.32, steps: 52, light: 4, fine: 0.017, coarse: 0.038 },
    high: { scale: 0.4, steps: 64, light: 5, fine: 0.014, coarse: 0.032 },
    ultra: { scale: 0.5, steps: 96, light: 6, fine: 0.011, coarse: 0.026 },
  },
  minStep: 60,                          // m: smallest march step
  lightStep: 90,                        // m: first step of the light march (each next one is twice as long)
  coarseStep: 150,                      // m: smallest empty-space step
  coarseBias: 0.085,                    // the empty-space test dilates the cloud by this much shape noise per coarseStep of step length, so thin cloud is not stepped over
  occludeTransparents: true,            // second composite pass: cloud depth (stippled by opacity) for the transparent things drawn after it
  // cloud shadows on the scene (core/atmosphere.js hook): 0 = off
  shadowStrength: 0.92, shadowMidAlt: 1350, shadowFade: 300, shadowTauMax: 6, shadowMinElevation: 2.5, shadowFullElevation: 8
};

const FS_VERT = /* glsl */`
out vec2 vNdc;
void main() { vNdc = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

const f = (x) => { const s = String(+x); return /[.e]/.test(s) ? s : s + '.0'; };

// --------------------------------------------------------------------------------------------------------
// the march
// --------------------------------------------------------------------------------------------------------
const MARCH_FRAG = /* glsl */`
precision highp sampler3D;
layout(location = 0) out highp vec4 oColor;      // rgb: in-scattered radiance (premultiplied), a: opacity
layout(location = 1) out highp vec4 oAux;        // r: opacity x front distance (km), g: opacity x back distance (km), b: opacity
in vec2 vNdc;
uniform sampler2D tWeather;
uniform sampler3D tBase;
uniform sampler3D tDetail;
uniform vec3 uCamPos;       // GLOBAL world position of the camera
uniform vec3 uCamX, uCamY, uCamZ;
uniform vec2 uTan;          // 1 / projection[0][0], 1 / projection[1][1]
uniform vec4 uWRect;        // weather map: x0, z0, 1 / span, 1 / span
uniform vec4 uNoise;        // xy: drift of the shape volume (tiles), zw: drift of the erosion volume (tiles)
uniform vec4 uShape;        // x: 1 / shape tile, y: 1 / erosion tile, z: lowland growth, w: sigma
uniform vec4 uSlab;         // x: bottom, y: top, z: max distance, w: erosion
uniform vec4 uStep;         // x: min step, y: fine step per metre of distance, z: coarse step per metre, w: first light step
uniform vec4 uLook;         // x: sun gain, y: ambient gain, z: edge sharpness, w: coarse-test bias
uniform float uWarp;
uniform vec2 uCoarse;       // x: min coarse step
uniform float uBase;        // ruffle of the cloud base (fraction of the cloud depth)
uniform vec3 uKeyDir;       // toward the sun (or the moon when it is the key light)
uniform vec3 uKeyColor;     // its irradiance / PI at cloud altitude
uniform vec3 uAmbTop, uAmbBot;
uniform vec3 uFogColor, uFogSunColor;
uniform vec4 uFogDir;       // xyz: glow direction, w: exponent
uniform vec4 uFogP;         // x: extinction at sea level, y: height falloff, z: reference height

const float INV2R = ${f(1 / (2 * CLOUDS.earthRadius))};

float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5); }   // x 4 PI: isotropic = 1

// Shape value s (cloud where s > 0) from the weather map and the shape volume, plus the vertical fade of the layer.
// p: global position (flat world), alt: altitude above the curved sea.  hShift lifts / lowers the local base and top a little.
float shapeRaw(vec3 p, float alt, float lod, float hShift, out float hN, out float ter, out float fade) {
  vec4 w = textureLod(tWeather, (p.xz - uWRect.xy) * uWRect.zw, 0.0);
  ter = w.b * ${f(WEATHER.terrainScale)};
  float c = w.r;
  c += uShape.z * (1.0 - c) * smoothstep(0.75, 0.3, c);
  float hb = ${f(WEATHER.baseMin)} + w.g * ${f(WEATHER.baseRange)};
  float ht = ${f(WEATHER.topLow)} + ${f(WEATHER.topHigh - WEATHER.topLow)} * smoothstep(0.3, 0.6, c);
  hN = (alt - hb) / (ht - hb) + hShift;
  fade = 0.0;
  if (hN <= 0.0 || hN >= 1.0) return -1.0;
  fade = smoothstep(0.0, 0.045, hN) * smoothstep(1.0, 0.9, hN);
  vec2 uv = p.xz * uShape.x - uNoise.xy + (w.a - 0.5) * uWarp;
  float n = textureLod(tBase, vec3(uv, (alt - ${f(CLOUDS.noiseBottom)}) * ${f(1 / CLOUDS.noiseHeight)}), lod).r;
  float g = 1.0 - 0.9 * pow(hN, 1.4);                    // widest just above the flat base, narrowing to the top
  return n - 1.0 + c * g;
}

// Shape only (no erosion): the light march and the empty-space test.
float densLow(vec3 p, float alt, float lod, float bias, out float hN, out float ter) {
  float fade, s = shapeRaw(p, alt, lod, 0.0, hN, ter, fade);
  return clamp((s + bias) * uLook.z, 0.0, 1.0) * fade;
}

// Full density: the erosion volume pushes the cloud boundary in and out (cauliflower tops and flanks) and ruffles the
// base by a few tens of metres, so the underside is not a featureless sheet.
float densFull(vec3 p, float alt, float lod, float lodD, out float hN, out float ter) {
  float e = textureLod(tDetail, vec3(p.xz * uShape.y - uNoise.zw, alt * uShape.y), lodD).r;
  float fade, s = shapeRaw(p, alt, lod, (e - 0.55) * uBase, hN, ter, fade);
  if (fade <= 0.0) return 0.0;
  return clamp((s + (e - 0.55) * uSlab.w * (0.45 + 0.55 * smoothstep(0.0, 0.3, hN))) * uLook.z, 0.0, 1.0) * fade;
}

float lightTau(vec3 p, float alt) {
  float tau = 0.0, s = 0.0, ds = uStep.w;
  for (int i = 0; i < LIGHT_STEPS; i++) {
    float sm = s + ds * 0.5, hN, ter;
    tau += densLow(p + uKeyDir * sm, alt + uKeyDir.y * sm, min(0.3 + 0.3 * float(i), 1.5), 0.0, hN, ter) * ds;
    s += ds; ds *= 2.0;
  }
  return tau * uShape.w;
}

vec3 shade(float tauL, float cosT, float hN) {
  float p0 = min(mix(hg(cosT, -0.12), hg(cosT, 0.78), 0.55), 9.0);
  float p1 = mix(1.0, p0, 0.25), p2 = mix(1.0, p0, 0.05);
  // direct + two broader, deeper-reaching octaves standing in for multiple scattering
  float e = p0 * exp(-tauL) + 0.50 * p1 * exp(-tauL * 0.3) + 0.16 * p2 * exp(-tauL * 0.09);
  vec3 amb = uAmbTop * (0.42 + 0.58 * hN) + uAmbBot * (0.6 * (1.0 - hN));   // bases: sky light through and around the cloud + light off the sea
  return uKeyColor * (uLook.x * e) + amb * uLook.y;
}

// first crossings of altitude H by alt(t) = y0 + b t + a t^2: x = the near one, y = the far one (after the ray has curved up again)
vec2 cross2(float a, float b, float y0, float H, out float disc) {
  float c = y0 - H;
  disc = b * b - 4.0 * a * c;
  float sq = sqrt(max(disc, 0.0));
  float q = -0.5 * (b + (b < 0.0 ? -sq : sq));
  return vec2(abs(q) > 1e-12 ? c / q : -1.0, q / a);
}

void main() {
  vec3 rd = normalize(uCamX * (vNdc.x * uTan.x) + uCamY * (vNdc.y * uTan.y) - uCamZ);
  float y0 = uCamPos.y, b = rd.y, a = max((1.0 - b * b) * INV2R, 1e-12);
  float dB, dT;
  vec2 cb = cross2(a, b, y0, uSlab.x, dB), ct = cross2(a, b, y0, uSlab.y, dT);
  float t0, t1;
  bool hit = true;
  if (y0 < uSlab.x) { t0 = b >= 0.0 ? cb.x : cb.y; t1 = b >= 0.0 ? ct.x : ct.y; }
  else if (y0 <= uSlab.y) { t0 = 0.0; t1 = b >= 0.0 ? ct.x : (dB >= 0.0 ? cb.x : ct.y); }
  else { hit = b < 0.0 && dT >= 0.0; t0 = ct.x; t1 = dB >= 0.0 ? cb.x : ct.y; }
  if (b < 0.0) t1 = min(t1, y0 / -b);                    // the flat sea
  t1 = min(t1, uSlab.z);
  oColor = vec4(0.0); oAux = vec4(0.0);
  if (!hit || t0 >= t1 || t0 < 0.0) return;

  // Interleaved sampling: the start of the march is offset by a 2 x 2 ordered pattern, and the composite's four taps
  // (half a texel out on each diagonal) average exactly one texel of every phase - four times the sampling density
  // along the ray for the price of one, with no noise left to see.
  vec2 cell = mod(floor(gl_FragCoord.xy), 2.0);
  float xi = (cell.x * 2.0 + cell.y * 3.0 - cell.x * cell.y * 4.0 + ign(gl_FragCoord.xy)) * 0.25;   // quarters 0, 2, 3, 1, each jittered inside its own quarter (stratified: no step contours)
  bool fine = t0 <= 0.0, lastCoarse = false;
  float t = t0 + xi * (fine ? uStep.x : max(uCoarse.x, t0 * uStep.z));
  int miss = 0;
  vec3 L = vec3(0.0);
  float Tr = 1.0, tFront = -1.0, tSum = 0.0, wSum = 0.0, dPrev = 0.0;
  float cosT = dot(rd, uKeyDir);
  for (int i = 0; i < MARCH_STEPS; i++) {
    if (t >= t1 || Tr < 0.012) break;
    float fat = float(i) / float(MARCH_STEPS);
    fat = 1.0 + 3.0 * fat * fat;                          // steps lengthen as the budget runs out, so long rays are still covered
    float dsF = max(uStep.x, t * uStep.y) * fat, dsC = max(uCoarse.x, t * uStep.z) * fat;
    vec3 p = uCamPos + rd * t;
    float alt = p.y + a * t * t, hN, ter;
    if (!fine) {
      // empty-space skipping: a dilated, blurred test; on a hit back up and continue with fine steps
      float dc = densLow(p, alt, clamp(log2(dsC * ${f(1 / (CLOUDS.tileBase / 128))}), 0.0, 1.5), min(uLook.w * dsC / uCoarse.x, 0.45), hN, ter);
      if (p.y < ter) break;
      if (dc <= 0.0) { t += dsC; lastCoarse = true; continue; }
      fine = true; miss = 0; dPrev = 0.0;
      if (lastCoarse) { lastCoarse = false; t = max(t - dsC * 0.7, t0); continue; }
    }
    float d = densFull(p, alt, clamp(log2(dsF * ${f(1 / (CLOUDS.tileBase / 128))}), 0.0, 1.5), clamp(log2(dsF * ${f(1 / (CLOUDS.tileDetail / 64))}) - 1.0, 0.0, 4.0), hN, ter);
    if (p.y < ter) break;                                 // inside the mountain: nothing beyond is visible
    float dm = 0.5 * (d + dPrev);                         // trapezoid: thin cloud does not flicker with the sample phase
    dPrev = d;
    if (dm > 0.0) {
      if (d > 0.0) miss = 0;
      float Ti = exp(-dm * uShape.w * dsF);
      float wgt = Tr * (1.0 - Ti);
      L += shade(lightTau(p, alt), cosT, clamp(hN, 0.0, 1.0)) * wgt;
      Tr *= Ti;
      if (tFront < 0.0) tFront = t - 0.5 * dsF;
      tSum += wgt * (t - 0.5 * dsF); wSum += wgt;
    } else if (++miss > 3) { fine = false; lastCoarse = false; }
    t += dsF;
  }
  if (wSum <= 0.0) return;
  float A = min((1.0 - Tr) / 0.988, 1.0);
  L *= A / (1.0 - Tr);
  float tMean = tSum / wSum;
  // aerial perspective: the scene's analytic height fog (core/atmosphere.js phFog) at the cloud's mean distance
  float ka = uFogP.y * rd.y * tMean;
  float integ = abs(ka) > 1e-3 ? (1.0 - exp(-ka)) / ka : 1.0 - 0.5 * ka;
  float fogAmt = 1.0 - exp(-uFogP.x * exp(-uFogP.y * max(y0 - uFogP.z, -200.0)) * tMean * integ);
  vec3 fogCol = mix(uFogColor, uFogSunColor, pow(max(dot(rd, uFogDir.xyz), 0.0), uFogDir.w));
  L = mix(L, fogCol * A, clamp(fogAmt, 0.0, 1.0));
  oColor = vec4(L, A);
  float tBack = max(2.0 * tMean - tFront, tFront);
  oAux = vec4(A * tFront * 1e-3, A * tBack * 1e-3, A, 1.0);
}`;

// --------------------------------------------------------------------------------------------------------
// the composite (in the scene, transparent queue)
// --------------------------------------------------------------------------------------------------------
const COMP_VERT = /* glsl */`
${VERT_PARS}
varying vec2 vTan;
void main() {
  gl_Position = vec4(position.xy, 1.0, 1.0);
  vTan = position.xy * vec2(1.0 / projectionMatrix[0][0], 1.0 / projectionMatrix[1][1]);
  ${VERT_END}
}`;

const COMP_FRAG = /* glsl */`
${FRAG_PARS}
uniform sampler2D tCloud;
uniform sampler2D tCloudAux;
uniform vec2 uResolution;
uniform vec2 uCloudTexel;
varying vec2 vTan;
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
void main() {
  vec2 uv = gl_FragCoord.xy / uResolution;
  // four taps half a march texel out on each diagonal: a 3 x 3 tent that weights the four interleaved phases of the
  // march equally (everything is premultiplied by opacity, so it filters correctly)
  vec2 o = uCloudTexel * 0.5;
  vec4 aux = (texture2D(tCloudAux, uv + o) + texture2D(tCloudAux, uv - o) + texture2D(tCloudAux, uv + vec2(o.x, -o.y)) + texture2D(tCloudAux, uv + vec2(-o.x, o.y))) * 0.25;
  #ifdef DEPTH_ONLY
    // second pass: put the cloud into the depth buffer, stippled by its opacity, so that the transparent things drawn
    // later (smoke, flak, tracers, wakes, propeller discs) are hidden by cloud in front of them and not by cloud behind
    if (aux.b < 0.004 || aux.b < ign(gl_FragCoord.xy + 71.0)) discard;
  #else
    vec4 c = (texture2D(tCloud, uv + o) + texture2D(tCloud, uv - o) + texture2D(tCloud, uv + vec2(o.x, -o.y)) + texture2D(tCloud, uv + vec2(-o.x, o.y))) * 0.25;
    if (c.a < 0.004) discard;
  #endif
  float inv = 1.0 / max(aux.b, 1e-4);
  // a depth between the front and the back of the cloud, by ordered dither: on average an object at distance s
  // inside the cloud is covered by the share of the cloud that lies in front of it
  float dist = mix(aux.r, aux.g, ign(gl_FragCoord.xy + 17.0)) * inv * 1000.0;
  float viewDepth = dist / length(vec3(vTan, 1.0));
  #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
    gl_FragDepth = log2(1.0 + max(viewDepth, 0.0)) * logDepthBufFC * 0.5;
  #else
    gl_FragDepth = gl_FragCoord.z;
  #endif
  #ifdef DEPTH_ONLY
    gl_FragColor = vec4(0.0);
  #else
    gl_FragColor = vec4(c.rgb / c.a, c.a);
    ${FRAG_END_NOFOG}
    gl_FragColor.rgb *= gl_FragColor.a;                  // premultiplied blending
  #endif
}`;

/**
 * Tiling shadow mask for the core hook: the vertical optical depth of the shape volume for cover 0.2 / 0.4 / 0.6 / 0.8
 * (RGBA, value = optical depth / shadowTauMax), same density law as the march without the erosion.
 */
export function buildShadowTile(base, nx, ny) {
  const out = new Uint8Array(nx * nx * 4), dy = CLOUDS.noiseHeight / ny;
  for (let k = 0; k < 4; k++) {
    const c = 0.2 * (k + 1), hb = 1000, ht = cloudTop(c);
    for (let y = 0; y < ny; y++) {
      const hN = (CLOUDS.noiseBottom + (y + 0.5) * dy - hb) / (ht - hb);
      if (hN <= 0 || hN >= 1) continue;
      const g = c * (1 - 0.9 * Math.pow(hN, 1.4)) - 1, fade = sstep(hN, 0, 0.045) * (1 - sstep(hN, 0.9, 1));
      const w = fade * dy * CLOUDS.sigma / CLOUDS.shadowTauMax * 255, row = y * nx * nx;
      for (let i = 0; i < nx * nx; i++) {
        const d = (base[row + i] / 255 + g) * CLOUDS.edge;
        if (d > 0) out[i * 4 + k] = Math.min(255, out[i * 4 + k] + (d > 1 ? 1 : d) * w);
      }
    }
  }
  return out;
}

function fullScreenTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

function tex3d(data, nx, nz, ny, wrapR) {
  const t = new THREE.Data3DTexture(data, nx, nz, ny);
  t.format = THREE.RedFormat; t.type = THREE.UnsignedByteType;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.wrapR = wrapR;
  t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true;
  return t;
}

const _c = new THREE.Color(), _v = new THREE.Vector3(), _size = new THREE.Vector2(), _tmp = [0, 0, 0];

const clouds = {
  id: 'clouds',
  order: 22,
  CLOUDS, WEATHER, REGIONS,
  enabled: true,

  async init(app) {
    this.app = app;
    const tier = CLOUDS.tiers[app.quality.tier] || CLOUDS.tiers.medium;
    this.tier = tier;

    // ---- data: weather map + noise volumes (CPU, deterministic) ----
    let windFromDeg = WEATHER.windFromDeg, windKn = WEATHER.windKn;
    this.dossier = 'not found (built-in wind aloft)';
    try {
      const url = app.asset('research/environment.json');
      const head = await fetch(url, { method: 'HEAD', cache: 'no-cache' });
      if (head.ok) {
        const d = readWindAloft(await app.loadJSON('research/environment.json'));
        if (d) { windFromDeg = d.fromDeg; windKn = d.kn; this.dossier = `research/environment.json windAloft ${d.fromDeg.toFixed(1)} deg / ${d.kn.toFixed(1)} kn`; }
      }
    } catch (e) { /* keep the defaults */ }
    this.windFromDeg = windFromDeg;
    this.wind = geo.headingToVec(windFromDeg + 180).multiplyScalar(windKn * geo.KT);     // m/s, the direction the layer moves TOWARD
    this.weather = buildWeather(app.height, { windFromDeg });
    const wt = new THREE.DataTexture(this.weather.data, this.weather.size, this.weather.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    wt.minFilter = wt.magFilter = THREE.LinearFilter; wt.wrapS = wt.wrapT = THREE.ClampToEdgeWrapping;
    wt.generateMipmaps = false; wt.flipY = false; wt.colorSpace = THREE.NoColorSpace; wt.needsUpdate = true;
    this.weatherTexture = wt;
    const small = app.quality.tier === 'low';
    const nb = small ? 96 : 128, nby = small ? 16 : 24, nd = small ? 48 : 64;
    const baseData = buildBaseNoise(nb, nby, CLOUDS.noiseHeight / CLOUDS.tileBase);
    this.baseTexture = tex3d(baseData, nb, nb, nby, THREE.ClampToEdgeWrapping);
    // cloud shadows on the scene: hand the cover map and a tiling column-density mask to the core hook (if this core has it)
    this.shadowHook = atmosphere.cloudShadow || null;
    if (this.shadowHook) {
      const st = new THREE.DataTexture(buildShadowTile(baseData, nb, nby), nb, nb, THREE.RGBAFormat, THREE.UnsignedByteType);
      st.minFilter = st.magFilter = THREE.LinearFilter; st.wrapS = st.wrapT = THREE.RepeatWrapping;
      st.generateMipmaps = false; st.flipY = false; st.colorSpace = THREE.NoColorSpace; st.needsUpdate = true;
      this.shadowTile = st;
      this.shadowHook.weather.value = wt;
      this.shadowHook.tile.value = st;
    }
    this.detailTexture = tex3d(buildDetailNoise(nd), nd, nd, nd, THREE.RepeatWrapping);

    // ---- off-screen march ----
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false,
      generateMipmaps: false, colorSpace: THREE.NoColorSpace,
    });
    this.target.textures[0].name = 'clouds.color'; this.target.textures[1].name = 'clouds.aux';
    const W = WEATHER;
    this.uniforms = {
      tWeather: { value: wt }, tBase: { value: this.baseTexture }, tDetail: { value: this.detailTexture },
      uCamPos: { value: new THREE.Vector3() }, uCamX: { value: new THREE.Vector3() }, uCamY: { value: new THREE.Vector3() }, uCamZ: { value: new THREE.Vector3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uWRect: { value: new THREE.Vector4(W.x0, W.z0, 1 / W.span, 1 / W.span) },
      uNoise: { value: new THREE.Vector4() },
      uShape: { value: new THREE.Vector4(1 / CLOUDS.tileBase, 1 / CLOUDS.tileDetail, 0, CLOUDS.sigma) },
      uSlab: { value: new THREE.Vector4(CLOUDS.slabBottom, CLOUDS.slabTop, CLOUDS.maxDistance, CLOUDS.erode) },
      uStep: { value: new THREE.Vector4(CLOUDS.minStep, tier.fine, tier.coarse, CLOUDS.lightStep) },
      uLook: { value: new THREE.Vector4(CLOUDS.sunGain, CLOUDS.ambientGain, CLOUDS.edge, CLOUDS.coarseBias) }, uWarp: { value: CLOUDS.warp }, uCoarse: { value: new THREE.Vector2(CLOUDS.coarseStep, 0) }, uBase: { value: CLOUDS.baseRuffle },
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyColor: { value: new THREE.Color() },
      uAmbTop: { value: new THREE.Color() }, uAmbBot: { value: new THREE.Color() },
      uFogColor: { value: new THREE.Color() }, uFogSunColor: { value: new THREE.Color() },
      uFogDir: { value: new THREE.Vector4(0, 1, 0, 6) }, uFogP: { value: new THREE.Vector4(6e-5, 1 / 2000, 0, 0) },
    };
    this.marchMaterial = new THREE.ShaderMaterial({
      name: 'CloudMarch', glslVersion: THREE.GLSL3, uniforms: this.uniforms, vertexShader: FS_VERT, fragmentShader: MARCH_FRAG,
      defines: { MARCH_STEPS: tier.steps, LIGHT_STEPS: tier.light },
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false, fog: false,
    });
    this.marchScene = new THREE.Scene();
    const mm = new THREE.Mesh(fullScreenTriangle(), this.marchMaterial);
    mm.frustumCulled = false;
    this.marchScene.add(mm);
    this.marchCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    // ---- composite ----
    this.material = new THREE.ShaderMaterial({
      name: 'CloudComposite', vertexShader: COMP_VERT, fragmentShader: COMP_FRAG,
      uniforms: { tCloud: { value: this.target.textures[0] }, tCloudAux: { value: this.target.textures[1] }, uResolution: app.uniforms.uResolution, uCloudTexel: { value: new THREE.Vector2(1, 1) } },
      transparent: true, depthTest: true, depthWrite: false, fog: false, toneMapped: true,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(fullScreenTriangle(), this.material);
    this.mesh.name = 'clouds';
    this.mesh.frustumCulled = false;
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    // First of the transparent queue after the sea (-100): everything else transparent is drawn after the cloud and is
    // depth-tested against the cloud's stippled depth, written by the second mesh.
    this.mesh.renderOrder = -50;
    this.depthMaterial = new THREE.ShaderMaterial({
      name: 'CloudDepth', vertexShader: COMP_VERT, fragmentShader: COMP_FRAG, defines: { DEPTH_ONLY: 1 },
      uniforms: this.material.uniforms, transparent: true, depthTest: true, depthWrite: true, colorWrite: false, fog: false,
      blending: THREE.NoBlending, toneMapped: false,
    });
    this.depthMesh = new THREE.Mesh(this.mesh.geometry, this.depthMaterial);
    this.depthMesh.name = 'clouds.depth';
    this.depthMesh.frustumCulled = false;
    this.depthMesh.matrixAutoUpdate = false;
    this.depthMesh.castShadow = this.depthMesh.receiveShadow = false;
    this.depthMesh.renderOrder = -49;
    app.world.add(this.mesh, this.depthMesh);

    this.keyColor = new THREE.Color();
    this.keyIsMoon = false;
    this._fit(app);
    this.update(app);
  },

  _fit(app) {
    if (!this.target) return;                              // core calls resize() before init()
    app.renderer.getDrawingBufferSize(_size);
    const w = Math.max(8, Math.ceil(_size.x * this.tier.scale)), h = Math.max(8, Math.ceil(_size.y * this.tier.scale));
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.material.uniforms.uCloudTexel.value.set(1 / w, 1 / h);
  },

  resize(app) { this._fit(app); },

  /** Lowland cloud growth (0..growMax) at a sim time - see WEATHER.growStart. */
  growAt(t) { return WEATHER.growMax * sstep(t, T(WEATHER.growStart), T(WEATHER.growEnd)); },

  /** Drift of the layer since the epoch (m, global x / z): where the air that is here now was at the epoch is p - drift. */
  driftAt(t, out = new THREE.Vector3()) { return out.copy(this.wind).multiplyScalar(t - CLOUDS.epoch); },

  /** The weather map at a world position and sim time: { cover, baseM, topM, terrainM }. */
  weatherAt(x, z, t = this.app.time.sim) { return this.weather.sample(x, z, this.growAt(t)); },

  update(app) {
    const on = this.enabled && app.worldVisible !== false;
    this.mesh.visible = on;
    this.depthMesh.visible = on && CLOUDS.occludeTransparents;
    if (!on) { if (this.shadowHook) this.shadowHook.a[3] = 0; return; }
    const env = app.env, cam = app.camera, time = app.time, u = this.uniforms, L = CLOUDS;
    this._fit(app);

    // ---- camera ----
    u.uCamPos.value.copy(cam.position);
    u.uCamX.value.set(1, 0, 0).applyQuaternion(cam.quaternion);
    u.uCamY.value.set(0, 1, 0).applyQuaternion(cam.quaternion);
    u.uCamZ.value.set(0, 0, 1).applyQuaternion(cam.quaternion);
    const pe = cam.projectionMatrix.elements;
    u.uTan.value.set(1 / pe[0], 1 / pe[5]);

    // ---- the field at this sim time (double precision here, wrapped to one tile for the GPU) ----
    const dt = time.sim - L.epoch, w = this.wind;
    const wrap = (v) => v - Math.floor(v);
    const veer = L.detailVeer * DEG, cv = Math.cos(veer), sv = Math.sin(veer), k = L.detailDrift;
    u.uNoise.value.set(wrap(w.x * dt / L.tileBase), wrap(w.z * dt / L.tileBase),
      wrap((w.x * cv - w.z * sv) * k * dt / L.tileDetail), wrap((w.x * sv + w.z * cv) * k * dt / L.tileDetail));
    u.uShape.value.set(1 / L.tileBase, 1 / L.tileDetail, this.growAt(time.sim), L.sigma);
    u.uSlab.value.set(L.slabBottom, L.slabTop, L.maxDistance, L.erode);
    u.uStep.value.set(L.minStep, this.tier.fine, this.tier.coarse, L.lightStep);
    u.uLook.value.set(L.sunGain, L.ambientGain, L.edge, L.coarseBias); u.uWarp.value = L.warp; u.uCoarse.value.x = L.coarseStep; u.uBase.value = L.baseRuffle;

    // ---- light ----
    // The sun as the CLOUD sees it: up there the sun clears the horizon earlier than at sea level and the
    // mountains do not hide it, so the cloud is lit pink a few minutes before the harbor is.
    const sky = app.getSystem ? app.getSystem('sky') : null, st = sky && !sky.failed ? sky.state : null;
    const sun = this.keyColor;
    if (st && st.model && sky.LOOK) {
      const h = L.cloudAltKm, Rg = 6360, dip = Math.acos(Rg / (Rg + h)) / DEG;
      const el = env.sunElevation;
      const frac = sstep(el, -dip - 0.27, -dip + 0.27);
      st.model.transmittance(h, Math.sin(Math.max(el, -dip + 0.02) * DEG), _tmp);
      const KB = st.K * st.preExposure, wb = sky.LOOK.whiteBalance;
      sun.setRGB(KB * wb[0] * _tmp[0] * frac, KB * wb[1] * _tmp[1] * frac, KB * wb[2] * _tmp[2] * frac);
      // twilight: the glow along the horizon under the sun lights the cloud like a broad, low sun
      const tw = L.glowGain * (1 - sstep(el, 1, 7)) * sstep(el, -16, -9);
      if (tw > 0 && sky.sampleSky) {
        const az = env.sunAzimuth * DEG, e = 3.5 * DEG;
        _v.set(Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e));
        sky.sampleSky(_v, _c);
        sun.r += _c.r * tw; sun.g += _c.g * tw; sun.b += _c.b * tw;
      }
    } else sun.copy(env.sunColor);
    const moonKey = lum(env.moonColor) > lum(sun);
    this.keyIsMoon = moonKey;
    const dir = moonKey ? env.moonDir : env.sunDir;
    u.uKeyDir.value.copy(dir);
    if (u.uKeyDir.value.y < -0.02) { u.uKeyDir.value.y = -0.02; u.uKeyDir.value.normalize(); }   // a sun below the horizon lights the bases, almost level
    u.uKeyColor.value.copy(moonKey ? env.moonColor : sun).multiplyScalar(1 / Math.PI);
    u.uAmbTop.value.copy(env.ambientSky).multiplyScalar(1 / Math.PI);
    u.uAmbBot.value.copy(env.ambientGround).multiplyScalar(1 / Math.PI);

    // ---- fog: the same numbers core hands to every material (app._syncUniforms) ----
    u.uFogColor.value.copy(env.fogColor);
    u.uFogSunColor.value.copy(env.fogSunColor);
    const glow = env.sunElevation > -8 ? env.sunDir : env.moonDir;
    u.uFogDir.value.set(glow.x, glow.y, glow.z, env.fogSunPower);
    u.uFogP.value.set(env.fogDensity, env.fogHeightFalloff, 0, 0);

    // ---- cloud shadows on land, ships and aircraft below the layer (core/atmosphere.js hook) ----
    const sh = this.shadowHook;
    if (sh) {
      // the light being shadowed is the scene's key light (the sky system's choice of sun or moon at ground level)
      const sd = (sky && typeof sky.keyIsMoon === 'boolean' ? sky.keyIsMoon : moonKey) ? env.moonDir : env.sunDir;
      const o = app.origin, el = Math.asin(clamp(sd.y, -1, 1)) / DEG;
      const strength = L.shadowStrength * sstep(el, L.shadowMinElevation, L.shadowFullElevation);
      const ky = Math.max(sd.y, Math.sin(L.shadowMinElevation * DEG));
      sh.a[0] = WEATHER.x0 - o.x; sh.a[1] = WEATHER.z0 - o.z; sh.a[2] = 1 / WEATHER.span; sh.a[3] = strength;
      sh.b[0] = sd.x / ky; sh.b[1] = sd.z / ky; sh.b[2] = L.shadowMidAlt; sh.b[3] = 1 / L.tileBase;
      sh.c[0] = wrap(u.uNoise.value.x - o.x / L.tileBase); sh.c[1] = wrap(u.uNoise.value.y - o.z / L.tileBase);
      sh.c[2] = u.uShape.value.z; sh.c[3] = L.shadowTauMax * Math.min(1 / ky, 3);
      sh.d[0] = L.warp; sh.d[1] = L.shadowFade;
    }

    // ---- march ----
    const r = app.renderer;
    const rt = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const xr = r.xr.enabled, ac = r.autoClear;
    r.xr.enabled = false; r.autoClear = false;
    r.setRenderTarget(this.target);
    r.render(this.marchScene, this.marchCamera);
    r.setRenderTarget(rt, face, mip);
    r.xr.enabled = xr; r.autoClear = ac;
  },

  /** Diagnostics for dev tools / tests. */
  debug() {
    const u = this.uniforms, a = (v) => v.toArray().map((x) => +x.toPrecision(4));
    return {
      tier: this.app.quality.tier, target: [this.target.width, this.target.height], steps: this.tier.steps, light: this.tier.light,
      dossier: this.dossier, wind: a(this.wind), grow: +u.uShape.value.z.toFixed(3), noise: a(u.uNoise.value),
      keyIsMoon: this.keyIsMoon, keyDir: a(u.uKeyDir.value), keyColor: a(u.uKeyColor.value), ambTop: a(u.uAmbTop.value), ambBot: a(u.uAmbBot.value),
    };
  },

  dispose(app) {
    app.world.remove(this.mesh, this.depthMesh);
    this.mesh.geometry.dispose(); this.material.dispose(); this.depthMaterial.dispose(); this.marchMaterial.dispose(); this.marchScene.children[0].geometry.dispose();
    this.target.dispose(); this.weatherTexture.dispose(); this.baseTexture.dispose(); this.detailTexture.dispose();
    if (this.shadowHook) { this.shadowHook.a[3] = 0; if (this.shadowTile) this.shadowTile.dispose(); }
  },
};

/** Drift of the cloud layer from research/environment.json: the mean of weather.oahu.windAloft between 1000 and 2000 m. */
export function readWindAloft(json) {
  const list = json && json.weather && json.weather.oahu && json.weather.oahu.windAloft;
  if (!Array.isArray(list)) return null;
  let x = 0, z = 0, n = 0;
  for (const w of list) {
    if (!(w.altM >= 1000 && w.altM <= 2000) || !Number.isFinite(+w.fromDeg) || !Number.isFinite(+w.kn) || +w.kn < 0 || +w.kn > 60) continue;
    const v = geo.headingToVec(+w.fromDeg).multiplyScalar(+w.kn);
    x += v.x; z += v.z; n++;
  }
  if (!n) return null;
  x /= n; z /= n;
  return { fromDeg: (geo.vecToHeading(x, z) + 360) % 360, kn: Math.hypot(x, z) };
}

export { CLOUDS as LOOK, grownCover };
export default clouds;
