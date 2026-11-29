// United States cruisers, destroyers, destroyer conversions and submarines present on 7 December 1941, December 1941 fit.
//
//   import { US_COMBATANTS, usCombatantSpec, SHIPS } from './classes/us_combatants.js';
//   const helena = buildShip(usCombatantSpec('helena'));
//
// SHIPS: ship id -> { classId, options: { side, type, name, hull } }.  Class ids: new_orleans brooklyn st_louis omaha farragut mahan porter
// bagley flush_dd (Ward, Schley, Chew) sampson (Allen) flush_dm (light minelayers) flush_dms (fast minesweepers) flush_avd (seaplane tenders)
// sub_narwhal sub_dolphin sub_cachalot sub_tambor.  Ship list, hull numbers and dimensions follow research/us_ships.json; layouts are from
// memory of plans and photographs (README "Catalogue / Reconstruction notes").  Destroyers carry their white bow numbers, so every destroyer
// has its own geometry key (far LOD a few ms each; hero / mid are built lazily).
// Variants (Mahan class): shaw_bow_blown_off, cassin_capsized, downes_burned.
import { spline } from '../kit_geom.js';
import { Zf, TURRETS, capsizeVariant } from './cat_common.js';

// =========================================================================================================
// HISTORICALLY SENSITIVE CONSTANTS - correct them here.
// =========================================================================================================
/** ship id -> [class id, hull designation, type] (research/us_ships.json) */
export const US_COMBATANT_LIST = {
  new_orleans: ['new_orleans', 'CA-32', 'CA'], san_francisco: ['new_orleans', 'CA-38', 'CA'],
  phoenix: ['brooklyn', 'CL-46', 'CL'], honolulu: ['brooklyn', 'CL-48', 'CL'], st_louis: ['st_louis', 'CL-49', 'CL'], helena: ['st_louis', 'CL-50', 'CL'],
  raleigh: ['omaha', 'CL-7', 'CL'], detroit: ['omaha', 'CL-8', 'CL'],
  farragut: ['farragut', 'DD-348', 'DD'], dewey: ['farragut', 'DD-349', 'DD'], hull: ['farragut', 'DD-350', 'DD'], macdonough: ['farragut', 'DD-351', 'DD'], worden: ['farragut', 'DD-352', 'DD'],
  dale: ['farragut', 'DD-353', 'DD'], monaghan: ['farragut', 'DD-354', 'DD'], aylwin: ['farragut', 'DD-355', 'DD'],
  cummings: ['mahan', 'DD-365', 'DD'], reid: ['mahan', 'DD-369', 'DD'], case: ['mahan', 'DD-370', 'DD'], conyngham: ['mahan', 'DD-371', 'DD'], cassin: ['mahan', 'DD-372', 'DD'],
  shaw: ['mahan', 'DD-373', 'DD'], tucker: ['mahan', 'DD-374', 'DD'], downes: ['mahan', 'DD-375', 'DD'],
  selfridge: ['porter', 'DD-357', 'DD'], phelps: ['porter', 'DD-360', 'DD'],
  bagley: ['bagley', 'DD-386', 'DD'], blue: ['bagley', 'DD-387', 'DD'], helm: ['bagley', 'DD-388', 'DD'], mugford: ['bagley', 'DD-389', 'DD'], ralph_talbot: ['bagley', 'DD-390', 'DD'],
  henley: ['bagley', 'DD-391', 'DD'], patterson: ['bagley', 'DD-392', 'DD'], jarvis: ['bagley', 'DD-393', 'DD'],
  ward: ['flush_dd', 'DD-139', 'DD'], schley: ['flush_dd', 'DD-103', 'DD'], chew: ['flush_dd', 'DD-106', 'DD'], allen: ['sampson', 'DD-66', 'DD'],
  gamble: ['flush_dm', 'DM-15', 'DM'], ramsay: ['flush_dm', 'DM-16', 'DM'], montgomery: ['flush_dm', 'DM-17', 'DM'], breese: ['flush_dm', 'DM-18', 'DM'],
  tracy: ['flush_dm', 'DM-19', 'DM'], preble: ['flush_dm', 'DM-20', 'DM'], sicard: ['flush_dm', 'DM-21', 'DM'], pruitt: ['flush_dm', 'DM-22', 'DM'],
  zane: ['flush_dms', 'DMS-14', 'DMS'], wasmuth: ['flush_dms', 'DMS-15', 'DMS'], trever: ['flush_dms', 'DMS-16', 'DMS'], perry: ['flush_dms', 'DMS-17', 'DMS'],
  hulbert: ['flush_avd', 'AVD-6', 'AVD'], thornton: ['flush_avd', 'AVD-11', 'AVD'],
  narwhal: ['sub_narwhal', 'SS-167', 'SS'], dolphin: ['sub_dolphin', 'SS-169', 'SS'], cachalot: ['sub_cachalot', 'SS-170', 'SS'], tautog: ['sub_tambor', 'SS-199', 'SS'],
};
/** paint: Measure 1 (5-D dark gray, 5-L above the funnel tops) for all surface ships; switch individual ships to 'us_ms1_5s' here. */
export const US_COMBATANT_PAINT = {};
/** digit height (m) of the white bow numbers (small numbers of 1941, not the big shaded pre-war ones). */
export const BOW_NUMBER_H = 1.15;
const SUB_BLACK = { hull: 0x1b1c1e, upper: 0x1b1c1e, deckSteel: 0x151617, boot: 0x1b1c1e, turretTop: 0x1b1c1e, boat: 0x1b1c1e };
// =========================================================================================================

const mkDeck = (fb, brk) => (f) => { let y = spline(fb, f); for (const k of (brk || [])) if (f > k.t) y -= k.drop; return y; };
const numOf = (hull) => hull.replace(/^[A-Z]+-/, '');
const outfit = (Z, deckAt, o = {}) => [
  { kind: 'groundTackle', z: Z(0.04), capstanZ: Z(o.capstan ?? 0.085), lockerZ: Z((o.capstan ?? 0.085) + 0.015) }, { kind: 'bitts', zs: [Z(0.06), Z(0.3), Z(0.7), Z(0.95)], inset: 0.6 },
  { kind: 'flagstaff', at: [0, null, Z(0.004) + 0.7], height: o.jack ?? 3.6, flag: 'jack48', size: o.small ? [1.3, 0.9] : [1.9, 1.35], flagPart: 'jack' },
  { kind: 'flagstaff', at: [0, null, Z(0.994)], height: o.staff ?? 5, rake: 12, flag: 'us48', size: o.small ? [1.9, 1.0] : [2.9, 1.52], flagPart: 'ensign' },
];
function finish(id, spec, parts, extraInfo) {
  const [cls, hull, type] = US_COMBATANT_LIST[id];
  spec.name = id; spec.palette = spec.palette || US_COMBATANT_PAINT[id] || 'us_ms1';
  spec.info = { side: 'us', hull, class: cls, type, ...extraInfo };
  spec.parts = parts.filter(Boolean);
  return spec;
}

