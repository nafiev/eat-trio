# Explicit Groq text/audio alternative — operator policy and qualification

The current release enables the server-side pinned text and audio alternatives, qualified with one real synthetic request each (see evidence below). It does **not** change primary Cloudflare routes, never automatically sends food/audio to another provider, and is not a way around app-wide daily/lifetime caps. Only an explicit new action after Groq-specific notice/consent may use it. Photo preview remains disabled. All optional routes fail closed without required operator attestations and a verified persistent budget.

## Exact model contracts

| Purpose | Exact pinned ID | Free published limits (account-specific) | Mode |
|---|---|---|---|
| Text meal description | `openai/gpt-oss-120b` | 10 RPM, 100 RPD, 8,000 TPM, 200,000 TPD | production catalog |
| Speech recording | `whisper-large-v3` | 10 RPM, 100 RPD, 1,800 audio seconds/hour, 7,200 audio seconds/day | production catalog; automatic language; reviewed transcript |
| Image + optional note | `qwen/qwen3.8-27b` | 10 RPM, 100 RPD, 8,000 TPM, 200,000 TPD | **preview evaluation only**, OFF by default; separate operator decision and user consent |

Official source snapshots: [Rate limits](https://console.groq.com/docs/rate-limits), [Models](https://console.groq.com/docs/models), [Structured outputs](https://console.groq.com/docs/structured-outputs), [Vision](https://console.groq.com/docs/vision), [Speech-to-text](https://console.groq.com/docs/speech-to-text), [Data controls](https://console.groq.com/docs/your-data), [Projects](https://console.groq.com/docs/projects), [Model permissions](https://console.groq.com/docs/model-permissions), [Billing FAQs](https://console.groq.com/docs/billing-faqs). Recheck these immediately before activation; no model catalog price implies actual account Free.

## Gate: all mandatory, otherwise leave disabled

1. Operator checks actual Groq project/account is **Free**, no payment instrument/automatic paid upgrade; confirms current account-wide rate limits and headroom, and actual Zero Data Retention for Chat Completions and Transcription. Default data handling is not equivalent to verified ZDR. A paid-tier spend limit is not a substitute. No key from another app/bot, no key read or transfer into chat.
2. Create a dedicated project/key through Groq's authorized dashboard only after the operator authorizes the pilot. Limit the project model permissions to the exact IDs enabled. Validate model availability and limits at the authenticated dashboard or GET model catalog; GET does not prove billing or privacy status. Never enable tools, batch, paid tiers, dynamic model selection, or automatic alternate model routing.
3. Provision securely into the dedicated server Worker secret `EATTRIO_GROQ_API_KEY` using an authorized secret interface. Never export to client, repository, command history, logs or public CI. Do not repurpose a different project's key. Disable or remove the pilot if account plan, key, ZDR, allowlist or terms change.
4. Apply additive `api/groq-schema.sql` once to the exact existing app quota database after verifying existing row counts and counters; read back existing identical aggregate counters and one new row. **Never recreate, reset, or replace either ledger.** The current release applied the additive migration, with old aggregate rows unchanged. If schema absent, inference fails closed.
5. Explicitly configure server-side flags `EATTRIO_AI_ENABLE=1`, `EATTRIO_GROQ_ENABLE=1`, `EATTRIO_GROQ_FREE_CONFIRMED=1`, `EATTRIO_GROQ_NO_PAYMENT_CONFIRMED=1`, `EATTRIO_GROQ_ZDR_CONFIRMED=1`, `EATTRIO_GROQ_DEDICATED_KEY_CONFIRMED=1`, and `EATTRIO_GROQ_ALLOWED_MODELS=openai/gpt-oss-120b,whisper-large-v3`. Flags are attestations, not independent billing API validation. No activation if any is unverified. Optional photo preview requires additional separate authorization, exact appended model and `EATTRIO_GROQ_PHOTO_PREVIEW=1`; do not claim production reliability or automatically use it.
6. Before any real user's data, confirm exact model routes using bounded non-personal synthetic fixtures, exact zero-charge Free dashboard evidence, correct text/image/transcript, error handling and existing app quota readback. Never log raw input/output, key or provider diagnostics. Verify explicit separate browser consent and no POST without it. Test one request per cooldown, no duplicate save and no automatic retry. If a response, account status, schema or capability is uncertain, disable and preserve manual entry.

## Routes and limits

Existing GET `/api/capabilities` retains primary fields and aggregate `quota`; additive `fallback` has text/voice/photo with boolean configured and exact model (null when disabled), photo preview=true. Configured is not a provider-capacity guarantee. No key, billing details or input in response.

Same-origin POST `/api/fallback-analyze-text`, `/api/fallback-transcribe`, `/api/fallback-analyze-photo`; respectively `X-EatTrio-Consent: groq-text|groq-voice|groq-photo` and optional exact `X-EatTrio-Fallback-Model`. Same validated body as primary. Client must require configured exact model + aggregate quota ready, separate consent, and deliberate alternate action; do not resend automatically. Only consider alternatives after typed provider capacity/unavailable failures, **not** app quota, invalid input, consent, ambiguous timeout or unverified model responses. No automatic retry, redirects, tools or alternate providers. Manual entry remains available.

Persistent D1 single gate across Groq models: at least 65 seconds between attempts; 20 total Groq calls/day (40 lifetime), conservative reserved tokens <=7,500/request and 100,000/day, audio <=45s/request (at least 10s charged against local allowance) and 900s/day. These are deliberately smaller than published Free limits and not proof of headroom across unrelated projects. Text/vision budget uses UTF-8 bytes plus 1,024 framing reserve, output <=700 and 2,048 image tokens; rejects overlong input rather than guessing. Groq reservation precedes existing app-wide atomic reservation; if latter rejects, no provider request, no refund of conservative local reservation. No retries, counter resets, or rollover of lifetime cap. Common gate blocks simultaneous different models. Failed upstream requests consume both reservations.

**Operational rollback:** set `EATTRIO_GROQ_ENABLE=0`; keep all ledger rows/counters, primary unchanged. Revoke dedicated key in Groq if no longer in use. Verify no alternative configured/POST permitted; never clear counters to reopen service.

## Observed production qualification · 27 December 2026

The dedicated server secret and exact model allowlist were configured after the operator confirmed Free/no-payment, dedicated key and ZDR. That is an operator attestation, not independently audited billing or provider account-policy metadata. No secret values were accessed or printed. The current deployment uses the same D1 database with one additive separate Groq ledger row; all prior aggregate counts were unchanged by migration.

- `openai/gpt-oss-120b`: HTTP 200, 5.297 s, two large boiled eggs + 150 g apple with skin/no added oil. 235 kcal, 12.5 g protein, 3 g fiber, explicit item quantities and egg-size assumption.
- `whisper-large-v3`: HTTP 200, 11.277 s on 3.635 s synthetic English WAV, exact “I ate two boiled eggs and one medium apple, no oil.” with reported language `en`.
- Only these two inference requests; 82.57 s between reservations, both counted in persistent aggregate and independent ledgers. No retry, photo preview, actual personal speech/photo or separate Cloudflare inference test.
- Production capability reports exact text and voice models configured, Groq photo false. This is not a guarantee of future quota, response quality, language coverage or provider availability. Local actual-browser/SQLite mocked tests separately prove denial, opt-in, cooldown, review and one-time commit.
