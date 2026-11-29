// fd6: is a model-frame point of one ship hidden by another ship's hull box from the director's camera?  (renderer-free)
//   node --import ./tools/node-three.mjs tools/fd6-occl.mjs --shot sw_past_arizona --step 0.75 --pt arizona@0:16:-62 --by vestal --h 14
//   (box of the blocker: its beam x length, from the waterline up to --h metres; prints the sight line's height over the blocker)
import * as THREE from 'three';
import { createFilmApp, loadDirector } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';
const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const app = await createFilmApp();
const dir = await loadDirector(app);
const s = dir.shots.find((x) => x.id === val('shot'));
const st = +val('step', 0.75), H = +val('h', 14);
const pts = val('pt').split(',');
const by = app.registry.get(val('by'));
const cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.5, 1e7), v = new THREE.Vector3(), q = new THREE.Vector3(), ev = {};
for (let doc = s.start; doc < s.start + s.dur; doc += st) {
  const e = dir.evaluate(doc, ev);
  cam.fov = e.pose.fov; cam.position.copy(e.pose.position); cam.quaternion.copy(e.pose.quaternion); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const row = [];
  for (const spec of pts) {
    const [id, off] = spec.split('@'); const ent = app.registry.get(id);
    const P = ent.localToWorld(e.sim, off.split(':').map(Number), new THREE.Vector3());
    // march the sight line, find where it is inside the blocker's footprint, and its height there
    const bp = by.getPosition(e.sim, new THREE.Vector3()), hd = by.state(e.sim).heading * Math.PI / 180;
    const fx = Math.sin(hd), fz = -Math.cos(hd);   // bow direction
    let minClear = Infinity;
    for (let k = 0; k <= 200; k++) {
      q.lerpVectors(cam.position, P, k / 200);
      const dx = q.x - bp.x, dz = q.z - bp.z;
      const along = dx * fx + dz * fz, across = dx * fz - dz * fx;
      if (Math.abs(along) <= by.length / 2 && Math.abs(across) <= by.beam / 2) minClear = Math.min(minClear, q.y - H);
    }
    v.copy(P).project(cam);
    const x = Math.round((v.x + 1) * 480), y = Math.round((1 - v.y) * 270);
    row.push(`${spec} px ${x},${y} ${minClear === Infinity ? 'CLEAR (misses footprint)' : minClear >= 0 ? `over by ${minClear.toFixed(1)} m` : `HIDDEN (${minClear.toFixed(1)} m)`}`);
  }
  console.log(`doc ${doc.toFixed(2)} ${fmtClock(e.sim, true)} cam y ${e.pose.position.y.toFixed(0)} | ${row.join(' | ')}`);
}
