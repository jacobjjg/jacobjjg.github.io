// Aircraft-quality check: frame-to-frame smoothness of what the aircraft renderer is fed (renderer-free).
//   node --import ./tools/node-three.mjs tools/acq-jitter.mjs [--from 07:50] [--to 08:12] [--fps 24] [--top 25] [--match w1_] [--smooth 0.12] [--snap 12]
// Samples every flight's getPosition / getQuaternion at film rate and reports the worst attitude steps (a jump of the
// angular rate between two consecutive frames) and position kinks (acceleration spikes), i.e. what would be seen as a
// twitch by a chase camera.  Exit code 1 when a flight snaps by more than --snap degrees in one frame.
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { fmtClock, T } from '../src/core/timeutil.js';
import { smoothQuaternion } from '../src/systems/aircraft/smooth.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const app = await createNodeApp({ requireTerrain: true });
const { createFleet } = await import('../src/systems/ships/fleet.js');
const fleet = await createFleet(app);
app._systems.set('ships', { fleet, hits: fleet.hits, fires: [], aaSites: [], getShip: (id) => fleet.getShip(id) });
const inst = await app.loadJSON('data/installations.json');
for (const q of inst.places) if (!app.registry.get(q.id)) app.registry.addPlace(q.id, q.name, q.lat, q.lon, q.y || 0);
const { plan } = await buildPlan(app, {});
const tA = T(arg('from', '07:50')), tB = T(arg('to', '08:12')), fps = +arg('fps', 24), dt = 1 / fps, top = +arg('top', 25), snap = +arg('snap', 12);
const match = arg('match', '');
const half = +arg('smooth', 0);      // --smooth 0.12: test what the renderer draws for near aircraft
const quat = (f, t, out) => (half > 0 ? smoothQuaternion(f, t, half, out) : f.getQuaternion(t, out));
const q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
const worst = [];
let nF = 0, nS = 0;
for (const f of plan.flights) {
  if (match && !f.id.includes(match)) continue;
  const a = Math.max(tA, f.t0), b = Math.min(tB, f.t1);
  if (b - a < 1) continue;
  nF++;
  let wPrev = null, mStep = 0, tStep = 0, mJerk = 0, tJerk = 0, mAcc = 0, tAcc = 0, phStep = '', phJerk = '';
  quat(f, a, q0); f.getPosition(a, p0); f.getPosition(a + dt, p1);
  for (let t = a + dt; t <= b; t += dt) {
    nS++;
    quat(f, t, q1);
    const ang = 2 * Math.acos(Math.min(1, Math.abs(q0.dot(q1)))) * 180 / Math.PI;      // deg this frame
    if (ang > mStep) { mStep = ang; tStep = t; phStep = f.state(t).phase; }
    if (wPrev != null) { const j = Math.abs(ang - wPrev); if (j > mJerk) { mJerk = j; tJerk = t; phJerk = f.state(t).phase; } }
    wPrev = ang; q0.copy(q1);
    f.getPosition(t + dt, p2);
    const acc = Math.hypot(p2.x - 2 * p1.x + p0.x, p2.y - 2 * p1.y + p0.y, p2.z - 2 * p1.z + p0.z) / (dt * dt) / 9.81;
    if (acc > mAcc && t + dt <= b) { mAcc = acc; tAcc = t; }
    p0.copy(p1); p1.copy(p2);
  }
  worst.push({ id: f.id, type: f.type, mStep, tStep, phStep, mJerk, tJerk, phJerk, mAcc, tAcc });
}
const sec = (t) => `${fmtClock(t)}:${(t % 60).toFixed(2).padStart(5, '0')}`;
console.log(`plan [${plan.sources}] ${plan.flights.length} flights; sampled ${nF} flights, ${nS} frames at ${fps} fps, ${fmtClock(tA)}-${fmtClock(tB)}`);
console.log('\n== LARGEST ATTITUDE STEP IN ONE FRAME (deg) ==');
for (const w of worst.slice().sort((x, y) => y.mStep - x.mStep).slice(0, top)) console.log(`${w.id.padEnd(26)} ${w.type.padEnd(5)} ${w.mStep.toFixed(2).padStart(7)} deg at ${sec(w.tStep)} (${w.phStep})   = ${(w.mStep * fps).toFixed(0)} deg/s`);
console.log('\n== LARGEST CHANGE OF THE ATTITUDE STEP BETWEEN CONSECUTIVE FRAMES (deg) - visible twitch above about 1.5 ==');
for (const w of worst.slice().sort((x, y) => y.mJerk - x.mJerk).slice(0, top)) console.log(`${w.id.padEnd(26)} ${w.type.padEnd(5)} ${w.mJerk.toFixed(2).padStart(7)} deg at ${sec(w.tJerk)} (${w.phJerk})`);
console.log('\n== LARGEST POSITION ACCELERATION (g, finite differences) ==');
for (const w of worst.slice().sort((x, y) => y.mAcc - x.mAcc).slice(0, top)) console.log(`${w.id.padEnd(26)} ${w.type.padEnd(5)} ${w.mAcc.toFixed(1).padStart(7)} g at ${sec(w.tAcc)}`);
const h = [0.5, 1.5, 3, 6, 12, 1e9], hc = h.map(() => 0);
for (const w of worst) hc[h.findIndex((x) => w.mJerk < x)]++;
console.log(`\ntwitch histogram (flights by worst frame-to-frame change of step): <0.5 deg ${hc[0]}, <1.5 ${hc[1]}, <3 ${hc[2]}, <6 ${hc[3]}, <12 ${hc[4]}, >=12 ${hc[5]}`);
const bad = worst.filter((w) => w.mJerk >= snap).length;
console.log(bad ? `FAIL ${bad} flights snap by ${snap} deg or more in one frame` : `ok   no flight snaps by ${snap} deg or more in one frame`);
process.exit(bad ? 1 : 0);
