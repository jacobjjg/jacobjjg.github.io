// Physically based clear-sky model shared by the sky dome, the light rig, the environment map and
// every other system that wants sky radiance (ocean reflections, cloud lighting).
//
//   * spherical planet, exponential Rayleigh + Mie (maritime aerosol) layers, ozone (Chappuis) layer
//   * single scattering with the planet's shadow (twilight), plus an isotropic multiple-scattering
//     term after Hillaire 2020 (second order computed exactly, higher orders as a geometric series)
//   * the SAME integrator exists twice: in JS (SkyModel.integrate - drives app.env, sampleSky(), the
//     calibration) and in GLSL (LUT_FRAG - renders the per-frame "sky view" look-up texture that
//     the dome and GLSL_SKY sample).  Keep the two in step when editing.
//
// Model units: kilometres, radiance per unit of top-of-atmosphere solar irradiance (E0 = 1).
// The sky system multiplies by its calibration / exposure factors.
import * as THREE from 'three';

// =====================================================================================================
// ATMOSPHERE CONSTANTS (physically / historically sensitive values live here - see README "Tunables")
// =====================================================================================================
export const ATMOS = {
  Rg: 6360.0,                     // planet radius (km)
  Ht: 100.0,                      // top of the modelled atmosphere above the surface (km)
  // The three channels are evaluated at 650 / 550 / 445 nm rather than the customary 680 / 550 / 440:
  // closer to what the sRGB primaries integrate.  The red channel then feels the ozone Chappuis band
  // (keeps the twilight zenith blue instead of purple) and daylight blues are not over-saturated,
  // while long paths still redden enough for orange dawns.
  // Rayleigh scattering (per km; lambda^-4 from 13.558e-3 at 550 nm) and scale height (km)
  betaR: [6.95e-3, 13.558e-3, 31.6e-3],
  HR: 8.0,
  // Maritime trade-wind aerosol: extinction at sea level (per km, 550 nm), spectral tilt (Angstrom
  // exponent ~0.4), single-scattering albedo, scale height (the trade inversion caps the marine layer),
  // asymmetry.  Aerosol optical depth 0.026 - clean Pacific air on a fine morning.
  mieExt550: 2.2e-2,
  mieTilt: [0.935, 1.0, 1.088],
  mieSSA: 0.96,
  HM: 1.2,
  mieG: 0.82,
  // Ozone absorption (per km at peak density; Chappuis band averaged over each sRGB primary's passband)
  // and layer shape (tent centred at 25 km, half width 15 km)
  betaO: [2.3e-3, 1.7e-3, 0.13e-3],
  ozoneCenter: 25.0,
  ozoneHalfWidth: 15.0,
  // mean albedo of the surface under the atmosphere (open ocean + a little land), used for the
  // multiple-scattering bounce and for the "far sea" seen below the horizon from altitude
  groundAlbedo: [0.060, 0.085, 0.105],
};

// look-up table sizes
export const TRANS_W = 256, TRANS_H = 64;     // transmittance to the top of the atmosphere (r, mu)
export const MS_W = 48, MS_H = 24;            // multiple scattering (sun cosine, altitude)
export const MS_MU_MIN = -0.42, MS_MU_KNEE = 0.2, MS_U_KNEE = 0.75;   // sun-cosine mapping of the MS table
export const SKY_STEPS = 32;                  // ray-march steps of the sky-view integration (JS and GLSL)

const A = ATMOS;
const Rt = A.Rg + A.Ht;
const H2 = Rt * Rt - A.Rg * A.Rg;             // squared distance from a surface point to the horizon at the top
const Hh = Math.sqrt(H2);
const betaMe = A.mieTilt.map((k) => k * A.mieExt550);
const betaMs = betaMe.map((k) => k * A.mieSSA);
const INV4PI = 1 / (4 * Math.PI);

const ozoneDensity = (h) => Math.max(0, 1 - Math.abs(h - A.ozoneCenter) / A.ozoneHalfWidth);

export function phaseRayleigh(c) { return (3 / (16 * Math.PI)) * (1 + c * c); }
export function phaseMie(c, g = A.mieG) {
  const g2 = g * g;
  return (3 / (8 * Math.PI)) * ((1 - g2) * (1 + c * c)) / ((2 + g2) * Math.pow(Math.max(1 + g2 - 2 * g * c, 1e-6), 1.5));
}

