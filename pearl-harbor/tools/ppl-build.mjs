#!/usr/bin/env node
// Builds data/vignettes.json: every vignette of research/people.json (facts copied, not retyped) merged with the
// STAGING table below (what the people system draws for it).  Run after editing the staging:
//     node --import ./tools/node-three.mjs tools/ppl-build.mjs
// Directive vocabulary: src/systems/people/README.md ("data/vignettes.json").
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './node-env.mjs';
import { toWorld } from '../src/core/geo.js';
// Proper titles: the interface engineer's hand-written table (src/systems/ui/titles.js, read only here) is the editorial source;
// the data carries a copy so that every consumer (labels, the index, audio cues, the director) sees the same name.
import { VIGNETTE_TITLES, titleFromId } from '../src/systems/ui/titles.js';

const J = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const people = J('research/people.json'), usShips = J('research/us_ships.json');
const shipRec = Object.fromEntries(usShips.ships.map((s) => [s.id, s]));

const WH = [['navy_whites', 3], ['skivvies', 4], ['dungarees', 3]];                 // battleship men topside (research: crowdFacts.dress)
const ARMY = [['army_khaki', 4], ['skivvies', 2], ['coveralls', 2], ['pyjamas', 0.4]];
const MAR = [['marine_khaki', 4], ['skivvies', 1], ['dungarees', 1]];
const NAS = [['dungarees', 4], ['navy_whites', 2], ['skivvies', 2]];
const I = 'interpolated';

