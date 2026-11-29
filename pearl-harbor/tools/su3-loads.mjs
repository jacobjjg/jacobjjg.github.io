#!/usr/bin/env node
// su3-loads - every load value the battle plan's flights carry (flight.state(t).load, sampled every 5 s over each
// flight's life) against the interface's wording table (ui/constants.js LOAD_TEXT).  Fails when a value has no wording.
//   node --import ./tools/node-three.mjs tools/su3-loads.mjs
import { createFilmApp } from './film-env.mjs';
import { LOAD_TEXT } from '../src/systems/ui/constants.js';

const env = await createFilmApp({ quiet: true });
const app = env.app || env;
const plan = app.plan;
if (!plan) { console.log('FAIL: no battle plan'); process.exit(1); }
const seen = new Map();                     // load -> { flights: Set, types: Set }
let samples = 0;
for (const f of plan.flights) {
  const t0 = Number.isFinite(f.t0) ? f.t0 : 0, t1 = Number.isFinite(f.t1) ? f.t1 : t0;
  for (let t = t0; t <= t1 + 0.01; t += 5) {
    const s = f.state(t);
    samples++;
    const k = s && s.load != null ? String(s.load) : null;
    if (k == null) continue;
    let e = seen.get(k);
    if (!e) seen.set(k, (e = { flights: new Set(), types: new Set() }));
    e.flights.add(f.id); e.types.add(f.type);
  }
}
for (const p of plan.parked || []) if (p.load != null && !seen.has(String(p.load))) seen.set(String(p.load), { flights: new Set([p.id]), types: new Set([p.type]) });
let bad = 0;
console.log(`${plan.flights.length} flights, ${samples} state samples`);
console.log('load            flights  types                     wording');
for (const [k, e] of [...seen].sort()) {
  const w = LOAD_TEXT[k];
  if (!w) bad++;
  console.log(`${k.padEnd(15)} ${String(e.flights.size).padStart(7)}  ${[...e.types].join(',').padEnd(25)} ${w ? w : 'MISSING'}`);
}
const unused = Object.keys(LOAD_TEXT).filter((k) => !seen.has(k));
if (unused.length) console.log(`table entries no flight uses (kept for other data): ${unused.join(', ')}`);
console.log(bad ? `FAIL: ${bad} load value(s) without wording` : 'ok: every load value has wording');
process.exit(bad ? 1 : 0);
