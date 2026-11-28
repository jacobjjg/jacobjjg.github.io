// Shared fittings for the aircraft types: ordnance, drop tanks, aerials, exhausts, floats, struts and the standard
// marking-slot layouts.  Dimensions of the Japanese ordnance follow research/environment.json (paint.ordnance).
import { PART, VIS, CH } from './planekit.js';
import { MC } from './palette.js';

// ---------------------------------------------------------------------------------------------------------------
// ORDNANCE (model-frame geometry carried on the aircraft; the weapons system owns it after release)
// ---------------------------------------------------------------------------------------------------------------
export const ORD = {
  type91: { len: 5.47, dia: 0.45 },        // Type 91 Mod 2 aerial torpedo
  no80: { len: 2.43, dia: 0.41 },          // Type 99 No. 80 Mk 5 armour-piercing bomb, 800 kg
  no25: { len: 1.8, dia: 0.30 },           // Type 98 / 99 No. 25, 250 kg
  no6: { len: 1.0, dia: 0.20 },            // Type 97 No. 6, 60 kg
  us500: { len: 1.5, dia: 0.36 },          // AN-M64 500 lb
  us100: { len: 0.95, dia: 0.21 },         // AN-M30 100 lb
  dc325: { len: 0.7, dia: 0.46 },          // Mk 17 depth charge
};

/** Type 91 Mod 2 torpedo with its wooden breakaway tail-fin extensions.  c = centre, pitch deg (nose down +). */
export function torpedo91(k, c, pitch = 0, vis = VIS.LOAD_A) {
  const L = ORD.type91.len, r = ORD.type91.dia / 2;
  if (k.far) { k.at({ t: c, rx: -pitch }, () => k.with({ vis, part: PART.ORD }, () => k.tube([0, 0, -L / 2], [0, 0, L / 2], r, r * 0.6, { seg: 3, cap: false }))); return; }
  if (k.mid) { k.at({ t: c, rx: -pitch }, () => k.with({ vis, part: PART.ORD }, () => {
    k.lathe([[-L / 2, 0.001], [-L / 2 + 0.3, r], [-L / 2 + 1.42, r]], { seg: [5, 6, 12], up: 0 });
    k.lathe([[-L / 2 + 1.42, r], [-L / 2 + 4.15, r], [L / 2 - 0.3, r * 0.25]], { seg: [5, 6, 12], up: 1 });
    k.with({ part: PART.ORD2 }, () => { for (let i = 0; i < 2; i++) k.at({ rz: 90 * i }, () => k.plate([[0, -r * 1.75, L / 2 - 0.52], [0, r * 1.75, L / 2 - 0.52], [0, r * 1.75, L / 2 + 0.15], [0, -r * 1.75, L / 2 + 0.15]])); });
  })); return; }
  k.at({ t: c, rx: -pitch }, () => k.with({ vis, part: PART.ORD }, () => {
    const z0 = -L / 2;
    // warhead (lower colour = near-black head), body, tail cone
    k.lathe([[z0, 0.001], [z0 + 0.03, r * 0.42], [z0 + 0.12, r * 0.74], [z0 + 0.3, r * 0.95], [z0 + 0.5, r], [z0 + 1.42, r, 'l']], { seg: [5, 8, 12], up: 0 });
    k.lathe([[z0 + 1.42, r], [z0 + 3.55, r, 'w'], [z0 + 4.15, r], [z0 + 5.0, r * 0.42], [z0 + 5.3, r * 0.2], [z0 + L, r * 0.12]], { seg: [5, 8, 12], up: 1, capB: true });
    if (!k.far) {
      // metal cruciform fins + wooden extension plates (box tail) that shatter on water entry
      for (let i = 0; i < 4; i++) k.at({ rz: 90 * i }, () => {
        k.with({ part: PART.METAL }, () => k.plate([[0, r * 0.5, z0 + 4.55], [0, r * 1.02, z0 + 4.75], [0, r * 1.02, z0 + 5.25], [0, r * 0.2, z0 + 5.25]]));
        k.with({ part: PART.ORD2 }, () => {
          k.plate([[0, r * 0.25, z0 + 4.95], [0, r * 1.75, z0 + 4.95], [0, r * 1.75, z0 + 5.62], [0, r * 0.25, z0 + 5.62]]);
          if (k.hero) k.plate([[-r * 0.9, r * 1.75, z0 + 4.95], [r * 0.9, r * 1.75, z0 + 4.95], [r * 0.9, r * 1.75, z0 + 5.62], [-r * 0.9, r * 1.75, z0 + 5.62]]);
        });
      });
      // anti-roll stabiliser flippers on the body sides
      if (k.hero) for (const s of [-1, 1]) k.with({ part: PART.ORD2 }, () => k.plate([[s * r, 0.02, z0 + 3.3], [s * (r + 0.16), 0.02, z0 + 3.38], [s * (r + 0.16), 0.02, z0 + 3.62], [s * r, 0.02, z0 + 3.7]]));
    }
  }));
}

