// node --import ./tools/node-three.mjs tools/pf-seacache-check.mjs: SeaState bake cache returns exactly the data of a fresh bake
import { createNodeApp } from './node-env.mjs';
import { SeaState } from '../src/systems/ocean/seastate.js';
const app = await createNodeApp();
const a = new SeaState(app.height), b = new SeaState(app.height);
let t = performance.now(); a.bake(75); const fresh = performance.now() - t;
a.bake(40); t = performance.now(); a.bake(75); const hit = performance.now() - t;
b.bake(75);
const eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]);
console.log('fresh bake ms', fresh.toFixed(1), 'cache hit ms', hit.toFixed(1));
console.log('regional data equal', eq(a.regional.data, b.regional.data), 'harbor data equal', eq(a.harbor.data, b.harbor.data));
console.log('regional tex equal', eq(a.texRegional.image.data, b.texRegional.image.data), 'harbor tex equal', eq(a.texHarbor.image.data, b.texHarbor.image.data));
for (let d = 0; d < 360; d += 45) a.bake(d);
console.log('cache size after 8 more directions', a._cache.size);
