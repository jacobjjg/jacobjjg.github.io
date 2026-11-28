// Dev fixture for the radar system: stand-in ground and sea when the terrain / ocean systems are not loaded,
// so the Opana site and the overlays can be judged alone.   ?sys=radar&scene=dev/scenes/rad_ground.js
// Optional URL params: radar=rings,lobe,plots,bearing   scope=1|board
import * as THREE from 'three';
import { RECT_ISLAND } from '../../src/core/geo.js';
import { fbm2 } from '../../src/core/noise.js';

export default async function (app) {
  const g = new THREE.Group();
  g.name = 'rad-dev-ground';
  const H = app.height;
  const landCol = (h, x, z, out) => {
    const n = fbm2(x / 900, z / 900, 4), n2 = fbm2(x / 60, z / 60, 3);
    const low = new THREE.Color(0x5d6a3a), high = new THREE.Color(0x3d5230), dirt = new THREE.Color(0x7a5a40);
    out.copy(low).lerp(high, THREE.MathUtils.smoothstep(h, 40, 500)).lerp(dirt, 0.25 * n).multiplyScalar(0.8 + 0.4 * n2);
    if (h < 1.5) out.lerp(new THREE.Color(0xb9ab85), 0.7);
    return out;
  };
  const patch = (rect, nx, nz, yOff) => {
    const pos = [], col = [], idx = [], c = new THREE.Color();
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = rect.x0 + (i / nx) * (rect.x1 - rect.x0), z = rect.z0 + (j / nz) * (rect.z1 - rect.z0), h = H.at(x, z);
      pos.push(x, h + yOff, z); landCol(h, x, z, c); col.push(c.r, c.g, c.b);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, b = a + 1, d = a + nx + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); geo.setIndex(idx); geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }));
    m.receiveShadow = true;
    return m;
  };
  if (!app.getSystem('terrain')) {
    g.add(patch(RECT_ISLAND, 320, 256, -0.6));                 // whole island, coarse (sits just under the fine patches)
    const radar = app.getSystem('radar');
    if (radar && radar.logic) for (const s of radar.logic.stations) {
      const r = s.id === 'opana' ? 900 : 300, n = s.id === 'opana' ? 300 : 60;
      g.add(patch({ x0: s.pos.x - r, x1: s.pos.x + r, z0: s.pos.z - r, z1: s.pos.z + r }, n, n, 0));
    }
  }
  if (!app.getSystem('ocean')) {
    const sea = new THREE.Mesh(new THREE.PlaneGeometry(1.4e6, 1.4e6, 256, 256), new THREE.MeshStandardMaterial({ color: 0x10283a, roughness: 0.35, metalness: 0.0 }));
    sea.rotation.x = -Math.PI / 2; sea.position.set(0, 0, -200000); sea.receiveShadow = true;
    g.add(sea);
  }
  app.world.add(g);
}
