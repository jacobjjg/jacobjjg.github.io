#!/usr/bin/env node
// Cloud field check: the weather map against research/environment.json, the noise volumes, the stateless drift.
//   node --import ./tools/node-three.mjs tools/cld-check.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { buildWeather, WEATHER, REGIONS, cloudTop, grownCover } from '../src/systems/sky/clouds_weather.js';
import { buildBaseNoise, buildDetailNoise } from '../src/systems/sky/clouds_noise.js';
import { readWindAloft, buildShadowTile, CLOUDS } from '../src/systems/sky/clouds.js';
import { T } from '../src/core/timeutil.js';

const app = await createNodeApp();
let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log(`  FAIL  ${msg}`); } else console.log(`  ok    ${msg}`); };
const pad = (s, w) => String(s).padEnd(w);

// ---- wind ------------------------------------------------------------------------------------------
const dossier = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/environment.json'), 'utf8'));
const wind = readWindAloft(dossier);
console.log('WIND ALOFT (drift of the layer)');
console.log(`  from ${wind.fromDeg.toFixed(1)} deg at ${wind.kn.toFixed(1)} kn  ->  ${(wind.kn * 0.514444 * 600 / 1000).toFixed(2)} km in 10 minutes`);
ok(wind.fromDeg > 30 && wind.fromDeg < 60 && wind.kn >= 10 && wind.kn <= 20, 'layer drifts with a north-easterly trade wind of 10-20 kn');

// ---- weather map -----------------------------------------------------------------------------------
let t0 = Date.now();
const wx = buildWeather(app.height, { windFromDeg: wind.fromDeg });
console.log(`\nWEATHER MAP  ${wx.size} x ${wx.size} texels, ${WEATHER.span / wx.size} m each, built in ${Date.now() - t0} ms${app.height.synthetic ? '  (SYNTHETIC TERRAIN!)' : ''}`);
console.log('  area                      modelled cover  dossier  base m (dossier)  top m (dossier)   basis');
const mean = (r) => {
  let c = 0, b = 0, n = 0;
  for (let dz = -r.r; dz <= r.r; dz += 500) for (let dx = -r.r; dx <= r.r; dx += 500) {
    if (dx * dx + dz * dz > r.r * r.r) continue;
    const s = wx.sample(r.at[0] + dx, r.at[1] + dz);
    c += s.cover; b += s.baseM; n++;
  }
  return { cover: c / n, baseM: b / n };
};
for (const r of REGIONS) {
  const m = mean(r), top = cloudTop(m.cover);
  console.log(`  ${pad(r.id, 26)}${m.cover.toFixed(2).padStart(8)}       ${r.cover.toFixed(2)}     ${m.baseM.toFixed(0).padStart(5)} (${r.baseM})      ${top.toFixed(0).padStart(5)} (${r.topM})     ${r.basis}`);
  ok(Math.abs(m.cover - r.cover) <= r.tol, `${r.id}: cover ${m.cover.toFixed(2)} within ${r.tol} of ${r.cover}`);
  ok(Math.abs(m.baseM - r.baseM) <= 130, `${r.id}: base ${m.baseM.toFixed(0)} m within 130 m of ${r.baseM}`);
  ok(Math.abs(top - r.topM) <= 250, `${r.id}: top ${top.toFixed(0)} m within 250 m of ${r.topM}`);
}
// the dossier's ordering: mountains > windward coast > plateau > harbor > lee shore
const c = (id) => mean(REGIONS.find((r) => r.id === id)).cover;
ok(c('koolau_range') > c('central_plateau_wheeler') && c('central_plateau_wheeler') >= c('honolulu_hickam'), 'cloud "mostly over the mountains": Koolau > plateau >= lee shore');
ok(c('ocean_north_en_route') > c('north_shore_kahuku') - 0.02, 'the deck north of Oahu is at least as solid as the north shore');
ok(c('kahuku_break') < 0.25, 'a break in the deck over Kahuku Point');
const g = CLOUDS.tiers ? WEATHER.growMax : 0;
const ph = wx.sample(0, 0), ph2 = wx.sample(0, 0, g);
console.log(`  Pearl Harbor 07:55 cover ${ph.cover.toFixed(2)}  ->  second wave (growth ${g}) ${ph2.cover.toFixed(2)}   (dossier 0.25 -> 0.5)`);
// round 2: the dossier's 0.5 for the second wave is low confidence and the film keeps the harbor largely clear (clouds2 brief): 0.33-0.6
  ok(ph2.cover > 0.33 && ph2.cover < 0.6, 'lowland cumulus grows toward the dossier\'s 0.5 over the harbor for the second wave');
