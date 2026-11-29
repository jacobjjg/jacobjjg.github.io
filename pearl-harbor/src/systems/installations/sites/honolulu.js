// installations / sites / honolulu - Honolulu harbor and downtown, Waikiki, Fort Shafter.  Renderer-free.
// Low-rise 1941 city: nothing taller than Aloha Tower (research/geography.json).
import { dirOf, rightOf, hash } from '../layout.js';

export function buildHonolulu(L, R) {
  const G = Object.fromEntries(R.geo.landmarks.map((l) => [l.id, l]));
  const at = (id) => L.ll(G[id].lat, G[id].lon);
  const Hn = 'honolulu';
  const [tx, tz] = at('aloha_tower');
  L.site(Hn, 'Honolulu harbor and downtown', tx + 200, tz - 200, 2600, { text: 'City of about 180,000; nothing taller than Aloha Tower.' });
  const tower = L.add({ site: Hn, id: 'aloha_tower', name: G.aloha_tower.name, kind: 'tower', type: 'tower', style: 'aloha', x: tx, z: tz, h: 40, L: 12, W: 12, H: G.aloha_tower.heightM, col: 'white', src: 'geography:aloha_tower', basis: G.aloha_tower.basis });
  if (tower) L.place('aloha_tower', 'Aloha Tower', tower.x, tower.z, 'Ten-storey clock tower of 1926 at Piers 9-11, the tallest building in the Territory.', 250);
  L.place('honolulu_city', 'Honolulu', tx + 600, tz - 500, 'Low-rise city between the mountains and the sea. Some 40 explosions in the city that morning were almost all American anti-aircraft shells.', 3000);
  // bt5: the 'honolulu' -> 'honolulu_city' alias is gone: data/vignettes.json and tools/ppl-build.mjs use honolulu_city; 'honolulu' remains the
  // id of this site (vignettes' baseId) and of the people's ambient town group, and in the registry it is USS Honolulu

  // waterfront transit sheds: long corrugated sheds parallel to the quay edge on the city side of the harbor
  { const [cx, cz] = at('honolulu_harbor'), n = [0.643, -0.766];
    let made = 0;
    for (let x = cx - 1500; x <= cx + 1500 && made < 30; x += 42) for (let z = cz - 1100; z <= cz + 1300 && made < 30; z += 42) {
      if ((x - cx) * n[0] + (z - cz) * n[1] < -40 || L.isWater(x, z) || Math.hypot(x - tx, z - tz) > 1150) continue;
      const nr = L.nearest(x, z, 72);
      if (!nr || nr.dist < 36) continue;
      if (L.add({ site: Hn, id: `honolulu_pier_shed_${made + 1}`, name: 'Pier transit shed', kind: 'warehouse', type: 'shed', x, z, h: nr.hdg + 90, L: 92, W: 24, H: 9, col: 'corr', roof: 'rust', optional: true, gap: 10, src: 'geography:honolulu_harbor', basis: 'interpolated: sheds set along the raster quay edge ("finger piers and long transit sheds on the city side")' })) made++;
    }
    if (made < 8) L.warnings.push(`honolulu: only ${made} pier sheds placed`); }
  // downtown: one- to six-storey masonry blocks on a street grid
  { const hdg = 40, [ax, az] = dirOf(hdg), [bx, bz] = rightOf(hdg), ox = tx + ax * 520 + bx * 40, oz = tz + az * 520 + bz * 40;
    let k = 0;
    for (let i = -6; i <= 6; i++) for (let j = -5; j <= 5; j++) for (let q = 0; q < 2; q++) {
      const hgt = 7 + Math.floor(hash(i, j, 20 + q) ** 2.2 * 5) * 3.4, len = 24 + hash(i, j, 22 + q) * 26, wid = 16 + hash(i, j, 24 + q) * 12;
      const u = i * 78 + (q ? 22 : -20) + (hash(i, j, 26) - 0.5) * 8, v = j * 88 + (q ? 20 : -22);
      if (hash(i, j, 28 + q) < 0.2) continue;
      if (L.add({ site: Hn, id: `honolulu_block_${++k}`, name: 'Downtown building', kind: 'building', type: 'block', x: ox + ax * u + bx * v, z: oz + az * u + bz * v, h: hdg + (hash(i, j, 30 + q) < 0.5 ? 0 : 90), L: len, W: wid, H: hgt, col: ['cream', 'tan', 'white', 'buff'][Math.floor(hash(i, j, 32 + q) * 4)], optional: true, gap: 5, src: 'geography:honolulu', basis: 'interpolated (low-rise masonry downtown)' })) { /* ok */ } else k--;
    } }
  { const g = G.iolani_palace, [x, z] = at('iolani_palace'); L.add({ site: Hn, id: 'iolani_palace', name: g.name, kind: 'building', type: 'hipblock', x, z, h: 40, L: g.lengthM, W: g.widthM, H: 17, col: 'buff', roof: 'dark', veranda: 1, force: true, gap: -30, src: 'geography:iolani_palace', basis: g.basis }); }
  { const g = G.oahu_railway_depot, [x, z] = at('oahu_railway_depot'); L.add({ site: Hn, id: 'oahu_railway_depot', name: g.name, kind: 'building', type: 'hipblock', x, z, h: 130, L: g.lengthM, W: g.widthM, H: g.heightM, col: 'cream', roof: 'redbrown', optional: true, src: 'geography:oahu_railway_depot', basis: g.basis }); }
  { const g = G.dole_cannery_water_tower, [x, z] = at('dole_cannery_water_tower'); L.add({ site: Hn, id: 'dole_cannery_water_tower', name: g.name, kind: 'tower', type: 'tower', style: 'pineapple', x, z, L: 8, W: 8, H: g.heightM, col: 'steel', src: 'geography:dole_cannery_water_tower', basis: g.basis }); }
  L.scatter({ site: Hn, id: 'honolulu_house', name: 'House', kind: 'house', type: 'house', col: 'white', roof: 'green', src: 'geography:honolulu', basis: 'interpolated (wooden bungalows in the suburbs)' }, 260, tx + 900, tz - 1300, 3000, 1300, 115, { seed: 61, jitter: 10, sizes: [[13, 9, 3.3], [11, 8, 3.1], [15, 10, 3.5]] });

  // Waikiki
  const Wk = 'waikiki';
  { const g = G.royal_hawaiian_hotel, [x, z] = at('royal_hawaiian_hotel'), [ax, az] = dirOf(g.orientationDeg);
    L.site(Wk, 'Waikiki', x, z, 1600, { text: 'Beach suburb with two large hotels.' });
    L.add({ site: Wk, id: 'royal_hawaiian_hotel', name: g.name, kind: 'hotel', type: 'hipblock', x, z, h: g.orientationDeg, L: g.lengthM, W: 22, H: 22, col: 'pink', roof: 'redbrown', src: 'geography:royal_hawaiian_hotel', basis: g.basis });
    L.add({ site: Wk, id: 'royal_hawaiian_wing', name: g.name, kind: 'hotel', type: 'hipblock', x: x + ax * 20, z: z + az * 20, h: g.orientationDeg + 90, L: 58, W: 20, H: 19, col: 'pink', roof: 'redbrown', nocheck: true, src: 'geography:royal_hawaiian_hotel', basis: g.basis });
    L.add({ site: Wk, id: 'royal_hawaiian_cupola', name: g.name, kind: 'hotel', type: 'tower', style: 'cupola', x, z, h: g.orientationDeg, L: 9, W: 9, H: g.heightM, col: 'pink', nocheck: true, src: 'geography:royal_hawaiian_hotel', basis: g.basis });
    const m = G.moana_hotel, [mx, mz] = at('moana_hotel');
    L.add({ site: Wk, id: 'moana_hotel', name: m.name, kind: 'hotel', type: 'block', x: mx, z: mz, h: m.orientationDeg, L: m.lengthM, W: 20, H: 20, col: 'white', veranda: 1, src: 'geography:moana_hotel', basis: m.basis });
    L.scatter({ site: Wk, id: 'waikiki_house', name: 'Bungalow', kind: 'house', type: 'house', col: 'white', roof: 'green', src: 'geography:waikiki', basis: 'interpolated (bungalows and cottage courts)' }, 150, x + 100, z - 260, 2400, 520, 125, { seed: 71, jitter: 10, sizes: [[13, 9, 3.3], [11, 8, 3.1]] }); }

  // Fort Shafter: Palm Circle
  const Sh = 'shafter';
  { const g = G.fort_shafter, [x, z] = at('fort_shafter'), [ax, az] = dirOf(g.orientationDeg), [bx, bz] = rightOf(g.orientationDeg);
    L.site(Sh, 'Fort Shafter', x, z, 1200, { text: 'Headquarters of the Hawaiian Department.' });
    L.place('fort_shafter', 'Fort Shafter', x, z, 'Lt. Gen. Short\'s headquarters round Palm Circle; the aircraft Information Center was here.', 600);
    for (let i = 0; i < 14; i++) { const a = i / 14 * Math.PI * 2, u = Math.cos(a) * 230, v = Math.sin(a) * 105;
      L.add({ site: Sh, id: `fort_shafter_quarters_${i + 1}`, name: 'Palm Circle quarters', kind: 'building', type: 'hipblock', x: x + ax * u + bx * v, z: z + az * u + bz * v, h: g.orientationDeg + (Math.abs(Math.cos(a)) > 0.8 ? 90 : 0), L: 26, W: 14, H: 6.5, col: 'white', roof: 'green', veranda: 1, optional: true, src: 'geography:fort_shafter', basis: g.basis + '; buildings interpolated round the oval' }); }
    L.add({ site: Sh, id: 'fort_shafter_flagpole', kind: 'flagpole', type: 'flag', x, z, L: 1, W: 1, H: 24, src: 'interpolated', basis: 'interpolated (Palm Circle)' });
    // r5: the Aircraft Warning Service Information Center (Tyler and McDonald, 07:00-07:20): a temporary one-storey frame building,
    // never located on a plan - placed at the radar data's estimate (data/radar.json infoCenter, 21.347 N 157.8865 W, +-400 m) so
    // the op_shafter label stands on a building and not on bare grass
    { const [ix, iz] = L.ll(21.347, -157.8865);
      L.add({ site: Sh, id: 'fort_shafter_info_center', name: 'Information Center (Aircraft Warning Service)', kind: 'building', type: 'shed', x: ix, z: iz, h: g.orientationDeg, L: 32, W: 11, H: 5.4, col: 'white', roof: 'green', win: 1, src: 'data/radar.json infoCenter', basis: 'interpolated: temporary frame building, size and orientation assumed; position the radar data estimate (+-400 m)' }); }
    const t = G.tripler_hospital_1941, [hx, hz] = at('tripler_hospital_1941');
    L.rows({ site: Sh, id: 'tripler_ward', name: t.name, kind: 'hospital', type: 'shed', col: 'white', roof: 'green', src: 'geography:tripler_hospital_1941', basis: t.basis + '; wards interpolated' }, hx, hz, 40, 2, 4, 60, 44, [48, 12, 5]); }
}
