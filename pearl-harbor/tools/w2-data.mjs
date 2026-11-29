#!/usr/bin/env node
// Second wave: bake data/wave2.json from research/wave2.json (routes, groups, losses) + the ships system's hit
// timeline (documented second-wave hits) + the choreography parameters below (the tunables of src/systems/battle/wave2*.js).
//
//   node --import ./tools/node-three.mjs tools/w2-data.mjs            # writes data/wave2.json
//
// Everything marked basis 'interpolated' is a choice of this reconstruction, not of the record.
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { T, fmtClock } from '../src/core/timeutil.js';

const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/wave2.json'), 'utf8'));
const INS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/installations.json'), 'utf8'));
const app = await createNodeApp({ requireTerrain: true });
const fleet = await createFleet(app);
const clock = (t) => fmtClock(t, true);
const row = (id) => { const r = INS.parkingRows.find((p) => p.id === id); if (!r) throw new Error('no parking row ' + id); return { x: r.x, z: r.z, heading: r.headingDeg, length: r.length }; };
const obj = (id) => { const o = INS.objects.find((p) => p.id === id); if (!o) throw new Error('no object ' + id); return o; };

// ---- groups ----------------------------------------------------------------------------------------------------------
const G = {
  w2_level_zuikaku: { key: 'zuikaku_level', n0: 1, type: 'b5n', role: 'level_bomber', chutai: [9, 9, 9], tail: ['EII-3', 1], load: 'bomb250', dropLast: 1, chutaiDelayS: [0, 75, 150], backFrom: 0, name: "Zuikaku level bombers (6th Attack Unit)" },
  w2_level_shokaku_kaneohe: { key: 'shokaku_level', n0: 1, type: 'b5n', role: 'level_bomber', chutai: [9, 9], tail: ['EI-3', 1], load: 'bomb250', dropLast: 1, chutaiDelayS: [0, 180], backFrom: 0, name: 'Shokaku level bombers, 1st and 2nd divisions (Kaneohe)' },
  w2_level_shokaku_ford: { key: 'shokaku_level', n0: 19, type: 'b5n', role: 'level_bomber', chutai: [9], tail: ['EI-3', 19], load: 'bomb250', dropLast: 2, chutaiDelayS: [0], backFrom: 0, name: 'Shokaku level bombers, 3rd division (Ford Island)' },
  w2_dive_soryu: { key: 'soryu_dive', n0: 1, type: 'd3a', role: 'dive_bomber', chutai: [9, 8], tail: ['BI-2', 31], load: 'bomb250', timeShiftS: 0, hold: { x: 2600, z: -500, r: 2600 }, name: 'Soryu dive bombers (11th Attack Unit)' },
  w2_dive_kaga: { key: 'kaga_dive', n0: 1, type: 'd3a', role: 'dive_bomber', chutai: [9, 9, 8], tail: ['AII-2', 1], load: 'bomb250', timeShiftS: -180, hold: { x: 3300, z: 300, r: 3000 }, name: 'Kaga dive bombers (14th Attack Unit)',
    shiftBasis: 'interpolated: Kaga flies second in the dive-bomber stream (research: last, 4.5 min behind Soryu, modelled, low confidence) so that her aircraft can deliver the first hits on Nevada at the times of the ships timeline (09:00:14 on)' },
  w2_dive_hiryu: { key: 'hiryu_dive', n0: 1, type: 'd3a', role: 'dive_bomber', chutai: [9, 8], tail: ['BII-2', 31], load: 'bomb250', timeShiftS: 90, hold: { x: 2900, z: -1500, r: 2400 }, name: 'Hiryu dive bombers (12th Attack Unit)', shiftBasis: 'interpolated: one slot back in the stream (see Kaga)' },
  w2_dive_akagi: { key: 'akagi_dive', n0: 1, type: 'd3a', role: 'dive_bomber', chutai: [9, 9], tail: ['AI-2', 1], load: 'bomb250', timeShiftS: 90, hold: { x: 300, z: -2600, r: 2600 }, name: 'Akagi dive bombers (13th Attack Unit)', shiftBasis: 'interpolated: one slot back in the stream (see Kaga)' },
  w2_fighter_akagi: { key: 'akagi_ftr', n0: 1, type: 'a6m', role: 'fighter', chutai: [9], tail: ['AI-1', 1], load: null, backFrom: 0, name: 'Akagi fighters (1st Fighter Combat Unit)' },
  w2_fighter_kaga: { key: 'kaga_ftr', n0: 1, type: 'a6m', role: 'fighter', chutai: [9], tail: ['AII-1', 1], load: null, backFrom: 0, name: 'Kaga fighters' },
  w2_fighter_soryu: { key: 'soryu_ftr', n0: 1, type: 'a6m', role: 'fighter', chutai: [9], tail: ['BI-1', 51], load: null, backFrom: 0, backHoldFrom: '09:16:00', name: 'Soryu fighters' },
  w2_fighter_hiryu: { key: 'hiryu_ftr', n0: 1, type: 'a6m', role: 'fighter', chutai: [8], tail: ['BII-1', 11], load: null, backFrom: 0, name: 'Hiryu fighters' },
};
const ORDER = ['w2_fighter_akagi', 'w2_dive_akagi', 'w2_fighter_kaga', 'w2_dive_kaga', 'w2_fighter_soryu', 'w2_dive_soryu', 'w2_fighter_hiryu', 'w2_dive_hiryu', 'w2_level_shokaku_kaneohe', 'w2_level_shokaku_ford', 'w2_level_zuikaku'];
const KNOWN = { // tail codes / crews named by the research (everything else is numbered in sequence: basis interpolated)
  w2_level_zuikaku: { 0: { tail: 'EII-301', crew: 'Lt Cdr Shigekazu Shimazaki (wave commander)' } },
  w2_level_shokaku_kaneohe: { 0: { crew: 'Lt Tatsuo Ichihara' } }, w2_level_shokaku_ford: { 0: { crew: 'Lt Yoshiaki Irikiin (name as recalled)' } },
  w2_dive_soryu: { 0: { tail: 'BI-231', crew: 'Lt Cdr Takashige Egusa (dive-bomber leader of the wave)' } }, w2_dive_hiryu: { 0: { crew: 'Lt Michio Kobayashi' } },
  w2_dive_akagi: { 0: { crew: 'Lt Takehiko Chihaya (observer), PO1c Kiyoto Furuta (pilot)' }, 9: { crew: 'Lt Zenji Abe' } },
  w2_dive_kaga: { 0: { crew: 'Lt Saburo Makino, WO Sueo Sukida' } },
  w2_fighter_akagi: { 0: { tail: 'AI-102', crew: 'Lt Saburo Shindo (fighter leader of the wave)' }, 1: { tail: 'AI-101' } },
  w2_fighter_kaga: { 0: { crew: 'Lt Yasushi Nikaido' }, 4: { crew: 'PO1c Ippei Goto' }, 7: { crew: 'PO1c Tomio Inanaga' } },
  w2_fighter_soryu: { 0: { tail: 'BI-151', crew: 'Lt Fusata Iida' }, 3: { crew: 'Lt (jg) Iyozo Fujita' }, 5: { crew: 'PO1c Takashi Atsumi' }, 8: { crew: 'PO2c Saburo Ishii' } },
  w2_fighter_hiryu: { 0: { crew: 'Lt Sumio Nono' }, 7: { tail: 'BII-120', crew: 'PO1c Shigenori Nishikaichi' } },
};
const wp = (r) => ({ t: r.t, lat: r.lat, lon: r.lon, alt: r.altM, note: r.note, basis: r.basis, confidence: r.confidence });
const kmBetween = (a, b) => Math.hypot((a.lat - b.lat) * 110.75, (a.lon - b.lon) * 111.32 * Math.cos(a.lat * Math.PI / 180));
function markHolds(list) { // research rule: consecutive waypoints implying less than about 60 kn are a holding orbit
  for (let i = 0; i + 1 < list.length; i++) { const dt = T(list[i + 1].t) - T(list[i].t), v = (kmBetween(list[i], list[i + 1]) * 1000) / Math.max(1, dt); if (v < 40 && dt > 60) list[i].hold = true; }
  return list;
}
const groups = ORDER.map((id) => {
  const r = R.groups.find((g) => g.id === id), c = G[id];
  if (!r) throw new Error('research group missing: ' + id);
  if (c.chutai.reduce((a, b) => a + b, 0) !== r.count) throw new Error(`${id}: chutai ${c.chutai} != research count ${r.count}`);
  const route = markHolds(r.route.map(wp)), egress = markHolds(r.egress.map(wp));
  route[0].launch = true; egress[egress.length - 1].recovery = true;
  let backFrom = c.backFrom;
  if (backFrom == null) backFrom = egress.findIndex((e) => Math.abs(e.lat - R.meta.rendezvous.lat) < 1e-3 && Math.abs(e.lon - R.meta.rendezvous.lon) < 1e-3);
  return {
    id, key: c.key, firstNumber: c.n0, carrier: r.carrier, type: c.type, role: c.role, count: r.count, planned: r.planned, chutai: c.chutai, name: c.name, unit: r.unit, leader: r.leader,
    tailPrefix: c.tail[0], tailStart: c.tail[1], known: KNOWN[id] || {}, load: c.load, cruiseAlt: r.cruiseAltM, timeShiftS: c.timeShiftS || 0, shiftBasis: c.shiftBasis || null,
    chutaiDelayS: c.chutaiDelayS || null, dropLast: c.dropLast || 0, deployIndex: 4, hold: c.hold || null, backFrom, backHoldFrom: c.backHoldFrom || (c.role === 'dive_bomber' ? '09:08:00' : null),
    route, egress, recovery: egress[egress.length - 1].t, confidence: r.confidence, researchNote: r.note,
  };
});

