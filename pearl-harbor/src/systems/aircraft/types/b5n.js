// Nakajima B5N2, Type 97 carrier attack bomber ("Kate") - December 1941.
// Span 15.52 m, length 10.30 m, Nakajima Sakae 11, three crew under a long greenhouse.
// Loads: Type 91 Mod 2 torpedo slung offset to starboard, or one 800 kg Type 99 No. 80 bomb, or 250 kg + six 60 kg bombs.
import { PART, VIS } from '../planekit.js';
import { ijnMarks, torpedo91, bomb, ORD, aerial, pitot, hook, exhaustStubs, radialEngine } from '../planekit_parts.js';

const DEG = Math.PI / 180;
export const meta = {
  id: 'b5n', name: 'Nakajima B5N2 Type 97 "Kate"', side: 'jp', nat: 'jp',
  span: 15.52, length: 10.3, height: 3.7, cruiseKn: 140, maxKn: 204, crew: 3, gearTrack: 4.1, propDiameter: 3.2, engines: 1,
  schemes: ['ijn_green', 'ijn_green_brown', 'ijn_green_grey', 'ijn_green_redtail'],
  loads: { torpedo: VIS.LOAD_A, bomb800: VIS.LOAD_B, bomb250: VIS.LOAD_C, bomb60: VIS.LOAD_D },
  wreck: { rootX: 0.6, zA: -1.4, zB: 3.3 },
  marks: ijnMarks({ wing: [5.25, 0.58, 0.78], fus: [3.75, 0.1, 0.44], band: [4.42, 0.13], code: [5.85, 1.22, 0.21] }),
};

