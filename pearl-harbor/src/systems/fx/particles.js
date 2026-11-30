// Stateless GPU particle field.
//
// ONE instanced draw call renders every smoke / fire / spray / debris sprite of the film.  Nothing is simulated:
// the vertex shader derives each particle's birth time, age, position, size, rotation, opacity and colour from
//   - gl_InstanceID            -> a 16-particle BLOCK                       (uBlockTex: emitter row, octave, slot offset, fade)
//   - the block's EMITTER ROW  -> ~24 texels of parameters                  (uEmitTex, RGBA32F)
//   - the emitter's local clock -> sim time minus the emitter's t0, written per emitter each frame in double
//                                  precision (equivalent to uSimTime - t0, but exact at any date of the film)
// so any sim time can be drawn first (THE STATELESS RULE).
//
// Continuous emitters ("plumes") use OCTAVES: octave z holds `count` particles whose lifetime is life / 2^(Z-1-z).
// Short-lived octaves keep the base dense, long-lived ones carry the plume kilometres down-wind, so the number of
// particles per unit plume length falls as the puffs grow (constant coverage, minimal overdraw).  Distance LOD strips
// the short octaves (with a fade) and raises the minimum sprite size; nothing pops.
// Slot j of an octave is always the j-th youngest particle, so a block of 16 slots is a fixed SEGMENT of the plume:
// blocks are frustum-culled and depth-sorted on the CPU every frame (a few thousand keys), which gives correct
// far-to-near blending between crossing plumes, fires and explosions with no per-particle CPU work.
import * as THREE from 'three';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, GLSL_LIGHTING } from '../../core/atmosphere.js';
import { GLSL_SMOKE_SHADOW, smokeShadowUniforms } from './smokeshadow.js';
import { GLSL_NOISE } from '../../core/noise.js';

export const ROW_W = 24;        // texels per emitter row
export const BLOCK = 16;        // particles per block
export const BLOCK_TEX_W = 64;
export const PATH_W = 64;       // samples per moving-anchor path row
export const MODE = { PLUME: 0, BURST: 1, STREAMER: 2 };

const IDX_BITS = 13, IDX_MASK = (1 << IDX_BITS) - 1, QMAX = (1 << 19) - 1, QK = QMAX / 20;

/** Default emitter definition.  Every field is documented in README.md ("Emitter definition"). */
export const EMITTER_DEFAULTS = {
  mode: MODE.PLUME,
  t0: 0, t1: Infinity,          // emission window (sim seconds); bursts fire at t0
  life: 60,                     // s: lifetime of the longest-lived octave (plume) / maximum particle life (burst)
  count: 48,                    // plume: particles per octave; burst: particles; streamer: streamers * 16  (nominal, before quality scaling)
  octaves: 1,
  offset: [0, 0, 0],            // metres, world axes, relative to the group anchor
  radius: 1, srcHeight: 0,      // source disc radius / vertical extent (m)
  rise: 0, riseTau: 10, wInf: 0,// buoyant rise: h(a) = rise (1 - exp(-a / riseTau)) + wInf a
  wind: 1, windTau: 3,          // fraction of env.wind picked up, entrainment time constant (s)
  betaH: 0.2, betaX: 0.06,      // plume radius growth per metre risen / per metre drifted
  flat: 0.8, turb: 0.3,         // vertical flattening of the spread, meander amplitude (x plume radius)
  size: 5, sizeK: 0,            // sprite radius = size + sizeK * plumeRadius + sizeGrow (1 - exp(-a / sizeTau)) + sizeLin a
  sizeGrow: 0, sizeTau: 1, sizeLin: 0, sizeVar: 0.3,
  stretch: 0,                   // 0 round camera-facing; > 0 velocity-aligned with this aspect; < 0 motion streak of -stretch seconds
  colA: [0.1, 0.1, 0.1], colB: [0.2, 0.2, 0.2], colTau: 60, alpha: 0.8,   // linear albedo young / old, mix time, peak opacity
  emis: [0, 0, 0], emisTau: 1,  // HDR emissive at birth and its decay time; for heat > 0 emis is the flame tint * scale
  heat: 0,                      // 0 = lit smoke;  > 0 = flame shader, value = heat at birth (cools linearly over life)
  fadeIn: 0.5, fadeOut: 0.3,    // s, fraction of life
  densRef: 1e9,                 // sprite radius above which opacity falls as densRef / radius (dilution)
  additive: 0,                  // 0 = alpha blended .. 1 = purely additive
  tile0: 0, tiles: 6,           // atlas tiles
  tilesOld: 0,                  // extra tiles (following tile0 + tiles) that the three longest-lived octaves may use
  roll: 0.5,                    // initial roll rate rad/s (decays)
  shadow: 0.7,                  // self-shadow strength on the side away from the sun
  dir: [0, 1, 0], cone: 0, coneMin: 0,   // initial velocity direction + cone half-angles (rad)
  speed: [0, 0], speedPow: 1,   // m/s range and distribution exponent
  gravity: 0, drag: 1,          // m/s^2 downward, 1/s linear drag (ballistic part)
  glow: [0, 0, 0], glowH: 30,   // under-lighting by the fire at the source (linear RGB) and its reach (m)
  keys: null,                   // intensity keyframes [[simTime, 0..1], ...] (<= 8 used; resampled if more)
  floorY: -1e6,                 // global height of the surface below (soft fade + collision)
  erode: 0,                     // alpha erosion with age 0..1
  delay: 0,                     // burst: births spread over this many seconds
  trailT: 4, headSize: 1.5,     // streamers: flight / burn time of the head (s), head sprite radius (m)
  trailSkip: 0,                 // streamers (r6): trail puffs within trailSkip m of the source are not drawn (inside the fireball)
  segs: 1,                      // streamers: 16-particle blocks per streamer (count = streamers * 16 * segs); more = smoother arcs
  sortBias: 0,                  // metres toward the camera for depth sorting (layering inside one event)
  lod: 1,                       // LOD aggressiveness multiplier (0 = never reduce)
};