// id -> { frame, radius, window: [t0, t1] (overrides the research span, basis interpolated), stage: [...], camera, notes }
const STAGING = {
  nevada_band_national_anthem: {
    frame: { entity: 'nevada', spot: 'fantail' }, radius: 40, window: ['07:52:00', '08:04:00'],
    stage: [
      { gen: 'band', n: 23, cols: 12, guard: 6, at: { spot: 'fantail', dz: -4 }, face: 180, playFrom: '08:00:00', until: '08:01:35', steady: true,
        steps: [{ go: { spot: 'quarterdeck' }, r: 8, clip: 'run' }, { end: true }] },
      { gen: 'men', n: 1, name: ['Oden McMillan (bandleader)'], at: { spot: 'fantail', dz: -3.5 }, face: 0, dress: 'officer_whites', steady: true,
        steps: [{ hold: 'attention', until: '08:00:00' }, { hold: 'haul', until: '08:01:35' }, { go: { spot: 'quarterdeck' }, clip: 'run' }, { end: true }] },
      { gen: 'men', n: 2, at: { spot: 'fantail', dz: 6 }, r: 0.8, face: 180, dress: 'navy_whites', steady: true,
        steps: [{ hold: 'attention', until: '08:00:00' }, { hold: 'haul', until: '08:00:45' }, { hold: 'salute', until: '08:01:35' }, { go: { spot: 'quarterdeck' }, clip: 'run' }, { end: true }] },
    ],
    camera: { dist: 36, az: 60, el: 9, fov: 28, t: '08:00:30' },
    notes: ['Guard of 6 Marines, two ranks of 12 and the conductor\'s beat (clip "haul") are interpolated; the band plays 08:00:00-08:01:35 and does not duck (steady) - the record says it finished the anthem under strafing.'],
  },
  arizona_band_last_colors: {
    frame: { entity: 'arizona', spot: 'fantail' }, radius: 40, window: ['07:52:00', '07:58:00'],
    stage: [{ gen: 'band', n: 21, cols: 7, guard: 4, at: { spot: 'fantail', dz: -7 }, face: 180, playFrom: '08:00:00', until: '07:55:40', steps: [{ go: { spot: 'midships' }, r: 6, clip: 'run' }, { end: true }] }],
    camera: { dist: 40, az: 50, el: 9, fov: 28, t: '07:54:30' },
    notes: ['They never played: at the alarm (07:55:40, interpolated) they run forward to their battle station below the forward turrets and leave the deck.'],
  },
  west_virginia_doris_miller: {
    frame: { entity: 'west_virginia', spot: 'bridge' }, radius: 30, window: ['08:09:00', '08:40:00'],
    stage: [
      { gen: 'gun', at: { local: [-10.0, 10.1, -17.0] }, face: 270, crew: 2, name: ['Doris Miller', 'Victor Delano'], skin: [0.93, 0.2], dress: 'navy_whites', arriveFrom: { local: [-1.5, 10.1, -21] }, from: '08:11:00', fire: '08:12:00', until: '08:27:00', steps: [{ go: { local: [-1.5, 10.1, -21] }, clip: 'run' }, { hold: 'kneel', until: '08:35:00' }, { end: true }] },
      { gen: 'gun', at: { local: [10.0, 10.1, -17.0] }, face: 90, crew: 1, name: ['Frederic H. White'], skin: [0.25], dress: 'navy_khaki', arriveFrom: { local: [1, 10.1, -21] }, from: '08:11:00', fire: '08:12:00', until: '08:27:00', steps: [{ go: { local: [1, 10.1, -21] }, clip: 'run' }, { end: true }] },
    ],
    camera: { dist: 15, az: 60, el: 32, fov: 28, t: '08:15:00', focus: { person: 'Doris Miller' } },
    notes: ['Gun positions "just aft of the conning tower" placed on the superstructure deck abaft the foremast, one each side, on the outboard platforms between the 5-inch mounts (the centreline spot of the first staging was hidden by the boats on chocks); the model carries no .50-calibre mounts of its own; the pedestal guns are drawn by the people system; firing 08:12-08:27 (about 15 minutes, start time interpolated).'],
  },
  arizona_fuqua_on_the_quarterdeck: {
    frame: { entity: 'arizona', spot: 'quarterdeck' }, radius: 120, window: ['07:56:00', '09:15:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Samuel G. Fuqua'], at: { spot: 'quarterdeck', dx: 3 }, dress: 'officer_whites', steady: true,
        steps: [{ hold: 'idle', until: '08:05:15' }, { hold: 'collapse_back', until: '08:05:17' }, { hold: 'lie_dead', until: '08:06:30' }, { hold: 'kneel', until: '08:06:40' }, { wander: 9, until: '09:10:00', rest: [['direct', 4], ['idle', 1]], pause: 24 }, { end: true }] },
      { gen: 'men', n: 8, at: { spot: 'quarterdeck' }, r: 9, dress: WH, from: '08:06:30', steps: [{ hold: [['carry_box', 0], ['kneel', 2], ['idle', 2]], until: '08:20:00', jitter: 400 }, { abandon: { side: 0, oil: 0.5 } }] },
      { gen: 'men', n: 10, at: { spot: 'quarterdeck', dz: 6 }, r: 8, dress: WH, from: '08:07:30', oil: 0.6, steps: [{ hold: [['lie_wounded', 3], ['sit_ground', 3]], until: '09:10:00' }, { end: true }] },
      { gen: 'abandon', n: 34, from: '08:08:00', to: '09:05:00', z0: 30, side: 0, oil: 0.75, toward: { place: 'ford_island_nas' } },
      { gen: 'boat', kind: 'launch', crew: 3, passengers: 8, passengerOil: 0.7, path: [[{ local: [50, 0, 66] }, '08:22:00'], [{ local: [23, 0, 80] }, '08:25:00'], [{ local: [23, 0, 78] }, '08:40:00'], [{ local: [52, 0, 64] }, '08:42:30'], [{ local: [52, 0, 64] }, '08:50:00']] },
    ],
    camera: { dist: 48, az: 20, el: 14, fov: 30, t: '08:12:00' },
    notes: ['Fuqua is knocked down by the quarterdeck bomb at 08:05:15 (ships.json hit time) and gets up 75 s later (interpolated). Counts (8 working, 10 wounded, 34 over the side, one launch) illustrate "perhaps 100 or more passed over the quarterdeck" at reduced scale.'],
  },
  oklahoma_capsizes_men_walk_the_hull: {
    frame: { entity: 'oklahoma', spot: 'midships' }, radius: 130, window: ['07:56:30', '10:00:00'],
    stage: [{ gen: 'abandon', n: 150, mode: 'capsize', from: '07:57:00', to: '08:04:30', oil: 0.8, toward: { place: 'ford_island_nas' } }],
    camera: { dist: 130, az: 215, el: 10, fov: 32, t: '08:03:30' },
    notes: ['150 figures stand for "hundreds". A third jump from the high side early, a sixth slide off the low side, half go over the starboard rail and round the hull with the roll (timed from the ship\'s list curve).'],
  },
  utah_capsizes_tomich_stays_below: {
    frame: { entity: 'utah', spot: 'midships' }, radius: 110, window: ['07:55:00', '10:00:00'],
    stage: [
      { gen: 'men', n: 10, at: { spot: 'fantail', dz: -4 }, r: 5, dress: 'navy_whites', steps: [{ hold: [['attention', 1], ['stand_ease', 2]], until: '07:58:30' }, { lookUp: '08:01:10' }, { abandon: { mode: 'capsize', oil: 0.4 } }] },
      { gen: 'abandon', n: 70, mode: 'capsize', from: '08:01:30', to: '08:08:00', oil: 0.4, toward: { place: 'ford_island_nas' } },
    ],
    camera: { dist: 90, az: 200, el: 9, fov: 32, t: '08:11:00' },
  },
  oklahoma_decastro_cutting_parties: {
    frame: { entity: 'oklahoma', spot: 'midships' }, radius: 90, window: ['09:30:00', '18:30:00'],
    stage: [-0.2, 0.0, 0.22].map((h, k) => ({ gen: 'men', n: k === 2 ? 4 : 5, at: { hull: h }, r: 3, dress: [['coveralls', 3], ['dungarees', 2], ['civilian_m', 1]], from: `${['09:30', '10:05', '11:20'][k]}:00`,
      steps: [{ hold: [['kneel', 4], ['crouch', 2], ['idle', 1]], until: '18:30:00', jitter: 40 }] })),
    camera: { dist: 40, az: 200, el: 18, fov: 30, t: '16:30:00', focus: { first: true } },
    notes: ['Three working parties of yard workers and sailors (14 figures for about 20) kneel at their cuts on the upturned bottom from 09:30 (first party; the others at 10:05 and 11:20, interpolated) to 18:30 (the work went on through the night; the staged window ends after the film\'s last shot). Air hoses, compressors on Maryland and the chipping hammers are not drawn.'],
  },
  utah_vaessen_cut_from_hull: {
    frame: { entity: 'utah', spot: 'midships' }, radius: 60, window: ['08:40:00', '12:00:00'],
    stage: [{ gen: 'men', n: 6, at: { hull: 0.1 }, r: 2.5, dress: [['dungarees', 3], ['skivvies', 2]], steps: [{ hold: [['kneel', 3], ['idle', 1]], until: '12:00:00' }] }],
    camera: { dist: 30, az: 200, el: 20, fov: 28, t: '09:30:00', focus: { first: true } },
    notes: ['Start 08:40 and end 12:00 are interpolated (the record gives only "after 08:15"; Vaessen was freed later in the day).'],
  },
  kaneohe_john_finn_machine_gun: {
    frame: { world: { apron: 'kaneohe_apron', u: 0.42, v: 0.62 } }, radius: 40, window: ['08:00:00', '10:15:00'],
    stage: [{ gen: 'gun', at: { anchor: true }, face: 20, crew: 3, name: ['John W. Finn'], dress: 'dungarees', hat: 'none', arriveFrom: { anchor: true, dx: -40, dz: 30 }, from: '08:00:30', fire: '08:02:00', until: '10:15:00', steady: true }],
    camera: { dist: 14, az: 80, el: 8, fov: 28, t: '08:20:00', focus: { person: 'John W. Finn' } },
    notes: ['Position on the ramp is schematic (posConfidence low); two ordnancemen feed the gun.'],
  },
  kaneohe_first_strafing: {
    frame: { world: { apron: 'kaneohe_apron', u: 0.5, v: 0.5 } }, radius: 220, window: ['07:46:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 70, base: 'kaneohe_nas', apron: 'kaneohe_apron', alarm: '07:48:20', dress: NAS, rifles: 0.25 }],
    camera: { dist: 110, az: 70, el: 14, fov: 32, t: '07:52:00' },
  },
  ewa_alarm_and_strafing: {
    frame: { world: { apron: 'ewa_apron', u: 0.5, v: 0.5 } }, radius: 220, window: ['07:53:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'ewa_mcas', apron: 'ewa_apron', alarm: '07:55:30', dress: MAR, rifles: 0.55, hat: 'none' }],
    camera: { dist: 90, az: 120, el: 11, fov: 32, t: '08:02:00' },
  },
  hickam_parade_ground_guns: {
    frame: { world: { obj: 'hickam_flagpole' } }, radius: 130, window: ['07:58:00', '09:30:00'],
    stage: [
      { gen: 'men', n: 70, at: { obj: 'hickam_barracks_mess_hall', dx: -60, dz: -40 }, r: 45, dress: ARMY, from: '08:00:00', spread: 240, steps: [{ go: { obj: 'hickam_flagpole' }, r: 60, clip: 'run' }, { hold: [['look_up', 3], ['crouch', 2], ['prone', 2], ['idle', 1], ['point_sky', 1]], until: '09:30:00' }] },
      { gen: 'men', n: 16, at: { obj: 'hickam_flagpole', dx: 20, dz: 10 }, r: 40, dress: 'army_khaki', prop: 'rifle', from: '08:03:00', spread: 200, steps: [{ hold: 'fire_rifle', until: '09:30:00' }] },
      { gen: 'gun', at: { obj: 'hickam_flagpole', dx: -30, dz: 25 }, face: 240, crew: 3, dress: 'army_khaki', arriveFrom: { obj: 'hickam_flagpole', dx: 30, dz: -30 }, from: '08:03:00', fire: '08:04:30', until: '08:07:30', steps: [{ hold: 'collapse_back', until: '+1.2' }, { hold: 'lie_dead', until: '09:30:00' }] },
      { gen: 'gun', at: { obj: 'hickam_flagpole', dx: -31, dz: 26.5 }, face: 240, crew: 2, dress: 'army_khaki', arriveFrom: { obj: 'hickam_flagpole', dx: 10, dz: -20 }, from: '08:07:45', fire: '08:08:20', until: '08:09:10', steps: [{ hold: 'collapse_fwd', until: '+1.1' }, { hold: 'lie_dead', until: '09:30:00' }] },
    ],
    camera: { dist: 80, az: 140, el: 12, fov: 32, t: '08:06:00' },
    notes: ['The two machine-gun crews who were killed in turn are shown falling and lying still (times 08:07:30 and 08:09:10 interpolated); no wounds are drawn.'],
  },
  hickam_first_bombs_on_the_flight_line: {
    frame: { world: { apron: 'hickam_apron', u: 0.5, v: 0.5 } }, radius: 320, window: ['07:53:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'hickam_field', apron: 'hickam_apron', alarm: '07:55:20', dress: ARMY, rifles: 0.12 }],
    camera: { dist: 80, az: 120, el: 10, fov: 32, t: '08:01:00' },
  },
  hickam_hunt_guns_in_bomb_craters: {
    frame: { world: { obj: 'hickam_hangar_3_5', dx: 32, dz: 51 } }, radius: 120, window: ['08:20:00', '09:45:00'],
    stage: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => ({ gen: 'gun', at: { anchor: true, dx: Math.round(Math.cos(k * 2.4) * (18 + k * 7)), dz: Math.round(Math.sin(k * 2.4) * (18 + k * 7)) }, face: (k * 97) % 360, crew: 3, gunnerClip: 'gunner', dress: 'army_helmet', arriveFrom: { anchor: true, dx: 60, dz: -40 }, from: '08:22:00', fire: `08:${26 + k}:00`, until: '09:45:00' })),
    camera: { dist: 26, az: 130, el: 18, fov: 32, t: '09:00:00', focus: { first: true } },
    notes: ['Ten gun positions of three men each (research: about a dozen guns, about 30 men); crater positions are a schematic spiral centred 60 m in front of Hangars 3/5 (research: "between the hangars; a sandbagged gun in front of Hangar 5"), moved clear of building footprints; the first staging centred it among the barracks.'],
  },
  wheeler_dive_bombing_and_tent_city: {
    frame: { world: { obj: 'wheeler_tent_8' } }, radius: 260, window: ['07:50:00', '08:25:00'],
    stage: [
      { gen: 'men', n: 60, at: { obj: 'wheeler_tent_8' }, r: 45, dress: [['skivvies', 5], ['pyjamas', 1], ['army_khaki', 3]], from: '07:51:15', spread: 70, steps: [{ go: { away: 70 }, r: 30, clip: 'run' }, { hold: [['prone', 3], ['crouch', 3], ['look_up', 1]], until: '08:01:00', jitter: 240 }, { go: { row: 'wheeler_field' }, r: 12, clip: 'run' }, { hold: [['push', 0], ['idle', 2], ['kneel', 1], ['look_up', 1]], until: '08:25:00' }] },
      { gen: 'pushCrews', base: 'wheeler_field', crews: 6, per: 5, from: '07:59:00', spread: 200, until: '08:25:00', dress: [['army_khaki', 3], ['skivvies', 3], ['coveralls', 2]] },
    ],
    camera: { dist: 30, az: 140, el: 10, fov: 32, t: '08:06:00', focus: { role: 'push' } },
  },
  welch_and_taylor_drive_to_haleiwa: {
    frame: { world: { row: 'haleiwa_field' } }, radius: 90, window: ['08:10:00', '08:32:00'],
    stage: [
      // Taylor's Buick (research: "drive a Buick 16 km"): up the west side of the strip from its south-west end, slowing, and stops
      // 22 m behind the P-40 row (row axis 035, aircraft facing 125); the two pilots get out and run to their aircraft
      // the pilots run to the port wing roots of the two P-40s the battle plan has them take off in (us_p40_taylor / us_p40_welch,
      // the last two of the row at its north-east end) and climb in
      { gen: 'car', path: [[{ row: 'haleiwa_field', dx: -167, dz: 200 }, '08:21:36'], [{ row: 'haleiwa_field', dx: -8, dz: -24 }, '08:22:02'], [{ row: 'haleiwa_field', dx: 11, dz: -43.6 }, '08:22:08']],
        riders: { name: ['Kenneth M. Taylor', 'George S. Welch'], dress: 'evening', go: [{ row: 'haleiwa_field', dx: 21.0, dz: -30.7 }, { row: 'haleiwa_field', dx: 29.0, dz: -42.1 }], climb: 6, face: 215 } },
      { gen: 'men', n: 8, at: { row: 'haleiwa_field' }, r: 14, dress: [['coveralls', 3], ['army_khaki', 2]], steps: [{ hold: [['kneel', 2], ['idle', 2], ['carry_box', 0]], until: '08:27:00' }, { go: { away: 14 }, clip: 'walk' }, { hold: [['wave_cap', 1], ['idle', 2], ['look_up', 1]], until: '08:32:00' }] },
    ],
    camera: { dist: 28, az: 140, el: 9, fov: 30, t: '08:22:12', focus: { person: 'George S. Welch' } },
    notes: ['Arrival by car at 08:22:09 and climbing in at about 08:22:40 are interpolated from "take off about 08:30". The car is a generic dark late-1930s sedan standing for the Buick of the research (model, colour and who drove are not in the dossier; Taylor is put at the wheel); it comes up behind the parked aircraft from the south-west end of the strip and stops 16 m behind the last two P-40s, which are the ones the battle plan flies as Welch\'s and Taylor\'s (route interpolated).'],
  },
  kimmel_on_the_lawn_at_makalapa: {
    frame: { world: { obj: 'makalapa_house_1', dx: -27, dz: 13 } }, radius: 30, window: ['07:55:30', '08:03:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Husband E. Kimmel'], at: { obj: 'makalapa_house_1', dx: -9 }, dress: 'officer_whites', steady: true, steps: [{ go: { anchor: true }, clip: 'run' }, { hold: 'idle', until: '08:02:00', face: 262 }, { go: { anchor: true, dx: 14, dz: 22 }, clip: 'walk', speed: 2 }, { end: true }] },
      { gen: 'men', n: 1, name: ['Mrs John B. Earle'], at: { anchor: true, dx: 2.5, dz: 1.5 }, dress: 'civilian_f', steady: true, steps: [{ hold: 'look_up', until: '08:03:00', face: 258 }] },
    ],
    camera: { dist: 14, az: 190, el: 6, fov: 30, t: '07:58:00', focus: { person: 'Husband E. Kimmel' } },
    notes: ['Which Makalapa house was Kimmel\'s is not in the dossier: the lawn is placed about 30 m west-south-west of the first modelled Makalapa quarters, facing Battleship Row (bearing about 262).'],
  },
  naval_hospital_nurses: {
    frame: { world: { obj: 'naval_hospital_flagpole' } }, radius: 150, window: ['07:55:00', '11:00:00'],
    stage: [
      { gen: 'men', n: 14, at: { obj: 'naval_hospital_flagpole', dx: 95, dz: 30 }, r: 12, dress: 'nurse', from: '07:57:00', spread: 60, steps: [{ go: { obj: 'naval_hospital_flagpole', dx: -10, dz: -18 }, r: 14, clip: 'run' }, { hold: [['kneel', 3], ['idle', 2]], until: '11:00:00' }] },
      // r5: the wounded in spaced rows on the lawn, one place each (12 men were scattered within 16 m and lay through each other in heaps)
      { gen: 'line', n: 4, a: { obj: 'naval_hospital_flagpole', dx: -26, dz: -17 }, b: { obj: 'naval_hospital_flagpole', dx: -26, dz: -5 }, dress: WH, clip: 'lie_wounded', every: 140, from: '08:27:00', until: '11:00:00' },
      { gen: 'line', n: 4, a: { obj: 'naval_hospital_flagpole', dx: -22.6, dz: -17 }, b: { obj: 'naval_hospital_flagpole', dx: -22.6, dz: -5 }, dress: WH, clip: 'lie_wounded', every: 160, from: '08:31:00', until: '11:00:00' },
      { gen: 'line', n: 4, a: { obj: 'naval_hospital_flagpole', dx: -19.2, dz: -17 }, b: { obj: 'naval_hospital_flagpole', dx: -19.2, dz: -5 }, dress: WH, clip: 'lie_wounded', every: 180, from: '08:36:00', until: '11:00:00' },
      { gen: 'men', n: 10, at: { obj: 'naval_hospital_flagpole' }, r: 30, dress: 'navy_whites', from: '07:58:00', steps: [{ lookUp: '08:10:00' }, { wander: 25, until: '11:00:00' }] },
      { gen: 'stretcher', parties: 4, a: { obj: 'naval_hospital_flagpole', dx: -70, dz: 15 }, b: { obj: 'naval_hospital_flagpole', dx: -15.6, dz: -17 }, bRow: { step: [0, 3.2], row: [3.4, 0], perRow: 5 }, from: '08:24:00', until: '10:30:00' },
    ],
    camera: { dist: 32, az: 120, el: 22, fov: 30, t: '08:40:00', focus: { first: true } },
    notes: ['The nurses\' quarters are taken 95 m east of the hospital flagpole and the dressing station on the lawn beside it (interpolated); 14 nurses stand for "about 30".'],
  },
  opana_radar_detection: {
    frame: { world: { ll: true } }, radius: 25, window: ['06:45:00', '07:42:00'],
    stage: [{ gen: 'operators' }],
    camera: { dist: 28, az: 150, el: 10, fov: 30, t: '07:03:00', focus: { entity: 'opana_radar' } },
    notes: ['Drawn through the radar system\'s operatorPosts(t) when it is loaded (group "opana_operators"); otherwise two seated men at the research position.'],
  },
  kido_butai_launch_deck_crews: {
    frame: { entity: 'akagi', spot: 'midships' }, radius: 140, window: ['05:40:00', '07:40:00'],
    stage: [
      { gen: 'cheer', n: 150, handlers: 18, windows: [['06:00:00', '06:16:00'], ['07:15:00', '07:28:00']] },
      { gen: 'men', n: 3, name: ['Mitsuo Fuchida', 'Mitsuo Matsuzaki', 'Norinobu Mizuki'], at: { spot: 'midships', dx: -6, dz: -8 }, r: 1.5, dress: 'jp_aircrew', from: '05:49:00', steps: [{ hold: 'idle', until: '05:52:30' }, { go: { spot: 'midships', dx: 1, dz: 34 }, r: 2, clip: 'walk' }, { hold: 'climb', until: '+4' }, { end: true }] },
      { gen: 'men', n: 26, at: { spot: 'midships', dx: -5, dz: -12 }, r: 5, dress: 'jp_aircrew', from: '05:46:00', spread: 300, steps: [{ go: { spot: 'midships', dz: 42 }, r: 24, clip: 'run' }, { hold: 'climb', until: '+4' }, { end: true }] },
    ],
    camera: { dist: 55, az: 165, el: 16, fov: 30, t: '06:08:00' },
    notes: ['Aircrews (29 figures, Fuchida\'s three among them) cross the deck to the aircraft pack aft between 05:46 and 05:56 and climb in (times and paths interpolated; the hachimaki presentation is not drawn). The other five carriers get the cheering crews from the ambient generator (110 figures each). Cap-waving comes in hashed bursts of 5-14 s; it is not synchronised with individual take-offs.'],
  },
  ford_island_seaplane_ramp: {
    frame: { world: { apron: 'ford_seaplane_apron', u: 0.5, v: 0.5 } }, radius: 300, window: ['07:53:00', '08:45:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'ford_island_nas', apron: 'ford_seaplane_apron', alarm: '07:55:15', dress: NAS, rifles: 0.2 }],
    camera: { dist: 90, az: 100, el: 14, fov: 32, t: '08:00:30' },
  },
  solace_boats_and_stretcher_parties: {
    frame: { entity: 'solace', spot: 'midships' }, radius: 1200, window: ['08:00:00', '10:30:00'],
    stage: [0, 1].map((k) => ({ gen: 'boat', kind: 'launch', crew: 3, passengers: 6, dress: 'navy_whites', passengerDress: [['navy_whites', 1]], shuttle: 3,
      path: [[{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:0${2 + k}:00`], [{ ship: 'nevada', local: [-80 - 10 * k, 0, -40], t: '08:00:00' }, `08:1${0 + k}:00`], [{ ship: 'arizona', local: [-20 - 6 * k, 0, 99 + 5 * k] }, `08:1${3 + k}:00`], [{ ship: 'arizona', local: [-20 - 6 * k, 0, 99 + 5 * k] }, `08:1${8 + k}:00`], [{ ship: 'nevada', local: [-80 - 10 * k, 0, -40], t: '08:00:00' }, `08:2${1 + k}:00`], [{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:2${8 + k}:00`], [{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:3${3 + k}:00`]] })),
    camera: { dist: 45, az: 150, el: 9, fov: 30, t: '08:12:00', focus: { boat: 0 } },
    notes: ['Two launches run Solace - Arizona\'s port quarter and back three times (11-minute crossings, interpolated), keeping 80 m off Nevada\'s outboard side; they do not avoid other moving vessels.'],
  },
  small_boats_in_the_oil_fires: {
    frame: { world: { ship: 'west_virginia', local: [-70, 0, 0], t: '07:55:00' } }, radius: 320, window: ['08:08:00', '10:30:00'],
    stage: [
      { gen: 'swimmers', n: 70, around: ['west_virginia', 'arizona', 'oklahoma', 'california'], off: [18, 90], from: '08:08:00', spread: 900, oil: 0.9, ashore: 0.55, toward: { place: 'ford_island_nas' } },
      ...[0, 1, 2].map((k) => ({ gen: 'boat', kind: k === 1 ? 'whaleboat' : 'launch', rowers: k === 1, crew: k === 1 ? 6 : 3, passengers: 5, passengerOil: 0.85, shuttle: 5,
        path: [[{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:1${k * 2}:00`], [{ obj: 'quay_f4_head', dx: 105 + 12 * k, dz: 150 + 10 * k }, `08:1${k * 2 + 1}:30`], [{ ship: ['west_virginia', 'arizona', 'oklahoma'][k], local: [-62 - 6 * k, 0, 20 - 30 * k], t: '07:55:00' }, `08:2${k * 2}:00`], [{ ship: ['west_virginia', 'arizona', 'oklahoma'][k], local: [-58 - 6 * k, 0, 40 - 30 * k], t: '07:55:00' }, `08:2${5 + k}:00`], [{ obj: 'quay_f4_head', dx: 105 + 12 * k, dz: 150 + 10 * k }, `08:3${3 + k}:30`], [{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:3${5 + k}:00`], [{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:3${8 + k}:00`]] })),
    ],
    camera: { dist: 45, az: 140, el: 9, fov: 30, t: '08:24:00', focus: { boat: 0 } },
    notes: ['70 swimmers and three boats stand for "hundreds" and "dozens". Boats run from the Ford Island shore just north-east of the gasoline wharf (F-4, where Neosho lay) out into the channel and up the outboard side of the row, 60-75 m off the hulls.'],
  },
  arizona_marines_shapley_swims: {
    frame: { entity: 'arizona', spot: 'quarterdeck' }, radius: 80, window: ['08:06:30', '08:40:00'],
    stage: [{ gen: 'abandon', n: 10, from: '08:06:40', to: '08:08:30', z0: 8, z1: 40, side: 1, oil: 0.85, dress: [['marine_khaki', 1]], toward: { place: 'ford_island_nas' } }],
    camera: { dist: 60, az: 100, el: 10, fov: 30, t: '08:12:00' },
    notes: ['The descent from the mainmast is not drawn: the ten Marines appear on deck by the mainmast after the explosion and go over the starboard (Ford Island) side.'],
  },
  west_virginia_captain_bennion: {
    frame: { entity: 'west_virginia', spot: 'bridge' }, radius: 25, window: ['08:00:00', '08:35:00'],
    stage: [
      { gen: 'carry', a: { spot: 'bridge', dx: 2.4, dz: 1.5 }, b: { spot: 'bridge', dx: -2.6, dz: -4.2 }, lift: '08:10:20', from: '08:09:35', arriveFrom: { spot: 'bridge', dx: -4.5, dz: -5.5 },
        casualty: { name: 'Mervyn S. Bennion', dress: 'officer_whites', steps: [{ hold: 'idle', until: '08:08:00' }, { hold: 'collapse_back', until: '+1.2' }, { hold: 'lie_wounded', until: '08:10:20' }], after: [{ hold: 'lie_wounded', until: '08:30:00' }, { hold: 'lie_dead', until: '08:35:00' }] },
        names: ['Doris Miller', 'Frederic H. White'], dress: ['navy_whites', 'navy_khaki'], skin: [0.93, 0.25], steps: [{ hold: 'kneel', until: '08:10:56' }, { go: { spot: 'bridge', dx: -4.5, dz: -5.5 }, clip: 'run' }, { end: true }] },
      { gen: 'men', n: 4, at: { spot: 'bridge', dx: 1.2, dz: 0.4 }, r: 2.0, dress: [['officer_whites', 2], ['navy_whites', 2], ['navy_khaki', 1]], from: '08:08:30', spread: 50, steady: true,
        steps: [{ hold: 'kneel', until: '08:10:16' }, { go: { spot: 'bridge', dx: -1.6, dz: -3.2 }, r: 1.6, clip: 'walk' }, { hold: [['kneel', 3], ['idle', 2]], until: '08:35:00' }] },
    ],
    camera: { dist: 17, az: 215, el: 28, fov: 28, t: '08:10:22', focus: { person: 'Mervyn S. Bennion' } },
    notes: ['Bennion falls at 08:08 (research); at 08:10:20 (interpolated) Miller and Lt Cdr White carry him on a litter about 8 m across the open bridge platform to its sheltered port forward corner, then go to the machine guns (their own vignette picks them up at 08:11). The later move up to the navigation bridge is not drawn. No wound is shown.'],
  },
  california_ammunition_by_hand: {
    frame: { entity: 'california', spot: 'midships' }, radius: 110, window: ['08:05:00', '10:15:00'],
    stage: [
      { gen: 'line', n: 22, a: { spot: 'midships', dx: -3, dz: 14 }, b: { spot: 'midships', dx: -9, dz: -22 }, dress: WH, from: '08:06:00', until: '10:02:00', steps: [{ abandon: { side: 1, oil: 0.5 } }] },
      { gen: 'abandon', n: 40, from: '10:02:00', to: '10:10:00', side: 1, oil: 0.5, toward: { place: 'ford_island_nas' } },
    ],
    camera: { dist: 70, az: 120, el: 16, fov: 30, t: '08:30:00' },
    notes: ['The line is shown on the weather deck beside the AA battery (the real lines ran up ladders from the third deck). The 10:15 return on board is not modelled.'],
  },
  new_orleans_forgy_pass_the_ammunition: {
    frame: { entity: 'new_orleans', spot: 'midships' }, radius: 70, window: ['07:57:00', '09:45:00'],
    stage: [
      // the hand line runs aft along the port main-deck walkway to the forward port 5-inch mount (the hoists had no power)
      { gen: 'line', n: 34, a: { local: [-6.7, 7.5, -50] }, b: { local: [-6.7, 7.5, -21.5] }, dress: [['skivvies', 3], ['dungarees', 3]], from: '08:00:00', until: '09:45:00' },
      { gen: 'men', n: 1, name: ['Howell M. Forgy'], at: { local: [-5.9, 7.5, -23] }, dress: 'navy_khaki', steady: true, from: '08:02:00', steps: [{ pace: { local: [-5.9, 7.5, -46] }, until: '09:45:00' }] },
      { gen: 'men', n: 4, at: { spot: 'midships', dz: -30 }, r: 6, dress: 'dungarees', prop: 'rifle', steps: [{ hold: 'fire_rifle', until: '08:15:00' }, { end: true }] },
    ],
    camera: { dist: 45, az: 110, el: 20, fov: 30, t: '08:20:00', focus: { person: 'Howell M. Forgy' } },
    notes: ['The hand line (34 men) is placed on the port main-deck walkway from abreast the bridge aft to the forward port 5-inch mount, with Forgy pacing beside it; which deck and which guns the line served is not in the dossier (interpolated). The first staging ran it through the boat stowage.'],
  },
  church_parties_and_liberty_boats: {
    frame: { world: { place: 'battleship_row', dx: 420, dz: 380 } }, radius: 900, window: ['07:20:00', '08:00:00'],
    stage: [0, 1, 2, 3].map((k) => ({ gen: 'boat', kind: k === 3 ? 'whaleboat' : 'launch', rowers: k === 3, crew: k === 3 ? 6 : 3, passengers: k === 3 ? 0 : 10, dress: 'navy_whites',
      path: k % 2 ? [[{ ship: ['', 'maryland', '', 'nevada'][k], local: [-40, 0, 30], t: '07:30:00' }, `07:${28 + 4 * k}:00`], [{ place: 'battleship_row', dx: 500 + 60 * k, dz: 620 }, `07:${40 + 4 * k}:00`], [{ place: 'navy_yard', dx: 380 + 40 * k, dz: -330 }, `07:${46 + 4 * k}:00`]]
        : [[{ place: 'navy_yard', dx: 330 + 50 * k, dz: -360 }, `07:${30 + 5 * k}:00`], [{ place: 'battleship_row', dx: 420 + 50 * k, dz: 520 }, `07:${38 + 5 * k}:00`], [{ ship: ['tennessee', '', 'california'][k], local: [-60, 0, -10], t: '07:30:00' }, `07:${48 + 5 * k}:00`]] })),
    camera: { dist: 45, az: 150, el: 9, fov: 30, t: '07:44:00', focus: { boat: 0 } },
    notes: ['Four boats (three motor launches, one pulling whaleboat) stand for "dozens"; landings and tracks are schematic (posConfidence low) and are snapped to open water.'],
  },
  marine_barracks_parade_ground: {
    frame: { world: { obj: 'marine_barracks_flagpole' } }, radius: 120, window: ['07:52:00', '10:00:00'],
    stage: [
      { gen: 'band', n: 8, cols: 4, guard: 4, at: { obj: 'marine_barracks_flagpole', dz: 9 }, face: 0, dress: 'marine_khaki', guardDress: 'marine_khaki', playFrom: '08:00:00', until: '07:56:30', steps: [{ go: { away: 40 }, r: 15, clip: 'run' }, { hold: [['look_up', 1], ['crouch', 1]], until: '08:05:00' }, { end: true }] },
      { gen: 'men', n: 60, at: { obj: 'marine_barracks_flagpole', dx: 70, dz: 10 }, r: 22, dress: 'marine_khaki', prop: 'rifle', from: '07:57:30', spread: 400, steps: [{ go: { obj: 'marine_barracks_flagpole', dz: 20 }, r: 45, clip: 'run' }, { hold: 'fire_rifle', until: '10:00:00' }] },
      { gen: 'gun', at: { obj: 'marine_barracks_flagpole', dx: -25, dz: 30 }, face: 300, crew: 3, dress: 'marine_khaki', arriveFrom: { obj: 'marine_barracks_flagpole', dx: 60 }, from: '08:13:00', fire: '08:15:00', until: '10:00:00' },
    ],
    camera: { dist: 70, az: 120, el: 20, fov: 32, t: '08:05:00' },
    notes: ['60 riflemen stand for "several hundred"; the barracks side is taken 70 m east of the flagpole (interpolated).'],
  },
  nevada_hill_casts_off: {
    frame: { entity: 'nevada', spot: 'bow' }, radius: 120, window: ['08:30:00', '08:42:00'],
    stage: [
      { gen: 'men', n: 3, at: { spot: 'bow', dz: 4 }, r: 3, dress: 'dungarees', steps: [{ hold: 'haul', until: '08:40:00' }, { end: true }] },
      { gen: 'men', n: 3, at: { spot: 'fantail' }, r: 3, dress: 'dungarees', steps: [{ hold: 'haul', until: '08:40:00' }, { end: true }] },
    ],
    camera: { dist: 26, az: 140, el: 7, fov: 30, t: '08:35:00', focus: { first: true } },
    notes: ['Shown as line handlers on the ship\'s own forecastle and fantail; Hill\'s party on the mooring quay and his swim back are not drawn (the quay tops are not walkable surfaces in the terrain).'],
  },
  maryland_leslie_short_machine_gun: {
    frame: { entity: 'maryland', spot: 'bridge' }, radius: 25, window: ['07:50:00', '08:05:00'],
    stage: [{ gen: 'gun', at: { local: [-5.6, 14.9, -28.5] }, face: 265, crew: 1, name: ['Leslie V. Short'], dress: 'navy_whites', sitUntil: '07:55:45', fire: '07:56:05', until: '08:05:00', steady: true }],
    camera: { dist: 18, az: 140, el: 22, fov: 28, t: '07:57:00', focus: { person: 'Leslie V. Short' } },
    notes: ['"A topside machine-gun station" is placed on the port platform beside the foremast, below the bridge (toward the Southeast Loch torpedo track).'],
  },
  ward_first_shot: {
    frame: { entity: 'ward', spot: 'forecastle' }, radius: 60, window: ['06:30:00', '06:56:00'],
    stage: [
      { gen: 'gun', at: { spot: 'forecastle', dz: 3 }, face: 0, crew: 7, gunnerClip: 'loader', dress: 'dungarees', hat: 'helmet', arriveFrom: { spot: 'midships' }, from: '06:40:00', fire: '06:44:00', until: '06:56:00' },
      { gen: 'gun', at: { spot: 'midships', dx: 2.5, dz: -4 }, face: 90, crew: 7, gunnerClip: 'loader', dress: 'dungarees', hat: 'helmet', arriveFrom: { spot: 'midships', dz: 12 }, from: '06:40:00', fire: '06:44:00', until: '06:56:00' },
      { gen: 'men', n: 4, at: { spot: 'fantail' }, r: 2.5, dress: 'dungarees', hat: 'helmet', from: '06:42:00', steps: [{ hold: [['kneel', 1], ['idle', 1]], until: '06:56:00' }] },
      { gen: 'men', n: 2, name: ['William W. Outerbridge'], at: { spot: 'bridge' }, r: 1.5, dress: [['pyjamas', 1]], from: '06:40:30', steps: [{ hold: 'idle', until: '06:56:00' }] },
    ],
    camera: { dist: 38, az: 100, el: 10, fov: 30, t: '06:45:00' },
    notes: ['Gun crews of seven at No. 1 (forecastle) and No. 3 (starboard, amidships) guns; crew sizes and exact gun positions on the model are interpolated.'],
  },
  sunday_church_goers: {
    frame: { world: { ll: true } }, radius: 90, window: ['07:30:00', '09:30:00'],
    stage: [{ gen: 'men', n: 26, at: { anchor: true }, r: 55, dress: [['civilian_m', 4], ['civilian_f', 4], ['navy_whites', 1]], hatMix: 0.35, steps: [{ wander: 30, until: '08:06:00' }, { lookUp: '09:30:00', face: 290 }] }],
    camera: { dist: 60, az: 120, el: 8, fov: 30, t: '08:10:00' },
    notes: ['Sparse Honolulu: 26 civilians on open ground near the research position (downtown streets are not modelled); from 08:06 they stand and look toward the smoke over Pearl Harbor (bearing about 290).'],
  },
  tennessee_fights_burning_oil: {
    frame: { entity: 'tennessee', spot: 'fantail' }, radius: 40, window: ['08:10:00', '12:00:00'],
    stage: [{ gen: 'men', n: 12, at: { spot: 'fantail', dz: 2 }, r: 7, dress: WH, face: 180, spread: 300, steps: [{ hold: [['hose', 3], ['carry_box', 0], ['idle', 1]], until: '12:00:00', face: 170 }] }],
    camera: { dist: 55, az: 160, el: 16, fov: 30, t: '08:40:00' },
  },
  bellows_field_pilots_cut_down: {
    frame: { world: { row: 'bellows_field' } }, radius: 150, window: ['08:28:00', '09:15:00'],
    stage: [
      { gen: 'men', n: 24, at: { row: 'bellows_field', dx: 60, dz: 40 }, r: 25, dress: ARMY, from: '08:30:30', spread: 120, steps: [{ go: { row: 'bellows_field' }, r: 18, clip: 'run' }, { hold: [['kneel', 2], ['idle', 1], ['carry_box', 0]], until: '09:00:00' }, { hold: [['crouch', 2], ['prone', 2], ['look_up', 1]], until: '09:15:00' }] },
      { gen: 'men', n: 8, at: { row: 'bellows_field', dx: 30, dz: -30 }, r: 20, dress: 'army_khaki', prop: 'rifle', from: '08:50:00', steps: [{ hold: 'fire_rifle', until: '09:15:00' }] },
    ],
    camera: { dist: 110, az: 60, el: 12, fov: 32, t: '09:00:30' },
  },
  schofield_barracks_quadrangles: {
    frame: { world: { place: 'schofield_barracks' } }, radius: 130, window: ['07:54:00', '09:00:00'],
    stage: [
      { gen: 'men', n: 50, at: { anchor: true }, r: 60, dress: [['army_khaki', 4], ['skivvies', 2], ['coveralls', 1]], from: '07:55:30', spread: 150, steps: [{ lookUp: '08:05:00' }, { hold: [['look_up', 2], ['crouch', 1], ['idle', 1], ['point_sky', 1]], until: '09:00:00' }] },
      { gen: 'men', n: 12, at: { anchor: true, dx: 20 }, r: 50, dress: 'army_khaki', prop: 'rifle', from: '08:05:00', spread: 300, steps: [{ hold: 'fire_rifle', until: '09:00:00' }] },
    ],
    camera: { dist: 110, az: 140, el: 14, fov: 32, t: '08:10:00' },
  },
  vestal_cassin_young_swims_back: {
    frame: { entity: 'vestal', spot: 'midships' }, radius: 90, window: ['08:01:00', '08:40:00'],
    stage: [{ gen: 'overboard', t: '08:06:07', n: 24, side: 1, back: 0.75, board: 4, z0: -18, z1: 26, boardSpread: 14, names: ['Cassin Young'], nameDress: 'officer_whites', orderUntil: '08:14:00', waverers: 8, oil: 0.85 }],
    camera: { dist: 40, az: 150, el: 30, fov: 30, t: '08:06:40', focus: { role: 'overboard' } },
    notes: ['24 figures stand for "about 100 men blown overboard"; they go over the starboard (channel) side, away from Arizona. Three in four swim back and climb aboard amidships (no ladder is modelled: they climb the plating); Young is first back and orders the men at the rail to their stations until 08:14 (interpolated). His earlier turn at the 3-inch gun and the axes on the mooring lines are not drawn.'],
  },
  hickam_mess_hall_bombed: {
    frame: { world: { obj: 'hickam_barracks_mess_hall', dx: -70, dz: -110 } }, radius: 230, window: ['07:59:00', '08:45:00'],
    stage: [
      { gen: 'men', n: 46, at: { obj: 'hickam_barracks_mess_hall' }, r: 46, dress: ARMY, from: '08:01:00', spread: 100, steps: [{ go: { away: 85 }, r: 30, clip: 'run' }, { hold: [['crouch', 2], ['look_up', 2], ['sit_ground', 2], ['kneel', 1], ['prone', 1]], until: '08:45:00' }] },
      { gen: 'men', n: 10, at: { anchor: true }, r: 30, dress: ARMY, from: '08:02:30', spread: 240, steps: [{ hold: [['lie_wounded', 3], ['sit_ground', 2]], until: '08:45:00' }] },
      { gen: 'stretcher', parties: 4, a: { anchor: true }, b: { obj: 'hickam_station_hospital', dx: 45, dz: 40 }, rb: 16, from: '08:04:00', spread: 300, until: '08:45:00', dress: 'army_khaki', hat: 'none', casualtyDress: ARMY },
    ],
    camera: { dist: 80, az: 250, el: 14, fov: 32, t: '08:04:30' },
    notes: ['The bomb is taken at 08:01 inside the recorded 08:00-08:05 span; 46 runners stand for "several hundred"; the "doors and mattresses" are drawn as litters carried to the station hospital lawn (straight line, about 220 m).'],
  },
  hickam_hospital_annie_fox: {
    frame: { world: { obj: 'hickam_station_hospital', dx: 45, dz: 40 } }, radius: 120, window: ['07:58:00', '10:30:00'],
    stage: [
      { gen: 'men', n: 7, name: ['Annie G. Fox'], at: { anchor: true }, r: 14, dress: 'nurse', from: '08:00:00', spread: 120, steps: [{ wander: 10, until: '10:30:00', rest: [['kneel', 4], ['idle', 1]], pause: 40 }] },
      { gen: 'men', n: 10, at: { anchor: true }, r: 16, dress: 'army_khaki', hat: 'none', from: '08:00:00', spread: 300, steps: [{ wander: 12, until: '10:30:00', rest: [['kneel', 3], ['idle', 1]], pause: 40 }] },
      { gen: 'men', n: 22, at: { anchor: true }, r: 17, dress: ARMY, from: '08:03:00', spread: 3600, steps: [{ hold: [['lie_wounded', 4], ['sit_ground', 2]], until: '10:30:00' }] },
      { gen: 'men', n: 4, at: { anchor: true, dx: 8, dz: 8 }, r: 5, dress: 'civilian_f', from: '08:40:00', spread: 600, steps: [{ hold: [['kneel', 2], ['idle', 1]], until: '10:30:00' }] },
      { gen: 'stretcher', parties: 3, a: { anchor: true, dx: 70, dz: 80 }, b: { anchor: true }, rb: 14, from: '08:03:00', spread: 240, until: '10:20:00', dress: 'army_khaki', hat: 'none', casualtyDress: ARMY },
    ],
    camera: { dist: 50, az: 130, el: 12, fov: 30, t: '08:30:00' },
    notes: ['The lawn is taken on the side of the station hospital that faces the barracks (interpolated; the building position itself is an estimate). 7 nurses, 10 medics, 22 wounded arriving over an hour and four volunteer wives follow the dossier\'s counts at reduced scale.'],
  },
  tripler_hospital_surgeons_called: {
    frame: { world: { obj: 'tripler_ward_1', dx: -30, dz: 10 } }, radius: 120, window: ['09:00:00', '11:30:00'],
    stage: [
      { gen: 'men', n: 10, at: { anchor: true }, r: 16, dress: 'nurse', from: '09:00:00', spread: 300, steps: [{ wander: 11, until: '11:30:00', rest: [['kneel', 4], ['idle', 1]], pause: 40 }] },
      { gen: 'men', n: 18, at: { anchor: true }, r: 18, dress: ARMY, from: '09:05:00', spread: 4800, steps: [{ hold: [['lie_wounded', 4], ['sit_ground', 2]], until: '11:30:00' }] },
      { gen: 'stretcher', parties: 3, a: { anchor: true, dx: -45, dz: 30 }, b: { anchor: true }, rb: 14, from: '09:04:00', spread: 400, until: '11:20:00', dress: 'army_khaki', hat: 'none', casualtyDress: ARMY },
      { gen: 'men', n: 4, name: ['John J. Moorhead'], at: { anchor: true, dx: -50, dz: 34 }, r: 3, dress: 'civilian_m', from: '09:20:00', spread: 40, steps: [{ go: { anchor: true, dx: 14, dz: -8 }, clip: 'walk', speed: 2 }, { end: true }] },
      { gen: 'men', n: 12, at: { anchor: true, dx: 26, dz: 22 }, r: 9, dress: [['civilian_m', 3], ['civilian_f', 3]], from: '09:40:00', spread: 2400, steps: [{ hold: [['idle', 3], ['stand_ease', 1]], until: '11:30:00' }] },
    ],
    camera: { dist: 55, az: 140, el: 12, fov: 30, t: '10:00:00' },
    notes: ['Lawn beside the first modelled ward of the 1941 hospital (position estimate, +-600 m). Ten nurses, 18 wounded arriving over 80 minutes, three litter parties from the unloading point (trucks are not drawn), Moorhead and three surgeons arriving on foot at 09:20 and a dozen blood donors from 09:40: all counts and minute timings interpolated.'],
  },
  information_center_tyler: {
    frame: { world: { place: 'info_center' } }, radius: 25, window: ['07:02:00', '07:45:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Kermit A. Tyler'], at: { anchor: true }, dress: 'army_khaki', hat: 'none', prop: 'desk', face: 200, steady: true, steps: [{ hold: 'sit', until: '07:20:00', face: 200 }, { hold: 'sit_phone', until: '07:22:30', face: 200 }, { hold: 'sit', until: '07:45:00', face: 200 }] },
      { gen: 'men', n: 1, name: ['Joseph P. McDonald'], at: { anchor: true, dx: 5.5, dz: 2.5 }, dress: 'army_khaki', hat: 'none', face: 250, steady: true, steps: [{ hold: 'phone', until: '07:19:20', face: 250 }, { go: { anchor: true, dx: 1.7, dz: 0.9 }, clip: 'walk' }, { hold: 'idle', until: '07:25:00' }, { go: { anchor: true, dx: 5.5, dz: 2.5 }, clip: 'walk' }, { hold: 'idle', until: '07:45:00' }] },
    ],
    camera: { dist: 9, az: 165, el: 9, fov: 30, t: '07:21:00', focus: { person: 'Kermit A. Tyler' } },
    notes: ['CUTAWAY, not a reconstruction of the room: the Information Center was indoors in a building that is not modelled. Tyler at a table and McDonald at the switchboard are set in the open at the radar system\'s Information Center position so that the 07:20 telephone call can be shown; the plotting table and balcony are not drawn.'],
  },
  prep_flag_morning_colors: { ambient: 'ships', notes: ['Drawn by the ambient ship generator: a colour detail at the stern flagstaff and a jack party at the bow of every US ship larger than a yard craft, bands and Marine guards on the battleships, 07:50 to the alarm.'] },
};

