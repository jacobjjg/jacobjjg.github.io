# 03 · Data model (drift / SQLite)

Single database `tabi.db` (`drift`, `schemaVersion` starts at 1). IDs are UUIDv4 strings. Timestamps are UTC ms ints (`DateTimeColumn`);
trip-local "days" are `YYYY-MM-DD` strings in the destination timezone (`Asia/Tokyo` for Japan). Money is **integer minor units** + currency code
(JPY has 0 decimals, so ¥1,980 → `1980`; USD $13.03 → `1303`). FX rates are stored as decimal **strings**.
Every migration ships with a `drift_dev` migration test. Soft-delete (`deletedAt`) for user-created rows so "Undo" is trivial.

## Tables

### Trip
| Table | Columns (type) | Notes |
|---|---|---|
| `trips` | `id` PK, `name`, `destinationId` ('japan'), `startDate?`, `endDate?`, `homeCurrency` ('USD'), `userLanguage` ('en'), `dailyBudgetMinor?`, `totalBudgetMinor?`, `cashOnHandJpy` int default 0, `isActive` bool, `createdAt`, `updatedAt` | one active trip at a time |
| `reservations` | `id`, `tripId` FK, `kind` (flight/hotel/train/restaurant/activity/other), `title`, `confirmation?`, `startAt?`, `endAt?`, `tz?`, `placeId?` FK, `address?`, `notes?`, `qrPayload?`, `createdAt`, `deletedAt?` | hotel reservation with `placeId` ⇒ lodging for "Take me home" on dates in range |
| `attachments` | `id`, `reservationId?` FK, `kind` (image/pdf/other), `displayName`, `localPath`, `mime`, `bytes`, `createdAt` | files copied into app sandbox; **excluded from cloud backup** by default |
| `itinerary_items` | `id`, `tripId` FK, `day` (YYYY-MM-DD), `startMin?` (minutes after midnight), `durationMin?`, `kind` (visit/meal/transit/lodging/reservation/free), `title`, `placeId?` FK, `reservationId?` FK, `note?`, `sortOrder`, `travelFromPrevMin?`, `travelMode?`, `leaveByReminder` bool, `createdAt`, `deletedAt?` | travel time cached from Routes (kv_cache key `route:<from>:<to>:<mode>`) |
| `checklist_items` | `id`, `tripId`, `group` (pre_trip/daily/packing), `title`, `done`, `sortOrder`, `custom` bool | seeded from `checklists.json` |

