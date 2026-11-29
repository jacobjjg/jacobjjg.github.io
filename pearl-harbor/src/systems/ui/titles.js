// =========================================================================================
// EDITORIAL: human titles for what the other systems register under internal ids.
// The people system names its 88 vignette entities after their ids ("arizona kidd and van
// valkenburgh"); the battle system names some units after their ids ("us_47ps_haleiwa") and puts
// Allied reporting names ('Kate', 'Val', 'Zero' - not assigned until 1942-43) into aircraft names.
// The interface never shows any of that: every name on screen goes through displayName().
// Titles below only re-word the facts carried by data/vignettes.json (research.detail / who).
// =========================================================================================

/** vignette id (data/vignettes.json) -> title shown on labels, the index and the info panel. */
export const VIGNETTE_TITLES = {
  kido_butai_launch_deck_crews: 'Deck crews cheer the first wave off',
  ward_first_shot: 'USS Ward fires the first shot',
  opana_radar_detection: 'Lockard and Elliott at the Opana radar',
  information_center_tyler: 'Lt Tyler at the Information Center',
  opana_truck_to_breakfast: 'The Opana crew leaves for breakfast',
  fuchida_flares_and_tora: 'Fuchida: the flares and “Tora, Tora, Tora”',
  kaneohe_first_strafing: 'Kaneohe: the first strafing',
  cornelia_fort_john_rodgers: 'Cornelia Fort over John Rodgers Airport',
  prep_flag_morning_colors: 'The “prep” flag: five minutes to colours',
  church_parties_and_liberty_boats: 'Church parties and liberty boats',
  ramsey_air_raid_message: 'Ramsey: “Air raid, Pearl Harbor”',
  ford_island_seaplane_ramp: 'Ford Island seaplane ramp',
  oglala_furlong_sortie_signal: 'Rear Adm. Furlong signals the fleet to sortie',
  nevada_band_national_anthem: 'Nevada’s band plays the anthem',
  arizona_band_last_colors: 'Arizona’s band at morning colours',
  west_virginia_away_fire_and_rescue: 'West Virginia: “Away fire and rescue party”',
  maryland_leslie_short_machine_gun: 'Seaman Short’s machine gun, USS Maryland',
  oklahoma_capsizes_men_walk_the_hull: 'Oklahoma capsizes; men walk the hull',
  oklahoma_father_schmitt_porthole: 'Father Schmitt at the porthole',
  oklahoma_flaherty_and_ward_flashlights: 'Flaherty and Ward hold the lights',
  utah_capsizes_tomich_stays_below: 'Utah capsizes; Tomich stays below',
  utah_vaessen_cut_from_hull: 'Vaessen is cut out of Utah’s hull',
  raleigh_captain_in_pyjamas: 'Raleigh’s captain fights in pyjamas',
  arizona_kidd_and_van_valkenburgh: 'Kidd and Van Valkenburgh on Arizona’s bridge',
  arizona_fuqua_on_the_quarterdeck: 'Lt Cdr Fuqua on Arizona’s quarterdeck',
  arizona_six_men_cross_the_line_to_vestal: 'Six men cross the line to Vestal',
  arizona_marines_shapley_swims: 'Major Shapley and the Marines of the mainmast',
  vestal_cassin_young_swims_back: 'Cdr Young swims back to Vestal',
  west_virginia_captain_bennion: 'Captain Bennion on West Virginia’s bridge',
  west_virginia_doris_miller: 'Doris Miller, USS West Virginia',
  tennessee_fights_burning_oil: 'Tennessee fights the burning oil',
  california_ammunition_by_hand: 'California: ammunition passed by hand',
  nevada_taussig_at_the_director: 'Ensign Taussig at Nevada’s AA director',
  nevada_ross_in_the_dynamo_room: 'Machinist Ross in the dynamo room',
  nevada_hill_casts_off: 'Chief Boatswain Hill casts off Nevada',
  nevada_sortie_and_grounding: 'Nevada’s sortie and grounding',
  hoga_yard_tug: 'The yard tug Hoga',
  solace_boats_and_stretcher_parties: 'Solace: boats and stretcher parties',
  small_boats_in_the_oil_fires: 'Small boats in the oil fires',
  sub_base_tautog_and_pt_boats: 'Submarine Base: Tautog and the PT boats',
  monaghan_rams_midget_submarine: 'Monaghan rams a midget submarine',
  curtiss_plane_crashes_on_crane: 'A plane crashes into Curtiss’s crane',
  drydock_one_crane_operator_walters: 'George Walters and the drydock crane',
  tai_sing_loo_at_the_drydock: 'Tai Sing Loo at the drydock',
  new_orleans_forgy_pass_the_ammunition: 'Chaplain Forgy, USS New Orleans',
  navy_yard_workers_report_in: 'Navy Yard workers report in',
  marine_barracks_parade_ground: 'Marine Barracks parade ground',
  naval_hospital_nurses: 'Nurses of the Naval Hospital',
  kimmel_on_the_lawn_at_makalapa: 'Admiral Kimmel on the lawn at Makalapa',
  kimmel_spent_bullet: 'Kimmel and the spent bullet',
  bloch_fourteenth_naval_district: 'Rear Adm. Bloch, Fourteenth Naval District',
  short_at_fort_shafter: 'Lt Gen. Short at Fort Shafter',
  hickam_first_bombs_on_the_flight_line: 'Hickam: first bombs on the flight line',
  hickam_mess_hall_bombed: 'Hickam: the mess hall is bombed',
  hickam_parade_ground_guns: 'Hickam: guns on the parade ground',
  hickam_hunt_guns_in_bomb_craters: 'Sgt Hunt’s guns in the bomb craters',
  b17s_arrive_under_fire: 'The B-17s arrive under fire',
  hickam_firemen_and_honolulu_fire_department: 'Hickam firemen and the Honolulu Fire Department',
  hickam_hospital_annie_fox: 'Lt Annie Fox, Hickam station hospital',
  wheeler_dive_bombing_and_tent_city: 'Wheeler: dive bombing and the tent city',
  welch_and_taylor_drive_to_haleiwa: 'Welch and Taylor drive to Haleiwa',
  wheeler_p36_flight_rasmussen_in_pyjamas: 'The Wheeler P-36 flight; Rasmussen in pyjamas',
  schofield_barracks_quadrangles: 'Schofield Barracks quadrangles',
  kaneohe_john_finn_machine_gun: 'Chief Finn’s machine gun, Kaneohe',
  kaneohe_iida_deliberate_crash: 'Lt Iida’s crash at Kaneohe',
  ewa_alarm_and_strafing: 'Ewa: the alarm and the strafing',
  ewa_larkin_in_his_plymouth: 'Lt Col. Larkin on the road to Ewa',
  ewa_peters_and_turner_sbd_gun: 'Peters and Turner man an SBD’s gun',
  bellows_field_pilots_cut_down: 'Bellows Field: pilots cut down',
  enterprise_sbd_gonzalez_radio_call: 'Ensign Gonzalez’s last radio call',
  fuchida_over_the_harbor: 'Fuchida over the harbor',
  army_antiaircraft_draws_ammunition: 'Army anti-aircraft batteries draw ammunition',
  fort_kamehameha_zero_crash: 'A Zero crashes at Fort Kamehameha',
  kgmb_webley_edwards_real_mccoy: 'KGMB: “This is the real McCoy”',
  honolulu_struck_by_american_shells: 'Honolulu struck by falling shells',
  mccully_fire: 'The McCully fire',
  lunalilo_school_aid_station_inouye: 'Lunalilo School aid station',
  sunday_church_goers: 'Sunday churchgoers',
  ford_island_families_in_the_dungeon: 'Ford Island families take shelter',
  children_among_the_civilian_dead: 'Children among the civilian dead',
  tripler_hospital_surgeons_called: 'Tripler Hospital: the surgeons are called',
  nisei_soldiers_and_territorial_guard: 'Nisei soldiers and the Territorial Guard',
  arrests_and_the_japanese_consulate: 'Arrests and the Japanese consulate',
  poindexter_and_martial_law: 'Governor Poindexter and martial law',
  niihau_zero_pilot: 'The Zero pilot on Niihau',
  sakamaki_captured_at_bellows: 'Ensign Sakamaki is captured',
  oklahoma_decastro_cutting_parties: 'DeCastro’s cutting parties on Oklahoma',
  west_virginia_three_trapped_until_23_december: 'Three men trapped in West Virginia',
};

