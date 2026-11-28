// Shared airframe of the Curtiss Hawk family: the P-40 was a P-36 re-engined with an Allison V-1710, so the wing,
// tail, cockpit and rearward-retracting undercarriage are common.  o.nose builds the engine installation.
import { PART, VIS } from '../planekit.js';
import { aerial, pitot, gun } from '../planekit_parts.js';

const DEG = Math.PI / 180;

export function curtissHawk(k, o) {
  const sill = 0.43;
  const fus = k.body({
    st: [...o.noseSt,
      [-0.6, 0.0, 0.44, 0.5, 0.6],
      [1.0, 0.0, 0.42, 0.56, 0.52],
      [3.5, 0.1, 0.24, 0.36, 0.33],
      [5.3, 0.2, 0.06, 0.2, 0.16],
      [5.91, 0.22, 0, 0, { e: 1 }]],
    deck: { z0: -0.78, z1: 1.0, y: sill }, lines: o.lines, dem: -0.6, capA: k.far ? undefined : o.capA, partFn: o.partFn,
  });
  k.canopy(fus, {
    z0: -0.78, z1: 1.0, sill, n: 2.4,
    top: [[-0.78, 'fus'], [-0.32, 0.46], [0.55, 0.46], [1.0, 'fus']],
    frames: [-0.32, 0.1, 0.55], rails: [1, 0],
    slide: { z0: -0.32, z1: 0.55, d: 0.75 },
  });
  // rear-vision panels let into the turtle deck behind the hood
  if (!k.far) k.with({ glass: true, mirror: true }, () => k.plate([[fus.xAt(1.05, 0.5) + 0.004, 0.5, 1.05], [fus.xAt(1.85, 0.5) + 0.004, 0.5, 1.85], [fus.xAt(1.6, 0.74) + 0.004, 0.74, 1.6], [fus.xAt(1.05, 0.8) + 0.004, 0.8, 1.05]]));
  k.crew(0, sill, 0.18);
  k.anchors.cockpit = [0, 0.55, 0.18];
  aerial(k, [0, 0.98, 1.3], [0, 1.25, 1.25], [0, 1.52, 5.2]);

  // ---- wing: 6 deg dihedral, rounded tips ----
  const y0 = -0.5, dih = Math.tan(6 * DEG);
  const wing = k.with({ part: PART.WING, mirror: true }, () => k.surf({
    st: [[0, -1.2, 2.74, y0, 0.15], [5.685, -0.92, 1.3, y0 + 5.685 * dih, 0.09]],
    tip: 0.68, tipBias: 0.5, hinge: 0.76, cs: [{ x0: 0.55, x1: 2.9 }, { x0: 2.9, x1: 5.2 }],
  }));
  k.anchors.wingTanks = [[0.9, -0.42, 0], [-0.9, -0.42, 0]];
  k.with({ mirror: true }, () => { for (const x of o.wingGuns || []) gun(k, wing.pt(x, 0.0, 0), 0.18, 0.012); });
  { const p = wing.pt(5.0, 0.0, 0); pitot(k, [-p[0], p[1], p[2]], 0.5); }

  // ---- tail ----
  k.with({ part: PART.TAILH, mirror: true }, () => k.surf({ st: [[0, 4.2, 1.3, 0.42, 0.09], [1.95, 4.5, 0.75, 0.42, 0.07]], tip: 0.42, hinge: 0.6, cs: [{ x0: 0.22, x1: 1.85 }], camber: 0 }));
  k.with({ part: PART.FIN }, () => k.at({ t: [0, 0.3, 0], rz: 90 }, () => k.surf({
    st: [[0, 4.05, 1.8, 0, 0.08], [0.5, 4.4, 1.48, 0, 0.09], [1.25, 4.95, 0.8, 0, 0.08]], tip: 0.36, hinge: 0.52, cs: [{ x0: 0.1, x1: 1.2 }], camber: 0, up: 1,
  })));

  // ---- undercarriage: legs swing aft, wheels turn flat into the wing ----
  k.with({ mirror: true }, () => {
    k.gearLeg({ pivot: [1.25, -0.44, -0.78], axle: [1.25, -1.45, -0.7], R: 0.38, W: 0.2, retract: { axis: [1, 0, 0], angle: -90 }, legR: 0.05, fork: -1 });
    if (!k.far) k.with({ part: PART.WING }, () => k.ellipsoid([1.12, -0.5, -0.86], [0.13, 0.13, 0.36], { su: 6, sv: 4, up: 0 }));   // leg-root fairing
  });
  k.tailWheel({ pivot: [0, 0.02, 5.05], axle: [0, -0.3, 5.2], R: 0.12, retract: { angle: -70 } });
  return { fus, wing };
}
