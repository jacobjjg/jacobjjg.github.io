// Aircraft performance data for every type in the film + the small amount of flight mechanics the
// battle kit needs to keep generated motion physical.  Renderer-free (no three.js at all).
//
// Units: SI throughout (metres, seconds, m/s, degrees for angles).  Speeds are TRUE airspeeds near the
// altitudes the aircraft actually flew that morning (sea level .. 4,000 m); the difference between
// indicated and true airspeed at 3,000 m (about 16 %) is folded into `vCruise`.
//
// Sources: manufacturer / service figures as commonly tabulated (Francillon, "Japanese Aircraft of the
// Pacific War"; Mikesh; Bowers, "Curtiss Aircraft"; Swanborough & Bowers, "US Navy Aircraft since 1911" and
// "US Military Aircraft since 1909").  Values that are not in those tables (ground accelerations, comfortable
// bank angles, roll response, dive-brake terminal speeds, wheel-to-CG heights) are engineering estimates and
// are marked `est` in the comments.  See README "Reconstruction notes".

export const G = 9.80665;
export const KT = 0.514444;
const kmh = (v) => v / 3.6;
const mph = (v) => v * 0.44704;
const fpm = (v) => v * 0.00508;

/**
 * @typedef {object} Perf
 * @property {string} name        display name
 * @property {'jp'|'us'|'civ'} side
 * @property {number} span        wing span (m)
 * @property {number} length      (m)
 * @property {number} cgHeight    height of the model origin (CG) above the wheels / keel when standing (m, est)
 * @property {number} groundPitch nose-up attitude on the ground, three-point (deg; 0 for tricycle gear / flying boats)
 * @property {'retract'|'fixed'|'float'|'hull'} gear
 * @property {number} gearTime    seconds to retract or extend
 * @property {number} massEmpty, massLoaded   (kg) loaded = normal take-off weight without external ordnance
 * @property {number} vStall      power-off stall, clean, at massLoaded (m/s)
 * @property {number} vStallLand  stall with flaps (m/s)
 * @property {number} vCruise     normal formation cruise (m/s)
 * @property {number} vMax        maximum level speed at best altitude (m/s)
 * @property {number} vMaxSL      maximum level speed at sea level (m/s)
 * @property {number} vNe         never-exceed / dive limit (m/s)
 * @property {number} vDive       steady speed in a steep dive with dive brakes (dive bombers) else = vNe
 * @property {number} climb       initial rate of climb at massLoaded (m/s)
 * @property {number} descent     comfortable rate of descent (m/s)
 * @property {number} descentMax  maximum rate of descent outside deliberate dives (m/s)
 * @property {number} bankStd     comfortable (formation / cruise) bank (deg)
 * @property {number} bankMax     maximum bank used by the kit outside aerobatics (deg)
 * @property {number} gStd        load factor used for planned combat turns and pull-outs
 * @property {number} gMax        limit load factor
 * @property {number} rollTime    time constant of the roll response (s): bank is smoothed over about this long (est)
 * @property {number} accelGround mean acceleration during the take-off roll at massLoaded, still air (m/s^2, est)
 * @property {number} decelGround mean deceleration during the landing roll (m/s^2, est)
 * @property {number} accelAir    comfortable longitudinal acceleration in level flight (m/s^2, est)
 * @property {number} ceiling     service ceiling (m)
 * @property {number} alphaStall  angle of attack at the stall relative to the zero-lift line (deg, est)
 * @property {number} alphaZero   fuselage angle at zero lift (deg, est; negative = nose-down)
 * @property {string[]} loads     ordnance loads this type carries in the film
 */

