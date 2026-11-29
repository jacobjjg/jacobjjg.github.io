#!/usr/bin/env node
// lit-irr - the ambient light every built-in material receives, by surface orientation (renderer-free).
//   node --import ./tools/node-three.mjs tools/lit-irr.mjs [--times 07:55,06:27,17:10] [--alt 30]
// Integrates what the sky system's environment cube holds (sky radiance via SkyState.sample, + the cloud light with its
// horizon weighting, + the lit surroundings below the horizon) against a cosine lobe, the way the cube's roughest level
// (= the diffuse irradiance built-in materials read) is made.  Prints, per normal, the irradiance relative to the key
// light's normal irradiance and its blue / red ratio - the numbers behind "shadows are navy" and "undersides are black".
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const geo = await imp('src/core/geo.js');
const { T } = await imp('src/core/timeutil.js');
const { SkyState, LOOK } = await imp('src/systems/sky/skyenv.js');
const times = opt('times', '03:45,05:58,06:27,07:02,07:55,10:40,17:10').split(',');
const alt = +opt('alt', 30);
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const st = new SkyState();
const ll = { lat: 21.365, lon: -157.96 };
const N = 48, M = 96;                    // quadrature over the sphere (elevation x azimuth)
const f = (x, n = 3) => (+x).toPrecision(n).padStart(7);
console.log('normal: up | down | side facing the key | side away from the key | side 90 deg   (E / key normal irradiance, B/R)');
for (const ts of times) {
  const t = T(ts);
  const s = geo.sunPosition(t, ll.lat, ll.lon), m = geo.moonPosition(t, ll.lat, ll.lon);
  st.update(Math.sin(s.elevation * geo.DEG), Math.sin(m.elevation * geo.DEG), m.illumination, alt);
  const dir = (az, el) => ({ x: Math.cos(el) * Math.sin(az), y: Math.sin(el), z: -Math.cos(el) * Math.cos(az) });
  const sunDir = dir(s.azimuth * geo.DEG, s.elevation * geo.DEG), moonDir = dir(m.azimuth * geo.DEG, m.elevation * geo.DEG);
  const moonKey = lum(st.moonColor) > lum(st.sunColor);
  const key = moonKey ? st.moonColor : st.sunColor, kd = moonKey ? moonDir : sunDir;
  const kh = Math.hypot(kd.x, kd.z) || 1;
  const normals = {
    up: [0, 1, 0], down: [0, -1, 0], toward: [kd.x / kh, 0, kd.z / kh], away: [-kd.x / kh, 0, -kd.z / kh], side: [-kd.z / kh, 0, kd.x / kh],
  };
  const E = {}; for (const k in normals) E[k] = [0, 0, 0];
  const out = [0, 0, 0];
  const gnd = st.ambientGround.map((x) => x / Math.PI);
  for (let i = 0; i < N; i++) {
    const y = -1 + 2 * (i + 0.5) / N, r = Math.sqrt(1 - y * y);
    for (let j = 0; j < M; j++) {
      const ph = 2 * Math.PI * (j + 0.5) / M, d = [r * Math.cos(ph), y, r * Math.sin(ph)];
      let L;
      if (y > 0) {
        st.sample(d[0], d[1], d[2], sunDir, moonDir, out);
        const h = 1 - y, w = 0.35 + 0.65 * h * h;
        L = [0, 1, 2].map((c) => out[c] + st.cloudLight[c] / 1.44 * w);
      } else {
        const dist = Math.max(alt, 30) / Math.max(-y, 2e-3), fa = 1 - Math.exp(-st.fogDensity * dist);
        st.sample(d[0], Math.max(d[1], -0.001), d[2], sunDir, moonDir, out);
        L = [0, 1, 2].map((c) => gnd[c] + (out[c] - gnd[c]) * fa);
      }
      const dw = 4 * Math.PI / (N * M);
      for (const k in normals) {
        const n = normals[k], c = Math.max(0, n[0] * d[0] + n[1] * d[1] + n[2] * d[2]);
        if (c > 0) for (let q = 0; q < 3; q++) E[k][q] += L[q] * c * dw;
      }
    }
  }
  const kl = Math.max(lum(key), 1e-12);
  const cells = Object.keys(normals).map((k) => `${k} ${f(lum(E[k]) / kl)} ${f(E[k][2] / Math.max(E[k][0], 1e-12), 2)}`);
  console.log(`${ts.padEnd(9)} sunEl ${f(s.elevation)} key ${moonKey ? 'moon' : 'sun '} | ${cells.join(' | ')} | hemi-up ${f(lum(st.ambientSky) / kl)}`);
}
