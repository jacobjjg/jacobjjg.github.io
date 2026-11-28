// Documentary overlay: chapter title cards, lower-third caption plate, narration subtitles, the clock,
// and a fallback letterbox / fade-to-black for sandboxes that run without the post system.
import { fmtClock, fmtDate, tokyo } from '../../core/timeutil.js';
import { el, setText, setClass, setStyle } from './dom.js';
import { ui } from './state.js';

/** Keyed content with an "out, swap, in" fade driven by ui.clock (CSS does the actual fading). */
class Swap {
  constructor(node, apply, outTime = 0.42) { this.node = node; this.apply = apply; this.outTime = outTime; this.key = ''; this.pending = null; this.at = 0; this.shown = false; }
  set(key, data) {
    if (key === this.key) { this._tick(); return; }
    if (!key) { this.key = ''; this.pending = null; this._show(false); return; }
    if (this.shown && !ui.instant) { this._show(false); this.pending = data; this.at = ui.clock + this.outTime; this.key = key; return; }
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

/** Split narration into chunks that fit two subtitle lines; returns [{ text, w (cumulative weight 0..1) }]. */
export function chunkNarration(text, budget) {
  const words = String(text).replace(/\s+/g, ' ').trim().split(' ');
  const chunks = [];
  let cur = '';
  const push = () => { if (cur) chunks.push(cur); cur = ''; };
  for (let i = 0; i < words.length; i++) {
    const w = words[i];
    if (cur && cur.length + 1 + w.length > budget) push();
    cur = cur ? `${cur} ${w}` : w;
    // prefer to break after a sentence end once the chunk is reasonably full
    if (/[.!?;:]["'”’)]?$/.test(w) && cur.length > budget * 0.55 && i < words.length - 1) push();
  }
  push();
  // avoid a tiny orphan at the end: rebalance the last two chunks
  if (chunks.length > 1 && chunks[chunks.length - 1].length < budget * 0.22) {
    const all = `${chunks[chunks.length - 2]} ${chunks[chunks.length - 1]}`.split(' ');
    const half = Math.ceil(all.join(' ').length / 2);
    let a = '';
    while (all.length && (a.length + all[0].length) < half) a = a ? `${a} ${all.shift()}` : all.shift();
    if (a && all.length && a.length <= budget && all.join(' ').length <= budget) { chunks[chunks.length - 2] = a; chunks[chunks.length - 1] = all.join(' '); }
  }
  const total = chunks.reduce((s, c) => s + c.length + 12, 0);
  let acc = 0;
  return chunks.map((c) => { acc += (c.length + 12) / total; return { text: c, w: acc }; });
}

export class DocHud {
  constructor(app, root, settings, labelLayer) {
    this.app = app; this.settings = settings; this.labelLayer = labelLayer;

    // fallback letterbox + fade (only driven when no post system is loaded); labels sit above them
    this.fade = el('div.ph-fade');
    this.barTop = el('div.ph-bar.ph-bar-top'); this.barBottom = el('div.ph-bar.ph-bar-bottom');
    root.append(this.barTop, this.barBottom, this.fade, labelLayer);

    // title card
    this.tKicker = el('div.ph-title-kicker'); this.tText = el('h1.ph-title-text'); this.tSub = el('div.ph-title-sub');
    this.title = el('div.ph-title', { aria: { live: 'polite' } }, el('div.ph-title-inner', null, this.tKicker, this.tText, el('i.ph-title-rule'), this.tSub));
    root.append(this.title);
    this.titleSwap = new Swap(this.title, (d) => {
      setText(this.tKicker, d.kicker || ''); setText(this.tText, d.text || ''); setText(this.tSub, d.sub || '');
      setClass(this.title, 'ph-title-nokicker', !d.kicker); setClass(this.title, 'ph-title-nosub', !d.sub);
      setClass(this.title, 'ph-title-long', String(d.text || '').length > 26);
    }, 0.6);

    // lower third
    this.lA = el('div.ph-lower-a'); this.lB = el('div.ph-lower-b');
    this.lower = el('div.ph-lower', null, el('i.ph-lower-rule'), el('div.ph-lower-text', null, this.lA, this.lB));
    root.append(this.lower);
    this.lowerSwap = new Swap(this.lower, (d) => { setText(this.lA, d.a); setText(this.lB, d.b || ''); setClass(this.lower, 'ph-lower-single', !d.b); }, 0.36);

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
    // two lines of subtitle text: characters per line from the plate width and the subtitle font size
    const font = Math.max(15, Math.min(ui.em * 1.42, ui.vw * 0.05));
    const width = Math.min(ui.vw * 0.9, font * 34);
    this.budget = Math.max(36, Math.floor((width / (font * 0.5)) * 2 * 0.88));
    this.narrKey = '';
  }

  /**
   * state: director.state or null.  flags: { mode, hasPost, tokyo (bool override for explore) }
   */
  update(app, state, flags) {
    const doc = flags.mode === 'doc' && !!state;
    const t = app.time.sim;

    // ---- title card ----
    const title = doc && state.title && (state.title.text || state.title.kicker) ? state.title : null;
    this.titleSwap.set(title ? `${title.kicker || ''}|${title.text || ''}|${title.sub || ''}` : '', title);

    // ---- lower third ----
    const cap = doc ? parseCaption(state.caption) : null;
    this.lowerSwap.set(cap && !title ? `${cap.a}|${cap.b}` : '', cap);

    // ---- subtitles ----
    const narr = doc && this.settings.get('subtitles') && state.narration && state.narration.text ? state.narration : null;
    if (narr) {
      const key = `${narr.id || ''}|${narr.text}|${this.budget}`;
      if (key !== this.narrKey) { this.narrKey = key; this.chunks = chunkNarration(narr.text, this.budget); }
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
