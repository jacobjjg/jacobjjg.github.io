// layout41 - the 1941 ground plan as vectors (renderer-free: runs in node, see tools/gnd-check.mjs).
//
// buildGround41({ ins, geoData, height, toWorld }) turns data/installations.json (aprons, runways, building
// footprints) and research/geography.json (roads, railway, military polygons) into what the terrain shader paints:
//
//   shapes   [{ ch, site, poly | circle }]   filled areas per mask channel:
//              'R' concrete (aprons, hardstands, the paved Navy Yard, ramps, dock copings)
//              'G' asphalt  (runways, base streets)
//              'B' unpaved  (coral / sand strips, tank-farm berm earth, tent camps; coral or red dirt by elevation)
//   streets  [{ a, b, w, ch, site }]         base streets inferred from the building rows (basis: interpolated)
//   patches  [{ id, x0, z0, x1, z1, px, py, pw, ph }]   world rectangles + their place in the mask atlas
//   roads    [{ id, name, kind, k, width, basis, pts: [[x, z]..] }]   cross-country roads and the OR&L railway
//   segments Float32Array (x1, z1, x2, z2, k) per road segment, for the shader's segment grid
//   hulls    [{ site, poly }]                the compact footprint of each base (zone mask: draw 1941 ground here)
//   joints   [{ x, z, r, deg }]              slab-joint direction per base (the main apron / hangar-line heading)
//   surfaceAt(x, z) -> 'concrete' | 'asphalt' | 'unpaved' | 'road' | 'rail' | null     (CPU query for other systems)
import { RECT_ISLAND } from '../../core/geo.js';

const DEG = Math.PI / 180;
const dirOf = (h) => [Math.sin(h * DEG), -Math.cos(h * DEG)];
const rightOf = (h) => [Math.cos(h * DEG), Math.sin(h * DEG)];

/** bases that get a high-resolution mask patch (the towns use the procedural town fabric instead) */
export const PATCH_SITES = ['ford', 'yard', 'subbase', 'hickam', 'wheeler', 'kaneohe', 'ewa', 'bellows', 'haleiwa'];
/** camps on coral / sand: streets and hardstands are unpaved there */
const UNPAVED_SITES = new Set(['ewa', 'bellows', 'haleiwa']);
export const MASK_MPP = 2.5;          // metres per mask texel
export const ATLAS_MAX_W = 4096;
export const ROAD_KINDS = { highway_two_lane: 0, local_road: 1, plantation_road: 1, rail: 2, mountain_road: 3, military_road: 3 };
export const ROAD_WIDTH = [6.7, 5.0, 2.6, 4.2];   // m, by k: highway, plantation / local, railway bed, mountain / military

function rectPoly(o, mL = 0, mW = mL) {
  const [ax, az] = dirOf(o.h || 0), [bx, bz] = rightOf(o.h || 0), l = o.L / 2 + mL, w = o.W / 2 + mW;
  return [[o.x - ax * l - bx * w, o.z - az * l - bz * w], [o.x + ax * l - bx * w, o.z + az * l - bz * w],
    [o.x + ax * l + bx * w, o.z + az * l + bz * w], [o.x - ax * l + bx * w, o.z - az * l + bz * w]];
}
function hull(points) {
  const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  lo.pop(); up.pop();
  return lo.concat(up);
}
const dilated = (pts, m) => { const out = []; for (const [x, z] of pts) out.push([x - m, z - m], [x + m, z - m], [x + m, z + m], [x - m, z + m]); return hull(out); };
function inPoly(x, z, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, zi] = poly[i], [xj, zj] = poly[j];
    if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function segDist(x, z, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 0 ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
}

