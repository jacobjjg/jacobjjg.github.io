// Mitsubishi A6M2 Model 21, Type 0 carrier fighter ("Zero") - December 1941.
// Span 12.0 m, length 9.06 m, Nakajima Sakae 12, three-blade 2.9 m propeller, inward-retracting undercarriage (track 3.5 m).
import { PART, VIS } from '../planekit.js';
import { ijnMarks, dropTank, aerial, pitot, gun, hook, exhaustStubs } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'a6m', name: 'Mitsubishi A6M2 Model 21 "Zero"', side: 'jp', nat: 'jp',
  span: 12.0, length: 9.06, height: 3.05, cruiseKn: 180, maxKn: 288, crew: 1, gearTrack: 3.5, propDiameter: 2.9, engines: 1,
  schemes: ['ijn_ameiro'],
  loads: { tank: VIS.LOAD_A },
  wreck: { rootX: 0.5, zA: -1.3, zB: 1.7 },
  marks: ijnMarks({ wing: [3.95, 0.02, 0.6], fus: [2.6, 0.04, 0.37], band: [3.2, 0.12], code: [4.66, 0.98, 0.19] }),
};

export function build(k) {
  const sill = 0.4;
  // ---- fuselage (the far model includes the cowling as its nose) ----
  const cowlSt = k.far ? [[-3.02, 0, 0.42, 0.42], [-2.84, 0, 0.575, 0.575], [-2.07, 0, 0.56, 0.56]] : [];
  const fus = k.body({
    st: [...cowlSt,
      [-2.06, 0.0, 0.5, 0.52, 0.52],
      [-1.2, 0.0, 0.5, 0.56, 0.58],
      [0.0, 0.0, 0.47, 0.56, 0.62],
      [1.6, 0.04, 0.38, 0.5, 0.52],
      [3.4, 0.12, 0.2, 0.34, 0.33],
      [4.9, 0.2, 0.06, 0.2, 0.15],
      [5.51, 0.22, 0, 0, { e: 1 }]],
    deck: { z0: -0.92, z1: 1.9, y: sill }, lines: [-1.25], dem: -0.5,
    capA: k.far ? undefined : PART.DARK, zPart: k.far ? (z) => (z < -2.06 ? PART.COWL : PART.FUSE) : null,
  });
  // ---- engine: Sakae 12 in a close cowling with cooling gills ----
  if (!k.far) {
    k.at({ t: [0, 0, -3.02] }, () => k.with({ part: PART.COWL }, () => k.cowl({ r: 0.575, len: 0.98, open: 0.41, rEnd: 0.56, gills: 10, gillOpen: 0.015, cyl: 7 })));
    // carburettor intake under the cowl lip, exhaust collector outlets
    k.with({ part: PART.COWL }, () => k.body({ st: [[-3.0, -0.6, 0.1, 0.06, 0.07], [-2.6, -0.61, 0.12, 0.07, 0.08], [-2.08, -0.56, 0.07, 0.04, 0.04]], seg: [4, 6, 8], capA: PART.DARK, up: 1 }));
    k.with({ mirror: true }, () => exhaustStubs(k, [0.36, -0.42, -2.12], 1, 0, { r: 0.045, out: 0.05 }));
  }
  k.prop({ c: [0, 0, -3.06], dia: 2.9, n: 3, spinner: { len: 0.48, r: 0.22 }, chord: 0.07 });
  k.with({ mirror: true }, () => gun(k, [0.13, 0.5, -2.1], 0.25, 0.012));

  // ---- canopy and pilot ----
  k.canopy(fus, {
    z0: -0.92, z1: 1.9, sill, n: 2.5,
    top: [[-0.92, 'fus'], [-0.5, 0.5], [0.55, 0.52], [1.25, 0.36], [1.9, 'fus']],
    frames: [-0.5, -0.15, 0.2, 0.55, 0.95, 1.4], rails: [1, 0.5, 0],
    slide: { z0: -0.5, z1: 0.55, d: 0.95 },
  });
  k.crew(0, sill, 0.05);
  k.anchors.cockpit = [0, 0.55, 0.05];
  aerial(k, [0, 0.9, 0.9], [0, 1.42, 0.72], [0, 1.52, 5.0]);

  // ---- wing: 5.7 deg dihedral, rounded folding tips ----
  const dih = Math.tan(5.7 * DEG), y0 = -0.43;
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -1.1, 2.5, y0, 0.15], [6.0, -0.62, 1.2, y0 + 6.0 * dih, 0.09]],
    tip: 0.75, tipBias: 0.42, hinge: 0.74, cs: [{ x0: 0.62, x1: 3.15 }, { x0: 3.15, x1: 5.5 }],
  }));
  k.anchors.wingTanks = [[1.2, -0.35, 0], [-1.2, -0.35, 0]];
  k.with({ mirror: true }, () => gun(k, wing.pt(1.95, 0.0, 0), 0.32, 0.02));
  { const p = wing.pt(4.7, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.5); }

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 3.62, 1.36, 0.3, 0.09], [2.35, 4.03, 0.6, 0.3, 0.07]], tip: 0.42, hinge: 0.62, cs: [{ x0: 0.22, x1: 2.2 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.22, 0], rz: 90 }, () => k.surf({
    st: [[0, 3.5, 1.9, 0, 0.08], [0.55, 3.95, 1.45, 0, 0.09], [1.33, 4.55, 0.72, 0, 0.08]], tip: 0.36, tipBias: 0.5, hinge: 0.58, cs: [{ x0: 0.1, x1: 1.28 }], camber: 0, up: 1,
  })));

  // ---- undercarriage ----
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [1.9, -0.36, -0.72], axle: [1.75, -1.34, -0.78], R: 0.3, W: 0.175, retract: { axis: [0, 0, 1], angle: -86 }, door: 'leg', doorW: 0.44, doorLow: -0.2, fork: 1 }));
  if (k.hero) k.with({ part: PART.DARK, vis: VIS.GEAR, mirror: true }, () => {
    const a = wing.pt(0.55, 0.1, -1), b = wing.pt(1.25, 0.1, -1), c = wing.pt(1.25, 0.36, -1), d = wing.pt(0.55, 0.36, -1);
    k.plate([[a[0], a[1] - 0.004, a[2]], [b[0], b[1] - 0.004, b[2]], [c[0], c[1] - 0.004, c[2]], [d[0], d[1] - 0.004, d[2]]], { up: 0 });
  });
  k.tailWheel({ pivot: [0, 0.02, 4.8], axle: [0, -0.28, 4.98], R: 0.09 });
  hook(k, [0, fus.bot(3.75) - 0.02, 3.75], [0, fus.bot(4.75) - 0.02, 4.75]);

  // ---- 330 litre drop tank ----
  dropTank(k, [0, -0.95, -0.25], 1.9, 0.58);
  k.anchors.loadStations.tank = [0, -0.95, -0.25];
}
