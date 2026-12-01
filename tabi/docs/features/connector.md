# Feature spec · CONN (the Connector: translator ⇄ map) — P0

Module `features/connector` (orchestration only; no UI of its own except the Suggestions inbox). Depends on `talk`, `lens`, `map`, `core/ai/insight`, `core/geo`.
**Principle:** the interpreter stays a pure translator. Extraction runs as a *separate*, cheap, text-only call on finished transcripts, so the voice model is never given tools or asked to "also do" anything.

## 1. What it does

| Direction | Trigger | Result |
|---|---|---|
| **Talk → Map: recommendation** | A local says "渋谷の一蘭がおいしいですよ" | Chip "📍 Ichiran Shibuya · Add" → saved to *Recommended by locals* with the quote, time and where it was heard |
| **Talk → Map: destination** | The traveller says "How do I get to Tokyo Station?" | Destination resolved → "Tokyo Station · Route ▸" |
| **Talk → Map: local directions** | A local explains the way | **Directions card** (numbered steps, turn icons, JA original + EN) → *Follow*, *Show in Japanese*, pin destination, cross-check against Maps route |
| **Lens → Map** | Enhance finds an address / business name on a flyer, card, sign | Chip "📍 Add to map" |
| **Map → Talk: Ask a local** | Place card → *Ask a local* | Big Japanese request card + audio, then Talk opens in *Directions* context with the destination pinned |

## 2. Pipeline

```
InterpreterClient ─▶ BubbleAssembler (from stream deltas) ─▶ closed TalkBubble (source text + translation)
        └─▶ ConnectorService.onBubbleClosed()
              1 gate     setting on · consent · online · daily cap ok · bubble source ≥ 4 chars · not a greeting
              2 prefilter trigger-word check (§3) — skipped in Directions context
              3 window   last ≤4 closed bubbles (≤ 600 chars) as [JA]/[EN] lines tagged (you)/(them) + context {city, lat/lng, destination?, localTime, previousSteps?}   debounce 600 ms
              4 extract  InsightExtractor (EXTRACT_MODEL, strict JSON schema; 05 §4)  → List<Insight>   — always run on the SOURCE transcript (Japanese script): the interpreter may garble names in its translation
              5 resolve  PlaceResolver (Places Text Search w/ location bias) → candidates + match score
              6 combine  score = extractorConfidence × matchScore;  ≥0.60 suggest · 0.35–0.60 "Maybe" (needs pick) · <0.35 drop
              7 dedupe   same googlePlaceId, or normalised name within 30 min → merge, keep best confidence
              8 persist  suggestions / local_directions  →  Stream<List<Suggestion>>  →  UI
```
Runs in a background isolate-safe service; **never blocks or delays translation** (separate network call, own error handling, no UI exceptions).

## 3. Prefilter (saves cost)
Run the extractor only if the turn text matches at least one trigger: JP `駅|行き|行く|行って|まっすぐ|左|右|信号|交差点|角|橋|曲がっ|方面|近く|あそこ|向こう|突き当たり|階|出口|おすすめ|オススメ|美味しい|おいしい|有名|店|寺|神社|公園|美術館|城|温泉|ラーメン|寿司`
or EN `station|turn|left|right|straight|block|corner|recommend|try|should|famous|restaurant|temple|shrine|park|museum|castle|how do I get|where is|near`.
In *Directions* context, never skip. Keep the lists in `assets/destinations/japan/connector_triggers.json` so they can be tuned without code changes.

## 4. Suggestion UX

