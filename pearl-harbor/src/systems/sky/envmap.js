// scene.environment for the documentary: a prefiltered radiance cube (three.js r187 "PMREM" layout: a
// half-float cube map whose mip levels hold GGX-filtered radiance, roughness 0 at level 0 to roughness 1
// - which is exactly the cosine-convolved irradiance - at the last level) generated from the analytic sky.
//
// Why not THREE.PMREMGenerator: it insists on >= 256 px faces and 256 GGX taps per texel in one blocking
// call.  Our source is a smooth analytic sky (the sun disc is left to the DirectionalLight), so a much
// lighter filter gives the same result, the size can follow app.quality.envMapSize, and the work can be
// spread over several frames (one "step" per frame) and swapped in when complete.
import * as THREE from 'three';
import { GLSL_SKY, skyUniforms } from './skylib.js';
import { GLSL_VIEW_DIR, fullScreenTriangle } from './dome.js';

const LOD_MIN = 3;                 // roughest level is 8x8 per face (same as three.js)

const SRC_VERT = /* glsl */`
varying vec3 vDir;
${GLSL_VIEW_DIR}
void main() { gl_Position = vec4(position.xy, 1.0, 1.0); vDir = phViewDir(position.xy); }
`;

// The sky without discs and stars + a plausible lower hemisphere: sea / ground lit by the current light,
// fading into the global fog colour toward the horizon.
const SRC_FRAG = /* glsl */`
#include <common>
${GLSL_SKY}
uniform vec4 uEnvGround;    // rgb: radiance of the surroundings below the horizon, a: eye height (m) used for its aerial perspective
uniform float uEnvFog;      // fog extinction (1/m)
uniform vec3 uEnvCloud;     // cloud light (SkyState.cloudLight / 1.44): radiance of the cumulus the clear-sky model lacks
uniform vec4 uEnvOvercast;  // rgb: zenith radiance of the overcast (SkyState.overcast, CIE overcast sky), a: overcast weight
varying vec3 vDir;
void main() {
  vec3 d = normalize(vDir);
  vec3 col;
  if (d.y > 0.0) {
    // horizon-weighted (cumulus stand all round the horizon in perspective); 2 pi * integral( (0.35 + 0.65 (1 - y)^2) y dy ) = 1.44,
    // so a horizontal surface receives exactly SkyState.cloudLight from it
    float h = 1.0 - d.y;
    col = phSkyRadiance(d) + uEnvCloud * (0.35 + 0.65 * h * h);
    // under a cloud deck (round 4): toward the CIE overcast sky, Lz (1 + 2 sin el) / 3 - a level surface then receives about
    // SkyState.oc.ambientSky, and glossy steel mirrors a grey sky instead of a blue one
    // (toward the horizon the deck's base melts into the haze, as the visible sky does)
    if (uEnvOvercast.a > 0.0) col = mix(col, mix(phSkyFog(d), uEnvOvercast.rgb * ((1.0 + 2.0 * d.y) / 3.0), smoothstep(0.0, 0.3, d.y)), uEnvOvercast.a);
  } else {
    float dist = uEnvGround.a / max(-d.y, 2e-3);
    col = mix(uEnvGround.rgb, phSkyFog(d), 1.0 - exp(-uEnvFog * dist));
  }
  gl_FragColor = vec4(min(col, vec3(60000.0)), 1.0);
}
`;

const CUBE_VERT = /* glsl */`
varying vec3 vWorldDirection;
void main() {
  vWorldDirection = position;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  gl_Position.z = gl_Position.w;
}
`;

