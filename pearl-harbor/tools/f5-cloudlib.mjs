// Node stand-in of the clouds system's camera queries (renderer-free): insideAt / baseAt / topAt / coverAt
// exactly as src/systems/sky/clouds.js answers them in the browser (the same weather map, cumulus field, wind
// and lean of the tops), without textures or shaders.
//
//   import { makeNodeClouds } from './f5-cloudlib.mjs';
//   const clouds = await makeNodeClouds(app);          // app from createNodeApp() / createFilmApp()
//   clouds.insideAt([x, y, z], t)                      // 0 clear .. 1 solid
//   clouds.cloudAlong(a, b, t, { step })               // metres of cloud (density x length) on the segment a -> b
import * as THREE from 'three';
import * as geo from '../src/core/geo.js';
import clouds, { CLOUDS, readWindAloft } from '../src/systems/sky/clouds.js';
import { buildWeather, WEATHER } from '../src/systems/sky/clouds_weather.js';
import { buildCumulusField } from '../src/systems/sky/clouds_field.js';

export async function makeNodeClouds(app) {
  let windFromDeg = WEATHER.windFromDeg, windKn = WEATHER.windKn;
  try {
    const d = readWindAloft(await app.loadJSON('research/environment.json'));
    if (d) { windFromDeg = d.fromDeg; windKn = d.kn; }
  } catch (_) { /* built-in wind */ }
  const c = Object.create(clouds);
  c.app = null;
  c.windFromDeg = windFromDeg;
  c.wind = geo.headingToVec(windFromDeg + 180).multiplyScalar(windKn * geo.KT);
  c.weather = buildWeather(app.height, { windFromDeg });
  c.field = buildCumulusField();
  const w = c.wind, wl = Math.hypot(w.x, w.z) || 1;
  c.uniforms = { uShear: { value: new THREE.Vector4(w.x / wl * CLOUDS.shear, w.z / wl * CLOUDS.shear, CLOUDS.erodeHi, CLOUDS.baseRuffle) } };
  const lo = CLOUDS.slabBottom - 50, hi = CLOUDS.slabTop + 50;
  const P = new THREE.Vector3();
  /** Metres of cloud (integral of insideAt) on the segment a -> b at sim time t; only the part inside the slab is sampled. */
  c.cloudAlong = function cloudAlong(a, b, t, { step = 15, maxDist = Infinity } = {}) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, L = Math.hypot(dx, dy, dz);
    if (!(L > 0)) return { metres: 0, first: -1, at: null };
    let s0 = 0, s1 = Math.min(L, maxDist);
    if (Math.abs(dy) < 1e-6) { if (a.y < lo || a.y > hi) return { metres: 0, first: -1, at: null }; }
    else {
      const ta = (lo - a.y) / dy * L, tb = (hi - a.y) / dy * L;
      s0 = Math.max(s0, Math.min(ta, tb)); s1 = Math.min(s1, Math.max(ta, tb));
    }
    if (s1 <= s0) return { metres: 0, first: -1, at: null };
    const n = Math.max(1, Math.ceil((s1 - s0) / step)), ds = (s1 - s0) / n;
    let m = 0, first = -1, at = null, peak = 0;
    for (let i = 0; i < n; i++) {
      const s = s0 + (i + 0.5) * ds, k = s / L;
      P.set(a.x + dx * k, a.y + dy * k, a.z + dz * k);
      const d = this.insideAt(P, t);
      if (d > 0) { m += d * ds; if (first < 0) first = s; if (d > peak) { peak = d; at = [Math.round(P.x), Math.round(P.y), Math.round(P.z)]; } }
    }
    return { metres: m, first, at };
  };
  return c;
}
