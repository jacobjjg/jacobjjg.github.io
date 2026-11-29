// Imperial Japanese Navy - the Hawaii Operation force (Kido Butai, its screen, submarines, midgets, oilers), December 1941 fit.
//
//   import { IJN_SHIPS, ijnSpec, SHIPS } from './classes/ijn.js';
//   const akagi = buildShip(ijnSpec('akagi'));          // ijnSpec accepts a ship id or a class id
//
// SHIPS: ship id -> { classId, options }.  Class ids: akagi kaga soryu hiryu shokaku kongo_hiei kongo_kirishima tone nagara kagero asashio
// sub_b1 sub_c1 midget_a ijn_tanker ijn_oiler_shiriya.  Dimensions follow research/kido_butai.json; layouts (positions as fractions of the length from the
// stem, heights above the waterline) are from memory of plans and photographs - see README "Catalogue / Reconstruction notes".
import { PAINT } from '../palette.js';
import { Zf, rectAt, TURRETS, merchantSpec } from './cat_common.js';
import { spline } from '../kit_geom.js';

// =========================================================================================================
// HISTORICALLY SENSITIVE CONSTANTS - correct them here.
// =========================================================================================================
/** carriers: L overall, waterline beam, draught; flight deck length x width and height above the waterline; fdFwd = deck front as a
 *  fraction of L abaft the stem; island side (+1 starboard, -1 port) and position; funnels (all starboard); katakana letter. */
export const CV_DATA = {
  akagi: { L: 260.67, beam: 31.32, draught: 8.7, fdL: 249.2, fdW: 30.5, fdY: 20.2, fdFwd: 0.035, island: { side: -1, f: 0.47, len: 15 }, funnels: [{ f: 0.47, rz: 8.5, rt: 3.3, radius: 7.5, bend: 62, y: 5.2 }], letter: 'a',
    fb: [[0, 12.0], [0.1, 10.4], [0.45, 9.0], [1, 7.0]], bow: { type: 'clipper', overhang: 7.5, forefoot: 6 }, hangar: [0.105, 0.9], lifts: [[0.33, 2.0, 16, 11.8], [0.57, 0, 13, 13], [0.8, 0, 12.8, 8.4]],
    heavy: { p: [0.31, 0.37, 0.62], s: [0.31, 0.37, 0.62], drop: 7.5 }, light: { p: [0.2, 0.55, 0.7, 0.75], s: [0.2, 0.57, 0.7, 0.75], type: '25mm_twin' }, casemates: [0.8, 0.84, 0.88], bulge: 1.2 },
  kaga: { L: 247.65, beam: 32.5, draught: 9.5, fdL: 248.6, fdW: 30.5, fdY: 21.2, fdFwd: 0.03, island: { side: 1, f: 0.34, len: 14 }, funnels: [{ f: 0.47, rz: 7.2, rt: 2.8, radius: 6.5, bend: 58, y: 5.0 }], letter: 'ka',
    fb: [[0, 11.4], [0.1, 10.0], [0.45, 9.0], [1, 7.4]], bow: { type: 'raked', overhang: 4.5, forefoot: 5 }, hangar: [0.1, 0.92], lifts: [[0.27, 0, 11.5, 12], [0.52, 1.5, 10.7, 15.9], [0.8, 0, 12.8, 10]],
    heavy: { p: [0.28, 0.34, 0.6, 0.66], s: [0.25, 0.56, 0.62, 0.68], drop: 4.5 }, light: { p: [0.2, 0.46, 0.52, 0.76], s: [0.19, 0.41, 0.76], type: '25mm_twin' }, casemates: [0.74, 0.78, 0.82, 0.86, 0.9], bulge: 1.4 },
  soryu: { L: 227.5, beam: 21.3, draught: 7.6, fdL: 216.9, fdW: 26.0, fdY: 12.8, fdFwd: 0.035, island: { side: 1, f: 0.3, len: 13 }, funnels: [{ f: 0.445, rz: 3.4, rt: 1.7, radius: 4.2, bend: 58, y: 3.4 }, { f: 0.495, rz: 3.4, rt: 1.7, radius: 4.2, bend: 58, y: 3.4 }], letter: 'sa',
    fb: [[0, 8.4], [0.12, 7.2], [0.5, 6.2], [1, 5.2]], bow: { type: 'clipper', overhang: 6.5, forefoot: 5 }, hangar: [0.1, 0.88], lifts: [[0.25, 0, 16, 11.5], [0.5, 0, 12, 11.5], [0.77, 0, 11.8, 10]],
    heavy: { p: [0.28, 0.42, 0.6], s: [0.2, 0.37, 0.59], drop: 3 }, light: { p: [0.16, 0.5, 0.72], s: [0.14, 0.67, 0.74], type: '25mm_twin' } },
  hiryu: { L: 227.35, beam: 22.32, draught: 7.8, fdL: 216.9, fdW: 27.0, fdY: 12.9, fdFwd: 0.035, island: { side: -1, f: 0.46, len: 14 }, funnels: [{ f: 0.41, rz: 3.4, rt: 1.7, radius: 4.2, bend: 58, y: 3.4 }, { f: 0.46, rz: 3.4, rt: 1.7, radius: 4.2, bend: 58, y: 3.4 }], letter: 'hi',
    fb: [[0, 9.4], [0.12, 8.2], [0.3, 6.6], [0.5, 6.2], [1, 5.2]], bow: { type: 'clipper', overhang: 6.5, forefoot: 5 }, hangar: [0.1, 0.88], lifts: [[0.25, 0, 16, 13], [0.5, 0, 12, 13], [0.77, 0, 11.8, 10]],
    heavy: { p: [0.24, 0.34, 0.6], s: [0.22, 0.3, 0.58], drop: 3 }, light: { p: [0.16, 0.53, 0.72], s: [0.14, 0.53, 0.67, 0.74], type: '25mm_triple' } },
  shokaku: { L: 257.5, beam: 26.0, draught: 8.9, fdL: 242.2, fdW: 29.0, fdY: 14.2, fdFwd: 0.04, island: { side: 1, f: 0.33, len: 15 }, funnels: [{ f: 0.4, rz: 3.8, rt: 1.9, radius: 4.6, bend: 58, y: 3.6 }, { f: 0.45, rz: 3.8, rt: 1.9, radius: 4.6, bend: 58, y: 3.6 }], letter: 'shi',
    fb: [[0, 9.6], [0.12, 8.0], [0.5, 7.0], [1, 5.8]], bow: { type: 'clipper', overhang: 8, forefoot: 6 }, hangar: [0.11, 0.885], lifts: [[0.23, 2.0, 16, 13], [0.5, 0, 13, 13], [0.78, 0, 13, 13]],
    heavy: { p: [0.22, 0.28, 0.6, 0.66], s: [0.2, 0.26, 0.6, 0.66], drop: 3 }, light: { p: [0.15, 0.4, 0.46, 0.74], s: [0.13, 0.53, 0.74], type: '25mm_triple' } },
};
CV_DATA.zuikaku = { ...CV_DATA.shokaku, letter: 'su' };
/** the CarDiv 5 deck letters are medium confidence in the research dossier: set false to omit them. */
export const CARDIV5_LETTERS = true;
/** arsenal greys per ship (palette.js: Kure darker / bluish, Sasebo, Yokosuka, Maizuru lightest). */
export const IJN_PALETTE = { akagi: 'ijn_sasebo', kaga: 'ijn_sasebo', soryu: 'ijn_kure', hiryu: 'ijn_kure', shokaku: 'ijn_kure', zuikaku: 'ijn_kure', hiei: 'ijn_yokosuka', kirishima: 'ijn_sasebo', tone: 'ijn_maizuru', chikuma: 'ijn_maizuru', abukuma: 'ijn_sasebo' };
/** steel decks of the carriers (forecastle, quarterdeck, galleries): painted steel, not linoleum. */
const CV_STEEL_DECK = 0x565a5c;
const SUB_PAINT = { hull: 0x35383b, upper: 0x35383b, deckSteel: 0x2a2b2c, turretTop: 0x35383b, boat: 0x35383b };
// =========================================================================================================

