// Aircraft-quality helper: prints what the plan holds for the aircraft renderer (types, sample ids, phases, parked rows).
//   node --import ./tools/node-three.mjs tools/acq-info.mjs [--flight ID] [--types] [--parked]
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { fmtClock } from '../src/core/timeutil.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? (process.argv[i + 1] ?? true) : d; };
const app = await createNodeApp({ requireTerrain: true });
const { createFleet } = await import('../src/systems/ships/fleet.js');
const fleet = await createFleet(app);
app._systems.set('ships', { fleet, hits: fleet.hits, fires: [], aaSites: [], getShip: (id) => fleet.getShip(id) });
const inst = await app.loadJSON('data/installations.json');
for (const q of inst.places) if (!app.registry.get(q.id)) app.registry.addPlace(q.id, q.name, q.lat, q.lon, q.y || 0);
const { plan } = await buildPlan(app, {});
const fid = arg('flight');
const p = new THREE.Vector3(), v = new THREE.Vector3();
if (fid) {
  for (const id of String(fid).split(',')) {
    const f = plan.flightById.get(id);
    if (!f) { console.log('no flight', id); continue; }
    console.log(`\n${f.id} type ${f.type} unit ${f.unit} tail ${f.tail} group ${f.group} leader ${f.leader} t0 ${fmtClock(f.t0)} t1 ${fmtClock(f.t1)} fate ${JSON.stringify(f.fate)} info ${JSON.stringify(f.info || {})}`);
    let last = '';
    for (let t = f.t0; t <= f.t1; t += 1) {
      const s = f.state(t); f.getPosition(t, p); f.getVelocity(t, v);
      const key = `${s.phase}|${s.load}|${Math.round((s.gear || 0))}|${Math.round(s.brake || 0)}|${s.firing ? 1 : 0}|${Math.round(s.flaps || 0)}`;
      if (key !== last) { last = key; console.log(`  ${fmtClock(t)} ${key.padEnd(34)} alt ${p.y.toFixed(0).padStart(5)} spd ${(v.length() / 0.5144).toFixed(0)} kn  pos ${p.x.toFixed(0)},${p.z.toFixed(0)}  thr ${s.throttle?.toFixed?.(2)}`); }
    }
    console.log('  events', (f.events || []).map((e) => `${fmtClock(e.t)} ${e.type}`).join('; ').slice(0, 600));
  }
} else {
  const by = {};
  for (const f of plan.flights) { const k = `${f.side}/${f.type}`; (by[k] = by[k] || []).push(f); }
  console.log('== FLIGHTS ==');
  for (const k of Object.keys(by).sort()) {
    const a = by[k];
    console.log(`${k.padEnd(10)} ${String(a.length).padStart(4)}  ${a.slice(0, 4).map((f) => `${f.id}[${fmtClock(f.t0)}-${fmtClock(f.t1)} ${f.fate?.kind} tail=${f.tail} unit=${f.unit}]`).join(' ')}`);
  }
  console.log('\n== PARKED ==');
  const pk = {};
  for (const q of plan.parked) { const k = `${q.base}/${q.type}`; const e = (pk[k] = pk[k] || { n: 0, burned: 0, destroyed: 0, damaged: 0, tMin: 1e9, tMax: -1e9, ex: q }); e.n++; if (q.fate) { e[q.fate.kind]++; e.tMin = Math.min(e.tMin, q.fate.t); e.tMax = Math.max(e.tMax, q.fate.t); } }
  for (const k of Object.keys(pk).sort()) { const e = pk[k]; console.log(`${k.padEnd(26)} n ${String(e.n).padStart(3)} burned ${e.burned} destroyed ${e.destroyed} damaged ${e.damaged}  fates ${e.tMax > 0 ? fmtClock(e.tMin) + '-' + fmtClock(e.tMax) : '-'}  e.g. ${e.ex.id} pos ${e.ex.pos.map((x) => x.toFixed(0))} hdg ${e.ex.heading} info ${JSON.stringify(e.ex.info || null)}`); }
  console.log('\nsample flight info:', JSON.stringify(plan.flights.slice(0, 3).map((f) => ({ id: f.id, info: f.info, tail: f.tail, unit: f.unit, group: f.group }))));
  const us = plan.flights.filter((f) => f.side !== 'jp');
  console.log('\n== US/CIV FLIGHTS ==');
  for (const f of us) console.log(`${f.id.padEnd(28)} ${f.type.padEnd(6)} ${fmtClock(f.t0)}-${fmtClock(f.t1)} fate ${f.fate?.kind} tail ${f.tail} unit ${f.unit} info ${JSON.stringify(f.info || {})}`.slice(0, 230));
}
