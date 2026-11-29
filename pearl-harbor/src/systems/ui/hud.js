// HUD - system id "hud" (update order 80).  Renders the director's state in documentary mode (title
// cards, lower thirds, subtitles, clock, labels, transport bar, chapter menu, end card) and its own
// explore-mode interface (timeline, "what is happening now" ticker, go-to index, info card, minimap),
// plus the title screen, help sheet and keyboard.  See README.md in this directory.
// All DOM lives inside one root in app.hud; per-frame work is change-detected text / transform writes.
//
// Public API (app.getSystem('hud')):
//   settings                 Settings store: get(k) / set(k, v) / toggle(k) / snapshot()   (sound, voice, subtitles, labels, map, quality, lblShips, lblAircraft, lblPlaces, lblPeople)
//   select(id | null)        show / hide the info card for an entity           selectedId
//   begin('doc' | 'explore') leave the title screen                             showOpening()   replay()
//   exploreFromHere()  returnToDocumentary()  goTo({ id, seek?, follow?, view? })  goBookmark(i, withTime)  skip(seconds)  stepRate(dir)
//   toggleMap()  togglePanel('goto' | 'chapters' | 'labels')  toggleHelp(on?)  setHidden(on)  wake()  idle()  toast(text)
// Events emitted on app.events:
//   'begin'    { mode: 'doc' | 'explore' }         the viewer left the title screen (audio may start: it is a user gesture)
//   'settings' { sound, voice, subtitles, labels, map, labelClasses }   at init, on 'boot-complete', and on every change
//   'select'   { id | null }                       info-card selection changed
// Events consumed: 'boot-complete' (core), 'mode', 'view-click' / 'view-pick' (controls).
// URL: ui=0 or hud=0 start with the whole interface hidden (clean frame; H brings it back); dev=1 allows dev banners.
import { T, fmtClock } from '../../core/timeutil.js';
import { el, setClass, isTypingTarget } from './dom.js';
import { ui, Settings, Projector, pickEntity } from './state.js';
import { Labels } from './labels.js';
import { DocHud } from './dochud.js';
import { Transport, ExploreBar } from './bars.js';
import { GotoPanel, InfoCard, ChapterMenu } from './panels.js';
import { Minimap } from './minimap.js';
import { Opening, EndCard, Help, Toast, About } from './overlays.js';
import { Ticker, loadRecord } from './ticker.js';
import { OPENING, TIMELINE, BOOKMARKS, SIM_RATES, DOC_RATES } from './constants.js';
import { uiEm, shapeOf, letterboxPx, matteBarPx, isPortraitPhone, chapterKeyIndex } from './layout.js';

