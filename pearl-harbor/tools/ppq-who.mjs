#!/usr/bin/env node
// People debug helper (renderer-free): where is everybody in a vignette at a sim time?
//   node --import ./tools/node-three.mjs tools/ppq-who.mjs <vignette id> <HH:MM:SS> [--all] [--decks]
// Prints the group's centre, each named person (or everyone with --all): clip, frame, local and world position, and with
// --decks the ship's deck rectangles near the group's anchor.  Use it to aim cameras and to check that men stand on a deck.
import { createNodeApp } from './node-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { createFleet } from '../src/systems/ships/fleet.js';
import { createPopulation } from '../src/systems/people/vignettes.js';
import { evalPerson, makeOut, deckOf } from '../src/systems/people/behaviours.js';
import { CLIP_LIST } from '../src/systems/people/crowd_clips.js';
import * as THREE from 'three';

const [id, ts] = process.argv.slice(2), all = process.argv.includes('--all'), decks = process.argv.includes('--decks');
const app = await createNodeApp({ requireTerrain: true });
try { await createFleet(app); } catch (e) { console.log('ships not available:', e.message); }
try { const inst = await app.loadJSON('data/installations.json'); for (const p of inst.places || []) if (!app.registry.has(p.id)) app.registry.addPoint(p.id, p.name, p.x, p.y || 0, p.z); } catch (e) { /* none */ }
const pop = await createPopulation(app), G = pop.byId.get('vig_' + id) || pop.byId.get(id);
if (!G) { console.log('no group', id); process.exit(1); }
pop.ensureBuilt(G);
const t = T(ts), O = makeOut(), c = G.getCenter(t, new THREE.Vector3()), f = (v) => v.toFixed(1).padStart(8);
console.log(`${G.id} at ${fmtClock(t, true)}: ${G.people.length} people, centre ${f(c.x)}${f(c.y)}${f(c.z)}, radius ${G.radius.toFixed(0)}${G.entity ? ', on ' + G.entity.id + ' heading ' + (G.entity.state ? G.entity.state(t).heading.toFixed(0) + ' list ' + G.entity.state(t).list.toFixed(1) : '?') : ''}`);
G.prepare(t);
const count = {};
for (const p of G.people) {
  if (!evalPerson(p, t, G, O)) continue;
  const cl = CLIP_LIST[O.cA].name; count[cl] = (count[cl] || 0) + 1;
  if (all || p.name) console.log(`  ${(p.name || '-').padEnd(26)} ${cl.padEnd(14)} f${O.seg.f0}${O.seg.f1}  local ${f(O.lx)}${f(O.ly)}  world ${f(O.x)}${f(O.y)}${f(O.z)}`);
}
console.log('  clips:', JSON.stringify(count));
if (decks && G.entity) { const D = deckOf(G.entity), l = G.local || [0, 0, 0]; console.log('  bridge', JSON.stringify(G.entity.anchors.bridge), 'mainY', D.mainY.toFixed(1)); for (const r of D.all) if (Math.abs((r.zMin + r.zMax) / 2 - l[2]) < 22) console.log(`  deck y ${r.y.toFixed(1)}  x ${r.xMin.toFixed(1)}..${r.xMax.toFixed(1)}  z ${r.zMin.toFixed(1)}..${r.zMax.toFixed(1)}${D.rects.includes(r) ? '  (weather)' : ''}`); }
