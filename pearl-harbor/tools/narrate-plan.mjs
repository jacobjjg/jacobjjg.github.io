#!/usr/bin/env node
// What has to be generated, and the bookkeeping that keeps a line from being generated twice.
// Reads lines.json (run narrate-lines.mjs first) and the ledger state.json.
//
//   node tools/narrate-plan.mjs                     summary: recorded / to link / pending / to generate, characters and credits
//   node tools/narrate-plan.mjs --sync              link recordings to renumbered line ids; take lines whose text changed, and ids that
//                                                   no longer exist, out of the manifest (they fall back to speech synthesis until recorded)
//   node tools/narrate-plan.mjs --next 8 [--json]   the next lines to generate: never one that is recorded or has a generation pending
//        --respoken          also lines whose text is recorded but whose pronunciation override was edited since
//        --rerecord a,b      these line ids although they are recorded (a take that turned out bad) - the only ways to pay twice
//   node tools/narrate-plan.mjs --started ID --flow F --sessions S1[,S2] [--node N] [--rerecord]
//                                                   record that a generation was started: run it the moment the generation call
//                                                   returns, before polling, so an interrupted session polls instead of paying again
//   node tools/narrate-plan.mjs --failed ID         forget a pending generation the status call reported as failed
//   node tools/narrate-plan.mjs --prune             delete recordings no line of the current script uses (they could no longer be re-linked)
import fs from 'node:fs';
import path from 'node:path';
import { DIR, flag, val, die, loadVoice, loadLines, loadState, saveState, loadManifest, saveManifest, findTake, linkLine } from './narrate-lib.mjs';

const voice = loadVoice(), L = loadLines(), state = loadState(), manifest = loadManifest();
const byId = new Map(L.lines.map((l) => [l.id, l]));
if (L.voice && (L.voice.voiceId !== voice.voiceId || L.voice.model !== voice.model)) die('lines.json was written for another voice or model: run narrate-lines.mjs again');

/** ok | link | respoken | pending | todo  (+ stale: the manifest still plays a recording of older text for this id) */
function classify(line) {
  const found = findTake(state, line, voice), cur = state.lines[line.id], inManifest = manifest.files[line.id];
  const stale = !!inManifest && (!found || found.take.file !== (typeof inManifest === 'string' ? inManifest : inManifest.file));
  if (found) {
    const linked = cur && cur.take === found.key && !stale && !!inManifest;
    return { status: !linked ? 'link' : found.exact ? 'ok' : 'respoken', found, stale };
  }
  if (state.pending[line.take]) return { status: 'pending', pending: state.pending[line.take], stale };
  return { status: 'todo', stale };
}

// ---- --started / --failed -----------------------------------------------------------------------------------------
if (val('started')) {
  const line = byId.get(val('started')) || die(`no line ${val('started')} in lines.json`);
  const flowId = val('flow') || die('--started needs --flow'), sessions = (val('sessions') || val('session') || '').split(',').filter(Boolean);
  if (!sessions.length) die('--started needs --sessions');
  const c = classify(line);
  if (c.found && c.found.exact && !flag('rerecord')) die(`${line.id} is already recorded (${c.found.take.file}); nothing to start (--rerecord if it is being recorded again on purpose)`);
  if (state.pending[line.take]) die(`${line.id} already has a pending generation: flow ${state.pending[line.take].flowId}, sessions ${state.pending[line.take].sessions.join(',')} - poll that one`);
  state.pending[line.take] = { id: line.id, textHash: line.textHash, flowId, sessions, nodeId: val('node') || null, chars: line.spokenChars, at: new Date().toISOString() };
  saveState(state);
  console.log(`pending: ${line.id} (take ${line.take}) flow ${flowId} sessions ${sessions.join(',')}`);
  process.exit(0);
}
if (val('failed')) {
  const line = byId.get(val('failed')) || die(`no line ${val('failed')} in lines.json`);
  if (!state.pending[line.take]) die(`${line.id} has no pending generation`);
  delete state.pending[line.take]; saveState(state);
  console.log(`cleared the pending generation of ${line.id}`);
  process.exit(0);
}

