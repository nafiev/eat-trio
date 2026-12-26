# Reproduction and verification

## Offline-friendly core, no package installation

Requirements: Node.js 20 or later (Node 24.24.0 was used for the current
local QA). No npm packages, database server, credentials, account or provider
are needed for the core. A clone requires a normal network connection.

```sh
npm run verify
npm run serve
```

Verify executes syntax checks, all exact `*.test.mjs` files in `tests/` and
`api/`, deterministic build, and independent content/hash verification of the
generated app shell. Provider tests are synthetic/mocked. The local development
server serves only `dist/` with strict CSP including local blob audio playback.
It does not run the optional provider API.

`dist/` is generated output, not the source of truth. The build publishes
only allowed static files and a content-hashed service worker; it never copies
the backend, test fixtures/backups, project documents or environment secrets.
Running the same source again reproduces its static shell version and asset
hashes. The checks fail on missing/altered cached assets or unexpected generated
files. A separate optional browser QA environment is needed for real-browser
tests.

## Actual browser QA (optional test-only environment)

Use a fresh browser profile containing **synthetic data only**. Playwright and
a local Chromium executable are test-only dependencies. Install them in an
isolated environment of your choice; they are not runtime dependencies or
included in the generated app shell. The following commands assume the relevant
Node/Python Playwright package and Chromium are already installed. Do not run
against a personal diary browser profile.

| Test | Command | Scope |
|---|---|---|
| Integrated UI and local diary | `EATTRIO_CHROME=/path/to/chromium node tests/browser-flow.mjs` (while `npm run serve` is running) | Text/photo, portion arithmetic, recovery, history, favorite, export/restore, coverage and responsive checks |
| Actual IndexedDB two-tab test | `EATTRIO_CHROME=/path/to/chromium node tests/browser-store.mjs` | Real browser transactions, one receipt, validation/abort, independent reads, restore conflict |
| Service-worker lifecycle | `python tests/pwa-browser.py --chrome /path/to/chromium` | Isolated synthetic shell install/update and lifecycle; not the real diary UI |
| Actual built PWA restart | `python tests/pwa-actual-browser.py --chrome /path/to/chromium` | Actual static build, local data export, cold offline with local server stopped, shell update/restart |
| Physical-feedback regression | `CHROME_PATH=/path/to/chromium python tests/browser-media-nav.py` | Real synthetic-device MediaRecorder, canonical bounded WAV, optional API mocks and unavailable path, photo/nullable estimate, fixed nav viewport cases, brand navigation and draft recovery |
| Selected date | `CHROME_PATH=/path/to/chromium python tests/browser-date-ux.py` | Historical leap-day logging and date isolation, synthetic |
| Personal targets | `CHROME_PATH=/path/to/chromium python tests/browser-targets.py` | Optional targets, reload, backward-compatible backup and conflict |
| Three-metric layout | `CHROME_PATH=/path/to/chromium python tests/browser-lemon-hero.py` | Synthetic target progress and responsive pixel/layout cases |
| Optional AI capture | `CHROME_PATH=/path/to/chromium python tests/browser-ai-flow.py` | Browser-only with mocked gateway, consent, editable estimate and error fallback |
| Priority capture dock | `CHROME_PATH=/path/to/chromium python tests/browser-priority-dock.py` | Actual native file chooser event/cancel, selected-date draft, modal focus, viewport/keyboard accommodation (desktop emulation) |

The shell update test may use an isolated temporary derivative; it cannot
modify the deployed site. Browser recordings and screenshots in `.qa/` are
ignored. The mock media responses prove client behavior, not model accuracy or
provider billing. A real phone's microphone permission, system file chooser,
installation and Health Connect are distinct acceptance gates.

## Deployment and readback

The public PWA deployment is at https://eat-trio.pages.dev/. Its exact source
and build identifiers are recorded in [STATUS.json](STATUS.json).
`npm run build` produces deployable static output. Ordinary verification does
not use network, publish or modify any remote state. Deployments require owner
authorization, exact source/asset readback and real anonymous HTTPS testing.
Keep a known-good deployment for rollback. No installable APK is retained in
GitHub Actions artifacts.

The optional service-bound AI gateway is separate from static assets and is never
called by ordinary verification. Follow [api/README.md](../api/README.md) for
verified route/cost/privacy gates. Preserve existing D1 counters and the prior
known-compatible Worker/Pages versions for rollback. Do not test real provider
requests repeatedly; finite daily/lifetime quotas are shared with the live demo.
Never enter keys in Git or chat.
The optional Android candidate has its own branch/run and requires actual
device tests before release. iOS is not built.
