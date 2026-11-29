// United States battleships as they looked on 7 December 1941, built with the ship kit.
//
//   import { US_BATTLESHIPS, usBattleshipSpec } from './classes/us_battleships.js';
//   const ship = buildShip(usBattleshipSpec('arizona'));
//
// Ids: nevada, oklahoma, pennsylvania, arizona, tennessee, california, maryland, west_virginia, utah.
// Positions along the hull are given as a fraction of the overall length from the stem (Z(f)); heights are metres above
// the waterline.  Sources: general-arrangement memory of the Booklets of General Plans / 1941 photographs; see README
// "Reconstruction notes" for everything that is an estimate.
import { plan, FT } from '../kit_geom.js';
import { PAINT } from '../palette.js';

// =========================================================================================================
// HISTORICALLY SENSITIVE CONSTANTS (dimensions, fits, paint) - correct them here.
// =========================================================================================================
export const BB_DATA = {
  // length overall, moulded beam (without blisters), blister width per side, mean draught as moored (all metres)
  nevada:        { hull: 'BB-36', cls: 'nevada', L: 583 * FT, beam: 29.03, blister: 1.93, draught: 9.0 },
  oklahoma:      { hull: 'BB-37', cls: 'nevada', L: 583 * FT, beam: 29.03, blister: 1.93, draught: 9.0 },
  pennsylvania:  { hull: 'BB-38', cls: 'pennsylvania', L: 608 * FT, beam: 29.6, blister: 1.4, draught: 9.1 },
  arizona:       { hull: 'BB-39', cls: 'pennsylvania', L: 608 * FT, beam: 29.6, blister: 1.4, draught: 9.1 },
  tennessee:     { hull: 'BB-43', cls: 'tennessee', L: 624 * FT, beam: 29.7, blister: 0, draught: 9.3 },
  california:    { hull: 'BB-44', cls: 'tennessee', L: 624 * FT, beam: 29.7, blister: 0, draught: 9.3 },
  maryland:      { hull: 'BB-46', cls: 'colorado', L: 624 * FT, beam: 29.7, blister: 1.6, draught: 9.3 },   // blistered 1941 (see notes)
  west_virginia: { hull: 'BB-48', cls: 'colorado', L: 624 * FT, beam: 29.7, blister: 0, draught: 9.4 },
  utah:          { hull: 'AG-16', cls: 'utah', L: 521.5 * FT, beam: 26.9, blister: 2.7, draught: 8.6 },
};
// paint: Measure 1 (5-D, 5-L tops) for all; Arizona and West Virginia default to 5-S per research/environment.json (low confidence)
export const BB_PAINT = {
  arizona: { palette: 'us_ms1_5s', turretTop: PAINT.TOP_RED },
  west_virginia: { palette: 'us_ms1_5s', turretTop: PAINT.TOP_WV },
  nevada: { palette: 'us_ms1', turretTop: PAINT.TOP_RED },
  oklahoma: { palette: 'us_ms1', turretTop: PAINT.TOP_RED },
  pennsylvania: { palette: 'us_ms1', turretTop: PAINT.TOP_WHITE },
  tennessee: { palette: 'us_ms1', turretTop: PAINT.TOP_WHITE },
  california: { palette: 'us_ms1', turretTop: PAINT.TOP_WHITE },
  maryland: { palette: 'us_ms1', turretTop: PAINT.TOP_DARK },
  utah: { palette: 'us_ms1', turretTop: PAINT.DECK_GRAY_20 },
};
// sides on which boat booms (with boats lying at them) and accommodation ladders are rigged: +1 starboard, -1 port.
// Battleship Row lay bows south-west, starboard side to Ford Island: the inboard ships (Maryland, Tennessee, Arizona) had a
// quay to starboard and a ship to port, the outboard ships and the single ships a clear port side; Pennsylvania was in dock.
export const BB_SIDES = { nevada: [-1], oklahoma: [-1], arizona: [], pennsylvania: [], tennessee: [], california: [-1], maryland: [], west_virginia: [-1], utah: [-1] };
// forecastle awnings (research/us_ships.md: "awnings were rigged on quarterdecks and forecastles"): fractions of the length
export const BB_AWNING_FWD = [0.04, 0.128];
// range clocks still carried on the cage masts in December 1941 (low confidence per ship: see README reconstruction notes)
export const BB_RANGE_CLOCKS = { tennessee: true, california: true, maryland: true, west_virginia: true };
// light AA carried in December 1941 (3in/50 stop-gaps or 1.1in quads; Arizona had neither)
export const BB_LIGHT_AA = { arizona: null, pennsylvania: '3in50', nevada: '3in50', oklahoma: '3in50', tennessee: '3in50', california: '3in50', west_virginia: '3in50', maryland: '1.1in' };
// CXAM-type air-search radar aboard on 7 December
export const BB_RADAR = { california: 'cxam', west_virginia: 'cxam', pennsylvania: 'cxam' };
// main battery gunhouses: w, l, h (m), barrel length outside the face (m)
const TURRET = {
  '14in45x3': { guns: 3, caliber: 14, size: { w: 8.9, l: 12.8, h: 2.9 }, barrelOut: 11.4, spacing: 1.8, br: 4.5 },
  '14in45x2': { guns: 2, caliber: 14, size: { w: 7.7, l: 12.2, h: 2.85 }, barrelOut: 11.4, spacing: 2.3, br: 4.0 },
  '14in50x3': { guns: 3, caliber: 14, size: { w: 9.0, l: 13.2, h: 2.95 }, barrelOut: 13.2, spacing: 1.85, br: 4.6 },
  '16in45x2': { guns: 2, caliber: 16, size: { w: 8.5, l: 13.0, h: 3.0 }, barrelOut: 13.6, spacing: 2.75, br: 4.6 },
};
// =========================================================================================================

/** a range clock: a shallow drum with a white dial on the face.  at = centre of the face, dir = -1 facing the bow, +1 facing aft */
const rangeClock = (at, dir, r = 1.3) => ({ b, lod, pal }) => {
  if (lod === 2) return;
  b.mat('steel'); b.color(pal.upper);
  b.tube([at[0], at[1], at[2] - dir * 0.32], at, r, r, lod === 0 ? 16 : 8, true);
  b.decal('clock', at, [0, 0, dir], r * 1.96, r * 1.96, { lift: 0.03, color: 0xffffff });
  if (lod === 0) for (const sx of [-1, 1]) b.tube([at[0] + sx * r * 0.7, at[1] - r * 0.6, at[2] - dir * 0.2], [at[0] + sx * r * 0.5, at[1] - r * 1.5, at[2] - dir * 0.75], 0.07, 0.07, 4);
};

const TOP3 = (w, o = {}) => ({ levels: [{ w: w * 0.92, d: w * 0.92, h: 2.25, floor: 0.45 }, { w, d: w, h: 2.3, floor: 0.35 }, { w: w * 0.86, d: w * 0.86, h: 2.2, floor: 0.3 }], roofRail: true, ...o });

