// Dev fixture for the DIRECTOR: a self-contained little world for testing camera rigs.
//
//   node tools/shot.mjs --sys director --scene dev/scenes/dir_demo.js --doc 42 --out shot.png
//   index.html?dev=1&sys=director&scene=dev/scenes/dir_demo.js&docu=0&play=1
//
// It adds ONLY what is missing, so it also works next to the real systems:
//   * bodies for the demo entities of src/systems/director/script_demo.js (demo_plane, demo_ship, demo_battleship)
//   * a sea, a terrain mesh from app.height and a gradient sky when the ocean / terrain / sky systems are absent
//   * a two-impact battle plan (for explosion shake) when no battle system set app.plan
// Everything drawn is a pure function of app.time.sim: bodies read their entity's pose while the scene
// graph updates, so there is no per-frame bookkeeping and no state.
// These are test stand-ins, deliberately simple - not production art.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { FRAG_END_NOFOG } from '../../src/core/atmosphere.js';
import { RECT_ISLAND } from '../../src/core/geo.js';
import { T } from '../../src/core/timeutil.js';
import { fbm2 } from '../../src/core/noise.js';
import { registerDemoEntities, DEMO } from '../../src/systems/director/script_demo.js';

// ---- stand-in colours (sRGB) ---------------------------------------------------------------------
const COL = {
  hull: 0x4c5560,        // Measure 1 dark gray (5-D) - approximate
  upper: 0x7c8690,       // light gray upperworks
  deck: 0x6f6657,        // weathered wood / deck
  boot: 0x1c1d20,
  planeTop: 0x66705c,    // IJN grey-green stand-in
  planeCowl: 0x1b1c1e,
  hinomaru: 0x9c2b22,
  glass: 0x26323a,
  sea: 0x24526e,
};

const colored = (geo, hex) => {
  const g = geo.index ? geo.toNonIndexed() : geo, c = new THREE.Color(hex), n = g.attributes.position.count, a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};
/** mirror a non-indexed geometry in X and restore the triangle winding. */
function mirrorX(g) {
  g.scale(-1, 1, 1);
  for (const name of Object.keys(g.attributes)) {
    const a = g.attributes[name], n = a.itemSize, arr = a.array;
    for (let i = 0; i < a.count; i += 3) for (let k = 0; k < n; k++) { const t = arr[(i + 1) * n + k]; arr[(i + 1) * n + k] = arr[(i + 2) * n + k]; arr[(i + 2) * n + k] = t; }
  }
  return g;
}
const box = (w, h, d, x, y, z, hex) => colored(new THREE.BoxGeometry(w, h, d).translate(x, y, z), hex);
const cyl = (r0, r1, h, x, y, z, hex, seg = 12) => colored(new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z), hex);

/** An Object3D that takes its pose from an entity every time the scene graph is updated (stateless). */
class Body extends THREE.Group {
  constructor(app, entity) { super(); this.app = app; this.entity = entity; }
  updateMatrixWorld(force) {
    const t = this.app.time.sim, e = this.entity;
    e.getPosition(t, this.position);
    if (e.getQuaternion) e.getQuaternion(t, this.quaternion);
    this.visible = !e.isActive || e.isActive(t);
    if (this.onPose) this.onPose(t);
    super.updateMatrixWorld(force);
  }
}

