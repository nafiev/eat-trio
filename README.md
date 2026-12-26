<h1><img src="icons/brand-lockup.svg" alt="EatTrio" width="340"></h1>

**3 key nutrition metrics for longevity**  
Calories · Protein · Fiber

[Try the live PWA →](https://eat-trio.pages.dev/) · [Hosted verification ✓](https://github.com/nafiev/eat-trio/actions/runs/51978271996) · [Run the verification](#verify-locally) · [Review evidence](docs/ACCEPTANCE.md) · [Judge guide](docs/JUDGE-REVIEW.md)

## Why EatTrio?

Daily nutrition logging introduces friction, and incomplete logs can be mistaken for measurements. EatTrio makes the next useful action obvious: record a meal, review a portion and its known values, confirm it once, and see calories, protein and fiber together. A signed energy balance appears only when comparable **total** expenditure is available. Missing data stays unknown.

A local-first, mobile-first prototype for the **Longevity track** at ETHChiangmai & Longevity Hackathon, 26–27 December 2026. It does not prescribe calorie targets or claim to extend lifespan.

## What actually works

| Status | Feature |
|---|---|
| Live | Local text/photo meal drafts, native browser file picker, editable nutrition/portion, one-time confirmation, favorites/recent, history |
| Live | Actual in-app microphone recording and local playback on supported secure browsers; manual entry remains available |
| Live | Recorded energy balance, manual total vs active expenditure, date/time and coverage, incomplete-day-aware 7/30-day summaries |
| Live | Fixed navigation, keyboard-accessible controls, durable drafts, offline shell after initial load, versioned backup and conflict-safe restore |
| Live | Compact date navigation; optional personal calorie intake, protein and fiber comparison targets, selected-day progress, local v1/v2-compatible backup restore (not medical recommendations) |
| Live, verified with synthetic data | Opt-in Gemma plain-language English/Russian estimates and English synthetic speech→hosted Whisper→editable transcript→estimate. |
| Live, verified with synthetic data | Direct native Gallery picker, selected photo + optional note, consent, actual Gemma estimate (255 kcal / 13 g protein / 4 g fiber), uncertainty and editable review; one explicit saved meal. Physical camera/picker pending. |
| Speech limitations | Earlier RU/Thai synthetic speech failed; Mandarin partial. Automatic detection is not an accuracy guarantee. Editable transcript, retained playback/re-record, honest warning and manual fallback. |
| Live | Fixed four-action Text / Voice / Gallery / Camera dock, direct native picker from home without a draft on cancel, compact energy detail sheet, restored-image privacy hardening and Whisper review safeguards. Exact local responsive and accessibility regressions passed. |
| Native candidate | Separate Android Health Connect build and mock/policy tests passed; physical device and real health-source acceptance are pending |
| Planned | iOS HealthKit; no native iOS build or entitlement claimed |

**Recording is not transcription. A photo is not a measured portion.** Results are estimates, the user reviews and edits them, and the diary never logs automatically. Provider or quota failures preserve the draft and manual path. [STATUS.json](docs/STATUS.json) distinguishes exact deployed runtime, actual synthetic production tests, local mocked tests and physical-device gaps. Latest release: 28/28 anonymous HTTPS asset hashes verified, 88 web + 36 mocked API tests passed.

## Verify locally

Requires Node.js 20+ and no external runtime dependencies, account, API key or package installation.

```sh
git clone https://github.com/nafiev/eat-trio.git
cd eat-trio
npm run verify
npm run serve
```

Open [http://127.0.0.1:4173](http://127.0.0.1:4173). The verification performs syntax checks, web and backend synthetic unit tests, a fresh static build, and byte-level verification of the content-hashed app shell. Generated output is `dist/`; backend source, tests and secrets are never included. See [reproducibility instructions](docs/REPRODUCIBILITY.md) for actual-browser QA and local offline testing.

Use the public HTTPS demo on a phone. After the initial successful shell cache, the manual diary works offline. Installation and microphone support depend on the actual browser and permissions. To apply a waiting static-shell update, finish or keep your draft, close all old EatTrio windows/tabs and reopen.

### A 60-second synthetic demo

1. Choose **Text**, enter “Oat bowl”, choose **Enter nutrition manually**, enter 500 kcal / 30 g protein / 10 g fiber, and save once.
2. Add a second meal using manual entry with 300 kcal / 15 g protein / 5 g fiber per serving; set portion to 1.5 and confirm. The diary shows **950 kcal, 52.5 g protein, 17.5 g fiber**.
3. Tap **Add expenditure** (or tap energy balance to open details), then enter **2,000 total kcal so far** for the same selected date. Recorded energy balance is **−1,050 kcal** (intake minus total expenditure). Active-only expenditure does not produce a balance.
4. Open History, save a favorite, repeat it as a new draft, leave via the EatTrio brand, and resume. The draft does not change totals until confirmed.
5. In Settings, export a versioned private backup. A restore previews duplicates/conflicts before applying any changes.

These are invented test quantities, not dietary advice.

## Architecture and privacy

```mermaid
flowchart LR
  U["User: text / photo / audio"] --> C["Local draft + explicit review"]
  C --> J["Journal transaction + receipt"]
  J <--> IDB[("IndexedDB on device")]
  IDB --> D["Today, history, favorites, rolling coverage"]
  IDB --> B["User-requested backup / restore"]
  S["Static service worker"] --> A["Verified application shell only"]
  C -. "Optional explicit consent" .-> G["Same-origin AI gateway"]
  G -. "Pinned model + finite quota" .-> P["Gemma / hosted Whisper"]
  P -. "Editable estimate / transcript only" .-> C
```

The solid paths are the working local core. The dashed paths are optional consented integrations, not core dependencies. No cloud diary, account or server-side health-record store. Audio is transient; a provider receives media only after explicit consent and capability verification. AI estimates and auto-detected speech can be wrong; review is required. [Privacy and data-flow details](docs/ARCHITECTURE.md) · [Gateway and model policy](api/README.md).

## Review the repository

- [Product scope and non-goals](docs/PRODUCT.md)
- [Product discovery and decision record](docs/DECISIONS.md)
- [Module map, storage and arithmetic invariants](docs/ARCHITECTURE.md)
- [Acceptance results and physical-test gaps](docs/ACCEPTANCE.md)
- [Machine-readable status and evidence](docs/STATUS.json)
- [Reproduction and browser QA](docs/REPRODUCIBILITY.md)
- [Organizer judging criteria and evidence map](docs/JUDGE-REVIEW.md)
- [Agent and contributor guide](AGENTS.md)
- [Approved brand assets and app icons](docs/BRAND.md)
- [Third-party notices and licensing boundaries](THIRD_PARTY_NOTICES.md)

The separate [Android candidate](https://github.com/nafiev/eat-trio/tree/candidate/android-health-connect-preflight) has a successful [compile, lint and APK verification run](https://github.com/nafiev/eat-trio/actions/runs/51940590974). It is not the live PWA or a released production Android app.

This repository contains independently built event code and synthetic test fixtures. Planning preceded the event; the application was implemented during it. No project-wide license has yet been selected; see the notices rather than assuming that public source grants unrestricted reuse.
