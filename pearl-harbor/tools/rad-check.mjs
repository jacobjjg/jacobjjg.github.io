#!/usr/bin/env node
// Radar system check: prints the station, plot, contact and antenna tables and asserts the invariants
// against research/warnings.json.   node --import ./tools/node-three.mjs tools/rad-check.mjs [--json out.json]
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import { createNodeApp, ROOT } from './node-env.mjs';
import { createRadarLogic } from '../src/systems/radar/logic.js';
import { T, fmtClock } from '../src/core/timeutil.js';
import { toWorld, toLatLon, MILE, bearingDistance } from '../src/core/geo.js';
import { TimedPath, angleDiff } from '../src/core/math.js';
import { buildSiteStatic } from '../src/systems/radar/site.js';

const app = await createNodeApp();
const data = await app.loadJSON('data/radar.json');
const research = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/warnings.json'), 'utf8'));
const L = createRadarLogic(app, data);

let failures = 0;
const ok = (cond, msg) => { if (!cond) { failures++; console.log(`  FAIL  ${msg}`); } else console.log(`  ok    ${msg}`); };
const f = (v, d = 1, w = 0) => (v == null || Number.isNaN(v) ? '-' : v.toFixed(d)).padStart(w);
const pad = (s, w) => String(s).padEnd(w);

console.log(`terrain: ${L.realTerrain ? 'real rasters' : 'NOT AVAILABLE (heights read 0, site search skipped)'}`);

// ---- stations ---------------------------------------------------------------------------------
console.log('\nSTATIONS');
console.log('id            entity              x (m)    z (m)   ground  moved  status      on air (HST)');
for (const s of L.stations) {
  const wins = s.onAir.map((w) => `${fmtClock(w.t0)}-${fmtClock(w.t1 - 1)}${w.basis === 'recorded' ? '' : '*'}`).join(', ') || '(never counted)';
  console.log(`${pad(s.id, 13)} ${pad(s.entityId, 18)} ${f(s.pos.x, 0, 7)} ${f(s.pos.z, 0, 8)} ${f(s.groundY, 1, 7)} ${f(s.movedM, 0, 6)}  ${pad(s.status, 11)} ${wins}`);
  if (L.realTerrain) {
    ok(!app.height.isWater(s.pos.x, s.pos.z) && s.groundY > 2, `${s.id} stands on dry land (${f(s.groundY, 1)} m)`);
    ok(s.movedM <= s.uncertaintyM + 1, `${s.id} placed within its stated uncertainty (${f(s.movedM, 0)} of ${s.uncertaintyM} m)`);
    ok(s.siteOk, `${s.id} footprint is level enough`);
  }
}
console.log('  (* = interpolated operating period)');
if (L.realTerrain) ok(Math.abs(L.opana.groundY - 162) < 8, `Opana ground height ${f(L.opana.groundY, 1)} m is close to the recorded 162 m (532 ft)`);
console.log(`info_center   ${pad(L.infoCenter.entityId, 18)} ${f(L.infoCenter.pos.x, 0, 7)} ${f(L.infoCenter.pos.z, 0, 8)} ${f(L.infoCenter.pos.y, 1, 7)}`);

