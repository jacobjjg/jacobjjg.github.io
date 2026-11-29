// Transport bar (documentary) and explore bar (free time + camera): scrubbers, rate, toggles.
import { T, fmtClock } from '../../core/timeutil.js';
import { el, button, toggle, setText, setClass, setAttr, setIcon, fmtRun } from './dom.js';
import { ui } from './state.js';
import { TIMELINE, MOMENTS, MAJOR_IMPACT_SIZE, SIM_RATES, DOC_RATES } from './constants.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);

/**
 * A scrubber: track + fill + thumb + hover tooltip.  Pointer handlers only record intent; DOM writes
 * happen in frame() (once per frame).  Positions use percentage transforms, so no layout is read per frame.
 */
export class Scrubber {
  constructor({ label, onScrub, tip }) {
    this.onScrub = onScrub; this.tip = tip;
    this.fill = el('div.ph-scrub-fill');
    this.ticks = el('div.ph-scrub-ticks');
    this.track = el('div.ph-scrub-track', null, this.ticks, this.fill);
    this.thumbRail = el('div.ph-scrub-rail', null, el('i.ph-scrub-thumb'));
    this.tipA = el('b'); this.tipB = el('span');
    this.tipBox = el('div.ph-scrub-tip', null, this.tipA, this.tipB);
    this.hoverRail = el('div.ph-scrub-rail.ph-scrub-hover', null, el('i.ph-scrub-hoverline'));
    this.node = el('div.ph-scrub', { attrs: { role: 'slider', tabindex: '0' }, aria: { label, valuemin: '0', valuemax: '100', valuenow: '0' } },
      this.track, this.hoverRail, this.thumbRail, this.tipBox);
    this.u = 0; this.hoverU = -1; this.scrubbing = false; this.pending = null; this.width = 300; this.disabled = false;
    const n = this.node;
    const uOf = (e) => { const r = n.getBoundingClientRect(); this.width = r.width || 1; return clamp01((e.clientX - r.left) / this.width); };
    n.addEventListener('pointerdown', (e) => {
      if (this.disabled || e.button > 0) return;
      try { n.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
      this.scrubbing = true; this.hoverU = this.pending = uOf(e); e.preventDefault(); e.stopPropagation();
    });
    n.addEventListener('pointermove', (e) => { if (this.disabled) return; this.hoverU = uOf(e); if (this.scrubbing) this.pending = this.hoverU; });
    const end = (e) => { if (this.scrubbing) { this.scrubbing = false; this.final = true; } if (e.pointerType !== 'mouse' || e.type === 'pointerleave') this.hoverU = -1; };
    n.addEventListener('pointerup', end); n.addEventListener('pointercancel', end);
    n.addEventListener('pointerleave', (e) => { if (!this.scrubbing) this.hoverU = -1; });
  }
  /** Call once per frame with the current position 0..1. */
  frame(u, valueText) {
    if (this.pending != null) { const p = this.pending; this.pending = null; this.onScrub(p, false); u = p; }
    if (this.final) { this.final = false; this.onScrub(null, true); }
    u = clamp01(u);
    if (Math.abs(u - this.u) > 1e-5 || this._first !== false) {
      this._first = false; this.u = u;
      this.fill.style.transform = `scaleX(${u.toFixed(5)})`;
      this.thumbRail.style.transform = `translateX(${(u * 100).toFixed(3)}%)`;
    }
    if (valueText) { setAttr(this.node, 'aria-valuenow', String(Math.round(u * 100))); setAttr(this.node, 'aria-valuetext', valueText); }
    const h = this.hoverU;
    setClass(this.node, 'ph-scrub-hot', h >= 0);
    setClass(this.node, 'ph-scrubbing', this.scrubbing);
    if (h >= 0 && h !== this._h) {
      this._h = h;
      this.hoverRail.style.transform = `translateX(${(h * 100).toFixed(3)}%)`;
      const lines = this.tip ? this.tip(h) : null;
      if (lines) { setText(this.tipA, lines[0] || ''); setText(this.tipB, lines[1] || ''); }
      const half = Math.min(this.width / 2, ui.em * 7.2);
      const x = Math.min(this.width - half, Math.max(half, h * this.width));
      this.tipBox.style.transform = `translate3d(${x.toFixed(1)}px,0,0) translateX(-50%)`;
    }
  }
}

// ======================================================================================================
// Documentary transport bar
// ======================================================================================================
export class Transport {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    const s = hud.settings;
    this.playBtn = button('ph-play', 'play', 'Play / pause (space)', () => hud.togglePlay());
    this.backBtn = button('ph-skip', 'back10', 'Back 10 seconds (←)', () => hud.skip(-10));
    this.fwdBtn = button('ph-skip', 'fwd10', 'Forward 10 seconds (→)', () => hud.skip(10));
    this.time = el('div.ph-time', { aria: { label: 'Documentary time' } });
    this.chapter = el('button.ph-chapter', { attrs: { type: 'button' }, title: 'Chapters (G)', on: { click: (e) => { e.stopPropagation(); hud.togglePanel('chapters'); } } });
    this.scrub = new Scrubber({
      label: 'Documentary position',
      onScrub: (u, final) => { if (u != null && this.duration > 0) app.seekDoc(u * this.duration); },
      tip: (u) => {
        const t = u * this.duration, ch = this.chapterAt(t);
        return [ch ? ch.title : 'Documentary', fmtRun(t)];
      },
    });
    this.rateBtn = button('ph-rate', null, 'Playback speed ([ ])', () => hud.stepRate(1, true), '1×');
    this.toggles = [
      toggle('', 'captions', 'Subtitles (C)', () => s.get('subtitles'), (v) => s.set('subtitles', v)),
      toggle('ph-opt', 'voice', 'Narration voice', () => s.get('voice'), (v) => s.set('voice', v)),
      toggle('', 'sound', 'Sound', () => s.get('sound'), (v) => s.set('sound', v)),
      toggle('', 'labels', 'Labels (L)', () => s.get('labels'), (v) => s.set('labels', v)),
      toggle('ph-opt', 'map', 'Map (M)', () => hud.mapShown(), () => hud.toggleMap()),
    ];
    this.chaptersBtn = toggle('ph-btn-wide', 'list', 'Chapters (G)', () => hud.panelOpen('chapters'), () => hud.togglePanel('chapters'));
    this.chaptersBtn.appendChild(el('span.ph-btn-text', { text: 'Chapters' }));
    this.exploreBtn = button('ph-btn-wide ph-accent', 'compass', 'Leave the film and explore from this moment', () => hud.exploreFromHere(), 'Explore from here');
    this.node = el('div.ph-transport.ph-barbox', { attrs: { role: 'toolbar' }, aria: { label: 'Documentary controls' } },
      el('div.ph-bar-row.ph-bar-scrubrow', null, this.scrub.node),
      el('div.ph-bar-row', null,
        el('div.ph-bar-group', null, this.backBtn, this.playBtn, this.fwdBtn, this.time, this.chapter),
        el('div.ph-bar-group.ph-bar-right', null,
          this.rateBtn, el('i.ph-sep'), ...this.toggles, el('i.ph-sep'),
          this.chaptersBtn, this.exploreBtn,
          button('ph-opt', 'help', 'Help (?)', () => hud.toggleHelp()),
          button('', 'fullscreen', 'Fullscreen (F)', () => hud.toggleFullscreen()))));
    this.duration = 0; this.chapters = []; this.chKey = '';
  }
  chapterAt(t) {
    let best = null;
    for (const c of this.chapters) if (c.start <= t + 1e-6) best = c; else break;
    return best;
  }
  _syncChapters(director) {
    const chs = director && Array.isArray(director.chapters) ? director.chapters : [];
    const dur = director && Number.isFinite(director.duration) ? director.duration : 0;
    const key = `${dur}|${chs.length}|${chs.length ? chs[chs.length - 1].start : 0}|${chs.length ? chs[0].title : ''}`;
    if (key === this.chKey) return;
    this.chKey = key; this.duration = dur;
    this.chapters = chs.filter((c) => c && Number.isFinite(c.start)).slice().sort((a, b) => a.start - b.start);
    this.scrub.ticks.textContent = '';
    if (dur > 0) for (const c of this.chapters) {
      if (c.start <= 0.5 || c.start >= dur) continue;
      this.scrub.ticks.appendChild(el('i.ph-scrub-tick', { style: { left: `${((c.start / dur) * 100).toFixed(3)}%` } }));
    }
    this.scrub.disabled = !(dur > 0);
    setClass(this.node, 'ph-disabled', !(dur > 0));
  }
  update(app, director, show) {
    setClass(this.node, 'ph-on', show);
    if (!show && !this._wasShown) return;
    this._wasShown = show;
    this._syncChapters(director);
    const t = app.time.doc, dur = this.duration;
    this.scrub.frame(dur > 0 ? t / dur : 0, fmtRun(t));
    setText(this.time, dur > 0 ? `${fmtRun(Math.min(t, dur))} / ${fmtRun(dur)}` : fmtRun(t));
    const ch = this.chapterAt(t);
    setText(this.chapter, ch ? ch.title : '');
    setIcon(this.playBtn._ico, app.time.playing ? 'pause' : 'play');
    setText(this.rateBtn.lastChild, `${app.time.rate}×`);
    for (const b of this.toggles) b.sync();
    this.chaptersBtn.sync();
  }
}

