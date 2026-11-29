// Documentary overlay: chapter title cards, lower-third caption plate, narration subtitles, the clock,
// and a fallback letterbox / fade-to-black for sandboxes that run without the post system.
import { fmtClock, fmtDate, tokyo } from '../../core/timeutil.js';
import { el, setText, setClass, setStyle } from './dom.js';
import { ui } from './state.js';
import { chunkNarration, subtitleBudget, filmLayout, cardFit, keepDesignations } from './layout.js';

export { chunkNarration };

/** Keyed content with an "out, swap, in" fade driven by ui.clock (CSS does the actual fading). */
class Swap {
  constructor(node, apply, outTime = 0.42) { this.node = node; this.apply = apply; this.outTime = outTime; this.key = ''; this.pending = null; this.at = 0; this.shown = false; }
  /** snap: the picture cut or the viewer seeked - the new content replaces the old at once (no cross-fade over a different shot). */
  set(key, data, snap) {
    if (key === this.key) { if (snap && this.pending) this.at = -1; this._tick(); return; }
    if (!key) { this.key = ''; this.pending = null; this._show(false); return; }
    if (this.shown && !ui.instant && !snap) { this._show(false); this.pending = data; this.at = ui.clock + this.outTime; this.key = key; return; }
    this.key = key; this.pending = null; this.apply(data); this._show(true);
  }
  _tick() { if (this.pending && ui.clock >= this.at) { this.apply(this.pending); this.pending = null; this._show(true); } }
  _show(on) { this.shown = on; setClass(this.node, 'ph-on', on); }
}

function parseCaption(c) {
  if (!c) return null;
  if (typeof c === 'string') {
    const parts = c.split(/\s+[·•|]\s+|\n/).map((s) => s.trim()).filter(Boolean);
    return parts.length ? { a: parts[0], b: parts.slice(1).join(' · ') } : null;
  }
  if (typeof c === 'object') {
    const a = c.place || c.title || c.text || c.a || '', b = [c.time, c.sub || c.b].filter(Boolean).join(' · ');
    return a || b ? { a: String(a || b), b: a ? String(b) : '' } : null;
  }
  return null;
}

export class DocHud {
  constructor(app, root, settings, labelLayer) {
    this.app = app; this.settings = settings; this.labelLayer = labelLayer; this.root = root;
    this.vars = {}; this.curTitle = null;

    // fallback letterbox + fade (only driven when no post system is loaded); labels sit above them
    this.fade = el('div.ph-fade');
    this.barTop = el('div.ph-bar.ph-bar-top'); this.barBottom = el('div.ph-bar.ph-bar-bottom');
    root.append(this.barTop, this.barBottom, this.fade, labelLayer);

    // title card
    this.tKicker = el('div.ph-title-kicker'); this.tText = el('h1.ph-title-text'); this.tSub = el('div.ph-title-sub');
    this.title = el('div.ph-title', { aria: { live: 'polite' } }, el('div.ph-title-inner', null, this.tKicker, this.tText, el('i.ph-title-rule'), this.tSub));
    root.append(this.title);
    this.titleSwap = new Swap(this.title, (d) => {
      setText(this.tKicker, keepDesignations(d.kicker || '')); setText(this.tText, keepDesignations(d.text || '')); setText(this.tSub, keepDesignations(d.sub || ''));
      setClass(this.title, 'ph-title-nokicker', !d.kicker); setClass(this.title, 'ph-title-nosub', !d.sub);
      setClass(this.title, 'ph-title-long', String(d.text || '').length > 26);
      setClass(this.title, 'ph-title-wordy', String(d.sub || '').length > 120);
      this.curTitle = d;
    }, 0.6);

    // lower third
    this.lA = el('div.ph-lower-a'); this.lB = el('div.ph-lower-b');
    this.lower = el('div.ph-lower', null, el('i.ph-lower-rule'), el('div.ph-lower-text', null, this.lA, this.lB));
    root.append(this.lower);
    this.lowerSwap = new Swap(this.lower, (d) => { setText(this.lA, keepDesignations(d.a)); setText(this.lB, keepDesignations(d.b || '')); setClass(this.lower, 'ph-lower-single', !d.b); }, 0.36);

    // subtitles
    this.subText = el('span.ph-subs-text');
    this.subs = el('div.ph-subs', { aria: { live: 'off' } }, this.subText);
    root.append(this.subs);
    this.narrKey = ''; this.chunks = null; this.budget = 84;

    // clock
    this.cTime = el('div.ph-clock-time'); this.cDate = el('div.ph-clock-date'); this.cTokyo = el('div.ph-clock-tokyo');
    this.clock = el('div.ph-clock', { aria: { label: 'Hawaii time' } }, this.cTime, this.cDate, this.cTokyo);
    root.append(this.clock);
  }

  resize() {
    // two lines of subtitle text: the character budget of one chunk (layout.js, also asserted by tools/mu2-check.mjs)
    this.budget = subtitleBudget(ui.vw, ui.vh).chars;
    this.narrKey = '';
  }

  _var(name, px) {
    const v = `${Math.round(px * 2) / 2}px`;
    if (this.vars[name] !== v) { this.vars[name] = v; this.root.style.setProperty(name, v); }
  }

