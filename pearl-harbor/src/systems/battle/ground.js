// American side on the ground and at sea (builder module of the battle system; runs FIRST: see ORDER).
//
//   plan.parked                     every aircraft on Oahu that did not fly, individually (ground_parked.js)
//   plan.claimParked(near, radius, t, kind, o)   wave builders: "my bombs / guns hit the aircraft standing here at t"
//   plan.ground = { counts, hangared, reserved, sea, aa, honolulu, reconcile(), footprint(), fouls() }
//   plan.aa        Army / Navy / Marine guns ashore (ground_defence.js);  Impacts + Fires of the shells that fell on Honolulu
//   plan.ordnance  Ward's, Helm's, Curtiss's, Medusa's and Monaghan's rounds and depth charges at the midget submarines
//
// The fates of parked aircraft are finalised when the plan is frozen (plan.freeze is wrapped on this plan instance):
// whatever the wave builders claimed - through plan.claimParked or by writing parked[i].fate themselves - is merged
// with the researched totals per base and type, and the Fires of the burning aircraft are added then.
// Renderer-free (ARCHITECTURE section 11): three for maths, core helpers, JSON data.
import { T } from '../../core/timeutil.js';
import { buildParked } from './ground_parked.js';
import { buildDefence, buildHonolulu, buildSea } from './ground_defence.js';

/** Position of this builder in the build order (ground, fleetops, wave1, wave2, usair): it must run before the wave builders. */
export const ORDER = 0;

export async function build(app, plan, kit) {
  const D = await app.loadJSON('data/ground.json');
  let ins = null;
  try { ins = await app.loadJSON('data/installations.json'); } catch (e) { plan.problems.push({ severity: 'warning', code: 'ground', id: 'installations', t: null, msg: 'data/installations.json missing: parked aircraft need its parking rows' }); }
  const G = plan.ground = { data: D, counts: [], hangared: [], unplaced: [], reserved: {}, sea: {}, aa: [], honolulu: [], notes: [], reconciled: false };
  const step = (name, fn) => {
    try { fn(); } catch (e) {
      plan.problems.push({ severity: 'error', code: 'ground', id: name, t: null, msg: `ground.${name} failed: ${e && e.stack ? e.stack.split('\n').slice(0, 3).join(' | ') : e}` });
      if (plan.strict) throw e;
    }
  };
  step('parked', () => buildParked(app, plan, kit, D, ins, G));
  step('aa', () => buildDefence(app, plan, kit, D, G));
  step('honolulu', () => buildHonolulu(app, plan, kit, D, G));
  step('sea', () => buildSea(app, plan, kit, D, G));

  // finalise when the plan is frozen, whichever builders ran after this one
  const freeze = plan.freeze.bind(plan);
  plan.freeze = function () {
    if (!plan.frozen && G.reconcile) { try { G.reconcile(); } catch (e) { plan.problems.push({ severity: 'error', code: 'ground', id: 'reconcile', t: null, msg: `ground.reconcile failed: ${e && e.message}` }); } }
    return freeze();
  };
  G.T = T;
  return G;
}