export function build(k) {
  const sill = 0.5;
  const cowl = { z: -3.3, r: 0.6, len: 1.08, open: 0.43, rEnd: 0.585, gills: 10, cyl: 7, dia: 3.2, spinner: { len: 0.34, r: 0.17 }, chord: 0.07 };
  const farSt = radialEngine(k, cowl);
  const fus = k.body({
    st: [...(k.far ? farSt : []),
      [-2.21, 0.0, 0.55, 0.57, 0.57],
      [-1.2, 0.0, 0.6, 0.62, 0.68],
      [0.5, 0.0, 0.6, 0.62, 0.7],
      [2.4, 0.03, 0.52, 0.56, 0.6],
      [4.4, 0.14, 0.3, 0.4, 0.38],
      [6.15, 0.26, 0.07, 0.22, 0.16],
      [6.66, 0.28, 0, 0, { e: 1 }]],
    deck: { z0: -1.28, z1: 3.35, y: sill }, lines: [-1.45], dem: -0.55,
    capA: k.far ? undefined : PART.DARK, zPart: k.far ? (z) => (z < -2.2 ? PART.COWL : PART.FUSE) : null,
  });
  if (!k.far) k.with({ mirror: true }, () => exhaustStubs(k, [0.4, -0.45, -2.25], 1, 0, { r: 0.045, out: 0.05 }));

  // ---- greenhouse: pilot, observer / commander, radio operator - gunner ----
  k.canopy(fus, {
    z0: -1.28, z1: 3.35, sill, n: 2.5,
    top: [[-1.28, 'fus'], [-0.8, 0.52], [1.5, 0.55], [2.5, 0.42], [3.35, 'fus']],
    frames: [-0.8, -0.38, 0.05, 0.48, 0.92, 1.36, 1.8, 2.25, 2.8], rails: [1, 0.5, 0],
    slide: { z0: -0.8, z1: 0.05, d: 0.8 },
  });
  k.crew(0, sill, -0.45); k.crew(0, sill, 0.85); k.crew(0, sill, 2.15, { face: 1 });
  k.anchors.cockpit = [0, 0.65, -0.45];
  aerial(k, [0, 1.0, 0.3], [0, 1.6, 0.15], [0, 1.9, 6.1]);

  // ---- wing: flat centre section, 6.5 deg dihedral outboard, rounded folding tips ----
  const y0 = -0.46, xb = 2.2, dih = Math.tan(6.5 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.9, 3.25, y0, 0.15], [xb, -0.69, 2.74, y0, 0.14, 0, 1], [7.76, -0.15, 1.45, y0 + (7.76 - xb) * dih, 0.09]],
    tip: 0.95, tipBias: 0.45, hinge: 0.75, cs: [{ x0: 0.7, x1: 4.3 }, { x0: 4.3, x1: 7.1 }],
  }));
  k.anchors.wingTanks = [[1.6, -0.4, 0.2], [-1.6, -0.4, 0.2]];
  { const p = wing.pt(6.0, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.5); }
  if (k.hero) k.with({ part: PART.DARK, mirror: true }, () => {      // wing-fold line
    const a = wing.pt(2.75, 0.02, 1), b = wing.pt(2.75, 0.98, 1);
    k.plate([[a[0] - 0.012, a[1] + 0.004, a[2]], [a[0] + 0.012, a[1] + 0.004, a[2]], [b[0] + 0.012, b[1] + 0.004, b[2]], [b[0] - 0.012, b[1] + 0.004, b[2]]]);
  });

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.72, 1.55, 0.36, 0.09], [2.55, 5.22, 0.7, 0.36, 0.07]], tip: 0.5, hinge: 0.62, cs: [{ x0: 0.25, x1: 2.4 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.45, 2.1, 0, 0.08], [0.6, 4.95, 1.6, 0, 0.09], [1.62, 5.7, 0.8, 0, 0.08]], tip: 0.42, hinge: 0.58, cs: [{ x0: 0.1, x1: 1.55 }], camber: 0, up: 1,
  })));

  // ---- undercarriage (retracts inward) ----
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [2.2, -0.42, -0.2], axle: [2.05, -1.55, -0.28], R: 0.34, W: 0.2, retract: { axis: [0, 0, 1], angle: -86 }, door: 'leg', doorW: 0.5, doorLow: -0.2, fork: 1 }));
  if (k.hero) k.with({ part: PART.DARK, vis: VIS.GEAR, mirror: true }, () => {
    const a = wing.pt(0.75, 0.08, -1), b = wing.pt(1.55, 0.08, -1), c = wing.pt(1.55, 0.34, -1), d = wing.pt(0.75, 0.34, -1);
    k.plate([[a[0], a[1] - 0.004, a[2]], [b[0], b[1] - 0.004, b[2]], [c[0], c[1] - 0.004, c[2]], [d[0], d[1] - 0.004, d[2]]], { up: 0 });
  });
  k.tailWheel({ pivot: [0, 0.1, 5.95], axle: [0, -0.26, 6.12], R: 0.11 });
  hook(k, [0, fus.bot(4.6) - 0.02, 4.6], [0, fus.bot(5.7) - 0.02, 5.7]);

  // ---- loads ----
  const belly = fus.bot(0.3);
  torpedo91(k, [0.26, belly - 0.3, 0.42], 2.5, VIS.LOAD_A);                     // slung to starboard of the centre line, nose down
  bomb(k, [0.2, belly - 0.27, 0.1], ORD.no80, { vis: VIS.LOAD_B, nose: 0.42, tail: 0.3 });
  bomb(k, [0.0, belly - 0.2, 0.0], ORD.no25, { vis: VIS.LOAD_C });
  for (let i = 0; i < 6; i++) bomb(k, [(i % 2 ? 0.34 : -0.34), belly - 0.14, -0.9 + Math.floor(i / 2) * 1.05 + 1.2], ORD.no6, { vis: VIS.LOAD_D });
  if (k.hero) for (const [vis, z0, z1, x] of [[VIS.LOAD_A, -0.8, 1.5, 0.26], [VIS.LOAD_B, -0.4, 0.6, 0.2]])
    k.with({ part: PART.METAL, vis }, () => { for (const z of [z0, z1]) k.box([x, belly - 0.04, z], [0.3, 0.1, 0.06]); });
  Object.assign(k.anchors.loadStations, { torpedo: [0.26, belly - 0.3, 0.42], bomb800: [0.2, belly - 0.27, 0.1], bomb250: [0, belly - 0.2, 0], bomb60: [0, belly - 0.14, 0.8] });
}
