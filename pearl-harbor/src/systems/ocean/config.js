// Ocean system - every tunable and every historically sensitive constant lives here.
//
// Sources for the sea states: research/environment.json (weather.oahu.seaAroundOahu, weather.launchPoint,
// weather.harbor.water).  Everything marked `basis: 'estimate'` is an informed guess that may be corrected
// without touching the code.
import { DEG } from '../../core/geo.js';

export const G = 9.81;

// ---------------------------------------------------------------------------------------------------
// SEA STATE (historically sensitive)
// ---------------------------------------------------------------------------------------------------
export const SEA = {
  // Long swell.  The brief asks for "long crests from the north-east" at the launch point; the research
  // dossier gives a 3.5 m swell there and a north-shore winter swell of 1.5-2.5 m (sea + swell) at Oahu.
  swellFromDeg: 45,          // direction the swell comes FROM (deg true).  basis: brief + estimate
  swellHsNorth: 3.05,        // significant height of the swell group at full exposure north of the transition (m)
  swellOahu: 0.34,           // swell amplitude factor around Oahu relative to the launch area (-> Hs about 1.0 m)
  // Wind sea (follows app.env.wind).  Trade-wind sea about 1.3 m around Oahu, about 2.1 m at the launch point.
  windHsOahu: 1.28,          // m, at full exposure (windward / open ocean around Oahu)
  windNorth: 1.65,           // multiplier on the wind sea north of the transition
  chopNorth: 1.3,            // multiplier on the short chop north of the transition
  // Transition between "around Oahu" and "heavy northern sea" (world z, metres; north is -z).
  northZ0: -120000,          // fully "Oahu" south of this
  northZ1: -220000,          // fully "launch area" north of this   (brief: north of about z = -200 km)
  // Enclosed water (Pearl Harbor, Honolulu harbor, Keehi lagoon): research says "sheltered and nearly flat,
  // lightly rippled by the breeze".  The exposure of enclosed water is capped at this fraction of its fetch value.
  enclosedWindCap: 0.3,
  // Fetch model: wind exposure = (fetch / windFetchRef)^windFetchPow, swell exposure likewise.
  windFetchRef: 60000, windFetchPow: 0.4,
  swellFetchRef: 30000, swellFetchPow: 0.6,
  opennessRadius: 12000,     // m; openness = mean over 16 directions of min(fetch, R) / R
  enclosedLo: 0.32, enclosedHi: 0.5,   // openness below Lo = fully enclosed, above Hi = open coast
  // Whitecaps: crest-steepness threshold of the wind sea (dimensionless, sum of k*a*cos(phase)).
  whitecapThreshold: 0.185,   // about 2.7 sigma of the trade-wind sea: roughly 1 % coverage where wave groups peak
  whitecapNorth: 1.2,         // threshold multiplier in the heavy northern sea (r7: 1.3 -> 1.2, about 4 % coverage: "rough, Douglas 5", 25 kn of wind - research/environment.json launchPoint)
  whitecapSoft: 0.035,
};

