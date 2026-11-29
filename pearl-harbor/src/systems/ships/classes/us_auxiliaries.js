// United States auxiliaries, minecraft, patrol craft, tugs, yard craft and boats present on 7 December 1941.
//
//   import { US_AUXILIARIES, usAuxiliarySpec, SHIPS } from './classes/us_auxiliaries.js';
//   const vestal = buildShip(usAuxiliarySpec('vestal'));
//
// SHIPS: ship id -> { classId, options: { side, type, name, hull, heroLod? } } for every ship of research/us_ships.json that is not a
// battleship (classes/us_battleships.js) or a cruiser / destroyer / submarine (classes/us_combatants.js), plus the generic boats
// `motor_launch_50` and `motor_whaleboat_26`.  Everything is built with the parametric merchantSpec() of cat_common.js; Vestal, Neosho,
// Curtiss, Solace, Oglala and YFD-2 have individual layouts, the rest are members of a few generic families (tender, three-island
// freighter, C2 / C3 cargo hull, oiler, Bird-class minesweeper, tug, small craft).  Small craft (< 40 m) carry options.heroLod = 1 (finest LOD to show): their
// "hero" is the kit's mid LOD (the kit's hero hull alone is ~7 k triangles whatever the size of the boat).
// Variant: oglala_capsized.
import { PAINT } from '../palette.js';
import { merchantSpec, capsizeVariant } from './cat_common.js';

// =========================================================================================================
// HISTORICALLY SENSITIVE CONSTANTS - correct them here.
// =========================================================================================================
/** ship id -> [class id, hull designation, type, display name?] (research/us_ships.json) */
export const US_AUXILIARY_LIST = {
  vestal: ['vestal', 'AR-4', 'AR'], medusa: ['medusa', 'AR-1', 'AR'], rigel: ['rigel', 'AR-11', 'AR'],
  neosho: ['neosho', 'AO-23', 'AO'], ramapo: ['ramapo', 'AO-12', 'AO'],
  curtiss: ['curtiss', 'AV-4', 'AV'], tangier: ['tangier', 'AV-8', 'AV'], pelias: ['pelias', 'AS-14', 'AS'],
  dobbin: ['dobbin', 'AD-3', 'AD'], whitney: ['dobbin', 'AD-4', 'AD'],
  solace: ['solace', 'AH-5', 'AH'], oglala: ['oglala', 'CM-4', 'CM'], argonne: ['argonne', 'AG-31', 'AG'], sumner: ['sumner', 'AG-32', 'AG'],
  castor: ['castor', 'AKS-1', 'AKS'], pyro: ['pyro', 'AE-1', 'AE'], antares: ['hog_islander', 'AKS-3', 'AKS'], vega: ['hog_islander', 'AK-17', 'AK'],
  sacramento: ['sacramento', 'PG-19', 'PG'], taney: ['taney', 'WPG-37', 'WPG'], baltimore: ['baltimore', 'ex-CM-1', 'hulk'],
  tern: ['bird_am', 'AM-31', 'AM'], grebe: ['bird_am', 'AM-43', 'AM'], bobolink: ['bird_am', 'AM-20', 'AM'], vireo: ['bird_am', 'AM-52', 'AM'], rail: ['bird_am', 'AM-26', 'AM'], turkey: ['bird_am', 'AM-13', 'AM'],
  avocet: ['bird_avp', 'AVP-4', 'AVP'], swan: ['bird_avp', 'AVP-7', 'AVP'], widgeon: ['bird_asr', 'ASR-1', 'ASR'],
  ontario: ['tug_sonoma', 'AT-13', 'AT'], sunnadin: ['tug_bagaduce', 'AT-28', 'AT'], keosanqua: ['tug_bagaduce', 'AT-38', 'AT'], navajo: ['tug_navajo', 'AT-64', 'AT'],
  hoga: ['yard_tug', 'YT-146', 'YT'], nokomis: ['yard_tug', 'YT-142', 'YT'], osceola: ['yard_tug', 'YT-129', 'YT'], sotoyomo: ['yard_tug_small', 'YT-9', 'YT'],
  condor: ['amc', 'AMc-14', 'AMc'], crossbill: ['amc', 'AMc-9', 'AMc'], cockatoo: ['amc', 'AMc-8', 'AMc'], reedbird: ['amc', 'AMc-30', 'AMc'],
  yfd_2: ['yfd_2', 'YFD-2', 'YFD', 'YFD-2'], yg_17: ['yg', 'YG-17', 'YG', 'YG-17'], yng_17: ['yng', 'YNg-17', 'YNg', 'YNg-17'], turbine: ['dredge', '-', 'dredge'],
  antares_lighter: ['lighter', null, 'YC', 'steel lighter in tow of Antares'],
  motor_launch_50: ['motor_launch_50', null, 'boat', '50-ft motor launch'], motor_whaleboat_26: ['motor_whaleboat_26', null, 'boat', '26-ft motor whaleboat'],
};
for (const n of [20, 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 42]) US_AUXILIARY_LIST['pt_' + n] = ['pt_elco77', 'PT-' + n, 'PT', 'PT-' + n];
/** hospital ship markings (research/environment.json) */
export const HOSPITAL = { band: PAINT.GREEN_BAND, cross: 0xb5231f };
/** small craft and yard craft greys (research: estimate) */
const BOAT_GREY = { hull: 0x6f7376, upper: 0x6f7376, boat: 0x6f7376 };
// =========================================================================================================

const G5 = '5in51', G3 = '3in50';
const cowls = (Z, list) => ({ kind: 'vents', type: 'cowl', at: list.map(([x, y, f, h, yaw]) => [x, y, Z(f), h ?? 2.2, 0.42, yaw ?? 0]) });

