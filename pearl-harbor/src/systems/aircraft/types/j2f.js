// Grumman J2F Duck - utility amphibian (VJ squadrons, Ford Island).
// Span 11.89 m, length 10.36 m, Wright R-1820, biplane with the main float faired into the fuselage and wheels retracting into its sides.
import { PART, VIS, CH } from '../planekit.js';
import { usNavyMarks, radialEngine, strut, float, aerial, exhaustStubs, wire } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'j2f', name: 'Grumman J2F Duck', side: 'us', nat: 'navy', defaultUnit: '1-J-',
  span: 11.89, length: 10.36, height: 4.25, cruiseKn: 135, maxKn: 165, crew: 2, gearTrack: 2.2, propDiameter: 2.9, engines: 1, floatplane: true,
  schemes: ['navy_prewar', 'navy_bluegray', 'navy_lightgray'],
  loads: {},
  water: { y: 1.55, pitch: 2.5 },
  panel: [0.42, 0.4, 0.55],
  wreck: { rootX: 0.6, zA: -1.2, zB: 2.6 },
  marks: usNavyMarks({ biplane: true, wing: [4.5, -0.25, 0.52], wingLow: [4.4, 0.0, 0.5], fus: [3.6, 0.2, 0.36], code: [2.3, 0.1, 0.2], codeN: 6 }),
};