// ---- level bombing ---------------------------------------------------------------------------------------------------
const B = (id, dx = 0, dz = 0) => { const o = obj(id); return { x: o.x + dx, z: o.z + dz, y: o.y, object: id }; };
const level = {
  speedKn: 138, stickIntervalS: 0.3, secondBombS: 0.4, humanDelayS: 0.35,
  runs: [
    { group: 'w2_level_zuikaku', chutai: 0, tHit: '09:00:00', heading: 319, alt: 2500, aim: B('hickam_hangar_15_17', -30, 20), base: 'hickam_field', load: [['bomb250', 2]], what: 'hangar line and Hawaiian Air Depot', basis: 'research time and target area (low); aim point and load interpolated' },
    { group: 'w2_level_zuikaku', chutai: 1, tHit: '09:01:15', heading: 319, alt: 2500, aim: B('hickam_barracks_mess_hall'), base: 'hickam_field', load: [['bomb250', 1], ['bomb60', 6]], what: 'consolidated barracks and parade ground', basis: 'research time and target area (low); aim point and load interpolated' },
    { group: 'w2_level_zuikaku', chutai: 2, tHit: '09:02:30', heading: 319, alt: 2500, aim: B('hickam_fire_station', 20, -15), base: 'hickam_field', load: [['bomb250', 1], ['bomb60', 6]], what: 'baseball diamond, guardhouse, fire station', basis: 'research time and target area (low); aim point and load interpolated' },
    { group: 'w2_level_shokaku_kaneohe', chutai: 0, tHit: '08:56:00', heading: 211, alt: 2500, aim: B('kaneohe_hangar_1'), base: 'kaneohe_nas', load: [['bomb250', 1], ['bomb60', 6]], what: 'Hangar 1 and the seaplane ramp', basis: 'research (medium for the hits on Hangar 1; time reconstructed)', fire: { object: 'kaneohe_hangar_1', radius: 34, plume: 420, hours: 3 } },
    { group: 'w2_level_shokaku_kaneohe', chutai: 1, tHit: '08:59:00', heading: 211, alt: 2500, aim: B('kaneohe_hangar_2', -40, 95), base: 'kaneohe_nas', load: [['bomb250', 1], ['bomb60', 6]], what: 'hangar line, ramp and the bay alongside', basis: 'research (low); aim point interpolated' },
    { group: 'w2_level_shokaku_ford', chutai: 0, tHit: '09:02:30', heading: 323, alt: 2500, aim: B('ford_hangar_6', 70, 95), base: 'ford_island_nas', load: [['bomb250', 2]], what: 'south-east Ford Island beside Hangar 6 and the water off the seaplane ramps (no hangar destroyed)', basis: 'research (low); aim point interpolated' },
  ],
};

