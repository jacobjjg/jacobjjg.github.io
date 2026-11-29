// Turning registry entities into words: label lines, card headers, "what is happening now", fact rows.
// Everything is generic and tolerant - entities come from many systems and may miss any optional field.
import * as THREE from 'three';
import { fmtClock } from '../../core/timeutil.js';
import { KT, FT, toLatLon } from '../../core/geo.js';
import { prettify } from './dom.js';
import { SHIP_TYPES, SHIP_TYPE_ALIASES, HULL_CODES, AIRCRAFT_TYPES, SIDES, PHASE_TEXT, LOAD_TEXT, IMPACT_TEXT, SURFACE_TEXT, ROLE_TEXT, WAVE_TEXT, INFO_LABELS, INFO_HIDDEN, PLACES, aircraftTypeInfo } from './constants.js';
import { entityHeading } from './state.js';
import { displayName, stripReportingNames, isVignette, isAirUnit, unitMembers } from './titles.js';
import { T } from '../../core/timeutil.js';

const _p = new THREE.Vector3(), _v = new THREE.Vector3();

export const sideOf = (e) => SIDES[e && e.side] || SIDES.none;

/** 'BB' | 'CA' | ... | 'AUX' for a ship entity. */
export function shipTypeKey(e) {
  let t = e.type || (e.info && e.info.type) || '';
  if (SHIP_TYPES[t]) return t;
  if (SHIP_TYPE_ALIASES[t]) return SHIP_TYPE_ALIASES[t];
  const hull = String(e.hull || '').match(/^[A-Z]+/);
  if (hull && SHIP_TYPES[hull[0]]) return hull[0];
  if (SHIP_TYPE_ALIASES[String(t).toLowerCase()]) return SHIP_TYPE_ALIASES[String(t).toLowerCase()];
  t = String(t).toUpperCase();
  return SHIP_TYPES[t] ? t : 'AUX';
}
export function shipTypeName(e) {
  const t = e.type || '';
  const hull = String(e.hull || '').match(/^[A-Za-z]+/);
  return HULL_CODES[t] || HULL_CODES[String(t).toUpperCase()] || (hull && (HULL_CODES[hull[0]] || HULL_CODES[hull[0].toUpperCase()])) || SHIP_TYPES[shipTypeKey(e)].one;
}
/** Display designation of an aircraft entity / flight: a table entry, or a generic one built from the type code (never null). */
export const aircraftType = (e) => aircraftTypeInfo(e && e.type);
/** 'Did not take off', 'Torpedo bomber' ... for a flight role; unknown roles are prettified. */
export const roleText = (role) => (role == null || role === '' ? '' : ROLE_TEXT[role] || prettify(role));
const waveOf = (e) => { const w = e.wave != null ? e.wave : (e.info && e.info.wave != null ? e.info.wave : (e.group && typeof e.group === 'object' ? e.group.wave : null)); return w == null ? null : w; };

/** Label priority (higher wins the declutter). */
export function labelPriority(e) {
  if (e.kind === 'ship') return SHIP_TYPES[shipTypeKey(e)].pri + (e.info && e.info.flagship ? 6 : 0);
  if (e.kind === 'aircraft') return isLeader(e) ? 36 : 14;
  if (e.kind === 'place') return 30 + (e.info && Number.isFinite(e.info.rank) ? (5 - e.info.rank) * 6 : (/field|station|barracks|harbor|radar/i.test(e.name || '') ? 16 : 6));
  if (e.kind === 'group') return isVignette(e) ? 44 : 40;
  return 20;
}
export const isLeader = (e) => e.leader === true || e.leader === e.id || (e.info && e.info.leader === true);

/** "B5N2 'Kate' AI-311, Akagi - Lt Cdr Shigeharu Murata (overall torpedo leader)" -> { who: 'Lt Cdr Shigeharu Murata', what: 'B5N2 AI-311, Akagi' } */
export function splitAircraftName(e) {
  const raw = stripReportingNames(e.name || '');
  const i = raw.indexOf(' - ');
  if (i < 0) return { who: '', what: raw };
  const who = raw.slice(i + 3).replace(/\s*\([^)]*\)\s*/g, ' ').replace(/\s*-\s*scout.*$/i, '').trim();
  return { who: /^[A-Z0-9]/.test(who) && !/^(Scout|To |From )/.test(who) ? who : '', what: raw.slice(0, i).trim() };   // a person, not a remark ("did not take off")
}

