# Product scope

EatTrio — 3 key nutrition metrics for longevity. Calories · Protein · Fiber.

Problem: repetitive logging can obscure the everyday picture, and imprecise meal estimates or missing expenditure can create misleading numbers. EatTrio combines a fast, local diary with explicit review and honest data coverage. It does not prescribe nutrient targets or promise health/longevity outcomes.

Phase 1: installable mobile PWA, local-first manual diary, photo + note, text, in-app microphone recording with explicit stop and local playback on supported browsers, editable nutrition/portion, explicit one-time save, favorites/recent, autosaved drafts, selected local date/history, manual total/active energy with coverage, 7/30 previous calendar dates, offline, versioned backup/restore and clear error states. Unknown is not zero. A draft is not a logged meal. Rolling windows use explicitly completed logging plus known whole-day total; missing days are not estimated. No auto log, diagnosis, account, sync, workouts, barcode, what-if simulator, model selector or paid dependency.

Optional text/photo estimation and transcription use explicit consent, bounded inputs, a finite quota and pinned Cloudflare-hosted providers, editable review and a manual fallback. The current public release has actual synthetic EN/RU text and EN speech-to-estimate evidence; photo and additional-language accuracy are not accepted yet. Operator Free/no-payment attestation is not an unlimited-free guarantee. No model result is invented; when configuration/capacity is absent, capture remains local and the unavailable analysis is explicit.

Phase 2: native Android Health Connect after accepted PWA and real Android build/test. Phase 3: native iOS HealthKit after Android acceptance and real signing/device access. Native adapters must preserve manual priority, selected-day interval, source/freshness, total vs active/resting, missing/partial coverage, deduplication, consent/revocation and zero vs unknown. Never sum an active energy value into a total. No native integration claimed for the PWA.


### Planned next versions (not current PWA functionality)

1. Android native with permissioned Health Connect data import; the separate compiled candidate is not a published native app and needs durable signing, physical-source and device acceptance.
2. iOS native with permissioned Apple Health (HealthKit), subsequent to Android acceptance; planned, not built, signed, or physically tested.

Neither is browser-based access to native health data. The current PWA continues to accept manual dated total expenditure, distinguish partial/unknown data, and avoid inventing totals.
