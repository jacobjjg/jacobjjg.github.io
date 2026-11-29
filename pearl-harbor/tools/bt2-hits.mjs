#!/usr/bin/env node
// The ship hit records no aircraft of the plan delivers: nearest plan ordnance impacts and Japanese bombers overhead.  bt2 diagnostics.
import * as THREE from 'three';
import { buildNodePlan, clock, val } from './bt2-lib.mjs';
const { plan } = await buildNodePlan();
const P = new THREE.Vector3();
const ids = (val('ids') || 'hit_detroit_1,hit_oglala_1,hit_tangier_1,hit_california_3,hit_medusa_1,hit_curtiss_1,hit_california_4').split(',');
for (const id of ids) {
  const imp = plan.impacts.find((i) => i.id === id), rep = (plan.hitsReport || []).find((r) => r.id === id);
  if (!imp) { console.log(id, 'not an impact'); continue; }
  console.log(`\n${id} ${clock(imp.t)} ${imp.kind} on ${imp.targetId}  pos ${imp.pos.map((x) => x.toFixed(0))}  report: ${rep ? JSON.stringify({ delivered: rep.delivered, by: rep.by, why: rep.why }) : '-'}`);
  const near = plan.ordnance.filter((o) => o.kind.startsWith('bomb') && Math.abs(o.t1 - imp.t) < 600).map((o) => ({ o, d: Math.hypot(o.p1[0] - imp.pos[0], o.p1[2] - imp.pos[2]), dt: o.t1 - imp.t })).filter((x) => x.d < 600).sort((a, b) => a.d - b.d).slice(0, 5);
  for (const x of near) console.log(`   bomb ${x.o.id.padEnd(30)} ${x.o.kind} ${x.o.result.padEnd(9)} target ${String(x.o.targetId).padEnd(14)} impact ${clock(x.o.t1)} (${x.dt >= 0 ? '+' : ''}${x.dt.toFixed(0)} s) ${x.d.toFixed(0)} m away`);
  const over = [];
  for (const f of plan.flights) {
    if (f.side !== 'jp' || !f.isActive(imp.t)) continue;
    f.getPosition(imp.t, P);
    const d = Math.hypot(P.x - imp.pos[0], P.z - imp.pos[2]);
    if (d < 3000) over.push({ f, d, alt: P.y, load: f.state(imp.t).load });
  }
  over.sort((a, b) => a.d - b.d);
  for (const x of over.slice(0, 6)) console.log(`   over: ${x.f.id.padEnd(26)} ${x.f.role.padEnd(12)} ${x.d.toFixed(0).padStart(5)} m, alt ${x.alt.toFixed(0).padStart(5)} m, load ${x.load}, phase ${x.f.phaseAt(imp.t)}`);
}
