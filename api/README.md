# Optional bounded AI gateway

The manual, local-first diary works without network inference. Public Pages serves
static assets plus `/api/*` through a service binding to a dedicated Worker.
The browser checks same-origin `GET /api/capabilities` (no inference) before
explicitly consented upload; configuration does not guarantee availability.

## Active model policy

- Text: `POST /api/analyze-text`, exactly `{text,consent:true}` and consent header,
  up to 2,000 characters. Photo: `POST /api/analyze-photo`, selected normalized
  baseline JPEG ≤1.5 MiB, ≤1280px on a side, optional note ≤1,200 characters.
  The direct Workers AI binding is pinned to `@cf/google/gemma-4-26b-a4b-it`,
  exact six-field schema, nullable approximate nutrients, item quantities and
  explicit uncertainty. The user must review, edit and explicitly confirm.
  The deployed client strips extraneous JPEG APP/COM metadata locally (including
  observed Chromium encoder ICC), including older outgoing draft assets. Before upload, selected local images
  are decoded and re-encoded again from pixels; this prevents passing arbitrary
  coding segment payloads from restored images. Independent strict server
  validation remains unchanged (bounded structure, not a complete JPEG decoder). Existing stored diary
  data is not rewritten. No full journal, other photo, history or expenditure
  is sent. Corrected production browser photo-to-review and exactly one explicit local save were verified with one synthetic request; see `docs/STATUS.json`.
- Speech: `POST /api/transcribe` canonical bounded mono 16kHz PCM WAV ≤45s.
  Active direct Workers AI model `@cf/openai/whisper-large-v3-turbo`, task
  transcribe, omitted language (automatic), VAD enabled, no prior-text conditioning.
  No translation, mandatory language picker, automatic retry or provider fallback.
  Production Worker is source-pinned to this route; new clients name the
  exact consented provider in `X-EatTrio-Voice-Provider` and mismatches are rejected
  before audio read/reservation. Cached prior clients without the header remain
  compatible only with the same pinned Whisper route.
  A transcript is editable; a separate action is required before nutrition
  estimation. The deployed client supports optional sanitized provider-reported language
  and low-confidence warning from documented metadata (not a word-accuracy score),
  retains local temporary playback until use/discard/re-record, and never persists
  raw audio in diary storage. EN synthetic production speech-to-review passed;
  RU/Thai were misrecognized and Mandarin partial. Other languages and physical
  microphones are not accepted simply because the model advertises multilingual ASR.

Alternative adapters (direct Deepgram/Nova-3 and strict OpenRouter) are not the
active production routes. They have distinct policy gates, no automatic
fallback, and may not be enabled merely because credentials exist. No paid service
or unlimited free capacity is promised.

## Consent, privacy and data limits

Application service validates method, route, same-origin header and explicit
consent, payload bounds, model response shape, and unchanged draft identity.
Consent header protects ordinary cross-site form submissions, **not authentication**.
Global D1 quota therefore applies to every caller including anonymous demo clients.
Reserve atomically before inference and never refund on provider timeout/error.
Per UTC day/lifetime: photo 20/50, text 30/100, voice 30/60 with at most 2,700
seconds lifetime. Do not reset counter tables during updates. A missing/unavailable
ledger fails closed; hard account-level Free allocation is shared across services.
No automatic paid fallback or retry. Keep worker observability/payload logging off;
no public standalone Worker previews/route, raw server audio, transcript storage,
API keys in browser/source, or inference keys in chat. Local-first is not encryption
against an unlocked device; backup files are private user-controlled records.

Only the exact service binding with current explicit Food/Voice consent may
send data. Account owner attested Workers Free/no payment and authorized bounded
synthetic tests; account billing API was not independently accessible. Operator
must reverify account/payment/plan before a future enabling/deployment step. The
10,000 daily neurons on Free reject exhaustion; paid-plan overages can be billable.
Application caps supplement, not replace, verified account-level no-charge status.

## Runtime setup/readback, no secrets in Git

- `EATTRIO_AI_ENABLE=1`, `EATTRIO_CF_WORKERS_FREE_CONFIRMED=1` only when confirmed,
  direct `AI` and `EATTRIO_AI_QUOTA` D1 bindings, `EATTRIO_VOICE_PROVIDER=cloudflare-whisper-v3-turbo`.
- `schema.sql` is additive/idempotent; preserve existing durable counters and
  existing deployment identifiers; do not drop/reset data.
- Pages `EATTRIO_AI_SERVICE` points to the dedicated service. No account IDs,
  credentials or private project URLs in public source. Current release status
  and verified rollback deployment are in `docs/STATUS.json`.
- Local `npm run verify` runs only mock/synthetic tests and static build; it does
  not publish, call a model or inspect private data. Real provider tests are separate,
  explicit bounded synthetic tests. Actual results and limitations in acceptance.
- If future release fails, preserve user IndexedDB and backup schema; revert only
  the authorized prior compatible app/Worker revision, never reset quota or data.

Observed service response metadata for the exact pinned Gemma binding included
`@cf/google/gemma-4-26b-a4b-it-external`. The suffix has no callable schema in
live model lookup; narrowly accepted only as exact returned metadata, not a second
route or separately verified provider. Reject unrelated labels. Canonical model
and standard Workers AI data policy apply to this canonical primary route; no alternative provider is silently selected.

Official documentation:
- https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
- https://developers.cloudflare.com/workers-ai/models/whisper-large-v3-turbo/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/platform/data-usage/


## Current Phase 1 production gateway

The current release adds a read-only, same-origin capability quota snapshot: exact per-purpose UTC daily/lifetime remaining and recording seconds, no reservation or payload data on GET. The snapshot distinguishes application cap, lifetime pilot cap, invalid input, provider capacity and local network/timeout. POST still atomically reserves every model attempt; the current daily caps are 20 photo / 30 text / 30 voice, with original lifetime and audio-duration maxima and every consumed counter untouched.

Client first-use permission is separate for photo + optional note, text description, and recording, bound to provider and disclosure version, stored only in the current browser, not in diary backups. An explicit Analyze/Transcribe action is still required every time; selecting a file or recording it never uploads. Revocation rechecks at dispatch and aborts matching outstanding work where possible; an already-sent request cannot be recalled. Voice transcription fills the same editable local description once and does not automatically send it for nutrition estimation. Provider raw error strings and user content are never emitted in diagnostics.

## Optional explicitly consented Groq alternative (text and voice live)

See [GROQ-FALLBACK.md](GROQ-FALLBACK.md) for the operator gates, additive schema and bounded verification. Primary routes are unchanged. Actual pinned text and voice endpoints each passed one synthetic production call after the additive migration, with every previous aggregate counter preserved. Photo preview remains disabled.
