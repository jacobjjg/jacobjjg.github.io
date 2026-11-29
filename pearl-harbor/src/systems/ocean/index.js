// Ocean system: the sea surface everywhere - open Pacific swell at the launch point, the reef-fringed
// coast of Oahu, the calm oily water of Pearl Harbor.  See README.md for the public API.
//
// One draw call: a camera-following geometry clipmap (clipmap.js) displaced by a deterministic Gerstner
// field (waves.js) whose amplitude follows a baked shelter map (seastate.js), shaded with analytic
// Gerstner normals + four cascades of a looping FFT detail texture (detail.js), Cox-Munk sun glitter,
// depth-dependent body colour / transparency, foam and an oil-patch hook (shaders.js).
//
// Dry rectangles (graving docks): ocean.setDryRects([{ id, x, z, axisDeg, length, width, floorY, water: [[simSeconds, y], ..] }])
// shuts the sea out of up to 4 oriented rectangles while the water level inside is below -0.3 m (the fragment shader
// discards there: uniforms only, tested per fragment only within the bounding circle of the rectangles) and draws a flat
// water surface at the level inside once it is above the floor (one small mesh per rectangle, visible only then).
// ocean.dryLevelAt(x, z, t) -> level | null.  The ships system supplies Dry Dock No. 1 and its flooding schedule.
import * as THREE from 'three';
import { RECT_ISLAND, RECT_HARBOR, DEG, vecToHeading } from '../../core/geo.js';
import { cloudShadow } from '../../core/atmosphere.js';
import { SEA, WAVES, N_SWELL, CASCADES, DETAIL, OPTICS, LOD, MAX_OIL, MAX_DRY, G } from './config.js';
import { WaveField, seaVector } from './waves.js';
import { SeaState, RECT_REGION } from './seastate.js';
import { buildDetailTexture, buildFoamTexture } from './detail.js';
import { buildClipmapGeometry, ClipmapLod } from './clipmap.js';
import { GLSL_OCEAN_DISPLACE, GLSL_OCEAN_SKY_FALLBACK, oceanVertex, oceanFragment } from './shaders.js';

const TAU = Math.PI * 2;
const rectVec = (r) => new THREE.Vector4(r.x0, r.z0, 1 / (r.x1 - r.x0), 1 / (r.z1 - r.z0));
const frac = (x) => x - Math.floor(x);

const _S = [0, 0, 0, 0], _st = [0, 0, 0], _ev = [0, 0, 0, 0, 0, 0];

