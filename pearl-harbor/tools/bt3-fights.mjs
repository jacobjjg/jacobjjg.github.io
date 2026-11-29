#!/usr/bin/env node
// bt3: every gun burst of an aircraft at another aircraft, checked against the target's real position: range and angle off the
// shooter's nose at the start, middle and end of each burst, and the bursts still fired at empty sky (plan.usair.meetings).
//   node --import ./tools/node-three.mjs tools/bt3-fights.mjs [--match us_p40_taylor,us_p36_moore,us_p36_webster,w1_akagi_fighter_09]
// Exit 1 when a listed burst has its target farther than 700 m or more than 25 degrees off the nose at its end.
import * as THREE from 'three';
import { buildNodePlan, clock, val } from './bt2-lib.mjs';
const { plan } = await buildNodePlan();
const match = (val('match') || 'us_p40_taylor,us_p36_moore,us_p36_webster,us_p36_rogers,us_p36_brown,us_p40_welch,w1_akagi_fighter_09').split(',');
const P = new THREE.Vector3(), Q = new THREE.Vector3(), V = new THREE.Vector3();
let bad = 0;
for (const id of match) {
  const f = plan.flightById.get(id);
  if (!f) { console.log(id, 'not in the plan'); continue; }
  for (const e of f.events.filter((x) => x.type === 'gunfire')) {
    const tg = e.data && e.data.target ? plan.flightById.get(e.data.target) : (e.target ? plan.flightById.get(e.target) : null);
    const t1 = (e.data && e.data.t1) || e.t1 || e.t;
    if (!tg) { console.log(`${id.padEnd(22)} ${clock(e.t)}-${clock(t1)}  no aircraft target (strafing or a burst at nothing)`); continue; }
    const row = [];
    for (const t of [e.t, (e.t + t1) / 2, t1]) {
      f.getPosition(t, P); f.getVelocity(t, V); tg.getPosition(t, Q);
      const d = Q.clone().sub(P), r = d.length(), off = r > 0 ? d.normalize().angleTo(V.clone().normalize()) * 180 / Math.PI : 0;
      row.push(`${r.toFixed(0)} m / ${off.toFixed(1)} deg`);
      if (t === t1 && (r > 700 || off > 25)) bad++;
    }
    console.log(`${id.padEnd(22)} ${clock(e.t)}-${clock(t1)} at ${tg.id.padEnd(22)} start ${row[0]}, mid ${row[1]}, end ${row[2]}`);
  }
}
const M = (plan.usair && plan.usair.meetings) || [];
console.log(`\nbursts with no opponent in the plan (plan.usair.meetings): ${M.length}`);
for (const m of M) console.log(`  ${m.by} ${clock(m.t0)}-${clock(m.t1)} ${m.note}`);
const C = (plan.wave1 && plan.wave1.civilAttacks) || [];
console.log(`\ncivil aircraft attacked (plan.wave1.civilAttacks): ${C.map((c) => `${c.victim} by ${c.by} ${clock(c.tHit)}`).join(', ')}`);
console.log(bad ? `\nFAIL ${bad}` : '\nOK');
process.exit(bad ? 1 : 0);
