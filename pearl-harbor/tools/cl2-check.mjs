#!/usr/bin/env node
// Cloud round-2 check: the cumulus field (sizes of the clouds, equalisation, tiling), its textures (far-field
// opacity, cloud-shadow optical depth and their mips), the keep-clear areas of the weather map and the camera API.
//   node --import ./tools/node-three.mjs tools/cl2-check.mjs [--quick]
import { buildCumulusField, buildFieldTextures, FIELD, columnTau } from '../src/systems/sky/clouds_field.js';
import { buildWeather, KEEP_CLEAR, shadowPoint, WEATHER } from '../src/systems/sky/clouds_weather.js';
import { createNodeApp } from './node-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';

let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log(`  FAIL  ${msg}`); } else console.log(`  ok    ${msg}`); };

// ---- the field ---------------------------------------------------------------------------------------
let t0 = performance.now();
const n = FIELD.size, field = buildCumulusField();
const ms = performance.now() - t0;
console.log(`CUMULUS FIELD  ${n} x ${n} over ${FIELD.tile / 1000} km (${(FIELD.tile / n).toFixed(1)} m texels) in ${ms.toFixed(0)} ms: ${field.stats.parents} parent clouds, ${field.stats.turrets} turrets`);
ok(ms < 2500, `built in ${ms.toFixed(0)} ms`);
for (const c of [0.1, 0.25, 0.5, 0.7, 0.8]) {
  let k = 0; for (let i = 0; i < field.length; i++) if (field[i] / 255 > 1 - c) k++;
  ok(Math.abs(k / field.length - c) < 0.02, `cover ${c}: ${(k / field.length).toFixed(3)} of the base area is cloud`);
}
let seam = 0, inner = 0;
for (let j = 0; j < n; j++) { seam += Math.abs(field[j * n] - field[j * n + n - 1]); inner += Math.abs(field[j * n + 300] - field[j * n + 301]); }
ok(seam < 3 * inner + 2 * n, `tiles horizontally (seam step ${(seam / n).toFixed(2)} vs interior ${(inner / n).toFixed(2)})`);

// sizes of the separate clouds at the base: connected components above the threshold
function clouds(c) {
  const thr = 255 * (1 - c), lab = new Int32Array(n * n).fill(-1), sizes = [];
  const stack = [];
  for (let s = 0; s < n * n; s++) {
    if (lab[s] >= 0 || field[s] <= thr) continue;
    let area = 0; const id = sizes.length; stack.push(s); lab[s] = id;
    while (stack.length) {
      const p = stack.pop(); area++;
      const i = p % n, j = (p - i) / n;
      for (const q of [j * n + (i + 1) % n, j * n + (i + n - 1) % n, ((j + 1) % n) * n + i, ((j + n - 1) % n) * n + i]) {
        if (lab[q] < 0 && field[q] > thr) { lab[q] = id; stack.push(q); }
      }
    }
    sizes.push(area);
  }
  const px2 = (FIELD.tile / n) ** 2;
  const d = sizes.map((a) => 2 * Math.sqrt(a * px2 / Math.PI)).filter((x) => x > 60).sort((a, b) => a - b);
  const q = (f) => d[Math.min(d.length - 1, Math.floor(f * d.length))];
  const big = d.filter((x) => x > 1500).length, areaBig = d.filter((x) => x > 2500).reduce((s, x) => s + Math.PI * x * x / 4, 0) / (FIELD.tile ** 2);
  return { count: d.length, perKm2: d.length / (FIELD.tile / 1000) ** 2, p10: q(0.1), p50: q(0.5), p90: q(0.9), max: d[d.length - 1], big, areaBig };
}
console.log('  separate clouds at the base (equivalent diameter, m)');
for (const c of [0.2, 0.25, 0.3, 0.5, 0.7]) {
  const s = clouds(c);
  console.log(`    cover ${c.toFixed(2)}: ${s.count} clouds (${s.perKm2.toFixed(2)} per km2), diameters p10 ${s.p10.toFixed(0)} / median ${s.p50.toFixed(0)} / p90 ${s.p90.toFixed(0)} / max ${s.max.toFixed(0)}, ${s.big} over 1.5 km, ${(s.areaBig * 100).toFixed(1)} % of the area in clouds over 2.5 km`);
  if (c === 0.25) {
    ok(s.p50 >= 120 && s.p50 <= 800, `cover 0.25: median cloud ${s.p50.toFixed(0)} m (120-800; the small ones are fractus)`);
    ok(s.p90 <= 1700, `cover 0.25: 90 % of the clouds are under ${s.p90.toFixed(0)} m (<= 1700)`);
    ok(s.perKm2 > 0.8, `cover 0.25: ${s.perKm2.toFixed(2)} separate clouds per km2 (many small puffs)`);
  }
}

