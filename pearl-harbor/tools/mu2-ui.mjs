#!/usr/bin/env node
// Interface tests in a real (headless) browser, second round.  Three modes:
//
//   node tools/mu2-ui.mjs film  --w 960 --h 540 [--out DIR] [--sys a,b] [--shots 20,50,1415]   film furniture: measured, not eyeballed
//   node tools/mu2-ui.mjs prod  --w 1280 --h 720 [--out DIR] [--touch] [--sys a,b]             the production boot path, keyboard / pointer / touch
//   node tools/mu2-ui.mjs seek  --w 1280 --h 720 [--out DIR] [--t 08:06:10]                     the stateless rule for labels, chart, ticker
//
// film:  steps the film (manual frames) through every title card, a sample of captioned / narrated shots and the end, paused
//        (transport bar up) and playing (bar hidden), and measures the boxes of the subtitle band, the lower third, the title
//        card, the clock and the transport bar: nothing may overlap, everything stays inside the picture and the safe margins.
//        Then sets every narration chunk of the film into the subtitle element and counts its lines (never more than two).
// prod:  no dev / manual parameters, the real animation loop: loader -> title screen (keys, focus, running time) -> film
//        (space, arrows, chapter keys 1-9 0 - =, N / P, chapter menu, scrubber click) -> the script's closing cards ->
//        end card only after them -> "Watch again" -> "Explore the morning"; the 'begin' event inside the gesture; no dev banner.
// seek:  explore mode, real loop: the same sim time and camera reached twice (after other times and views in between) must
//        give identical labels (ids, text, slots), chart pixels, ticker and clock.  Also in manual (capture) frames.
// Exit code 1 when an assertion fails.  Software GL is slow: the default system set leaves the heavy renderers out.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.bin': 'application/octet-stream', '.md': 'text/markdown' };
const argv = process.argv.slice(2), mode = argv[0] && !argv[0].startsWith('--') ? argv[0] : 'film', o = {};
for (let i = 0; i < argv.length; i++) if (argv[i].startsWith('--')) o[argv[i].slice(2)] = i + 1 < argv.length && !argv[i + 1].startsWith('--') ? argv[++i] : true;
const W = +(o.w || 960), H = +(o.h || 540), OUT = o.out ? path.resolve(o.out) : null;
if (OUT) fs.mkdirSync(OUT, { recursive: true });
const LIGHT = 'director,controls,hud,post,ships,battle,installations,people,radar,map';     // every entity, none of the heavy renderers
const TIMEOUT = +(o.timeout || 900) * 1000;

const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (p.endsWith('/')) p += 'index.html';
  const file = path.join(ROOT, p);
  if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  if (req.method === 'HEAD') { res.end(); return; }
  fs.createReadStream(file).pipe(res);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const { chromium } = require('playwright');
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', '--mute-audio', '--autoplay-policy=user-gesture-required'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1, hasTouch: !!o.touch, isMobile: !!o.touch });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push('[pageerror] ' + (e.stack || e.message)));
page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text()); });
const report = { mode, viewport: `${W}x${H}`, checks: 0, fails: [], notes: {} };
const ok = (cond, msg) => { report.checks++; if (!cond) report.fails.push(msg); return !!cond; };
const shot = async (name) => { if (!OUT) return null; const f = path.join(OUT, name); await page.screenshot({ path: f, timeout: TIMEOUT }); return f; };
const open = async (query) => {
  const q = new URLSearchParams(query);
  if (!q.has('q')) q.set('q', 'low');
  q.set('pr', '1');
  report.url = `/index.html?${q}`;
  await page.goto(`http://127.0.0.1:${server.address().port}/index.html?${q}`, { waitUntil: 'domcontentloaded', timeout: TIMEOUT });
};
const sleep = (ms) => page.waitForTimeout(ms);