// Deterministic wave table.  amp = single-wave amplitude in metres at sea-state factor 1.
// dir = offset in degrees from the group's base direction (swell: SEA.swellFromDeg + 180, others: the wind).
// mix = weights on the sea-state vector S = (swell, long wind sea, short wind sea, chop).
// Sorted by descending wavelength (the shaders rely on it).
// Waves shorter than about 12 m are NOT in this table: a handful of short sinusoids always shows as a woven
// pattern, so chop and ripples come from the FFT detail cascades (normals only) instead.
export const WAVES = [
  // ---- swell: Hs = 4 * sqrt(sum(a^2) / 2) = 3.05 m ---------------------------------------------------
  { lambda: 262, amp: 0.45, dir: 0, mix: [1, 0, 0, 0] },
  { lambda: 217, amp: 0.62, dir: -9, mix: [1, 0, 0, 0] },
  { lambda: 181, amp: 0.55, dir: 7, mix: [1, 0, 0, 0] },
  { lambda: 149, amp: 0.42, dir: -14, mix: [1, 0, 0, 0] },
  { lambda: 126, amp: 0.30, dir: 12, mix: [1, 0, 0, 0] },
  // ---- wind sea: Hs = 1.28 m, peak wavelength about 47 m (Tp 5.5 s) ----------------------------------
  { lambda: 78, amp: 0.10, dir: -8, mix: [0, 1, 0, 0] },
  { lambda: 61, amp: 0.20, dir: 14, mix: [0, 1, 0, 0] },
  { lambda: 47, amp: 0.25, dir: -21, mix: [0, 1, 0, 0] },
  { lambda: 37, amp: 0.20, dir: 5, mix: [0, 0.8, 0.2, 0] },
  { lambda: 29, amp: 0.16, dir: 27, mix: [0, 0.45, 0.55, 0] },
  { lambda: 22, amp: 0.12, dir: -15, mix: [0, 0, 1, 0] },
  { lambda: 16.5, amp: 0.09, dir: 33, mix: [0, 0, 1, 0] },
  { lambda: 12.5, amp: 0.065, dir: -30, mix: [0, 0, 1, 0] },
];
export const N_SWELL = 5;        // the first N_SWELL waves use the swell direction
export const CHOPPINESS = 1.0;   // Gerstner Q: 1 = true trochoids

// Wave groups: two drifting low-frequency noise fields modulate the amplitude and bend the phase of every
// wave (each with its own deterministic weights), so crests are short, come in sets and never line up
// into a regular pattern.  scale: metres per noise cell; speed: drift (m/s) along the wind (A) / swell (B).
export const GROUPS = {
  // three drifting noise fields: C for the short wind waves, A for the long wind waves, B for the swell
  scale: [55, 210, 950],              // metres per noise cell
  speed: [2.5, 3.5, 8.0],             // drift (m/s): C and A along the wind, B along the swell
  amp: [0.8, 0.85, 0.55],             // maximum envelope weight
  warp: [2.2, 2.6, 1.5],              // maximum phase warp (rad)
  shortBelow: 26,                     // wind waves shorter than this (m) use noise C
  foamLag: [1.3, 3.0],                // s; whitecap foam left behind a breaking crest is found by looking back in time
};

// ---------------------------------------------------------------------------------------------------
// DETAIL NORMAL CASCADES (looping FFT texture, sampled at four scales)
// ---------------------------------------------------------------------------------------------------
// size: patch size in metres; sigma: RMS slope at drive 1; rot: rotation from the wind direction (deg);
// drive: which ripple factor drives it (0 ripples, 1 wavelets, 2 short wind sea, 3 long wind sea).
export const CASCADES = [
  { size: 5.3, sigma: 0.125, rot: -14, drive: 0 },
  { size: 23, sigma: 0.120, rot: 9, drive: 1 },
  { size: 97, sigma: 0.085, rot: -6, drive: 2 },
  { size: 410, sigma: 0.060, rot: 11, drive: 3 },
];
export const DETAIL = {
  frames: 64,            // time slices of the looping detail texture
  cyclesBase: 2,         // loop period of a cascade = cyclesBase * sqrt(2 pi size / g)
  kLow: 3.2, kLowFull: 6.0,   // spectral low cut (integer wavenumbers): no features larger than about size / 4 (hides the tiling)
  kHighStart: 21, kHighEnd: 30,
  ampPower: -2.2,        // amplitude ~ k^ampPower: slope variance tilted toward the longer waves of each cascade
  spreadPower: 1.7,      // amplitude ~ cos^spreadPower(angle from the wind): elongated crests
  warp: 0.22,            // domain warp of each cascade (fraction of its patch size) by a noise 4 patches wide
  slopeRange: 4.0,       // stored slope range in units of the RMS slope (+-)
  microMss: 0.0035,      // slope variance of capillaries below the texture resolution at ripple drive 1
  microMssCalm: 0.00035, // glassy water
};