/** The people system's full record of a vignette entity (data/vignettes.json + camera hint), or null. */
export function vignetteOf(app, e) {
  const ppl = app && app.getSystem && app.getSystem('people'), id = e && e.info && e.info.vignette;
  if (!ppl || !id) return null;
  if (typeof ppl.getVignette === 'function') return ppl.getVignette(id);
  return (ppl.pop && ppl.pop.vignetteById && ppl.pop.vignetteById.get(id)) || null;
}

/** Members of an air unit that exist in the registry / plan: { n, type } (type of the first member). */
export function unitSummary(app, e) {
  const ids = unitMembers(e);
  let type = null;
  const plan = app && app.plan, byId = plan && plan.flightById;
  for (let i = 0; i < ids.length && !type; i++) { const f = (byId && byId.get(ids[i])) || (app && app.registry.get(ids[i])); if (f && f.type) type = f.type; }
  return { n: ids.length || (e.group && e.group.count) || (e.info && e.info.count) || 0, type };
}
const WAVE = { 1: 'first wave', 2: 'second wave' };

/** Small secondary line under a label: class / unit. */
export function subLine(e, app) {
  const info = e.info || {};
  if (info.labelSub) return String(info.labelSub);
  if (e.kind === 'ship') {
    const cls = String(e.class || info.class || '').trim(), type = shipTypeName(e).toLowerCase(), lc = cls.toLowerCase();
    const name = String(e.name || '').replace(/^(USS|HIJMS|IJN)\s+/i, '').toLowerCase();
    // no class when it only repeats the ship's own name ("Akagi (converted ...)") or the type ("gate vessel" / "net gate vessel")
    if (!cls || (name && lc.startsWith(name)) || type.includes(lc) || lc.includes(type)) return type;
    // a proper class name reads "Pennsylvania class battleship"; a description ("converted purse seiner") follows the type
    if (/class/i.test(cls)) return `${cls} ${type}`;
    return /^[A-Z0-9]/.test(cls) ? `${cls} class ${type}` : `${type} · ${cls}`;
  }
  if (e.kind === 'aircraft') {
    const a = aircraftType(e), n = splitAircraftName(e);
    if (n.who) return n.what;
    const unit = app && typeof e.group === 'string' ? app.registry.get(e.group) : null;
    return [unit ? labelName(unit) : (typeof e.unit === 'string' && /\s/.test(e.unit) ? e.unit : null), a ? a.short.replace(/^\S+\s/, '') : null].filter(Boolean).join(' · ');
  }
  if (e.kind === 'person') return info.role || info.rank || info.unit || '';
  if (e.kind === 'place') { const k = info.kind || info.type || info.sub || ''; return /^[a-z0-9_]+$/.test(k) ? prettify(k) : k; }
  if (e.kind === 'group') {
    if (isVignette(e)) { const v = vignetteOf(app, e); return v && v.t0 ? `${fmtClock(T(v.t0))}${v.t1 ? ` – ${fmtClock(T(v.t1))}` : ''} · from the record` : 'Scene from the record'; }
    if (isAirUnit(e)) {
      const u = unitSummary(app, e), a = u.type ? aircraftTypeInfo(u.type) : null;
      const wave = (e.group && e.group.wave) || info.wave;
      return [u.n ? `${u.n} × ${a ? a.short : 'aircraft'}` : null, WAVE[wave] || null].filter(Boolean).join(' · ');
    }
    return info.sub || (info.type ? prettify(info.type) : '') || '';
  }
  return '';
}

/** Display name for labels, index rows and card headers: never a raw id, no Allied reporting names. */
export function labelName(e) {
  const info = e.info || {};
  if (info.label) return String(info.label);
  if (e.kind === 'place' && PLACES[e.id] && PLACES[e.id].name) return PLACES[e.id].name;
  if (e.kind === 'aircraft') { const n = splitAircraftName(e); return n.who || n.what || displayName(e); }
  if (isAirUnit(e)) return displayName(e).replace(/\s*\([^)]*\)\s*$/, '');
  return displayName(e);
}

/** Card header line: 'Battleship · United States'. */
export function kindLine(e) {
  let what = '';
  if (e.kind === 'ship') what = shipTypeName(e);
  else if (e.kind === 'aircraft') what = aircraftType(e).short;
  else if (e.kind === 'place') { const k = (e.info && (e.info.kind || e.info.type)) || 'Place'; what = /^[a-z0-9_]+$/.test(k) ? prettify(k) : k; }
  else if (e.kind === 'person') what = (e.info && (e.info.rank || e.info.role)) || 'Person';
  else if (e.kind === 'group') what = isVignette(e) ? 'Scene from the record' : isAirUnit(e) ? 'Air unit' : ((e.info && e.info.type) ? prettify(e.info.type) : 'Formation');
  else what = prettify(e.kind || 'Entity');
  if (isVignette(e)) return what;
  const s = e.kind === 'aircraft' || e.kind === 'group' ? sideOf(e).short : sideOf(e).name;
  return s ? `${what} · ${s}` : what;
}

