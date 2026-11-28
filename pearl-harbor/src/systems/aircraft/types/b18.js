// Douglas B-18 Bolo - the most numerous bomber at Hickam (5th and 11th Bombardment Groups).
// Span 27.28 m, length 17.63 m, two Wright R-1820s; DC-2 wing under a deep bomber fuselage with a rounded nose.
import { PART } from '../planekit.js';
import { usArmyMarks, nacelle, aerial } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'b18', name: 'Douglas B-18 Bolo', side: 'us', nat: 'army', defaultUnit: '5B',
  span: 27.28, length: 17.63, height: 4.62, cruiseKn: 145, maxKn: 187, crew: 6, gearTrack: 5.5, propDiameter: 3.5, engines: 2,
  schemes: ['army_od', 'army_metal'],
  loads: {},
  panel: [0.85, 0.55, 0.75],
  wreck: { rootX: 1.05, zA: -2.5, zB: 3.6 },
  marks: usArmyMarks({ wing: [10.9, 0.9, 1.0], fus: [5.2, 0.15, 0.6], army: [7.6, 0.95, 0.95], fin: [8.5, 2.3, 0.26], rudder: [8.95, 0.9, 9.3, 3.5] }),
};

export function build(k) {
  const fus = k.body({
    st: [
      [-7.6, -0.25, 0, 0, { e: 1 }],
      [-6.9, -0.2, 0.72, 0.8, 0.82],
      [-6.0, -0.1, 0.95, 1.05, 1.08],
      [-5.0, 0.0, 1.0, 1.22, 1.2, { s: 1 }],
      [-4.4, 0.0, 1.0, 1.45, 1.2],
      [-2.0, 0.0, 1.0, 1.4, 1.2],
      [2.5, 0.0, 1.0, 1.28, 1.15],
      [6.0, 0.25, 0.62, 0.8, 0.7],
      [9.0, 0.5, 0.16, 0.3, 0.24],
      [10.03, 0.55, 0, 0, { e: 1 }]],
    seg: [6, 12, 22], max: [6, 14, 40], dem: -0.35, lines: [-6.6, -5.0, 2.9],
    partFn: (z, a) => {
      if (z < -6.6 && a > 0.2) return PART.GLASS;                                 // bombardier's glazing under the nose
      if (z > -7.4 && z < -6.6 && a < 0.2) return PART.GLASS;                     // nose turret dome
      if (z > -5.0 && z < -3.9 && a > 0.04 && a < 0.2) return PART.GLASS;         // flight deck
      if (z > -6.5 && z < -5.0 && a < 0.1) return PART.ANTIGLARE;
      if (z > -3.3 && z < 2.3 && a > 0.19 && a < 0.235 && Math.floor((z + 3.3) / 0.7) % 2 === 0) return PART.GLASS;   // cabin windows
      return null;
    },
  });
  k.anchors.cockpit = [0, 1.0, -4.4];
  if (!k.far) {
    k.with({ part: PART.GLASS }, () => k.ellipsoid([0, 1.42, 3.4], [0.5, 0.3, 0.6], {}));   // dorsal turret (retracted)
    aerial(k, [0, 1.42, -3.6], [0, 1.95, -3.65], [0, 3.6, 9.2]);
  }
  if (k.hero) for (const x of [-0.4, 0.4]) k.crew(x, 0.98, -4.35, { s: 0.9 });

  // ---- DC-2 wing: flat centre section through the nacelles, dihedral and strong leading-edge sweep outboard ----
  const y0 = -0.8, xb = 2.75, xt = 13.64, dih = Math.tan(5.5 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -2.35, 5.1, y0, 0.17], [xb, -2.05, 4.6, y0, 0.16, 0, 1], [xt, -0.2, 1.6, y0 + (xt - xb) * dih, 0.1]],
    tip: 0.85, tipBias: 0.55, hinge: 0.76, cs: [{ x0: 1.2, x1: 7.6 }, { x0: 7.6, x1: 12.9 }], camber: 0.02,
  }));
  k.anchors.wingTanks = [[1.6, -0.7, -0.3], [-1.6, -0.7, -0.3]];
  for (const sx of [1, -1]) {
    const w = wing.at(xb), yn = w.y + 0.12;
    nacelle(k, {
      x: sx * xb, y: yn, z: w.le - 2.35, r: 0.72, cowlLen: 1.2, dia: 3.5, gills: 10, hub: 0.2, chord: 0.07,
      mid: [[w.le + 0.2, yn - 0.1, 0.64, 0.5, 0.75], [w.le + w.c * 0.5, yn - 0.2, 0.5, 0.3, 0.6]],
      zEnd: w.le + w.c * 0.86, yEnd: yn - 0.2, wEnd: 0.1, hEnd: 0.08,
    });
  }

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 7.2, 2.6, 0.75, 0.1], [4.0, 8.4, 1.0, 0.75, 0.08]], tip: 0.6, hinge: 0.62, cs: [{ x0: 0.5, x1: 3.8 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.85, 0], rz: 90 }, () => k.surf({
    st: [[0, 5.0, 4.75, 0, 0.02], [0.45, 6.9, 2.95, 0, 0.07, 0, 1], [2.75, 8.6, 1.2, 0, 0.08]], tip: 0.55, hinge: 0.58, cs: [{ x0: 0.45, x1: 2.65 }], camber: 0, up: 1,
  })));

  // ---- undercarriage: main wheels retract forward into the nacelles and stay half exposed ----
  const zg = wing.at(xb).le + 1.2;
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [xb, -0.95, zg], axle: [xb, -1.78, zg + 0.05], R: 0.56, W: 0.34, retract: { axis: [1, 0, 0], angle: 75 }, legR: 0.08, fork: -1 }));
  k.tailWheel({ pivot: [0, 0.2, 8.2], axle: [0, -0.36, 8.38], R: 0.22, W: 0.14 });
}