/** pieces shared by every battleship: rails, ground tackle, bitts, staffs + flags, awning, accommodation ladders, boat booms. */
function deckOutfit(Z, L, o) {
  const out = [
    { kind: 'rail', deckEdge: [Z(0.012), Z(o.breakAt) - 0.6] },
    { kind: 'rail', deckEdge: [Z(o.breakAt) + 0.6, Z(0.992)] },
    { kind: 'groundTackle', z: Z(0.035), sides: o.anchors || [1, -1], capstanZ: Z(0.105), lockerZ: Z(0.125) },
    { kind: 'bitts', zs: [Z(0.06), Z(0.16), Z(0.3), Z(0.5), Z(0.72), Z(0.86), Z(0.95)] },
    { kind: 'flagstaff', at: [0, null, Z(0.004) + 0.8], height: 4.6, flag: 'jack48', size: [1.9, 1.35], flagPart: 'jack', light: true },
    { kind: 'flagstaff', at: [0, null, Z(0.994)], height: 6.4, rake: 12, flag: 'us48', size: [3.4, 1.8], flagPart: 'ensign', light: true },
    // accommodation ladders and boat booms only on the sides that were clear on 7 December (BB_SIDES): nothing is rigged
    // into a ship moored alongside, onto a mooring quay or over the floor of the dry dock
    ...(o.sides || [1, -1]).map((sd) => ({ kind: 'accomLadder', side: sd, z: Z(o.ladderAt ?? 0.7), len: 8.5 })),
    ...(o.sides || [1, -1]).map((sd) => ({ kind: 'boom', side: sd, z: Z(0.34), len: 12, boats: true })),
    { kind: 'vents', type: 'mushroom', at: [[3.2, null, Z(0.07), 0.9, 0.3], [5.5, null, Z(0.15), 1.0, 0.32], [4.5, null, Z(0.9), 0.9, 0.3], [7.5, null, Z(0.82), 1.0, 0.32]] },
    // breakwater on the forecastle
    { kind: 'custom', build: ({ b, lod, pal, hull }) => { if (lod === 2) return; const z = Z(0.145), e = hull.deckEdge(z) - 1.2, y = hull.deckY(z); b.mat('steel'); b.color(pal.hull); for (const s of [-1, 1]) { const a = [0, y, z - 3.2], c = [s * e, y, z + 1.5]; const at = [a[0], y + 1.0, a[2]], ct = [c[0], y + 0.7, c[2]]; if (s > 0) { b.quad(a, c, ct, at); b.quad(c, a, at, ct); } else { b.quad(c, a, at, ct); b.quad(a, c, ct, at); } } } },
  ];
  out.push({ kind: 'deckItems', hatches: [[0, Z(0.075), 1.6], [4.2, Z(0.18), 1.4], [5.5, Z(0.255), 1.4], [6.5, Z(0.3), 1.4], [5.2, Z(0.84), 1.4], [0, Z(0.895), 1.6], [6.0, Z(0.775), 1.4]],
    lockers: [[7.6, Z(0.235), 1.8, 0.9, 0.8], [8.4, Z(0.31), 1.8, 0.9, 0.8], [7.8, Z(0.74), 1.8, 0.9, 0.8], [3.5, Z(0.955), 1.6, 0.8, 0.8]] });
  if (o.awning) out.push({ kind: 'awning', part: 'awnings', z0: Z(o.awning[0]), z1: Z(o.awning[1]), height: 2.05, ridge: 0.3 });
  if (o.awningFwd) out.push({ kind: 'awning', part: 'awnings', z0: Z(o.awningFwd[0]), z1: Z(o.awningFwd[1]), height: 2.3, ridge: 0.3, inset: 0.9 });
  return out;
}

/** dressing of the bridge structure: signal searchlights, flag bags, ladders between levels (hero LOD only). */
function bridgeDetail(Z, o) {
  const { zA, zB, w, y2, y3, y4, part } = o, P = part ? { part } : {};
  return [
    { kind: 'searchlight', ...P, at: [w + 0.2, y3, zB - 1.2], yaw: 90, size: 0.6 }, { kind: 'searchlight', ...P, at: [-w - 0.2, y3, zB - 1.2], yaw: -90, size: 0.6 },
    { kind: 'searchlight', ...P, at: [w - 0.6, y4, zA + 3.2], yaw: 60, size: 0.6 }, { kind: 'searchlight', ...P, at: [-w + 0.6, y4, zA + 3.2], yaw: -60, size: 0.6 },
    { kind: 'box', ...P, at: [w - 0.9, y3, zB - 3.4], size: [1.3, 1.0, 2.2], color: 0xb9b4a6, lod: 0 }, { kind: 'box', ...P, at: [-w + 0.9, y3, zB - 3.4], size: [1.3, 1.0, 2.2], color: 0xb9b4a6, lod: 0 },   // flag bags (canvas covered)
    { kind: 'ladder', ...P, from: [w * 0.82, y2 - 2.45, zB + 0.02], to: [w * 0.82, y2, zB + 0.02], n: [0, 1] }, { kind: 'ladder', ...P, from: [-w * 0.82, y2 - 2.45, zB + 0.02], to: [-w * 0.82, y2, zB + 0.02], n: [0, 1] },
    { kind: 'ladder', ...P, from: [w * 0.6, y2, zB - 0.5], to: [w * 0.6, y3, zB - 0.5], n: [0, 1] }, { kind: 'ladder', ...P, from: [0, y3, zB - 1.2], to: [0, y4, zB - 1.2], n: [0, 1] },
  ];
}

/** four main turrets on their barbettes.  cfg: [type1..4], zs fractions, heights of the turret bases above the local deck */
function mainBattery(Z, types, fz, lift, opt = {}) {
  return types.map((t, i) => {
    const T = TURRET[t];
    return { kind: 'turret', part: 'turret' + (i + 1), at: [0, null, Z(fz[i])], _lift: lift[i], train: i < 2 ? 0 : 180, guns: T.guns, caliber: T.caliber, size: T.size, barrelOut: T.barrelOut, spacing: T.spacing, barbette: { r: T.br }, rangefinder: opt.rf ? opt.rf[i] : (i === 1 || i === 2), elev: 1.5 };
  });
}
// turret `at` y is deck + lift: resolved in finish()

/** the fantail: catapult + Kingfisher, stern aircraft crane; and the catapult on turret III. */
function aviation(Z, o) {
  return [
    { kind: 'catapult', part: 'catapult_stern', at: [0, null, Z(o.catAt ?? 0.925)], length: 20.7, train: o.catTrain ?? 180, height: 2.0, plane: 'os2u', planeAt: 0.42 },
    { kind: 'crane', type: 'aircraft', part: 'crane_stern', at: [0, null, Z(0.985)], post: 6.2, jib: 9.5, jibAngle: 28, jibFrom: 5.6, depth: 1.1, train: 0 },
  ];
}

function finish(id, d, spec, parts) {
  const pp = BB_PAINT[id];
  spec.name = id; spec.key = 'bb_' + id; spec.palette = pp.palette; spec.paint = { turretTop: pp.turretTop, ...(spec.paint || {}) };
  spec.info = { hull: d.hull, class: d.cls, type: 'BB' };
  spec.parts = parts.filter(Boolean);
  return spec;
}

