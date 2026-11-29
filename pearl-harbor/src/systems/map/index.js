// MAP - the strategic picture.
//  A. Pacific map sequences on a globe, in the system's OWN scene and camera, shown while the director's state.map is set
//     (app.setView / app.resetView).  Everything drawn is a pure function of the map spec { view, u, ... }.
//  B. Tactical route overlays in the 3D world over Oahu: setOverlay({ routes }).
// Renderer-free logic (voyage, great circles, views, layer timing) is in ./logic.js; batching helpers in ./batches.js.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';
import { T, fmtClock, SIM_EPOCH } from '../../core/timeutil.js';
import { DEG } from '../../core/geo.js';
import { clamp, smoothstep } from '../../core/math.js';
import * as L from './logic.js';
import { MAP_OUT, LabelBatch, RibbonBatch, makeOverlayMaterial, buildOverlayGeometry } from './batches.js';
import { filmLayout, letterboxPx } from '../ui/layout.js';

const R = 100;                       // globe radius in scene units
export const MAP_STYLE = {
  background: '#0d0f12',
  sea: [[0, '#b7cbcd'], [200, '#a3bdc4'], [1500, '#8caab6'], [3500, '#7697a7'], [5500, '#628698'], [8500, '#496c80']],          // depth m -> colour
  land: [[0, '#c3caa2'], [250, '#d2cea8'], [900, '#cdc09a'], [2000, '#bfab8c'], [3800, '#b09f8c'], [5600, '#c4bcae']],         // height m -> colour
  shade: 1.25,                       // hill-shade strength
  coast: '#3d4a4f', coastAlpha: 0.85,
  graticule: '#31444d', graticuleAlpha: 0.16,
  territoryTint: '#ad3a34', territoryAmount: 0.5,
  jp: '#9c2f20', jp2: '#b3652a', us: '#27496a', ink: '#2b231a', paper: '#efe6d0', seaInk: '#3c586b',
  grain: 0.035,
  labelScale: 1.35,                  // every label and marker is drawn this much larger than its authored px size
};
const OVERLAY_COLORS = { torpedo: '#f0c75e', level: '#f2ead8', dive: '#ee7f45', fighter: '#eaa9a2', other: '#d8d8d8' };
// presentation offsets of operation labels (px at 1080p; +x right, +y down) - layout, not history
const OP_LAYOUT = {
  kota_bharu: { align: 'left', dx: 4, dy: 0 }, singora: { align: 'right', dx: -2, dy: -10 }, singapore: { align: 'left', dx: 4, dy: 8 },
  ward: { align: 'left', dx: 4, dy: -20 }, pearl_harbor: { align: 'left', dx: 4, dy: 4 }, cynthia_olson: { align: 'center', dy: -18 },
  shanghai: { align: 'left' }, guam: { align: 'left', dx: 2, dy: -8 }, davao: { align: 'right', dx: -4, dy: 10 }, hong_kong: { align: 'right', dx: -4, dy: -8 },
  wake: { align: 'left', dy: -8 }, clark: { align: 'left', dx: 4, dy: -10 }, midway: { align: 'left', dy: -10 },
};

const col = (hex) => new THREE.Color(hex);
const ll360 = (lon) => (lon < 0 ? lon + 360 : lon);

