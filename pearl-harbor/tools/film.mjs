#!/usr/bin/env node
// Render the documentary to a finished video file: picture (any resolution up to 4K and beyond) + the full soundtrack
// (recorded narration, the synthesised effects and the score), mixed offline and muxed.
//
//   node tools/film.mjs --out ~/Movies/pearl-harbor-4k.mp4                      # the whole film, 4K, GPU, best settings
//   node tools/film.mjs --out clip.mp4 --from 480 --to 540 --res 1080p          # a minute at 1080p
//   node tools/film.mjs --out test.mp4 --from 600 --to 604 --res 720p --cpu --seeds 1 --q medium   # software GL (slow)
//
// How it works
//   - The app runs in tool-stepped mode (?manual=1&capture=1): every frame advances the clock by exactly 1/fps, however
//     long it takes to draw (the stateless rule makes any frame a pure function of the documentary time).
//   - The page is laid out at 1920 x 1080 CSS px and drawn at deviceScaleFactor = height / 1080, so the titles, lower
//     thirds and subtitles are the size they are in a 1080p window, only sharper.  The transport bar is idle-hidden.
//   - Picture: --seeds N sub-frames per frame, each with a different offset of the cloud march's dither pattern
//     (clouds.setSeed), averaged by ffmpeg (tmix): no dither pattern at 4K.  ?clouds=film uses the film cloud tier.
//   - The film is cut into --chunk second segments, each encoded on its own (seg_00012.mp4); a stopped render picks up
//     where it left off (finished segments are kept in --work).  --workers pages render segments side by side.
//   - Sound: a separate pass drives the app at --fps through the whole range with the audio system on an
//     OfflineAudioContext (48 kHz stereo), waiting for each narration file to decode; the result is written as WAV.
//   - Finally the segments are joined (no re-encode) and muxed with the soundtrack (AAC 320 kb/s).
//
// Options
//   --out FILE           output .mp4 (default film.mp4)
//   --from S --to S      documentary seconds (default the whole film)
//   --res 4k|1440p|1080p|720p  or --w W --h H      (16:9; default 4k)
//   --fps 24             frame rate
//   --q ultra            quality tier (low | medium | high | ultra)
//   --clouds film        cloud tier override ('' = follow --q)
//   --seeds 4            averaged sub-frames per frame (1 = off)
//   --gpu / --cpu        GPU (default on macOS and Windows) or software GL (SwiftShader; default on Linux)
//   --chrome PATH        browser executable (default: installed Google Chrome on macOS, else Playwright's Chromium)
//   --workers 1          pages rendering segments in parallel
//   --chunk 10           segment length in seconds
//   --codec auto         auto | x264 | x265 | hevc_vt | h264_vt | prores   (auto: hevc_vt on macOS, x264 elsewhere)
//   --crf 18             x264 / x265 quality;  --vbitrate 60M  for the VideoToolbox encoders
//   --jpeg 95            JPEG quality of the captured frames
//   --work DIR           working folder (segments, soundtrack; default next to --out)
//   --no-audio           picture only        --audio-only   soundtrack only (WAV in --work)
//   --keep               keep the working folder after a successful mux
//   --query "a=1&b=2"    extra URL parameters for the app
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.bin': 'application/octet-stream', '.woff2': 'font/woff2', '.ktx2': 'application/octet-stream' };

