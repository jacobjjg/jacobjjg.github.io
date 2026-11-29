// Small additive HDR billboards for aircraft: gun muzzle flashes and exhaust flames (one draw call).
// Stateless: begin() / add() / end() every frame, exactly like the AircraftRenderer.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';

export class Glints {
  constructor(app, capacity = 512) {
    this.app = app;
    this.cap = capacity;
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', quad.getAttribute('position'));
    g.setIndex(quad.index);
    this.aPos = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aCol = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('iPos', this.aPos); g.setAttribute('iCol', this.aCol);
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: app.makeUniforms({}),
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iPos; attribute vec4 iCol; varying vec2 vUv; varying vec4 vCol;
        void main() {
          vUv = position.xy; vCol = iCol;
          vec4 mvPosition = modelViewMatrix * vec4(iPos.xyz, 1.0);
          mvPosition.xy += position.xy * iPos.w;
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS}
        varying vec2 vUv; varying vec4 vCol;
        void main() {
          ${FRAG_BEGIN}
          float r2 = dot(vUv, vUv);
          // vCol.a: 0 = round glow, 1 = four-pointed gun flash
          float star = max(exp(-abs(vUv.x) * 9.0) * exp(-abs(vUv.y) * 2.2), exp(-abs(vUv.y) * 9.0) * exp(-abs(vUv.x) * 2.2));
          float a = mix(exp(-r2 * 5.5), max(exp(-r2 * 9.0), star * 0.8), vCol.a) * (1.0 - smoothstep(0.7, 1.0, r2));
          gl_FragColor = vec4(vCol.rgb * a, 1.0);
          ${FRAG_END_NOFOG}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 956;      // after smoke (900) and the cloud composite (860 / 950) this.mesh.visible = false; this.mesh.name = 'aircraft-glints';
    this.geo = g;
    this.n = 0;
    this.ax = 0; this.ay = 0; this.az = 0;
  }
  /** anchor: the object whose position instance coordinates are relative to (the aircraft renderer root). */
  begin(anchor) { this.n = 0; this.ax = anchor.x; this.ay = anchor.y; this.az = anchor.z; }
  /** p: global position; size: radius (m); r, g, b: HDR colour; shape: 0 glow, 1 gun flash */
  add(p, size, r, g, b, shape = 0) {
    if (this.n >= this.cap) return;
    const i = this.n++ * 4, P = this.aPos.array, C = this.aCol.array;
    P[i] = p.x - this.ax; P[i + 1] = p.y - this.ay; P[i + 2] = p.z - this.az; P[i + 3] = size;
    C[i] = r; C[i + 1] = g; C[i + 2] = b; C[i + 3] = shape;
  }
  end() {
    const n = this.n;
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const a of [this.aPos, this.aCol]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}
