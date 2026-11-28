// Dev fixture for the HUD + controls (src/systems/ui): fake entities (static and moving), a fake
// director with cycling title cards / captions / narration / labels, a fake battle plan with impacts,
// flights and torpedoes, and a fake radar hook.  NOTHING here is historical data - positions are rough
// and exist only so the interface has something to show before the real systems are in place.
// Anything that already exists (a real director, plan, radar, ships) is left alone.
//
//   index.html?scene=dev/scenes/ui_demo.js&play=1                    explore HUD
//   index.html?scene=dev/scenes/ui_demo.js&play=1&demo=opening       opening card
//   index.html?scene=dev/scenes/ui_demo.js&play=1&demo=doc           fake documentary
import * as THREE from 'three';
import { toWorld, headingToVec, KT } from '../../src/core/geo.js';
import { T } from '../../src/core/timeutil.js';
import { TimedPath, quatFromForward, rng, clamp } from '../../src/core/math.js';

export default async function uiDemo(app) {
  const reg = app.registry;
  const group = new THREE.Group();
  group.name = 'ui_demo';
  app.world.add(group);
  const live = [];   // { mesh, entity } moved every frame by the fake updater
  const grey = new THREE.MeshStandardMaterial({ color: 0x7d8288, roughness: 0.75 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x55595d, roughness: 0.8 });
  const jpGreen = new THREE.MeshStandardMaterial({ color: 0x6f756a, roughness: 0.7 });

  // ---- a sea plane + a low island so the camera has a horizon (only when no terrain/ocean system is loaded)
  if (!app.getSystem('ocean') && !app.getSystem('terrain')) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1.6e6, 1.6e6), new THREE.MeshStandardMaterial({ color: 0x1d3b4d, roughness: 0.35, metalness: 0.1 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, -0.2, -200000); group.add(sea);
    const land = new THREE.Mesh(new THREE.CylinderGeometry(900, 1000, 6, 48), new THREE.MeshStandardMaterial({ color: 0x57633f, roughness: 1 }));
    land.scale.set(1.4, 1, 0.55); land.position.set(-150, 2.5, 60); land.rotation.y = -0.6; group.add(land);
  }

  // ---- ships -------------------------------------------------------------------------------------
  const shipGeo = (len, beam) => {
    const hull = new THREE.BoxGeometry(beam, 9, len); hull.translate(0, 2.5, 0);
    return hull;
  };
  const addShip = (id, name, hull, cls, type, side, lat, lon, heading, len, beam, info = {}, motion = null) => {
    if (reg.has(id)) return reg.get(id);
    const p0 = toWorld(lat, lon, 0);
    const mesh = new THREE.Group();
    mesh.add(new THREE.Mesh(shipGeo(len, beam), side === 'jp' ? jpGreen : grey));
    const sup = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.55, 16, len * 0.3), dark); sup.position.y = 14; mesh.add(sup);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 1.2, 26), dark); mast.position.set(0, 30, -len * 0.08); mesh.add(mast);
    group.add(mesh);
    const dir = headingToVec(heading);
    const pos = (t, out = new THREE.Vector3()) => {
      out.copy(p0);
      if (motion) { const dt = clamp(t, motion.t0, motion.t1) - motion.t0; out.addScaledVector(dir, dt * motion.kn * KT); }
      return out;
    };
    const e = reg.add({
      id, kind: 'ship', side, name, class: cls, type, hull, length: len, beam, radius: len / 2, model: mesh,
      getPosition: pos,
      getQuaternion: (t, out = new THREE.Quaternion()) => out.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -heading * Math.PI / 180),
      getVelocity: (t, out = new THREE.Vector3()) => (motion && t >= motion.t0 && t <= motion.t1 ? out.copy(dir).multiplyScalar(motion.kn * KT) : out.set(0, 0, 0)),
      isActive: () => true,
      state: (t) => {
        const hit = info._hit ? clamp((t - T(info._hit)) / 600, 0, 1) : 0;
        return { heading, speed: motion && t >= motion.t0 && t <= motion.t1 ? motion.kn : 0, list: info._list ? info._list * hit : 0, trim: 0, sink: info._sink ? info._sink * hit : 0, capsized: info._capsize ? clamp((t - T(info._capsize)) / 480, 0, 1) : 0, afloat: !(info._sink && hit >= 1), underway: !!motion && t >= motion.t0 && t <= motion.t1 };
      },
      info,
    });
    live.push({ mesh, entity: e, heading });
    return e;
  };
  const BB = 190, CA = 180, DD = 104;
  addShip('arizona', 'USS Arizona', 'BB-39', 'Pennsylvania', 'BB', 'us', 21.3649, -157.9500, 45, 185, 30, { commissioned: 1916, berth: 'F-7, inboard of Vestal', co: 'Capt. Franklin Van Valkenburgh', complement: 1512, displacement: '31,400 tons standard', armament: ['12 × 14 in/45', '12 × 5 in/51', '8 × 5 in/25 AA'], fate: 'Forward magazines detonated; total loss.', _hit: '08:06', _sink: 9 });
  addShip('nevada', 'USS Nevada', 'BB-36', 'Nevada', 'BB', 'us', 21.3668, -157.9484, 45, 178, 29, { berth: 'F-8', co: 'Capt. Francis W. Scanland', fate: 'Got under way; beached at Hospital Point.' }, { t0: T('08:40'), t1: T('09:10'), kn: -6 });
  addShip('tennessee', 'USS Tennessee', 'BB-43', 'Tennessee', 'BB', 'us', 21.3633, -157.9515, 45, BB, 30, { berth: 'F-6, inboard' });
  addShip('west_virginia', 'USS West Virginia', 'BB-48', 'Colorado', 'BB', 'us', 21.3629, -157.9509, 45, BB, 30, { berth: 'F-6, outboard', _hit: '07:57', _list: -18, _sink: 6 });
  addShip('maryland', 'USS Maryland', 'BB-46', 'Colorado', 'BB', 'us', 21.3618, -157.9531, 45, BB, 30, { berth: 'F-5, inboard' });
  addShip('oklahoma', 'USS Oklahoma', 'BB-37', 'Nevada', 'BB', 'us', 21.3614, -157.9525, 45, 178, 29, { berth: 'F-5, outboard', _capsize: '07:58' });
  addShip('california', 'USS California', 'BB-44', 'Tennessee', 'BB', 'us', 21.3567, -157.9570, 35, BB, 30, { berth: 'F-3', flagship: 'Battle Force', _hit: '08:05', _list: -8, _sink: 4 });
  addShip('pennsylvania', 'USS Pennsylvania', 'BB-38', 'Pennsylvania', 'BB', 'us', 21.3510, -157.9567, 210, 185, 30, { berth: 'Drydock No. 1', flagship: 'Pacific Fleet' });
  addShip('utah', 'USS Utah', 'AG-16', 'Florida', 'AG', 'us', 21.3692, -157.9627, 235, 159, 27, { berth: 'F-11', note: 'Former battleship, serving as a target and gunnery training ship.', _capsize: '08:01' });
  addShip('vestal', 'USS Vestal', 'AR-4', null, 'AR', 'us', 21.3646, -157.9495, 45, 142, 18, { berth: 'F-7, outboard of Arizona' });
  addShip('helena', 'USS Helena', 'CL-50', 'St. Louis', 'CL', 'us', 21.3532, -157.9545, 300, 185, 19, { berth: '1010 Dock' });
  addShip('honolulu', 'USS Honolulu', 'CL-48', 'Brooklyn', 'CL', 'us', 21.3548, -157.9482, 20, 185, 19, { berth: 'B-21' });
  addShip('new_orleans', 'USS New Orleans', 'CA-32', 'New Orleans', 'CA', 'us', 21.3556, -157.9478, 20, CA, 19, { berth: 'B-16' });
  addShip('raleigh', 'USS Raleigh', 'CL-7', 'Omaha', 'CL', 'us', 21.3702, -157.9612, 235, 169, 17, { berth: 'F-12' });
  addShip('shaw', 'USS Shaw', 'DD-373', 'Mahan', 'DD', 'us', 21.3488, -157.9632, 30, DD, 11, { berth: 'Floating drydock YFD-2' });
  addShip('ward', 'USS Ward', 'DD-139', 'Wickes', 'DD', 'us', 21.2980, -157.9680, 80, 96, 9.5, { co: 'Lt. William W. Outerbridge', note: 'Fired on a midget submarine off the harbor entrance at 06:45.' }, { t0: T('05:00'), t1: T('10:00'), kn: 2 });
  for (let i = 0; i < 9; i++) addShip(`dd_demo_${i}`, `USS Demo ${i + 1}`, `DD-${350 + i}`, 'Farragut', 'DD', 'us', 21.3745 + (i % 3) * 0.0011, -157.9395 - Math.floor(i / 3) * 0.0042, 20, DD, 10.5, { berth: `X-${i + 2}` });
  // Japanese force (roughly at the research dossier's launch point; purely illustrative)
  const jp = [['akagi', 'Akagi', 'aircraft_carrier', 'Akagi', 261, 31, 0, 0], ['kaga', 'Kaga', 'aircraft_carrier', 'Kaga', 248, 32, 0, 2600], ['soryu', 'Soryu', 'aircraft_carrier', 'Soryu', 227, 21, 7000, 0], ['hiryu', 'Hiryu', 'aircraft_carrier', 'Hiryu', 227, 22, 7000, 2600],
    ['shokaku', 'Shokaku', 'aircraft_carrier', 'Shokaku', 257, 26, 3500, 6000], ['zuikaku', 'Zuikaku', 'aircraft_carrier', 'Shokaku', 257, 26, 3500, 8600], ['hiei', 'Hiei', 'battleship', 'Kongo', 222, 31, -5000, 4000], ['kirishima', 'Kirishima', 'battleship', 'Kongo', 222, 31, 12000, 4000],
    ['tone', 'Tone', 'heavy_cruiser', 'Tone', 201, 19, -9000, -8000], ['chikuma', 'Chikuma', 'heavy_cruiser', 'Tone', 201, 19, 16000, -8000], ['abukuma', 'Abukuma', 'light_cruiser', 'Nagara', 162, 14, 3500, -12000]];
  for (const [id, name, type, cls, len, beam, dx, dz] of jp) {
    addShip(id, name, null, cls, type, 'jp', 25.4 - dz / 110721, -158.0 + dx / 103715, 180, len, beam, id === 'akagi' ? { flagship: 'First Air Fleet (Vice Adm. Chuichi Nagumo)', commander: 'Capt. Kiichi Hasegawa' } : {}, { t0: T('03:00'), t1: T('06:00'), kn: 0 });
  }

  // ---- places ------------------------------------------------------------------------------------
  if (reg.list('place').length < 3) {
    const places = [['ford_island', 'Ford Island', 21.3650, -157.9600, 'Naval Air Station', 2], ['hickam_field', 'Hickam Field', 21.335, -157.948, 'Army Air Forces bomber base', 1], ['wheeler_field', 'Wheeler Field', 21.482, -158.038, 'Army pursuit base', 1],
      ['ewa_field', 'Ewa Field', 21.325, -158.045, 'Marine Corps Air Station', 2], ['kaneohe_nas', 'Kaneohe Bay NAS', 21.447, -157.770, 'Naval Air Station', 1], ['bellows_field', 'Bellows Field', 21.366, -157.711, 'Army airfield', 2],
      ['haleiwa_field', 'Haleiwa Field', 21.603, -158.103, 'Auxiliary airstrip', 3], ['opana_radar', 'Opana Radar Site', 21.6856, -158.0100, 'SCR-270-B mobile radar', 1], ['kahuku_point', 'Kahuku Point', 21.712, -157.985, null, 2],
      ['honolulu', 'Honolulu', 21.307, -157.858, 'City', 1], ['schofield_barracks', 'Schofield Barracks', 21.497, -158.062, 'Army post', 3], ['kaena_point', 'Kaena Point', 21.575, -158.281, null, 2], ['barbers_point', 'Barbers Point', 21.297, -158.107, null, 3], ['diamond_head', 'Diamond Head', 21.262, -157.806, null, 3]];
    for (const [id, name, lat, lon, kind, rank] of places) if (!reg.has(id)) reg.addPlace(id, name, lat, lon, 0, { radius: /field|nas|island/i.test(id) ? 600 : 250, info: { kind, rank } });
  }

  // ---- flights (fake plan) ------------------------------------------------------------------------
  const planeGeo = new THREE.ConeGeometry(2.2, 10, 8); planeGeo.rotateX(-Math.PI / 2);
  const wingGeo = new THREE.BoxGeometry(14, 0.4, 2.6);
  const planeMat = new THREE.MeshStandardMaterial({ color: 0x9aa39a, roughness: 0.6 });
  const usMat = new THREE.MeshStandardMaterial({ color: 0x6b6f58, roughness: 0.7 });
  const flights = [], ordnance = [], impacts = [];
  const R = rng('ui_demo');
  const mkFlight = (id, o, wps) => {
    const path = new TimedPath(wps.map(([t, lat, lon, alt]) => ({ t: T(t), p: toWorld(lat, lon, alt) })));
    const mesh = new THREE.Group(); mesh.add(new THREE.Mesh(planeGeo, o.side === 'jp' ? planeMat : usMat), new THREE.Mesh(wingGeo, o.side === 'jp' ? planeMat : usMat)); group.add(mesh);
    const off = o.offset || new THREE.Vector3();
    const v = new THREE.Vector3();
    const f = {
      id, kind: 'aircraft', side: o.side, type: o.type, name: o.name, unit: o.unit, group: o.group, wave: o.wave, role: o.role, leader: !!o.leader, tail: o.tail, radius: 7,
      t0: path.start, t1: path.end,
      getPosition: (t, out = new THREE.Vector3()) => path.position(t, out).add(off),
      getVelocity: (t, out = new THREE.Vector3()) => path.velocity(t, out),
      getQuaternion: (t, out = new THREE.Quaternion()) => quatFromForward(path.velocity(clamp(t, path.start + 0.1, path.end - 0.1), v), 0, out),
      isActive: (t) => t >= path.start && t <= path.end,
      state: (t) => ({ phase: o.attack && t > T(o.attack) - 90 && t < T(o.attack) + 20 ? 'attack' : t > T(o.attack || '99:00') ? 'egress' : 'cruise', load: o.load && t < T(o.attack || '99:00') ? o.load : null, gear: 0, smoke: 0, fire: 0, firing: false }),
      fate: { t: path.end, kind: 'recovered', pos: [0, 0, 0] }, info: o.info || {},
    };
    flights.push(f); reg.add(f); live.push({ mesh, entity: f });
    return f;
  };
  const noPlan = !app.plan;
  if (noPlan) {
    // torpedo group: carriers -> Kahuku -> west of Pearl -> runs on Battleship Row from the south-east loch
    const targets = ['west_virginia', 'oklahoma', 'arizona', 'california', 'nevada', 'utah'];
    for (let i = 0; i < 12; i++) {
      const row = Math.floor(i / 3), col = i % 3;
      const hit = T('07:57') + i * 22, at = hit;
      const tgt = reg.get(targets[i % targets.length]).getPosition(0);
      const tl = { lat: 21.365 - tgt.z / 110721.79, lon: -157.96 + tgt.x / 103715.5 };
      const f = mkFlight(`w1_akagi_torp_${String(i + 1).padStart(2, '0')}`, {
        side: 'jp', type: 'b5n', name: i === 0 ? 'Lt. Cdr. Shigeharu Murata' : `Akagi torpedo plane ${i + 1}`, unit: 'Akagi torpedo squadron', group: 'Akagi torpedo group', wave: 1, role: 'torpedo', leader: i === 0, tail: `AI-3${String(i + 1).padStart(2, '0')}`,
        load: 'torpedo', attack: at, offset: new THREE.Vector3(col * 45 - 45, 0, row * 60),
        info: i === 0 ? { crew: ['Lt. Cdr. Shigeharu Murata (observer, commander)', 'pilot', 'radio operator / gunner'], carrier: 'Akagi', basis: 'interpolated' } : { carrier: 'Akagi', basis: 'interpolated' },
      }, [['06:20', 25.35, -158.0, 2800], ['07:40', 21.75, -158.0, 2600], ['07:50', 21.42, -158.12, 600], ['07:54', 21.332, -157.985, 60], [at, tl.lat - 0.0065, tl.lon + 0.0055, 20], [hit + 150, tl.lat + 0.02, tl.lon - 0.03, 300], ['08:30', 21.75, -158.4, 1000], ['10:10', 24.9, -158.2, 300]]);
      const rel0 = hit - 4;
      const from = f.getPosition(rel0);
      ordnance.push({ id: `torp_demo_${i}`, kind: 'torpedo', by: f.id, t0: rel0, tw: rel0 + 1.5, t1: hit + 18, p0: from.toArray(), p1: tgt.toArray(), targetId: targets[i % targets.length], result: i % 4 === 3 ? 'miss' : 'hit' });
      if (i % 4 !== 3) impacts.push({ id: `imp_torp_${i}`, t: hit + 18, kind: 'torpedo_hit', pos: tgt.toArray(), targetId: targets[i % targets.length], surface: 'ship', size: 2.5, note: 'port side amidships' });
    }
    for (let i = 0; i < 9; i++) mkFlight(`w1_shokaku_dive_${i + 1}`, { side: 'jp', type: 'd3a', name: `Shokaku dive bomber ${i + 1}`, unit: 'Shokaku dive bomber squadron', group: 'Shokaku dive bomber group', wave: 1, role: 'dive', leader: i === 0, load: 'bomb250', attack: '07:55', offset: new THREE.Vector3((i % 3) * 50 - 50, 0, Math.floor(i / 3) * 70) },
      [['06:22', 25.35, -157.95, 3400], ['07:42', 21.74, -157.95, 3400], ['07:53', 21.40, -157.93, 3300], ['07:55', 21.342, -157.950, 500], ['07:58', 21.30, -157.98, 400], ['08:35', 21.76, -158.42, 1200], ['10:15', 24.9, -158.15, 300]]);
    for (let i = 0; i < 6; i++) mkFlight(`w1_soryu_zero_${i + 1}`, { side: 'jp', type: 'a6m', name: `Soryu fighter ${i + 1}`, unit: 'Soryu fighter squadron', group: 'Soryu fighter group', wave: 1, role: 'fighter', leader: i === 0, offset: new THREE.Vector3((i % 3) * 40 - 40, 0, Math.floor(i / 3) * 55) },
      [['06:18', 25.35, -158.05, 4300], ['07:40', 21.74, -158.05, 4300], ['07:52', 21.48, -158.04, 900], ['08:00', 21.33, -158.04, 150], ['08:10', 21.36, -157.99, 400], ['08:40', 21.76, -158.40, 1500], ['10:20', 24.9, -158.25, 300]]);
    for (let i = 0; i < 2; i++) mkFlight(`p40_haleiwa_${i + 1}`, { side: 'us', type: 'p40', name: i ? '2nd Lt. Kenneth Taylor' : '2nd Lt. George Welch', unit: '47th Pursuit Squadron', group: '47th Pursuit Squadron (Haleiwa)', role: 'pursuit', leader: i === 0, offset: new THREE.Vector3(i * 40, 0, i * 30) },
      [['08:20', 21.603, -158.103, 5], ['08:23', 21.56, -158.12, 900], ['08:33', 21.33, -158.05, 1800], ['08:45', 21.48, -158.04, 600], ['09:10', 21.33, -158.04, 1200], ['09:40', 21.482, -158.038, 20]]);

    // scattered impacts for the timeline: two waves, a magazine explosion on each
    const around = (id, r) => { const p = reg.get(id).getPosition(0); return [p.x + (R() - 0.5) * r, 0, p.z + (R() - 0.5) * r]; };
    for (let i = 0; i < 150; i++) {
      const second = i >= 90;
      const t = second ? T('08:54') + Math.pow(R(), 0.7) * 50 * 60 : T('07:55') + Math.pow(R(), 1.6) * 32 * 60;
      const tgt = R.pick(['arizona', 'california', 'tennessee', 'maryland', 'pennsylvania', 'helena', 'raleigh', 'nevada', 'shaw']);
      const water = R() < 0.4;
      impacts.push({ id: `imp_${i}`, t, kind: water ? 'bomb_water' : 'bomb_hit', pos: around(tgt, 300), targetId: tgt, surface: water ? 'water' : 'ship', size: R() < 0.3 ? 2 : 1 });
    }
    impacts.push({ id: 'imp_arizona_mag', t: T('08:06:30'), kind: 'magazine_explosion', pos: reg.get('arizona').getPosition(0).toArray(), targetId: 'arizona', surface: 'ship', size: 40, note: 'forward magazines' });
    impacts.push({ id: 'imp_shaw_mag', t: T('09:30'), kind: 'magazine_explosion', pos: reg.get('shaw').getPosition(0).toArray(), targetId: 'shaw', surface: 'ship', size: 12, note: 'forward magazine' });
    impacts.sort((a, b) => a.t - b.t);
    app.plan = {
      flights, flightById: new Map(flights.map((f) => [f.id, f])), parked: [], ordnance, impacts, fires: [], strafes: [], aa: [],
      impactsBetween: (a, b) => impacts.filter((i) => i.t >= a && i.t < b), firesActive: () => [],
    };
  }

  // ---- extra systems registered after boot (dev only): mover, fake radar, fake director -------------
  const addSystem = (sys) => { app.use(sys); app._ordered = app.systems.slice().sort((a, b) => a.order - b.order); };
  const q = new THREE.Quaternion(), p = new THREE.Vector3();
  addSystem({
    id: 'ui_demo_mover', order: 11,
    update() {
      const t = app.time.sim;
      for (const l of live) {
        const e = l.entity;
        const on = !e.isActive || e.isActive(t);
        l.mesh.visible = on;
        if (!on) continue;
        l.mesh.position.copy(e.getPosition(t, p));
        l.mesh.quaternion.copy(e.getQuaternion(t, q));
        if (e.kind === 'ship') { const s = e.state(t); l.mesh.rotateZ(-(s.list + s.capsized * 150) * Math.PI / 180); l.mesh.position.y -= s.sink; }
      }
    },
  });

  if (!app.getSystem('radar')) {
    const opana = toWorld(21.6856, -158.0100, 162);
    const plots = [];
    for (let m = 2; m <= 39; m += 3) plots.push({ t: T('07:00') + m * 60, bearing: 3, range: (132 - (m - 2) * 3.0) * 1609.344 });
    addSystem({
      id: 'radar', order: 46, fake: true,
      getMinimap: (t) => ({ station: opana, range: 150 * 1609.344, sweep: ((t * 6) % 360), plots, active: t >= T('04:00') && t <= T('07:45') }),
    });
  }

  if (!app.getSystem('director')) {
    const shots = [
      { a: 0, b: 9, sim: '06:10', title: { kicker: 'Chapter One', text: 'A Quiet Sunday', sub: 'Oahu, Territory of Hawaii — the hours before the attack' }, clock: false, look: ['ford_island', 5200, 200, 22] },
      { a: 9, b: 34, sim: '06:10', caption: 'Pearl Harbor, Oahu · 06:10', labels: ['arizona', 'nevada', 'west_virginia', 'oklahoma', 'california', 'pennsylvania', 'utah', 'ford_island', 'hickam_field'], look: ['west_virginia', 1900, 150, 16],
        narr: [[10, 21, 'Ninety-six ships of the Pacific Fleet lie in the harbor. Seven battleships are moored in pairs along the south-east shore of Ford Island; an eighth, the flagship Pennsylvania, sits in drydock across the channel.'], [22, 33, 'It is a peacetime Sunday. A quarter of the anti-aircraft guns are manned.']] },
      { a: 34, b: 42, sim: '06:00', title: { kicker: 'Chapter Two', text: 'Kido Butai', sub: '230 nautical miles north of Oahu' }, clock: false, tokyo: true, look: ['akagi', 2600, 140, 14] },
      { a: 42, b: 66, sim: '06:00', rate: 6, caption: { place: 'Aircraft carrier Akagi', time: '06:00 · 230 nautical miles north of Oahu' }, labels: ['akagi', 'kaga', 'soryu', 'hiryu', 'shokaku', 'zuikaku', 'hiei'], tokyo: true, map: true, look: ['akagi', 1500, 120, 10],
        narr: [[44, 56, 'Six carriers turn into the wind. In fifteen minutes one hundred and eighty-three aircraft are in the air.'], [57, 65, 'In Tokyo it is already the morning of December eighth.']] },
      { a: 66, b: 73, sim: '07:02', title: { kicker: 'Chapter Three', text: 'The Opana Contact', sub: null }, clock: false, look: ['opana_radar', 3000, 20, 25] },
      { a: 73, b: 98, sim: '07:02', rate: 20, caption: 'Opana Point, north shore of Oahu · 07:02', labels: ['opana_radar', 'kahuku_point', 'haleiwa_field'], map: true, look: ['opana_radar', 9000, 10, 35],
        narr: [[75, 86, 'At the northern tip of the island two Army privates watch an echo larger than anything they have seen on the oscilloscope.'], [87, 97, '“Well, don’t worry about it,” says the duty officer at Fort Shafter.']] },
      { a: 98, b: 105, sim: '07:53', title: { kicker: 'Chapter Four', text: 'Tora! Tora! Tora!', sub: 'The first wave arrives over Pearl Harbor' }, clock: false, look: ['ford_island', 4200, 230, 18] },
      { a: 105, b: 150, sim: '07:56', rate: 1, caption: 'Battleship Row · 07:57', labels: ['west_virginia', 'oklahoma', 'arizona', 'tennessee', 'maryland', 'california', 'nevada', 'w1_akagi_torp_01'], look: ['oklahoma', 1100, 135, 9],
        narr: [[107, 122, 'The torpedo planes come in low across the Southeast Loch, forty feet above the water, one after another, barely a hundred metres apart; the first torpedoes strike West Virginia and Oklahoma within a minute of each other.'], [124, 136, 'Aboard the ships men are still at breakfast.']] },
      { a: 150, b: 180, sim: '08:06', rate: 2, caption: 'USS Arizona · 08:06', labels: ['arizona', 'vestal', 'nevada', 'tennessee'], map: true, look: ['arizona', 900, 160, 12],
        narr: [[152, 166, 'An armour-piercing bomb dropped from three thousand metres penetrates the forward deck. Seven seconds later the forward magazines detonate.']] },
    ];
    const chapters = shots.filter((s) => s.title).map((s, i) => ({ id: `ch${i + 1}`, title: s.title.text, start: s.a }));
    const state = { shot: null, chapter: null, t: 0, caption: null, narration: null, labels: [], title: null, letterbox: 1, fade: 0, mapInset: false, clockVisible: true, look: 'colour', tokyo: false };
    addSystem({
      id: 'director', order: 0, fake: true, duration: 180, chapters, state,
      update() {
        if (app.time.mode !== 'doc') return;
        const t = clamp(app.time.doc, 0, this.duration);
        if (app.time.doc >= this.duration) { app.time.doc = this.duration; if (app.time.playing) app.pause(); }
        const i = Math.max(0, shots.findIndex((s) => t >= s.a && t < s.b));
        const s = shots[i] || shots[shots.length - 1];
        app.time.sim = T(s.sim) + (t - s.a) * (s.rate || 1);
        app.time.scale = (s.rate || 1) * (app.time.playing ? app.time.rate : 0);
        const [id, dist, az, el] = s.look;
        app.lookAtEntity(id, { dist, az: az + (t - s.a) * 1.2, el, fov: 32 });
        state.shot = `shot_${i}`; state.t = t;
        state.chapter = chapters.filter((c) => c.start <= t).pop() || null;
        state.title = s.title && t - s.a > 0.6 && s.b - t > 1.2 ? s.title : null;
        state.caption = s.caption && t - s.a > 1 && t - s.a < 9 ? s.caption : null;
        const n = (s.narr || []).find(([a, b]) => t >= a && t < b);
        state.narration = n ? { id: `n_${i}_${n[0]}`, text: n[2], start: n[0], end: n[1] } : null;
        state.labels = s.labels || [];
        state.mapInset = !!s.map; state.clockVisible = s.clock !== false; state.tokyo = !!s.tokyo;
        state.letterbox = 1; state.fade = Math.max(clamp(1 - (t - s.a) / 0.8, 0, 1), clamp(1 - (s.b - t) / 0.8, 0, 1)) * (s.title || shots[i + 1]?.title || shots[i - 1]?.title ? 1 : 0);
      },
    });
  }

  const demo = app.params.str('demo');
  const hud = app.getSystem('hud');
  if (demo === 'opening' && hud) hud.showOpening();
  else if (demo === 'doc') { app.seekDoc(0); app.play(); }
}
