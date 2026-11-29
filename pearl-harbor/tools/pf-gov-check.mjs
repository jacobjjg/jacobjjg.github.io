#!/usr/bin/env node
// Frame-time governor: simulated machines.  node tools/pf-gov-check.mjs   (no browser, no three.js)
// Model: frame = cpu + gpuFixed + gpuPix * (k * ceil)^2 ms, shown at the next vsync of the display (strict vsync is
// the hard case: between two multiples of the refresh interval a resolution step changes nothing that rAF can see).
// Asserts convergence, the 30 fps hold, bounded hunting (no oscillation), and that cuts / hitches / stalls are ignored.
import { Governor, classifyGPU, chooseTier, GOV_TUNING } from '../src/core/governor.js';

let seed = 12345;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
const TIER_CEIL = { low: 0.667, medium: 1, high: 1, ultra: 1 };   // linear size of the live tier's pixel ceiling on a 1080p DPR-1 canvas, built at high

function run(name, m, seconds = 300) {
  const gov = new Governor({ tier: m.tier || 'high', lockTier: !!m.lockTier, k: m.k0 != null ? m.k0 : 1 });
  const hz = m.hz || 60, vs = 1000 / hz;
  let now = 1000, k = gov.state.k, live = gov.state.liveTier;
  const log = [], perSec = [];
  let frames = 0, slowFrames = 0, lastCut = now, tierInCut = 0;
  const t1 = now + seconds * 1000;
  while (now < t1) {
    const tS = (now - 1000) / 1000;
    const load = typeof m.load === 'function' ? m.load(tS) : 1;
    const ceil = TIER_CEIL[live];
    let cpu = (m.cpu || 2) * (0.9 + 0.2 * rnd());
    let gpu = ((m.gpuFixed || 0) + (m.gpuPix || 0) * load * (k * ceil) * (k * ceil)) * (0.96 + 0.08 * rnd());
    if (m.hitchEvery && frames % m.hitchEvery === m.hitchEvery - 1) cpu += m.hitchMs || 80;
    const cut = m.cutEvery && now - lastCut >= m.cutEvery * 1000;
    if (cut) { cpu += 120; lastCut = now; }
    const frame = cpu + gpu;
    const iv = m.novsync ? Math.max(frame, 1) : Math.max(1, Math.ceil(frame / vs - 1e-6)) * vs;
    now += iv; frames++;
    if (iv > 34) slowFrames++;
    if (cut) gov.note('cut', now);
    if (m.stallAt && Math.abs(tS - m.stallAt) < iv / 2000) { now += 20000; }
    const act = gov.sample(now, iv, cpu, m.timer ? gpu : -1);
    if (act) {
      log.push({ t: +(tS).toFixed(1), ...act });
      if (act.type === 'scale') k = act.k;
      if (act.type === 'tier') { live = act.tier; k = act.k; if (now - lastCut < 1000) tierInCut++; }
    }
    perSec.push([tS, iv]);
  }
  // fps over the last third of the run
  const tail = perSec.filter(([t]) => t > seconds * 2 / 3).map(([, iv]) => iv).sort((a, b) => a - b);
  const med = tail[tail.length >> 1];
  const lateSteps = log.filter((a) => a.t > seconds / 2 && a.type === 'scale').length;
  return { name, k: gov.state.k, live, recommend: gov.state.recommend, fps: 1000 / med, steps: log.filter((a) => a.type === 'scale').length, lateSteps, tiers: log.filter((a) => a.type === 'tier').length, tierInCut, log, gov };
}

const fails = [];
const check = (cond, msg) => { if (!cond) fails.push(msg); };
const rows = [];
const add = (r, expect) => { rows.push(r); expect(r); };

