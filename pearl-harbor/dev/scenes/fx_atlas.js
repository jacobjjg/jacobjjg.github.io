// fx fixture: shows the procedural sprite atlas (alpha, normal, aux channels) on three unlit planes.
//   node tools/shot.mjs --sys fx --scene dev/scenes/fx_atlas.js --cam "0,0,330,0,0,0,40"
import * as THREE from 'three';
export default async function (app) {
  const fx = app.getSystem('fx');
  const tex = fx.atlas.texture;
  const mk = (x, frag) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(100, 100), new THREE.ShaderMaterial({
      uniforms: { t: { value: tex } }, depthTest: false,
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform sampler2D t; varying vec2 vUv; void main(){ vec4 c = texture2D(t, vUv); ${frag} }`,
    }));
    m.position.set(x, 0, 0); app.world.add(m);
  };
  mk(-105, 'gl_FragColor = vec4(mix(vec3(0.15, 0.3, 0.6), vec3(1.0), c.a), 1.0);');
  mk(0, 'vec2 n = c.rg * 2.0 - 1.0; float l = 0.5 + 0.5 * dot(normalize(vec3(n, sqrt(max(1.0 - dot(n, n), 0.0)))), normalize(vec3(-0.6, 0.6, 0.5))); gl_FragColor = vec4(mix(vec3(0.15, 0.3, 0.6), vec3(l), c.a), 1.0);');
  mk(105, 'gl_FragColor = vec4(vec3(c.b) * c.a, 1.0);');
}
