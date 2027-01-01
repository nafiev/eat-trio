# Acceptance evidence — verified public release

**Current observed live build (26 Dec 2026):** source [30fa61d3](https://github.com/nafiev/eat-trio/commit/30fa61d3a4fb71121f0579c42a14ee041fac6e77), [CI 51978271996](https://github.com/nafiev/eat-trio/actions/runs/51978271996), shell `bb7b8c5b55c6ec0ab1a6`, deployment `16715ee0-11c8-480a-9645-55bca42d4510`. Anonymous HTTPS readback matched 28/28 exact asset hashes (657,520 bytes), CSP and same-origin capabilities HTTP200. 88 web and 36 backend mocked tests PASS. All fixtures synthetic; actual 390px touch Chromium is not a physical device.

- **Final real production photo passed:** direct native Gallery chooser, synthetic image (illustration of two boiled eggs/one apple) and note, informed consent, fresh pixel-derived outgoing JPEG, one actual POST HTTP200 in 2.978s. Gemma returned 255 kcal / 13 g protein / 4 g fiber, item quantities and unknown-size uncertainty. Editable estimate changed to 256 kcal; exactly one local meal after explicit Save. Zero page errors/off-origin browser requests. Prior ICC metadata rejection resolved.
- **Earlier actual production text passed on source 246ecdc8:** EN estimate 255/13/4, RU 225/13/4. Editable assumptions and one explicit local save verified; final exact local regression validates unchanged contract without repeating provider calls.
- **Earlier actual speech partially accepted:** synthetic EN meaning accurate; RU/Thai incorrect, Mandarin materially partial. Deployed pinned Whisper and local-tested language metadata warning, temporary playback/re-record and editable transcript; no language-selector requirement, no guaranteed multilingual accuracy, no physical hardware claim.
- Optional finite quota, no paid fallback or automatic retry. D1 readback after final test increased photo 2→3 only; text 13 and voice 9 (49 seconds) unchanged. Seven photo, seven text, three voice daily-cap slots remain at this check (UTC day); actual shared Free allocation/providers may vary. Manual diary remains independent.
- Physical phone/camera/microphone/install and clinical accuracy not established. No personal health data or real user photo/audio used.

The chronology below preserves earlier checkpoints, including earlier failed/staged/non-deployed facts. Latest integrated local and production evidence is recorded at the end and in [STATUS.json](STATUS.json).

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


## Approved unified release — final production verification

26 December 2026, 23:58 ICT. Main source `30fa61d3a4fb71121f0579c42a14ee041fac6e77`; exact final static shell `bb7b8c5b55c6ec0ab1a6`, 28/28 anonymous actual HTTPS assets, 657,520 bytes. The release candidate's 14 local suite gates, 88 web and 36 backend mocked tests are the exact runtime. Hosted standard public runner succeeded ([run](https://github.com/nafiev/eat-trio/actions/runs/51978271996)). Pages Functions and pinned Worker are enabled; previous compatible deployment/version retained, no D1 reset. Browser actual one-photo result and explicit save above. No repeat speech/text provider calls. The owner and judge can use the manual path regardless of optional Free quota, privacy consent or speech recognition.



## Physical-feedback engineering candidate — 27 December 2026 (local only)

The owner reported failures in the Android browser. An old home layout in the physical screenshot established that the previous app shell remained active; the user later reached the updated dock. Read-only Cloudflare aggregate confirmed three HTTP400 responses before any photo reservation, a client disconnection, and exhausted daily application voice allowance (12); account-level provider telemetry included successful requests. The earlier desktop browser proof is not equivalent to physical acceptance; do not infer exact personal content or hardware success from these signals.

The private candidate is intentionally not yet promoted. It adds explicit safe cache update and build identifier, sole-window verification, routine inline version/provider/purpose-scoped consent/revocation, direct recoverable saved drafts, practical error/quota feedback, custom confirmation only where meaningful, and immediate durable voice-to-description transfer without a second mandatory Add click. Recording remains editable and playback is retained; exact automatic replacement cannot overwrite a manually edited preexisting description. Transient hidden application state does not cancel a consented estimation; active microphone recording stops when hidden, and actual page departure cancels transient work. No quota reset or additional provider calls were made. Recent actual account readbacks distinguish app caps and successful provider invocations, not physical recognition quality.

Independent actual Chromium checks with a mocked same-origin gateway verified 24 cases at 320/390 px (consent persistence/revocation, gallery, editable voice handoff/re-record, existing note safety, hidden transition, quota block, multiple drafts and confirmation). The exact pre-layout integrated target migration verified 8 additional Chromium/IndexedDB checks, including implicit defaults without writes, explicit all-null, v1/v2 restores, previous settings and cross-handle conflict rejection. A separate real-browser reproduction of permission revoked during pending capabilities and a voice result arriving during the discard-confirmation modal exposed regressions, which were repaired and retested in the local integrated candidate. Actual old photographed-style shell migration proved the old cache persisted while a second window remained, new explicit safe update refused busy/offline/second-window activation, reloaded the exact controller on deliberate action, and preserved 3 drafts and 1 meal across a cold offline page restart. All tests use synthetic data; no new model calls. The owner subsequently approved the compact UI and broader daily caps. Implementation approval does not itself authorize publication.


### Exact approved compact-UI and daily-limit integration (local only)

Final integrated local shell `66b367a233cf636ae9f8`, service-worker SHA-256
`dc955d5051b7c1454c779eadff03b07c46de7ca95afeff2ee15d13ce4343f5c0`.
**110/110 web tests, 41/41 API mock tests, 16/16 local integrated suite gates.**
An additional explicit starter-target CTA real-browser test passed, totaling
nine target migration/restore checks. The independently tested native picker,
real browser WAV recording → exact gateway with mocked bindings, consent
revocation, draft handoff and one edited local save passed; no actual provider
calls. This is not physical-phone acceptance.

Actual local Chromium verification covers 17 manual actions, 10 real
IndexedDB transaction checks, six synthetic-shell lifecycle cases, nine actual
cold-offline cases, historical date selection at 320/390, target backup and
conflict behavior, metric vessel 48 viewport cases/144 pixel checks/forced
colors, fixed media navigation 15 cases, no-implicit-upload mock AI,
two privacy-race cases, 24 consent/voice cases (320 and 390), safe update
from preceding exact public shell through two generations preserving three
drafts and one meal, and compact UI across 320/390/430, landscape and 200%.
The 320×568 Settings landing fits one viewport. Sticky review actions remain
reachable with measured keyboard/dock space. Direct consumed-total editing
tested at 2/1 and 37.5/100 portions, null, zero, fractional IEEE display,
untouched estimate provenance, invalid pending ratio and rapid duplicate save.

The approved daily quota change alters only 20 photo, 30 description and 30
voice limits. The unchanged real SQLite atomic update statement and unchanged
D1 schema were tested with concurrent synthetic rows initialized with prior
consumption: exact remaining 15/16/18 admitted and subsequent UTC-day and
50/100/60 lifetime bounds enforced. The voice duration cap remains 2,700
seconds. No production quota changes or actual API requests were executed.


### Planned next versions (not current PWA functionality)

1. Android native with permissioned Health Connect data import; the separate compiled candidate is not a published native app and needs durable signing, physical-source and device acceptance.
2. iOS native with permissioned Apple Health (HealthKit), subsequent to Android acceptance; planned, not built, signed, or physically tested.

Neither is browser-based access to native health data. The current PWA continues to accept manual dated total expenditure, distinguish partial/unknown data, and avoid inventing totals.


## Final integrated compact/CTA and disabled-default Groq candidate — local verification only

Exact final shell `c2c84d708038d068d005`, SW SHA-256
`be4804766fafa1b454c335ad5cc8844707f3d5ab37c4bac349f4f5768b6ab8e2`,
runtime source manifest `96c83632b90c95ddff1cd6de98fd638558fc96a2f2c9a3884ed3b567ffdc7921`.
**118/118 web, 50/50 backend mocked, 19/19 local full suite gates** passed.
Actual Chromium computed 195 primary/secondary/disabled/destructive color and
state cases across 320×568, 390, 430, landscape and 200%; real local compact
capture/review, safe update, offline, backup, accessibility, date/targets,
draft, consent and exact gateway scenarios passed. No page errors/off-origin
requests or real model calls. Disabled buttons do not impersonate available
actions; positive primary actions use opaque Lemon, destructive choices red,
secondary and navigation remain quiet.

The optional Groq client tests covered seven actual synthetic browser cases:
no-key disabled, app cap, untyped HTTP error, cross-tab revocation during
capability check, explicit text, retained audio and preview photo. An additional
three exact integrated browser → actual gateway → real SQLite → mocked provider
cases establish that disabled/no-key and exhausted app quota produce no alternate
POST; a typed primary capacity result plus separate provider consent produces
one explicitly selected GPT-OSS estimate and one edited saved meal; voice
recording stays recoverable while Groq's 64,999ms cooldown rejects before
aggregate reserve/outbound, then the exact 65,000ms boundary allows an explicit
Whisper transcript transfer to the same editable description. No forced
provider switch or silent retransmission. The initial pre-final legacy test
incorrectly assumed the last request remained the primary POST; it now asserts
the exact single POST followed by a read-only capability GET, no alternate
control/POST, no unsafe weakening of the behavior check. Final exact retest passed.

Groq is staged and disabled until a separate dedicated server key, current
Free/no-payment/ZDR/model-permission confirmation, additive ledger readback and
controlled actual provider qualification. Qwen image model remains a separate
optional preview, not production reliability. The live Cloudflare provider
proofs remain historical real results on compatible prior production; this
candidate does not establish new live or physical hardware success. No ledger
reset, live deployment, paid request or new provider inference occurred.


## Final Phase 1 production release — 27 December 2026, 02:22 ICT

**Current verified release**: [exact source](https://github.com/nafiev/eat-trio/commit/a42c799047df0051277d1334f76dd4e280e16aa0), [standard public CI PASS](https://github.com/nafiev/eat-trio/actions/runs/51995462706); all 111 source files match the reviewed manifest. Production Pages `ec2e3691-e096-46e0-821c-ff51f85f4e6f`, Worker version `196963d5-df52-44d1-8ed0-0554fbb4c6ca`, Worker deployment `fe190bc8-6048-48a9-ab63-72635f1c35d3`. Canonical [HTTPS PWA](https://eat-trio.pages.dev/) returns **32/32 exact static assets, 722,256 bytes**, strict same-origin CSP; SW `be4804766fafa1b454c335ad5cc8844707f3d5ab37c4bac349f4f5768b6ab8e2`, shell `c2c84d708038d068d005`. Previous Pages and Worker versions retained as rollback.

- Exact 118/118 web, 50/50 mocked backend and 19/19 full integrated gates including 195 computed CTA states completed before release; CI PASS with no model calls/artifacts.
- Actual fresh anonymous mobile-emulated Chromium on the current production shell: verified service worker/controller, two synthetic reviewed meals with quantity scaling and duplicate-tap protection, 950 kcal / 52.5 g protein / 17.5 g fiber, total 2,000 kcal → −1,050 recorded balance, compact one-screen Settings, History, cold offline reopen and two retained meals. Zero page errors, failed requests, off-origin requests or inference POSTs in this browser smoke. This is browser emulation, not physical-device acceptance.
- Scoped Groq key supplied via encrypted server binding after operator Free/no-payment/dedicated key/ZDR attestation. The exact existing aggregate D1 rows were unchanged by additive migration; one new independent row created. Primary Cloudflare routes retained. Current registered caps are 20 photo / 30 text / 30 voice per UTC day, lifetime 50/100/60 and 2,700 audio seconds; no reset.
- Actual production gateway (not a new UI/model end-to-end claim): one synthetic GPT-OSS-120B text POST, HTTP 200 in 5.297 s; correct two boiled eggs + 150 g apple quantities, 235 kcal, 12.5 g protein, 3 g fiber, explicit assumption. One 3.635 s synthetic English WAV sent to Groq full Whisper V3, HTTP 200 in 11.277 s; exact transcript, reported English. 82.57 s between reservations, exactly two Groq requests; no reattempt. Qwen photo preview disabled.
- Ledger immediately after qualification: photo5/text15/voice13, 65 aggregate audio seconds; Groq2 calls, 3,340 conservative tokens, 10 reserved audio seconds. No other model calls in this release. Current local browser exact mock verifies separate consent and explicit alternate only after typed provider capacity/unavailable, with independent 65s gate. No paid route.

Prior compatible deployed Cloudflare evidence remains: actual Gemma EN/RU text, prior photo 255/13/4 with edited one-time save and synthetic EN speech. Earlier Russian/Thai speech incorrect, Mandarin partial; full Groq Whisper synthetic English success does not resolve those languages or prove physical microphone, camera, installation or future availability. Actual user device received an older cached shell during prior testing and later updated; the safe explicit update control is now deployed and locally verified old→new. Briefly close all EatTrio windows and reopen if the stale old shell persists, never clear app data.

At the Phase 1 release checkpoint, Android with permissioned Health Connect was a separate compiled, unreleased candidate; iOS Apple Health / HealthKit was not built or signed. See the later native pilot checkpoint below for the updated Android distribution state. Prior domain experience and pre-event product research/specification informed independently implemented event code. No clinical outcome, fabricated retention, or native health-store access by the current PWA claimed.

## Separate native Android pilot — publication verified 1 January 2027

[Android 0.2.5-pilot](https://github.com/nafiev/eat-trio/releases/tag/android-v0.2.5-pilot) is a public, immutable, non-draft GitHub prerelease, published 29 December 2026 UTC (30 December ICT). Tag source [64ecff02f8abf40e6e7461252679c40c9911bdc5](https://github.com/nafiev/eat-trio/commit/64ecff02f8abf40e6e7461252679c40c9911bdc5); native app versionCode 6, versionName 0.2.5-pilot. The public release API reports the APK asset `eattrio-android-0.2.5-pilot.apk`, 9,796,784 bytes and SHA-256 `994cb838862941752356ba2d6b75e2fd207c14e802ef8790f30eab8264613550`; a separate `update.json` asset is present. This documentation check verified public metadata and tagged source, not a new installation or binary test.

- Release notes record gram-based meal/ingredient recalculation, secondary fat/carbohydrate detail, compact calorie management, quick repeat, diary date selection, and anonymous public update checks on entry and every 30 minutes while open. The calorie budget uses the native Variant A estimate described in [PRODUCT.md](PRODUCT.md), distinct from actual recorded energy balance.
- Prior Android build/native tests and synthetic browser/emulator evidence are documented in [issue #3](https://github.com/nafiev/eat-trio/issues/3); the 0.2.5 public release notes describe automated Android builds and synthetic mobile browser scenarios. The earlier incomplete emulator recording test was not a physical-device pass. No additional provider calls or test runs are claimed by this documentation update.
- **Acceptance still OPEN:** real Health Connect permission, selected-day source coverage and refresh; explicit Manual/Auto switching and calorie arithmetic, real camera/gallery and voice recording/transcription, gestures/insets, meal/draft/backup persistence and a subsequent qualifying signed public APK in-place update with system installer confirmation. Install over an existing same-signer Android pilot; do not uninstall or clear diary data for routine updating. No silent install, Play Store or App Store release, physical-device end-to-end acceptance or universal speech recognition claim.

The PWA production source, deployment and Phase 1 evidence above are unchanged; iOS HealthKit remains planned, not built/signed/accepted.
