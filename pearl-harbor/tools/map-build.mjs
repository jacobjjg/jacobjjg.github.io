#!/usr/bin/env node
// MAP data preparation (history part): research/*.json + the hand-authored cartography below -> data/map.json
//
//   node tools/map-build.mjs
//
// Everything taken from the research keeps its confidence / basis text.  Everything authored here that the research does
// not contain is marked  basis: 'interpolated'  (or 'general reference' for plain geography) and is listed in
// src/systems/map/README.md under "Reconstruction notes".
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { T } from '../src/core/timeutil.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const kb = rd('research/kido_butai.json'), af = rd('research/airfields.json'), ch = rd('research/chronology.json');
const w1 = rd('research/wave1.json'), w2 = rd('research/wave2.json');

// ---- places ------------------------------------------------------------------------------------------------
// kind: city | base | island | region | sea | note.   sets: label groups a view switches on.   dx, dy: label offset in px (1080p).
const P = (id, name, lat, lon, kind, sets, o = {}) => ({ id, name, lat, lon, kind, sets, ...o });
const places = [
  // the cast of the story
  P('tokyo', 'Tokyo', 35.68, 139.77, 'city', ['core', 'asia', 'ops']),
  P('hitokappu', 'Hitokappu Bay', 44.95, 147.68, 'base', ['core', 'voyage'], { basis: 'research/kido_butai.json voyage[0] (bay position approximate)' }),
  P('pearl', 'Pearl Harbor', 21.3639, -157.9603, 'base', ['core', 'voyage']),
  P('midway', 'Midway', 28.21, -177.37, 'island', ['core', 'voyage']),
  P('wake', 'Wake', 19.28, 166.65, 'island', ['core']),
  P('guam', 'Guam', 13.44, 144.66, 'island', ['core', 'asia']),
  P('manila', 'Manila', 14.6, 120.98, 'city', ['core', 'asia']),
  P('hongkong', 'Hong Kong', 22.33, 114.19, 'city', ['core', 'asia'], { align: 'left' }),
  P('singapore', 'Singapore', 1.29, 103.85, 'city', ['core', 'asia']),
  P('kotabharu', 'Kota Bharu', 6.17, 102.31, 'city', ['malaya'], { align: 'left' }),
  P('sanfrancisco', 'San Francisco', 37.77, -122.42, 'city', ['core'], { align: 'left' }),
  P('sandiego', 'San Diego', 32.71, -117.19, 'city', ['core'], { align: 'left' }),
  // supporting places
  P('hashirajima', 'Hashirajima', 34.0, 132.4, 'base', ['aftermath'], { align: 'right' }),
  P('shanghai', 'Shanghai', 31.24, 121.49, 'city', ['asia']),
  P('peking', 'Peking', 39.9, 116.4, 'city', ['asia'], { align: 'left' }),
  P('nanking', 'Nanking', 32.06, 118.78, 'city', ['asia'], { align: 'left' }),
  P('chungking', 'Chungking', 29.56, 106.55, 'city', ['asia'], { align: 'left' }),
  P('saigon', 'Saigon', 10.78, 106.7, 'city', ['asia'], { align: 'left' }),
  P('dutchharbor', 'Dutch Harbor', 53.89, -166.54, 'base', ['voyage']),
  P('truk', 'Truk', 7.42, 151.78, 'base', ['asia']),
  P('oahu', 'OAHU', 21.47, -157.98, 'note', ['hawaii'], { dx: 34, dy: -6, align: 'left' }),
  P('kauai', 'Kauai', 22.07, -159.52, 'note', ['hawaii'], { dy: 20, align: 'center' }),
  P('maui', 'Maui', 20.8, -156.33, 'note', ['hawaii'], { dy: 20, align: 'center' }),
  P('hawaii_island', 'Hawaii', 19.6, -155.5, 'note', ['hawaii'], { align: 'center', dy: 0 }),
  // regions (1941 names)
  P('r_japan', 'JAPAN', 36.6, 138.6, 'region', ['asia', 'core', 'ops'], { dy: -16 }),
  P('r_korea', 'KOREA', 38.4, 127.2, 'region', ['asia']),
  P('r_manchukuo', 'MANCHUKUO', 45.6, 126.0, 'region', ['asia']),
  P('r_china', 'CHINA', 33.5, 108.5, 'region', ['asia', 'core', 'ops']),
  P('r_ussr', 'U . S . S . R .', 58.5, 128.0, 'region', ['asia', 'core']),
  P('r_formosa', 'FORMOSA', 23.7, 121.0, 'region', ['asia'], { align: 'right', dx: -8 }),
  P('r_indochina', 'FRENCH INDOCHINA', 15.4, 106.3, 'region', ['asia']),
  P('r_thailand', 'THAILAND', 17.2, 101.0, 'region', ['asia']),
  P('r_philippines', 'PHILIPPINES', 13.4, 126.3, 'region', ['asia', 'ops'], { sub: '(U.S.)', align: 'left' }),
  P('r_malaya', 'MALAYA', 4.3, 102.0, 'region', ['asia']),
  P('r_nei', 'NETHERLANDS EAST INDIES', 1.0, 114.0, 'region', ['asia', 'ops'], { basis: 'label on Borneo, clear of the subtitle band (fa5; was 3.8 S 118 E)' }),
  // the oilfields the Japanese plan aimed at (research/chronology.json: Tarakan, Balikpapan, Palembang)
  P('tarakan', 'Tarakan', 3.3, 117.6, 'base', ['asia'], { sub: 'oil', align: 'left', basis: 'general reference' }),
  P('balikpapan', 'Balikpapan', -1.27, 116.83, 'base', ['asia'], { sub: 'oil, refinery', align: 'left', basis: 'general reference' }),
  P('palembang', 'Palembang', -2.99, 104.76, 'base', ['asia'], { sub: 'oil, refineries', align: 'left', basis: 'general reference' }),
  P('r_mandates', 'JAPANESE MANDATE', 9.2, 153.5, 'region', ['asia', 'mandates', 'ops']),
  P('r_kurils', 'Kuril Is.', 47.3, 152.6, 'note', ['voyage', 'asia'], { align: 'left', dx: 10 }),
  P('r_aleutians', 'Aleutian Is.', 51.6, -176.5, 'note', ['voyage', 'core'], { dy: 16, align: 'center' }),
  P('r_hawaii', 'HAWAIIAN IS.', 20.6, -156.4, 'region', ['core', 'ops'], { dy: 20, align: 'left', dx: 4 }),
  P('r_alaska', 'ALASKA', 64.0, -152.0, 'region', ['core']),
  P('r_usa', 'UNITED STATES', 41.0, -113.0, 'region', ['core']),
  P('r_canada', 'CANADA', 57.0, -120.0, 'region', ['core']),
  // seas
  P('s_pacific', 'P A C I F I C     O C E A N', 31.5, -143.0, 'sea', ['core', 'voyage']),
  P('s_pacific_w', 'P A C I F I C     O C E A N', 27.0, 168.0, 'sea', ['ops']),
  P('s_japan', 'Sea of Japan', 40.2, 134.6, 'sea', ['asia']),
  P('s_okhotsk', 'Sea of Okhotsk', 54.5, 149.0, 'sea', ['asia', 'voyage']),
  P('s_bering', 'Bering Sea', 57.5, -178.0, 'sea', ['core', 'voyage']),
  P('s_echina', 'East China Sea', 28.6, 125.2, 'sea', ['asia']),
  P('s_schina', 'South China Sea', 13.5, 114.2, 'sea', ['asia']),
  P('s_philippine', 'Philippine Sea', 19.5, 132.5, 'sea', ['asia']),
];

