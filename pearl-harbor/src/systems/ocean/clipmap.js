// Camera-following geometry clipmap for the sea surface: one indexed BufferGeometry, one draw call.
//
//  * LEVELS nested square rings; level l is a (2H+1)^2 lattice with cell c0 * 2^l, snapped to multiples of
//    2 cells in GLOBAL space (vertices never swim), with a hole where the finer level sits.
//  * Vertices in the outer part of a level morph onto the next coarser lattice (CDLOD), so level borders
//    are crack-free and nothing pops when a level re-snaps.  The inner border of a ring is welded to the
//    finer level's footprint in the vertex shader (see OCEAN_VERT), whatever their relative snap.
//  * The clipmap is centred on a FOCUS point (under the camera for wide lenses, pushed toward the subject
//    for long lenses) and the whole structure is rescaled by powers of two with distance / altitude, with
//    a continuous morph of level 0 before each rescale.
//  * A flat skirt of square rings continues to the far plane (waves are faded out before the last level ends).
//
// Vertex attribute `position` = (i, level, j): lattice indices, NOT metres.  Skirt vertices use
// level = LEVELS + ring and (i, j) on the perimeter of the last level.
import * as THREE from 'three';
import { LOD } from './config.js';

export function buildClipmapGeometry(H, levels, skirtRings) {
  const pos = [];
  const idx = [];
  const hole = H / 2 - 1;      // smallest possible hole half-size (cells): ring vertices exist for max(|i|,|j|) >= hole
  for (let l = 0; l < levels; l++) {
    const base = pos.length / 3;
    const map = new Int32Array((2 * H + 1) * (2 * H + 1)).fill(-1);
    let count = 0;
    for (let j = -H; j <= H; j++) {
      for (let i = -H; i <= H; i++) {
        if (l > 0 && Math.max(Math.abs(i), Math.abs(j)) < hole) continue;
        map[(j + H) * (2 * H + 1) + (i + H)] = base + count++;
        pos.push(i, l, j);
      }
    }
    const v = (i, j) => map[(j + H) * (2 * H + 1) + (i + H)];
    for (let j = -H; j < H; j++) {
      for (let i = -H; i < H; i++) {
        if (l > 0 && i >= -hole && i + 1 <= hole && j >= -hole && j + 1 <= hole) continue;
        const a = v(i, j), b = v(i + 1, j), c = v(i, j + 1), d = v(i + 1, j + 1);
        // diagonal points at the centre of the level, so the hole-welding in the shader collapses cells cleanly
        if ((i + 0.5) * (j + 0.5) > 0) idx.push(a, c, d, a, d, b);
        else idx.push(a, c, b, b, c, d);
      }
    }
  }
  // ---- skirt ---------------------------------------------------------------------------------------
  const per = [];
  for (let i = -H; i < H; i += 2) per.push([i, -H]);
  for (let j = -H; j < H; j += 2) per.push([H, j]);
  for (let i = H; i > -H; i -= 2) per.push([i, H]);
  for (let j = H; j > -H; j -= 2) per.push([-H, j]);
  const P = per.length;
  const sbase = pos.length / 3;
  for (let r = 0; r <= skirtRings; r++) for (let k = 0; k < P; k++) pos.push(per[k][0], levels + r, per[k][1]);
  for (let r = 0; r < skirtRings; r++) {
    for (let k = 0; k < P; k++) {
      const k1 = (k + 1) % P;
      const a = sbase + r * P + k, b = sbase + r * P + k1, c = sbase + (r + 1) * P + k, d = sbase + (r + 1) * P + k1;
      idx.push(a, c, b, b, c, d);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
  geo.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e9);
  geo.boundingBox = new THREE.Box3(new THREE.Vector3(-1e9, -100, -1e9), new THREE.Vector3(1e9, 100, 1e9));
  return geo;
}

const _fwd = new THREE.Vector3();
const smooth = (a, b, x) => { let t = (x - a) / (b - a); t = t < 0 ? 0 : t > 1 ? 1 : t; return t * t * (3 - 2 * t); };

/** Per-frame LOD state: pure function of the camera (position, orientation, fov) and the viewport height. */
export class ClipmapLod {
  constructor(H, levels) {
    this.H = H;
    this.levels = levels;
    this.uLevel = new Float32Array(levels * 4);   // xy = lattice origin (ocean-local m), z = cell (m), w = level-0 morph (only [0])
    this.uHole = new Float32Array(levels * 4);    // footprint of the next finer level (minX, minZ, maxX, maxZ), ocean-local
    this.uLod = new THREE.Vector4();              // x = finest effective cell, y = cell per metre of Chebyshev distance, z,w = wave fade start/end
    this.uSkirt = new THREE.Vector4();            // x = half-size of the last level (m), y = ring growth factor
    this.focus = new THREE.Vector2();             // global xz
    this.focusLocal = new THREE.Vector2();        // relative to the anchor
    this.anchor = new THREE.Vector2();            // global xz, multiple of LOD.anchorSnap
    this.cell0 = LOD.minCell;
    this.morph0 = 0;
  }

  update(camera, viewportH) {
    const H = this.H, L = this.levels;
    const p = camera.position;
    const alt = Math.max(Math.abs(p.y), 0.5);
    camera.getWorldDirection(_fwd);
    const halfV = (camera.fov * Math.PI / 180) / 2;
    const zoom = Math.tan(17.5 * Math.PI / 180) / Math.tan(halfV);
    const pitch = Math.asin(Math.max(-1, Math.min(1, -_fwd.y)));       // + = looking down
    const angBottom = Math.min(Math.PI / 2, Math.max(0.02, pitch + halfV));
    const dNear = angBottom >= Math.PI / 2 - 1e-4 ? 0 : alt / Math.tan(angBottom);
    const hi = dNear * (1 + 1.4 / zoom);
    const dHit = Math.min(pitch > 1e-3 ? alt / Math.tan(pitch) : Infinity, Math.max(hi * 4, alt));
    const lo = dHit * Math.max(0, 1 - 1.4 / zoom);
    const dF = lo <= hi ? Math.max(dNear, lo) : hi + (lo - hi) * 0.6;
    const hl = Math.hypot(_fwd.x, _fwd.z);
    const fx = hl > 1e-5 ? _fwd.x / hl : 0, fz = hl > 1e-5 ? _fwd.z / hl : 0;
    const Fx = p.x + fx * dF, Fz = p.z + fz * dF;
    this.focus.set(Fx, Fz);

    // scale: ideal cell at the focus so that level 0 spans about LOD.cellPixels viewport heights
    const pxAngle = 2 * Math.tan(halfV) / Math.max(1, viewportH);
    const cellPx = LOD.cellPixels * viewportH / (2 * H);
    const ideal = Math.hypot(dF, alt) * pxAngle * cellPx;
    let s = Math.log2(ideal / LOD.minCell);
    let k = 0, m = 0;
    if (s > 0) { s = Math.min(s, LOD.maxShift + 0.5); k = Math.min(LOD.maxShift, Math.floor(s)); m = k >= LOD.maxShift ? 0 : smooth(0.55, 0.95, s - k); }
    const c0 = LOD.minCell * Math.pow(2, k);
    this.cell0 = c0; this.morph0 = m;

    const snap = LOD.anchorSnap;
    const Ax = Math.round(Fx / snap) * snap, Az = Math.round(Fz / snap) * snap;
    this.anchor.set(Ax, Az);
    this.focusLocal.set(Fx - Ax, Fz - Az);

    let prevX = 0, prevZ = 0, prevC = 0;
    for (let l = 0; l < L; l++) {
      const c = c0 * Math.pow(2, l);
      const Sx = Math.round(Fx / (2 * c)) * 2 * c, Sz = Math.round(Fz / (2 * c)) * 2 * c;
      const o = l * 4;
      this.uLevel[o] = Sx - Ax; this.uLevel[o + 1] = Sz - Az; this.uLevel[o + 2] = c; this.uLevel[o + 3] = l === 0 ? m : 0;
      if (l === 0) { this.uHole[o] = 1e20; this.uHole[o + 1] = 1e20; this.uHole[o + 2] = -1e20; this.uHole[o + 3] = -1e20; }
      else {
        const hw = H * prevC;
        this.uHole[o] = prevX - hw - Ax; this.uHole[o + 1] = prevZ - hw - Az; this.uHole[o + 2] = prevX + hw - Ax; this.uHole[o + 3] = prevZ + hw - Az;
      }
      prevX = Sx; prevZ = Sz; prevC = c;
    }
    const cLast = c0 * Math.pow(2, L - 1), rLast = H * cLast;
    // waves are displaced where a wavelength spans enough cells; cell(distance) <= max(c0 (1 + m), 2.25 cheb / H)
    const fadeEnd = 0.42 * (1 + m) * rLast;
    this.uLod.set(c0 * (1 + m), 2.25 / H, fadeEnd * 0.55, fadeEnd);
    const rOut = Math.max(LOD.farRadius, rLast * 1.6);
    this.uSkirt.set(rLast / H, Math.pow(rOut / rLast, 1 / LOD.skirtRings), 0, 0);
  }
}
