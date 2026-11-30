// Weapons rendering primitives: instanced ordnance models, tracer streaks + muzzle flashes, lit puffs (flak, dust, splashes).
// Each is one draw call.  The GPU animates streaks and puffs from their birth time, so the instance buffers are only
// rewritten when the set of live items changes (index.js decides when).
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { VERT_PARS, VERT_END, FRAG_PARS, FRAG_BEGIN, FRAG_END, FRAG_END_NOFOG, GLSL_LIGHTING } from '../../core/atmosphere.js';

// ---------------------------------------------------------------------------------------------------------------
// Ordnance models (model frame: nose -Z).  One merged geometry; a per-instance bit mask selects the shape.
// ---------------------------------------------------------------------------------------------------------------
export const SHAPE = { TORPEDO: 1, TORPEDO_FINS: 2, BOMB: 4, DRUM: 8, AP: 16, GP: 32 };   // r7: AP = Type 99 No. 80 Mk 5, GP = Type 98 No. 25 / Type 97 No. 6
export const ORD_COLORS = { torpedo: 0x2b2d30, warhead: 0x1b1c1e, steel: 0x6a6e72, wood: 0xb39a6c, bomb: 0x5f6468, drum: 0x3c4042, apShell: 0x4a4e50, apCap: 0x5b5d5c, tin: 0x6d7173, gp: 0x575c5e, band: 0x8a7a4a };

function tag(g, shape, color) {
  const n = g.getAttribute('position').count, c = new THREE.Color(color);
  const col = new Float32Array(n * 3), sh = new Float32Array(n);
  for (let i = 0; i < n; i++) { col[3 * i] = c.r; col[3 * i + 1] = c.g; col[3 * i + 2] = c.b; sh[i] = shape; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('aShape', new THREE.BufferAttribute(sh, 1));
  return g;
}
const lathe = (pts, seg) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg).rotateX(-Math.PI / 2);   // +Y of the profile -> nose (-Z)

/** r7: lathe from [radius, z] pairs in the final model frame (nose -Z first); same winding as `lathe` with rising profile y. */
const latheZ = (pts, seg) => lathe(pts.map((p) => [p[0], -p[1]]).reverse(), seg);
/** r7: a thin fin in the plane through the bomb axis at roll angle `a`; pts [[radius, z], ...] (unit bomb), t thickness. */
function finPlate(pts, t, a) {
  const shape = new THREE.Shape(pts.map((p) => new THREE.Vector2(p[0], p[1])));
  const g = new THREE.ExtrudeGeometry(shape, { depth: t, bevelEnabled: false, curveSegments: 1 });
  g.translate(0, 0, -t / 2);                 // shape x = radius, shape y = bomb z, extrusion = thickness
  const m = new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1);   // (x, y, z) -> (x, z, y): shape y onto the bomb axis
  g.applyMatrix4(m);
  g.rotateZ(a);
  return g.index ? g.toNonIndexed() : g;
}
/** r7: an open strut ring around the fins (outer radius r0, inner r1, from z0 to z1 along the unit bomb). */
function ringBand(r0, r1, z0, z1, seg) {
  const g = new THREE.CylinderGeometry(r0, r0, z1 - z0, seg, 1, true).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
  const h = new THREE.CylinderGeometry(r1, r1, z1 - z0, seg, 1, true).rotateX(Math.PI / 2).translate(0, 0, (z0 + z1) / 2);
  const ix = h.index.array; for (let i = 0; i < ix.length; i += 3) { const k = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = k; }   // inner face points inward
  const nm = h.getAttribute('normal'); for (let i = 0; i < nm.count; i++) nm.setXYZ(i, -nm.getX(i), -nm.getY(i), -nm.getZ(i));
  return mergeGeometries([g.toNonIndexed(), h.toNonIndexed()], false);
}

