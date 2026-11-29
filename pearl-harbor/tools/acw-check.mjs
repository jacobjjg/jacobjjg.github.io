// Node check of the weapons logic (src/systems/weapons/logic.js) against the battle plan.
//   node --import ./tools/node-three.mjs tools/acw-check.mjs [--battle demo|wave1,...]
// Prints tables (flak bursts alive per minute, tracer rounds per chunk, strafe strikes, wakes) and asserts invariants:
// determinism / statelessness, bursts above the ground and in range, misses dominate, nothing fires at activity 0.
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { fmtClock, T } from '../src/core/timeutil.js';
import * as L from '../src/systems/weapons/logic.js';

const arg = (k, d) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : d; };
const app = await createNodeApp();
const { plan } = await buildPlan(app, { mode: arg('battle', undefined) });
let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log(`  FAIL ${msg}`); } else console.log(`  ok   ${msg}`); };
const mk = () => ({ app, plan, targets: new L.Targets(plan), cull: null });

console.log(`plan [${plan.sources}] flights ${plan.flights.length}, aa sites ${plan.aa.length}, strafes ${plan.strafes.length}, ordnance ${plan.ordnance.length}`);
const ctx = mk(), sites = L.makeSites(plan.aa);
const heavy = sites.filter((s) => s.gun.heavy), light = sites.filter((s) => !s.gun.heavy);
console.log(`sites: ${heavy.length} heavy (${heavy.map((s) => s.site.caliber).join(' ')}), ${light.length} light`);

// ---- flak ----------------------------------------------------------------------------------------------------
const tA = Math.min(...sites.map((s) => s.tOn), plan.t1) - 120, tB = Math.max(...sites.map((s) => s.tOff), plan.t0) + 120;
console.log('\n== FLAK BURSTS ALIVE (per minute) ==');
let peak = 0, peakT = 0, total = 0, low = 0, far = 0;
const miss = [];
const p = new THREE.Vector3();
for (let t = Math.floor(tA / 60) * 60; t <= tB; t += 60) {
  let n = 0;
  L.flakVisible(ctx, sites, t, 0, () => n++);
  if (n > peak) { peak = n; peakT = t; }
  if (n) console.log(`${fmtClock(t)}  ${String(n).padStart(5)}  ${'#'.repeat(Math.min(100, Math.ceil(n / 4)))}`);
}
for (const S of heavy) for (let w = Math.floor(tA / L.WIN); w <= Math.floor(tB / L.WIN); w++) for (const b of L.flakWindow(ctx, S, w)) {
  total++;
  const g = Math.max(0, app.height.at(b.x, b.z));
  if (b.y < g + L.FLAK_ERR.minAlt - 0.01) low++;
  if (Math.hypot(b.x - b.mx, b.y - b.my, b.z - b.mz) > S.gun.range * 1.6) far++;
  let dm = 1e9;
  for (const f of plan.flights) { if (f.side === (S.site.side || 'us') || b.t < f.t0 || b.t > f.t1) continue; f.getPosition(b.t, p); dm = Math.min(dm, Math.hypot(p.x - b.x, p.y - b.y, p.z - b.z)); }
  miss.push(dm);
}
miss.sort((a, b) => a - b);
const pct = (q) => (miss.length ? miss[Math.floor(q * (miss.length - 1))].toFixed(0) : '-');
console.log(`total bursts ${total}; peak ${peak} alive at ${fmtClock(peakT)}; miss distance to the nearest enemy aircraft: p10 ${pct(0.1)} m, median ${pct(0.5)} m, p90 ${pct(0.9)} m; within 15 m: ${miss.filter((d) => d < 15).length}`);
ok(low === 0, 'every burst is above the ground / water clearance');
ok(far === 0, 'every burst is within 1.6 x gun range of its gun');
ok(!miss.length || miss[Math.floor(0.5 * (miss.length - 1))] > 30, 'most bursts miss (median miss distance > 30 m)');
{ let early = 0; L.flakVisible(ctx, sites, tA + 60, 0, () => early++); ok(early === 0, 'no bursts before the guns open fire'); }
// statelessness: a fresh context asked in a different order gives the same bursts
{
  const c2 = mk(), s2 = L.makeSites(plan.aa), a = [], b = [];
  const tq = peakT || T('08:00');
  L.flakVisible(c2, s2, tq + 200, 0, () => {}); L.flakVisible(c2, s2, tq - 300, 0, () => {});
  L.flakVisible(c2, s2, tq, 0, (x) => b.push(x.x, x.y, x.z, x.t));
  L.flakVisible(ctx, sites, tq, 0, (x) => a.push(x.x, x.y, x.z, x.t));
  ok(a.length === b.length && a.every((v, i) => v === b[i]), `stateless: ${a.length / 4} bursts at ${fmtClock(tq)} identical from a fresh context visited in another order`);
}

