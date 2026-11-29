// pp2: cost of vegetation field.generate per cell (for people's tree avoidance) + how many vignette figures stand in plants
import fs from 'node:fs'; import path from 'node:path';
import { createNodeApp, ROOT, decodePNG } from './node-env.mjs';
import { RECT_ISLAND, RECT_HARBOR, toWorld } from '../src/core/geo.js';
import { createField, CELL, STRIDE, KINDS } from '../src/systems/vegetation/field.js';
const app = await createNodeApp();
const J = (rel) => JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8'));
const cls = (file, rect) => { const p = decodePNG(path.join(ROOT, 'assets/geo', file)); return { data: p.channels === 1 ? p.data : p.data.filter((_, i) => i % p.channels === 0), w: p.w, h: p.h, rect }; };
const ins = J('data/installations.json');
const env = { height: app.height, classRasters: { island: cls('island_class.png', RECT_ISLAND), harbor: cls('harbor_class.png', RECT_HARBOR) }, geography: J('research/geography.json'), installations: ins, radar: J('data/radar.json'), vignettes: J('data/vignettes.json'), ground: J('data/ground.json') };
try { const m = await import('../src/systems/terrain/layout41.js'); env.ground41 = m.buildGround41({ ins, geoData: env.geography, height: app.height, toWorld }); } catch (e) { console.log('no layout41', e.message); }
const field = createField(env);
const v = J('data/vignettes.json');
const ts = [];
for (const g of v.vignettes.filter((q) => q.staged && q.anchor && !(q.frame && q.frame.entity))) {
  const { x, z } = g.anchor; let n = 0; const t0 = performance.now();
  for (let cz = Math.floor((z - 200) / CELL); cz <= Math.floor((z + 200) / CELL); cz++) for (let cx = Math.floor((x - 200) / CELL); cx <= Math.floor((x + 200) / CELL); cx++) for (const tier of [0, 1]) { const t1 = performance.now(); const D = field.generate(cx, cz, tier); ts.push(performance.now() - t1); n += D.length / STRIDE; }
  console.log(g.id.padEnd(44), 'plants within 200 m cells', n, (performance.now() - t0).toFixed(0), 'ms');
}
ts.sort((a, b) => a - b); console.log('generate per cell: median', ts[ts.length >> 1].toFixed(2), 'max', ts[ts.length - 1].toFixed(2), 'ms; n', ts.length);
