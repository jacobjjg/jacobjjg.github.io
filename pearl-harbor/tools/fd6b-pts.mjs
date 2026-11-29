// fd6b: project named entities and world points into the director's picture (960x540, 2.39:1 letterbox y 69..471).
//   node --import ./tools/node-three.mjs tools/fd6b-pts.mjs --shot tr_kaneohe --step 1 --ids w1_shokaku_fighter_02 --pts "pby01:19917:4:-8500,pby13:20034:3:-8395"
import * as THREE from 'three';
import { createFilmApp, loadDirector } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const app = await createFilmApp();
const dir = await loadDirector(app, 'src/systems/director/script.js');
const W = 960, H = 540, PT = (H - W / 2.39) / 2, PB = H - PT;
const s = dir.shots.find((x) => x.id === val('shot'));
const st = +val('step', 1), docs = [];
for (let t = s.start; t < s.start + s.dur - 1e-3; t += st) docs.push(t); docs.push(s.start + s.dur - 0.02);
const ids = val('ids') ? val('ids').split(',') : [];
const pts = val('pts') ? val('pts').split(',').map((x) => { const [n, a, b, c] = x.split(':'); return [n, new THREE.Vector3(+a, +b, +c)]; }) : [];
const cam = new THREE.PerspectiveCamera(35, W / H, 0.5, 1e7), v = new THREE.Vector3(), p = new THREE.Vector3();
const pr = (q) => { v.copy(q); const d = v.distanceTo(cam.position); v.project(cam); const x = Math.round((v.x + 1) * W / 2), y = Math.round((1 - v.y) * H / 2); return `${x},${y}${v.z < 1 && x >= 0 && x <= W && y >= PT && y <= PB ? '' : '!'}(${Math.round(d)})`; };
for (const doc of docs) {
  const e = dir.evaluate(doc, {});
  cam.fov = e.pose.fov; cam.position.copy(e.pose.position); cam.quaternion.copy(e.pose.quaternion); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const out = [];
  for (const id of ids) { const ent = app.registry.get(id) || app.plan.flightById.get(id); if (!ent) { out.push(`${id}?`); continue; } ent.getPosition(e.sim, p); out.push(`${id.slice(-12)} ${pr(p)}`); }
  for (const [n, q] of pts) out.push(`${n} ${pr(q)}`);
  console.log(`${doc.toFixed(2)} ${fmtClock(e.sim, true)} fov ${e.pose.fov.toFixed(0)} | ${out.join(' | ')}`);
}
