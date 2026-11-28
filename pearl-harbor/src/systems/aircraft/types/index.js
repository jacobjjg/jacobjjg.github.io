// Registry of aircraft types: metadata, lazily built geometry per level of detail.
import { Kit } from '../planekit.js';
import * as a6m from './a6m.js';
import * as b5n from './b5n.js';
import * as d3a from './d3a.js';
import * as e13a from './e13a.js';
import * as p40 from './p40.js';
import * as p36 from './p36.js';
import * as sbd from './sbd.js';
import * as f4f from './f4f.js';
import * as sb2u from './sb2u.js';
import * as cub from './cub.js';
import * as b17d from './b17d.js';
import * as b17e from './b17e.js';
import * as b18 from './b18.js';
import * as a20 from './a20.js';
import * as pby from './pby.js';
import * as os2u from './os2u.js';
import * as soc from './soc.js';
import * as j2f from './j2f.js';

const MODULES = [a6m, b5n, d3a, e13a, p40, p36, b17d, b17e, b18, a20, pby, sbd, f4f, sb2u, os2u, soc, j2f, cub];

export const TYPE_MODULES = Object.fromEntries(MODULES.map((m) => [m.meta.id, m]));
export const ALIASES = { zero: 'a6m', kate: 'b5n', val: 'd3a', jake: 'e13a', b17: 'b17d', b17c: 'b17d', catalina: 'pby', dauntless: 'sbd', wildcat: 'f4f', vindicator: 'sb2u', kingfisher: 'os2u', seagull: 'soc', duck: 'j2f', civil: 'cub', trainer: 'cub', j3: 'cub', p40b: 'p40', p40c: 'p40', p36a: 'p36', b18a: 'b18', a20a: 'a20', pby5: 'pby', sbd2: 'sbd', sbd3: 'sbd', f4f3: 'f4f' };
export const resolveType = (t) => (TYPE_MODULES[t] ? t : ALIASES[t] || null);

const cache = new Map();
/** Build (and cache) one level of detail of a type: 0 far, 1 mid, 2 hero.  Returns Kit.finish() output. */
export function buildType(type, detail) {
  const key = type + ':' + detail;
  let b = cache.get(key);
  if (!b) {
    const k = new Kit(detail);
    TYPE_MODULES[type].build(k);
    b = k.finish();
    cache.set(key, b);
  }
  return b;
}