// ---- tracers ---------------------------------------------------------------------------------------------------
console.log('\n== TRACERS (rounds / flashes per 1 s chunk, sampled every 20 s) ==');
const cam = new THREE.Vector3(0, 100, 0);
let maxR = 0, nan = 0, down = 0;
for (let t = Math.floor(tA / 20) * 20; t <= tB; t += 20) {
  const ch = [];
  for (const S of sites) L.aaChunk(ctx, S, t, ch);
  const nAA = ch.length / L.REC;
  L.airChunk(ctx, t, cam, 1e9, ch);
  let r = 0, f = 0;
  for (let i = 0; i < ch.length; i += L.REC) {
    for (let k = 0; k < L.REC; k++) if (!Number.isFinite(ch[i + k])) nan++;
    if (Math.hypot(ch[i + 4], ch[i + 5], ch[i + 6]) > 1) { r++; if (i / L.REC < nAA && ch[i + 5] < 0) down++; } else f++;
    if (ch[i + 3] < t - 1e-6 || ch[i + 3] >= t + L.CHUNK + 1e-6) nan++;
  }
  maxR = Math.max(maxR, r);
  if (r + f && (t % 60 === 0 || r > 0 && nAA === 0)) console.log(`${fmtClock(t, true)}  rounds ${String(r).padStart(4)}  flashes ${String(f).padStart(4)}  (aa records ${nAA})`);
}
ok(nan === 0, 'tracer records are finite and inside their chunk');
ok(down === 0, 'AA guns never fire below the horizontal');
{ const a = [], b = []; const c2 = mk(), s2 = L.makeSites(plan.aa); const tq = (peakT || T('08:00')) + 3;
  for (const S of sites) L.aaChunk(ctx, S, tq, a); for (const S of s2) L.aaChunk(c2, S, tq, b);
  L.airChunk(ctx, tq, cam, 1e9, a); L.airChunk(c2, tq, cam, 1e9, b);
  ok(a.length === b.length && a.every((v, i) => v === b[i]), `stateless: ${a.length / L.REC} tracer records at ${fmtClock(tq, true)} identical from a fresh context`); }

// ---- strafes ---------------------------------------------------------------------------------------------------
console.log('\n== STRAFE STRIKES ==');
let nStrafeRounds = 0;
for (const s of plan.strafes.slice(0, 12)) {
  const k = L.strafeStrikes(app, s), dust = k.filter((x) => x.kind === 1).length;
  const ch = []; for (let c = Math.floor(s.t0); c <= Math.floor(s.t1); c++) L.airChunk(ctx, c, cam, 1e9, ch);
  let own = 0; for (let i = 0; i < ch.length; i += L.REC) if (ch[i + 8] === 0 && Math.hypot(ch[i + 4], ch[i + 5], ch[i + 6]) > 1) own++;
  nStrafeRounds += own;
  console.log(`${s.id.padEnd(24)} ${fmtClock(s.t0, true)} ${(s.t1 - s.t0).toFixed(1)} s  ${Math.hypot(s.p1[0] - s.p0[0], s.p1[2] - s.p0[2]).toFixed(0)} m  strikes ${k.length} (dust ${dust}, splash ${k.length - dust})  tracers in the air ${own}`);
  ok(k.every((x) => x.t >= s.t0 && x.t <= s.t1 + 0.1), `${s.id}: strikes inside the burst`);
}
if (plan.strafes.length) ok(nStrafeRounds > 0, 'strafes produce tracers');

// ---- wakes -----------------------------------------------------------------------------------------------------
console.log('\n== WAKES (entities under way, sampled every 2 min) ==');
const src = L.wakeSources(app.registry);
console.log(`${src.length} wake sources: ${src.map((e) => e.id).slice(0, 12).join(', ')}${src.length > 12 ? ' ...' : ''}`);
for (const e of src) {
  const tr = new L.WakeTrack(e, 30, 6), tr2 = new L.WakeTrack(e, 30, 6), spans = [];
  let on = null, same = true;
  for (let t = plan.t0; t <= plan.t1; t += 30) {
    const m = tr.update(t);
    if (m && on == null) on = t; if (!m && on != null) { spans.push(`${fmtClock(on, true)}-${fmtClock(t, true)}`); on = null; }
  }
  if (on != null) spans.push(`${fmtClock(on, true)}-end`);
  // incremental (K -> K + 1) and from-scratch sampling agree
  const tq = plan.t0 + 600; tr2.update(tq - 6); tr2.update(tq); const tr3 = new L.WakeTrack(e, 30, 6); tr3.update(tq);
  for (let i = 0; i < 30; i++) if (tr2.x[i] !== tr3.x[i] || tr2.z[i] !== tr3.z[i]) same = false;
  if (spans.length) console.log(`${e.id.padEnd(22)} wake during ${spans.slice(0, 6).join(', ')}`);
  if (!same) ok(false, `${e.id}: incremental wake sampling differs from a fresh one`);
}
ok(true, 'wake sampling: incremental update equals a fresh evaluation');

// ---- torpedoes --------------------------------------------------------------------------------------------------
console.log('\n== TORPEDO RUNS ==');
for (const o of plan.ordnance.filter((x) => x.kind === 'torpedo').slice(0, 12)) {
  const a = o.getPosition(o.tw, new THREE.Vector3()), b = o.getPosition(o.t1, new THREE.Vector3());
  const run = Math.hypot(b.x - a.x, b.z - a.z), kn = run / Math.max(0.1, o.t1 - o.tw) / 0.514444;
  let land = 0; for (let u = 0; u <= 1; u += 0.05) { const x = a.x + (b.x - a.x) * u, z = a.z + (b.z - a.z) * u; if (!app.height.isWater(x, z)) land++; }
  console.log(`${o.id.padEnd(22)} drop ${fmtClock(o.t0, true)} entry +${(o.tw - o.t0).toFixed(1)} s  run ${run.toFixed(0)} m in ${(o.t1 - o.tw).toFixed(0)} s (${kn.toFixed(0)} kn)  ${o.result}${land ? `  [track crosses land at ${land}/21 samples]` : ''}`);
}
console.log(fails ? `\n${fails} CHECK(S) FAILED` : '\nWEAPONS LOGIC OK');
process.exit(fails ? 1 : 0);
