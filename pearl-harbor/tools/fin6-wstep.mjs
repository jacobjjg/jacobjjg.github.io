// fin6: per-frame camera rotation of one shot at 24 fps (finds a snap that fq1-check --motion reports as a w-step).
//   node --import ./tools/node-three.mjs tools/fin6-wstep.mjs SHOT_ID [--fps 24] [--min 5]
import * as THREE from 'three';
import { createFilmApp, loadDirector } from './film-env.mjs';
const args = process.argv.slice(2);
const val = (k, d) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : d; };
const id = args[0], FPS = +val('fps', 24), MIN = +val('min', 5);
const app = await createFilmApp();
const dir = await loadDirector(app, 'src/systems/director/script.js');
const s = dir.shots.find((x) => x.id === id);
const n = Math.round(s.dur * FPS);
let qPrev = null; const dq = new THREE.Quaternion(), fwd = new THREE.Vector3();
for (let i = 0; i <= n; i++) {
  const t = s.start + i / FPS, e = dir.evaluate(t, {});
  const q = e.pose.quaternion.clone();
  if (qPrev) {
    dq.copy(qPrev).invert().multiply(q);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(dq.w))) * 180 / Math.PI;
    fwd.set(0, 0, -1).applyQuaternion(q);
    if (ang >= MIN) console.log(`doc ${t.toFixed(3)} u ${(i / n).toFixed(3)} sim ${e.sim.toFixed(2)} step ${ang.toFixed(1)} deg  fwd (${fwd.x.toFixed(2)}, ${fwd.y.toFixed(2)}, ${fwd.z.toFixed(2)})  fov ${e.pose.fov.toFixed(1)}`);
  }
  qPrev = q;
}
