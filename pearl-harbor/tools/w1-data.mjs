#!/usr/bin/env node
// Generates data/wave1.json: the choreography parameters of the first wave, derived from research/wave1.json (routes,
// counts, leaders), research/kido_butai.json (launch) and the ships system's hit timeline (data/ships.json via fleet.js),
// plus the tables below (who attacks what, in which order).  Edit the tables or the JSON; wave1.js reads only the JSON.
//   node --import ./tools/node-three.mjs tools/w1-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { fmtClock, T } from '../src/core/timeutil.js';

const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/wave1.json'), 'utf8'));
const app = await createNodeApp();
const fleet = await createFleet(app);
const clock = (t) => fmtClock(t, true);
const RG = Object.fromEntries(R.groups.map((g) => [g.id, g]));
const lerp = (a, b, u) => a + (b - a) * u;

// ---- documented hits used by the first wave (id -> t, target, local) ---------------------------------------------------
const HIT_IDS = ['hit_utah_1', 'hit_utah_2', 'hit_raleigh_1', 'hit_helena_1', 'hit_nevada_2', 'hit_california_1', 'hit_california_2',
  ...[1, 2, 3, 4, 5, 6, 7].map((i) => `hit_west_virginia_${i}`), ...[1, 2, 3, 4, 5].map((i) => `hit_oklahoma_${i}`),
  'hit_arizona_1', 'hit_arizona_2', 'hit_arizona_3', 'hit_arizona_4', 'hit_vestal_1', 'hit_vestal_2', 'hit_west_virginia_8', 'hit_west_virginia_9',
  'hit_tennessee_1', 'hit_tennessee_2', 'hit_maryland_1', 'hit_maryland_2', 'hit_avocet_1', 'hit_nevada_1'];
const hits = {};
for (const id of HIT_IDS) {
  const h = fleet.hits.find((x) => x.id === id);
  if (!h) { console.warn('missing ship hit', id); continue; }
  hits[id] = { t: clock(h.t), target: h.targetId, kind: h.kind, local: h.local.map((v) => +v.toFixed(2)), note: h.note, confidence: h.confidence };
}

