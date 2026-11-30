// terrain - Oahu from the baked rasters (USGS 3DEP elevation + Sentinel-2 colour).
//
// Geometry: two tile sets with distance LODs and skirts.  The ISLAND set (32 m raster) covers RECT_ISLAND;
// the HARBOR set (8 m raster) covers RECT_HARBOR and replaces the island tiles there.  Heights come from
// app.height.at(), so the mesh agrees with what every other system uses for placement.  The sea floor is
// drawn too: reefs and shallows show through the ocean system's transparent shallow water.
// Shading: MeshStandardMaterial (sun shadow map, environment, log depth, global fog for free) with a baked
// world-space normal map, satellite albedo, the near-field ground and 1941 surfaces of groundshader.js, and a
// CPU-baked mountain shadow map for the low morning sun: a pure function of sim time (one bake per minute of sun, blended,
// cached; see README "Cuts and prefetch").
// Cuts: tile geometry is built in resumable slices within a per-frame budget in the live loop (the coarser LOD that exists
// is drawn meanwhile), the next documentary shot's tiles and sun are built ahead (app.prefetch), and far tiles of one LOD
// are drawn as merged blocks (a few draw calls for the whole island from altitude).  Tool-stepped frames build everything.
// The terrain paints aprons / runways itself and hides the installations system's draped decals (see README).
//
// API: getClassAt(x, z) -> land class 0..7 (see assets/geo/terrain_meta.json), getColorTexture(name),
//      sunShadowAt(x, z) -> 0..1, surfaceAt(x, z), roads, ground (the 1941 ground plan + its textures), stats.
// The near-field ground, the 1941 base surfaces and the roads are in ground41.js / layout41.js / groundshader.js.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR, LAT0, LON0, sunPosition, azElToVec } from '../../core/geo.js';
import { createGround41 } from './ground41.js';
import { patchTerrainShader } from './groundshader.js';

const ISLAND_LODS = [{ seg: 160, d: 5200 }, { seg: 80, d: 12500 }, { seg: 40, d: 30000 }, { seg: 20, d: Infinity }];
const HARBOR_LODS = [{ seg: 256, d: 950 }, { seg: 128, d: 3400 }, { seg: 64, d: 8500 }, { seg: 32, d: Infinity }];
const SHADOW_W = 640, SHADOW_H = 512, SB = 8;   // mountain-shadow grid and its max-height blocks (cells)

/** tunables (live loop only: tool-stepped frames build everything they need at once) */
export const TUNE = {
  frameMs: 3,          // ms of building per live frame (tiles of the current view, then the sun shadow, merges, prefetch)
  cutMs: 6,            // ... on a live cut / seek frame (the coarser LOD that exists is drawn until the rest is built)
  prefetchMs: 3,       // ms per tool-stepped frame for the next shot's prefetch
  shadowBucket: 60,    // s of sim time per mountain-shadow bake; the picture blends the two bakes around the time
  shadowBlend: 32,     // blend steps between two bakes
  shadowCache: 12,     // bakes kept (LRU, 320 kB each)
  block: 4,            // tiles per side of a merged block
  mergeLod: { island: 1, harbor: 2 },   // the finest LOD that is merged into blocks
  mergeCache: 64,      // merged block geometries kept (LRU)
};

async function loadImageData(url, prof = {}) {
  const t0 = performance.now();
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t1 = performance.now();
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close?.();
  prof.classDecode = (prof.classDecode || 0) + t1 - t0; prof.classRead = (prof.classRead || 0) + performance.now() - t1;
  return d;
}

/**
 * 8-bit greyscale PNG -> { data: Uint8Array, w, h } without a canvas: inflate the IDAT stream natively and undo the
 * scan-line filters here.  (createImageBitmap + getImageData takes about a second per class raster on a busy machine.)
 */
async function decodeGrayPNG(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer()), dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  let p = 8, w = 0, h = 0, depth = 0, ctype = -1, interlace = 0;
  const idat = [];
  while (p + 12 <= buf.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(buf[p + 4], buf[p + 5], buf[p + 6], buf[p + 7]);
    if (type === 'IHDR') { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); depth = buf[p + 16]; ctype = buf[p + 17]; interlace = buf[p + 20]; }
    else if (type === 'IDAT') idat.push(buf.subarray(p + 8, p + 8 + len));
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (depth !== 8 || ctype !== 0 || interlace !== 0 || typeof DecompressionStream === 'undefined') throw new Error('not a plain 8-bit greyscale PNG');
  const raw = new Uint8Array(await new Response(new Blob(idat).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer());
  if (raw.length !== (w + 1) * h) throw new Error('unexpected PNG data length');
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (w + 1)], ro = y * (w + 1) + 1, o = y * w, po = o - w;
    if (f === 0 || (f === 2 && y === 0)) out.set(raw.subarray(ro, ro + w), o);
    else if (f === 1) { let a = 0; for (let x = 0; x < w; x++) { a = (raw[ro + x] + a) & 255; out[o + x] = a; } }
    else if (f === 2) { for (let x = 0; x < w; x++) out[o + x] = (raw[ro + x] + out[po + x]) & 255; }
    else if (f === 3) { let a = 0; for (let x = 0; x < w; x++) { const b = y ? out[po + x] : 0; a = (raw[ro + x] + ((a + b) >> 1)) & 255; out[o + x] = a; } }
    else if (f === 4) {
      let a = 0, c = 0;
      for (let x = 0; x < w; x++) {
        const b = y ? out[po + x] : 0, pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        a = (raw[ro + x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255; out[o + x] = a; c = b;
      }
    } else throw new Error('bad PNG filter');
  }
  return { data: out, w, h };
}