add(run('discrete, 6 ms GPU', { gpuPix: 6 }), (r) => { check(r.steps === 0 && r.k === 1, `${r.name}: must not touch the resolution (steps ${r.steps})`); check(r.recommend === 'ultra', `${r.name}: should recommend one tier up after 90 s of headroom`); });
add(run('discrete, 6 ms GPU, 144 Hz', { gpuPix: 6, hz: 144 }), (r) => check(r.steps === 0 && r.k === 1, `${r.name}: steps ${r.steps}`));
add(run('fast, ?q= locked', { gpuPix: 6, lockTier: true }), (r) => check(r.recommend == null && r.tiers === 0, `${r.name}: locked tier must not move or recommend`));
add(run('integrated, 30 ms at full res', { gpuPix: 30, gpuFixed: 4 }), (r) => { check(r.fps > 55, `${r.name}: did not reach 60 (${r.fps.toFixed(1)})`); check(r.k >= 0.5 && r.k < 0.7, `${r.name}: k ${r.k}`); check(r.lateSteps <= 6, `${r.name}: hunting, ${r.lateSteps} steps in the second half`); check(r.tiers === 0, `${r.name}: no tier change expected`); });
add(run('integrated, 30 ms, GPU timer', { gpuPix: 30, gpuFixed: 4, timer: true }), (r) => { check(r.fps > 55, `${r.name}: fps ${r.fps.toFixed(1)}`); check(r.steps <= 6, `${r.name}: with a timer it should converge in a few steps (${r.steps})`); });
add(run('integrated, no vsync', { gpuPix: 30, gpuFixed: 4, novsync: true }), (r) => { check(r.fps > 50, `${r.name}: fps ${r.fps.toFixed(1)}`); check(r.lateSteps <= 8, `${r.name}: hunting ${r.lateSteps}`); });
add(run('weak GPU, 120 ms at full res', { gpuPix: 120, gpuFixed: 8 }), (r) => { check(r.fps >= 29, `${r.name}: must hold 30 (${r.fps.toFixed(1)})`); check(r.tiers >= 1 && r.recommend != null, `${r.name}: expected a live tier step and a recommendation`); check(r.lateSteps <= 6, `${r.name}: hunting ${r.lateSteps}`); });
add(run('CPU bound, 40 ms of JS', { cpu: 40, gpuPix: 5 }), (r) => { check(r.k === 1, `${r.name}: resolution must be given back when it does not help (k ${r.k})`); check(r.recommend === 'low', `${r.name}: should recommend low (${r.recommend})`); check(r.lateSteps <= 4, `${r.name}: hunting ${r.lateSteps}`); });
add(run('CPU bound, GPU timer', { cpu: 40, gpuPix: 5, timer: true }), (r) => { check(r.steps === 0, `${r.name}: a timer shows the GPU is idle: never touch the resolution (steps ${r.steps})`); check(r.recommend === 'low', `${r.name}: recommend ${r.recommend}`); });
add(run('borderline 17 ms', { gpuPix: 15, gpuFixed: 0 }), (r) => { check(r.fps > 55, `${r.name}: fps ${r.fps.toFixed(1)}`); check(r.lateSteps <= 6, `${r.name}: hunting ${r.lateSteps}`); });
add(run('fast with a hitch every 40 frames', { gpuPix: 6, hitchEvery: 40, hitchMs: 90 }), (r) => check(r.steps === 0, `${r.name}: isolated hitches must be ignored (steps ${r.steps})`));
add(run('fast with a cut every 4 s (120 ms hitch)', { gpuPix: 6, cutEvery: 4 }), (r) => check(r.steps === 0 && r.tiers === 0, `${r.name}: cuts must be ignored (steps ${r.steps})`));
add(run('weak GPU with a cut every 6 s', { gpuPix: 120, gpuFixed: 8, cutEvery: 6 }), (r) => { check(r.tierInCut === 0, `${r.name}: ${r.tierInCut} tier changes inside the first second of a shot`); check(r.fps >= 29, `${r.name}: fps ${r.fps.toFixed(1)}`); });
add(run('heavy 0-100 s, light after', { gpuPix: 30, gpuFixed: 4, load: (t) => (t < 100 ? 1 : 0.3) }), (r) => check(r.k === 1, `${r.name}: must climb back to full resolution (k ${r.k})`));
add(run('light 0-100 s, heavy after', { gpuPix: 30, gpuFixed: 4, load: (t) => (t < 100 ? 0.3 : 1) }), (r) => check(r.fps > 55 && r.k < 0.7, `${r.name}: fps ${r.fps.toFixed(1)} k ${r.k}`));
add(run('tab hidden for 20 s at t=50', { gpuPix: 6, stallAt: 50 }), (r) => check(r.steps === 0 && r.tiers === 0, `${r.name}: a stall is not a slow frame`));
add(run('conservative start k=0.6, fast GPU', { gpuPix: 6, k0: 0.6 }), (r) => check(r.k === 1, `${r.name}: must climb to 1 (k ${r.k})`));
add(run('weak GPU built at low', { gpuPix: 200, gpuFixed: 20, tier: 'low' }), (r) => check(r.tiers === 0 && r.lateSteps === 0, `${r.name}: nothing below low; must sit still (tiers ${r.tiers}, late steps ${r.lateSteps})`));

