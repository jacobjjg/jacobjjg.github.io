// Radar system - the operator's display as a HUD inset: the SCR-270's 5-inch A-scope (range along a horizontal
// time base, echoes as vertical pips) with the range dial and azimuth reading, and optionally the plotting sheet.
// Canvas 2D; a pure function of sim time through logic.scopeState(t).  Nothing is created or drawn while hidden.
import { hash3 } from '../../core/math.js';
import { fmtClock } from '../../core/timeutil.js';
import { MILE, DEG } from '../../core/geo.js';

const NOISE_HZ = 18;          // trace "frames" per sim second (grass and flutter change at this rate)
const TRACE_MI = 150;

/** gaussian-ish hash noise in [-1, 1] */
const hn = (i, j, k) => hash3(i, j, k) + hash3(i + 7919, j, k) - 1;

export function createScope(app, logic) {
  const st = { visible: false, x: 24, y: 24, size: 260, board: false, opacity: 1, anchor: 'tl' };
  let root = null, cv = null, ctx = null, layerPanel = null, layerGlass = null, layerBoard = null;
  let built = '', lastKey = '', dpr = 1, S = 260, W = 0, H = 0;
  let landCache = null;

  function px(v, ref) { return v > 1 ? v : v * ref; }

  function layout() {
    const vw = app.hud ? app.hud.clientWidth || window.innerWidth : window.innerWidth, vh = app.hud ? app.hud.clientHeight || window.innerHeight : window.innerHeight;
    S = Math.round(px(st.size, vh));
    const panelH = Math.round(S * 1.24);
    W = st.board ? S * 2 + Math.round(S * 0.06) : S; H = panelH;
    let x = px(st.x, vw), y = px(st.y, vh);
    if (st.anchor.includes('r')) x = vw - x - W;
    if (st.anchor.includes('b')) y = vh - y - H;
    if (st.anchor === 'c') { x = px(st.x, vw) - W / 2; y = px(st.y, vh) - H / 2; }
    dpr = Math.min(2, window.devicePixelRatio || 1);
    root.style.left = `${Math.round(x)}px`; root.style.top = `${Math.round(y)}px`;
    root.style.width = `${W}px`; root.style.height = `${H}px`;
    root.style.opacity = String(st.opacity);
    const key = `${S}|${st.board}|${dpr}`;
    if (key !== built) {
      built = key;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
      cv.style.width = `${W}px`; cv.style.height = `${H}px`;
      buildLayers();
      lastKey = '';
    }
  }

  function ensure() {
    if (root || !app.hud) return !!root;
    root = document.createElement('div');
    root.className = 'radar-scope';
    root.style.cssText = 'position:absolute;pointer-events:none;filter:drop-shadow(0 6px 18px rgba(0,0,0,0.55));';
    cv = document.createElement('canvas');
    cv.style.display = 'block';
    root.appendChild(cv);
    ctx = cv.getContext('2d');
    app.hud.appendChild(root);
    return true;
  }

  const mk = (w, h) => { const c = document.createElement('canvas'); c.width = Math.round(w * dpr); c.height = Math.round(h * dpr); const g = c.getContext('2d'); g.scale(dpr, dpr); return [c, g]; };

  // geometry of the tube inside the panel (CSS px, panel-local)
  const geo = () => ({ cx: S * 0.5, cy: S * 0.485, R: S * 0.385, x0: S * 0.5 - S * 0.295, x1: S * 0.5 + S * 0.295, yb: S * 0.485 + S * 0.115, full: S * 0.37 });

  function buildLayers() {
    const g0 = geo();
    // ---- panel: crackle-black steel, bezel, engraved legends -------------------------------------
    let c, g;
    [c, g] = mk(S, H); layerPanel = c;
    const rr = (x, y, w, h, r) => { g.beginPath(); g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r); g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); };
    const grad = g.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#1d1e1c'); grad.addColorStop(1, '#121312');
    rr(0.5, 0.5, S - 1, H - 1, S * 0.035); g.fillStyle = grad; g.fill();
    // crackle finish: deterministic speckle
    for (let i = 0; i < S * 5; i++) {
      const x = hash3(i, 1, 9) * S, y = hash3(i, 2, 9) * H, a = hash3(i, 3, 9);
      g.fillStyle = a > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.22)';
      g.fillRect(x, y, 1 + a * 1.4, 1 + hash3(i, 4, 9) * 1.4);
    }
    g.strokeStyle = 'rgba(255,255,255,0.10)'; g.lineWidth = 1; rr(0.5, 0.5, S - 1, H - 1, S * 0.035); g.stroke();
    // corner screws
    for (const [sx, sy] of [[0.06, 0.05], [0.94, 0.05], [0.06, 0.955], [0.94, 0.955]]) {
      const x = sx * S, y = sy * H, r = S * 0.016;
      g.beginPath(); g.arc(x, y, r, 0, 7); g.fillStyle = '#3b3c38'; g.fill();
      g.strokeStyle = 'rgba(0,0,0,0.7)'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(x - r * 0.7, y - r * 0.3); g.lineTo(x + r * 0.7, y + r * 0.3); g.stroke();
    }
    // bezel
    const bz = g.createRadialGradient(g0.cx, g0.cy, g0.R * 0.98, g0.cx, g0.cy, g0.R * 1.17);
    bz.addColorStop(0, '#050505'); bz.addColorStop(0.25, '#2c2d2a'); bz.addColorStop(0.6, '#4a4b46'); bz.addColorStop(1, '#161715');
    g.beginPath(); g.arc(g0.cx, g0.cy, g0.R * 1.17, 0, 7); g.fillStyle = bz; g.fill();
    // tube face
    const tf = g.createRadialGradient(g0.cx, g0.cy - g0.R * 0.1, g0.R * 0.05, g0.cx, g0.cy, g0.R);
    tf.addColorStop(0, '#0b1a12'); tf.addColorStop(0.7, '#07120c'); tf.addColorStop(1, '#020604');
    g.beginPath(); g.arc(g0.cx, g0.cy, g0.R, 0, 7); g.fillStyle = tf; g.fill();
    // legends
    g.fillStyle = 'rgba(214,208,188,0.62)'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.font = `600 ${Math.max(7, S * 0.030)}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
    const sp = (t) => t.split('').join(' ');
    g.fillText(sp('SCR-270-B  ·  OSCILLOSCOPE'), S * 0.5, H * 0.045);
    g.font = `600 ${Math.max(6.5, S * 0.026)}px "Helvetica Neue",Helvetica,Arial,sans-serif`;
    g.fillText(sp('RANGE · MILES'), S * 0.28, H * 0.838);
    g.fillText(sp('AZIMUTH · TRUE'), S * 0.72, H * 0.838);
    // read-out windows
    for (const cxw of [0.28, 0.72]) {
      rr(S * (cxw - 0.15), H * 0.862, S * 0.30, H * 0.085, S * 0.012); g.fillStyle = '#060706'; g.fill();
      g.strokeStyle = 'rgba(255,255,255,0.16)'; g.lineWidth = 1; g.stroke();
    }

    // ---- glass: graticule engraved on the face plate + reflection ------------------------------------
    [c, g] = mk(S, H); layerGlass = c;
    g.save(); g.beginPath(); g.arc(g0.cx, g0.cy, g0.R * 0.995, 0, 7); g.clip();
    g.strokeStyle = 'rgba(190,230,200,0.20)'; g.fillStyle = 'rgba(190,230,200,0.36)'; g.lineWidth = 1;
    g.font = `500 ${Math.max(6, S * 0.027)}px "Helvetica Neue",Helvetica,Arial,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'top';
    const ys = g0.yb + S * 0.035;
    g.beginPath(); g.moveTo(g0.x0, ys); g.lineTo(g0.x1, ys); g.stroke();
    for (let mi = 0; mi <= TRACE_MI; mi += 10) {
      const x = g0.x0 + (mi / TRACE_MI) * (g0.x1 - g0.x0), big = mi % 50 === 0;
      g.beginPath(); g.moveTo(Math.round(x) + 0.5, ys); g.lineTo(Math.round(x) + 0.5, ys + (big ? S * 0.03 : S * 0.016)); g.stroke();
      if (big) g.fillText(String(mi), x, ys + S * 0.036);
    }
    // reflection of the van's window on the curved glass, very faint
    const rf = g.createLinearGradient(g0.cx - g0.R, g0.cy - g0.R, g0.cx + g0.R * 0.2, g0.cy + g0.R * 0.2);
    rf.addColorStop(0, 'rgba(255,255,255,0.075)'); rf.addColorStop(0.45, 'rgba(255,255,255,0.012)'); rf.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = rf; g.beginPath(); g.ellipse(g0.cx - g0.R * 0.25, g0.cy - g0.R * 0.42, g0.R * 0.62, g0.R * 0.34, -0.5, 0, 7); g.fill();
    g.restore();
    // inner shadow at the rim of the tube
    const rim = g.createRadialGradient(g0.cx, g0.cy, g0.R * 0.80, g0.cx, g0.cy, g0.R);
    rim.addColorStop(0, 'rgba(0,0,0,0)'); rim.addColorStop(1, 'rgba(0,0,0,0.62)');
    g.beginPath(); g.arc(g0.cx, g0.cy, g0.R, 0, 7); g.fillStyle = rim; g.fill();

    if (st.board) buildBoard();
  }

  // ---- plotting sheet --------------------------------------------------------------------------------
  const board = () => { const bx = S + Math.round(S * 0.06); return { bx, w: S, h: H, ox: bx + S * 0.5, oy: H * 0.80, k: (H * 0.715) / (TRACE_MI * MILE) }; };
  function landCells() {
    if (landCache) return landCache;
    landCache = [];
    const h = app.height; if (!h || !h.raster || !h.raster('island')) return landCache;
    const r = h.raster('island').rect, nx = 150, nz = 120;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = r.x0 + ((i + 0.5) / nx) * (r.x1 - r.x0), z = r.z0 + ((j + 0.5) / nz) * (r.z1 - r.z0);
      if (!h.isWater(x, z) && h.at(x, z) > 0.5) landCache.push(x, z);
    }
    landCache.cell = [(r.x1 - r.x0) / nx, (r.z1 - r.z0) / nz];
    return landCache;
  }
  function buildBoard() {
    const b = board(), O = logic.opana.pos;
    const [c, g] = mk(W, H); layerBoard = c;
    // paper
    const pg = g.createLinearGradient(b.bx, 0, b.bx + b.w, b.h);
    pg.addColorStop(0, '#d9d0b6'); pg.addColorStop(1, '#c9bf9f');
    g.fillStyle = pg; g.fillRect(b.bx, 0, b.w, b.h);
    for (let i = 0; i < S * 3; i++) { g.fillStyle = hash3(i, 5, 2) > 0.5 ? 'rgba(90,70,40,0.045)' : 'rgba(255,250,235,0.06)'; g.fillRect(b.bx + hash3(i, 1, 2) * b.w, hash3(i, 2, 2) * b.h, 1 + hash3(i, 3, 2) * 2, 1 + hash3(i, 4, 2) * 2); }
    g.save(); g.beginPath(); g.rect(b.bx, 0, b.w, b.h); g.clip();
    // Oahu, as the map under the overlay
    const land = landCells();
    if (land.length) {
      g.fillStyle = 'rgba(96,84,58,0.30)';
      const cw = Math.max(1, land.cell[0] * b.k + 0.6), ch = Math.max(1, land.cell[1] * b.k + 0.6);
      for (let i = 0; i < land.length; i += 2) g.fillRect(b.ox + (land[i] - O.x) * b.k - cw / 2, b.oy + (land[i + 1] - O.z) * b.k - ch / 2, cw, ch);
    }
    // range arcs and true-bearing rays printed on the overlay
    g.strokeStyle = 'rgba(52,62,84,0.42)'; g.fillStyle = 'rgba(52,62,84,0.78)'; g.lineWidth = 0.7;
    g.font = `${Math.max(6, S * 0.027)}px "Courier New",Courier,monospace`; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (const ring of logic.rings) {
      g.beginPath(); g.arc(b.ox, b.oy, ring.radiusM * b.k, 0, 7); g.stroke();
      const a = -27 * DEG; g.fillText(String(ring.rangeMi), b.ox + Math.sin(a) * ring.radiusM * b.k + 2, b.oy - Math.cos(a) * ring.radiusM * b.k);
    }
    for (let br = 0; br < 360; br += 10) {
      const major = br % 30 === 0, r0 = 25 * MILE * b.k * (major ? 0.25 : 1), r1 = 150 * MILE * b.k;
      g.strokeStyle = br === 0 ? 'rgba(52,62,84,0.8)' : major ? 'rgba(52,62,84,0.36)' : 'rgba(52,62,84,0.18)';
      g.beginPath(); g.moveTo(b.ox + Math.sin(br * DEG) * r0, b.oy - Math.cos(br * DEG) * r0); g.lineTo(b.ox + Math.sin(br * DEG) * r1, b.oy - Math.cos(br * DEG) * r1); g.stroke();
    }
    g.textAlign = 'center';
    for (const br of [330, 340, 350, 0, 10, 20, 30]) { const r = 157 * MILE * b.k; g.fillText(String(br).padStart(3, '0'), b.ox + Math.sin(br * DEG) * r, b.oy - Math.cos(br * DEG) * r); }
    // station
    g.fillStyle = 'rgba(30,30,30,0.9)'; g.beginPath(); g.arc(b.ox, b.oy, 2.2, 0, 7); g.fill();
    g.restore();
    g.fillStyle = 'rgba(40,36,28,0.86)'; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
    g.font = `700 ${Math.max(7, S * 0.033)}px "Courier New",Courier,monospace`;
    g.fillText('STATION OPANA   7 DEC 41', b.bx + S * 0.05, H * 0.955);
    g.font = `${Math.max(6, S * 0.026)}px "Courier New",Courier,monospace`;
    g.fillText('RANGE STATUTE MILES - AZIMUTH TRUE', b.bx + S * 0.05, H * 0.983);
    g.strokeStyle = 'rgba(40,30,10,0.35)'; g.lineWidth = 1; g.strokeRect(b.bx + 0.5, 0.5, b.w - 1, b.h - 1);
  }

  // ---- the trace -------------------------------------------------------------------------------------
  const amps = [new Float32Array(1), new Float32Array(1), new Float32Array(1)];
  function traceInto(out, n, s, k) {
    const az = s.azimuthDeg;
    for (let i = 0; i < n; i++) {
      const r = (i / (n - 1)) * TRACE_MI;
      // transmitter pulse and its ringing
      let a = r < 1.4 ? 1.2 : 1.2 * Math.exp(-(r - 1.4) / 0.9);
      // permanent echoes (shimmering a little)
      if (r < 26) a += logic.clutterAt(r, az) * (0.9 + 0.1 * hn(i, k, 31));
      // echoes: soft-limited pips with a ragged, dancing top
      for (let e = 0; e < s.echoes.length; e++) {
        const ec = s.echoes[e], d = r - ec.rangeMi, sig = 0.75 + ec.depthMi * 0.42;
        if (d < -5 * sig || d > 5 * sig) continue;
        let gsum = 0;
        for (let j = 0; j < 4; j++) {
          const off = (hash3(j, 77, e) - 0.5) * ec.depthMi, wj = 0.55 + 0.9 * hash3(j, k, 91 + e);
          const q = (d - off) / (sig * 0.6); gsum += wj * Math.exp(-q * q);
        }
        a += 1 - Math.exp(-ec.drive * (0.75 + 0.5 * hash3(k, 5, e)) * gsum * 0.62);
      }
      // receiver noise: "grass"
      const nse = Math.abs(hn(i, k, 3));
      a += 0.012 + 0.05 * nse * nse + 0.018 * Math.abs(hn(i >> 1, k, 4));
      out[i] = a > 1.06 ? 1.06 : a;
    }
  }

  function draw(t) {
    const s = logic.scopeState(t);
    const k = Math.floor(t * NOISE_HZ);
    const made = st.board ? logic.getPlots(t).length : 0;
    const key = s.onAir ? `${k}` : `off|${Math.round(s.azimuthDeg)}|${made}`;
    if (key === lastKey) return false;
    lastKey = key;
    const g0 = geo();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(layerPanel, 0, 0, S, H);

    if (s.onAir) {
      ctx.save();
      ctx.beginPath(); ctx.arc(g0.cx, g0.cy, g0.R * 0.985, 0, 7); ctx.clip();
      const n = Math.max(64, Math.round((g0.x1 - g0.x0) * Math.min(dpr, 1.5)));
      for (let f = 2; f >= 0; f--) {
        if (amps[f].length !== n) amps[f] = new Float32Array(n);
        traceInto(amps[f], n, s, k - f);
      }
      ctx.globalCompositeOperation = 'lighter';
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      const path = (arr) => {
        ctx.beginPath();
        ctx.moveTo(g0.x0 - S * 0.04, g0.yb);
        for (let i = 0; i < n; i++) ctx.lineTo(g0.x0 + (i / (n - 1)) * (g0.x1 - g0.x0), g0.yb - arr[i] * g0.full);
        ctx.lineTo(g0.x1 + S * 0.05, g0.yb - 0.02 * g0.full);
      };
      // afterglow of the two previous sweeps, then the live trace: halo, body, white-hot core
      path(amps[2]); ctx.strokeStyle = 'rgba(40,190,90,0.14)'; ctx.lineWidth = S * 0.008; ctx.stroke();
      path(amps[1]); ctx.strokeStyle = 'rgba(50,215,100,0.26)'; ctx.lineWidth = S * 0.0065; ctx.stroke();
      path(amps[0]);
      ctx.strokeStyle = 'rgba(40,220,95,0.16)'; ctx.lineWidth = S * 0.017; ctx.stroke();
      ctx.strokeStyle = 'rgba(90,255,140,0.70)'; ctx.lineWidth = S * 0.0058; ctx.stroke();
      ctx.strokeStyle = 'rgba(225,255,225,0.92)'; ctx.lineWidth = Math.max(0.7, S * 0.0024); ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
      // hairline the operator lays on the pip (a fine wire in front of the tube)
      if (s.hairlineMi != null) {
        const x = g0.x0 + (s.hairlineMi / TRACE_MI) * (g0.x1 - g0.x0);
        ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, g0.cy - g0.R); ctx.lineTo(x, g0.cy + g0.R); ctx.stroke();
        ctx.strokeStyle = 'rgba(210,255,215,0.30)'; ctx.lineWidth = 0.6; ctx.beginPath(); ctx.moveTo(x + 1, g0.cy - g0.R); ctx.lineTo(x + 1, g0.cy + g0.R); ctx.stroke();
      }
      ctx.restore();
    }
    ctx.drawImage(layerGlass, 0, 0, S, H);

    // read-outs: the mechanical range dial and the azimuth scale
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.font = `700 ${Math.round(S * 0.066)}px "Courier New",Courier,monospace`;
    const lit = s.onAir ? 'rgba(255,214,150,0.94)' : 'rgba(255,214,150,0.28)';
    ctx.fillStyle = lit;
    ctx.fillText(s.dialMi == null ? '- - -' : String(s.dialMi).padStart(3, '0'), S * 0.28, H * 0.907);
    ctx.fillText(`${String(Math.round(s.readoutAzDeg != null ? s.readoutAzDeg : s.azimuthDeg) % 360).padStart(3, '0')}°`, S * 0.72, H * 0.907);

    if (st.board && layerBoard) {
      const b = board(), O = logic.opana.pos;
      ctx.drawImage(layerBoard, 0, 0, W, H);
      ctx.save(); ctx.beginPath(); ctx.rect(b.bx, 0, b.w, b.h); ctx.clip();
      // range arm pivoted on the station, laid along the antenna azimuth
      const az = s.azimuthDeg * DEG, L = 152 * MILE * b.k;
      ctx.strokeStyle = 'rgba(120,96,48,0.55)'; ctx.lineWidth = Math.max(2, S * 0.012);
      ctx.beginPath(); ctx.moveTo(b.ox, b.oy); ctx.lineTo(b.ox + Math.sin(az) * L, b.oy - Math.cos(az) * L); ctx.stroke();
      ctx.strokeStyle = 'rgba(40,30,10,0.55)'; ctx.lineWidth = 0.6;
      ctx.beginPath(); ctx.moveTo(b.ox, b.oy); ctx.lineTo(b.ox + Math.sin(az) * L, b.oy - Math.cos(az) * L); ctx.stroke();
      // the marks made so far, in pencil, joined track by track
      const plots = logic.getPlots(t);
      ctx.strokeStyle = 'rgba(28,28,34,0.85)'; ctx.fillStyle = 'rgba(28,28,34,0.9)'; ctx.lineWidth = 1.1;
      for (const track of ['scout', 'wave1']) {
        ctx.beginPath(); let started = false;
        for (const p of plots) { if (p.track !== track) continue; const x = b.ox + (p.pos.x - O.x) * b.k, y = b.oy + (p.pos.z - O.z) * b.k; if (started) ctx.lineTo(x, y); else { ctx.moveTo(x, y); started = true; } }
        ctx.stroke();
      }
      ctx.font = `${Math.max(6.5, S * 0.03)}px "Courier New",Courier,monospace`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle';
      for (const p of plots) {
        const x = b.ox + (p.pos.x - O.x) * b.k, y = b.oy + (p.pos.z - O.z) * b.k;
        ctx.globalAlpha = p.timeDoubtful ? 0.55 : 1;
        ctx.beginPath(); ctx.arc(x, y, S * 0.012, 0, 7); ctx.stroke();
        ctx.beginPath(); ctx.arc(x, y, 1, 0, 7); ctx.fill();
        if (p.track === 'wave1') ctx.fillText(p.label, x + S * 0.024, y);
        else if (p.label === '0645') { ctx.textAlign = 'right'; ctx.fillText(p.label, x - S * 0.024, y); ctx.textAlign = 'left'; }
        ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    return true;
  }

  return {
    state: st,
    /** setScope({ visible, x, y, size, board, anchor, opacity }) - see README */
    set(o = {}) {
      for (const k of ['visible', 'x', 'y', 'size', 'board', 'opacity', 'anchor']) if (o[k] !== undefined) st[k] = o[k];
      if (!st.visible) { if (root) root.style.display = 'none'; return st; }
      if (!ensure()) return st;
      root.style.display = '';
      layout();
      lastKey = '';
      return st;
    },
    /** called every frame; draws only when visible and when the picture would change */
    update(t) { if (!st.visible || !root) return false; return draw(t); },
    resize() { if (st.visible && root) { layout(); lastKey = ''; } },
    dispose() { if (root) root.remove(); root = null; },
    get element() { return root; },
  };
}

export const SCOPE_INFO = { noiseHz: NOISE_HZ, traceMi: TRACE_MI, clock: fmtClock };