/** Secondary header line on the card: class + hull, or unit + tail code. */
export function classLine(e) {
  const info = e.info || {};
  if (e.kind === 'ship') {
    const cls = e.class || info.class;
    return [cls ? (/class/i.test(cls) ? cls : `${cls} class`) : null, e.hull || info.hull].filter(Boolean).join(' · ');
  }
  if (e.kind === 'aircraft') {
    const unit = typeof e.unit === 'string' && /[\s-]/.test(e.unit) ? e.unit : (typeof info.unit === 'string' ? info.unit : (typeof info.carrier === 'string' ? prettify(info.carrier) : (typeof e.unit === 'string' ? prettify(e.unit) : null)));
    const w = waveOf(e);
    return [unit, e.tail != null && e.tail !== '' ? `tail ${e.tail}` : null, w != null && WAVE_TEXT[w] ? WAVE_TEXT[w] : null].filter(Boolean).join(' · ');
  }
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
      else if (s.afloat !== false) out.push(`${berthPhrase(e)}${hdg != null ? `, bow to the ${compass(hdg)}` : ''}.`);
    }
    if (Math.abs(s.list || 0) >= 0.5 && !(s.capsized > 0.02)) out.push(`Listing ${Math.abs(s.list).toFixed(Math.abs(s.list) < 10 ? 1 : 0)}° to ${s.list > 0 ? 'starboard' : 'port'}.`);
    if (Math.abs(s.trim || 0) >= 0.5) out.push(`Down by the ${s.trim > 0 ? 'bow' : 'stern'} ${Math.abs(s.trim).toFixed(1)}°.`);
    if ((s.sink || 0) >= 0.3 && s.afloat !== false) out.push(`Settled ${s.sink.toFixed(1)} m below her normal draught.`);
  } else if (e.kind === 'aircraft') {
    const s = st || {};
    if (e.role === 'abort') out.push(`Did not take off${waveOf(e) != null && WAVE_TEXT[waveOf(e)] ? ` with the ${WAVE_TEXT[waveOf(e)]}` : ''}${abortReason(e)}.`);
    else if (!active || s.phase === 'gone') out.push(e.fate && Number.isFinite(e.fate.t) && t >= e.fate.t ? fateText(e.fate) : 'Not in the air at this time.');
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
  } else if (isVignette(e)) {
    const v = vignetteOf(app, e), t0 = v && v.t0 ? T(v.t0) : null, t1 = v && v.t1 ? T(v.t1) : null;
    if (t0 != null && t < t0) out.push(`Begins at ${fmtClock(t0)}.`);
    else if (t1 != null && t > t1) out.push(`Over by ${fmtClock(t1)}.`);
    else out.push(v && v.staged ? 'Happening now: the figures on screen are staged from the account below.' : 'Happening now. Not staged with figures: the marker shows where the record places it.');
  } else if (isAirUnit(e)) {
    if (!active) out.push('Not in the air at this time.');
    else {
      const m = [];
      if (alt != null) m.push(`${Math.round(Math.max(0, alt) / 10) * 10} m (${Math.round(Math.max(0, alt) / FT / 50) * 50} ft)`);
      if (speed != null && speed > 1) m.push(`${Math.round(speed / KT)} knots`);
      if (hdg != null && speed > 1) m.push(`heading ${pad3(hdg)}°`);
      out.push(m.length && alt > 5 ? `Leader: ${m.join(' · ')}` : 'On deck or on the ground.');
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
      const parts = Object.keys(counts).map((k) => `${counts[k]} × ${impactWord(k).toLowerCase()}`);
      out.push(`So far: ${parts.join(', ')}.`);
      const last = hits[hits.length - 1];
      out.push(`${fmtClock(last.t, true)} — ${impactWord(last.kind)}${last.note ? ': ' + last.note : ''}`);
    }
  }
  return out;
}

