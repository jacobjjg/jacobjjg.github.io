// Wreck variants on an apron: for each type an intact parked aircraft, a burnt-out wreck and a broken one.
//   ?scene=dev/scenes/air_wreck.js&types=p40,b17d,pby&lod=2
import * as THREE from 'three';
import { AircraftRenderer, AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';
import { addGround, attitudeQuat } from './air_common.js';

export default async function (app) {
  const P = app.params;
  const types = P.list('types') || ['p40', 'p36', 'b17d'];
  addGround(app);
  const r = new AircraftRenderer(app, { capacityPerType: 16 });
  const items = [];
  let x = 0;
  types.forEach((t, i) => {
    const info = AIRCRAFT_TYPES[t], g = info.ground, pitch = g.pitch;
    const step = info.span * 1.15;
    for (let w = 0; w < 3; w++) {
      items.push({ type: t, position: new THREE.Vector3(x + step * 0.5, g.y, -w * (info.length * 1.35)), quaternion: attitudeQuat(P.num('heading', 205), pitch, 0), variant: { unit: undefined, number: 100 + i * 10 + w, seed: 'w' + i + w, carrier: 'akagi' }, gear: 1, prop: 0, wreck: w, crew: false, beach: !!info.floatplane });
    }
    x += step;
  });
  app.use({ id: 'air_wreck', order: 40, update() { r.begin(); for (const it of items) r.add(it); r.end(app.camera); } });
  app._ordered = app.systems.slice().sort((a, b) => a.order - b.order);
  window.__airR = r;
  app.setCamera([x * 0.5 + 6, 9, 30], [x * 0.5, 1, -12], 38);
}