// ---------------------------------------------------------------------------------------------------------
// painted areas from the installations layout
// ---------------------------------------------------------------------------------------------------------
function shapesOf(ins) {
  const shapes = [], solids = [];
  const hard = (site) => (UNPAVED_SITES.has(site) ? 'B' : 'R');
  for (const o of ins.objects || []) {
    if (!PATCH_SITES.includes(o.site)) continue;
    const add = (ch, poly) => shapes.push({ ch, site: o.site, id: o.id, poly });
    switch (o.type) {
      case 'apron': add(o.surf === 'asphalt' ? 'G' : o.surf === 'concrete' || !o.surf ? 'R' : 'B', rectPoly(o)); break;
      case 'runway': if (o.surf !== 'grass') add(o.surf === 'asphalt' ? 'G' : o.surf === 'concrete' ? 'R' : 'B', rectPoly(o)); break;
      case 'field': break;                                                       // sod: the base turf
      case 'hangar': case 'hangar2': add(hard(o.site), rectPoly(o, 11, 9)); solids.push(o); break;
      case 'saw': case 'shed': add(hard(o.site), rectPoly(o, o.kind === 'building' ? 3.5 : 6.5)); solids.push(o); break;
      case 'block': case 'hipblock': case 'tower': add(hard(o.site), rectPoly(o, o.kind === 'quarters' ? 1.5 : 3)); solids.push(o); break;
      case 'quad': solids.push(o); break;                                        // quadrangle barracks: the court is grass
      case 'house': solids.push(o); break;
      case 'tent': add('B', rectPoly(o, 3.5)); solids.push(o); break;
      case 'tank': shapes.push({ ch: 'B', site: o.site, id: o.id, circle: { x: o.x, z: o.z, r: o.L / 2 + 15 } }); solids.push(o); break;
      case 'ramp': add('R', rectPoly(o, 1.5)); break;
      case 'drydock': add('R', rectPoly(o, 24, 22)); break;
      default: break;                                                            // piers, quays, cranes, flags, vehicles
    }
  }
  // the paved working area of the Navy Yard: everything between the shops, the docks and the repair basin
  const yard = (ins.objects || []).filter((o) => o.site === 'yard' && (o.kind === 'shop' || o.kind === 'drydock' || (o.kind === 'crane' && o.type === 'hammerhead')));
  if (yard.length >= 3) shapes.push({ ch: 'R', site: 'yard', id: 'navy_yard_paving', poly: dilated(yard.flatMap((o) => rectPoly(o, 0)), 26), basis: 'interpolated (hull of the shops and dry docks)' });
  return { shapes, solids };
}

