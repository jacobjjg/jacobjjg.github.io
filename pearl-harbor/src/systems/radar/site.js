// Radar system - the SCR-270-B mobile set as geometry (rendering side; uses kit.js).
//
// Model frames follow the project convention: front / nose toward local -Z, right +X, up +Y, metres.
//   buildAntenna(lod)            -> BufferGeometry of the rotating part: turntable head, folding lattice mast, "bedspring" array.
//                                   Origin on the turntable axis at the top of the trailer pedestal; the beam looks along -Z.
//   buildSiteStatic(opts)        -> { geometry, pivot:[x,y,z], posts, triangles } everything that does not move, in SITE-LOCAL
//                                   coordinates (origin = site reference point on the ground, -Z = layout heading), draped on the terrain.
// lod 0 = hero (camera beside the van), 1 = mid (to ~1.5 km), 2 = far silhouette.
//
// What is documented and what is not: see README.md "Reconstruction notes".  Dimensions: data/radar.json scr270.antenna.
import * as THREE from 'three';
import { Acc, MAT, M4 } from './kit.js';
import { hash3 } from '../../core/math.js';

const D2R = Math.PI / 180;

// =================================================================================================
// Antenna: mast + array (rotates)
// =================================================================================================
export const PIVOT_HEIGHT = 1.96;        // turntable top above the ground under the trailer (m)

export function antennaDims(spec) {
  const a = spec.antenna;
  const top = a.overallHeightM - PIVOT_HEIGHT;               // mast top in the antenna frame
  return { top, arrayBottom: top - 0.12 - a.arrayHeightM, arrayTop: top - 0.12, width: a.arrayWidthM, rows: a.dipolesHigh, cols: a.dipolesWide, dipole: a.dipoleLengthM, refl: a.reflectorSpacingM };
}

/** @returns {THREE.BufferGeometry} */
export function buildAntenna(spec, lod = 0) {
  const A = new Acc();
  A.dirtTop = 0.01;                                        // nothing up here gets dusty
  const d = antennaDims(spec);
  const seg = lod === 0 ? 6 : 4;
  const od = MAT.od, odD = MAT.odDark;

  // ---- turntable head and mast foot --------------------------------------------------------
  if (lod < 2) {
    A.cyl(0, 0, 0, 0.56, 0.10, lod ? 10 : 20, MAT.steel);
    A.box(0, 0.19, 0, 0.92, 0.18, 0.92, od);
    if (lod === 0) {
      for (const sx of [-1, 1]) {               // hinge cheeks of the folding mast and their pins
        A.box(sx * 0.40, 0.42, 0.18, 0.05, 0.42, 0.34, od);
        A.rod([sx * 0.44, 0.50, 0.24], [sx * 0.36, 0.50, 0.24], 0.035, 8, MAT.steel, true);
      }
      A.box(0, 0.36, -0.38, 0.5, 0.10, 0.12, od);          // foot latch
      // azimuth scale ring (read by the operator through a repeater; the brass scale is on the head)
      A.cyl(0, 0.10, 0, 0.60, 0.025, 28, MAT.copper);
    }
  } else A.box(0, 0.15, 0, 0.9, 0.3, 0.9, od);

  // ---- lattice mast: four legs, girts and single diagonals, square section tapering upward ---
  const y0 = 0.28, y1 = d.top, hw0 = 0.33, hw1 = 0.19;
  const hw = (y) => hw0 + (hw1 - hw0) * ((y - y0) / (y1 - y0));
  const corner = (k, y) => { const w = hw(y); return [k === 0 || k === 3 ? -w : w, y, k < 2 ? -w : w]; };
  const leg = lod === 2 ? 0.10 : 0.055;
  for (let k = 0; k < 4; k++) A.bar(corner(k, y0), corner(k, y1), leg, leg, od);
  const bays = lod === 2 ? 6 : 19, bh = (y1 - y0) / bays;
  for (let i = 0; i <= bays; i++) {
    const y = y0 + i * bh;
    for (let k = 0; k < 4; k++) {
      const p = corner(k, y), q = corner((k + 1) % 4, y);
      if (lod === 2) A.bar(p, q, 0.07, 0.07, od);
      else if (lod === 1) A.bar(p, q, 0.03, 0.03, od);
      else A.bar(p, q, 0.035, 0.035, od);
      if (i < bays && lod < 2) {
        const up = (i + k) % 2 === 0;
        const a = up ? p : q, b = corner(up ? (k + 1) % 4 : k, y + bh);
        if (lod === 0) A.rod(a, b, 0.013, 5, od); else A.bar(a, b, 0.026, 0.026, od);
      }
    }
  }
  // the fold joint of the 55 ft mast, a little below half height: gusset plates and a pair of hinge barrels
  if (lod === 0) {
    const yj = y0 + 7 * bh, w = hw(yj);
    for (let k = 0; k < 4; k++) { const c = corner(k, yj); A.box(c[0], yj, c[2], 0.11, 0.30, 0.11, odD); }
    A.rod([-w - 0.02, yj, w + 0.05], [w + 0.02, yj, w + 0.05], 0.03, 8, MAT.steel, true);
    // climbing rungs up the back face
    for (let y = y0 + 0.4; y < y1 - 0.3; y += 0.36) A.rod([-0.13, y, hw(y) + 0.02], [0.13, y, hw(y) + 0.02], 0.009, 4, MAT.steel);
    // mast cap
    A.box(0, y1 + 0.03, 0, 0.46, 0.06, 0.46, odD);
  }

  // ---- the array: 4 x 9 half-wave dipoles in front of tuned reflector rods -------------------
  const zBoom = -(hw0 + 0.16);                 // plane of the array frame, ahead of the mast
  const zDip = zBoom - 0.30, zRef = zDip + d.refl;      // dipoles ahead of the frame, reflectors a quarter wave behind them
  const colX = [];
  for (let c = 0; c < d.cols; c++) colX.push((c - (d.cols - 1) / 2) * d.dipole);
  const rowH = (d.arrayTop - d.arrayBottom) / d.rows;
  const rowY = [];
  for (let r = 0; r < d.rows; r++) rowY.push(d.arrayBottom + (r + 0.5) * rowH);
  const halfW = d.width / 2;

  if (lod === 2) {
    // far silhouette: enough bars to read as an open "bedspring", thick enough to survive rasterisation
    for (const y of rowY) A.box(0, y, zDip, d.width, 0.10, 0.10, MAT.bare);
    for (const x of colX) A.box(x, (d.arrayTop + d.arrayBottom) / 2, zBoom, 0.09, d.arrayTop - d.arrayBottom, 0.09, od);
    return A.build();
  }

  // structural frame: vertical booms carrying the dipole centres, horizontal cross-arms tied to the mast
  for (const x of colX) A.bar([x, d.arrayBottom, zBoom], [x, d.arrayTop, zBoom], 0.05, 0.05, od);
  const armY = [0.06, 0.28, 0.5, 0.72, 0.94].map((f) => d.arrayBottom + f * (d.arrayTop - d.arrayBottom));
  for (const y of armY) {
    A.bar([-halfW, y, zBoom + 0.05], [halfW, y, zBoom + 0.05], 0.06, 0.07, od);
    // stand-offs from the mast face to the cross-arm, and stays to the arm tips
    for (const sx of [-1, 1]) {
      A.bar([sx * hw(y) * 0.8, y, -hw(y)], [sx * hw(y) * 0.8, y, zBoom + 0.05], 0.04, 0.04, od);
      if (lod === 0) A.rod([sx * hw(y), y + 0.02, hw(y)], [sx * (halfW - 0.05), y + 0.02, zBoom + 0.08], 0.008, 4, MAT.steel);
    }
  }
  // top and bottom rails closing the frame, tension stays from the mast head
  A.bar([-halfW, d.arrayTop, zBoom], [halfW, d.arrayTop, zBoom], 0.045, 0.045, od);
  A.bar([-halfW, d.arrayBottom, zBoom], [halfW, d.arrayBottom, zBoom], 0.045, 0.045, od);
  for (const sx of [-1, 1]) {
    A.bar([sx * halfW, d.arrayBottom, zBoom], [sx * halfW, d.arrayTop, zBoom], 0.04, 0.04, od);
    if (lod === 0) {
      A.rod([0, y1, 0], [sx * halfW, armY[3], zBoom + 0.05], 0.007, 4, MAT.steel);
      A.rod([0, y1, 0], [sx * halfW, armY[2], zBoom + 0.05], 0.007, 4, MAT.steel);
    }
  }

  const rDip = lod === 0 ? 0.019 : 0.026, rRef = lod === 0 ? 0.015 : 0.02;      // 1 1/2 in tubing; a little heavier at the mid LOD so it survives rasterisation
  const gap = 0.05, half = d.dipole / 2;
  for (const y of rowY) for (const x of colX) {
    // dipole: two quarter-wave tubes either side of a ceramic centre insulator
    A.rod([x - half + 0.02, y, zDip], [x - gap, y, zDip], rDip, seg, MAT.bare, lod === 0);
    A.rod([x + gap, y, zDip], [x + half - 0.02, y, zDip], rDip, seg, MAT.bare, lod === 0);
    // reflector: one continuous rod a quarter wave behind
    A.rod([x - half * 1.02, y, zRef], [x + half * 1.02, y, zRef], rRef, seg, MAT.bare);
    if (lod === 0) {
      A.box(x, y, zDip, 0.11, 0.05, 0.05, MAT.ceramic);                       // centre insulator block
      for (const sx of [-1, 1]) {                                             // stand-off insulators boom -> dipole
        A.rod([x + sx * 0.09, y, zBoom - 0.03], [x + sx * 0.09, y, zDip + 0.02], 0.014, 5, MAT.ceramic);
      }
      A.rod([x, y, zBoom + 0.03], [x, y, zRef], 0.012, 4, od);                // reflector bracket
    } else {
      A.bar([x, y, zDip], [x, y, zRef], 0.03, 0.03, od);
    }
  }
  if (lod === 0) {
    // open-wire feeders: a twin line up each column, joined by a harness at mid-height and brought down the mast
    for (const x of colX) for (const s of [-1, 1]) A.rod([x + s * 0.025, rowY[0], zDip + 0.035], [x + s * 0.025, rowY[d.rows - 1], zDip + 0.035], 0.004, 3, MAT.copper);
    const ym = (rowY[4] + rowY[3]) / 2;
    for (const s of [-1, 1]) A.rod([colX[0], ym + s * 0.02, zDip + 0.06], [colX[d.cols - 1], ym + s * 0.02, zDip + 0.06], 0.004, 3, MAT.copper);
    for (const s of [-1, 1]) {
      A.rod([s * 0.025, ym, zDip + 0.06], [s * 0.025, ym - 0.4, -hw(ym) - 0.03], 0.004, 3, MAT.copper);
      A.rod([s * 0.025, ym - 0.4, -hw(ym) - 0.03], [s * 0.025, 0.6, -hw0 - 0.04], 0.004, 3, MAT.copper);
    }
    for (let y = 1.2; y < ym; y += 1.5) A.box(0, y, -hw(y) - 0.035, 0.09, 0.03, 0.03, MAT.ceramic);   // feeder spreaders
  }
  return A.build();
}

