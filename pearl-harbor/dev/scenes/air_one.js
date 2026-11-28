// One aircraft at the origin (model origin at y = ?alt, default parked on the apron).  For close-ups.
//   ?scene=dev/scenes/air_one.js&type=b5n&load=torpedo&gear=0&prop=1&carrier=akagi&number=311&leader=2&fly=1&heading=0&pitch=0&roll=0
import { buildAircraft, AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';
import { addGround, attitudeQuat } from './air_common.js';

export default async function (app) {
  const P = app.params;
  const type = P.str('type', 'a6m');
  const info = AIRCRAFT_TYPES[type];
  const fly = P.bool('fly', false);
  const a = buildAircraft(type, {
    app, detail: P.num('lod', 2), gear: P.num('gear', fly ? 0 : 1), prop: P.num('prop', fly ? 1 : 0), load: P.list('load'), wreck: P.num('wreck', 0),
    canopy: P.num('canopy', 0), brake: P.num('brake', 0), flaps: P.num('flaps', 0), hook: P.num('hook', 0), crew: P.bool('crew', fly), beach: P.bool('beach', false),
    variant: { carrier: P.str('carrier', 'akagi'), unit: P.str('unit') || undefined, number: P.str('number', '') === '' ? '' : P.str('number'), leader: P.num('leader', 0), scheme: P.str('scheme') || undefined, code: P.str('code') || undefined },
  });
  if (fly) { a.position.set(0, P.num('alt', 300), 0); a.quaternion.copy(attitudeQuat(P.num('heading', 0), P.num('pitch', 0), P.num('roll', 0))); }
  else { addGround(app); a.position.set(0, info.ground.y, 0); a.quaternion.copy(attitudeQuat(P.num('heading', 0), info.ground.pitch, 0)); }
  app.world.add(a);
  app.registry.addPoint('air_one', type, 0, a.position.y, 0, { radius: info.span });
  window.__air = a;
}