// ---- --sync ---------------------------------------------------------------------------------------------------------
if (flag('sync')) {
  let linked = 0, dropped = 0;
  for (const line of L.lines) {
    const c = classify(line);
    if (c.found && (c.status === 'link' || c.stale)) { linkLine(state, manifest, line, c.found.key); linked += 1; console.log(`linked   ${line.id} -> ${c.found.take.file}${c.found.exact ? '' : ' (older pronunciation)'}`); }
    else if (c.found) linkLine(state, manifest, line, c.found.key);           // refresh slot / overrun after a re-timing
    else if (c.stale || state.lines[line.id]) { delete manifest.files[line.id]; delete state.lines[line.id]; dropped += 1; console.log(`dropped  ${line.id}: its text changed and has not been recorded`); }
  }
  for (const id of Object.keys(manifest.files)) if (!byId.has(id)) { delete manifest.files[id]; dropped += 1; console.log(`dropped  ${id}: no such line any more`); }
  for (const id of Object.keys(state.lines)) if (!byId.has(id)) delete state.lines[id];
  for (const [key, p] of Object.entries(state.pending)) if (state.takes[key]) delete state.pending[key];
  state.voice = { voiceId: voice.voiceId, voiceName: voice.voiceName, model: voice.model, flowId: voice.flowId || null };
  saveState(state);
  if (Object.keys(manifest.files).length || fs.existsSync(path.join(DIR, 'manifest.json'))) saveManifest(manifest);
  console.log(`sync: ${linked} linked, ${dropped} dropped`);
}

// ---- --prune --------------------------------------------------------------------------------------------------------
if (flag('prune')) {
  const used = new Set(L.lines.map((l) => { const f = findTake(state, l, voice); return f ? f.key : null; }));
  for (const [key, t] of Object.entries(state.takes)) {
    if (used.has(key)) continue;
    const f = path.join(DIR, t.file);
    if (fs.existsSync(f)) fs.unlinkSync(f);
    delete state.takes[key];
    console.log(`pruned   ${t.file} (${JSON.stringify(t.spoken.slice(0, 50))}...)`);
  }
  saveState(state);
}

// ---- summary / --next -------------------------------------------------------------------------------------------------
const rows = L.lines.map((line) => ({ line, ...classify(line) }));
const count = (s) => rows.filter((r) => r.status === s).length;
const todo = rows.filter((r) => r.status === 'todo'), chars = todo.reduce((a, r) => a + r.line.spokenChars, 0);
const rerecord = new Set((val('rerecord') || '').split(',').filter(Boolean));
for (const id of rerecord) if (!byId.has(id)) die(`--rerecord: no line ${id}`);

if (val('next') != null) {
  const n = Math.max(1, +val('next') || 1);
  const pick = rows.filter((r) => !state.pending[r.line.take] && (r.status === 'todo' || (flag('respoken') && r.status === 'respoken') || (rerecord.has(r.line.id) && r.status !== 'pending'))).slice(0, n);
  const jobs = pick.map((r) => ({ id: r.line.id, take: r.line.take, chars: r.line.spokenChars, flow_id: voice.flowId || null, model_id: voice.model, voice_id: voice.voiceId, generations_count: voice.takes, prompt: r.line.spoken, ...(r.status !== 'todo' ? { paysAgain: r.status } : {}) }));
  if (flag('json')) console.log(JSON.stringify(jobs, null, 1));
  else for (const j of jobs) console.log(`${j.id}  ${String(j.chars).padStart(4)} chars${j.paysAgain ? '  (PAYS AGAIN: ' + j.paysAgain + ')' : ''}\n  ${j.prompt}`);
  if (!jobs.length) console.error('nothing left to generate');
  process.exit(0);
}

console.log(`${L.lines.length} lines: ${count('ok')} recorded, ${count('respoken')} recorded with an older pronunciation, ${count('link')} to link (run --sync), ${count('pending')} pending, ${count('todo')} to generate`);
console.log(`to generate: ${chars} characters = about ${Math.ceil(chars * voice.creditsPerChar * voice.takes)} credits (${voice.model}, ${voice.takes} take per line)`);
const stale = rows.filter((r) => r.stale && r.status !== 'link');
if (stale.length) console.log(`stale in the manifest (text changed; --sync removes them): ${stale.map((r) => r.line.id).join(' ')}`);
for (const r of rows.filter((x) => x.status === 'pending')) console.log(`pending  ${r.line.id}: flow ${r.pending.flowId} sessions ${r.pending.sessions.join(',')} since ${r.pending.at} - poll it, do not generate`);
for (const r of rows.filter((x) => x.status === 'respoken')) console.log(`respoken ${r.line.id}: recorded as ${JSON.stringify(r.found.take.spoken)}`);