// ---- groups -------------------------------------------------------------------------------------------------------------
// keep: last research route index flown by the whole group; add: way-points appended / inserted (basis interpolated)
// r5: A3 40 -> 24 m and A2B 55 -> 38 m: the loch run is flown at 20-25 m from its head ('some sixty feet above the water', n_079; wave1.md: 10-20 m)
const A3 = { x: 1700, z: 1620, alt: 24, note: 'Head of Southeast Loch on the present-day shoreline (the dossier point lies on land in the raster).', basis: 'interpolated' };
const ALT_FIX = { torpedo: { '21.4,-158.15': 1000, '21.365,-158.07': 560 }, fighter: { '21.4,-158.15': 950, '21.365,-158.09': 720 } };
const A2B = { x: 2080, z: 2560, alt: 38, note: 'East of the Navy Yard: the left turn into Southeast Loch begins.', basis: 'interpolated' };
const WAIANAE_W = { lat: 21.52, lon: -158.19, alt: 1200, note: 'West side of the Waianae Range (as the Akagi torpedo route).', basis: 'interpolated' };
const HALEIWA = { lat: 21.66, lon: -158.12, alt: 2000, note: 'Off Haleiwa (as the Akagi torpedo route).', basis: 'interpolated' };
const NANAKULI = { lat: 21.4, lon: -158.15, alt: 950, note: 'Lualualei / Nanakuli (as the Akagi fighter route).', basis: 'interpolated' };
const G = [
  { id: 'level_akagi', keep: 10, tocT: '06:36', stretch: '07:50:30', nums: [301, 302, 303, 304, 305, 306, 307, 308, 309, 310, 323, 324, 325, 326, 327], counts: [5, 5, 5] },
  { id: 'level_kaga', keep: 5, tocT: '06:36', stretch: '07:51', nums: 301, counts: [5, 5, 4] },
  { id: 'level_soryu', keep: 5, tocT: '06:36', stretch: '07:51:30', nums: 301, counts: [5, 5], lateral: 420 },
  { id: 'level_hiryu', keep: 5, tocT: '06:36', stretch: '07:52', nums: 301, counts: [5, 5] },
  { id: 'torpedo_akagi', keep: 9, add: [A2B, A3], tocT: '06:36', stretch: '07:40', retime: { anchor: '07:02', v: 89, vFinal: 82 }, nums: 311, counts: [6, 6] },
  { id: 'torpedo_kaga', keep: 8, add: [A2B, A3], tocT: '06:36', stretch: '07:40', retime: { anchor: '07:51', v: 85, vFinal: 82 }, nums: [351, 352, 354, 355, 356, 357, 358, 359, 353, 360, 361, 362], counts: [6, 6] },
  { id: 'torpedo_soryu', keep: 7, insert: [[4, WAIANAE_W, '07:48:40']], tocT: '06:36', stretch: '07:40', nums: 311, counts: [4, 4] },
  { id: 'torpedo_hiryu', keep: 7, add: [A2B, A3], insert: [[3, HALEIWA, '07:45:45'], [3, WAIANAE_W, '07:48:55']], tocT: '06:36', stretch: '07:40', nums: 320, counts: [4, 4] },
  { id: 'dive_shokaku', keep: 7, tocT: '06:33', stretch: '07:46', nums: [238, ...Array.from({ length: 25 }, (_, i) => 201 + i)], counts: [9, 9, 8] },
  { id: 'dive_zuikaku', keep: 4, tocT: '06:33', stretch: '07:40', nums: 201, counts: [9, 8, 8] },
  { id: 'fighter_akagi', keep: 6, tocT: '06:31', stretch: '07:45:25', nums: [155, 151, 152, 153, 154, 156, 157, 158, 159] },
  { id: 'fighter_kaga', keep: 4, insert: [[4, NANAKULI, '07:52:00']], tocT: '06:31', stretch: '07:40', nums: [105, 101, 102, 103, 104, 106, 107, 108, 109] },
  { id: 'fighter_soryu', keep: 5, tocT: '06:31', stretch: '07:46', nums: 101 },
  { id: 'fighter_hiryu', keep: 5, tocT: '06:31', stretch: '07:49:15', nums: 101, hold: { lat: 21.484, lon: -158.0375, radius: 2600, alt: 760, until: '07:58:00', note: 'Sweep over Wheeler at 500 m above the field until 07:58 (dossier way-point "leaves the Wheeler area").' } },
  { id: 'fighter_shokaku', keep: 4, tocT: '06:31', stretch: '07:40', nums: 101 },
  { id: 'fighter_zuikaku', keep: 4, tocT: '06:31', stretch: '07:40', nums: 101 },
];
const ROLE = { level_bomber: { type: 'b5n', load: 'bomb800', short: 'level' }, torpedo: { type: 'b5n', load: 'torpedo', short: 'torp' }, dive_bomber: { type: 'd3a', load: 'bomb250', short: 'dive' }, fighter: { type: 'a6m', load: null, short: 'fighter' } };
const TYPE_NAME = { b5n: "B5N2 'Kate'", d3a: "D3A1 'Val'", a6m: "A6M2 'Zero'" };
const CAP = (s) => s[0].toUpperCase() + s.slice(1);
const groups = G.map((g) => {
  const r = RG[g.id], role = ROLE[r.role], prefix = R.markings.tailCodes[r.carrier].prefix;
  const wp = (w, extra = {}) => ({ t: w.t, lat: w.lat, lon: w.lon, alt: w.altM, note: w.note, basis: w.basis, confidence: w.confidence, ...extra });
  let route = r.route.slice(0, g.keep + 1).map((w) => wp(w, { research: true }));
  // altitudes the terrain raster does not allow (the dossier's are modelled): raised to clear the Waianae ridges
  for (const w of route) { const k = `${w.lat},${w.lon}`; if (ALT_FIX[r.role] && ALT_FIX[r.role][k] != null && w.alt < ALT_FIX[r.role][k]) { w.altResearch = w.alt; w.alt = ALT_FIX[r.role][k]; w.basis = `${w.basis}; altitude raised from ${w.altResearch} m to clear the terrain`; } }
  for (const [idx, w, t] of (g.insert || []).slice().reverse()) route.splice(idx, 0, { ...w, t, confidence: 'low' });
  for (const w of g.add || []) route.push({ ...w, t: null, confidence: 'low' });
  // top of climb: the dossier gives 500 m (1,000 m for the fighters) at 06:20 and the cruise altitude at 07:02; the wave is described as
  // flying above the cloud deck (tops about 2,000 m) well before that, so the climb is completed early on the first leg
  const a = route[0], b = route[1], u = (T(g.tocT) - T(a.t)) / (T(b.t) - T(a.t));
  route.splice(1, 0, { t: g.tocT, lat: +lerp(a.lat, b.lat, u).toFixed(4), lon: +lerp(a.lon, b.lon, u).toFixed(4), alt: b.alt, note: 'Top of climb, above the cloud deck.', basis: 'interpolated', confidence: 'low' });
  const nums = Array.isArray(g.nums) ? g.nums : Array.from({ length: r.count }, (_, i) => g.nums + i);
  return {
    id: g.id, carrier: r.carrier, role: r.role, type: role.type, load: role.load, short: role.short, count: r.count, planned: r.planned,
    leader: r.leader, unitName: `${CAP(r.carrier)} ${r.role.replace('_', ' ')} unit`, typeName: TYPE_NAME[role.type],
    tails: nums.map((n) => `${prefix}${n}`), counts: g.counts || null, lateral: g.lateral || 0,
    cruiseAlt: r.cruiseAltM, stretchFrom: g.stretch, retime: g.retime || null, hold: g.hold || null,
    route, researchRoute: r.route.map((w) => ({ t: w.t, lat: w.lat, lon: w.lon, alt: w.altM, hold: !!w.hold, confidence: w.confidence, basis: w.basis })),
    confidence: r.confidence,
  };
});

