// Stress / performance fixture for the aircraft and weapons systems: a synthetic plan with N flights in vics circling the
// harbor, rows of parked aircraft, many AA sites (flak at second-wave density), strafes, torpedoes and moving hulls.
//   --sys sky,ocean,terrain,aircraft,weapons --scene dev/scenes/acw_perf.js --query "n=400&parked=400&aa=150&ships=16"
// window.__acwPerf(iter = 40) -> { aircraft: { ms, ...stats }, weapons: { ms, rebuildMs (buffers rebuilt every call), ...stats } }
import * as THREE from 'three';
import { quatFromForward, hash3 } from '../../src/core/math.js';
import { T } from '../../src/core/timeutil.js';

export default async function (app) {
  const P = app.params, nF = P.num('n', 400), nP = P.num('parked', 400), nAA = P.num('aa', 150), nShips = P.num('ships', 16);
  const t0 = T('07:40'), t1 = T('10:00'), H = app.height;
  const types = ['b5n', 'b5n', 'd3a', 'a6m'], carriers = ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'];
  const OFF = [[0, 0], [-18, -16], [18, -16], [-36, -32], [36, -32], [0, -40], [-54, -48], [54, -48], [0, -64]];
  const _v = new THREE.Vector3();
  const flights = [];
  for (let i = 0; i < nF; i++) {
    const g = Math.floor(i / 9), k = i % 9, type = types[g % 4];
    const R = 1800 + (g % 7) * 420, sg = g % 2 ? 1 : -1, w = (70 / R) * sg, ph = g * 0.7, alt = 500 + (g % 5) * 550, off = OFF[k];
    const st = { phase: 'cruise', load: type === 'a6m' ? null : type === 'd3a' ? 'bomb250' : g % 3 ? 'torpedo' : 'bomb800', gear: 0, smoke: 0, fire: 0, firing: false, throttle: 0.8, flaps: 0, hook: 0, brake: 0 };
    flights.push({
      id: `perf_f_${i}`, kind: 'aircraft', side: 'jp', type, unit: carriers[g % 6], tail: String(1 + k + 9 * (g % 3)), leader: k ? `perf_f_${g * 9}` : null, group: null, wave: 1, role: 'x', info: {}, t0, t1, fate: null,
      isActive: (t) => t >= t0 && t <= t1, phaseAt: () => 'cruise',
      getPosition(t, out = new THREE.Vector3()) { const a = ph + w * (t - t0), c = Math.cos(a), s = Math.sin(a); return out.set(500 + c * (R + off[0] * sg) - s * sg * off[1], alt + k * 1.5, -1000 + s * (R + off[0] * sg) + c * sg * off[1]); },
      getVelocity(t, out = new THREE.Vector3()) { const a = ph + w * (t - t0); return out.set(-Math.sin(a) * R * w, 0, Math.cos(a) * R * w); },
      getQuaternion(t, out = new THREE.Quaternion()) { return quatFromForward(this.getVelocity(t, _v), 0.25 * sg, out); },
      state(t) { st.firing = type === 'a6m' && (t + i) % 20 < 2; return st; },
    });
  }
  const parked = [];
  const ptypes = ['p40', 'p40', 'p36', 'b17d', 'a20', 'b18'], cols = 25;
  for (let i = 0; i < nP; i++) {
    const r = Math.floor(i / cols), c = i % cols, type = ptypes[r % ptypes.length], x = (c - cols / 2) * 26, z = -40 - r * 34, h = hash3(i, 7, 1);
    parked.push({ id: `perf_p_${i}`, type, base: 'perf', pos: [x, H.at(x, z), z], heading: 270 + (i % 2 ? 4 : -3), side: 'us', info: {}, fate: h < 0.6 ? { t: T('07:58') + h * 1000, kind: h < 0.35 ? 'burned' : 'destroyed' } : null });
  }
  const aa = [], cal = ['5in', '5in', '3in', '1.1in', '.50', '.50', '.30'];
  const act = [[T('07:57'), 0], [T('08:00'), 0.5], [T('08:10'), 1], [T('09:45'), 0.9], [T('09:50'), 0]];
  for (let i = 0; i < nAA; i++) {
    const a = hash3(i, 1, 2) * 6.283, r = 300 + 2800 * Math.sqrt(hash3(i, 2, 2)), x = 500 + Math.cos(a) * r, z = -1000 + Math.sin(a) * r;
    aa.push({ id: `perf_aa_${i}`, attach: null, local: null, pos: [x, Math.max(0, H.at(x, z)) + 6, z], caliber: cal[i % cal.length], activity: act, rate: { '5in': 0.25, '3in': 0.3, '1.1in': 2.5, '.50': 9, '.30': 8 }[cal[i % cal.length]], side: 'us' });
  }
  const strafes = [];
  for (let i = 0; i < 30; i++) { const z = -40 - (i % 12) * 34, ts = T('08:00') + i * 2; strafes.push({ id: `perf_s_${i}`, by: `perf_f_${27 + (i % 9)}`, t0: ts, t1: ts + 1.8, p0: [-300, H.at(-300, z), z], p1: [300, H.at(300, z), z], targetId: null }); }
  // moving hulls in the open sea south of the island
  for (let i = 0; i < nShips; i++) {
    const R = 700 + i * 160, w = (8 + (i % 4) * 3) / R, ph = i * 1.3, cx = 2000, cz = 14000;
    const pos = (t, out = new THREE.Vector3()) => out.set(cx + Math.cos(ph + w * t) * R, 0, cz + Math.sin(ph + w * t) * R);
    app.registry.add({
      id: `perf_ship_${i}`, kind: 'place', side: 'us', name: `Perf hull ${i}`, radius: 80, length: 104, beam: 11, getPosition: pos,
      getVelocity: (t, out = new THREE.Vector3()) => out.set(-Math.sin(ph + w * t) * R * w, 0, Math.cos(ph + w * t) * R * w), isActive: () => true,
      state: (t) => ({ heading: 0, speed: R * w, underway: true, afloat: true, capsized: 0, list: 0, trim: 0, sink: 0 }), info: {},
    });
  }
  const byId = new Map(flights.map((f) => [f.id, f]));
  const plan = {
    flights, flightById: byId, parked, ordnance: [], impacts: [], fires: [], strafes, aa, groups: new Map(), sources: ['acw_perf'],
    impactsBetween: () => [], firesActive: () => [], activeFlights: () => flights, ordnanceById: new Map(),
  };
  app.plan = plan;
  app.events.emit('plan-ready', plan);
  const wpn = app.getSystem('weapons'), air = app.getSystem('aircraft');
  if (wpn) for (let i = 0; i < 40; i++) { const x = 1200 + (i % 8) * 60, z = 13000 + Math.floor(i / 8) * 90, ts = T('08:00') + i * 1.5; wpn.addOrdnance({ id: `perf_t_${i}`, kind: 'torpedo', t0: ts, tw: ts + 2, t1: ts + 32, p0: [x, 20, z], p1: [x + 700, -5, z + 100] }); }
  window.__acwPerf = (iter = 40) => {
    const out = {};
    const run = (sys, pre) => { if (!sys) return null; let ms = 0; for (let i = 0; i < iter; i++) { if (pre) pre(); const a = performance.now(); sys.update(app); ms += performance.now() - a; } return +(ms / iter).toFixed(3); };
    if (air) out.aircraft = { ms: run(air), ...air.stats, renderer: { ...air.renderer.stats } };
    if (wpn) { out.weapons = { ms: run(wpn), rebuildMs: run(wpn, () => { wpn._dirty = true; wpn._chunks.clear(); }), ...wpn.stats }; }
    return out;
  };
  app.registry.addPoint('perf_field', 'Perf field', 0, H.at(0, -200), -200, { radius: 400 });
}
