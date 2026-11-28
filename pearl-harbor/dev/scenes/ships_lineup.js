// Dev fixture: ship-kit inspection line-up on a flat sea.
//   ?scene=dev/scenes/ships_lineup.js&class=arizona,nevada      ids from classes/us_battleships.js, or 'all'
//   &lod=0|1|2|all   (all = the first ship three times, hero / mid / far side by side)     &variant=arizona_wreck[,amount]
//   &roll=150 (capsize angle, deg)   &burn=0.8   &layout=row|column   &spacing=70   &sea=0   &flags=0 (hide ensign + jack)
// Results: window.__shipStats = { id: { build ms per LOD, triangles, calls, dims, anchors summary } }
import * as THREE from 'three';
import { initShipKit, buildShip, makeHawsers } from '../../src/systems/ships/kit.js';
import { US_BATTLESHIPS, usBattleshipSpec } from '../../src/systems/ships/classes/us_battleships.js';

/**
 * EXAMPLE SPEC for class authors: a generic 1930s destroyer-sized ship (NOT a historical ship) exercising a raked bow,
 * a transom stern, a forecastle break, twin shafts and rudders, a raked funnel, a pole mast and preset gun mounts.
 */
const L = 104, Z = (f) => (f - 0.5) * L;
export const EXAMPLE_DD = {
  name: 'test_dd', key: 'test_dd', palette: 'us_ms1',
  hull: { length: L, beam: 10.8, draught: 3.6, freeboard: [[0, 6.2], [0.3, 4.9], [1, 4.6]], break: { t: 0.34, drop: 2.2 },
    bow: { type: 'raked', overhang: 3.2, forefoot: 3 }, stern: { type: 'transom', overhang: 0.6, cutaway: 9, width: 0.72 },
    entrance: 0.42, entranceN: 1.8, run: 0.34, deckEntrance: 0.36, deckEntranceN: 2.2, deckRun: 0.3, bilge: 3.2, flare: 1.8, tumblehome: 0.15,
    shafts: 2, propDia: 2.8, rudders: 2, bilgeKeel: { t0: 0.38, t1: 0.62, depth: 0.5 }, deck: 'steel', boot: { lo: -0.3, hi: 0.35 },
    portholes: [{ below: 1.1, z0: Z(0.06), z1: Z(0.32), spacing: 2.6 }] },
  parts: [
    { kind: 'gun', type: '5in38', at: [0, null, Z(0.12)], train: 0, part: 'mount1' },
    { kind: 'deckhouse', shape: { z0: Z(0.2), z1: Z(0.33), w: 3.6, front: 'round', rf: 3 }, h: 2.4, portholes: [{ y: 1.4, spacing: 2.2 }], doors: 1 },
    { kind: 'gun', type: '5in38', at: [0, 6.2 + 2.4 - 1.1, Z(0.215)], train: 0, part: 'mount2' },
    { kind: 'deckhouse', shape: { z0: Z(0.25), z1: Z(0.32), w: 3.2, front: 'round', rf: 2.6 }, y0: 7.4, h: 2.3, windows: [{ y: 1.1, h: 0.7 }], rail: 'dodger' },
    { kind: 'director', type: 'mk33', at: [0, 9.7, Z(0.285)] },
    { kind: 'mast_pole', part: 'foremast', at: [0, 9.7, Z(0.325)], height: 15, r: 0.22, rake: 3, crow: { y: 7, r: 0.6 }, yards: [{ y: 10, span: 6 }], halyardTo: [3, 9.9, Z(0.3)], stays: [[0, 5.9, Z(0.04)], [4.4, 3.2, Z(0.5)]] },
    { kind: 'funnel', part: 'funnel1', at: [0, null, Z(0.42)], height: 8.5, rx: 1.4, rz: 2.6, rake: 6, casing: { h: 1.4, grow: 0.5 } },
    { kind: 'deckhouse', shape: { z0: Z(0.36), z1: Z(0.62), w: 2.6 }, h: 2.2, doors: 2, walk: false },
    { kind: 'boat', type: 'whaleboat26', at: [3.6, null, Z(0.5)] }, { kind: 'boat', type: 'whaleboat26', at: [-3.6, null, Z(0.5)] },
    { kind: 'gun', type: '.50', at: [3.2, null, Z(0.63)], train: 90, mirror: true },
    { kind: 'deckhouse', shape: { z0: Z(0.7), z1: Z(0.8), w: 2.4 }, h: 2.2, doors: 1 },
    { kind: 'gun', type: '5in38open', at: [0, 4.6 + 2.2, Z(0.76)], train: 180, part: 'mount3' },
    { kind: 'gun', type: '5in38open', at: [0, null, Z(0.88)], train: 180, part: 'mount4' },
    { kind: 'rail', deckEdge: [Z(0.02), Z(0.335)] }, { kind: 'rail', deckEdge: [Z(0.345), Z(0.99)] },
    { kind: 'groundTackle', z: Z(0.05), capstanZ: Z(0.09), lockerZ: Z(0.11) }, { kind: 'bitts', zs: [Z(0.08), Z(0.5), Z(0.93)], inset: 0.8 },
    { kind: 'flagstaff', at: [0, null, Z(0.995)], height: 3.6, rake: 10, flag: 'us48', size: [1.9, 1.0], flagPart: 'ensign' },
  ],
};

