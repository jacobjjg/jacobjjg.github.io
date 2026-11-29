#!/usr/bin/env node
// Bakes data/usair.json: the research record of every American aircraft in the air (research/airfields.json usFlights)
// joined with the choreography tunables of src/systems/battle/usair.js (below).  Edit here and re-bake; do not edit the JSON.
//   node tools/usair-data.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const R = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/airfields.json'), 'utf8'));
const INS = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/installations.json'), 'utf8'));
const rwy = (id) => INS.runways.find((r) => r.id === id);
const round = (v) => Math.round(v * 10) / 10;
/** runway used in one direction: start = the end the aircraft comes in over / starts its roll from */
const dir = (id, fromEnd, note) => { const r = rwy(id), a = fromEnd === 1 ? [r.x1, r.z1, r.x2, r.z2] : [r.x2, r.z2, r.x1, r.z1]; return { x: round(a[0]), z: round(a[1]), heading: round((Math.atan2(a[2] - a[0], -(a[3] - a[1])) * 180 / Math.PI + 360) % 360), length: round(Math.hypot(a[2] - a[0], a[3] - a[1])), source: id, basis: `${r.basis}; direction: ${note}` }; };

const runways = {
  hickam_e_w: dir('hickam_e_w', 1, 'landing east-north-east, nearly into the trade wind'),
  hickam_nnw: dir('hickam_nnw_sse', 2, 'straight in from Diamond Head, landing north-north-west across the wind (interpolated)'),
  ford: dir('ford_island_runway', 1, 'landing north-east into the wind'),
  ewa: dir('ewa_ne_sw', 1, 'north-east into the wind'),
  wheeler: dir('wheeler_sod_field', 1, 'east-north-east into the wind across the sod field'),
  haleiwa: dir('haleiwa_strip', 1, 'north-east into the wind'),
  bellows: dir('bellows_strip', 1, 'north-east toward the sea (research: take-off run toward the sea)'),
  bellows_downwind: dir('bellows_strip', 2, 'research: Richards landed downwind on heading 223'),
  john_rodgers: { x: 3830, z: 4945, heading: 60, length: 750, basis: 'interpolated: no runway of John Rodgers Airport is in data/installations.json; a strip into the trade wind through the researched field position' },
  kahuku_golf: { lat: 21.6845, lon: -157.9445, back: 220, heading: 315, length: 500, basis: 'research position of the golf course; fairway direction along the shore interpolated' },
  burns_field: { lat: 21.898, lon: -159.603, back: 200, heading: 60, length: 800, basis: 'research position (Kauai, outside the terrain rasters); direction interpolated' },
};

