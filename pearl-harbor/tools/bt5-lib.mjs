// bt5: shared node helpers for the fifth-round battle tools (build the whole plan as plan-check does).
import * as THREE from 'three';
import { createNodeApp } from './node-env.mjs';
import { buildPlan } from '../src/systems/battle/index.js';
import { fmtClock, T } from '../src/core/timeutil.js';
export { THREE, T };
export const clock = (t) => fmtClock(t, true);
export async function build() {
  const app = await createNodeApp();
  const m = await import('./w2-pre.mjs'); await m.default(app);
  const { plan, kit } = await buildPlan(app, {});
  return { app, plan, kit };
}
