// fw6b: AA sites of a ship (battle plan local) vs the drawn mounts (ships anchors.aa), and where a flash at doc time projects.
//   node --import ./tools/node-three.mjs tools/fw6b-aa.mjs new_orleans [HH:MM:SS]
import { createFilmApp } from './film-env.mjs';
import { T } from '../src/core/timeutil.js';
const app = await createFilmApp();
const id = process.argv[2] || 'new_orleans';
const e = app.registry.get(id);
const aa = (e.anchors && e.anchors.aa) || [];
console.log(id, 'anchors.aa', aa.length);
for (const a of aa) console.log('  mount', a.caliber, JSON.stringify(a.pos.map((v) => +v.toFixed(1))));
const sites = app.plan.aa.filter((s) => s.attach === id);
console.log('plan sites', sites.length);
for (const s of sites) {
  let best = null, bd = 1e9;
  for (const a of aa) { const d = Math.hypot(a.pos[0] - s.local[0], a.pos[1] - s.local[1], a.pos[2] - s.local[2]); if (d < bd) { bd = d; best = a; } }
  console.log('  site', s.id, s.caliber, JSON.stringify((s.local || []).map((v) => +v.toFixed(1))), 'nearest mount', best && best.caliber, best && JSON.stringify(best.pos.map((v) => +v.toFixed(1))), 'd', bd.toFixed(1),
    'act', JSON.stringify(s.activity.slice(0, 3)));
}
// --doc a,b: project each mount, each site's muzzle and every flash / round of the site's chunk at those doc times
import * as THREE from 'three';
import { loadDirector } from './film-env.mjs';
import * as L from '../src/systems/weapons/logic.js';
import { fmtClock } from '../src/core/timeutil.js';
const di = process.argv.indexOf('--doc');
if (di > 0) {
  const dir = await loadDirector(app, 'src/systems/director/script.js');
  const W = 960, H = 540;
  const cam = new THREE.PerspectiveCamera(35, W / H, 0.5, 1e7), v = new THREE.Vector3(), p = new THREE.Vector3();
  const ctx = { app, plan: app.plan, targets: new L.Targets(app.plan), cull: null };
  const S6 = L.makeSites(sites);
  for (const doc of process.argv[di + 1].split(',').map(Number)) {
    const ev = dir.evaluate(doc, {});
    cam.fov = ev.pose.fov; cam.position.copy(ev.pose.position); cam.quaternion.copy(ev.pose.quaternion); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
    const proj = (q) => { v.copy(q).project(cam); return `${Math.round((v.x + 1) * W / 2)},${Math.round((1 - v.y) * H / 2)} d ${q.distanceTo(cam.position).toFixed(0)}`; };
    console.log(`doc ${doc} sim ${fmtClock(ev.sim, true)} (${ev.sim.toFixed(2)}) fov ${ev.pose.fov.toFixed(1)} cam ${cam.position.toArray().map((x) => x.toFixed(1))}`);
    for (const a of aa) { e.localToWorld(ev.sim, a.pos, p); console.log('   mount', a.caliber, JSON.stringify(a.pos), 'px', proj(p)); }
    for (const S of S6) {
      const c = Math.floor(ev.sim / L.CHUNK);
      const recs = []; L.aaChunk(ctx, S, c, recs);
      const W12 = 12; let nf = 0;
      for (let i = 0; i < recs.length; i += W12) {
        const tf = recs[i + 3]; const vx = recs[i + 4], vy = recs[i + 5], vz = recs[i + 6];
        if (vx === 0 && vy === 0 && vz === 0) { nf++; if (Math.abs(tf - ev.sim) < 1.0) console.log('   flash', S.site.id, 'tFire', tf.toFixed(2), 'px', proj(p.set(recs[i], recs[i + 1], recs[i + 2]))); }
      }
      const mp = L.sitePosition(app, S, ev.sim, new THREE.Vector3());
      console.log('   site', S.site.id, 'muzzle px', mp && proj(mp), 'chunk recs', recs.length / W12, 'flashes', nf);
    }
  }
}
