// Explosion library: one recipe per battle-plan Impact kind (ARCHITECTURE section 7).
// A recipe turns an Impact into emitter definitions (particles.js), decals and a light flash whose appearance
// is a pure function of (sim time - impact.t).  No recipe keeps state; nothing here runs per frame.
//
// Size convention (Impact.size): 1 = 250 kg bomb, 2 = 800 kg bomb, 2.5 = torpedo, 15 = Shaw, 40 = Arizona.
// Linear dimensions scale with k = size^0.68 (fits the 250 kg ~55 m / 800 kg ~90 m water columns).
import { MODE } from './particles.js';
import { TILE } from './atlas.js';
import { DECAL } from './decals.js';
import { COLOR, FIRE_LIGHT, FLASH_LIGHT, mix3, mul3, buildFire } from './presets.js';

// =====================================================================================================
// TUNING (heights in metres for size 1 unless noted)
// =====================================================================================================
export const EXPLOSION_TUNING = {
  sizeExp: 0.68,
  waterColumnH: 55,          // 250 kg bomb in water: apex of the column
  torpedoColumnH: 42,        // x k(2.5) = 78 m against the hull
  depthChargeH: 30,
  shellSplashH: 55,          // same law as bombs, shells arrive with size ~0.2-0.6
  sprayDrag: 1.3, sprayGravity: 9.8,
  bombFireball: 13,          // fireball radius of a 250 kg bomb on a ship (m)
  groundFountainH: 34,       // coral / earth fountain height
  crashFireball: 10,          // r5: fuel fireball of a single-engine aircraft crashing on land (m; was 15)
  crashFireballWater: 6,      // r5: ... into the water: the splash leads, the fuel flashes briefly
  shockSpeed: 340,           // m/s, pressure wave across the water (magazine explosions)
  magazineHeroSize: 28,      // size >= this: "Arizona" choreography; below: "Shaw" fan of streamers
  magazineFanSize: 10,       // size below this: a secondary explosion (large bomb-hit recipe)
  linger: { bomb_hit: 75, bomb_ground: 45, bomb_water: 26, shell_splash: 20, torpedo_hit: 60, depth_charge: 40, aircraft_crash: 130, magazine_explosion: 320, ramming: 40 },
};

/**
 * Timing hooks of the Arizona-style magazine explosion, seconds after Impact.t (for ships / audio / director / people).
 *   flash        white flash forward of the bridge
 *   hullLift     the forward hull heaves up and drops back (ships system)
 *   fireball     fireball fully erupted
 *   shockAt(r)   arrival of the pressure wave at r metres
 *   cloud300     the mushrooming cloud top passes ~300 m
 *   debris       burning debris coming down around the ship (Ford Island, Tennessee, West Virginia, Vestal)
 *   column       the permanent oil-smoke column has taken over
 */
export const MAGAZINE_TIMELINE = {
  flash: [0, 0.3], hullLift: [0.05, 1.1], fireball: 1.5, cloud300: 7, debris: [2.5, 14], column: 40,
  shockAt: (r) => r / EXPLOSION_TUNING.shockSpeed,
};

const UP = [0, 1, 0];
const HALF_PI = Math.PI / 2;

/** Launch speed that reaches apex height H under gravity g with linear drag k. */
export function launchSpeed(H, k, g) {
  let lo = 0, hi = 2000;
  for (let i = 0; i < 40; i++) {
    const v = 0.5 * (lo + hi);
    const apex = v / k - (g / (k * k)) * Math.log(1 + v * k / g);
    if (apex < H) lo = v; else hi = v;
  }
  return 0.5 * (lo + hi);
}

const sizeK = (imp) => Math.pow(Math.max(0.05, imp.size != null ? imp.size : 1), EXPLOSION_TUNING.sizeExp);

