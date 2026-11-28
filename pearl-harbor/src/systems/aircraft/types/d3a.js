// Aichi D3A1, Type 99 carrier bomber ("Val") - December 1941.
// Span 14.365 m, length 10.195 m, Mitsubishi Kinsei 43/44, elliptical wing, fixed spatted undercarriage, under-wing dive brakes.
// Load: one 250 kg bomb on a swinging crutch under the fuselage (+ optionally two 60 kg bombs under the wings).
import { PART, VIS, CH } from '../planekit.js';
import { ijnMarks, bomb, ORD, aerial, pitot, hook, exhaustStubs, radialEngine, strut } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'd3a', name: 'Aichi D3A1 Type 99 "Val"', side: 'jp', nat: 'jp',
  span: 14.365, length: 10.195, height: 3.85, cruiseKn: 160, maxKn: 209, crew: 2, gearTrack: 3.3, propDiameter: 3.05, engines: 1, fixedGear: true,
  schemes: ['ijn_grey', 'ijn_grey_redtail'],
  loads: { bomb250: VIS.LOAD_A, bomb60: VIS.LOAD_C },
  wreck: { rootX: 0.6, zA: -1.4, zB: 2.6 },
  marks: ijnMarks({ wing: [4.7, 0.55, 0.78], fus: [3.5, 0.1, 0.42], band: [4.15, 0.13], code: [5.75, 1.25, 0.2] }),
};

