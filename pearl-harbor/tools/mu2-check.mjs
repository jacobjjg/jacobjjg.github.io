#!/usr/bin/env node
// Interface and chart checks, second round (renderer-free):
//   node --import ./tools/node-three.mjs tools/mu2-check.mjs [--list]
// A. the 1941 coast of data/coast1941.json against the world: every moored ship lies in water on the chart, Battleship Row
//    lies along Ford Island's south-east shore, the corrections of assets/geo/harbor1941.json are all in the outline;
// B. every entity of the registry, every flight and every impact of the plan through the words the interface would show:
//    no 'undefined', 'NaN', 'null' or '[object Object]' anywhere; every type / role / kind has a table entry;
// C. the film: twelve chapters, each starting on its first shot; keys reach all of them; cards and captions are strings;
//    narration chunks fit two subtitle lines at every tested viewport (by the same budget the HUD uses);
// D. index.html: the loading-stage table covers every system of src/systems/index.js.
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createFilmApp, loadDirector, ROOT } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { decodeCoast, isLandAt, windingAt, ringArea, nearestOnRing, sampler, placeRank, isAutoName } from '../src/systems/ui/chart.js';
import { labelName, subLine, kindLine, classLine, statusLines, infoRows, keyMoments, vignetteRows, positionText, describeImpact, provenance, aircraftType, roleText, shipTypeName } from '../src/systems/ui/describe.js';
import { displayName, isVignette } from '../src/systems/ui/titles.js';
import { AIRCRAFT_TYPES, ROLE_TEXT, IMPACT_TEXT, HULL_CODES, PHASE_TEXT, LOAD_TEXT, CHART_VIEWS, PLACES, aircraftTypeInfo } from '../src/systems/ui/constants.js';
import { chunkNarration, subtitleBudget, cardFit } from '../src/systems/ui/layout.js';
import { chapterKeyIndex } from '../src/systems/ui/layout.js';
import { loadRecord, record } from '../src/systems/ui/ticker.js';
import { SYSTEMS } from '../src/systems/index.js';

const list = process.argv.includes('--list');
let fails = 0, checks = 0;
const ok = (cond, msg) => { checks++; if (!cond) { fails++; console.log('FAIL', msg); } return !!cond; };
const app = await createFilmApp();
const reg = app.registry, plan = app.plan;
const _p = new THREE.Vector3();