// ---- building blocks ---------------------------------------------------------------------------------
function flash(T, r, power = 1, dt = 0, o = {}) {
  // o.ragged (fs3): lumpy billow tiles instead of the smooth glow, smaller and scattered - a huge flash read as a smooth white dome
  const rg = !!o.ragged;
  return {
    mode: MODE.BURST, t0: T + dt, count: rg ? 32 : 16, life: rg ? 0.3 : 0.22, radius: (rg ? 0.45 : 0.25) * r, srcHeight: 0.2 * r, dir: UP, cone: Math.PI, speed: [0, (rg ? 0.9 : 0.6) * r], drag: 4,
    size: (rg ? 0.3 : 0.55) * r, sizeGrow: (rg ? 0.5 : 0.9) * r, sizeTau: 0.07, sizeVar: rg ? 0.5 : 0.3, tile0: rg ? TILE.PUFF : TILE.GLOW, tiles: rg ? TILE.PUFFS : 1, roll: rg ? 3 : 0,
    colA: [0, 0, 0], colB: [0, 0, 0], emis: mul3([14, 9.5, 4.5], power), emisTau: 0.075, alpha: 1, fadeIn: 0.008, fadeOut: 0.7, additive: 1, shadow: 0, sortBias: 2 * r, lod: 0,
  };
}
/** Rolling fireball that cools into dark smoke.  r = final radius, rise = how far it lifts, burn = emissive decay (s). */
function fireball(T, r, o = {}) {
  const burn = o.burn || 0.5, life = o.life || 2.6 + burn * 2;
  return {
    mode: MODE.BURST, t0: T + (o.dt || 0), count: o.count || 48, life, delay: o.delay != null ? o.delay : 0.12,
    radius: 0.25 * r, srcHeight: 0.3 * r, dir: o.dir || UP, cone: o.cone != null ? o.cone : 1.35, coneMin: o.coneMin || 0,
    speed: [0.2 * r * (o.drag || 3), 1.0 * r * (o.drag || 3)], speedPow: 1.3, drag: o.drag || 3, gravity: 0,
    rise: o.rise != null ? o.rise : 2 * r, riseTau: o.riseTau || 2.2, wind: 0.6, windTau: 2.5, betaH: o.betaH != null ? o.betaH : 0.12, betaX: 0.05,
    size: 0.22 * r, sizeGrow: 0.42 * r, sizeTau: 0.45 + 0.3 * burn, sizeVar: 0.45, sizeK: 0.5,
    colA: o.colA || COLOR.oilYoung, colB: o.colB || COLOR.oilOld, colTau: 4, alpha: 0.96,
    emis: o.emis || [7, 2.0, 0.26], emisTau: burn, fadeIn: 0.03, fadeOut: 0.5, erode: 0.35,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 2.6, shadow: 0.6, glow: mul3(FIRE_LIGHT, 1.5), glowH: 1.5 * r, floorY: o.floorY, sortBias: 0.5 * r,
  };
}
/** Smoke ball left by an explosion: rises, shears with the wind, thins out. */
function smokeBall(T, r, o = {}) {
  const life = o.life || 55;
  return {
    mode: MODE.BURST, t0: T + (o.dt != null ? o.dt : 0.25), count: o.count || 48, life, delay: o.delay != null ? o.delay : 0.5,
    radius: 0.4 * r, srcHeight: 0.5 * r, dir: UP, cone: 1.5, speed: [0.25 * r, 1.1 * r], drag: 1.6,
    rise: o.rise != null ? o.rise : 4.5 * r, riseTau: o.riseTau || 9, wInf: 0.22, wind: 1, windTau: 4, betaH: 0.24, betaX: 0.09, flat: 0.8, turb: 0.4,
    size: 0.45 * r, sizeK: 0.6, sizeGrow: 0.6 * r, sizeTau: 3, sizeVar: 0.3,
    colA: o.colA || lin5(COLOR.oilYoung, COLOR.structYoung, 0.25), colB: o.colB || lin5(COLOR.oilOld, COLOR.structOld, 0.4), colTau: 25,
    alpha: o.alpha != null ? o.alpha : 0.86, fadeIn: 0.35, fadeOut: 0.55, densRef: 2.0 * r, erode: 0.45,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 1.2, shadow: 0.7, floorY: o.floorY,
  };
}
const lin5 = (a, b, t) => mix3(a, b, t);
/** deterministic 0..1 variate number i of an impact (c.seed): per-event variety without Math.random */
const vary = (seed, i) => { const x = Math.sin((seed + 1.618 * i) * 12.9898 + i * 78.233) * 43758.5453; return x - Math.floor(x); };
/** Fast debris with smoke trails and burning heads.  n = number of streamers. */
function streamers(T, n, v0, v1, o = {}) {
  const segs = o.segs || 2;       // 16-particle blocks per streamer: the arc is drawn by 16 * segs - 1 trail puffs
  return {
    mode: MODE.STREAMER, t0: T + (o.dt || 0), count: n * 16 * segs, segs, life: o.trailLife || 3.2, trailT: o.flight || 3, delay: o.delay || 0.08, headSize: o.head || 0.7,
    radius: o.radius || 1, srcHeight: o.radius || 1, dir: o.dir || UP, cone: o.cone != null ? o.cone : 1.35, coneMin: o.coneMin != null ? o.coneMin : 0.15,
    speed: [v0, v1], speedPow: o.speedPow || 1, gravity: 9.8, drag: o.drag || 0.25,
    rise: o.trailRise || 3, riseTau: 3, wind: 0.8, windTau: 1.5, betaH: 0.3, betaX: 0.1, turb: o.turb != null ? o.turb : 0.3, trailSkip: o.skip || 0,
    size: o.size || 0.8, sizeGrow: o.grow || 2.4, sizeTau: o.growTau || 1.6, sizeVar: 0.35,
    colA: o.colA || lin5(COLOR.structYoung, COLOR.oilYoung, 0.5), colB: o.colB || COLOR.structOld, colTau: 2, alpha: o.alpha != null ? o.alpha : 0.5,
    emis: o.emis || [3.2, 1.1, 0.2], emisTau: o.emisTau || 0.25, fadeIn: 0.04, fadeOut: 0.8, erode: 0.6,
    tile0: o.tile0 != null ? o.tile0 : TILE.PUFF, tiles: o.tiles || TILE.PUFFS, roll: o.roll != null ? o.roll : 1.5, shadow: 0.5, floorY: o.floorY, sortBias: o.sortBias || 0, lod: 0,
    keys: o.keys || null,    // r7b: intensity at a trail puff's birth (emission, size 0.6-1, alpha): a fragment's trail thins as it burns out
  };
}
function sparks(T, n, v0, v1, o = {}) {
  return {
    mode: MODE.BURST, t0: T + (o.dt || 0), count: n, life: o.life || 1.1, delay: o.delay || 0.06, radius: o.radius || 1, srcHeight: o.radius || 1,
    dir: o.dir || UP, cone: o.cone != null ? o.cone : 1.5, speed: [v0, v1], gravity: 9.8, drag: o.drag || 0.9,
    size: o.size || 0.2, sizeVar: 0.5, stretch: o.streak != null ? -o.streak : -0.035, tile0: TILE.SPARK, tiles: 1, roll: 0,
    colA: [0, 0, 0], colB: [0, 0, 0], emis: o.emis || [13, 6.5, 1.5], emisTau: o.emisTau || 0.6, alpha: 1, fadeIn: 0.01, fadeOut: 0.5, additive: 1, shadow: 0,
    floorY: o.floorY, sortBias: o.sortBias || 3, lod: 0.7,
  };
}
/** Dark solid fragments (plating, earth clods, planking) tumbling on ballistic arcs. */
function chunks(T, n, v0, v1, o = {}) {
  return {
    mode: MODE.BURST, t0: T, count: n, life: o.life || 4.5, delay: 0.05, radius: o.radius || 1, dir: UP, cone: o.cone != null ? o.cone : 1.0, coneMin: 0.1,
    speed: [v0, v1], gravity: 9.8, drag: o.drag || 0.15, size: o.size || 0.3, sizeVar: 0.6, tile0: TILE.DEBRIS, tiles: 1, roll: 7,
    // motion-blurred (a fragment at 100 m/s is a short dark dash on film, not a dot); no count LOD: the LOD's compensating
    // size-up turned a far shower of fragments into arcs of round black dots
    stretch: o.streak != null ? -o.streak : -0.025,
    colA: o.col || COLOR.debrisDark, colB: o.col || COLOR.debrisDark, alpha: 1, fadeIn: 0.01, fadeOut: 0.08, shadow: 0.3, floorY: o.floorY, lod: 0,
  };
}
/** A column of water thrown up: narrow core + feathered outer spray, rising, hanging and collapsing. */
function waterColumn(T, H, r, o = {}) {
  const X = EXPLOSION_TUNING, k = X.sprayDrag, g = X.sprayGravity;
  const v = launchSpeed(H, k, g);
  const colA = mix3(COLOR.waterWhite, COLOR.waterMud, o.dirty || 0), colB = mix3(COLOR.waterWhite, COLOR.waterGrey, 0.35 + 0.4 * (o.dirty || 0));
  const dir = o.dir || UP, floorY = o.floorY != null ? o.floorY : 0;
  const base = {
    mode: MODE.BURST, t0: T + (o.dt || 0), dir, gravity: g, drag: k, wind: 0.45, windTau: 3, betaH: 0, betaX: 0.05,
    colA, colB, colTau: 3, fadeIn: 0.04, shadow: 0.5, floorY, tile0: TILE.DUST, tiles: 1, roll: 0.4,
  };
  const n = o.count || 64;
  return [
    // core jet
    { ...base, count: n, life: 10.5 + 0.04 * H, delay: 0.3 + 0.004 * H, radius: r, cone: 0.1, speed: [0.38 * v, v], speedPow: 0.75,
      size: 0.75 * r + 0.5, sizeGrow: 1.5 * r + 0.035 * H, sizeTau: 2.2, sizeLin: 0.05 * r, sizeVar: 0.3, stretch: 2.4, alpha: 0.96, fadeOut: 0.42, densRef: 2.6 * r + 0.07 * H, erode: 0.55,
      tile0: TILE.SPRAY, tiles: 1 },
    // feathered outer spray, falls back as a curtain
    { ...base, count: Math.max(16, n >> 1), life: 9.5 + 0.04 * H, delay: 0.5, radius: 1.3 * r, cone: 0.3, coneMin: 0.08, speed: [0.25 * v, 0.72 * v],
      size: 0.8 * r + 0.5, sizeGrow: 2.2 * r + 0.03 * H, sizeTau: 2.5, sizeVar: 0.35, stretch: 1.8, alpha: 0.7, fadeOut: 0.6, densRef: 2.5 * r + 0.05 * H, erode: 0.6,
      tile0: TILE.DUST, tiles: 1 },
    // crown thrown out low around the base
    { ...base, count: Math.max(16, n >> 1), life: 3.6, delay: 0.25, radius: 1.2 * r, cone: 1.3, coneMin: 0.75, speed: [0.12 * v, 0.34 * v],
      size: 0.7 * r + 0.4, sizeGrow: 1.6 * r, sizeTau: 1.2, sizeVar: 0.35, stretch: 1.6, alpha: 0.85, fadeOut: 0.6, densRef: 3 * r, erode: 0.5, tile0: TILE.SPRAY, tiles: 1 },
    // mist left hanging when the column collapses
    { ...base, t0: T + (o.dt || 0) + 2.2 + 0.012 * H, count: Math.max(16, n >> 1), life: 13 + 0.05 * H, delay: 3.2, radius: 2.8 * r, srcHeight: 0.25 * H, dir: UP, cone: HALF_PI, coneMin: 1.1,
      speed: [0.6 * r, 2.2 * r], gravity: 0.6, drag: 0.7, rise: 3, riseTau: 8, wind: 1, windTau: 3,
      size: 2.2 * r, sizeGrow: 3.5 * r + 0.05 * H, sizeTau: 5, sizeVar: 0.3, alpha: 0.42, fadeIn: 1.3, fadeOut: 0.65, densRef: 8 * r, erode: 0.5,
      tile0: TILE.WISP, tiles: TILE.WISPS, colA: colB, shadow: 0.3 },
  ];
}
const foamRing = (T, pos, R, life, seed, o = {}) => ({ type: DECAL.FOAM, pos: [pos[0], o.y != null ? o.y : 0, pos[2]], radius: R, t0: T + (o.dt || 0), life, seed,
  params: [o.tau || 2.2, o.patch != null ? o.patch : 0.55], color: o.color || COLOR.foam, alpha: o.alpha != null ? o.alpha : 0.85 });
