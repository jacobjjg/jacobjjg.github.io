#!/usr/bin/env node
// Ground-plan check.   node --import ./tools/node-three.mjs tools/gnd-check.mjs [--svg OUT.svg]
// Builds the 1941 ground plan (src/systems/terrain/layout41.js) on the real terrain from data/installations.json and
// research/geography.json, prints tables and asserts invariants (atlas size, roads on dry land, segment grid overflow).
import fs from 'node:fs';
import path from 'node:path';
import { createNodeApp, ROOT } from './node-env.mjs';
import { buildGround41, buildSegmentGrid, MASK_MPP, ROAD_WIDTH } from '../src/systems/terrain/layout41.js';

const app = await createNodeApp({ requireTerrain: true });
const rd = (f) => JSON.parse(fs.readFileSync(path.join(ROOT, f), 'utf8'));
const ins = rd('data/installations.json'), geoData = rd('research/geography.json');
const t0 = performance.now();
const G = buildGround41({ ins, geoData, height: app.height, toWorld: app.geo.toWorld });
const t1 = performance.now();
const grid = buildSegmentGrid(G.segments);
const t2 = performance.now();
let fail = 0;
const ok = (c, m) => { if (!c) { fail++; console.log('  FAIL  ' + m); } else console.log('  ok    ' + m); };
const pad = (s, n) => String(s).padEnd(n);

console.log(`ground plan built in ${(t1 - t0).toFixed(0)} ms, segment grid in ${(t2 - t1).toFixed(0)} ms`);
console.log('\nPATCHES (mask atlas ' + G.atlas.w + ' x ' + G.atlas.h + ' at ' + MASK_MPP + ' m/px = ' + (G.atlas.w * G.atlas.h * 4 / 1048576).toFixed(1) + ' MB RGBA)');
for (const p of G.patches) console.log(`  ${pad(p.id, 30)} x ${pad(p.x0.toFixed(0), 7)}..${pad(p.x1.toFixed(0), 7)} z ${pad(p.z0.toFixed(0), 7)}..${pad(p.z1.toFixed(0), 7)}  ${p.pw} x ${p.ph} px at ${p.px},${p.py}`);
const by = {};
for (const s of G.shapes) { const k = s.site + ':' + s.ch; by[k] = (by[k] || 0) + 1; }
console.log('\nSHAPES ' + G.shapes.length + '  ' + Object.entries(by).map(([k, v]) => `${k}=${v}`).join(' '));
const sb = {};
for (const s of G.streets) { sb[s.site] = sb[s.site] || { n: 0, len: 0 }; sb[s.site].n++; sb[s.site].len += Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]); }
console.log('\nSTREETS ' + G.streets.length + '  ' + Object.entries(sb).map(([k, v]) => `${k}: ${v.n} (${(v.len / 1000).toFixed(1)} km)`).join('  '));
console.log('\nJOINT HEADINGS ' + G.joints.map((j) => `${j.deg.toFixed(0)}`).join(' '));
console.log('\nROADS');
let wetTotal = 0, ptsTotal = 0;
for (const r of G.roads) {
  let len = 0, wet = 0, maxGrade = 0;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const a = r.pts[i], b = r.pts[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]); len += l;
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
    if (app.height.isWater(mx, mz) || app.height.at(mx, mz) < 0.4) wet++;
    maxGrade = Math.max(maxGrade, Math.abs(app.height.at(b[0], b[1]) - app.height.at(a[0], a[1])) / Math.max(l, 1));
  }
  wetTotal += wet; ptsTotal += r.pts.length - 1;
  console.log(`  ${pad(r.id, 38)} ${pad(r.kind, 17)} ${pad((len / 1000).toFixed(1) + ' km', 9)} ${pad(r.pts.length - 1, 5)} seg  wet ${pad(wet, 4)} moved ${pad(r.moved, 4)} max grade ${(maxGrade * 100).toFixed(0)} %  width ${ROAD_WIDTH[r.k]} m`);
}
console.log(`\nSEGMENT GRID ${grid.gw} x ${grid.gh} cells of ${grid.cell} m, K = ${grid.K}: ${(grid.data.byteLength / 1048576).toFixed(1)} MB, overflow ${grid.overflow}`);
let used = 0; for (let i = 0; i < grid.gw * grid.gh; i++) if (grid.data[i * 4] < 1e8) used++;
console.log(`  cells with a segment: ${used} of ${grid.gw * grid.gh}`);