// ---- torpedo aircraft: [n, target, hit id | null, result, approach, bearing, range, tRelease (misses / lost), note] ---------------
const TB = {
  torpedo_akagi: { approach: 'loch', rows: [
    [1, 'west_virginia', 'hit_west_virginia_1', 'hit', 342, 640, null, 'Murata: first torpedo into West Virginia'],
    [2, 'oklahoma', 'hit_oklahoma_1', 'hit', 322, 620, null, 'first torpedo into Oklahoma'],
    [3, 'west_virginia', 'hit_west_virginia_2', 'hit', 341, 700, null, ''],
    [4, 'oklahoma', 'hit_oklahoma_2', 'hit', 324, 560, null, ''],
    [5, 'west_virginia', 'hit_west_virginia_3', 'hit', 343, 580, null, ''],
    [6, 'oklahoma', 'hit_oklahoma_3', 'hit', 321, 690, null, ''],
    [7, 'west_virginia', 'hit_west_virginia_6', 'hit', 342, 620, null, 'second chutai (Goto)'],
    [8, 'oklahoma', null, 'miss', 325, 600, '07:59:05', 'passes ahead of Oklahoma'],
    [9, 'oklahoma', 'hit_oklahoma_4', 'hit', 323, 540, null, 'strikes at the armour belt as she heels'],
    [10, 'west_virginia', 'hit_west_virginia_7', 'hit', 348, 600, null, 'stern: wrecks the rudder'],
    [11, 'oklahoma', null, 'miss', 320, 720, '07:59:50', 'passes astern of Oklahoma'],
    [12, 'west_virginia', null, 'miss', 344, 560, '08:00:05', 'passes ahead of West Virginia'],
  ] },
  torpedo_hiryu: { approach: 'loch', rows: [
    [1, 'west_virginia', 'hit_west_virginia_4', 'hit', 341, 650, null, 'Matsumura'],
    [2, 'west_virginia', 'hit_west_virginia_5', 'hit', 343, 610, null, 'Oku: the hit photographed by Matsumura\'s observer'],
    [3, 'oklahoma', null, 'miss', 323, 640, '07:58:40', ''],
    [4, 'oklahoma', null, 'miss', 326, 580, '07:58:56', ''],
    [5, 'helena', null, 'miss', 106, 470, '07:58:50', 'Kadono, after orbiting north of Ewa: 1010 Dock, misses ahead of Helena', 'kadono'],
    [6, 'helena', null, 'miss', 104, 480, '07:59:06', '', 'kadono'],
    [7, 'helena', null, 'miss', 108, 460, '07:59:24', '', 'kadono'],
    [8, 'helena', null, 'miss', 105, 490, '07:59:42', 'runs into the dock', 'kadono'],
  ] },
  torpedo_kaga: { approach: 'loch', rows: [
    [1, 'oklahoma', 'hit_oklahoma_5', 'hit', 323, 600, null, 'Kitajima: last hit on Oklahoma, above the belt'],
    [2, 'oklahoma', null, 'miss', 321, 660, '08:00:14', ''],
    [3, 'west_virginia', null, 'miss', 344, 600, '08:00:40', ''],
    [4, 'oklahoma', null, 'miss', 325, 560, '08:00:56', ''],
    [5, 'oklahoma', null, 'lost', 322, 600, '08:02:00', 'AII-356: shot down in Southeast Loch before release', { style: 'dive', point: [1250, 1010], research: { lat: 21.3562, lon: -157.9432, t: '08:02' }, cause: 'anti-aircraft fire from ships in Southeast Loch and the Navy Yard' }],
    [6, 'oklahoma', null, 'miss', 324, 620, '08:01:26', ''],
    [7, 'california', null, 'lost', 296, 600, '08:02:05', 'shot down before release; falls in the channel off Avocet\'s berth', { style: 'dive', point: [103, 869], targetId: 'avocet', hit: 'hit_avocet_1', research: { lat: null, lon: null, t: '08:04' }, cause: 'anti-aircraft fire (Avocet and ships at 1010 Dock); crash site not identified in the dossier - placed where the ships dossier logs a crash' }],
    [8, 'nevada', 'hit_nevada_2', 'hit', 296, 450, null, 'the last torpedo hit of the attack; the aircraft is shot down by Nevada', { style: 'dive', after: 2.2, point: [1214, -75], targetId: 'nevada', hit: 'hit_nevada_1', research: { lat: 21.3668, lon: -157.9472, t: '08:03' }, cause: "Nevada's guns, just after release; fell close off her port quarter" }],
    [9, 'california', null, 'lost', 296, 600, '08:03:00', 'AII-353: hit before release, crashes on the Naval Hospital grounds', { style: 'glide', point: [-747, 1727], via: [150, 1150], research: { lat: 21.3465, lon: -157.965, t: '08:03' }, cause: 'anti-aircraft fire; crashed and burned at the Naval Hospital' }],
    [10, 'california', 'hit_california_1', 'hit', 293, 640, null, 'frame 52'],
    [11, 'california', null, 'miss', 298, 560, '08:04:46', 'passes astern of California'],
    [12, 'oklahoma', null, 'lost', 322, 600, '08:05:00', 'shot down inbound over the entrance; crashes north of Fort Weaver', { style: 'dive', point: [-2799, 3539], early: true, via: [-3900, 4700], research: { lat: 21.333, lon: -157.987, t: '08:05' }, cause: 'anti-aircraft fire; crashed on land west of the harbor' }],
  ] },
  torpedo_soryu: { approach: 'utah', rows: [
    [1, 'helena', 'hit_helena_1', 'hit', 106, 470, null, 'Nagai: runs under Oglala into Helena', 'nagai'],
    [2, 'utah', 'hit_utah_1', 'hit', 125, 460, null, 'first torpedo hit of the raid'],
    [3, 'raleigh', 'hit_raleigh_1', 'hit', 121, 520, null, ''],
    [4, 'utah', null, 'miss', 127, 450, '07:55:56', 'passes ahead of Utah'],
    [5, 'raleigh', null, 'miss', 119, 520, '07:56:12', 'passes between Raleigh and Detroit, buries itself in the mud of Ford Island'],
    [6, 'utah', 'hit_utah_2', 'hit', 124, 470, null, ''],
    [7, 'utah', null, 'miss', 128, 440, '07:57:00', 'passes astern of Utah'],
    [8, 'california', 'hit_california_2', 'hit', 298, 600, null, 'Mori: holds his torpedo at 1010 Dock, circles, second run on California (frame 101)', 'mori'],
  ] },
};
const torpedo = [];
for (const [gid, t] of Object.entries(TB)) for (const r of t.rows) {
  const [n, target, hit, result, bearing, range, tRel, note, x] = r;
  const depth = hit === 'hit_helena_1' ? 5.6 : undefined;      // set deep: it ran under Oglala
  const fam = typeof x === 'string' ? x : t.approach;
  torpedo.push({ group: gid, n, target, hit, result, approach: fam, bearing, range, depth, tRelease: tRel, note, loss: x && typeof x === 'object' ? x : null,
    basis: hit ? 'hit time and place from research/us_ships.json; attribution illustrative (research/wave1.json illustrativeAllocationByCarrier)' : 'interpolated', confidence: hit ? 'medium' : 'low' });
}