/** @type {Record<string, Perf>} */
export const PERF = {
  // ---- Imperial Japanese Navy ---------------------------------------------------------------------------
  a6m: { // Mitsubishi A6M2 Model 21 Type 0 carrier fighter ("Zeke"/"Zero")
    name: "Mitsubishi A6M2 Type 0 'Zero'", side: 'jp', span: 12.0, length: 9.06, cgHeight: 1.75, groundPitch: 11.5,
    gear: 'retract', gearTime: 6, massEmpty: 1680, massLoaded: 2410,
    vStall: kmh(125), vStallLand: kmh(110), vCruise: kmh(333), vMax: kmh(533), vMaxSL: kmh(460), vNe: kmh(630), vDive: kmh(630),
    climb: 15.7, descent: 12, descentMax: 40, bankStd: 30, bankMax: 78, gStd: 4.0, gMax: 7.0, rollTime: 0.45,
    accelGround: 3.6, decelGround: 2.4, accelAir: 2.5, ceiling: 10000, alphaStall: 15, alphaZero: -1.5,
    loads: [null],
  },
  b5n: { // Nakajima B5N2 Type 97 carrier attack bomber ("Kate")
    name: "Nakajima B5N2 Type 97 'Kate'", side: 'jp', span: 15.52, length: 10.3, cgHeight: 2.05, groundPitch: 10.5,
    gear: 'retract', gearTime: 9, massEmpty: 2279, massLoaded: 3800,
    vStall: kmh(124), vStallLand: kmh(113), vCruise: kmh(259), vMax: kmh(378), vMaxSL: kmh(350), vNe: kmh(480), vDive: kmh(480),
    climb: 6.5, descent: 8, descentMax: 22, bankStd: 22, bankMax: 60, gStd: 2.5, gMax: 4.5, rollTime: 0.9,
    accelGround: 2.1, decelGround: 2.0, accelAir: 1.5, ceiling: 8260, alphaStall: 15, alphaZero: -1.5,
    loads: ['torpedo', 'bomb800', 'bomb250', 'bomb60', null],
  },
  d3a: { // Aichi D3A1 Type 99 carrier bomber ("Val") - fixed, spatted undercarriage; dive brakes under the wings
    name: "Aichi D3A1 Type 99 'Val'", side: 'jp', span: 14.37, length: 10.2, cgHeight: 2.0, groundPitch: 11.0,
    gear: 'fixed', gearTime: 0, massEmpty: 2408, massLoaded: 3650,
    vStall: kmh(128), vStallLand: kmh(115), vCruise: kmh(296), vMax: kmh(389), vMaxSL: kmh(355), vNe: kmh(555), vDive: kmh(444),
    climb: 7.7, descent: 9, descentMax: 30, bankStd: 25, bankMax: 75, gStd: 4.5, gMax: 6.5, rollTime: 0.65,
    accelGround: 2.4, decelGround: 2.2, accelAir: 1.8, ceiling: 9300, alphaStall: 15, alphaZero: -1.5,
    loads: ['bomb250', 'bomb60', null],
  },
  e13a: { // Aichi E13A1 Type 0 reconnaissance seaplane ("Jake") - catapulted from Tone / Chikuma
    name: "Aichi E13A1 Type 0 'Jake'", side: 'jp', span: 14.5, length: 11.3, cgHeight: 3.2, groundPitch: 4.0,
    gear: 'float', gearTime: 0, massEmpty: 2642, massLoaded: 3640,
    vStall: kmh(115), vStallLand: kmh(105), vCruise: kmh(222), vMax: kmh(376), vMaxSL: kmh(340), vNe: kmh(450), vDive: kmh(450),
    climb: 6.0, descent: 6, descentMax: 15, bankStd: 20, bankMax: 50, gStd: 2.0, gMax: 4.0, rollTime: 1.0,
    accelGround: 1.6, decelGround: 3.0, accelAir: 1.2, ceiling: 8730, alphaStall: 14, alphaZero: -1.5,
    loads: [null],
  },
  // ---- US Army Air Forces -------------------------------------------------------------------------------
  p40: { // Curtiss P-40B / P-40C Tomahawk (Wheeler, Haleiwa, Bellows)
    name: 'Curtiss P-40B Tomahawk', side: 'us', span: 11.38, length: 9.66, cgHeight: 1.85, groundPitch: 12.5,
    gear: 'retract', gearTime: 10, massEmpty: 2536, massLoaded: 3323,
    vStall: mph(84), vStallLand: mph(76), vCruise: mph(260), vMax: mph(352), vMaxSL: mph(302), vNe: mph(480), vDive: mph(480),
    climb: fpm(2860), descent: 12, descentMax: 45, bankStd: 30, bankMax: 78, gStd: 4.5, gMax: 8.0, rollTime: 0.5,
    accelGround: 3.0, decelGround: 2.3, accelAir: 2.5, ceiling: 9900, alphaStall: 15, alphaZero: -1.5,
    loads: [null],
  },
  p36: { // Curtiss P-36A Hawk (Wheeler)
    name: 'Curtiss P-36A Hawk', side: 'us', span: 11.38, length: 8.69, cgHeight: 1.8, groundPitch: 12.5,
    gear: 'retract', gearTime: 10, massEmpty: 2072, massLoaded: 2560,
    vStall: mph(75), vStallLand: mph(69), vCruise: mph(250), vMax: mph(313), vMaxSL: mph(285), vNe: mph(455), vDive: mph(455),
    climb: fpm(3400), descent: 12, descentMax: 40, bankStd: 30, bankMax: 78, gStd: 4.5, gMax: 8.0, rollTime: 0.45,
    accelGround: 3.4, decelGround: 2.3, accelAir: 2.5, ceiling: 10000, alphaStall: 15, alphaZero: -1.5,
    loads: [null],
  },
  b17: { // Boeing B-17C / B-17D / B-17E Flying Fortress (the flight arriving from California; Hickam's own)
    name: 'Boeing B-17 Flying Fortress', side: 'us', span: 31.62, length: 20.7, cgHeight: 3.3, groundPitch: 6.5,
    gear: 'retract', gearTime: 14, massEmpty: 14130, massLoaded: 21500,
    vStall: mph(95), vStallLand: mph(84), vCruise: mph(205), vMax: mph(318), vMaxSL: mph(270), vNe: mph(350), vDive: mph(350),
    climb: fpm(1100), descent: 5, descentMax: 12, bankStd: 20, bankMax: 45, gStd: 1.8, gMax: 3.0, rollTime: 1.8,
    accelGround: 1.5, decelGround: 1.6, accelAir: 0.9, ceiling: 11000, alphaStall: 14, alphaZero: -1.0,
    loads: [null],
  },
  b18: { // Douglas B-18 Bolo (Hickam)
    name: 'Douglas B-18 Bolo', side: 'us', span: 27.28, length: 17.63, cgHeight: 2.9, groundPitch: 8.0,
    gear: 'retract', gearTime: 12, massEmpty: 7403, massLoaded: 10000,
    vStall: mph(72), vStallLand: mph(64), vCruise: mph(167), vMax: mph(216), vMaxSL: mph(200), vNe: mph(270), vDive: mph(270),
    climb: fpm(1030), descent: 5, descentMax: 12, bankStd: 20, bankMax: 45, gStd: 1.8, gMax: 3.0, rollTime: 1.6,
    accelGround: 1.6, decelGround: 1.6, accelAir: 0.9, ceiling: 7300, alphaStall: 14, alphaZero: -1.0,
    loads: [null],
  },
  a20: { // Douglas A-20A Havoc (Hickam) - tricycle undercarriage
    name: 'Douglas A-20A Havoc', side: 'us', span: 18.69, length: 14.63, cgHeight: 2.6, groundPitch: 0.0,
    gear: 'retract', gearTime: 10, massEmpty: 6827, massLoaded: 9200,
    vStall: mph(98), vStallLand: mph(88), vCruise: mph(280), vMax: mph(347), vMaxSL: mph(310), vNe: mph(420), vDive: mph(420),
    climb: fpm(2000), descent: 8, descentMax: 20, bankStd: 25, bankMax: 60, gStd: 2.5, gMax: 4.5, rollTime: 1.0,
    accelGround: 2.2, decelGround: 2.0, accelAir: 1.5, ceiling: 8600, alphaStall: 14, alphaZero: -1.0,
    loads: [null],
  },
  // ---- US Navy / Marine Corps -----------------------------------------------------------------------------
  pby: { // Consolidated PBY-5 Catalina flying boat (Kaneohe, Ford Island; 14-P-1 on the dawn patrol)
    name: 'Consolidated PBY-5 Catalina', side: 'us', span: 31.7, length: 19.47, cgHeight: 2.6, groundPitch: 2.0,
    gear: 'hull', gearTime: 8, massEmpty: 9485, massLoaded: 14400,
    vStall: mph(72), vStallLand: mph(67), vCruise: mph(117), vMax: mph(189), vMaxSL: mph(175), vNe: mph(230), vDive: mph(230),
    climb: fpm(690), descent: 4, descentMax: 10, bankStd: 18, bankMax: 40, gStd: 1.6, gMax: 3.0, rollTime: 2.0,
    accelGround: 0.9, decelGround: 2.5, accelAir: 0.7, ceiling: 4480, alphaStall: 14, alphaZero: -1.0,
    loads: ['depth_charge', null],
  },
  sbd: { // Douglas SBD-2 / SBD-3 Dauntless (Enterprise's Scouting Six and Bombing Six arriving; Ewa's VMSB-232)
    name: 'Douglas SBD Dauntless', side: 'us', span: 12.66, length: 9.96, cgHeight: 2.0, groundPitch: 11.5,
    gear: 'retract', gearTime: 9, massEmpty: 2905, massLoaded: 4245,
    vStall: mph(78), vStallLand: mph(70), vCruise: mph(152), vMax: mph(250), vMaxSL: mph(232), vNe: mph(425), vDive: mph(276),
    climb: fpm(1700), descent: 9, descentMax: 30, bankStd: 25, bankMax: 75, gStd: 4.5, gMax: 7.0, rollTime: 0.7,
    accelGround: 2.3, decelGround: 2.2, accelAir: 1.6, ceiling: 8260, alphaStall: 15, alphaZero: -1.5,
    loads: ['bomb250', null],
  },
  f4f: { // Grumman F4F-3 Wildcat (Ewa's VMF-211 rear echelon; Enterprise's VF-6 that evening)
    name: 'Grumman F4F-3 Wildcat', side: 'us', span: 11.58, length: 8.76, cgHeight: 1.9, groundPitch: 12.0,
    gear: 'retract', gearTime: 12, massEmpty: 2423, massLoaded: 3176,
    vStall: mph(78), vStallLand: mph(70), vCruise: mph(185), vMax: mph(331), vMaxSL: mph(290), vNe: mph(450), vDive: mph(450),
    climb: fpm(2300), descent: 12, descentMax: 40, bankStd: 30, bankMax: 78, gStd: 4.5, gMax: 8.0, rollTime: 0.5,
    accelGround: 2.9, decelGround: 2.3, accelAir: 2.2, ceiling: 11400, alphaStall: 15, alphaZero: -1.5,
    loads: [null],
  },
  sb2u: { // Vought SB2U-3 Vindicator (Ewa's VMSB-231)
    name: 'Vought SB2U-3 Vindicator', side: 'us', span: 12.77, length: 10.36, cgHeight: 2.0, groundPitch: 11.0,
    gear: 'retract', gearTime: 10, massEmpty: 2556, massLoaded: 4273,
    vStall: mph(74), vStallLand: mph(66), vCruise: mph(152), vMax: mph(243), vMaxSL: mph(220), vNe: mph(340), vDive: mph(300),
    climb: fpm(1070), descent: 8, descentMax: 25, bankStd: 25, bankMax: 70, gStd: 3.5, gMax: 6.0, rollTime: 0.8,
    accelGround: 1.9, decelGround: 2.1, accelAir: 1.3, ceiling: 7200, alphaStall: 15, alphaZero: -1.5,
    loads: ['bomb250', null],
  },
  // ---- civil ---------------------------------------------------------------------------------------------
  civil: { // Piper J-3 Cub / Aeronca 65TC / Interstate Cadet class light trainers flying from John Rodgers and K-T Flying Service
    name: 'Light civil aircraft (Piper Cub class)', side: 'civ', span: 10.74, length: 6.83, cgHeight: 1.25, groundPitch: 12.0,
    gear: 'fixed', gearTime: 0, massEmpty: 345, massLoaded: 550,
    vStall: mph(38), vStallLand: mph(38), vCruise: mph(75), vMax: mph(87), vMaxSL: mph(87), vNe: mph(122), vDive: mph(122),
    climb: fpm(450), descent: 3, descentMax: 8, bankStd: 25, bankMax: 60, gStd: 2.0, gMax: 3.8, rollTime: 0.8,
    accelGround: 1.4, decelGround: 1.8, accelAir: 0.8, ceiling: 3500, alphaStall: 15, alphaZero: -1.5,
    loads: [null],
  },
};