/** Air units the battle plan registers under their ids (members, units and pilots as in data/usair.json). */
export const UNIT_TITLES = {
  us_b17_38rs: '38th Reconnaissance Squadron B-17s',
  us_b17_88rs: '88th Reconnaissance Squadron B-17s',
  us_sbd_enterprise: 'Enterprise Air Group scouts',
  us_47ps_welch_taylor: 'Welch and Taylor, 47th Pursuit Squadron',
  us_46ps_sanders: 'Lt Sanders’ flight, 46th Pursuit Squadron',
  us_47ps_haleiwa: '47th Pursuit Squadron P-36s from Haleiwa',
  us_46ps_moore: 'Lt Moore, 46th Pursuit Squadron',
  us_47ps_dains: 'Lt Dains, 47th Pursuit Squadron',
  us_44ps_bellows: '44th Pursuit Squadron at Bellows',
  us_pby_vp24: 'Patrol Squadron 24',
};

/** Words kept in lower case / forced upper case when a title has to be derived from an id. */
const SMALL = new Set(['a', 'an', 'and', 'at', 'by', 'for', 'from', 'in', 'of', 'on', 'the', 'to', 'with', 'is', 'as']);
const UPPER = new Set(['uss', 'us', 'nas', 'mcas', 'sbd', 'pby', 'pt', 'aa', 'cincpac', 'kgmb', 'fbi', 'rotc', 'hq', 'ii', 'iii', 'usmc', 'ijn']);
const ORD = /^(\d+)(ps|rs|bs|vp|pg|bg)$/;      // 47ps -> 47th Pursuit Squadron
const UNIT = { ps: 'Pursuit Squadron', rs: 'Reconnaissance Squadron', bs: 'Bombardment Squadron', vp: 'Patrol Squadron', pg: 'Pursuit Group', bg: 'Bombardment Group' };
const ordinal = (n) => { const v = n % 100, s = ['th', 'st', 'nd', 'rd']; return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`; };

/** 'nevada_taussig_at_the_director' / 'us_47ps_haleiwa' -> a readable title (fallback when no table entry exists). */
export function titleFromId(id) {
  const words = String(id).replace(/^vig_/, '').split(/[_\s]+/).filter(Boolean);
  const out = [];
  for (let i = 0; i < words.length; i++) {
    const w = words[i].toLowerCase(), m = w.match(ORD);
    if (m) out.push(m[2] === 'vp' ? `Patrol Squadron ${m[1]}` : `${ordinal(+m[1])} ${UNIT[m[2]]}`);
    else if (/^[a-z]\d+[a-z]?$/.test(w) || /^[a-z]{1,2}\d+$/.test(w)) out.push(w.toUpperCase().replace(/^([A-Z])(\d)/, '$1-$2'));   // b17 -> B-17, p40 -> P-40
    else if (UPPER.has(w)) out.push(w === 'us' && i === 0 ? 'U.S.' : w.toUpperCase());
    else if (i > 0 && SMALL.has(w)) out.push(w);
    else out.push(w.charAt(0).toUpperCase() + w.slice(1));
  }
  return out.join(' ');
}

/** Strip Allied reporting names and tidy spacing: "B5N2 'Kate' AI-311" -> "B5N2 AI-311". */
export function stripReportingNames(s) {
  return String(s).replace(/\s*['‘’"](Kate|Val|Zero|Zeke|Jake|Dave|Pete|Betty|Nell)s?['‘’"]/gi, '').replace(/\s{2,}/g, ' ').replace(/\(\s+/g, '(').trim();
}

const looksLikeId = (s) => /^[a-z0-9]+(_[a-z0-9]+)+$/.test(s) || /^[a-z0-9 ]+$/.test(s);

/**
 * The name the interface shows for an entity (never a raw id, never a reporting name).
 * Order: entity.info.title, the vignette table, entity.name when it is a real name, a title derived from the id.
 */
export function displayName(e) {
  if (!e) return '';
  const info = e.info || {};
  if (typeof info.title === 'string' && info.title && !looksLikeId(info.title)) return info.title;
  const vid = info.vignette || (typeof e.id === 'string' && e.id.startsWith('vig_') ? e.id.slice(4) : null);
  if (vid) return VIGNETTE_TITLES[vid] || titleFromId(vid);
  const name = e.name != null ? String(e.name) : '';
  if (!name || name === e.id || looksLikeId(name)) return UNIT_TITLES[e.id] || (e.kind === 'group' && typeof info.unit === 'string' && /\s/.test(info.unit) ? info.unit : titleFromId(e.id));
  return stripReportingNames(name);
}

/** true for the people system's vignette groups (as opposed to air units, which are also kind 'group'). */
export const isVignette = (e) => !!e && e.kind === 'group' && (!!(e.info && e.info.vignette) || (typeof e.id === 'string' && e.id.startsWith('vig_')));
/** true for an air unit registered by the battle plan (carries its member flight ids). */
export const isAirUnit = (e) => !!e && e.kind === 'group' && !isVignette(e) && !!((e.group && e.group.memberIds) || (e.info && e.info.memberIds));
export const unitMembers = (e) => (e.group && e.group.memberIds) || (e.info && e.info.memberIds) || [];
