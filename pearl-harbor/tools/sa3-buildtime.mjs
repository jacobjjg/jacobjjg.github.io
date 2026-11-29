// sa3: where a hero ship build spends its time (node, no WebGL):  node --import ./tools/node-three.mjs tools/sa3-buildtime.mjs [classId ...]
import { Builder, makeHull, COMPONENTS, ATLAS, resolvePalette, lin } from '../src/systems/ships/kit.js';
import { usBattleshipSpec } from '../src/systems/ships/classes/us_battleships.js';
import { ijnSpec } from '../src/systems/ships/classes/ijn.js';
import { usCombatantSpec } from '../src/systems/ships/classes/us_combatants.js';
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['arizona', 'california', 'akagi', 'helena'];
const spec = (id) => { for (const f of [usBattleshipSpec, ijnSpec, usCombatantSpec]) { try { const s = f(id); if (s) return s; } catch (e) { /* next */ } } return null; };
for (const id of ids) {
  const sp = spec(id); if (!sp) { console.log(id, 'no spec'); continue; }
  for (const rep of [0, 1]) {
    const pal = resolvePalette(sp.palette || 'us_ms1', sp.paint); pal.upperFrom = pal.upperFrom ?? 30; for (const k in pal) if (typeof pal[k] === 'number' && k !== 'upperFrom' && k !== 'lights') pal[k] = lin(pal[k]);
    const t0 = performance.now(); const hull = makeHull(sp.hull); const b = new Builder(0); b.atlas = ATLAS;
    const frags = new Map(); const ctx = { b, lod: 0, spec: sp, hull, pal, anchors: { funnels: [], turrets: [], aa: [], decks: [], boats: [], catapults: [], mooring: [], masts: [], flags: [], searchlights: [], cranes: [] }, collect: false, paint: (y) => (y >= pal.upperFrom ? pal.upper : pal.hull), anchor() {}, obstacle() {}, deck() {}, frag: (k, fn) => { let f = frags.get(k); if (!f) { f = b.capture(fn); frags.set(k, f); } return f; }, deckY: (z) => hull.deckY(z), pos: (at) => [at[0], at[1] == null ? hull.deckY(at[2]) : at[1], at[2]] };
    hull.build(b, pal); if (sp.hull.portholes) hull.portholes(b, pal, sp.hull.portholes);
    const t1 = performance.now(); const per = [];
    for (const item of sp.parts) { if (!item || (item.lod != null && item.lod < 0)) continue; const fn = typeof item.kind === 'function' ? item.kind : COMPONENTS[item.kind]; const a = performance.now(); if (item.part) b.part(item.part, () => fn(ctx, item), null); else fn(ctx, item); per.push([typeof item.kind === 'string' ? item.kind : 'fn', performance.now() - a]); }
    const t2 = performance.now(); const g = b.geometries(); const t3 = performance.now();
    per.sort((x, y) => y[1] - x[1]);
    if (rep) console.log(`${id}: hull ${(t1 - t0).toFixed(1)} ms, ${per.length} parts ${(t2 - t1).toFixed(1)} ms (worst ${per.slice(0, 4).map((p) => p[0] + ' ' + p[1].toFixed(1)).join(', ')}), merge ${(t3 - t2).toFixed(1)} ms, total ${(t3 - t0).toFixed(1)} ms; buckets ${Object.keys(g).join(',')}`);
  }
}
