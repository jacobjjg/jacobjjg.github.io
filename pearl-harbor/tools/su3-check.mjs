#!/usr/bin/env node
// su3-check - round 4 sky / post / interface invariants (renderer-free).
//   node --import ./tools/node-three.mjs tools/su3-check.mjs
// A. light under a cloud deck (sky/skyenv.js): SkyState.overcast(0) is the identity; the weight is 0 in the open harbor, 0 above
//    the tops, continuous across a cover step (footprint), monotonic in cover; under the launch deck the ambient keeps its
//    luminance in twilight, turns greyer (B/R down) and by day grows relative to the sun (ratio up, within 0.18-0.42).
//    Table of the film's deck / Kaneohe / harbor cameras with the real weather map (clouds_weather.js + the height field).
// B. film layout (ui/layout.js): the HUD's bars follow post's matte formula; on tall screens the subtitle band and the lower
//    third fit in the bottom bar; 16:9 and wider screens lay out exactly as before round 4.
// C. tone (post/tone.js): the toe lift is monotonic, leaves black, mid grey and white where they were.
import * as geo from '../src/core/geo.js';
import { T } from '../src/core/timeutil.js';
import { createNodeApp } from './node-env.mjs';
import { SkyState, LOOK, overcastWeight } from '../src/systems/sky/skyenv.js';
import { buildWeather, cloudTop, grownCover, WEATHER } from '../src/systems/sky/clouds_weather.js';
import * as L from '../src/systems/ui/layout.js';
import { displayValue } from '../src/systems/post/tone.js';

let bad = 0, n = 0;
const ok = (c, m) => { n++; if (!c) { bad++; console.log('  FAIL: ' + m); } };
const lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const f3 = (x) => (+x).toFixed(3);

