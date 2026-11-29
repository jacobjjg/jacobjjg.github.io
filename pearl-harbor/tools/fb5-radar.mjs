// fb5 (round 5 fixes): probe the Opana scope read-outs over the op_echo line.  node --import ./tools/node-three.mjs tools/fb5-radar.mjs
import { createNodeApp } from './node-env.mjs';
import { createRadarLogic } from '../src/systems/radar/logic.js';
import { T, fmtClock } from '../src/core/timeutil.js';
const app = await createNodeApp();
const logic = createRadarLogic(app, await app.loadJSON('data/radar.json'));
for (let t = T('07:02:00'); t <= T('07:02:12'); t += 1) {
  const s = logic.scopeState(t);
  console.log(fmtClock(t, true), s.mode, 'dial', s.dialMi, 'hair', s.hairlineMi && s.hairlineMi.toFixed(2), 'az', s.azimuthDeg.toFixed(1), 'readout', s.readoutAzDeg);
}