// ---- level bombers: ten chutai ----------------------------------------------------------------------------------------------------
const egA = RG.level_akagi.egress.slice(0, 4).map((w) => ({ lat: w.lat, lon: w.lon, alt: w.altM, t: w.t, note: w.note }));
const level = {
  runHeading: 50, alt: 3000, speed: 76, runLength: 3400,
  note: 'Run-in along the present-day axis of Battleship Row (051.5 deg from the ship headings; the dossier says about 045). Every chutai releases on its leader.',
  chutai: [
    { id: 'akagi_1', group: 'level_akagi', members: [1, 2, 3, 4, 5], runs: [{ abort: true, tHit: '08:02:50', target: 'tennessee', note: "Fuchida's chutai: cloud over the aim point, no release (first run)" }, { via: egA, target: 'maryland', hits: ['hit_maryland_1', 'hit_maryland_2'], ground: ['auto', 'auto'], note: 'second run: Maryland; two hits claimed, two bombs burrow into Ford Island (Zimm)' }], basis: 'Fuchida narrative; hits from us_ships', confidence: 'medium' },
    { id: 'akagi_2', group: 'level_akagi', members: [6, 7, 8, 9, 10], runs: [{ tHit: '08:03:00', target: 'tennessee', hits: [], note: 'near misses around the Tennessee / West Virginia pair' }], basis: 'interpolated: target and time of this chutai are not established', confidence: 'low' },
    { id: 'akagi_3', group: 'level_akagi', members: [11, 12, 13, 14, 15], runs: [{ target: 'arizona', near: ['hit_arizona_1'], hits: [], note: 'near misses between Arizona and Vestal and off the port quarter' }], basis: 'interpolated attribution of a documented near miss', confidence: 'low' },
    { id: 'kaga_1', group: 'level_kaga', members: [1, 2, 3, 4, 5], runs: [{ target: 'arizona', hits: ['hit_arizona_2', 'hit_vestal_1', 'hit_vestal_2'], dud: ['hit_vestal_2'], note: 'pattern walks from amidships to the stern of Arizona and across Vestal (r5: Vestal\'s aft hit passed out through her bottom - research/wave1.md sec. 6 - drawn as a dud strike)' }], basis: 'research attribution (Kaga: Arizona aft, Vestal)', confidence: 'medium' },
    { id: 'kaga_2', group: 'level_kaga', members: [6, 7, 8, 9, 10], runs: [{ dt: 9, target: 'tennessee', hits: [], note: 'near misses, Tennessee / West Virginia' }], basis: 'interpolated', confidence: 'low' },
    { id: 'kaga_3', group: 'level_kaga', members: [11, 12, 13, 14], runs: [{ dt: 18, target: 'maryland', hits: [], note: 'near misses, Maryland / Oklahoma' }], basis: 'interpolated', confidence: 'low' },
    { id: 'hiryu_1', group: 'level_hiryu', members: [1, 2, 3, 4, 5], runs: [{ target: 'arizona', hits: ['hit_arizona_3'], magazine: 'hit_arizona_4', note: "Kusumi's chutai: the bomb beside Turret II that reaches the forward magazines" }], basis: 'research attribution (NHHC, De Virgilio)', confidence: 'medium' },
    { id: 'hiryu_2', group: 'level_hiryu', members: [6, 7, 8, 9, 10], runs: [{ dt: 12, target: 'nevada', hits: [], note: 'near misses off Nevada' }], basis: 'interpolated: target not established', confidence: 'low' },
    { id: 'soryu_1', group: 'level_soryu', members: [1, 2, 3, 4, 5], runs: [{ target: 'west_virginia', hits: ['hit_west_virginia_8', 'hit_west_virginia_9'], dud: ['hit_west_virginia_8', 'hit_west_virginia_9'], note: 'West Virginia: two duds, through the foretop and on Turret III (r5: wave1.md sec. 6 has both as duds)' }], basis: 'research: Soryu or Kaga (unresolved)', confidence: 'low' },
    { id: 'soryu_2', group: 'level_soryu', members: [6, 7, 8, 9, 10], runs: [{ target: 'tennessee', hits: ['hit_tennessee_1', 'hit_tennessee_2'], lowOrder: ['hit_tennessee_2'], note: 'Tennessee: Turret II centre gun, Turret III roof (r5: low-order, wave1.md sec. 6)' }], basis: 'research: Soryu or Kaga (unresolved)', confidence: 'low' },
  ],
};