// =================================================================================================
// Vehicles and camp equipment (element frames: origin on the ground under the element centre)
// =================================================================================================
const TYRE_R = 0.46;

function wheel(A, x, z, lod, dual = 0, r = TYRE_R, w = 0.20) {
  // dual: 0 single, +1 / -1 = a second tyre further in +x / -x
  const seg = lod === 0 ? 20 : lod === 1 ? 10 : 6;
  if (lod === 2) { A.emit(new THREE.CylinderGeometry(r, r, w * (dual ? 2.1 : 1), seg).deleteAttribute('uv'), M4.t(x + dual * w * 0.55, r, z).multiply(M4.rz(90)), MAT.tyre); return; }
  const prof = [[r * 0.56, -w / 2], [r * 0.9, -w / 2], [r, -w * 0.3], [r, w * 0.3], [r * 0.9, w / 2], [r * 0.56, w / 2]];
  const tyres = dual ? [0, dual * w * 1.12] : [0];
  for (const off of tyres) {
    const mm = M4.t(x + off, r, z).multiply(M4.rz(90));
    A.lathe(prof, seg, MAT.tyre, mm);
    if (lod === 0) {
      // tread blocks
      for (let k = 0; k < 28; k++) {
        const a = (k / 28) * Math.PI * 2;
        A.box(x + off, r + Math.cos(a) * (r + 0.004), z + Math.sin(a) * (r + 0.004), w * 0.82, 0.022, 0.05, MAT.tyre, a, 0, 0);
      }
    }
  }
  // disc wheel and hub on the outermost tyre.  The lathe axis (local +Y) maps to world -X, so outward = -o * y.
  const o = x > 0 ? 1 : -1, xo = dual ? dual * w * 1.12 : 0, dish = dual ? -1 : 1;     // duals are dished inward, front wheels crowned outward
  A.push(M4.t(x + xo, r, z).multiply(M4.rz(90)));
  A.lathe([[0.001, -o * 0.05 * dish], [0.09, -o * 0.05 * dish], [0.14, -o * 0.01 * dish], [r * 0.5, o * 0.0], [r * 0.58, o * 0.04]], seg, MAT.od);
  if (lod === 0) {
    const hub = dual ? 0.02 : 0.05;
    A.cyl(0, o > 0 ? -(hub + 0.07) : hub, 0, 0.075, 0.07, 10, MAT.odDark);
    for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; A.cyl(Math.cos(a) * 0.118, o > 0 ? -(hub * dish + 0.03) : hub * dish + 0.005, Math.sin(a) * 0.118, 0.013, 0.025, 5, MAT.steel); }
  }
  A.pop();
}