// ---- A. overcast -----------------------------------------------------------------------------------------------
console.log('== A. light under a cloud deck');
const app = await createNodeApp();
const wm = buildWeather(app.height);
const sstepX = (x, a, b) => { const u = Math.min(1, Math.max(0, (x - a) / (b - a))); return u * u * (3 - 2 * u); };
const grow = (t) => WEATHER.growMax * sstepX(t, T(WEATHER.growStart), T(WEATHER.growEnd));   // = clouds.growAt (THREE smoothstep(x, min, max))
const st = new SkyState();
const cams = [
  // id, sim time, camera x, y, z (film cameras of round 3, from the after-results of tools/shot.mjs)
  ['ln_deck', '05:58:15', -5665, 36, -446226], ['ln_first', '06:00:01', -4139, 21, -446821], ['ln_stream', '06:07:59', 1214, 56, -448792],
  ['ln_formup', '06:19:44', 11583, 504, -453302], ['ln_sunrise', '06:31:13', 9783, 2488, -397716], ['ln_second_spot', '06:55:23', 10030, 62, -439988],
  ['ln_kgmb', '07:00:05', 6458, 3001, -256159], ['tr_kaneohe', '07:49:34', 20171, 38, -8472], ['af_kaneohe', '08:14:13', 20449, 139, -8862],
  ['co_row', '07:48:12', 1814, 190, 1049],
];
console.log(' shot             cover    w     sunEl  amb lum -> lum'   + '   B/R -> B/R   ratio -> ratio');
for (const [id, ts, x, y, z] of cams) {
  const t = T(ts), g = grow(t);
  const cover = (xx, zz) => wm.sample(xx, zz, g).cover;
  const c0 = cover(x, z), s0 = wm.sample(x, z, g);
  const w = overcastWeight(cover, s0.baseM, cloudTop(c0), x, y, z);
  const ll = geo.toLatLon(x, z), s = geo.sunPosition(t, ll.lat, ll.lon), m = geo.moonPosition(t, ll.lat, ll.lon);
  const ss = Math.sin(s.elevation * geo.DEG), ms = Math.sin(m.elevation * geo.DEG);
  st.update(ss, ms, m.illumination, Math.max(1, y));
  const key = lum(st.sunColor) > lum(st.moonColor) ? st.sunColor : st.moonColor;
  const a0 = st.ambientSky.slice(), oc = st.overcast(w, ss, ms), a1 = oc.ambientSky;
  console.log(` ${id.padEnd(15)} ${f3(c0)}  ${f3(w)}  ${s.elevation.toFixed(1).padStart(6)}  ${f3(lum(a0))} -> ${f3(lum(a1))}   ${(a0[2] / a0[0]).toFixed(2)} -> ${(a1[2] / a1[0]).toFixed(2)}   ${f3(lum(a0) / lum(key))} -> ${f3(lum(a1) / lum(key))}`);
  if (id === 'co_row') ok(w === 0, `open harbor must not change (w ${w})`);
  if (id === 'ln_sunrise' || id === 'ln_kgmb') ok(w === 0, `${id}: camera above the deck must get w 0 (${w})`);
  if (/^ln_(deck|first|stream)$/.test(id)) {
    ok(w > 0.5, `${id}: under the launch deck w should be > 0.5 (${f3(w)})`);
    ok(Math.abs(lum(a1) / lum(a0) - 1) < 0.02, `${id}: twilight ambient keeps its luminance (${f3(lum(a1) / lum(a0))})`);
    ok(a1[2] / a1[0] < 0.7 * (a0[2] / a0[0]), `${id}: ambient greyer under the deck (B/R ${(a1[2] / a1[0]).toFixed(2)})`);
  }
  if (s.elevation > 10 && w > 0.3) {
    const r0 = lum(a0) / lum(key), r1 = lum(a1) / lum(key);
    ok(r1 > r0 && r1 < 0.42, `${id}: daytime ratio should grow under cover, within 0.42 (${f3(r0)} -> ${f3(r1)})`);
  }
}
// identity at w = 0, every time of the film's morning
for (const ts of ['03:45', '05:58', '06:27', '07:02', '07:55', '09:05', '12:00']) {
  const t = T(ts), s = geo.sunPosition(t, 21.365, -157.96), m = geo.moonPosition(t, 21.365, -157.96);
  const ss = Math.sin(s.elevation * geo.DEG), ms = Math.sin(m.elevation * geo.DEG);
  st.update(ss, ms, m.illumination, 30);
  const oc = st.overcast(0, ss, ms);
  let d = 0;
  for (const k of ['ambientSky', 'ambientGround', 'fogColor', 'fogSunColor', 'skyZenith', 'skyHorizon']) for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(oc[k][c] - st[k][c]));
  ok(d < 1e-9, `overcast(0) must be the identity at ${ts} (max diff ${d})`);
  for (const w of [0.25, 0.5, 1]) {
    const o = st.overcast(w, ss, ms);
    for (const k of ['ambientSky', 'ambientGround', 'fogColor', 'fogSunColor', 'skyZenith', 'skyHorizon', 'zenith']) ok(o[k].every((v) => Number.isFinite(v) && v >= 0), `${ts} w ${w}: ${k} finite and >= 0`);
  }
}
// continuity: a hard cover step under the camera moves w smoothly (footprint), and w rises with cover
{
  // the steepest cover change the weather map can hold: 0.2 -> 0.8 across one 500 m texel (bilinear)
  const step = (xx) => 0.2 + 0.6 * Math.min(1, Math.max(0, (xx + 250) / 500));
  let maxJump = 0, prev = null;
  for (let x = -4000; x <= 4000; x += 25) {
    const w = overcastWeight((xx) => step(xx), 1200, 2100, x, 30, 0);
    if (prev != null) maxJump = Math.max(maxJump, Math.abs(w - prev));
    prev = w;
  }
  ok(maxJump < 0.08, `w jumps by ${f3(maxJump)} in 25 m across a 0.2 -> 0.8 cover change over one map texel (500 m)`);
  console.log(`  cover 0.2 -> 0.8 over one 500 m map texel under a camera at 30 m: largest change of w per 25 m of camera travel ${f3(maxJump)}`);
  let mono = true, pw = -1;
  for (let c = 0; c <= 1.0001; c += 0.05) { const w = overcastWeight(() => c, 1200, 2100, 0, 30, 0); if (w < pw - 1e-12) mono = false; pw = w; }
  ok(mono, 'w must not fall as cover rises');
  let vm = true, pv = 2;
  for (let y = 0; y <= 2500; y += 50) { const w = overcastWeight(() => 0.8, 1200, 2100, 0, y, 0); if (w > pv + 1e-12) vm = false; pv = w; }
  ok(vm && overcastWeight(() => 0.8, 1200, 2100, 0, 2150, 0) === 0, 'w must fall through the layer and be 0 above the tops');
}