export function build(k) {
  const sill = 0.5;
  const farSt = radialEngine(k, { z: -3.3, r: 0.65, len: 1.1, open: 0.46, rEnd: 0.63, gills: 10, cyl: 7, dia: 3.05, spinner: { len: 0.26, r: 0.16 }, chord: 0.075 });
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-2.19, 0.0, 0.58, 0.6, 0.6],
      [-1.2, 0.0, 0.6, 0.64, 0.68],
      [0.5, 0.0, 0.58, 0.62, 0.7],
      [2.6, 0.05, 0.46, 0.52, 0.56],
      [4.5, 0.16, 0.26, 0.38, 0.36],
      [6.1, 0.26, 0.07, 0.2, 0.15],
      [6.59, 0.28, 0, 0, { e: 1 }]],
    deck: { z0: -1.3, z1: 2.55, y: sill }, lines: [-1.5], dem: -0.55, capA: k.far ? undefined : PART.DARK,
    // black cowling carried back as an anti-glare panel to the windscreen
    partFn: (z, a) => (k.far && z < -2.19 ? PART.COWL : (z < -1.3 && a < 0.14 ? PART.ANTIGLARE : null)),
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.45, -0.48, -2.22], 1, 0, { r: 0.05, out: 0.05 }));

  k.canopy(fus, {
    z0: -1.3, z1: 2.55, sill, n: 2.5,
    top: [[-1.3, 'fus'], [-0.82, 0.54], [1.1, 0.55], [1.9, 0.4], [2.55, 'fus']],
    frames: [-0.82, -0.36, 0.1, 0.56, 1.02, 1.5, 2.0], rails: [1, 0.5, 0],
    slide: { z0: -0.82, z1: 0.1, d: 0.85 },
  });
  k.crew(0, sill, -0.45); k.crew(0, sill, 1.2, { face: 1 });
  k.anchors.cockpit = [0, 0.65, -0.45];
  if (k.hero) k.with({ part: PART.DARK }, () => k.tube([0, 0.78, -1.95], [0, 0.82, -0.95], 0.03, 0.03, { seg: 6 }));   // telescopic bomb sight
  aerial(k, [0, 1.02, 0.35], [0, 1.6, 0.2], [0, 1.9, 6.15]);

  // ---- elliptical wing: flat centre section to the undercarriage, 6.5 deg dihedral outboard ----
  const b = 7.18, c0 = 3.1, zq = 0.17, y0 = -0.5, xb = 1.65, dih = Math.tan(6.5 * DEG);
  const st = [0, 0.23, 0.4, 0.55, 0.68, 0.79, 0.88, 0.94, 0.98, 1.0].map((u, i) => {
    const x = u * b, c = c0 * Math.max(Math.sqrt(Math.max(0, 1 - u * u)), 0.1);
    return [x, zq - 0.33 * c, c, y0 + Math.max(0, x - xb) * dih, 0.15 - 0.06 * u, 0, i === 4 ? 1 : 0];
  });
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({ st, tip: 0.0, hinge: 0.74, cs: [{ x0: 0.8, x1: 3.9 }, { x0: 3.9, x1: 6.4 }] }));
  k.anchors.wingTanks = [[1.2, -0.45, 0.3], [-1.2, -0.45, 0.3]];
  { const p = wing.pt(5.6, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.45); }

  // dive brakes: slats carried on brackets under the wing, turning 90 deg into the airflow
  {
    const a = wing.pt(1.95, 0.3, -1), e = wing.pt(3.55, 0.3, -1);
    const j = k.joint({ pivot: [a[0], a[1] - 0.09, a[2]], axis: [e[0] - a[0], e[1] - a[1], e[2] - a[2]], a0: 0, a1: -88, ch: CH.BRAKE, mirror: true });
    if (!k.far) k.with({ part: PART.WING, joint: j, mirror: true }, () => k.plate([[a[0], a[1] - 0.09, a[2] - 0.0], [e[0], e[1] - 0.09, e[2]], [e[0], e[1] - 0.09, e[2] + 0.24], [a[0], a[1] - 0.09, a[2] + 0.24]], { up: 0 }));
    if (k.hero) k.with({ mirror: true }, () => { strut(k, [a[0] + 0.2, a[1], a[2] + 0.1], [a[0] + 0.2, a[1] - 0.09, a[2] + 0.1], 0.012); strut(k, [e[0] - 0.2, e[1], e[2] + 0.1], [e[0] - 0.2, e[1] - 0.09, e[2] + 0.1], 0.012); });
  }

  // ---- tail: fin with the long dorsal fillet of the production D3A1 ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.85, 1.5, 0.38, 0.09], [1.5, 5.05, 1.2, 0.38, 0.08], [2.45, 5.35, 0.62, 0.38, 0.07]], tip: 0.42, hinge: 0.62, cs: [{ x0: 0.25, x1: 2.3 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 2.9, 3.75, 0, 0.035], [0.22, 4.25, 2.38, 0, 0.07, 0, 1], [0.75, 4.95, 1.62, 0, 0.09], [1.62, 5.75, 0.78, 0, 0.08]], tip: 0.4, hinge: 0.6, cs: [{ x0: 0.24, x1: 1.55 }], camber: 0, up: 1,
  })));

  // ---- fixed undercarriage in streamlined spats ----
  const ax = [xb, -1.55, -0.35], R = 0.35;
  k.contacts.push([ax[2], ax[1] - R, xb]);
  k.with({ mirror: true, vis: VIS.GEAR }, () => {
    k.wheel(ax, R, 0.2);
    k.with({ part: PART.FUSE }, () => {
      if (!k.far) k.at({ t: [ax[0], 0, 0] }, () => k.body({ st: [[ax[2] - 0.62, ax[1] + 0.06, 0, 0, { e: 1 }], [ax[2] - 0.25, ax[1] + 0.06, 0.15, 0.3, 0.26], [ax[2] + 0.15, ax[1] + 0.05, 0.15, 0.3, 0.27], [ax[2] + 0.75, ax[1] + 0.08, 0.05, 0.12, 0.1], [ax[2] + 1.0, ax[1] + 0.1, 0, 0, { e: 1 }]], seg: [4, 6, 10], max: [4, 6, 12], up: 1 }));
      const top = wing.pt(xb, 0.3, -1);
      if (k.far) k.plate([[top[0], top[1], top[2] - 0.2], [top[0], top[1], top[2] + 0.25], [ax[0], ax[1], ax[2] + 0.25], [ax[0], ax[1], ax[2] - 0.2]]);
      else k.tube([top[0], top[1] + 0.05, top[2] + 0.02], [ax[0], ax[1] + 0.25, ax[2] + 0.02], 0.2, 0.17, { seg: k.pick(4, 6, 10), squash: 0.4, cap: false });
    });
  });
  k.tailWheel({ pivot: [0, 0.08, 5.9], axle: [0, -0.28, 6.05], R: 0.11 });
  hook(k, [0, fus.bot(4.7) - 0.02, 4.7], [0, fus.bot(5.8) - 0.02, 5.8]);

  // ---- loads ----
  const belly = fus.bot(-0.2);
  bomb(k, [0, belly - 0.19, -0.15], ORD.no25, { vis: VIS.LOAD_A });
  if (k.hero) k.with({ part: PART.METAL, vis: VIS.LOAD_A, mirror: true }, () => {          // swing crutch that throws the bomb clear of the propeller
    k.tube([0.2, belly + 0.02, -1.25], [0.17, belly - 0.19, -0.25], 0.018, 0.018, { seg: 4 });
    k.tube([0.17, belly - 0.19, -0.25], [0.0, belly - 0.19, -0.25], 0.014, 0.014, { seg: 4 });
  });
  k.with({ mirror: true }, () => { const p = wing.pt(4.2, 0.4, -1); bomb(k, [p[0], p[1] - 0.16, p[2]], ORD.no6, { vis: VIS.LOAD_C }); });
  Object.assign(k.anchors.loadStations, { bomb250: [0, belly - 0.19, -0.15], bomb60: wing.pt(4.2, 0.4, -1) });
}
