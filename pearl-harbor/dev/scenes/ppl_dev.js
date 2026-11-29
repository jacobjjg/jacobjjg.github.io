// People dev fixture.   ?scene=dev/scenes/ppl_dev.js&sys=sky,people&case=<name>
//   case=sheet      every clip at three phases, labelled (hero LOD)
//   case=formation  200 men at morning colours with band and colour guard
//   case=deck       battleship-sized deck box that rolls to 150 deg from 08:00:20 over six minutes: men to the high side, over
//                   the rail, round the hull, sliding, jumping and swimming.  Time strip: --t 08:00:10, 08:01:40, 08:03:00, 08:04:30, 08:06:30, 08:09:00
//   case=apron      men running across an apron from 07:55:20 (fake parking rows)
//   case=carrier    carrier-sized deck box, crews cheering at 06:00-06:16 (dawn)
//   case=swim       swimmers and three boats (08:10)
//   case=far        2,000 people (n=2000) on open ground
// The fixture owns the page: it replaces app.height with a flat plane (land at y = 0, or open water for deck / swim / carrier)
// so that the generators have something simple to stand on.  Real-system tests need no fixture:
//   node tools/shot.mjs --sys sky,terrain,ocean,installations,ships,people --t 08:00:30 --eval "app.getSystem('people').lookAtVignette('nevada_band_national_anthem')"
import * as THREE from 'three';
import { T } from '../../src/core/timeutil.js';
import { attitudeQuat } from '../../src/core/geo.js';
import { CLIP_LIST } from '../../src/systems/people/crowd_clips.js';