const AMBIENT = {
  basis: I,
  ships: {
    perMetre: { BB: 0.62, CA: 0.36, CL: 0.36, DD: 0.2, DM: 0.2, DMS: 0.2, AVD: 0.2, SS: 0.07, default: 0.2 }, minLength: 28, max: 125,
    window: ['07:30:00', '10:30:00'], alarm: '07:55:30', alarmSpread: 70, note: 'figures on deck per metre of ship length; a battleship shows about 115 of her 1,300-1,500 men (most were below or closed up inside)',
  },
  carriers: { n: 110, handlers: 14, window: ['05:40:00', '07:40:00'], windows: [['06:00:00', '06:16:00'], ['07:15:00', '07:28:00']], skip: ['akagi'] },
  bases: [
    { id: 'hickam_field', crews: 3, n: 70, alarm: '07:55:20', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'wheeler_field', crews: 2, n: 70, alarm: '07:51:20', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'ford_island_nas', crews: 2, n: 70, alarm: '07:55:20', dress: NAS, window: ['07:30:00', '10:00:00'] },
    { id: 'kaneohe_nas', crews: 2, n: 50, alarm: '07:48:30', dress: NAS, window: ['07:30:00', '10:00:00'] },
    { id: 'ewa_mcas', crews: 2, n: 50, alarm: '07:55:40', dress: MAR, window: ['07:30:00', '10:00:00'] },
    { id: 'bellows_field', crews: 1, n: 30, alarm: '08:30:30', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'haleiwa_field', n: 10, alarm: null, dress: ARMY, window: ['07:30:00', '10:00:00'] },
  ],
  honolulu: [
    { id: 'aloha_tower', place: 'aloha_tower', n: 16, lookAt: '08:06:00' }, { id: 'honolulu', place: 'honolulu_city', n: 18, lookAt: '08:08:00' },
    { id: 'ford_shore', place: 'ford_island_nas', dx: 560, dz: 60, n: 24, lookAt: '07:56:30', dress: NAS, note: 'men on Ford Island\'s south-east shore opposite Battleship Row' },
  ],
};

