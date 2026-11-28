// terrain - Oahu from the baked rasters (USGS 3DEP elevation + Sentinel-2 colour).
//
// Geometry: two tile sets with distance LODs and skirts.  The ISLAND set (32 m raster) covers RECT_ISLAND;
// the HARBOR set (8 m raster) covers RECT_HARBOR and replaces the island tiles there.  Heights come from
// app.height.at(), so the mesh agrees with what every other system uses for placement.  The sea floor is
// drawn too: reefs and shallows show through the ocean system's transparent shallow water.
// Shading: MeshStandardMaterial (sun shadow map, environment, log depth, global fog for free) with a baked
// world-space normal map, satellite albedo plus procedural close-range detail, and a CPU-baked mountain
// shadow map for the low morning sun (re-baked when the sun has moved).
//
// API: getClassAt(x, z) -> land class 0..7 (see assets/geo/terrain_meta.json), getColorTexture(name),
//      sunShadowAt(x, z) -> 0..1, stats.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR } from '../../core/geo.js';
import { GLSL_NOISE } from '../../core/noise.js';

const ISLAND_LODS = [{ seg: 160, d: 5200 }, { seg: 80, d: 12500 }, { seg: 40, d: 30000 }, { seg: 20, d: Infinity }];
const HARBOR_LODS = [{ seg: 256, d: 950 }, { seg: 128, d: 3400 }, { seg: 64, d: 8500 }, { seg: 32, d: Infinity }];
const SHADOW_W = 640, SHADOW_H = 512;