export default async (app) => {
  const people = app.getSystem('people');
  if (!people) { console.error('ppl_dev: the people system is not loaded'); return; }
  const P = app.params, kase = P.str('case', 'sheet'), G = people.gen, sm = (x) => { x = Math.max(0, Math.min(1, x)); return x * x * (3 - 2 * x); };
  const wet = ['deck', 'swim', 'carrier'].includes(kase);
  app.height.at = () => (wet ? -12 : 0); app.height.isWater = () => wet; app.height.depth = () => (wet ? 12 : 0);
  // drop everything the real population registered: the fixture shows only its own groups
  people.pop.groups.length = 0; people.pop.byId.clear();
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshStandardMaterial(wet ? { color: 0x1c3a44, roughness: 0.3 } : { color: 0x8d897e, roughness: 0.95 }));
  ground.rotation.x = -Math.PI / 2; ground.position.y = wet ? -0.02 : 0; ground.receiveShadow = true; app.world.add(ground);
  const hooks = [];
  const orig = people.update; people.update = function (a) { for (const h of hooks) h(a.time.sim); orig.call(people, a); };

  function boxShip(id, o) {
    const L = o.L, B = o.B, dy = o.deckY, dr = o.draught || 9;
    const g = new THREE.Group(), hull = new THREE.Mesh(new THREE.BoxGeometry(B, dy + dr, L), new THREE.MeshStandardMaterial({ color: 0x6b7177, roughness: 0.8 }));
    hull.position.y = (dy - dr) / 2; g.add(hull);
    const deck = new THREE.Mesh(new THREE.PlaneGeometry(B - 0.4, L - 0.4), new THREE.MeshStandardMaterial({ color: o.deckColor || 0x9a8a6c, roughness: 0.9 })); deck.rotation.x = -Math.PI / 2; deck.position.y = dy + 0.02; g.add(deck);
    const bot = new THREE.Mesh(new THREE.PlaneGeometry(B - 0.2, L - 0.2), new THREE.MeshStandardMaterial({ color: 0x6f2a22, roughness: 0.9 })); bot.rotation.x = Math.PI / 2; bot.position.y = -dr - 0.02; g.add(bot);
    for (const it of o.blocks || []) { const m = new THREE.Mesh(new THREE.BoxGeometry(it[3], it[4], it[5]), new THREE.MeshStandardMaterial({ color: 0x565b60, roughness: 0.8 })); m.position.set(it[0], it[1] + it[4] / 2, it[2]); g.add(m); }
    app.world.add(g);
    const q = new THREE.Quaternion(), p = new THREE.Vector3(o.x || 0, 0, o.z || 0), roll = o.roll || (() => 0), decks = [];
    // walkable deck = the box top minus the blocks (as the ship kit does)
    const cuts = (o.blocks || []).map((b) => [b[0] - b[3] / 2 - 0.6, b[0] + b[3] / 2 + 0.6, b[2] - b[5] / 2 - 0.6, b[2] + b[5] / 2 + 0.6]).sort((a, b) => a[2] - b[2]);
    let z = -L / 2 + 0.8;
    for (const c of cuts) { if (c[2] > z) decks.push({ y: dy, xMin: -B / 2 + 0.4, xMax: B / 2 - 0.4, zMin: z, zMax: c[2] }); decks.push({ y: dy, xMin: -B / 2 + 0.4, xMax: c[0], zMin: c[2], zMax: c[3] }, { y: dy, xMin: c[1], xMax: B / 2 - 0.4, zMin: c[2], zMax: c[3] }); z = c[3]; }
    decks.push({ y: dy, xMin: -B / 2 + 0.4, xMax: B / 2 - 0.4, zMin: z, zMax: L / 2 - 0.8 });
    const e = { id, kind: 'ship', side: o.side || 'us', type: o.type || 'BB', name: id, length: L, beam: B, draught: dr, radius: L * 0.6, model: g, info: {},
      anchors: { decks, aa: o.aa || [], bridge: o.bridge || [0, dy + 8, -L * 0.12], flightDeck: o.flightDeck ? { y: dy, xMin: -B / 2 + 0.4, xMax: B / 2 - 0.4, zMin: -L / 2 + 0.8, zMax: L / 2 - 0.8 } : undefined, deckSpots: o.deckSpots, island: o.island },
      getPosition: (t, out = new THREE.Vector3()) => out.copy(p), getQuaternion: (t, out = new THREE.Quaternion()) => attitudeQuat(o.heading || 0, 0, roll(t), out), isActive: () => true,
      state: (t) => ({ heading: o.heading || 0, speed: 0, list: roll(t), trim: 0, sink: 0, capsized: sm((Math.abs(roll(t)) - 40) / 60), afloat: Math.abs(roll(t)) < 60, underway: false }),
      localToWorld: (t, l, out = new THREE.Vector3()) => out.set(l[0], l[1], l[2]).applyQuaternion(attitudeQuat(o.heading || 0, 0, roll(t), q)).add(p),
      worldToLocal: (t, w, out = new THREE.Vector3()) => out.copy(w).sub(p).applyQuaternion(attitudeQuat(o.heading || 0, 0, roll(t), q).invert()) };
    app.registry.add(e);
    hooks.push((t) => { g.position.copy(p); attitudeQuat(o.heading || 0, 0, roll(t), g.quaternion); });
    return e;
  }

  if (kase === 'sheet') {
    const t = T('07:55'), cols = 9, sx = 3.6, sz = 4.2, labels = [];
    people.addGroup({ id: 'ppl_sheet', anchor: [0, 0, 0], radius: 60, t0: t - 100, t1: t + 100, build(C) {
      CLIP_LIST.forEach((c, i) => {
        const col = i % cols, row = Math.floor(i / cols), x0 = (col - (cols - 1) / 2) * sx, z0 = row * sz;
        const dress = ['navy_whites', 'dungarees', 'skivvies', 'army_helmet', 'marine_khaki', 'jp_deck', 'jp_aircrew', 'civilian_m', 'nurse', 'navy_khaki'][i % 10];
        for (let k = 0; k < 3; k++) {
          const f = [0.12, 0.45, 0.78][k], dur = c.kind === 'oneshot' ? (c.fit ? 2 : c.dur) : c.kind === 'inout' ? 6 : 10;
          const ts = c.kind === 'oneshot' ? t - f * dur : c.kind === 'inout' ? t - [0.2, 3, 5.8][k] : t - 50;
          const y = c.water ? 0.9 : c.name === 'hand_over_hand' ? 2.2 : 0;
          const tl = C.man({ t: ts, pos: [x0 + (k - 1) * 1.05, y, z0], frame: 0, dress, face: 180 + (k - 1) * 35, prop: ['fire_rifle'].includes(c.name) ? 'rifle' : undefined });
          tl.p.seed = c.kind === 'pose' ? k * 0.33 + 0.05 : f; tl.p.scale = 1; tl.hold(c.name, ts + (c.kind === 'oneshot' || c.kind === 'inout' ? dur : 150), 180 + (k - 1) * 35);
        }
      });
    } });
    CLIP_LIST.forEach((c, i) => labels.push({ name: c.name, p: new THREE.Vector3((i % cols - (cols - 1) / 2) * sx, 0, Math.floor(i / cols) * sz + 1.1) }));
    for (const l of labels) { const d = document.createElement('div'); d.textContent = l.name; d.style.cssText = 'position:absolute;font:11px/1 sans-serif;color:#111;background:rgba(255,255,255,.6);padding:1px 3px;transform:translate(-50%,0);white-space:nowrap'; app.hud.appendChild(d); l.el = d; }
    const pr = {}; hooks.push(() => { app.camera.updateMatrixWorld(); app.camera.matrixWorldInverse.copy(app.camera.matrixWorld).invert(); for (const l of labels) { app.project(l.p, pr); l.el.style.left = pr.x + 'px'; l.el.style.top = pr.y + 'px'; l.el.style.display = pr.visible ? '' : 'none'; } });
    app.setCamera([0, 9, 30], [0, 0.6, 8], 32);
  }

  if (kase === 'formation') {
    const t0 = T('07:50'), t1 = T('08:10');
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 18, 8), new THREE.MeshStandardMaterial({ color: 0xdddddd })); pole.position.set(0, 9, -16); app.world.add(pole);
    people.addGroup({ id: 'ppl_formation', anchor: [0, 0, 0], radius: 60, t0, t1, build(C) {
      for (const [x, dress] of [[-14, 'navy_whites'], [0, 'navy_whites'], [14, 'marine_khaki']]) for (const tl of G.formation(C, { frame: 0, origin: [x, 0, 6], face: 0, n: 60, rows: 6, cols: 10, dx: 1.0, dz: 1.3, t: t0, dress, prop: dress === 'marine_khaki' ? 'rifle' : undefined })) { tl.hold('stand_ease', T('07:55') + C.rnd() * 2, 0); tl.hold('attention', T('08:00') + C.rnd() * 0.6, 0); tl.hold(dress === 'marine_khaki' ? 'attention' : 'salute', T('08:01:30'), 0); tl.hold('attention', t1, 0); }
      const r = G.band(C, { frame: 0, origin: [0, 0, -4], face: 0, n: 20, cols: 10, t: t0, playFrom: T('08:00'), until: T('08:01:30'), guard: 4, guardDress: 'marine_khaki' });
      for (const tl of [...r.band, ...r.guard]) tl.hold('attention', t1, 0);
      for (let i = 0; i < 2; i++) { const tl = C.man({ t: t0, pos: [i * 0.9 - 0.45, 0, -15], frame: 0, dress: 'navy_whites', face: 0 }); tl.hold('attention', T('08:00'), 0); tl.hold('haul', T('08:00:40'), 0); tl.hold('salute', T('08:01:30'), 0); tl.hold('attention', t1, 0); }
    } });
    app.setCamera([26, 9, 34], [0, 1, 2], 32);
  }

  if (kase === 'deck') {
    const tR = T('08:00:20'), roll = (t) => -150 * sm((t - tR) / 360);
    const E = boxShip('ppl_box', { L: 180, B: 30, deckY: 7, roll, blocks: [[0, 7, -52, 9, 5, 14], [0, 7, -10, 16, 9, 44], [0, 7, 48, 9, 5, 14]], aa: [-1, 1].flatMap((s) => [-30, -12, 8, 26].map((z) => ({ pos: [s * 11.5, 8.3, z], caliber: z < 0 ? '5in' : '.50' }))) });
    people.addGroup({ id: 'ppl_deck', anchor: 'ppl_box', radius: 140, t0: T('07:58'), t1: T('08:30'), build(C) {
      const tls = G.scatter(C, { n: 70, t: T('07:58'), dress: [['navy_whites', 3], ['skivvies', 3], ['dungarees', 3]], clips: [['idle', 3], ['stand_ease', 2], ['look_up', 1]], until: T('08:00:05') });
      G.abandonShip(C, { tls, t0: T('08:00:25'), t1: T('08:03:00'), until: T('08:30'), mode: 'capsize', oil: 0.8 });
      G.abandonShip(C, { n: 90, t0: T('08:00:30'), t1: T('08:03:30'), until: T('08:30'), mode: 'capsize', oil: 0.8 });
      G.manStations(C, { t0: T('07:58'), t: T('07:58:30'), until: T('08:00:50'), from: () => C.deck.sample(C.rnd, {}) });
    } });
    void E; app.setCamera([120, 30, -60], [0, 5, 0], 35);
  }

  if (kase === 'apron') {
    const t0 = T('07:50'), t1 = T('08:20'), rows = [[-40, -30], [-40, 30]].map(([x, z], i) => ({ id: 'r' + i, base: 'fix', x, z, headingDeg: 90, length: 160, count: 8, spacing: 22 }));
    for (const r of rows) for (let i = 0; i < r.count; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(11, 2.6, 9.5), new THREE.MeshStandardMaterial({ color: 0x7c8062, roughness: 0.7 })); m.position.set(r.x + (i - 3.5) * r.spacing, 1.6, r.z); app.world.add(m); }
    people.pop.X.rows.set('fix', rows);
    people.addGroup({ id: 'ppl_apron', anchor: [0, 0, 0], radius: 300, t0, t1, build(C) { people.pop.GEN.baseRush(C, { n: P.num('n', 160), base: 'fix', alarm: '07:55:20', dress: [['army_khaki', 4], ['skivvies', 2], ['coveralls', 2]], rifles: 0.15 }, { anchor: [0, 0], t0, t1 }); } });
    app.plan = app.plan || { impactsBetween: () => [], impacts: [], strafes: [{ id: 's1', t0: T('07:56:30'), t1: T('07:56:34'), p0: [-140, 0, -24], p1: [70, 0, -34] }, { id: 's2', t0: T('07:57:30'), t1: T('07:57:34'), p0: [80, 0, 34], p1: [-140, 0, 26] }] };
    app.setCamera([90, 22, 95], [-30, 1, 0], 35);
  }

  if (kase === 'carrier') {
    const L = 250, B = 30, spots = []; for (let i = 0; i < 30; i++) spots.push([(i % 3 - 1) * 8, 20, L / 2 - 12 - Math.floor(i / 3) * 9, 0]);
    boxShip('ppl_cv', { L, B, deckY: 20, side: 'jp', type: 'CV', flightDeck: true, deckSpots: spots, island: [-13, 20, -20], blocks: [[-12.6, 20, -20, 4, 9, 16]], deckColor: 0x8a7650, roll: (t) => 2.5 * Math.sin(t * 0.39) });
    for (const sp of spots.slice(0, 21)) { const m = new THREE.Mesh(new THREE.BoxGeometry(10, 2.4, 8), new THREE.MeshStandardMaterial({ color: 0x8a9087, roughness: 0.6 })); m.position.set(sp[0], 21.4, sp[2]); app.world.add(m); }
    people.addGroup({ id: 'ppl_cheer', anchor: 'ppl_cv', local: [0, 20, 0], radius: 150, t0: T('05:40'), t1: T('07:40'), build(C) { G.deckCrewCheer(C, { n: 150, handlers: 16, windows: [[T('06:00'), T('06:16')], [T('07:15'), T('07:28')]], t0: T('05:40'), t1: T('07:40') }); } });
    app.setCamera([30, 26, -95], [0, 20.5, -30], 32);
  }

  if (kase === 'swim') {
    const t0 = T('08:05'), t1 = T('08:40');
    people.addGroup({ id: 'ppl_swim', anchor: [0, 0, 0], radius: 200, t0, t1, build(C) {
      G.swimmers(C, { n: 70, at: () => [(C.rnd() - 0.5) * 150, (C.rnd() - 0.5) * 110], t0, until: t1, oil: 0.9, ashore: 0, clips: [['tread', 3], ['cling', 1.2], ['swim', 0]] });
      for (let i = 0; i < 14; i++) { const tl = C.man({ t: t0, pos: [(C.rnd() - 0.5) * 120, 0, (C.rnd() - 0.5) * 80], frame: 0, dress: 'skivvies', hat: 0 }); tl.oilAt(t0, 0.8); tl.go('swim', [tl.x + 250, 0, tl.z + (C.rnd() - 0.5) * 60], { speed: 0.8 }); tl.hold('tread', t1); }
      G.boatCrew(C, { knots: [[t0, -160, 20], [T('08:10'), -20, 6], [T('08:13'), -14, 4], [T('08:20'), 160, -30]], kind: 'launch', crew: 3, passengers: 7, passengerOil: 0.85 });
      G.boatCrew(C, { knots: [[t0, 120, -45], [T('08:10'), 22, -28], [T('08:25'), -150, -50]], kind: 'whaleboat', rowers: true, crew: 6 });
      G.boatCrew(C, { knots: [[t0, 30, 60], [T('08:09:30'), 36, 34], [T('08:20'), 40, 30]], kind: 'launch', crew: 3, passengers: 4, passengerOil: 0.8 });
    } });
    app.setCamera([10, 22, 150], [0, 0, 0], 28);
  }

  if (kase === 'far') {
    const n = P.num('n', 2000), t0 = T('07:50'), t1 = T('08:20');
    people.addGroup({ id: 'ppl_far', anchor: [0, 0, 0], radius: 320, t0, t1, build(C) {
      for (let b = 0; b < 4; b++) for (const tl of G.formation(C, { frame: 0, origin: [-120 + b * 34, 0, -60], face: 180, n: 100, rows: 10, cols: 10, t: t0, dress: b % 2 ? 'army_khaki' : 'navy_whites' })) tl.hold('attention', t1, 180);
      const tls = G.scatter(C, { n: n - 400, frame: 0, at: () => { const a = C.rnd() * 6.283, r = Math.sqrt(C.rnd()) * 300; return [Math.cos(a) * r, 0.03, Math.sin(a) * r * 0.6 + 40]; }, t: t0, dress: [['navy_whites', 3], ['skivvies', 2], ['dungarees', 3], ['army_khaki', 3], ['civilian_m', 1], ['civilian_f', 1]] });
      tls.forEach((tl, i) => { if (i % 3 === 0) { tl.hold('idle', T('07:55') + C.rnd() * 30); tl.go('run', [tl.x + (C.rnd() - 0.5) * 300, 0.03, tl.z + (C.rnd() - 0.5) * 200], {}); tl.hold('look_up', t1); } else if (i % 3 === 1) G.walkAbout(C, tl, t1, () => [tl.x + (C.rnd() - 0.5) * 30, 0.03, tl.z + (C.rnd() - 0.5) * 30]); else tl.hold(C.pick([['idle', 2], ['look_up', 2], ['point_sky', 1], ['wave_cap', 1], ['crouch', 1]]), t1); });
    } });
    app.setCamera([0, 60, 640], [0, 0, 20], 30);
  }
  window.__ppl = people;
};