/** 1 1/2-ton 4x2 conventional-cab truck chassis with cab.  Front axle at z = -2.0, rear at +1.7. */
function truckChassis(A, lod) {
  const od = MAT.od, odD = MAT.odDark;
  const zF = -2.0, zR = 1.7;
  // wheels
  wheel(A, -0.80, zF, lod); wheel(A, 0.80, zF, lod);
  wheel(A, -0.74, zR, lod, -1); wheel(A, 0.74, zR, lod, 1);
  // frame
  for (const sx of [-1, 1]) A.box(sx * 0.42, 0.74, 0.1, 0.07, 0.17, 6.0, odD);
  if (lod < 2) {
    for (const z of [-2.7, -1.1, 0.4, 1.7, 3.0]) A.box(0, 0.74, z, 0.84, 0.10, 0.07, odD);
    A.rod([-0.86, TYRE_R, zF], [0.86, TYRE_R, zF], 0.045, 6, odD);
    A.rod([-0.95, TYRE_R, zR], [0.95, TYRE_R, zR], 0.06, 6, odD);
    A.sphere(0, TYRE_R, zR, 0.19, 10, odD);
    A.rod([0, 0.66, -0.9], [0, TYRE_R + 0.05, zR - 0.15], 0.035, 6, MAT.steel);
    for (const sx of [-1, 1]) for (const z of [zF, zR]) A.box(sx * 0.44, 0.6, z, 0.07, 0.05, 1.15, MAT.steel);    // leaf springs
    A.emit(new THREE.CylinderGeometry(0.19, 0.19, 0.85, 12).deleteAttribute('uv'), M4.t(0.66, 0.62, -0.75).multiply(M4.rx(90)), od);   // fuel tank
    A.box(-0.62, 0.62, 0.5, 0.3, 0.26, 0.5, od);                                                                 // battery / tool box
    A.rod([-0.3, 0.52, -1.6], [-0.3, 0.5, 2.9], 0.03, 6, MAT.rust);                                              // exhaust
  }
  // bumper
  A.box(0, 0.62, -3.04, 1.92, 0.15, 0.05, od);
  if (lod === 0) for (const sx of [-1, 1]) { A.box(sx * 0.42, 0.66, -2.95, 0.06, 0.12, 0.2, odD); A.rod([sx * 0.6, 0.56, -3.07], [sx * 0.6, 0.5, -3.12], 0.02, 5, MAT.steel); }

  // hood: lofted from the radiator shell to the cowl
  const hoodSec = (z, w, h) => {
    const pts = [], n = lod === 0 ? 10 : 5;
    pts.push([-w, 0.84, z]);
    for (let k = 0; k <= n; k++) {
      const a = Math.PI - (k / n) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
      // superellipse top
      const ex = Math.sign(ca) * Math.pow(Math.abs(ca), 0.55), ey = Math.pow(sa, 0.55);
      pts.push([ex * w, h - 0.26 + ey * 0.26, z]);
    }
    pts.push([w, 0.84, z]);
    return pts;
  };
  if (lod < 2) {
    A.loft([hoodSec(-2.90, 0.37, 1.50), hoodSec(-2.80, 0.42, 1.54), hoodSec(-2.2, 0.52, 1.58), hoodSec(-1.50, 0.63, 1.61)], od, { caps: true });
    // radiator grille: vertical bars in a frame
    if (lod === 0) {
      for (let k = -5; k <= 5; k++) A.box(k * 0.058, 1.15, -2.915, 0.018, 0.5, 0.02, odD);
      A.box(0, 1.43, -2.915, 0.7, 0.03, 0.03, od); A.box(0, 0.88, -2.915, 0.7, 0.03, 0.03, od);
      A.cyl(0, 1.52, -2.84, 0.03, 0.05, 8, MAT.steel);                                    // radiator cap
      for (const sx of [-1, 1]) for (let k = 0; k < 9; k++) A.box(sx * (0.50 + k * 0.012), 1.25, -2.45 + k * 0.085, 0.012, 0.22, 0.012, odD);  // hood-side louvres
    } else A.box(0, 1.15, -2.915, 0.66, 0.52, 0.02, odD);
  } else A.box(0, 1.2, -2.2, 1.1, 0.75, 1.42, od);

  // front fenders (crowned arcs over the wheels) and running boards
  if (lod < 2) {
    const n = lod === 0 ? 14 : 7;
    for (const sx of [-1, 1]) {
      const secs = [];
      for (let k = 0; k <= n; k++) {
        const a = (196 - (k / n) * 193) * D2R;            // from the front lip, over the top, down to the running board
        const R = 0.60 + 0.035 * Math.sin((k / n) * Math.PI);
        const y = TYRE_R + Math.sin(a) * R, z = zF + Math.cos(a) * R;
        secs.push([[sx * 0.50, y - 0.02, z], [sx * 0.62, y + 0.035, z], [sx * 0.86, y + 0.045, z], [sx * 1.02, y + 0.01, z], [sx * 1.06, y - 0.09, z]]);
      }
      A.loft(secs, od);
      A.box(sx * 0.93, 0.50, -0.82, 0.30, 0.035, 1.25, od);                               // running board
      A.box(sx * 0.93, 0.47, -0.82, 0.26, 0.03, 1.2, odD);
      // headlamp on a stalk between hood and fender
      A.lathe([[0.001, -0.10], [0.05, -0.085], [0.085, -0.03], [0.095, 0.03], [0.095, 0.06]], lod === 0 ? 12 : 6, od, M4.t(sx * 0.58, 1.24, -2.66).multiply(M4.rx(-90)));
      if (lod === 0) {
        A.cyl(sx * 0.58, 1.02, -2.64, 0.018, 0.14, 5, od);
        A.emit(new THREE.CircleGeometry(0.088, 14).deleteAttribute('uv'), M4.t(sx * 0.58, 1.24, -2.722).multiply(M4.ry(180)), MAT.glass);
        A.cyl(sx * 0.80, 1.14, -2.5, 0.03, 0.05, 6, od);                                   // blackout marker lamp
      }
    }
  } else for (const sx of [-1, 1]) A.box(sx * 0.82, 0.95, zF, 0.4, 0.12, 1.2, od);

  // cab
  const zc0 = -1.50, zc1 = -0.22, cw = 0.87;
  A.box(0, 1.135, (zc0 + zc1) / 2, cw * 2, 0.59, zc1 - zc0, od);                          // lower body / doors
  A.box(0, 0.86, (zc0 + zc1) / 2, cw * 2 - 0.1, 0.05, zc1 - zc0, odD);                    // floor
  if (lod < 2) {
    // cowl top
    A.box(0, 1.445, zc0 + 0.06, cw * 2, 0.03, 0.12, od);
    // pillars: windscreen is slightly raked
    for (const sx of [-1, 1]) {
      A.bar([sx * (cw - 0.03), 1.43, zc0 + 0.08], [sx * (cw - 0.05), 2.02, zc0 + 0.22], 0.06, 0.07, od);     // A pillar
      A.bar([sx * (cw - 0.03), 1.43, zc1 - 0.04], [sx * (cw - 0.04), 2.02, zc1 - 0.04], 0.06, 0.08, od);     // B pillar
      A.box(sx * (cw - 0.035), 1.72, -0.80, 0.02, 0.56, 0.86, MAT.glass);                                    // door glass
      A.box(sx * (cw - 0.03), 2.02, -0.76, 0.07, 0.05, 0.98, od);                                            // cant rail
      if (lod === 0) {
        A.box(sx * (cw + 0.012), 1.30, -0.50, 0.02, 0.025, 0.11, MAT.steel);                                 // door handle
        A.box(sx * (cw + 0.004), 1.14, zc0 + 0.10, 0.008, 0.56, 0.012, MAT.black);                           // door shut lines
        A.box(sx * (cw + 0.004), 1.14, zc1 - 0.10, 0.008, 0.56, 0.012, MAT.black);
        A.rod([sx * (cw + 0.02), 1.5, zc0 + 0.2], [sx * (cw + 0.24), 1.62, zc0 + 0.16], 0.008, 4, MAT.steel);  // mirror arm
        A.cyl(sx * (cw + 0.25), 1.56, zc0 + 0.16, 0.055, 0.012, 10, MAT.steel);
      }
    }
    A.bar([0, 1.45, zc0 + 0.085], [0, 2.02, zc0 + 0.225], 0.04, 0.03, od);                                   // windscreen centre bar
    // windscreen glass (two panes) and rear window
    for (const sx of [-1, 1]) A.poly([[sx * 0.02, 1.46, zc0 + 0.09], [sx * (cw - 0.07), 1.46, zc0 + 0.09], [sx * (cw - 0.09), 2.0, zc0 + 0.222], [sx * 0.02, 2.0, zc0 + 0.222]], MAT.glass);
    A.box(0, 1.73, zc1 - 0.03, cw * 2 - 0.08, 0.6, 0.03, od);
    A.box(0, 1.75, zc1 - 0.012, 0.62, 0.26, 0.012, MAT.glass);
    // roof: shallow crowned pillow with rounded edges
    const n = lod === 0 ? 8 : 4, roof = [];
    for (const [z, y, s] of [[zc0 + 0.19, 2.0, 0.94], [zc0 + 0.26, 2.065, 1.0], [-0.8, 2.085, 1.0], [zc1 - 0.06, 2.07, 1.0], [zc1 + 0.01, 2.0, 0.97]]) {
      const sec = [];
      for (let k = 0; k <= n; k++) { const u = (k / n) * 2 - 1; sec.push([u * cw * s, y + 0.055 * (1 - u * u) - 0.05 * Math.pow(Math.abs(u), 6), z]); }
      roof.push(sec);
    }
    A.loft(roof, od);
    if (lod === 0) {
      // bench seat and steering wheel, so the cab is not an empty box behind the glass
      A.inside = 1;
      A.box(0, 1.12, -0.52, 1.5, 0.16, 0.5, MAT.canvasDark); A.box(0, 1.42, -0.30, 1.5, 0.5, 0.1, MAT.canvasDark);
      A.emit(new THREE.TorusGeometry(0.21, 0.014, 5, 18).deleteAttribute('uv'), M4.t(-0.42, 1.52, -1.02).multiply(M4.rx(-62)), MAT.black);
      A.rod([-0.42, 1.52, -1.02], [-0.42, 1.2, -1.42], 0.016, 5, MAT.black);
      A.inside = 0;
      // wipers
      for (const sx of [-1, 1]) A.rod([sx * 0.4, 2.0, zc0 + 0.215], [sx * 0.3, 1.72, zc0 + 0.15], 0.006, 3, MAT.black);
    }
  } else A.box(0, 1.75, (zc0 + zc1) / 2, cw * 2, 0.64, zc1 - zc0, od);
}

/**
 * Van body on the chassis: z from -0.16 to +3.30, floor at 1.04.
 * kind 'operating' (K-30): windows with blackout shutters, open rear door, steps, lit interior.
 * kind 'power' (K-31): louvred generator housing, exhaust stack.
 */