// ======================================================================================================
// Explore bar: sim-time scrubber 03:30 - 10:30 with event ticks + labelled moments, time rate, tools
// ======================================================================================================
export class ExploreBar {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.t0 = T(TIMELINE.start); this.t1 = T(TIMELINE.end);
    const s = hud.settings;
    this.scrub = new Scrubber({
      label: 'Time of day, 7 December 1941',
      onScrub: (u, final) => { if (u != null) app.seekSim(this.t0 + u * (this.t1 - this.t0)); },
      tip: (u) => {
        const t = this.t0 + u * (this.t1 - this.t0);
        let near = null, best = 150;                       // name the moment when hovering within 2.5 minutes of it
        for (const m of this.moments) { const d = Math.abs(m.t - t); if (d < best) { best = d; near = m; } }
        return [near ? near.label : 'Hawaii time', fmtClock(t, true)];
      },
    });
    this.canvas = el('canvas.ph-scrub-canvas', { aria: { hidden: 'true' } });
    this.scrub.track.insertBefore(this.canvas, this.scrub.fill);
    this.momentLayer = el('div.ph-moments');
    this.hours = el('div.ph-hours', { aria: { hidden: 'true' } });
    this.timeline = el('div.ph-timeline', null, this.momentLayer, this.scrub.node, this.hours);

