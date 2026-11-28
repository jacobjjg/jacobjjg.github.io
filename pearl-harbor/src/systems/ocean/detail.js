// Detail-normal source: a small tileable wave field that LOOPS in time, baked once at init by inverse FFT
// (deterministic, seeded) into a 2D array texture (one layer per time slice).  The ocean shader samples it
// at four scales ("cascades"); because the spectrum is scale-free (equal slope variance per octave) and the
// time axis of each cascade is stretched by sqrt(scale), every cascade obeys the deep-water dispersion relation.
//
//   R, G : slope d(h)/du, d(h)/dv   (u = downwind)   in units of the RMS slope, range +-DETAIL.slopeRange
//   B    : height (range +-4 RMS)                    A : crest measure (-laplacian, range +-4 RMS)
//
// Also bakes a small tileable foam pattern (lacy cells at two scales + breakup noise).
import * as THREE from 'three';
import { rng } from '../../core/math.js';
import { DETAIL } from './config.js';

// ---- in-place complex radix-2 FFT ------------------------------------------------------------------
function makeFFT(n) {
  const levels = Math.log2(n) | 0;
  const rev = new Uint16Array(n);
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < levels; b++) r |= ((i >> b) & 1) << (levels - 1 - b); rev[i] = r; }
  const cosT = new Float64Array(n / 2), sinT = new Float64Array(n / 2);
  for (let i = 0; i < n / 2; i++) { cosT[i] = Math.cos(2 * Math.PI * i / n); sinT[i] = Math.sin(2 * Math.PI * i / n); }
  // inverse transform (e^{+i...}), unnormalised, on a strided line of the arrays
  return function ifft(re, im, start, stride) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (j > i) {
        const a = start + i * stride, b = start + j * stride;
        let t = re[a]; re[a] = re[b]; re[b] = t;
        t = im[a]; im[a] = im[b]; im[b] = t;
      }
    }
    for (let size = 2; size <= n; size <<= 1) {
      const half = size >> 1, tstep = n / size;
      for (let i = 0; i < n; i += size) {
        for (let j = 0, k = 0; j < half; j++, k += tstep) {
          const a = start + (i + j) * stride, b = start + (i + j + half) * stride;
          const wr = cosT[k], wi = sinT[k];
          const xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr;
          re[b] = re[a] - xr; im[b] = im[a] - xi;
          re[a] += xr; im[a] += xi;
        }
      }
    }
  };
}

/**
 * @returns {{ texture: THREE.DataArrayTexture, size: number, frames: number, heightRms: number }}
 */