// ---- helpers evaluated in the page ---------------------------------------------------------------------------------------
const MEASURE = () => {
  const vis = (n) => { if (!n) return null; const cs = getComputedStyle(n); if (cs.visibility === 'hidden' || cs.display === 'none' || +cs.opacity < 0.5) return null; const r = n.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null; };
  const q = (s) => document.querySelector(s);
  const app = window.__ph.app, hud = app.getSystem('hud'), d = app.getSystem('director'), st = d.state;
  const subsText = q('.ph-subs.ph-on .ph-subs-text'), subs = subsText ? vis(subsText) : null;
  const lines = subsText ? new Set([...subsText.getClientRects()].map((r) => Math.round(r.top))).size : 0;
  const inner = q('.ph-title.ph-on .ph-title-inner');
  const bar = q('.ph-transport.ph-on'), scrub = bar ? vis(bar.querySelector('.ph-scrub')) : null, rows = bar ? [...bar.querySelectorAll('.ph-bar-row')].map((r) => r.getBoundingClientRect()) : [];
  const btns = bar ? [...bar.querySelectorAll('.ph-btn, .ph-chapter')].filter((b) => b.offsetWidth > 0).map((b) => b.getBoundingClientRect()) : [];
  return {
    doc: +app.time.doc.toFixed(2), shot: st.shot, playing: app.time.playing, lbx: hud._lbx || 0, em: parseFloat(getComputedStyle(q('.ph-ui')).fontSize),
    narration: !!(st.narration && st.narration.text), title: st.title ? String(st.title.text) : null, caption: !!st.caption, ended: !!st.ended,
    subs, subsLines: lines, subsFont: subsText ? parseFloat(getComputedStyle(subsText).fontSize) : 0,
    lower: vis(q('.ph-lower.ph-on .ph-lower-text')), card: inner ? vis(inner) : null, cardDense: !!q('.ph-title.ph-title-dense.ph-on'),
    clock: vis(q('.ph-clock.ph-on')), bar: bar ? vis(bar) : null, scrub,
    barRows: btns.map((r) => (r.top + r.bottom) / 2).sort((a, b) => a - b).reduce((n, c, i, a) => n + (i > 0 && c - a[i - 1] > 12 ? 1 : 0), btns.length ? 1 : 0), barRight: btns.reduce((m, r) => Math.max(m, r.right), 0), barLeft: btns.reduce((m, r) => Math.min(m, r.left), 1e9),
    labels: [...document.querySelectorAll('.ph-label')].filter((n) => +n.style.opacity > 0.5).map((n) => { const r = n.querySelector('.ph-label-text').getBoundingClientRect(); return { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom, name: n.querySelector('.ph-label-name').textContent }; }),
    endCard: vis(q('.ph-end.ph-on .ph-end-inner')), devBanner: !!(q('#director-dev') && getComputedStyle(q('#director-dev')).display !== 'none'),
  };
};
const hit = (a, b, pad = 0) => a && b && a.x0 < b.x1 - pad && a.x1 > b.x0 + pad && a.y0 < b.y1 - pad && a.y1 > b.y0 + pad;

