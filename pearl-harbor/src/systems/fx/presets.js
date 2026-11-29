// fx presets: EVERY historically / visually sensitive constant of the fx system lives in this file
// (smoke and flame colours, plume heights and rise speeds, fire recipes per Fire.kind, generic emitter presets).
// Explosion choreography constants are in explosions.js (same convention: one TUNING block at the top).
import * as THREE from 'three';
import { MODE } from './particles.js';
import { TILE } from './atlas.js';

const _c = new THREE.Color();
/** sRGB hex -> linear [r, g, b] (albedo authoring convention of ARCHITECTURE section 5). */
export const lin = (hex) => { _c.set(hex); return [_c.r, _c.g, _c.b]; };
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const mul3 = (a, k) => [a[0] * k, a[1] * k, a[2] * k];
export { mix3, mul3 };

// =====================================================================================================
// TUNING: colours (sRGB hex, albedo) and light
// =====================================================================================================
export const COLOR = {
  // Bunker-C fuel oil smoke (Battleship Row): soot-black, very slightly brown where the sun hits it.  These are ALBEDOS:
  // the research's #0F0F10 is what the shadowed body of the column photographs as; with an albedo that low the sunlit
  // billows get no relief at all and the column renders as a flat black cut-out.  A lit albedo of about 6 % gives sunlit
  // billows near sRGB 75 and shadowed ones near 25 (self-shadow + ambient only), which is how the colour stills look.
  oilYoung: lin(0x403b38), oilOld: lin(0x6f665d),
  // structural / hangar / paint / wood fires: grey-brown
  structYoung: lin(0x625d57), structOld: lin(0x8a8680),
  // aviation gasoline: black, a little bluer than fuel oil
  avgasYoung: lin(0x474443), avgasOld: lin(0x67635f),
  // powder smoke of a magazine deflagration: dirty brown-grey with a red-black core
  powderYoung: lin(0x2a211b), powderOld: lin(0x57493d),
  funnel: lin(0x4a4640), funnelOld: lin(0x6f6b66),
  steam: lin(0xe9eae8),
  dustCoral: lin(0xb7a585), dustEarth: lin(0x7b6548), dustOld: lin(0xc6b89c),   // Oahu coral fill / red-brown soil
  waterWhite: lin(0xe4e9ea), waterGrey: lin(0xaeb2ac), waterMud: lin(0x8a8168), oilBrown: lin(0x3a2c1f),
  debrisDark: lin(0x1c1a18),
  scorch: lin(0x0e0d0c),
  foam: lin(0xdfe6e6),
};
/** Linear RGB of fire light (PointLights, under-lighting of smoke). */
export const FIRE_LIGHT = [1.0, 0.42, 0.11];
export const FLASH_LIGHT = [1.0, 0.82, 0.55];

// =====================================================================================================
// TUNING: fires (Fire.kind -> recipe constants).  Lengths in metres, speeds in m/s, times in s.
// =====================================================================================================
export const FIRE_KIND = {
  //           default smoke blackness, plume rise height, flame height = a*r + b (capped), base rise speed w0 = c + d*r
  ship:     { smoke: 0.95, plume: 700, flameA: 1.3, flameB: 6, flameMax: 55, w0: 5.5, w0r: 0.2, smokeCol: 'oil',   emberRate: 1 },
  oil:      { smoke: 1.0,  plume: 260, flameA: 0.22, flameB: 5, flameMax: 20, w0: 3.6, w0r: 0.03, smokeCol: 'oil',   emberRate: 0.4 },
  aircraft: { smoke: 1.0,  plume: 110, flameA: 1.5, flameB: 3, flameMax: 16, w0: 3.8, w0r: 0.10, smokeCol: 'avgas', emberRate: 0.5 },
  building: { smoke: 0.45, plume: 170, flameA: 0.9, flameB: 3, flameMax: 22, w0: 4.2, w0r: 0.06, smokeCol: 'struct', emberRate: 0.8 },
  fuel:     { smoke: 1.0,  plume: 300, flameA: 1.9, flameB: 6, flameMax: 45, w0: 5.5, w0r: 0.09, smokeCol: 'avgas', emberRate: 0.7 },
};
export const FIRE_TUNING = {
  smokeLifePerRise: 2.6,       // plume particle life (s) per metre of rise height (clamped below)
  smokeLifeMin: 140, smokeLifeMax: 1000,
  shortestOctave: 9,           // s: target lifetime of the shortest smoke octave
  lightPower: 5.0,             // PointLight candela per m^2 of fire disc at intensity 1
  flameEmissive: 1.0,          // global flame brightness scale
};