// =====================================================================================================================
console.log('== A. the 1941 coast on the chart');
const cj = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/coast1941.json'), 'utf8'));
const harbor = decodeCoast(cj.harbor), island = decodeCoast(cj.island);
ok(harbor && harbor.rings.length > 10 && island && island.rings.length >= 3, 'coast file decodes');
console.log(`  harbor ${harbor.rings.length} rings / ${harbor.rings.reduce((s, r) => s + r.length / 2, 0)} points, island ${island.rings.length} rings / ${island.rings.reduce((s, r) => s + r.length / 2, 0)} points`);
// the outline is the corrected field: sample a grid and compare with app.height.isWater
{
  let n = 0, diff = 0;
  for (let z = -3900; z <= 4900; z += 37) for (let x = -5500; x <= 5500; x += 37) { n++; if (isLandAt(harbor, x, z) === app.height.isWater(x, z)) diff++; }
  console.log(`  harbor outline vs height field: ${diff} of ${n} samples differ (${(100 * diff / n).toFixed(2)} %: the smoothed shoreline)`);
  ok(diff / n < 0.012, 'harbor outline agrees with the height field to about a pixel');
  let n2 = 0, d2 = 0;
  for (let z = -45000; z <= 19500; z += 331) for (let x = -40500; x <= 40500; x += 331) { n2++; if (isLandAt(island, x, z) === app.height.isWater(x, z)) d2++; }
  console.log(`  island outline vs height field: ${d2} of ${n2} samples differ (${(100 * d2 / n2).toFixed(2)} %)`);
  ok(d2 / n2 < 0.012, 'island outline agrees with the height field');
}
// every correction of harbor1941.json is in the outline
const corr = app.height.corrections;
ok(!!corr, 'the node height field carries the 1941 corrections');
const centroid = (poly) => { let x = 0, z = 0; for (const p of poly) { x += p[0]; z += p[1]; } return [x / poly.length, z / poly.length]; };
for (const w of corr.water) { const [x, z] = centroid(w.polygon); ok(!isLandAt(harbor, x, z), `1941 water "${w.id}" is water on the chart`); }
for (const l of corr.land) { const [x, z] = centroid(l.polygon); ok(isLandAt(harbor, x, z), `1941 land "${l.id}" is land on the chart`); }
// moored ships: centre, bow, stern and both beams must be in water (dry-docked and beached hulls excepted, and listed)
const t755 = T('07:50');
const ships = reg.list('ship');
const hr = harbor.rect;
const rasterH = sampler(app.height.raster('harbor'));
let moored = 0, wet = 0;
const dry = [], bad = [];
for (const e of ships) {
  if (e.isActive && !e.isActive(t755)) continue;
  e.getPosition(t755, _p);
  if (_p.x < hr.x0 + 50 || _p.x > hr.x1 - 50 || _p.z < hr.z0 + 50 || _p.z > hr.z1 - 50) continue;
  const st = e.state(t755);
  if (st.underway) continue;
  moored++;
  const h = (st.heading || 0) * Math.PI / 180, fx = Math.sin(h), fz = -Math.cos(h), L = (e.length || 60) * 0.42, B = (e.beam || 10) * 0.35;
  const pts = [[0, 0], [L, 0], [-L, 0], [0, B], [0, -B]].map(([a, b]) => [_p.x + fx * a - fz * b, _p.z + fz * a + fx * b]);
  const onLand = pts.filter(([x, z]) => isLandAt(harbor, x, z)).length;
  const berth = (e.info && e.info.berth) || '';
  if (/dry ?dock|marine railway|on the deck|on the pier/i.test(berth)) { dry.push(`${displayName(e)} (${berth}): ${onLand ? 'drawn on land / in the dock' : 'in water'}`); continue; }
  if (onLand === 0 && rasterH.water(_p.x, _p.z)) wet++;
  else bad.push(`${e.id} [${berth}] ${onLand} of 5 hull points on land, centre ${isLandAt(harbor, _p.x, _p.z) ? 'LAND' : 'water'} (${_p.x.toFixed(0)}, ${_p.z.toFixed(0)})`);
}
console.log(`  ${moored} ships moored in the harbor at 07:50: ${wet} wholly in water on the chart, ${dry.length} in dock / ashore by the record, ${bad.length} touching land`);
for (const b of bad) console.log('   ', b);
if (list) for (const d of dry) console.log('    dock:', d);
ok(bad.filter((b) => /centre LAND/.test(b)).length === 0, 'no moored ship has its centre on land on the chart');
ok(bad.length <= 3, `at most three moored hulls touch the charted shore with a corner (${bad.length})`);
// Battleship Row along Ford Island's south-east shore
const landSign = Math.sign(ringArea(harbor.rings[0]));
const ford = harbor.rings.find((r) => Math.sign(ringArea(r)) === landSign && Math.abs(ringArea(r)) < 4e6 && windingAt([r], 300, 300) !== 0);
ok(!!ford, 'Ford Island is a ring of its own on the chart');
if (ford) {
  console.log(`  Ford Island on the chart: ${(Math.abs(ringArea(ford)) / 1e6).toFixed(2)} km2`);
  for (const id of ['california', 'maryland', 'oklahoma', 'tennessee', 'west_virginia', 'arizona', 'nevada', 'vestal', 'neosho']) {
    const e = reg.get(id); if (!ok(!!e, `ship ${id} exists`)) continue;
    e.getPosition(t755, _p);
    const n = nearestOnRing(ford, _p.x, _p.z), side = ((_p.x - n.x) + (_p.z - n.z)) / Math.SQRT2;
    if (list) console.log(`    ${id.padEnd(14)} ${n.d.toFixed(0).padStart(4)} m off Ford Island, ${side > 0 ? 'south-east' : 'NOT south-east'} of the shore`);
    ok(n.d > (e.beam || 20) * 0.4 && n.d < 190 && side > 0, `${id} lies along Ford Island's south-east shore (${n.d.toFixed(0)} m off)`);
  }
}
ok(CHART_VIEWS.every((v) => Math.abs((v.rect.z1 - v.rect.z0) / (v.rect.x1 - v.rect.x0) - 0.8) < 1e-6), 'chart views are 5:4');

