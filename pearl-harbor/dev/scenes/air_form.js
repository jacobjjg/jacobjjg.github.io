// Nine-plane chutai (three shotai vics) of a Japanese type seen from a tenth aircraft flying alongside - through the
// instanced AircraftRenderer.   ?scene=dev/scenes/air_form.js&type=b5n&load=torpedo&carrier=akagi&alt=3000&heading=180
import * as THREE from 'three';
import { AircraftRenderer, AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';
import { attitudeQuat } from './air_common.js';

export default async function (app) {
  const P = app.params;
  const type = P.str('type', 'b5n'), carrier = P.str('carrier', 'akagi');
  const alt = P.num('alt', 3000), heading = P.num('heading', 180);
  const load = P.str('load', AIRCRAFT_TYPES[type].loads[0] || '') || null;
  const r = new AircraftRenderer(app, { capacityPerType: 32 });
  const q = attitudeQuat(heading, 1.5, 0);
  const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(q), right = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const span = AIRCRAFT_TYPES[type].span, k = span / 15.5;
  // offsets (right, up, back) in metres: shotai leaders, then wingmen
  const shotai = [[0, 0, 0], [-58 * k, 3, 55 * k], [58 * k, 3, 55 * k]];
  const wing = [[0, 0, 0], [-19 * k, 1.5, 17 * k], [19 * k, 1.5, 17 * k]];
  const planes = [];
  shotai.forEach((s, si) => wing.forEach((w, wi) => {
    const n = si * 3 + wi;
    planes.push({ off: [s[0] + w[0], s[1] + w[1], s[2] + w[2]], variant: { carrier, number: 1 + n, leader: n === 0 ? 2 : (wi === 0 ? 1 : 0) } });
  }));
  // the camera aircraft: right-hand wingman of an imaginary shotai ahead and to the right, looking back across the formation
  const camPlane = { off: [-44 * k, 5, -24 * k], variant: { carrier, number: 12 } };
  const center = new THREE.Vector3(0, alt, 0);
  const pos = (o, out) => out.copy(center).addScaledVector(right, o[0]).addScaledVector(fwd, -o[2]).add(new THREE.Vector3(0, o[1], 0));
  const tmp = new THREE.Vector3();
  const sys = {
    id: 'air_form', order: 40,
    update() {
      // gentle formation-keeping motion as a pure function of sim time
      const t = app.time.sim;
      r.begin();
      planes.concat([camPlane]).forEach((p, i) => {
        pos(p.off, tmp);
        tmp.y += Math.sin(t * 0.5 + i * 1.7) * 0.5; tmp.addScaledVector(right, Math.sin(t * 0.37 + i * 2.3) * 0.6);
        r.add({ type, position: tmp, quaternion: attitudeQuat(heading, 1.5, Math.sin(t * 0.3 + i) * 1.5), variant: p.variant, load, gear: 0, prop: 1 });
      });
      r.end(app.camera);
    },
  };
  app.use(sys); app._ordered = app.systems.slice().sort((a, b) => a.order - b.order);
  window.__airR = r;
  // default view: from just outside the camera aircraft's canopy
  const eye = pos(camPlane.off, new THREE.Vector3()).addScaledVector(right, 0.9).add(new THREE.Vector3(0, 1.05, 0)).addScaledVector(fwd, -1.4);
  const look = pos([12 * k, -2, 30 * k], new THREE.Vector3());
  app.setCamera(eye, look, P.num('fov', 42));
  app.registry.addPoint('air_form', 'formation', center.x, center.y, center.z, { radius: 80 });
}