function smokeColours(kind, s) {
  const k = FIRE_KIND[kind] || FIRE_KIND.ship;
  const blackY = k.smokeCol === 'avgas' ? COLOR.avgasYoung : COLOR.oilYoung;
  const blackO = k.smokeCol === 'avgas' ? COLOR.avgasOld : COLOR.oilOld;
  return { a: mix3(COLOR.structYoung, blackY, s), b: mix3(COLOR.structOld, blackO, s) };
}

/**
 * Emitter definitions for one Fire (ARCHITECTURE section 7).  `trail` = attached to an aircraft in flight.
 * Returns { emitters: [def...], light }.
 */
export function buildFire(f, { trail = false, floorY = -1e6 } = {}) {
  const kind = FIRE_KIND[f.kind] ? f.kind : 'ship';
  const K = FIRE_KIND[kind], T = FIRE_TUNING;
  const r = Math.max(1, f.radius != null ? f.radius : 10);
  const s = f.smoke != null ? f.smoke : K.smoke;
  const H = Math.max(10, f.plume != null ? f.plume : K.plume);
  const t0 = f.t0, t1 = f.t1 != null ? f.t1 : Infinity;
  const keys = f.intensity && f.intensity.length ? f.intensity : null;
  const col = smokeColours(kind, s);
  const out = [];
  if (trail) return buildTrail(f, r, s, col, keys);

  const flameH = Math.min(K.flameMax, K.flameA * r + K.flameB);
  const w0 = K.w0 + K.w0r * r;
  const life = Math.min(T.smokeLifeMax, Math.max(T.smokeLifeMin, H * T.smokeLifePerRise));
  const octaves = Math.max(3, Math.min(8, Math.round(Math.log2(life / T.shortestOctave)) + 1));
  const lite = r < 9;                         // small fires (parked aircraft, boats): 2 emitters only
  const oil = kind === 'oil';
  const sSize = oil ? 0.2 * r + 4 : 0.42 * r + 2.2;

  // ---- smoke plume
  out.push({
    mode: MODE.PLUME, t0, t1, keys, life, octaves, count: lite ? 32 : (r >= 18 ? 64 : 48),
    radius: r * (oil ? 0.9 : 0.72), srcHeight: oil ? 2 : 0.35 * r, offset: [0, oil ? 1.5 : 0.3 * flameH, 0],
    rise: H, riseTau: H / w0, wInf: 0.2, wind: 1, windTau: 2 + (oil ? 0.06 : 0.3) * r,
    betaH: 0.16, betaX: oil ? 0.085 : 0.065, flat: 0.55, turb: oil ? 0.6 : 0.5,
    size: sSize, sizeK: 0.85, sizeVar: 0.3,
    colA: col.a, colB: col.b, colTau: 420, alpha: 0.68 + 0.3 * s,
    emis: mul3(FIRE_LIGHT, 0.6), emisTau: 0.35 + 0.012 * r,
    fadeIn: 0.5 + r / 40, fadeOut: 0.6, densRef: sSize * (kind === 'aircraft' ? 2.5 + 4 * s : 3.5 + 6 * s), erode: 0.62,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, tilesOld: 2, roll: 0.9, shadow: 0.48 + 0.26 * s,
    glow: mul3(FIRE_LIGHT, 1.0), glowH: 1.2 * flameH + 6, floorY,
  });
  // ---- body of the fire: rolling balls of flame that cool into soot (lit-smoke shader, emissive through the crevices)
  const bLife = 1.5 + 0.035 * flameH;
  const bSize = oil ? 0.35 * flameH + 2 : 0.34 * r + 1.6;
  out.push({
    mode: MODE.PLUME, t0, t1, keys, life: bLife, octaves: 2, count: oil ? 64 : (lite ? 32 : 48),
    radius: r * (oil ? 0.95 : 0.8), srcHeight: oil ? 0.6 : 0.2 * r,
    rise: flameH * 1.5, riseTau: bLife * 0.8, wind: 0.6, windTau: 1.6, betaH: 0.1, betaX: 0.03, flat: 1, turb: 0.3,
    size: bSize, sizeGrow: 0.6 * bSize, sizeTau: bLife * 0.5, sizeVar: 0.35,
    colA: mul3(col.a, 0.6), colB: col.a, colTau: bLife, alpha: 0.95,
    emis: mul3([4.4, 0.88, 0.07], T.flameEmissive), emisTau: bLife * 0.3, fadeIn: 0.12, fadeOut: 0.45, erode: 0.3,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, roll: 2.2, shadow: 0.3, sortBias: 0.5 * r + 1, floorY, lod: 0,
  });
  // ---- flame tongues licking out of the body
  const fLife = 0.8 + 0.028 * flameH;
  const fSize = oil ? Math.min(0.42 * flameH + 1.2, 6) : Math.min(0.3 * r + 1.6, 7.5);     // many tongues, not a few big fans
  out.push({
    mode: MODE.PLUME, t0, t1, keys, life: fLife, octaves: 2, count: oil || r >= 16 ? 48 : 32,
    radius: r * (oil ? 0.95 : 0.85), srcHeight: oil ? 0.5 : 0.25 * r,
    rise: flameH * 1.2, riseTau: fLife * 0.8, wind: 0.5, windTau: 1.2, betaH: 0.06, betaX: 0, flat: 1, turb: 0.25,
    size: fSize, sizeGrow: -0.45 * fSize, sizeTau: fLife * 0.8, sizeVar: 0.4, stretch: oil ? 1.5 : 1.9,
    heat: 0.92, emis: mul3([1, 0.9, 0.8], T.flameEmissive), alpha: 0.62, fadeIn: 0.1, fadeOut: 0.6, additive: 0.8,
    tile0: TILE.FLAME, tiles: TILE.FLAMES, roll: 0, sortBias: 0.6 * r + 2, floorY, lod: 0,
  });
  if (!lite) {
    // ---- soft glow at the base (reads as the incandescent core; feeds bloom)
    out.push({
      mode: MODE.PLUME, t0, t1, keys, life: 1.3, octaves: 1, count: 16,
      radius: 0.5 * r, srcHeight: 0.3 * flameH, rise: 0.3 * flameH, riseTau: 1,
      wind: 0.2, size: 0.8 * r + 0.35 * flameH + 2, sizeVar: 0.2, betaH: 0, betaX: 0, turb: 0,
      colA: [0, 0, 0], colB: [0, 0, 0], emis: mul3(FIRE_LIGHT, 0.22 * T.flameEmissive), emisTau: 50, alpha: 0.5, fadeIn: 0.4, fadeOut: 0.5, additive: 1,
      tile0: TILE.GLOW, tiles: 1, roll: 0, shadow: 0, sortBias: 0.6 * r + 3, floorY, lod: 0,
    });
    // ---- embers
    out.push({
      mode: MODE.PLUME, t0, t1, keys, life: 3.6, octaves: 1, count: Math.max(16, Math.round(24 * K.emberRate / 16) * 16),
      radius: 0.7 * r, srcHeight: 0.4 * flameH, rise: flameH * 2.6, riseTau: 2.6, wind: 1, windTau: 1.2,
      betaH: 0.4, betaX: 0.15, flat: 1, turb: 1.0,
      size: 0.14 + 0.004 * r, sizeVar: 0.5, stretch: -0.03,
      colA: [0, 0, 0], colB: [0, 0, 0], emis: [9, 3.2, 0.5], emisTau: 2.2, alpha: 1, fadeIn: 0.05, fadeOut: 0.5, additive: 1,
      tile0: TILE.SPARK, tiles: 1, roll: 0, shadow: 0, sortBias: 0.6 * r + 4, floorY, lod: 0,
    });
  }
  const light = { radius: r, height: 0.5 * flameH, color: FIRE_LIGHT, power: T.lightPower * r * r, flicker: 0.25, t0, t1, keys };
  return { emitters: out, light };
}