function vanBody(A, lod, kind) {
  const od = MAT.od, odD = MAT.odDark, odL = MAT.odLight;
  const z0 = -0.16, z1 = 3.30, hw = 1.12, yF = 1.04, wallH = kind === 'power' ? 1.62 : 1.92, yT = yF + wallH, th = 0.04;
  const L = z1 - z0, zc = (z0 + z1) / 2;
  const doorW = 0.84, doorH = 1.72;
  if (lod === 2) { A.box(0, yF + wallH / 2 + 0.04, zc, hw * 2, wallH + 0.1, L, od); return {}; }
  // floor, side walls, front wall
  A.box(0, yF - 0.04, zc, hw * 2, 0.08, L, odD);
  for (const sx of [-1, 1]) A.box(sx * (hw - th / 2), yF + wallH / 2, zc, th, wallH, L, od);
  A.box(0, yF + wallH / 2, z0 + th / 2, hw * 2, wallH, th, od);
  // rear wall around the doorway (operating van) or solid with twin doors (power truck)
  if (kind === 'operating') {
    const side = (hw * 2 - doorW) / 2;
    for (const sx of [-1, 1]) A.box(sx * (doorW / 2 + side / 2), yF + wallH / 2, z1 - th / 2, side, wallH, th, od);
    A.box(0, yF + doorH + (wallH - doorH) / 2, z1 - th / 2, doorW, wallH - doorH, th, od);
  } else {
    A.box(0, yF + wallH / 2, z1 - th / 2, hw * 2, wallH, th, od);
    if (lod === 0) {
      A.box(0, yF + wallH / 2, z1 + 0.004, 0.012, wallH - 0.1, 0.01, MAT.black);
      for (const sx of [-1, 1]) { A.box(sx * 0.9, yF + 0.35, z1 + 0.02, 0.05, 0.14, 0.03, MAT.steel); A.box(sx * 0.9, yF + wallH - 0.35, z1 + 0.02, 0.05, 0.14, 0.03, MAT.steel); A.box(sx * 0.12, yF + 0.8, z1 + 0.03, 0.03, 0.2, 0.03, MAT.steel); }
    }
  }
  // crowned roof with a drip rail
  const n = lod === 0 ? 10 : 4, roof = [];
  for (const [z, s, dy] of [[z0 - 0.02, 0.985, -0.05], [z0 + 0.06, 1.0, 0], [z1 - 0.06, 1.0, 0], [z1 + 0.02, 0.985, -0.05]]) {
    const sec = [];
    for (let k = 0; k <= n; k++) { const u = (k / n) * 2 - 1; sec.push([u * (hw + 0.02) * s, yT + dy + 0.13 * (1 - u * u) - 0.06 * Math.pow(Math.abs(u), 8), z]); }
    roof.push(sec);
  }
  A.loft(roof, odL, { caps: true });
  for (const sx of [-1, 1]) A.box(sx * (hw + 0.015), yT - 0.01, zc, 0.03, 0.03, L + 0.04, odD);
  // body framing: sill rail, belt rail and vertical battens (the body was coach-built in panels)
  if (lod === 0) {
    for (const sx of [-1, 1]) {
      A.box(sx * (hw + 0.008), yF + 0.03, zc, 0.016, 0.07, L, odD);
      A.box(sx * (hw + 0.008), yF + 0.95, zc, 0.014, 0.035, L, od);
      for (let k = 0; k <= 6; k++) A.box(sx * (hw + 0.008), yF + wallH / 2, z0 + 0.02 + (k / 6) * (L - 0.04), 0.014, wallH, 0.035, od);
    }
    for (let k = -1; k <= 1; k += 2) A.box(k * 0.56, yF + wallH / 2, z0 - 0.008, 0.035, wallH, 0.014, od);
    // rear mudguards and tail lamp
    for (const sx of [-1, 1]) { A.box(sx * 0.86, 0.98, 1.7, 0.5, 0.02, 1.15, odD); A.cyl(sx * 0.95, 0.86, z1 - 0.02, 0.035, 0.03, 6, MAT.rust); }
    A.box(0, 0.7, z1 + 0.02, 1.9, 0.12, 0.05, od);                // rear bumper bar
  }

  const out = {};
  if (kind === 'operating') {
    // two windows a side with top-hinged blackout shutters propped open
    for (const sx of [-1, 1]) for (const z of [0.85, 2.25]) {
      A.box(sx * (hw + 0.002), yF + 1.32, z, 0.012, 0.42, 0.62, MAT.glass);
      if (lod === 0) {
        for (const dz of [-0.33, 0.33]) A.box(sx * (hw + 0.012), yF + 1.32, z + dz, 0.02, 0.48, 0.04, od);
        for (const dy of [-0.23, 0.23]) A.box(sx * (hw + 0.012), yF + 1.32 + dy, z, 0.02, 0.04, 0.7, od);
        // shutter, hinged at the top, held open about 55 degrees
        A.push(M4.t(sx * (hw + 0.03), yF + 1.56, z).multiply(M4.rz(sx * 55)));
        A.box(sx * 0.0, -0.24, 0, 0.018, 0.48, 0.68, odD);
        A.pop();
        A.rod([sx * (hw + 0.02), yF + 1.12, z + 0.3], [sx * (hw + 0.36), yF + 1.30, z + 0.3], 0.006, 3, MAT.steel);
      }
    }
    // rear door, opened right back against the body side; steps down to the ground
    A.push(M4.t(doorW / 2, 0, z1).multiply(M4.ry(112)));
    A.box(-doorW / 2, yF + doorH / 2, 0.02, doorW, doorH, 0.04, od);
    if (lod === 0) {
      A.box(-doorW / 2, yF + doorH * 0.72, 0.045, 0.34, 0.3, 0.012, MAT.glass);
      A.box(-doorW + 0.08, yF + 0.9, -0.01, 0.03, 0.12, 0.05, MAT.steel);
      A.box(-doorW / 2, yF + 0.5, 0.045, doorW - 0.12, 0.02, 0.012, odD);
    }
    A.pop();
    if (lod === 0) {
      // door frame
      for (const sx of [-1, 1]) A.box(sx * (doorW / 2 + 0.02), yF + doorH / 2, z1 + 0.006, 0.04, doorH, 0.02, odD);
      A.box(0, yF + doorH + 0.02, z1 + 0.006, doorW + 0.08, 0.04, 0.02, odD);
      // three-tread steps hooked on the sill
      const sw = 0.72;
      for (const sx of [-1, 1]) A.bar([sx * sw / 2, yF - 0.02, z1 + 0.02], [sx * sw / 2, 0.03, z1 + 0.72], 0.035, 0.09, MAT.wood);
      for (let k = 1; k <= 3; k++) { const f = k / 4; A.box(0, yF - 0.02 - f * (yF - 0.05), z1 + 0.02 + f * 0.70, sw, 0.035, 0.2, MAT.wood); }
    }
    // roof ventilators and the lead-through for the transmission line
    for (const z of [0.7, 2.4]) A.lathe([[0.001, 0.2], [0.17, 0.16], [0.19, 0.12], [0.09, 0.11], [0.09, 0.0]], lod === 0 ? 12 : 6, od, M4.t(0, yT + 0.11, z));
    A.cyl(-0.8, yT + 0.03, 0.2, 0.05, 0.28, 8, MAT.ceramic); A.cyl(-0.62, yT + 0.03, 0.2, 0.05, 0.28, 8, MAT.ceramic);
    out.feed = [-0.71, yT + 0.31, 0.2];
    // cable entry box low on the left side
    A.box(-(hw + 0.05), yF + 0.3, 2.7, 0.1, 0.34, 0.5, odD);
    out.power = [-(hw + 0.1), yF + 0.2, 2.7];

    if (lod === 0) {
      // ---- interior, seen through the open door -------------------------------------------
      const I = MAT.interior;
      A.inside = 1;
      A.box(0, yF + 0.012, zc, hw * 2 - 0.1, 0.02, L - 0.1, MAT.woodDark);                                     // duckboard floor
      for (const sx of [-1, 1]) A.box(sx * (hw - th - 0.006), yF + wallH / 2, zc, 0.01, wallH - 0.04, L - 0.1, I);
      A.box(0, yF + wallH / 2, z0 + th + 0.006, hw * 2 - 0.1, wallH - 0.04, 0.01, I);
      A.box(0, yT - 0.012, zc, hw * 2 - 0.1, 0.01, L - 0.1, I);
      // left side: transmitter cabinet (front), receiver and oscilloscope rack facing the operator
      A.box(-0.72, yF + 0.82, 0.55, 0.62, 1.6, 1.1, MAT.black);                                              // transmitter BC-402 cabinet
      for (let k = 0; k < 3; k++) A.cyl(-0.40, yF + 0.55 + k * 0.4, 0.3, 0.05, 0.012, 10, MAT.dial).rod([-0.41, yF + 0.58 + k * 0.4, 0.75], [-0.38, yF + 0.58 + k * 0.4, 0.75], 0.03, 8, MAT.steel, true);
      A.box(-0.78, yF + 0.45, 1.85, 0.5, 0.9, 1.2, MAT.black);                                               // receiver bench
      A.box(-0.78, yF + 1.14, 1.85, 0.5, 0.42, 0.62, MAT.black);                                             // oscilloscope BC-403
      out.scope = [-0.525, yF + 1.16, 1.85];
      A.emit(new THREE.CircleGeometry(0.0635, 20).deleteAttribute('uv'), M4.t(-0.527, yF + 1.16, 1.85).multiply(M4.ry(90)), MAT.scope);   // the 5-inch tube
      A.emit(new THREE.RingGeometry(0.0635, 0.082, 20).deleteAttribute('uv'), M4.t(-0.526, yF + 1.16, 1.85).multiply(M4.ry(90)), MAT.steel);
      A.cyl(-0.50, yF + 0.98, 2.02, 0.05, 0.02, 12, MAT.steel);                                              // range handwheel
      A.emit(new THREE.TorusGeometry(0.07, 0.01, 5, 16).deleteAttribute('uv'), M4.t(-0.5, yF + 0.98, 1.66).multiply(M4.ry(90)), MAT.steel);
      A.box(-0.53, yF + 1.0, 1.85, 0.012, 0.05, 0.12, MAT.dial);                                             // range dial window
      for (const z of [1.45, 2.25]) A.box(-0.53, yF + 0.7, z, 0.012, 0.09, 0.09, MAT.dial);                  // meters
      // operator's stool
      A.cyl(-0.12, yF, 1.85, 0.16, 0.5, 10, MAT.steel, 0.02); A.cyl(-0.12, yF + 0.5, 1.85, 0.17, 0.05, 12, MAT.canvasDark);
      out.operatorSeat = [-0.12, yF + 0.55, 1.85];
      // right side: plotting table with the map overlay and range arm, field telephone, desk lamp
      A.box(0.74, yF + 0.78, 1.5, 0.66, 0.04, 1.5, MAT.wood);
      for (const z of [0.82, 2.18]) A.box(0.74, yF + 0.39, z, 0.6, 0.78, 0.04, MAT.woodDark);
      A.box(0.74, yF + 0.805, 1.45, 0.56, 0.006, 0.86, MAT.paper);
      A.bar([0.60, yF + 0.815, 1.8], [0.92, yF + 0.815, 1.15], 0.025, 0.006, MAT.steel);                     // range arm
      A.box(0.78, yF + 0.88, 2.08, 0.22, 0.16, 0.10, MAT.woodDark);                                          // EE-8 telephone in its case
      A.rod([0.70, yF + 0.975, 2.08], [0.86, yF + 0.975, 2.08], 0.022, 6, MAT.black, true);
      out.phone = [0.78, yF + 0.9, 2.08];
      A.rod([1.0, yF + 0.8, 0.95], [0.92, yF + 1.2, 1.0], 0.008, 4, MAT.steel);
      A.lathe([[0.001, 0.07], [0.03, 0.065], [0.085, 0.0]], 10, MAT.odDark, M4.t(0.9, yF + 1.19, 1.02).multiply(M4.rz(25)));
      A.sphere(0.895, yF + 1.2, 1.02, 0.028, 8, MAT.lamp);
      out.plotterSeat = [0.25, yF + 0.55, 1.45];
      A.cyl(0.25, yF, 1.45, 0.16, 0.5, 10, MAT.steel, 0.02); A.cyl(0.25, yF + 0.5, 1.45, 0.17, 0.05, 12, MAT.canvasDark);
      // a dome lamp in the roof: the warm light seen through the door before sunrise
      A.cyl(0, yT - 0.06, 1.9, 0.07, 0.04, 10, MAT.lamp);
      // light spill on the interior faces nearest the lamps (cheap fake of the lit room)
      out.lamp = [0, yT - 0.12, 1.9];
      A.inside = 0;
    }
  } else {
    // generator housing: louvred panels both sides, radiator grille at the front left, exhaust stack with rain flap
    for (const sx of [-1, 1]) for (const z of [0.75, 2.35]) {
      if (lod === 0) {
        for (const dz of [-0.56, 0.56]) A.box(sx * (hw + 0.012), yF + 0.86, z + dz, 0.022, 1.06, 0.045, od);
        for (const dy of [-0.52, 0.52]) A.box(sx * (hw + 0.012), yF + 0.86 + dy, z, 0.022, 0.045, 1.16, od);
        for (let k = 0; k < 13; k++) { A.push(M4.t(sx * (hw + 0.016), yF + 0.40 + k * 0.077, z).multiply(M4.rz(sx * 32))); A.box(0, 0, 0, 0.012, 0.085, 1.06, odD); A.pop(); }
        A.box(sx * (hw - 0.01), yF + 0.86, z, 0.01, 1.0, 1.08, MAT.black);
      } else A.box(sx * (hw + 0.006), yF + 0.86, z, 0.02, 1.02, 1.12, odD);
    }
    A.cyl(0.6, yT + 0.05, 0.5, 0.045, 0.75, 8, MAT.rust);
    A.cyl(0.6, yT + 0.45, 0.5, 0.11, 0.3, 10, MAT.rust);                 // muffler
    if (lod === 0) { A.push(M4.t(0.6, yT + 0.81, 0.5).multiply(M4.rx(35))); A.cyl(0, 0, 0.03, 0.055, 0.008, 8, MAT.rust); A.pop(); }
    A.lathe([[0.001, 0.2], [0.17, 0.16], [0.19, 0.12], [0.09, 0.11], [0.09, 0.0]], lod === 0 ? 12 : 6, od, M4.t(-0.3, yT + 0.11, 2.3));
    A.box(-(hw + 0.05), yF + 0.3, 2.9, 0.1, 0.34, 0.5, odD);            // output panel
    out.power = [-(hw + 0.1), yF + 0.2, 2.9];
    if (lod === 0) { A.cyl(0.9, yF + wallH + 0.11, 2.9, 0.035, 0.05, 6, MAT.steel); A.box(hw + 0.02, yF + 0.2, 1.55, 0.04, 0.1, 0.1, MAT.steel); }
  }
  return out;
}

