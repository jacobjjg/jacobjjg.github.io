# Design and decision approval (RECORDED)

Approved by the traveller on 2026-12-01 via the Style Board reply (https://claude.ai/artifact/Wtu3HjsDZnrkZwSa5L9Hmp, version 1). **These answers override the defaults anywhere else in `docs/`.**

| ID | Decision | Answer | Consequence for the build |
|---|---|---|---|
| D-1 | Visual direction | **Washi × Signage with Sumi Night** | Use the `hybrid` token set (`04-design-system.md` §2) as the default theme, light + dark. Keep the other three token sets only in the dev Style Lab. |
| D-2 | Phones | **iPhone only** | iOS 16+. **Drop Android**: no `android/` folder, no ML Kit Japanese OCR, no Android CI job. OCR is Apple Vision only (`tabi/vision_ocr`). Keep interfaces platform-neutral so Android can be added later. |
| D-3 | OpenAI key | **Key stored on the phone only** | `GATEWAY=direct` (BYOK): key in Keychain, entered in Settings. The phone mints its own short-lived Realtime secrets and calls the vision/extraction APIs itself. **Skip `06-backend.md` and Supabase entirely** (M7 gateway work is cancelled). Single-user build only: never share the binary. The OpenAI project monthly spend limit is the real backstop. |
| D-4 | Daily interpreter cap | **$10** | Default `DAILY_COST_CAP_USD=10`; warn at 50/80%. |
| D-5 | Offline Show-to-driver for saved places | **Balanced** | `GoogleContentPolicy.balanced`: additionally cache Google display fields (name, address, phone) for up to 30 days in `google_cache`, purged at 29 days. Known grey area in Google's terms (traveller accepted). Place IDs and the traveller's own text still persist indefinitely; photos, reviews, routes are never stored. |
| D-6 | Trains | **Open Google Maps for trains** | `HandoffTransit` only; no transit-provider research. |
| D-7 | App name | **Bilingual** | User-facing name, display name and store/home-screen label = "Bilingual". Bundle id placeholder `com.example.bilingual` (traveller to set a real one). The internal codename `Tabi`/`tabi/` folder and `Tabi*` class prefix may stay for now. |
| D-8 | Trip basics | not given | Ask in onboarding; no seeding. |
| D-9 | Distribution | personal (default) | Xcode/TestFlight on the traveller's iPhone. |
| D-10 | Interpreter engine | **Interpreter model** (`gpt-realtime-translate`) | Default engine `translate`; keep the prompted fallback switchable. Voice-to-voice only (no speech-to-text → translate → text-to-speech chain). |
| D-11 | Topology | spike decides | Auto = Dual, Hold = Flip unless the M1 spike says otherwise. |

Notes from the traveller: "Style board looks good."