// =====================================================================================================
// JS model
// =====================================================================================================
export class SkyModel {
  constructor() {
    this.trans = new Float32Array(TRANS_W * TRANS_H * 4);
    this.ms = new Float32Array(MS_W * MS_H * 4);
    this._t3 = [0, 0, 0];
    this._p3 = [0, 0, 0];
    this._buildTransmittance();
    this._buildMultiScatter();
    this._textures = null;
  }

  // ---- transmittance table ---------------------------------------------------------------------------
  _buildTransmittance() {
    const N = 56, d = this.trans;
    for (let j = 0; j < TRANS_H; j++) {
      const xr = j / (TRANS_H - 1);
      const rho = xr * Hh, r = Math.sqrt(rho * rho + A.Rg * A.Rg);
      const dmin = Rt - r, dmax = rho + Hh;
      for (let i = 0; i < TRANS_W; i++) {
        const xmu = i / (TRANS_W - 1);
        const dist = dmin + xmu * (dmax - dmin);
        let mu = dist < 1e-9 ? 1 : (H2 - rho * rho - dist * dist) / (2 * r * dist);
        mu = Math.min(1, Math.max(-1, mu));
        let cR = 0, cM = 0, cO = 0;
        const dt = dist / N;
        for (let k = 0; k < N; k++) {
          const t = (k + 0.5) * dt;
          const h = Math.max(0, Math.sqrt(r * r + t * t + 2 * r * mu * t) - A.Rg);
          cR += Math.exp(-h / A.HR); cM += Math.exp(-h / A.HM); cO += ozoneDensity(h);
        }
        cR *= dt; cM *= dt; cO *= dt;
        const o = (j * TRANS_W + i) * 4;
        for (let c = 0; c < 3; c++) d[o + c] = Math.exp(-(A.betaR[c] * cR + betaMe[c] * cM + A.betaO[c] * cO));
        d[o + 3] = 1;
      }
    }
  }

  /** Transmittance from altitude h (km) toward direction cosine mu (vs. the local zenith) to space.  0 when the planet is in the way. */
  transmittance(h, mu, out) {
    h = Math.min(Math.max(h, 0), A.Ht * 0.9999);
    const rho = Math.sqrt(h * (2 * A.Rg + h)), r = A.Rg + h;
    if (mu < -rho / r) { out[0] = out[1] = out[2] = 0; return out; }
    const dist = -r * mu + Math.sqrt(Math.max(r * r * mu * mu + H2 - rho * rho, 0));
    const dmin = A.Ht - h, dmax = rho + Hh;
    const xmu = Math.min(1, Math.max(0, (dist - dmin) / (dmax - dmin))), xr = rho / Hh;
    return bilinear(this.trans, TRANS_W, TRANS_H, xmu * (TRANS_W - 1), xr * (TRANS_H - 1), out);
  }

