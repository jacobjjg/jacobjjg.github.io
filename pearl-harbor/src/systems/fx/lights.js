// A small fixed pool of PointLights shared by every fire and explosion flash.
// Each frame the strongest candidates (as seen from the camera) take the pool; a candidate close to the cut-off
// is faded so that changes of the selected set never pop.  Intensities are pure functions of sim time.
import * as THREE from 'three';
import { wobble } from '../../core/noise.js';
import { keyAtJS } from './particles.js';

export class FireLights {
  constructor(app, count = 4) {
    this.app = app;
    this.lights = [];
    for (let i = 0; i < count; i++) {
      const l = new THREE.PointLight(0xffffff, 0, 0, 2);
      l.name = `fx-light-${i}`;
      l.castShadow = false;
      l.visible = true;                 // keep the light count constant (no shader recompiles); intensity 0 when idle
      app.world.add(l);
      this.lights.push(l);
    }
    const n = count + 1;
    this._score = new Float64Array(n); this._int = new Float64Array(n);
    this._pos = new Float64Array(n * 3); this._col = new Float64Array(n * 3); this._rad = new Float64Array(n);
    this.active = 0;
  }

  begin() { this._n = 0; this._score.fill(0); }

  /** Offer a candidate: global position, linear colour, intensity (cd), source radius (m). */
  offer(x, y, z, color, intensity, radius) {
    if (intensity <= 1e-3) return;
    const cam = this.app.camera.position;
    const d2 = (x - cam.x) ** 2 + (y - cam.y) ** 2 + (z - cam.z) ** 2;
    const score = intensity / (d2 + 400 + radius * radius * 4);
    const S = this._score, n = S.length;
    let k = n - 1;
    if (score <= S[k]) return;
    while (k > 0 && S[k - 1] < score) {                // insertion into the sorted top list
      S[k] = S[k - 1]; this._int[k] = this._int[k - 1]; this._rad[k] = this._rad[k - 1];
      for (let c = 0; c < 3; c++) { this._pos[k * 3 + c] = this._pos[(k - 1) * 3 + c]; this._col[k * 3 + c] = this._col[(k - 1) * 3 + c]; }
      k--;
    }
    S[k] = score; this._int[k] = intensity; this._rad[k] = radius;
    this._pos[k * 3] = x; this._pos[k * 3 + 1] = y; this._pos[k * 3 + 2] = z;
    this._col[k * 3] = color[0]; this._col[k * 3 + 1] = color[1]; this._col[k * 3 + 2] = color[2];
  }

  /** Offer the light of an fx group at sim time t (sustained fire light with flicker and / or an explosion flash). */
  offerGroup(g, t) {
    const L = g.light;
    if (!L) return;
    let I = 0;
    if (L.power) {
      if (t >= L.t0 && t <= (L.t1 != null ? L.t1 : Infinity)) {
        const k = L.keys ? keyAtJS(L.keysN || (L.keysN = normKeys(L.keys, L.t0)), t - L.t0) : 1;
        const s = L.seed || 0;
        I += L.power * k * (1 + (L.flicker || 0) * (0.6 * wobble(t * 6.3, s) + 0.4 * wobble(t * 15.7, s + 3)));
      }
    }
    if (L.flash) {
      const a = t - L.flash.t0;
      if (a >= 0 && a < L.flash.tau * 8) I += L.flash.power * Math.exp(-a / L.flash.tau) * Math.min(1, a / 0.02 + 0.3);
    }
    if (I > 0) this.offer(g.now[0], g.now[1] + (L.height || 0), g.now[2], L.color, I, L.radius || 1);
  }

  end() {
    const n = this.lights.length, S = this._score;
    const cut = S[n];
    let act = 0;
    for (let i = 0; i < n; i++) {
      const l = this.lights[i];
      if (S[i] <= 0) { l.intensity = 0; continue; }
      const w = Math.min(1, Math.max(0, (S[i] - cut) / (S[i] * 0.5)));
      l.position.set(this._pos[i * 3], this._pos[i * 3 + 1], this._pos[i * 3 + 2]);
      l.color.setRGB(this._col[i * 3], this._col[i * 3 + 1], this._col[i * 3 + 2]);
      l.intensity = this._int[i] * w;
      l.distance = 0;
      if (l.intensity > 0) act++;
    }
    this.active = act;
  }

  dispose() { for (const l of this.lights) this.app.world.remove(l); }
}

function normKeys(keys, t0) {
  const out = new Float32Array(16);
  const k = keys.slice(0, 8);
  for (let i = 0; i < 8; i++) { const p = k[Math.min(i, k.length - 1)]; out[i * 2] = p[0] - t0 + (i >= k.length ? 1e-3 * (i - k.length + 1) : 0); out[i * 2 + 1] = p[1]; }
  return out;
}