// ---- Japanese-controlled territory, 1941 --------------------------------------------------------------------
// stage 0: the empire before 1931   1: Manchuria 1931-33   2: China 1937-41   3: northern Indochina, September 1940
// 4: southern Indochina, July 1941 (the map shader tells Tonkin from the rest by latitude / longitude: both are in the mask's B channel)
// type 'country': a modern country outline from assets/geo/ne_land.json.
// type 'clip':    the part of a country outline inside a hand-drawn polygon ([lon, lat] pairs) - generalised.
// type 'sea':     a hand-drawn sea area (the mandated islands are too small to tint individually).
const territory = {
  note: 'Generalised from standard historical atlases; front lines in China were never continuous - the areas mark the zones Japan held or dominated in late 1941, not every county. Modern coastlines and borders.',
  tint: '#a8402f',
  stages: [
    { id: 'empire', title: 'Empire of Japan before 1931', years: '1895-1920' },
    { id: 'manchuria', title: 'Manchuria seized; Manchukuo proclaimed', years: '1931-1933' },
    { id: 'china', title: 'War in China: the north, the Yangtze, the ports', years: '1937-1941' },
    { id: 'indochina', title: 'Northern French Indochina occupied', years: 'September 1940' },
    { id: 'indochina_south', title: 'Southern French Indochina occupied', years: 'July 1941' },
  ],
  areas: [
    { id: 'japan', stage: 0, type: 'country', country: 'jpn', name: 'Japan', basis: 'general reference', confidence: 'high' },
    { id: 'korea_n', stage: 0, type: 'country', country: 'prk', name: 'Korea (Chosen), annexed 1910', basis: 'general reference', confidence: 'high' },
    { id: 'korea_s', stage: 0, type: 'country', country: 'kor', name: 'Korea (Chosen), annexed 1910', basis: 'general reference', confidence: 'high' },
    { id: 'formosa', stage: 0, type: 'country', country: 'twn', name: 'Formosa (Taiwan), ceded 1895', basis: 'general reference', confidence: 'high' },
    { id: 'karafuto', stage: 0, type: 'clip', country: 'rus', name: 'Karafuto (Sakhalin south of 50 N), 1905', poly: [[141.0, 45.5], [141.0, 50.0], [145.5, 50.0], [145.5, 45.5]], basis: 'general reference', confidence: 'high' },
    { id: 'kurils', stage: 0, type: 'clip', country: 'rus', name: 'Kuril Islands (Chishima), 1875', poly: [[145.2, 43.3], [146.5, 43.2], [157.2, 50.0], [157.2, 50.83], [155.0, 50.83], [145.2, 44.6]], basis: 'general reference', confidence: 'high' },
    { id: 'kwantung', stage: 0, type: 'clip', country: 'chn', name: 'Kwantung Leased Territory (Port Arthur, Dairen), 1905', poly: [[120.9, 38.6], [120.9, 39.45], [122.6, 39.45], [122.6, 38.6]], basis: 'interpolated', confidence: 'medium' },
    { id: 'mandates', stage: 0, type: 'sea', name: 'Mandated islands: Marianas (less Guam), Carolines, Marshalls - held since 1914, League mandate 1920', poly: [[131.0, 2.0], [131.0, 10.5], [142.5, 21.5], [147.0, 21.5], [160.0, 16.5], [173.0, 15.0], [173.0, 2.0]], basis: 'interpolated', confidence: 'medium', note: 'Schematic envelope of the island groups, not a legal boundary. Guam (U.S.) lies inside it.' },
    { id: 'manchukuo', stage: 1, type: 'clip', country: 'chn', name: 'Manchukuo (with Jehol, 1933)', poly: [[121.3, 38.4], [119.4, 39.9], [117.0, 42.2], [115.5, 47.0], [118.0, 54.5], [140.0, 54.5], [140.0, 38.4]], basis: 'interpolated', confidence: 'low', note: 'Western boundary generalised; drawn on modern borders.' },
    { id: 'mengjiang', stage: 2, type: 'clip', country: 'chn', name: 'Inner Mongolia (Mengjiang), 1937-39', poly: [[109.5, 39.4], [110.5, 42.6], [116.2, 45.8], [117.9, 42.5], [116.2, 39.4]], basis: 'interpolated', confidence: 'low' },
    { id: 'north_china', stage: 2, type: 'clip', country: 'chn', name: 'North China, occupied 1937-38', poly: [[110.6, 34.0], [110.8, 38.6], [112.2, 40.4], [117.6, 42.8], [120.1, 40.4], [123.0, 37.6], [121.0, 34.0]], basis: 'interpolated', confidence: 'low' },
    { id: 'yangtze', stage: 2, type: 'clip', country: 'chn', name: 'Lower and middle Yangtze, occupied 1937-40', poly: [[113.4, 35.0], [121.6, 35.0], [122.6, 31.0], [122.2, 29.6], [120.0, 29.3], [115.4, 28.3], [112.6, 29.1], [111.0, 30.6], [112.0, 32.6]], basis: 'interpolated', confidence: 'low' },
    { id: 'canton', stage: 2, type: 'clip', country: 'chn', name: 'Canton and the Pearl River delta, 1938', poly: [[112.6, 21.6], [112.4, 23.5], [113.6, 23.9], [114.6, 23.2], [114.5, 22.2]], basis: 'interpolated', confidence: 'low' },
    { id: 'swatow_amoy', stage: 2, type: 'clip', country: 'chn', name: 'Amoy and Swatow, 1938-39', poly: [[116.3, 23.1], [116.5, 23.75], [117.9, 24.75], [118.4, 24.3], [117.0, 23.1]], basis: 'interpolated', confidence: 'low' },
    { id: 'hainan', stage: 2, type: 'clip', country: 'chn', name: 'Hainan, 1939', poly: [[108.3, 17.9], [108.3, 20.4], [111.3, 20.4], [111.3, 17.9]], basis: 'general reference', confidence: 'medium' },
    { id: 'indochina_v', stage: 3, type: 'clip', country: 'vnm', name: 'Northern French Indochina (Tonkin), September 1940', poly: [[102.0, 19.6], [102.0, 23.6], [108.2, 23.6], [108.2, 19.6]], basis: 'interpolated', confidence: 'medium', note: 'Tonkin generalised as Vietnam north of 19.6 N.' },
    { id: 'indochina_vs', stage: 4, type: 'clip', country: 'vnm', name: 'Southern French Indochina, July 1941', poly: [[102.0, 8.0], [102.0, 19.6], [110.0, 19.6], [110.0, 8.0]], basis: 'interpolated', confidence: 'medium' },
    { id: 'indochina_l', stage: 4, type: 'country', country: 'lao', name: 'French Indochina (Laos), July 1941', basis: 'general reference', confidence: 'medium' },
    { id: 'indochina_c', stage: 4, type: 'country', country: 'khm', name: 'French Indochina (Cambodia), July 1941', basis: 'general reference', confidence: 'high' },
  ],
  labels: [
    { stage: 0, text: 'Formosa 1895', lat: 21.6, lon: 123.4, align: 'left' },
    { stage: 0, text: 'Korea 1910', lat: 36.4, lon: 130.6, align: 'left' },
    { stage: 0, text: 'Karafuto 1905', lat: 47.2, lon: 143.6, align: 'left', dx: 8 },
    { stage: 0, text: 'Mandated islands 1914', lat: 4.6, lon: 153.5, align: 'center' },
    { stage: 1, text: 'Manchuria 1931', lat: 43.8, lon: 126.0, align: 'center' },
    { stage: 2, text: 'North China 1937', lat: 37.6, lon: 115.6, align: 'center' },
    { stage: 2, text: 'Shanghai, Nanking 1937', lat: 30.0, lon: 123.2, align: 'left' },
    { stage: 2, text: 'Canton 1938', lat: 21.3, lon: 114.4, align: 'left', dy: 14 },
    { stage: 2, text: 'Hainan 1939', lat: 18.2, lon: 111.6, align: 'left' },
    { stage: 3, text: 'Tonkin 1940', lat: 21.4, lon: 107.2, align: 'left', dx: 6 },
    { stage: 4, text: 'Southern Indochina 1941', lat: 9.3, lon: 108.2, align: 'left' },
  ],
};