export default async function (app) {
  const P = app.params;
  initShipKit(app);
  let ids = P.list('class') || ['arizona'];
  if (ids[0] === 'all') ids = US_BATTLESHIPS.slice();
  const lodP = P.str('lod', '0'), layout = P.str('layout', 'row'), spacing = P.num('spacing', layout === 'row' ? 70 : 230);
  const variant = P.list('variant'), roll = P.num('roll', 0), burn = P.num('burn', 0);
  const g = new THREE.Group(); g.name = 'ships_lineup';
  if (P.bool('sea', true)) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: 0x2a5566, roughness: 0.5, metalness: 0 }));
    sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true; g.add(sea);
  }
  const stats = (window.__shipStats = {});
  const list = lodP === 'all' ? [0, 1, 2].map((l) => ({ id: ids[0], lod: l })) : ids.map((id) => ({ id, lod: +lodP }));
  list.forEach((it, i) => {
    const spec = it.id === 'test_dd' ? EXAMPLE_DD : usBattleshipSpec(it.id);
    const t0 = performance.now();
    const ship = buildShip(spec, { lod: 2 });
    const tFar = performance.now() - t0;
    const st = (stats[it.id] = stats[it.id] || { buildMs: { far: +tFar.toFixed(1) }, lods: {} });
    for (const l of [1, 0]) { if (st.buildMs[l ? 'mid' : 'hero'] != null) continue; const t = performance.now(); ship.prebuild([l]); st.buildMs[l ? 'mid' : 'hero'] = +(performance.now() - t).toFixed(1); }
    for (const l of [0, 1, 2]) st.lods[['hero', 'mid', 'far'][l]] = ship.stats(l);
    st.dims = ship.dims; st.anchors = Object.fromEntries(Object.entries(ship.anchors).map(([k, v]) => [k, Array.isArray(v) && typeof v[0] !== 'number' ? v.length : v]));
    st.parts = Object.keys(ship.parts);
    ship.setLod(it.lod);
    if (variant) ship.setVariant(variant[0], variant[1] != null ? +variant[1] : 1);
    if (burn) ship.setDamage({ burn, zone: P.str('zone', 'fwd') });
    if (!P.bool('flags', true)) { ship.parts.ensign?.setVisible(false); ship.parts.jack?.setVisible(false); }
    if (P.bool('decks')) { // debug: draw the walkable rectangles
      const mat = new THREE.MeshBasicMaterial({ color: 0x33ff66, transparent: true, opacity: 0.45, depthWrite: false });
      for (const d of ship.anchors.decks) { const m = new THREE.Mesh(new THREE.PlaneGeometry(d.xMax - d.xMin - 0.3, d.zMax - d.zMin - 0.3), mat); m.rotation.x = -Math.PI / 2; m.position.set((d.xMin + d.xMax) / 2, d.y + 0.15, (d.zMin + d.zMax) / 2); ship.object.add(m); }
    }
    const pos = layout === 'row' ? new THREE.Vector3(-i * spacing, 0, 0) : new THREE.Vector3(0, 0, i * spacing);
    ship.object.position.copy(pos);
    if (roll) { ship.object.rotation.z = -roll * Math.PI / 180; ship.object.position.y = P.num('sink', -6); }
    g.add(ship.object);
    if (P.bool('hawsers')) { // mooring lines from the ship's chocks to imaginary bollards 26 m off the port side
      const pairs = ship.anchors.mooring.filter((m) => m.side === 'port').map((m) => ({ a: [pos.x + m.pos[0], m.pos[1], pos.z + m.pos[2]], b: [pos.x - 42, 1.6, pos.z + m.pos[2] * 1.12], sag: 1.5 }));
      g.add(makeHawsers(pairs, { origin: [pos.x, 0, pos.z] }));
    }
    const id = lodP === 'all' ? `${it.id}_lod${it.lod}` : it.id;
    app.registry.add({ id, kind: 'ship', side: 'us', name: it.id, radius: ship.dims.length / 2, getPosition: (_t, out = new THREE.Vector3()) => out.copy(pos).setY(8), isActive: () => true, model: ship.object, info: {} });
    (window.__ships = window.__ships || {})[id] = ship;
  });
  app.world.add(g);
}