function fateText(f) {
  const map = { recovered: 'Recovered aboard its carrier', shot_down: 'Shot down', crashed: 'Crashed', landed: 'Landed', ditched: 'Ditched at sea' };
  const what = map[f.kind] || (f.kind ? prettify(f.kind) : 'Fate not recorded');
  return Number.isFinite(f.t) ? `${what} at ${fmtClock(f.t)}.` : `${what}.`;
}
const impactWord = (kind) => IMPACT_TEXT[kind] || (kind ? prettify(kind) : 'Impact');
/** "did not take off (engine trouble)" -> " (engine trouble)" from the flight's own name / notes; '' when the record gives no reason. */
function abortReason(e) {
  const m = /did not take off\s*\(([^)]+)\)/i.exec(String(e.name || '')) || /\(([^)]+)\)\s*$/.exec(String((e.info && e.info.note) || ''));
  return m ? ` (${m[1]})` : '';
}
/** 'Moored at berth F-7 (inboard)' / 'In Drydock No. 1' / 'Moored' from the 1941 berth name the ships system carries. */
function berthPhrase(e) {
  const b = e.info && typeof e.info.berth === 'string' ? e.info.berth.trim() : '';
  if (!b) return 'Moored';
  if (/^(dry ?dock|YFD|marine railway)/i.test(b)) return `${/^marine/i.test(b) ? 'On the' : 'In'} ${b}`;
  if (/^[A-Z]-?\d/.test(b)) return `Moored at berth ${b}`;
  if (/^(alongside|near|moored|on |in |at |under way|arriving|off|channel|offshore|launch)/i.test(b)) return /^moored/i.test(b) ? b.charAt(0).toUpperCase() + b.slice(1) : 'Moored';
  return `Moored at ${b}`;
}

/**
 * One impact of the battle plan in words: { time, what, where, note, text }.  Every field is a string (never undefined),
 * whatever kind / surface / target the plan holds.
 */
export function describeImpact(app, im) {
  const tgt = im && im.targetId && app && app.registry ? app.registry.get(im.targetId) : null;
  const what = impactWord(im && im.kind);
  const where = tgt ? (tgt.kind === 'ship' || tgt.kind === 'aircraft' ? `on ${displayName(tgt)}` : `at ${labelName(tgt)}`) : (SURFACE_TEXT[im && im.surface] || '');
  const time = im && Number.isFinite(im.t) ? fmtClock(im.t, true) : '';
  const note = im && im.note != null && im.note !== '' ? String(im.note) : '';
  return { time, what, where, note, text: `${time ? time + ' — ' : ''}${what}${where ? ' ' + where : ''}${note ? ': ' + note : ''}` };
}

const CONF_WORD = { high: 'high', medium: 'medium', low: 'low' };
const confText = (c) => (c == null || c === '' ? '' : CONF_WORD[String(c).toLowerCase()] ? `${CONF_WORD[String(c).toLowerCase()]} confidence` : String(c));
/**
 * "How we know": what on this card is documented and what is reconstruction, the way the research states it.
 * Returns { tag (short, upper-case on the card), kind: 'documented' | 'reconstructed' | 'mixed', lines: [strings] }.
 */
export function provenance(app, e) {
  const info = e.info || {};
  const conf = confText(info.confidence), basis = typeof info.basis === 'string' ? info.basis : (typeof info.positionBasis === 'string' ? info.positionBasis : '');
  const lines = [];
  let tag = 'Reconstruction', kind = 'reconstructed';
  if (e.kind === 'ship') {
    const moving = !!(e.moves || e.track);
    if (e.side === 'jp') { tag = 'Documented force, reconstructed position'; kind = 'mixed'; lines.push('The ship, her unit and her aircraft are documented. Her station in the formation and the track of the force are reconstructed from the research (dead reckoning between recorded positions).'); }
    else if (moving) { tag = 'Documented ship, reconstructed track'; kind = 'mixed'; lines.push('Her berth and the times she logged follow the record; the track between them is reconstructed.'); }
    else { tag = 'Documented position'; kind = 'documented'; lines.push('Moored where the berthing record and the action reports place her at 07:55.'); }
  } else if (e.kind === 'aircraft') {
    tag = 'Reconstructed path'; kind = 'reconstructed';
    lines.push('Unit, target, times and fate follow the record where it gives them. The exact path of this aircraft is interpolated between documented events.');
  } else if (isVignette(e)) {
    const v = vignetteOf(app, e), r = v && v.research;
    tag = v && v.staged ? 'From the record, staged' : 'From the record'; kind = 'mixed';
    lines.push(v && v.staged ? 'What happened is taken from the account below. The figures, their steps and gestures are staged.' : 'What happened is taken from the account below. No figures are staged: the marker shows where the record places it.');
    if (r) { const c = [r.confidence ? `what happened: ${confText(r.confidence)}` : null, r.posConfidence ? `exactly where: ${confText(r.posConfidence)}` : null].filter(Boolean).join(' · '); if (c) lines.push(c.charAt(0).toUpperCase() + c.slice(1) + '.'); }
    return { tag, kind, lines };
  } else if (isAirUnit(e)) {
    tag = 'Documented unit, reconstructed path'; kind = 'mixed';
    lines.push('The unit, its strength, its target and its times follow the record. The route between recorded points and the place of each aircraft in the formation are reconstructed.');
  } else if (e.kind === 'place') {
    tag = 'Documented position'; kind = 'documented';
    lines.push('A place on the 1941 map; what happened here is given with its times under Key moments.');
  } else if (e.kind === 'person') {
    tag = 'Reconstructed'; kind = 'reconstructed';
    lines.push('A staged figure: the person and the act are from the record, the movements are not.');
  } else lines.push('Placed from the research; see the record below.');
  if (conf) lines.push(`Research: ${conf}.`);
  if (basis) lines.push(`Basis: ${basis.charAt(0).toUpperCase()}${basis.slice(1)}${/[.!?]$/.test(basis) ? '' : '.'}`);
  return { tag, kind, lines };
}

