#!/usr/bin/env node
// Combine pf-check reports (several runs each of "before" and "after") into before/after tables: per (cut, system) the median
// over runs of the cut-frame CPU ms, the top N hitches, and per-system worst / mean / count over 8 ms.
//   node tools/cut-table.mjs --before a1.json,a2.json,a3.json --after b1.json,b2.json,b3.json [--mode livecut|hitch] [--top 20]
import fs from 'node:fs';
import { args, pad } from './pf-lib.mjs';
const o = args(), mode = o.mode || 'livecut', TOP = +(o.top || 20);
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
function load(list) {
  const runs = String(list).split(',').map((f) => JSON.parse(fs.readFileSync(f, 'utf8')));
  const per = new Map();   // "shot|sys" -> [ms per run]
  for (const r of runs) {
    if (mode === 'livecut') { for (const c of r.livecut.cuts) for (const k in c.cut) { const key = c.id + '|' + k; (per.get(key) || per.set(key, []).get(key)).push(c.cut[k]); } }
    else { for (const h of r.hitches.top) { const key = h.shot + '|' + h.sys; (per.get(key) || per.set(key, []).get(key)).push(h.cut); } }
  }
  const rows = [...per.entries()].map(([k, v]) => { const [shot, sys] = k.split('|'); return { shot, sys, ms: med(v), n: v.length, runs: v }; });
  return { runs, rows };
}
const B = load(o.before), A = load(o.after);
const sysOf = (X) => { const m = {}; for (const r of X.rows) { const s = m[r.sys] || (m[r.sys] = { worst: 0, at: '', sum: 0, n: 0, over8: 0 }); if (r.ms > s.worst) { s.worst = r.ms; s.at = r.shot; } s.sum += r.ms; s.n++; if (r.ms > 8) s.over8++; } return m; };
const sb = sysOf(B), sa = sysOf(A);
console.log(`mode ${mode}: ${B.runs.length} runs before, ${A.runs.length} runs after (median over runs per cut and system)`);
for (const [name, X] of [['BEFORE', B], ['AFTER', A]]) {
  console.log(`\n${name}: top ${TOP} cut-frame costs (ms)`);
  console.log('shot'.padEnd(22) + 'system'.padEnd(14) + pad('median', 8) + '   runs');
  for (const r of X.rows.slice().sort((x, y) => y.ms - x.ms).slice(0, TOP)) console.log(r.shot.padEnd(22) + r.sys.padEnd(14) + pad(r.ms.toFixed(1), 8) + '   ' + r.runs.map((v) => v.toFixed(0)).join(' / '));
}
console.log('\nper system: worst cut frame (median over runs) / mean / cuts over 8 ms, before -> after');
const keys = [...new Set([...Object.keys(sb), ...Object.keys(sa)])].sort((x, y) => ((sb[y] || {}).worst || 0) - ((sb[x] || {}).worst || 0));
console.log('system'.padEnd(16) + pad('worst before', 13) + '  at'.padEnd(22) + pad('worst after', 12) + '  at'.padEnd(22) + pad('mean b', 8) + pad('mean a', 8) + pad('>8ms b', 8) + pad('>8ms a', 8));
for (const k of keys) { const b = sb[k] || { worst: 0, at: '', sum: 0, n: 1, over8: 0 }, a = sa[k] || { worst: 0, at: '', sum: 0, n: 1, over8: 0 }; console.log(k.padEnd(16) + pad(b.worst.toFixed(1), 13) + ('  ' + b.at).padEnd(22) + pad(a.worst.toFixed(1), 12) + ('  ' + a.at).padEnd(22) + pad((b.sum / b.n).toFixed(2), 8) + pad((a.sum / a.n).toFixed(2), 8) + pad(b.over8, 8) + pad(a.over8, 8)); }
if (mode === 'livecut') {
  const lead = (X) => { const m = {}; for (const r of X.runs) for (const [k, p] of Object.entries(r.livecut.perSystem)) (m[k] || (m[k] = [])).push(p.leadMax); return m; };
  const lb = lead(B), la = lead(A);
  console.log('\nworst lead-in frame per system (what look-ahead / prefetch costs while the previous shot plays), median over runs: ' + ['terrain', 'vegetation', 'people', 'weapons', 'ships'].map((k) => `${k} ${med(lb[k] || [0]).toFixed(1)} -> ${med(la[k] || [0]).toFixed(1)}`).join(', '));
}
