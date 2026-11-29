// PEARL HARBOR - 7 DECEMBER 1941.  The film, part 1 of 2: cold open to "Tora, Tora, Tora" (chapters 0 - 6).
// Authoring format: README.md of this directory.  Narration is written as `say` and laid out by script_lib.finalize().
// Every factual statement is traced in docs/SOURCES.md (section "Narration fact check").
//
// Camera rule of this film: over Oahu the camera stays below the cloud base (about 1,000 m) or far above the
// weather (map-like overheads from 60 km and more); between the two it would sit inside the cloud layer.
import { chapter, orbit, chase, vig } from './script_lib.js';

const ROW = ['maryland', 'oklahoma', 'tennessee', 'west_virginia'];
const CARRIERS = ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'];
const FUCHIDA = 'w1_akagi_level_01';     // Cdr Mitsuo Fuchida, B5N2 AI-301
const MURATA = 'w1_akagi_torp_01';       // Lt Cdr Shigeharu Murata, B5N2 AI-311
const TAKAHASHI = 'w1_shokaku_dive_01';  // Lt Cdr Kakuichi Takahashi, D3A1 EI-238
const TITLE = { chapter: true, at: 0.4, dur: 3.2 };   // chapter card; narration starts at 3.6 s

// ---------------------------------------------------------------------------------------------------
// 0. COLD OPEN - Sunday morning
// ---------------------------------------------------------------------------------------------------
const coldOpen = chapter('cold_open', [
  {
    id: 'co_island', dur: 9, sim: ['07:46:00', '07:46:30'],
    rig: orbit('ford_island_nas', [9500, 8000], 186, [4.6, 4.2], 30),
    transitionIn: { fade: 3 }, music: 'dawn',
    caption: { place: 'Oahu, Territory of Hawaii', time: 'auto', sub: 'Sunday, 7 December 1941', at: 1.2 },
    say: [{ at: 2, text: 'Oahu, Territory of Hawaii. Sunday, the seventh of December, 1941.', dur: 5.5 }],
  },
  {
    id: 'co_harbor', dur: 7.5, sim: { from: '07:48:00' },
    rig: orbit('battleship_row', [2900, 2300], { start: 150, rate: 1.2 }, [16, 13], 32),
    caption: { place: 'Pearl Harbor', time: 'auto' },
    say: 'About a hundred ships of the United States Pacific Fleet lie in Pearl Harbor.',
  },
  {
    id: 'co_row', dur: 9.5, sim: 'continue',
    rig: orbit('battleship_row', [1500, 1200], [126, 141], [9, 7], 30),
    caption: { place: 'Battleship Row', time: 'auto' },
    labels: ['california', 'oklahoma', 'west_virginia', 'arizona', 'nevada'],
    say: 'Seven battleships are moored in a line along Ford Island. An eighth is in dry dock across the channel.',
  },
  {
    id: 'co_arizona_band', dur: 8.5, sim: { from: '07:53:40' },
    rig: vig('arizona_band_last_colors', [70, 52], [30, 38], [13, 11], 30),   // fa5: az 44-60 put the lens over Nevada's bow (moored astern), her jackstaff in the foreground
    caption: { place: 'USS Arizona', time: 'auto' }, labels: ['arizona'],
    say: 'On their fantails, bands and color guards are forming up. The flag is raised at eight.',
  },
  {
    id: 'co_nevada_band', dur: 6, sim: { from: '07:54:20' },
    rig: vig('nevada_band_national_anthem', [46, 40], [106, 96], [7, 6], 28),   // port quarter, low: not a second astern view after co_arizona_band
    caption: { place: 'USS Nevada', time: 'auto' }, labels: ['nevada'],
    say: 'It is a quiet Sunday morning, in a fleet at peace.',
  },
  {
    id: 'co_prep', dur: 6, sim: { from: '07:54:53.2' },   // the line is spoken at 07:54:55; the shot ends 0.8 s before the first bomb (07:55:00)
    rig: { type: 'fixed', pos: { entity: 'west_virginia', offset: [-620, 3, 60], ground: 2.2 }, target: { centroid: ROW, world: [0, 14, 0] }, fov: [26, 23] },
    say: [[1.4, 'It is five minutes to eight.']],
  },
  {
    id: 'co_black', dur: 1.5, sim: { at: '07:54:50' }, black: true, clock: false, music: 'silence',
    rig: orbit('battleship_row', 1500, 135, 9, 30),
  },
  {
    id: 'co_title', dur: 6.5, sim: { at: '07:54:50' }, black: true, clock: false,
    rig: orbit('battleship_row', 1500, 135, 9, 30),
    title: { kicker: '7 DECEMBER 1941', text: 'PEARL HARBOR', sub: 'A reconstruction from the historical record', at: 0.3, dur: 5.9 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 1. THE ROAD TO WAR - maps
// ---------------------------------------------------------------------------------------------------
const road = chapter('road', [
  {
    id: 'rd_expansion', dur: 33, sim: { at: '07:00' }, clock: false, music: 'tension',
    map: { view: 'japan_expansion', camera: [[0, 37, 134, 1.05, 0], [0.3, 38, 129, 1.45, 0], [0.6, 29, 121, 1.9, 0], [1, 24, 124, 2.05, 0]] },   // fa5: Indochina above the subtitles for n_009 / n_010; ends on rd_embargo's first key
    transitionIn: { fade: 1.5 }, title: TITLE,
    say: [
      [3.6, 'The road to this morning begins in China.'],
      { text: 'Japan seized Manchuria in 1931. Since 1937 it has been at war with China itself, a war it cannot end.', dur: 9.8 },
      'In 1940 its troops move into northern Indochina, and Tokyo signs a pact with Germany and Italy.',
      { text: 'In July 1941 Japan takes southern Indochina, within bombing range of Malaya and the Philippines.', dur: 7.1 },
    ],
  },
  {
    id: 'rd_embargo', dur: 23.5, sim: { at: '07:00' }, clock: false,
    map: { view: 'japan_expansion', layers: { territory: { all: true, strength: 0.8 } }, camera: [[0, 24, 124, 2.05, 0], [0.5, 15, 120, 1.9, 0], [1, 4, 113, 1.6, 0]] },   // fa5: ends over the Indies during n_013 (Tarakan, Balikpapan, Palembang)
    say: [
      { text: 'President Roosevelt freezes Japanese assets. By August, no American oil is reaching Japan.', dur: 6.3 },
      'Japan imports about nine-tenths of its oil. Its reserves will last two years at most.',
      'Its leaders see two choices: give up China, or seize the oilfields of the Netherlands East Indies, and fight whoever stands in the way.',
    ],
  },
  {
    id: 'rd_fleet', dur: 10.5, sim: ['07:30:00', '07:30:40'], clock: false,
    rig: orbit('ford_island_nas', [3600, 3300], [62, 70], [12, 10.5], 30),   // from over Aiea, sun behind the left shoulder: 5 km of haze washed the old view out
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'Pearl Harbor', time: 'Base of the Pacific Fleet since May 1940' },
    say: 'On the flank of that advance stands the United States Pacific Fleet, based since May 1940 at Pearl Harbor, as a deterrent.',
  },
  {
    id: 'rd_yamamoto', dur: 22.5, sim: { at: '07:00' }, clock: false,
    // fa5: the plan, not the voyage - the route as an undated ghost line (no sortie note, date ticks, Niitaka or turn notes,
    // fleet marker), fading in with 'a secret crossing of the North Pacific'; kb_voyage then plays the dated crossing
    map: { view: 'pacific_overview', camera: [[0, 35, 138, 1.15, 0], [0.45, 36, 160, 2.2, 0], [1, 32, 184, 2.5, 0]], layers: { territory: false, track: { ghost: true, ticks: false, marker: false, fade: [0.6, 0.78] } } },
    transitionIn: { dissolve: 1.2 },
    say: [
      { text: 'Admiral Isoroku Yamamoto, who commands Japan\'s Combined Fleet, opposes war with the United States.', dur: 6.4 },
      'If it must come, he argues, the American fleet must be crippled on the first day.',
      'His plan: six aircraft carriers, a secret crossing of the North Pacific, and an attack from the air at dawn.',
    ],
  },
  {
    id: 'rd_shallow', dur: 14.8, sim: { from: '07:41:00' }, clock: false,
    rig: { type: 'dolly', frame: 'west_virginia', path: [[-1158, 14, -322], [-627, 6, -174]], lookAt: { centroid: ROW, world: [0, 10, 0] }, fov: 34 },   // over the water of the loch, 1200 -> 650 m from West Virginia on bearing 157 (the old path started behind a building)
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'Southeast Loch, Pearl Harbor', time: 'Depth about 40 feet' },
    say: [
      { text: 'The harbor is only forty feet deep. Torpedoes are fitted with wooden fins to keep them out of the mud, weeks before the fleet sails.', dur: 9.6 },
      { text: 'Battleship shells are machined into armor-piercing bombs.', dur: 3.6 },
    ],
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 2. KIDO BUTAI - the voyage
// ---------------------------------------------------------------------------------------------------
const kido = chapter('kido', [
  {
    id: 'kb_voyage', dur: 30.5, sim: { at: '07:00' }, clock: false, music: 'fleet',
    map: { view: 'voyage', layers: { track: { run: [0.285, 0.96] } } },   // fa5: the sortie at doc ~167.5 (n_020 'leaves Hitokappu Bay'), 7 December 06:00 by doc 188
    say: [
      { at: 3.6, text: 'The twenty-sixth of November, Tokyo time. The strike force, the Kido Butai, leaves Hitokappu Bay in the Kuril Islands.', dur: 8.4 },
      { text: 'Six carriers, two battleships, three cruisers and nine destroyers, with tankers to fuel them.', dur: 6.3 },
      'The force keeps radio silence, and crosses thirty-five hundred miles of empty ocean.',
      'In Washington the talks go on. The fleet can still be recalled.',
    ],
  },
  {
    id: 'kb_niitaka', dur: 12.4, sim: { from: '1941-12-06 15:40' }, clock: false,
    rig: orbit({ entity: 'akagi', offset: [0, 12, 0] }, [2500, 2350], [36, 31], [2.2, 2.0], 9, { relative: true }),   // long lens on her starboard bow, sun behind the camera (bow-on she was a 31 m sliver); real time (a long lens magnifies the roll)
    transitionIn: { dissolve: 1.2 },
    caption: { place: 'Kido Butai, North Pacific', time: null }, labels: ['akagi'],
    say: { text: 'On the second of December, Tokyo time, the Combined Fleet\'s flagship signals: "Climb Mount Niitaka, 1208." Attack on the eighth: the seventh in Hawaii.', dur: 11.4 },
  },
  {
    id: 'kb_akagi', dur: 9.6, sim: { from: '1941-12-06 15:41' }, clock: false,
    rig: orbit({ entity: 'akagi', offset: [0, 12, 0] }, [520, 380], [-42, -64], [5, 8], 30, { relative: true }),
    caption: { place: 'Carrier Akagi, flagship of the strike force', time: '6 December 1941' }, labels: ['akagi'],
    say: 'On the sixth, Hawaii time, the last tankers leave. The force turns south and works up to twenty-four knots for the final run.',
  },
  {
    id: 'kb_carriers', dur: 12.5, sim: { at: '07:00' }, clock: false,
    map: { view: 'pacific_overview', show: ['us_carriers'], layers: { territory: false }, camera: [[0, 22, 196, 1.2, 0], [1, 28, 203, 1.95, 0]] },   // ends east enough that Saratoga's San Diego marker is well inside the frame
    transitionIn: { dissolve: 1.2 },
    say: [
      'At Pearl Harbor, no carrier is in port. Enterprise is returning from Wake, and Lexington is carrying aircraft to Midway.',
      'Saratoga is on the West Coast.',
    ],
  },
  {
    id: 'kb_saturday', dur: 13, sim: ['1941-12-06 17:02', '1941-12-06 17:09'],
    rig: orbit('battleship_row', [2100, 1700], [62, 74], [8, 6], 30),
    transitionIn: { dissolve: 1.2 }, transitionOut: { fade: 1.5 },
    caption: { place: 'Pearl Harbor', time: 'Saturday 6 December, sunset' }, clock: false,
    say: [
      { text: 'Saturday evening. Washington expects war within days, and expects it in Southeast Asia.', dur: 5.9 },
      'A war warning has gone to the Pacific commands. It does not name Hawaii.',
    ],
  },
]);

// ---------------------------------------------------------------------------------------------------
// 3. FIRST SHOTS - Condor, Ward, the report
// ---------------------------------------------------------------------------------------------------
const firstShots = chapter('first_shots', [
  {
    id: 'fs_condor', dur: 11, sim: ['03:42:00', '03:43:00'], music: 'tension',
    rig: { type: 'fixed', pos: { entity: 'i20_tou', world: [[0, [72, 3.5, 34]], [1, [62, 3, 26]]], ground: 2 }, target: { blend: ['i20_tou', 'condor'], k: 0.4 }, fov: 26, handheld: 0.4 },   // fd6: low on the water beyond the periscope and its feather (i20_tou, 42-51 m off Condor's starboard bow, round 5), Condor behind it
    transitionIn: { fade: 1.5 }, title: TITLE,
    // fd6b: the periscope (a 3 x 12 px post at night) is named when the line reaches it: pin on the post's top (model z -2.1, 2.8 m up)
    caption: { place: 'Off the harbor entrance', time: 'auto', at: 3.6 }, labels: ['condor', { id: 'i20_tou', pin: [0, 2.8, -2.1], text: 'Periscope', sub: 'close aboard', at: 7.4 }],
    say: [{ at: 3.6, text: '03:42. In the dark off the harbor entrance, the minesweeper Condor sights a periscope.', dur: 6.7 }],
  },
  {
    id: 'fs_ward_search', dur: 8.5, sim: { from: '04:10:00' },   // real time: Ward lies almost stopped; a time-lapse only speeds up her pitching
    rig: orbit({ entity: 'ward', offset: [0, 5, 0] }, [210, 150], [120, 140], 5, 30, { relative: true }),
    caption: { place: 'USS Ward, patrol destroyer', time: 'auto' }, labels: ['ward'],
    say: { text: 'She signals the patrol destroyer Ward. Ward searches for an hour, finds nothing, and makes no report.', dur: 7.2 },
  },
  {
    id: 'fs_gate', dur: 10, sim: ['05:36:00', '05:56:00'],
    rig: orbit({ entity: 'yng_17', offset: [0, 3, 0] }, [420, 340], [170, 186], [9, 7], 32),
    clock: false, caption: { place: 'Anti-torpedo net, entrance channel', time: 'Gate open since 04:58' }, labels: ['yng_17'],   // fa5: the gate opened at 04:58 (warnings.md); the clock read 05:46 under 'is opened'
    say: 'The anti-torpedo net across the entrance channel is opened for the returning minesweepers. It will stay open for nearly four hours.',
  },
  {
    id: 'fs_antares', dur: 10, sim: ['06:30:00', '06:30:40'],
    // fd6: from low on the water beyond the midget's conning tower (i20_tou, 1,370 m on Antares' starboard quarter, round 5),
    // looking up her wake at Antares and her barge: the tower in the foreground, the ship that reports it beyond
    rig: { type: 'fixed', pos: { entity: 'i20_tou', world: [[0, [44, 5, 100]], [1, [36, 5.5, 88]]], ground: 3 }, target: { blend: ['i20_tou', 'antares'], k: 0.07 }, fov: [26, 24], handheld: 0.5 },
    caption: { place: 'USS Antares, with a barge in tow', time: 'auto' }, labels: ['antares', 'i20_tou'],
    say: 'At 06:30 the stores ship Antares, towing a barge toward the entrance, reports a small conning tower in her wake.',
  },
  {
    id: 'fs_midget', dur: 8.5, sim: { from: '06:42:30' },
    rig: chase('i20_tou', [46, 30], [6, 3.5], [-14, 10], { lookAhead: 10, lag: 1.2, fov: 34, safety: { clearance: 1.2 } }),
    caption: { place: 'Type A midget submarine', time: 'auto' },
    say: 'It is a two-man midget submarine, one of five launched in the night from larger submarines offshore.',
  },
  {
    id: 'fs_ward_closes', dur: 6, sim: { from: '06:44:51' },
    rig: orbit({ entity: 'ward', offset: [0, 6, 0] }, [230, 170], [248, 262], [4, 5], 30, { relative: true, handheld: 0.4 }),
    caption: { place: 'USS Ward', time: 'auto:s' }, labels: ['ward'], music: 'attack',
    say: 'Ward goes to general quarters and closes to point-blank range.',
  },
  {
    id: 'fs_ward_fires', dur: 10.5,
    sim: { keys: [[0, '06:44:57'], [3.5, '06:45:00.5'], [6.2, '06:45:05.2'], [10.5, '06:45:09.5']], unit: 's', interp: 'spline' },   // spline: no speed steps at the keys
    rig: { type: 'mount', entity: 'ward', pos: [5.5, 9, -19], lookAt: { entity: 'i20_tou', offset: [0, 1, 0] }, level: 1, fov: [32, 26], handheld: 0.7 },
    notes: 'from Ward\'s starboard bridge wing, looking down at the midget (i20_tou, 72 - 78 m off her starboard beam); since round 5 the plan\'s No. 3 gun hit (ward_shot_2, 06:45:07) lands on the drawn boat\'s conning tower (midget_ward, the place, stands on it), so the camera aims at the boat itself (it aimed at a blend of the boat and the old hit point 34 m away); the old camera on her port bow had Ward between it and the submarine',
    caption: { place: 'From USS Ward', time: 'auto:s' },   // fa5: a point-of-view shot from her bridge wing: no part of Ward is in frame
    say: [{ at: 2.2, text: '06:45. Her first shot passes over.', dur: 3.6 }, [6.1, 'Her second holes the conning tower.']],
  },
  {
    id: 'fs_depth', dur: 8, sim: { from: '06:45:22' },
    rig: orbit({ entity: 'ward', offset: [0, 4, 30] }, [330, 380], [160, 150], [7, 9], 30, { relative: true }),
    say: { text: 'Depth charges follow. The submarine sinks in twelve hundred feet of water.', dur: 5.2 },
  },
  {
    id: 'fs_first', dur: 10.6, sim: ['06:46:30', '06:47:30'], music: 'tension',
    rig: orbit('ward', [560, 820], [178, 184], [3, 4], 30),   // closer: Ward was a speck at 1 km
    caption: { place: 'Off the entrance to Pearl Harbor', time: 'auto' },
    say: 'These are the first American shots of the Pacific war. The first bomb on Pearl Harbor is still an hour and ten minutes away.',
  },
  {
    id: 'fs_report', dur: 9.5, sim: { from: '06:53:00' },
    rig: chase('ward', [150, 190], [18, 26], [40, -30], { lookAhead: 60, lag: 2, fov: 32, frame: 'body' }),   // Ward drifts at about 1 kn: hull frame, not velocity
    caption: { place: 'USS Ward', time: 'auto' },
    say: { text: 'Ward reports by radio: "We have attacked, fired upon, and dropped depth charges upon submarine operating in defensive sea area."', dur: 8.3 },
  },
  {
    id: 'fs_chain', dur: 14.5, sim: ['07:12:00', '07:16:00'],
    rig: orbit('navy_yard', [1500, 1250], [205, 190], [20, 17], 32),
    caption: { place: 'Fourteenth Naval District, Navy Yard', time: 'auto' },
    say: [
      { text: 'The message is delayed in decoding. After months of false submarine alarms, senior officers ashore wait for confirmation.', dur: 7.5 },
      'It reaches the fleet\'s commander, Admiral Husband Kimmel, at about 07:40.',
    ],
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 4. LAUNCH - 230 nautical miles north
// ---------------------------------------------------------------------------------------------------
const launch = chapter('launch', [
  {
    id: 'ln_turn', dur: 11.8, sim: ['05:49:38', '05:50:12'], music: 'fleet',   // x2.9 through the steepest part of the turn (heading 150 -> 120): a x38 time-lapse turned Akagi's 9 deg roll into a shiver
    rig: orbit({ entity: 'akagi', offset: [0, 12, 0] }, [1150, 1000], [212, 204], [9, 7.5], 32),
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'About 230 nautical miles north of Oahu', time: 'auto', at: 3.6 }, tokyoClock: true, labels: ['akagi'],
    say: [[3.6, 'Before dawn, about 230 nautical miles north of Oahu, the six carriers turn east into the wind.']],
  },
  {
    id: 'ln_deck', dur: 11.6, sim: { from: '05:58:10' },
    rig: orbit({ entity: 'akagi', offset: [0, 16, 55] }, [170, 120], [150, 172], [7, 9], 32, { relative: true }),
    caption: { place: 'Akagi, flight deck', time: 'auto' }, tokyoClock: true,
    say: [
      { text: 'The sea is rough. The decks are pitching in a heavy swell.', dur: 4.6 },
      { text: 'Vice Admiral Chuichi Nagumo commands. His six carriers hold about four hundred aircraft.', dur: 5.6 },
    ],
  },
  {
    id: 'ln_first', dur: 9.6, sim: ['05:59:56', '06:00:06'],   // the fighter starts its run at 06:00:00 and is rushing at the camera at the end
    rig: { type: 'mount', entity: 'akagi', pos: [-13, 22.6, -112], lookAt: 'w1_akagi_fighter_01', level: 1, fov: [20, 36], handheld: 0.5 },   // on the PORT deck edge near the bow (the old position was 3 m below the flight deck; from starboard the funnel smoke hid the fighter)
    caption: { place: 'Akagi', time: 'auto:s' }, tokyoClock: true,
    say: [[3.4, '06:00. The first wave begins to launch, fighters first.']],
  },
  {
    id: 'ln_stream', dur: 11.9, sim: ['06:07:36', '06:08:30'],   // x4.5: two take-offs (level_15 06:07:45, Murata 06:08:15) without the carrier's roll turning into a shiver
    rig: orbit({ entity: 'akagi', offset: [0, 22, -30] }, [330, 280], [196, 186], [7, 5.5], 34, { relative: true }),   // low off the port quarter, along the deck: the take-offs read (fa5 tried a lift onto the aircraft climbing out ahead: at 1-5 km in the twilight they stay specks - reverted; fd6b tried a tilt-and-zoom (fov 15) onto Akagi's level bombers 1-8 km ahead: 16 flights project into the picture but only the nearest (1.2 km) is drawn - reverted)
    labels: ['akagi'],   // fd6 tried a 'First wave' label on w1_level_akagi (28 aircraft are in this picture, 2-8 km out): they do not render visibly in the twilight and the plate crowded the clock - reverted
    say: { text: 'In fifteen minutes 183 aircraft are in the air: 49 level bombers, 40 torpedo bombers, 51 dive bombers and 43 fighters.', dur: 10.9 },
  },
  {
    id: 'ln_formup', dur: 9, sim: { from: '06:19:40' },
    rig: chase(FUCHIDA, [150, 125], [42, 34], [-22, 14], { lookAhead: 30, lookUp: -14, lag: 0.9, bank: 0.2, fov: 46 }),   // fa5: 125-150 m behind and above: his wingmen (28-50 m behind him) form up between lens and leader
    caption: { place: 'First wave', time: 'auto' }, labels: [FUCHIDA],
    say: 'Commander Mitsuo Fuchida leads them. At 06:20, formed up behind him, they turn south for Oahu.',
  },
  {
    id: 'ln_sunrise', dur: 8, sim: { from: '06:31:10' },   // real time (a time-lapse orbit raced the cloud deck past at 2 km/s); Fuchida at 2,450 m, just above the tops (<= 2,115 m) - at 06:27 he was inside the layer music: 'dawn',
    rig: orbit(FUCHIDA, [330, 240], [296, 312], [7, 4], 38),
    caption: { place: 'First wave, above the cloud', time: 'auto', sub: 'Sunrise 06:26' },
    say: [[1.8, 'Sunrise finds them climbing above a layer of cloud.']],
  },
  {
    id: 'ln_kgmb', dur: 10.8, sim: { from: '07:00:00' },
    rig: { type: 'mount', entity: FUCHIDA, pos: [0.1, 1.25, -1.2], look: [0, -0.06, -1], yaw: [-10, 14], level: 0.4, fov: 60, handheld: 0.5 },
    caption: { place: 'Aboard the lead aircraft', time: 'auto' },
    say: 'At seven, by his own account, Fuchida tunes his direction finder to a Honolulu radio station, and corrects his course by five degrees.',
  },
  {
    id: 'ln_second_spot', dur: 7, sim: { from: '06:55:20' },   // real time: carriers roll about 10 deg; time-lapse makes it a shiver music: 'fleet',
    rig: orbit({ entity: 'zuikaku', offset: [0, 14, 30] }, [300, 230], [140, 160], [12, 9], 32, { relative: true }),
    caption: { place: 'Carrier Zuikaku', time: 'auto' }, labels: ['zuikaku'],
    say: 'Behind them, the carriers are already ranging a second wave on deck.',
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 5. A BLIP AT OPANA - radar
// ---------------------------------------------------------------------------------------------------
const RADAR_ALL = { radar: { rings: true, lobe: true, plots: true, bearing: true, labels: true } };
const opana = chapter('opana', [
  {
    id: 'op_site', dur: 11.5, sim: { from: '06:58:00' }, music: 'tension',
    rig: orbit({ entity: 'opana_radar', world: [0, 2, 0] }, [120, 62], [205, 178], [9, 6], 34),
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'Opana, north shore of Oahu', time: 'auto', at: 3.6 }, labels: ['opana_radar'],
    say: [[3.6, 'Near the northern tip of Oahu the Army has a mobile radar set, on a hill called Opana.']],
  },
  {
    id: 'op_operators', dur: 8.5, sim: { from: '07:00:20' },
    // f5: through the K-30 van's open rear door (it faces 242 deg) at the two men inside, a slow push-in from 8.5 to 6.5 m from
    // a little below their heads (the roof edge hides the standing man's head, which pokes through the roof in the model):
    // 'opana_operators' (radar system, bt5) is the midpoint of Lockard's and Elliott's heads at their seats
    rig: orbit('@opana_men', [8.5, 6.5], [239, 243], [-3, -4], 40),
    caption: { place: 'SCR-270 radar, Opana', time: 'auto' },
    say: 'Its watch ends at seven. Privates Joseph Lockard and George Elliott keep the set running, for practice.',
  },
  {
    id: 'op_echo', dur: 10.8, sim: { from: '07:01:58' },   // real time from the detection: the scope reads 132 miles while the line says so (x3.3 ran it down to 130)
    rig: orbit({ entity: 'opana_radar', world: [0, 9, 0] }, [46, 38], [196, 214], [-6, -2], 40),
    overlay: { scope: { visible: true, board: false, anchor: 'tr', x: 0.03, y: 0.15, size: 0.42 } },
    caption: { place: 'Opana', time: 'auto:s' },
    say: [[1.0, '07:02. An echo larger than either man has ever seen: 132 miles out, three degrees east of north.']],
  },
  {
    id: 'op_overlay', dur: 12, sim: ['07:02:30', '07:14:00'],
    rig: { type: 'topdown', target: { blend: ['opana_radar', 'opana_contact'], k: 0.4 }, span: [680000, 520000], heading: 3, tilt: 40, fov: 30 },   // fd6: wider, the frame a little further north: the plots of 06:45 - 07:02 and their labels stay below the top bar
    overlay: RADAR_ALL,
    labels: ['opana_radar', 'opana_contact'],
    say: [
      'Elliott telephones the Information Center at Fort Shafter. The plotters have just gone off duty.',
      'The echo is near the limit of the set\'s range.',
    ],
  },
  {
    id: 'op_shafter', dur: 11, sim: { from: '07:19:30' },
    rig: orbit('info_center', [420, 330], [215, 196], [16, 13], 32),
    caption: { place: 'Information Center, Fort Shafter', time: 'auto' }, labels: ['info_center'],
    say: 'The one officer there is Lieutenant Kermit Tyler, a fighter pilot, untrained for the post and on only his second tour in the Center.',
  },
  {
    id: 'op_map', dur: 21, sim: { at: '07:20' }, clock: false,
    map: { view: 'hawaii_approach', from: '06:55', to: '07:40', layers: { carriers: false } },
    say: [
      'He believes a flight of B-17 bombers is due from California, and takes the echo for them.',
      'At about 07:20 he tells Opana: "Well, don\'t worry about it."',
      'He has no way to tell friend from foe, and no one to pass a report to.',
    ],
  },
  {
    id: 'op_plot', dur: 7.5, sim: { keys: [[0, '07:13:40'], [4.0, '07:15:00'], [5.3, '07:25:00'], [6.6, '07:30:00'], [7.5, '07:31:00']], unit: 's', interp: 'spline' },   // speed ramp: the scope and the board show 92, 62 and 47 miles as each figure is spoken
    rig: orbit({ entity: 'opana_radar', world: [0, 5, 0] }, [80, 64], [160, 185], [7, 9], 34),
    overlay: { scope: { visible: true, board: true, anchor: 'tr', x: 0.03, y: 0.15, size: 0.34 } },
    caption: { place: 'Opana', time: 'auto' },
    say: [{ at: 1.5, text: 'The operators go on plotting. Ninety-two miles. Sixty-two. Forty-seven.', dur: 5.8 }],
  },
  {
    id: 'op_lost', dur: 9.8, sim: { keys: [[0, '07:33:00'], [6.6, '07:37:50'], [9.8, '07:39:18']], unit: 's', interp: 'spline' },   // fa5: ends after the loss (clutter 07:39:00, lost 07:39:10; the contact entity goes inactive soon after)
    rig: { type: 'topdown', target: { blend: ['opana_radar', 'opana_contact'], k: 0.36 }, span: [215000, 140000], heading: 3, tilt: 42, fov: 30 },   // fd6: wider and further north: the 75 / 50 mile rings and the 07:30 plot label stay below the top bar
    overlay: RADAR_ALL,
    labels: ['opana_radar', 'opana_contact'],
    say: 'At 07:39, about twenty miles out, the echo is lost in the clutter of the island\'s own mountains.',
  },
  {
    id: 'op_second', dur: 11, sim: { from: '07:15:20' }, music: 'fleet',
    rig: orbit({ entity: 'zuikaku', offset: [0, 12, 0] }, [420, 300], [28, 52], [6, 9], 30, { relative: true }),
    caption: { place: 'Carrier Zuikaku, 200 nautical miles north', time: 'auto' }, labels: ['zuikaku'], tokyoClock: true,
    say: { text: 'Far to the north, at 07:15, the second wave has begun to launch: 167 aircraft, under Lieutenant Commander Shigekazu Shimazaki.', dur: 10 },
    transitionOut: { fade: 1.5 },
  },
]);

// ---------------------------------------------------------------------------------------------------
// 6. TORA, TORA, TORA - landfall and deployment
// ---------------------------------------------------------------------------------------------------
const tora = chapter('tora', [
  {
    id: 'tr_landfall', dur: 11.2, sim: { from: '07:39:42' }, music: 'tension',
    rig: chase(FUCHIDA, [140, 115], [36, 28], [24, -12], { lookAhead: 60, lookUp: -15, lag: 0.9, bank: 0.25, fov: 46 }),   // fa5: wide enough for his formation (one aircraft alone read as 'the first wave')
    transitionIn: { fade: 1.5 }, title: TITLE,
    caption: { place: 'Off Kahuku Point', time: 'auto', at: 3.6 },
    say: [[3.6, '07:40. The first wave is closing on Kahuku Point, the northern tip of Oahu.']],
  },
  {
    id: 'tr_flare', dur: 10, sim: ['07:39:58', '07:40:13'],
    // f5: off the port bow, the sunlit side, 115 -> 150 m and a little below, the aircraft low left: the flares (07:40:00 / 07:40:10,
    // 62 m/s up and 18 m/s out of the cockpit, falling behind under drag) rise into the upper frame and their smoke hangs over the
    // formation for about 4 s (from 44 m the flare left the frame in a quarter of a second)
    // (written as a chase - the camera ship flies with the formation - with the side / back / up of a relative orbit at 298 -> 284 deg)
    rig: chase(FUCHIDA, [-54, -36], [-14, -16], [-101, -145], { lookAhead: 0, lag: 0.4, slack: 0.2, bank: 0.1, fov: 40, compose: [-0.45, -0.5] }),
    caption: { place: 'Fuchida\'s aircraft', time: 'auto:s' }, labels: [FUCHIDA],
    say: { text: 'Fuchida fires one flare: surprise achieved, torpedo planes first. By his account, the fighters do not respond. He fires again.', dur: 8.9 },
  },
  {
    id: 'tr_dive_lead', dur: 10.3, sim: { from: '07:41:20' },
    rig: chase(TAKAHASHI, [40, 30], [4, 2.5], [-12, 9], { lookAhead: 60, lookUp: -15, lag: 0.8, bank: 0.35, fov: 42 }),
    caption: { place: 'Dive bombers, carrier Shokaku', time: 'auto' }, labels: [TAKAHASHI],
    say: 'The dive-bomber leader reads two flares as the other signal, surprise lost, and takes his aircraft in ahead of the torpedo planes.',
  },
  {
    id: 'tr_routes', dur: 20.1, sim: ['07:40:00', '07:55:00'],
    rig: { type: 'topdown', target: { blend: ['wheeler_field', 'ford_island_nas'], k: 0.65 }, span: [100000, 86000], northUp: true, tilt: 16, fov: 30 },   // centred low on the island: the harbor stays clear of the subtitles
    overlay: { routes: { routes: 'wave1', mode: 'dim', width: 6 } },   // fa5: 'dim' - the whole plan faint, the flown part bright: the west-coast run is on screen under its line
    labels: ['wheeler_field', 'kaneohe_nas', 'hickam_field', 'ewa_mcas', 'ford_island_nas'],
    caption: { place: 'Oahu', time: 'auto' },
    say: [
      { text: 'The formation divides. Dive bombers and fighters cross the central plain toward Wheeler Field and the harbor.', dur: 6.7 },
      { text: 'Torpedo planes and level bombers run down the west coast, to come in from the south and west.', dur: 6.9 },
      'None of them, whatever the legend says, flies through Kolekole Pass.',
    ],
  },
  {
    id: 'tr_toto', dur: 7.8, sim: { from: '07:48:57' },
    rig: chase(MURATA, [36, 26], [4, 2.5], [10, -8], { lookAhead: 60, lookUp: -15, lag: 0.8, bank: 0.35, fov: 44 }),
    caption: { place: 'Torpedo bombers, carrier Akagi', time: 'auto' }, labels: [MURATA],
    say: [{ at: 0.8, text: '07:49. Fuchida\'s radioman taps out "To, to, to": the order to attack.', dur: 6.3 }],
  },
  {
    id: 'tr_tora', dur: 10.8, sim: { from: '07:52:55' },
    rig: chase(MURATA, [44, 30], [4, 2.5], [16, 12], { lookAhead: 70, lookUp: -16, lag: 0.8, bank: 0.35, fov: 46, lookAt: 'ford_island_nas', aim: 0.7 }),   // fd6: aim 0.7 (was 0.6) and the harbor labelled   // fa5: Ford Island lay 49 deg left of his nose: from his starboard quarter the view turns about 30 deg toward it, aircraft right, harbor left
    caption: { place: 'Torpedo bombers, over the Ewa plain', time: 'auto:s' }, labels: [{ id: 'ford_island_nas', text: 'Pearl Harbor', sub: 'Ford Island and Battleship Row' }],
    say: [{ at: 0.8, text: '07:53. The harbor is in sight, and nothing is stirring. Fuchida sends the code for surprise achieved: "Tora, tora, tora."', dur: 9.8 }],
  },
  {
    id: 'tr_church', dur: 9.9, sim: { from: '07:53:20' },
    rig: vig('church_parties_and_liberty_boats', [230, 180], [196, 214], [9, 7], 30),
    caption: { place: 'Pearl Harbor', time: 'auto' },
    say: { text: 'In the harbor, boats are carrying church parties ashore. At 07:55 the blue "prep" flag will go up, for morning colors.', dur: 9 },
  },
  {
    id: 'tr_kaneohe', dur: 10, sim: { from: '07:48:20' },   // fd6b: 3 s later - the fighter is already low over the bay, coming at the rows, in the first frame   // fd6: onto the first strafing passes (07:48:20-07:48:49): Shokaku's fighters rake the PBY rows under 'Fighters are strafing'
    rig: { type: 'tripod', pos: { entity: 'kaneohe_nas', world: [25, 6, 340], ground: 1.8 }, target: { blend: ['w1_shokaku_fighter_02', [20026, 8, -8420]], k: [[0, 0], [0.66, 0], [0.97, 1, 'inOutSine']] }, lag: 0.45, maxRate: 35, fov: 40, compose: [[0, [-0.62, 0.3]], [0.5, [-0.56, 0.3]], [0.72, [0, 0.3]], [1, [0.05, 0.25]]], handheld: 0.6 },   // fd6b: the fighter enters on the left third with the PBY rows across the frame (compose); once it has passed, the operator lets it go and settles on the burning rows (PBYs 04 / 13, 07:48:24 / 26)   // fd6: a hand-held camera at the south edge of the PBY rows follows the second of Shokaku's fighters down its strafing run (07:48:23-26) under 'Fighters are strafing'; the first fires start in the rows behind it
    caption: { place: 'Naval Air Station Kaneohe Bay', time: 'auto' }, labels: ['kaneohe_nas'], music: 'attack',
    say: 'On the far side of the island, at Kaneohe, the attack has already begun. Fighters are strafing the Navy\'s flying boats.',
  },
  {
    id: 'tr_wheeler_dive', dur: 10, sim: { from: '07:50:52' },
    rig: chase('w1_zuikaku_dive_01', [34, 26], [2.5, 1.5], [9, -6], { lookAhead: 70, lookUp: -16, lag: 0.5, bank: 0.5, frame: 'body', fov: 46, lookAt: [[0, [-8673, 265, -12835]], [0.78, [-8673, 265, -12835]], [0.84, [-8673, 265, -12915]], [1, [-8673, 265, -12915]]], aim: [[0, 0], [0.5, 0], [0.79, 0.88]] }),   // fa5: during the pull-out the view tilts onto the burst (imp_0134 at -8673, 265, -12915; 07:51:00). fin6: while the aircraft passes over the burst (u < 0.78) the aim point is 80 m +z of it, so the view no longer goes through the nadir, where the picture rolled 148 deg in 3 frames (98 deg in one) at doc 624.5; by u 0.84 it is back on the burst (max 8.6 deg a frame)
    caption: { place: 'Over Wheeler Field', time: 'auto:s' },
    say: [[1.0, 'At about 07:51, dive bombers fall on Wheeler Field, in the middle of the island.']],
  },
]);

export default [...coldOpen, ...road, ...kido, ...firstShots, ...launch, ...opana, ...tora];
