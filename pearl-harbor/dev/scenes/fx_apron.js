// fx fixture: burning aircraft on an apron (plan.parked with fate 'burned' -> automatic fires), a hangar fire,
// and a burning aircraft falling out of the sky (flight with state().fire -> automatic trail).
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_apron.js --t 08:05 --cam "160,22,150,0,14,0,40"
import * as THREE from 'three';
import { makeSea, makeApron, makePlan, T } from './fx_common.js';
export default async function (app) {
  const fx = app.getSystem('fx');
  makeSea(app, { color: 0x4a5a3a });
  makeApron(app, 0, 0, 700, 320);
  const grey = new THREE.MeshStandardMaterial({ color: 0x9aa0a4, roughness: 0.6 });
  const t0 = T('08:00:00');
  const parked = [];
  for (let i = 0; i < 8; i++) {
    const x = -105 + i * 30, z = 10 + (i % 2) * 4;
    // P-40 sized stand-ins: fuselage + wing
    const f = new THREE.Mesh(new THREE.BoxGeometry(1.2, 1.4, 9.5), grey); f.position.set(x, 1.9, z); f.castShadow = true; app.world.add(f);
    const w = new THREE.Mesh(new THREE.BoxGeometry(11.4, 0.3, 2.2), grey); w.position.set(x, 1.6, z - 1); w.castShadow = true; app.world.add(w);
    parked.push({ id: `p40_${i}`, type: 'p40', base: 'test', pos: [x, 0.6, z], heading: 0, fate: (i % 3 === 2) ? null : { t: t0 + 20 + i * 25, kind: 'burned' } });
  }
  // hangar
  const hangar = new THREE.Mesh(new THREE.BoxGeometry(70, 14, 40), new THREE.MeshStandardMaterial({ color: 0x7d7a70, roughness: 0.9 }));
  hangar.position.set(60, 7.6, -90); hangar.castShadow = true; app.world.add(hangar);
  // a burning dive bomber going down across the field
  const p0 = new THREE.Vector3(-900, 420, -500), v = new THREE.Vector3(72, -24, 22), tA = t0 + 150, tB = tA + 16;
  const flight = {
    id: 'd3a_down', kind: 'aircraft', side: 'jp', type: 'd3a', name: 'D3A', t0: tA - 30, t1: tB,
    getPosition: (t, out = new THREE.Vector3()) => out.copy(p0).addScaledVector(v, Math.min(t, tB) - tA),
    getQuaternion: (t, out = new THREE.Quaternion()) => out.identity(), getVelocity: (t, out = new THREE.Vector3()) => out.copy(v), isActive: (t) => t <= tB,
    state: (t) => ({ phase: t > tA ? 'crashing' : 'attack', smoke: t > tA - 8 ? 1 : 0, fire: t > tA ? 1 : 0 }),
    fate: { t: tB, kind: 'shot_down', pos: [p0.x + v.x * 16, 0.6, p0.z + v.z * 16] },
  };
  const end = flight.fate.pos;
  app.plan = makePlan({
    parked, flights: [flight],
    fires: [{ id: 'hangar', t0: t0 + 60, t1: t0 + 3600, attach: null, pos: [60, 14, -90], kind: 'building', radius: 16, intensity: [[t0 + 60, 0], [t0 + 240, 1]], smoke: 0.5, plume: 180 }],
    impacts: [{ id: 'crash1', t: tB, kind: 'aircraft_crash', pos: [end[0], 0.6, end[2]], surface: 'ground', size: 1 }],
  });
  app.registry.add({ ...flight, radius: 8 });
}
