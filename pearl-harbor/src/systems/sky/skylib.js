// What other systems import from the sky:  GLSL_SKY (a chunk with phSkyRadiance) + getSkyUniforms().
// Kept free of any dependency on the sky system being initialised: before init (or when the sky system
// is not loaded at all) the uniforms hold safe placeholders and phSkyRadiance returns a plain gradient.
import * as THREE from 'three';
import { ATMOS } from './skymodel.js';

/** Size of one tile of the sky-view LUT (azimuth x elevation).  The atlas is 6 tiles wide. */
export const LUT_W = 32, LUT_H = 48, LUT_TILES = 6;

const placeholder = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1, THREE.RGBAFormat);
placeholder.needsUpdate = true;

/** Uniform objects for GLSL_SKY.  Shared by reference: spread them into your material's uniforms. */
export const skyUniforms = {
  uSkyLut: { value: placeholder },
  uSkyA: { value: new THREE.Vector4(Math.PI / 2, 3.0, 0, 0) },     // x: zenith angle of the horizon (rad), y: highlight knee, z: fog match 0..1, w: 1 when live
  uSkyB: { value: new THREE.Vector4(0, 0, 0, 0) },                 // rgb: night-floor radiance, a: 1 when the moon tiles are lit
  uSkySunDir: { value: new THREE.Vector3(0.5, 0.4, 0.7).normalize() },
  uSkyMoonDir: { value: new THREE.Vector3(-0.5, 0.4, -0.7).normalize() },
  uSkyFogColor: { value: new THREE.Color(0.66, 0.74, 0.82) },
  uSkyFogSunColor: { value: new THREE.Color(1.0, 0.86, 0.66) },
  uSkyFogDir: { value: new THREE.Vector4(0.5, 0.4, 0.7, 6) },      // xyz: direction of the fog glow, w: its exponent
};

export function getSkyUniforms() { return skyUniforms; }

const f = (x) => { const s = String(+x); return /[.e]/.test(s) ? s : s + '.0'; };
const g = ATMOS.mieG;

/**
 * GLSL chunk (vertex or fragment stage).  API:
 *   vec3 phSkyRadiance(vec3 dirWorld)   radiance of the clear sky toward a unit world direction, exactly what
 *                                       the dome draws minus sun disc, moon disc and stars (HDR, pre-exposed,
 *                                       same units as lit surfaces).  Below eye level it returns the global
 *                                       fog colour (what the flat sea / land fades to in the distance).
 *   vec3 phSkyFog(vec3 dirWorld)        the global fog colour toward a direction (what distant things fade to).
 * Cost: 3 texture fetches by day, 6 on moonlit nights, 2 acos, 1-2 pow.
 */
export const GLSL_SKY = /* glsl */`
#ifndef PH_SKY
#define PH_SKY
uniform sampler2D uSkyLut;
uniform vec4 uSkyA;
uniform vec4 uSkyB;
uniform vec3 uSkySunDir;
uniform vec3 uSkyMoonDir;
uniform vec3 uSkyFogColor;
uniform vec3 uSkyFogSunColor;
uniform vec4 uSkyFogDir;
float phSkyPhaseR(float c) { return 0.0596831 * (1.0 + c * c); }
float phSkyPhaseM(float c) {
  return ${f(3 / (8 * Math.PI) * (1 - g * g) / (2 + g * g))} * (1.0 + c * c) / pow(max(${f(1 + g * g)} - ${f(2 * g)} * c, 1e-4), 1.5);
}
vec3 phSkyBody(vec3 d, vec3 s, float tile, float v) {
  float ld = length(d.xz), ls = length(s.xz);
  float cphi = (ld > 1e-5 && ls > 1e-5) ? dot(d.xz, s.xz) / (ld * ls) : 1.0;
  float u = acos(clamp(cphi, -1.0, 1.0)) * 0.3183098862;
  vec2 uv = vec2((tile + (0.5 + u * ${f(LUT_W - 1)}) / ${f(LUT_W)}) / ${f(LUT_TILES)}, v);
  vec3 R = texture2D(uSkyLut, uv).rgb;
  vec3 M = texture2D(uSkyLut, uv + vec2(${f(1 / LUT_TILES)}, 0.0)).rgb;
  vec3 S = texture2D(uSkyLut, uv + vec2(${f(2 / LUT_TILES)}, 0.0)).rgb;
  float c = dot(d, s);
  return R * phSkyPhaseR(c) + M * phSkyPhaseM(c) + S;
}
// Round 4: three-wavelength scattering leaves the low-sun sky away from the sun green-tinged (the blue Rayleigh light and the
// reddened light balance in G: at 06:46, 5 deg up, 90 deg from the sun the model gives (0.82, 1, 0.81)); no real sky is green.
// G is held near max(R, B) (85 % of the way to 1.04 x it), luminance kept.  Blue and warm skies (G <= 1.04 max(R, B)) are
// untouched, so the day sky from about 10 deg of sun elevation up does not change.  JS twin: skyenv.js degreen().
vec3 phSkyDegreen(vec3 L) {
  float gx = 1.04 * max(L.r, L.b);
  if (L.g <= gx) return L;
  float l0 = dot(L, vec3(0.2126, 0.7152, 0.0722));
  L.g = mix(L.g, gx, 0.85);
  return L * (l0 / max(dot(L, vec3(0.2126, 0.7152, 0.0722)), 1e-9));
}
vec3 phSkyFog(vec3 d) {
  return mix(uSkyFogColor, uSkyFogSunColor, pow(max(dot(d, uSkyFogDir.xyz), 0.0), uSkyFogDir.w));
}
vec3 phSkyRadiance(vec3 d) {
  if (uSkyA.w < 0.5) {                                   // sky system absent: plain gradient
    float t = pow(clamp(d.y, 0.0, 1.0), 0.45);
    return mix(vec3(0.62, 0.74, 0.86), vec3(0.18, 0.36, 0.75), t) * 0.45;
  }
  float theta = acos(clamp(d.y, -1.0, 1.0));
  float above = uSkyA.x - theta;                         // radians above the horizon
  float v = sqrt(clamp(above / uSkyA.x, 0.0, 1.0));
  v = clamp(v, ${f(0.5 / LUT_H)}, ${f(1 - 0.5 / LUT_H)});
  vec3 L = uSkyB.rgb + phSkyBody(d, uSkySunDir, 0.0, v);
  if (uSkyB.a > 0.5) L += phSkyBody(d, uSkyMoonDir, 3.0, v);
  L *= 1.0 / (1.0 + dot(L, vec3(0.2126, 0.7152, 0.0722)) / uSkyA.y);
  L = phSkyDegreen(L);
  // The scene's sea and land are flat, so their horizon is at eye level whatever the altitude: there the sky
  // converges to the global fog function (by day), and below eye level it shows nothing else.
  float elev = 1.5707963 - theta;
  float w = max(uSkyA.z * (1.0 - smoothstep(0.0, 0.035, elev)), 1.0 - smoothstep(-0.004, 0.0, elev));
  return mix(L, phSkyFog(d), w);
}
#endif
`;
