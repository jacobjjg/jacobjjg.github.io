// Vought SB2U-3 Vindicator - VMSB-231 at Ewa.
// Span 12.80 m, length 10.36 m, Pratt & Whitney R-1535 Twin Wasp Junior, two-blade 3.35 m propeller, fabric-covered rear fuselage.
import { PART, VIS } from '../planekit.js';
import { usNavyMarks, bomb, ORD, aerial, pitot, radialEngine, exhaustStubs, hook } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'sb2u', name: 'Vought SB2U-3 Vindicator', side: 'us', nat: 'navy', defaultUnit: '231-MB-',
  span: 12.8, length: 10.36, height: 3.12, cruiseKn: 132, maxKn: 211, crew: 2, gearTrack: 3.4, propDiameter: 3.35, engines: 1,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: { bomb500: VIS.LOAD_A },
  wreck: { rootX: 0.55, zA: -1.3, zB: 3.0 },
  marks: usNavyMarks({ wing: [4.6, 0.3, 0.55], fus: [3.6, 0.1, 0.38], code: [2.1, 0.0, 0.2], codeN: 8 }),
};

export function build(k) {
  const sill = 0.5;
  const farSt = radialEngine(k, { z: -3.45, r: 0.57, len: 1.15, open: 0.4, rEnd: 0.56, gills: 0, cyl: 7, dia: 3.35, blades: 2, hub: 0.13, chord: 0.07, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-2.29, 0.0, 0.53, 0.55, 0.58],
      [-1.2, 0.0, 0.54, 0.58, 0.68],
      [0.6, 0.0, 0.52, 0.58, 0.7],
      [3.2, 0.05, 0.38, 0.45, 0.48, { nt: 2.6 }],
      [5.6, 0.15, 0.15, 0.28, 0.25, { nt: 2.6 }],
      [6.4, 0.2, 0.04, 0.12, 0.1],
      [6.62, 0.2, 0, 0, { e: 1 }]],
    deck: { z0: -1.2, z1: 3.0, y: sill }, lines: [-1.4, 1.2], dem: -0.5, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (z > -2.29 && z < -1.2 && a < 0.12 ? PART.ANTIGLARE : null),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.45, -0.4, -2.3], 1, 0, { r: 0.05, out: 0.04 }));
  k.canopy(fus, {
    z0: -1.2, z1: 3.0, sill, n: 2.5,
    top: [[-1.2, 'fus'], [-0.7, 0.5], [1.6, 0.5], [2.4, 0.38], [3.0, 'fus']],
    frames: [-0.7, -0.25, 0.2, 0.65, 1.1, 1.55, 2.0, 2.5], rails: [1, 0.5, 0],
    slide: { z0: -0.7, z1: 0.2, d: 0.8 },
  });
  k.crew(0, sill, -0.3); k.crew(0, sill, 1.7, { face: 1 });
  k.anchors.cockpit = [0, 0.65, -0.3];
  aerial(k, [0, 1.0, -0.55], [0, 1.6, -0.65], [0, 1.75, 6.3]);

  const y0 = -0.48, xb = 1.7, xt = 6.4, dih = Math.tan(7.5 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.95, 2.8, y0, 0.15], [xb, -0.95, 2.8, y0, 0.15, 0, 1], [xt, -0.3, 1.4, y0 + (xt - xb) * dih, 0.09]],
    tip: 0.75, tipBias: 0.5, hinge: 0.75, cs: [{ x0: 0.7, x1: 4.1 }, { x0: 4.1, x1: 5.95 }],
  }));
  k.anchors.wingTanks = [[1.0, -0.4, 0.2], [-1.0, -0.4, 0.2]];
  { const p = wing.pt(5.6, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.45); }

  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 5.2, 1.4, 0.3, 0.09], [2.3, 5.55, 0.75, 0.3, 0.07]], tip: 0.45, hinge: 0.6, cs: [{ x0: 0.2, x1: 2.15 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.8, 1.85, 0, 0.08], [0.45, 5.1, 1.55, 0, 0.09], [1.42, 5.72, 0.85, 0, 0.08]], tip: 0.4, hinge: 0.5, cs: [{ x0: 0.1, x1: 1.35 }], camber: 0, up: 1,
  })));

  // undercarriage: legs swing aft, wheels turn flat; large leg fairings
  k.with({ mirror: true }, () => {
    k.gearLeg({ pivot: [xb, -0.45, -0.55], axle: [xb, -1.42, -0.5], R: 0.36, W: 0.2, retract: { axis: [1, 0, 0], angle: -90 }, legR: 0.05, fork: -1 });
    if (!k.far) k.with({ part: PART.WING }, () => k.ellipsoid([xb - 0.12, -0.52, -0.62], [0.14, 0.15, 0.4], { su: 6, sv: 4, up: 0 }));
  });
  k.tailWheel({ pivot: [0, 0.05, 6.0], axle: [0, -0.24, 6.12], R: 0.11 });
  hook(k, [0, fus.bot(5.3), 5.3], [0, fus.bot(6.2), 6.2]);

  const belly = fus.bot(0.0);
  bomb(k, [0, belly - 0.22, 0.0], ORD.us500, { vis: VIS.LOAD_A });
  k.anchors.loadStations.bomb500 = [0, belly - 0.22, 0];
}
