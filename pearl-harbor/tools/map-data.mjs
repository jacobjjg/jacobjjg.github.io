#!/usr/bin/env node
// MAP data preparation (vector part): Natural Earth coastlines + country polygons -> assets/geo/ne_land.json
//
//   node tools/map-data.mjs --atlas /path/to/node_modules [--out assets/geo/ne_land.json]
//
// Input: the npm packages `world-atlas` (land-50m.json, land-10m.json, countries-50m.json; Natural Earth, public domain,
// packaged by M. Bostock, ISC) and `topojson-client` found under --atlas.  They are needed ONLY to run this tool;
// nothing of them is used at runtime.  The raster part (sea-floor / land relief) is tools/map-relief.py.
//
// Output format (all coordinates are integers = degrees * q, delta-encoded per ring: [lon0, lat0, dlon, dlat, dlon, dlat ...],
// rings are open (no repeated last point), outer ring first then its holes):
//   { meta, q: 100,
//     land:      [ [ring, hole, ...], ... ]                 // every land polygon that can appear on the Pacific side of the globe
//     countries: { jpn: { name, polys: [ [ring, hole...], ... ] }, ... }   // modern country outlines used to build the 1941 territory mask
//   }
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf(`--${k}`); return i >= 0 ? argv[i + 1] : d; };
const atlasRoot = arg('atlas', process.env.MAP_ATLAS);
if (!atlasRoot) { console.error('usage: node tools/map-data.mjs --atlas <node_modules containing world-atlas and topojson-client>'); process.exit(2); }
const out = path.resolve(ROOT, arg('out', 'assets/geo/ne_land.json'));
const require = createRequire(path.join(path.resolve(atlasRoot), 'x.js'));
const topojson = require('topojson-client');
const load = (f) => JSON.parse(fs.readFileSync(path.join(atlasRoot, 'world-atlas', f), 'utf8'));

const Q = 100;
const polysOf = (geom) => (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []);
const bbox = (poly) => {
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (const [x, y] of poly[0]) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return { x0, x1, y0, y1 };
};
function encRing(ring) {
  const pts = [];
  let px = null, py = null;
  for (const [x, y] of ring) {
    const qx = Math.round(x * Q), qy = Math.round(y * Q);
    if (qx === px && qy === py) continue;
    pts.push([qx, qy]); px = qx; py = qy;
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return null;
  const o = [pts[0][0], pts[0][1]];
  for (let i = 1; i < pts.length; i++) o.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return o;
}
function encPoly(poly) {
  const outer = encRing(poly[0]);
  if (!outer) return null;
  const res = [outer];
  for (let i = 1; i < poly.length; i++) { const h = encRing(poly[i]); if (h) res.push(h); }
  return res;
}
const inside = (b, box) => b.x0 >= box[0] && b.x1 <= box[2] && b.y0 >= box[1] && b.y1 <= box[3];

// ---- land ------------------------------------------------------------------------------------------------
const land50 = load('land-50m.json'), land10 = load('land-10m.json');
const p50 = polysOf(topojson.feature(land50, land50.objects.land).features ? topojson.feature(land50, land50.objects.land).features[0].geometry : topojson.feature(land50, land50.objects.land).geometry);
const p10 = polysOf(topojson.feature(land10, land10.objects.land).features ? topojson.feature(land10, land10.objects.land).features[0].geometry : topojson.feature(land10, land10.objects.land).geometry);

// Boxes [lon0, lat0, lon1, lat1] where the 1:10m coastline replaces the 1:50m one (small islands that matter to the story).
const HI_BOXES = [
  [-161.0, 18.5, -154.5, 22.6],   // main Hawaiian Islands
  [-179.5, 22.6, -161.0, 29.0],   // north-western Hawaiian Islands, Midway
  [145.2, 43.3, 157.2, 50.95],    // Kuril Islands (Etorofu / Hitokappu Bay)
  [166.0, 18.8, 167.2, 19.8],     // Wake
  [144.3, 13.0, 146.2, 20.8],     // Guam and the Marianas
  [-170.5, 16.0, -168.5, 17.5],   // Johnston
];
const inHi = (b) => HI_BOXES.some((bx) => inside(b, bx));
const land = [];
let n50 = 0, n10 = 0, pts = 0;
for (const poly of p50) {
  const b = bbox(poly);
  if (b.y1 < -60) continue;                       // Antarctica
  if (b.x0 > -58 && b.x1 < 58) continue;          // entirely on the Atlantic / Europe / Africa side: never visible
  if (inHi(b)) continue;                          // replaced by 1:10m below
  const e = encPoly(poly);
  if (e) { land.push(e); n50++; pts += e.reduce((s, r) => s + r.length / 2, 0); }
}
for (const poly of p10) {
  const b = bbox(poly);
  if (!inHi(b)) continue;
  const e = encPoly(poly);
  if (e) { land.push(e); n10++; pts += e.reduce((s, r) => s + r.length / 2, 0); }
}

// ---- countries -------------------------------------------------------------------------------------------
const c50 = load('countries-50m.json');
const feats = topojson.feature(c50, c50.objects.countries).features;
const WANT = { jpn: '392', kor: '410', prk: '408', twn: '158', chn: '156', vnm: '704', lao: '418', khm: '116', phl: '608', mys: '458', idn: '360', rus: '643', usa: '840', tha: '764', mng: '496' };
const countries = {};
let cpts = 0;
for (const [key, id] of Object.entries(WANT)) {
  const f = feats.find((x) => String(x.id).padStart(3, '0') === id);
  if (!f) { console.error(`country ${key} (${id}) not found`); process.exit(1); }
  const polys = polysOf(f.geometry).map(encPoly).filter(Boolean);
  countries[key] = { name: f.properties.name, polys };
  cpts += polys.reduce((s, p) => s + p.reduce((t, r) => t + r.length / 2, 0), 0);
}

const doc = {
  meta: {
    about: 'Coastlines and country outlines for the strategic map (src/systems/map). Built by tools/map-data.mjs.',
    source: 'Natural Earth 1:50m land and admin-0 countries (1:10m land for Hawaii, Midway, the Kurils, Wake, the Marianas), public domain, via the npm package world-atlas 2.x',
    note: 'Country outlines are MODERN borders; the 1941 political picture is assembled from them plus hand-drawn regions in data/map.json.',
    encoding: 'ring = [lon0, lat0, dlon, dlat, ...] integers in units of 1/q degree; polygon = [outer, hole, ...]',
  },
  q: Q, land, countries,
};
fs.writeFileSync(out, JSON.stringify(doc));
console.log(`land: ${n50} polygons (1:50m) + ${n10} (1:10m), ${pts} points; countries: ${Object.keys(countries).length}, ${cpts} points`);
console.log(`${path.relative(ROOT, out)}: ${(fs.statSync(out).size / 1024).toFixed(0)} KB`);