// ---- dive bombing ------------------------------------------------------------------------------------------------------
// documented hits: the ships system's timeline (from research/us_ships.json).  Each is delivered by one aircraft of the named unit.
const DOC_UNIT = { nevada: 'w2_dive_kaga', helm: 'w2_dive_kaga', new_orleans: 'w2_dive_soryu', rigel: 'w2_dive_soryu', ramapo: 'w2_dive_soryu', cummings: 'w2_dive_soryu', pennsylvania: 'w2_dive_soryu', cassin: 'w2_dive_soryu', downes: 'w2_dive_soryu',
  helena: 'w2_dive_hiryu', dobbin: 'w2_dive_hiryu', yfd_2: 'w2_dive_hiryu', shaw: 'w2_dive_hiryu', pyro: 'w2_dive_hiryu', honolulu: 'w2_dive_hiryu', raleigh: 'w2_dive_akagi', curtiss: 'w2_dive_akagi' };
const HDG = { nevada: 245, helm: 200, california: 248, new_orleans: 240, rigel: 240, ramapo: 240, cummings: 240, san_francisco: 240, pennsylvania: 241, cassin: 241, downes: 241, helena: 244, dobbin: 269, yfd_2: 242, shaw: 242, pyro: 262, honolulu: 237, st_louis: 237,
  raleigh: 264, detroit: 264, curtiss: 267, medusa: 267, tangier: 260, aylwin: 255, patterson: 255, maryland: 250, tennessee: 250, west_virginia: 250 };