// ---- variants and the types that only ever stand on the ground / ride at a mooring in this plan ---------------------------
// (plan.parked uses the aircraft system's type ids; every id it can draw has a record here so that validate.js can
//  judge spans, undercarriage kinds and - should one of them ever fly - envelopes.)
PERF.b17d = PERF.b17;                                                   // B-17C / D: the shark-fin tail (Hickam's own; half of the arriving flight)
PERF.b17e = { ...PERF.b17, name: 'Boeing B-17E Flying Fortress', length: 22.5, massEmpty: 14600, massLoaded: 22200, vMax: mph(317) };   // the big fin, tail guns, power turrets
PERF.cub = PERF.civil;
PERF.os2u = { // Vought OS2U-3 Kingfisher on wheels / beaching gear (Ford Island: battleship observation squadrons ashore)
  name: 'Vought OS2U Kingfisher', side: 'us', span: 10.95, length: 10.31, cgHeight: 2.2, groundPitch: 9.0,
  gear: 'fixed', gearTime: 0, massEmpty: 1870, massLoaded: 2722,
  vStall: mph(62), vStallLand: mph(55), vCruise: mph(119), vMax: mph(164), vMaxSL: mph(157), vNe: mph(250), vDive: mph(250),
  climb: fpm(960), descent: 5, descentMax: 15, bankStd: 25, bankMax: 60, gStd: 3.0, gMax: 5.0, rollTime: 0.9,
  accelGround: 1.6, decelGround: 2.0, accelAir: 1.0, ceiling: 3960, alphaStall: 15, alphaZero: -1.5,
  loads: [null],
};
PERF.soc = { // Curtiss SOC-3 Seagull biplane (Ford Island: cruiser scouting squadrons ashore)
  name: 'Curtiss SOC Seagull', side: 'us', span: 10.97, length: 9.58, cgHeight: 2.3, groundPitch: 9.0,
  gear: 'fixed', gearTime: 0, massEmpty: 1718, massLoaded: 2466,
  vStall: mph(56), vStallLand: mph(52), vCruise: mph(133), vMax: mph(165), vMaxSL: mph(157), vNe: mph(240), vDive: mph(240),
  climb: fpm(915), descent: 5, descentMax: 15, bankStd: 25, bankMax: 60, gStd: 3.0, gMax: 5.0, rollTime: 0.9,
  accelGround: 1.6, decelGround: 2.0, accelAir: 1.0, ceiling: 4540, alphaStall: 15, alphaZero: -1.5,
  loads: [null],
};
PERF.j2f = { // Grumman J2F Duck utility amphibian (Ford Island's utility squadrons, Ewa)
  name: 'Grumman J2F Duck', side: 'us', span: 11.89, length: 10.36, cgHeight: 2.4, groundPitch: 8.0,
  gear: 'retract', gearTime: 12, massEmpty: 2000, massLoaded: 3050,
  vStall: mph(65), vStallLand: mph(58), vCruise: mph(150), vMax: mph(190), vMaxSL: mph(180), vNe: mph(260), vDive: mph(260),
  climb: fpm(1330), descent: 6, descentMax: 16, bankStd: 25, bankMax: 60, gStd: 3.0, gMax: 5.0, rollTime: 0.9,
  accelGround: 1.8, decelGround: 2.0, accelAir: 1.1, ceiling: 6100, alphaStall: 15, alphaZero: -1.5,
  loads: [null],
};

