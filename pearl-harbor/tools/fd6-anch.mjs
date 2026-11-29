import { createFilmApp } from '/home/user/jacobjjg.github.io/pearl-harbor/tools/film-env.mjs';
const app = await createFilmApp();
for (const id of process.argv.slice(2)) { const e = app.registry.get(id); const a = e.anchors || {}; console.log(id, 'bridge', JSON.stringify(a.bridge), 'bow', JSON.stringify(a.bow), 'stern', JSON.stringify(a.stern), 'funnels', JSON.stringify(a.funnels), 'masts', JSON.stringify(a.masts), 'decks', JSON.stringify((a.decks||[]).slice(0,3)), 'freeboard', e.freeboard, Object.keys(a)); }
