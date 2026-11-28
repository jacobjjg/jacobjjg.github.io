// fx fixture: one burning battleship.  Proves statelessness: render t0 + 5 s, + 60 s, + 20 min, + 90 min directly.
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_fire.js --t 08:10:05 --cam "520,90,520,-40,60,-40,40"
// URL: fxmove=1 puts the ship under way at 5 m/s (trail test); fxkind=oil|aircraft|building|fuel changes the fire.
import { makeSea, makeShip, makeApron, T } from './fx_common.js';
export default async function (app) {
  const fx = app.getSystem('fx');
  const P = app.params;
  makeSea(app);
  const t0 = T('08:10:00');
  const kind = P.str('fxkind', 'ship');
  if (kind === 'ship') {
    makeShip(app, 'bb1', { heading: 45, speed: P.bool('fxmove') ? 5 : 0, t0 });
    fx.addFire({ id: 'f1', t0, t1: P.has('fxend') ? t0 + P.num('fxend') : undefined, attach: 'bb1', local: [0, 10, -42], kind: 'ship', radius: P.num('fxr', 26),
      intensity: [[t0, 0.25], [t0 + 15, 0.6], [t0 + 80, 1]], smoke: 0.95, plume: P.num('fxplume', 700) });
  } else if (kind === 'oil') {
    fx.addFire({ id: 'f1', t0, pos: [0, 0, 0], kind: 'oil', radius: P.num('fxr', 70), intensity: [[t0, 0], [t0 + 30, 1]], plume: 260 });
  } else {
    makeApron(app, 0, 0);
    fx.addFire({ id: 'f1', t0, pos: [0, 1.5, 0], kind, radius: P.num('fxr', kind === 'aircraft' ? 5.5 : 14), intensity: [[t0, 0], [t0 + 10, 1]] });
  }
}