/** External ordnance loads: mass (kg) and the fraction of top speed / climb lost while carried (drag + weight, est). */
export const LOADS = {
  torpedo:      { mass: 838, speedLoss: 0.10, climbLoss: 0.30, name: 'Type 91 Mod 2 aerial torpedo' },
  bomb800:      { mass: 797, speedLoss: 0.08, climbLoss: 0.28, name: 'Type 99 No. 80 Mk 5 armour-piercing bomb' },
  bomb250:      { mass: 250, speedLoss: 0.05, climbLoss: 0.12, name: 'Type 98 No. 25 / Type 99 No. 25 bomb' },
  bomb60:       { mass: 120, speedLoss: 0.03, climbLoss: 0.06, name: 'Type 97 No. 6 land bombs (pair)' },
  depth_charge: { mass: 300, speedLoss: 0.03, climbLoss: 0.06, name: 'Mk 17 depth bombs' },
};

// Peak roll rate (deg/s) the drawn bank schedule is limited to (flightkit_flight.js bankChunk), est: fighters 130-150 at
// the 150-250 kn they fight at, dive and torpedo bombers 65-75, twin-engined and float types 45-55, four-engined bombers and
// flying boats about 30.
const ROLL = { a6m: 140, p40: 135, p36: 150, f4f: 130, d3a: 75, sbd: 75, sb2u: 70, b5n: 65, a20: 55, e13a: 45, civil: 60, os2u: 50, soc: 50, j2f: 50, b17: 32, b17e: 32, b18: 34, pby: 30 };
for (const k in ROLL) PERF[k].rollRate = ROLL[k];

