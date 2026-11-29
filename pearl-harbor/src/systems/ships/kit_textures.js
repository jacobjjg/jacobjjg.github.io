// Ship construction kit - procedural textures (canvas, generated once at init; deterministic).
//
//   steel   : tiling painted plating (albedo is a near-white multiplier for the vertex paint colour) + normal + roughness
//   wood    : tiling planked deck (true colour, caulking seams, butts)
//   atlas   : alpha cut-out detail atlas with hand-drawn mip levels (thin members never vanish):
//             U-tiling bands (railing, ladder, truss, mesh, window row, cage-mast lattice) + decal cells (porthole, door, ...)
//   cloth   : flags (48-star ensign and jack, IJN ensign) + tiling awning canvas
import * as THREE from 'three';
import { rng } from '../../core/math.js';

const mk = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

// ---------------------------------------------------------------------------------------------------------
// Detail atlas layout, in level-0 pixels of a 2048 x 2048 sheet.  UVs handed to the builder are derived here.
// ---------------------------------------------------------------------------------------------------------
const A = 2048;
const BANDS_PX = {
  //          y0    y1   period(px)  metres per period
  rail:    [   4,   68,  128, 2.0 ],   // 3-course lifeline with a stanchion every 2 m, 1.05 m high
  ladder:  [  76,  108,   32, 0.30 ],  // vertical ladder, 0.45 m wide (U runs up the ladder)
  truss:   [ 116,  244,  128, 1.6 ],   // X-braced lattice girder (crane jibs, catapults, radar frames)
  mesh:    [ 252,  380,   64, 0.5 ],   // open grid: bedspring radar, gratings
  windows: [ 388,  484,   96, 0.95 ],  // row of bridge windows
  rail2:   [ 492,  556,  128, 2.0 ],   // canvas-dodger railing (solid lower half)
  cage:    [ 564, 1588, 2048, 1 ],     // hyperboloid lattice mast, one turn = full width, bottom = mast base
};
const CELL = 128, CELL_Y0 = 1600, CELL_COLS = 16;
const CELL_NAMES = ['porthole', 'window', 'door', 'hatch', 'star', 'hinomaru', 'grille', 'dark', 'hole', 'redcross', 'ring', 'plate', 'usflag', 'jpflag', 'lamp', 'vent',
  'd0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8', 'd9', 'clock'];

/** cage-mast lattice parameters shared by the texture and by mastCage() geometry. */
export const CAGE = { rods: 24, twist: 110, rings: 13 };
/** radius profile of the ruled hyperboloid: r(s)/rBase for s = 0 (base) .. 1 (top), given rTop/rBase. */
export function cageRadius(s, topRatio, twistDeg = CAGE.twist) {
  const d = twistDeg * Math.PI / 180;
  const x = (1 - s) + s * topRatio * Math.cos(d), y = s * topRatio * Math.sin(d);
  return Math.hypot(x, y);
}
/** polar angle (rad) swept by a ruling at height s. */
export function cageAngle(s, topRatio, twistDeg = CAGE.twist) {
  const d = twistDeg * Math.PI / 180;
  return Math.atan2(s * topRatio * Math.sin(d), (1 - s) + s * topRatio * Math.cos(d));
}
export const CAGE_TOP_RATIO = 0.45;