/** 'lat lon' of an entity at t, e.g. 21°21.9′N 157°57.0′W. */
export function positionText(e, t) {
  try { e.getPosition(t, _p); } catch (err) { return ''; }
  const ll = toLatLon(_p.x, _p.z);
  return `${dm(ll.lat, 'N', 'S')}  ${dm(ll.lon, 'E', 'W')}`;
}

/** info keys holding a sim time in seconds; info keys holding an entity id. */
const TIME_KEY = /^(t|t0|t1)$|(At|Time|Release)$/;
const ID_REF_KEYS = new Set(['carrier', 'ship', 'base', 'field', 'homeBase']);
/** Japanese air-group posts (battle/crews.js info.command). */
/** Data codes that read badly through prettify(). */
const VALUE_TEXT = { army_od: 'Olive drab (Army Air Forces)', navy_blue_gray: 'Blue-grey (Navy)', cruiser_division_8: 'Cruiser Division 8', information_center: 'Information Center' };
const COMMAND_TEXT = { hikotaicho: 'Hikotaicho, air group leader', buntaicho: 'Buntaicho, division leader', shotaicho: 'Shotaicho, section leader' };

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
  const skip = new Set(['basis', 'confidence', 'positionBasis']);          // shown in the "How we know" block (provenance)
  if (e.kind === 'ship') {
    if (info && typeof info.berth === 'string' && info.berth) { add('Berth, 7 December 1941', info.berth); skip.add('berth'); }
    if (Number.isFinite(e.length)) add('Length', `${Math.round(e.length)} m${Number.isFinite(e.beam) ? ` · beam ${Math.round(e.beam)} m` : ''}`);
  }
  if (e.kind === 'aircraft') {
    add('Aircraft', aircraftType(e).name);
    if (e.role) add('Role', roleText(e.role));
    if (e.fate && e.fate.kind) add('Fate', fateText(e.fate));
    skip.add('wave'); skip.add('abort');
  }
  if (info && typeof info === 'object') {
    // the plan's command posts (battle/crews.js): one row in words, not the bare Japanese post name and two more rows
    if (typeof info.command === 'string' && info.command) {
      const post = COMMAND_TEXT[info.command] || prettify(info.command);
      add('Command', info.commandNote ? `${info.commandNote} (${post.toLowerCase()})` : post);
      skip.add('command'); skip.add('commandNote'); skip.add('commandBasis');
    }
    // the drop tank (battle/crews.js): when it goes, with its basis, as one row
    if (info.tank === true || Number.isFinite(info.tankRelease)) {
      const when = Number.isFinite(info.tankRelease) ? `dropped at ${fmtClock(info.tankRelease)}` : 'kept for the whole sortie';
      add('Drop tank', `330-litre centre-line tank, ${when}${typeof info.tankBasis === 'string' && /interpolated/i.test(info.tankBasis) ? ' (time interpolated)' : ''}`);
      skip.add('tank'); skip.add('tankRelease'); skip.add('tankBasis');
    }
    for (const k in info) {
      if (INFO_HIDDEN.has(k) || k.startsWith('_') || skip.has(k)) continue;
      const v = info[k];
      if (v == null || v === '' || typeof v === 'function') continue;
      // sim times stored as seconds ('tankRelease', 'contactAt', 't0' ...) read as clock times; entity ids of ships as names
      const text = k === 'role' ? roleText(v)
        : typeof v === 'number' && TIME_KEY.test(k) && Math.abs(v) < 3e6 ? fmtClock(v, true)
        : typeof v === 'string' && ID_REF_KEYS.has(k) && /^[a-z][a-z0-9_]*$/.test(v) ? prettify(v)
        : typeof v === 'string' && /^[a-z][a-z0-9]*(_[a-z0-9]+)+$/.test(v) ? (VALUE_TEXT[v] || prettify(v))     // a data code, in words
        : typeof v === 'number' && /[a-z]M$/.test(k) ? `${Math.round(v).toLocaleString('en-US')} m`         // metres: elevationM
        : flat(v);
      if (!text) continue;
      add(INFO_LABELS[k] || prettify(/[a-z]M$/.test(k) ? k.slice(0, -1) : k), text);
      if (rows.length >= 24) break;
    }
  }
  return rows;
}

