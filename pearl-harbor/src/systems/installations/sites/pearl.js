// installations / sites / pearl - Ford Island, the Navy Yard, the Submarine Base and the fuel tank farms.
// Renderer-free: describes what stands where (research/geography.json, research/us_ships.json berths,
// research/airfields.json) through the layout builder.  Positions marked 'map reading' were read off the
// Sentinel-2 raster (assets/geo/harbor_color.jpg) with tools/ins-overlay.py.
import { dirOf, rightOf, hash } from '../layout.js';

export function buildPearl(L, R) {
  const G = Object.fromEntries(R.geo.landmarks.map((l) => [l.id, l]));
  const B = Object.fromEntries(R.ships.berths.map((b) => [b.id, b]));
  const A = Object.fromEntries(R.air.bases.map((b) => [b.id, b]));
  const at = (id) => L.ll(G[id].lat, G[id].lon);
  const geoObj = (site, id, kind, type, extra = {}) => {
    const g = G[id], [x, z] = at(id);
    return L.add({ site, id, name: g.name, kind, type, x, z, h: g.orientationDeg ?? 0, L: g.lengthM, W: g.widthM, H: g.heightM, src: `geography:${id}`, basis: g.basis, ...extra });
  };

  // =====================================================================================================
  // FORD ISLAND
  // =====================================================================================================
  const F = 'ford';
  L.site(F, 'Naval Air Station Pearl Harbor (Ford Island)', -150, 250, 1500, { text: 'Naval air station in the middle of the harbor; battleships moored along its south-east shore.' });

  // landing mat: ends from geography.json (1953 sheet); width between the two dossiers (90 m / 200 m)
  { const [x1, z1] = L.ll(21.35921, -157.96667), [x2, z2] = L.ll(21.36596, -157.95596);
    L.runway(F, 'ford_island_runway', 'ford_island_nas', x1, z1, x2, z2, 150, 'asphalt', { name: 'Ford Island landing mat', src: 'geography:ford_island_runway', basis: 'ends topo1953; width interpolated between the dossiers (90 m and 200 m)' }); }

  // hangars on the south-east side: the three surviving roofs measured on Sentinel-2 (geography.json)
  geoObj(F, 'ford_hangar_37', 'hangar', 'hangar', { col: 'palegrey', bays: 2 });
  geoObj(F, 'ford_hangar_54', 'hangar', 'hangar', { col: 'palegrey', bays: 2 });
  geoObj(F, 'ford_hangar_79', 'hangar', 'hangar', { col: 'palegrey', bays: 3 });
  geoObj(F, 'ford_hangar_6', 'hangar', 'hangar', { col: 'palegrey', bays: 2 });
  geoObj(F, 'ford_hangar_38', 'hangar', 'hangar', { col: 'palegrey', bays: 2 });
  // operations building + the unfinished water-tank / control tower
  { const [x, z] = at('ford_control_tower'), [ax, az] = dirOf(56);
    L.add({ site: F, id: 'ford_operations_building', name: 'Operations building', kind: 'building', type: 'block', x: x - ax * 6, z: z - az * 6, h: 56, L: 28, W: 16, H: 8, col: 'cream', src: 'geography:ford_control_tower', basis: 's2 + estimate (size)' });
    L.add({ site: F, id: 'ford_control_tower', name: G.ford_control_tower.name, kind: 'tower', type: 'tower', style: 'watertank', x: x + ax * 16, z: z + az * 16, h: 56, L: 12, W: 12, H: 48, col: 'steel', nocheck: true, src: 'geography:ford_control_tower', basis: G.ford_control_tower.basis }); }
  // old Luke Field hangars on the north-west side
  { const g = G.luke_field_hangars, [cx, cz] = at('luke_field_hangars'), [ax, az] = dirOf(g.orientationDeg);
    for (let i = 0; i < 6; i++) { const u = (i - 2.5) * 76; L.add({ site: F, id: `luke_field_hangar_${i + 1}`, name: 'Former Luke Field hangar', kind: 'hangar', type: 'hangar', x: cx + ax * u, z: cz + az * u, h: g.orientationDeg, L: g.lengthM, W: g.widthM, H: g.heightM, col: 'corr', bays: 1, src: 'geography:luke_field_hangars', basis: g.basis + '; spacing interpolated' }); } }
  geoObj(F, 'ford_ar_shops', 'shop', 'saw', { col: 'corr' });
  geoObj(F, 'ford_dispensary', 'hospital', 'block', { col: 'white', H: 6 });
  geoObj(F, 'ford_barracks', 'barracks', 'block', { col: 'cream' });
  { const [x, z] = at('ford_gasoline_tanks'); for (let i = 0; i < 3; i++) L.add({ site: F, id: `ford_gasoline_tank_${i + 1}`, name: 'Aviation gasoline tank', kind: 'tank', type: 'tank', x: x + (i - 1) * 30, z: z - Math.abs(i - 1) * 14 - 20, L: 16, W: 16, H: 6, col: 'tankgrey', berm: 0, src: 'geography:ford_gasoline_tanks', basis: 'estimate; number and form interpolated' }); }
  // quarters among trees at the north-east end
  { const g = G.ford_officers_quarters, [x, z] = at('ford_officers_quarters');
    L.scatter({ site: F, id: 'ford_officers_quarters', name: 'Officers\' quarters', kind: 'quarters', type: 'house', col: 'white', roof: 'green', src: 'geography:ford_officers_quarters', basis: g.basis }, 20, x, z, 360, 230, 49, { seed: 11, ring: 0.45, jitter: 30, sizes: [[16, 11, 3.6], [14, 10, 3.4], [18, 12, 6.4]] });
    const c = G.ford_cpo_quarters, [cx, cz] = at('ford_cpo_quarters');
    L.rows({ site: F, id: 'ford_cpo_quarters', name: 'CPO quarters', kind: 'quarters', type: 'house', col: 'white', roof: 'green', src: 'geography:ford_cpo_quarters', basis: c.basis }, cx, cz, c.orientationDeg, 1, 10, 28, 0, [13, 9, 3.3]); }

  // aprons (concrete): seaplane apron at the south tip, the hangar-line strip, the Luke Field side
  L.apron(F, 'ford_seaplane_apron', 'ford_island_nas', -335, 935, 540, 210, 100, { name: 'Seaplane parking apron', src: 'geography:ford_seaplane_ramps', basis: 's2 (pale concrete of the south tip; clipped to the shore)' });
  L.apron(F, 'ford_hangar_apron', 'ford_island_nas', -372, 628, 470, 90, 47, { name: 'Hangar-line apron (south-east side)', src: 'map reading', basis: 'interpolated between the hangar fronts and the landing mat' });
  L.apron(F, 'ford_luke_apron', 'ford_island_nas', -425, 78, 500, 80, 49, { name: 'Luke Field apron (north-west side)', src: 'map reading', basis: 'interpolated in front of the old Army hangars' });
  // seaplane ramps: walk from the apron to the shore and lay a ramp across the waterline
  [[-470, 985, 190], [-330, 990, 180], [-200, 960, 170], [-120, 900, 110]].forEach(([x, z, hdg], i) => {
    const s = L.shore(x, z, hdg, 260);
    if (!s) { L.warnings.push(`ford_seaplane_ramp_${i + 1}: no shore found`); return; }
    L.add({ site: F, id: `ford_seaplane_ramp_${i + 1}`, name: 'Seaplane ramp', kind: 'ramp', type: 'ramp', x: s[0], z: s[1], h: hdg, L: 46, W: 16, H: 0, y: Math.max(1.2, L.hAt(s[0] - dirOf(hdg)[0] * 22, s[1] - dirOf(hdg)[1] * 22)), src: 'geography:ford_seaplane_ramps', basis: 's2 (apron) + estimate (count); ramp positions interpolated along the shore' });
  });

  // parking (airfields.json blocks, fitted onto the aprons)
  { const P = (t) => A.ford_island_nas.aircraft.find((a) => a.type.startsWith(t)).parking[0];
    // 24 modelled PBY places: two rows of eight fit between the hangars and the south shore, the third row stands along the west side of the tip
    L.parking('ford_island_nas', 'PBY', { ...P('PBY'), rows: 2 }, { prefer: [-330, 997], clear: 13 });
    L.parking('ford_island_nas', 'PBY', { ...P('PBY'), rows: 1, orientationDeg: 10, noseHeadingDeg: 100 }, { prefer: [-565, 900], clear: 13 });
    L.parking('ford_island_nas', 'OS2U_SOC', P('OS2U'), { prefer: [-372, 628], clear: 7 });
    L.parking('ford_island_nas', 'J2F_JRS', P('J2F'), { prefer: [-425, 78], clear: 8 }); }

  // ---- mooring quays (us_ships.json berths) -------------------------------------------------------------
  const quay = (id, x, z, hdg, basis) => L.add({ site: F, id, name: `Mooring quay ${id.replace('quay_', '').toUpperCase()}`, kind: 'quay', type: 'quay', x, z, h: hdg, L: 16, W: 9, H: 4.8, src: 'us_ships:berths', basis });
  const berth = (id, hdg, pts, basis, extra = {}) => {
    const b = B[id], [x, z] = L.ll(b.lat, b.lon);
    const made = pts.map((p, i) => quay(`quay_${id.replace('-', '').toLowerCase()}_${i ? 'n' : 's'}`, p[0], p[1], hdg, basis)).filter(Boolean);
    L.quays.push({ id, x: +x.toFixed(1), z: +z.toFixed(1), headingDeg: b.headingDeg ?? hdg, blocks: made.map((m) => m.id), onQuayLine: true, shipSideBearingDeg: extra.side, confidence: b.confidence, note: extra.note || '' });
  };
  const pair = (id, hdg, half = R.ships.meta.geometry.quayPairSpacingM / 2) => { const b = B[id], [x, z] = L.ll(b.lat, b.lon), [ax, az] = dirOf(hdg); return [[x + ax * half, z + az * half], [x - ax * half, z - az * half]]; };
  const llp = (id) => L.ll(B[id].lat, B[id].lon);
  { const n = llp('F-2-N quay'), [ax, az] = dirOf(210); berth('F-2', 210, [[n[0] + ax * 74, n[1] + az * 74], n], 'one quay measured on Sentinel-2, its partner interpolated 74 m along 210', { side: 120 }); }
  berth('F-3', 210, [llp('F-3-S quay'), llp('F-3-N quay')], 'both quays measured on Sentinel-2', { side: 120 });
  berth('F-5', 231.5, pair('F-5', 231.5), 'berth centre from research; quay pair interpolated 37.5 m either side (measured pair spacing 75 m)', { side: 141.5 });
  berth('F-6', 231.5, [llp('F-6-S quay'), llp('F-6-N quay')], 'both quays measured on Sentinel-2', { side: 141.5 });
  berth('F-7', 231.5, [llp('F-7-S quay'), llp('F-7-N quay')], 'quays measured on Sentinel-2 (north one medium confidence)', { side: 141.5 });
  berth('F-8', 231.5, [llp('F-8-S quay'), llp('F-8-N quay')], 'both quays measured on Sentinel-2', { side: 141.5 });
  for (const id of ['F-9', 'F-10', 'F-11', 'F-12', 'F-13']) berth(id, 50.6, pair(id, 50.6), 'berth centre from research; quay pair interpolated 37.5 m either side (measured pair spacing 75 m)', { side: 320.6 });
  // F-4: the gasoline wharf (T-head pier) and F-1A, the air station dock
  { const [x, z] = llp('F-4'), nl = L.nearest(x, z, 300), hd = (B['F-4'].headingDeg + 180) % 360;
    const [nx, nz] = dirOf(nl ? nl.hdg : 0);
    L.add({ site: F, id: 'quay_f4_head', name: 'Gasoline wharf (F-4), T head', kind: 'pier', type: 'pier', x: x + nx * 9, z: z + nz * 9, h: hd, L: 70, W: 9, H: 3, wood: 1, src: 'us_ships:F-4 + geography:quay_f4', basis: 'topo1953 (T-pier head); head set 9 m inshore of the ship berth line' });
    if (nl) L.add({ site: F, id: 'quay_f4_stem', name: 'Gasoline wharf (F-4), approach', kind: 'pier', type: 'pier', x: x + nx * (9 + nl.dist / 2), z: z + nz * (9 + nl.dist / 2), h: nl.hdg, L: nl.dist + 6, W: 6, H: 3, wood: 1, src: 'geography:quay_f4', basis: 'topo1953; stem length interpolated to the shore' });
    L.quays.push({ id: 'F-4', x: +x.toFixed(1), z: +z.toFixed(1), headingDeg: B['F-4'].headingDeg, blocks: ['quay_f4_head'], onQuayLine: true, shipSideBearingDeg: nl ? (nl.hdg + 180) % 360 : 169, confidence: 'medium', note: 'T-head fuel pier; the oiler lies along the head' });
    const [fx, fz] = llp('F-1A'), fl = L.nearest(fx, fz, 300);
    if (fl) { const [mx, mz] = dirOf(fl.hdg); L.add({ site: F, id: 'quay_f1_dock', name: 'Air station dock (F-1)', kind: 'pier', type: 'pier', x: fx + mx * (fl.dist / 2 + 9), z: fz + mz * (fl.dist / 2 + 9), h: fl.hdg, L: Math.max(20, fl.dist + 4), W: 10, H: 2.6, src: 'us_ships:F-1A', basis: 'estimate' }); }
    L.quays.push({ id: 'F-1', x: +fx.toFixed(1), z: +fz.toFixed(1), headingDeg: 30, blocks: ['quay_f1_dock'], onQuayLine: false, confidence: 'low', note: 'air station dock; ship position is the berth centre itself' });
    const g = G.ford_ferry_landing, [lx, lz] = at('ford_ferry_landing');
    L.add({ site: F, id: 'ford_ferry_landing', name: g.name, kind: 'pier', type: 'pier', x: lx, z: lz, h: g.orientationDeg, L: g.lengthM, W: g.widthM, H: 2, wood: 1, src: 'geography:ford_ferry_landing', basis: g.basis }); }
  L.add({ site: F, id: 'ford_flagpole', name: 'Flagpole', kind: 'flagpole', type: 'flag', x: 150, z: 300, h: 0, L: 1, W: 1, H: 22, src: 'interpolated', basis: 'interpolated (in front of the barracks)' });

  // =====================================================================================================
  // NAVY YARD
  // =====================================================================================================
  const Y = 'yard';
  L.site(Y, 'Pearl Harbor Navy Yard', 550, 1400, 1600, { text: 'Dry docks, 1010 Dock, the repair basin and the shops.' });
  const dock = (id, name, head, mouth, width, src, basis, extra = {}) => {
    const x = (head[0] + mouth[0]) / 2, z = (head[1] + mouth[1]) / 2, len = Math.hypot(mouth[0] - head[0], mouth[1] - head[1]);
    const hdg = (Math.atan2(mouth[0] - head[0], -(mouth[1] - head[1])) * 180 / Math.PI + 360) % 360, [bx, bz] = rightOf(hdg);
    const ys = []; for (let i = -4; i <= 4; i++) for (const s of [-1, 1]) { const u = i / 9 * len, d = dirOf(hdg); ys.push(L.hAt(x + d[0] * u + bx * s * (width / 2 + 14), z + d[1] * u + bz * s * (width / 2 + 14))); }
    ys.sort((a, b) => a - b); const cope = Math.max(2.2, ys[ys.length >> 1]);
    const o = L.add({ site: Y, id, name, kind: 'drydock', type: 'drydock', x, z, h: hdg, L: len, W: width, H: 10, y: +(cope + 0.25).toFixed(1), floorY: -10.4, ...extra, src, basis });
    L.dryDocks.push({ id, x: o.x, z: o.z, headingDeg: o.h, length: o.L, width: o.W, floorY: -10.4, copingY: o.y, dry: !!extra.blocks, mouth: 'toward headingDeg', note: 'head (closed end) at -length/2, caisson at +length/2 along headingDeg; a ship bow-in points headingDeg + 180. dry: pumped out at 07:55 (the ships system owns the flooding schedule and tells the ocean); otherwise full to sea level behind its caisson' });
    return o;
  };
  // keel-block rows under the three docked ships (us_ships.json positions), in the dock frame: [u0, u1, v] from the dock centre
  const blockRows = (head, mouth) => { const cx = (head[0] + mouth[0]) / 2, cz = (head[1] + mouth[1]) / 2, hdg = Math.atan2(mouth[0] - head[0], -(mouth[1] - head[1])) * 180 / Math.PI, [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg);
    return ['pennsylvania', 'cassin', 'downes'].map((id) => R.ships.ships.find((q) => q.id === id)).filter(Boolean).map((q) => { const [x, z] = L.ll(q.lat, q.lon), u = (x - cx) * ax + (z - cz) * az, v = (x - cx) * bx + (z - cz) * bz, wide = q.beamM > 20; return [+(u - q.lengthM * 0.44).toFixed(1), +(u + q.lengthM * 0.44).toFixed(1), +v.toFixed(1), wide ? 9.5 : 0]; }); };
  const dd1 = dock('dry_dock_1', 'Dry Dock No. 1', llp('drydock_1_head'), llp('drydock_1_caisson'), 42, 'us_ships:drydock_1_head/caisson + geography:drydock_1', 'dem (position, axis) + known (dimensions); keel and bilge blocks interpolated under the three docked ships', { blocks: blockRows(llp('drydock_1_head'), llp('drydock_1_caisson')) });
  { const [x, z] = llp('drydock_2'), d = dirOf(29.3); dock('dry_dock_2', 'Dry Dock No. 2 (new, empty)', [x - d[0] * 152, z - d[1] * 152], [x + d[0] * 152, z + d[1] * 152], 41, 'us_ships:drydock_2 + geography:drydock_2', 'dem + known; drawn flooded behind its caisson (the research says empty, not whether it was pumped out)'); }
  // travelling cranes on the dock sides
  { const [ax, az] = dirOf(dd1.h), [bx, bz] = rightOf(dd1.h);
    [[-70, 1], [60, -1], [110, 1]].forEach(([u, s], i) => L.add({ site: Y, id: `dry_dock_1_crane_${i + 1}`, name: 'Travelling dock crane', kind: 'crane', type: 'gantry', x: dd1.x + ax * u + bx * s * 33, z: dd1.z + az * u + bz * s * 33, h: dd1.h + (i * 47), L: 12, W: 12, H: 30, y: dd1.y, src: 'geography:drydock_1', basis: 'estimate ("travelling cranes on rails each side"); positions interpolated' })); }

  // 1010 Dock: wharf deck along the face, bollards, a transit shed
  { const a = llp('1010_dock_sw_end'), b = llp('1010_dock_ne_end'), hdg = 32.5, [bx, bz] = rightOf(hdg);
    const x = (a[0] + b[0]) / 2 + bx * 9, z = (a[1] + b[1]) / 2 + bz * 9, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    L.add({ site: Y, id: 'ten_ten_dock', name: '1010 Dock', kind: 'pier', type: 'pier', x, z, h: hdg, L: len, W: 22, H: 3, bollards: 1, src: 'us_ships:1010_dock ends + geography:ten_ten_dock', basis: 'topo1953 + dem' });
    for (const id of ['B-1', 'B-2', 'B-3']) { const p = llp(id); L.quays.push({ id, x: +p[0].toFixed(1), z: +p[1].toFixed(1), headingDeg: B[id].headingDeg, blocks: ['ten_ten_dock'], onQuayLine: true, shipSideBearingDeg: 302.5, confidence: B[id].confidence, note: '1010 Dock face' }); } }
  // piers of the repair basin.  The two narrow ones (yard_pier_b / yard_pier_c, 21 m apart) are read as the approach jetties of
  // the marine railway: us_ships.json puts the railway between them, Sacramento's nest on the west face of one (B-6) and Rigel on
  // the east face of the other (B-13).
  for (const id of ['yard_pier_a', 'yard_pier_b', 'yard_pier_c', 'yard_pier_d', 'yard_pier_e']) geoObj(Y, id, 'pier', 'pier', { bollards: 1, H: 3 });
  { // marine railway on the centre line between the roots of the two narrow piers (us_ships.json marine_railway lies 9 m east of it)
    const root = (g) => { const [cx, cz] = L.ll(g.lat, g.lon), d = dirOf(g.orientationDeg); return [cx - d[0] * g.lengthM / 2, cz - d[1] * g.lengthM / 2]; };
    const rb = root(G.yard_pier_b), rc = root(G.yard_pier_c), x = (rb[0] + rc[0]) / 2, z = (rb[1] + rc[1]) / 2, down = (G.yard_pier_b.orientationDeg + G.yard_pier_c.orientationDeg) / 2, [ax, az] = dirOf(down);
    const top = Math.max(1.2, L.hAt(x - ax * 18, z - az * 18));
    L.add({ site: Y, id: 'marine_railway', name: 'Marine railway', kind: 'ramp', type: 'ramp', x: x + ax * 14, z: z + az * 14, h: down, L: 60, W: 19, H: 0, y: top, src: 'us_ships:marine_railway + geography:yard_pier_b/c', basis: 'us_ships (1953 sheet, low); inclined ways interpolated: 60 x 19 m between the two narrow piers, from yard level into the slip' });
    L.add({ site: Y, id: 'marine_railway_cradle', name: 'Marine railway cradle', kind: 'ramp', type: 'pier', x: x + ax * 10, z: z + az * 10, h: down, L: 50, W: 8.5, H: 4.125, y: 0, wood: 1, keelY: 3.3, src: 'us_ships:marine_railway', basis: 'interpolated (cradle under the hauled-out Swan; keel at +3.3 m, clear of the yard level)' }); }
  // rail-mounted jib cranes on 1010 Dock and the wide repair-basin piers ("gantry and jib cranes on the dock sides")
  { const cr = (id, on, u, v, hd) => { const p = L.objects.find((q) => q.id === on), [ax, az] = dirOf(p.h), [bx, bz] = rightOf(p.h), x = p.x + ax * u + bx * v, z = p.z + az * u + bz * v;
      L.add({ site: Y, id, name: 'Dock crane', kind: 'crane', type: 'gantry', x, z, h: p.h + hd, L: 12, W: 12, H: 28, y: 3.1, src: 'geography:character.buildings (Navy Yard shops)', basis: 'interpolated' }); };
    cr('ten_ten_dock_crane_1', 'ten_ten_dock', -120, 0, 250); cr('ten_ten_dock_crane_2', 'ten_ten_dock', 90, 0, 300);
    cr('yard_pier_d_crane', 'yard_pier_d', 30, 0, 60); cr('yard_pier_e_crane_1', 'yard_pier_e', -70, 0, 110); cr('yard_pier_e_crane_2', 'yard_pier_e', 80, 0, 290); }
  geoObj(Y, 'coaling_dock', 'pier', 'pier', { H: 3, wood: 1 });
  { const [x, z] = at('hammerhead_crane'); L.add({ site: Y, id: 'hammerhead_crane', name: G.hammerhead_crane.name, kind: 'crane', type: 'hammerhead', x, z, h: 32, L: 55, W: 12, H: 60, y: Math.max(3.2, L.hAt(x, z) + 0.3), src: 'geography:hammerhead_crane', basis: G.hammerhead_crane.basis }); }
  // shop block: long parallel saw-tooth bays
  { const g = G.navy_yard_shops, [cx, cz] = at('navy_yard_shops'), [ax, az] = dirOf(g.orientationDeg), [bx, bz] = rightOf(g.orientationDeg);
    const cand = [];
    for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) { const u = (i - 1.5) * 122, v = (j - 2) * 68; cand.push([Math.hypot(u, v) + hash(i, j, 5) * 5, cx + ax * u + bx * v, cz + az * u + bz * v, i, j]); }
    cand.sort((p, q) => p[0] - q[0]);
    let n = 0;
    for (const c of cand) { if (n >= 12) break; const big = hash(c[3], c[4], 9) < 0.4;
      if (L.add({ site: Y, id: `navy_yard_shop_${n + 1}`, name: 'Navy Yard shop', kind: 'shop', type: hash(c[3], c[4], 2) < 0.7 ? 'saw' : 'shed', x: c[1], z: c[2], h: g.orientationDeg, L: 104, W: big ? 52 : 40, H: big ? 18 : 14, col: hash(c[3], c[4], 3) < 0.5 ? 'buff' : 'corr', roof: 'dark', win: 1, optional: true, gap: 8, src: 'geography:navy_yard_shops', basis: g.basis + '; individual shops interpolated in the block' })) n++; }
    if (n < 12) L.warnings.push(`navy yard shops: only ${n} of 12 fitted`); }
  { const [x, z] = at('navy_yard_signal_tower'); L.add({ site: Y, id: 'navy_yard_signal_tower', name: G.navy_yard_signal_tower.name, kind: 'tower', type: 'tower', style: 'watertank', x, z, L: 10, W: 10, H: 45, col: 'steel', gap: -40, force: true, src: 'geography:navy_yard_signal_tower', basis: G.navy_yard_signal_tower.basis }); }
  geoObj(Y, 'nd14_admin_building', 'hq', 'block', { col: 'cream' });
  { const g = G.marine_barracks, [x, z] = at('marine_barracks'), [ax, az] = dirOf(g.orientationDeg), [bx, bz] = rightOf(g.orientationDeg);
    const mk = (i, u, v, hd, len) => L.add({ site: Y, id: `marine_barracks_${i}`, name: 'Marine Barracks', kind: 'barracks', type: 'hipblock', x: x + ax * u + bx * v, z: z + az * u + bz * v, h: hd, L: len, W: 16, H: 8.5, col: 'cream', roof: 'redbrown', veranda: 1, src: 'geography:marine_barracks', basis: g.basis + '; U-plan interpolated' });
    mk(1, 0, -50, g.orientationDeg, 180); mk(2, -88, 12, g.orientationDeg + 90, 96); mk(3, 88, 12, g.orientationDeg + 90, 96);
    L.add({ site: Y, id: 'marine_barracks_flagpole', kind: 'flagpole', type: 'flag', x: x + bx * 10, z: z + bz * 10, L: 1, W: 1, H: 24, src: 'interpolated', basis: 'interpolated (parade ground)' }); }
  // Naval Hospital at Hospital Point: pavilion wards
  { const g = G.naval_hospital, [x, z] = at('naval_hospital');
    L.rows({ site: Y, id: 'naval_hospital_ward', name: 'Naval Hospital ward', kind: 'hospital', type: 'hipblock', col: 'white', roof: 'redbrown', veranda: 1, src: 'geography:naval_hospital', basis: g.basis + '; pavilions interpolated' }, x, z, 60, 3, 3, 70, 50, [56, 14, 7.5]);
    L.add({ site: Y, id: 'naval_hospital_flagpole', kind: 'flagpole', type: 'flag', x: x + 20, z: z - 95, L: 1, W: 1, H: 20, src: 'interpolated', basis: 'interpolated' }); }
  // Kuahua supply depot warehouses
  { const g = G.kuahua_supply_depot, [x, z] = at('kuahua_supply_depot');
    L.rows({ site: Y, id: 'kuahua_warehouse', name: 'Supply depot warehouse', kind: 'warehouse', type: 'shed', col: 'corr', roof: 'rust', src: 'geography:kuahua_supply_depot', basis: g.basis + '; warehouses interpolated' }, x, z, g.orientationDeg, 3, 4, 150, 70, [128, 34, 10]); }
  // Merry Point landing
  { const [x, z] = llp('merry_point'); const nl = L.nearest(x, z, 200);
    const land = L.isWater(x, z) && nl ? [x + dirOf(nl.hdg)[0] * (nl.dist + 14), z + dirOf(nl.hdg)[1] * (nl.dist + 14)] : [x, z];
    L.add({ site: Y, id: 'merry_point_shed', name: 'Merry Point fleet landing', kind: 'building', type: 'shed', x: land[0], z: land[1], h: 30, L: 30, W: 12, H: 6, col: 'white', roof: 'green', optional: true, src: 'geography:merry_point_landing', basis: 'topo1953 (point); shed interpolated' }); }

  // =====================================================================================================
  // SUBMARINE BASE + TANK FARMS
  // =====================================================================================================
  const S = 'subbase';
  L.site(S, 'Submarine Base and fuel tank farms', 1950, 950, 1300, { text: 'Submarine Base, Pacific Fleet headquarters and the fuel-oil tank farms - none of them attacked.' });
  // quay wall on the north-west side
  { const a = L.ll(21.35895, -157.94059), b = L.ll(21.35619, -157.94285), hdg = 37, [bx, bz] = rightOf(hdg);
    L.add({ site: S, id: 'sub_base_quay', name: G.sub_base_quay.name, kind: 'pier', type: 'pier', x: (a[0] + b[0]) / 2 + bx * 7, z: (a[1] + b[1]) / 2 + bz * 7, h: hdg, L: Math.hypot(a[0] - b[0], a[1] - b[1]), W: 14, H: 2.4, bollards: 1, src: 'geography:sub_base_quay', basis: G.sub_base_quay.basis }); }
  // finger piers, set between the researched submarine berths (us_ships S-pier-1..4)
  { const zs = [1080, 1132, 1184, 1228];
    zs.forEach((z, i) => L.add({ site: S, id: `sub_base_pier_${i + 1}`, name: `Submarine Base finger pier ${i + 1}`, kind: 'pier', type: 'pier', x: 1690 - (z - 1150) * 0.12, z, h: 77, L: 104, W: 9, H: 2.2, wood: 1, bollards: 1, src: 'geography:sub_base_finger_piers + us_ships:S-pier-1..4', basis: 'topo1953 (four piers, roots and tips); placed between the researched berth centres' }));
    for (let i = 1; i <= 4; i++) { const p = llp(`S-pier-${i}`); L.quays.push({ id: `S-${i}`, x: +p[0].toFixed(1), z: +p[1].toFixed(1), headingDeg: B[`S-pier-${i}`].headingDeg, blocks: [`sub_base_pier_${Math.min(4, i + 1)}`, `sub_base_pier_${i}`], onQuayLine: false, confidence: 'low', note: 'submarine berth between finger piers' }); } }
  // barracks (U-plan), headquarters, shops, escape training tower
  { const [x, z] = at('submarine_base');
    const mk = (i, dx, dz, hd, len, name) => L.add({ site: S, id: `sub_base_barracks_${i}`, name, kind: 'barracks', type: 'block', x: x + dx, z: z + dz, h: hd, L: len, W: 17, H: 12, col: 'cream', veranda: 1, src: 'geography:submarine_base', basis: G.submarine_base.basis + '; U-plan interpolated' });
    mk(1, 60, -70, 37, 110, 'Submarine Base barracks'); mk(2, 18, -18, 127, 70, 'Submarine Base barracks'); mk(3, 100, 40, 127, 70, 'Submarine Base barracks');
    const [hx, hz] = at('cincpac_hq_1941');
    L.add({ site: S, id: 'cincpac_hq_1941', name: G.cincpac_hq_1941.name, kind: 'hq', type: 'block', x: hx - 60, z: hz + 40, h: 37, L: 60, W: 25, H: 12, col: 'cream', src: 'geography:cincpac_hq_1941', basis: G.cincpac_hq_1941.basis });
    L.rows({ site: S, id: 'sub_base_shop', name: 'Submarine Base shop', kind: 'shop', type: 'shed', col: 'corr', roof: 'dark', src: 'geography:submarine_base', basis: 'interpolated' }, 1800, 1150, 77, 2, 2, 78, 52, [64, 26, 10]);
    const [tx, tz] = at('escape_training_tower');
    L.add({ site: S, id: 'escape_training_tower', name: G.escape_training_tower.name, kind: 'tower', type: 'tower', style: 'cyl', x: tx, z: tz, L: 8, W: 8, H: 40, col: 'palegrey', src: 'geography:escape_training_tower', basis: G.escape_training_tower.basis });
    L.add({ site: S, id: 'sub_base_flagpole', kind: 'flagpole', type: 'flag', x: hx - 30, z: hz + 70, L: 1, W: 1, H: 22, src: 'interpolated', basis: 'interpolated' }); }
  // Lower tank farm: 16 tanks in berms east of the quay;  Upper tank farm: 10 on the terrace
  { const u = G.upper_tank_farm; let k = 0;
    const real = [[2215, 640], [2320, 640], [2215, 742], [2330, 742], [2240, 842], [2350, 842]], cand = [[2262, 942], [2368, 942], [2318, 538], [2425, 640], [2435, 742], [2455, 842], [2130, 640], [2215, 538], [2420, 540]];
    for (const [x, z] of real) if (!L.add({ site: S, id: `upper_tank_${++k}`, name: 'Fuel-oil tank (Upper Tank Farm)', kind: 'tank', type: 'tank', x, z, L: 48, W: 48, H: u.heightM, col: 'camo', berm: 1, gap: 8, src: 'geography:upper_tank_farm', basis: 's2 (six tanks stand on the site today) + known (count)' })) L.warnings.push(`upper tank ${k} not placed`);
    for (const [x, z] of cand) { if (k >= 10) break; if (L.add({ site: S, id: `upper_tank_${k + 1}`, name: 'Fuel-oil tank (Upper Tank Farm)', kind: 'tank', type: 'tank', x, z, L: 48, W: 48, H: u.heightM, col: 'camo', berm: 1, gap: 8, optional: true, maxRelief: 5, src: 'geography:upper_tank_farm', basis: 'known (count); position interpolated beside the six surviving tanks' })) k++; }
    if (k !== 10) L.warnings.push(`upper tank farm: ${k} of 10 tanks fitted`);
    const g = G.lower_tank_farm, [bx, bz] = rightOf(37), [ax, az] = dirOf(37);
    let n = 0;
    for (let j = 0; j < 5; j++) for (let i = 0; i < 8 && n < 16; i++) {
      const uu = (i - 3) * 70, v = j * 70 + 55, x = 1880 + ax * uu + bx * v, z = 830 + az * uu + bz * v;
      const d = 37 + Math.round(hash(i, j, 7) * 2) * 5.5;
      if (L.add({ site: S, id: `lower_tank_${n + 1}`, name: 'Fuel-oil tank (Lower Tank Farm)', kind: 'tank', type: 'tank', x, z, L: d, W: d, H: g.heightM, col: 'camo', berm: 1, optional: true, gap: 8, maxRelief: 5, src: 'geography:lower_tank_farm', basis: g.basis + '; grid interpolated' })) n++;
    }
    if (n !== 16) L.warnings.push(`lower tank farm: ${n} of 16 tanks fitted`); }
  // Makalapa: new flat-roofed houses on the crater rim
  { const g = G.makalapa_housing, [x, z] = at('makalapa_housing');
    L.scatter({ site: S, id: 'makalapa_house', name: 'Makalapa quarters', kind: 'quarters', type: 'block', col: 'white', src: 'geography:makalapa_housing', basis: g.basis }, 18, x, z, 480, 280, 20, { seed: 31, jitter: 40, sizes: [[16, 11, 3.6], [18, 12, 6.2]] }); }

  // places
  L.place('ford_island_nas', 'Ford Island Naval Air Station', -150, 250, 'Naval Air Station Pearl Harbor: Patrol Wing Two\'s PBYs, utility squadrons and the carrier air groups\' shore base. The first bombs fell on Hangar 6 at 07:55.', 1300);
  { const p = llp('F-6'); L.place('battleship_row', 'Battleship Row', p[0], p[1], 'Mooring quays F-2 to F-8 along Ford Island\'s south-east shore, where seven battleships lay on 7 December.', 700); }
  L.place('navy_yard', 'Pearl Harbor Navy Yard', 560, 1300, 'Dry docks, repair basin, shops and the 200-ton hammerhead crane.', 900);
  L.place('dry_dock_1', 'Dry Dock No. 1', dd1.x, dd1.z, 'Graving dock of 1919; Pennsylvania, Cassin and Downes were in it on 7 December.', 250, dd1.y);
  { const o = L.objects.find((q) => q.id === 'ten_ten_dock'); L.place('ten_ten_dock', '1010 Dock', o.x, o.z, 'Long wharf on the yard\'s north-west face; Helena and Oglala lay here.', 300); }
  L.place('submarine_base', 'Submarine Base', 1900, 1100, 'Submarine Base and Admiral Kimmel\'s headquarters at the head of Southeast Loch.', 450);
  { const [x, z] = at('hospital_point'); L.place('hospital_point', 'Hospital Point', x, z, 'West corner of the Navy Yard; Nevada was run aground just off it.', 350); }
  L.place('fuel_farm_upper', 'Upper Tank Farm', 2285, 740, 'Ten fuel-oil tanks on the terrace; with the lower farm about 4.5 million barrels, never attacked.', 350);
  L.place('fuel_farm_lower', 'Lower Tank Farm', 2060, 860, 'Sixteen fuel-oil tanks beside the Submarine Base.', 350);
  { const [x, z] = L.ll(21.3275, -157.9685); L.place('harbor_entrance', 'Harbor entrance', x, z, 'The single dredged entrance channel with its anti-torpedo net.', 800, 0); }
}