export default {
  id: 'map',
  active: false,
  override: null,
  state: null,                  // last evaluated view state (logic.evalView result) while a map is shown
  style: MAP_STYLE,

  async init(app) {
    this.app = app;
    const [data, ne, coast] = await Promise.all([app.loadJSON('data/map.json'), app.loadJSON('assets/geo/ne_land.json'),
      app.loadJSON('data/coast1941.json').catch(() => null)]);          // Oahu as it was in 1941 (tools/map-oahu.mjs); optional
    this.data = data; this.coast1941 = coast;
    this.voyage = L.buildVoyage(data.voyage);
    this.scene = new THREE.Scene();
    this.scene.background = col(MAP_STYLE.background);
    this.camera = new THREE.PerspectiveCamera(L.MAP_FOV, 16 / 9, 1, R * 40);
    this.shared = { uMapGain: { value: 0.6 }, uMapRes: { value: new THREE.Vector2(1920, 1080) }, uPx: { value: 1 }, uLabelPx: { value: 1.35 }, uPxWorld: { value: 0.001 } };

    await this._buildGlobe(app, ne);
    this._buildLayers(app);
    this._buildOverlay(app);
    if (app.params && app.params.has('routes')) { const r = app.params.str('routes'); this.setOverlay({ routes: r.includes(',') ? r.split(',') : r, mode: app.params.str('routemode') || 'all' }); }   // ?routes=wave1
  },

  // ------------------------------------------------------------------------------------------------------------
  // public API
  // ------------------------------------------------------------------------------------------------------------
  /** Show a map regardless of the director (dev / explore): show({ view: 'voyage', u: 0.6, ... }).  hide() returns to the world. */
  show(spec) { this.override = spec ? { u: 0, ...spec } : null; },
  hide() { this.override = null; },
  /** Ids of the view presets. */
  views() { return Object.keys(L.VIEWS); },
  /**
   * Tactical overlays in the 3D world.
   * @param {{ routes?: 'wave1'|'wave2'|string[]|null, mode?: 'all'|'flown'|'dim', from?: string|number|null, to?: string|number|null, width?: number, opacity?: number }} o
   */
  setOverlay(o = {}) {
    const cur = this.overlay;
    const next = { routes: o.routes === undefined ? cur.routes : o.routes || null, mode: o.mode || cur.mode, width: o.width || cur.width, opacity: o.opacity == null ? cur.opacity : o.opacity, from: o.from === undefined ? cur.from : o.from, to: o.to === undefined ? cur.to : o.to };
    const changed = JSON.stringify([next.routes, next.from, next.to]) !== JSON.stringify([cur.routes, cur.from, cur.to]);
    Object.assign(cur, next);
    if (changed) this._rebuildOverlay();
    return this.overlayInfo;
  },
  getOverlay() { return { ...this.overlay, ...this.overlayInfo }; },

  // ------------------------------------------------------------------------------------------------------------
  update(app) {
    const d = app.getSystem('director');
    const spec = this.override || (app.time.mode === 'doc' && d && d.state && d.state.map) || null;
    if (spec) {
      if (!this.active) { this.active = true; app.setView(this.scene, this.camera); app.events.emit('map', { active: true, view: spec.view }); }
      else if (app.view.scene !== this.scene) app.setView(this.scene, this.camera);
      this._apply(app, spec);
    } else if (this.active) {
      this.active = false; this.state = null;
      if (app.view.scene === this.scene) app.resetView();
      app.events.emit('map', { active: false });
    }
    this._updateOverlay(app);
  },
  dispose(app) {
    if (this.active && app.view.scene === this.scene) app.resetView();
    this.scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { for (const k in o.material.uniforms || {}) { const v = o.material.uniforms[k].value; if (v && v.isTexture) v.dispose(); } o.material.dispose(); } });
    if (this.overlayMesh) { app.world.remove(this.overlayMesh); this.overlayMesh.geometry.dispose(); this.overlayMesh.material.dispose(); }
  },

  _gain(app) {
    // The map is authored in display colours: undo ACES (shader) and the exposure whoever tone-maps will apply.
    const post = app.getSystem('post');
    const viaPost = !!(app.renderFn && post && post.enabled !== false);
    const e = viaPost ? Math.max(1e-4, (app.env && app.env.exposure) || 1) : app.renderer.toneMappingExposure || 1;
    return 0.6 / e;
  },

  // ------------------------------------------------------------------------------------------------------------
  // the globe: relief-shaded sea sphere + vector land + coastlines + graticule + territory mask
  // ------------------------------------------------------------------------------------------------------------
  async _buildGlobe(app, ne) {
    const relief = await new THREE.TextureLoader().loadAsync(app.asset('assets/geo/pacific_relief.jpg'));
    relief.colorSpace = THREE.NoColorSpace; relief.wrapS = relief.wrapT = THREE.ClampToEdgeWrapping;
    relief.minFilter = THREE.LinearMipmapLinearFilter; relief.magFilter = THREE.LinearFilter; relief.generateMipmaps = true;
    relief.anisotropy = Math.min(8, (app.quality && app.quality.anisotropy) || 1, app.renderer.capabilities.getMaxAnisotropy());

    const swap = L.landWith1941(ne, this.coast1941);        // present-day Oahu out, the 1941 coast of the 3D world in
    const land = L.triangulateLand(swap.land, ne.q, 3);
    const mask = this._buildMask(ne);

    const ramp = (stops) => ({ v: stops.map((s) => s[0]), c: stops.map((s) => col(s[1])) });
    const sea = ramp(MAP_STYLE.sea), ld = ramp(MAP_STYLE.land);
    const mkMat = (isLand) => new THREE.ShaderMaterial({
      fog: false, depthTest: false, depthWrite: false, side: THREE.DoubleSide,
      uniforms: {
        ...this.shared, uRelief: { value: relief }, uMask: { value: mask }, uLand: { value: isLand ? 1 : 0 },
        uSeaV: { value: sea.v }, uSeaC: { value: sea.c }, uLandV: { value: ld.v }, uLandC: { value: ld.c },
        uShade: { value: MAP_STYLE.shade }, uStage: { value: new THREE.Vector4() }, uStage4: { value: 0 }, uTint: { value: col(MAP_STYLE.territoryTint) },
        uTintAmt: { value: MAP_STYLE.territoryAmount }, uGrain: { value: MAP_STYLE.grain },
      },
      vertexShader: /* glsl */`${VERT_PARS}
        varying vec3 vPos;
        void main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${VERT_END} }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${MAP_OUT}
        uniform sampler2D uRelief, uMask; uniform float uLand, uShade, uTintAmt, uGrain;
        uniform float uSeaV[6]; uniform vec3 uSeaC[6]; uniform float uLandV[6]; uniform vec3 uLandC[6];
        uniform vec4 uStage; uniform float uStage4; uniform vec3 uTint;
        varying vec3 vPos;
        float h21(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h21(i), h21(i+vec2(1,0)), f.x), mix(h21(i+vec2(0,1)), h21(i+vec2(1,1)), f.x), f.y); }
        vec3 rampSea(float d){ vec3 c = uSeaC[0]; for (int i = 1; i < 6; i++) c = mix(c, uSeaC[i], smoothstep(uSeaV[i-1], uSeaV[i], d)); return c; }
        vec3 rampLand(float h){ vec3 c = uLandC[0]; for (int i = 1; i < 6; i++) c = mix(c, uLandC[i], smoothstep(uLandV[i-1], uLandV[i], h)); return c; }
        void main(){
          ${FRAG_BEGIN}
          vec3 n = normalize(vPos);
          float facing = dot(n, normalize(cameraPosition - vPos));
          if (facing < 0.0) discard;
          float lat = asin(clamp(n.y, -1.0, 1.0)) * 57.29578;
          float lon = atan(-n.x, -n.z) * 57.29578 + 180.0;            // 0..360 east, branch cut at Greenwich (far side)
          vec2 uv = vec2((lon - 85.0) / 190.0, (lat + 25.0) / 95.0);
          float cover = smoothstep(0.0, 0.035, uv.x) * smoothstep(1.0, 0.965, uv.x) * smoothstep(0.0, 0.05, uv.y) * smoothstep(1.0, 0.95, uv.y);
          vec3 tex = texture2D(uRelief, clamp(uv, 0.001, 0.999)).rgb;
          float code = tex.r * 255.0;
          float shade = mix(0.5, tex.g, cover), lr = mix(0.5, tex.b, cover);
          vec3 c;
          if (uLand > 0.5) {
            float h = code > 127.5 ? pow((code - 128.0) / 127.0, 2.0) * 6400.0 : 0.0;
            h = mix(250.0, max(h, 2.0), cover);
            c = rampLand(h);
            c *= 1.0 + (shade - 0.5) * uShade * 1.5;
            c *= 1.0 + (lr - 0.5) * 0.25;
          } else {
            float d = code < 127.5 ? pow((127.0 - code) / 127.0, 2.0) * 10000.0 : 0.0;
            d = mix(4600.0, max(d, 40.0), cover);
            c = rampSea(d);
            c *= 1.0 + (shade - 0.5) * uShade * 0.9;
            c *= 1.0 + (lr - 0.5) * 0.38;
          }
          // Japanese-controlled territory (mask: R empire on land, G Manchukuo on land / mandates at sea, B China + Indochina)
          vec2 muv = vec2((lon - 95.0) / 85.0, (lat + 8.0) / 64.0);
          if (muv.x > 0.0 && muv.x < 1.0 && muv.y > 0.0 && muv.y < 1.0) {
            vec3 m = texture2D(uMask, muv).rgb;
            // B channel: China (stage 2); Indochina by place: Tonkin north of 19.6 N (stage 3, 1940), the rest (stage 4, July 1941)
            bool indo = lon < 108.1 || lat < 17.5;
            float wb = indo ? ((lat > 19.6 && lon > 103.3) ? uStage.w : uStage4) : uStage.z;
            float tw = uLand > 0.5 ? 1.0 - (1.0 - m.r * uStage.x) * (1.0 - m.g * uStage.y) * (1.0 - m.b * wb) : m.g * uStage.x * 0.5 * step(lat, 26.0);
            c = mix(c, uTint * (0.72 + 0.56 * dot(c, vec3(0.3, 0.5, 0.2))), tw * uTintAmt);
          }
          // paper: mottling fixed to the map, fine grain fixed to the screen; the varnished globe darkens to the limb
          float mott = vn(vec2(lon, lat) * 0.9) * 0.6 + vn(vec2(lon, lat) * 3.7) * 0.4;
          c *= 1.0 + (mott - 0.5) * uGrain * 1.6 + (h21(floor(gl_FragCoord.xy)) - 0.5) * uGrain;
          c *= mix(0.42, 1.0, smoothstep(0.0, 0.42, facing));
          gl_FragColor = vec4(mapOut(c), 1.0);
          ${FRAG_END_NOFOG}
        }`,
    });
    this.matSea = mkMat(false); this.matLand = mkMat(true);
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(R, 96, 64), this.matSea);
    sphere.renderOrder = 0; sphere.frustumCulled = false;
    const lp = new Float32Array((land.ll.length / 2) * 3), v = new THREE.Vector3();
    for (let i = 0; i < land.ll.length / 2; i++) { L.llToVec(land.ll[i * 2 + 1], land.ll[i * 2], R, v); lp[i * 3] = v.x; lp[i * 3 + 1] = v.y; lp[i * 3 + 2] = v.z; }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(lp, 3)); lg.setIndex(new THREE.BufferAttribute(land.index, 1));
    const landMesh = new THREE.Mesh(lg, this.matLand);
    landMesh.renderOrder = 1; landMesh.frustumCulled = false;
    this.scene.add(sphere, landMesh);

    // ---- coastlines (GL lines, 1 px) and graticules ----
    const lineMat = (hex, alpha) => new THREE.ShaderMaterial({
      fog: false, depthTest: false, depthWrite: false, transparent: true,
      uniforms: { ...this.shared, uColor: { value: col(hex) }, uAlpha: { value: alpha } },
      vertexShader: `${VERT_PARS} varying float vF; void main(){ vF = dot(normalize(position), normalize(cameraPosition - position)); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); ${VERT_END} }`,
      fragmentShader: `${FRAG_PARS} ${MAP_OUT} uniform vec3 uColor; uniform float uAlpha; varying float vF; void main(){ ${FRAG_BEGIN} if (vF < 0.0) discard; gl_FragColor = vec4(mapOut(uColor), uAlpha * smoothstep(0.0, 0.25, vF)); ${FRAG_END_NOFOG} }`,
    });
    const seg = [];
    const push = (lat1, lon1, lat2, lon2) => { L.llToVec(lat1, lon1, R, v); seg.push(v.x, v.y, v.z); L.llToVec(lat2, lon2, R, v); seg.push(v.x, v.y, v.z); };
    for (const r of land.rings) {
      const n = r.length / 2;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n, x1 = r[i * 2], x2 = r[j * 2];
        if (Math.abs(x1) > 179.99 && Math.abs(x2) > 179.99) continue;          // the antimeridian cut is not a coast
        push(r[i * 2 + 1], x1, r[j * 2 + 1], x2);
      }
    }
    const mkLines = (arr, mat, order) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); const m = new THREE.LineSegments(g, mat); m.renderOrder = order; m.frustumCulled = false; this.scene.add(m); return m; };
    this.coast = mkLines(seg, lineMat(MAP_STYLE.coast, MAP_STYLE.coastAlpha), 2);
    const grat = (step, sub, box) => {
      const a = [];
      for (let lon = box[0]; lon <= box[2] + 1e-6; lon += step) for (let lat = box[1]; lat < box[3] - 1e-6; lat += sub) { L.llToVec(lat, lon, R, v); a.push(v.x, v.y, v.z); L.llToVec(Math.min(lat + sub, box[3]), lon, R, v); a.push(v.x, v.y, v.z); }
      for (let lat = box[1]; lat <= box[3] + 1e-6; lat += step) for (let lon = box[0]; lon < box[2] - 1e-6; lon += sub) { L.llToVec(lat, lon, R, v); a.push(v.x, v.y, v.z); L.llToVec(lat, Math.min(lon + sub, box[2]), R, v); a.push(v.x, v.y, v.z); }
      return a;
    };
    this.grat10 = mkLines(grat(10, 2, [0, -80, 360, 80]), lineMat(MAP_STYLE.graticule, MAP_STYLE.graticuleAlpha), 3);
    this.grat1 = mkLines(grat(1, 0.5, [190, 14, 214, 32]), lineMat(MAP_STYLE.graticule, MAP_STYLE.graticuleAlpha * 0.8), 3);
    const dl = []; for (let lat = -60; lat < 72; lat += 2) { L.llToVec(lat, 180, R, v); dl.push(v.x, v.y, v.z); L.llToVec(lat + 1.1, 180, R, v); dl.push(v.x, v.y, v.z); }
    this.dateLine = mkLines(dl, lineMat(MAP_STYLE.graticule, 0.5), 3);
    this.globeInfo = { landVertices: land.ll.length / 2, landTriangles: land.index.length / 3, coastSegments: seg.length / 6, oahu1941: swap.added > 0, oahuReplaced: swap.replaced, oahuPolygons: swap.added };
  },

  /** 1941 territory mask drawn with Canvas2D in plate carree: lon 95..180 E, lat 8 S..56 N, 16 px per degree. */
  _buildMask(ne) {
    const PX = 16, W = 85 * PX, H = 64 * PX, cv = document.createElement('canvas');
    cv.width = W; cv.height = H;
    let ctx = cv.getContext('2d');
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, W, H);
    const X = (lon) => (lon - 95) * PX, Y = (lat) => (56 - lat) * PX;
    const pathCountry = (key) => {
      ctx.beginPath();
      for (const poly of ne.countries[key].polys) for (const enc of poly) {
        const r = L.decodeRing(enc, ne.q);
        if (r[0] < 0) continue;                                    // pieces east of the antimeridian
        ctx.moveTo(X(r[0]), Y(r[1]));
        for (let i = 2; i < r.length; i += 2) ctx.lineTo(X(r[i]), Y(r[i + 1]));
        ctx.closePath();
      }
    };
    const pathPoly = (poly) => { ctx.beginPath(); poly.forEach((p, i) => (i ? ctx.lineTo(X(p[0]), Y(p[1])) : ctx.moveTo(X(p[0]), Y(p[1])))); ctx.closePath(); };
    // one hard-edged layer per channel, composited through a blur: soft outer edges, no seams between abutting areas
    const CH = ['#ff0000', '#00ff00', '#0000ff', '#0000ff', '#0000ff'];
    const main = ctx, layers = {};
    const layerOf = (key) => { if (!layers[key]) { const c = document.createElement('canvas'); c.width = W; c.height = H; layers[key] = c; } return layers[key].getContext('2d'); };
    for (const a of this.data.territory.areas) {
      const key = a.type === 'sea' ? 'sea' : CH[a.stage];
      ctx = layerOf(key);
      ctx.save();
      ctx.fillStyle = a.type === 'sea' ? '#00ff00' : CH[a.stage];
      if (a.type === 'sea') { pathPoly(a.poly); ctx.fill(); }
      else if (a.type === 'clip') { pathCountry(a.country); ctx.clip('evenodd'); pathPoly(a.poly); ctx.fill(); }
      else { pathCountry(a.country); ctx.fill('evenodd'); }
      ctx.restore();
    }
    main.globalCompositeOperation = 'lighter';
    for (const key of Object.keys(layers)) {
      try { main.filter = `blur(${key === 'sea' ? 14 : 4}px)`; } catch (e) { /* no canvas filters: hard edges */ }
      main.drawImage(layers[key], 0, 0);
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.NoColorSpace; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping;
    this.maskCanvas = cv;
    return tex;
  },

  // ------------------------------------------------------------------------------------------------------------
  // animated layers: ribbons (one draw call) + labels / markers (one draw call) + running clock text (one draw call)
  // every `a` / `pos` / `rot` / `set` callback is a pure function of the evaluated view state S
  // ------------------------------------------------------------------------------------------------------------
  _buildLayers(app) {
    const D = this.data, V = this.voyage, ST = MAP_STYLE;
    const rb = (this.ribbons = new RibbonBatch(R, this.shared, 56));
    const lb = (this.labels = new LabelBatch(R, this.shared, { width: 2048, height: 1024, scale: 2 }));
    const A = (S, name) => (S.L[name] ? S.L[name].a : 0);
    const FONT = 'Georgia, "Times New Roman", "DejaVu Serif", serif';
    const SANS = '"Helvetica Neue", Arial, "DejaVu Sans", sans-serif';
    const TXT = {
      city: { font: `15px ${FONT}`, color: ST.ink }, base: { font: `italic 15px ${FONT}`, color: ST.ink }, island: { font: `14px ${FONT}`, color: ST.ink },
      region: { font: `600 14px ${FONT}`, color: 'rgba(58,46,34,0.82)', spacing: 3 }, sea: { font: `italic 17px ${FONT}`, color: 'rgba(52,80,98,0.85)', spacing: 2, halo: 0.35 },
      ocean: { font: `italic 30px ${FONT}`, color: 'rgba(52,80,98,0.5)', spacing: 6, halo: 0 }, note: { font: `italic 13px ${FONT}`, color: ST.ink },
      sub: { font: `italic 12px ${FONT}`, color: 'rgba(43,35,26,0.9)' }, tick: { font: `600 12px ${SANS}`, color: ST.jp },
      jp: { font: `600 14px ${FONT}`, color: ST.jp }, jpsub: { font: `italic 12px ${FONT}`, color: ST.jp }, us: { font: `600 14px ${FONT}`, color: ST.us }, ussub: { font: `italic 12px ${FONT}`, color: ST.us },
      time: { font: `700 14px ${SANS}`, color: ST.jp }, scale: { font: `12px ${SANS}`, color: ST.ink }, stage: { font: `italic 600 14px ${FONT}`, color: '#7c2418' },
    };
    const text = (kind, str, sub, subKind) => lb.text(sub ? [{ ...TXT[kind], text: str }, { ...TXT[subKind || 'sub'], text: sub }] : [{ ...TXT[kind], text: str }], ST.paper);
    // glyphs (drawn once into the atlas; size in px at 1080p)
    const G = {
      dot: lb.glyph('dot', 9, (c, s) => { c.fillStyle = ST.paper; c.beginPath(); c.arc(s / 2, s / 2, s * 0.42, 0, 7); c.fill(); c.fillStyle = ST.ink; c.beginPath(); c.arc(s / 2, s / 2, s * 0.27, 0, 7); c.fill(); }),
      ring: lb.glyph('ring', 12, (c, s) => { c.fillStyle = ST.paper; c.beginPath(); c.arc(s / 2, s / 2, s * 0.44, 0, 7); c.fill(); c.strokeStyle = ST.ink; c.lineWidth = s * 0.13; c.beginPath(); c.arc(s / 2, s / 2, s * 0.28, 0, 7); c.stroke(); }),
      tick: lb.glyph('tick', 9, (c, s) => { c.fillStyle = ST.paper; c.beginPath(); c.arc(s / 2, s / 2, s * 0.44, 0, 7); c.fill(); c.fillStyle = ST.jp; c.beginPath(); c.arc(s / 2, s / 2, s * 0.28, 0, 7); c.fill(); }),
      fleet: lb.glyph('fleet', 22, (c, s) => { c.fillStyle = ST.paper; c.beginPath(); c.arc(s / 2, s / 2, s * 0.46, 0, 7); c.fill(); c.fillStyle = ST.jp; c.beginPath(); c.arc(s / 2, s / 2, s * 0.25, 0, 7); c.fill(); c.strokeStyle = ST.jp; c.lineWidth = s * 0.07; c.beginPath(); c.arc(s / 2, s / 2, s * 0.38, 0, 7); c.stroke(); }),
      us: lb.glyph('us', 18, (c, s) => { const h = s / 2; c.fillStyle = ST.paper; c.beginPath(); c.moveTo(h, 0); c.lineTo(s, h); c.lineTo(h, s); c.lineTo(0, h); c.closePath(); c.fill(); c.fillStyle = ST.us; c.beginPath(); c.moveTo(h, s * 0.17); c.lineTo(s * 0.83, h); c.lineTo(h, s * 0.83); c.lineTo(s * 0.17, h); c.closePath(); c.fill(); }),
      burst: lb.glyph('burst', 22, (c, s) => { const h = s / 2; const star = (r0, r1, st) => { c.beginPath(); for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2, r = i % 2 ? r0 : r1; c[i ? 'lineTo' : 'moveTo'](h + Math.cos(a) * r, h + Math.sin(a) * r); } c.closePath(); c.fillStyle = st; c.fill(); }; star(s * 0.3, s * 0.49, ST.paper); star(s * 0.2, s * 0.4, ST.jp); }),
      arrow: lb.glyph('arrow', 16, (c, s) => { const tri = (m, st) => { c.beginPath(); c.moveTo(s - m * 0.4, s / 2); c.lineTo(m, m * 1.2); c.lineTo(m + s * 0.2, s / 2); c.lineTo(m, s - m * 1.2); c.closePath(); c.fillStyle = st; c.fill(); }; tri(0.5, ST.paper); tri(2.6, ST.jp); }),
      arrow2: lb.glyph('arrow2', 16, (c, s) => { const tri = (m, st) => { c.beginPath(); c.moveTo(s - m * 0.4, s / 2); c.lineTo(m, m * 1.2); c.lineTo(m + s * 0.2, s / 2); c.lineTo(m, s - m * 1.2); c.closePath(); c.fillStyle = st; c.fill(); }; tri(0.5, ST.paper); tri(2.6, ST.jp2); }),
    };
    const place = (g, lat, lon, a, extra = {}) => lb.add({ rect: g, lat, lon, a, ...extra });
    // every text label keeps out of the running date block and the film's subtitle band (LabelBatch.setKeepOut)
    const label = (rect, lat, lon, a, o = {}) => lb.add({ rect, lat, lon, a, align: o.align || 'left', dx: o.dx || 0, dy: o.dy || 0, gap: o.gap == null ? 9 : o.gap, pos: o.pos, avoid: o.avoid !== false });
    const head = { lat: 0, lon: 0 };
    const screenRot = (trackAt) => (S) => { const p = trackAt(S); if (!p) return 0; const q = L.gcDestination(p.lat, p.lon, p.courseDeg, 12); const a = L.projectLL(this.camera, p.lat, p.lon, R), b = L.projectLL(this.camera, q.lat, q.lon, R); return Math.atan2((b.y - a.y) / this.camera.aspect, b.x - a.x); };
    void head;

    // ---- places ----
    for (const p of D.places) {
      const a = (S) => { const e = S.L.places; return e && p.sets.some((s) => e.cfg.sets.includes(s)) ? e.a : 0; };
      const kind = p.id === 's_pacific' ? 'ocean' : p.kind;
      const pointLike = p.kind === 'city' || p.kind === 'base' || p.kind === 'island';
      if (pointLike) place(p.kind === 'city' ? G.dot : G.ring, p.lat, p.lon, a);
      label(text(kind, p.name, p.sub), p.lat, p.lon, a, { align: p.align || (pointLike ? 'left' : 'center'), dx: p.dx, dy: p.dy, gap: pointLike ? 8 : 0 });
    }
    label(text('note', 'Date Line'), 12.0, 180, (S) => A(S, 'graticule') * (S.cam.alt > 0.7 ? 0.8 : 0), { align: 'left', gap: 5 });

    // ---- territory notes ----
    for (const n of D.territory.labels) label(text('stage', n.text), n.lat, n.lon, (S) => (S.L.territory && S.L.territory.cfg.notes ? S.stages[n.stage] : 0), { align: n.align, dx: n.dx, dy: n.dy, gap: 4 });

    // ---- the voyage ----
    const tr = (S) => S.L.track;
    const appr = V.approach.line(0.4);
    const rApproach = rb.add({ ll: appr.ll, cum: appr.cum, color: ST.jp, width: 3.2 });
    // the launch / recovery manoeuvres are dead-reckoned legs with instant turns: draw them with rounded corners (+-6 min mean)
    const strike = { ll: [], cum: [] };
    for (let t = V.strike.t0; t <= V.strike.t1 + 1; t += 60) {
      let la = 0, lo = 0, n = 0;
      for (let k = -6; k <= 6; k++) { const q = V.strike.at(clamp(t + k * 60, V.strike.t0, V.strike.t1)); la += q.lat; lo += q.lon; n++; }
      strike.ll.push([la / n, lo / n]); strike.cum.push(V.strike.at(t).cumNm);
    }
    const rStrike = rb.add({ ll: strike.ll, cum: strike.cum, color: ST.jp, width: 2.4 });
    const trackHead = (S) => { const e = tr(S); return e ? clamp(e.t, V.approach.t0, e.cfg.strike ? V.strike.t1 : V.approach.t1) : V.approach.t0; };
    rApproach.set = (S) => { const e = tr(S); if (!e) return [0, 0, 0]; return e.cfg.ghost ? [0, 1, e.a * 0.4] : [0, V.approach.at(Math.min(trackHead(S), V.approach.t1)).cumNm / V.approach.totalNm, e.a]; };
    rStrike.set = (S) => { const e = tr(S); if (!e || !e.cfg.strike || e.t <= V.strike.t0) return [0, 0, 0]; return [0, V.strike.at(trackHead(S)).cumNm / Math.max(V.strike.totalNm, 1e-6), e.a]; };
    for (const tk of V.ticks) {
      const a = (S) => { const e = tr(S); return e && e.cfg.ticks && !e.cfg.ghost ? e.a * smoothstep(tk.t - 5400, tk.t, e.t) : 0; };
      place(G.tick, tk.lat, tk.lon, a);
      label(text('tick', tk.label), tk.lat, tk.lon, a, { align: 'center', dy: tk.t < T('1941-12-03 00:00') ? -15 : 0, dx: tk.t < T('1941-12-03 00:00') ? 0 : 30, gap: 0 });
    }
    const note = (t, lat, lon, str, sub, o) => label(text('jp', str, sub, 'jpsub'), lat, lon, (S) => { const e = tr(S); return e && e.cfg.ticks && !e.cfg.ghost ? e.a * smoothstep(t - 3600, t + 3600, e.t) : 0; }, o);
    note(V.approach.t0, 42.1, 150.6, D.voyage.sortie.label, D.voyage.sortie.sub, { align: 'center', gap: 0 });
    note(T('1941-12-02 00:30'), 42.331, -174.755, "'Climb Mount Niitaka'", '2 December: the order to attack', { align: 'center', dy: 34, gap: 0 });
    note(T('1941-12-03 08:30'), 42.0, -170.0, 'Turn south-east', '3 December, 42° N 170° W', { align: 'left', dx: 6, dy: -22 });
    note(T('1941-12-06 11:30'), 32.711, -158.07, 'Run-in at 24 knots', 'from 11:30, 6 December', { align: 'left', dx: 44, dy: 22 });
    const launchA = (S) => { const e = tr(S); const w = S.L.waves; return Math.max(e && !e.cfg.ghost ? e.a * smoothstep(V.launch.t - 1800, V.launch.t, e.t) : 0, w ? w.a : 0); };
    place(G.tick, V.launch.lat, V.launch.lon, launchA);
    label(text('jp', 'Launch point', '06:00, 7 December: about 230 nautical miles north of Oahu', 'jpsub'), V.launch.lat, V.launch.lon, launchA, { align: 'left', dx: 8, dy: -18 });
    const fleetPos = (S) => { const w = S.L.withdrawal, e = tr(S); if (w && w.t > V.tWithdraw) return V.all.at(w.t); return V.all.at(e ? trackHead(S) : V.approach.t0); };
    lb.add({ rect: G.fleet, lat: 0, lon: 0, a: (S) => { const e = tr(S), w = S.L.withdrawal; return Math.max(e && e.cfg.marker ? e.a : 0, w ? w.a : 0); }, pos: fleetPos });

    // ---- withdrawal and return ----
    const wd = (S) => S.L.withdrawal;
    const wl = V.withdrawal.line(0.2), rl = V.ret.line(0.5);
    const rWd = rb.add({ ll: wl.ll, cum: wl.cum, color: ST.jp, width: 3.0 });
    const rRet = rb.add({ ll: rl.ll, cum: rl.cum, color: ST.jp, width: 2.6, dash: 1.1 });
    rWd.set = (S) => { const e = wd(S); return e ? [0, V.withdrawal.at(e.t).cumNm / V.withdrawal.totalNm, e.a] : [0, 0, 0]; };
    rRet.set = (S) => { const e = wd(S); return e && e.t > V.ret.t0 ? [0, V.ret.at(e.t).cumNm / V.ret.totalNm, e.a] : [0, 0, 0]; };
    const wk = D.voyage.wakeDetachment, tDet = D.voyage.return.find((p) => p.detach === 'wake').t;
    const wkArc = L.bowedArc(wk.from, wk.to, -0.06, 30);
    const rWake = rb.add({ ll: wkArc, color: ST.jp2, width: 2.2, dash: 0.9 });
    const wakeP = (S) => { const e = wd(S); return e ? smoothstep(tDet, tDet + 4 * 86400, e.t) : 0; };
    rWake.set = (S) => [0, wakeP(S), wd(S) ? wd(S).a : 0];
    lb.add({ rect: G.arrow2, lat: 0, lon: 0, a: (S) => (wd(S) && wakeP(S) > 0.03 ? wd(S).a : 0), pos: (S) => rWake.at(wakeP(S)), rot: screenRot((S) => rWake.at(wakeP(S))) });
    const wdNote = (t, lat, lon, kind, str, sub, o) => label(text(kind, str, sub, kind === 'jp' ? 'jpsub' : 'sub'), lat, lon, (S) => { const e = wd(S); return e ? e.a * smoothstep(t - 7200, t + 7200, e.t) : 0; }, o);
    wdNote(V.tWithdraw, 24.855, -157.229, 'jp', 'Withdrawal ordered 13:30', '7 December: no third strike', { align: 'left', dx: 6, dy: 24 });
    wdNote(tDet + 2 * 86400, 27.5, 164.2, 'jp', 'Soryu, Hiryu to Wake', 'detached 16 December (Tokyo)', { align: 'right', dx: -10 });
    wdNote(V.ret.t1 - 86400, 34.0, 132.4, 'jp', 'Home waters', '23 December', { align: 'left', dx: 10, dy: 34 });
    wdNote(T('1941-12-10 12:00'), 37.6, -174.0, 'note', '(return track schematic)', null, { align: 'center', dy: -16, gap: 0 });
    const mid = D.ops.find((o) => o.id === 'midway');
    if (mid) { const a = (S) => { const e = wd(S); return e ? e.a * smoothstep(mid.t - 3600, mid.t + 3600, e.t) : 0; }; place(G.burst, mid.lat, mid.lon, a); label(text('jp', 'Midway shelled', `${fmtClock(mid.t)}, 7 December`, 'jpsub'), mid.lat, mid.lon, a, { align: 'center', dy: -34, gap: 0 }); }

    // ---- US carriers ----
    const SUB = { enterprise: 'Task Force 8, returning from Wake', lexington: 'Task Force 12, bound for Midway', saratoga: 'at San Diego' };
    for (const c of D.carriers) {
      const trk = L.makeTrack(c.points), t8 = T('08:00');
      const pos = (S) => { const e = S.L.carriers; const src = e && e.cfg.clock && S.L[e.cfg.clock]; return trk.at(src ? clamp(src.t, T('06:18'), T('09:30')) : t8); };
      const a = (S) => A(S, 'carriers');
      lb.add({ rect: G.us, lat: 0, lon: 0, a, pos });
      const lay = { enterprise: { align: 'right', dx: -6, dy: 24 }, lexington: { align: 'left', dx: 8, dy: 8 }, saratoga: { align: 'right', dx: -4, dy: 26 } }[c.id] || { align: 'left', dy: 22 };
      label(text('us', c.name, SUB[c.id], 'ussub'), 0, 0, a, { ...lay, pos });
    }

    // ---- simultaneous operations ----
    const ops = (S) => S.L.ops;
    for (const o of D.ops) {
      const lay = OP_LAYOUT[o.id] || {};
      const lead = (S) => (ops(S).t1 - ops(S).t0) * 0.07;
      const hit = (S) => { const e = ops(S); return e ? e.a * smoothstep(o.t - 600, o.t + 600, e.t) : 0; };
      if (o.from) {
        const arc = o.from.via ? L.densify([[o.from.lat, o.from.lon], ...o.from.via, [o.lat, o.lon]], 0.5) : L.bowedArc([o.from.lat, o.from.lon], [o.lat, o.lon], 0.1, 28);
        const r = rb.add({ ll: arc, color: ST.jp, width: 2.6 });
        const prog = (S) => { const e = ops(S); return e ? smoothstep(o.t - lead(S), o.t, e.t) : 0; };
        r.set = (S) => [0, prog(S), ops(S) ? ops(S).a * 0.95 : 0];
        lb.add({ rect: G.arrow, lat: 0, lon: 0, a: (S) => (ops(S) && prog(S) > 0.04 ? ops(S).a : 0), pos: (S) => r.at(prog(S)), rot: screenRot((S) => r.at(prog(S))) });
      }
      place(o.minor ? G.tick : G.burst, o.lat, o.lon, hit);
      label(lb.text([{ ...TXT.time, text: o.tHST }, { ...(o.minor ? TXT.note : TXT.jp), text: `  ${o.label}`, inline: true }], ST.paper), o.lat, o.lon, hit, { align: lay.align || 'left', dx: lay.dx, dy: lay.dy, gap: 12 });
    }

    // ---- the two waves, the radar, the scale ----
    const wv = (S) => S.L.waves;
    D.waves.forEach((w, i) => {
      const trk = L.makeTrack(w.points), ln = trk.line(0.05), colr = i ? ST.jp2 : ST.jp;
      const r = rb.add({ ll: ln.ll, cum: ln.cum, color: colr, width: 3.0 });
      const pr = (S) => (wv(S) ? trk.at(wv(S).t).cumNm / trk.totalNm : 0);
      r.set = (S) => [0, pr(S), wv(S) ? wv(S).a : 0];
      lb.add({ rect: i ? G.arrow2 : G.arrow, lat: 0, lon: 0, a: (S) => (wv(S) && pr(S) > 0.01 ? wv(S).a : 0), pos: (S) => trk.at(wv(S) ? wv(S).t : trk.t0), rot: screenRot((S) => trk.at(wv(S) ? wv(S).t : trk.t0)) });
      const m = trk.at(trk.t0 + (trk.t1 - trk.t0) * 0.3);
      label(text('jp', w.label.replace(' - ', ': '), `${w.sub}, over Pearl Harbor ${fmtClock(w.attackT)}`, 'jpsub'), m.lat, m.lon, (S) => (wv(S) ? wv(S).a * smoothstep(trk.t0, trk.t0 + 600, wv(S).t) : 0), { align: i ? 'left' : 'right', dx: i ? 10 : -10 });
    });
    const rd = D.radar, ring = L.rangeRing(rd.lat, rd.lon, rd.ringMi / L.MI_PER_NM, 160);
    const rRing = rb.add({ ll: ring, color: ST.us, width: 2.0, dash: 0.16 });
    rRing.set = (S) => [0, 1, A(S, 'radar') * 0.9];
    place(G.us, rd.lat, rd.lon, (S) => A(S, 'radar'));
    const rl2 = L.gcDestination(rd.lat, rd.lon, 296, rd.ringMi / L.MI_PER_NM);
    label(text('us', rd.label, 'range ring 132 miles: the 07:02 plot', 'ussub'), rl2.lat, rl2.lon, (S) => A(S, 'radar'), { align: 'right', dx: -4, dy: -6 });
    const w1 = L.makeTrack(D.waves[0].points), pc = w1.at(rd.firstPlot.t);
    const contactA = (S) => (wv(S) ? A(S, 'radar') * smoothstep(rd.firstPlot.t - 120, rd.firstPlot.t + 120, wv(S).t) : 0);
    place(G.burst, pc.lat, pc.lon, contactA);
    label(lb.text([{ ...TXT.time, color: ST.us, text: '07:02' }, { ...TXT.us, text: '  radar contact', inline: true }], ST.paper), pc.lat, pc.lon, contactA, { align: 'left', dx: 6 });
    // distance scale: a geographic bar along a parallel, ticks every `step` nm (position / length from the layer config)
    this._scale = { ribbons: [], labels: [] };
    const sc = L.VIEWS.hawaii_approach.layers.scale, kLon = 1 / (60 * Math.cos(sc.lat * DEG));
    const bar = []; for (let d = 0; d <= sc.nm + 1e-6; d += sc.step / 5) bar.push([sc.lat, sc.lon + d * kLon]);
    rb.add({ ll: bar, color: ST.ink, width: 2.0 }).set = (S) => [0, 1, A(S, 'scale')];
    for (let d = 0; d <= sc.nm + 1e-6; d += sc.step) {
      rb.add({ ll: [[sc.lat, sc.lon + d * kLon], [sc.lat + 0.11, sc.lon + d * kLon]], color: ST.ink, width: 2.0 }).set = (S) => [0, 1, A(S, 'scale')];
      label(text('scale', d === sc.nm ? `${d} nautical miles` : String(d)), sc.lat + 0.11, sc.lon + d * kLon, (S) => A(S, 'scale'), { align: d === sc.nm ? 'left' : 'center', dy: -12, dx: d === sc.nm ? -14 : 0, gap: 0 });
    }

    lb.build(); rb.build();
    this.scene.add(rb.mesh, lb.mesh);
    // ---- running date / clock (screen anchored, its own small texture) ----
    const cl = (this.clock = new LabelBatch(R, this.shared, { width: 1024, height: 128, scale: 2, dynamic: true }));
    this._clockSlot = cl.add({ rect: { x: 0, y: 0, w: 1024, h: 128, wRef: 512, hRef: 64, glyph: false }, screen: true, lat: 0, lon: 0, a: (S) => A(S, 'clock'), align: 'left', gap: 0 });
    cl.build(); cl.mesh.renderOrder = 7; this.scene.add(cl.mesh);
    this._clockFonts = { l1: `600 19px ${FONT}`, l2: `italic 15px ${FONT}` };
    this._clockText = '';
    this.layerInfo = { labels: lb.count, ribbons: rb.count, atlasUsed: lb.used() };
  },

  _apply(app, spec) {
    const S = L.evalView(spec, this.voyage);
    S.stages = L.territoryStages(S.L.territory);
    this.state = S;
    const size = app.renderer.getDrawingBufferSize(this.shared.uMapRes.value);
    const aspect = size.x / Math.max(1, size.y);
    L.placeCamera(this.camera, S.cam, R, aspect);
    this.shared.uMapGain.value = this._gain(app);
    this.shared.uPx.value = size.y / 1080;
    this.shared.uLabelPx.value = (size.y / 1080) * MAP_STYLE.labelScale;
    this.shared.uPxWorld.value = (2 * Math.tan((S.cam.fov * DEG) / 2)) / size.y;
    for (const m of [this.matSea, this.matLand]) { m.uniforms.uStage.value.set(S.stages[0], S.stages[1], S.stages[2], S.stages[3]); m.uniforms.uStage4.value = S.stages[4]; }
    const g = S.L.graticule, fine = g && g.cfg.step === 1;
    this.grat10.visible = !!g && !fine; this.grat1.visible = !!g && fine; this.dateLine.visible = !!g && S.cam.alt > 0.7;
    if (g) { this.grat10.material.uniforms.uAlpha.value = MAP_STYLE.graticuleAlpha * g.a; this.grat1.material.uniforms.uAlpha.value = MAP_STYLE.graticuleAlpha * 0.8 * g.a; }
    // running clock
    const c = S.L.clock;
    if (c && c.a > 0.001) {
      const src = S.L[c.cfg.from] || S.L.track || S.L.ops || S.L.waves || S.L.withdrawal;
      const tt = src && src.t != null ? src.t : app.time.sim;
      const txt = L.clockText(c.cfg.time === false ? tt : Math.floor(tt / 60) * 60, c.cfg.time !== false);
      const key = `${txt.line1}|${txt.line2}`;
      if (key !== this._clockText) {
        this._clockText = key;
        this.clock.redraw((ctx, s) => {
          ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
          const draw = (str, font, y, colr) => { ctx.font = font.replace(/(\d+)px/, (m, n) => `${n * s}px`); ctx.strokeStyle = 'rgba(239,230,208,0.85)'; ctx.lineWidth = 4 * s; ctx.strokeText(str, 6 * s, y * s); ctx.fillStyle = colr; ctx.fillText(str, 6 * s, y * s); };
          draw(txt.line1, this._clockFonts.l1, 26, MAP_STYLE.ink); draw(txt.line2, this._clockFonts.l2, 50, 'rgba(43,35,26,0.92)');
          let w = 0;
          for (const [str, font] of [[txt.line1, this._clockFonts.l1], [txt.line2, this._clockFonts.l2]]) { ctx.font = font.replace(/(\d+)px/, (m, n) => `${n * s}px`); w = Math.max(w, ctx.measureText(str).width / s); }
          this._clockW = 6 + w;
        });
      }
      const at = spec.clock && typeof spec.clock === 'object' ? spec.clock : c.cfg;
      this._clockSlot.ndc = [at.x == null ? -0.93 : at.x, at.y == null ? 0.74 : at.y];
    }
    // keep-out zones for the text labels (NDC): the running date block and, in the film, the subtitle band (reserved for the
    // whole shot, not only while a line is spoken, so labels do not blink between lines)
    const keep = this._keep || (this._keep = []);
    keep.length = 0;
    const lp = this.shared.uLabelPx.value;
    if (c && c.a > 0.001 && this._clockSlot.ndc) {
      const n = this._clockSlot.ndc, sx = (2 * lp) / size.x, sy = (2 * lp) / size.y;
      keep.push({ x0: n[0] - 8 * sx, x1: n[0] + ((this._clockW || 300) + 14) * sx, y0: n[1] - 62 * sy, y1: n[1] + 4 * sy });
    }
    const dir = app.time && app.time.mode === 'doc' ? app.getSystem('director') : null;
    if (dir && dir.state) {
      const cw = (app.canvas && app.canvas.clientWidth) || size.x, ch = (app.canvas && app.canvas.clientHeight) || size.y;
      const FL = filmLayout(cw, ch, { lbx: letterboxPx(cw, ch, +dir.state.letterbox || 0), barPx: 0, narr: true });
      const half = Math.min(cw * 0.45, FL.em * 1.42 * 17.5);
      keep.push({ x0: -2 * half / cw, x1: 2 * half / cw, y0: -1 + (2 * (FL.subsBottom - 0.3 * FL.em)) / ch, y1: -1 + (2 * (FL.bandTop + 0.3 * FL.em)) / ch });
    }
    this.labels.setKeepOut(this.camera, keep);
    this.ribbons.update(S);
    this.labels.update(S);
    this.clock.update(S);
  },

  // ------------------------------------------------------------------------------------------------------------
  // B. tactical overlays in the 3D world
  // ------------------------------------------------------------------------------------------------------------
  _buildOverlay(app) {
    this.overlay = { routes: null, mode: 'all', width: 7, opacity: 0.92, from: null, to: null };
    this.overlayInfo = { groups: 0, source: null, vertices: 0 };
    this.overlayUniforms = { uMapGain: this.shared.uMapGain, uOvRes: { value: new THREE.Vector2(1920, 1080) }, uOvPxWorld: { value: 0.001 }, uWidth: { value: 5 }, uOpacity: { value: 0.9 }, uMode: { value: 0 }, uNow: { value: 0 }, uFlow: { value: 0 } };
    this.overlayMesh = new THREE.Mesh(new THREE.BufferGeometry(), makeOverlayMaterial(this.overlayUniforms));
    this.overlayMesh.frustumCulled = false; this.overlayMesh.renderOrder = 900; this.overlayMesh.visible = false; this.overlayMesh.name = 'map-route-overlay';
    app.world.add(this.overlayMesh);
    this._overlayPlan = null;
  },
  _rebuildOverlay() {
    const app = this.app, sel = this.overlay.routes;
    const routes = L.overlayRoutes(app.plan, this.data, sel, { from: this.overlay.from, to: this.overlay.to });
    this._overlayPlan = app.plan || null;
    this.overlayMesh.geometry.dispose();
    this.overlayMesh.geometry = buildOverlayGeometry(routes, (r) => col(OVERLAY_COLORS[r.role] || OVERLAY_COLORS.other), SIM_EPOCH);
    this.overlayMesh.visible = routes.length > 0;
    this.overlayInfo = { groups: routes.length, source: routes.length ? routes[0].source : null, vertices: routes.reduce((s, r) => s + r.pts.length * 2, 0), ids: routes.map((r) => r.id) };
  },
  _updateOverlay(app) {
    const o = this.overlay;
    if (o.routes && app.plan !== this._overlayPlan) this._rebuildOverlay();          // the plan arrived (or changed) after setOverlay
    const m = this.overlayMesh;
    if (!m.visible) return;
    const u = this.overlayUniforms, size = app.renderer.getDrawingBufferSize(u.uOvRes.value);
    u.uOvPxWorld.value = (2 * Math.tan((app.camera.fov * DEG) / 2)) / Math.max(1, size.y);
    u.uWidth.value = o.width * (size.y / 1080); u.uOpacity.value = o.opacity;
    u.uMode.value = o.mode === 'flown' ? 1 : o.mode === 'dim' ? 2 : 0;
    u.uNow.value = app.time.sim - SIM_EPOCH; u.uFlow.value = app.time.visual;
    if (!this.active) u.uMapGain.value = this._gain(app);
  },
};