function ordnanceGeometry() {
  const parts = [];
  // Type 91 Mod 2: 5.47 m x 0.45 m.  Dark body, darker warhead, steel tail cone with cruciform fins.
  parts.push(tag(lathe([[0, -2.735], [0.05, -2.66], [0.1, -2.25], [0.225, -1.35], [0.225, 1.55]], 12), SHAPE.TORPEDO, ORD_COLORS.torpedo));
  parts.push(tag(lathe([[0.225, 1.55], [0.225, 2.2], [0.2, 2.48], [0.13, 2.67], [0, 2.735]], 12), SHAPE.TORPEDO, ORD_COLORS.warhead));
  parts.push(tag(new THREE.BoxGeometry(0.62, 0.014, 0.5).translate(0, 0, 2.2), SHAPE.TORPEDO, ORD_COLORS.steel));
  parts.push(tag(new THREE.BoxGeometry(0.014, 0.62, 0.5).translate(0, 0, 2.2), SHAPE.TORPEDO, ORD_COLORS.steel));
  // the wooden aerial tail (box fins) that breaks off at water entry
  parts.push(tag(new THREE.BoxGeometry(1.26, 0.022, 0.62).translate(0, 0, 2.5), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  parts.push(tag(new THREE.BoxGeometry(0.022, 1.26, 0.62).translate(0, 0, 2.5), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  parts.push(tag(new THREE.BoxGeometry(0.34, 0.02, 0.3).translate(0.36, 0.02, -0.2), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));   // roll stabiliser flippers
  parts.push(tag(new THREE.BoxGeometry(0.34, 0.02, 0.3).translate(-0.36, 0.02, -0.2), SHAPE.TORPEDO_FINS, ORD_COLORS.wood));
  // unit bomb (length 1, diameter 1; scaled per kind): ogive nose, body, tail cone, four fins
  parts.push(tag(lathe([[0, -0.5], [0.1, -0.47], [0.3, -0.2], [0.5, -0.02], [0.5, 0.2], [0.42, 0.34], [0.26, 0.45], [0, 0.5]], 10), SHAPE.BOMB, ORD_COLORS.bomb));
  parts.push(tag(new THREE.BoxGeometry(1.0, 0.03, 0.26).translate(0, 0, 0.36), SHAPE.BOMB, ORD_COLORS.bomb));
  parts.push(tag(new THREE.BoxGeometry(0.03, 1.0, 0.26).translate(0, 0, 0.36), SHAPE.BOMB, ORD_COLORS.bomb));
  // r7 (g3-13): the two Japanese bombs of the raid, unit length / unit diameter like the generic bomb (scaled per kind).
  // Type 99 No. 80 Mk 5 AP (converted 40 / 41 cm shell): blunt capped ogive, long parallel shell body, boat-tailed base, a
  // separate sheet-metal tail cone with four plain fins.
  parts.push(tag(latheZ([[0, -0.5], [0.13, -0.497], [0.27, -0.475], [0.4, -0.43], [0.48, -0.37], [0.5, -0.31]], 14), SHAPE.AP, ORD_COLORS.apCap));
  parts.push(tag(latheZ([[0.5, -0.31], [0.5, 0.12], [0.47, 0.17], [0.4, 0.2], [0.36, 0.2]], 14), SHAPE.AP, ORD_COLORS.apShell));
  parts.push(tag(latheZ([[0.36, 0.2], [0.3, 0.3], [0.2, 0.42], [0.12, 0.5], [0, 0.5]], 10), SHAPE.AP, ORD_COLORS.tin));
  for (let i = 0; i < 4; i++) parts.push(tag(finPlate([[0.18, 0.25], [0.62, 0.36], [0.62, 0.5], [0.1, 0.5]], 0.018, (i * Math.PI) / 2 + Math.PI / 4), SHAPE.AP, ORD_COLORS.tin));
  // Type 98 No. 25 land bomb (and the small Type 97 No. 6): pointed ogive, short body, long tapering tail cone, four fins
  // braced by a cylindrical strut ring; a pale band behind the nose
  parts.push(tag(latheZ([[0, -0.5], [0.12, -0.47], [0.3, -0.37], [0.44, -0.25], [0.5, -0.14]], 14), SHAPE.GP, ORD_COLORS.gp));
  parts.push(tag(latheZ([[0.5, -0.14], [0.5, -0.1]], 14), SHAPE.GP, ORD_COLORS.band));
  parts.push(tag(latheZ([[0.5, -0.1], [0.5, 0.06], [0.44, 0.18], [0.3, 0.32], [0.17, 0.45], [0.13, 0.5], [0, 0.5]], 14), SHAPE.GP, ORD_COLORS.gp));
  for (let i = 0; i < 4; i++) parts.push(tag(finPlate([[0.22, 0.26], [0.7, 0.32], [0.7, 0.5], [0.13, 0.5]], 0.02, (i * Math.PI) / 2 + Math.PI / 4), SHAPE.GP, ORD_COLORS.gp));
  parts.push(tag(ringBand(0.7, 0.66, 0.37, 0.47, 16), SHAPE.GP, ORD_COLORS.gp));
  // depth charge ("ash can"): unit drum, axis along X
  parts.push(tag(new THREE.CylinderGeometry(0.5, 0.5, 1, 12).rotateZ(Math.PI / 2), SHAPE.DRUM, ORD_COLORS.drum));
  return mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false);   // r7: non-indexed (the fins are extrusions)
}

/** r5: day-time thinning of the far tracer field and the near-camera exclusion (Streaks.fill). */
export const STREAK_THIN = { near: 250, far: 1200, keepFar: 0.08, clearM: 50, keepNear: 0.5, groundY: 45, boostIn: 150, boostOut: 520, keepOff: 0.35, keepCross: 0.12, offMargin: 0.12, clearOff: 160 };
// r6b: by day a round from a ship or shore gun whose muzzle lies outside the picture (with an offMargin share of the frame around
// it) is kept with probability keepOff when it burns out inside the picture (aimed into it: logic.aaChunk aims at plan.aaAim's
// aircraft) and keepCross when it only crosses the frame - the parallel 'rain' with no gun and no aircraft (g5-04, g3-19); either
// is dropped if its path passes within clearOff m of the camera. Rounds from a gun in view keep the r6 rules. Needs
// Streaks.view (set by the weapons system from the camera before each fill; `ym` = the share of the frame height the director's
// letterbox leaves visible); without it nothing changes.
// r6: by day the near field is thinned too (keepNear) and the rounds kept within boostOut m of the camera are drawn brighter and
// longer (boost ramps from 1 at boostIn to 0 at boostOut): fewer, readable streams near the lens instead of a rain of dashes;
// the far field falls to keepFar from `near` to `far`; any round whose path passes within clearM of the camera is dropped.
export class OrdnanceMesh {
  constructor(app, capacity = 256) {
    this.cap = capacity;
    const geo = ordnanceGeometry();
    this.aMask = new THREE.InstancedBufferAttribute(new Float32Array(capacity), 1).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('iMask', this.aMask);
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.35 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aShape;\nattribute float iMask;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nif (mod(floor(iMask / aShape + 0.001), 2.0) < 0.5) transformed = vec3(0.0);');
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, capacity);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.name = 'weapons-ordnance';
    this.n = 0;
    this._m = new THREE.Matrix4(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.triangles = (geo.index ? geo.index.count : geo.getAttribute('position').count) / 3;
  }
  begin(anchor) { this.n = 0; this.mesh.position.copy(anchor); }
  /** p global, q orientation, mask SHAPE bits, sx/sy/sz scale */
  add(p, q, mask, sx = 1, sy = 1, sz = 1) {
    if (this.n >= this.cap) return;
    const i = this.n++;
    this._p.copy(p).sub(this.mesh.position);
    this._m.compose(this._p, q, this._s.set(sx, sy, sz));
    this._m.toArray(this.mesh.instanceMatrix.array, i * 16);
    this.aMask.array[i] = mask;
  }
  end() {
    const n = this.n, m = this.mesh;
    m.count = n; m.visible = n > 0;
    if (n) { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; this.aMask.clearUpdateRanges(); this.aMask.addUpdateRange(0, n); this.aMask.needsUpdate = true; }
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Instanced quads helper
// ---------------------------------------------------------------------------------------------------------------
function instancedQuad(names, capacity) {
  const quad = new THREE.PlaneGeometry(2, 2);
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', quad.getAttribute('position'));
  g.setIndex(quad.index);
  const attrs = names.map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
  g.instanceCount = 0;
  return { g, attrs };
}
function upload(g, attrs, n) {
  g.instanceCount = n;
  if (n) for (const a of attrs) { a.clearUpdateRanges(); a.addUpdateRange(0, n * 4); a.needsUpdate = true; }
}

// ---------------------------------------------------------------------------------------------------------------
// Tracer streaks and muzzle flashes (additive, HDR, no fog)
// ---------------------------------------------------------------------------------------------------------------
/** HDR colours by logic.COLOR index: US .50/.30 red, US 1.1-inch, Japanese, muzzle flash, shell. */
export const STREAK_COLORS = [[5.2, 0.55, 0.12], [5.6, 1.5, 0.3], [4.6, 2.3, 0.4], [7.0, 4.4, 1.5], [2.4, 2.0, 1.5]];
/** Tracer look.  dayGain: brightness in full daylight relative to night (a tracer is a faint spark against a bright sky);
 *  core: share of white-hot core at the head; cover: how much of the background the streak hides (0 = purely additive light). */
export const STREAK_TUNING = { dayGain: 0.7, nightGain: 1.6, core: 0.55, cover: 0.12, minPx: 1.2 };   // fs3: dayGain 0.5 -> 0.7, minPx 0.75 -> 1.2 (ship .50 streams were invisible at 110-300 m in daylight)

/** r7b: look of the heavy-gun muzzle smoke (logic.GUN_SMOKE).  alpha: peak opacity; minPx: radius in pixels over which a far puff
 *  fades in (below minPx[0] it is not drawn); maxFrame: share of the frame height (diameter) over which a huge near puff fades
 *  out; near: view depth in puff radii over which a puff at the lens fades in. */
export const GUN_SMOKE_LOOK = { alpha: 1.05, minPx: [2.5, 9], maxFrame: [0.42, 0.85], near: [1.2, 3.5] };

export class Streaks {
  constructor(app, capacity = 2048) {
    this.cap = capacity;
    const { g, attrs } = instancedQuad(['iA', 'iB', 'iC'], capacity);
    this.geo = g; this.attrs = attrs;
    this.uniforms = app.makeUniforms({
      uNow: { value: 0 }, uPix: { value: 0.001 }, uShutter: { value: 0.03 },
      uCol: { value: STREAK_COLORS.map((c) => new THREE.Vector3(c[0], c[1], c[2])) },
      uLook: { value: new THREE.Vector4(STREAK_TUNING.dayGain, STREAK_TUNING.nightGain, STREAK_TUNING.core, STREAK_TUNING.cover) },
      uMinPx: { value: STREAK_TUNING.minPx },
    });
    const mat = new THREE.ShaderMaterial({
      // r7b: fog on (USE_FOG + vFogViewPos) for the gun-smoke branch only; tracers and flashes still end with FRAG_END_NOFOG
      fog: true, transparent: true, depthWrite: false, premultipliedAlpha: true, side: THREE.DoubleSide, uniforms: this.uniforms,
      defines: { GUN_SMOKE_ALPHA: GUN_SMOKE_LOOK.alpha.toFixed(3), GUN_SMOKE_PX: `vec4(${GUN_SMOKE_LOOK.minPx.map((v) => v.toFixed(4)).join(', ')}, ${GUN_SMOKE_LOOK.maxFrame.map((v) => v.toFixed(4)).join(', ')})`,
        GUN_SMOKE_NEAR: `vec2(${GUN_SMOKE_LOOK.near.map((v) => v.toFixed(3)).join(', ')})` },   // premultiplied: the core covers the sky, so a tracer keeps its colour in daylight
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iA;   // muzzle xyz (relative to the mesh), fire time - base
        attribute vec4 iB;   // velocity (m/s; zero = flash), life (s)
        attribute vec4 iC;   // drag k, colour index, width (m), flash size (m)
        uniform float uNow, uPix, uShutter, uDayFactor, uMinPx; uniform vec2 uResolution;
        uniform vec3 uWind;
        uniform vec3 uCol[5];
        uniform vec4 uLook;
        varying vec2 vUv; varying vec3 vCol; varying float vFlash;
        void main() {
          float age = uNow - iA.w;
          vUv = position.xy;
          vec3 col = uCol[int(min(iC.y, 4.0) + 0.5)];
          float sp = length(iB.xyz);
          vec4 mvPosition;
          if (age < 0.0 || age > iB.w) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); vCol = vec3(0.0); vFlash = 0.0; return; }
          if (sp > 1.0) {
            vec3 d = iB.xyz / sp;
            float k = iC.x;
            float s = k > 0.0 ? log(1.0 + k * sp * age) / k : sp * age;
            float vNow = sp / (1.0 + k * sp * age);
            vec3 vel = d * vNow + vec3(0.0, -9.81 * age, 0.0);
            vec3 dir = normalize(vel);
            float bst = max(iC.w - 1.0, 0.0);                     // r6: day boost of a near round (fill): longer, brighter
            float len = min(s, vNow * uShutter * (1.0 + 0.6 * bst));
            vec3 head = iA.xyz + d * s + vec3(0.0, -4.905 * age * age, 0.0);
            vec3 hw = (modelMatrix * vec4(head, 1.0)).xyz;
            vec3 toCam = cameraPosition - hw;
            float dist = length(toCam);
            vec3 side = normalize(cross(dir, toCam));
            float wMin = dist * uPix * uMinPx;
            float w = max(iC.z * 1.6, wMin);                       // the glowing envelope is wider than the bullet
            vec3 p = hw - dir * len * (0.5 - 0.5 * position.y) + side * position.x * w;
            mvPosition = viewMatrix * vec4(p, 1.0);
            // a tracer burns bright, then dims toward burn-out; widened sub-pixel streaks keep their energy
            float burn = smoothstep(0.0, 0.04, age) * (1.0 - smoothstep(iB.w * 0.75, iB.w, age));
            vCol = col * burn * min(1.0, iC.z / w * 4.0) * mix(uLook.y, uLook.x, uDayFactor) * (1.0 + 0.8 * bst);
            vFlash = -min(1.0, iC.z * 1.6 / w);                    // <= 0: tracer; magnitude = how well the streak is resolved (the white core needs pixels)
          } else if (iC.y > 4.5) {
            // r7 (g4-12): heavy-gun muzzle smoke - swells fast, rises a little, drifts with the wind and thins out
            float u = age / iB.w;
            vec3 c = iA.xyz + uWind * (age * 0.8) + vec3(0.0, 1.6 * age, 0.0);
            mvPosition = modelViewMatrix * vec4(c, 1.0);
            float rad = iC.w * (0.3 + 0.7 * (1.0 - exp(-age / 0.35))) * (1.0 + 0.12 * age);
            // r7b: fades by picture size - a puff a few pixels across (a gun 1-2 km away) is dropped (it read as a bright white dot
            // over the dark plume), and a puff close in front of the camera or filling much of the frame thins out (it laid a
            // pale veil over fb_miller_gun's background)
            float zv = max(-mvPosition.z, 0.1), radPx = rad / (zv * uPix);
            float near = smoothstep(GUN_SMOKE_NEAR.x * rad, GUN_SMOKE_NEAR.y * rad, zv) * (1.0 - smoothstep(GUN_SMOKE_PX.z, GUN_SMOKE_PX.w, 2.0 * radPx / max(uResolution.y, 1.0)));
            float vis = smoothstep(GUN_SMOKE_PX.x, GUN_SMOKE_PX.y, radPx) * near;
            mvPosition.xy += position.xy * rad;
            vCol = vec3(u, fract(iA.w * 17.31 + iA.x * 0.13), vis);
            vFlash = 2.0;
            if (vis <= 0.002) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          } else {
            mvPosition = modelViewMatrix * vec4(iA.xyz, 1.0);
            float f = 1.0 - age / iB.w;
            mvPosition.xy += position.xy * iC.w * (0.6 + 0.4 * f);
            vCol = col * f * f;
            vFlash = 1.0;
          }
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
        uniform vec4 uLook;
        varying vec2 vUv; varying vec3 vCol; varying float vFlash;
        float sh21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float svn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(sh21(i), sh21(i + vec2(1.0, 0.0)), f.x), mix(sh21(i + vec2(0.0, 1.0)), sh21(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main() {
          ${FRAG_BEGIN}
          float a; vec3 c = vCol; float cover = 0.0;
          if (vFlash > 1.5) {
            // r7: gun smoke (alpha blended through the premultiplied output): a lumpy brown-grey puff lit by sun and sky
            float u = vCol.x, sd = vCol.y * 40.0, r = length(vUv);
            float n = svn(vUv * 2.4 + sd) * 0.6 + svn(vUv * 5.3 - sd) * 0.4;
            float edge = 1.0 - smoothstep(0.35 + 0.25 * u, 1.0, r + (n - 0.5) * 0.55);
            a = min(1.0, edge * (1.0 - smoothstep(0.25, 1.0, u)) * smoothstep(0.0, 0.008, u) * (0.5 + 0.45 * n) * GUN_SMOKE_ALPHA) * vCol.z;
            if (a < 0.004) discard;
            vec3 nV = normalize(vec3(vUv + (n - 0.5) * 0.6, sqrt(max(0.05, 1.0 - r * r))));
            vec3 nW = normalize(nV * mat3(viewMatrix));
            vec3 alb = mix(vec3(0.22, 0.20, 0.18), vec3(0.34, 0.33, 0.315), smoothstep(0.0, 0.6, u));   // r7b: 0.24/0.42 -> darker brown-grey
            c = alb * phIrradianceWrap(nW, 0.5);
            #ifdef USE_FOG
              { vec4 phF = phFog(vFogViewPos); c = mix(c, phF.rgb, phF.a); }   // r7b: the smoke is fogged like the plume behind it
            #endif
            gl_FragColor = vec4(c * a, a);
            ${FRAG_END_NOFOG}
            return;
          }
          if (vFlash > 0.5) { float r2 = dot(vUv, vUv); a = exp(-r2 * 6.0) * (1.0 - smoothstep(0.6, 1.0, r2)); }
          else {
            // a burning tracer on film: a short bright head with a white-hot core, and an exposure trail that fades to nothing behind it
            float x = 1.0 - abs(vUv.x), y = vUv.y * 0.5 + 0.5;       // y: 0 tail .. 1 head
            float along = pow(y, 2.2) * (1.0 - smoothstep(0.93, 1.0, y));
            a = x * x * along;
            float core = pow(x, 6.0) * pow(y, 5.0) * uLook.z * (-vFlash);
            c = vCol + vec3(max(vCol.r, max(vCol.g, vCol.b))) * core * vec3(1.0, 0.85, 0.6);
            cover = uLook.w * a;
          }
          gl_FragColor = vec4(c * a, cover);                         // additive light (alpha only hides a little of the background)
          ${FRAG_END_NOFOG}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 910; this.mesh.visible = false; this.mesh.name = 'weapons-tracers';
    this.n = 0;
  }
  /** chunks: arrays of 12-number records (logic.REC); base: sim time the stored fire times are relative to. */
  fill(chunks, base, anchor, cam = null) {
    const [A, B, C] = this.attrs.map((a) => a.array);
    let n = 0;
    this.mesh.position.copy(anchor);
    // fs3: the buffer holds the rounds that burn during this second [base, base + 1): rounds that burnt out before it are
    // skipped, and when there are more than the buffer holds (with battle3's 160 machine-gun sites a busy second has several
    // thousand) the NEAREST to the camera win.  Before, the chunks were copied oldest first (c - 4 .. c + 1) until the buffer
    // was full, so it filled with 4 s old dead rounds and future ones, and no live tracer was drawn at all.
    const m = chunks.length;
    let nc = 0;
    for (let k = 0; k < m; k++) { const ch = chunks[k]; for (let i = 0; i + 11 < ch.length; i += 12) if (ch[i + 3] + ch[i + 7] >= base && ch[i + 3] < base + 1.0001) nc++; }
    if (!this._ck || this._ck.length < nc) { const N = Math.ceil(nc * 1.5) + 64; this._ck = new Float64Array(N); this._cr = new Uint32Array(N); this._ci = new Uint32Array(N); }
    const KD = this._ck, KR = this._cr, KI = this._ci;
    let j = 0;
    const cx = cam ? cam.x : anchor.x, cy = cam ? cam.y : anchor.y, cz = cam ? cam.z : anchor.z;
    // r5: by day the far field is thinned (a uniform rain of identical dashes over the whole harbour read as synthetic): a round
    // from a gun beyond STREAK_THIN.near is kept with a probability falling to keepFar at STREAK_THIN.far (hashed on the round, so
    // the same rounds are kept on every frame and after a seek); and a round from a distant gun whose path passes within
    // clearM of the camera is dropped (it crossed the space between a close camera and its subject as a huge streak)
    const TH = STREAK_THIN, day = Math.min(1, Math.max(0, this.day != null ? this.day : 1)), cam2 = TH.clearM * TH.clearM;
    const V = this.view, M = V ? V.m.elements : null, mg = 1 + TH.offMargin, camOff2 = TH.clearOff * TH.clearOff;
    // clip-space test of a global point against the (widened) picture
    const inView = (x, y, z) => {
      x -= V.ox; y -= V.oy; z -= V.oz;
      const w = M[3] * x + M[7] * y + M[11] * z + M[15]; if (w <= 0) return false;
      const cx2 = M[0] * x + M[4] * y + M[8] * z + M[12], cy2 = M[1] * x + M[5] * y + M[9] * z + M[13];
      return Math.abs(cx2) <= w * mg && Math.abs(cy2) <= w * mg * (V.ym || 1);
    };
    for (let k = 0; k < m; k++) {
      const ch = chunks[k];
      for (let i = 0; i + 11 < ch.length; i += 12) {
        if (ch[i + 3] + ch[i + 7] < base || ch[i + 3] >= base + 1.0001) continue;
        const dx = ch[i] - cx, dy = ch[i + 1] - cy, dz = ch[i + 2] - cz;
        const vx = ch[i + 4], vy = ch[i + 5], vz = ch[i + 6], vv = vx * vx + vy * vy + vz * vz;
        if (cam && day > 0 && vv > 1) {
          const d0 = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const u = d0 > TH.near ? Math.min(1, (d0 - TH.near) / (TH.far - TH.near)) : 0;
          // the near thinning is for the guns of ships and shore (muzzle low, not firing downward); aircraft guns keep every round
          const ground = ch[i + 1] < TH.groundY && vy > -0.02 * Math.sqrt(vv);
          let keep = d0 > TH.near ? 1 - day * (1 - TH.keepFar) * u : ground ? 1 - day * (1 - TH.keepNear) : 1;
          let off = false;
          if (M && ground && !inView(ch[i], ch[i + 1], ch[i + 2])) {
            // r6b: the burn-out point (drag-slowed flight along the launch direction, plus the drop)
            const sp = Math.sqrt(vv), L = ch[i + 7], k = ch[i + 8], sd = (k > 0 ? Math.log(1 + k * sp * L) / k : sp * L) / sp;
            off = true;
            keep *= 1 - day * (1 - (inView(ch[i] + vx * sd, ch[i + 1] + vy * sd - 4.905 * L * L, ch[i + 2] + vz * sd) ? TH.keepOff : TH.keepCross));
          }
          const hsh = Math.sin(ch[i + 3] * 1731.13 + ch[i] * 0.371 + ch[i + 2] * 0.913) * 43758.5453;
          if (hsh - Math.floor(hsh) > keep) continue;
          // closest approach of the round's flight to the camera (straight line over its life)
          const tc = Math.min(ch[i + 7], Math.max(0, -(dx * vx + dy * vy + dz * vz) / vv)); const qx = dx + vx * tc, qy = dy + vy * tc, qz = dz + vz * tc; if (qx * qx + qy * qy + qz * qz < (off ? camOff2 : cam2)) continue;
        }
        KD[j] = dx * dx + dy * dy + dz * dz; KR[j] = k; KI[j] = i; j++;
      }
    }
    let order = null;
    if (j > this.cap) {
      if (!this._co || this._co.length < j) this._co = new Uint32Array(Math.ceil(j * 1.5));
      order = this._co.subarray(0, j);
      for (let q = 0; q < j; q++) order[q] = q;
      order.sort((x, y) => KD[x] - KD[y]);
    }
    const cnt = Math.min(j, this.cap);
    this.dropped = j - cnt;
    for (let q = 0; q < cnt; q++) {
      const r = order ? order[q] : q, ch = chunks[KR[r]], i = KI[r];
      const o = n * 4; n++;
      A[o] = ch[i] - anchor.x; A[o + 1] = ch[i + 1] - anchor.y; A[o + 2] = ch[i + 2] - anchor.z; A[o + 3] = ch[i + 3] - base;
      B[o] = ch[i + 4]; B[o + 1] = ch[i + 5]; B[o + 2] = ch[i + 6]; B[o + 3] = ch[i + 7];
      C[o] = ch[i + 8]; C[o + 1] = ch[i + 9]; C[o + 2] = ch[i + 10]; C[o + 3] = ch[i + 11];
      if (cam && day > 0 && ch[i + 4] * ch[i + 4] + ch[i + 5] * ch[i + 5] + ch[i + 6] * ch[i + 6] > 1) {   // r6: near-round boost (iC.w = 1 + boost)
        const d0 = Math.sqrt(KD[r]); C[o + 3] = 1 + day * Math.min(1, Math.max(0, (TH.boostOut - d0) / (TH.boostOut - TH.boostIn)));
      }
    }
    this.n = n; this.base = base;
    upload(this.geo, this.attrs, n);
    this.mesh.visible = n > 0;
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}

// ---------------------------------------------------------------------------------------------------------------
// Puffs: flak bursts, dust spurts, small splashes, torpedo entry splashes (alpha blended, lit, fogged)
// ---------------------------------------------------------------------------------------------------------------
export const PUFF = { FLAK: 0, DUST: 1, SPLASH: 2, ENTRY: 3 };
export const PUFF_TUNING = {
  flakAlbedo: [0.030, 0.027, 0.025], flakAged: [0.105, 0.098, 0.092], dust: [0.42, 0.36, 0.27], water: [0.82, 0.86, 0.88],
  flakLife: 55, flakGrow: 1.1, flakDrift: 0.9, flashGain: 22,
};

export class Puffs {
  constructor(app, capacity = 4096) {
    this.cap = capacity;
    const { g, attrs } = instancedQuad(['iA', 'iB'], capacity);
    this.geo = g; this.attrs = attrs;
    const T = PUFF_TUNING;
    this.uniforms = app.makeUniforms({
      uNow: { value: 0 },
      uFlakA: { value: new THREE.Vector3(...T.flakAlbedo) }, uFlakB: { value: new THREE.Vector3(...T.flakAged) },
      uDust: { value: new THREE.Vector3(...T.dust) }, uWater: { value: new THREE.Vector3(...T.water) },
      uFlak: { value: new THREE.Vector4(T.flakLife, T.flakGrow, T.flakDrift, T.flashGain) },
    });
    const mat = new THREE.ShaderMaterial({
      fog: true, transparent: true, depthWrite: false, uniforms: this.uniforms,
      vertexShader: /* glsl */`${VERT_PARS}
        attribute vec4 iA;   // xyz (relative to the mesh), birth time - base
        attribute vec4 iB;   // size (m), kind, seed, lobe index (flak: 0 = core, 1.. = lobes of the same burst)
        uniform float uNow; uniform vec3 uWind; uniform vec4 uFlak;
        varying vec2 vUv; varying vec4 vS;   // age, kind, seed, alpha
        varying float vLobe;
        void main() {
          float age = uNow - iA.w, kind = iB.y, size = iB.x;
          vUv = position.xy; vLobe = iB.w;
          vec3 c = iA.xyz; vec2 r = vec2(size); float alpha = 1.0, life = 1.0; vec2 pivot = vec2(0.0);
          if (kind < 0.5) {            // flak burst: a core and a few lobes thrown out by the bursting charge, swelling in about 3 s,
            life = uFlak.x;            // then drifting, shearing and thinning into a grey smudge
            float g = 1.0 - exp(-age / uFlak.y);
            float rad = size * 0.5 * (0.14 + 0.86 * g) * (1.0 + 0.010 * age);
            float lobe = iB.w;
            if (lobe > 0.5) {
              vec3 h = fract(sin(vec3(iB.z * 91.7 + lobe * 12.9898, iB.z * 47.3 + lobe * 78.233, iB.z * 13.1 + lobe * 37.719)) * 43758.5453);
              vec3 dir = normalize(h * 2.0 - 1.0);
              c += dir * rad * (0.75 + 0.5 * h.x) * (1.0 + 0.02 * age);
              rad *= 0.55 + 0.3 * h.y;
              c.xz += uWind.xz * age * 0.12 * (h.z - 0.5);       // lobes shear apart a little as the burst ages
            }
            r = vec2(rad) * vec2(1.0 + 0.010 * age, 1.0);
            c += uWind * (age * uFlak.z) + vec3(0.0, 3.0 * (1.0 - exp(-age / 4.0)), 0.0);
            alpha = smoothstep(0.0, 0.06, age) * mix(0.96, 0.0, pow(smoothstep(6.0, life, age), 0.8));
          } else if (kind < 1.5) {     // dust spurt
            life = 2.4; float u = age / life;
            r = vec2(size * (0.22 + 0.78 * sqrt(u))) * vec2(0.95, 1.3);
            c.y += size * (0.25 + 1.2 * sqrt(u)); c += uWind * age * 0.6;
            alpha = 0.78 * smoothstep(0.0, 0.04, age) * (1.0 - u) * (1.0 - u * 0.5);
          } else if (kind < 2.5) {     // bullet splash: a thin column that rises and falls back
            life = 1.0; float u = age / life, h = sin(3.1416 * sqrt(u));
            r = vec2(size * 0.32 * (0.6 + 0.6 * u), size * 1.3 * max(h, 0.05)); pivot = vec2(0.0, 1.0);
            alpha = 0.8 * (1.0 - u * u);
          } else {                     // torpedo entry splash
            life = 2.6; float u = age / life, h = sin(3.1416 * pow(u, 0.6));
            r = vec2(size * (0.45 + 0.9 * u), size * 0.85 * max(h, 0.04)); pivot = vec2(0.0, 1.0);
            alpha = 0.85 * (1.0 - u * u);
          }
          vS = vec4(age, kind, iB.z, alpha);
          if (age < 0.0 || age > life) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
          vec4 mvPosition = modelViewMatrix * vec4(c, 1.0);
          mvPosition.xy += (position.xy + pivot) * r;
          gl_Position = projectionMatrix * mvPosition;
          ${VERT_END}
        }`,
      fragmentShader: /* glsl */`${FRAG_PARS} ${GLSL_LIGHTING}
        uniform vec3 uFlakA, uFlakB, uDust, uWater; uniform vec4 uFlak;
        varying vec2 vUv; varying vec4 vS;
        varying float vLobe;
        float h21(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
        float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }
        void main() {
          ${FRAG_BEGIN}
          float age = vS.x, kind = vS.y, seed = vS.z;
          vec2 p = vUv; float r = length(p);
          float n = vn(p * 2.6 + seed * 37.0) * 0.6 + vn(p * 5.7 - seed * 11.0) * 0.4;
          vec3 nV = normalize(vec3(p + (n - 0.5) * 0.5, sqrt(max(0.02, 1.0 - r * r))));
          vec3 nW = normalize(nV * mat3(viewMatrix));
          vec3 col; float a;
          if (kind < 0.5) {
            float ang = atan(p.y, p.x), ls = seed * 40.0 + vLobe * 2.4;
            float lobes = 0.84 + 0.085 * sin(ang * 3.0 + ls) + 0.06 * sin(ang * 5.0 + ls * 2.3);
            float soft = 0.26 + 0.34 * smoothstep(1.0, 30.0, age);
            float n3 = vn(p * 9.0 + seed * 53.0 + vLobe * 7.0);
            float rr = r / lobes + (n - 0.5) * 0.34 + (n3 - 0.5) * 0.10;
            float edge = 1.0 - smoothstep(1.0 - soft * 1.6, 1.0, rr);
            float thin = smoothstep(9.0, uFlak.x, age);
            a = vS.w * edge * mix(1.0, smoothstep(0.15, 0.85, n) * 0.8 + 0.1, thin);
            // volume: a lumpy sphere lit by the sun on one side, by the sky on the other, darker in the creases between the lumps
            vec3 nL = normalize(vec3(p + (vec2(n, n3) - 0.5) * 0.9, sqrt(max(0.03, 1.0 - r * r))));
            vec3 nWl = normalize(nL * mat3(viewMatrix));
            float crease = 0.6 + 0.4 * smoothstep(0.25, 0.7, n * 0.6 + n3 * 0.4);
            vec3 amb = phAmbient(nWl);
            col = mix(uFlakA, uFlakB, smoothstep(2.0, 40.0, age)) * ((phIrradianceWrap(nWl, 0.3) - amb) * crease + amb * (0.7 + 0.3 * crease));
            float core = step(vLobe, 0.5);
            col += vec3(1.0, 0.62, 0.25) * uFlak.w * exp(-age / 0.045) * exp(-r * r * 3.0) * core;   // the flash
            col += vec3(0.9, 0.35, 0.08) * 1.5 * exp(-age / 0.25) * (1.0 - r) * core;                // hot core for a moment
          } else if (kind < 1.5) {
            a = vS.w * (1.0 - smoothstep(0.1 + 0.35 * n, 0.95, length(p * vec2(1.0, 0.85) + vec2(0.0, 0.15)))) * (0.5 + 0.5 * n);
            col = uDust * phIrradianceWrap(nW, 0.8);
          } else {
            // a ragged plume: wide at the base, narrowing and breaking up toward the top
            float hgt = p.y * 0.5 + 0.5;
            float wid = mix(0.9, 0.3, hgt) * (0.7 + 0.6 * n);
            float n2 = vn(vec2(p.x * 3.1 + seed * 5.0, p.y * 1.3 - age * 1.5));
            float body = (1.0 - smoothstep(0.15, 1.0, abs(p.x) / wid)) * (1.0 - smoothstep(0.25, 0.95, hgt + 0.5 * (n2 - 0.5))) * smoothstep(0.0, 0.06, hgt);
            a = vS.w * body * (0.4 + 0.6 * n2);
            col = uWater * phIrradianceWrap(nW, 0.9);
          }
          if (a < 0.004) discard;
          gl_FragColor = vec4(col, a);
          ${FRAG_END}
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 890; this.mesh.visible = false; this.mesh.name = 'weapons-puffs';
    this.n = 0;
  }
  /** items: [{ x, y, z, t, kind, size, seed }] already sorted back to front; base: sim time the births are relative to. */
  fill(items, base, anchor) {
    const [A, B] = this.attrs.map((a) => a.array);
    const n = Math.min(items.length, this.cap);
    this.mesh.position.copy(anchor);
    for (let i = 0; i < n; i++) {
      const it = items[i], o = i * 4;
      A[o] = it.x - anchor.x; A[o + 1] = it.y - anchor.y; A[o + 2] = it.z - anchor.z; A[o + 3] = it.t - base;
      B[o] = it.size; B[o + 1] = it.kind || 0; B[o + 2] = it.seed || 0; B[o + 3] = it.lobe || 0;
    }
    this.n = n; this.base = base;
    upload(this.geo, this.attrs, n);
    this.mesh.visible = n > 0;
  }
  dispose() { this.mesh.parent?.remove(this.mesh); this.geo.dispose(); this.mesh.material.dispose(); }
}