// ==========================================================================================================================
async function film() {
  await open({ manual: '1', dev: '1', sys: o.sys || LIGHT, doc: '0' });
  await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: TIMEOUT });
  await page.evaluate(() => window.__ph.ready);
  await page.evaluate(() => { document.documentElement.classList.remove('ph-dev'); });
  const plan = await page.evaluate(() => {
    const d = window.__ph.app.getSystem('director'), out = [];
    for (const s of d.shots) {
      for (const u of [0.25, 0.6]) {
        const t = s.start + u * s.dur, ev = d.evaluate(t), st = ev.state;
        const key = `${st.title ? 'T' : ''}${st.caption ? 'C' : ''}${st.narration ? 'N' : ''}${(st.labels || []).length ? 'L' : ''}${st.look === 'newsreel' ? 'R' : ''}`;
        out.push({ t: +t.toFixed(2), id: s.id, key, title: !!st.title });
      }
    }
    return { duration: d.duration, shots: d.shots.length, chapters: d.chapters.length, instants: out, narration: d.narration.map((n) => ({ id: n.id, text: n.text })) };
  });
  // every card instant, plus the first instants of each other combination (captions, narration, labels, newsreel)
  const seen = new Map(), times = [];
  for (const i of plan.instants) { const n = seen.get(i.key) || 0; if (i.title || n < 3) { times.push(i); seen.set(i.key, n + 1); } }
  const only = o.shots ? String(o.shots).split(',').map(Number) : null;
  const list = only ? only.map((t) => ({ t, id: `t${t}`, key: '?' })) : times;
  report.notes.instants = list.length; report.notes.combos = [...seen.keys()].join(' ');
  const margin = Math.max(6, Math.min(W, H) * 0.012);
  let n = 0;
  for (const it of list) {
    for (const playing of [false, true]) {
      const m = await page.evaluate(async ({ t, playing, fn }) => {
        const ph = window.__ph, app = ph.app, hud = app.getSystem('hud');
        app.seekDoc(t);
        if (playing) { app.play(); hud.idle(); } else app.pause();
        ph.frames(2, 0);
        return (0, eval)(`(${fn})`)();
      }, { t: it.t, playing, fn: MEASURE.toString() });
      const tag = `${it.id} @${it.t}s ${playing ? 'playing' : 'paused'} [${it.key}]`;
      const pic = { x0: 0, y0: m.lbx, x1: W, y1: H - m.lbx };
      ok(!m.devBanner, `${tag}: dev banner visible`);
      ok(!!m.bar === !playing, `${tag}: transport bar ${playing ? 'should be hidden while playing' : 'should be up while paused'}`);
      if (m.bar) { ok(m.barRows === 1 || W < 560, `${tag}: transport buttons wrap into ${m.barRows} rows`); ok(m.barRight <= W - 4 && m.barLeft >= 4, `${tag}: transport buttons leave the screen (${m.barLeft.toFixed(0)} .. ${m.barRight.toFixed(0)})`); }
      if (m.subs) {
        ok(m.subsLines <= 2, `${tag}: subtitle has ${m.subsLines} lines`);
        ok(m.subsFont >= 13, `${tag}: subtitle font ${m.subsFont}px`);
        ok(m.subs.x0 >= margin && m.subs.x1 <= W - margin, `${tag}: subtitle outside the side margins`);
        ok(m.subs.y1 <= H - m.lbx + 1 && m.subs.y0 >= m.lbx, `${tag}: subtitle outside the picture (${m.subs.y0.toFixed(0)}..${m.subs.y1.toFixed(0)}, bars ${m.lbx})`);
        if (m.scrub) ok(m.subs.y1 <= m.scrub.y0 + 2, `${tag}: subtitle (${m.subs.y1.toFixed(0)}) overlaps the transport scrubber (${m.scrub.y0.toFixed(0)})`);
        if (m.lower) ok(!hit(m.subs, m.lower), `${tag}: subtitle covers the lower third`);
        if (m.card) ok(!hit(m.subs, m.card, 1), `${tag}: subtitle runs into the card text (card ${m.card.y0.toFixed(0)}..${m.card.y1.toFixed(0)}, subs ${m.subs.y0.toFixed(0)}..${m.subs.y1.toFixed(0)})`);
        if (m.clock) ok(!hit(m.subs, m.clock), `${tag}: subtitle covers the clock`);
        for (const l of m.labels) ok(!hit(m.subs, l, 2), `${tag}: label "${l.name}" sits on the subtitle`);
      } else if (m.narration && !m.card) ok(false, `${tag}: narration without a subtitle`);
      if (m.lower) {
        ok(m.lower.x0 >= margin && m.lower.x1 <= W - margin && m.lower.y0 >= m.lbx && m.lower.y1 <= H - m.lbx, `${tag}: lower third outside the picture / margins`);
        if (m.scrub) ok(m.lower.y1 <= m.scrub.y0, `${tag}: lower third under the transport bar`);
        if (m.clock) ok(!hit(m.lower, m.clock), `${tag}: lower third covers the clock`);
        for (const l of m.labels) ok(!hit(m.lower, l, 2), `${tag}: label "${l.name}" sits on the lower third`);
      }
      if (m.card) {
        ok(m.card.y0 >= m.lbx - 1 && m.card.x0 >= margin && m.card.x1 <= W - margin, `${tag}: card outside the picture (${m.card.y0.toFixed(0)} < ${m.lbx}) or margins`);
        ok(m.card.y1 <= (m.scrub ? m.scrub.y0 : H - m.lbx) + 1, `${tag}: card text (${m.card.y1.toFixed(0)}) runs under the ${m.scrub ? 'transport bar' : 'letterbox'} (${(m.scrub ? m.scrub.y0 : H - m.lbx).toFixed(0)})`);
        ok(!m.lower && !m.clock, `${tag}: lower third or clock shown over a title card`);
        ok(m.labels.length === 0, `${tag}: labels over a title card`);
      }
      if (m.clock) ok(m.clock.y0 >= m.lbx && m.clock.x0 >= margin, `${tag}: clock outside the picture`);
      if (OUT && (o.all || (it.title && !playing) || n % 9 === 0)) await shot(`film_${W}x${H}_${String(Math.round(it.t)).padStart(4, '0')}_${it.id}_${playing ? 'play' : 'pause'}.png`);
      n++;
    }
  }
  // the end: the HUD end card only once the last scripted card has run out
  const end = await page.evaluate(async ({ fn }) => {
    const ph = window.__ph, app = ph.app, d = app.getSystem('director');
    const out = [];
    for (const t of [d.duration - 3, d.duration - 0.2, d.duration + 0.5]) { app.seekDoc(t); app.pause(); ph.frames(2, 0); const m = (0, eval)(`(${fn})`)(); out.push({ t, ended: m.ended, endCard: m.endCard, title: m.title, bar: m.bar, scrub: m.scrub, text: document.querySelector('.ph-end').textContent }); }
    return out;
  }, { fn: MEASURE.toString() });
  ok(!end[0].endCard && !end[1].endCard && end[0].title, `end card must not show during the script's closing cards (${JSON.stringify(end.map((e) => [e.t, !!e.endCard, e.title]))})`);
  ok(!!end[2].endCard && end[2].ended, 'end card shows once the film has ended');
  if (end[2].endCard) {
    ok(end[2].endCard.y0 >= 4 && (!end[2].scrub || end[2].endCard.y1 <= end[2].scrub.y0), `end card (${end[2].endCard.y0.toFixed(0)}..${end[2].endCard.y1.toFixed(0)}) collides with the transport bar or the top`);
    ok(/Watch again/.test(end[2].text) && /Explore the morning/.test(end[2].text), 'end card offers "Watch again" and "Explore the morning"');
    ok(!/2,403|1,178|\b29\b|Americans were killed|interpolated between documented/.test(end[2].text), `end card repeats the script's closing words or figures: ${end[2].text.slice(0, 200)}`);
  }
  await shot(`film_${W}x${H}_end_card.png`);
  // every narration chunk at this viewport: never more than two lines
  const sub = await page.evaluate(async ({ lines }) => {
    const { chunkNarration, subtitleBudget } = await import('./src/systems/ui/layout.js');
    const b = subtitleBudget(window.innerWidth, window.innerHeight);
    const node = document.querySelector('.ph-subs'), text = node.querySelector('.ph-subs-text');
    node.classList.add('ph-on');
    let chunks = 0, max = 0, worst = '', widest = 0;
    for (const l of lines) for (const c of chunkNarration(l.text, b.chars)) {
      text.textContent = c.text; chunks++;
      const n = new Set([...text.getClientRects()].map((r) => Math.round(r.top))).size;
      if (n > max) { max = n; worst = `${l.id}: ${c.text}`; }
      widest = Math.max(widest, text.getBoundingClientRect().width);
    }
    text._t = null; node.classList.remove('ph-on');
    return { chunks, max, worst, budget: b.chars, font: parseFloat(getComputedStyle(text).fontSize), widest };
  }, { lines: plan.narration });
  report.notes.subtitles = sub;
  ok(sub.max <= 2, `a narration chunk needs ${sub.max} lines at ${W}x${H}: ${sub.worst}`);
  ok(sub.font >= 13, `subtitle font ${sub.font}px is below 13 px`);
  ok(sub.widest <= W * 0.92, `widest subtitle ${sub.widest.toFixed(0)} px exceeds the safe width`);
}

