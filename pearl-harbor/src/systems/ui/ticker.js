// "What is happening now": one line above the explore timeline, a pure function of sim time.
// Sources, merged and sorted once: research/chronology.json (the master chronology, 7 December entries),
// app.plan.wave1.timeline (the battle plan's own milestones) and the ships system's hit list.
// Also the shared loader of the chronology (end card figures and sources, place histories on info panels).
import * as THREE from 'three';
import { T, fmtClock } from '../../core/timeutil.js';
import { toWorld } from '../../core/geo.js';
import { el, setText, setClass, setAttr } from './dom.js';
import { ui } from './state.js';
import { displayName } from './titles.js';
import { blastSource, planHit } from './describe.js';

/** The research record as the interface uses it.  Filled asynchronously; everything tolerates `ready === false`. */
export const record = { ready: false, failed: false, events: [], losses: null, sources: null, strike: null };

const HIT_TEXT = { torpedo: 'Torpedo hit', bomb: 'Bomb hit', near_miss: 'Near miss', crash: 'Aircraft crash', magazine: 'Magazine explosion' };
// (records are read through describe.planHit: the battle plan's time and kind win; 'ramming' and a ship's own fire get their own lines)
const WEIGHT = { high: 3, medium: 2, low: 1 };
const _v = new THREE.Vector3();

export async function loadRecord(app) {
  if (record.ready || record.loading) return record;
  record.loading = true;
  try {
    const c = await app.loadJSON('research/chronology.json');
    const out = [];
    for (const e of c.timeline || []) {
      if (e.date !== '1941-12-07' || !e.t || !e.event) continue;
      let x = null, z = null;
      if (Number.isFinite(e.lat) && Number.isFinite(e.lon)) { const w = toWorld(e.lat, e.lon, 0, _v); x = w.x; z = w.z; }
      out.push({ t: T(e.t), text: String(e.event), place: e.place || null, x, z, weight: WEIGHT[e.confidence] || 2, src: 'record', disputed: !!e.disputed, id: e.id });
    }
    out.sort((a, b) => a.t - b.t);
    record.events = out;
    record.losses = c.losses || null;
    record.strike = (c.meta && c.meta.strikeTotals) || null;
    const keys = c.meta && c.meta.sourceKeys;
    record.sources = keys ? Object.keys(keys).filter((k) => k !== 'sibling').map((k) => String(keys[k]).replace(/, as relayed by.*$/, '')) : null;
    record.ready = true;
  } catch (err) { record.failed = true; }
  record.loading = false;
  return record;
}

/** Latest entry with t <= time (binary search); -1 when none. */
function indexAt(list, t) {
  let lo = 0, hi = list.length - 1, best = -1;
  while (lo <= hi) { const mid = (lo + hi) >> 1; if (list[mid].t <= t) { best = mid; lo = mid + 1; } else hi = mid - 1; }
  return best;
}

export class Ticker {
  constructor(app, hud) {
    this.app = app; this.hud = hud;
    this.time = el('span.ph-ticker-time'); this.text = el('span.ph-ticker-text');
    this.node = el('button.ph-ticker', { attrs: { type: 'button' }, aria: { live: 'off', label: 'What is happening now' }, title: 'Fly to where this is happening',
      on: { click: (e) => { e.stopPropagation(); this._go(); } } }, this.time, this.text);
    this.list = []; this.sig = ''; this.cur = null; this.nextAt = 0;
  }

  _signature() {
    const app = this.app, plan = app.plan, ships = app.getSystem('ships');
    return `${record.ready ? record.events.length : 0}|${plan && plan.wave1 && plan.wave1.timeline ? plan.wave1.timeline.length : 0}|${ships && Array.isArray(ships.hits) ? ships.hits.length : 0}|${plan && plan.impacts ? plan.impacts.length : 0}`;
  }