// GGX prefilter of the sharp levels by importance sampling (V = N), after three.js' PMREMGenerator.
const GGX_FRAG = /* glsl */`
#include <common>
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float roughness;
uniform float lodBias;
float radicalInverse(uint bits) {
  bits = (bits << 16u) | (bits >> 16u);
  bits = ((bits & 0x55555555u) << 1u) | ((bits & 0xAAAAAAAAu) >> 1u);
  bits = ((bits & 0x33333333u) << 2u) | ((bits & 0xCCCCCCCCu) >> 2u);
  bits = ((bits & 0x0F0F0F0Fu) << 4u) | ((bits & 0xF0F0F0F0u) >> 4u);
  bits = ((bits & 0x00FF00FFu) << 8u) | ((bits & 0xFF00FF00u) >> 8u);
  return float(bits) * 2.3283064365386963e-10;
}
void main() {
  vec3 N = normalize(vWorldDirection);
  if (roughness < 0.001) { gl_FragColor = vec4(textureLod(envMap, N, 0.0).rgb, 1.0); return; }
  float alpha = roughness * roughness, alpha2 = alpha * alpha;
  vec3 up = abs(N.z) < 0.999 ? vec3(0.0, 0.0, 1.0) : vec3(1.0, 0.0, 0.0);
  vec3 tangent = normalize(cross(up, N)), bitangent = cross(N, tangent);
  vec3 sum = vec3(0.0); float wsum = 0.0;
  for (uint i = 0u; i < uint(GGX_SAMPLES); i++) {
    vec2 Xi = vec2(float(i) / float(GGX_SAMPLES), radicalInverse(i));
    float invQ = 1.0 / (1.0 - Xi.x + alpha2 * Xi.x);
    float NdotL = (1.0 - Xi.x - alpha2 * Xi.x) * invQ;
    if (NdotL > 0.0) {
      float phi = 2.0 * PI * Xi.y;
      float sinTheta = 2.0 * alpha * sqrt(Xi.x * (1.0 - Xi.x)) * invQ;
      vec3 L = N * NdotL + (tangent * cos(phi) + bitangent * sin(phi)) * sinTheta;
      float lod = max(log2(alpha2 * invQ) + lodBias, 0.0);
      sum += textureLod(envMap, L, lod).rgb * NdotL;
      wsum += NdotL;
    }
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}
`;

// The rough levels: weight every texel of a small source mip with the GGX lobe (exact; cosine lobe at roughness 1).
const INTEG_FRAG = /* glsl */`
varying vec3 vWorldDirection;
uniform samplerCube envMap;
uniform float roughness;
uniform float sourceLod;
uniform int sourceSize;
void main() {
  vec3 N = normalize(vWorldDirection);
  float alpha = roughness * roughness, alpha2 = alpha * alpha;
  float texel = 2.0 / float(sourceSize);
  vec3 sum = vec3(0.0); float wsum = 0.0;
  for (int face = 0; face < 3; face++) {
    for (int y = 0; y < sourceSize; y++) {
      for (int x = 0; x < sourceSize; x++) {
        vec2 uv = (vec2(x, y) + 0.5) * texel - 1.0;
        vec3 dir = face == 0 ? vec3(1.0, uv) : (face == 1 ? vec3(uv.x, 1.0, uv.y) : vec3(uv, 1.0));
        float invD = inversesqrt(1.0 + dot(uv, uv));
        float NdotL = dot(N, dir);
        dir *= NdotL < 0.0 ? -1.0 : 1.0;
        NdotL = abs(NdotL) * invD;
        float dd = 1.0 + alpha2 + (alpha2 - 1.0) * NdotL;
        float w = NdotL * invD * invD * invD / (dd * dd);
        sum += textureLod(envMap, dir, sourceLod).rgb * w;
        wsum += w;
      }
    }
  }
  gl_FragColor = vec4(sum / wsum, 1.0);
}
`;

function cubeTarget(size, mips) {
  const t = new THREE.WebGLCubeRenderTarget(size, {
    type: THREE.HalfFloatType, format: THREE.RGBAFormat, colorSpace: THREE.LinearSRGBColorSpace,
    minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: mips === 'auto', depthBuffer: false,
  });
  if (mips === 'pmrem') {
    const maxLod = Math.log2(size) - LOD_MIN;
    for (let lod = 0; lod <= maxLod; lod++) t.texture.mipmaps.push({ width: size >> lod, height: size >> lod });
    t.texture.name = 'sky.env';
    t.texture.isPMREMTexture = true;
  }
  return t;
}

