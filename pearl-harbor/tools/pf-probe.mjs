#!/usr/bin/env node
// Quick probe: open the app once (optionally with overridden files), print console errors and __ph.info() after ready.
//   node tools/pf-probe.mjs [--query "manual=1&dev=1&q=low"] [--override src/main.js=/x.js] [--timeout 180] [--eval "js returning JSON"]
import { args, serve, launch } from './pf-lib.mjs';
const o = args();
const overrides = {};
for (const kv of String(o.override || '').split(',').filter(Boolean)) { const i = kv.indexOf('='); overrides[kv.slice(0, i)] = kv.slice(i + 1); }
const server = await serve(overrides);
const url = `http://127.0.0.1:${server.address().port}/index.html?${o.query || 'manual=1&dev=1&q=low'}`;
const browser = await launch();
const logs = [];
try {
  const page = await browser.newPage({ viewport: { width: +(o.w || 960), height: +(o.h || 540) } });
  page.on('console', (m) => logs.push(`[${m.type()}] ${m.text()}`.slice(0, 400)));
  page.on('pageerror', (e) => logs.push('[pageerror] ' + (e.stack || e.message).slice(0, 600)));
  const T = +(o.timeout || 180) * 1000, t0 = Date.now();
  await page.goto(url, { waitUntil: 'load', timeout: T });
  await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: T });
  const info = await page.evaluate(async () => { await window.__ph.ready; const i = window.__ph.info ? window.__ph.info() : {}; return { systems: (i.systems || []).map((s) => `${s.id}${s.failed ? '!' : ''}:${s.initMs}`).join(' '), errors: i.errors, boot: i.boot, gov: i.governor }; });
  console.log('ready after', Date.now() - t0, 'ms'); console.log(JSON.stringify(info, null, 1).slice(0, 4000));
  if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(`(async () => { ${o.eval} })()`), null, 1).slice(0, 6000));
} catch (e) { console.log('FATAL', e.message.slice(0, 500)); }
console.log(logs.filter((l) => !/^\[(log|info|debug)\]/.test(l)).slice(0, 30).join('\n'));
await browser.close(); server.close();
