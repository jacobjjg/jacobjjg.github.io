// =========================================================================================
// HISTORICALLY SENSITIVE + EDITORIAL CONSTANTS OF THE UI - everything a historian or editor
// may want to correct lives in this one file (times, names, wording, chart colours).
// Nothing here is used by the 3D reconstruction itself; the HUD only labels what the other
// systems register (app.registry) and plan (app.plan).
// =========================================================================================

/** Title screen wording (the static loader in index.html repeats date / title / sub so the hand-over is seamless). */
export const OPENING = {
  date: 'Sunday · 7 December 1941',
  title: 'PEARL HARBOR',
  sub: 'The attack, minute by minute',
  note: 'A reconstruction from the historical record: action reports, deck logs, the Opana radar plot, Japanese and American accounts.',
  note2: 'Positions of individual aircraft and people are interpolated between documented events.',
  begin: 'Watch the documentary',
  explore: 'Explore the morning',
  rotate: 'Turn your phone sideways.',
  rotateSub: 'The film is made for a wide screen.',
  exploreStart: '07:45',                 // sim time the free exploration starts at
  exploreView: { target: [500, 0, 250], dist: 2700, az: 205, el: 18, fov: 40 }, // establishing view of Ford Island and Battleship Row from the SSW, 830 m up: under the cloud base
  keys: [['Space', 'play / pause'], ['← →', 'step through time'], ['1 – 9', 'famous viewpoints'], ['M', 'map'], ['L', 'labels'], ['H', 'hide interface'], ['F', 'fullscreen'], ['?', 'all controls']],
  touch: [['Drag', 'look around'], ['Pinch', 'closer / farther'], ['Two fingers', 'move'], ['Tap', 'select a ship, aircraft or place']],
};

/**
 * End card of the documentary.  It follows the script's own closing cards (end_note, end_sources, end_card), so it repeats
 * neither their words nor their figures: it offers what comes next.
 */
export const ENDCARD = {
  kicker: 'End of the film',
  line: 'Every ship, every aircraft and every minute of the morning can be explored freely.',
  replay: 'Watch again',
  explore: 'Explore the morning',
  exploreNote: 'free camera · any minute',
  chapters: 'Chapters',
};

/**
 * "Record and reconstruction": the statement of what in this film is documented and what is not.  `statement` is the closing
 * line of docs/SOURCES.md, word for word (the film's end_note card says the same).  The three grades are the ones the info
 * panels use (describe.js provenance()).  Figures are read from research/chronology.json when it loads; nothing is hard-coded.
 */
export const ABOUT = {
  link: 'Record and reconstruction',
  kicker: 'About this film',
  title: 'What is record, what is reconstruction',
  statement: 'This film is a reconstruction. Ship positions, the times of hits and the routes of units follow the historical record. The exact path of each aircraft and the movements of individual people are interpolated between documented events.',
  grades: [
    { kind: 'documented', title: 'Documented', text: 'Where each ship lay at 07:55 and how she headed; which units flew, in what strength, against which targets; the times and places of hits; the Opana radar plot; the losses. Taken from action reports, deck logs, the 1946 hearings and Japanese records.' },
    { kind: 'mixed', title: 'Reconstructed', text: 'What the record fixes only at certain moments: the tracks of ships under way between logged times, the routes of air units between recorded points, the dead-reckoned track of the carrier force, how damage, fire and smoke developed between reports.' },
    { kind: 'reconstructed', title: 'Interpolated', text: 'What no record holds: the exact path of each aircraft and its place in the formation, the steps and gestures of individual people, the shape of every explosion. These are made plausible, not known.' },
  ],
  panels: 'When exploring, the panel of every ship, aircraft, unit, place and scene says which of these applies to it and gives the confidence the research assigns (high, medium or low) with its basis.',
  figuresTitle: 'The toll, as the record gives it',
  figuresNote: 'Official United States figures (Navy and Joint Committee) and Japanese records, as compiled in this project’s research; other counts of the dead range from 2,335 to 2,403.',
  figuresMissing: 'The figures could not be loaded.',
  sourcesTitle: 'Principal sources',
  // shown when research/chronology.json (meta.sourceKeys) cannot be read
  sources: [
    'Joint Committee on the Investigation of the Pearl Harbor Attack, Hearings and Report, 1946',
    'CINCPAC, Report of Japanese Raid on Pearl Harbor, 15 February 1942',
    'Ship and station action reports, December 1941',
    'Gordon W. Prange, At Dawn We Slept (1981)',
    'Walter Lord, Day of Infamy (1957)',
    'Arakaki & Kuborn, 7 December 1941: The Air Force Story (1991)',
  ],
  sourcesLink: { text: 'Full source list and fact-check notes', href: 'docs/SOURCES.md' },
};