/** K-22 antenna trailer (element frame: long axis Z, drawbar toward -Z; mast axis at the origin).  `jack(x, z)` gives the ground height under an outrigger foot. */
function antennaTrailer(A, lod, jack) {
  const od = MAT.od, odD = MAT.odDark;
  const yD = 1.0, deckT = 0.10, hw = 1.2, z0 = -3.1, z1 = 3.1;
  if (lod === 2) {
    A.box(0, yD, 0, hw * 2, 0.3, z1 - z0, od); A.box(0, 1.5, 0, 1.2, 0.9, 1.2, od);
    for (const sx of [-1, 1]) A.box(sx * 1.0, 0.42, 2.0, 0.45, 0.84, 0.84, MAT.tyre);
    return;
  }
  // deck and frame
  A.box(0, yD, 0, hw * 2, deckT, z1 - z0, od);
  if (lod === 0) for (let k = 0; k < 9; k++) A.box(-hw + 0.14 + k * 0.265, yD + deckT / 2 + 0.004, 0, 0.012, 0.008, z1 - z0 - 0.06, odD);   // plank seams
  for (const sx of [-1, 1]) {
    A.box(sx * 0.55, yD - 0.19, 0, 0.1, 0.28, z1 - z0 - 0.1, odD);
    A.box(sx * (hw - 0.02), yD - 0.05, 0, 0.05, 0.2, z1 - z0, od);
  }
  if (lod === 0) for (let z = z0 + 0.3; z < z1; z += 0.8) A.box(0, yD - 0.14, z, hw * 2 - 0.1, 0.1, 0.07, odD);
  // rear axle with duals; front dolly axle on a fifth-wheel plate, drawbar lowered onto a block
  wheel(A, -0.78, 2.0, lod, -1); wheel(A, 0.78, 2.0, lod, 1);
  A.rod([-1.0, TYRE_R, 2.0], [1.0, TYRE_R, 2.0], 0.06, 6, odD);
  wheel(A, -0.72, -2.25, lod, 0, 0.40, 0.18); wheel(A, 0.72, -2.25, lod, 0, 0.40, 0.18);
  A.rod([-0.8, 0.40, -2.25], [0.8, 0.40, -2.25], 0.05, 6, odD);
  A.cyl(0, 0.62, -2.25, 0.42, 0.06, 14, MAT.steel); A.box(0, 0.74, -2.25, 0.8, 0.18, 0.5, odD);
  if (lod === 0) {
    for (const sx of [-1, 1]) A.bar([sx * 0.45, 0.48, -2.55], [0, 0.38, -4.45], 0.07, 0.09, od);
    A.emit(new THREE.TorusGeometry(0.07, 0.02, 6, 12).deleteAttribute('uv'), M4.t(0, 0.38, -4.55).multiply(M4.rx(90)), MAT.steel);
    A.box(0, 0.14, -4.3, 0.3, 0.28, 0.3, MAT.wood);
    for (const [x, z] of [[-0.78, 2.5], [0.78, 2.5], [-0.78, 1.5], [0.78, 1.5]]) A.box(x - Math.sign(x) * 0.12, 0.09, z, 0.5, 0.18, 0.14, MAT.wood, 0, 0, 0);   // chocks
    for (const sx of [-1, 1]) for (const z of [2.0]) A.box(sx * 0.9, 0.95, z, 0.52, 0.02, 1.1, odD);                                                         // mudguards
  }
  // four swing-out outriggers with screw jacks: the mast must stand truly vertical
  const pads = [];
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const p0 = [sx * (hw - 0.05), yD - 0.06, sz * 2.3], p1 = [sx * (hw + 1.55), yD - 0.06, sz * 3.55];
    A.bar(p0, p1, 0.13, 0.15, od);
    const g = jack(p1[0], p1[2]);
    pads.push([p1[0], g, p1[2]]);
    A.rod([p1[0], g + 0.03, p1[2]], [p1[0], yD + 0.28, p1[2]], 0.03, 6, MAT.steel);
    A.cyl(p1[0], g, p1[2], 0.17, 0.035, 12, MAT.steel);
    if (lod === 0) {
      A.box(p1[0], g - 0.02, p1[2], 0.5, 0.06, 0.5, MAT.wood, 0, 0.6, 0);                 // timber pad under the foot
      A.rod([p1[0] - 0.16, yD + 0.27, p1[2]], [p1[0] + 0.16, yD + 0.27, p1[2]], 0.012, 4, MAT.steel);   // jack handle
      A.box(p1[0], yD - 0.06, p1[2], 0.2, 0.2, 0.2, odD);
      A.rod(p0, [sx * (hw - 0.05), yD - 0.06, sz * 0.6], 0.016, 4, MAT.steel);            // brace back to the frame
    }
  }
  // pedestal: base frame, slewing drum with drive motor and gearbox
  A.box(0, yD + deckT / 2 + 0.11, 0, 1.5, 0.22, 1.5, odD);
  A.cyl(0, yD + deckT / 2 + 0.22, 0, 0.52, PIVOT_HEIGHT - (yD + deckT / 2 + 0.22), lod === 0 ? 20 : 10, od);
  if (lod === 0) {
    A.box(0.95, yD + 0.32, 0.35, 0.5, 0.42, 0.62, od);                                   // drive motor housing
    A.emit(new THREE.CylinderGeometry(0.15, 0.15, 0.5, 12).deleteAttribute('uv'), M4.t(0.95, yD + 0.6, 0.35).multiply(M4.rx(90)), odD);
    A.rod([0.7, yD + 0.45, 0.35], [0.5, yD + 0.6, 0.2], 0.04, 6, MAT.steel);
    // the erecting A-frame and winch, left folded on the deck after the mast was raised
    for (const sx of [-1, 1]) A.bar([sx * 0.7, yD + 0.18, 0.9], [sx * 0.25, yD + 0.22, 2.95], 0.07, 0.07, od);
    A.emit(new THREE.CylinderGeometry(0.16, 0.16, 0.5, 12).deleteAttribute('uv'), M4.t(0, yD + 0.3, 2.6).multiply(M4.rz(90)), MAT.steel);
    for (const sx of [-1, 1]) A.cyl(sx * 0.27, yD + 0.08, 2.6, 0.2, 0.42, 10, odD, 0.2);
    // tool lockers, cable reel
    A.box(-0.8, yD + 0.26, -2.3, 0.6, 0.42, 1.0, od); A.box(0.75, yD + 0.22, -2.4, 0.7, 0.34, 0.7, od);
    A.emit(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14).deleteAttribute('uv'), M4.t(-0.85, yD + 0.42, 1.5).multiply(M4.rz(90)), MAT.wood);
    A.emit(new THREE.CylinderGeometry(0.3, 0.3, 0.06, 14).deleteAttribute('uv'), M4.t(-0.45, yD + 0.42, 1.5).multiply(M4.rz(90)), MAT.wood);
    A.emit(new THREE.CylinderGeometry(0.2, 0.2, 0.36, 12).deleteAttribute('uv'), M4.t(-0.65, yD + 0.42, 1.5).multiply(M4.rz(90)), MAT.rubber);
    // reflectors / tail lamp
    A.cyl(-1.0, yD - 0.1, z1 + 0.005, 0.04, 0.02, 6, MAT.rust);
  }
  return pads;
}