// ---- options ----------------------------------------------------------------------------------------------------
const o = {};
{ const a = process.argv.slice(2); for (let i = 0; i < a.length; i++) if (a[i].startsWith('--')) { const k = a[i].slice(2); o[k] = (i + 1 < a.length && !a[i + 1].startsWith('--')) ? a[++i] : true; } }
const RES = { '4k': [3840, 2160], '2160p': [3840, 2160], '1440p': [2560, 1440], '1080p': [1920, 1080], '720p': [1280, 720] };
const [W, H] = o.w && o.h ? [+o.w, +o.h] : (RES[String(o.res || '4k').toLowerCase()] || RES['4k']);
const CSS_W = 1920, CSS_H = Math.round(1920 * H / W), DSF = W / CSS_W;
const FPS = +(o.fps || 24);
const SEEDS = Math.max(1, +(o.seeds || 4) | 0);
const Q = o.q || 'ultra';
const CLOUDS = o.clouds === undefined ? 'film' : (o.clouds === true ? '' : String(o.clouds));
const GPU = o.cpu ? false : (o.gpu ? true : process.platform !== 'linux');
const WORKERS = Math.max(1, +(o.workers || 1) | 0);
const CHUNK = Math.max(1, +(o.chunk || 10));
const JPEG = +(o.jpeg || 95);
const expand = (p) => p.replace(/^~(?=$|\/)/, os.homedir());
const OUT = path.resolve(expand(String(o.out || 'film.mp4')));
const WORK = path.resolve(expand(String(o.work || OUT.replace(/\.[^./]+$/, '') + '.work')));
const CODEC = o.codec && o.codec !== 'auto' ? String(o.codec) : (process.platform === 'darwin' ? 'hevc_vt' : 'x264');
const TIMEOUT = 600000;
fs.mkdirSync(WORK, { recursive: true });
const log = (...a) => console.log(`[film ${new Date().toISOString().slice(11, 19)}]`, ...a);