// ---------------------------------------------------------------------------------------------------------
// Pennsylvania class: Pennsylvania (BB-38), Arizona (BB-39)
// ---------------------------------------------------------------------------------------------------------
function pennsylvaniaClass(id) {
  const d = BB_DATA[id], L = d.L, Z = (f) => (f - 0.5) * L, az = id === 'arizona';
  const FB = [[0, 8.3], [0.12, 7.75], [0.4, 7.3], [1, 7.35]], BRK = 0.637, DROP = 2.45;
  const yF = 7.3, yQ = yF - DROP + 0.05;          // forecastle deck amidships, quarterdeck
  const y01 = yF + 2.5, y02 = y01 + 2.45, y03 = y02 + 2.4, y04 = y03 + 2.4;
  const hb = d.beam / 2;
  const spec = {
    hull: {
      length: L, beam: d.beam, draught: d.draught, freeboard: FB, break: { t: BRK, drop: DROP },
      bow: { type: 'straight', overhang: 1.0, forefoot: 5.5 }, stern: { type: 'cruiser', overhang: 3.2, cutaway: 16 },
      entrance: 0.31, entranceN: 2.0, run: 0.3, deckEntrance: 0.25, deckEntranceN: 2.9, deckRun: 0.2,
      bulge: { t0: 0.2, t1: 0.8, width: d.blister, top: 0.95 }, bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.9 }, shafts: 4, propDia: 3.7,
      steelFwd: 0.02,
      portholes: [{ below: 1.35, z0: Z(0.05), z1: Z(0.6), spacing: 3.3, skip: [[Z(0.33), Z(0.36)]] }, { below: 1.3, z0: Z(0.66), z1: Z(0.96), spacing: 3.3 }, { below: 3.9, z0: Z(0.07), z1: Z(0.24), spacing: 3.6, lit: 0.15 }],
    },
    regions: { bowSection: { zMax: Z(0.345), pivot: [0, 0, Z(0.345)] } },
  };
  const parts = [];
  // ---- main battery
  const tb = mainBattery(Z, ['14in45x3', '14in45x3', '14in45x3', '14in45x3'], [0.213, 0.283, 0.693, 0.765], [1.55, 4.75, 4.85, 1.5]);
  tb[0].at[1] = yF + 0.35 + 1.55; tb[1].at[1] = yF + 4.75; tb[2].at[1] = yQ + 4.85; tb[3].at[1] = yQ + 1.5;
  parts.push(...tb);
  parts.push({ kind: 'catapult', part: 'catapult3', at: [0, tb[2].at[1] + 2.9, Z(0.693) + 1.2], length: 18.9, train: 180, height: 1.5, plane: 'os2u', planeAt: 0.45 });
  // ---- casemate deckhouse (01 level = boat deck on top) with the 5in/51 battery
  const dkO = [[0, Z(0.318)], [hb * 0.42, Z(0.326)], [hb * 0.7, Z(0.352)], [hb * 0.83, Z(0.40)], [hb * 0.84, Z(0.56)], [hb * 0.7, Z(0.605)], [hb * 0.42, Z(0.625)], [0, Z(0.628)]];
  const dkOut = dkO.concat(dkO.slice(1, -1).reverse().map((p) => [-p[0], p[1]]));
  parts.push({ kind: 'deckhouse', outline: dkOut, y0: yF, y1: y01, top: 'wood', portholes: [{ y: 1.55, spacing: 3.4, faces: 'aft' }], doors: 2, doorFaces: 'aft' });
  const cmZ = [0.345, 0.385, 0.435, 0.5, 0.565], cmF = [52, 78, 90, 90, 118];
  cmZ.forEach((f, i) => {
    const z = Z(f); let x = 0; for (let k = 0; k < dkO.length - 1; k++) { const a = dkO[k], c = dkO[k + 1]; if (z >= a[1] && z <= c[1]) x = a[0] + (c[0] - a[0]) * (z - a[1]) / (c[1] - a[1]); }
    parts.push({ kind: 'casemate', type: '5in51', at: [x, yF + 1.15, z], facing: cmF[i], train: i === 0 ? -20 : i === 4 ? 15 : 0 });
  });
  parts.push({ kind: 'gun', type: '5in51', at: [hb * 0.52, y01, Z(0.338)], train: 45, mirror: true });
  // ---- 5in/25 AA battery on the boat deck, splinter shields
  for (const f of [0.405, 0.445, 0.515, 0.555]) parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.66, y01, Z(f)], train: 90, mirror: true, tub: az ? { r: 2.25, h: 1.15 } : null });
  if (BB_LIGHT_AA[id]) for (const f of [0.365, 0.6]) parts.push({ kind: 'gun', type: BB_LIGHT_AA[id], at: [hb * 0.5, y01, Z(f)], train: f < 0.5 ? 60 : 120, mirror: true });
  // ---- conning tower, bridge
  parts.push({ kind: 'cyl', at: [0, y01, Z(0.337)], rx: 2.6, rz: 3.1, h: az ? 5.0 : 7.4, slits: 5, color: undefined });
  if (!az) parts.push({ kind: 'deckhouse', shape: { z0: Z(0.326), z1: Z(0.352), w: 3.6, front: 'round', rf: 3.4 }, y0: y01 + 7.4, h: 2.3, windows: [{ y: 1.1, h: 0.75 }], rail: false }); // Pennsylvania's two-level flag conning tower
  parts.push({ kind: 'deckhouse', part: 'bridge', pivot: [0, y01, Z(0.372)], shape: { z0: Z(0.35), z1: Z(0.398), w: 5.4, front: 'bevel', rf: 2.2 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.8 }], doors: 1 });
  parts.push({ kind: 'deckhouse', part: 'bridge', pivot: [0, y01, Z(0.372)], shape: { z0: Z(0.352), z1: Z(0.392), w: 4.6, front: 'bevel', rf: 2.0 }, y0: y02, y1: y03, portholes: [{ y: 1.5, spacing: 2.6 }], rail: false });
  parts.push({ kind: 'platform', part: 'bridge', shape: { z0: Z(0.345), z1: Z(0.396), w: 6.6, front: 'bevel', rf: 2.6 }, y: y03, rail: 'dodger' });                       // signal bridge
  parts.push({ kind: 'deckhouse', part: 'bridge', pivot: [0, y01, Z(0.372)], shape: { z0: Z(0.353), z1: Z(0.381), w: 3.9, front: 'round', rf: 3.2 }, y0: y03, y1: y04, windows: [{ y: 1.15, h: 0.8, faces: 'front,sides' }], rail: false }); // pilot house
  parts.push({ kind: 'platform', part: 'bridge', shape: { z0: Z(0.349), z1: Z(0.39), w: 6.0, front: 'round', rf: 4 }, y: y04, rail: 'dodger' });                           // navigating bridge roof / flag bridge
  parts.push({ kind: 'director', part: 'bridge', type: 'rangefinder', at: [0, y04, Z(0.358)], span: 6.1 });
  parts.push({ kind: 'director', part: 'bridge', type: 'mk19', at: [4.3, y04, Z(0.382)], yaw: 20 }, { kind: 'director', part: 'bridge', type: 'mk19', at: [-4.3, y04, Z(0.382)], yaw: -20 });
  parts.push(...bridgeDetail(Z, { zA: Z(0.345), zB: Z(0.396), w: 5.4, y2: y02, y3: y03, y4: y04, part: 'bridge' }));
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y04 + 1.6, Z(0.365)] });
  // ---- tripod foremast with its three-level top
  const fmZ = Z(0.372), topY = 30.2;
  parts.push({
    kind: 'mast_tripod', part: 'foremast', at: [0, y01, fmZ], pivot: [0, y01, fmZ], height: topY - y01, legR: 0.78, strutR: 0.5, spread: [5.0, 7.6],
    top: TOP3(6.4, { birdbath: false }), topmast: { h: 7.5, r: 0.16, z: 0.8 }, yards: [{ y: 2.2, span: 9.5 }], halyardTo: [5.6, y03 + 1, Z(0.39)],
    platforms: [{ y: y04 + 4.6, shape: { z0: fmZ - 2.4, z1: fmZ + 5.2, w: 3.4, front: 'round', rf: 2.6 }, lights: az ? [] : [[2.4, fmZ + 3.6, 110], [-2.4, fmZ + 3.6, -110]] }],
    stays: [[0, yF + 0.2, Z(0.03)]],
  });
  if (BB_RADAR[id]) parts.push({ kind: 'radar', part: 'foremast', type: 'cxam', at: [0, topY + 6.75, fmZ], yaw: 20 });
  // ---- funnel
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.478)], height: 16.6, rx: 2.35, rz: 3.0, rx1: 2.2, rz1: 2.85, casing: { h: 2.6, grow: 0.9 }, pipes: [[0, -3.15, 0.16, 0.3], [0.7, 3.1, 0.13, 0.6], [-0.7, 3.1, 0.13, 0.6]], platform: { y: y01 + 9.6, grow: 1.9 } });
  for (const [sx, sz, yaw] of [[1, -1, 50], [-1, -1, -50], [1, 1, 130], [-1, 1, -130]]) parts.push({ kind: 'searchlight', at: [sx * 3.25, y01 + 9.6, Z(0.478) + sz * 3.0], yaw });
  // ---- after superstructure, tripod mainmast
  const mmZ = Z(0.588), mTop = 28.6;
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.562), z1: Z(0.618), w: 4.6, back: 'bevel', rb: 1.8 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.7 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.57), z1: Z(0.608), w: 3.6, back: 'bevel', rb: 1.4 }, y0: y02, y1: y03, windows: [{ y: 1.1, h: 0.75, faces: 'aft,sides' }], rail: true });
  parts.push({
    kind: 'mast_tripod', part: 'mainmast', at: [0, y01, mmZ], pivot: [0, y01, mmZ], height: mTop - y01, legR: 0.74, strutR: 0.48, spread: [4.8, -7.2],
    top: TOP3(6.1, { birdbath: az ? 1.6 : false, rangefinder: az ? 0 : 0 }), topmast: { h: 8.5, r: 0.16, z: -0.6 }, yards: [{ y: 2.6, span: 8.5 }, { y: 5.6, span: 5 }],
    platforms: [{ y: y03 + 3.8, shape: { z0: mmZ - 5.0, z1: mmZ + 2.6, w: 3.6, back: 'round', rb: 2.6 }, lights: [[2.5, mmZ - 3.4, 60], [-2.5, mmZ - 3.4, -60]] }],
    stays: [[0, yQ + 0.2, Z(0.99)]],
  });
  parts.push({ kind: 'gun', type: '.50', at: [1.0, mTop + 6.75 + 0.6, mmZ], train: 90, mirror: true, lod: 0 });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, topY + 6.75 + 6.6, fmZ + 0.8], [0, mTop + 6.75 + 7.6, mmZ - 0.6], 1.2]] });     // radio aerials
  // ---- boat cranes abreast the mainmast, boats on the boat deck
  for (const s of [1, -1]) parts.push({ kind: 'crane', type: 'boat', part: 'crane_' + (s > 0 ? 'stbd' : 'port'), at: [s * hb * 0.6, y01, Z(0.545)], post: 13.5, postR: 0.52, jib: 15.5, jibAngle: 58, jibFrom: 1.4, train: s * 168, depth: 1.25, house: [2.2, 1.6, 2.2] });
  parts.push({ kind: 'boat', type: 'launch50', at: [3.4, y01, Z(0.527)], yaw: 0 }, { kind: 'boat', type: 'launch50', at: [-3.4, y01, Z(0.527)], yaw: 0 });
  parts.push({ kind: 'boat', type: 'launch40', at: [3.3, y02 + 0.1, Z(0.632) - 2], yaw: 0, y0: 0 }, { kind: 'boat', type: 'motorboat40', at: [-3.3, y02 + 0.1, Z(0.632) - 2], cover: false });
  parts.push({ kind: 'boat', type: 'whaleboat26', at: [hb * 0.55, y01, Z(0.592)], yaw: 0 }, { kind: 'boat', type: 'whaleboat26', at: [-hb * 0.55, y01, Z(0.592)], yaw: 0 });
  parts.push({ kind: 'boat', type: 'motorboat35', at: [hb * 0.3, y01, Z(0.425)], cover: false }, { kind: 'boat', type: 'launch36', at: [-hb * 0.3, y01, Z(0.425)] });
  parts.push({ kind: 'platform', shape: { z0: Z(0.618), z1: Z(0.652), w: 5.6 }, y: y02, rail: true, braces: [[5.2, Z(0.648), 5.2, Z(0.648)], [-5.2, Z(0.648), -5.2, Z(0.648)]], drop: y02 - yQ }); // boat skids aft of the break
  parts.push({ kind: 'vents', type: 'cowl', at: [[5.2, y01, Z(0.46), 2.4, 0.5, 0], [5.2, y01, Z(0.498), 2.4, 0.5, 180], [3.0, y01, Z(0.535), 2.0, 0.42, 180]] });
  // ---- quarterdeck
  parts.push(...aviation(Z, {}));
  parts.push(...deckOutfit(Z, L, { breakAt: BRK, awning: [0.802, 0.868], awningFwd: BB_AWNING_FWD, ladderAt: 0.705, sides: BB_SIDES[id] }));
  spec.variants = {
    // after the forward magazines detonated (08:06): forward decks collapsed, turrets I and II dropped, foremast and bridge toppled forward
    arizona_wreck: {
      parts: {
        bowSection: { position: [0, -3.4, 0], rotation: [-1.6, 0, 0.8] },
        turret1: { position: [0, -6.4, 0.6], rotation: [-3, 0, 2] },
        turret2: { position: [0, -7.6, -0.5], rotation: [4, 0, -1.5] },
        foremast: { position: [0, -4.2, -3.5], rotation: [-41, 0, -3], pivot: [0, y01, fmZ] },
        bridge: { position: [0, -4.2, -3.5], rotation: [-41, 0, -3], pivot: [0, y01, fmZ] },
        funnel1: { position: [0, -0.6, 0], rotation: [-3, 0, 0] },
        awnings: { visible: false }, jack: { visible: false }, aircraft: { visible: false },
      },
      damage: [{ burn: 1, zone: [Z(0.0), Z(0.56)] }, { burn: 0.7, zone: [Z(0.5), Z(0.72)] }],
    },
  };
  return finish(id, d, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Nevada class: Nevada (BB-36), Oklahoma (BB-37)
// ---------------------------------------------------------------------------------------------------------
function nevadaClass(id) {
  const d = BB_DATA[id], L = d.L, Z = (f) => (f - 0.5) * L, ok = id === 'oklahoma';
  const FB = [[0, 8.2], [0.12, 7.6], [0.4, 7.2], [1, 7.25]], BRK = 0.648, DROP = 2.45;
  const yF = 7.2, yQ = yF - DROP + 0.05, y01 = yF + 2.5, y02 = y01 + 2.45, y03 = y02 + 2.4, y04 = y03 + 2.4, y05 = y04 + 2.4;
  const hb = d.beam / 2;
  const spec = {
    hull: {
      length: L, beam: d.beam, draught: d.draught, freeboard: FB, break: { t: BRK, drop: DROP },
      bow: { type: 'straight', overhang: 0.9, forefoot: 5.2 }, stern: { type: 'cruiser', overhang: 3.0, cutaway: 15 },
      entrance: 0.31, entranceN: 2.05, run: 0.3, deckEntrance: 0.25, deckEntranceN: 2.9, deckRun: 0.2,
      bulge: { t0: 0.2, t1: 0.8, width: d.blister, top: 1.0 }, bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.9 }, shafts: 2, propDia: 4.0, steelFwd: 0.02,
      portholes: [{ below: 1.35, z0: Z(0.05), z1: Z(0.62), spacing: 3.3 }, { below: 1.3, z0: Z(0.67), z1: Z(0.96), spacing: 3.3 }, { below: 3.9, z0: Z(0.07), z1: Z(0.22), spacing: 3.6, lit: 0.15 }],
    },
  };
  const parts = [];
  const tb = mainBattery(Z, ['14in45x3', '14in45x2', '14in45x2', '14in45x3'], [0.222, 0.292, 0.705, 0.778], [0, 0, 0, 0]);
  tb[0].at[1] = yF + 1.85; tb[1].at[1] = yF + 4.9; tb[2].at[1] = yQ + 4.95; tb[3].at[1] = yQ + 1.5;
  parts.push(...tb);
  parts.push({ kind: 'catapult', part: 'catapult3', at: [0, tb[2].at[1] + 2.85, Z(0.705) + 1.0], length: 18.9, train: 180, height: 1.5, plane: 'os2u', planeAt: 0.45 });
  // casemate deckhouse: 5in/51 x 6 per side (one pair open on the deck above)
  const dkO = [[0, Z(0.325)], [hb * 0.44, Z(0.333)], [hb * 0.72, Z(0.36)], [hb * 0.83, Z(0.41)], [hb * 0.84, Z(0.575)], [hb * 0.7, Z(0.62)], [hb * 0.42, Z(0.638)], [0, Z(0.64)]];
  const dkOut = dkO.concat(dkO.slice(1, -1).reverse().map((p) => [-p[0], p[1]]));
  parts.push({ kind: 'deckhouse', outline: dkOut, y0: yF, y1: y01, top: 'wood', portholes: [{ y: 1.55, spacing: 3.4, faces: 'aft' }], doors: 2, doorFaces: 'aft' });
  const cmZ = [0.352, 0.395, 0.445, 0.51, 0.58], cmF = [52, 78, 90, 90, 118];
  cmZ.forEach((f, i) => {
    const z = Z(f); let x = 0; for (let k = 0; k < dkO.length - 1; k++) { const a = dkO[k], c = dkO[k + 1]; if (z >= a[1] && z <= c[1]) x = a[0] + (c[0] - a[0]) * (z - a[1]) / (c[1] - a[1]); }
    parts.push({ kind: 'casemate', type: '5in51', at: [x, yF + 1.15, z], facing: cmF[i], train: i === 0 ? -20 : i === 4 ? 15 : 0 });
  });
  parts.push({ kind: 'gun', type: '5in51', at: [hb * 0.5, y01, Z(0.346)], train: 45, mirror: true });
  for (const f of [0.41, 0.45, 0.525, 0.565]) parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.66, y01, Z(f)], train: 90, mirror: true });
  if (BB_LIGHT_AA[id]) for (const f of [0.372, 0.612]) parts.push({ kind: 'gun', type: BB_LIGHT_AA[id], at: [hb * 0.5, y01, Z(f)], train: f < 0.5 ? 60 : 120, mirror: true });
  // conning tower and the tall bridge tower of the 1927-29 modernisation
  parts.push({ kind: 'cyl', at: [0, y01, Z(0.343)], rx: 2.5, rz: 3.0, h: 5.2, slits: 5 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.356), z1: Z(0.405), w: 5.6, front: 'bevel', rf: 2.2 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.8 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.358), z1: Z(0.4), w: 4.9, front: 'bevel', rf: 2.0 }, y0: y02, y1: y03, portholes: [{ y: 1.5, spacing: 2.6 }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.35), z1: Z(0.403), w: 6.9, front: 'bevel', rf: 2.8 }, y: y03, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.358), z1: Z(0.392), w: 4.3, front: 'round', rf: 3.4 }, y0: y03, y1: y04, windows: [{ y: 1.15, h: 0.8, faces: 'front,sides' }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.353), z1: Z(0.397), w: 6.2, front: 'round', rf: 4 }, y: y04, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.36), z1: Z(0.388), w: 3.4, front: 'round', rf: 2.8 }, y0: y04, y1: y05, windows: [{ y: 1.1, h: 0.75, faces: 'front,sides' }], rail: true });
  parts.push({ kind: 'director', type: 'rangefinder', at: [0, y05, Z(0.368)], span: ok ? 4.6 : 6.1 });
  parts.push({ kind: 'director', type: 'mk19', at: [4.4, y04, Z(0.39)], yaw: 20 }, { kind: 'director', type: 'mk19', at: [-4.4, y04, Z(0.39)], yaw: -20 });
  parts.push(...bridgeDetail(Z, { zA: Z(0.35), zB: Z(0.403), w: 5.6, y2: y02, y3: y03, y4: y04 }));
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y04 + 1.6, Z(0.372)] });
  const fmZ = Z(0.381), topY = 31.0;
  parts.push({
    kind: 'mast_tripod', part: 'foremast', at: [0, y01, fmZ], pivot: [0, y01, fmZ], height: topY - y01, legR: 0.8, strutR: 0.52, spread: [5.0, 7.6],
    top: TOP3(ok ? 6.6 : 6.9, {}), topmast: { h: 7.0, r: 0.16, z: 0.8 }, yards: [{ y: 2.2, span: 9.5 }], halyardTo: [5.8, y03 + 1, Z(0.398)],
    platforms: [{ y: y05 + 3.6, shape: { z0: fmZ - 2.4, z1: fmZ + 5.4, w: 3.5, front: 'round', rf: 2.6 }, lights: ok ? [] : [[2.5, fmZ + 3.8, 110], [-2.5, fmZ + 3.8, -110]] }],
    stays: [[0, yF + 0.2, Z(0.03)]],
  });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.487)], height: ok ? 15.6 : 16.2, rx: 2.3, rz: 2.9, rx1: 2.15, rz1: 2.75, casing: { h: 2.6, grow: 0.9 }, pipes: [[0, -3.05, 0.16, 0.3], [0.7, 3.0, 0.13, 0.6], [-0.7, 3.0, 0.13, 0.6]], platform: { y: y01 + 9.4, grow: 1.9 } });
  for (const [sx, sz, yaw] of [[1, -1, 50], [-1, -1, -50], [1, 1, 130], [-1, 1, -130]]) parts.push({ kind: 'searchlight', at: [sx * 3.2, y01 + 9.4, Z(0.487) + sz * 2.95], yaw });
  const mmZ = Z(0.6), mTop = 29.4;
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.572), z1: Z(0.63), w: 4.6, back: 'bevel', rb: 1.8 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.7 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.58), z1: Z(0.62), w: 3.6, back: 'bevel', rb: 1.4 }, y0: y02, y1: y03, windows: [{ y: 1.1, h: 0.75, faces: 'aft,sides' }], rail: true });
  parts.push({
    kind: 'mast_tripod', part: 'mainmast', at: [0, y01, mmZ], pivot: [0, y01, mmZ], height: mTop - y01, legR: 0.76, strutR: 0.5, spread: [4.8, -7.2],
    top: TOP3(ok ? 6.3 : 6.6, { birdbath: ok ? false : 1.5 }), topmast: { h: 8.0, r: 0.16, z: -0.6 }, yards: [{ y: 2.6, span: 8.5 }, { y: 5.4, span: 5 }],
    platforms: [{ y: y03 + 3.8, shape: { z0: mmZ - 5.0, z1: mmZ + 2.6, w: 3.6, back: 'round', rb: 2.6 }, lights: [[2.5, mmZ - 3.4, 60], [-2.5, mmZ - 3.4, -60]] }],
    stays: [[0, yQ + 0.2, Z(0.99)]],
  });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, topY + 6.75 + 6.2, fmZ + 0.8], [0, mTop + 6.75 + 7.2, mmZ - 0.6], 1.2]] });
  for (const s of [1, -1]) parts.push({ kind: 'crane', type: 'boat', part: 'crane_' + (s > 0 ? 'stbd' : 'port'), at: [s * hb * 0.6, y01, Z(0.555)], post: 13.0, postR: 0.5, jib: 15, jibAngle: 58, jibFrom: 1.4, train: s * 168, depth: 1.25, house: [2.2, 1.6, 2.2] });
  parts.push({ kind: 'boat', type: 'launch50', at: [3.4, y01, Z(0.535)] }, { kind: 'boat', type: 'launch50', at: [-3.4, y01, Z(0.535)] });
  parts.push({ kind: 'boat', type: 'whaleboat26', at: [hb * 0.55, y01, Z(0.605)] }, { kind: 'boat', type: 'whaleboat26', at: [-hb * 0.55, y01, Z(0.605)] });
  parts.push({ kind: 'boat', type: 'motorboat35', at: [hb * 0.3, y01, Z(0.432)], cover: false }, { kind: 'boat', type: 'launch36', at: [-hb * 0.3, y01, Z(0.432)] });
  parts.push({ kind: 'vents', type: 'cowl', at: [[5.2, y01, Z(0.468), 2.4, 0.5, 0], [5.2, y01, Z(0.508), 2.4, 0.5, 180]] });
  parts.push(...aviation(Z, {}));
  parts.push(...deckOutfit(Z, L, { breakAt: BRK, awning: [0.815, 0.87], awningFwd: BB_AWNING_FWD, ladderAt: 0.715, sides: BB_SIDES[id] }));
  return finish(id, d, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// The "Big Five" hull: Tennessee (BB-43), California (BB-44); Colorado class Maryland (BB-46), West Virginia (BB-48)
// ---------------------------------------------------------------------------------------------------------
function bigFive(id) {
  const d = BB_DATA[id], L = d.L, Z = (f) => (f - 0.5) * L, colo = d.cls === 'colorado', flag = id === 'california';
  const FB = [[0, 9.4], [0.1, 8.3], [0.4, 7.6], [1, 7.6]], BRK = 0.612, DROP = 2.5;
  const yF = 7.6, yQ = yF - DROP + 0.03, y01 = yF + 2.5, y02 = y01 + 2.45, y03 = y02 + 2.4, y04 = y03 + 2.4, y05 = y04 + 2.4;
  const hb = d.beam / 2;
  const spec = {
    hull: {
      length: L, beam: d.beam, draught: d.draught, freeboard: FB, break: { t: BRK, drop: DROP },
      bow: { type: 'clipper', overhang: 5.2, forefoot: 5.0 }, stern: { type: 'cruiser', overhang: 3.4, cutaway: 17 },
      entrance: 0.3, entranceN: 2.0, run: 0.3, deckEntrance: 0.23, deckEntranceN: 2.7, deckRun: 0.2, flare: 1.7,
      bulge: d.blister ? { t0: 0.2, t1: 0.8, width: d.blister, top: 1.2 } : { t0: 0.24, t1: 0.74, width: 0.12, top: 1.6 },    // belt edge when unblistered
      bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.9 }, shafts: 4, propDia: 4.1, steelFwd: 0.02,
      portholes: [{ below: 1.35, z0: Z(0.05), z1: Z(0.6), spacing: 3.3 }, { below: 1.3, z0: Z(0.63), z1: Z(0.96), spacing: 3.3 }, { below: 3.9, z0: Z(0.06), z1: Z(0.3), spacing: 3.6, lit: 0.15 }],
    },
  };
  const parts = [];
  const tt = colo ? '16in45x2' : '14in50x3';
  const tb = mainBattery(Z, [tt, tt, tt, tt], [0.203, 0.27, 0.678, 0.748], [0, 0, 0, 0]);
  tb[0].at[1] = yF + 1.75; tb[1].at[1] = yF + 4.95; tb[2].at[1] = yQ + 5.0; tb[3].at[1] = yQ + 1.5;
  parts.push(...tb);
  parts.push({ kind: 'catapult', part: 'catapult3', at: [0, tb[2].at[1] + 3.0, Z(0.678) + 1.2], length: 18.9, train: 180, height: 1.5, plane: 'os2u', planeAt: 0.45 });
  // superstructure deckhouse carrying the 5in/51 casemates (01 level on top)
  const dkO = [[0, Z(0.302)], [hb * 0.46, Z(0.31)], [hb * 0.76, Z(0.338)], [hb * 0.88, Z(0.385)], [hb * 0.88, Z(0.545)], [hb * 0.74, Z(0.585)], [hb * 0.45, Z(0.603)], [0, Z(0.606)]];
  const dkOut = dkO.concat(dkO.slice(1, -1).reverse().map((p) => [-p[0], p[1]]));
  parts.push({ kind: 'deckhouse', outline: dkOut, y0: yF, y1: y01, top: 'wood', portholes: [{ y: 1.55, spacing: 3.4, faces: 'aft' }], doors: 2, doorFaces: 'aft' });
  const cmZ = [0.328, 0.37, 0.42, 0.485, 0.552], cmF = [50, 76, 90, 90, 116];
  cmZ.forEach((f, i) => {
    const z = Z(f); let x = 0; for (let k = 0; k < dkO.length - 1; k++) { const a = dkO[k], c = dkO[k + 1]; if (z >= a[1] && z <= c[1]) x = a[0] + (c[0] - a[0]) * (z - a[1]) / (c[1] - a[1]); }
    parts.push({ kind: 'casemate', type: '5in51', at: [x, yF + 1.15, z], facing: cmF[i], train: i === 0 ? -20 : i === 4 ? 15 : 0 });
  });
  parts.push({ kind: 'gun', type: '5in51', at: [hb * 0.55, y01, Z(0.325)], train: 45, mirror: true });
  for (const f of [0.39, 0.43, 0.505, 0.545]) parts.push({ kind: 'gun', type: '5in25', at: [hb * 0.7, y01, Z(f)], train: 90, mirror: true });
  if (BB_LIGHT_AA[id]) for (const f of [0.352, 0.578]) parts.push({ kind: 'gun', type: BB_LIGHT_AA[id], at: [hb * 0.52, y01, Z(f)], train: f < 0.5 ? 60 : 120, mirror: true, tub: BB_LIGHT_AA[id] === '1.1in' ? { r: 2.0, h: 1.1 } : null });
  // conning tower + enclosed bridge
  parts.push({ kind: 'cyl', at: [0, y01, Z(0.318)], rx: 2.7, rz: 3.2, h: flag ? 7.6 : 5.2, slits: 5 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.331), z1: Z(0.378), w: 5.8, front: 'bevel', rf: 2.4 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.8 }], doors: 1 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.333), z1: Z(0.372), w: 5.0, front: 'bevel', rf: 2.2 }, y0: y02, y1: y03, portholes: [{ y: 1.5, spacing: 2.6 }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.326), z1: Z(0.378), w: 7.2, front: 'bevel', rf: 3 }, y: y03, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.332), z1: Z(0.364), w: 4.6, front: 'round', rf: 3.6 }, y0: y03, y1: y04, windows: [{ y: 1.15, h: 0.8, faces: 'front,sides' }], rail: false });
  parts.push({ kind: 'platform', shape: { z0: Z(0.328), z1: Z(0.37), w: 6.4, front: 'round', rf: 4.2 }, y: y04, rail: 'dodger' });
  if (flag) parts.push({ kind: 'deckhouse', shape: { z0: Z(0.334), z1: Z(0.36), w: 3.8, front: 'round', rf: 3.0 }, y0: y04, y1: y05, windows: [{ y: 1.1, h: 0.75, faces: 'front,sides' }], rail: true });
  parts.push({ kind: 'director', type: 'rangefinder', at: [0, flag ? y05 : y04, Z(0.342)], span: 6.1 });
  parts.push({ kind: 'director', type: 'mk19', at: [4.6, y04, Z(0.364)], yaw: 20 }, { kind: 'director', type: 'mk19', at: [-4.6, y04, Z(0.364)], yaw: -20 });
  parts.push(...bridgeDetail(Z, { zA: Z(0.326), zB: Z(0.378), w: 5.8, y2: y02, y3: y03, y4: y04 }));
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y04 + 1.6, Z(0.345)] });
  // cage masts
  const fmZ = Z(0.362), mmZ = Z(0.578), cageH = 23.6, rB = 5.3;
  const top = (w) => ({ levels: colo ? [{ w: w * 0.94, d: w * 0.94, h: 2.3, shape: 'round', floor: 0.5 }, { w, d: w, h: 2.4, shape: 'round', floor: 0.35 }] : [{ w: w * 0.9, d: w * 0.9, h: 2.2, shape: 'oct', floor: 0.5 }, { w, d: w, h: 2.3, shape: 'oct', floor: 0.35 }, { w: w * 0.8, d: w * 0.8, h: 2.0, shape: 'oct', floor: 0.3 }], roofRail: true });
  const fTopY = y01 + cageH + (colo ? 4.7 : 6.5);
  parts.push({
    kind: 'mast_cage', part: 'foremast', at: [0, y01, fmZ + 2.2], pivot: [0, y01, fmZ + 2.2], height: cageH, rBase: rB, top: top(colo ? 7.2 : 6.9),
    platforms: [{ y: y04 + 4.4, grow: 1.5, lights: 4 }], topmast: BB_RADAR[id] ? null : { h: 6.5, r: 0.15 }, yards: [{ y: 1.6, span: 10 }], halyardTo: [6.0, y03 + 1, Z(0.376)],
    stays: [[0, yF + 0.2, Z(0.03)]],
  });
  if (BB_RADAR[id]) parts.push({ kind: 'radar', part: 'foremast', type: 'cxam', at: [0, fTopY, fmZ + 2.2], yaw: 25 });
  parts.push({
    kind: 'mast_cage', part: 'mainmast', at: [0, y01, mmZ], pivot: [0, y01, mmZ], height: cageH + 0.6, rBase: rB, top: top(colo ? 6.9 : 6.6),
    platforms: [{ y: y02 + 7.4, grow: 1.5, lights: 4 }], topmast: { h: 8.5, r: 0.15 }, yards: [{ y: 2.4, span: 8.5 }, { y: 5.4, span: 5 }],
    stays: [[0, yQ + 0.2, Z(0.99)]],
  });
  // range clocks (concentration dials) on the cage masts: forward face of the foremast, after face of the mainmast, below the tops
  if (BB_RANGE_CLOCKS[id]) parts.push({ kind: 'custom', part: 'foremast', build: rangeClock([0, y01 + cageH * 0.84, fmZ + 2.2 - rB * 0.37 - 0.45], -1) }, { kind: 'custom', part: 'mainmast', build: rangeClock([0, y01 + (cageH + 0.6) * 0.84, mmZ + rB * 0.37 + 0.45], 1) });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.55), z1: Z(0.604), w: 6.2, back: 'bevel', rb: 2 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.7 }], doors: 1 });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, fTopY + (BB_RADAR[id] ? 0.5 : 6), fmZ + 2.2], [0, y01 + cageH + 0.6 + (colo ? 4.7 : 6.5) + 7.6, mmZ], 1.3]] });
  // two funnels
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.432)], height: 17.4, rx: 1.75, rz: 2.2, rx1: 1.65, rz1: 2.1, casing: { h: 2.4, grow: 0.8 }, pipes: [[0, -2.35, 0.14, 0.3], [0.6, 2.3, 0.12, 0.6]] });
  parts.push({ kind: 'funnel', part: 'funnel2', at: [0, y01, Z(0.488)], height: 17.4, rx: 1.75, rz: 2.2, rx1: 1.65, rz1: 2.1, casing: { h: 2.4, grow: 0.8 }, pipes: [[0, 2.35, 0.14, 0.3], [0.6, -2.3, 0.12, 0.6]] });
  parts.push({ kind: 'platform', shape: { z0: Z(0.445), z1: Z(0.475), w: 4.2 }, y: y01 + 8.2, rail: true, braces: [[3.6, Z(0.46), 2.0, Z(0.46)], [-3.6, Z(0.46), -2.0, Z(0.46)]], drop: 3 });
  for (const s of [1, -1]) parts.push({ kind: 'searchlight', at: [s * 2.9, y01 + 8.2, Z(0.46)], yaw: s * 90 });
  for (const s of [1, -1]) parts.push({ kind: 'crane', type: 'boat', part: 'crane_' + (s > 0 ? 'stbd' : 'port'), at: [s * hb * 0.62, y01, Z(0.528)], post: 13.5, postR: 0.52, jib: 15.5, jibAngle: 58, jibFrom: 1.4, train: s * 12, depth: 1.25, house: [2.2, 1.6, 2.2] });
  parts.push({ kind: 'boat', type: 'launch50', at: [3.5, y01, Z(0.46)] }, { kind: 'boat', type: 'launch50', at: [-3.5, y01, Z(0.46)] });
  parts.push({ kind: 'boat', type: 'launch40', at: [7.6, y01, Z(0.468)] }, { kind: 'boat', type: 'motorboat40', at: [-7.6, y01, Z(0.468)], cover: false });
  parts.push({ kind: 'boat', type: 'whaleboat26', at: [hb * 0.42, y01, Z(0.4)] }, { kind: 'boat', type: 'whaleboat26', at: [-hb * 0.42, y01, Z(0.4)] });
  parts.push({ kind: 'boat', type: 'motorboat35', at: [3.2, y02 + 0.1, Z(0.62)], cover: false }, { kind: 'boat', type: 'launch36', at: [-3.2, y02 + 0.1, Z(0.62)] });
  parts.push({ kind: 'platform', shape: { z0: Z(0.602), z1: Z(0.64), w: 5.6 }, y: y02, rail: true, braces: [[5.2, Z(0.636), 5.2, Z(0.636)], [-5.2, Z(0.636), -5.2, Z(0.636)]], drop: y02 - yQ });
  parts.push({ kind: 'vents', type: 'cowl', at: [[5.6, y01, Z(0.415), 2.4, 0.5, 0], [5.6, y01, Z(0.508), 2.4, 0.5, 180]] });
  parts.push(...aviation(Z, {}));
  parts.push(...deckOutfit(Z, L, { breakAt: BRK, awning: [0.786, 0.868], awningFwd: BB_AWNING_FWD, ladderAt: 0.69, sides: BB_SIDES[id] }));
  return finish(id, d, spec, parts);
}

