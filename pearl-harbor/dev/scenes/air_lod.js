// Level-of-detail comparison: hero / mid / far of the chosen types side by side at the same size, plus the far speck
// impostor at its natural size (through the renderer).   ?scene=dev/scenes/air_lod.js&types=a6m,b5n,b17d
import * as THREE from 'three';
import { buildAircraft, AIRCRAFT_TYPES, AircraftRenderer } from '../../src/systems/aircraft/renderer.js';
import { attitudeQuat, qX } from './air_common.js';

export default async function (app) {
  const P = app.params;
  const types = P.list('types') || ['a6m', 'b5n', 'd3a'];
  const cell = P.num('cell', 17), rowH = cell * 0.62;
  const W = 3 * cell, H = types.length * rowH;
  types.forEach((t, i) => {
    for (let d = 2; d >= 0; d--) {
      const a = buildAircraft(t, { app, detail: d, variant: { carrier: 'akagi', number: 1 + i, leader: 1 }, load: AIRCRAFT_TYPES[t].loads[0] || null, gear: P.num('gear', 0), prop: 0, crew: true });
      a.position.set((2 - d + 0.5) * cell - W / 2, H / 2 - (i + 0.5) * rowH, 0);
      a.quaternion.copy(qX(18).multiply(attitudeQuat(140, 0, 0)));
      app.world.add(a);
    }
  });
  const fov = 8, dist = (Math.max(H, W / app.camera.aspect) / 2) / Math.tan((fov * Math.PI) / 360) * 1.02;
  app.setCamera([0, 0, dist], [0, 0, 0], fov);
  window.__lodInfo = Object.fromEntries(types.map((t) => [t, AIRCRAFT_TYPES[t].triangles]));
}
