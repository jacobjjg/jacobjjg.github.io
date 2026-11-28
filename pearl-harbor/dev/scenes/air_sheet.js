// Turntable sheet: every requested type in three views (three-quarter front, side, top) under the sim-time sun.
//   ?scene=dev/scenes/air_sheet.js&types=a6m,b5n,d3a&lod=2&gear=1&prop=0&cell=18&blocks=2
import * as THREE from 'three';
import { buildAircraft, AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';
import { attitudeQuat, qX } from './air_common.js';

export default async function (app) {
  const P = app.params;
  const types = P.list('types') || Object.keys(AIRCRAFT_TYPES);
  const lod = P.num('lod', 2), gear = P.num('gear', 0), prop = P.num('prop', 0);
  const cell = P.num('cell', 18), rowH = P.num('rowh', cell * 0.6), blocks = P.num('blocks', 2);
  const loads = P.list('load');
  const rows = Math.ceil(types.length / blocks);
  const W = blocks * 3 * cell, H = rows * rowH;
  types.forEach((t, i) => {
    const info = AIRCRAFT_TYPES[t];
    const bx = (i % blocks) * 3 * cell - W / 2, by = H / 2 - (Math.floor(i / blocks) + 0.5) * rowH;
    const variant = { carrier: ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'][i % 6], number: 1 + i * 7, leader: i % 4, unit: info.side === 'us' ? undefined : undefined, scheme: P.str('scheme') || undefined };
    const views = [qX(16).multiply(attitudeQuat(142, 0, 0)), attitudeQuat(90, 0, 0), qX(90)];
    views.forEach((q, v) => {
      const a = buildAircraft(t, { app, detail: lod, variant, gear, prop, load: loads ? loads : (info.loads[0] || null), wreck: P.num('wreck', 0), crew: P.bool('crew', true), canopy: P.num('canopy', 0), brake: P.num('brake', 0), flaps: P.num('flaps', 0), hook: P.num('hook', 0) });
      a.position.set(bx + (v + 0.5) * cell, by, 0);
      a.quaternion.copy(q);
      app.world.add(a);
    });
  });
  const fov = 8, asp = app.camera.aspect, dist = (Math.max(H, W / asp) / 2) / Math.tan((fov * Math.PI) / 360) * 1.02;
  app.setCamera([0, 0, dist], [0, 0, 0], fov);
}
