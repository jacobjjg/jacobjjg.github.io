#!/usr/bin/env node
// Builds data/vignettes.json: every vignette of research/people.json (facts copied, not retyped) merged with the
// STAGING table below (what the people system draws for it).  Run after editing the staging:
//     node --import ./tools/node-three.mjs tools/ppl-build.mjs
// Directive vocabulary: src/systems/people/README.md ("data/vignettes.json").
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from './node-env.mjs';
import { toWorld } from '../src/core/geo.js';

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
    camera: { dist: 55, az: 60, el: 14, fov: 30, t: '08:00:30' },
    notes: ['Guard of 6 Marines, two ranks of 12 and the conductor\'s beat (clip "haul") are interpolated; the band plays 08:00:00-08:01:35 and does not duck (steady) - the record says it finished the anthem under strafing.'],
  },
  arizona_band_last_colors: {
    frame: { entity: 'arizona', spot: 'fantail' }, radius: 40, window: ['07:52:00', '07:58:00'],
    stage: [{ gen: 'band', n: 21, cols: 7, guard: 4, at: { spot: 'fantail', dz: -7 }, face: 180, playFrom: '08:00:00', until: '07:55:40', steps: [{ go: { spot: 'midships' }, r: 6, clip: 'run' }, { end: true }] }],
    camera: { dist: 60, az: 50, el: 12, fov: 30, t: '07:54:30' },
    notes: ['They never played: at the alarm (07:55:40, interpolated) they run forward to their battle station below the forward turrets and leave the deck.'],
  },
  west_virginia_doris_miller: {
    frame: { entity: 'west_virginia', spot: 'bridge' }, radius: 30, window: ['08:09:00', '08:40:00'],
    stage: [
      { gen: 'gun', at: { spot: 'bridge', dx: -3.2, dz: 7 }, face: 270, crew: 2, name: ['Doris Miller', 'Victor Delano'], dress: 'navy_whites', arriveFrom: { spot: 'bridge', dz: 2 }, from: '08:11:00', fire: '08:12:00', until: '08:27:00', steps: [{ go: { spot: 'bridge', dz: 1 }, clip: 'run' }, { hold: 'kneel', until: '08:35:00' }, { end: true }] },
      { gen: 'gun', at: { spot: 'bridge', dx: 3.2, dz: 7 }, face: 90, crew: 1, name: ['Frederic White'], dress: 'navy_khaki', arriveFrom: { spot: 'bridge', dz: 2 }, from: '08:11:00', fire: '08:12:00', until: '08:27:00', steps: [{ go: { spot: 'bridge', dz: 1 }, clip: 'run' }, { end: true }] },
    ],
    camera: { dist: 35, az: 250, el: 18, fov: 28, t: '08:15:00' },
    notes: ['Gun positions "just aft of the conning tower" placed 7 m abaft the bridge anchor, one each side; firing 08:12-08:27 (about 15 minutes, start time interpolated).'],
  },
  arizona_fuqua_on_the_quarterdeck: {
    frame: { entity: 'arizona', spot: 'quarterdeck' }, radius: 60, window: ['07:56:00', '09:15:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Samuel G. Fuqua'], at: { spot: 'quarterdeck', dx: 3 }, dress: 'officer_whites', steady: true,
        steps: [{ hold: 'idle', until: '08:05:15' }, { hold: 'collapse_back', until: '08:05:17' }, { hold: 'lie_dead', until: '08:06:30' }, { hold: 'kneel', until: '08:06:40' }, { wander: 9, until: '09:10:00' }, { end: true }] },
      { gen: 'men', n: 8, at: { spot: 'quarterdeck' }, r: 9, dress: WH, from: '08:06:30', steps: [{ hold: [['carry_box', 0], ['kneel', 2], ['idle', 2]], until: '08:20:00', jitter: 400 }, { abandon: { side: 0, oil: 0.5 } }] },
      { gen: 'men', n: 10, at: { spot: 'quarterdeck', dz: 6 }, r: 8, dress: WH, from: '08:07:30', oil: 0.6, steps: [{ hold: [['lie_wounded', 3], ['sit_ground', 3]], until: '09:10:00' }, { end: true }] },
      { gen: 'abandon', n: 34, from: '08:08:00', to: '09:05:00', z0: 30, side: 0, oil: 0.75, toward: { place: 'ford_island_nas' } },
      { gen: 'boat', kind: 'launch', crew: 3, passengers: 8, passengerOil: 0.7, path: [[{ local: [50, 0, 66] }, '08:22:00'], [{ local: [23, 0, 80] }, '08:25:00'], [{ local: [23, 0, 78] }, '08:40:00'], [{ local: [52, 0, 64] }, '08:42:30'], [{ local: [52, 0, 64] }, '08:50:00']] },
    ],
    camera: { dist: 70, az: 20, el: 16, fov: 30, t: '08:30:00' },
    notes: ['Fuqua is knocked down by the quarterdeck bomb at 08:05:15 (ships.json hit time) and gets up 75 s later (interpolated). Counts (8 working, 10 wounded, 34 over the side, one launch) illustrate "perhaps 100 or more passed over the quarterdeck" at reduced scale.'],
  },
  oklahoma_capsizes_men_walk_the_hull: {
    frame: { entity: 'oklahoma', spot: 'midships' }, radius: 130, window: ['07:56:30', '10:00:00'],
    stage: [{ gen: 'abandon', n: 150, mode: 'capsize', from: '07:57:00', to: '08:04:30', oil: 0.8, toward: { place: 'ford_island_nas' } }],
    camera: { dist: 150, az: 320, el: 14, fov: 32, t: '08:06:00' },
    notes: ['150 figures stand for "hundreds". A third jump from the high side early, a sixth slide off the low side, half go over the starboard rail and round the hull with the roll (timed from the ship\'s list curve).'],
  },
  utah_capsizes_tomich_stays_below: {
    frame: { entity: 'utah', spot: 'midships' }, radius: 110, window: ['07:55:00', '10:00:00'],
    stage: [
      { gen: 'men', n: 10, at: { spot: 'fantail', dz: -4 }, r: 5, dress: 'navy_whites', steps: [{ hold: [['attention', 1], ['stand_ease', 2]], until: '07:58:30' }, { lookUp: '08:01:10' }, { abandon: { mode: 'capsize', oil: 0.4 } }] },
      { gen: 'abandon', n: 70, mode: 'capsize', from: '08:01:30', to: '08:08:00', oil: 0.4, toward: { place: 'ford_island_nas' } },
    ],
    camera: { dist: 130, az: 200, el: 12, fov: 32, t: '08:11:00' },
  },
  utah_vaessen_cut_from_hull: {
    frame: { entity: 'utah', spot: 'midships' }, radius: 60, window: ['08:40:00', '12:00:00'],
    stage: [{ gen: 'men', n: 6, at: { hull: 0.1 }, r: 2.5, dress: [['dungarees', 3], ['skivvies', 2]], steps: [{ hold: [['kneel', 3], ['idle', 1]], until: '12:00:00' }] }],
    camera: { dist: 45, az: 210, el: 15, fov: 28, t: '09:30:00' },
    notes: ['Start 08:40 and end 12:00 are interpolated (the record gives only "after 08:15"; Vaessen was freed later in the day).'],
  },
  kaneohe_john_finn_machine_gun: {
    frame: { world: { apron: 'kaneohe_apron', u: 0.42, v: 0.62 } }, radius: 40, window: ['08:00:00', '10:15:00'],
    stage: [{ gen: 'gun', at: { anchor: true }, face: 20, crew: 3, name: ['John W. Finn'], dress: 'dungarees', hat: 'none', arriveFrom: { anchor: true, dx: -40, dz: 30 }, from: '08:00:30', fire: '08:02:00', until: '10:15:00', steady: true }],
    camera: { dist: 30, az: 200, el: 10, fov: 28, t: '08:20:00' },
    notes: ['Position on the ramp is schematic (posConfidence low); two ordnancemen feed the gun.'],
  },
  kaneohe_first_strafing: {
    frame: { world: { apron: 'kaneohe_apron', u: 0.5, v: 0.5 } }, radius: 220, window: ['07:46:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 70, base: 'kaneohe_nas', apron: 'kaneohe_apron', alarm: '07:48:20', dress: NAS, rifles: 0.25 }],
    camera: { dist: 160, az: 150, el: 14, fov: 32, t: '07:52:00' },
  },
  ewa_alarm_and_strafing: {
    frame: { world: { apron: 'ewa_apron', u: 0.5, v: 0.5 } }, radius: 220, window: ['07:53:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'ewa_mcas', apron: 'ewa_apron', alarm: '07:55:30', dress: MAR, rifles: 0.55, hat: 'none' }],
    camera: { dist: 150, az: 120, el: 12, fov: 32, t: '08:02:00' },
  },
  hickam_parade_ground_guns: {
    frame: { world: { obj: 'hickam_flagpole' } }, radius: 130, window: ['07:58:00', '09:30:00'],
    stage: [
      { gen: 'men', n: 70, at: { obj: 'hickam_barracks_mess_hall', dx: -60, dz: -40 }, r: 45, dress: ARMY, from: '08:00:00', spread: 240, steps: [{ go: { obj: 'hickam_flagpole' }, r: 60, clip: 'run' }, { hold: [['look_up', 3], ['crouch', 2], ['prone', 2], ['idle', 1], ['point_sky', 1]], until: '09:30:00' }] },
      { gen: 'men', n: 16, at: { obj: 'hickam_flagpole', dx: 20, dz: 10 }, r: 40, dress: 'army_khaki', prop: 'rifle', from: '08:03:00', spread: 200, steps: [{ hold: 'fire_rifle', until: '09:30:00' }] },
      { gen: 'gun', at: { obj: 'hickam_flagpole', dx: -30, dz: 25 }, face: 240, crew: 3, dress: 'army_khaki', arriveFrom: { obj: 'hickam_flagpole', dx: 30, dz: -30 }, from: '08:03:00', fire: '08:04:30', until: '08:07:30', steps: [{ hold: 'collapse_back', until: '+1.2' }, { hold: 'lie_dead', until: '09:30:00' }] },
      { gen: 'gun', at: { obj: 'hickam_flagpole', dx: -31, dz: 26.5 }, face: 240, crew: 2, dress: 'army_khaki', arriveFrom: { obj: 'hickam_flagpole', dx: 10, dz: -20 }, from: '08:07:45', fire: '08:08:20', until: '08:09:10', steps: [{ hold: 'collapse_fwd', until: '+1.1' }, { hold: 'lie_dead', until: '09:30:00' }] },
    ],
    camera: { dist: 120, az: 250, el: 14, fov: 32, t: '08:06:00' },
    notes: ['The two machine-gun crews who were killed in turn are shown falling and lying still (times 08:07:30 and 08:09:10 interpolated); no wounds are drawn.'],
  },
  hickam_first_bombs_on_the_flight_line: {
    frame: { world: { apron: 'hickam_apron', u: 0.5, v: 0.5 } }, radius: 320, window: ['07:53:00', '08:30:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'hickam_field', apron: 'hickam_apron', alarm: '07:55:20', dress: ARMY, rifles: 0.12 }],
    camera: { dist: 220, az: 30, el: 14, fov: 32, t: '07:58:00' },
  },
  hickam_hunt_guns_in_bomb_craters: {
    frame: { world: { obj: 'hickam_flagpole', dx: 140, dz: 60 } }, radius: 120, window: ['08:20:00', '09:45:00'],
    stage: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map((k) => ({ gen: 'gun', at: { anchor: true, dx: Math.round(Math.cos(k * 2.4) * (18 + k * 7)), dz: Math.round(Math.sin(k * 2.4) * (18 + k * 7)) }, face: (k * 97) % 360, crew: 3, gunnerClip: 'gunner', dress: 'army_helmet', arriveFrom: { anchor: true, dx: 60, dz: -40 }, from: '08:22:00', fire: `08:${26 + k}:00`, until: '09:45:00' })),
    camera: { dist: 110, az: 300, el: 14, fov: 32, t: '09:00:00' },
    notes: ['Ten gun positions of three men each (research: about a dozen guns, about 30 men); crater positions are a schematic spiral.'],
  },
  wheeler_dive_bombing_and_tent_city: {
    frame: { world: { obj: 'wheeler_tent_8' } }, radius: 260, window: ['07:50:00', '08:25:00'],
    stage: [
      { gen: 'men', n: 60, at: { obj: 'wheeler_tent_8' }, r: 45, dress: [['skivvies', 5], ['pyjamas', 1], ['army_khaki', 3]], from: '07:51:15', spread: 70, steps: [{ go: { away: 70 }, r: 30, clip: 'run' }, { hold: [['prone', 3], ['crouch', 3], ['look_up', 1]], until: '08:01:00', jitter: 240 }, { go: { row: 'wheeler_field' }, r: 12, clip: 'run' }, { hold: [['push', 0], ['idle', 2], ['kneel', 1], ['look_up', 1]], until: '08:25:00' }] },
    ],
    camera: { dist: 140, az: 200, el: 14, fov: 32, t: '07:52:30' },
  },
  welch_and_taylor_drive_to_haleiwa: {
    frame: { world: { row: 'haleiwa_field' } }, radius: 90, window: ['08:10:00', '08:32:00'],
    stage: [
      { gen: 'men', n: 2, name: ['George S. Welch', 'Kenneth M. Taylor'], at: { row: 'haleiwa_field', dx: 70, dz: 45 }, r: 2, dress: 'evening', from: '08:22:00', steps: [{ go: { row: 'haleiwa_field', dx: 3 }, r: 7, clip: 'run' }, { hold: 'climb', until: '+5' }, { end: true }] },
      { gen: 'men', n: 8, at: { row: 'haleiwa_field' }, r: 14, dress: [['coveralls', 3], ['army_khaki', 2]], steps: [{ hold: [['kneel', 2], ['idle', 2], ['carry_box', 0]], until: '08:27:00' }, { go: { away: 14 }, clip: 'walk' }, { hold: [['wave_cap', 1], ['idle', 2], ['look_up', 1]], until: '08:32:00' }] },
    ],
    camera: { dist: 60, az: 140, el: 10, fov: 30, t: '08:23:00' },
    notes: ['Arrival by car at 08:22 and climbing in at about 08:24 are interpolated from "take off about 08:30"; the car is not drawn.'],
  },
  kimmel_on_the_lawn_at_makalapa: {
    frame: { world: { obj: 'makalapa_house_1', dx: -22, dz: 6 } }, radius: 30, window: ['07:55:30', '08:03:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Husband E. Kimmel'], at: { obj: 'makalapa_house_1', dx: -9 }, dress: 'officer_whites', steady: true, steps: [{ go: { anchor: true }, clip: 'run' }, { hold: 'idle', until: '08:02:00', face: 262 }, { go: { anchor: true, dx: 14, dz: 22 }, clip: 'walk', speed: 2 }, { end: true }] },
      { gen: 'men', n: 1, name: ['Mrs John B. Earle'], at: { anchor: true, dx: 2.5, dz: 1.5 }, dress: 'civilian_f', steady: true, steps: [{ hold: 'look_up', until: '08:03:00', face: 258 }] },
    ],
    camera: { dist: 22, az: 80, el: 8, fov: 30, t: '07:58:00' },
    notes: ['Which Makalapa house was Kimmel\'s is not in the dossier: the lawn is placed 22 m west of the first modelled Makalapa quarters, facing Battleship Row (bearing about 262).'],
  },
  naval_hospital_nurses: {
    frame: { world: { obj: 'naval_hospital_flagpole' } }, radius: 150, window: ['07:55:00', '11:00:00'],
    stage: [
      { gen: 'men', n: 14, at: { obj: 'naval_hospital_flagpole', dx: 95, dz: 30 }, r: 12, dress: 'nurse', from: '07:57:00', spread: 60, steps: [{ go: { obj: 'naval_hospital_flagpole', dx: -10, dz: -18 }, r: 14, clip: 'run' }, { hold: [['kneel', 3], ['idle', 2]], until: '11:00:00' }] },
      { gen: 'men', n: 12, at: { obj: 'naval_hospital_flagpole', dx: -15, dz: -10 }, r: 16, dress: WH, from: '08:27:00', spread: 1800, oil: 0.6, steps: [{ hold: [['lie_wounded', 4], ['sit_ground', 2]], until: '11:00:00' }] },
      { gen: 'men', n: 10, at: { obj: 'naval_hospital_flagpole' }, r: 30, dress: 'navy_whites', from: '07:58:00', steps: [{ lookUp: '08:10:00' }, { wander: 25, until: '11:00:00' }] },
      { gen: 'stretcher', parties: 4, a: { obj: 'naval_hospital_flagpole', dx: -70, dz: 15 }, b: { obj: 'naval_hospital_flagpole', dx: -12, dz: -14 }, from: '08:24:00', until: '10:30:00' },
    ],
    camera: { dist: 80, az: 210, el: 12, fov: 30, t: '08:40:00' },
    notes: ['The nurses\' quarters are taken 95 m east of the hospital flagpole and the dressing station on the lawn beside it (interpolated); 14 nurses stand for "about 30".'],
  },
  opana_radar_detection: {
    frame: { world: { ll: true } }, radius: 25, window: ['06:45:00', '07:42:00'],
    stage: [{ gen: 'operators' }],
    camera: { dist: 28, az: 150, el: 10, fov: 30, t: '07:03:00' },
    notes: ['Drawn through the radar system\'s operatorPosts(t) when it is loaded (group "opana_operators"); otherwise two seated men at the research position.'],
  },
  kido_butai_launch_deck_crews: {
    frame: { entity: 'akagi', spot: 'midships' }, radius: 140, window: ['05:40:00', '07:40:00'],
    stage: [{ gen: 'cheer', n: 150, handlers: 18, windows: [['06:00:00', '06:16:00'], ['07:15:00', '07:28:00']] }],
    camera: { dist: 120, az: 30, el: 10, fov: 30, t: '06:05:00' },
    notes: ['The other five carriers get the same staging from the ambient generator (110 figures each). Cap-waving comes in hashed bursts of 5-14 s; it is not synchronised with individual take-offs.'],
  },
  ford_island_seaplane_ramp: {
    frame: { world: { apron: 'ford_seaplane_apron', u: 0.5, v: 0.5 } }, radius: 300, window: ['07:53:00', '08:45:00'],
    stage: [{ gen: 'baseRush', n: 80, base: 'ford_island_nas', apron: 'ford_seaplane_apron', alarm: '07:55:15', dress: NAS, rifles: 0.2 }],
    camera: { dist: 200, az: 330, el: 14, fov: 32, t: '07:57:30' },
  },
  solace_boats_and_stretcher_parties: {
    frame: { entity: 'solace', spot: 'midships' }, radius: 60, window: ['08:00:00', '10:30:00'],
    stage: [0, 1].map((k) => ({ gen: 'boat', kind: 'launch', crew: 3, passengers: 6, dress: 'navy_whites', passengerDress: [['navy_whites', 1]], shuttle: 3,
      path: [[{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:0${2 + k}:00`], [{ ship: 'nevada', local: [-80 - 10 * k, 0, -40], t: '08:00:00' }, `08:1${0 + k}:00`], [{ ship: 'arizona', local: [-20 - 6 * k, 0, 99 + 5 * k] }, `08:1${3 + k}:00`], [{ ship: 'arizona', local: [-20 - 6 * k, 0, 99 + 5 * k] }, `08:1${8 + k}:00`], [{ ship: 'nevada', local: [-80 - 10 * k, 0, -40], t: '08:00:00' }, `08:2${1 + k}:00`], [{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:2${8 + k}:00`], [{ local: [-14 - 4 * k, 0, 10 - 26 * k] }, `08:3${3 + k}:00`]] })),
    camera: { dist: 90, az: 240, el: 10, fov: 30, t: '08:08:00' },
    notes: ['Two launches run Solace - Arizona\'s port quarter and back three times (11-minute crossings, interpolated), keeping 80 m off Nevada\'s outboard side; they do not avoid other moving vessels.'],
  },
  small_boats_in_the_oil_fires: {
    frame: { world: { ship: 'west_virginia', local: [-70, 0, 0], t: '07:55:00' } }, radius: 320, window: ['08:08:00', '10:30:00'],
    stage: [
      { gen: 'swimmers', n: 70, around: ['west_virginia', 'arizona', 'oklahoma', 'california'], off: [18, 90], from: '08:08:00', spread: 900, oil: 0.9, ashore: 0.55, toward: { place: 'ford_island_nas' } },
      ...[0, 1, 2].map((k) => ({ gen: 'boat', kind: k === 1 ? 'whaleboat' : 'launch', rowers: k === 1, crew: k === 1 ? 6 : 3, passengers: 5, passengerOil: 0.85, shuttle: 5,
        path: [[{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:1${k * 2}:00`], [{ obj: 'quay_f4_head', dx: 105 + 12 * k, dz: 150 + 10 * k }, `08:1${k * 2 + 1}:30`], [{ ship: ['west_virginia', 'arizona', 'oklahoma'][k], local: [-62 - 6 * k, 0, 20 - 30 * k], t: '07:55:00' }, `08:2${k * 2}:00`], [{ ship: ['west_virginia', 'arizona', 'oklahoma'][k], local: [-58 - 6 * k, 0, 40 - 30 * k], t: '07:55:00' }, `08:2${5 + k}:00`], [{ obj: 'quay_f4_head', dx: 105 + 12 * k, dz: 150 + 10 * k }, `08:3${3 + k}:30`], [{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:3${5 + k}:00`], [{ obj: 'quay_f4_head', dx: 125 + 8 * k, dz: -16 }, `08:3${8 + k}:00`]] })),
    ],
    camera: { dist: 150, az: 140, el: 9, fov: 30, t: '08:30:00' },
    notes: ['70 swimmers and three boats stand for "hundreds" and "dozens". Boats run from the Ford Island shore just north-east of the gasoline wharf (F-4, where Neosho lay) out into the channel and up the outboard side of the row, 60-75 m off the hulls.'],
  },
  arizona_marines_shapley_swims: {
    frame: { entity: 'arizona', spot: 'quarterdeck' }, radius: 80, window: ['08:06:30', '08:40:00'],
    stage: [{ gen: 'abandon', n: 10, from: '08:06:40', to: '08:08:30', z0: 8, z1: 40, side: 1, oil: 0.85, dress: [['marine_khaki', 1]], toward: { place: 'ford_island_nas' } }],
    camera: { dist: 90, az: 300, el: 10, fov: 30, t: '08:12:00' },
    notes: ['The descent from the mainmast is not drawn: the ten Marines appear on deck by the mainmast after the explosion and go over the starboard (Ford Island) side.'],
  },
  west_virginia_captain_bennion: {
    frame: { entity: 'west_virginia', spot: 'bridge' }, radius: 25, window: ['08:00:00', '08:35:00'],
    stage: [
      { gen: 'men', n: 1, name: ['Mervyn S. Bennion'], at: { spot: 'bridge', dx: 3.5, dz: -1 }, dress: 'officer_whites', steady: true, steps: [{ hold: 'idle', until: '08:08:00', face: 90 }, { hold: 'collapse_back', until: '+1.2' }, { hold: 'lie_wounded', until: '08:30:00' }, { hold: 'lie_dead', until: '08:35:00' }] },
      { gen: 'men', n: 5, at: { spot: 'bridge', dx: 2.5, dz: 0.5 }, r: 2.2, dress: [['officer_whites', 2], ['navy_whites', 2], ['navy_khaki', 1]], from: '08:08:30', spread: 60, steady: true, steps: [{ hold: [['kneel', 3], ['idle', 2]], until: '08:35:00' }] },
    ],
    camera: { dist: 30, az: 100, el: 16, fov: 28, t: '08:15:00' },
  },
  california_ammunition_by_hand: {
    frame: { entity: 'california', spot: 'midships' }, radius: 110, window: ['08:05:00', '10:15:00'],
    stage: [
      { gen: 'line', n: 22, a: { spot: 'midships', dx: -3, dz: 14 }, b: { spot: 'midships', dx: -9, dz: -22 }, dress: WH, from: '08:06:00', until: '10:02:00', steps: [{ abandon: { side: 1, oil: 0.5 } }] },
      { gen: 'abandon', n: 40, from: '10:02:00', to: '10:10:00', side: 1, oil: 0.5, toward: { place: 'ford_island_nas' } },
    ],
    camera: { dist: 80, az: 300, el: 16, fov: 30, t: '08:30:00' },
    notes: ['The line is shown on the weather deck beside the AA battery (the real lines ran up ladders from the third deck). The 10:15 return on board is not modelled.'],
  },
  new_orleans_forgy_pass_the_ammunition: {
    frame: { entity: 'new_orleans', spot: 'midships' }, radius: 70, window: ['07:57:00', '09:45:00'],
    stage: [
      { gen: 'line', n: 36, a: { spot: 'midships', dx: 3, dz: 22 }, b: { spot: 'midships', dx: 5, dz: -20 }, dress: [['skivvies', 3], ['dungarees', 3]], from: '08:00:00', until: '09:45:00' },
      { gen: 'men', n: 1, name: ['Howell M. Forgy'], at: { spot: 'midships', dx: 4.5, dz: 20 }, dress: 'navy_khaki', steady: true, from: '08:02:00', steps: [{ pace: { spot: 'midships', dx: 6.5, dz: -18 }, until: '09:45:00' }] },
      { gen: 'men', n: 4, at: { spot: 'midships', dz: -30 }, r: 6, dress: 'dungarees', prop: 'rifle', steps: [{ hold: 'fire_rifle', until: '08:15:00' }, { end: true }] },
    ],
    camera: { dist: 60, az: 100, el: 16, fov: 30, t: '08:20:00' },
  },
  church_parties_and_liberty_boats: {
    frame: { world: { place: 'battleship_row', dx: 420, dz: 380 } }, radius: 900, window: ['07:20:00', '08:00:00'],
    stage: [0, 1, 2, 3].map((k) => ({ gen: 'boat', kind: k === 3 ? 'whaleboat' : 'launch', rowers: k === 3, crew: k === 3 ? 6 : 3, passengers: k === 3 ? 0 : 10, dress: 'navy_whites',
      path: k % 2 ? [[{ ship: ['', 'maryland', '', 'nevada'][k], local: [-40, 0, 30], t: '07:30:00' }, `07:${28 + 4 * k}:00`], [{ place: 'battleship_row', dx: 500 + 60 * k, dz: 620 }, `07:${40 + 4 * k}:00`], [{ place: 'navy_yard', dx: 380 + 40 * k, dz: -330 }, `07:${46 + 4 * k}:00`]]
        : [[{ place: 'navy_yard', dx: 330 + 50 * k, dz: -360 }, `07:${30 + 5 * k}:00`], [{ place: 'battleship_row', dx: 420 + 50 * k, dz: 520 }, `07:${38 + 5 * k}:00`], [{ ship: ['tennessee', '', 'california'][k], local: [-60, 0, -10], t: '07:30:00' }, `07:${48 + 5 * k}:00`]] })),
    camera: { dist: 200, az: 200, el: 10, fov: 30, t: '07:44:00' },
    notes: ['Four boats (three motor launches, one pulling whaleboat) stand for "dozens"; landings and tracks are schematic (posConfidence low) and are snapped to open water.'],
  },
  marine_barracks_parade_ground: {
    frame: { world: { obj: 'marine_barracks_flagpole' } }, radius: 120, window: ['07:52:00', '10:00:00'],
    stage: [
      { gen: 'band', n: 8, cols: 4, guard: 4, at: { obj: 'marine_barracks_flagpole', dz: 9 }, face: 0, dress: 'marine_khaki', guardDress: 'marine_khaki', playFrom: '08:00:00', until: '07:56:30', steps: [{ go: { away: 40 }, r: 15, clip: 'run' }, { hold: [['look_up', 1], ['crouch', 1]], until: '08:05:00' }, { end: true }] },
      { gen: 'men', n: 60, at: { obj: 'marine_barracks_flagpole', dx: 70, dz: 10 }, r: 22, dress: 'marine_khaki', prop: 'rifle', from: '07:57:30', spread: 400, steps: [{ go: { obj: 'marine_barracks_flagpole', dz: 20 }, r: 45, clip: 'run' }, { hold: 'fire_rifle', until: '10:00:00' }] },
      { gen: 'gun', at: { obj: 'marine_barracks_flagpole', dx: -25, dz: 30 }, face: 300, crew: 3, dress: 'marine_khaki', arriveFrom: { obj: 'marine_barracks_flagpole', dx: 60 }, from: '08:13:00', fire: '08:15:00', until: '10:00:00' },
    ],
    camera: { dist: 100, az: 160, el: 12, fov: 32, t: '08:05:00' },
    notes: ['60 riflemen stand for "several hundred"; the barracks side is taken 70 m east of the flagpole (interpolated).'],
  },
  nevada_hill_casts_off: {
    frame: { entity: 'nevada', spot: 'bow' }, radius: 120, window: ['08:30:00', '08:42:00'],
    stage: [
      { gen: 'men', n: 3, at: { spot: 'bow', dz: 4 }, r: 3, dress: 'dungarees', steps: [{ hold: 'haul', until: '08:40:00' }, { end: true }] },
      { gen: 'men', n: 3, at: { spot: 'fantail' }, r: 3, dress: 'dungarees', steps: [{ hold: 'haul', until: '08:40:00' }, { end: true }] },
    ],
    camera: { dist: 70, az: 250, el: 12, fov: 30, t: '08:35:00' },
    notes: ['Shown as line handlers on the ship\'s own forecastle and fantail; Hill\'s party on the mooring quay and his swim back are not drawn (the quay tops are not walkable surfaces in the terrain).'],
  },
  maryland_leslie_short_machine_gun: {
    frame: { entity: 'maryland', spot: 'bridge' }, radius: 25, window: ['07:50:00', '08:05:00'],
    stage: [{ gen: 'gun', at: { spot: 'bridge', dx: -4, dz: 5 }, face: 250, crew: 1, name: ['Leslie V. Short'], dress: 'navy_whites', sitUntil: '07:55:45', fire: '07:56:05', until: '08:05:00', steady: true }],
    camera: { dist: 28, az: 220, el: 16, fov: 28, t: '07:57:00' },
    notes: ['"A topside machine-gun station" is placed on the port side abaft the bridge (toward the Southeast Loch torpedo track).'],
  },
  ward_first_shot: {
    frame: { entity: 'ward', spot: 'forecastle' }, radius: 60, window: ['06:30:00', '06:56:00'],
    stage: [
      { gen: 'gun', at: { spot: 'forecastle', dz: 3 }, face: 0, crew: 7, gunnerClip: 'loader', dress: 'dungarees', hat: 'helmet', arriveFrom: { spot: 'midships' }, from: '06:40:00', fire: '06:44:00', until: '06:56:00' },
      { gen: 'gun', at: { spot: 'midships', dx: 2.5, dz: -4 }, face: 90, crew: 7, gunnerClip: 'loader', dress: 'dungarees', hat: 'helmet', arriveFrom: { spot: 'midships', dz: 12 }, from: '06:40:00', fire: '06:44:00', until: '06:56:00' },
      { gen: 'men', n: 4, at: { spot: 'fantail' }, r: 2.5, dress: 'dungarees', hat: 'helmet', from: '06:42:00', steps: [{ hold: [['kneel', 1], ['idle', 1]], until: '06:56:00' }] },
      { gen: 'men', n: 2, name: ['William W. Outerbridge'], at: { spot: 'bridge' }, r: 1.5, dress: [['pyjamas', 1]], from: '06:40:30', steps: [{ hold: 'idle', until: '06:56:00' }] },
    ],
    camera: { dist: 45, az: 40, el: 12, fov: 30, t: '06:45:00' },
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
    camera: { dist: 50, az: 30, el: 14, fov: 30, t: '08:40:00' },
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
    { id: 'hickam_field', n: 70, alarm: '07:55:20', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'wheeler_field', n: 70, alarm: '07:51:20', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'ford_island_nas', n: 70, alarm: '07:55:20', dress: NAS, window: ['07:30:00', '10:00:00'] },
    { id: 'kaneohe_nas', n: 50, alarm: '07:48:30', dress: NAS, window: ['07:30:00', '10:00:00'] },
    { id: 'ewa_mcas', n: 50, alarm: '07:55:40', dress: MAR, window: ['07:30:00', '10:00:00'] },
    { id: 'bellows_field', n: 30, alarm: '08:30:30', dress: ARMY, window: ['07:30:00', '10:00:00'] },
    { id: 'haleiwa_field', n: 10, alarm: null, dress: ARMY, window: ['07:30:00', '10:00:00'] },
  ],
  honolulu: [
    { id: 'aloha_tower', place: 'aloha_tower', n: 16, lookAt: '08:06:00' }, { id: 'honolulu', place: 'honolulu', n: 18, lookAt: '08:08:00' },
    { id: 'ford_shore', place: 'ford_island_nas', dx: 560, dz: 60, n: 24, lookAt: '07:56:30', dress: NAS, note: 'men on Ford Island\'s south-east shore opposite Battleship Row' },
  ],
};

const out = { meta: {
  generatedBy: 'tools/ppl-build.mjs from research/people.json (facts) + the STAGING table in that tool (what is drawn)',
  fields: 'id, researchId, title, t0, t1 (HST clock strings; staged window), research { t, tEnd, place, count, countNote, actions, dress, who, outcome, confidence, posConfidence, source }, frame { entity + spot | world }, anchor { lat, lon, x, z }, radius, cast, directives, camera { dist, az, el, fov, t }, staged, basis, notes',
  counts: {},
}, ambient: AMBIENT, vignettes: [] };

for (const v of people.vignettes) {
  const st = STAGING[v.id] || null, p = v.place || {};
  const w = p.lat != null ? toWorld(p.lat, p.lon) : null;
  const rec = {
    id: v.id, researchId: v.id, title: v.id.replace(/_/g, ' '),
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