// ---------------------------------------------------------------------------------------------------------
// base streets inferred from the building rows: per site and heading class, streets are laid in the emptiest
// lanes between the rows (and round the block), and only as far as there are buildings beside them
// ---------------------------------------------------------------------------------------------------------
function inferStreets(solids, site) {
  const streets = [], ch = UNPAVED_SITES.has(site) ? 'B' : 'G', w = ch === 'G' ? 6.5 : 5;
  const classes = [];
  for (const o of solids) {
    const h = (((o.h || 0) % 90) + 90) % 90;
    let c = classes.find((k) => { const d = Math.abs(k.deg - h); return Math.min(d, 90 - d) < 14; });
    if (!c) classes.push((c = { deg: h, items: [] }));
    c.items.push(o);
  }
  for (const c of classes) {
    if (c.items.length < 3) continue;
    // the class heading: that of its largest building (so that streets are parallel to the big rows)
    const big = c.items.reduce((a, b) => (a.L * a.W >= b.L * b.W ? a : b));
    const deg = (((big.h || 0) % 180) + 180) % 180, [ax, az] = dirOf(deg), [bx, bz] = rightOf(deg);
    const it = c.items.map((o) => {
      const d = Math.abs((((o.h || 0) - deg) % 180 + 180) % 180), along = d < 45 || d > 135;
      const L = o.type === 'tank' ? o.L : o.L, W = o.type === 'tank' ? o.L : o.W;
      return { u: o.x * ax + o.z * az, v: o.x * bx + o.z * bz, eu: (along ? L : W) / 2, ev: (along ? W : L) / 2 };
    });
    for (let fam = 0; fam < 2; fam++) {
      // fam 0: streets of constant v running along u;  fam 1: constant u running along v
      const P = it.map((o) => (fam === 0 ? { p: o.v, q: o.u, ep: o.ev, eq: o.eu } : { p: o.u, q: o.v, ep: o.eu, eq: o.ev }));
      let lo = Infinity, hi = -Infinity;
      for (const o of P) { lo = Math.min(lo, o.p - o.ep); hi = Math.max(hi, o.p + o.ep); }
      const p0 = lo - 30, n = Math.ceil((hi - lo + 60) / 2) + 1, occ = new Float32Array(n);
      for (const o of P) {
        const i0 = Math.max(0, Math.floor((o.p - o.ep - w / 2 - 2 - p0) / 2)), i1 = Math.min(n - 1, Math.ceil((o.p + o.ep + w / 2 + 2 - p0) / 2));
        for (let i = i0; i <= i1; i++) occ[i] += o.eq * 2;
      }
      const SMIN = 56, SMAX = 150, picks = [];
      let last = lo - 11 - SMIN;                                   // first street: just outside the first row
      for (let guard = 0; guard < 200; guard++) {
        const a = Math.max(0, Math.round((last + SMIN - p0) / 2)), b = Math.min(n - 1, Math.round((last + SMAX - p0) / 2));
        if (a >= n || last + SMIN > hi + 14) break;
        // the middle of the first run of (near) empty lane, else the least occupied lane of the window
        let best = -1, bestOcc = Infinity, runStart = -1, pick = -1;
        for (let i = a; i <= b; i++) {
          if (occ[i] < bestOcc) { bestOcc = occ[i]; best = i; }
          if (occ[i] < 1) { if (runStart < 0) runStart = i; } else if (runStart >= 0) { pick = (runStart + i - 1) >> 1; break; }
        }
        if (pick < 0 && runStart >= 0) pick = Math.min(runStart + 6, b);
        if (pick < 0) pick = best;
        const pv = p0 + pick * 2;
        picks.push(pv); last = pv;
      }
      for (const pv of picks) {
        const near = P.filter((o) => Math.abs(o.p - pv) < o.ep + 75).map((o) => [o.q - o.eq - 32, o.q + o.eq + 32]).sort((s, t) => s[0] - t[0]);
        let cur = null;
        const flush = () => {
          if (cur && cur[1] - cur[0] >= 70) {
            const A = fam === 0 ? [ax * cur[0] + bx * pv, az * cur[0] + bz * pv] : [ax * pv + bx * cur[0], az * pv + bz * cur[0]];
            const B = fam === 0 ? [ax * cur[1] + bx * pv, az * cur[1] + bz * pv] : [ax * pv + bx * cur[1], az * pv + bz * cur[1]];
            streets.push({ a: A, b: B, w, ch, site, basis: 'interpolated (street grid inferred from the building rows)' });
          }
        };
        for (const s of near) { if (cur && s[0] <= cur[1] + 110) cur[1] = Math.max(cur[1], s[1]); else { flush(); cur = s.slice(); } }
        flush();
      }
    }
  }
  return streets;
}

