// Renderer-free checks of the audio system's logic and of every synthesised buffer.
//   node --import ./tools/node-three.mjs tools/pa-audio-check.mjs
import assert from 'node:assert';
import { SOUNDS, SOUND_NAMES, renderSound, stats, SR } from '../src/systems/audio/dsp.js';
import * as L from '../src/systems/audio/logic.js';
import { T } from '../src/core/timeutil.js';

let fails = 0;
const ok = (c, msg) => { if (!c) { fails++; console.log('  FAIL ' + msg); } };

console.log('== synthesised buffers (mono, ' + SR + ' Hz) ==');
console.log('name             loop   dur s   peak    rms     dc        clip  ms');
let total = 0, bytes = 0;
for (const name of SOUND_NAMES) {
  const t0 = performance.now(), x = renderSound(name), ms = performance.now() - t0, s = stats(x);
  total += ms; bytes += x.length * 4;
  console.log(`${name.padEnd(16)} ${String(SOUNDS[name].loop).padEnd(5)} ${s.dur.toFixed(2).padStart(6)}  ${s.peak.toFixed(3)}  ${s.rms.toFixed(3)}  ${s.dc.toExponential(1).padStart(8)}  ${String(s.clipped).padStart(4)}  ${ms.toFixed(0)}`);
  ok(s.peak <= 0.95 && s.peak > 0.3, `${name}: peak ${s.peak}`);
  ok(s.clipped === 0, `${name}: clipped samples`);
  ok(Math.abs(s.dc) < 0.01, `${name}: DC ${s.dc}`);
  ok(s.rms > 0.01, `${name}: silent`);
  ok(x.every(Number.isFinite), `${name}: non-finite samples`);
  if (SOUNDS[name].loop) { let mx = 0; for (let i = 1; i < x.length; i++) mx = Math.max(mx, Math.abs(x[i] - x[i - 1])); ok(Math.abs(x[0] - x[x.length - 1]) <= mx * 1.05, `${name}: loop seam step ${Math.abs(x[0] - x[x.length - 1]).toFixed(3)} > largest in-loop step ${mx.toFixed(3)}`); }
  // determinism: a second render from scratch is bit-identical
  const y = SOUNDS[name].make(); let same = y.length === x.length; for (let i = 0; same && i < x.length; i += 97) same = x[i] === y[i];
  ok(same, `${name}: not deterministic`);
}
console.log(`total render ${total.toFixed(0)} ms, ${(bytes / 1048576).toFixed(1)} MB of samples`);

console.log('\n== acoustics ==');
for (const d of [50, 250, 1000, 2000, 5000, 10000]) console.log(`d ${String(d).padStart(5)} m  delay ${L.soundDelay(d).toFixed(2)} s  bomb gain ${L.gainAt(d, 380).toFixed(3)}  magazine gain ${L.gainAt(d, 2600).toFixed(3)}  cutoff ${L.airCutoff(d).toFixed(0)} Hz`);
ok(Math.abs(L.soundDelay(2000) - 5.83) < 0.01, 'an explosion 2 km away must be heard 5.83 s late');
ok(L.dopplerFactor(1, 0, 0, [100, 0, 0], null) > 1.4 && L.dopplerFactor(1, 0, 0, [-100, 0, 0], null) < 0.78, 'doppler approach / recede');
ok(Math.abs(L.dopplerFactor(1, 0, 0, [50, 0, 0], [50, 0, 0]) - 1) < 1e-9, 'no doppler when moving together');

console.log('\n== one-shot gate ==');
const tm = (o) => ({ playing: true, jumped: false, dSim: 0.016, scale: 1, ...o });
ok(L.oneShotsAllowed(tm({})), 'forward 1x'); ok(L.oneShotsAllowed(tm({ scale: 0.25 })), '0.25x'); ok(L.oneShotsAllowed(tm({ scale: 4 })), '4x');
ok(!L.oneShotsAllowed(tm({ scale: 8 })), 'time-lapse'); ok(!L.oneShotsAllowed(tm({ jumped: true })), 'seek'); ok(!L.oneShotsAllowed(tm({ dSim: -1 })), 'reverse');
ok(!L.oneShotsAllowed(tm({ playing: false })), 'paused'); ok(!L.oneShotsAllowed(tm({ scale: 0.1 })), 'bullet time');

console.log('\n== wabun Morse ==');
for (const ev of L.RADIO_EVENTS) {
  const tl = L.morseTimeline(ev.words, 17, ev.gap);
  console.log(`${ev.id.padEnd(16)} at ${ev.t} s  ${tl.segs.length} elements  ${tl.dur.toFixed(2)} s  unit ${(tl.unit * 1000).toFixed(0)} ms`);
  ok(tl.segs.every((s, i) => i === 0 || s[0] >= tl.segs[i - 1][0] + tl.segs[i - 1][1] + tl.unit * 0.99), 'elements overlap');
}
const to = L.morseTimeline([['to']], 20).segs.map((s) => (s[1] > 0.1 ? '-' : '.')).join('');
const ra = L.morseTimeline([['ra']], 20).segs.map((s) => (s[1] > 0.1 ? '-' : '.')).join('');
console.log(`to = ${to}   ra = ${ra}`);
ok(to === '..-..' && ra === '...', 'wabun to / ra');
ok(L.RADIO_EVENTS[0].t === T('07:49') && L.RADIO_EVENTS[1].t === T('07:53'), 'radio times 07:49 / 07:53 (research/chronology.md)');
ok(L.bellTimes(8).length === 8 && L.BELLS_T === T('08:00'), 'eight bells at 08:00');