// ---- ship ---------------------------------------------------------------------------------------------
function shipGeometry(L, B, fb, big) {
  const N = 28, parts = [];
  const half = (s) => { const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(2 * s - 1), 2.3)), 0.62); return (B / 2) * k * (s < 0.3 ? Math.pow(s / 0.3, 0.55) : 1); };
  const sheer = (s) => fb * (1 + 0.45 * Math.pow(Math.max(0, 1 - s / 0.4), 2));
  const side = [], deck = [], boot = [];
  const quad = (arr, a, b, c, d) => arr.push(...a, ...b, ...c, ...a, ...c, ...d);
  for (let i = 0; i < N; i++) {
    const s0 = i / N, s1 = (i + 1) / N, z0 = -L / 2 + s0 * L, z1 = -L / 2 + s1 * L;
    const h0 = half(s0), h1 = half(s1), d0 = sheer(s0), d1 = sheer(s1);
    for (const sg of [1, -1]) {
      const a = [sg * h0 * 0.94, 0.6, z0], b = [sg * h1 * 0.94, 0.6, z1], c = [sg * h1, d1, z1], d = [sg * h0, d0, z0];
      if (sg < 0) quad(side, a, b, c, d); else quad(side, b, a, d, c);
      const k0 = [sg * h0 * 0.8, -1.5, z0], k1 = [sg * h1 * 0.8, -1.5, z1];
      if (sg < 0) quad(boot, k0, k1, b, a); else quad(boot, k1, k0, a, b);
      const m0 = [0, d0 + 0.15, z0], m1 = [0, d1 + 0.15, z1];
      if (sg < 0) quad(deck, d, c, m1, m0); else quad(deck, c, d, m0, m1);
    }
  }
  const mk = (arr, hex) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(arr, 3)); g.computeVertexNormals(); return colored(g, hex); };
  parts.push(mk(side, COL.hull), mk(boot, COL.boot), mk(deck, COL.deck));
  const y = fb, w = B * 0.55;
  // superstructure tiers, bridge, funnel
  parts.push(box(w, B * 0.22, L * 0.3, 0, y + B * 0.11, -L * 0.06, COL.hull));
  parts.push(box(w * 0.75, B * 0.26, L * 0.1, 0, y + B * 0.35, -L * 0.17, COL.hull));
  parts.push(box(w * 0.6, B * 0.2, L * 0.06, 0, y + B * 0.58, -L * 0.18, COL.upper));
  parts.push(cyl(B * 0.13, B * 0.15, B * 0.75, 0, y + B * 0.22 + B * 0.37, -L * 0.04, COL.hull, 14).scale(1, 1, 1.5).translate(0, 0, L * 0.02));
  parts.push(cyl(B * 0.135, B * 0.135, B * 0.06, 0, y + B * 0.98, -L * 0.04, COL.boot, 14).scale(1, 1, 1.5).translate(0, 0, L * 0.02));
  // masts
  const mastH = big ? B * 1.25 : B * 1.9;
  for (const mz of big ? [-L * 0.15, L * 0.1] : [-L * 0.13, L * 0.16]) {
    parts.push(cyl(big ? 0.55 : 0.22, big ? 0.8 : 0.3, mastH, 0, y + mastH / 2, mz, COL.upper, 8));
    if (big) {
      for (const sx of [-1, 1]) parts.push(colored(new THREE.CylinderGeometry(0.4, 0.5, mastH * 0.95, 6).rotateZ(sx * 0.17).translate(sx * mastH * 0.085, y + mastH * 0.47, mz + 2.5), COL.upper));
      parts.push(cyl(3.2, 2.8, 3.2, 0, y + mastH * 0.9, mz, COL.upper, 10));   // fighting top
    } else parts.push(box(B * 0.5, 0.25, 0.25, 0, y + mastH * 0.8, mz, COL.upper));
  }
  // gun mounts
  const mounts = big ? [[-L * 0.3, 0], [-L * 0.24, 1], [L * 0.22, 1], [L * 0.29, 0]] : [[-L * 0.34, 0], [-L * 0.27, 1], [L * 0.24, 1], [L * 0.33, 0]];
  for (const [mz, up] of mounts) {
    const fwd = mz < 0 ? -1 : 1, ty = y + (up ? B * 0.2 : 0), r = big ? B * 0.2 : B * 0.17, th = big ? 2.6 : 1.9;
    if (up) parts.push(cyl(r * 1.05, r * 1.05, B * 0.2, 0, y + B * 0.1, mz, COL.hull, 12));
    parts.push(box(r * 2, th, r * 2.3, 0, ty + th / 2, mz, COL.hull));
    const n = big ? 3 : 1, bl = big ? 14 : 4.6, br = big ? 0.42 : 0.16;
    for (let k = 0; k < n; k++) parts.push(colored(new THREE.CylinderGeometry(br, br, bl, 6).rotateX(Math.PI / 2).translate((k - (n - 1) / 2) * r * 0.62, ty + th * 0.6, mz + fwd * (r * 1.1 + bl / 2)), COL.hull));
  }
  return mergeGeometries(parts, false);
}