// geometry cross-checks against the research (bearings/distances from Opana)
const O = L.opana.pos;
const geoRef = research.opanaGeometry.bearingsFromOpana;
const ariz = toWorld(21.3650, -157.9500);    // Arizona memorial, approx
const bdA = bearingDistance(O.x, O.z, ariz.x, ariz.z);
const bdIC = bearingDistance(O.x, O.z, L.infoCenter.pos.x, L.infoCenter.pos.z);
console.log(`\nOpana -> Pearl Harbor (Arizona): ${f(bdA.bearing, 1)} deg, ${f(bdA.distance / MILE, 1)} mi   (research ${geoRef.pearlHarborArizona.bearingDeg} deg, ${geoRef.pearlHarborArizona.distanceMi} mi)`);
console.log(`Opana -> Information Center:     ${f(bdIC.bearing, 1)} deg, ${f(bdIC.distance / MILE, 1)} mi   (research ${geoRef.fortShafterInformationCenter.bearingDeg} deg, ${geoRef.fortShafterInformationCenter.distanceMi} mi)`);
ok(Math.abs(bdA.distance / MILE - geoRef.pearlHarborArizona.distanceMi) < 0.6 && Math.abs(angleDiff(bdA.bearing, geoRef.pearlHarborArizona.bearingDeg)) < 1.5, 'Opana -> Pearl Harbor geometry agrees with the research');
ok(Math.abs(bdIC.distance / MILE - geoRef.fortShafterInformationCenter.distanceMi) < 0.6, 'Opana -> Information Center distance agrees with the research');

// ---- plots ------------------------------------------------------------------------------------
console.log('\nOPANA PLOTS  (world: x east, z south, metres; plotted on the sea surface)');
console.log('id          time   range   brg     x (m)      z (m)       lat       lon    basis(range/brg)        vs research pos');
const resByT = new Map(research.opanaPlots.map((p) => [p.t, p]));
for (const p of L.plots) {
  const r = resByT.get(p.clock);
  let cmp = '';
  if (r && r.lat != null) {
    const w = toWorld(r.lat, r.lon);
    const dKm = Math.hypot(w.x - p.pos.x, w.z - p.pos.z) / 1000;
    cmp = `${f(dKm, 2)} km`;
    if (p.track === 'wave1' && !p.timeDoubtful) ok(dKm < 2.5, `plot ${p.clock}: world position within 2.5 km of the research's great-circle position (${f(dKm, 2)} km)`);
    if (p.rangeBasis === 'recorded') ok(r.rangeMi === p.rangeMi, `plot ${p.clock}: range ${p.rangeMi} mi matches research/warnings.json`);
  }
  console.log(`${pad(p.id, 11)} ${p.clock}  ${f(p.rangeMi, 1, 5)}  ${f(p.bearingDeg, 2, 5)}  ${f(p.pos.x, 0, 8)} ${f(p.pos.z, 0, 10)}  ${f(p.lat, 4, 8)} ${f(p.lon, 4, 9)}  ${pad(p.rangeBasis + '/' + p.bearingBasis, 23)} ${cmp}${p.timeDoubtful ? '  (time doubtful, not in fit)' : ''}`);
  const q = L.plotPosition(p.i);
  if (!q.equals(p.pos)) { failures++; console.log('  FAIL plotPosition(i) differs'); }
}
ok(L.plots.filter((p) => p.track === 'wave1').length === 6, 'six first-wave plots (07:02, 07:06, 07:15, 07:25, 07:30, 07:39)');
ok(L.getPlots(T('07:01')).filter((p) => p.track === 'wave1').length === 0 && L.getPlots(T('07:20')).filter((p) => p.track === 'wave1').length === 3 && L.getPlots(T('08:00')).length === L.plots.length, 'getPlots(t) returns the marks made so far');

