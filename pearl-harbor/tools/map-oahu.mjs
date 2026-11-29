#!/usr/bin/env node
// MAP data preparation (the 1941 coast of Oahu): the corrected height field -> data/coast1941.json
//
//   node --import ./tools/node-three.mjs tools/map-oahu.mjs            # write data/coast1941.json
//   node --import ./tools/node-three.mjs tools/map-oahu.mjs --check    # exit 1 when the file is out of date
//   node --import ./tools/node-three.mjs tools/map-oahu.mjs --svg DIR  # also write QA plots (harbor + island outline)
//
// Every coast outline the interface draws comes from here, so it can never disagree with the 3D world: the water mask
// is the one the terrain, the ocean and the ships use (the present-day rasters with assets/geo/harbor1941.json burnt in
// by HeightField.applyCorrections).  Re-run after tools/h41-build.mjs (bake order: h41-build -> ins-check --write ->
// shp-build -> map-oahu).
//
// Output (world metres are x east / z south from Ford Island; rings are closed, delta-encoded [a0, b0, da, db, ...]):
//   { meta,
//     harbor: { rect, step: 8,  tol, q: 2,  rings: [...] }   // Pearl Harbor, traced on the 8 m harbor raster; units of 1/q m
//     island: { rect, step: 40, tol, q: 1,  rings: [...] }   // all of Oahu, traced on a 40 m grid of the composite mask
//     globe:  { q: 100000, land: [[ring], ...] } }           // lon / lat like assets/geo/ne_land.json: Oahu and its larger islets
// `rings` hold every boundary between land and water (coast, islands, enclosed water) plus, in the harbor, the built piers and
// dock walls of harbor1941.json as rings of their own; land rings and water rings wind in opposite senses, so a NON-ZERO fill
// gives the land (overlapping land rings union).  The strategic map (src/systems/map) swaps Natural Earth's present-day Oahu for `globe`; the HUD chart
// (src/systems/ui/minimap.js) fills and strokes `harbor` / `island`.
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { toLatLon, RECT_ISLAND } from '../src/core/geo.js';

const argv = process.argv.slice(2);
const OUT = path.join(ROOT, 'data/coast1941.json');

// ---- marching squares on a binary mask (1 = land), samples at cell centres, border forced to water -----------------------
// Corners of a cell: TL (i, j) bit 8, TR (i+1, j) bit 4, BR (i+1, j+1) bit 2, BL (i, j+1) bit 1.  Edges: 0 top, 1 right, 2 bottom, 3 left.
// Saddles keep the water connected (a channel one cell wide stays open; ships need it more than a pier one cell wide needs land).
const CASES = { 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 5: [[0, 1], [3, 2]], 6: [[0, 2]], 7: [[0, 3]], 8: [[0, 3]], 9: [[0, 2]], 10: [[0, 3], [2, 1]], 11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]] };
const EDGE_MID = [[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]];
const CORNER = [[0, 0, 8], [1, 0, 4], [1, 1, 2], [0, 1, 1]];
// orient every segment so that land lies on the same side (n = (-dy, dx)) - then each edge midpoint has one way in and one way out
const DIRECTED = {};
for (const c of Object.keys(CASES)) {
  DIRECTED[c] = CASES[c].map(([a, b]) => {
    const A = EDGE_MID[a], B = EDGE_MID[b], dx = B[0] - A[0], dy = B[1] - A[1], mx = (A[0] + B[0]) / 2, my = (A[1] + B[1]) / 2;
    // test corner: the one the segment cuts off (adjacent edges share it); top-left for a straight cut
    const SHARED = { '0,1': 1, '1,0': 1, '1,2': 2, '2,1': 2, '2,3': 3, '3,2': 3, '3,0': 0, '0,3': 0 };
    const [cx, cy, best] = CORNER[SHARED[`${a},${b}`] ?? 0];
    const bd = -dy * (cx - mx) + dx * (cy - my);
    const land = (c & best) !== 0;
    return (land && bd > 0) || (!land && bd < 0) ? [a, b] : [b, a];
  });
}

