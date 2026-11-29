#!/usr/bin/env node
// fw2 probe: what the plan holds for the effects / weapons second pass (types, impact kinds, dry-dock impacts, ramming,
// oil fires, AA sites).   node --import ./tools/node-three.mjs tools/fw2-probe.mjs
import { createNodeApp } from './node-env.mjs';
import pre from './w2-pre.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { fmtClock } from '../src/core/timeutil.js';
import { ENGINES, impactSound } from '../src/systems/audio/logic.js';

const app = await createNodeApp({ requireTerrain: true });
await pre(app);
const { plan } = await buildPlan(app, {});
const ck = (t) => fmtClock(t, true);
const count = (arr, f) => { const m = new Map(); for (const x of arr) { const k = f(x); m.set(k, (m.get(k) || 0) + 1); } return [...m].sort((a, b) => b[1] - a[1]); };
console.log('flight types', JSON.stringify(count(plan.flights, (f) => f.type)));
console.log('parked types', JSON.stringify(count(plan.parked, (f) => f.type)));
for (const [ty] of count([...plan.flights, ...plan.parked], (f) => f.type)) if (!ENGINES[ty]) console.log('  NO ENGINE ENTRY:', ty);
console.log('impact kinds', JSON.stringify(count(plan.impacts, (i) => i.kind)));
console.log('impact surfaces', JSON.stringify(count(plan.impacts, (i) => i.kind + '/' + i.surface)));
for (const [k] of count(plan.impacts, (i) => i.kind)) console.log('  sound', k, JSON.stringify(impactSound(k, 1, 'water', 'x')));
console.log('fires kinds', JSON.stringify(count(plan.fires, (f) => f.kind)));
for (const f of plan.fires.filter((f) => f.kind === 'oil')) console.log('  oil fire', f.id, ck(f.t0), ck(f.t1), f.attach, JSON.stringify(f.pos), f.radius, JSON.stringify(f.intensity), f.plume, f.smoke);
for (const i of plan.impacts.filter((i) => i.kind === 'ramming' || /monaghan/.test(i.id))) console.log('  ', i.id, ck(i.t), i.kind, i.surface, i.size, JSON.stringify(i.pos), i.targetId, i.note || '');
// dry dock 1: Pennsylvania / Cassin / Downes hits
for (const i of plan.impacts.filter((i) => /pennsylvania|cassin|downes|drydock|dry_dock/.test(String(i.targetId) + i.id))) console.log('  DD', i.id, ck(i.t), i.kind, i.surface, i.size, i.pos.map((v) => v.toFixed(0)).join(','), i.targetId, i.style || '');
console.log('aa calibers', JSON.stringify(count(plan.aa, (a) => a.caliber)));
console.log('fires total', plan.fires.length, 'big ship fires', plan.fires.filter((f) => f.kind === 'ship' && f.radius >= 14).length);
for (const f of plan.fires.filter((f) => f.radius >= 18 || (f.plume || 0) >= 500)) console.log('  BIG', f.id, f.kind, ck(f.t0), f.t1 ? ck(f.t1) : '-', f.attach, f.radius, f.plume, f.smoke);
console.log('wind', JSON.stringify(plan.wind));
// shells (Ward's gun etc.) and AA aim coverage
for (const o of plan.ordnance.filter((o) => o.kind === 'shell').slice(0, 6)) console.log('  shell', o.id, o.by, ck(o.t0), ck(o.t1), (o.t1 - o.t0).toFixed(2), JSON.stringify(o.p0.map((v) => +v.toFixed(0))), JSON.stringify(o.p1.map((v) => +v.toFixed(0))));
