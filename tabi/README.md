# Tabi (旅) — a pocket interpreter, guide and wallet for a Japan trip

**Status: plan v1, waiting for the traveller's design approval. No app code yet.** Everything an implementing agent needs is in [`docs/`](docs/00-handoff-brief.md). The Flutter project will live in this folder (`pubspec.yaml`, `lib/`, `ios/`, `android/`), separate from the repository's root website files.

## What it is
| | |
|---|---|
| **Talk** | Live English⇄Japanese interpreter on OpenAI's purpose-built `gpt-realtime-translate` model: translation only, never chat. Hands-free (Auto), Hold-to-talk, Listen (subtitles), face-to-face split screen, full-screen text to show someone. |
| **Lens** | Camera translation of signs, menus, labels and prices: instant on-device overlay (ML Kit on Android, Apple Vision on iOS), then AI Enhance. Menu mode builds a Japanese order card. |
| **Yen** | Fastest ¥⇄home-currency converter: big keypad, 千/万 keys, tax and card-fee adjust, offline rates, Price Lens, expenses, tax-free refund helper. |
| **Map** | Google Maps with saved places and lists, walking routes, trains and turn-by-turn via Google Maps hand-off, **Show to driver**, **Take me home**. |
| **Connector** | What you hear and see becomes places on your map: recommendations, spoken directions, and *Ask a local* from the map. |
| **Also** | Today hub, itinerary and booking vault, phrasebook (140), allergy cards, SOS with verified numbers, offline behaviour, privacy and cost controls. |

## Document map
| Read | Why |
|---|---|
| [`docs/00-handoff-brief.md`](docs/00-handoff-brief.md) | **Start here.** Rules, environment facts, first work order, kickoff prompt |
| [`docs/01-product-spec.md`](docs/01-product-spec.md) | Vision, scope (P0/P1/P2), journeys, budgets, offline matrix |
| [`docs/02-architecture.md`](docs/02-architecture.md) | Verified stack and versions, services, mock mode, security, CI |
| [`docs/03-data-model.md`](docs/03-data-model.md) | drift tables, Google storage rules in code |
| [`docs/04-design-system.md`](docs/04-design-system.md) | Four token sets (hybrid recommended), type, components, motion |
| [`docs/05-ai-contracts.md`](docs/05-ai-contracts.md) | Engines, endpoints, prompts, schemas, evals, accounting |
| [`docs/06-backend.md`](docs/06-backend.md) | Supabase Edge gateway (keeps the OpenAI key off the phone) |
| [`docs/07-roadmap.md`](docs/07-roadmap.md) | Milestones M0–M8, definition of done, cut lines |
| [`docs/08-testing-verification.md`](docs/08-testing-verification.md) | How to prove it in a headless sandbox + on a phone |
| [`docs/09-risks-open-questions.md`](docs/09-risks-open-questions.md) | Decisions (D-1…D-11), what the traveller must provide, risk register |
| [`docs/10-sources.md`](docs/10-sources.md) | What is verified, what is not, what to re-check |
| [`docs/features/`](docs/features/) | One spec per feature with acceptance criteria |
| [`docs/content/`](docs/content/) | Seed data: phrases, emergency numbers, tax-free rules, allergens, checklists, Japan pack |
| [`docs/design/inspiration.md`](docs/design/inspiration.md) | Inspiration sources and the approval board |
| [`docs/research/`](docs/research/README.md) | Raw research notes (evidence, not instructions) |

## For the traveller
1. Open the **Style Board** (https://claude.ai/artifact/Wtu3HjsDZnrkZwSa5L9Hmp, private to you), pick a direction, answer the short decision list, and send me the reply it generates.
2. Create the accounts listed in `docs/09-risks-open-questions.md` §B when the build reaches the milestone that needs them.
3. Do not merge this branch into `main` yet: the repository is also your GitHub Pages site (`.nojekyll` is set), so merging `tabi/` would publish these files at `…github.io/tabi/`. Move the project to its own repository first if you want it separate.

*Working name and bundle id (`com.example.tabi`) are placeholders.*
