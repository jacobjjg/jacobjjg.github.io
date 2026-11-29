// PEARL HARBOR - 7 DECEMBER 1941.  The film, part 2 of 2: Battleship Row to the closing cards (chapters 7 - 11).
// Authoring format: README.md of this directory.  Narration is written as `say` and laid out by script_lib.finalize().
// Every factual statement is traced in docs/SOURCES.md (section "Narration fact check").
import { chapter, orbit, chase, vig } from './script_lib.js';

const ROW = ['maryland', 'oklahoma', 'tennessee', 'west_virginia'];
const FUCHIDA = 'w1_akagi_level_01';     // Cdr Mitsuo Fuchida
const MURATA = 'w1_akagi_torp_01';       // Lt Cdr Shigeharu Murata: first torpedo into West Virginia, 07:57:00
const TAKAHASHI = 'w1_shokaku_dive_01';  // Lt Cdr Kakuichi Takahashi: first bomb on Ford Island, 07:55:00
const KUSUMI = 'w1_hiryu_level_01';      // Lt Cdr Tadashi Kusumi: the bomb beside Arizona's Turret II, 08:06:04
const AZ_BLAST = { target: 'arizona', kind: 'magazine_explosion' };
const TITLE = { chapter: true, at: 0.4, dur: 3.2 };   // chapter card; narration starts at 3.6 s
const SHAW_BLAST = { target: 'shaw', kind: 'magazine_explosion' };