// ---------------------------------------------------------------------------------------------------------
// New Orleans class heavy cruisers: New Orleans (CA-32), San Francisco (CA-38)
// ---------------------------------------------------------------------------------------------------------
function newOrleans(id) {
  const L = 179.2, Z = Zf(L), FB = [[0, 9.3], [0.14, 7.9], [0.45, 7.3], [1, 7.3]], BRK = [{ t: 0.615, drop: 2.4 }], deckAt = mkDeck(FB, BRK), hb = 9.4;
  const yF = 7.3, yQ = 4.9, y01 = yF + 2.5, y02 = y01 + 2.5, y03 = y02 + 2.4, y04 = y03 + 2.4;
  const spec = { key: 'us_ca_new_orleans', hull: {
    length: L, beam: 18.8, draught: 6.6, freeboard: FB, breaks: BRK, bow: { type: 'raked', overhang: 4.5, forefoot: 4.5 }, stern: { type: 'cruiser', overhang: 2.8, cutaway: 14 },
    entrance: 0.4, entranceN: 1.9, run: 0.34, deckEntrance: 0.33, deckEntranceN: 2.3, deckRun: 0.24, bilge: 4.5, flare: 1.7, shafts: 4, propDia: 3.6, steelFwd: 0.03,
    bulge: { t0: 0.24, t1: 0.76, width: 0.1, top: 1.5 }, portholes: [{ below: 1.3, z0: Z(0.05), z1: Z(0.6), spacing: 3.2 }, { below: 1.2, z0: Z(0.64), z1: Z(0.95), spacing: 3.2 }, { below: 3.7, z0: Z(0.06), z1: Z(0.3), spacing: 3.4, lit: 0.15 }] } };
  const T = TURRETS['8in55_triple'], parts = [];
  [[0.185, deckAt(0.185) + 0.5, 0], [0.255, yF + 3.3, 0], [0.775, yQ + 0.9, 180]].forEach(([f, y, tr], i) => parts.push({ kind: 'turret', part: 'turret' + (i + 1), at: [0, y, Z(f)], train: tr, ...T, rangefinder: i > 0, elev: 2 }));
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.287), z1: Z(0.56), w: hb * 0.6, front: 'bevel', rf: 2.5 }, y0: yF, y1: y01, top: 'wood', far: true, portholes: [{ y: 1.5, spacing: 3 }], doors: 2 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.292), z1: Z(0.378), w: 4.7, front: 'bevel', rf: 2 }, y0: y01, y1: y02, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.296), z1: Z(0.365), w: 4.1, front: 'round', rf: 3.4 }, y0: y02, y1: y03, far: true, windows: [{ y: 1.1, h: 0.8, faces: 'front,sides' }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.29), z1: Z(0.372), w: 5.6, front: 'round', rf: 4 }, y: y03, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.305), z1: Z(0.35), w: 2.9, front: 'round', rf: 2.4 }, y0: y03, y1: y04, windows: [{ y: 1.1, h: 0.75, faces: 'front,sides' }], rail: true });
  parts.push({ kind: 'director', type: 'mk33', at: [0, y04, Z(0.33)] }, { kind: 'director', type: 'rangefinder', at: [0, y03, Z(0.3)], span: 5 });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y03 + 1.6, Z(0.31)] });
  parts.push({ kind: 'mast_pole', part: 'foremast', at: [0, y02, Z(0.372)], height: 25, r: 0.4, r1: 0.12, crow: { y: 15, r: 0.9 }, yards: [{ y: 19, span: 8 }], halyardTo: [4, y03 + 1, Z(0.36)], stays: [[5, y01, Z(0.42)], [0, yF, Z(0.03)]], platforms: [{ y: y02 + 11, shape: { z0: Z(0.372) - 1.8, z1: Z(0.372) + 1.8, w: 1.8 } }] });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.425)], height: 11.8, rx: 2.0, rz: 3.1, casing: { h: 2, grow: 0.7 }, pipes: [[0, -3.25, 0.14, 0.3]] });
  parts.push({ kind: 'funnel', part: 'funnel2', at: [0, y01, Z(0.505)], height: 11.4, rx: 1.9, rz: 2.7, casing: { h: 2, grow: 0.7 }, pipes: [[0, 2.85, 0.14, 0.3]], platform: { y: y01 + 6.5, grow: 1.7 } });
  for (const [sx, yaw] of [[1, 70], [-1, -70]]) parts.push({ kind: 'searchlight', at: [sx * 3.0, y01 + 6.5, Z(0.505)], yaw });
  for (const f of [0.4, 0.447, 0.5, 0.545]) parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.78, yF, Z(f)], train: 90, mirror: true });
  parts.push({ kind: 'gun', type: '1.1in', at: [hb * 0.5, y01, Z(0.39)], train: 60, mirror: true }, { kind: 'gun', type: '.50', at: [3.4, y03, Z(0.36)], train: 90, mirror: true, lod: 0 });
  parts.push({ kind: 'boat', type: 'launch40', at: [2.6, y01, Z(0.465)] }, { kind: 'boat', type: 'motorboat40', at: [-2.6, y01, Z(0.465)], cover: false }, { kind: 'boat', type: 'whaleboat26', at: [hb * 0.42, y01, Z(0.54)] }, { kind: 'boat', type: 'whaleboat26', at: [-hb * 0.42, y01, Z(0.54)] });
  // catapult towers, hangar, aircraft cranes, mainmast
  for (const s of [1, -1]) {
    parts.push({ kind: 'cyl', at: [s * hb * 0.66, yF, Z(0.588)], r: 1.7, h: 4.4 });
    parts.push({ kind: 'catapult', part: s > 0 ? 'catapult_stbd' : 'catapult_port', at: [s * hb * 0.66, yF + 4.4, Z(0.588)], length: 19, train: s > 0 ? 180 : 0, height: 1.5, plane: s > 0 ? 'os2u' : null, planeAt: 0.45 });
    parts.push({ kind: 'crane', type: 'aircraft', part: 'crane_' + (s > 0 ? 'stbd' : 'port'), at: [s * hb * 0.5, y01 + 1.4, Z(0.635)], post: 6, jib: 11, jibAngle: 30, jibFrom: 5.4, depth: 1.0, train: s * 15 });
  }
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.618), z1: Z(0.7), w: hb * 0.74, back: 'bevel', rb: 2.4 }, y0: yQ, y1: y01 + 1.4, far: true, portholes: [{ y: 1.5, spacing: 3 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.65), z1: Z(0.695), w: 3.4, back: 'bevel', rb: 1.4 }, y0: y01 + 1.4, h: 2.4, far: true, portholes: [{ y: 1.4, spacing: 2.6 }], rail: true });
  parts.push({ kind: 'director', type: 'mk33', at: [0, y01 + 3.8, Z(0.685)], yaw: 180 });
  parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, y01 + 3.8, Z(0.662)], height: 19, r: 0.34, r1: 0.1, yards: [{ y: 13, span: 6 }], gaff: { y: 9, len: 4 }, stays: [[5, y01 + 1.4, Z(0.63)], [0, yQ, Z(0.99)]], platforms: [{ y: y01 + 9.5, shape: { z0: Z(0.662) - 1.6, z1: Z(0.662) + 1.6, w: 1.6 }, lights: [[0, Z(0.662) + 0.9, 180]] }] });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, y02 + 24.5, Z(0.372)], [0, y01 + 3.8 + 18.5, Z(0.662)], 1.2]] });
  parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.6, yQ, Z(0.715)], train: 120, mirror: true, lod: 5 });
  parts.push({ kind: 'awning', part: 'awnings', z0: Z(0.84), z1: Z(0.93), height: 2.1, ridge: 0.3 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.615) - 0.5] }, { kind: 'rail', deckEdge: [Z(0.615) + 0.5, Z(0.992)] }, ...outfit(Z, deckAt, { staff: 5.6, jack: 4 }));
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Brooklyn class (Phoenix CL-46, Honolulu CL-48) and the St. Louis sub-class (St. Louis CL-49, Helena CL-50)
// ---------------------------------------------------------------------------------------------------------
function brooklyn(id) {
  const stl = US_COMBATANT_LIST[id][0] === 'st_louis';
  const L = 185.4, Z = Zf(L), FB = [[0, 9.6], [0.14, 8.1], [0.45, 7.3], [1, 7.1]], deckAt = mkDeck(FB), hb = 9.4;
  const yD = 7.3, y01 = yD + 2.5, y02 = y01 + 2.5, y03 = y02 + 2.4, y04 = y03 + 2.4;
  const spec = { key: stl ? 'us_cl_st_louis' : 'us_cl_brooklyn', hull: {
    length: L, beam: 18.8, draught: 6.6, freeboard: FB, bow: { type: 'raked', overhang: 4.5, forefoot: 4.5 }, stern: { type: 'transom', overhang: 0.8, cutaway: 13, width: 0.8 },
    entrance: 0.4, entranceN: 1.9, run: 0.3, deckEntrance: 0.33, deckEntranceN: 2.3, deckRun: 0.22, bilge: 4.5, flare: 1.7, shafts: 4, propDia: 3.6, steelFwd: 0.03,
    bulge: { t0: 0.24, t1: 0.76, width: 0.1, top: 1.5 }, portholes: [{ below: 1.3, z0: Z(0.05), z1: Z(0.96), spacing: 3.2 }, { below: 3.7, z0: Z(0.06), z1: Z(0.3), spacing: 3.4, lit: 0.15 }] } };
  const T = TURRETS['6in47_triple'], parts = [];
  [[0.135, 0.45, 0], [0.195, 2.95, 0], [0.255, 0.45, 180], [0.735, 2.95, 180], [0.795, 0.45, 180]].forEach(([f, lift, tr], i) => parts.push({ kind: 'turret', part: 'turret' + (i + 1), at: [0, deckAt(f) + lift, Z(f)], train: tr, ...T, rangefinder: i === 1 || i === 3, elev: 2 }));
  const sA = stl ? 0.6 : 0.56;
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.295), z1: Z(sA), w: hb * 0.62, front: 'bevel', rf: 2.5, back: 'bevel', rb: 2.5 }, y0: yD, y1: y01, top: 'wood', far: true, portholes: [{ y: 1.5, spacing: 3 }], doors: 2 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.3), z1: Z(0.375), w: 4.6, front: 'bevel', rf: 2 }, y0: y01, y1: y02, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.303), z1: Z(0.362), w: 4.0, front: 'round', rf: 3.4 }, y0: y02, y1: y03, far: true, windows: [{ y: 1.1, h: 0.8, faces: 'front,sides' }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.298), z1: Z(0.37), w: 5.4, front: 'round', rf: 4 }, y: y03, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.312), z1: Z(0.35), w: 2.8, front: 'round', rf: 2.4 }, y0: y03, y1: y04, windows: [{ y: 1.1, h: 0.75, faces: 'front,sides' }], rail: true });
  parts.push({ kind: 'director', type: 'mk33', at: [0, y04, Z(0.332)] }, { kind: 'director', type: 'mk19', at: [0, y04 + 3.0, Z(0.345)], cab: [2.4, 1.9, 2.4], span: 0 });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y03 + 1.6, Z(0.315)] });
  parts.push({ kind: 'mast_pole', part: 'foremast', at: [0, y02, Z(0.372)], height: 26, r: 0.38, r1: 0.11, crow: { y: 16, r: 0.9 }, yards: [{ y: 20, span: 8 }], halyardTo: [4, y03 + 1, Z(0.36)], stays: [[5, y01, Z(0.42)], [0, deckAt(0.03), Z(0.03)]] });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.425)], height: 11.6, rx: 1.75, rz: 2.7, casing: { h: 2, grow: 0.7 }, pipes: [[0, -2.85, 0.14, 0.3]] });
  parts.push({ kind: 'funnel', part: 'funnel2', at: [0, y01, Z(0.485)], height: 11.6, rx: 1.75, rz: 2.7, casing: { h: 2, grow: 0.7 }, pipes: [[0, 2.85, 0.14, 0.3]], platform: { y: y01 + 6.5, grow: 1.6 } });
  for (const [sx, yaw] of [[1, 110], [-1, -110]]) parts.push({ kind: 'searchlight', at: [sx * 2.9, y01 + 6.5, Z(0.485)], yaw });
  if (stl) {
    for (const f of [0.405, 0.575]) parts.push({ kind: 'gun', type: '5in38twin', at: [hb * 0.62, y01 - 0.9, Z(f)], train: f < 0.5 ? 20 : 160, mirror: true });
    parts.push({ kind: 'deckhouse', shape: { z0: Z(0.515), z1: Z(0.565), w: 3.4, back: 'bevel', rb: 1.4 }, y0: y01, y1: y02 + 1.2, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
    parts.push({ kind: 'director', type: 'mk33', at: [0, y02 + 1.2, Z(0.553)], yaw: 180 });
    parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, y02 + 1.2, Z(0.528)], height: 20, r: 0.32, r1: 0.1, yards: [{ y: 14, span: 6 }], gaff: { y: 9, len: 4 }, stays: [[5, y01, Z(0.5)], [0, deckAt(0.99), Z(0.99)]] });
    parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, y02 + 25.5, Z(0.372)], [0, y02 + 1.2 + 19.5, Z(0.528)], 1.0]] });
    parts.push({ kind: 'boat', type: 'launch40', at: [hb * 0.36, y01, Z(0.45)] }, { kind: 'boat', type: 'motorboat40', at: [-hb * 0.36, y01, Z(0.45)], cover: false });
  } else {
    for (const f of [0.4, 0.445, 0.515, 0.555]) parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.78, yD, Z(f)], train: 90, mirror: true });
    parts.push({ kind: 'deckhouse', shape: { z0: Z(0.615), z1: Z(0.685), w: 3.6, back: 'bevel', rb: 1.4 }, y0: yD, y1: y01 + 2.4, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
    parts.push({ kind: 'director', type: 'mk33', at: [0, y01 + 2.4, Z(0.672)], yaw: 180 });
    parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, y01 + 2.4, Z(0.64)], height: 21, r: 0.32, r1: 0.1, yards: [{ y: 15, span: 6 }], gaff: { y: 10, len: 4 }, stays: [[5, yD, Z(0.61)], [0, deckAt(0.99), Z(0.99)]] });
    parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, y02 + 25.5, Z(0.372)], [0, y01 + 2.4 + 20.5, Z(0.64)], 1.3]] });
    parts.push({ kind: 'boat', type: 'launch40', at: [hb * 0.36, y01, Z(0.535)] }, { kind: 'boat', type: 'motorboat40', at: [-hb * 0.36, y01, Z(0.535)], cover: false }, { kind: 'boat', type: 'whaleboat26', at: [3.2, yD, Z(0.59)] }, { kind: 'boat', type: 'whaleboat26', at: [-3.2, yD, Z(0.59)] });
  }
  parts.push({ kind: 'gun', type: '.50', at: [3.3, y03, Z(0.36)], train: 90, mirror: true, lod: 0 }, { kind: 'gun', type: '3in50', at: [hb * 0.55, yD, Z(stl ? 0.63 : 0.7)], train: 120, mirror: true });
  // square stern: hangar hatch, two catapults, aircraft crane on the centreline right aft
  const yS = deckAt(0.93);
  parts.push({ kind: 'custom', build: ({ b, lod, pal }) => { if (lod === 2) return; b.mat('steel'); b.color(pal.deckSteel); b.box(-5.4, 5.4, yS, yS + 0.2, Z(0.9), Z(0.965), { skip: 'ny' }); if (lod === 0) { b.color(pal.hull); b.fence([[-5.4, yS + 0.2, Z(0.9)], [5.4, yS + 0.2, Z(0.9)]], { height: 0.5 }); } } });
  for (const s of [1, -1]) parts.push({ kind: 'catapult', part: s > 0 ? 'catapult_stbd' : 'catapult_port', at: [s * hb * 0.72, yS, Z(0.875)], length: 19, train: s * 176, height: 2.4, plane: s > 0 ? 'os2u' : null, planeAt: 0.45 });
  parts.push({ kind: 'crane', type: 'aircraft', part: 'crane_stern', at: [0, null, Z(0.982)], post: 7.5, jib: 11, jibAngle: 32, jibFrom: 6.8, depth: 1.1, train: 0 });
  parts.push({ kind: 'awning', part: 'awnings', z0: Z(0.81), z1: Z(0.85), height: 2.1, ridge: 0.3, lod: 0 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.99)] }, ...outfit(Z, deckAt, { staff: 5.4, jack: 4 }).map((p) => (p.flagPart === 'ensign' ? { ...p, at: [2.6, null, Z(0.994)] } : p)));
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Omaha class: Raleigh (CL-7), Detroit (CL-8) - four funnels, twin turrets fore and aft, double-storey casemates
// ---------------------------------------------------------------------------------------------------------
function omaha(id) {
  const L = 169.4, Z = Zf(L), FB = [[0, 9.4], [0.14, 7.8], [0.45, 7.0], [1, 6.8]], BRK = [{ t: 0.765, drop: 2.3 }], deckAt = mkDeck(FB, BRK), hb = 8.45;
  const yF = 7.0, yQ = deckAt(0.9), y01 = yF + 2.5, y02 = y01 + 2.5, y03 = y02 + 2.4;
  const spec = { key: 'us_cl_omaha', hull: {
    length: L, beam: 16.9, draught: 4.6, freeboard: FB, breaks: BRK, bow: { type: 'raked', overhang: 3, forefoot: 3.5 }, stern: { type: 'cruiser', overhang: 2.4, cutaway: 12 },
    entrance: 0.42, entranceN: 1.85, run: 0.36, deckEntrance: 0.35, deckEntranceN: 2.2, deckRun: 0.26, bilge: 3.8, flare: 1.6, shafts: 4, propDia: 3.2, steelFwd: 0.03,
    portholes: [{ below: 1.3, z0: Z(0.05), z1: Z(0.75), spacing: 3 }, { below: 1.2, z0: Z(0.79), z1: Z(0.95), spacing: 3 }] } };
  const T = TURRETS['6in53_twin'], parts = [];
  parts.push({ kind: 'turret', part: 'turret1', at: [0, deckAt(0.15) + 0.6, Z(0.15)], train: 0, ...T, elev: 2 }, { kind: 'turret', part: 'turret2', at: [0, yQ + 0.6, Z(0.845)], train: 180, ...T, elev: 2 });
  // forward superstructure with two tiers of 6-inch casemates each side
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.205), z1: Z(0.3), w: hb * 0.74, front: 'bevel', rf: 3.2 }, y0: yF, y1: y02, far: true, portholes: [{ y: 1.5, spacing: 3, faces: 'aft' }], doors: 1, doorFaces: 'aft' });
  for (const yy of [yF + 1.2, y01 + 1.2]) parts.push({ kind: 'casemate', type: '5in51', at: [hb * 0.6, yy, Z(0.215)], facing: 40, train: -10, lod: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.22), z1: Z(0.285), w: 3.6, front: 'round', rf: 3 }, y0: y02, y1: y03, far: true, windows: [{ y: 1.1, h: 0.8, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'director', type: 'mk19', at: [0, y03, Z(0.25)] }, { kind: 'anchor', name: 'bridge', at: [0, y03 - 0.8, Z(0.235)] });
  parts.push({ kind: 'mast_tripod', part: 'foremast', at: [0, y02, Z(0.292)], height: 20, legR: 0.4, strutR: 0.26, spread: [3, 4.6], strutBase: yF, top: { levels: [{ w: 4.2, d: 4.2, h: 2.2, shape: 'oct', floor: 0.4 }], roofRail: true }, topmast: { h: 7, r: 0.12 }, yards: [{ y: 2, span: 8 }], halyardTo: [3.6, y03, Z(0.28)], stays: [[0, deckAt(0.03), Z(0.03)]] });
  [0.375, 0.445, 0.515, 0.585].forEach((f, i) => parts.push({ kind: 'funnel', part: 'funnel' + (i + 1), at: [0, yF, Z(f)], height: 14.2, rx: 1.45, rz: 1.95, casing: { h: 2.8, grow: 0.6 }, pipes: i % 2 ? [[0, 2.1, 0.12, 0.4]] : [[0, -2.1, 0.12, 0.4]] }));
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.34), z1: Z(0.62), w: 2.8 }, y0: yF, h: 2.4, ports: false, doors: 4, walk: false });
  for (const f of [0.41, 0.48, 0.55]) parts.push({ kind: 'boat', type: f === 0.48 ? 'launch40' : 'whaleboat26', at: [hb * 0.62, yF, Z(f)] }, { kind: 'boat', type: f === 0.48 ? 'motorboat40' : 'whaleboat26', at: [-hb * 0.62, yF, Z(f)] });
  for (const f of [0.345, 0.62]) parts.push({ kind: 'gun', type: '3in50', at: [hb * 0.62, yF, Z(f)], train: 90, mirror: true });
  for (const s of [1, -1]) parts.push({ kind: 'catapult', part: s > 0 ? 'catapult_stbd' : 'catapult_port', at: [s * hb * 0.6, yF, Z(0.672)], length: 18.5, train: s * 172, height: 2.3, plane: s > 0 ? 'os2u' : null, planeAt: 0.5 });
  parts.push({ kind: 'ttubes', at: [hb * 0.68, yF, Z(0.735)], n: 3, len: 7, mirror: true });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.7), z1: Z(0.765), w: hb * 0.42, back: 'bevel', rb: 1.6 }, y0: yF, y1: y01 + 1.2, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
  parts.push({ kind: 'casemate', type: '5in51', at: [hb * 0.38, y01 - 0.2, Z(0.757)], facing: 140, train: 10, lod: 1 });
  parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, y01 + 1.2, Z(0.722)], height: 21, r: 0.34, r1: 0.1, crow: { y: 12, r: 0.8 }, yards: [{ y: 16, span: 6 }], gaff: { y: 9, len: 4 }, stays: [[4, yF, Z(0.69)], [0, yQ, Z(0.99)]] });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, y02 + 28.5, Z(0.292)], [0, y01 + 1.2 + 20.5, Z(0.722)], 1.6]] });
  parts.push({ kind: 'awning', part: 'awnings', z0: Z(0.895), z1: Z(0.96), height: 2.1, ridge: 0.3, lod: 0 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.765) - 0.5] }, { kind: 'rail', deckEdge: [Z(0.765) + 0.5, Z(0.992)] }, ...outfit(Z, deckAt, { staff: 5, jack: 3.8 }));
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// 1930s destroyers: Farragut, Mahan, Porter (leaders), Bagley (single funnel)
// ---------------------------------------------------------------------------------------------------------
function destroyer(id) {
  const [cls, hullNo] = US_COMBATANT_LIST[id], porter = cls === 'porter', bag = cls === 'bagley', mahan = cls === 'mahan', far = cls === 'farragut';
  const L = porter ? 116.2 : 104.0, beam = porter ? 11.3 : bag ? 10.8 : mahan ? 10.7 : 10.4, Z = Zf(L), bk = porter ? 0.4 : 0.375;
  const FB = [[0, 7.0], [0.28, 5.4], [0.6, 5.1], [1, 5.0]], BRK = [{ t: bk, drop: 2.3 }], deckAt = mkDeck(FB, BRK), yF = deckAt(0.3), yU = deckAt(0.6), hb = beam / 2;
  const spec = { key: `us_dd_${cls}_${numOf(hullNo)}`, hull: {
    length: L, beam, draught: 3.6, freeboard: FB, breaks: BRK, bow: { type: 'raked', overhang: 3.4, forefoot: 3 }, stern: { type: 'cruiser', overhang: 1.6, cutaway: 9 },
    entrance: 0.44, entranceN: 1.75, run: 0.36, deckEntrance: 0.36, deckEntranceN: 2.1, deckRun: 0.28, bilge: 3.2, flare: 1.8, shafts: 2, propDia: 3.0, deck: 'steel', boot: { lo: -0.3, hi: 0.35 },
    portholes: [{ below: 1.1, z0: Z(0.06), z1: Z(bk - 0.02), spacing: 2.5 }] } };
  const parts = [], G = porter ? '5in38twin' : '5in38', GO = porter ? '5in38twin' : '5in38open';
  // forward mounts, bridge
  parts.push({ kind: 'gun', part: 'mount1', type: G, at: [0, null, Z(0.13)], train: 0 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.175), z1: Z(bk - 0.015), w: 3.3, front: 'round', rf: 2.8 }, y0: yF, h: 2.3, far: true, portholes: [{ y: 1.4, spacing: 2.3 }], doors: 1 });
  parts.push({ kind: 'gun', part: 'mount2', type: G, at: [0, yF + 2.3, Z(0.205)], train: 0 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.245), z1: Z(bk - 0.035), w: 3.1, front: 'round', rf: 2.6 }, y0: yF + 2.3, h: 2.3, far: true, portholes: [{ y: 1.3, spacing: 2.3 }], rail: false });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.25), z1: Z(bk - 0.06), w: 2.9, front: 'round', rf: 2.5 }, y0: yF + 4.6, h: 2.3, windows: [{ y: 1.05, h: 0.75, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'director', type: 'mk33', at: [0, yF + 6.9, Z(0.285)] }, { kind: 'anchor', name: 'bridge', at: [0, yF + 6.2, Z(0.265)] });
  const mz = Z(bk - 0.03), mb = yF + 4.6;
  if (far || mahan || porter) parts.push({ kind: 'mast_tripod', part: 'foremast', at: [0, mb, mz], height: 13.5, legR: 0.2, strutR: 0.13, spread: [1.6, 2.8], strutBase: yF + 2.3, topmast: { h: 5, r: 0.07 }, yards: [{ y: 1, span: 6.5 }], halyardTo: [2.6, yF + 5, Z(0.3)], top: { levels: [{ w: 1.5, d: 1.5, h: 1.1, shape: 'oct', floor: 0.3 }] }, stays: [[0, deckAt(0.03), Z(0.03)]] });
  else parts.push({ kind: 'mast_pole', part: 'foremast', at: [0, mb, mz], height: 18, r: 0.2, r1: 0.07, rake: 2, crow: { y: 9, r: 0.55 }, yards: [{ y: 12.5, span: 6.5 }], halyardTo: [2.6, yF + 5, Z(0.3)], stays: [[3.6, yU, Z(0.5)], [0, deckAt(0.03), Z(0.03)]] });
  parts.push({ kind: 'gun', type: '.50', at: [2.4, yF + 2.3, Z(0.238)], train: 60, mirror: true, lod: 0 });
  // funnels, amidships
  const f1 = porter ? 0.44 : 0.425, f2 = porter ? 0.54 : 0.525;
  if (bag) {
    parts.push({ kind: 'funnel', part: 'funnel1', at: [0, yU, Z(0.455)], height: 10.2, rx: 1.55, rz: 3.3, rx1: 1.45, rz1: 3.0, rake: 2, casing: { h: 3.4, grow: 1.1 }, pipes: [[0, -3.5, 0.12, 0.3]] });
    parts.push({ kind: 'custom', build: ({ b, lod, pal }) => { if (lod === 2) return; b.mat('steel'); b.color(pal.hull); for (const sz of [-1, 1]) b.quad([-1.5, yU + 3.2, Z(0.455) + sz * 7.5], [1.5, yU + 3.2, Z(0.455) + sz * 7.5], [1.2, yU + 5.6, Z(0.455) + sz * 3.2], [-1.2, yU + 5.6, Z(0.455) + sz * 3.2]); b.box(-1.5, 1.5, yU, yU + 3.2, Z(0.455) - 7.5, Z(0.455) + 7.5); } });   // boiler uptakes trunked into one stack
  } else {
    parts.push({ kind: 'funnel', part: 'funnel1', at: [0, yU, Z(f1)], height: 9.6, rx: 1.35, rz: mahan ? 2.2 : 2.6, rake: 3, casing: { h: 2.2, grow: 0.6 }, pipes: [[0, -2.7, 0.11, 0.3]] });
    parts.push({ kind: 'funnel', part: 'funnel2', at: [0, yU, Z(f2)], height: 9.0, rx: 1.2, rz: mahan ? 1.8 : 2.1, rake: 3, casing: { h: 2.2, grow: 0.6 } });
    parts.push({ kind: 'deckhouse', shape: { z0: Z(bk) + 0.4, z1: Z(f2 + 0.03), w: 2.2 }, y0: yU, h: 2.2, ports: false, doors: 2, walk: false });
  }
  parts.push({ kind: 'davits', type: 'whaleboat26', z: Z(bag ? 0.4 : f1 - 0.005), y: yU, mirror: true });
  parts.push({ kind: 'searchlight', at: [0, yU + (bag ? 3.3 : 2.3), Z(bag ? 0.535 : (f1 + f2) / 2 + (mahan ? 0.05 : 0))], yaw: 90, size: 0.9 });
  // torpedo tubes
  if (far) parts.push({ kind: 'ttubes', part: 'tubes1', at: [0, yU + 0.5, Z(0.6)], n: 4, len: 7.4 }, { kind: 'ttubes', part: 'tubes2', at: [0, yU + 0.5, Z(0.685)], n: 4, len: 7.4 });
  if (mahan) { parts.push({ kind: 'cyl', at: [0, yU, Z(0.475)], r: 1.3, h: 2.6 }, { kind: 'ttubes', part: 'tubes1', at: [0, yU + 2.6, Z(0.475)], n: 4, len: 7.4 }, { kind: 'ttubes', part: 'tubes2', at: [hb * 0.56, yU, Z(0.615)], n: 4, len: 7.4, mirror: true }); }
  if (bag) parts.push({ kind: 'ttubes', part: 'tubes1', at: [hb * 0.56, yU, Z(0.575)], n: 4, len: 7.4, mirror: true }, { kind: 'ttubes', part: 'tubes2', at: [hb * 0.56, yU, Z(0.665)], n: 4, len: 7.4, mirror: true });
  if (porter) parts.push({ kind: 'ttubes', part: 'tubes1', at: [0, yU + 0.5, Z(0.49)], n: 4, len: 7.4 }, { kind: 'ttubes', part: 'tubes2', at: [0, yU + 0.5, Z(0.625)], n: 4, len: 7.4 });
  // after deckhouse and mounts
  const a0 = porter ? 0.68 : bag ? 0.73 : 0.72, a1 = porter ? 0.815 : 0.835;
  parts.push({ kind: 'deckhouse', shape: { z0: Z(a0), z1: Z(a1), w: 2.5, back: 'round', rb: 2 }, y0: yU, h: 2.2, far: true, portholes: [{ y: 1.4, spacing: 2.4 }], doors: 2 });
  if (far || mahan) parts.push({ kind: 'gun', part: 'mount3', type: GO, at: [0, yU + 2.2, Z(a0 + 0.025)], train: 0 });
  if (porter) { parts.push({ kind: 'gun', type: '1.1in', at: [0, yU + 2.2, Z(0.705)], train: 180, tub: { r: 1.9, h: 1.0 } }, { kind: 'gun', type: '1.1in', at: [0, yF + 2.3, Z(0.25) - 1], train: 0, lod: 5 });
    parts.push({ kind: 'mast_tripod', part: 'mainmast', at: [0, yU + 2.2, Z(0.665)], height: 10.5, legR: 0.18, strutR: 0.12, spread: [1.5, -2.6], strutBase: yU, topmast: { h: 4.5, r: 0.06 }, yards: [{ y: 1, span: 5 }], stays: [[0, deckAt(0.99), Z(0.99)]] }); }
  else parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, yU + 2.2, Z(a0 + (bag ? 0.02 : 0.055))], height: 9.5, r: 0.14, r1: 0.06, yards: [{ y: 6.5, span: 4 }], gaff: { y: 5, len: 2.6 }, stays: [[0, deckAt(0.99), Z(0.99)]] });
  parts.push({ kind: 'gun', part: far || mahan ? 'mount4' : 'mount3', type: GO, at: [0, yU + 2.2, Z(a1 - 0.03)], train: 180 });
  parts.push({ kind: 'gun', part: far || mahan ? 'mount5' : 'mount4', type: GO, at: [0, null, Z(0.905)], train: 180 });
  parts.push({ kind: 'gun', type: '.50', at: [hb * 0.5, yU, Z(a0 - 0.02)], train: 90, mirror: true, lod: 0 });
  parts.push({ kind: 'box', at: [1.5, null, Z(0.968)], size: [0.9, 1.1, 4.0], mirror: true, lod: 0 });                                             // depth-charge racks
  parts.push({ kind: 'hull_number', text: numOf(hullNo), z: Z(0.085), h: BOW_NUMBER_H, below: 1.7 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(bk) - 0.5] }, { kind: 'rail', deckEdge: [Z(bk) + 0.5, Z(0.992)] }, ...outfit(Z, deckAt, { staff: 3.6, jack: 2.8, small: true }));
  if (mahan) {
    const cap = capsizeVariant('cassin_capsized', 45, { pivot: [0, -3.4, 0], position: [1.2, 0, 0], damage: [{ burn: 0.9, zone: 'all' }] });
    spec.regions = { ...cap.regions, bowSection: { zMax: Z(0.31), pivot: [0, -1, Z(0.31)] } };
    spec.variants = {
      ...cap.variants,
      // 09:30: forward magazine explosion; the bow as far aft as the bridge was wrecked and collapsed into the sinking dock
      shaw_bow_blown_off: { parts: { bowSection: { position: [1.0, -4.2, 1.2], rotation: [-14, 6, 17] }, foremast: { position: [0, -1.5, 0], rotation: [-24, 0, 12] }, mount1: { visible: false }, jack: { visible: false } },
        damage: [{ burn: 1, zone: [Z(0), Z(0.5)] }, { burn: 0.55, zone: [Z(0.45), Z(0.8)] }] },
      // burned out in Dry Dock No. 1: fuel fires, torpedo warheads and ammunition cooked off
      downes_burned: { parts: { foremast: { rotation: [-6, 0, -9] }, mainmast: { rotation: [4, 0, 7] }, funnel2: { rotation: [0, 0, -5], position: [0, -0.4, 0] }, tubes1: { rotation: [0, 0, 8], position: [0.4, -0.5, 0] }, ensign: { visible: false }, jack: { visible: false } },
        damage: [{ burn: 1, zone: 'all' }] },
    };
  }
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Flush-deck "four-stackers" (Wickes / Clemson) and their conversions; Allen (Sampson class, raised forecastle)
//   flush_dd: 4 funnels, 4 x 4in/50, 4 triple tubes     flush_dm: 4 funnels, mine tracks, no tubes
//   flush_dms: 3 funnels, sweep gear, squared-off stern   flush_avd: 2 funnels, enlarged bridge house, boats
// ---------------------------------------------------------------------------------------------------------
function flushDecker(id) {
  const [cls, hullNo] = US_COMBATANT_LIST[id], samp = cls === 'sampson', dm = cls === 'flush_dm', dms = cls === 'flush_dms', avd = cls === 'flush_avd', dd = cls === 'flush_dd' || samp;
  const L = samp ? 96.1 : 95.8, beam = samp ? 9.1 : 9.4, Z = Zf(L), hb = beam / 2;
  const FB = samp ? [[0, 6.2], [0.25, 5.0], [1, 4.6]] : [[0, 5.4], [0.25, 4.1], [0.6, 3.2], [1, 2.8]], BRK = samp ? [{ t: 0.27, drop: 2.0 }] : [], deckAt = mkDeck(FB, BRK);
  const spec = { key: `us_${cls}_${numOf(hullNo)}`, hull: {
    length: L, beam, draught: 2.9, freeboard: FB, breaks: BRK, bow: { type: 'straight', overhang: 1.2, forefoot: 2.4 }, stern: { type: 'cruiser', overhang: 1.6, cutaway: 10, width: 0.5 },
    entrance: 0.46, entranceN: 1.7, run: 0.4, deckEntrance: 0.38, deckEntranceN: 2.0, deckRun: 0.32, bilge: 3, flare: 1.5, shafts: 2, propDia: 2.7, deck: 'steel', boot: { lo: -0.28, hi: 0.32 },
    portholes: [{ below: 1.0, z0: Z(0.06), z1: Z(0.24), spacing: 2.4 }] } };
  const parts = [], yb = deckAt(0.22);
  parts.push({ kind: 'gun', part: 'mount1', type: '4in50', at: [0, null, Z(0.105)], train: 0 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.185), z1: Z(avd ? 0.4 : 0.265), w: avd ? hb * 0.78 : 2.9, front: 'bevel', rf: 1.2 }, y0: yb - 0.15, h: 2.35, far: true, portholes: [{ y: 1.3, spacing: 2.2 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.19), z1: Z(0.25), w: 2.9, front: 'bevel', rf: 1.0 }, y0: yb + 2.2, h: 2.2, far: true, windows: [{ y: 1.0, h: 0.75, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, yb + 3.6, Z(0.21)] }, { kind: 'searchlight', at: [0, yb + 4.4, Z(0.225)], yaw: 0, size: 0.6 });
  parts.push({ kind: 'mast_pole', part: 'foremast', at: [0, yb + 2.2, Z(0.262)], height: 16.5, r: 0.2, r1: 0.07, rake: 3, crow: { y: 8.5, r: 0.55 }, yards: [{ y: 11.5, span: 6 }], halyardTo: [2.4, yb + 4.5, Z(0.24)], stays: [[hb * 0.8, deckAt(0.35), Z(0.35)], [0, deckAt(0.03), Z(0.03)]] });
  const fz = avd ? [0.475, 0.55] : dms ? [0.315, 0.39, 0.465] : [0.315, 0.39, 0.465, 0.54];
  fz.forEach((f, i) => parts.push({ kind: 'funnel', part: 'funnel' + (i + 1), at: [0, deckAt(f), Z(f)], height: 8.6 - (deckAt(f) - deckAt(0.54)) * 0.6, rx: 0.95, rz: 1.25, rake: 2, cap: { h: 0.5, grow: 0.05 }, casing: { h: 1.2, grow: 0.35 } }));
  // galley / waist-gun house between the funnels
  if (!avd) { parts.push({ kind: 'deckhouse', shape: { z0: Z(0.335), z1: Z(0.375), w: hb * 0.92 }, h: 2.2, far: true, ports: false, doors: 1, rail: true }); parts.push({ kind: 'gun', part: 'mount2', type: '4in50', at: [hb * 0.62, deckAt(0.355) + 2.2, Z(0.355)], train: 90, mirror: true }); }
  else { parts.push({ kind: 'gun', type: '3in50', at: [0, null, Z(0.44) - 1.2], train: 0, lod: 5 }, { kind: 'boat', type: 'launch40', at: [hb * 0.5, null, Z(0.62)] }, { kind: 'boat', type: 'launch40', at: [-hb * 0.5, null, Z(0.62)] }, { kind: 'crane', type: 'boat', at: [0, null, Z(0.68)], post: 7, postR: 0.25, jib: 8, jibAngle: 40, jibFrom: 1.2, train: 0, depth: 0.7 }); }
  parts.push({ kind: 'davits', type: 'whaleboat26', z: Z(avd ? 0.52 : 0.43), mirror: true });
  if (dd) for (const f of [0.63, 0.715]) parts.push({ kind: 'ttubes', part: f < 0.7 ? 'tubes1' : 'tubes2', at: [hb * 0.6, null, Z(f)], n: 3, len: 6.6, mirror: true });
  parts.push({ kind: 'cyl', at: [0, null, Z(0.6)], r: 0.5, h: 3.4, top: 'steel' }, { kind: 'searchlight', at: [0, deckAt(0.6) + 3.4, Z(0.6)], yaw: 180, size: 0.75 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.77), z1: Z(0.84), w: 2.2 }, h: 2.1, far: true, portholes: [{ y: 1.3, spacing: 2.2 }], doors: 1 });
  parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, deckAt(0.775) + 2.1, Z(0.775)], height: 10, r: 0.14, r1: 0.06, yards: [{ y: 7, span: 3.6 }], gaff: { y: 5.2, len: 2.4 }, stays: [[0, deckAt(0.99), Z(0.99)]] });
  parts.push({ kind: 'gun', part: 'mount3', type: avd ? '3in50' : '4in50', at: [0, deckAt(0.81) + 2.1, Z(0.815)], train: 180 });
  if (dd) parts.push({ kind: 'gun', type: '3in23', at: [0, null, Z(0.9)], train: 180 }, { kind: 'box', at: [1.3, null, Z(0.965)], size: [0.8, 1.0, 3.6], mirror: true, lod: 0 });
  if (dm) parts.push({ kind: 'custom', build: ({ b, lod, pal, hull }) => { if (lod === 2) return; b.mat('steel'); b.color(pal.hull); for (const s of [-1, 1]) { const pts = [0.5, 0.62, 0.74, 0.86, 0.985].map((f) => [s * Math.min(hull.deckEdge(Z(f)) - 1.0, hb * 0.55), hull.deckY(Z(f)) + 0.2, Z(f)]); for (let i = 0; i < pts.length - 1; i++) b.tube(pts[i], pts[i + 1], 0.1, 0.1, 4); if (lod === 0) for (let f = 0.52; f < 0.75; f += 0.018) b.sphere([s * hb * 0.5, deckAt(f) + 0.75, Z(f)], 0.5, { seg: 6, rings: 4 }); } } });   // mine tracks with a deck load of mines
  if (dms) parts.push({ kind: 'crane', type: 'boat', at: [hb * 0.5, null, Z(0.94)], post: 4.5, postR: 0.2, jib: 5, jibAngle: 35, jibFrom: 1, train: 160, depth: 0.5 }, { kind: 'crane', type: 'boat', at: [-hb * 0.5, null, Z(0.94)], post: 4.5, postR: 0.2, jib: 5, jibAngle: 35, jibFrom: 1, train: -160, depth: 0.5 },
    { kind: 'box', at: [0, null, Z(0.895)], size: [2.6, 1.6, 2.6], obstacle: true }, { kind: 'cigar', at: [1.6, deckAt(0.96) + 0.5, Z(0.955)], len: 3.4, r: 0.4, lod: 1 }, { kind: 'cigar', at: [-1.6, deckAt(0.96) + 0.5, Z(0.955)], len: 3.4, r: 0.4, lod: 1 });   // sweep winch, davits, paravane floats
  parts.push({ kind: 'hull_number', text: numOf(hullNo), z: Z(0.09), h: BOW_NUMBER_H, below: 1.5 });
  if (samp) parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.27) - 0.5] }, { kind: 'rail', deckEdge: [Z(0.27) + 0.5, Z(0.992)] }); else parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.992)] });
  parts.push(...outfit(Z, deckAt, { staff: 3.4, jack: 2.6, small: true }));
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Submarines: Narwhal (SS-167), Dolphin (SS-169), Cachalot (SS-170), Tautog (SS-199, Tambor class) - black overall
// ---------------------------------------------------------------------------------------------------------
const SUBS = {
  sub_narwhal: { L: 113.0, beam: 10.1, draught: 4.9, sail: [0.46, 12, 1.7, 5.2], guns: [['6in53', 0.3, 0], ['6in53', 0.64, 180]], fb: 3.2 },
  sub_dolphin: { L: 97.3, beam: 8.5, draught: 4.0, sail: [0.45, 9, 1.4, 4.6], guns: [['4in50', 0.33, 0]], fb: 2.7 },
  sub_cachalot: { L: 82.9, beam: 7.6, draught: 4.2, sail: [0.44, 8, 1.3, 4.4], guns: [['3in50', 0.58, 180]], fb: 2.5 },
  sub_tambor: { L: 93.6, beam: 8.3, draught: 4.5, sail: [0.44, 8.5, 1.35, 4.6], guns: [['3in50', 0.59, 180]], fb: 2.6 },
};
function submarine(id) {
  const cls = US_COMBATANT_LIST[id][0], d = SUBS[cls], L = d.L, Z = Zf(L), FB = [[0, d.fb + 1.6], [0.12, d.fb + 0.5], [0.55, d.fb], [0.85, d.fb - 0.6], [1, d.fb - 1.3]], deckAt = mkDeck(FB);
  const spec = { key: 'us_' + cls, palette: 'us_ms1', paint: SUB_BLACK, paintBreak: 1e9, hull: {
    length: L, beam: d.beam, draught: d.draught, freeboard: FB, bow: { type: 'raked', overhang: 2.2, forefoot: 3.5 }, stern: { type: 'cruiser', overhang: 1.0, cutaway: 14 },
    entrance: 0.36, entranceN: 1.9, run: 0.46, runM: 1.7, deckEntrance: 0.3, deckEntranceN: 1.9, deckRun: 0.44, deckRunM: 1.8, bilge: 2.1, bilgeEnds: 2, flare: 0.75, tumblehome: d.beam * 0.17,
    shafts: 2, propDia: 2.0, deck: 'steel', boot: { lo: -0.25, hi: 0.25 }, waterway: 0 } };
  const [sf, sl, sw, sh] = d.sail, ys = deckAt(sf), parts = [];
  parts.push({ kind: 'sub_sail', at: [0, ys, Z(sf)], len: sl, w: sw, h: sh, scopes: 2 });
  for (const [type, f, train] of d.guns) parts.push({ kind: 'gun', type, at: [0, null, Z(f)], train });
  parts.push({ kind: 'gun', type: '.50', at: [0, ys + sh * 0.62, Z(sf) + sl * 0.36], train: 180, lod: 0 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.04), Z(0.92)], inset: d.beam * 0.14 });
  parts.push({ kind: 'custom', lod: 0, build: ({ b, pal }) => { b.color(pal.rigging); b.line([0, deckAt(0.02) + 1.2, Z(0.02)], [0, ys + sh + 2.2, Z(sf) - 1]); b.line([0, ys + sh + 2.2, Z(sf) + 1], [0, deckAt(0.97) + 1, Z(0.97)]); } });   // jumping wires
  parts.push({ kind: 'flagstaff', at: [0, null, Z(0.985)], height: 2.4, rake: 8, flag: 'us48', size: [1.5, 0.8], flagPart: 'ensign' }, { kind: 'flagstaff', at: [0, null, Z(0.012)], height: 1.8, flag: 'jack48', size: [1.0, 0.7], flagPart: 'jack' });
  return finish(id, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// catalogue
// ---------------------------------------------------------------------------------------------------------
const BUILDERS = { new_orleans: newOrleans, brooklyn, st_louis: brooklyn, omaha, farragut: destroyer, mahan: destroyer, porter: destroyer, bagley: destroyer,
  flush_dd: flushDecker, sampson: flushDecker, flush_dm: flushDecker, flush_dms: flushDecker, flush_avd: flushDecker, sub_narwhal: submarine, sub_dolphin: submarine, sub_cachalot: submarine, sub_tambor: submarine };
const NAMES = { st_louis: 'St. Louis', ralph_talbot: 'Ralph Talbot', macdonough: 'Macdonough' };
const pretty = (id) => NAMES[id] || id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
/** ship id -> { classId, options: { side: 'us', type, name, hull, variantAfter? } } */
export const SHIPS = Object.fromEntries(Object.entries(US_COMBATANT_LIST).map(([id, [classId, hull, type]]) => [id, { classId, options: { side: 'us', type, name: pretty(id), hull } }]));
SHIPS.shaw.options.wreckVariant = 'shaw_bow_blown_off'; SHIPS.cassin.options.wreckVariant = 'cassin_capsized'; SHIPS.downes.options.wreckVariant = 'downes_burned';
export const US_COMBATANTS = Object.keys(SHIPS);
export const US_COMBATANT_CLASSES = Object.keys(BUILDERS);
const _specs = new Map();
/** kit spec for one ship (cached).  A class id returns the spec of the first ship of that class. */
export function usCombatantSpec(id) {
  if (!US_COMBATANT_LIST[id]) { const first = US_COMBATANTS.find((s) => US_COMBATANT_LIST[s][0] === id); if (!first) throw new Error(`unknown US combatant ${id}`); id = first; }
  let s = _specs.get(id);
  if (!s) { s = BUILDERS[US_COMBATANT_LIST[id][0]](id); _specs.set(id, s); }
  return s;
}
export { US_COMBATANTS as ids, usCombatantSpec as spec, US_COMBATANT_CLASSES as classes };