/**
 * f: Float32Array nx * nz, land where f >= 0.5 (a mask softened by blur(), so stair-steps of the source raster come out as
 * straight diagonals).  Vertices sit where f crosses 0.5 along a cell edge.  Returns closed rings as arrays of [gx, gz] in grid
 * units (sample (i, j) sits at (i, j)).
 */
function traceRings(f, nx, nz) {
  const at = (i, j) => (i <= 0 || j <= 0 || i >= nx - 1 || j >= nz - 1 ? 0 : f[j * nx + i]);
  const W = nx + 2;
  const key = (i, j, e) => (e === 0 ? 2 * (j * W + i) : e === 1 ? 2 * (j * W + i + 1) + 1 : e === 2 ? 2 * ((j + 1) * W + i) : 2 * (j * W + i) + 1);   // horizontal edges even, vertical odd
  const next = new Map(), where = new Map();
  const cross = (a, b) => { const t = (0.5 - a) / (b - a); return t < 0.02 ? 0.02 : t > 0.98 ? 0.98 : t; };
  for (let j = -1; j < nz; j++) {
    for (let i = -1; i < nx; i++) {
      const tl = at(i, j), tr = at(i + 1, j), br = at(i + 1, j + 1), bl = at(i, j + 1);
      const c = (tl >= 0.5 ? 8 : 0) | (tr >= 0.5 ? 4 : 0) | (br >= 0.5 ? 2 : 0) | (bl >= 0.5 ? 1 : 0);
      if (c === 0 || c === 15) continue;
      for (const [a, b] of DIRECTED[c]) {
        const ka = key(i + 1, j + 1, a), kb = key(i + 1, j + 1, b);                       // +1: keys must not go negative
        next.set(ka, kb);
        for (const [e, k] of [[a, ka], [b, kb]]) {
          if (where.has(k)) continue;
          where.set(k, e === 0 ? [i + cross(tl, tr), j] : e === 1 ? [i + 1, j + cross(tr, br)] : e === 2 ? [i + cross(bl, br), j + 1] : [i, j + cross(tl, bl)]);
        }
      }
    }
  }
  const rings = [];
  for (const start of next.keys()) {
    if (!next.has(start)) continue;
    const ring = [];
    let k = start;
    while (next.has(k)) { ring.push(where.get(k)); const n = next.get(k); next.delete(k); k = n; }
    if (k !== start) throw new Error('open contour - the border padding failed');
    if (ring.length >= 4) rings.push(ring);
  }
  return rings;
}

/** 3 x 3 box blur of a 0 / 1 mask, `passes` times (a strip two cells wide survives two passes). */
function blur(mask, nx, nz, passes) {
  let a = Float32Array.from(mask), b = new Float32Array(nx * nz);
  for (let p = 0; p < passes; p++) {
    for (let j = 0; j < nz; j++) {
      const j0 = j > 0 ? j - 1 : j, j1 = j < nz - 1 ? j + 1 : j;
      for (let i = 0; i < nx; i++) {
        const i0 = i > 0 ? i - 1 : i, i1 = i < nx - 1 ? i + 1 : i;
        b[j * nx + i] = (a[j0 * nx + i0] + a[j0 * nx + i] + a[j0 * nx + i1] + a[j * nx + i0] + a[j * nx + i] + a[j * nx + i1] + a[j1 * nx + i0] + a[j1 * nx + i] + a[j1 * nx + i1]) / 9;
      }
    }
    [a, b] = [b, a];
  }
  return a;
}

