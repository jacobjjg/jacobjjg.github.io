// Stress / performance fixture: N aircraft of mixed types in the air at once through the instanced renderer.
//   ?scene=dev/scenes/air_perf.js&n=400&types=a6m,b5n,d3a   (default: the first-wave mix)   &all=1 uses every type
// window.__airPerf() -> { added, hero, mid, far, speck, discs, buckets, cpuMs (average over 20 calls) }
import * as THREE from 'three';
import { AircraftRenderer, AIRCRAFT_TYPES } from '../../src/systems/aircraft/renderer.js';
import { attitudeQuat } from './air_common.js';
import { rng } from '../../src/core/math.js';

export default async function (app) {
  const P = app.params;
  const n = P.num('n', 400);
  const types = P.bool('all') ? Object.keys(AIRCRAFT_TYPES) : (P.list('types') || ['b5n', 'b5n', 'd3a', 'a6m']);
  const r = new AircraftRenderer(app, { capacityPerType: n, maxAircraft: Math.max(1024, n) });
  const rand = rng('air_perf');
  const carriers = ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku'];
  const list = [];
  // groups of nine in vics, stacked into a long column like the first wave en route
  const groups = Math.ceil(n / 9);
  for (let g = 0; g < groups; g++) {
    const type = types[g % types.length], info = AIRCRAFT_TYPES[type];
    const gx = ((g % 5) - 2) * 260 + rand.range(-30, 30), gz = Math.floor(g / 5) * 330 + rand.range(-30, 30), gy = 3000 + ((g * 7) % 5) * 60;
    for (let i = 0; i < 9 && list.length < n; i++) {
      const s = Math.floor(i / 3), w = i % 3;
      const x = gx + [0, -60, 60][s] + [0, -20, 20][w], z = gz + [0, 55, 55][s] + [0, 18, 18][w];
      list.push({ type, pos: new THREE.Vector3(x, gy + s * 3 + w * 1.5, z), variant: { carrier: carriers[g % 6], number: 1 + i + 9 * (g % 3), leader: i === 0 ? 2 : 0, unit: info.side === 'us' ? undefined : undefined }, load: info.loads[0] || null, phase: rand() * 10 });
    }
  }
  const q = new THREE.Quaternion(), tmp = new THREE.Vector3();
  const feed = () => {
    const t = app.time.sim;
    r.begin();
    for (const a of list) {
      tmp.copy(a.pos); tmp.y += Math.sin(t * 0.5 + a.phase) * 0.6;
      r.add({ type: a.type, position: tmp, quaternion: attitudeQuat(180, 1.5, Math.sin(t * 0.3 + a.phase) * 2, q), variant: a.variant, load: a.load, gear: 0, prop: 1 });
    }
    r.end(app.camera);
  };
  app.use({ id: 'air_perf', order: 40, update: feed });
  app._ordered = app.systems.slice().sort((a, b) => a.order - b.order);
  window.__airR = r;
  window.__airPerf = () => { let ms = 0; for (let i = 0; i < 20; i++) { const t0 = performance.now(); feed(); ms += performance.now() - t0; } return { ...r.stats, cpuMs: +(ms / 20).toFixed(3), n: list.length }; };
  // renderer-only cost: add() and end() timed separately with precomputed poses (best of several batches)
  window.__airBench = (iters = 60) => {
    const items = list.map((a) => ({ type: a.type, position: a.pos, quaternion: attitudeQuat(180, 1.5, 0), variant: a.variant, load: a.load, gear: 0, prop: 1 }));
    let bestAdd = 1e9, bestEnd = 1e9;
    for (let b = 0; b < 5; b++) {
      let ta = 0, te = 0;
      for (let i = 0; i < iters; i++) {
        const t0 = performance.now(); r.begin(); for (let j = 0; j < items.length; j++) r.add(items[j]); const t1 = performance.now(); r.end(app.camera); te += performance.now() - t1; ta += t1 - t0;
      }
      bestAdd = Math.min(bestAdd, ta / iters); bestEnd = Math.min(bestEnd, te / iters);
    }
    return { n: items.length, addMs: +bestAdd.toFixed(3), endMs: +bestEnd.toFixed(3), totalMs: +(bestAdd + bestEnd).toFixed(3), ...r.stats };
  };
  app.setCamera([420, 3180, -260], [0, 3000, 500], 40);
}