const mkDeck = (fb, brk) => (f) => { let y = spline(fb, f); for (const k of (brk || [])) if (f > k.t) y -= k.drop; return y; };
const fin = (spec, parts, info) => { spec.parts = parts.filter(Boolean); spec.info = { side: 'jp', ...info }; return spec; };
const ijnEnsign = (at, h = 5, size = [3.0, 2.0]) => ({ kind: 'flagstaff', at, height: h, rake: 10, flag: 'ijn', size, flagPart: 'ensign' });

// ---------------------------------------------------------------------------------------------------------
// aircraft carriers
// ---------------------------------------------------------------------------------------------------------
function carrier(id) {
  const d = CV_DATA[id], L = d.L, Z = Zf(L), y = d.fdY, w = d.fdW / 2, hb = d.beam / 2, deckAt = mkDeck(d.fb);
  const z0 = Z(d.fdFwd), z1 = z0 + d.fdL, zh0 = Z(d.hangar[0]), zh1 = Z(d.hangar[1]);
  const big = hb > 14;
  const spec = {
    name: id, key: 'ijn_cv_' + id, palette: IJN_PALETTE[id] || 'ijn_kure', paintBreak: 1e9, paint: { deckSteel: CV_STEEL_DECK },
    hull: {
      length: L, beam: d.beam - 2 * (d.bulge || 0), draught: d.draught, freeboard: d.fb, bow: d.bow, stern: { type: 'cruiser', overhang: 3.2, cutaway: 17 },
      entrance: 0.36, entranceN: 2.0, run: 0.32, deckEntrance: 0.27, deckEntranceN: 2.5, deckRun: 0.2, flare: 1.7,
      bulge: d.bulge ? { t0: 0.2, t1: 0.82, width: d.bulge, top: 1.6 } : null, bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.9 }, shafts: 4, propDia: 4.2, deck: 'steel',
      portholes: [{ below: 1.5, z0: Z(0.05), z1: Z(0.95), spacing: 3.6 }, { below: 4.0, z0: Z(0.06), z1: Z(0.9), spacing: 3.6, lit: 0.15 }],
    },
  };
  const parts = [];
  const yH = y - 0.55, hh = yH - deckAt(0.5);
  parts.push({ kind: 'cv_hangar', z0: zh0, z1: zh1, y1: yH, portholes: hh > 9 ? [{ y: hh - 3.4, spacing: 4.2 }, { y: hh - 7.4, spacing: 4.2 }] : [{ y: hh - 3.0, spacing: 4.2 }],
    recess: [[Z(0.66), Z(0.72), deckAt(0.7) + 0.4, deckAt(0.7) + 3.4], [Z(0.2), Z(0.24), deckAt(0.22) + 0.4, deckAt(0.22) + 3.0]] });
  const letter = (id === 'shokaku' || id === 'zuikaku') && !CARDIV5_LETTERS ? null : d.letter;
  parts.push({ kind: 'cv_flightdeck', y, z0, z1, w, taperF: [L * 0.13, w * 0.6], taperA: [L * 0.1, w * 0.82], lifts: d.lifts.map(([f, x, lw, ll]) => [Z(f), x, lw, ll]),
    wires: [0.6, 0.64, 0.68, 0.72, 0.76, 0.8, 0.84, 0.88].map(Z), letter, letterAt: [-w * 0.45, z1 - 8 - L * 0.045], letterSize: big ? 7.5 : 6.5, spots: { pitch: big ? 5.6 : 5.3 } });
  const zsF = [], zsA = [];
  for (let z = z0 + 3; z < zh0 - 2; z += 6.5) zsF.push(z);
  for (let z = zh1 + 3.5; z < Math.min(z1 - 5, Z(0.992)); z += 7) zsA.push(z);
  parts.push({ kind: 'cv_pillars', zs: zsF, y1: yH }, { kind: 'cv_pillars', zs: zsA, y1: yH });
  // island
  const is = d.island, s = is.side, zc = Z(is.f), len = is.len, iw = 2.3, xc = s * (w + 0.9);
  parts.push({ kind: 'platform', outline: rectAt(xc, zc - len / 2 - 2.5, zc + len / 2 + 3, iw + 1.1), y, t: 0.5, rail: true, walk: false, braces: [[xc + s * 2.6, zc - len / 2, s * (w - 1), zc - len / 2], [xc + s * 2.6, zc + len / 2, s * (w - 1), zc + len / 2]], drop: 4 });
  parts.push({ kind: 'deckhouse', part: 'island', outline: rectAt(xc, zc - len / 2, zc + len / 2, iw), y0: y, h: 2.5, far: true, walk: false, portholes: [{ y: 1.4, spacing: 2.4 }], doors: 1, rail: false });
  parts.push({ kind: 'deckhouse', part: 'island', outline: rectAt(xc, zc - len / 2, zc + len / 2 - 3, iw), y0: y + 2.5, h: 2.4, far: true, walk: false, portholes: [{ y: 1.3, spacing: 2.4 }], rail: false });
  parts.push({ kind: 'platform', part: 'island', outline: rectAt(xc, zc - len / 2 - 1.3, zc + len / 2 - 1.5, iw + 0.9), y: y + 4.9, rail: 'dodger', walk: false });
  parts.push({ kind: 'deckhouse', part: 'island', outline: rectAt(xc, zc - len / 2 - 0.4, zc - len / 2 + 5.6, iw - 0.2), y0: y + 4.9, h: 2.4, walk: false, windows: [{ y: 1.05, h: 0.8, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'director', part: 'island', type: 'rangefinder', at: [xc, y + 7.3, zc - len / 2 + 2.6], span: 4.5 });
  parts.push({ kind: 'director', part: 'island', type: 'box', at: [xc, y + 4.9, zc + len / 2 - 4.4], cab: [2.2, 2.4, 2.2] });
  parts.push({ kind: 'mast_tripod', part: 'island', at: [xc, y + 4.9, zc + 0.6], height: 11.5, legR: 0.26, strutR: 0.17, spread: [1.5, 3.4], topmast: { h: 5.5, r: 0.09 }, yards: [{ y: 1.2, span: 7 }], halyardTo: [xc + 1.5, y + 5.2, zc + 2] });
  parts.push({ kind: 'searchlight', part: 'island', at: [xc, y + 4.9, zc + len / 2 - 2.2], yaw: s * 90, size: 1.1 });
  parts.push(ijnEnsign([xc, y + 2.5, zc + len / 2 - 0.4], 9, [3.6, 2.4]));
  parts.push({ kind: 'anchor', name: 'island', at: [xc, y + 6.2, zc - len / 2 + 2.6] }, { kind: 'anchor', name: 'bridge', at: [xc, y + 6.2, zc - len / 2 + 2.6] });
  // funnels (starboard side, curved outward and down)
  d.funnels.forEach((f, i) => parts.push({ kind: 'cv_funnel', part: 'funnel' + (i + 1), at: [hb - 1.2, y - f.y, Z(f.f)], side: 1, radius: f.radius, bend: f.bend, rz: f.rz, rt: f.rt, stub: 1.2 }));
  // heavy AA on sponsons below the deck edge, light AA in deck-edge galleries
  for (const [side, list] of [[-1, d.heavy.p], [1, d.heavy.s]]) for (const f of list) parts.push({ kind: 'cv_gallery', side, z0: Z(f) - 4.6, z1: Z(f) + 4.6, y: y - d.heavy.drop, x: Math.min(w, hb) - 1.3, w: Math.max(w, hb) + 3.9 - (Math.min(w, hb) - 1.3), drop: 4, guns: [{ type: '12.7cm_twin_aa', z: Z(f), x: Math.max(w, hb) + 1.5, train: 90 }] });
  for (const [side, list] of [[-1, d.light.p], [1, d.light.s]]) for (const f of list) parts.push({ kind: 'cv_gallery', side, z0: Z(f) - 5.5, z1: Z(f) + 5.5, y: y - 1.5, x: w - 0.6, w: 3.0, drop: 2.6, guns: [{ type: d.light.type, z: Z(f) - 2.6, train: 90 }, { type: d.light.type, z: Z(f) + 2.6, train: 90 }] });
  for (const f of (d.casemates || [])) parts.push({ kind: 'casemate', type: '15cm', at: [null, deckAt(f) - 2.6, Z(f)], facing: 100, lod: 1 });
  // forecastle / quarterdeck fittings, boats under the after overhang, lowered radio masts
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), zh0 - 1] }, { kind: 'rail', deckEdge: [zh1 + 1, Z(0.99)] });
  parts.push({ kind: 'groundTackle', z: Z(0.035), capstanZ: Z(0.07), lockerZ: Z(0.085) }, { kind: 'bitts', zs: [Z(0.05), Z(0.095), Z(0.91), Z(0.97)] });
  parts.push({ kind: 'boat', type: 'daihatsu', at: [3.4, null, Z(0.925)] }, { kind: 'boat', type: 'cutter9m', at: [-3.4, null, Z(0.925)] }, { kind: 'boat', type: 'cutter9m', at: [0, null, Z(0.96)] });
  parts.push({ kind: 'custom', lod: 0, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); for (const f of [0.18, 0.8]) for (const sd of [-1, 1]) { if (sd === s && Math.abs(f - is.f) < 0.08) continue; b.tube([sd * (w + 0.3), y - 0.7, Z(f)], [sd * (w + 11), y - 0.4, Z(f)], 0.16, 0.07, 5); } } });
  return fin(spec, parts, { class: id === 'zuikaku' ? 'shokaku' : id, type: 'CV' });
}