// ---------------------------------------------------------------------------------------------------
// COLOUR / OPTICS (historically sensitive: water colours)
// ---------------------------------------------------------------------------------------------------
// research/environment.json weather.harbor.water: harbor "#4A5F58" turbid grey-green, outside the reef "#2FA39B",
// deep ocean "#0E3E73" (all estimates of APPEARANCE; the values below are scattering albedos that produce it).
export const OPTICS = {
  // diffuse upwelling albedo of the water body (linear RGB, radiance = albedo * irradiance / pi)
  bodyDeep: [0.0045, 0.038, 0.118],      // open Pacific, ink blue (round 2: 0.030, 0.082 - a near-black navy void from overhead; research appearance "#0E3E73")
  bodyCoast: [0.006, 0.060, 0.090],      // clear water over the island shelf (20-80 m), slightly greener
  bodyTurbid: [0.052, 0.084, 0.078],     // Pearl Harbor: grey-green over mud (round 2: 0.050, 0.072, 0.050 was near black from above at a low sun; 0.062, 0.088, 0.066 read olive in the low morning sun - now a greyer blue-green)
  // Shallows (round 2): the bed lights the water from below.  Blended in with exp(-depth / e-folding depth).
  bodyReef: [0.045, 0.200, 0.170],       // clear water over reef flats and coral sand: turquoise (research: outside the reef "#2FA39B")
  reefDepth: 7,                          // m
  bodyShoal: [0.095, 0.115, 0.070],      // turbid harbor water over mud flats: pale olive
  shoalDepth: 3.2,                       // m
  // Cloud in the mirror of the sea (round 2): radiance of the reflected cumulus = sun x mix(base, lit, grazing^2) + sky light x sky
  // (the sun term is pulled half-way to neutral: cloud is white); depth = opacity scale of the cloud mask (soft on purpose)
  // max = cap of the mirrored cloud's opacity (a ruffled sea smears and dims the image; round-2 lighting review: at 1 the
  // harbor showed hard white "ice floes" from every low camera)
  cloudMirror: { lit: 0.36, base: 0.13, sky: 0.9, depth: 1.0, max: 0.75 },
  // extinction per metre used for the transparency of shallow water (RGB)
  extClear: [0.30, 0.060, 0.040],
  extTurbid: [1.7, 1.25, 1.6],
  shelfDepth: 90,                        // m; depth over which bodyCoast blends into bodyDeep
  // assumed sea-bed albedo used to add the turquoise glow of light filtered twice through clear shallow water
  bedAlbedo: [0.42, 0.40, 0.31],
  bedTint: 0.2,                          // 0 = pure alpha blend of the terrain's sea bed (right for satellite imagery, which already shows the water colour), 1 = full analytic tint
  foamAlbedo: [0.80, 0.80, 0.78],
  oilBody: [0.010, 0.008, 0.006],        // bunker fuel oil, brown-black
  oilF0: 0.04,
  waterF0: 0.02,
  shoreFade: 0.22,                       // m of water depth over which the surface fades in at the waterline
};

// ---------------------------------------------------------------------------------------------------
// GEOMETRY / LOD
// ---------------------------------------------------------------------------------------------------
export const LOD = {
  levels: 8,             // clipmap levels (each twice the cell size of the previous)
  baseHalf: 64,          // half-size of a level in cells at oceanDetail = 1 (N = 128 cells across)
  minCell: 0.125,        // finest cell size (m)
  maxShift: 16,          // the whole clipmap may be scaled up by 2^maxShift as the camera climbs
  cellPixels: 1.5,       // level-0 width on screen, in units of the viewport height
  morph0: 0.62,          // morph toward the coarser lattice starts at this fraction of a level's half-size
  waveSamplesLo: 3.5, waveSamplesHi: 7.0,   // a wave is displaced when its length spans this many cells (fade lo..hi)
  skirtRings: 12,
  farRadius: 2.4e6,      // m; the skirt reaches at least this far (camera far plane is 3.0e6)
  anchorSnap: 4096,      // m
};

export const MAX_OIL = 16;
export const MAX_DRY = 4;   // dry rectangles (graving docks the sea is shut out of): see ocean.setDryRects

export const deg2rad = (d) => d * DEG;