console.log('\nCHECKS');
ok(G.patches.length >= 5 && G.patches.length <= 8, `patch count ${G.patches.length} within 5..8 (shader loop is 8)`);
ok(G.atlas.w <= 4096 && G.atlas.h <= 4096, `atlas ${G.atlas.w} x ${G.atlas.h} fits 4096`);
ok(G.atlas.w * G.atlas.h * 4 * 1.34 / 1048576 <= 36, `atlas with mips ${(G.atlas.w * G.atlas.h * 4 * 1.34 / 1048576).toFixed(1)} MB <= 36 MB`);
ok(G.roads.length >= 12, `${G.roads.length} road / rail paths from the research`);
ok(wetTotal / Math.max(1, ptsTotal) < 0.04, `road segments in water: ${wetTotal} of ${ptsTotal} (< 4 %)`);
ok(grid.lost < 1500, `segment-grid overflow: ${grid.overflow} pieces, ${grid.lost.toFixed(0)} m of road not drawn (< 1500 m of ${(G.roads.reduce((a, r) => a + r.pts.length, 0))} vertices)`);
ok(G.shapes.some((s) => s.id === 'navy_yard_paving'), 'Navy Yard paving hull present');
ok(G.surfaceAt(166, 3543) === 'concrete', `Hickam apron centre is concrete (${G.surfaceAt(166, 3543)})`);
ok(G.surfaceAt(-136, 267) === 'asphalt', `Ford Island landing mat is asphalt (${G.surfaceAt(-136, 267)})`);
for (const p of G.patches) for (const q of G.patches) if (p !== q) ok(!(p.px < q.px + q.pw && q.px < p.px + p.pw && p.py < q.py + q.ph && q.py < p.py + p.ph), `atlas places ${p.id} / ${q.id} disjoint`);

const svgArg = process.argv.indexOf('--svg');
if (svgArg > 0) {
  // QA plot of one patch (or everything): shapes, streets, roads
  const out = process.argv[svgArg + 1], which = process.argv[svgArg + 2];
  const P = which ? G.patches.find((p) => p.id.includes(which)) : { x0: -41000, z0: -45600, x1: 41000, z1: 20000 };
  const s = Math.min(1600 / (P.x1 - P.x0), 1600 / (P.z1 - P.z0)), X = (x) => ((x - P.x0) * s).toFixed(1), Z = (z) => ((z - P.z0) * s).toFixed(1);
  const col = { R: '#b9b6a8', G: '#55524c', B: '#c9a36b' };
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${((P.x1 - P.x0) * s).toFixed(0)}" height="${((P.z1 - P.z0) * s).toFixed(0)}" style="background:#5d7a4a">`;
  for (const ch of ['B', 'G', 'R']) for (const sh of G.shapes) if (sh.ch === ch) svg += sh.circle ? `<circle cx="${X(sh.circle.x)}" cy="${Z(sh.circle.z)}" r="${(sh.circle.r * s).toFixed(1)}" fill="${col[ch]}"/>` : `<polygon points="${sh.poly.map((p) => X(p[0]) + ',' + Z(p[1])).join(' ')}" fill="${col[ch]}"/>`;
  for (const st of G.streets) svg += `<line x1="${X(st.a[0])}" y1="${Z(st.a[1])}" x2="${X(st.b[0])}" y2="${Z(st.b[1])}" stroke="${col[st.ch]}" stroke-width="${Math.max(1, st.w * s).toFixed(1)}"/>`;
  for (const o of ins.objects) if (['hangar', 'hangar2', 'saw', 'shed', 'block', 'hipblock', 'quad', 'house', 'tent', 'tower'].includes(o.type)) { svg += `<rect x="${-o.W / 2 * s}" y="${-o.L / 2 * s}" width="${o.W * s}" height="${o.L * s}" fill="#7a2f2a" transform="translate(${X(o.x)} ${Z(o.z)}) rotate(${o.h})"/>`; }
  for (const r of G.roads) svg += `<polyline points="${r.pts.map((p) => X(p[0]) + ',' + Z(p[1])).join(' ')}" fill="none" stroke="${r.k === 2 ? '#000' : r.k === 0 ? '#fff' : '#f4c27a'}" stroke-width="${which ? Math.max(1, r.width * s) : 1.5}"/>`;
  svg += '</svg>';
  fs.writeFileSync(out, svg);
  console.log('wrote ' + out);
}
console.log(fail ? `\n${fail} FAILED` : '\nall checks passed');
process.exit(fail ? 1 : 0);