// =====================================================================================================================
console.log('\n== B. every string the interface can show');
await loadRecord(app);
const BAD = /undefined|NaN|\bnull\b|\[object |Invalid Date|Infinity/;
const badStrings = [];
const see = (where, s) => { if (typeof s !== 'string') { badStrings.push(`${where}: not a string (${typeof s})`); return; } if (BAD.test(s)) badStrings.push(`${where}: "${s.slice(0, 120)}"`); };
const times = ['03:40', '06:10', '07:50', '07:58', '08:06:10', '08:45', '09:31', '10:30'].map(T);
let strings = 0;
const all = [...reg.byId.values()];
for (const e of all) {
  const w = e.id;
  const texts = [labelName(e), displayName(e), kindLine(e), classLine(e), subLine(e, app)];
  ok(texts[0].length > 0 && texts[2].length > 0, `empty name or kind line: ${e.id}`);
  for (const r of infoRows(e)) {
    texts.push(r.label, r.value);
    // a raw number with decimals (sim seconds, metres) or a bare snake_case id is plumbing, not words
    if (/^-?\d{3,}\.\d+$/.test(r.value) || /^[a-z]+_[a-z0-9_]+$/.test(r.value)) badStrings.push(`${w}: row "${r.label}" shows a raw value "${r.value}"`);
  }
  const pv = provenance(app, e); texts.push(pv.tag, ...pv.lines);
  ok(pv.tag.length > 0 && pv.lines.length > 0 && ['documented', 'reconstructed', 'mixed'].includes(pv.kind), `provenance of ${e.id}`);
  const vr = isVignette(e) ? vignetteRows(app, e) : null;
  if (vr) for (const r of vr.rows) texts.push(r.label, r.value);
  for (const m of keyMoments(app, e, record.events)) texts.push(m.text, fmtClock(m.t, true));
  for (const t of times) { for (const s of statusLines(app, e, t)) texts.push(s); texts.push(positionText(e, t)); }
  for (const s of texts) { strings++; see(w, s); }
}
for (const f of plan.flights) {
  const a = aircraftType(f);
  for (const s of [a.name, a.short, a.role, roleText(f.role), labelName(f), classLine(f)]) { strings++; see(`flight ${f.id}`, s); }
  ok(!a.generic, `aircraft type "${f.type}" has a table entry (${f.id})`);
  ok(f.role == null || ROLE_TEXT[f.role], `flight role "${f.role}" has wording (${f.id})`);
  for (let t = f.t0; t <= f.t1; t += 300) { const s = f.state(t); ok(!s.phase || PHASE_TEXT[s.phase], `phase "${s.phase}" has wording`); ok(!s.load || LOAD_TEXT[s.load], `load "${s.load}" has wording`); }
}
for (const p of plan.parked || []) ok(!aircraftTypeInfo(p.type).generic, `parked aircraft type "${p.type}" has a table entry`);
for (const im of plan.impacts) {
  const d = describeImpact(app, im);
  for (const s of [d.time, d.what, d.where, d.note, d.text]) { strings++; see(`impact ${im.id}`, s); }
  ok(IMPACT_TEXT[im.kind], `impact kind "${im.kind}" has wording`);
}
for (const e of reg.list('ship')) { const n = shipTypeName(e); ok(n && n !== 'Auxiliary' || !e.type || /^(AUX)$/.test(e.type), `hull code "${e.type}" has a long name (${e.id})`); }
// unknown values fall back to something readable
{
  const fake = { id: 'x_test', kind: 'aircraft', type: 'zz9', role: 'mystery_role', side: 'us', name: 'Test', info: {}, getPosition: (t, o) => o.set(0, 100, 0), state: () => ({ phase: 'hover', load: 'leaflets' }), fate: { kind: 'vanished', t: NaN } };
  const out = [kindLine(fake), classLine(fake), ...infoRows(fake).flatMap((r) => [r.label, r.value]), ...statusLines(app, fake, T('08:00')), describeImpact(app, { kind: 'meteor', surface: 'moon', t: T('08:00') }).text, describeImpact(app, {}).text, roleText('mystery_role'), aircraftTypeInfo(undefined).short, aircraftTypeInfo('p99b').short];
  for (const s of out) see('fallback', s);
  ok(/ZZ9 aircraft/.test(out[0]) && /Mystery role/.test(out.join('|')) && /Meteor/.test(out.join('|')) && /P-99B/.test(out.join('|')), `generic fallbacks read sensibly: ${out.filter(Boolean).join(' | ').slice(0, 200)}`);
}
console.log(`  ${all.length} entities, ${plan.flights.length} flights, ${plan.impacts.length} impacts: ${strings} strings checked`);
for (const b of badStrings.slice(0, 25)) console.log('   BAD', b);
ok(badStrings.length === 0, `${badStrings.length} strings contain undefined / NaN / null`);
// the four aborts, the B-17Es, the ramming
const ab = plan.flights.filter((f) => f.role === 'abort');
ok(ab.length === 4 && ab.every((f) => /Did not take off/.test(statusLines(app, reg.get(f.id) || f, T('07:20')).join(' '))), 'the four aborted flights say "Did not take off"');
if (ab[0]) console.log('  abort   :', kindLine(ab[0]), '|', classLine(ab[0]), '|', statusLines(app, ab[0], T('07:20')).join(' '), '|', infoRows(ab[0]).map((r) => `${r.label}: ${r.value}`).join('; ').slice(0, 140));
const b17e = plan.flights.filter((f) => f.type === 'b17e');
ok(b17e.length === 8 && kindLine(b17e[0]).startsWith('B-17E'), `eight B-17E flights named as such: "${b17e[0] && kindLine(b17e[0])}"`);
const ram = plan.impacts.find((i) => i.kind === 'ramming');
ok(ram && /Ramming on USS Monaghan/.test(describeImpact(app, ram).text), `ramming in words: "${ram && describeImpact(app, ram).text}"`);
const az = reg.get('arizona');
ok(infoRows(az)[0].label.startsWith('Berth') && /F-7/.test(infoRows(az)[0].value) && /berth F-7/.test(statusLines(app, az, T('07:50')).join(' ')), `Arizona's panel leads with her berth: ${infoRows(az)[0].value} / ${statusLines(app, az, T('07:50'))[0]}`);
const withBerth = reg.list('ship').filter((e) => e.side === 'us' && e.info && e.info.berth).length, usShips = reg.list('ship').filter((e) => e.side === 'us').length;
console.log(`  berth names: ${withBerth} of ${usShips} U.S. ships carry one`);
ok(withBerth >= usShips - 2, 'U.S. ships carry their 1941 berth');
for (const id of ['arizona', 'nevada', 'akagi', 'w1_akagi_torp_01', 'w1_torpedo_akagi', 'hickam_field', 'vig_nevada_band_national_anthem', 'us_b17_landon']) { const e = reg.get(id); if (e) { const p = provenance(app, e); console.log(`  ${id.padEnd(34)} [${p.tag}] ${p.lines.join(' ').slice(0, 150)}`); } }
// place ranks: generated names rank last
const places = reg.list('place');
const auto = places.filter(isAutoName);
console.log(`  places ${places.length}: ranks ${[1, 2, 3, 4].map((r) => `${r}:${places.filter((e) => placeRank(e) === r).length}`).join(' ')}; generated names: ${auto.map((e) => e.name).join(', ') || 'none'}`);
ok(auto.every((e) => placeRank(e) >= 3) && placeRank({ id: 'kuahua_ne_corner', name: 'Kuahua Ne Corner', kind: 'place', info: {} }) === 4 && placeRank({ id: 'new_field', name: 'New Field', kind: 'place', info: {} }) === 3, 'generated survey-point names never rank as major places');
ok(places.filter((e) => placeRank(e) === 1).every((e) => !isAutoName(e) || PLACES[e.id]), 'rank 1 places are all in the editorial table');

// =====================================================================================================================
console.log('\n== C. the film');
const dir = await loadDirector(app);
const chs = dir.chapters, shots = dir.shots;
ok(chs.length === 12, `twelve chapters (${chs.length})`);
ok(shots.length === 130 && Math.abs(dir.duration - 1439.9) < 1.5, `130 shots, 24:00 (${shots.length}, ${dir.duration.toFixed(1)} s)`);
for (const [i, c] of chs.entries()) {
  const first = shots.find((s) => s.chapter === c.id || (s.raw && s.raw.chapter === c.id));
  const ev = dir.evaluate(c.start + 0.001);
  ok(ev.shot && (ev.shot.chapter === c.id || ev.state.chapter === c.id), `chapter ${i + 1} "${c.title}" jump lands in its own chapter (${ev.shot && ev.shot.id})`);
  if (first) ok(Math.abs((first.start ?? first.t0) - c.start) < 1e-6 && ev.shot.id === first.id, `chapter ${i + 1} starts on its first shot ${first.id}`);
  if (list) console.log(`  ${String(i + 1).padStart(2)} ${c.title.padEnd(20)} ${String(c.start.toFixed(1)).padStart(7)} s  first shot ${ev.shot.id}`);
}
// keys: 1-9, 0, then - and = reach chapters 10, 11, 12
const reach = new Set();
for (const code of ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9', 'Digit0', 'Minus', 'Equal', 'Numpad3']) { const i = chapterKeyIndex(code); ok(i >= 0 && i < 12, `key ${code} -> chapter ${i + 1}`); reach.add(i); }
ok(reach.size === 12, `keys reach all twelve chapters (${reach.size})`);
// cards, captions, labels at three instants of every shot
let cards = 0, caps = 0, longest = { n: 0 };
const VIEWPORTS = [[1920, 1080], [1280, 720], [960, 540], [844, 390], [640, 360]];
for (const s of shots) {
  for (const u of [0.15, 0.5, 0.85]) {
    const ev = dir.evaluate(s.start + u * s.dur), st = ev.state;
    if (st.title) { cards++; for (const k of ['kicker', 'text', 'sub']) if (st.title[k] != null) see(`title of ${s.id}`, String(st.title[k])); const n = String(st.title.sub || '').length; if (n > longest.n) longest = { n, id: s.id }; }
    if (st.caption) { caps++; const c = st.caption; for (const v of typeof c === 'string' ? [c] : [c.place, c.time, c.sub].filter((x) => x != null)) see(`caption of ${s.id}`, String(v)); }
    for (const l of st.labels || []) { const id = typeof l === 'string' ? l : l && l.id; ok(!!reg.get(id), `label id "${id}" of shot ${s.id} is registered`); }
  }
}
console.log(`  cards seen ${cards}, captions ${caps}; longest card text ${longest.n} characters (${longest.id})`);
for (const [w, h] of VIEWPORTS) {
  const fit = cardFit(w, h, longest.n, true);
  if (list) console.log(`  card fit ${w}x${h}: class ${fit.cls || '-'}, estimated ${fit.px.toFixed(0)} px of ${fit.room.toFixed(0)} px`);
  ok(fit.px <= fit.room, `the longest card fits above the subtitle band at ${w}x${h} (${fit.px.toFixed(0)} of ${fit.room.toFixed(0)} px)`);
}
// narration: chunks fit two lines by the HUD's own budget at every viewport
const lines = dir.narration || [];
ok(lines.length === 158, `158 narration lines (${lines.length})`);
for (const [w, h] of VIEWPORTS) {
  const b = subtitleBudget(w, h);
  let maxLen = 0, chunks = 0, minDur = 1e9;
  for (const n of lines) {
    const c = chunkNarration(n.text, b.chars);
    chunks += c.length;
    let prev = 0;
    for (const k of c) { maxLen = Math.max(maxLen, k.text.length); see('subtitle', k.text); minDur = Math.min(minDur, (k.w - prev) * (n.end - n.start)); prev = k.w; }
    ok(c.map((k) => k.text).join(' ') === String(n.text).replace(/\s+/g, ' ').trim(), `chunks of ${n.id} lose no words`);
  }
  console.log(`  ${w}x${h}: subtitle font ${b.font.toFixed(1)} px, ${b.chars} characters per two lines, ${chunks} chunks, longest ${maxLen}, shortest on screen ${minDur.toFixed(1)} s`);
  ok(maxLen <= b.chars && b.font >= 13, `subtitles fit two lines and are at least 13 px at ${w}x${h}`);
  ok(minDur > 0.9, `no subtitle chunk flashes by at ${w}x${h} (${minDur.toFixed(2)} s)`);
}

// =====================================================================================================================
console.log('\n== D. the loading screen');
const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
const stageIds = [...html.matchAll(/\['([a-z ]+)',\s*'[^']+'\]/g)].map((m) => m[1]);
for (const s of SYSTEMS) ok(stageIds.includes(s.id), `index.html STAGES names system "${s.id}"`);
ok(/function human\(/.test(html), 'index.html builds a readable label for a system id it does not know');

console.log(fails ? `\n${fails} of ${checks} FAILED` : `\nall ${checks} checks passed`);
process.exit(fails ? 1 : 0);