export function buildDetailTexture(size, anisotropy = 4) {
  const N = size, T = DETAIL.frames, NN = N * N;
  const r = rng('ph-ocean-detail-v1');
  const ifft = makeFFT(N);

  // ---- spectrum: modes with m > 0 (travelling toward +u), Hermitian partner written at (-m, -n) --------
  const modes = [];
  const half = N / 2;
  const kHighEnd = Math.min(DETAIL.kHighEnd, N / 2.5), kHighStart = Math.min(DETAIL.kHighStart, kHighEnd * 0.7);
  for (let n = -half + 1; n < half; n++) {
    for (let m = 1; m < half; m++) {
      const kappa = Math.hypot(m, n);
      if (kappa < DETAIL.kLow || kappa > kHighEnd) continue;
      const u1 = r(), u2 = r(), u3 = r();
      let lo = (kappa - DETAIL.kLow) / (DETAIL.kLowFull - DETAIL.kLow); lo = lo > 1 ? 1 : lo; lo = lo * lo * (3 - 2 * lo);
      let hi = (kHighEnd - kappa) / (kHighEnd - kHighStart); hi = hi > 1 ? 1 : hi < 0 ? 0 : hi; hi = hi * hi * (3 - 2 * hi);
      const cosT = m / kappa;                              // angle from the wind direction
      const spread = Math.pow(cosT, DETAIL.spreadPower);
      const rayleigh = Math.sqrt(-2 * Math.log(1 - u1 * 0.999999)) * 0.7071;
      const amp = Math.pow(kappa, DETAIL.ampPower) * lo * hi * spread * rayleigh * (0.6 + 0.8 * u3);
      if (amp < 1e-9) continue;
      const q = Math.max(1, Math.round(DETAIL.cyclesBase * Math.sqrt(kappa)));   // whole cycles per loop
      modes.push(m, n, amp, u2 * 2 * Math.PI, q);
    }
  }
  const nModes = modes.length / 5;

  const aRe = new Float64Array(NN), aIm = new Float64Array(NN);   // slope u + i slope v
  const bRe = new Float64Array(NN), bIm = new Float64Array(NN);   // height + i crest
  const idx = (m, n) => ((n + N) % N) * N + ((m + N) % N);
  const TWO_PI = 2 * Math.PI;

  const fill = (frame) => {
    aRe.fill(0); aIm.fill(0); bRe.fill(0); bIm.fill(0);
    for (let i = 0; i < nModes; i++) {
      const m = modes[i * 5], n = modes[i * 5 + 1], amp = modes[i * 5 + 2], phi = modes[i * 5 + 3], q = modes[i * 5 + 4];
      const ph = phi - TWO_PI * q * frame / T;
      // height: h = amp cos(2 pi (m u + n v) + ph)  ->  Hc(m,n) = amp/2 e^{i ph},  Hc(-m,-n) = conj
      const hr = 0.5 * amp * Math.cos(ph), hi = 0.5 * amp * Math.sin(ph);
      const p = idx(m, n), c = idx(-m, -n);
      // slope u spectrum  = i 2pi m Hc ; slope v spectrum = i 2pi n Hc ; crest = (2pi)^2 (m^2+n^2) Hc
      const km = TWO_PI * m, kn = TWO_PI * n, k2 = km * km + kn * kn;
      // field A = Su + i Sv  (both Hermitian):  A(k) = Su(k) + i Sv(k)
      const sur = -km * hi, sui = km * hr;      // i*km*(hr + i hi)
      const svr = -kn * hi, svi = kn * hr;
      aRe[p] += sur - svi; aIm[p] += sui + svr;
      // partner (-m,-n): Su(-k) = conj(Su(k)), Sv(-k) = conj(Sv(k))
      aRe[c] += sur + svi; aIm[c] += -sui + svr;
      // field B = H + i C
      const cr = k2 * hr, ci = k2 * hi;
      bRe[p] += hr - ci; bIm[p] += hi + cr;
      bRe[c] += hr + ci; bIm[c] += -hi + cr;
    }
    for (let row = 0; row < N; row++) { ifft(aRe, aIm, row * N, 1); ifft(bRe, bIm, row * N, 1); }
    for (let col = 0; col < N; col++) { ifft(aRe, aIm, col, N); ifft(bRe, bIm, col, N); }
  };

  // ---- normalisation from frame 0 -----------------------------------------------------------------------
  fill(0);
  let s2 = 0, h2 = 0, c2 = 0;
  for (let i = 0; i < NN; i++) { s2 += aRe[i] * aRe[i] + aIm[i] * aIm[i]; h2 += bRe[i] * bRe[i]; c2 += bIm[i] * bIm[i]; }
  const slopeRms = Math.sqrt(s2 / NN), heightRms = Math.sqrt(h2 / NN), crestRms = Math.sqrt(c2 / NN);
  const kS = 127.5 / (DETAIL.slopeRange * slopeRms), kH = 127.5 / (4 * heightRms), kC = 127.5 / (4 * crestRms);

  const data = new Uint8Array(NN * T * 4);
  const q8 = (v) => (v < 0 ? 0 : v > 255 ? 255 : v + 0.5) | 0;
  for (let f = 0; f < T; f++) {
    if (f > 0) fill(f);
    const o = f * NN * 4;
    for (let i = 0; i < NN; i++) {
      data[o + i * 4] = q8(127.5 + aRe[i] * kS);
      data[o + i * 4 + 1] = q8(127.5 + aIm[i] * kS);
      data[o + i * 4 + 2] = q8(127.5 + bRe[i] * kH);
      data[o + i * 4 + 3] = q8(127.5 + bIm[i] * kC);
    }
  }

  const texture = new THREE.DataArrayTexture(data, N, N, T);
  texture.format = THREE.RGBAFormat;
  texture.type = THREE.UnsignedByteType;
  texture.colorSpace = THREE.NoColorSpace;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = anisotropy;
  texture.unpackAlignment = 1;
  texture.needsUpdate = true;
  // heightRms relative to the RMS slope, per unit patch length: h_phys = size * sigma * (heightRms / slopeRms) * 4 * (B - 0.5) * 2
  return { texture, size: N, frames: T, kHigh: kHighEnd, heightPerSlope: heightRms / slopeRms };
}

// ---- foam pattern -------------------------------------------------------------------------------------
function worleyTile(n, cells, seed) {
  // tileable F1/F2 cellular distances
  const r = rng(seed);
  const px = new Float32Array(cells * cells), py = new Float32Array(cells * cells);
  for (let i = 0; i < cells * cells; i++) { px[i] = r(); py[i] = r(); }
  const f1 = new Float32Array(n * n), f2 = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const u = (x + 0.5) / n * cells, v = (y + 0.5) / n * cells;
    const cu = Math.floor(u), cv = Math.floor(v);
    let a = 9, b = 9;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = cu + di, cj = cv + dj;
      const k = (((cj % cells) + cells) % cells) * cells + (((ci % cells) + cells) % cells);
      const dx = ci + px[k] - u, dy = cj + py[k] - v;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < a) { b = a; a = d; } else if (d < b) b = d;
    }
    f1[y * n + x] = a; f2[y * n + x] = b;
  }
  return { f1, f2 };
}

export function buildFoamTexture(n = 256, anisotropy = 4) {
  const A = worleyTile(n, 9, 'ph-ocean-foam-a'), B = worleyTile(n, 23, 'ph-ocean-foam-b'), C = worleyTile(n, 5, 'ph-ocean-foam-c');
  const data = new Uint8Array(n * n * 4);
  const ss = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };
  for (let i = 0; i < n * n; i++) {
    // lacy webs: bright along cell borders (F2 - F1 small)
    const webA = 1 - ss(0.02, 0.28, A.f2[i] - A.f1[i]);
    const webB = 1 - ss(0.02, 0.30, B.f2[i] - B.f1[i]);
    const blobs = ss(0.15, 0.75, C.f1[i]);                // soft patches for breakup
    data[i * 4] = Math.round(255 * webA);
    data[i * 4 + 1] = Math.round(255 * webB);
    data[i * 4 + 2] = Math.round(255 * blobs);
    data[i * 4 + 3] = Math.round(255 * Math.max(webA * 0.7, webB * 0.5 + 0.5 * blobs * webA));
  }
  const tex = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}