function loadColor(app, file, fallbackRGB) {
  return new Promise((resolve) => {
    new THREE.TextureLoader().load(app.asset('assets/geo/' + file), (t) => {
      t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = app.quality.anisotropy;
      t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
      resolve(t);
    }, undefined, () => {
      const t = new THREE.DataTexture(new Uint8Array([...fallbackRGB, 255]), 1, 1); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true;
      resolve(t);
    });
  });
}

/** world-space normal map (RGB8) from a height raster. */
export function bakeNormals(r) {
  const { w, h, heights: H } = r, cell = (r.rect.x1 - r.rect.x0) / w, cellZ = (r.rect.z1 - r.rect.z0) / h;
  const out = new Uint8Array(w * h * 4);
  for (let j = 0; j < h; j++) {
    const j0 = j > 0 ? j - 1 : j, j1 = j < h - 1 ? j + 1 : j;
    for (let i = 0; i < w; i++) {
      const i0 = i > 0 ? i - 1 : i, i1 = i < w - 1 ? i + 1 : i;
      const dx = (H[j * w + i1] - H[j * w + i0]) / ((i1 - i0) * cell), dz = (H[j1 * w + i] - H[j0 * w + i]) / ((j1 - j0) * cellZ);
      const inv = 1 / Math.sqrt(dx * dx + 1 + dz * dz), o = (j * w + i) * 4;
      out[o] = (-dx * inv * 0.5 + 0.5) * 255; out[o + 1] = (inv * 0.5 + 0.5) * 255; out[o + 2] = (-dz * inv * 0.5 + 0.5) * 255; out[o + 3] = 255;
    }
  }
  const t = new THREE.DataTexture(out, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
  return t;
}

/** index + constant up-normal of an (n x n) tile grid: shared by every tile of that size (they are identical) */
const SHARED_GRID = new Map();
function sharedGrid(n) {
  let g = SHARED_GRID.get(n);
  if (g) return g;
  const idx = new (n * n > 65535 ? Uint32Array : Uint16Array)((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const nor = new Float32Array(n * n * 3);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  g = { index: new THREE.BufferAttribute(idx, 1), normal: new THREE.BufferAttribute(nor, 3) };
  SHARED_GRID.set(n, g);
  return g;
}

/**
 * r7 (g3-11): a tile that the shoreline crosses gets its own index buffer in which every quad cut by sea level is split
 * along the diagonal that does not touch the odd corner (one wet corner among three dry ones, or the reverse).  The sea
 * then cuts that corner off in one straight line; with the shared grid's fixed diagonal a shore running against it was
 * drawn as a regular saw-tooth of 8 m (32 m on the island raster) teeth.  A pure function of the heights.
 */
const SEA_CUT = 0.0;
function shoreIndex(n, pos, shared) {
  const idx = shared.array.slice();
  let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++, k += 6) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    const wa = pos[a * 3 + 1] > SEA_CUT, wb = pos[b * 3 + 1] > SEA_CUT, wc = pos[c * 3 + 1] > SEA_CUT, wd = pos[d * 3 + 1] > SEA_CUT;
    const nd = wa + wb + wc + wd;
    if (nd !== 1 && nd !== 3) continue;
    const odd = nd === 1 ? (wb || wc) : (!wb || !wc);          // the odd corner lies on the default b-c diagonal
    if (!odd) continue;
    idx[k] = a; idx[k + 1] = c; idx[k + 2] = d; idx[k + 3] = a; idx[k + 4] = d; idx[k + 5] = b;
  }
  return new THREE.BufferAttribute(idx, 1);
}

/** a tile geometry build that can be spread over frames: stepTile(job, deadline) fills rows until the deadline */
function tileJob(tile, lod, seg, skirt) {
  const n = seg + 3;   // one extra ring on each side = the skirt
  return { tile, lod, seg, skirt, n, j: 0, pos: new Float32Array(n * n * 3), uv: new Float32Array(n * n * 2), minY: Infinity, maxY: -Infinity };
}
function stepTile(app, job, deadline = Infinity) {
  const { tile, seg, skirt, n, pos, uv } = job, R = tile.region.rect, { x0, x1, z0, z1 } = tile, H = app.height;
  let minY = job.minY, maxY = job.maxY;
  while (job.j < n) {
    const j = job.j, jj = Math.min(seg, Math.max(0, j - 1)), z = z0 + (z1 - z0) * jj / seg, edgeJ = j === 0 || j === n - 1;
    let p = j * n * 3, q = j * n * 2;
    for (let i = 0; i < n; i++) {
      const ii = Math.min(seg, Math.max(0, i - 1)), x = x0 + (x1 - x0) * ii / seg;
      let y = H.at(x, z);
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (edgeJ || i === 0 || i === n - 1) y -= skirt;
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z; p += 3;
      uv[q++] = (x - R.x0) / (R.x1 - R.x0); uv[q++] = (z - R.z0) / (R.z1 - R.z0);
    }
    job.j++;
    if ((job.j & 3) === 0 && job.j < n && performance.now() > deadline) { job.minY = minY; job.maxY = maxY; return null; }   // (time decides only WHEN)
  }
  const sh = sharedGrid(n), g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', sh.normal);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(minY < SEA_CUT && maxY > SEA_CUT ? shoreIndex(n, pos, sh.index) : sh.index);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cy = (minY + maxY) / 2 - skirt / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.hypot((x1 - x0) / 2, (z1 - z0) / 2, (maxY - minY) / 2 + skirt));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY - skirt, z0), new THREE.Vector3(x1, maxY, z1));
  // the LOD choice measures distance to the tile's box from its coarsest LOD only (built at init), so that which finer LODs
  // happen to be built (prefetch, budgets) can never change the choice (stateless rule)
  if (job.lod < 0) { tile.minY = minY; tile.maxY = maxY; }
  return g;
}
function buildTileGeometry(app, tile, seg, skirt) { return stepTile(app, tileJob(tile, -1, seg, skirt)); }

/** one geometry holding several tiles of one LOD (the same vertices: drawing it is drawing those tiles), built tile by tile */
function mergeJob(list) {
  let nv = 0, ni = 0;
  for (const g of list) { nv += g.attributes.position.count; ni += g.index.count; }
  return { list, k: 0, ov: 0, oi: 0, pos: new Float32Array(nv * 3), uv: new Float32Array(nv * 2), idx: new Uint32Array(ni), box: new THREE.Box3() };
}
function stepMerge(job, deadline = Infinity) {
  const { list, pos, uv, idx } = job;
  while (job.k < list.length) {
    const g = list[job.k], c = g.attributes.position.count, I = g.index.array, ov = job.ov, oi = job.oi;
    pos.set(g.attributes.position.array, ov * 3); uv.set(g.attributes.uv.array, ov * 2);
    for (let k = 0; k < I.length; k++) idx[oi + k] = I[k] + ov;
    job.ov += c; job.oi += I.length; job.box.union(g.boundingBox); job.k++;
    if (job.k < list.length && performance.now() > deadline) return null;   // (time decides only WHEN)
  }
  const nor = new Float32Array(pos.length);
  for (let i = 1; i < nor.length; i += 3) nor[i] = 1;
  const m = new THREE.BufferGeometry();
  m.setAttribute('position', new THREE.BufferAttribute(pos, 3)); m.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); m.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  m.setIndex(new THREE.BufferAttribute(idx, 1));
  m.boundingBox = job.box; m.boundingSphere = job.box.getBoundingSphere(new THREE.Sphere());
  return m;
}