/**
 * Famous viewpoints: keys 1 - 9 in explore mode (Shift + key also jumps to the moment `t`), and the first
 * section of the "Go to" index.  `target` is an entity id (falls back to `at`, world metres) or a point.
 * az = compass bearing from the target to the camera.  Camera positions are editorial choices, not record.
 */
export const BOOKMARKS = [
  { title: 'Battleship Row from the north-east', t: '07:57:00', target: 'battleship_row', at: [833, 0, 131], dist: 1900, az: 55, el: 27, fov: 40 },
  { title: 'USS Arizona at her quays', t: '08:05:30', target: 'arizona', at: [1022, 0, 19], dist: 430, az: 150, el: 11, fov: 32 },
  { title: 'Southeast Loch: the torpedo planes’ approach', t: '07:56:40', target: [1500, 20, 800], dist: 900, az: 120, el: 7, fov: 40 },
  { title: 'Hickam Field flight line', t: '07:57:00', target: 'hickam_field', at: [166, 3, 3400], dist: 1500, az: 200, el: 16, fov: 35 },
  { title: 'Wheeler Field', t: '07:52:30', target: 'wheeler_field', at: [-8297, 251, -12844], dist: 1700, az: 170, el: 16, fov: 35 },
  { title: 'Kaneohe Bay Naval Air Station', t: '07:50:00', target: 'kaneohe_nas', at: [19965, 3, -8581], dist: 1500, az: 140, el: 15, fov: 35 },
  { title: 'Opana radar station', t: '07:02:00', target: 'opana_radar', at: [-5136, 168, -35507], dist: 140, az: 150, el: 9, fov: 35 },
  { title: 'The carriers launch the first wave', t: '06:02:00', target: 'akagi', dist: 950, az: 60, el: 9, fov: 32 },
  { title: 'Oahu from the north', t: '07:40:00', target: [-2000, 0, -14000], dist: 95000, az: 0, el: 38, fov: 35 },
];

/**
 * Places: label / chart rank and display names for reference points the installations system registers.
 * rank 1 = major (labelled from afar, always on the chart), 2 = labelled when the camera works in the area,
 * 3 = only close up, 4 = survey reference points: never labelled (still reachable through the index).
 * Unlisted places default to rank 3.
 */
export const PLACES = {
  ford_island_nas: { rank: 1, name: 'Ford Island' }, battleship_row: { rank: 1 }, navy_yard: { rank: 1, name: 'Navy Yard' }, hickam_field: { rank: 1 },
  wheeler_field: { rank: 1 }, kaneohe_nas: { rank: 1, name: 'Kaneohe Bay' }, ewa_mcas: { rank: 1, name: 'Ewa Field' }, bellows_field: { rank: 1 }, haleiwa_field: { rank: 1 },
  opana_radar: { rank: 1, name: 'Opana radar' }, schofield_barracks: { rank: 1 }, honolulu_city: { rank: 1, name: 'Honolulu' }, kido_butai_launch_point: { rank: 1 },
  submarine_base: { rank: 2 }, dry_dock_1: { rank: 2 }, ten_ten_dock: { rank: 2 }, fuel_farm_upper: { rank: 2 }, fuel_farm_lower: { rank: 3 }, harbor_entrance: { rank: 2 },
  hospital_point: { rank: 2 }, aloha_tower: { rank: 2 }, fort_shafter: { rank: 2 }, kido_butai_recovery_area: { rank: 2 }, enterprise_tf8: { rank: 2 },
  info_center: { rank: 3, name: 'Information Center' }, midget_ward: { rank: 3 }, midget_ha19: { rank: 3 }, midget_ford: { rank: 3 },
  kawailoa_radar: { rank: 3 }, kaaawa_radar: { rank: 3 }, koko_head_radar: { rank: 3 }, fort_shafter_radar: { rank: 3 }, waianae_radar: { rank: 3 },
  waipio_point: { rank: 3 }, iroquois_point: { rank: 3 }, bishops_point: { rank: 3, name: 'Bishop’s Point' }, mcgrew_point: { rank: 3, name: 'McGrew Point' }, beckoning_point: { rank: 3 },
  pearl_city_peninsula_tip: { rank: 3, name: 'Pearl City Peninsula' }, mokunui: { rank: 4 }, entrance_buoys: { rank: 3, name: 'Entrance buoys' },
  ford_island_north_tip: { rank: 4 }, ford_island_south_tip: { rank: 4 }, ford_island_ferry_landing: { rank: 3, name: 'Ferry landing' }, kuahua_sw_corner: { rank: 4, name: 'Kuahua' },
};

