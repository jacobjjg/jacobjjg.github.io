// Entity labels: name + small secondary line, a thin leader line down to the projected position.
// Pooled (<= 40 nodes), de-cluttered by priority with hysteresis, positioned with transforms only.
import * as THREE from 'three';
import { el, setText } from './dom.js';
import { ui } from './state.js';
import { LABEL_RULES } from './constants.js';
import { labelName, subLine, labelPriority, isLeader, sideOf } from './describe.js';

const MAX = 40;
const SLICE = 110;            // registry entities examined per frame by the background scan (explore mode)
const LEVELS = 4;
const _p = new THREE.Vector3();
const _o = { x: 0, y: 0, depth: 0, visible: false };
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class Labels {
  constructor(app, layer, proj) {
    this.app = app; this.layer = layer; this.proj = proj;
    this.pool = [];
    this.active = new Map();     // id -> record
    this.order = [];             // records sorted by priority (rebuilt when the set changes)
    this.cand = new Map();       // explore scan: id -> { e, score, px }
    this.scanList = []; this.scanPos = 0; this.autoIds = []; this.autoPri = new Map();
    this.ctx = document.createElement('canvas').getContext('2d');
    this.metricsEm = 0;
    this.wanted = new Map();     // id -> { pri, name, sub, forced }
  }

  _metrics() {
    if (this.metricsEm === ui.em) return;
    this.metricsEm = ui.em;
    const em = ui.em;
    this.nameFont = `600 ${(0.84 * em).toFixed(2)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    this.subFont = `400 ${(0.74 * em).toFixed(2)}px "Helvetica Neue", Helvetica, Arial, sans-serif`;
    this.nameTrack = 0.13 * 0.84 * em; this.subTrack = 0.03 * 0.74 * em;
    this.padX = 0.62 * em; this.rowName = 0.84 * em * 1.22; this.rowSub = 0.74 * em * 1.3; this.padY = 0.2 * em;
    this.baseOff = 2.5 * em; this.gap = 0.34 * em;
    for (const r of this.active.values()) r.measured = false;
  }

  _measure(r) {
    const c = this.ctx;
    c.font = this.nameFont;
    let w = c.measureText(r.name.toUpperCase()).width + this.nameTrack * r.name.length;
    if (r.sub) { c.font = this.subFont; w = Math.max(w, c.measureText(r.sub).width + this.subTrack * r.sub.length + (r.pip ? 0.9 * ui.em : 0)); }
    r.w = Math.ceil(w + this.padX * 2) + 6;
    r.h = Math.ceil(this.rowName + (r.sub ? this.rowSub : 0) + this.padY * 2);
    r.text.style.width = `${r.w}px`; r.text.style.height = `${r.h}px`;
    r.tt = '';
    r.measured = true;
  }

  _acquire(id, e, want) {
    let r = this.pool.pop();
    if (!r) {
      if (this.active.size >= MAX) return null;
      const name = el('b.ph-label-name'), sub = el('span.ph-label-sub'), pip = el('i.ph-label-pip');
      const text = el('div.ph-label-text', null, name, el('div.ph-label-subrow', null, pip, sub));
      const line = el('i.ph-label-line'), dot = el('i.ph-label-dot');
      const node = el('div.ph-label', null, line, dot, text);
      this.layer.appendChild(node);
      r = { node, text, nameNode: name, subNode: sub, pipNode: pip, line, dot };
    }
    r.id = id; r.e = e; r.alpha = 0; r.level = 0; r.off = -1; r.side = 1; r.suppressed = false; r.freeSince = -1; r.levelAt = -1e9;
    r.tx = ''; r.tt = ''; r.tl = ''; r.op = -1; r.x = 0; r.y = 0; r.onScreen = false; r.fade = 1;
    this._fill(r, want);
    this.active.set(id, r);
    return r;
  }

  _fill(r, want) {
    r.pri = want.pri; r.forced = want.forced;
    if (r.name !== want.name || r.sub !== want.sub || r.sideKey !== want.side) {
      r.name = want.name; r.sub = want.sub; r.sideKey = want.side;
      setText(r.nameNode, want.name); setText(r.subNode, want.sub || '');
      r.pip = !!want.sub && (want.side === 'us' || want.side === 'jp');
      r.node.dataset.side = want.side || 'none';
      r.node.classList.toggle('ph-label-nosub', !want.sub);
      r.measured = false;
    }
    r.node.classList.toggle('ph-label-selected', !!want.selected);
  }

  _release(r) {
    this.active.delete(r.id);
    r.node.style.opacity = '0'; r.op = 0;
    r.node.style.transform = 'translate3d(-9999px,-9999px,0)'; r.tx = '';
    this.pool.push(r);
  }

  /** Background scan of the registry (explore mode): a slice per frame, a fresh top-N after each full pass. */
  _scan(app, t, maxAuto) {
    const proj = this.proj;
    if (this.scanPos >= this.scanList.length) {
      // pass complete -> publish the best candidates, start the next pass
      if (this.scanList.length || this.cand.size) {
        const arr = [...this.cand.values()].sort((a, b) => b.score - a.score || (a.e.id < b.e.id ? -1 : 1));
        this.autoIds = arr.slice(0, maxAuto).map((c) => c.e.id);
        this.autoPri.clear();
        for (const c of arr.slice(0, maxAuto)) this.autoPri.set(c.e.id, c.pri);
      }
      this.cand.clear();
      this.scanList = [...app.registry.byId.values()];
      this.scanPos = 0;
    }
    const end = ui.instant ? this.scanList.length : Math.min(this.scanList.length, this.scanPos + SLICE);
    const cx = proj.w / 2, cy = proj.h / 2, norm = 1 / Math.max(1, cx * cx + cy * cy);
    for (let i = this.scanPos; i < end; i++) {
      const e = this.scanList[i];
      const rule = LABEL_RULES[e.kind];
      if (!rule) continue;
      try {
        if (e.isActive && !e.isActive(t)) continue;
        e.getPosition(t, _p);
      } catch (err) { continue; }
      proj.project(_p, _o);
      if (!_o.visible) continue;
      const px = (e.radius || 10) * proj.fy / _o.depth;
      let minPx = rule.minPx;
      if (e.kind === 'aircraft' && !isLeader(e)) minPx = 16;       // wingmen are named only in close-up
      if (px < minPx * 0.85) continue;
      const pri = labelPriority(e);
      const dx = _o.x - cx, dy = _o.y - cy;
      const score = pri * (0.55 + 0.45 * Math.min(px / 30, 1)) - (dx * dx + dy * dy) * norm * 14 + (this.active.has(e.id) ? 4 : 0);
      this.cand.set(e.id, { e, score, pri, px });
    }
    this.scanPos = end;
    if (ui.instant && this.scanPos >= this.scanList.length && !this._instantDone) { this._instantDone = true; this._scan(app, t, maxAuto); this._instantDone = false; }
  }

  /**
   * opts: { enabled, docLabels: array | null (director state.labels), auto: bool (explore), selectedId, followId, dt, top, bottom }
   */
  update(app, opts) {
    this._metrics();
    const t = app.time.sim, proj = this.proj, reg = app.registry, wanted = this.wanted;
    wanted.clear();
    if (opts.enabled) {
      if (opts.docLabels) {
        let n = 0;
        for (const item of opts.docLabels) {
          const id = typeof item === 'string' ? item : item && item.id;
          const e = id ? reg.get(id) : null;
          if (!e || wanted.has(id)) continue;
          const o = item && typeof item === 'object' ? item : null;
          wanted.set(id, { pri: 1000 - n, name: (o && typeof o.text === 'string' && o.text) || labelName(e), sub: o && typeof o.sub === 'string' ? o.sub : subLine(e), side: e.side, forced: true });
          if (++n >= MAX) break;
        }
      }
      if (opts.auto) {
        const maxAuto = Math.max(5, Math.min(18, Math.round((ui.vw * ui.vh) / 62000)));
        this._scan(app, t, maxAuto);
        for (const id of this.autoIds) {
          const e = reg.get(id);
          if (e && !wanted.has(id)) wanted.set(id, { pri: this.autoPri.get(id) || 10, name: labelName(e), sub: subLine(e), side: e.side, forced: false });
        }
      }
    }
    for (const id of [opts.selectedId, opts.followId]) {
      const e = id ? reg.get(id) : null;
      if (e && opts.enabledSelected !== false) wanted.set(id, { pri: 5000, name: labelName(e), sub: subLine(e), side: e.side, forced: true, selected: id === opts.selectedId });
    }

    // ---- sync the active set ----
    let changed = false;
    for (const [id, want] of wanted) {
      const r = this.active.get(id);
      if (r) this._fill(r, want);
      else if (this._acquire(id, reg.get(id), want)) changed = true;
    }
    if (changed || this.order.length !== this.active.size) {
      this.order = [...this.active.values()];
      changed = true;
    }
    if (changed || this._resort) this.order.sort((a, b) => b.pri - a.pri || (a.id < b.id ? -1 : 1));
    this._resort = false;

    // ---- project, fade, declutter ----
    const dt = opts.dt, kFade = ui.instant ? 1 : 1 - Math.exp(-9 * dt), kMove = ui.instant ? 1 : 1 - Math.exp(-11 * dt);
    const W = proj.w, H = proj.h, now = ui.clock, dpr = Math.min(window.devicePixelRatio || 1, 3);
    const placed = this._placed || (this._placed = []);
    placed.length = 0;
    const step = (r) => r.h + this.gap;
    // pass 1: project every active label (anchors of visible ones also act as obstacles for the others' text)
    const dotR = 0.5 * ui.em;
    for (let i = 0; i < this.order.length; i++) {
      const r = this.order[i];
      r.ok = false; r.depth = 0;
      try {
        if (!r.e.isActive || r.e.isActive(t)) { r.e.getPosition(t, _p); r.ok = true; }
      } catch (err) { r.ok = false; }
      if (!r.ok) continue;
      if (r.e.kind === 'ship') _p.y += Math.min(22, (r.e.radius || 60) * 0.2);
      proj.project(_p, _o);
      r.depth = _o.depth;
      if (_o.depth > 0.05) {
        r.x = _o.x; r.y = _o.y;
        if (wanted.has(r.id) && _o.visible && !r.suppressed) placed.push({ x0: r.x - dotR, x1: r.x + dotR, y0: r.y - dotR, y1: r.y + dotR, own: r });
      }
    }
    for (let i = 0; i < this.order.length; i++) {
      const r = this.order[i];
      const want = wanted.get(r.id);
      if (!r.measured) this._measure(r);
      const ok = r.ok;
      let target = 0;
      if (ok) {
        _o.x = r.x; _o.y = r.y; _o.depth = r.depth;
        if (_o.depth > 0.05) {
          const edge = smooth(-36, 18, Math.min(_o.x, W - _o.x)) * smooth(-30, 14, Math.min(_o.y, H - _o.y));
          let distFade = 1;
          if (want && !want.forced) {
            const rule = LABEL_RULES[r.e.kind] || { minPx: 6 };
            const minPx = r.e.kind === 'aircraft' && !isLeader(r.e) ? 16 : rule.minPx;
            distFade = smooth(minPx * 0.9, minPx * 1.5, (r.e.radius || 10) * proj.fy / _o.depth);
          }
          target = want ? edge * distFade : 0;
        }
      }
      // ---- declutter: keep the current slot (level + side) unless it collides; otherwise the first free one ----
      if (target > 0.02) {
        const canR = r.x + r.w <= W - 6, canL = r.x - r.w >= 6;
        const free = (level, side, grow) => {
          if (side > 0 ? !canR && canL : !canL && canR) return false;
          const x0 = side > 0 ? r.x : r.x - r.w, x1 = x0 + r.w;
          const yb = r.y - (this.baseOff + level * step(r)), yt = yb - r.h;
          if (yt < 2) return false;
          for (let k = 0; k < placed.length; k++) {
            const b = placed[k];
            if (b.own === r) continue;
            if (x0 - grow < b.x1 && x1 + grow > b.x0 && yt - grow < b.y1 && yb + grow > b.y0) return false;
          }
          return true;
        };
        let level = -1, side = r.side;
        if (!r.suppressed && free(r.level, r.side, -3)) level = r.level;
        else if (now - r.levelAt > 0.35 || ui.instant || r.off < 0) {
          search: for (let L = 0; L < LEVELS; L++) for (let k = 0; k < 2; k++) {
            const sd = k === 0 ? r.side : -r.side;
            if (free(L, sd, 4)) { level = L; side = sd; break search; }
          }
          if (level >= 0 && r.suppressed && !ui.instant) {          // come back only after staying clear for a moment
            if (r.freeSince < 0) r.freeSince = now;
            if (now - r.freeSince < 0.3) level = -1;
          }
        } else level = r.level;                                       // too soon to hop again: tolerate the overlap briefly
        if (level < 0) { if (!r.suppressed) { r.suppressed = true; r.freeSince = -1; } target = 0; }
        else {
          if (r.suppressed) { r.suppressed = false; r.off = -1; }
          if (level !== r.level || side !== r.side) { r.level = level; r.side = side; r.levelAt = now; }
          const x0 = r.side > 0 ? r.x : r.x - r.w;
          const yb = r.y - (this.baseOff + level * step(r));
          placed.push({ x0, x1: x0 + r.w, y0: yb - r.h, y1: yb, own: null });
        }
      }
      const offGoal = this.baseOff + r.level * step(r);
      r.off = r.off < 0 ? offGoal : r.off + (offGoal - r.off) * kMove;
      r.alpha += (target - r.alpha) * kFade;
      if (r.alpha < 0.012 && target === 0) {
        r.alpha = 0;
        if (!want) { this._release(r); this._resortNext = true; continue; }
      }

      // ---- write (transforms + opacity only, and only when they changed) ----
      const op = Math.round(r.alpha * 50) / 50;
      if (op !== r.op) { r.op = op; r.node.style.opacity = String(op); }
      if (op <= 0) continue;
      const X = Math.round(r.x * dpr) / dpr, Y = Math.round(r.y * dpr) / dpr, off = Math.round(r.off * dpr) / dpr;
      const tx = `translate3d(${X}px,${Y}px,0)`;
      if (tx !== r.tx) { r.tx = tx; r.node.style.transform = tx; }
      const tt = `translate3d(${r.side > 0 ? 0 : -r.w}px,${-off - r.h}px,0)`;
      if (tt !== r.tt) { r.tt = tt; r.text.style.transform = tt; r.text.dataset.flip = r.side > 0 ? '0' : '1'; }
      const tl = `scaleY(${off + r.h})`;
      if (tl !== r.tl) { r.tl = tl; r.line.style.transform = tl; }
    }
    if (this._resortNext) { this._resortNext = false; this.order = [...this.active.values()]; this._resort = true; }
  }

  clear() { for (const r of [...this.active.values()]) this._release(r); this.order.length = 0; this.autoIds.length = 0; this.cand.clear(); this.scanPos = this.scanList.length = 0; }
  get count() { let n = 0; for (const r of this.active.values()) if (r.op > 0) n++; return n; }
}