// ---------------------------------------------------------------------------------------------------------
// Kongo-class fast battleships Hiei and Kirishima
// ---------------------------------------------------------------------------------------------------------
function kongo(id) {
  const L = id === 'hiei' ? 222.0 : 222.65, Z = Zf(L), hiei = id === 'hiei';
  const FB = [[0, 8.8], [0.14, 7.5], [0.45, 6.9], [1, 6.9]], BRK = [{ t: 0.725, drop: 2.3 }], deckAt = mkDeck(FB, BRK);
  const yF = 6.9, yQ = yF - 2.3, y01 = yF + 2.5, y02 = y01 + 2.5, hb = 14.0;
  const spec = {
    name: id, key: 'ijn_bb_' + id, palette: IJN_PALETTE[id], paintBreak: 1e9, paint: { deckWood: PAINT.IJN_DECK_WOOD },
    hull: {
      length: L, beam: 28.0, draught: 9.7, freeboard: FB, breaks: BRK, bow: { type: 'clipper', overhang: 6.5, forefoot: 5.5 }, stern: { type: 'cruiser', overhang: 3.2, cutaway: 17 },
      entrance: 0.34, entranceN: 2.0, run: 0.32, deckEntrance: 0.27, deckEntranceN: 2.6, deckRun: 0.21, flare: 1.7, bulge: { t0: 0.2, t1: 0.82, width: 1.5, top: 1.3 },
      bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.9 }, shafts: 4, propDia: 3.8, steelFwd: 0.02,
      portholes: [{ below: 1.4, z0: Z(0.05), z1: Z(0.7), spacing: 3.4 }, { below: 1.3, z0: Z(0.75), z1: Z(0.96), spacing: 3.4 }, { below: 3.9, z0: Z(0.06), z1: Z(0.26), spacing: 3.6, lit: 0.15 }],
    },
  };
  const T = TURRETS['36cm_twin'], parts = [];
  [[0.165, deckAt(0.165) + 1.5, 0], [0.24, yF + 4.6, 0], [0.665, yF + 1.6, 180], [0.82, yQ + 1.6, 180]].forEach(([f, yy, tr], i) => parts.push({ kind: 'turret', part: 'turret' + (i + 1), at: [0, yy, Z(f)], train: tr, ...T, rangefinder: i === 1 || i === 2, elev: 2 }));
  // shelter deck with the 15 cm casemates
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.285), z1: Z(0.615), w: hb * 0.8, front: 'bevel', rf: 5, back: 'bevel', rb: 5 }, y0: yF, y1: y01, top: 'wood', far: true, portholes: [{ y: 1.5, spacing: 3.4, faces: 'aft' }], doors: 2, doorFaces: 'aft' });
  for (const f of [0.33, 0.365, 0.4, 0.44, 0.48, 0.53, 0.575]) parts.push({ kind: 'casemate', type: '15cm', at: [hb * 0.8, yF + 1.15, Z(f)], facing: 90, train: f < 0.36 ? -18 : f > 0.56 ? 18 : 0, lod: 1 });
  parts.push({ kind: 'cyl', at: [0, y01, Z(0.305)], rx: 2.4, rz: 2.8, h: 4.4, slits: 5 });
  parts.push({ kind: 'pagoda', part: 'foremast', at: [0, y01, Z(0.34)], top: hiei ? 35.5 : 36.5, base: [hiei ? 4.9 : 4.6, hiei ? 11.5 : 12.5], levels: hiei ? 10 : 11, tower: hiei });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.435)], height: 14.6, rx: 2.5, rz: 4.3, rx1: 2.3, rz1: 4.0, rake: 3, casing: { h: 2.2, grow: 0.8 }, cap: { h: 1.6, grow: 0.1 }, platform: { y: y01 + 7.5, grow: 1.8 } });
  parts.push({ kind: 'funnel', part: 'funnel2', at: [0, y01, Z(0.52)], height: 13.6, rx: 2.1, rz: 3.3, rx1: 1.95, rz1: 3.0, rake: 3, casing: { h: 2.2, grow: 0.8 }, cap: { h: 1.6, grow: 0.1 } });
  for (const [sx, f, yaw] of [[1, 0.47, 70], [-1, 0.47, -70], [1, 0.49, 110], [-1, 0.49, -110]]) parts.push({ kind: 'searchlight', at: [sx * 3.4, y01 + 7.5, Z(f - 0.04)], yaw, size: 1.1 });
  // after control tower and tripod mainmast
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.565), z1: Z(0.61), w: 4.2, back: 'bevel', rb: 1.6 }, y0: y01, y1: y02 + 2.4, far: true, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
  parts.push({ kind: 'mast_tripod', part: 'mainmast', at: [0, y01, Z(0.59)], height: 22, legR: 0.6, strutR: 0.4, spread: [4.2, -6.4], top: { levels: [{ w: 4.4, d: 4.4, h: 2.2, shape: 'oct', floor: 0.4 }], roofRail: true }, topmast: { h: 9, r: 0.14 }, yards: [{ y: 2.4, span: 8 }, { y: 5.4, span: 5 }],
    platforms: [{ y: y02 + 6, shape: { z0: Z(0.59) - 4.2, z1: Z(0.59) + 2, w: 3.2, back: 'round', rb: 2.4 }, lights: [[2.2, Z(0.59) - 3, 60], [-2.2, Z(0.59) - 3, -60]] }], stays: [[0, yQ + 0.2, Z(0.99)]] });
  parts.push({ kind: 'rigging', lines: [[[0, 44, Z(0.34) + 2], [0, y01 + 22 + 2.2 + 8, Z(0.59)], 1.4]] });
  for (const f of [0.455, 0.545]) parts.push({ kind: 'gun', type: '12.7cm_twin_aa', at: [hb * 0.56, y01, Z(f)], train: 90, mirror: true });
  for (const f of [0.4, 0.5, 0.6]) parts.push({ kind: 'gun', type: '25mm_twin', at: [hb * 0.36, y01, Z(f)], train: 90, mirror: true });
  parts.push({ kind: 'boat', type: 'daihatsu', at: [3.2, y01, Z(0.475)] }, { kind: 'boat', type: 'daihatsu', at: [-3.2, y01, Z(0.475)] }, { kind: 'boat', type: 'cutter9m', at: [5.8, y01, Z(0.585)] }, { kind: 'boat', type: 'cutter9m', at: [-5.8, y01, Z(0.585)] });
  for (const s of [1, -1]) parts.push({ kind: 'crane', type: 'boat', at: [s * hb * 0.5, y01, Z(0.555)], post: 11, postR: 0.4, jib: 13, jibAngle: 55, jibFrom: 1.3, train: s * 170, depth: 1.0 });
  // aircraft arrangements between turrets 3 and 4 (Type 95 floatplanes; the kit's floatplane is a stand-in)
  parts.push({ kind: 'catapult', at: [hb * 0.35, null, Z(0.745)], length: 19.4, train: 15, height: 1.9, plane: 'os2u', planeAt: 0.45 });
  parts.push({ kind: 'floatplane', at: [-4.5, deckAt(0.75), Z(0.75)], yaw: 170 });
  parts.push({ kind: 'crane', type: 'aircraft', at: [-hb * 0.55, null, Z(0.775)], post: 6, jib: 10, jibAngle: 30, jibFrom: 5.4, depth: 1.0, train: 20 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.725) - 0.6] }, { kind: 'rail', deckEdge: [Z(0.725) + 0.6, Z(0.992)] });
  parts.push({ kind: 'groundTackle', z: Z(0.035), capstanZ: Z(0.1), lockerZ: Z(0.12) }, { kind: 'bitts', zs: [Z(0.06), Z(0.16), Z(0.3), Z(0.5), Z(0.76), Z(0.95)] });
  parts.push({ kind: 'flagstaff', at: [0, null, Z(0.004) + 0.8], height: 4.4, flag: null, flagPart: 'jack' }, ijnEnsign([0, null, Z(0.994)], 6.4, [3.6, 2.4]));
  return fin(spec, parts, { class: 'kongo', type: 'BB' });
}

