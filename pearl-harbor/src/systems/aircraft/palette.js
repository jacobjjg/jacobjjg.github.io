// Aircraft paint, markings and unit tables.  EVERY historically sensitive colour of the aircraft system lives here
// (sRGB hex).  Values marked [env] / [w1] come from research/environment.json (paint.*) / research/wave1.json
// (markings.*); the rest are this system's own estimates and are listed in README "Reconstruction notes".
import { PART } from './planekit.js';

// ---------------------------------------------------------------------------------------------------------------
// 1. Raw colours
// ---------------------------------------------------------------------------------------------------------------
export const COLORS = {
  // Imperial Japanese Navy
  ijnAmeiro: '#9C987C',        // [env] A6M2 overall olive-tinged grey-green, semi-gloss
  ijnGreyGreen: '#A3A28D',     // [env] D3A1 / E13A1 overall light grey-green
  ijnDarkGreen: '#2F3F33',     // [env] B5N2 field-applied dark green upper surfaces
  ijnBrown: '#6B4A32',         // [env] B5N2 red-brown blotches (2nd Carrier Division reconstructions)
  ijnBareMetal: '#A8ABAC',     // [env] B5N2 undersides, bare aluminium   // r5: lower surfaces roughness 0.38 -> 0.6, metalness 0.85 -> 0.6; r6: 0.68 / 0.45 and a shade darker (#B5B8BA): oxidised, oil-streaked aluminium (still read as a chrome glider in br_west_torp)
  ijnCowlZero: '#17191E',      // [env] blue-black cowling
  ijnCowl: '#141414',          // [env] black cowling / anti-glare
  hinomaru: '#A8271E',         // [env]
  bandRed: '#A8271E',          // [env] Akagi / Kaga fuselage bands
  bandBlue: '#2B4E9B',         // [env] Soryu / Hiryu
  bandWhite: '#F0F0E8',        // [env] Shokaku / Zuikaku
  commandYellow: '#E2B93B',    // command stripes on dark tails (colour disputed, see README)
  ijnTailRed: '#A8271E',       // Fuchida's AI-301 red tail (traditional reconstruction)
  ijnProp: '#B9BBBD',          // polished bare-metal blades
  ijnPropTip: '#9A2A22',       // red warning stripes near the tips (rendered as a red tip band)
  ijnInterior: '#5F6644',      // cockpit interior green, seen dark under the glazing
  ijnSuit: '#5B4632',          // [env] one-piece dark brown flying suit
  ijnLifeJacket: '#6B6A45',    // [env] kapok life jacket
  ijnHelmet: '#4A3524',        // fur-lined leather helmet
  torpedoBody: '#6A6E70',      // [env] Type 91 Mod 2
  torpedoHead: '#1E1F21',      // [env]
  torpedoWood: '#C9B48A',      // [env] wooden breakaway tail-fin extensions
  ijnBomb: '#70767A',          // [env] Type 99 No. 80 / No. 25, Type 97 No. 6

  // United States Army Air Forces
  oliveDrab: '#4D4B36',        // [env] Dark Olive Drab 41
  neutralGray: '#6E7479',      // [env] Neutral Gray 43
  bareMetal: '#C3C6C8',        // [env] natural aluminium
  usBlue: '#1B2845',           // [env] insignia blue
  usWhite: '#F4F4EE',          // [env]
  usRed: '#A7261F',            // [env]
  usYellow: '#E0A81C',         // identification yellow: fin designators on olive drab, prop tips
  usBlack: '#161616',
  usInterior: '#4A5238',       // zinc-chromate / bronze green interior
  usSuit: '#6A5A3C',           // khaki / leather
  usHelmet: '#3E2E20',
  usBomb: '#5A5A44',           // olive drab bombs

  // United States Navy / Marine Corps
  blueGray: '#5D7183',         // [env] non-specular Blue Gray (upper)
  lightGray: '#B4B6AC',        // [env] non-specular Light Gray (lower)
  chromeYellow: '#F2A900',     // [env] pre-war wing upper surfaces (utility aircraft)
  usnPropTipRed: '#A7261F',

  // civil
  cubYellow: '#F2C200',        // [env] bright civil yellow
  cadetBlue: '#27406B',
  cream: '#E7DFC2',
  civilRed: '#8E1F1B',

  // common
  tyre: '#1B1B1C',
  steel: '#8A8E92',
  darkSteel: '#3A3D40',
  gunmetal: '#2A2C2E',
  dark: '#0C0D0E',
  glass: '#10161B',
  skin: '#B88A6A',
  exhaust: '#5A4638',
  floatBottom: '#3B3D40',
  // wrecks (shader constants are derived from these)
  char: '#191715',
  ash: '#8E8B84',
  scorchedMetal: '#9B9C99',
  rust: '#5E3B27',
};