// ---- the voyage of the Kido Butai --------------------------------------------------------------------------
const vp = [];
for (const v of kb.voyage) {
  if (!v.timeHST) continue;                       // the assembly entry has no clock time
  vp.push({ t: T(`${v.date} ${v.timeHST}`), date: v.date, timeHST: v.timeHST, lat: v.lat, lon: v.lon, courseDeg: v.courseDeg, speedKn: v.speedKn, event: v.event, basis: v.basis, confidence: v.confidence, phase: 'approach' });
}
for (const v of kb.dec7) {
  const t = T(v.t);
  vp.push({ t, date: '1941-12-07', timeHST: v.t, lat: v.lat, lon: v.lon, courseDeg: v.courseDeg, speedKn: v.speedKn, event: v.event, basis: v.basis, confidence: v.confidence, phase: t < T('06:00') ? 'approach' : t < T('13:30') ? 'strike' : 'withdrawal' });
}
vp.sort((a, b) => a.t - b.t);
// The return to Japan is NOT in the research beyond 23:59 on 7 December (only: Soryu / Hiryu group detached 16 December JST for
// Wake; main body anchored at Hashirajima 23-24 December).  The waypoints below are a schematic great-circle-ish track.
const ret = [
  { t: T('1941-12-09 12:00'), lat: 34.5, lon: -166.5, event: 'Withdrawing north-west toward the tanker rendezvous (schematic).' },
  { t: T('1941-12-11 12:00'), lat: 37.0, lon: -177.0, event: 'Schematic position.' },
  { t: T('1941-12-15 04:30'), lat: 35.5, lon: 162.0, event: 'Soryu, Hiryu, Tone, Chikuma, Tanikaze and Urakaze detached for Wake Island (16 December JST). Position schematic.', detach: 'wake' },
  { t: T('1941-12-19 12:00'), lat: 31.5, lon: 142.0, event: 'Schematic position.' },
  { t: T('1941-12-22 12:00'), lat: 32.6, lon: 132.3, event: 'Bungo Strait (schematic).' },
  { t: T('1941-12-23 00:00'), lat: 34.0, lon: 132.4, event: 'Main body anchors at Hashirajima (23-24 December).' },
].map((p) => ({ ...p, phase: 'return', basis: 'interpolated', confidence: 'low' }));
const voyage = {
  source: 'research/kido_butai.json voyage[] + dec7[]; positions between the sortie and the launch are dead-reckoned estimates (see each point).',
  tickClock: 'HST',
  note: 'Dates on the track are Hawaii dates at 12:00 Hawaii time. The force itself kept Tokyo time, 19 h 30 min ahead: the sortie at 06:00 on 26 November (Tokyo) is 10:30 on 25 November in Hawaii.',
  sortie: { t: vp[0].t, label: 'Sortie 26 November', sub: '06:00 Tokyo time' },
  launch: { t: T('06:00'), lat: kb.launchPointAnalysis.adopted.lat, lon: kb.launchPointAnalysis.adopted.lon, distanceNmFromPearlHarbor: kb.launchPointAnalysis.adopted.distanceNmFromPearlHarbor, distanceNmFromKahukuPoint: kb.launchPointAnalysis.adopted.distanceNmFromKahukuPoint, errorNm: kb.launchPointAnalysis.adopted.errorNm, confidence: kb.launchPointAnalysis.confidence },
  standbyPoint: kb.plan.standbyPoint,
  points: vp,
  return: ret,
  wakeDetachment: { from: [35.5, 162.0], to: [19.28, 166.65], label: 'Soryu, Hiryu to Wake', basis: 'interpolated', confidence: 'low' },
  aftermath: kb.aftermath,
};

