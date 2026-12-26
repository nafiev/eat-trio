# Product scope

EatTrio — 3 key nutrition metrics for longevity. Calories · Protein · Fiber.

Problem: repetitive logging can obscure the everyday picture, and imprecise meal estimates or missing expenditure can create misleading numbers. EatTrio combines a fast, local diary with explicit review and honest data coverage. It does not prescribe nutrient targets or promise health/longevity outcomes.

Phase 1: installable mobile PWA, local-first manual diary, photo + note, text, in-app microphone recording with explicit stop and local playback on supported browsers, editable nutrition/portion, explicit one-time save, favorites/recent, autosaved drafts, selected local date/history, manual total/active energy with coverage, 7/30 previous calendar dates, offline, versioned backup/restore and clear error states. Unknown is not zero. A draft is not a logged meal. Rolling windows use explicitly completed logging plus known whole-day total; missing days are not estimated. No auto log, diagnosis, account, sync, workouts, barcode, what-if simulator, model selector or paid dependency.

Optional photo estimation and transcription interfaces use explicit consent, bounded inputs, an independently verified no-charge server-side gateway, editable review and a truthful manual fallback. No model result is invented; when the gateway is absent, photo and voice capture remain local and the unavailable analysis is explicit. The current static release has no active remote provider.

Phase 2: native Android Health Connect after accepted PWA and real Android build/test. Phase 3: native iOS HealthKit after Android acceptance and real signing/device access. Native adapters must preserve manual priority, selected-day interval, source/freshness, total vs active/resting, missing/partial coverage, deduplication, consent/revocation and zero vs unknown. Never sum an active energy value into a total. No native integration claimed for the PWA.