export const TYPES = Object.keys(PERF);

/** Performance record of a type (throws on an unknown type so that typos surface at build time). */
export function perfOf(type) {
  const p = PERF[type];
  if (!p) throw new Error(`[perf] unknown aircraft type "${type}" (known: ${TYPES.join(', ')})`);
  return p;
}

const loadOf = (load) => (load && LOADS[load]) || null;

/** All-up mass with an external load (kg). */
export function massWith(type, load = null) {
  const p = perfOf(type), l = loadOf(load);
  return p.massLoaded + (l ? l.mass : 0);
}

/** Stall speed (m/s) with an external load; `flaps` selects the landing configuration.  Vs scales with sqrt(weight). */
export function stallSpeed(type, load = null, flaps = false) {
  const p = perfOf(type);
  return (flaps ? p.vStallLand : p.vStall) * Math.sqrt(massWith(type, load) / p.massLoaded);
}

/** Air density ratio of the standard atmosphere at altitude (m). */
export function sigma(alt) { return Math.pow(Math.max(0.2, 1 - 2.25577e-5 * Math.max(0, alt)), 4.25588); }

/** Maximum level true airspeed (m/s) at altitude with a load: blends the sea-level and best-altitude figures. */
export function maxSpeed(type, load = null, alt = 0) {
  const p = perfOf(type), l = loadOf(load);
  const k = Math.min(1, Math.max(0, alt / 4000));
  return (p.vMaxSL + (p.vMax - p.vMaxSL) * k) * (1 - (l ? l.speedLoss : 0));
}

