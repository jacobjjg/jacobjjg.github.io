#!/usr/bin/env node
// bt3 diagnostics: the ship hit records the bt2 round left without a delivering weapon, against everything of the plan near them.
//   node --import ./tools/node-three.mjs tools/bt3-hits.mjs [--ids a,b] [--win 900] [--r 2500]
// Per record: the merged Impact (time, kind, by, ordnance), the plan's torpedoes / bombs ending within 600 m and --win s, and the
// Japanese aircraft within --r m (load, phase, altitude) sampled every 30 s over +-win.
import * as THREE from 'three';
import { buildNodePlan, clock, val } from './bt2-lib.mjs';
const { plan } = await buildNodePlan();
const P = new THREE.Vector3();
const ids = (val('ids') || 'hit_detroit_1,hit_oglala_1,hit_tangier_1,hit_california_3,hit_medusa_1,hit_curtiss_1,hit_california_4').split(',');
const win = +val('win', 900), R = +val('r', 2500);
for (const id of ids) {
  const imp = plan.impacts.find((i) => i.id === id), rep = (plan.hitsReport || []).find((r) => r.id === id);
  if (!imp) { console.log(id, 'not an impact'); continue; }
  console.log(`\n${id} ${clock(imp.t)} ${imp.kind} on ${imp.targetId} pos ${imp.pos.map((x) => x.toFixed(0))} by ${imp.by || '-'} ord ${imp.ordnanceId || '-'}  report: ${rep ? JSON.stringify({ delivered: rep.delivered, by: rep.by, why: rep.why }) : '-'}  note: ${imp.note}`);
  const near = plan.ordnance.filter((o) => Math.abs(o.t1 - imp.t) < win).map((o) => ({ o, d: Math.hypot(o.p1[0] - imp.pos[0], o.p1[2] - imp.pos[2]), dt: o.t1 - imp.t })).filter((x) => x.d < 600).sort((a, b) => a.d - b.d).slice(0, 6);
  for (const x of near) console.log(`   ord ${x.o.id.padEnd(30)} ${x.o.kind.padEnd(8)} ${x.o.result.padEnd(9)} target ${String(x.o.targetId).padEnd(14)} end ${clock(x.o.t1)} (${x.dt >= 0 ? '+' : ''}${x.dt.toFixed(0)} s) ${x.d.toFixed(0)} m away`);
  const best = new Map();
  for (let t = imp.t - win; t <= imp.t + win; t += 30) {
    for (const f of plan.flights) {
      if (f.side !== 'jp' || !f.isActive(t)) continue;
      f.getPosition(t, P);
      const d = Math.hypot(P.x - imp.pos[0], P.z - imp.pos[2]);
      if (d < R && (!best.has(f.id) || best.get(f.id).d > d)) best.set(f.id, { f, d, t, alt: P.y, load: f.state(t).load, ph: f.phaseAt(t) });
    }
  }
  const list = [...best.values()].sort((a, b) => a.d - b.d).slice(0, 8);
  for (const x of list) console.log(`   jp ${x.f.id.padEnd(26)} ${String(x.f.role).padEnd(9)} closest ${x.d.toFixed(0).padStart(5)} m at ${clock(x.t)} alt ${x.alt.toFixed(0).padStart(5)} load ${x.load} phase ${x.ph}`);
}