/** Light of a fireball on the water around it (additive, HDR colour). */
const glowDecal = (T, pos, R, seed, o = {}) => ({ type: DECAL.GLOW, pos: [pos[0], o.y != null ? o.y : 0, pos[2]], radius: R, t0: T, life: (o.tau || 2) * 7, seed,
  params: [o.tau || 2, o.rise || 0.12, 0, 0], color: o.color || [2.5, 0.8, 0.12], alpha: o.alpha != null ? o.alpha : 0.5 });
const scorch = (T, pos, R, seed, alpha = 0.8) => ({ type: DECAL.SCORCH, pos: [pos[0], pos[1], pos[2]], radius: R, t0: T, life: 0, seed, params: [0, 0, 0, 0], color: COLOR.scorch, alpha });
const shockRing = (T, pos, maxR, seed, o = {}) => ({ type: DECAL.SHOCK, pos: [pos[0], o.y != null ? o.y : 0, pos[2]], radius: maxR, t0: T, life: maxR / (o.speed || EXPLOSION_TUNING.shockSpeed) + 1, seed,
  params: [o.speed || EXPLOSION_TUNING.shockSpeed, o.width || 9, maxR, 0], color: COLOR.foam, alpha: o.alpha != null ? o.alpha : 0.5 });
/** Transient smoke source after a hit: a short-lived plume with an intensity envelope. */
function afterSmoke(T, r, dur, H, o = {}) {
  const f = buildFire({ kind: o.kind || 'ship', t0: T + (o.dt || 0.6), t1: T + dur, radius: r, smoke: o.smoke != null ? o.smoke : 0.9, plume: H,
    intensity: [[T + (o.dt || 0.6), 0], [T + (o.dt || 0.6) + 1.5, 1], [T + dur * 0.45, 0.7], [T + dur, 0]] }, { floorY: o.floorY });
  const e = f.emitters[0];
  e.life = Math.min(e.life, o.life || 70); e.octaves = Math.min(e.octaves, 4); e.count = 32; e.glow = [0, 0, 0]; e.emis = [0, 0, 0];
  return e;
}

