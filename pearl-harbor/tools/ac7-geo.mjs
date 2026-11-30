import * as THREE from 'three';
import { OrdnanceMesh, SHAPE } from '../src/systems/weapons/draw.js';
const app = { makeUniforms: (x) => x };
const om = new OrdnanceMesh(app, 4);
const g = om.mesh.geometry;
console.log('tris', om.triangles, Object.keys(g.attributes));
const pos = g.getAttribute('position'), sh = g.getAttribute('aShape');
for (const k of ['AP', 'GP', 'BOMB']) { const b = new THREE.Box3(); let n = 0; for (let i = 0; i < pos.count; i++) if (sh.getX(i) === SHAPE[k]) { b.expandByPoint(new THREE.Vector3().fromBufferAttribute(pos, i)); n++; } console.log(k, n / 3, b.min.toArray().map(v=>v.toFixed(2)), b.max.toArray().map(v=>v.toFixed(2))); }