// ---- dive bombers ---------------------------------------------------------------------------------------------------------------------
const dive = { releaseAlt: 450, diveAngle: 55, interval: 2.7, shotaiGap: 4.5, elements: [
  { id: 'shokaku_ford', group: 'dive_shokaku', members: [1, 9], base: 'ford_island_nas', diveHeading: 225, rollInAlt: 3000, tFirst: '07:55:00', breakIndex: -2,
    targets: ['pt:-335,968:ground:seaplane ramp, south end of Ford Island - the first bomb on Pearl Harbor', 'ford_hangar_6', 'row:ford_island_nas:0', 'ford_hangar_6', 'row:ford_island_nas:1', 'ford_hangar_38', 'ford_hangar_6', 'row:ford_island_nas:2', 'ford_hangar_54'],
    strafe: { base: 'ford_island_nas', dir: 280 }, egress: 'west', ewa: [1, 2, 3], basis: 'research (CINCPAC: about nine from the north-east; first bomb 07:55 at the seaplane ramp, Hangar 6 burned)', confidence: 'medium' },
  { id: 'shokaku_hickam', group: 'dive_shokaku', members: [10, 26], base: 'hickam_field', diveHeading: 330, rollInAlt: 3200, tFirst: '07:56:30', breakIndex: -2,
    targets: ['hickam_air_depot_hangar', 'hickam_hangar_15_17', 'hickam_hangar_11_13', 'hickam_air_depot_hangar', 'row:hickam_field:1', 'hickam_hangar_7_9', 'hickam_barracks_mess_hall', 'row:hickam_field:0', 'hickam_hangar_15_17', 'hickam_hangar_3_5', 'row:hickam_field:2', 'hickam_air_depot_hangar', 'hickam_hangar_11_13', 'row:hickam_field:4', 'hickam_barracks_mess_hall', 'hickam_hangar_7_9', 'row:hickam_field:3'],
    strafe: { base: 'hickam_field', dir: 57 }, egress: 'west', basis: 'research (seventeen from the south-east: Hawaiian Air Depot, hangar line, then strafing); the dossier gives 07:55, the swing round east of the harbor needs until about 07:56:30', confidence: 'medium' },
  { id: 'zuikaku_east', group: 'dive_zuikaku', members: [1, 13], base: 'wheeler_field', diveHeading: 250, rollInAlt: 3400, tFirst: '07:51:00',
    targets: ['wheeler_hangar_1', 'wheeler_hangar_3', 'wheeler_hangar_2', 'row:wheeler_field:0', 'wheeler_barracks_west', 'wheeler_hangar_3', 'row:wheeler_field:2', 'wheeler_hangar_1', 'row:wheeler_field:4', 'wheeler_barracks_centre', 'wheeler_hangar_4', 'row:wheeler_field:1', 'row:wheeler_field:7'],
    strafe: { base: 'wheeler_field', dir: 250 }, egress: 'kunia', ewa: [1, 2, 3], basis: 'research (hangar line from the east and the west; Hangars 1 and 3, barracks)', confidence: 'medium' },
  { id: 'zuikaku_west', group: 'dive_zuikaku', members: [14, 25], base: 'wheeler_field', diveHeading: 70, rollInAlt: 3400, tFirst: '07:51:55',
    targets: ['wheeler_hangar_2', 'row:wheeler_field:3', 'wheeler_hangar_1', 'row:wheeler_field:5', 'wheeler_barracks_east', 'wheeler_hangar_3', 'row:wheeler_field:0', 'wheeler_hangar_4', 'row:wheeler_field:6', 'wheeler_barracks_centre', 'row:wheeler_field:2', 'wheeler_hangar_2'],
    strafe: { base: 'wheeler_field', dir: 70 }, egress: 'kunia', basis: 'research (second group from the west)', confidence: 'medium' },
] };