// ---- choreography per research record ---------------------------------------------------------------------------------
const B17 = (o) => ({ kind: 'b17', type: 'b17', ...o });
const SBD = (o) => ({ kind: 'sbd', type: 'sbd', ...o });
const scripts = {
  b17_landon:      B17({ variant: 'b17e', land: { rw: 'hickam_e_w', t: '08:20:00', turnOff: -70 } }),
  b17_barthelmess: B17({ variant: 'b17e', land: { rw: 'hickam_nnw', t: '08:10:00', turnOff: -90 } }),
  b17_swenson:     B17({ variant: 'b17d', land: { rw: 'hickam_nnw', t: '08:13:00', rollout: 520 }, damage: [{ t: '08:12:05', smoke: 0.8, fire: 0.7 }], wreck: { burnMinutes: 45, note: 'the magnesium flares burn the fuselage through behind the wing: the aircraft breaks in two on the mat' } }),
  b17_allen:       B17({ variant: 'b17d', land: { rw: 'hickam_e_w', t: '08:16:00', turnOff: 80 } }),
  b17_cooper:      B17({ variant: 'b17d', land: { rw: 'hickam_e_w', t: '08:18:00', turnOff: -110 } }),
  b17_richards:    B17({ variant: 'b17d', via: [{ lat: 21.245, lon: -157.81, alt: 300, t: '08:14' }, { lat: 21.305, lon: -157.93, alt: 150, t: '08:17' }, { lat: 21.268, lon: -157.875, alt: 200 }, { lat: 21.235, lon: -157.805, alt: 250 }, { lat: 21.245, lon: -157.7, alt: 260 }, { lat: 21.3, lon: -157.632, alt: 220 }, { lat: 21.35, lon: -157.655, alt: 200 }, { lat: 21.392, lon: -157.688, alt: 130 }], viaBasis: 'research points; the way back east is drawn along the south shore and round Makapuu Point (the straight line of the research crosses the ridges), the 08:24 time is not pinned', land: { rw: 'bellows_downwind', t: '08:30:10', rollout: 790, inset: 60, final: 1300 }, damage: [{ t: '08:17:20', smoke: 0.3, fire: 0 }], wreck: { burnMinutes: 0, note: 'overruns the short strip downwind, crosses a ditch and is wrecked' } }),
  b17_carmichael:  B17({ variant: 'b17e', land: { rw: 'haleiwa', t: '08:42:00', rollout: 600, inset: 50, turnOff: 45 }, via: [{ lat: 21.245, lon: -157.81, alt: 300, t: '08:20' }, { lat: 21.33, lon: -157.95, alt: 350, t: '08:25' }, { lat: 21.479, lon: -158.04, alt: 600, t: '08:33' }, { lat: 21.535, lon: -158.085, alt: 520 }], viaBasis: 'research waypoints; altitude over Wheeler raised from 400 to 600 m, one let-down point above Waialua added' }),
  b17_chaffin:     B17({ variant: 'b17e', loiter: { lat: 21.35, lon: -157.99, alt: 400, radius: 1600, until: '08:32:20' }, loiterBasis: 'interpolated: one circle west of the harbor behind Carmichael (research times 08:27 over Hickam, 08:45 down at Haleiwa)', land: { rw: 'haleiwa', t: '08:45:00', rollout: 600, inset: 50, turnOff: -45 }, via: [{ lat: 21.33, lon: -157.95, alt: 350, t: '08:27' }, { lat: 21.479, lon: -158.04, alt: 600, t: '08:36' }, { lat: 21.535, lon: -158.085, alt: 520 }], viaBasis: 'research start and landing; the way up the central plain is interpolated' }),
  b17_bostrom:     B17({ variant: 'b17e', land: { rw: 'kahuku_golf', t: '08:55:00', rollout: 420, final: 1200 }, damage: [{ t: '08:31:00', smoke: 0.25, fire: 0 }, { t: '08:40:00', smoke: 0.45, fire: 0 }], via: [{ lat: 21.325, lon: -157.955, alt: 200, t: '08:27' }, { lat: 21.296, lon: -158.106, alt: 300, t: '08:33' }, { lat: 21.45, lon: -158.26, alt: 450 }, { lat: 21.6, lon: -158.31, alt: 500, t: '08:45' }, { lat: 21.65, lon: -158.1, alt: 400 }, { lat: 21.73, lon: -157.98, alt: 250 }], viaBasis: 'research: up the west side dodging in cloud; the 08:45 point (on the Waianae range in the research) is moved off Kaena Point, the rest interpolated' }),
  b17_thacker:     B17({ variant: 'b17e', land: { rw: 'hickam_e_w', t: '08:28:00', turnOff: 100 }, damage: [{ t: '08:26:30', smoke: 0.2, fire: 0 }] }),
  b17_brandon:     B17({ variant: 'b17e', land: { rw: 'hickam_e_w', t: '08:31:00', turnOff: -140 } }),
  b17_rawls:       B17({ variant: 'b17e', land: { rw: 'hickam_e_w', t: '08:34:00', turnOff: 130 } }),

  sbd_ceag_young:     SBD({ tail: 0, fan: 0, mids: [{ lat: 21.296, lon: -158.106, alt: 250, t: '08:20' }, { lat: 21.326, lon: -158.045, alt: 250 }], loiter: { lat: 21.345, lon: -158.015, alt: 230, radius: 900, until: '08:31:10' }, loiterBasis: 'interpolated: the research times (Barbers Point 08:20, past Ewa 08:25, Ford Island 08:35) leave ten minutes unexplained', land: { rw: 'ford', t: '08:35:00', turnOff: 95 } }),
  sbd_6s2_teaff:      SBD({ tail: 2, follow: 'sbd_ceag_young', followUntil: '08:33:00', damage: [{ t: '08:24:10', smoke: 0.15, fire: 0 }], land: { rw: 'ford', t: '08:35:50', turnOff: 95 } }),
  sbd_6s1_hopping:    SBD({ tail: 1, fan: 14, land: { rw: 'ford', t: '08:45:00', turnOff: -95 } }),
  sbd_6s3_vogt:       SBD({ tail: 3, fan: 22, mids: [{ lat: 21.31, lon: -158.08, alt: 300, t: '08:25' }, { lat: 21.326, lon: -158.05, alt: 290 }], loiter: { lat: 21.329, lon: -158.04, alt: 280, radius: 450, until: '08:29:22' }, crash: { t: '08:29:40', style: 'spin', cause: 'turning with fighters over Ewa; seen to collide with one', fire: 0.5 } }),
  sbd_6s4_dickinson:  SBD({ tail: 4, fan: -14, mids: [{ lat: 21.296, lon: -158.106, alt: 450, t: '08:25' }, { lat: 21.36, lon: -158.13, alt: 900 }, { lat: 21.345, lon: -158.09, alt: 600, t: '08:28:30' }, { lat: 21.332, lon: -158.072, alt: 420, t: '08:29:20' }], damage: [{ t: '08:27:30', smoke: 0.6, fire: 0.5 }], crash: { t: '08:29:35', style: 'spin', cause: 'about six fighters; Miller killed, Dickinson parachutes', fire: 0.9 } }),
  sbd_6s9_mccarthy:   SBD({ tail: 9, follow: 'sbd_6s4_dickinson', followUntil: '08:26:20', mids: [{ lat: 21.31, lon: -158.05, alt: 250 }], damage: [{ t: '08:27:00', smoke: 0.7, fire: 0.8 }], crash: { t: '08:27:35', style: 'dive', cause: 'set on fire by fighters; McCarthy bails out low, Cohn killed', fire: 1 } }),
  sbd_6s10_gallaher:  SBD({ tail: 10, fan: -30, hold: { until: '08:45:00', radius: 1500 }, ewa: { tLand: '08:50:00', tOff: '09:03:00' }, hold2: { until: '09:38:30', radius: 1800 }, land: { rw: 'ford', t: '09:45:00', turnOff: 95 } }),
  sbd_6s5_west:       SBD({ tail: 5, follow: 'sbd_6s10_gallaher', followUntil: '08:44:00', ewa: { tLand: '08:50:50', tOff: '09:03:40' }, hold2: { until: '09:39:20', radius: 1800 }, land: { rw: 'ford', t: '09:45:50', turnOff: 95 } }),
  sbd_6s16_patriarca: SBD({ tail: 16, fan: -44, mids: [{ lat: 21.28, lon: -158.18, alt: 300, t: '08:25' }, { lat: 21.255, lon: -158.23, alt: 40, t: '08:26:40' }, { lat: 21.4, lon: -158.75, alt: 300 }], land: { rw: 'burns_field', t: '09:20:00' } }),
  sbd_6s15_willis:    SBD({ tail: 15, follow: 'sbd_6s16_patriarca', followUntil: '08:24:50', mids: [{ lat: 21.265, lon: -158.2, alt: 220 }], damage: [{ t: '08:25:40', smoke: 0.6, fire: 0.4 }], crash: { t: '08:26:20', style: 'dive', cause: 'last seen as fighters attacked the section; missing', fire: 0.7, basis: 'interpolated' } }),
  sbd_6s7_hilton:     SBD({ tail: 7, fan: 30, hold: { until: '08:46:30', radius: 1900 }, ewa: { tLand: '08:51:40', tOff: '09:04:20' }, hold2: { until: '09:40:10', radius: 2100 }, land: { rw: 'ford', t: '09:46:40', turnOff: -95 } }),
  sbd_6b5_kroeger:    SBD({ tail: 25, unitCode: '6-B', follow: 'sbd_6s7_hilton', followUntil: '08:45:30', ewa: { tLand: '08:52:30', tOff: '09:05:00' }, hold2: { until: '09:41:00', radius: 2100 }, land: { rw: 'ford', t: '09:47:30', turnOff: -95 } }),
  sbd_6s11_fogg:      SBD({ tail: 11, fan: 46, hold2: { until: '09:41:50', radius: 2400 }, land: { rw: 'ford', t: '09:48:20', turnOff: 95 } }),
  sbd_6s8_dobson:     SBD({ tail: 8, follow: 'sbd_6s11_fogg', followUntil: '09:40:00', land: { rw: 'ford', t: '09:49:10', turnOff: 95 } }),
  sbd_6s14_deacon:    SBD({ tail: 14, fan: 60, mids: [{ lat: 21.296, lon: -158.106, alt: 150, t: '08:28' }, { lat: 21.302, lon: -158.0, alt: 120, t: '08:31' }], damage: [{ t: '08:31:00', smoke: 0.5, fire: 0 }], ditch: { t: '08:33:00', cause: 'American anti-aircraft fire off Fort Weaver and Fort Kamehameha: engine stops, both men hit' } }),
  sbd_6b_roberts:     SBD({ tail: 29, unitCode: '6-B', follow: 'sbd_6s14_deacon', followUntil: '08:30:30', damage: [{ t: '08:31:20', smoke: 0.2, fire: 0 }], land: { rw: 'hickam_e_w', t: '08:35:00', turnOff: 70 } }),
  sbd_6b3_gonzalez:   SBD({ tail: 23, unitCode: '6-B', fan: 80, mids: [{ lat: 21.6, lon: -158.55, alt: 300, t: '08:33' }, { lat: 21.61, lon: -158.52, alt: 200 }], damage: [{ t: '08:33:10', smoke: 0.6, fire: 0.5 }], crash: { t: '08:34:20', style: 'glide', cause: "'Please don't shoot! This is an American plane' - probably aircraft of the withdrawing first wave", fire: 0.6, basis: 'interpolated (position unknown)' } }),
  sbd_6b12_weber:     SBD({ tail: 32, unitCode: '6-B', follow: 'sbd_6b3_gonzalez', followUntil: '08:31:00', mids: [{ lat: 21.55, lon: -158.45, alt: 300, t: '08:35' }, { lat: 21.3, lon: -158.25, alt: 150 }], hold2: { until: '09:43:30', radius: 2700 }, land: { rw: 'ford', t: '09:50:00', turnOff: -95 } }),

  p40_welch:        { kind: 'welch', type: 'p40', tail: 160 },
  p40_taylor:       { kind: 'taylor', type: 'p40', tail: 155 },
  p36_sanders:      { kind: 'sanders', type: 'p36', tail: 86, slot: null },
  p36_rasmussen:    { kind: 'sanders', type: 'p36', tail: 91, slot: [45, 4, 60] },
  p36_thacker:      { kind: 'sanders', type: 'p36', tail: 94, slot: [-45, 8, 70] },
  p36_sterling:     { kind: 'sanders', type: 'p36', tail: 97, slot: [90, 12, 130] },
  p36_brown:        { kind: 'north', type: 'p36', tail: 71, from: 'haleiwa', tOff: '09:10:00', tLand: '10:05:00', landRw: 'haleiwa' },
  p36_rogers:       { kind: 'north', type: 'p36', tail: 73, from: 'haleiwa', tOff: '09:10:20', follow: 'p36_brown', slot: [50, 5, 70], fire: ['09:41:10', '09:41:14'], tLand: '10:06:30', landRw: 'haleiwa', landBasis: 'interpolated (the research gives no landing)' },
  p36_moore:        { kind: 'north', type: 'p36', tail: 88, from: 'wheeler', tOff: '09:05:00', fire: ['09:41:16', '09:41:20'], target: 'w2_akagi_ftr_09', targetBasis: 'bt3: "fires on a retiring aircraft off the north shore" (09:40, low): the last of Akagi\'s second-wave fighters passing Kaena Point for the rendezvous at 09:41-09:42; burst 76 s after the research minute', tLand: '10:08:00', landRw: 'wheeler', landBasis: 'interpolated (the research gives no landing)' },
  p36_webster:      { kind: 'north', type: 'p36', tail: 75, from: 'haleiwa', tOff: '09:10:40', follow: 'p36_brown', slot: [-50, 9, 80], fire: ['09:39:05', '09:39:09'], target: 'w2_soryu_dive_08', targetBasis: 'bt3: "damages one aircraft; wounded in the leg" (09:40, low): the Soryu dive bomber that passes him off Kaena Point at 09:39, the one Taylor fired on over Ewa; burst 85 s before the research minute, the wound from its rear gunner', damage: [{ t: '09:39:12', smoke: 0.15, fire: 0 }], tLand: '10:08:00', landRw: 'haleiwa', landBasis: 'interpolated (the research gives no landing)' },
  p40_dains:        { kind: 'dains', type: 'p40', tail: 152 },
  p40_whiteman:     { kind: 'bellows', type: 'p40', tail: 44, who: 'whiteman' },
  p40_bishop:       { kind: 'bellows', type: 'p40', tail: 47, who: 'bishop' },
  pby_14p1_tanner:  { kind: 'pby14p1', type: 'pby', tail: 1, unitCode: '14-P' },
  pby_14p2_14p3:    { kind: 'pbypair', type: 'pby', unitCode: '14-P' },
  pby_vp24_exercise:{ kind: 'pbyvp24', type: 'pby', unitCode: '24-P' },
  civil_fort:       { kind: 'civil', type: 'civil', start: { lat: 21.307, lon: -157.9, alt: 250 }, startBasis: 'research: in the pattern between John Rodgers and Hickam (estimate); started 4 km east so that she reaches the near-miss point at a flying speed', land: { rw: 'john_rodgers', t: '07:58:00', turnOff: -40 }, mids: [{ lat: 21.33, lon: -157.945, alt: 250, t: '07:53:00' }, { lat: 21.3315, lon: -157.9475, alt: 335, t: '07:53:09' }, { lat: 21.325, lon: -157.952, alt: 300 }], note: 'near miss over the pattern: she hauls the Cadet up over an inbound aircraft' },
  civil_vitousek:   { kind: 'civil', type: 'civil', loiter: { until: '07:54:20', radius: 600 }, land: { rw: 'john_rodgers', t: '08:10:00', turnOff: 40 }, mids: [{ lat: 21.352, lon: -158.012, alt: 300 }, { lat: 21.335, lon: -158.03, alt: 120, t: '07:57:30' }, { lat: 21.3, lon: -157.985, alt: 150 }], orbit: { lat: 21.292, lon: -157.975, alt: 150, radius: 500, until: '08:05:40' } },
  civil_cubs_soldiers: { kind: 'cubs', type: 'civil', tOff: ['07:35:00', '07:35:40'], crash: ['07:55:20', '07:56:05'] },
  civil_duncan:     { kind: 'civil', type: 'civil', land: { rw: 'john_rodgers', t: '08:30:00', turnOff: -55 }, mids: [{ lat: 21.712, lon: -157.995, alt: 40 }], orbit: { lat: 21.705, lon: -158.03, alt: 60, radius: 500, until: '07:59:00' }, mids2: [{ lat: 21.665, lon: -158.075, alt: 150 }, { lat: 21.61, lon: -158.125, alt: 150 }, { lat: 21.56, lon: -158.09, alt: 380 }, { lat: 21.5, lon: -158.035, alt: 540 }, { lat: 21.4, lon: -157.99, alt: 300 }, { lat: 21.335, lon: -157.925, alt: 200 }], viaBasis: 'interpolated: research gives Kahuku 07:45 and the landing 08:30 (estimate) only' },
  civil_gambo:      { kind: 'civil', type: 'civil', loiter: { until: '08:04:00', radius: 700 }, land: { rw: 'john_rodgers', t: '08:10:50', turnOff: 60 }, mids: [{ lat: 21.3, lon: -157.885, alt: 250 }] },
};
const notBuilt = [
  { id: 'civil_anzac_clipper', reason: "no Boeing 314 model; the Clipper was 500 km from Oahu and diverted to Hilo" },
  { id: 'f4f_evening_friendly_fire', reason: 'the evening of 7 December (21:00) lies outside the reconstructed morning' },
  { id: 'p40_christiansen', reason: "killed boarding his aircraft: his P-40 is a parked aircraft (data/ground.json bases.bellows_field.named), damaged at 09:04:20" },
  { id: 'ship floatplanes', reason: 'the research records no ship-borne floatplane getting off during the attack' },
];

