import * as THREE from 'three';
import { createFilmApp } from '/home/user/jacobjjg.github.io/pearl-harbor/tools/film-env.mjs';
import { T } from '/home/user/jacobjjg.github.io/pearl-harbor/src/core/timeutil.js';
const app = await createFilmApp();
for (const id of ['arizona','vestal','nevada']) { const e = app.registry.get(id); const t=T('08:45:40'); const p=e.getPosition(t,new THREE.Vector3()); const s=e.state(t); console.log(id, p.toArray().map(Math.round), 'hdg', s.heading.toFixed(1), 'sink', s.sink, 'len', e.length, 'beam', e.beam, 'radius', e.radius, 'speed', s.speed); }