// ======================================================================================================
// Key moments of an entity (info panel: buttons that seek).  Pure functions of the plan / research data.
// ======================================================================================================
const HIT_WORD = { torpedo: 'Torpedo hit', bomb: 'Bomb hit', near_miss: 'Near miss', crash: 'Aircraft crash', magazine: 'Magazine explosion', ramming: 'Rams the midget submarine' };

/** Battle-plan impact kind -> the ships' hit-record vocabulary (planHit). */
const PLAN_HIT_KIND = { torpedo_hit: 'torpedo', bomb_hit: 'bomb', bomb_ground: 'bomb', bomb_water: 'near_miss', shell_splash: 'near_miss', depth_charge: 'near_miss', magazine_explosion: 'magazine', aircraft_crash: 'crash', ramming: 'ramming' };
/**
 * A ships-system hit record as the battle plan has it (round 4: the plan reconciles the records with its own attacks - seven
 * were re-timed, hit_monaghan_1 is the 'ramming', hit_curtiss_1 is now Curtiss's own gun hitting the midget).  When the plan
 * has an impact of the record's id its time and kind win; `firedAt` is set when that impact lands on another entity (the
 * record is then the ship's own fire, not a hit on her).  Returns the record itself when the plan has nothing to add.
 */
export function planHit(app, h) {
  const plan = app && app.plan, im = h && h.id && plan && plan.impactById ? plan.impactById.get(h.id) : null;
  if (!im) return h;
  const out = Object.assign({}, h, { t: Number.isFinite(im.t) ? im.t : h.t, kind: PLAN_HIT_KIND[im.kind] || h.kind });
  if (im.targetId && h.targetId && im.targetId !== h.targetId) out.firedAt = im.targetId;
  return out;
}

/**
 * The hit list files the blast of a neighbour's magazine explosion as a 'magazine' hit on the ship it sweeps (Vestal beside
 * Arizona).  Returns the id of the ship that actually exploded when `h` is such a secondary entry, else null.
 */
export function blastSource(hits, h) {
  if (h.kind !== 'magazine') return null;
  let src = null;
  for (const o of hits) if (o !== h && o.kind === 'magazine' && Math.abs(o.t - h.t) < 3 && (o.size || 0) > (h.size || 0) && (!src || (o.size || 0) > (src.size || 0))) src = o;
  return src ? src.targetId : null;
}
const ORD_WORD = { torpedo: 'Releases torpedo', bomb800: 'Releases 800 kg bomb', bomb250: 'Releases 250 kg bomb', bomb60: 'Releases 60 kg bombs', depth_charge: 'Drops depth charges', shell: 'Opens fire' };
const RESULT_WORD = { hit: 'hit', near_miss: 'near miss', miss: 'miss', dud: 'dud' };
const PLACE_ALIAS = { opana_radar: ['opana'], info_center: ['information_center'], kaneohe_nas: ['kaneohe_nas', 'kaneohe'], ford_island_nas: ['ford_island_nas', 'ford_island_seaplane_ramp', 'ford_island'], ewa_mcas: ['ewa_mcas', 'ewa'], kido_butai_launch_point: ['kido_butai'], harbor_entrance: ['net_gate', 'off_pearl_harbor_entrance'], navy_yard: ['navy_yard', 'navy_yard_channel'], enterprise_tf8: ['enterprise'] };

