# EatTrio
**3 key nutrition metrics for longevity**  
Calories · Protein · Fiber

A mobile-first, local-first nutrition and recorded-energy diary. Capture a meal, review its portion and known nutrition values, confirm it once, and see an honest recorded energy balance. This is a hackathon prototype, not a medical or nutritional prescription tool.

## Run locally

Requires Node.js 20+. No runtime packages, model API key or account needed.

    npm run check
    npm test
    npm run test:api
    npm run build
    npm run serve

Open http://127.0.0.1:4173 on this computer. For phones, serve the generated dist/ directory over HTTPS. After the first successful online load, its service worker caches the versioned static app shell.

## Working core

- Calories, protein and fiber; signed balance only with comparable total expenditure.
- Photo attachment with aligned camera/gallery chooser controls, text, actual in-app audio recording and local playback on supported secure browsers, and editable manual nutrition review.
- Flexible reference portion, known/unknown values, confirmed meals, edit/delete, favorites, recent and recoverable local drafts.
- Manual total or active-only expenditure with selected date, source, time and so-far/whole-day status; previous 7/30 calendar-day coverage.
- IndexedDB, offline core after initial load, versioned local backup and safe additive restore; identical duplicates skipped, conflicts blocked.

Optional explicit-consent photo estimation and transcription interfaces are prepared, but provider calls are enabled only after the secure, verified no-charge gateway is configured. Recording and playback work locally on supported browsers; without a live gateway, transcription and AI photo estimation are unavailable and typing/manual nutrition entry remain available. The app never claims a generated transcript or estimate unless a real provider returns validated data. See [gateway setup and constraints](api/README.md). A PWA does not grant Health Connect or HealthKit entitlement. No medical outcome claim. Browser storage can be evicted; retain private backups.

[Product scope](docs/PRODUCT.md) · [Architecture](docs/ARCHITECTURE.md) · [Acceptance](docs/ACCEPTANCE.md)

All tests use synthetic data. No provider keys, personal health records, server diary or third-party tracking included. Bundled Work Sans and DM Mono fonts include their original SIL OFL notices. Independently built during the event; prior planning informed requirements, no prior implementation was ported.
