// Projected "blob" shadows for aircraft near the ground or the water (one draw call).
//
// The sun shadow map is fitted round the camera's focus: it resolves an aircraft only when the view is close.
// A torpedo plane 20 m over the loch seen from a kilometre away, or a row of parked fighters seen from the air,
// would otherwise float.  Each low aircraft therefore gets its planform (wing bar + fuselage bar + tailplane)
// projected along the sun direction onto the ground / sea, softened by the sun's penumbra, and faded out where
// the shadow map takes over.  Stateless: begin() / add() / end() every frame.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';

export class BlobShadows {
  constructor(app, capacity = 512) {
    this.app = app;
    this.cap = capacity;
    const quad = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', quad.getAttribute('position'));
    g.setIndex(quad.index);
    const mk = () => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aP = mk(); this.aR = mk(); this.aF = mk();
    g.setAttribute('iP', this.aP);     // xyz centre of the shadow (relative to the mesh), w darkness 0..1
    g.setAttribute('iR', this.aR);     // xyz half-span vector on the ground, w softness (m)
    g.setAttribute('iF', this.aF);     // xyz half-length vector on the ground (towards the nose), w half chord (m)
    g.instanceCount = 0;
    const mat = new THREE.ShaderMaterial({
      name: 'aircraft-blob-shadows', fog: true /* for phCloudShadow(); the fog itself is not applied */, transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: app.makeUniforms({}),
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iP; attribute vec4 iR; attribute vec4 iF;
        varying vec2 vM; varying vec4 vS; varying float vA;
        void main() {
          float hs = length( iR.xyz ), hl = length( iF.xyz );
          float m = 1.0 + ( iR.w * 1.6 + 0.3 ) / max( min( hs, hl ), 0.5 );          // room for the penumbra
          vec3 p = iP.xyz + ( iR.xyz * position.x + iF.xyz * position.y ) * m;
          vM = position.xy * vec2( hs, hl ) * m;
          vS = vec4( hs, hl, iR.w, iF.w );
          vec4 mvPosition = modelViewMatrix * vec4( p, 1.0 );
          // far shadows dissolve into the haze
          vA = iP.w * ( 1.0 - smoothstep( 4500.0, 7500.0, - mvPosition.z ) );
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS}
        varying vec2 vM; varying vec4 vS; varying float vA;
        float box( vec2 p, vec2 c, vec2 h ) { vec2 d = abs( p - c ) - h; return length( max( d, 0.0 ) ) + min( max( d.x, d.y ), 0.0 ); }
        void main() {
          ${FRAG_BEGIN}
          float hs = vS.x, hl = vS.y, soft = max( vS.z, 0.05 ), hc = vS.w;
          float fw = 0.035 * hl + 0.28;
          // planform: wing (tapered towards the tips), fuselage, tailplane
          float taper = mix( 1.0, 0.55, smoothstep( 0.2, 1.0, abs( vM.x ) / hs ) );
          float d = box( vM, vec2( 0.0, 0.12 * hl ), vec2( hs * 0.97, hc * taper ) );
          d = min( d, box( vM, vec2( 0.0 ), vec2( fw, hl * 0.97 ) ) );
          d = min( d, box( vM, vec2( 0.0, - 0.84 * hl ), vec2( hs * 0.33, hc * 0.42 ) ) );
          float a = ( 1.0 - smoothstep( - soft, soft, d ) ) * vA;
          #ifdef USE_FOG
            a *= phCloudShadow( vFogViewPos );          // no sun under a cloud, no aircraft shadow either
          #endif
          if ( a < 0.004 ) discard;
          gl_FragColor = vec4( 0.0, 0.0, 0.0, a );
          ${FRAG_END_NOFOG}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = -90;     // after the ocean (-100), before glazing and smoke
    this.mesh.visible = false; this.mesh.name = 'aircraft-blob-shadows';
    this.geo = g;
    this.n = 0;
    this.ax = 0; this.ay = 0; this.az = 0;
  }

  /** anchor: Vector3 the instance coordinates are relative to (the mesh position, near the camera). */
  begin(anchor) { this.n = 0; this.ax = anchor.x; this.ay = anchor.y; this.az = anchor.z; }

  /**
   * One shadow.  All vectors global metres.
   *   sx, sy, sz   where the centre of the aircraft's shadow meets the ground (already lifted clear of it)
   *   r*, f*       half-span and half-length vectors of the shadow lying on the ground
   *   dark         0..1 opacity;  soft: penumbra half-width (m);  chord: half the mean wing chord (m)
   */
  add(sx, sy, sz, rx, ry, rz, fx, fy, fz, dark, soft, chord) {
    if (this.n >= this.cap || dark <= 0.004) return;
    const i = this.n++ * 4, P = this.aP.array, R = this.aR.array, F = this.aF.array;
    P[i] = sx - this.ax; P[i + 1] = sy - this.ay; P[i + 2] = sz - this.az; P[i + 3] = dark;
    R[i] = rx; R[i + 1] = ry; R[i + 2] = rz; R[i + 3] = soft;
    F[i] = fx; F[i + 1] = fy; F[i + 2] = fz; F[i + 3] = chord;
  }

  end() {
    const n = this.n;
    this.geo.instanceCount = n; this.mesh.visible = n > 0;
    if (n) for (const a of [this.aP, this.aR, this.aF]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
  }

  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}