/**
 * Explore-mode label model (labels.js).  A label needs (1) its class switched on, (2) to pass its own
 * visibility rule, (3) to win a place among the `max` best.  px = projected radius of the entity in CSS pixels.
 */
export const LABELS = {
  max: 12,                       // hard cap of automatic labels (fewer on small screens: one per 62,000 px2, at least 5)
  quota: { ships: 8, places: 4, aircraft: 5, people: 3 },
  shipPx: { CV: 6, BB: 6, CA: 11, CL: 11, DD: 20, SS: 20, AUX: 24 },   // capital ships are named from afar, small craft only close up
  placeReach: { 1: 3.2, 2: 1.6, 3: 0.55 },   // place shown while within reach x (distance to what the camera looks at); rank 4 never
  placeMin: { 1: 2500, 2: 1500, 3: 500 },    // ... but at least this many metres
  vignetteReach: 3.0,            // vignette shown within reach x its own camera-hint distance (the people system's `camera.dist`)
  vignetteDefault: 60,           // hint distance when the vignette has none (m)
  vignetteMin: 120,              // ... but never less than this reach (m): some hints are close-ups of a single figure
  unitMax: 30000, unitPx: 2.2,   // one label per air unit out to 30 km while its formation spans >= 2.2 px
  aircraftNear: 700, aircraftPx: 16,   // individual aircraft are named inside 700 m or once they span >= 16 px
  subPx: 170,                    // the secondary line appears when the entity spans >= 170 px (always for the selection and for air units)
};

/** Explore-mode timeline range (Hawaii time, 7 December 1941). */
export const TIMELINE = { start: '03:30', end: '10:30' };

/**
 * Labelled moments on the explore timeline.
 * `t` is the fallback clock time; when the battle plan is present and `plan(impact)` matches an
 * impact, the time of the FIRST matching impact is used instead, so the label always sits on
 * what the reconstruction actually shows.
 *   06:00 first-wave launch begins (research/kido_butai.json launchOps.wave1.start)
 *   07:02 Opana SCR-270 contact, 132-137 statute miles, 3 deg east of north (research/warnings.md)
 *   07:55 attack begins on Ford Island / Hickam (research/wave1.json timeline)
 *   08:10 Arizona forward magazines - TRADITIONAL time; research/wave1.json gives 08:06 for the hit
 *   08:54 second wave deploys over Oahu
 *   09:30 USS Shaw's forward magazine explodes in floating drydock YFD-2
 */
export const MOMENTS = [
  { t: '06:00', label: 'First wave launches', short: 'Launch', rank: 2 },
  { t: '07:02', label: 'Radar contact', short: 'Radar', rank: 3 },
  { t: '07:55', label: 'Attack begins', short: 'Attack', rank: 1 },
  { t: '08:10', label: 'Arizona explodes', short: 'Arizona', rank: 2, plan: (i) => i.kind === 'magazine_explosion' && i.targetId === 'arizona' },
  { t: '08:54', label: 'Second wave', short: '2nd wave', rank: 3 },
  { t: '09:30', label: 'Shaw explodes', short: 'Shaw', rank: 4, plan: (i) => i.kind === 'magazine_explosion' && i.targetId === 'shaw' },
];

/** Impacts at least this large (Impact.size, 1 = 250 kg bomb) are drawn as major ticks on the timeline. */
export const MAJOR_IMPACT_SIZE = 8;

/** Explore-mode time rates (sim seconds per real second). */
export const SIM_RATES = [1, 5, 30, 120];
/** Documentary playback rates. */
export const DOC_RATES = [0.5, 1, 2];