const tunables = {
  fighters: {
    exists: '05:30', comment: 'time from which the fighters that will fly stand on their slots (plan.ground.reserved)',
    welch: {
      tOff: '08:30:00', climbOrbit: { lat: 21.58, lon: -158.17, radius: 1800, alt: 2200, until: '08:36:40' }, barbers: { lat: 21.296, lon: -158.106, alt: 2400, t: '08:42:00' },
      ewa: { lat: 21.3245, lon: -158.0455, alt: 300, t0: '08:44:40', t1: '08:49:30', bursts: [['08:45:05', '08:45:09'], ['08:46:20', '08:46:24'], ['08:48:10', '08:48:13']], radius: 2500 },
      land1: '09:00:00', tOff2: '09:19:50', land2: '09:50:00', barbers2: { lat: 21.27, lon: -158.15, alt: 300, t: '09:33:00' },
      basis: 'research route and times; the climbing orbit off Waialua (the research gives only take-off 08:30 and Barbers Point at 8,000 ft at 08:42) and the bursts are interpolated',
    },
    taylor: { tOff: '08:30:12', slot: [45, 3, 70], bursts: [['08:45:20', '08:45:24'], ['08:47:00', '08:47:04']], land1: '09:01:10', tOff2: '09:20:30', hit: '09:21:10', ewa2: { lat: 21.3245, lon: -158.0455, alt: 300, t: '09:26:40', target: 'w2_soryu_dive_08', basis: 'bt3: the research window of the second sortie is 09:20-09:35 over Wheeler, Wahiawa, then Ewa and Barbers Point; the last dive bomber over Ewa in the plan (Soryu, until about 09:30) is his opponent - the 09:35 waypoint gave a burst at empty sky' }, bursts2: [['09:27:56', '09:28:00']], land2: '09:51:10' },
    sanders: { tOff: '08:50:00', gapS: 9, climbOrbit: { lat: 21.455, lon: -158.0, radius: 2600, alt: 2900, until: '09:09:20' }, over: { lat: 21.42, lon: -157.76, alt: 3350, t: '09:15:00' }, dive: { lat: 21.48, lon: -157.8, alt: 2500, t: '09:18:20' }, tLand: '09:40:00', landGapS: 40, via: [{ lat: 21.45, lon: -157.93, alt: 2200 }], basis: 'research; the climb east across the Koolau range is interpolated' },
    north: { kahuku: { lat: 21.713, lon: -157.982, alt: 1000 }, kaena: { lat: 21.575, lon: -158.281, alt: 500 }, tKahuku: '09:30:00', tKahukuMoore: '09:35:00', tKaena: '09:45:00' },
    dains: { tOff1: '08:50:00', kaaawa: { lat: 21.557, lon: -157.845, alt: 500, t: '09:30:00' }, land1: '09:49:00', tOff2: '10:00:00', loop2: [{ lat: 21.64, lon: -158.0, alt: 900 }, { lat: 21.52, lon: -157.99, alt: 1100 }, { lat: 21.56, lon: -158.16, alt: 700 }], land2: '10:22:00', tOff3: '10:36:00', down: { lat: 21.493, lon: -158.055, t: '10:45:00' }, basis: 'research: three sorties, the third in a P-36; times of the second sortie and of the third take-off are interpolated' },
    bellows: { whiteman: { tOff: '09:05:40', crash: { lat: 21.376, lon: -157.7089 } }, bishop: { tOff: '09:07:05', down: { lat: 21.3809, lon: -157.7023, t: '09:08:00' } }, comment: 'used when the second-wave builder is absent; with it the times follow plan.wave2.handoff (the Zero passes are fixed)' },
  },
  holds: {
    comment: 'where aircraft wait for their researched landing time (interpolated): over the plain south of Wheeler, over Waialua Bay off Haleiwa',
    wheeler: { lat: 21.425, lon: -158.035, alt: 760, radius: 1400, lead: 150, via: [{ lat: 21.405, lon: -158.03, alt: 760 }] },
    haleiwa: { lat: 21.607, lon: -158.137, alt: 330, radius: 1200, lead: 135, via: [{ lat: 21.625, lon: -158.115, alt: 350 }] },
  },
  sbd: { startAlt: 150, cruiseAlt: 300, barbersHold: { lat: 21.27, lon: -158.14, alt: 150 }, fanKmPerUnit: 1, fanAt: 0.55, comment: 'search sectors are drawn as a fan: the mid point of the way in from Enterprise is offset north (+) or south (-) by script.fan km (interpolated)' },
  pby: { p14p1: { start: { lat: 21.44, lon: -157.79, alt: 80, t: '06:10:30' }, orbitRadius: 1100, orbitAlt: 300, tDrop: '06:45:40', dropAlt: 35, after: { lat: 21.0, lon: -158.3, alt: 300, t: '09:30:00' } } },
};

const flights = R.usFlights.filter((f) => scripts[f.id]).map((f) => ({ id: f.id, kind: f.kind, unit: f.unit, aircraft: f.aircraft, count: f.count, crew: f.crew, route: f.route, events: f.events, outcome: f.outcome, confidence: f.confidence, script: scripts[f.id] }));
const out = {
  meta: {
    title: 'American aircraft in the air, 7 December 1941', generatedBy: 'tools/usair-data.mjs (research/airfields.json usFlights + choreography tunables)',
    conventions: 'Times HH:MM[:SS] Hawaii time; positions lat / lon (deg) or world x / z (m); altitudes m above sea level. route / events / outcome / confidence are the research record verbatim; script is this reconstruction (basis: interpolated unless it repeats the route).',
    researchTotals: R.totals,
  },
  runways, tunables, flights, notBuilt,
};
fs.writeFileSync(path.join(ROOT, 'data/usair.json'), JSON.stringify(out, null, 1));
console.log(`data/usair.json: ${flights.length} research records (${R.usFlights.length} in the research, ${notBuilt.length} not built), ${Object.keys(runways).length} runways`);