function area(r) { let a = 0; for (let i = 0, n = r.length; i < n; i++) { const p = r[i], q = r[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; }

/** Douglas-Peucker on a closed ring (tolerance in the ring's own units). */
function simplify(ring, tol) {
  const n = ring.length;
  if (n < 8) return ring;
  let far = 0, fd = -1;
  for (let i = 1; i < n; i++) { const d = (ring[i][0] - ring[0][0]) ** 2 + (ring[i][1] - ring[0][1]) ** 2; if (d > fd) { fd = d; far = i; } }
  const keep = new Uint8Array(n + 1);
  const pts = ring.concat([ring[0]]);
  keep[0] = keep[far] = keep[n] = 1;
  const stack = [[0, far], [far, n]];
  const t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b - a < 2) continue;
    const ax = pts[a][0], ay = pts[a][1], bx = pts[b][0] - ax, by = pts[b][1] - ay, L2 = bx * bx + by * by || 1e-12;
    let worst = -1, wd = t2;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax, py = pts[i][1] - ay;
      let u = (px * bx + py * by) / L2; u = u < 0 ? 0 : u > 1 ? 1 : u;
      const d = (px - u * bx) ** 2 + (py - u * by) ** 2;
      if (d > wd) { wd = d; worst = i; }
    }
    if (worst >= 0) { keep[worst] = 1; stack.push([a, worst], [worst, b]); }
  }
  const out = [];
  for (let i = 0; i < n; i++) if (keep[i]) out.push(ring[i]);
  return out;
}

function encode(points, q) {
  const o = [];
  let px = 0, py = 0, first = true;
  for (const [x, y] of points) {
    const qx = Math.round(x * q), qy = Math.round(y * q);
    if (!first && qx === px && qy === py) continue;
    o.push(qx - px, qy - py); px = qx; py = qy; first = false;
  }
  return o;
}

/** Trace a mask sampled on a regular grid of world metres; returns rings in world metres, simplified, small ones dropped. */
function coast(isLand, x0, z0, nx, nz, step, tolM, minAreaM2, passes = 1) {
  const mask = new Uint8Array(nx * nz);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) mask[j * nx + i] = isLand(x0 + (i + 0.5) * step, z0 + (j + 0.5) * step) ? 1 : 0;
  const rings = traceRings(blur(mask, nx, nz, passes), nx, nz);
  const out = [];
  for (const r of rings) {
    const a = area(r) * step * step;
    if (Math.abs(a) < minAreaM2) continue;
    const s = simplify(r, tolM / step).map(([gx, gz]) => [x0 + (gx + 0.5) * step, z0 + (gz + 0.5) * step]);
    if (s.length >= 3) out.push({ pts: s, area: a });
  }
  out.sort((p, q) => Math.abs(q.area) - Math.abs(p.area));
  return out;
}

const app = await createNodeApp({ requireTerrain: true });
if (!app.height.corrections) { console.error('assets/geo/harbor1941.json was not applied - refusing to bake a present-day coast'); process.exit(1); }
const H = app.height, har = H.raster('harbor'), hr = har.rect;

// ---- Pearl Harbor: the harbor raster's own cells ----
const hStep = (hr.x1 - hr.x0) / har.w;
const harborRings = coast((x, z) => !H.isWater(x, z), hr.x0, hr.z0, har.w, har.h, hStep, 2.5, 350, 2);
// Narrow built land (finger piers, dock walls) is thinner than the smoothing keeps: add the correction polygons themselves,
// wound like the traced land rings, so a non-zero fill unions them with the shore they stand on.
const hSign = Math.sign(harborRings[0].area);
for (const l of H.corrections.land || []) {
  const pts = l.polygon.map(([x, z]) => [x, z]);
  if (Math.sign(area(pts)) !== hSign) pts.reverse();
  harborRings.push({ pts, area: area(pts), built: l.id });
}
// ---- Oahu: 40 m grid of the composite mask ----
const R = RECT_ISLAND, iStep = 40, inx = Math.round((R.x1 - R.x0) / iStep), inz = Math.round((R.z1 - R.z0) / iStep);
const islandRings = coast((x, z) => !H.isWater(x, z), R.x0, R.z0, inx, inz, iStep, 45, 12000);
// ---- the globe: Oahu itself and islets of at least 0.15 km2, outer rings only, 120 m ----
const landSign = Math.sign(islandRings[0].area);
const globeRings = coast((x, z) => !H.isWater(x, z), R.x0, R.z0, inx, inz, iStep, 120, 150000).filter((r) => Math.sign(r.area) === landSign);
const GQ = 100000;
const globe = globeRings.map((r) => [encode(r.pts.map(([x, z]) => { const ll = toLatLon(x, z); return [ll.lon, ll.lat]; }), GQ)]);