// ---- contactAt --------------------------------------------------------------------------------
console.log('\nCONTACT  contactAt(t)   (range from the recorded plots, bearing from the straight model track)');
console.log('time      range   brg    speed  strength width   lat      lon      min alt above horizon');
for (let t = T('07:00'); t <= T('07:46'); t += 120) {
  const c = L.contactAt(t), tr = L.trackAt(t);
  if (!tr) { console.log(`${fmtClock(t, true)}  (no track)`); continue; }
  const ll = toLatLon(tr.pos.x, tr.pos.z);
  console.log(`${fmtClock(t, true)} ${f(tr.rangeMi, 1, 6)} ${f(tr.bearingDeg, 2, 6)} ${f(tr.speedMph, 0, 6)}   ${f(tr.strength, 2, 5)} ${f(tr.widthMi, 1, 6)}  ${f(ll.lat, 4)} ${f(ll.lon, 4)}  ${f(L.minDetectableAltM(tr.rangeM), 0, 6)} m  ${c ? 'HELD' : tr.lost ? 'lost (extrapolated)' : 'not yet detected'}`);
}
ok(L.contactAt(T('07:01:59')) === null, 'contactAt is null before first detection (07:02)');
ok(L.contactAt(T('07:39:01')) === null, 'contactAt is null after the echo was lost (07:39)');
ok(L.contactAt(T('06:55')) === null && L.echoesAt(T('06:55')).length === 0, 'nothing on the scope at 06:55');
for (const p of L.plots) {
  if (p.track !== 'wave1' || !p.fit) continue;
  const c = L.contactAt(p.t);
  ok(c && Math.abs(c.rangeMi - p.rangeMi) < 0.02 && Math.abs(angleDiff(c.bearingDeg, p.bearingDeg)) < 0.02, `contactAt(${p.clock}) passes through the recorded plot: ${f(c.rangeMi, 2)} mi, ${f(c.bearingDeg, 2)} deg`);
  const r = resByT.get(p.clock);
  if (r) ok(Math.abs(angleDiff(c.bearingDeg, r.azimuthDeg)) < 0.45, `bearing at ${p.clock} (${f(c.bearingDeg, 2)}) agrees with the research's model azimuth (${r.azimuthDeg})`);
}
{
  let vmin = 1e9, vmax = 0, mono = true, prev = Infinity, maxJump = 0, prevB = null;
  for (let t = T('07:02'); t <= T('07:39'); t += 5) {
    const c = L.contactAt(t);
    vmin = Math.min(vmin, c.speedMph); vmax = Math.max(vmax, c.speedMph);
    if (c.rangeMi >= prev) mono = false; prev = c.rangeMi;
    if (prevB != null) maxJump = Math.max(maxJump, Math.abs(angleDiff(prevB, c.bearingDeg))); prevB = c.bearingDeg;
  }
  ok(mono, 'range decreases monotonically while the echo is held');
  ok(vmin > 150 && vmax < 200, `ground speed stays physical for a B5N formation: ${f(vmin, 0)}-${f(vmax, 0)} mph (research: 167-185)`);
  ok(maxJump < 0.2, `bearing is smooth (max step ${f(maxJump, 3)} deg per 5 s)`);
  const d6 = L.contactAt(T('07:06'));
  console.log(`  note: the fit reads ${f(d6.rangeMi, 1)} mi at 07:06 where the doubtful plot says 113; it reads 113 mi at about ${(() => { for (let t = T('07:02'); t < T('07:20'); t++) if (L.contactAt(t).rangeMi <= 113) return fmtClock(t, true); })()}`);
}
const e02 = L.trackAt(T('07:02')), e39 = L.trackAt(T('07:39'));
ok(e02.strength > 0.6 && e39.strength > 0.99, `echo grows as it closes: strength ${f(e02.strength, 2)} at 07:02 -> ${f(e39.strength, 2)} at 07:39; width ${f(e02.widthMi, 1)} -> ${f(e39.widthMi, 1)} mi`);
const s45 = L.scoutAt(T('06:45'));
ok(s45 && Math.abs(s45.rangeMi - 135) < 0.01 && s45.strength < 0.15 && s45.strength > 0.03, `scout echo at 06:45: ${f(s45.rangeMi, 0)} mi, strength ${f(s45.strength, 3)} (a small pip just above the grass)`);
ok(L.scoutAt(T('06:53')) === null && L.scoutAt(T('06:44')) === null, 'scout echo exists only 06:44:30-06:52');

