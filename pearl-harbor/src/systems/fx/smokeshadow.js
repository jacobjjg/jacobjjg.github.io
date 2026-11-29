// Smoke shadow: what the oil-smoke pall and the big columns take out of the sun (or moon) light on the world below.
//
// A low-resolution top-down map of the smoke's optical depth, rebuilt on the CPU from the ANALYTIC plume shapes of the
// active emitters (the same kinematics the particle shader evaluates: centreline, plume radius, sprite size, opacity,
// octave densities), never by rendering particles.  The map is laid out on the plane y = 0 by projecting every point
// along the light direction:  q = xz + B.xy * y  with  B.xy = -L.xz / L.y,  so a receiver at any height looks up the
// texel its own light ray passes through.  Four height bands (RGBA: 0-150, 150-450, 450-1100, > 1100 m) store the
// transmittance of the smoke in each band, so a receiver only counts the smoke ABOVE it (aircraft over the pall stay
// sunlit; the lower columns and the particles of the fire bases are shaded by the pall over them).
//
// THE STATELESS RULE: the map is a pure function of (sim time quantized to TUNING.quantum, camera-derived map frame,
// light direction): reached by a seek or by playing, the same frame gives the same map.
//
// Public (see README "Smoke shadow"):
//   SMOKE_SHADOW            { tex: {value: DataTexture}, a: Float32Array(4), b: Float32Array(4) }   shared objects
//   smokeShadowUniforms()   -> { phSmokeTex, phSmokeA, phSmokeB }   add to a ShaderMaterial's uniforms (app.makeUniforms({...}))
//   GLSL_SMOKE_SHADOW       chunk: float phSmokeShadowAt(vec3 renderPos), float phSmokeShadowAbove(vec3 renderPos, float own),
//                           and (with fog varyings) float phSmokeShadow(vec3 vFogViewPos)
// When src/core/atmosphere.js exports `smokeShadow` (the requested core hook), its objects are used, so built-in materials
// receive the shadow through the lighting chunk exactly like the cloud shadow.
import * as THREE from 'three';
import * as ATM from '../../core/atmosphere.js';
// no import of particles.js (it imports this module for its shader): the two helpers it needs are mirrored here
const MODE = { PLUME: 0, BURST: 1, STREAMER: 2 };
function keyAtJS(keys, t) {           // = particles.js keyAtJS (normalized keys: Float32Array(16) of (tLocal, v) x 8)
  if (t <= keys[0]) return keys[1];
  for (let i = 0; i < 7; i++) { const t1 = keys[i * 2 + 2]; if (t < t1) { const t0 = keys[i * 2]; return keys[i * 2 + 1] + (keys[i * 2 + 3] - keys[i * 2 + 1]) * (t - t0) / Math.max(t1 - t0, 1e-6); } }
  return keys[15];
}

/** Tunables of the smoke shadow (edit before the first frame). */
export const SMOKE_SHADOW_TUNING = {
  on: true,
  size: 192,             // texels per side (RGBA8)
  spanMin: 18000,        // m: side of the map for a camera near the ground
  spanMax: 48000,        // m: ... and for a camera high above the island
  spanPerAlt: 3.0,       // m of span per m of camera altitude
  lead: 0.32,            // the map centre: where the view meets the ground, at most this share of the span ahead of the camera
  quantum: 1.0,          // s: the map is rebuilt for sim time floor(t / quantum) * quantum (smoke moves ~5 m/s; a texel is ~100 m)
  gain: 1.0,             // optical depth per unit of projected opaque sprite area (1 = what the particles draw)
  profile: 0.5,          // mean opacity of a puff sprite over its disc (atlas tiles are soft)
  maxTau: 7,             // cap per texel and band
  minLife: 18,           // s: shorter-lived emitters (flames, flashes, spray) cast no shadow
  samples: 10,           // age samples per plume (fewer for small fires; subdivided where the projected spacing is wide, at most maxSub)
  maxSub: 5,
  minElev: 2.0, fullElev: 6.0,   // deg: the shadow fades in with the light's elevation (long low-sun shadows are clamped)
  bands: [150, 450, 1100],       // m: band edges (RGBA = below 150, 150-450, 450-1100, above 1100)
};