// ---- fighters ----------------------------------------------------------------------------------------------------------------------------
const fighters = { stagger: 3.4, shotaiGap: 6, plans: [
  { group: 'fighter_akagi', phases: [{ base: 'ewa_mcas', tFirst: '07:55:00', passes: 4, dir: 120 }, { base: 'hickam_field', tFirst: '08:07:00', passes: 5, dir: 57 }], egress: 'west' },
  { group: 'fighter_kaga', phases: [{ base: 'ewa_mcas', tFirst: '07:56:00', passes: 3, dir: 120 }, { base: 'hickam_field', tFirst: '08:08:00', passes: 3, dir: 57 }, { base: 'ford_island_nas', tFirst: null, passes: 2, dir: 100 }], egress: 'west' },
  { group: 'fighter_soryu', phases: [{ base: 'wheeler_field', tFirst: '07:53:00', passes: 6, dir: 250 }, { base: 'ewa_mcas', tFirst: '08:08:30', passes: 3, dir: 120, via: 'kunia' }], egress: 'west' },
  { group: 'fighter_hiryu', phases: [{ base: 'ewa_mcas', tFirst: '08:01:30', passes: 4, dir: 300, via: 'kunia' }], egress: 'west' },
  { group: 'fighter_shokaku', phases: [{ base: 'kaneohe_nas', tFirst: '07:48:20', passes: 8, dir: 117 }], egress: 'windward', bellows: { member: 5, tFirst: '08:30:00', dir: 223, note: 'the single fighter that strafed the tent area at Bellows about 08:30 (carrier not established)' } },
  { group: 'fighter_zuikaku', phases: [{ base: 'kaneohe_nas', tFirst: '07:48:40', passes: 8, dir: 117 }], egress: 'windward' },
] };

