// Minimap: a 2D chart of Oahu drawn from the elevation rasters (coast, relief shading, 1941 place names)
// with live symbols for ships and aircraft formations, the camera frustum and the radar hook.
// The static chart is rendered once per view / size into an offscreen canvas; the live layer is
// redrawn at <= 10 Hz.
import * as THREE from 'three';
import { toWorld, toLatLon, M_PER_DEG_LAT, M_PER_DEG_LON, LAT0, LON0 } from '../../core/geo.js';
import { el, button, setText, setClass } from './dom.js';
import { ui } from './state.js';
import { CHART, CHART_VIEWS, FALLBACK_PLACES, NEIGHBOUR_ISLANDS, SIDES } from './constants.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3();
const REDRAW = 0.1;       // seconds between live redraws
const lerp = (a, b, t) => a + (b - a) * t;

function sampler(r) {
  if (!r) return null;
  const { w, h, rect, heights, water } = r;
  const sx = w / (rect.x1 - rect.x0), sz = h / (rect.z1 - rect.z0);
  return {
    rect,
    inside: (x, z) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1,
    height(x, z) {
      const fx = (x - rect.x0) * sx - 0.5, fz = (z - rect.z0) * sz - 0.5;
      const i0 = Math.max(0, Math.min(w - 1, Math.floor(fx))), j0 = Math.max(0, Math.min(h - 1, Math.floor(fz)));
      const i1 = Math.min(w - 1, i0 + 1), j1 = Math.min(h - 1, j0 + 1);
      const u = Math.max(0, Math.min(1, fx - i0)), v = Math.max(0, Math.min(1, fz - j0));
      const a = heights[j0 * w + i0], b = heights[j0 * w + i1], c = heights[j1 * w + i0], d = heights[j1 * w + i1];
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    },
    water(x, z) {
      const i = Math.max(0, Math.min(w - 1, Math.floor((x - rect.x0) * sx))), j = Math.max(0, Math.min(h - 1, Math.floor((z - rect.z0) * sz)));
      return water[j * w + i] === 1;
    },
  };
}