/** Sides. Colours are deliberately muted (chart inks, not game team colours). */
export const SIDES = {
  us: { name: 'United States', short: 'U.S.', color: '#8fb1dc', chart: '#9cc0ee' },
  jp: { name: 'Empire of Japan', short: 'Japan', color: '#d9705f', chart: '#ee7c68' },
  civ: { name: 'Civilian', short: 'Civilian', color: '#cfc7b2', chart: '#d8d0bb' },
  none: { name: '', short: '', color: '#cfc7b2', chart: '#d8d0bb' },
};

/**
 * Ship type codes (entity.type) -> plural section title, singular, sort rank, label priority.
 * Both US Navy hull codes and the long forms used in research/kido_butai.json are accepted.
 */
export const SHIP_TYPES = {
  CV: { plural: 'Aircraft carriers', one: 'Aircraft carrier', rank: 0, pri: 90 },
  BB: { plural: 'Battleships', one: 'Battleship', rank: 1, pri: 85 },
  CA: { plural: 'Heavy cruisers', one: 'Heavy cruiser', rank: 2, pri: 62 },
  CL: { plural: 'Light cruisers', one: 'Light cruiser', rank: 3, pri: 58 },
  DD: { plural: 'Destroyers', one: 'Destroyer', rank: 4, pri: 34 },
  SS: { plural: 'Submarines', one: 'Submarine', rank: 5, pri: 30 },
  AUX: { plural: 'Auxiliaries, minecraft & service craft', one: 'Auxiliary', rank: 6, pri: 26 },
};
export const SHIP_TYPE_ALIASES = {
  aircraft_carrier: 'CV', carrier: 'CV', battleship: 'BB', heavy_cruiser: 'CA', light_cruiser: 'CL', cruiser: 'CL',
  destroyer: 'DD', submarine: 'SS', midget_submarine: 'SS', oiler: 'AUX', tanker: 'AUX',
};
/** Long names for individual hull classification symbols, shown on info cards. */
export const HULL_CODES = {
  BB: 'Battleship', CA: 'Heavy cruiser', CL: 'Light cruiser', CV: 'Aircraft carrier', DD: 'Destroyer', SS: 'Submarine',
  DM: 'Light minelayer', DMS: 'High-speed minesweeper', CM: 'Minelayer', AM: 'Minesweeper', AMC: 'Coastal minesweeper',
  AD: 'Destroyer tender', AR: 'Repair ship', AS: 'Submarine tender', AV: 'Seaplane tender', AVD: 'Seaplane tender (destroyer)',
  AVP: 'Small seaplane tender', AO: 'Fleet oiler', AE: 'Ammunition ship', AF: 'Stores ship', AH: 'Hospital ship',
  AG: 'Miscellaneous auxiliary', AK: 'Cargo ship', AKS: 'General stores issue ship', AT: 'Fleet tug', ASR: 'Submarine rescue vessel',
  PG: 'Gunboat', PT: 'Motor torpedo boat', YFD: 'Floating drydock', YT: 'Harbor tug', YO: 'Fuel oil barge', PY: 'Patrol yacht',
  IX: 'Unclassified vessel', AGS: 'Survey ship', YG: 'Garbage lighter', YM: 'Dredge', YNG: 'Gate vessel', WPG: 'Coast Guard cutter', YC: 'Open lighter',
  CVL: 'Light aircraft carrier', ARD: 'Floating drydock', AP: 'Transport', YP: 'Patrol craft', YN: 'Net tender', AN: 'Net layer',
  aircraft_carrier: 'Aircraft carrier', battleship: 'Battleship', heavy_cruiser: 'Heavy cruiser', light_cruiser: 'Light cruiser',
  destroyer: 'Destroyer', submarine: 'Submarine', midget_submarine: 'Midget submarine', oiler: 'Fleet oiler',
};

/**
 * Aircraft type codes (Flight.type) -> display designation.  Allied reporting names ("Kate", "Val", "Zeke")
 * were not assigned until 1942-43 and are deliberately not used for December 1941.
 */
