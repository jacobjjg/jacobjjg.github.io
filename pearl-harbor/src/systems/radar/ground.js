// Radar system - the worn ground of the Opana clearing: a draped, alpha-feathered patch of packed red earth with
// wheel ruts and the track leading away, so the hero close-up does not sit on bare satellite texture.
// One transparent draw call; lit and shadowed like any built-in material (patched MeshStandardMaterial).
import * as THREE from 'three';
import { GLSL_NOISE } from '../../core/noise.js';
import { LAYOUT } from './site.js';

const D2R = Math.PI / 180;

/**
 * @param {(lx:number, lz:number)=>number} ground  site-local ground height relative to the site origin
 * @param {object} posts  from buildSiteStatic (vanDoor is used for the lamp spill)
 */
export function createGroundPad(ground, posts) {
  const half = 62, n = 44, lift = 0.045;
  const pos = [], idx = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) {
    const x = -half + (i / n) * 2 * half, z = -half + 12 + (j / n) * 2 * half;
    pos.push(x, ground(x, z) + lift, z);
  }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; idx.push(a, c, b, b, c, d); }
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geom.setIndex(idx);
  geom.computeVertexNormals();
  geom.computeBoundingSphere();

  // wheel tracks: from the access track into the clearing, to the van, the power truck and the trailer
  const L = LAYOUT, tr = L.track, th = tr.heading * D2R, dir = [Math.sin(th), -Math.cos(th)];
  const segs = [
    [tr.x, tr.z, tr.x - 4, tr.z - 9], [tr.x - 4, tr.z - 9, L.van.x - 9, L.van.z + 4.5], [L.van.x - 9, L.van.z + 4.5, L.van.x + 1, L.van.z + 3.2],
    [tr.x, tr.z, 4, 27], [4, 27, L.power.x - 2, L.power.z + 3.2], [tr.x - 4, tr.z - 9, -4, 10], [-4, 10, L.trailer.x - 2, L.trailer.z + 3.5],
    [tr.x, tr.z, tr.x + dir[0] * 80, tr.z + dir[1] * 80],
  ];
  const u = {
    uPadC: { value: new THREE.Vector3(1.0, 13.0, L.clearingRadius) },
    uPadT: { value: new THREE.Vector4(tr.x, tr.z, dir[0], dir[1]) },
    uPadSeg: { value: segs.map((s) => new THREE.Vector4(s[0], s[1], s[2], s[3])) },
    uPadDirtA: { value: new THREE.Color(0x5f4a3a) }, uPadDirtB: { value: new THREE.Color(0x7c6048) },
    uPadGrassA: { value: new THREE.Color(0x4f5a30) }, uPadGrassB: { value: new THREE.Color(0x76703f) },
    uPadDoor: { value: new THREE.Vector3(posts.vanDoor ? posts.vanDoor[0] : 0, posts.vanDoor ? posts.vanDoor[2] : 0, 3.2) },
    uPadGlow: { value: 0 },
  };
  const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.96, metalness: 0, transparent: true, depthWrite: false });
  mat.userData.u = u;
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, u);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vPadP;\nvarying vec3 vPadNx;\nvarying vec3 vPadNz;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvPadP = position.xz;\nvPadNx = normalMatrix * vec3( 1.0, 0.0, 0.0 );\nvPadNz = normalMatrix * vec3( 0.0, 0.0, 1.0 );');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vPadP; varying vec3 vPadNx; varying vec3 vPadNz;
        uniform vec3 uPadC; uniform vec4 uPadT; uniform vec4 uPadSeg[ ${segs.length} ];
        uniform vec3 uPadDirtA, uPadDirtB, uPadGrassA, uPadGrassB, uPadDoor; uniform float uPadGlow;
        ${GLSL_NOISE}
        float rdRut; float rdBare; vec2 rdGrad;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        {
          float n1 = phFbm2( vPadP * 0.085 + 3.1 );
          float n2 = phFbm2( vPadP * 0.27 + 17.0 + 2.5 * vec2( phNoise2( vPadP * 0.11 ), phNoise2( vPadP * 0.11 + 9.7 ) ) );   // patches a few metres across
          float n3 = phNoise2( vPadP * 7.0 );
          float n4 = phNoise2( vPadP * 31.0 );
          // signed distance to the clearing (a lumpy ellipse) and to the track leaving it
          float dC = length( ( vPadP - uPadC.xy ) * vec2( 0.86, 1.0 ) ) - uPadC.z * ( 0.80 + 0.40 * n1 );
          vec2 q = vPadP - uPadT.xy;
          float al = clamp( dot( q, uPadT.zw ), 0.0, 80.0 );
          float dT = length( q - uPadT.zw * al ) - ( 1.7 + 0.9 * n2 );
          float d = min( dC, dT ) + ( n2 - 0.5 ) * 4.0;
          // wheel ruts: a pair of lines 0.82 m either side of each path
          float rut = 0.0;
          for ( int i = 0; i < ${segs.length}; i ++ ) {
            vec2 a = uPadSeg[ i ].xy, ba = uPadSeg[ i ].zw - a, pa = vPadP - a;
            float h = clamp( dot( pa, ba ) / dot( ba, ba ), 0.0, 1.0 );
            float dd = abs( length( pa - ba * h ) - 0.82 + 0.5 * ( n2 - 0.5 ) );
            rut = max( rut, 1.0 - smoothstep( 0.05, 0.22, dd ) );
          }
          rut *= smoothstep( 0.25, 0.7, n3 * 0.6 + n2 * 0.6 );                  // broken, not ruled lines
          // fine detail fades with distance so it never shimmers
          float lodF = 1.0 - smoothstep( 0.06, 0.5, fwidth( vPadP.x ) + fwidth( vPadP.y ) );
          n3 = mix( 0.5, n3, lodF ); n4 = mix( 0.5, n4, lodF * lodF );
          float bare = 1.0 - smoothstep( -6.0, 1.0, d );                       // 1 = trodden earth
          bare = max( bare * smoothstep( 0.34, 0.56, n2 * 0.85 + 0.12 * n3 + 0.40 * bare ), 0.8 * rut * ( 1.0 - smoothstep( 2.0, 9.0, d ) ) );
          vec3 dirt = mix( uPadDirtA, uPadDirtB, n1 ) * ( 0.84 + 0.26 * n2 ) * ( 0.95 + 0.10 * n4 );
          dirt *= 1.0 - 0.22 * rut;
          vec3 grass = mix( uPadGrassA, uPadGrassB, smoothstep( 0.3, 0.7, n2 ) ) * ( 0.84 + 0.3 * n3 ) * ( 0.92 + 0.16 * n4 );
          diffuseColor.rgb = mix( grass, dirt, bare );
          diffuseColor.a = 1.0 - smoothstep( 2.0, 12.0, d );
          rdRut = rut; rdBare = bare;
          // micro relief for the bump: gradient of the fine noise and of the ruts
          float e = 0.06;
          float m3 = phNoise2( vPadP * 7.0 );
          rdGrad = lodF * vec2( phNoise2( ( vPadP + vec2( e, 0.0 ) ) * 7.0 ) - m3, phNoise2( ( vPadP + vec2( 0.0, e ) ) * 7.0 ) - m3 ) / e * 0.009 * ( 0.4 + 0.6 * bare );
        }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize( normal - rdGrad.x * vPadNx - rdGrad.y * vPadNz );')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( roughness - 0.10 * rdRut, 0.3, 1.0 );')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        {
          vec2 dd = vPadP - uPadDoor.xy;
          totalEmissiveRadiance += vec3( 1.0, 0.62, 0.30 ) * diffuseColor.rgb * uPadGlow * exp( - dot( dd, dd ) / ( uPadDoor.z * uPadDoor.z ) );
        }`);
  };
  mat.customProgramCacheKey = () => 'ph-radar-pad-1';
  const mesh = new THREE.Mesh(geom, mat);
  mesh.name = 'radar-ground-pad';
  mesh.receiveShadow = true;
  mesh.renderOrder = -5;          // first of the transparent pass: it is ground, everything else draws over it
  return { mesh, uniforms: u };
}