// ==========================================================================================================================
async function prod() {
  await open(o.sys ? { sys: o.sys } : { nosys: 'clouds,vegetation,terrain,ocean,fx,weapons,aircraft,sky' });   // sys / nosys do not switch dev mode on by themselves? (main.js: sys does) - see below
  // main.js treats ?sys= as a developer URL (no title screen).  The production path therefore uses ?nosys= only.
  const seen = new Set();
  for (let i = 0; i < 600; i++) {
    const s = await page.evaluate(() => ({ stage: document.getElementById('loader-stage')?.textContent, done: document.getElementById('loader')?.classList.contains('done'), failed: document.getElementById('loader')?.classList.contains('failed') }));
    if (s.stage) seen.add(s.stage);
    if (i === 6) await shot(`prod_${W}x${H}_1_loading.png`);
    if (s.done || s.failed) { ok(!s.failed, 'loader reports a failure'); break; }
    await sleep(120);
  }
  report.notes.stages = [...seen];
  ok([...seen].every((s) => /^[A-Z]/.test(s) && !/_/.test(s)), `loader stages read as words: ${[...seen].join(', ')}`);
  await page.waitForSelector('.ph-opening.ph-on', { timeout: TIMEOUT });
  await page.evaluate(() => { const app = window.__ph.app; window.__ev = []; for (const n of ['begin', 'mode', 'play', 'pause', 'seek', 'ended']) app.events.on(n, (e) => window.__ev.push([n, e && typeof e === 'object' ? JSON.stringify(e).slice(0, 60) : e, +app.time.doc.toFixed(1)])); });
  await sleep(1500);
  const title = await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); return { dev: app.dev, devBanner: !!document.getElementById('director-dev') && getComputedStyle(document.getElementById('director-dev')).display !== 'none', devClass: document.documentElement.classList.contains('ph-dev'), duration: d.duration, chapters: d.chapters.length, buttons: [...document.querySelectorAll('.ph-opening .ph-cta')].map((b) => b.textContent), focus: document.activeElement ? document.activeElement.textContent : null, rotate: getComputedStyle(document.querySelector('.ph-rotate')).display, portrait: document.querySelector('.ph-ui').classList.contains('ph-portrait'), script: d.scriptName, about: !!document.querySelector('.ph-opening .ph-linkbtn') }; });
  report.notes.title = title;
  ok(!title.dev && !title.devBanner && !title.devClass, 'production URL: no dev mode, no dev banner');
  ok(title.script === 'script.js' && Math.abs(title.duration - 1439.9) < 2 && title.chapters === 12, `the real film is loaded (${title.script}, ${title.duration}s, ${title.chapters} chapters)`);
  ok(/Watch the documentary/.test(title.buttons[0]) && /24 minutes/.test(title.buttons[0]) && /Explore the morning/.test(title.buttons[1]), `title buttons: ${title.buttons.join(' | ')}`);
  ok(/Watch the documentary/.test(title.focus || ''), `"Watch the documentary" has the keyboard focus (${title.focus})`);
  ok((title.rotate !== 'none') === (W < 560 && H > W * 1.2) && title.portrait === (W < 560 && H > W * 1.2), `rotate hint ${title.rotate} at ${W}x${H}`);
  await shot(`prod_${W}x${H}_2_title.png`);
  // the about sheet from the title screen
  if (o.touch) await page.tap('.ph-opening .ph-linkbtn'); else await page.keyboard.press('i');
  await sleep(700);
  const about = await page.evaluate(() => ({ on: document.querySelector('.ph-about').classList.contains('ph-on'), text: document.querySelector('.ph-about').textContent, figs: [...document.querySelectorAll('.ph-about .ph-end-fig')].map((f) => f.textContent) }));
  ok(about.on && /interpolated between documented events/.test(about.text) && /Documented/.test(about.text) && /Reconstructed/.test(about.text) && /Interpolated/.test(about.text), 'the record / reconstruction statement opens from the title screen');
  ok(about.figs.some((f) => /2,403/.test(f)) && about.figs.some((f) => /1,178/.test(f)) && about.figs.some((f) => /^29/.test(f)), `about figures agree with the film: ${about.figs.join(' | ')}`);
  await shot(`prod_${W}x${H}_3_about.png`);
  if (o.touch) await page.tap('.ph-about .ph-panel-close'); else await page.keyboard.press('Escape');
  await sleep(500);
  ok(await page.evaluate(() => !document.querySelector('.ph-about').classList.contains('ph-on') && document.querySelector('.ph-opening').classList.contains('ph-on')), 'about sheet closes back to the title screen');
  // begin: keyboard (Enter on the focused button) or touch
  if (o.touch) await page.tap('.ph-opening .ph-cta-primary');
  else { await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('Enter'); }
  await sleep(2500);
  let s = await page.evaluate(() => { const app = window.__ph.app, au = app.getSystem('audio'); return { ev: window.__ev.slice(0, 6), mode: app.time.mode, playing: app.time.playing, doc: app.time.doc, opening: document.querySelector('.ph-opening').classList.contains('ph-on'), audio: au && au.getState ? { started: au.getState().started, disabled: au.getState().disabled } : null, manifest: au && au.narration ? !!au.narration.manifest : null, subs: window.__ph.app.getSystem('hud').settings.get('subtitles') }; });
  report.notes.begin = s;
  ok(s.ev[0] && s.ev[0][0] === 'begin' && /doc/.test(s.ev[0][1]), `'begin' {mode:'doc'} is the first event (${JSON.stringify(s.ev.slice(0, 3))})`);
  ok(s.mode === 'doc' && s.playing && s.doc > 0 && !s.opening, `the film runs after the gesture, whatever the audio does (mode ${s.mode}, playing ${s.playing}, doc ${s.doc.toFixed(1)}, audio ${JSON.stringify(s.audio)}, recorded narration ${s.manifest})`);
  ok(s.subs === true, 'subtitles are on by default (the film reads without a voice)');
  // space toggles pause
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  if (o.touch) await page.evaluate(() => window.__ph.app.getSystem('hud').togglePlay()); else await page.keyboard.press('Space');
  await sleep(600);
  const paused = await page.evaluate(() => ({ playing: window.__ph.app.time.playing, bar: document.querySelector('.ph-transport').classList.contains('ph-on') }));
  ok(!paused.playing && paused.bar, `space pauses and brings the transport bar up (${JSON.stringify(paused)})`);
  await shot(`prod_${W}x${H}_4_paused.png`);
  if (!o.touch) {
    await page.keyboard.press('Space'); await sleep(400);
    ok(await page.evaluate(() => window.__ph.app.time.playing), 'space resumes');
    // chapter keys
    const keys = [['Digit3', 2], ['Digit0', 9], ['Minus', 10], ['Equal', 11], ['Digit1', 0]];
    for (const [code, idx] of keys) {
      await page.keyboard.press(code); await sleep(500);
      const r = await page.evaluate((i) => { const app = window.__ph.app, d = app.getSystem('director'); return { doc: app.time.doc, start: d.chapters[i].start, ch: d.state.chapter, id: d.chapters[i].id, shot: d.state.shot }; }, idx);
      ok(r.doc >= r.start && r.doc < r.start + 8 && r.ch === r.id, `key ${code} jumps to chapter ${idx + 1} (${r.id}): doc ${r.doc.toFixed(1)}, start ${r.start}, in ${r.ch} / ${r.shot}`);
    }
    await page.keyboard.press('KeyN'); await sleep(500);
    ok(await page.evaluate(() => window.__ph.app.getSystem('director').state.chapter === window.__ph.app.getSystem('director').chapters[1].id), 'N goes to the next chapter');
    await page.keyboard.press('KeyP'); await sleep(500);
    ok(await page.evaluate(() => window.__ph.app.getSystem('director').state.chapter === window.__ph.app.getSystem('director').chapters[0].id), 'P goes back (previous chapter when the running one has only just begun)');
    await page.keyboard.press('ArrowRight'); await sleep(300);
  }
  // chapter menu: twelve entries, click the eighth
  await page.mouse.move(W / 2, H - 30); await sleep(300);
  if (o.touch) { await page.touchscreen.tap(W / 2, H / 2); await sleep(300); await page.evaluate(() => window.__ph.app.getSystem('hud').togglePanel('chapters', true)); } else await page.keyboard.press('KeyG');
  await sleep(700);
  const menu = await page.evaluate(() => { const items = [...document.querySelectorAll('.ph-chapters.ph-on .ph-chapter-item')]; const p = document.querySelector('.ph-chapters').getBoundingClientRect(); return { n: items.length, titles: items.map((i) => i.querySelector('.ph-chapter-title').textContent), rect: [p.left, p.top, p.right, p.bottom], scroll: document.querySelector('.ph-chapters-list').scrollHeight > document.querySelector('.ph-chapters-list').clientHeight }; });
  report.notes.menu = menu;
  ok(menu.n === 12, `chapter menu has twelve entries (${menu.n})`);
  ok(menu.rect[0] >= 0 && menu.rect[1] >= 0 && menu.rect[2] <= W && menu.rect[3] <= H, `chapter menu inside the screen (${menu.rect.map((v) => v.toFixed(0))})`);
  await shot(`prod_${W}x${H}_5_chapters.png`);
  await page.evaluate(() => document.querySelectorAll('.ph-chapters .ph-chapter-item')[7].scrollIntoView({ block: 'center' }));
  if (o.touch) await page.tap('.ph-chapters .ph-chapter-item:nth-child(8)'); else await page.click('.ph-chapters .ph-chapter-item:nth-child(8)');
  await sleep(900);
  const ch8 = await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); return { doc: app.time.doc, start: d.chapters[7].start, shot: d.state.shot, playing: app.time.playing, first: d.shots.find((x) => x.start >= d.chapters[7].start - 1e-6).id }; });
  ok(ch8.doc >= ch8.start && ch8.doc < ch8.start + 10 && ch8.shot === ch8.first && ch8.playing, `chapter menu entry 8 starts "Battleship Row" on its first shot (${JSON.stringify(ch8)})`);
  // progress bar: a click at 50 % seeks to the middle of the film
  await page.mouse.move(W / 2, H - 40); await sleep(500);
  const sb = await page.evaluate(() => { const r = document.querySelector('.ph-transport .ph-scrub').getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width, on: document.querySelector('.ph-transport').classList.contains('ph-on') }; });
  if (o.touch) await page.touchscreen.tap(sb.x + sb.w * 0.5, sb.y); else await page.mouse.click(sb.x + sb.w * 0.5, sb.y);
  await sleep(900);
  const half = await page.evaluate(() => ({ doc: window.__ph.app.time.doc, dur: window.__ph.app.getSystem('director').duration }));
  ok(Math.abs(half.doc / half.dur - 0.5) < 0.03, `a click in the middle of the progress bar seeks there (${(half.doc / half.dur * 100).toFixed(1)} %)`);
  // the ending: closing cards first, the HUD end card only after them
  await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); app.seekDoc(d.duration - 9); app.play(); app.time.rate = 2; });
  // sampled a few times: the script's cards have short black gaps between them
  const closing = [];
  for (let k = 0; k < 6; k++) { await sleep(300); closing.push(await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); return { doc: +app.time.doc.toFixed(1), title: d.state.title ? d.state.title.text : null, ended: !!d.state.ended, end: document.querySelector('.ph-end').classList.contains('ph-on') }; })); }
  ok(closing.some((c) => c.title) && closing.every((c) => c.ended || !c.end), `closing card of the script on screen, HUD end card not before the film has ended (${JSON.stringify(closing)})`);
  await page.waitForSelector('.ph-end.ph-on', { timeout: TIMEOUT });
  await sleep(2600);
  const endc = await page.evaluate(() => ({ doc: window.__ph.app.time.doc, dur: window.__ph.app.getSystem('director').duration, text: document.querySelector('.ph-end').textContent, focus: document.activeElement ? document.activeElement.textContent : '', ev: window.__ev.filter((e) => e[0] === 'ended').length }));
  ok(endc.doc >= endc.dur - 0.01, `end card after the last shot (doc ${endc.doc.toFixed(1)} of ${endc.dur})`);
  ok(/Watch again/.test(endc.focus), `"Watch again" has the focus (${endc.focus})`);
  await shot(`prod_${W}x${H}_6_end.png`);
  // "Watch again" by keyboard / touch, then "Explore the morning"
  if (o.touch) await page.tap('.ph-end .ph-cta-primary'); else await page.keyboard.press('Enter');
  await sleep(1500);
  const again = await page.evaluate(() => ({ doc: window.__ph.app.time.doc, playing: window.__ph.app.time.playing, end: document.querySelector('.ph-end').classList.contains('ph-on'), rate: window.__ph.app.time.rate }));
  ok(again.doc < 20 && again.playing && !again.end && again.rate === 1, `"Watch again" restarts the film (${JSON.stringify(again)})`);
  await page.evaluate(() => { const app = window.__ph.app, d = app.getSystem('director'); app.seekDoc(d.duration + 1); });
  await page.waitForSelector('.ph-end.ph-on', { timeout: TIMEOUT }); await sleep(2200);
  if (o.touch) await page.tap('.ph-end .ph-cta:not(.ph-cta-primary)'); else await page.click('.ph-end .ph-cta:not(.ph-cta-primary)');
  await sleep(2500);
  const ex = await page.evaluate(() => ({ mode: window.__ph.app.time.mode, sim: Math.round(window.__ph.app.time.sim), playing: window.__ph.app.time.playing, end: document.querySelector('.ph-end').classList.contains('ph-on'), bar: document.querySelector('.ph-explore').classList.contains('ph-on'), begins: window.__ev.filter((e) => e[0] === 'begin').length, errors: window.__ph.app.errors.slice(0, 5) }));
  ok(ex.mode === 'explore' && ex.playing && !ex.end && ex.bar && Math.abs(ex.sim - 27900) < 120, `"Explore the morning" starts free exploration at 07:45 (${JSON.stringify(ex)})`);
  ok(ex.begins === 1, `'begin' was emitted once, in the first gesture (${ex.begins})`);
  ok(ex.errors.length === 0, `app errors: ${ex.errors.join(' | ')}`);
  await shot(`prod_${W}x${H}_7_explore.png`);
  // an info panel states how we know
  const panel = await page.evaluate(async () => { const app = window.__ph.app, hud = app.getSystem('hud'); hud.goTo({ id: 'arizona' }); await new Promise((r) => setTimeout(r, 1800)); const c = document.querySelector('.ph-card'); return { on: c.classList.contains('ph-on'), tag: c.querySelector('.ph-card-provtag').textContent, prov: c.querySelector('.ph-card-provtext').textContent, link: !!c.querySelector('.ph-card-prov .ph-linkbtn'), berth: c.querySelector('.ph-card-facts').textContent.slice(0, 60), now: c.querySelector('.ph-card-now').textContent }; });
  report.notes.panel = panel;
  ok(panel.on && /Documented position/i.test(panel.tag) && /confidence/.test(panel.prov) && panel.link && /Berth.*F-7/.test(panel.berth), `Arizona's panel: provenance, confidence, berth (${JSON.stringify(panel).slice(0, 260)})`);
  await shot(`prod_${W}x${H}_8_panel.png`);
}