const VERT = /* glsl */`
${VERT_PARS}
uniform sampler2D uEmitTex;
uniform sampler2D uBlockTex;
uniform sampler2D uPathTex;
uniform vec3 uWind;
uniform vec3 uKeyDir;
uniform float uVeer;
varying vec2 vUv;
varying vec4 vTile;   // xy tile origin, z flip, w flame flag
varying vec4 vRot;    // cos, sin, alpha, additive
varying vec3 vCol;
varying vec4 vEmis;   // rgb emissive (or flame tint), w heat
varying vec3 vLit;    // shade, erode, floor fade coordinate
varying vec3 vGlow;
varying vec3 vFl;    // flame: per-particle phase, life fraction, tumble (debris)
#define EF(i) texelFetch(uEmitTex, ivec2(i, row), 0)
#define TRAIL_OVERLAP 1.7
#define STREAMER_COHERE 1.0   // r7b: share of a streamer trail puff's source point / rise taken from its streamer (1 = one coherent trail)
#define FLAME_RIM 0.6

uvec3 pcg3d(uvec3 v) {
  v = v * 1664525u + 1013904223u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  v ^= v >> 16u;
  v.x += v.y * v.z; v.y += v.z * v.x; v.z += v.x * v.y;
  return v;
}
vec3 rnd3(float a, float b, float c) {
  uvec3 u = pcg3d(uvec3(ivec3(int(a), int(b), int(c))));
  return vec3(u >> 8u) * (1.0 / 16777216.0);
}
float gPeriod;
float n1(float x, float s) {
  float i = floor(x), f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(rnd3(mod(i, gPeriod), s, 7.0).x, rnd3(mod(i + 1.0, gPeriod), s, 7.0).x, f) * 2.0 - 1.0;
}

vec3 gSrc, gV0, gBall, gMeander;
float gHp, gTau, gWInf, gWindF, gTauW, gGrav, gDrag, gBetaH, gBetaX, gFlat, gTurb, gFloor;

// ballistic flight with linear drag
vec3 ballistic(vec3 p0, vec3 v0, float a) {
  float e = (1.0 - exp(-gDrag * a)) / gDrag;
  vec3 p = p0 + v0 * e;
  p.y -= gGrav / gDrag * (a - e);
  return p;
}
// full particle kinematics: ballistic launch + buoyant rise + wind shear / veer + entrainment spread + meander
vec3 particlePos(float a, out float R) {
  vec3 p = ballistic(gSrc, gV0, a);
  float h = gHp * (1.0 - exp(-a / gTau)) + gWInf * a;
  p.y += h;
  float te = a - gTauW * (1.0 - exp(-a / gTauW));
  float alt = max(p.y, 0.0);
  float S = gWindF * (0.7 + 0.9 * (1.0 - exp(-alt / 250.0)));
  float va = uVeer * (1.0 - exp(-alt / 600.0));
  float cv = cos(va), sv = sin(va);
  vec2 w = vec2(cv * uWind.x - sv * uWind.z, sv * uWind.x + cv * uWind.z) * S;
  float drift = length(w) * te;
  p.xz += w * te;
  R = gBetaH * h + gBetaX * drift;
  p += gBall * R * vec3(1.0, gFlat, 1.0) + gMeander * (gTurb * R);
  if (p.y < gFloor) p.y = gFloor + (gFloor - p.y) * 0.3;
  return p;
}
float keyAt(float t, vec4 k0, vec4 k1, vec4 k2, vec4 k3) {
  float v = k0.y;
  v = mix(v, k0.w, clamp((t - k0.x) / max(k0.z - k0.x, 1e-4), 0.0, 1.0));
  v = mix(v, k1.y, clamp((t - k0.z) / max(k1.x - k0.z, 1e-4), 0.0, 1.0));
  v = mix(v, k1.w, clamp((t - k1.x) / max(k1.z - k1.x, 1e-4), 0.0, 1.0));
  v = mix(v, k2.y, clamp((t - k1.z) / max(k2.x - k1.z, 1e-4), 0.0, 1.0));
  v = mix(v, k2.w, clamp((t - k2.x) / max(k2.z - k2.x, 1e-4), 0.0, 1.0));
  v = mix(v, k3.y, clamp((t - k2.z) / max(k3.x - k2.z, 1e-4), 0.0, 1.0));
  v = mix(v, k3.w, clamp((t - k3.x) / max(k3.z - k3.x, 1e-4), 0.0, 1.0));
  return v;
}
vec3 coneDir(vec3 d, float c0, float c1, vec2 r) {
  float cosT = mix(cos(c0), cos(c1), r.x);
  float sinT = sqrt(max(1.0 - cosT * cosT, 0.0));
  float ph = 6.2831853 * r.y;
  vec3 t1 = normalize(abs(d.y) < 0.99 ? cross(d, vec3(0.0, 1.0, 0.0)) : vec3(1.0, 0.0, 0.0));
  vec3 t2 = cross(d, t1);
  return d * cosT + (t1 * cos(ph) + t2 * sin(ph)) * sinT;
}

void main() {
  vUv = position.xy;
  vTile = vec4(0.0); vRot = vec4(1.0, 0.0, 0.0, 0.0); vCol = vec3(0.0); vEmis = vec4(0.0); vLit = vec3(1.0, 0.0, 1.0); vGlow = vec3(0.0); vFl = vec3(0.0, 0.0, 1.0);
  vec4 mvPosition = vec4(0.0, 0.0, -1.0, 1.0);
  gl_Position = vec4(0.0, 0.0, 2.0, 1.0);
  ${VERT_END}

  int blk = gl_InstanceID >> 4;
  vec4 bt = texelFetch(uBlockTex, ivec2(blk % ${BLOCK_TEX_W}, blk / ${BLOCK_TEX_W}), 0);
  int row = int(bt.x);
  float oct = bt.y;
  float j = bt.z + float(gl_InstanceID & 15);
  float blockFade = bt.w;
  if (blockFade <= 0.0) return;

  vec4 ePos = EF(0), eTime = EF(1), eOct = EF(2), eRise = EF(3), eSprd = EF(4), eSize = EF(5), eSiz2 = EF(6);
  vec4 eColA = EF(7), eColB = EF(8), eEmis = EF(9), eFade = EF(10), eTex = EF(11), eDir = EF(12), eVel = EF(13);
  vec4 eGlow = EF(14), k0 = EF(15), k1 = EF(16), k2 = EF(17), k3 = EF(18), ePath = EF(19), eMisc = EF(20), eStrm = EF(21), eLod = EF(22), eAux = EF(23);

  float tl = eTime.x;                       // emitter-local clock: seconds since the emitter started
  float dur = eTime.y;                      // emission duration
  float mode = eTime.w;
  float seed = eOct.z;
  float age, life, tb, pid, salt;
  bool head = false;
  float headT = 0.0, trailDt = 0.0;
  vec3 headV = vec3(0.0);
  vec3 rS = vec3(0.0);                      // r7b: streamers - per-STREAMER variates (source point, rise) shared by head and trail
  if (mode < 0.5) {                         // ---- plume: octave slots
    float Lz = eTime.z * exp2(oct - (eOct.y - 1.0));
    float d = Lz / eOct.x;
    float ph = fract(seed * 0.618034 + oct * 0.754878);
    pid = floor(tl / d + ph) - j;
    tb = (pid - ph) * d;
    age = tl - tb;
    salt = oct * 8.0;
    life = Lz;
    if (tb < 0.0 || tb > dur) return;
    pid = mod(pid, eLod.y * exp2(eOct.y - 1.0 - oct));     // seeds repeat with the wrap period of steady emitters
  } else if (mode < 1.5) {                  // ---- burst
    pid = j; salt = 80.0;
    life = eTime.z;
    tb = 0.0; age = tl;
  } else {                                  // ---- streamers: block = one streamer, slot 0 = burning head
    float SEG = max(eAux.w, 16.0);            // particles per streamer (head + SEG - 1 trail puffs)
    float ks = floor(j / SEG);
    float i = j - ks * SEG;
    pid = j; salt = 96.0;
    vec3 rk = rnd3(ks, 91.0, seed), rk2 = rnd3(ks, 92.0, seed);
    rS = rnd3(ks, 94.0, seed);
    headV = coneDir(normalize(eDir.xyz), eMisc.w, eDir.w, rk.xy) * mix(eVel.x, eVel.y, pow(rk.z, eStrm.w));
    float Tk = eStrm.y * (0.5 + 0.5 * rk2.x);
    float t0k = eStrm.z * rk2.y;
    life = eTime.z;
    if (i < 0.5) { head = true; headT = tl - t0k; tb = t0k; age = headT; life = Tk; }
    else {
      // r6: trail puffs evenly spaced along the flight (a small jitter only): fully random slots left gaps of up to two
      // spacings, which drew the trail as a string of beads; puffs born inside the fireball (trailSkip m) are skipped
      headT = Tk * (i - 0.5 + 0.3 * (rnd3(j, 93.0, seed).x - 0.5)) / (SEG - 1.0); tb = t0k + headT; age = tl - tb; trailDt = Tk / (SEG - 1.0);
      // skip distance eAux.z (m; streamers only) along the head's drag-slowed flight: the time it takes to get that far
      if (eAux.z > 0.0) { float vk = length(headV), dg = max(eVel.w, 1e-3), kq = eAux.z * dg / max(vk, 1e-3); if (kq >= 0.95 || headT < -log(1.0 - kq) / dg) return; }
    }
  }
  vec3 rA = rnd3(pid, salt, seed), rB = rnd3(pid, salt + 1.0, seed), rC = rnd3(pid, salt + 2.0, seed);
  vec3 rD = rnd3(pid, salt + 3.0, seed), rE = rnd3(pid, salt + 4.0, seed);
  if (mode > 0.5 && mode < 1.5) { tb = eStrm.z * rE.y; age = tl - tb; }
  if (!head) life *= 0.72 + 0.28 * rE.x;
  if (age < 0.0 || age >= life) return;

  float I = keyAt(tb, k0, k1, k2, k3);       // intensity when the particle was born
  float Inow = keyAt(tl, k0, k1, k2, k3);
  if (I <= 0.002) return;

  // ---- source position at birth (static anchor or sampled path of a moving entity)
  vec3 anchor = ePos.xyz;
  vec3 velA = vec3(0.0);                     // velocity of the anchor when the particle was born
  if (ePath.x >= 0.0) {
    int prow = int(ePath.x);
    float u = (tb - ePath.y) / ePath.z;
    float last = float(${PATH_W - 2});
    vec3 pa, pb;
    if (u >= last) {
      float tg = ePath.y + last * ePath.z;
      pa = texelFetch(uPathTex, ivec2(${PATH_W - 2}, prow), 0).xyz; pb = texelFetch(uPathTex, ivec2(${PATH_W - 1}, prow), 0).xyz;
      velA = (pb - pa) / max(tl - tg, 0.05);
      pa = mix(pa, pb, clamp((tb - tg) / max(tl - tg, 1e-4), 0.0, 1.0));
    } else {
      u = max(u, 0.0);
      int i0 = int(floor(u));
      pa = texelFetch(uPathTex, ivec2(i0, prow), 0).xyz; pb = texelFetch(uPathTex, ivec2(i0 + 1, prow), 0).xyz;
      velA = (pb - pa) / ePath.z;
      pa = mix(pa, pb, fract(u));
    }
    anchor += pa;
  }
  // r7b (g5-05): a streamer's trail puffs all start from ITS source point (each puff drew its own point in the source sphere, so a
  // thin trail was scattered metres off its path into a string of separate dashes / beads)
  vec3 rSrc = mode > 1.5 ? mix(rA, rS, STREAMER_COHERE) : rA;
  float sr = ePos.w * sqrt(rSrc.x), sa = 6.2831853 * rSrc.y;
  vec3 srcOff = vec3(sr * cos(sa), eOct.w * rSrc.z, sr * sin(sa));
  gSrc = anchor + srcOff;
  gFloor = ePath.w;
  gGrav = eVel.z; gDrag = max(eVel.w, 1e-3);
  if (mode > 1.5) {
    gSrc = ballistic(gSrc, headV, headT);
    if (gSrc.y < gFloor) return;
    gV0 = vec3(0.0);
    if (!head) gGrav = 0.0;
  } else {
    gV0 = coneDir(normalize(eDir.xyz), eMisc.w, eDir.w, rD.xy) * mix(eVel.x, eVel.y, pow(rD.z, eStrm.w));
  }
  float bz = rB.x * 2.0 - 1.0, bp = 6.2831853 * rB.y, br = sqrt(max(1.0 - bz * bz, 0.0));
  gBall = vec3(br * cos(bp), bz, br * sin(bp)) * pow(rB.z, 0.3333);
  float mf = eLod.z;
  gPeriod = eLod.w;
  // meander of the plume axis: sideways (across the wind) and vertical only - an along-wind component would bunch the puffs into beads
  vec2 wdir = uWind.xz / max(length(uWind.xz), 1e-3);
  float mLat = n1(tb * mf, seed), mAlong = 0.25 * n1(tb * mf + 91.0, seed + 2.0);
  gMeander = vec3(-wdir.y * mLat + wdir.x * mAlong, 0.5 * n1(tb * mf + 37.0, seed + 1.0), wdir.x * mLat + wdir.y * mAlong);
  float Iq = 0.45 + 0.55 * I;
  gHp = eRise.x * (0.7 + 0.6 * (mode > 1.5 ? mix(rC.x, rS.x, STREAMER_COHERE) : rC.x)) * Iq; gTau = max(eRise.y, 1e-3); gWInf = eRise.z; gWindF = eRise.w; gTauW = max(eMisc.z, 1e-3);
  gBetaH = eSprd.x; gBetaX = eSprd.y; gFlat = eSprd.z; gTurb = eSprd.w * eAux.y;
  if (head) { gHp = 0.0; gWInf = 0.0; gWindF = 0.0; gBetaH = 0.0; gBetaX = 0.0; }

  float R = 0.0;
  vec3 P = gSrc;
  if (!head) P = particlePos(age, R);
  float lifeF = age / life;

  // ---- size, opacity
  float sz = eSize.x + eSize.y * R + eSiz2.x * (1.0 - exp(-age / max(eSiz2.y, 1e-3))) + eSiz2.w * age;
  sz *= (1.0 - eSiz2.z + 2.0 * eSiz2.z * rC.y) * (0.6 + 0.4 * I) * eLod.x;
  sz = max(sz, eSize.z);
  // r6: flame tongues taper toward the rim of their source (shorter and narrower at the ends of a long fire), so a fire block
  // does not end in a straight vertical edge of full-height cards (g5-09: Nevada, West Virginia, Arizona)
  if (eMisc.x > 0.0 && mode < 0.5) sz *= 1.0 - FLAME_RIM * smoothstep(0.62, 1.0, length(srcOff.xz) / max(ePos.w, 0.5)) * (0.6 + 0.4 * rC.z);
  if (head) sz = eStrm.x * (0.7 + 0.6 * rC.y) * eLod.x * (1.0 - 0.6 * lifeF);
  float al = eColA.a * smoothstep(0.0, max(eFade.x, 1e-4), age) * (1.0 - smoothstep(1.0 - eFade.y, 1.0, lifeF));
  al *= min(1.0, eFade.z / max(sz, 1e-3)) * blockFade * min(1.0, I * 5.0) * (0.55 + 0.45 * I);
  if (head) al = 1.0 - smoothstep(0.8, 1.0, lifeF);

  mvPosition = modelViewMatrix * vec4(P, 1.0);
  float dist = length(mvPosition.xyz);
  al *= smoothstep(sz * 0.35, sz * 1.5, dist);           // do not smear a sprite across the lens
  if (al < 0.004) { mvPosition = vec4(0.0, 0.0, -1.0, 1.0); return; }

  // ---- orientation
  float rollDir = rC.z < 0.5 ? -1.0 : 1.0;
  float tr = 2.5 + 0.12 * ePos.w;
  float ang = 6.2831853 * rC.z + rollDir * (eTex.z * tr * (1.0 - exp(-age / tr)) + 0.012 * age);
  // debris fragments tumble end over end at a steady rate (plates turn edge-on and face-on), they do not settle like smoke
  bool frag = eTex.x > 13.5 && eTex.x < 14.5 && !head;
  float tumble = 1.0;
  if (frag) { float spin = (5.0 + 13.0 * rD.x) * rollDir; ang = 6.2831853 * rC.z + spin * age; tumble = abs(cos(0.73 * spin * age + 6.2831853 * rB.y)); }
  vec2 cs = vec2(cos(ang), sin(ang));
  vec2 ext = vec2(sz);
  if (eSize.w != 0.0) {
    float dt = 0.04;
    float R2;
    vec3 vel;
    if (head) {
      vel = headV * exp(-gDrag * headT) - vec3(0.0, gGrav / gDrag * (1.0 - exp(-gDrag * headT)), 0.0);
    } else if (age < dt) {
      vel = (particlePos(age + dt, R2) - P) / dt;
    } else {
      vel = (P - particlePos(age - dt, R2)) / dt;
    }
    vec3 vv = mat3(modelViewMatrix) * vel;
    float sp = length(vel) + 1e-4, sv2 = length(vv.xy);
    vec2 ax = sv2 > 1e-3 * sp ? vv.xy / sv2 : vec2(0.0, 1.0);
    cs = vec2(ax.y, -ax.x);
    ext.y = eSize.w > 0.0 ? sz * mix(1.0, eSize.w, sv2 / sp) : sz + sv2 * (-eSize.w);
  }
  if (mode < 0.5 && eAux.z > 0.0) {
    // where the puffs of this age are spaced further apart than their size (old smoke far down-wind, and above all the
    // trail of a MOVING source), draw each one stretched along the trail so they join into one continuous streak
    // instead of a row of beads
    vec3 vr = velA - vec3(uWind.x, 0.0, uWind.z);
    float spT = eTime.z / (eOct.x * max(0.667 * eTime.z / max(age, 1e-3) - 1.0, 1.0));   // seconds between neighbours of this age (short octaves have faded by a third of the top life)
    vec3 vv = mat3(modelViewMatrix) * vr;
    float sv2 = length(vv.xy);
    float halfLen = eAux.z * sv2 * spT;
    if (halfLen > 0.8 * sz && sv2 > 1e-3) {
      float k = smoothstep(0.8, 1.25, halfLen / sz);
      float aAl = atan(-vv.x, vv.y);
      float aa = mix(ang, aAl, k);
      cs = vec2(cos(aa), sin(aa));
      ext.y = max(sz, halfLen);
    }
  }
  if (mode > 1.5 && !head) {
    // streamer trail: stretch each puff along the head's flight path so 15 puffs draw one continuous arc of smoke
    float gh = eVel.z;
    vec3 vh = headV * exp(-gDrag * headT) - vec3(0.0, gh / gDrag * (1.0 - exp(-gDrag * headT)), 0.0);
    vec3 vv = mat3(modelViewMatrix) * vh;
    float sv2 = length(vv.xy);
    float halfLen = TRAIL_OVERLAP * sv2 * trailDt;     // r6: 1.05 -> 1.7: neighbours overlap, the arc reads as one line
    // r7: aligned along the flight at any spacing (grown puffs closer than their size were drawn round: beads), and never
    // shorter than 1.7 x their width so the tube sections overlap
    if (sv2 > 1e-3) { vec2 ax = vv.xy / sv2; cs = vec2(ax.y, -ax.x); ext.y = max(sz * 1.7, halfLen); }
  }
  if (frag) ext.x *= 0.22 + 0.78 * tumble;
  vec2 c = position.xy * ext;
  vec2 q = vec2(cs.x * c.x - cs.y * c.y, cs.y * c.x + cs.x * c.y);
  mvPosition.xy += q;
  gl_Position = projectionMatrix * mvPosition;
  ${VERT_END}

  // ---- shading inputs
  float nTiles = eTex.y + ((mode < 0.5 && oct > eOct.y - 3.5) ? eAux.x : 0.0);   // long-lived octaves may add the tiles that follow (wisps)
  float tile = eTex.x + floor(rE.z * nTiles * 0.9999);
  if (head) tile = 12.0;
  vTile = vec4(mod(tile, 4.0), floor(tile / 4.0), step(0.5, fract(rE.z * 37.0)), step(0.001, eMisc.x));
  vRot = vec4(cs, al, head ? 1.0 : eFade.w);
  vCol = mix(eColA.rgb, eColB.rgb, 1.0 - exp(-age / max(eColB.a, 1e-3)));
  float hot = exp(-age / max(eEmis.a, 1e-3));
  vEmis = eMisc.x > 0.0 ? vec4(eEmis.rgb * (0.5 + 0.5 * I), eMisc.x * (1.0 - lifeF) * (0.7 + 0.3 * rC.x)) : vec4(eEmis.rgb * hot * I * (0.45 + 1.1 * rD.z * rD.z), 0.0);
  if (head) vEmis = vec4(eEmis.rgb * 4.0 + vec3(3.0, 1.6, 0.5), 0.0);
  vec3 offN = (srcOff + gBall * R * vec3(1.0, gFlat, 1.0)) / (ePos.w + R + 0.5);
  float sunward = dot(offN, uKeyDir);
  vLit.x = mix(1.0 - eTex.w, 1.0, smoothstep(-0.9, 0.55, sunward));
  vLit.y = eMisc.y * min(1.0, lifeF * 1.5);
  float worldY = P.y + viewMatrix[1][0] * q.x + viewMatrix[1][1] * q.y;
  vLit.z = (worldY - gFloor) / clamp(0.45 * sz, 0.4, 5.0);
  vec3 dS = P - anchor;
  vGlow = eGlow.rgb * Inow / (1.0 + dot(dS, dS) / (eGlow.a * eGlow.a));
  vFl = vec3(rE.y * 61.0 + rC.x * 7.0, lifeF, 0.55 + 0.45 * tumble);
  if (mode > 1.5 && !head) vFl.x = -1.0;    // r6b: marks a streamer trail puff for the fragment shader (vFl.x is a flame phase only)
}`;