const IDLE_HIDE = 3.2;    // seconds without pointer / key activity before the transport bar fades (documentary mode)
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const hud = {
  id: 'hud',
  order: 80,
  app: null, root: null, settings: null,
  panel: null,            // 'goto' | 'labels' (explore)  'chapters' (documentary)  | null
  mapPinned: false,       // the viewer asked for the map in documentary mode
  overBar: false, docResume: 0,
  handlers: [],

  async init(app) {
    this.app = app;
    ui.instant = ui.instant || app.params.bool('manual');
    this.settings = new Settings(app);
    this.proj = new Projector();
    const P = app.params;
    // ?ui=0 / ?hud=0: a completely clean frame from the first frame on (H brings the interface back)
    this.clean = !P.bool('ui', true) || !P.bool('hud', true);
    ui.hidden = this.clean;
    // dev banners of other systems (the director's panel) are shown only with an explicit ?dev=1, and never over the clock
    try { document.documentElement.classList.toggle('ph-dev', P.bool('dev')); } catch (e) { /* ignore */ }
    const root = (this.root = el('div.ph-ui', { data: { mode: app.time.mode } }));
    if (ui.instant) root.classList.add('ph-static');
    try { root.classList.toggle('ph-touch', window.matchMedia && window.matchMedia('(hover: none) and (pointer: coarse)').matches); } catch (e) { /* ignore */ }
    loadRecord(app);          // research/chronology.json for the ticker, place histories and the end card; arrives when it arrives
    // the 1941 coast for the chart (tools/map-oahu.mjs); the chart draws from the raster alone until / unless it arrives
    Promise.resolve().then(() => app.loadJSON('data/coast1941.json')).then((c) => { if (this.map) this.map.setCoast(c); else this._coast = c; }).catch(() => {});

    this.labelLayer = el('div.ph-labels', { aria: { hidden: 'true' } });
    this.doc = new DocHud(app, root, this.settings, this.labelLayer);
    this.labels = new Labels(app, this.labelLayer, this.proj);
    this.map = new Minimap(app, this, this.proj);
    if (this._coast) this.map.setCoast(this._coast);
    this.card = new InfoCard(app, this);
    this.goto = new GotoPanel(app, this);
    this.chapters = new ChapterMenu(app, this);
    this.ticker = new Ticker(app, this);
    this.transport = new Transport(app, this);
    this.explore = new ExploreBar(app, this);
    this.help = new Help(app, this);
    this.about = new About(app, this);
    this.endCard = new EndCard(app, this);
    this.opening = new Opening(app, this);
    this.toastLine = new Toast();
    root.append(this.map.node, this.card.node, this.goto.node, this.endCard.node, this.chapters.node, this.transport.node, this.explore.node, this.toastLine.node, this.help.node, this.opening.node, this.about.node);
    app.hud.appendChild(root);
    app.hud.classList.toggle('ph-clean', ui.hidden);

    // ---- activity tracking (auto-hide), keyboard, pointer-over-chrome ----
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this.handlers.push([target, type, fn, opts]); };
    const wake = () => { ui.lastActivity = ui.clock; };
    on(window, 'pointermove', wake, { passive: true });
    on(window, 'pointerdown', (e) => {
      wake();
      // a tap brings a hidden interface back on touch screens (there is no H key); not when the URL asked for a clean frame
      if (ui.hidden && !this.clean && e.pointerType && e.pointerType !== 'mouse') { this.setHidden(false); this._swallowTap = e.timeStamp; }
    }, { passive: true });
    // documentary: a click on the picture plays / pauses (mouse); a tap only wakes the controls
    on(app.canvas, 'click', (e) => {
      if (app.time.mode !== 'doc' || this.opening.shown || this.endCard.shown || ui.hidden) return;
      if (this.panel) { this.panel = null; return; }
      if (e.timeStamp - (this._swallowTap || -1e9) < 600) return;
      if (!(window.matchMedia && window.matchMedia('(hover: none)').matches)) this.togglePlay();
    });
    on(window, 'keydown', (e) => { wake(); this._key(e); });
    for (const box of [this.transport.node, this.explore.node]) {
      on(box, 'pointerenter', () => { this.overBar = true; });
      on(box, 'pointerleave', () => { this.overBar = false; });
    }
    // mouse / touch clicks should not leave keyboard focus on a button (space would re-trigger it)
    on(root, 'click', (e) => { if (e.detail > 0) { const b = e.target.closest && e.target.closest('button'); if (b) b.blur(); } });
    // HUD panels must not leak wheel / pointer gestures to the page
    on(root, 'wheel', (e) => { if (e.ctrlKey) e.preventDefault(); }, { passive: false });
    on(document, 'fullscreenchange', () => { this._fsDirty = true; });

    // ---- app events ----
    this.off = [
      app.events.on('boot-complete', () => { this.showOpening(); this.settings.emit(); }),
      app.events.on('ready', () => this.settings.emit()),
      app.events.on('mode', (mode) => this._modeChanged(mode)),
      app.events.on('view-click', (p) => this._viewClick(p)),
      app.events.on('view-pick', (p) => { if (p && p.id) this.select(p.id); }),
    ];
    // without the controls system (sandboxes) detect clicks on the view ourselves
    if (!app.getSystem('controls')) {
      let down = null;
      on(app.canvas, 'pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: e.timeStamp }; });
      on(app.canvas, 'pointerup', (e) => {
        if (down && Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y) < 6 && e.timeStamp - down.t < 450) {
          const r = app.canvas.getBoundingClientRect();
          this._viewClick({ x: e.clientX - r.left, y: e.clientY - r.top, pointerType: e.pointerType });
        }
        down = null;
      });
    }
    this.resize(app, app.canvas.clientWidth || window.innerWidth, app.canvas.clientHeight || window.innerHeight);
    this.settings.emit();
  },

  resize(app, w, h) {
    if (!this.root) return;
    ui.vw = w; ui.vh = h;
    ui.em = uiEm(w, h);
    this.root.style.setProperty('--ph-em', `${ui.em}px`);
    this.root.dataset.shape = shapeOf(w, h);
    this.root.dataset.w = w < 1180 ? 'mid' : 'full';                 // below 1180 px the transport's text buttons become icons (one row)
    this.root.classList.toggle('ph-portrait', isPortraitPhone(w, h));  // title screen: "rotate your phone"

    this.doc.resize(); this.explore.resize();
    // the explore bar's real height (it wraps on small screens): one layout read per resize, never per frame
    let xbar = 0;
    try { xbar = this.explore.node.offsetHeight || 0; } catch (e) { xbar = 0; }
    this.xbarPx = xbar > 40 ? Math.round(xbar - ui.em * 1.2) : Math.round(ui.em * (w < 560 ? 17.4 : 14.6));
    this.root.style.setProperty('--ph-xbarh', `${this.xbarPx}px`);
    // the transport bar's real height too (its two groups wrap on narrow screens): subtitles, lower third and cards sit above it
    let tbar = 0;
    try { tbar = this.transport.node.offsetHeight || 0; } catch (e) { tbar = 0; }
    this.tbarPx = tbar > 40 ? tbar : Math.round(ui.em * (w < 560 ? 10.2 : 7.1) + ui.em * 2.2);
    this.root.style.setProperty('--ph-barh', `${Math.round(this.tbarPx - ui.em * 2.2)}px`);
    // the chart last: the expanded chart keeps clear of the bars just measured
    this.map.resize();
    this.root.style.setProperty('--ph-map-ch', `${this.map.H}px`);
    this._keepKey = '';
  },

  /** Screen rectangles labels must stay clear of (rebuilt only when the layout changes). `hard`: anchors under it are hidden. */
  _keepOut(explore, mapOn, showTransport) {
    const em = ui.em, W = ui.vw, H = ui.vh, shape = this.root.dataset.shape, edge = em * (shape === 'wide' ? 1.5 : 1.05), top = em * (shape === 'short' ? 0.8 : 1.25);
    const card = explore && !!ui.selectedId, goto = explore && this.panel === 'goto';
    // film furniture (documentary): the lower third and the subtitle band are part of the picture's furniture too
    const D = !explore && this.doc && this.doc.L ? this.doc : null, lowerOn = !!(D && D.lowerOn), subsOn = !!(D && D.subsOn);
    const key = `${explore ? 1 : 0}|${mapOn ? `${this.map.W}x${this.map.H}` : 0}|${showTransport ? 1 : 0}|${card ? 1 : 0}|${goto ? 1 : 0}|${W}x${H}|${em}|${this.xbarPx}|${this._lbx || 0}|${lowerOn ? 1 : 0}${subsOn ? 1 : 0}|${D ? Math.round(D.L.subsBottom) : 0}`;
    if (key === this._keepKey) return this._keep;
    this._keepKey = key;
    const out = (this._keep = []);
    const add = (x0, y0, x1, y1, hard) => out.push({ x0, y0, x1, y1, hard: !!hard, own: null });
    add(0, 0, edge + em * 17, top + em * 4.6, false);                                              // clock
    if (explore) add(0, H - this.xbarPx - em * 0.3, W, H, true);                                    // timeline + ticker + buttons
    else if (showTransport) add(0, H - (this.tbarPx || em * 9) + em * 2.4, W, H, true);
    if (lowerOn) add(0, H - D.L.lowerBottom - em * 4.6, Math.min(W * 0.62, edge + em * 30) + (this._pillar || 0), H - D.L.lowerBottom + em * 0.4, false);
    if (subsOn) { const half = Math.min(W * 0.45, em * 1.42 * 17.5); add(W / 2 - half, H - D.L.bandTop - em * 0.2, W / 2 + half, H - D.L.subsBottom + em * 0.2, false); }
    if (mapOn) add(W - edge - this.map.W - em * 0.5, 0, W, top + this.map.H + em * (this.map.big ? 5.2 : 2.8), true);
    const bottom = H - this.xbarPx;
    if (card) {
      if (shape === 'narrow') add(0, bottom - H * 0.42 - em, W, bottom, true);
      else if (shape === 'short') add(W - edge - Math.min(em * 23, W * 0.46) - em * 0.5, 0, W, bottom, true);
      else if (goto) add(W - edge - em * 23.5, 0, W, bottom, true);
      else add(0, top + em * 5.4, edge + em * 23.5, bottom, true);
    }
    if (goto) add(0, shape === 'short' ? 0 : top + em * 5.4, edge + (shape === 'narrow' ? W : em * 24.5), bottom, true);
    return out;
  },

  // ---- public actions ---------------------------------------------------------------------------
  get selectedId() { return ui.selectedId; },
  select(id) {
    const e = id ? this.app.registry.get(id) : null;
    const next = e ? e.id : null;
    if (next === ui.selectedId) return;
    ui.selectedId = next;
    this.app.events.emit('select', { id: next });
  },
  wake() { ui.lastActivity = ui.clock; },
  /** Treat the viewer as idle right now (the transport bar fades while the film plays). */
  idle() { ui.lastActivity = -1e9; this.overBar = false; },
  toast(text, seconds) { this.toastLine.show(text, seconds); },
  /** H: hide / show the whole interface, including what other systems put into #hud (a completely clean frame). */
  setHidden(on) {
    ui.hidden = !!on;
    if (!ui.hidden) this.clean = false;
    this.app.hud.classList.toggle('ph-clean', ui.hidden);
    if (ui.hidden) this.toast(this.root.classList.contains('ph-touch') ? 'Interface hidden — tap to bring it back' : 'Interface hidden — press H to bring it back', 2.2); else this.toastLine.hide();
    this.wake();
  },
  hasFilm() { const d = this.app.getSystem('director'); return !!(d && !d.failed && d.duration > 0); },
  /** Documentary: jump by seconds. */
  skip(sec) {
    const app = this.app, d = app.getSystem('director');
    if (app.time.mode !== 'doc') return;
    app.seekDoc(clamp(app.time.doc + sec, 0, d && d.duration ? d.duration : 1e9));
  },
  /** [ / ]: slower / faster - playback rate in the film, time rate when exploring.  wrap: cycle (the rate button). */
  stepRate(dir, wrap) {
    const app = this.app, doc = app.time.mode === 'doc', rates = doc ? DOC_RATES : SIM_RATES, cur = doc ? app.time.rate : app.time.simRate;
    let i = rates.indexOf(cur);
    if (i < 0) { i = 0; for (let k = 0; k < rates.length; k++) if (rates[k] <= cur) i = k; }
    i = wrap ? (i + dir + rates.length) % rates.length : clamp(i + dir, 0, rates.length - 1);
    if (doc) app.time.rate = rates[i]; else { app.time.simRate = rates[i]; if (!app.time.playing) app.play(); }
    this.toast(`${rates[i]}× ${doc ? 'speed' : 'time'}`, 1.1);
  },
  replay() { const app = this.app; this.panel = null; if (app.time.mode !== 'doc') { this.select(null); } app.seekDoc(0); app.time.rate = 1; app.play(); this.idle(); },
  /** Documentary: jump to chapter i (0-based), or by `step` chapters from the current one.  Returns the chapter or null. */
  goChapter(i, step) {
    const app = this.app, d = app.getSystem('director');
    const chs = d && Array.isArray(d.chapters) ? d.chapters.filter((c) => c && Number.isFinite(c.start)).slice().sort((a, b) => a.start - b.start) : [];
    if (!chs.length || app.time.mode !== 'doc') return null;
    if (step) {
      let cur = 0;
      for (let k = 0; k < chs.length; k++) if (chs[k].start <= app.time.doc + 1e-6) cur = k;
      // "previous" first returns to the start of the running chapter, like a CD player, unless it has only just begun
      i = step < 0 ? (app.time.doc - chs[cur].start > 3 ? cur : cur - 1) : cur + 1;
    }
    const ch = chs[clamp(i, 0, chs.length - 1)];
    if (!ch || i < 0 || i >= chs.length) return null;
    app.seekDoc(ch.start + 0.001);
    return { ...ch, index: chs.indexOf(ch) };
  },
  /** The sheet that says what is record and what is reconstruction (title screen, help, info panels, end card). */
  toggleAbout(on) {
    const open = on == null ? !this.about.shown : on;
    const was = this.about.shown;
    this.about.show(open);
    if (open && this.help.shown) this.help.show(false);
    ui.modal = open || this.help.shown || this.opening.shown;
    // closing: the keyboard focus goes back to where the sheet was opened from (it sat on the sheet's close button)
    if (was && !open) {
      const to = this.opening.shown ? this.opening.beginBtn : this.endCard.shown ? this.endCard.replayBtn : null;
      try { if (to && !to.disabled) to.focus({ preventScroll: true }); else if (document.activeElement && this.about.node.contains(document.activeElement)) document.activeElement.blur(); } catch (e) { /* ignore */ }
    }
  },
  togglePlay() { const app = this.app; if (app.time.playing) app.pause(); else app.play(); },
  panelOpen(name) { return this.panel === name; },
  toggleHelp(on) {
    const open = on == null ? !this.help.shown : on;
    this.help.show(open);
    if (open && this.about.shown) this.about.show(false);
    ui.modal = open || this.opening.shown || this.about.shown;
  },
  toggleFullscreen() {
    try {
      const d = document, root = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { this.toast('Fullscreen is not available here'); }
  },
  togglePanel(name, on) {
    const open = on == null ? this.panel !== name : on;
    this.panel = open ? name : (this.panel === name ? null : this.panel);
  },
  mapShown() {
    const app = this.app;
    if (!this.settings.get('map')) return false;
    if (app.time.mode === 'explore') return true;
    const d = app.getSystem('director'), st = d && d.state;
    return this.mapPinned || !!(st && st.mapInset);
  },
  toggleMap() {
    if (this.mapShown()) { this.settings.set('map', false); this.mapPinned = false; if (this.map.big) this.map.setBig(false); }
    else { this.mapPinned = true; if (!this.settings.get('map')) this.settings.set('map', true); else this.settings.emit(); }
  },
  /** M: off -> corner inset -> expanded chart -> off. */
  cycleMap() {
    if (!this.mapShown()) { this.toggleMap(); return 'Map on'; }
    if (!this.map.big) { this.map.setBig(true); return 'Map: large'; }
    this.toggleMap(); return 'Map off';
  },

  showOpening() {
    const app = this.app, controls = app.getSystem('controls');
    this.opening.show(true);
    ui.modal = true;
    if (app.time.mode === 'explore' && controls && !controls.failed) {
      const v = OPENING.exploreView;
      controls.focus(v.target, { dist: v.dist * 1.25, az: v.az + 40, el: v.el * 0.7, fov: v.fov, immediate: true });
      ui.attract = true;
    }
  },
  begin(kind, fromEnd) {
    const app = this.app, controls = app.getSystem('controls');
    this.opening.show(false); this.panel = null;
    this.about.show(false);
    ui.modal = this.help.shown; ui.attract = false;
    ui.lastActivity = ui.clock;
    // the user gesture that unlocks audio: emitted synchronously inside the click / key handler.  Whatever a listener does,
    // the film starts (the core emitter isolates listener errors; the try is for anything else thrown on the way)
    if (!fromEnd) { try { app.events.emit('begin', { mode: kind === 'explore' ? 'explore' : 'doc' }); } catch (e) { console.error('[hud] begin', e); } }
    if (kind === 'explore') {
      app.seekSim(OPENING.exploreStart);
      app.time.simRate = 1;
      app.play();
      const v = OPENING.exploreView;
      if (controls && !controls.failed) controls.focus(v.target, { dist: v.dist, az: v.az, el: v.el, fov: v.fov, duration: 2.4 });
      else app.lookAtEntity(v.target, { dist: v.dist, az: v.az, el: v.el, fov: v.fov });
    } else {
      app.seekDoc(0);
      app.time.rate = 1;
      app.play();
    }
    this.settings.emit();
  },
  exploreFromHere() {
    const app = this.app;
    if (app.time.mode !== 'doc') return;
    this.docResume = app.time.doc;
    app.setMode('explore');           // sim time and camera stay exactly where the film left them
    app.time.simRate = 1;
    app.play();
    this.toast(`Exploring from ${fmtClock(app.time.sim, true)} — drag to look around`, 3);
  },
  returnToDocumentary() {
    const app = this.app;
    this.select(null); this.panel = null;
    app.seekDoc(this.docResume || 0);
    app.play();
  },
  /** Famous viewpoints (keys 1 - 9): fly the camera there; withTime also jumps to the bookmark's moment. */
  goBookmark(i, withTime) {
    const app = this.app, c = app.getSystem('controls'), b = BOOKMARKS[i];
    if (!b) return;
    if (app.time.mode !== 'explore') app.setMode('explore');
    if (withTime && b.t) { app.seekSim(b.t); if (app.time.simRate > 5) app.time.simRate = 1; app.play(); }
    const e = typeof b.target === 'string' ? app.registry.get(b.target) : null;
    const target = e ? e.id : (Array.isArray(b.target) ? b.target : b.at);
    if (!target) { this.toast('That place is not loaded here'); return; }
    this.select(null);
    const view = { dist: b.dist, az: b.az, el: b.el, fov: b.fov };
    if (c && !c.failed) c.focus(target, { ...view, immediate: !!withTime, duration: 1.6 });
    else app.lookAtEntity(target, view);
    this.toast(`${i + 1} · ${b.title}${withTime ? ` · ${fmtClock(T(b.t))}` : ''}`, 2.2);
    if (ui.vw < 760 || ui.vh < 480) this.panel = null;
  },
  /** item: { id, seek? (sim time to jump to first), follow?, window? [t0, t1] (when the entity exists), view? { dist, az, el, fov }, keepPanel? } */
  goTo(item) {
    const app = this.app, controls = app.getSystem('controls'), e = app.registry.get(item.id);
    if (!e) return;
    if (app.time.mode !== 'explore') app.setMode('explore');
    let t = null;
    if (Number.isFinite(item.seek)) t = item.seek;
    else if (item.window && Number.isFinite(item.window[0]) && (app.time.sim < item.window[0] || app.time.sim > item.window[1])) t = item.window[0] + 8;
    else { try { if (e.isActive && !e.isActive(app.time.sim) && Number.isFinite(e.t0)) t = e.t0 + 8; } catch (err) { /* ignore */ } }
    if (t != null) { app.seekSim(t); if (app.time.simRate > 5) app.time.simRate = 1; app.play(); }
    this.select(e.id);
    const v = item.view || (e.info && e.info.camera && Number.isFinite(e.info.camera.dist) ? e.info.camera : null) || {};
    const view = { dist: Number.isFinite(v.dist) ? v.dist : undefined, az: Number.isFinite(v.az) ? v.az : undefined, el: Number.isFinite(v.el) ? v.el : undefined, fov: Number.isFinite(v.fov) ? v.fov : undefined };
    if (controls && !controls.failed) controls.focus(e.id, { ...view, follow: !!item.follow || e.kind === 'aircraft', immediate: t != null });
    else app.lookAtEntity(e.id, { dist: view.dist || Math.max(60, (e.radius || 100) * 5), az: view.az, el: view.el != null ? view.el : 15, fov: view.fov });
    if (!item.keepPanel && (ui.vw < 760 || ui.vh < 480)) this.panel = null;
  },
  focusSelected() { const c = this.app.getSystem('controls'); if (c && ui.selectedId) c.focus(ui.selectedId, { follow: c.followId === ui.selectedId }); },
  followSelected() {
    const c = this.app.getSystem('controls');
    if (!c || !ui.selectedId) return;
    if (c.followId === ui.selectedId) c.follow(null); else c.follow(ui.selectedId);
  },
  toggleFollowFrame() { const c = this.app.getSystem('controls'); if (c) c.setFollowFrame(c.followFrame === 'heading' ? 'world' : 'heading'); },
  /** Minimap click: fly to a chart position, keeping the viewing angle. */
  flyToPoint(x, z, viewId) {
    const app = this.app, c = app.getSystem('controls');
    if (app.time.mode !== 'explore') return;
    const y = Math.max(0, app.height.at(x, z));
    const range = viewId === 'row' ? [150, 1400] : viewId === 'harbor' ? [250, 3200] : viewId === 'island' ? [1500, 24000] : viewId ? [4000, 90000] : [400, 6000];
    if (c && !c.failed) { const st = c.getState(); c.focus([x, y, z], { dist: clamp(st.dist, range[0], range[1]) }); }
    else app.lookAtEntity([x, y, z], { dist: range[1] * 0.5, el: 30 });
  },

  // ---- internals ----------------------------------------------------------------------------------
  _modeChanged(mode) {
    this.panel = null;
    if (mode === 'doc') { this.select(null); if (this.map.big) this.map.setBig(false); }
    else if (this.app.time.doc > 0) this.docResume = this.app.time.doc;
    ui.lastActivity = ui.clock;
  },
  _viewClick(p) {
    const app = this.app;
    if (ui.hidden) { if (!this.clean && p.pointerType === 'touch') this.setHidden(false); return; }
    if (app.time.mode !== 'explore' || ui.modal) return;
    if (this.panel === 'labels') { this.panel = null; return; }
    this.proj.update(app, ui.vw, ui.vh);
    const hit = pickEntity(app, this.proj, p.x, p.y, { radius: p.pointerType === 'touch' ? 40 : 26 });
    this.select(hit ? hit.id : null);
  },
  _key(e) {
    const app = this.app;
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
    if (this.about.shown) { if (e.code === 'Escape' || e.code === 'KeyI') { this.toggleAbout(false); e.preventDefault(); } return; }
    if (this.opening.shown) { if (this.opening.key(e)) e.preventDefault(); return; }
    const onControl = e.target && (e.target.tagName === 'BUTTON' || (e.target.getAttribute && e.target.getAttribute('role') === 'slider'));
    if (e.code === 'KeyH' && !e.repeat) { this.setHidden(!ui.hidden); return; }
    if (e.code === 'KeyI' && !e.repeat && !ui.hidden) { this.toggleAbout(); return; }
    if (e.code === 'Escape') {
      if (this.help.shown) this.toggleHelp(false);
      else if (this.panel) this.panel = null;
      else if (ui.selectedId) this.select(null);
      else if (this.map.big) this.map.setBig(false);
      else if (ui.hidden) this.setHidden(false);
      return;
    }
    if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) { if (!ui.hidden) { this.toggleHelp(); e.preventDefault(); } return; }
    if (this.help.shown) return;
    const explore = app.time.mode === 'explore';
    const say = (text) => { if (!ui.hidden) this.toast(text); };
    switch (e.code) {
      case 'Space': if (onControl && e.target.tagName === 'BUTTON') return; this.togglePlay(); e.preventDefault(); break;
      case 'ArrowLeft': case 'ArrowRight': {
        const dir = e.code === 'ArrowLeft' ? -1 : 1;
        if (explore) app.seekSim(clamp(app.time.sim + dir * (e.shiftKey ? 600 : 60), T(TIMELINE.start) - 4 * 3600, T(TIMELINE.end) + 4 * 3600));
        else this.skip(dir * (e.shiftKey ? 60 : 10));
        e.preventDefault(); break;
      }
      case 'BracketLeft': case 'BracketRight': if (!e.repeat) this.stepRate(e.code === 'BracketLeft' ? -1 : 1); e.preventDefault(); break;
      case 'KeyM': if (!e.repeat) say(explore ? this.cycleMap() : (this.toggleMap(), this.mapShown() ? 'Map on' : 'Map off')); break;
      case 'KeyL': if (!e.repeat) say(this.settings.toggle('labels') ? 'Labels on' : 'Labels off'); break;
      case 'KeyC': if (!e.repeat) say(this.settings.toggle('subtitles') ? 'Subtitles on' : 'Subtitles off'); break;
      case 'KeyF': if (!e.repeat) this.toggleFullscreen(); break;
      case 'KeyG': if (!e.repeat && !ui.hidden) this.togglePanel(explore ? 'goto' : 'chapters'); break;
      case 'KeyN': case 'KeyP': case 'PageDown': case 'PageUp': {
        if (explore || e.repeat) break;
        const ch = this.goChapter(0, e.code === 'KeyN' || e.code === 'PageDown' ? 1 : -1);
        if (ch) say(`Chapter ${ch.index + 1} · ${ch.title || ch.id}`);
        e.preventDefault(); break;
      }
      default: {
        // exploring: 1 - 9 are the famous viewpoints.  In the film: 1 - 9, 0, - and = are chapters 1 to 12
        const i = chapterKeyIndex(e.code);
        if (i < 0 || e.repeat) break;
        if (explore) { if (i < 9 && /^(Digit|Numpad)[1-9]$/.test(e.code)) this.goBookmark(i, e.shiftKey); }
        else { const ch = this.goChapter(i); if (ch) say(`Chapter ${ch.index + 1} · ${ch.title || ch.id}`); }
        break;
      }
    }
  },

  update(app) {
    const dt = app.time.dt;
    // Interface timers (toast, auto-hide, caption swaps) keep wall-clock time: the frame dt is clamped by the core, so on a
    // machine below 10 fps they would stretch.  Capture / manual frames stay on the frame dt (deterministic screenshots).
    let uiDt = dt;
    if (!ui.instant && typeof performance !== 'undefined') {
      const now = performance.now() / 1000;
      if (this._wall != null) uiDt = clamp(now - this._wall, 0, 1);
      this._wall = now;
    }
    ui.clock += uiDt;
    const mode = app.time.mode, explore = mode === 'explore';
    // sim time moved discontinuously (seek, cut, chapter jump): everything the interface shows is re-derived from the new
    // time and camera, with no memory of the frames before it
    const snap = !!app.time.jumped || this._lastMode !== mode;
    this._lastMode = mode;
    if (snap) this.labels.reset();
    const director = app.getSystem('director');
    const state = director && !director.failed && director.state ? director.state : null;
    const opening = this.opening.shown;
    const root = this.root;
    this.proj.update(app, ui.vw, ui.vh);

    if (root._mode !== mode) { root._mode = mode; root.dataset.mode = mode; }
    setClass(root, 'ph-ui-hidden', ui.hidden);
    setClass(root, 'ph-opening-on', opening);
    if (ui.hidden && this.clean) {            // ?ui=0: nothing to maintain behind a clean frame (labels keep their pool empty)
      if (this.labels.active.size) this.labels.update(app, { enabled: false, dt, docLabels: null, auto: false, selectedId: null, followId: null });
      return;
    }

    // ---- end of the film ----
    // (the director sets state.ended once the last shot - the script's own closing card - has run out)
    const ended = !explore && !opening && !!(state && state.ended);
    this.endCard.show(ended);
    setClass(root, 'ph-ended', ended);

    // ---- the picture area: post draws 2.39:1 bars of this height (CSS px); captions, clock and subtitles stay inside it ----
    const lb = !explore && !opening && state ? Math.min(1, Math.max(0, +state.letterbox || 0)) : 0;
    const lbx = letterboxPx(ui.vw, ui.vh, lb);      // 0 on a portrait phone: the picture is a band in the middle; clock, captions and subtitles go into the black above / below it
    if (lbx !== this._lbx) { this._lbx = lbx; root.style.setProperty('--ph-lbx', `${lbx}px`); }
    // newsreel shots are 4:3 inside black pillars (post): clock and lower third move in with the picture
    const pillar = !explore && !opening && state && state.look === 'newsreel' ? Math.max(0, Math.round((ui.vw - (ui.vh - 2 * lbx) * 4 / 3) / 2)) : 0;
    if (pillar !== this._pillar) { this._pillar = pillar; root.style.setProperty('--ph-pillar', `${pillar}px`); }

    // ---- chrome visibility ----
    const active = ui.clock - ui.lastActivity < IDLE_HIDE;
    const showTransport = !explore && !opening && (active || this.overBar || !app.time.playing || this.transport.scrub.scrubbing || this.help.shown || ended || this.panel === 'chapters');
    const controls = app.getSystem('controls');
    const showExplore = explore && !opening;
    setClass(root, 'ph-chrome-on', showTransport || showExplore);
    // ---- documentary overlay + clock ----
    const sel = ui.selectedId ? app.registry.get(ui.selectedId) : null;
    if (ui.selectedId && !sel) ui.selectedId = null;
    const followed = controls && controls.followId ? app.registry.get(controls.followId) : null;
    this.doc.update(app, opening || ended ? null : state, {
      mode: opening ? 'opening' : ended ? 'ended' : mode, hasPost: !!app.getSystem('post'),
      tokyo: explore && ((sel && sel.side === 'jp') || (followed && followed.side === 'jp')),
      snap, lbx, barPx: showTransport ? this.tbarPx : 0, forceSubs: this._noVoice(app),
    });


    if (this._cursorHidden !== (!explore && !opening && !showTransport)) {
      this._cursorHidden = !explore && !opening && !showTransport;
      app.canvas.style.cursor = this._cursorHidden ? 'none' : '';
    }
    this.transport.update(app, director, showTransport);
    this.ticker.update(app, showExplore && !ui.hidden);
    this.explore.update(app, showExplore);
    this.chapters.update(app, director, !explore && !opening && this.panel === 'chapters');

    // ---- labels ----
    const titleUp = !explore && !!(state && state.title && (state.title.text || state.title.kicker));     // a title card owns the frame
    const labelsOn = this.settings.get('labels') && !opening && !ended && !ui.hidden && !titleUp;
    this.labels.update(app, {
      enabled: labelsOn, dt,
      docLabels: !explore && state && Array.isArray(state.labels) ? state.labels : null,
      docLabelOpts: !explore && state && state.labelOpts ? state.labelOpts : null,
      auto: explore, classes: this.settings.classes(),
      keepOut: this._keepOut(explore && !opening, !opening && !ended && this.mapShown(), showTransport),
      lbxTop: lb > 0 ? matteBarPx(ui.vw, ui.vh, lb) : 0,         // the matte's bars (post, or the dochud fallback): label text stays in the picture
      lbxBottom: lb > 0 ? matteBarPx(ui.vw, ui.vh, lb) : 0,
      selectedId: explore && !opening && !ui.hidden ? ui.selectedId : null,
      followId: explore && !opening && !ui.hidden && controls ? controls.followId : null,
    });

    // ---- panels ----
    const mapOn = !opening && !ended && !ui.hidden && this.mapShown();
    this.map.update(app, mapOn, snap);
    setClass(root, 'ph-map-on', mapOn);
    setClass(root, 'ph-map-large', mapOn && this.map.big);
    if (explore && !opening) { this.card.update(app, controls); this.goto.update(app, this.panel === 'goto'); }
    else { setClass(this.card.node, 'ph-on', false); setClass(this.goto.node, 'ph-on', false); this.goto.wasOpen = false; this.card.id = null; }
    setClass(root, 'ph-has-card', explore && !!ui.selectedId);
    setClass(root, 'ph-has-goto', explore && this.panel === 'goto');
    this.toastLine.update();
  },

  /**
   * True when no narration voice can sound for a technical reason (no audio system, no AudioContext, neither recorded files
   * nor speech synthesis): the subtitles then show even if they were switched off, so the film never plays wordless.
   */
  _noVoice(app) {
    const au = app.getSystem('audio');
    if (!au || au.failed || au.disabled) return true;
    const n = au.narration || au.narr || null;
    if (n && 'synth' in n && 'manifest' in n) return !n.synth && !n.manifest && !!(au.state && au.state.started);
    return false;
  },

  dispose() {
    for (const [t, type, fn, opts] of this.handlers) t.removeEventListener(type, fn, opts);
    this.handlers.length = 0;
    if (this.off) for (const f of this.off) f();
    if (this.root && this.root.parentNode) this.root.parentNode.removeChild(this.root);
    this.root = null;
  },
};

export default hud;