/** Generic free-fall bomb: ogive nose, cylindrical body, tail cone with four fins (and a ring / box strut on hero). */
export function bomb(k, c, spec, o = {}) {
  const L = spec.len, r = spec.dia / 2, z0 = -L / 2;
  if (k.far) return;
  const nose = o.nose ?? 0.3, tail = o.tail ?? 0.36;
  if (k.mid) { k.at({ t: c, rx: -(o.pitch ?? 0) }, () => k.with({ vis: o.vis ?? VIS.LOAD_A, part: o.part ?? PART.ORD }, () =>
    k.lathe([[z0, 0.001], [z0 + L * nose, r], [z0 + L * (1 - tail), r], [z0 + L, r * 0.3]], { seg: [4, 5, 10], up: 1 }))); return; }
  k.at({ t: c, rx: -(o.pitch ?? 0) }, () => k.with({ vis: o.vis ?? VIS.LOAD_A, part: o.part ?? PART.ORD }, () => {
    const pr = [[z0, 0.001], [z0 + L * nose * 0.12, r * 0.42], [z0 + L * nose * 0.45, r * 0.8], [z0 + L * nose, r], [z0 + L * (1 - tail), r], [z0 + L * 0.93, r * 0.3], [z0 + L, r * 0.16]];
    k.lathe(pr, { seg: [4, 6, 10], up: 1, capB: true });
    if (!k.far) for (let i = 0; i < 4; i++) k.at({ rz: 90 * i + 45 }, () =>
      k.with({ part: PART.METAL }, () => k.plate([[0, r * 0.75, z0 + L * (1 - tail * 0.8)], [0, r * 1.05, z0 + L * (1 - tail * 0.45)], [0, r * 1.05, z0 + L], [0, r * 0.16, z0 + L]])));
  }));
}

/** Streamlined drop tank (A6M2 330 litre centre-line tank and similar). */
export function dropTank(k, c, len, dia, vis = VIS.LOAD_A) {
  const r = dia / 2, z0 = -len / 2;
  if (k.far) return;
  k.at({ t: c }, () => k.with({ vis, part: PART.FUSE }, () => {
    k.lathe([[z0, 0.001], [z0 + len * 0.04, r * 0.4], [z0 + len * 0.14, r * 0.75], [z0 + len * 0.32, r * 0.98], [z0 + len * 0.45, r], [z0 + len * 0.7, r * 0.8], [z0 + len * 0.9, r * 0.38], [z0 + len, 0.001]], { seg: [4, 6, 12], up: 0 });
    if (k.hero) k.with({ part: PART.METAL }, () => k.box([0, r * 0.95, -len * 0.05], [0.05, 0.12, len * 0.3]));
  }));
}

// ---------------------------------------------------------------------------------------------------------------
// FITTINGS
// ---------------------------------------------------------------------------------------------------------------
/**
 * Radial engine: cowling with cooling gills, engine face and propeller.
 * o: { z front lip, y, x, r, len, open, rEnd, gills, cyl, dia, blades, spinner {len, r}, hub, chord, part, dem }
 * Returns three fuselage stations that stand in for the cowling in the far model (prepend them to the body / nacelle).
 */