const CLASSES = {
  // ---- Vestal (AR-4): collier hull of 1909, plumb stem, tall thin funnel, two tall masts, kingposts, workshops along the well decks
  vestal: () => merchantSpec({
    L: 142.0, beam: 18.3, draught: 6.2, well: 5.2, sheerF: 1.2, sheerA: 0.4, fc: [0.15, 2.3], poop: [0.83, 2.3], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.27, f1: 0.7, w: 0.86, n: 2, lh: 2.6, step: [0.004, 0.02, 0.5], windows: false }, { f0: 0.285, f1: 0.37, w: 0.52, n: 2, y0: 5.2 + 5.2, step: [0.004, 0.012, 0.5] }, { f0: 0.6, f1: 0.67, w: 0.4, n: 1, y0: 5.2 + 5.2 }],
    funnels: [{ f: 0.455, h: 16.5, rx: 1.45, rz: 1.75, y0: 5.2 + 5.2, casing: { h: 3, grow: 0.9 }, cap: { h: 0.8, grow: 0.05 } }],
    masts: [{ f: 0.215, h: 30, r: 0.5, crow: true, booms: [0, 180], boomLen: 15 }, { f: 0.76, h: 29, r: 0.5, booms: [0, 180], boomLen: 15, gaff: true }],
    posts: [{ f: 0.4, x: 0.62, h: 10, y0: 5.2 + 5.2, booms: 1, boomDir: -1 }, { f: 0.565, x: 0.62, h: 10, y0: 5.2 + 5.2, booms: 1 }],
    guns: [{ type: G5, f: 0.075, x: 4.2, train: 30, mirror: true }, { type: G5, f: 0.93, x: 4.4, train: 150, mirror: true }, { type: G3, f: 0.345, x: 0, y: 5.2 + 5.2 + 5.2, train: 0 }, { type: G3, f: 0.635, x: 0, y: 5.2 + 5.2 + 2.6, train: 180 }],
    boats: [{ type: 'launch50', f: 0.5, x: 5.3, y: 10.4 }, { type: 'launch40', f: 0.5, x: -5.3, y: 10.4 }, { type: 'whaleboat26', f: 0.31, y: 5.2 + 2.6, davits: true }, { type: 'motorboat35', f: 0.625, x: 5.6, y: 10.4, cover: false }],
    extra: (Z) => [cowls(Z, [[3.6, 10.4, 0.43, 3, 0], [-3.6, 10.4, 0.43, 3, 0], [3.6, 10.4, 0.48, 3, 180], [-3.6, 10.4, 0.48, 3, 180]]), { kind: 'awning', part: 'awnings', z0: Z(0.86), z1: Z(0.96), height: 2.2, lod: 0 }],
  }),
  // ---- Medusa (AR-1): purpose-built repair ship of 1924
  medusa: () => merchantSpec({
    L: 147.5, beam: 21.3, draught: 6.1, well: 5.6, sheerF: 1.5, fc: [0.17, 2.4], bow: 'straight', stern: 'cruiser',
    houses: [{ f0: 0.25, f1: 0.78, w: 0.9, n: 2, lh: 2.6, step: [0.004, 0.03, 0.5], windows: false }, { f0: 0.27, f1: 0.35, w: 0.5, n: 2, y0: 10.8 }],
    funnels: [{ f: 0.5, h: 13, rx: 1.9, rz: 2.4, y0: 10.8, casing: { h: 2.4, grow: 0.8 } }],
    masts: [{ f: 0.2, h: 27, r: 0.45, crow: true, booms: [0, 180], boomLen: 14 }, { f: 0.8, h: 26, r: 0.45, booms: [0, 180], boomLen: 14, gaff: true }],
    posts: [{ f: 0.4, x: 0.6, h: 11, y0: 10.8, boomDir: 0 }, { f: 0.62, x: 0.6, h: 11, y0: 10.8, boomDir: 0 }],
    guns: [{ type: G5, f: 0.08, x: 4.4, train: 30, mirror: true }, { type: G5, f: 0.93, x: 4.4, train: 150, mirror: true }, { type: G3, f: 0.335, x: 0, y: 16.0, train: 0 }],
    boats: [{ type: 'launch50', f: 0.55, x: 5.6, y: 10.8 }, { type: 'launch40', f: 0.55, x: -5.6, y: 10.8 }, { type: 'whaleboat26', f: 0.3, y: 8.2, davits: true }],
  }),
  // ---- Rigel (AR-11): freighter hull, in the yard for conversion - superstructure partly stripped
  rigel: () => merchantSpec({
    L: 129.2, beam: 16.5, draught: 6.0, well: 4.0, sheerF: 1.4, fc: [0.13, 2.3], poop: [0.84, 2.3], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.42, f1: 0.58, w: 0.78, n: 2, step: [0.006, 0.02, 0.6], windows: false }],
    funnels: [{ f: 0.515, h: 9.5, rx: 1.4, rz: 1.7, y0: 9.0 }], masts: [{ f: 0.25, h: 22, booms: [0, 180], boomLen: 13 }, { f: 0.72, h: 22, booms: [0, 180], boomLen: 13 }],
    extra: (Z) => [{ kind: 'box', at: [0, 9.0, Z(0.45)], size: [8, 2.2, 5], obstacle: true }, { kind: 'deckItems', hatches: [[0, Z(0.2), 5], [0, Z(0.33), 5], [0, Z(0.66), 5], [0, Z(0.78), 5]], mirror: false }],
  }),
  // ---- Neosho (AO-23): Cimarron-class fleet oiler (T3 tanker): bridge forward of amidships, machinery and squat funnel aft, catwalks, kingposts
  neosho: () => merchantSpec({
    L: 168.6, beam: 22.9, draught: 8.6, well: 3.9, sheerF: 2.2, sheerA: 0.7, fc: [0.125, 2.6], poop: [0.72, 2.6], bow: 'raked', stern: 'cruiser',
    houses: [{ f0: 0.3, f1: 0.395, w: 0.66, n: 3, step: [0.004, 0.01, 0.9], windows: 'top' }, { f0: 0.745, f1: 0.93, w: 0.76, n: 2, step: [0.012, 0.03, 1.2], windows: false, back: 'round', rb: 4 }],
    funnels: [{ f: 0.825, h: 8.6, rx: 2.3, rz: 3.2, y0: 3.9 + 2.6 + 5.0, rake: 3, cap: { h: 1.2, grow: 0.06 } }],
    masts: [{ f: 0.17, h: 21, booms: [180], boomLen: 13 }, { f: 0.36, h: 15, y0: 3.9 + 7.5, booms: [] }, { f: 0.8, h: 15, y0: 3.9 + 2.6 + 5.0, booms: [], gaff: true }],
    posts: [{ f: 0.25, x: 0.5, h: 11, boomDir: -1 }, { f: 0.5, x: 0.5, h: 12, boomDir: 0 }, { f: 0.63, x: 0.5, h: 12, boomDir: 0 }],
    guns: [{ type: '5in38open', f: 0.06, x: 0, train: 0 }, { type: G3, f: 0.1, x: 5, train: 40, mirror: true }, { type: '5in38open', f: 0.965, x: 0, train: 180 }, { type: G3, f: 0.915, x: 5.2, y: 3.9 + 2.6 + 5.0, train: 140, mirror: true }],
    boats: [{ type: 'launch40', f: 0.35, x: 5.4, y: 3.9 + 5 }, { type: 'launch40', f: 0.35, x: -5.4, y: 3.9 + 5 }, { type: 'whaleboat26', f: 0.87, x: 6.2, y: 3.9 + 2.6 + 2.5 }, { type: 'whaleboat26', f: 0.87, x: -6.2, y: 3.9 + 2.6 + 2.5 }],
    extra: (Z) => [{ kind: 'catwalk', z0: Z(0.125), z1: Z(0.3), y: 3.9 + 2.6 }, { kind: 'catwalk', z0: Z(0.395), z1: Z(0.72), y: 3.9 + 2.6 },
      { kind: 'deckItems', hatches: [[5, Z(0.2), 2.4], [5, Z(0.45), 2.4], [5, Z(0.56), 2.4], [5, Z(0.67), 2.4]] },
      { kind: 'custom', lod: 1, build: ({ b, pal, hull }) => { b.mat('steel'); b.color(pal.hull); for (const s of [-1, 1]) for (const f of [0.42, 0.47, 0.53, 0.58, 0.65]) b.tube([s * 6.5, hull.deckY(Z(f)) + 0.45, Z(f) - 3.5], [s * 6.5, hull.deckY(Z(f)) + 0.45, Z(f) + 3.5], 0.22, 0.22, 5); } }],   // cargo piping
  }),
  // ---- Ramapo (AO-12): Patoka-class oiler of 1919
  ramapo: () => merchantSpec({
    L: 145.6, beam: 18.3, draught: 7.6, well: 3.6, sheerF: 1.6, fc: [0.13, 2.4], poop: [0.74, 2.4], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.36, f1: 0.45, w: 0.66, n: 3, step: [0.004, 0.01, 0.8], windows: 'top' }, { f0: 0.77, f1: 0.93, w: 0.74, n: 1, windows: false }],
    funnels: [{ f: 0.84, h: 11, rx: 1.5, rz: 1.8, y0: 3.6 + 2.4 + 2.5 }], masts: [{ f: 0.2, h: 23, booms: [180], boomLen: 13 }, { f: 0.62, h: 23, booms: [0, 180], boomLen: 13 }],
    posts: [{ f: 0.29, x: 0.5, h: 10, boomDir: -1 }, { f: 0.53, x: 0.5, h: 10 }, { f: 0.7, x: 0.5, h: 10, boomDir: -1 }],
    guns: [{ type: G5, f: 0.07, x: 0, train: 0 }, { type: G5, f: 0.96, x: 0, train: 180 }],
    boats: [{ type: 'whaleboat26', f: 0.405, x: 4.6, y: 3.6 + 5 }, { type: 'whaleboat26', f: 0.405, x: -4.6, y: 3.6 + 5 }, { type: 'launch40', f: 0.89, x: 4.8, y: 3.6 + 2.4 + 2.5 }],
    extra: (Z) => [{ kind: 'catwalk', z0: Z(0.13), z1: Z(0.36), y: 6.0 }, { kind: 'catwalk', z0: Z(0.45), z1: Z(0.74), y: 6.0 }],
  }),
  // ---- Curtiss (AV-4): purpose-built seaplane tender: high forecastle hull, one big funnel, hangar block, open seaplane deck aft with a big stern crane
  curtiss: () => merchantSpec({
    L: 160.7, beam: 21.1, draught: 6.6, well: 8.2, sheerF: 1.8, sheerA: 0.2, poop: [0.655, -3.0], bow: 'raked', stern: 'cruiser',
    hull: { portholes: null },
    houses: [{ f0: 0.21, f1: 0.47, w: 0.82, n: 2, lh: 2.6, step: [0.01, 0, 0.6], windows: false, front: 'bevel', rf: 3 }, { f0: 0.235, f1: 0.33, w: 0.5, n: 2, y0: 8.2 + 5.2, step: [0.005, 0.012, 0.5] },
      { f0: 0.47, f1: 0.648, w: 0.94, n: 1, lh: 7.4, windows: false, ports: false, doors: 3 }],                                               // hangar / shops
    funnels: [{ f: 0.405, h: 11.5, rx: 2.5, rz: 3.9, y0: 8.2 + 5.2, casing: { h: 2.2, grow: 0.8 }, cap: { h: 1.2, grow: 0.08 } }],
    masts: [{ f: 0.34, h: 21, y0: 8.2 + 7.8, r: 0.35, crow: true, booms: [] }, { f: 0.6, h: 17, y0: 8.2 + 7.4, r: 0.3, booms: [], gaff: true }],
    guns: [{ type: '5in38', f: 0.12, x: 0, train: 0 }, { type: '5in38', f: 0.185, x: 0, y: 8.5 + 2.4, train: 0 }, { type: '5in38', f: 0.6, x: 5.2, y: 8.2 + 7.4, train: 160, mirror: true }, { type: '1.1in', f: 0.5, x: 6.4, y: 8.2 + 7.4, train: 90, mirror: true, tub: { r: 1.9, h: 1.0 } }],
    cranes: [{ f: 0.975, type: 'aircraft', post: 13, jib: 21, jibAngle: 34, jibFrom: 11.5, depth: 1.6, train: 0, part: 'crane_stern' }, { f: 0.675, x: 8.2, type: 'boat', post: 15, postR: 0.6, jib: 19, jibAngle: 48, jibFrom: 2, depth: 1.5, train: 165, house: [2.4, 2.2, 2.4] }, { f: 0.675, x: -8.2, type: 'boat', post: 15, postR: 0.6, jib: 19, jibAngle: 48, jibFrom: 2, depth: 1.5, train: -165, house: [2.4, 2.2, 2.4] }],
    boats: [{ type: 'launch50', f: 0.52, x: 5.2, y: 8.2 + 7.4 }, { type: 'launch50', f: 0.52, x: -5.2, y: 8.2 + 7.4 }, { type: 'motorboat40', f: 0.44, x: 6, y: 8.2 + 5.2, cover: false }, { type: 'launch40', f: 0.44, x: -6, y: 8.2 + 5.2 }],
    extra: (Z) => [{ kind: 'deckhouse', shape: { z0: Z(0.165), z1: Z(0.21), w: 3.4, front: 'round', rf: 3 }, y0: 8.5, h: 2.4, portholes: [{ y: 1.4, spacing: 2.4 }] },
      { kind: 'floatplane', part: 'aircraft', at: [3.5, 5.2, Z(0.78)], yaw: 20 }, { kind: 'floatplane', part: 'aircraft', at: [-4.5, 5.2, Z(0.87)], yaw: -30 }],
  }),
  // ---- Tangier (AV-8) and Pelias (AS-14): converted C3 cargo hulls
  tangier: () => c3('tangier'), pelias: () => c3('pelias'), castor: () => c3('castor'),
  // ---- Dobbin (AD-3), Whitney (AD-4): destroyer tenders of 1921-24
  dobbin: () => merchantSpec({
    L: 147.5, beam: 18.6, draught: 6.4, well: 5.8, sheerF: 1.5, fc: [0.16, 2.4], bow: 'straight', stern: 'cruiser',
    houses: [{ f0: 0.24, f1: 0.76, w: 0.9, n: 2, lh: 2.6, step: [0.004, 0.03, 0.5], windows: false }, { f0: 0.26, f1: 0.335, w: 0.5, n: 2, y0: 11.0 }],
    funnels: [{ f: 0.46, h: 15, rx: 1.7, rz: 2.1, y0: 11.0, casing: { h: 2.6, grow: 0.8 } }],
    masts: [{ f: 0.195, h: 28, r: 0.45, crow: true, booms: [0, 180], boomLen: 15 }, { f: 0.79, h: 27, r: 0.45, booms: [0, 180], boomLen: 15, gaff: true }],
    posts: [{ f: 0.6, x: 0.6, h: 10, y0: 11.0, boomDir: 0 }],
    guns: [{ type: G5, f: 0.075, x: 4.2, train: 30, mirror: true }, { type: G5, f: 0.92, x: 4.4, train: 150, mirror: true }, { type: G3, f: 0.32, x: 0, y: 16.2, train: 0 }, { type: G3, f: 0.71, x: 3.5, y: 11.0, train: 120, mirror: true }],
    boats: [{ type: 'launch50', f: 0.53, x: 5.2, y: 11.0 }, { type: 'launch40', f: 0.53, x: -5.2, y: 11.0 }, { type: 'whaleboat26', f: 0.38, x: 5.4, y: 11.0 }, { type: 'motorboat35', f: 0.38, x: -5.4, y: 11.0, cover: false }],
    extra: (Z) => [cowls(Z, [[3.2, 11.0, 0.43, 3, 0], [-3.2, 11.0, 0.43, 3, 0], [3.2, 11.0, 0.49, 3, 180], [-3.2, 11.0, 0.49, 3, 180]]), { kind: 'awning', part: 'awnings', z0: Z(0.85), z1: Z(0.96), height: 2.2, lod: 0 }],
  }),
  // ---- Solace (AH-5): hospital ship, ex coastal liner Iroquois (1927): white, green band, red crosses
  solace: () => merchantSpec({
    palette: 'us_hospital', paintBreak: 1e9, L: 124.8, beam: 18.9, draught: 6.2, well: 5.4, sheerF: 1.8, sheerA: 0.9, bow: 'straight', stern: 'counter',
    hull: { portholes: [{ below: 1.4, z0: -55, z1: 56, spacing: 2.6 }, { below: 3.6, z0: -50, z1: 50, spacing: 2.6 }] },
    houses: [{ f0: 0.15, f1: 0.87, w: 0.95, n: 1, lh: 2.6, windows: false, portSpacing: 2.2, back: 'round', rb: 5, front: 'round', rf: 5, doors: 5 },
      { f0: 0.2, f1: 0.82, w: 0.84, n: 1, lh: 2.6, y0: 8.0, windows: 'all', back: 'round', rb: 4, front: 'round', rf: 4, doors: 4 }, { f0: 0.24, f1: 0.66, w: 0.6, n: 1, lh: 2.5, y0: 10.6, portSpacing: 2.4 }, { f0: 0.245, f1: 0.31, w: 0.42, n: 1, lh: 2.4, y0: 13.1, windows: 'all', front: 'round' }],
    funnels: [{ f: 0.47, h: 11.5, rx: 2.3, rz: 3.3, y0: 13.1, rake: 4, color: PAINT.WHITE, cap: { h: 1.6, grow: 0.06, color: PAINT.WHITE }, casing: { h: 1.6, grow: 0.6 } }],
    masts: [{ f: 0.115, h: 25, rake: 4, crow: true, booms: [180], boomLen: 11 }, { f: 0.895, h: 23, rake: 4, booms: [0], boomLen: 11, gaff: true }],
    boats: [0.34, 0.42, 0.56, 0.64, 0.72].flatMap((f) => [{ type: 'launch36', f, x: 6.9, y: 10.6 }, { type: 'launch36', f, x: -6.9, y: 10.6 }]),
    extra: (Z) => [{ kind: 'hullband', y0: 2.5, y1: 3.5, z0: Z(0.025), z1: Z(0.975), color: HOSPITAL.band },
      ...[0.2, 0.5, 0.8].map((f) => ({ kind: 'hullmark', at: [Z(f), 3.0], size: 3.6, color: HOSPITAL.cross })),
      { kind: 'hullmark', at: [Z(0.47) + 0.5, 13.1 + 5.2], size: 3.0, x: 2.32, color: HOSPITAL.cross },
      cowls(Z, [[3.6, 13.1, 0.4, 2.6, 0], [-3.6, 13.1, 0.4, 2.6, 0], [3.4, 13.1, 0.54, 2.6, 180], [-3.4, 13.1, 0.54, 2.6, 180]])],
  }),
  // ---- Oglala (CM-4): minelayer, ex Fall River Line passenger steamer Massachusetts (1907): slab-sided house the whole length
  oglala: () => merchantSpec({
    L: 117.7, beam: 15.8, draught: 4.9, well: 3.9, sheerF: 1.5, sheerA: 0.5, bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.08, f1: 0.93, w: 0.985, n: 2, lh: 2.7, step: [0.012, 0.012, 0.25], windows: false, portSpacing: 2.2, front: 'bevel', rf: 3, back: 'round', rb: 5, doors: 6 },
      { f0: 0.2, f1: 0.7, w: 0.66, n: 1, lh: 2.5, y0: 3.9 + 5.4, windows: 'all', doors: 3 }, { f0: 0.205, f1: 0.265, w: 0.44, n: 1, lh: 2.4, y0: 3.9 + 7.9, windows: 'all', front: 'round' }],
    funnels: [{ f: 0.47, h: 13.5, rx: 1.5, rz: 1.9, y0: 3.9 + 7.9, casing: { h: 2, grow: 0.6 }, cap: { h: 0.8, grow: 0.05 } }],
    masts: [{ f: 0.165, h: 24, y0: 3.9 + 5.4, crow: true, booms: [] }, { f: 0.8, h: 22, y0: 3.9 + 5.4, booms: [], gaff: true }],
    guns: [{ type: G3, f: 0.045, x: 0, train: 0 }, { type: G3, f: 0.965, x: 0, train: 180 }],
    boats: [0.36, 0.56].flatMap((f) => [{ type: 'launch36', f, x: 6.0, y: 3.9 + 5.4 }, { type: 'whaleboat26', f, x: -6.0, y: 3.9 + 5.4 }]),
    extra: (Z) => [{ kind: 'custom', lod: 0, build: ({ b }) => { for (const s of [-1, 1]) for (const f of [0.9, 0.935]) b.decal('dark', [s * 5.6, 3.9 + 1.4, Z(f)], [s * 0.6, 0, 0.8], 2.0, 1.6, { lift: 0.25 }); } }],    // mine ports in the stern
    ...capsizeVariant('oglala_capsized', -88, { pivot: [0, -2, 0], position: [-4, -2.5, 0] }),
  }),
  // ---- Argonne (AG-31): Base Force flagship, ex-transport (Hog Island type B)
  argonne: () => merchantSpec({
    L: 136.6, beam: 17.8, draught: 6.6, well: 5.4, sheerF: 0.5, sheerA: 0.2, fc: [0.12, 2.3], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.2, f1: 0.8, w: 0.92, n: 1, lh: 2.6, windows: false, portSpacing: 2.4, doors: 5 }, { f0: 0.3, f1: 0.66, w: 0.74, n: 2, lh: 2.5, y0: 8.0, step: [0.004, 0.04, 0.8] }],
    funnels: [{ f: 0.47, h: 11, rx: 1.7, rz: 2.2, y0: 13.0 }], masts: [{ f: 0.24, h: 25, crow: true, booms: [0], boomLen: 12 }, { f: 0.74, h: 24, booms: [180], boomLen: 12, gaff: true }],
    guns: [{ type: G5, f: 0.07, x: 0, train: 0 }, { type: G3, f: 0.96, x: 0, train: 180 }],
    boats: [0.4, 0.55].flatMap((f) => [{ type: 'launch40', f, x: 6.0, y: 8.0 }, { type: 'launch40', f, x: -6.0, y: 8.0 }]),
  }),
  // ---- Sumner (AG-32): survey ship, ex submarine tender Bushnell (1915)
  sumner: () => merchantSpec({
    L: 106.8, beam: 13.9, draught: 4.6, well: 4.6, sheerF: 1.2, fc: [0.2, 2.2], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.3, f1: 0.74, w: 0.88, n: 1, windows: false }, { f0: 0.31, f1: 0.39, w: 0.55, n: 2, y0: 7.1 }],
    funnels: [{ f: 0.5, h: 12, rx: 1.3, rz: 1.6, y0: 7.1, casing: { h: 2, grow: 0.5 } }], masts: [{ f: 0.24, h: 22, booms: [0], boomLen: 10 }, { f: 0.78, h: 21, booms: [180], boomLen: 10, gaff: true }],
    guns: [{ type: G3, f: 0.1, x: 0, train: 0 }], boats: [{ type: 'launch36', f: 0.6, x: 4.2, y: 7.1 }, { type: 'launch36', f: 0.6, x: -4.2, y: 7.1 }, { type: 'whaleboat26', f: 0.45, y: 4.6, davits: true }],
  }),
  // ---- Pyro (AE-1): ammunition ship of 1920
  pyro: () => merchantSpec({
    L: 147.1, beam: 18.6, draught: 6.4, well: 4.4, sheerF: 1.5, fc: [0.14, 2.4], poop: [0.84, 2.4], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.4, f1: 0.6, w: 0.8, n: 3, step: [0.006, 0.02, 0.7] }, { f0: 0.86, f1: 0.95, w: 0.6, n: 1, windows: false }],
    funnels: [{ f: 0.52, h: 11, rx: 1.6, rz: 2.0, y0: 4.4 + 7.5 }], masts: [{ f: 0.2, h: 24, booms: [0, 180], boomLen: 13 }, { f: 0.76, h: 24, booms: [0, 180], boomLen: 13, gaff: true }],
    posts: [{ f: 0.32, x: 0.55, h: 11, boomDir: 0 }, { f: 0.67, x: 0.55, h: 11, boomDir: 0 }],
    guns: [{ type: G5, f: 0.07, x: 0, train: 0 }, { type: G5, f: 0.965, x: 0, train: 180 }], boats: [{ type: 'launch40', f: 0.5, x: 5.0, y: 4.4 + 5 }, { type: 'whaleboat26', f: 0.5, x: -5.0, y: 4.4 + 5 }],
    extra: (Z) => [{ kind: 'deckItems', hatches: [[0, Z(0.26), 5], [0, Z(0.36), 5], [0, Z(0.63), 5], [0, Z(0.72), 5]], mirror: false }],
  }),
  // ---- Antares (AKS-3), Vega (AK-17): Hog Island type A freighters - no sheer, plumb stem, three islands
  hog_islander: () => merchantSpec({
    L: 122.2, beam: 16.5, draught: 6.6, well: 4.2, sheerF: 0.25, sheerA: 0.1, fc: [0.12, 2.3], poop: [0.86, 2.3], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.43, f1: 0.6, w: 0.8, n: 3, step: [0.006, 0.02, 0.7] }],
    funnels: [{ f: 0.525, h: 10, rx: 1.4, rz: 1.8, y0: 4.2 + 7.5 }], masts: [{ f: 0.25, h: 23, booms: [0, 180], boomLen: 13 }, { f: 0.74, h: 23, booms: [0, 180], boomLen: 13, gaff: true }],
    posts: [{ f: 0.4, x: 0.55, h: 9, boomDir: -1 }, { f: 0.63, x: 0.55, h: 9 }],
    guns: [{ type: G3, f: 0.06, x: 0, train: 0 }, { type: G5, f: 0.95, x: 0, train: 180 }], boats: [{ type: 'whaleboat26', f: 0.5, x: 4.6, y: 4.2 + 5 }, { type: 'whaleboat26', f: 0.5, x: -4.6, y: 4.2 + 5 }],
    extra: (Z) => [{ kind: 'deckItems', hatches: [[0, Z(0.19), 5], [0, Z(0.33), 5], [0, Z(0.67), 5], [0, Z(0.8), 5]], mirror: false }],
  }),
  // ---- Sacramento (PG-19): gunboat of 1914
  sacramento: () => merchantSpec({
    L: 68.9, beam: 12.4, draught: 3.5, well: 3.4, sheerF: 1.2, fc: [0.3, 2.1], bow: 'straight', stern: 'counter',
    houses: [{ f0: 0.3, f1: 0.72, w: 0.7, n: 1, windows: false }, { f0: 0.31, f1: 0.42, w: 0.6, n: 1, y0: 5.9, windows: 'all', front: 'round' }],
    funnels: [{ f: 0.52, h: 11.5, rx: 1.2, rz: 1.5, y0: 5.9, casing: { h: 1.8, grow: 0.5 } }], masts: [{ f: 0.27, h: 19, crow: true, booms: [] }, { f: 0.76, h: 17, booms: [0], boomLen: 8, gaff: true }],
    guns: [{ type: '4in50', f: 0.13, x: 0, train: 0 }, { type: '4in50', f: 0.9, x: 0, train: 180 }, { type: G3, f: 0.66, x: 0, y: 5.9, train: 180 }],
    boats: [{ type: 'whaleboat26', f: 0.47, y: 3.4, davits: true }], extra: (Z) => [{ kind: 'awning', part: 'awnings', z0: Z(0.8), z1: Z(0.97), height: 2.1, lod: 0 }],
  }),
  // ---- Taney (WPG-37): Treasury-class Coast Guard cutter, Navy grey
  taney: () => merchantSpec({
    L: 99.7, beam: 12.5, draught: 3.8, well: 3.6, sheerF: 2.0, sheerA: 0.4, fc: [0.56, 2.3], bow: 'raked', stern: 'cruiser', hull: { shafts: 2, entrance: 0.38, deckEntrance: 0.3 },
    houses: [{ f0: 0.24, f1: 0.5, w: 0.66, n: 2, step: [0.01, 0.06, 0.5] }, { f0: 0.6, f1: 0.72, w: 0.5, n: 1, windows: false }],
    funnels: [{ f: 0.44, h: 9.5, rx: 1.5, rz: 2.5, y0: 5.9 + 2.5, rake: 6, casing: { h: 1.6, grow: 0.5 } }], masts: [{ f: 0.335, h: 17, y0: 10.9, rake: 4, crow: true, booms: [] }, { f: 0.66, h: 15, y0: 6.1, rake: 4, booms: [0], boomLen: 7 }],
    guns: [{ type: G5, f: 0.12, x: 0, train: 0 }, { type: G5, f: 0.2, x: 0, y: 5.95 + 2.5, train: 0 }, { type: G3, f: 0.8, x: 0, train: 180 }, { type: G3, f: 0.9, x: 0, train: 180 }],
    boats: [{ type: 'launch36', f: 0.5, x: 3.6, y: 5.9 }, { type: 'whaleboat26', f: 0.52, x: -3.6, y: 5.9 }],
    extra: (Z) => [{ kind: 'deckhouse', shape: { z0: Z(0.175), z1: Z(0.24), w: 2.6, front: 'round', rf: 2.2 }, y0: 5.95, h: 2.5, portholes: [{ y: 1.4, spacing: 2.2 }] }],
  }),
  // ---- Baltimore: decommissioned minelayer (ex protected cruiser of 1890), a stripped hulk
  baltimore: () => merchantSpec({
    L: 99.8, beam: 14.8, draught: 5.2, well: 4.2, sheerF: 0.6, bow: { type: 'ram', overhang: 0.3, forefoot: 3.5, ram: 2.2 }, stern: 'counter', ensign: false, tackle: false,
    paint: { hull: 0x5c5f60, upper: 0x5c5f60, deckSteel: 0x5a5852 }, paintBreak: 1e9,
    houses: [{ f0: 0.3, f1: 0.62, w: 0.7, n: 1, windows: false, ports: false, doors: 3 }], masts: [{ f: 0.26, h: 12, booms: [], yards: [] }],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.72)], size: [6, 2.2, 8], obstacle: true }],
  }),
  // ---- Bird (Lapwing) class: minesweepers, small seaplane tenders, submarine rescue vessel
  bird_am: () => bird('am'), bird_avp: () => bird('avp'), bird_asr: () => bird('asr'),
  // ---- tugs
  tug_sonoma: () => tug({ L: 56.4, beam: 10.4, draught: 3.8, fh: 12, mh: 16 }), tug_bagaduce: () => tug({ L: 47.8, beam: 9.1, draught: 3.6, fh: 10, mh: 14 }),
  tug_navajo: () => tug({ L: 62.5, beam: 11.7, draught: 4.3, fh: 7, mh: 17, modern: true }),
  yard_tug: () => tug({ L: 30.5, beam: 7.6, draught: 2.9, fh: 6.5, mh: 9, yard: true }), yard_tug_small: () => tug({ L: 28.0, beam: 6.4, draught: 2.6, fh: 6.5, mh: 8.5, yard: true }),
  // ---- coastal minesweepers: converted wooden purse seiners (Condor, Crossbill, Cockatoo, Reedbird)
  amc: () => merchantSpec({
    L: 29.6, beam: 7.0, draught: 2.6, well: 1.6, sheerF: 1.6, sheerA: 0.3, bow: 'raked', stern: 'cruiser', hull: { bilge: 3, portholes: null }, tackle: false, ensign: [2.2],
    houses: [{ f0: 0.2, f1: 0.5, w: 0.62, n: 1, lh: 2.2, windows: 'all', front: 'round', rf: 1.4, doors: 1 }, { f0: 0.22, f1: 0.36, w: 0.5, n: 1, lh: 2.0, y0: 1.9 + 2.2, windows: 'all', front: 'round', rf: 1.2, rail: false }],
    funnels: [{ f: 0.44, h: 2.6, rx: 0.3, rz: 0.3, y0: 4.0, cap: false }], masts: [{ f: 0.53, h: 10.5, r: 0.14, booms: [180], boomLen: 9, boomElev: 20, yards: [] }],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.76)], size: [2.0, 1.1, 2.4], obstacle: true, lod: 1 }, { kind: 'cigar', at: [1.7, 2.3, Z(0.9)], len: 2.2, r: 0.32, lod: 1 }],
  }),
  // ---- Elco 77-ft motor torpedo boats (MTBRon 1)
  pt_elco77: () => merchantSpec({
    palette: 'us_peace', paintBreak: 1e9, L: 23.5, beam: 6.1, draught: 1.4, well: 1.5, sheerF: 0.9, sheerA: -0.3, bow: 'raked', stern: { type: 'transom', overhang: 0.2, cutaway: 3, width: 0.86 },
    hull: { bilge: 2.6, flare: 2.2, entrance: 0.5, entranceN: 1.6, deckEntrance: 0.42, deckEntranceN: 1.8, run: 0.12, deckRun: 0.1, shafts: 0, portholes: null, boot: { lo: -0.15, hi: 0.15 } }, tackle: false, rails: false, ensign: [1.8],
    houses: [{ f0: 0.26, f1: 0.52, w: 0.5, n: 1, lh: 1.25, windows: 'all', front: 'round', rf: 1.2, rail: false, ports: false, doors: 0 }, { f0: 0.3, f1: 0.4, w: 0.36, n: 1, lh: 0.9, y0: 2.85, windows: 'all', front: 'round', rf: 1, rail: false, ports: false, doors: 0 }],
    masts: [{ f: 0.42, h: 3.6, y0: 2.9, r: 0.05, yards: [{ y: 2.6, span: 1.4 }], stays: [] }],
    guns: [{ type: '.50', f: 0.45, x: 1.5, y: 2.2, train: 60, mirror: true, tub: { r: 0.65, h: 0.9 } }],
    extra: (Z) => [{ kind: 'ttubes', at: [2.25, null, Z(0.42)], n: 1, len: 6.6, train: 8, mirror: true }, { kind: 'ttubes', at: [2.3, null, Z(0.74)], n: 1, len: 6.6, train: 8, mirror: true }],
  }),
  // ---- yard craft
  yfd_2: () => merchantSpec({
    L: 160.0, beam: 38.0, draught: 3.4, well: 1.6, sheerF: 0, sheerA: 0, bow: { type: 'straight', overhang: 0, forefoot: 0.5 }, stern: { type: 'transom', overhang: 0, cutaway: 1, width: 1 }, ensign: false, tackle: false, rails: false,
    paint: { hull: 0x4a4c4e, upper: 0x4a4c4e, deckSteel: 0x55504a }, paintBreak: 1e9,
    hull: { entrance: 0.015, entranceN: 1, run: 0.015, deckEntrance: 0.015, deckEntranceN: 1, deckRun: 0.015, bilge: 14, bilgeEnds: 14, flare: 1, shafts: 0, portholes: null, waterway: 0 },
    extra: (Z) => [{ kind: 'dock_walls', z0: Z(0.035), z1: Z(0.965), w: 4.4, h: 14.5, houses: [Z(0.3), Z(0.7)] },
      { kind: 'crane', type: 'aircraft', at: [16.8, 1.6 + 14.5, Z(0.42)], post: 5, jib: 14, jibAngle: 25, jibFrom: 4.4, depth: 1.2, train: -70 }, { kind: 'crane', type: 'aircraft', at: [-16.8, 1.6 + 14.5, Z(0.6)], post: 5, jib: 14, jibAngle: 25, jibFrom: 4.4, depth: 1.2, train: 70 },
      { kind: 'custom', lod: 1, build: ({ b, pal }) => { b.mat('steel'); b.color(0x5b4a36); for (let z = Z(0.1); z < Z(0.9); z += 4) b.box(-0.7, 0.7, 1.6, 2.8, z - 0.6, z + 0.6, { skip: 'ny' }); void pal; } }],     // keel blocks
  }),
  yg: () => merchantSpec({ L: 36.0, beam: 8.0, draught: 2.4, well: 1.5, sheerF: 0.6, bow: 'straight', stern: 'cruiser', tackle: false, ensign: [2], hull: { entrance: 0.2, deckEntrance: 0.14, portholes: null },
    houses: [{ f0: 0.72, f1: 0.92, w: 0.6, n: 2, lh: 2.2, step: [0.01, 0.03, 0.4] }], funnels: [{ f: 0.84, h: 3.6, rx: 0.45, rz: 0.45, y0: 5.9 }], masts: [{ f: 0.68, h: 8, booms: [0], boomLen: 7 }],
    extra: (Z) => [{ kind: 'custom', lod: 1, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); b.box(-3.2, 3.2, 1.5, 2.6, Z(0.12), Z(0.64), { skip: 'ny py' }); b.color(0x3a3630); b.box(-3.1, 3.1, 2.2, 2.3, Z(0.125), Z(0.635), { skip: 'ny px nx pz nz' }); } }] }),   // refuse hopper
  yng: () => merchantSpec({ L: 30.0, beam: 9.0, draught: 1.8, well: 1.4, sheerF: 0, sheerA: 0, bow: { type: 'straight', overhang: 0, forefoot: 0.4 }, stern: { type: 'transom', overhang: 0, cutaway: 1, width: 1 }, tackle: false, ensign: false,
    hull: { entrance: 0.06, entranceN: 1, run: 0.06, deckEntrance: 0.06, deckEntranceN: 1, deckRun: 0.06, bilge: 12, bilgeEnds: 12, flare: 1, shafts: 0, portholes: null },
    houses: [{ f0: 0.35, f1: 0.7, w: 0.6, n: 1, lh: 2.4, doors: 1 }], masts: [{ f: 0.3, h: 7, booms: [], yards: [] }],
    extra: (Z) => [{ kind: 'kingposts', z: Z(0.1), x: 2.6, h: 5, booms: 0 }, { kind: 'box', at: [0, null, Z(0.84)], size: [3, 1.4, 3], obstacle: true, lod: 1 }] }),   // net-gate winch barge
  // ---- 500-ton steel lighter (the barge Antares had in tow off the entrance at 06:30)
  lighter: () => merchantSpec({ L: 41.0, beam: 10.4, draught: 1.8, well: 1.5, sheerF: 0, sheerA: 0, bow: { type: 'straight', overhang: 0, forefoot: 0.4 }, stern: { type: 'transom', overhang: 0, cutaway: 1, width: 1 }, tackle: false, ensign: false, rails: false,
    paint: { hull: 0x3f4143, upper: 0x3f4143, deckSteel: 0x4c4a46 }, paintBreak: 1e9,
    hull: { entrance: 0.07, entranceN: 1, run: 0.07, deckEntrance: 0.07, deckEntranceN: 1, deckRun: 0.07, bilge: 12, bilgeEnds: 12, flare: 1, shafts: 0, portholes: null },
    extra: (Z) => [{ kind: 'custom', lod: 1, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); b.box(-4.4, 4.4, 1.5, 2.3, Z(0.1), Z(0.9), { skip: 'ny py' }); b.color(0x55524a); b.box(-4.3, 4.3, 1.9, 2.0, Z(0.105), Z(0.895), { skip: 'ny px nx pz nz' }); } }, { kind: 'bitts', zs: [Z(0.06), Z(0.94)], inset: 0.5 }] }),
  // ---- hydraulic dredge Turbine (contractor)
  dredge: () => merchantSpec({ L: 60.0, beam: 14.0, draught: 2.6, well: 1.8, sheerF: 0, sheerA: 0, bow: { type: 'straight', overhang: 0, forefoot: 0.5 }, stern: { type: 'transom', overhang: 0, cutaway: 1, width: 1 }, tackle: false, ensign: false,
    paint: { hull: 0x3a3c3e, upper: 0x8d8a7c, deckSteel: 0x4e4a44 }, paintBreak: 2.5,
    hull: { entrance: 0.04, entranceN: 1, run: 0.04, deckEntrance: 0.04, deckEntranceN: 1, deckRun: 0.04, bilge: 12, bilgeEnds: 12, flare: 1, shafts: 0, portholes: null },
    houses: [{ f0: 0.22, f1: 0.86, w: 0.86, n: 2, lh: 3.0, step: [0.02, 0.1, 1.0], windows: 'all', doors: 4 }], funnels: [{ f: 0.52, h: 13, rx: 0.9, rz: 0.9, y0: 7.8 }],
    extra: (Z) => [{ kind: 'kingposts', z: Z(0.14), x: 3.4, h: 13, booms: 0, top: 0 }, { kind: 'derrick', at: [0, 1.8, Z(0.16)], len: 13, elev: -14, train: 0, r: 0.5, to: [0, 14.5, Z(0.14)] },
      { kind: 'cyl', at: [4.5, null, Z(0.95)], r: 0.45, h: 14, top: 'steel' }, { kind: 'cyl', at: [-4.5, null, Z(0.95)], r: 0.45, h: 14, top: 'steel' }] }),     // ladder gantry, cutter ladder, spuds
  // ---- ships' boats in the water
  motor_launch_50: () => merchantSpec({ paint: BOAT_GREY, paintBreak: 1e9, L: 15.2, beam: 3.7, draught: 0.9, well: 0.95, sheerF: 0.45, sheerA: 0.1, bow: 'raked', stern: { type: 'transom', overhang: 0.1, cutaway: 2, width: 0.8 },
    hull: { bilge: 2.6, entrance: 0.45, deckEntrance: 0.4, run: 0.15, deckRun: 0.1, portholes: null, propDia: 0.5, boot: { lo: -0.1, hi: 0.1 }, waterway: 0.25 }, tackle: false, rails: false, ensign: [1.5],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.56)], size: [1.3, 0.8, 2.2] }, { kind: 'custom', lod: 1, build: ({ b, pal, hull }) => { b.mat('steel'); b.color(pal.boatInside || pal.upper); for (const f of [0.2, 0.34, 0.72, 0.86]) { const z = Z(f), e = hull.deckEdge(z) - 0.3; b.box(-e, e, hull.deckY(z), hull.deckY(z) + 0.14, z - 0.16, z + 0.16, { skip: 'ny' }); } } }] }),
  motor_whaleboat_26: () => merchantSpec({ paint: BOAT_GREY, paintBreak: 1e9, L: 7.9, beam: 2.2, draught: 0.6, well: 0.7, sheerF: 0.35, sheerA: 0.3, bow: 'raked', stern: 'cruiser',
    hull: { bilge: 2.4, entrance: 0.45, deckEntrance: 0.42, run: 0.45, deckRun: 0.42, portholes: null, propDia: 0.4, boot: { lo: -0.08, hi: 0.08 }, waterway: 0.2 }, tackle: false, rails: false, ensign: [1.2],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.55)], size: [0.8, 0.55, 1.2] }] }),
};

