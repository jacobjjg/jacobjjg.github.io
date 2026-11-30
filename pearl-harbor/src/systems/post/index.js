// Post: the final image pipeline.  Sets app.renderFn and renders app.view.scene with app.view.camera.
//
//   scene -> HDR target (half float, MSAA, log depth)                               [scene render]
//         -> bright-pass + 13-tap downsample to 1/2 res (Karis-weighted, soft knee)  [bloom, optional]
//         -> 13-tap downsample chain 1/4 .. 1/32, 9-tap tent upsample chain
//         -> composite: exposure, bloom, flash, vignette, ACES filmic, documentary grade,
//            newsreel emulation, grain, letterbox / pillarbox, fade, sRGB, dither    [one full-screen pass]
//
// Cost: one full-resolution full-screen pass + about 0.7 of a pass worth of bloom fragments (11 draw calls).
// See README.md for the public API, the grade parameters and the director contract.
import * as THREE from 'three';
import { clamp } from '../../core/math.js';
import { GLSL_TONE, TONE, toneUniform } from './tone.js';

// ---- tunables (documented in README.md; live-editable through post.tuning) ---------------------------
export const TUNING = {
  // bloom: small, very bright sources only
  bloomThreshold: 1.35,   // exposed linear radiance (after app.env.exposure) where bloom starts.  1.0 ~ a sunlit white hull
  bloomKnee: 0.45,        // soft knee below the threshold
  bloomClamp: 48,         // fireflies / sun disc are clamped to this before blurring
  bloomStrength: 0.55,    // gain of the summed bloom in the composite
  bloomWeights: [0.42, 0.27, 0.17, 0.09, 0.05],   // 1/2 .. 1/32 resolution: tight core, short skirt (no whole-frame haze)
  // tone: shadow lift before ACES (see tone.js).  shadowLift = null follows app.env.shadowLift (the sky system: about 1 by day,
  // 2.6 at night); a number overrides it.  shadowLiftGain scales whatever is used (0 = the plain ACES toe of round 1).
  shadowLift: null, shadowLiftGain: 1.0,
  // grade (applied after ACES, in display-referred sRGB-encoded space)
  lift: 0.014,            // black level: pure black becomes 1.4 % grey
  shoulder: 0.05,         // highlight roll-off: display white ends at 1 - shoulder/2
  contrast: 1.035,        // around mid grey 0.45
  saturation: 0.93,       // 1 = untouched
  split: 0.018,           // warm highlights / cool shadows, per-channel offset at the extremes
  splitShadow: 0.4,       // share of the split on the cool (shadow) side: round 2 lighting - at 1 it pushed every dark grey toward navy
  // day-for-night: saturation is multiplied by this at full night (app.env.nightGrade 1, from the sky system: moonlight and deep
  // twilight are seen and printed nearly colourless; 0 by day).  Without it the moonlit sea is a saturated royal blue.
  nightSaturation: 0.55,
  // saturation of the deepest tones (display luminance -> 0), rising to 1 at display luminance 0.3: a print's shadows carry little
  // colour, and the ACES toe otherwise widens the hue of dark tones (a dark grey in sky light printed navy)
  // (1 = off, the default: tried at 0.65 in round 2 - it also greyed the deep blue of the open sea, which sits at the same
  // display luminance as a dark grey hull in shade)
  shadowSaturation: 1.0,
  // round 4: the same deep-tone desaturation, but only by night - multiplies shadowSaturation by mix(1, this, app.env.nightGrade).
  // In moonlight and twilight colour vision fades first in the darkest tones (mesopic vision; night film prints the same way):
  // the deep blue of the sea under the launch deck at 05:58 (display (24, 34, 54)) still read as a saturated navy.  Day frames
  // are untouched (nightGrade 0 from sun elevation +3 deg).
  nightShadowSaturation: 0.7,
  // toe (round 4): a gentle lift of the deepest display tones, for dim and uncalibrated displays - the shadow side of the ships'
  // 5-D Dark Gray at 07:55 printed at about 24 / 255.  Display luminance l is multiplied by 1 + toe (1 - l / toeKnee)^2 below
  // the knee (black stays at `lift`, mid grey and everything above the knee do not move; monotonic for toe < 3); at night it
  // is scaled by 1 - 0.6 x app.env.nightGrade (the night print is already flat).  0 = off (round 3).
  toe: 0.3, toeKnee: 0.3,
  // period colour stock (round 7): a luminance-preserving channel response after the 1940s reversal stocks the colour
  // record of the day was shot on (16 mm Kodachrome): reds and oranges keep their saturation, foliage greens lean olive,
  // sea and sky blues deepen slightly toward cyan.  Neutral greys and every luminance are unchanged (rows sum to 1, then
  // renormalised), so the lighting calibration (tools/lit-check.mjs) does not move.  0 = the round-6 grade.
  stock: 1.0,
  vignette: 0.2,          // corner darkening (0..1), applied to scene light before tone mapping
  grain: 0.02,            // film grain amplitude at mid grey (sRGB units); 0 = off
  dither: 1.0,            // triangular dither in 8-bit LSBs
  // newsreel emulation
  newsGrain: 0.075, newsFlicker: 0.07, newsWeave: 0.0014, newsDust: 1.0, newsScratch: 1.0, newsContrast: 1.14, newsVignette: 0.55,
  newsFps: 18,            // cadence of flicker / weave / dust
  // adaptive resolution
  targetFps: 55, minScale: 0.6, scaleStep: 0.1,
  // anti-aliasing (round 7): FXAA on the graded picture.  fxaa: null = by tier (FXAA_TIERS), true / false = forced
  // (URL ?fxaa=0|1).  Thresholds in display luma: an edge is processed when its local contrast exceeds
  // max(fxaaContrast, fxaaRelative x the brightest neighbour); fxaaSubpix: strength of the sub-pixel blend (1 = full,
  // softens texture detail; 0.75 the usual compromise).  Steps of the edge search per side: FXAA_TIERS[tier].
  fxaa: null, fxaaContrast: 0.0312, fxaaRelative: 0.125, fxaaSubpix: 0.75,
};

