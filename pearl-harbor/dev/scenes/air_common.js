// Shared helpers for the aircraft dev fixtures (dev/scenes/air_*.js).
import * as THREE from 'three';
import { attitudeQuat } from '../../src/core/geo.js';

/** Concrete apron / grass ground plane at y = 0 (receives shadows). */
export function addGround(app, { color = 0x8a8a84, size = 4000, y = 0 } = {}) {
  const mat = new THREE.MeshStandardMaterial({ color, roughness: 0.95, metalness: 0 });
  mat.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvGp = position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGp;')
      .replace('#include <color_fragment>', `{ vec2 g = abs(fract(vGp.xy / 6.0) - 0.5); float l = smoothstep(0.492, 0.498, max(g.x, g.y)); diffuseColor.rgb *= 1.0 - 0.18 * l;
        float n = fract(sin(dot(floor(vGp.xy * 3.0), vec2(12.9898, 78.233))) * 43758.5453); diffuseColor.rgb *= 0.94 + 0.08 * n; }`);
  };
  const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size), mat);
  m.rotation.x = -Math.PI / 2; m.position.y = y; m.receiveShadow = true;
  app.world.add(m);
  return m;
}

/** Quaternion of an aircraft parked on its wheels on level ground, pointing along `heading`. */
export function parkedQuat(info, heading = 0, out = new THREE.Quaternion()) {
  return attitudeQuat(heading, info.ground.pitch, 0, out);
}

export const qX = (deg) => new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), (deg * Math.PI) / 180);
export { attitudeQuat };