/** C3 (Tangier, Pelias) / C2 (Castor) Maritime Commission cargo hulls: raked stem, cruiser stern, compact midship house, kingposts. */
function c3(id) {
  const c2 = id === 'castor', av = id === 'tangier', L = c2 ? 140.0 : 150.0, beam = c2 ? 19.2 : 21.2, well = 5.0, yH = well + 7.5;
  return merchantSpec({
    L, beam, draught: 6.8, well, sheerF: 2.4, sheerA: 0.9, fc: [0.11, 2.4], bow: 'raked', stern: 'cruiser',
    houses: [{ f0: 0.41, f1: 0.6, w: 0.84, n: 3, step: [0.006, 0.02, 0.8] }, ...(av ? [{ f0: 0.6, f1: 0.7, w: 0.84, n: 1, lh: 5, windows: false, ports: false }] : [])],
    funnels: [{ f: 0.52, h: 8.5, rx: 2.0, rz: 2.8, y0: yH, rake: 3, casing: { h: 1.6, grow: 0.6 }, cap: { h: 1.2, grow: 0.06 } }],
    masts: [{ f: 0.44, h: 14, y0: yH, booms: [] }],
    posts: av ? [{ f: 0.2, x: 0.5, h: 13, boomDir: 0, top: 6 }, { f: 0.32, x: 0.5, h: 13, boomDir: 0 }] : [{ f: 0.2, x: 0.5, h: 13, boomDir: 0, top: 6 }, { f: 0.32, x: 0.5, h: 13, boomDir: 0 }, { f: 0.69, x: 0.5, h: 13, boomDir: 0 }, { f: 0.81, x: 0.5, h: 13, boomDir: 0, top: 6 }],
    guns: [{ type: av ? '5in38open' : G5, f: 0.06, x: 0, train: 0 }, { type: G3, f: 0.1, x: 4.6, train: 40, mirror: true }, { type: av ? '5in38open' : G5, f: 0.955, x: 0, train: 180 }],
    cranes: av ? [{ f: 0.74, x: 8.4, type: 'boat', post: 14, postR: 0.55, jib: 18, jibAngle: 46, jibFrom: 2, depth: 1.4, train: 170, house: [2.2, 2, 2.2] }, { f: 0.74, x: -8.4, type: 'boat', post: 14, postR: 0.55, jib: 18, jibAngle: 46, jibFrom: 2, depth: 1.4, train: -170, house: [2.2, 2, 2.2] }, { f: 0.965, type: 'aircraft', post: 9, jib: 15, jibAngle: 32, jibFrom: 8, depth: 1.3, train: 0 }] : [],
    boats: [{ type: 'launch40', f: 0.56, x: beam * 0.3, y: well + 5 }, { type: 'launch40', f: 0.56, x: -beam * 0.3, y: well + 5 }, ...(id === 'pelias' ? [{ type: 'launch50', f: 0.64, x: 5, y: null }, { type: 'launch50', f: 0.64, x: -5, y: null }] : [])],
    extra: (Z) => [{ kind: 'deckItems', hatches: av ? [[0, Z(0.26), 6]] : [[0, Z(0.26), 6], [0, Z(0.37), 6], [0, Z(0.75), 6], [0, Z(0.87), 6]], mirror: false },
      ...(av ? [{ kind: 'floatplane', part: 'aircraft', at: [0, well + 0.3, Z(0.84)], yaw: 15 }] : [])],
  });
}
/** Lapwing ("Bird") class: 57 m tug-like minesweepers of 1918-19.  kind: am | avp (small seaplane tender) | asr (submarine rescue vessel) */
function bird(kind) {
  return merchantSpec({
    L: 57.3, beam: 10.8, draught: 3.1, well: 2.5, sheerF: 1.3, sheerA: 0.3, fc: [0.3, 2.1], bow: 'straight', stern: 'counter', hull: { portholes: null },
    houses: [{ f0: 0.3, f1: 0.62, w: 0.62, n: 1, windows: false }, { f0: 0.31, f1: 0.42, w: 0.56, n: 2, y0: 5.0, step: [0.01, 0.02, 0.4] }],
    funnels: [{ f: 0.5, h: 10.5, rx: 1.0, rz: 1.2, y0: 5.0, casing: { h: 1.6, grow: 0.4 } }],
    masts: [{ f: 0.27, h: 17, crow: true, booms: kind === 'avp' ? [0] : [], boomLen: 8 }, { f: 0.66, h: 16, booms: kind === 'asr' ? [180, 180] : [180], boomLen: kind === 'am' ? 11 : 13, boomElev: kind === 'asr' ? 45 : 30, gaff: true }],
    guns: kind === 'asr' ? [] : [{ type: G3, f: 0.12, x: 0, train: 0 }, { type: G3, f: 0.92, x: 0, train: 180 }],
    boats: [{ type: 'whaleboat26', f: 0.52, x: 3.6, y: 5.0 }, { type: kind === 'avp' ? 'launch36' : 'whaleboat26', f: 0.52, x: -3.6, y: 5.0 }],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.74)], size: [3.2, 1.5, 3], obstacle: true, lod: 1 },
      ...(kind === 'am' ? [{ kind: 'cigar', at: [2.8, 3.4, Z(0.86)], len: 3.2, r: 0.42, lod: 1 }, { kind: 'cigar', at: [-2.8, 3.4, Z(0.86)], len: 3.2, r: 0.42, lod: 1 }] : []),
      ...(kind === 'asr' ? [{ kind: 'cyl', at: [0, null, Z(0.86)], r: 1.1, h: 3.2, top: 'steel' }] : [])],       // McCann rescue chamber
  });
}
/** tugs: fleet tugs (Sonoma, Bagaduce, Navajo classes) and district harbour tugs (Hoga) */
function tug(o) {
  const y = o.yard, well = y ? 1.5 : 2.4, n = y ? 1 : 2;
  return merchantSpec({
    L: o.L, beam: o.beam, draught: o.draught, well, sheerF: y ? 1.5 : 1.8, sheerA: 0.5, bow: o.modern ? 'raked' : 'straight', stern: y ? 'cruiser' : 'counter', hull: { bilge: 3.4, entrance: 0.36, deckEntrance: 0.3, run: 0.34, deckRun: 0.22, portholes: null }, tackle: !y,
    houses: [{ f0: 0.2, f1: y ? 0.62 : 0.58, w: 0.6, n, lh: 2.3, step: [0.01, 0.12, 0.3], windows: y ? false : 'top', front: 'round', rf: 1.6 }, ...(y ? [{ f0: 0.22, f1: 0.38, w: 0.42, n: 1, lh: 2.2, y0: well + 2.6, windows: 'all', front: 'round', rf: 1.4, rail: false }] : [])],
    funnels: [{ f: y ? 0.46 : 0.42, h: o.fh, rx: o.modern ? 1.5 : y ? 0.75 : 0.95, rz: o.modern ? 2.0 : y ? 0.9 : 1.15, y0: well + (y ? 2.3 : 4.6) + 0.3, casing: { h: 1, grow: 0.3 } }],
    masts: [{ f: y ? 0.33 : 0.22, h: o.mh, y0: y ? well + 4.8 : undefined, r: y ? 0.1 : 0.2, booms: [], stays: y ? [] : undefined }, ...(y ? [] : [{ f: 0.6, h: o.mh - 2, booms: [180], boomLen: o.L * 0.2 }])],
    guns: y ? [] : [{ type: G3, f: 0.1, x: 0, train: 0 }], boats: y ? [] : [{ type: 'whaleboat26', f: 0.48, x: o.beam * 0.22, y: well + 2.3 }],
    ensign: [y ? 2 : 2.8],
    extra: (Z) => [{ kind: 'box', at: [0, null, Z(0.7)], size: [y ? 1.2 : 2.2, y ? 0.9 : 1.4, y ? 1.2 : 2.4], obstacle: true, lod: 1 }, ...(y ? [{ kind: 'box', at: [0, well + 2.3 + 0.2, Z(0.52)], size: [0.9, 0.9, 0.9], lod: 1, color: 0xa33a2a }] : [])],          // towing bitts / winch, fire monitor
  });
}