const ocean = {
  id: 'ocean',
  GLSL_OCEAN_DISPLACE,
  GLSL_OCEAN_SKY_FALLBACK,
  /** Tunables that may be changed at run time (they feed uniforms every frame). */
  params: {
    skyGain: 1.0,          // multiplier on the reflected sky
    glitterGain: 1.0,      // multiplier on the sun / moon glitter
    glitterClamp: 48.0,    // HDR ceiling of the glitter (keeps fireflies under control; bloom takes it from there)
    bedTint: OPTICS.bedTint,
    debugView: 0,          // 1 exposure map, 2 depth/foam/oil, 3 normals, 4 roughness/Hs
    cloudMirror: 1.0,      // the cloud layer in the mirror of the sea (0 = clear sky only)
    overcastMirror: 1.0,   // round 4: how far the mirrored clear sky gives way to the grey overcast sky under a deck (x env.overcast)
    bodyMottle: 1.0,       // patchiness of the water body colour (silt plumes in the harbor, mottling of the open sea); 0 = flat tint
    cloudMirrorMax: OPTICS.cloudMirror.max, cloudMirrorLit: OPTICS.cloudMirror.lit, cloudMirrorBase: OPTICS.cloudMirror.base, cloudMirrorSky: OPTICS.cloudMirror.sky, cloudMirrorDepth: OPTICS.cloudMirror.depth,
  },
  mesh: null,
  _oil: [],
  _dry: [],

  // ----------------------------------------------------------------------------------------------
  async init(app) {
    this._app = app;
    const q = app.quality;
    const detail = q.oceanDetail || 1;
    const H = Math.max(16, Math.min(80, Math.round(LOD.baseHalf * detail / 4) * 4));
    this.half = H;
    this.levels = LOD.levels;

    // ---- wave field + shelter maps ---------------------------------------------------------------
    this.waves = new WaveField();
    this.seaState = new SeaState(app.height);
    this.synthetic = app.height.synthetic;
    this._windToward = null;
    this._applyWind(app, true);

    // ---- textures -----------------------------------------------------------------------------------
    // the detail normals live at grazing angles: strong anisotropic filtering is what keeps the sea crisp toward the horizon
    const aniso = Math.max(1, Math.min(Math.max(8, 2 * (q.anisotropy || 4)), 16, app.renderer.capabilities.getMaxAnisotropy()));
    this.detail = buildDetailTexture(q.tier === 'low' ? 64 : 128, aniso);
    this.foamTex = buildFoamTexture(q.tier === 'low' ? 128 : 256, aniso);
    // a cascade holds wavelengths of size/kLowFull .. size/kHighEnd: resolved while the pixel footprint is below ~1/2.5 of them
    const lodHi = Math.log2(this.detail.size / (2.5 * DETAIL.kLowFull)) + 0.7;
    const lodLo = Math.max(0, Math.log2(this.detail.size / (2.5 * this.detail.kHigh))) * 0.5;
    this._detailLod = [lodLo, 1 / Math.max(0.5, lodHi - lodLo)];

    // ---- geometry -----------------------------------------------------------------------------------
    this.lod = new ClipmapLod(H, this.levels);
    const geometry = buildClipmapGeometry(H, this.levels, LOD.skirtRings);
    this.triangles = geometry.index.count / 3;

    // ---- uniforms -----------------------------------------------------------------------------------
    const W = this.waves;
    const hs2 = [0, 0, 0, 0];
    for (let i = 0; i < W.n; i++) for (let c = 0; c < 4; c++) hs2[c] += 16 * 0.5 * W.amp[i] * W.amp[i] * W.mix[i][c] * W.mix[i][c];
    const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
    /** uniforms other systems need for GLSL_OCEAN_DISPLACE */
    this.shared = {
      uOcWaveA: { value: W.uWaveA },
      uOcWaveB: { value: W.uWaveB },
      uOcWaveM: { value: W.uWaveM },
      uOcWaveN: { value: W.uWaveN },
      uOcWaveP: { value: W.uWaveP },
      uOcGroupPos: { value: W.uGroupPos },
      uOcGroupScale: { value: W.uGroupScale },
      uOcAnchor: { value: new THREE.Vector2() },
      uOcRender: { value: new THREE.Vector3() },
      uOcLod: { value: this.lod.uLod },
      uOcFocus: { value: this.lod.focusLocal },
      uOcRegion: { value: new THREE.Vector4(-SEA.northZ0, 1 / (SEA.northZ0 - SEA.northZ1), SEA.swellOahu, SEA.windNorth) },
      uOcRegion2: { value: new THREE.Vector4(SEA.chopNorth, LOD.waveSamplesLo, 1 / (LOD.waveSamplesHi - LOD.waveSamplesLo), 0) },
      uOcStateReg: { value: this.seaState.texRegional },
      uOcStateHar: { value: this.seaState.texHarbor },
      uOcHeightIsl: { value: app.height.texture('island') },
      uOcHeightHar: { value: app.height.texture('harbor') },
      uOcRectReg: { value: rectVec(RECT_REGION) },
      uOcRectHar: { value: rectVec(RECT_HARBOR) },
      uOcRectIsl: { value: rectVec(RECT_ISLAND) },
    };
    this.own = {
      uOcLevel: { value: this.lod.uLevel },
      uOcHole: { value: this.lod.uHole },
      uOcSkirt: { value: this.lod.uSkirt },
      uOcMorph: { value: new THREE.Vector2(LOD.morph0 * H, H - 1.25) },
      uOcCamLocal: { value: new THREE.Vector3() },
      uOcTanFov: { value: new THREE.Vector2(1, 1) },
      uOcWind: { value: new THREE.Vector4(0, 1, 5, 0) },
      uOcDetail: { value: this.detail.texture },
      uOcFoam: { value: this.foamTex },
      uOcDetailInfo: { value: new THREE.Vector4(this.detail.size, this.detail.frames, Math.max(1, aniso), DETAIL.microMss) },
      uOcDetailLod: { value: new THREE.Vector4(this._detailLod[0], this._detailLod[1], DETAIL.warp, 0) },
      uOcCascA: { value: new Float32Array(16) },
      uOcCascB: { value: new Float32Array(16) },
      uOcCascW: { value: new Float32Array(16) },
      uOcWaveL: { value: W.uWaveL },
      uOcVarTail: { value: W.uVarTail },
      uOcHs2: { value: new THREE.Vector4(hs2[0], hs2[1], hs2[2], hs2[3]) },
      uOcFoamUV: { value: new THREE.Vector4() },
      uOcFoamParams: { value: new THREE.Vector4(SEA.whitecapThreshold, SEA.whitecapSoft, DETAIL.microMssCalm, OPTICS.shoreFade) },
      uOcFoamParams2: { value: new THREE.Vector4(SEA.whitecapNorth, 0, 0, 0) },
      uOcOil: { value: new Float32Array(MAX_OIL * 4) },
      uOcOilBounds: { value: new THREE.Vector4(0, 0, 0, 0) },
      uOcBodyDeep: { value: v3(OPTICS.bodyDeep) },
      uOcBodyCoast: { value: v3(OPTICS.bodyCoast) },
      uOcBodyTurbid: { value: v3(OPTICS.bodyTurbid) },
      uOcBodyReef: { value: new THREE.Vector4(...OPTICS.bodyReef, 1 / OPTICS.reefDepth) },
      uOcBodyShoal: { value: new THREE.Vector4(...OPTICS.bodyShoal, 1 / OPTICS.shoalDepth) },
      uOcCloud: { value: new THREE.Vector4(0, OPTICS.cloudMirror.lit, OPTICS.cloudMirror.base, OPTICS.cloudMirror.sky) },
      uOcKey: { value: new THREE.Vector4(1, 0, 0, 0) },
      uOcOvercast: { value: new THREE.Vector4(0, 0, 0, 0) },
      uOcExtClear: { value: v3(OPTICS.extClear) },
      uOcExtTurbid: { value: v3(OPTICS.extTurbid) },
      uOcBedAlbedo: { value: v3(OPTICS.bedAlbedo) },
      uOcFoamAlbedo: { value: v3(OPTICS.foamAlbedo) },
      uOcOilBody: { value: v3(OPTICS.oilBody) },
      uOcOptics: { value: new THREE.Vector4(1 / OPTICS.shelfDepth, OPTICS.bedTint, OPTICS.oilF0, OPTICS.waterF0) },
      uOcTune: { value: new THREE.Vector4(1, 1, 48, 0) },
      uOcDryA: { value: new Float32Array(MAX_DRY * 4) },
      uOcDryB: { value: new Float32Array(MAX_DRY * 4) },
      uOcDryBounds: { value: new THREE.Vector4(0, 0, 0, 0) },
    };

    // ---- optional hooks: sky radiance (sky system), the key light's shadow map (three.js lights) ----------------
    // Cloud shadows and the cloud layer in the mirror need no hook: they use the core's phCloudShadow uniforms, which
    // every material built with app.makeUniforms() + FRAG_PARS + fog: true has (strength 0 without a clouds system).
    const sky = app.getSystem('sky');
    const skyHook = sky && !sky.failed && typeof sky.GLSL_SKY === 'string' && /phSkyRadiance/.test(sky.GLSL_SKY)
      ? { chunk: sky.GLSL_SKY, uniforms: (sky.getSkyUniforms && sky.getSkyUniforms()) || {} } : null;
    const wantShadows = !!(q.shadows && app.renderer.shadowMap.enabled) && !app.params.bool('oceannoshadow');
    const hooks = [];
    if (skyHook && wantShadows) hooks.push([skyHook, true]);
    if (skyHook) hooks.push([skyHook, false]);
    if (wantShadows) hooks.push([null, true]);
    hooks.push([null, false]);

    // the core cloud-shadow uniforms by reference (makeUniforms clones the two textures; the clouds system may replace them later)
    const cloudU = {
      phCloudWeather: cloudShadow.weather, phCloudTile: cloudShadow.tile,
      phCloudA: { value: cloudShadow.a }, phCloudB: { value: cloudShadow.b }, phCloudC: { value: cloudShadow.c }, phCloudD: { value: cloudShadow.d },
    };
    const makeMaterial = ([s, sh]) => new THREE.ShaderMaterial({
      name: 'ocean',
      uniforms: app.makeUniforms({ ...(sh ? THREE.UniformsUtils.clone(THREE.UniformsLib.lights) : {}), ...cloudU, ...(s ? s.uniforms : {}), ...this.shared, ...this.own }),
      vertexShader: oceanVertex(this.levels, sh),
      fragmentShader: oceanFragment({ cascades: CASCADES.length, skyChunk: s ? s.chunk : '', shadows: sh }),
      fog: true,
      lights: !!sh,                // only to receive the key light's shadow map (the shading itself is the ocean's own)
      transparent: true,           // shallow clear water lets the terrain's sea bed show through
      depthWrite: true,
      side: THREE.DoubleSide,
      forceSinglePass: true,
    });

    const mesh = new THREE.Mesh(geometry, null);
    mesh.name = 'ocean';
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;       // first of the transparent queue: later transparents (wakes, spray, smoke) depth-test against it
    mesh.castShadow = false;
    mesh.receiveShadow = wantShadows;   // ships and quays shadow the water (one shadow-map tap in the fragment shader)
    app.world.add(mesh);
    this.mesh = mesh;

    // try the richest hook combination first; fall back if a foreign chunk does not compile
    this.hooks = { sky: false, clouds: true, shadows: false };
    this._prime(app);
    for (const combo of hooks) {
      const mat = makeMaterial(combo);
      mesh.material = mat;
      mesh.receiveShadow = !!combo[1];
      let ok = true;
      if (combo[0] || combo[1]) ok = this._links(app, mesh, mat);
      if (ok) { this.hooks.sky = !!combo[0]; this.hooks.shadows = !!combo[1]; break; }
      console.warn(`[ocean] shader with ${combo[0] ? 'sky ' : ''}${combo[1] ? 'shadow-map ' : ''}hook failed to link - falling back`);
      mat.dispose();
    }
    this.material = mesh.material;
  },

  _links(app, mesh, mat) {
    try {
      app.renderer.compile(mesh, app.camera, app.scene);
      const prog = app.renderer.properties.get(mat).currentProgram;
      const gl = app.renderer.getContext();
      return !!prog && gl.getProgramParameter(prog.program, gl.LINK_STATUS) === true;
    } catch (e) { return false; }
  },

  /** wind (app.env.wind = where the air moves TOWARD) quantised to 5 degrees -> wave directions + shelter maps */
  _applyWind(app, force) {
    const w = app.env.wind;
    let toward = 220;
    if (w && Math.hypot(w.x, w.z) > 0.2) toward = Math.round(vecToHeading(w.x, w.z) / 5) * 5 % 360;
    if (!force && toward === this._windToward) return;
    this._windToward = toward;
    this.waves.setWindToward(toward);
    if (this.seaState.bake((toward + 180) % 360) && this.shared) {
      this.shared.uOcStateReg.value = this.seaState.texRegional;
      this.shared.uOcStateHar.value = this.seaState.texHarbor;
    }
  },

  /** fill every per-frame uniform (also called once at init so the first compile sees sane values) */
  _prime(app) {
    const cam = app.camera, lod = this.lod, S = this.shared, O = this.own;
    const t = app.time.visual;
    lod.update(cam, app.uniforms.uResolution.value.y || 720);
    const ax = lod.anchor.x, az = lod.anchor.y;
    this.mesh.position.set(ax, 0, az);
    this.waves.updatePhases(ax, az, t);
    S.uOcAnchor.value.set(ax, az);
    S.uOcRender.value.set(app.origin.x - ax, app.origin.z - az, t);
    O.uOcCamLocal.value.set(cam.position.x - ax, cam.position.y, cam.position.z - az);
    const th = Math.tan(cam.fov * DEG / 2);
    O.uOcTanFov.value.set(th * cam.aspect, th);
    const wind = app.env.wind;
    const wa = this._windToward * DEG;
    O.uOcWind.value.set(Math.sin(wa), -Math.cos(wa), wind ? Math.hypot(wind.x, wind.z) : 5, 0);

    // detail cascades: uv of the anchor and time slice, both in double precision
    const A = O.uOcCascA.value, B = O.uOcCascB.value, Wp = O.uOcCascW.value, frames = this.detail.frames;
    for (let c = 0; c < CASCADES.length; c++) {
      const cs = CASCADES[c];
      const a = (this._windToward + cs.rot) * DEG;
      const ux = Math.sin(a), uz = -Math.cos(a);
      A[c * 4] = frac((ax * ux + az * uz) / cs.size);
      A[c * 4 + 1] = frac((-ax * uz + az * ux) / cs.size);
      A[c * 4 + 2] = 1 / cs.size;
      A[c * 4 + 3] = cs.sigma;
      const period = DETAIL.cyclesBase * Math.sqrt(TAU * cs.size / G);
      const f = frac(t / period) * frames;
      const f0 = Math.floor(f) % frames;
      B[c * 4] = ux; B[c * 4 + 1] = uz; B[c * 4 + 2] = f0; B[c * 4 + 3] = f - Math.floor(f);
      const ws = cs.size * 4.3;      // the warp noise is 4.3 patches wide (incommensurate with the tile)
      Wp[c * 4] = ax / ws + c * 19.7; Wp[c * 4 + 1] = az / ws + c * 7.3; Wp[c * 4 + 2] = 1 / ws;
    }
    O.uOcFoamUV.value.set(frac(ax / 9), frac(az / 9), frac(ax / 31), frac(az / 31));

    // oil patches -> ocean-local
    const oil = O.uOcOil.value, list = this._oil;
    let n = 0, cx = 0, cz = 0;
    for (const p of list) { if (n >= MAX_OIL) break; oil[n * 4] = p.x - ax; oil[n * 4 + 1] = p.z - az; oil[n * 4 + 2] = p.radius; oil[n * 4 + 3] = p.strength; cx += p.x; cz += p.z; n++; }
    if (n) {
      cx /= n; cz /= n;
      let r = 0;
      for (let i = 0; i < n; i++) r = Math.max(r, Math.hypot(list[i].x - cx, list[i].z - cz) + list[i].radius * 1.8);
      O.uOcOilBounds.value.set(cx - ax, cz - az, r, n);
    } else O.uOcOilBounds.value.set(0, 0, 0, 0);

    // dry rectangles -> ocean-local; the level inside is a pure function of sim time
    const dry = this._dry;
    if (dry.length) {
      const dA = O.uOcDryA.value, dB = O.uOcDryB.value, ts = app.time.sim;
      let bx = 0, bz = 0, br = 0;
      for (let i = 0; i < dry.length; i++) {
        const d = dry[i], lvl = d.level(ts), shut = lvl < -0.3;
        dA[i * 4] = d.x - ax; dA[i * 4 + 1] = d.z - az; dA[i * 4 + 2] = d.length / 2; dA[i * 4 + 3] = d.width / 2;
        dB[i * 4] = d.fx; dB[i * 4 + 1] = d.fz; dB[i * 4 + 2] = lvl; dB[i * 4 + 3] = shut ? 1 : 0;
        bx += d.x; bz += d.z;
        const m = d.mesh;
        if (m) { m.visible = shut && lvl > d.floorY + 0.05; if (m.visible) m.position.y = lvl; }
      }
      bx /= dry.length; bz /= dry.length;
      for (const d of dry) br = Math.max(br, Math.hypot(d.x - bx, d.z - bz) + Math.hypot(d.length, d.width) / 2 + 4);
      O.uOcDryBounds.value.set(bx - ax, bz - az, br, dry.length);
    } else O.uOcDryBounds.value.w = 0;

    const P = this.params;
    // cloud in the mirror: a soft opacity from the core's cloud mask (its channels hold column optical depth / shadowTauMax; the
    // true optical depth would make every cloud a hard white cut-out, and ripples smear the image anyway)
    const clouds = app.getSystem('clouds'), cl = clouds && !clouds.failed && clouds.enabled !== false ? (clouds.CLOUDS || null) : null;
    O.uOcCloud.value.set(cl ? P.cloudMirrorDepth * P.cloudMirror : 0, P.cloudMirrorLit, P.cloudMirrorBase, P.cloudMirrorSky);
    const skySys = app.getSystem('sky');
    O.uOcKey.value.x = skySys && skySys.keyIsMoon ? 0 : 1;
    O.uOcKey.value.y = P.bodyMottle;
    O.uOcKey.value.z = P.cloudMirrorMax;
    // under a cloud deck the sky in the mirror is the overcast's (sky system: env.overcast, env.overcastZenith; round 4)
    const ovw = Number.isFinite(app.env.overcast) && app.env.overcastZenith ? app.env.overcast * P.overcastMirror : 0;
    if (ovw > 0) O.uOcOvercast.value.set(app.env.overcastZenith.r, app.env.overcastZenith.g, app.env.overcastZenith.b, ovw);
    else O.uOcOvercast.value.w = 0;
    O.uOcTune.value.set(P.skyGain, P.glitterGain, P.glitterClamp, P.debugView);
    O.uOcOptics.value.y = P.bedTint;
  },

  update(app) {
    if (!this.mesh) return;
    this._applyWind(app, false);
    this._prime(app);
  },

  // ----------------------------------------------------------------------------------------------
  // public API
  // ----------------------------------------------------------------------------------------------
  /** Uniforms (shared by reference, updated every frame) required by GLSL_OCEAN_DISPLACE. Spread into your material's uniforms. */
  getOceanUniforms() { return this.shared; },

  /** Sea-state vector S = [swell, long wind sea, short wind sea, chop] at global (x, z). */
  _sea(x, z, out) {
    this.seaState.sample(x, z, _st);
    return seaVector(_st[0], _st[1], z, -this._app.height.at(x, z), out);
  },

  /**
   * Height (m) of the sea surface above y = 0 at global (x, z) and visual time t (default: now).
   * The true (unfiltered) wave field: pure function of (x, z, t).
   */
  heightAt(x, z, t) {
    if (t === undefined) t = this._app.time.visual;
    this._sea(x, z, _S);
    if (_S[0] + _S[1] + _S[2] + _S[3] < 1e-4) return 0;
    const W = this.waves;
    let px = x, pz = z;
    for (let i = 0; i < 3; i++) { W.eval(px, pz, t, _S, _ev); px = x - _ev[0]; pz = z - _ev[2]; }   // undo the horizontal Gerstner shift
    return W.eval(px, pz, t, _S, _ev)[1];
  },

  /** Unit surface normal at global (x, z), visual time t. */
  normalAt(x, z, t, out = new THREE.Vector3()) {
    if (t === undefined) t = this._app.time.visual;
    this._sea(x, z, _S);
    if (_S[0] + _S[1] + _S[2] + _S[3] < 1e-4) return out.set(0, 1, 0);
    const W = this.waves;
    let px = x, pz = z;
    for (let i = 0; i < 3; i++) { W.eval(px, pz, t, _S, _ev); px = x - _ev[0]; pz = z - _ev[2]; }
    W.eval(px, pz, t, _S, _ev);
    return out.set(_ev[3], Math.max(1 - _ev[5], 0.25), _ev[4]).normalize();
  },

  /** Gerstner displacement [dx, height, dz] of the surface particle whose rest position is (x, 0, z). */
  displaceAt(x, z, t, out = new THREE.Vector3()) {
    if (t === undefined) t = this._app.time.visual;
    this._sea(x, z, _S);
    this.waves.eval(x, z, t, _S, _ev);
    return out.set(_ev[0], _ev[1], _ev[2]);
  },

  /** { wind, swell, enclosure (0..1), hs (significant wave height, m), depth (m) } at global (x, z). */
  seaStateAt(x, z) {
    this.seaState.sample(x, z, _st);
    const depth = -this._app.height.at(x, z);
    seaVector(_st[0], _st[1], z, depth, _S);
    return { wind: _st[0], swell: _st[1], enclosure: _st[2], hs: this.waves.significantHeight(_S), depth };
  },

  /**
   * Oil on the water (the harbor after 08:10).  list: [{ x, z, radius, strength }] in global metres, max 16.
   * The caller supplies them every time they change (as a pure function of sim time).
   */
  setOilPatches(list) {
    this._oil = (list || []).slice(0, MAX_OIL).map((p) => ({ x: +p.x, z: +p.z, radius: Math.max(1, +p.radius || 1), strength: Math.max(0, Math.min(1, p.strength == null ? 1 : +p.strength)) }));
  },

  /**
   * Dry rectangles: places the sea is shut out of (a graving dock behind its caisson).  Max 4.
   *   list: [{ id, x, z (global centre), axisDeg (long axis, degrees true), length, width, floorY,
   *            water: [[simSeconds, y], ...] keyframes of the water level inside   (or level: (t) => y) }]
   * While the level inside is below -0.3 m the ocean surface (with its foam and reflections) is not drawn inside the
   * rectangle; when the level is above the floor a flat water surface is drawn at that level (one small mesh per
   * rectangle, visible only then).  At -0.3 m and above the open sea is drawn again.  Pure function of app.time.sim.
   */
  setDryRects(list) {
    for (const d of this._dry) if (d.mesh) { d.mesh.parent?.remove(d.mesh); d.mesh.geometry.dispose(); }
    this._dry = (list || []).slice(0, MAX_DRY).map((r) => {
      const keys = (r.water || r.levelKeys || []).map((k) => [+k[0], +k[1]]).sort((a, b) => a[0] - b[0]);
      const fromKeys = (t) => { if (!keys.length) return r.floorY ?? -10; if (t <= keys[0][0]) return keys[0][1]; for (let i = 1; i < keys.length; i++) if (t <= keys[i][0]) { const a = keys[i - 1], b = keys[i]; return a[1] + (b[1] - a[1]) * (t - a[0]) / Math.max(1e-6, b[0] - a[0]); } return keys[keys.length - 1][1]; };
      const a = (+r.axisDeg || 0) * DEG, d = { id: r.id, x: +r.x, z: +r.z, fx: Math.sin(a), fz: -Math.cos(a), length: +r.length, width: +r.width, floorY: r.floorY ?? -10, level: typeof r.level === 'function' ? r.level : fromKeys, mesh: null };
      if (this._app && this._app.world) {
        if (!this._dryMat) this._dryMat = new THREE.MeshPhysicalMaterial({ color: 0x18261f, roughness: 0.1, metalness: 0, transparent: true, opacity: 0.93, envMapIntensity: 1.0 });
        const g = new THREE.PlaneGeometry(d.width, d.length); g.rotateX(-Math.PI / 2);
        const m = new THREE.Mesh(g, this._dryMat); m.name = `ocean_dry_${r.id || 'rect'}`; m.position.set(d.x, d.floorY, d.z); m.rotation.y = -a; m.visible = false; m.receiveShadow = true; m.renderOrder = -99;
        this._app.world.add(m); d.mesh = m;
      }
      return d;
    });
  },

  /** Water level (m) inside the dry rectangle that contains global (x, z) at sim time t (default now); null outside all of them. */
  dryLevelAt(x, z, t) {
    if (t === undefined) t = this._app.time.sim;
    for (const d of this._dry) { const dx = x - d.x, dz = z - d.z; if (Math.abs(dx * d.fx + dz * d.fz) < d.length / 2 && Math.abs(dx * d.fz - dz * d.fx) < d.width / 2) return d.level(t); }
    return null;
  },

  dispose() {
    for (const d of this._dry) if (d.mesh) { d.mesh.parent?.remove(d.mesh); d.mesh.geometry.dispose(); }
    this._dryMat?.dispose(); this._dry = [];
    if (this.mesh) { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
    this.detail?.texture.dispose(); this.foamTex?.dispose(); this.seaState?.dispose();
    this.mesh = null;
  },
};

export default ocean;
export { ocean };