### Places and the Connector
| Table | Columns | Notes |
|---|---|---|
| `places` | `id` PK, `googlePlaceId?` (unique), `placeIdCheckedAt?`, **`userTitle`** (the traveller's label; prefilled from the English display name at save time and editable), `kind` (restaurant/cafe/bar/shop/station/temple_shrine/park/museum/hotel/attraction/konbini/atm/other), `userNote?`, `status` (want/planned/visited/skipped), `source` (search/talk/lens/manual/import), `sourceQuoteJa?`, `sourceQuoteEn?`, `sourceAt?`, `sourceLat?`, `sourceLng?`, `userPinLat?`, `userPinLng?` (only if the traveller dropped a pin), **offline card (user-created)**: `cardNameJa?`, `cardAddressJa?`, `cardPostalCode?`, `cardPhone?`, `cardNameEn?`, `cardAddressEn?`, `cardCreatedAt?`, `createdAt`, `updatedAt`, `deletedAt?` | **No other Google-derived content is stored here.** Names/addresses/hours/ratings are fetched live and held in memory; coordinates live in `google_cache` |
| `google_cache` | `googlePlaceId` PK, `lat`, `lng`, `fetchedAt` | **volatile**: Places coordinates may be cached for at most 30 consecutive days, so purge at 29 (`PlaceContentJanitor`); never exported, never synced |
| `place_lists` | `id`, `name`, `iconKey`, `colorToken`, `sortOrder`, `isSystem`, `systemKey?` (want/locals/food/hotels/shopping/photo) | system lists seeded on first run; **Recommended by locals** = `locals` |
| `place_list_entries` | `listId` FK, `placeId` FK, `sortOrder`, `addedAt` — PK(`listId`,`placeId`) | a place may be in many lists |
| `suggestions` | `id`, `kind` (place/directions), `payloadJson` (an `Insight`), `bubbleId?` FK, `confidence` real, `status` (pending/accepted/dismissed/expired), `createdAt`, `resolvedAt?`, `resolvedPlaceId?` | pending suggestions expire after 24 h |
| `local_directions` | `id`, `tripId`, `destPlaceId?`, `destNameJa?`, `destNameEn?`, `quoteJa?`, `quoteEn?`, `stepsJson`, `status` (new/following/done/dismissed), `followIndex` int, `sourceLat?`, `sourceLng?`, `createdAt` | `stepsJson`: `[{n, ja, en, turn?: straight/left/right/u_turn, distM?, landmarkJa?, landmarkEn?, done}]` |

### Talk, Lens, Phrases
| Table | Columns | Notes |
|---|---|---|
| `talk_sessions` | `id`, `startedAt`, `endedAt?`, `context` (general/food/directions/shopping/hotel/medical/transport), `destPlaceId?`, `mode` (auto/hold/listen), `topology` (dual/flip/listen/prompted), `engine` (translate/prompted), `layout`, `streamSeconds` int, `costUsdMicros` | |
| `talk_bubbles` | `id`, `sessionId` FK, `speaker` (you/them), `srcLang?`, `srcText`, `dstText`, `romaji?`, `startedAt`, `endedAt`, `favorited`, `lat?`, `lng?`, `reported` bool | one row per closed bubble (assembled from stream deltas); **no audio is stored** unless the user enables "keep recordings" (P2) |
| `lens_captures` | `id`, `mode` (live/snap/menu/prices/label), `createdAt`, `thumbPath`, `imagePath?`, `ocrJson?`, `onDeviceJson?`, `enhancedJson?`, `kind?` (sign/menu/label/medicine/receipt/other), `lat?`, `lng?`, `placeId?` | full image kept only if the user taps Save (default: thumbnail + text only) |
| `phrases` | `id`, `category`, `ja`, `romaji`, `en`, `notes?`, `custom` bool, `favorite`, `sortOrder`, `usedCount`, `lastUsedAt?` | seeded from `content/phrases.seed.json` (shipped as `assets/destinations/japan/phrases.json`); favourites from Talk are inserted as `custom` |
| `order_cart_items` | `id`, `captureId?`, `nameJa`, `nameEn`, `priceJpy?`, `qty`, `note?`, `tags` | the Lens **Order card** basket; cleared after "Done" |

### Money
| Table | Columns | Notes |
|---|---|---|
| `expenses` | `id`, `tripId`, `amountJpy` int, `amountHomeMinor` int, `fxRate` text, `fxAsOf`, `category` (food/transport/lodging/shopping/sights/cash_out/other), `method` (cash/card/ic/qr/other), `note?`, `placeId?`, `attachmentId?`, `isCashWithdrawal` bool, `spentAt`, `createdAt`, `deletedAt?` | cash-on-hand = Σ(cash_out) − Σ(cash spends) + opening |
| `fx_rates` | `base`, `quote`, `rate` text, `asOf`, `fetchedAt`, `source` — PK(`base`,`quote`) | last good rate per pair; never deleted |

### Plumbing
| Table | Columns | Notes |
|---|---|---|
| `usage_ledger` | `id`, `ts`, `kind` (translate/translate_source/prompted_realtime/vision/extract/reading), `model`, `inTokens`, `outTokens`, `streamSeconds`, `costUsdMicros`, `ok` | feeds Settings → Usage & cost and the daily cap (prices in `core/ai/pricing.dart`, 05 §6) |
| `kv_cache` | `key` PK, `valueJson`, `expiresAt` | weather, nearby results, route summaries, FX meta |

## Indexes
`places(googlePlaceId)`, `places(status)`, `place_list_entries(placeId)`, `itinerary_items(tripId, day, sortOrder)`,
`talk_bubbles(sessionId, startedAt)`, `google_cache(fetchedAt)`, `expenses(tripId, spentAt)`, `suggestions(status, createdAt)`, `kv_cache(expiresAt)`.
Optional FTS5 table over `talk_bubbles.srcText/dstText` and `phrases` for search.

## Rules enforced in code (with tests)

1. **Google content rules** (policy text and nuance: `features/map.md` §5). Persist indefinitely: `googlePlaceId`, the traveller's own text (title, notes, tags, status, lists, order, pins they dropped, offline cards, source quotes).
   Cache for at most **29 days**: Places `lat/lng` in `google_cache`. `PlaceContentJanitor` (app start + daily while open + before every map render) deletes rows with `fetchedAt` older than 29 days and refreshes visible ones by `googlePlaceId` when online
   (`GET places/{id}` with mask `id,location`); place IDs older than 12 months are re-validated with an IDs-Only call (`id`). **Never store** names, addresses, hours, ratings, phones, photos, reviews or route polylines from Google (hold them in memory with a ≤ 10 min TTL); store waypoints and recompute routes.
   `GoogleContentPolicy.strict` (default) enforces exactly this; `balanced` (a user decision, grey area) would additionally cache display fields for ≤ 30 days in `google_cache`. Offline cards are the traveller's own text and are not subject to the purge.
2. **Retention.** `talk_bubbles` and un-favourited `lens_captures` auto-delete after N days (Settings: 7 / 30 / 90 / forever; default 30). Favourited items, expenses, reservations and attachments never auto-expire.
3. **Wipe.** Settings → Privacy → *Delete all my data* closes the DB, deletes `tabi.db*`, the attachments folder, secure-storage entries, and re-runs onboarding.
4. **Seeds.** First run inserts system `place_lists`, `phrases` from the pack, `checklist_items` from the pack. Seeds are idempotent (keyed by stable `systemKey`/`seedId`).
5. **Money.** Converting always goes through `Decimal`; store `fxRate` as the string used so history never changes retroactively.
6. **Concurrency.** All writes via DAOs inside transactions; streams (`watch…`) feed Riverpod providers.

## Core domain types (not tables)

```dart
enum Speaker { you, them }
sealed class Insight {                      // output of the InsightExtractor (see 05-ai-contracts.md)
  const factory Insight.place({required String nameJa, String? nameEn, String? areaHint, required PlaceKind kind,
                               required String reason /* recommendation | destination | landmark */, required double confidence,
                               String? quoteJa, String? quoteEn}) = PlaceInsight;
  const factory Insight.directions({String? destNameJa, String? destNameEn, required List<DirectionStep> steps,
                                    required double confidence, String? quoteJa, String? quoteEn}) = DirectionsInsight;
}
class DirectionStep { final int n; final String ja; final String en; final Turn? turn; final int? distM; final String? landmarkJa; final String? landmarkEn; }
enum Turn { straight, left, right, uTurn, cross, up, down }
class OverlayBox { final Rect box; final String src; final String dst; final bool vertical; final bool enhanced; }
class Money { final int minor; final String currency; }       // JPY minor == yen
```
