// fw6: the anti-torpedo net line through YNg-17 on the real (1941) height field, renderer-free
import { createNodeApp } from './node-env.mjs';
import { netLine } from '../src/systems/installations/net.js';
const app = await createNodeApp();
const ships = await app.loadJSON('data/ships.json');
const g = (ships.ships || ships).find((s) => s.id === 'yng_17');
const P = { x: g.x, z: g.z };
const L = netLine(app.height, P);
console.log('gate vessel', P, 'line', L, 'span m', L ? L.b - L.a : null);
