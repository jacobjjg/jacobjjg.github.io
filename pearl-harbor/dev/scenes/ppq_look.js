// People close-up fixture (polish round).   ?scene=dev/scenes/ppq_look.js&sys=sky,people&case=<name>
//   case=lineup   every dress with its headgear at 10 m (front row), the action clips with their props behind; a wall on the
//                 sun side throws its shadow over half of the rows (shadow-map receive test).   --t 07:56
//   case=list     a deck box listing 24 deg to port with men standing, sitting and lying on it (contact shadows on a
//                 listing deck) beside the same men on level ground.                           --t 07:56
// The fixture owns the page: flat ground at y = 0, the real population is dropped.
import * as THREE from 'three';
import { T } from '../../src/core/timeutil.js';
import { attitudeQuat } from '../../src/core/geo.js';
import { DRESS_LIST } from '../../src/systems/people/behaviours.js';

export default async (app) => {
  const people = app.getSystem('people');
  if (!people) { console.error('ppq_look: the people system is not loaded'); return; }
  const kase = app.params.str('case', 'lineup'), t0 = T('07:40'), t1 = T('08:30');
  app.height.at = () => 0; app.height.isWater = () => false; app.height.depth = () => 0;
  people.pop.groups.length = 0; people.pop.byId.clear();
  const std = (c, r = 0.95) => new THREE.MeshStandardMaterial({ color: c, roughness: r });
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(4000, 4000), std(0x8d897e)); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; app.world.add(ground);

  if (kase === 'lineup') {
    const wall = new THREE.Mesh(new THREE.BoxGeometry(1, 4.2, 7), std(0x6b7177, 0.8)); wall.position.set(9.5, 2.1, -1.2); wall.castShadow = wall.receiveShadow = true; app.world.add(wall);
    const ACT = [['gunner', 'navy_whites', 'mg'], ['kneel', 'dungarees'], ['fire_rifle', 'marine_khaki', 'rifle'], ['salute', 'navy_whites'], ['haul', 'navy_whites'], ['play', 'band'], ['wave_cap', 'jp_deck'], ['cheer', 'jp_deck'],
      ['carry_box', 'dungarees'], ['lie_wounded', 'skivvies'], ['sit_ground', 'skivvies'], ['look_up', 'civilian_m'], ['point_sky', 'army_khaki'], ['run', 'skivvies'], ['walk', 'nurse'], ['crouch', 'army_helmet'], ['prone', 'army_khaki'], ['loader', 'dungarees'], ['hose', 'navy_whites'], ['carry_man', 'navy_whites'], ['phone', 'army_khaki'], ['lie_dead', 'navy_whites']];
    people.addGroup({ id: 'ppq_lineup', anchor: [0, 0, 0], radius: 60, t0, t1, build(C) {
      DRESS_LIST.forEach((d, i) => { const tl = C.man({ t: t0, pos: [(i - (DRESS_LIST.length - 1) / 2) * 1.05, 0, 0], frame: 0, dress: d, face: 180 + (i % 3 - 1) * 25 }); tl.p.scale = 1; tl.hold(i % 4 === 1 ? 'attention' : i % 4 === 3 ? 'stand_ease' : 'idle', t1); });
      ACT.forEach(([clip, d, prop], i) => {
        if (!people.clips[clip]) return;
        const x = (i - (ACT.length - 1) / 2) * 1.5, travel = people.clips[clip].kind === 'travel';
        const tl = C.man({ t: t0, pos: [x, 0, travel ? -3 - 1200 : -3], frame: 0, dress: d, face: 180 }); tl.p.scale = 1;
        if (travel) tl.go(clip, [x, 0, -3 + 1200], { speed: 1 }); else tl.hold(clip, t1, 180, prop ? { prop } : undefined);
      });
    } });
    app.setCamera([0, 2.3, 11], [0, 1.0, -1.2], 40);
  }

  if (kase === 'list') {
    const roll = -24, L = 30, B = 14, dy = 3, q = new THREE.Quaternion(), p = new THREE.Vector3(-9, 0, 0);
    const g = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(B, dy + 6, L), std(0x6b7177, 0.8)); hull.position.y = (dy - 6) / 2; hull.castShadow = true; g.add(hull);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(B - 0.2, L - 0.2), std(0x9a8a6c, 0.9)); deck.rotation.x = -Math.PI / 2; deck.position.y = dy + 0.02; deck.receiveShadow = true; g.add(deck);
    const house = new THREE.Mesh(new THREE.BoxGeometry(3, 4, 6), std(0x565b60, 0.8)); house.position.set(4.5, dy + 2, 4); house.castShadow = house.receiveShadow = true; g.add(house);
    g.position.copy(p); attitudeQuat(0, 0, roll, g.quaternion); app.world.add(g);
    app.registry.add({ id: 'ppq_box', kind: 'ship', side: 'us', type: 'BB', name: 'box', length: L, beam: B, draught: 6, radius: 30, model: g, info: {},
      anchors: { decks: [{ y: dy, xMin: -B / 2 + 0.3, xMax: B / 2 - 0.3, zMin: -L / 2 + 0.3, zMax: L / 2 - 0.3 }], aa: [] },
      getPosition: (t, out = new THREE.Vector3()) => out.copy(p), isActive: () => true,
      state: () => ({ heading: 0, speed: 0, list: roll, trim: 0, sink: 0, capsized: 0, afloat: true, underway: false }),
      localToWorld: (t, l, out = new THREE.Vector3()) => out.set(l[0], l[1], l[2]).applyQuaternion(attitudeQuat(0, 0, roll, q)).add(p) });
    const CL = ['idle', 'attention', 'look_up', 'sit_ground', 'lie_wounded', 'kneel', 'crouch', 'stand_ease', 'point_sky', 'lie_dead', 'gunner', 'idle'];
    const men = (C, frame, x0, y) => CL.forEach((c, i) => { const tl = C.man({ t: t0, pos: [x0 + (i % 4) * 2.2, y, -5 + Math.floor(i / 4) * 3.2], frame, dress: ['navy_whites', 'dungarees', 'skivvies'][i % 3], face: 150 }); tl.p.scale = 1; tl.hold(c, t1, 150, c === 'gunner' ? { prop: 'mg' } : undefined); });
    people.addGroup({ id: 'ppq_list', anchor: 'ppq_box', local: [0, dy, 0], radius: 40, t0, t1, build(C) { men(C, 1, -5.5, dy); } });
    people.addGroup({ id: 'ppq_flat', anchor: [8, 0, 0], radius: 40, t0, t1, build(C) { men(C, 0, 5, 0); } });
    app.setCamera([4, 9, 22], [0, 2.2, -1], 38);
  }
  window.__ppl = people;
};