  // ---- multiple scattering table ---------------------------------------------------------------------
  _buildMultiScatter() {
    const NT = 8, NP = 6, N = 16, d = this.ms;
    const Ts = [0, 0, 0];
    for (let j = 0; j < MS_H; j++) {
      const v = j / (MS_H - 1);
      const h = Math.min(v * v * A.Ht, A.Ht * 0.999), r0 = A.Rg + h;
      const q0 = h * (2 * A.Rg + h);
      for (let i = 0; i < MS_W; i++) {
        const u = i / (MS_W - 1);
        const mus = u < MS_U_KNEE ? MS_MU_MIN + (u / MS_U_KNEE) * (MS_MU_KNEE - MS_MU_MIN) : MS_MU_KNEE + ((u - MS_U_KNEE) / (1 - MS_U_KNEE)) * (1 - MS_MU_KNEE);
        const sx = Math.sqrt(Math.max(0, 1 - mus * mus)), sy = mus;
        const L2 = [0, 0, 0], F = [0, 0, 0];
        for (let a = 0; a < NT; a++) {
          const mu = 1 - 2 * (a + 0.5) / NT, sn = Math.sqrt(1 - mu * mu);
          for (let b = 0; b < NP; b++) {
            const phi = Math.PI * (b + 0.5) / NP;                 // half sphere, mirror symmetric about the sun's plane
            const dx = sn * Math.cos(phi), dy = mu;
            const disc = r0 * r0 * mu * mu - q0;
            const hitsGround = mu < 0 && disc > 0;
            const tmax = hitsGround ? -r0 * mu - Math.sqrt(disc) : -r0 * mu + Math.sqrt(r0 * r0 * mu * mu + (A.Ht - h) * (Rt + r0));
            const Tv = [1, 1, 1];
            for (let k = 0; k < N; k++) {
              const a0 = k / N, a1 = (k + 1) / N, am = (k + 0.5) / N;
              const t = tmax * am * am, dt = tmax * (a1 * a1 - a0 * a0);
              const q = q0 + 2 * r0 * mu * t + t * t;
              const r = Math.sqrt(A.Rg * A.Rg + Math.max(q, 0)), hh = Math.max(q, 0) / (r + A.Rg);
              const dR = Math.exp(-hh / A.HR), dM = Math.exp(-hh / A.HM), dO = ozoneDensity(hh);
              const musP = (r0 * sy + t * (dx * sx + dy * sy)) / r;
              this.transmittance(hh, musP, Ts);
              for (let c = 0; c < 3; c++) {
                const ss = A.betaR[c] * dR + betaMs[c] * dM;
                const se = A.betaR[c] * dR + betaMe[c] * dM + A.betaO[c] * dO;
                const st = Math.exp(-se * dt);
                const integ = se > 1e-12 ? (1 - st) / se : dt;
                L2[c] += Tv[c] * ss * Ts[c] * INV4PI * integ;
                F[c] += Tv[c] * ss * integ;
                Tv[c] *= st;
              }
            }
            if (hitsGround) {
              const musG = (r0 * sy + tmax * (dx * sx + dy * sy)) / A.Rg;
              if (musG > 0) {
                this.transmittance(0, musG, Ts);
                for (let c = 0; c < 3; c++) L2[c] += Tv[c] * A.groundAlbedo[c] / Math.PI * Ts[c] * musG;
              }
            }
          }
        }
        const o = (j * MS_W + i) * 4, n = NT * NP;
        for (let c = 0; c < 3; c++) d[o + c] = (L2[c] / n) / Math.max(1 - F[c] / n, 0.05);
        d[o + 3] = 1;
      }
    }
  }

  /** Multiple-scattering source term Psi (radiance per unit sun irradiance) at altitude h for local sun cosine mus. */
  multiScatter(h, mus, out) {
    const u = mus < MS_MU_KNEE
      ? Math.max(0, (mus - MS_MU_MIN) / (MS_MU_KNEE - MS_MU_MIN)) * MS_U_KNEE
      : MS_U_KNEE + Math.min(1, (mus - MS_MU_KNEE) / (1 - MS_MU_KNEE)) * (1 - MS_U_KNEE);
    const v = Math.sqrt(Math.min(Math.max(h / A.Ht, 0), 1));
    return bilinear(this.ms, MS_W, MS_H, u * (MS_W - 1), v * (MS_H - 1), out);
  }