// ---------------------------------------------------------------------------------------------------------
// cross-country roads and the railway (research/geography.json paths; smoothed, kept on dry land, resampled)
// ---------------------------------------------------------------------------------------------------------
function chaikin(pts, n) {
  for (let k = 0; k < n; k++) {
    const out = [pts[0]];
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i], b = pts[i + 1];
      out.push([a[0] * 0.75 + b[0] * 0.25, a[1] * 0.75 + b[1] * 0.25], [a[0] * 0.25 + b[0] * 0.75, a[1] * 0.25 + b[1] * 0.75]);
    }
    out.push(pts[pts.length - 1]);
    pts = out;
  }
  return pts;
}
function resample(pts, step) {
  const out = [pts[0]];
  let need = step;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1], len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    let s = 0;
    while (len - s >= need) { s += need; out.push([a[0] + (b[0] - a[0]) * s / len, a[1] + (b[1] - a[1]) * s / len]); need = step; }
    need -= len - s;
  }
  const e = pts[pts.length - 1], l = out[out.length - 1];
  if (Math.hypot(e[0] - l[0], e[1] - l[1]) > step * 0.35) out.push(e);
  return out;
}
/** Douglas-Peucker: straight stretches become one long segment (fewer segments per grid cell) */
function simplify(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [i0, i1] = stack.pop();
    let worst = -1, wd = tol;
    for (let i = i0 + 1; i < i1; i++) { const d = segDist(pts[i][0], pts[i][1], pts[i0], pts[i1]); if (d > wd) { wd = d; worst = i; } }
    if (worst > 0) { keep[worst] = 1; stack.push([i0, worst], [worst, i1]); }
  }
  return pts.filter((_, i) => keep[i]);
}
function roadsOf(geoData, height, toWorld) {
  const roads = [];
  const dry = (x, z) => !height.isWater(x, z) && height.at(x, z) >= 1.2;
  for (const r of geoData.roads || []) {
    if (!r.path || r.path.length < 2) continue;
    const k = ROAD_KINDS[r.kind] ?? 1;
    let pts = r.path.map(([lat, lon]) => { const w = toWorld(lat, lon); return [w.x, w.z]; });
    pts = resample(chaikin(pts, 2), 90);
    // keep it on dry land: a point in the water moves to the nearest dry ground within 480 m
    let moved = 0, wet = 0;
    pts = pts.map(([x, z]) => {
      if (dry(x, z)) return [x, z];
      for (let rad = 30; rad <= 480; rad += 30) for (let a = 0; a < 16; a++) {
        const px = x + Math.cos(a * Math.PI / 8) * rad, pz = z + Math.sin(a * Math.PI / 8) * rad;
        if (dry(px, pz)) { moved++; return [px, pz]; }
      }
      wet++; return [x, z];
    });
    pts = simplify(resample(chaikin(pts, 2), 70), 1.5);        // no piece shorter than 70 m: few segments per grid cell
    roads.push({ id: r.id, name: r.name, kind: r.kind, k, width: ROAD_WIDTH[k], confidence: r.confidence || 'low',
      basis: `research/geography.json roads (${r.confidence || 'low'} confidence); smoothed${moved ? `, ${moved} points moved onto dry land` : ''}`, moved, wet, pts });
  }
  return roads;
}

