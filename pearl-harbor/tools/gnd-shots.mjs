#!/usr/bin/env node
// gnd-shots - writes a tools/shot.mjs batch file for the terrain system's standard review views.
//   node tools/gnd-shots.mjs OUTDIR [tag] [view,view,...]  > shots.json
// Cameras are ground-relative (height above app.height.at), set through each shot's `eval`.
const VIEWS = {
  //            [x, z, height above ground], [tx, tz, target height above ground], fov
  yard_eye:     [[497, 1418, 2], [530, 1355, 4], 55],
  yard_1010:    [[330, 1150, 2], [470, 1290, 3], 55],
  yard_150:     [[250, 1700, 150], [560, 1330, 0], 50],
  hickam_eye:   [[330, 3560, 2], [150, 3350, 8], 55],
  hickam_150:   [[520, 3950, 150], [73, 3399, 0], 50],
  wheeler_eye:  [[-8560, -12840, 2], [-8440, -12990, 6], 55],
  wheeler_150:  [[-8200, -12500, 150], [-8480, -12980, 0], 50],
  ford_ramp_eye:[[-300, 990, 2], [-420, 1080, 0], 55],
  ford_150:     [[-900, 900, 150], [-200, 350, 0], 50],
  ewa_eye:      [[-8900, 4330, 2], [-8960, 4060, 4], 55],
  ewa_150:      [[-8500, 4800, 150], [-8900, 4250, 0], 50],
  kaneohe_eye:  [[19930, -8440, 2], [20040, -8540, 6], 55],
  kaneohe_150:  [[19700, -8100, 150], [20000, -8560, 0], 50],
  schofield_eye:[[-9600, -13995, 2], [-9740, -14140, 5], 55],
  schofield_150:[[-9300, -13500, 150], [-9700, -14100, 0], 50],
  cane_eye:     [[-5200, -6200, 2], [-5400, -6800, 1], 55],
  cane_150:     [[-5000, -5800, 150], [-5400, -6800, 0], 50],
  opana_eye:    [[-3470, -36050, 2], [-3300, -36400, 2], 55],
  opana_150:    [[-3800, -35600, 150], [-3300, -36300, 0], 50],
  tanks_150:    [[1750, 1250, 150], [2150, 750, 0], 50],
  honolulu_800: [[8200, 8200, 800], [10500, 5800, 0], 50],
  waikiki_800:  [[12000, 11500, 800], [14000, 9400, 0], 50],
  harbor_3k:    [[-3500, 5500, 3000], [300, 800, 0], 45],
  island_30k:   [[-6000, 34000, 30000], [0, -12000, 0], 45],
  hickam_top:   [[-250, 3050, 420], [-330, 2900, 0], 55],
  yard_top:     [[620, 1500, 380], [540, 1330, 0], 55],
  road_eye:     [[2452, 960, 2], [2462, 800, 1], 55],
  road_150:     [[2300, 1300, 150], [2460, 800, 0], 50],
  schofield_top:[[-9500, -13700, 450], [-9700, -14050, 0], 55],
  shore_eye:    [[-560, 1125, 3], [-300, 1030, 0], 55],
  shore_150:    [[-1500, 4700, 150], [-600, 4200, 0], 50],
};
const [outDir, tag = 'a', which] = process.argv.slice(2);
if (!outDir) { console.error('usage: gnd-shots.mjs OUTDIR [tag] [views]'); process.exit(2); }
const names = which ? which.split(',') : Object.keys(VIEWS);
const t = process.env.GND_T || '07:55';
const shots = names.map((n) => {
  const v = VIEWS[n]; if (!v) throw new Error('unknown view ' + n);
  const [[x, z, h], [tx, tz, th], fov] = v;
  return { out: `${outDir}/${tag}_${n}.png`, t, frames: 3,
    eval: `const g=(x,z)=>Math.max(0,app.height.at(x,z)); app.setCamera([${x},g(${x},${z})+${h},${z}],[${tx},g(${tx},${tz})+${th},${tz}],${fov});`,
    after: `const s=app.stats.system||{}; return { terrain: s.terrain, calls: app.stats.calls, tris: app.stats.triangles, frameMs: app.stats.frameMs };` };
});
console.log(JSON.stringify(shots, null, 1));
