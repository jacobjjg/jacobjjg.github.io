#!/usr/bin/env node
// lit-probe - writes a tools/shot.mjs batch that measures, in the browser, the light built-in materials really receive.
//   node tools/lit-probe.mjs OUTDIR TAG [times] > probe.json
//   node tools/shot.mjs --shots probe.json --query "script=demo" --nosys hud,controls,clouds --q medium --w 960 --h 540 --timeout 1200
//   python3 tools/lit-sheet.py ... (or read the PNG) - the afterResult of each shot lists the pixel positions of the probe points
// Three matte spheres float 400 m above the sea south of the harbor entrance (clear air, no casters): 18 % grey, the ships'
// 5-D Dark Gray and a 0.6 white.  The camera looks at them square to the sun's azimuth, so each shows its sunlit and its shadow
// half; the probe points are the sunlit side, the side away from the sun, the top, the bottom and the shadow side's lower quarter.
const [outDir, tag = 'p', timesArg] = process.argv.slice(2);
if (!outDir) { console.error('usage: lit-probe.mjs OUTDIR TAG [times]'); process.exit(2); }
const times = (timesArg || '03:45,05:58,06:27,07:02,07:55,10:40,17:10').split(',');
const EVAL = `
const P = [2500, 400, 9500];
let g = app._litProbe;
if (!g) {
  g = app._litProbe = new THREE.Group();
  const geo = new THREE.SphereGeometry(4, 64, 32);
  [[0x767676, -12], [0x45474a, 0], [0xcbcbcb, 12]].forEach(([c, dx]) => {
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: c, roughness: 1, metalness: 0 }));
    m.position.set(dx, 0, 0); g.add(m);
  });
  app.world.add(g);
}
g.position.set(P[0], P[1], P[2]);
const kd = app.getSystem('sky') && app.getSystem('sky').keyIsMoon ? app.env.moonDir : app.env.sunDir;
const h = Math.hypot(kd.x, kd.z) || 1, sx = kd.x / h, sz = kd.z / h;
// camera square to the light: the light comes from the right of the frame
const cx = P[0] + sz * 40, cz = P[2] - sx * 40;
g.rotation.set(0, Math.atan2(-sz, sx) , 0);
app.setCamera([cx, P[1] + 2, cz], [P[0], P[1], P[2]], 40);
app._litProbeDir = [sx, sz];
`;
const AFTER = `
const g = app._litProbe, out = {};
const [sx, sz] = app._litProbeDir; const v = new THREE.Vector3();
const pts = { sun: [sx, 0, sz], away: [-sx, 0, -sz], up: [0, 1, 0], down: [0, -1, 0], awayLow: [-sx * 0.7, -0.7, -sz * 0.7] };
g.children.forEach((m, i) => {
  const o = out['s' + i] = {};
  m.updateMatrixWorld();
  for (const k in pts) {
    const n = new THREE.Vector3(...pts[k]).normalize();
    // nudge toward the camera so the point is on the visible half
    const c = app.camera.position, wp = new THREE.Vector3().setFromMatrixPosition(m.matrixWorld);
    const tc = c.clone().sub(wp).normalize();
    n.addScaledVector(tc, 0.35).normalize();
    v.copy(wp).addScaledVector(n, 3.6);
    const p = app.project(v); o[k] = [Math.round(p.x), Math.round(p.y)];
  }
});
const s = app.getSystem('sky'), d = s && s.debug ? s.debug() : {};
out.env = { exposure: app.env.exposure, lift: app.env.shadowLift, ambientRatio: d.ambientRatio, ambientBR: d.ambientBR, envIntensity: d.env && d.env.intensity, keyIsMoon: d.keyIsMoon };
out.css = [innerWidth, innerHeight];
return out;`;
const shots = times.map((t) => ({ out: `${outDir}/${tag}_${t.replace(/:/g, '')}_probe.png`, t, frames: 2, eval: EVAL, after: AFTER }));
console.log(JSON.stringify(shots, null, 1));