  // ---- sky-view integration ----------------------------------------------------------------------------
  /**
   * March one view ray.  h0: observer altitude (km); (dx,dy,dz): unit view direction (y up);
   * (sx,sy,sz): unit direction toward the light source.  maxDist (km) optionally truncates the ray
   * (used for the "near haze" colour that drives the global fog).
   * Fills res.R / res.M / res.MS (in-scatter per unit source irradiance, phase functions NOT applied to R and M),
   * res.T (transmittance along the ray), res.ground (true if the ray ends on the surface).
   */
  integrate(h0, dx, dy, dz, sx, sy, sz, res, maxDist = Infinity, steps = SKY_STEPS) {
    h0 = Math.min(Math.max(h0, 0.0005), A.Ht * 0.98);
    const r0 = A.Rg + h0, q0 = h0 * (2 * A.Rg + h0), mu = dy;
    const disc = r0 * r0 * mu * mu - q0;
    let ground = mu < 0 && disc > 0;
    let tmax = ground ? -r0 * mu - Math.sqrt(disc) : -r0 * mu + Math.sqrt(r0 * r0 * mu * mu + (A.Ht - h0) * (Rt + r0));
    if (tmax > maxDist) { tmax = maxDist; ground = false; }
    const ds = dx * sx + dy * sy + dz * sz;
    const R = res.R, M = res.M, MS = res.MS, Tv = res.T, Ts = this._t3, Ps = this._p3;
    R[0] = R[1] = R[2] = M[0] = M[1] = M[2] = MS[0] = MS[1] = MS[2] = 0;
    Tv[0] = Tv[1] = Tv[2] = 1;
    for (let k = 0; k < steps; k++) {
      const a0 = k / steps, a1 = (k + 1) / steps, am = (k + 0.5) / steps;
      const t = tmax * am * am, dt = tmax * (a1 * a1 - a0 * a0);
      const q = Math.max(q0 + 2 * r0 * mu * t + t * t, 0);
      const r = Math.sqrt(A.Rg * A.Rg + q), h = q / (r + A.Rg);
      const dR = Math.exp(-h / A.HR), dM = Math.exp(-h / A.HM), dO = ozoneDensity(h);
      const mus = (r0 * sy + t * ds) / r;
      this.transmittance(h, mus, Ts);
      this.multiScatter(h, mus, Ps);
      for (let c = 0; c < 3; c++) {
        const sR = A.betaR[c] * dR, sM = betaMs[c] * dM;
        const se = sR + betaMe[c] * dM + A.betaO[c] * dO;
        const st = Math.exp(-se * dt);
        const w = Tv[c] * (se > 1e-12 ? (1 - st) / se : dt);
        R[c] += w * sR * Ts[c];
        M[c] += w * sM * Ts[c];
        MS[c] += w * (sR + sM) * Ps[c];
        Tv[c] *= st;
      }
    }
    if (ground) {
      const musG = (r0 * sy + tmax * ds) / A.Rg;
      this.transmittance(0, musG, Ts);
      this.multiScatter(0, musG, Ps);
      for (let c = 0; c < 3; c++) MS[c] += Tv[c] * A.groundAlbedo[c] / Math.PI * (Ts[c] * Math.max(musG, 0) + 2 * Math.PI * Ps[c]);
    }
    res.ground = ground;
    return res;
  }

  /**
   * Sky radiance per unit source irradiance toward (dx,dy,dz) for a source at (sx,sy,sz); phases applied.
   * msGain scales the multiple-scattering term (the sky system's deep-twilight compensation).
   */
  radiance(h0, dx, dy, dz, sx, sy, sz, out, res = this._res || (this._res = makeRes()), msGain = 1) {
    this.integrate(h0, dx, dy, dz, sx, sy, sz, res);
    const c = dx * sx + dy * sy + dz * sz, pr = phaseRayleigh(c), pm = phaseMie(c);
    out[0] = res.R[0] * pr + res.M[0] * pm + res.MS[0] * msGain;
    out[1] = res.R[1] * pr + res.M[1] * pm + res.MS[1] * msGain;
    out[2] = res.R[2] * pr + res.M[2] * pm + res.MS[2] * msGain;
    return out;
  }

  /** Half-float RGBA textures of the two tables for the LUT shader. */
  textures() {
    if (this._textures) return this._textures;
    const mk = (data, w, h) => {
      const half = new Uint16Array(data.length);
      for (let i = 0; i < data.length; i++) half[i] = THREE.DataUtils.toHalfFloat(Math.min(data[i], 65000));
      const t = new THREE.DataTexture(half, w, h, THREE.RGBAFormat, THREE.HalfFloatType);
      t.minFilter = t.magFilter = THREE.LinearFilter;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
      t.generateMipmaps = false; t.flipY = false;
      t.colorSpace = THREE.NoColorSpace;
      t.needsUpdate = true;
      return t;
    };
    return (this._textures = { trans: mk(this.trans, TRANS_W, TRANS_H), ms: mk(this.ms, MS_W, MS_H) });
  }
}

export function makeRes() { return { R: [0, 0, 0], M: [0, 0, 0], MS: [0, 0, 0], T: [1, 1, 1], ground: false }; }

