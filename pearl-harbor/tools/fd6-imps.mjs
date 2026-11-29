import * as THREE from 'three';
import { createFilmApp } from '/home/user/jacobjjg.github.io/pearl-harbor/tools/film-env.mjs';
import { T, fmtClock } from '/home/user/jacobjjg.github.io/pearl-harbor/src/core/timeutil.js';
const app = await createFilmApp(); const P = app.plan;
const [a, b, pat] = process.argv.slice(2); const re = new RegExp(pat);
for (const i of P.impacts) if (i.t >= T(a) && i.t <= T(b) && (re.test(i.targetId || '') || re.test(i.id))) console.log(i.id, fmtClock(i.t, true), i.kind, i.targetId, i.pos.map(Math.round).join(','), i.ordnanceId || '');
const v = app.registry.get(process.argv[5] || 'hickam_field'); if (v) console.log('anchor', v.getPosition(T(a), new THREE.Vector3()).toArray().map(Math.round));