export function build(k) {
  const sill = 0.62;
  const farSt = radialEngine(k, { z: -3.0, r: 0.69, len: 1.0, open: 0.48, rEnd: 0.66, gills: 0, cyl: 9, dia: 2.9, blades: 3, hub: 0.14, chord: 0.08, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-1.99, 0.1, 0.6, 0.6, 0.62],
      [-1.0, 0.1, 0.6, 0.64, 0.8],
      [1.0, 0.1, 0.56, 0.62, 0.8, { nt: 2.5 }],
      [3.4, 0.2, 0.36, 0.46, 0.5, { nt: 2.5 }],
      [5.6, 0.32, 0.12, 0.25, 0.22],
      [6.3, 0.36, 0.03, 0.1, 0.1],
      [6.46, 0.36, 0, 0, { e: 1 }]],
    deck: { z0: -1.0, z1: 2.5, y: sill }, lines: [-1.1], dem: -0.4, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (z > -1.99 && z < -1.0 && a < 0.12 ? PART.ANTIGLARE : null),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.5, -0.3, -2.0], 1, 0, { r: 0.05, out: 0.04 }));
  k.canopy(fus, {
    z0: -1.0, z1: 2.5, sill, n: 2.5,
    top: [[-1.0, 'fus'], [-0.6, 0.46], [1.4, 0.46], [2.0, 0.36], [2.5, 'fus']],
    frames: [-0.6, -0.15, 0.3, 0.75, 1.4, 2.0], rails: [1, 0.5, 0],
    slide: { z0: -0.6, z1: 0.3, d: 0.6 },
  });
  k.crew(0, sill, -0.2); k.crew(0, sill, 1.3, { face: 1 });
  k.anchors.cockpit = [0, 0.75, -0.2];

  // ---- main float faired into the fuselage underside ----
  const fTop = -0.55, fz = -3.9, fl = 8.3;
  float(k, [0, fTop, fz], fl, 1.1, 1.05, { dem: 0.3 });
  k.with({ part: PART.FLOAT }, () => k.body({ st: [[-2.2, -0.55, 0.3, 0.2, 0.2], [-1.2, -0.45, 0.5, 0.35, 0.3, { nt: 3 }], [1.8, -0.45, 0.48, 0.35, 0.3, { nt: 3 }], [3.6, -0.5, 0.2, 0.2, 0.2]], seg: [4, 6, 10], max: [2, 4, 6], up: 0.6 }));

  // ---- equal-span biplane wings ----
  const b = 5.945, uy = 1.55, ly = -0.38, dih = Math.tan(2 * DEG);
  const mk = (y, le, c, part) => k.with({ part, mirror: true }, () => k.surf({
    st: [[0, le, c, y, 0.11], [b, le, c, y + b * dih, 0.11]], tip: 0.6, tipBias: 0.5, hinge: 0.74, cs: [{ x0: b * 0.48, x1: b - 0.55 }], camber: 0.03,
  }));
  const up = mk(uy, -1.05, 1.6, PART.WING), lo = mk(ly, -0.75, 1.5, PART.FABRIC);
  k.anchors.wingTanks = [[0, uy, -0.3]];
  k.with({ mirror: true }, () => {
    const x = 3.7;
    const a = up.pt(x, 0.15, -1), c2 = up.pt(x, 0.7, -1), c = lo.pt(x, 0.15, 1), d = lo.pt(x, 0.7, 1);
    strut(k, a, c, 0.04); strut(k, c2, d, 0.04); if (!k.far) strut(k, a, d, 0.03);
    const e = up.pt(0.45, 0.2, -1), f = up.pt(0.45, 0.7, -1);
    strut(k, e, [0.5, 0.6, -1.1], 0.03); if (!k.far) { strut(k, f, [0.5, 0.6, -1.1], 0.03); strut(k, f, [0.45, 0.6, -0.1], 0.03); }
    wire(k, up.pt(x, 0.3, -1), lo.pt(0.7, 0.3, 1)); wire(k, lo.pt(x, 0.3, 1), up.pt(0.6, 0.3, -1));
    // wing-tip floats
    const p = lo.pt(4.6, 0.4, -1);
    float(k, [4.6, p[1] - 0.62, p[2] - 0.95], 2.0, 0.4, 0.42);
    strut(k, [4.6, p[1], p[2] - 0.3], [4.6, p[1] - 0.65, p[2] - 0.3], 0.035);
    strut(k, [4.6, p[1], p[2] + 0.35], [4.6, p[1] - 0.65, p[2] + 0.3], 0.035);
  });

  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.9, 1.35, 0.55, 0.08], [2.1, 5.2, 0.8, 0.55, 0.06]], tip: 0.45, hinge: 0.55, cs: [{ x0: 0.2, x1: 2.0 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.45, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.6, 1.85, 0, 0.07], [0.5, 4.9, 1.6, 0, 0.08], [1.6, 5.6, 0.85, 0, 0.07]], tip: 0.45, hinge: 0.48, cs: [{ x0: 0.1, x1: 1.5 }], camber: 0, up: 1,
  })));
  aerial(k, [0, uy + 0.12, -0.3], [0, uy + 0.45, -0.3], [0, 2.1, 6.0]);

  // ---- wheels retract upward into wells in the float sides ----
  {
    const j = k.joint({ pivot: [0, 0, 0], axis: [-0.25, 1, 0], a0: 0.62, a1: 0, ch: CH.GEAR, type: 'slide', mirror: true });
    const ax = [1.1, -1.72, -0.9], R = 0.34;
    k.contacts.push([ax[2], ax[1] - R, ax[0]]);
    k.with({ vis: VIS.GEAR, joint: j, mirror: true }, () => {
      k.wheel(ax, R, 0.18);
      k.with({ part: PART.TRIM }, () => {
        if (k.far) k.plate([[0.5, -0.9, -1.0], [0.5, -0.9, -0.8], [ax[0], ax[1], -0.8], [ax[0], ax[1], -1.0]]);
        else { k.tube([0.52, -0.85, -0.95], [ax[0] - 0.12, ax[1], ax[2]], 0.045, 0.04, { cap: false }); k.tube([0.5, -1.25, -0.5], [ax[0] - 0.12, ax[1] + 0.1, ax[2]], 0.03, 0.03, { cap: false }); }
      });
    });
    k.tailWheel({ pivot: [0, -0.75, 3.7], axle: [0, -0.98, 3.8], R: 0.12 });
  }
}
