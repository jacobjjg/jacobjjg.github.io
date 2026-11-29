// Shared set-up of the battle kinematics tools (bt2-*.mjs): the whole plan built in node exactly as plan-check does
// (terrain rasters, the fleet, the installations' places), with the CPU time of the build.
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { T, fmtClock } from '../src/core/timeutil.js';

export const args = process.argv.slice(2);
export const flag = (k) => args.includes(`--${k}`);
export const val = (k, d = null) => { const i = args.indexOf(`--${k}`); return i >= 0 && i + 1 < args.length ? args[i + 1] : d; };
/** hh:mm:ss.ss */
export const clock = (t) => `${fmtClock(t)}:${(((t % 60) + 60) % 60).toFixed(2).padStart(5, '0')}`;
export { T, fmtClock };

export async function buildNodePlan(o = {}) {
  const app = await createNodeApp({ requireTerrain: true });
  const pre = await import('./w2-pre.mjs');
  await pre.default(app);
  const c0 = process.cpuUsage(), w0 = performance.now();
  const { plan, kit } = await buildPlan(app, { mode: o.mode });
  const c1 = process.cpuUsage(c0);
  return { app, plan, kit, cpuMs: (c1.user + c1.system) / 1000, wallMs: performance.now() - w0 };
}
