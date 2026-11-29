#!/usr/bin/env node
// bt3: plan-check's warnings counted by code (plan-check prints only the first 80).  node --import ./tools/node-three.mjs tools/bt3-warncodes.mjs
import { buildNodePlan } from './bt2-lib.mjs';
import { validatePlan } from '../src/systems/battle/validate.js';
const { plan, app } = await buildNodePlan();
const r = validatePlan(plan, app, {});
const by = {};
for (const p of r.problems) { const k = `${p.severity} ${p.code}`; by[k] = (by[k] || 0) + 1; }
for (const p of r.problems.filter((q) => (process.argv[2] || '').split(',').includes(q.code))) console.log('  ', p.code, p.id, p.msg);
console.log(Object.entries(by).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${String(n).padStart(4)}  ${k}`).join('\n'));