const losses = [
  { ac: 'w1_akagi_fighter_05', kind: 'crash', t: '08:09:55', style: 'glide', approach: 150, point: { lat: 21.3215, lon: -157.959 }, surface: 'building', research: { t: '08:10', lat: 21.3215, lon: -157.959 }, cause: 'PO1c Takeshi Hirano (AI-154): hit by Army ground fire and USS Helm; tried to put down at Fort Kamehameha, clipped palm trees and struck Building 52', basis: 'research', confidence: 'medium' },
  { ac: 'w1_kaga_fighter_08', kind: 'crash', t: '08:12:30', style: 'dive', approach: 62, point: [640, 760], research: { t: null }, cause: 'PO2c Seinoshin Sano: failed to return, believed anti-aircraft fire; time and place not established - placed in the channel between Ford Island and the Navy Yard', basis: 'interpolated', confidence: 'low' },
  { ac: 'w1_kaga_fighter_09', kind: 'ditch', t: '08:14:00', point: { lat: 21.262, lon: -158.165 }, research: { t: null }, cause: 'PO2c Toru Haneda: failed to return, believed anti-aircraft fire; time and place not established - shown damaged over Hickam and ditching off Barbers Point', basis: 'interpolated', confidence: 'low' },
  { ac: 'w1_shokaku_dive_26', kind: 'ditch', t: '09:24:00', research: { t: null }, cause: 'failed to return: lost at sea on the way back to Shokaku (Lansdale)', basis: 'research (place interpolated)', confidence: 'low' },
];