/** Colours selectable by the marking system (fuselage bands, command stripes, code lettering).  Index = id. */
export const MARK_COLORS = [COLORS.hinomaru, COLORS.bandBlue, COLORS.bandWhite, COLORS.commandYellow, COLORS.usBlack, COLORS.usBlue, COLORS.usYellow, COLORS.usWhite];
export const MC = { red: 0, blue: 1, white: 2, yellow: 3, black: 4, usBlue: 5, usYellow: 6, usWhite: 7 };

/** National insignia colours [env]. */
export const INSIGNIA = { hinomaru: COLORS.hinomaru, usBlue: COLORS.usBlue, usWhite: COLORS.usWhite, usRed: COLORS.usRed };

// ---------------------------------------------------------------------------------------------------------------
// 2. Units
// ---------------------------------------------------------------------------------------------------------------
/** Kido Butai carriers [w1 markings.tailCodes]: tail-code prefix, number and colour of the rear-fuselage bands. */
export const CARRIERS = {
  akagi:   { prefix: 'AI-',  bands: 1, band: MC.red,   stripe: MC.red },
  kaga:    { prefix: 'AII-', bands: 2, band: MC.red,   stripe: MC.red },
  soryu:   { prefix: 'BI-',  bands: 1, band: MC.blue,  stripe: MC.blue },
  hiryu:   { prefix: 'BII-', bands: 2, band: MC.blue,  stripe: MC.blue },
  shokaku: { prefix: 'EI-',  bands: 1, band: MC.white, stripe: MC.white },
  zuikaku: { prefix: 'EII-', bands: 2, band: MC.white, stripe: MC.white },
  // 8th Cruiser Division scouts (E13A1): no fuselage bands.  Prefixes are this system's assumption.
  tone:    { prefix: 'JI-',  bands: 0, band: MC.red,   stripe: MC.red },
  chikuma: { prefix: 'JII-', bands: 0, band: MC.red,   stripe: MC.red },
};
/** Number block per Japanese type [w1 markings.numberBlocks]. */
export const IJN_NUMBER_BLOCK = { a6m: 100, d3a: 200, b5n: 300, e13a: 0 };

// ---------------------------------------------------------------------------------------------------------------
// 3. Paint schemes.  One row of the palette texture per scheme; one column per PART.
//    Entry: [upperHex, roughness, metalness]  or  [upperHex, roughness, metalness, lowerHex, lowerRoughness, lowerMetalness]
//    (upper / lower = the two sides of the camouflage demarcation; non-camouflaged parts ignore "lower").
// ---------------------------------------------------------------------------------------------------------------
const C = COLORS;
const COMMON = {
  [PART.METAL]: [C.steel, 0.42, 0.85],
  [PART.TYRE]: [C.tyre, 0.9, 0],
  [PART.GLASS]: [C.glass, 0.06, 0],
  [PART.DARK]: [C.dark, 0.85, 0],
  [PART.ENGINE]: [C.darkSteel, 0.5, 0.7],
  [PART.SKIN]: [C.skin, 0.8, 0],
  [PART.ORD2]: [C.gunmetal, 0.5, 0.6],
};

