# Architecture

Native ES modules, HTML/CSS, locally bundled fonts, IndexedDB, build-time service-worker generation; zero runtime dependencies, accounts or server data. No paid inference. Domain arithmetic is deterministic.

| Module | Responsibility |
|---|---|
| src/domain.js | Local calendar labels, portion, known subtotals, balance/coverage, recent templates. |
| src/journal.js | Draft mutations, receipt-idempotent commit, revision checks, favorites, completion invalidation and asset cleanup. |
| src/store.js | Atomic versioned IndexedDB snapshot, strict bounded data/image validation and additive backup conflict handling. |
| src/capture.js | Bounded local file choice, JPEG normalization, editable photo/text/audio recording and portion review. |
| src/voice.js / src/photo-ai.js / src/ai-capabilities.js | Transient MediaRecorder, local playback, canonical WAV conversion; explicit consent and validated optional media API, absent configuration fails closed. |
| api/ | Staged server-only gateway, exact declared provider, bounded uploads, atomic D1 quota, no logs or secret in client; not part of static deployment. |
| src/screens.js | Daily dashboard, history, rolling, expenditure, repeat, settings/install/restore. |
| src/app.js | Serialized UI actions, draft acknowledgement, photo generation and stale revision handling. |
| src/pwa.js / scripts/build.mjs | Installation readiness, content-hashed static shell and safe waiting update. |

Meal entries, drafts, favorites, expenditure, day status, binary image data encoded in bounded JSON and receipts have stable identities. Every mutation validates before transaction commit, and a consumed draft cannot create a second record. Explicit null differs from zero. Local calendar date and wall-clock time are preserved independently from creation/update ISO timestamps. A versioned backup includes application identity, export timestamp, counts and records. Existing records never get silently replaced. Changed previously-complete dates, consumed drafts, dangling refs, oversized images and invalid schemas reject atomically.

## Platform-neutral expenditure boundary
A manual record owns the selected local date, ID, kcal, source, updated time, revision, type total/active and coverage so-far/whole-day. A future adapter must provide normalized nullable kcal, date/interval, type total/active/resting, source identity, freshness, completeness, permission/error status and deduplication identity. Upgrade schema explicitly and retain existing manual values; choose an effective total rather than summing sources. Native-only permission gates are separate; no web-only claims.

Static headers restrict network to same origin; no sensitive data or API requests enter the service worker cache, which only contains enumerated verified shell assets. Update waits for old tabs to close, no forced reload or storage clearing. Offline first visit is not possible and local browser storage is not guaranteed permanent.