// ---- US carriers ------------------------------------------------------------------------------------------------
const NAMES = { enterprise: 'USS Enterprise', lexington: 'USS Lexington', saratoga: 'USS Saratoga' };
const carriers = [];
for (const c of af.carriers) {
  let rec = carriers.find((x) => x.id === c.id);
  if (!rec) carriers.push((rec = { id: c.id, name: NAMES[c.id] || c.id, points: [] }));
  rec.points.push({ t: T(c.date ? `${c.date} ${c.t}` : c.t), lat: c.lat, lon: c.lon, note: c.note, confidence: c.confidence });
}
for (const c of carriers) c.points.sort((a, b) => a.t - b.t);

// ---- simultaneous operations, 7 / 8 December ---------------------------------------------------------------------
// `from` (where the blow came from) is taken from the research text where it says so, otherwise authored here.
const FROM = {
  'Kota Bharu, Malaya': { id: 'kota_bharu', label: 'Kota Bharu', from: { name: 'Samah, Hainan (invasion convoy)', lat: 18.23, lon: 109.5, via: [[9.2, 104.6]], basis: 'interpolated' } },
  'USS Ward, off Pearl Harbor': { id: 'ward', label: 'USS Ward', minor: true, from: null },
  'Pearl Harbor and the Oahu airfields': { id: 'pearl_harbor', label: 'Pearl Harbor', from: { name: 'Kido Butai launch point', lat: 25.4, lon: -158.0, basis: 'research' } },
  'North Pacific, 1,000 nm north-east of Oahu': { id: 'cynthia_olson', label: 'SS Cynthia Olson', minor: true, from: null },
  'Singora and Patani, Thailand': { id: 'singora', label: 'Singora, Patani', from: { name: 'Samah, Hainan (invasion convoy)', lat: 18.23, lon: 109.5, via: [[9.6, 104.0]], basis: 'interpolated' } },
  'Shanghai': { id: 'shanghai', label: 'Shanghai', from: null },
  'Singapore': { id: 'singapore', label: 'Singapore', from: { name: 'airfields in southern Indochina', lat: 10.9, lon: 106.7, basis: 'research (bombers from southern Indochina); airfield position interpolated' } },
  'Guam': { id: 'guam', label: 'Guam', from: { name: 'Saipan', lat: 15.2, lon: 145.75, basis: 'research' } },
  'Davao, Mindanao, Philippines': { id: 'davao', label: 'Davao', from: { name: 'carrier Ryujo, east of Mindanao', lat: 7.3, lon: 128.4, basis: 'research (Ryujo); position interpolated' } },
  'Hong Kong': { id: 'hong_kong', label: 'Hong Kong', from: { name: 'Canton', lat: 23.1, lon: 113.3, basis: 'interpolated' } },
  'Wake Island': { id: 'wake', label: 'Wake', from: { name: 'Roi, Kwajalein Atoll', lat: 9.4, lon: 167.47, basis: 'research' } },
  'Clark Field and Iba, Luzon, Philippines': { id: 'clark', label: 'Clark Field', from: { name: 'airfields on Formosa', lat: 22.9, lon: 120.3, basis: 'research' } },
  'Midway Atoll': { id: 'midway', label: 'Midway', from: { name: 'destroyers Ushio and Sazanami', lat: 29.6, lon: 177.2, basis: 'research (ships); approach position interpolated' } },
};
const ops = ch.simultaneousOps.map((o) => {
  const a = FROM[o.place];
  if (!a) throw new Error(`simultaneousOps: no authored entry for "${o.place}"`);
  return { id: a.id, label: a.label, place: o.place, lat: o.lat, lon: o.lon, t: T(`${o.date} ${o.tHST}`), tHST: o.tHST, local: o.local, minutesRelativeToFirstBomb: o.minutesRelativeToFirstBomb, event: o.event, confidence: o.confidence, minor: !!a.minor, from: a.from };
}).sort((a, b) => a.t - b.t);

