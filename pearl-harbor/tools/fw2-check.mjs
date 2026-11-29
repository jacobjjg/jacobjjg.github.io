#!/usr/bin/env node
// fw2 check (effects / weapons second pass), renderer-free:
//   node --import ./tools/node-three.mjs tools/fw2-check.mjs
// - flak aimed through plan.aaAim: bursts sit near, behind and below the aircraft tracked (shore batteries; ship-mounted sites
//   need the ships' entities, absent in node)
// - light AA tracers aim at real aircraft
// - impacts placed where they fall: dry dock (fake ocean with the dock of data/ships.json), land under water records
// - ramming has a recipe without light / fire; unknown kinds draw nothing; every plan Impact kind has a sound
// - the burning-oil drift path is on water and the lead patch reaches California at 10:00
import * as THREE from 'three';
import fs from 'node:fs';
import { createNodeApp } from './node-env.mjs';
import pre from './w2-pre.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import * as WL from '../src/systems/weapons/logic.js';
import fx from '../src/systems/fx/index.js';
import { buildImpact } from '../src/systems/fx/explosions.js';
import { impactSound } from '../src/systems/audio/logic.js';
import { T, fmtClock } from '../src/core/timeutil.js';

let fails = 0;
const ok = (c, m) => { if (!c) fails++; console.log(`  ${c ? 'ok  ' : 'FAIL'}  ${m}`); return c; };
const app = await createNodeApp({ requireTerrain: true });
await pre(app);
const { plan } = await buildPlan(app, {});
const DEG = Math.PI / 180;

// ---- a fake ocean with Dry Dock No. 1 (same rectangle and schedule the ships system hands the ocean) ----------------------
const ships = JSON.parse(fs.readFileSync(new URL('../data/ships.json', import.meta.url)));
const dk = ships.docks[0], a = dk.axisDeg * DEG, sh = -2.75;
const rect = { x: dk.x + Math.sin(a) * sh, z: dk.z - Math.cos(a) * sh, fx: Math.sin(a), fz: -Math.cos(a), L: dk.length - 0.5, W: dk.width + 5 };
const keys = dk.water.map((k) => [T(k[0]), k[1]]);
const level = (t) => { if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const p = keys[i - 1], q = keys[i]; return p[1] + (q[1] - p[1]) * (t - p[0]) / (q[0] - p[0]); } return keys[keys.length - 1][1]; };
const ocean = { dryLevelAt(x, z, t) { const dx = x - rect.x, dz = z - rect.z; return Math.abs(dx * rect.fx + dz * rect.fz) < rect.L / 2 && Math.abs(dx * rect.fz - dz * rect.fx) < rect.W / 2 ? level(t) : null; } };
const get0 = app.getSystem ? app.getSystem.bind(app) : () => null;
app.getSystem = (id) => (id === 'ocean' ? ocean : get0(id));
app.plan = plan;

console.log('\n== FLAK AIMED THROUGH plan.aaAim (shore batteries) ==');
const ctx = { app, plan, targets: new WL.Targets(plan), cull: null };
const sites = WL.makeSites(plan.aa);
const P = new THREE.Vector3(), V = new THREE.Vector3();
const rows = [];
for (const S of sites) {
  if (!S.gun.heavy || S.site.attach) continue;
  for (let w = Math.floor(T('07:55') / WL.WIN); w < Math.floor(T('09:45') / WL.WIN); w++) {
    for (const b of WL.flakWindow(ctx, S, w)) {
      if (!b.target) continue;
      const f = plan.flightById.get(b.target); f.getPosition(b.t, P); f.getVelocity(b.t, V);
      const dx = b.x - P.x, dy = b.y - P.y, dz = b.z - P.z, sp = Math.hypot(V.x, V.y, V.z) || 1;
      rows.push({ t: b.t, d: Math.hypot(dx, dy, dz), along: (dx * V.x + dy * V.y + dz * V.z) / sp, dy, alt: P.y });
    }
  }
}
const med = (arr) => { const s = arr.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : NaN; };
const early = rows.filter((r) => r.t < T('08:30')), late = rows.filter((r) => r.t >= T('09:00'));
for (const [name, R] of [['until 08:30', early], ['from 09:00', late]]) {
  console.log(`  ${name.padEnd(12)} bursts ${String(R.length).padStart(4)}  median miss ${med(R.map((r) => r.d)).toFixed(0)} m  median along-track ${med(R.map((r) => r.along)).toFixed(0)} m  median dy ${med(R.map((r) => r.dy)).toFixed(0)} m`);
}
ok(rows.length > 20, `shore heavy guns fire at the aircraft aaAim gives (${rows.length} aimed bursts)`);
if (early.length > 10) ok(med(early.map((r) => r.along)) < -40 && med(early.map((r) => r.dy)) < 0, 'early bursts trail behind and below their target');
else console.log('  (no shore-battery bursts before 08:30: the ship-mounted guns that fire then need the ships system, absent in node)');
ok(late.length > 10 && med(late.map((r) => r.along)) < 0 && med(late.map((r) => r.dy)) < 0 && med(late.map((r) => r.d)) < 150, 'second-wave bursts cluster behind and a little below their target, median miss under 150 m');

