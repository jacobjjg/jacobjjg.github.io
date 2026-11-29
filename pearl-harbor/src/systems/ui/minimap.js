// Minimap: a 2D chart of Oahu drawn from the elevation rasters (coast, relief shading, 1941 place names)
// with live symbols for ships and aircraft formations, the camera frustum and the radar hook.
// The static chart is rendered once per view / size into an offscreen canvas; moored ships are cached in a
// second layer (rebuilt every 30 sim-seconds: capsized / sunk hulls are drawn hollow); the live layer - ships
// that can move, one chevron per air unit, radar plots and sweep, the camera wedge - is redrawn at <= 10 Hz,
// and not at all while time and camera stand still.  Two sizes: the corner inset and an expanded chart.
import * as THREE from 'three';
import { toWorld, toLatLon, M_PER_DEG_LAT, M_PER_DEG_LON, LAT0, LON0 } from '../../core/geo.js';
import { el, button, setText, setClass, setIcon } from './dom.js';
import { ui } from './state.js';
import { CHART, CHART_VIEWS, FALLBACK_PLACES, NEIGHBOUR_ISLANDS, SIDES } from './constants.js';
import { sampler, decodeCoast, placeRank } from './chart.js';
import { labelName } from './describe.js';
import { isAirUnit, unitMembers } from './titles.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3();
const REDRAW = 0.1;       // seconds between live redraws
const lerp = (a, b, t) => a + (b - a) * t;

