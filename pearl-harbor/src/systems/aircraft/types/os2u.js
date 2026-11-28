// Vought OS2U Kingfisher - battleship observation floatplane (catapults and turret tops of Battleship Row; VO squadrons at Ford Island).
// Span 10.95 m, length 10.31 m on floats, Pratt & Whitney R-985, two-blade 2.59 m propeller, central float + wing-tip floats.
import { PART, VIS } from '../planekit.js';
import { usNavyMarks, radialEngine, strut, float, aerial, exhaustStubs, wire } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'os2u', name: 'Vought OS2U Kingfisher', side: 'us', nat: 'navy', defaultUnit: '1-O-',
  span: 10.95, length: 10.31, height: 4.61, cruiseKn: 103, maxKn: 143, crew: 2, gearTrack: 2.2, propDiameter: 2.59, engines: 1, floatplane: true, fixedGear: true,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: {},
  water: { y: 2.02, pitch: 2.5 },
  wreck: { rootX: 0.55, zA: -1.0, zB: 2.6 },
  marks: usNavyMarks({ wing: [3.9, 0.35, 0.5], fus: [3.3, 0.08, 0.36], code: [1.95, -0.05, 0.2], codeN: 6 }),
};

export function build(k) {
  const sill = 0.48;
  const farSt = radialEngine(k, { z: -2.6, r: 0.6, len: 0.95, open: 0.42, rEnd: 0.58, gills: 0, cyl: 9, dia: 2.59, blades: 2, hub: 0.12, chord: 0.085, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-1.64, 0.0, 0.52, 0.54, 0.58],
      [-0.8, 0.0, 0.52, 0.58, 0.66],
      [1.0, 0.0, 0.5, 0.56, 0.66],
      [3.2, 0.06, 0.36, 0.44, 0.46],
      [5.4, 0.18, 0.14, 0.26, 0.24],
      [6.1, 0.22, 0.03, 0.1, 0.1],
      [6.3, 0.22, 0, 0, { e: 1 }]],
    deck: { z0: -0.85, z1: 2.9, y: sill }, lines: [-0.95], dem: -0.5, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (z > -1.64 && z < -0.85 && a < 0.12 ? PART.ANTIGLARE : null),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.45, -0.4, -1.66], 1, 0, { r: 0.045, out: 0.04 }));
  k.canopy(fus, {
    z0: -0.85, z1: 2.9, sill, n: 2.5,
    top: [[-0.85, 'fus'], [-0.4, 0.5], [0.6, 0.5], [1.0, 0.36], [1.5, 0.36], [1.9, 0.48], [2.5, 0.42], [2.9, 'fus']],
    frames: [-0.4, 0.1, 0.6, 1.0, 1.5, 1.9, 2.5], rails: [1, 0.5, 0],
    slide: { z0: -0.4, z1: 0.6, d: 0.6 },
  });
  k.crew(0, sill, 0.05); k.crew(0, sill, 2.15, { face: 1 });
  k.anchors.cockpit = [0, 0.6, 0.05];
  aerial(k, [0, 0.98, 0.3], [0, 1.5, 0.25], [0, 1.95, 5.9]);

  // ---- wing: constant-chord inner panels, tapered outer panels with rounded tips ----
  const y0 = -0.3, xt = 5.475, dih = Math.tan(6 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.75, 2.3, y0, 0.15], [2.3, -0.75, 2.3, y0 + 2.3 * dih, 0.14, 0, 1], [xt, -0.35, 1.3, y0 + xt * dih, 0.1]],
    tip: 0.6, tipBias: 0.5, hinge: 0.7, cs: [{ x0: 0.65, x1: 5.0 }],
  }));
  k.anchors.wingTanks = [[0.9, -0.25, 0.2], [-0.9, -0.25, 0.2]];

  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.9, 1.3, 0.36, 0.09], [2.05, 5.2, 0.75, 0.36, 0.07]], tip: 0.4, hinge: 0.58, cs: [{ x0: 0.2, x1: 1.95 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.4, 1.95, 0, 0.07], [0.5, 4.75, 1.6, 0, 0.09], [1.7, 5.4, 0.85, 0, 0.08]], tip: 0.42, hinge: 0.5, cs: [{ x0: 0.1, x1: 1.6 }], camber: 0, up: 1,
  })));

  // ---- central float on its pylon, stabilising floats under the wings ----
  const fTop = -1.5, fz = -4.0, fl = 8.4;
  float(k, [0, fTop, fz], fl, 1.02, 0.98);
  k.with({ part: PART.FLOAT }, () => k.body({ st: [[-1.2, -1.1, 0.03, 0.5, 0.5], [-0.6, -1.1, 0.1, 0.5, 0.5, { nt: 4 }], [0.9, -1.1, 0.1, 0.5, 0.5, { nt: 4 }], [1.9, -1.1, 0.03, 0.5, 0.5]], seg: [4, 4, 8], max: [2, 4, 6], up: 0.3 }));
  if (!k.far) k.with({ mirror: true }, () => { strut(k, [0.35, -0.6, 2.2], [0.25, fTop - 0.05, 2.9], 0.035); wire(k, [0.4, -0.6, -1.2], [0.3, fTop - 0.05, -2.6]); });
  k.with({ mirror: true }, () => {
    const p = wing.pt(4.25, 0.35, -1);
    float(k, [4.25, p[1] - 0.72, p[2] - 1.0], 2.3, 0.42, 0.45);
    strut(k, [4.25, p[1], p[2] - 0.25], [4.25, p[1] - 0.75, p[2] - 0.3], 0.04);
    strut(k, [4.25, p[1], p[2] + 0.45], [4.25, p[1] - 0.75, p[2] + 0.35], 0.04);
  });
  k.contacts.push([fz + fl * 0.28, fTop - 0.98, 0], [fz + fl * 0.52, fTop - 0.98, 0]);
}