export function radialEngine(k, o) {
  const x = o.x ?? 0, y = o.y ?? 0, r = o.r, rEnd = o.rEnd ?? r * 0.97, open = o.open ?? r * 0.72;
  if (!k.far) k.at({ t: [x, y, o.z] }, () => k.with({ part: o.part ?? PART.COWL }, () => k.cowl({ r, len: o.len, open, rEnd, gills: o.gills ?? 0, gillOpen: o.gillOpen, cyl: o.cyl ?? 7, dem: o.dem, up: o.up })));
  k.prop({ c: [x, y, o.z - 0.04], dia: o.dia, n: o.blades ?? 3, spinner: o.spinner, hub: o.hub, chord: o.chord });
  return [[o.z, y, open * 1.05, open * 1.05], [o.z + r * 0.32, y, r, r], [o.z + o.len - 0.01, y, rEnd, rEnd]];
}

/**
 * Wing-mounted engine nacelle with a radial engine (both sides: call once per side).
 * o: { x, y, z cowl lip, r, cowlLen, zEnd, yEnd, wEnd, hEnd, dia, blades, gills, hub, chord, cyl, part, dem, mid: [[z, y, w, ht, hb]...] extra stations }
 */
export function nacelle(k, o) {
  const part = o.part ?? PART.FUSE;
  const farSt = radialEngine(k, { x: o.x, y: o.y, z: o.z, r: o.r, len: o.cowlLen, open: o.open, rEnd: o.r * 0.96, gills: o.gills ?? 8, cyl: o.cyl ?? 9, dia: o.dia, blades: o.blades, hub: o.hub ?? 0.16, chord: o.chord, part, dem: o.dem ?? -0.45 });
  const zc = o.z + o.cowlLen;
  const st = [...(k.far ? farSt.map((s) => [s[0], s[1], s[2], s[3]]) : []), [zc - 0.02, o.y, o.r * 0.9, o.r * 0.9], ...(o.mid || []), [o.zEnd, o.yEnd ?? o.y, o.wEnd ?? 0.05, o.hEnd ?? 0.05]];
  k.at({ t: [o.x, 0, 0] }, () => k.with({ part }, () => k.body({ st, seg: [4, 8, 14], max: [2, 5, 14], tol: [0.3, 0.05, 0.01], dem: o.dem ?? -0.45, capA: k.far ? undefined : PART.DARK })));
}

/** Aerial mast with a wire to the fin (hero / mid mast only). */
export function aerial(k, base, top, finTop) {
  if (k.far) return;
  k.with({ part: PART.TRIM }, () => k.tube(base, top, 0.022, 0.012, { seg: 4, squash: 0.5 }));
  if (k.hero && finTop) k.with({ part: PART.DARK, flag: 2 }, () => k.tube(top, finTop, 0.004, 0.004, { seg: 3, cap: false }));
}

/** Pitot tube pointing forward from p. */
export function pitot(k, p, len = 0.45) {
  if (!k.hero) return;
  k.with({ part: PART.METAL }, () => k.tube(p, [p[0], p[1], p[2] - len], 0.012, 0.007, { seg: 4 }));
}

/** Gun barrel protruding forward from p. */
export function gun(k, p, len = 0.4, r = 0.016) {
  k.anchors.guns.push(k.pt([p[0], p[1], p[2] - len]));
  if (k.s.mirror) k.anchors.guns.push(k.pt([-p[0], p[1], p[2] - len]));
  if (!k.hero) return;
  k.with({ part: PART.DARK }, () => k.tube(p, [p[0], p[1], p[2] - len], r, r * 0.9, { seg: 5 }));
}

/** Row of exhaust stubs (inline engines) or a single collector outlet. */
export function exhaustStubs(k, p0, n, pitch, o = {}) {
  k.anchors.exhausts.push(k.pt(p0));
  if (!k.hero) return;
  const r = o.r ?? 0.028, out = o.out ?? 0.07;
  k.with({ part: PART.DARK }, () => {
    for (let i = 0; i < n; i++) k.tube([p0[0], p0[1], p0[2] + i * pitch], [p0[0] + out, p0[1] - 0.01, p0[2] + i * pitch + 0.07], r, r * 0.85, { seg: 5 });
  });
}