// ---------------------------------------------------------------------------------------------------------
// Tone-class heavy cruisers (Tone, Chikuma): all four turrets forward, aircraft deck aft
// ---------------------------------------------------------------------------------------------------------
function tone(id) {
  const L = 201.6, Z = Zf(L), FB = [[0, 8.0], [0.15, 6.5], [0.5, 5.7], [0.8, 5.0], [1, 5.2]], deckAt = mkDeck(FB), hb = 9.25, y01 = 5.7 + 2.4;
  const spec = {
    name: id, key: 'ijn_ca_tone', palette: IJN_PALETTE[id], paintBreak: 1e9,
    hull: { length: L, beam: 18.5, draught: 6.3, freeboard: FB, bow: { type: 'clipper', overhang: 7, forefoot: 5 }, stern: { type: 'cruiser', overhang: 3, cutaway: 16 },
      entrance: 0.4, entranceN: 1.9, run: 0.34, deckEntrance: 0.32, deckEntranceN: 2.3, deckRun: 0.22, flare: 1.8, bulge: { t0: 0.24, t1: 0.8, width: 0.45, top: 1.2 }, bilge: 4,
      shafts: 4, propDia: 3.6, deck: 'steel', portholes: [{ below: 1.3, z0: Z(0.05), z1: Z(0.92), spacing: 3.2 }] },
  };
  const T = TURRETS['20cm_twin'], parts = [];
  [[0.135, 0.5, 0], [0.2, 3.1, 0], [0.265, 0.5, 180], [0.325, 0.5, 180]].forEach(([f, lift, tr], i) => parts.push({ kind: 'turret', part: 'turret' + (i + 1), at: [0, deckAt(f) + lift, Z(f)], train: tr, ...T, rangefinder: i === 1 || i === 3, elev: 3 }));
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.365), z1: Z(0.615), w: hb * 0.78, front: 'bevel', rf: 3, back: 'bevel', rb: 3 }, y0: deckAt(0.5), y1: y01, far: true, portholes: [{ y: 1.4, spacing: 3 }], doors: 2 });
  parts.push({ kind: 'pagoda', part: 'foremast', at: [0, y01, Z(0.395)], top: 26.5, base: [4.5, 11], levels: 7, tower: true, rangefinder: 6 });
  parts.push({ kind: 'mast_tripod', part: 'foremast', at: [0, y01, Z(0.432)], height: 23, legR: 0.34, strutR: 0.22, spread: [2.6, 4.5], topmast: { h: 7, r: 0.1 }, yards: [{ y: 1.5, span: 9 }, { y: 4.2, span: 5 }] });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.485)], height: 11.5, rx: 2.5, rz: 5.4, rx1: 2.2, rz1: 4.4, rake: 20, casing: { h: 2, grow: 0.7 }, cap: { h: 1.4, grow: 0.08 } });
  for (const f of [0.445, 0.545]) parts.push({ kind: 'gun', type: '12.7cm_twin_aa', at: [hb * 0.56, y01, Z(f)], train: 90, mirror: true });
  for (const f of [0.41, 0.585]) parts.push({ kind: 'gun', type: '25mm_twin', at: [hb * 0.5, y01, Z(f)], train: 90, mirror: true });
  for (const [sx, yaw] of [[1, 80], [-1, -80]]) parts.push({ kind: 'searchlight', at: [sx * 3.6, y01, Z(0.515)], yaw, size: 1.1 });
  parts.push({ kind: 'mast_tripod', part: 'mainmast', at: [0, y01, Z(0.6)], height: 17, legR: 0.4, strutR: 0.26, spread: [3.2, -5], topmast: { h: 7, r: 0.11 }, yards: [{ y: 1.5, span: 7 }], stays: [[0, deckAt(0.99), Z(0.99)]] });
  parts.push({ kind: 'derrick', at: [0, y01 + 4, Z(0.605)], len: 17, elev: 28, train: 180, to: [0, y01 + 16, Z(0.6)], r: 0.25 });
  // aircraft deck: rails, turntables, two catapults, floatplanes (stand-ins for the E13A1 / E8N2)
  const ya = deckAt(0.72) + 1.5;
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.62), z1: Z(0.8), w: hb * 0.92, back: 'bevel', rb: 3 }, y0: deckAt(0.72), y1: ya, far: true, ports: false, rail: true });
  parts.push({ kind: 'catapult', at: [hb * 0.86, ya, Z(0.655)], length: 19.4, train: 172, height: 1.6, plane: 'os2u', planeAt: 0.5, planePart: 'aircraft' }, { kind: 'catapult', at: [-hb * 0.86, ya, Z(0.655)], length: 19.4, train: -172, height: 1.6 });
  parts.push({ kind: 'floatplane', part: 'aircraft2', at: [2.4, ya, Z(0.73)], yaw: 8 }, { kind: 'floatplane', part: 'aircraft2', at: [-3.2, deckAt(0.86), Z(0.86)], yaw: -12 }, { kind: 'floatplane', part: 'aircraft2', at: [3.4, deckAt(0.92), Z(0.925)], yaw: 15 });
  parts.push({ kind: 'custom', lod: 0, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); for (const x of [-3.2, 3.2]) b.box(x - 0.08, x + 0.08, ya, ya + 0.07, Z(0.64), Z(0.8), { skip: 'ny' }); for (const x of [-3.3, 3.3]) b.box(x - 0.08, x + 0.08, deckAt(0.9), deckAt(0.9) + 0.07, Z(0.8), Z(0.96), { skip: 'ny' }); } });
  parts.push({ kind: 'boat', type: 'daihatsu', at: [hb * 0.42, y01, Z(0.565)] }, { kind: 'boat', type: 'cutter9m', at: [-hb * 0.42, y01, Z(0.565)] });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.992)] }, { kind: 'groundTackle', z: Z(0.035), capstanZ: Z(0.075), lockerZ: Z(0.09) }, { kind: 'bitts', zs: [Z(0.06), Z(0.3), Z(0.7), Z(0.95)] });
  parts.push(ijnEnsign([0, null, Z(0.994)], 5.6, [3.2, 2.1]));
  return fin(spec, parts, { class: 'tone', type: 'CA' });
}

