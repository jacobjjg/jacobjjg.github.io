// Boeing B-17D (and the visually near-identical B-17C) - 5th and 11th Bombardment Groups at Hickam; four B-17Cs of the
// 38th Reconnaissance Squadron arrived from California during the attack.  Length 20.68 m, small "shark" fin.
import { usArmyMarks } from '../planekit_parts.js';
import { buildB17 } from './_b17.js';

export const meta = {
  id: 'b17d', name: 'Boeing B-17C/D Flying Fortress', side: 'us', nat: 'army', defaultUnit: '11B',
  span: 31.62, length: 20.68, height: 4.7, cruiseKn: 195, maxKn: 281, crew: 9, gearTrack: 6.44, propDiameter: 3.53, engines: 4,
  schemes: ['army_od', 'army_metal'],   // r5: olive drab first (environment.md: the Hawaii B-17C/Ds were camouflaged in 1941; bare metal only 'possibly', open question 12)
  loads: {},
  panel: [0.9, 0.6, 0.8],
  wreck: { rootX: 1.2, zA: -3.0, zB: 4.2 },
  marks: usArmyMarks({ wing: [12.8, 0.75, 1.05], fus: [6.4, 0.15, 0.62], army: [9.8, 0.8, 1.0], fin: [10.9, 2.35, 0.27], rudder: [11.35, 0.9, 11.75, 3.75] }),
};
export function build(k) { buildB17(k, false); }
