// fx fixture: budget test - 40 active fires (10 ships x 3 fires + 10 oil / aircraft / building fires) and 20 concurrent
// impacts of mixed kinds, all through a fake plan.  Read app.getSystem('fx').stats and app.stats after a few frames.
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_stress.js --q high --t 08:20:03 --cam "2600,500,2600,0,250,0,45" --eval "..."
import { makeSea, makeShip, makePlan, T } from './fx_common.js';
import { rng } from '../../src/core/math.js';
export default async function (app) {
  makeSea(app);
  const r = rng(7), t0 = T('08:05:00'), tI = T('08:20:00');
  const fires = [], impacts = [];
  for (let i = 0; i < 10; i++) {
    const x = (i % 5) * 420 - 840, z = Math.floor(i / 5) * 520 - 260;
    makeShip(app, 'bb' + i, { x, z, heading: 45 });
    for (let k = 0; k < 3; k++) fires.push({ id: `f${i}_${k}`, t0: t0 + r() * 300, attach: 'bb' + i, local: [0, 10, -60 + k * 55], kind: 'ship', radius: 12 + r() * 22, plume: 400 + r() * 700, smoke: 0.95,
      intensity: [[t0, 0.3], [t0 + 400, 1]] });
  }
  const kinds = ['oil', 'aircraft', 'building', 'fuel', 'aircraft'];
  for (let i = 0; i < 10; i++) fires.push({ id: 'g' + i, t0: t0 + r() * 200, pos: [-900 + i * 200, kinds[i % 5] === 'oil' ? 0 : 2, 900], kind: kinds[i % 5], radius: kinds[i % 5] === 'oil' ? 45 : 7 + r() * 8 });
  const ik = ['bomb_hit', 'bomb_water', 'torpedo_hit', 'bomb_ground', 'aircraft_crash', 'shell_splash', 'depth_charge', 'bomb_water', 'bomb_hit', 'torpedo_hit'];
  for (let i = 0; i < 20; i++) {
    const kind = ik[i % ik.length];
    impacts.push({ id: 'i' + i, t: tI + r() * 3, kind, pos: [-800 + (i % 10) * 180, kind === 'bomb_hit' ? 12 : 0, -700 + Math.floor(i / 10) * 300 + r() * 80],
      surface: kind === 'bomb_hit' ? 'ship' : kind === 'bomb_ground' || kind === 'aircraft_crash' ? 'ground' : 'water', size: kind === 'torpedo_hit' ? 2.5 : 1 + (i % 2) });
  }
  app.plan = makePlan({ fires, impacts });
}