const jobs = {};
for (const id of ORDER) if (G[id].role === 'dive_bomber') jobs[id] = [];
const W0 = T('08:55'), W1 = T('09:25');
const undeliverable = [];
let crashHit = null;
for (const h of fleet.hits) {
  if (h.t < T('08:30')) continue;
  if (h.kind === 'magazine') continue;
  if (h.kind === 'crash') { if (h.targetId === 'curtiss' && h.t > W0) crashHit = h; else undeliverable.push({ t: clock(h.t), target: h.targetId, kind: h.kind, note: h.note, why: 'not an aircraft of the second wave' }); continue; }
  if (h.t < W0 || h.t > W1 || !DOC_UNIT[h.targetId]) { undeliverable.push({ t: clock(h.t), target: h.targetId, kind: h.kind, note: h.note, why: h.t < W0 ? 'before the second wave reaches the harbor (08:54 attack order)' : 'no unit assigned' }); continue; }
  jobs[DOC_UNIT[h.targetId]].push({ t: clock(h.t), target: h.targetId, local: h.local.map((v) => +v.toFixed(2)), pos: h.pos.map((v) => +v.toFixed(1)), result: h.kind === 'bomb' ? 'hit' : 'near_miss', doc: { hitId: h.id, kind: h.kind, note: h.note || '' }, basis: 'documented (ships timeline from research/us_ships.json)', confidence: h.confidence || 'medium' });
}
// fillers: the aircraft of each unit that scored nothing the record lists.  side: +1 starboard / -1 port; off: metres outboard of the side; along: fraction of the length (+ = aft)
const F = (t, target, side, off, along, result = 'near_miss', extra = {}) => ({ t, target, side, off, along, result, basis: 'interpolated', confidence: 'low', ...extra });
jobs.w2_dive_kaga.push(
  F('09:00:28', 'nevada', 1, 22, -0.2, 'near_miss', { note: 'first bombs miss close aboard on both sides (research)' }), F('09:00:42', 'nevada', -1, 30, 0.1, 'near_miss'),
  F('09:01:30', 'nevada', 1, 38, 0.3), F('09:01:52', 'nevada', -1, 70, -0.5, 'miss'), F('09:02:45', 'nevada', 1, 18, -0.42), F('09:03:38', 'nevada', -1, 26, 0.4), F('09:04:30', 'nevada', 1, 45, 0.15),
  F('09:05:30', 'nevada', -1, 12, -0.47, 'near_miss', { note: 'the sixth hit forward of some accounts, taken as a near miss (the damage survey supports five)' }),
  F('09:05:52', 'nevada', 1, 30, 0.45, 'near_miss', { loss: 22 }), F('09:06:25', 'nevada', -1, 55, 0.2, 'miss'),
  F('09:05:40', 'maryland', -1, 60, -0.55, 'near_miss', { note: 'Battleship Row: near misses only (research)' }), F('09:06:15', 'tennessee', -1, 85, 0.6), F('09:06:50', 'maryland', -1, 75, 0.62, 'near_miss', { loss: 23 }),
  F('09:07:30', 'west_virginia', -1, 55, -0.6), F('09:08:10', 'maryland', -1, 95, -0.2, 'miss'), F('09:08:50', 'west_virginia', -1, 80, 0.5, 'miss'),
  F('09:09:50', 'nevada', 1, 28, -0.4, 'near_miss', { loss: 24, note: 'Nevada aground at Hospital Point' }), F('09:13:00', 'nevada', -1, 20, -0.5, 'near_miss', { note: 'near misses off the bow as the tugs close in (research 09:13)' }), F('09:13:45', 'nevada', 1, 40, -0.3, 'near_miss', { loss: 25 }),
);
jobs.w2_dive_soryu.push(
  F('08:59:50', 'california', -1, 14, -0.42, 'near_miss', { record: 'hit_california_3', note: 'near miss off the port bow: the ships timeline\'s 08:25 near miss (hit_california_3), re-timed into the second wave (bt3; wave2.md note 7: US reports of second-wave events run 20-30 minutes early)' }),
  // bt3: California's 250 kg bomb (starboard, frame 59): ship's time 08:45, attributed to the second wave at about 09:00 (wave2.md note 12, table: 09:00 California, Soryu)
  { ...F('09:00:05', 'california', 1, 35, 0.1, 'hit', { record: 'hit_california_4', note: 'the bomb through the upper deck at frame 59 that set off an anti-aircraft magazine (hit_california_4; ship\'s time 08:45)' }),
    local: (fleet.hits.find((h) => h.id === 'hit_california_4') || { local: [9.9, 9, -18.5] }).local.map((v) => +v.toFixed(2)), basis: 'research/wave2.md table and note 12 (time and unit); the point is the ships timeline\'s frame 59', confidence: 'medium' },
  F('09:00:20', 'california', -1, 60, 0.4, 'miss'),
  F('09:05:40', 'san_francisco', 1, 26, 0.3, 'near_miss', { note: 'Navy Yard piers' }),
  F('09:06:40', 'pennsylvania', -1, 30, -0.35, 'near_miss', { note: 'dock coping and travelling crane (research 09:06)' }), F('09:08:20', 'downes', 1, 28, -0.6, 'miss'), F('09:09:10', 'pennsylvania', 1, 44, 0.45, 'miss'),
);
jobs.w2_dive_hiryu.push(
  F('09:09:50', 'helena', 1, 34, -0.3), F('09:10:14', 'helena', 1, 48, 0.35, 'miss'), F('09:09:52', 'dobbin', 1, 30, 0.2), F('09:10:16', 'dobbin', -1, 40, 0.5),
  F('09:12:09', 'shaw', 0, 0, 0, 'hit', { local: [-3.5, 8.5, -14], basis: 'research wave2.json (high): third bomb, through the port wing of the bridge; not in the ships timeline', confidence: 'medium' }),
  F('09:12:30', 'yfd_2', 1, 30, 0.3, 'near_miss', { note: 'bombs meant for Nevada falling round the floating dock (research)' }), F('09:14:45', 'yfd_2', -1, 35, -0.3, 'near_miss', { loss: 29 }),
  F('09:19:35', 'st_louis', -1, 30, 0.2), F('09:19:50', 'honolulu', 1, 40, -0.1), F('09:20:20', 'st_louis', -1, 45, -0.4, 'miss'), F('09:20:40', 'honolulu', 1, 55, 0.4, 'miss', { loss: 28 }),
);
jobs.w2_dive_akagi.push(
  F('09:05:05', 'curtiss', 1, 16, 0.15, 'near_miss', { loss: 16, note: 'the aircraft that crashes into the No. 1 crane' }),
  F('09:05:30', 'medusa', 1, 30, 0.2), F('09:09:50', 'curtiss', -1, 24, -0.3, 'near_miss', { loss: 17 }), F('09:11:58', 'curtiss', 0, 0, 0, 'near_miss', { local: [3, 0, 105], note: 'on the mooring buoy astern (research)' }),
  F('09:07:55', 'raleigh', 1, 26, 0.2), F('09:08:30', 'detroit', -1, 30, 0.6, 'near_miss', { note: 'near misses astern of Detroit (research)' }), F('09:08:45', 'detroit', 1, 44, 0.65, 'miss'),
  F('09:11:40', 'tangier', 1, 18, -0.4, 'near_miss', { note: 'five near misses along the starboard side (Tangier report)', confidence: 'medium' }), F('09:11:52', 'tangier', 1, 24, -0.15, 'near_miss', { confidence: 'medium' }), F('09:12:04', 'tangier', 1, 15, 0.1, 'near_miss', { confidence: 'medium' }),
  F('09:12:16', 'tangier', 1, 28, 0.3, 'near_miss', { confidence: 'medium' }), F('09:12:28', 'tangier', 1, 20, 0.5, 'near_miss', { confidence: 'medium' }),
  F('09:08:05', 'aylwin', 1, 60, -0.8, 'near_miss', { note: 'destroyers standing down the west channel are dive-bombed without result (research names Dale, which the ships system already has outside the entrance)' }), F('09:08:35', 'patterson', -1, 50, -0.9, 'miss'),
);
for (const id of Object.keys(jobs)) {
  jobs[id].sort((a, b) => T(a.t) - T(b.t));
  const want = groups.find((g) => g.id === id).count;
  if (jobs[id].length !== want) throw new Error(`${id}: ${jobs[id].length} dive jobs for ${want} aircraft`);
  jobs[id].forEach((j) => { j.heading = HDG[j.target]; if (j.heading == null) throw new Error('no dive heading for ' + j.target); });
}
const dive = {
  defaults: { diveAngle: 50, releaseAlt: 450, headingJitterDeg: 11, leaveMargin: 1.0 },
  angle: { w2_dive_akagi: 45 },
  // what each aircraft does after its dive: [first job index, last job index] in time order (lost aircraft excepted)
  post: {
    w2_dive_soryu: { strafers: 8, program: 'hickam_ewa', tHickam: '09:12:00', route: ['barbers', 'waianae', 'kaena'], basis: 'research: eight strafe Hickam and Ewa on the way out (low)' },
    w2_dive_kaga: { strafers: 7, program: 'wheeler', tWheeler: '09:20:30', route: ['wheeler_w', 'haleiwa'], basis: 'research: seven cross Wheeler in line astern at about 150 m, one pass (medium; 09:20 reconstructed)' },
    w2_dive_hiryu: { strafers: 0, program: null, route: ['wheeler_w', 'haleiwa'], basis: 'research egress (low)' },
    w2_dive_akagi: { strafers: 12, program: 'ewa', tEwa: '09:17:10', passes: 4, route: ['barbers', 'kaena'], basis: 'research: about twelve circle Ewa in a racetrack, 09:17 to 09:33 (low)' },
  },
  points: { barbers: { lat: 21.29, lon: -158.13, alt: 500 }, waianae: { lat: 21.45, lon: -158.24, alt: 900 }, kaena: { lat: 21.575, lon: -158.31, alt: 1000 }, wheeler_w: { lat: 21.4856, lon: -158.062, alt: 650 }, haleiwa: { lat: 21.6, lon: -158.1, alt: 700 }, ewa: { lat: 21.3245, lon: -158.0455, alt: 350 } },
  holds: { hickam_ewa: { x: 4300, z: 3300, r: 800, alt: 450 }, wheeler: { x: -2600, z: -3900, r: 800, alt: 450 }, ewa: { x: -5200, z: 1700, r: 800, alt: 400 } },
  jobs, undeliverable,
  crashOnCurtiss: crashHit ? { t: clock(crashHit.t), target: crashHit.targetId, local: crashHit.local, hitId: crashHit.id, note: crashHit.note } : { t: '09:05:08', target: 'curtiss', local: [4.2, 9.2, 16.1] },
};

