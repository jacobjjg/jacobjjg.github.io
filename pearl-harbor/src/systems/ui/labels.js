// Entity labels: name + optional secondary line, a thin leader line down to the projected position.
// Pooled DOM (<= 28 nodes), positioned with transforms only, de-cluttered with hysteresis.
//
// Explore mode ("auto") follows a priority model, tunables in constants.js LABELS:
//   1. class toggles: ships / aircraft / places / people (settings lblShips ...);
//   2. a visibility rule per kind - ships by projected size (capital ships from afar, destroyers and
//      auxiliaries only close up); places by rank and by how far they are from what the camera looks at;
//      vignettes only within their own camera-hint distance; one label per air unit, individual aircraft
//      only when close; everything fades in / out across its threshold instead of popping;
//   3. the best `max` (12, fewer on small screens) by priority, size on screen and closeness to the centre,
//      with a quota per class so one class cannot crowd out the others;
//   4. collision avoidance: four stacking levels on either side of the anchor, otherwise suppressed.
// Documentary labels (director state.labels), the selection and the followed entity are always shown.
// The registry is scanned in slices (SLICE entities per frame); nothing is scanned while time and camera stand still.
//
// STATELESS RULE.  What is labelled, with which lines and in which slot is a pure function of sim time, camera, viewport
// and the label switches whenever the picture is at rest or was just reached by a seek / cut:
//   - reset() (hud.js calls it when app.time.jumped) forgets every record; the next update scans the whole registry at once;
//   - a "pure" pass uses no memory of what was shown before (no stickiness bonus, no hysteresis of the second line) and
//     assigns the stacking slots from scratch, in priority order;
//   - capture / screenshot frames (ui.instant) are always pure;
//   - while time runs or the camera moves, hysteresis keeps labels from flickering at their thresholds; as soon as the view
//     stands still one pure pass replaces that state, so a paused frame never depends on how it was reached.
import * as THREE from 'three';
import { el, setText } from './dom.js';
import { ui } from './state.js';
import { LABELS } from './constants.js';
import { placeRank } from './chart.js';
import { labelName, subLine, shipTypeKey, isLeader } from './describe.js';
import { isVignette, isAirUnit } from './titles.js';

const MAX = 28;               // pool size: 12 automatic + documentary / selection + labels still fading out
const SLICE = 96;             // registry entities examined per frame by the background scan
const LEVELS = 4;
const _p = new THREE.Vector3();
const _o = { x: 0, y: 0, depth: 0, visible: false };
const NO_RECTS = [];
const ALL_CLASSES = { ships: true, aircraft: true, places: true, people: true };
// a hull designation written in mixed case (YNg-17: YNg = net gate) keeps its case; the CSS upper-cases every other name
const DESIGNATION = /^[A-Z]{1,4}[a-z][A-Za-z]*-\d/;
const caseOf = (name) => (DESIGNATION.test(name) ? name : name.toUpperCase());
const _a = new THREE.Vector3();
/**
 * Where a ship's pin goes: above the upright hull's superstructure (min(22 m, 0.2 x radius) up, along the hull's own up axis
 * so a listing ship keeps the pin on her upperworks), and, as the hull capsizes (state.capsized 0..1), down onto the
 * upturned bottom that shows: about half the capsize's `showM` above the water (on the red bottom, not above it,
 * where the inboard ship behind it shows).  The entity's position already carries the sink and
 * the capsize's sideways `shiftM`.  Writes into `out` (which holds getPosition(t) on entry).
 */
function shipAnchor(e, t, out) {
  const up = Math.min(22, (e.radius || 60) * 0.2), cap = e.rec && e.rec.capsize;
  if (e.localToWorld) {
    const k = cap && e.state ? +e.state(t).capsized || 0 : 0;
    e.localToWorld(t, [0, up, 0], _a);
    if (k > 0) { _a.x += (out.x - _a.x) * k; _a.z += (out.z - _a.z) * k; _a.y += (0.55 * (cap.showM || 4) - _a.y) * k; }
    out.copy(_a);
  } else out.y += up;
  return out;
}
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const SHIP_PRI = { CV: 90, BB: 86, CA: 60, CL: 58, DD: 34, SS: 30, AUX: 26 };
const PLACE_PRI = { 1: 72, 2: 50, 3: 30 };