// ---- B. layout ---------------------------------------------------------------------------------------------------
console.log('== B. film layout against the post matte');
const postBar = (w, h) => { const a = w / h, t = Math.min(1, Math.max(0, (a - 0.6) / 0.6)), r = 0.8 + 1.59 * t * t * (3 - 2 * t); return Math.max(0, (h - w / r) / 2); };
const oldLbx = (w, h, amount = 1) => { const lbx = Math.round(Math.max(0, (h - w / 2.39) / 2) * amount); return lbx > h * 0.16 ? 0 : lbx; };
for (const [w, h] of [[390, 844], [414, 896], [360, 740], [768, 1024], [820, 1180], [1024, 768], [1280, 720], [1920, 1080], [960, 540], [844, 390], [640, 360], [2560, 1080], [1440, 900]]) {
  const bar = L.matteBarPx(w, h, 1);
  ok(Math.abs(bar - postBar(w, h)) < 1e-6, `${w}x${h}: matteBarPx ${bar} differs from post's ${postBar(w, h)}`);
  const lbx = L.letterboxPx(w, h, 1), F = L.filmLayout(w, h, { lbx, narr: true }), top = F.lowerBottom + L.lowerThirdPx(w, h);
  const inB = L.furnitureInBars(w, h);
  let note = '';
  if (w / h < 1.2 && w / h > 0.44) {
    ok(inB, `${w}x${h}: tall screen should put the furniture in the bars`);
    ok(top <= bar + 0.5, `${w}x${h}: lower third (top ${top.toFixed(0)} px) must fit in the ${bar.toFixed(0)} px bar`);
    ok(F.subsBase >= 0.6 * F.em - 1e-9, `${w}x${h}: subtitle band closer than 0.6 em to the edge`);
    note = `in the bar: subtitles from ${F.subsBase.toFixed(0)} px, lower third top ${top.toFixed(0)} / ${bar.toFixed(0)} px`;
  }
  if (w / h >= 1.7) {
    ok(lbx === oldLbx(w, h), `${w}x${h}: landscape bars changed (${lbx} vs ${oldLbx(w, h)})`);
    for (const a of [0, 0.3, 0.7, 1]) ok(L.letterboxPx(w, h, a) === oldLbx(w, h, a), `${w}x${h}: letterbox ${a} changed`);
    note = `unchanged: bar ${lbx} px, subtitles from ${F.subsBase.toFixed(0)} px`;
  }
  console.log(`  ${(w + 'x' + h).padEnd(10)} ratio ${L.matteRatio(w, h).toFixed(3)} bar ${bar.toFixed(0).padStart(4)}  ${inB ? 'bars   ' : 'picture'}  ${note}`);
}

// ---- C. tone -----------------------------------------------------------------------------------------------------
console.log('== C. display toe');
{
  let mono = true, p = -1;
  for (let x = 0; x <= 4; x += 0.0005) { const v = displayValue(x, 1, 1.5); if (v < p - 1e-9) mono = false; p = v; }
  ok(mono, 'display curve with the toe must be monotonic');
  const g0 = { lift: 0.014, shoulder: 0.05, contrast: 1.035, toe: 0, toeKnee: 0.3 };
  ok(Math.abs(displayValue(0, 1, 1.5) - displayValue(0, 1, 1.5, g0)) < 1e-9, 'toe must keep black');
  ok(Math.abs(displayValue(0.18, 1, 1.5) - displayValue(0.18, 1, 1.5, g0)) < 1e-9, 'toe must keep mid grey');
  ok(Math.abs(displayValue(3, 1, 1.5) - displayValue(3, 1, 1.5, g0)) < 1e-9, 'toe must keep white');
  console.log('  scene 0.005 / 0.01 / 0.02 / 0.04 -> display ' + [0.005, 0.01, 0.02, 0.04].map((x) => `${Math.round(255 * displayValue(x, 1, 1.5, g0))}->${Math.round(255 * displayValue(x, 1, 1.5))}`).join('  '));
}
console.log(bad ? `su3-check: ${bad} of ${n} checks FAILED` : `su3-check ok (${n} checks)`);
process.exit(bad ? 1 : 0);
