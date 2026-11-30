// ac7: exhaust anchors per single-engine type (what renderer.js typeMaterials feeds planekit_shader uExh)
import { AIRCRAFT_TYPES } from '../src/systems/aircraft/renderer.js';
for (const [id, t] of Object.entries(AIRCRAFT_TYPES)) if (t.engines === 1) console.log(id, JSON.stringify((t.anchors.exhausts || []).slice(0, 4).map((e) => e.map((v) => +v.toFixed(2)))));
