#!/usr/bin/env node
// lit-matrix - writes a tools/shot.mjs batch for the lighting / exposure / sea review matrix (times x views).
//   node tools/lit-matrix.mjs OUTDIR TAG [times] [views] > shots.json
//   node tools/shot.mjs --shots shots.json --query "script=demo" --nosys hud,controls --q medium --w 960 --h 540 --timeout 1200
// times: comma list of HH:MM[:SS] (default: the nine matrix times); views: comma list of the names below (default: all eight).
// File names: OUTDIR/TAG_<hhmmss>_<view>.png.  Each shot's afterResult carries the sky debug numbers (ambient, sun, exposure).
const TIMES = ['03:45', '05:58', '06:27', '07:02', '07:55', '08:06:12', '09:05', '10:40', '17:10'];
const VIEWS = {
  // ground-relative cameras: [x, z, height above ground], [tx, tz, target height above ground], fov
  harbor3k: { cam: [[-3500, 5500, 3000], [300, 800, 0], 45] },
  row600: { look: ['arizona', 600, 135, 10] },
  hickam: { cam: [[330, 3560, 2], [150, 3350, 8], 55] },
  wheeler: { cam: [[-8560, -12840, 2], [-8440, -12990, 6], 55] },
  opana: { look: ['opana_radar', 55, 150, 3] },
  akagi: { look: ['akagi', 200, 40, 8] },
  seadown: { cam: [[-20000, 30000, 2000], [-20000, 29990, 0], 45] },
  island60k: { cam: [[-10000, 45000, 35000], [0, -12000, 0], 45] },
  // extra sea views (not part of the 9 x 8 matrix; ask for them by name)
  reefdown: { cam: [[0, 7000, 2600], [0, 6990, 0], 50] },               // harbor entrance channel through the reef flats and the drop-off, straight down
  sea300: { cam: [[-16000, 26000, 300], [-14000, 22000, 0], 50] },      // open sea from 300 m, toward the island
  sea30k: { cam: [[-30000, 40000, 30000], [-30000, 39900, 0], 45] },    // open sea straight down from 30 km
  sea900: { cam: [[-20000, 30000, 900], [-20000, 29990, 0], 45] },      // open sea straight down from 900 m (below the cloud base; seadown at 2 km is often inside the layer)
  sea900w: { cam: [[40000, -35000, 900], [40000, -35010, 0], 45] },      // windward open sea (trade-wind whitecaps) straight down from 900 m
  shadeside: { look: ['nevada', 150, 320, 10, 35] },                      // shadow side of a battleship (Measure 1 5-D) against the light
  rowtop: { cam: [[250, 420, 900], [250, 410, 0], 50] },                // Battleship Row straight down from 900 m
  glitter: { cam: [[-9000, 12000, 600], [3000, 4000, 0], 45] },         // toward the morning sun over the sea south of the entrance
  entrance: { cam: [[-2200, 9200, 350], [-1000, 5500, 0], 50] },        // reef flats and the entrance channel, oblique
};
const [outDir, tag = 'a', timesArg, viewsArg] = process.argv.slice(2);
if (!outDir) { console.error('usage: lit-matrix.mjs OUTDIR TAG [times] [views]'); process.exit(2); }
const times = timesArg && timesArg !== '-' ? timesArg.split(',') : TIMES;
const views = viewsArg && viewsArg !== '-' ? viewsArg.split(',') : ['harbor3k', 'row600', 'hickam', 'wheeler', 'opana', 'akagi', 'seadown', 'island60k'];
const AFTER = `const s=app.getSystem('sky'); const d=s&&s.debug?s.debug():{}; const e=app.env; const sys=app.stats.system||{};
  return { exposure:+e.exposure.toFixed(3), grade: app.getSystem('post')&&app.getSystem('post').gradeState||null, sunEl:d.sunElevation, moonEl:d.moonElevation, keyIsMoon:d.keyIsMoon, preExposure:d.preExposure,
    sun:d.sunColor, moon:d.moonColor, ambSky:d.ambientSky, ambGround:d.ambientGround, bounce:d.bounce, envIntensity:d.env&&d.env.intensity, shadow:d.shadow,
    oceanHooks:(app.getSystem('ocean')||{}).hooks, lift:e.shadowLift, calls:app.stats.calls, tris:app.stats.triangles, ms:{sky:sys.sky, ocean:sys.ocean, post:sys.post, clouds:sys.clouds} };`;
const shots = [];
for (const t of times) {
  for (const name of views) {
    const v = VIEWS[name]; if (!v) throw new Error('unknown view ' + name);
    const s = { out: `${outDir}/${tag}_${t.replace(/:/g, '')}_${name}.png`, t, frames: 3, after: AFTER };
    if (v.look) s.look = v.look;
    else {
      const [[x, z, h], [tx, tz, th], fov] = v.cam;
      s.eval = `const g=(x,z)=>Math.max(0,app.height.at(x,z)); app.setCamera([${x},g(${x},${z})+${h},${z}],[${tx},g(${tx},${tz})+${th},${tz}],${fov});`;
    }
    shots.push(s);
  }
}
console.log(JSON.stringify(shots, null, 1));
