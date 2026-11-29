// Full-screen overlays: the title screen, the end card, the help sheet, and a small toast line.
import { el, button, setText, setClass, fmtRun } from './dom.js';
import { ui } from './state.js';
import { OPENING, ENDCARD } from './constants.js';
import { record } from './ticker.js';

function switchRow(label, get, set) {
  const b = el('button.ph-switch', { attrs: { type: 'button', role: 'switch' }, aria: { checked: get() ? 'true' : 'false' } }, el('span.ph-switch-label', { text: label }), el('i.ph-switch-knob'));
  b.addEventListener('click', () => { set(!get()); b.setAttribute('aria-checked', get() ? 'true' : 'false'); });
  b.sync = () => b.setAttribute('aria-checked', get() ? 'true' : 'false');
  return b;
}
const hintRow = (cls, rows) => el(`div.ph-opening-keys.${cls}`, { aria: { label: 'Controls' } }, ...rows.map(([k, v]) => el('span.ph-key', null, el('kbd', { text: k }), el('span', { text: v }))));

// ======================================================================================================
// Title screen.  The static loader in index.html shows the same date / title / line while the systems load,
// so this card takes over without a jump; its two buttons are the user gesture that unlocks audio ('begin').
// ======================================================================================================
export class Opening {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    const s = hud.settings;
    const tier = app.quality && app.quality.tier ? app.quality.tier : 'high';
    const forced = app.params.has('q') || s.get('quality') !== 'auto';
    this.quality = el('select.ph-select', { aria: { label: 'Picture quality' } },
      ...[['auto', `Automatic${forced ? '' : ` (${tier})`}`], ['low', 'Low'], ['medium', 'Medium'], ['high', 'High'], ['ultra', 'Ultra']]
        .map(([v, text]) => { const o = el('option', { text, attrs: { value: v } }); if ((forced ? tier : 'auto') === v) o.selected = true; return o; }));
    this.quality.addEventListener('change', () => s.setQuality(this.quality.value));
    this.switches = [
      switchRow('Sound', () => s.get('sound'), (v) => s.set('sound', v)),
      switchRow('Narration voice', () => s.get('voice'), (v) => s.set('voice', v)),
      switchRow('Subtitles', () => s.get('subtitles'), (v) => s.set('subtitles', v)),
    ];
    this.runtime = el('span.ph-cta-note');
    this.beginBtn = el('button.ph-cta.ph-cta-primary', { attrs: { type: 'button' }, on: { click: () => hud.begin('doc') } }, el('span', { text: OPENING.begin }), this.runtime);
    this.exploreBtn = el('button.ph-cta', { attrs: { type: 'button' }, on: { click: () => hud.begin('explore') } }, el('span', { text: OPENING.explore }), el('span.ph-cta-note', { text: 'free camera · any minute' }));
    this.node = el('div.ph-opening', { attrs: { role: 'dialog', 'aria-modal': 'true' }, aria: { label: 'Pearl Harbor, 7 December 1941' } },
      el('div.ph-opening-inner', null,
        el('div.ph-opening-date', { text: OPENING.date }),
        el('h1.ph-opening-title', { text: OPENING.title }),
        el('i.ph-opening-rule'),
        el('p.ph-opening-sub', { text: OPENING.sub }),
        el('p.ph-opening-note', null, OPENING.note, el('span.ph-opening-note2', { text: ` ${OPENING.note2}` })),
        el('div.ph-opening-cta', null, this.beginBtn, this.exploreBtn),
        el('div.ph-opening-settings', null,
          el('label.ph-field', null, el('span.ph-field-label', { text: 'Quality' }), this.quality),
          ...this.switches),
        hintRow('ph-keys-kbd', OPENING.keys), hintRow('ph-keys-touch', OPENING.touch)));
    this.shown = false;
  }
  show(on) {
    this.shown = on;
    setClass(this.node, 'ph-on', on);
    if (!on) return;
    for (const b of this.switches) b.sync();
    const d = this.app.getSystem('director'), dur = d && Number.isFinite(d.duration) ? d.duration : 0;
    setText(this.runtime, dur >= 90 ? `${Math.round(dur / 60)} minutes` : dur > 0 ? `${fmtRun(dur)} demo reel` : '');
    try { this.beginBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ }
  }
}

