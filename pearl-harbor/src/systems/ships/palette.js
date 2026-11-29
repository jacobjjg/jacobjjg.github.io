// Paint and material colours for every ship of the reconstruction.
// ALL HISTORICALLY SENSITIVE COLOUR CONSTANTS LIVE HERE - a correction is a one-line change.
//
// Values are sRGB hex taken from research/environment.json (section "paint"; each is +-8 % in lightness there) where it
// gives one, otherwise matched by eye to published chips.  The steel material is normalised so that a painted surface
// averages the colour given here; the plank texture carries its own teak colour (research: #BBAA88) and is only tinted.
export const PAINT = {
  // ---- US Navy, Ships-2 (1941) ----
  DARK_GRAY_5D: 0x45474a,      // 5-D Dark Gray: Measure 1 hull + superstructure (very dark neutral grey)
  LIGHT_GRAY_5L: 0xa9aeaf,     // 5-L Light Gray: Measure 1 above the level of the funnel tops; Measure 3 overall
  SEA_BLUE_5S: 0x566173,       // 5-S Sea Blue: Measure 11 (replacing 5-D from September 1941)
  OCEAN_GRAY_5O: 0x6b7780,     // 5-O Ocean Gray (Measure 2 upper band, 12 later)
  HAZE_GRAY_5H: 0x9aa4ab,      // 5-H Haze Gray
  DECK_BLUE_20B: 0x3e4656,     // 20-B Deck Blue (steel decks and, where ordered, stained wood)
  STANDARD_NAVY_GRAY_5: 0xa3a9ab, // pre-1941 peacetime #5 Standard Navy Gray (light), still worn by some auxiliaries / yard craft
  DECK_GRAY_20: 0x4b4e51,      // dark deck grey used on steel decks with Measure 1
  WHITE: 0xf2f1ea,             // hospital ship white, boat bottoms, awnings (never pure white)
  BLACK_BOOT: 0x1b1c1e,        // boot-topping black
  RED_ANTIFOUL: 0x6f2a22,      // anti-fouling red (Norfolk 65-A type, weathered)
  RED_LEAD: 0x9b4a30,          // red-lead primer (exposed repairs, bare patches)
  TEAK: 0xffffff,              // tint for the planked-deck texture: natural holystoned teak (texture carries the colour)
  TEAK_DECK_BLUE: 0x5c6e86,    // tint that turns the plank texture into 20-B stained planking
  TIMBER: 0xe6d9b8,            // tint for raw timber baulks (Utah's protective deck)
  CANVAS: 0xe6e3d8,            // awning / boat cover canvas
  CANVAS_GRAY: 0x74746e,       // blast bags (gun bloomers), painted canvas
  LINO_BROWN: 0x7a4a32,        // IJN deck linoleum
  BRASS: 0xb08d3c,
  BRONZE: 0x7b6233,            // propellers
  RIGGING: 0x2c2c2a,           // wire rope, tarred
  MANILA: 0xa58e62,            // manila hawsers / halyards
  MAHOGANY: 0x5a3020,          // varnished boat brightwork
  GREEN_BAND: 0x2e7d4f,        // hospital ship band
  // turret-top identification colours (aircraft recognition, by battleship division) - see README reconstruction notes
  TOP_RED: 0x8e1f1b, TOP_WHITE: 0xd8d8d2, TOP_DARK: 0x2a2d33, TOP_WV: 0x3b3d40,
  // ---- Imperial Japanese Navy ----
  IJN_KURE: 0x5d6468,          // Kure arsenal grey (darker, bluish)
  IJN_SASEBO: 0x6a7377,        // Sasebo
  IJN_YOKOSUKA: 0x565d64,      // Yokosuka
  IJN_MAIZURU: 0x737a77,       // Maizuru (lightest)
  IJN_HULL_RED: 0x6a2f25,
  IJN_DECK_WOOD: 0xe4dccb,     // hinoki planking tint (carrier flight decks, battleship decks)
  // ---- aircraft carried aboard ----
  AC_BLUE_GRAY: 0x55626e,      // USN non-specular Blue Gray (upper surfaces, from October 1941)
  AC_LIGHT_GRAY: 0x9ea3a3,     // USN non-specular Light Gray (undersides)
};

/**
 * A palette = the colours the kit asks for by role.
 *   hull        vertical surfaces up to `upperFrom`
 *   upper       vertical surfaces above `upperFrom` (masts, tops)
 *   upperFrom   height (m above the waterline) where `upper` starts; null = top of the tallest funnel (Measure 1 rule)
 */