async function loadImageData(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(bmp.width, bmp.height) : Object.assign(document.createElement('canvas'), { width: bmp.width, height: bmp.height });
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(bmp, 0, 0);
  const d = ctx.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close?.();
  return d;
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
    roughness: 0.94, metalness: 0.0, envMapIntensity: 0.35,
  });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOrigin = app.uniforms.uOrigin;
    sh.uniforms.uShadowTex = shared.uShadowTex;
    sh.uniforms.uClassTex = { value: region.classTex };
    sh.uniforms.uIslandRect = { value: new THREE.Vector4(RECT_ISLAND.x0, RECT_ISLAND.z0, 1 / (RECT_ISLAND.x1 - RECT_ISLAND.x0), 1 / (RECT_ISLAND.z1 - RECT_ISLAND.z0)) };
    sh.uniforms.uHarborRect = { value: new THREE.Vector4(RECT_HARBOR.x0, RECT_HARBOR.z0, RECT_HARBOR.x1, RECT_HARBOR.z1) };
    sh.uniforms.uIsIsland = { value: region.name === 'island' ? 1 : 0 };
    sh.uniforms.uAlbedoGain = shared.uAlbedoGain;
    sh.uniforms.uUse41 = shared.uUse41;
    sh.uniforms.uBuiltTex = { value: region.builtTex };
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vTerrW;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTerrW = (modelMatrix * vec4(position, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vTerrW;
        uniform vec3 uOrigin; uniform sampler2D uShadowTex; uniform sampler2D uClassTex;
        uniform vec4 uIslandRect; uniform vec4 uHarborRect; uniform float uIsIsland; uniform float uAlbedoGain;
        uniform sampler2D uUse41; uniform sampler2D uBuiltTex;
        ${GLSL_NOISE}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        vec3 terrG = vTerrW + uOrigin;
        if (uIsIsland > 0.5 && terrG.x > uHarborRect.x && terrG.x < uHarborRect.z && terrG.z > uHarborRect.y && terrG.z < uHarborRect.w) discard;
        float terrDist = length(vTerrW - cameraPosition);
        float terrCls = texture2D(uClassTex, vMapUv).r * 255.0;
        float terrLand = step(1.5, terrCls);
        float terrNear = 1.0 - smoothstep(250.0, 2600.0, terrDist);
        float terrMid = 1.0 - smoothstep(2000.0, 12000.0, terrDist);
        float terrMicro = phNoise2(terrG.xz * 0.31) * 0.55 + phNoise2(terrG.xz * 1.9) * 0.45;
        float terrMeso = phFbm2(terrG.xz * 0.021);
        float terrVeg = step(2.5, terrCls) * step(terrCls, 4.5);          // forest + grass: clumpy canopy
        float terrPave = step(6.5, terrCls);
        diffuseColor.rgb *= uAlbedoGain;
        // ---- 1941 repaint: modern built-up land outside the 1941 towns and bases becomes plantation / scrub ----
        vec2 terrIuv = (terrG.xz - uIslandRect.xy) * uIslandRect.zw;
        vec4 use41 = texture2D(uUse41, terrIuv);
        float terrBuilt = smoothstep(0.22, 0.72, texture2D(uBuiltTex, vMapUv).r);
        float terrRepaint = terrBuilt * (1.0 - use41.r);
        {
          vec2 pq = mat2(0.94, 0.342, -0.342, 0.94) * terrG.xz + phNoise2(terrG.xz / 1300.0) * 260.0;
          vec2 pc = pq / vec2(330.0, 250.0);
          float tone = phHash12(floor(pc));
          vec2 pf = fract(pc);
          float edge = min(min(pf.x, 1.0 - pf.x) * 330.0, min(pf.y, 1.0 - pf.y) * 250.0);
          float road = 1.0 - smoothstep(2.5, 6.5, edge);
          float grain = phNoise2(terrG.xz * 0.09) * 0.5 + terrMicro * 0.5;
          vec3 cane = mix(vec3(0.115, 0.185, 0.055), vec3(0.215, 0.27, 0.085), tone) * (0.82 + 0.36 * grain);
          vec3 soil = vec3(0.235, 0.105, 0.06);
          float rows = 0.5 + 0.5 * sin(pq.x * 4.8);
          float rowsNear = 1.0 - smoothstep(60.0, 420.0, terrDist);
          vec3 pine = mix(soil, vec3(0.13, 0.19, 0.115), mix(0.6, smoothstep(0.25, 0.75, rows), rowsNear)) * (0.85 + 0.3 * tone);
          vec3 scrub = mix(vec3(0.11, 0.15, 0.06), vec3(0.2, 0.2, 0.095), phFbm2(terrG.xz * 0.011)) * (0.85 + 0.3 * grain);
          vec3 field = mix(mix(scrub, cane, use41.g), pine, use41.b);
          field = mix(field, soil * 1.15, road * max(use41.g, use41.b) * 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, field, terrRepaint);
          // inside the 1941 towns and bases: keep the imagery but calm modern white roofs and asphalt
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(lum) * vec3(1.03, 0.99, 0.9) * (0.75 + 0.2 * terrMicro), terrBuilt * use41.r * 0.35);
        }
        float terrClose = 1.0 - smoothstep(40.0, 450.0, terrDist);
        float terrFine = phNoise2(terrG.xz * 3.7) * 0.6 + phNoise2(terrG.xz * 13.0) * 0.4;
        diffuseColor.rgb *= mix(1.0, 0.78 + 0.44 * terrFine, terrClose * terrLand * 0.6);
        diffuseColor.rgb *= mix(1.0, 0.80 + 0.40 * terrMicro, terrNear * terrLand * mix(0.45, 0.8, terrVeg));
        diffuseColor.rgb *= mix(1.0, 0.86 + 0.28 * terrMeso, terrMid * terrLand * 0.7);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2))) * vec3(1.02, 1.0, 0.95), terrPave * use41.r * 0.35);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.78, terrPave);`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        {
          vec2 suv = (terrG.xz - uIslandRect.xy) * uIslandRect.zw;
          float terrSh = texture2D(uShadowTex, suv).r;
          reflectedLight.directDiffuse *= terrSh; reflectedLight.directSpecular *= terrSh;
        }`);
  };
  m.customProgramCacheKey = () => 'terrain-' + region.name;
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

    const [islandColor, harborColor] = await Promise.all([
      loadColor(app, 'island_color.jpg', [70, 95, 60]), loadColor(app, 'harbor_color.jpg', [70, 95, 60]),
    ]);
    const classTex = async (file, w, h) => {
      let data, cw = w, ch = h;
      try { const d = await loadImageData(app.asset('assets/geo/' + file)); cw = d.width; ch = d.height; data = new Uint8Array(cw * ch); for (let i = 0; i < cw * ch; i++) data[i] = d.data[i * 4]; }
      catch (e) { cw = 2; ch = 2; data = new Uint8Array([4, 4, 4, 4]); }
      const t = new THREE.DataTexture(data, cw, ch, THREE.RedFormat, THREE.UnsignedByteType);
      t.minFilter = t.magFilter = THREE.NearestFilter; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true;
      return { tex: t, data, w: cw, h: ch };
    };
    const [ic, hc] = await Promise.all([classTex('island_class.png'), classTex('harbor_class.png')]);
    const builtTex = (c) => {
      const d = new Uint8Array(c.w * c.h);
      for (let i = 0; i < d.length; i++) d[i] = c.data[i] >= 6 ? 255 : 0;
      const t = new THREE.DataTexture(d, c.w, c.h, THREE.RedFormat, THREE.UnsignedByteType);
      t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.flipY = false; t.unpackAlignment = 1; t.needsUpdate = true;
      return t;
    };
    const use41 = await this._landUse1941(app);

    const isl = app.height.raster('island'), har = app.height.raster('harbor');
    this.regions = {
      island: { name: 'island', rect: RECT_ISLAND, color: islandColor, normal: bakeNormals(isl), classTex: ic.tex, builtTex: builtTex(ic), cls: ic, lods: ISLAND_LODS, nx: 16, nz: 12 },
      harbor: { name: 'harbor', rect: RECT_HARBOR, color: harborColor, normal: bakeNormals(har), classTex: hc.tex, builtTex: builtTex(hc), cls: hc, lods: HARBOR_LODS, nx: 8, nz: 8 },
    };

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

    const shared = { uShadowTex: { value: this.shadowTex }, uAlbedoGain: { value: 0.86 }, uUse41: { value: use41 } };
    this.shared = shared;
    this.tiles = [];
    for (const key of ['island', 'harbor']) {
      const R = this.regions[key];
      R.material = makeMaterial(app, R, shared);
      const tw = (R.rect.x1 - R.rect.x0) / R.nx, th = (R.rect.z1 - R.rect.z0) / R.nz;
      for (let j = 0; j < R.nz; j++) for (let i = 0; i < R.nx; i++) {
        const t = { region: R, x0: R.rect.x0 + i * tw, x1: R.rect.x0 + (i + 1) * tw, z0: R.rect.z0 + j * th, z1: R.rect.z0 + (j + 1) * th, geo: [], lod: -1, minY: -600, maxY: 1300 };
        // island tiles wholly inside the harbor rect are never drawn
        t.skip = key === 'island' && t.x0 >= RECT_HARBOR.x0 && t.x1 <= RECT_HARBOR.x1 && t.z0 >= RECT_HARBOR.z0 && t.z1 <= RECT_HARBOR.z1;
        if (t.skip) continue;
        const coarse = R.lods.length - 1;
        t.geo[coarse] = buildTileGeometry(app, t, R.lods[coarse].seg, this._skirt(t, coarse));
        t.mesh = new THREE.Mesh(t.geo[coarse], R.material);
        t.mesh.receiveShadow = true; t.mesh.castShadow = false; t.mesh.matrixAutoUpdate = false;
        t.lod = coarse;
        this.group.add(t.mesh);
        this.tiles.push(t);
      }
    }
    this._bakeShadow(app.env);
  },

  /**
   * 1941 land-use mask over RECT_ISLAND from research/geography.json polygons:
   * R = built-up in 1941 (Honolulu, the bases) - keep the imagery;  G = sugar cane;  B = pineapple.
   * The base imagery is modern; the shader repaints modern built-up land that is not R.
   */
  async _landUse1941(app) {
    const W = 1024, H = 820;
    const c = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : Object.assign(document.createElement('canvas'), { width: W, height: H });
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';
    try {
      const geoData = await app.loadJSON('research/geography.json');
      const colour = { urban_1941: '#ff0000', military: '#ff0000', sugar_cane: '#00ff00', pineapple: '#0000ff' };
      ctx.filter = 'blur(2.5px)';
      for (const a of geoData.areas || []) {
        const col = colour[a.kind];
        if (!col || !a.polygon || a.polygon.length < 3) continue;
        ctx.fillStyle = col; ctx.beginPath();
        a.polygon.forEach(([lat, lon], i) => {
          const w = app.geo.toWorld(lat, lon);
          const px = (w.x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * W, py = (w.z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * H;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        });
        ctx.closePath(); ctx.fill();
      }
      // towns and bases of 1941 that the research lists as point landmarks: keep a disc of imagery around each
      for (const l of geoData.landmarks || []) {
        const r = l.kind === 'town' ? 900 : (l.kind === 'barracks' || l.kind === 'fort' || l.kind === 'mill') ? 450 : 0;
        if (!r || l.lat == null) continue;
        const w = app.geo.toWorld(l.lat, l.lon);
        ctx.fillStyle = '#ff0000'; ctx.beginPath();
        ctx.arc((w.x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * W, (w.z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * H, r / 80, 0, Math.PI * 2); ctx.fill();
      }
      // things the research lists as not existing in 1941 (airport terminals, freeways, stadium...): never keep
      ctx.globalCompositeOperation = 'multiply'; ctx.filter = 'blur(1.5px)';
      for (const n of geoData.notIn1941 || []) {
        if (!n.polygon || n.polygon.length < 3) continue;
        ctx.fillStyle = '#00ffff'; ctx.beginPath();
        n.polygon.forEach(([lat, lon], i) => {
          const w = app.geo.toWorld(lat, lon);
          const px = (w.x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * W, py = (w.z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * H;
          if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
        });
        ctx.closePath(); ctx.fill();
      }
      ctx.globalCompositeOperation = 'lighter'; ctx.filter = 'blur(2.5px)';
    } catch (e) { console.warn('[terrain] research/geography.json not available - no 1941 repaint mask', e.message); }
    const t = new THREE.CanvasTexture(c);
    t.flipY = false; t.colorSpace = THREE.NoColorSpace; t.minFilter = THREE.LinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
    t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.needsUpdate = true;
    return t;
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
  /** 0 (in mountain shadow) .. 1 (sunlit) for the current sun. */
  sunShadowAt(x, z) {
    const i = Math.floor((x - RECT_ISLAND.x0) / (RECT_ISLAND.x1 - RECT_ISLAND.x0) * SHADOW_W), j = Math.floor((z - RECT_ISLAND.z0) / (RECT_ISLAND.z1 - RECT_ISLAND.z0) * SHADOW_H);
    return (i < 0 || j < 0 || i >= SHADOW_W || j >= SHADOW_H) ? 1 : this.shadowData[j * SHADOW_W + i] / 255;
  },
};

export default terrain;