// ---------------------------------------------------------------------------------------------------------
export function buildGround41({ ins, geoData, height, toWorld }) {
  const { shapes, solids } = shapesOf(ins || { objects: [] });
  const streets = [];
  for (const site of PATCH_SITES) streets.push(...inferStreets(solids.filter((o) => o.site === site), site));

  // per-site bounds -> merged patches -> atlas places
  const boxes = [];
  for (const site of PATCH_SITES) {
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    const grow = (x, z, m = 0) => { x0 = Math.min(x0, x - m); x1 = Math.max(x1, x + m); z0 = Math.min(z0, z - m); z1 = Math.max(z1, z + m); };
    for (const s of shapes) if (s.site === site) { if (s.circle) grow(s.circle.x, s.circle.z, s.circle.r); else for (const p of s.poly) grow(p[0], p[1]); }
    for (const s of streets) if (s.site === site) { grow(s.a[0], s.a[1], s.w); grow(s.b[0], s.b[1], s.w); }
    if (x0 < x1) boxes.push({ id: site, x0: x0 - 30, z0: z0 - 30, x1: x1 + 30, z1: z1 + 30 });
  }
  for (let merged = true; merged;) {
    merged = false;
    for (let i = 0; i < boxes.length && !merged; i++) for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i], b = boxes[j];
      if (a.x0 < b.x1 && b.x0 < a.x1 && a.z0 < b.z1 && b.z0 < a.z1) {
        boxes[i] = { id: a.id + '+' + b.id, x0: Math.min(a.x0, b.x0), z0: Math.min(a.z0, b.z0), x1: Math.max(a.x1, b.x1), z1: Math.max(a.z1, b.z1) };
        boxes.splice(j, 1); merged = true; break;
      }
    }
  }
  // shelf packing, tallest first, with a gutter so that mip levels do not bleed between patches
  const GUT = 16;
  const patches = boxes.map((b) => ({ ...b, pw: Math.ceil((b.x1 - b.x0) / MASK_MPP), ph: Math.ceil((b.z1 - b.z0) / MASK_MPP) })).sort((a, b) => b.ph - a.ph);
  let cx = GUT, cy = GUT, rowH = 0, atlasW = 0;
  for (const p of patches) {
    if (cx + p.pw + GUT > ATLAS_MAX_W && cx > GUT) { cx = GUT; cy += rowH + GUT; rowH = 0; }
    p.px = cx; p.py = cy; cx += p.pw + GUT; rowH = Math.max(rowH, p.ph); atlasW = Math.max(atlasW, cx);
  }
  const atlas = { w: Math.max(4, Math.min(ATLAS_MAX_W, Math.ceil(atlasW / 4) * 4)), h: Math.max(4, Math.ceil((cy + rowH + GUT) / 4) * 4), mpp: MASK_MPP, gutter: GUT };   // 4 x 4 when there is no layout

  // base footprints (zone mask) and slab-joint headings
  const hulls = [], joints = [];
  for (const site of PATCH_SITES) {
    const pts = [];
    for (const s of shapes) if (s.site === site) { if (s.circle) pts.push([s.circle.x, s.circle.z]); else pts.push(...s.poly); }
    for (const o of solids) if (o.site === site) pts.push([o.x, o.z]);
    for (const r of (ins && ins.runways) || []) if ((ins.sites || []).some((s) => s.id === site) && siteOfBase(r.base) === site) pts.push([r.x1, r.z1], [r.x2, r.z2]);
    if (pts.length >= 3) hulls.push({ site, poly: dilated(pts, 90) });
    const ap = (ins.objects || []).filter((o) => o.site === site && (o.type === 'apron' || o.kind === 'hangar' || o.kind === 'shop')).sort((a, b) => (b.type === 'apron') - (a.type === 'apron') || b.L * b.W - a.L * a.W)[0];
    const st = (ins.sites || []).find((s) => s.id === site);
    if (ap && st) joints.push({ x: st.x, z: st.z, r: st.radius, deg: ((ap.h % 90) + 90) % 90 });
  }

  const roads = geoData && height ? roadsOf(geoData, height, toWorld) : [];
  let nSeg = 0; for (const r of roads) nSeg += r.pts.length - 1;
  const segments = new Float32Array(nSeg * 5);
  let q = 0;
  for (const r of roads) for (let i = 0; i < r.pts.length - 1; i++) { segments[q++] = r.pts[i][0]; segments[q++] = r.pts[i][1]; segments[q++] = r.pts[i + 1][0]; segments[q++] = r.pts[i + 1][1]; segments[q++] = r.k; }

  const surfaceAt = (x, z) => {
    let best = null;
    for (const s of shapes) {
      const hit = s.circle ? Math.hypot(x - s.circle.x, z - s.circle.z) < s.circle.r : inPoly(x, z, s.poly);
      if (!hit) continue;
      if (s.ch === 'R') return 'concrete';
      best = s.ch === 'G' ? 'asphalt' : best || 'unpaved';
    }
    if (best) return best;
    for (const s of streets) if (segDist(x, z, s.a, s.b) < s.w / 2) return s.ch === 'G' ? 'asphalt' : 'unpaved';
    for (let i = 0; i < segments.length; i += 5) {
      const w = ROAD_WIDTH[segments[i + 4]] / 2;
      if (Math.abs(x - segments[i]) > 80 + w && Math.abs(x - segments[i + 2]) > 80 + w) continue;
      if (segDist(x, z, [segments[i], segments[i + 1]], [segments[i + 2], segments[i + 3]]) < w) return segments[i + 4] === 2 ? 'rail' : 'road';
    }
    return null;
  };
  return { shapes, streets, patches, atlas, hulls, joints, roads, segments, surfaceAt };
}

