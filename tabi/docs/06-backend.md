# 06 · Backend: the small gateway (Supabase Edge Functions)

> **NOT IN SCOPE (approved 2026-12-01):** the traveller chose to keep the OpenAI key on their phone (BYOK). Do not build this. It is kept as the design to use if the app is ever shared. The `DirectGateway` in `02-architecture.md` is the one to build.

**Purpose:** keep the real OpenAI key (and optionally the Google REST key) off the phone, hand the phone short-lived tokens, and refuse abuse. It is **not** a generic proxy: every function builds its own upstream request from **server-owned prompts, schemas and model IDs**, so nobody who extracts the app's public URL/anon key can use it as a free LLM.
Required only for `GATEWAY=edge` (recommended). `GATEWAY=direct` (BYOK) skips all of this: the key lives in Keychain/Keystore and the phone calls OpenAI itself (single-user builds only).
Why Supabase: the traveller already has the Supabase connector attached to their Claude environment, so the implementing session may deploy with its tools (`deploy_edge_function`, `create_edge_function_secret`, `apply_migration`, `get_project_url`, `get_publishable_keys`) if present; otherwise they use the Supabase CLI. (Cloudflare Workers would also work: the logic below is plain Web-standard `fetch`.)

## 1. Functions (TypeScript on Deno; `backend/supabase/functions/<name>/index.ts`)

| Route | Request | What it does | Response |
|---|---|---|---|
| `POST /realtime-token` | `{ engine: "translate"\|"prompted", outputs: ["ja","en"], noiseReduction: "near_field"\|"far_field", transcription: boolean }` | verify JWT + device binding; rate-limit; read model IDs from `config`; for `translate` call `POST https://api.openai.com/v1/realtime/translations/client_secrets` once **per requested output language** with `{"expires_after":{"anchor":"created_at","seconds":600},"session":{"model":<TRANSLATE_MODEL>,"audio":{"input":{"transcription":{"model":<SOURCE_TRANSCRIBE_MODEL>}\|omitted,"noise_reduction":{"type":…}},"output":{"language":<lang>}}}}`; for `prompted` call `POST /v1/realtime/client_secrets` with the server-owned instructions (05 §2) | `{ secrets: [{ output, value, expiresAt }], serverTime }` (**never** the account key, never the full upstream body) |
| `POST /vision` | multipart or JSON `{ imageB64 (JPEG, ≤ 1.5 MB), mode, ocrHints[], allergies[], city }` | validates size/type; builds the Responses request (05 §3: instructions, strict schema, `store:false`, `stream:true`, `safety_identifier = sha256(deviceId)`); streams SSE back; records usage from `response.completed` | SSE passthrough of `response.output_text.delta` + a final `{usage}` event |
| `POST /extract` | `{ window: [{lang, speaker, text}] (≤ 600 chars), context, previousSteps? }` | builds the extraction request (05 §4); returns the parsed JSON | `{ places, directions }` |
| `POST /reading` | `{ texts: string[] (≤ 8, ≤ 80 chars each) }` | romaji via `EXTRACT_MODEL` | `{ romaji: string[] }` |
| `GET /config` | – | returns model IDs, pricing constants (dated), feature flags (`transitInApp`, `killSwitch`), `minAppVersion`; `Cache-Control: max-age=600` | JSON |
| `POST /places` and `/routes` *(only if `GOOGLE_REST_MODE=proxy`)* | allow-listed operations: autocomplete, details, nearby, text search, computeRoutes WALK | forwards with the REST key, **fixing the field masks server-side** (clients cannot widen them) and the travel mode to WALK | upstream JSON |

All functions: `verify_jwt = true` (Supabase anonymous sign-in on the phone, `signInAnonymously()`), CORS closed (mobile only), JSON logs with **no request bodies, no transcripts, no images**, only `{route, deviceHash, status, ms, bytesIn, bytesOut}`.

## 2. Access control
1. **Invite code (once per device):** the app sends `x-tabi-invite: <code>` on the first call. The function hashes it with a pepper (`SHA-256(pepper ‖ code)`), looks it up in `invites` (`active`, `max_devices`), and **binds** `devices.invite_id = invite.id`. Later calls need only the JWT. Comparison via hash lookup (no early-exit string compare). Wrong code → `401 {error:"invite_required"}`; unbound device → same.
2. **Why anonymous auth alone is not enough:** anyone can extract the project URL and anon key from the app and call `signInAnonymously()`. The invite binding is what makes tokens scarce.
3. **Revocation:** set `invites.active=false` or `devices.banned=true`; takes effect on the next call.
4. **Limits (defaults in `config`, per device):** `realtime-token`: ≤ 30 mints/hour and ≤ 150/day (a secret may create several sessions, so reconnects are cheap and rarely mint); TTL clamped to ≤ 600 s; `vision`: ≤ 60 calls/day and ≤ $1.00/day estimated; `extract`/`reading`: ≤ 600 calls/day and ≤ $0.25/day. A global `killSwitch` flag returns `503 {error:"paused"}` from every function.
5. **What the server cannot do:** it cannot see realtime audio minutes (audio flows phone → OpenAI). **Set a monthly spend limit and alerts on the OpenAI project** (RUNBOOK step 1). Optionally restrict the project's allowed models in the OpenAI dashboard **[U: confirm the setting exists]**.

