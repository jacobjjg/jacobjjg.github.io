// HUD - system id "hud" (update order 80).  Renders the director's state in documentary mode (title
// cards, lower thirds, subtitles, clock, labels, transport bar) and its own explore-mode interface
// (time scrubber, go-to index, info card, minimap), plus the opening card, help sheet and keyboard.
// All DOM lives inside one root in app.hud; per-frame work is change-detected text / transform writes.
//
// Public API (app.getSystem('hud')):
//   settings                 Settings store: get(k) / set(k, v) / toggle(k) / snapshot()   (sound, voice, subtitles, labels, map, quality)
//   select(id | null)        show / hide the info card for an entity           selectedId
//   begin('doc' | 'explore') leave the opening card                             showOpening()
//   exploreFromHere()  returnToDocumentary()  goTo({ id, seek?, follow? })  toggleMap()  toggleHelp(on?)  setHidden(on)  wake()  toast(text)
// Events emitted on app.events:
//   'begin'    { mode: 'doc' | 'explore' }         the viewer left the opening card (audio may start)
//   'settings' { sound, voice, subtitles, labels, map }   at init, on 'boot-complete', and on every change
//   'select'   { id | null }                       info-card selection changed
// Events consumed: 'boot-complete' (core), 'mode', 'view-click' / 'view-pick' (controls).
import { T, fmtClock } from '../../core/timeutil.js';
import { el, setClass, isTypingTarget } from './dom.js';
import { ui, Settings, Projector, pickEntity } from './state.js';
import { Labels } from './labels.js';
import { DocHud } from './dochud.js';
import { Transport, ExploreBar } from './bars.js';
import { GotoPanel, InfoCard } from './panels.js';
import { Minimap } from './minimap.js';
import { Opening, Help, Toast } from './overlays.js';
import { OPENING, TIMELINE } from './constants.js';

const IDLE_HIDE = 3.2;    // seconds without pointer / key activity before the transport bar fades (documentary mode)
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);