function shipMoments(app, e, out) {
  const ships = app.getSystem && app.getSystem('ships');
  const all = ships && Array.isArray(ships.hits) ? ships.hits.map((h) => planHit(app, h)) : null;
  const hits = all ? all.filter((h) => h.targetId === e.id && Number.isFinite(h.t)).sort((a, b) => a.t - b.t) : null;
  if (hits) {
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if (h.firedAt) {                    // the record is now this ship's own fire on another target
        const tg = app.registry.get(h.firedAt);
        out.push({ t: h.t, text: `Her gunfire hits ${tg ? displayName(tg) : 'the enemy'}`, lead: 8 });
        continue;
      }
      let n = 1;
      while (i + 1 < hits.length && !hits[i + 1].firedAt && hits[i + 1].kind === h.kind && hits[i + 1].t - h.t < 240) { i++; n++; }
      const from = blastSource(all, h), src = from ? app.registry.get(from) : null;
      const note = n === 1 && h.note && String(h.note).length < 48 && h.kind !== 'ramming' ? ` — ${h.note}` : '';
      out.push({ t: h.t, text: from ? `Swept by the blast of ${src ? displayName(src) : 'the ship alongside'}` : `${HIT_WORD[h.kind] || prettify(h.kind)}${n > 1 ? ` (first of ${n})` : note}`, lead: 8 });
    }
  } else if (app.plan && Array.isArray(app.plan.impacts)) {
    let last = null;
    for (const im of app.plan.impacts) {
      if (im.targetId !== e.id || im.surface === 'water') continue;
      if (last && last.kind === im.kind && im.t - last.t < 240) continue;
      last = im; out.push({ t: im.t, text: impactWord(im.kind), lead: 8 });
    }
  }
  // changes of state: under way, capsized, on the bottom (30 s scan of the morning, once per selection)
  if (typeof e.state === 'function') {
    let was = null, moved = false;
    try {
      for (let t = T('03:30'); t <= T('11:00'); t += 30) {
        if (e.isActive && !e.isActive(t)) { was = null; continue; }
        const s = e.state(t);
        if (was) {
          if (s.underway && !was.underway) { out.push({ t, text: 'Gets under way', lead: 20 }); moved = true; }
          if ((s.capsized || 0) >= 0.5 && (was.capsized || 0) < 0.5) out.push({ t, text: 'Capsizes', lead: 60 });
          if (s.afloat === false && was.afloat !== false && !((s.capsized || 0) > 0.5)) out.push({ t, text: moved ? 'Aground' : 'Settles on the bottom', lead: 30 });
        }
        was = { underway: !!s.underway, capsized: s.capsized || 0, afloat: s.afloat };
      }
    } catch (err) { /* a ship without a usable state(): hits only */ }
  }
}

const FLIGHT_EVENT = { flare: 'Fires the signal flare', radio: 'Radio signal', radio_report: 'Reports by radio', catapult: 'Catapulted', drop_tank: 'Drops its tank', fatal_hit: 'Fatally hit', smoke_floats: 'Drops smoke floats', abort: 'Stays on deck' };
function flightMoments(app, f, out) {
  if (!f || !Number.isFinite(f.t0)) return;
  const plan = app.plan, name = (id) => { const x = app.registry.get(id); return x ? displayName(x) : null; };
  // first minute in the air: the flight exists from the moment it is spotted on deck / parked, which is not its take-off
  let up = null, first = null;
  try {
    if (typeof f.state === 'function') {
      first = f.state(f.t0 + 1);
      if (first && (first.phase === 'deck' || first.phase === 'takeoff')) for (let t = f.t0; t <= f.t1; t += 30) { const s = f.state(t); if (s && s.phase !== 'deck') { up = s.phase === 'crashing' || s.phase === 'gone' ? null : t; break; } }
    }
  } catch (err) { up = null; }
  if (up != null) out.push({ t: up, text: 'Takes off', lead: 10 });
  else if (!first || (first.phase !== 'deck' && first.phase !== 'takeoff')) out.push({ t: f.t0, text: 'Comes into the picture', lead: -2 });
  // the plan's own events of this aircraft (battle: { t, type }): the flare over Kahuku Point, the drop tank ...
  // Only the narrative ones: the flight kit's mechanical events (take-off roll, gunfire bursts, releases, touchdown ...) are
  // covered by the lines below or are too many to list; unknown types are left out.
  if (Array.isArray(f.events)) {
    let tank = false;
    for (const ev of f.events) {
      if (!ev || !Number.isFinite(ev.t) || !FLIGHT_EVENT[ev.type]) continue;
      if (ev.type === 'drop_tank') { if (tank) continue; tank = true; }
      const detail = ev.type === 'flare' || ev.type === 'radio' ? ev.signal : ev.type === 'radio_report' ? ev.text : ev.type === 'abort' ? ev.note : ev.type === 'fatal_hit' ? ev.cause : null;
      const text = `${FLIGHT_EVENT[ev.type]}${typeof detail === 'string' && detail ? `: ${detail.length > 110 ? `${detail.slice(0, 108).replace(/\s+\S*$/, '')} ...` : detail}` : ''}`;
      out.push({ t: ev.t, text, lead: ev.type === 'flare' ? 8 : 6, long: !!detail });
    }
  }
  const ords = Array.isArray(f.ordnanceIds) && plan && plan.ordnanceById ? f.ordnanceIds.map((id) => plan.ordnanceById.get(id)).filter(Boolean) : [];
  let lastT = -1e9;
  for (const o of ords.sort((a, b) => a.t0 - b.t0)) {
    if (o.t0 - lastT < 20) continue;
    lastT = o.t0;
    const tgt = o.targetId ? name(o.targetId) : null;
    out.push({ t: o.t0, text: `${ORD_WORD[o.kind] || 'Attacks'}${tgt ? ` at ${tgt}` : ''}${RESULT_WORD[o.result] ? ` (${RESULT_WORD[o.result]})` : ''}`, lead: 14 });
  }
  if (!ords.length && typeof f.state === 'function') {
    try { for (let t = f.t0; t <= f.t1; t += 15) { const s = f.state(t); if (s && s.phase === 'attack') { out.push({ t, text: 'Begins its attack', lead: 6 }); break; } } } catch (err) { /* ignore */ }
  }
  if (f.fate && Number.isFinite(f.fate.t)) {
    const w = { recovered: 'Recovered aboard its carrier', shot_down: 'Shot down', crashed: 'Crashes', landed: 'Lands', ditched: 'Ditches at sea' }[f.fate.kind] || (f.fate.kind ? prettify(f.fate.kind) : null);
    if (w) out.push({ t: f.fate.t, text: w, lead: f.fate.kind === 'recovered' || f.fate.kind === 'landed' ? 40 : 12 });
  }
}

