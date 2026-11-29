#!/usr/bin/env node
// Flight kinematics audit (renderer-free): every flight sampled at film rate over its whole life (or a window).
//   node --import ./tools/node-three.mjs tools/bt2-jitter.mjs [--from 07:40 --to 09:50] [--fps 24] [--top 20] [--match w1_] [--list] [--json FILE]
// Reports, per aircraft type and for the worst flights:
//   * position acceleration by second differences (g)  - a one-frame velocity step of dv shows as dv * fps
//   * roll rate (deg/s) and roll acceleration (deg/s^2) from the bank angle of getQuaternion
//   * "twitch": the largest change of the whole attitude step between consecutive frames (deg)
// Samples in the 'crashing' phase (aircraft hit and falling) are ranked separately.
// Limits (exit code 1 when exceeded outside crashes): fighters and dive bombers 9 g, others 4 g.
import fs from 'node:fs';
import * as THREE from 'three';
import { buildNodePlan, val, flag, clock, T } from './bt2-lib.mjs';

const { plan, cpuMs } = await buildNodePlan();
const fps = +val('fps', 24), dt = 1 / fps, top = +val('top', 20), match = val('match', '');
const tA = val('from') ? T(val('from')) : -Infinity, tB = val('to') ? T(val('to')) : Infinity;
const AGILE = new Set(['a6m', 'p40', 'p36', 'f4f', 'd3a', 'sbd', 'sb2u']);
const gLimit = (type) => (AGILE.has(type) ? 9 : 4);
const q = new THREE.Quaternion(), qp = new THREE.Quaternion(), p0 = new THREE.Vector3(), p1 = new THREE.Vector3(), p2 = new THREE.Vector3();
const R = new THREE.Vector3(), U = new THREE.Vector3();
const bankOf = (qq) => { R.set(1, 0, 0).applyQuaternion(qq); U.set(0, 1, 0).applyQuaternion(qq); return Math.atan2(-R.y, U.y) * 180 / Math.PI; };
const where = (f, t) => {
  let join = '';
  for (const s of f.segs) if (s.t0 > t - 2.5 * dt && s.t0 < t + 2.5 * dt && s.t0 > f.t0) join = ` JOIN@${clock(s.t0)}`;
  return `${f.state(t).phase}/${f.segKindAt(t - dt)}>${f.segKindAt(t + dt)}${join}`;
};
const rows = [];
let nS = 0;
const w0 = performance.now();
for (const f of plan.flights) {
  if (match && !f.id.includes(match)) continue;
  const a = Math.max(tA, f.t0), b = Math.min(tB, f.t1);
  if (b - a < 1) continue;
  const r = { id: f.id, type: f.type, g: 0, tg: 0, gc: 0, tgc: 0, roll: 0, troll: 0, racc: 0, tracc: 0, tw: 0, ttw: 0, over: 0 };
  const lim = gLimit(f.type) * 9.80665 * dt * dt;
  f.getPosition(a, p0); f.getPosition(a + dt, p1); f.getQuaternion(a, qp);
  let bPrev = bankOf(qp), ratePrev = null, angPrev = null;
  const n = Math.floor((b - a) / dt);
  for (let i = 1; i < n; i++) {
    const t = a + i * dt;
    nS++;
    f.getPosition(t + dt, p2);
    const d2 = Math.hypot(p2.x - 2 * p1.x + p0.x, p2.y - 2 * p1.y + p0.y, p2.z - 2 * p1.z + p0.z);
    if (d2 > r.g * 9.80665 * dt * dt || d2 > lim) {
      const g = d2 / (dt * dt) / 9.80665, ph = f.phaseAt(t), crashing = ph === 'crashing' || (ph === 'deck' && !flag('deck'));      // (on deck: the ship's own motion, ranked with the crashes unless --deck)
      if (crashing) { if (g > r.gc) { r.gc = g; r.tgc = t; } }
      else { if (g > r.g) { r.g = g; r.tg = t; } if (d2 > lim) r.over++; }
    }
    p0.copy(p1); p1.copy(p2);
    f.getQuaternion(t, q);
    const bk = bankOf(q);
    let db = bk - bPrev; if (db > 180) db -= 360; else if (db < -180) db += 360;
    const rate = db * fps, ang = 2 * Math.acos(Math.min(1, Math.abs(q.dot(qp)))) * 180 / Math.PI;
    if (Math.abs(q.x * qp.x + q.y * qp.y + q.z * qp.z + q.w * qp.w) > 0.02 && Math.abs(U.y) > 0.2) {   // (bank is undefined near the vertical)
      if (Math.abs(rate) > r.roll && f.phaseAt(t) !== 'crashing') { r.roll = Math.abs(rate); r.troll = t; }
      if (ratePrev != null) { const ra = Math.abs(rate - ratePrev) * fps; if (ra > r.racc && f.phaseAt(t) !== 'crashing') { r.racc = ra; r.tracc = t; } }
      ratePrev = rate;
    } else ratePrev = null;
    if (angPrev != null) { const j = Math.abs(ang - angPrev); if (j > r.tw && f.phaseAt(t) !== 'crashing') { r.tw = j; r.ttw = t; } }
    angPrev = ang; bPrev = bk; qp.copy(q);
  }
  rows.push(r);
}
const fl = (id) => plan.flightById.get(id);
console.log(`plan [${plan.sources}] ${plan.flights.length} flights built in ${cpuMs.toFixed(0)} ms CPU; ${rows.length} flights, ${(nS / 1e6).toFixed(1)} M samples at ${fps} fps, ${Number.isFinite(tA) ? clock(tA) : 'whole life'}${Number.isFinite(tB) ? ' - ' + clock(tB) : ''} (${((performance.now() - w0) / 1000).toFixed(0)} s)`);
console.log('\n== WORST PER TYPE (outside crashes) ==');
console.log('type   flights  accel g  (limit)  flight / time / where                                             roll deg/s   roll acc deg/s2   twitch deg');
const types = [...new Set(rows.map((r) => r.type))].sort();
const perType = {};
for (const ty of types) {
  const rs = rows.filter((r) => r.type === ty);
  const mg = rs.reduce((x, y) => (y.g > x.g ? y : x)), mr = rs.reduce((x, y) => (y.roll > x.roll ? y : x)), ma = rs.reduce((x, y) => (y.racc > x.racc ? y : x)), mt = rs.reduce((x, y) => (y.tw > x.tw ? y : x));
  perType[ty] = { flights: rs.length, g: +mg.g.toFixed(2), gFlight: mg.id, gAt: clock(mg.tg), roll: +mr.roll.toFixed(0), rollFlight: mr.id, rollAt: clock(mr.troll), rollAcc: +ma.racc.toFixed(0), twitch: +mt.tw.toFixed(2), over: rs.filter((r) => r.over).length };
  console.log(`${ty.padEnd(6)} ${String(rs.length).padStart(5)}  ${mg.g.toFixed(2).padStart(7)}  (${gLimit(ty)})    ${`${mg.id} ${clock(mg.tg)} ${where(fl(mg.id), mg.tg)}`.padEnd(66)} ${mr.roll.toFixed(0).padStart(5)} ${mr.id.slice(0, 22).padEnd(22)} ${ma.racc.toFixed(0).padStart(6)}   ${mt.tw.toFixed(2).padStart(6)}`);
}
const list = (title, key, tkey, fmt, n = top) => {
  console.log(`\n== ${title} ==`);
  for (const r of rows.slice().sort((x, y) => y[key] - x[key]).slice(0, n)) if (r[key] > 0) console.log(`${r.id.padEnd(28)} ${r.type.padEnd(5)} ${fmt(r[key]).padStart(8)} at ${clock(r[tkey])}  ${where(fl(r.id), r[tkey])}`);
};
list('LARGEST POSITION ACCELERATION (g), outside crashes', 'g', 'tg', (x) => x.toFixed(1));
list('LARGEST ROLL RATE (deg/s)', 'roll', 'troll', (x) => x.toFixed(0));
list('LARGEST ROLL ACCELERATION (deg/s^2)', 'racc', 'tracc', (x) => x.toFixed(0));
list('LARGEST TWITCH (change of the attitude step between frames, deg)', 'tw', 'ttw', (x) => x.toFixed(2));
list('WHILE CRASHING OR ON DECK: largest position acceleration (g) - documented hits and falls; ship motion under parked aircraft', 'gc', 'tgc', (x) => x.toFixed(1), 12);
const bad = rows.filter((r) => r.over);
if (flag('list')) { console.log('\n== EVERY FLIGHT ABOVE ITS LIMIT =='); for (const r of bad.sort((x, y) => y.g - x.g)) console.log(`${r.id.padEnd(28)} ${r.type.padEnd(5)} ${r.g.toFixed(1).padStart(7)} g at ${clock(r.tg)} (${r.over} samples)  ${where(fl(r.id), r.tg)}`); }
if (val('json')) fs.writeFileSync(val('json'), JSON.stringify({ fps, perType, rows }, null, 1));
console.log(bad.length ? `\nFAIL ${bad.length} flights exceed their acceleration limit (9 g fighters / dive bombers, 4 g others) outside crashes` : '\nok   no flight exceeds its acceleration limit (9 g fighters / dive bombers, 4 g others) outside crashes');
process.exit(bad.length ? 1 : 0);
