// Aichi E13A1, Type 0 reconnaissance seaplane ("Jake") - the Tone / Chikuma scouts of the pre-strike reconnaissance.
// Span 14.5 m, length 11.3 m, Mitsubishi Kinsei 43, twin floats, three crew.
import { PART, VIS } from '../planekit.js';
import { ijnMarks, aerial, exhaustStubs, radialEngine, strut, float, wire } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'e13a', name: 'Aichi E13A1 Type 0 reconnaissance seaplane "Jake"', side: 'jp', nat: 'jp',
  span: 14.5, length: 11.3, height: 4.7, cruiseKn: 120, maxKn: 203, crew: 3, gearTrack: 3.6, propDiameter: 3.1, engines: 1, floatplane: true, fixedGear: true,
  schemes: ['ijn_grey'], defaultCarrier: 'tone',
  loads: {},
  water: { y: 2.33, pitch: 3 },
  wreck: { rootX: 0.6, zA: -1.4, zB: 3.2 },
  marks: ijnMarks({ wing: [4.9, 0.5, 0.76], fus: [3.9, 0.1, 0.42], code: [6.1, 1.25, 0.2], codeN: 7 }),
};

export function build(k) {
  const sill = 0.5;
  const farSt = radialEngine(k, { z: -3.75, r: 0.65, len: 1.12, open: 0.46, rEnd: 0.63, gills: 10, cyl: 7, dia: 3.1, spinner: { len: 0.3, r: 0.17 }, chord: 0.075 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-2.62, 0.0, 0.58, 0.6, 0.6],
      [-1.4, 0.0, 0.6, 0.64, 0.68],
      [0.6, 0.0, 0.58, 0.62, 0.7],
      [3.0, 0.05, 0.45, 0.5, 0.54],
      [5.0, 0.16, 0.25, 0.36, 0.34],
      [6.65, 0.26, 0.07, 0.2, 0.15],
      [7.2, 0.28, 0, 0, { e: 1 }]],
    deck: { z0: -1.5, z1: 3.25, y: sill }, lines: [-1.75], dem: -0.55, capA: k.far ? undefined : PART.DARK,
    partFn: (z, a) => (k.far && z < -2.62 ? PART.COWL : (z < -1.5 && a < 0.14 ? PART.ANTIGLARE : null)),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.45, -0.48, -2.65], 1, 0, { r: 0.05, out: 0.05 }));
  k.canopy(fus, {
    z0: -1.5, z1: 3.25, sill, n: 2.5,
    top: [[-1.5, 'fus'], [-1.0, 0.54], [1.6, 0.55], [2.5, 0.4], [3.25, 'fus']],
    frames: [-1.0, -0.55, -0.1, 0.35, 0.8, 1.25, 1.7, 2.15, 2.7], rails: [1, 0.5, 0],
    slide: { z0: -1.0, z1: -0.1, d: 0.85 },
  });
  k.crew(0, sill, -0.6); k.crew(0, sill, 0.75); k.crew(0, sill, 2.1, { face: 1 });
  k.anchors.cockpit = [0, 0.65, -0.6];
  aerial(k, [0, 1.02, 0.3], [0, 1.6, 0.15], [0, 1.95, 6.65]);

  // ---- wing: flat centre section, dihedral outboard ----
  const y0 = -0.48, xb = 1.8, dih = Math.tan(7 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.95, 3.0, y0, 0.15], [xb, -0.78, 2.72, y0, 0.14, 0, 1], [7.25, -0.1, 1.5, y0 + (7.25 - xb) * dih, 0.09]],
    tip: 0.9, tipBias: 0.45, hinge: 0.75, cs: [{ x0: 0.7, x1: 4.2 }, { x0: 4.2, x1: 6.7 }],
  }));
  k.anchors.wingTanks = [[1.4, -0.4, 0.3], [-1.4, -0.4, 0.3]];

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 5.25, 1.5, 0.36, 0.09], [2.5, 5.7, 0.7, 0.36, 0.07]], tip: 0.48, hinge: 0.62, cs: [{ x0: 0.25, x1: 2.35 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.65, 2.5, 0, 0.07], [0.6, 5.25, 1.85, 0, 0.09], [1.7, 6.1, 0.9, 0, 0.08]], tip: 0.42, hinge: 0.6, cs: [{ x0: 0.1, x1: 1.62 }], camber: 0, up: 1,
  })));
  if (!k.far) k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.12, 0], rz: -90 }, () => k.surf({ st: [[0, 5.65, 1.2, 0, 0.07], [0.42, 6.05, 0.75, 0, 0.07]], tip: 0.15, camber: 0, up: 1 })));   // ventral fin

  // ---- twin floats on N-struts ----
  const fx = 1.8, fTop = -1.72, fz = -3.1, fl = 7.6;
  k.with({ mirror: true }, () => {
    float(k, [fx, fTop, fz], fl, 0.92, 0.95);
    const wf = wing.pt(fx, 0.18, -1), wr = wing.pt(fx, 0.62, -1);
    strut(k, wf, [fx, fTop - 0.08, wf[2] - 0.15], 0.07);
    strut(k, wr, [fx, fTop - 0.08, wr[2] + 0.35], 0.07);
    if (!k.far) strut(k, wf, [fx, fTop - 0.08, wr[2] + 0.35], 0.045);
    const inner = wing.pt(0.55, 0.3, -1);
    if (!k.far) strut(k, [inner[0], inner[1] - 0.1, inner[2]], [fx - 0.2, fTop - 0.05, wf[2] + 0.2], 0.045);
    wire(k, wf, [fx, fTop - 0.05, wr[2] + 0.35]);
  });
  if (k.hero) wire(k, [fx - 0.3, fTop - 0.1, -0.5], [-fx + 0.3, fTop - 0.1, -0.5]);
  // resting points on the float keels (step and stern) for cradle / ramp placement
  k.contacts.push([fz + fl * 0.28, fTop - 0.95, fx], [fz + fl * 0.52, fTop - 0.95, fx]);
}
