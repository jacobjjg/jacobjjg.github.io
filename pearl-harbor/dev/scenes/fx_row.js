// fx fixture: Battleship Row stand-in - four burning "battleships" in line, plumes leaning down-wind and merging.
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_row.js --t 08:30 --cam "1500,160,1300,-150,300,150,40"
import { makeSea, makeShip, T } from './fx_common.js';
export default async function (app) {
  const fx = app.getSystem('fx');
  makeSea(app);
  // fxdawn=1 moves the whole fixture to 05:40 so the fires can be judged in the dark (06:00 pre-dawn lighting test)
  const t0 = app.params.bool('fxdawn') ? T('05:36:00') : T('08:06:00');
  const fires = [
    // id, along-row offset m, fires [local z, radius, plume, start delay]
    ['bb1', -330, [[-45, 30, 900, 240], [10, 22, 700, 300]]],     // "Arizona": the giant column
    ['bb2', -110, [[-20, 20, 600, 60], [40, 16, 500, 200]]],      // "West Virginia"
    ['bb3', 110, [[0, 15, 450, 120]]],                             // "Oklahoma" area oil
    ['bb4', 330, [[30, 12, 380, 400]]],                            // "California"
  ];
  for (const [id, along, list] of fires) {
    const a = 45 * Math.PI / 180;
    const x = Math.sin(a) * along, z = -Math.cos(a) * along;
    makeShip(app, id, { x, z, heading: 45 });
    list.forEach(([lz, r, plume, dly], i) => fx.addFire({ id: `${id}_f${i}`, t0: t0 + dly, attach: id, local: [0, 10, lz], kind: 'ship', radius: r, plume,
      intensity: [[t0 + dly, 0.3], [t0 + dly + 60, 1]], smoke: 0.97 }));
  }
  // burning oil drifting between the ships
  fx.addFire({ id: 'oil1', t0: t0 + 300, pos: [-60, 0, 120], kind: 'oil', radius: 55, plume: 300, intensity: [[t0 + 300, 0], [t0 + 420, 1]] });
}
