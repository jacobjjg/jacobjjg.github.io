// MAP - draw-call batching helpers: one mesh for every ribbon on the globe, one for every label / marker (canvas atlas),
// and the camera-facing route ribbons of the tactical overlay.  Rendering only (needs a DOM canvas for the atlas).
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END_NOFOG } from '../../core/atmosphere.js';
import { llToVec, gcBearing } from './logic.js';

// ---------------------------------------------------------------------------------------------------------------
// Display-referred output.  The map is authored in display colours (sRGB hex).  Whoever tone-maps afterwards
// (the renderer or the post system) applies exposure and THREE's ACES filmic curve; mapOut() applies the exact
// inverse, so the colour on screen is the colour authored, at any time of day.  uMapGain = 0.6 / exposure.
// ---------------------------------------------------------------------------------------------------------------
const inM = new THREE.Matrix3().set(0.59719, 0.35458, 0.04823, 0.07600, 0.90834, 0.01566, 0.02840, 0.13383, 0.83777).invert();
const outM = new THREE.Matrix3().set(1.60475, -0.53108, -0.07367, -0.10208, 1.10813, -0.00605, -0.00327, -0.07276, 1.07602).invert();
const m3 = (m) => `mat3(${m.elements.map((x) => x.toFixed(7)).join(', ')})`;
export const MAP_OUT = /* glsl */`
uniform float uMapGain;
vec3 mapInvFit(vec3 y){ y = clamp(y, 0.0, 0.97); vec3 A = 0.983729 * y - 1.0, B = 0.4329510 * y - 0.0245786, C = 0.238081 * y + 0.000090537; return (-B - sqrt(max(B * B - 4.0 * A * C, 0.0))) / (2.0 * A); }
vec3 mapOut(vec3 c){ return max(${m3(inM)} * mapInvFit(${m3(outM)} * c), 0.0) * uMapGain; }
`;