// ======================================================================================================
// End card: shown when the director reports the film has ended.  Figures and the source list come from
// research/chronology.json when it has loaded (nothing is hard-coded); the note is docs/SOURCES.md's closing line.
// ======================================================================================================
const num = (n) => (Number.isFinite(n) ? n.toLocaleString('en-US') : null);
export class EndCard {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.figures = el('div.ph-end-figures');
    this.sources = el('ul.ph-end-sources');
    const link = el('a.ph-end-link', { text: ENDCARD.sourcesLink.text, attrs: { href: app.asset ? app.asset(ENDCARD.sourcesLink.href) : ENDCARD.sourcesLink.href, target: '_blank', rel: 'noopener' } });
    this.replayBtn = el('button.ph-cta.ph-cta-primary', { attrs: { type: 'button' }, text: ENDCARD.replay, on: { click: () => hud.replay() } });
    this.exploreBtn = el('button.ph-cta', { attrs: { type: 'button' }, text: ENDCARD.explore, on: { click: () => hud.begin('explore', true) } });
    this.node = el('div.ph-end', { attrs: { role: 'dialog' }, aria: { label: 'End of the documentary' } },
      el('div.ph-end-inner', null,
        el('div.ph-opening-date', { text: ENDCARD.kicker }),
        el('h1.ph-end-title', { text: ENDCARD.title }),
        el('i.ph-opening-rule'),
        this.figures,
        el('p.ph-end-note', { text: ENDCARD.note }),
        el('div.ph-end-cols', null,
          el('div.ph-end-col', null, el('div.ph-kicker', { text: ENDCARD.sourcesTitle }), this.sources, link)),
        el('div.ph-opening-cta', null, this.replayBtn, this.exploreBtn)));
    this.shown = false; this.filled = '';
  }
  _fill() {
    const key = record.ready ? 'record' : 'fallback';
    if (key === this.filled) return;
    this.filled = key;
    this.sources.textContent = '';
    for (const s of (record.ready && record.sources && record.sources.length ? record.sources : ENDCARD.sources).slice(0, 8)) this.sources.appendChild(el('li', { text: s }));
    this.figures.textContent = '';
    const L = record.ready ? record.losses : null, us = L && L.us, jp = L && L.japan;
    const fig = (value, label) => { if (value) this.figures.appendChild(el('div.ph-end-fig', null, el('b', { text: value }), el('span', { text: label }))); };
    if (us && us.killed) fig(num(us.killed.total), 'Americans killed');
    if (us && us.wounded) fig(num(us.wounded.total), 'wounded');
    if (us && us.summary) fig(num(us.summary.shipsSunkOrDamaged), 'ships sunk or damaged');
    if (us && us.aircraft && us.aircraft.destroyed) fig(num(us.aircraft.destroyed.total), 'U.S. aircraft destroyed');
    if (jp && jp.aircraftLost) fig(num(jp.aircraftLost.total), 'Japanese aircraft lost');
    if (jp && Number.isFinite(jp.killedTotal)) fig(num(jp.killedTotal), 'Japanese killed');
    this.figures.hidden = !this.figures.childNodes.length;
  }
  show(on) {
    if (on === this.shown) { if (on) this._fill(); return; }
    this.shown = on;
    setClass(this.node, 'ph-on', on);
    if (on) { this._fill(); try { this.replayBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
}

const HELP = [
  ['Film and time', [
    ['Space', 'Play / pause'],
    ['← →', 'Back / forward 10 s in the film, 1 minute when exploring'],
    ['[  ]', 'Slower / faster'],
    ['G', 'Chapters (film) · the “Go to” index (exploring)'],
    ['C', 'Subtitles'], ['L', 'Labels'], ['M', 'Map (again: larger)'],
    ['F', 'Fullscreen'], ['H', 'Hide the whole interface'], ['Esc', 'Close panels'], ['?', 'This sheet'],
  ]],
  ['Exploring — camera', [
    ['Drag', 'Orbit around the focus point'],
    ['Wheel / pinch', 'Move closer or farther (3 m to 150 km)'],
    ['Right-drag / two fingers', 'Slide the focus point'],
    ['W A S D  ↑ ↓', 'Fly; Q / E down / up; Shift = fast. Speed grows with height'],
    ['Z  X', 'Narrower / wider lens'],
    ['1 – 9', 'Famous viewpoints (with Shift: at their moment)'],
    ['Click / tap', 'Select a ship, aircraft, place or scene'],
    ['Double-click', 'Fly to it (follows aircraft)'],
    ['V', 'While following: chase view / fixed bearing'],
    ['Gamepad', 'Left stick fly, right stick look, triggers down / up'],
  ]],
];

export class Help {
  constructor(app, hud) {
    this.node = el('div.ph-help', { attrs: { role: 'dialog', 'aria-modal': 'true' }, aria: { label: 'Help' }, on: { click: (e) => { if (e.target === this.node) hud.toggleHelp(false); } } },
      el('div.ph-help-sheet.ph-panel', null,
        el('div.ph-panel-head', null, el('div.ph-kicker', { text: 'Controls' }), button('ph-panel-close', 'close', 'Close (Esc)', () => hud.toggleHelp(false))),
        el('div.ph-help-cols', null, ...HELP.map(([title, rows]) => el('section.ph-help-col', null,
          el('h3', { text: title }),
          el('dl', null, ...rows.map(([k, v]) => el('div.ph-help-row', null, el('dt', { text: k }), el('dd', { text: v }))))))),
        el('p.ph-help-note', { text: 'Ship positions, the times of hits and the routes of units follow the historical record; the exact path of each aircraft and the movements of individual people are interpolated between documented events.' })));
    this.shown = false;
  }
  show(on) { this.shown = on; setClass(this.node, 'ph-on', on); }
}

export class Toast {
  constructor() { this.node = el('div.ph-toast', { attrs: { role: 'status' }, aria: { live: 'polite' } }); this.until = -1; }
  show(text, seconds = 1.8) { setText(this.node, text); this.until = ui.clock + seconds; setClass(this.node, 'ph-on', true); }
  hide() { this.until = -1; setClass(this.node, 'ph-on', false); }
  update() { if (this.until >= 0 && ui.clock > this.until && !ui.instant) { this.until = -1; setClass(this.node, 'ph-on', false); } }
}
