// Explore-mode panels: the "Go to" index of everything in the registry, and the entity info card.
import { T, fmtClock } from '../../core/timeutil.js';
import { el, button, setText, setClass, icon, fmtRun } from './dom.js';
import { ui } from './state.js';
import { SHIP_TYPES, BOOKMARKS, PLACES, aircraftTypeInfo } from './constants.js';
import { shipTypeKey, shipTypeName, subLine, labelName, kindLine, classLine, statusLines, infoRows, positionText, aircraftType, isLeader, keyMoments, vignetteRows, vignetteOf, provenance } from './describe.js';
import { ABOUT } from './constants.js';
import { chapterKeyCap } from './layout.js';
import { displayName, isVignette, isAirUnit } from './titles.js';
import { record } from './ticker.js';

const byName = (a, b) => displayName(a).localeCompare(displayName(b));
const placeName = (e) => (PLACES[e.id] && PLACES[e.id].name) || displayName(e);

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
    const nameOf = (id) => { const e = reg.get(id); return e ? displayName(e) : null; };

    // ---- famous viewpoints (keys 1 - 9) ----
    out.push({ id: 'views', title: 'Famous viewpoints', open: true, items: BOOKMARKS.map((b, i) => ({ id: `bookmark_${i}`, bookmark: i, name: b.title, sub: `${fmtClock(T(b.t), true)} · key ${i + 1}`, side: 'none' })) });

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
        shortcuts.push({ id: f.id, name: target ? `${title} on ${target.replace(/^USS /, '')}` : `${title}`, sub: `${fmtClock(o.t0, true)} · ${labelName(f)}`, side: f.side, seek: o.t0 - 24, follow: true, at: o.t0 });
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
        shortcuts.push({ id: f.id, name: `${title} — ${labelName(f)}`, sub: fmtClock(at, true), side: f.side, seek: at - 5, follow: true, at });
        if (++n >= max) break;
      }
      return n;
    };
    if (flights.length) {
      if (!fromOrdnance('torpedo', 'Torpedo run', 6)) fromPhase('b5n', 'Follow a torpedo plane', 4);
      if (!fromOrdnance('bomb250', 'Dive-bombing attack', 3)) fromPhase('d3a', 'Follow a dive bomber', 2);
      fromOrdnance('bomb800', 'High-level bombing run', 2);
      shortcuts.sort((a, b) => a.at - b.at);
      if (shortcuts.length) out.push({ id: 'ride', title: 'Follow an attack', open: false, items: shortcuts });
    }

    // ---- ships ----
    const ships = reg.list('ship');
    const shipSections = (side, prefix, openFirst) => {
      const groups = new Map();
      for (const e of ships) { if (e.side !== side) continue; const k = shipTypeKey(e); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(e); }
      const keys = [...groups.keys()].sort((a, b) => SHIP_TYPES[a].rank - SHIP_TYPES[b].rank);
      keys.forEach((k, i) => out.push({
        id: `${side}_${k}`, title: `${prefix} ${SHIP_TYPES[k].plural.toLowerCase()}`, open: openFirst && i === 0,
        items: groups.get(k).sort(byName).map((e) => ({ id: e.id, name: displayName(e), sub: [e.hull || (e.info && e.info.hull), e.class ? `${e.class} class` : (k === 'AUX' ? shipTypeName(e) : null)].filter(Boolean).join(' · '), side: e.side })),
      }));
    };
    shipSections('us', 'U.S.', true);
    shipSections('jp', 'Japanese', false);
    const others = ships.filter((e) => e.side !== 'us' && e.side !== 'jp');
    if (others.length) out.push({ id: 'ships_other', title: 'Other vessels', open: false, items: others.sort(byName).map((e) => ({ id: e.id, name: displayName(e), sub: subLine(e), side: e.side })) });

    // ---- places ----
    const places = reg.list('place');
    const isField = (e) => /field|airfield|air station|\bnas\b|mcas|air base/i.test(`${e.name} ${(e.info && (e.info.kind || e.info.type)) || ''}`);
    const listed = places.filter((e) => !(PLACES[e.id] && PLACES[e.id].rank >= 4));
    const fields = listed.filter(isField).sort(byName), rest = listed.filter((e) => !isField(e)).sort(byName);
    if (fields.length) out.push({ id: 'fields', title: 'Airfields', open: false, items: fields.map((e) => ({ id: e.id, name: placeName(e), sub: subLine(e), side: e.side })) });
    if (rest.length) out.push({ id: 'places', title: 'Places', open: false, items: rest.map((e) => ({ id: e.id, name: placeName(e), sub: subLine(e), side: e.side })) });

    // ---- air units (the battle plan's groups; fixtures without them fall back to grouping flights by name) ----
    const units = reg.list('group').filter(isAirUnit);
    if (units.length) {
      for (const [side, title] of [['jp', 'Japanese air units'], ['us', 'U.S. aircraft'], ['civ', 'Civilian aircraft']]) {
        const items = units.filter((g) => g.side === side).sort((a, b) => (((a.group && a.group.wave) || 0) - ((b.group && b.group.wave) || 0)) || byName(a, b))
          .map((g) => { const lead = flightOf((g.group && g.group.leaderId) || (g.info && g.info.leaderId)); return { id: g.id, name: labelName(g), sub: subLine(g, app), side: g.side, follow: true, window: lead ? [lead.t0, lead.t1] : null }; });
        if (items.length) out.push({ id: `air_${side}`, title, open: false, items });
      }
    } else if (flights.length) {
      const groups = new Map();
      for (const f of flights) {
        const key = `${f.side}|${f.group || f.unit || f.type || 'aircraft'}`;
        let g = groups.get(key);
        if (!g) groups.set(key, (g = { name: f.group || f.unit || aircraftType(f).role, side: f.side, n: 0, lead: null, type: f.type, wave: f.wave, t0: Infinity }));
        g.n++;
        if (!g.lead || (isLeader(f) && !isLeader(g.lead))) g.lead = f;
      }
      for (const [side, title] of [['jp', 'Japanese air units'], ['us', 'U.S. aircraft'], ['civ', 'Civilian aircraft']]) {
        const items = [...groups.values()].filter((g) => g.side === side).sort((a, b) => (a.wave || 0) - (b.wave || 0) || String(a.name).localeCompare(String(b.name)))
          .map((g) => { const a = aircraftTypeInfo(g.type); return { id: g.lead.id, name: String(g.name), sub: `${g.n} × ${a.short}${g.wave ? ` · wave ${g.wave}` : ''}`, side: g.side, follow: true, window: [g.lead.t0, g.lead.t1] }; });
        if (items.length) out.push({ id: `air_${side}`, title, open: false, items });
      }
    }

    // ---- people and moments (the vignettes, in the order of the morning), other formations, people ----
    const grp = reg.list('group');
    const vig = grp.filter(isVignette).map((e) => {
      const v = vignetteOf(app, e);
      const c = (v && v.camera) || (e.info && e.info.camera) || {}, t0 = v && v.t0 ? T(v.t0) : null, tc = c.t ? T(c.t) : t0;
      return { id: e.id, name: displayName(e), sub: `${t0 != null ? fmtClock(t0) : ''}${e.info && e.info.staged === false ? ' · marker only' : ''}`, side: e.side, seek: tc != null ? tc : undefined, at: t0 != null ? t0 : 1e9,
        view: Number.isFinite(c.dist) ? { dist: c.dist, az: c.az, el: c.el, fov: c.fov } : null };
    }).sort((a, b) => a.at - b.at || a.name.localeCompare(b.name));
    if (vig.length) out.push({ id: 'vignettes', title: 'People and moments', open: false, items: vig });
    const other = grp.filter((e) => !isVignette(e) && !isAirUnit(e));
    if (other.length) out.push({ id: 'groups', title: 'Formations', open: false, items: other.slice().sort(byName).map((e) => ({ id: e.id, name: displayName(e), sub: subLine(e, app), side: e.side })) });
    const people = reg.list('person');
    if (people.length) out.push({ id: 'people', title: 'People', open: false, items: people.slice(0, 80).sort(byName).map((e) => ({ id: e.id, name: displayName(e), sub: subLine(e), side: e.side })) });
    return out;
  }

  rebuild() {
    this.sig = this._signature();
    const sections = this._collect();
    this.list.textContent = '';
    this.sections = sections.map((sec) => {
      const items = el('div.ph-goto-items');
      for (const it of sec.items) {
        it.node = el('button.ph-goto-item', { attrs: { type: 'button' }, data: { side: it.side || 'none' }, on: { click: () => (it.bookmark != null ? this.hud.goBookmark(it.bookmark, true) : this.hud.goTo(it)) } },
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
// Info card: who / what it is, what it is doing now, its key moments (buttons that seek), the researched record
// ======================================================================================================
export class InfoCard {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.kind = el('div.ph-kicker.ph-card-kind'); this.name = el('h2.ph-card-name'); this.cls = el('div.ph-card-class'); this.lede = el('p.ph-card-lede');
    this.nowHead = el('div.ph-card-nowhead'); this.now = el('div.ph-card-now'); this.nowLines = [];
    this.momentsHead = el('div.ph-card-sechead', { text: 'Key moments' }); this.moments = el('div.ph-card-moments');
    this.facts = el('dl.ph-card-facts'); this.pos = el('div.ph-card-pos');
    this.focusBtn = button('ph-btn-wide', 'target', 'Fly the camera to it', () => hud.focusSelected(), 'Focus');
    this.followBtn = button('ph-btn-wide ph-toggle', 'follow', 'Keep the camera on it', () => hud.followSelected(), 'Follow');
    this.frameBtn = button('ph-btn-wide ph-toggle', null, 'Chase view: the camera turns with it (V)', () => hud.toggleFollowFrame(), 'Chase');
    this.nowBox = el('div.ph-card-nowbox', null, this.nowHead, this.now);
    // "how we know": documented position / reconstructed path, the research's confidence and basis, and the way to the full statement
    this.provTag = el('div.ph-card-provtag');
    this.provText = el('div.ph-card-provtext');
    this.prov = el('div.ph-card-prov', null, el('div.ph-card-sechead', { text: 'How we know' }), this.provText,
      el('button.ph-linkbtn', { attrs: { type: 'button' }, text: ABOUT.link, on: { click: (e) => { e.stopPropagation(); hud.toggleAbout(true); } } }));
    this.body = el('div.ph-card-body', null, this.name, this.cls, this.provTag, this.lede, this.nowBox, this.momentsHead, this.moments, this.facts, this.prov, this.pos);
    this.node = el('div.ph-card.ph-panel', { attrs: { role: 'dialog' }, aria: { label: 'Selected' } },
      el('div.ph-panel-head', null, el('i.ph-pip'), this.kind, button('ph-panel-close', 'close', 'Close (Esc)', () => hud.select(null))),
      this.body,
      el('div.ph-card-actions', null, this.focusBtn, this.followBtn, this.frameBtn));
    this.id = null; this.nextAt = 0; this.momentList = []; this.recordSeen = false;
  }

  _moments(e) {
    this.momentList = keyMoments(this.app, e, record.ready ? record.events : null);
    this.moments.textContent = '';
    for (const m of this.momentList) {
      m.node = el(`button.ph-card-moment${m.long ? '.ph-card-moment-long' : ''}`, { attrs: { type: 'button' }, title: 'Go to this moment',
        on: { click: (ev) => { ev.stopPropagation(); this.hud.goTo({ id: e.id, seek: m.t - (m.lead != null ? m.lead : 6), follow: e.kind === 'aircraft' || isAirUnit(e), view: m.view || null, keepPanel: true }); } } },
        el('span.ph-card-moment-t', { text: fmtClock(m.t, m.t % 60 !== 0) }), el('span.ph-card-moment-x', { text: m.text }));
      this.moments.appendChild(m.node);
    }
    const none = !this.momentList.length;
    this.momentsHead.hidden = none; this.moments.hidden = none;
    this.momentAt = -2;
  }

  _fill(e) {
    const app = this.app;
    setText(this.kind, kindLine(e));
    const pc = e.kind === 'place' ? PLACES[e.id] : null;
    setText(this.name, pc && pc.name && pc.rank >= 3 ? pc.name : displayName(e));
    const c = isAirUnit(e) ? subLine(e, app) : classLine(e);
    setText(this.cls, c); this.cls.hidden = !c;
    const vr = isVignette(e) ? vignetteRows(app, e) : null;
    const lede = !vr && e.info && typeof e.info.text === 'string' ? e.info.text : (isAirUnit(e) && e.info && e.info.leader ? `Led by ${e.info.leader}.` : '');
    setText(this.lede, lede); this.lede.hidden = !lede;
    this.node.dataset.side = e.side || 'none';
    this.facts.textContent = '';
    for (const r of (vr ? vr.rows : infoRows(e))) {
      this.facts.appendChild(el(`div.ph-fact${r.wide ? '.ph-fact-wide' : ''}`, null, el('dt', { text: r.label }), el('dd', { text: r.value })));
    }
    const pv = provenance(app, e);
    setText(this.provTag, pv.tag); this.provTag.dataset.k = pv.kind;
    this.provText.textContent = '';
    for (const line of pv.lines) this.provText.appendChild(el('p', { text: line }));
    this._moments(e);
    this.recordSeen = record.ready;
    this.body.scrollTop = 0;
  }

  update(app, controls) {
    const e = ui.selectedId ? app.registry.get(ui.selectedId) : null;
    setClass(this.node, 'ph-on', !!e);
    if (!e) { this.id = null; return; }
    const fresh = this.id !== e.id;
    if (fresh) { this.id = e.id; this._fill(e); this.nextAt = 0; }
    if (!fresh && ui.clock < this.nextAt && !ui.instant) return;       // live block refreshes at 4 Hz
    this.nextAt = ui.clock + 0.25;
    if (!this.recordSeen && record.ready && e.kind === 'place') { this.recordSeen = true; this._moments(e); }   // the chronology arrived late
    const t = app.time.sim;
    setText(this.nowHead, `At ${fmtClock(t, true)}`);
    const lines = statusLines(app, e, t);
    if (this.nowBox.hidden !== !lines.length) this.nowBox.hidden = !lines.length;
    for (let i = 0; i < Math.max(lines.length, this.nowLines.length); i++) {
      let n = this.nowLines[i];
      if (!n) { n = this.nowLines[i] = el('p'); this.now.appendChild(n); }
      setText(n, lines[i] || ''); if (n.hidden !== !lines[i]) n.hidden = !lines[i];
    }
    // mark the moment the clock has reached
    let at = -1;
    for (let i = 0; i < this.momentList.length; i++) if (this.momentList[i].t <= t) at = i;
    if (at !== this.momentAt) { this.momentAt = at; this.momentList.forEach((m, i) => { m.node.classList.toggle('ph-past', i < at); m.node.classList.toggle('ph-current', i === at); }); }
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

// ======================================================================================================
// Chapter menu (documentary): number, title, running time; the current chapter is marked
// ======================================================================================================
export class ChapterMenu {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.list = el('div.ph-chapters-list');
    this.node = el('div.ph-chapters.ph-panel', { attrs: { role: 'dialog' }, aria: { label: 'Chapters' } },
      el('div.ph-panel-head', null, el('div.ph-kicker', { text: 'Chapters' }), button('ph-panel-close', 'close', 'Close (Esc)', () => hud.togglePanel('chapters', false))),
      this.list);
    this.key = ''; this.items = []; this.cur = -2;
  }
  _build(director) {
    const chs = director && Array.isArray(director.chapters) ? director.chapters.filter((c) => c && Number.isFinite(c.start)).slice().sort((a, b) => a.start - b.start) : [];
    const dur = director && Number.isFinite(director.duration) ? director.duration : 0;
    const key = `${dur}|${chs.map((c) => `${c.id}:${c.start}`).join(',')}`;
    if (key === this.key) return;
    this.key = key; this.cur = -2;
    this.list.textContent = '';
    this.items = chs.map((c, i) => {
      const end = i + 1 < chs.length ? chs[i + 1].start : dur;
      const node = el('button.ph-chapter-item', { attrs: { type: 'button' }, on: { click: () => { this.app.seekDoc(c.start + 0.001); this.app.play(); this.hud.togglePanel('chapters', false); this.hud.idle(); } } },
        el('span.ph-chapter-n', { text: String(i + 1).padStart(2, '0'), title: chapterKeyCap(i) ? `Key ${chapterKeyCap(i)}` : '' }),
        el('span.ph-chapter-main', null, c.kicker ? el('span.ph-chapter-kicker', { text: c.kicker }) : null, el('span.ph-chapter-title', { text: c.title || c.id }), c.sub ? el('span.ph-chapter-sub', { text: c.sub }) : null),
        el('span.ph-chapter-time', null, el('b', { text: fmtRun(c.start) }), el('i', { text: end > c.start ? `${Math.max(1, Math.round((end - c.start) / 60))} min` : '' })));
      this.list.appendChild(node);
      return { c, node };
    });
    if (!this.items.length) this.list.appendChild(el('div.ph-goto-empty.ph-on', { text: 'This film has no chapters.' }));
  }
  update(app, director, open) {
    setClass(this.node, 'ph-on', open);
    if (!open) return;
    this._build(director);
    let cur = -1;
    for (let i = 0; i < this.items.length; i++) if (this.items[i].c.start <= app.time.doc + 1e-6) cur = i;
    if (cur !== this.cur) {
      this.cur = cur;
      this.items.forEach((it, i) => { it.node.classList.toggle('ph-current', i === cur); if (i === cur) it.node.setAttribute('aria-current', 'true'); else it.node.removeAttribute('aria-current'); });
    }
  }
}
