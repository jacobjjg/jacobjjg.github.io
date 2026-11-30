// The visible sky: ONE draw call.  A full-screen triangle at the far plane evaluates the sky per pixel
// (it is at infinity, so it "follows the camera" by construction), and the same geometry carries one
// small camera-facing quad per star, expanded in the vertex shader.  Drawing the stars inside the opaque
// sky (instead of as blended points) means clouds and smoke composite over them correctly.
import * as THREE from 'three';
import { GLSL_NOISE } from '../../core/noise.js';
import { GLSL_SKY, skyUniforms, LUT_W, LUT_H, LUT_TILES } from './skylib.js';
import { GLSL_ATMOS, LUT_FRAG } from './skymodel.js';
import { buildStars, GALACTIC } from './stars.js';

/** Direction of a pixel from the projection + view matrices (works for the main camera and for cube faces). */
export const GLSL_VIEW_DIR = /* glsl */`
vec3 phViewDir(vec2 ndc) {
  vec3 dv = vec3((ndc.x + projectionMatrix[2][0]) / projectionMatrix[0][0], (ndc.y + projectionMatrix[2][1]) / projectionMatrix[1][1], -1.0);
  return dv * mat3(viewMatrix);      // = transpose(mat3(viewMatrix)) * dv : view -> world
}
`;

const DOME_VERT = /* glsl */`
#include <common>
${GLSL_ATMOS}
attribute vec4 aStar;       // xyz: unit direction (equatorial, of date), w: visual magnitude; sky triangle: w = 99
attribute vec3 aStarCol;
attribute vec2 aCorner;
uniform mat3 uEqToWorld;
uniform vec4 uStarA;        // x: radiance of a magnitude-0 star spread over one pixel, y: PSF sigma (px), z: twinkle, w: time
uniform vec2 uResolution;
uniform float uCamH;
uniform vec4 uSkyA;
uniform vec3 uSkyMoonDir;
varying vec3 vDir;
varying vec3 vStar;         // xy: offset in PSF sigmas, z: 1 on star quads
varying vec3 vStarCol;
${GLSL_VIEW_DIR}
void main() {
  vStarCol = vec3(0.0);
  if (aStar.w > 50.0) {
    gl_Position = vec4(position.xy, 1.0, 1.0);
    vDir = phViewDir(position.xy);
    vStar = vec3(0.0);
    return;
  }
  vec3 dw = uEqToWorld * aStar.xyz;
  float mag = aStar.w;
  float ph = dot(aStar.xyz, vec3(127.1, 311.7, 74.7));
  float low = 1.0 - clamp(dw.y, 0.0, 1.0);
  float tw = 1.0 + uStarA.z * (0.3 + 2.2 * low * low * low) * sin(uStarA.w * (6.0 + fract(ph) * 9.0) + ph) * sin(uStarA.w * 2.7 + ph * 1.7);
  float sigma = uStarA.y * (1.0 + 0.22 * clamp(1.5 - mag, 0.0, 6.0));
  float peak = uStarA.x * exp(-0.921034 * mag) * max(tw, 0.2) / (6.2832 * sigma * sigma);
  vec3 col = aStarCol * atTransmittance(uCamH, dw.y) * min(peak, 60.0);
  vec4 cp = projectionMatrix * vec4(mat3(viewMatrix) * dw, 0.0);
  bool vis = max(col.r, max(col.g, col.b)) > 0.003 && dw.y > 0.0 && dot(dw, uSkyMoonDir) < 0.99998 && cp.w > 0.0;
  if (!vis) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vDir = vec3(0.0, 1.0, 0.0); vStar = vec3(0.0); return; }
  cp.xy += aCorner * (sigma * 2.8) * 2.0 / uResolution * cp.w;
  cp.z = cp.w;
  gl_Position = cp;
  vDir = phViewDir(cp.xy / cp.w);
  vStar = vec3(aCorner * 2.8, 1.0);
  vStarCol = col;
}
`;

