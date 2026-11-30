// sh7: probe ship states (speed, pitch, roll) at given sim times.  node --import ./tools/node-three.mjs tools/sh7-probe.mjs id t0 t1 step
import { createNodeApp } from './node-env.mjs';
import { createFleet } from '../src/systems/ships/fleet.js';
import { T } from '../src/core/timeutil.js';
const [id = 'akagi', a = '10:09:52', b = '10:10:04', st = '1'] = process.argv.slice(2);
const app = await createNodeApp();
const fleet = await createFleet(app);
const e = fleet.byId.get(id);
const t0 = typeof a === 'string' && a.includes(':') ? T(a) : +a, t1 = b.includes(':') ? T(b) : +b;
for (let t = t0; t <= t1 + 1e-6; t += +st) { const s = e.state(t); console.log(t.toFixed(1), 'kn', (s.speedKn ?? s.speed / 0.5144).toFixed(2), 'hdg', s.heading.toFixed(1), 'pitch', s.pitch.toFixed(2), 'roll', s.roll.toFixed(2)); }
if (process.env.FULL) { const s = e.state(t0); console.log(JSON.stringify(s)); console.log('rec state', JSON.stringify(e.rec.state).slice(0, 900), 'capsize', JSON.stringify(e.rec.capsize), 'variants', JSON.stringify(e.rec.variants).slice(0, 400)); }
