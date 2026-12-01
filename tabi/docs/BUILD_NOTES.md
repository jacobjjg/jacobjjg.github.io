# Build notes (how the code is laid out; read before touching it)

App name **Bilingual**, internal codename `tabi`. iPhone only, iOS 16+. Keys live in the Keychain (BYOK), no backend. Decisions: `docs/design/approval.md`.

## Ground rules
* Import Material from `package:material_ui/material_ui.dart`. **Never** `package:flutter/material.dart` (deprecated since Flutter 3.47).
* State: `flutter_riverpod` 3 with plain `Notifier` / `NotifierProvider` / `Provider` / `StreamProvider` / `FutureProvider`. No code generation except drift (`lib/core/data/db.dart` → `db.g.dart`, committed).
* No new dependencies without recording why in `docs/ADR.md`. No secrets in the repo (`tool/check_no_secrets.sh`).
* Sub-screens inside a feature are pushed with `Navigator.of(context).push(MaterialPageRoute(builder: ...))`. Top-level routes are in `lib/app/router.dart`.
* Never show raw exception text: map to `AppFailure` and `failureCopy` (`lib/core/util/failure.dart`).
* Money is integer yen and integer minor units; convert with `Fx` (`lib/core/util/money.dart`), never `double`.
* Japanese content comes from the pack (`assets/destinations/japan/*.json`, loaded by `DestinationPack`), never improvised in code.

## Foundation you build on
| Need | Use |
|---|---|
| Colours, type, sizes | `context.tokens` (`TabiTokens`: bg, surface, ink, ink2, primary, onPrimary, accent, good, warn, bad, line, tint, showCard, showCardInk, roundel(section)), `TabiText.display/title/body/secondary/label/numerals(t, size:)`, `TabiDims` — all from `lib/core/design/widgets.dart` |
| Widgets | `PaperBackground`, `ScreenHeader(section:, title:, trailing:)`, `TabiCard`, `TabiButton(kind:)`, `TabiIconButton`, `TabiChip`, `TabiBadge`, `Segmented<T>`, `Roundel`, `SosPill`, `Stamp`, `StatusBanner`, `SectionLabel`, `EmptyState`, `Skeleton`, `showTabiSnack` |
| Icons | `LucideIcons.*` from `package:lucide_icons_flutter/lucide_icons.dart` |
| Show something to a local | `openShowCard(context, ShowCardData(headline:, lines:, caption:, romaji:, phone:))` (`lib/core/design/show_card.dart`) |
| Settings | `ref.watch(settingsProvider)` → `AppSettings`; change with `ref.read(settingsProvider.notifier).update({'jsonKey': value})` (`lib/core/config/settings.dart`) |
| Keys | `ref.watch(secretsProvider)` → `Secrets(openAiKey, mapsSdkKey, googleRestKey)`; set with `ref.read(secretsProvider.notifier).set(Secrets.kOpenAi, value)` |
| Demo data switch | `ref.watch(demoModeProvider)` (true = use scripted sample data, no network) |
| Content pack | `ref.watch(packProvider)` → `DestinationPack` (phrases, staffAsks, emergency, allergens, checklists, taxFree, presets, cityCentres) |
| Database | `ref.watch(dbProvider)` → `AppDatabase` (tables in `lib/core/data/db.dart`) |
| Clock / online / speech / wake lock | `clockProvider`, `isOnlineProvider`, `ttsProvider` (`TtsService.speak(text, locale:)`), `keepAwakeProvider` |
| Text helpers | `hasJapanese`, `isKanaOnly`, `foldWidth`, `similarity`, `formatInt`, `ymd`, `japanNow` (`lib/core/util/text_utils.dart`) |

## Tests (the sandbox has no phone: goldens are how we see the UI)
* Helpers: `test/support/harness.dart` → `TestEnv.create(settings: {...})`, `env.app(widget, dark:, textScale:, extra: [overrides])`, `env.container()`, `phoneSurface(tester)`.
* Inside `testWidgets` there is a fake clock: **no real async I/O** (use `readAsStringSync`, `tester.runAsync` if you must), do not `await env.dispose()`, and never call platform plugins directly (put them behind a provider and override it).
* Goldens: `await expectLater(find.byType(X), matchesGoldenFile('goldens/<name>.png'))`, generate with `flutter test <file> --update-goldens`, then open the PNG and look at it.
* Run with a timeout (`timeout 300 flutter test test/<dir>`). Do not use `pkill -f "flutter test"` (it kills your own shell).

## Lens (added after the foundation)
| Need | Use |
|---|---|
| State | `lensProvider` → `LensState` (mode, frozen, boxes, scene, basket, order); `LensController.onFrame / capture / enhance / retake / reset` (`lib/features/lens/lens_controller.dart`) |
| On-device text | `ocrEngineProvider` → `OcrEngine` (`VisionOcrEngine` on iOS, `FakeOcrEngine` in demo and tests) |
| Translation | `lensTranslatorProvider` (dictionary → cache → one batched cloud call); `visionTranslatorProvider` for Enhance |
| Camera | `LensCameraHost` owns the `camera` plugin; the screen only sees `LensCameraHandle` |
| Yen in home currency | `homePriceProvider` (`lens_panels.dart`) |

## Cross-feature wiring
`lib/app/integration.dart` holds what joins separately-built features: `TodaySpendCard`, the saved-place picker for phrases, and `integrationOverrides` (added in `bootstrap.dart`). `router.dart` passes `extraCards` to Today.

## Tests
`test/support/harness.dart`: `TestEnv.create(settings:)`, `env.app(widget)`, `phoneSurface(tester)`, `settleAndDispose(tester)`. Never `await db.close()` or other real I/O inside `testWidgets`. Never `pkill` flutter; use `timeout`.