const FRAG = /* glsl */`
${FRAG_PARS}
${GLSL_LIGHTING}
${GLSL_NOISE}
uniform float uTime;
${GLSL_SMOKE_SHADOW}
uniform sampler2D uAtlas;
varying vec2 vUv;
varying vec4 vTile;
varying vec4 vRot;
varying vec3 vCol;
varying vec4 vEmis;
varying vec3 vLit;
varying vec3 vGlow;
varying vec3 vFl;    // flame: per-particle phase, life fraction, tumble (debris)
uniform vec3 uKeyDir;
#define CLOUD_SH_ELEV vec2(0.07, 0.26)
#define SPRAY_SCATTER vec2(0.85, 1.35)   // r6: water spray / steam: share of the sun scattered regardless of the normal, sky-light gain
// r6b: the r6 scatter term flattened sunlit spray columns into white blobs (it dropped the normal and most of the texture): it now
// keeps part of the directional shading (x) and of the texture's crevice AO (y), and replaces only a share of the lit shading
// (z for spray / steam, w for the smoke trails of streamer debris, which are smoke, not water)
#define SPRAY_FORM vec4(0.55, 0.6, 0.6, 0.4)
#define TRAIL_TUBE 0.8   // r7: share of a streamer trail puff's alpha taken from a smooth tube profile (0 = the puff tile as before); r7b 0.65 -> 0.8
#define TRAIL_SMOOTH 0.75 // r7b: share of a trail puff's shading normal / crevice texture replaced by a smooth cylinder (0 = lumpy puff)

// black-body-ish ramp of a hydrocarbon flame, scene-referred (sunlit white is about 1)
vec3 flameRamp(float h) {
  vec3 c = vec3(0.42, 0.03, 0.0) * smoothstep(0.0, 0.22, h);
  c = mix(c, vec3(1.45, 0.25, 0.02), smoothstep(0.14, 0.48, h));
  c = mix(c, vec3(2.5, 0.78, 0.07), smoothstep(0.40, 0.80, h));
  c = mix(c, vec3(3.3, 1.75, 0.42), smoothstep(0.76, 0.94, h));
  c = mix(c, vec3(3.9, 2.85, 1.35), smoothstep(0.92, 1.06, h));   // the white-yellow core at the root of a tongue
  return c;
}

void main() {
  ${FRAG_BEGIN}
  vec2 suv = vUv;
  float tip = 0.0, fn = 0.5, fl = 1.0;
  if (vTile.w > 0.5) {
    // a living flame (stateless: uTime is the director's ambient clock, vFl.x a per-particle phase): turbulence flows up through
    // the tongue faster than the sprite rises, tearing its upper half into licks; the root stays put and the tip whips about
    tip = clamp(vUv.y * 0.5 + 0.5, 0.0, 1.0);
    float ft = uTime * 2.3 + vFl.x;
    vec2 q = vec2(vUv.x * 1.25 + vFl.x * 0.37, vUv.y * 0.85 - ft);
    float w1 = phNoise2(q * 2.1), w2 = phNoise2(q * 2.1 + vec2(5.2, 1.3));
    fn = phNoise2(vec2(vUv.x * 4.6, vUv.y * 2.8 - ft * 1.7) + vFl.x * 1.3);
    float amp = 0.08 + 0.55 * tip * tip;
    suv = vec2(vUv.x * (0.85 + 0.3 * fract(vFl.x * 0.13)) + (w1 - 0.5 + 0.6 * (fn - 0.5)) * amp, vUv.y + (w2 - 0.5) * 0.45 * amp);
    fl = 0.84 + 0.32 * phNoise2(vec2(uTime * 9.0 + vFl.x * 3.0, vFl.x));     // each tongue flickers on its own
  }
  vec2 tuv = suv * 0.5 + 0.5;
  tuv.x = mix(tuv.x, 1.0 - tuv.x, vTile.z);
  vec4 tx = texture2D(uAtlas, (vTile.xy + clamp(tuv, 0.003, 0.997)) * 0.25);
  float ff = clamp(vLit.z, 0.0, 1.0);
  // ageing: the silhouette softens into a haze (so old puffs merge instead of reading as discs) and thin parts erode away
  float er = 0.3 * vLit.y * vLit.y;
  float prof = max(1.0 - dot(vUv, vUv), 0.0);
  float a = clamp((tx.a - er) / (1.0 - er), 0.0, 1.0) * mix(1.0, min(1.0, prof * sqrt(prof) * 1.6), vLit.y);
  // r7 (g5-05): a streamer's trail puff (vFl.x = -1) is drawn as a soft TUBE section along its stretched axis instead of the
  // lumpy puff silhouette, so neighbours merge into one smoke trail rather than a chain of round beads
  if (vFl.x < -0.5 && vTile.w < 0.5) {
    float tx2 = 1.0 - smoothstep(0.0, 1.0, abs(vUv.x)), ty2 = 1.0 - smoothstep(0.15, 1.0, abs(vUv.y));
    float tube = tx2 * (0.6 + 0.4 * tx2) * ty2;
    a = mix(a, tube * (0.5 + 0.5 * tx.a), TRAIL_TUBE);
  }
  a *= vRot.z * ff * ff * (3.0 - 2.0 * ff);
  if (a < 0.003) discard;
  vec3 col;
  float addv = vRot.w;
  if (vTile.w > 0.5) {
    // heat: the tongue's own pattern, cooler toward the tip and torn by the turbulence; the tips burn dark orange-red and
    // shed soot (opaque, not additive), the root is a white-yellow core
    float heat = clamp(tx.b * vEmis.w * 1.25 + (vEmis.w - 0.6) * 0.5, 0.0, 1.0);
    heat = heat * mix(1.26, 0.45, pow(tip, 1.2)) + 0.28 * (fn - 0.5) * (0.3 + tip);
    heat = clamp(heat * (0.9 + 0.2 * fl), 0.0, 1.08);
    col = flameRamp(heat) * vEmis.rgb * fl;
    float soot = (1.0 - smoothstep(0.1, 0.36, heat)) * smoothstep(0.3, 0.85, tip) * smoothstep(0.05, 0.3, tx.a);
    vec3 sootCol = vec3(0.022, 0.019, 0.017) * (0.5 * (uAmbientSky + uAmbientGround) + vGlow * 0.5) + flameRamp(heat) * 0.06;
    col = mix(col, sootCol, soot);
    a *= max(smoothstep(0.03, 0.26, heat), soot * 0.75 * (1.0 - 0.6 * vFl.y));
    addv *= 1.0 - soot;
  } else {
    vec2 nt = tx.rg * 2.0 - 1.0;
    nt.x *= 1.0 - 2.0 * vTile.z;
    vec2 ns = vUv * 0.62 + nt * mix(0.62, 0.22, vLit.y);  // big old puffs are smooth, young ones crisp
    // r7b (g5-05): a streamer's trail section is shaded as a smooth cylinder across its axis (each puff's own lumps and crevices
    // drew every section as a bead, at every tier)
    float txb = tx.b;
    if (vFl.x < -0.5) { ns = mix(ns, vec2(vUv.x * 0.8, 0.0) + nt * 0.12, TRAIL_SMOOTH); txb = mix(tx.b, 0.45, TRAIL_SMOOTH); }   // (trail fragments only: no cost for the rest)
    vec2 nv = vec2(vRot.x * ns.x - vRot.y * ns.y, vRot.y * ns.x + vRot.x * ns.y);
    float l2 = dot(nv, nv);
    if (l2 > 0.94) { nv *= sqrt(0.94 / l2); l2 = 0.94; }
    vec3 N = vec3(nv, sqrt(1.0 - l2)) * mat3(viewMatrix);
    vec3 amb0 = phAmbient(N);
    // light scattered inside the smoke is nearly isotropic: the underside of a pall is dark, not a black lid
    vec3 amb = mix(amb0, 0.5 * (uAmbientSky + uAmbientGround), 0.45);
    vec3 direct = phIrradianceWrap(N, 0.4) - amb0;
    // the light that reaches this puff: cloud shadow, and the smoke ABOVE it (the pall over a column's base; its own slice of the
    // column is the self-shadow term below)
    // r6: under a low sun the cloud-shadow lookup runs ~cot(elevation) metres sideways per metre of height, so every few
    // metres of a tall plume samples a different cloud: regular horizontal bands across the whole pall (am_dec8, sun 7 deg).
    // The shadow of a cloud on a plume is faded out below CLOUD_SH_ELEV (sin of 4 -> 15 deg elevation of the key light).
    float shf = 1.0;
#ifdef USE_FOG
    float csK = 0.8 * smoothstep(CLOUD_SH_ELEV.x, CLOUD_SH_ELEV.y, uKeyDir.y);
  #ifdef PH_CLOUD_SHADOW_HAS_SMOKE
    shf *= mix(1.0, phCloudShadowOnly(vFogViewPos), csK);     // a plume is hundreds of metres across: softened (light from the sunlit
  #else                                                         // surroundings reaches into a cloud-shadowed column)
    shf *= mix(1.0, phCloudShadow(vFogViewPos), csK);
  #endif
    shf *= pow(phSmokeShadowAbove(cameraPosition + vFogViewPos * mat3(viewMatrix), 220.0), 0.75);
#endif
    direct *= shf;
    float ao = 1.0 - 0.5 * txb;
    col = vCol * (direct * vLit.x * (0.75 + 0.25 * ao) + amb * ao * (0.55 + 0.45 * vLit.x));
    // r6: water spray and steam (bright, neutral albedo) are a scattering medium, not a lit surface: sunlight reaches every
    // droplet whatever the sprite's normal, and the whole sky dome lights it - a burst of spray reads white, not grey-brown
    float wet = smoothstep(0.35, 0.6, min(vCol.r, min(vCol.g, vCol.b))) * (1.0 - smoothstep(0.06, 0.16, vCol.r - vCol.b));
    wet *= vFl.x < -0.5 ? SPRAY_FORM.w : SPRAY_FORM.z;
    if (wet > 0.0) {
      float dirK = mix(1.0, 1.35 * clamp(dot(N, uSunDir) * 0.5 + 0.5, 0.0, 1.0), SPRAY_FORM.x);
      col = mix(col, vCol * (uSunColor * shf * SPRAY_SCATTER.x * dirK + mix(amb, uAmbientSky, 0.6) * SPRAY_SCATTER.y) * (1.0 - SPRAY_FORM.y + SPRAY_FORM.y * ao), wet);
    }
    col += (vCol + 0.05) * vGlow * (0.6 - 0.4 * N.y);     // fire light from below
    // incandescence: a hot particle glows all over, a cooling one only through its crevices
    float hotness = clamp(max(vEmis.r, vEmis.g) * 0.3, 0.0, 1.0);
    float hw = mix(0.05 + 0.95 * txb * txb, 0.30 + 0.70 * txb, hotness);
    col += vEmis.rgb * hw * vec3(1.0, 0.40 + 0.85 * hw, 0.20 + 1.6 * hw * hw);   // lumps cool to deep red first, crevices stay yellow-orange
    col *= vFl.z;                                         // a tumbling fragment catches the light face-on, darkens edge-on (1 for smoke)
  }
  gl_FragColor = vec4(col, 1.0);
  ${FRAG_END}
  gl_FragColor = vec4(gl_FragColor.rgb * a, a * (1.0 - addv));
}`;

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _mat = new THREE.Matrix4();