export const AIRCRAFT_TYPES = {
  a6m: { name: 'Mitsubishi A6M2 Type 0 carrier fighter', short: 'A6M2 Zero fighter', role: 'Fighters' },
  b5n: { name: 'Nakajima B5N2 Type 97 carrier attack bomber', short: 'B5N2 attack bomber', role: 'Attack bombers' },
  d3a: { name: 'Aichi D3A1 Type 99 carrier dive bomber', short: 'D3A1 dive bomber', role: 'Dive bombers' },
  e13a: { name: 'Aichi E13A1 Type 0 reconnaissance floatplane', short: 'E13A1 floatplane', role: 'Reconnaissance' },
  e8n: { name: 'Nakajima E8N2 Type 95 reconnaissance floatplane', short: 'E8N2 floatplane', role: 'Reconnaissance' },
  p40: { name: 'Curtiss P-40 Warhawk', short: 'P-40 pursuit', role: 'Pursuit' },
  p36: { name: 'Curtiss P-36A Hawk', short: 'P-36A pursuit', role: 'Pursuit' },
  b17: { name: 'Boeing B-17C Flying Fortress', short: 'B-17C bomber', role: 'Bombers' },
  b17c: { name: 'Boeing B-17C Flying Fortress', short: 'B-17C bomber', role: 'Bombers' },
  b17d: { name: 'Boeing B-17D Flying Fortress', short: 'B-17D bomber', role: 'Bombers' },
  b17e: { name: 'Boeing B-17E Flying Fortress', short: 'B-17E bomber', role: 'Bombers' },
  b18: { name: 'Douglas B-18 Bolo', short: 'B-18 bomber', role: 'Bombers' },
  a20: { name: 'Douglas A-20 Havoc', short: 'A-20 bomber', role: 'Bombers' },
  sbd: { name: 'Douglas SBD Dauntless', short: 'SBD scout bomber', role: 'Scout bombers' },
  pby: { name: 'Consolidated PBY-5 Catalina', short: 'PBY-5 patrol flying boat', role: 'Patrol' },
  f4f: { name: 'Grumman F4F-3 Wildcat', short: 'F4F-3 fighter', role: 'Fighters' },
  os2u: { name: 'Vought OS2U Kingfisher', short: 'OS2U floatplane', role: 'Observation' },
  soc: { name: 'Curtiss SOC Seagull', short: 'SOC floatplane', role: 'Observation' },
  j2f: { name: 'Grumman J2F Duck', short: 'J2F utility amphibian', role: 'Utility' },
  sb2u: { name: 'Vought SB2U-3 Vindicator', short: 'SB2U-3 scout bomber', role: 'Scout bombers' },
  cub: { name: 'Piper J-3 Cub', short: 'Piper Cub', role: 'Civilian' },
  civil: { name: 'Civilian light aircraft', short: 'Civilian aircraft', role: 'Civilian' },
};
/** What the interface says about an aircraft type it has no entry for: the bare designation, never 'undefined'. */
export function aircraftTypeInfo(type) {
  const k = String(type == null ? '' : type).toLowerCase();
  if (AIRCRAFT_TYPES[k]) return AIRCRAFT_TYPES[k];
  const code = k ? k.toUpperCase().replace(/^([A-Z]+)(\d+)([A-Z]?)$/, (m, a, n, v) => (a.length === 1 ? `${a}-${n}${v}` : `${a}${n}${v}`)) : '';
  return { name: code ? `${code} aircraft` : 'Aircraft', short: code ? `${code} aircraft` : 'Aircraft', role: 'Aircraft', generic: true };
}

/** Flight.role -> wording for the info card (anything else is prettified from the role itself). */
export const ROLE_TEXT = {
  fighter: 'Fighter: escort and strafing', level_bomber: 'Level bomber', torpedo: 'Torpedo bomber', dive_bomber: 'Dive bomber',
  scout: 'Reconnaissance', navy_patrol: 'Navy patrol', enterprise_sbd: 'Scout bomber flown in from USS Enterprise',
  b17_arrival: 'Unarmed bomber arriving from California', civil: 'Civilian flight',
  abort: 'Did not take off',          // spotted for the second wave and struck below (battle plan: plan.wave2.aborts)
};
export const WAVE_TEXT = { 0: 'reconnaissance before the first wave', 1: 'first wave', 2: 'second wave' };