// ---------------------------------------------------------------------------------------------------------------
// Ribbons on the globe: screen-constant width, per-path reveal window, alpha, colour and dash through uniform arrays.
// ---------------------------------------------------------------------------------------------------------------
export class RibbonBatch {
  constructor(R, shared, maxPaths = 48) { this.R = R; this.shared = shared; this.max = maxPaths; this.paths = []; this.mesh = null; }
  get count() { return this.paths.length; }
  /**
   * @param {{ ll: number[][], cum?: number[], color: string, width: number, dash?: number }} o   ll = [[lat, lon], ...] (already densified);
   *   cum = running length per vertex in any unit (default: arc degrees); width px at 1080p; dash = period in arc degrees (0 = solid)
   * @returns handle { index, set: (S) => [head0, head1, alpha]  (assign it), at(f) -> { lat, lon, courseDeg } }
   */
  add(o) {
    if (this.paths.length >= this.max) throw new Error('RibbonBatch: too many paths');
    const n = o.ll.length, deg = [0];
    const a = new THREE.Vector3(), b = new THREE.Vector3();
    for (let i = 1; i < n; i++) { llToVec(o.ll[i - 1][0], o.ll[i - 1][1], 1, a); llToVec(o.ll[i][0], o.ll[i][1], 1, b); deg.push(deg[i - 1] + (a.angleTo(b) * 180) / Math.PI); }
    const cum = o.cum || deg, total = cum[n - 1] || 1;
    const h = {
      index: this.paths.length, ll: o.ll, deg, param: cum.map((c) => c / total), color: new THREE.Color(o.color), width: o.width, dash: o.dash || 0, set: null,
      at(f) {
        const p = this.param; let i = 0;
        f = Math.min(Math.max(f, 0), 1);
        while (i + 2 < p.length && p[i + 1] < f) i++;
        const k = p[i + 1] > p[i] ? (f - p[i]) / (p[i + 1] - p[i]) : 0, A = this.ll[i], B = this.ll[Math.min(i + 1, this.ll.length - 1)];
        return { lat: A[0] + (B[0] - A[0]) * k, lon: A[1] + (((B[1] - A[1] + 540) % 360) - 180) * k, courseDeg: gcBearing(A[0], A[1], B[0], B[1]) };
      },
    };
    this.paths.push(h);
    return h;
  }
  build() {
    const R = this.R;
    let nv = 0, ni = 0;
    for (const p of this.paths) { nv += p.ll.length * 2; ni += (p.ll.length - 1) * 6; }
    const pos = new Float32Array(nv * 3), prev = new Float32Array(nv * 3), next = new Float32Array(nv * 3), info = new Float32Array(nv * 4), idx = new Uint32Array(ni);
    const v = new THREE.Vector3();
    let o = 0, io = 0;
    for (const p of this.paths) {
      const n = p.ll.length, base = o;
      const P = p.ll.map((q) => llToVec(q[0], q[1], R, new THREE.Vector3()));
      for (let i = 0; i < n; i++) {
        const a = P[Math.max(i - 1, 0)], b = P[Math.min(i + 1, n - 1)];
        for (let s = 0; s < 2; s++) {
          v.copy(P[i]); pos.set([v.x, v.y, v.z], o * 3); prev.set([a.x, a.y, a.z], o * 3); next.set([b.x, b.y, b.z], o * 3);
          info.set([s ? 1 : -1, p.param[i], p.deg[i], p.index], o * 4); o++;
        }
        if (i < n - 1) { const k = base + i * 2; idx.set([k, k + 1, k + 2, k + 1, k + 3, k + 2], io); io += 6; }
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPrev', new THREE.BufferAttribute(prev, 3));
    g.setAttribute('aNext', new THREE.BufferAttribute(next, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const NP = this.max;
    this.uPA = Array.from({ length: NP }, () => new THREE.Vector4(0, 0, 0, 2));
    this.uPB = Array.from({ length: NP }, () => new THREE.Vector4(1, 1, 1, 0));
    this.paths.forEach((p) => { this.uPA[p.index].w = p.width; this.uPB[p.index].set(p.color.r, p.color.g, p.color.b, p.dash); });
    const mat = new THREE.ShaderMaterial({
      fog: false, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      uniforms: { ...this.shared, uPA: { value: this.uPA }, uPB: { value: this.uPB } },
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec3 aPrev; attribute vec3 aNext; attribute vec4 aInfo;
        uniform vec4 uPA[${NP}]; uniform vec4 uPB[${NP}]; uniform float uPx, uPxWorld;
        varying vec4 vA; varying vec4 vC; varying vec4 vH;
        void main(){
          int i = int(aInfo.w + 0.5);
          vec4 pa = uPA[i];
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          vec3 tp = (modelViewMatrix * vec4(aPrev, 1.0)).xyz, tn = (modelViewMatrix * vec4(aNext, 1.0)).xyz;
          vec3 side = normalize(cross(normalize(tn - tp + vec3(1e-5, 0.0, 0.0)), normalize(mv.xyz)));
          float halfPx = pa.w * uPx * 0.5 + 1.0;
          float facing = dot(normalize(position), normalize(cameraPosition - position));
          mv.xyz += side * aInfo.x * halfPx * uPxWorld * (-mv.z);
          gl_Position = projectionMatrix * mv;
          vA = vec4(aInfo.y, aInfo.z, aInfo.x * halfPx, halfPx - 1.0);
          vC = uPB[i]; vH = vec4(pa.x, pa.y, pa.z, facing);
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${MAP_OUT}
        varying vec4 vA; varying vec4 vC; varying vec4 vH;
        void main(){
          ${FRAG_BEGIN}
          if (vH.w < 0.0) discard;
          float on = step(vH.x, vA.x) * step(vA.x, vH.y);
          if (vC.a > 0.0) on *= step(fract(vA.y / vC.a), 0.56);
          float a = vH.z * on * smoothstep(vA.w + 0.9, vA.w - 0.6, abs(vA.z)) * smoothstep(0.0, 0.2, vH.w);
          if (a < 0.004) discard;
          gl_FragColor = vec4(mapOut(vC.rgb), a);
          ${FRAG_END_NOFOG}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 4; this.mesh.name = 'map-ribbons';
    return this.mesh;
  }
  update(S) {
    let any = false;
    for (const p of this.paths) {
      const r = p.set ? p.set(S) : [0, 1, 1], u = this.uPA[p.index];
      u.x = r[0]; u.y = r[1]; u.z = r[2];
      if (r[2] > 0.002 && r[1] > r[0]) any = true;
    }
    this.mesh.visible = any;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Labels and markers: canvas atlas + one quad per entry, anchored to a point of the globe (or to the screen).
// ---------------------------------------------------------------------------------------------------------------
const _ndc = new THREE.Vector3();
export class LabelBatch {
  constructor(R, shared, { width = 2048, height = 1024, scale = 2, dynamic = false } = {}) {
    this.R = R; this.shared = shared; this.scale = scale; this.dynamic = dynamic;
    this.canvas = document.createElement('canvas'); this.canvas.width = width; this.canvas.height = height;
    this.ctx = this.canvas.getContext('2d');
    this.entries = []; this._x = 2; this._y = 2; this._row = 0; this._glyphs = new Map(); this._texts = new Map(); this.full = false;
  }
  get count() { return this.entries.length; }
  used() { return +(((this._y + this._row) / this.canvas.height)).toFixed(2); }
  _alloc(w, h) {
    if (this._x + w + 2 > this.canvas.width) { this._x = 2; this._y += this._row + 2; this._row = 0; }
    if (this._y + h + 2 > this.canvas.height) { if (!this.full) console.warn('[map] label atlas is full'); this.full = true; return { x: 0, y: 0 }; }
    const r = { x: this._x, y: this._y };
    this._x += w + 2; this._row = Math.max(this._row, h);
    return r;
  }
  /** segs: [{ text, font ('600 14px Georgia'), color, spacing (px), halo (0..1), inline (continue the previous line) }]. */
  text(segs, paper = '#efe6d0') {
    const key = JSON.stringify(segs);
    if (this._texts.has(key)) return this._texts.get(key);
    const ctx = this.ctx, s = this.scale, pad = 4 * s;
    const rows = [];
    for (const g of segs) { if (g.inline && rows.length) rows[rows.length - 1].push(g); else rows.push([g]); }
    const fontOf = (g) => g.font.replace(/(\d+(?:\.\d+)?)px/, (m, n) => `${n * s}px`), sizeOf = (g) => parseFloat(g.font.match(/(\d+(?:\.\d+)?)px/)[1]) * s;
    const setSp = (g) => { if ('letterSpacing' in ctx) ctx.letterSpacing = `${(g.spacing || 0) * s}px`; };
    let W = 0, H = 0;
    const lay = rows.map((row) => {
      let w = 0, h = 0;
      const xs = row.map((g) => { ctx.font = fontOf(g); setSp(g); const x = w; w += ctx.measureText(g.text).width; h = Math.max(h, sizeOf(g) * 1.28); return x; });
      const y = H; H += h; W = Math.max(W, w);
      return { row, xs, y, h, w };
    });
    W = Math.ceil(W + pad * 2); H = Math.ceil(H + pad * 2);
    const at = this._alloc(W, H);
    ctx.save(); ctx.translate(at.x, at.y); ctx.textBaseline = 'alphabetic'; ctx.lineJoin = 'round';
    for (const pass of [0, 1]) for (const l of lay) l.row.forEach((g, i) => {
      ctx.font = fontOf(g); setSp(g);
      const x = pad + l.xs[i], y = pad + l.y + l.h * 0.78, halo = g.halo == null ? 0.82 : g.halo;
      if (!pass) { if (halo > 0) { ctx.globalAlpha = halo; ctx.strokeStyle = paper; ctx.lineWidth = 3.4 * s; ctx.strokeText(g.text, x, y); ctx.globalAlpha = 1; } }
      else { ctx.fillStyle = g.color; ctx.fillText(g.text, x, y); }
    });
    ctx.restore();
    if ('letterSpacing' in ctx) ctx.letterSpacing = '0px';
    const rect = { x: at.x, y: at.y, w: W, h: H, wRef: W / s, hRef: H / s, glyph: false };
    this._texts.set(key, rect);
    return rect;
  }
  /** A marker drawn once: draw(ctx, sizeInAtlasPx) with the origin at the glyph's top-left corner. */
  glyph(name, sizeRef, draw) {
    if (this._glyphs.has(name)) return this._glyphs.get(name);
    const s = this.scale, px = Math.ceil(sizeRef * s), at = this._alloc(px, px);
    this.ctx.save(); this.ctx.translate(at.x, at.y); draw(this.ctx, px); this.ctx.restore();
    const rect = { x: at.x, y: at.y, w: px, h: px, wRef: sizeRef, hRef: sizeRef, glyph: true };
    this._glyphs.set(name, rect);
    return rect;
  }
  /**
   * @param {{ rect, lat, lon, a: (S) => number, pos?: (S) => { lat, lon }, rot?: (S) => radians, align?, dx?, dy?, gap?, screen? }} e
   *   dx / dy in px at 1080p (+x right, +y DOWN); screen: anchored to e.ndc = [x, y] instead of the globe
   */
  add(e) { e.index = this.entries.length; this.entries.push(e); return e; }
  build() {
    const n = this.entries.length, W = this.canvas.width, H = this.canvas.height;
    const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), box = new Float32Array(n * 16), uv = new Float32Array(n * 16), anim = new Float32Array(n * 12), idx = new Uint32Array(n * 6);
    const v = new THREE.Vector3();
    this.entries.forEach((e, i) => {
      const r = e.rect;
      let ox, oy = -r.hRef / 2 - (e.dy || 0);
      if (r.glyph || e.align === 'center') ox = -r.wRef / 2 + (e.dx || 0);
      else if (e.align === 'right') ox = -(e.gap == null ? 9 : e.gap) - r.wRef + (e.dx || 0) + 4;
      else ox = (e.gap == null ? 9 : e.gap) + (e.dx || 0) - 4;
      if (e.screen) { ox = 0; oy = -r.hRef; }
      e._ox = ox; e._oy = oy; e._w = r.wRef; e._h = r.hRef;
      llToVec(e.lat, e.lon, this.R, v);
      for (let k = 0; k < 4; k++) {
        const o = i * 4 + k;
        pos.set([v.x, v.y, v.z], o * 3); corner.set([k & 1, k >> 1], o * 2); box.set([ox, oy, r.wRef, r.hRef], o * 4);
        uv.set([r.x / W, (r.y + r.h) / H, (r.x + r.w) / W, r.y / H], o * 4); anim.set([0, 0, e.screen ? 1 : 0], o * 3);
      }
      idx.set([i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2], i * 6);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCorner', new THREE.BufferAttribute(corner, 2)); g.setAttribute('aBox', new THREE.BufferAttribute(box, 4));
    g.setAttribute('aUV', new THREE.BufferAttribute(uv, 4)); g.setAttribute('aAnim', new THREE.BufferAttribute(anim, 3).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const tex = (this.texture = new THREE.CanvasTexture(this.canvas));
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.generateMipmaps = false; tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.premultiplyAlpha = false;
    const mat = new THREE.ShaderMaterial({
      fog: false, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
      uniforms: { ...this.shared, uAtlas: { value: tex } },
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec2 aCorner; attribute vec4 aBox; attribute vec4 aUV; attribute vec3 aAnim;
        uniform vec2 uMapRes; uniform float uLabelPx;
        varying vec2 vUv; varying float vAlpha;
        void main(){
          bool scr = aAnim.z > 0.5;
          vec4 c = scr ? vec4(position.xy, 0.0, 1.0) : projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          vec2 l = aBox.xy + aCorner * aBox.zw;
          float cr = cos(aAnim.y), sr = sin(aAnim.y);
          l = vec2(l.x * cr - l.y * sr, l.x * sr + l.y * cr);
          vec2 px = (c.xy / c.w * 0.5 + 0.5) * uMapRes;
          px += l * uLabelPx;
          gl_Position = vec4((px / uMapRes * 2.0 - 1.0) * c.w, c.z, c.w);
          float facing = scr ? 1.0 : dot(normalize(position), normalize(cameraPosition - position));
          vAlpha = aAnim.x * smoothstep(0.04, 0.16, facing);
          vUv = vec2(mix(aUV.x, aUV.z, aCorner.x), mix(aUV.y, aUV.w, aCorner.y));
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${MAP_OUT}
        uniform sampler2D uAtlas; varying vec2 vUv; varying float vAlpha;
        void main(){ ${FRAG_BEGIN} vec4 t = texture2D(uAtlas, vUv); float a = t.a * vAlpha; if (a < 0.004) discard; gl_FragColor = vec4(mapOut(t.rgb), a); ${FRAG_END_NOFOG} }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 6; this.mesh.name = 'map-labels';
    return this.mesh;
  }
  /** Repaint the whole canvas (dynamic text): fn(ctx, scale). */
  redraw(fn) { this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height); fn(this.ctx, this.scale); this.texture.needsUpdate = true; }
  /**
   * Screen keep-out zones (NDC rectangles { x0, y0, x1, y1 }: the running date block, the film's subtitle band): a label
   * added with `avoid: true` fades out while its box overlaps one (pure function of the camera; set before update()).
   */
  setKeepOut(camera, rects) { this.camera = camera; this.keepOut = rects; }
  _keepFade(e, v) {
    const K = this.keepOut;
    if (!K || !K.length || !this.camera) return 1;
    _ndc.copy(v).applyMatrix4(this.camera.matrixWorldInverse).applyMatrix4(this.camera.projectionMatrix);
    const res = this.shared.uMapRes.value, lp = this.shared.uLabelPx.value, sx = (2 * lp) / res.x, sy = (2 * lp) / res.y;
    const x0 = _ndc.x + e._ox * sx, x1 = x0 + e._w * sx, y0 = _ndc.y + e._oy * sy, y1 = y0 + e._h * sy, area = (x1 - x0) * (y1 - y0);
    let f = 0;
    for (let i = 0; i < K.length; i++) {
      const k = K[i], ox = Math.min(x1, k.x1) - Math.max(x0, k.x0), oy = Math.min(y1, k.y1) - Math.max(y0, k.y0);
      if (ox > 0 && oy > 0) f = Math.max(f, (ox * oy) / Math.max(area, 1e-9));
    }
    return f <= 0 ? 1 : 1 - Math.min(1, f / 0.2) ** 0.5;
  }
  update(S) {
    const g = this.mesh.geometry, pos = g.attributes.position, anim = g.attributes.aAnim, v = this._v || (this._v = new THREE.Vector3());
    if (this.camera) { this.camera.updateMatrixWorld(); this.camera.matrixWorldInverse.copy(this.camera.matrixWorld).invert(); }
    let any = false, moved = false;
    for (const e of this.entries) {
      let a = Math.min(1, Math.max(0, e.a ? e.a(S) : 1));
      const o = e.index * 4;
      if (a > 0.002) {
        if (e.screen) { const n = e.ndc || [0, 0]; for (let k = 0; k < 4; k++) pos.setXYZ(o + k, n[0], n[1], 0); moved = true; }
        else if (e.pos) { const p = e.pos(S); if (p) { llToVec(p.lat, p.lon, this.R, v); for (let k = 0; k < 4; k++) pos.setXYZ(o + k, v.x, v.y, v.z); moved = true; } }
        if (e.avoid && !e.screen) {
          if (!e.pos) llToVec(e.lat, e.lon, this.R, v);
          a *= this._keepFade(e, v);
        }
        if (a > 0.002) any = true;
      }
      const rot = a > 0.002 && e.rot ? e.rot(S) || 1e-4 : 0;
      for (let k = 0; k < 4; k++) { anim.array[(o + k) * 3] = a; anim.array[(o + k) * 3 + 1] = rot; }
    }
    anim.needsUpdate = true; if (moved) pos.needsUpdate = true;
    this.mesh.visible = any;
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Tactical overlay: camera-facing ribbons along 3D routes, constant width in pixels, flowing chevrons, depth tested.
// ---------------------------------------------------------------------------------------------------------------
export function makeOverlayMaterial(uniforms) {
  return new THREE.ShaderMaterial({
    fog: false, depthTest: true, depthWrite: false, transparent: true, side: THREE.DoubleSide, uniforms,
    vertexShader: /* glsl */`${VERT_PARS}
      attribute vec3 aPrev; attribute vec3 aNext; attribute vec4 aInfo; attribute vec3 aColor;
      uniform float uOvPxWorld, uWidth;
      varying vec4 vA; varying vec3 vC; varying float vView;
      void main(){
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vec3 tp = (modelViewMatrix * vec4(aPrev, 1.0)).xyz, tn = (modelViewMatrix * vec4(aNext, 1.0)).xyz;
        vec3 side = normalize(cross(normalize(tn - tp + vec3(1e-4, 0.0, 0.0)), normalize(mv.xyz)));
        float halfPx = uWidth * 0.5 + 1.0;
        vView = length(mv.xyz);
        mv.xyz += side * aInfo.x * halfPx * uOvPxWorld * vView;
        gl_Position = projectionMatrix * mv;
        vA = vec4(aInfo.x * halfPx, aInfo.y, aInfo.z, halfPx - 1.0); vC = aColor;
        ${VERT_END}
      }`,
    fragmentShader: /* glsl */`${FRAG_PARS} ${MAP_OUT}
      uniform float uOvPxWorld, uOpacity, uMode, uNow, uFlow;
      varying vec4 vA; varying vec3 vC; varying float vView;
      void main(){
        ${FRAG_BEGIN}
        float w = abs(vA.x), m = vView * uOvPxWorld;                       // px from the centre line, metres per px here
        float edge = smoothstep(vA.w + 0.9, vA.w - 0.6, w);
        float core = smoothstep(1.4, 0.5, w);
        float lp = log2(max(m * 52.0, 1.0)), n = floor(lp), b = fract(lp);  // chevrons about 50 px long, in octaves of metres
        float x0 = (vA.y + w * m * 1.5) / exp2(n);
        float c0 = step(fract(x0 - uFlow * 0.8), 0.46), c1 = step(fract(x0 * 0.5 - uFlow * 0.4), 0.46);
        float chev = mix(c0, c1, smoothstep(0.5, 0.95, b));
        float a = uOpacity * edge * max(core * 0.62, chev);
        a *= smoothstep(250.0, 1400.0, vView);                              // fade out when the camera is on top of a route
        if (uMode > 0.5) { float flown = 1.0 - smoothstep(uNow - 12.0, uNow + 12.0, vA.z); a *= uMode < 1.5 ? flown : mix(0.25, 1.0, flown); }
        if (a < 0.004) discard;
        gl_FragColor = vec4(mapOut(vC), a);
        ${FRAG_END_NOFOG}
      }`,
  });
}
/** routes: [{ pts: [[x, y, z, t], ...] }] (global metres, sim seconds) -> merged ribbon geometry. */
export function buildOverlayGeometry(routes, colorOf, epoch) {
  let nv = 0, ni = 0;
  for (const r of routes) { nv += r.pts.length * 2; ni += Math.max(0, r.pts.length - 1) * 6; }
  const pos = new Float32Array(nv * 3), prev = new Float32Array(nv * 3), next = new Float32Array(nv * 3), info = new Float32Array(nv * 4), colr = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let o = 0, io = 0;
  for (const r of routes) {
    const c = colorOf(r), n = r.pts.length, base = o;
    let dist = 0;
    for (let i = 0; i < n; i++) {
      const p = r.pts[i], a = r.pts[Math.max(i - 1, 0)], b = r.pts[Math.min(i + 1, n - 1)];
      if (i) dist += Math.hypot(p[0] - a[0], p[1] - a[1], p[2] - a[2]);
      for (let s = 0; s < 2; s++) {
        pos.set([p[0], p[1], p[2]], o * 3); prev.set([a[0], a[1], a[2]], o * 3); next.set([b[0], b[1], b[2]], o * 3);
        info.set([s ? 1 : -1, dist, p[3] - epoch, 0], o * 4); colr.set([c.r, c.g, c.b], o * 3); o++;
      }
      if (i < n - 1) { const k = base + i * 2; idx.set([k, k + 1, k + 2, k + 1, k + 3, k + 2], io); io += 6; }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aPrev', new THREE.BufferAttribute(prev, 3));
  g.setAttribute('aNext', new THREE.BufferAttribute(next, 3)); g.setAttribute('aInfo', new THREE.BufferAttribute(info, 4));
  g.setAttribute('aColor', new THREE.BufferAttribute(colr, 3)); g.setIndex(new THREE.BufferAttribute(idx, 1));
  return g;
}
