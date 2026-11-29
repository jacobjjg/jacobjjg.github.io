// Ship construction kit - parametric hull.
//
// The hull is a grid: columns run from the stem (t = 0) to the stern (t = 1), rows from the keel up to the deck edge.
// Every row has its own fore and aft end (the stem and stern PROFILES), so clipper / raked / straight / ram bows and
// cruiser / counter / transom sterns are just different profile curves; the half-breadth is
//     x(t, row) = halfBeam * plan(t; fullness of that row) * section(row; t)  (+ blister)
// Rows: superellipse bilge rows (anti-fouling red) -> boot-topping band -> [blister / belt shelf] -> topsides to the sheer.
import { DEG, V, sstep, spline, lin, shade } from './kit_geom.js';

const DEFAULTS = {
  entrance: 0.30, entranceN: 2.1, run: 0.30, runM: 2.0, runK: 1.7,
  deckEntrance: 0.24, deckEntranceN: 2.9, deckRun: 0.20, deckRunM: 2.6, deckRunK: 2.4,
  bilge: 6, bilgeEnds: 1.7, flare: 1.5, tumblehome: 0,
  boot: { lo: -0.45, hi: 0.55 },
  waterway: 0.5, steelFwd: 0,
};

export function makeHull(spec) {
  const h = { ...DEFAULTS, ...spec };
  h.bow = { type: 'straight', overhang: 0.6, forefoot: 4, ram: 0, ...(spec.bow || {}) };
  h.stern = { type: 'cruiser', overhang: 3, cutaway: 14, width: 0.6, ...(spec.stern || {}) };
  h.boot = { ...DEFAULTS.boot, ...(spec.boot || {}) };
  const L = h.length, B = h.beam / 2, d = h.draught;
  const fb = Array.isArray(h.freeboard) ? h.freeboard : [[0, h.freeboard], [1, h.freeboard]];
  const breaks = (h.breaks || (h.break ? [h.break] : [])).slice().sort((a, b) => a.t - b.t);
  const sheer = (t) => { let y = spline(fb, t); for (const k of breaks) if (t > k.t) y -= k.drop; return y; };
  const F0 = sheer(0), Fs = sheer(1);

  // ---- end profiles ----------------------------------------------------------------------
  const bow = h.bow, st = h.stern;
  const zWLb = -L / 2 + Math.max(bow.overhang, bow.type === 'ram' ? bow.ram : 0, 0);
  const stemZ = (y) => {
    y = Math.min(y, F0);
    if (y >= 0) {
      const k = y / F0;
      if (bow.type === 'clipper') return zWLb - bow.overhang * Math.pow(k, 1.7);
      return zWLb - bow.overhang * k;                                  // straight / raked / ram: linear
    }
    const k = Math.min(1, -y / d);
    let z = zWLb + bow.forefoot * Math.pow(k, bow.type === 'raked' ? 1.6 : 2.4);
    if (bow.type === 'ram') z -= bow.ram * Math.sin(Math.PI * Math.min(1, k / 0.7)) * (1 - 0.3 * k);
    if (bow.type === 'clipper') z += 0.6 * Math.sin(Math.PI * k) * 0;
    return z;
  };
  const zWLs = L / 2 - Math.max(st.overhang, 0);
  const sternZ = (y) => {
    y = Math.min(y, Fs);
    if (y >= 0) {
      const k = y / Fs;
      if (st.type === 'transom') return zWLs + st.overhang * k;
      if (st.type === 'counter') return zWLs + st.overhang * Math.pow(k, 0.55);
      return zWLs + st.overhang * Math.sqrt(Math.max(0, 1 - (1 - k) * (1 - k)));   // cruiser: rounded
    }
    const k = Math.min(1, -y / d);
    return zWLs - st.cutaway * Math.pow(k, 1.5);
  };

  // ---- plan form ---------------------------------------------------------------------------
  const planAt = (t, w) => { // w: 0 = waterline (and below), 1 = deck
    const e = h.entrance + (h.deckEntrance - h.entrance) * w, n = h.entranceN + (h.deckEntranceN - h.entranceN) * w;
    const r = h.run + (h.deckRun - h.run) * w, m = h.runM + (h.deckRunM - h.runM) * w, k = h.runK + (h.deckRunK - h.runK) * w;
    let p = 1;
    if (t < e) p = 1 - Math.pow(1 - t / e, n);
    if (t > 1 - r) {
      const u = (t - (1 - r)) / r;
      const q = st.type === 'transom' ? 1 - (1 - st.width * (0.78 + 0.22 * w)) * Math.pow(u, m) : Math.pow(Math.max(0, 1 - Math.pow(u, m)), 1 / k);
      p = Math.min(p, q);
    }
    return p;
  };
  const bulge = h.bulge || h.belt || null;
  const bulgeAt = (t) => (bulge ? bulge.width * sstep(bulge.t0, bulge.t0 + (bulge.fair ?? 0.07), t) * (1 - sstep(bulge.t1 - (bulge.fair ?? 0.07), bulge.t1, t)) : 0);
  const topX = (t, y) => { // half-breadth above the waterline at height y
    const s = sheer(t), w = Math.max(0, Math.min(1, y / s));
    return B * planAt(t, Math.pow(w, h.flare)) - h.tumblehome * w * planAt(t, 0);
  };
  const zOf = (t, y) => { const a = stemZ(y), b = sternZ(y); return a + (b - a) * t; };
  const tOf = (z, y) => { const a = stemZ(y), b = sternZ(y); return Math.max(0, Math.min(1, (z - a) / (b - a))); };

  // ---- row functions: (t) -> [x, y, z] ----------------------------------------------------------
  function rows(NU, NT, shelf) {
    const R = [];
    const bl = h.boot.lo, bh = h.boot.hi;
    for (let k = 0; k < NU; k++) {
      const phi = (Math.PI / 2) * (1 - k / NU);
      R.push({ zone: 0, f: (t) => {
        const pw = planAt(t, 0), p = h.bilgeEnds + (h.bilge - h.bilgeEnds) * Math.pow(pw, 1.5);
        const c = Math.pow(Math.cos(phi), 2 / p), s = Math.pow(Math.sin(phi), 2 / p);
        const y = bl - (d + bl) * s;
        return [(B * pw + bulgeAt(t) * Math.pow(Math.cos(phi), 0.5)) * c + 0, y, zOf(t, y)];
      } });
    }
    const wlx = (t, y) => (y <= 0 ? B * planAt(t, 0) : topX(t, y)) + ((bulge && y <= bulge.top) ? bulgeAt(t) : 0);
    R.push({ zone: 1, f: (t) => [wlx(t, bl), bl, zOf(t, bl)] });        // lower edge of the boot-topping
    R.push({ zone: 1, f: (t) => [wlx(t, bh), bh, zOf(t, bh)] });        // upper edge of the boot-topping
    let yb = bh;
    if (bulge && shelf) {
      yb = Math.max(bulge.top, bh + 0.05);
      R.push({ zone: 2, hard: true, f: (t) => [topX(t, yb) + bulgeAt(t), yb, zOf(t, yb)] });
      R.push({ zone: 2, hard: true, f: (t) => [topX(t, yb) + bulgeAt(t) * 0.12, yb + 0.18 * Math.min(1, bulgeAt(t)), zOf(t, yb)] });
    }
    for (let j = 1; j <= NT; j++) {
      const w = j / NT;
      R.push({ zone: 2, f: (t) => { const y = yb + (sheer(t) - yb) * w; return [topX(t, y), y, zOf(t, y)]; } });
    }
    return R;
  }
  function columns(n, fine = true) {
    const ts = [];
    for (let i = 0; i < n; i++) { const u = i / (n - 1); ts.push(u * 0.4 + 0.6 * (0.5 - 0.5 * Math.cos(Math.PI * u))); }
    for (const k of breaks) { ts.push(k.t - 2e-4, k.t + 2e-4); }
    if (bulge && fine) ts.push(bulge.t0, bulge.t1);
    ts.sort((a, b) => a - b);
    const out = [ts[0]];
    for (let i = 1; i < ts.length; i++) { const dt = ts[i] - out[out.length - 1]; if (dt > 1e-5 && (dt > 0.004 || breaks.some((k) => Math.abs(ts[i] - k.t) < 3e-4 || Math.abs(out[out.length - 1] - k.t) < 3e-4))) out.push(ts[i]); }
    return out;
  }

  const hull = {
    spec: h, length: L, halfBeam: B + (bulge ? bulge.width : 0), draught: d, sheer, stemZ, sternZ, breaks,
    zBow: -L / 2, zStern: L / 2, zOf, tOf,
    /** deck height at the ship's side at model z. */
    deckY(z) { return sheer(tOf(z, Math.min(F0, Fs))); },
    /** t parameter (0 bow .. 1 stern) at deck level for model z. */
    tAt(z) { const t0 = tOf(z, Fs); return tOf(z, sheer(t0)); },
    /** half-breadth of the hull at model z and height y (y >= boot-topping top).  Returns 0 outside the hull. */
    halfBreadth(z, y) { const t = tOf(z, y); if (t <= 0 || t >= 1) return 0; return topX(t, y) + ((bulge && y <= bulge.top) ? bulgeAt(t) : 0); },
    /** half-breadth of the deck edge at model z. */
    deckEdge(z) { const t = this.tAt(z), y = sheer(t); return topX(tOf(z, y), y); },
    /** point + outward unit normal on the starboard hull side at model z, height y. */
    side(z, y) {
      const x = this.halfBreadth(z, y), e = 0.5;
      const dz = [this.halfBreadth(z + e, y) - this.halfBreadth(z - e, y), 0, 2 * e], dy = [this.halfBreadth(z, y + e) - this.halfBreadth(z, y - e), 2 * e, 0];
      let n = V.norm(V.cross(dy, dz)); if (n[0] < 0) n = [-n[0], -n[1], -n[2]];
      return { p: [x, y, z], n };
    },
  };

  /** deck-edge polyline (starboard) between two model z, n samples: [[x, y, z], ...]; inset moves it inboard. */
  hull.edgeLine = (z0, z1, n = 12, inset = 0, lift = 0) => {
    const out = [];
    for (let i = 0; i <= n; i++) { const z = z0 + (z1 - z0) * (i / n); out.push([Math.max(0, hull.deckEdge(z) - inset), hull.deckY(z) + lift, z]); }
    return out;
  };

  // ---- geometry ---------------------------------------------------------------------------------
  /** the hull into Builder b, in steps (a generator: shell, decks, bulkheads, appendages) so that a build can be sliced over frames */
  hull.buildSteps = function* (b, pal) {
    const lod = b.lod;
    // grid density follows the ship's length (a 30 m tug does not need a battleship's 112 columns); full density from 180 m up
    const ks = Math.min(1, L / 180), small = L < 45;
    const NC = lod === 0 ? Math.max(20, Math.round(112 * ks)) : lod === 1 ? Math.max(10, Math.round(30 * ks)) : small ? 7 : 9;
    const NU = lod === 0 ? (small ? 5 : 8) : lod === 1 ? (small ? 3 : 4) : 1, NT = lod === 0 ? (small ? 3 : 5) : lod === 1 ? 2 : 1;
    const R = rows(NU, NT, lod < 2), T = columns(NC, lod < 2), nr = R.length, nc = T.length;
    const P = R.map((row) => T.map((t) => row.f(t)));
    // girth-based v, z-based u
    const G = P.map(() => new Float32Array(nc));
    for (let c = 0; c < nc; c++) { let g = 0; for (let r = 1; r < nr; r++) { g += V.len(V.sub(P[r][c], P[r - 1][c])); G[r][c] = g; } const g0 = G[NU + 1][c]; for (let r = 0; r < nr; r++) G[r][c] -= g0; }
    const colL = (c) => (c > 0 && T[c] - T[c - 1] > 1e-3 ? c - 1 : c), colR = (c) => (c < nc - 1 && T[c + 1] - T[c] > 1e-3 ? c + 1 : c);
    const nrm = (r, c, ra, rb) => {
      let cl = colL(c), cr = colR(c); if (cl === cr) { cl = Math.max(0, c - 1); cr = Math.min(nc - 1, c + 1); }
      const du = V.sub(P[r][cr], P[r][cl]);
      let dv = V.sub(P[rb][c], P[ra][c]);
      for (let k = 0; k < 3 && V.len(dv) < 1e-3; k++) { ra = Math.max(0, ra - 1); rb = Math.min(nr - 1, rb + 1); dv = V.sub(P[rb][c], P[ra][c]); }
      let n = V.cross(dv, du); const l = V.len(n);
      if (l < 1e-9) return [1, 0, 0];
      n = [n[0] / l, n[1] / l, n[2] / l];
      return n;
    };
    const colors = [pal.antifoul, pal.boot, pal.hull];
    const s = b.cur.uvScale;
    b.mat('steel');
    const side = () => {
      for (let r = 0; r < nr - 1; r++) {
        const ra = R[r], rb = R[r + 1];
        // strip colour: red up to the boot-topping lower edge, black across the band, hull paint above
        const zone = r < NU ? 0 : r === NU ? 1 : 2;
        b.color(colors[zone]);
        const hardA = ra.hard || r === 0, hardB = rb.hard;
        const ia = [], ib = [];
        for (let c = 0; c < nc; c++) {
          const na = hardA ? nrm(r, c, r, r + 1) : nrm(r, c, Math.max(0, r - 1), r + 1);
          const nb = hardB ? nrm(r + 1, c, r, r + 1) : nrm(r + 1, c, r, Math.min(nr - 1, r + 2));
          const pa = P[r][c], pb = P[r + 1][c];
          ia.push(b.v(pa[0], pa[1], pa[2], na[0], na[1], na[2], pa[2] * s, G[r][c] * s));
          ib.push(b.v(pb[0], pb[1], pb[2], nb[0], nb[1], nb[2], pb[2] * s, G[r + 1][c] * s));
        }
        for (let c = 0; c < nc - 1; c++) b.quadi(ia[c], ib[c], ib[c + 1], ia[c + 1]);
      }
    };
    b.mirror(side);
    // transom closure
    if (P[nr - 1][nc - 1][0] > 0.05) {
      for (let r = 0; r < nr - 1; r++) {
        const a = P[r][nc - 1], c = P[r + 1][nc - 1];
        b.color(colors[r < NU ? 0 : r === NU ? 1 : 2]);
        b.quad([-a[0], a[1], a[2]], [a[0], a[1], a[2]], [c[0], c[1], c[2]], [-c[0], c[1], c[2]]);
      }
    }

    yield;
    // ---- decks ----
    const top = P[nr - 1];
    const wood = h.deck !== 'steel', ww = lod < 2 ? h.waterway : 0;
    const deckCol = wood ? pal.deckWood : pal.deckSteel;
    for (let c = 0; c < nc - 1; c++) {
      if (T[c + 1] - T[c] < 1e-3) continue;
      const a = top[c], e = top[c + 1];
      const steel = !wood || (T[c + 1] <= h.steelFwd);
      const ia = Math.max(0, a[0] - ww), ie = Math.max(0, e[0] - ww);
      b.mat(steel ? 'steel' : 'deck'); b.color(steel ? pal.deckSteel : deckCol);
      const ds = b.cur.uvScale;
      const q = (x0, x1, x2, x3) => {
        const i0 = b.v(x0, a[1], a[2], 0, 1, 0, x0 * ds, a[2] * ds), i1 = b.v(x1, a[1], a[2], 0, 1, 0, x1 * ds, a[2] * ds);
        const i2 = b.v(x2, e[1], e[2], 0, 1, 0, x2 * ds, e[2] * ds), i3 = b.v(x3, e[1], e[2], 0, 1, 0, x3 * ds, e[2] * ds);
        b.quadi(i0, i3, i2, i1);
      };
      q(-ia, ia, ie, -ie);
      if (ww > 0 && !steel) { b.mat('steel'); b.color(pal.deckSteel); const ds2 = b.cur.uvScale; void ds2; q(ia, a[0], e[0], ie); q(-a[0], -ia, -ie, -e[0]); }
    }
    b.mat('steel');
    yield;
    // forecastle-break bulkheads
    for (const k of breaks) {
      const yHi = sheer(k.t - 1e-3), yLo = sheer(k.t + 1e-3), z = zOf(k.t, yLo), xe = topX(k.t, yLo), xh = topX(k.t, yHi);
      b.color(pal.hull);
      b.quad([-xe, yLo, z], [xe, yLo, z], [xh, yHi, z], [-xh, yHi, z]);
      if (lod === 0) {
        for (const sx of [-0.55, 0.55]) b.decal('door', [sx * xe, yLo + 0.95, z], [0, 0, 1], 0.95, 1.9, { color: pal.hull });
        b.mirror(() => { // inclined ladders from the quarterdeck up to the forecastle deck
          const x = xe * 0.82, run = (yHi - yLo) * 0.75;
          b.mat('steel'); b.color(pal.deckSteel);
          for (let i = 0; i < 9; i++) { const f = (i + 0.5) / 9; b.box(x - 0.4, x + 0.4, yLo + (yHi - yLo) * f - 0.02, yLo + (yHi - yLo) * f + 0.02, z + run * (1 - f) - 0.12, z + run * (1 - f) + 0.12, { skip: '' }); }
          b.fence([[x - 0.42, yLo, z + run], [x - 0.42, yHi, z]], { height: 0.9, snap: false });
          b.fence([[x + 0.42, yLo, z + run], [x + 0.42, yHi, z]], { height: 0.9, snap: false });
        });
      }
    }
    if (lod === 2) return;

    yield;
    // ---- appendages below the waterline ----
    const bk = h.bilgeKeel;
    if (bk) {
      b.color(pal.antifoul);
      b.mirror(() => {
        const row = R[Math.round(NU * 0.45)], n = lod === 0 ? 12 : 5; let prev = null;
        for (let i = 0; i <= n; i++) {
          const t = bk.t0 + (bk.t1 - bk.t0) * (i / n), p = row.f(t), dep = (bk.depth || 0.8) * Math.sin(Math.PI * i / n) ** 0.5;
          const o = [p[0] + dep * 0.7, p[1] - dep * 0.7, p[2]];
          if (prev) { b.quad(prev[0], p, o, prev[1]); b.quad(p, prev[0], prev[1], o); }
          prev = [p, o];
        }
      });
    }
    const ns = h.shafts || 0;
    if (ns) {
      // appendages are sized for a capital ship and scaled down with the hull (sl = 1 from 180 m up): no shaft may be
      // longer than the run of a small hull, no propeller deeper than the draught allows
      const sl = Math.min(1, L / 180), pr = Math.min((h.propDia || 3.6) / 2, d * 0.44), zp = zOf(1, -d) - (st.cutaway ? 0 : 6 * sl) + 3.5 * sl, seg = lod === 0 ? 8 : 5;
      const rs = Math.min(0.3, pr * 0.18);
      const xs = ns === 4 ? [0.2 * B, 0.52 * B] : ns === 2 ? [0.3 * B] : ns === 3 ? [0, 0.42 * B] : [0];
      b.color(pal.antifoul);
      b.mirror((sgn) => {
        xs.forEach((x, k) => {
          if (x === 0 && sgn < 0) return;
          const zProp = zp - k * 5.5 * sl, y = -d + pr + 0.5 * sl + k * 0.4 * sl;
          b.tube([x, y + 1.3 * sl, zProp - (16 + k * 6) * sl], [x, y, zProp], rs, rs, seg);
          b.tube([x, y, zProp - 2.2 * sl], [x * 0.9, y + pr + 2.2 * sl, zProp - 2.8 * sl], rs * 0.55, rs * 0.75, 4);
          b.tube([x, y, zProp - 2.2 * sl], [x + 1.6 * sl, y + pr + 1.8 * sl, zProp - 2.8 * sl], rs * 0.55, rs * 0.75, 4);
          const pc = b.color(pal.bronze || 0x8a6a35);
          b.tube([x, y, zProp - rs], [x, y, zProp + rs * 4.3], rs * 1.5, rs * 0.4, seg, true);
          const nb = h.blades || 3;
          for (let i = 0; i < nb; i++) {
            const a = (i / nb) * 2 * Math.PI, c = Math.cos(a), sn = Math.sin(a);
            const q = pr / 1.85, root = [x + c * 0.4 * q, y + sn * 0.4 * q, zProp + 0.3 * q], tip = [x + c * pr, y + sn * pr, zProp + 0.45 * q];
            const w = pr * 0.42, tx = -sn, ty = c;
            const p0 = [root[0] - tx * 0.25 * q, root[1] - ty * 0.25 * q, root[2] - 0.25 * q], p1 = [root[0] + tx * 0.25 * q, root[1] + ty * 0.25 * q, root[2] + 0.25 * q];
            const m0 = [(root[0] + tip[0]) / 2 - tx * w, (root[1] + tip[1]) / 2 - ty * w, zProp - 0.1 * q], m1 = [(root[0] + tip[0]) / 2 + tx * w, (root[1] + tip[1]) / 2 + ty * w, zProp + 0.7 * q];
            b.quad(p0, p1, m1, m0); b.quad(p1, p0, m0, m1);
            b.triangle(m0, m1, tip); b.triangle(m1, m0, tip);
          }
          b.color(pc);
        });
      });
      // rudder
      const nrud = h.rudders || 1, rz = zp + 4.5 * sl, rh = d * 0.62, rc = (h.rudderChord || 6.5) * sl, rt = 0.3 * Math.max(0.25, sl);
      for (let i = 0; i < nrud; i++) {
        const rx = nrud === 1 ? 0 : (i ? 1 : -1) * 0.3 * B;
        const y0 = -d + 0.2 * sl;
        b.loft([[[rx, y0, rz], [rx + rt, y0, rz + rc * 0.3], [rx, y0, rz + rc], [rx - rt, y0, rz + rc * 0.3]],
          [[rx, y0 + rh, rz], [rx + rt, y0 + rh, rz + rc * 0.3], [rx, y0 + rh, rz + rc * 0.85], [rx - rt, y0 + rh, rz + rc * 0.3]]], { closed: true, flip: true, capStart: true });
      }
    }
  };

  /** the whole hull at once */
  hull.build = (b, pal) => { for (const _ of hull.buildSteps(b, pal)) { /* step */ } };
  /** portholes along the hull side.  rows: [{ y | below (m below the deck edge), z0, z1, spacing, skip: [[z0, z1], ...], lit: 0..1 }] */
  hull.portholes = (b, pal, rowsSpec, seed = 1) => {
    if (b.lod > 1) return;
    const mid = b.lod === 1;           // mid LOD: only the lit ports, drawn larger, so an anchored ship still shows lights from a mile off
    let k = seed * 7919;
    b.mirror((sgn) => {
      for (const r of rowsSpec) {
        const sp = r.spacing || 3.2;
        for (let z = r.z0; z <= r.z1; z += sp) {
          if (r.skip && r.skip.some((q) => z >= q[0] && z <= q[1])) continue;
          const y = r.y != null ? r.y : hull.deckY(z) - r.below;
          if (hull.halfBreadth(z, y) < 1.5) continue;
          const sd = hull.side(z, y);
          k = (Math.imul(k ^ (k >>> 13), 1274126177) + 12345) | 0;
          const lit = ((k >>> 8) & 255) / 255 < (r.lit ?? 0.3) ? (pal.lights ?? 1) : 0;
          if (mid) { if (lit > 0) b.decal('porthole', sd.p, sd.n, 0.8, 0.8, { color: pal.hull, aux: lit, lift: 0.05 }); continue; }
          b.decal('porthole', sd.p, sd.n, 0.52, 0.52, { color: pal.hull, aux: lit, lift: 0.035 });
        }
      }
      void sgn;
    });
  };
  return hull;
}

export { DEG, lin, shade };