/** the world-space normal map baked on the GPU from the height raster (same formula and 8-bit rounding as bakeNormals) */
export function bakeNormalsGPU(app, r) {
  const renderer = app.renderer;
  if (!renderer || !renderer.capabilities || !renderer.capabilities.isWebGL2 || app.params.str('gpunormals') === '0') return null;
  const { w, h } = r, cell = (r.rect.x1 - r.rect.x0) / w, cellZ = (r.rect.z1 - r.rect.z0) / h;
  if (w > renderer.capabilities.maxTextureSize || h > renderer.capabilities.maxTextureSize) return null;
  const src = new THREE.DataTexture(r.heights, w, h, THREE.RedFormat, THREE.FloatType);
  src.minFilter = src.magFilter = THREE.NearestFilter; src.generateMipmaps = false; src.flipY = false; src.unpackAlignment = 4; src.needsUpdate = true;
  const rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.UnsignedByteType, format: THREE.RGBAFormat, depthBuffer: false, stencilBuffer: false,
    generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping });
  const mat = new THREE.RawShaderMaterial({
    glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
    uniforms: { uH: { value: src }, uCell: { value: new THREE.Vector2(cell, cellZ) } },
    vertexShader: /* glsl */`in vec3 position; void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */`precision highp float; precision highp sampler2D;
      uniform sampler2D uH; uniform vec2 uCell; out vec4 oColor;
      void main() {
        ivec2 s = textureSize(uH, 0), p = ivec2(gl_FragCoord.xy);
        int i0 = max(p.x - 1, 0), i1 = min(p.x + 1, s.x - 1), j0 = max(p.y - 1, 0), j1 = min(p.y + 1, s.y - 1);
        float dx = (texelFetch(uH, ivec2(i1, p.y), 0).r - texelFetch(uH, ivec2(i0, p.y), 0).r) / (float(i1 - i0) * uCell.x);
        float dz = (texelFetch(uH, ivec2(p.x, j1), 0).r - texelFetch(uH, ivec2(p.x, j0), 0).r) / (float(j1 - j0) * uCell.y);
        float inv = 1.0 / sqrt(dx * dx + 1.0 + dz * dz);
        vec3 n = floor((vec3(-dx, 1.0, -dz) * inv * 0.5 + 0.5) * 255.0);   // the CPU bake truncates into bytes
        oColor = vec4(n / 255.0, 1.0);
      }`,
  });
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
  const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false;
  const scene = new THREE.Scene(); scene.add(mesh);
  const cam = new THREE.Camera(), prev = renderer.getRenderTarget(), prevAuto = renderer.autoClear, prevShadow = renderer.shadowMap.autoUpdate;
  try {
    renderer.shadowMap.autoUpdate = false; renderer.autoClear = false;
    renderer.setRenderTarget(rt); renderer.render(scene, cam);
  } finally { renderer.setRenderTarget(prev); renderer.autoClear = prevAuto; renderer.shadowMap.autoUpdate = prevShadow; }
  src.dispose(); geo.dispose(); mat.dispose();
  rt.texture.name = 'terrain-normals'; rt.texture.userData.renderTarget = rt;   // (tools read it back to compare with the CPU bake)
  return rt.texture;
}

function makeMaterial(app, region, shared) {
  const m = new THREE.MeshStandardMaterial({
    map: region.color, normalMap: region.normal, normalMapType: THREE.ObjectSpaceNormalMap,
    roughness: 0.94, metalness: 0.0, envMapIntensity: 1.0,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOrigin = app.uniforms.uOrigin;
    Object.assign(sh.uniforms, shared);
    sh.uniforms.uIslandRect = { value: new THREE.Vector4(RECT_ISLAND.x0, RECT_ISLAND.z0, 1 / (RECT_ISLAND.x1 - RECT_ISLAND.x0), 1 / (RECT_ISLAND.z1 - RECT_ISLAND.z0)) };
    sh.uniforms.uHarborRect = { value: new THREE.Vector4(RECT_HARBOR.x0, RECT_HARBOR.z0, RECT_HARBOR.x1, RECT_HARBOR.z1) };
    sh.uniforms.uIsIsland = { value: region.name === 'island' ? 1 : 0 };
    sh.uniforms.uBuiltTex = { value: region.builtTex };
    patchTerrainShader(sh);
  };
  // r7: close-range ground detail (oil blots, tie-down rings, aggregate, grass blades) on the high / ultra tiers only
  const hq = app.quality.tier === 'high' || app.quality.tier === 'ultra';
  if (hq) m.defines = { ...(m.defines || {}), GND_HQ: '' };
  m.customProgramCacheKey = () => 'terrain-ground41' + (hq ? '-hq' : '');     // one program for both tile sets
  return m;
}

const _closest = new THREE.Vector3();
const _fr = new THREE.Frustum(), _vm = new THREE.Matrix4(), _pm = new THREE.Matrix4(), _one = new THREE.Vector3(1, 1, 1), _sph = new THREE.Sphere();
/** frustum of a camera pose in GLOBAL coordinates (the tiles' own frame), as three culls them */
function globalFrustum(pos, quat, proj) { _vm.compose(pos, quat, _one).invert(); _pm.multiplyMatrices(proj, _vm); return _fr.setFromProjectionMatrix(_pm); }

const terrain = {
  id: 'terrain',
  order: 30,
  TUNE,
  stats: { tiles: 0, triangles: 0, calls: 0, builds: 0, merges: 0, complete: true, prefetchDone: false, shadowMs: 0, shadowBakes: 0, normals: '' },

  async init(app) {
    this.app = app;
    this.group = new THREE.Group(); this.group.name = 'terrain';
    app.world.add(this.group);
    const detail = app.quality.terrainDetail;
    this.detail = detail;

    const t0 = performance.now();
    const prof = { classDecode: 0, classRead: 0, classCopy: 0 };
    // land-class rasters: kept on the CPU (getClassAt, regions.*.cls) and reduced to a filtered built-up mask for the shader
    const classTex = async (file) => {
      let data, cw = 2, ch = 2;
      try { const tp = performance.now(); const r = await decodeGrayPNG(app.asset('assets/geo/' + file)); prof.classDecode += performance.now() - tp; return r; } catch (e) { /* fall back to the canvas path */ }
      try { const d = await loadImageData(app.asset('assets/geo/' + file), prof); const tc = performance.now(); cw = d.width; ch = d.height; data = new Uint8Array(cw * ch); for (let i = 0; i < cw * ch; i++) data[i] = d.data[i * 4]; prof.classCopy += performance.now() - tc; }
      catch (e) { cw = 2; ch = 2; data = new Uint8Array([4, 4, 4, 4]); }
      return { data, w: cw, h: ch };
    };
    // 1. start every asynchronous load (image decoding runs off the main thread) ...
    const loads = Promise.all([
      loadColor(app, 'island_color.jpg', [70, 95, 60]), loadColor(app, 'harbor_color.jpg', [70, 95, 60]),
      classTex('island_class.png'), classTex('harbor_class.png'), createGround41(app),
    ]);

    // 2. ... and meanwhile do the work that needs only the height rasters: normal maps, shadow heights, tile geometry
    const isl = app.height.raster('island'), har = app.height.raster('harbor');
    // normal maps: baked on the GPU from the height raster (no CPU copy kept); the CPU bake is the fallback
    const normals = (r) => { let t = null; try { t = bakeNormalsGPU(app, r); } catch (e) { t = null; } if (t) { this.stats.normals = 'gpu'; return t; } this.stats.normals = 'cpu'; return bakeNormals(r); };
    this.regions = {
      island: { name: 'island', rect: RECT_ISLAND, normal: normals(isl), lods: ISLAND_LODS, nx: 16, nz: 12 },
      harbor: { name: 'harbor', rect: RECT_HARBOR, normal: normals(har), lods: HARBOR_LODS, nx: 8, nz: 8 },
    };
    const tA = performance.now();
    // mountain shadow map: what is shown (shadowData / shadowTex) blends the two cached bakes around the sim time (update)
    this.shadowData = new Uint8Array(SHADOW_W * SHADOW_H).fill(255);
    this.shadowTex = new THREE.DataTexture(this.shadowData, SHADOW_W, SHADOW_H, THREE.RedFormat, THREE.UnsignedByteType);
    this.shadowTex.minFilter = this.shadowTex.magFilter = THREE.LinearFilter; this.shadowTex.flipY = false; this.shadowTex.unpackAlignment = 1; this.shadowTex.needsUpdate = true;
    this._shadowH = new Float32Array(SHADOW_W * SHADOW_H);
    {
      const sx = isl.w / SHADOW_W, sz = isl.h / SHADOW_H;
      for (let j = 0; j < SHADOW_H; j++) for (let i = 0; i < SHADOW_W; i++) {
        let mx = -1e9;
        const i0 = Math.floor(i * sx), j0 = Math.floor(j * sz);
        for (let b = 0; b < sz; b += 2) for (let a = 0; a < sx; a += 2) { const v = isl.heights[Math.min(isl.h - 1, j0 + b) * isl.w + Math.min(isl.w - 1, i0 + a)]; if (v > mx) mx = v; }
        this._shadowH[j * SHADOW_W + i] = Math.max(0, mx);
      }
      // highest cell of every SB x SB block: the horizon march steps over blocks that cannot raise the horizon
      const bw = SHADOW_W / SB, bh = SHADOW_H / SB, HB = (this._shadowHB = new Float32Array(bw * bh));
      for (let j = 0; j < SHADOW_H; j++) for (let i = 0; i < SHADOW_W; i++) { const o = ((j / SB) | 0) * bw + ((i / SB) | 0); if (this._shadowH[j * SHADOW_W + i] > HB[o]) HB[o] = this._shadowH[j * SHADOW_W + i]; }
    }
    this._shCache = new Map(); this._shJobs = new Map(); this._shShown = null; this._shWant = [0, 0, 0];
    const tB = performance.now();
    this.tiles = [];
    this.blocks = [];
    this._jobs = new Map(); this._merged = new Map();
    for (const key of ['island', 'harbor']) {
      const R = this.regions[key];
      const tw = (R.rect.x1 - R.rect.x0) / R.nx, th = (R.rect.z1 - R.rect.z0) / R.nz, B = TUNE.block, nbx = Math.ceil(R.nx / B);
      for (let j = 0; j < R.nz; j++) for (let i = 0; i < R.nx; i++) {
        const t = { region: R, x0: R.rect.x0 + i * tw, x1: R.rect.x0 + (i + 1) * tw, z0: R.rect.z0 + j * th, z1: R.rect.z0 + (j + 1) * th, geo: [], lod: -1, minY: -600, maxY: 1300 };
        // island tiles wholly inside the harbor rect are never drawn
        t.skip = key === 'island' && t.x0 >= RECT_HARBOR.x0 && t.x1 <= RECT_HARBOR.x1 && t.z0 >= RECT_HARBOR.z0 && t.z1 <= RECT_HARBOR.z1;
        if (t.skip) continue;
        const coarse = R.lods.length - 1;
        t.geo[coarse] = buildTileGeometry(app, t, R.lods[coarse].seg, this._skirt(t, coarse));
        t.lod = coarse; t.id = this.tiles.length;
        // merged-block membership
        const bi = Math.floor(i / B), bj = Math.floor(j / B), bid = key + ':' + (bj * nbx + bi);
        let blk = this.blocks.find((b) => b.id === bid);
        if (!blk) { blk = { id: bid, region: R, tiles: [], meshes: [] }; this.blocks.push(blk); }
        t.block = blk; t.bit = (i % B) + B * (j % B); blk.tiles.push(t);
        this.tiles.push(t);
      }
    }
    this._want = new Int8Array(this.tiles.length); this._wantPf = new Int8Array(this.tiles.length); this._dist = new Float32Array(this.tiles.length);
    this._order = this.tiles.map((t, i) => i);
    const tC = performance.now();

    // 3. textures and the 1941 ground are ready (or we wait for them now): materials and meshes
    const [islandColor, harborColor, ic, hc, ground] = await loads;
    this.ground = ground;
    const tD = performance.now();
    const builtTex = (c) => {
      const d = new Uint8Array(c.w * c.h);
      for (let i = 0; i < d.length; i++) d[i] = c.data[i] >= 6 ? 255 : 0;
      const t = new THREE.DataTexture(d, c.w, c.h, THREE.RedFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true;
      return t;
    };
    Object.assign(this.regions.island, { color: islandColor, builtTex: builtTex(ic), cls: ic });
    Object.assign(this.regions.harbor, { color: harborColor, builtTex: builtTex(hc), cls: hc });
    const on41 = app.params.str('gnd41') !== '0';
    const shared = {
      uShadowTex: { value: this.shadowTex }, uAlbedoGain: { value: 0.86 },   /* lighting round 2: back from 0.78 (that offset the old x1.6 sky light) */ uUse41: { value: ground.zoneTex }, ...ground.uniforms,
      uGndTune: { value: new THREE.Vector4(1, 1, on41 ? 1 : 0, on41 ? 1 : 0) },      // albedo detail, normal detail, 1941 base ground, roads
      // sky-light scale, sky-light desaturation, specular environment scale.  Round 2 (lighting): the sky system now supplies the
      // cloud light and bounce the old local compensation (1.6, 0.75) stood in for, so the ground takes the same ambient as everything else.
      uGndLight: { value: new THREE.Vector4(1.0, 0.0, 0.35, 0) },
    };
    this.shared = shared;
    for (const key of ['island', 'harbor']) this.regions[key].material = makeMaterial(app, this.regions[key], shared);
    for (const t of this.tiles) {
      t.mesh = new THREE.Mesh(t.geo[t.lod], t.region.material);
      t.mesh.receiveShadow = true; t.mesh.castShadow = false; t.mesh.matrixAutoUpdate = false;
      this.group.add(t.mesh);
    }
    for (const b of this.blocks) for (let l = 0; l < b.region.lods.length; l++) {
      const m = new THREE.Mesh(undefined, b.region.material);
      m.receiveShadow = true; m.castShadow = false; m.matrixAutoUpdate = false; m.visible = false; m.name = `terrain-block:${b.id}:${l}`;
      b.meshes[l] = m; this.group.add(m);
    }
    this.stats.ground = { ...ground.stats };
    const r0 = (v) => Math.round(v), tE = performance.now();
    // main-thread work: normals, shadow, tiles, ground (see stats.ground), built masks;  waited = idle time until the images had decoded
    this.stats.initMs = { normals: r0(tA - t0), shadow: r0(tB - tA), tiles: r0(tC - tB), waited: r0(tD - tC), builtAndMaterials: r0(tE - tD),
      classDecode: r0(prof.classDecode), classRead: r0(prof.classRead), classCopy: r0(prof.classCopy), total: r0(tE - t0) };
    this._takeOver = on41 && app.params.str('gnddecals') !== '1';
  },

  /** true when the terrain paints the 1941 aprons, runways and hardstands itself (installations' draped decals are hidden) */
  get paintsAprons() { return !!this._takeOver; },

  _skirt(t, lod) { return 12 + ((t.x1 - t.x0) / t.region.lods[lod].seg) * 0.75; },

  // ---- mountain shadow: a pure function of sim time ----------------------------------------------------------------
  // Bake b holds the shadow of the sun at sim time b * TUNE.shadowBucket seen from Ford Island; the picture at time t
  // blends bakes floor(t / bucket) and the next one (TUNE.shadowBlend steps).  Bakes are cached (LRU), built in row slices
  // within the frame budget in the live loop (the previous picture stays up meanwhile) and ahead of time for the next shot.
  _shadowSun(b) {
    const s = sunPosition(b * TUNE.shadowBucket, LAT0, LON0), v = azElToVec(s.azimuth, s.elevation, new THREE.Vector3());
    return { el: s.elevation, x: v.x, y: v.y, z: v.z };
  },
  /** row-sliced CPU horizon march for bake b; returns the finished Uint8Array or null (call again) */
  _stepShadow(b, deadline = Infinity) {
    let J = this._shJobs.get(b);
    if (!J) {
      const sun = this._shadowSun(b);
      J = { b, j: 0, out: new Uint8Array(SHADOW_W * SHADOW_H), sun };
      if (!(sun.el > 0.4)) { J.out.fill(255); J.j = SHADOW_H; }
      this._shJobs.set(b, J);
    }
    const t0 = performance.now();
    const out = J.out, H = this._shadowH, HB = this._shadowHB, W = SHADOW_W, Hh = SHADOW_H, BW = W / SB;
    const cell = (RECT_ISLAND.x1 - RECT_ISLAND.x0) / W;
    const hl = Math.hypot(J.sun.x, J.sun.z) || 1e-6;
    const dx = J.sun.x / hl, dz = J.sun.z / hl, tanSun = J.sun.y / hl;
    const maxSteps = Math.min(150, Math.ceil(1300 / Math.max(tanSun, 0.01) / cell));
    const adx = Math.abs(dx) > 1e-9 ? dx : 1e-9, adz = Math.abs(dz) > 1e-9 ? dz : 1e-9, lit = tanSun - 0.0335;
    while (J.j < Hh) {
      const j = J.j;
      for (let i = 0; i < W; i++) {
        const h0 = H[j * W + i];
        let T = -1e9;
        const lim = Math.min(maxSteps, Math.ceil((1250 - h0) / Math.max(tanSun, 0.01) / cell) + 1);
        let blk = -1;
        for (let k = 1; k <= lim; k++) {
          const fx = i + dx * k, fz = j + dz * k;
          if (fx < 0 || fz < 0 || fx > W - 1 || fz > Hh - 1) break;
          const ix = fx | 0, iz = fz | 0;
          const kc = k * cell, dh = H[iz * W + ix] - h0;
          if (dh > T * kc) { T = dh / kc; if (T > tanSun + 0.04) break; }   // (= the original tk > T test, without a division per step)
          const bid = (iz >> 3) * BW + (ix >> 3);   // SB = 8
          if (bid === blk) continue;
          blk = bid;
          // entering a block: if even its highest cell, seen from here or farther, can neither raise the horizon nor matter
          // (a horizon below tanSun - 0.0335 leaves the cell fully lit, whatever its exact value), step to the block's far
          // edge.  Exact: a skipped sample could only have changed T to a value that gives the same byte.
          const hb = HB[bid] - h0;
          if ((hb > 0 ? hb : 0) > (T > lit ? T : lit) * kc) continue;
          const bx0 = (ix >> 3) << 3, bz0 = (iz >> 3) << 3;
          const kx = dx > 0 ? (bx0 + SB - i) / adx : (bx0 - i) / adx, kz = dz > 0 ? (bz0 + SB - j) / adz : (bz0 - j) / adz;
          const kexit = Math.floor(Math.min(kx, kz)) - 1;   // one step short of the edge (rounding)
          if (kexit - 1 > k) k = kexit - 1;
        }
        // lit when the sun clears the horizon by a small margin; soft penumbra of about two degrees
        const v = (tanSun - (T - 0.012)) / 0.045;
        out[j * W + i] = v <= 0 ? 0 : v >= 1 ? 255 : (v * v * (3 - 2 * v) * 255) | 0;
      }
      J.j++;
      if (J.j < Hh && performance.now() > deadline) break;   // (time decides only WHEN a bake is finished)
    }
    this.stats.shadowMs += performance.now() - t0;
    if (J.j < Hh) return null;
    this._shJobs.delete(b);
    this._shCache.set(b, out); this.stats.shadowBakes++;
    while (this._shCache.size > TUNE.shadowCache) {
      let drop = null;   // the least recently used bake that is not wanted now
      for (const k of this._shCache.keys()) if (k !== this._shWant[0] && k !== this._shWant[1] && k !== this._shWant[2]) { drop = k; break; }
      if (drop == null) break;
      this._shCache.delete(drop);
    }
    return out;
  },
  _shadowBake(b, deadline) {
    const c = this._shCache.get(b);
    if (c) { this._shCache.delete(b); this._shCache.set(b, c); return c; }   // LRU touch
    return deadline === 0 ? null : this._stepShadow(b, deadline);
  },
  /** show the mountain shadow of sim time t (sync: bake whatever is missing now; else within the deadline) */
  _updateShadow(t, deadline) {
    const B = TUNE.shadowBucket, N = TUNE.shadowBlend, b = Math.floor(t / B), q = Math.min(N, Math.max(0, Math.round((t / B - b) * N)));
    const key = b * (N + 1) + q;
    this._shWant[0] = b; this._shWant[1] = b + 1;
    if (this._shShown === key) return true;
    const A = q < N ? this._shadowBake(b, deadline) : null, Bk = q > 0 ? this._shadowBake(b + 1, A || q === N ? deadline : 0) : null;
    if ((q < N && !A) || (q > 0 && !Bk)) return false;   // still baking: the previous picture stays up (live loop only)
    const out = this.shadowData;
    if (q === 0) out.set(A); else if (q === N) out.set(Bk);
    else { const wa = N - q, h = N >> 1; for (let i = 0; i < out.length; i++) out[i] = (A[i] * wa + Bk[i] * q + h) / N | 0; }
    this.shadowTex.needsUpdate = true;
    this._shShown = key;
    return true;
  },

  /** wanted LOD of every tile for a camera position -> into W (Int8Array); distances into D when given */
  _wantLods(cam, W, D) {
    const k = 1 / Math.max(0.35, this.detail);
    for (let n = 0; n < this.tiles.length; n++) {
      const t = this.tiles[n];
      _closest.set(Math.min(t.x1, Math.max(t.x0, cam.x)), Math.min(t.maxY, Math.max(t.minY, cam.y)), Math.min(t.z1, Math.max(t.z0, cam.z)));
      const d = _closest.distanceTo(cam) * k;
      const lods = t.region.lods;
      let want = lods.length - 1;
      for (let i = 0; i < lods.length; i++) if (d < lods[i].d) { want = i; break; }
      if (t.region.name === 'harbor' && want === 0 && this.detail < 0.95) want = 1;
      W[n] = want; if (D) D[n] = d;
    }
  },
  /** build missing tile LODs listed in W, nearest first (by D), until the deadline; true when none is missing */
  _buildTiles(app, W, D, deadline) {
    const ord = this._order;
    ord.sort((a, b) => D[a] - D[b] || a - b);
    for (const n of ord) {
      const t = this.tiles[n], l = W[n];
      if (t.geo[l]) continue;
      if (performance.now() > deadline) return false;
      const key = n * 8 + l;
      let J = this._jobs.get(key);
      if (!J) { J = tileJob(t, l, t.region.lods[l].seg, this._skirt(t, l)); this._jobs.set(key, J); }
      const g = stepTile(app, J, deadline);
      if (!g) return false;
      t.geo[l] = g; this._jobs.delete(key); this.stats.builds++;
    }
    return true;
  },
  /**
   * Draw the tiles of one LOD that share a block and are in the view frustum as ONE merged mesh (cached by block, LOD and
   * tile set): the same vertices as those tiles, so the same pixels, in one draw call.  Tiles outside the frustum stay
   * separate (three culls them), so no triangle is submitted that would not have been.  Out of budget (live loop) a group
   * is simply drawn tile by tile.
   */
  _mergeBlocks(deadline, inFr) {
    let calls = 0;
    const masks = this._masks || (this._masks = new Int32Array(8)), counts = this._counts || (this._counts = new Int32Array(8));
    for (const b of this.blocks) {
      for (const m of b.meshes) m.visible = false;
      masks.fill(0); counts.fill(0);
      for (const t of b.tiles) if (inFr[t.id]) { masks[t.lod] |= 1 << t.bit; counts[t.lod]++; }
      const minL = TUNE.mergeLod[b.region.name] != null ? TUNE.mergeLod[b.region.name] : 99;
      for (let l = 0; l < b.region.lods.length; l++) {
        if (!counts[l]) continue;
        if (l < minL || counts[l] < 2) { calls += counts[l]; continue; }
        const g = this._mergedFor(b, l, masks[l], (t) => inFr[t.id] && t.lod === l, (t) => t.geo[l], deadline);
        if (!g) { calls += counts[l]; continue; }
        const m = b.meshes[l]; m.geometry = g; m.visible = true; calls++;
        for (const t of b.tiles) if (inFr[t.id] && t.lod === l) t.mesh.visible = false;
      }
    }
    return calls;
  },
  /** the cached merged geometry of block b, LOD l, tile set mask (built now if the deadline allows; LRU) */
  _mergedFor(b, l, mask, pick, geoOf, deadline) {
    const key = b.id + '|' + l + '|' + mask;
    let g = this._merged.get(key);
    if (g) { this._merged.delete(key); this._merged.set(key, g); return g; }
    if (performance.now() > deadline) return null;
    const jobs = this._mjobs || (this._mjobs = new Map());
    let J = jobs.get(key);
    if (!J) {
      const list = []; for (const t of b.tiles) if (pick(t)) { const tg = geoOf(t); if (!tg) return null; list.push(tg); }
      J = mergeJob(list); jobs.set(key, J);
      while (jobs.size > 8) jobs.delete(jobs.keys().next().value);   // abandoned merges (the view moved on)
    }
    g = stepMerge(J, deadline);
    if (!g) return null;
    jobs.delete(key);
    this._merged.set(key, g); this.stats.merges++;
    while (this._merged.size > TUNE.mergeCache) { const k0 = this._merged.keys().next().value; const g0 = this._merged.get(k0); this._merged.delete(k0); if (g0 !== g) g0.dispose(); }
    return g;
  },
  /** in-frustum flags of every tile for a camera pose (spheres of the LOD each tile draws or, with W, wants) */
  _frustumFlags(out, pos, quat, proj, W) {
    globalFrustum(pos, quat, proj);
    for (let n = 0; n < this.tiles.length; n++) {
      const t = this.tiles[n], g = W ? t.geo[W[n]] : t.geo[t.lod];
      out[n] = g && _fr.intersectsSphere(g.boundingSphere) ? 1 : 0;
    }
    return out;
  },

  /** merged blocks a future view will want (W = its wanted LODs, inFr its frustum flags), built ahead when all their tiles are */
  _prefetchMerges(W, inFr, deadline) {
    const masks = this._pmasks || (this._pmasks = new Int32Array(8)), counts = this._pcounts || (this._pcounts = new Int32Array(8));
    for (const b of this.blocks) {
      masks.fill(0); counts.fill(0);
      for (const t of b.tiles) if (inFr[t.id]) { const l = W[t.id]; if (!t.geo[l]) return false; masks[l] |= 1 << t.bit; counts[l]++; }
      const minL = TUNE.mergeLod[b.region.name] != null ? TUNE.mergeLod[b.region.name] : 99;
      for (let l = minL; l < b.region.lods.length; l++) {
        if (counts[l] < 2) continue;
        if (!this._mergedFor(b, l, masks[l], (t) => inFr[t.id] && W[t.id] === l, (t) => t.geo[l], deadline)) return false;
      }
    }
    return true;
  },

  update(app) {
    const cam = app.camera.position;
    if (!this.tiles) return;
    const far = Math.hypot(cam.x, cam.z) > 160000 || !app.worldVisible;
    this.group.visible = !far;
    if (far) return;
    const now = performance.now(), manual = app.manual != null ? app.manual : app.params.bool('manual');
    const sync = manual || app.time.frame < 4, cut = app.time.jumped;
    // live loop: one frame budget of building (tool-stepped frames build everything the frame needs, then prefetch a little)
    const deadline = sync ? Infinity : now + (cut ? TUNE.cutMs : TUNE.frameMs);

    // the terrain paints aprons, runways and strips itself (mask atlas): the installations system's draped decals are not drawn
    if (this._takeOver) { const ins = app.getSystem('installations'); if (ins && ins.sites) for (const st of ins.sites.values()) if (st.decal && st.decal.visible) st.decal.visible = false; }

    // 1. tiles of this view (nearest first); a tile whose LOD is not built yet draws the next coarser one that is
    const W = this._want, D = this._dist;
    this._wantLods(cam, W, D);
    const complete = this._buildTiles(app, W, D, deadline);
    let tris = 0;
    for (let n = 0; n < this.tiles.length; n++) {
      const t = this.tiles[n], lods = t.region.lods;
      let want = W[n];
      while (want < lods.length - 1 && !t.geo[want]) want++;
      if (want !== t.lod) { t.mesh.geometry = t.geo[want]; t.lod = want; }
      t.mesh.visible = true;
      tris += t.geo[want].index.count / 3;
    }
    // 2. mountain shadow for this sim time, and (live, past the middle of a bake's minute) the bake after the next one
    this._updateShadow(app.time.sim, sync ? Infinity : deadline);
    if (!sync && !cut) { const u = app.time.sim / TUNE.shadowBucket, b = Math.floor(u); if (u - b > 0.5 && performance.now() < deadline) this._shadowBake(b + 2, deadline); }
    // 3. tiles of one LOD in one block and in view as merged meshes
    const camO = app.camera;
    const inFr = this._frustumFlags(this._inFr || (this._inFr = new Uint8Array(this.tiles.length)), camO.position, camO.quaternion, camO.projectionMatrix, null);
    const calls = this._mergeBlocks(sync ? Infinity : deadline, inFr);
    // 4. prefetch: the next documentary shot's tiles and sun, in what is left of the frame (a little per tool-stepped frame)
    const pf = app.prefetch;
    if (pf && pf.active && !cut) {
      const pd = sync ? performance.now() + TUNE.prefetchMs : deadline;
      if (complete && performance.now() < pd) {
        this._wantLods(pf.camPos, this._wantPf, this._pfDist || (this._pfDist = new Float32Array(this.tiles.length)));
        let done = this._buildTiles(app, this._wantPf, this._pfDist, pd);
        if (done && pf.quat) {
          const cam = app.camera, P = this._pfProj || (this._pfProj = new THREE.Matrix4());
          if (this._pfProjKey !== pf.seq + '|' + cam.aspect) {   // the next shot's projection (fov from the prefetch, aspect / near / far of the camera)
            this._pfProjKey = pf.seq + '|' + cam.aspect;
            const top = cam.near * Math.tan((pf.fov * Math.PI) / 360), h = 2 * top, w = cam.aspect * h;
            P.makePerspective(-w / 2, w / 2, top, top - h, cam.near, cam.far);
          }
          const fl = this._frustumFlags(this._inFrPf || (this._inFrPf = new Uint8Array(this.tiles.length)), pf.camPos, pf.quat, P, this._wantPf);
          done = this._prefetchMerges(this._wantPf, fl, pd);
        }
        this.stats.prefetchDone = done;
      }
      if (performance.now() < pd) {
        const B = TUNE.shadowBucket, b = Math.floor(pf.t / B);
        this._shWant[2] = b;
        if (this._shadowBake(b, pd)) this._shadowBake(b + 1, pd);
      }
    }
    this.stats.tiles = this.tiles.length; this.stats.triangles = tris; this.stats.calls = calls; this.stats.complete = complete;
  },

  /** land class at a world position (0 deep water .. 7 pavement; see terrain_meta.json). */
  getClassAt(x, z) {
    const pick = (R) => { const c = R.cls, i = Math.floor((x - R.rect.x0) / (R.rect.x1 - R.rect.x0) * c.w), j = Math.floor((z - R.rect.z0) / (R.rect.z1 - R.rect.z0) * c.h); return (i < 0 || j < 0 || i >= c.w || j >= c.h) ? -1 : c.data[j * c.w + i]; };
    if (!this.regions) return 4;
    const h = pick(this.regions.harbor);
    if (h >= 0) return h;
    const s = pick(this.regions.island);
    return s >= 0 ? s : 0;
  },
  getColorTexture(name) { return this.regions?.[name]?.color || null; },
  /** painted 1941 surface at a world position: 'concrete' | 'asphalt' | 'unpaved' | 'road' | 'rail' | null (natural ground) */
  surfaceAt(x, z) { return this.ground ? this.ground.layout.surfaceAt(x, z) : null; },
  /** cross-country roads and the railway: [{ id, name, kind, width, basis, pts: [[x, z]..] }] */
  get roads() { return this.ground ? this.ground.layout.roads : []; },
  /** 0 (in mountain shadow) .. 1 (sunlit) for the current sun. */
  sunShadowAt(x, z) {
    const i = Math.floor((x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * SHADOW_W), j = Math.floor((z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * SHADOW_H);
    return (i < 0 || j < 0 || i >= SHADOW_W || j >= SHADOW_H) ? 1 : this.shadowData[j * SHADOW_W + i] / 255;
  },
};

export default terrain;
