// Dev fixture for the sky system: calibration targets and shadow casters on a ground plane at Ford Island.
//   node tools/shot.mjs --sys sky --scene dev/scenes/sky_fixture.js --t 07:55 --cam "70,14,95,0,7,0,38" --q high
// Layout (x east, z south):  spheres along z = 30 (chrome, white, 18 % grey, glossy black); grey cards at x = -22;
// "ship" block + masts around the origin; a raised "deck" with man-sized posts at x = 45.
import * as THREE from 'three';

export default async function (app) {
  const g = new THREE.Group();
  g.name = 'sky_fixture';
  const lin = (v) => new THREE.Color().setRGB(v, v, v);                     // linear reflectance -> colour
  const std = (color, o = {}) => new THREE.MeshStandardMaterial({ color, roughness: 1, metalness: 0, ...o });
  const add = (geo, mat, x, y, z) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; g.add(m); return m; };

  // ground: concrete-ish 0.35, large enough to meet the horizon haze
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(240000, 240000), std(lin(0.35)));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);

  // spheres
  const sg = new THREE.SphereGeometry(3, 64, 32);
  add(sg, std(lin(0.95), { metalness: 1, roughness: 0.03 }), -12, 3, 30);   // chrome
  add(sg, std(lin(0.80)), -4, 3, 30);                                       // matte white
  add(sg, std(lin(0.18)), 4, 3, 30);                                        // matte 18 % grey
  add(sg, std(lin(0.03), { roughness: 0.2 }), 12, 3, 30);                   // glossy black
  add(sg, std(lin(0.30), { metalness: 0, roughness: 0.55 }), 20, 3, 30);    // painted steel

  // 18 % grey cards: one facing the 07:55 sun (azimuth 123.6, elevation 17.2), one horizontal, one facing away
  const card = new THREE.PlaneGeometry(6, 6), grey = std(lin(0.18), { side: THREE.DoubleSide });
  const sunDir = app.geo.azElToVec(123.6, 17.2);
  const c1 = add(card, grey, -22, 5, 22); c1.lookAt(c1.position.clone().add(sunDir));
  const c2 = add(card, grey, -22, 0.4, 32); c2.rotation.x = -Math.PI / 2;
  const c3 = add(card, grey, -30, 5, 22); c3.lookAt(c3.position.clone().sub(sunDir));
  const white = std(lin(0.80), { side: THREE.DoubleSide });
  const c4 = add(card, white, -22, 12, 22); c4.lookAt(c4.position.clone().add(sunDir));

  // a destroyer-sized block, bow north, with thin masts and rigging
  const steel = std(new THREE.Color(0x7d858c), { roughness: 0.6 });
  add(new THREE.BoxGeometry(11, 7, 104), steel, 0, 3.5, -10);
  add(new THREE.BoxGeometry(8, 6, 22), steel, 0, 10, -22);
  add(new THREE.CylinderGeometry(2.2, 2.4, 9, 24), steel, 0, 11.5, -2);
  add(new THREE.CylinderGeometry(0.22, 0.3, 26, 12), steel, 0, 20, -26);    // foremast
  add(new THREE.CylinderGeometry(0.12, 0.12, 9, 8), steel, 0, 28, -26).rotation.z = Math.PI / 2;   // yard
  add(new THREE.CylinderGeometry(0.16, 0.22, 20, 12), steel, 0, 17, 18);    // mainmast
  add(new THREE.CylinderGeometry(0.03, 0.03, 46, 6), steel, 0, 27.5, -4).rotation.x = Math.PI / 2 - 0.12;   // aerial wire
  // tall thin masts of three diameters, clear of the ship
  for (const [i, r] of [[0, 0.15], [1, 0.3], [2, 0.6]]) add(new THREE.CylinderGeometry(r, r, 40, 16), steel, -40 - i * 8, 20, -20);
  add(new THREE.BoxGeometry(10, 10, 10), std(lin(0.5)), 30, 5, -30);
  add(new THREE.BoxGeometry(2, 2, 2), std(lin(0.5)), 24, 1, 8);

  // raised deck with man-sized posts and low coamings (acne / peter-panning test)
  const deck = std(new THREE.Color(0x8c7b62), { roughness: 0.85 });
  add(new THREE.BoxGeometry(40, 2, 40), deck, 45, 1, 20);
  for (let i = 0; i < 6; i++) add(new THREE.CapsuleGeometry(0.25, 1.3, 4, 12), std(lin(0.6)), 32 + i * 5, 2.9, 12 + (i % 2) * 6);
  add(new THREE.BoxGeometry(12, 0.15, 0.15), steel, 45, 2.08, 28);
  add(new THREE.BoxGeometry(6, 0.6, 3), steel, 50, 2.3, 22);
  add(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 6), steel, 40, 2.55, 30);  // stanchion

  // distant markers to judge aerial perspective: dark blocks at 2, 5, 10, 20, 40, 80 km to the west and east
  const dark = std(lin(0.06));
  for (const d of [2000, 5000, 10000, 20000, 40000, 80000]) {
    const s = d * 0.03;
    add(new THREE.BoxGeometry(s, s * 1.4, s), dark, -d, s * 0.7, -d * 0.15);
    add(new THREE.BoxGeometry(s, s * 1.4, s), dark, d * 0.9, s * 0.7, d * 0.42);
  }
  app.world.add(g);
  return g;
}