function scheme(def) {
  const parts = { ...COMMON, ...def.parts };
  const up = parts[PART.FUSE];
  // sensible fall-backs so that a scheme only lists what differs
  const fb = (p, src) => { if (!parts[p]) parts[p] = parts[src]; };
  fb(PART.WING, PART.FUSE); fb(PART.TAILH, PART.WING); fb(PART.FIN, PART.FUSE); fb(PART.COWL, PART.FUSE);
  fb(PART.ANTIGLARE, PART.COWL); fb(PART.FLOAT, PART.FUSE); fb(PART.FABRIC, PART.WING); fb(PART.PERF, PART.WING);
  if (!parts[PART.FRAME]) parts[PART.FRAME] = [up[0], up[1], up[2]];
  fb(PART.TRIM, PART.METAL); fb(PART.SPIN, PART.PROP);
  return { mottle: null, wear: 0, dirt: 0.25, soft: 0, ...def, parts };
}

// r6b: the B5N2's field-applied dark green is a flat, weathered coat: roughness 0.55 -> 0.82. At 0.55 the upper wing of a torpedo
// plane seen from behind toward a low sun reflected the bright sky near the sun at a grazing angle and read as a white glider
// (br_west_torp); the underside change of r6 did not touch it.
export const GREEN_ROUGH = 0.82;
const ijnCommon = {
  [PART.PROP]: [C.ijnProp, 0.3, 0.9, C.ijnPropTip, 0.5, 0],
  [PART.SPIN]: [C.ijnProp, 0.28, 0.9],
  [PART.INTERIOR]: [C.ijnInterior, 0.8, 0],
  [PART.SUIT]: [C.ijnSuit, 0.9, 0, C.ijnLifeJacket, 0.9, 0],
  [PART.HEAD]: [C.ijnHelmet, 0.7, 0],
  [PART.ORD]: [C.ijnBomb, 0.55, 0.3, C.torpedoHead, 0.5, 0.3],        // upper = bomb / torpedo body, lower = torpedo warhead
  [PART.ORD2]: [C.torpedoWood, 0.8, 0],                                // wooden torpedo tail-fin extensions
  [PART.TRIM]: [C.darkSteel, 0.5, 0.6],
};
const armyCommon = {
  [PART.PROP]: [C.usBlack, 0.5, 0.2, C.usYellow, 0.6, 0],
  [PART.SPIN]: [C.oliveDrab, 0.7, 0],
  [PART.INTERIOR]: [C.usInterior, 0.8, 0],
  [PART.SUIT]: [C.usSuit, 0.9, 0, C.usSuit, 0.9, 0],
  [PART.HEAD]: [C.usHelmet, 0.7, 0],
  [PART.ORD]: [C.usBomb, 0.7, 0, C.usBomb, 0.7, 0],
  [PART.TRIM]: [C.steel, 0.45, 0.8],
};
const navyCommon = {
  ...armyCommon,
  [PART.PROP]: [C.usBlack, 0.5, 0.2, C.usYellow, 0.6, 0],
  [PART.SPIN]: [C.blueGray, 0.75, 0],
  [PART.ORD]: [C.lightGray, 0.7, 0, C.lightGray, 0.7, 0],
};

