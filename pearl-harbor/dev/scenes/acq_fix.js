// Aircraft-quality fixture: a small synthetic plan (independent of the battle builders) that puts every case the
// aircraft system must render well in known places around the harbor.
//   --sys sky,terrain,ocean,installations,aircraft,post --scene dev/scenes/acq_fix.js --t 08:00
//   formation     15 B5N in three five-plane arrowheads at 3,000 m heading 180 over Ford Island   (ids fx_lvl_NN)
//   low water     B5N with torpedo, 20 m over the Southeast Loch, heading 300                      (fx_torp)
//   low land      A6M 25 m over Hickam's apron, heading 250, firing                                (fx_zero)
//   dive          D3A in a 58 degree dive over Ford Island, brakes out                             (fx_val)
//   types         one of every type in a line abreast at 300 m over the channel                    (fx_type_<id>)
//   parked        a row of every type on Hickam's apron: intact, burnt out (after 07:50), broken (after 07:50)
// Flights are straight lines through their reference point at 08:00, so any --t works (stateless).
import * as THREE from 'three';
import { quatFromForward } from '../../src/core/math.js';
import { T } from '../../src/core/timeutil.js';
import { headingToVec, KT } from '../../src/core/geo.js';
import { AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';

export default async function (app) {
  const H = app.height, tRef = T('08:00'), t0 = T('05:00'), t1 = T('12:00');
  const flights = [];
  const mk = (id, type, o) => {
    const dir = headingToVec(o.hdg, new THREE.Vector3());
    const pitch = (o.pitch || 0) * Math.PI / 180;
    const vel = new THREE.Vector3(dir.x * Math.cos(pitch), Math.sin(pitch), dir.z * Math.cos(pitch)).multiplyScalar((o.kn || 150) * KT);
    const p0 = new THREE.Vector3(o.x, o.y, o.z);
    const st = { phase: o.phase || 'cruise', load: o.load || null, gear: o.gear || 0, flaps: 0, hook: 0, brake: o.brake || 0, smoke: 0, fire: 0, firing: !!o.firing, throttle: o.throttle ?? 0.8 };
    const f = {
      id, kind: 'aircraft', side: AIRCRAFT_TYPES[type].side, type, unit: o.unit || 'akagi', tail: o.tail ?? '', leader: o.leader || null, group: null, wave: 1, role: 'x', info: o.info || {}, t0, t1, fate: null, events: [],
      isActive: (t) => t >= t0 && t <= t1,
      getPosition: (t, out = new THREE.Vector3()) => out.copy(p0).addScaledVector(vel, o.frozen ? 0 : t - tRef),
      getVelocity: (t, out = new THREE.Vector3()) => out.copy(vel),
      getQuaternion: (t, out = new THREE.Quaternion()) => quatFromForward(vel, (o.bank || 0) * Math.PI / 180, out),
      state: () => st,
    };
    flights.push(f);
    app.registry.add({ id, kind: 'aircraft', side: f.side, name: id, radius: 12, getPosition: f.getPosition, getQuaternion: f.getQuaternion, getVelocity: f.getVelocity, isActive: f.isActive, info: {} });
    return f;
  };
  // 1. level bombers: three arrowheads of five, 3,000 m
  const ARROW = [[0, 0], [-22, 24], [22, 24], [-44, 48], [44, 48]];
  const carriers = ['akagi', 'soryu', 'zuikaku'];
  for (let c = 0; c < 3; c++) for (let k = 0; k < 5; k++) {
    const id = `fx_lvl_${String(c * 5 + k + 1).padStart(2, '0')}`;
    mk(id, 'b5n', { x: -200 + (c - 1) * 160 - ARROW[k][0], y: 3000 + c * 12, z: 0 - ARROW[k][1] - Math.abs(c - 1) * 110, hdg: 180, kn: 125, load: 'bomb800', unit: carriers[c], tail: String(1 + k), leader: k ? `fx_lvl_${String(c * 5 + 1).padStart(2, '0')}` : null });
  }
  // 2. torpedo plane low over the loch, Zero low over Hickam, Val in its dive
  mk('fx_torp', 'b5n', { x: 1500, y: 20, z: 1250, hdg: 300, kn: 160, load: 'torpedo', unit: 'kaga', tail: '356', phase: 'attack', frozen: app.params.bool('frozen', true) });
  mk('fx_zero', 'a6m', { x: 250, y: (H ? Math.max(0, H.at(250, 3480)) : 3) + 25, z: 3480, hdg: 250, kn: 210, unit: 'akagi', tail: 'AI-154', phase: 'attack', firing: true, frozen: app.params.bool('frozen', true) });
  mk('fx_val', 'd3a', { x: -300, y: 900, z: 700, hdg: 225, pitch: -58, kn: 240, load: 'bomb250', unit: 'shokaku', tail: 'EI-238', phase: 'attack', brake: 1, gear: 1, throttle: 0.3, frozen: true, info: { command: 'hikotaicho' } });
  // 3. one of every type, line abreast at 300 m
  const ids = Object.keys(AIRCRAFT_TYPES);
  ids.forEach((type, i) => {
    const T_ = AIRCRAFT_TYPES[type];
    mk(`fx_type_${type}`, type, { x: 2200 + i * 45, y: 300, z: 2600, hdg: 0, kn: T_.cruiseKn || 120, unit: T_.side === 'jp' ? ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'][i % 6] : undefined, tail: String(3 + i), load: T_.loads[0] || null, gear: T_.fixedGear ? 1 : 0, frozen: true, info: T_.side === 'us' ? { unitCode: { p40: '15P', p36: '18P', b17d: '5B', b17e: '7B', b18: '11B', a20: '58B', pby: '14-P', sbd: '6-S', f4f: '211', sb2u: '231', os2u: '1-O', soc: '6-CS', j2f: '1-J' }[type] } : {} });
  });
  // 4. parked: every type three times on Hickam's apron (intact / burnt / broken)
  const parked = [];
  const base = [app.params.num('px', 420), app.params.num('pz', 4150)];
  ids.forEach((type, i) => {
    for (let s = 0; s < 3; s++) {
      const x = base[0] - s * 46, z = base[1] + i * 36 - 300;
      const y = H ? Math.max(0, H.at(x, z)) : 3;
      parked.push({ id: `fx_pk_${type}_${s}`, type, base: 'fx', pos: [x, y, z], heading: 100, side: AIRCRAFT_TYPES[type].side, info: { tail: 10 + i, unitCode: AIRCRAFT_TYPES[type].side === 'us' ? '18P' : undefined },
        fate: s === 0 ? null : { t: T('07:50'), kind: s === 1 ? 'burned' : 'destroyed' } });
    }
  });
  const byId = new Map(flights.map((f) => [f.id, f]));
  const plan = {
    flights, flightById: byId, parked, ordnance: [], impacts: [], fires: [], strafes: [], aa: [], groups: new Map(), sources: ['acq_fix'],
    impactsBetween: () => [], firesActive: () => [], activeFlights: () => flights, ordnanceById: new Map(),
  };
  app.plan = plan;
  app.events.emit('plan-ready', plan);
  /** camera relative to a flight: right, up, back (m) in its levelled heading frame */
  window.__acq = {
    chase(id, r, u, b, fov = 30) {
      const f = byId.get(id), t = app.time.sim, p = f.getPosition(t, new THREE.Vector3()), v = f.getVelocity(t, new THREE.Vector3());
      const h = Math.atan2(v.x, -v.z), c = p.clone();
      c.x += Math.cos(h) * r - Math.sin(h) * b; c.z += Math.sin(h) * r + Math.cos(h) * b; c.y += u;
      app.setCamera(c, p, fov);
      return { pos: p.toArray().map(Math.round) };
    },
    park(type, s, dist, az, el, fov = 35) { const p = parked.find((q) => q.id === `fx_pk_${type}_${s}`); app.lookAtEntity(p.pos, { dist, az, el, fov }); return p.pos; },
    stats() { const a = app.getSystem('aircraft'); return a ? { ...a.stats, renderer: { ...a.renderer.stats } } : null; },
  };
}