/** Smoke / flame trail of a burning aircraft in flight (anchor path sampled per particle birth time). */
function buildTrail(f, r, s, col, keys) {
  const t0 = f.t0, t1 = f.t1 != null ? f.t1 : Infinity;
  const rr = Math.min(r, 3);
  const out = [{
    mode: MODE.PLUME, t0, t1, keys, life: 20, octaves: 3, count: 64,
    radius: 0.5 * rr, rise: 12, riseTau: 12, wInf: 0.1, wind: 1, windTau: 1.5,
    betaH: 0.5, betaX: 0.11, flat: 0.9, turb: 0.5,
    size: 0.9 * rr + 0.5, sizeK: 0.7, sizeGrow: 9, sizeTau: 5, sizeVar: 0.3,
    colA: col.a, colB: col.b, colTau: 20, alpha: 0.6 + 0.35 * s, fadeIn: 0.05, fadeOut: 0.6, densRef: 9, erode: 0.7,
    emis: mul3(FIRE_LIGHT, 2.5), emisTau: 0.12,
    tile0: TILE.PUFF, tiles: TILE.PUFFS, tilesOld: 2, roll: 1.2, shadow: 0.6,
  }, {
    mode: MODE.PLUME, t0, t1, keys, life: 0.28, octaves: 1, count: 32,
    radius: 0.4 * rr, rise: 0.5, riseTau: 1, wind: 0.2, betaH: 0, betaX: 0, turb: 0,
    size: 0.9 * rr + 0.4, sizeGrow: -0.5 * rr, sizeTau: 0.2, sizeVar: 0.4,
    heat: 1.0, emis: [1, 1, 1], alpha: 0.9, fadeIn: 0.01, fadeOut: 0.6, additive: 0.8,
    tile0: TILE.FLAME, tiles: TILE.FLAMES, roll: 3, sortBias: 2, lod: 0,
  }];
  return { emitters: out, light: null };
}

