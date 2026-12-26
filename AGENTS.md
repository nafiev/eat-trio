# EatTrio contributor guide

This is a small, local-first PWA. Start with [README.md](README.md), then
[docs/PRODUCT.md](docs/PRODUCT.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md),
and [docs/STATUS.json](docs/STATUS.json). These files describe intended
scope and observed evidence; validate current source yourself.

## Orientation

- `src/domain.js`: pure calendar, portion, nutrient, expenditure and coverage semantics.
- `src/journal.js`: pure transactional draft, receipt, completion, repeat and favorite operations.
- `src/store.js`: IndexedDB snapshot validation and bounded backup/import.
- `src/capture.js`, `src/screens.js`, `src/app.js`: UI rendering, local media and serialized actions.
- `src/voice.js`, `src/photo-ai.js`, `src/ai-capabilities.js`, `src/jpeg.js`: browser media consent and optional API boundary.
- `src/pwa.js`, `scripts/build.mjs`: static shell readiness, deterministic build and service worker.
- `api/`: server-only optional service-bound provider code; not part of the static assets. Current live vs local/physical evidence is explicit in `docs/STATUS.json`.
- `tests/`: pure Node test modules and optional real-browser QA. `api/*.test.mjs` uses mocked providers.
- Native Android lives on a separate candidate branch; it must not be confused with the web build.

## Commands

```sh
npm run verify      # no dependency install, keys, provider calls, or network required
npm run serve       # local build at http://127.0.0.1:4173
```

See [docs/REPRODUCIBILITY.md](docs/REPRODUCIBILITY.md) for browser test-only
dependencies and exact commands. Do not point automated synthetic browser tests
at a user's existing diary profile.

## Invariants to preserve

1. A draft is never intake. Only explicit confirmation commits; identical
   confirmation and concurrent taps/tabs must not duplicate meals.
2. Unknown is null, distinct from a measured/entered zero. Never imply
   complete intake or expenditure if coverage is missing.
3. Balance is recorded intake minus comparable total expenditure; active
   energy and partial/unknown historical data are not a whole-day total.
   Rolling summaries explicitly report covered dates, not imputed missing days.
4. Portion changes scale each known base nutrient independently. Editing a consumed
   total must invert the current valid portion ratio to update the reference;
   never double-scale or overwrite untouched source precision. Preserve provenance,
   null versus zero, and raw fractional precision; round presentation only.
5. Use local civil date labels/24-hour clock for diary and actual ISO timestamps
   for record versions. Do not use UTC date rollover as the diary day.
6. Local storage operations validate before commit. Additive restore previews
   conflicts and never silently replaces records. Keep saved data safe on errors.
7. Never auto-send media. Microphone audio remains transient until a distinct
   consented action; image analysis transmits only selected normalized image and
   note. Validate capability, request/result and current draft identity. Strip nonessential JPEG metadata from freshly encoded and old outgoing assets; independently validate on the server. Never
   require AI for the manual core, invent estimates, log sensitive content or
   expose provider keys.
8. Auto-detected speech may be wrong. Show only provider-reported language and evidence-based caution; preserve editable transcript and playback until explicit discard/use. Never equate HTTP 200 with language accuracy.
9. A static provider-absent response is not AI success. Keep any paid route,
   missing privacy/Free attestation and exhausted budget closed. Consent is scoped
   to provider, purpose and policy version, revocable and never auto-sends.
   Daily counters reset lazily at UTC midnight; existing lifetime counters never
   reset on deployment. The app update must preserve user records, await an idle
   single-window explicit action and verify the exact waiting cache.
   The live, bounded Groq text/audio alternative must be disabled if operator Free/no-payment,
   exact dedicated model/key allowlist or ZDR cannot be verified; an explicit
   provider-specific action and independent atomic gate are mandatory. Never
   use it to bypass existing application caps or send data automatically.
10. Responsive one-hand logging, keyboard focus, fixed main nav/dock and draft-safe
   brand navigation are explicit acceptance requirements. Native picker must be
   invoked on the actual user gesture; cancel creates no new draft. Modal detail
   must preserve selected date and return focus; do not obscure scrollable controls. Do not shrink hit
   targets or hide the final scrollable controls to fit more text.

## Change and verification policy

Prefer narrow changes in the responsible module plus focused regression tests.
Run the affected tests first, then `npm run verify`. If interactive behavior is
changed, rerun real-browser scenarios and record precise environment,
fixtures, source revision, result and limitations in the acceptance evidence.
Do not describe mocked provider responses, emulation or compilation as
physical device/provider validation.

No secrets, health data, private project links or real personal media in this
public repository, test logs or build assets. Keep generated data in ignored
directories. Do not enable remote provider, change deployment, signing,
license or access policy without the applicable owner authorization. No
hosted build artifacts; installable releases require separately verified
identity and distribution approval. Standard public CI is test/build only.

This guide is for reproducibility and safe maintenance, not a direction to
reviewers to alter their evaluation criteria.