    this.playBtn = button('ph-play', 'pause', 'Run / pause time (space)', () => hud.togglePlay());
    this.rateBtns = SIM_RATES.map((r) => {
      const b = button('ph-seg', null, `Time rate ${r}× ([ ])`, () => { app.time.simRate = r; if (!app.time.playing) app.play(); }, `${r}×`);
      b._rate = r; return b;
    });
    this.rates = el('div.ph-segs', { attrs: { role: 'group' }, aria: { label: 'Time rate' } }, ...this.rateBtns);
    this.gotoBtn = toggle('ph-btn-wide', 'list', 'Go to… (G)', () => hud.panelOpen('goto'), () => hud.togglePanel('goto'));
    this.gotoBtn.appendChild(el('span.ph-btn-text', { text: 'Go to' }));
    // labels: the button opens a small sheet with the master switch and one switch per class
    const sw = (label, key) => {
      const b = el('button.ph-switch', { attrs: { type: 'button', role: 'switch' } }, el('span.ph-switch-label', { text: label }), el('i.ph-switch-knob'));
      b.addEventListener('click', (e) => { e.stopPropagation(); s.toggle(key); });
      b.sync = () => { const v = !!s.get(key); if (b._v !== v) { b._v = v; b.setAttribute('aria-checked', v ? 'true' : 'false'); } };
      return b;
    };
    this.labelSwitches = [sw('All labels', 'labels'), sw('Ships', 'lblShips'), sw('Aircraft', 'lblAircraft'), sw('Places', 'lblPlaces'), sw('People and moments', 'lblPeople')];
    this.labelMenu = el('div.ph-popover.ph-panel', { attrs: { role: 'group' }, aria: { label: 'Label classes' } }, el('div.ph-kicker', { text: 'Labels' }), ...this.labelSwitches);
    this.labelBtn = toggle('', 'labels', 'Labels: choose classes (L switches all)', () => s.get('labels'), () => hud.togglePanel('labels'));
    this.labelWrap = el('div.ph-popwrap', null, this.labelBtn, this.labelMenu);
    this.toggles = [
      toggle('', 'map', 'Map (M)', () => hud.mapShown(), () => hud.toggleMap()),
      toggle('', 'sound', 'Sound', () => s.get('sound'), (v) => s.set('sound', v)),
    ];
    this.docBtn = button('ph-btn-wide ph-accent', 'film', 'Return to the documentary', () => hud.returnToDocumentary(), 'Return to documentary');
    this.node = el('div.ph-explore.ph-barbox', { attrs: { role: 'toolbar' }, aria: { label: 'Explore controls' } },
      hud.ticker ? el('div.ph-bar-row.ph-ticker-row', null, hud.ticker.node) : null,
      el('div.ph-bar-row.ph-bar-scrubrow', null, this.timeline),
      el('div.ph-bar-row', null,
        el('div.ph-bar-group', null, this.playBtn, this.rates, el('i.ph-sep'), this.gotoBtn),
        el('div.ph-bar-group.ph-bar-right', null, this.labelWrap, ...this.toggles, el('i.ph-sep'), this.docBtn,
          button('', 'info', 'Record and reconstruction: what is documented, what is not (I)', () => hud.toggleAbout()),
          button('', 'help', 'Help (?)', () => hud.toggleHelp()),
          button('', 'fullscreen', 'Fullscreen (F)', () => hud.toggleFullscreen()))));
    this.moments = []; this.planKey = null; this.drawnW = 0;
    this._buildHours();
    this._buildMoments(null);
  }

  _buildHours() {
    const span = this.t1 - this.t0;
    for (let h = Math.ceil(this.t0 / 3600); h * 3600 <= this.t1; h++) {
      const u = (h * 3600 - this.t0) / span;
      this.hours.appendChild(el('span.ph-hour', { text: `${String(h).padStart(2, '0')}:00`, style: { left: `${(u * 100).toFixed(3)}%` } }));
    }
  }

  /** Moments: constants, moved onto the plan's own events when the plan has them. */
  _buildMoments(plan) {
    const span = this.t1 - this.t0;
    this.moments = MOMENTS.map((m) => {
      let t = T(m.t), fromPlan = false;
      if (plan && m.plan && Array.isArray(plan.impacts)) { const hit = plan.impacts.find(m.plan); if (hit && Number.isFinite(hit.t)) { t = hit.t; fromPlan = true; } }
      return { ...m, t, u: (t - this.t0) / span, fromPlan };
    }).filter((m) => m.u >= 0 && m.u <= 1);
    this.momentLayer.textContent = '';
    for (const m of this.moments) {
      m.node = el('button.ph-moment', { attrs: { type: 'button' }, title: `${fmtClock(m.t)} — ${m.label}`, style: { left: `${(m.u * 100).toFixed(3)}%` },
        on: { click: (e) => { e.stopPropagation(); this.app.seekSim(m.t - 20); } } },
        el('span.ph-moment-time', { text: fmtClock(m.t) }), el('span.ph-moment-name', { text: m.label }), el('span.ph-moment-short', { text: m.short }));
      this.momentLayer.appendChild(m.node);
    }
    this._layoutMoments();
  }

  /** Stagger the moment flags over two rows (one on small screens); what still collides shrinks to a tick. No layout read. */
  _layoutMoments() {
    const w = Math.max(200, this.scrub.width || ui.vw - ui.em * 4);
    const narrow = ui.vw < 700, rows = narrow || ui.vh < 860 ? 1 : 2;
    const est = (m) => (narrow ? m.short.length * 0.62 : m.label.length * 0.62 + 3.4) * ui.em * 0.66 + ui.em * 1.6;
    const sorted = this.moments.slice().sort((a, b) => a.rank - b.rank);
    const kept = [[], []];
    for (const m of sorted) {
      const x0 = m.u * w - 4, x1 = m.u * w + est(m);
      let row = -1;
      for (let r = 0; r < rows; r++) if (!(kept[r].some((k) => x0 < k.x1 && x1 > k.x0) || x1 > w + ui.em * 1.5)) { row = r; break; }
      m.node.classList.toggle('ph-moment-min', row < 0);
      m.node.dataset.row = String(Math.max(0, row));
      if (row >= 0) kept[row].push({ x0, x1 });
    }
    setClass(this.momentLayer, 'ph-moments-narrow', narrow);
    setClass(this.timeline, 'ph-timeline-1row', rows === 1);
  }

  /** Histogram of plan.impacts along the track (drawn once per plan / width). */
  _drawTicks(plan) {
    const c = this.canvas;
    const rect = this.scrub.node.getBoundingClientRect();
    const w = Math.max(50, Math.round(rect.width)), h = Math.round(ui.em * 1.5);
    this.scrub.width = w;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    c.width = Math.round(w * dpr); c.height = Math.round(h * dpr);
    const g = c.getContext('2d');
    g.clearRect(0, 0, c.width, c.height);
    if (!plan || !Array.isArray(plan.impacts) || !plan.impacts.length) return;
    const span = this.t1 - this.t0, n = c.width, bins = new Float32Array(n), major = new Uint8Array(n);
    for (const im of plan.impacts) {
      const u = (im.t - this.t0) / span;
      if (!(u >= 0 && u <= 1)) continue;
      const i = Math.min(n - 1, Math.floor(u * n));
      bins[i] += Math.sqrt(Math.max(0.2, im.size || 1));
      if ((im.size || 0) >= MAJOR_IMPACT_SIZE || im.kind === 'magazine_explosion') major[i] = 1;
    }
    // smooth over ~1.5 px and normalise so quiet stretches stay quiet
    let peak = 0;
    const sm = new Float32Array(n);
    for (let i = 0; i < n; i++) { sm[i] = bins[i] * 0.6 + ((bins[i - 1] || 0) + (bins[i + 1] || 0)) * 0.2; if (sm[i] > peak) peak = sm[i]; }
    const H = c.height;
    for (let i = 0; i < n; i++) {
      if (sm[i] <= 0) continue;
      const k = Math.pow(sm[i] / peak, 0.55);
      g.fillStyle = `rgba(239,233,218,${(0.22 + 0.5 * k).toFixed(3)})`;
      const hh = Math.max(dpr * 2, k * H * 0.62);
      g.fillRect(i, H - hh, 1, hh);
    }
    g.fillStyle = '#c9b27c';
    for (let i = 0; i < n; i++) if (major[i]) g.fillRect(i - dpr * 0.5, 0, Math.max(1, dpr * 1.5), H);
  }

  resize() { this.drawnW = 0; this._layoutMoments(); }

  update(app, show) {
    setClass(this.node, 'ph-on', show);
    if (!show) return;
    const plan = app.plan || null;
    const key = plan && plan.impacts ? plan.impacts.length : 0;
    if (plan !== this.plan || key !== this.planKey) { this.plan = plan; this.planKey = key; this._buildMoments(plan); this.drawnW = 0; }
    if (this.drawnW !== ui.vw) { this.drawnW = ui.vw; this._drawTicks(plan); this._layoutMoments(); }
    const t = app.time.sim;
    this.scrub.frame((t - this.t0) / (this.t1 - this.t0), fmtClock(t, true));
    setClass(this.node, 'ph-out-of-range', t < this.t0 - 1 || t > this.t1 + 1);
    setIcon(this.playBtn._ico, app.time.playing ? 'pause' : 'play');
    for (const b of this.rateBtns) { const on = app.time.playing && app.time.simRate === b._rate; if (b._on !== on) { b._on = on; b.setAttribute('aria-pressed', on ? 'true' : 'false'); } }
    this.gotoBtn.sync(); this.labelBtn.sync();
    for (const b of this.toggles) b.sync();
    const menu = this.hud.panelOpen('labels');
    setClass(this.labelMenu, 'ph-on', menu);
    if (menu) for (const b of this.labelSwitches) b.sync();
    setClass(this.node, 'ph-has-doc', !!(this.hud.hasFilm && this.hud.hasFilm()));
  }
}