// ---------------------------------------------------------------------------------------------------
// 7. BATTLESHIP ROW - 07:55 to 08:25.  The centre of the film.
// ---------------------------------------------------------------------------------------------------
const row = chapter('row', [
  {
    id: 'br_first_bomb', dur: 13, sim: { from: '07:54:49' }, music: 'attack',   // from a boat in the channel 470 m ESE of the ramp: the hangars hid the burst from the ferry landing
    rig: { type: 'fixed', pos: { impact: { target: 'ford_island_nas', kind: 'bomb_ground', n: 0 }, world: [430, 3, 190] }, target: { blend: [TAKAHASHI, { impact: { target: 'ford_island_nas', kind: 'bomb_ground', n: 0 }, world: [0, 12, 0] }], k: [[0.62, 0], [0.84, 1, 'inOutSine']] }, fov: [11, 20], compose: [0, 0.2], handheld: 0.8 },
    transitionIn: { fade: 1.2 }, title: { chapter: true, at: 0.3, dur: 3.0 },
    caption: { place: 'Ford Island', time: 'auto:s', at: 3.3 },
    say: [[3.4, '07:55. A dive bomber puts the harbor\'s first bomb on the seaplane ramp at the southern end of Ford Island.']],
  },
  {
    id: 'br_ramp', dur: 5.5, sim: { from: '07:55:14' },   // fa5: 'Eight more follow it' over bombs that fall (imp_0111 07:55:15.3, imp_0112 07:55:18; the old window held none)
    rig: vig('ford_island_seaplane_ramp', [250, 200], [322, 338], [15, 12], 32, { handheld: 0.5 }),
    caption: { place: 'Seaplane ramp, Ford Island', time: 'auto:s' },
    say: [[2.4, 'Eight more follow it.']],
  },
  {
    id: 'br_west_torp', dur: 9.5, sim: { from: '07:55:43' },
    rig: chase('w1_soryu_torp_02', [30, 24], [4, 2.5], [8, -6], { lookAhead: 60, lookUp: -15, lag: 0.7, bank: 0.35, fov: 46 }),
    caption: { place: 'Northwest of Ford Island', time: 'auto:s' },
    say: 'From the west, torpedo planes sweep in over the berths where the aircraft carriers usually lie.',
  },
  {
    id: 'br_utah_hit', dur: 8, sim: { from: '07:56:03' },
    rig: orbit({ centroid: ['utah', 'raleigh'], world: [0, 8, 0] }, [640, 580], [322, 330], [4, 4.5], 30, { handheld: 0.5 }),   // fa5: off their port (torpedoed) sides, both hulls and both columns (Raleigh's hit 07:56:09) in frame
    caption: { place: 'USS Utah · USS Raleigh', time: 'auto:s' }, labels: ['utah', 'raleigh'],
    say: 'They find the old target ship Utah and the cruiser Raleigh, and torpedo both.',
  },
  {
    id: 'br_loch_run', dur: 10, sim: { from: '07:56:17' },
    rig: chase(MURATA, [28, 22], [6, 3.2], [7, -5], { lookAhead: 50, lookUp: -10, lag: 0.7, bank: 0.35, fov: 44 }),
    caption: { place: 'Southeast Loch', time: 'auto:s' }, labels: [MURATA],
    say: 'From the southeast, the torpedo planes of Akagi and Kaga come down Southeast Loch, some sixty feet above the water.',
  },
  {
    id: 'br_cockpit', dur: 6, sim: 'continue',
    rig: { type: 'mount', entity: MURATA, pos: [0, 1.15, -2.3], look: [0, -0.12, -1], yaw: [-6, 4], level: 0.85, fov: 58, handheld: 0.5 },
    labels: ['west_virginia', 'oklahoma'],
  },
  {
    id: 'br_release', dur: 5.5, sim: ['07:56:35.6', '07:56:39.6'],
    rig: { type: 'flyby', target: MURATA, place: { side: -44, ahead: 14, ground: 2.4, at: 0.45 }, fill: [0.28, 0.4] },
    caption: { place: 'Southeast Loch', time: 'auto:s' },
  },
  {
    id: 'br_wv_hit', dur: 11, sim: { from: '07:56:53' },
    rig: orbit({ centroid: ['west_virginia', 'oklahoma'], world: [0, 12, 0] }, [560, 520], [147, 139], [2.5, 3], 30, { handheld: 0.6 }),
    caption: { place: 'Battleship Row', time: 'auto:s' }, labels: ['west_virginia', 'oklahoma'],
    say: [{ at: 4.8, text: '07:57. The first torpedoes strike West Virginia and Oklahoma.', dur: 4.8 }],   // the hits land at 7.0 s
  },
  {
    id: 'br_ramsey', dur: 9, sim: { from: '07:58:00' },
    rig: orbit({ entity: 'ford_island_nas', world: [0, 25, 0] }, [760, 640], [40, 24], [8, 6], 32),   // from the north-east, upwind: from the south-west the camera started inside the ramp's smoke
    caption: { place: 'Naval Air Station, Ford Island', time: 'auto' },
    say: 'From Ford Island a message goes out in plain language: "Air raid, Pearl Harbor. This is not drill."',
  },
  {
    id: 'br_nevada_band', dur: 7.5, sim: { from: '08:00:20' },
    rig: vig('nevada_band_national_anthem', [58, 46], [52, 70], [15, 12], 30, { handheld: 0.4 }),
    caption: { place: 'USS Nevada', time: 'auto' }, labels: ['nevada'],
    say: 'On Nevada\'s fantail the band plays the national anthem through to the end.',
  },
  {
    id: 'br_oklahoma_hits', dur: 9, sim: { from: '07:57:23' },
    rig: orbit({ entity: 'oklahoma', offset: [0, 10, 0] }, [340, 270], [286, 300], [4, 7], 30, { relative: true, handheld: 0.6 }),
    caption: { place: 'USS Oklahoma', time: 'auto:s' }, labels: ['oklahoma'],
    say: 'Oklahoma takes at least five torpedoes in the first minutes. She begins to roll.',
  },
  {
    id: 'br_wv_settles', dur: 8.5, sim: ['07:58:20', '07:59:26'],
    rig: orbit({ entity: 'west_virginia', offset: [0, 10, 0] }, [310, 260], [328, 346], [6, 9], 30, { relative: true }),
    caption: { place: 'USS West Virginia', time: 'auto' }, labels: ['west_virginia'],
    say: 'West Virginia takes seven. Counterflooding keeps her from capsizing, and she settles upright on the bottom.',
  },
  {
    id: 'br_kaga_shot', dur: 13.5, sim: { from: '08:01:48.3' },   // ends 0.2 s before the aircraft hits the water (08:02:02)
    rig: chase('w1_kaga_torp_05', [34, 28], [4, 2.5], [-9, 7], { lookAhead: 60, lookUp: -15, lag: 0.7, bank: 0.35, fov: 44 }),
    caption: { place: 'Southeast Loch', time: 'auto:s' },
    say: [
      { text: 'The gunners are awake now. Of Kaga\'s twelve torpedo planes, last in line, five are shot down.', dur: 7.2 },
      'They are five of the nine aircraft Japan loses in the first wave.',
    ],
  },
  {
    id: 'br_nevada_torp', dur: 13.5, sim: { from: '08:03:03' },
    rig: orbit({ entity: 'nevada', offset: [0, 10, -20] }, [380, 320], [292, 306], [4, 6], 30, { relative: true, handheld: 0.6 }),
    caption: { place: 'USS Nevada', time: 'auto:s' }, labels: ['nevada'],
    say: [{ at: 0.8, text: '08:03. Nevada\'s gunners bring down a torpedo plane.', dur: 4.4 }, [10.6, 'A torpedo tears open her port bow.']],   // the torpedo hits at 12.0 s
  },
  {
    id: 'br_california', dur: 9, sim: { from: '08:05:03' },   // both torpedoes hit at 3.0 s, under 'Two torpedoes strike'
    rig: orbit({ entity: 'california', offset: [0, 10, 0] }, [400, 340], [262, 276], [4, 5], 30, { relative: true, handheld: 0.6 }),
    caption: { place: 'USS California', time: 'auto:s' }, labels: ['california'],
    say: '08:05. Two torpedoes strike California, moored alone at the head of the row.',
  },
  {
    id: 'br_okla_roll', dur: 10.5, sim: ['08:02:20', '08:05:20'],   // ends before the level bombers' near misses by Maryland (08:05:33), whose columns stood in front of the lens
    rig: vig('oklahoma_capsizes_men_walk_the_hull', [175, 145], [-4, 8], [26, 22], 32),   // fa5: from her starboard quarter, high over Maryland's stern: the rising starboard side and bilge, where the men climb (the old view, off the port bow, saw only the deck)   // the vignette's own hint (130 m, az 215): the men on the turning hull read as people, not specks
    caption: { place: 'USS Oklahoma', time: 'auto' }, labels: ['oklahoma'],
    say: 'Oklahoma is going over. Men climb across her side as she turns, and walk the bottom of the hull.',
  },
  {
    id: 'br_level_high', dur: 9.5, sim: { from: '08:04:24' },
    rig: chase('w1_kaga_level_01', [90, 66], [26, 18], [-20, 12], { lookAhead: 260, lookUp: -150, lag: 0.9, bank: 0.2, fov: 44 }),
    caption: { place: '10,000 feet above Battleship Row', time: 'auto:s' },
    say: { text: 'Now the level bombers: forty-nine aircraft at ten thousand feet, each with one 1,760-pound armor-piercing bomb.', dur: 8.7 },
  },
  {
    id: 'br_az_aft', dur: 8.5, sim: { from: '08:05:12' },
    rig: orbit({ entity: 'arizona', offset: [0, 10, 20] }, [480, 420], [216, 228], [6, 8], 30, { relative: true, handheld: 0.6 }),
    caption: { place: 'USS Arizona · USS Vestal', time: 'auto:s' }, labels: ['arizona', 'vestal'],
    say: { text: '08:05. Bombs strike Arizona aft, and the repair ship Vestal moored beside her.', dur: 6.3 },
  },
  {
    // Beside the formation as it releases (08:05:38, at 6.5 s): the bombardier's line of sight to Arizona ran through
    // 750 - 840 m of cumulus in the cloud field (clouds.insideAt), which contradicts a visual drop - the release itself
    // is the image instead; the next shot rides the bomb.
    id: 'br_bombsight', dur: 10.5, sim: { from: '08:05:31.5' }, music: 'silence',
    rig: chase(KUSUMI, [125, 110], [26, 20], [30, 22], { lookAhead: 20, lookUp: -22, lag: 0.6, bank: 0.2, fov: [36, 34], handheld: 0.3 }),   // fa5: behind and above the V of five (wingmen 40-72 m behind him), so 'five aircraft ... releases together' shows (08:05:38)
    caption: { place: 'Level bombers, carrier Hiryu', time: 'auto:s' }, labels: [KUSUMI],
    say: { text: 'One more formation, five aircraft from the carrier Hiryu, releases together over the row.', dur: 6.0 },
  },
  {
    id: 'br_bomb_fall', dur: 6, sim: ['08:05:58.4', '08:06:03.3'],   // starts under the cloud base (the bomb was inside a cumulus until about 08:05:58.5)
    rig: chase('w1_hiryu_level_01_b800', 7, 1.0, 3.5, { frame: 'body', lookAhead: 60, lag: 0.1, bank: 0, fov: 46, safety: false }),   // beside and behind: the bomb's length reads, Arizona ahead
  },
  {
    id: 'br_az_hit', dur: 21,
    sim: { keys: [[0, { impact: AZ_BLAST, offset: -7 }], [4, { impact: AZ_BLAST, offset: -3 }], [6.5, { impact: AZ_BLAST, offset: -0.5 }], [14, { impact: AZ_BLAST, offset: 2.5 }], [21, { impact: AZ_BLAST, offset: 9.5 }]], unit: 's', interp: 'spline' },   // spline: the speed ramps ease in and out (no rate step)
    rig: orbit({ entity: 'arizona', offset: [0, 18, -20] }, [900, 960], [150, 152], [5, 5.5], 32, { shake: 0.8 }),
    caption: { place: 'USS Arizona', time: 'auto:s', at: 0, dur: 4 },
  },
  {
    id: 'br_az_close', dur: 11, sim: ['08:06:09.5', '08:06:15.8'],   // slow motion (x0.57) of the fireball; ends before the second Hiryu group's five near misses (08:06:16)
    rig: orbit({ entity: 'arizona', offset: [0, 30, -30] }, [600, 660], [58, 64], [6, 9], 34, { handheld: 0.5 }),
    say: [{ at: 4.5, text: 'Arizona\'s forward magazines have exploded.', dur: 3.0 }],
  },
  {
    id: 'br_az_high', dur: 12.5, sim: ['08:06:30', '08:07:40'], music: 'elegy',
    rig: orbit({ entity: 'arizona', offset: [0, 90, 0] }, [1250, 1700], [140, 150], [19, 21], 34),
    caption: { place: 'USS Arizona', time: 'auto' },
    say: [[1.5, 'One thousand, one hundred and seventy-seven of her crew are killed: nearly half of all the Americans who die today.']],
  },
  {
    id: 'br_okla_over', dur: 12, sim: ['08:07:50', '08:08:20'],
    rig: orbit({ entity: 'maryland', offset: [-40, 6, 0] }, [340, 280], [252, 272], [11, 8], 30, { relative: true }),   // from the channel side: the upturned hull with Maryland behind (fd6 tried el 19-15: the bottom still reads flat and the pin falls on Maryland - reverted)
    caption: { place: 'USS Oklahoma', time: 'auto' }, labels: ['oklahoma'],
    say: { text: 'By 08:08 Oklahoma has capsized, her masts in the mud. She loses 429 of her crew. Many are trapped alive inside the hull.', dur: 12.0 },
  },
  {
    id: 'br_tenn', dur: 9.5, sim: { from: '08:08:11' },   // the bombs hit at 3.0 s, under 'Bombs hit Tennessee'
    rig: orbit({ entity: 'tennessee', offset: [0, 14, 0] }, [350, 300], [150, 166], [22, 18], 32, { relative: true, handheld: 0.5 }),
    caption: { place: 'USS Tennessee · USS West Virginia', time: 'auto:s' }, labels: ['tennessee', 'west_virginia'],
    say: { text: 'Bombs hit Tennessee and West Virginia. On West Virginia\'s bridge, Captain Mervyn Bennion is mortally wounded.', dur: 6.7 },
  },
  {
    id: 'br_oil', dur: 9, sim: { from: '08:14:00' },
    rig: orbit({ entity: 'vig_small_boats_in_the_oil_fires', world: [0, 4, 0] }, [195, 165], [204, 214], [8, 7], 26, { lookAt: { blend: ['vig_small_boats_in_the_oil_fires', 'arizona'], k: 0.2, world: [0, 6, 0] } }),   // fa5: closer on the boats, from the SSW, Arizona's burning oil (190 m beyond them) behind them
    caption: { place: 'Battleship Row', time: 'auto' },
    say: 'Burning oil spreads along the row. Men swim through it. Small boats go in after them.',
  },
  {
    id: 'br_utah_over', dur: 9.5, sim: ['08:09:30', '08:12:10'],
    rig: vig('utah_capsizes_tomich_stays_below', [170, 140], [192, 208], [13, 11], 32),
    caption: { place: 'USS Utah', time: 'auto' }, labels: ['utah'],
    say: { text: 'Northwest of Ford Island, Utah rolls over at 08:12. Fifty-eight of her crew die.', dur: 7.4 },
  },
  {
    id: 'br_harbor_burning', dur: 12.5, sim: ['08:20:00', '08:25:00'],
    rig: orbit('battleship_row', [2700, 3200], [152, 164], [13, 16], 32),
    caption: { place: 'Pearl Harbor', time: 'auto' },
    say: 'By 08:25 the first wave is drawing off to the north. In half an hour, four battleships have been sunk or are sinking.',
    transitionOut: { fade: 2 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 8. THE AIRFIELDS
// ---------------------------------------------------------------------------------------------------
const airfields = chapter('airfields', [
  {
    id: 'af_map', dur: 12.5, sim: { at: '07:50:00' }, music: 'tension',
    rig: { type: 'topdown', target: { blend: ['wheeler_field', 'ford_island_nas'], k: 0.25 }, span: [118000, 110000], northUp: true, tilt: 10, fov: 30 },   // fd6: north and wider - Haleiwa's label clears the top bar, Ewa / Hickam stay above the subtitles
    transitionIn: { fade: 1.5 }, title: TITLE,
    labels: ['wheeler_field', 'hickam_field', 'kaneohe_nas', 'ewa_mcas', 'bellows_field', 'haleiwa_field', 'ford_island_nas'], clock: false,
    say: [[3.6, 'The ships are half the plan. The other half is to destroy American air power on the ground, before it can rise.']],
  },
  {
    id: 'af_wheeler_rows', dur: 15, sim: { from: '07:49:20' },
    rig: orbit({ impact: { target: 'wheeler_field', kind: 'bomb_ground', n: 3 }, world: [0, 2, 0] }, [420, 260], [185, 215], [9, 6], 32),
    caption: { place: 'Wheeler Field', time: 'auto' }, labels: ['wheeler_field'],
    say: [
      'At Wheeler Field the Army\'s fighters stand in rows on the apron, wingtip to wingtip.',
      'It is deliberate. The alert in force is against sabotage, and aircraft parked together are easier to guard.',
    ],
  },
  {
    id: 'af_wheeler_attack', dur: 9, sim: { from: '07:51:22' }, music: 'attack',
    // fd6: riding down with one of Zuikaku's divers (w1_zuikaku_dive_08: in the dive from 07:51:22, release 07:51:23, pull-out
    // about 07:51:28 at 200 m): the burning hangar line and the bursts of the divers ahead of her fill the picture below the D3A
    rig: chase('w1_zuikaku_dive_08', [46, 60], [16, 10], [10, 14], { lookAhead: 90, lookUp: -9, lag: 0.7, bank: 0.3, fov: 44, handheld: 0.3 }),
    caption: { place: 'Wheeler Field', time: 'auto:s' },
    say: 'Twenty-five dive bombers from the carrier Zuikaku fall on them. Then Japanese fighters come down to strafe.',
  },
  {
    // fd6: from south of the apron, the parked rows in front of the hangar line; real time over Shokaku's first hangar hits
    // (07:56:30-35), a time-lapse through the rest of them under 'Dive bombers hit the hangars', and the first strafing pass
    // along the line (07:57:52, w1_shokaku_dive_11) under 'Fighters strafe the line'
    // fd6b: the last 4.4 s run at x2.7 (was x3.9) over the strafing pass of w1_shokaku_dive_11 along the line (07:57:52 - 07:57:54, at 9.2 - 9.9 s),
    // and the operator pans left onto the strafed stretch of the line before it comes in (lookAt to the line's middle, a slightly longer lens)
    id: 'af_hickam', dur: 11.8, sim: { keys: [[0, '07:56:27'], [5.2, '07:56:35.5'], [7.4, '07:57:47'], [11.8, '07:57:59']], unit: 's', interp: 'spline' },
    rig: orbit([-20, 8, 3530], [540, 490], [160, 168], [12, 10], [[0, 40], [0.7, 40], [0.86, 34], [1, 34]],
      { handheld: 0.5, lookAt: { blend: [[-20, 8, 3530], [-146, 20, 3675]], k: [[0, 0], [0.6, 0], [0.78, 0.75], [1, 0.8]] } }),
    caption: { place: 'Hickam Field', time: 'auto:s' }, labels: ['hickam_field'],
    say: 'At Hickam Field, beside the harbor entrance, the Army\'s bombers are lined up the same way. Dive bombers hit the hangars. Fighters strafe the line.',
  },
  {
    id: 'af_ewa', dur: 7.5, sim: { from: '08:01:30' },
    rig: vig('ewa_alarm_and_strafing', [190, 150], [112, 128], [13, 11], 32, { handheld: 0.5 }),
    caption: { place: 'Marine Corps Air Station Ewa', time: 'auto' }, labels: ['ewa_mcas'],
    say: 'At Ewa, the Marine air station, thirty-three of forty-eight aircraft are destroyed.',
  },
  {
    id: 'af_kaneohe', dur: 9, sim: ['08:14:00', '08:14:30'],
    rig: orbit([20000, 4, -8445], [470, 420], [36, 50], [15, 12], 34),   // fd6: on the PBY apron (parked-block centre), from upwind (north-east), clear of the smoke
    caption: { place: 'Naval Air Station Kaneohe Bay', time: 'auto' }, labels: ['kaneohe_nas'],
    say: 'At Kaneohe, twenty-seven of thirty-six flying boats will be destroyed. Only the three out on patrol escape.',
  },
  {
    id: 'af_b17', dur: 14, sim: { from: '08:15:52' },
    rig: { type: 'tripod', target: 'us_b17_allen', place: { side: 70, ahead: 110, ground: 1.7, at: 0.6 }, lag: 0.5, maxRate: 30, fov: [11, 30], compose: [0.12, 0.14], handheld: 0.5 },   // beside Hickam's runway at the touchdown (08:16:00, 8 s): a chase inherits the touchdown's step
    caption: { place: 'B-17 Flying Fortress, on approach to Hickam', time: 'auto:s', dur: 6.5 }, labels: ['us_b17_allen'],   // the lower third clears before the touchdown (8 s)
    say: [
      { text: 'Into this fly twelve B-17 bombers from California, unarmed and low on fuel.', dur: 5.9 },
      'They land where they can: at Hickam, at Haleiwa, at Bellows, on a golf course.',
    ],
  },
  {
    id: 'af_sbd', dur: 14.5, sim: { from: '08:27:18' },   // healthy, then hit by the fighters at 08:27:30 (12 s, under 'About six are lost'); from 08:29:20 she was a ball of fire from the first frame, and the fatal turn (08:29:35) is a kink no chase can follow
    // fd6b: from 2.2 s the camera plane breaks out to starboard (160 m by 9 s) and turns until the view centres between the SBD and the
    // Zero closing 155 m astern of her (w1_hiryu_fighter_03, gunfire 08:27:27 - 08:27:30): attacker, tracers and the hit in one picture.
    // A dolly with world-axes offsets (frameMode 'position'), not a chase: a 160 m lever on the SBD's rotating frame turns the end of
    // her 5 deg/s turn (08:27:27) into a 4 g kink. Offsets = back / side in her frame at headings 083 / 108 / 120 / 129 deg.
    rig: { type: 'dolly', frame: 'us_sbd_6s4_dickinson', frameMode: 'position',
      path: [{ p: [-34.9, 4, 6], u: 0 }, { p: [-36.5, 4, 3], u: 0.15 }, { p: [-41.4, 5, -2.4], u: 0.3 }, { p: [-127, 7, 100], u: 0.5 }, { p: [-158.7, 8, 77.6], u: 0.62 }, { p: [-164.1, 8, 79.2], u: 1 }],
      lookAt: { blend: [{ entity: 'us_sbd_6s4_dickinson', lead: 0.8 }, { centroid: ['us_sbd_6s4_dickinson', 'w1_hiryu_fighter_03'] }], k: [[0, 0], [0.3, 0], [0.62, 1], [1, 1]] },
      fov: 44, handheld: 0.3 },
    caption: { place: 'SBD Dauntless, USS Enterprise', time: 'auto:s' }, labels: ['us_sbd_6s4_dickinson'],
    say: [
      'From the west come eighteen scout bombers of the carrier Enterprise, flying ahead of her to land at Ford Island.',
      'About six are lost, and eight of their airmen are killed.',
    ],
  },
  {
    id: 'af_toll', dur: 9.3, sim: ['08:31:00', '08:33:00'],
    rig: orbit('hickam_field', [1700, 1450], [40, 26], [17, 14], 32),   // from the north-east, upwind: from the south-west the field was behind its own smoke
    caption: { place: 'Hickam Field', time: 'auto' },
    say: 'By the end of the morning 188 American aircraft are destroyed, and 159 damaged.',
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 9. FIGHTING BACK
// ---------------------------------------------------------------------------------------------------
const back = chapter('back', [
  {
    id: 'fb_forgy', dur: 15.3, sim: { from: '08:19:40' }, music: 'attack',
    rig: vig('new_orleans_forgy_pass_the_ammunition', [74, 54], [80, 100], [19, 16], 30, { handheld: 0.4, compose: [0.1, 0.2] }),   // the ammunition line above the lower third (it sat behind the caption)
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'USS New Orleans, Navy Yard', time: 'auto', at: 3.6 }, labels: ['new_orleans'],
    say: [
      { at: 3.6, text: 'The surprise is complete, but within minutes guns are answering.', dur: 4.4 },
      'Aboard the cruiser New Orleans, Chaplain Howell Forgy urges on the men passing shells by hand.',
    ],
  },
  {
    id: 'fb_miller', dur: 12, sim: { from: '08:14:30' },
    rig: vig('west_virginia_doris_miller', [46, 36], [128, 142], [20, 16], 28, { handheld: 0.4 }),   // port beam (WV heads 231.5): the bridge, Bennion's group and Miller's platform
    caption: { place: 'USS West Virginia', time: 'auto' }, labels: ['west_virginia'],
    say: 'On West Virginia, Mess Attendant Doris Miller helps move his dying captain. Then he takes over a machine gun he has never been trained to fire.',
  },
  {
    id: 'fb_miller_gun', dur: 10.3, sim: 'continue',
    rig: vig('west_virginia_doris_miller', [26, 20], [200, 180], [9, 7], 30, { handheld: 0.6 }),
    say: 'He fires until he is ordered to leave the bridge. He is the first Black American to be awarded the Navy Cross.',
  },
  {
    id: 'fb_drive', dur: 9, sim: { from: '08:22:02' },
    rig: vig('welch_and_taylor_drive_to_haleiwa', [80, 60], [132, 150], [11, 9], 30),
    caption: { place: 'Haleiwa Field', time: 'auto' },
    say: 'Two Army pilots, George Welch and Kenneth Taylor, drive ten miles from Wheeler to the airstrip at Haleiwa.',
  },
  {
    id: 'fb_takeoff', dur: 9.5, sim: ['08:30:08', '08:30:21'],   // fd6: Welch lifts off at 08:30:13.85 = 4.3 s, under the line; Taylor rolls from 2.9 s
    // fd6b: the tracking zoom lets go as Welch climbs away (fill 0.28 at the pass -> 0.1 at the cut, about 34 deg at the end instead of 12):
    // he shrinks into the sky over the tree line, and the near cumulus behind him is no longer blown up by a long lens
    rig: { type: 'flyby', target: 'us_p40_welch', place: { side: 34, ahead: 60, ground: 1.6, at: 0.5 }, fill: [[0, 0.2], [0.55, 0.28], [0.75, 0.24], [1, 0.1]], compose: [[0, [0, 0]], [0.72, [0, 0]], [1, [0, 0.3]]], handheld: 0.6 },   // fd6b: and he rises into the upper half, so the tree line stays along the bottom
    caption: { place: 'Haleiwa Field', time: 'auto:s' }, labels: ['us_p40_welch', 'us_p40_taylor'],
    say: 'At about 08:30 they take off in two P-40 fighters, and climb toward the fight.',
  },
  {
    id: 'fb_dogfight', dur: 9, sim: { from: '08:45:31' },
    rig: chase('us_p40_welch', [26, 20], [3, 2], [-7, 6], { lookAhead: 60, lookUp: -13, lag: 0.6, bank: 0.5, fov: 40 }),   // fd6: a little longer lens, the D3A ahead reads
    caption: { place: 'Over Ewa', time: 'auto:s' }, labels: [{ id: 'us_p40_welch', dur: 3.8 }],   // fd6: Welch's name fades before his burst (08:45:36, 5 s): the plate never sits on his target
    say: 'Over Ewa they attack a formation of dive bombers. They land, rearm, and go up again.',
  },
  {
    id: 'fb_taylor', dur: 9.5, sim: { from: '08:45:38.5' },   // Taylor's burst (08:45:41-45) at 2.5-6.5 s, just after Welch's in fb_dogfight
    rig: chase('us_p40_taylor', [24, 30], [3, 2], [8, -10], { lookAhead: 60, lookUp: -13, lag: 0.6, bank: 0.5, fov: 46 }),
    labels: ['us_p40_taylor'],
    say: 'They are credited with six aircraft between them. About fourteen Army pilots get into the air this morning.',
  },
  {
    id: 'fb_monaghan', dur: 10.3, sim: ['08:35:00', '08:35:40'],
    rig: chase('monaghan', [190, 150], [26, 18], [60, 40], { lookAhead: 80, lag: 2, fov: 32 }),
    caption: { place: 'USS Monaghan, north of Ford Island', time: 'auto' }, labels: ['monaghan'],
    say: 'North of Ford Island the destroyer Monaghan is heading for the sea when a midget submarine is sighted inside the harbor.',
  },
  {
    // f5: real time from 08:39:54.5 so the torpedo (i22_tou_torp_1, 08:40:00) leaves the boat at 5.5 s, under 'The submarine
    // fires a torpedo' (n_122 speaks 0.7 - 7.5 s); the operator widens as its wake runs out toward the ship (it passes 35 m
    // astern at 08:40:10, after the cut; Curtiss's hit on the conning tower, 08:40:18, is not in the shot)
    id: 'fb_curtiss', dur: 9, sim: { from: '08:39:54.5' },
    rig: { type: 'fixed', pos: { entity: 'curtiss', offset: [10, 22, -40] }, target: { entity: 'i22_tou', world: [0, 2, 0] }, fov: [[0, 8], [0.6, 7.2], [1, 12.5, 'inOutSine']], handheld: 0.5 },   // long lens: at 16 - 11 deg the conning tower was a speck 350 m off
    caption: { place: 'From USS Curtiss', time: 'auto:s' }, labels: ['curtiss'],
    say: 'The seaplane tender Curtiss opens fire on its conning tower. The submarine fires a torpedo, and misses.',
  },
  {
    id: 'fb_ram', dur: 12, sim: { from: '08:42:59' },   // the ram (08:43:05) at 6.0 s, under 'Monaghan rams it'
    // f5: off Monaghan's port bow quarter, the sunlit side (sun at 128 deg, she steers 248), 150 -> 125 m from her stem: the boat
    // closes from the left of frame and the stem strikes it at frame centre (was 170 - 230 m off her starboard quarter)
    rig: orbit({ entity: 'monaghan', offset: [0, 4, -44] }, [150, 125], [318, 326], [5, 4], 30, { relative: true, handheld: 0.5 }),
    caption: { place: 'USS Monaghan', time: 'auto:s' }, labels: ['monaghan'],
    say: [[4.0, '08:43. Monaghan rams it, and drops two depth charges as she passes over.']],
  },
  {
    id: 'fb_depth', dur: 5, sim: { from: '08:43:27' },
    rig: orbit({ entity: 'monaghan', offset: [0, 4, 60] }, [300, 340], [170, 160], [8, 10], 32, { relative: true }),
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 10. THE SECOND WAVE - 08:40 to 09:45
// ---------------------------------------------------------------------------------------------------
const second = chapter('second', [
  {
    id: 'sw_nevada_underway', dur: 12.5, sim: ['08:44:00', '08:45:10'], music: 'tension',
    rig: orbit({ entity: 'nevada', offset: [0, 12, 0] }, [460, 380], [296, 280], [5, 7], 30, { relative: true }),   // from the channel side, clear of Arizona's fire
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'USS Nevada', time: 'auto', at: 3.6 }, labels: ['nevada'],
    say: [{ at: 3.6, text: 'Nevada, torpedoed, gets under way with her captain ashore. No other battleship moves today.', dur: 6.0 }],
  },
  {
    // fd6: from Nevada's foretop (34 m) as she passes Arizona's bow: Arizona's burning forward half shows past the stern of the
    // repair ship Vestal (moored outboard of her), and both hulls are named - Arizona's pin on her forward section, which is
    // clear of Vestal in this window (tools/fd6-occl.mjs), not amidships behind Vestal
    id: 'sw_past_arizona', dur: 7.5, sim: ['08:46:45', '08:47:40'],
    rig: { type: 'mount', entity: 'nevada', pos: [14, 34, -30], lookAt: { entity: 'arizona', offset: [0, 6, -48] }, level: 1, fov: [42, 36], handheld: 0.4 },
    // fd6b: Arizona's pin further forward (z -72: 130+ px clear of Vestal's fire-lit stern), Vestal's pin on her after part (z +55), so the red
    // stern beside the fire field carries Vestal's name; the yard tug in the foreground is named too (YT-142 Nokomis, the first tug at Arizona's bow,
    // research us_ships.md / ships.json), from 2.5 s when her plate clears the lower third
    caption: { place: 'From USS Nevada', time: 'auto' }, labels: [{ id: 'arizona', pin: [0, 12, -72] }, { id: 'vestal', pin: [0, 12, 55] }, { id: 'nokomis', sub: 'yard tug', at: 2.5 }],
    say: { text: 'She steams down the channel past the burning Arizona, her flag flying.', dur: 5.2 },
  },
  {
    id: 'sw_attack_order', dur: 10, sim: { from: '08:54:05' }, music: 'attack',
    rig: chase('w2_soryu_dive_01', [44, 32], [4, 2.5], [14, -10], { lookAhead: 70, lookUp: -18, lag: 0.8, bank: 0.3, fov: 44 }),
    caption: { place: 'Second wave, over the Koolau Range', time: 'auto' }, labels: ['w2_soryu_dive_01'],
    say: { text: '08:54. Shimazaki orders the second wave to attack: 167 aircraft, and this time no torpedo planes.', dur: 8.6 },
  },
  {
    id: 'sw_routes', dur: 10.5, sim: ['08:42:00', '09:02:00'],
    rig: { type: 'topdown', target: 'ford_island_nas', span: [86000, 70000], northUp: true, tilt: 14, fov: 30 },
    overlay: { routes: { routes: 'wave2', mode: 'flown', width: 6 } },
    labels: ['kaneohe_nas', 'hickam_field', 'ford_island_nas', 'bellows_field', 'wheeler_field'],
    caption: { place: 'Oahu', time: 'auto' },
    say: 'Level bombers go for the airfields. Seventy-eight dive bombers come over the mountains from the east, for the ships.',
  },
  {
    id: 'sw_dive_nevada', dur: 12, sim: { from: '09:00:03' },
    rig: orbit({ entity: 'nevada', offset: [0, 14, -30] }, [330, 280], [318, 300], [6, 7], 38, { relative: true, handheld: 0.6 }),   // low off the port bow, the dive bombers coming down over her (fd6: 3 m higher, a nearer hull's funnel drops out of the bottom of the frame)
    caption: { place: 'USS Nevada, in the channel', time: 'auto:s' }, labels: ['nevada'],
    say: [{ text: 'They find Nevada in the channel, moving, and alone.', dur: 4.1 }, [6.4, 'If she sinks here, she may block the harbor.']],
  },
  {
    id: 'sw_nevada_hit', dur: 10, sim: { from: '09:01:01' },
    rig: orbit({ entity: 'nevada', offset: [0, 10, -50] }, [260, 220], [352, 372], [22, 18], 32, { relative: true, handheld: 0.6 }),
    caption: { place: 'USS Nevada', time: 'auto:s' }, labels: ['nevada'],
    say: 'At least five bombs hit her. Her forecastle is wrecked, and burning.',
  },
  {
    id: 'sw_nevada_aground', dur: 10, sim: ['09:07:00', '09:10:40'],
    rig: orbit({ entity: 'nevada', offset: [0, 12, 0], lead: [70, -80] }, [560, 450], [48, 66], [14, 10], 30),   // fd6b: the pivot starts on her 09:08:10 position (lead 70 s, was 140) and settles on 09:09:20, so she is whole in frame from the first frame; 2 deg higher at the start   // fd6: higher - the nested destroyers no longer crowd the bottom edge   // from the north-east, upwind of her smoke; target = Nevada at 09:09:20 (lead keeps it fixed), she steams in and stops
    caption: { place: 'Hospital Point', time: 'auto' }, labels: ['nevada'],
    say: 'At 09:10 she is run aground at Hospital Point, to keep the channel clear.',
  },
  {
    id: 'sw_drydock', dur: 12, sim: { from: '09:06:00.5' },   // Cassin 0.5 s, Pennsylvania 5.5 s (under her name), Downes 6.5 s
    rig: orbit({ centroid: ['pennsylvania', 'cassin', 'downes'], world: [0, 10, 0] }, [460, 380], [330, 350], [20, 16], 32, { handheld: 0.5 }),
    caption: { place: 'Dry Dock No. 1, Navy Yard', time: 'auto:s' }, labels: ['pennsylvania', 'cassin', 'downes'],
    say: 'In Dry Dock Number One a bomb hits the fleet flagship, Pennsylvania. Ahead of her the destroyers Cassin and Downes are set ablaze.',
  },
  {
    id: 'sw_hickam', dur: 10, sim: { from: '09:01:12' },   // the pattern falls at 3.0 - 4.6 s, under 'pattern-bomb'
    rig: orbit('hickam_field', [1100, 950], [24, 40], [15, 12], 34, { handheld: 0.5 }),
    caption: { place: 'Hickam Field', time: 'auto:s' }, labels: ['hickam_field'],
    say: 'At Hickam, level bombers pattern-bomb the hangar line and the great barracks. At Kaneohe, a hangar is destroyed.',
  },
  {
    id: 'sw_shaw_burns', dur: 10, sim: ['09:14:00', '09:27:00'],
    rig: orbit({ entity: 'shaw', offset: [0, 8, 0] }, [420, 350], [96, 112], [11, 9], 30),   // fd6: higher - no stray funnel at the bottom right   // from the east (the Navy Yard side): the next shot looks from Ford Island, the vantage of the explosion photograph
    caption: { place: 'Floating dry dock YFD-2', time: 'auto' }, labels: ['shaw'],
    say: 'In the floating dry dock, three bombs have set the destroyer Shaw on fire. The fires cannot be fought.',
  },
  {
    id: 'sw_shaw_explodes', dur: 13.5,
    sim: { keys: [[0, { impact: SHAW_BLAST, offset: -4 }], [4, { impact: SHAW_BLAST, offset: 0 }], [10, { impact: SHAW_BLAST, offset: 2.2 }], [13.5, { impact: SHAW_BLAST, offset: 5.7 }]], unit: 's', interp: 'spline' },   // eased speed ramps
    rig: orbit({ entity: 'shaw', offset: [0, 40, 0] }, [450, 470], [20, 22], [3.5, 4], 36, { shake: 0.8 }),   // the vantage of the famous photograph (Ford Island's south shore), in front of the burning hangar that hid the blast from 760 m
    caption: { place: 'USS Shaw', time: 'auto:s', at: 0, dur: 4 },
    say: [[0.4, '09:30.'], { at: 7.5, text: 'Her forward magazines explode.', dur: 2.3 }],
  },
  {
    id: 'sw_end', dur: 10.5, sim: ['09:40:00', '09:50:00'], music: 'elegy',
    rig: orbit('ford_island_nas', [5200, 6000], [36, 46], [8.5, 8], 30),   // from the north-east, upwind: from the south-west the harbor was behind its own smoke
    caption: { place: 'Pearl Harbor', time: 'auto' },
    say: 'By about 09:45 the last attackers have gone. The raid has lasted almost two hours.',
    transitionOut: { fade: 2 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 11. AFTERMATH
// ---------------------------------------------------------------------------------------------------
const aftermath = chapter('aftermath', [
  {
    id: 'am_return', dur: 11.5, sim: { from: '10:09:52.5' }, music: 'fleet',   // fd6: Murata on final, touching down about 80 m aft at 10:10:00.5 (8 s) and stopping by 10:10:02 (9.5 s): trap and roll-out before the cut
    rig: orbit({ entity: 'akagi', offset: [0, 16, 52] }, [400, 360], [262, 268], [8, 7], 30, { handheld: 0.4 }),   // fd6: Akagi's starboard quarter (absolute bearings: she heads about 128 while barely making way, so 'relative' followed her drift, not her bow): Murata crosses left to right onto the after deck
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'Carrier Akagi, north of Oahu', time: 'auto', at: 3.6 }, labels: ['akagi'], tokyoClock: true,
    say: [[3.6, 'North of Oahu the aircraft land back aboard in a rising sea. Twenty-nine have not returned.']],
  },
  {
    id: 'am_withdraw', dur: 18, sim: { at: '13:30' }, clock: false,
    map: { view: 'aftermath' },
    transitionIn: { dissolve: 1.2 },
    say: [
      'At about 13:30, Vice Admiral Chuichi Nagumo turns the force for home. He judges the mission accomplished, and the American carriers have not been found.',
      'No third strike is flown. Recent scholarship finds that none was planned.',
    ],
  },
  {
    id: 'am_tanks', dur: 10.8, sim: ['10:30:00', '10:31:00'], music: 'elegy',
    rig: orbit('fuel_farm_upper', [900, 760], [226, 208], [16, 13], 32),
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'Fuel tank farms, Pearl Harbor', time: 'auto' }, labels: ['fuel_farm_upper', 'fuel_farm_lower'],
    say: 'What was not hit: four and a half million barrels of fuel oil, in steel tanks above the ground beside the harbor.',
  },
  {
    id: 'am_yard', dur: 11, sim: ['10:40:00', '10:41:00'],
    // fd6: from the south-west over the entrance channel, one frame holds the Navy Yard (centre), the Submarine Base at the head
    // of Southeast Loch (right) and Ford Island's empty carrier berth F-2 (left, research/us_ships.md: 'F-2 (the usual carrier
    // berth) and F-1 were empty'); the berth is labelled with a pin on the ford_island_nas entity (world offset to F-2's quay)
    rig: orbit([600, 20, 1010], [1850, 1700], [222, 230], [8, 7.5], 33),
    caption: { place: 'Navy Yard and Submarine Base', time: 'auto' },
    labels: ['navy_yard', 'submarine_base', { id: 'ford_island_nas', text: 'Berth F-2', sub: 'carrier berth \u00b7 empty', pin: [233, -5, 525] }],
    say: [
      { text: 'The Navy Yard\'s repair shops, all but untouched. The submarine base.', dur: 4.8 },
      'And the aircraft carriers. None was in port.',
    ],
  },
  {
    id: 'am_toll', dur: 15, sim: ['10:50:00', '10:52:00'],
    rig: orbit({ entity: 'arizona', offset: [0, 10, 0] }, [820, 700], [118, 136], [6, 5], 30),
    caption: { place: 'Battleship Row', time: 'auto' },
    say: [
      { at: 1.2, text: 'Two thousand, four hundred and three Americans are dead: 2,335 servicemen and 68 civilians.', dur: 8.3 },
      { text: 'Twenty-one ships are sunk or damaged, among them all eight battleships.', dur: 5.2 },
    ],
  },
  {
    id: 'am_hospital', dur: 13.3, sim: { from: '08:40:00' }, clock: false,
    // fd6b: the fd6 rise-and-pan to Honolulu (11 km of haze, dithered tree crowns in the foreground) is reverted: the shot stays
    // on the nurses and the wounded on the lawn, the hospital wards behind them, as in round 5 (the city cannot be shown from here)
    rig: vig('naval_hospital_nurses', [70, 56], [18, 30], [30, 25], 30),   // closer (hint 32 m): at 76 - 100 m nobody was visible; fa5: from the north, the hospital wards behind the nurses
    caption: { place: 'Naval Hospital, Pearl Harbor', time: null },
    say: [
      'One thousand, one hundred and seventy-eight are wounded.',
      'Many of the civilian dead are in Honolulu, killed by American anti-aircraft shells falling back on the city.',
    ],
  },
  {
    id: 'am_japan', dur: 10, sim: { at: '13:30' }, clock: false,
    map: { view: 'aftermath', camera: [[0, 22.5, 202, 0.5, 0], [1, 24, 202, 0.75, 0]] },
    say: { text: 'Japan has lost twenty-nine aircraft, all five midget submarines, and at least sixty-four men. One submariner is taken prisoner.', dur: 8.7 },
  },
  {
    id: 'am_salvage', dur: 15.2, sim: ['15:30:00', '15:32:00'],
    rig: orbit({ entity: 'california', offset: [0, 10, 0] }, [480, 400], [142, 160], [8, 6], 30),
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'USS California', time: 'auto' }, labels: ['california'],
    say: [
      'But the harbor is shallow. The ships have sunk at their berths, and most of their crews have survived.',
      { text: 'All but three will return to service. Arizona, Oklahoma and Utah never do.', dur: 5.6 },
    ],
  },
  {
    id: 'am_wv', dur: 9.8, sim: ['17:02:00', '17:06:00'],
    rig: orbit({ centroid: ROW, world: [0, 12, 0] }, [700, 600], [70, 84], [6, 5], 30),
    caption: { place: 'USS West Virginia', time: 'auto' }, labels: ['west_virginia'],
    say: 'Six of the eight battleships fight again. West Virginia is in Tokyo Bay on the day Japan surrenders.',
  },
  {
    id: 'am_ops', dur: 16.5, sim: { at: '13:30' }, clock: false,
    map: { view: 'simultaneous_ops' },
    transitionIn: { dissolve: 1.2 },
    say: [
      { text: 'Pearl Harbor is one blow among many. Within about sixteen hours Japan strikes Malaya, Thailand, Hong Kong, Guam, the Philippines, Wake and Midway.', dur: 10.4 },
      'The landing in Malaya began before the first bomb fell on Oahu.',
    ],
  },
  {
    id: 'am_dec8', dur: 11.5, sim: ['1941-12-08 07:00', '1941-12-08 07:03'], clock: false,
    rig: orbit('battleship_row', [2300, 1900], [140, 152], [12, 10], 32),
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'Pearl Harbor', time: 'Monday 8 December 1941' },
    say: { text: 'Monday, the eighth of December. President Roosevelt asks Congress to declare war on Japan. Within the hour it does, with one dissenting vote.', dur: 9.8 },
  },
  {
    id: 'am_arizona', dur: 17, sim: ['17:08:00', '17:14:00'], clock: false,
    rig: orbit({ entity: 'arizona', offset: [0, 8, 0] }, [360, 250], [96, 128], [9, 6], 30),
    transitionIn: { dissolve: 1.5 }, transitionOut: { fade: 3 },
    caption: { place: 'USS Arizona', time: null }, labels: ['arizona'],
    say: [
      [1.6, 'Arizona still lies where she sank, with most of her dead aboard.'],
      'Today a white memorial spans her hull. Oil still rises from it, a few drops at a time.',
    ],
  },
  {
    id: 'end_note', dur: 17, sim: { at: '17:14:00' }, black: true, clock: false, music: 'silence',
    rig: orbit('arizona', 300, 128, 6, 30),
    title: { kicker: 'PEARL HARBOR · 7 DECEMBER 1941', text: 'A reconstruction',
      sub: 'Ship positions, times of hits, unit routes: the record. Paths of individual aircraft and people: interpolated.', at: 0.4, dur: 16 },
    say: [
      [1.0, 'This film is a reconstruction. Ship positions, the times of hits and the routes of units follow the record.'],
      { text: 'The exact path of each aircraft, and the movements of individual people, are interpolated between documented events.', dur: 7.2 },
    ],
  },
  {
    id: 'end_sources', dur: 8, sim: { at: '17:14:00' }, black: true, clock: false,
    rig: orbit('arizona', 300, 128, 6, 30),
    title: { kicker: 'SOURCES', text: 'The record',
      sub: 'Joint Congressional Committee hearings and report (1946) · CINCPAC report of 15 February 1942 · ship and station action reports · Naval History and Heritage Command · National Park Service · Prange · Lord · Zimm · Arakaki and Kuborn · Wenger, Cressman and Di Virgilio. Full list: docs/SOURCES.md', at: 0.3, dur: 7.4 },
  },
  {
    id: 'end_card', dur: 6, sim: { at: '17:14:00' }, black: true, clock: false,
    rig: orbit('arizona', 300, 128, 6, 30),
    title: { kicker: 'PEARL HARBOR', text: '7 December 1941', sub: '2,403 Americans were killed in the attack', at: 0.3, dur: 5.4 },
    transitionOut: { fade: 1.5 },
  },
]);

export default [...row, ...airfields, ...back, ...second, ...aftermath];
