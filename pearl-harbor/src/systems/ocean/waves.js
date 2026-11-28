// Deterministic Gerstner wave field: the single definition shared by JS (heightAt / normalAt) and GLSL.
//
//   phase_i(x, z, t) = k_i * (d_i . (x, z)) - omega_i * t + phi_i          (GLOBAL metres, visual time)
//   P(x0, z0)        = (x0, 0, z0) + sum_i A_i * ( -Q d_i.x sin(phase), cos(phase), -Q d_i.z sin(phase) )
//   A_i              = amp_i * dot(mix_i, S(x, z))                          S = local sea-state vector
//
// The GPU never sees global coordinates: every frame the CPU folds k.d.anchor - omega t + phi into one
// phase per wave in double precision, so the field is continuous in global space at any distance from
// the origin (430 km at the launch point) without float32 jitter.
import { rng } from '../../core/math.js';
import { DEG } from '../../core/geo.js';
import { G, WAVES, N_SWELL, CHOPPINESS, SEA, GROUPS } from './config.js';

const TAU = Math.PI * 2;

// value noise in [-1, 1] on an integer-hashed lattice: bit-identical lattice values in JS and GLSL (phOcVN)
function hash2(x, y) {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 8) / 16777216;
}
export function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let fx = x - xi, fy = y - yi;
  fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
  const a = hash2(xi, yi), b = hash2(xi + 1, yi), c = hash2(xi, yi + 1), d = hash2(xi + 1, yi + 1);
  return (a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy) * 2 - 1;
}

export class WaveField {
  constructor() {
    this.n = WAVES.length;
    const n = this.n;
    this.k = new Float64Array(n);      // wavenumber rad/m
    this.omega = new Float64Array(n);
    this.amp = new Float64Array(n);
    this.phi = new Float64Array(n);
    this.dx = new Float64Array(n);     // unit travel direction (toward)
    this.dz = new Float64Array(n);
    this.lambda = new Float64Array(n);
    this.mix = WAVES.map((w) => w.mix);
    this.env = new Float64Array(n * 3);    // envelope weights on the three group noises (C, A, B)
    this.warp = new Float64Array(n * 3);   // phase warps (rad)
    const r = rng('ph-ocean-waves-v2');
    for (let i = 0; i < n; i++) {
      const w = WAVES[i];
      this.lambda[i] = w.lambda;
      this.k[i] = TAU / w.lambda;
      this.omega[i] = Math.sqrt(G * this.k[i]);   // deep-water dispersion
      this.amp[i] = w.amp;
      this.phi[i] = r() * TAU;
      const sgn = () => (r() < 0.5 ? -1 : 1) * (0.55 + 0.45 * r());
      // own-scale noise at full weight, the next larger one at reduced weight
      const own = i < N_SWELL ? 2 : w.lambda < GROUPS.shortBelow ? 0 : 1;
      this.env[i * 3 + own] = GROUPS.amp[own] * sgn();
      this.warp[i * 3 + own] = GROUPS.warp[own] * sgn();
      if (own < 2) { this.env[i * 3 + own + 1] = 0.5 * GROUPS.amp[own + 1] * sgn(); this.warp[i * 3 + own + 1] = 0.6 * GROUPS.warp[own + 1] * sgn(); }
    }
    this.uGroupPos = new Float32Array(6);       // noise-space position of the anchor for the three group noises
    this.uGroupScale = new Float32Array(GROUPS.scale.map((v) => 1 / v));
    this.gdx = [0, 0, 0]; this.gdz = [1, 1, 1];  // drift directions
    this.uWaveN = new Float32Array(n * 4);      // xyz = envelope weights, w = cos(omega * lag1)
    this.uWaveP = new Float32Array(n * 4);      // xyz = phase warps,      w = sin(omega * lag1)
    this.uWaveL = new Float32Array(n * 4);      // xy = cos/sin(omega * lag2)
    for (let i = 0; i < n; i++) {
      for (let c = 0; c < 3; c++) { this.uWaveN[i * 4 + c] = this.env[i * 3 + c]; this.uWaveP[i * 4 + c] = this.warp[i * 3 + c]; }
      this.uWaveN[i * 4 + 3] = Math.cos(this.omega[i] * GROUPS.foamLag[0]); this.uWaveP[i * 4 + 3] = Math.sin(this.omega[i] * GROUPS.foamLag[0]);
      this.uWaveL[i * 4] = Math.cos(this.omega[i] * GROUPS.foamLag[1]); this.uWaveL[i * 4 + 1] = Math.sin(this.omega[i] * GROUPS.foamLag[1]);
    }
    // GPU packing
    this.uWaveA = new Float32Array(n * 4);   // k*dx, k*dz, phase(anchor, time), amp
    this.uWaveB = new Float32Array(n * 4);   // Q*dx, Q*dz, lambda, omega
    this.uWaveM = new Float32Array(n * 4);   // sea-state mix
    this.uVarTail = new Float32Array(n * 4); // suffix sums of 0.5 (k a)^2 per sea-state component (waves i..n-1)
    this.windDeg = null;
    this.setWindToward(225);
  }

