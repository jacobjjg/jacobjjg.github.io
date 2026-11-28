// fx fixture: one explosion of each battle-plan Impact kind at 08:00:00 at the origin, fed through a fake plan
// (app.plan.impactsBetween), so time strips can be rendered at t0 + 0.2 / 1 / 3 / 8 / 20 / 60 s directly.
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_explosions.js --query "fxkind=torpedo_hit" --t 08:00:03 --cam "260,40,120,0,35,0,40"
// fxkind = bomb_hit | bomb_hit_800 | bomb_ground | bomb_water | bomb_water_800 | shell_splash | torpedo_hit | depth_charge |
//          aircraft_crash | aircraft_crash_water | arizona | shaw
import { makeSea, makeShip, makeApron, makePlan, T } from './fx_common.js';
export default async function (app) {
  const kind = app.params.str('fxkind', 'bomb_hit');
  const t = T('08:00:00');
  makeSea(app);
  const impacts = [], fires = [];
  const ship = () => makeShip(app, 'bb1', { heading: 45 });
  switch (kind) {
    case 'bomb_hit': ship(); impacts.push({ id: 'i1', t, kind: 'bomb_hit', pos: [10, 12, -10], targetId: 'bb1', surface: 'ship', size: 1 }); break;
    case 'bomb_hit_800': ship(); impacts.push({ id: 'i1', t, kind: 'bomb_hit', pos: [10, 12, -10], targetId: 'bb1', surface: 'ship', size: 2 }); break;
    case 'bomb_ground': makeApron(app, 0, 0); impacts.push({ id: 'i1', t, kind: 'bomb_ground', pos: [0, 0.6, 0], surface: 'ground', size: 1 }); break;
    case 'bomb_water': ship(); impacts.push({ id: 'i1', t, kind: 'bomb_water', pos: [45, 0, 25], surface: 'water', size: 1 }); break;
    case 'bomb_water_800': ship(); impacts.push({ id: 'i1', t, kind: 'bomb_water', pos: [45, 0, 25], surface: 'water', size: 2 }); break;
    case 'shell_splash': ship(); impacts.push({ id: 'i1', t, kind: 'shell_splash', pos: [45, 0, 25], surface: 'water', size: 0.35 }); break;
    case 'torpedo_hit': ship(); impacts.push({ id: 'i1', t, kind: 'torpedo_hit', pos: [12, 0, 12], targetId: 'bb1', surface: 'ship', size: 2.5 }); break;
    case 'depth_charge': impacts.push({ id: 'i1', t, kind: 'depth_charge', pos: [0, 0, 0], surface: 'water', size: 1 }); break;
    case 'aircraft_crash': makeApron(app, 0, 0); impacts.push({ id: 'i1', t, kind: 'aircraft_crash', pos: [0, 0.6, 0], surface: 'ground', size: 1 }); break;
    case 'aircraft_crash_water': impacts.push({ id: 'i1', t, kind: 'aircraft_crash', pos: [0, 0, 0], surface: 'water', size: 1 }); break;
    case 'arizona': {
      ship(); makeShip(app, 'bb2', { x: 150, z: 150, heading: 45 }); makeShip(app, 'repair', { x: 40, z: -40, heading: 45, length: 140, beam: 20 });
      makeApron(app, -330, 60, 500, 900, 2);      // "Ford Island" shore to the north-west
      impacts.push({ id: 'i1', t, kind: 'magazine_explosion', pos: [-35, 10, 35], targetId: 'bb1', surface: 'ship', size: 40 });
      // the permanent column as the battle plan would give it
      fires.push({ id: 'az1', t0: t + 4, attach: 'bb1', local: [0, 10, -45], kind: 'ship', radius: 34, plume: 1200, smoke: 1, intensity: [[t + 4, 0.3], [t + 40, 1]] });
      fires.push({ id: 'az2', t0: t + 10, attach: 'bb1', local: [0, 10, 5], kind: 'ship', radius: 24, plume: 900, smoke: 1, intensity: [[t + 10, 0.2], [t + 80, 1]] });
      break;
    }
    case 'shaw': {
      makeShip(app, 'dd1', { heading: 20, length: 104, beam: 11 });
      impacts.push({ id: 'i1', t, kind: 'magazine_explosion', pos: [5, 6, -14], targetId: 'dd1', surface: 'ship', size: 15 });
      fires.push({ id: 'sh1', t0: t - 900, attach: 'dd1', local: [0, 6, -25], kind: 'ship', radius: 12, plume: 400, smoke: 0.9 });
      break;
    }
  }
  app.plan = makePlan({ impacts, fires });
}