function bilinear(d, w, h, fx, fy, out) {
  const x0 = Math.min(Math.max(Math.floor(fx), 0), w - 1), y0 = Math.min(Math.max(Math.floor(fy), 0), h - 1);
  const x1 = Math.min(x0 + 1, w - 1), y1 = Math.min(y0 + 1, h - 1);
  const u = Math.min(Math.max(fx - x0, 0), 1), v = Math.min(Math.max(fy - y0, 0), 1);
  const a = (y0 * w + x0) * 4, b = (y0 * w + x1) * 4, c = (y1 * w + x0) * 4, e = (y1 * w + x1) * 4;
  const w00 = (1 - u) * (1 - v), w10 = u * (1 - v), w01 = (1 - u) * v, w11 = u * v;
  out[0] = d[a] * w00 + d[b] * w10 + d[c] * w01 + d[e] * w11;
  out[1] = d[a + 1] * w00 + d[b + 1] * w10 + d[c + 1] * w01 + d[e + 1] * w11;
  out[2] = d[a + 2] * w00 + d[b + 2] * w10 + d[c + 2] * w01 + d[e + 2] * w11;
  return out;
}

/** Zenith angle (rad) of the geometric horizon seen from altitude h (km): PI/2 + dip. */
export function horizonZenithAngle(hKm) {
  const h = Math.max(hKm, 0.0005);
  return Math.PI - Math.asin(Math.min(1, A.Rg / (A.Rg + h)));
}

// =====================================================================================================
// GLSL
// =====================================================================================================
const f = (x) => { const s = String(+x); return /[.e]/.test(s) ? s : s + '.0'; };
const v3 = (a) => `vec3(${a.map(f).join(', ')})`;

/** Constants + the two table look-ups, shared by the LUT shader and the dome (sun-disc / star extinction). */
export const GLSL_ATMOS = /* glsl */`
const float AT_RG = ${f(A.Rg)};
const float AT_HT = ${f(A.Ht)};
const float AT_RT = ${f(Rt)};
const float AT_H2 = ${f(H2)};
const float AT_HH = ${f(Hh)};
const vec3 AT_BETA_R = ${v3(A.betaR)};
const vec3 AT_BETA_MS = ${v3(betaMs)};
const vec3 AT_BETA_ME = ${v3(betaMe)};
const vec3 AT_BETA_O = ${v3(A.betaO)};
const vec3 AT_ALBEDO = ${v3(A.groundAlbedo)};
uniform sampler2D uTransLut;
uniform sampler2D uMsLut;
// transmittance to space from altitude h (km) toward direction cosine mu; 0 behind the planet
vec3 atTransmittance(float h, float mu) {
  h = clamp(h, 0.0, AT_HT * 0.9999);
  float rho = sqrt(h * (2.0 * AT_RG + h)), r = AT_RG + h;
  if (mu < -rho / r) return vec3(0.0);
  float dist = -r * mu + sqrt(max(r * r * mu * mu + AT_H2 - rho * rho, 0.0));
  float dmin = AT_HT - h, dmax = rho + AT_HH;
  vec2 x = vec2(clamp((dist - dmin) / (dmax - dmin), 0.0, 1.0), rho / AT_HH);
  vec2 size = vec2(${f(TRANS_W)}, ${f(TRANS_H)});
  return texture2D(uTransLut, (0.5 + x * (size - 1.0)) / size).rgb;
}
vec3 atMultiScatter(float h, float mus) {
  float u = mus < ${f(MS_MU_KNEE)}
    ? max(0.0, (mus - (${f(MS_MU_MIN)})) / ${f(MS_MU_KNEE - MS_MU_MIN)}) * ${f(MS_U_KNEE)}
    : ${f(MS_U_KNEE)} + min(1.0, (mus - ${f(MS_MU_KNEE)}) / ${f(1 - MS_MU_KNEE)}) * ${f(1 - MS_U_KNEE)};
  float v = sqrt(clamp(h / AT_HT, 0.0, 1.0));
  vec2 size = vec2(${f(MS_W)}, ${f(MS_H)});
  return texture2D(uMsLut, (0.5 + vec2(u, v) * (size - 1.0)) / size).rgb;
}
`;