/** Flight.state().phase / .load -> wording for the info card. */
export const PHASE_TEXT = {
  deck: 'On deck', takeoff: 'Taking off', cruise: 'In cruise formation', attack: 'Attacking', egress: 'Withdrawing',
  landing: 'Landing', crashing: 'Going down', gone: 'No longer in the air', parked: 'Parked', taxi: 'Taxiing', orbit: 'Orbiting',
};
export const LOAD_TEXT = {
  torpedo: 'one Type 91 aerial torpedo', bomb800: 'one 800 kg armour-piercing bomb', bomb250: 'one 250 kg bomb',
  bomb60: '60 kg bombs', guns: 'guns only',
  tank: 'a 330-litre drop tank',      // A6M2 centre-line tank until it is dropped before combat (battle/crews.js)
};
export const IMPACT_TEXT = {
  torpedo_hit: 'Torpedo hit', bomb_hit: 'Bomb hit', bomb_water: 'Near miss', bomb_ground: 'Bomb strike', magazine_explosion: 'Magazine explosion',
  aircraft_crash: 'Aircraft crash', depth_charge: 'Depth charge', shell_splash: 'Shell splash',
  ramming: 'Ramming',                 // hull against hull: USS Monaghan and the midget submarine, 08:43
};
/** Impact.surface -> where it fell (used when an impact has no target entity). */
export const SURFACE_TEXT = { ship: 'on a ship', water: 'in the water', ground: 'on the ground', building: 'on a building', air: 'in the air' };

/** Info-card labels for well-known entity.info keys (anything else is prettified from the key itself). */
export const INFO_LABELS = {
  co: 'Commanding officer', captain: 'Commanding officer', commander: 'Commander', hull: 'Hull number', class: 'Class',
  commissioned: 'Commissioned', launched: 'Launched', displacement: 'Displacement', length: 'Length', beam: 'Beam', crew: 'Crew',
  complement: 'Complement', armament: 'Armament', berth: 'Berth', mooring: 'Mooring', fate: 'Fate', casualties: 'Casualties', killed: 'Killed',
  wounded: 'Wounded', damage: 'Damage', notes: 'Notes', note: 'Note', unit: 'Unit', carrier: 'Carrier', pilot: 'Pilot', crewNames: 'Crew',
  tail: 'Tail code', target: 'Target', basis: 'Basis', confidence: 'Confidence', source: 'Source', sources: 'Sources', aircraft: 'Aircraft',
  wave: 'Wave', role: 'Role', planned: 'Aircraft planned', launched: 'Aircraft launched', leader: 'Leader', paint: 'Paint scheme', casualtyNote: 'Casualty note', outcome: 'Outcome', reports: 'Reports', speed: 'Speed', elevation: 'Elevation', status: 'Status', flagship: 'Flagship', division: 'Division',
};
/** entity.info keys never shown on the card (internal plumbing). */
export const INFO_HIDDEN = new Set(['id', 'model', 'mesh', 'lod', 'anchors', 'index', 'seed', 'pos', 'position', 'lat', 'lon', 'x', 'y', 'z', 'heading', 'label', 'labelSub', 'title', 'text',
  'vignette', 'staged', 'camera', 'memberIds', 'leaderId', 'count', 'rank', 'unitCode', 'variant', 'research', 'number', 'posConfidence']);

/**
 * 1941 place names used on the chart ONLY when the registry holds fewer than three places (dev sandboxes).
 * Positions are approximate (about +/- 1.5 km), good enough for a chart 300 px wide.  rank: 1 = always shown.
 */
export const FALLBACK_PLACES = [
  { name: 'Pearl Harbor', lat: 21.365, lon: -157.960, rank: 1 },
  { name: 'Honolulu', lat: 21.307, lon: -157.858, rank: 1 },
  { name: 'Hickam Field', lat: 21.335, lon: -157.948, rank: 2 },
  { name: 'Wheeler Field', lat: 21.482, lon: -158.038, rank: 1 },
  { name: 'Ewa', lat: 21.325, lon: -158.045, rank: 2 },
  { name: 'Kaneohe', lat: 21.447, lon: -157.770, rank: 1 },
  { name: 'Bellows Field', lat: 21.366, lon: -157.711, rank: 2 },
  { name: 'Haleiwa', lat: 21.603, lon: -158.103, rank: 2 },
  { name: 'Kahuku Point', lat: 21.712, lon: -157.985, rank: 1 },
  { name: 'Opana', lat: 21.6856, lon: -158.0100, rank: 2 },
  { name: 'Kaena Point', lat: 21.575, lon: -158.281, rank: 1 },
  { name: 'Barbers Point', lat: 21.297, lon: -158.107, rank: 2 },
  { name: 'Diamond Head', lat: 21.262, lon: -157.806, rank: 2 },
];

