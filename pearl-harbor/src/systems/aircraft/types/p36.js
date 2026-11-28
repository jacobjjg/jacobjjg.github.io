// Curtiss P-36A (Hawk 75) - 46th and 47th Pursuit Squadrons, Wheeler / Haleiwa, December 1941.
// Span 11.38 m, length 8.69 m, Pratt & Whitney R-1830-13 Twin Wasp, three-blade 3.05 m propeller.
import { PART } from '../planekit.js';
import { usArmyMarks, radialEngine, exhaustStubs, gun } from '../planekit_parts.js';
import { curtissHawk } from './_curtiss.js';

export const meta = {
  id: 'p36', name: 'Curtiss P-36A', side: 'us', nat: 'army', defaultUnit: '15P',
  span: 11.38, length: 8.69, height: 2.9, cruiseKn: 225, maxKn: 272, crew: 1, gearTrack: 2.5, propDiameter: 3.05, engines: 1,
  schemes: ['army_od', 'army_metal'],
  loads: {},
  wreck: { rootX: 0.5, zA: -1.2, zB: 1.5 },
  marks: usArmyMarks({ wing: [4.5, 0.15, 0.5], fus: [2.75, 0.1, 0.38], army: [2.75, 0.2, 0.5], fin: [5.0, 0.95, 0.15], number: [1.75, 0.06, 0.4], rudder: [4.99, 0.25, 5.2, 1.6] }),
};

export function build(k) {
  const farSt = radialEngine(k, { z: -2.6, r: 0.61, len: 1.02, open: 0.43, rEnd: 0.59, gills: 8, cyl: 7, dia: 3.05, hub: 0.13, chord: 0.075, part: PART.FUSE, dem: -0.55 });
  curtissHawk(k, {
    noseSt: [...(k.far ? farSt : []), [-1.57, 0.0, 0.52, 0.54, 0.58], [-1.1, 0.0, 0.47, 0.52, 0.6]],
    lines: [-1.1], capA: PART.DARK, wingGuns: [],
  });
  if (!k.far) {
    k.with({ mirror: true }, () => exhaustStubs(k, [0.5, -0.3, -1.6], 1, 0, { r: 0.05, out: 0.04 }));
    // gun troughs of the two cowl guns
    k.at({ t: [0.22, 0, 0] }, () => gun(k, [0, 0.52, -1.9], 0.5, 0.014));
    k.at({ t: [-0.22, 0, 0] }, () => gun(k, [0, 0.52, -1.9], 0.5, 0.014));
  }
}