const DOME_FRAG = /* glsl */`
#include <common>
${GLSL_NOISE}
${GLSL_ATMOS}
${GLSL_SKY}
uniform vec4 uSunDisc;      // rgb: disc radiance before extinction (irradiance / solid angle, pre-exposed), a: HDR cap
uniform vec4 uMoonDisc;     // rgb: sunlit moon surface radiance before extinction, a: HDR cap
uniform vec4 uDiscGeom;     // x: cos(sun radius), y: sin(sun radius), z: sin(moon radius), w: angle of one pixel (rad)
uniform vec3 uMoonNorth;    // unit, tangent to the sky at the moon, toward celestial north
uniform vec3 uGalPole;      // galactic frame in world space
uniform vec3 uGalCentre;
uniform vec4 uNight;        // x: Milky Way gain (0 = off), y: lens glare around the sun (fraction of the disc radiance), z: glare core radius squared (rad^2),
                            // w: twilight desaturation of the high sky (round 7, LOOK.twilightSkyDesat)
uniform float uCamH;
varying vec3 vDir;
varying vec3 vStar;
varying vec3 vStarCol;

vec3 softCap(vec3 x, float cap) { return x * cap / (x + cap); }

// the near side of the Moon: maria as soft dark blobs at their real places (x: toward celestial west, y: north)
float moonAlbedo(vec2 p) {
  float m = 0.0;
  #define MARE(c, r, sx) { vec2 q = (p - c) / vec2(r * sx, r); m += exp(-dot(q, q)); }
  MARE(vec2( 0.82,  0.29), 0.13, 1.0)   // Crisium
  MARE(vec2( 0.74, -0.12), 0.16, 0.9)   // Fecunditatis
  MARE(vec2( 0.54, -0.27), 0.10, 1.0)   // Nectaris
  MARE(vec2( 0.49,  0.15), 0.21, 1.1)   // Tranquillitatis
  MARE(vec2( 0.26,  0.46), 0.18, 1.0)   // Serenitatis
  MARE(vec2(-0.23,  0.54), 0.27, 1.1)   // Imbrium
  MARE(vec2(-0.62,  0.24), 0.30, 0.9)   // Procellarum
  MARE(vec2(-0.55, -0.08), 0.20, 1.0)   // Procellarum (south)
  MARE(vec2(-0.25, -0.36), 0.20, 1.1)   // Nubium
  MARE(vec2(-0.57, -0.40), 0.11, 1.0)   // Humorum
  MARE(vec2( 0.02,  0.83), 0.09, 4.0)   // Frigoris
  MARE(vec2( 0.05,  0.22), 0.07, 1.0)   // Vaporum
  float alb = mix(1.0, 0.56, clamp(m, 0.0, 1.0));
  // bright ray craters
  alb += 0.22 * exp(-dot(p - vec2(-0.14, -0.68), p - vec2(-0.14, -0.68)) / 0.006);   // Tycho
  alb += 0.12 * exp(-dot(p - vec2(-0.34,  0.17), p - vec2(-0.34,  0.17)) / 0.003);   // Copernicus
  alb *= 0.93 + 0.14 * phNoise2(p * 9.0 + 3.0);                                          // highland mottling
  return alb;
}

void main() {
  vec3 d = normalize(vDir);
  vec3 col = phSkyRadiance(d);
  // round 7 (g2-20): in nautical twilight the high sky seen through gaps in the deck read as a saturated daylight blue; it
  // is printed greyer (luminance kept).  The horizon glow band (below ~15 deg) keeps its colour; lighting is not touched.
  if (uNight.w > 0.0) col = mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, 1.0 - uNight.w * smoothstep(0.05, 0.3, d.y));
  if (d.y > 0.0) {                       // above eye level (the flat scene's horizon); below it the sky is just the fog colour
    // ---- sun ----
    float cs = dot(d, uSkySunDir);
    float edge = uDiscGeom.y * uDiscGeom.w * 0.75;
    if (cs > uDiscGeom.x - edge) {
      float a = smoothstep(uDiscGeom.x - edge, uDiscGeom.x + edge, cs);
      float mu = sqrt(max(1.0 - max(1.0 - cs * cs, 0.0) / (uDiscGeom.y * uDiscGeom.y), 0.0));
      vec3 limb = 1.0 - vec3(0.48, 0.60, 0.76) * (1.0 - mu);                 // limb darkening, stronger in the blue
      col += softCap(uSunDisc.rgb * atTransmittance(uCamH, d.y) * limb, uSunDisc.a) * a;
    }
    // veiling glare of the lens around the sun: a blown core a few degrees wide that takes the disc's colour (orange
    // at sunrise, white later).  It is part of the sky, so mountains, clouds and smoke in front of the sun cut it off,
    // and it does not depend on the bloom pass (which the low tier does not have).
    if (cs > 0.93 && uNight.y > 0.0) {
      float th2 = 2.0 * (1.0 - cs);                                           // angle from the sun, squared (rad^2)
      vec3 disc = softCap(uSunDisc.rgb * atTransmittance(uCamH, max(uSkySunDir.y, 0.0)), uSunDisc.a);
      col += disc * (uNight.y * smoothstep(0.93, 0.97, cs) * smoothstep(-0.0046, 0.0046, uSkySunDir.y) / pow(1.0 + th2 / uNight.z, 1.5));
    }
    // ---- moon ----
    float cm = dot(d, uSkyMoonDir);
    float cosM = sqrt(1.0 - uDiscGeom.z * uDiscGeom.z);
    float edgeM = uDiscGeom.z * uDiscGeom.w * 0.75;
    if (cm > cosM - edgeM) {
      float a = smoothstep(cosM - edgeM, cosM + edgeM, cm);
      vec3 off = (d - uSkyMoonDir * cm) / uDiscGeom.z;                        // offset in lunar radii
      vec3 west = cross(uSkyMoonDir, uMoonNorth);
      vec2 p = vec2(dot(off, west), dot(off, uMoonNorth));
      float z = sqrt(max(1.0 - dot(p, p), 0.0));
      vec3 n = west * p.x + uMoonNorth * p.y - uSkyMoonDir * z;              // surface normal (toward the observer)
      float mu0 = dot(n, uSkySunDir);
      float lit = smoothstep(0.0, 0.07, mu0) * pow(2.0 * max(mu0, 0.0) / (max(mu0, 0.0) + z + 1e-3), 0.8);   // Lommel-Seeliger: flat disc, crisp terminator
      vec3 surf = softCap(uMoonDisc.rgb, uMoonDisc.a) * moonAlbedo(p) * lit;
      col += surf * atTransmittance(uCamH, d.y) * a;
    }
    // ---- Milky Way ----
    if (uNight.x > 0.001) {
      float sb = dot(d, uGalPole);
      vec3 gy = cross(uGalPole, uGalCentre);
      vec3 pg = vec3(dot(d, uGalCentre), dot(d, gy), sb);
      float cl = pg.x / max(sqrt(1.0 - sb * sb), 1e-3);
      float n1 = phFbm3(pg * 5.0 + 11.0), n2 = phFbm3(pg * 13.0 + 3.0);
      float width = 0.10 + 0.07 * smoothstep(0.2, 1.0, cl);
      float band = exp(-sb * sb / (2.0 * width * width));
      float lane = 1.0 - 0.55 * exp(-pow((sb + 0.025 * (n1 - 0.5)) / 0.022, 2.0)) * smoothstep(-0.3, 0.6, cl) * (0.5 + n2);
      float mw = band * (0.30 + 0.85 * smoothstep(-0.6, 1.0, cl)) * (0.45 + 1.1 * n1 * n2 * 2.0) * max(lane, 0.2);
      col += uSkyB.rgb * (uNight.x * mw) * vec3(1.0, 0.96, 0.88) * atTransmittance(uCamH, d.y);
    }
  }
  if (vStar.z > 0.5) { float r2 = dot(vStar.xy, vStar.xy); col += vStarCol * exp(-0.5 * r2) * (1.0 - smoothstep(4.4, 7.6, r2)); }   // round footprint: a bright planet must not show its quad
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef TONE_MAPPING
    gl_FragColor.rgb += (phHash12(gl_FragCoord.xy) - 0.5) / 255.0;            // dither the 8-bit output (direct-to-screen path only)
  #endif
}
`;