// ---- radar horizon ---------------------------------------------------------------------------
console.log(`\nRADAR HORIZON from Opana (array centre ${f(L.antennaAltM, 0)} m above sea level): target at 3000 m visible to ${f(L.radarHorizonM(3000) / MILE, 0)} mi; at 300 m to ${f(L.radarHorizonM(300) / MILE, 0)} mi; at 15 m to ${f(L.radarHorizonM(15) / MILE, 0)} mi`);
console.log(`  at 132 mi a target must be above ${f(L.minDetectableAltM(132 * MILE), 0)} m; at 150 mi above ${f(L.minDetectableAltM(150 * MILE), 0)} m (first wave: 2800-4300 m)`);
ok(L.radarHorizonM(3000) > 150 * MILE, 'a formation at 3000 m is above the horizon at the full 150-mile range of the set');
ok(L.rings.length === 6 && L.rings[5].radiusM === 150 * MILE && L.ringPoints(25, 8).length === 9, 'range rings every 25 mi to 150 mi');

// ---- antenna ---------------------------------------------------------------------------------
console.log('\nANTENNA  antennaAzimuth(t) at Opana');
const samples = ['03:00', '04:14', '04:16', '06:30', '06:44', '06:45', '06:48', '06:51', '06:53', '06:55', '07:01:30', '07:02', '07:02:10', '07:06', '07:20', '07:39', '07:40', '07:41:50', '07:43', '08:30', '09:10'];
for (const c of samples) {
  const st = L.antennaState(T(c));
  console.log(`  ${pad(c, 9)} ${f(st.azimuthDeg, 1, 6)} deg  ${pad(st.mode, 7)} ${st.onAir ? 'on air' : 'off'}${st.holding ? '  holding ' + st.holding : ''}`);
}
{
  let maxRate = 0, tMax = 0, prev = L.antennaAzimuth(T('04:00'));
  for (let t = T('04:00') + 0.25; t <= T('09:30'); t += 0.25) {
    const a = L.antennaAzimuth(t), r = Math.abs(angleDiff(prev, a)) / 0.25;
    if (r > maxRate) { maxRate = r; tMax = t; }
    prev = a;
  }
  ok(maxRate < 13, `antenna never slews faster than a hand-inched 1 rpm drive could: max ${f(maxRate, 1)} deg/s at ${fmtClock(tMax, true)}`);
  const a1 = L.antennaAzimuth(T('07:20')), c = L.contactAt(T('07:20'));
  ok(Math.abs(angleDiff(a1, c.bearingDeg)) < 4, `antenna is steadied on the contact at 07:20 (az ${f(a1, 1)}, bearing ${f(c.bearingDeg, 1)})`);
  // statelessness: same answer whatever was asked before
  const x1 = L.antennaAzimuth(T('07:10')); L.antennaAzimuth(T('05:00')); L.contactAt(T('07:30')); L.scopeState(T('06:46'));
  ok(x1 === L.antennaAzimuth(T('07:10')) && JSON.stringify(L.scopeState(T('07:20'))) === JSON.stringify(L.scopeState(T('07:20'))), 'stateless: repeated queries in any order give identical results');
  const a45 = L.antennaAzimuth(T('06:46'));
  ok(Math.abs(angleDiff(a45, 0)) < 6, `antenna holds near north on the scout at 06:46 (az ${f(a45, 1)})`);
  ok(L.antennaAzimuth(T('07:50')) === L.antennaAzimuth(T('08:40')), 'antenna stands still after shut-down');
}

// ---- stations on the air ---------------------------------------------------------------------
console.log('\nON THE AIR');
for (const c of ['03:59', '04:05', '04:20', '06:50', '06:59:59', '07:00', '07:30', '07:41:59', '07:42', '08:00', '08:45', '09:30']) console.log(`  ${pad(c, 9)} ${L.stationsOnAir(T(c)).join(', ') || '(none)'}`);
ok(L.stationsOnAir(T('03:59')).length === 0, 'no station radiating before 04:00');
ok(L.stationsOnAir(T('06:50')).length === 5 && !L.stationsOnAir(T('06:50')).includes('fort_shafter'), 'five stations on the air at 06:50 (Fort Shafter: status uncertain, not counted)');
ok(L.stationsOnAir(T('07:01')).join() === 'opana', 'only Opana still radiating after 07:00');
ok(L.stationsOnAir(T('07:50')).length === 0, 'nothing on the air at 07:50, five minutes before the attack');