export class SkyEnvMap {
  /**
   * @param {THREE.WebGLRenderer} renderer
   * @param {number} size  face size (power of two, 32..512)
   */
  constructor(renderer, size = 128) {
    this.renderer = renderer;
    this.size = Math.max(32, Math.min(512, THREE.MathUtils.floorPowerOfTwo(size)));
    this.maxLod = Math.log2(this.size) - LOD_MIN;
    this.source = cubeTarget(this.size, 'auto');
    this.targets = [cubeTarget(this.size, 'pmrem'), cubeTarget(this.size, 'pmrem')];
    this.front = 0;                 // index of the target currently visible to the scene
    this.uniforms = { ...skyUniforms, uEnvGround: { value: new THREE.Vector4(0.02, 0.03, 0.04, 30) }, uEnvFog: { value: 6e-5 }, uEnvCloud: { value: new THREE.Vector3(0, 0, 0) }, uEnvOvercast: { value: new THREE.Vector4(0, 0, 0, 0) } };
    this.srcScene = new THREE.Scene();
    const srcMesh = new THREE.Mesh(fullScreenTriangle(), new THREE.ShaderMaterial({
      name: 'SkyEnvSource', uniforms: this.uniforms, vertexShader: SRC_VERT, fragmentShader: SRC_FRAG,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    }));
    srcMesh.frustumCulled = false;
    this.srcScene.add(srcMesh);
    this.srcCamera = new THREE.CubeCamera(0.1, 10, this.source);
    const mk = (name, frag, uniforms, defines) => new THREE.ShaderMaterial({
      name, uniforms, defines, vertexShader: CUBE_VERT, fragmentShader: frag,
      side: THREE.BackSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    });
    const big = this.size >= 128;
    this.ggx = mk('SkyEnvGGX', GGX_FRAG, { envMap: { value: this.source.texture }, roughness: { value: 0 }, lodBias: { value: 0 } }, { GGX_SAMPLES: big ? 48 : 32 });
    this.integSize = big ? 16 : 8;
    this.integ = mk('SkyEnvIntegrate', INTEG_FRAG, { envMap: { value: this.source.texture }, roughness: { value: 1 }, sourceLod: { value: 0 }, sourceSize: { value: this.integSize } }, {});
    this.box = new THREE.Mesh(new THREE.BoxGeometry(5, 5, 5), this.ggx);
    this.box.frustumCulled = false;
    this.filterCamera = new THREE.CubeCamera(1, 10, this.targets[1]);
    this.totalSteps = 1 + (this.maxLod + 1);     // source, then one per level
    this.step = -1;                              // -1 idle; 0..totalSteps-1 in progress
    this.generation = 0;
    this.drawCalls = 0;
  }

  get texture() { return this.targets[this.front].texture; }
  get busy() { return this.step >= 0; }

  /** Start a regeneration (if one is running it is restarted from the source). */
  begin() { this.step = 0; }

  /** Run one step (or all remaining with all = true).  Returns true when a new map has just been completed and swapped in. */
  advance(all = false) {
    if (this.step < 0) return false;
    const r = this.renderer;
    const rt = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel();
    const xr = r.xr.enabled, ac = r.autoClear;
    r.xr.enabled = false; r.autoClear = true;
    let done = false;
    do {
      this._runStep(this.step);
      this.step++;
      if (this.step >= this.totalSteps) { this.step = -1; this.front = 1 - this.front; this.generation++; done = true; }
    } while (all && !done);
    r.setRenderTarget(rt, face, mip);
    r.xr.enabled = xr; r.autoClear = ac;
    return done;
  }

  _runStep(step) {
    const r = this.renderer;
    if (step === 0) {
      this.srcCamera.update(r, this.srcScene);       // 6 draws; mip chain of the source is generated after the last face
      this.drawCalls += 6;
      return;
    }
    const lod = step - 1, back = this.targets[1 - this.front];
    const roughness = this.maxLod > 0 ? 1 - Math.sqrt(1 - lod / this.maxLod) : 0;
    let mat;
    if (lod > 0 && lod > this.maxLod - 3) {
      mat = this.integ;
      mat.uniforms.roughness.value = roughness;
      mat.uniforms.sourceLod.value = Math.log2(this.size / this.integSize);
    } else {
      mat = this.ggx;
      mat.uniforms.roughness.value = roughness;
      const n = mat.defines.GGX_SAMPLES;
      mat.uniforms.lodBias.value = roughness > 0 ? Math.log2(this.size) + 0.5 * Math.log2(6 / (n * Math.pow(roughness, 4))) + 0.5 : 0;
    }
    this.box.material = mat;
    const cam = this.filterCamera;
    cam.renderTarget = back;
    cam.activeMipmapLevel = lod;
    const s = this.size >> lod;
    back.viewport.set(0, 0, s, s);
    cam.update(r, this.box);
    back.viewport.set(0, 0, this.size, this.size);
    this.drawCalls += 6;
  }

  dispose() {
    this.source.dispose(); this.targets[0].dispose(); this.targets[1].dispose();
    this.ggx.dispose(); this.integ.dispose(); this.box.geometry.dispose();
    this.srcScene.children[0].geometry.dispose(); this.srcScene.children[0].material.dispose();
  }
}
