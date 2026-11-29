// Pre-step for node checks of the second wave: registers the ship entities (carriers, targets) and exposes the ships
// system's lists the way the browser does.   node --import ./tools/node-three.mjs tools/plan-check.mjs --only wave2 --pre tools/w2-pre.mjs
import { createFleet } from '../src/systems/ships/fleet.js';
export default async (app) => {
  const fleet = await createFleet(app);
  // the airfields and yards the installations system registers in the browser (targets of strafing and level bombing)
  try { const ins = await app.loadJSON('data/installations.json'); for (const p of ins.places || []) if (!app.registry.get(p.id)) app.registry.addPoint(p.id, p.name, p.x, p.y || 0, p.z, { radius: p.radius || 400, info: p.info || {} }); } catch (e) { /* optional */ }
  app._systems.set('ships', { id: 'ships', fleet, fires: fleet.fires, aaSites: fleet.aaSites, hits: fleet.hits, docks: fleet.docks });
  return fleet;
};