// ---- A-scope ---------------------------------------------------------------------------------
console.log('\nA-SCOPE  scopeState(t)');
for (const c of ['06:45:30', '06:55', '07:00:30', '07:02', '07:02:15', '07:15', '07:20', '07:30', '07:39', '07:40', '07:43']) {
  const s = L.scopeState(T(c));
  const e = s.echoes.map((q) => `${q.id}@${f(q.rangeMi, 1)}mi amp ${f(q.amp, 2)} w ${f(q.widthMi, 1)}`).join('; ') || 'no echo';
  console.log(`  ${pad(c, 9)} ${s.onAir ? 'ON ' : 'OFF'} az ${f(s.azimuthDeg, 1, 5)}  dial ${s.dialMi == null ? ' - ' : String(s.dialMi).padStart(3)}  ${e}`);
}
ok(L.scopeState(T('07:02:15')).dialMi >= 129 && L.scopeState(T('07:02:15')).dialMi <= 133, 'range dial reads about 132 at first contact');
ok(Math.abs(L.scopeState(T('07:39')).dialMi - 22) <= 1, 'range dial reads about 22 at the last plot');
ok(L.clutterAt(2, 3) > 0.9 && L.clutterAt(30, 3) === 0 && L.clutterAt(15, 3) > 0, 'permanent echoes fill the first ~20 miles of the trace and nothing beyond');

// ---- events ----------------------------------------------------------------------------------
console.log('\nEVENTS');
for (const e of L.events) console.log(`  ${fmtClock(e.t)}${e.tEnd ? '-' + fmtClock(e.tEnd) : '      '}  ${pad(e.place, 12)} ${pad(e.title, 36)} ${e.quote ? '"' + e.quote + '"' : ''}`);
const ev = (id) => L.events.find((e) => e.id === id);
ok(ev('first_contact').t === T('07:02') && ev('tyler_reply').t === T('07:20') && ev('contact_lost').t === T('07:39') && ev('tyler_reply').quote === "Well, don't worry about it.", 'key events of the human chain are present at the recorded times');
ok(L.eventAt(T('07:20:10')).id === 'tyler_reply' && L.eventAt(T('07:23')) === null, 'eventAt(t) returns the current caption event');
ok(L.events.every((e, i) => i === 0 || e.t >= L.events[i - 1].t), 'events are sorted by time');

// ---- entities --------------------------------------------------------------------------------
const ids = L.registerEntities();
console.log(`\nENTITIES registered: ${ids.join(', ')}`);
for (const id of ['opana_radar', 'info_center', 'kawailoa_radar', 'kaaawa_radar', 'koko_head_radar', 'fort_shafter_radar', 'waianae_radar', 'opana_contact']) ok(!!app.registry.get(id), `entity ${id}`);
ok(app.registry.get('opana_contact').isActive(T('07:20')) && !app.registry.get('opana_contact').isActive(T('07:50')), 'opana_contact is active only while the echo was held');