// ---- recipes -----------------------------------------------------------------------------------------
const RECIPES = {
  bomb_hit(imp, c) {
    const T = imp.t, k = sizeK(imp), r = EXPLOSION_TUNING.bombFireball * k, onGround = imp.surface === 'building' || imp.surface === 'ground';
    const e = [
      smokeBall(T, r, { floorY: c.floorY, count: 48 }),
      fireball(T, r, { floorY: c.floorY, burn: 0.45 }),
      streamers(T, 10, 20 * Math.sqrt(k), 68 * Math.sqrt(k), { floorY: c.floorY, head: 0.6 * k, size: 0.7 * k, grow: 2.2 * k }),
      chunks(T, 32, 14, 55 * Math.sqrt(k), { floorY: c.floorY, size: 0.28 * k }),
      sparks(T, 48, 18, 75, { floorY: c.floorY }),
      flash(T, r),
    ];
    if (onGround) e.unshift(dustCloud(T, 0.7 * k, c.floorY, COLOR.dustCoral));
    return { emitters: e, decals: imp.surface === 'ground' ? [scorch(T, imp.pos, 7 * k, c.seed)] : [],
      light: { color: FLASH_LIGHT, radius: r, height: 0.5 * r, flash: { t0: T, power: 2.2e4 * k * k, tau: 0.1 } } };
  },

  bomb_ground(imp, c) {
    const T = imp.t, k = sizeK(imp), H = EXPLOSION_TUNING.groundFountainH * k;
    const v = launchSpeed(H, 1.5, 6);
    const earth = c.soil === 'earth' ? COLOR.dustEarth : mix3(COLOR.dustEarth, COLOR.dustCoral, 0.55);
    const e = [
      dustCloud(T, k, c.floorY, COLOR.dustCoral),
      // the fountain of pulverised coral / soil
      { mode: MODE.BURST, t0: T, count: 96, life: 9, delay: 0.22, radius: 2.4 * k, dir: UP, cone: 0.45, speed: [0.3 * v, v], speedPow: 1.1, gravity: 6, drag: 1.5,
        rise: 5, riseTau: 5, wind: 1, windTau: 2.5, betaH: 0.2, betaX: 0.1,
        size: 1.4 * k, sizeGrow: 5.2 * k, sizeTau: 1.9, sizeLin: 0.25 * k, sizeVar: 0.4, stretch: 2.3,
        colA: earth, colB: COLOR.dustOld, colTau: 3, alpha: 0.92, fadeIn: 0.04, fadeOut: 0.55, densRef: 11 * k, erode: 0.5,
        tile0: TILE.DUST, tiles: 1, roll: 0.8, shadow: 0.65, floorY: c.floorY },
      // dark smoke of the burst itself
      smokeBall(T, 7 * k, { floorY: c.floorY, count: 32, life: 30, rise: 22 * k, alpha: 0.6 }),
      fireball(T, 6 * k, { floorY: c.floorY, count: 16, burn: 0.22, life: 1.3 }),
      chunks(T, 48, 10, 46 * Math.sqrt(k), { floorY: c.floorY, size: 0.3 * k, col: mul3(earth, 0.5), cone: 0.9 }),
      flash(T, 8 * k, 0.7),
    ];
    return { emitters: e, decals: [scorch(T, imp.pos, 8.5 * k, c.seed)],
      light: { color: FLASH_LIGHT, radius: 6 * k, height: 2, flash: { t0: T, power: 1.4e4 * k * k, tau: 0.1 } } };
  },

  bomb_water(imp, c) {
    // fs3: no two columns alike (a stick of near misses rose as identical white columns side by side, a 'picket fence'): height
    // x0.7-1.25 (fuse delay, depth of the burst), width x0.8-1.2, the rise 0-0.35 s late, the jet leaning up to ~8 deg
    const T = imp.t, k = sizeK(imp), H = EXPLOSION_TUNING.waterColumnH * k * (0.7 + 0.55 * vary(c.seed, 1));
    const wy = c.waterY || 0, la = 0.14 * vary(c.seed, 4), az = 6.2832 * vary(c.seed, 5);
    return { emitters: waterColumn(T, H, 2.3 * k * (0.8 + 0.4 * vary(c.seed, 2)), { dirty: 0.12 + 0.14 * vary(c.seed, 6), floorY: wy, count: 64, dt: 0.35 * vary(c.seed, 3), dir: [Math.sin(la) * Math.cos(az), Math.cos(la), Math.sin(la) * Math.sin(az)] }).map((d) => (wy ? { ...d, offset: [0, wy - imp.pos[1], 0] } : d)),
      decals: [foamRing(T, imp.pos, 17 * k, 40, c.seed, { y: wy })], light: null };
  },

  shell_splash(imp, c) {
    const T = imp.t, k = sizeK(imp), H = EXPLOSION_TUNING.shellSplashH * k * (0.75 + 0.5 * vary(c.seed, 1));
    const wy = c.waterY || 0;
    return { emitters: waterColumn(T, H, 2.0 * k * (0.85 + 0.3 * vary(c.seed, 2)), { dirty: 0.1, floorY: wy, count: 32 }).map((d) => (wy ? { ...d, offset: [0, wy - imp.pos[1], 0] } : d)),
      decals: [foamRing(T, imp.pos, 14 * k, 26, c.seed, { y: wy })], light: null };
  },

  torpedo_hit(imp, c) {
    const T = imp.t, k = sizeK(imp), H = EXPLOSION_TUNING.torpedoColumnH * k;
    const e = [
      // dark oil smoke out of the torpedo hole: it shows as the column falls back, behind the water, not as a black core inside it
      // r5: a SHORT, LOW grey-brown haze of spray, mud and oil (was a 42 s, 80 m brown-black column: the Row read as burning at
      // 07:57 although the plan has no fire there before 08:10; the Japanese photograph shows white water and spreading oil).  It stays
      // below the masthead and is gone in about 20 s; the black columns are the plan's fires.
      { ...afterSmoke(T, 4.2 * k, 19, 24, { floorY: 0, dt: 2.6, smoke: 0.42, life: 20 }), sortBias: -10 },
      // oil-brown inner column: fuel oil and mud blown out of the torpedo hole
      ...waterColumn(T, 0.62 * H, 1.9 * k, { dirty: 0.9, floorY: 0, count: 32 }).slice(0, 1).map((d) => ({ ...d, colA: mix3(COLOR.oilBrown, COLOR.waterMud, 0.5), colB: mix3(COLOR.oilBrown, COLOR.waterGrey, 0.6), alpha: 0.55, shadow: 0.5, sortBias: -6 })),
      ...waterColumn(T, H, 2.4 * k, { dirty: 0.42, floorY: 0, count: 64 }),
      // spray curtain raining back on the deck
      { mode: MODE.BURST, t0: T + 1.2, count: 48, life: 9, delay: 2.5, radius: 7 * k, srcHeight: 0.55 * H, offset: [0, 0.3 * H, 0], dir: UP, cone: 1.2, speed: [1, 7], gravity: 9.8, drag: 0.55, wind: 0.6, windTau: 2,
        size: 1.4 * k, sizeGrow: 2.5 * k, sizeTau: 3, sizeVar: 0.4, stretch: 2.8, colA: mix3(COLOR.waterWhite, COLOR.waterMud, 0.3), colB: COLOR.waterGrey, alpha: 0.4, fadeIn: 0.5, fadeOut: 0.5,
        densRef: 6 * k, erode: 0.6, tile0: TILE.SPRAY, tiles: 1, shadow: 0.3, floorY: 0 },
    ];
    return { emitters: e, decals: [foamRing(T, imp.pos, 24 * k, 55, c.seed, { color: mix3(COLOR.foam, COLOR.oilBrown, 0.25) }), shockRing(T, imp.pos, 140, c.seed, { alpha: 0.3, width: 5 })],
      light: { color: FLASH_LIGHT, radius: 5 * k, height: 3, flash: { t0: T, power: 6e3 * k * k, tau: 0.1 } } };
  },

  depth_charge(imp, c) {
    const depth = Math.max(0, -(imp.pos[1] || 0)), dk = Math.min(1, Math.max(0.6, 1.15 - depth / 60));    // a charge set deep throws less water
    const T = imp.t, k = sizeK(imp) * dk, H = EXPLOSION_TUNING.depthChargeH * k, R = 13 * k;
    const dome = { mode: MODE.BURST, t0: T, count: 48, life: 3.4, delay: 0.25, radius: R, dir: UP, cone: 0.5, speed: [3.5 * k, 13 * k], gravity: 7, drag: 1.3, wind: 0.3,
      size: 4.5 * k, sizeGrow: 4 * k, sizeTau: 1, sizeVar: 0.3, colA: COLOR.waterWhite, colB: COLOR.waterGrey, colTau: 3, alpha: 0.9, fadeIn: 0.08, fadeOut: 0.55, densRef: 12 * k, erode: 0.4,
      tile0: TILE.DUST, tiles: 1, roll: 0.5, shadow: 0.5, floorY: 0 };
    const plume = waterColumn(T, H, 5.5 * k, { dirty: 0.12, floorY: 0, count: 64, dt: 0.55 });
    plume[0].cone = 0.2; plume[1].cone = 0.45;
    return { emitters: [dome, ...plume], decals: [foamRing(T, imp.pos, 34 * k, 70, c.seed, { tau: 3.5, patch: 0.8 }), shockRing(T, imp.pos, 120, c.seed, { alpha: 0.4, width: 4 })], light: null };
  },

  aircraft_crash(imp, c) {
    // r5: every crash of the day is a single-engine aircraft (A6M, B5N, D3A, SBD, P-36, P-40) that has usually spent its load.  Into the
    // water it throws up a splash and a short fuel flash (fireball radius ~6 m, under a second of burn), then a small patch of burning
    // fuel; on land the fuel fireball is ~10 m (was 15 m everywhere: at Nevada's side, 08:03:07, it read as an explosion aboard her)
    const onWater = imp.surface === 'water', T = imp.t, k = Math.max(0.7, sizeK(imp));
    const r = (onWater ? EXPLOSION_TUNING.crashFireballWater : EXPLOSION_TUNING.crashFireball) * (onWater ? Math.max(0.8, k) : k);
    const burn = onWater ? 14 : 110;
    const fire = buildFire({ kind: 'aircraft', t0: T + 0.4, t1: T + burn, radius: (onWater ? 2.6 : 5) * k, smoke: 1, plume: onWater ? 45 : 90,
      intensity: [[T + 0.4, 1], [T + burn * 0.4, 0.8], [T + burn * 0.8, 0.35], [T + burn, 0]] }, { floorY: c.floorY });
    for (const d of fire.emitters) { if (d.life > 100) { d.life = 100; d.octaves = 5; } }
    const e = [
      ...fire.emitters,
      smokeBall(T, (onWater ? 0.6 : 0.9) * r, { floorY: c.floorY, colA: COLOR.avgasYoung, colB: COLOR.avgasOld, rise: onWater ? 25 : 60, life: onWater ? 30 : 60 }),
      // petrol fireball: rolls and burns for seconds on land; a short flash over the water
      fireball(T, r, { floorY: c.floorY, count: onWater ? 32 : 64, burn: onWater ? 0.5 : 1.25, life: onWater ? 2.2 : 5, rise: (onWater ? 1.2 : 2.6) * r, riseTau: 3, drag: 1.8, delay: onWater ? 0.6 : 0.45, colA: COLOR.avgasYoung, colB: COLOR.avgasOld, emis: [6.2, 1.6, 0.15] }),
      streamers(T, onWater ? 4 : 8, onWater ? 6 : 10, onWater ? 22 : 40, { floorY: c.floorY, flight: onWater ? 1.6 : 2.6, head: onWater ? 0.35 : 0.5, cone: 1.3 }),
      chunks(T, 32, 8, onWater ? 26 : 40, { floorY: c.floorY, size: 0.35 }),
      sparks(T, onWater ? 16 : 32, 10, onWater ? 30 : 50, { floorY: c.floorY }),
      flash(T, 0.8 * r, 0.6),
    ];
    const decals = [];
    if (onWater) {
      e.push(...waterColumn(T, 17 * k, 3 * k, { dirty: 0.2, floorY: 0, count: 32 }).slice(0, 3));
      decals.push(foamRing(T, imp.pos, 22 * k, 40, c.seed));
    } else if (imp.surface === 'ground') decals.push(scorch(T, imp.pos, 12 * k, c.seed, 0.85));
    return { emitters: e, decals,
      light: { ...fire.light, color: FIRE_LIGHT, flash: { t0: T, power: (onWater ? 4e3 : 1.2e4) * k * k, tau: onWater ? 0.25 : 0.4 } } };
  },

  // a hull collision (Monaghan rams the midget submarine, hit_monaghan_1): no explosion, no fire - the bow drives into the water
  // over the submarine: a burst of white water thrown up and out to both sides of the stem, a churned patch of foam, spray
  // hanging for a few seconds.  imp.pos is the bow (deck height); everything starts at the waterline.
  ramming(imp, c) {
    // fs3: k 1.4 -> 2.2 at the default size (the burst read as a grey smudge from the film's 170 - 230 m)
    const T = imp.t, k = 2.2 * Math.max(0.4, imp.size != null ? imp.size : 0.4) / 0.4, wy = c.waterY || 0, off = [0, wy + 0.4 - imp.pos[1], 0];
    const base = { mode: MODE.BURST, t0: T, offset: off, floorY: wy, gravity: 9.8, wind: 0.5, windTau: 2.5, betaH: 0, betaX: 0.05,
      colA: COLOR.waterWhite, colB: mix3(COLOR.waterWhite, COLOR.waterGrey, 0.3), colTau: 2.5, shadow: 0.3, lod: 0 };
    return { emitters: [
      // the stem strikes the conning tower: white water thrown up and out to both sides of the stem, low and fast
      { ...base, count: 160, life: 3.4, delay: 0.5, radius: 3.5 * k, srcHeight: 0.6, dir: UP, cone: 1.3, coneMin: 0.5, speed: [3.5 * k, 10 * k], drag: 0.7,
        size: 0.6 * k, sizeGrow: 2.4 * k, sizeTau: 0.9, sizeVar: 0.4, stretch: 1.8, alpha: 0.9, fadeIn: 0.04, fadeOut: 0.55, densRef: 3 * k, erode: 0.5, tile0: TILE.SPRAY, tiles: 1, roll: 0.4 },
      // a thicker sheet straight up the stem as the forefoot rides up over the hull, and the burst of the hull rolling under
      { ...base, count: 64, life: 2.8, delay: 0.45, radius: 1.8 * k, srcHeight: 0.4, dir: UP, cone: 0.4, speed: [4.5 * k, 8 * k], drag: 0.9,
        size: 0.9 * k, sizeGrow: 2.2 * k, sizeTau: 0.8, sizeVar: 0.35, stretch: 1.6, alpha: 0.85, fadeIn: 0.04, fadeOut: 0.5, densRef: 3 * k, erode: 0.5, tile0: TILE.SPRAY, tiles: 1, roll: 0.3 },
      // heavy drops falling back (dark against the sky, bright against the hull)
      { ...base, count: 64, life: 2.2, delay: 0.6, radius: 2.5 * k, srcHeight: 1, dir: UP, cone: 1.1, coneMin: 0.2, speed: [4 * k, 11 * k], drag: 0.3,
        size: 0.18 * k, sizeVar: 0.5, stretch: -0.04, alpha: 0.9, fadeIn: 0.02, fadeOut: 0.3, tile0: TILE.SPARK, tiles: 1, roll: 0, shadow: 0.2 },
      // the boil: churned white water where the boat was forced under, welling up along the destroyer's side for seconds
      { ...base, mode: MODE.PLUME, t0: T + 0.3, t1: T + 9, keys: [[T + 0.3, 1], [T + 3, 0.8], [T + 9, 0]], life: 2.6, octaves: 2, count: 48,
        radius: 4.5 * k, srcHeight: 0.3, dir: UP, cone: 0.9, speed: [0.8, 2.6], gravity: 2.5, drag: 1.2, rise: 0.6, riseTau: 1, wind: 0.2,
        size: 0.9 * k, sizeGrow: 1.6 * k, sizeTau: 1.2, sizeVar: 0.4, flat: 0.3, alpha: 0.7, fadeIn: 0.15, fadeOut: 0.6, densRef: 4 * k, erode: 0.5,
        tile0: TILE.DUST, tiles: 1, roll: 0.3, shadow: 0.35 },
      // spray mist drifting off
      { ...base, t0: T + 0.6, count: 32, life: 9, delay: 1.5, radius: 5 * k, srcHeight: 2, dir: UP, cone: HALF_PI, coneMin: 1.0, speed: [0.5, 2], gravity: 0.4, drag: 0.8,
        rise: 2, riseTau: 5, wind: 1, windTau: 3, size: 2.5 * k, sizeGrow: 4 * k, sizeTau: 4, sizeVar: 0.3, alpha: 0.3, fadeIn: 0.8, fadeOut: 0.6, densRef: 6 * k, erode: 0.6,
        tile0: TILE.WISP, tiles: TILE.WISPS, shadow: 0.25 },
    ],
    decals: [foamRing(T, imp.pos, 15 * k, 45, c.seed, { y: wy, tau: 2.2, patch: 0.55, alpha: 0.6 }), foamRing(T + 0.5, imp.pos, 9 * k, 90, c.seed + 3, { y: wy, tau: 6, patch: 0.75, alpha: 0.5 })],
    light: null };
  },

  magazine_explosion(imp, c) {
    const X = EXPLOSION_TUNING;
    const style = imp.style || (imp.size >= X.magazineHeroSize ? 'arizona' : imp.size >= X.magazineFanSize ? 'shaw' : 'secondary');
    if (style === 'arizona') return magazineArizona(imp, c);
    if (style === 'shaw') return magazineShaw(imp, c);
    // a small "magazine" record (ready ammunition, warheads, or a ship caught in a neighbour's blast - the plan has Vestal at
    // Arizona's second and Downes at Shaw's): a heavy secondary explosion, not a second fan of streamers
    return RECIPES.bomb_hit({ ...imp, size: Math.min(imp.size, 3.2) }, c);
  },
};