/** Army pyramidal tent M-1934 (16 ft square): element origin at the centre of the floor, door toward -Z. */
function pyramidalTent(A, lod, ground) {
  const cv = MAT.canvas, s = 2.44, eave = 1.05, peak = 3.35, n = lod === 0 ? 6 : 2;
  if (lod === 2) { A.loft([[[-s, 0, -s], [s, 0, -s], [s, 0, s], [-s, 0, s]], [[-s, eave, -s], [s, eave, -s], [s, eave, s], [-s, eave, s]], [[-0.05, peak, -0.05], [0.05, peak, -0.05], [0.05, peak, 0.05], [-0.05, peak, 0.05]]], cv, { closed: true, flat: true }); return; }
  // each side: wall + roof panel, with a little sag between the corners
  const corners = [[-s, -s], [s, -s], [s, s], [-s, s]];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
    const door = k === 0;
    const base = [], eav = [], mid = [], top = [];
    for (let i = 0; i <= n; i++) {
      const u = i / n, x = ax + (bx - ax) * u, z = az + (bz - az) * u, sag = Math.sin(u * Math.PI);
      const inx = (az - bz) / (2 * s), inz = -(ax - bx) / (2 * s);          // inward normal
      base.push([x - inx * 0.04 * sag, 0.0, z - inz * 0.04 * sag]);
      eav.push([x, eave - 0.07 * sag, z]);
      const mx = x * 0.5, mz = z * 0.5;
      mid.push([mx + inx * 0.05 * sag, (eave + peak) / 2 - 0.10 * sag - 0.05, mz + inz * 0.05 * sag]);
      top.push([x * 0.02, peak, z * 0.02]);
    }
    A.loft([eav, mid, top], cv);
    if (!door) A.loft([base, eav], cv);
    else {
      // front wall with the door flaps tied back: two wall pieces and two folded triangles
      const w = 0.62;
      A.poly([[-s, 0, -s], [-w, 0, -s], [-w, eave - 0.03, -s], [-s, eave, -s]], cv);
      A.poly([[w, 0, -s], [s, 0, -s], [s, eave, -s], [w, eave - 0.03, -s]], cv);
      A.poly([[-w, 0, -s - 0.02], [-w - 0.42, 0.25, -s - 0.10], [-w, eave - 0.03, -s - 0.02]], MAT.canvasDark);
      A.poly([[w, 0, -s - 0.02], [w, eave - 0.03, -s - 0.02], [w + 0.42, 0.25, -s - 0.10]], MAT.canvasDark);
    }
  }
  // dark liner just inside the canvas: what one sees through the doorway is shadow, not sunlit cloth
  if (lod === 0) {
    const t = s * 0.93, dk = MAT.canvasDark;
    A.inside = 1;
    A.loft([[[t, 0.02, -t], [t, 0.02, t], [-t, 0.02, t], [-t, 0.02, -t]], [[t, eave - 0.2, -t], [t, eave - 0.2, t], [-t, eave - 0.2, t], [-t, eave - 0.2, -t]], [[0.02, peak - 0.6, -0.02], [0.02, peak - 0.6, 0.02], [-0.02, peak - 0.6, 0.02], [-0.02, peak - 0.6, -0.02]]], dk, { closed: true, flat: true });
    A.inside = 0;
  }
  // stitched hip seams, eave band and the web straps the guys are tied to
  if (lod === 0) for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
    A.bar([ax * 1.004, eave, az * 1.004], [ax * 0.03, peak - 0.03, az * 0.03], 0.055, 0.012, MAT.canvasDark);
    A.bar([ax, eave - 0.035, az], [bx, eave - 0.035, bz], 0.012, 0.07, MAT.canvasDark);
    for (const u of [0.25, 0.5, 0.75]) { const x = ax + (bx - ax) * u, z = az + (bz - az) * u; A.bar([x * 1.003, eave - 0.07 * Math.sin(u * Math.PI), z * 1.003], [x * 0.5, (eave + peak) / 2 - 0.13, z * 0.5], 0.03, 0.006, MAT.canvasDark); }
  }
  // peak cap, centre pole, hood ventilator
  A.cyl(0, peak - 0.02, 0, 0.09, 0.12, 8, MAT.canvasDark);
  A.cyl(0, 0, 0, 0.04, peak, 6, MAT.wood);
  if (lod === 0) {
    // floor tarp just visible in the doorway, two folding cots
    A.inside = 1;
    A.box(0, 0.015, 0, s * 2 - 0.2, 0.01, s * 2 - 0.2, MAT.canvasDark);
    for (const x of [-1.3, 1.3]) { A.box(x, 0.42, 0.4, 0.72, 0.05, 1.95, MAT.canvas); for (const z of [-0.4, 1.2]) for (const sx of [-1, 1]) A.bar([x + sx * 0.3, 0.42, z], [x - sx * 0.3, 0.0, z], 0.03, 0.03, MAT.wood); }
    A.inside = 0;
  }
  // guy ropes and stakes: corners and the middle of each side
  const guys = [];
  for (let k = 0; k < 4; k++) {
    const [ax, az] = corners[k], [bx, bz] = corners[(k + 1) % 4];
    guys.push([ax, az, ax * 1.62, az * 1.62]);
    if (lod === 0) guys.push([(ax + bx) / 2, (az + bz) / 2, ((ax + bx) / 2) * 1.75, ((az + bz) / 2) * 1.75]);
  }
  for (const [x, z, gx, gz] of guys) {
    if (Math.abs(x) < 0.1 && z < 0) continue;                        // no guy across the doorway
    const gy = ground(gx, gz);
    A.rod([x, eave - (Math.abs(x) < 2 && Math.abs(z) < 2 ? 0 : 0.0), z], [gx, gy + 0.12, gz], lod === 0 ? 0.006 : 0.012, 3, MAT.rope);
    if (lod === 0) A.bar([gx, gy - 0.1, gz], [gx + (gx - x) * 0.06, gy + 0.22, gz + (gz - z) * 0.06], 0.035, 0.035, MAT.wood);
  }
}