// ---- aircraft (a low-wing single-engine carrier attack plane, nose toward -Z) ----------------------------
function planeGeometry() {
  const parts = [];
  // fuselage: lathe profile along Z (10.3 m long)
  const prof = [[0.0, -4.9], [0.55, -4.75], [0.68, -3.9], [0.7, -2.6], [0.66, -0.5], [0.52, 1.6], [0.3, 3.6], [0.08, 5.3], [0.0, 5.4]].map(([r, z]) => new THREE.Vector2(r, -z)).reverse();
  parts.push(colored(new THREE.LatheGeometry(prof, 14).rotateX(-Math.PI / 2), COL.planeTop));
  parts.push(colored(new THREE.CylinderGeometry(0.71, 0.66, 1.0, 14).rotateX(Math.PI / 2).translate(0, 0, -4.35), COL.planeCowl));
  // wings: tapered, 15.5 m span, slight dihedral
  for (const sg of [1, -1]) {
    const sh = new THREE.Shape();
    sh.moveTo(0, -1.55); sh.lineTo(7.75, -0.35); sh.lineTo(7.75, 0.55); sh.lineTo(0, 1.55); sh.closePath();
    const g = new THREE.ExtrudeGeometry(sh, { depth: 0.22, bevelEnabled: false }).rotateX(Math.PI / 2);   // x span, z chord
    g.translate(0, 0.11, 0); if (sg < 0) mirrorX(g);
    g.rotateZ(sg * 0.105).translate(sg * 0.3, -0.42, -1.35);
    parts.push(colored(g, COL.planeTop));
    // hinomaru on the upper wing
    parts.push(colored(new THREE.CircleGeometry(0.95, 20).rotateX(-Math.PI / 2).rotateZ(sg * 0.105).translate(sg * 5.3, 0.3, -1.3), COL.hinomaru));
    // tailplane
    const st = new THREE.Shape(); st.moveTo(0, -0.7); st.lineTo(2.6, -0.2); st.lineTo(2.6, 0.45); st.lineTo(0, 0.75); st.closePath();
    const tg = new THREE.ExtrudeGeometry(st, { depth: 0.1, bevelEnabled: false }).rotateX(Math.PI / 2); if (sg < 0) mirrorX(tg);
    parts.push(colored(tg.translate(0, 0.25, 4.35), COL.planeTop));
    parts.push(colored(new THREE.CircleGeometry(0.5, 16).rotateY(sg * Math.PI / 2).translate(sg * 0.5, 0.05, 2.3), COL.hinomaru));
  }
  // fin
  const sf = new THREE.Shape(); sf.moveTo(-1.5, 0); sf.lineTo(0.2, 1.65); sf.lineTo(0.9, 1.65); sf.lineTo(1.0, 0); sf.closePath();
  parts.push(colored(new THREE.ExtrudeGeometry(sf, { depth: 0.1, bevelEnabled: false }).rotateY(-Math.PI / 2).translate(0.05, 0.2, 4.4), COL.planeTop));
  // long greenhouse canopy (the torpedo is a separate mesh: it is gone after the release)
  parts.push(colored(new THREE.SphereGeometry(0.5, 12, 8).scale(0.92, 0.95, 4.2).translate(0, 0.52, -0.6), COL.glass));
  for (const g of parts) { if (!g.attributes.normal) g.computeVertexNormals(); }
  return mergeGeometries(parts.map((g) => { const o = new THREE.BufferGeometry(); o.setAttribute('position', g.attributes.position); o.setAttribute('normal', g.attributes.normal); o.setAttribute('color', g.attributes.color); return o; }), false);
}