/** Normal cruise true airspeed with a load (m/s). */
export function cruiseSpeed(type, load = null) {
  const p = perfOf(type), l = loadOf(load);
  return p.vCruise * (1 - (l ? l.speedLoss * 0.5 : 0));
}

/** Lowest speed the kit will plan for sustained flight (m/s): 1.2 x stall. */
export function minSpeed(type, load = null) { return 1.2 * stallSpeed(type, load); }

/** Approach speed over the fence / in the groove (m/s): 1.25 x landing stall. */
export function approachSpeed(type, load = null) { return 1.25 * stallSpeed(type, load, true); }

/** Lift-off airspeed (m/s): 1.12 x stall at take-off weight (carrier practice; 1.15 on a runway). */
export function liftoffSpeed(type, load = null, k = 1.12) { return k * stallSpeed(type, load); }

/** Rate of climb (m/s) at altitude with a load. */
export function climbRate(type, load = null, alt = 0) {
  const p = perfOf(type), l = loadOf(load);
  return p.climb * (1 - (l ? l.climbLoss : 0)) * Math.max(0.05, 1 - Math.max(0, alt) / (p.ceiling * 1.05));
}

/** Mean ground acceleration during the take-off roll with a load (m/s^2): thrust is fixed, mass grows. */
export function groundAccel(type, load = null) {
  const p = perfOf(type);
  return p.accelGround * p.massLoaded / massWith(type, load);
}

/**
 * Take-off run on a carrier deck (m).
 * @param {string} type
 * @param {string|null} load
 * @param {number} wod  wind over deck (m/s): ship speed + head wind component along the deck
 * @returns {{ run:number, liftoff:number, deckSpeed:number, time:number, accel:number }}
 *   run = deck run to lift-off; liftoff = airspeed at lift-off; deckSpeed = speed relative to the deck at lift-off
 */
