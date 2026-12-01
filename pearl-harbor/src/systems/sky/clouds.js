// CLOUDS - the trade-wind cloud of the morning of 7 December 1941 (system id 'clouds', update order 22).
//
// Technique (see README.md "Clouds" for the reasoning and the cost estimate):
//   1. a ray-marched volume, rendered ONCE per frame into a small off-screen target (a fraction of the drawing
//      buffer by quality tier).  Density = weather map (where cloud can be: clouds_weather.js, from the research
//      dossier + the terrain) x a 2-D cumulus field of flat-based domes (clouds_field.js, round 2) drifting with the
//      wind aloft, warped and eroded by a 3-D Worley volume (cauliflower; a finer octave near the camera).  Lit by the
//      real sun or moon with a short light march (self-shadowing), a three-octave multiple-scattering approximation with a
//      forward lobe (silver lining), sky light from above and sea / land light from below.  Beyond a march-pixel
//      footprint of 320-750 m the puffs give way to a far layer of the field's mean opacity.  The Earth's curvature is
//      applied to the layer; the scene fog is applied to the result.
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
import { buildDetailNoise } from './clouds_noise.js';
import { buildWeather, WEATHER, REGIONS, KEEP_CLEAR, SHADOW_MID_ALT, grownCover, cloudTop } from './clouds_weather.js';
import { buildCumulusField, buildFieldTextures, FIELD, PROFILE, profileG } from './clouds_field.js';

const { VERT_PARS, VERT_END, FRAG_PARS, FRAG_END_NOFOG } = atmosphere;

const DEG = Math.PI / 180;
const clamp = THREE.MathUtils.clamp, sstep = THREE.MathUtils.smoothstep;
const lum = (c) => 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;

