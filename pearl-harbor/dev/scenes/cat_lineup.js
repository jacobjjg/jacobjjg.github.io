// Dev fixture: ship-catalogue contact sheets (classes/ijn.js, us_combatants.js, us_auxiliaries.js, us_battleships.js) on a flat sea.
//   ?scene=dev/scenes/cat_lineup.js&class=akagi,kaga | all:ijn | all:usc | all:usa   (one ship per distinct spec key for all:*)
//   &layout=sheet (rows of ships end to end, broadside to a camera in the east; &rowlen=640&rowgap=150) | row (abreast, &spacing=70)
//   &lod=0|1|2|all (all = every listed ship at hero / mid / far, one row per ship)   &variant=name[,amount] (ships that have it)
//   &variants=a,b,-,c (parallel to the class list)&amount=1   &from=n&count=m (slice of the list)   &sea=0   &roll=deg   &spots=1&load=36 (carriers: dummy aircraft on anchors.deckSpots)
// Results: window.__shipStats[id] = { lods: { hero, mid, far }, dims, pos }, window.__ships[id]
import * as THREE from 'three';
import { initShipKit, buildShip } from '../../src/systems/ships/kit.js';

const FILES = { ijn: ['ijn.js', 'ijnSpec'], usc: ['us_combatants.js', 'usCombatantSpec'], usa: ['us_auxiliaries.js', 'usAuxiliarySpec'], bb: ['us_battleships.js', 'usBattleshipSpec'] };

export default async function (app) {
  const P = app.params;
  initShipKit(app);
  const mods = {};
  for (const k in FILES) { try { mods[k] = await import(`../../src/systems/ships/classes/${FILES[k][0]}`); } catch (e) { console.warn('cat_lineup: ' + FILES[k][0] + ' not loaded: ' + e.message); } }
  const specOf = (id) => {
    for (const k in mods) { const m = mods[k]; if (m.SHIPS ? m.SHIPS[id] : (m.US_BATTLESHIPS || []).includes(id)) return m[FILES[k][1]](id); }
    for (const k in mods) { try { return mods[k][FILES[k][1]](id); } catch { /* next */ } }
    throw new Error('cat_lineup: unknown ship ' + id);
  };
  let ids = P.list('class') || ['akagi'];
  if (ids[0].startsWith('all:')) {
    const m = mods[ids[0].slice(4)], seen = new Set(); ids = [];
    for (const id of Object.keys(m.SHIPS)) { const key = m[FILES[P.list('class')[0].slice(4)][1]](id).key; if (!seen.has(key)) { seen.add(key); ids.push(id); } }
  }
  const from = P.num('from', 0), count = P.num('count', 999); ids = ids.slice(from, from + count);
  const lodP = P.str('lod', '0'), layout = P.str('layout', 'sheet'), variant = P.list('variant');
  const g = new THREE.Group(); g.name = 'cat_lineup';
  if (P.bool('sea', true)) { const sea = new THREE.Mesh(new THREE.PlaneGeometry(40000, 40000), new THREE.MeshStandardMaterial({ color: 0x2a5566, roughness: 0.5, metalness: 0 })); sea.rotation.x = -Math.PI / 2; sea.receiveShadow = true; g.add(sea); }
  const stats = (window.__shipStats = {}); window.__ships = {};
  const list = lodP === 'all' ? ids.flatMap((id) => [0, 1, 2].map((l) => ({ id, lod: l }))) : ids.map((id) => ({ id, lod: +lodP }));
  const variants = P.list('variants') || [];      // parallel to the class list ('-' = none)
  const rowLen = P.num('rowlen', 640), rowGap = P.num('rowgap', 150), spacing = P.num('spacing', 70), gap = P.num('gap', 26);
  let row = 0, zc = 0;
  list.forEach((it, i) => {
    const spec = specOf(it.id), ship = buildShip(spec, { lod: 2 }), L = ship.dims.length;
    const st = (stats[it.id] = stats[it.id] || { lods: {}, dims: ship.dims });
    for (const l of [0, 1, 2]) st.lods[['hero', 'mid', 'far'][l]] = ship.stats(l);
    ship.setLod(it.lod);
    if (variant && (spec.variants || {})[variant[0]]) ship.setVariant(variant[0], variant[1] != null ? +variant[1] : 1);
    if (variants[i] && variants[i] !== '-') ship.setVariant(variants[i], P.num('amount', 1));
    let pos;
    if (layout === 'row') pos = new THREE.Vector3(-i * spacing, 0, 0);
    else { if (zc > 0 && (zc + L > rowLen || (lodP === 'all' && it.lod === 0))) { row++; zc = 0; } pos = new THREE.Vector3(-row * rowGap, 0, rowLen / 2 - zc - L / 2); zc += L + gap; }   // bows to the north (right of a camera in the east)
    if (st.pos) st.pos2 = pos.toArray(); else st.pos = pos.toArray();
    ship.object.position.copy(pos);
    if (P.num('roll', 0)) ship.object.rotation.z = -P.num('roll', 0) * Math.PI / 180;
    if (P.bool('spots') && ship.anchors.deckSpots) {   // debug: a deck load on the parking spots (12 m span crosses)
      const mat = new THREE.MeshStandardMaterial({ color: 0x9aa39a, roughness: 0.8 }), n = P.num('load', 36);
      ship.anchors.deckSpots.slice(0, n).forEach((sp) => { for (const [w, l, dz] of [[12, 2.2, -1], [1.2, 9, 1.5], [4.4, 1.2, 5.4]]) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.5, l), mat); m.position.set(sp[0], sp[1] + 1.2, sp[2] + dz); ship.object.add(m); } });
    }
    g.add(ship.object);
    const id = lodP === 'all' ? `${it.id}_lod${it.lod}` : it.id;
    app.registry.add({ id, kind: 'ship', side: null, name: it.id, radius: L / 2, getPosition: (_t, out = new THREE.Vector3()) => out.copy(pos).setY(8), isActive: () => true, model: ship.object, info: {} });
    window.__ships[id] = ship;
  });
  app.world.add(g);
}