/** Geometry: 1 full-screen triangle + 4 vertices per star. */
function buildGeometry(stars) {
  const n = stars.length, nv = 3 + n * 4;
  const pos = new Float32Array(nv * 3), star = new Float32Array(nv * 4), col = new Float32Array(nv * 3), corner = new Float32Array(nv * 2);
  const index = new Uint32Array(3 + n * 6);
  pos.set([-1, -1, 0, 3, -1, 0, -1, 3, 0]);
  for (let i = 0; i < 3; i++) star[i * 4 + 3] = 99;
  index.set([0, 1, 2]);
  const cx = [-1, 1, 1, -1], cy = [-1, -1, 1, 1];
  for (let s = 0; s < n; s++) {
    const st = stars[s], v0 = 3 + s * 4;
    for (let k = 0; k < 4; k++) {
      const v = v0 + k;
      star[v * 4] = st.dir.x; star[v * 4 + 1] = st.dir.y; star[v * 4 + 2] = st.dir.z; star[v * 4 + 3] = st.mag;
      col[v * 3] = st.rgb[0]; col[v * 3 + 1] = st.rgb[1]; col[v * 3 + 2] = st.rgb[2];
      corner[v * 2] = cx[k]; corner[v * 2 + 1] = cy[k];
    }
    index.set([v0, v0 + 1, v0 + 2, v0, v0 + 2, v0 + 3], 3 + s * 6);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aStar', new THREE.BufferAttribute(star, 4));
  g.setAttribute('aStarCol', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

export class SkyDome {
  /**
   * @param {object} o  { uniforms: app.uniforms, atmosTextures: { trans, ms }, starCount, starLimit }
   */
  constructor({ uniforms, atmosTextures, starCount = 6000, starLimit = 6.5 }) {
    this.stars = buildStars({ faintCount: starCount, faintLimit: starLimit });
    this.uniforms = {
      ...skyUniforms,
      uTransLut: { value: atmosTextures.trans }, uMsLut: { value: atmosTextures.ms },
      uResolution: uniforms.uResolution,
      uEqToWorld: { value: new THREE.Matrix3() },
      uStarA: { value: new THREE.Vector4(0, 0.8, 0.2, 0) },
      uCamH: { value: 0.01 },
      uSunDisc: { value: new THREE.Vector4(0, 0, 0, 120) },
      uMoonDisc: { value: new THREE.Vector4(0, 0, 0, 4.5) },
      uDiscGeom: { value: new THREE.Vector4(Math.cos(0.00465), Math.sin(0.00465), Math.sin(0.00452), 0.001) },
      uMoonNorth: { value: new THREE.Vector3(0, 1, 0) },
      uGalPole: { value: new THREE.Vector3(0, 1, 0) },
      uGalCentre: { value: new THREE.Vector3(1, 0, 0) },
      uNight: { value: new THREE.Vector4(0, 0, 0, 0) },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'SkyDome', uniforms: this.uniforms, vertexShader: DOME_VERT, fragmentShader: DOME_FRAG,
      depthTest: true, depthWrite: false, depthFunc: THREE.LessEqualDepth, blending: THREE.NoBlending, fog: false, toneMapped: true,
    });
    this.mesh = new THREE.Mesh(buildGeometry(this.stars), this.material);
    this.mesh.name = 'sky.dome';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 100000;       // last of the opaque pass: everything in front of the sky rejects it by depth
    this.mesh.matrixAutoUpdate = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.galactic = GALACTIC;
  }
  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); }
}