// ---- strafing lines ------------------------------------------------------------------------------------------------------
const strafe = {
  hickam: [{ ...row('hickam_field_b_18_r1'), bearing: 237, len: 300, what: 'B-18 line' }, { ...row('hickam_field_a_20a_r1'), bearing: 250, len: 280, what: 'A-20 line and hangar avenue' }, { ...row('hickam_field_b_17d_r1'), bearing: 250, len: 280, what: 'B-17 line' },
    { x: 150, z: 3060, bearing: 262, len: 260, what: 'gun positions on the parade ground' }, { x: -145, z: 3676, bearing: 237, len: 200, what: 'depot apron' }],
  ford: [{ x: -260, z: 1010, bearing: 285, len: 320, what: 'seaplane ramps and the PBY apron at the south end of Ford Island' }],
  ewa: [{ ...row('ewa_mcas_sbd_1_r1'), bearing: 300, len: 220, what: 'SBD line' }, { ...row('ewa_mcas_f4f_3_r1'), bearing: 285, len: 200, what: 'F4F line' }, { ...row('ewa_mcas_sb2u_3_r1'), bearing: 270, len: 180, what: 'SB2U line and the tent camp' }],
  wheeler: [{ ...row('wheeler_field_p_40b_r3'), bearing: 350, len: 320, what: 'P-40s being re-armed on the flight line' }, { ...row('wheeler_field_p_36a_r3'), bearing: 350, len: 300, what: 'P-36 line' }],
  kaneohe: [{ ...row('kaneohe_nas_pby_5_r3'), bearing: 240, len: 300, what: 'PBYs on the ramp' }, { ...row('kaneohe_nas_pby_5_r1'), bearing: 297, len: 300, what: 'PBY line along the apron' }, { x: 20130, z: -8500, bearing: 250, len: 260, what: 'burning hangar line' },
    { x: 19509, z: -7883, bearing: 215, len: 420, what: 'PBYs at their moorings' }, { x: 20330, z: -8800, bearing: 240, len: 240, what: 'vehicles and men by the barracks' }],
  bellows: [{ ...row('bellows_field_p_40b_r1'), bearing: 215, len: 240, what: 'P-40s of the 44th Pursuit Squadron' }, { ...row('bellows_field_o_47b_r1'), bearing: 212, len: 200, what: 'O-47 observation aircraft and the tent area' }, { x: 25500, z: -660, bearing: 218, len: 220, what: 'stranded B-17C and the fuel truck' },
    { x: 25607, z: -748, bearing: 215, len: 300, what: 'across the runway, as Whiteman lifts off (hand-off to the US air module)', t: '09:05:00' }],
};