const hud = {
  id: 'hud',
  order: 80,
  app: null, root: null, settings: null,
  panel: null,            // 'goto' | null
  mapPinned: false,       // the viewer asked for the map in documentary mode
  overBar: false, docResume: 0,
  handlers: [],

  async init(app) {
    this.app = app;
    ui.instant = ui.instant || app.params.bool('manual');
    this.settings = new Settings(app);
    this.proj = new Projector();
    const root = (this.root = el('div.ph-ui', { data: { mode: app.time.mode } }));
    if (ui.instant) root.classList.add('ph-static');

    this.labelLayer = el('div.ph-labels', { aria: { hidden: 'true' } });
    this.doc = new DocHud(app, root, this.settings, this.labelLayer);
    this.labels = new Labels(app, this.labelLayer, this.proj);
    this.map = new Minimap(app, this, this.proj);
    this.card = new InfoCard(app, this);
    this.goto = new GotoPanel(app, this);
    this.transport = new Transport(app, this);
    this.explore = new ExploreBar(app, this);
    this.help = new Help(app, this);
    this.opening = new Opening(app, this);
    this.toastLine = new Toast();
    root.append(this.map.node, this.card.node, this.goto.node, this.transport.node, this.explore.node, this.toastLine.node, this.help.node, this.opening.node);
    app.hud.appendChild(root);

    // ---- activity tracking (auto-hide), keyboard, pointer-over-chrome ----
    const on = (target, type, fn, opts) => { target.addEventListener(type, fn, opts); this.handlers.push([target, type, fn, opts]); };
    const wake = () => { ui.lastActivity = ui.clock; };
    on(window, 'pointermove', wake, { passive: true });
    on(window, 'pointerdown', wake, { passive: true });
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
    ui.em = Math.round(clamp(8.5 + 0.0025 * w + 0.0025 * h, 12, 30) * 4) / 4;
    this.root.style.setProperty('--ph-em', `${ui.em}px`);
    this.root.dataset.shape = w < 560 ? 'narrow' : (h < 480 ? 'short' : 'wide');
    this.doc.resize(); this.map.resize(); this.explore.resize();
    this.root.style.setProperty('--ph-map-ch', `${this.map.H}px`);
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
  setHidden(on) {
    ui.hidden = !!on;
    if (ui.hidden) this.toast('Interface hidden — press H or tap to bring it back', 2.4);
  },
  togglePlay() { const app = this.app; if (app.time.playing) app.pause(); else app.play(); },
  panelOpen(name) { return this.panel === name; },
  togglePanel(name, on) {
    const open = on == null ? this.panel !== name : on;
    this.panel = open ? name : (this.panel === name ? null : this.panel);
  },
  toggleHelp(on) {
    const open = on == null ? !this.help.shown : on;
    this.help.show(open);
    ui.modal = open || this.opening.shown;
  },
  toggleFullscreen() {
    try {
      const d = document, root = d.documentElement;
      if (d.fullscreenElement || d.webkitFullscreenElement) (d.exitFullscreen || d.webkitExitFullscreen).call(d);
      else { const p = (root.requestFullscreen || root.webkitRequestFullscreen).call(root); if (p && p.catch) p.catch(() => {}); }
    } catch (e) { this.toast('Fullscreen is not available here'); }
  },
  mapShown() {
    const app = this.app;
    if (!this.settings.get('map')) return false;
    if (app.time.mode === 'explore') return true;
    const d = app.getSystem('director'), st = d && d.state;
    return this.mapPinned || !!(st && st.mapInset);
  },
  toggleMap() {
    if (this.mapShown()) { this.settings.set('map', false); this.mapPinned = false; }
    else { this.mapPinned = true; if (!this.settings.get('map')) this.settings.set('map', true); else this.settings.emit(); }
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
  begin(kind) {
    const app = this.app, controls = app.getSystem('controls');
    this.opening.show(false);
    ui.modal = this.help.shown; ui.attract = false;
    ui.lastActivity = ui.clock;
    app.events.emit('begin', { mode: kind === 'explore' ? 'explore' : 'doc' });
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
  /** item: { id, seek? (sim time to jump to first), follow?, window? [t0, t1] (when the entity exists) } */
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
    if (controls && !controls.failed) controls.focus(e.id, { follow: !!item.follow || e.kind === 'aircraft', immediate: t != null });
    else app.lookAtEntity(e.id, { dist: Math.max(60, (e.radius || 100) * 5), el: 15 });
    if (ui.vw < 760 || ui.vh < 480) this.panel = null;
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
    const range = viewId === 'harbor' ? [250, 3200] : viewId === 'island' ? [1500, 24000] : [4000, 90000];
    if (c && !c.failed) { const st = c.getState(); c.focus([x, y, z], { dist: clamp(st.dist, range[0], range[1]) }); }
    else app.lookAtEntity([x, y, z], { dist: range[1] * 0.5, el: 30 });
  },

  // ---- internals ----------------------------------------------------------------------------------
  _modeChanged(mode) {
    if (mode === 'doc') { this.select(null); this.panel = null; }
    else if (this.app.time.doc > 0) this.docResume = this.app.time.doc;
    ui.lastActivity = ui.clock;
  },
  _viewClick(p) {
    const app = this.app;
    if (ui.hidden) { ui.hidden = false; return; }
    if (app.time.mode !== 'explore' || ui.modal) return;
    this.proj.update(app, ui.vw, ui.vh);
    const hit = pickEntity(app, this.proj, p.x, p.y, { radius: p.pointerType === 'touch' ? 40 : 26 });
    this.select(hit ? hit.id : null);
  },
  _key(e) {
    const app = this.app;
    if (e.ctrlKey || e.metaKey || e.altKey || isTypingTarget(e.target)) return;
    if (this.opening.shown) return;
    const onControl = e.target && (e.target.tagName === 'BUTTON' || (e.target.getAttribute && e.target.getAttribute('role') === 'slider'));
    if (e.code === 'Escape') {
      if (this.help.shown) this.toggleHelp(false);
      else if (this.panel) this.panel = null;
      else if (ui.selectedId) this.select(null);
      else if (ui.hidden) ui.hidden = false;
      return;
    }
    if (e.key === '?' || (e.code === 'Slash' && e.shiftKey)) { this.toggleHelp(); e.preventDefault(); return; }
    if (this.help.shown) return;
    const explore = app.time.mode === 'explore';
    switch (e.code) {
      case 'Space': if (onControl && e.target.tagName === 'BUTTON') return; this.togglePlay(); e.preventDefault(); break;
      case 'ArrowLeft': case 'ArrowRight': {
        const dir = e.code === 'ArrowLeft' ? -1 : 1;
        if (explore) app.seekSim(clamp(app.time.sim + dir * 60, T(TIMELINE.start) - 4 * 3600, T(TIMELINE.end) + 4 * 3600));
        else { const d = app.getSystem('director'); app.seekDoc(clamp(app.time.doc + dir * 10, 0, d && d.duration ? d.duration : 1e9)); }
        e.preventDefault(); break;
      }
      case 'KeyM': this.toggleMap(); this.toast(this.mapShown() ? 'Map on' : 'Map off'); break;
      case 'KeyL': this.toast(this.settings.toggle('labels') ? 'Labels on' : 'Labels off'); break;
      case 'KeyC': this.toast(this.settings.toggle('subtitles') ? 'Subtitles on' : 'Subtitles off'); break;
      case 'KeyF': this.toggleFullscreen(); break;
      case 'KeyH': this.setHidden(!ui.hidden); break;
      case 'KeyG': if (explore) this.togglePanel('goto'); break;
      default: break;
    }
  },

  update(app) {
    const dt = app.time.dt;
    ui.clock += dt;
    const mode = app.time.mode, explore = mode === 'explore';
    const director = app.getSystem('director');
    const state = director && !director.failed && director.state ? director.state : null;
    const controls = app.getSystem('controls');
    const opening = this.opening.shown;
    const root = this.root;
    this.proj.update(app, ui.vw, ui.vh);

    if (root._mode !== mode) { root._mode = mode; root.dataset.mode = mode; }
    setClass(root, 'ph-ui-hidden', ui.hidden);
    setClass(root, 'ph-opening-on', opening);

    // ---- documentary overlay + clock ----
    const sel = ui.selectedId ? app.registry.get(ui.selectedId) : null;
    if (ui.selectedId && !sel) ui.selectedId = null;
    const followed = controls && controls.followId ? app.registry.get(controls.followId) : null;
    this.doc.update(app, opening ? null : state, {
      mode: opening ? 'opening' : mode, hasPost: !!app.getSystem('post'),
      tokyo: explore && ((sel && sel.side === 'jp') || (followed && followed.side === 'jp')),
    });

    // ---- chrome visibility ----
    const active = ui.clock - ui.lastActivity < IDLE_HIDE;
    const showTransport = !explore && !opening && (active || this.overBar || !app.time.playing || this.transport.scrub.scrubbing || this.help.shown || !!(state && state.ended));
    const showExplore = explore && !opening;
    setClass(root, 'ph-chrome-on', showTransport || showExplore);
    if (this._cursorHidden !== (!explore && !opening && !showTransport)) {
      this._cursorHidden = !explore && !opening && !showTransport;
      app.canvas.style.cursor = this._cursorHidden ? 'none' : '';
    }
    this.transport.update(app, director, showTransport);
    this.explore.update(app, showExplore);

    // ---- labels ----
    const labelsOn = this.settings.get('labels') && !opening && !ui.hidden;
    this.labels.update(app, {
      enabled: labelsOn, dt,
      docLabels: !explore && state && Array.isArray(state.labels) ? state.labels : null,
      auto: explore,
      selectedId: explore && !opening ? ui.selectedId : null,
      followId: explore && !opening && controls ? controls.followId : null,
    });

    // ---- panels ----
    const mapOn = !opening && this.mapShown();
    this.map.update(app, mapOn);
    setClass(root, 'ph-map-on', mapOn);
    if (explore && !opening) { this.card.update(app, controls); this.goto.update(app, this.panel === 'goto'); }
    else { setClass(this.card.node, 'ph-on', false); setClass(this.goto.node, 'ph-on', false); this.goto.wasOpen = false; this.card.id = null; }
    setClass(root, 'ph-has-card', explore && !!ui.selectedId);
    setClass(root, 'ph-has-goto', explore && this.panel === 'goto');
    this.toastLine.update();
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