// ---- terrain from the height field (denser near the harbor) ---------------------------------------------
function terrainMesh(app) {
  const N = 220, R = RECT_ISLAND, cz = 1000;
  const warp = (s) => Math.sign(s) * (0.16 * Math.abs(s) + 0.84 * Math.abs(s) ** 3);
  const pos = new Float32Array((N + 1) * (N + 1) * 3), col = new Float32Array((N + 1) * (N + 1) * 3), idx = [];
  const c = new THREE.Color(), sand = new THREE.Color(0xa59a7c), cane = new THREE.Color(0x56683a), scrub = new THREE.Color(0x6b6a44), forest = new THREE.Color(0x2f4428), rock = new THREE.Color(0x5b5347), bed = new THREE.Color(0x1d4257);
  for (let j = 0; j <= N; j++) {
    for (let i = 0; i <= N; i++) {
      const sx = warp((i / N) * 2 - 1), sz = warp((j / N) * 2 - 1);
      const x = sx > 0 ? sx * R.x1 : -sx * R.x0, z = sz > 0 ? cz + sz * (R.z1 - cz) : cz + sz * (cz - R.z0);
      const h = app.height.at(x, z), k = (j * (N + 1) + i) * 3;
      pos[k] = x; pos[k + 1] = h; pos[k + 2] = z;
      const n = fbm2(x / 900, z / 900, 4), n2 = fbm2(x / 180 + 31, z / 180 + 7, 3);
      const slope = Math.min(1, Math.hypot(app.height.at(x + 60, z) - h, app.height.at(x, z + 60) - h) / 60);
      if (h < 0) c.copy(bed).multiplyScalar(Math.max(0.35, 1 + h / 40));
      else {
        c.copy(cane).lerp(scrub, THREE.MathUtils.smoothstep(n, 0.35, 0.65));
        c.lerp(forest, THREE.MathUtils.smoothstep(h + n * 120, 120, 420));
        c.lerp(rock, THREE.MathUtils.smoothstep(slope, 0.45, 0.9) * 0.7);
        c.lerp(sand, 1 - THREE.MathUtils.smoothstep(h, 0.4, 3.5));
        c.multiplyScalar(0.82 + 0.36 * n2);
      }
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
  }
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * (N + 1) + i, b = a + 1, d = a + N + 1, e = d + 1; idx.push(a, d, b, b, d, e); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0 }));
  m.name = 'dir-demo-terrain'; m.receiveShadow = true;
  return m;
}

function seaMesh() {
  // ripple normal map (static: a test stand-in, the ocean system animates the real sea)
  const S = 128, data = new Uint8Array(S * S * 4), hgt = (x, y) => fbm2((x / S) * 6, (y / S) * 6, 4, 2, 0.55, 3) + 0.5 * fbm2((x / S) * 19, (y / S) * 19, 3, 2, 0.5, 9);
  const per = (f) => (x, y) => { const u = x / S, v = y / S; return (f(x, y) * (1 - u) + f(x - S, y) * u) * (1 - v) + (f(x, y - S) * (1 - u) + f(x - S, y - S) * u) * v; };
  const H = per(hgt);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H((x + 1) % S, y) - H((x + S - 1) % S, y)) * 3.2, dy = (H(x, (y + 1) % S) - H(x, (y + S - 1) % S)) * 3.2, k = (y * S + x) * 4;
    const n = new THREE.Vector3(-dx, -dy, 1).normalize();
    data[k] = (n.x * 0.5 + 0.5) * 255; data[k + 1] = (n.y * 0.5 + 0.5) * 255; data[k + 2] = (n.z * 0.5 + 0.5) * 255; data[k + 3] = 255;
  }
  const tex = new THREE.DataTexture(data, S, S, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.repeat.set(40000, 40000); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true;
  const m = new THREE.Mesh(new THREE.CircleGeometry(1.2e6, 96).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: COL.sea, roughness: 0.38, metalness: 0.0, normalMap: tex, normalScale: new THREE.Vector2(0.45, 0.45) }));
  m.name = 'dir-demo-sea';
  return m;
}