  /**
   * state: director.state or null.
   * flags: { mode, hasPost, tokyo (bool override for explore), snap (sim time jumped this frame), lbx (letterbox bar px),
   *          barPx (height of the transport bar box while it is up, else 0), forceSubs (no narration voice can play) }
   */
  update(app, state, flags) {
    const doc = flags.mode === 'doc' && !!state;
    const t = app.time.sim;
    const snap = !!flags.snap;

    // ---- title card ----
    const title = doc && state.title && (state.title.text || state.title.kicker) ? state.title : null;
    this.titleSwap.set(title ? `${title.kicker || ''}|${title.text || ''}|${title.sub || ''}` : '', title, snap);

    // ---- lower third ----
    // keyed on the place only: the time line (a running clock, minute by minute, fast in a time-lapse) is updated in place,
    // so the plate does not fade out and in every time the minute changes
    const cap = doc ? parseCaption(state.caption) : null;
    this.lowerSwap.set(cap && !title ? cap.a : '', cap, snap);
    if (cap && !title && this.lowerSwap.shown && !this.lowerSwap.pending) {
      setText(this.lB, keepDesignations(cap.b || '')); setClass(this.lower, 'ph-lower-single', !cap.b);
    }

    // ---- where things go: the subtitle band sits above the letterbox bar and above the transport bar while that is up; the
    //      lower third above the band; a title card is centred in what remains and gives way upwards (layout.js) ----
    let narr = doc && (this.settings.get('subtitles') || flags.forceSubs) && state.narration && state.narration.text ? state.narration : null;
    const lbx = flags.lbx || 0, barPx = flags.barPx || 0;
    const shownTitle = title && this.titleSwap.shown ? (this.curTitle || title) : null;
    let dense = false;
    if (shownTitle) {
      const fit = cardFit(ui.vw, ui.vh, String(shownTitle.sub || '').length, !!narr, barPx, String(shownTitle.text || '').length, doc ? +state.letterbox || 0 : 0);
      dense = fit.cls === 'ph-title-dense';
      if (fit.hideSubs) narr = null;                 // the card carries the words; subtitles return with the picture
    }
    const L = (this.L = filmLayout(ui.vw, ui.vh, { lbx, barPx, narr: !!narr }));
    this.subsOn = !!narr; this.lowerOn = !!(cap && !title);
    setClass(this.title, 'ph-title-dense', dense);
    this._var('--ph-subs-b', L.subsBase); this._var('--ph-subs-lift', L.lift); this._var('--ph-subs-band', L.bandH);
    this._var('--ph-card-shift', shownTitle ? Math.max(0, L.reserved - lbx) / 2 : 0);

    // ---- subtitles ----
    if (narr) {
      const key = `${narr.id || ''}|${narr.text}|${this.budget}`;
      if (key !== this.narrKey) { this.narrKey = key; this.chunks = chunkNarration(narr.text, this.budget); for (const c of this.chunks) c.text = keepDesignations(c.text); }   // display form built once per line, not per frame
      const dur = (narr.end - narr.start) || 0;
      const now = Number.isFinite(state.t) ? state.t : app.time.doc;
      const u = dur > 0 ? Math.min(0.9999, Math.max(0, (now - narr.start) / dur)) : 0;
      let i = 0;
      while (i < this.chunks.length - 1 && u >= this.chunks[i].w) i++;
      setText(this.subText, this.chunks[i].text);
      setClass(this.subs, 'ph-on', true);
    } else setClass(this.subs, 'ph-on', false);

    // ---- clock ----
    const showClock = flags.mode === 'explore' || (flags.mode === 'doc' && (state ? state.clockVisible !== false : true));
    setClass(this.clock, 'ph-on', showClock && !title);
    if (showClock) {
      setText(this.cTime, fmtClock(t, true));
      setText(this.cDate, `${fmtDate(t)} · Hawaii time`);
      const jp = flags.tokyo || (doc && (state.tokyo || state.tokyoTime || state.tokyoClock || state.japan || state.side === 'jp'));
      setClass(this.clock, 'ph-clock-jp', !!jp);
      if (jp) { const k = tokyo(t); setText(this.cTokyo, `Tokyo ${k.clock} · ${k.date}`); }
    }

    // ---- fallback letterbox / fade when nothing else renders them ----
    const lb = doc && !flags.hasPost ? Math.min(1, Math.max(0, +state.letterbox || 0)) : 0;
    const bar = Math.min(ui.vh * 0.13, Math.max(0, (ui.vh - ui.vw / 2.39) / 2)) * lb;
    setStyle(this.barTop, 'transform', `scaleY(${bar.toFixed(1)})`);
    setStyle(this.barBottom, 'transform', `scaleY(${bar.toFixed(1)})`);
    const fadeAll = doc ? Math.min(1, Math.max(0, +state.fade || 0)) : 0;
    setStyle(this.fade, 'opacity', (flags.hasPost ? 0 : fadeAll).toFixed(3));
    // labels belong to the picture: they go to black with it (whoever renders the fade)
    setStyle(this.labelLayer, 'opacity', (1 - fadeAll).toFixed(2));
  }
}