export class Minimap {
  constructor(app, hud, proj) {
    this.app = app; this.hud = hud; this.proj = proj;
    this.title = el('button.ph-map-title', { attrs: { type: 'button' }, title: 'Chart scale follows the camera (click to return to automatic)', on: { click: () => { this.manual = -1; this.nextAt = 0; } } });
    this.canvas = el('canvas.ph-map-canvas', { aria: { label: 'Chart of Oahu with live positions' }, attrs: { role: 'img' } });
    this.node = el('div.ph-map.ph-panel', null,
      el('div.ph-map-head', null, this.title,
        button('ph-map-btn', 'minus', 'Wider chart', () => this.zoom(-1)),
        button('ph-map-btn', 'plus', 'Closer chart', () => this.zoom(1))),
      this.canvas);
    this.view = 1; this.manual = -1; this.autoView = 1; this.autoSince = 0;
    this.base = new Map();       // key -> canvas
    this.W = 0; this.H = 0; this.dpr = 1; this.nextAt = 0; this.placeSig = '';
    this.canvas.addEventListener('click', (e) => {
      const r = this.canvas.getBoundingClientRect(), v = CHART_VIEWS[this.view].rect;
      const x = lerp(v.x0, v.x1, (e.clientX - r.left) / r.width), z = lerp(v.z0, v.z1, (e.clientY - r.top) / r.height);
      hud.flyToPoint(x, z, CHART_VIEWS[this.view].id);
      e.stopPropagation();
    });
    this.canvas.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 4 && ui.clock - (this.wheelAt || -9) > 0.25) { this.wheelAt = ui.clock; this.zoom(e.deltaY < 0 ? 1 : -1); } }, { passive: false });
  }

  zoom(d) {
    this.manual = Math.max(0, Math.min(CHART_VIEWS.length - 1, this.view + d));
    this.nextAt = 0;
  }

  resize() {
    let w = Math.min(ui.vw * 0.36, ui.em * 21);
    w = Math.min(w, (ui.vh * 0.40) / 0.8);
    w = Math.round(Math.max(140, Math.min(600, w)));
    const h = Math.round(w * 0.8);
    if (w === this.W && h === this.H) return;
    this.W = w; this.H = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.node.style.width = `${w}px`;
    this.base.clear(); this.nextAt = 0;
  }

  _places() {
    const reg = this.app.registry.list('place');
    if (reg.length >= 3) {
      return reg.map((e) => { e.getPosition(0, _p); return { name: (e.info && e.info.label) || e.name, x: _p.x, z: _p.z, rank: e.info && Number.isFinite(e.info.rank) ? e.info.rank : (/field|harbor|honolulu|point|barracks/i.test(e.name) ? 2 : 3), r: e.radius || 200 }; });
    }
    return FALLBACK_PLACES.map((p) => { const w = toWorld(p.lat, p.lon); return { name: p.name, x: w.x, z: w.z, rank: p.rank, r: 300 }; });
  }

  /** Static chart for a view (relief, coast, graticule, names, scale bar). */
  _buildBase(vi) {
    const view = CHART_VIEWS[vi], rect = view.rect, W = this.canvas.width, H = this.canvas.height, dpr = this.dpr;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const g = c.getContext('2d');
    const island = sampler(this.app.height.raster('island')), harbor = sampler(this.app.height.raster('harbor'));
    const fine = view.raster === 'harbor' && harbor ? harbor : null;
    const mx = (rect.x1 - rect.x0) / W, mz = (rect.z1 - rect.z0) / H;
    const hgt = new Float32Array(W * H), wat = new Uint8Array(W * H);
    for (let j = 0; j < H; j++) {
      const z = rect.z0 + (j + 0.5) * mz;
      for (let i = 0; i < W; i++) {
        const x = rect.x0 + (i + 0.5) * mx, k = j * W + i;
        const s = fine && fine.inside(x, z) ? fine : (island && island.inside(x, z) ? island : null);
        if (!s) { hgt[k] = -600; wat[k] = 1; continue; }
        hgt[k] = s.height(x, z); wat[k] = s.water(x, z) ? 1 : 0;
      }
    }
    const img = g.createImageData(W, H), d = img.data;
    const exag = view.id === 'harbor' ? 9 : view.id === 'island' ? 2.6 : 5;
    const { seaDeep, seaShelf, landLow, landHigh } = CHART;
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i, o = k * 4, h = hgt[k];
        let r, gg, b;
        if (wat[k]) {
          const t = Math.min(1, Math.max(0, -h / 120));            // shelf -> deep
          const s = 1 - Math.pow(t, 0.5);
          r = lerp(seaDeep[0], seaShelf[0], s); gg = lerp(seaDeep[1], seaShelf[1], s); b = lerp(seaDeep[2], seaShelf[2], s);
        } else {
          const hl = hgt[j * W + Math.max(0, i - 1)], hr = hgt[j * W + Math.min(W - 1, i + 1)];
          const hu = hgt[Math.max(0, j - 1) * W + i], hd = hgt[Math.min(H - 1, j + 1) * W + i];
          const nx = -((hr - hl) / (2 * mx)) * exag, nz = -((hd - hu) / (2 * mz)) * exag;
          const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
          const shade = (nx * -0.5 + 0.7 + nz * -0.5) * inv / 0.99;   // light from the north-west, 45 deg up
          const e = Math.pow(Math.min(1, Math.max(0, h / 1100)), 0.6);
          const lum = 0.62 + 0.62 * (shade - 0.7);
          r = lerp(landLow[0], landHigh[0], e) * lum; gg = lerp(landLow[1], landHigh[1], e) * lum; b = lerp(landLow[2], landHigh[2], e) * lum;
          // coastline: land pixel touching water
          if (wat[j * W + Math.max(0, i - 1)] || wat[j * W + Math.min(W - 1, i + 1)] || wat[Math.max(0, j - 1) * W + i] || wat[Math.min(H - 1, j + 1) * W + i]) { r = lerp(r, 236, 0.55); gg = lerp(gg, 230, 0.55); b = lerp(b, 214, 0.55); }
        }
        d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);

    const X = (x) => ((x - rect.x0) / (rect.x1 - rect.x0)) * W, Z = (z) => ((z - rect.z0) / (rect.z1 - rect.z0)) * H;
    const em = Math.max(9, Math.min(13, this.W / 26)) * dpr;

    // schematic neighbours on the wide chart
    if (view.id === 'approach') {
      g.fillStyle = `rgb(${landLow[0] + 14},${landLow[1] + 14},${landLow[2] + 12})`; g.strokeStyle = CHART.coast; g.lineWidth = dpr * 0.8;
      for (const isl of NEIGHBOUR_ISLANDS) {
        g.beginPath();
        isl.pts.forEach(([lat, lon], n) => { const x = X((lon - LON0) * M_PER_DEG_LON), z = Z(-(lat - LAT0) * M_PER_DEG_LAT); if (n) g.lineTo(x, z); else g.moveTo(x, z); });
        g.closePath(); g.fill(); g.stroke();
      }
    }

    // graticule
    const ll0 = toLatLon(rect.x0, rect.z1), ll1 = toLatLon(rect.x1, rect.z0);
    const stepDeg = view.id === 'approach' ? 1 : view.id === 'island' ? 1 / 6 : 1 / 60;
    g.strokeStyle = CHART.grid; g.lineWidth = dpr; g.fillStyle = CHART.gridText;
    g.font = `${(em * 0.74).toFixed(1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`; g.textBaseline = 'alphabetic';
    const fmt = (v, pos, neg) => { const a = Math.abs(v) + 1e-7, dd = Math.floor(a), m = Math.round((a - dd) * 60); return `${dd}°${m ? String(m).padStart(2, '0') + '′' : ''}${v >= 0 ? pos : neg}`; };
    g.beginPath();
    for (let lat = Math.ceil(ll0.lat / stepDeg - 1e-6) * stepDeg; lat <= ll1.lat; lat += stepDeg) { const y = Math.round(Z(-(lat - LAT0) * M_PER_DEG_LAT)) + 0.5; g.moveTo(0, y); g.lineTo(W, y); g.fillText(fmt(lat, 'N', 'S'), 4 * dpr, y - 3 * dpr); }
    for (let lon = Math.ceil(ll0.lon / stepDeg - 1e-6) * stepDeg; lon <= ll1.lon; lon += stepDeg) { const x = Math.round(X((lon - LON0) * M_PER_DEG_LON)) + 0.5; g.moveTo(x, 0); g.lineTo(x, H); g.fillText(fmt(lon, 'E', 'W'), x + 3 * dpr, H - 5 * dpr); }
    g.stroke();

    // place names (ranked, no overlaps)
    const names = this._places().filter((p) => p.x > rect.x0 && p.x < rect.x1 && p.z > rect.z0 && p.z < rect.z1).sort((a, b) => a.rank - b.rank || a.name.length - b.name.length);
    const boxes = [];
    const maxNames = view.id === 'approach' ? 0 : Math.round(this.W / 30);
    g.font = `600 ${(em * 0.72).toFixed(1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    g.lineJoin = 'round'; g.textBaseline = 'middle';
    let drawn = 0;
    for (const p of names) {
      if (drawn >= maxNames) break;
      const label = p.name.toUpperCase(), tw = g.measureText(label).width + label.length * em * 0.07;
      const px = X(p.x), pz = Z(p.z);
      let placed = null;
      for (const side of [1, -1]) {
        const x0 = side > 0 ? px + 5 * dpr : px - 5 * dpr - tw, y0 = pz - em * 0.55;
        if (x0 < 2 || x0 + tw > W - 2 || y0 < 2 || y0 + em * 1.1 > H - 2) continue;
        if (boxes.some((b) => x0 < b.x1 + 5 * dpr && x0 + tw > b.x0 - 5 * dpr && y0 < b.y1 + 2 * dpr && y0 + em * 1.1 > b.y0 - 2 * dpr)) continue;
        placed = { x0, x1: x0 + tw, y0, y1: y0 + em * 1.1 }; break;
      }
      if (!placed) continue;
      boxes.push(placed); drawn++;
      g.fillStyle = CHART.name; g.beginPath(); g.arc(px, pz, 1.6 * dpr, 0, Math.PI * 2); g.fill();
      try { g.letterSpacing = `${(em * 0.07).toFixed(2)}px`; } catch (err) { /* older browsers */ }
      g.strokeStyle = CHART.nameHalo; g.lineWidth = 3 * dpr; g.strokeText(label, placed.x0, pz);
      g.fillStyle = CHART.name; g.fillText(label, placed.x0, pz);
      try { g.letterSpacing = '0px'; } catch (err) { /* ignore */ }
    }
    if (view.id === 'approach') {
      g.fillStyle = CHART.name; g.font = `600 ${(em * 0.8).toFixed(1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
      g.strokeStyle = CHART.nameHalo; g.lineWidth = 3 * dpr;
      g.strokeText('OAHU', X(8000), Z(-52000)); g.fillText('OAHU', X(8000), Z(-52000));
    }

    // scale bar + north tick
    const barPx = (view.scaleBar / (rect.x1 - rect.x0)) * W, bx = W - barPx - 8 * dpr, by = 12 * dpr;
    g.strokeStyle = CHART.name; g.lineWidth = dpr; g.beginPath();
    g.moveTo(bx, by - 3 * dpr); g.lineTo(bx, by); g.lineTo(bx + barPx, by); g.lineTo(bx + barPx, by - 3 * dpr); g.stroke();
    g.font = `${(em * 0.74).toFixed(1)}px "Helvetica Neue", Helvetica, Arial, sans-serif`; g.fillStyle = CHART.name; g.textAlign = 'right'; g.textBaseline = 'top';
    g.fillText(view.scaleBar >= 1000 ? `${view.scaleBar / 1000} km` : `${view.scaleBar} m`, bx + barPx, by + 3 * dpr);
    g.textAlign = 'left';
    return c;
  }

  _autoView(cam) {
    const h = CHART_VIEWS[2].rect, i = CHART_VIEWS[1].rect;
    if (cam.x > h.x0 - 1500 && cam.x < h.x1 + 1500 && cam.z > h.z0 - 1500 && cam.z < h.z1 + 1500 && cam.y < 7000) return 2;
    if (cam.x > i.x0 - 25000 && cam.x < i.x1 + 25000 && cam.z > i.z0 - 25000 && cam.z < i.z1 + 25000) return 1;
    return 0;
  }

  _radar(g, t, X, Z, scale) {
    const app = this.app, radar = app.getSystem('radar');
    if (!radar || radar.failed) return;
    let info = null;
    try {
      if (typeof radar.getMinimap === 'function') info = radar.getMinimap(t);
      else {
        const lg = radar.logic || radar;      // the radar system keeps its model in .logic (getPlots(t) -> [{ t, pos }])
        const getPlots = typeof radar.getPlots === 'function' ? radar.getPlots.bind(radar) : (typeof lg.getPlots === 'function' ? lg.getPlots.bind(lg) : null);
        info = {
          station: radar.position || radar.station || lg.position || null, range: radar.range || radar.maxRange || lg.maxRange || 0,
          sweep: typeof radar.sweepAzimuth === 'function' ? radar.sweepAzimuth(t) : radar.sweep,
          plots: getPlots ? getPlots(t) : radar.plots,
          active: typeof radar.isActive === 'function' ? radar.isActive(t) : true,
        };
      }
    } catch (err) { return; }
    if (!info || info.active === false) return;
    let sx = null, sz = null;
    const st = info.station;
    if (st && Number.isFinite(st.x)) { sx = st.x; sz = st.z; } else if (Array.isArray(st)) { sx = st[0]; sz = st.length > 2 ? st[2] : st[1]; }
    if (sx == null) { const e = app.registry.get('opana_radar') || app.registry.get('opana'); if (e) { e.getPosition(t, _p); sx = _p.x; sz = _p.z; } }
    const dpr = this.dpr;
    g.strokeStyle = CHART.radar; g.fillStyle = CHART.radar; g.lineWidth = dpr;
    if (sx != null) {
      const px = X(sx), pz = Z(sz);
      if (info.range > 0) { g.setLineDash([4 * dpr, 4 * dpr]); g.beginPath(); g.arc(px, pz, info.range * scale, 0, Math.PI * 2); g.stroke(); g.setLineDash([]); }
      if (Number.isFinite(info.sweep)) {
        const a = info.sweep * Math.PI / 180, len = (info.range > 0 ? info.range * scale : this.canvas.width);
        const grad = g.createLinearGradient(px, pz, px + Math.sin(a) * len, pz - Math.cos(a) * len);
        grad.addColorStop(0, CHART.radar); grad.addColorStop(1, 'rgba(201,178,124,0)');
        g.strokeStyle = grad; g.beginPath(); g.moveTo(px, pz); g.lineTo(px + Math.sin(a) * len, pz - Math.cos(a) * len); g.stroke(); g.strokeStyle = CHART.radar;
      }
      g.beginPath(); g.moveTo(px - 3 * dpr, pz + 3 * dpr); g.lineTo(px, pz - 4 * dpr); g.lineTo(px + 3 * dpr, pz + 3 * dpr); g.closePath(); g.stroke();
    }
    if (Array.isArray(info.plots)) {
      for (const p of info.plots) {
        if (!p || (Number.isFinite(p.t) && p.t > t)) continue;
        let x = null, z = null;
        if (Array.isArray(p.pos)) { x = p.pos[0]; z = p.pos[2]; } else if (p.pos && Number.isFinite(p.pos.x)) { x = p.pos.x; z = p.pos.z; } else if (Number.isFinite(p.x)) { x = p.x; z = p.z; }
        else if (Number.isFinite(p.lat)) { const w = toWorld(p.lat, p.lon, 0, _v); x = w.x; z = w.z; }
        else if (Number.isFinite(p.bearing) && Number.isFinite(p.range) && sx != null) { const a = p.bearing * Math.PI / 180; x = sx + Math.sin(a) * p.range; z = sz - Math.cos(a) * p.range; }
        if (x == null) continue;
        const age = Number.isFinite(p.t) ? t - p.t : 0;
        g.globalAlpha = Math.max(0.3, 1 - age / 2400);
        const px = X(x), pz = Z(z), s = 2.5 * dpr;
        g.beginPath(); g.moveTo(px - s, pz - s); g.lineTo(px + s, pz + s); g.moveTo(px + s, pz - s); g.lineTo(px - s, pz + s); g.stroke();
      }
      g.globalAlpha = 1;
    }
  }

  _draw(app) {
    const vi = this.view, view = CHART_VIEWS[vi], rect = view.rect, c = this.canvas, g = c.getContext('2d'), W = c.width, H = c.height, dpr = this.dpr;
    const sig = `${app.registry.list('place').length}`;
    if (sig !== this.placeSig) { this.placeSig = sig; this.base.clear(); }
    let base = this.base.get(vi);
    if (!base) { base = this._buildBase(vi); this.base.set(vi, base); }
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    g.drawImage(base, 0, 0);
    const scale = W / (rect.x1 - rect.x0);
    const X = (x) => (x - rect.x0) * scale, Z = (z) => (z - rect.z0) * scale;
    const t = app.time.sim;
    const inside = (x, z) => x >= rect.x0 && x <= rect.x1 && z >= rect.z0 && z <= rect.z1;

    this._radar(g, t, X, Z, scale);

    // ---- ships: to scale when large enough, otherwise aggregated per cell ----
    const cell = 7 * dpr, cells = this._cells || (this._cells = new Map());
    cells.clear();
    const ships = app.registry.list('ship');
    for (let i = 0; i < ships.length; i++) {
      const e = ships[i];
      try { if (e.isActive && !e.isActive(t)) continue; e.getPosition(t, _p); } catch (err) { continue; }
      if (!inside(_p.x, _p.z)) continue;
      const px = X(_p.x), pz = Z(_p.z), len = (e.length || (e.radius || 50) * 2) * scale;
      const col = (SIDES[e.side] || SIDES.none).chart;
      if (len >= 5 * dpr) {
        let hd = 0;
        try { const s = typeof e.state === 'function' ? e.state(t) : null; if (s && Number.isFinite(s.heading)) hd = s.heading; else if (e.getQuaternion) { e.getQuaternion(t, this._q || (this._q = new THREE.Quaternion())); _v.set(0, 0, -1).applyQuaternion(this._q); hd = Math.atan2(_v.x, -_v.z) * 180 / Math.PI; } } catch (err) { hd = 0; }
        const a = hd * Math.PI / 180, wdt = Math.max(1.6 * dpr, (e.beam || 20) * scale);
        g.save(); g.translate(px, pz); g.rotate(a);
        g.fillStyle = col; g.beginPath();
        g.moveTo(0, -len / 2); g.lineTo(wdt / 2, -len / 4); g.lineTo(wdt / 2, len / 2); g.lineTo(-wdt / 2, len / 2); g.lineTo(-wdt / 2, -len / 4); g.closePath(); g.fill();
        g.restore();
      } else {
        const key = `${e.side}|${Math.floor(px / cell)}|${Math.floor(pz / cell)}`;
        const k = cells.get(key);
        if (k) { k.n++; k.x += px; k.y += pz; } else cells.set(key, { n: 1, x: px, y: pz, col });
      }
    }
    for (const k of cells.values()) {
      const s = (1.6 + Math.min(3.2, Math.log2(k.n + 1) * 0.9)) * dpr;
      g.fillStyle = k.col; g.fillRect(k.x / k.n - s / 2, k.y / k.n - s / 2, s, s);
    }

    // ---- aircraft: one chevron per formation cluster ----
    cells.clear();
    const plan = app.plan, flights = plan && Array.isArray(plan.flights) ? plan.flights : app.registry.list('aircraft');
    const acell = 13 * dpr;
    for (let i = 0; i < flights.length; i++) {
      const f = flights[i];
      try { if (f.isActive && !f.isActive(t)) continue; f.getPosition(t, _p); } catch (err) { continue; }
      if (!inside(_p.x, _p.z)) continue;
      const px = X(_p.x), pz = Z(_p.z);
      const key = `${f.side}|${Math.floor(px / acell)}|${Math.floor(pz / acell)}`;
      const k = cells.get(key);
      if (k) { k.n++; k.x += px; k.y += pz; } else cells.set(key, { n: 1, x: px, y: pz, col: (SIDES[f.side] || SIDES.none).chart, f });
    }
    g.lineJoin = 'miter';
    for (const k of cells.values()) {
      let a = 0;
      try { if (k.f.getVelocity) { k.f.getVelocity(t, _v); if (_v.x * _v.x + _v.z * _v.z > 1) a = Math.atan2(_v.x, -_v.z); } } catch (err) { a = 0; }
      const s = (2.6 + Math.min(4.5, Math.sqrt(k.n) * 0.85)) * dpr;
      g.save(); g.translate(k.x / k.n, k.y / k.n); g.rotate(a);
      g.fillStyle = k.col; g.strokeStyle = 'rgba(6,8,10,0.8)'; g.lineWidth = dpr * 0.8;
      g.beginPath(); g.moveTo(0, -s * 1.25); g.lineTo(s * 0.85, s * 0.9); g.lineTo(0, s * 0.35); g.lineTo(-s * 0.85, s * 0.9); g.closePath(); g.fill(); g.stroke();
      g.restore();
    }

    // ---- selection ring ----
    const sel = ui.selectedId ? app.registry.get(ui.selectedId) : null;
    if (sel) {
      try { sel.getPosition(t, _p); if (inside(_p.x, _p.z)) { g.strokeStyle = '#c9b27c'; g.lineWidth = 1.4 * dpr; g.beginPath(); g.arc(X(_p.x), Z(_p.z), 6.5 * dpr, 0, Math.PI * 2); g.stroke(); } } catch (err) { /* ignore */ }
    }

    // ---- camera frustum ----
    const proj = this.proj, cam = proj.cam;
    let fx = proj.fwd.x, fz = proj.fwd.z;
    if (fx * fx + fz * fz < 0.01) { fx = proj.up.x; fz = proj.up.z; }
    const fl = Math.hypot(fx, fz) || 1; fx /= fl; fz /= fl;
    const cxp = Math.min(W - 3 * dpr, Math.max(3 * dpr, X(cam.x))), czp = Math.min(H - 3 * dpr, Math.max(3 * dpr, Z(cam.z)));
    const outside = !inside(cam.x, cam.z);
    const pitchDown = -proj.fwd.y;
    const ground = pitchDown > 0.04 ? Math.min(cam.y / pitchDown, 60000) * Math.sqrt(1 - pitchDown * pitchDown) * 1.5 : 26000;
    const L = Math.min(W * 0.55, Math.max(16 * dpr, ground * scale));
    const half = Math.atan(proj.tanX), a0 = Math.atan2(fx, -fz);
    if (!outside) {
      g.fillStyle = CHART.frustumFill; g.strokeStyle = CHART.frustum; g.lineWidth = dpr;
      g.beginPath(); g.moveTo(cxp, czp);
      g.lineTo(cxp + Math.sin(a0 - half) * L, czp - Math.cos(a0 - half) * L);
      g.arc(cxp, czp, L, a0 - half - Math.PI / 2, a0 + half - Math.PI / 2);
      g.closePath(); g.fill();
      g.globalAlpha = 0.7; g.beginPath();
      g.moveTo(cxp + Math.sin(a0 - half) * L, czp - Math.cos(a0 - half) * L); g.lineTo(cxp, czp); g.lineTo(cxp + Math.sin(a0 + half) * L, czp - Math.cos(a0 + half) * L); g.stroke(); g.globalAlpha = 1;
    }
    g.fillStyle = CHART.frustum; g.strokeStyle = 'rgba(6,8,10,0.9)'; g.lineWidth = dpr;
    g.beginPath(); g.arc(cxp, czp, (outside ? 3.2 : 2.6) * dpr, 0, Math.PI * 2); g.fill(); g.stroke();
  }

  update(app, show) {
    setClass(this.node, 'ph-on', show);
    if (!show) return;
    if (!this.W) this.resize();
    if (ui.clock < this.nextAt && !ui.instant) return;
    this.nextAt = ui.clock + REDRAW;
    // automatic chart scale with a little hysteresis
    const auto = this._autoView(this.proj.cam);
    if (auto !== this.autoView) { this.autoView = auto; this.autoSince = ui.clock; }
    const want = this.manual >= 0 ? this.manual : (ui.clock - this.autoSince > 0.5 || ui.instant || !this._drawn ? this.autoView : this.view);
    if (want !== this.view) this.view = want;
    this._drawn = true;
    setText(this.title, CHART_VIEWS[this.view].title);
    setClass(this.node, 'ph-map-manual', this.manual >= 0);
    this._draw(app);
  }
}