const out = {
  meta: {
    title: 'First wave: choreography parameters', generatedBy: 'tools/w1-data.mjs (from research/wave1.json, research/kido_butai.json and the ships hit timeline)',
    note: 'Times are Hawaii time of 7 December 1941. Way-points with "research": true are copied from the dossier; everything with "basis": "interpolated" is this reconstruction\'s own. Hit times and places are those of research/us_ships.json as laid out by the ships system (data/ships.json) so that weapon and damage coincide.',
  },
  launch: { tStart: '06:00:00', carrierOffsetS: { akagi: 0, kaga: 9, soryu: 4, hiryu: 13, shokaku: 6, zuikaku: 16 }, interval: { a6m: 11.5, bomb800: 24.5, torpedo: 26.5, bomb250: 20.5 }, deckFrom: '05:26:00', wodMs: 25,
    formUp: { radius: { level_bomber: 3000, torpedo: 3500, dive_bomber: 4000, fighter: 2600 }, speed: { b5n: 62, d3a: 66, a6m: 72 }, start: '06:01:00' },
    note: 'Order on each deck: fighters, then level or dive bombers, then torpedo planes (kido_butai.json launchOps). Wind over deck 25 m/s = 24 kn of ship + the ENE wind of 13 m/s at the launch position.', basis: 'research/kido_butai.json launchOps; intervals estimated', confidence: 'medium' },
  home: { rv: { lat: R.meta.rendezvous.lat, lon: R.meta.rendezvous.lon, alt: R.meta.rendezvous.altM }, rvFrom: '08:03:00', firstTrap: { akagi: '10:10:00', kaga: '10:11:30', soryu: '10:13:00', hiryu: '10:14:30', shokaku: '10:16:00', zuikaku: '10:17:30' }, interval: 45, speed: 70,
    order: ['torpedo', 'level_bomber', 'dive_bomber', 'fighter'],
    corridors: {
      west: [{ lat: 21.3, lon: -158.13, alt: 700 }, { lat: 21.45, lon: -158.265, alt: 1000 }, { lat: 21.6, lon: -158.345, alt: 1000 }],
      kunia: [{ lat: 21.4, lon: -158.045, alt: 650 }, { lat: 21.3, lon: -158.13, alt: 700 }, { lat: 21.45, lon: -158.265, alt: 1000 }, { lat: 21.6, lon: -158.345, alt: 1000 }],
      levelNE: [{ lat: 21.39, lon: -157.93, alt: 3000 }, { lat: 21.5, lon: -158.1, alt: 2500 }, { lat: 21.62, lon: -158.32, alt: 1500 }],
      windward: [{ lat: 21.56, lon: -157.82, alt: 600 }, { lat: 21.74, lon: -157.95, alt: 1000 }, { lat: 21.76, lon: -158.2, alt: 1000 }],
    },
    fuchida: { observeFrom: '08:16:00', until: '10:00:00', center: { lat: 21.362, lon: -157.962 }, radius: 5200, alt: 3500, rvUntil: '11:38:00', tTrap: '13:00:00', note: 'Fuchida stays over the harbor to observe the second wave, leaves about 10:00 and is the last aircraft aboard at about 13:00 (dossier); the wait at the rendezvous is interpolated.' },
    note: 'Rendezvous 20 nm, 340 deg from Kaena Point at 1,000 m; fighters join the bombers for navigation; first landings 10:10. One return formation per carrier.', basis: 'research (plan); routes and times modelled', confidence: 'low' },
  groups, hits, torpedo: { releaseAlt: 20, releaseSpeedKn: 160, steady: 3, approaches: {
    loch: { note: 'Akagi, Kaga and Matsumura\'s Hiryu aircraft: over Hickam, left turn at the head of Southeast Loch, down the loch.' },
    utah: { note: 'Soryu: from the west over Pearl City against the carrier berths.' },
    nagai: { via: [[-1750, 250]], note: 'passes up Utah, swings round the west side of Ford Island and across its south end to 1010 Dock' },
    mori: { via: [[-1750, 250], [-300, 1010, 45], [1700, 4300, 120], [2080, 2560, 70]], holdAt: 2, passAfter: { hit: 'hit_helena_1', dt: 75 }, note: 'follows Nagai, holds his torpedo, circles over the Navy Yard and comes down Southeast Loch against California' },
    kadono: { breakAt: 'North of Ewa', holdAt: 0, via: [[-9300, 2600, 300], [-4200, 250, 90], [-1750, 420, 50]], note: 'orbits north of Ewa, then across the south end of Ford Island against 1010 Dock' },
  }, aircraft: torpedo },
  level, dive, fighters, losses,
  signals: R.signals.map((s) => ({ t: s.t, signal: s.signal, meaning: s.meaning, confidence: s.confidence })),
};
fs.writeFileSync(path.join(ROOT, 'data/wave1.json'), JSON.stringify(out, null, 1));
console.log(`data/wave1.json written: ${groups.length} groups, ${groups.reduce((a, g) => a + g.count, 0)} aircraft, ${torpedo.length} torpedo aircraft, ${level.chutai.length} chutai, ${Object.keys(hits).length} ship hits`);
