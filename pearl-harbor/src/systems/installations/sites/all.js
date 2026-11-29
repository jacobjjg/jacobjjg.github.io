// installations / sites / all - runs every site builder in priority order.  Renderer-free.
import { buildPearl } from './pearl.js';
import { buildAirfields } from './airfields.js';
import { buildHonolulu } from './honolulu.js';

// Schofield quadrangles read off assets/geo/island_color.jpg (world x, z, heading of one side, outer size m)
export const SCHOFIELD_QUADS = [[-9950, -14300, 45, 190], [-9740, -14140, 45, 170], [-9450, -13850, 45, 170], [-9130, -13620, 45, 170]];

/** R = { geo: research/geography.json, air: research/airfields.json, ships: research/us_ships.json } */
export function buildAll(L, R) {
  R.schofieldQuads = SCHOFIELD_QUADS;
  buildPearl(L, R);
  buildAirfields(L, R);
  buildHonolulu(L, R);
  return L;
}