/** An anchor shared by the emitters of one fire / impact / custom effect. */
export class FxGroup {
  constructor(id, kind) {
    this.id = id; this.kind = kind;
    this.tStart = 0; this.tEnd = 0;            // sim-time window in which anything may be visible
    this.attachId = null; this.entity = null; this.local = [0, 0, 0];
    this.pos = new THREE.Vector3();            // static global position (unattached)
    this.now = [0, 0, 0];                      // global position this frame
    this.floorY = -1e6;
    this.emitters = [];
    this.decals = [];
    this.light = null;                         // { radius, color:[r,g,b], power, flicker, t0, t1, keys?, flash? }
    this.pathRow = -1; this.pathDt = 1; this.pathK = 0; this.pathKeys = null; this.pathPos = null;
    this.maxLife = 0;
    this.missing = false;
    this.spec = null;
  }
}

export class ParticleField {
  /**
   * @param {object} app
   * @param {THREE.Texture} atlas
   * @param {object} o  { maxParticles, maxEmitters, maxPaths, lodPx }
   */
  constructor(app, atlas, o = {}) {
    this.app = app;
    this.maxBlocks = Math.min(IDX_MASK + 1, Math.ceil((o.maxParticles || 60000) / BLOCK));
    this.maxRows = o.maxEmitters || 512;
    this.maxPaths = o.maxPaths || 96;
    this.lodPx = o.lodPx || 6;
    this.qScale = o.qScale || 1;

    const blockH = Math.ceil(this.maxBlocks / BLOCK_TEX_W);
    this.blockData = new Float32Array(BLOCK_TEX_W * blockH * 4);
    this.blockTex = new THREE.DataTexture(this.blockData, BLOCK_TEX_W, blockH, THREE.RGBAFormat, THREE.FloatType);
    this.emitData = new Float32Array(ROW_W * this.maxRows * 4);
    this.emitTex = new THREE.DataTexture(this.emitData, ROW_W, this.maxRows, THREE.RGBAFormat, THREE.FloatType);
    this.pathData = new Float32Array(PATH_W * this.maxPaths * 4);
    this.pathTex = new THREE.DataTexture(this.pathData, PATH_W, this.maxPaths, THREE.RGBAFormat, THREE.FloatType);
    for (const t of [this.blockTex, this.emitTex, this.pathTex]) {
      t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; t.needsUpdate = true;
    }
    this.freeRows = []; for (let i = this.maxRows - 1; i >= 0; i--) this.freeRows.push(i);
    this.freePaths = []; for (let i = this.maxPaths - 1; i >= 0; i--) this.freePaths.push(i);
    this.groups = [];
    this.groupById = new Map();

    // candidate block arrays (candidates may exceed the pool; the farthest are dropped)
    const cap = IDX_MASK + 1;
    this._keyBuf = new ArrayBuffer(cap * 4);
    this._keyViews = [];
    for (let n = 64; n <= cap; n *= 2) this._keyViews.push(new Uint32Array(this._keyBuf, 0, n));
    this._keys = this._keyViews[this._keyViews.length - 1];
    this._bRow = new Uint16Array(cap); this._bOct = new Int8Array(cap); this._bJ0 = new Float32Array(cap); this._bFade = new Float32Array(cap);
    this._planes = new Float64Array(24);
    this._c = [0, 0, 0, 0];
    this._gp = [0, 0, 0];
    this.keyDir = new THREE.Vector3(0, 1, 0);
    this.stats = { particles: 0, blocks: 0, candidates: 0, emitters: 0, groups: 0, dropped: 0 };

    const geo = new THREE.InstancedBufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    geo.setIndex([0, 1, 2, 0, 2, 3]);
    geo.instanceCount = 0;
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e7);
    this.uniforms = app.makeUniforms({
      uEmitTex: { value: this.emitTex }, uBlockTex: { value: this.blockTex }, uPathTex: { value: this.pathTex },
      uAtlas: { value: atlas }, uKeyDir: { value: this.keyDir }, uVeer: { value: o.veer != null ? o.veer : 0.22 }, ...smokeShadowUniforms(),
    });
    this.material = new THREE.ShaderMaterial({
      name: 'fx-particles', uniforms: this.uniforms, vertexShader: VERT, fragmentShader: FRAG,
      fog: true, transparent: true, depthWrite: false, depthTest: true, side: THREE.DoubleSide,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
    });
    this.mesh = new THREE.Mesh(geo, this.material);
    this.mesh.name = 'fx-particles';
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 900;
    this.mesh.castShadow = false; this.mesh.receiveShadow = false;
    app.world.add(this.mesh);
  }

  // ---- groups / emitters -------------------------------------------------------------------
  addGroup(group) {
    if (this.groupById.has(group.id)) this.removeGroup(group.id);
    this.groups.push(group);
    this.groupById.set(group.id, group);
    return group;
  }
  removeGroup(id) {
    const g = this.groupById.get(id);
    if (!g) return false;
    for (const em of g.emitters) this.freeRows.push(em.row);
    if (g.pathRow >= 0) this.freePaths.push(g.pathRow);
    this.groupById.delete(id);
    const i = this.groups.indexOf(g);
    if (i >= 0) this.groups.splice(i, 1);
    return true;
  }
  clear() { for (const g of this.groups.slice()) this.removeGroup(g.id); }

  /** Add an emitter (definition = EMITTER_DEFAULTS overrides) to a group.  Returns the emitter instance or null if the table is full. */
  addEmitter(group, def) {
    if (!this.freeRows.length) return null;
    const d = { ...EMITTER_DEFAULTS };
    for (const k in def) if (def[k] !== undefined && def[k] !== null) d[k] = def[k];
    const steady = !Number.isFinite(d.t0);      // always-on emitter (no start): its clock wraps seamlessly
    if (steady) { d.t0 = 0; d.t1 = Infinity; d.keys = null; d.mode = MODE.PLUME; }
    const row = this.freeRows.pop();
    const q = this.qScale;
    let count;
    const seg = BLOCK * Math.max(1, Math.round(d.segs || 1));          // streamers: particles per streamer
    if (d.mode === MODE.STREAMER) count = Math.max(seg, Math.round(d.count * Math.min(1, 0.4 + 0.6 * q) / seg) * seg);
    else count = Math.max(BLOCK, Math.round(d.count * q / BLOCK) * BLOCK);
    const sizeScale = d.mode === MODE.STREAMER ? 1 : Math.pow(Math.max(d.count, BLOCK) / count, d.mode === MODE.PLUME ? 0.4 : 0.33);
    const em = {
      row, def: d, group, count, seg, octaves: Math.max(1, d.octaves | 0), sizeScale,
      steady, wrapP: 16 * d.life,
      t0: d.t0, dur: (Number.isFinite(d.t1) ? d.t1 : 1e7) - d.t0,
      seed: (d.seed != null ? d.seed : (hashStr(group.id) % 9973) + group.emitters.length * 131) % 16000,
      vMean: [0, 0, 0],
    };
    const coneMean = 0.5 * (Math.cos(d.cone) + Math.cos(d.coneMin));
    const sMean = 0.5 * (d.speed[0] + d.speed[1]) * coneMean;
    const dl = Math.hypot(d.dir[0], d.dir[1], d.dir[2]) || 1;
    em.vMean[0] = d.dir[0] / dl * sMean; em.vMean[1] = d.dir[1] / dl * sMean; em.vMean[2] = d.dir[2] / dl * sMean;
    em.lifeMax = d.life + (d.mode === MODE.STREAMER ? d.trailT + d.delay : d.delay);
    em.end = steady ? Infinity : em.t0 + (d.mode === MODE.PLUME ? em.dur : 0) + em.lifeMax;
    if (steady) em.dur = 1e7;
    // spacing-driven minimum sprite radius of the shortest octave (see LOD in gather())
    em.sOct0 = 2.4 * Math.max(4, d.rise / Math.max(d.riseTau, 1e-3) * 0.6, d.speed[1] * 0.5) * (d.life / Math.pow(2, em.octaves - 1)) / count;
    group.emitters.push(em);
    group.maxLife = Math.max(group.maxLife, em.lifeMax);
    this._writeRow(em);
    return em;
  }

  _writeRow(em) {
    const d = em.def, E = this.emitData, o = em.row * ROW_W * 4;
    const set = (i, a, b, c, w) => { const k = o + i * 4; E[k] = a; E[k + 1] = b; E[k + 2] = c; E[k + 3] = w; };
    set(0, 0, 0, 0, d.radius);
    set(1, 0, Math.min(em.dur, 1e7), d.life, d.mode);
    set(2, em.count, em.octaves, em.seed, d.srcHeight);
    set(3, d.rise, d.riseTau, d.wInf, d.wind);
    set(4, d.betaH, d.betaX, d.flat, d.turb);
    set(5, d.size, d.sizeK, 0, d.stretch);
    set(6, d.sizeGrow, d.sizeTau, d.sizeVar, d.sizeLin);
    set(7, d.colA[0], d.colA[1], d.colA[2], d.alpha);
    set(8, d.colB[0], d.colB[1], d.colB[2], d.colTau);
    set(9, d.emis[0], d.emis[1], d.emis[2], d.emisTau);
    set(10, d.fadeIn, d.fadeOut, d.densRef, d.additive);
    set(11, d.tile0, d.tiles, d.roll, d.shadow);
    set(12, d.dir[0], d.dir[1], d.dir[2], d.cone);
    set(13, d.speed[0], d.speed[1], d.gravity, d.drag);
    set(14, d.glow[0], d.glow[1], d.glow[2], d.glowH);
    // intensity keys in emitter-local time, padded / resampled to 8
    const keys = normalizeKeys(d.keys, d.t0);
    for (let i = 0; i < 4; i++) set(15 + i, keys[i * 4], keys[i * 4 + 1], keys[i * 4 + 2], keys[i * 4 + 3]);
    em.keys = keys;
    set(19, -1, 0, 1, d.floorY);
    set(20, d.heat, d.erode, d.windTau, d.coneMin);
    set(21, d.headSize, d.trailT, d.delay, d.speedPow);
    let mf = 1 / (6 + 0.5 * d.radius), wrapN = 4194304, mPeriod = 1e6;
    if (em.steady) { mPeriod = Math.max(1, Math.round(em.wrapP * mf)); mf = mPeriod / em.wrapP; wrapN = 16 * em.count; }
    set(22, em.sizeScale, wrapN, mf, mPeriod);
    set(23, d.tilesOld, 1, d.mode === MODE.STREAMER ? (d.trailSkip || 0) : d.mode === MODE.PLUME && d.sizeK > 0 && !d.stretch ? 3.5 : 0, em.seg);   // z: plume trail stretch | streamer trail skip (m, r6)
  }

  // ---- anchors -----------------------------------------------------------------------------
  /** Global position of a group's anchor at sim time t (pure function of t). */
  evalAnchor(g, t, out) {
    const e = g.entity;
    if (!e) { out[0] = g.pos.x; out[1] = g.pos.y; out[2] = g.pos.z; return out; }
    if (e.localToWorld) e.localToWorld(t, g.local, _v);
    else {
      e.getPosition(t, _v);
      const l = g.local;
      if ((l[0] || l[1] || l[2]) && e.getQuaternion) {
        const x = _v.x, y = _v.y, z = _v.z;
        e.getQuaternion(t, _q);
        _v.set(l[0], l[1], l[2]).applyQuaternion(_q);
        _v.x += x; _v.y += y; _v.z += z;
      } else { _v.x += l[0]; _v.y += l[1]; _v.z += l[2]; }
    }
    out[0] = _v.x; out[1] = _v.y; out[2] = _v.z;
    return out;
  }

  _updateAnchor(g, t, ax, az) {
    this.evalAnchor(g, t, g.now);
    if (!g.entity) return;
    if (g.pathRow < 0) {
      if (!this.freePaths.length) return;
      g.pathRow = this.freePaths.pop();
      g.pathKeys = new Int32Array(PATH_W - 1).fill(-2147483648);
      g.pathPos = new Float64Array((PATH_W - 1) * 3);
      g.pathDt = Math.max(0.05, g.maxLife / (PATH_W - 3));
    }
    const n = PATH_W - 1, dt = g.pathDt, kLast = Math.floor(t / dt), P = this.pathData, o = g.pathRow * PATH_W * 4, c = this._c;
    g.pathK = kLast - (n - 1);
    for (let i = 0; i < n; i++) {
      const k = g.pathK + i, slot = ((k % n) + n) % n;
      if (g.pathKeys[slot] !== k) {
        this.evalAnchor(g, k * dt, c);
        g.pathPos[slot * 3] = c[0]; g.pathPos[slot * 3 + 1] = c[1]; g.pathPos[slot * 3 + 2] = c[2];
        g.pathKeys[slot] = k;
      }
      P[o + i * 4] = g.pathPos[slot * 3] - ax; P[o + i * 4 + 1] = g.pathPos[slot * 3 + 1]; P[o + i * 4 + 2] = g.pathPos[slot * 3 + 2] - az;
    }
    P[o + n * 4] = g.now[0] - ax; P[o + n * 4 + 1] = g.now[1]; P[o + n * 4 + 2] = g.now[2] - az;
  }

  /** Anchor position at an earlier sim time (CPU mirror of the shader's path lookup). */
  _anchorAt(g, tAbs, tNow, out) {
    if (g.pathRow < 0) { out[0] = g.now[0]; out[1] = g.now[1]; out[2] = g.now[2]; return out; }
    const n = PATH_W - 1, dt = g.pathDt;
    let u = tAbs / dt - g.pathK;
    const pp = g.pathPos;
    if (u >= n - 1) {
      const slot = (((g.pathK + n - 1) % n) + n) % n, tg = (g.pathK + n - 1) * dt;
      const f = Math.min(1, Math.max(0, (tAbs - tg) / Math.max(tNow - tg, 1e-4)));
      out[0] = pp[slot * 3] + (g.now[0] - pp[slot * 3]) * f; out[1] = pp[slot * 3 + 1] + (g.now[1] - pp[slot * 3 + 1]) * f; out[2] = pp[slot * 3 + 2] + (g.now[2] - pp[slot * 3 + 2]) * f;
      return out;
    }
    if (u < 0) u = 0;
    const i0 = Math.floor(u), f = u - i0;
    const s0 = (((g.pathK + i0) % n) + n) % n, s1 = (((g.pathK + i0 + 1) % n) + n) % n;
    out[0] = pp[s0 * 3] + (pp[s1 * 3] - pp[s0 * 3]) * f; out[1] = pp[s0 * 3 + 1] + (pp[s1 * 3 + 1] - pp[s0 * 3 + 1]) * f; out[2] = pp[s0 * 3 + 2] + (pp[s1 * 3 + 2] - pp[s0 * 3 + 2]) * f;
    return out;
  }

  /** CPU mirror of the shader kinematics for the mean particle of an emitter: offset from the source at `age`.  out = [x, y, z, plumeRadius]. */
  _meanOffset(em, age, baseY, I, out) {
    const d = em.def, w = this.app.env.wind;
    const k = Math.max(d.drag, 1e-3), e = (1 - Math.exp(-k * age)) / k;
    let x = em.vMean[0] * e, y = em.vMean[1] * e - d.gravity / k * (age - e), z = em.vMean[2] * e;
    const h = d.rise * (0.45 + 0.55 * I) * (1 - Math.exp(-age / Math.max(d.riseTau, 1e-3))) + d.wInf * age;
    y += h;
    const tw = Math.max(d.windTau, 1e-3), te = age - tw * (1 - Math.exp(-age / tw));
    const alt = Math.max(baseY + y, 0);
    const S = d.wind * (0.7 + 0.9 * (1 - Math.exp(-alt / 250)));
    const va = this.uniforms.uVeer.value * (1 - Math.exp(-alt / 600)), cv = Math.cos(va), sv = Math.sin(va);
    const wx = (cv * w.x - sv * w.z) * S, wz = (sv * w.x + cv * w.z) * S;
    x += wx * te; z += wz * te;
    if (baseY + y < d.floorY) y = d.floorY - baseY;
    out[0] = x; out[1] = y; out[2] = z;
    out[3] = d.betaH * h + d.betaX * Math.hypot(wx, wz) * te;
    return out;
  }

  // ---- per frame ---------------------------------------------------------------------------
  /**
   * Position anchors, cull + LOD + depth-sort blocks, upload tables.
   * @param {number} t  sim time
   */
  update(t) {
    const app = this.app, cam = app.camera, env = app.env;
    // anchor of the mesh: floating origin (keeps float32 data near zero)
    const ax = app.origin.x, az = app.origin.z;
    this.mesh.position.set(ax, 0, az);
    this.keyDir.copy(env.sunDir.y > -0.03 ? env.sunDir : env.moonDir);

    // frustum planes in GLOBAL coordinates (the camera is a direct child of the translated world group)
    cam.updateMatrix();
    _mat.copy(cam.matrix).invert().premultiply(cam.projectionMatrix);
    const me = _mat.elements, pl = this._planes;
    for (let i = 0; i < 5; i++) {              // left, right, bottom, top, near
      const s = (i & 1) ? -1 : 1, r = i >> 1;
      let a, b, c, dd;
      if (i < 4) { a = me[3] + s * me[r]; b = me[7] + s * me[4 + r]; c = me[11] + s * me[8 + r]; dd = me[15] + s * me[12 + r]; }
      else { a = me[3] + me[2]; b = me[7] + me[6]; c = me[11] + me[10]; dd = me[15] + me[14]; }
      const inv = 1 / (Math.hypot(a, b, c) || 1);
      pl[i * 4] = a * inv; pl[i * 4 + 1] = b * inv; pl[i * 4 + 2] = c * inv; pl[i * 4 + 3] = dd * inv;
    }
    const cx = cam.position.x, cy = cam.position.y, cz = cam.position.z;
    const pxScale = 2 * Math.tan(cam.fov * Math.PI / 360) / Math.max(1, app.uniforms.uResolution.value.y);   // metres per pixel per metre of distance

    const E = this.emitData, keys = this._keys, bRow = this._bRow, bOct = this._bOct, bJ0 = this._bJ0, bFade = this._bFade;
    const c4 = this._c, gp = this._gp, capN = IDX_MASK + 1;
    let n = 0, nEm = 0, nGr = 0;

    for (let gi = 0; gi < this.groups.length; gi++) {
      const g = this.groups[gi];
      if (t < g.tStart || t > g.tEnd || g.missing) continue;
      nGr++;
      this._updateAnchor(g, t, ax, az);
      const hasPath = g.pathRow >= 0;
      let moveK = 1, relSpeed = 0;
      if (hasPath) {            // a source moving through the air spaces its particles out: adapt LOD, meander and minimum size
        const nn = PATH_W - 1, slot = (((g.pathK + nn - 2) % nn) + nn) % nn, pp = g.pathPos;
        const idt = 1 / Math.max(t - (g.pathK + nn - 2) * g.pathDt, 1e-3), w = env.wind;
        const vx = (g.now[0] - pp[slot * 3]) * idt, vy = (g.now[1] - pp[slot * 3 + 1]) * idt, vz = (g.now[2] - pp[slot * 3 + 2]) * idt;
        if (vx * vx + vy * vy + vz * vz > 0.04) {
          relSpeed = Math.hypot(vx - w.x, vy - w.y, vz - w.z);
          moveK = Math.max(1, relSpeed / Math.max(Math.hypot(w.x, w.z), 2.5));
        }
      }
      for (let ei = 0; ei < g.emitters.length; ei++) {
        const em = g.emitters[ei], d = em.def;
        let tl = t - em.t0;
        if (em.steady) tl = (((t % em.wrapP) + em.wrapP) % em.wrapP) + em.wrapP;
        else if (tl < 0 || t > em.end) continue;
        nEm++;
        const o = em.row * ROW_W * 4;
        E[o + 4] = tl;
        // dynamic texels: position, path window
        if (hasPath) {
          E[o] = d.offset[0]; E[o + 1] = d.offset[1]; E[o + 2] = d.offset[2];
          E[o + 76] = g.pathRow; E[o + 77] = tl - (t - g.pathK * g.pathDt); E[o + 78] = g.pathDt;
        } else {
          E[o] = g.now[0] + d.offset[0] - ax; E[o + 1] = g.now[1] + d.offset[1]; E[o + 2] = g.now[2] + d.offset[2] - az;
          E[o + 76] = -1;
        }
        E[o + 79] = d.floorY > -1e5 ? d.floorY : g.floorY;
        E[o + 93] = 1 / moveK;

        const I = keyAtJS(em.keys, Math.min(tl, em.dur));
        const bias = d.sortBias;

        if (d.mode === MODE.PLUME) {
          const Z = em.octaves, m = em.count;
          // distance LOD from the emitter base
          const bx = g.now[0] + d.offset[0], by = g.now[1] + d.offset[1], bz = g.now[2] + d.offset[2];
          const dBase = Math.hypot(bx - cx, by - cy, bz - cz);
          const sTarget = this.lodPx * pxScale * dBase * d.lod;
          const sOct0 = em.sOct0 * moveK;
          let zF = sTarget > sOct0 ? Math.log2(sTarget / sOct0) : 0;
          if (zF > Z - 1) zF = Z - 1;
          const z0 = Math.floor(zF);
          E[o + 22] = zF > 0 ? Math.min(sOct0 * Math.pow(2, zF) * 0.8, sTarget) : 0;     // sMin
          const ageLo = Math.max(0, tl - em.dur);
          for (let z = z0; z < Z; z++) {
            const Lz = d.life * Math.pow(2, z - (Z - 1)), dz = Lz / m;
            const fade = z === z0 ? 1 - (zF - z0) : 1;
            if (fade < 0.02) continue;
            const ageHi = Math.min(Lz, tl + dz);
            for (let j0 = 0; j0 < m; j0 += BLOCK) {
              const a0 = j0 * dz, a1 = a0 + BLOCK * dz;
              if (a0 > ageHi || a1 < ageLo) continue;
              const am = Math.min(Math.max(0.5 * (a0 + a1), ageLo), ageHi);
              if (hasPath) this._anchorAt(g, t - am, t, gp); else { gp[0] = g.now[0]; gp[1] = g.now[1]; gp[2] = g.now[2]; }
              this._meanOffset(em, am, gp[1] + d.offset[1], I, c4);
              const px = gp[0] + d.offset[0] + c4[0], py = gp[1] + d.offset[1] + c4[1], pz = gp[2] + d.offset[2] + c4[2];
              // bounding radius: plume radius + sprite + half the segment length
              const R = c4[3], spr = d.size + d.sizeK * R + Math.abs(d.sizeGrow) + d.sizeLin * am + E[o + 22];
              const rad = d.radius + R * 1.6 + spr * 1.6 + 0.5 * (a1 - a0) * (Math.abs(d.speed[1]) + 8) + 2;
              if (pl[0] * px + pl[1] * py + pl[2] * pz + pl[3] < -rad || pl[4] * px + pl[5] * py + pl[6] * pz + pl[7] < -rad ||
                  pl[8] * px + pl[9] * py + pl[10] * pz + pl[11] < -rad || pl[12] * px + pl[13] * py + pl[14] * pz + pl[15] < -rad ||
                  pl[16] * px + pl[17] * py + pl[18] * pz + pl[19] < -rad) continue;
              if (n >= capN) break;
              let dist = Math.hypot(px - cx, py - cy, pz - cz) - bias;
              if (dist < 0) dist = 0;
              let qd = (Math.log2(1 + dist) * QK) | 0; if (qd > QMAX) qd = QMAX;
              keys[n] = (((QMAX - qd) << IDX_BITS) | n) >>> 0;
              bRow[n] = em.row; bOct[n] = z; bJ0[n] = j0; bFade[n] = fade;
              n++;
            }
          }
        } else {
          // burst / streamers: one centre for the whole cloud
          const am = Math.min(tl, d.life * 0.6);
          this._meanOffset(em, am, g.now[1] + d.offset[1], 1, c4);
          const px = g.now[0] + d.offset[0] + c4[0], py = g.now[1] + d.offset[1] + c4[1], pz = g.now[2] + d.offset[2] + c4[2];
          const reach = d.radius + (d.speed[1] / Math.max(d.drag, 0.05)) * (1 - Math.exp(-Math.max(d.drag, 0.05) * Math.min(tl, d.life + d.trailT))) + c4[3] * 1.6 +
            d.size + Math.abs(d.sizeGrow) + d.sizeLin * am + 0.5 * d.gravity * Math.min(tl, 12) ** 2 * 0.3 + 5;
          if (pl[0] * px + pl[1] * py + pl[2] * pz + pl[3] < -reach || pl[4] * px + pl[5] * py + pl[6] * pz + pl[7] < -reach ||
              pl[8] * px + pl[9] * py + pl[10] * pz + pl[11] < -reach || pl[12] * px + pl[13] * py + pl[14] * pz + pl[15] < -reach ||
              pl[16] * px + pl[17] * py + pl[18] * pz + pl[19] < -reach) continue;
          const dist0 = Math.hypot(px - cx, py - cy, pz - cz);
          // count LOD: when the typical sprite is only a few pixels, use fewer (prefix-stable) particles
          let use = em.count;
          if (d.mode === MODE.BURST && d.lod > 0) {
            const sprPx = (d.size + 0.5 * Math.abs(d.sizeGrow) + d.sizeK * c4[3]) / Math.max(pxScale * dist0, 1e-6);
            const f = Math.min(1, Math.max(0.3, sprPx / (this.lodPx * 0.8 * d.lod)));
            use = em.count * f;
            E[o + 88] = em.sizeScale * Math.pow(1 / f, 0.33);
          }
          let dist = dist0 - bias; if (dist < 0) dist = 0;
          let qd = (Math.log2(1 + dist) * QK) | 0; if (qd > QMAX) qd = QMAX;
          for (let j0 = 0; j0 < use; j0 += BLOCK) {
            if (n >= capN) break;
            // later blocks of one burst sort slightly nearer so the order is stable
            const qk = Math.min(QMAX, qd + 0);
            keys[n] = (((QMAX - qk) << IDX_BITS) | n) >>> 0;
            bRow[n] = em.row; bOct[n] = -1; bJ0[n] = j0; bFade[n] = Math.min(1, (use - j0) / BLOCK);
            n++;
          }
        }
      }
    }

    // ---- sort far -> near, drop the farthest if over the pool, write the block table
    let view = this._keyViews[0];
    for (let i = 0; i < this._keyViews.length; i++) { view = this._keyViews[i]; if (view.length >= n) break; }
    for (let i = n; i < view.length; i++) view[i] = 0xffffffff;
    view.sort();
    const skip = Math.max(0, n - this.maxBlocks);
    const B = this.blockData;
    let w = 0;
    for (let i = skip; i < n; i++) {
      const idx = view[i] & IDX_MASK;
      B[w] = bRow[idx]; B[w + 1] = bOct[idx]; B[w + 2] = bJ0[idx]; B[w + 3] = bFade[idx];
      w += 4;
    }
    const used = n - skip;
    this.mesh.geometry.instanceCount = used * BLOCK;
    this.mesh.visible = used > 0;
    this.blockTex.needsUpdate = true;
    this.emitTex.needsUpdate = true;
    this.pathTex.needsUpdate = true;
    const s = this.stats;
    s.blocks = used; s.particles = used * BLOCK; s.candidates = n; s.dropped = skip; s.emitters = nEm; s.groups = nGr;
  }

  dispose() {
    this.app.world.remove(this.mesh);
    this.mesh.geometry.dispose(); this.material.dispose();
    this.blockTex.dispose(); this.emitTex.dispose(); this.pathTex.dispose();
  }
}