// ---------------------------------------------------------------------------------------------------------
// Abukuma (Nagara-class 5,500-ton light cruiser): three funnels
// ---------------------------------------------------------------------------------------------------------
function nagara(id) {
  const L = 162.15, Z = Zf(L), FB = [[0, 7.6], [0.2, 6.6], [0.5, 6.3], [1, 6.2]], BRK = [{ t: 0.3, drop: 2.3 }], deckAt = mkDeck(FB, BRK), hb = 7.08, yU = deckAt(0.5);
  const spec = {
    name: id, key: 'ijn_cl_nagara', palette: IJN_PALETTE[id], paintBreak: 1e9,
    hull: { length: L, beam: 14.17, draught: 4.8, freeboard: FB, breaks: BRK, bow: { type: 'raked', overhang: 5, forefoot: 4 }, stern: { type: 'cruiser', overhang: 2.4, cutaway: 13 },
      entrance: 0.42, entranceN: 1.8, run: 0.36, deckEntrance: 0.34, deckEntranceN: 2.2, deckRun: 0.26, bilge: 3.6, flare: 1.7, shafts: 4, propDia: 3.0, deck: 'steel',
      portholes: [{ below: 1.2, z0: Z(0.05), z1: Z(0.29), spacing: 2.8 }, { below: 1.2, z0: Z(0.34), z1: Z(0.94), spacing: 3 }] },
  };
  const parts = [], G = '14cm_shield';
  parts.push({ kind: 'gun', type: G, at: [0, null, Z(0.105)], train: 0 }, { kind: 'gun', type: G, at: [0, null, Z(0.175)], train: 0 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.215), z1: Z(0.295), w: 3.7, front: 'bevel', rf: 1.4 }, y0: deckAt(0.25), h: 2.5, far: true, portholes: [{ y: 1.4, spacing: 2.4 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.22), z1: Z(0.285), w: 3.3, front: 'bevel', rf: 1.2 }, y0: deckAt(0.25) + 2.5, h: 2.4, far: true, portholes: [{ y: 1.3, spacing: 2.4 }], rail: false });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.222), z1: Z(0.275), w: 3.4, front: 'bevel', rf: 1.2 }, y0: deckAt(0.25) + 4.9, h: 2.4, windows: [{ y: 1.05, h: 0.8, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'director', type: 'rangefinder', at: [0, deckAt(0.25) + 7.3, Z(0.245)], span: 4.5 });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, deckAt(0.25) + 6.3, Z(0.24)] });
  parts.push({ kind: 'mast_tripod', part: 'foremast', at: [0, deckAt(0.25), Z(0.288)], height: 21, legR: 0.36, strutR: 0.24, spread: [2.8, 4.6], top: { levels: [{ w: 3.2, d: 3.2, h: 2.0, shape: 'oct', floor: 0.4 }] }, topmast: { h: 7, r: 0.1 }, yards: [{ y: 1.6, span: 8 }], stays: [[0, deckAt(0.03), Z(0.03)]] });
  parts.push({ kind: 'gun', type: G, at: [4.7, yU, Z(0.335)], train: 20, mirror: true });
  [0.385, 0.46, 0.535].forEach((f, i) => parts.push({ kind: 'funnel', part: 'funnel' + (i + 1), at: [0, yU, Z(f)], height: 12.2, rx: 1.55, rz: i === 0 ? 2.5 : 2.1, casing: { h: 2.6, grow: 0.7 }, cap: { h: 1.2, grow: 0.16 } }));
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.355), z1: Z(0.565), w: 2.9 }, y0: yU, h: 2.4, ports: false, doors: 3, walk: false });
  parts.push({ kind: 'ttubes', at: [4.9, yU, Z(0.365)], n: 2, len: 7, train: 0, mirror: true }, { kind: 'ttubes', at: [4.9, yU, Z(0.6)], n: 2, len: 7, train: 0, mirror: true });
  parts.push({ kind: 'boat', type: 'cutter9m', at: [4.9, yU, Z(0.445)] }, { kind: 'boat', type: 'daihatsu', at: [-4.7, yU, Z(0.455)] }, { kind: 'boat', type: 'cutter9m', at: [4.9, yU, Z(0.52)] });
  parts.push({ kind: 'gun', type: '25mm_twin', at: [3.6, yU + 2.4, Z(0.5)], train: 90, mirror: true });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.63), z1: Z(0.69), w: 3.0 }, y0: yU, h: 2.4, far: true, doors: 1 });
  parts.push({ kind: 'gun', type: G, at: [0, yU + 2.4, Z(0.665)], train: 180 });
  parts.push({ kind: 'mast_tripod', part: 'mainmast', at: [0, yU + 2.4, Z(0.64)], height: 15, legR: 0.3, strutR: 0.2, spread: [2.2, -3.6], topmast: { h: 6, r: 0.09 }, yards: [{ y: 1.4, span: 6 }], stays: [[0, deckAt(0.99), Z(0.99)]] });
  parts.push({ kind: 'catapult', at: [0, yU, Z(0.745)], length: 19, train: 180, height: 2.0, plane: 'os2u', planeAt: 0.5 });
  parts.push({ kind: 'gun', type: G, at: [0, null, Z(0.83)], train: 180 }, { kind: 'gun', type: G, at: [0, null, Z(0.9)], train: 180 });
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.3) - 0.5] }, { kind: 'rail', deckEdge: [Z(0.3) + 0.5, Z(0.992)] }, { kind: 'groundTackle', z: Z(0.04), capstanZ: Z(0.07), lockerZ: Z(0.085) }, { kind: 'bitts', zs: [Z(0.06), Z(0.32), Z(0.7), Z(0.95)], inset: 0.7 });
  parts.push(ijnEnsign([0, null, Z(0.994)], 5, [2.8, 1.85]));
  return fin(spec, parts, { class: 'nagara', type: 'CL' });
}

