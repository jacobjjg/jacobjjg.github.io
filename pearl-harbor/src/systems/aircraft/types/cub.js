// Light civil trainer of the Piper J-3 Cub / Interstate Cadet / Aeronca class - the flying-school aircraft caught over
// Oahu on the morning of 7 December.  Dimensions are those of the J-3: span 10.74 m, length 6.83 m, 65 hp, 1.83 m wooden propeller.
import { PART, VIS } from '../planekit.js';
import { strut } from '../planekit_parts.js';

export const meta = {
  id: 'cub', name: 'Light civil trainer (Piper J-3 Cub class)', side: 'civ', nat: 'civil',
  span: 10.74, length: 6.83, height: 2.03, cruiseKn: 65, maxKn: 76, crew: 2, gearTrack: 1.85, propDiameter: 1.83, engines: 1, fixedGear: true,
  schemes: ['civil_yellow', 'civil_blue', 'civil_red'],
  loads: {},
  panel: [0.34, 0.3, 0.6],
  wreck: { rootX: 0.4, zA: -1.0, zB: 1.4 },
  marks: [],
};

export function build(k) {
  // ---- fabric-covered steel-tube fuselage ----
  const fus = k.body({
    st: [
      [-1.62, 0.0, 0.24, 0.24, 0.26, { nt: 3 }],
      [-1.0, 0.0, 0.33, 0.36, 0.4, { nt: 3 }],
      [-0.62, 0.05, 0.36, 0.9, 0.52, { nt: 5, nb: 3 }],
      [1.15, 0.08, 0.34, 0.86, 0.5, { nt: 5, nb: 3 }],
      [1.6, 0.1, 0.3, 0.5, 0.46, { nt: 3, s: 1 }],
      [3.2, 0.2, 0.15, 0.28, 0.25, { nt: 3 }],
      [4.85, 0.28, 0.02, 0.16, 0.1, { nt: 3 }]],
    seg: [6, 10, 16], dem: -0.4, capA: PART.DARK, capB: true,
    // cabin glazing: windscreen, side windows and the roof light
    partFn: (z, a) => (z > -0.95 && z < 1.4 && a > 0.07 && a < 0.27 ? PART.GLASS : (z > -0.95 && z < -0.6 && a <= 0.07 ? PART.GLASS : null)),
  });
  // exposed flat-four: cylinders poking through the cowl sides
  k.prop({ c: [0, 0, -1.68], dia: 1.83, n: 2, hub: 0.07, chord: 0.085 });
  if (!k.far) k.with({ part: PART.ENGINE, mirror: true }, () => { for (const z of [-1.38, -1.12]) k.at({ t: [0.34, -0.02, z], rz: -90 }, () => k.lathe([[0, 0.07], [0.02, 0.085], [0.15, 0.085], [0.17, 0.06]].map(([a, b]) => [a - 0.08, b]), { seg: [4, 5, 8], capA: true, capB: true })); });
  k.crew(0, 0.42, -0.25, { s: 0.95 }); k.crew(0, 0.42, 0.55, { s: 0.95 });
  k.anchors.cockpit = [0, 0.5, 0.1];

  // ---- high wing: constant chord, rounded tips, V struts ----
  const wy = 0.97;
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -0.6, 1.6, wy, 0.115], [5.37, -0.6, 1.6, wy + 0.09, 0.115]],
    tip: 0.6, tipBias: 0.5, hinge: 0.76, cs: [{ x0: 2.7, x1: 5.0 }], camber: 0.03,
  }));
  k.with({ mirror: true }, () => {
    const lo = [0.36, -0.36, -0.1], a = wing.pt(2.95, 0.15, -1), b = wing.pt(2.95, 0.68, -1);
    strut(k, lo, a, 0.022, PART.TRIM); strut(k, [lo[0], lo[1], lo[2] + 0.35], b, 0.022, PART.TRIM);
    if (k.hero) strut(k, [1.75, 0.35, 0.1], wing.pt(1.75, 0.4, -1), 0.012);
  });
  k.anchors.wingTanks = [[0, 0.55, -0.8]];

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 3.95, 1.0, 0.3, 0.035], [1.42, 4.3, 0.65, 0.3, 0.03]], tip: 0.4, hinge: 0.5, cs: [{ x0: 0.1, x1: 1.35 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.34, 0], rz: 90 }, () => k.surf({
    st: [[0, 3.7, 1.22, 0, 0.035], [0.55, 4.05, 0.92, 0, 0.035], [1.05, 4.4, 0.52, 0, 0.03]], tip: 0.4, hinge: 0.45, cs: [{ x0: 0.05, x1: 1.0 }], camber: 0, up: 1,
  })));

  // ---- fixed undercarriage with bungee V-legs ----
  const ax = [0.925, -1.02, -0.72], R = 0.2;
  k.contacts.push([ax[2], ax[1] - R, ax[0]], [4.72, -0.03, 0]);
  k.with({ vis: VIS.GEAR, mirror: true }, () => {
    k.wheel(ax, R, 0.14);
    if (k.far) k.plate([[0.34, -0.42, -0.85], [0.34, -0.42, -0.35], [ax[0], ax[1], ax[2] + 0.05], [ax[0], ax[1], ax[2] - 0.05]]);
    else { strut(k, [0.34, -0.42, -0.9], [ax[0] - 0.08, ax[1], ax[2]], 0.02); strut(k, [0.34, -0.42, -0.3], [ax[0] - 0.08, ax[1], ax[2]], 0.02); if (k.hero) strut(k, [0.0, -0.5, -0.6], [ax[0] - 0.08, ax[1], ax[2]], 0.012); }
  });
  if (!k.far) k.with({ vis: VIS.GEAR }, () => { k.with({ part: PART.METAL }, () => k.tube([0, 0.15, 4.6], [0, 0.04, 4.72], 0.012, 0.012, { cap: false })); k.wheel([0, 0.04, 4.72], 0.07, 0.04); });
}
