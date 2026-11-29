// Water decals: ship wakes (turbulent stern wake + Kelvin V arms), torpedo bubble tracks and the dark shape of a running
// torpedo.  One dynamic ribbon mesh, one draw call, rebuilt every frame from sim time alone:
//   ship wake      centreline = the hull's own past positions (logic.WakeTrack), foam age = time since the stern passed
//   torpedo track  straight ribbon from the water-entry point to the torpedo; bubble age = time since it passed
// The mesh sits 0.12 m above the still water line, rides the ocean's waves when the ocean system exports its
// displacement hook, and pulls its logarithmic depth a little toward the camera (polygonOffset does nothing once
// gl_FragDepth is written).
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';

export const WAKE_TUNING = {
  y: 0.12,              // m above the still water
  across: 7,            // vertices across a ship ribbon
  armAngle: 0.34,       // tan of the Kelvin half angle (19.47 deg = 0.3536; a little narrower reads better at low speed)
  foamLife: 55,         // s e-folding time of the white foam
  scarLife: 120,        // s e-folding time of the smooth pale "scar"
  torpTrackLife: 60,    // s
  torpTrackDelay: 2.5,  // s before the bubbles reach the surface behind the torpedo
  torpTrackAlpha: 0.5,  // peak opacity of a bubble track (a thin pale line from the air, not a painted stripe)
  torpTrackWidth: [0.8, 0.03],   // half width (m) = a + b * age, age capped at 60 s
  torpTubeGain: 2.0, torpTubeLead: 1.9, torpTubeWidth: 1.2,   // r6: tube-launched torpedo: track opacity x, bubbles surface this much sooner (s), half width (m)
  bowFoam: 0.85,        // strength of the white bow wave along the forward hull at full speed
  armGain: 0.34,        // strength of the Kelvin arms relative to the foam
  depthBias: [0.9988, 0.35],   // log-depth pull toward the camera: w * a - b (m)
  landMask: [-8192, 8192, -5120, 11264],   // x0, x1, z0, z1: inside this rectangle (the harbor raster) wake vertices on land are suppressed
};
export const KIND = { SHIP: 0, TORP_TRACK: 1, TORP_BODY: 2 };

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _f = new THREE.Vector3();
const N = 72;   // scratch points per ribbon