// ---- static server ----------------------------------------------------------------------------------------------
const server = await new Promise((resolve) => {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'Cache-Control': 'no-store' });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(file).pipe(res);
  });
  s.listen(0, '127.0.0.1', () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}/index.html`;
const pageURL = (doc, q, pr, extra = {}) => {
  const u = new URLSearchParams(o.query || '');
  u.set('manual', '1'); u.set('capture', '1'); u.set('q', q); u.set('pr', String(pr)); u.set('doc', String(doc));
  for (const [k, v] of Object.entries(extra)) if (v !== '' && v != null) u.set(k, v);
  return `${BASE}?${u}`;
};

// ---- browser ----------------------------------------------------------------------------------------------------
let pw;
try { pw = require('playwright'); } catch (e) { try { pw = require('playwright-core'); } catch (e2) { console.error('needs playwright (npm i playwright) or playwright-core'); process.exit(1); } }
const chromeMac = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const launchOpts = { headless: true, args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-webgl'] };
if (o.chrome) launchOpts.executablePath = expand(String(o.chrome));
else if (process.platform === 'darwin' && fs.existsSync(chromeMac)) launchOpts.executablePath = chromeMac;
if (GPU) launchOpts.args.push(process.platform === 'darwin' ? '--use-angle=metal' : '--use-angle=default', '--enable-gpu');
else launchOpts.args.push('--use-angle=swiftshader', '--use-gl=angle', '--enable-unsafe-swiftshader');
const browser = await pw.chromium.launch(launchOpts);

async function openPage(doc, { w, h, dsf, q, pr, extra }) {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dsf });
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  await page.goto(pageURL(doc, q, pr, extra), { waitUntil: 'load', timeout: TIMEOUT });
  await page.waitForFunction('window.__ph && window.__ph.ready', null, { timeout: TIMEOUT });
  const ready = await page.evaluate(async () => { const r = await window.__ph.ready; return { fatal: r && r.fatal, failed: (r && r.systems || []).filter((s) => s.failed).map((s) => s.id) }; });
  if (ready.fatal) throw new Error('app failed to start: ' + ready.fatal);
  if (ready.failed && ready.failed.length) log('warning: failed systems', ready.failed.join(','));
  await page.evaluate(() => { document.getElementById('loader')?.remove(); document.documentElement.style.cursor = 'none'; });
  return page;
}

// ---- range ------------------------------------------------------------------------------------------------------
const probe = await openPage(0, { w: 640, h: 360, dsf: 1, q: 'low', pr: 1 });
const info = await probe.evaluate(() => {
  const app = window.__ph.app, gl = app.renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const dir = app.getSystem('director');
  return { duration: dir ? dir.duration : 0, renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER) };
});
await probe.close();
const FROM = Math.max(0, +(o.from || 0)), TO = Math.min(info.duration || Infinity, o.to != null ? +o.to : info.duration);
if (!(TO > FROM)) { console.error(`nothing to render: from ${FROM} to ${TO} (film ${info.duration} s)`); process.exit(1); }
const NFRAMES = Math.round((TO - FROM) * FPS);
log(`${W}x${H} @ ${FPS} fps, q ${Q}, clouds ${CLOUDS || '(tier)'}, seeds ${SEEDS}, ${GPU ? 'GPU' : 'software GL'}: ${info.renderer}`);
log(`documentary ${FROM.toFixed(2)} .. ${TO.toFixed(2)} s (${NFRAMES} frames), work dir ${WORK}`);
if (GPU && /swiftshader|llvmpipe|software/i.test(info.renderer)) log('warning: GPU requested but the browser is rendering in software');
fs.writeFileSync(path.join(WORK, 'render.json'), JSON.stringify({ W, H, FPS, Q, CLOUDS, SEEDS, FROM, TO, CODEC, renderer: info.renderer }, null, 1));

// ---- picture ----------------------------------------------------------------------------------------------------
function encoderArgs() {
  switch (CODEC) {
    case 'x265': return ['-c:v', 'libx265', '-preset', 'medium', '-crf', String(o.crf || 18), '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1'];
    case 'hevc_vt': return ['-c:v', 'hevc_videotoolbox', '-b:v', String(o.vbitrate || '60M'), '-pix_fmt', 'p010le', '-tag:v', 'hvc1', '-allow_sw', '1'];
    case 'h264_vt': return ['-c:v', 'h264_videotoolbox', '-b:v', String(o.vbitrate || '80M'), '-pix_fmt', 'yuv420p'];
    case 'prores': return ['-c:v', 'prores_videotoolbox', '-profile:v', '3'];
    default: return ['-c:v', 'libx264', '-preset', 'slow', '-crf', String(o.crf || 18), '-pix_fmt', 'yuv420p'];
  }
}
const SEGEXT = CODEC === 'prores' ? '.mov' : '.mp4';
const segments = [];
for (let f0 = 0, k = 0; f0 < NFRAMES; f0 += Math.round(CHUNK * FPS), k++) segments.push({ k, f0, n: Math.min(Math.round(CHUNK * FPS), NFRAMES - f0), file: path.join(WORK, `seg_${String(k).padStart(5, '0')}${SEGEXT}`) });
const todo = segments.filter((s) => !fs.existsSync(s.file));
if (o['audio-only']) todo.length = 0;
log(`${segments.length} segments of ${CHUNK} s, ${segments.length - todo.length} already done`);

function startEncoder(file) {
  // K captured sub-frames per output frame arrive at FPS*K; tmix averages each run of K and the select keeps the last
  // frame of every run (the average of exactly that frame's sub-frames)
  const vf = SEEDS > 1 ? `tmix=frames=${SEEDS},select='eq(mod(n\\,${SEEDS})\\,${SEEDS - 1})',setpts=N/(${FPS}*TB)` : 'setpts=N/(' + FPS + '*TB)';
  const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-c:v', 'mjpeg', '-framerate', String(FPS * SEEDS), '-i', '-', '-vf', vf, '-r', String(FPS), ...encoderArgs(), '-an', '-f', SEGEXT === '.mov' ? 'mov' : 'mp4', file + '.part'];
  const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
  const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error('ffmpeg exited ' + c)))));
  let failed = null;
  ff.stdin.on('error', (e) => { failed = e; });
  const write = (buf) => new Promise((res, rej) => { if (failed) { rej(failed); return; } if (!ff.stdin.write(buf)) ff.stdin.once('drain', res); else res(); });
  return { write, end: async () => { ff.stdin.end(); await done; fs.renameSync(file + '.part', file); } };
}

let framesDone = 0;
const t0 = Date.now();
async function worker(id) {
  if (!todo.length) return;
  const page = await openPage(FROM + todo[0].f0 / FPS, { w: CSS_W, h: CSS_H, dsf: DSF, q: Q, pr: DSF, extra: { clouds: CLOUDS } });
  while (todo.length) {
    const seg = todo.shift();
    const start = FROM + seg.f0 / FPS;
    await page.evaluate((t) => {
      const ph = window.__ph, app = ph.app;
      app.seekDoc(t); app.play();
      const hud = app.getSystem('hud'); if (hud && hud.idle) hud.idle();
      ph.frames(2, 0); // settle (env map, shadow fit) without advancing time
    }, start);
    const enc = startEncoder(seg.file);
    for (let i = 0; i < seg.n; i++) {
      for (let k = 0; k < SEEDS; k++) {
        await page.evaluate(({ dt, k }) => {
          const ph = window.__ph, app = ph.app, hud = app.getSystem('hud'), clouds = app.getSystem('clouds');
          if (hud && hud.idle) hud.idle();
          if (clouds && clouds.setSeed) clouds.setSeed(k);
          app.frame(dt);
        }, { dt: k > 0 || i === 0 ? 0 : 1 / FPS, k });
        await enc.write(await page.screenshot({ type: 'jpeg', quality: JPEG, timeout: TIMEOUT }));
      }
      framesDone++;
      if (framesDone % (FPS * 5) === 0) {
        const el = (Date.now() - t0) / 1000, per = el / framesDone, left = todo.reduce((a, s) => a + s.n, 0) + (seg.n - i - 1);
        log(`${framesDone} frames, ${per.toFixed(2)} s/frame, ~${Math.round(per * left / 60)} min left in the picture`);
      }
    }
    await enc.end();
    log(`worker ${id}: segment ${seg.k + 1}/${segments.length} done (${start.toFixed(1)} s)`);
  }
  const errors = await page.evaluate(() => window.__ph.errors.slice(0, 20));
  if (errors.length) console.error('page errors:\n' + errors.join('\n'));
  await page.close();
}

// ---- sound ------------------------------------------------------------------------------------------------------
const WAV = path.join(WORK, `soundtrack_${FROM}_${TO}.wav`);
async function soundtrack() {
  if (fs.existsSync(WAV)) { log('soundtrack already rendered'); return; }
  const page = await openPage(FROM, { w: 640, h: 360, dsf: 1, q: 'low', pr: 1 });
  const fd = fs.openSync(WAV + '.part', 'w');
  const SR = 48000, n = Math.ceil((TO - FROM) * SR);
  const header = Buffer.alloc(44);
  header.write('RIFF', 0); header.writeUInt32LE(36 + n * 4, 4); header.write('WAVE', 8); header.write('fmt ', 12);
  header.writeUInt32LE(16, 16); header.writeUInt16LE(1, 20); header.writeUInt16LE(2, 22); header.writeUInt32LE(SR, 24);
  header.writeUInt32LE(SR * 4, 28); header.writeUInt16LE(4, 32); header.writeUInt16LE(16, 34); header.write('data', 36); header.writeUInt32LE(n * 4, 40);
  fs.writeSync(fd, header);
  await page.exposeFunction('__filmPCM', (b64) => { fs.writeSync(fd, Buffer.from(b64, 'base64')); });
  await page.exposeFunction('__filmLog', (s) => log(s));
  const res = await page.evaluate(async ({ from, to, fps, SR }) => {
    const ph = window.__ph, app = ph.app, audio = app.getSystem('audio');
    if (!audio) return { error: 'no audio system' };
    const len = Math.ceil((to - from) * SR);
    const ctx = new OfflineAudioContext(2, len, SR);
    app.seekDoc(from); app.play(); ph.frames(2, 0);
    const ok = await audio.start({ ctx });
    if (!ok) return { error: 'audio.start failed' };
    await audio.narration.loadManifest(app);
    const narr = audio.narration;
    const settle = async () => {
      // the narrator fetches and decodes its files asynchronously; the offline clock waits for them
      for (let r = 0; r < 4; r++) {
        const p = [...narr.bytes.values(), ...narr.decoding.values()];
        if (!p.length) break;
        await Promise.all(p.map((x) => Promise.resolve(x).catch(() => null)));
      }
    };
    const dt = 1 / fps, steps = Math.ceil((to - from) * fps) - 1;   // a suspend must lie inside the render
    let played = new Set(), lastId = null, tts = new Set();
    const starts = [];
    app.frame(0); await settle(); app.frame(0);
    for (let k = 1; k <= steps && k * dt * SR < len - 1; k++) {
      ctx.suspend(k * dt).then(async () => {
        app.frame(dt);
        await settle();
        if (narr.id) played.add(narr.id);
        if (narr.id !== lastId) { lastId = narr.id; if (narr.id) starts.push([narr.id, +app.time.doc.toFixed(3), narr.mode]); }
        if (narr.mode === 'tts') tts.add(narr.id);
        if (k % (fps * 60) === 0) window.__filmLog(`soundtrack ${Math.round(k / fps)} s of ${Math.round(to - from)} s`);
        ctx.resume();
      });
    }
    const buf = await ctx.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    let peak = 0;
    const CH = SR * 10;
    for (let s = 0; s < len; s += CH) {
      const m = Math.min(CH, len - s), pcm = new Int16Array(m * 2);
      for (let i = 0; i < m; i++) {
        const l = L[s + i], r = R[s + i]; peak = Math.max(peak, Math.abs(l), Math.abs(r));
        pcm[2 * i] = Math.max(-32768, Math.min(32767, Math.round(l * 32767)));
        pcm[2 * i + 1] = Math.max(-32768, Math.min(32767, Math.round(r * 32767)));
      }
      const u8 = new Uint8Array(pcm.buffer);
      let bin = ''; for (let i = 0; i < u8.length; i += 0x8000) bin += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000));
      await window.__filmPCM(btoa(bin));
    }
    return { peak, lines: played.size, tts: [...tts], starts, manifest: narr.manifestState, errors: ph.errors.slice(0, 10) };
  }, { from: FROM, to: TO, fps: FPS, SR });
  fs.closeSync(fd);
  await page.close();
  if (res.error) throw new Error(res.error);
  log(`soundtrack: peak ${res.peak.toFixed(3)}, ${res.lines} narration lines heard, manifest ${res.manifest}`);
  fs.writeFileSync(path.join(WORK, 'narration_starts.json'), JSON.stringify(res.starts));
  if (res.tts.length) log(`warning: ${res.tts.length} lines fell back to the browser voice: ${res.tts.slice(0, 8).join(' ')}`);
  if (res.errors && res.errors.length) console.error('page errors (sound pass):\n' + res.errors.join('\n'));
  fs.renameSync(WAV + '.part', WAV);
}

// ---- run --------------------------------------------------------------------------------------------------------
try {
  const jobs = [];
  if (!o['no-audio']) jobs.push(soundtrack());
  if (!o['audio-only']) for (let i = 0; i < WORKERS; i++) jobs.push(worker(i + 1));
  await Promise.all(jobs);
} finally {
  await browser.close();
  server.close();
}
if (o['audio-only']) { log('wrote ' + WAV); process.exit(0); }

const list = path.join(WORK, 'segments.txt');
fs.writeFileSync(list, segments.map((s) => `file '${s.file.replace(/'/g, "'\\''")}'`).join('\n') + '\n');
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const mux = ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list];
if (!o['no-audio']) mux.push('-i', WAV, '-c:a', 'aac', '-b:a', '320k', '-shortest');
mux.push('-c:v', 'copy', '-movflags', '+faststart', OUT);
const r = spawnSync('ffmpeg', mux, { stdio: 'inherit' });
if (r.status !== 0) { console.error('mux failed; segments kept in ' + WORK); process.exit(1); }
if (!o.keep) fs.rmSync(WORK, { recursive: true, force: true });
log(`wrote ${OUT}  (${((TO - FROM) / 60).toFixed(1)} min, ${W}x${H}, ${((Date.now() - t0) / 60000).toFixed(1)} min)`);