// ---- comparison with the simulated first wave -----------------------------------------------
console.log('\nCOMPARISON WITH THE SIMULATED FIRST WAVE');
let plan = app.plan, planSource = 'app.plan';
if (!plan) {
  // try the battle system's renderer-free plan builder, whatever it is called
  for (const [mod, fn] of [['../src/systems/battle/logic.js', 'buildPlan'], ['../src/systems/battle/plan.js', 'buildPlan'], ['../src/systems/battle/logic.js', 'createPlan'], ['../src/systems/battle/plan.js', 'createPlan']]) {
    try {
      if (!fs.existsSync(new URL(mod, import.meta.url))) continue;
      const m = await import(mod);
      if (typeof m[fn] === 'function') { plan = await m[fn](app); planSource = `${mod} ${fn}()`; break; }
    } catch (e) { console.log(`  (could not build the battle plan from ${mod}: ${e.message.split('\n')[0]})`); }
  }
}
if (!plan || !plan.flights) {
  // stand-in: one flight per first-wave group flying the waypoints of research/wave1.json
  const w1 = JSON.parse(fs.readFileSync(path.join(ROOT, 'research/wave1.json'), 'utf8'));
  const flights = [];
  for (const g of w1.groups) {
    if (!g.route || g.route.length < 2) continue;
    const pathT = new TimedPath(g.route.map((r) => ({ t: T(r.t), p: toWorld(r.lat, r.lon, r.altM || 0) })));
    for (let k = 0; k < (g.count || 1); k++) flights.push({ id: `w1_${g.id}_${k}`, group: g.id, side: 'jp', type: 'b5n', wave: 1, t0: pathT.start, t1: pathT.end, isActive: (t) => t >= pathT.start && t <= pathT.end, getPosition: (t, out) => pathT.position(t, out) });
  }
  plan = { flights };
  planSource = `STAND-IN built from research/wave1.json group routes (${flights.length} aircraft); the battle plan itself is not available here`;
}
console.log(`  plan: ${planSource}`);
const cmp = L.compareWithPlan(plan);
if (cmp) {
  console.log('  plot    log mi  plan mi   d range   log brg  plan brg   d brg    d pos   lead group (n)          whole-wave centroid');
  for (const r of cmp.rows) console.log(`  ${r.clock}   ${f(r.recordedMi, 1, 5)}  ${f(r.planMi, 1, 6)}  ${f(r.dRangeMi, 1, 7)}   ${f(r.modelBearingDeg, 2, 6)}   ${f(r.planBearingDeg, 2, 6)}  ${f(r.dBearingDeg, 2, 6)}  ${f(r.dPosKm, 1, 5)} km  ${pad((r.groupId ?? '-') + ' (' + (r.count ?? '-') + ')', 22)} ${f(r.centroidRangeMi, 1, 6)} mi ${f(r.centroidBearingDeg, 2, 5)} deg${r.used ? '' : '  (not in rms)'}`);
  console.log(`  rms range residual ${f(cmp.rmsRangeMi, 2)} mi, rms bearing residual ${f(cmp.rmsBearingDeg, 2)} deg, worst range ${f(cmp.maxAbsRangeMi, 2)} mi over ${cmp.n} plots (SCR-270 accuracy: about +/-4 mi, 2-4 deg)`);
  ok(cmp.n >= 4, 'the simulated wave is airborne at the plot times');
  if (cmp.n) {
    const agrees = cmp.rmsRangeMi < 4 && cmp.rmsBearingDeg < 4;
    // informational: a disagreement is a finding for the editor / the battle plan, not a defect of the radar logic
    console.log(`  ${agrees ? 'ok   ' : 'WARN '} the simulation ${agrees ? 'agrees' : 'DOES NOT agree'} with the 1941 log within the accuracy of the set (4 mi, 4 deg)`);
  }
} else console.log('  no plan available');

