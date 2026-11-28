// Douglas SBD-2 / SBD-3 Dauntless - Enterprise's VS-6 / VB-6 scouts that flew into the attack; Marine SBDs at Ewa.
// Span 12.66 m, length 9.96 m, Wright R-1820, perforated split dive flaps, 500 lb bomb on a swing crutch.
import { PART, VIS, CH } from '../planekit.js';
import { usNavyMarks, bomb, ORD, aerial, pitot, radialEngine, exhaustStubs, gun, hook } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'sbd', name: 'Douglas SBD-2/3 Dauntless', side: 'us', nat: 'navy', defaultUnit: '6-S-',
  span: 12.66, length: 9.96, height: 4.14, cruiseKn: 132, maxKn: 217, crew: 2, gearTrack: 3.1, propDiameter: 3.25, engines: 1,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: { bomb500: VIS.LOAD_A, bomb100: VIS.LOAD_C },
  wreck: { rootX: 0.62, zA: -1.3, zB: 2.8 },
  marks: usNavyMarks({ wing: [4.5, 0.25, 0.55], fus: [3.35, 0.1, 0.4], code: [1.95, 0.02, 0.24], codeN: 6 }),
};

export function build(k) {
  const sill = 0.5;
  const farSt = radialEngine(k, { z: -3.1, r: 0.69, len: 1.0, open: 0.48, rEnd: 0.66, gills: 8, cyl: 9, dia: 3.25, hub: 0.14, chord: 0.075, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-2.09, 0.0, 0.62, 0.6, 0.62],
      [-1.2, 0.0, 0.62, 0.62, 0.68],
      [0.4, 0.0, 0.6, 0.62, 0.7],
      [2.9, 0.05, 0.44, 0.5, 0.5],
      [5.1, 0.15, 0.2, 0.3, 0.28],
      [6.3, 0.22, 0.05, 0.12, 0.1],
      [6.62, 0.23, 0, 0, { e: 1 }]],
    deck: { z0: -1.25, z1: 2.65, y: sill }, lines: [-1.35], dem: -0.5, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (z > -2.09 && z < -1.25 && a < 0.12 ? PART.ANTIGLARE : null),
  });
  if (!k.far) {
    k.with({ mirror: true }, () => exhaustStubs(k, [0.5, -0.42, -2.12], 1, 0, { r: 0.055, out: 0.05 }));
    k.at({ t: [0.2, 0, 0] }, () => gun(k, [0, 0.62, -2.3], 0.4, 0.014));
    k.at({ t: [-0.2, 0, 0] }, () => gun(k, [0, 0.62, -2.3], 0.4, 0.014));
  }
  k.canopy(fus, {
    z0: -1.25, z1: 2.65, sill, n: 2.5,
    top: [[-1.25, 'fus'], [-0.75, 0.5], [1.2, 0.52], [2.0, 0.4], [2.65, 'fus']],
    frames: [-0.75, -0.3, 0.15, 0.6, 1.05, 1.5, 2.0], rails: [1, 0.5, 0],
    slide: { z0: -0.75, z1: 0.15, d: 0.8 },
  });
  k.crew(0, sill, -0.35); k.crew(0, sill, 1.45, { face: 1 });
  k.anchors.cockpit = [0, 0.65, -0.35];
  aerial(k, [0, 1.0, -0.6], [0, 1.65, -0.7], [0, 1.95, 6.2]);
  if (k.hero) k.with({ part: PART.DARK }, () => k.tube([0, 0.78, -1.75], [0, 0.82, -0.95], 0.028, 0.028, { seg: 6 }));   // telescopic sight

  // ---- wing: constant-chord flat centre section, tapered outer panels with 9 deg dihedral ----
  const y0 = -0.5, xb = 1.6, xt = 6.33, dih = Math.tan(9 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.85, 2.95, y0, 0.15], [xb, -0.85, 2.95, y0, 0.15, 0, 1], [xt, -0.2, 1.3, y0 + (xt - xb) * dih, 0.09]],
    tip: 0.75, tipBias: 0.5, hinge: 0.75, cs: [{ x0: 4.25, x1: 5.9 }],
  }));
  k.anchors.wingTanks = [[1.0, -0.42, 0.2], [-1.0, -0.42, 0.2]];
  { const p = wing.pt(5.6, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.45); }

  // ---- perforated split dive flaps: upper and lower surfaces open about the 75 % chord line, inner faces red ----
  const flap = (x0, x1, side, open) => {
    const a = wing.pt(x0, 0.75, side), b = wing.pt(x1, 0.75, side), c = wing.pt(x1, 0.995, side), d = wing.pt(x0, 0.995, side);
    const j = k.joint({ pivot: a, axis: [b[0] - a[0], b[1] - a[1], b[2] - a[2]], a0: 0, a1: open, ch: CH.BRAKE, mirror: true });
    if (k.far) return;
    const off = side * 0.007;
    k.with({ part: PART.PERF, joint: j, mirror: true }, () => k.plate([[a[0], a[1] + off, a[2]], [b[0], b[1] + off, b[2]], [c[0], c[1] + off, c[2]], [d[0], d[1] + off, d[2]]], { up: side > 0 ? 1 : 0 }));
    if (k.hero) k.with({ part: PART.PERF, joint: j, flag: 1, mirror: true }, () => k.plate([[a[0], a[1] + off * 0.3, a[2]], [b[0], b[1] + off * 0.3, b[2]], [c[0], c[1] + off * 0.3, c[2]], [d[0], d[1] + off * 0.3, d[2]]]));
  };
  flap(xb + 0.05, 4.2, +1, -42); flap(xb + 0.05, 4.2, -1, 42); flap(0.65, xb - 0.05, -1, 42);

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.8, 1.5, 0.32, 0.09], [2.5, 5.3, 0.7, 0.32, 0.07]], tip: 0.5, hinge: 0.6, cs: [{ x0: 0.22, x1: 2.35 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.28, 0], rz: 90 }, () => k.surf({
    st: [[0, 3.5, 2.85, 0, 0.04], [0.3, 4.55, 1.85, 0, 0.08, 0, 1], [1.72, 5.6, 0.7, 0, 0.08]], tip: 0.42, hinge: 0.56, cs: [{ x0: 0.3, x1: 1.65 }], camber: 0, up: 1,
  })));

  // ---- undercarriage (retracts inward into the centre section) ----
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [1.55, -0.5, -0.45], axle: [1.42, -1.5, -0.5], R: 0.36, W: 0.21, retract: { axis: [0, 0, 1], angle: -86 }, door: 'leg', doorW: 0.3, doorLow: -0.5, fork: 1 }));
  k.tailWheel({ pivot: [0, 0.06, 5.75], axle: [0, -0.28, 5.9], R: 0.12 });
  hook(k, [0, fus.bot(5.0) - 0.02, 5.0], [0, fus.bot(6.0) - 0.02, 6.0]);

  // ---- loads ----
  const belly = fus.bot(-0.2);
  bomb(k, [0, belly - 0.22, -0.15], ORD.us500, { vis: VIS.LOAD_A });
  if (k.hero) k.with({ part: PART.METAL, vis: VIS.LOAD_A, mirror: true }, () => {
    k.tube([0.22, belly + 0.02, -1.15], [0.2, belly - 0.22, -0.25], 0.018, 0.018, { seg: 4 });
    k.tube([0.2, belly - 0.22, -0.25], [0.0, belly - 0.22, -0.25], 0.014, 0.014, { seg: 4 });
  });
  k.with({ mirror: true }, () => { const p = wing.pt(2.6, 0.4, -1); bomb(k, [p[0], p[1] - 0.17, p[2]], ORD.us100, { vis: VIS.LOAD_C }); });
  Object.assign(k.anchors.loadStations, { bomb500: [0, belly - 0.22, -0.15], bomb100: wing.pt(2.6, 0.4, -1) });
}