## 3. Schema (`backend/supabase/migrations/0001_gateway.sql`)
```sql
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique,            -- sha256(pepper || code), hex
  label text, active boolean not null default true,
  max_devices int not null default 3, created_at timestamptz not null default now());
create table public.devices (
  id uuid primary key,                       -- = auth.uid() of the anonymous user
  invite_id uuid references public.invites(id), banned boolean not null default false,
  created_at timestamptz not null default now(), last_seen_at timestamptz);
create table public.mint_log (id bigserial primary key, device_id uuid not null references public.devices(id), at timestamptz not null default now(), engine text not null);
create index on public.mint_log (device_id, at desc);
create table public.usage_server (
  id bigserial primary key, device_id uuid not null references public.devices(id), day date not null default (now() at time zone 'utc')::date,
  kind text not null check (kind in ('vision','extract','reading')), model text, in_tokens int not null default 0, out_tokens int not null default 0, cost_usd_micros bigint not null default 0);
create index on public.usage_server (device_id, day);
create table public.config (key text primary key, value jsonb not null, updated_at timestamptz not null default now());
alter table public.invites enable row level security;  alter table public.devices enable row level security;
alter table public.mint_log enable row level security; alter table public.usage_server enable row level security; alter table public.config enable row level security;
-- No policies: anon/authenticated roles can read/write nothing; Edge functions use the service role. (Run the Supabase security advisor after applying.)
insert into public.config(key, value) values
 ('models', '{"translate":"gpt-realtime-translate","sourceTranscribe":"gpt-realtime-whisper","prompted":"gpt-realtime-2.1-mini","vision":"gpt-6-luna","extract":"gpt-6-luna"}'),
 ('limits', '{"mintPerHour":30,"mintPerDay":150,"visionPerDay":60,"visionUsdPerDay":1.0,"extractPerDay":600,"extractUsdPerDay":0.25}'),
 ('flags',  '{"transitInApp":false,"killSwitch":false,"minAppVersion":"1.0.0"}');
```
Create the first invite with SQL run by the traveller: `insert into invites(code_hash,label) values (encode(digest('<pepper>'||'<code>','sha256'),'hex'),'me');` (requires `pgcrypto`); put the pepper in the function secret `TABI_PEPPER`.

## 4. Secrets and configuration
Function secrets: `OPENAI_API_KEY` (a **dedicated OpenAI project key**), `TABI_PEPPER`, optional `GOOGLE_REST_KEY`. The service-role key is injected by Supabase. Nothing secret is ever committed (CI secrets check); the phone gets only `SUPABASE_URL` + the anon/publishable key.

## 5. Skeleton (`realtime-token`), for orientation only
```ts
// functions/realtime-token/index.ts  (Deno). Pure logic lives in ../_shared/*.ts and is unit-tested in Node with vitest.
import { createClient } from 'npm:@supabase/supabase-js@2';
Deno.serve(async (req) => {
  const ctx = await authenticate(req);                   // verifies JWT, invite binding, banned, killSwitch → throws HttpError(401|403|503)
  const body = parseMintBody(await req.json());          // validates engine/outputs/noiseReduction (allow-list), clamps TTL
  await enforceMintLimits(ctx.supabase, ctx.deviceId);   // counts mint_log, throws HttpError(429)
  const models = await loadModels(ctx.supabase);
  const secrets = await Promise.all(body.outputs.map((lang) => mintTranslationSecret(models, lang, body)));
  await ctx.supabase.from('mint_log').insert({ device_id: ctx.deviceId, engine: body.engine });
  return Response.json({ secrets, serverTime: Date.now() });   // value + expiresAt only
});
```
`mintTranslationSecret` posts to `https://api.openai.com/v1/realtime/translations/client_secrets` with `Authorization: Bearer ${Deno.env.get('OPENAI_API_KEY')}` and returns `{ output: lang, value, expiresAt }`; map upstream `4xx/5xx` to `502 {error:"upstream", code}` without leaking bodies.

## 6. Testing without Deno (the build sandbox cannot install Deno)
Put all decision logic in `_shared/` using only Web-standard APIs (`fetch`, `crypto.subtle`, `Request`/`Response`); test with **vitest in Node** (`npm` registry is reachable): invite hashing, limit maths, body validation, SSE passthrough, cost estimation from usage objects, error mapping. The thin Deno handlers are verified by the traveller (or by a session that has the Supabase tools) with `curl` smoke tests documented in `RUNBOOK.md`:
`curl -X POST $URL/functions/v1/realtime-token -H "Authorization: Bearer $ANON_JWT" -H "x-tabi-invite: $CODE" -d '{"engine":"translate","outputs":["ja"],"noiseReduction":"far_field","transcription":true}'` → expect `{secrets:[{output:"ja",value:"ek_…"}]}`.

## 7. Client contract (`EdgeGateway`)
`GET /config` at launch (cache 10 min; fall back to compiled defaults), `mintRealtime(...)`, `vision(image, meta) → Stream<VisionEvent>`, `extract(window) → Insights`, `reading(texts)`. Errors map to `AppFailure`: 401 `invite_required` → Settings → Connection; 403 → "This device is blocked"; 429 → "Daily limit reached" (with which limit); 503 `paused` → "The service is paused"; 502 → retry once with backoff. `DirectGateway` implements the same interface by calling OpenAI directly with the BYOK key (and the same prompts/schemas from `core/ai/`).

## 8. Security checklist (M7 gate)
No secrets in repo/history/binary; invite code required for first mint; wrong/absent code ⇒ 401; banned ⇒ 403; limits enforced (tested by scripted calls); function logs contain no bodies; RLS enabled with no policies on every table; anon key cannot read any table; kill switch works; OpenAI project has a monthly limit; Supabase security advisor clean.
