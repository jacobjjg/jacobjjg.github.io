// installations / sites / airfields - Hickam, Wheeler + Schofield, Kaneohe, Ewa, Bellows, Haleiwa.
// Renderer-free.  Layouts follow research/airfields.json (landmarks, runways, parking blocks); heights and
// colours from research/geography.json where it has them.
import { dirOf, rightOf, hash } from '../layout.js';
// bake time only: the quarters are laid out against the street grid the terrain infers from the buildings (renderer-free)
import { buildGround41 } from '../../terrain/layout41.js';

const streetsOf = (site) => (objects) => buildGround41({ ins: { objects, runways: [], sites: [] } }).streets.filter((s) => s.site === site);

export function buildAirfields(L, R) {
  const G = Object.fromEntries(R.geo.landmarks.map((l) => [l.id, l]));
  const A = Object.fromEntries(R.air.bases.map((b) => [b.id, b]));
  const lm = (base, id) => { const l = A[base].landmarks.find((q) => q.id === id); const [x, z] = L.ll(l.lat, l.lon); return { ...l, x, z }; };
  const obj = (site, base, id, kind, type, extra = {}) => { const l = lm(base, id); return L.add({ site, id, name: l.name, kind, type, x: l.x, z: l.z, h: l.orientationDeg, L: l.lengthM, W: l.widthM, src: `airfields:${base}.${id}`, basis: `airfields.json landmark (confidence ${l.confidence})`, ...extra }); };
  const runways = (site, base, skipGrass = true) => { for (const r of A[base].runways) { if (/water/.test(r.surface)) continue; const [x1, z1] = L.ll(r.lat1, r.lon1), [x2, z2] = L.ll(r.lat2, r.lon2);
    const surf = /grass|unpaved|sod/.test(r.surface) ? (skipGrass ? 'grass' : 'sand') : /coral/.test(r.surface) ? 'coral' : 'asphalt';
    L.runway(site, r.id, base, x1, z1, x2, z2, r.widthM, surf, { name: r.id, src: `airfields:${base}.${r.id}`, basis: `airfields.json runway (confidence ${r.confidence})` }); } };
  const parking = (base, opts = {}) => { for (const a of A[base].aircraft) for (const p of a.parking || []) L.parking(base, a.type.split(' ')[0].replace(/[^A-Za-z0-9-]/g, ''), p, opts[a.type.split(' ')[0]] || opts.all || {}); };

  // =====================================================================================================
  // HICKAM FIELD
  // =====================================================================================================
  const H = 'hickam';
  L.site(H, 'Hickam Field', 200, 3350, 2300, { text: 'Hawaiian Air Force bomber base.' });
  for (const id of ['hickam_hangar_3_5', 'hickam_hangar_7_9', 'hickam_hangar_11_13', 'hickam_hangar_15_17', 'hickam_air_depot_hangar'])
    obj(H, 'hickam_field', id, 'hangar', 'hangar2', { H: G.hickam_hangar_3_5.heightM, col: 'cream' });
  { const s = lm('hickam_field', 'hickam_air_depot_shops'), [bx, bz] = rightOf(57);
    for (let i = 0; i < 3; i++) L.add({ site: H, id: `hickam_air_depot_shop_${i + 1}`, name: s.name, kind: 'shop', type: 'saw', x: s.x + bx * (i - 1) * 40, z: s.z + bz * (i - 1) * 40, h: 57, L: 196, W: 37, H: 13, col: 'cream', roof: 'dark', win: 1, src: 'airfields:hickam_field.hickam_air_depot_shops', basis: 'airfields.json landmark (medium); split into three bays (interpolated)' }); }
  // Hale Makai: the consolidated barracks - a spine, the central mess hall and ten three-storey wings
  { const b = lm('hickam_field', 'hickam_barracks_hale_makai'), [ax, az] = dirOf(57), [bx, bz] = rightOf(57);
    const src = 'airfields:hickam_field.hickam_barracks_hale_makai', basis = 'footprint airfields.json (high) + Sentinel-2; wing plan interpolated';
    L.add({ site: H, id: 'hickam_barracks_spine', name: b.name, kind: 'barracks', type: 'block', x: b.x, z: b.z, h: 57, L: 206, W: 18, H: 12.6, col: 'cream', veranda: 1, src, basis });
    L.add({ site: H, id: 'hickam_barracks_mess_hall', name: 'Hale Makai central mess hall', kind: 'barracks', type: 'block', x: b.x, z: b.z, h: 57, L: 62, W: 58, H: 10.4, col: 'cream', nocheck: true, src, basis });
    let k = 0;
    for (const u of [-94, -47, 47, 94]) for (const s of [-1, 1]) L.add({ site: H, id: `hickam_barracks_wing_${++k}`, name: 'Hale Makai barracks wing', kind: 'barracks', type: 'block', x: b.x + ax * u + bx * s * 52, z: b.z + az * u + bz * s * 52, h: 147, L: 88, W: 16, H: 12, col: 'cream', veranda: 1, nocheck: true, src, basis });
    for (const s of [-1, 1]) L.add({ site: H, id: `hickam_barracks_wing_${++k}`, name: 'Hale Makai barracks wing', kind: 'barracks', type: 'block', x: b.x + bx * s * 62, z: b.z + bz * s * 62, h: 147, L: 66, W: 16, H: 12, col: 'cream', veranda: 1, nocheck: true, src, basis }); }
  { const o = obj(H, 'hickam_field', 'hickam_base_operations_tower', 'building', 'block', { H: 8, col: 'cream' });
    if (o) L.add({ site: H, id: 'hickam_control_cab', name: 'Control tower cab', kind: 'tower', type: 'tower', style: 'cab', x: o.x, z: o.z, h: 57, L: 7, W: 7, H: 17, col: 'cream', nocheck: true, src: 'airfields:hickam_field.hickam_base_operations_tower', basis: 'low (placed on the 1953 beacon symbol)' }); }
  obj(H, 'hickam_field', 'hickam_fire_station', 'building', 'block', { H: 7, col: 'cream' });
  obj(H, 'hickam_field', 'hickam_guardhouse', 'building', 'block', { H: 6, col: 'cream' });
  obj(H, 'hickam_field', 'hickam_station_hospital', 'hospital', 'hipblock', { H: 8, col: 'cream', roof: 'redbrown' });
  // water tower: both dossiers give estimates 480 m apart; placed on the barracks mall axis (bearing 327) instead
  { const b = lm('hickam_field', 'hickam_barracks_hale_makai'), [nx, nz] = dirOf(327);
    L.add({ site: H, id: 'hickam_water_tower', name: 'Water tower (Moorish style, 52 m)', kind: 'tower', type: 'tower', style: 'hickam', x: b.x + nx * 290, z: b.z + nz * 290, h: 57, L: 13, W: 13, H: G.hickam_water_tower.heightM, col: 'cream', src: 'geography:hickam_water_tower', basis: 'interpolated: on the mall axis 290 m north-west of the barracks (dossier positions are estimates that disagree)' });
    const f = lm('hickam_field', 'hickam_parade_ground_flagpole');
    L.add({ site: H, id: 'hickam_flagpole', name: 'Parade-ground flagpole', kind: 'flagpole', type: 'flag', x: f.x, z: f.z, L: 1, W: 1, H: 23, src: 'airfields:hickam_field.hickam_parade_ground_flagpole', basis: 'low (estimate)' }); }
  { const a = lm('hickam_field', 'hickam_apron'); L.apron(H, 'hickam_apron', 'hickam_field', a.x, a.z, a.lengthM + 240, a.widthM, 57, { name: a.name, src: 'airfields:hickam_field.hickam_apron', basis: 'airfields.json (medium); lengthened 240 m to front all six flight-line buildings' }); }
  runways(H, 'hickam_field');
  parking('hickam_field', { all: { clear: 12 } });
  // quarters north-west of the barracks, and the Fort Kamehameha bungalows on the shore
  L.grid({ site: H, id: 'hickam_quarters', name: 'Hickam quarters', kind: 'quarters', type: 'house', col: 'cream', roof: 'redbrown', src: 'geography:hickam_field', basis: 'interpolated (tree-lined housing streets north-west of the flight line; houses front the streets on a regular grid, plan interpolated)' }, 70, -330, 2900, 900, 620, 57, { seed: 41, d: 20, sizes: [[16, 11, 3.6], [18, 12, 6.2]], streetsOf: streetsOf('hickam') });
  { const f = lm('hickam_field', 'fort_kamehameha');
    L.scatter({ site: H, id: 'fort_kamehameha_quarters', name: 'Fort Kamehameha quarters', kind: 'quarters', type: 'house', col: 'white', roof: 'green', src: 'airfields:hickam_field.fort_kamehameha', basis: 'interpolated (row of bungalows along the beach)' }, 26, f.x, f.z, 1300, 260, 95, { seed: 43, jitter: 6, sizes: [[15, 11, 3.5]] }); }
  L.add({ site: H, id: 'hickam_truck_1', kind: 'vehicle', type: 'vehicle', x: 250, z: 3255, h: 57, L: 6.5, W: 2.3, H: 2.6, src: 'interpolated', basis: 'interpolated' });
  L.add({ site: H, id: 'hickam_truck_2', kind: 'vehicle', type: 'vehicle', x: 120, z: 3340, h: 147, L: 6.5, W: 2.3, H: 2.6, src: 'interpolated', basis: 'interpolated' });
  L.add({ site: H, id: 'hickam_car_1', kind: 'vehicle', type: 'vehicle', car: 1, x: 205, z: 3215, h: 57, L: 4.6, W: 1.8, H: 1.7, src: 'interpolated', basis: 'interpolated' });
  L.place('hickam_field', 'Hickam Field', 166, 3400, 'Hawaiian Air Force bomber base: B-17s, B-18s and A-20s lined up on the hangar apron under the sabotage alert. 189 killed.', 1500);

  // =====================================================================================================
  // WHEELER FIELD + SCHOFIELD BARRACKS
  // =====================================================================================================
  const W = 'wheeler';
  { const [x, z] = L.ll(A.wheeler_field.lat, A.wheeler_field.lon); L.site(W, 'Wheeler Field and Schofield Barracks', x - 500, z - 300, 2600, { text: 'Fighter base on the central plateau; Schofield Barracks adjoins it.' });
    L.place('wheeler_field', 'Wheeler Field', x, z, 'Main Army fighter base: P-40s and P-36s parked in close rows on the apron.', 1100); }
  for (let i = 1; i <= 4; i++) obj(W, 'wheeler_field', `wheeler_hangar_${i}`, 'hangar', 'hangar', { H: G.wheeler_hangar_line.heightM, col: 'lightgrey', bays: 2 });
  { const a = lm('wheeler_field', 'wheeler_apron'); L.apron(W, 'wheeler_apron', 'wheeler_field', a.x, a.z, a.lengthM, a.widthM, 70, { name: a.name, src: 'airfields:wheeler_field.wheeler_apron', basis: 'airfields.json (medium)' }); }
  { const t = lm('wheeler_field', 'wheeler_tent_city'); L.rows({ site: W, id: 'wheeler_tent', name: 'Tent area between Hangars 2 and 3', kind: 'tent', type: 'tent', src: 'airfields:wheeler_field.wheeler_tent_city', basis: 'low (rows of pyramidal tents; count interpolated)' }, t.x, t.z, 160, 5, 3, 8, 9, [5, 5, 3.4]); }
  for (const id of ['wheeler_barracks_west', 'wheeler_barracks_centre', 'wheeler_barracks_east']) obj(W, 'wheeler_field', id, 'barracks', 'hipblock', { H: 11, col: 'cream', roof: 'redbrown', veranda: 1 });
  obj(W, 'wheeler_field', 'wheeler_officers_club', 'building', 'hipblock', { H: 6.5, col: 'cream', roof: 'redbrown' });
  runways(W, 'wheeler_field');
  parking('wheeler_field', { all: { clear: 6 } });
  { const b = lm('wheeler_field', 'wheeler_barracks_centre');
    L.grid({ site: W, id: 'wheeler_quarters', name: 'Wheeler quarters', kind: 'quarters', type: 'house', col: 'cream', roof: 'redbrown', src: 'geography:wheeler_hangar_line', basis: 'interpolated ("curving streets of quarters behind"; drawn as straight streets with the houses fronting them, plan interpolated)' }, 44, b.x + 180, b.z - 330, 900, 380, 70, { seed: 51, d: 20, sizes: [[15, 11, 3.5], [17, 12, 6.2]], streetsOf: streetsOf('wheeler') });
    L.add({ site: W, id: 'wheeler_flagpole', kind: 'flagpole', type: 'flag', x: b.x + 20, z: b.z - 60, L: 1, W: 1, H: 22, src: 'interpolated', basis: 'interpolated' }); }
  // Schofield quadrangles: positions of the surviving quadrangle rings read off the Sentinel-2 island raster
  { const quads = R.schofieldQuads || [];
    quads.forEach(([x, z, hdg, size], i) => L.add({ site: W, id: `schofield_quad_${String.fromCharCode(97 + i)}`, name: 'Schofield Barracks quadrangle', kind: 'barracks', type: 'quad', x, z, h: hdg, L: size, W: size, H: 11.5, col: 'cream', roof: 'redbrown', src: 'map reading', basis: 's2 (surviving quadrangle rings on the island raster, about 30 m)' }));
    const [sx, sz] = quads.length ? [quads.reduce((s, q) => s + q[0], 0) / quads.length, quads.reduce((s, q) => s + q[1], 0) / quads.length] : L.ll(G.schofield_barracks.lat, G.schofield_barracks.lon);
    L.place('schofield_barracks', 'Schofield Barracks', sx, sz, 'Largest Army post in the Pacific: three-storey quadrangle barracks of the 24th and 25th Infantry Divisions. Lightly strafed.', 1500); }

  // =====================================================================================================
  // NAS KANEOHE BAY
  // =====================================================================================================
  const K = 'kaneohe';
  { const [x, z] = L.ll(A.kaneohe_nas.lat, A.kaneohe_nas.lon); L.site(K, 'Naval Air Station Kaneohe Bay', x, z - 500, 2600, { text: 'New patrol-plane base on the Mokapu peninsula.' });
    L.place('kaneohe_nas', 'NAS Kaneohe Bay', x, z, 'Patrol Wing One: 33 PBY-5s on the ramp and at moorings; hit about seven minutes before Pearl Harbor.', 1300); }
  obj(K, 'kaneohe_nas', 'kaneohe_hangar_1', 'hangar', 'hangar', { H: 15, col: 'palegrey', bays: 2 });
  obj(K, 'kaneohe_nas', 'kaneohe_hangar_2', 'hangar', 'hangar', { H: 15, col: 'palegrey', bays: 2 });
  obj(K, 'kaneohe_nas', 'kaneohe_hangar_3', 'hangar', 'hangar', { H: 15, col: 'palegrey', bays: 2, frame: 1 });
  { const a = lm('kaneohe_nas', 'kaneohe_parking_apron'); L.apron(K, 'kaneohe_apron', 'kaneohe_nas', a.x, a.z, a.lengthM + 80, a.widthM + 40, 117, { name: a.name, src: 'airfields:kaneohe_nas.kaneohe_parking_apron', basis: 'airfields.json (medium); enlarged to reach the hangar fronts and the shore (clipped at the waterline)' });
    for (let i = 1; i <= 3; i++) { const r = lm('kaneohe_nas', `kaneohe_ramp_${i}`); const wet = L.isWater(r.x, r.z); const s = L.shore(r.x, r.z, wet ? 27 : 207, 300);
      if (s) L.add({ site: K, id: `kaneohe_ramp_${i}`, name: r.name, kind: 'ramp', type: 'ramp', x: s[0], z: s[1], h: 207, L: 60, W: 30, H: 0, y: Math.max(1.2, L.hAt(s[0] - dirOf(207)[0] * 28, s[1] - dirOf(207)[1] * 28)), src: `airfields:kaneohe_nas.kaneohe_ramp_${i}`, basis: 'low (estimate); moved along 207/027 to the raster shoreline' });
      else L.warnings.push(`kaneohe_ramp_${i}: no shore`); } }
  { const b = lm('kaneohe_nas', 'kaneohe_barracks_admin'); L.rows({ site: K, id: 'kaneohe_barracks', name: b.name, kind: 'barracks', type: 'hipblock', col: 'cream', roof: 'redbrown', veranda: 1, src: 'airfields:kaneohe_nas.kaneohe_barracks_admin', basis: 'low (built-up area; buildings interpolated)' }, b.x, b.z, 117, 2, 3, 110, 80, [76, 16, 8]); }
  { const h = lm('kaneohe_nas', 'kaneohe_puu_hawaiiloa'); let best = [h.x, h.z, -1e9];
    for (let dx = -300; dx <= 300; dx += 20) for (let dz = -300; dz <= 300; dz += 20) { const y = L.hAt(h.x + dx, h.z + dz); if (y > best[2]) best = [h.x + dx, h.z + dz, y]; }
    L.add({ site: K, id: 'kaneohe_station_tower', name: 'Station tower on Puu Hawaiiloa', kind: 'tower', type: 'tower', style: 'cab', x: best[0], z: best[1], L: 6, W: 6, H: 9, col: 'white', src: 'airfields:kaneohe_nas.kaneohe_puu_hawaiiloa', basis: 'medium (hill); tower placed on the summit of the elevation model' }); }
  runways(K, 'kaneohe_nas');
  parking('kaneohe_nas', { all: { clear: 14 } });

  // =====================================================================================================
  // MCAS EWA
  // =====================================================================================================
  const E = 'ewa';
  { const [x, z] = L.ll(A.ewa_mcas.lat, A.ewa_mcas.lon); L.site(E, 'Marine Corps Air Station Ewa', x, z, 1800, { text: 'Marine Aircraft Group 21 at the old mooring-mast field.' });
    L.place('ewa_mcas', 'MCAS Ewa', x, z, 'Marine Aircraft Group 21: 48 aircraft parked close together, 33 destroyed by strafing.', 1000); }
  runways(E, 'ewa_mcas');
  { const a = lm('ewa_mcas', 'ewa_parking_apron'); L.apron(E, 'ewa_apron', 'ewa_mcas', a.x, a.z, a.lengthM, a.widthM, a.orientationDeg, { name: a.name, src: 'airfields:ewa_mcas.ewa_parking_apron', basis: 'airfields.json (medium, measured on the satellite image)' }); }
  obj(E, 'ewa_mcas', 'ewa_hangar', 'hangar', 'hangar', { H: 10, col: 'corr', bays: 1 });
  { const m = lm('ewa_mcas', 'ewa_mooring_mast'); L.add({ site: E, id: 'ewa_mooring_mast', name: m.name, kind: 'tower', type: 'tower', style: 'lattice', x: m.x, z: m.z, L: 6, W: 6, H: G.ewa_mooring_mast.heightM, col: 'steel', src: 'airfields:ewa_mcas.ewa_mooring_mast', basis: 'low (estimate)' });
    const t = lm('ewa_mcas', 'ewa_tent_camp');
    L.rows({ site: E, id: 'ewa_tent', name: t.name, kind: 'tent', type: 'tent', src: 'airfields:ewa_mcas.ewa_tent_camp', basis: 'low (estimate); rows interpolated' }, t.x - 40, t.z, 90, 4, 16, 9, 12, [5, 5, 3.4]);
    L.rows({ site: E, id: 'ewa_camp_building', name: 'Camp building', kind: 'building', type: 'shed', col: 'wood', roof: 'rust', src: 'airfields:ewa_mcas.ewa_tent_camp', basis: 'interpolated ("a few frame buildings")' }, t.x + 85, t.z + 10, 90, 2, 3, 34, 30, [24, 9, 4.5]); }
  parking('ewa_mcas', { all: { clear: 6 } });

  // =====================================================================================================
  // BELLOWS FIELD, HALEIWA
  // =====================================================================================================
  const Bf = 'bellows';
  { const [x, z] = L.ll(A.bellows_field.lat, A.bellows_field.lon); L.site(Bf, 'Bellows Field', x, z, 1200, { text: 'Army gunnery camp on the Waimanalo shore.' });
    L.place('bellows_field', 'Bellows Field', x, z, 'Short strip and tent camp; the 44th Pursuit Squadron\'s P-40s were here for gunnery practice.', 700); }
  runways(Bf, 'bellows_field');
  { const t = lm('bellows_field', 'bellows_tent_area');
    L.rows({ site: Bf, id: 'bellows_tent', name: t.name, kind: 'tent', type: 'tent', src: 'airfields:bellows_field.bellows_tent_area', basis: 'low (estimate); rows interpolated' }, t.x, t.z, 43, 3, 14, 9, 12, [5, 5, 3.4]);
    L.rows({ site: Bf, id: 'bellows_building', name: 'Wooden headquarters building', kind: 'building', type: 'shed', col: 'wood', roof: 'rust', src: 'airfields:bellows_field.bellows_tent_area', basis: 'interpolated' }, t.x - 60, t.z - 60, 43, 1, 4, 34, 0, [24, 9, 4.5]); }
  parking('bellows_field', { all: { clear: 6 } });

  const Hw = 'haleiwa';
  { const [x, z] = L.ll(A.haleiwa_field.lat, A.haleiwa_field.lon); L.site(Hw, 'Haleiwa auxiliary field', x, z, 1000, { text: 'Grass strip behind the beach.' });
    L.place('haleiwa_field', 'Haleiwa Field', x, z, 'Unpaved emergency strip used by the 47th Pursuit Squadron; Welch and Taylor took off from here.', 600); }
  runways(Hw, 'haleiwa_field', false);
  { const t = lm('haleiwa_field', 'haleiwa_camp'); L.rows({ site: Hw, id: 'haleiwa_tent', name: t.name, kind: 'tent', type: 'tent', src: 'airfields:haleiwa_field.haleiwa_camp', basis: 'low (estimate); rows interpolated' }, t.x - 40, t.z - 20, 35, 2, 7, 9, 12, [5, 5, 3.4]); }
  parking('haleiwa_field', { all: { clear: 6 } });
}
