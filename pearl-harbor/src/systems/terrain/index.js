// terrain - Oahu from the baked rasters (USGS 3DEP elevation + Sentinel-2 colour).
//
// Geometry: two tile sets with distance LODs and skirts.  The ISLAND set (32 m raster) covers RECT_ISLAND;
// the HARBOR set (8 m raster) covers RECT_HARBOR and replaces the island tiles there.  Heights come from
// app.height.at(), so the mesh agrees with what every other system uses for placement.  The sea floor is
// drawn too: reefs and shallows show through the ocean system's transparent shallow water.
// Shading: MeshStandardMaterial (sun shadow map, environment, log depth, global fog for free) with a baked
// world-space normal map, satellite albedo, the near-field ground and 1941 surfaces of groundshader.js, and a
// CPU-baked mountain shadow map for the low morning sun (re-baked when the sun has moved).
// The terrain paints aprons / runways itself and hides the installations system's draped decals (see README).
//
// API: getClassAt(x, z) -> land class 0..7 (see assets/geo/terrain_meta.json), getColorTexture(name),
//      sunShadowAt(x, z) -> 0..1, surfaceAt(x, z), roads, ground (the 1941 ground plan + its textures), stats.
// The near-field ground, the 1941 base surfaces and the roads are in ground41.js / layout41.js / groundshader.js.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR } from '../../core/geo.js';
import { createGround41 } from './ground41.js';
import { patchTerrainShader } from './groundshader.js';

const ISLAND_LODS = [{ seg: 160, d: 5200 }, { seg: 80, d: 12500 }, { seg: 40, d: 30000 }, { seg: 20, d: Infinity }];
const HARBOR_LODS = [{ seg: 256, d: 950 }, { seg: 128, d: 3400 }, { seg: 64, d: 8500 }, { seg: 32, d: Infinity }];
const SHADOW_W = 640, SHADOW_H = 512;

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
function bakeNormals(r) {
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

function buildTileGeometry(app, tile, seg, skirt) {
  const R = tile.region.rect, n = seg + 3; // one extra ring on each side = the skirt
  const pos = new Float32Array(n * n * 3), uv = new Float32Array(n * n * 2), nor = new Float32Array(n * n * 3);
  const { x0, x1, z0, z1 } = tile;
  let minY = Infinity, maxY = -Infinity, p = 0, q = 0;
  for (let j = 0; j < n; j++) {
    const jj = Math.min(seg, Math.max(0, j - 1)), z = z0 + (z1 - z0) * jj / seg;
    for (let i = 0; i < n; i++) {
      const ii = Math.min(seg, Math.max(0, i - 1)), x = x0 + (x1 - x0) * ii / seg;
      let y = app.height.at(x, z);
      if (y < minY) minY = y; if (y > maxY) maxY = y;
      if (i === 0 || j === 0 || i === n - 1 || j === n - 1) y -= skirt;
      pos[p] = x; pos[p + 1] = y; pos[p + 2] = z; nor[p + 1] = 1; p += 3;
      uv[q++] = (x - R.x0) / (R.x1 - R.x0); uv[q++] = (z - R.z0) / (R.z1 - R.z0);
    }
  }
  const idx = new (n * n > 65535 ? Uint32Array : Uint16Array)((n - 1) * (n - 1) * 6);
  let k = 0;
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
    const a = j * n + i, b = a + 1, c = a + n, d = c + 1;
    idx[k++] = a; idx[k++] = c; idx[k++] = b; idx[k++] = b; idx[k++] = c; idx[k++] = d;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, cy = (minY + maxY) / 2 - skirt / 2;
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(cx, cy, cz), Math.hypot((x1 - x0) / 2, (z1 - z0) / 2, (maxY - minY) / 2 + skirt));
  g.boundingBox = new THREE.Box3(new THREE.Vector3(x0, minY - skirt, z0), new THREE.Vector3(x1, maxY, z1));
  tile.minY = minY; tile.maxY = maxY;
  return g;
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
  m.customProgramCacheKey = () => 'terrain-ground41';     // one program for both tile sets
  return m;
}

const _closest = new THREE.Vector3();

