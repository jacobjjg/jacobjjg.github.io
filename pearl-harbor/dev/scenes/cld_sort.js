// Dev fixture for the clouds system: opaque bodies below, inside and above the cloud layer, to check that the
// composite's depth (written by the cloud itself) sorts them plausibly.
//   node tools/shot.mjs --query "script=demo" --nosys hud,controls,audio --scene dev/scenes/cld_sort.js --t 07:20 \
//        --cam "5200,2500,-112500,6000,1500,-110000,45" --out sort.png
// Layout (deck north of Oahu, cover about 0.8): a row of red spheres (radius 90 m) every 250 m of altitude from 700 m
// to 2700 m, stepping 500 m south each; a white 40 m "mast" from the sea to 2800 m beside each sphere.
import * as THREE from 'three';

export default async function (app) {
  const g = new THREE.Group();
  g.name = 'cld_sort';
  const red = new THREE.MeshStandardMaterial({ color: 0xb02a20, roughness: 0.7 });
  const white = new THREE.MeshStandardMaterial({ color: 0xd8d8d0, roughness: 0.9 });
  const sphere = new THREE.SphereGeometry(90, 32, 16), mast = new THREE.CylinderGeometry(20, 20, 2800, 12);
  for (let i = 0; i < 9; i++) {
    const s = new THREE.Mesh(sphere, red);
    s.position.set(6000, 700 + i * 250, -110000 + (i - 4) * 500);
    const m = new THREE.Mesh(mast, white);
    m.position.set(6300, 1400, -110000 + (i - 4) * 500);
    s.castShadow = m.castShadow = true;
    g.add(s, m);
  }
  app.world.add(g);
}
