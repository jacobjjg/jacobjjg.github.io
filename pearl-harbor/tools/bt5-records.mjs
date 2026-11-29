#!/usr/bin/env node
// bt5: the ships system's hit records (data/ships.json, baked by tools/shp-build.mjs from research/us_ships.json) against the plan's
// Impacts of the same id (plan.impactById): time, kind, side.  Exit 1 when a reconciled record's time differs from the plan's by > 1 s.
//   node --import ./tools/node-three.mjs tools/bt5-records.mjs [--all]
import { build, T, clock } from './bt5-lib.mjs';
const { app, plan } = await build();
const ships = app.getSystem('ships'), all = process.argv.includes('--all');
let bad = 0, n = 0;
for (const h of ships.hits || []) {
  const im = plan.impactById.get(h.id);
  if (!im) continue;
  const rec = plan.reconciled && plan.reconciled.find((r) => r.id === h.id), dt = im.t - h.t;
  if (!all && !rec && Math.abs(dt) < 1) continue;
  n++;
  const flag = rec && Math.abs(dt) > 1;
  if (flag) bad++;
  const e = app.registry.get(h.targetId);
  const side = (() => { if (!e || !e.localToWorld || im.targetId !== h.targetId) return '-'; const q = e.getQuaternion ? e.getQuaternion(im.t) : null; if (!q) return '-'; const p = e.getPosition(im.t), inv = q.clone().invert(); const v = { x: im.pos[0] - p.x, y: 0, z: im.pos[2] - p.z }; const l = new (p.constructor)(v.x, 0, v.z).applyQuaternion(inv); return l.x >= 0 ? 'stbd' : 'port'; })();
  console.log(`${h.id.padEnd(20)} record ${clock(h.t)} ${String(h.kind).padEnd(9)} ${String(h.side).padEnd(9)} plan ${clock(im.t)} ${im.kind.padEnd(14)} ${String(im.targetId).padEnd(10)} side ${side.padEnd(4)} dt ${dt.toFixed(1).padStart(7)} s ${rec ? rec.action : ''}${flag ? '  <-- record time differs' : ''}`);
}
console.log(`${n} records listed; ${bad} reconciled records off the plan's time by > 1 s`);
process.exit(bad ? 1 : 0);
