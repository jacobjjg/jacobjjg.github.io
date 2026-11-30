// installations / buildkit - period building kit (three.js r187).
//
// Everything of one site is merged into three meshes that share ONE material family:
//   main   - buildings, tanks, piers, cranes (casts + receives shadows, can burn out: see damage below)
//   detail - bollards, flagpoles, vehicles, fenders (hidden beyond ~2.5 km)
//   decal  - runways / aprons draped on the terrain (depth-biased in the log-depth fragment stage)
// Surfaces come from a small procedurally generated texture ARRAY (corrugated iron, painted concrete, window
// walls, industrial glazing, roofing, paving, asphalt, lattice truss, the 48-star flag, earth); the layer is a
// vertex attribute, the tint is the vertex colour, roughness sits in the texture alpha.  So a whole site is
// 2-3 draw calls whatever it contains.
//
// Damage (stateless): every vertex carries aDmg = (hit time relative to SIM_EPOCH, roof flag).  When
// uSimTime >= hit time the roof is eaten away and the walls are sooted - a roofless blackened shell.
import * as THREE from 'three';
import { dirOf, rightOf, hash, hashStr } from './layout.js';

export const PALETTE = {
  cream: '#d6ccb0', white: '#e2ded2', tan: '#c9b998', buff: '#bdb293', pink: '#dfa49b', palegrey: '#c3c1b5', lightgrey: '#b4b5b0',
  corr: '#a2a49e', steel: '#6a6d6e', darksteel: '#3f4344', wood: '#8d7c62', khaki: '#8f8560', tankgrey: '#9a9a90',
  roof_dark: '#55534f', roof_redbrown: '#7a4937', roof_green: '#4c5a45', roof_rust: '#6f4a39', roof_flat: '#8a857a', roof_corr: '#a9aba5',
  glass: '#ffffff', concrete: '#aaa798', quay: '#cfccc0', asphalt: '#79756d', coral: '#b3ab94', sand: '#b4a47c', earth: '#6a6048',
  camo: ['#59603f', '#6b5f45', '#74766a', '#4d5340', '#7d7257'], timber: '#4a3c2e', olive: '#4b4f3a', black: '#1c1c1c', soot: '#1a1815',
};
export const LAYER = { PLAIN: 0, CORR: 1, WIN: 2, GLAZ: 3, ROOF: 4, PAVE: 5, ASPH: 6, LATT: 7, FLAG: 8, EARTH: 9 };
// metres covered by one texture tile [u, v]
const TILE = [[6, 6], [2, 2], [4, 3.4], [4, 4], [3, 3], [12, 12], [16, 16], [1, 1], [1, 1], [8, 8]];
const NEVER = 1e9;
const _c = new THREE.Color();
const colCache = new Map();
function rgb(name) {
  if (Array.isArray(name)) return name;
  let c = colCache.get(name);
  if (!c) { _c.set(PALETTE[name] || name); c = [_c.r, _c.g, _c.b]; colCache.set(name, c); }   // linear working space
  return c;
}

/**
 * Earth of the tank-farm berms: the terrain's unpaved ground at that elevation (terrain/groundshader.js: crushed coral on
 * the plain, red dirt above 25-110 m, times its albedo gain 0.86), divided by the mean of the sRGB EARTH layer (about
 * 0.69 linear) so that berm and painted ground beneath meet in one colour.  Linear RGB.
 */
function bermColour(y) {
  const t = Math.max(0, Math.min(1, (y - 25) / 85)), u = t * t * (3 - 2 * t), k = 0.86 / 0.69;
  return [(0.56 + (0.285 - 0.56) * u) * k * 0.95, (0.53 + (0.135 - 0.53) * u) * k * 0.95, (0.45 + (0.075 - 0.45) * u) * k * 0.95];
}

// ---------------------------------------------------------------------------------------------------------
// Procedural texture array
// ---------------------------------------------------------------------------------------------------------
const TS = 256;
/** well-mixed integer hash for texture synthesis (the layout hash shows lattice patterns on small grids) */
function th(a, b, c) { let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(c + 0x165667b1, 0x27d4eb2f); h ^= h >>> 15; h = Math.imul(h, 0x2c1b3c6d); h ^= h >>> 12; h = Math.imul(h, 0x297a2d39); h ^= h >>> 15; return (h >>> 0) / 4294967296; }
function vn(x, y, s) { // tileable value noise on a TS grid
  const p = TS / s, xi = Math.floor(x / s), yi = Math.floor(y / s), fx = x / s - xi, fy = y / s - yi;
  const h = (i, j) => th(((i % p) + p) % p, ((j % p) + p) % p, s);
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  return (h(xi, yi) * (1 - u) + h(xi + 1, yi) * u) * (1 - v) + (h(xi, yi + 1) * (1 - u) + h(xi + 1, yi + 1) * u) * v;
}
const fb = (x, y) => vn(x, y, 64) * 0.5 + vn(x, y, 16) * 0.3 + vn(x, y, 4) * 0.2;
/** pixel functions: (x, y in 0..255, y up) -> [r, g, b, a] 0..255 (sRGB tint, alpha = roughness or coverage) */
const LAYER_FN = [
  (x, y) => { const n = fb(x, y), s = vn(x, y * 0.25, 8); const v = 222 + n * 26 - s * 10 - (y < 14 ? (14 - y) * 1.6 : 0); return [v, v, v * 0.985, 222]; },                    // PLAIN
  (x, y) => { const rib = Math.sin(x / 16 * Math.PI * 2), n = fb(x, y), lap = (y % 128) < 3 ? -26 : 0, rust = vn(x, y * 0.2, 16) > 0.78 ? 1 : 0;
    const v = 196 + rib * 30 + n * 20 + lap; return [v + rust * 6, v - rust * 22, v - rust * 34, 140 + rust * 70]; },                                                           // CORR
  (x, y) => { const u = x / TS, v = y / TS, n = fb(x, y); const inW = u > 0.2 && u < 0.8 && v > 0.3 && v < 0.8;
    if (!inW) { const sill = u > 0.17 && u < 0.83 && v > 0.26 && v <= 0.3 ? -30 : 0, band = v < 0.045 ? -24 : 0; const w = 226 + n * 22 + sill + band; return [w, w, w * 0.985, 220]; }
    const frame = u < 0.225 || u > 0.775 || v < 0.325 || v > 0.775 || Math.abs(u - 0.5) < 0.014 || Math.abs(v - 0.56) < 0.012;
    if (frame) return [205, 203, 196, 180];
    const g = 46 + n * 26 + (v - 0.3) * 40; return [g * 0.85, g, g * 1.08, 84]; },                                                                                            // WIN
  (x, y) => { const px = x % 32, py = y % 32, i = x >> 5, j = y >> 5, r = th(i, j, 77);
    if (px < 3 || py < 3) return [150, 152, 146, 170];
    const g = 74 + r * 16 + fb(x, y) * 12; return [g * 0.72, g * 1.0, g * 1.04, 96]; },                                                                                      // GLAZ (blue-green)
  (x, y) => { const n = fb(x, y), course = (y % 43) < 2 ? -22 : 0, seam = ((x + (Math.floor(y / 43) % 2) * 64) % 128) < 2 ? -12 : 0; const v = 208 + n * 34 + course + seam; return [v, v, v, 236]; }, // ROOF
  (x, y) => { const n = fb(x, y), joint = (x % 128) < 2 || (y % 128) < 2 ? -34 : 0, stain = (vn(x + 40, y + 90, 32) - 0.5) * -14, tyre = vn(x * 0.15, y, 4) > 0.8 && (x % 128) > 40 && (x % 128) < 88 ? -9 : 0;
    const v = 220 + n * 26 + joint + stain + tyre; return [v, v, v * 0.98, 236]; },                                                                                           // PAVE
  (x, y) => { const n = fb(x, y), sp = th(x, y, 5) * 26, patch = vn(x + 11, y + 70, 64) > 0.62 ? 14 : 0; const v = 196 + n * 30 + sp - 13 + patch; return [v, v, v * 0.99, 244]; }, // ASPH
  (x, y) => { const u = x / TS, v = y / TS, w = 0.07; const chord = v < w || v > 1 - w, post = u < w * 0.6 || u > 1 - w * 0.6, d1 = Math.abs(u - v) < w * 0.62, d2 = Math.abs(u + v - 1) < w * 0.62;
    const on = chord || post || d1 || d2; const g = 206 + fb(x, y) * 30; return [g, g, g, on ? 255 : 0]; },                                                                  // LATT (alpha = coverage)
  (x, y) => { const u = x / TS, v = y / TS;                                                                                                                                 // FLAG: 48 stars, 6 rows of 8
    if (u < 0.4 && v > 6 / 13) { const su = (u / 0.4) * 8, sv = ((v - 6 / 13) / (7 / 13)) * 6, dx = su - Math.floor(su) - 0.5, dy = sv - Math.floor(sv) - 0.5; return dx * dx + dy * dy * 0.7 < 0.055 ? [240, 240, 240, 200] : [34, 40, 92, 200]; }
    return Math.floor(v * 13) % 2 === 0 ? [168, 30, 42, 200] : [238, 236, 230, 200]; },
  (x, y) => { const n = fb(x, y), t = vn(x + 5, y + 9, 8); const v = 200 + n * 44 - t * 16; return [v, v * 0.97, v * 0.9, 246]; },                                            // EARTH
];
export function makeTextureArray(anisotropy = 4) {
  const n = LAYER_FN.length, data = new Uint8Array(TS * TS * 4 * n);
  for (let l = 0; l < n; l++) for (let y = 0; y < TS; y++) for (let x = 0; x < TS; x++) {
    const p = LAYER_FN[l](x, y), o = ((l * TS + y) * TS + x) * 4;
    data[o] = Math.max(0, Math.min(255, p[0])); data[o + 1] = Math.max(0, Math.min(255, p[1])); data[o + 2] = Math.max(0, Math.min(255, p[2])); data[o + 3] = p[3];
  }
  const tex = new THREE.DataArrayTexture(data, TS, TS, n);
  tex.format = THREE.RGBAFormat; tex.type = THREE.UnsignedByteType; tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true; tex.anisotropy = anisotropy; tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------------------------------------
// Materials
// ---------------------------------------------------------------------------------------------------------
/**
 * kind: 'main' | 'detail' | 'decal' | 'fine'.
 * 'fine' (gr7b) thins every part of the close-range detail mesh toward its pivot (aPiv) in the vertex shader, so nothing
 * pops or sparkles: k = smoothstep(px.x, px.y, projected part width in pixels) x (1 - smoothstep(r.x, r.y, distance)).
 * A part narrower than px.x on screen, or further than r.y, collapses to degenerate triangles (no fragments).
 * opts = { r: [fadeStart, fadeEnd] metres, px: [lo, hi] pixels }.
 */
export function makeMaterial(app, tex, kind, opts = null) {
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, metalness: 0, side: kind === 'decal' ? THREE.FrontSide : THREE.DoubleSide });
  mat.shadowSide = THREE.BackSide;
  // 1.0 like terrain and ships: with three's IBL the environment map is also the diffuse sky light, so 0.55 (set before the
  // sky's ambient was fixed at the source) left building shade darker than every other material under the same sky (sa3)
  mat.envMapIntensity = 1.0;
  const uSim = app.uniforms.uSimTime;
  const fine = kind === 'fine', uFineR = { value: new THREE.Vector2(...((opts && opts.r) || [600, 800])) }, uFinePx = { value: new THREE.Vector2(...((opts && opts.px) || [0.45, 1.1])) };
  if (fine) mat.defines = { INS_FINE: '' };
  mat.userData.fineUniforms = fine ? { uFineR, uFinePx } : null;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uInsTex = { value: tex };
    sh.uniforms.uSimTime = uSim;
    if (fine) { sh.uniforms.uFineR = uFineR; sh.uniforms.uFinePx = uFinePx; sh.uniforms.uResolution = app.uniforms.uResolution; }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aL;\nattribute vec2 aDmg;\nvarying float vL;\nvarying vec2 vInsUv;\nvarying vec2 vDmg;\nvarying vec3 vInsW;\nvarying vec2 vInsNxz;\n#ifdef INS_FINE\nattribute vec3 aPiv;\nuniform vec2 uFineR;\nuniform vec2 uFinePx;\nuniform vec2 uResolution;\n#endif')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