function dustCloud(T, k, floorY, col) {
  return { mode: MODE.BURST, t0: T + 0.15, count: 32, life: 30, delay: 0.5, radius: 3.5 * k, dir: UP, cone: HALF_PI, coneMin: 1.15, speed: [5 * k, 17 * k], drag: 1.2,
    rise: 9 * k, riseTau: 10, wind: 1, windTau: 4, betaH: 0.3, betaX: 0.1, flat: 0.6,
    size: 3.5 * k, sizeGrow: 7 * k, sizeTau: 4, sizeK: 0.5, sizeVar: 0.3, colA: col, colB: COLOR.dustOld, colTau: 8, alpha: 0.5, fadeIn: 0.3, fadeOut: 0.6, densRef: 14 * k, erode: 0.5,
    tile0: TILE.DUST, tiles: 1, roll: 0.5, shadow: 0.45, floorY };
}

// ---- USS Arizona, forward magazines: the hero event --------------------------------------------------
// What the film from Solace shows (described from memory; see README "Reconstruction notes"):
//   0 - 0.3 s   a flash forward of the bridge; flame jets out of the ship's side and up past the foremast
//   0.3 - 2 s   an orange-red ball of burning powder boils up and out, already streaked with black, about 150 m across
//   2 - 8 s     it rolls upward on a thick stalk and darkens from red-brown to black; fragments arc out and fall around the ship
//   8 - 40 s    a dark mushroom several hundred metres high leans away with the trade wind; the forward half of the ship is one fire
//   minutes     the oil-fire column (plan.fires) takes over
function magazineArizona(imp, c) {
  const T = imp.t, s = Math.cbrt(Math.max(1, imp.size) / 40);          // 1 for Arizona
  const powderA = COLOR.powderYoung, powderB = COLOR.powderOld;
  const capA = mix3(COLOR.oilYoung, powderA, 0.45), capB = mix3(COLOR.oilOld, powderB, 0.35);
  const e = [];
  // 1. the mushroom cap: burning powder gas that keeps glowing through its crevices for seconds while it climbs
  e.push({
    mode: MODE.BURST, t0: T, count: 192, life: 55, delay: 1.0, radius: 15 * s, srcHeight: 14 * s, dir: UP, cone: 1.25, speed: [16 * s, 104 * s], speedPow: 1.25, drag: 1.3, gravity: 0,
    rise: 300 * s, riseTau: 7.5, wInf: 0.5, wind: 1, windTau: 9, betaH: 0.26, betaX: 0.08, flat: 0.75, turb: 0.3,
    size: 8 * s, sizeGrow: 30 * s, sizeTau: 1.8, sizeK: 0.5, sizeVar: 0.4,
    colA: capA, colB: capB, colTau: 16, alpha: 0.97,
    emis: [3.4, 0.62, 0.045], emisTau: 3.4, fadeIn: 0.04, fadeOut: 0.45, densRef: 90 * s, erode: 0.4,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 2.4, shadow: 0.75, glow: mul3(FIRE_LIGHT, 2.5), glowH: 110 * s, floorY: 0, sortBias: 20,
  });
  // 2. the stalk that feeds it: violent column for the first half minute (same gas, so it blends into the cap instead of punching a black hole in it)
  e.push({
    mode: MODE.PLUME, t0: T + 0.15, t1: T + 34, keys: [[T + 0.15, 1], [T + 8, 1], [T + 20, 0.75], [T + 34, 0.45]], life: 60, octaves: 4, count: 48,
    radius: 15 * s, srcHeight: 10 * s, dir: UP, cone: 0.35, speed: [12 * s, 40 * s], drag: 1.0,
    rise: 225 * s, riseTau: 7.5, wInf: 0.4, wind: 1, windTau: 8, betaH: 0.2, betaX: 0.08, flat: 0.8, turb: 0.35,
    size: 11 * s, sizeK: 0.6, sizeGrow: 10 * s, sizeTau: 3, sizeVar: 0.3,
    colA: mix3(COLOR.oilYoung, powderA, 0.3), colB: capB, colTau: 30, alpha: 0.96,
    emis: [3.6, 0.7, 0.05], emisTau: 2.4, fadeIn: 0.25, fadeOut: 0.4, densRef: 70 * s, erode: 0.35,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 2.0, shadow: 0.8, glow: mul3(FIRE_LIGHT, 2.2), glowH: 90 * s, floorY: 0, sortBias: -25,
  });
  // 3. the concussion on the water: spray and mist torn off the surface, racing out low over the harbor and the decks
  e.push({
    mode: MODE.BURST, t0: T, count: 96, life: 8, delay: 0.3, radius: 22 * s, srcHeight: 3, dir: UP, cone: HALF_PI, coneMin: 1.36, speed: [35 * s, 150 * s], drag: 1.15,
    rise: 8, riseTau: 5, wind: 0.8, windTau: 4, betaH: 0.3, betaX: 0.1, flat: 0.4,
    size: 5 * s, sizeGrow: 15 * s, sizeTau: 2, sizeVar: 0.35, colA: mix3(COLOR.waterWhite, COLOR.structOld, 0.3), colB: COLOR.waterGrey, colTau: 3, alpha: 0.34, fadeIn: 0.05, fadeOut: 0.7,
    densRef: 12 * s, erode: 0.6, tile0: TILE.DUST, tiles: 1, tilesOld: 0, roll: 1, shadow: 0.35, floorY: 0, sortBias: -40,
  });
  // 4. incandescent core at the ship during the first seconds: yellow-orange in the middle, red where it cools at the rim
  e.push(fireball(T, 60 * s, { count: 80, burn: 1.05, life: 5.5, rise: 95 * s, riseTau: 2.8, drag: 2.2, delay: 0.3, emis: [5.2, 1.35, 0.12], floorY: 0, betaH: 0.1,
    colA: capA, colB: capB }));
  //    ... and the jets of flame that vent sideways out of the hull and up the foremast in the first half second
  e.push({
    mode: MODE.BURST, t0: T, count: 48, life: 1.5, delay: 0.12, radius: 9 * s, srcHeight: 8 * s, dir: UP, cone: 1.5, coneMin: 0.2, speed: [50 * s, 170 * s], speedPow: 0.8, drag: 3.2,
    rise: 22, riseTau: 1.5, wind: 0.3, size: 5 * s, sizeGrow: 13 * s, sizeTau: 0.5, sizeVar: 0.45, stretch: 1.7,
    heat: 0.98, emis: [0.9, 0.82, 0.7], alpha: 0.9, fadeIn: 0.02, fadeOut: 0.55, additive: 0.75,
    tile0: TILE.FLAME, tiles: TILE.FLAMES, roll: 0, floorY: 0, sortBias: 45, lod: 0,
  });
  // 5. debris: hundreds of tons of ship.  Fragments leave fast and are stopped by the air within a few hundred metres, so each
  //    one draws a curved arc: a burning head, a glowing stretch behind it, then a thin trail that darkens and drifts
  //    (fs3: 36 thin dark trails all leaving the fireball's rim drew a regular 'hedgehog' of radial dashes; fewer, unequal ones whose
  //    trails swell into soft smoke and fade, and the tumbling fragments below carry the debris)
  e.push(streamers(T, 24, 50 * s, 220 * s, { segs: 3, flight: 7.5, trailLife: 6.5, head: 1.2 * s, size: 0.9 * s, grow: 6 * s, growTau: 2.2, drag: 0.5, cone: 1.3, coneMin: 0.25, radius: 12 * s,
    colA: mul3(COLOR.oilYoung, 0.7), colB: COLOR.oilOld, emis: [3.2, 0.7, 0.06], emisTau: 0.35, alpha: 0.65, floorY: 0, delay: 0.6, speedPow: 1.6, sortBias: 30 }));
  //    plating and fittings: a few fast pieces flung far, most of them heavy and slow - they tumble (the shader turns each one
  //    edge-on and face-on), arc over and rain back down around the hull (drag stops them within seconds; then they fall at
  //    15 - 25 m/s).  Short motion streaks only: long radial dashes all pointing away from the fireball read as a 'hedgehog'
  e.push(chunks(T, 48, 40 * s, 150 * s, { size: 0.55 * s, life: 13, drag: 0.42, radius: 10 * s, floorY: 0, cone: 1.2, streak: 0.009 }));
  e.push(chunks(T, 112, 10 * s, 55 * s, { size: 1.2 * s, life: 11, drag: 0.5, radius: 15 * s, floorY: 0, cone: 1.05, streak: 0.005 }));
  // 6. burning powder grains and embers raining down for a quarter of a minute
  e.push(sparks(T, 96, 25 * s, 130 * s, { life: 13, drag: 0.6, size: 0.36 * s, streak: 0.018, emis: [3.4, 0.8, 0.07], emisTau: 7, radius: 12 * s, floorY: 0, cone: 1.25, delay: 0.5 }));
  e.push(sparks(T, 96, 60 * s, 200 * s, { life: 1.6, drag: 0.9, size: 0.42 * s, streak: 0.026, emis: [9, 3.6, 0.7], radius: 10 * s, floorY: 0, cone: 1.4 }));
  // 7. flash
  e.push(flash(T, 55 * s, 1.1, 0, { ragged: true }));
  // 8. transitional oil smoke until the plan's own Fire entries carry the column (kept modest: the plan is the source of truth)
  const tr = buildFire({ kind: 'ship', t0: T + 5, t1: T + 300, radius: 26 * s, smoke: 1, plume: 620,
    intensity: [[T + 5, 0], [T + 22, 1], [T + 150, 0.7], [T + 300, 0]] }, { floorY: 0 }).emitters[0];
  tr.life = 300; tr.octaves = 6;
  e.unshift(tr);
  //    and the fire that the forward half of the ship has become, from the first second (the plan's fire starts cold)
  const fb = buildFire({ kind: 'ship', t0: T + 1.5, t1: T + 200, radius: 24 * s, smoke: 1, plume: 300,
    intensity: [[T + 1.5, 0], [T + 6, 1], [T + 120, 0.8], [T + 200, 0]] }, { floorY: 0 }).emitters;
  e.push(fb[1], fb[2]);
  const decals = [
    shockRing(T, imp.pos, 1500 * s, c.seed, { alpha: 0.34, width: 16 }),
    foamRing(T, imp.pos, 170 * s, 9, c.seed, { tau: 1.0, patch: 0.25, alpha: 0.35 }),      // a brief ruffle of spray, gone in seconds
    glowDecal(T, imp.pos, 480 * s, c.seed, { tau: 2.4, color: [2.0, 0.62, 0.07], alpha: 0.4 }),
  ];
  return { emitters: e, decals,
    light: { color: FIRE_LIGHT, radius: 45 * s, height: 40 * s, power: 1.6e5 * s * s, t0: T, t1: T + 30, keys: [[T, 1], [T + 3, 0.7], [T + 12, 0.25], [T + 30, 0]], flicker: 0.2,
      flash: { t0: T, power: 1.2e6 * s * s, tau: 0.22 } } };
}

