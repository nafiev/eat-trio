# Acceptance evidence — Phase 1 prototype

26 December 2026. All fixtures synthetic; desktop Chromium with mobile viewport simulation is not physical-device testing.

Verified module/unit checks: arithmetic, nullable values, dates/DST/leap year, idempotent draft confirmation, stale revision conflicts, strict backup validation, photo limits, screen contracts and service worker. Actual Chromium 151 isolated browser verified empty start, keyboard focus, text/manual entry, local photo/JPEG, draft reload, portion and energy arithmetic, repeat/discard, active-only exclusion, download + restore/duplicate/conflict, historical date and rolling coverage, install guidance and offline reload. Zero JavaScript errors; no external requests in manual flow. Separate actual IndexedDB two-tab concurrency/rollback/reload/restore tests and service-worker cold offline navigation with HTTP server stopped passed. Responsive screen geometry checked at 320/390/430/960 widths and 200% text. Exact final test counts and deployment details are maintained in release evidence.

Synthetic demo: 500 kcal/30g protein/10g fiber + 1.5× 300 kcal/15g protein/5g fiber = 950 kcal/52.5g/17.5g. 2000 total so far gives −1050 recorded kcal. Active-only excluded.

Limitations: no live AI estimate, no remote speech API, actual keyboard dictation/microphone hardware and physical Android/iPhone install still need user verification. No native health integrations, no medical claim. Data is browser-origin specific; use local backup.

Reproduce:

    npm run check
    npm test
    npm run build
    npm run serve
    # in another terminal with a locally installed Chromium and Playwright:
    EATTRIO_CHROME=/path/to/chrome-headless-shell node tests/browser-flow.mjs
    EATTRIO_CHROME=/path/to/chrome-headless-shell node tests/browser-store.mjs
    python tests/pwa-browser.py --chrome /path/to/chrome-headless-shell
    python tests/pwa-actual-browser.py --chrome /path/to/chrome-headless-shell --port 4175

Use only synthetic records.