function drawAtlasLevel(S) {
  const c = mk(S, S), g = c.getContext('2d'), s = S / A;
  g.setTransform(s, 0, 0, s, 0, 0);
  const lw = (w, min = 1.15) => Math.max(w, min / s);
  const LIGHT = '#e4e4e4', MID = '#b9b9b9', DARKM = '#8d8d8d', GLASS = '#10161d';
  g.lineCap = 'butt';
  // ---- rail ----
  {
    const [y0, y1, per] = BANDS_PX.rail;
    g.strokeStyle = LIGHT;
    for (let x = 0; x < A; x += per) { g.lineWidth = lw(5); g.beginPath(); g.moveTo(x + lw(5) / 2, y0); g.lineTo(x + lw(5) / 2, y1); g.stroke(); }
    const rows = S >= 512 ? [0.03, 0.36, 0.69] : [0.04, 0.55];
    for (const f of rows) { g.lineWidth = lw(f < 0.1 ? 3.2 : 2.2); const y = y0 + (y1 - y0) * f + lw(3) / 2; g.beginPath(); g.moveTo(0, y); g.lineTo(A, y); g.stroke(); }
  }
  // ---- rail2: dodger (canvas screen laced to the rails) ----
  {
    const [y0, y1, per] = BANDS_PX.rail2;
    g.fillStyle = '#d6d2c6'; g.fillRect(0, y0 + (y1 - y0) * 0.12, A, (y1 - y0) * 0.88);
    g.strokeStyle = LIGHT; g.lineWidth = lw(3); g.beginPath(); g.moveTo(0, y0 + lw(3) / 2); g.lineTo(A, y0 + lw(3) / 2); g.stroke();
    g.strokeStyle = MID; for (let x = 0; x < A; x += per) { g.lineWidth = lw(4); g.beginPath(); g.moveTo(x + 2, y0); g.lineTo(x + 2, y1); g.stroke(); }
  }
  // ---- ladder ----
  {
    const [y0, y1, per] = BANDS_PX.ladder;
    g.strokeStyle = LIGHT; g.lineWidth = lw(3.5);
    g.beginPath(); g.moveTo(0, y0 + 2.5); g.lineTo(A, y0 + 2.5); g.moveTo(0, y1 - 2.5); g.lineTo(A, y1 - 2.5); g.stroke();
    const step = S >= 1024 ? per : S >= 256 ? per * 2 : per * 4;
    g.lineWidth = lw(3); for (let x = 0; x < A; x += step) { g.beginPath(); g.moveTo(x + step / 2, y0); g.lineTo(x + step / 2, y1); g.stroke(); }
  }
  // ---- truss ----
  {
    const [y0, y1, per] = BANDS_PX.truss;
    g.strokeStyle = LIGHT; g.lineWidth = lw(11);
    g.beginPath(); g.moveTo(0, y0 + lw(11) / 2); g.lineTo(A, y0 + lw(11) / 2); g.moveTo(0, y1 - lw(11) / 2); g.lineTo(A, y1 - lw(11) / 2); g.stroke();
    g.strokeStyle = MID; g.lineWidth = lw(6);
    for (let x = 0; x < A; x += per) {
      g.beginPath(); g.moveTo(x, y0); g.lineTo(x + per, y1); g.moveTo(x + per, y0); g.lineTo(x, y1); g.stroke();
      g.beginPath(); g.moveTo(x + lw(6) / 2, y0); g.lineTo(x + lw(6) / 2, y1); g.stroke();
    }
  }
  // ---- mesh ----
  {
    const [y0, y1, per] = BANDS_PX.mesh;
    const step = S >= 512 ? per / 2 : per;
    g.strokeStyle = MID; g.lineWidth = lw(2.4);
    for (let x = 0; x < A; x += step) { g.beginPath(); g.moveTo(x + 1.2, y0); g.lineTo(x + 1.2, y1); g.stroke(); }
    for (let y = y0; y <= y1 - 1; y += step) { g.beginPath(); g.moveTo(0, y + 1.2); g.lineTo(A, y + 1.2); g.stroke(); }
    g.strokeStyle = LIGHT; g.lineWidth = lw(5);
    g.beginPath(); g.moveTo(0, y0 + 2.5); g.lineTo(A, y0 + 2.5); g.moveTo(0, y1 - 2.5); g.lineTo(A, y1 - 2.5); g.stroke();
  }
  // ---- windows ----
  {
    const [y0, y1, per] = BANDS_PX.windows;
    g.fillStyle = MID; g.fillRect(0, y0, A, y1 - y0);
    g.fillStyle = GLASS; const m = Math.min(30, Math.max(7, 1.2 / s));
    for (let x = 0; x < A; x += per) g.fillRect(x + m, y0 + m, per - 2 * m, y1 - y0 - 2 * m);
  }
  // ---- cage mast lattice ----
  {
    const [y0, y1] = BANDS_PX.cage, H = y1 - y0;
    let N = CAGE.rods; while ((S / N) < 5 && N > 6) N /= 2;       // keep the weave open at small mips
    let R = CAGE.rings; while ((H * s / R) < 4 && R > 3) R = Math.ceil(R / 2);
    g.save(); g.beginPath(); g.rect(0, y0, A, H); g.clip();
    g.strokeStyle = LIGHT; g.lineWidth = lw(7.5, 1.25);
    const steps = 24;
    for (const dir of [1, -1]) for (let k = -N; k < 2 * N; k++) {
      g.beginPath();
      for (let i = 0; i <= steps; i++) {
        const t = i / steps, ang = cageAngle(t, CAGE_TOP_RATIO) * dir;
        const x = (k / N + ang / (2 * Math.PI)) * A, y = y1 - t * H;
        if (i === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
    g.strokeStyle = MID; g.lineWidth = lw(9, 1.2);
    for (let r = 0; r <= R; r++) { const y = y1 - (r / R) * (H - lw(9)) - lw(9) / 2; g.beginPath(); g.moveTo(0, y); g.lineTo(A, y); g.stroke(); }
    g.restore();
  }
  // ---- decal cells ----
  const cell = (name, fn) => {
    const i = CELL_NAMES.indexOf(name), cx = (i % CELL_COLS) * CELL, cy = CELL_Y0 + Math.floor(i / CELL_COLS) * CELL;
    g.save(); g.translate(cx, cy); g.beginPath(); g.rect(1, 1, CELL - 2, CELL - 2); g.clip(); fn(); g.restore();
  };
  cell('porthole', () => {
    g.fillStyle = MID; g.beginPath(); g.arc(64, 68, 44, 0, 7); g.fill();
    g.fillStyle = GLASS; g.beginPath(); g.arc(64, 68, Math.max(2, Math.min(34, 44 - 1.2 / s)), 0, 7); g.fill();
    g.strokeStyle = LIGHT; g.lineWidth = lw(5); g.beginPath(); g.arc(64, 70, 54, Math.PI * 1.15, Math.PI * 1.85); g.stroke(); // rigol (eyebrow)
  });
  cell('window', () => { g.fillStyle = MID; g.fillRect(8, 8, 112, 112); g.fillStyle = GLASS; g.fillRect(18, 18, 92, 92); });
  cell('door', () => {
    g.fillStyle = '#cfcfcf'; g.fillRect(30, 4, 68, 120);
    g.strokeStyle = DARKM; g.lineWidth = lw(3); g.strokeRect(33, 7, 62, 114); g.strokeRect(40, 16, 48, 96);
    g.fillStyle = DARKM; for (const y of [22, 62, 102]) { g.fillRect(31, y, 7, 4); g.fillRect(90, y, 7, 4); }
    g.fillStyle = GLASS; g.beginPath(); g.arc(64, 40, 8, 0, 7); g.fill();
  });
  cell('hatch', () => { g.fillStyle = '#c8c8c8'; g.fillRect(10, 10, 108, 108); g.strokeStyle = DARKM; g.lineWidth = lw(4); g.strokeRect(14, 14, 100, 100); g.beginPath(); g.moveTo(64, 14); g.lineTo(64, 114); g.stroke(); });
  cell('star', () => { // US national insignia 1941: white star, red centre disc, on a blue disc
    g.fillStyle = '#1d3a6e'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.fillStyle = '#e9e9e9'; g.beginPath();
    for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 22.9 : 60; g.lineTo(64 + Math.cos(a) * r, 64 + Math.sin(a) * r); }
    g.closePath(); g.fill();
    g.fillStyle = '#b0241c'; g.beginPath(); g.arc(64, 64, 11.5, 0, 7); g.fill();
  });
  cell('hinomaru', () => { g.fillStyle = '#e6e6e6'; g.beginPath(); g.arc(64, 64, 62, 0, 7); g.fill(); g.fillStyle = '#b3202a'; g.beginPath(); g.arc(64, 64, 55, 0, 7); g.fill(); });
  cell('grille', () => { g.fillStyle = MID; g.fillRect(8, 8, 112, 112); g.fillStyle = GLASS; const st = S >= 1024 ? 16 : 28; for (let y = 16; y < 110; y += st) g.fillRect(16, y, 96, st * 0.5); });
  cell('dark', () => { g.fillStyle = '#0b0c0e'; g.beginPath(); g.roundRect(6, 6, 116, 116, 14); g.fill(); });
  cell('hole', () => { g.fillStyle = '#0b0c0e'; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); });
  cell('redcross', () => { g.fillStyle = '#b3202a'; g.fillRect(44, 6, 40, 116); g.fillRect(6, 44, 116, 40); });
  cell('ring', () => { g.strokeStyle = '#e8e4da'; g.lineWidth = lw(20); g.beginPath(); g.arc(64, 64, 46, 0, 7); g.stroke(); });
  cell('plate', () => { g.fillStyle = '#d2d2d2'; g.fillRect(2, 2, 124, 124); });
  cell('usflag', () => { g.fillStyle = '#b22a30'; g.fillRect(2, 24, 124, 80); g.fillStyle = '#e4e4e0'; for (let i = 0; i < 6; i++) g.fillRect(2, 24 + 6.15 + i * 12.3, 124, 6.15); g.fillStyle = '#27335f'; g.fillRect(2, 24, 52, 43); });
  cell('jpflag', () => { g.fillStyle = '#e8e8e4'; g.fillRect(2, 24, 124, 80); g.fillStyle = '#b3202a'; g.beginPath(); g.arc(52, 64, 24, 0, 7); g.fill(); });
  cell('lamp', () => { g.fillStyle = GLASS; g.beginPath(); g.arc(64, 64, 56, 0, 7); g.fill(); g.strokeStyle = LIGHT; g.lineWidth = lw(8); g.beginPath(); g.arc(64, 64, 56, 0, 7); g.stroke(); });
  cell('vent', () => { g.fillStyle = MID; g.beginPath(); g.arc(64, 64, 58, 0, 7); g.fill(); g.fillStyle = '#0b0c0e'; g.beginPath(); g.arc(64, 64, 44, 0, 7); g.fill(); });
  cell('clock', () => { // range clock (concentration dial): white face, black rim, hour marks and two hands
    g.fillStyle = '#16171a'; g.beginPath(); g.arc(64, 64, 60, 0, 7); g.fill();
    g.fillStyle = '#e6e4da'; g.beginPath(); g.arc(64, 64, Math.max(40, 52 - 1 / s), 0, 7); g.fill();
    if (S >= 512) {
      g.strokeStyle = '#16171a'; g.lineWidth = lw(5);
      for (let i = 0; i < 10; i++) { const a = (i / 10) * 2 * Math.PI; g.beginPath(); g.moveTo(64 + Math.sin(a) * 38, 64 - Math.cos(a) * 38); g.lineTo(64 + Math.sin(a) * 50, 64 - Math.cos(a) * 50); g.stroke(); }
      g.lineWidth = lw(7); g.beginPath(); g.moveTo(64, 64); g.lineTo(64 + 30, 64 - 28); g.stroke();
      g.lineWidth = lw(5); g.beginPath(); g.moveTo(64, 64); g.lineTo(64 - 12, 64 - 24); g.stroke();
      g.fillStyle = '#16171a'; g.beginPath(); g.arc(64, 64, 6, 0, 7); g.fill();
    }
  });
  g.font = 'bold 118px "Arial Narrow", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  for (let d = 0; d < 10; d++) cell('d' + d, () => { g.fillStyle = '#1c1c1c'; g.fillText(String(d), 69, 73); g.fillStyle = '#ecece8'; g.fillText(String(d), 64, 68); });
  return c;
}

function atlasLayout() {
  const bands = {}, cells = {}, e = 1.5 / A;
  for (const k in BANDS_PX) {
    const [y0, y1, per, m] = BANDS_PX[k];
    bands[k] = { v0: 1 - y1 / A + e, v1: 1 - y0 / A - e, period: per / A, uPerM: (per / A) / m, metres: m };
  }
  CELL_NAMES.forEach((n, i) => {
    const cx = (i % CELL_COLS) * CELL, cy = CELL_Y0 + Math.floor(i / CELL_COLS) * CELL;
    cells[n] = [(cx + 2) / A, 1 - (cy + CELL - 2) / A, (cx + CELL - 2) / A, 1 - (cy + 2) / A]; // u0, v0 (bottom), u1, v1 (top)
  });
  return { bands, cells };
}
export const ATLAS = atlasLayout();

// ---------------------------------------------------------------------------------------------------------
function wrapDraw(g, S, x, y, r, fn) { // draw fn(x, y) with wrap-around copies so the tile is seamless
  for (const ox of (x < r ? [0, S] : x > S - r ? [0, -S] : [0])) for (const oy of (y < r ? [0, S] : y > S - r ? [0, -S] : [0])) fn(x + ox, y + oy);
}

function steelAlbedo(S) {
  const c = mk(S, S), g = c.getContext('2d'), R = rng('ph-steel-albedo'), k = S / 1024;
  g.fillStyle = '#e9e9e7'; g.fillRect(0, 0, S, S);
  const strakes = 4, sh = S / strakes;
  // per-plate tone
  const butts = [];
  for (let i = 0; i < strakes; i++) {
    const bx = Math.floor(R.range(0.1, 0.9) * S); butts.push(bx);
    for (let p = 0; p < 2; p++) { const v = Math.round(228 + R.range(-9, 9)); g.fillStyle = `rgb(${v},${v},${v - 1})`; if (p === 0) g.fillRect(0, i * sh, bx, sh); else g.fillRect(bx, i * sh, S - bx, sh); }
  }
  // soft mottling (paint wear, salt, touch-up patches)
  for (let i = 0; i < 90; i++) {
    const x = R() * S, y = R() * S, r = R.range(30, 160) * k, dark = R() < 0.6, a = R.range(0.03, 0.085);
    wrapDraw(g, S, x, y, r, (px, py) => { const gr = g.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, dark ? `rgba(70,66,60,${a})` : `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.fillStyle = gr; g.fillRect(px - r, py - r, 2 * r, 2 * r); });
  }
  // touch-up rectangles
  for (let i = 0; i < 14; i++) { const w = R.range(30, 130) * k, h = R.range(20, 80) * k, x = R() * (S - w), y = R() * (S - h); g.fillStyle = R() < 0.5 ? 'rgba(255,255,255,0.045)' : 'rgba(60,60,60,0.05)'; g.fillRect(x, y, w, h); }
  // streaks running down from seams (rust + grime)
  for (let i = 0; i < 150; i++) {
    const x = R() * S, y0 = (Math.floor(R() * strakes) * sh + R.range(-2, 6) * k + S) % S, len = R.range(30, 190) * k, w = R.range(1.5, 7) * k, rust = R() < 0.4, a = R.range(0.05, 0.16);
    for (const oy of (y0 + len > S ? [0, -S] : [0])) { const gr = g.createLinearGradient(0, y0 + oy, 0, y0 + oy + len); gr.addColorStop(0, rust ? `rgba(120,62,30,${a})` : `rgba(40,40,40,${a})`); gr.addColorStop(1, 'rgba(90,70,50,0)'); g.fillStyle = gr; g.fillRect(x, y0 + oy, w, len); }
  }
  // seams: horizontal strake laps and vertical butts
  for (let i = 0; i < strakes; i++) {
    const y = i * sh;
    g.fillStyle = 'rgba(30,30,32,0.42)'; g.fillRect(0, y, S, Math.max(1, 1.6 * k));
    g.fillStyle = 'rgba(255,255,255,0.20)'; g.fillRect(0, y + Math.max(1, 1.6 * k), S, Math.max(1, 1.4 * k));
    g.fillStyle = 'rgba(30,30,32,0.34)'; g.fillRect(butts[i], y, Math.max(1, 1.5 * k), sh);
    g.fillStyle = 'rgba(255,255,255,0.14)'; g.fillRect(butts[i] + Math.max(1, 1.5 * k), y, Math.max(1, 1.2 * k), sh);
    // rivet / weld-bead rows
    g.fillStyle = 'rgba(40,40,44,0.22)';
    for (let x = 0; x < S; x += 9 * k) { g.fillRect(x, y + 6 * k, 1.6 * k, 1.6 * k); g.fillRect(x + 4 * k, y + sh - 7 * k, 1.6 * k, 1.6 * k); }
    for (let yy = y; yy < y + sh; yy += 9 * k) g.fillRect(butts[i] + 6 * k, yy, 1.6 * k, 1.6 * k);
  }
  // fine speckle
  const im = g.getImageData(0, 0, S, S), d = im.data;
  let h = 0x9e3779b9;
  for (let i = 0; i < d.length; i += 4) { h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d) + 0x297a2d39 | 0; const n = ((h >>> 24) - 128) * 0.045; d[i] += n; d[i + 1] += n; d[i + 2] += n; }
  g.putImageData(im, 0, 0);
  return c;
}

function steelHeight(S) { // grey height field -> normal map
  const c = mk(S, S), g = c.getContext('2d'), R = rng('ph-steel-albedo'), k = S / 1024;
  g.fillStyle = '#808080'; g.fillRect(0, 0, S, S);
  const strakes = 4, sh = S / strakes;
  // frame-induced dishing ("oil-canning") between frames every ~1.2 m
  const frames = 8, fw = S / frames;
  for (let i = 0; i < frames; i++) { const gr = g.createLinearGradient(i * fw, 0, (i + 1) * fw, 0); gr.addColorStop(0, 'rgba(255,255,255,0.10)'); gr.addColorStop(0.5, 'rgba(0,0,0,0.10)'); gr.addColorStop(1, 'rgba(255,255,255,0.10)'); g.fillStyle = gr; g.fillRect(i * fw, 0, fw, S); }
  for (let i = 0; i < strakes; i++) {
    const bx = Math.floor(R.range(0.1, 0.9) * S); R(); R();
    const y = i * sh;
    const gr = g.createLinearGradient(0, y, 0, y + 10 * k); gr.addColorStop(0, 'rgba(0,0,0,0.55)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(128,128,128,0)');
    g.fillStyle = gr; g.fillRect(0, y, S, 10 * k);
    const gb = g.createLinearGradient(bx, 0, bx + 8 * k, 0); gb.addColorStop(0, 'rgba(0,0,0,0.5)'); gb.addColorStop(0.3, 'rgba(255,255,255,0.3)'); gb.addColorStop(1, 'rgba(128,128,128,0)');
    g.fillStyle = gb; g.fillRect(bx, y, 8 * k, sh);
  }
  return c;
}

function heightToNormal(src, strength) {
  const S = src.width, sd = src.getContext('2d').getImageData(0, 0, S, S).data;
  const c = mk(S, S), g = c.getContext('2d'), im = g.createImageData(S, S), d = im.data;
  const H = (x, y) => sd[(((y + S) % S) * S + ((x + S) % S)) * 4];
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength / 255, dy = (H(x, y + 1) - H(x, y - 1)) * strength / 255;
    const l = 1 / Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    d[i] = (-dx * l * 0.5 + 0.5) * 255; d[i + 1] = (dy * l * 0.5 + 0.5) * 255; d[i + 2] = (l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  g.putImageData(im, 0, 0);
  return c;
}

function steelRough(S) { // G channel = roughness, B = metalness (0)
  const c = mk(S, S), g = c.getContext('2d'), R = rng('ph-steel-rough');
  g.fillStyle = 'rgb(0,196,0)'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 70; i++) {
    const x = R() * S, y = R() * S, r = R.range(0.04, 0.2) * S, v = R() < 0.5 ? 150 : 235, a = R.range(0.15, 0.4);
    wrapDraw(g, S, x, y, r, (px, py) => { const gr = g.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, `rgba(0,${v},0,${a})`); gr.addColorStop(1, `rgba(0,${v},0,0)`); g.fillStyle = gr; g.fillRect(px - r, py - r, 2 * r, 2 * r); });
  }
  return c;
}

function woodAlbedo(S) {
  const c = mk(S, S), g = c.getContext('2d'), R = rng('ph-wood'), planks = 25, pw = S / planks;
  for (let i = 0; i < planks; i++) {
    const butt = R() * S;
    for (let p = 0; p < 2; p++) {
      const t = R.range(-1, 1), v = R.range(-10, 10);
      // holystoned, sun-bleached teak: pale grey-buff
      g.fillStyle = `rgb(${Math.round(199 + v + t * 5)},${Math.round(182 + v)},${Math.round(146 + v - t * 6)})`;
      const y0 = p === 0 ? butt - S : butt - S + S / 2 * 0; // two boards per plank row, split at `butt`
      if (p === 0) g.fillRect(i * pw, 0, pw, butt); else g.fillRect(i * pw, butt, pw, S - butt);
      void y0;
    }
    // grain
    for (let k = 0; k < 9; k++) { const x = i * pw + R() * pw, a = R.range(0.03, 0.09); g.fillStyle = R() < 0.6 ? `rgba(90,70,45,${a})` : `rgba(255,250,235,${a})`; g.fillRect(x, 0, Math.max(1, S / 1024), S); }
    // butt joint
    g.fillStyle = 'rgba(38,33,28,0.8)'; g.fillRect(i * pw, butt, pw, Math.max(1, S / 512));
  }
  // stains / wear
  for (let i = 0; i < 40; i++) {
    const x = R() * S, y = R() * S, r = R.range(0.03, 0.14) * S, a = R.range(0.03, 0.08), dark = R() < 0.65;
    wrapDraw(g, S, x, y, r, (px, py) => { const gr = g.createRadialGradient(px, py, 0, px, py, r); gr.addColorStop(0, dark ? `rgba(70,60,48,${a})` : `rgba(255,252,240,${a})`); gr.addColorStop(1, 'rgba(128,120,100,0)'); g.fillStyle = gr; g.fillRect(px - r, py - r, 2 * r, 2 * r); });
  }
  // caulking (pitch) seams
  g.fillStyle = 'rgba(34,30,26,0.88)';
  for (let i = 0; i < planks; i++) g.fillRect(i * pw - Math.max(0.6, S / 1024), 0, Math.max(1.3, S / 512 * 1.1), S);
  return c;
}

function clothSheet(S) {
  const c = mk(S, S), g = c.getContext('2d'), R = rng('ph-cloth'), H = S / 2;
  // ---------------- flags (top half): three cells of S/2 x S/4 ... laid out on a 2 x 2 grid
  const cw = S / 2, ch = S / 4;
  // US ensign, 48 stars (6 x 8), proportions 1 : 1.9
  {
    g.save(); g.translate(0, 0);
    const st = ch / 13;
    for (let i = 0; i < 13; i++) { g.fillStyle = i % 2 ? '#e9e7df' : '#b2282e'; g.fillRect(0, i * st, cw, st + 0.5); }
    const uh = st * 7, uw = cw * 0.4;
    g.fillStyle = '#25305c'; g.fillRect(0, 0, uw, uh);
    g.fillStyle = '#eceae2';
    for (let r = 0; r < 6; r++) for (let q = 0; q < 8; q++) star(g, uw * (q + 0.5) / 8, uh * (r + 0.5) / 6, uh / 6 * 0.36);
    g.restore();
  }
  // US union jack: the canton alone, 48 stars
  {
    g.save(); g.translate(cw, 0);
    g.fillStyle = '#25305c'; g.fillRect(0, 0, cw, ch);
    g.fillStyle = '#eceae2';
    for (let r = 0; r < 6; r++) for (let q = 0; q < 8; q++) star(g, cw * (q + 0.5) / 8, ch * (r + 0.5) / 6, ch / 6 * 0.36);
    g.restore();
  }
  // IJN ensign: 16-ray rising sun, disc offset to the hoist
  {
    g.save(); g.translate(0, ch); g.beginPath(); g.rect(0, 0, cw, ch); g.clip();
    g.fillStyle = '#ecebe6'; g.fillRect(0, 0, cw, ch);
    const cx = cw * 0.42, cy = ch / 2; g.fillStyle = '#b3202a';
    for (let i = 0; i < 16; i++) { const a0 = (i - 0.25) * Math.PI / 8, a1 = (i + 0.25) * Math.PI / 8; g.beginPath(); g.moveTo(cx, cy); g.lineTo(cx + Math.cos(a0) * cw, cy + Math.sin(a0) * cw); g.lineTo(cx + Math.cos(a1) * cw, cy + Math.sin(a1) * cw); g.closePath(); g.fill(); }
    g.beginPath(); g.arc(cx, cy, ch * 0.25, 0, 7); g.fill();
    g.restore();
  }
  // Japanese national flag (hinomaru) / spare
  { g.save(); g.translate(cw, ch); g.fillStyle = '#ecebe6'; g.fillRect(0, 0, cw, ch); g.fillStyle = '#b3202a'; g.beginPath(); g.arc(cw / 2, ch / 2, ch * 0.3, 0, 7); g.fill(); g.restore(); }
  // ---------------- awning canvas (bottom half, tiles in U): seams every panel, lacing, slight staining
  g.fillStyle = '#e6e2d6'; g.fillRect(0, H, S, H);
  for (let i = 0; i < 60; i++) { const x = R() * S, y = H + R() * H, r = R.range(0.03, 0.12) * S, a = R.range(0.03, 0.07); const gr = g.createRadialGradient(x, y, 0, x, y, r); gr.addColorStop(0, R() < 0.7 ? `rgba(120,110,90,${a})` : `rgba(255,255,255,${a})`); gr.addColorStop(1, 'rgba(128,128,128,0)'); g.save(); g.beginPath(); g.rect(0, H + 2, S, H - 2); g.clip(); g.fillStyle = gr; g.fillRect(x - r, y - r, 2 * r, 2 * r); if (x < r) { g.translate(S, 0); g.fillRect(x - r, y - r, 2 * r, 2 * r); } g.restore(); }
  g.fillStyle = 'rgba(110,104,90,0.5)';
  for (let i = 0; i < 8; i++) g.fillRect(i * S / 8, H, Math.max(1, S / 512), H);       // cloth seams
  g.fillStyle = 'rgba(120,112,96,0.28)';
  for (let i = 0; i < 4; i++) g.fillRect(0, H + (i + 0.5) * H / 4, S, Math.max(1, S / 700));
  return c;
}
function star(g, x, y, r) { g.beginPath(); for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, q = i % 2 ? r * 0.382 : r; g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.closePath(); g.fill(); }

/** UV rectangles [u0, v0, u1, v1] of the flags on the cloth sheet, and the canvas band. */
export const CLOTH = {
  flags: { us48: [0.002, 0.752, 0.498, 0.998], jack48: [0.502, 0.752, 0.998, 0.998], ijn: [0.002, 0.502, 0.498, 0.748], hinomaru: [0.502, 0.502, 0.998, 0.748] },
  canvas: { v0: 0.01, v1: 0.49, uPerM: 1 / 9 },
};

let _cache = null;
/** Build (once) every texture.  opts: { size: 1024|512 base size, anisotropy } */
export function getShipTextures(opts = {}) {
  if (_cache) return _cache;
  const S = opts.size || 1024, aniso = opts.anisotropy || 4;
  const tex = (canvas, srgb, repeat = true) => {
    const t = new THREE.CanvasTexture(canvas);
    t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    t.wrapS = t.wrapT = repeat ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
    t.anisotropy = aniso; t.needsUpdate = true;
    return t;
  };
  const steel = tex(steelAlbedo(S), true);
  const steelN = tex(heightToNormal(steelHeight(S / 2), 2.2), false);
  const steelR = tex(steelRough(S / 4), false);
  const wood = tex(woodAlbedo(S), true);
  // atlas with hand-drawn mips
  const AS = S * 2, levels = [];
  for (let s = AS; s >= 1; s >>= 1) levels.push(drawAtlasLevel(s));
  const atlas = new THREE.CanvasTexture(levels[0]);
  atlas.mipmaps = levels; atlas.generateMipmaps = false;
  atlas.colorSpace = THREE.SRGBColorSpace; atlas.wrapS = THREE.RepeatWrapping; atlas.wrapT = THREE.ClampToEdgeWrapping;
  atlas.minFilter = THREE.LinearMipmapLinearFilter; atlas.magFilter = THREE.LinearFilter; atlas.anisotropy = Math.min(aniso, 4); atlas.needsUpdate = true;
  const cloth = tex(clothSheet(S), true); cloth.wrapT = THREE.ClampToEdgeWrapping;
  return (_cache = { steel, steelN, steelR, wood, atlas, cloth });
}