function drum(A, x, y, z, lod, lying = false, mat = MAT.drum) {
  const seg = lod === 0 ? 16 : 8, r = 0.292, h = 0.88;
  const m = lying ? M4.t(x, y + r, z).multiply(M4.rx(90)).multiply(M4.t(0, -h / 2, 0)) : M4.t(x, y, z);
  A.push(m);
  A.cyl(0, 0, 0, r, h, seg, mat);
  if (lod === 0) { for (const f of [0.0, 0.33, 0.66, 0.985]) A.cyl(0, h * f, 0, r + 0.012, 0.015, seg, mat); A.cyl(0.17, h, 0, 0.03, 0.02, 6, MAT.steel); }
  A.pop();
}

function crate(A, x, y, z, sx, sy, sz, yaw, lod) {
  A.push(M4.at(x, y, z, yaw));
  A.box(0, sy / 2, 0, sx, sy, sz, MAT.wood);
  if (lod === 0) {
    for (const s of [-1, 1]) { A.box(s * (sx / 2 - 0.04), sy / 2, sz / 2 + 0.008, 0.07, sy, 0.016, MAT.woodDark); A.box(s * (sx / 2 - 0.04), sy / 2, -sz / 2 - 0.008, 0.07, sy, 0.016, MAT.woodDark); }
    A.box(0, sy + 0.008, 0, sx + 0.02, 0.016, sz + 0.02, MAT.woodDark);
  }
  A.pop();
}

/** EE-8 field telephone in its leather case with the handset lying on top. */
function fieldTelephone(A, x, y, z, yaw) {
  A.push(M4.at(x, y, z, yaw));
  A.box(0, 0.09, 0, 0.24, 0.18, 0.10, MAT.woodDark);
  A.box(0, 0.185, 0, 0.25, 0.012, 0.11, MAT.rust);
  A.rod([-0.09, 0.215, 0], [0.09, 0.215, 0], 0.016, 6, MAT.black, true);
  A.sphere(-0.10, 0.215, 0, 0.028, 8, MAT.black); A.sphere(0.10, 0.215, 0, 0.028, 8, MAT.black);
  A.rod([0.13, 0.12, 0], [0.17, 0.12, 0], 0.012, 5, MAT.steel, true);      // generator crank
  A.rod([0.17, 0.12, 0], [0.17, 0.16, 0.02], 0.006, 4, MAT.steel);
  A.pop();
}

// =================================================================================================
// The site
// =================================================================================================
/**
 * Layout of the Opana set in SITE-LOCAL coordinates (x right, z back, -Z = layout heading = the seaward side).
 * Only "two trucks and a trailer" on the hilltop is documented; the arrangement is a reconstruction (README).
 */
export const LAYOUT = {
  trailer: { x: 0, z: 0, heading: 78 },            // long axis along the contour, drawbar toward the access track side
  van: { x: -6.0, z: 13.2, heading: 54 },          // K-30 operating van, 13 m inland of the mast, open rear door toward the tent (sa3: was 96,
                                                   // which turned the doorway 42 deg away from the tent and from the film's op_operators camera)
  power: { x: 13.5, z: 19.5, heading: 262 },       // K-31 power truck, kept away from the operators for the noise
  tent: { x: -17.5, z: 21.5, heading: 62 },        // crew tent, door toward the van
  drums: { x: 19.5, z: 24.5 },
  phone: { x: -11.4, z: 15.9 },
  track: { x: -7, z: 34, heading: 205 },           // where the access track leaves the clearing
  clearingRadius: 25,
};

/**
 * Everything static at a station, draped on the ground.
 * @param {object} o
 * @param {object} o.spec      data.scr270
 * @param {number} o.lod       0 hero | 1 mid | 2 far
 * @param {(lx:number, lz:number)=>number} o.ground   ground height at a site-local point, relative to the site origin
 * @param {boolean} o.camp     include tent, telephone, stores (Opana only)
 * @returns {{ geometry: THREE.BufferGeometry, pivot: number[], posts: object, triangles: number, footprints: object[] }}
 */