export const PALETTES = {
  /** Measure 1 Dark Gray System (Ships-2, January 1941): the Pacific Fleet battle line on 7 December. */
  us_ms1: {
    hull: PAINT.DARK_GRAY_5D, upper: PAINT.LIGHT_GRAY_5L, upperFrom: null,
    deckWood: PAINT.TEAK, deckSteel: PAINT.DECK_GRAY_20, boot: PAINT.BLACK_BOOT, antifoul: PAINT.RED_ANTIFOUL,
    turretTop: PAINT.DECK_GRAY_20, canvas: PAINT.CANVAS, bloomer: PAINT.CANVAS_GRAY, rigging: PAINT.RIGGING, bronze: PAINT.BRONZE,
    boat: PAINT.DARK_GRAY_5D, boatInside: PAINT.LIGHT_GRAY_5L, wood: PAINT.MAHOGANY, funnelCap: PAINT.BLACK_BOOT, glass: 0x10161d,
    acUpper: PAINT.AC_BLUE_GRAY, acLower: PAINT.AC_LIGHT_GRAY,
  },
  /** Measure 1 with 5-S Sea Blue in place of 5-D (the September 1941 revision, in progress on several ships). */
  us_ms1_5s: { base: 'us_ms1', hull: PAINT.SEA_BLUE_5S, deckSteel: PAINT.DECK_BLUE_20B, boat: PAINT.SEA_BLUE_5S },
  /** Measure 11 Sea Blue System: Sea Blue overall, Deck Blue decks. */
  us_ms11: { base: 'us_ms1', hull: PAINT.SEA_BLUE_5S, upper: PAINT.SEA_BLUE_5S, deckSteel: PAINT.DECK_BLUE_20B, deckWood: PAINT.TEAK_DECK_BLUE, boat: PAINT.SEA_BLUE_5S },
  /** Peacetime light grey (auxiliaries, tugs and yard craft not yet repainted). */
  us_peace: { base: 'us_ms1', hull: PAINT.STANDARD_NAVY_GRAY_5, upper: PAINT.STANDARD_NAVY_GRAY_5, boat: PAINT.STANDARD_NAVY_GRAY_5 },
  /** Hospital ship (Solace): white with a green band and red crosses. */
  us_hospital: { base: 'us_ms1', hull: PAINT.WHITE, upper: PAINT.WHITE, deckSteel: PAINT.STANDARD_NAVY_GRAY_5, boat: PAINT.WHITE, funnelCap: PAINT.WHITE },
  /** Imperial Japanese Navy, Kure grey with linoleum / wood decks. */
  ijn_kure: {
    hull: PAINT.IJN_KURE, upper: PAINT.IJN_KURE, upperFrom: null,
    deckWood: PAINT.IJN_DECK_WOOD, deckSteel: PAINT.LINO_BROWN, boot: PAINT.IJN_HULL_RED, antifoul: PAINT.IJN_HULL_RED,
    turretTop: PAINT.IJN_KURE, canvas: PAINT.CANVAS, bloomer: PAINT.CANVAS, rigging: PAINT.RIGGING, bronze: PAINT.BRONZE,
    boat: PAINT.IJN_KURE, boatInside: 0x8a7a5c, wood: PAINT.MAHOGANY, funnelCap: PAINT.BLACK_BOOT, glass: 0x10161d,
    acUpper: 0x2f4a3a, acLower: 0x9aa39a,
    lights: 0,                   // darkened ship: no lit portholes or windows at night (the whole force steamed blacked out)
  },
  ijn_sasebo: { base: 'ijn_kure', hull: PAINT.IJN_SASEBO, upper: PAINT.IJN_SASEBO, turretTop: PAINT.IJN_SASEBO, boat: PAINT.IJN_SASEBO },
  ijn_yokosuka: { base: 'ijn_kure', hull: PAINT.IJN_YOKOSUKA, upper: PAINT.IJN_YOKOSUKA, turretTop: PAINT.IJN_YOKOSUKA, boat: PAINT.IJN_YOKOSUKA },
  ijn_maizuru: { base: 'ijn_kure', hull: PAINT.IJN_MAIZURU, upper: PAINT.IJN_MAIZURU, turretTop: PAINT.IJN_MAIZURU, boat: PAINT.IJN_MAIZURU },
};

/** Resolve a palette name or object (with optional `base` inheritance and per-ship overrides) to a flat object. */
export function resolvePalette(p, overrides = null) {
  let o = typeof p === 'string' ? PALETTES[p] : p;
  if (!o) throw new Error(`unknown palette ${p}`);
  const chain = [o];
  while (o.base) { o = PALETTES[o.base]; chain.unshift(o); }
  const out = Object.assign({}, ...chain, overrides || {});
  delete out.base;
  return out;
}