const terrain = {
  id: 'terrain',
  order: 30,
  stats: { tiles: 0, triangles: 0, builds: 0, shadowMs: 0 },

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
    this.regions = {
      island: { name: 'island', rect: RECT_ISLAND, normal: bakeNormals(isl), lods: ISLAND_LODS, nx: 16, nz: 12 },
      harbor: { name: 'harbor', rect: RECT_HARBOR, normal: bakeNormals(har), lods: HARBOR_LODS, nx: 8, nz: 8 },
    };
    const tA = performance.now();
    // mountain shadow map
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
    }
    this._shadowSun = new THREE.Vector3(0, -1, 0);
    this._bakeShadow(app.env);
    const tB = performance.now();
    this.tiles = [];
    for (const key of ['island', 'harbor']) {
      const R = this.regions[key];
      const tw = (R.rect.x1 - R.rect.x0) / R.nx, th = (R.rect.z1 - R.rect.z0) / R.nz;
      for (let j = 0; j < R.nz; j++) for (let i = 0; i < R.nx; i++) {
        const t = { region: R, x0: R.rect.x0 + i * tw, x1: R.rect.x0 + (i + 1) * tw, z0: R.rect.z0 + j * th, z1: R.rect.z0 + (j + 1) * th, geo: [], lod: -1, minY: -600, maxY: 1300 };
        // island tiles wholly inside the harbor rect are never drawn
        t.skip = key === 'island' && t.x0 >= RECT_HARBOR.x0 && t.x1 <= RECT_HARBOR.x1 && t.z0 >= RECT_HARBOR.z0 && t.z1 <= RECT_HARBOR.z1;
        if (t.skip) continue;
        const coarse = R.lods.length - 1;
        t.geo[coarse] = buildTileGeometry(app, t, R.lods[coarse].seg, this._skirt(t, coarse));
        t.lod = coarse;
        this.tiles.push(t);
      }
    }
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
    this.stats.ground = { ...ground.stats };
    const r0 = (v) => Math.round(v), tE = performance.now();
    // main-thread work: normals, shadow, tiles, ground (see stats.ground), built masks;  waited = idle time until the images had decoded
    this.stats.initMs = { normals: r0(tA - t0), shadow: r0(tB - tA), tiles: r0(tC - tB), waited: r0(tD - tC), builtAndMaterials: r0(tE - tD),
      classDecode: r0(prof.classDecode), classRead: r0(prof.classRead), classCopy: r0(prof.classCopy), total: r0(tE - t0) };
    this._takeOver = on41 && app.params.str('gnddecals') !== '1';
  },

  _skirt(t, lod) { return 12 + ((t.x1 - t.x0) / t.region.lods[lod].seg) * 0.75; },

  /** CPU horizon march: which cells does the sun reach?  ~50 ms; called when the sun has moved. */
  _bakeShadow(env) {
    const t0 = performance.now();
    const out = this.shadowData, H = this._shadowH, W = SHADOW_W, Hh = SHADOW_H;
    const el = env.sunElevation;
    if (!(el > 0.4)) { out.fill(255); this.shadowTex.needsUpdate = true; this._shadowSun.copy(env.sunDir); return; }
    const cell = (RECT_ISLAND.x1 - RECT_ISLAND.x0) / W;
    const hl = Math.hypot(env.sunDir.x, env.sunDir.z) || 1e-6;
    const dx = env.sunDir.x / hl, dz = env.sunDir.z / hl, tanSun = env.sunDir.y / hl;
    const maxSteps = Math.min(150, Math.ceil(1300 / Math.max(tanSun, 0.01) / cell));
    for (let j = 0; j < Hh; j++) {
      for (let i = 0; i < W; i++) {
        const h0 = H[j * W + i];
        let T = -1e9;
        const lim = Math.min(maxSteps, Math.ceil((1250 - h0) / Math.max(tanSun, 0.01) / cell) + 1);
        for (let k = 1; k <= lim; k++) {
          const fx = i + dx * k, fz = j + dz * k;
          if (fx < 0 || fz < 0 || fx > W - 1 || fz > Hh - 1) break;
          const hx = H[(fz | 0) * W + (fx | 0)];
          const tk = (hx - h0) / (k * cell);
          if (tk > T) { T = tk; if (T > tanSun + 0.04) break; }
        }
        // lit when the sun clears the horizon by a small margin; soft penumbra of about two degrees
        const v = (tanSun - (T - 0.012)) / 0.045;
        out[j * W + i] = v <= 0 ? 0 : v >= 1 ? 255 : (v * v * (3 - 2 * v) * 255) | 0;
      }
    }
    this.shadowTex.needsUpdate = true;
    this._shadowSun.copy(env.sunDir);
    this.stats.shadowMs = performance.now() - t0;
  },

  update(app) {
    const cam = app.camera.position;
    if (!this.tiles) return;
    const far = Math.hypot(cam.x, cam.z) > 160000 || !app.worldVisible;
    this.group.visible = !far;
    if (far) return;

    if (this._shadowSun.angleTo(app.env.sunDir) > 0.011 || (app.env.sunElevation <= 0.4) !== (this._shadowSun.y <= Math.sin(0.4 * Math.PI / 180))) this._bakeShadow(app.env);

    // the terrain paints aprons, runways and strips itself (mask atlas): the installations system's draped decals are not drawn
    if (this._takeOver) { const ins = app.getSystem('installations'); if (ins && ins.sites) for (const st of ins.sites.values()) if (st.decal && st.decal.visible) st.decal.visible = false; }

    let builds = 0, tris = 0, drawn = 0;
    const maxBuilds = app.time.jumped || app.time.frame < 4 || app.params.bool('manual') ? 64 : 2;
    const k = 1 / Math.max(0.35, this.detail);
    for (const t of this.tiles) {
      _closest.set(Math.min(t.x1, Math.max(t.x0, cam.x)), Math.min(t.maxY, Math.max(t.minY, cam.y)), Math.min(t.z1, Math.max(t.z0, cam.z)));
      const d = _closest.distanceTo(cam) * k;
      const lods = t.region.lods;
      let want = lods.length - 1;
      for (let i = 0; i < lods.length; i++) if (d < lods[i].d) { want = i; break; }
      if (t.region.name === 'harbor' && want === 0 && this.detail < 0.95) want = 1;
      if (!t.geo[want]) {
        if (builds < maxBuilds) { t.geo[want] = buildTileGeometry(app, t, lods[want].seg, this._skirt(t, want)); builds++; this.stats.builds++; }
        else { let alt = want; while (alt < lods.length && !t.geo[alt]) alt++; want = alt; }
      }
      if (want !== t.lod) { t.mesh.geometry = t.geo[want]; t.lod = want; }
      tris += t.geo[want].index.count / 3; drawn++;
    }
    this.stats.tiles = drawn; this.stats.triangles = tris;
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