console.log('\n== LIGHT AA TRACERS (shore .50s, 08:00-08:15) ==');
let rounds = 0, near = 0;
for (const S of sites) {
  if (S.gun.heavy || S.site.attach || S.site.caliber !== '.50') continue;
  for (let c = T('08:00'); c < T('08:15'); c++) {
    const out = []; WL.aaChunk(ctx, S, c, out);
    for (let i = 0; i < out.length; i += WL.REC) {
      if (out[i + 9] === WL.COLOR.FLASH) continue;
      rounds++;
      const aim = plan.aaAim(S.site, c); if (!aim) continue;
      const vx = out[i + 4], vy = out[i + 5], vz = out[i + 6], sp = Math.hypot(vx, vy, vz);
      const tx = aim.pos.x - out[i], ty = aim.pos.y - out[i + 1], tz = aim.pos.z - out[i + 2], d = Math.hypot(tx, ty, tz);
      const ang = Math.acos(Math.min(1, (tx * vx + ty * vy + tz * vz) / (d * sp))) / DEG;
      if (ang < 12) near++;
    }
  }
}
ok(rounds > 50 && near / rounds > 0.8, `tracers point at the tracked aircraft (${near} of ${rounds} within 12 deg of its position)`);

console.log('\n== IMPACTS WHERE THEY FALL ==');
fx.app = app;
const inDock = [rect.x, rect.z];
const p1 = fx._placeImpact({ id: 'x1', t: T('09:07'), kind: 'bomb_water', pos: [inDock[0], 0, inDock[1]], surface: 'water', size: 1 });
ok(p1.kind === 'bomb_ground' && p1.pos[1] < -9, `bomb_water in the dry dock at 09:07 -> ${p1.kind} at y ${p1.pos[1].toFixed(1)} (dock floor)`);
const p2 = fx._placeImpact({ id: 'x2', t: T('09:40'), kind: 'bomb_water', pos: [inDock[0], 0, inDock[1]], surface: 'water', size: 1 });
ok(p2.kind === 'bomb_water' && p2.pos[1] > -9 && p2.pos[1] < 0 && p2._waterY === p2.pos[1], `bomb_water in the flooding dock at 09:40 -> water at ${p2.pos[1].toFixed(1)} m`);
const i231 = plan.impacts.find((i) => i.id === 'imp_0231'), q231 = i231 && fx._placeImpact(i231);
ok(!i231 || (q231.kind === 'bomb_ground' && q231.pos[1] > 2), `imp_0231 (bomb_water record on the dock coping) -> ${q231 && q231.kind} at y ${q231 && q231.pos[1].toFixed(1)}`);
const i230 = plan.impacts.find((i) => i.id === 'imp_0230'), q230 = i230 && fx._placeImpact(i230);
ok(!i230 || q230.pos[1] > 2, `imp_0230 (bomb_ground at y 0 on 3.4 m ground) drawn at y ${q230 && q230.pos[1].toFixed(1)}`);
let wetDry = 0;
for (const imp of plan.impacts) { const q = fx._placeImpact(imp); const lv = ocean.dryLevelAt(q.pos[0], q.pos[2], imp.t); if (lv != null && lv < -10 && /water|shell|depth/.test(q.kind)) wetDry++; }
ok(wetDry === 0, `no plan impact makes a water effect in the dry dock (${wetDry})`);
const conv = plan.impacts.filter((i) => /water|shell|depth/.test(i.kind) && fx._placeImpact(i).kind === 'bomb_ground').map((i) => i.id);
console.log(`  water records drawn as ground bursts (on land all round): ${conv.length} ${conv.slice(0, 8).join(' ')}`);
ok(conv.length <= 4, 'only a handful of water records are moved to land');

