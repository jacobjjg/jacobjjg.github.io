// Consolidated PBY-5 Catalina - Patrol Wings One and Two, Kaneohe Bay and Ford Island (pure flying boat: no wheels of its own).
// Span 31.70 m (wing-tip floats retracted), length 19.46 m, two Pratt & Whitney R-1830s on a parasol wing, waist blisters.
// gear = 1 lowers the wing-tip floats; beach: true adds the detachable beaching gear used on the seaplane ramps.
import { PART, VIS, CH } from '../planekit.js';
import { usNavyMarks, nacelle, strut, float, aerial, gun, bomb, ORD } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'pby', name: 'Consolidated PBY-5 Catalina', side: 'us', nat: 'navy', defaultUnit: '14-P-',
  span: 31.7, length: 19.46, height: 5.65, cruiseKn: 100, maxKn: 170, crew: 8, gearTrack: 4.2, propDiameter: 3.66, engines: 2, floatplane: true,
  schemes: ['navy_bluegray', 'navy_lightgray'],
  loads: { depth: VIS.LOAD_A },
  water: { y: 1.05, pitch: 2.0 },
  panel: [0.9, 0.6, 0.8],
  wreck: { rootX: 1.6, zA: -3.5, zB: 4.5 },
  marks: usNavyMarks({ wing: [11.6, 0.8, 1.0], fus: [-6.0, -0.25, 0.55], fusParts: [PART.FUSE, PART.FLOAT], code: [6.9, 0.35, 0.36], codeN: 6 }),
};

