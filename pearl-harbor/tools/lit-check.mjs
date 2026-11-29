#!/usr/bin/env node
// lit-check - the sky's lighting numbers at the film's key times (renderer-free; SkyState is a pure function).
//   node --import ./tools/node-three.mjs tools/lit-check.mjs [--root DIR] [--times 07:55,06:27,...]
// Prints, per time: sun / moon elevation, key light, pre-exposure, env.exposure, shadow lift, the diffuse light on a horizontal
// surface relative to the key light's normal irradiance (ambient ratio) and its blue / red ratio, ground bounce, and where
// an 18 % card lands on the display (facing the key light / lit by the sky only) through the film's tone curve.
// Asserts the round-2 targets: day ambient ratio 0.18-0.32 with B/R <= 1.7, night card readable, nothing NaN.
import path from 'node:path';
import { pathToFileURL, fileURLToPath } from 'node:url';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const ROOT = path.resolve(opt('root', path.join(path.dirname(fileURLToPath(import.meta.url)), '..')));
const imp = (rel) => import(pathToFileURL(path.join(ROOT, rel)).href);
const geo = await imp('src/core/geo.js');
const { T, fmtClock } = await imp('src/core/timeutil.js');
const { SkyState, LOOK } = await imp('src/systems/sky/skyenv.js');
let tone = null;
try { tone = await imp('src/systems/post/tone.js'); } catch (e) { /* older tree: no tone module */ }

const times = (opt('times', '03:45,04:10,05:36,05:58,06:10,06:27,06:45,07:02,07:55,08:06:12,09:05,10:40,12:00,17:10,17:45')).split(',');
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const f = (x, n = 3) => (x == null || Number.isNaN(x) ? '  -  ' : (+x).toPrecision(n)).padStart(7);
const st = new SkyState();
const ll = { lat: 21.365, lon: -157.96 };
let bad = 0;
const fail = (m) => { bad++; console.log('  FAIL: ' + m); };
// display value (0..255, sRGB) of scene-linear radiance through exposure, shadow lift and ACES + grade (post/tone.js when present)
const disp = (x, exposure, lift) => (tone ? Math.round(255 * tone.displayValue(x, exposure, lift)) : null);

console.log(`root ${ROOT}`);
console.log(`LOOK: skyGain ${LOOK.skyGain}  cloudLight ${LOOK.cloudLight ?? '-'}  groundAlbedo ${LOOK.ambientGroundAlbedo.join(', ')}`);
console.log(' time      sunEl  moonEl key   preExp   expos   lift |  key lum  amb lum  ratio    B/R  | clear ratio  B/R | gnd lum gnd/sky | card->key  card->sky (0..255)');
for (const ts of times) {
  const t = T(ts);
  const s = geo.sunPosition(t, ll.lat, ll.lon), m = geo.moonPosition(t, ll.lat, ll.lon);
  st.update(Math.sin(s.elevation * geo.DEG), Math.sin(m.elevation * geo.DEG), m.illumination, 30);
  const moonKey = lum(st.moonColor) > lum(st.sunColor);
  const key = moonKey ? st.moonColor : st.sunColor, kl = lum(key), al = lum(st.ambientSky);
  const clear = st.ambientSkyClear || st.ambientSky;
  const lift = st.shadowLift ?? null;
  // an 18 % card facing the key light (direct + half sky + half ground), and a level card in shadow (sky only)
  const cardKey = 0.18 * (kl + 0.5 * al + 0.5 * lum(st.ambientGround)) / Math.PI, cardSky = 0.18 * al / Math.PI;
  console.log(`${fmtClock ? fmtClock(t).padEnd(9) : ts.padEnd(9)} ${f(s.elevation)} ${f(m.elevation)} ${moonKey ? 'moon' : 'sun '} ${f(st.preExposure)} ${f(st.exposure)} ${f(lift)} | ${f(kl)} ${f(al)} ${f(al / Math.max(kl, 1e-12))} ${f(st.ambientSky[2] / st.ambientSky[0])} | ${f(lum(clear) / Math.max(kl, 1e-12))} ${f(clear[2] / clear[0])} | ${f(lum(st.ambientGround))} ${f(lum(st.ambientGround) / al)} | ${String(disp(cardKey, st.exposure, lift) ?? '-').padStart(6)} ${String(disp(cardSky, st.exposure, lift) ?? '-').padStart(9)}`);
  for (const k of ['sunColor', 'moonColor', 'ambientSky', 'ambientGround', 'fogColor']) if (st[k].some((x) => !Number.isFinite(x) || x < 0)) fail(`${ts} ${k} not finite / negative`);
  if (st.cloudLight) {
    if (s.elevation > 8) {
      const r = al / kl, br = st.ambientSky[2] / st.ambientSky[0];
      if (r < 0.18 || r > 0.32) fail(`${ts} day ambient ratio ${r.toFixed(3)} outside 0.18-0.32`);
      if (br > 1.7 || br < 1.0) fail(`${ts} day ambient B/R ${br.toFixed(2)} outside 1.0-1.7`);
    }
    if (tone && s.elevation < -12) {
      const d = disp(cardKey, st.exposure, lift), d2 = disp(cardSky, st.exposure, lift);
      if (d < 50 || d > 120) fail(`${ts} night: card facing the moon at ${d}/255 (want 50-120: readable, not day)`);
      if (d2 < 14) fail(`${ts} night: sky-lit card at ${d2}/255 (want >= 14: shadows hold detail)`);
    }
    if (tone && s.elevation > 12) {
      const d = disp(cardKey, st.exposure, lift);
      if (d < 95 || d > 135) fail(`${ts} day: card facing the sun at ${d}/255 (want mid grey 95-135)`);
    }
  }
}
console.log(bad ? `${bad} FAILED` : 'lit-check ok');
process.exit(bad ? 1 : 0);