// ---------------------------------------------------------------------------------------------------------
// Utah (AG-16, ex-BB-31): demilitarised radio-controlled target ship, AA gunnery school
// ---------------------------------------------------------------------------------------------------------
function utah(id) {
  const d = BB_DATA[id], L = d.L, Z = (f) => (f - 0.5) * L, hb = d.beam / 2;
  const yD = 6.6, y01 = yD + 2.5, y02 = y01 + 2.45, y03 = y02 + 2.4;
  const spec = {
    paint: { deckWood: PAINT.TIMBER },
    hull: {
      length: L, beam: d.beam, draught: d.draught, freeboard: [[0, 7.9], [0.15, 7.0], [0.45, 6.6], [1, 6.2]],
      bow: { type: 'ram', overhang: 0.4, forefoot: 4.5, ram: 1.6 }, stern: { type: 'cruiser', overhang: 2.6, cutaway: 14 },
      entrance: 0.3, entranceN: 2.0, run: 0.3, deckEntrance: 0.25, deckEntranceN: 2.8, deckRun: 0.21,
      bulge: { t0: 0.2, t1: 0.8, width: d.blister, top: 0.9 }, bilgeKeel: { t0: 0.36, t1: 0.66, depth: 0.8 }, shafts: 4, propDia: 3.2,
      portholes: [{ below: 1.4, z0: Z(0.05), z1: Z(0.95), spacing: 3.4, lit: 0.15 }],
    },
  };
  const parts = [];
  // five empty gunhouses (guns landed 1931-32), the barbettes kept
  const tz = [0.2, 0.275, 0.6, 0.72, 0.8], ty = [yD + 1.3, yD + 4.4, yD + 4.2, yD + 1.4, yD + 1.3];
  tz.forEach((f, i) => parts.push({ kind: 'turret', part: 'turret' + (i + 1), at: [0, ty[i], Z(f)], train: i < 2 ? 0 : 180, guns: 0, size: { w: 7.6, l: 10.6, h: 2.6 }, barbette: { r: 3.9 }, rangefinder: false, topColor: undefined }));
  // timber baulks: stacks laid over the weather deck (two layers of 6 x 12 in); the deck itself is tinted raw timber
  parts.push({ kind: 'custom', build: ({ b, lod, pal, hull }) => {
    if (lod === 2) return;
    b.mat('deck'); b.color(pal.deckWood);
    for (const [f0, f1] of [[0.06, 0.16], [0.31, 0.36], [0.63, 0.69], [0.84, 0.95]]) {
      const z0 = Z(f0), z1 = Z(f1), e = Math.min(hull.deckEdge(z0), hull.deckEdge(z1)) - 2.2, y = hull.deckY((z0 + z1) / 2);
      b.box(-e, e, y, y + 0.32, z0, z1, { skip: 'ny' });
    }
  } });
  // superstructure: casemate-deck house, bridge, single funnel, cage foremast, pole mainmast
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.3), z1: Z(0.58), w: hb * 0.72, front: 'bevel', rf: 4, back: 'bevel', rb: 4 }, y0: yD, y1: y01, top: 'wood', portholes: [{ y: 1.5, spacing: 3.4 }], doors: 3 });
  parts.push({ kind: 'cyl', at: [0, y01, Z(0.325)], rx: 2.3, rz: 2.7, h: 4.6, slits: 5 });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.34), z1: Z(0.39), w: 4.8, front: 'bevel', rf: 2 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.7 }], doors: 1 });
  parts.push({ kind: 'platform', shape: { z0: Z(0.332), z1: Z(0.392), w: 6.2, front: 'bevel', rf: 2.6 }, y: y02, rail: 'dodger' });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.342), z1: Z(0.375), w: 3.8, front: 'round', rf: 3 }, y0: y02, y1: y03, windows: [{ y: 1.15, h: 0.8, faces: 'front,sides' }], rail: true });
  parts.push({ kind: 'anchor', name: 'bridge', at: [0, y03 + 1.6, Z(0.355)] });
  parts.push({ kind: 'mast_cage', part: 'foremast', at: [0, y01, Z(0.385)], height: 26, rBase: 4.3, top: { levels: [{ w: 5.6, d: 5.6, h: 2.3, shape: 'round', floor: 0.45 }], roofRail: true }, platforms: [{ y: y01 + 9, grow: 1.4, lights: 2 }], topmast: { h: 7, r: 0.14 }, yards: [{ y: 2, span: 9 }], halyardTo: [5, y02 + 1, Z(0.39)], stays: [[0, yD + 0.2, Z(0.03)]] });
  parts.push({ kind: 'funnel', part: 'funnel1', at: [0, y01, Z(0.47)], height: 15.5, rx: 2.3, rz: 3.3, rx1: 2.15, rz1: 3.1, casing: { h: 2.2, grow: 0.8 }, pipes: [[0, -3.45, 0.15, 0.3], [0.7, 3.4, 0.12, 0.6]] });
  parts.push({ kind: 'deckhouse', shape: { z0: Z(0.535), z1: Z(0.575), w: 3.6 }, y0: y01, y1: y02, portholes: [{ y: 1.5, spacing: 2.6 }], doors: 1 });
  parts.push({ kind: 'mast_pole', part: 'mainmast', at: [0, y02, Z(0.555)], height: 27, r: 0.42, r1: 0.14, crow: { y: 15, r: 0.9 }, yards: [{ y: 19, span: 8 }], gaff: { y: 12, len: 4.5 }, stays: [[5.5, y01, Z(0.52)], [5.5, y01, Z(0.59)], [0, yD + 0.2, Z(0.99)]] });
  parts.push({ kind: 'rigging', part: 'foremast', partB: 'mainmast', lines: [[[0, y01 + 26 + 2.3 + 6.5, Z(0.385)], [0, y02 + 26.5, Z(0.555)], 1.0]] });
  // AA training battery under steel "dog-house" covers (she had just served as a bombing target)
  for (const f of [0.415, 0.5]) for (const s of [1, -1]) parts.push({ kind: 'box', at: [s * hb * 0.52, y01, Z(f)], size: [4.2, 2.6, 5.4], obstacle: true });
  parts.push({ kind: 'box', at: [0, yD, Z(0.655)], size: [5, 2.6, 6], obstacle: true });
  parts.push({ kind: 'boat', type: 'launch40', at: [3.0, y01, Z(0.515)] }, { kind: 'boat', type: 'launch40', at: [-3.0, y01, Z(0.515)] }, { kind: 'boat', type: 'whaleboat26', at: [hb * 0.5, y01, Z(0.44)] }, { kind: 'boat', type: 'whaleboat26', at: [-hb * 0.5, y01, Z(0.44)] });
  for (const s of [1, -1]) parts.push({ kind: 'crane', type: 'boat', part: 'crane_' + (s > 0 ? 'stbd' : 'port'), at: [s * hb * 0.5, y01, Z(0.548)], post: 11, postR: 0.45, jib: 12.5, jibAngle: 55, jibFrom: 1.3, train: s * 170, depth: 1.1 });
  parts.push(...deckOutfit(Z, L, { breakAt: 0.5, ladderAt: 0.62, sides: BB_SIDES[id] }).filter((p) => !(p.kind === 'rail' && p.deckEdge)));
  parts.push({ kind: 'rail', deckEdge: [Z(0.012), Z(0.992)] });
  return finish(id, d, spec, parts);
}

export const US_BATTLESHIPS = ['nevada', 'oklahoma', 'pennsylvania', 'arizona', 'tennessee', 'california', 'maryland', 'west_virginia', 'utah'];
const _specs = new Map();
/** the kit spec for one ship (cached). */
export function usBattleshipSpec(id) {
  let s = _specs.get(id);
  if (!s) {
    const d = BB_DATA[id]; if (!d) throw new Error(`unknown battleship ${id}`);
    s = d.cls === 'pennsylvania' ? pennsylvaniaClass(id) : d.cls === 'nevada' ? nevadaClass(id) : d.cls === 'utah' ? utah(id) : bigFive(id);
    _specs.set(id, s);
  }
  return s;
}
void plan;