/**
 * SCHEMATIC outlines (lat, lon) of the neighbouring islands for the wide "approach" chart only.
 * Hand-digitised to about +/- 3 km: they are there so that Oahu is not shown alone in an empty ocean.
 * Oahu itself is always drawn from the elevation raster.
 */
export const NEIGHBOUR_ISLANDS = [
  { name: 'Kauai', pts: [[22.23, -159.40], [22.21, -159.30], [22.10, -159.29], [21.96, -159.33], [21.88, -159.44], [21.90, -159.60], [21.96, -159.72], [22.07, -159.78], [22.17, -159.71], [22.22, -159.58], [22.23, -159.48]] },
  { name: 'Niihau', pts: [[22.02, -160.10], [21.95, -160.05], [21.86, -160.12], [21.78, -160.20], [21.81, -160.25], [21.92, -160.22], [22.00, -160.15]] },
  { name: 'Molokai', pts: [[21.21, -157.25], [21.22, -157.02], [21.20, -156.97], [21.17, -156.85], [21.17, -156.71], [21.10, -156.74], [21.05, -156.88], [21.08, -157.03], [21.09, -157.25], [21.15, -157.30]] },
  { name: 'Lanai', pts: [[20.93, -156.98], [20.92, -156.88], [20.83, -156.81], [20.74, -156.88], [20.74, -156.97], [20.82, -157.05]] },
  { name: 'Maui', pts: [[21.03, -156.63], [20.94, -156.51], [20.90, -156.47], [20.95, -156.30], [20.92, -156.20], [20.80, -156.02], [20.76, -155.98], [20.63, -156.05], [20.58, -156.25], [20.60, -156.42], [20.78, -156.46], [20.79, -156.52], [20.78, -156.62], [20.87, -156.69], [20.97, -156.68]] },
  { name: 'Kahoolawe', pts: [[20.60, -156.57], [20.55, -156.54], [20.51, -156.60], [20.53, -156.69], [20.58, -156.66]] },
];

/** Chart (minimap) views.  Rects are world metres (x east, z south); all are 5:4. */
export const CHART_VIEWS = [
  { id: 'approach', title: 'North of Oahu', rect: { x0: -337500, x1: 337500, z0: -480000, z1: 60000 }, scaleBar: 100000, raster: 'island' },
  { id: 'island', title: 'Oahu', rect: { x0: -40960, x1: 40960, z0: -45568, z1: 19968 }, scaleBar: 10000, raster: 'island' },
  { id: 'harbor', title: 'Pearl Harbor', rect: { x0: -5600, x1: 5600, z0: -3980, z1: 4980 }, scaleBar: 1000, raster: 'harbor' },
  { id: 'row', title: 'Ford Island · Navy Yard', rect: { x0: -1650, x1: 3050, z0: -1560, z1: 2200 }, scaleBar: 500, raster: 'harbor' },   // berths are readable at this scale (shown while the camera works low over it)
];

/** Chart inks. */
export const CHART = {
  seaDeep: [9, 14, 20], seaShelf: [22, 34, 45], landLow: [54, 53, 47], landHigh: [128, 121, 104],
  coast: 'rgba(236,230,214,0.62)', coastLine: 'rgba(214,208,192,0.9)', grid: 'rgba(236,230,214,0.10)', gridText: 'rgba(236,230,214,0.42)',
  name: 'rgba(239,233,218,0.86)', nameHalo: 'rgba(6,8,10,0.85)', frustum: 'rgba(239,233,218,0.9)', frustumFill: 'rgba(239,233,218,0.10)',
  radar: 'rgba(201,178,124,0.75)', radarFill: 'rgba(201,178,124,0.07)',
};

/** Label priorities / visibility thresholds (projected radius in px at which a label starts to appear). */
export const LABEL_RULES = {
  ship: { minPx: 7, pri: 30 }, aircraft: { minPx: 3.2, pri: 22 }, place: { minPx: 4.5, pri: 40 },
  person: { minPx: 5, pri: 20 }, group: { minPx: 2.5, pri: 46 },
};