export function buildSiteStatic({ spec, lod = 0, ground, camp = true }) {
  const A = new Acc();
  const L = LAYOUT;
  const footprints = [];
  // element placement: yaw to the layout heading, sit on the ground, tilt to the slope under the wheelbase
  const placeTilted = (e, halfL, halfW) => {
    const yaw = -e.heading * D2R, c = Math.cos(yaw), s = Math.sin(yaw);
    const toSite = (x, z) => [e.x + c * x + s * z, e.z - s * x + c * z];
    const g = (x, z) => { const p = toSite(x, z); return ground(p[0], p[1]); };
    const hf = (g(-halfW, -halfL) + g(halfW, -halfL)) / 2, hb = (g(-halfW, halfL) + g(halfW, halfL)) / 2;
    const hl = (g(-halfW, -halfL) + g(-halfW, halfL)) / 2, hr = (g(halfW, -halfL) + g(halfW, halfL)) / 2;
    const pitch = Math.atan2(hf - hb, 2 * halfL), roll = Math.atan2(hl - hr, 2 * halfW);
    const m = new THREE.Matrix4().makeTranslation(e.x, (hf + hb + hl + hr) / 4, e.z);
    m.multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(pitch, yaw, -roll, 'YXZ')));
    return { m, toSite, g };
  };
  const placeLevel = (e, y) => new THREE.Matrix4().makeTranslation(e.x, y, e.z).multiply(new THREE.Matrix4().makeRotationY(-e.heading * D2R));
  const fp = (id, e, halfL, halfW) => footprints.push({ id, x: e.x, z: e.z, heading: e.heading || 0, halfL, halfW });

  // ---- antenna trailer: levelled on its jacks ------------------------------------------------
  let pivot;
  {
    const e = L.trailer, yaw = -e.heading * D2R, c = Math.cos(yaw), s = Math.sin(yaw);
    const toSite = (x, z) => [e.x + c * x + s * z, e.z - s * x + c * z];
    const wheels = [[-0.9, 2.0], [0.9, 2.0], [-0.72, -2.25], [0.72, -2.25]].map(([x, z]) => { const p = toSite(x, z); return ground(p[0], p[1]); });
    const y = wheels.reduce((a, b) => a + b, 0) / 4 + 0.015;
    A.place.copy(placeLevel(e, y)); A.cur.identity();
    antennaTrailer(A, lod, (x, z) => { const p = toSite(x, z); return ground(p[0], p[1]) - y; });
    pivot = [e.x, y + PIVOT_HEIGHT, e.z];
    fp('trailer', e, 3.1, 1.2);
  }
  const posts = {};
  const toSiteM = (m, p) => { const v = new THREE.Vector3(p[0], p[1], p[2]).applyMatrix4(m); return [v.x, v.y, v.z]; };

  // ---- K-30 operating van --------------------------------------------------------------------
  let vanM, vanOut;
  {
    const pl = placeTilted(L.van, 1.85, 0.8); vanM = pl.m;
    A.place.copy(vanM); A.cur.identity();
    truckChassis(A, lod);
    vanOut = vanBody(A, lod, 'operating');
    fp('van', L.van, 3.3, 1.15);
  }
  // ---- K-31 power truck ----------------------------------------------------------------------
  let pwrM, pwrOut;
  {
    const pl = placeTilted(L.power, 1.85, 0.8); pwrM = pl.m;
    A.place.copy(pwrM); A.cur.identity();
    truckChassis(A, lod);
    pwrOut = vanBody(A, lod, 'power');
    fp('power', L.power, 3.3, 1.15);
  }

  // everything else is placed directly in site coordinates on the ground
  A.place.identity(); A.cur.identity();
  const gy = (x, z) => ground(x, z);

  if (lod < 2) {
    // ---- cables on the ground: generator -> operating van, van -> antenna (power + control), transmission line overhead ----
    const lay = (pts, r, mat, lift = 0.0) => A.tube(pts.map(([x, z, h]) => [x, gy(x, z) + (h ?? r * 0.9) + lift, z]), r, lod === 0 ? 6 : 4, mat, lod === 0 ? pts.length * 6 : pts.length * 2);
    if (vanOut.power && pwrOut.power) {
      const a = toSiteM(pwrM, pwrOut.power), b = toSiteM(vanM, vanOut.power);
      A.tube([a, [a[0] + 0.3, gy(a[0] + 0.3, a[2] + 0.5) + 0.05, a[2] + 0.5], [(a[0] * 2 + b[0]) / 3 + 1.2, gy((a[0] * 2 + b[0]) / 3 + 1.2, (a[2] * 2 + b[2]) / 3 + 2.0) + 0.03, (a[2] * 2 + b[2]) / 3 + 2.0],
        [(a[0] + b[0] * 2) / 3 - 0.8, gy((a[0] + b[0] * 2) / 3 - 0.8, (a[2] + b[2] * 2) / 3 + 2.4) + 0.03, (a[2] + b[2] * 2) / 3 + 2.4], [b[0] + 0.3, gy(b[0] + 0.3, b[2] + 1.2) + 0.04, b[2] + 1.2], b], 0.028, lod === 0 ? 6 : 4, MAT.rubber, lod === 0 ? 40 : 12);
    }
    // control / drive-motor cable from the van to the trailer
    const vb = toSiteM(vanM, [-1.2, 1.2, 2.2]);
    lay([[vb[0], vb[2], vb[1] - gy(vb[0], vb[2])], [vb[0] - 0.4, vb[2] - 0.6], [-5.5, 7.5], [-2.2, 4.4], [-0.3, 2.6], [0.6, 1.2, 1.0]], 0.02, MAT.rubber);
    // open-wire transmission line: from the lead-through on the van roof over two poles to the mast foot
    if (vanOut.feed) {
      const f = toSiteM(vanM, vanOut.feed);
      const poles = [[-4.6, 8.6], [-2.3, 4.2]];
      const pts = [f];
      for (const [x, z] of poles) {
        const g = gy(x, z);
        A.cyl(x, g, z, lod === 0 ? 0.045 : 0.06, 3.3, 6, MAT.wood);
        A.box(x, g + 3.22, z, 0.5, 0.05, 0.05, MAT.wood, 0, 0.5, 0);
        if (lod === 0) for (const s of [-1, 1]) A.cyl(x + s * 0.2 * Math.cos(0.5), g + 3.25, z - s * 0.2 * Math.sin(0.5), 0.02, 0.08, 6, MAT.ceramic);
        pts.push([x, g + 3.32, z]);
      }
      pts.push([pivot[0] - 0.4, pivot[1] + 0.9, pivot[2] + 0.9]);
      for (const s of [-1, 1]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const p = pts[i], q = pts[i + 1], sagM = [(p[0] + q[0]) / 2 + s * 0.1, (p[1] + q[1]) / 2 - 0.16, (p[2] + q[2]) / 2];
          A.tube([[p[0] + s * 0.1, p[1], p[2]], sagM, [q[0] + s * 0.1, q[1], q[2]]], lod === 0 ? 0.005 : 0.012, 3, MAT.copper, 6);
        }
      }
    }
  }

  if (camp && lod < 2) {
    // ---- crew tent ----------------------------------------------------------------------------
    {
      const e = L.tent, y = gy(e.x, e.z), yaw = -e.heading * D2R, c = Math.cos(yaw), s = Math.sin(yaw);
      A.place.copy(placeLevel(e, y)); A.cur.identity();
      pyramidalTent(A, lod, (x, z) => gy(e.x + c * x + s * z, e.z - s * x + c * z) - y);
      A.place.identity();
      fp('tent', e, 2.44, 2.44);
    }
    // ---- fuel for the PE-74: drums on dunnage by the power truck -----------------------------------
    {
      const e = L.drums, y = gy(e.x, e.z);
      A.place.copy(M4.t(e.x, y, e.z)); A.cur.identity();
      A.box(0, 0.05, 0, 1.9, 0.1, 0.12, MAT.wood); A.box(0, 0.05, 0.6, 1.9, 0.1, 0.12, MAT.wood);
      drum(A, -0.62, 0.1, 0.3, lod); drum(A, 0.02, 0.1, 0.3, lod); drum(A, 0.66, 0.1, 0.3, lod, false, MAT.odDark);
      drum(A, 1.7, 0.0, 0.2, lod, true, MAT.rust);
      if (lod === 0) { A.lathe([[0.001, 0.3], [0.05, 0.28], [0.16, 0.02], [0.16, 0.0]], 10, MAT.steel, M4.t(-0.62, 0.99, 0.3)); A.box(-1.5, 0.17, 0.2, 0.24, 0.34, 0.34, MAT.od); A.rod([-1.5, 0.34, 0.2], [-1.5, 0.4, 0.2], 0.03, 6, MAT.steel, true); }
      A.place.identity();
      fp('drums', { ...e, heading: 0 }, 0.7, 1.4);
    }
    // ---- field telephone on a ration crate outside the van, wire away down the track -------------
    {
      const e = L.phone, y = gy(e.x, e.z);
      crate(A, e.x, y, e.z, 0.62, 0.42, 0.42, 20, lod);
      if (lod === 0) {
        fieldTelephone(A, e.x, y + 0.435, e.z, 20);
        crate(A, e.x + 0.75, gy(e.x + 0.75, e.z + 0.25), e.z + 0.25, 0.4, 0.32, 0.34, -15, lod);     // something to sit on
        // W-110 field wire: from the telephone along the ground to a lance pole, then down the track on poles
        const tr = L.track, th = tr.heading * D2R;
        const wire = [[e.x + 0.1, y + 0.46, e.z], [e.x - 0.2, y + 0.03, e.z + 0.4], [e.x - 0.6, gy(e.x - 0.6, e.z + 4) + 0.02, e.z + 4], [tr.x - 2.6, gy(tr.x - 2.6, tr.z - 6) + 0.02, tr.z - 6]];
        let px = tr.x - 2.6, pz = tr.z - 4;
        for (let k = 0; k < 4; k++) {
          const g = gy(px, pz);
          A.cyl(px, g, pz, 0.03, 3.0, 5, MAT.wood);
          wire.push([px, g + 2.95, pz]);
          px += Math.sin(th) * 22; pz -= Math.cos(th) * 22;
        }
        A.tube(wire, 0.004, 3, MAT.black, 60);
      }
      posts.phone = [e.x, y + 0.6, e.z];
    }
    if (lod === 0) {
      // odds and ends of a two-man watch: water can, wash basin on a stand, a lantern by the tent, spare crates
      const s1 = [-13.2, 19.2];
      A.cyl(s1[0], gy(s1[0], s1[1]), s1[1], 0.15, 0.36, 12, MAT.odDark); A.cyl(s1[0], gy(s1[0], s1[1]) + 0.36, s1[1], 0.05, 0.04, 8, MAT.steel);
      crate(A, -9.2, gy(-9.2, 20.4), 20.4, 0.9, 0.5, 0.55, 35, lod); crate(A, -9.0, gy(-9.0, 20.4) + 0.52, 20.5, 0.6, 0.35, 0.45, 50, lod);
      crate(A, 9.8, gy(9.8, 23.2), 23.2, 0.8, 0.45, 0.5, 80, lod);
      // fire extinguisher by the power truck
      A.cyl(11.2, gy(11.2, 22.3), 22.3, 0.075, 0.5, 10, surf_red()); A.cyl(11.2, gy(11.2, 22.3) + 0.5, 22.3, 0.02, 0.08, 6, MAT.steel);
    }
  }

  // operator posts (site-local): where the two men sit / stand, for the people system
  if (vanOut.operatorSeat) {
    posts.scopeSeat = toSiteM(vanM, vanOut.operatorSeat);
    posts.plotterSeat = toSiteM(vanM, vanOut.plotterSeat);
    // r5: where Lockard STANDS beside the scope after 07:00 - on the van floor in the aisle in front of the plotter's stool
    // (the stool top made him stand 0.55 m up with his head through the roof)
    posts.plotterStand = toSiteM(vanM, [0.22, vanOut.plotterSeat[1] - 0.55, 1.08]);
    posts.scope = toSiteM(vanM, vanOut.scope);
    posts.vanPhone = toSiteM(vanM, vanOut.phone);
    posts.lamp = toSiteM(vanM, vanOut.lamp);
  }
  posts.vanDoor = toSiteM(vanM, [0, 0, 4.4]);
  posts.vanHeading = L.van.heading;

  return { geometry: A.build(), pivot, posts, triangles: A.triangles, footprints };
}
function surf_red() { const c = new THREE.Color(0x6e1f17); return { r: c.r, g: c.g, b: c.b, rough: 0.5, metal: 0.2, emis: 0, dirt: 0.6 }; }

/** Deterministic pseudo-random helper for callers that scatter things around the site. */
export const siteHash = (i, j = 0) => hash3(i, j, 4127);