const out = { meta: {
  generatedBy: 'tools/ppl-build.mjs from research/people.json (facts) + the STAGING table in that tool (what is drawn)',
  fields: 'id, researchId, title (proper title, from src/systems/ui/titles.js), t0, t1 (HST clock strings; staged window), research { t, tEnd, place, count, countNote, actions, dress, who, outcome, confidence, posConfidence, source }, frame { entity + spot | world }, anchor { lat, lon, x, z }, radius, cast, directives, camera { dist, az, el, fov, t }, staged, basis, notes',
  counts: {},
}, ambient: AMBIENT, vignettes: [] };

for (const v of people.vignettes) {
  const st = STAGING[v.id] || null, p = v.place || {};
  const w = p.lat != null ? toWorld(p.lat, p.lon) : null;
  const rec = {
    id: v.id, researchId: v.id, title: VIGNETTE_TITLES[v.id] || titleFromId(v.id),
    t0: st && st.window ? st.window[0] : v.t.length === 5 ? v.t + ':00' : v.t, t1: st && st.window ? st.window[1] : (v.tEnd ? (v.tEnd.length === 5 ? v.tEnd + ':00' : v.tEnd) : null),
    research: { t: v.t, tEnd: v.tEnd || null, shipId: p.shipId || null, baseId: p.baseId || null, detail: p.detail, count: v.count, countNote: v.countNote || null, actions: v.actions, dress: v.dress, who: v.who, outcome: v.outcome || null, medal: v.medal || null, confidence: v.confidence, posConfidence: p.posConfidence, posUncertaintyM: p.posUncertaintyM ?? null, source: v.source },
    frame: st && st.frame ? st.frame : (p.shipId ? { entity: p.shipId } : { world: { ll: true } }),
    anchor: w ? { lat: p.lat, lon: p.lon, x: +w.x.toFixed(1), z: +w.z.toFixed(1) } : null,
    radius: st ? st.radius || 60 : 60,
    cast: (v.who || []).map((q) => ({ name: q.name, rank: q.rank, role: q.role })),
    directives: st && st.stage ? st.stage : [],
    camera: st ? st.camera || null : null,
    staged: !!(st && (st.stage || st.ambient)), ambient: st && st.ambient ? st.ambient : undefined,
    basis: st && st.window ? 'research (who, where, what) + interpolated staging window, counts and positions' : 'research',
    notes: st ? st.notes || [] : ['Not staged: indoors, airborne, off the map, or outside the people system\'s scope.'],
  };
  if (rec.frame.entity && shipRec[rec.frame.entity]) { const s = shipRec[rec.frame.entity], sw = toWorld(s.lat, s.lon); rec.fallback = { x: +sw.x.toFixed(1), z: +sw.z.toFixed(1), headingDeg: s.headingDeg, length: s.lengthM, beam: s.beamM }; }
  out.vignettes.push(rec);
}
for (const id of Object.keys(STAGING)) if (!people.vignettes.find((v) => v.id === id)) throw new Error('staging for unknown research vignette ' + id);
out.meta.counts = { research: people.vignettes.length, staged: out.vignettes.filter((v) => v.staged).length };
fs.writeFileSync(path.join(ROOT, 'data/vignettes.json'), JSON.stringify(out, null, 1));
console.log(`data/vignettes.json: ${out.meta.counts.research} vignettes, ${out.meta.counts.staged} staged`);