// ---- textures ----------------------------------------------------------------------------------------
const law = { sigma: 0.013, edge: 13, tauMax: 6, depth: (c) => 1800 + 300 * Math.min(Math.max((c - 0.3) / 0.3, 0), 1) - 1070 };
t0 = performance.now();
const tex = buildFieldTextures(field, n, law);
console.log(`\nTEXTURES built in ${(performance.now() - t0).toFixed(0)} ms: field ${tex.fieldMips.length} mips, cover / shadow ${tex.m}^2 x ${tex.coverMips.length} mips`);
const m = tex.m;
for (let k = 0; k < 4; k++) {
  const c = 0.2 * (k + 1);
  let shaded = 0, op = 0;
  for (let i = 0; i < m * m; i++) { if (tex.tau[i * 4 + k] > 1) shaded++; op += tex.coverMips[0].data[i * 4 + k] / 255; }
  const top = tex.coverMips[tex.coverMips.length - 1].data[k] / 255, sh = tex.shadowMips[tex.shadowMips.length - 1].data[k] / 255 * law.tauMax;
  console.log(`    cover ${c.toFixed(1)}: optical depth > 1 on ${(shaded / (m * m)).toFixed(3)}, mean opacity ${(op / (m * m)).toFixed(3)}, 1x1 mip opacity ${top.toFixed(3)}, 1x1 mip effective tau ${sh.toFixed(3)} -> sun ${(Math.exp(-sh) * 100).toFixed(0)} %`);
  ok(Math.abs(shaded / (m * m) - c) < 0.1, `cover ${c.toFixed(1)}: the shadow mask darkens about that fraction of the ground under a high sun`);
  ok(Math.abs(Math.exp(-sh) - (1 - top)) < 0.03, `cover ${c.toFixed(1)}: far mips keep the mean sunlit fraction (shadow ${(1 - Math.exp(-sh)).toFixed(3)} vs opacity ${top.toFixed(3)})`);
}
let gOk = true;
for (let l = 1; l < tex.fieldMips.length; l++) {
  const a = tex.fieldMips[l - 1], b = tex.fieldMips[l];
  for (let j = 0; j < b.width && gOk; j++) for (let i = 0; i < b.width; i++) {
    const g = b.data[(j * b.width + i) * 2 + 1];
    if (a.data[((2 * j) * a.width + 2 * i) * 2 + 1] > g) { gOk = false; break; }
  }
}
ok(gOk, 'field G mips are conservative maxima');
console.log(`  thin edge: column tau at n = 0.77, cover 0.25 -> ${columnTau(0.77, 0.25, 730, 0.013, 13).toFixed(2)}; core n = 0.95 -> ${columnTau(0.95, 0.25, 730, 0.013, 13).toFixed(2)}`);

// ---- keep-clear areas: the film's ground scenes are mostly sunlit -------------------------------------------
const app = await createNodeApp();
const wx = buildWeather(app.height);
const grow = (t) => WEATHER.growMax * Math.min(Math.max((t - T(WEATHER.growStart)) / (T(WEATHER.growEnd) - T(WEATHER.growStart)), 0), 1);
console.log('\nKEEP-CLEAR  cover where the sun ray from the site crosses the layer (= share of the time the site is in cloud shadow)');
for (const k of KEEP_CLEAR) {
  if (k.points) {
    const cs = k.points.map((q) => wx.sample(q[0], q[1]).cover);
    console.log(`  ${k.id.padEnd(16)} camera path cover ${cs.map((c) => c.toFixed(2)).join(' ')}`);
    ok(Math.max(...cs) <= 0.15, `${k.id}: the film camera's path is in a break of the cloud (cover <= 0.15)`);
    continue;
  }
  const row = [];
  let worst = 0;
  for (let t = T(k.from); t <= T(k.to) + 1; t += 600) {
    const q = shadowPoint(k.at[0], k.at[1], k.ground, t);
    if (!q) { row.push(`${fmtClock(t).slice(0, 5)} low sun`); continue; }
    const c = wx.sample(q[0], q[1], grow(t)).cover;
    worst = Math.max(worst, c);
    row.push(`${fmtClock(t).slice(0, 5)} ${c.toFixed(2)}`);
  }
  console.log(`  ${k.id.padEnd(16)} ${row.join('  ')}`);
  ok(worst <= (T(k.from) > T(WEATHER.growStart) ? 0.25 : 0.18), `${k.id}: in cloud shadow at most ${(worst * 100).toFixed(0)} % of the time`);
}

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall cloud round-2 checks passed');
process.exit(failures ? 1 : 0);