export const SCHEMES = {
  // ---- Japan ----
  ijn_ameiro: scheme({ // A6M2: overall ame-iro, blue-black cowling
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnAmeiro, 0.36, 0, C.ijnAmeiro, 0.36, 0], [PART.COWL]: [C.ijnCowlZero, 0.4, 0], [PART.FRAME]: [C.ijnAmeiro, 0.4, 0] },
    wear: 0.02, dirt: 0.18,
  }),
  ijn_grey: scheme({ // D3A1 / E13A1: overall light grey-green, black cowling + anti-glare
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnGreyGreen, 0.4, 0, C.ijnGreyGreen, 0.4, 0], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FRAME]: [C.ijnGreyGreen, 0.45, 0] },
    wear: 0.03, dirt: 0.2,
  }),
  ijn_grey_redtail: scheme({ // D3A1 leaders are often reconstructed with a red tail
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnGreyGreen, 0.4, 0, C.ijnGreyGreen, 0.4, 0], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FIN]: [C.ijnTailRed, 0.45, 0], [PART.FRAME]: [C.ijnGreyGreen, 0.45, 0] },
    wear: 0.03, dirt: 0.2,
  }),
  ijn_green: scheme({ // B5N2: field-applied dark green over bare metal undersides, already chipping
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnDarkGreen, GREEN_ROUGH, 0, C.ijnBareMetal, 0.68, 0.45], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FRAME]: [C.ijnDarkGreen, GREEN_ROUGH - 0.05, 0] },
    wear: 0.12, dirt: 0.3, soft: 0.25,
  }),
  ijn_green_brown: scheme({ // B5N2, green with red-brown blotches (Soryu / Hiryu reconstructions)
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnDarkGreen, GREEN_ROUGH, 0, C.ijnBareMetal, 0.68, 0.45], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FRAME]: [C.ijnDarkGreen, GREEN_ROUGH - 0.05, 0] },
    mottle: [C.ijnBrown, 0.55], wear: 0.08, dirt: 0.3, soft: 0.25,
  }),
  ijn_green_grey: scheme({ // B5N2, green over light grey undersides
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnDarkGreen, GREEN_ROUGH, 0, C.ijnGreyGreen, 0.45, 0], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FRAME]: [C.ijnDarkGreen, GREEN_ROUGH - 0.05, 0] },
    wear: 0.1, dirt: 0.3, soft: 0.25,
  }),
  ijn_green_redtail: scheme({ // Fuchida's AI-301: green, whole tail red (traditional reconstruction)
    parts: { ...ijnCommon, [PART.FUSE]: [C.ijnDarkGreen, GREEN_ROUGH, 0, C.ijnBareMetal, 0.68, 0.45], [PART.COWL]: [C.ijnCowl, 0.45, 0], [PART.FIN]: [C.ijnTailRed, 0.45, 0], [PART.TAILH]: [C.ijnTailRed, 0.45, 0, C.ijnBareMetal, 0.68, 0.45], [PART.FRAME]: [C.ijnDarkGreen, GREEN_ROUGH - 0.05, 0] },
    wear: 0.1, dirt: 0.3, soft: 0.25,
  }),

  // ---- US Army ----
  army_od: scheme({ // Dark Olive Drab 41 over Neutral Gray 43
    parts: { ...armyCommon, [PART.FUSE]: [C.oliveDrab, 0.78, 0, C.neutralGray, 0.75, 0], [PART.FRAME]: [C.oliveDrab, 0.75, 0] },
    wear: 0.03, dirt: 0.3, soft: 0.7,
  }),
  army_metal: scheme({ // natural aluminium, olive-drab anti-glare panels
    parts: { ...armyCommon, [PART.FUSE]: [C.bareMetal, 0.3, 1, C.bareMetal, 0.3, 1], [PART.ANTIGLARE]: [C.oliveDrab, 0.8, 0], [PART.SPIN]: [C.bareMetal, 0.3, 1], [PART.FRAME]: [C.bareMetal, 0.35, 1], [PART.FABRIC]: [C.bareMetal, 0.55, 0.5, C.bareMetal, 0.55, 0.5] },
    wear: 0, dirt: 0.2,
  }),

  // ---- US Navy / Marines ----
  navy_bluegray: scheme({ // non-specular Blue Gray over Light Gray (October 1941)
    parts: { ...navyCommon, [PART.FUSE]: [C.blueGray, 0.8, 0, C.lightGray, 0.78, 0], [PART.FLOAT]: [C.blueGray, 0.8, 0, C.lightGray, 0.78, 0], [PART.FRAME]: [C.blueGray, 0.75, 0] },
    wear: 0.03, dirt: 0.3, soft: 0.5,
  }),
  navy_lightgray: scheme({ // overall Light Gray (February 1941 scheme, still on some aircraft)
    parts: { ...navyCommon, [PART.FUSE]: [C.lightGray, 0.78, 0, C.lightGray, 0.78, 0], [PART.SPIN]: [C.lightGray, 0.75, 0], [PART.FRAME]: [C.lightGray, 0.75, 0] },
    wear: 0.03, dirt: 0.3,
  }),
  navy_prewar: scheme({ // aluminium finish with chrome-yellow upper wing (utility aircraft at Ford Island)
    parts: { ...navyCommon, [PART.FUSE]: [C.bareMetal, 0.42, 0.8, C.bareMetal, 0.42, 0.8], [PART.WING]: [C.chromeYellow, 0.55, 0, C.bareMetal, 0.42, 0.8], [PART.TAILH]: [C.chromeYellow, 0.55, 0, C.bareMetal, 0.42, 0.8], [PART.FABRIC]: [C.bareMetal, 0.45, 0.7, C.bareMetal, 0.45, 0.7], [PART.SPIN]: [C.bareMetal, 0.35, 0.9], [PART.FRAME]: [C.bareMetal, 0.4, 0.8] },
    wear: 0, dirt: 0.2,
  }),

  // ---- civil ----
  civil_yellow: scheme({
    parts: { ...armyCommon, [PART.FUSE]: [C.cubYellow, 0.5, 0, C.cubYellow, 0.5, 0], [PART.COWL]: [C.cubYellow, 0.5, 0], [PART.PROP]: [C.rust, 0.5, 0, C.rust, 0.5, 0], [PART.SPIN]: [C.steel, 0.4, 0.8], [PART.FRAME]: [C.usBlack, 0.5, 0], [PART.TRIM]: [C.usBlack, 0.5, 0], [PART.SUIT]: [C.cream, 0.9, 0, C.cream, 0.9, 0] },
    wear: 0, dirt: 0.15,
  }),
  civil_blue: scheme({
    parts: { ...armyCommon, [PART.FUSE]: [C.cadetBlue, 0.45, 0, C.cadetBlue, 0.45, 0], [PART.WING]: [C.cream, 0.5, 0, C.cream, 0.5, 0], [PART.TAILH]: [C.cream, 0.5, 0, C.cream, 0.5, 0], [PART.PROP]: [C.rust, 0.5, 0, C.rust, 0.5, 0], [PART.SPIN]: [C.steel, 0.4, 0.8], [PART.FRAME]: [C.cadetBlue, 0.5, 0], [PART.TRIM]: [C.cadetBlue, 0.5, 0], [PART.SUIT]: [C.cream, 0.9, 0, C.cream, 0.9, 0] },
    wear: 0, dirt: 0.15,
  }),
  civil_red: scheme({
    parts: { ...armyCommon, [PART.FUSE]: [C.civilRed, 0.45, 0, C.civilRed, 0.45, 0], [PART.WING]: [C.cream, 0.5, 0, C.cream, 0.5, 0], [PART.PROP]: [C.rust, 0.5, 0, C.rust, 0.5, 0], [PART.SPIN]: [C.steel, 0.4, 0.8], [PART.FRAME]: [C.civilRed, 0.5, 0], [PART.TRIM]: [C.civilRed, 0.5, 0], [PART.SUIT]: [C.cream, 0.9, 0, C.cream, 0.9, 0] },
    wear: 0, dirt: 0.15,
  }),
};
export const SCHEME_NAMES = Object.keys(SCHEMES);
export const SCHEME_INDEX = Object.fromEntries(SCHEME_NAMES.map((n, i) => [n, i]));

/** Propeller-disc tint per scheme family (blurred blades): [discHex, tipHex]. */
export function propDiscColors(schemeName) {
  if (schemeName.startsWith('ijn')) return [COLORS.ijnProp, COLORS.ijnPropTip];
  if (schemeName.startsWith('civil')) return [COLORS.rust, COLORS.rust];
  return ['#2A2A2A', COLORS.usYellow];
}
