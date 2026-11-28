// Turning registry entities into words: label lines, card headers, "what is happening now", fact rows.
// Everything is generic and tolerant - entities come from many systems and may miss any optional field.
import * as THREE from 'three';
import { fmtClock } from '../../core/timeutil.js';
import { KT, FT, toLatLon } from '../../core/geo.js';
import { prettify } from './dom.js';
import { SHIP_TYPES, SHIP_TYPE_ALIASES, HULL_CODES, AIRCRAFT_TYPES, SIDES, PHASE_TEXT, LOAD_TEXT, IMPACT_TEXT, INFO_LABELS, INFO_HIDDEN } from './constants.js';
import { entityHeading } from './state.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3();

export const sideOf = (e) => SIDES[e && e.side] || SIDES.none;

/** 'BB' | 'CA' | ... | 'AUX' for a ship entity. */
export function shipTypeKey(e) {
  let t = e.type || (e.info && e.info.type) || '';
  if (SHIP_TYPES[t]) return t;
  if (SHIP_TYPE_ALIASES[t]) return SHIP_TYPE_ALIASES[t];
  const hull = String(e.hull || '').match(/^[A-Z]+/);
  if (hull && SHIP_TYPES[hull[0]]) return hull[0];
  t = String(t).toUpperCase();
  return SHIP_TYPES[t] ? t : 'AUX';
}
export function shipTypeName(e) {
  const t = e.type || '';
  const hull = String(e.hull || '').match(/^[A-Z]+/);
  return HULL_CODES[t] || (hull && HULL_CODES[hull[0]]) || SHIP_TYPES[shipTypeKey(e)].one;
}
export const aircraftType = (e) => AIRCRAFT_TYPES[String(e.type || '').toLowerCase()] || null;

/** Label priority (higher wins the declutter). */
export function labelPriority(e) {
  if (e.kind === 'ship') return SHIP_TYPES[shipTypeKey(e)].pri + (e.info && e.info.flagship ? 6 : 0);
  if (e.kind === 'aircraft') return isLeader(e) ? 36 : 14;
  if (e.kind === 'place') return 30 + (e.info && Number.isFinite(e.info.rank) ? (5 - e.info.rank) * 6 : (/field|station|barracks|harbor|radar/i.test(e.name || '') ? 16 : 6));
  if (e.kind === 'group') return 46;
  return 20;
}
export const isLeader = (e) => e.leader === true || e.leader === e.id || (e.info && e.info.leader === true);

/** Small secondary line under a label: class / unit. */
export function subLine(e) {
  const info = e.info || {};
  if (info.labelSub) return String(info.labelSub);
  if (e.kind === 'ship') {
    const cls = e.class || info.class;
    const parts = [];
    if (cls) parts.push(/class/i.test(cls) ? cls : `${cls} class`);
    parts.push(shipTypeName(e).toLowerCase());
    return parts.join(' ');
  }
  if (e.kind === 'aircraft') {
    const a = aircraftType(e);
    return [e.unit || info.unit, a ? a.short : (e.type ? String(e.type).toUpperCase() : null)].filter(Boolean).join(' · ');
  }
  if (e.kind === 'person') return info.role || info.rank || info.unit || '';
  if (e.kind === 'place') return info.kind || info.type || info.sub || '';
  if (e.kind === 'group') return info.sub || info.unit || '';
  return '';
}

/** Display name (labels use entity.info.label when given, e.g. a shorter form). */
export const labelName = (e) => (e.info && e.info.label) || e.name || e.id;

/** Card header line: 'Battleship · United States'. */
export function kindLine(e) {
  let what = '';
  if (e.kind === 'ship') what = shipTypeName(e);
  else if (e.kind === 'aircraft') { const a = aircraftType(e); what = a ? a.short : `Aircraft${e.type ? ' (' + String(e.type).toUpperCase() + ')' : ''}`; }
  else if (e.kind === 'place') what = (e.info && (e.info.kind || e.info.type)) || 'Place';
  else if (e.kind === 'person') what = (e.info && (e.info.rank || e.info.role)) || 'Person';
  else if (e.kind === 'group') what = 'Formation';
  else what = prettify(e.kind || 'Entity');
  const s = e.kind === 'aircraft' ? sideOf(e).short : sideOf(e).name;
  return s ? `${what} · ${s}` : what;
}