// =====================================================================================================
// TUNING: generic emitter presets for fx.addEmitter({ preset, ... })
// =====================================================================================================
export const EMITTER_PRESETS = {
  // boiler exhaust of a ship at anchor / raising steam.  radius = funnel mouth radius, `strength` 0..1 (haze .. heavy)
  funnel: (o) => {
    const r = o.radius || 1.6, k = o.strength != null ? o.strength : 0.4, H = o.rise || 60;
    return [{
      mode: MODE.PLUME, life: 150, octaves: 6, count: 32, radius: r, dir: [0, 1, 0], speed: [3, 6], drag: 0.8,
      rise: H, riseTau: H / 3.2, wInf: 0.08, wind: 1, windTau: 2.5, betaH: 0.3, betaX: 0.09, flat: 0.6, turb: 0.45,
      size: r * 1.3, sizeK: 0.65, sizeVar: 0.3, colA: mix3(COLOR.funnelOld, COLOR.funnel, k), colB: COLOR.funnelOld, colTau: 40,
      alpha: 0.12 + 0.6 * k, fadeIn: 0.4, fadeOut: 0.5, densRef: r * (2.5 + 6 * k), erode: 0.5, roll: 0.6, shadow: 0.35 + 0.3 * k,
    }];
  },
  // escaping steam: brilliant white, evaporates within seconds
  steam: (o) => {
    const r = o.radius || 1, H = o.rise || 25;
    return [{
      mode: MODE.PLUME, life: 14, octaves: 4, count: 32, radius: r, dir: o.dir || [0, 1, 0], cone: 0.2, speed: [6, 14], drag: 1.4,
      rise: H, riseTau: 5, wind: 1, windTau: 1.5, betaH: 0.4, betaX: 0.16, flat: 0.9, turb: 0.5,
      size: r * 1.2, sizeK: 0.7, sizeGrow: 2, sizeTau: 2, colA: COLOR.steam, colB: COLOR.steam, alpha: 0.6, fadeIn: 0.15, fadeOut: 0.65,
      densRef: r * 3 + 2, erode: 0.6, tile0: TILE.PUFF, tiles: TILE.PUFFS + TILE.WISPS, roll: 0.8, shadow: 0.25,
    }];
  },
  // --- ship presets (the ships system registers these: ids ships_steam_*, ships_funnel_*) -----------------------------------
  // wind-indicator steam jet at the bow of a carrier's flight deck steaming into the wind: a thin white wisp that the 30-40 kn
  // of wind over the deck lays flat and tears off aft within a few seconds (the ship moves; the puffs stay in the air).
  // radius = nozzle (m), `strength` 0..1 = how much steam
  deck_steam: (o) => {
    const r = o.radius || 0.3, k = o.strength != null ? o.strength : 0.6, H = o.rise != null ? o.rise : 1.5;
    return [{
      mode: MODE.PLUME, life: 3.4, octaves: 2, count: 48, radius: r, dir: [0, 1, 0], cone: 0.35, speed: [0.6, 1.8], drag: 1.6,
      rise: H, riseTau: 1.6, wind: 1, windTau: 0.45, betaH: 0.35, betaX: 0.11, flat: 0.55, turb: 0.35,
      size: 0.28 + 0.4 * r, sizeK: 0.55, sizeGrow: 1.6 + 1.2 * k, sizeTau: 1.5, sizeVar: 0.35, colA: COLOR.steam, colB: COLOR.steam,
      alpha: 0.22 + 0.3 * k, fadeIn: 0.06, fadeOut: 0.72, densRef: 1.4 + 1.2 * k, erode: 0.8, tile0: TILE.PUFF, tiles: TILE.PUFFS + TILE.WISPS,
      roll: 0.5, shadow: 0.08, lod: 0.6,
    }];
  },
  // funnel haze of a ship steaming at a steady high power on oil: a faint grey-brown veil, not a plume (the Kido Butai at 24 kn).
  // radius = funnel mouth, `strength` 0..1 (0.5 ~ a carrier, 1 ~ a battleship working up), rise = m
  funnel_haze: (o) => {
    const r = o.radius || 2.2, k = o.strength != null ? o.strength : 0.5, H = o.rise || 20;
    return [{
      mode: MODE.PLUME, life: 55, octaves: 5, count: 32, radius: r, dir: [0, 1, 0], speed: [3, 6], drag: 0.9,
      rise: H, riseTau: H / 2.6, wInf: 0.05, wind: 1, windTau: 1.6, betaH: 0.32, betaX: 0.1, flat: 0.55, turb: 0.4,
      size: r * 1.2, sizeK: 0.7, sizeGrow: 2.5, sizeTau: 6, sizeVar: 0.3, colA: lin(0x5f5a54), colB: lin(0x7d7974), colTau: 25,
      alpha: 0.035 + 0.06 * k, fadeIn: 0.5, fadeOut: 0.6, densRef: r * 3, erode: 0.7, tile0: TILE.PUFF, tiles: TILE.PUFFS + TILE.WISPS,
      roll: 0.4, shadow: 0.15, lod: 1.2,
    }];
  },
  // funnel smoke of a ship raising steam and getting under way (Nevada's sortie, the destroyers): brown-grey, denser while the
  // boilers are forced, leaning down-wind and trailing behind the moving ship.  `strength` 0..1
  funnel_smoke_underway: (o) => {
    const r = o.radius || 2.0, k = o.strength != null ? o.strength : 0.5, H = o.rise || 45;
    return [{
      // fs3: opacity grows with the square of the strength, so a destroyer at speed (0.2) leaves a thin light haze (a heavy
      // brown column from one of Ward's funnels at 06:45 before) while a battleship forcing her boilers (0.5) stays a plume
      mode: MODE.PLUME, life: 50 + 120 * k, octaves: k < 0.35 ? 5 : 6, count: 32, radius: r, dir: [0, 1, 0], speed: [4, 8], drag: 0.8,
      rise: H, riseTau: H / 3.4, wInf: 0.08, wind: 1, windTau: 2.0, betaH: 0.3 + 0.2 * (1 - k), betaX: 0.09 + 0.05 * (1 - k), flat: 0.6, turb: 0.45,
      size: r * 1.25, sizeK: 0.65, sizeVar: 0.3, colA: mix3(lin(0x8c877f), COLOR.funnel, k), colB: mix3(lin(0x9a968f), COLOR.funnelOld, k), colTau: 35,
      alpha: 0.02 + 0.12 * k + 0.4 * k * k, fadeIn: 0.4, fadeOut: 0.55, densRef: r * (2.5 + 4 * k), erode: 0.55 + 0.2 * (1 - k), tile0: TILE.PUFF, tiles: k < 0.35 ? TILE.PUFFS + TILE.WISPS : TILE.PUFFS,
      roll: 0.6, shadow: 0.15 + 0.4 * k,
    }];
  },
  // dust kicked up from coral / earth (taxiing aircraft, vehicles, collapsing structures)
  dust: (o) => {
    const r = o.radius || 4, H = o.rise || 10;
    return [{
      mode: MODE.PLUME, life: 40, octaves: 5, count: 32, radius: r, srcHeight: 0.5, rise: H, riseTau: 10, wind: 1, windTau: 1.5,
      betaH: 0.5, betaX: 0.12, flat: 0.6, turb: 0.5, size: r * 0.7 + 0.8, sizeK: 0.7, colA: COLOR.dustCoral, colB: COLOR.dustOld, colTau: 10,
      alpha: 0.5, fadeIn: 0.4, fadeOut: 0.6, densRef: r * 2.5 + 2, erode: 0.5, tile0: TILE.DUST, tiles: 1, roll: 0.5, shadow: 0.4,
    }];
  },
  // plain smoke source without flames; `smoke` 0..1 blackness
  smoke: (o) => {
    const f = buildFire({ kind: 'building', t0: 0, radius: o.radius || 5, smoke: o.smoke != null ? o.smoke : 0.6, plume: o.rise || 120 }, {});
    return [f.emitters[0]];
  },
};