// FXAA by tier: low stays as it was (no pass: the phone budget); medium a short edge search; high / ultra a longer one.
export const FXAA_TIERS = { low: 0, medium: 5, high: 8, ultra: 10 };

const FS_VERT = /* glsl */`
varying vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

// bright pass + first downsample (full -> 1/2).  13 taps in five 2x2 groups, each group Karis-weighted so a
// single hot texel (sun glitter, a muzzle flash) cannot flicker through the pyramid.
const PREFILTER_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tSrc; uniform vec2 uTexel; uniform float uExposure; uniform vec3 uCurve; // threshold, knee, clamp
varying vec2 vUv;
vec3 pre(vec3 c) {
  c = min(max(c, vec3(0.0)) * uExposure, vec3(uCurve.z));
  float br = max(c.r, max(c.g, c.b));
  float soft = clamp(br - uCurve.x + uCurve.y, 0.0, 2.0 * uCurve.y);
  soft = soft * soft / (4.0 * uCurve.y + 1e-4);
  return c * (max(soft, br - uCurve.x) / max(br, 1e-4));
}
float kw(vec3 c) { return 1.0 / (1.0 + dot(c, vec3(0.2126, 0.7152, 0.0722))); }
vec3 grp(vec3 a, vec3 b, vec3 c, vec3 d) {
  float wa = kw(a), wb = kw(b), wc = kw(c), wd = kw(d);
  return (a * wa + b * wb + c * wc + d * wd) / (wa + wb + wc + wd);
}
void main() {
  vec2 t = uTexel;
  vec3 a = pre(texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb), b = pre(texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb), c = pre(texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb);
  vec3 d = pre(texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb), e = pre(texture2D(tSrc, vUv).rgb), f = pre(texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb);
  vec3 g = pre(texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb), h = pre(texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb), i = pre(texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb);
  vec3 j = pre(texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb), k = pre(texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb);
  vec3 l = pre(texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb), m = pre(texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb);
  vec3 col = grp(j, k, l, m) * 0.5 + (grp(a, b, d, e) + grp(b, c, e, f) + grp(d, e, g, h) + grp(e, f, h, i)) * 0.125;
  gl_FragColor = vec4(col, 1.0);
}`;

const DOWN_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tSrc; uniform vec2 uTexel;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 a = texture2D(tSrc, vUv + t * vec2(-2.0, -2.0)).rgb, b = texture2D(tSrc, vUv + t * vec2(0.0, -2.0)).rgb, c = texture2D(tSrc, vUv + t * vec2(2.0, -2.0)).rgb;
  vec3 d = texture2D(tSrc, vUv + t * vec2(-2.0, 0.0)).rgb, e = texture2D(tSrc, vUv).rgb, f = texture2D(tSrc, vUv + t * vec2(2.0, 0.0)).rgb;
  vec3 g = texture2D(tSrc, vUv + t * vec2(-2.0, 2.0)).rgb, h = texture2D(tSrc, vUv + t * vec2(0.0, 2.0)).rgb, i = texture2D(tSrc, vUv + t * vec2(2.0, 2.0)).rgb;
  vec3 j = texture2D(tSrc, vUv + t * vec2(-1.0, -1.0)).rgb, k = texture2D(tSrc, vUv + t * vec2(1.0, -1.0)).rgb;
  vec3 l = texture2D(tSrc, vUv + t * vec2(-1.0, 1.0)).rgb, m = texture2D(tSrc, vUv + t * vec2(1.0, 1.0)).rgb;
  vec3 col = e * 0.125 + (a + c + g + i) * 0.03125 + (b + d + f + h) * 0.0625 + (j + k + l + m) * 0.125;
  gl_FragColor = vec4(col, 1.0);
}`;

// out = weight * (this level) + tent-filtered (the level below, already accumulated)
const UP_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tLow; uniform sampler2D tHigh; uniform vec2 uTexel; uniform float uWeight; uniform float uLowGain;
varying vec2 vUv;
void main() {
  vec2 t = uTexel;
  vec3 s = texture2D(tLow, vUv).rgb * 4.0;
  s += (texture2D(tLow, vUv + vec2(t.x, 0.0)).rgb + texture2D(tLow, vUv - vec2(t.x, 0.0)).rgb + texture2D(tLow, vUv + vec2(0.0, t.y)).rgb + texture2D(tLow, vUv - vec2(0.0, t.y)).rgb) * 2.0;
  s += texture2D(tLow, vUv + t).rgb + texture2D(tLow, vUv - t).rgb + texture2D(tLow, vUv + vec2(t.x, -t.y)).rgb + texture2D(tLow, vUv + vec2(-t.x, t.y)).rgb;
  gl_FragColor = vec4(texture2D(tHigh, vUv).rgb * uWeight + s * (uLowGain / 16.0), 1.0);
}`;