// ---- tunables (README "Cloud tunables") ----------------------------------------------------------------
export const CLOUDS = {
  slabBottom: 780, slabTop: 2115,       // m: the marched layer (lowest base .. highest top of the weather map)
  maxDistance: 300000,                  // m: nothing is marched beyond this HORIZONTAL range (a straight-down view from orbit is not cut).
                                        // Round 7: 190 -> 300 km, so a ray grazing the sea horizon from a few hundred metres up still crosses the deck
  earthRadius: 6.36e6,                  // m: the layer follows the curved Earth (alt = y + d^2 / 2R)
  tileBase: FIELD.tile, tileDetail: 2000, // m: horizontal period of the cumulus field / of the erosion volume
  sigma: 0.016,                         // 1/m: extinction of full-density cloud (visibility inside ~ 60 m)
  edge: 22.0,                           // sharpness of the cloud boundary (density per unit of field above threshold): crisp edges
  erode: 0.2,                           // how far the erosion volume moves the cloud boundary (in units of the field)
  erodeHi: 0.3,                        // share of the 4x finer erosion octave close to the camera (aircraft close-ups)
  hiDetailDist: 7000,                   // m: the fine octave fades out by this distance
  erodeFine: 0.45, fineDist: 3000,      // round 7 (tiers with fine > 1): share of a third, 4x finer octave and where it is gone (m)
  baseRuffle: 0.03,                     // the erosion volume moves the flat base up / down by this fraction of the cloud depth
  warp: 0.5,                            // displacement of the field lookup by the weather map's warp channel (tiles)
  warp3d: 110,                          // m: 3-D warp of the field lookup by the erosion volume (no vertical extrusion look)
  warp3dNear: 45,                       // round 7: its amplitude where it is read from the erosion fetch itself (tiers without warpLF)
  topRound: 0.09,                       // round 7: the threshold rises by this x cover over the top 30 % of the layer: domed tops, no mesas
  shear: 0.012,                         // tops lean downwind by this many tiles (wind shear in the layer)
  sunGain: 0.78,                        // sunlit cloud radiance relative to a white card facing the sun
  ambientGain: 1.25,                    // sky / ground light on the cloud
  glowGain: 0.5,                        // twilight: share of the horizon glow that lights the cloud like a low sun
  cloudAltKm: 1.5,                      // altitude at which the cloud's own sunlight is evaluated (sunrise comes earlier up there)
  epoch: T('07:55'),                    // drift is zero at this sim time
  detailDrift: 1.25, detailVeer: 8,     // the erosion volume moves a little faster and veered: edges evolve
  // off-screen target scale, march steps, light steps by tier.  fine / coarse: step per metre of distance; lightGrow: the
  // light march's step growth.  The cost table is in the README.
  tiers: {
    // lightErode (round 7): light steps that also read the erosion volume (cauliflower self-shadowing)
    // look (round 8): overrides of the shape constants below - billow: large 3-D lobes (cauliflower; field units),
    // fieldLod: the 2-D footprint is read this many mips blurred (its fine detail no longer extrudes into vertical streaks;
    // the 3-D erosion carries the detail), topVar: share of the layer depth by which some tops stand lower
    low: { scale: 0.25, steps: 40, light: 3, lightMax: 8, fine: 0.02, coarse: 0.05, lightGrow: 2.6, lightErode: 0 },
    medium: { scale: 0.32, steps: 48, light: 4, lightMax: 10, fine: 0.016, coarse: 0.042, lightGrow: 2.3, lightErode: 0, look: { billow: 0.5, fieldLod: 2, topVar: 0.5, erode: 0.36, edge: 19 } },
    high: { scale: 0.4, steps: 52, light: 4, lightMax: 12, fine: 0.013, coarse: 0.036, lightGrow: 2.3, lightErode: 1, octaves: 2, warpLF: 1, look: { billow: 0.6, fieldLod: 3, topVar: 0.5, erode: 0.42, edge: 18, erodeHi: 0.5, hiDetailDist: 15000 } },
    ultra: { scale: 0.5, steps: 80, light: 5, lightMax: 24, fine: 0.01, coarse: 0.03, lightGrow: 2.0, lightErode: 2, octaves: 2, warpLF: 1, look: { billow: 0.6, fieldLod: 3, topVar: 0.5, erode: 0.42, edge: 18, erodeHi: 0.5, hiDetailDist: 15000 } },
    // film: offline video renders only (?clouds=film, tools/film.mjs) - a full-size target and short steps, too slow for
    // live playback; with averaged sub-frames (setSeed) the march's dither pattern does not show at 4K
    film: { scale: 1.0, steps: 320, light: 8, lightMax: 64, fine: 0.004, coarse: 0.012, lightGrow: 1.7, lightErode: 2, octaves: 2, warpLF: 1, minStep: 10, look: { billow: 0.6, fieldLod: 3, topVar: 0.5, erode: 0.42, edge: 18, erodeHi: 0.5, hiDetailDist: 15000 } },
  },
  billowScale: 0.35,                    // round 8: the large billows read the erosion volume this much coarser (lobes of ~200-500 m)
  billowMean: 0.606,                    // mean of the erosion volume (tools: buildDetailNoise): the billows are centred on it, so they move the
                                        // boundary out and in by equal amounts and the researched cover fractions stay as they are
  topVarScale: 6000,                    // m: scale of the top-height variation (tiers' look.topVar)
  budgetRamp: 0.3,                      // round 7b: share of MARCH_STEPS after which steps also lengthen with the loop index (coverage of long rays)
  minStep: 30,                          // m: smallest march step
  lightStep: 32,                        // m: first step of the light march
  coarseStep: 140,                      // m: smallest empty-space step
  slabSamples: 12,                      // at least this many fine samples per crossing of the layer (overhead views)
  farStart: 320, farEnd: 750,           // m: march-pixel footprint where the far layer (mean opacity, no puffs) takes over
  farStep: [3000, 6000],                // round 7b: m, fine-step length where it also takes over (no aliased holes far out)
  noiseBottom: 600, noiseHeight: 2400,  // legacy 3-D shape volume (clouds_noise.js buildBaseNoise, still checked by tools/cld-check.mjs; not drawn)
  occludeTransparents: true,            // second composite pass: cloud depth for the transparent things drawn after it
  occludeMin: 0.4,                      // round 7: cloud opacity from which that depth is written (was a stipple by opacity: g5-12)
  // cloud shadows on the scene (core/atmosphere.js hook): 0 = off.  Thick core cuts the sun by `shadowStrength`, a thin
  // edge (optical depth 0.3-0.7) by 25-45 %; the sky light is never touched.
  shadowStrength: 0.87, shadowMidAlt: SHADOW_MID_ALT, shadowFade: 300, shadowTauMax: 6, shadowMinElevation: 2.5, shadowFullElevation: 8,
  shadowDistance: 450000,               // m: no cloud shadow beyond this distance from the camera (core default 190 km)
  // overhead plates (round 5): seen from tens of km up the cumulus field is a fine white speckle (sub-pixel puffs) that hides
  // the island the narration points at.  From `from` to `to` metres above the layer's top the cloud's opacity falls to `keep`
  // and its shadow to `shadowKeep` (a pure function of the camera height; no film camera flies between 4 and 70 km)
  overview: { from: 20000, to: 80000, keep: 0, shadowKeep: 0.35 },   // fa5: keep 0 (was 0.2): from the plates the faded layer read as a grey speckle, not cloud; the shadows stay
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
uniform sampler2D tWeather;  // cover, base, terrain, warp (mirrored repeat beyond the 512 km map)
uniform sampler2D tField;    // the cumulus field: R mean, G max (hand-made mips)
uniform vec4 uMeanOpacity;  // mean column opacity of the field for cover 0.2 / 0.4 / 0.6 / 0.8: the far layer
uniform sampler3D tDetail;   // erosion
uniform vec3 uCamPos;       // GLOBAL world position of the camera
uniform vec3 uCamX, uCamY, uCamZ;
uniform vec2 uTan;          // 1 / projection[0][0], 1 / projection[1][1]
uniform vec4 uWRect;        // weather map: x0, z0, 1 / span, 1 / span
uniform vec4 uNoise;        // xy: drift of the field (tiles), zw: drift of the erosion volume (tiles)
uniform vec4 uShape;        // x: 1 / field tile, y: 1 / erosion tile, z: lowland growth, w: sigma
uniform vec4 uSlab;         // x: bottom, y: top, z: max horizontal range, w: erosion
uniform vec4 uStep;         // x: min step, y: fine step per metre of distance, z: coarse step per metre, w: first light step
uniform vec4 uLook;         // x: sun gain, y: ambient gain, z: edge sharpness, w: light step growth
uniform vec4 uFar;          // x, y: footprint where the far layer starts / is complete (m), z: radians per march pixel, w: fine-erosion distance
uniform vec4 uShear;        // xy: lean of the tops (tiles), z: fine-erosion share, w: base ruffle
uniform vec2 uCoarse;       // x: min coarse step, y: min samples per crossing of the layer
uniform vec2 uFine;         // round 7: share and fade distance (m) of the third erosion octave (FINE_OCTAVES > 1)
uniform vec2 uFar2;         // round 7b: fine-step length (m) over which the far layer takes over (start, full)
uniform vec2 uShape2;       // round 7: x top rounding, y amplitude (m) of the 3-D warp when it comes from the erosion fetch (no WARP_LF)
uniform float uWarp;
uniform float uWarp3;       // 3-D warp of the field lookup (m, x 2 x (channel - 0.5))
uniform vec3 uKeyDir;       // toward the sun (or the moon when it is the key light)
uniform vec3 uKeyColor;     // its irradiance / PI at cloud altitude
uniform vec3 uAmbTop, uAmbBot;
uniform float uPlate;        // overview fade of the whole layer (1 = none): CLOUDS.overview
uniform vec3 uFogColor, uFogSunColor;
uniform vec4 uFogDir;       // xyz: glow direction, w: exponent
uniform vec4 uFogP;         // x: extinction at sea level, y: height falloff, z: reference height
uniform vec4 uBillow;       // x: amplitude of the large 3-D billows (field units), y: their scale (x the erosion volume), z: profile power, w: field LOD bias
uniform vec2 uTopVar;       // x: how much lower the tops of some clouds stand (share of the layer depth), y: scale of that variation (1/m)
uniform float uSeed;        // offset of the march's dither pattern (0 = the live film; film renders average several)

const float INV2R = ${f(1 / (2 * CLOUDS.earthRadius))};
const float FIELD_TEXEL = ${f(FIELD.tile / FIELD.size)};
const float DETAIL_TEXEL = ${f(CLOUDS.tileDetail / 64)};
const float BUDGET_RAMP = ${f(CLOUDS.budgetRamp)};

// round 7: the erosion volume is read in a rotated frame (and its finer octaves in another one).  Its 31 m / 8 m texels, aligned
// with the world axes, printed as square billows and stair-stepped, box-like edges on near cumulus (g2-19: op_echo,
// fb_takeoff, af_sbd): trilinear interpolation of a thresholded volume has creases along its texel planes, and with a level
// camera those planes are the screen's verticals and horizontals.  Rotated, the creases run at odd angles and the octaves
// do not share them.  Pure rotations: the statistics of the erosion and the drift are unchanged.
const mat3 ER1 = mat3(0.678435, 0.512515, -0.526359, -0.255714, 0.836403, 0.484810, 0.688721, -0.194314, 0.698502);
const mat3 ER2 = mat3(0.349249, -0.717448, 0.602738, 0.294889, 0.694714, 0.656059, -0.889419, -0.051388, 0.454196);
float ign(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
float hg(float c, float g) { float g2 = g * g; return (1.0 - g2) / pow(max(1.0 + g2 - 2.0 * g * c, 1e-4), 1.5); }   // x 4 PI: isotropic = 1

// the weather map at a place: cover (with growth), base, top, terrain, warp
struct Wx { float c; float hb; float ht; float ter; float wa; };
// Catmull-Rom lookup of the weather map (five bilinear taps, the corner taps dropped): C1, so the cover has no creases along
// the 500 m texel lines (cloud edges formed walls, square holes and stair steps there - close up at Opana, and from the
// plates), and it still passes through every texel value (the keep-clear corridors stay as baked).  JS mirror: bil() in
// clouds_weather.js.
vec4 weatherTex(vec2 uv) {
  const float N = ${f(WEATHER.size)};
  vec2 sp = uv * N, p1 = floor(sp - 0.5) + 0.5, fr = sp - p1;
  vec2 w0 = fr * (-0.5 + fr * (1.0 - 0.5 * fr)), w1 = 1.0 + fr * fr * (-2.5 + 1.5 * fr);
  vec2 w2 = fr * (0.5 + fr * (2.0 - 1.5 * fr)), w3 = fr * fr * (-0.5 + 0.5 * fr);
  vec2 w12 = w1 + w2, p0 = (p1 - 1.0) / N, p3 = (p1 + 2.0) / N, p12 = (p1 + w2 / w12) / N;
  vec4 r = textureLod(tWeather, vec2(p12.x, p0.y), 0.0) * (w12.x * w0.y) + textureLod(tWeather, vec2(p0.x, p12.y), 0.0) * (w0.x * w12.y)
         + textureLod(tWeather, p12, 0.0) * (w12.x * w12.y) + textureLod(tWeather, vec2(p3.x, p12.y), 0.0) * (w3.x * w12.y)
         + textureLod(tWeather, vec2(p12.x, p3.y), 0.0) * (w12.x * w3.y);
  return clamp(r / (w12.x * w0.y + w0.x * w12.y + w12.x * w12.y + w3.x * w12.y + w12.x * w3.y), 0.0, 1.0);
}
Wx weather(vec2 xz) {
  vec2 uv = (xz - uWRect.xy) * uWRect.zw;
  vec4 w = weatherTex(uv);
  Wx o;
  o.ter = (uv.x >= 0.0 && uv.x <= 1.0 && uv.y >= 0.0 && uv.y <= 1.0) ? w.b * ${f(WEATHER.terrainScale)} : 0.0;
  float c = w.r;
  o.c = c + uShape.z * (1.0 - c) * smoothstep(0.75, 0.3, c);
  o.hb = ${f(WEATHER.baseMin)} + w.g * ${f(WEATHER.baseRange)};
  o.ht = ${f(WEATHER.topLow)} + ${f(WEATHER.topHigh - WEATHER.topLow)} * smoothstep(0.3, 0.6, o.c);
  o.wa = w.a;
  // not every cumulus reaches the trade inversion: a low-frequency variation lowers the tops of some (towers beside humilis)
  if (uTopVar.x > 0.0) o.ht = o.hb + (o.ht - o.hb) * (1.0 - uTopVar.x * textureLod(tDetail, vec3(xz * uTopVar.y, 0.37), 0.0).r);
  return o;
}
// widest a little above the flat base (the underside edge is rounded), narrowing to the top: domes
float profileG(float h) {
  float k = max(h - ${f(PROFILE.baseRound)}, 0.0) * ${f(1 / (1 - PROFILE.baseRound))};
  return (1.0 - ${f(1 - PROFILE.topWidth)} * pow(k, uBillow.z)) * (1.0 - ${f(PROFILE.baseInset)} * (1.0 - smoothstep(0.0, ${f(PROFILE.baseRound)}, h)));
}
vec2 fieldUV(vec2 xz, float wa, float hN) { return xz * uShape.x - uNoise.xy + (wa - 0.5) * uWarp + uShear.xy * hN; }

// The field's maximum over a square of half-width reach (m) around fuv (tiles): four point fetches of the max mip
// (G channel), wrapped by hand (texelFetch does not repeat).  A max-mip texel of size S pools its 4 x 4 children
// (clouds_field.js), i.e. covers +-S around its centre, so the 2 x 2 block around fuv covers +-S around it: S >= reach.
float fieldMax(vec2 fuv, float reach) {
  int L = int(clamp(ceil(log2(max(reach, 1.0) / FIELD_TEXEL)), 0.0, ${f(Math.log2(FIELD.size))}));
  int N = ${FIELD.size} >> L;
  vec2 g = fract(fuv) * float(N) - 0.5;
  ivec2 i0 = ivec2(floor(g)), i1 = i0 + 1;
  i0 = ivec2(i0.x < 0 ? N - 1 : i0.x, i0.y < 0 ? N - 1 : i0.y);
  i1 = ivec2(i1.x >= N ? 0 : i1.x, i1.y >= N ? 0 : i1.y);
  return max(max(texelFetch(tField, i0, L).g, texelFetch(tField, ivec2(i1.x, i0.y), L).g),
             max(texelFetch(tField, ivec2(i0.x, i1.y), L).g, texelFetch(tField, i1, L).g));
}

// Field value above the threshold (cloud where > 0): the flat-based dome of each cumulus.
// Round 7: uShape2.x rounds the tops - over the top 30 % of the layer the threshold rises (in proportion to the cover, so a
// deck's cells close into domes below the layer's top instead of being cut flat by fadeH - mesas seen from above, flat-topped
// boxes from the side - while scattered towers still reach the trade inversion and flatten there).
// Only removes cloud (insideAt, the shadows and the camera scans stay conservative).
float shape(vec2 xz, Wx w, float hN, float lod) {
  float n = textureLod(tField, fieldUV(xz, w.wa, hN), lod).r;
  return n - 1.0 + w.c * (profileG(hN) - uShape2.x * smoothstep(0.7, 1.0, hN));
}
float fadeH(float hN) { return smoothstep(0.0, ${f(PROFILE.fadeBase)}, hN) * smoothstep(1.0, ${f(PROFILE.fadeTop)}, hN); }

// Full density: the erosion volume pushes the boundary in and out (cauliflower), a 4x finer octave close to the camera
// sharpens the billows, and the base is ruffled by a few metres only (flat bases).
float densNear(vec3 p, float alt, Wx w, float lod, float lodD, float hi, float sharp, out float hN, out vec2 wo) {
  vec3 dp = ER1 * vec3(p.x * uShape.y - uNoise.z, alt * uShape.y, p.z * uShape.y - uNoise.w);
  vec2 ed = textureLod(tDetail, dp, lodD).rg;
  float e = ed.r;
  #if WARP_LF > 0
    // round 7 (high / ultra): the warp from its own, 4x coarser lookup (500 m - 2 km billows): bulges and overhangs
    // without folding.  Read from the 31 m erosion texels at +-110 m it folded the field into vertical slivers (the
    // comb-like, streaked tops of near cumulus: fb_takeoff, op_echo)
    wo = (textureLod(tDetail, ER2 * dp * 0.25 + vec3(0.13, 0.71, 0.37), max(lodD - 2.0, 0.0)).rg - 0.5) * uWarp3
       + (ed - 0.5) * uShape2.y * 0.55;                       // plus a little of the fine warp (+-25 m): cauliflower, no folds
  #else
    wo = (ed - 0.5) * uShape2.y;                              // one fetch: the same volume, a smaller amplitude
  #endif
  hN = (alt - w.hb) / (w.ht - w.hb) + (e - 0.55) * uShear.w;
  if (hN <= 0.0 || hN >= 1.0) return 0.0;
  // 3-D warp of the 2-D lookup by the erosion volume's two channels: the outline wanders with height (bulges, overhangs),
  // so the sides are not vertical extrusions of the footprint
  float s = shape(p.xz + wo, w, hN, lod + uBillow.w);
  float amp = uSlab.w * (0.35 + 0.65 * smoothstep(0.0, 0.3, hN));
  // the large billows (cauliflower lobes): the inverted-Worley erosion volume read uBillow.y times coarser pushes the
  // boundary out where a lobe stands and in between - weak at the flat base, strongest on the flanks and tops
  float bA = uBillow.x * (0.25 + 0.75 * smoothstep(0.04, 0.45, hN));
  if (bA > 0.0 && s > -(amp + bA)) s += (textureLod(tDetail, ER2 * dp * uBillow.y + vec3(0.41, 0.17, 0.83), max(lodD + log2(uBillow.y), 0.0)).r - ${f(CLOUDS.billowMean)}) * 2.0 * bA;
  if (s < -amp) return 0.0;                                   // too far outside for the erosion to reach
  if (hi > 0.0 && s < amp) {
    vec3 dh = ER2 * dp;
    float eh = textureLod(tDetail, dh * 4.03 + vec3(0.37, 0.11, 0.73), 0.0).r;
    #if FINE_OCTAVES > 1
      // round 7 (high / ultra): a third octave, 4 x finer again (~8 m billows), on the boundary of the nearest clouds only
      // (uFine.x: its share, uFine.y: the distance where it is gone) - wisps on the edges of aircraft close-ups
      float h2 = uFine.x * (1.0 - smoothstep(uFine.y * 0.4, uFine.y, length(p - uCamPos)));
      if (h2 > 0.0) eh = mix(eh, 0.5 * eh + 0.5 * textureLod(tDetail, ER1 * dh * 15.83 + vec3(0.61, 0.29, 0.17), 0.0).r, h2);
    #endif
    e = mix(e, 0.45 * e + 0.55 * eh, hi);
  }
  return clamp((s + (e - 0.55) * amp * 1.4) * uLook.z * sharp, 0.0, 1.0) * fadeH(hN);
}

// The far layer: the mean column opacity of the field at this cover (no puffs, no tile: nothing repeats) spread over the
// cloud depth, densest near the base.  The weather map's cover (with its 2.5-6 km jitter) carries the structure.
float densFar(float alt, Wx w, out float hN) {
  hN = (alt - w.hb) / (w.ht - w.hb);
  if (hN <= 0.0 || hN >= 1.0) return 0.0;
  vec4 a = uMeanOpacity;
  float x = w.c * 5.0 - 1.0;
  float A = x < 0.0 ? a.r * (x + 1.0) : (x < 1.0 ? mix(a.r, a.g, x) : (x < 2.0 ? mix(a.g, a.b, x - 1.0) : (x < 3.0 ? mix(a.b, a.a, x - 2.0) : mix(a.a, 0.99, min(x - 3.0, 1.0)))));
  float tau = -log(max(1.0 - A, 0.01));
  return tau * 1.6 * (1.0 - 0.75 * hN) / ((w.ht - w.hb) * uShape.w);
}

// optical depth toward the key light: the field only (one 2-D fetch per step), the weather of the sample reused
// Round 7: the light march looks up the field through the sample's own 3-D warp offset wo (round 2 marched the unwarped
// field, so a flank's shadow came from a cloud up to 110 m away and the 2-D field's columns printed vertical streaks on
// sunlit flanks), and the first LIGHT_ERODE steps add the erosion volume (cauliflower self-shadowing; 0 at low).
float lightTau(vec3 p, float alt, Wx w, vec2 wo) {
  float tau = 0.0, s = 0.0, ds = uStep.w;
  for (int i = 0; i < LIGHT_STEPS; i++) {
    float sm = s + ds * 0.5;
    vec3 q = p + uKeyDir * sm;
    float h = (alt + uKeyDir.y * sm - w.hb) / (w.ht - w.hb);
    if (h >= 1.0) break;
    if (h > 0.0) {
      float ex = 0.0;
      #if LIGHT_ERODE > 0
      if (i < LIGHT_ERODE) {
        vec3 dq = ER1 * vec3(q.x * uShape.y - uNoise.z, (alt + uKeyDir.y * sm) * uShape.y, q.z * uShape.y - uNoise.w);
        ex = (textureLod(tDetail, dq, float(i) + 0.5).r - 0.55) * uSlab.w * (0.35 + 0.65 * smoothstep(0.0, 0.3, h)) * 1.4;
      }
      #endif
      #if LIGHT_ERODE > 0
      if (i < LIGHT_ERODE && uBillow.x > 0.0) {
        vec3 dq = ER1 * vec3(q.x * uShape.y - uNoise.z, (alt + uKeyDir.y * sm) * uShape.y, q.z * uShape.y - uNoise.w);
        ex += (textureLod(tDetail, ER2 * dq * uBillow.y + vec3(0.41, 0.17, 0.83), float(i)).r - ${f(CLOUDS.billowMean)}) * 2.0 * uBillow.x * (0.25 + 0.75 * smoothstep(0.04, 0.45, h));
      }
      #endif
      float sv = shape(q.xz + wo, w, h, min(0.5 + float(i) + uBillow.w, 5.0)) + ex;
      tau += clamp(sv * uLook.z, 0.0, 1.0) * fadeH(h) * ds;
    }
    s += ds; ds *= uLook.w;
  }
  return tau * uShape.w;
}

vec3 shade(float tauL, float cosT, float hN, float ao) {
  float p0 = min(mix(hg(cosT, -0.15), hg(cosT, 0.8), 0.55), 10.0);
  float p1 = mix(1.0, p0, 0.3), p2 = mix(1.0, p0, 0.06);
  // direct + two broader, deeper-reaching octaves standing in for multiple scattering
  float e = p0 * exp(-tauL) + 0.45 * p1 * exp(-tauL * 0.3) + 0.16 * p2 * exp(-tauL * 0.08);
  vec3 amb = uAmbTop * (0.35 + 0.65 * hN) * ao + uAmbBot * (0.55 * (1.0 - hN));   // bases: sky light through and around the cloud + light off the sea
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
  // the sea, curved like the layer (round 7: was a flat plane, y0 / -b): a ray between the sea horizon and eye level passes
  // over the sea and meets the deck far out, so the deck now reaches down to the sea horizon (g2-20: a band of dawn sky
  // showed between the deck and the sea, ln_stream)
  float dS; vec2 cS = cross2(a, b, y0, 0.0, dS);
  if (b < 0.0 && dS >= 0.0) t1 = min(t1, cS.x);
  t1 = min(t1, uSlab.z / max(sqrt(1.0 - b * b), 1e-4));   // horizontal range
  oColor = vec4(0.0); oAux = vec4(0.0);
  if (!hit || t0 >= t1 || t0 < 0.0) return;
  float seg = t1 - t0;

  // Interleaved sampling: the start of the march is offset by a 2 x 2 ordered pattern (each quarter jittered by
  // interleaved gradient noise, a stable blue-noise-like pattern), and the composite's four taps average exactly one texel
  // of every phase - four times the sampling density along the ray, no temporal history.
  vec2 cell = mod(floor(gl_FragCoord.xy), 2.0);
  float xi = (cell.x * 2.0 + cell.y * 3.0 - cell.x * cell.y * 4.0 + ign(gl_FragCoord.xy + uSeed * vec2(47.0, 23.0))) * 0.25;
  float segC = max(seg / uCoarse.y * 2.0, uCoarse.x), segF = max(seg / uCoarse.y, uStep.x);
  bool fine = t0 <= 0.0, lastCoarse = false;
  float t = t0 + xi * (fine ? uStep.x : min(max(uCoarse.x, t0 * uStep.z), segC));
  int miss = 0;
  vec3 L = vec3(0.0);
  float Tr = 1.0, tFront = -1.0, tSum = 0.0, wSum = 0.0, dPrev = 0.0, tauHold = -1.0;
  int nLight = 0;
  float cosT = dot(rd, uKeyDir);
  for (int i = 0; i < MARCH_STEPS; i++) {
    if (t >= t1 || Tr < 0.01) break;
    // steps lengthen toward the far end of the layer, so long rays are still covered.  Round 7: a function of the distance
    // along the segment (was of the loop index: neighbouring rays that had taken one more empty-space step marched with
    // different step lengths, which sliced near cumulus into terraces and blocks - g2-19)
    // Round 7b: plus a ramp on the loop index that only starts once BUDGET_RAMP of the budget is spent: the distance-only
    // growth ran out of steps on long rays through deck valleys or inside a near cloud, and the sea / sky showed through
    // (flat salmon planes between the domes in ln_sunrise, a blue slit in af_sbd).  Near cumulus are resolved within the
    // first ~30 % of the budget, so their steps stay a function of distance (no terraces).
    float fat = clamp((t - t0) / seg, 0.0, 1.0);
    float fatI = max(float(i) / float(MARCH_STEPS) - BUDGET_RAMP, 0.0) / (1.0 - BUDGET_RAMP);
    fat = 1.0 + 3.0 * max(fat * fat, fatI * fatI);
    vec3 p = uCamPos + rd * t;
    float alt = p.y + a * t * t, hN;
    Wx w = weather(p.xz);
    if (p.y < w.ter) break;                               // inside the mountain: nothing beyond is visible
    float fp = t * uFar.z;                                // footprint of a march pixel here (m)
    float dsF = min(max(uStep.x, t * uStep.y), segF) * fat;   // the fine step here
    // round 7b: the far layer also takes over where the fine step is longer than a puff (uFar2, 3-6 km): point samples
    // that far apart alias the puffs - a grazing ray 120-200 km out could land every sample in a gap and leave a
    // single-texel hole in the deck above the sea horizon (ln_stream specks)
    float far = max(smoothstep(uFar.x, uFar.y, fp), smoothstep(uFar2.x, uFar2.y, dsF));
    if (far >= 1.0) {
      // ---- far layer: smooth mean opacity, long steps (from orbit-like heights and near the horizon) ----
      float ds = min(max(uCoarse.x, t * uStep.z), segC) * fat;
      float d = densFar(alt, w, hN);
      if (d > 0.0) {
        float Ti = exp(-d * uShape.w * ds), wgt = Tr * (1.0 - Ti);
        float tauL = d * uShape.w * (w.ht - alt) / max(uKeyDir.y, 0.08) * 0.5;
        L += shade(tauL, cosT, hN, 1.0) * wgt;
        Tr *= Ti;
        if (tFront < 0.0) tFront = t;
        tSum += wgt * t; wSum += wgt;
      }
      t += ds;
      continue;
    }
    float lod = clamp(log2(fp / FIELD_TEXEL) - 0.5, 0.0, 2.5);   // sharper than the footprint: sub-pixel puffs alias a little rather than blur into a sheet
    if (!fine) {
      // empty-space skipping: the max mip of the field over the step bounds the cloud anywhere in it
      float dsC = min(max(uCoarse.x, t * uStep.z), segC) * fat;
      // round 7b: the margin follows the CURVED ray (its altitude slope is b + 2 a t, and it rises a ds^2 more over the
      // step): with rd.y alone a grazing ray far out could jump from below the base to above the top in one long step
      // and leave a hole in a distant deck (single-texel specks above the sea horizon, ln_stream)
      float hb = (alt - w.hb) / (w.ht - w.hb), mh = (abs(b + 2.0 * a * t) + a * dsC) * dsC / (w.ht - w.hb);
      if (hb < -mh || hb > 1.0 + mh) { t += dsC; lastCoarse = true; continue; }
      // round 7: a CONSERVATIVE bound.  The max mip is read at the middle of the step with four point fetches whose 2 x 2
      // block covers the step's horizontal reach plus the 3-D warp of the lookup (+-uWarp3 / 2) and the lean of the tops
      // over the step's height range.  (Round 2 read one bilinear tap of the max mip at the step's start, without the warp:
      // cloud that the warp or the bilinear blend moved outside it was skipped, and the skipped boxes - vertical prisms on
      // the max mip's grid - cut flat walls, square holes and stair steps into near cumulus: g2-19, fb_takeoff, af_sbd.)
      float reach = 0.5 * dsC * sqrt(max(1.0 - rd.y * rd.y, 0.0)) + 0.5 * uWarp3 + length(uShear.xy) / uShape.x * min(mh, 1.0);
      if (fieldMax(fieldUV(p.xz + rd.xz * (0.5 * dsC), w.wa, clamp(hb + 0.5 * rd.y * dsC / (w.ht - w.hb), 0.0, 1.0)), reach) - 1.0 + w.c + uSlab.w * 0.6 + uBillow.x <= 0.0) { t += dsC; lastCoarse = true; continue; }
      fine = true; miss = 0; dPrev = 0.0;
      if (lastCoarse) { lastCoarse = false; t = max(t - dsC * 0.8, t0); continue; }
    }
    float hi = uShear.z * (1.0 - smoothstep(uFar.w * 0.3, uFar.w, t)) * (1.0 - smoothstep(35.0, 60.0, dsF));   // only where the step resolves it
    // the boundary is softened where the step is long (no slicing terraces in distant cloud); sub-pixel puffs, which the
    // composite's filter spreads over several pixels, are thinned so the apparent cover stays right from far above
    float sharp = clamp(36.0 / dsF, 0.3, 1.0);
    Wx wn = w;
    wn.c *= 1.0 - 0.4 * smoothstep(40.0, 320.0, fp);
    vec2 wo;
    float d = densNear(p, alt, wn, lod, clamp(log2(max(fp, dsF * 0.25) / DETAIL_TEXEL), 0.0, 4.0), hi, sharp, hN, wo);
    if (far > 0.0) { float hF; d = mix(d, densFar(alt, w, hF), far); }
    float dm = 0.5 * (d + dPrev);                         // trapezoid: thin cloud does not flicker with the sample phase
    dPrev = d;
    if (dm > 0.0) {
      if (d > 0.0) miss = 0;
      float Ti = exp(-dm * uShape.w * dsF);
      float wgt = Tr * (1.0 - Ti);
      float hc = clamp(hN, 0.0, 1.0);
      // deep inside an opaque cloud, and after LIGHT_MAX light marches on one ray, the last light term is reused
      if ((Tr > 0.3 && nLight < LIGHT_MAX) || tauHold < 0.0) { tauHold = lightTau(p, alt, wn, wo); nLight++; }
      L += shade(tauHold, cosT, hc, mix(0.6, 1.0, hc)) * wgt;
      Tr *= Ti;
      if (tFront < 0.0) tFront = t - 0.5 * dsF;
      tSum += wgt * (t - 0.5 * dsF); wSum += wgt;
    } else if (++miss > 3) { fine = false; lastCoarse = false; }
    t += dsF;
  }
  if (wSum <= 0.0) return;
  float A = min((1.0 - Tr) / 0.99, 1.0);
  L *= A / max(1.0 - Tr, 1e-4);
  float tMean = tSum / wSum;
  // aerial perspective: the scene's analytic height fog (core/atmosphere.js phFog) at the cloud's mean distance,
  // integrated in a form that stays finite from orbit (exp of the LOWER end only)
  float h0 = max(y0 - uFogP.z, -200.0), h1 = max(y0 + rd.y * tMean - uFogP.z, -200.0);
  float kd = uFogP.y * abs(h1 - h0);
  float integ = kd > 1e-3 ? (1.0 - exp(-kd)) / kd : 1.0 - 0.5 * kd;
  float fogAmt = 1.0 - exp(-uFogP.x * exp(-uFogP.y * min(h0, h1)) * tMean * integ);
  vec3 fogCol = mix(uFogColor, uFogSunColor, pow(max(dot(rd, uFogDir.xyz), 0.0), uFogDir.w));
  L = mix(L, fogCol * A, clamp(fogAmt, 0.0, 1.0));
  L *= uPlate; A *= uPlate;
  oColor = vec4(L, A);
  float tBack = clamp(2.0 * tMean - tFront, tFront, tFront + 3.0 * (tMean - tFront) + 1.0);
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
uniform float uPlate;
uniform float uOccludeMin;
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
    // later (smoke, flak, tracers, wakes, propeller discs) are hidden by cloud in front of them and not by cloud behind.
    // Round 7: a threshold on the cloud's opacity (CLOUDS.occludeMin) instead of a per-pixel stipple: smoke seen through
    // thin cloud showed the stipple as a dot pattern (g5-12, sw_attack_order); the cloud's edges are crisp, so a threshold
    // follows its outline.
    if (aux.b < uOccludeMin) discard;
  #else
    vec4 c = (texture2D(tCloud, uv + o) + texture2D(tCloud, uv - o) + texture2D(tCloud, uv + vec2(o.x, -o.y)) + texture2D(tCloud, uv + vec2(-o.x, o.y))) * 0.25;
    if (c.a < 0.004) discard;
  #endif
  float inv = 1.0 / max(aux.b, 1e-4);
  // a depth between the front and the back of the cloud, by ordered dither: on average an object at distance s
  // inside the cloud is covered by the share of the cloud that lies in front of it
  // (overhead plates, uPlate < 1: the faded layer is a veil over a map - its front depth, no dither lattice over the sea)
  #ifdef DEPTH_ONLY
    float dist = mix(aux.r, aux.g, uPlate < 0.999 ? 0.0 : 0.5) * inv * 1000.0;   // no dither: the middle of the cloud
  #else
    float dist = mix(aux.r, aux.g, uPlate < 0.999 ? 0.0 : ign(gl_FragCoord.xy + 17.0)) * inv * 1000.0;
  #endif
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

function tex3d(data, nx, nz, ny, wrapR, format = THREE.RedFormat) {
  const t = new THREE.Data3DTexture(data, nx, nz, ny);
  t.format = format; t.type = THREE.UnsignedByteType;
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
    const tier = this._tier(app);

    // ---- data: weather map + noise volumes (CPU, deterministic) ----
    let windFromDeg = WEATHER.windFromDeg, windKn = WEATHER.windKn;
    this.dossier = 'not found (built-in wind aloft)';
    try {
      const url = app.asset('research/environment.json');
      const res = await fetch(url);                     // one GET (no HEAD probe: some hosts refuse HEAD)
      if (res.ok) {
        const d = readWindAloft(await res.json());
        if (d) { windFromDeg = d.fromDeg; windKn = d.kn; this.dossier = `research/environment.json windAloft ${d.fromDeg.toFixed(1)} deg / ${d.kn.toFixed(1)} kn`; }
      }
    } catch (e) { /* keep the defaults */ }
    this.windFromDeg = windFromDeg;
    this.wind = geo.headingToVec(windFromDeg + 180).multiplyScalar(windKn * geo.KT);     // m/s, the direction the layer moves TOWARD
    this.weather = buildWeather(app.height, { windFromDeg });
    const wt = new THREE.DataTexture(this.weather.data, this.weather.size, this.weather.size, THREE.RGBAFormat, THREE.UnsignedByteType);
    wt.minFilter = wt.magFilter = THREE.LinearFilter; wt.wrapS = wt.wrapT = THREE.MirroredRepeatWrapping;
    wt.generateMipmaps = false; wt.flipY = false; wt.colorSpace = THREE.NoColorSpace; wt.needsUpdate = true;
    this.weatherTexture = wt;
    // the cumulus field (2-D, 10 km tile) and its textures: field (RG: mean / max mips), far-layer opacity, shadow depth
    const field = buildCumulusField();
    this.field = field;
    const law = { sigma: CLOUDS.sigma, edge: CLOUDS.edge, tauMax: CLOUDS.shadowTauMax, depth: (c) => cloudTop(c) - 1070 };
    const ft = buildFieldTextures(field, FIELD.size, law);
    const mipTex = (mips, format) => {
      const t = new THREE.DataTexture(mips[0].data, mips[0].width, mips[0].height, format, THREE.UnsignedByteType);
      t.mipmaps = mips; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = false; t.flipY = false; t.unpackAlignment = 1;
      t.colorSpace = THREE.NoColorSpace; t.needsUpdate = true;
      return t;
    };
    this.fieldTexture = mipTex(ft.fieldMips, THREE.RGFormat);
    // cloud shadows on the scene: hand the cover map and the field's column optical depth (mips = effective depth, so a
    // distant island is darkened by the cover fraction) to the core hook (if this core has it)
    this.shadowHook = atmosphere.cloudShadow || null;
    if (this.shadowHook) {
      this.shadowTile = mipTex(ft.shadowMips, THREE.RGBAFormat);
      this.shadowHook.weather.value = wt;
      this.shadowHook.tile.value = this.shadowTile;
    }
    const nd = app.quality.tier === 'low' ? 48 : 64;
    // erosion volume, RG: R the inverted Worley fbm, G the same volume shifted by a third of a tile (decorrelated): the two
    // drive the erosion and the 3-D warp of the field lookup
    const det = buildDetailNoise(nd), det2 = new Uint8Array(nd * nd * nd * 2), sh3 = Math.round(nd / 3);
    for (let y = 0; y < nd; y++) for (let z = 0; z < nd; z++) for (let x = 0; x < nd; x++) {
      const o = (y * nd + z) * nd + x, o2 = (((y + sh3) % nd) * nd + (z + 2 * sh3) % nd) * nd + (x + sh3) % nd;
      det2[o * 2] = det[o]; det2[o * 2 + 1] = det[o2];
    }
    this.detailTexture = tex3d(det2, nd, nd, nd, THREE.RepeatWrapping, THREE.RGFormat);

    // ---- off-screen march ----
    this.target = new THREE.WebGLRenderTarget(4, 4, {
      count: 2, type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false,
      generateMipmaps: false, colorSpace: THREE.NoColorSpace,
    });
    this.target.textures[0].name = 'clouds.color'; this.target.textures[1].name = 'clouds.aux';
    const W = WEATHER;
    this.uniforms = {
      tWeather: { value: wt }, tField: { value: this.fieldTexture }, tDetail: { value: this.detailTexture },
      uWarp3: { value: CLOUDS.warp3d * 2 }, uMeanOpacity: { value: new THREE.Vector4().fromArray(Array.from(ft.coverMips[ft.coverMips.length - 1].data, (v) => v / 255)) },
      uCamPos: { value: new THREE.Vector3() }, uCamX: { value: new THREE.Vector3() }, uCamY: { value: new THREE.Vector3() }, uCamZ: { value: new THREE.Vector3() },
      uTan: { value: new THREE.Vector2(1, 1) },
      uWRect: { value: new THREE.Vector4(W.x0, W.z0, 1 / W.span, 1 / W.span) },
      uNoise: { value: new THREE.Vector4() },
      uShape: { value: new THREE.Vector4(1 / CLOUDS.tileBase, 1 / CLOUDS.tileDetail, 0, CLOUDS.sigma) },
      uSlab: { value: new THREE.Vector4(CLOUDS.slabBottom, CLOUDS.slabTop, CLOUDS.maxDistance, CLOUDS.erode) },
      uStep: { value: new THREE.Vector4(tier.minStep || CLOUDS.minStep, tier.fine, tier.coarse, CLOUDS.lightStep) },
      uLook: { value: new THREE.Vector4(CLOUDS.sunGain, CLOUDS.ambientGain, CLOUDS.edge, tier.lightGrow) }, uWarp: { value: CLOUDS.warp },
      uShape2: { value: new THREE.Vector2(CLOUDS.topRound, CLOUDS.warp3dNear * 2) }, uFar2: { value: new THREE.Vector2(CLOUDS.farStep[0], CLOUDS.farStep[1]) },
      uCoarse: { value: new THREE.Vector2(CLOUDS.coarseStep, CLOUDS.slabSamples) }, uFine: { value: new THREE.Vector2(CLOUDS.erodeFine, CLOUDS.fineDist) },
      uFar: { value: new THREE.Vector4(CLOUDS.farStart, CLOUDS.farEnd, 0.005, CLOUDS.hiDetailDist) }, uShear: { value: new THREE.Vector4(0, 0, CLOUDS.erodeHi, CLOUDS.baseRuffle) },
      uKeyDir: { value: new THREE.Vector3(0, 1, 0) }, uKeyColor: { value: new THREE.Color() },
      uAmbTop: { value: new THREE.Color() }, uAmbBot: { value: new THREE.Color() }, uPlate: { value: 1 },
      uFogColor: { value: new THREE.Color() }, uFogSunColor: { value: new THREE.Color() },
      uFogDir: { value: new THREE.Vector4(0, 1, 0, 6) }, uFogP: { value: new THREE.Vector4(6e-5, 1 / 2000, 0, 0) },
      uSeed: { value: 0 },
      uBillow: { value: new THREE.Vector4(tier.billow || 0, CLOUDS.billowScale, PROFILE.power, tier.fieldLod || 0) },
      uTopVar: { value: new THREE.Vector2(0, 1 / 6000) },
    };
    this.marchMaterial = new THREE.ShaderMaterial({
      name: 'CloudMarch', glslVersion: THREE.GLSL3, uniforms: this.uniforms, vertexShader: FS_VERT, fragmentShader: MARCH_FRAG,
      defines: { MARCH_STEPS: tier.steps, LIGHT_STEPS: tier.light, LIGHT_MAX: tier.lightMax, LIGHT_ERODE: tier.lightErode | 0, FINE_OCTAVES: tier.octaves || 1, WARP_LF: tier.warpLF | 0 },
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
      uniforms: { tCloud: { value: this.target.textures[0] }, tCloudAux: { value: this.target.textures[1] }, uResolution: app.uniforms.uResolution, uCloudTexel: { value: new THREE.Vector2(1, 1) }, uPlate: this.uniforms.uPlate, uOccludeMin: { value: CLOUDS.occludeMin } },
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

  /** The tier's march settings; follows a live tier change (the march shader is recompiled with its step counts). */
  _tier(app) {
    const forced = app && app.params && app.params.str ? app.params.str('clouds') : null;   // ?clouds=film (offline renders)
    const name = (forced && CLOUDS.tiers[forced]) ? forced : ((app && app.quality && app.quality.tier) || 'medium');
    if (this.tierName !== name || !this.tier) {
      this.tierName = name;
      this.tier = CLOUDS.tiers[name] || CLOUDS.tiers.medium;
      if (this.marchMaterial) {
        this.marchMaterial.defines.MARCH_STEPS = this.tier.steps; this.marchMaterial.defines.LIGHT_STEPS = this.tier.light; this.marchMaterial.defines.LIGHT_MAX = this.tier.lightMax; this.marchMaterial.defines.LIGHT_ERODE = this.tier.lightErode | 0; this.marchMaterial.defines.FINE_OCTAVES = this.tier.octaves || 1; this.marchMaterial.defines.WARP_LF = this.tier.warpLF | 0;
        this.marchMaterial.needsUpdate = true;
      }
    }
    return this.tier;
  },

  /** Size the march target to the drawing buffer.  Safe at any time: before init, on a zero-size canvas, on a tier change. */
  _fit(app) {
    if (!this.target || !this.material || !app || !app.renderer) return false;   // core calls resize() before init()
    const tier = this._tier(app);
    app.renderer.getDrawingBufferSize(_size);
    const dyn = app.quality && app.quality.dyn && Number.isFinite(app.quality.dyn.cloud) ? clamp(app.quality.dyn.cloud, 0.25, 1) : 1;
    const k = tier.scale * dyn;
    const w = Math.max(8, Math.ceil((_size.x || 0) * k)), h = Math.max(8, Math.ceil((_size.y || 0) * k));
    if (!Number.isFinite(w) || !Number.isFinite(h)) return false;
    if (this.target.width !== w || this.target.height !== h) this.target.setSize(w, h);
    this.material.uniforms.uCloudTexel.value.set(1 / w, 1 / h);
    return true;
  },

  resize(app) { try { this._fit(app); } catch (e) { /* resized again on the next update */ } },

  /** Film renders: shift the march's dither pattern (0 = the live film).  Averaging frames with different seeds hides it. */
  setSeed(s) { if (this.uniforms) this.uniforms.uSeed.value = +s || 0; },

  /** Look development: override CLOUDS constants (and billow / power / fieldLod) live; null clears. */
  tune(o) { this._tune = o ? { ...(this._tune || {}), ...o } : null; },

  /** Overview fade (0 none .. 1 full) for a camera at altitude y: CLOUDS.overview. */
  overviewAt(y) { const o = CLOUDS.overview; return sstep(y - CLOUDS.slabTop, o.from, o.to); },

  /** Lowland cloud growth (0..growMax) at a sim time - see WEATHER.growStart. */
  growAt(t) { return WEATHER.growMax * sstep(t, T(WEATHER.growStart), T(WEATHER.growEnd)); },

  /** Drift of the layer since the epoch (m, global x / z): where the air that is here now was at the epoch is p - drift. */
  driftAt(t, out = new THREE.Vector3()) { return out.copy(this.wind).multiplyScalar(t - CLOUDS.epoch); },

  _t(t) { return Number.isFinite(t) ? t : (this.app ? this.app.time.sim : CLOUDS.epoch); },

  /** The weather map at a world position and sim time: { cover, baseM, topM, terrainM }. */
  weatherAt(x, z, t) { return this.weather.sample(x, z, this.growAt(this._t(t))); },
  /** Cloud cover (0..1, area fraction at the base) at a place and sim time. */
  coverAt(x, z, t) { return this.weather.sample(x, z, this.growAt(this._t(t))).cover; },
  /** Altitude of the flat cloud base (m) at a place. */
  baseAt(x, z, t) { return this.weather.sample(x, z, this.growAt(this._t(t))).baseM; },
  /** Altitude of the highest cloud tops (m) at a place and sim time. */
  topAt(x, z, t) { return this.weather.sample(x, z, this.growAt(this._t(t))).topM; },
  /** The marched slab: no cloud anywhere below `bottom` or above `top` (m). */
  layer: { bottom: CLOUDS.slabBottom, top: CLOUDS.slabTop },

  /**
   * Cloud density (0 clear .. 1 solid) at a GLOBAL point and sim time: the march's density law without the erosion and
   * the 3-D warp (which move the boundary by up to about 150 m).  Cameras: keep insideAt at 0 at the camera and 150 m
   * around it, or stay below baseAt - 30 m / above topAt + 30 m.  pos: Vector3 or [x, y, z].
   */
  insideAt(pos, t) {
    if (!this.field) return 0;
    t = this._t(t);
    const x = pos.x !== undefined ? pos.x : pos[0], y = pos.y !== undefined ? pos.y : pos[1], z = pos.z !== undefined ? pos.z : pos[2];
    if (!(y > CLOUDS.slabBottom - 50 && y < CLOUDS.slabTop + 50)) return 0;
    const wx = this.weather.sample(x, z, this.growAt(t));
    const hN = (y - wx.baseM) / (wx.topM - wx.baseM);
    if (hN <= 0 || hN >= 1) return 0;
    // the same lookup as the shader: drift, the map's warp channel, the lean of the tops
    const L = CLOUDS, dt = t - L.epoch, w = this.wind, W = WEATHER;
    const u0 = mirrorW((x - W.x0) / W.span), v0 = mirrorW((z - W.z0) / W.span), N = this.weather.size;
    const wa = this.weather.data[(Math.min(N - 1, Math.floor(v0 * N)) * N + Math.min(N - 1, Math.floor(u0 * N))) * 4 + 3] / 255;
    const sh = this.uniforms.uShear.value;
    const fu = x / L.tileBase - w.x * dt / L.tileBase + (wa - 0.5) * L.warp + sh.x * hN;
    const fv = z / L.tileBase - w.z * dt / L.tileBase + (wa - 0.5) * L.warp + sh.y * hN;
    const n = sampleField(this.field, FIELD.size, fu, fv) / 255;
    const fade = sstep(hN, 0, PROFILE.fadeBase) * (1 - sstep(hN, PROFILE.fadeTop, 1));
    return clamp((n - 1 + wx.cover * profileG(hN)) * L.edge, 0, 1) * fade;
  },

  update(app) {
    const on = this.enabled && app.worldVisible !== false && this._fit(app);
    this.mesh.visible = !!on;
    // no stippled cloud depth on the overhead plates: the faded veil must not punch a dot lattice into what is drawn after it
    this.depthMesh.visible = !!on && CLOUDS.occludeTransparents && this.overviewAt(app.camera.position.y) <= 0;
    if (on) this.material.uniforms.uOccludeMin.value = CLOUDS.occludeMin;
    if (!on) { if (this.shadowHook) this.shadowHook.a[3] = 0; return; }
    const env = app.env, cam = app.camera, time = app.time, u = this.uniforms, tier = this.tier, L = (tier.look || this._tune) ? { ...CLOUDS, ...(tier.look || {}), ...(this._tune || {}) } : CLOUDS;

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
    u.uStep.value.set(tier.minStep || L.minStep, tier.fine, tier.coarse, L.lightStep);
    u.uPlate.value = 1 - (1 - L.overview.keep) * this.overviewAt(cam.position.y);
    u.uFine.value.set(L.erodeFine, L.fineDist);
    u.uShape2.value.set(L.topRound, L.warp3dNear * 2);
    u.uFar2.value.set(L.farStep[0], L.farStep[1]);
    u.uTopVar.value.set(L.topVar != null ? L.topVar : (tier.topVar || 0), 1 / (L.topVarScale || 6000));
    u.uBillow.value.set(L.billow != null ? L.billow : (tier.billow || 0), L.billowScale, L.power != null ? L.power : PROFILE.power, L.fieldLod != null ? L.fieldLod : (tier.fieldLod || 0));
    u.uLook.value.set(L.sunGain, L.ambientGain, L.edge, tier.lightGrow); u.uWarp.value = L.warp; u.uWarp3.value = L.warp3d * 2; u.uCoarse.value.set(L.coarseStep, L.slabSamples);
    // footprint of a march pixel: radians per target row
    const pixAngle = 2 / (pe[5] * Math.max(this.target.height, 1));
    u.uFar.value.set(L.farStart, L.farEnd, pixAngle, L.hiDetailDist);
    const wl = Math.hypot(w.x, w.z) || 1;
    u.uShear.value.set(w.x / wl * L.shear, w.z / wl * L.shear, L.erodeHi, L.baseRuffle);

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
    // the cloud tops see the open sky: the sky system's ambientSky is greyed / raised under a deck around the CAMERA (round 4);
    // ambientSkyOpen is the partly-cloudy light before that adjustment
    u.uAmbTop.value.copy(env.ambientSkyOpen || env.ambientSky).multiplyScalar(1 / Math.PI);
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
      const strength = L.shadowStrength * sstep(el, L.shadowMinElevation, L.shadowFullElevation) * (1 - (1 - L.overview.shadowKeep) * this.overviewAt(cam.position.y));
      const ky = Math.max(sd.y, Math.sin(L.shadowMinElevation * DEG));
      sh.a[0] = WEATHER.x0 - o.x; sh.a[1] = WEATHER.z0 - o.z; sh.a[2] = 1 / WEATHER.span; sh.a[3] = strength;
      sh.b[0] = sd.x / ky; sh.b[1] = sd.z / ky; sh.b[2] = L.shadowMidAlt; sh.b[3] = 1 / L.tileBase;
      sh.c[0] = wrap(u.uNoise.value.x - o.x / L.tileBase); sh.c[1] = wrap(u.uNoise.value.y - o.z / L.tileBase);
      sh.c[2] = u.uShape.value.z; sh.c[3] = L.shadowTauMax * Math.min(1 / ky, 3);
      sh.d[0] = L.warp; sh.d[1] = L.shadowFade; sh.d[3] = L.shadowDistance;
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
      tier: this.tierName, target: [this.target.width, this.target.height], steps: this.tier.steps, light: this.tier.light,
      field: FIELD.size + '^2 / ' + FIELD.tile + ' m', far: a(u.uFar.value),
      dossier: this.dossier, wind: a(this.wind), grow: +u.uShape.value.z.toFixed(3), noise: a(u.uNoise.value),
      keyIsMoon: this.keyIsMoon, keyDir: a(u.uKeyDir.value), keyColor: a(u.uKeyColor.value), ambTop: a(u.uAmbTop.value), ambBot: a(u.uAmbBot.value),
    };
  },

  dispose(app) {
    app.world.remove(this.mesh, this.depthMesh);
    this.mesh.geometry.dispose(); this.material.dispose(); this.depthMaterial.dispose(); this.marchMaterial.dispose(); this.marchScene.children[0].geometry.dispose();
    this.target.dispose(); this.weatherTexture.dispose(); this.fieldTexture.dispose(); this.detailTexture.dispose();
    if (this.shadowHook) { this.shadowHook.a[3] = 0; if (this.shadowTile) this.shadowTile.dispose(); }
  },
};

function mirrorW(u) { const m = ((u % 2) + 2) % 2; return m <= 1 ? m : 2 - m; }

/** Bilinear, periodic lookup of the cumulus field at field coordinates (tiles). */
function sampleField(fd, n, u, v) {
  const x = (u - Math.floor(u)) * n - 0.5, z = (v - Math.floor(v)) * n - 0.5;
  const xi = Math.floor(x), zi = Math.floor(z), fx = x - xi, fz = z - zi;
  const x0 = (xi + n) % n, x1 = (xi + 1 + n) % n, z0 = ((zi + n) % n) * n, z1 = ((zi + 1 + n) % n) * n;
  return (fd[z0 + x0] * (1 - fx) + fd[z0 + x1] * fx) * (1 - fz) + (fd[z1 + x0] * (1 - fx) + fd[z1 + x1] * fx) * fz;
}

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

export { CLOUDS as LOOK, grownCover, KEEP_CLEAR };
export default clouds;