/**
 * [{ t (sim s), text, lead (s to arrive before it), view? }] sorted, at most `max`.
 * `events` = the chronology entries (ticker.js record.events) for place histories; may be empty.
 */
export function keyMoments(app, e, events, max = 8) {
  const out = [];
  if (e.kind === 'ship') shipMoments(app, e, out);
  else if (e.kind === 'aircraft') flightMoments(app, (app.plan && app.plan.flightById && app.plan.flightById.get(e.id)) || e, out);
  else if (isAirUnit(e)) {
    const lead = (e.group && e.group.leaderId) || (e.info && e.info.leaderId) || unitMembers(e)[0];
    flightMoments(app, (app.plan && app.plan.flightById && app.plan.flightById.get(lead)) || app.registry.get(lead), out);
  } else if (isVignette(e)) {
    const v = vignetteOf(app, e);
    if (v) {
      const c = v.camera || {}, view = Number.isFinite(c.dist) ? { dist: c.dist, az: c.az, el: c.el, fov: c.fov } : null;
      if (v.t0) out.push({ t: T(v.t0), text: 'The scene begins', lead: -1, view });
      if (c.t) out.push({ t: T(c.t), text: 'Best seen', lead: 0, view });
      if (v.t1) out.push({ t: T(v.t1), text: 'The scene ends', lead: 30, view });
    }
  } else if (e.kind === 'place' && Array.isArray(events)) {
    const ids = PLACE_ALIAS[e.id] || [e.id];
    for (const ev of events) if (ev.place && ids.includes(ev.place)) out.push({ t: ev.t, text: ev.text, lead: 5, long: true });
  }
  out.sort((a, b) => a.t - b.t);
  // keep the list short: drop duplicates landing in the same half minute, then thin evenly
  const uniq = out.filter((m, i) => i === 0 || m.t - out[i - 1].t > 30 || m.text !== out[i - 1].text);
  if (uniq.length <= max) return uniq;
  const step = (uniq.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => uniq[Math.round(i * step)]);
}

/** Researched record of a vignette as fact rows (data/vignettes.json via the people system). */
export function vignetteRows(app, e) {
  const v = vignetteOf(app, e);
  const r = v && v.research;
  if (!r) return null;
  const rows = [];
  const add = (label, value, wide) => { if (value) rows.push({ label, value: String(value), wide: wide || String(value).length > 64 || String(value).includes('\n') }); };
  add('When', [r.t, r.tEnd].filter(Boolean).join(' – '));
  add('Where', r.detail, true);
  if (Array.isArray(r.who) && r.who.length) add('Who', r.who.slice(0, 6).map((w) => [w.rank ? `${String(w.rank).replace(/,\s*(USN|USMC|IJN|US Army|USA)\b.*/, '')} ${w.name}` : w.name, w.role].filter(Boolean).join(' — ')).join('\n'), true);
  if (Array.isArray(r.actions) && r.actions.length) add('What the record says', r.actions.map((a) => `· ${a.charAt(0).toUpperCase()}${a.slice(1)}`).join('\n'), true);
  add('Outcome', r.outcome, true);
  add('Decoration', r.medal, true);
  add('Confidence', [r.confidence ? `${r.confidence} (what happened)` : null, r.posConfidence ? `${r.posConfidence} (exactly where)` : null].filter(Boolean).join(' · '));
  add('Staging', v.staged ? 'Figures on screen are staged from this account; each step and gesture is interpolated.' : 'Not staged with figures: the marker shows where the record places it.', true);
  add('Source', r.source, true);
  return { rows };
}
