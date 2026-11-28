// Shared helpers for the fx dev fixtures (dev/scenes/fx_*.js): a flat sea, a concrete apron, battleship-sized
// boxes registered as ship entities (static or under way), a fake battle plan.
import * as THREE from 'three';
import { T } from '../../src/core/timeutil.js';
import { DEG } from '../../src/core/geo.js';

export { T };

export function makeSea(app, { size = 60000, color = 0x1d3f4c } = {}) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), new THREE.MeshStandardMaterial({ color, roughness: 0.32, metalness: 0.0 }));
  m.rotation.x = -Math.PI / 2; m.receiveShadow = true; m.name = 'fx-test-sea';
  app.world.add(m);
  return m;
}
export function makeApron(app, x, z, w = 600, d = 300, y = 0.6) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1.2, d), new THREE.MeshStandardMaterial({ color: 0x8f8b80, roughness: 0.95 }));
  m.position.set(x, y - 0.6, z); m.receiveShadow = true; app.world.add(m);
  return m;
}

/** A battleship-sized block (model frame: bow -Z, origin amidships at the waterline) registered as a ship entity. */
export function makeShip(app, id, { x = 0, z = 0, heading = 0, speed = 0, t0 = 0, length = 185, beam = 30 } = {}) {
  const g = new THREE.Group();
  const grey = new THREE.MeshStandardMaterial({ color: 0x6f757b, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x4d5257, roughness: 0.8 });
  const add = (w, h, l, y, zz, mat = grey) => { const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mat); b.position.set(0, y, zz); b.castShadow = true; b.receiveShadow = true; g.add(b); };
  add(beam, 8, length, 4, 0);                 // hull
  add(beam * 0.6, 7, length * 0.3, 11.5, -6, dark);  // superstructure
  add(9, 5, 14, 10.5, -length * 0.3); add(9, 5, 14, 10.5, length * 0.3);   // turrets
  add(2.2, 26, 2.2, 21, -22, dark); add(2.2, 26, 2.2, 21, 18, dark);       // masts
  add(6, 10, 8, 20, -2, dark);                // funnel
  app.world.add(g);
  const dir = new THREE.Vector3(Math.sin(heading * DEG), 0, -Math.cos(heading * DEG));
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading * DEG);
  const p0 = new THREE.Vector3(x, 0, z);
  const ent = {
    id, kind: 'ship', side: 'us', name: id, radius: length / 2, length, beam, model: g, info: {},
    getPosition(t, out = new THREE.Vector3()) { return out.copy(p0).addScaledVector(dir, speed * Math.max(0, t - t0)); },
    getQuaternion(t, out = new THREE.Quaternion()) { return out.copy(q); },
    getVelocity(t, out = new THREE.Vector3()) { return out.copy(dir).multiplyScalar(t > t0 ? speed : 0); },
    localToWorld(t, l, out = new THREE.Vector3()) { const px = out.set(l[0], l[1], l[2]).applyQuaternion(q); const c = ent.getPosition(t, _v); return px.add(c); },
    isActive: () => true,
  };
  app.registry.add(ent);
  g.quaternion.copy(q);
  // keep the mesh on the entity (pure function of sim time)
  const sys = { id: 'fxship_' + id, order: 13, update(a) { ent.getPosition(a.time.sim, g.position); } };
  app.use(sys); if (app._ordered) { app._ordered.push(sys); app._ordered.sort((a, b) => a.order - b.order); }
  ent.getPosition(app.time.sim, g.position);
  return ent;
}
const _v = new THREE.Vector3();

/** Minimal battle plan (ARCHITECTURE section 7) for fx tests. */
export function makePlan({ impacts = [], fires = [], parked = [], flights = [] } = {}) {
  impacts = impacts.slice().sort((a, b) => a.t - b.t);
  return {
    flights, flightById: new Map(flights.map((f) => [f.id, f])), parked, ordnance: [], impacts, fires, strafes: [], aa: [],
    impactsBetween: (t0, t1) => impacts.filter((i) => i.t >= t0 && i.t <= t1),
    firesActive: (t) => fires.filter((f) => t >= f.t0 && t <= (f.t1 != null ? f.t1 : Infinity)),
  };
}