/** Strut between two points with a streamlined section. */
export function strut(k, a, b, r = 0.035, part = PART.TRIM) {
  if (k.far && r < 0.05) return;
  k.with({ part }, () => k.tube(a, b, r * 1.6, r * 1.6, { seg: k.pick(3, 4, 6), squash: 0.42, cap: false }));
}

/** Bracing / flying wire (hero only). */
export function wire(k, a, b) { if (k.hero) k.with({ part: PART.METAL, flag: 2 }, () => k.tube(a, b, 0.005, 0.005, { seg: 3, cap: false })); }

/** Arrester hook under the rear fuselage (stowed; swings down on channel HOOK). */
export function hook(k, pivot, tip) {
  const j = k.joint({ pivot, axis: [1, 0, 0], a0: 0, a1: -45, ch: CH.HOOK });
  if (!k.hero) return;
  k.with({ part: PART.METAL, joint: j }, () => {
    k.tube(pivot, tip, 0.016, 0.014, { seg: 4 });
    k.tube(tip, [tip[0], tip[1] - 0.07, tip[2] + 0.06], 0.014, 0.008, { seg: 4 });
  });
}

/**
 * Seaplane float: chined planing bottom with a step, pointed bow, tapered stern.
 * c = [x, yDeck, zBow];  len, w (beam), h (depth).  Returns the profile.
 */
export function float(k, c, len, w, h, o = {}) {
  const step = o.step ?? 0.52;
  if (k.far) return k.at({ t: c }, () => k.with({ part: PART.FLOAT }, () => k.body({ seg: [4, 4, 4], max: [4, 4, 4], dem: o.dem ?? 0.2, up: 0.3,
    st: [[0, -h * 0.25, 0.02, 0.02], [len * 0.28, -h * 0.4, w * 0.5, h * 0.4, h * 0.6], [len * step, -h * 0.4, w * 0.5, h * 0.4, h * 0.6], [len, -h * 0.16, w * 0.04, h * 0.1, h * 0.06]] })));
  return k.at({ t: c }, () => k.with({ part: PART.FLOAT }, () => k.body({
    hull: true, seg: [4, 4, 8], tol: [0.08, 0.03, 0.008], max: [5, 8, 20], dem: o.dem ?? 0.2,
    st: [
      [0, -h * 0.25, 0, 0, { e: 1 }],
      [len * 0.1, -h * 0.3, w * 0.36, h * 0.3, h * 0.5, { ch: 0.2, nt: 2.6 }],
      [len * 0.28, -h * 0.4, w * 0.5, h * 0.4, h * 0.6, { ch: 0.3, nt: 3 }],
      [len * step, -h * 0.4, w * 0.5, h * 0.4, h * 0.6, { ch: 0.32, nt: 3 }],
      [len * step, -h * 0.4, w * 0.48, h * 0.4, h * 0.42, { ch: 0.4, nt: 3 }],
      [len * 0.8, -h * 0.3, w * 0.3, h * 0.3, h * 0.2, { ch: 0.5, nt: 2.5 }],
      [len, -h * 0.16, w * 0.04, h * 0.1, h * 0.06, { ch: 0.5 }],
    ],
  })));
}

// ---------------------------------------------------------------------------------------------------------------
// MARKING SLOT LAYOUTS (see README "Marking slots")
// ---------------------------------------------------------------------------------------------------------------
const SKIN = [PART.FUSE, PART.COWL];
const WINGP = [PART.WING, PART.FABRIC, PART.PERF];

