// Grumman F4F-3 Wildcat - VMF-211 at Ewa, VF-6 from Enterprise.
// Span 11.58 m, length 8.76 m, Pratt & Whitney R-1830, mid wing with square tips, narrow-track fuselage undercarriage.
import { PART, VIS, CH } from '../planekit.js';
import { usNavyMarks, aerial, pitot, radialEngine, exhaustStubs, gun, hook } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'f4f', name: 'Grumman F4F-3 Wildcat', side: 'us', nat: 'navy', defaultUnit: '211-F-',
  span: 11.58, length: 8.76, height: 3.6, cruiseKn: 135, maxKn: 287, crew: 1, gearTrack: 1.95, propDiameter: 2.97, engines: 1,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: {},
  wreck: { rootX: 0.62, zA: -1.2, zB: 1.8 },
  marks: usNavyMarks({ wing: [4.35, 0.42, 0.55], fus: [2.75, 0.12, 0.38], code: [1.7, 0.75, 0.2], codeN: 8 }),
};

export function build(k) {
  const sill = 0.62;
  const farSt = radialEngine(k, { z: -2.5, r: 0.64, len: 1.0, open: 0.45, rEnd: 0.62, gills: 8, cyl: 7, dia: 2.97, hub: 0.15, chord: 0.085, part: PART.FUSE, dem: -0.5 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-1.49, 0.0, 0.6, 0.62, 0.68],
      [-0.6, 0.0, 0.62, 0.7, 0.78],
      [0.6, 0.0, 0.6, 0.78, 0.78, { nt: 2.3 }],
      [2.6, 0.06, 0.4, 0.56, 0.52],
      [4.7, 0.2, 0.14, 0.3, 0.26],
      [5.85, 0.3, 0.03, 0.1, 0.1],
      [6.04, 0.3, 0, 0, { e: 1 }]],
    deck: { z0: -0.72, z1: 1.2, y: sill }, lines: [-0.9], dem: -0.45, capA: k.far ? undefined : PART.DARK,
  });
  if (!k.far) {
    k.with({ mirror: true }, () => exhaustStubs(k, [0.52, -0.5, -1.5], 1, 0, { r: 0.05, out: 0.04 }));
    // window in the fuselage side under the wing
    k.with({ glass: true, mirror: true }, () => k.plate([[fus.xAt(-0.2, -0.38) + 0.004, -0.38, -0.2], [fus.xAt(0.35, -0.38) + 0.004, -0.38, 0.35], [fus.xAt(0.35, -0.6) + 0.004, -0.6, 0.35], [fus.xAt(-0.2, -0.6) + 0.004, -0.6, -0.2]]));
  }
  k.canopy(fus, {
    z0: -0.72, z1: 1.2, sill, n: 2.5,
    top: [[-0.72, 'fus'], [-0.3, 0.36], [0.55, 0.36], [1.2, 'fus']],
    frames: [-0.3, 0.12, 0.55], rails: [1, 0.5, 0],
    slide: { z0: -0.3, z1: 0.55, d: 0.7 },
  });
  k.crew(0, sill, 0.1, { s: 0.92 });
  k.anchors.cockpit = [0, 0.7, 0.1];
  aerial(k, [0, 1.0, 0.75], [0, 1.45, 0.7], [0, 1.85, 5.6]);

  // ---- mid wing, square tips ----
  const y0 = -0.08, dih = Math.tan(5 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.8, 2.6, y0, 0.15], [5.79, -0.42, 1.55, y0 + 5.79 * dih, 0.09]],
    tip: 0.22, tipBias: 0.5, hinge: 0.76, cs: [{ x0: 0.8, x1: 3.4 }, { x0: 3.4, x1: 5.55 }],
  }));
  k.anchors.wingTanks = [[0, 0, 0.3]];
  k.with({ mirror: true }, () => { for (const x of [2.35, 2.6]) gun(k, wing.pt(x, 0.0, 0), 0.12, 0.014); });
  { const p = wing.pt(5.0, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.45); }

  // ---- tail: tailplane carried on the fin ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.55, 1.35, 0.62, 0.09], [2.1, 4.85, 0.85, 0.62, 0.07]], tip: 0.2, hinge: 0.6, cs: [{ x0: 0.15, x1: 2.0 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.05, 1.92, 0, 0.08], [0.5, 4.4, 1.6, 0, 0.09], [1.58, 5.12, 0.88, 0, 0.08]], tip: 0.3, hinge: 0.55, cs: [{ x0: 0.1, x1: 1.5 }], camber: 0, up: 1,
  })));

  // ---- hand-cranked undercarriage folding up into the fuselage sides ----
  {
    const j = k.joint({ pivot: [0, 0, 0], axis: [-0.42, 1, 0.05], a0: 0.86, a1: 0, ch: CH.GEAR, type: 'slide', mirror: true });
    const ax = [0.975, -1.5, -1.05], R = 0.33;
    k.contacts.push([ax[2], ax[1] - R, ax[0]]);
    k.with({ vis: VIS.GEAR, joint: j, mirror: true }, () => {
      k.wheel(ax, R, 0.16);
      k.with({ part: PART.TRIM }, () => {
        if (k.far) k.plate([[0.5, -0.7, -1.15], [0.5, -0.7, -0.95], [ax[0], ax[1], -0.95], [ax[0], ax[1], -1.15]]);
        else { k.tube([0.42, -0.62, -1.1], [ax[0] - 0.1, ax[1], ax[2]], 0.04, 0.035, { cap: false }); k.tube([0.3, -0.72, -0.75], [ax[0] - 0.1, ax[1] + 0.12, ax[2] + 0.02], 0.028, 0.028, { cap: false }); k.tube([0.1, -0.76, -1.0], [ax[0] - 0.1, ax[1] + 0.12, ax[2]], 0.025, 0.025, { cap: false }); }
      });
    });
  }
  k.tailWheel({ pivot: [0, 0.0, 5.45], axle: [0, -0.22, 5.55], R: 0.1 });
  hook(k, [0, fus.bot(5.0), 5.0], [0, fus.bot(5.85), 5.85]);
}
