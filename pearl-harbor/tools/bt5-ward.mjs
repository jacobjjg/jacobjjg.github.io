#!/usr/bin/env node
// bt5: Ward's 06:45 action against the drawn midget i20_tou: where the rounds and depth charges fall relative to the boat.
//   node --import ./tools/node-three.mjs tools/bt5-ward.mjs        exit 1 when the No. 3 gun hit is > 4 m from the boat or a depth charge > 40 m
import { build, THREE, T, clock } from './bt5-lib.mjs';
const { app, plan } = await build();
const R = app.registry, boat = R.get('i20_tou'), ward = R.get('ward'), P = new THREE.Vector3(), W = new THREE.Vector3();
let bad = 0;
const rows = plan.impacts.filter((i) => /^ward_/.test(i.ordnanceId || i.id || ''));
for (const im of rows) {
  boat.getPosition(im.t, P); ward.getPosition(im.t, W);
  const isDc = im.kind === 'depth_charge';
  if (isDc) boat.getPosition(T('06:47:00'), P);          // a depth charge is judged against where the boat goes down (its 06:47 resting point)
  const d = Math.hypot(im.pos[0] - P.x, im.pos[2] - P.z), st = boat.state ? boat.state(im.t) : {};
  const lim = im.kind === 'shell_splash' && /shot_2/.test(im.ordnanceId) ? 4 : im.kind === 'depth_charge' && /ward_dc_/.test(im.ordnanceId) ? 40 : Infinity;
  if (d > lim) bad++;
  console.log(`${im.id.padEnd(22)} ${clock(im.t)} ${im.kind.padEnd(13)} target ${String(im.targetId).padEnd(12)} pos [${im.pos.map((v) => v.toFixed(1)).join(', ')}]  boat [${P.x.toFixed(1)}, ${P.y.toFixed(1)}, ${P.z.toFixed(1)}] depth ${st.depth != null ? st.depth.toFixed(2) : '-'}  miss ${d.toFixed(1)} m  ward ${Math.hypot(W.x - P.x, W.z - P.z).toFixed(0)} m${d > lim ? '  <-- FAIL' : ''}`);
}
const mw = R.get('midget_ward'); if (mw) { mw.getPosition(T('06:45:07'), W); boat.getPosition(T('06:45:07'), P); console.log(`midget_ward place [${W.x.toFixed(1)}, ${W.z.toFixed(1)}]  boat at 06:45:07 [${P.x.toFixed(1)}, ${P.z.toFixed(1)}]  ${Math.hypot(W.x - P.x, W.z - P.z).toFixed(1)} m`); }
for (const t of ['06:44:57', '06:45:00', '06:45:07', '06:45:15', '06:45:40', '06:46:00', '06:46:30', '06:47:00']) { boat.getPosition(T(t), P); ward.getPosition(T(t), W); const st = boat.state(T(t)); console.log(`${t} boat [${P.x.toFixed(1)}, ${P.z.toFixed(1)}] depth ${st.depth != null ? st.depth.toFixed(2) : '-'} active ${boat.isActive(T(t))}  ward [${W.x.toFixed(1)}, ${W.z.toFixed(1)}] dist ${Math.hypot(W.x - P.x, W.z - P.z).toFixed(0)}`); }
console.log(bad ? `FAIL ${bad}` : 'OK');
process.exit(bad ? 1 : 0);