// ---- USS Shaw, forward magazine in the floating dry dock: the fan of streamers ---------------------------
// The photograph (taken from Ford Island about a second or two after the detonation): a ball of yellow-white fire several ship
// lengths across sitting on the dock, and out of it dozens of fragments on long curved arcs to about 250 m, every one drawing a
// thin bright trail of smoke; the lower ones skim flat over the water.
function magazineShaw(imp, c) {
  const T = imp.t, s = Math.cbrt(Math.max(1, imp.size) / 15);          // 1 for Shaw
  const e = [];
  // rising smoke of the burst and the burning ship
  e.push({
    mode: MODE.PLUME, t0: T + 0.3, t1: T + 45, keys: [[T + 0.3, 1], [T + 6, 0.9], [T + 25, 0.6], [T + 45, 0.3]], life: 80, octaves: 4, count: 48,
    radius: 11 * s, srcHeight: 8 * s, dir: UP, cone: 0.4, speed: [6 * s, 26 * s], drag: 1.0, rise: 190 * s, riseTau: 9, wInf: 0.3, wind: 1, windTau: 5,
    betaH: 0.22, betaX: 0.085, flat: 0.8, turb: 0.4, size: 8 * s, sizeK: 0.6, sizeGrow: 8 * s, sizeTau: 3, sizeVar: 0.3,
    colA: COLOR.oilYoung, colB: mix3(COLOR.oilOld, COLOR.powderOld, 0.5), colTau: 30, alpha: 0.94, emis: [4.5, 1.1, 0.1], emisTau: 1.0, fadeIn: 0.25, fadeOut: 0.4, densRef: 50 * s, erode: 0.35,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 2, shadow: 0.75, glow: mul3(FIRE_LIGHT, 2), glowH: 60 * s, floorY: 0, sortBias: -20,
  });
  // the fireball: a brilliant yellow-white ball, wider than the ship is long, that reddens and lifts off within three seconds
  // r5: denser and longer-lived, rolling from flame into BLACK smoke (was 96 puffs over 6.5 s fading to a translucent brown haze by +4 s)
  // r6b: burn 2.0 -> 1.3, and its under-light by the fire (glow, keyed on the emitter's intensity, which a burst held at 1 for its
  // whole 10 s life) fades out over 7 s: at +5 s it was still a flat orange haze; it now rolls into dark smoke with embers
  // r7 (g5-05): the one ball read as a round orange disc; the photograph shows an irregular, lumpy mass. It is now a main ball and
  // three lobes thrown out at hashed-free fixed offsets (one low along the dock, one high, one rising jet), 144 puffs in all
  const fbo = { burn: 1.3, life: 10, riseTau: 5, drag: 1.9, emis: [9, 3.6, 0.55], colA: mix3(COLOR.oilYoung, COLOR.powderYoung, 0.35), colB: COLOR.oilOld, floorY: 0, betaH: 0.18, cone: 1.5 };
  // r7b (g5-05): still a round orange mass at +2 s - the main ball is smaller (48 -> 40 m), two more lobes spread it along and
  // across the dock (the photograph's mass is wider than high and ragged), and it reddens and goes over to smoke sooner
  const fbKeys = [[T - 0.01, 1], [T + 1.2, 0.75], [T + 3.2, 0.17], [T + 6, 0.03]];
  for (const [r, n, off, dl, rise, cone] of [[40, 48, [0, 0, 0], 0.22, 75, 1.5], [30, 26, [34 * s, 4 * s, -14 * s], 0.3, 60, 1.3], [26, 20, [-30 * s, 14 * s, 16 * s], 0.36, 85, 1.2],
    [22, 18, [6 * s, 36 * s, 4 * s], 0.26, 140, 0.6], [20, 14, [-14 * s, 6 * s, -36 * s], 0.32, 50, 1.4], [18, 12, [20 * s, 24 * s, 30 * s], 0.4, 95, 1.0]]) {
    const fb = fireball(T, r * s, { ...fbo, count: n, delay: dl, rise: rise * s, cone });
    fb.offset = off; fb.keys = fbKeys;
    e.push(fb);
  }
  //   r5: the billow that rolls up out of the fireball into the black column (photograph: a fireball under black smoke)
  //   r6b: lifts faster (riseTau 9 -> 5): the column stands over the fireball by +4 s
  e.push(smokeBall(T + 0.6, 42 * s, { floorY: 0, count: 64, rise: 150 * s, riseTau: 5, life: 70, alpha: 0.92 }));
  //   its white-hot heart (additive; gone in a second)
  e.push({
    mode: MODE.BURST, t0: T, count: 32, life: 1.3, delay: 0.15, radius: 12 * s, srcHeight: 14 * s, dir: UP, cone: 1.5, speed: [8 * s, 55 * s], drag: 2.5,
    size: 12 * s, sizeGrow: 22 * s, sizeTau: 0.35, sizeVar: 0.35, tile0: TILE.GLOW, tiles: 1, roll: 0,
    colA: [0, 0, 0], colB: [0, 0, 0], emis: [5.5, 3.6, 1.5], emisTau: 0.55, alpha: 0.8, fadeIn: 0.02, fadeOut: 0.6, additive: 1, shadow: 0, floorY: 0, sortBias: 30, lod: 0,
  });
  // THE fan: burning fragments on arcs in every direction, each drawing a luminous trail that pales to smoke
  const trail = mix3(COLOR.structOld, COLOR.steam, 0.55);   // r7: 0.7 -> 0.55, greyer smoke
  // r5: FEWER, LONGER, curving fragments (20 x 96 overlapping trail puffs, wider and slower) - 72 thin streamers and 176 streaked sparks
  // read as a sparkler of straight needles, then as strings of beads
  // r6: evenly spaced, overlapping trail puffs with less meander, none inside the fireball (the trails read as strings of beads)
  // r7b (g5-05): the trails read as fat bright fingers with glowing round tips at +5 s - more, THINNER trails (20 x 96 puffs ->
  // 28 x 64, fewer particles in all), smaller burning heads, the trail glow cools faster, and a trail laid after the first
  // seconds is thinner, fainter and cooler (intensity keys: the fragment burns out)
  e.push(streamers(T, 28, 42 * s, 160 * s, { segs: 4, flight: 7.0, trailLife: 12, head: 1.1 * s, size: 1.5 * s, grow: 3.6 * s, growTau: 3.0,   // r7: 3.0 / 9 -> 2.4 / 6.5; r7b -> 1.5 / 3.6
    drag: 0.42, cone: 1.25, coneMin: 0.25, radius: 8 * s, turb: 0.12, skip: 50 * s, keys: [[T, 1], [T + 1.5, 0.8], [T + 3.5, 0.32], [T + 6, 0.12]],
    emis: [8, 4.4, 1.2], emisTau: 0.5, colA: trail, colB: trail, alpha: 0.9, floorY: 0, delay: 0.12, speedPow: 0.85, sortBias: 40 }));   // fs3: the trails glow for under a second, then read as pale smoke (were laser-bright lines)
  e.push(sparks(T, 28, 50 * s, 160 * s, { life: 1.6, drag: 0.8, size: 0.4 * s, streak: 0.007, radius: 8 * s, floorY: 0, cone: 1.4, emis: [13, 7, 1.8] }));
  e.push(sparks(T, 36, 20 * s, 95 * s, { life: 9, drag: 0.55, size: 0.36 * s, streak: 0.009, emis: [8, 2.8, 0.45], emisTau: 5, radius: 9 * s, floorY: 0, cone: 1.3, delay: 0.4 }));
  e.push(chunks(T, 64, 25 * s, 120 * s, { size: 0.55 * s, life: 9, drag: 0.2, radius: 8 * s, floorY: 0, cone: 1.3 }));
  // surface blast: spray torn off the water around the dock
  e.push({
    mode: MODE.BURST, t0: T, count: 64, life: 7, delay: 0.2, radius: 14 * s, srcHeight: 3, dir: UP, cone: HALF_PI, coneMin: 1.33, speed: [22 * s, 95 * s], drag: 1.2,
    rise: 8, riseTau: 6, wind: 0.8, windTau: 4, size: 4 * s, sizeGrow: 12 * s, sizeTau: 2, sizeVar: 0.3, colA: mix3(COLOR.waterWhite, COLOR.structOld, 0.3), colB: COLOR.waterGrey, alpha: 0.34,
    fadeIn: 0.05, fadeOut: 0.65, densRef: 10 * s, erode: 0.6, tile0: TILE.DUST, tiles: 1, roll: 1, shadow: 0.35, floorY: 0, sortBias: -30,
  });
  e.push(flash(T, 55 * s, 1.3));
  return { emitters: e,
    decals: [shockRing(T, imp.pos, 800 * s, c.seed, { alpha: 0.3, width: 12 }), foamRing(T, imp.pos, 95 * s, 10, c.seed, { tau: 1.0, patch: 0.25, alpha: 0.35 }),
      glowDecal(T, imp.pos, 380 * s, c.seed, { tau: 1.8, color: [3.2, 1.5, 0.35], alpha: 0.55 })],
    light: { color: FLASH_LIGHT, radius: 40 * s, height: 25 * s, power: 9e4 * s * s, t0: T, t1: T + 20, keys: [[T, 1], [T + 2.5, 0.6], [T + 20, 0]], flicker: 0.2,
      flash: { t0: T, power: 9e5 * s * s, tau: 0.22 } } };
}

/** How long (s) after Impact.t anything of this impact can still be visible. */
export function impactLinger(imp) { return EXPLOSION_TUNING.linger[imp.kind] || 0; }

/**
 * Build the effect of one Impact.
 * @param {object} imp   Impact (ARCHITECTURE section 7); `style: 'arizona' | 'shaw'` optionally forces the magazine choreography
 * @param {object} ctx   { floorY, seed, soil, waterY (surface level for water effects, default 0: a flooding dry dock) }
 * @returns {{ emitters: object[], decals: object[], light: object|null } | null}
 */
export function buildImpact(imp, ctx) {
  const r = RECIPES[imp.kind];
  return r ? r(imp, ctx) : null;
}
export const IMPACT_KINDS = Object.keys(RECIPES);