// ---- the two waves (strategic scale) and the Opana radar ------------------------------------------------------------
const PEARL = [21.3639, -157.9603];
function lead(w, id, cutoffLat, attackT) {
  const g = w.groups.find((x) => x.id === id);
  const pts = g.route.filter((p) => p.lat >= cutoffLat).map((p) => ({ t: T(p.t), lat: p.lat, lon: p.lon, altM: p.altM, note: p.note, basis: p.basis, confidence: p.confidence }));
  pts.push({ t: T(attackT), lat: PEARL[0], lon: PEARL[1], altM: 0, note: 'Attack opens over Pearl Harbor (straight line from the deployment point; the tactical routes are in `routes`).', basis: 'interpolated', confidence: 'medium' });
  return pts;
}
const waves = [
  { id: 'wave1', title: 'First wave', count: w1.total, launchT: T('06:00'), attackT: T('07:55'), label: `First wave - ${w1.total} aircraft`, sub: 'launched 06:00', source: 'research/wave1.json groups[level_akagi].route', points: lead(w1, 'level_akagi', 21.85, '07:55') },
  { id: 'wave2', title: 'Second wave', count: w2.total, launchT: T('07:15'), attackT: T('08:54'), label: `Second wave - ${w2.total} aircraft`, sub: 'launched 07:15', source: 'research/wave2.json groups[w2_level_zuikaku].route', points: lead(w2, 'w2_level_zuikaku', 21.95, '08:54') },
];
const radar = {
  id: 'opana_radar', name: 'Opana radar', lat: 21.6856, lon: -158.0092,
  firstPlot: { t: T('07:02'), rangeMi: 132, bearingDeg: 3 }, lost: { t: T('07:39'), rangeMi: 20 },
  ringMi: 132, label: 'Opana radar', sub: 'first plot 07:02 at 132 miles',
  basis: 'research/kido_butai.json launchPointAnalysis.radarCrossCheck, research/wave1.json timeline (132-137 statute miles, 3 deg east of north)', confidence: 'high',
  note: 'The ring is the range of the 07:02 plot (132 statute miles), not a hard limit of the SCR-270.',
};