const count = (rs) => rs.reduce((s, r) => s + r.pts.length, 0);
const doc = {
  meta: {
    generatedBy: 'tools/map-oahu.mjs',
    about: 'The 1941 coast of Oahu and Pearl Harbor for the strategic map and the HUD chart, traced from the corrected height field (present-day rasters + assets/geo/harbor1941.json).',
    corrections: { water: (H.corrections.water || []).map((w) => w.id), land: (H.corrections.land || []).map((l) => l.id) },
    encoding: 'ring = [a0, b0, da, db, ...] integers; harbor / island: world metres x east, z south in units of 1/q m; globe: lon, lat in units of 1/q degree. Rings are closed; land and enclosed-water rings wind in opposite senses: a non-zero fill = land.',
    counts: { harborRings: harborRings.length, harborPoints: count(harborRings), islandRings: islandRings.length, islandPoints: count(islandRings), globePolygons: globe.length, globePoints: count(globeRings) },
  },
  harbor: { rect: [hr.x0, hr.z0, hr.x1, hr.z1], step: hStep, tol: 2.5, q: 2, rings: harborRings.map((r) => encode(r.pts, 2)) },
  island: { rect: [R.x0, R.z0, R.x1, R.z1], step: iStep, tol: 45, q: 1, rings: islandRings.map((r) => encode(r.pts, 1)) },
  globe: { q: GQ, bbox: [-158.35, 21.2, -157.6, 21.76], land: globe },
};
const text = JSON.stringify(doc);
console.log(`harbor: ${harborRings.length} rings, ${count(harborRings)} points (largest ${(Math.abs(harborRings[0].area) / 1e6).toFixed(1)} km2)`);
console.log(`island: ${islandRings.length} rings, ${count(islandRings)} points`);
console.log(`globe : ${globe.length} polygons, ${count(globeRings)} points: ${globeRings.map((r) => (Math.abs(r.area) / 1e6).toFixed(2)).join(', ')} km2`);

if (argv.includes('--svg')) {
  const dir = path.resolve(argv[argv.indexOf('--svg') + 1] || '.');
  fs.mkdirSync(dir, { recursive: true });
  const svg = (rings, box, w, extra = '') => {
    const s = w / (box[2] - box[0]), h = Math.round((box[3] - box[1]) * s);
    const d = rings.map((r) => 'M' + r.pts.map(([x, z]) => `${((x - box[0]) * s).toFixed(1)},${((z - box[1]) * s).toFixed(1)}`).join('L') + 'Z').join('');
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#16222d"/><path d="${d}" fill="#4a4840" fill-rule="nonzero" stroke="#ece6d6" stroke-width="0.7"/>${extra}</svg>`;
  };
  fs.writeFileSync(path.join(dir, 'coast_harbor.svg'), svg(harborRings, [-2600, -2400, 3400, 2400], 1800));
  fs.writeFileSync(path.join(dir, 'coast_island.svg'), svg(islandRings, [R.x0, R.z0, R.x1, R.z1], 1600));
  console.log(`QA plots in ${dir}`);
}

if (argv.includes('--check')) {
  const cur = fs.existsSync(OUT) ? fs.readFileSync(OUT, 'utf8') : '';
  if (cur !== text) { console.error('data/coast1941.json is OUT OF DATE - run tools/map-oahu.mjs'); process.exit(1); }
  console.log('data/coast1941.json is in sync with the height field');
} else {
  fs.writeFileSync(OUT, text);
  console.log(`${path.relative(ROOT, OUT)}: ${(text.length / 1024).toFixed(0)} KB`);
}
