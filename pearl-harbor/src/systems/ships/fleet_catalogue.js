// Ships system - tolerant loader for the class catalogues (classes/*.js, written by other agents).
//
//   const cat = await loadCatalogue(app, moduleNames);     // Map-like: cat.get(id) -> kit spec | null, cat.modules, cat.problems
//   resolveSpec(cat, rec) -> { spec, source: 'catalogue' | 'generic' | 'bare', note }
//
// A catalogue module is recognised by its exports, whatever its name:
//   - `spec(id)` + `ids` (+ `classes`, `SHIPS`: id -> { classId, options }) - the convention of ijn.js / us_combatants.js, or
//   - a function whose name ends in "Spec" (usBattleshipSpec(id)) together with exported arrays of id strings (US_BATTLESHIPS), or
//   - an object export named SPECS / CLASSES mapping id -> spec | (() => spec).
// Lookup order for a ship: its own id, then its classId.  A module that fails to load or a spec that throws is
// logged and skipped; the ship then gets the generic stand-in from fleet_generic.js (or, at worst, a bare hull).
import { genericSpec, bareSpec } from './fleet_generic.js';

const isNode = typeof window === 'undefined';

async function listModules(names) {
  const base = new URL('./classes/', import.meta.url);
  if (isNode) {
    const fs = await import('node:fs'), { fileURLToPath } = await import('node:url');
    return fs.readdirSync(fileURLToPath(base)).filter((f) => f.endsWith('.js')).map((f) => new URL(f, base).href);
  }
  // the browser cannot list a directory: data/ships.json -> classModules names the modules (written by tools/shp-build.mjs)
  return (names || []).map((n) => new URL(`${n}.js`, base).href).sort();
}

export async function loadCatalogue(app, names) {
  const entries = new Map(), meta = new Map(), modules = [], problems = [];
  for (const url of await listModules(names)) {
    try {
      const m = await import(url), fns = [], ids = [];
      if (typeof m.spec === 'function' && Array.isArray(m.ids)) { // the catalogue convention: export { ids, spec, classes, SHIPS }
        for (const id of [...m.ids, ...(Array.isArray(m.classes) ? m.classes : [])]) if (!entries.has(id)) entries.set(id, () => m.spec(id));
        if (m.SHIPS) for (const id in m.SHIPS) meta.set(id, m.SHIPS[id]);
        modules.push(url.split('/').pop()); continue;
      }
      for (const k in m) {
        const v = m[k];
        if (typeof v === 'function' && /Spec$/.test(k)) fns.push(v);
        else if (Array.isArray(v) && v.length && v.every((x) => typeof x === 'string')) ids.push(...v);
        else if (v && typeof v === 'object' && /^(SPECS|CLASSES)$/.test(k)) for (const id in v) entries.set(id, typeof v[id] === 'function' ? v[id] : () => v[id]);
      }
      for (const id of ids) for (const fn of fns) if (!entries.has(id)) entries.set(id, () => fn(id));
      modules.push(url.split('/').pop());
    } catch (e) { problems.push(`${url.split('/').pop()}: ${e.message}`); }
  }
  return {
    modules, problems, ids: () => [...entries.keys()], meta: (id) => meta.get(id) || null,
    get(id) { const f = entries.get(id); if (!f) return null; try { return f() || null; } catch (e) { problems.push(`${id}: ${e.message}`); entries.delete(id); return null; } },
  };
}

/** the kit spec for a ship record: catalogue first, then the generic template, then a bare hull. */
export function resolveSpec(cat, rec) {
  const c = cat && (cat.get(rec.id) || cat.get(rec.classId));
  if (c) return { spec: c, source: 'catalogue' };
  try { return { spec: genericSpec(rec), source: 'generic' }; } catch (e) { return { spec: bareSpec(rec), source: 'bare', note: e.message }; }
}