const COMPOSITE_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tScene; uniform sampler2D tBloom;
uniform vec2 uOutRes;        // output size in device pixels
uniform vec2 uSceneTexel;    // 1 / HDR target size
uniform float uExposure, uBloom, uFade, uFlash, uLetterbox, uNews, uSeed, uFilm, uGrainScale;
uniform vec4 uGradeA;        // lift, shoulder, contrast, saturation
uniform vec4 uGradeB;        // split, vignette, grain, dither
uniform vec4 uGradeC;        // x: cool share of the split (shadows), y: saturation of the deepest tones, z: toe lift, w: toe knee
uniform vec4 uNewsA;         // grain, flicker, weave, contrast
uniform vec4 uNewsB;         // dust, scratch, vignette, -
uniform float uAAOut;
uniform float uStock;        // period colour stock amount (tuning.stock)        // 1 = write the FXAA luma to alpha (the composite renders to the LDR target), 0 = alpha 1
varying vec2 vUv;

float h12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float h11(float p) { p = fract(p * 0.1031); p *= p + 33.33; p *= p + p; return fract(p); }
float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h12(i), h12(i + vec2(1.0, 0.0)), f.x), mix(h12(i + vec2(0.0, 1.0)), h12(i + vec2(1.0, 1.0)), f.x), f.y); }

uniform vec3 uTone;          // shadow lift: strength, pivot, normalisation (tone.js)
${GLSL_TONE}