/**
 * Fragment shader of the sky-view LUT pass (a full-screen triangle; see lut.js).
 * Atlas of 6 tiles, each uLutSize texels:  [sun Rayleigh | sun Mie | sun multiple | moon Rayleigh | moon Mie | moon multiple]
 *   u: azimuth relative to the light source, 0..PI               (texel centres at i/(W-1)*PI)
 *   v: sqrt(angle above the true horizon / zenith angle of the horizon)   (dense near the horizon)
 * Rayleigh and Mie tiles hold in-scatter WITHOUT their phase functions (applied per pixel by GLSL_SKY).
 */
export const LUT_FRAG = /* glsl */`
#include <common>
${GLSL_ATMOS}
uniform vec2 uLutSize;       // one tile (W, H)
uniform float uCamH;         // observer altitude (km)
uniform float uHorizon;      // zenith angle of the horizon (rad)
uniform vec4 uSunLut;        // xyz: scale applied to the sun tiles (irradiance x exposure), w: sin(sun elevation)
uniform vec4 uMoonLut;       // same for the moon; xyz = 0 skips the tiles
uniform vec2 uMsGain;        // extra gain of the multiple-scattering tiles (x: sun, y: moon)
#define STEPS ${SKY_STEPS}
void main() {
  vec2 fc = gl_FragCoord.xy;
  float tile = floor(fc.x / uLutSize.x);
  float tx = fc.x - tile * uLutSize.x;
  bool moon = tile > 2.5;
  float comp = tile - (moon ? 3.0 : 0.0);
  vec4 src = moon ? uMoonLut : uSunLut;
  if (dot(src.xyz, vec3(1.0)) <= 0.0) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }
  // view direction of this texel
  float phi = (tx - 0.5) / (uLutSize.x - 1.0) * PI;
  float sv = fc.y / uLutSize.y;
  float theta = uHorizon * (1.0 - sv * sv);
  float mu = cos(theta), sn = sin(theta);
  vec3 d = vec3(sn * cos(phi), mu, sn * sin(phi));
  vec3 s = vec3(sqrt(max(1.0 - src.w * src.w, 0.0)), src.w, 0.0);
  float h0 = clamp(uCamH, 0.0005, AT_HT * 0.98);
  float r0 = AT_RG + h0, q0 = h0 * (2.0 * AT_RG + h0);
  float tmax = -r0 * mu + sqrt(max(r0 * r0 * mu * mu + (AT_HT - h0) * (AT_RT + r0), 0.0));
  float ds = dot(d, s);
  vec3 acc = vec3(0.0), Tv = vec3(1.0);
  for (int k = 0; k < STEPS; k++) {
    float a0 = float(k) / float(STEPS), a1 = float(k + 1) / float(STEPS), am = (float(k) + 0.5) / float(STEPS);
    float t = tmax * am * am, dt = tmax * (a1 * a1 - a0 * a0);
    float q = max(q0 + 2.0 * r0 * mu * t + t * t, 0.0);
    float r = sqrt(AT_RG * AT_RG + q), h = q / (r + AT_RG);
    float dR = exp(-h / ${f(A.HR)}), dM = exp(-h / ${f(A.HM)}), dO = max(0.0, 1.0 - abs(h - ${f(A.ozoneCenter)}) / ${f(A.ozoneHalfWidth)});
    float mus = (r0 * s.y + t * ds) / r;
    vec3 sR = AT_BETA_R * dR, sM = AT_BETA_MS * dM;
    vec3 se = sR + AT_BETA_ME * dM + AT_BETA_O * dO;
    vec3 st = exp(-se * dt);
    vec3 w = Tv * (1.0 - st) / max(se, vec3(1e-9));
    if (comp < 0.5) acc += w * sR * atTransmittance(h, mus);
    else if (comp < 1.5) acc += w * sM * atTransmittance(h, mus);
    else acc += w * (sR + sM) * atMultiScatter(h, mus);
    Tv *= st;
  }
  if (comp > 1.5) acc *= moon ? uMsGain.y : uMsGain.x;
  gl_FragColor = vec4(acc * src.xyz, dot(Tv, vec3(0.3333)));
}
`;