// ---------------------------------------------------------------------------------------------------------
// Kagero / Asashio class destroyers
// ---------------------------------------------------------------------------------------------------------
function ijnDestroyer(cls) {
  const as = cls === 'asashio', L = as ? 118.3 : 118.5, beam = as ? 10.35 : 10.8, Z = Zf(L), FB = [[0, 7.0], [0.26, 5.3], [0.6, 5.0], [1, 5.1]], BRK = [{ t: 0.265, drop: 2.25 }], deckAt = mkDeck(FB, BRK);
  const yU = deckAt(0.5), yF = deckAt(0.24), G = '12.7cm_twin_dd';
  const spec = {
    name: cls, key: 'ijn_dd_' + cls, palette: 'ijn_kure', paintBreak: 1e9,
    hull: { length: L, beam, draught: 3.76, freeboard: FB, breaks: BRK, bow: { type: 'clipper', overhang: 5.5, forefoot: 3.4 }, stern: { type: 'cruiser', overhang: 1.8, cutaway: 10 },
      entrance: 0.44, entranceN: 1.75, run: 0.36, deckEntrance: 0.36, deckEntranceN: 2.1, deckRun: 0.28, bilge: 3.2, flare: 1.9, shafts: 2, propDia: 3.2, rudders: 1, deck: 'steel', boot: { lo: -0.3, hi: 0.35 },
      portholes: [{ below: 1.1, z0: Z(0.05), z1: Z(0.255), spacing: 2.4 }] },
  };
  const parts = [];
  parts.push({ kind: 'gun', part: 'mount1', type: G, at: [0, null, Z(0.145)], train: 0 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.205), z1: Z(0.265), w: 3.3, front: 'round', rf: 2.8 }, y0: yF, h: 2.4, far: true, portholes: [{ y: 1.4, spacing: 2.2 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(as ? 0.212 : 0.21), z1: Z(0.262), w: 2.9, front: 'round', rf: 2.6 }, y0: yF + 2.4, h: 2.3, far: true, windows: [{ y: 1.05, h: 0.75, faces: 'front,sides' }], rail: 'dodger' });
  parts.push({ kind: 'director', type: 'mk19', at: [0, yF + 4.7, Z(0.238)], cab: [2.2, 1.9, 2.2], span: 3 });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, yF + 3.9, Z(0.225)] });
  parts.push({ kind: 'mast_tripod', part: 'foremast', at: [0, yU, Z(0.272)], height: 16.7, legR: 0.22, strutR: 0.15, spread: [1.9, 3.6], topmast: { h: 5.5, r: 0.08 }, yards: [{ y: 1.0, span: 6.5 }], stays: [[0, deckAt(0.03), Z(0.03)]], top: { levels: [{ w: 1.6, d: 1.6, h: 1.2, shape: 'oct', floor: 0.3 }] } });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, yU, Z(0.365)], height: 9.4, rx: 1.45, rz: 3.3, rx1: 1.3, rz1: 2.8, rake: 12, casing: { h: 1.6, grow: 0.5 }, cap: { h: 1.0, grow: 0.06 } });
  parts.push({ kind: 'funnel', part: 'funnel2', at: [0, yU, Z(0.505)], height: 8.6, rx: 1.25, rz: 2.3, rx1: 1.1, rz1: 2.0, rake: 12, casing: { h: 1.6, grow: 0.5 }, cap: { h: 1.0, grow: 0.06 } });
  parts.push({ kind: 'ttubes', part: 'tubes1', at: [0, yU + 0.6, Z(0.435)], n: 4, len: 8.4, shield: true }, { kind: 'ttubes', part: 'tubes2', at: [0, yU + 0.6, Z(0.6)], n: 4, len: 8.4, shield: true });
  parts.push({ kind: 'box', at: [2.9, yU, Z(0.33)], size: [1.6, 1.5, 8.6], mirror: true, lod: 1 }, { kind: 'box', at: [2.6, yU, Z(0.665)], size: [1.6, 1.5, 8.6], yaw: 0, lod: 1 });
  parts.push({ kind: 'platform', shape: { z0: Z(0.53), z1: Z(0.565), w: 3.6 }, y: yU + 2.6, rail: true, braces: [[3.2, Z(0.547), 3.2, Z(0.547)], [-3.2, Z(0.547), -3.2, Z(0.547)]], drop: 2.6 });
  parts.push({ kind: 'gun', type: '25mm_twin', at: [2.3, yU + 2.6, Z(0.547)], train: 90, mirror: true });
  parts.push({ kind: 'davits', type: 'cutter9m', z: Z(0.42), y: yU, mirror: true }, { kind: 'searchlight', at: [0, yU + 2.6, Z(0.56)], yaw: 180, size: 0.9 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.66), z1: Z(0.795), w: 2.5, back: 'round', rb: 2 }, y0: yU, h: 2.3, far: true, portholes: [{ y: 1.4, spacing: 2.4 }], doors: 2 });
  parts.push({ kind: 'mast_tripod', part: 'mainmast', at: [0, yU + 2.3, Z(0.685)], height: 8.5, legR: 0.16, strutR: 0.11, spread: [1.4, 2.6], topmast: { h: 4, r: 0.06 }, yards: [{ y: 0.8, span: 4 }], stays: [[0, deckAt(0.99), Z(0.99)]] });
  parts.push({ kind: 'gun', part: 'mount2', type: G, at: [0, yU + 2.3, Z(0.755)], train: 180 }, { kind: 'gun', part: 'mount3', type: G, at: [0, null, Z(0.875)], train: 180 });
  parts.push({ kind: 'box', at: [1.6, null, Z(0.965)], size: [1.0, 1.1, 4.2], mirror: true, lod: 0 });       // depth-charge racks
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.265) - 0.5] }, { kind: 'rail', deckEdge: [Z(0.265) + 0.5, Z(0.992)] }, { kind: 'groundTackle', z: Z(0.045), capstanZ: Z(0.08), lockerZ: Z(0.095) }, { kind: 'bitts', zs: [Z(0.07), Z(0.3), Z(0.72), Z(0.95)], inset: 0.6 });
  parts.push(ijnEnsign([0, null, Z(0.994)], 3.8, [2.2, 1.45]));
  return fin(spec, parts, { class: cls, type: 'DD' });
}

