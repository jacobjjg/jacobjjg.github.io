// Full-screen overlays: the opening card, the help sheet, and a small toast line.
import { el, button, setText, setClass } from './dom.js';
import { ui } from './state.js';
import { OPENING } from './constants.js';

function switchRow(label, get, set) {
  const b = el('button.ph-switch', { attrs: { type: 'button', role: 'switch' }, aria: { checked: get() ? 'true' : 'false' } }, el('span.ph-switch-label', { text: label }), el('i.ph-switch-knob'));
  b.addEventListener('click', () => { set(!get()); b.setAttribute('aria-checked', get() ? 'true' : 'false'); });
  b.sync = () => b.setAttribute('aria-checked', get() ? 'true' : 'false');
  return b;
}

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
    this.beginBtn = el('button.ph-cta.ph-cta-primary', { attrs: { type: 'button' }, text: OPENING.begin, on: { click: () => hud.begin('doc') } });
    this.exploreBtn = el('button.ph-cta', { attrs: { type: 'button' }, text: OPENING.explore, on: { click: () => hud.begin('explore') } });
    this.node = el('div.ph-opening', { attrs: { role: 'dialog', 'aria-modal': 'true' }, aria: { label: 'Pearl Harbor, December 7, 1941' } },
      el('div.ph-opening-inner', null,
        el('div.ph-opening-date', { text: OPENING.date }),
        el('h1.ph-opening-title', { text: OPENING.title }),
        el('i.ph-opening-rule'),
        el('p.ph-opening-sub', { text: OPENING.sub }),
        el('p.ph-opening-note', null, OPENING.note, el('span.ph-opening-note2', { text: ` ${OPENING.note2}` })),
        el('div.ph-opening-cta', null, this.beginBtn, this.exploreBtn),
        el('div.ph-opening-settings', null,
          el('label.ph-field', null, el('span.ph-field-label', { text: 'Quality' }), this.quality),
          ...this.switches)));
    this.shown = false;
  }
  show(on) {
    this.shown = on;
    setClass(this.node, 'ph-on', on);
    if (on) { for (const b of this.switches) b.sync(); try { this.beginBtn.focus({ preventScroll: true }); } catch (e) { /* ignore */ } }
  }
}

const HELP = [
  ['Playback', [
    ['Space', 'Play / pause'],
    ['← →', 'Back / forward 10 s in the film, 1 minute when exploring'],
    ['C', 'Subtitles'], ['L', 'Labels'], ['M', 'Map'],
    ['F', 'Fullscreen'], ['H', 'Hide the interface'], ['Esc', 'Close panels'], ['?', 'This sheet'],
  ]],
  ['Exploring — camera', [
    ['Drag', 'Orbit around the focus point'],
    ['Wheel / pinch', 'Move closer or farther (3 m to 150 km)'],
    ['Right-drag / two fingers', 'Slide the focus point'],
    ['W A S D  ↑ ↓', 'Fly; Q / E down / up; Shift = fast'],
    ['[  ]', 'Narrower / wider lens'],
    ['Click / tap', 'Select a ship, aircraft or place'],
    ['Double-click', 'Fly to it (follows aircraft)'],
    ['V', 'While following: chase view / fixed bearing'],
    ['G', 'The "Go to" index'],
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
        el('p.ph-help-note', { text: 'Positions and timings follow the historical record; individual movements between documented moments are interpolated.' })));
    this.shown = false;
  }
  show(on) { this.shown = on; setClass(this.node, 'ph-on', on); }
}

export class Toast {
  constructor() { this.node = el('div.ph-toast', { attrs: { role: 'status' }, aria: { live: 'polite' } }); this.until = -1; }
  show(text, seconds = 1.8) { setText(this.node, text); this.until = ui.clock + seconds; setClass(this.node, 'ph-on', true); }
  update() { if (this.until >= 0 && ui.clock > this.until && !ui.instant) { this.until = -1; setClass(this.node, 'ph-on', false); } }
}
