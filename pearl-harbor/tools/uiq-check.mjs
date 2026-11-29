#!/usr/bin/env node
// Interface checks that need no browser: names, titles, label model, key moments, ticker.
//   node --import ./tools/node-three.mjs tools/uiq-check.mjs [--list]
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
import { VIGNETTE_TITLES, displayName, isVignette, isAirUnit, unitMembers, titleFromId } from '../src/systems/ui/titles.js';
import { labelName, subLine, keyMoments, vignetteRows, statusLines, infoRows, kindLine } from '../src/systems/ui/describe.js';
import { labelMeta, visibility } from '../src/systems/ui/labels.js';
import { BOOKMARKS, PLACES, LABELS, MOMENTS } from '../src/systems/ui/constants.js';
import { Ticker, loadRecord, record } from '../src/systems/ui/ticker.js';

const list = process.argv.includes('--list');
const app = await createFilmApp();
const reg = app.registry;
let fails = 0;
const ok = (cond, msg) => { if (!cond) { fails++; console.log('FAIL', msg); } };
const idLike = (s) => /^[a-z0-9]+(_[a-z0-9]+)+$/.test(s) || /^[a-z0-9 ]{12,}$/.test(s);
const code = /['‘’"](Kate|Val|Zeke|Jake)['‘’"]/i;

// ---- names ----
const all = [...reg.byId.values()];
const kinds = {};
for (const e of all) {
  kinds[e.kind] = (kinds[e.kind] || 0) + 1;
  const n = labelName(e), d = displayName(e), s = subLine(e, app), k = kindLine(e);
  ok(n && !idLike(n), `label name looks like an id: ${e.id} -> "${n}"`);
  ok(d && !idLike(d), `display name looks like an id: ${e.id} -> "${d}"`);
  ok(!code.test(n) && !code.test(d) && !code.test(s), `reporting name shown: ${e.id} -> "${n}" / "${s}"`);
  ok(typeof k === 'string' && k.length > 0, `no kind line: ${e.id}`);
  ok(n.length <= 64, `label too long (${n.length}): ${e.id} -> "${n}"`);
}
console.log('entities', kinds);

// ---- vignettes ----
const vig = all.filter(isVignette);
let untitled = 0;
for (const e of vig) {
  const id = e.info.vignette;
  if (!VIGNETTE_TITLES[id]) { untitled++; console.log('  no hand-written title:', id, '->', titleFromId(id)); }
  const r = vignetteRows(app, e);
  ok(r && r.rows.length >= 3, `vignette record too thin: ${e.id}`);
}
ok(untitled === 0, `${untitled} vignettes without a title`);
const stale = Object.keys(VIGNETTE_TITLES).filter((id) => !reg.get(`vig_${id}`));
ok(stale.length === 0, `titles for vignettes that do not exist: ${stale.join(', ')}`);
console.log(`vignettes ${vig.length}, titled ${vig.length - untitled}`);

// ---- label model ----
const cls = {};
for (const e of all) { const m = labelMeta(e); if (m) cls[m.type] = (cls[m.type] || 0) + 1; else cls.none = (cls.none || 0) + 1; }
console.log('label model', cls);
ok(!cls.none || cls.none <= Object.values(PLACES).filter((p) => p.rank >= 4).length, `${cls.none} entities without a label description`);
const bb = labelMeta(reg.get('arizona')), dd = labelMeta(reg.get('helm')), hk = labelMeta(reg.get('hickam_field')), wh = labelMeta(reg.get('wheeler_field')), vg = labelMeta(reg.get('vig_nevada_band_national_anthem'));
const fy = 720 / 2 / Math.tan((35 * Math.PI / 180) / 2);
const px = (e, d) => (e.radius || 10) * fy / d;
ok(visibility(bb, 5000, px(bb.e, 5000), 900) > 0.9, 'a battleship 5 km away must be labelled');
ok(visibility(dd, 5000, px(dd.e, 5000), 900) === 0, 'a destroyer 5 km away must not be labelled');
ok(visibility(dd, 1500, px(dd.e, 1500), 900) > 0.9, 'a destroyer 1.5 km away must be labelled');
ok(visibility(hk, 3300, 0, 900) < 0.1 && visibility(hk, 3300, 0, 2500) > 0.9, 'Hickam: not from a close-up of the Row, yes from a harbor view');
ok(visibility(wh, 15000, 0, 900) === 0, 'Wheeler Field must not be labelled from a harbor close-up');
const vr = Math.max(vg.hint * LABELS.vignetteReach, LABELS.vignetteMin);
ok(visibility(vg, vr * 1.05, 0, 900) === 0 && visibility(vg, vr * 0.7, 0, 900) > 0.9, 'vignette only within its camera-hint reach');
ok(LABELS.max <= 12, 'at most 12 automatic labels');

// ---- bookmarks, moments ----
for (const [i, b] of BOOKMARKS.entries()) {
  ok(typeof b.target !== 'string' || reg.get(b.target), `bookmark ${i + 1} target missing: ${b.target}`);
  ok(Number.isFinite(T(b.t)), `bookmark ${i + 1} time`);
  if (typeof b.target === 'string' && reg.get(b.target) && b.at) { const p = reg.get(b.target).getPosition(T(b.t), new THREE.Vector3()); ok(Math.hypot(p.x - b.at[0], p.z - b.at[2]) < 400, `bookmark ${i + 1} fallback point is ${Math.hypot(p.x - b.at[0], p.z - b.at[2]).toFixed(0)} m from ${b.target}`); }
}
ok(BOOKMARKS.length === 9, 'nine bookmarks');
for (const id of Object.keys(PLACES)) if (!reg.get(id)) console.log('  note: PLACES entry without a registered place:', id);

// ---- key moments ----
await loadRecord(app);
ok(record.ready && record.events.length > 100, `chronology loaded (${record.events.length} entries on 7 December)`);
let withMoments = 0, total = 0;
for (const e of all) {
  if (e.kind === 'aircraft' && !/_01$|welch|taylor/.test(e.id)) continue;      // sample the aircraft
  const m = keyMoments(app, e, record.events);
  total++; if (m.length) withMoments++;
  ok(m.length <= 8, `too many moments: ${e.id}`);
  for (let i = 0; i < m.length; i++) { ok(Number.isFinite(m[i].t) && m[i].t > T('00:00') - 86400 && m[i].t < T('23:59') + 86400 && m[i].text, `bad moment on ${e.id}`); if (i) ok(m[i].t >= m[i - 1].t, `moments out of order: ${e.id}`); }
  statusLines(app, e, T('08:10')); infoRows(e);
}
console.log(`key moments: ${withMoments} of ${total} sampled entities have some`);
const show = (id) => { const e = reg.get(id); if (e) console.log(`  ${labelName(e)} [${subLine(e, app)}]`, keyMoments(app, e, record.events).map((m) => `${fmtClock(m.t, true)} ${m.text.slice(0, 50)}`)); };
['arizona', 'nevada', 'oklahoma', 'w1_akagi_torp_01', 'w1_torpedo_akagi', 'us_47ps_welch_taylor', 'vig_nevada_band_national_anthem', 'opana_radar', 'hickam_field'].forEach(show);
ok(keyMoments(app, reg.get('arizona'), record.events).some((m) => /Magazine/.test(m.text)), 'Arizona has a magazine explosion among her key moments');
ok(keyMoments(app, reg.get('nevada'), record.events).some((m) => /under way/.test(m.text)), 'Nevada gets under way');

// ---- ticker ----
const tk = Object.create(Ticker.prototype); tk.app = app; tk._build();
ok(tk.list.length > 200, `ticker has ${tk.list.length} entries`);
for (let i = 1; i < tk.list.length; i++) ok(tk.list[i].t >= tk.list[i - 1].t, 'ticker out of order');
for (const t of ['06:00:30', '07:02:10', '07:49:10', '07:55:20', '07:57:40', '08:06:20', '08:54:10', '09:31']) { const e = tk.at(T(t)); console.log(`  ${t}  ${e ? fmtClock(e.t, true) : '--'}  [${e ? e.src : ''}]  ${e ? e.text.slice(0, 110) : ''}`); }
ok(MOMENTS.length >= 5, 'timeline moments');

if (list) for (const e of all) console.log(`${e.kind.padEnd(9)} ${e.id.padEnd(46)} ${labelName(e)}  |  ${subLine(e, app)}`);
console.log(fails ? `\n${fails} FAILED` : '\nall interface checks passed');
process.exit(fails ? 1 : 0);