export function deckRun(type, load = null, wod = 0) {
  const vLo = liftoffSpeed(type, load, 1.12), a = groundAccel(type, load);
  const vd = Math.max(vLo - wod, 6);
  return { run: (vd * vd) / (2 * a), liftoff: vLo, deckSpeed: vd, time: vd / a, accel: a };
}

/** Take-off run on a runway (m) with a head wind component (m/s). */
export function runwayRun(type, load = null, headwind = 0) {
  const vLo = liftoffSpeed(type, load, 1.15), a = groundAccel(type, load) * 0.93; // rolling resistance of grass / coral
  const vg = Math.max(vLo - headwind, 6);
  return { run: (vg * vg) / (2 * a), liftoff: vLo, groundSpeed: vg, time: vg / a, accel: a };
}

/** Landing roll (m) from touchdown at ground speed v (m/s). */
export function landingRoll(type, v) {
  const p = perfOf(type);
  return { run: (v * v) / (2 * p.decelGround), time: v / p.decelGround, decel: p.decelGround };
}

// ---- turning flight ---------------------------------------------------------------------------------------
const DEG = Math.PI / 180;
/** Radius (m) of a level coordinated turn at speed v (m/s) and bank (deg). */
export const turnRadius = (v, bankDeg) => (v * v) / (G * Math.tan(Math.max(1, Math.abs(bankDeg)) * DEG));
/** Bank (deg) of a level coordinated turn at speed v on radius R. */
export const bankForTurn = (v, R) => Math.atan((v * v) / (G * Math.max(1, R))) / DEG;
/** Load factor of a level coordinated turn at a bank angle. */
export const loadFactor = (bankDeg) => 1 / Math.cos(Math.abs(bankDeg) * DEG);
/** Rate of turn (deg/s) at speed v and bank. */
export const turnRate = (v, bankDeg) => (G * Math.tan(Math.abs(bankDeg) * DEG)) / Math.max(1, v) / DEG;
/** Steepest bank the type can hold in level flight at speed v without stalling or exceeding gStd (deg). */
export function maxBankAt(type, load, v, g = null) {
  const p = perfOf(type), vs = stallSpeed(type, load);
  const nAvail = Math.min(g || p.gStd, Math.max(1.02, (v / vs) * (v / vs) * 0.92));
  return Math.min(p.bankMax, Math.acos(1 / nAvail) / DEG);
}
/** Radius of a pull-up / pull-out arc in the vertical plane at speed v with load factor n felt at the bottom (m). */
export const pullRadius = (v, n) => (v * v) / (G * Math.max(0.2, n - 1));

/**
 * Body angle of attack (deg, nose above the flight path) for a speed and load factor: lift coefficient scales
 * with n * (Vs / V)^2.  Gives the nose-high attitude of an approach or a hard pull and the flat attitude of fast cruise.
 */
export function angleOfAttack(perf, v, n = 1, vStall = perf.vStall) {
  const cl = Math.min(1.05, Math.max(-0.5, n) * (vStall * vStall) / Math.max(25, v * v));
  return perf.alphaZero + (perf.alphaStall - perf.alphaZero) * cl;
}

/** Printable table of the main figures (knots / metres) for the README and the node check. */
export function perfTable() {
  const kn = (v) => (v / KT).toFixed(0).padStart(4);
  const rows = ['type    stall cruise  vmax  vNe  vDive climb  gStd gMax bank  deckRun@20m/s runway'];
  for (const t of TYPES) {
    const p = PERF[t];
    const d = deckRun(t, p.loads[0], 20), r = runwayRun(t, p.loads[0], 0);
    rows.push(`${t.padEnd(7)} ${kn(p.vStall)}  ${kn(p.vCruise)}  ${kn(p.vMax)} ${kn(p.vNe)}  ${kn(p.vDive)} ${p.climb.toFixed(1).padStart(5)}  ${p.gStd.toFixed(1)}  ${p.gMax.toFixed(1)}  ${String(p.bankMax).padStart(3)}   ${d.run.toFixed(0).padStart(5)} m (${p.loads[0] || 'clean'})  ${r.run.toFixed(0).padStart(4)} m`);
  }
  return rows.join('\n');
}
