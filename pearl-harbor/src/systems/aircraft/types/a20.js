// Douglas A-20A Havoc - 58th Bombardment Squadron (Light), Hickam.
// Span 18.69 m, length 14.5 m, two Wright R-2600s, shoulder wing, tricycle undercarriage, glazed bombardier nose.
import { PART, VIS } from '../planekit.js';
import { usArmyMarks, nacelle, aerial } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'a20', name: 'Douglas A-20A Havoc', side: 'us', nat: 'army', defaultUnit: '58B',
  span: 18.69, length: 14.5, height: 5.36, cruiseKn: 230, maxKn: 302, crew: 3, gearTrack: 5.5, propDiameter: 3.43, engines: 2,
  schemes: ['army_od'],
  loads: {},
  panel: [0.7, 0.5, 0.65],
  wreck: { rootX: 0.7, zA: -2.2, zB: 3.0 },
  marks: usArmyMarks({ wing: [7.4, 0.85, 0.75], fus: [4.3, 0.1, 0.5], army: [5.3, 0.9, 0.7], fin: [7.75, 2.2, 0.22] }),
};

export function build(k) {
  const fus = k.body({
    st: [
      [-5.6, -0.2, 0, 0, { e: 1 }],
      [-4.9, -0.15, 0.48, 0.52, 0.55],
      [-4.0, -0.1, 0.6, 0.68, 0.78],
      [-3.4, -0.05, 0.62, 0.74, 0.88, { s: 1 }],
      [-2.9, 0.0, 0.62, 1.12, 0.95],
      [-1.7, 0.0, 0.62, 1.08, 0.98],
      [0.0, 0.0, 0.62, 0.86, 1.0],
      [2.6, 0.05, 0.58, 0.82, 0.88],
      [5.6, 0.3, 0.36, 0.55, 0.5],
      [8.2, 0.55, 0.1, 0.25, 0.2],
      [8.9, 0.6, 0, 0, { e: 1 }]],
    seg: [6, 10, 20], max: [7, 14, 40], dem: -0.3, lines: [-4.45, -3.4],
    partFn: (z, a) => {
      if (z < -4.45) return PART.GLASS;                                           // bombardier's nose
      if (z > -3.4 && z < -1.7 && a < 0.2 && a > 0.03) return PART.GLASS;         // pilot's canopy
      if (z > 1.4 && z < 2.9 && a < 0.16) return PART.GLASS;                      // rear gunner's canopy
      if (z > -4.45 && z < -3.4 && a < 0.12) return PART.ANTIGLARE;
      return null;
    },
  });
  k.anchors.cockpit = [0, 0.9, -2.6];
  if (k.hero) k.crew(0, 0.72, -2.55, { s: 0.92 });
  aerial(k, [0, 1.08, -1.9], [0, 1.6, -1.95], [0, 3.3, 8.1]);

  // ---- shoulder wing ----
  const y0 = 0.42, xt = 9.345, dih = Math.tan(7 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -1.25, 3.7, y0, 0.17], [xt, -0.15, 1.4, y0 + xt * dih, 0.1]],
    tip: 0.7, tipBias: 0.5, hinge: 0.76, cs: [{ x0: 0.8, x1: 5.6 }, { x0: 5.6, x1: 8.8 }], camber: 0.02,
  }));
  k.anchors.wingTanks = [[1.5, 0.5, 0.2], [-1.5, 0.5, 0.2]];
  const xn = 2.75;
  for (const sx of [1, -1]) {
    const w = wing.at(xn), yn = w.y - 0.32;
    nacelle(k, {
      x: sx * xn, y: yn, z: w.le - 2.3, r: 0.76, cowlLen: 1.3, dia: 3.43, gills: 10, hub: 0.2, chord: 0.075, cyl: 7,
      mid: [[w.le + 0.3, yn - 0.05, 0.66, 0.6, 0.72], [w.le + w.c * 0.7, yn - 0.05, 0.5, 0.42, 0.55]],
      zEnd: w.le + w.c + 1.3, yEnd: yn + 0.0, wEnd: 0.05, hEnd: 0.05,
    });
  }

  // ---- tail: dihedral tailplane, tall single fin ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 6.6, 2.0, 0.75, 0.1], [3.2, 7.35, 0.9, 0.75 + 3.2 * Math.tan(10 * DEG), 0.08]], tip: 0.5, hinge: 0.62, cs: [{ x0: 0.4, x1: 3.0 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.8, 0], rz: 90 }, () => k.surf({
    st: [[0, 5.9, 2.95, 0, 0.05], [0.5, 6.45, 2.4, 0, 0.08, 0, 1], [2.7, 7.6, 1.15, 0, 0.08]], tip: 0.55, hinge: 0.58, cs: [{ x0: 0.5, x1: 2.6 }], camber: 0, up: 1,
  })));

  // ---- tricycle undercarriage ----
  const w = wing.at(xn);
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [xn, w.y - 0.75, w.le + 1.5], axle: [xn, -2.05, w.le + 1.6], R: 0.5, W: 0.3, retract: { axis: [1, 0, 0], angle: -88 }, legR: 0.075, fork: -1 }));
  k.gearLeg({ pivot: [0, -0.85, -4.0], axle: [0, -2.2, -4.1], R: 0.35, W: 0.2, retract: { axis: [1, 0, 0], angle: -95 }, legR: 0.055, fork: 0 });
}