/** Imperial Japanese Navy: hinomaru in six positions, fuselage band(s), tail code, command stripes. */
export function ijnMarks(o) {
  const m = [
    { kind: 'roundel', proj: 'top', side: 'both', parts: WINGP, c: [o.wing[0], o.wing[1]], r: o.wing[2] },
    { kind: 'roundel', proj: 'bottom', side: 'both', parts: WINGP, c: [o.wing[0], o.wingLow ? o.wingLow[1] : o.wing[1]], r: o.wingLow ? o.wingLow[2] : o.wing[2] },
    { kind: 'roundel', proj: 'side', parts: o.fusParts ?? SKIN, c: [o.fus[0], o.fus[1]], r: o.fus[2] },
    { kind: 'text1', proj: 'side', parts: [PART.FIN], c: [o.code[0], o.code[1]], h: o.code[2], n: o.codeN ?? 7 },
    { kind: 'stripes', parts: [PART.FIN], proj: 'side', y: o.code[1] + o.code[2] * 1.05, below: o.code[1] - o.code[2] * 1.05, h: o.code[2] * 0.42, pitch: o.code[2] * 0.8 },
  ];
  if (o.band) m.push({ kind: 'bands', proj: 'side', parts: SKIN, z: o.band[0], w: o.band[1], pitch: o.band[1] * 1.9 });
  return m;
}

/** US Army 1941: star above the left and below the right wing and on the fuselage, "U.S. ARMY" under the wings, fin designator. */
export function usArmyMarks(o) {
  const m = [
    { kind: 'roundel', proj: 'top', side: 'left', parts: WINGP, c: [-o.wing[0], o.wing[1]], r: o.wing[2] },
    { kind: 'roundel', proj: 'bottom', side: 'right', parts: WINGP, c: [o.wing[0], o.wing[1]], r: o.wing[2] },
    { kind: 'roundel', proj: 'side', parts: SKIN, c: [o.fus[0], o.fus[1]], r: o.fus[2], offBit: 17 },
    // read from below with the nose up: "U.S." under the right wing, "ARMY" under the left
    { kind: 'const', text: 'ARMY', proj: 'bottom', side: 'left', parts: WINGP, c: [-o.army[0], o.army[1]], h: o.army[2], color: o.armyColor ?? MC.usBlue },
    { kind: 'const', text: 'U.S.', proj: 'bottom', side: 'right', parts: WINGP, c: [o.army[0] + (o.usShift ?? 0), o.army[1]], h: o.army[2], color: o.armyColor ?? MC.usBlue },
    { kind: 'text1', proj: 'side', parts: [PART.FIN], c: [o.fin[0], o.fin[1] + o.fin[2] * 0.62], h: o.fin[2], n: o.finN ?? 3 },
    { kind: 'text2', proj: 'side', parts: [PART.FIN], c: [o.fin[0], o.fin[1] - o.fin[2] * 0.62], h: o.fin[2], n: 3 },
  ];
  if (o.number) m.push({ kind: 'text1', proj: 'side', parts: SKIN, c: [o.number[0], o.number[1]], h: o.number[2], n: o.finN ?? 3, color: MC.usWhite });
  if (o.rudder) m.push({ kind: 'rudder', proj: 'side', parts: [PART.FIN], zHinge: o.rudder[0], y0: o.rudder[1], zBlue: o.rudder[2], y1: o.rudder[3] });
  return m;
}

/** US Navy / Marines late 1941: star on the fuselage (or bow) and above the left / below the right wing, small squadron code. */
export function usNavyMarks(o) {
  const lw = o.wingLow || o.wing;
  return [
    { kind: 'roundel', proj: 'top', side: 'left', parts: o.biplane ? [PART.WING] : WINGP, c: [-o.wing[0], o.wing[1]], r: o.wing[2] },
    { kind: 'roundel', proj: 'bottom', side: 'right', parts: o.biplane ? [PART.FABRIC] : WINGP, c: [lw[0], lw[1]], r: lw[2] },
    { kind: 'roundel', proj: 'side', parts: o.fusParts ?? SKIN, c: [o.fus[0], o.fus[1]], r: o.fus[2] },
    { kind: 'text1', proj: 'side', parts: o.fusParts ?? SKIN, c: [o.code[0], o.code[1]], h: o.code[2], n: o.codeN ?? 6 },
  ];
}
