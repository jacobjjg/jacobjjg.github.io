#!/usr/bin/env node
// sa3: boot the app once and report who logs registry duplicates (stack of each '[registry] duplicate id' warning), plus an eval.
//   node tools/sa3-probe.mjs [--query "manual=1&q=low"] [--eval "return ..."]   (the eval body is async: await is allowed; app is in scope)
import { args, serve, launch, openPage } from './pf-lib.mjs';
const o = args();
const server = await serve();
const browser = await launch();
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 } });
  const logs = [];
  page.on('console', (m) => { const t = m.text(); if (/duplicate id|\[sa3\]/.test(t)) logs.push(t); });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => { const w = console.warn.bind(console); console.warn = (...a) => { if (String(a[0]).includes('duplicate id')) w('[sa3] ' + a[0] + '\n' + new Error().stack.split('\n').slice(2, 7).join('\n')); else w(...a); }; });
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${o.query || 'manual=1&q=low&script=demo'}`, { waitUntil: 'load', timeout: 600000 });
  await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: 600000 });
  if (o.eval) console.log('eval:', JSON.stringify(await page.evaluate(`(async () => { const app = window.__ph.app; ${o.eval} })()`)));
  console.log(logs.join('\n') || 'no duplicate-id warnings'); console.log('page errors: ' + errors.length + (errors.length ? '\n' + errors.join('\n') : ''));
} finally { await browser.close(); server.close(); }
