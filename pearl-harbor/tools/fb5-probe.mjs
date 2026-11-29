// fb5 (round 5 fixes): node probes of ships / plan for the r5 findings.  node --import ./tools/node-three.mjs tools/fb5-probe.mjs [what]
import { build, T, clock, THREE } from './bt5-lib.mjs';
const what = process.argv[2] || 'midget';
const { app, plan } = await build();
const R = app.registry, a = new THREE.Vector3(), b = new THREE.Vector3();
const dist2 = (i, j, t) => { R.get(i).getPosition(t, a); R.get(j).getPosition(t, b); return [Math.hypot(a.x - b.x, a.z - b.z), a.clone(), b.clone()]; };
if (what === 'midget') {
  for (const s of ['03:41:00', '03:42:00', '03:42:20', '03:42:40', '03:43:00', '03:44:00', '06:30:00', '06:37:00', '06:45:00']) {
    const t = T(s), [dc] = dist2('i20_tou', 'condor', t), [da, pi, pa] = dist2('i20_tou', 'antares', t), st = R.get('i20_tou').state(t), sa = R.get('antares').state(t);
    const dx = pi.x - pa.x, dz = pi.z - pa.z, brg = ((Math.atan2(dx, -dz) * 180 / Math.PI - sa.heading) % 360 + 360) % 360;
    console.log(s, 'condor', dc.toFixed(0), 'antares', da.toFixed(0), 'relBrg', brg.toFixed(0), 'depth', st.depth.toFixed(2), 'spd', st.speed && st.speed.toFixed(2), 'hdg', st.heading.toFixed(0));
  }
  const imp = plan.impacts.find((x) => x.id === 'imp_0002'); console.log('imp_0002', clock(imp.t), imp.targetId, imp.pos.map((v) => v.toFixed(1)).join(','));
}
if (what === 'fires') for (const f of plan.fires.filter((f) => /nevada/.test(f.id))) console.log(f.id, clock(f.t0), clock(f.t1), f.local, f.note);
if (what === 'impacts') { const [t0, t1, re] = process.argv.slice(3); for (const x of plan.impactsBetween(T(t0), T(t1))) if (!re || new RegExp(re).test(x.id + ' ' + x.targetId + ' ' + x.kind)) console.log(x.id, clock(x.t), x.kind, x.targetId, x.size, x.result || '', x.ordnanceId || '', (x.note || '').slice(0, 60)); }
if (what === 'alt') { const [id, t0, t1, st] = process.argv.slice(3); const f = plan.flightById.get(id); for (let t = T(t0); t <= T(t1); t += +(st || 2)) { f.getPosition(t, a); console.log(clock(t), a.y.toFixed(1), app.height.at(a.x, a.z).toFixed(1)); } }
if (what === 'kb') {
  for (const s of ['1941-12-06 15:40:06', '1941-12-07 05:58:15']) { const t = T(s); const [dk] = dist2('akagi', 'kaga', t), [ds] = dist2('akagi', 'soryu', t); console.log(s, 'kaga', dk.toFixed(0), 'soryu', ds.toFixed(0)); }
  let pmin = 1e9, pmax = -1e9, rmin = 1e9, rmax = -1e9; for (let t = T('05:58:10'); t <= T('05:58:30'); t += 0.5) { const st = R.get('akagi').state(t), pp = R.get('akagi')._pose ? R.get('akagi')._pose(t) : null; if (pp) { pmin = Math.min(pmin, pp.pitch); pmax = Math.max(pmax, pp.pitch); rmin = Math.min(rmin, pp.roll); rmax = Math.max(rmax, pp.roll); } }
  console.log('akagi 05:58:10-30 pitch', pmin.toFixed(2), pmax.toFixed(2), 'roll', rmin.toFixed(2), rmax.toFixed(2));
}