// ---- fighters --------------------------------------------------------------------------------------------------------------
const fighters = {
  w2_fighter_akagi: { first: '09:02:10', staggerS: 5, passes: [['hickam', 5]], endBy: '09:14:00', basis: 'research (medium): strafes Hickam 09:02 to 09:14; number of passes per aircraft interpolated' },
  w2_fighter_kaga: { first: '09:03:10', staggerS: 5, passes: [['hickam', 3], ['ford', 1], ['hickam', 1]], endBy: '09:15:00', basis: 'research (medium): Hickam and the south end of Ford Island, 09:03 to 09:15' },
  w2_fighter_soryu: { first: '09:00:10', staggerS: 5, passes: [['kaneohe', 5]], endBy: '09:13:00', basis: 'research (medium): four or more passes on NAS Kaneohe Bay 09:00 to 09:14',
    iida: { index: 0, tHit: '09:10:00', tTurnBack: '09:13:50', tCrash: '09:15:00', site: { lat: 21.4478, lon: -157.759 }, basis: 'research (medium)' },
    fight: { t0: '09:18:00', t1: '09:28:00', lat: 21.48, lon: -157.8, altLo: 1900, altHi: 3000, assembleFrom: '09:13:30', basis: 'research (medium): turning fight with Sanders\'s four P-36s over Kaneohe Bay' } },
  w2_fighter_hiryu: { first: '09:00:30', staggerS: 4, passes: [['kaneohe', 1], ['bellows', 5]], endBy: '09:15:30', firstExit: 'right', transit: [{ x: 22500, z: -10900, alt: 420 }], pattern: { offset: 2000, down: 3200, run: 3300, speed: 68, passSpeed: 86, alt: 300 }, basis: 'research (medium): one pass at Kaneohe, then Bellows 09:04 to 09:18 from over the sea in threes; run-in on about 215 deg (research model: 250) with a climbing left turn out over Waimanalo Bay, because hills stand north and west of the field; transit from Kaneohe round the Mokapu Peninsula by sea (interpolated)' },
};