// ---------------------------------------------------------------------------------------------------------
// fleet submarines: Type B1 (I-19, I-21, I-23: hangar + catapult forward) and Type C1 (I-16 ... I-24: a Type A midget clamped aft)
// ---------------------------------------------------------------------------------------------------------
function ijnSub(cls) {
  const b1 = cls === 'sub_b1', L = b1 ? 108.7 : 109.3, beam = b1 ? 9.3 : 9.1, Z = Zf(L), FB = [[0, 3.9], [0.12, 2.9], [0.55, 2.5], [0.85, 2.0], [1, 1.3]], deckAt = mkDeck(FB);
  const spec = {
    name: cls, key: 'ijn_' + cls, palette: 'ijn_kure', paint: SUB_PAINT, paintBreak: 1e9,
    hull: { length: L, beam, draught: 5.2, freeboard: FB, bow: { type: 'raked', overhang: 2.4, forefoot: 4 }, stern: { type: 'cruiser', overhang: 1.2, cutaway: 16 },
      entrance: 0.36, entranceN: 1.9, run: 0.46, runM: 1.7, deckEntrance: 0.3, deckEntranceN: 1.9, deckRun: 0.44, deckRunM: 1.8, bilge: 2.1, bilgeEnds: 2, flare: 0.75, tumblehome: 1.5, shafts: 2, propDia: 2.2, deck: 'steel', boot: { lo: -0.25, hi: 0.25 }, waterway: 0 },
  };
  const parts = [], zs = Z(b1 ? 0.47 : 0.43), yd = deckAt(b1 ? 0.47 : 0.43);
  parts.push({ kind: 'sub_sail', at: [0, yd, zs], len: b1 ? 11 : 10, w: 1.5, h: 4.6, scopes: 2 });
  parts.push({ kind: 'gun', type: '25mm_twin', at: [0, yd + 2.85, zs + (b1 ? 4 : 3.6)], train: 180 });
  if (b1) {
    parts.push({ kind: 'cigar', at: [0, yd + 1.25, zs - 10.5], len: 12, r: 1.55, nose: 0.3, tail: 0.02 });        // aircraft hangar faired into the tower
    parts.push({ kind: 'custom', lod: 1, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); b.box(-0.55, 0.55, deckAt(0.2), deckAt(0.2) + 0.28, Z(0.07), zs - 16, { skip: 'ny' }); } });   // catapult track
    parts.push({ kind: 'gun', type: '14cm', at: [0, null, Z(0.63)], train: 180 });
  } else {
    parts.push({ kind: 'gun', type: '14cm', at: [0, null, Z(0.33)], train: 0 });
    const zm = Z(0.74), ym = deckAt(0.74) + 1.15;
    parts.push({ kind: 'cigar', part: 'midget', at: [0, ym, zm], len: 23.9, r: 0.925, nose: 0.16, tail: 0.42, color: 0x232527 });
    parts.push({ kind: 'sub_sail', part: 'midget', at: [0, ym + 0.8, zm - 1.5], len: 2.6, w: 0.4, h: 1.25, scopes: 1, scopeH: 1.4, color: 0x232527 });
    parts.push({ kind: 'custom', part: 'midget', lod: 1, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); for (const f of [-6, 0, 6]) b.box(-1.1, 1.1, deckAt(0.74), ym - 0.5, zm + f - 0.25, zm + f + 0.25, { skip: '' }); } });   // cradles
  }
  parts.push({ kind: 'rail', deckEdge: [Z(0.04), Z(0.9)], inset: 1.2 });
  parts.push(ijnEnsign([0, yd + 2.85, zs + (b1 ? 5.2 : 4.8)], 3, [1.6, 1.05]));
  return fin(spec, parts, { class: cls, type: 'SS' });
}

/** Type A (Ko-hyoteki) midget submarine: 23.9 m, two men, two torpedoes.  Modelled surfaced / awash. */
function midget() {
  const L = 23.9, Z = Zf(L);
  const spec = {
    name: 'midget_a', key: 'ijn_midget_a', palette: 'ijn_kure', paint: { ...SUB_PAINT, hull: 0x232527, upper: 0x232527, boot: 0x232527, antifoul: 0x232527 }, paintBreak: 1e9,
    hull: { length: L, beam: 1.85, tumblehome: 0.45, draught: 1.3, freeboard: [[0, 0.02], [0.3, 0.2], [0.6, 0.2], [0.8, 0.02], [1, 0.01]], bow: { type: 'straight', overhang: 0.1, forefoot: 0.8 }, stern: { type: 'cruiser', overhang: 0.2, cutaway: 5 },
      entrance: 0.3, entranceN: 1.8, run: 0.5, deckEntrance: 0.3, deckEntranceN: 1.8, deckRun: 0.5, bilge: 2, bilgeEnds: 2, flare: 1, shafts: 1, propDia: 0.8, deck: 'steel', boot: { lo: -0.1, hi: 0.1 }, waterway: 0 },
  };
  const parts = [
    { kind: 'cigar', at: [0, -0.5, 0], len: L, r: 0.925, nose: 0.16, tail: 0.42 },
    { kind: 'sub_sail', at: [0, 0.3, Z(0.42)], len: 2.6, w: 0.4, h: 1.3, scopes: 1, scopeH: 1.5 },
    { kind: 'custom', lod: 0, build: ({ b, pal }) => { b.mat('steel'); b.color(pal.hull); b.tube([0, 0.35, Z(0.02)], [0, 0.42, Z(0.4)], 0.025, 0.025, 3); b.tube([0, 1.55, Z(0.46)], [0, 0.3, Z(0.9)], 0.02, 0.02, 3); } },   // net-cutter wire, jumping wire
  ];
  return fin(spec, parts, { class: 'midget_a', type: 'SSm' });
}