export function build(k) {
  // ---- two-step hull ----
  const fus = k.with({ part: PART.FLOAT }, () => k.body({
    hull: true, seg: [4, 8, 16], max: [7, 12, 34], tol: [0.15, 0.04, 0.008], dem: 0.12,
    st: [
      [-7.9, -0.2, 0, 0, { e: 1 }],
      [-7.2, -0.25, 0.75, 0.62, 0.85, { ch: 0.25, nt: 2.4 }],
      [-5.6, -0.3, 1.38, 0.82, 1.35, { ch: 0.42, nt: 2.6 }],
      [-4.4, -0.3, 1.52, 1.05, 1.55, { ch: 0.48, nt: 2.6 }],
      [-1.5, -0.3, 1.55, 1.15, 1.6, { ch: 0.5, nt: 2.8 }],
      [0.9, -0.3, 1.55, 1.15, 1.6, { ch: 0.5, nt: 2.8 }],
      [0.9, -0.3, 1.52, 1.15, 1.4, { ch: 0.55, nt: 2.8 }],
      [4.6, -0.05, 1.3, 1.0, 1.0, { ch: 0.6, nt: 2.6 }],
      [6.2, 0.15, 1.02, 0.85, 0.72, { ch: 0.62, nt: 2.4 }],
      [6.2, 0.2, 0.98, 0.8, 0.5, { ch: 0.6, nt: 2.4 }],
      [9.2, 0.85, 0.5, 0.55, 0.35, { ch: 0.5 }],
      [11.2, 1.25, 0.14, 0.3, 0.2, { ch: 0.5 }],
      [11.56, 1.3, 0, 0, { e: 1 }]],
    lines: [-6.75, -3.5, 3.4],
  }));
  k.anchors.cockpit = [0, 0.9, -4.6];
  // bow turret, flight-deck canopy, waist blisters
  k.with({ part: PART.GLASS }, () => {
    if (!k.far) k.ellipsoid([0, 0.3, -7.2], [0.52, 0.48, 0.5], {});
    k.at({ t: [0, 0.62, -4.75] }, () => k.body({ st: [[-0.75, 0, 0.3, 0.05, 0.05], [-0.35, 0.05, 0.78, 0.42, 0.2, { nt: 3 }], [0.7, 0.08, 0.8, 0.45, 0.2, { nt: 3 }], [1.15, 0.0, 0.5, 0.12, 0.1]], seg: [4, 6, 12], max: [3, 4, 8], up: 1 }));
    if (!k.far) k.with({ mirror: true }, () => k.ellipsoid([0.92, 0.42, 4.55], [0.52, 0.62, 0.88], { su: k.pick(5, 6, 10), sv: k.pick(3, 3, 6) }));
  });
  if (k.hero) { for (const x of [-0.42, 0.42]) k.crew(x, 0.72, -4.6, { s: 0.9 }); k.with({ mirror: true }, () => gun(k, [1.2, 0.5, 4.3], 0.01, 0.01)); }

  // ---- parasol wing on its pylon ----
  const wy = 2.2, xc = 4.0, xt = 15.0;
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -1.5, 4.5, wy, 0.18], [xc, -1.5, 4.5, wy, 0.18, 0, 1], [xt, -0.75, 2.35, wy + 0.12, 0.12]],
    tip: 0.12, hinge: 0.74, cs: [{ x0: 8.6, x1: 14.6 }], camber: 0.025,
  }));
  k.anchors.wingTanks = [[1.6, wy, 0.3], [-1.6, wy, 0.3]];
  k.with({ part: PART.FUSE }, () => k.body({ st: [[-1.35, 1.45, 0.1, 0.75, 0.75], [-0.6, 1.45, 0.42, 0.75, 0.75, { nt: 4 }], [1.6, 1.45, 0.42, 0.75, 0.75, { nt: 4 }], [3.0, 1.45, 0.06, 0.75, 0.75]], seg: [4, 6, 10], max: [3, 4, 8], up: 1 }));
  k.with({ mirror: true }, () => {
    strut(k, [1.45, 0.3, -0.75], [5.3, wy - 0.3, -0.55], 0.09, PART.FUSE);
    strut(k, [1.45, 0.3, 1.35], [5.3, wy - 0.3, 1.2], 0.09, PART.FUSE);
  });
  for (const sx of [1, -1]) nacelle(k, { x: sx * 3.05, y: wy + 0.28, z: -3.35, r: 0.67, cowlLen: 1.15, dia: 3.66, gills: 8, hub: 0.18, chord: 0.07, cyl: 7,
    mid: [[-1.4, wy + 0.3, 0.6, 0.55, 0.5]], zEnd: 1.4, yEnd: wy + 0.42, wEnd: 0.3, hEnd: 0.06, dem: -0.2 });

  // ---- retractable wing-tip floats: swing outward and up to form the tips ----
  {
    const pv = [13.75, wy - 0.12, 0.75];
    const j = k.joint({ pivot: pv, axis: [0, 0, 1], a0: 65, a1: 0, ch: CH.GEAR, c0: 0, c1: 1, mirror: true });
    k.with({ joint: j, mirror: true }, () => {
      float(k, [14.6, wy - 1.65, -0.55], 2.6, 0.6, 0.62, { dem: 0.1 });
      strut(k, [13.9, wy - 0.2, 0.35], [14.6, wy - 1.68, 0.35], 0.045, PART.FUSE);
      strut(k, [13.9, wy - 0.2, 1.2], [14.6, wy - 1.68, 1.2], 0.045, PART.FUSE);
    });
  }

  // ---- tail: tailplane carried high on the fin ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 8.6, 2.75, 2.35, 0.1], [4.6, 9.35, 1.35, 2.35, 0.08]], tip: 0.6, hinge: 0.6, cs: [{ x0: 0.4, x1: 4.4 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 1.4, 0], rz: 90 }, () => k.surf({
    st: [[0, 7.2, 4.3, 0, 0.06], [0.95, 8.3, 3.2, 0, 0.09, 0, 1], [2.35, 9.2, 2.1, 0, 0.08]], tip: 0.7, hinge: 0.55, cs: [{ x0: 0.3, x1: 2.25 }], camber: 0, up: 1,
  })));
  aerial(k, [0, wy + 0.5, 0.2], [0, wy + 1.1, 0.15], [0, 3.7, 9.8]);

  // ---- beaching gear (seaplane ramp) ----
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [1.62, -0.75, -0.6], axle: [2.1, -2.05, -0.6], R: 0.5, W: 0.3, legR: 0.07, fork: 0, vis: VIS.BEACH, beach: true }));
  k.gearLeg({ pivot: [0, 0.35, 7.8], axle: [0, -0.5, 7.9], R: 0.28, W: 0.2, legR: 0.05, fork: 0, vis: VIS.BEACH, beach: true });

  // depth charges / bombs under the wing
  k.with({ mirror: true }, () => { for (const x of [5.0, 5.9]) bomb(k, [x, wy - 0.62, 0.3], ORD.us500, { vis: VIS.LOAD_A }); });
  k.anchors.loadStations.depth = [5.4, wy - 0.62, 0.3];
}