console.log('\n== guns: deterministic schedules ==');
const act = () => 0.6;
const all = L.gunShots(1234, 0.25, act, 1000, 1600, []).slice();
let pieces = []; for (let t = 1000; t < 1600; t += 0.37) pieces = pieces.concat(L.gunShots(1234, 0.25, act, t, Math.min(1600, t + 0.37), []));
console.log(`5in site, rate 0.25/s, activity 0.6: ${all.length} shots in 600 s (expected ~90); split into frames: ${pieces.length}`);
ok(all.length === pieces.length && all.every((v, i) => v === pieces[i]), 'gun schedule depends on the frame windows');
ok(all.length > 60 && all.length < 120, 'gun rate');
const pops = L.flakPops(6, 0, 600, []);
console.log(`flak bed at 6 rounds/s far field: ${pops.length} pops in 600 s`);
ok(pops.length > 600 && pops.length < 1700, 'flak bed density');

console.log('\n== impacts ==');
for (const [k, s, sf] of [['bomb_hit', 1, 'ship'], ['bomb_hit', 2, 'ship'], ['bomb_ground', 1, 'ground'], ['bomb_water', 1, 'water'], ['torpedo_hit', 2.5, 'ship'], ['magazine_explosion', 40, 'ship'], ['aircraft_crash', 0.8, 'ground'], ['aircraft_crash', 0.8, 'water'], ['depth_charge', 1.5, 'water'], ['shell_splash', 0.08, 'water']]) {
  const m = L.impactSound(k, s, sf, k);
  console.log(`${k.padEnd(20)} size ${String(s).padEnd(4)} ${String(sf).padEnd(6)} -> ${m.buffer.padEnd(14)} gain ${m.gain.toFixed(2)} rate ${m.rate.toFixed(2)} d0 ${m.d0.toFixed(0)} m`);
  ok(!!SOUNDS[m.buffer], `${k}: unknown buffer ${m.buffer}`);
}
for (const g of Object.values(L.GUNS)) ok(!!SOUNDS[g.loop || g.buffer], 'gun buffer missing');

console.log('\n== engines ==');
for (const type of Object.keys(L.ENGINES)) { const e = L.engineParams(type, 'cruise', 85, 1); console.log(`${type.padEnd(8)} half order ${e.halfOrder.toFixed(1)} Hz  firing ${e.firingHz.toFixed(0)} Hz  blade pass ${e.bladeHz.toFixed(0)} Hz  x${e.n}`); ok(e.bladeHz > 40 && e.bladeHz < 140 && e.firingHz > 100 && e.firingHz < 320, type + ' engine frequencies'); }

console.log('\n== score ==');
for (const cue of L.CUE_NAMES) {
  let notes = 0, maxBar = 0, lo = 999, hi = 0; const insts = new Set();
  for (let b = 0; b < 64; b++) { const n = L.cueBar(cue, b); notes += n.length; maxBar = Math.max(maxBar, n.length); for (const x of n) { lo = Math.min(lo, x.midi); hi = Math.max(hi, x.midi); insts.add(x.inst); ok(x.beat >= 0 && x.beat < 4 && x.len > 0 && x.vel > 0 && x.vel <= 1 && Number.isFinite(x.midi), `${cue} bar ${b}: bad note`); } }
  const again = JSON.stringify(L.cueBar(cue, 17)) === JSON.stringify(L.cueBar(cue, 17));
  console.log(`${cue.padEnd(8)} ${L.CUES[cue].bpm} bpm  ${notes} notes / 64 bars  max ${maxBar} per bar  midi ${notes ? lo + '..' + hi : '-'}  ${[...insts].join(',')}`);
  ok(again, cue + ' not deterministic'); ok(cue === 'silence' ? notes === 0 : notes > 0, cue + ' note count');
}

console.log('\n== narration ==');
const line = 'At seven fifty-five the first bombs fell on the seaplane ramp at Ford Island.';
console.log(`rate for a 6 s window ${L.fitSpeechRate(line, 6).toFixed(2)}, 4 s ${L.fitSpeechRate(line, 4).toFixed(2)}, 12 s ${L.fitSpeechRate(line, 12).toFixed(2)}`);
ok(L.fitSpeechRate(line, 4) > L.fitSpeechRate(line, 6) && L.fitSpeechRate(line, 1) <= 1.4 && L.fitSpeechRate(line, 60) >= 0.8, 'speech rate fit');
const voices = [{ name: 'Zeta', lang: 'de-DE' }, { name: 'Samantha', lang: 'en-US', localService: true }, { name: 'Google UK English Male', lang: 'en-GB' }, { name: 'Albert', lang: 'en-US' }];
ok(L.pickVoice(voices).name === 'Google UK English Male' && L.pickVoice(voices.slice().reverse()).name === 'Google UK English Male' && L.pickVoice([{ name: 'x', lang: 'fr' }]) === null, 'voice choice is deterministic');

console.log('\n== ambience ==');
for (const [n, a] of [['harbor, 3 m', [3, true, 120, 0]], ['open sea, 5 m', [5, true, 9000, 6]], ['cockpit 3000 m', [3000, true, 9000, 90]], ['ashore 2 m', [2, false, 0, 1]]]) { const m = L.ambienceMix(...a); console.log(`${n.padEnd(16)} wash ${m.wash.toFixed(2)} lap ${m.lap.toFixed(2)} wind ${m.wind.toFixed(2)} @ ${m.windHz.toFixed(0)} Hz rush ${m.rush.toFixed(2)}`); }
ok(L.ambienceMix(3, true, 120, 0).lap > L.ambienceMix(5, true, 9000, 0).lap && L.ambienceMix(5, true, 9000, 0).wash > L.ambienceMix(3, true, 120, 0).wash, 'harbor laps, open sea washes');

console.log(fails ? `\n${fails} FAILED` : '\nall audio logic checks passed');
process.exit(fails ? 1 : 0);