// ---- tactical routes (fallback for the 3D overlays when no battle plan is loaded) ----------------------------------
const routes = {};
for (const [key, w] of [['wave1', w1], ['wave2', w2]]) {
  routes[key] = w.groups.map((g) => ({
    id: g.id, role: g.role, carrier: g.carrier, count: g.count,
    pts: [...g.route, ...(Array.isArray(g.egress) ? g.egress : [])].filter((p) => p && p.t && Number.isFinite(p.lat)).map((p) => [T(p.t), p.lat, p.lon, p.altM || 0]).sort((a, b) => a[0] - b[0]),
  }));
}

const doc = {
  meta: {
    title: 'Strategic map dataset (map system)',
    builtBy: 'tools/map-build.mjs',
    derivedFrom: ['research/kido_butai.json', 'research/airfields.json (carriers)', 'research/chronology.json (simultaneousOps)', 'research/wave1.json', 'research/wave2.json'],
    conventions: 't = sim seconds after 1941-12-07 00:00 Hawaii time (HST = UTC-10:30); lat / lon decimal degrees, east positive; distances nautical miles unless a field says Mi (statute).',
    researchStatus: 'The research dossiers are first drafts that were not independently fact-checked; confidence levels are theirs.',
  },
  places, territory, voyage, carriers, ops, waves, radar, routes,
};
const out = path.join(ROOT, 'data/map.json');
fs.writeFileSync(out, JSON.stringify(doc, null, 1));
console.log(`data/map.json: ${(fs.statSync(out).size / 1024).toFixed(0)} KB; places ${places.length}, territory areas ${territory.areas.length}, voyage points ${vp.length} + ${ret.length} return, carriers ${carriers.length}, ops ${ops.length}, routes ${routes.wave1.length} + ${routes.wave2.length}`);
