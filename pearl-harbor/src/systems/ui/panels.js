// Explore-mode panels: the "Go to" index of everything in the registry, and the entity info card.
import { fmtClock } from '../../core/timeutil.js';
import { el, button, setText, setClass, icon } from './dom.js';
import { ui } from './state.js';
import { SHIP_TYPES, AIRCRAFT_TYPES } from './constants.js';
import { shipTypeKey, shipTypeName, subLine, kindLine, classLine, statusLines, infoRows, positionText, aircraftType, isLeader } from './describe.js';

const byName = (a, b) => String(a.name || a.id).localeCompare(String(b.name || b.id));

// ======================================================================================================
// Go to
// ======================================================================================================
export class GotoPanel {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.search = el('input.ph-goto-search', { attrs: { type: 'search', placeholder: 'Find a ship, airfield, unit…', autocomplete: 'off', spellcheck: 'false' }, aria: { label: 'Filter the list' } });
    this.search.addEventListener('input', () => this._filter());
    this.search.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (this.search.value) { this.search.value = ''; this._filter(); e.stopPropagation(); } } });
    this.list = el('div.ph-goto-list');
    this.empty = el('div.ph-goto-empty', { text: 'Nothing matches.' });
    this.node = el('div.ph-goto.ph-panel', { attrs: { role: 'dialog' }, aria: { label: 'Go to' } },
      el('div.ph-panel-head', null, el('div.ph-kicker', { text: 'Go to' }), button('ph-panel-close', 'close', 'Close (Esc)', () => hud.togglePanel('goto', false))),
      el('label.ph-goto-searchrow', null, icon('search'), this.search),
      this.list, this.empty);
    this.sig = ''; this.sections = []; this.checkAt = 0; this.openState = new Map();
  }

  _signature() {
    const app = this.app, p = app.plan;
    return `${app.registry.byId.size}|${p && p.flights ? p.flights.length : 0}|${p && p.ordnance ? p.ordnance.length : 0}`;
  }

  /** Sections: [{ id, title, open, items: [{ id, name, sub, side, seek, follow }] }] */
  _collect() {
    const app = this.app, reg = app.registry, plan = app.plan, t = app.time.sim;
    const out = [];
    const flights = plan && Array.isArray(plan.flights) ? plan.flights : reg.list('aircraft');
    const flightOf = (id) => (plan && plan.flightById && plan.flightById.get(id)) || reg.get(id);
    const nameOf = (id) => { const e = reg.get(id); return e ? (e.name || id) : null; };

    // ---- shortcuts: ride along with an attack ----
    const shortcuts = [];
    const fromOrdnance = (kind, title, max) => {
      if (!plan || !Array.isArray(plan.ordnance)) return 0;
      const seen = new Set(); let n = 0;
      const list = plan.ordnance.filter((o) => o.kind === kind && o.by && flightOf(o.by)).sort((a, b) => (a.result === 'hit' ? 0 : 1) - (b.result === 'hit' ? 0 : 1) || a.t0 - b.t0);
      for (const o of list) {
        const key = o.targetId || o.by;
        if (seen.has(key)) continue;
        seen.add(key);
        const f = flightOf(o.by), target = o.targetId && nameOf(o.targetId);
        shortcuts.push({ id: f.id, name: target ? `${title} on ${target.replace(/^USS /, '')}` : `${title}`, sub: `${fmtClock(o.t0, true)} · ${f.unit || f.name || ''}`, side: f.side, seek: o.t0 - 24, follow: true, at: o.t0 });
        if (++n >= max) break;
      }
      return n;
    };
    const fromPhase = (type, title, max) => {
      let n = 0;
      for (const f of flights) {
        if (f.type !== type || !isLeader(f) || typeof f.state !== 'function' || !Number.isFinite(f.t0) || !Number.isFinite(f.t1)) continue;
        let at = null;
        for (let s = f.t0; s <= f.t1; s += 20) { let st = null; try { st = f.state(s); } catch (err) { break; } if (st && st.phase === 'attack') { at = s; break; } }
        if (at == null) continue;
        shortcuts.push({ id: f.id, name: `${title} — ${f.unit || f.name || f.id}`, sub: fmtClock(at, true), side: f.side, seek: at - 5, follow: true, at });
        if (++n >= max) break;
      }
      return n;
    };
    if (flights.length) {
      if (!fromOrdnance('torpedo', 'Torpedo run', 6)) fromPhase('b5n', 'Follow a torpedo plane', 4);
      if (!fromOrdnance('bomb250', 'Dive-bombing attack', 3)) fromPhase('d3a', 'Follow a dive bomber', 2);
      fromOrdnance('bomb800', 'High-level bombing run', 2);
      shortcuts.sort((a, b) => a.at - b.at);
      if (shortcuts.length) out.push({ id: 'ride', title: 'Follow an attack', open: true, items: shortcuts });
    }

    // ---- ships ----
    const ships = reg.list('ship');
    const shipSections = (side, prefix, openFirst) => {
      const groups = new Map();
      for (const e of ships) { if (e.side !== side) continue; const k = shipTypeKey(e); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
      const keys = [...groups.keys()].sort((a, b) => SHIP_TYPES[a].rank - SHIP_TYPES[b].rank);
      keys.forEach((k, i) => out.push({
        id: `${side}_${k}`, title: `${prefix} ${SHIP_TYPES[k].plural.toLowerCase()}`, open: openFirst && i === 0,
        items: groups.get(k).sort(byName).map((e) => ({ id: e.id, name: e.name || e.id, sub: [e.hull || (e.info && e.info.hull), e.class ? `${e.class} class` : (k === 'AUX' ? shipTypeName(e) : null)].filter(Boolean).join(' · '), side: e.side })),
      }));
    };
    shipSections('us', 'U.S.', true);
    shipSections('jp', 'Japanese', false);
    const others = ships.filter((e) => e.side !== 'us' && e.side !== 'jp');
    if (others.length) out.push({ id: 'ships_other', title: 'Other vessels', open: false, items: others.sort(byName).map((e) => ({ id: e.id, name: e.name || e.id, sub: subLine(e), side: e.side })) });

    // ---- places ----
    const places = reg.list('place');
    const isField = (e) => /field|airfield|air station|\bnas\b|mcas|air base/i.test(`${e.name} ${(e.info && (e.info.kind || e.info.type)) || ''}`);
    const fields = places.filter(isField).sort(byName), rest = places.filter((e) => !isField(e)).sort(byName);
    if (fields.length) out.push({ id: 'fields', title: 'Airfields', open: !ships.length, items: fields.map((e) => ({ id: e.id, name: e.name, sub: subLine(e), side: e.side })) });
    if (rest.length) out.push({ id: 'places', title: 'Places', open: false, items: rest.map((e) => ({ id: e.id, name: e.name, sub: subLine(e), side: e.side })) });

    // ---- aircraft groups ----
    if (flights.length) {
      const groups = new Map();
      for (const f of flights) {
        const key = `${f.side}|${f.group || f.unit || f.type || 'aircraft'}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { name: f.group || f.unit || (aircraftType(f) ? aircraftType(f).role : 'Aircraft'), side: f.side, n: 0, lead: null, type: f.type, wave: f.wave, t0: Infinity }));
        g.n++;
        if (!g.lead || (isLeader(f) && !isLeader(g.lead))) g.lead = f;
        if (Number.isFinite(f.t0)) g.t0 = Math.min(g.t0, f.t0);
      }
      for (const [side, title] of [['jp', 'Japanese air groups'], ['us', 'U.S. aircraft'], ['civ', 'Civilian aircraft']]) {
        const items = [...groups.values()].filter((g) => g.side === side).sort((a, b) => (a.wave || 0) - (b.wave || 0) || String(a.name).localeCompare(String(b.name)))
          .map((g) => { const a = AIRCRAFT_TYPES[String(g.type || '').toLowerCase()]; return { id: g.lead.id, name: String(g.name), sub: `${g.n} × ${a ? a.short : String(g.type || 'aircraft').toUpperCase()}${g.wave ? ` · wave ${g.wave}` : ''}`, side: g.side, follow: true, window: [g.lead.t0, g.lead.t1] }; });
        if (items.length) out.push({ id: `air_${side}`, title, open: false, items });
      }
    }

    // ---- formations, people ----
    const grp = reg.list('group');
    if (grp.length) out.push({ id: 'groups', title: 'Formations', open: false, items: grp.slice().sort(byName).map((e) => ({ id: e.id, name: e.name || e.id, sub: subLine(e), side: e.side })) });
    const people = reg.list('person');
    if (people.length) out.push({ id: 'people', title: 'People', open: false, items: people.slice(0, 80).sort(byName).map((e) => ({ id: e.id, name: e.name || e.id, sub: subLine(e), side: e.side })) });
    return out;
  }

  rebuild() {
    this.sig = this._signature();
    const sections = this._collect();
    this.list.textContent = '';
    this.sections = sections.map((sec) => {
      const items = el('div.ph-goto-items');
      for (const it of sec.items) {
        it.node = el('button.ph-goto-item', { attrs: { type: 'button' }, data: { side: it.side || 'none' }, on: { click: () => this.hud.goTo(it) } },
          el('i.ph-pip'), el('span.ph-goto-name', { text: it.name }), it.sub ? el('span.ph-goto-sub', { text: it.sub }) : null);
        it.hay = `${it.name} ${it.sub || ''} ${it.id}`.toLowerCase();
        items.appendChild(it.node);
      }
      const open = this.openState.has(sec.id) ? this.openState.get(sec.id) : sec.open;
      const head = el('button.ph-goto-head', { attrs: { type: 'button' }, aria: { expanded: open ? 'true' : 'false' } },
        icon('chevron'), el('span.ph-goto-title', { text: sec.title }), el('span.ph-goto-count', { text: String(sec.items.length) }));
      const node = el('section.ph-goto-sec', null, head, items);
      node.classList.toggle('ph-open', open);
      head.addEventListener('click', () => { const o = !node.classList.contains('ph-open'); node.classList.toggle('ph-open', o); head.setAttribute('aria-expanded', o ? 'true' : 'false'); this.openState.set(sec.id, o); });
      this.list.appendChild(node);
      return { ...sec, node, head };
    });
    if (!this.sections.length) this.list.appendChild(el('div.ph-goto-empty.ph-on', { text: 'Nothing is registered yet.' }));
    this._filter();
  }

  _filter() {
    const q = this.search.value.trim().toLowerCase();
    let any = false;
    for (const sec of this.sections) {
      let n = 0;
      for (const it of sec.items) { const hit = !q || it.hay.includes(q); it.node.hidden = !hit; if (hit) n++; }
      sec.node.hidden = n === 0;
      sec.node.classList.toggle('ph-filtering', !!q);
      if (n) any = true;
    }
    this.empty.classList.toggle('ph-on', !any && this.sections.length > 0);
  }

  update(app, open) {
    setClass(this.node, 'ph-on', open);
    if (!open) { this.wasOpen = false; return; }
    if (!this.wasOpen) { this.wasOpen = true; this.rebuild(); this.checkAt = ui.clock + 1; return; }
    if (ui.clock >= this.checkAt) { this.checkAt = ui.clock + 1; if (this._signature() !== this.sig) this.rebuild(); }
  }
}

// ======================================================================================================
// Info card
// ======================================================================================================
export class InfoCard {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.kind = el('div.ph-kicker.ph-card-kind'); this.name = el('h2.ph-card-name'); this.cls = el('div.ph-card-class');
    this.nowHead = el('div.ph-card-nowhead'); this.now = el('div.ph-card-now'); this.nowLines = [];
    this.facts = el('dl.ph-card-facts'); this.pos = el('div.ph-card-pos');
    this.focusBtn = button('ph-btn-wide', 'target', 'Fly the camera to it', () => hud.focusSelected(), 'Focus');
    this.followBtn = button('ph-btn-wide ph-toggle', 'follow', 'Keep the camera on it', () => hud.followSelected(), 'Follow');
    this.frameBtn = button('ph-btn-wide ph-toggle', null, 'Chase view: the camera turns with it (V)', () => hud.toggleFollowFrame(), 'Chase');
    this.node = el('div.ph-card.ph-panel', { attrs: { role: 'dialog' }, aria: { label: 'Selected' } },
      el('div.ph-panel-head', null, el('i.ph-pip'), this.kind, button('ph-panel-close', 'close', 'Close (Esc)', () => hud.select(null))),
      el('div.ph-card-body', null, this.name, this.cls, el('div.ph-card-nowbox', null, this.nowHead, this.now), this.facts, this.pos),
      el('div.ph-card-actions', null, this.focusBtn, this.followBtn, this.frameBtn, button('ph-btn-wide', null, 'Close (Esc)', () => hud.select(null), 'Close')));
    this.id = null; this.nextAt = 0;
  }

  _fill(e) {
    setText(this.kind, kindLine(e));
    setText(this.name, e.name || e.id);
    const c = classLine(e);
    setText(this.cls, c); this.cls.hidden = !c;
    this.node.dataset.side = e.side || 'none';
    this.facts.textContent = '';
    for (const r of infoRows(e)) {
      this.facts.appendChild(el(`div.ph-fact${r.wide ? '.ph-fact-wide' : ''}`, null, el('dt', { text: r.label }), el('dd', { text: r.value })));
    }
    this.node.querySelector('.ph-card-body').scrollTop = 0;
  }

  update(app, controls) {
    const e = ui.selectedId ? app.registry.get(ui.selectedId) : null;
    setClass(this.node, 'ph-on', !!e);
    if (!e) { this.id = null; return; }
    const fresh = this.id !== e.id;
    if (fresh) { this.id = e.id; this._fill(e); this.nextAt = 0; }
    if (!fresh && ui.clock < this.nextAt && !ui.instant) return;       // live block refreshes at 4 Hz
    this.nextAt = ui.clock + 0.25;
    const t = app.time.sim;
    setText(this.nowHead, `At ${fmtClock(t, true)}`);
    const lines = statusLines(app, e, t);
    for (let i = 0; i < Math.max(lines.length, this.nowLines.length); i++) {
      let n = this.nowLines[i];
      if (!n) { n = this.nowLines[i] = el('p'); this.now.appendChild(n); }
      setText(n, lines[i] || ''); if (n.hidden !== !lines[i]) n.hidden = !lines[i];
    }
    setText(this.pos, positionText(e, t));
    const following = !!controls && controls.followId === e.id;
    if (this.followBtn._v !== following) { this.followBtn._v = following; this.followBtn.setAttribute('aria-pressed', following ? 'true' : 'false'); setText(this.followBtn.lastChild, following ? 'Following' : 'Follow'); }
    const chase = following && controls.followFrame === 'heading';
    if (this.frameBtn.hidden !== !following) this.frameBtn.hidden = !following;
    if (this.frameBtn._v !== chase) { this.frameBtn._v = chase; this.frameBtn.setAttribute('aria-pressed', chase ? 'true' : 'false'); }
    const hasControls = !!controls;
    if (this.focusBtn.hidden !== !hasControls) { this.focusBtn.hidden = !hasControls; this.followBtn.hidden = !hasControls; }
  }
}