  _build() {
    const app = this.app, plan = app.plan, ships = app.getSystem('ships'), reg = app.registry;
    const list = record.ready ? record.events.slice() : [];
    // the plan's own milestones: they carry what to look at; fold them into a chronology entry within a minute, else add them
    const tl = plan && plan.wave1 && Array.isArray(plan.wave1.timeline) ? plan.wave1.timeline : [];
    for (const m of tl) {
      if (!Number.isFinite(m.t) || !m.what) continue;
      let near = null, best = 61;
      for (const e of list) { const d = Math.abs(e.t - m.t); if (d < best && e.src === 'record') { best = d; near = e; } }
      if (near && !near.look) near.look = m.look || null;
      else if (!near) { const s = String(m.what); list.push({ t: m.t, text: s.charAt(0).toUpperCase() + s.slice(1) + '.', look: m.look || null, weight: 3, src: 'plan' }); }
    }
    // hits on ships (several on one ship within 20 s read as one line)
    const hits = ships && Array.isArray(ships.hits) ? ships.hits.map((h) => planHit(app, h)) : null;
    if (hits) {
      let last = null;
      for (const h of hits.sort((a, b) => a.t - b.t)) {
        if (!Number.isFinite(h.t)) continue;
        const e = reg.get(h.targetId);
        if (h.firedAt) {                  // the plan has this record as the ship's own fire hitting another target (Curtiss on the midget)
          const tg = reg.get(h.firedAt);
          list.push({ t: h.t, text: `${e ? displayName(e) : 'A ship'} hits ${tg ? displayName(tg) : 'the enemy'} with gunfire.`, look: h.firedAt, weight: 1, src: 'hit', kind: 'gunfire' });
          continue;
        }
        if (h.kind === 'ramming') {       // hull against hull (plan impact kind 'ramming': Monaghan and the midget, 08:43)
          list.push({ t: h.t, text: `${e ? displayName(e) : 'A destroyer'} rams the midget submarine.`, look: h.targetId || null, weight: 1, src: 'hit', kind: 'ramming' });
          continue;
        }
        if (h.kind === 'near_miss' || blastSource(hits, h)) continue;   // a neighbour's blast is not this ship's explosion
        if (last && last.look === h.targetId && last.kind === h.kind && h.t - last.t < 20) continue;
        const what = HIT_TEXT[h.kind] || 'Hit';
        last = { t: h.t, text: `${what}${e ? ` on ${displayName(e)}` : ''}${h.note ? ` — ${h.note}` : ''}.`, look: h.targetId || null, weight: h.kind === 'magazine' ? 3 : 1, src: 'hit', kind: h.kind };
        list.push(last);
      }
    } else if (plan && Array.isArray(plan.impacts)) {
      for (const im of plan.impacts) {
        if (!(im.size >= 2.4) || im.surface !== 'ship' || !im.targetId) continue;
        const e = reg.get(im.targetId);
        list.push({ t: im.t, text: `${im.kind === 'torpedo_hit' ? 'Torpedo hit' : im.kind === 'magazine_explosion' ? 'Magazine explosion' : 'Bomb hit'}${e ? ` on ${displayName(e)}` : ''}.`, look: im.targetId, weight: im.kind === 'magazine_explosion' ? 3 : 1, src: 'hit' });
      }
    }
    list.sort((a, b) => a.t - b.t || b.weight - a.weight);
    this.list = list;
    this.major = list.filter((e) => e.src !== 'hit' || e.weight >= 3);
  }

  /** The line for sim time t: the latest event; in time-lapse only chronology-grade entries (hits would flicker). */
  at(t, fast) {
    const list = fast ? this.major : this.list;
    const i = indexAt(list, t);
    return i >= 0 ? list[i] : null;
  }
  /** Events inside [t0, t1] for an info panel: filter(e) -> bool. */
  between(t0, t1, filter) { return this.list.filter((e) => e.t >= t0 && e.t <= t1 && (!filter || filter(e))); }

  _go() {
    const e = this.cur, hud = this.hud, app = this.app;
    if (!e) return;
    if (e.look && app.registry.get(e.look)) { hud.goTo({ id: e.look }); return; }
    if (e.x != null && Math.abs(e.x) < 600000 && Math.abs(e.z) < 600000) hud.flyToPoint(e.x, e.z, null, true);
  }

  update(app, show) {
    if (!show) { setClass(this.node, 'ph-on', false); return; }
    if (ui.clock < this.nextAt && !ui.instant) return;          // 5 Hz is plenty for a line of text
    this.nextAt = ui.clock + 0.2;
    const sig = this._signature();
    if (sig !== this.sig) { this.sig = sig; this._build(); }
    const t = app.time.sim;
    const e = this.at(t, app.time.playing && Math.abs(app.time.simRate) > 8);
    const fresh = e && t - e.t < 1500;                          // nothing older than 25 minutes is "now"
    setClass(this.node, 'ph-on', !!fresh);
    if (!fresh) { this.cur = null; return; }
    if (e !== this.cur) {
      this.cur = e;
      setText(this.time, fmtClock(e.t, e.src === 'hit'));
      setText(this.text, e.text);
      const can = !!(e.look && app.registry.get(e.look)) || (e.x != null && Math.abs(e.x) < 600000);
      setClass(this.node, 'ph-ticker-static', !can);
      setAttr(this.node, 'title', can ? 'Fly to where this is happening' : 'From the chronology');
    }
    setClass(this.node, 'ph-ticker-old', t - e.t > 240);
  }
}