// ==========================================================================================================================
async function seek() {
  const T0 = o.t || '08:06:10';
  const cams = { a: [1900, 420, 1250, 950, 0, 60, 40], b: [-600, 900, -900, 300, 0, 300, 45], c: [900, 2500, 1800, 900, 0, 300, 40] };
  const STATE = () => {
    const app = window.__ph.app, hud = app.getSystem('hud');
    const labels = [...document.querySelectorAll('.ph-label')].filter((n) => +n.style.opacity > 0).map((n) => { const t = n.querySelector('.ph-label-text'), r = t.getBoundingClientRect(); return [n.querySelector('.ph-label-name').textContent, n.querySelector('.ph-label-sub').textContent, Math.round(r.left), Math.round(r.top), t.dataset.flip, n.style.opacity].join('|'); }).sort();
    const c = hud.map.canvas, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data;
    let h = 2166136261; for (let i = 0; i < d.length; i += 4) { h ^= d[i] + (d[i + 1] << 8) + (d[i + 2] << 16); h = Math.imul(h, 16777619); }
    return { labels, chart: (h >>> 0).toString(16), view: hud.map.view, ticker: document.querySelector('.ph-ticker').classList.contains('ph-on') ? document.querySelector('.ph-ticker').textContent : '', clock: document.querySelector('.ph-clock-time').textContent, sim: app.time.sim };
  };
  for (const kind of ['manual', 'live']) {
    await open(kind === 'manual' ? { manual: '1', dev: '1', sys: o.sys || LIGHT, t: T0 } : { dev: '1', sys: o.sys || LIGHT, t: T0 });
    await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: TIMEOUT });
    await page.evaluate(() => window.__ph.ready);
    const go = async (t, cam, settle) => page.evaluate(async ({ t, cam, settle, kind, fn }) => {
      const ph = window.__ph, app = ph.app;
      app.seekSim(t); app.pause();
      app.setCamera(cam.slice(0, 3), cam.slice(3, 6), cam[6]);
      if (kind === 'manual') ph.frames(2, 0); else await new Promise((r) => setTimeout(r, settle));
      return (0, eval)(`(${fn})`)();
    }, { t, cam, settle, kind, fn: STATE.toString() });
    const live = kind === 'live' ? 4500 : 0;
    const first = await go(T0, cams.a, live);
    await shot(`seek_${W}x${H}_${kind}_first.png`);
    await go('07:58:00', cams.b, live / 2);
    await go('08:06:25', cams.a, live / 2);          // same 30 s chart bucket, later: Arizona's state has moved on
    if (kind === 'live') await page.evaluate(async () => { const app = window.__ph.app; app.time.simRate = 30; app.play(); await new Promise((r) => setTimeout(r, 2500)); app.pause(); });   // run time for a while: hysteresis builds up
    await go('09:31:00', cams.c, live / 2);
    const second = await go(T0, cams.a, live);
    await shot(`seek_${W}x${H}_${kind}_second.png`);
    const third = await go(T0, cams.a, kind === 'live' ? 1500 : 0);
    report.notes[kind] = { labels: first.labels.length, chartView: first.view, ticker: first.ticker.slice(0, 70), clock: first.clock, sample: first.labels.slice(0, 4) };
    ok(first.labels.length >= 3, `${kind}: labels are shown at ${T0} (${first.labels.length})`);
    for (const [name, x] of [['second visit', second], ['third visit', third]]) {
      const same = JSON.stringify(first.labels) === JSON.stringify(x.labels);
      if (!same) report.notes[`${kind}_${name}_diff`] = { first: first.labels.filter((l) => !x.labels.includes(l)), other: x.labels.filter((l) => !first.labels.includes(l)) };
      ok(same, `${kind}: labels differ on the ${name} to ${T0} (${first.labels.length} vs ${x.labels.length})`);
      ok(first.chart === x.chart && first.view === x.view, `${kind}: chart differs on the ${name} (${first.chart} vs ${x.chart}, view ${first.view} vs ${x.view})`);
      ok(first.ticker === x.ticker && first.clock === x.clock, `${kind}: ticker / clock differ on the ${name}`);
    }
  }
}

try {
  if (mode === 'film') await film(); else if (mode === 'prod') await prod(); else if (mode === 'seek') await seek(); else throw new Error(`unknown mode ${mode}`);
} catch (e) { report.fatal = String(e && e.stack || e); }
report.errors = [...new Set(errors)].slice(0, 20);
await browser.close();
server.close();
console.log(JSON.stringify(report, null, 1));
process.exit(report.fatal || report.errors.length || report.fails.length ? 1 : 0);
