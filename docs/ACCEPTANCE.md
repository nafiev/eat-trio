# Acceptance evidence — current public build and local candidate

**Current observed live build (26 Dec 2026):** source [246ecdc8](https://github.com/nafiev/eat-trio/commit/246ecdc8ef042ef848131e42894fbdc45644f652), [CI 51963013182](https://github.com/nafiev/eat-trio/actions/runs/51963013182), shell `16c477babe8a64f57657`, deployment `3ed15d55-9f49-43e7-9e6b-f74fa7be102a`. Anonymous readback matched 27/27 exact asset hashes (638,197 bytes). 78 web and 34 backend mocked tests PASS. All fixtures synthetic; actual desktop Chromium 390px touch emulation is not a physical device.

- **Real production text passed:** English description 255 kcal / 13 g protein / 4 g fiber; Russian description 225/13/4. Both structured, editable with item/portion assumption. One synthetic entry explicitly changed to 256 kcal and saved exactly once; the other discarded.
- **Real production speech partially accepted:** synthetic English recording auto-transcribed meaning accurately, editable transcript→actual text estimate. Synthetic Russian and Thai failed language/content; Mandarin detected but materially inaccurate. No mandatory language selector, no translation, no claim of all-language success or physical hardware acceptance. Previous controlled preview direct EN/RU speech success does not erase later production RU failure.
- **Photo route rejection reproduced:** actual production picker→canvas→HTTP400 prior to inference, draft and manual values safe. Exact encoder inserted a fixed ICC APP2 marker. Private candidate removes nonessential marker bytes; local unchanged strict gateway accepted the normalized image and its decoded 720×540 RGBA (1,555,200 samples) stayed byte-identical. That candidate is not yet deployed; requires actual live photo retest after authorized release.
- Optional finite daily/lifetime quota; Free/no-payment attested by owner, billing read access unavailable. No paid fallback and no automatic retry. Manual diary works independently of model/recognition accuracy. No personal health data or real user audio/photo used in these tests.

The following chronology preserves earlier checkpoints; statements about staged/static builds or inference absence refer to those *historical* revisions, not the current public deployment. Latest integrated private candidate results are recorded at the end and in [STATUS.json](STATUS.json).

---

# Acceptance evidence — Phase 1 prototype

26 December 2026. All fixtures synthetic; desktop Chromium with mobile viewport simulation is not physical-device testing.

Verified module/unit checks: arithmetic, nullable values, dates/DST/leap year, idempotent draft confirmation, stale revision conflicts, strict backup validation, photo limits, screen contracts and service worker. Actual Chromium 151 isolated browser verified empty start, keyboard focus, text/manual entry, local photo/JPEG, draft reload, portion and energy arithmetic, repeat/discard, active-only exclusion, download + restore/duplicate/conflict, historical date and rolling coverage, install guidance and offline reload. Zero JavaScript errors; no external requests in manual flow. Separate actual IndexedDB two-tab concurrency/rollback/reload/restore tests and service-worker cold offline navigation with HTTP server stopped passed. Responsive screen geometry checked at 320/390/430/960 widths and 200% text. Final local build version 3ecce50bb4a5ff680d6c; 21 verified app-shell assets; 53/53 unit tests, JavaScript syntax 0 failures, 17/17 integrated Chromium flow checks after date/time and autosave fixes, 10/10 actual IndexedDB two-tab transaction checks. The exact final worker also passed independent strict-CSP offline test with the HTTP server stopped. Static screen geometry checks 39/39. Final service-worker SHA-256: 76c11d4cf41e030fbb24a4c0c5bd1307c6eff871bbc107775c667bf19454bf2b.

Synthetic demo: 500 kcal/30g protein/10g fiber + 1.5× 300 kcal/15g protein/5g fiber = 950 kcal/52.5g/17.5g. 2000 total so far gives −1050 recorded kcal. Active-only excluded.

A real-browser initial test exposed a draft/photo timing race; fixed stable editor DOM + durable acknowledgement and retested. Independent review identified stale cross-tab writes, completed-day merge and compressed-image header edge cases; covered by red-to-green regressions. A Pages canonical index redirect was reproduced and fixed with exact scoped-root hash verification.

Original release limitations: no live AI estimate or remote speech API; physical Android/iPhone installation unverified. A subsequent dated candidate adds real browser recording and optional provider-bounded interfaces; see the latest verification below. No native health integrations, no medical claim. Data is browser-origin specific; use local backup.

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

## Physical feedback follow-up — 26 December 2026

The owner reported misaligned native file controls and rejected keyboard-only dictation. The candidate has equal camera/gallery controls using real file inputs, actual in-app MediaRecorder controls with local playback, explicit consent and validated optional transcription/AI photo API, and durable editable meal review. Main-tab navigation is fixed within the visual viewport with measured content padding; semantic brand buttons return to Today at top and flush pending draft edits before leaving capture/review.

Verified: 60/60 web units, 19/19 backend synthetic units, actual SQLite quota reservation and schema idempotence, and Chromium integration on 320/390/430 px (synthetic microphone and mocked responses). Tests covered actual recording/playback, canonical PCM WAV, capability-false without upload, explicit consent, edited transcript, nullable photo estimate, no auto-log, 15 fixed-navigation viewport/tab cases including landscape and 200% text, five brand navigation cases and capture/review draft recovery. No actual cloud model response is claimed. Physical Android microphone/file chooser and provider behavior require owner re-test. At that historical checkpoint the static release had no configured provider; no audio or photo is sent if capability is absent.

## Independent reproducibility pass — 26 December 2026, 19:15 ICT

Exact web shell e0fb34075e9672207ba3 rebuilt from the current source with
unchanged static bytes and service-worker digest. The new `npm run verify`
command passed syntax checks, 60 web unit tests, 19 backend mocked/synthetic
unit tests, deterministic build, 24/24 cached asset and all 26 generated file
validation (including worker and deployment headers), and evidence-file
reference validation. No external runtime dependencies or provider calls.

All five optional actual-browser suites were independently rerun on
Chromium 151.0.7922.34 with synthetic profiles: integrated manual diary
17/17, IndexedDB two-tab 10/10, synthetic shell lifecycle 6/6, actual PWA cold
offline 9/9 with all six icons decoded, and media/navigation regression
including 15/15 fixed-nav cases and 5/5 brand routes. The actual PWA test
reported zero failed request paths. Browser media provider results are still
mocked, physical-device and live-provider acceptance are still pending.

Hosted public standard-runner verification also passed for the exact [review source commit](https://github.com/nafiev/eat-trio/commit/8a9645e4acbec1c3d2aa2f0c2b4f35a5dcf027b9): [Actions run 51946352400](https://github.com/nafiev/eat-trio/actions/runs/51946352400), 60/60 web and 19/19 backend mocked tests, no syntax errors, exact shell/hash verification, no provider calls and zero retained CI artifacts.

## Approved W01 + L20 identity integration — 26 December 2026

Owner-approved exact original vector lockup and mark were copied, not
redrawn. The derived maskable icons use the same geometry and colors and
fit the central safe circle. Local SVG source inspection found no active
script or external references. Header logo retained the existing accessible,
draft-safe Today button on all screen types. The manifest description and
local favicon match the approved identity; app ID and storage scope are
unchanged.

The final candidate shell is 7259d0a868360be66b68 (25 cached assets), SW
SHA-256 80135636be29c2d850f0e42b474674409459a1b1d57e4c427724ee87a40b0a78.
62 web unit tests and 19 mocked backend tests passed. Actual mobile-emulated
Chromium verified 15 viewport/tab cases including landscape and 200% text,
all five clickable-brand and draft recovery routes, and the populated
synthetic demo. The exact final offline PWA test decoded all six manifest
icons and the lockup after a fresh offline navigation, with zero failed or
third-party requests and no JavaScript errors. No live provider, actual
phone install or real Health Connect data is claimed. Live deployment
readback is recorded separately in STATUS.json.

Live verification completed: [source commit 3f3ad3c](https://github.com/nafiev/eat-trio/commit/3f3ad3c0f15d1a6fe5339408c985149147cfa67d),
[standard-runner CI PASS](https://github.com/nafiev/eat-trio/actions/runs/51954109898)
(62/62 web, 19/19 backend mocked tests, zero retained artifacts and zero provider calls).
The canonical static Pages deployment 0764c3af-0ae9-4965-bafc-7b550e02aeaa
serves all 26/26 anonymous HTTPS files with exact SHA-256 matches, 619,436
bytes. The live SVG byte digest exactly matches the original approved
lockup. Real remote Chromium on a fresh 390px mobile viewport decoded the
brand, verified its exact digest, navigated History → brand → Today/top,
and reported no overflow, page errors or media POST. The public demo still
has no active Functions or remote AI provider. Actual phone installation
and native platform/Health Connect integration remain separate tests.


## Selected-day navigation and shared AI estimation candidate — 26 December 2026, 20:53 ICT

The owner requested a compact date selector instead of the redundant Your day
label, and a single reviewable nutrition-estimation flow for photo, plain-language
text, and the edited transcript of a local recording. Historical day operations
use local calendar labels: previous/next/calendar/Today, no future date;
intake/expenditure, completion, edits and deletion are scoped to the selected
date; rolling windows precede the selected date. Brand and explicit Today return
to the actual local current day.

The user need not supply a meal name or numeric nutrition fields to request
an estimate. A separate consent action sends only the selected normalized photo
and optional note, or the chosen text description, through the same-origin API.
The result is approximate for the assumed full reference portion. Review/edit
all three nullable metrics, sources and portion, then save exactly once.
A reviewed transcript becomes a description; speech upload and subsequent
text analysis are separate explicit actions. Manual entry is always possible.

Local suite: 68/68 web and 24/24 mocked backend; exact static shell
`cb6471bd7375b087aeb7`, 25 cached assets; 2 actual Chromium historical-date
scenarios at 320/390 px (leap day, add/edit/delete and expenditure isolation),
15 fixed navigation/geometry scenarios plus brand/draft recovery; actual
MediaRecorder and WAV conversion, synthetic image selection/normalization and
Russian/English text with mocked API, explicit save/draft recovery,
fail-closed capability and 429 fallback. Additive SQLite quota migration retains
previous counters. No real provider calls made. No fabricated nutrition or
transcription output. Cloudflare-hosted Gemma and Nova-3 remain staged pending
actual Free-plan verification and real synthetic response tests; static demo has
no active inference. Physical microphone/picker and device install remain
separate acceptance checks.


## Configurable personal targets candidate — 26 December 2026, 20:59 ICT
Settings accepts optional positive values for calorie intake, protein and
fiber. No default, individualized recommendation, diagnostic claim, or
judgment for exceeding a target. Current targets are used as reference for a
selected date; total expenditure and energy balance remain separate.
72/72 web unit tests, actual browser persistence after reload, over-target
125% neutral display, unknown historical intake, v2 backup bytes/clear/restore,
v1 backwards-compatible import and atomic conflict block verified.
Candidate shell `7557d9437f28b0077c92`, 26 cached assets. No inference calls.


## Actual static public release — 26 December 2026, 21:07 ICT
[Source](https://github.com/nafiev/eat-trio/commit/847b5a3c8621e955b2cfbae2de8f44ade4a499c3)
and [actual hosted CI](https://github.com/nafiev/eat-trio/actions/runs/51958154391):
72/72 web and 24/24 mocked backend tests, exact 76/76 source blobs.
At that checkpoint, static Cloudflare Pages production deployment
`79bad45e-b21b-43ff-8355-967a477e33b2` serves [EatTrio](https://eat-trio.pages.dev/).
Exact manifest and independent anonymous SHA-256 27/27 assets, 631,767 bytes,
strict CSP retained. Prior W01 + L20 deployment retained for rollback.
Actual 390px live HTTPS Chromium: selected-date previous/next, no redundant
heading, target entry/reload, correct static capability failure (no media POST
or draft loss), no horizontal overflow or JS errors. Integrated local browser
regression repeated date operations, media UI with mock responses, 15 responsive
navigation cases, current-target backup/restore, and real cold offline PWA
after server stop with 26 verified shell assets, six icons, no failed requests.
Static live server performs no AI inference. Actual free-policy and model
response verification still gate enabling the provider routes.


## Combined A2.2 Lemon + AI candidate — 26 December 2026, 21:41 ICT
Owner-approved Lemon hero presents three comparable colored intake vessels
with current personal targets and separate signed energy balance. Final
candidate browser suite: 48 viewport/percentage cases, 144 pixel checks,
30 unknown/partial/unset/over-limit states, exact glyph crossing and forced
colors, 200% reflow; 15 fixed-navigation scenarios, selected-date leap day,
target persistence and backup restore, mocked media flows and cold offline
PWA pass. Combined full local verify: 78/78 web, 34/34 mocked backend, 26
cached shell assets. Exact candidate shell `16c477babe8a64f57657`.

Actual authorized non-personal preview tests uncovered and isolated model
output metadata mismatch and language issues. Exact pinned Cloudflare Gemma
request returned a technical `-external` service response label; read-only
schema for suffixed label is 404. Only exact observed label is normalized,
not used as a route, and other identities remain rejected. Strict six-field
JSON schema and explicit portion/uncertainty verification. The same
previously failing English synthetic description returned 255 kcal, 13 g
protein, 4 g fiber with item-level quantities and size uncertainty, HTTP 200
and static service-alias category. Hosted Nova-3 correctly transcribed English
but twice missed Russian. Cloudflare-hosted Whisper large-v3-turbo selected
explicitly after actual English and Russian semantic synthetic audio success;
a Russian word required correction. Nothing is automatically logged. Current
static public app remains manual until real preview and anonymous production
browser acceptance. No paid fallback or external credentials.


## Unified priority dock / AI privacy release candidate — 26 December 2026, 23:45 ICT

**Verified locally, not deployed.** Base public source `246ecdc8ef042ef848131e42894fbdc45644f652`; exact candidate runtime source manifest SHA-256 `0a5dd6f4476099b8def11a062cf3333622b0db838e9097606fae70005343969d` (canonical sorted path→digest JSON, excludes docs/tests). App shell `bb7b8c5b55c6ec0ab1a6`, SW SHA-256 `8a7d7c62b9242ef911031575beb41e7dca55a4068d387e03a2c29c0776216ac6`, 27 cached/29 generated files. Local no-network `npm run verify` passed **88 web / 36 mocked API** tests; 0 actual provider calls in candidate QA, no physical-device claim.

Actual-browser Chromium 151 independent synthetic suites: 17 manual UI actions, 10 IndexedDB cross-tab checks, 6 service-worker lifecycle checks, 9 actual cold offline checks with all 6 icons decoded and no failed request paths; date/leap-day (320/390), target persistence/backward-compatible backup/conflicting-restore rejection, 48 metric viewport cases/144 pixel checks/30 special states, 15 fixed-nav cases, mock text/photo/speech through editable draft, 7 priority-dock behavior cases across 320/390/430/landscape and 320/390 at 200% with measured dock/nav padding/keyboard emulation. Direct gallery/camera native chooser events, canceled choice no new draft/assets or diary changes, selected historical date and explicit review retained, compact energy details and focus/Escape/close, no external network requests. Headless tests cannot establish physical phone camera/keyboard/launcher behavior.

The first exact final cold-offline run raced an immediate visibility assertion after asynchronous repeat draft creation; added wait for the real review screen without relaxing assertions, then all nine cold-offline checks passed on the same exact shell. Earlier provisional UI test harness fixes likewise retained geometry and content assertions. All 14 integrated local gates ultimately passed.

A real-browser 390px direct native gallery action was routed to the **unchanged actual strict photo validator** with mocked inference: local fresh pixel decode/re-encode/sanitize, consent, one validated upload, editable estimate, correction 225→226 kcal, exactly one local save. Separate actual restored asset test demonstrated valid outgoing JPEG recompression (~111 ms incl local mock), original stored asset unchanged; malicious synthetic corrupt DQT coding marker rejected locally before any POST. Initial marker-only stripping preserved all decoded channel samples; re-encoding the outgoing copy is intentionally a fresh lossy pixel encoding, not a claim of identical decoded pixels. Production photo must still be retested after authorized release.

Actual browser microphone→record/stop→exact gateway w/ mocked Whisper metadata demonstrated automatically reported Russian language when present, low-confidence caution, retained temporary playback, explicit re-record with no automatic resend, editable correction, exactly one atomic mock reservation per explicit action and no meal save. Production service entry hard-pinned to Whisper; mismatching expected POST provider/runtime config rejects before read/reservation. Old cached browser clients without new provider header remain compatible only with the same pinned model. Real EN/RU text and synthetic EN speech passed on prior live build; RU/Thai failures/Mandarin partial remain unresolved, not a universal language claim. No new live provider calls or remote deployment undertaken for this candidate.