/** Static description of an entity for the label model (built once per registry change). */
export function labelMeta(e) {
  if (e.kind === 'ship') { const k = shipTypeKey(e); return { e, cls: 'ships', type: 'ship', pri: SHIP_PRI[k] + (e.info && e.info.flagship ? 3 : 0), minPx: LABELS.shipPx[k] || 20 }; }
  if (e.kind === 'place') {
    const rank = placeRank(e);
    return rank >= 4 ? null : { e, cls: 'places', type: 'place', pri: PLACE_PRI[rank], rank };
  }
  if (e.kind === 'aircraft') return { e, cls: 'aircraft', type: 'aircraft', pri: isLeader(e) ? 58 : 52 };
  if (e.kind === 'group') {
    if (isVignette(e)) { const c = e.info && e.info.camera; return { e, cls: 'people', type: 'vignette', pri: 76, hint: (c && Number.isFinite(c.dist) ? c.dist : LABELS.vignetteDefault) }; }
    if (isAirUnit(e)) return { e, cls: 'aircraft', type: 'unit', pri: 42 };
    return { e, cls: 'aircraft', type: 'unit', pri: 36 };          // other formations (radar contact ...)
  }
  if (e.kind === 'person') return { e, cls: 'people', type: 'person', pri: 60, hint: 25 };
  return null;
}

/** 0..1: how strongly an entity qualifies for a label right now (0 = not at all).  dist = metres from the camera. */
export function visibility(m, dist, px, reach) {
  switch (m.type) {
    case 'ship': return smooth(m.minPx * 0.85, m.minPx * 1.25, px);
    case 'place': { const lim = Math.max(LABELS.placeMin[m.rank], LABELS.placeReach[m.rank] * reach); return 1 - smooth(lim * 0.85, lim * 1.1, dist); }
    case 'vignette': case 'person': { const lim = Math.max(m.hint * LABELS.vignetteReach, LABELS.vignetteMin); return 1 - smooth(lim * 0.8, lim, dist); }
    case 'unit': return smooth(LABELS.aircraftNear * 1.1, LABELS.aircraftNear * 1.7, dist) * (1 - smooth(LABELS.unitMax * 0.8, LABELS.unitMax, dist)) * smooth(LABELS.unitPx * 0.8, LABELS.unitPx * 1.4, px);
    case 'aircraft': return Math.max(1 - smooth(LABELS.aircraftNear * 0.8, LABELS.aircraftNear, dist), smooth(LABELS.aircraftPx * 0.85, LABELS.aircraftPx * 1.25, px));
    default: return 0;
  }
}

