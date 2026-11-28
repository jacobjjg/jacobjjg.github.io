// Curtiss P-40B / P-40C (Hawk 81) - 15th and 18th Pursuit Groups, Wheeler / Bellows / Haleiwa, December 1941.
// Span 11.37 m, length 9.66 m, Allison V-1710-33, three-blade 3.35 m Curtiss Electric propeller.
import { PART } from '../planekit.js';
import { usArmyMarks, gun, exhaustStubs } from '../planekit_parts.js';
import { curtissHawk } from './_curtiss.js';

export const meta = {
  id: 'p40', name: 'Curtiss P-40B/C', side: 'us', nat: 'army', defaultUnit: '18P',
  span: 11.37, length: 9.66, height: 3.22, cruiseKn: 235, maxKn: 306, crew: 1, gearTrack: 2.5, propDiameter: 3.35, engines: 1,
  schemes: ['army_od'],
  loads: {},
  wreck: { rootX: 0.5, zA: -1.2, zB: 1.5 },
  marks: usArmyMarks({ wing: [4.5, 0.15, 0.5], fus: [2.75, 0.1, 0.38], army: [2.75, 0.2, 0.5], fin: [5.0, 0.95, 0.15], number: [1.75, 0.06, 0.4] }),
};

export function build(k) {
  // long Allison nose with the deep chin radiator
  curtissHawk(k, {
    noseSt: [[-3.14, 0.0, 0.29, 0.29, 0.3], [-2.6, 0.0, 0.37, 0.4, 0.44, { nt: 2.3 }], [-1.6, 0.0, 0.42, 0.47, 0.56, { nt: 2.3 }]],
    lines: [-2.95, -1.25], capA: PART.DARK, wingGuns: [2.25, 2.5],
  });
  k.prop({ c: [0, 0, -3.15], dia: 3.35, n: 3, spinner: { len: 0.6, r: 0.29, pow: 0.7 }, chord: 0.072 });
  // chin radiator: intake under the spinner, cooling flaps at the rear
  k.with({ part: PART.FUSE }, () => k.body({
    st: [[-2.86, -0.4, 0.25, 0.18, 0.22, { nt: 2.4 }], [-2.3, -0.44, 0.31, 0.2, 0.36, { nt: 2.4 }], [-1.5, -0.44, 0.31, 0.2, 0.38], [-0.85, -0.42, 0.24, 0.15, 0.2], [-0.5, -0.42, 0.1, 0.06, 0.08]],
    seg: [4, 8, 12], max: [3, 5, 12], capA: PART.DARK, up: 0.2, lines: [-0.95],
  }));
  if (!k.far) {
    // carburettor air scoop on top of the cowl, fairings of the two synchronised .50 cal guns
    k.with({ part: PART.FUSE }, () => k.body({ st: [[-2.95, 0.36, 0.07, 0.07, 0.05], [-2.4, 0.42, 0.08, 0.08, 0.06], [-1.75, 0.46, 0.05, 0.04, 0.03]], seg: [4, 6, 8], max: [3, 3, 6], capA: PART.DARK, up: 1 }));
    k.with({ mirror: true }, () => {
      k.with({ part: PART.FUSE }, () => k.body({ st: [[-2.75, 0.3, 0.05, 0.05, 0.05], [-2.0, 0.36, 0.07, 0.07, 0.06], [-1.2, 0.42, 0.04, 0.03, 0.03]].map((s) => [s[0], s[1], s[2], s[3], s[4]]), seg: [4, 6, 8], max: [3, 3, 6], up: 1 }));
      exhaustStubs(k, [0.375, 0.12, -2.62], 6, 0.17, { r: 0.026, out: 0.05 });
    });
    k.at({ t: [0.2, 0, 0] }, () => gun(k, [0, 0.33, -2.75], 0.28, 0.014));
    k.at({ t: [-0.2, 0, 0] }, () => gun(k, [0, 0.33, -2.75], 0.28, 0.014));
  }
}
