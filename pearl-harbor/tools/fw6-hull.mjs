// fw6: y range and colour statistics of a ship class's hull geometry at LOD 0 below y < -3 (node, no WebGL)
import { Builder, makeHull, ATLAS, resolvePalette, lin } from '../src/systems/ships/kit.js';
import { usBattleshipSpec } from '../src/systems/ships/classes/us_battleships.js';
const id = process.argv[2] || 'oklahoma', lod = +(process.argv[3] || 0);
const spec = usBattleshipSpec(id);
const pal = resolvePalette(spec.palette || 'us_ms1', spec.paint); pal.upperFrom = 30;
for (const k in pal) if (typeof pal[k] === 'number' && k !== 'upperFrom') pal[k] = lin(pal[k]);
const hull = makeHull(spec.hull), b = new Builder(lod); b.atlas = ATLAS; hull.build(b, pal);
const geoms = b.geometries();
for (const name in geoms) {
  const g = geoms[name], p = g.attributes.position.array, c = g.attributes.color ? g.attributes.color.array : null, nr = g.attributes.normal.array;
  let ymin = 1e9, ymax = -1e9, n = 0, cs = [0, 0, 0], ny = 0;
  for (let i = 0; i < p.length / 3; i++) { const y = p[i * 3 + 1]; ymin = Math.min(ymin, y); ymax = Math.max(ymax, y); if (y < -3 && c) { n++; ny += nr[i * 3 + 1]; for (let k = 0; k < 3; k++) cs[k] += c[i * 3 + k]; } }
  console.log(name, 'verts', p.length / 3, 'y', ymin.toFixed(2), ymax.toFixed(2), 'below -3:', n, n ? cs.map((v) => (v / n).toFixed(3)).join(',') : '', 'mean ny', (ny / Math.max(1, n)).toFixed(2), Object.keys(g.attributes).join(' '));
}