export class Labels {
  constructor(app, layer, proj) {
    this.app = app; this.layer = layer; this.proj = proj;
    this.pool = [];
    this.active = new Map();     // id -> record
    this.order = [];             // records sorted by priority (rebuilt when the set changes)
    this.meta = new Map();       // id -> static description
    this.scanList = []; this.scanPos = 0; this.regSize = -1;
    this.cand = [];              // candidates of the pass in progress
    this.auto = [];              // published result of the last pass: [{ id, pri, sub }]
    this.reach = 2000; this.sig = ''; this.pureSig = ''; this.fullScan = true; this.replace = true; this.snap = true;
    this.ctx = document.createElement('canvas').getContext('2d');
    this.metricsEm = 0;
    this.wanted = new Map();     // id -> { pri, name, sub, forced }
    this.stats = { scanned: 0, shown: 0, passes: 0 };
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
    let w = c.measureText(caseOf(r.name)).width + this.nameTrack * r.name.length;
    if (r.sub) { c.font = this.subFont; w = Math.max(w, c.measureText(r.sub).width + this.subTrack * r.sub.length + (r.pip ? 0.9 * ui.em : 0)); }
    r.w = Math.ceil(w + this.padX * 2) + 6;
    r.h = Math.ceil(this.rowName + (r.sub ? this.rowSub : 0) + this.padY * 2);
    r.text.style.width = `${r.w}px`; r.text.style.height = `${r.h}px`;
    r.tt = ''; r.tl = '';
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
    r.pin = want.pin || null;
    if (r.name !== want.name || r.sub !== want.sub || r.sideKey !== want.side) {
      r.name = want.name; r.sub = want.sub; r.sideKey = want.side;
      setText(r.nameNode, want.name); setText(r.subNode, want.sub || '');
      r.pip = !!want.sub && (want.side === 'us' || want.side === 'jp');
      r.node.dataset.side = want.side || 'none';
      r.node.classList.toggle('ph-label-nosub', !want.sub);
      r.nameNode.classList.toggle('ph-label-asis', DESIGNATION.test(want.name));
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

  _reindex(app) {
    this.regSize = app.registry.byId.size;
    this.meta.clear(); this.scanList.length = 0;
    const byId = app.plan && app.plan.flightById;
    for (const e of app.registry.byId.values()) {
      const m = labelMeta(e);
      if (!m) continue;
      // aircraft and air units are named only while airborne: keep the flight whose phase says so (the unit's leader)
      if (m.type === 'aircraft') m.flight = (byId && byId.get(e.id)) || e;
      else if (m.type === 'unit') { const lid = (e.group && e.group.leaderId) || (e.info && e.info.leaderId); m.flight = lid ? ((byId && byId.get(lid)) || app.registry.get(lid)) : null; }
      this.meta.set(e.id, m); this.scanList.push(m);
    }
    this.scanPos = 0; this.cand.length = 0; this.sig = '';
  }

  /** Distance from the camera to what it is looking at (sea-level plane; a multiple of the height when looking at the horizon). */
  _reach() {
    const proj = this.proj, y = Math.max(2, proj.cam.y), down = -proj.fwd.y;
    return Math.min(250000, Math.max(250, down > 0.03 ? y / down : y * 30));
  }

  /**
   * Background scan (explore mode): a slice of the registry per frame; after each full pass the best candidates are
   * published.  Nothing is scanned while sim time, camera and switches are unchanged since the last finished pass.
   */
  _scan(app, t, maxAuto, classes) {
    const proj = this.proj, list = this.scanList;
    if (this.scanPos === 0) {
      const c = proj.cam, f = proj.fwd;
      const view = `${t.toFixed(2)}|${c.x.toFixed(1)},${c.y.toFixed(1)},${c.z.toFixed(1)}|${f.x.toFixed(4)},${f.y.toFixed(4)},${f.z.toFixed(4)}|${proj.tanY.toFixed(4)}|${proj.w}x${proj.h}|${maxAuto}|${classes.ships ? 1 : 0}${classes.aircraft ? 1 : 0}${classes.places ? 1 : 0}${classes.people ? 1 : 0}`;
      const sig = `${view}|${this.active.size}`;
      // pure pass: after a reset, in capture mode, and once when the view has come to rest (see the header)
      this.purePass = this.fullScan || ui.instant || (view === this.viewSig && this.pureSig !== view);
      if (sig === this.sig && !this.purePass) return;
      if (this.purePass && this.pureSig === view && sig === this.sig) return;
      this.pendingSig = sig; this.pendingView = view;
      this.reach = this._reach();
      this.cand.length = 0;
    }
    const pure = this.purePass;
    const end = pure ? list.length : Math.min(list.length, this.scanPos + SLICE);
    const cx = proj.w / 2, cy = proj.h / 2, norm = 1 / Math.max(1, cx * cx + cy * cy), cam = proj.cam, reach = this.reach;
    for (let i = this.scanPos; i < end; i++) {
      const m = list[i], e = m.e;
      if (!classes[m.cls]) continue;
      try {
        if (e.isActive && !e.isActive(t)) continue;
        e.getPosition(t, _p);
      } catch (err) { continue; }
      proj.project(_p, _o);
      if (!_o.visible) continue;
      const dx = _p.x - cam.x, dy = _p.y - cam.y, dz = _p.z - cam.z, dist = Math.sqrt(dx * dx + dy * dy + dz * dz);
      const px = (e.radius || 10) * proj.fy / _o.depth;
      const vis = visibility(m, dist, px, reach);
      if (vis < 0.06) continue;
      if (m.flight && typeof m.flight.state === 'function') {
        let ph = null;
        try { ph = m.flight.state(t).phase; } catch (err) { ph = null; }
        if (ph === 'deck' || ph === 'gone') continue;                 // parked, on a flight deck, or no longer there
      }
      const sx = _o.x - cx, sy = _o.y - cy, was = pure ? null : this.active.get(e.id);
      const score = m.pri * (0.6 + 0.4 * Math.min(px / 40, 1)) * (0.5 + 0.5 * vis) - (sx * sx + sy * sy) * norm * 18 + (was && was.alpha > 0.2 ? 5 : 0);
      this.cand.push({ id: e.id, m, score, sub: px >= LABELS.subPx * (was && was.sub ? 0.8 : 1) || m.type === 'unit' });   // `was` is null in a pure pass
    }
    this.stats.scanned += end - this.scanPos;
    this.scanPos = end;
    if (this.scanPos < list.length) return;
    // ---- pass complete: publish the best `maxAuto` within the class quotas ----
    this.scanPos = 0; this.sig = this.pendingSig; this.viewSig = this.pendingView; this.stats.passes++;
    if (pure) { this.pureSig = this.pendingView; this.replace = true; this.fullScan = false; }
    const arr = this.cand.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
    const used = { ships: 0, places: 0, aircraft: 0, people: 0 }, quota = LABELS.quota;
    this.auto.length = 0;
    for (let i = 0; i < arr.length && this.auto.length < maxAuto; i++) {
      const c = arr[i];
      if (used[c.m.cls] >= quota[c.m.cls]) continue;
      used[c.m.cls]++;
      this.auto.push(c);
    }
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
          const o = item && typeof item === 'object' ? item : (opts.docLabelOpts && opts.docLabelOpts[id]) || null;
          wanted.set(id, { pri: 1000 - n, name: (o && typeof o.text === 'string' && o.text) || labelName(e), sub: o && typeof o.sub === 'string' ? o.sub : subLine(e, app), side: e.side, forced: true, pin: o && Array.isArray(o.pin) ? o.pin : null });
          if (++n >= MAX) break;
        }
      }
      if (opts.auto) {
        if (this.regSize !== reg.byId.size) this._reindex(app);
        const maxAuto = Math.max(5, Math.min(LABELS.max, Math.round((ui.vw * ui.vh) / 62000)));
        this._scan(app, t, maxAuto, opts.classes || ALL_CLASSES);
        for (let i = 0; i < this.auto.length; i++) {
          const c = this.auto[i], e = c.m.e;
          if (!wanted.has(c.id) && (opts.classes || ALL_CLASSES)[c.m.cls]) wanted.set(c.id, { pri: c.m.pri, name: labelName(e), sub: c.sub ? subLine(e, app) : '', side: e.side, forced: false });
        }
      }
    }
    for (const id of [opts.selectedId, opts.followId]) {
      const e = id ? reg.get(id) : null;
      if (e && opts.enabledSelected !== false) wanted.set(id, { pri: 5000, name: labelName(e), sub: subLine(e, app), side: e.side, forced: true, selected: id === opts.selectedId });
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
    const snapNow = ui.instant || this.snap;          // first frame after a seek / cut: labels are simply there, in their slots
    const dt = opts.dt, kFade = snapNow ? 1 : 1 - Math.exp(-9 * dt), kMove = snapNow ? 1 : 1 - Math.exp(-11 * dt);
    // slots from scratch (pure): after a reset, after a pure pass, on every capture frame
    if (this.replace || ui.instant) {
      this.replace = false;
      for (const r of this.active.values()) { r.level = 0; r.side = 1; r.suppressed = false; r.freeSince = -1; r.levelAt = -1e9; if (snapNow) r.off = -1; }
    }
    const top = Math.max(0, +opts.lbxTop || 0), bot = Math.max(0, +opts.lbxBottom || 0);   // letterbox bars: no label text on the matte
    const W = proj.w, H = proj.h, now = ui.clock, dpr = Math.min(window.devicePixelRatio || 1, 3);
    const placed = this._placed || (this._placed = []);
    placed.length = 0;
    // interface furniture (bars, panels, chart, clock): text never sits on it; a label whose anchor is under a `hard` one is hidden
    const keep = opts.keepOut || NO_RECTS;
    for (let i = 0; i < keep.length; i++) placed.push(keep[i]);
    const step = (r) => r.h + this.gap;
    const boxX = (r, side) => Math.min(Math.max(side > 0 ? r.x : r.x - r.w, 4), Math.max(4, W - r.w - 4));   // the plate slides to stay on screen
    // pass 1: project every active label (anchors of visible ones also act as obstacles for the others' text)
    const dotR = 0.5 * ui.em;
    for (let i = 0; i < this.order.length; i++) {
      const r = this.order[i];
      r.ok = false; r.depth = 0;
      try {
        if (!r.e.isActive || r.e.isActive(t)) { r.e.getPosition(t, _p); r.ok = true; }
      } catch (err) { r.ok = false; }
      if (!r.ok) continue;
      if (r.pin) {                                                       // a documentary pin (director labels { id, pin }):
        if (r.e.localToWorld) r.e.localToWorld(t, r.pin, _p);              //   a ship's model frame,
        else { _p.x += r.pin[0]; _p.y += r.pin[1]; _p.z += r.pin[2]; }      //   otherwise a world-axes offset from the entity
      } else if (r.e.kind === 'ship') shipAnchor(r.e, t, _p);
      proj.project(_p, _o);
      r.depth = _o.depth;
      if (_o.depth > 0.05) {
        r.x = _o.x; r.y = _o.y;
        r.blocked = false;
        for (let k = 0; k < keep.length; k++) { const b = keep[k]; if (b.hard && r.x > b.x0 && r.x < b.x1 && r.y > b.y0 && r.y < b.y1) { r.blocked = true; break; } }
        if (wanted.has(r.id) && _o.visible && !r.suppressed && !r.blocked) placed.push({ x0: r.x - dotR, x1: r.x + dotR, y0: r.y - dotR, y1: r.y + dotR, own: r });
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
          const edge = smooth(-36, 18, Math.min(_o.x, W - _o.x)) * smooth(-30, 14, Math.min(_o.y - top, H - bot - _o.y));
          let distFade = 1;
          if (want && !want.forced) {
            const m = this.meta.get(r.id);
            if (m) {
              const c = proj.cam; r.e.getPosition(t, _p);
              const dx = _p.x - c.x, dy = _p.y - c.y, dz = _p.z - c.z;
              distFade = visibility(m, Math.sqrt(dx * dx + dy * dy + dz * dz), (r.e.radius || 10) * proj.fy / _o.depth, this.reach);
            }
          }
          target = want && !(r.blocked && !want.selected) ? edge * distFade : 0;
        }
      }
      // ---- declutter: keep the current slot (level + side) unless it collides; otherwise the first free one ----
      if (target > 0.02) {
        const canR = r.x + r.w <= W - 6, canL = r.x - r.w >= 6;
        const free = (level, side, grow) => {
          if (side > 0 ? !canR && canL : !canL && canR) return false;
          const x0 = boxX(r, side), x1 = x0 + r.w;
          const yb = r.y - (this.baseOff + level * step(r)), yt = yb - r.h;
          if (yt < top + 2 || yb > H - bot) return false;
          for (let k = 0; k < placed.length; k++) {
            const b = placed[k];
            if (b.own === r) continue;
            if (x0 - grow < b.x1 && x1 + grow > b.x0 && yt - grow < b.y1 && yb + grow > b.y0) return false;
          }
          return true;
        };
        let level = -1, side = r.side;
        if (!r.suppressed && free(r.level, r.side, -3)) level = r.level;
        else if (now - r.levelAt > 0.35 || snapNow || r.off < 0) {
          search: for (let L = 0; L < LEVELS; L++) for (let k = 0; k < 2; k++) {
            const sd = k === 0 ? r.side : -r.side;
            if (free(L, sd, 4)) { level = L; side = sd; break search; }
          }
          if (level >= 0 && r.suppressed && !snapNow) {             // come back only after staying clear for a moment
            if (r.freeSince < 0) r.freeSince = now;
            if (now - r.freeSince < 0.3) level = -1;
          }
        } else level = r.level;                                       // too soon to hop again: tolerate the overlap briefly
        if (level < 0) { if (!r.suppressed) { r.suppressed = true; r.freeSince = -1; } target = 0; }
        else {
          if (r.suppressed) { r.suppressed = false; r.off = -1; }
          if (level !== r.level || side !== r.side) { r.level = level; r.side = side; r.levelAt = now; }
          const x0 = boxX(r, r.side);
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
      // numbers are compared first: no strings are built for a label that did not move
      const X = Math.round(r.x * dpr) / dpr, Y = Math.round(r.y * dpr) / dpr, off = Math.round(r.off * dpr) / dpr;
      if (X !== r.wX || Y !== r.wY || r.tx === '') { r.wX = X; r.wY = Y; r.tx = 'set'; r.node.style.transform = `translate3d(${X}px,${Y}px,0)`; }
      const bx = Math.round((boxX(r, r.side) - r.x) * dpr) / dpr;
      if (bx !== r.wB || off !== r.wO || r.tt === '') { r.wB = bx; r.tt = 'set'; r.text.style.transform = `translate3d(${bx}px,${-off - r.h}px,0)`; r.text.dataset.flip = r.side > 0 ? '0' : '1'; }
      if (off !== r.wO || r.tl === '') { r.tl = 'set'; r.line.style.transform = `scaleY(${off + r.h})`; }
      r.wO = off;
    }
    if (this._resortNext) { this._resortNext = false; this.order = [...this.active.values()]; this._resort = true; }
    this.snap = false;
  }

  /**
   * Forget everything that came from earlier frames (seek, cut, chapter jump, mode change).  The next update scans the whole
   * registry in one pure pass and shows the result without fades: the same sim time and camera always give the same labels.
   */
  reset() {
    for (const r of [...this.active.values()]) this._release(r);
    this.order.length = 0; this.auto.length = 0; this.cand.length = 0; this.scanPos = 0;
    this.sig = ''; this.viewSig = ''; this.pureSig = ''; this.fullScan = true; this.replace = true; this.snap = true;
  }

  clear() { for (const r of [...this.active.values()]) this._release(r); this.order.length = 0; this.auto.length = 0; this.cand.length = 0; this.scanPos = 0; this.sig = ''; }
  get count() { let n = 0; for (const r of this.active.values()) if (r.op > 0) n++; return n; }
}