/** requisitioned Kawasaki-type fast merchant tanker (Kyokuto Maru and her six consorts), deep-laden. */
function tanker(L = 160, beam = 20, key = 'ijn_tanker') {
  const spec = merchantSpec({
    name: key, key, palette: 'ijn_kure', paint: { deckSteel: 0x4a4d4f }, paintBreak: 1e9, flag: 'ijn',
    L, beam, draught: L * 0.055, well: 3.0, sheerF: 2.2, sheerA: 0.6, fc: [0.115, 2.5], poop: [0.77, 2.5], bow: 'raked', stern: 'cruiser',
    houses: [{ f0: 0.42, f1: 0.505, w: 0.66, n: 3, step: [0.004, 0.008, 0.9], windows: 'top' }, { f0: 0.79, f1: 0.95, w: 0.72, n: 2, step: [0.01, 0.02, 1.2], windows: false, back: 'round', rb: 4 }],
    funnels: [{ f: 0.865, h: 9.5, rx: 1.9, rz: 2.6, y0: 3.0 + 2.5 + 5, rake: 4, cap: { h: 1.6, grow: 0.05 } }],
    masts: [{ f: 0.15, h: 21, booms: [180], boomLen: 13 }, { f: 0.62, h: 19, booms: [0, 180], boomLen: 12 }],
    posts: [{ f: 0.29, x: 0.42, h: 9 }, { f: 0.73, x: 0.42, h: 9, boomDir: -1 }],
    boats: [{ type: 'cutter9m', f: 0.47, x: 4.3, y: 3.0 + 5 }, { type: 'cutter9m', f: 0.47, x: -4.3, y: 3.0 + 5 }, { type: 'cutter9m', f: 0.9, x: 4.6, y: 8.2 }, { type: 'cutter9m', f: 0.9, x: -4.6, y: 8.2 }],
    extra: (Z, deckAt) => [
      { kind: 'catwalk', z0: Z(0.115), z1: Z(0.42), y: 3.0 + 2.5 }, { kind: 'catwalk', z0: Z(0.505), z1: Z(0.77), y: 3.0 + 2.5 },
      { kind: 'gun', type: '8cm_aa', at: [0, null, Z(0.05)], train: 0 }, { kind: 'gun', type: '8cm_aa', at: [0, null, Z(0.975)], train: 180 },
      { kind: 'deckItems', hatches: [[4, Z(0.2), 2.2], [4, Z(0.27), 2.2], [4, Z(0.36), 2.2], [4, Z(0.56), 2.2], [4, Z(0.66), 2.2]] },
    ],
  });
  spec.info = { side: 'jp', class: key, type: 'AO' };
  return spec;
}

// ---------------------------------------------------------------------------------------------------------
// catalogue
// ---------------------------------------------------------------------------------------------------------
const CLASS_BUILDERS = {
  akagi: () => carrier('akagi'), kaga: () => carrier('kaga'), soryu: () => carrier('soryu'), hiryu: () => carrier('hiryu'), shokaku: () => carrier('shokaku'), zuikaku: () => carrier('zuikaku'),
  kongo_hiei: () => kongo('hiei'), kongo_kirishima: () => kongo('kirishima'), tone: () => tone('tone'), nagara: () => nagara('abukuma'),
  kagero: () => ijnDestroyer('kagero'), asashio: () => ijnDestroyer('asashio'), sub_b1: () => ijnSub('sub_b1'), sub_c1: () => ijnSub('sub_c1'), midget_a: midget, ijn_tanker: () => tanker(), ijn_oiler_shiriya: () => tanker(138.7, 17.7, 'ijn_oiler_shiriya'),
};
export const IJN_CLASSES = Object.keys(CLASS_BUILDERS);
const S = (classId, type, name, extra = {}) => ({ classId, options: { side: 'jp', type, name, ...extra } });
/** ship id -> { classId, options: { side, type, name, hull?, heroLod?, standIn? } } */
export const SHIPS = {
  akagi: S('akagi', 'CV', 'Akagi'), kaga: S('kaga', 'CV', 'Kaga'), soryu: S('soryu', 'CV', 'Soryu'), hiryu: S('hiryu', 'CV', 'Hiryu'), shokaku: S('shokaku', 'CV', 'Shokaku'), zuikaku: S('zuikaku', 'CV', 'Zuikaku'),
  hiei: S('kongo_hiei', 'BB', 'Hiei'), kirishima: S('kongo_kirishima', 'BB', 'Kirishima'), tone: S('tone', 'CA', 'Tone'), chikuma: S('tone', 'CA', 'Chikuma'), abukuma: S('nagara', 'CL', 'Abukuma'),
  tanikaze: S('kagero', 'DD', 'Tanikaze'), urakaze: S('kagero', 'DD', 'Urakaze'), isokaze: S('kagero', 'DD', 'Isokaze'), hamakaze: S('kagero', 'DD', 'Hamakaze'), kagero: S('kagero', 'DD', 'Kagero'),
  shiranuhi: S('kagero', 'DD', 'Shiranuhi'), akigumo: S('kagero', 'DD', 'Akigumo'), kasumi: S('asashio', 'DD', 'Kasumi'), arare: S('asashio', 'DD', 'Arare'),
  ushio: S('asashio', 'DD', 'Ushio', { standIn: 'Fubuki class shown as Asashio class' }), sazanami: S('asashio', 'DD', 'Sazanami', { standIn: 'Fubuki class shown as Asashio class' }),
  i19: S('sub_b1', 'SS', 'I-19'), i21: S('sub_b1', 'SS', 'I-21'), i23: S('sub_b1', 'SS', 'I-23'),
  i16: S('sub_c1', 'SS', 'I-16'), i18: S('sub_c1', 'SS', 'I-18'), i20: S('sub_c1', 'SS', 'I-20'), i22: S('sub_c1', 'SS', 'I-22'), i24: S('sub_c1', 'SS', 'I-24'),
  // r5: midgets heroLod 0 (was 1): they are the hero subject of fs_midget / fs_ward_* / fb_curtiss / fb_ram from 40-350 m, where the
  // mid LOD read as stacked boxes; the hero LOD (body of revolution, sail, net-cutter: 6.9 k tris / 2 calls) is drawn near the camera only
  i16_tou: S('midget_a', 'SSm', 'I-16 tou', { heroLod: 0 }), i18_tou: S('midget_a', 'SSm', 'I-18 tou', { heroLod: 0 }), i20_tou: S('midget_a', 'SSm', 'I-20 tou', { heroLod: 0 }), i22_tou: S('midget_a', 'SSm', 'I-22 tou', { heroLod: 0 }), i24_tou_ha19: S('midget_a', 'SSm', 'I-24 tou (Ha-19)', { heroLod: 0 }),
  kyokuto_maru: S('ijn_tanker', 'AO', 'Kyokuto Maru'), kenyo_maru: S('ijn_tanker', 'AO', 'Kenyo Maru'), kokuyo_maru: S('ijn_tanker', 'AO', 'Kokuyo Maru'), shinkoku_maru: S('ijn_tanker', 'AO', 'Shinkoku Maru'),
  toho_maru: S('ijn_tanker', 'AO', 'Toho Maru'), toei_maru: S('ijn_tanker', 'AO', 'Toei Maru'), nippon_maru: S('ijn_tanker', 'AO', 'Nippon Maru'), shiriya: S('ijn_oiler_shiriya', 'AO', 'Shiriya', { standIn: 'Shiretoko-class naval oiler shown as a scaled merchant tanker' }),
};
SHIPS.shiranui = SHIPS.shiranuhi; SHIPS.i24_tou = SHIPS.i24_tou_ha19;     // aliases (spellings used in briefs)
export const IJN_SHIPS = Object.keys(SHIPS);
const _specs = new Map();
/** kit spec for a ship id or a class id (cached; sister ships share one spec and therefore all geometry). */
export function ijnSpec(id) {
  const cid = SHIPS[id] ? SHIPS[id].classId : id;
  let s = _specs.get(cid);
  if (!s) { const f = CLASS_BUILDERS[cid]; if (!f) throw new Error(`unknown IJN ship or class ${id}`); s = f(); _specs.set(cid, s); }
  return s;
}
export { IJN_SHIPS as ids, ijnSpec as spec, IJN_CLASSES as classes };
