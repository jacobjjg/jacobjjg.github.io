// fd6b: list registry entities (ships, boats, places, groups) that project inside the 960x540 letterboxed picture at doc times.
//   node --import ./tools/node-three.mjs tools/fd6b-inframe.mjs --doc 1137.05,1134.5 [--kinds ship,group] [--maxd 3000]
import * as THREE from 'three';
import { createFilmApp, loadDirector } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const app = await createFilmApp();
const dir = await loadDirector(app, 'src/systems/director/script.js');
const W = 960, H = 540, PT = (H - W / 2.39) / 2, PB = H - PT;
const kinds = val('kinds') ? val('kinds').split(',') : null, maxd = +val('maxd', 3000);
const cam = new THREE.PerspectiveCamera(35, W / H, 0.5, 1e7), v = new THREE.Vector3(), p = new THREE.Vector3();
for (const doc of val('doc').split(',').map(Number)) {
  const e = dir.evaluate(doc, {});
  cam.fov = e.pose.fov; cam.position.copy(e.pose.position); cam.quaternion.copy(e.pose.quaternion); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  console.log(`doc ${doc} ${e.shot && (e.shot.id || e.shot)} sim ${fmtClock(e.sim, true)} fov ${e.pose.fov.toFixed(1)}`);
  const rows = [];
  for (const ent of app.registry.list ? app.registry.list() : []) {
    if (kinds && !kinds.includes(ent.kind)) continue;
    if (ent.isActive && !ent.isActive(e.sim)) continue;
    try { ent.getPosition(e.sim, p); } catch { continue; }
    const d = p.distanceTo(cam.position); if (d > maxd) continue;
    v.copy(p).project(cam); const x = (v.x + 1) * W / 2, y = (1 - v.y) * H / 2;
    if (v.z < 1 && x >= -40 && x <= W + 40 && y >= PT - 40 && y <= PB + 40) rows.push([d, `   ${ent.id.padEnd(30)} ${ent.kind.padEnd(8)} px ${Math.round(x)},${Math.round(y)} d ${Math.round(d)} ${ent.name || ''}`]);
  }
  rows.sort((a, b) => a[0] - b[0]); for (const r of rows) console.log(r[1]);
}
