// fb5: list the installation objects nearest the radar data's Information Center point.  node --import ./tools/node-three.mjs tools/fb5-shafter.mjs
import fs from 'node:fs';
import * as geo from '../src/core/geo.js';
const d = JSON.parse(fs.readFileSync('data/installations.json', 'utf8')), r = JSON.parse(fs.readFileSync('data/radar.json', 'utf8'));
const p = geo.toWorld(r.infoCenter.lat, r.infoCenter.lon); console.log('info_center', p.x.toFixed(0), p.z.toFixed(0));
const all = [];
const walk = (o, site) => { if (!o || typeof o !== 'object') return; if (Array.isArray(o)) { o.forEach((v) => walk(v, site)); return; }
  const x = o.x ?? (Array.isArray(o.pos) ? o.pos[0] : null), z = o.z ?? (Array.isArray(o.pos) ? o.pos[2] : null);
  if (typeof x === 'number' && typeof z === 'number' && (o.style || o.kind || o.type)) all.push([Math.hypot(x - p.x, z - p.z), site, o.id || o.name || '', o.style || o.kind || o.type, x, z, o.L || o.l || o.len || '', o.W || o.w || '', o.headingDeg ?? o.heading ?? '']);
  for (const k in o) if (typeof o[k] === 'object') walk(o[k], o.id && /^[a-z_0-9]+$/.test(o.id) && o.buildings ? o.id : site); };
walk(d, '');
all.sort((a, b) => a[0] - b[0]); for (const a of all.slice(0, 10)) console.log(a.map((v) => (typeof v === 'number' ? v.toFixed(0) : v)).join(' '));