console.log('machine'.padEnd(44) + 'k'.padStart(6) + 'live'.padStart(8) + 'next'.padStart(8) + 'fps'.padStart(7) + 'steps'.padStart(7) + 'late'.padStart(6) + 'tiers'.padStart(7) + '  first changes');
for (const r of rows) {
  console.log(r.name.padEnd(44) + r.k.toFixed(2).padStart(6) + r.live.padStart(8) + String(r.recommend || '-').padStart(8) + r.fps.toFixed(1).padStart(7) + String(r.steps).padStart(7) + String(r.lateSteps).padStart(6) + String(r.tiers).padStart(7)
    + '  ' + r.log.slice(0, 7).map((a) => `${a.t}s:${a.type === 'scale' ? a.k : a.type === 'tier' ? a.tier : '+' + a.tier}`).join(' '));
}

// ---- first-run tier choice ---------------------------------------------------------------------------------
const TIERS = { low: { pixelRatio: 1, maxPixels: 1280 * 720 }, medium: { pixelRatio: 1, maxPixels: 1920 * 1080 }, high: { pixelRatio: 1.5, maxPixels: 2560 * 1440 }, ultra: { pixelRatio: 2, maxPixels: 3840 * 2160 } };
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36';
const GPUS = [
  ['ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device (Subzero) (0x0000C0DE)), SwiftShader driver)', 'software', 'low'],
  ['ANGLE (Intel, Intel(R) UHD Graphics 620 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated', 'low'],
  ['ANGLE (Intel, Intel(R) HD Graphics 4000 Direct3D11 vs_5_0 ps_5_0)', 'integrated', 'low'],
  ['ANGLE (Intel, Intel(R) Iris(R) Xe Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated-fast', 'medium'],
  ['ANGLE (Intel, Intel(R) Arc(TM) A770 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete', 'high'],
  ['ANGLE (Intel, Intel(R) Arc(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated-fast', 'medium'],
  ['ANGLE (NVIDIA, NVIDIA GeForce RTX 3060 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete', 'high'],
  ['ANGLE (NVIDIA, NVIDIA GeForce GTX 1650 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete', 'high'],
  ['ANGLE (NVIDIA, NVIDIA GeForce GT 730 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete-old', 'medium'],
  ['ANGLE (NVIDIA, NVIDIA GeForce MX150 Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete-old', 'medium'],
  ['ANGLE (AMD, AMD Radeon RX 6600 XT Direct3D11 vs_5_0 ps_5_0, D3D11)', 'discrete', 'high'],
  ['ANGLE (AMD, AMD Radeon(TM) Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated', 'low'],
  ['ANGLE (AMD, AMD Radeon(TM) Vega 8 Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated', 'low'],
  ['ANGLE (AMD, AMD Radeon 780M Graphics Direct3D11 vs_5_0 ps_5_0, D3D11)', 'integrated-fast', 'medium'],
  ['ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', 'apple', 'medium'],
  ['ANGLE (Apple, ANGLE Metal Renderer: Apple M2 Max, Unspecified Version)', 'apple-pro', 'high'],
  ['Apple GPU', 'apple', 'medium'],
  ['Adreno (TM) 740', 'mobile', 'low'],
  ['Mali-G78', 'mobile', 'low'],
  ['Mesa Intel(R) UHD Graphics 630 (CFL GT2)', 'integrated', 'low'],
  ['llvmpipe (LLVM 15.0.7, 256 bits)', 'software', 'low'],
  ['', 'unknown', 'medium'],
];
console.log('\nfirst-run tier choice (1920x1080 CSS px, DPR 1, 8 cores):');
for (const [name, cls, tier] of GPUS) {
  const c = chooseTier({ renderer: name, ua: UA, dpr: 1, w: 1920, h: 1080, cores: 8, memory: 8, tiers: TIERS });
  check(classifyGPU(name, UA) === cls, `classify "${name}": ${classifyGPU(name, UA)} (expected ${cls})`);
  check(c.tier === tier, `tier for "${name}": ${c.tier} (expected ${tier})`);
  console.log(`  ${c.tier.padEnd(7)} k ${c.k.toFixed(2)}  ${cls.padEnd(16)} ${name.slice(0, 80)}`);
}
const iphone = chooseTier({ renderer: 'Apple GPU', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', dpr: 3, w: 844, h: 390, tiers: TIERS });
check(iphone.tier === 'low', `iPhone: ${iphone.tier}`);
const ipad = chooseTier({ renderer: 'Apple GPU', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', touch: 5, dpr: 2, w: 1180, h: 820, tiers: TIERS });
check(ipad.tier === 'low' && ipad.cls === 'mobile', `iPad (desktop UA + touch): ${ipad.tier} ${ipad.cls}`);
const retina = chooseTier({ renderer: 'ANGLE (Apple, ANGLE Metal Renderer: Apple M1, Unspecified Version)', ua: UA, dpr: 2, w: 1728, h: 1000, cores: 8, tiers: TIERS });
check(retina.k <= 1 && retina.tier === 'medium', `M1 retina: ${retina.tier} k ${retina.k}`);
const fourK = chooseTier({ renderer: GPUS[6][0], ua: UA, dpr: 1.5, w: 2560, h: 1440, cores: 12, tiers: TIERS });
check(fourK.tier === 'high' && fourK.k <= 1, `RTX 3060 4K: ${fourK.tier} k ${fourK.k}`);
const twoCore = chooseTier({ renderer: GPUS[6][0], ua: UA, dpr: 1, w: 1920, h: 1080, cores: 2, tiers: TIERS });
check(twoCore.tier === 'low', `2 cores: ${twoCore.tier}`);
const learntDown = chooseTier({ renderer: GPUS[6][0], ua: UA, dpr: 1, w: 1920, h: 1080, cores: 8, tiers: TIERS, stored: { gpu: GPUS[6][0], tier: 'medium' } });
check(learntDown.tier === 'medium', `stored lower tier: ${learntDown.tier}`);
const learntUp = chooseTier({ renderer: GPUS[3][0], ua: UA, dpr: 1, w: 1920, h: 1080, cores: 8, tiers: TIERS, stored: { gpu: GPUS[3][0], tier: 'high' } });
check(learntUp.tier === 'high', `stored higher tier: ${learntUp.tier}`);
const learntNoUp = chooseTier({ renderer: GPUS[3][0], ua: UA, dpr: 1, w: 1920, h: 1080, cores: 8, tiers: TIERS, stored: { gpu: GPUS[3][0], tier: 'high', noUp: true } });
check(learntNoUp.tier === 'medium', `stored higher tier that failed before: ${learntNoUp.tier}`);
const otherGpu = chooseTier({ renderer: GPUS[6][0], ua: UA, dpr: 1, w: 1920, h: 1080, cores: 8, tiers: TIERS, stored: { gpu: 'something else', tier: 'low' } });
check(otherGpu.tier === 'high', `stored record of another GPU must be ignored: ${otherGpu.tier}`);
console.log(`  iPhone ${iphone.tier} k ${iphone.k} | iPad ${ipad.tier} | M1 retina ${retina.tier} k ${retina.k} | RTX 4K ${fourK.tier} k ${fourK.k} | 2 cores ${twoCore.tier}`);
console.log(`  (${retina.why})`);

console.log(`\ntuning: down above ${GOV_TUNING.downMs} ms (p80), up below ${GOV_TUNING.upMs} ms (p95), hold ${GOV_TUNING.holdMs} ms (median), floor k ${GOV_TUNING.kMin}`);
if (fails.length) { console.log(`\nFAILED (${fails.length}):\n  ` + fails.join('\n  ')); process.exit(1); }
console.log('\npf-gov-check: all assertions passed');