  /** Set the direction the wind blows TOWARD (deg true).  The swell direction is fixed (config). */
  setWindToward(deg) {
    if (deg === this.windDeg) return false;
    this.windDeg = deg;
    const swellToward = SEA.swellFromDeg + 180;
    const n = this.n;
    this.gdx[0] = this.gdx[1] = Math.sin(deg * DEG); this.gdz[0] = this.gdz[1] = -Math.cos(deg * DEG);
    this.gdx[2] = Math.sin(swellToward * DEG); this.gdz[2] = -Math.cos(swellToward * DEG);
    for (let i = 0; i < n; i++) {
      const base = i < N_SWELL ? swellToward : deg;
      const a = (base + WAVES[i].dir) * DEG;
      this.dx[i] = Math.sin(a);
      this.dz[i] = -Math.cos(a);
      const o = i * 4;
      this.uWaveA[o] = this.k[i] * this.dx[i];
      this.uWaveA[o + 1] = this.k[i] * this.dz[i];
      this.uWaveA[o + 3] = this.amp[i];
      this.uWaveB[o] = CHOPPINESS * this.dx[i];
      this.uWaveB[o + 1] = CHOPPINESS * this.dz[i];
      this.uWaveB[o + 2] = this.lambda[i];
      this.uWaveB[o + 3] = this.omega[i];
      for (let c = 0; c < 4; c++) this.uWaveM[o + c] = this.mix[i][c];
    }
    // suffix variance sums: var_c[i] = sum_{j >= i} 0.5 (k_j a_j)^2 mix_j[c]^2  (cross terms of blended waves ignored)
    const acc = [0, 0, 0, 0];
    for (let i = n - 1; i >= 0; i--) {
      const ka = this.k[i] * this.amp[i];
      for (let c = 0; c < 4; c++) { acc[c] += 0.5 * ka * ka * this.mix[i][c] * this.mix[i][c]; this.uVarTail[i * 4 + c] = acc[c]; }
    }
    return true;
  }

  /** The three group-noise values at global (x, z), visual time t.  Mirrors phOcGroups(). */
  groups(x, z, t, out) {
    for (let c = 0; c < 3; c++) {
      const s = GROUPS.scale[c], v = GROUPS.speed[c] * t;
      out[c] = vnoise((x - this.gdx[c] * v) / s + c * 57.3, (z - this.gdz[c] * v) / s + c * 11.9);
    }
    return out;
  }

  /** Fold anchor position and time into the per-wave phases (double precision). */
  updatePhases(anchorX, anchorZ, t) {
    for (let c = 0; c < 3; c++) {
      const s = GROUPS.scale[c], v = GROUPS.speed[c] * t;
      this.uGroupPos[c * 2] = (anchorX - this.gdx[c] * v) / s + c * 57.3;
      this.uGroupPos[c * 2 + 1] = (anchorZ - this.gdz[c] * v) / s + c * 11.9;
    }
    for (let i = 0; i < this.n; i++) {
      let p = this.k[i] * (this.dx[i] * anchorX + this.dz[i] * anchorZ) - this.omega[i] * t + this.phi[i];
      p -= Math.floor(p / TAU) * TAU;
      this.uWaveA[i * 4 + 2] = p;
    }
  }

  /**
   * Displacement of the grid point (x, z) at visual time t for sea state S[4].
   * out = [dx, height, dz, slopeX, slopeZ, jacobian] (slope = -d(height)/dx of the undisplaced parametrisation).
   */
  eval(x, z, t, S, out) {
    let ox = 0, oy = 0, oz = 0, sx = 0, sz = 0, j = 0;
    const gr = this.groups(x, z, t, _gr), g0 = gr[0], g1 = gr[1], g2 = gr[2], E = this.env, Wp = this.warp;
    for (let i = 0; i < this.n; i++) {
      const m = this.mix[i], i3 = i * 3;
      const a = this.amp[i] * (m[0] * S[0] + m[1] * S[1] + m[2] * S[2] + m[3] * S[3]) * Math.max(0.2, 1 + E[i3] * g0 + E[i3 + 1] * g1 + E[i3 + 2] * g2);
      if (a < 1e-5) continue;
      const k = this.k[i], dx = this.dx[i], dz = this.dz[i];
      const ph = k * (dx * x + dz * z) - this.omega[i] * t + this.phi[i] + Wp[i3] * g0 + Wp[i3 + 1] * g1 + Wp[i3 + 2] * g2;
      const s = Math.sin(ph), c = Math.cos(ph);
      oy += a * c;
      ox -= CHOPPINESS * dx * a * s;
      oz -= CHOPPINESS * dz * a * s;
      sx += k * dx * a * s;
      sz += k * dz * a * s;
      j += CHOPPINESS * k * a * c;
    }
    out[0] = ox; out[1] = oy; out[2] = oz; out[3] = sx; out[4] = sz; out[5] = j;
    return out;
  }

  /** Significant wave height (m) for a sea-state vector. */
  significantHeight(S) {
    let v = 0;
    for (let i = 0; i < this.n; i++) {
      const m = this.mix[i];
      const a = this.amp[i] * (m[0] * S[0] + m[1] * S[1] + m[2] * S[2] + m[3] * S[3]);
      v += 0.5 * a * a;
    }
    return 4 * Math.sqrt(v);
  }
}

const _gr = [0, 0, 0];

/**
 * Sea-state vector from exposure.  MUST mirror phOcSea() in shaders.js.
 *   e, s : wind / swell exposure 0..1     z : global z (m)     depth : water depth (m, <= 0 on land)
 */
export function seaVector(e, s, z, depth, out) {
  const n = smooth(SEA.northZ0, SEA.northZ1, z);
  const shoal = smooth(0, 1, depth / (1.0 + 5.0 * Math.max(e, s)));
  const wn = 1 + (SEA.windNorth - 1) * n;
  out[0] = s * (SEA.swellOahu + (1 - SEA.swellOahu) * n) * shoal;
  out[1] = e * e * e * wn * shoal;
  out[2] = e * Math.sqrt(e) * wn * shoal;
  out[3] = Math.pow(e, 1.15) * (1 + (SEA.chopNorth - 1) * n) * shoal;
  return out;
}
function smooth(a, b, x) { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); }