export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return h >>> 0;
}

/** Intensity keys -> Float32Array(16) of (tLocal, v) x 8, sorted, padded with the last key. */
export function normalizeKeys(keys, t0) {
  const out = new Float32Array(16);
  let k = (keys && keys.length) ? keys.map((p) => [p[0] - t0, p[1]]).sort((a, b) => a[0] - b[0]) : [[0, 1]];
  if (k.length > 8) {
    // keep first + last, resample the interior uniformly in time
    const a = k[0][0], b = k[k.length - 1][0], r = [];
    for (let i = 0; i < 8; i++) { const tt = a + (b - a) * i / 7; r.push([tt, keyAtList(k, tt)]); }
    k = r;
  }
  for (let i = 0; i < 8; i++) { const p = k[Math.min(i, k.length - 1)]; out[i * 2] = p[0] + (i >= k.length ? 1e-3 * (i - k.length + 1) : 0); out[i * 2 + 1] = p[1]; }
  return out;
}
function keyAtList(k, t) {
  if (t <= k[0][0]) return k[0][1];
  for (let i = 0; i < k.length - 1; i++) if (t < k[i + 1][0]) return k[i][1] + (k[i + 1][1] - k[i][1]) * (t - k[i][0]) / Math.max(k[i + 1][0] - k[i][0], 1e-6);
  return k[k.length - 1][1];
}
/** Evaluate normalized keys (Float32Array(16)) at emitter-local time. */
export function keyAtJS(keys, t) {
  if (t <= keys[0]) return keys[1];
  for (let i = 0; i < 7; i++) {
    const t1 = keys[i * 2 + 2];
    if (t < t1) { const t0 = keys[i * 2]; return keys[i * 2 + 1] + (keys[i * 2 + 3] - keys[i * 2 + 1]) * (t - t0) / Math.max(t1 - t0, 1e-6); }
  }
  return keys[15];
}
