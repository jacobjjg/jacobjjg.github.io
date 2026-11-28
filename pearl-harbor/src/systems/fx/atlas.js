// Procedural sprite atlas for the fx system, rendered once on the GPU at init (deterministic, no assets).
//
// 4 x 4 tiles.  Channels:  R,G = pseudo-normal xy (0.5 = flat)   B = crevice / heat pattern   A = density.
//   0..5   billowing smoke puffs (cauliflower lumps)        6..7   thin wisps (aged smoke, steam, mist)
//   8..10  flame tongues (B = heat, base at the bottom)     11     granular dust / spray cloud
//   12     spark / ember dot                               13     streaky water spray (vertical)
//   14     hard debris chunk                               15     soft round glow
import * as THREE from 'three';
import { GLSL_NOISE } from '../../core/noise.js';

export const ATLAS_TILES = 4;
export const TILE = { PUFF: 0, PUFFS: 6, WISP: 6, WISPS: 2, FLAME: 8, FLAMES: 3, DUST: 11, SPARK: 12, SPRAY: 13, DEBRIS: 14, GLOW: 15 };

const FRAG = /* glsl */`
precision highp float;
varying vec2 vUv;
${GLSL_NOISE}

// rounded billows: worley cells turned into domes, with sharp creases between them (cauliflower)
float domes(vec2 q) { float f = phWorley2(q).x; return sqrt(max(1.0 - f * f * 1.2, 0.0)); }

// billowy density field inside a ragged radial envelope
float puff(vec2 p, vec2 o, float lumpF, float rag, out float crev) {
  float r = length(p);
  vec2 wv = vec2(phFbm2(p * 1.6 + o), phFbm2(p * 1.6 + o + 31.7)) - 0.5;
  vec2 q = p + 0.30 * wv;
  float w1 = domes(q * lumpF + o);
  float w2 = domes(q * lumpF * 2.3 + o * 1.7 + 5.2);
  float w3 = domes(q * lumpF * 5.1 + o * 2.3 + 9.1);
  float body = w1 * 0.60 + w2 * 0.28 + w3 * 0.12;
  float env = r + rag * (phFbm2(p * 2.1 + o * 3.1) - 0.5) * 2.0 + (0.62 - body) * 0.34;
  float shape = 1.0 - smoothstep(0.30, 0.90, env);
  crev = clamp(1.0 - (w1 * 0.7 + w2 * 0.3 - 0.45) * 2.4, 0.0, 1.0);
  return shape * (0.38 + 0.62 * body);
}

float wisp(vec2 p, vec2 o) {
  float r = length(p);
  vec2 q = p + 0.75 * (vec2(phFbm2(p * 1.1 + o), phFbm2(p * 1.1 + o + 11.3)) - 0.5);
  float n = phFbm2(q * vec2(1.5, 3.0) + o * 2.0);
  float ridged = 1.0 - abs(2.0 * n - 1.0);
  float n2 = phFbm2(q * 4.2 + o * 4.0);
  float d = smoothstep(0.50, 1.0, ridged * 0.78 + n2 * 0.42);
  return d * (1.0 - smoothstep(0.18, 0.88, r + 0.3 * (n2 - 0.5))) * 0.9;
}

float tongue(vec2 p, vec2 o, float cx, float hgt, float wd, out float heat) {
  float y = clamp((p.y + 1.0) / (2.0 * hgt), 0.0, 1.0);             // 0 base .. 1 tip
  float wob = (phFbm2(vec2(p.y * 1.6 + o.x, o.y)) - 0.5) * 1.0 * y;
  float x = p.x - cx - wob;
  float width = wd * mix(1.0, 0.08, pow(y, 1.2));
  float n = phFbm2(vec2(x * 3.0, p.y * 1.4) + o * 2.0);
  float d = 1.0 - abs(x) / (width * (0.5 + 1.0 * n));
  d *= smoothstep(-1.0, -0.74, p.y) * (1.0 - smoothstep(0.92, 1.0, (p.y + 1.0) / (2.0 * hgt)));
  float lick = phFbm2(vec2(x * 5.0, p.y * 2.2) + o * 5.0);
  float body = smoothstep(0.0, 0.55, d) * smoothstep(0.15 + 0.5 * y, 0.6 + 0.35 * y, lick * 0.8 + d * 0.5 + 0.2);
  heat = clamp(d * (1.25 - 0.9 * y) + 0.3 * (n - 0.5), 0.0, 1.0) * step(0.001, body);
  return body;
}
float flame(vec2 p, vec2 o, out float heat) {
  float h1, h2, h3;
  float a = tongue(p, o, 0.02, 0.96, 0.46, h1);
  float b = tongue(p, o + 7.3, -0.36, 0.66, 0.34, h2);
  float c = tongue(p, o + 15.1, 0.38, 0.52, 0.30, h3);
  heat = max(h1, max(h2, h3));
  float body = max(a, max(b, c));
  return body * (1.0 - smoothstep(0.84, 1.0, max(abs(p.x), abs(p.y))));
}

// height field used for alpha + normals of one tile
float field(float id, vec2 p, out float aux) {
  vec2 o = vec2(id * 17.31 + 3.7, id * 9.17 + 1.3);
  aux = 0.0;
  if (id < 5.5) {
    return puff(p, o, 2.4 + 0.35 * mod(id, 3.0), 0.16 + 0.03 * id, aux);
  } else if (id < 7.5) {
    aux = 0.5; return wisp(p, o);
  } else if (id < 10.5) {
    return flame(p, o, aux);
  } else if (id < 11.5) {                                           // granular dust / spray cloud
    float c; float d = puff(p, o, 3.6, 0.26, c);
    float g = phFbm2(p * 9.0 + o);
    aux = c; return d * (0.55 + 0.75 * g);
  } else if (id < 12.5) {                                           // spark
    float r = length(p); aux = exp(-r * r * 9.0);
    return exp(-r * r * 5.0) * (1.0 - smoothstep(0.8, 1.0, r));
  } else if (id < 13.5) {                                           // streaky spray, long axis vertical
    float r = length(p * vec2(1.25, 1.0));
    float s = phFbm2(vec2(p.x * 7.0, p.y * 1.4) + o);
    float g = phFbm2(p * vec2(13.0, 5.0) + o * 3.0);
    float env = 1.0 - smoothstep(0.25, 0.95, r + 0.3 * (s - 0.5));
    aux = g; return env * smoothstep(0.22, 0.75, s * 0.7 + g * 0.5);
  } else if (id < 14.5) {                                           // debris chunk: hard irregular polygon-ish blob
    float a = atan(p.y, p.x);
    float rr = 0.42 + 0.2 * phNoise2(vec2(a * 1.3 + 4.0, 2.0)) + 0.12 * phNoise2(vec2(a * 3.7, 9.0));
    aux = 0.0; return 1.0 - smoothstep(rr - 0.04, rr + 0.04, length(p));
  }
  float r = length(p); aux = 1.0;                                    // soft glow
  return pow(max(1.0 - r, 0.0), 2.2);
}

void main() {
  vec2 t = vUv * ${ATLAS_TILES}.0;
  vec2 tile = floor(t);
  float id = tile.x + tile.y * ${ATLAS_TILES}.0;
  vec2 p = fract(t) * 2.0 - 1.0;
  float aux, a1, a2;
  float h = field(id, p, aux);
  float e = 2.0 / 256.0 * 1.5;
  float hx = field(id, p + vec2(e, 0.0), a1);
  float hy = field(id, p + vec2(0.0, e), a2);
  vec2 n = -vec2(hx - h, hy - h) / e * 0.26;
  n = n / sqrt(1.0 + dot(n, n));
  float alpha = (id < 7.5 || (id > 10.5 && id < 11.5)) ? smoothstep(0.015, 0.42, h) : h;
  // hard guarantee: nothing touches the tile border (atlas bleeding / quad edges)
  alpha *= 1.0 - smoothstep(0.90, 0.995, max(abs(p.x), abs(p.y)));
  gl_FragColor = vec4(n * 0.5 + 0.5, aux, alpha);
}`;

/** Render the atlas.  Returns a THREE.Texture (RGBA8, mip-mapped, linear data). */
export function buildAtlas(renderer, size = 1024) {
  const rt = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false, stencilBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, colorSpace: THREE.NoColorSpace,
  });
  const mat = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: FRAG, depthTest: false, depthWrite: false, toneMapped: false, fog: false, blending: THREE.NoBlending,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(quad);
  const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const prevRT = renderer.getRenderTarget();
  const prevAuto = renderer.autoClear;
  renderer.autoClear = true;
  renderer.setRenderTarget(rt);
  renderer.render(scene, cam);
  renderer.setRenderTarget(prevRT);
  renderer.autoClear = prevAuto;
  quad.geometry.dispose();
  mat.dispose();
  rt.texture.name = 'fx-atlas';
  return { texture: rt.texture, target: rt };
}
