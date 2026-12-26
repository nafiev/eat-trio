# Optional bounded AI gateway — not a prerequisite for the local diary

The public web app never embeds provider keys and checks same-origin
`GET /api/capabilities` before making an explicitly consented media upload.
The currently deployed static build does **not** claim any live AI provider.
A provider can be enabled only after its documented free/no-charge gate and
an actual synthetic integration test.

## Intended routes

- `POST /api/transcribe`: Deepgram Nova-3 multilingual, canonical PCM WAV mono
  16 kHz up to 45 s. The recording is not sent until explicit consent. Fixed
  endpoint; `mip_opt_out=true` and `redact_usage=true`; no fallback or retries.
  No provider key in a client bundle or repository. Deepgram's promotional
  $200 credit is finite, not a perpetual free service. Enable only after secure
  secret placement and verified current free balance with no payment and
  auto-recharge disabled.
- `POST /api/analyze-photo`: exact Gemma 4 26B via Cloudflare Workers AI when
  account's Workers Free plan is verified. Officially 10k neurons/day on Free
  and hard fail at exhaustion; not safe to enable by assuming the account
  plan. Only a normalized selected JPEG and optional note, after informed
  consent. No diagnosis, no automatic logging; editable approximate estimates
  with uncertainty and unknowns. No private uploads to a training/retention
  fallback.
- `GET /api/capabilities`: safe configuration booleans only, no personal data,
  no inference. Configured does not mean a provider is currently available.

## Security and cost controls

Mandatory separate D1 quota ledger (`schema.sql`), atomic reservation before a
provider call, no refund on error, lifetime and UTC day caps, idempotent
schema migration without resetting the counters. No provider call if budget
cannot be verified. Same-origin explicit consent header prevents ordinary
cross-site form posts; it is not an authentication mechanism, hence the
global hard quota also applies to unauthenticated callers. Keep provider and
Cloudflare **account-wide** no-charge guard; application quotas alone do not
guarantee zero cost if the provider account is billable.

Service-only Worker holds the bindings. Pages advanced mode proxy receives
only /api/*; static offline assets remain independent. Disable Worker
observability/body logs and any public workers.dev route, do not use external
gateway logging or paid fallbacks. This is a staged architecture, not a claim
of live availability. Raw media and transcripts are not stored server-side.

Required runtime setup (no values in Git):
- `EATTRIO_AI_ENABLE=1`, dedicated D1 binding `EATTRIO_AI_QUOTA`.
- Photo: `EATTRIO_CF_WORKERS_FREE_CONFIRMED=1`, dedicated AI binding `AI`.
- Voice: `EATTRIO_DEEPGRAM_NO_AUTORECHARGE_CONFIRMED=1` only after checking the
  credit and no-payment/auto-recharge settings; secret
  `EATTRIO_DEEPGRAM_API_KEY` entered directly in the dedicated service's
  encrypted secret settings by its owner. Never request plaintext in chat.

Official sources:
- https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
- https://developers.cloudflare.com/workers-ai/platform/pricing/
- https://developers.cloudflare.com/workers-ai/platform/data-usage/
- https://developers.cloudflare.com/changelog/post/2026-07-28-models-require-workers-paid/
- https://deepgram.com/pricing
- https://developers.deepgram.com/trust-security/your-data
- https://developers.deepgram.com/reference/speech-to-text/listen-pre-recorded

All included tests use synthetic fixtures and mocked non-network providers.

## Text and hosted voice extension (candidate, no live calls)

- `POST /api/analyze-text`: same-origin JSON `{text,consent:true}`, header
  `X-EatTrio-Consent:text`; up to 2,000 characters RU/EN, no other fields.
  Same pinned Cloudflare Gemma model and strict six-key estimate as photo;
  unknown amounts and nutrients remain explicit, user reviews before logging.
  Dedicated text table is additive and idempotent, no old cap migration/reset.
  20 text requests per UTC day, 100 lifetime. No refund on timeout/error.
- Hosted voice: set `EATTRIO_VOICE_PROVIDER=cloudflare-nova3` only after actual
  Workers Free verification, private binding and authorized RU/EN synthetic
  voice test. Exact `@cf/deepgram/nova-3` audio raw ReadableStream plus content
  type, `detect_language:true` (without language parameter), `mip_opt_out:true`; no direct provider secret or
  fallback. Same existing voice reservation/canonical WAV/45-second limit.
  HTTP model listed ZDR; free account allocation is shared, not unlimited.
- Existing direct Deepgram route remains only with its separate previously
  documented free-credit/no-autorecharge attestation; explicit selection
  `deepgram-direct` (legacy configured deployments may omit selection).
  No automatic switch between providers, even on failure.
- Capabilities add `textConfigured` boolean and `voiceProvider` string
  `cloudflare-nova3`, `deepgram-direct` or null. Neither means inference tested.

Production activation remains blocked until real account Free evidence and
authorized deploy path, not resolved by source tests. No AI inference calls
were made during this implementation. Hosted multilingual capability and raw
binding parameters are documentation-confirmed, not measured on this account:
https://developers.cloudflare.com/workers-ai/models/nova-3/
https://developers.deepgram.com/docs/nova-3-language-prompting
https://github.com/cloudflare/agents/blob/main/docs/agents/models.md

Cloudflare Gemma photo/text now requests strict six-key JSON schema; provider conformance and RU audio auto-detection require a controlled actual preview test.
