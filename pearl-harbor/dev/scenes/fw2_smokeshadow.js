// fw2: TEST FIXTURE of the requested core hook (src/core/atmosphere.js) for the fx smoke shadow - it applies at run time the
// exact patch the fx README / the fw2 hand-over give as a core request, so the film can be judged with smoke shadows before
// the core adopts it.  Nothing here is needed in production.
//   node tools/shot.mjs --scene dev/scenes/fw2_smokeshadow.js --t 09:05 --look battleship_row,5000,160,22
// What it does (= the core patch):
//   1. the shared uniforms phSmokeTex / phSmokeA / phSmokeB on THREE.UniformsLib.fog and every ShaderLib entry with fog
//   2. fog_pars_fragment: phSmokeShadow() (fx GLSL_SMOKE_SHADOW) and phCloudShadow() = cloud x smoke, so every material that
//      already takes the cloud shadow (built-in lights chunk, ocean, vegetation, crowds, aircraft blobs) takes the smoke too;
//      phCloudShadowOnly() keeps the cloud alone (#define PH_CLOUD_SHADOW_HAS_SMOKE)
//   3. (fixture only) adds the uniforms to the custom ShaderMaterials already built and recompiles every material
import * as THREE from 'three';
import { SMOKE_SHADOW, GLSL_SMOKE_SHADOW, smokeShadowUniforms } from '../../src/systems/fx/smokeshadow.js';

export function patchChunks() {
  const add = (u) => { Object.assign(u, smokeShadowUniforms()); };
  add(THREE.UniformsLib.fog);
  for (const k in THREE.ShaderLib) { const u = THREE.ShaderLib[k].uniforms; if (u && u.fogColor) add(u); }
  let c = THREE.ShaderChunk.fog_pars_fragment;
  if (c.includes('PH_CLOUD_SHADOW_HAS_SMOKE')) return false;
  c = c.replace('float phCloudShadow( vec3 vp ) {', 'float phCloudShadowOnly( vec3 vp ) {');
  c += `
#ifdef USE_FOG
${GLSL_SMOKE_SHADOW}
#define PH_CLOUD_SHADOW_HAS_SMOKE
float phCloudShadow( vec3 vp ) { return phCloudShadowOnly( vp ) * phSmokeShadow( vp ); }
#endif`;
  THREE.ShaderChunk.fog_pars_fragment = c;
  return true;
}

export default async (app) => {
  patchChunks();
  let n = 0, custom = 0;
  app.scene.traverse((o) => {
    const ms = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
    for (const m of ms) {
      if (m.isShaderMaterial && m.uniforms && m.uniforms.phCloudA && !m.uniforms.phSmokeTex) { Object.assign(m.uniforms, smokeShadowUniforms()); custom++; }
      m.needsUpdate = true; n++;
    }
  });
  console.log(`[fw2_smokeshadow] core hook applied: ${n} materials recompiled, ${custom} custom shaders given the smoke uniforms; strength ${SMOKE_SHADOW.a[3]}`);
};
