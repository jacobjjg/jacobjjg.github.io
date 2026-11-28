// Boeing B-17 Flying Fortress airframe shared by the B-17C/D ("shark fin", ventral bathtub, flush waist windows) and
// the B-17E (large dorsal fin, tail gun position, dorsal and ventral turrets, longer rear fuselage).
// Span 31.62 m; four Wright R-1820 Cyclones with 3.53 m three-blade propellers; main wheels retract forward into the inboard nacelles.
import { PART, VIS } from '../planekit.js';
import { nacelle, aerial, pitot, gun } from '../planekit_parts.js';

const DEG = Math.PI / 180;

export function buildB17(k, E) {
  const zTail = E ? 15.2 : 13.38;
  const rear = E
    ? [[7.0, 0.1, 1.0, 1.0, 0.92], [11.0, 0.3, 0.72, 0.85, 0.62], [14.3, 0.46, 0.4, 0.55, 0.45], [zTail, 0.5, 0.2, 0.3, 0.3]]
    : [[7.0, 0.12, 0.9, 0.92, 0.8], [10.5, 0.38, 0.45, 0.55, 0.42], [12.9, 0.55, 0.1, 0.2, 0.16], [zTail, 0.57, 0, 0, { e: 1 }]];
  const fus = k.body({
    st: [
      [-7.3, -0.15, 0, 0, { e: 1 }],
      [-6.55, -0.1, 0.66, 0.66, 0.66],
      [-5.9, -0.05, 0.9, 0.92, 0.98],
      [-4.9, 0.0, 1.04, 1.06, 1.13],
      [-4.5, 0.0, 1.08, 1.12, 1.15, { s: 1 }],
      [-3.95, 0.0, 1.11, 1.5, 1.15],
      [-2.9, 0.0, 1.14, 1.46, 1.15],
      [-1.4, 0.0, 1.14, 1.2, 1.15],
      [3.0, 0.0, 1.14, 1.15, 1.15],
      ...rear],
    seg: [6, 12, 24], max: [6, 16, 44], dem: -0.35, capB: E ? PART.GLASS : undefined,
    lines: [-6.25, -4.5, 3.4],
    partFn: (z, a) => {
      if (z < -6.25) return PART.GLASS;                                         // moulded nose
      if (z > -4.5 && z < -3.3 && a < 0.2 && a > 0.035) return PART.GLASS;        // flight-deck glazing
      if (z > -6.2 && z < -4.5 && a < 0.1) return PART.ANTIGLARE;
      if (!E && z > 5.0 && z < 5.9 && a > 0.17 && a < 0.26) return PART.GLASS;    // flush teardrop waist windows
      if (E && z > 6.2 && z < 7.2 && a > 0.18 && a < 0.28) return PART.DARK;      // open waist gun hatches
      if (z > -5.6 && z < -5.0 && a > 0.2 && a < 0.3) return PART.GLASS;          // navigator's side windows
      return null;
    },
  });
  k.anchors.cockpit = [0, 1.0, -3.9];
  if (!k.far) {
    if (E) {
      // power-operated dorsal turret, ventral turret, tail guns
      k.with({ glass: !k.splitGlass }, () => k.with({ part: PART.GLASS }, () => k.ellipsoid([0, 1.42, -2.25], [0.52, 0.42, 0.52], { z0: -1, z1: 1 })));
      k.with({ part: PART.FUSE }, () => k.ellipsoid([0, -1.12, 3.4], [0.5, 0.42, 0.5], { up: 0 }));
      k.with({ mirror: true }, () => { gun(k, [0.1, 1.55, -2.35], 0.9, 0.018); });
      if (k.hero) k.with({ part: PART.DARK, mirror: true }, () => k.tube([0.1, 0.45, zTail - 0.05], [0.1, 0.45, zTail + 0.4], 0.018, 0.016, { seg: 5 }));
    } else {
      // ventral "bathtub" gun position and the radio-room blister
      k.with({ part: PART.FUSE }, () => k.body({ st: [[2.0, -1.02, 0.05, 0.05, 0.05], [2.7, -1.12, 0.4, 0.15, 0.36], [4.1, -1.12, 0.4, 0.15, 0.36], [4.9, -0.98, 0.06, 0.05, 0.05]], seg: [4, 6, 10], max: [3, 4, 8], up: 0 }));
      k.with({ part: PART.GLASS }, () => k.ellipsoid([0, 1.1, 1.3], [0.4, 0.28, 0.7], {}));
    }
    aerial(k, [0, 1.48, -2.9], [0, 2.0, -2.95], [0, E ? 4.3 : 3.2, E ? 13.6 : 12.3]);
  }
  if (k.hero) for (const z of [-4.0, -3.4]) k.crew(z === -4.0 ? -0.42 : 0.42, 1.0, -3.95, { s: 0.9 });

  // ---- wing ----
  const y0 = -0.5, dih = Math.tan(4.5 * DEG), xt = 15.81;
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -2.6, 5.9, y0, 0.18], [xt, -0.45, 1.9, y0 + xt * dih, 0.1]],
    tip: 0.95, tipBias: 0.5, hinge: 0.78, cs: [{ x0: 1.3, x1: 9.7 }, { x0: 9.7, x1: 15.0 }], camber: 0.02,
  }));
  k.anchors.wingTanks = [[2.0, -0.3, -0.5], [-2.0, -0.3, -0.5], [5.4, -0.1, -0.3], [-5.4, -0.1, -0.3]];
  { const p = wing.pt(1.6, 0.0, 0); if (k.hero) k.with({ part: PART.METAL }, () => k.tube([-0.5, 0.3, -6.6], [-0.5, 0.3, -7.0], 0.012, 0.008, { seg: 4 })); void p; }

  // ---- four Cyclones ----
  for (const sx of [1, -1]) {
    for (const [x, inboard] of [[3.3, true], [7.5, false]]) {
      const w = wing.at(x), yn = w.y + 0.02, zl = w.le - 2.9;
      nacelle(k, {
        x: sx * x, y: yn, z: zl, r: 0.72, cowlLen: 1.28, dia: 3.53, gills: E || true ? 10 : 0, hub: 0.2, chord: 0.07,
        mid: [[w.le + 0.3, yn - 0.12, 0.62, 0.52, 0.72], [w.le + w.c * 0.45, yn - 0.2, 0.5, 0.3, inboard ? 0.62 : 0.4]],
        zEnd: w.le + w.c * (inboard ? 0.82 : 0.62), yEnd: yn - 0.2, wEnd: 0.12, hEnd: 0.08,
      });
    }
  }

  // ---- tail ----
  if (E) {
    k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 10.8, 3.3, 0.55, 0.1], [6.55, 12.3, 1.3, 0.55, 0.08]], tip: 0.8, hinge: 0.66, cs: [{ x0: 0.6, x1: 6.2 }], camber: 0 }));
    k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.9, 0], rz: 90 }, () => k.surf({
      st: [[0, 4.6, 9.9, 0, 0.012], [0.55, 8.1, 6.3, 0, 0.03, 0, 1], [1.5, 10.9, 3.75, 0, 0.07], [4.0, 12.75, 1.7, 0, 0.08]], tip: 0.75, hinge: 0.62, cs: [{ x0: 0.9, x1: 3.9 }], camber: 0, up: 1,
    })));
  } else {
    k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 9.9, 2.75, 0.62, 0.1], [5.1, 11.15, 1.15, 0.62, 0.08]], tip: 0.7, hinge: 0.64, cs: [{ x0: 0.5, x1: 4.8 }], camber: 0 }));
    k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.85, 0], rz: 90 }, () => k.surf({
      st: [[0, 8.6, 4.65, 0, 0.03], [0.5, 9.75, 3.45, 0, 0.07, 0, 1], [2.85, 11.7, 1.25, 0, 0.08]], tip: 0.55, hinge: 0.6, cs: [{ x0: 0.5, x1: 2.75 }], camber: 0, up: 1,
    })));
  }

  // ---- undercarriage ----
  const zg = wing.at(3.22).le + 1.15;
  k.with({ mirror: true }, () => k.gearLeg({ pivot: [3.22, -0.62, zg], axle: [3.22, -1.72, zg + 0.05], R: 0.7, W: 0.42, retract: { axis: [1, 0, 0], angle: 78 }, legR: 0.09, fork: -1 }));
  k.tailWheel({ pivot: [0, E ? -0.1 : 0.0, E ? 11.6 : 10.6], axle: [0, E ? -0.52 : -0.42, E ? 11.75 : 10.75], R: 0.3, W: 0.2, retract: { angle: -80 } });
  return { fus, wing };
}
