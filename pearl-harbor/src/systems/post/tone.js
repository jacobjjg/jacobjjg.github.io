// The film's tone curve, in one place: GLSL for the composite pass and its JS twin for tools (renderer-free).
//
//   scene-linear HDR x exposure  ->  shadow lift  ->  ACES filmic (Hill fit)  ->  sRGB  ->  grade (contrast, shoulder, black level)
//
// SHADOW LIFT.  ACES has a long toe: anything below about 2 % of the key falls to black, which is where everything lit
// only by the sky sits (the shadow side of a dark grey ship, vegetation under cloud, the whole scene before dawn).  A
// cameraman would open up or bounce some fill; a colourist lifts the shadows.  The lift is a scene-linear gain that depends
// on the pixel's luminance L (after exposure), so hue and saturation are kept:
//
//   gain(L) = (1 + S * m / (L + m)) / (1 + S * m / (g + m))        m = pivot (0.03), g = 0.18 (mid grey is held)
//
// Deep tones are opened by up to (1 + S) / (1 + S m / (g + m)), i.e. 1.75x at S = 1 and 2.6x at S = 2.6; mid grey does not move;
// highlights are held back by 1 / (1 + S m / (g + m)) (0.875 at S = 1), which is extra latitude for fire and glitter.
// x * gain is monotonic for every S >= 0.  S comes from the sky system per frame as a pure function of the sun's height
// (app.env.shadowLift: about 1 by day, 2.6 at night - night and twilight are graded flatter, the way film is printed for night).
export const TONE = {
  pivot: 0.03,      // m: luminance (exposed, scene-linear) below which the lift acts fully
  grey: 0.18,       // g: held fixed
  defaultLift: 1.0, // S when the sky system does not supply app.env.shadowLift
};

/** vec3 phShadowLift(vec3 hdr, vec3 tone)   tone = (S, m, 1 / (1 + S m / (g + m))) from toneUniform(). */
export const GLSL_TONE = /* glsl */`
vec3 phShadowLift(vec3 c, vec3 tone) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c * ((1.0 + tone.x * tone.y / (l + tone.y)) * tone.z);
}
// ACES filmic (Stephen Hill's RRT+ODT fit) - identical to THREE.ACESFilmicToneMapping, input already exposed
vec3 rrtOdt(vec3 v) { vec3 a = v * (v + 0.0245786) - 0.000090537; vec3 b = v * (0.983729 * v + 0.4329510) + 0.238081; return a / b; }
vec3 aces(vec3 c) {
  const mat3 inM = mat3(vec3(0.59719, 0.07600, 0.02840), vec3(0.35458, 0.90834, 0.13383), vec3(0.04823, 0.01566, 0.83777));
  const mat3 outM = mat3(vec3(1.60475, -0.10208, -0.00327), vec3(-0.53108, 1.10813, -0.07276), vec3(-0.07367, -0.00605, 1.07602));
  return clamp(outM * rrtOdt(inM * (c / 0.6)), 0.0, 1.0);
}
vec3 toSRGB(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, vec3(0.0031308)), vec3(1.0 / 2.4)) - 0.055, step(vec3(0.0031308), c)); }
`;

/** Fill a THREE.Vector3-like { x, y, z } with the lift uniform for strength S. */
export function toneUniform(S, out) {
  const m = TONE.pivot, s = Math.max(0, S);
  out.x = s; out.y = m; out.z = 1 / (1 + s * m / (TONE.grey + m));
  return out;
}

// ---- JS twin (neutral colours) -------------------------------------------------------------------------
export function shadowLift(x, S = TONE.defaultLift) {
  const m = TONE.pivot;
  return x * (1 + S * m / (x + m)) / (1 + S * m / (TONE.grey + m));
}
export function acesNeutral(x) {
  const v = Math.max(0, x) / 0.6;       // the input and output matrices leave neutrals (almost exactly) neutral
  return Math.min(1, Math.max(0, (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)));
}
export const toSRGB = (c) => (c < 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
/**
 * Display value 0..1 (sRGB-encoded, after the documentary grade) of a neutral scene-linear radiance.
 * @param {number} x         scene-linear radiance (what the HDR target holds)
 * @param {number} exposure  app.env.exposure
 * @param {number} [S]       shadow lift strength (app.env.shadowLift)
 * @param {object} [grade]   { lift, shoulder, contrast, toe, toeKnee } of post.tuning (defaults = the film's day grade; the
 *                           toe is scaled by 1 - 0.6 x nightGrade in the shader, not here)
 */
export function displayValue(x, exposure = 1, S = TONE.defaultLift, grade = { lift: 0.014, shoulder: 0.05, contrast: 1.035, toe: 0.3, toeKnee: 0.3 }) {
  let c = toSRGB(acesNeutral(shadowLift(x * exposure, S == null ? TONE.defaultLift : S)));
  c = (c - 0.45) * grade.contrast + 0.45;
  if (grade.toe > 0) { const k = Math.min(1, Math.max(0, c / (grade.toeKnee || 0.3))); c *= 1 + grade.toe * (1 - k) * (1 - k); }
  c = Math.max(0, c);
  c -= grade.shoulder * 0.5 * c * c * c;
  return c * (1 - grade.lift) + grade.lift;
}