// ----------------------------------------------------------------------------------------------------
// Sky-view LUT pass
// ----------------------------------------------------------------------------------------------------
const FS_VERT = /* glsl */`void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export function fullScreenTriangle() {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), Infinity);
  return g;
}

export class SkyLut {
  constructor(atmosTextures) {
    this.target = new THREE.WebGLRenderTarget(LUT_W * LUT_TILES, LUT_H, {
      type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
      wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, depthBuffer: false, stencilBuffer: false,
      generateMipmaps: false, colorSpace: THREE.NoColorSpace,
    });
    this.target.texture.name = 'sky.lut';
    this.uniforms = {
      uTransLut: { value: atmosTextures.trans }, uMsLut: { value: atmosTextures.ms },
      uLutSize: { value: new THREE.Vector2(LUT_W, LUT_H) },
      uCamH: { value: 0.01 }, uHorizon: { value: Math.PI / 2 },
      uSunLut: { value: new THREE.Vector4() }, uMoonLut: { value: new THREE.Vector4() }, uMsGain: { value: new THREE.Vector2(1, 1) },
    };
    this.material = new THREE.ShaderMaterial({
      name: 'SkyLut', uniforms: this.uniforms, vertexShader: FS_VERT, fragmentShader: LUT_FRAG,
      depthTest: false, depthWrite: false, blending: THREE.NoBlending, toneMapped: false,
    });
    this.scene = new THREE.Scene();
    this.mesh = new THREE.Mesh(fullScreenTriangle(), this.material);
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.renders = 0;
  }
  render(renderer) {
    const rt = renderer.getRenderTarget(), face = renderer.getActiveCubeFace(), mip = renderer.getActiveMipmapLevel();
    const xr = renderer.xr.enabled, ac = renderer.autoClear;
    renderer.xr.enabled = false; renderer.autoClear = true;
    renderer.setRenderTarget(this.target);
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(rt, face, mip);
    renderer.xr.enabled = xr; renderer.autoClear = ac;
    this.renders++;
  }
  dispose() { this.target.dispose(); this.material.dispose(); this.mesh.geometry.dispose(); }
}