export class WakeDecals {
  constructor(app, { maxVerts = 16384, ocean = null, life = 170 } = {}) {
    this.maxVerts = maxVerts;
    this.height = app.height && typeof app.height.isWater === 'function' ? app.height : null;   // land mask (wakes and torpedo tracks never lie on the shore)
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(maxVerts * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.aW = new THREE.BufferAttribute(new Float32Array(maxVerts * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.aP = new THREE.BufferAttribute(new Float32Array(maxVerts * 4), 4).setUsage(THREE.DynamicDrawUsage);
    this.idx = new THREE.BufferAttribute(new Uint32Array(maxVerts * 6), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('aW', this.aW); g.setAttribute('aP', this.aP); g.setIndex(this.idx);
    g.setDrawRange(0, 0);
    this.geo = g;
    const T = WAKE_TUNING;
    const hook = ocean && ocean.GLSL_OCEAN_DISPLACE && ocean.getOceanUniforms ? ocean : null;
    this.usesOcean = !!hook;
    this.uniforms = app.makeUniforms({
      ...(hook ? hook.getOceanUniforms() : {}),
      uLife: { value: new THREE.Vector4(T.foamLife, T.scarLife, life, T.armAngle) },
      uTorp: { value: new THREE.Vector4(T.torpTrackLife, T.torpTrackDelay, T.torpTrackAlpha, 0) },
      uLook: { value: new THREE.Vector2(T.bowFoam, T.armGain) },
      uBias: { value: new THREE.Vector2(T.depthBias[0], T.depthBias[1]) },
    });
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uniforms,
      defines: hook ? { USE_OCEAN_HOOK: 1 } : {},
      vertexShader: /* glsl */`${VERT_PARS}
        ${hook ? hook.GLSL_OCEAN_DISPLACE : ''}
        uniform float uTime;
        attribute vec4 aW;   // lateral offset (m for ships, -1..1 otherwise), distance behind the bow / along (m), age (s), kind
        attribute vec4 aP;   // beam or half width (m), strength, seed, length (m)
        varying vec4 vW; varying vec4 vP; varying vec2 vG;
        void main() {
          vW = aW; vP = aP; vG = position.xz;
          vec4 wp = modelMatrix * vec4(position, 1.0);
          #ifdef USE_OCEAN_HOOK
            wp.xyz += phOceanDisplaceRS(wp.xz, uTime);
          #endif
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
        uniform vec4 uLife; uniform vec4 uTorp; uniform vec2 uBias; uniform vec2 uLook;
        varying vec4 vW; varying vec4 vP; varying vec2 vG;
        float h21(vec2 p) { p = fract(p * vec2(0.1234, 0.4562) + 0.317); p += dot(p, p + 45.32); return fract(p.x * p.y * 7.31); }
        // value noise on a lattice that wraps every 256 cells (the mesh anchor moves in steps of 1024 m: use scales that are multiples of 0.25)
        float wn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); i = mod(i, 256.0); vec2 j = mod(i + 1.0, 256.0);
          return mix(mix(h21(i), h21(vec2(j.x, i.y)), f.x), mix(h21(vec2(i.x, j.y)), h21(j), f.x), f.y); }
        void main() {
          ${FRAG_BEGIN}
          #if defined( USE_LOGARITHMIC_DEPTH_BUFFER )
            gl_FragDepth = log2(max(1.0001, vFragDepth * uBias.x - uBias.y)) * logDepthBufFC * 0.5;
          #endif
          float kind = vW.w, age = max(vW.z, 0.0), d = vW.y;
          vec3 albedo = vec3(0.78, 0.83, 0.83); float a = 0.0;
          if (kind < 0.5) {
            float lat = abs(vW.x), beam = vP.x, L = vP.w;
            float n1 = wn(vG * 0.25 + vP.z * 31.0), n2 = wn(vG * 0.75 + 9.0), n3 = wn(vG * 2.5);
            float turb = n1 * 0.45 + n2 * 0.33 + n3 * 0.22;
            float far = smoothstep(0.8, 5.0, length(fwidth(vG)));      // metres per pixel: far away the foam pattern would alias into dashes
            turb = mix(turb, 0.56, far);
            float ds = max(d - L, 0.0), behind = smoothstep(L * 0.92, L * 1.06, d);
            float cw = beam * (0.5 + 0.5 * (1.0 - exp(-ds / 260.0))) * (0.85 + 0.3 * n1);
            float core = (1.0 - smoothstep(cw * 0.45, cw, lat)) * behind;
            // r5: small slow sources (a midget's conning tower, a periscope): soft edges and a broken, quickly fading scar - the
            // sharp-edged uniform pale band read as a painted stripe behind the boat
            float small = 1.0 - smoothstep(30.0, 60.0, L);
            core = mix(core, (1.0 - smoothstep(cw * 0.05, cw * 1.4, lat)) * behind, small);
            float fresh = exp(-age / 14.0);
            // fresh foam is solid white; as it ages it thins evenly and only gently breaks into streaks (hard thresholds read as dashes from the air)
            // (fw2: fresh foam no longer saturates into a solid white road behind a destroyer at speed - it stays churned and streaky)
            float foam = core * smoothstep(0.40 - 0.2 * fresh, 0.88 - 0.24 * fresh, turb + 0.22 * (1.0 - lat / cw)) * exp(-age / uLife.x) * (0.7 + 0.3 * n3);
            float scar = core * 0.17 * exp(-age / mix(uLife.y, 16.0, small)) * mix(1.0, smoothstep(0.32, 0.78, turb) * (0.6 + 0.4 * n3), small);
            float aw = 1.0 + 0.03 * d;
            // Kelvin arms: a sharp outer crest with a short inner slope, broken into the feathered cusps of the diverging waves
            float cusp = smoothstep(0.30, 0.72, wn(vG * 0.25 + 3.0) * 0.5 + n2 * 0.3 + n3 * 0.2) * (0.55 + 0.45 * sin(d * 0.21 - lat * 0.55 + n1 * 3.0));
            float e1 = lat - (uLife.w * d + beam * 0.45), e2 = lat - (uLife.w * ds + beam * 0.5);
            float arm = exp(-pow(e1 / (e1 > 0.0 ? aw * 0.6 : aw * 1.5), 2.0)) * cusp * exp(-d / (L * 1.3 + 40.0)) * smoothstep(0.0, L * 0.12, d);
            float arm2 = exp(-pow(e2 / (e2 > 0.0 ? aw * 0.6 : aw * 1.5), 2.0)) * cusp * exp(-ds / (L * 1.0 + 30.0)) * behind * 0.55;
            // bow wave: white water thrown aside along the forward third of the hull, curling into the root of the arms
            float bx = d / L;
            float hullW = 0.5 * beam * pow(min(bx / 0.22, 1.0), 0.6), o = lat - hullW;      // o: metres outside the waterline
            float bow = smoothstep(0.0, 0.02, bx) * exp(-bx * 5.5) * smoothstep(-1.5, 0.3, o) * (1.0 - smoothstep(0.8 + 3.0 * bx * beam, 2.0 + 7.0 * bx * beam, o)) * (0.55 + 0.45 * n3) * vP.y * uLook.x;
            // stern wash right behind the transom: all white for a ship length at speed
            float wash = core * exp(-ds / (0.45 * L)) * vP.y * 0.45 * (0.45 + 0.55 * smoothstep(0.3, 0.7, n2 * 0.6 + n3 * 0.4));
            a = vP.y * clamp(foam * 0.85 + wash + scar + bow + (arm + arm2) * uLook.y, 0.0, 0.88);
            a *= 1.0 - smoothstep(uLife.z * 0.72, uLife.z * 0.96, age);
            albedo = mix(vec3(0.62, 0.74, 0.74), albedo, clamp(foam + wash + bow + arm, 0.0, 1.0));
          } else if (kind < 1.5) {
            float x = vW.x;
            float bub = (0.35 + 0.65 * wn(vG * 2.5 + vP.z * 17.0)) * (0.5 + 0.5 * wn(vG * 0.75 + 5.0));
            float prof = max(1.0 - x * x, 0.0);
            a = min(0.9, prof * prof * bub * uTorp.z * 1.6 * vP.y * smoothstep(0.3 * uTorp.y, uTorp.y, age) * exp(-age / (uTorp.x * 0.42)) * (1.0 - smoothstep(uTorp.x * 0.6, uTorp.x, age)));
            albedo = vec3(0.76, 0.86, 0.84);
          } else {
            vec2 e = vec2(vW.x, vW.y / vP.w);
            a = vP.y * (1.0 - smoothstep(0.35, 1.0, length(e)));
            albedo = vec3(0.015, 0.025, 0.03);
          }
          if (a < 0.003) discard;
          gl_FragColor = vec4(albedo * phIrradiance(vec3(0.0, 1.0, 0.0)), a);
          ${FRAG_END}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 870; this.mesh.visible = false; this.mesh.name = 'weapons-wakes';
    // scratch for one ribbon
    this.sx = new Float64Array(N); this.sz = new Float64Array(N); this.cx = new Float32Array(N); this.cz = new Float32Array(N);
    this.hw = new Float32Array(N); this.sd = new Float32Array(N); this.sa = new Float32Array(N); this.sk = new Float32Array(N);
    this.nv = 0; this.ni = 0; this.ribbons = 0;
  }
  begin(ax, az) { this.nv = 0; this.ni = 0; this.ribbons = 0; this.ax = ax; this.az = az; this.mesh.position.set(ax, 0, az); }
  /**
   * Emit the ribbon held in the scratch arrays: n points (sx, sz) with cross direction (cx, cz), half width hw, along-coordinate sd,
   * age sa and strength sk; M vertices across.  p0 / p3: per-ribbon parameters (beam or half width, length).
   */
  ribbon(n, M, kind, p0, seed, p3, y = WAKE_TUNING.y) {
    if (n < 2 || this.nv + n * M > this.maxVerts) return false;
    const P = this.pos.array, W = this.aW.array, Q = this.aP.array, I = this.idx.array, v0 = this.nv;
    const H = this.height, LM = WAKE_TUNING.landMask;
    for (let i = 0; i < n; i++) {
      // land mask only where land can be near: inside the harbor raster (the open sea costs nothing)
      const near = H && this.sx[i] > LM[0] && this.sx[i] < LM[1] && this.sz[i] > LM[2] && this.sz[i] < LM[3];
      for (let j = 0; j < M; j++) {
        const u = M > 1 ? (j / (M - 1)) * 2 - 1 : 0, lat = u * this.hw[i], v = this.nv++;
        const gx = this.sx[i] + this.cx[i] * lat, gz = this.sz[i] + this.cz[i] * lat;
        P[3 * v] = gx - this.ax; P[3 * v + 1] = y; P[3 * v + 2] = gz - this.az;
        W[4 * v] = kind === 0 ? lat : u; W[4 * v + 1] = this.sd[i]; W[4 * v + 2] = this.sa[i]; W[4 * v + 3] = kind;
        Q[4 * v] = p0; Q[4 * v + 1] = near && !H.isWater(gx, gz) ? 0 : this.sk[i]; Q[4 * v + 2] = seed; Q[4 * v + 3] = p3;
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < M - 1; j++) {
      const a = v0 + i * M + j, b = a + 1, c = a + M, d = c + 1;
      I[this.ni++] = a; I[this.ni++] = c; I[this.ni++] = b; I[this.ni++] = b; I[this.ni++] = c; I[this.ni++] = d;
    }
    this.ribbons++;
    return true;
  }
  end() {
    const g = this.geo;
    g.setDrawRange(0, this.ni);
    this.mesh.visible = this.ni > 0;
    if (!this.ni) return;
    for (const [a, k] of [[this.pos, 3], [this.aW, 4], [this.aP, 4]]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.nv * k); a.needsUpdate = true; }
    this.idx.clearUpdateRanges(); this.idx.addUpdateRange(0, this.ni); this.idx.needsUpdate = true;
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}

const strength = (v) => { const u = Math.min(1, Math.max(0, (v - 0.4) / 5.5)); return Math.sqrt(u) * (0.35 + 0.65 * u); };

/** Ribbon for a hull from its WakeTrack (already updated for t).  Returns true when something was emitted. */
export function buildShipWake(D, track, e, t, seed = 0) {
  let L = e.length || 30, beam = e.beam || L / 8; const T = WAKE_TUNING;
  const st = typeof e.state === 'function' ? e.state(t) : null;
  if (st && (st.afloat === false || st.capsized > 0.5)) return false;
  // r5: a submarine below its conning tower: at periscope depth only the scope cuts the water (a narrow feather, a few metres of
  // source); deeper nothing shows on the surface
  let kSub = 1;
  if (st && st.depth > 1.2) { if (st.depth > 3.2) return false; L = 5; beam = 0.45; kSub = 0.85; }
  e.getPosition(t, _p);
  let fx = 0, fz = -1, v0 = 0;
  if (e.getVelocity) { e.getVelocity(t, _f); v0 = Math.hypot(_f.x, _f.z); if (v0 > 0.2) { fx = _f.x / v0; fz = _f.z / v0; } }
  if (st && Number.isFinite(st.speed)) v0 = Math.abs(st.speed);
  if (v0 <= 0.2 || !e.getVelocity) {
    if (st && Number.isFinite(st.heading)) { const h = (st.heading * Math.PI) / 180; fx = Math.sin(h); fz = -Math.cos(h); }
    else if (e.getQuaternion) { _f.set(0, 0, -1).applyQuaternion(e.getQuaternion(t, _q)); const l = Math.hypot(_f.x, _f.z) || 1; fx = _f.x / l; fz = _f.z / l; }
  }
  const dArm = 4 * (1.5 * L + 50);
  const halfW = (d) => Math.max(beam * 1.7, (beam + 0.48 * d + 8) * (1 - Math.min(1, Math.max(0, (d - 0.75 * dArm) / (0.25 * dArm)))));
  const k0 = strength(v0) * kSub;
  let n = 0;
  const put = (x, z, cx, cz, d, age, k) => { D.sx[n] = x; D.sz[n] = z; D.cx[n] = cx; D.cz[n] = cz; D.hw[n] = halfW(d); D.sd[n] = d; D.sa[n] = age; D.sk[n] = k; n++; };
  put(_p.x + fx * 0.48 * L, _p.z + fz * 0.48 * L, -fz, fx, 0, 0, k0);
  put(_p.x - fx * 0.5 * L, _p.z - fz * 0.5 * L, -fz, fx, 0.98 * L, 0, k0);
  const X = track.x, Z = track.z, dt = track.dt, m = track.n;
  let D0 = Math.hypot(_p.x - X[0], _p.z - Z[0]), px = _p.x, pz = _p.z, any = k0 > 0.02;
  for (let i = 0; i < m && n < N; i++) {
    if (i > 0) D0 += Math.hypot(X[i] - X[i - 1], Z[i] - Z[i - 1]);
    const j = Math.min(i, m - 2), seg = Math.hypot(X[j] - X[j + 1], Z[j] - Z[j + 1]), v = seg / dt;
    if (D0 < 0.5 * L + 2) { px = X[i]; pz = Z[i]; continue; }           // still under the hull
    const tau = t - (track.K - i) * dt, age = Math.max(0, tau - (0.5 * L) / Math.max(v, 0.5));
    // tangent from the neighbours (pointing along the direction of travel)
    const ax = i > 0 ? X[i - 1] : _p.x, az = i > 0 ? Z[i - 1] : _p.z, bx = i < m - 1 ? X[i + 1] : X[i], bz = i < m - 1 ? Z[i + 1] : Z[i];
    let tx = ax - bx, tz = az - bz; const tl = Math.hypot(tx, tz);
    if (tl > 0.05) { tx /= tl; tz /= tl; } else { tx = fx; tz = fz; }
    const k = strength(v) * kSub;
    if (k > 0.02) any = true;
    put(X[i], Z[i], -tz, tx, 0.48 * L + D0, age, k);
  }
  if (!any || n < 3) return false;
  return D.ribbon(n, T.across, KIND.SHIP, beam, seed, L);
}

/** Bubble track + dark body of a torpedo ordnance (kind 'torpedo', tw = water entry) at t.  Visible from tw to t1 + track life. */
export function buildTorpedoTrack(D, o, t, seed = 0, tube = false) {
  const T = WAKE_TUNING;
  // r6: a torpedo fired from a submerged tube (the midget's) shows its track sooner and brighter: the air blown out of the tube
  // and the first exhaust rise within a second of the launch, and at 300+ m the plain track was too faint to carry the shot
  const kTube = tube ? T.torpTubeGain : 1, aTube = tube ? T.torpTubeLead : 0, wTube = tube ? T.torpTubeWidth : T.torpTrackWidth[0];
  if (o.tw == null || t < o.tw || t > o.t1 + T.torpTrackLife + 2) return false;
  const tHead = Math.min(t, o.t1);
  o.getPosition(o.tw, _p); const x0 = _p.x, z0 = _p.z;
  o.getPosition(tHead, _p); const x1 = _p.x, z1 = _p.z;
  let dx = x1 - x0, dz = z1 - z0; const len = Math.hypot(dx, dz);
  if (len < 0.5) return false;
  dx /= len; dz /= len;
  const steps = 10;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps, tt = o.tw + (tHead - o.tw) * u;
    o.getPosition(tt, _p);
    const age = t - tt;
    D.sx[i] = _p.x; D.sz[i] = _p.z; D.cx[i] = -dz; D.cz[i] = dx; D.hw[i] = wTube + T.torpTrackWidth[1] * Math.min(age, 60); D.sd[i] = len * (1 - u); D.sa[i] = age + aTube; D.sk[i] = kTube;
  }
  D.ribbon(steps + 1, 3, KIND.TORP_TRACK, 1, seed, len, T.y + 0.02);
  if (t < o.t1) {
    // the torpedo itself seen through a few metres of water: a soft dark spindle
    const hl = 4.2, hwid = 0.9, depth = Math.max(0, -_p.y);
    for (let i = 0; i < 2; i++) { const s = i ? -hl : hl; D.sx[i] = x1 + dx * s; D.sz[i] = z1 + dz * s; D.cx[i] = -dz; D.cz[i] = dx; D.hw[i] = hwid; D.sd[i] = s; D.sa[i] = 0; D.sk[i] = 0.62 * Math.min(1, 0.45 + depth / 6); }
    D.ribbon(2, 3, KIND.TORP_BODY, hwid, seed, hl, T.y + 0.04);
  }
  return true;
}