// ---- losses: the twenty second-wave aircraft of research/wave2.json 'allJapaneseLosses' -------------------------------------------
const LOSS = {
  10: { group: 'w2_fighter_soryu', index: 0, how: 'iida' },
  11: { group: 'w2_fighter_soryu', index: 5, how: 'fight', tFatal: '09:21:38', style: 'dive', by: 'us_p36 (Sanders flight)', tolM: 2500 },
  12: { group: 'w2_fighter_soryu', index: 8, how: 'ditch', tLeave: '10:27:40', damageT: '09:24:10', siteBasis: 'interpolated: at sea on the way back (research: site not established)' },
  13: { group: 'w2_fighter_kaga', index: 4, how: 'strafing', tFatal: '09:09:52', near: { x: -1000, z: 3400 }, style: 'dive', siteBasis: 'interpolated: harbor entrance channel off Hickam (research: site not established)' },
  14: { group: 'w2_fighter_kaga', index: 7, how: 'strafing', tFatal: '09:11:52', near: { x: 300, z: 5600 }, style: 'disintegrate', siteBasis: 'interpolated: Mamala Bay off Fort Kamehameha (research: site not established)' },
  15: { group: 'w2_fighter_hiryu', index: 7, how: 'niihau', damageT: '09:12:00', tLeave: '09:38:30' },
  16: { group: 'w2_dive_akagi', how: 'pullout', onShip: true },
  17: { group: 'w2_dive_akagi', how: 'pullout', fatalAfterS: 1.2 },
  18: { group: 'w2_dive_akagi', how: 'chase', pick: 'last_strafer', by: 'us_p40_welch', tCrash: '09:33:00', fromBearing: 60, alt: 180, style: 'dive' },
  19: { group: 'w2_dive_akagi', how: 'ground_fire', pick: 'first_strafer', tCrash: '09:20:00', site: { x: -8650, z: 3050 }, siteBasis: 'interpolated: cane field north of Ewa (research: wreckage of at least one dive bomber was found in the cane around Ewa)' },
  20: { group: 'w2_dive_kaga', how: 'observe', index: 0, tFatal: '09:07:44', orbit: { x: -1300, z: 2900, r: 950, alt: 650 }, near: { x: -1000, z: 3500 }, siteBasis: 'interpolated: harbor entrance channel (research: site not identified)' },
  21: { group: 'w2_dive_kaga', how: 'chase', pick: 'strafer', strafer: 3, by: 'us_p40_welch', tCrash: '09:22:00', fromBearing: 20, alt: 170, style: 'dive' },
  22: { group: 'w2_dive_kaga', how: 'pullout', fatalAfterS: 1.6, near: { ahead: 430, right: 40 }, siteBasis: 'interpolated: in the channel beside Nevada (research: site not identified)' },
  23: { group: 'w2_dive_kaga', how: 'pullout', fatalAfterS: 1.4, near: { ahead: 440, right: -50 }, siteBasis: 'interpolated: in the water off Ford Island (research: site not identified)' },
  24: { group: 'w2_dive_kaga', how: 'pullout', fatalAfterS: 1.8, near: { ahead: 450, right: 60 }, siteBasis: 'interpolated: in the channel off Hospital Point (research: site not identified)' },
  25: { group: 'w2_dive_kaga', how: 'pullout', fatalAfterS: 1.5, near: { ahead: 430, right: -60 }, siteBasis: 'interpolated: in the channel off Hospital Point (research: site not identified)' },
  26: { group: 'w2_dive_soryu', how: 'pullout', job: { target: 'pennsylvania', t: '09:07:08' }, fatalAfterS: 1.5, near: { ahead: 470, right: 80 }, siteBasis: 'interpolated: in the main channel south-west of Dry Dock One (research: over the Navy Yard, site not identified)' },
  27: { group: 'w2_dive_soryu', how: 'chase', pick: 'last_strafer', by: 'us_p36_brown', tCrash: '09:40:00', fromBearing: 330, alt: 200, style: 'dive', via: [{ lat: 21.29, lon: -158.13, alt: 300 }, { lat: 21.45, lon: -158.24, alt: 300 }] },
  28: { group: 'w2_dive_hiryu', how: 'chase', by: 'us_fighter_dains (unofficial)', tCrash: '09:30:00', fromBearing: 318, alt: 300, style: 'dive', via: [{ lat: 21.43, lon: -157.9, alt: 1300 }, { lat: 21.5, lon: -157.82, alt: 700 }, { lat: 21.535, lon: -157.8, alt: 420 }], land: true },
  29: { group: 'w2_dive_hiryu', how: 'pullout', fatalAfterS: 1.6, near: { ahead: 450, right: 40 }, siteBasis: 'interpolated: in the channel off the floating dock (research: site not identified)' },
};
const losses = R.allJapaneseLosses.filter((l) => l.wave === 2).map((l) => {
  const c = LOSS[l.n]; if (!c) throw new Error('no choreography for loss ' + l.n);
  return { n: l.n, carrier: l.carrier, type: l.type, tail: l.tail, crew: l.crew, t: l.t, lat: l.lat, lon: l.lon, cause: l.cause, confidence: l.confidence, ...c };
});
if (losses.length !== 20) throw new Error('expected 20 second-wave losses, got ' + losses.length);

