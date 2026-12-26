# Architecture

Native ES modules, HTML/CSS, locally bundled fonts, IndexedDB, build-time service-worker generation; zero runtime dependencies, accounts or server data. No paid inference. Domain arithmetic is deterministic.

| Module | Responsibility |
|---|---|
| src/domain.js | Local calendar labels, portion, known subtotals, balance/coverage, recent templates. |
| src/journal.js | Draft mutations, receipt-idempotent commit, revision checks, favorites, completion invalidation and asset cleanup. |
| src/store.js | Atomic versioned IndexedDB snapshot, strict bounded data/image validation and additive backup conflict handling. |
| src/capture.js | Bounded local file choice, JPEG normalization, editable photo/text/audio recording and portion review. |
| src/voice.js / src/photo-ai.js / src/ai-capabilities.js | Transient MediaRecorder, local playback, canonical WAV conversion; explicit consent and validated optional text/photo/voice API, absent configuration fails closed. |
| api/ | Staged server-only gateway, exact declared provider, bounded uploads, atomic D1 quota, no logs or secret in client; not part of static deployment. |
| src/screens.js | Daily dashboard, history, rolling, expenditure, repeat, settings/install/restore. |
| src/app.js | Serialized UI actions, draft acknowledgement, photo generation and stale revision handling. |
| src/pwa.js / scripts/build.mjs | Installation readiness, content-hashed static shell and safe waiting update. |

Meal entries, drafts, favorites, expenditure, day status, binary image data encoded in bounded JSON and receipts have stable identities. Every mutation validates before transaction commit, and a consumed draft cannot create a second record. Explicit null differs from zero. Local calendar date and wall-clock time are preserved independently from creation/update ISO timestamps. A versioned backup includes application identity, export timestamp, counts and records. Existing records never get silently replaced. Changed previously-complete dates, consumed drafts, dangling refs, oversized images and invalid schemas reject atomically.

## Platform-neutral expenditure boundary
A manual record owns the selected local date, ID, kcal, source, updated time, revision, type total/active and coverage so-far/whole-day. A future adapter must provide normalized nullable kcal, date/interval, type total/active/resting, source identity, freshness, completeness, permission/error status and deduplication identity. Upgrade schema explicitly and retain existing manual values; choose an effective total rather than summing sources. Native-only permission gates are separate; no web-only claims.

Static headers restrict network to same origin; no sensitive data or API requests enter the service worker cache, which only contains enumerated verified shell assets. Update waits for old tabs to close, no forced reload or storage clearing. Offline first visit is not possible and local browser storage is not guaranteed permanent.

## Data contract (schema version 1)

`src/store.js` is the source of truth for actual validation; these are the
conceptual entities, not an additional persistent schema.

| Collection | Identity and purpose | Important constraints |
|---|---|---|
| meals | Stable ID, local date/time, reference portion, three nullable base values with per-value provenance, revision, optional asset reference | Only confirmed meals count; no future-date confirmation; known values nonnegative and bounded |
| drafts | Meal-shaped editable record, own ID/generation, optional edit-target ID/revision | Does not count toward intake; stale target revision or consumed receipt rejects commit |
| favorites | Reusable template independent of day totals | Repeating creates a new editable draft, not a logged meal |
| expenditures | One record per civil date, kcal, total/active type, so-far/whole-day coverage, manual source, revision | Unknown is absence, not a zero; active kcal is not total |
| days | One per date, explicit completed flag, intentional-zero flag, revision | Historical incomplete dates excluded; intentional zero requires an empty completed log |
| assets | ID, MIME, base64-encoded image, created timestamp | Signature, compressed size and dimensions validated; prepared JPEG ≤1.5 MiB and ≤1280px per side; total asset cap 25 MiB |
| receipts | Consumed draft ID, resulting meal ID, commit timestamp | Atomic receipt and meal commit prevents duplicate confirmation |

Versioned local snapshots are transactionally read/validated/updated in
IndexedDB. A backup is a user-requested JSON export with version, count
manifest and data, bounded by 36 MiB and record-count limits. Import
validates references and rejects conflicting identities rather than
silently replacing saved records. Clearing browser data can remove the
diary; no automatic cloud backup or cross-browser synchronization is promised.

## Computation

Each known nutrient scales from its reference amount:
`effective = base * amount / baseAmount`. Null propagates as unknown;
the known subtotal and unknown count stay separate. The current-date
recorded energy balance can compare known logged calories to an actual
record of total expenditure. A historical whole-day balance additionally
requires explicit intake completion and whole-day total expenditure.
The rolling calculation uses the preceding 7 or 30 local calendar dates,
excluding the selected reference day, with coverage count and known
subtotal. Missing data, active-only energy and incompletely logged days
do not lower the subtotal by pretending to be a deficit.

## Network and privacy boundary

- Initial HTTPS shell download and service-worker static asset fetches are
  network operations; local diary records do not enter the service worker.
- The browser recorder releases microphone tracks and uses a transient
  buffer/local playback; it does not persist raw audio in diary storage.
  The optional transcription POST requires a distinct action and configured
  same-origin capability; no successful transcript is manufactured.
- Photo analysis sends only the chosen normalized JPEG and optional meal note,
  after informed consent and a positive configuration check. It does not
  send the full diary, history, expenditure, favorites or other photos.
- The public implementation is static; provider service code and quota ledger
  are staged, not deployed. When authorized, the gateway must verify
  account-level no-charge conditions, atomically reserve the independent
  capped allowance, validate inputs/outputs, and return errors without
  logging raw content or credentials. Do not use a training or paid fallback.
- Security boundaries are enforced by local storage validation and strict
  static CSP. Local-first does not imply encryption against an unlocked or
  compromised device; privacy includes protecting device access and backups.


### Optional free-gated estimate pipeline
The text description and edited speech transcript share a pinned Gemma text
endpoint; a photo plus optional note uses the pinned Gemma vision endpoint.
Cloudflare-hosted Nova-3 is an independently bounded proposed transcription
route. Each request requires explicit action and informed consent, never sends
the journal or medical history, and must reserve a hard persistent quota
before inference. Model estimates are nullable approximate reference portions
and assumptions; the UI applies only to an unchanged draft and retains the
explicit review/confirm step. Under provider failure, quota, or offline,
manual entry and draft recovery remain intact. No live inference is claimed
until real synthetic provider evidence exists.


### Personal daily nutrition targets
The three positive optional comparison values (kcal intake, grams protein,
grams fiber) are explicitly set by the user, not medical defaults. The separate
IndexedDB `state/targets` sibling key preserves the original v1 diary root and
lets older open clients continue recording without erasing settings. Read,
change and additive restore of the bundle are atomic. Current targets are a
reference even for historical selected-day summaries, not claims about past
goals. Unknown/partial intake is explicit; no signed energy balance is inferred
from an intake target. A v2 backup envelope is written only when targets are
configured; the updated reader accepts v1 and v2. V1 import does not clear
current targets; conflicting non-null goals block the entire restore.