void main() {
  float aspect = uOutRes.x / uOutRes.y;
  vec2 uv = vUv;
  float film = uFilm;                                   // newsreel frame counter (18 fps cadence)
  float news = uNews;

  // ---- newsreel: gate weave (the whole picture wanders a little in the gate) ----
  vec2 weave = vec2(h11(film * 1.37 + 3.1) - 0.5 + 0.6 * sin(film * 0.31), h11(film * 2.11 + 7.7) - 0.5 + 0.8 * sin(film * 0.173 + 1.0)) * uNewsA.z * news;
  uv += weave;

  vec3 hdr = texture2D(tScene, uv).rgb;
  if (news > 0.001) {                                    // soft lens / duped print: a small 4-tap blur
    vec2 o = uSceneTexel * 1.3 * news;
    vec3 s = texture2D(tScene, uv + vec2(o.x, o.y)).rgb + texture2D(tScene, uv + vec2(-o.x, o.y)).rgb + texture2D(tScene, uv + vec2(o.x, -o.y)).rgb + texture2D(tScene, uv - o).rgb;
    hdr = mix(hdr, s * 0.25, 0.75 * news);
  }
  hdr = max(hdr, vec3(0.0)) * uExposure;
  #ifdef USE_BLOOM
    hdr += texture2D(tBloom, uv).rgb * uBloom * (1.0 + 0.7 * news);   // halation is stronger on the old stock
  #endif

  // lens vignette on scene light
  vec2 q = (vUv - 0.5) * vec2(min(aspect, 2.0) / 1.6, 1.0);
  float vig = mix(uGradeB.y, uNewsB.z, news);
  hdr *= 1.0 - vig * smoothstep(0.18, 1.05, dot(q, q) * 1.7);

  // flicker (uneven shutter / printer light) and white-out flash
  hdr *= 1.0 + news * uNewsA.y * (h11(film * 3.7 + 0.5) - 0.5 + 0.35 * sin(film * 1.9));
  hdr = hdr * (1.0 + 6.0 * uFlash) + vec3(uFlash * uFlash * 10.0);

  hdr = phShadowLift(hdr, uTone);                        // open the shadows (scene-linear, hue kept, mid grey held)
  vec3 col = toSRGB(aces(hdr));                          // display-referred, sRGB-encoded from here on

  // ---- documentary grade ----
  float l = dot(col, vec3(0.2627, 0.6780, 0.0593));
  col = mix(vec3(l), col, uGradeA.w * mix(uGradeC.y, 1.0, smoothstep(0.02, 0.3, l)));   // saturation (less in the deep shadows)
  col = (col - 0.45) * uGradeA.z + 0.45;                                // contrast around mid grey
  if (uGradeC.z > 0.0) {                                                // toe: lift the deepest tones (dim displays), hue kept
    float lt = clamp(dot(col, vec3(0.2627, 0.6780, 0.0593)) / uGradeC.w, 0.0, 1.0);
    col *= 1.0 + uGradeC.z * (1.0 - lt) * (1.0 - lt);
  }
  if (uStock > 0.0) {                                                   // period colour stock (round 7), luminance kept
    vec3 k = vec3(dot(col, vec3(1.08, -0.05, -0.03)), dot(col, vec3(0.035, 0.95, 0.015)), dot(col, vec3(-0.02, 0.06, 0.96)));
    k = max(k, vec3(0.0));
    k *= dot(col, vec3(0.2627, 0.6780, 0.0593)) / max(dot(k, vec3(0.2627, 0.6780, 0.0593)), 1e-4);
    col = mix(col, k, uStock * (1.0 - news));
  }
  vec3 warm = vec3(1.0, 0.25, -0.9), cool = vec3(-0.85, 0.0, 1.0);
  // highlights lean warm, shadows lean cool; the shadow tint fades out again toward pure black so blacks stay neutral
  col += uGradeB.x * (warm * smoothstep(0.45, 1.0, l) + cool * uGradeC.x * (1.0 - smoothstep(0.05, 0.45, l)) * smoothstep(0.0, 0.07, l)) * (1.0 - news);
  col = max(col, vec3(0.0));
  col = col - uGradeA.y * 0.5 * col * col * col;                        // gentle shoulder
  col = col * (1.0 - uGradeA.x) + uGradeA.x;                            // lifted blacks

  // ---- newsreel: panchromatic B&W, harder curve, dust, scratches ----
  if (news > 0.001) {
    float bw = dot(col, vec3(0.27, 0.56, 0.17));
    bw = clamp((bw - 0.47) * uNewsA.w + 0.5, 0.0, 1.0);
    bw = bw * bw * (3.0 - 2.0 * bw) * 0.9 + 0.045;                      // S curve, milky blacks, dull whites
    vec2 fuv = vUv * vec2(aspect, 1.0);
    // dust: a few specks per frame, white (dirt on the negative) and black (dirt on the print)
    float dust = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k);
      vec2 g = fuv * (5.0 + 4.0 * fk) + vec2(h11(film + fk * 9.0), h11(film * 1.7 + fk)) * 31.0;
      vec2 cell = floor(g);
      float pr = h12(cell + film * 0.37 + fk * 5.0);
      if (pr > 0.957) {
        vec2 cpos = cell + 0.2 + 0.6 * vec2(h12(cell + 1.3 + film), h12(cell + 7.9 + film));
        vec2 dd = (g - cpos) * vec2(1.0, 0.55 + 0.9 * h12(cell + 2.2));
        float r = 0.02 + 0.075 * h12(cell + 4.4 + film);
        float blob = 1.0 - smoothstep(r * 0.4, r, length(dd) + 0.03 * vn(g * 40.0));
        dust += blob * (pr > 0.981 ? 1.0 : -1.0);
      }
    }
    // scratches: thin vertical lines that live for a few frames and wander slightly
    float scr = 0.0;
    for (int k = 0; k < 2; k++) {
      float fk = float(k) + 1.0;
      float life = floor(film / (7.0 + 9.0 * fk));
      float on = step(0.58, h11(life * 7.3 + fk * 2.9));
      float x = h11(life * 3.1 + fk * 11.0) + 0.004 * sin(film * 0.9 + fk) + 0.0015 * sin(vUv.y * 40.0 + film);
      float w = 0.0009 + 0.0007 * h11(life + fk);
      float line = 1.0 - smoothstep(0.0, w, abs(vUv.x - x));
      scr += on * line * (0.35 + 0.65 * vn(vec2(vUv.y * 9.0 + film * 1.3, life))) * (fk > 1.5 ? -0.8 : 1.0);
    }
    bw = clamp(bw + 0.55 * uNewsB.x * dust + 0.3 * uNewsB.y * scr, 0.0, 1.0);
    vec3 mono = bw * vec3(1.012, 1.0, 0.972);                           // faint warmth of a projected print
    col = mix(col, mono, news);
  }

  // luma for the FXAA pass (round 7), taken BEFORE the grain so the edge search follows the picture, not the noise
  float aaL = dot(clamp(col, 0.0, 1.0), vec3(0.299, 0.587, 0.114));
  // ---- film grain (seeded per frame; strongest in the mid-tones) ----
  float gs = mix(uGrainScale, uGrainScale * 1.9, news);
  vec2 gp = floor(gl_FragCoord.xy / gs) + vec2(uSeed * 17.0, uSeed * 29.0);
  float gn = h12(gp) + h12(gp + 71.7) - 1.0;
  float gl = dot(col, vec3(0.2627, 0.6780, 0.0593));
  col += gn * mix(uGradeB.z, uNewsA.x, news) * (0.35 + 0.65 * 4.0 * gl * (1.0 - gl));

  // ---- mattes: 2.39:1 letterbox, 4:3 newsreel pillarbox with rounded gate corners ----
  // On a portrait screen 2.39:1 leaves a thin band (163 px of 844 on a 390 x 844 phone): the matte ratio eases to 4:5 there
  // (0.8 at aspect <= 0.6, 2.39 from aspect 1.2 up, smooth in between), which still leaves black above and below the
  // picture for the HUD's clock, captions and subtitles (ui/layout.js letterboxPx puts them at the screen edges there).
  float ratio = mix(0.8, 2.39, smoothstep(0.6, 1.2, aspect));
  float bar = max(0.0, 0.5 * (1.0 - aspect / ratio)) * uLetterbox;
  float px = 1.0 / uOutRes.y;
  float matte = smoothstep(bar - px, bar + px, vUv.y) * smoothstep(bar - px, bar + px, 1.0 - vUv.y);
  if (news > 0.001) {
    float halfW = mix(0.5, min(0.5, 0.5 * (4.0 / 3.0) / aspect), news);   // half width of the gate in uv.x
    vec2 d = abs(vUv - 0.5 + weave * 0.6) - vec2(halfW, 0.5 - bar);
    d.x *= aspect;
    float rad = 0.02 * news;
    float sd = length(max(d + rad, 0.0)) - rad;                           // rounded-rectangle distance (uv.y units)
    matte *= 1.0 - smoothstep(-0.004, 0.0015, sd) * news;
  }
  col *= matte;

  col *= 1.0 - uFade;
  aaL *= matte * (1.0 - uFade);
  // triangular dither (2 LSB peak to peak) against banding in dawn gradients and fades
  vec2 dp = gl_FragCoord.xy + vec2(uSeed * 3.0, uSeed * 7.0);
  col += (h12(dp) + h12(dp + 59.3) - 1.0) * (uGradeB.w / 255.0);
  gl_FragColor = vec4(clamp(col, 0.0, 1.0), mix(1.0, aaL, uAAOut));       // alpha: luma for FXAA (the canvas has no alpha; ignored there)
}`;

// FXAA (round 7): spatial anti-aliasing on the graded, display-referred picture, after the tone curve, so a dark mast
// against a bright sky is smoothed in display space (the MSAA resolve of the HDR target averages scene-linear values,
// and an edge against a bright sky or sea glitter tone-maps back to a staircase).  Edge search after Lottes' FXAA 3.11
// (the variant of three's addons/shaders/FXAAShader.js, by Jasper Flick); luma comes precomputed in alpha, without grain.
// Purely spatial: no history, so seek and playback draw the same frame (THE STATELESS RULE).
const FXAA_FRAG = /* glsl */`
precision highp float;
uniform sampler2D tSrc; uniform vec2 uTexel;
uniform vec3 uAA;           // x: absolute contrast threshold, y: relative threshold, z: sub-pixel blending
varying vec2 vUv;
float L(vec2 uv) { return texture2D(tSrc, uv).a; }
void main() {
  vec2 t = uTexel, uv = vUv;
  vec4 cM = texture2D(tSrc, uv);
  float m = cM.a, n = L(uv + vec2(0.0, t.y)), e = L(uv + vec2(t.x, 0.0)), s = L(uv - vec2(0.0, t.y)), w = L(uv - vec2(t.x, 0.0));
  float hi = max(max(max(max(n, e), s), w), m), lo = min(min(min(min(n, e), s), w), m), con = hi - lo;
  if (con < max(uAA.x, uAA.y * hi)) { gl_FragColor = vec4(cM.rgb, 1.0); return; }
  float ne = L(uv + t), nw = L(uv + vec2(-t.x, t.y)), se = L(uv + vec2(t.x, -t.y)), sw = L(uv - t);
  // sub-pixel blend: how much the pixel differs from its 3 x 3 neighbourhood
  float f = (2.0 * (n + e + s + w) + ne + nw + se + sw) / 12.0;
  f = smoothstep(0.0, 1.0, clamp(abs(f - m) / con, 0.0, 1.0));
  float pixelBlend = f * f * uAA.z;
  // edge orientation
  float hor = abs(n + s - 2.0 * m) * 2.0 + abs(ne + se - 2.0 * e) + abs(nw + sw - 2.0 * w);
  float ver = abs(e + w - 2.0 * m) * 2.0 + abs(ne + nw - 2.0 * n) + abs(se + sw - 2.0 * s);
  bool isH = hor >= ver;
  float pL = isH ? n : e, nL = isH ? s : w;
  float pG = abs(pL - m), nG = abs(nL - m);
  float stepLen = isH ? t.y : t.x, opp = pL, grad = pG;
  if (pG < nG) { stepLen = -stepLen; opp = nL; grad = nG; }
  // walk along the edge both ways until its luminance changes
  vec2 uvE = uv + (isH ? vec2(0.0, stepLen * 0.5) : vec2(stepLen * 0.5, 0.0));
  vec2 es = isH ? vec2(t.x, 0.0) : vec2(0.0, t.y);
  float eL = 0.5 * (m + opp), gT = grad * 0.25;
  vec2 puv = uvE + es, nuv = uvE - es;
  float pD = L(puv) - eL, nD = L(nuv) - eL;
  bool pEnd = abs(pD) >= gT, nEnd = abs(nD) >= gT;
  for (int i = 1; i < FXAA_STEPS; i++) {
    float k = i < 2 ? 1.5 : (i < FXAA_STEPS - 1 ? 2.0 : 4.0);
    if (!pEnd) { puv += es * k; pD = L(puv) - eL; pEnd = abs(pD) >= gT; }
    if (!nEnd) { nuv -= es * k; nD = L(nuv) - eL; nEnd = abs(nD) >= gT; }
    if (pEnd && nEnd) break;
  }
  if (!pEnd) puv += es * 8.0;
  if (!nEnd) nuv -= es * 8.0;
  float pDist = isH ? puv.x - uv.x : puv.y - uv.y, nDist = isH ? uv.x - nuv.x : uv.y - nuv.y;
  float sd = min(pDist, nDist);
  bool dSign = pDist <= nDist ? pD >= 0.0 : nD >= 0.0;
  float edgeBlend = dSign == (m - eL >= 0.0) ? 0.0 : 0.5 - sd / (pDist + nDist);
  float b = max(pixelBlend, edgeBlend);
  uv += isH ? vec2(0.0, stepLen * b) : vec2(stepLen * b, 0.0);
  gl_FragColor = vec4(texture2D(tSrc, uv).rgb, 1.0);
}`;

function rtOptions(samples, depth) {
  return { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    generateMipmaps: false, depthBuffer: depth, stencilBuffer: false, samples, colorSpace: THREE.LinearSRGBColorSpace };
}

function pass(fragmentShader, uniforms, defines) {
  return new THREE.ShaderMaterial({ vertexShader: FS_VERT, fragmentShader, uniforms, defines: defines || {}, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.NoBlending });
}

const _size = new THREE.Vector2();

export default {
  id: 'post',
  tuning: TUNING,
  enabled: true,
  adaptive: true,
  scale: 1,              // internal resolution scale of the HDR target (0.6 .. 1), relative to the drawing buffer
  override: null,        // { fade, letterbox, look, lookAmount, flash } - dev / test override of the director state
  _ok: false,

  init(app) {
    const P = app.params;
    this.app = app;
    this.manual = P.bool('manual') || P.bool('capture');
    if (P.bool('nopost') || (app.quality && app.quality.post === false)) return;
    const r = app.renderer, gl = r.getContext();
    try {
      if (!r.capabilities.isWebGL2 && r.capabilities.isWebGL2 !== undefined) throw new Error('WebGL2 required');
      if (!r.extensions.has('EXT_color_buffer_float') && !r.extensions.has('EXT_color_buffer_half_float')) throw new Error('no renderable half-float format');
      this.bloomOn = P.has('bloom') ? P.bool('bloom') : !!(app.quality && app.quality.bloom);
      this.samples = Math.min((app.quality && app.quality.msaa) || 0, r.capabilities.maxSamples || 0);
      if (P.has('scale')) { this.scale = clamp(P.num('scale', 1), 0.25, 1); this.adaptive = false; }
      if (this.manual) this.adaptive = false;

      this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      // one oversized triangle: no diagonal seam, no overdraw
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
      geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 2, 0, 0, 2]), 2));
      this.quad = new THREE.Mesh(geom, null);
      this.quad.frustumCulled = false;

      this.sceneRT = new THREE.WebGLRenderTarget(4, 4, rtOptions(this.samples, true));
      this.levels = TUNING.bloomWeights.length;
      this.down = []; this.up = [];
      for (let i = 0; i < this.levels; i++) {
        this.down.push(new THREE.WebGLRenderTarget(2, 2, rtOptions(0, false)));
        if (i < this.levels - 1) this.up.push(new THREE.WebGLRenderTarget(2, 2, rtOptions(0, false)));
      }
      this.mPre = pass(PREFILTER_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uExposure: { value: 1 }, uCurve: { value: new THREE.Vector3() } });
      this.mDown = pass(DOWN_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() } });
      this.mUp = pass(UP_FRAG, { tLow: { value: null }, tHigh: { value: null }, uTexel: { value: new THREE.Vector2() }, uWeight: { value: 1 }, uLowGain: { value: 1 } });
      this.mOut = pass(COMPOSITE_FRAG, {
        tScene: { value: this.sceneRT.texture }, tBloom: { value: null },
        uOutRes: { value: new THREE.Vector2(1, 1) }, uSceneTexel: { value: new THREE.Vector2(1, 1) },
        uExposure: { value: 1 }, uBloom: { value: 0 }, uFade: { value: 0 }, uFlash: { value: 0 }, uLetterbox: { value: 0 }, uNews: { value: 0 },
        uSeed: { value: 0 }, uFilm: { value: 0 }, uGrainScale: { value: 1 }, uTone: { value: new THREE.Vector3(0, TONE.pivot, 1) },
        uGradeA: { value: new THREE.Vector4() }, uGradeB: { value: new THREE.Vector4() }, uGradeC: { value: new THREE.Vector4(1, 1, 0, 0) }, uNewsA: { value: new THREE.Vector4() }, uNewsB: { value: new THREE.Vector4() },
        uAAOut: { value: 0 }, uStock: { value: 0 },
      }, this.bloomOn ? { USE_BLOOM: 1 } : {});
      // FXAA (round 7): the composite renders into an 8-bit target (sRGB-encoded, luma in alpha), the FXAA pass to the canvas
      this.fxaaParam = P.has('fxaa') ? P.bool('fxaa') : null;
      this.mAA = {};                 // FXAA materials by edge-search length (compiled on first use: a live tier change may switch)
      this.ldrRT = null;

      this._alloc();
      // prove the HDR target is renderable on this GPU before taking over the frame
      r.setRenderTarget(this.sceneRT);
      const status = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      r.setRenderTarget(null);
      if (status !== gl.FRAMEBUFFER_COMPLETE) throw new Error(`HDR framebuffer incomplete (0x${status.toString(16)})`);

      this.state = { enabled: true, bloom: this.bloomOn, samples: this.samples, scale: this.scale, fps: 0, fade: 0, letterbox: 0, news: 0, flash: 0, passes: this.bloomOn ? 2 * this.levels : 1 };
      this._news = 0; this._clock = 0; this._first = true;
      this._ad = { fps: 0, low: 0, high: 0, cool: 2, upWait: 3, lastUp: -1e9, t: 0 };
      this._renderBound = (a) => this.render(a);
      app.renderFn = this._renderBound;
      this._ok = true;
    } catch (e) {
      console.warn('[post] disabled, rendering directly:', e && e.message ? e.message : e);
      this.dispose(app);
    }
  },

  /** (Re)allocate every target for the current drawing buffer and internal scale. */
  _alloc() {
    const r = this.app.renderer;
    r.getDrawingBufferSize(_size);
    const W = Math.max(2, Math.round(_size.x)), H = Math.max(2, Math.round(_size.y));
    this.outW = W; this.outH = H;
    const w = Math.max(2, Math.round(W * this.scale)), h = Math.max(2, Math.round(H * this.scale));
    if (this.sceneRT.width !== w || this.sceneRT.height !== h) this.sceneRT.setSize(w, h);
    if (this.bloomOn) {
      // the bloom pyramid follows the OUTPUT size so its footprint on screen does not change with the adaptive scale
      let bw = Math.max(2, W >> 1), bh = Math.max(2, H >> 1);
      for (let i = 0; i < this.levels; i++) {
        this.down[i].setSize(bw, bh);
        if (this.up[i]) this.up[i].setSize(bw, bh);
        bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1);
      }
    }
    this.mOut.uniforms.uOutRes.value.set(W, H);
    this.mOut.uniforms.uSceneTexel.value.set(1 / w, 1 / h);
    this.mOut.uniforms.uGrainScale.value = Math.max(1, H / 1080);
    if (this.ldrRT && (this.ldrRT.width !== W || this.ldrRT.height !== H)) this.ldrRT.setSize(W, H);
  },

  /** FXAA edge-search length for this frame (0 = off): tuning.fxaa / ?fxaa= override the tier table. */
  _aaSteps(app) {
    const tier = (app.quality && app.quality.tier) || 'medium';
    const byTier = FXAA_TIERS[tier] != null ? FXAA_TIERS[tier] : FXAA_TIERS.medium;
    const force = this.tuning.fxaa != null ? this.tuning.fxaa : this.fxaaParam;
    if (force === false) return 0;
    if (force === true) return byTier || FXAA_TIERS.medium;
    return byTier;
  },

  _aaMaterial(steps) {
    if (!this.mAA[steps]) this.mAA[steps] = pass(FXAA_FRAG, { tSrc: { value: null }, uTexel: { value: new THREE.Vector2() }, uAA: { value: new THREE.Vector3() } }, { FXAA_STEPS: steps });
    return this.mAA[steps];
  },

  resize(app) { if (this._ok) this._alloc(); },

  /** Set the internal resolution scale (0.25..1) by hand; turns adaptation off unless keepAdaptive. */
  setScale(s, keepAdaptive = false) {
    this.scale = clamp(s, 0.25, 1);
    if (!keepAdaptive) this.adaptive = false;
    if (this._ok) this._alloc();
  },

  // Adaptive resolution with hysteresis: step down quickly when the frame rate sags below the target, step up
  // cautiously when it has been at the display rate for a while, and wait longer after an up-step that failed.
  _adapt(app) {
    const dt = app.time.dt, T = this.tuning, a = this._ad;
    if (!(dt > 0.002) || dt >= 0.099 || (typeof document !== 'undefined' && document.hidden)) return;   // no data / stalled tab
    const fps = 1 / dt;
    a.fps = a.fps ? a.fps + (fps - a.fps) * Math.min(1, dt * 2.5) : fps;
    a.t += dt;
    if (a.cool > 0) { a.cool -= dt; a.low = a.high = 0; return; }
    if (a.fps < T.targetFps - 5) { a.low += dt; a.high = 0; } else if (a.fps > T.targetFps + 2) { a.high += dt; a.low = 0; } else { a.low = a.high = 0; }
    if (a.low > 1.0 && this.scale > T.minScale + 1e-3) {
      if (a.t - a.lastUp < 6) a.upWait = Math.min(60, a.upWait * 2);     // the last step up did not hold: be more patient
      this.scale = Math.max(T.minScale, +(this.scale - T.scaleStep).toFixed(3));
      this._alloc(); a.cool = 1.2; a.low = 0;
    } else if (a.high > a.upWait && this.scale < 1 - 1e-3) {
      this.scale = Math.min(1, +(this.scale + T.scaleStep / 2).toFixed(3));
      this._alloc(); a.cool = 1.5; a.high = 0; a.lastUp = a.t;
    }
  },

  update(app) {
    if (!this._ok) return;
    if (this.adaptive && this.enabled && !this.manual) this._adapt(app);
  },

  render(app) {
    const r = app.renderer, view = app.view, T = this.tuning, time = app.time;
    if (!this.enabled) { r.setRenderTarget(null); r.render(view.scene, view.camera); return; }
    const st = this.state, u = this.mOut.uniforms;

    // ---- looks from the director (all optional) ----
    const dir = app.getSystem('director');
    const ds = (dir && dir.state && time.mode === 'doc') ? dir.state : null;
    const ov = this.override;
    const pick = (k, d) => (ov && ov[k] != null ? ov[k] : ds && ds[k] != null ? ds[k] : d);
    const fade = clamp(+pick('fade', 0) || 0, 0, 1), letterbox = clamp(+pick('letterbox', 0) || 0, 0, 1), flash = clamp(+pick('flash', 0) || 0, 0, 1);
    const lookAmt = pick('lookAmount', null);
    const target = lookAmt != null ? clamp(+lookAmt, 0, 1) : (pick('look', 'colour') === 'newsreel' ? 1 : 0);
    // the look eases over ~0.4 s when it changes inside a shot; it snaps on cuts, seeks and in capture mode
    if (lookAmt != null || this.manual || this._first || time.jumped) this._news = target;
    else this._news += clamp(target - this._news, -time.dt * 2.5, time.dt * 2.5);
    this._first = false;

    // frame clocks: live = real frames; manual / capture = a function of the timeline (frame-exact, repeatable)
    let seed, film;
    if (this.manual) {
      const c = time.mode === 'doc' ? time.doc : time.sim;
      seed = Math.round(c * 60); film = Math.floor(c * T.newsFps);
    } else {
      this._clock += time.dt;
      seed = time.frame; film = Math.floor(this._clock * T.newsFps);
    }

    // ---- 1. scene -> HDR ----
    const rt = this.sceneRT;
    if (this.scale !== 1 || app.uniforms.uResolution.value.x !== rt.width) app.uniforms.uResolution.value.set(rt.width, rt.height);
    r.setRenderTarget(rt);
    r.render(view.scene, view.camera);

    const exposure = Math.max(1e-4, (app.env && app.env.exposure) || 1);
    const q = this.quad, cam = this.cam;

    // ---- 2. bloom pyramid ----
    if (this.bloomOn) {
      const d = this.down, up = this.up, n = this.levels;
      q.material = this.mPre;
      this.mPre.uniforms.tSrc.value = rt.texture;
      this.mPre.uniforms.uTexel.value.set(1 / rt.width, 1 / rt.height);
      this.mPre.uniforms.uExposure.value = exposure;
      this.mPre.uniforms.uCurve.value.set(T.bloomThreshold, T.bloomKnee, T.bloomClamp);
      r.setRenderTarget(d[0]); r.render(q, cam);
      q.material = this.mDown;
      for (let i = 1; i < n; i++) {
        this.mDown.uniforms.tSrc.value = d[i - 1].texture;
        this.mDown.uniforms.uTexel.value.set(1 / d[i - 1].width, 1 / d[i - 1].height);
        r.setRenderTarget(d[i]); r.render(q, cam);
      }
      q.material = this.mUp;
      const w = T.bloomWeights;
      for (let i = n - 2; i >= 0; i--) {
        const low = i === n - 2 ? d[n - 1] : up[i + 1];
        this.mUp.uniforms.tLow.value = low.texture;
        this.mUp.uniforms.tHigh.value = d[i].texture;
        this.mUp.uniforms.uTexel.value.set(1 / low.width, 1 / low.height);
        this.mUp.uniforms.uWeight.value = w[i] != null ? w[i] : 0;
        this.mUp.uniforms.uLowGain.value = i === n - 2 ? (w[n - 1] != null ? w[n - 1] : 0) : 1;
        r.setRenderTarget(up[i]); r.render(q, cam);
      }
      u.tBloom.value = up[0].texture;
      u.uBloom.value = T.bloomStrength;
    }

    // ---- 3. composite to the canvas ----
    u.uExposure.value = exposure;
    const lift = (T.shadowLift != null ? T.shadowLift : (app.env && app.env.shadowLift != null ? app.env.shadowLift : TONE.defaultLift)) * T.shadowLiftGain;
    toneUniform(lift, u.uTone.value);
    st.exposure = exposure; st.shadowLift = lift;
    u.uFade.value = fade; u.uFlash.value = flash; u.uLetterbox.value = letterbox; u.uNews.value = this._news;
    u.uSeed.value = seed % 4093; u.uFilm.value = film % 8191;
    const night = Math.min(1, Math.max(0, (app.env && app.env.nightGrade) || 0));
    u.uGradeA.value.set(T.lift, T.shoulder, T.contrast, T.saturation * (1 + (T.nightSaturation - 1) * night));
    const nss = Number.isFinite(T.nightShadowSaturation) ? T.nightShadowSaturation : 1;
    u.uGradeC.value.set(T.splitShadow, T.shadowSaturation * (1 + (nss - 1) * night), Math.max(0, T.toe || 0) * (1 - 0.6 * night), Math.max(0.05, T.toeKnee || 0.3));
    st.nightGrade = night;
    u.uGradeB.value.set(T.split, T.vignette, T.grain, T.dither);
    u.uStock.value = Math.max(0, +T.stock || 0);
    u.uNewsA.value.set(T.newsGrain, T.newsFlicker, T.newsWeave, T.newsContrast);
    u.uNewsB.value.set(T.newsDust, T.newsScratch, T.newsVignette, 0);
    q.material = this.mOut;
    const aaSteps = this._aaSteps(app);
    if (aaSteps > 0) {
      if (!this.ldrRT) {
        this.ldrRT = new THREE.WebGLRenderTarget(this.outW, this.outH, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter,
          magFilter: THREE.LinearFilter, generateMipmaps: false, depthBuffer: false, stencilBuffer: false, samples: 0, colorSpace: THREE.NoColorSpace });
      }
      u.uAAOut.value = 1;
      r.setRenderTarget(this.ldrRT);
      r.render(q, cam);
      const m = this._aaMaterial(aaSteps);
      m.uniforms.tSrc.value = this.ldrRT.texture;
      m.uniforms.uTexel.value.set(1 / this.ldrRT.width, 1 / this.ldrRT.height);
      m.uniforms.uAA.value.set(T.fxaaContrast, T.fxaaRelative, T.fxaaSubpix);
      q.material = m;
      r.setRenderTarget(null);
      r.render(q, cam);
    } else {
      u.uAAOut.value = 0;
      r.setRenderTarget(null);
      r.render(q, cam);
    }
    st.aa = aaSteps > 0 ? `fxaa${aaSteps}` : 'none';

    st.scale = this.scale; st.fps = this._ad.fps; st.fade = fade; st.letterbox = letterbox; st.news = this._news; st.flash = flash; st.enabled = true;
  },

  /** { enabled, bloom, samples, scale, fps, fade, letterbox, news, flash, passes } */
  getState() { return this._ok ? { ...this.state, enabled: this.enabled, adaptive: this.adaptive && !this.manual } : { enabled: false }; },

  dispose(app) {
    if (app && this._renderBound && app.renderFn === this._renderBound) app.renderFn = null;
    for (const t of [this.sceneRT, this.ldrRT, ...(this.down || []), ...(this.up || [])]) if (t) t.dispose();
    for (const m of [this.mPre, this.mDown, this.mUp, this.mOut, ...Object.values(this.mAA || {})]) if (m) m.dispose();
    this.ldrRT = null; this.mAA = {};
    if (this.quad) this.quad.geometry.dispose();
    this.sceneRT = null; this.down = null; this.up = null; this._ok = false;
  },
};