const out = {
  meta: {
    title: 'Second attack wave - choreography data', generatedBy: 'tools/w2-data.mjs', sources: ['research/wave2.json', 'research/us_ships.json via the ships system hit timeline', 'data/installations.json'],
    note: 'Times HH:MM:SS Hawaii time 7 Dec 1941. Routes and egress lists are the research waypoints (lead aircraft of each group). basis / confidence are given per record; "interpolated" marks choices of the reconstruction.',
    researchTotals: { total: R.total, byType: R.byType, aborts: R.meta.aborts.list, losses: R.lossSummary.byWave['2'], lossesByType: R.lossSummary.byWaveAndType['2'], damaged: R.lossSummary.damaged },
  },
  launch: { t0: '07:15:00', lastBy: '07:21:30', intervalS: [10.5, 16], intervalByType: { a6m: 9, d3a: 12, b5n: 15 }, deckFrom: '06:28:00', deckStaggerS: 9, warmupS: 780, orbitRadius: 2100, orbitAltBase: 300, orbitAltStep: 80, guideStart: '07:10:30',
    basis: '07:15 documented; deck spotting, intervals and the form-up orbits interpolated (carrier positions from the ships system)' },
  cruise: { vRef: 78, columnGapS: 4 },
  rendezvous: { lat: R.meta.rendezvous.lat, lon: R.meta.rendezvous.lon, alt: R.meta.rendezvous.altM, radius: 2600, basis: R.meta.rendezvous.basis },
  recovery: { window: R.meta.recovery.window, intervalS: 40, patternS: 200, holdRadius: 2300, holdAlt: 320, deckClearS: 95, basis: 'window from research (low); landing interval and holding pattern interpolated' },
  damaged: { count: R.lossSummary.damaged.alternativeByWave['2'], heavyShare: 0.3, basis: `research lossSummary.damaged.alternativeByWave[2] = ${R.lossSummary.damaged.alternativeByWave['2']} (low confidence; the traditional total for both waves is ${R.lossSummary.damaged.traditional}); which aircraft: deterministic hash` },
  shawMagazine: { t: '09:30:07', target: 'shaw', local: [0, 0.7, -31.2], size: 15, basis: 'research (high) for about 09:30; emitted from the fire, not from a bomb' },
  groups, level, dive, strafe, fighters, losses,
};
fs.writeFileSync(path.join(ROOT, 'data/wave2.json'), JSON.stringify(out, null, 1));
console.log(`data/wave2.json written: ${groups.length} groups, ${groups.reduce((a, g) => a + g.count, 0)} aircraft, ${Object.values(jobs).reduce((a, j) => a + j.length, 0)} dive jobs (${Object.values(jobs).flat().filter((j) => j.doc).length} documented), ${losses.length} losses`);
console.log('documented hits not deliverable by the second wave:'); for (const u of undeliverable) console.log(`  ${u.t} ${u.target} ${u.kind} - ${u.why}`);