console.log('\n== RAMMING / UNKNOWN KINDS / SOUNDS ==');
const ram = plan.impacts.find((i) => i.kind === 'ramming');
const br = ram && buildImpact(ram, { floorY: 0, seed: 1, waterY: 0 });
ok(!!br && br.emitters.length > 0 && !br.light && br.emitters.every((e) => !e.heat && !(e.emis && (e.emis[0] || e.emis[1]))), `ramming ${ram && ram.id} ${ram && fmtClock(ram.t, true)}: spray / foam only (${br && br.emitters.length} emitters, no light, no flame)`);
ok(buildImpact({ kind: 'nonsense', t: 0, pos: [0, 0, 0] }, { floorY: 0, seed: 0 }) === null, 'an unknown Impact kind draws nothing');
const kinds = [...new Set(plan.impacts.map((i) => i.kind))];
for (const k of kinds) { const m = impactSound(k, 1, 'water', 'x'); if (k === 'ramming') ok(m.buffer === 'crash_water' && m.rate < 0.8, 'ramming sounds as a hull collision (crash_water, low)'); }
ok(kinds.every((k) => ['magazine_explosion', 'torpedo_hit', 'bomb_water', 'shell_splash', 'depth_charge', 'aircraft_crash', 'bomb_ground', 'bomb_hit', 'ramming'].includes(k)), `every plan Impact kind has an explicit sound (${kinds.join(' ')})`);

console.log('\n== BURNING OIL DRIFT ==');
const D = fx.OIL_DRIFT, src = plan.fires.find((f) => f.id === D.source);
ok(!!src, `source fire ${D.source} in the plan`);
let land = 0;
for (let i = 0; i < D.path.length - 1; i++) for (let u = 0; u <= 1; u += 0.02) for (const off of [-D.radius - 16, 0, D.radius + 16]) {
  const ax = D.path[i][0], az = D.path[i][1], bx = D.path[i + 1][0], bz = D.path[i + 1][1], l = Math.hypot(bx - ax, bz - az);
  const x = ax + (bx - ax) * u - (bz - az) / l * off, z = az + (bz - az) * u + (bx - ax) / l * off;
  if (!app.height.isWater(x, z)) land++;
}
ok(land === 0, `the drift path and its patches (+-${D.radius + 16} m) are on water (${land} land samples)`);
const ex = [];
fx.app = app;
const fires = plan.fires.slice();
// buildOilDrift is internal: re-derive through _bindPlan's output
fx.field = { groups: [], removeGroup() {}, freeRows: [] }; fx._planFires = []; fx._planImpacts = new Map(); fx._planExtra = []; fx._user = new Map();
try { fx._bindPlan(plan); } catch (e) { }
const drift = fx._planFires.map((r) => r.fire).filter((f) => f.drift);
ok(drift.length === D.release.length, `${drift.length} drifting patches`);
const lead = drift[0], last = lead && lead.path[lead.path.length - 1];
ok(!!lead && Math.abs(last[0] - T('10:00')) < 60, `lead patch reaches California's berth at ${lead && fmtClock(last[0], true)}`);
console.log(fails ? `\n${fails} FAILED` : '\nFW2 CHECK OK');
process.exit(fails ? 1 : 0);
