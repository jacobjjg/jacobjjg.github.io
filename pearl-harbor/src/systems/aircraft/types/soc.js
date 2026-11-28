// Curtiss SOC Seagull - cruiser scout-observation biplane (catapults of the cruisers in harbor; Ford Island).
// Span 10.97 m, length 9.58 m on floats, Pratt & Whitney R-1340, two-blade 2.74 m propeller, central float + wing-tip floats.
import { PART, VIS } from '../planekit.js';
import { usNavyMarks, radialEngine, strut, float, aerial, exhaustStubs, wire } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'soc', name: 'Curtiss SOC Seagull', side: 'us', nat: 'navy', defaultUnit: '9-CS-',
  span: 10.97, length: 9.58, height: 4.5, cruiseKn: 116, maxKn: 143, crew: 2, gearTrack: 2.2, propDiameter: 2.74, engines: 1, floatplane: true, fixedGear: true,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: {},
  water: { y: 2.0, pitch: 2.5 },
  panel: [0.4, 0.4, 0.55],
  wreck: { rootX: 0.5, zA: -1.0, zB: 2.4 },
  marks: usNavyMarks({ biplane: true, wing: [4.2, -0.2, 0.5], wingLow: [4.0, 0.45, 0.48], fus: [2.9, 0.05, 0.34], code: [1.7, -0.1, 0.2], codeN: 6 }),
};

export function build(k) {
  const sill = 0.48;
  const farSt = radialEngine(k, { z: -2.45, r: 0.63, len: 0.95, open: 0.44, rEnd: 0.6, gills: 0, cyl: 9, dia: 2.74, blades: 2, hub: 0.12, chord: 0.085, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-1.49, 0.0, 0.5, 0.52, 0.56],
      [-0.6, 0.0, 0.5, 0.56, 0.64],
      [1.0, 0.0, 0.48, 0.54, 0.62, { nt: 2.5 }],
      [3.0, 0.06, 0.34, 0.42, 0.44, { nt: 2.6 }],
      [4.9, 0.18, 0.12, 0.24, 0.22, { nt: 2.6 }],
      [5.5, 0.2, 0.03, 0.1, 0.1],
      [5.62, 0.2, 0, 0, { e: 1 }]],
    deck: { z0: -0.75, z1: 2.6, y: sill }, lines: [-0.85, 0.9], dem: -0.5, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (z > -1.49 && z < -0.75 && a < 0.12 ? PART.ANTIGLARE : null),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.45, -0.38, -1.5], 1, 0, { r: 0.045, out: 0.04 }));
  k.canopy(fus, {
    z0: -0.75, z1: 2.6, sill, n: 2.5,
    top: [[-0.75, 'fus'], [-0.35, 0.46], [1.5, 0.46], [2.1, 0.36], [2.6, 'fus']],
    frames: [-0.35, 0.1, 0.55, 1.0, 1.5, 2.1], rails: [1, 0.5, 0],
    slide: { z0: -0.35, z1: 0.55, d: 0.6 },
  });
  k.crew(0, sill, 0.0); k.crew(0, sill, 1.5, { face: 1 });
  k.anchors.cockpit = [0, 0.6, 0];

  // ---- biplane wings: upper wing ahead of and above the lower, both with slight sweep and dihedral ----
  const ub = 5.485, lb = 5.2, uy = 1.42, ly = -0.56, dih = Math.tan(2.5 * DEG), sw = Math.tan(4 * DEG);
  const mk = (b, y, le, c, part) => k.with({ part, mirror: true }, () => k.surf({
    st: [[0, le, c, y, 0.11], [b, le + b * sw, c, y + b * dih, 0.11]], tip: 0.55, tipBias: 0.5, hinge: 0.74, cs: [{ x0: b * 0.5, x1: b - 0.5 }], camber: 0.03,
  }));
  const up = mk(ub, uy, -1.35, 1.65, PART.WING), lo = mk(lb, ly, -0.6, 1.5, PART.FABRIC);
  k.anchors.wingTanks = [[0, uy, -0.6]];
  k.with({ mirror: true }, () => {
    // N interplane struts, cabane struts, bracing wires
    const x = 3.55;
    const a = up.pt(x, 0.15, -1), b = up.pt(x, 0.7, -1), c = lo.pt(x, 0.12, 1), d = lo.pt(x, 0.72, 1);
    strut(k, a, c, 0.038); strut(k, b, d, 0.038); if (!k.far) strut(k, a, d, 0.03);
    const e = up.pt(0.42, 0.2, -1), f = up.pt(0.42, 0.7, -1);
    strut(k, e, [0.45, 0.5, -0.9], 0.03); if (!k.far) { strut(k, f, [0.45, 0.5, -0.9], 0.03); strut(k, f, [0.42, 0.5, 0.0], 0.03); }
    wire(k, up.pt(x, 0.3, -1), lo.pt(0.6, 0.3, 1)); wire(k, lo.pt(x, 0.3, 1), up.pt(0.6, 0.3, -1));
  });

  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.25, 1.25, 0.36, 0.08], [1.95, 4.55, 0.75, 0.36, 0.06]], tip: 0.42, hinge: 0.55, cs: [{ x0: 0.2, x1: 1.85 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 3.9, 1.9, 0, 0.07], [0.5, 4.2, 1.6, 0, 0.08], [1.55, 4.85, 0.85, 0, 0.07]], tip: 0.45, hinge: 0.48, cs: [{ x0: 0.1, x1: 1.45 }], camber: 0, up: 1,
  })));
  aerial(k, [0, uy + 0.12, -0.5], [0, uy + 0.45, -0.5], [0, 1.8, 5.2]);

  // ---- central float and wing-tip floats ----
  const fTop = -1.52, fz = -3.7, fl = 8.1;
  float(k, [0, fTop, fz], fl, 1.0, 0.95);
  k.with({ mirror: true }, () => { strut(k, [0.4, -0.55, -1.0], [0.3, fTop - 0.05, -1.6], 0.045); strut(k, [0.35, -0.6, 1.6], [0.28, fTop - 0.05, 1.9], 0.045); if (!k.far) strut(k, [0.4, -0.55, -1.0], [0.28, fTop - 0.05, 0.4], 0.035); });
  k.with({ mirror: true }, () => {
    const p = lo.pt(4.3, 0.4, -1);
    float(k, [4.3, p[1] - 0.6, p[2] - 1.0], 2.1, 0.4, 0.42);
    strut(k, [4.3, p[1], p[2] - 0.3], [4.3, p[1] - 0.63, p[2] - 0.3], 0.035);
    strut(k, [4.3, p[1], p[2] + 0.35], [4.3, p[1] - 0.63, p[2] + 0.3], 0.035);
  });
  k.contacts.push([fz + fl * 0.28, fTop - 0.95, 0], [fz + fl * 0.52, fTop - 0.95, 0]);
}