function skyDome(app) {
  const mat = new THREE.ShaderMaterial({
    uniforms: app.makeUniforms({}), fog: false, depthTest: false, depthWrite: false, side: THREE.BackSide,
    vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * vec4(mat3(viewMatrix) * position * 50.0, 1.0); }',
    fragmentShader: `#include <common>
      uniform vec3 uSkyZenith; uniform vec3 uSkyHorizon; uniform vec3 uSunDir; uniform vec3 uSunColor; varying vec3 vDir;
      void main(){ vec3 d = normalize(vDir); float t = clamp(d.y, 0.0, 1.0);
        vec3 col = mix(uSkyHorizon, uSkyZenith, pow(t, 0.42));
        col = mix(col, uSkyHorizon * 0.8, smoothstep(0.0, -0.25, d.y));
        float s = max(dot(d, uSunDir), 0.0);
        col += uSunColor * (0.35 * pow(s, 24.0) + 1.2 * pow(s, 400.0) + 40.0 * smoothstep(0.99996, 0.99999, s));
        gl_FragColor = vec4(col, 1.0); ${FRAG_END_NOFOG} }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), mat);
  m.frustumCulled = false; m.renderOrder = -1000; m.name = 'dir-demo-sky';
  return m;
}

/** A water column for a demo impact: height and opacity are functions of (sim - impact time). */
class Splash extends THREE.Mesh {
  constructor(app, imp) {
    super(new THREE.CylinderGeometry(0.35, 1, 1, 12, 1, true).translate(0, 0.5, 0), new THREE.MeshStandardMaterial({ color: 0xdfe6ea, roughness: 0.9, transparent: true, opacity: 0.9, depthWrite: false }));
    this.app = app; this.imp = imp; this.position.set(imp.pos[0], imp.pos[1], imp.pos[2]);
  }
  updateMatrixWorld(force) {
    const a = this.app.time.sim - this.imp.t, s = Math.sqrt(this.imp.size || 1);
    this.visible = a >= 0 && a < 5;
    if (this.visible) { const r = 1 - Math.exp(-a * 3), f = Math.max(0, 1 - a / 5); this.scale.set(7 * s * (0.6 + 0.6 * r), Math.max(0.1, 46 * s * r * (0.35 + 0.65 * f)), 7 * s * (0.6 + 0.6 * r)); this.material.opacity = 0.85 * f; }
    super.updateMatrixWorld(force);
  }
}

export default async function dirDemo(app) {
  const root = new THREE.Group();
  root.name = 'dir-demo';
  const dir = app.getSystem('director');

  // demo entities (no-op for roles that real entities fill)
  registerDemoEntities(app);

  if (!app.getSystem('sky')) root.add(skyDome(app));
  if (!app.getSystem('ocean')) root.add(seaMesh());
  if (!app.getSystem('terrain')) root.add(terrainMesh(app));

  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0.08 });
  const reg = app.registry;
  for (const id of ['demo_ship', 'demo_battleship']) {
    const e = reg.get(id);
    if (!e || e.model) continue;
    const b = new Body(app, e), m = new THREE.Mesh(shipGeometry(e.length, e.beam, e.freeboard, id === 'demo_battleship'), mat);
    m.castShadow = m.receiveShadow = true; b.add(m); root.add(b);
  }
  const plane = reg.get('demo_plane');
  if (plane) {
    const b = new Body(app, plane), m = new THREE.Mesh(planeGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.15 }));
    m.castShadow = true; b.add(m);
    const prop = new THREE.Mesh(new THREE.CircleGeometry(1.6, 24).translate(0, 0, -4.95), new THREE.MeshBasicMaterial({ color: 0x2a2a28, transparent: true, opacity: 0.22, side: THREE.DoubleSide, depthWrite: false }));
    const torpedo = new THREE.Mesh(new THREE.CylinderGeometry(0.225, 0.225, 5.2, 10).rotateX(Math.PI / 2).translate(0, -0.95, -0.5), new THREE.MeshStandardMaterial({ color: 0x5a5d60, roughness: 0.5, metalness: 0.4 }));
    const tRelease = T(DEMO.plane.release);
    b.onPose = (t) => { torpedo.visible = t < tRelease; };
    b.add(prop, torpedo); root.add(b);
  }

  if (!app.plan) {
    const impacts = [
      { id: 'demo_bomb_1', t: T('07:57:07'), kind: 'bomb_water', pos: [745, 0, 395], targetId: null, surface: 'water', size: 1, ordnanceId: null, note: 'director demo' },
      { id: 'demo_torp_1', t: T('07:57:44'), kind: 'torpedo_hit', pos: [912, 0, 292], targetId: 'demo_battleship', surface: 'ship', size: 2.5, ordnanceId: null, note: 'director demo' },
    ];
    app.plan = { demo: true, flights: [], flightById: new Map(), parked: [], ordnance: [], impacts, fires: [], strafes: [], aa: [],
      impactsBetween: (t0, t1) => impacts.filter((i) => i.t >= t0 && i.t <= t1), firesActive: () => [] };
    for (const imp of impacts) root.add(new Splash(app, imp));
  }

  app.world.add(root);
  if (dir) dir.refresh();   // re-resolve cast / event references and re-validate now that the demo world exists
  return root;
}