export class Minimap {
  constructor(app, hud, proj) {
    this.app = app; this.hud = hud; this.proj = proj;
    this.title = el('button.ph-map-title', { attrs: { type: 'button' }, title: 'Chart scale follows the camera (click to return to automatic)', on: { click: () => { this.manual = -1; this.nextAt = 0; } } });
    this.canvas = el('canvas.ph-map-canvas', { aria: { label: 'Chart of Oahu with live positions' }, attrs: { role: 'img' } });
    this.node = el('div.ph-map.ph-panel', null,
      el('div.ph-map-head', null, this.title,
        button('ph-map-btn', 'minus', 'Wider chart', () => this.zoom(-1)),
        button('ph-map-btn', 'plus', 'Closer chart', () => this.zoom(1)),
        (this.bigBtn = button('ph-map-btn', 'expand', 'Larger chart (M)', () => this.setBig(!this.big)))),
      this.canvas,
      (this.legend = el('div.ph-map-legend', { aria: { hidden: 'true' } },
        el('span', { data: { k: 'us' } }, 'U.S. ships'), el('span', { data: { k: 'jp' } }, 'Japanese'), el('span', { data: { k: 'air' } }, 'air units'), el('span', { data: { k: 'radar' } }, 'radar plots'), el('span', { data: { k: 'cam' } }, 'your view'))));
    this.big = false; this.sig = ''; this.shipLayer = null; this.shipKey = '';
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

  /** data/coast1941.json (tools/map-oahu.mjs): the 1941 coast as vectors.  Until it arrives the chart is drawn from the raster alone. */
  setCoast(json) {
    this.coast = json ? { harbor: decodeCoast(json.harbor), island: decodeCoast(json.island) } : null;
    this.base.clear(); this.nextAt = 0; this.sig = '';
  }

  zoom(d) {
    this.manual = Math.max(0, Math.min(CHART_VIEWS.length - 1, this.view + d));
    this.nextAt = 0; this.sig = '';
  }
  /** Corner inset <-> expanded chart. */
  setBig(on) {
    this.big = !!on;
    setIcon(this.bigBtn._ico, this.big ? 'shrink' : 'expand');
    this.bigBtn.title = this.big ? 'Smaller chart (M)' : 'Larger chart (M)';
    setClass(this.node, 'ph-map-big', this.big);
    this.resize();
    if (this.hud && this.hud.root) this.hud.root.style.setProperty('--ph-map-ch', `${this.H}px`);
  }

  resize() {
    let w;
    if (this.big) {
      // the expanded chart ends above the explore bar's event tags / the transport bar (their measured heights, hud.resize)
      const hud = this.hud, reserve = Math.max((hud && hud.xbarPx) || 0, (hud && hud.tbarPx) || 0) || ui.em * 12;
      const side = ui.vw - 2 * Math.max(16, ui.em * 1.5), room = Math.min(ui.vh - ui.em * (ui.vw < 560 ? 19 : 17), ui.vh - reserve - ui.em * (ui.vw < 560 ? 6.8 : 6.2));
      w = Math.round(Math.max(200, Math.min(side, room / 0.8, ui.em * 52)));
    } else {
      w = Math.min(ui.vw * 0.36, ui.em * 21);
      w = Math.min(w, (ui.vh * 0.40) / 0.8);
      w = Math.round(Math.max(140, Math.min(600, w)));
    }
    const h = Math.round(w * 0.8);
    if (w === this.W && h === this.H) return;
    this.W = w; this.H = h;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`;
    this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
    this.node.style.width = `${w}px`;
    this.base.clear(); this.nextAt = 0; this.sig = ''; this.shipKey = '';
  }

  _places() {
    const reg = this.app.registry.list('place');
    if (reg.length >= 3) {
      return reg.map((e) => { e.getPosition(0, _p); return { name: labelName(e), x: _p.x, z: _p.z, rank: placeRank(e), r: e.radius || 200 }; });
    }
    return FALLBACK_PLACES.map((p) => { const w = toWorld(p.lat, p.lon); return { name: p.name, x: w.x, z: w.z, rank: p.rank, r: 300 }; });
  }

  /** Static chart for a view (relief, coast, graticule, names, scale bar). */
  _buildBase(vi) {
    const view = CHART_VIEWS[vi], rect = view.rect, W = this.canvas.width, H = this.canvas.height, dpr = this.dpr;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    let g = c.getContext('2d');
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
    // The 1941 coast as vectors when it has loaded: sea and land are shaded separately and the land is clipped to the coast
    // polygons, so the shoreline is a clean line at any chart scale; otherwise land / sea follow the raster mask pixel by pixel.
    const lod = this.coast ? (view.raster === 'harbor' ? this.coast.harbor : this.coast.island) : null;
    const img = g.createImageData(W, H), d = img.data;
    const landImg = lod ? g.createImageData(W, H) : null, ld = landImg ? landImg.data : null;
    const exag = view.id === 'row' ? 7 : view.id === 'harbor' ? 9 : view.id === 'island' ? 2.6 : 5;
    const { seaDeep, seaShelf, landLow, landHigh } = CHART;
    const up = (v) => (v > 0 ? v : 0);
    for (let j = 0; j < H; j++) {
      for (let i = 0; i < W; i++) {
        const k = j * W + i, o = k * 4, h = hgt[k];
        if (lod || wat[k]) {
          const t = Math.min(1, Math.max(0, -h / 120));            // shelf -> deep
          const s = 1 - Math.pow(t, 0.5);
          d[o] = lerp(seaDeep[0], seaShelf[0], s); d[o + 1] = lerp(seaDeep[1], seaShelf[1], s); d[o + 2] = lerp(seaDeep[2], seaShelf[2], s); d[o + 3] = 255;
        }
        if (lod || !wat[k]) {
          const hl = up(hgt[j * W + Math.max(0, i - 1)]), hr = up(hgt[j * W + Math.min(W - 1, i + 1)]);
          const hu = up(hgt[Math.max(0, j - 1) * W + i]), hd = up(hgt[Math.min(H - 1, j + 1) * W + i]);
          const nx = -((hr - hl) / (2 * mx)) * exag, nz = -((hd - hu) / (2 * mz)) * exag;
          const inv = 1 / Math.sqrt(nx * nx + 1 + nz * nz);
          const shade = (nx * -0.5 + 0.7 + nz * -0.5) * inv / 0.99;   // light from the north-west, 45 deg up
          const e = Math.pow(Math.min(1, Math.max(0, h / 1100)), 0.6);
          const lum = 0.62 + 0.62 * (shade - 0.7);
          let r = lerp(landLow[0], landHigh[0], e) * lum, gg = lerp(landLow[1], landHigh[1], e) * lum, b = lerp(landLow[2], landHigh[2], e) * lum;
          if (ld) { ld[o] = r; ld[o + 1] = gg; ld[o + 2] = b; ld[o + 3] = 255; }
          else {
            // coastline: land pixel touching water
            if (wat[j * W + Math.max(0, i - 1)] || wat[j * W + Math.min(W - 1, i + 1)] || wat[Math.max(0, j - 1) * W + i] || wat[Math.min(H - 1, j + 1) * W + i]) { r = lerp(r, 236, 0.55); gg = lerp(gg, 230, 0.55); b = lerp(b, 214, 0.55); }
            d[o] = r; d[o + 1] = gg; d[o + 2] = b; d[o + 3] = 255;
          }
        }
      }
    }
    g.putImageData(img, 0, 0);

    const X = (x) => ((x - rect.x0) / (rect.x1 - rect.x0)) * W, Z = (z) => ((z - rect.z0) / (rect.z1 - rect.z0)) * H;
    const em = Math.max(9, Math.min(13, this.W / 26)) * dpr;
    if (lod) {
      const path = new Path2D(), pad = 40 * mx;
      for (const r of lod.rings) {
        // skip rings that lie wholly outside the chart
        let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
        for (let n = 0; n < r.length; n += 2) { if (r[n] < x0) x0 = r[n]; if (r[n] > x1) x1 = r[n]; if (r[n + 1] < z0) z0 = r[n + 1]; if (r[n + 1] > z1) z1 = r[n + 1]; }
        if (x1 < rect.x0 - pad || x0 > rect.x1 + pad || z1 < rect.z0 - pad || z0 > rect.z1 + pad) continue;
        path.moveTo(X(r[0]), Z(r[1]));
        for (let n = 2; n < r.length; n += 2) path.lineTo(X(r[n]), Z(r[n + 1]));
        path.closePath();
      }
      // the stroke is drawn first and the land painted over its inner half: outlines of piers where they stand on the shore disappear
      g.lineJoin = 'round'; g.strokeStyle = CHART.coastLine; g.lineWidth = (view.id === 'approach' ? 1.4 : 2.2) * dpr; g.stroke(path);
      const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
      tmp.getContext('2d').putImageData(landImg, 0, 0);
      g.save(); g.clip(path, 'nonzero'); g.drawImage(tmp, 0, 0); g.restore();
    }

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

    // place names (ranked, no overlaps) on a layer of their own, drawn over the ship and aircraft marks (_draw): a hull moored
    // next to a name must not eat its first letters ("BATTLESHIP ROW" sits right on the Row)
    // names by rank: the island chart shows the major places, the harbor chart adds the working areas; minor points only on the expanded chart
    const nc = (c.names = document.createElement('canvas')); nc.width = W; nc.height = H;
    const bg = g;
    g = nc.getContext('2d');
    const maxRank = view.id === 'island' ? (this.big ? 2 : 1) : view.id === 'row' ? 3 : (this.big ? 3 : 2);
    const names = this._places().filter((p) => p.rank <= maxRank && p.x > rect.x0 && p.x < rect.x1 && p.z > rect.z0 && p.z < rect.z1).sort((a, b) => a.rank - b.rank || a.name.length - b.name.length);
    const boxes = [];
    const maxNames = view.id === 'approach' ? 0 : Math.round(this.W / (this.big ? 34 : 38));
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
    g = bg;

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
    const h = CHART_VIEWS[2].rect, i = CHART_VIEWS[1].rect, r = CHART_VIEWS[3] && CHART_VIEWS[3].rect;
    if (r && cam.x > r.x0 - 200 && cam.x < r.x1 + 200 && cam.z > r.z0 - 200 && cam.z < r.z1 + 200 && cam.y < 1500) return 3;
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
      if (info.range > 0) {
        // the range ring only where it crosses the chart; dashes only while the circle is small (dashing a circle thousands of
        // pixels across costs milliseconds in a software rasteriser and nothing of it would be seen)
        const R = info.range * scale, W = this.canvas.width, H = this.canvas.height;
        const dc = Math.hypot(px - W / 2, pz - H / 2), half = Math.hypot(W, H) / 2;
        if (Math.abs(dc - R) < half && R < 6000 * dpr) {
          const dashed = R < 1200 * dpr;
          if (dashed) g.setLineDash([4 * dpr, 4 * dpr]); else g.globalAlpha = 0.55;
          g.beginPath();
          if (dashed) g.arc(px, pz, R, 0, Math.PI * 2);
          else { const a0 = Math.atan2(H / 2 - pz, W / 2 - px), da = Math.min(Math.PI, (half / R) * 1.2); g.arc(px, pz, R, a0 - da, a0 + da); }   // just the visible arc
          g.stroke(); g.setLineDash([]); g.globalAlpha = 1;
        }
      }
      if (Number.isFinite(info.sweep) && px > -this.canvas.width && px < 2 * this.canvas.width && pz > -this.canvas.height && pz < 2 * this.canvas.height) {
        const a = info.sweep * Math.PI / 180, len = Math.min(info.range > 0 ? info.range * scale : this.canvas.width, 3 * this.canvas.width);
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

  /** Draw the ships that are moored for good (live = false) or those that can move (live = true). */
  _ships(g, ships, t, rect, scale, live) {
    const dpr = this.dpr, cell = 7 * dpr, cells = this._shipCells || (this._shipCells = new Map());
    cells.clear();
    for (let i = 0; i < ships.length; i++) {
      const e = ships[i];
      const mover = !!(e.moves || e.track) || (e.moves == null && e.track == null && !!e.getVelocity && !e.model);
      if (mover !== live) continue;
      try { if (e.isActive && !e.isActive(t)) continue; e.getPosition(t, _p); } catch (err) { continue; }
      if (_p.x < rect.x0 || _p.x > rect.x1 || _p.z < rect.z0 || _p.z > rect.z1) continue;
      const px = (_p.x - rect.x0) * scale, pz = (_p.z - rect.z0) * scale, len = (e.length || (e.radius || 50) * 2) * scale;
      const col = (SIDES[e.side] || SIDES.none).chart;
      if (len >= 5 * dpr) {
        let hd = 0, lost = false;
        try {
          const st = typeof e.state === 'function' ? e.state(t) : null;
          if (st) lost = st.afloat === false || (st.capsized || 0) > 0.5;
          if (st && Number.isFinite(st.heading)) hd = st.heading;
          else if (e.getQuaternion) { e.getQuaternion(t, this._q || (this._q = new THREE.Quaternion())); _v.set(0, 0, -1).applyQuaternion(this._q); hd = Math.atan2(_v.x, -_v.z) * 180 / Math.PI; }
        } catch (err) { hd = 0; }
        const wdt = Math.max(1.6 * dpr, (e.beam || 20) * scale);
        g.save(); g.translate(px, pz); g.rotate(hd * Math.PI / 180);
        g.beginPath();
        g.moveTo(0, -len / 2); g.lineTo(wdt / 2, -len / 4); g.lineTo(wdt / 2, len / 2); g.lineTo(-wdt / 2, len / 2); g.lineTo(-wdt / 2, -len / 4); g.closePath();
        if (lost) { g.strokeStyle = col; g.lineWidth = dpr; g.globalAlpha = 0.8; g.stroke(); g.globalAlpha = 1; } else { g.fillStyle = col; g.fill(); }
        g.restore();
      } else {
        const ck = `${e.side}|${Math.floor(px / cell)}|${Math.floor(pz / cell)}`;
        const k = cells.get(ck);
        if (k) { k.n++; k.x += px; k.y += pz; } else cells.set(ck, { n: 1, x: px, y: pz, col });
      }
    }
    for (const k of cells.values()) {
      const sz = (1.6 + Math.min(3.2, Math.log2(k.n + 1) * 0.9)) * dpr;
      g.fillStyle = k.col; g.fillRect(k.x / k.n - sz / 2, k.y / k.n - sz / 2, sz, sz);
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

    // ---- ships: moored ones from the cached layer, the rest live ----
    const ships = app.registry.list('ship');
    // the cached layer shows the moored ships as they are at the START of the current 30 s bucket, whenever the bucket was
    // entered: the same sim time always gives the same chart (stateless rule)
    const tb = Math.floor(t / 30) * 30;
    const key = `${vi}|${W}|${tb}|${ships.length}`;
    if (key !== this.shipKey) {
      this.shipKey = key;
      if (!this.shipLayer) this.shipLayer = document.createElement('canvas');
      const L = this.shipLayer;
      if (L.width !== W || L.height !== H) { L.width = W; L.height = H; }
      const lg = L.getContext('2d');
      lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, W, H);
      this._ships(lg, ships, tb, rect, scale, false);
    }
    g.drawImage(this.shipLayer, 0, 0);
    this._ships(g, ships, t, rect, scale, true);

    // ---- aircraft: one chevron per air unit (fixtures without units: one per cluster of flights) ----
    const cells = this._cells || (this._cells = new Map());
    cells.clear();
    const groups = app.registry.list('group');
    let units = 0;
    g.lineJoin = 'miter';
    const chevron = (px, pz, a, n, col) => {
      const sz = (2.6 + Math.min(4.5, Math.sqrt(n) * 0.85)) * dpr;
      g.save(); g.translate(px, pz); g.rotate(a);
      g.fillStyle = col; g.strokeStyle = 'rgba(6,8,10,0.8)'; g.lineWidth = dpr * 0.8;
      g.beginPath(); g.moveTo(0, -sz * 1.25); g.lineTo(sz * 0.85, sz * 0.9); g.lineTo(0, sz * 0.35); g.lineTo(-sz * 0.85, sz * 0.9); g.closePath(); g.fill(); g.stroke();
      g.restore();
    };
    for (let i = 0; i < groups.length; i++) {
      const u = groups[i];
      if (!isAirUnit(u)) continue;
      units++;
      try { if (u.isActive && !u.isActive(t)) continue; u.getPosition(t, _p); } catch (err) { continue; }
      if (!inside(_p.x, _p.z) || _p.y < 3) continue;                    // still on deck / on the ground
      let a = 0;
      try { if (u.getVelocity) { u.getVelocity(t, _v); if (_v.x * _v.x + _v.z * _v.z > 1) a = Math.atan2(_v.x, -_v.z); } } catch (err) { a = 0; }
      chevron(X(_p.x), Z(_p.z), a, unitMembers(u).length || 1, (SIDES[u.side] || SIDES.none).chart);
    }
    if (!units) {
      const plan = app.plan, flights = plan && Array.isArray(plan.flights) ? plan.flights : app.registry.list('aircraft');
      const acell = 13 * dpr;
      for (let i = 0; i < flights.length; i++) {
        const f = flights[i];
        try { if (f.isActive && !f.isActive(t)) continue; f.getPosition(t, _p); } catch (err) { continue; }
        if (!inside(_p.x, _p.z)) continue;
        const px = X(_p.x), pz = Z(_p.z);
        const ck = `${f.side}|${Math.floor(px / acell)}|${Math.floor(pz / acell)}`;
        const k = cells.get(ck);
        if (k) { k.n++; k.x += px; k.y += pz; } else cells.set(ck, { n: 1, x: px, y: pz, col: (SIDES[f.side] || SIDES.none).chart, f });
      }
      for (const k of cells.values()) {
        let a = 0;
        try { if (k.f.getVelocity) { k.f.getVelocity(t, _v); if (_v.x * _v.x + _v.z * _v.z > 1) a = Math.atan2(_v.x, -_v.z); } } catch (err) { a = 0; }
        chevron(k.x / k.n, k.y / k.n, a, k.n, k.col);
      }
    }

    // ---- place names over the marks ----
    if (base.names) g.drawImage(base.names, 0, 0);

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

  /** snap: sim time jumped this frame - redraw now and take the automatic chart scale without the usual half-second delay. */
  update(app, show, snap) {
    setClass(this.node, 'ph-on', show);
    if (!show) return;
    if (!this.W) this.resize();
    if (snap) { this.nextAt = 0; this.autoSince = -1e9; }
    if (ui.clock < this.nextAt && !ui.instant) return;
    // 10 Hz while the camera turns or time runs fast; 5 Hz otherwise (at 1x nothing on a chart moves a pixel in 0.2 s)
    const pc = this.proj.cam, pf = this.proj.fwd, lc = this._lastCam || (this._lastCam = { x: 0, y: 0, z: 0, fx: 0, fz: 0 });
    const turned = Math.abs(pf.x - lc.fx) + Math.abs(pf.z - lc.fz) > 0.004 || Math.abs(pc.x - lc.x) + Math.abs(pc.z - lc.z) + Math.abs(pc.y - lc.y) > 40;
    lc.x = pc.x; lc.y = pc.y; lc.z = pc.z; lc.fx = pf.x; lc.fz = pf.z;
    this.nextAt = ui.clock + (turned || Math.abs(app.time.simRate) > 5 || app.time.mode !== 'explore' ? REDRAW : REDRAW * 2);
    // automatic chart scale with a little hysteresis
    const auto = this._autoView(this.proj.cam);
    if (auto !== this.autoView) { this.autoView = auto; this.autoSince = ui.clock; }
    const want = this.manual >= 0 ? this.manual : (ui.clock - this.autoSince > 0.5 || ui.instant || !this._drawn ? this.autoView : this.view);
    if (want !== this.view) this.view = want;
    this._drawn = true;
    setText(this.title, CHART_VIEWS[this.view].title);
    setClass(this.node, 'ph-map-manual', this.manual >= 0);
    // nothing moved since the last redraw (paused, camera still): keep the picture
    const c = this.proj.cam, f = this.proj.fwd, radar = app.getSystem('radar');
    const sig = `${app.time.sim.toFixed(1)}|${Math.round(c.x)},${Math.round(c.y)},${Math.round(c.z)}|${f.x.toFixed(3)},${f.z.toFixed(3)},${f.y.toFixed(2)}|${this.view}|${this.W}|${ui.selectedId || ''}|${app.registry.byId.size}|${radar && radar.overlayFlags ? 1 : 0}`;
    if (sig === this.sig) return;
    this.sig = sig;
    this._draw(app);
  }
}
