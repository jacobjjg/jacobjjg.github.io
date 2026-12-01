# Runbook: getting Bilingual onto your iPhone

Plain steps, in order. Budget about an hour the first time, most of it waiting for Xcode.

## 0. What you need

| | Why |
|---|---|
| A Mac with Xcode 16 or newer | Apple only lets a Mac build iPhone apps |
| Flutter 3.50.1 (`flutter --version`) | The version this was built and tested with |
| Your iPhone (iOS 16 or newer) and its cable | |
| An Apple ID | Free works but the app stops opening after **7 days**. A paid Apple Developer account (US$99/year) lets you use TestFlight, where a build lasts **90 days**. For a trip, use the paid account, or re-install from the Mac the day before you fly. |
| An OpenAI API key | Interpreter, Lens translation, place detection |
| A Google Cloud API key | Map, place search, walking routes |

## 1. Look around first (no keys)

```bash
git clone https://github.com/jacobjjg/jacobjjg.github.io.git
cd jacobjjg.github.io && git checkout claude/adoring-ramanujan-7wtrz9
cd tabi && flutter pub get
open -a Simulator
flutter run --dart-define=TABI_MOCK=true
```

Everything runs on sample data: a scripted conversation, a painted street scene in Lens, demo places on a drawn map. Nothing leaves the machine.

## 2. Get the keys

**OpenAI** (platform.openai.com → API keys)
1. Create a key. A project key limited to this app is best.
2. **Set a monthly spend limit on the project** (Settings → Limits). The app has its own daily cap (US$10 by default) but the limit on OpenAI's side is the real safety net if the phone is lost.
3. The key needs access to the models the app calls: `gpt-realtime-translate` (interpreter) and `gpt-6-luna` (Lens and place detection). If your account uses different model names, pass them at build time: `--dart-define=TRANSLATE_MODEL=… --dart-define=VISION_MODEL=… --dart-define=EXTRACT_MODEL=…`.

**Google** (console.cloud.google.com)
1. Create a project and turn on billing.
2. Enable three APIs: **Maps SDK for iOS**, **Places API (New)**, **Routes API**.
3. Create an API key. Restrict it to **iOS apps** with your bundle ID (step 3 below) and to those three APIs.
4. One key is enough. The app sends the bundle ID with its web requests so an iOS-restricted key works for Places and Routes too. If you prefer two keys, Settings has a second field.

## 3. Build it for your phone

1. `open ios/Runner.xcworkspace`
2. Select **Runner** → **Signing & Capabilities** → choose your **Team**.
3. Change the **Bundle Identifier** from `com.example.bilingual` to something that is yours, for example `com.yourname.bilingual`. Use the same value in the Google key restriction.
4. Plug in the iPhone, trust the Mac, and (first time only) turn on Developer Mode on the phone: Settings → Privacy & Security → Developer Mode.
5. Back in the terminal: `flutter run --release` and pick your iPhone.
   With a free Apple ID you must also approve yourself on the phone: Settings → General → VPN & Device Management.

For TestFlight instead: `flutter build ipa`, then upload `build/ios/ipa/*.ipa` with Xcode's Organizer or the Transporter app.

## 4. Put the keys in the app

Open the app → finish the short welcome → **Settings (gear on Today) → Keys and connection**.

| Field | Paste |
|---|---|
| OpenAI key | your OpenAI key |
| Google Maps key | your Google key |
| Places and Routes key (optional) | leave empty unless you made a second key |

Keys are saved in the iPhone Keychain. They are never written to the repository, to logs, or to iCloud backups of app data. Turn **Demo mode** off. Restart the app once after adding the Google key so the map picks it up.

Then set, in Settings: home currency, trip dates and cities, your hotel (Map → search → Save → "This is where I'm staying"), allergies, and the medical card.

## 5. Try each thing before you fly

This app was built and tested in a cloud sandbox with no iPhone and no real keys. The logic, the screens and the iOS compile are checked automatically; **the parts below have never run on a real device** and are where problems, if any, will show up. Work through them at home, on Wi-Fi:

| Try | Expect | If it goes wrong |
|---|---|---|
| **Talk** → tap the orb, say "Where is the station?" | Japanese is spoken within a second or two; a bubble appears with both languages | "Key rejected": check the key and model access. No sound: check the ringer switch and volume. Echo or it translates itself: use Hold mode or earbuds. |
| Talk, have a friend (or a video) speak Japanese | English bubble, and English audio if earbuds are in | |
| Say "渋谷の一蘭がおいしいですよ" (or play it) | A "Ichiran … Add" suggestion under the bubble | Needs the Google key and Place detection on |
| **Lens** → point at Japanese text (a product label, a web page) | Boxes with English over the text | Boxes in the wrong place or sideways: tell me, it is a one-line rotation fix in `lens_camera.dart` |
| Lens → Snap → Enhance | A fuller translation in a few seconds | |
| Lens → Menu on a menu photo | Dish list, prices, "Add to order" → yellow order card | |
| Lens → Prices on a price tag | A badge in your currency | |
| **Map** | Google map, blue dot, search works, a place card shows "Walk" and "Show to driver" | Grey map: the Google key or bundle-ID restriction |
| **Yen** | Live rate with today's date | |
| Airplane mode | Phrasebook, Yen, saved places, Show cards, SOS and sign translation in Lens still work | |

Costs to expect with your own key: the interpreter is about US$0.03–0.05 per minute while it is listening (it disconnects after 90 s of silence), a Lens Enhance is a cent or two, place detection a fraction of a cent. Settings → Usage shows today's estimate.

## 6. Day-to-day

* **Daily cap:** when today's estimate reaches the cap, AI features pause until tomorrow or until you raise it in Settings.
* **Privacy:** audio goes to OpenAI only while the interpreter is on. Lens sends the text it reads, and photos only when you tap Enhance. Photos are not stored by the app. Settings → Privacy shows each switch; "Delete all data" wipes the phone's copy.
* **Trains:** Google does not provide train routing for Japan to apps like this one, so "Trains" opens Google Maps with the destination filled in.
* **Emergency numbers** in SOS were checked on 2026-12-01. 110 police, 119 ambulance and fire.

## 7. Before relying on it

* Have a Japanese speaker read through the phrasebook and the allergy/medical cards (`assets/destinations/japan/phrases.json`, `allergens.json`). They were written carefully but not reviewed by a native speaker.
* Re-check the tax-free rules and emergency numbers in `assets/destinations/japan/` close to your travel date.
