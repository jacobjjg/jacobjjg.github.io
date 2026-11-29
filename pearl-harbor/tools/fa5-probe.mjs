// fa5: geometry probes for the round-5 shot fixes (renderer-free).  node --import ./tools/node-three.mjs tools/fa5-probe.mjs
import * as THREE from 'three';
import { createFilmApp } from './film-env.mjs';
import { T, fmtClock } from '../src/core/timeutil.js';
const app = await createFilmApp();
const R = app.registry, P = app.plan, v = new THREE.Vector3(), w = new THREE.Vector3();
const pos = (id, t) => { const e = R.get(id) || P.flightById.get(id); return e ? e.getPosition(t, new THREE.Vector3()) : null; };
const brg = (a, b) => ((Math.atan2(b.x - a.x, -(b.z - a.z)) * 180 / Math.PI) + 360) % 360;
const f1 = (x) => x.toFixed(1);
const imp = P.impacts.find((i) => i.id === 'imp_0134'); console.log('imp_0134', imp && imp.pos, imp && fmtClock(imp.t));
for (const id of ['arizona', 'nevada', 'vig_arizona_band_last_colors', 'utah', 'raleigh', 'oklahoma', 'maryland', 'vig_small_boats_in_the_oil_fires', 'vig_oklahoma_capsizes_men_walk_the_hull', 'navy_yard', 'vig_naval_hospital_nurses', 'naval_hospital', 'honolulu_city', 'ford_island_nas']) {
  const e = R.get(id); if (!e) { console.log(id, 'missing'); continue; }
  const p = e.getPosition(T('07:55'), new THREE.Vector3()); const st = e.state ? e.state(T('07:55')) : null;
  console.log(id, e.kind, [f1(p.x), f1(p.y), f1(p.z)].join(','), st ? `hdg ${f1(st.heading)}` : '');
}
// aircraft airborne near Akagi at 06:08:15
const ak = pos('akagi', T('06:08:15'));
const near = [];
for (const f of P.flights) { if (!f.isActive(T('06:08:15'))) continue; const s = f.state(T('06:08:15')); if (s.phase === 'deck' || s.phase === 'gone') continue; const p = f.getPosition(T('06:08:15'), new THREE.Vector3()); const d = Math.hypot(p.x - ak.x, p.z - ak.z); if (d < 12000) near.push({ id: f.id, d: Math.round(d), b: Math.round(brg(ak, p)), alt: Math.round(p.y), ph: s.phase }); }
near.sort((a, b) => a.d - b.d); console.log('airborne near akagi 06:08:15', near.length, JSON.stringify(near.slice(0, 40)));
console.log('akagi heading 06:08', R.get('akagi').state(T('06:08:15')).heading.toFixed(1));
// Kusumi formation 08:05:38
const K = 'w1_hiryu_level_01';
for (const id of P.flights.filter((f) => /w1_hiryu_level_0[1-5]$/.test(f.id)).map((f) => f.id)) { const p = pos(id, T('08:05:38')); console.log(id, [f1(p.x), f1(p.y), f1(p.z)].join(',')); }
// carrier berths / Utah-Raleigh
const ut = pos('utah', T('07:56:07')), ra = pos('raleigh', T('07:56:07'));
console.log('utah-raleigh dist', f1(ut.distanceTo(ra)), 'bearing utah->raleigh', f1(brg(ut, ra)), 'utah hdg', R.get('utah').state(T('07:56')).heading.toFixed(1));
const i102 = P.impacts.find((i) => i.id === 'imp_0102'); console.log('imp_0102', i102 && i102.pos, i102 && fmtClock(i102.t));
for (const id of ['imp_0109', 'imp_0110', 'imp_0111', 'imp_0112', 'imp_0113']) { const i = P.impacts.find((x) => x.id === id); console.log(id, i && i.pos.map(Math.round), i && fmtClock(i.t), i && i.kind); }