#ifdef INS_FINE
        {   // gr7b: thin the part toward its pivot when it is sub-pixel or near the end of the fine range (no popping, no sparkle)
          vec3 insPivW = (modelMatrix * vec4(aPiv, 1.0)).xyz;
          float insD = max(distance(insPivW, cameraPosition), 1.0);
          float insPx = length(position - aPiv) * projectionMatrix[1][1] * uResolution.y / insD;
          float insK = smoothstep(uFinePx.x, uFinePx.y, insPx) * (1.0 - smoothstep(uFineR.x, uFineR.y, insD));
          transformed = aPiv + (position - aPiv) * insK;
        }
#endif
        vL = aL; vInsUv = uv; vDmg = aDmg; vInsW = (modelMatrix * vec4(transformed, 1.0)).xyz; vInsNxz = normalize(mat3(modelMatrix) * objectNormal).xz;`);
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray uInsTex;\nuniform float uSimTime;\nvarying float vL;\nvarying vec2 vInsUv;\nvarying vec2 vDmg;\nvarying vec3 vInsW;\nvarying vec2 vInsNxz;\nfloat insHash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }\nfloat insVN(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(insHash(i), insHash(i + vec2(1.0, 0.0)), f.x), mix(insHash(i + vec2(0.0, 1.0)), insHash(i + vec2(1.0, 1.0)), f.x), f.y); }')
      .replace('#include <map_fragment>', `
        float insLayer = floor(vL + 0.5);
        vec4 insT = texture(uInsTex, vec3(vInsUv, insLayer));
        bool insLatt = abs(insLayer - 7.0) < 0.5;
        if (insLatt && insT.a < 0.22) discard;
        diffuseColor.rgb *= insT.rgb;
        float insRough = insLatt ? 0.7 : insT.a;
        float insBurnt = step(vDmg.x, uSimTime);
        // r7: vDmg.y = surface role: 0 wall, 1 roof, 2 wreckage (drawn only once burnt), 3 inner structure (trusses), 4 floor
        if (vDmg.y > 1.5 && vDmg.y < 2.5 && insBurnt < 0.5) discard;
        if (insBurnt > 0.5) {
          float age = uSimTime - vDmg.x;
          vec2 wq = vInsW.xz + vec2(vInsW.y * 0.37, -vInsW.y * 0.29);
          float tear = insVN(wq / 8.5) * 0.55 + insVN(wq / 2.9 + 7.3) * 0.3 + insVN(wq / 0.85 + 3.1) * 0.15;
          float soot;
          if (vDmg.y > 0.5 && vDmg.y < 1.5) {
            // torn roof: ragged holes that open with the blast and widen as the fire eats the sheeting (a pure function of age)
            float thr = mix(0.52, 0.43, smoothstep(0.0, 150.0, age));
            if (tear > thr) discard;
            float rim = smoothstep(thr - 0.12, thr, tear);
            soot = mix(mix(0.75, 0.3, smoothstep(0.0, 400.0, age)), 0.03, rim) * (0.6 + 0.4 * insVN(wq / 1.7));
            diffuseColor.rgb = mix(diffuseColor.rgb * soot, vec3(0.012, 0.011, 0.01), 0.15 + 0.7 * rim);
          } else if (vDmg.y > 1.5 && vDmg.y < 3.5) {
            soot = 0.10 + 0.22 * insVN(wq / 1.3 + vInsW.y);                                       // charred, rust-streaked steel and wreckage
            diffuseColor.rgb = mix(diffuseColor.rgb * soot, vec3(0.05, 0.03, 0.02), 0.45);
          } else if (vDmg.y > 3.5) {
            soot = 0.06 + 0.3 * smoothstep(0.35, 0.75, tear);                                       // the floor under the fire: ash and soot
            diffuseColor.rgb = mix(diffuseColor.rgb * soot, vec3(0.02, 0.018, 0.016), 0.5);
          } else {
            // gr7b: soot runs up a burnt wall in soft vertical streaks (was 1.1 x 4 m hashed blocks that read as a low-res texture
            // close up); the along-wall coordinate follows the face's world normal (vInsNxz), two value-noise taps, no derivatives
            float insH = mod(abs(vInsNxz.x) > abs(vInsNxz.y) ? vInsW.z : vInsW.x, 2048.0);    // along the wall (the face's world normal)
            float streak = insVN(vec2(insH / 2.2, vInsW.y / 9.0)) * 0.55 + insVN(vec2(insH / 6.5 + 4.1, vInsW.y / 20.0)) * 0.45;
            soot = 0.13 + 0.32 * smoothstep(0.2, 0.85, streak);
            diffuseColor.rgb = mix(diffuseColor.rgb * soot, vec3(0.012, 0.011, 0.01), 0.25);
          }
          insRough = 0.95;
        }`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = insRough;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = (abs(insLayer - 1.0) < 0.5 && insBurnt < 0.5) ? 0.3 : 0.0;');
    if (kind === 'decal') sh.fragmentShader = sh.fragmentShader.replace('#include <logdepthbuf_fragment>',
      '#if defined( USE_LOGARITHMIC_DEPTH_BUFFER )\n\tgl_FragDepth = vIsPerspective == 0.0 ? gl_FragCoord.z : log2( vFragDepth * 0.9990 ) * logDepthBufFC * 0.5;\n#endif');
  };
  mat.customProgramCacheKey = () => 'ins-' + kind;
  return mat;
}

// ---------------------------------------------------------------------------------------------------------
// Mesh builder: quads / triangles in a local right-handed frame (u along the heading, y up, v to the right)
// ---------------------------------------------------------------------------------------------------------
export class MeshBuilder {
  /** opts.pivots (gr7b, the fine mesh): every vertex also records a pivot (aPiv) - the point it collapses toward when the
   *  fine material thins a part away with distance / screen size: a beam's axis, a box's long axis, a face's centroid. */
  constructor(opts = null) { this.p = []; this.n = []; this.uv = []; this.c = []; this.l = []; this.d = []; this.idx = []; this.nv = 0; this.roof = 0; this.uvs = 1;
    this.pv = opts && opts.pivots ? [] : null; this._pq = null; }
  frame(o, sx, sz, y) { const [ax, az] = dirOf(o.h || 0), [bx, bz] = rightOf(o.h || 0); return { ox: o.x - sx, oy: y == null ? o.y : y, oz: o.z - sz, ax, az, bx, bz }; }
  _v(F, q, nrm, u, v, layer, col, pq = null) {
    this.p.push(F.ox + F.ax * q[0] + F.bx * q[2], F.oy + q[1], F.oz + F.az * q[0] + F.bz * q[2]);
    if (this.pv) { const P = pq || q; this.pv.push(F.ox + F.ax * P[0] + F.bx * P[2], F.oy + P[1], F.oz + F.az * P[0] + F.bz * P[2]); }
    this.n.push(F.ax * nrm[0] + F.bx * nrm[2], nrm[1], F.az * nrm[0] + F.bz * nrm[2]);
    this.uv.push(u * this.uvs / TILE[layer][0], v * this.uvs / TILE[layer][1]); this.c.push(col[0], col[1], col[2]); this.l.push(layer); this.d.push(NEVER, this.roof);
    return this.nv++;
  }
  /** counter-clockwise seen from outside; uvs optional [[u,v] x n] in metres */
  poly(F, pts, layer, colName, uvs = null, nrms = null) {
    const col = rgb(colName), a = pts[0], b = pts[1], c = pts[pts.length - 1];
    let nx = (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]), ny = (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]), nz = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    let len = Math.hypot(nx, ny, nz);
    if (len < 1e-9) {   // r5: a repeated vertex (hip() on a square: zero-length ridge) zeroes the 3-point normal -> Newell's method over all vertices
      nx = ny = nz = 0;
      for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length];
        nx += (p[1] - q[1]) * (p[2] + q[2]); ny += (p[2] - q[2]) * (p[0] + q[0]); nz += (p[0] - q[0]) * (p[1] + q[1]); }
      len = Math.hypot(nx, ny, nz);
    }
    len = len || 1; nx /= len; ny /= len; nz /= len;
    if (!uvs) { // planar mapping: flats use the two horizontal axes; walls and slopes use (horizontal run, distance up the slope)
      if (Math.abs(ny) > 0.9) uvs = pts.map((q) => [q[0], q[2]]);
      else { const hl = Math.hypot(nx, nz) || 1, hx = -nz / hl, hz = nx / hl, ex = -hz * ny, ey = hz * nx - hx * nz, ez = hx * ny;   // e = h x n
        uvs = pts.map((q) => [q[0] * hx + q[2] * hz, q[0] * ex + q[1] * ey + q[2] * ez]); }
    }
    const i0 = this.nv;
    let cen = null; if (this.pv && !this._pq) { cen = [0, 0, 0]; for (const q of pts) { cen[0] += q[0] / pts.length; cen[1] += q[1] / pts.length; cen[2] += q[2] / pts.length; } }
    for (let i = 0; i < pts.length; i++) this._v(F, pts[i], nrms ? nrms[i] : [nx, ny, nz], uvs[i][0], uvs[i][1], layer, col, this.pv ? (this._pq ? this._pq(pts[i]) : cen) : null);
    for (let i = 1; i < pts.length - 1; i++) this.idx.push(i0, i0 + i, i0 + i + 1);
  }
  /** vertical wall from (x0,z0) to (x1,z1); outward normal = (-(z1-z0), 0, x1-x0) */
  wall(F, x0, z0, x1, z1, y0, y1, layer, col, vOff = 0) {
    const run = Math.hypot(x1 - x0, z1 - z0);
    this.poly(F, [[x0, y0, z0], [x1, y0, z1], [x1, y1, z1], [x0, y1, z0]], layer, col, [[0, y0 + vOff], [run, y0 + vOff], [run, y1 + vOff], [0, y1 + vOff]]);
  }
  /** four walls of a rectangle */
  walls(F, x0, x1, z0, z1, y0, y1, layer, col, vOff = 0) {
    this.wall(F, x0, z1, x1, z1, y0, y1, layer, col, vOff); this.wall(F, x1, z1, x1, z0, y0, y1, layer, col, vOff);
    this.wall(F, x1, z0, x0, z0, y0, y1, layer, col, vOff); this.wall(F, x0, z0, x0, z1, y0, y1, layer, col, vOff);
  }
  top(F, x0, x1, z0, z1, y, layer, col) { this.poly(F, [[x0, y, z0], [x0, y, z1], [x1, y, z1], [x1, y, z0]], layer, col); }
  box(F, x0, x1, y0, y1, z0, z1, layer, col, topLayer = layer, topCol = col) {
    const pq0 = this._pq;
    if (this.pv && !pq0) { const c = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2], e = [x1 - x0, y1 - y0, z1 - z0], a = e[0] >= e[1] && e[0] >= e[2] ? 0 : e[1] >= e[2] ? 1 : 2;
      this._pq = (q) => { const r = c.slice(); r[a] = q[a]; return r; }; }      // pivot: the point on the box's long axis
    this.walls(F, x0, x1, z0, z1, y0, y1, layer, col); this.top(F, x0, x1, z0, z1, y1, topLayer, topCol);
    this._pq = pq0;
  }
  /** gable roof, ridge along x */
  gableX(F, x0, x1, z0, z1, yE, yR, layer, col, endLayer, endCol) {
    const zm = (z0 + z1) / 2;
    this.roof = 1;
    this.poly(F, [[x0, yE, z0], [x0, yR, zm], [x1, yR, zm], [x1, yE, z0]], layer, col);
    this.poly(F, [[x0, yR, zm], [x0, yE, z1], [x1, yE, z1], [x1, yR, zm]], layer, col);
    this.roof = 0;
    this.poly(F, [[x0, yE, z0], [x0, yE, z1], [x0, yR, zm]], endLayer, endCol, [[z0, yE], [z1, yE], [zm, yR]]);
    this.poly(F, [[x1, yE, z1], [x1, yE, z0], [x1, yR, zm]], endLayer, endCol, [[z1, yE], [z0, yE], [zm, yR]]);
  }
  /** gable roof, ridge along z */
  gableZ(F, x0, x1, z0, z1, yE, yR, layer, col, endLayer, endCol) {
    const xm = (x0 + x1) / 2;
    this.roof = 1;
    this.poly(F, [[x0, yE, z0], [x0, yE, z1], [xm, yR, z1], [xm, yR, z0]], layer, col);
    this.poly(F, [[xm, yR, z0], [xm, yR, z1], [x1, yE, z1], [x1, yE, z0]], layer, col);
    this.roof = 0;
    this.poly(F, [[x0, yE, z1], [x1, yE, z1], [xm, yR, z1]], endLayer, endCol, [[x0, yE], [x1, yE], [xm, yR]]);
    this.poly(F, [[x1, yE, z0], [x0, yE, z0], [xm, yR, z0]], endLayer, endCol, [[x1, yE], [x0, yE], [xm, yR]]);
  }
  /** hip roof (ridge along the longer side) */
  hip(F, x0, x1, z0, z1, yE, yR, layer, col) {
    this.roof = 1;
    if (x1 - x0 >= z1 - z0) { const w = (z1 - z0) / 2, zm = (z0 + z1) / 2, a = x0 + w, b = x1 - w;
      this.poly(F, [[x0, yE, z0], [a, yR, zm], [b, yR, zm], [x1, yE, z0]], layer, col); this.poly(F, [[a, yR, zm], [x0, yE, z1], [x1, yE, z1], [b, yR, zm]], layer, col);
      this.poly(F, [[x0, yE, z0], [x0, yE, z1], [a, yR, zm]], layer, col); this.poly(F, [[x1, yE, z1], [x1, yE, z0], [b, yR, zm]], layer, col);
    } else { const w = (x1 - x0) / 2, xm = (x0 + x1) / 2, a = z0 + w, b = z1 - w;
      this.poly(F, [[x0, yE, z0], [x0, yE, z1], [xm, yR, b], [xm, yR, a]], layer, col); this.poly(F, [[xm, yR, a], [xm, yR, b], [x1, yE, z1], [x1, yE, z0]], layer, col);
      this.poly(F, [[x0, yE, z1], [x1, yE, z1], [xm, yR, b]], layer, col); this.poly(F, [[x1, yE, z0], [x0, yE, z0], [xm, yR, a]], layer, col);
    }
    this.roof = 0;
  }
  /** barrel roof, ridge along z, arc across x; closes both ends with the end colour */
  archZ(F, x0, x1, z0, z1, yE, yR, seg, layer, col, endLayer, endCol) {
    const X = (i) => x0 + (x1 - x0) * i / seg, Y = (i) => yE + (yR - yE) * Math.sin(Math.PI * i / seg) ** 0.8;
    for (let i = 0; i < seg; i++) {
      this.roof = 1; this.poly(F, [[X(i), Y(i), z0], [X(i), Y(i), z1], [X(i + 1), Y(i + 1), z1], [X(i + 1), Y(i + 1), z0]], layer, col); this.roof = 0;
      this.poly(F, [[X(i), yE, z1], [X(i + 1), yE, z1], [X(i + 1), Y(i + 1), z1], [X(i), Y(i), z1]], endLayer, endCol, [[X(i), yE], [X(i + 1), yE], [X(i + 1), Y(i + 1)], [X(i), Y(i)]]);
      this.poly(F, [[X(i + 1), yE, z0], [X(i), yE, z0], [X(i), Y(i), z0], [X(i + 1), Y(i + 1), z0]], endLayer, endCol, [[X(i + 1), yE], [X(i), yE], [X(i), Y(i)], [X(i + 1), Y(i + 1)]]);
    }
  }
  /** saw-tooth roof: teeth across z, glazed vertical faces looking toward -z, ridges along x */
  saw(F, x0, x1, z0, z1, yE, yR, n, layer, col, endLayer, endCol) {
    const d = (z1 - z0) / n;
    for (let k = 0; k < n; k++) { const za = z0 + k * d, zb = za + d;
      this.roof = 1;
      this.poly(F, [[x1, yE, za], [x0, yE, za], [x0, yR, za], [x1, yR, za]], LAYER.GLAZ, 'glass', [[0, 0], [x1 - x0, 0], [x1 - x0, yR - yE], [0, yR - yE]]);
      this.poly(F, [[x0, yR, za], [x0, yE, zb], [x1, yE, zb], [x1, yR, za]], layer, col);
      this.roof = 0;
      this.poly(F, [[x0, yE, za], [x0, yE, zb], [x0, yR, za]], endLayer, endCol, [[za, yE], [zb, yE], [za, yR]]);
      this.poly(F, [[x1, yE, zb], [x1, yE, za], [x1, yR, za]], endLayer, endCol, [[zb, yE], [za, yE], [za, yR]]);
    }
  }
  /** (truncated) cone / cylinder shell between two rings, smooth normals; cols may be a function of the facet */
  ring(F, cx, cz, r0, y0, r1, y1, seg, layer, col) {
    const sl = Math.atan2(r0 - r1, y1 - y0), ny = Math.sin(sl), nr = Math.cos(sl), circ = 2 * Math.PI * Math.max(r0, r1), hgt = Math.hypot(y1 - y0, r1 - r0);
    for (let i = 0; i < seg; i++) {
      const a0 = i / seg * Math.PI * 2, a1 = (i + 1) / seg * Math.PI * 2, c0 = Math.cos(a0), s0 = Math.sin(a0), c1 = Math.cos(a1), s1 = Math.sin(a1);
      // going round with increasing angle in (x, z) seen from above is clockwise -> order so the face looks outward
      this.poly(F, [[cx + c1 * r0, y0, cz + s1 * r0], [cx + c0 * r0, y0, cz + s0 * r0], [cx + c0 * r1, y1, cz + s0 * r1], [cx + c1 * r1, y1, cz + s1 * r1]], layer, typeof col === 'function' ? col(i) : col,
        [[(i + 1) / seg * circ, 0], [i / seg * circ, 0], [i / seg * circ, hgt], [(i + 1) / seg * circ, hgt]], [[c1 * nr, ny, s1 * nr], [c0 * nr, ny, s0 * nr], [c0 * nr, ny, s0 * nr], [c1 * nr, ny, s1 * nr]]);
    }
  }
  disc(F, cx, cz, r, y, seg, layer, col) { const pts = []; for (let i = seg - 1; i >= 0; i--) { const a = i / seg * Math.PI * 2; pts.push([cx + Math.cos(a) * r, y, cz + Math.sin(a) * r]); } this.poly(F, pts, layer, col); }
  /** square prism between two local points (crane jibs, lattice legs, poles) */
  beam(F, p0, p1, w, layer, col, w1 = w) {
    const d = [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], len = Math.hypot(d[0], d[1], d[2]); d[0] /= len; d[1] /= len; d[2] /= len;
    const up = Math.abs(d[1]) > 0.95 ? [1, 0, 0] : [0, 1, 0];
    let s = [d[1] * up[2] - d[2] * up[1], d[2] * up[0] - d[0] * up[2], d[0] * up[1] - d[1] * up[0]]; const sl = Math.hypot(s[0], s[1], s[2]); s = s.map((v) => v / sl);
    const t = [s[1] * d[2] - s[2] * d[1], s[2] * d[0] - s[0] * d[2], s[0] * d[1] - s[1] * d[0]];
    const cor = (p, hw, i) => { const a = [[1, 1], [-1, 1], [-1, -1], [1, -1]][i & 3]; return [p[0] + (s[0] * a[0] + t[0] * a[1]) * hw, p[1] + (s[1] * a[0] + t[1] * a[1]) * hw, p[2] + (s[2] * a[0] + t[2] * a[1]) * hw]; };
    const rep = layer === LAYER.LATT ? Math.max(1, Math.round(len / ((w + w1) / 2))) : len;
    const pq0 = this._pq;
    if (this.pv) this._pq = (q) => { const k = Math.max(0, Math.min(1, ((q[0] - p0[0]) * d[0] + (q[1] - p0[1]) * d[1] + (q[2] - p0[2]) * d[2]) / len)); return [p0[0] + d[0] * len * k, p0[1] + d[1] * len * k, p0[2] + d[2] * len * k]; };   // pivot: on the axis
    for (let i = 0; i < 4; i++) this.poly(F, [cor(p0, w / 2, i + 1), cor(p0, w / 2, i), cor(p1, w1 / 2, i), cor(p1, w1 / 2, i + 1)], layer, col, layer === LAYER.LATT ? [[0, 1], [0, 0], [rep, 0], [rep, 1]] : [[0, w], [0, 0], [len, 0], [len, w]]);
    this._pq = pq0;
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.setAttribute('aL', new THREE.Float32BufferAttribute(this.l, 1)); g.setAttribute('aDmg', new THREE.Float32BufferAttribute(this.d, 2));
    if (this.pv) g.setAttribute('aPiv', new THREE.Float32BufferAttribute(this.pv, 3));
    g.setIndex(this.nv > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    g.computeBoundingSphere(); g.computeBoundingBox();
    return g;
  }
}

// ---------------------------------------------------------------------------------------------------------
// Prototypes.  B = { main, detail, decal: MeshBuilder, sx, sz (site anchor), height (app.height) }
// ---------------------------------------------------------------------------------------------------------
const L = LAYER;
const roofCol = (o, d = 'dark') => 'roof_' + (o.roof || d);
const wallLayer = (o) => (o.col === 'corr' || o.col === 'lightgrey' || o.col === 'palegrey' || o.col === 'wood' ? L.CORR : L.PLAIN);
function plinth(m, F, o, x0, x1, z0, z1) { const dy = o.y0 - o.y; if (dy < -0.05) m.walls(F, x0, x1, z0, z1, dy, 0, L.PLAIN, 'concrete'); }

// ---- r7: close-range detail -------------------------------------------------------------------------------
// B.fine (built on the medium tier and up, drawn only near the camera: index.js FINE) holds roof trusses, door leaves,
// ventilators, ladders, poles and the wreckage that appears when a building burns out.  Surface roles (MeshBuilder.roof):
// 0 wall, 1 roof (torn away when burnt), 2 wreckage (drawn only once burnt), 3 inner structure (charred when burnt), 4 floor.
/** a hangar's concrete floor slab (inside, seen only through a burnt roof): 2 triangles in the main mesh */
function hangarFloor(m, F, l, w) { m.roof = 4; m.top(F, -l + 0.3, l - 0.3, -w + 0.3, w - 0.3, 0.06, L.PAVE, 'concrete'); m.roof = 0; }
/** a pitched steel roof truss in the plane z = zc, spanning xa..xb (eaves yE, ridge yR at the middle) */
function trussZ(f, F, xa, xb, zc, yE, yR, wd = 0.26, col = 'darksteel') {
  const xm = (xa + xb) / 2, d = 0.45, top = (x) => yE + (yR - yE) * (1 - Math.abs(x - xm) / (xm - xa)) - d, yb = yE - 0.3;
  f.beam(F, [xa, yb, zc], [xm, top(xm), zc], wd, L.PLAIN, col); f.beam(F, [xm, top(xm), zc], [xb, yb, zc], wd, L.PLAIN, col);
  f.beam(F, [xa, yb, zc], [xb, yb, zc], wd * 0.85, L.PLAIN, col);
  for (const k of [0.25, 0.5, 0.75]) { const x = xa + (xb - xa) * k; f.beam(F, [x, yb, zc], [x, top(x), zc], wd * 0.6, L.PLAIN, col); }
  for (const [k0, k1] of [[0.25, 0.125], [0.5, 0.375], [0.5, 0.625], [0.75, 0.875]]) { const x0 = xa + (xb - xa) * k0, x1 = xa + (xb - xa) * k1; f.beam(F, [x0, yb, zc], [x1, top(x1), zc], wd * 0.5, L.PLAIN, col); }
}
/** wreckage of a burnt-out hangar (role 2: drawn only after the hit): fallen roof sheets and sagging truss members on the floor */
function wreckage(f, F, l, w, yE, seed, count = 22) {
  f.roof = 2;
  for (let i = 0; i < count; i++) {
    const cx = (hash(seed, i, 1) - 0.5) * 2 * (l - 3), cz = (hash(seed, i, 2) - 0.5) * 2 * (w - 3), a = hash(seed, i, 3) * Math.PI, ca = Math.cos(a), sa = Math.sin(a);
    if (i % 3 === 2) {     // a truss chord fallen at one end, the other still hanging from the wall line
      const len = 8 + 10 * hash(seed, i, 4), h1 = hash(seed, i, 5) < 0.5 ? 0.4 : yE * (0.3 + 0.5 * hash(seed, i, 6));
      f.beam(F, [cx, 0.35, cz], [cx + ca * len, h1, cz + sa * len], 0.3, L.PLAIN, 'darksteel'); continue;
    }
    const lu = 2.5 + 2 * hash(seed, i, 7), lv = 1.0 + 0.6 * hash(seed, i, 8), tilt = (hash(seed, i, 9) - 0.3) * 1.1, y0 = 0.12 + 0.3 * hash(seed, i, 10);
    const P = (u, v) => [cx + ca * u - sa * v, y0 + Math.max(0, u + lu / 2) * Math.sin(tilt) * 0.5 + v * 0.15, cz + sa * u + ca * v];
    f.poly(F, [P(-lu / 2, -lv / 2), P(-lu / 2, lv / 2), P(lu / 2, lv / 2), P(lu / 2, -lv / 2)], L.CORR, 'roof_corr');
  }
  f.roof = 0;
}
/** trusses, purlins, door leaves, ridge ventilators and end pilasters of a gabled hangar; wreckage for when it burns */
function hangarFine(B, o, F, l, w, n, yE, yR, yD) {
  const f = B.fine, seed = hashStr(o.id), bay = o.L / n;
  f.roof = 3;
  for (let k = 0; k < n; k++) { const xa = -l + k * bay, xb = xa + bay, xm = (xa + xb) / 2;
    const nt = Math.max(2, Math.round(o.W / 6.5));
    for (let i = 0; i <= nt; i++) trussZ(f, F, xa + 0.3, xb - 0.3, -w + 0.6 + (o.W - 1.2) * i / nt, yE, yR);
    for (const s of [0.2, 0.45, 0.7]) for (const side of [-1, 1]) { const x = xm + side * (xm - xa) * s, y = yR - (yR - yE) * s - 0.5; f.beam(F, [x, y, -w + 0.3], [x, y, w - 0.3], 0.18, L.PLAIN, 'darksteel'); }
  }
  f.roof = 0;
  // door leaves: steel mullions 0.15 m proud of the glazing, a door track along the head, the kick panel's top rail
  for (let k = 0; k < n; k++) { const xa = -l + k * bay + 1.5, xb = -l + (k + 1) * bay - 1.5, nl = Math.max(3, Math.round((xb - xa) / 5.5));
    for (const s of [-1, 1]) { const z0 = s * w, z1 = s * (w + 0.16);
      for (let i = 0; i <= nl; i++) { const x = xa + (xb - xa) * i / nl; f.box(F, x - 0.14, x + 0.14, 0, yD, Math.min(z0, z1), Math.max(z0, z1), L.PLAIN, 'steel'); }
      f.box(F, xa - 0.4, xb + 0.4, yD - 0.35, yD + 0.25, Math.min(z0, s * (w + 0.35)), Math.max(z0, s * (w + 0.35)), L.PLAIN, 'darksteel');
      f.box(F, xa, xb, 2.15, 2.3, Math.min(z0, z1), Math.max(z0, z1), L.PLAIN, 'steel'); } }
  // ridge cap and ventilators (period steel hangars carried rows of roof ventilators; count and spacing interpolated)
  for (let k = 0; k < n; k++) { const xm = -l + (k + 0.5) * bay;
    f.box(F, xm - 0.35, xm + 0.35, yR - 0.05, yR + 0.12, -w - 0.3, w + 0.3, L.PLAIN, 'roof_dark');
    f.roof = 1;
    for (let z = -w + 5; z <= w - 5; z += 10) { f.box(F, xm - 0.55, xm + 0.55, yR, yR + 1.1, z - 0.55, z + 0.55, L.CORR, 'steel'); f.box(F, xm - 0.85, xm + 0.85, yR + 1.1, yR + 1.3, z - 0.85, z + 0.85, L.PLAIN, 'darksteel'); }
    f.roof = 0; }
  // end-wall pilasters and downpipes
  for (const s of [-1, 1]) { const x0 = s * l, x1 = s * (l + 0.25), nz = Math.max(3, Math.round(o.W / 7));
    for (let i = 0; i <= nz; i++) { const z = -w + o.W * i / nz; f.box(F, Math.min(x0, x1), Math.max(x0, x1), 0, yE - 0.25, z - 0.2, z + 0.2, L.PLAIN, 'steel'); } }   // gr7b: stop under the eave line (tops poked above it, br_ramp)
  wreckage(f, F, l, w, yE, seed);
}
/** Kaneohe's third hangar, an unfinished steel skeleton: columns, pitched trusses, purlins and eave girders (main mesh) */
function hangarFrame(B, o, F, l, w, n, yE, yR) {
  const m = B.main, bay = o.L / n, nz = Math.max(3, Math.round(o.W / 7.5));
  for (let k = 0; k <= n; k++) { const x = -l + k * bay;
    for (let i = 0; i <= nz; i++) { const z = -w + o.W * i / nz; m.beam(F, [x, 0, z], [x, yE, z], 0.45, L.PLAIN, 'steel'); }
    m.beam(F, [x, yE - 0.3, -w], [x, yE - 0.3, w], 0.5, L.PLAIN, 'steel'); }
  for (let k = 0; k < n; k++) { const xa = -l + k * bay, xb = xa + bay, xm = (xa + xb) / 2;
    for (let i = 0; i <= nz; i++) trussZ(m, F, xa, xb, -w + o.W * i / nz, yE + 0.45, yR + 0.45, 0.3, 'steel');
    for (const s of [0, 0.33, 0.66]) for (const side of [-1, 1]) { const x = xm + side * (xm - xa) * s, y = yR - (yR - yE) * s; m.beam(F, [x, y, -w], [x, y, w], 0.2, L.PLAIN, 'steel'); }
    for (const s of [-1, 1]) m.beam(F, [xa, yE * 0.5, s * w], [xb, yE * 0.5, s * w], 0.25, L.PLAIN, 'steel'); }
  for (const s of [-1, 1]) for (let i = 0; i < nz; i++) { const z0 = -w + o.W * i / nz, z1 = z0 + o.W / nz; m.beam(F, [s * l, 0.3, z0], [s * l, yE - 0.4, z1], 0.18, L.PLAIN, 'steel'); }   // end-wall bracing
}
/** the arched Hickam hangar's inside: arched steel ribs and purlins in each bay, wreckage for when it burns */
function archFine(B, o, F, xa, xb, w, yE, yR, seed) {
  const f = B.fine, seg = 8, nr = Math.max(3, Math.round(o.W / 6.5)), X = (i) => xa + (xb - xa) * i / seg, Y = (i) => yE + (yR - yE) * Math.sin(Math.PI * i / seg) ** 0.8 - 0.55;
  f.roof = 3;
  for (let r = 0; r <= nr; r++) { const z = -w + 0.6 + (o.W - 1.2) * r / nr; for (let i = 0; i < seg; i++) f.beam(F, [X(i), Y(i), z], [X(i + 1), Y(i + 1), z], 0.4, L.PLAIN, 'darksteel'); f.beam(F, [xa, yE - 0.6, z], [xb, yE - 0.6, z], 0.2, L.PLAIN, 'darksteel'); }
  for (const i of [1, 3, 5, 7]) f.beam(F, [X(i), Y(i) - 0.1, -w + 0.3], [X(i), Y(i) - 0.1, w - 0.3], 0.2, L.PLAIN, 'darksteel');
  f.roof = 0;
  f.box(F, (xa + xb) / 2 - 0.35, (xa + xb) / 2 + 0.35, yR - 0.08, yR + 0.1, -w - 0.2, w + 0.2, L.PLAIN, 'roof_dark');
  wreckage(f, { ...F, ox: F.ox + F.ax * (xa + xb) / 2, oz: F.oz + F.az * (xa + xb) / 2 }, (xb - xa) / 2, w, yE, seed, 18);
}

/**
 * Power and telephone poles along a site's streets (the terrain's inferred base streets, terrain.ground.layout.streets):
 * creosoted timber poles every ~42 m on one side of the street, 2.5 m off its edge, a crossarm and two wires to the next
 * pole.  Poles that would stand on a building, in water or on paving are skipped.  Fine mesh only.  (Interpolated.)
 */
export function addPoles(B, streets, blocked) {
  if (!B.fine) return 0;
  const fAt = (x, z) => (B.fineAt ? B.fineAt(x, z) : B.fine);    // gr7b: the fine mesh is split into cells; a pole goes to its own cell
  const F = { ox: -B.sx, oy: 0, oz: -B.sz, ax: 1, az: 0, bx: 0, bz: 1 }, H = B.height; let n = 0;
  for (const st of streets) {
    const dx = st.b[0] - st.a[0], dz = st.b[1] - st.a[1], len = Math.hypot(dx, dz); if (len < 30) continue;
    const ux = dx / len, uz = dz / len, side = hash(Math.round(st.a[0]), Math.round(st.a[1]), 5) < 0.5 ? -1 : 1, off = st.w / 2 + 2.5;
    const nx = -uz * side, nz = ux * side, k = Math.max(1, Math.round(len / 42)), top = [];
    for (let i = 0; i <= k; i++) {
      const x = st.a[0] + dx * i / k + nx * off, z = st.a[1] + dz * i / k + nz * off;
      if (H.isWater(x, z) || blocked(x, z)) { top.push(null); continue; }
      const y = H.at(x, z), hp = 8.6 + 0.6 * hash(Math.round(x), Math.round(z), 7), f = fAt(x, z);
      f.beam(F, [x, y - 0.3, z], [x, y + hp, z], 0.26, L.PLAIN, 'timber', 0.2);
      const cy = y + hp - 0.55; f.beam(F, [x - ux * 0.05 - nx * 1.0, cy, z - uz * 0.05 - nz * 1.0], [x - ux * 0.05 + nx * 1.0, cy, z - uz * 0.05 + nz * 1.0], 0.12, L.PLAIN, 'timber');
      top.push([x, cy + 0.1, z]); n++;
    }
    for (let i = 0; i + 1 < top.length; i++) { const p = top[i], q = top[i + 1]; if (!p || !q) continue; const f = fAt(p[0], p[2]);
      for (const s of [-0.85, 0.85]) { const sag = -0.45; const m = [(p[0] + q[0]) / 2 + nx * s, (p[1] + q[1]) / 2 + sag, (p[2] + q[2]) / 2 + nz * s];
        f.beam(F, [p[0] + nx * s, p[1], p[2] + nz * s], m, 0.045, L.PLAIN, 'black'); f.beam(F, m, [q[0] + nx * s, q[1], q[2] + nz * s], 0.045, L.PLAIN, 'black'); } }
  }
  return n;
}

const PROTO = {
  hangar(B, o) { // row of gabled bays, ridges across the line, full-width glazed doors front and back
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, n = o.bays || Math.max(1, Math.round(o.L / 45)), yE = o.H * 0.64, yR = o.H, wl = L.CORR, col = o.col || 'palegrey';
    plinth(m, F, o, -l, l, -w, w);
    if (o.frame) { hangarFrame(B, o, F, l, w, n, yE, yR); return; }     // r7: Kaneohe's unfinished hangar is a steel skeleton, built member by member
    const yD = yE * 0.9;
    for (let k = 0; k < n; k++) { const xa = -l + k * o.L / n, xb = xa + o.L / n;
      // r7: door leaves - a steel kick panel under the glazing (the GLAZ layer is the panes)
      m.wall(F, xa + 1.5, w, xb - 1.5, w, 0, 2.2, wl, col); m.wall(F, xb - 1.5, -w, xa + 1.5, -w, 0, 2.2, wl, col);
      m.wall(F, xa + 1.5, w, xb - 1.5, w, 2.2, yD, L.GLAZ, 'glass'); m.wall(F, xb - 1.5, -w, xa + 1.5, -w, 2.2, yD, L.GLAZ, 'glass');
      m.wall(F, xa, w, xa + 1.5, w, 0, yD, wl, col); m.wall(F, xb - 1.5, w, xb, w, 0, yD, wl, col); m.wall(F, xa, w, xb, w, yD, yE, wl, col);
      m.wall(F, xa + 1.5, -w, xa, -w, 0, yD, wl, col); m.wall(F, xb, -w, xb - 1.5, -w, 0, yD, wl, col); m.wall(F, xb, -w, xa, -w, yD, yE, wl, col);
      m.gableZ(F, xa, xb, -w, w, yE, yR, L.ROOF, 'roof_corr', wl, col);
    }
    for (const s of [-1, 1]) { const A = s > 0 ? [l, w, l, -w] : [-l, -w, -l, w];
      m.wall(F, ...A, 0, yE * 0.3, wl, col); m.wall(F, ...A, yE * 0.3, yE * 0.78, L.GLAZ, 'glass'); m.wall(F, ...A, yE * 0.78, yE, wl, col); }
    hangarFloor(m, F, l, w);
    if (B.fine) hangarFine(B, o, F, l, w, n, yE, yR, yD);
  },
  hangar2(B, o) { // Hickam double hangar: two arched bays, a three-storey office spine between them, lean-tos at the ends
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, yE = o.H * 0.55, yR = o.H, col = o.col || 'cream', sp = 7, lt = 5;
    plinth(m, F, o, -l, l, -w, w);
    for (const s of [-1, 1]) { const xa = s > 0 ? sp : -l + lt, xb = s > 0 ? l - lt : -sp;
      m.wall(F, xa + 2, w, xb - 2, w, 0, yE - 1.2, L.GLAZ, 'glass'); m.wall(F, xb - 2, -w, xa + 2, -w, 0, yE - 1.2, L.GLAZ, 'glass');
      m.wall(F, xa, w, xa + 2, w, 0, yE - 1.2, L.PLAIN, col); m.wall(F, xb - 2, w, xb, w, 0, yE - 1.2, L.PLAIN, col); m.wall(F, xa, w, xb, w, yE - 1.2, yE, L.PLAIN, col);
      m.wall(F, xa + 2, -w, xa, -w, 0, yE - 1.2, L.PLAIN, col); m.wall(F, xb, -w, xb - 2, -w, 0, yE - 1.2, L.PLAIN, col); m.wall(F, xb, -w, xa, -w, yE - 1.2, yE, L.PLAIN, col);
      m.archZ(F, xa, xb, -w, w, yE, yR, 8, L.ROOF, 'roof_dark', L.PLAIN, col);
      // lean-to at the outer end
      const xo = s > 0 ? [l - lt, l] : [-l, -l + lt];
      m.box(F, xo[0], xo[1], 0, yE * 0.7, -w, w, L.WIN, col, L.ROOF, 'roof_flat');
      m.wall(F, s > 0 ? xb : xa, s > 0 ? w : -w, s > 0 ? xb : xa, s > 0 ? -w : w, yE * 0.7, yE, L.PLAIN, col);
      if (B.fine) archFine(B, o, F, xa, xb, w, yE, yR, hashStr(o.id) + s);
    }
    m.box(F, -sp, sp, 0, yE + 2.5, -w - 1.5, w + 1.5, L.WIN, col, L.ROOF, 'roof_flat');
    hangarFloor(m, F, l, w);
  },
  shed(B, o) { // gabled shed, ridge along the length
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, yE = o.H * 0.7, wl = wallLayer({ col: o.col || 'corr' }), col = o.col || 'corr';
    plinth(m, F, o, -l, l, -w, w);
    if (o.win || o.H > 7) { m.walls(F, -l, l, -w, w, 0, yE * 0.35, wl, col); m.walls(F, -l, l, -w, w, yE * 0.35, yE * 0.75, L.GLAZ, 'glass'); m.walls(F, -l, l, -w, w, yE * 0.75, yE, wl, col); }
    else m.walls(F, -l, l, -w, w, 0, yE, wl, col);
    m.gableX(F, -l - 0.6, l + 0.6, -w - 0.6, w + 0.6, yE, o.H, L.ROOF, roofCol(o, 'rust'), wl, col);
  },
  saw(B, o) { // saw-tooth north-light shop
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, yE = o.H * 0.72, wl = wallLayer({ col: o.col || 'corr' }), col = o.col || 'corr';
    plinth(m, F, o, -l, l, -w, w);
    m.walls(F, -l, l, -w, w, 0, yE * 0.3, wl, col); m.walls(F, -l, l, -w, w, yE * 0.3, yE * 0.8, L.GLAZ, 'glass'); m.walls(F, -l, l, -w, w, yE * 0.8, yE, wl, col);
    m.saw(F, -l, l, -w, w, yE, o.H, Math.max(2, Math.round(o.W / 9.5)), L.ROOF, roofCol(o, 'dark'), wl, col);
  },
  block(B, o) { // flat-roofed concrete block with window walls
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, col = o.col || 'cream';
    plinth(m, F, o, -l, l, -w, w);
    m.walls(F, -l, l, -w, w, 0, o.H, L.WIN, col); m.walls(F, -l, l, -w, w, o.H, o.H + 0.7, L.PLAIN, col);
    m.roof = 1; m.top(F, -l + 0.3, l - 0.3, -w + 0.3, w - 0.3, o.H + 0.25, L.ROOF, 'roof_flat'); m.roof = 0;
  },
  hipblock(B, o) { // window walls under a hip roof
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, col = o.col || 'cream', yE = o.H * 0.74;
    plinth(m, F, o, -l, l, -w, w);
    m.walls(F, -l, l, -w, w, 0, yE, L.WIN, col);
    m.hip(F, -l - 0.8, l + 0.8, -w - 0.8, w + 0.8, yE, o.H, L.ROOF, roofCol(o, 'redbrown'));
  },
  quad(B, o) { // Schofield quadrangle: four three-storey wings round a square
    const S = o.L / 2, dpt = 17;
    for (const [x, z, Lm, hd] of [[0, -(S - dpt / 2), o.L, 0], [0, S - dpt / 2, o.L, 0], [-(S - dpt / 2), 0, o.L - 2 * dpt, 90], [S - dpt / 2, 0, o.L - 2 * dpt, 90]]) {
      const [ax, az] = dirOf(o.h), [bx, bz] = rightOf(o.h);
      PROTO.hipblock(B, { ...o, x: o.x + ax * x + bx * z, z: o.z + az * x + bz * z, h: o.h + hd, L: Lm, W: dpt });
    }
  },
  house(B, o) { // bungalow / quarters
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2, v = o.v || 0, col = o.col || 'white';
    const rc = o.roof === 'green' ? ['roof_green', 'roof_rust', 'roof_green', 'roof_dark'][v & 3] : roofCol(o, 'redbrown');
    plinth(m, F, o, -l, l, -w, w);
    m.walls(F, -l, l, -w, w, 0, o.H, L.WIN, v & 4 && o.col === 'white' ? 'cream' : col);
    if (v & 1) m.hip(F, -l - 0.7, l + 0.7, -w - 0.7, w + 0.7, o.H, o.H + o.W * 0.24, L.ROOF, rc); else m.gableX(F, -l - 0.7, l + 0.7, -w - 0.7, w + 0.7, o.H, o.H + o.W * 0.26, L.ROOF, rc, L.PLAIN, col);
  },
  tent(B, o) { // pyramidal Army tent
    const m = B.main, F = m.frame(o, B.sx, B.sz), l = o.L / 2;
    m.walls(F, -l, l, -l, l, o.y0 - o.y, 1.1, L.PLAIN, 'khaki'); m.hip(F, -l, l, -l, l, 1.1, o.H, L.PLAIN, 'khaki');
  },
  tank(B, o) { // welded steel tank, low conical roof, earth berm; camouflage in broad patches
    const m = B.main, F = m.frame(o, B.sx, B.sz), r = o.L / 2, seg = r > 12 ? 28 : 16, id = hashStr(o.id);
    const camo = o.col === 'camo', a = PALETTE.camo[Math.floor(hash(id, 1) * 5)], b = PALETTE.camo[Math.floor(hash(id, 2) * 5)];
    const col = camo ? (i) => (hash(id, Math.floor((i + hash(id, 3) * 7) / 4), 9) < 0.55 ? a : b) : () => o.col || 'tankgrey';
    m.ring(F, 0, 0, r, o.y0 - o.y, r, o.H, seg, L.PLAIN, col);
    m.ring(F, 0, 0, r, o.H, 0.6, o.H + r * 0.13, seg, L.ROOF, camo ? (i) => (hash(id, Math.floor((i + 3) / 5), 11) < 0.5 ? a : b) : () => 'roof_corr');
    if (B.fine) { // r7: the stair that winds up the shell to the roof, a handrail round the roof edge, the gauge hatch
      const f = B.fine, a0 = hash(id, 21) * Math.PI * 2, turn = Math.PI * 0.9, ns = 12;
      for (let i = 0; i < ns; i++) { const a = a0 + turn * i / ns, b = a0 + turn * (i + 1) / ns, ra = r + 0.75;
        const y1 = o.H * i / ns, y2 = o.H * (i + 1) / ns;
        f.beam(F, [Math.cos(a) * ra, y1, Math.sin(a) * ra], [Math.cos(b) * ra, y2, Math.sin(b) * ra], 0.7, L.PLAIN, 'darksteel', 0.7);
        f.beam(F, [Math.cos(a) * (ra + 0.4), y1 + 1.0, Math.sin(a) * (ra + 0.4)], [Math.cos(b) * (ra + 0.4), y2 + 1.0, Math.sin(b) * (ra + 0.4)], 0.06, L.PLAIN, 'steel'); }
      const nr = 18; for (let i = 0; i < nr; i++) { const a = i / nr * Math.PI * 2, b = (i + 1) / nr * Math.PI * 2, rr = r - 0.3, yy = o.H + 1.0;
        f.beam(F, [Math.cos(a) * rr, yy, Math.sin(a) * rr], [Math.cos(b) * rr, yy, Math.sin(b) * rr], 0.06, L.PLAIN, 'steel'); f.beam(F, [Math.cos(a) * rr, o.H, Math.sin(a) * rr], [Math.cos(a) * rr, yy, Math.sin(a) * rr], 0.05, L.PLAIN, 'steel'); }
      f.box(F, -0.7, 0.7, o.H + r * 0.13, o.H + r * 0.13 + 0.6, -0.7, 0.7, L.PLAIN, 'steel');
    }
    if (o.berm) { const y0 = o.y0 - o.y, e = bermColour(o.y); m.ring(F, 0, 0, r + 13, y0, r + 9, 2.4, 20, L.EARTH, e); m.ring(F, 0, 0, r + 9, 2.4, r + 7.5, 2.4, 20, L.EARTH, e); m.ring(F, 0, 0, r + 7.5, 2.4, r + 4.5, y0, 20, L.EARTH, e); }
  },
  tower(B, o) {
    const m = B.main, F = m.frame(o, B.sx, B.sz), H = o.H, r = o.L / 2, col = o.col || 'cream', y0 = (o.y0 ?? o.y) - o.y;
    switch (o.style) {
      case 'watertank': m.beam(F, [0, y0, 0], [0, H * 0.74, 0], o.L * 0.95, L.LATT, 'steel', o.L * 0.7); m.ring(F, 0, 0, r * 0.95, H * 0.74, r * 0.95, H * 0.93, 14, L.PLAIN, 'tankgrey'); m.ring(F, 0, 0, r * 0.95, H * 0.93, 0.3, H, 14, L.ROOF, 'roof_corr'); m.disc(F, 0, 0, r * 0.95, H * 0.74, 14, L.PLAIN, 'steel');
        if (B.fine) { const f = B.fine, rb = r * 0.95 + 0.9, yb = H * 0.74;                                   // r7: balcony, railing and ladder
          f.ring(F, 0, 0, rb, yb - 0.15, rb, yb, 16, L.PLAIN, 'darksteel');
          for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2, b = (i + 1) / 16 * Math.PI * 2; f.beam(F, [Math.cos(a) * rb, yb + 1.05, Math.sin(a) * rb], [Math.cos(b) * rb, yb + 1.05, Math.sin(b) * rb], 0.06, L.PLAIN, 'steel'); f.beam(F, [Math.cos(a) * rb, yb, Math.sin(a) * rb], [Math.cos(a) * rb, yb + 1.05, Math.sin(a) * rb], 0.05, L.PLAIN, 'steel'); }
          const lx = o.L * 0.36; for (const s of [-0.22, 0.22]) f.beam(F, [lx, y0, s], [lx * 0.98, yb, s], 0.06, L.PLAIN, 'steel');
          for (let y = y0 + 0.4; y < yb; y += 0.9) f.beam(F, [lx, y, -0.22], [lx, y, 0.22], 0.04, L.PLAIN, 'steel'); }
        break;
      case 'hickam': m.ring(F, 0, 0, r, y0, r * 0.92, H * 0.2, 8, L.PLAIN, col); m.ring(F, 0, 0, r * 0.86, H * 0.2, r * 0.8, H * 0.74, 8, L.PLAIN, col); m.ring(F, 0, 0, r * 0.95, H * 0.74, r * 0.95, H * 0.88, 8, L.WIN, col); m.ring(F, 0, 0, r * 0.95, H * 0.88, r * 0.55, H * 0.94, 8, L.PLAIN, col); m.ring(F, 0, 0, r * 0.5, H * 0.94, 0.4, H, 8, L.ROOF, 'roof_redbrown'); break;
      case 'cyl': m.ring(F, 0, 0, r, y0, r, H, 14, L.PLAIN, col); m.disc(F, 0, 0, r, H, 14, L.ROOF, 'roof_flat'); break;
      case 'aloha': m.walls(F, -r, r, -r, r, y0, H * 0.7, L.WIN, col); m.box(F, -r * 0.85, r * 0.85, H * 0.7, H * 0.84, -r * 0.85, r * 0.85, L.PLAIN, col); m.ring(F, 0, 0, r * 0.6, H * 0.84, r * 0.6, H * 0.92, 10, L.PLAIN, col); m.ring(F, 0, 0, r * 0.62, H * 0.92, 0.3, H, 10, L.ROOF, 'roof_green'); m.beam(F, [0, H, 0], [0, H + 9, 0], 0.4, L.PLAIN, 'white'); break;
      case 'lattice': m.beam(F, [0, y0, 0], [0, H - 3, 0], o.L, L.LATT, 'steel', o.L * 0.5); m.box(F, -2, 2, H - 3, H, -2, 2, L.GLAZ, 'glass', L.ROOF, 'roof_flat'); break;
      case 'cab': m.walls(F, -r * 0.7, r * 0.7, -r * 0.7, r * 0.7, y0, H - 3.2, L.PLAIN, col); m.box(F, -r, r, H - 3.2, H, -r, r, L.GLAZ, 'glass', L.ROOF, 'roof_flat'); break;
      case 'pineapple': m.beam(F, [0, y0, 0], [0, H * 0.62, 0], o.L, L.LATT, 'steel', o.L * 0.7); m.ring(F, 0, 0, r * 0.55, H * 0.62, r, H * 0.7, 12, L.PLAIN, '#c9952f'); m.ring(F, 0, 0, r, H * 0.7, r, H * 0.82, 12, L.PLAIN, '#c9952f'); m.ring(F, 0, 0, r, H * 0.82, r * 0.5, H * 0.9, 12, L.PLAIN, '#c9952f'); m.ring(F, 0, 0, r * 0.8, H * 0.9, 0.2, H, 8, L.PLAIN, '#476b35'); break;
      default: m.walls(F, -r, r, -r, r, y0, H * 0.86, L.WIN, col); m.hip(F, -r - 0.6, r + 0.6, -r - 0.6, r + 0.6, H * 0.86, H, L.ROOF, 'roof_redbrown');
    }
  },
  pier(B, o) { // concrete (or timber) pier / wharf deck; bollards along the edges
    const m = B.main, F = m.frame(o, B.sx, B.sz, 0), l = o.L / 2, w = o.W / 2, top = Math.max(o.y + 0.12, o.wood ? o.H * 0.8 : o.H);
    m.box(F, -l, l, -3.5, top, -w, w, L.PLAIN, o.wood ? 'timber' : 'concrete', L.PAVE, o.wood ? 'wood' : 'concrete');
    if (o.bollards) { const d = B.detail; for (let u = -l + 8; u <= l - 8; u += 24) for (const s of [-1, 1]) d.box(F, u - 0.35, u + 0.35, top, top + 0.75, s * (w - 1.2) - 0.35, s * (w - 1.2) + 0.35, L.PLAIN, 'darksteel'); }
    if (o.W > 20 && o.L > 140) { const d = B.detail; for (const u of [-l * 0.4, l * 0.35]) { d.box(F, u - 3.2, u + 3.2, top + 0.9, top + 3.3, -1.2, 1.2, L.PLAIN, 'olive'); d.box(F, u + 1.2, u + 3.2, top + 0.9, top + 3.9, -1.25, 1.25, L.PLAIN, 'olive'); } }
  },
  quay(B, o) { // Battleship Row mooring quay: white concrete block on piles, timber fenders, bollards
    const m = B.main, F = m.frame(o, B.sx, B.sz, 0), l = o.L / 2, w = o.W / 2, top = o.H;
    m.box(F, -l, l, top - 1.5, top, -w, w, L.PLAIN, 'quay', L.PAVE, 'quay');
    m.poly(F, [[-l, top - 1.5, -w], [l, top - 1.5, -w], [l, top - 1.5, w], [-l, top - 1.5, w]], L.PLAIN, 'concrete');
    for (const u of [-l + 1.6, -l / 3, l / 3, l - 1.6]) for (const v of [-w + 1.4, w - 1.4]) m.walls(F, u - 0.7, u + 0.7, v - 0.7, v + 0.7, -3, top - 1.5, L.PLAIN, 'concrete');
    const d = B.detail;
    for (let u = -l + 1; u <= l - 1; u += 2.8) for (const s of [-1, 1]) d.box(F, u - 0.2, u + 0.2, 0.2, top - 0.2, s * (w + 0.25) - 0.2, s * (w + 0.25) + 0.2, L.PLAIN, 'timber');
    for (const u of [-l + 2.2, l - 2.2]) d.box(F, u - 0.4, u + 0.4, top, top + 0.9, -0.4, 0.4, L.PLAIN, 'darksteel');
  },
  drydock(B, o) { // graving dock: altar-stepped walls, floor, head wall, caisson, wide coping apron; head at -L/2, mouth at +L/2
    // The basin in the terrain (assets/geo/harbor1941.json) is cut 2.5 m wider than the dock and its banks are up to a raster
    // pixel wide, so the coping apron reaches `cw` beyond the walls and every wall goes down to the floor.
    const m = B.main, F = m.frame(o, B.sx, B.sz, 0), l = o.L / 2, w = o.W / 2, c = o.y, f = o.floorY, cw = 17;
    const alt = [[0, c], [1.3, -1.2], [2.6, -4.2], [3.9, -7.2]]; // altars: [inset from the coping line, top of the step]
    for (const s of [-1, 1]) {
      const W = (xa, za, xb, zb, y0, y1) => (s < 0 ? m.wall(F, xa, za, xb, zb, y0, y1, L.PLAIN, 'concrete') : m.wall(F, xb, zb, xa, za, y0, y1, L.PLAIN, 'concrete'));
      for (let i = 0; i < alt.length; i++) {
        const z0 = s * (w - alt[i][0]), yT = alt[i][1], yB = i + 1 < alt.length ? alt[i + 1][1] : f, z1 = s * (w - (i + 1 < alt.length ? alt[i + 1][0] : alt[i][0]));
        W(-l, z0, l, z0, yB, yT);
        if (i + 1 < alt.length) m.top(F, -l, l, Math.min(z0, z1), Math.max(z0, z1), yB, L.PAVE, 'concrete');
      }
      const zo = s * (w + cw); m.top(F, -l - cw, l + 4, Math.min(s * w, zo), Math.max(s * w, zo), c, L.PAVE, 'concrete');
      W(l + 4, s * w, l + 4, zo, -3.5, c);                                                   // apron end wall on the harbor side
      (s < 0 ? m.wall(F, l + 4, s * w, l, s * w, f, c, L.PLAIN, 'concrete') : m.wall(F, l, s * w, l + 4, s * w, f, c, L.PLAIN, 'concrete')); // entrance jamb
    }
    m.wall(F, -l, w, -l, -w, f, c, L.PLAIN, 'concrete'); m.top(F, -l - cw, -l, -w, w, c, L.PAVE, 'concrete');
    m.top(F, -l, l + 4, -w + alt[alt.length - 1][0], w - alt[alt.length - 1][0], f, L.PAVE, 'concrete');
    m.box(F, l - 6, l - 0.5, f, c + 0.5, -w - 0.4, w + 0.4, L.CORR, 'darksteel', L.PAVE, 'steel');   // caisson gate
    m.box(F, l - 4.4, l - 2.1, c + 0.5, c + 1.6, -w * 0.6, w * 0.6, L.PLAIN, 'steel');               // its walkway / valve housing
    const d = B.detail; for (let u = -l + 10; u < l; u += 26) for (const s of [-1, 1]) d.box(F, u - 0.35, u + 0.35, c, c + 0.75, s * (w + 1.5) - 0.35, s * (w + 1.5) + 0.35, L.PLAIN, 'darksteel');
    // keel blocks under each docked ship (timber on concrete): o.blocks = [[u0, u1, v, bilge offset (0 = none)], ...]
    for (const [u0, u1, v, bilge] of Array.isArray(o.blocks) ? o.blocks : []) {
      for (let u = u0; u <= u1; u += 2.4) d.box(F, u - 0.6, u + 0.6, f, f + 1.4, v - 0.8, v + 0.8, L.PLAIN, 'timber');
      if (bilge) for (let u = u0 + 6; u <= u1 - 6; u += 7.2) for (const s of [-1, 1]) d.box(F, u - 0.7, u + 0.7, f, f + 1.3, v + s * bilge - 1.1, v + s * bilge + 1.1, L.PLAIN, 'timber');
    }
  },
  gantry(B, o) { // travelling dock crane: portal, machinery house, luffing lattice jib
    const m = B.main, F = m.frame(o, B.sx, B.sz), H = o.H;
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.beam(F, [sx * 5, 0, sz * 5], [sx * 2.6, 9, sz * 2.6], 1.1, L.PLAIN, 'steel');
    m.box(F, -3.4, 3.4, 9, 9.8, -3.4, 3.4, L.PLAIN, 'steel'); m.box(F, -4.5, 3.5, 9.8, 14.5, -2.6, 2.6, L.CORR, 'steel', L.ROOF, 'roof_dark');
    m.beam(F, [3, 13.5, 0], [3 + H * 0.82, H, 0], 2.2, L.LATT, 'darksteel', 1.2); m.beam(F, [-2, 14.5, 0], [-0.5, 21, 0], 1.4, L.LATT, 'darksteel');
    B.detail.beam(F, [-0.5, 21, 0], [3 + H * 0.82, H, 0], 0.18, L.PLAIN, 'black'); B.detail.beam(F, [3 + H * 0.82, H, 0], [3 + H * 0.82, 9, 0], 0.15, L.PLAIN, 'black');
  },
  hammerhead(B, o) { // 200-ton fixed hammerhead crane
    const m = B.main, F = m.frame(o, B.sx, B.sz), H = o.H, jy = H * 0.78;
    m.beam(F, [0, 0, 0], [0, jy - 2, 0], 13, L.LATT, 'darksteel', 9);
    m.box(F, -5.5, 5.5, jy - 2, jy, -5.5, 5.5, L.PLAIN, 'darksteel');
    m.beam(F, [-o.L * 0.36, jy + 3, 0], [o.L * 0.64, jy + 3, 0], 6, L.LATT, 'darksteel');                  // jib + counter-jib
    m.box(F, -o.L * 0.36, -o.L * 0.36 + 9, jy, jy + 8.5, -4, 4, L.CORR, 'steel', L.ROOF, 'roof_dark');   // machinery house / counterweight
    m.beam(F, [0, jy + 6, 0], [0, H, 0], 5, L.LATT, 'darksteel', 1.5);                                    // king post
    const d = B.detail; d.beam(F, [0, H, 0], [o.L * 0.6, jy + 6, 0], 0.25, L.PLAIN, 'black'); d.beam(F, [0, H, 0], [-o.L * 0.33, jy + 8.5, 0], 0.25, L.PLAIN, 'black');
    d.box(F, o.L * 0.4, o.L * 0.4 + 4, jy - 1.5, jy, -2.5, 2.5, L.PLAIN, 'steel'); d.beam(F, [o.L * 0.42, jy - 1.5, 0], [o.L * 0.42, jy * 0.45, 0], 0.2, L.PLAIN, 'black');
  },
  ramp(B, o) { // seaplane ramp sloping into the water (heading = downhill)
    const m = B.main, F = m.frame(o, B.sx, B.sz, 0), l = o.L / 2, w = o.W / 2, y0 = o.y + 0.1, y1 = -1.8;
    m.poly(F, [[-l, y0, -w], [-l, y0, w], [l, y1, w], [l, y1, -w]], L.PAVE, 'concrete');
    m.poly(F, [[-l, y0, w], [-l, -2.5, w], [l, -2.5, w], [l, y1, w]], L.PLAIN, 'concrete'); m.poly(F, [[-l, y0, -w], [l, y1, -w], [l, -2.5, -w], [-l, -2.5, -w]], L.PLAIN, 'concrete');
  },
  flag(B, o) { // flagpole with the 48-star flag streaming down the trade wind
    const d = B.detail, F = d.frame({ ...o, h: 235 }, B.sx, B.sz), H = o.H, fw = 5.4, fh = 2.85;
    d.beam(F, [0, 0, 0], [0, H, 0], 0.32, L.PLAIN, 'white', 0.16); d.box(F, -0.8, 0.8, 0, 0.5, -0.8, 0.8, L.PLAIN, 'concrete');
    for (let i = 0; i < 4; i++) { const u0 = i / 4, u1 = (i + 1) / 4, s = (u) => Math.sin(u * 5.2) * 0.32 * u, dr = (u) => -u * u * 0.5;
      d.poly(F, [[0.2 + u0 * fw, H - 0.4 - fh + dr(u0), s(u0)], [0.2 + u1 * fw, H - 0.4 - fh + dr(u1), s(u1)], [0.2 + u1 * fw, H - 0.4 + dr(u1), s(u1)], [0.2 + u0 * fw, H - 0.4 + dr(u0), s(u0)]], L.FLAG, 'glass', [[u0, 0], [u1, 0], [u1, 1], [u0, 1]]); }
  },
  vehicle(B, o) { // period truck / sedan
    const d = B.detail, F = d.frame(o, B.sx, B.sz), l = o.L / 2, w = o.W / 2;
    if (o.car) { d.box(F, -l, l, 0.35, 1.0, -w, w, L.PLAIN, 'black'); d.box(F, -l * 0.45, l * 0.3, 1.0, o.H, -w * 0.9, w * 0.9, L.PLAIN, 'black'); }
    else { d.box(F, -l, l * 0.35, 0.9, o.H, -w, w, L.PLAIN, 'olive'); d.box(F, l * 0.35, l * 0.7, 0.6, o.H * 0.85, -w * 0.92, w * 0.92, L.PLAIN, 'olive'); d.box(F, l * 0.7, l, 0.6, 1.5, -w * 0.7, w * 0.7, L.PLAIN, 'olive'); }
  },
};

/** paved surface draped on the terrain: grid sampled from the height field, clipped at the shore */
function drape(B, o) {
  const m = B.decal, hf = B.height, [ax, az] = dirOf(o.h), [bx, bz] = rightOf(o.h);
  const step = Math.abs(o.x) < 8000 && o.z > -5000 && o.z < 11000 ? 16 : 28;
  const nu = Math.max(1, Math.ceil(o.L / step)), nv = Math.max(1, Math.ceil(o.W / step));
  const layer = o.surf === 'concrete' ? L.PAVE : o.surf === 'sand' ? L.EARTH : L.ASPH, col = rgb(o.surf === 'concrete' ? 'concrete' : o.surf || 'asphalt');
  const F = { ox: -B.sx, oy: 0, oz: -B.sz, ax: 1, az: 0, bx: 0, bz: 1 }, lift = o.type === 'apron' ? 0.16 : 0.2;
  const ids = new Int32Array((nu + 1) * (nv + 1)).fill(-1), wet = new Uint8Array((nu + 1) * (nv + 1));
  const P = (i, j) => { const u = (i / nu - 0.5) * o.L, v = (j / nv - 0.5) * o.W; return [o.x + ax * u + bx * v, o.z + az * u + bz * v, u, v]; };
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) { const p = P(i, j); wet[i * (nv + 1) + j] = hf.isWater(p[0], p[1]) || hf.at(p[0], p[1]) < 0.35 ? 1 : 0; }
  const vert = (i, j) => { const k = i * (nv + 1) + j; if (ids[k] < 0) { const p = P(i, j); ids[k] = m._v(F, [p[0], hf.at(p[0], p[1]) + lift, p[1]], [0, 1, 0], p[2] + o.L / 2, p[3] + o.W / 2, layer, col); } return ids[k]; };
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const k = i * (nv + 1) + j; if (wet[k] || wet[k + 1] || wet[k + nv + 1] || wet[k + nv + 2]) continue;
    const a = vert(i, j), b = vert(i, j + 1), c = vert(i + 1, j + 1), d = vert(i + 1, j);
    m.idx.push(a, b, c, a, c, d);
  }
}

/** Append one layout object to the site builders; returns the vertex ranges it occupies in the main and fine meshes [m0, m1, f0, f1]. */
export function addObject(B, o) {
  const v0 = B.main.nv, f0 = B.fine ? B.fine.nv : 0;
  if (o.type === 'apron' || o.type === 'runway' || o.type === 'field') drape(B, o);
  else if (PROTO[o.type]) PROTO[o.type](B, o);
  else return null;
  return [v0, B.main.nv, f0, B.fine ? B.fine.nv : 0];
}
export const PROTOTYPES = Object.keys(PROTO);