ok(Math.abs(grownCover(0.8, g) - 0.8) < 0.02, 'the growth leaves the deck alone');

// rays stop at the terrain: the encoded height must never exceed the real mean (no fat mountains)
let fat = 0, land = 0;
for (let j = 0; j < wx.size; j++) for (let i = 0; i < wx.size; i++) {
  const enc = wx.data[(j * wx.size + i) * 4 + 2] / 255 * WEATHER.terrainScale;
  if (wx.terrain[j * wx.size + i] > 1) land++;
  if (enc > wx.terrain[j * wx.size + i] + 1) fat++;
}
ok(land > 3000 && fat === 0, `terrain channel: ${land} land texels, ${fat} above the real mean height`);

// ---- noise volumes ---------------------------------------------------------------------------------
t0 = Date.now();
const nb = 128, ny = 24, base = buildBaseNoise(nb, ny, CLOUDS.noiseHeight / CLOUDS.tileBase);
const tBase = Date.now() - t0;
t0 = Date.now();
const nd = 64, detail = buildDetailNoise(nd);
console.log(`\nNOISE  shape ${nb}x${nb}x${ny} in ${tBase} ms, erosion ${nd}^3 in ${Date.now() - t0} ms`);
const frac = (thr) => { let n = 0; for (let i = 0; i < base.length; i++) if (base[i] / 255 > thr) n++; return n / base.length; };
console.log('  cover parameter -> fraction of the shape volume above the threshold (equalised: should match)');
for (const cv of [0.2, 0.25, 0.5, 0.7, 0.8]) {
  const fr = frac(1 - cv);
  console.log(`    ${cv.toFixed(2)} -> ${fr.toFixed(3)}`);
  ok(Math.abs(fr - cv) < 0.02, `threshold for cover ${cv} leaves ${fr.toFixed(3)} of the volume`);
}
// seam: the volume must tile in x and z
let seam = 0, inner = 0, cnt = 0;
for (let y = 0; y < ny; y++) for (let z = 0; z < nb; z++) {
  const row = (y * nb + z) * nb;
  seam += Math.abs(base[row] - base[row + nb - 1]); inner += Math.abs(base[row + 40] - base[row + 41]); cnt++;
}
console.log(`  x seam step ${(seam / cnt).toFixed(1)} vs interior step ${(inner / cnt).toFixed(1)} (8-bit units)`);
ok(seam / cnt < 2.5 * inner / cnt + 2, 'shape volume tiles horizontally');
let dm = 0; for (let i = 0; i < detail.length; i++) dm += detail[i];
ok(dm / detail.length > 60 && dm / detail.length < 200, `erosion volume mean ${(dm / detail.length).toFixed(0)} / 255`);

// ---- cloud-shadow mask (core/atmosphere.js hook) ------------------------------------------------------
const mask = buildShadowTile(base, nb, ny);
console.log('\nSHADOW MASK  (fraction of the tile with optical depth > 1 for each cover level)');
for (let k = 0; k < 4; k++) {
  let n = 0;
  for (let i = 0; i < nb * nb; i++) if (mask[i * 4 + k] / 255 * CLOUDS.shadowTauMax > 1) n++;
  const fr = n / (nb * nb), cv = 0.2 * (k + 1);
  console.log(`    cover ${cv.toFixed(1)} -> shadowed ${fr.toFixed(3)}`);
  ok(Math.abs(fr - cv) < 0.08, `shadow mask for cover ${cv.toFixed(1)} darkens ${fr.toFixed(2)} of the ground under a high sun`);
}

// ---- stateless drift -------------------------------------------------------------------------------
const kms = wind.kn * 0.514444;
const d10 = kms * 600, tile = CLOUDS.tileBase;
const off = (t) => { const v = kms * (t - CLOUDS.epoch) / tile; return v - Math.floor(v); };
console.log(`\nDRIFT  ${d10.toFixed(0)} m per 10 minutes; offsets (tiles) at 07:40 / 07:50 / 08:00: ${[T('07:40'), T('07:50'), T('08:00')].map((t) => off(t).toFixed(4)).join(' / ')}`);
ok(off(T('07:55')) === 0 && Math.abs(off(T('08:05')) - d10 / tile) < 1e-9, 'offset is a pure function of sim time');

console.log(failures ? `\n${failures} FAILURE(S)` : '\nall cloud checks passed');
process.exit(failures ? 1 : 0);
