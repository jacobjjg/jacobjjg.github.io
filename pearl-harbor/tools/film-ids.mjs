#!/usr/bin/env node
// Editor's reference: every entity the film can point a camera at, and the timelines to cut against.
//   node --import ./tools/node-three.mjs tools/film-ids.mjs [ships|places|groups|flights|vignettes|timeline|hits|impacts|all] [--grep re]
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { fmtClock } from '../src/core/timeutil.js';

const args = process.argv.slice(2);
const what = args.find((a) => !a.startsWith('--')) || 'all';
const gi = args.indexOf('--grep'), re = gi >= 0 ? new RegExp(args[gi + 1], 'i') : null;
const app = await createFilmApp();
const reg = app.registry, plan = app.plan;
const c = (t) => fmtClock(t, true);
const P = (e, t) => { const p = e.getPosition(t, new THREE.Vector3()); return `${p.x.toFixed(0).padStart(7)} ${p.y.toFixed(0).padStart(5)} ${p.z.toFixed(0).padStart(8)}`; };
const out = (s) => { if (!re || re.test(s)) console.log(s); };
const want = (k) => what === 'all' || what === k;
if (app.filmNotes.length) console.log('notes:', app.filmNotes.join('; '));

if (want('ships')) {
  console.log('\n== SHIPS (id, side, type, name, berth, pos at 07:55, length) ==');
  for (const e of reg.list('ship')) out(`${e.id.padEnd(22)} ${e.side} ${String(e.type).padEnd(4)} ${String(e.name).padEnd(26)} ${String((e.info && e.info.berth) || '').padEnd(14)} ${P(e, 28500)} L${(e.length || 0).toFixed(0)} ${e.track ? 'moves' : ''} ${e.isActive && !e.isActive(28500) ? '(inactive 07:55)' : ''}`);
}
if (want('places')) {
  console.log('\n== PLACES ==');
  for (const e of reg.list('place')) out(`${e.id.padEnd(28)} ${String(e.name).padEnd(40)} ${P(e, 28500)}`);
}
if (want('groups')) {
  console.log('\n== GROUPS (battle groups; vignettes listed separately) ==');
  for (const e of reg.list('group')) if (!e.id.startsWith('vig_')) out(`${e.id.padEnd(30)} ${e.side} ${String(e.name).padEnd(50)} ${plan && plan.flightsOfGroup ? (plan.flightsOfGroup(e.id) || []).length : ''}`);
}
if (want('flights') && plan) {
  console.log('\n== FLIGHTS (id, type, group, t0-t1, fate) ==');
  for (const f of plan.flights) out(`${f.id.padEnd(28)} ${f.side} ${String(f.type).padEnd(5)} ${String(f.group).padEnd(26)} ${c(f.t0)}-${c(f.t1)} ${f.fate ? f.fate.kind + '@' + c(f.fate.t) : ''} ${f.name || ''}`);
}
if (want('vignettes')) {
  console.log('\n== VIGNETTES (entity id, window, staged/present, camera hint, title) ==');
  const ppl = app.getSystem('people');
  if (ppl) for (const v of ppl.listVignettes().sort((a, b) => a.t0 - b.t0)) out(`${v.entityId.padEnd(46)} ${c(v.t0)}-${v.t1 ? c(v.t1) : '?'} ${v.staged ? 'S' : '-'}${v.present ? 'P' : '-'} ${JSON.stringify(v.camera || {})} ${v.title}`);
}
if (want('timeline') && plan) {
  console.log('\n== WAVE 1 TIMELINE ==');
  for (const e of (plan.wave1 && plan.wave1.timeline) || []) out(`${c(e.t)}  ${e.what}  ${e.look ? JSON.stringify(e.look) : ''}`);
  console.log('\n== WAVE 1 SIGNALS ==');
  for (const e of (plan.wave1 && plan.wave1.signals) || []) out(`${c(e.t)}  ${e.signal}  ${e.meaning || ''}  ${e.by || ''}`);
  console.log('\n== WAVE 2 ==');
  const w2 = plan.wave2 || {};
  for (const k of Object.keys(w2)) { const v = w2[k]; out(`${k}: ${Array.isArray(v) ? v.length + ' items' : typeof v}`); }
  for (const e of w2.timeline || []) out(`${c(e.t)}  ${e.what || e.event || JSON.stringify(e).slice(0, 140)}`);
  for (const j of (w2.jobs || []).slice(0, 400)) out(`  job ${JSON.stringify(j).slice(0, 220)}`);
  for (const j of (w2.losses || [])) out(`  loss ${JSON.stringify(j).slice(0, 220)}`);
}
if (want('hits')) {
  console.log('\n== SHIP HITS ==');
  const ships = app.getSystem('ships');
  for (const h of [...ships.hits].sort((a, b) => a.t - b.t)) out(`${c(h.t)} ${String(h.targetId).padEnd(16)} ${String(h.kind).padEnd(10)} ${h.side || ''} ${String(h.note || '').slice(0, 110)}`);
  console.log('\n== SHIP FIRES ==');
  for (const f of ships.fires) out(`${c(f.t0)}-${c(f.t1)} ${String(f.attach || 'water').padEnd(16)} r${f.radius} plume${f.plume}`);
}
if (want('impacts') && plan) {
  console.log('\n== IMPACTS ==');
  for (const i of plan.impacts) out(`${c(i.t)} ${String(i.kind).padEnd(18)} ${String(i.targetId || '-').padEnd(22)} size ${i.size}  by ${i.by || i.ordnanceId || ''}  [${i.pos.map((x) => x.toFixed(0)).join(',')}] ${i.note || ''}`);
}
