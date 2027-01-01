# Product scope

EatTrio — 3 key nutrition metrics for longevity. Calories · Protein · Fiber.

Problem: repetitive logging can obscure the everyday picture, and imprecise meal estimates or missing expenditure can create misleading numbers. EatTrio combines a fast, local diary with explicit review and honest data coverage. It does not prescribe nutrient targets or promise health/longevity outcomes.

Phase 1: installable mobile PWA, local-first manual diary, photo + note, text, in-app microphone recording with explicit stop and local playback on supported browsers, editable nutrition/portion, explicit one-time save, favorites/recent, autosaved drafts, selected local date/history, manual total/active energy with coverage, 7/30 previous calendar dates, offline, versioned backup/restore and clear error states. Unknown is not zero. A draft is not a logged meal. Rolling windows use explicitly completed logging plus known whole-day total; missing days are not estimated. No auto log, diagnosis, account, sync, workouts, barcode, what-if simulator, model selector or paid dependency.

Optional text/photo estimation and transcription use explicit consent, bounded inputs, a finite quota and pinned Cloudflare-hosted providers, editable review and a manual fallback. The current public release has actual synthetic EN/RU text and EN speech-to-estimate evidence; photo and additional-language accuracy are not accepted yet. Operator Free/no-payment attestation is not an unlimited-free guarantee. No model result is invented; when configuration/capacity is absent, capture remains local and the unavailable analysis is explicit.

## Native roadmap (status at 1 January 2027)

**Phase 2 — Android:** [0.2.5-pilot](https://github.com/nafiev/eat-trio/releases/tag/android-v0.2.5-pilot) is a published signed GitHub prerelease (versionCode 6), separate from the public PWA and its main-branch web source. It is a pilot, not a Play Store release or completed physical-device acceptance.

The Android calorie tile defaults to Remaining (optional Eaten); a tap opens the detail sheet. Let I be logged intake, B the local estimated resting energy, A the selected day's effective active energy (explicit manual override, including zero, or a valid fresh Health Connect active measurement in Auto), D a positive planned deficit and S a positive planned surplus. Estimated goal G = B + A − D + S, with remaining R = G − I. The fill compares I against G. Unknown data stays unknown; if B or A is missing the labelled fixed target fallback is used and adjustment is paused. Actual recorded balance I − comparable measured/entered total expenditure is separate; active calories are never added again to a measured total. The goal is an estimate, not measured TDEE or individualized nutrition advice.

The native pilot includes gram-based meal/ingredient weight adjustment with local recalculation, fat and carbohydrate detail beneath the three primary metrics, compact diary navigation, Favorites/Recent and Settings. Public update metadata is checked anonymously at entry and every 30 minutes while open; a qualifying signed higher version is offered for explicit download/install, with Android's system confirmation. No silent installation. Physical Health Connect source/permissions, camera/gallery, microphone, backup and a real subsequent in-place update remain acceptance work.

**Phase 3 — iOS:** permissioned Apple Health / HealthKit follows Android acceptance; planned, not built, signed or physically tested.

Neither integration is browser-based access to native health data. The current Phase 1 PWA remains the installable local-first web diary using manual dated expenditure and honest coverage. See [acceptance evidence](ACCEPTANCE.md) and [machine-readable status](STATUS.json).
