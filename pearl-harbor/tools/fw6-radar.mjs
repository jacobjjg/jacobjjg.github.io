// fw6: the radar van anchors registered renderer-free (logic.registerEntities) - positions at a few times
import { createNodeApp } from './node-env.mjs';
import { createRadarLogic } from '../src/systems/radar/logic.js';
import { T } from '../src/core/timeutil.js';
const app = await createNodeApp();
const L = createRadarLogic(app, await app.loadJSON('data/radar.json'));
const ids = L.registerEntities(app.registry);
console.log('ids', ids.join(' '));
for (const id of ['opana_van', 'opana_operators', 'opana_radar']) {
  const e = app.registry.get(id); if (!e) { console.log(id, 'MISSING'); continue; }
  for (const tt of ['06:50', '07:00:24', '07:30', '07:50']) { const p = e.getPosition(T(tt)); console.log(id, tt, p.toArray().map((v) => v.toFixed(2)).join(','), 'active', e.isActive ? e.isActive(T(tt)) : true); }
}
console.log(JSON.stringify(app.registry.get('opana_van').info));
