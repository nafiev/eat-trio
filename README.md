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
| Next version · Android Health Connect | Separate candidate compiled and mock/policy tests passed; native distribution and physical Health Connect/real-source acceptance remain pending |
| Next platform version · iOS Apple Health / HealthKit | Planned after Android acceptance; no native iOS build, signing, entitlement or physical integration claimed |

**Recording is not transcription. A photo is not a measured portion.** Results are estimates, the user reviews and edits them, and the diary never logs automatically. Provider or quota failures preserve the draft and manual path. [STATUS.json](docs/STATUS.json) distinguishes exact deployed runtime, actual synthetic production tests, local mocked tests and physical-device gaps. Latest release: 28/28 anonymous HTTPS asset hashes verified, 88 web + 36 mocked API tests passed.

### Physical-feedback candidate (private local work; not deployed yet)

A real phone initially served the previous cached app shell while another EatTrio window kept the waiting update from activating. The next candidate addresses this with an explicit, verified single-window update action, keeps all unfinished drafts reachable, and makes voice transcription populate the same editable meal description immediately. First use of each optional AI purpose offers a short inline opt-in for that exact provider/data scope; permission can be revoked from Settings, and a later upload still requires an explicit tap. The client rechecks permission before dispatch. Actionable diagnostics distinguish input rejection, connection, the application's free allowance and provider capacity.

Fresh, never-configured local profiles receive editable illustrative adult starting values of 2,000 kcal, 75 g protein and 25 g fiber; these are not personal targets or a medical recommendation. Explicit prior settings, including cleared values, remain unchanged. See [WHO healthy diet guidance](https://www.who.int/news-room/fact-sheets/detail/healthy-diet).

The owner-approved compact candidate uses a continuous dark capture/navigation dock, a single-screen Settings menu with five focused subpages, and persistent Lemon actions for recording, estimating and saving. Review edits the three **consumed totals** directly while maintaining reference nutrition, exact portion arithmetic, unknown/zero distinction, source provenance and explicit one-time save. Secondary details remain available without placing them ahead of the primary task.

The candidate expands the global daily application allowance to 20 photo, 30 description and 30 voice attempts while retaining the lifetime limits (50/100/60 and 2,700 audio seconds), the existing consumed ledger, and the shared Workers Free allocation. The manual diary remains usable when the allowance is exhausted. No unlimited capacity is promised.

An independent Groq alternative is staged but **disabled by default and not live-tested**. Only a typed primary provider capacity/unavailable response, verified exact fallback capability, remaining app-wide quota and a separate deliberate Groq-specific consent/action can use it. Text GPT-OSS 120B and full Whisper Large V3 are the intended production-catalog routes; photo Qwen 3.8 is **preview only**, with separate eligibility and approval. No dedicated secret, current project Free/ZDR or live Groq inference is claimed. No paid, silent or automatic resend. See [operator preflight](api/GROQ-FALLBACK.md). Final local candidate verification: 118 web + 50 mocked backend tests and 19/19 integrated suite gates, including 195 CTA states, exact browser/gateway/concurrent SQLite fallback proofs. No genuine new provider requests or physical hardware claims. Current public behavior remains the verified release above until this new candidate is separately approved and published.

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

The separate [Android candidate](https://github.com/nafiev/eat-trio/tree/candidate/android-health-connect-preflight) has a successful [compile, lint and APK verification run](https://github.com/nafiev/eat-trio/actions/runs/51940590974). It is not the live PWA or a released production Android app. **Next versions:** native Android Health Connect with permissioned expenditure import and physical acceptance; then native iOS Apple Health (HealthKit), not yet built or released. The web app does not access either native health store.

This repository contains independently built event code and synthetic test fixtures. Pre-event product research, conceptual planning and prior domain experience informed requirements; the new application code was implemented during the event. Third-party fonts, browser tooling and hosted models are identified in the notices and architecture. No claim is made that every underlying idea originated during the event. No project-wide license has yet been selected; see the notices rather than assuming that public source grants unrestricted reuse.