// ---- site footprints: every vehicle stands on dry, nearly level ground -----------------------------
console.log('\nSITE FOOTPRINTS (world metres; ground under the corners)');
const footprintsOut = [];
for (const s of L.stations) {
  const h = s.layoutHeadingDeg * Math.PI / 180, ch = Math.cos(h), sh = Math.sin(h);
  const toWorldXZ = (lx, lz) => [s.pos.x + ch * lx - sh * lz, s.pos.z + sh * lx + ch * lz];
  const ground = (lx, lz) => { const p = toWorldXZ(lx, lz); return app.height.at(p[0], p[1]) - s.pos.y; };
  const b = buildSiteStatic({ spec: data.scr270, lod: s.detail === 'hero' ? 1 : 2, ground, camp: s.detail === 'hero' });
  for (const fpr of b.footprints) {
    const a = -fpr.heading * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a);
    const corners = [[-fpr.halfW, -fpr.halfL], [fpr.halfW, -fpr.halfL], [fpr.halfW, fpr.halfL], [-fpr.halfW, fpr.halfL]].map(([x, z]) => toWorldXZ(fpr.x + c * x + sn * z, fpr.z - sn * x + c * z));
    const hs = corners.map((p) => app.height.at(p[0], p[1]));
    const wet = corners.some((p) => app.height.isWater(p[0], p[1]));
    const spread = Math.max(...hs) - Math.min(...hs);
    footprintsOut.push({ station: s.id, id: fpr.id, corners });
    if (s.id === 'opana' || fpr.id === 'trailer') console.log(`  ${pad(s.id, 13)} ${pad(fpr.id, 8)} centre ${f(toWorldXZ(fpr.x, fpr.z)[0], 0, 7)} ${f(toWorldXZ(fpr.x, fpr.z)[1], 0, 8)}  ground ${f(Math.min(...hs), 1, 6)}..${f(Math.max(...hs), 1, 6)} m (spread ${f(spread, 2)} m)${wet ? '  IN WATER' : ''}`);
    if (L.realTerrain) { if (wet) { failures++; console.log(`  FAIL  ${s.id} ${fpr.id} footprint touches water`); } if (spread > 1.6) { failures++; console.log(`  FAIL  ${s.id} ${fpr.id} stands on a slope (${f(spread, 2)} m across its footprint)`); } }
  }
  if (s.id === 'opana') {
    const piv = toWorldXZ(b.pivot[0], b.pivot[2]);
    console.log(`  mast axis at ${f(piv[0], 1)}, ${f(piv[1], 1)}; turntable ${f(s.pos.y + b.pivot[1], 1)} m, top of the array ${f(s.pos.y + b.pivot[1] + data.scr270.antenna.overallHeightM - 1.96, 1)} m above sea level`);
    // open sea view: ground along the layout heading must fall away in front of the antenna
    let clear = true;
    for (let d = 20; d <= 1500; d += 20) { const p = toWorldXZ(0, -d); if (app.height.at(p[0], p[1]) > s.pos.y + 4.2) clear = false; }
    ok(clear || !L.realTerrain, 'nothing within 1.5 km to seaward rises above the bottom of the array');
  }
}

if (process.argv.includes('--json')) {
  const out = process.argv[process.argv.indexOf('--json') + 1];
  fs.writeFileSync(out, JSON.stringify({
    opana: { x: O.x, y: O.y, z: O.z, heading: L.opana.layoutHeadingDeg },
    stations: L.stations.map((s) => ({ id: s.id, x: s.pos.x, y: s.pos.y, z: s.pos.z, moved: s.movedM, lat: s.lat, lon: s.lon, unc: s.uncertaintyM, heading: s.layoutHeadingDeg })),
    infoCenter: { x: L.infoCenter.pos.x, z: L.infoCenter.pos.z },
    plots: L.plots.map((p) => ({ id: p.id, clock: p.clock, x: p.pos.x, z: p.pos.z, track: p.track, rangeMi: p.rangeMi })),
    track: Array.from({ length: 44 }, (_, k) => { const c = L.trackAt(T('07:02') + k * 60); return c && { x: c.pos.x, z: c.pos.z, held: c.detected }; }).filter(Boolean),
    rings: L.rings.map((r) => r.radiusM),
    footprints: footprintsOut,
  }, null, 1));
  console.log(`\nwrote ${out}`);
}

console.log(failures ? `\n${failures} CHECK(S) FAILED` : '\nall radar checks passed');
process.exit(failures ? 1 : 0);