const BASE_SITE = { ford_island_nas: 'ford', hickam_field: 'hickam', wheeler_field: 'wheeler', kaneohe_nas: 'kaneohe', ewa_mcas: 'ewa', bellows_field: 'bellows', haleiwa_field: 'haleiwa' };
function siteOfBase(base) { return BASE_SITE[base] || base; }

/**
 * The shader's segment grid: cells of `cell` metres over RECT_ISLAND, up to K segments per cell.
 * Returns { data: Float32Array (RGBA: x1 + 200000 * k, z1, x2, z2; x1 = 1e9 when empty), w, h (= gh * K), gw, gh, K, cell, overflow }.
 */
export function buildSegmentGrid(segments, cell = 256, K = 8, margin = 16) {
  const R = RECT_ISLAND, gw = Math.ceil((R.x1 - R.x0) / cell), gh = Math.ceil((R.z1 - R.z0) / cell);
  const data = new Float32Array(gw * gh * K * 4).fill(1e9), score = new Float32Array(gw * gh * K).fill(-1);          // x = 1e9: empty slot
  let overflow = 0, lost = 0;
  for (let s = 0; s < segments.length; s += 5) {
    const x1 = segments[s], z1 = segments[s + 1], x2 = segments[s + 2], z2 = segments[s + 3], k = segments[s + 4];
    const i0 = Math.max(0, Math.floor((Math.min(x1, x2) - margin - R.x0) / cell)), i1 = Math.min(gw - 1, Math.floor((Math.max(x1, x2) + margin - R.x0) / cell));
    const j0 = Math.max(0, Math.floor((Math.min(z1, z2) - margin - R.z0) / cell)), j1 = Math.min(gh - 1, Math.floor((Math.max(z1, z2) + margin - R.z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      // clip the segment against the cell grown by the margin (Liang-Barsky); the clipped length is its priority
      const bx0 = R.x0 + i * cell - margin, bx1 = R.x0 + (i + 1) * cell + margin, bz0 = R.z0 + j * cell - margin, bz1 = R.z0 + (j + 1) * cell + margin;
      let t0 = 0, t1 = 1; const dx = x2 - x1, dz = z2 - z1;
      const clip = (p, q) => { if (p === 0) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
      if (!(clip(-dx, x1 - bx0) && clip(dx, bx1 - x1) && clip(-dz, z1 - bz0) && clip(dz, bz1 - z1)) || t1 <= t0) continue;
      const len = (t1 - t0) * Math.hypot(dx, dz) + 0.001;
      const c = j * gw + i;
      let slot = -1, worst = Infinity;
      for (let n = 0; n < K; n++) { const sc = score[c * K + n]; if (sc < 0) { slot = n; worst = -1; break; } if (sc < worst) { worst = sc; slot = n; } }
      if (worst >= 0) { overflow++; lost += Math.min(worst, len); if (worst >= len) continue; }                // cell full: the shortest piece is dropped
      score[c * K + slot] = len;
      const o = ((slot * gh + j) * gw + i) * 4;
      data[o] = x1 + 200000 * k; data[o + 1] = z1; data[o + 2] = x2; data[o + 3] = z2;
    }
  }
  // slots fill in order and are never emptied, so the filled ones come first (the shader stops at the first empty one)
  return { data, w: gw, h: gh * K, gw, gh, K, cell, overflow, lost };
}
