// Node stand-in of the assembled film world for the editor's tools (renderer-free):
// the registry filled the way the browser fills it (ships, places, battle plan flights and groups,
// radar stations, vignettes), plus the director with a script loaded.
//
//   import { createFilmApp, loadDirector } from './film-env.mjs';
//   const app = await createFilmApp();
//   const dir = await loadDirector(app);            // src/systems/director/script.js
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { createNodeApp, ROOT } from './node-env.mjs';
import { T } from '../src/core/timeutil.js';

export { ROOT };

export async function createFilmApp({ quiet = true } = {}) {
  const app = await createNodeApp();
  const notes = [];
  const log = console.log, warn = console.warn, info = console.info;
  if (quiet) { console.log = () => {}; console.warn = () => {}; console.info = () => {}; }
  try {
    // ships
    const { createFleet } = await import('../src/systems/ships/fleet.js');
    const fleet = await createFleet(app);
    app._systems.set('ships', { id: 'ships', fleet, fires: fleet.fires, aaSites: fleet.aaSites, hits: fleet.hits, docks: fleet.docks, places: fleet.places, getShip: (id) => fleet.byId.get(id) || null });
    // installations (places only)
    try {
      const ins = await app.loadJSON('data/installations.json');
      for (const p of ins.places || []) if (!app.registry.has(p.id)) app.registry.addPoint(p.id, p.name, p.x, p.y || 0, p.z, { radius: p.radius || 400, info: { text: p.info } });
    } catch (e) { notes.push('installations: ' + e.message); }
    // battle plan
    try {
      const { buildPlan } = await import('../src/systems/battle/index.js');
      await buildPlan(app, {});
      for (const pr of (app.plan && app.plan.problems) || []) if (pr.code === 'builder') notes.push(`battle builder failed: ${pr.msg || pr.message || JSON.stringify(pr).slice(0, 160)}`);
      if (app.plan && app.plan.flights.length < 300) notes.push(`battle plan has only ${app.plan.flights.length} flights (a builder is missing or failed)`);
    } catch (e) { notes.push('battle: ' + e.message); }
    // radar
    try {
      const { createRadarLogic } = await import('../src/systems/radar/logic.js');
      const L = createRadarLogic(app, await app.loadJSON('data/radar.json'));
      L.registerEntities(app.registry);
      app._systems.set('radar', { id: 'radar', logic: L, events: L.events, plots: L.plots });
    } catch (e) { notes.push('radar: ' + e.message); }
    // people (vignette entities, as people/index.js registers them)
    try {
      const { createPopulation } = await import('../src/systems/people/vignettes.js');
      const pop = await createPopulation(app);
      for (const v of pop.vignettes) {
        const G = v.group, t0 = T(v.t0), t1 = v.t1 ? T(v.t1) : t0 + 1800, a = v.anchor;
        const h0 = a ? app.height.at(a.x, a.z) : 0, fixed = a ? new THREE.Vector3(a.x, (Number.isFinite(h0) ? Math.max(0, h0) : 0) + 1.2, a.z) : new THREE.Vector3();
        if (app.registry.has(v.entityId)) continue;
        app.registry.add({ id: v.entityId, kind: 'group', side: 'us', name: v.title, radius: G ? Math.min(G.radius, 80) : 30,
          getPosition: (t, out = new THREE.Vector3()) => (G ? G.getCenter(Math.max(t0, Math.min(t1, t)), out) : out.copy(fixed)), isActive: (t) => t >= t0 && t <= t1,
          info: { vignette: v.id, staged: !!G, camera: v.camera || null, text: (v.research.actions || [])[0] || '' } });
      }
      app._systems.set('people', { id: 'people', pop, listVignettes: () => pop.vignettes.map((v) => ({ id: v.id, entityId: v.entityId, title: v.title, t0: T(v.t0), t1: v.t1 ? T(v.t1) : null, staged: !!v.staged, present: !!v.present, camera: v.camera || null })) });
    } catch (e) { notes.push('people: ' + e.message); }
    app._systems.set('map', { id: 'map' });
  } finally { console.log = log; console.warn = warn; console.info = info; }
  app.ready = true;
  app.camera = { aspect: 16 / 9, fov: 35, position: new THREE.Vector3(), quaternion: new THREE.Quaternion() };
  app.filmNotes = notes;
  return app;
}

/** The director (the real module) with a script loaded and set up against `app`. */
export async function loadDirector(app, scriptPath = 'src/systems/director/script.js') {
  const dir = (await import('../src/systems/director/index.js')).default;
  const file = path.resolve(ROOT, scriptPath);
  if (!fs.existsSync(file)) throw new Error(`no script at ${file}`);
  const mod = await import(pathToFileURL(file).href);
  dir.app = app;
  app._systems.set('director', dir);
  const info = console.info; console.info = () => {};
  try { dir.loadScript(mod.default, { name: path.basename(file) }); dir.refresh(); } finally { console.info = info; }
  return dir;
}