/** Secondary header line on the card: class + hull, or unit + tail code. */
export function classLine(e) {
  const info = e.info || {};
  if (e.kind === 'ship') {
    const cls = e.class || info.class;
    return [cls ? (/class/i.test(cls) ? cls : `${cls} class`) : null, e.hull || info.hull].filter(Boolean).join(' · ');
  }
  if (e.kind === 'aircraft') return [e.unit || info.unit, e.group, e.tail ? `tail ${e.tail}` : null, e.wave ? `wave ${e.wave}` : null].filter(Boolean).join(' · ');
  return '';
}

const compass = (deg) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round(((deg % 360) + 360) % 360 / 45) % 8];
const pad3 = (n) => String(Math.round(((n % 360) + 360) % 360)).padStart(3, '0');
function dm(v, pos, neg) {
  const a = Math.abs(v), d = Math.floor(a), m = (a - d) * 60;
  return `${d}°${m.toFixed(1).padStart(4, '0')}′${v >= 0 ? pos : neg}`;
}

/** Lines for the "now" block of the info card (pure function of t). */
export function statusLines(app, e, t) {
  const out = [];
  let st = null;
  try { if (typeof e.state === 'function') st = e.state(t); } catch (err) { st = null; }
  let active = true;
  try { if (e.isActive) active = !!e.isActive(t); } catch (err) { /* keep true */ }
  let speed = null, alt = null;
  try {
    e.getPosition(t, _p); alt = _p.y;
    if (e.getVelocity) { e.getVelocity(t, _v); speed = _v.length(); }
  } catch (err) { /* ignore */ }
  const hdg = entityHeading(e, t);

  if (e.kind === 'ship') {
    const s = st || {};
    if (!active) out.push('Not yet in the area at this time.');
    else if (s.capsized > 0.85) out.push('Capsized.');
    else if (s.capsized > 0.02) out.push(`Capsizing — rolled ${Math.round(s.capsized * 100)}%.`);
    else if (s.afloat === false) out.push('Sunk at her berth, resting on the harbor bottom.');
    const kn = Number.isFinite(s.speed) ? s.speed : (speed != null ? speed / KT : null);
    if (active && !(s.capsized > 0.85)) {
      if ((s.underway || (kn != null && kn > 0.5)) && kn != null) out.push(`Under way at ${kn.toFixed(kn < 10 ? 1 : 0)} knots${hdg != null ? `, heading ${pad3(hdg)}° (${compass(hdg)})` : ''}.`);
      else if (s.afloat !== false) out.push(`Moored${hdg != null ? `, bow to the ${compass(hdg)}` : ''}.`);
    }
    if (Math.abs(s.list || 0) >= 0.5 && !(s.capsized > 0.02)) out.push(`Listing ${Math.abs(s.list).toFixed(Math.abs(s.list) < 10 ? 1 : 0)}° to ${s.list > 0 ? 'starboard' : 'port'}.`);
    if (Math.abs(s.trim || 0) >= 0.5) out.push(`Down by the ${s.trim > 0 ? 'bow' : 'stern'} ${Math.abs(s.trim).toFixed(1)}°.`);
    if ((s.sink || 0) >= 0.3 && s.afloat !== false) out.push(`Settled ${s.sink.toFixed(1)} m below her normal draught.`);
  } else if (e.kind === 'aircraft') {
    const s = st || {};
    if (!active || s.phase === 'gone') out.push(e.fate && t >= e.fate.t ? fateText(e.fate) : 'Not in the air at this time.');
    else {
      const bits = [];
      if (s.phase) bits.push(PHASE_TEXT[s.phase] || prettify(s.phase));
      if (s.load) bits.push(`carrying ${LOAD_TEXT[s.load] || prettify(s.load)}`);
      if (bits.length) out.push(bits.join(', ') + '.');
      const m = [];
      if (alt != null) m.push(`${Math.round(Math.max(0, alt) / 10) * 10} m (${Math.round(Math.max(0, alt) / FT / 50) * 50} ft)`);
      if (speed != null && speed > 1) m.push(`${Math.round(speed / KT)} knots`);
      if (hdg != null && speed > 1) m.push(`heading ${pad3(hdg)}°`);
      if (m.length) out.push(m.join(' · '));
      if (s.fire > 0.3) out.push('On fire.'); else if (s.smoke > 0.3) out.push('Trailing smoke.');
      if (s.firing) out.push('Firing.');
    }
  } else {
    if (!active) out.push('Not present at this time.');
    if (st && typeof st === 'object') {
      for (const k in st) {
        const v = st[k];
        if (v == null || typeof v === 'object' || typeof v === 'function') continue;
        out.push(`${prettify(k)}: ${typeof v === 'number' ? (+v.toFixed(2)) : v === true ? 'yes' : v === false ? 'no' : v}`);
        if (out.length >= 6) break;
      }
    }
    if (speed != null && speed > 0.3) out.push(`Moving at ${(speed).toFixed(1)} m/s${hdg != null ? ` toward the ${compass(hdg)}` : ''}.`);
  }

  // what has already happened to it (battle plan): the three most recent impacts on this entity
  const plan = app.plan;
  if (plan && Array.isArray(plan.impacts) && e.kind !== 'aircraft') {
    const hits = [];
    for (let i = 0; i < plan.impacts.length; i++) {
      const im = plan.impacts[i];
      if (im.t > t) break;
      if (im.targetId === e.id && im.surface !== 'water') hits.push(im);
    }
    if (hits.length) {
      const counts = {};
      for (const h of hits) counts[h.kind] = (counts[h.kind] || 0) + 1;
      const parts = Object.keys(counts).map((k) => `${counts[k]} × ${(IMPACT_TEXT[k] || prettify(k)).toLowerCase()}`);
      out.push(`So far: ${parts.join(', ')}.`);
      const last = hits[hits.length - 1];
      out.push(`${fmtClock(last.t, true)} — ${IMPACT_TEXT[last.kind] || prettify(last.kind)}${last.note ? ': ' + last.note : ''}`);
    }
  }
  return out;
}