* **Inline in Talk:** a chip under the originating bubble: `📍 Ichiran Shibuya · [Add] [✕]`. After Add: `✓ Saved to Recommended by locals · View on map`. Snackbar with **Undo** for 6 s.
* **Map:** banner at the top ("2 new places from conversations") → sheet with cards (mini-map, name EN/JA, address, quote, distance, [Add] [Dismiss]).
* **Today:** *Suggestions* card (swipeable); **Settings → Connector:** Place detection (on) · Auto-add when confidence ≥ 0.8 (off) · "Only in Food/Directions contexts" (off).
* **Disambiguation:** if ≥ 2 candidates are within 0.15 score of each other, the chip becomes "Which one? ▸" → a 2–3 option picker (name, address, distance, rating).
* **Provenance** is always shown on the card and stored: Japanese quote, English translation, time, coarse location ("near Shibuya Station"), and who said it (local / traveller).
* Pending suggestions expire after 24 h. Dismissed ones are remembered (don't re-suggest the same place for 24 h).
* **Unresolvable** (Places finds nothing): card says "Couldn't find it on the map" with **Search manually** (opens Map search pre-filled with the Japanese name).
* Chains and generic landmarks (e.g., "the 7-Eleven on the corner") are **not** turned into suggestions; they remain text inside a Directions card.

## 5. Local directions capture

`DirectionsInsight { destNameJa/En, steps[{n, ja, en, turn, distM, landmarkJa/En}], confidence, quote }`.

* Steps accumulate while the same explanation continues (merge window 90 s, same context): the extractor receives `previousSteps` and returns the *full revised list* so corrections ("あ、違う、右です" — "Oh no, it's right") replace earlier steps.
* **Directions card** (inline in Talk and under *Map → place → Directions from a local*):
  numbered steps with arrows (←/→/↑/↶) and distances; footer buttons **Follow**, **Show in Japanese**, **Route in Maps**, **Save**.
* **Show in Japanese:** full-screen confirmation sentence + the steps in Japanese ("こういうことですか？ ①まっすぐ ②二つ目の信号を左 ③右側です" ) so the local can confirm the traveller understood.
* **Cross-check:** if the destination resolved, call Routes API (walk) and show "Google Maps says 9 min · 650 m" beside the local's estimate; flag a mismatch > 2× ("The directions you heard may not match — double-check").
* **Follow mode** (`/directions/:id`): one big step at a time (arrow, English instruction, Japanese small), "Next ▶" and swipe; optional TTS read-out; if `distM` present and location is available, show a thin progress bar by distance walked since the step began; wake lock on; "I'm lost → Ask again" returns to Talk (Directions) with the destination pinned.
* Saved to `local_directions`; status `new → following → done`; Map pins the destination with a "Directions from a local" badge.

## 6. Map → Talk: "Ask a local"
`AskLocalSheet(place)` content (generated from the pack + place JA name; all phrases are **hand-verified static templates**, not model output):

1. すみません、**{名前}**への行き方を教えていただけますか。 *Excuse me, could you tell me how to get to {name}?*
2. **{名前}**はここから歩いて行けますか。 *Can I walk to {name} from here?*
3. **{名前}**の一番近い駅はどこですか。 *Which station is closest to {name}?*
4. この場所へ行きたいです。（地図を見せる） *I want to go here.* (shows the place card in Japanese full-screen)

Big text, romaji line, ▶ plays TTS, "Show to someone" opens `/show/text`. Primary button **Start interpreter** → `tabi://talk?context=directions&dest=<placeId>`.
Talk then seeds the Connector window with `{destination}` so the extractor can attach steps to it, and the interpreter's context hint says "The traveller is asking for directions to {name}".

## 7. Lens → Map
`VisionTranslator` returns items of `kind: "address" | "place_name"`; the Lens result sheet shows "📍 Add to map" which goes through the same `PlaceResolver` and suggestion card (source = `lens`, quote = the original text).

## 8. Interfaces (Dart)

```dart
abstract interface class InsightExtractor {
  Future<List<Insight>> extract(ExtractionWindow window);
}
class ExtractionWindow { final List<BubbleText> bubbles; final ExtractContext ctx; final List<DirectionStep>? previousSteps; }
class ExtractContext { final String city; final LatLng? here; final PlaceRef? destination; final String localTimeIso; final TalkContext talkContext; }

abstract interface class PlaceResolver {
  Future<List<ResolvedCandidate>> resolve(PlaceInsight p, {required LatLng bias, double radiusM = 8000});
}
class Suggestion { final String id; final SuggestionKind kind; final Insight insight; final List<ResolvedCandidate> candidates;
                   final double score; final SuggestionStatus status; final String? quoteJa, quoteEn; final DateTime createdAt; }
abstract interface class SuggestionRepository {
  Stream<List<Suggestion>> watchPending();
  Future<PlaceId> accept(String suggestionId, {String? candidateId, String listSystemKey = 'locals'});
  Future<void> dismiss(String id);
  Future<void> undoAccept(String id);
}
```

## 9. Privacy, cost, failure
* Sends **transcript text only** (no audio, no photos, no precise coordinates — pass the *city* and a coarse 2-decimal lat/lng only if "use location for place detection" is on) to the text model; honoured by the Settings toggle; logged in `usage_ledger`.
* Cost guard: prefilter + 600 ms debounce + cheapest adequate model (`EXTRACT_MODEL`, ≈ $0.0001–0.0003 per call **[P]**); hard cap N extractions/hour (default 120); skipped when the daily cap is reached.
* **Dependency on source transcripts:** the Connector reads the interpreter's *source-language* text, so `audio.input.transcription` must stay enabled (≈ $0.017/min per transcribed stream **[P]**). If the traveller turns transcripts off to save money, place detection falls back to the translated text only (names may be garbled) and the setting shows a warning.
* Offline: queue ≤ 10 windows for ≤ 10 min; run when online; otherwise drop silently. Extractor/JSON errors are logged, never shown.

## 10. Acceptance (with mocks) and evals
1. Mock scenario *recommendation*: after the final "them" turn, a suggestion for *Ichiran Shibuya* appears in Talk, Map banner and Today; Add → place saved in `locals` with quote and `source=talk`; Undo removes it.
2. Mock scenario *directions*: three steps appear and update when the speaker corrects one; *Follow* walks through them; destination pinned.
3. Dedup: the same place mentioned twice within 30 min yields one suggestion.
4. Chains/generic landmarks never produce place suggestions.
5. **Gold set (manual eval, real model):** 30 utterances (15 JA, 15 EN) in `test/fixtures/connector/gold.json` with expected insights; target ≥ 90% precision on place suggestions at the 0.60 threshold and ≥ 85% step recall.
