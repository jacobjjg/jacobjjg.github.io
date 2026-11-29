// fd6 (round 6, film side): renderer-free framing probe.  Projects entities / flights / impacts / places into the
// director's pose at documentary times, at 960x540 with the 2.39:1 letterbox picture (y 69..471).
//
//   node --import ./tools/node-three.mjs tools/fd6-probe.mjs --doc 1137.05,1139 --ids arizona,vestal
//   node --import ./tools/node-three.mjs tools/fd6-probe.mjs --shot af_wheeler_attack --step 0.5 --flights [--impacts]
//   --flights : list every active flight that projects inside the picture   --impacts : impacts within +-1.5 s that project
import * as THREE from 'three';
import { createFilmApp, loadDirector } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';

const args = process.argv.slice(2), val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
const has = (k) => args.includes(`--${k}`);
const app = await createFilmApp();
const dir = await loadDirector(app, val('script', 'src/systems/director/script.js'));
const W = 960, H = 540, PT = (H - W / 2.39) / 2, PB = H - PT;
const reg = app.registry, plan = app.plan;
const find = (id) => reg.get(id) || (plan && plan.flightById.get(id)) || null;
let docs = [];
if (val('doc')) docs = val('doc').split(',').map(Number);
if (val('shot')) {
  const s = dir.shots.find((x) => x.id === val('shot'));
  const st = +val('step', 1);
  for (let t = s.start; t < s.start + s.dur - 1e-3; t += st) docs.push(+t.toFixed(2));
  docs.push(+(s.start + s.dur - 0.02).toFixed(2));
  console.log(`shot ${s.id} start ${s.start.toFixed(2)} dur ${s.dur}`);
}
const ids = val('ids') ? val('ids').split(',') : [];
const cam = new THREE.PerspectiveCamera(35, W / H, 0.5, 1e7);
const v = new THREE.Vector3();
const proj = (p) => { v.copy(p); const d = v.distanceTo(cam.position); v.project(cam); const x = (v.x + 1) * W / 2, y = (1 - v.y) * H / 2; const inside = v.z < 1 && x >= 0 && x <= W && y >= PT && y <= PB; return { x: Math.round(x), y: Math.round(y), d: Math.round(d), inside, behind: v.z >= 1 }; };
const ev = {};
for (const doc of docs) {
  const e = dir.evaluate(doc, ev);
  cam.fov = e.pose.fov; cam.position.copy(e.pose.position); cam.quaternion.copy(e.pose.quaternion); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const shot = e.shot ? e.shot.id || e.shot : '';
  const pp = e.pose.position;
  console.log(`doc ${doc.toFixed(2)} ${shot} sim ${fmtClock(e.sim, true)} fov ${e.pose.fov.toFixed(1)} cam ${pp.x.toFixed(0)},${pp.y.toFixed(0)},${pp.z.toFixed(0)}`);
  for (const id0 of ids) {
    const [id, off] = id0.split('@');
    const ent = find(id);
    let p = null;
    if (ent && off && ent.localToWorld) p = ent.localToWorld(e.sim, off.split(':').map(Number), new THREE.Vector3());
    else if (ent && ent.getPosition) p = ent.getPosition(e.sim, new THREE.Vector3());
    else { const im = plan.impacts.find((i) => i.id === id); if (im) p = new THREE.Vector3().fromArray(im.pos); }
    if (!p) { console.log(`   ${id}: not found`); continue; }
    const r = proj(p);
    const act = ent && ent.isActive ? (ent.isActive(e.sim) ? '' : ' (inactive)') : '';
    console.log(`   ${id0.padEnd(28)} px ${String(r.x).padStart(5)},${String(r.y).padStart(4)}  d ${r.d} m  y ${p.y.toFixed(0)}${r.inside ? '  IN' : r.behind ? '  behind' : '  out'}${act}`);
  }
  if (has('flights')) {
    const hits = [];
    for (const f of plan.flights) {
      if (!f.isActive(e.sim)) continue;
      f.getPosition(e.sim, v); const r = proj(v.clone());
      if (r.inside && r.d < +val('maxd', 6000)) hits.push(`${f.id}(${r.x},${r.y},${r.d}m,${f.state(e.sim).phase})`);
    }
    console.log(`   flights in picture: ${hits.length} ${hits.slice(0, 14).join(' ')}`);
  }
  if (has('impacts')) {
    const hits = [];
    for (const im of plan.impacts) { if (Math.abs(im.t - e.sim) > +val('win', 1.5)) continue; const r = proj(new THREE.Vector3().fromArray(im.pos)); hits.push(`${im.id}@${fmtClock(im.t, true)}(${r.x},${r.y},${r.inside ? 'IN' : 'out'})`); }
    if (hits.length) console.log(`   impacts: ${hits.join(' ')}`);
  }
  if (has('strafes')) {
    const hits = [];
    for (const s of plan.strafes) { if (e.sim < s.t0 - 0.5 || e.sim > s.t1 + 0.5) continue; const a = proj(new THREE.Vector3().fromArray(s.p0)), b = proj(new THREE.Vector3().fromArray(s.p1)); hits.push(`${s.id}/${s.by}[${a.x},${a.y}${a.inside ? 'IN' : ''} -> ${b.x},${b.y}${b.inside ? 'IN' : ''}]`); }
    if (hits.length) console.log(`   strafes: ${hits.join(' ')}`);
  }
}