function fateText(f) {
  const map = { recovered: 'Recovered aboard its carrier', shot_down: 'Shot down', crashed: 'Crashed', landed: 'Landed', ditched: 'Ditched at sea' };
  return `${map[f.kind] || prettify(f.kind)} at ${fmtClock(f.t)}.`;
}

/** 'lat lon' of an entity at t, e.g. 21°21.9′N 157°57.0′W. */
export function positionText(e, t) {
  try { e.getPosition(t, _p); } catch (err) { return ''; }
  const ll = toLatLon(_p.x, _p.z);
  return `${dm(ll.lat, 'N', 'S')}  ${dm(ll.lon, 'E', 'W')}`;
}

function scalar(v) {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number') return Number.isInteger(v) ? String(v) : String(+v.toFixed(2));
  return String(v);
}
function flat(v, depth = 0) {
  if (v == null || typeof v === 'function') return '';
  if (Array.isArray(v)) {
    if (v.every((x) => x == null || typeof x !== 'object')) return v.filter((x) => x != null).map(scalar).join(', ');
    return v.slice(0, 8).map((x) => flat(x, depth + 1)).filter(Boolean).join(depth ? '; ' : '\n');
  }
  if (typeof v === 'object') {
    if (v.isVector3 || v.isObject3D || v.isQuaternion) return '';
    if (depth > 1) return '';
    const parts = [];
    for (const k in v) {
      if (INFO_HIDDEN.has(k) || k.startsWith('_')) continue;
      const s = flat(v[k], depth + 1);
      if (s) parts.push(`${(INFO_LABELS[k] || prettify(k)).toLowerCase()} ${s}`);
      if (parts.length >= 8) break;
    }
    return parts.join(', ');
  }
  return scalar(v);
}

/** entity.info -> [{ label, value, wide }] rendered generically (max 24 rows). */
export function infoRows(e) {
  const rows = [];
  const info = e.info;
  const add = (label, value) => { if (value !== '' && value != null) rows.push({ label, value: String(value), wide: String(value).length > 64 || String(value).includes('\n') }); };
  if (e.kind === 'ship') {
    if (Number.isFinite(e.length)) add('Length', `${Math.round(e.length)} m${Number.isFinite(e.beam) ? ` · beam ${Math.round(e.beam)} m` : ''}`);
  }
  if (e.kind === 'aircraft') {
    const a = aircraftType(e);
    if (a) add('Aircraft', a.name);
    if (e.role) add('Role', prettify(e.role));
    if (e.fate && e.fate.kind) add('Fate', fateText(e.fate));
  }
  if (info && typeof info === 'object') {
    for (const k in info) {
      if (INFO_HIDDEN.has(k) || k.startsWith('_')) continue;
      const v = info[k];
      if (v == null || v === '' || typeof v === 'function') continue;
      const text = flat(v);
      if (!text) continue;
      add(INFO_LABELS[k] || prettify(k), text);
      if (rows.length >= 24) break;
    }
  }
  return rows;
}