const N0 = SMOKE_SHADOW_TUNING.size;
const blank = () => {
  const t = new THREE.DataTexture(new Uint8Array(N0 * N0 * 4).fill(255), N0, N0, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; t.flipY = false; t.needsUpdate = true; t.name = 'fx-smoke-shadow';
  return t;
};
const core = ATM.smokeShadow || null;
const TEX = blank();
if (core && core.tex) core.tex.value = TEX;            // at module evaluation: before any material is compiled
/** Shared objects (the core's when it has the hook).  a: xy map origin (render space, m), z 1/span, w strength.  b: xy light run per metre of height, z unused, w origin y. */
export const SMOKE_SHADOW = core && core.tex ? core : { tex: { value: TEX }, a: new Float32Array([0, 0, 0, 0]), b: new Float32Array([0, 0, 0, 0]) };
/** Uniform objects for a custom ShaderMaterial: `uniforms: app.makeUniforms({ ...smokeShadowUniforms(), ... })`. */
export const smokeShadowUniforms = () => ({ phSmokeTex: SMOKE_SHADOW.tex, phSmokeA: { value: SMOKE_SHADOW.a }, phSmokeB: { value: SMOKE_SHADOW.b } });

/**
 * GLSL.  phSmokeShadowAt(p): fraction of the direct light reaching render-space point p (1 = no smoke).
 * phSmokeShadowAbove(p, gap): same, counting only the smoke more than `gap` metres above p (smoke particles: a puff must not
 * be darkened by its own slice of the column, which the map cannot tell apart from smoke between it and the light).
 * Guarded: the core hook defines the same.
 */
export const GLSL_SMOKE_SHADOW = /* glsl */`
#ifndef PH_SMOKE_SHADOW
#define PH_SMOKE_SHADOW
uniform sampler2D phSmokeTex;
uniform vec4 phSmokeA;
uniform vec4 phSmokeB;
vec4 phSmokeLook( vec3 p, out float edge ) {
  vec2 uv = ( p.xz + phSmokeB.xy * ( p.y + phSmokeB.w ) - phSmokeA.xy ) * phSmokeA.z;
  vec2 e = smoothstep( vec2( 0.0 ), vec2( 0.14 ), uv ) * smoothstep( vec2( 1.0 ), vec2( 0.86 ), uv );
  edge = e.x * e.y;
  return texture2D( phSmokeTex, clamp( uv, 0.0, 1.0 ) );
}
float phSmokeShadowAt( vec3 p ) {
  if ( phSmokeA.w <= 0.0 ) return 1.0;
  float edge;
  vec4 T = phSmokeLook( p, edge );
  float y = p.y + phSmokeB.w;
  vec4 w = clamp( ( vec4( 150.0, 450.0, 1100.0, 1.0e5 ) - y ) / vec4( 150.0, 300.0, 650.0, 1.0e5 ), 0.0, 1.0 );   // share of each band above y
  vec4 Tw = pow( max( T, vec4( 0.004 ) ), w );
  return mix( 1.0, Tw.x * Tw.y * Tw.z * Tw.w, phSmokeA.w * edge );
}
float phSmokeShadowAbove( vec3 p, float gap ) {
  if ( phSmokeA.w <= 0.0 ) return 1.0;
  float edge;
  vec4 T = phSmokeLook( p, edge );
  float y = p.y + phSmokeB.w + gap;
  vec4 w = clamp( ( vec4( 150.0, 450.0, 1100.0, 1.0e5 ) - y ) / vec4( 150.0, 300.0, 650.0, 1.0e5 ), 0.0, 1.0 );
  vec4 Tw = pow( max( T, vec4( 0.004 ) ), w );
  return mix( 1.0, Tw.x * Tw.y * Tw.z * Tw.w, phSmokeA.w * edge );
}
#ifdef USE_FOG
float phSmokeShadow( vec3 vp ) { return phSmokeShadowAt( cameraPosition + vp * mat3( viewMatrix ) ); }
#endif
#endif
`;

const _a = [0, 0, 0], _c = [0, 0, 0, 0];

/** CPU builder of the map (owned by the fx system; reads the particle field's groups and emitters). */
export class SmokeShadowMap {
  constructor(app, field) {
    this.app = app; this.field = field;
    const N = this.N = SMOKE_SHADOW_TUNING.size;
    // optical depth per band, in a 4-level pyramid (a blob is drawn where it spans a few texels)
    this.levels = [0, 1, 2, 3].map((l) => { const n = N >> l; return { n, tau: [0, 1, 2, 3].map(() => new Float32Array(n * n)), bx0: 0, bx1: n - 1, by0: 0, by1: n - 1 }; });
    this._prevBox = [0, N - 1, 0, N - 1];
    this._enc = new Uint8Array(1024);
    for (let i = 0; i < 1024; i++) this._enc[i] = i === 0 ? 255 : Math.round(255 * Math.exp(-(i + 0.5) / 1023 * SMOKE_SHADOW_TUNING.maxTau));
    this.tex = SMOKE_SHADOW.tex.value;
    this.data = this.tex.image.data;
    this.key = '';
    this.stats = { blobs: 0, ms: 0, rebuilt: 0, strength: 0, span: 0, prepMs: 0, splatMs: 0, upMs: 0, encMs: 0 };
    this._exp = new Float32Array(257);
    for (let i = 0; i <= 256; i++) this._exp[i] = Math.exp(-i / 256 * 9);     // exp(-x), x in [0, 9]
  }

  /** Rebuild if the inputs changed.  t: sim time. */
  update(t) {
    const T = SMOKE_SHADOW_TUNING, app = this.app, env = app.env, A = SMOKE_SHADOW.a, B = SMOKE_SHADOW.b;
    if (!T.on) { A[3] = 0; return; }
    // light: the sun while it is up, otherwise the moon (as the particle self-shadow does)
    const L = env.sunDir.y > -0.03 ? env.sunDir : env.moonDir;
    const elev = Math.asin(Math.max(-1, Math.min(1, L.y))) * 180 / Math.PI;
    const night = env.sunDir.y <= -0.03;
    const sMoon = night ? Math.min(1, Math.max(0, (env.moonIllumination != null ? env.moonIllumination : 0.8))) * 0.85 : 1;
    const strength = sMoon * smooth(T.minElev, T.fullElev, elev);
    if (strength <= 0.001) { A[3] = 0; this.stats.strength = 0; return; }
    const ly = Math.max(L.y, Math.sin(T.minElev * Math.PI / 180) * 1.5);
    const rx = -L.x / ly, rz = -L.z / ly;
    // map frame from the camera (snapped to 8 texels so it does not crawl while the camera moves)
    const cam = app.camera, cp = cam.position;
    const span0 = Math.min(T.spanMax, Math.max(T.spanMin, T.spanPerAlt * Math.max(0, cp.y)));
    const span = Math.pow(2, Math.round(Math.log2(span0) * 4) / 4);          // quarter-octave steps
    cam.getWorldDirection(_v);
    const fl = Math.hypot(_v.x, _v.z) || 1;
    const tx = span / this.N * 8;
    const ahead = _v.y < -0.02 ? Math.min(T.lead * span, Math.max(0, cp.y) * fl / -_v.y) : T.lead * span;   // where the view meets the ground
    const cx = Math.round((cp.x + _v.x / fl * ahead) / tx) * tx, cz = Math.round((cp.z + _v.z / fl * ahead) / tx) * tx;
    const tq = Math.floor(t / T.quantum) * T.quantum;
    const key = `${tq}|${cx}|${cz}|${span}|${Math.round(rx * 500)}|${Math.round(rz * 500)}|${this.field.groups.length}`;
    const o = app.origin;
    A[0] = cx - span / 2 - o.x; A[1] = cz - span / 2 - o.z; A[2] = 1 / span; A[3] = strength;
    if (key === this.key) return;
    const t0 = performance.now();
    this.key = key;
    B[0] = rx; B[1] = rz; B[2] = 0; B[3] = o.y;
    this._build(tq, t, cx - span / 2, cz - span / 2, span, rx, rz);
    this.stats.ms = performance.now() - t0; this.stats.rebuilt++; this.stats.strength = strength; this.stats.span = span;
  }

  _build(tq, tNow, x0, z0, span, rx, rz) {
    const T = SMOKE_SHADOW_TUNING, N = this.N, f = this.field, LV = this.levels;
    for (const lv of LV) {                      // clear only what the last build touched
      if (lv.bx1 >= lv.bx0) for (const a of lv.tau) for (let j = lv.by0; j <= lv.by1; j++) a.fill(0, j * lv.n + lv.bx0, j * lv.n + lv.bx1 + 1);
      lv.bx0 = lv.by0 = 1e9; lv.bx1 = lv.by1 = -1;
    }
    const tS = performance.now();
    const inv0 = N / span;
    // unit vector of the light's azimuth in map space (the long axis of a blob's projected shadow)
    const rl = Math.hypot(rx, rz), ux = rl > 1e-6 ? rx / rl : 1, uz = rl > 1e-6 ? rz / rl : 0;
    const EX = this._exp, e = T.bands;
    let blobs = 0, texels = 0;
    const splat = (x, y, z, mass, sh, sv) => {
      // anisotropic gaussian: across the light sh, along the light sqrt(sh^2 + (sv * run)^2).  Drawn into the pyramid level
      // where its narrow axis spans about 1.5-3 texels (cost per blob bounded), summed up into the full map afterwards.
      if (!(mass > 1e-3)) return;
      const sP0 = sh * inv0, sA0 = Math.sqrt(sh * sh + sv * sv * rl * rl) * inv0;
      // pyramid level by the blob's mean width (an elongated blob's narrow axis may end up under a texel: slightly softened)
      let l = Math.floor(Math.log2(Math.max(1, Math.sqrt(sP0 * sA0) / 1.1)));
      if (l > LV.length - 1) l = LV.length - 1;
      const lv = LV[l], n = lv.n, inv = inv0 / (1 << l);
      const qx = (x + rx * y - x0) * inv, qz = (z + rz * y - z0) * inv;
      const sP = Math.max(sP0 / (1 << l), 0.7), sA = Math.max(sA0 / (1 << l), 0.7);
      // bounding box of the rotated ellipse at 2.4 sigma
      const Rx = Math.min(n, 2.4 * Math.sqrt(sA * sA * ux * ux + sP * sP * uz * uz)), Rz = Math.min(n, 2.4 * Math.sqrt(sA * sA * uz * uz + sP * sP * ux * ux));
      if (qx + Rx < 0 || qz + Rz < 0 || qx - Rx > n || qz - Rz > n) return;
      blobs++;
      const peak = mass * T.gain * inv * inv / (2 * Math.PI * sP * sA);
      // band shares (uniform over y +- 1.7 sv)
      const h0 = y - 1.7 * sv, h1 = y + 1.7 * sv, hl = Math.max(h1 - h0, 1e-3);
      const w0 = ov(h0, h1, -1e9, e[0]) / hl, w1 = ov(h0, h1, e[0], e[1]) / hl, w2 = ov(h0, h1, e[1], e[2]) / hl, w3 = ov(h0, h1, e[2], 1e9) / hl;
      const i0 = Math.max(0, Math.floor(qx - Rx)), i1 = Math.min(n - 1, Math.ceil(qx + Rx)), j0 = Math.max(0, Math.floor(qz - Rz)), j1 = Math.min(n - 1, Math.ceil(qz + Rz));
      const kp = 0.5 / (sP * sP), ka = 0.5 / (sA * sA);
      texels += (i1 - i0 + 1) * (j1 - j0 + 1);
      if (i0 < lv.bx0) lv.bx0 = i0; if (i1 > lv.bx1) lv.bx1 = i1; if (j0 < lv.by0) lv.by0 = j0; if (j1 > lv.by1) lv.by1 = j1;
      const t0a = lv.tau[0], t1a = lv.tau[1], t2a = lv.tau[2], t3a = lv.tau[3];
      for (let j = j0; j <= j1; j++) {
        const dz = j + 0.5 - qz;
        for (let i = i0; i <= i1; i++) {
          const dx = i + 0.5 - qx, da = dx * ux + dz * uz, dp = dz * ux - dx * uz;
          const ex = da * da * ka + dp * dp * kp;
          if (ex >= 2.9) continue;
          const v = peak * EX[(ex * 28.44) | 0], k = j * n + i;
          if (w0) t0a[k] += v * w0; if (w1) t1a[k] += v * w1; if (w2) t2a[k] += v * w2; if (w3) t3a[k] += v * w3;
        }
      }
    };

    for (let gi = 0; gi < f.groups.length; gi++) {
      const g = f.groups[gi];
      if (tq < g.tStart || tq > g.tEnd || g.missing) continue;
      if (g.entity && g.entity.kind === 'aircraft') continue;            // smoke trails of aircraft in flight: thin, fast, skipped
      for (let ei = 0; ei < g.emitters.length; ei++) {
        const em = g.emitters[ei], d = em.def;
        if (d.heat > 0 || d.additive > 0.5 || d.life < T.minLife || d.mode === MODE.STREAMER) continue;
        let tl = tq - em.t0;
        if (em.steady) tl = (((tq % em.wrapP) + em.wrapP) % em.wrapP) + em.wrapP;
        else if (tl < 0 || tq > em.end) continue;
        if (d.mode === MODE.BURST) this._burst(g, em, tl, tq, tNow, splat);
        else this._plume(g, em, tl, tq, tNow, splat);
      }
    }
    const tU = performance.now();
    // sum the pyramid into the full-resolution map (bilinear up-sampling of the optical-depth density, coarse to fine),
    // only over the region that holds smoke
    for (let l = LV.length - 1; l > 0; l--) {
      const C = LV[l], F = LV[l - 1], nc = C.n, nf = F.n;
      if (C.bx1 < C.bx0) continue;
      const fi0 = Math.max(0, C.bx0 * 2 - 1), fi1 = Math.min(nf - 1, C.bx1 * 2 + 2), fj0 = Math.max(0, C.by0 * 2 - 1), fj1 = Math.min(nf - 1, C.by1 * 2 + 2);
      if (fi0 < F.bx0) F.bx0 = fi0; if (fi1 > F.bx1) F.bx1 = fi1; if (fj0 < F.by0) F.by0 = fj0; if (fj1 > F.by1) F.by1 = fj1;
      for (let b = 0; b < 4; b++) {
        const c = C.tau[b], fa = F.tau[b];
        for (let j = fj0; j <= fj1; j++) {
          let cy = (j + 0.5) / 2 - 0.5; if (cy < 0) cy = 0; if (cy > nc - 1.000001) cy = nc - 1.000001;
          const y0 = cy | 0, fy = cy - y0, r0 = y0 * nc, r1 = (y0 + 1 < nc ? y0 + 1 : y0) * nc, row = j * nf;
          for (let i = fi0; i <= fi1; i++) {
            let cx = (i + 0.5) / 2 - 0.5; if (cx < 0) cx = 0; if (cx > nc - 1.000001) cx = nc - 1.000001;
            const x0i = cx | 0, fx = cx - x0i, x1i = x0i + 1 < nc ? x0i + 1 : x0i;
            const a0 = c[r0 + x0i], a1 = c[r0 + x1i], a2 = c[r1 + x0i], a3 = c[r1 + x1i];
            if (a0 === 0 && a1 === 0 && a2 === 0 && a3 === 0) continue;
            fa[row + i] += (a0 + (a1 - a0) * fx) * (1 - fy) + (a2 + (a3 - a2) * fx) * fy;
          }
        }
      }
    }
    // encode transmittance per band (the region written last time is reset to clear first)
    const tE = performance.now();
    const D = this.data, L0 = LV[0], T0 = L0.tau, enc = this._enc, ek = (enc.length - 1) / T.maxTau, em = enc.length - 1;
    const pb = this._prevBox;
    if (pb) for (let j = pb[2]; j <= pb[3]; j++) D.fill(255, (j * N + pb[0]) * 4, (j * N + pb[1] + 1) * 4);
    if (L0.bx1 >= L0.bx0) {
      for (let j = L0.by0; j <= L0.by1; j++) for (let i = L0.bx0, k = j * N + L0.bx0; i <= L0.bx1; i++, k++) {
        const o = k * 4;
        let i0 = (T0[0][k] * ek) | 0, i1 = (T0[1][k] * ek) | 0, i2 = (T0[2][k] * ek) | 0, i3 = (T0[3][k] * ek) | 0;
        D[o] = enc[i0 > em ? em : i0]; D[o + 1] = enc[i1 > em ? em : i1]; D[o + 2] = enc[i2 > em ? em : i2]; D[o + 3] = enc[i3 > em ? em : i3];
      }
      this._prevBox = [L0.bx0, L0.bx1, L0.by0, L0.by1];
    } else this._prevBox = null;
    this.stats.splatMs = tU - tS; this.stats.upMs = tE - tU; this.stats.encMs = performance.now() - tE;
    this.tex.needsUpdate = true;
    const r = this.app.renderer;
    if (r && r.initTexture) r.initTexture(this.tex);          // upload now: built-in materials hold clones sharing this GL texture
    this.stats.blobs = blobs; this.stats.texels = texels;
  }

  /** Anchor of a group at an earlier time tb (pure: static position, entity path ring, or the entity itself). */
  _anchor(g, tb, tNow, out) {
    if (!g.entity) { out[0] = g.pos.x; out[1] = g.pos.y; out[2] = g.pos.z; return out; }
    if (g.pathRow >= 0) return this.field._anchorAt(g, tb, tNow, out);
    return this.field.evalAnchor(g, tb, out);
  }

  /** Opaque projected area (m^2 of optical depth) and size of one emitter's particles at age a. */
  _sprite(em, a, I, R) {
    const d = em.def;
    let s = (d.size + d.sizeK * R + d.sizeGrow * (1 - Math.exp(-a / Math.max(d.sizeTau, 1e-3))) + d.sizeLin * a) * em.sizeScale * (0.6 + 0.4 * I);
    s = Math.max(0.3, s);
    let al = d.alpha * smooth(0, Math.max(d.fadeIn, 1e-4), a) * Math.min(1, d.densRef / s) * Math.min(1, I * 5) * (0.55 + 0.45 * I);
    al *= 1 - 0.45 * d.erode * Math.min(1, 1.5 * a / Math.max(d.life, 1e-3));
    al = Math.min(0.95, al * SMOKE_SHADOW_TUNING.profile * 1.6);
    return { s, tauA: -Math.log(1 - al) * Math.PI * s * s };
  }

  _plume(g, em, tl, tq, tNow, splat) {
    const d = em.def, T = SMOKE_SHADOW_TUNING, Z = em.octaves, m = em.count, life = d.life;
    const aLo = Math.max(0, tl - em.dur), aHi = Math.min(life, tl);
    if (aHi <= aLo + 0.05) return;
    const K = Math.max(4, Math.min(T.samples, Math.round(life / 60 + d.radius / 6))), a0 = Math.max(aLo, Math.min(1.5, aHi * 0.5)), lr = Math.log(aHi / Math.max(a0, 1e-3));
    const Ls = em._shLz || (em._shLz = Array.from({ length: Z }, (_, zz) => life * Math.pow(2, zz - (Z - 1))));
    let px = 0, py = 0, pz = 0, ps = 0, have = false, prevA = a0;
    const ox = d.offset[0], oy = d.offset[1], oz = d.offset[2];
    for (let k = 0; k <= K; k++) {
      const a = k === 0 ? a0 : a0 * Math.exp(lr * k / K);
      const da = a - prevA; prevA = a;
      const I = keyAtJS(em.keys, Math.min(tl - a, em.dur));
      this._anchor(g, tq - a, tNow, _a);
      this.field._meanOffset(em, a, _a[1] + oy, I, _c);
      const x = _a[0] + ox + _c[0], y = _a[1] + oy + _c[1], z = _a[2] + oz + _c[2], R = _c[3];
      // particles per second of age at this age: every octave still alive here, each faded near its own end
      let n = 0;
      for (let zz = Z - 1; zz >= 0; zz--) { const Lz = Ls[zz]; if (a >= Lz) break; n += (1 - smooth(1 - d.fadeOut, 1, a / Lz)) / Lz; }
      n *= m;
      const sp = this._sprite(em, a, I, R);
      const sh = Math.sqrt(0.25 * R * R * (1 + d.turb * d.turb) + 0.25 * sp.s * sp.s), sv = Math.sqrt(0.25 * R * R * d.flat * d.flat + 0.25 * sp.s * sp.s);
      if (k > 0 && have) {
        // the segment from the previous sample: n * da particles spread along it (subdivided so the projected blobs overlap)
        const mass = n * da * sp.tauA;
        const qd = Math.hypot(x - px + (y - py) * SMOKE_SHADOW.b[0], z - pz + (y - py) * SMOKE_SHADOW.b[1]);
        const sub = Math.min(T.maxSub, Math.max(1, Math.ceil(qd / Math.max(0.9 * Math.min(sh, ps), 1))));
        for (let u = 0; u < sub; u++) {
          const f = (u + 0.5) / sub;
          splat(px + (x - px) * f, py + (y - py) * f, pz + (z - pz) * f, mass / sub, ps + (sh - ps) * f, sv);
        }
      }
      px = x; py = y; pz = z; ps = sh; have = true;
    }
  }

  _burst(g, em, tl, tq, tNow, splat) {
    const d = em.def;
    if (tl <= 0 || tl > d.life + d.delay) return;
    const a = tl;
    this._anchor(g, tq, tNow, _a);
    this.field._meanOffset(em, Math.min(a, d.life * 0.6), _a[1] + d.offset[1], 1, _c);
    const R = _c[3];
    const k = Math.max(d.drag, 0.05), e = (1 - Math.exp(-k * a)) / k;
    const ball = 0.5 * (d.speed[0] + d.speed[1]) * e * Math.sin(Math.min(Math.PI / 2, d.cone || 0.1));
    const sp = this._sprite(em, a, 1, R);
    const fo = 1 - smooth(1 - d.fadeOut, 1, a / d.life);
    const mass = em.count * fo * sp.tauA * Math.min(1, a / Math.max(d.delay, 0.05));
    const sh = Math.sqrt(0.25 * R * R + 0.2 * ball * ball + 0.25 * sp.s * sp.s), sv = Math.sqrt(0.25 * R * R * d.flat * d.flat + 0.2 * ball * ball + 0.25 * sp.s * sp.s);
    splat(_a[0] + d.offset[0] + _c[0], _a[1] + d.offset[1] + _c[1], _a[2] + d.offset[2] + _c[2], mass, sh, sv);
  }
}

const _v = new THREE.Vector3();
function smooth(e0, e1, x) { const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0 || 1e-6))); return t * t * (3 - 2 * t); }
function ov(a0, a1, b0, b1) { return Math.max(0, Math.min(a1, b1) - Math.max(a0, b0)); }