// ---------------------------------------------------------------------------------------------------------
// catalogue
// ---------------------------------------------------------------------------------------------------------
const pretty = (id) => id.split('_').map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
const _specs = new Map(), _len = {};
function classSpec(cid) {
  let s = _specs.get(cid);
  if (!s) { const f = CLASSES[cid]; if (!f) throw new Error(`unknown US auxiliary class ${cid}`); s = f(); s.name = cid; s.key = 'us_aux_' + cid; _specs.set(cid, s); }
  return s;
}
/** ship id -> { classId, options: { side: 'us', type, name, hull, heroLod?, wreckVariant? } } */
export const SHIPS = Object.fromEntries(Object.entries(US_AUXILIARY_LIST).map(([id, [classId, hull, type, name]]) => {
  const o = { side: type === 'dredge' || type === 'hulk' ? 'civ' : 'us', type, name: name || pretty(id) };
  if (hull) o.hull = hull;
  if ((_len[classId] ??= classSpec(classId).hull.length) < 40) o.heroLod = 1;
  return [id, { classId, options: o }];
}));
SHIPS.oglala.options.wreckVariant = 'oglala_capsized';
for (const id in SHIPS) { const s = classSpec(SHIPS[id].classId); s.info = s.info || { side: 'us', class: SHIPS[id].classId, type: SHIPS[id].options.type }; }
export const US_AUXILIARIES = Object.keys(SHIPS);
export const US_AUXILIARY_CLASSES = Object.keys(CLASSES);
/** kit spec for a ship id or a class id (cached; ships of one class share one spec and all geometry). */
export function usAuxiliarySpec(id) { return classSpec(SHIPS[id] ? SHIPS[id].classId : id); }
export { US_AUXILIARIES as ids, usAuxiliarySpec as spec, US_AUXILIARY_CLASSES as classes };
