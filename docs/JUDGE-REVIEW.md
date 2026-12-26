# Review guide · ETHChiangmai & Longevity Hackathon 2026

[Live product](https://eat-trio.pages.dev/) · [Public event overview](https://chiangmai.devfolio.co/overview) · [Technical evidence](ACCEPTANCE.md) · [Machine-readable status](STATUS.json)

This guide maps the organizer-provided opening judging rubric to concrete
files and demonstrations. It is not a self-score or a prediction of judging
results. The organizer describes Longevity as a product-focused track without
a Web3 requirement; any tech stack is welcome.

## Judging criteria

| Weight | Organizer criterion | What a reviewer can inspect | Evidence boundary |
|---:|---|---|---|
| 30% | Problem and value | [Product scope](PRODUCT.md), [decision record](DECISIONS.md), 60-second README walkthrough: repeated logging friction, unknown vs zero, three useful nutrition metrics, honest recorded energy balance | Product hypothesis; no fabricated clinical outcome, market adoption or validated retention |
| 30% | Implementation and usability | Live PWA, `npm run verify`, [acceptance](ACCEPTANCE.md), actual local drafts/storage/idempotence, media capture, responsive fixed nav, offline/backup | Browser tests use synthetic data and emulated devices; real microphone permission, browser installation and physical Health Connect still require device acceptance |
| 20% | Innovation | Compact integrated workflow, honest coverage/provenance, independent local-first project, secure optional modality extension | Pre-event research/planning and domain experience informed the independent event implementation; no claim of worldwide novelty or patented technology |
| 15% | Sustainability | No mandatory service account, runtime packages, paid inference or remote diary; offline core, versioned backup, small module map, [reproduction guide](REPRODUCIBILITY.md) | Free-first local diary; optional provider allocation is finite and external plans can change. No paid fallback; typed/manual core independent. |
| 5% | Presentation | Live demo, clear [README](../README.md), runnable arithmetic fixture and visible tested/staged/planned boundaries | No screenshots of private media, staged result represented as live, or invented user/test metrics |

## Eligibility and integrity checkpoints

The supplied opening rubric identifies safety, informed data consent and
submission integrity as pass/clarify/fail conditions rather than a percentage
bonus. Relevant controls are visible in source and tests:

- **Safety:** this is a nutrition diary, not a clinical diagnosis, treatment,
  personal prescription or promise of longer life. Unknown values remain unknown.
- **Consent and data ownership:** the manual diary needs no server account.
  Audio recording is local until an explicit transcription action; photo
  analysis requires consent and a configured gateway. No fabricated estimate,
  silent upload, paid fallback or hidden provider capability. Backups are
  explicit and conflict-safe. See [architecture](ARCHITECTURE.md).
- **Integrity:** the independently implemented event repository records actual
  build chronology; planning and documentation are distinct from the event
  application implementation. Only event contributions are asserted. Native
  candidate compile success, mock AI outputs, physical tests and live provider
  calls are separate evidence levels.

The opening rubric does not require revenue, global novelty or a specific
software license. Project licensing remains an owner decision; see
[third-party notices](../THIRD_PARTY_NOTICES.md).

## Suggested independent evaluation

1. Open the live site in a fresh browser profile. Follow the synthetic demo
   in the README; verify 950 kcal / 52.5 g protein / 17.5 g fiber, expenditure
   of 2,000 total kcal and balance −1,050. Enter active-only energy and check
   that balance is not presented as a comparable total.
2. Verify a photo/text draft is recoverable without changing the diary totals;
   repeat a favorite, then confirm one draft once.
3. Check 7/30-day coverage with missing dates, scroll main screens and select
   the brand from capture or review.
4. Test offline **after** confirming the shell is ready; verify export/restore
   in a fresh synthetic browser profile. Do not import real private diary files.
5. Optional live AI: use a non-personal description/photo or short synthetic recording only after explicit consent and checking the finite allowance. Primary Gemma/Whisper and the separately qualified text/audio Groq alternative expose typed failures; manual review is always available. No implicit provider switch, universal ASR or clinical accuracy claim. Mocked tests are not live provider evidence.
6. Clone the public repository and run `npm run verify`; optionally reproduce
   the actual browser QA. Compare the exact deployment source and shell
   identifiers in [STATUS.json](STATUS.json).

No assumption is made that automated reviewer agents use specific heuristics;
the same evidence is intended to be clear to both human and machine readers.


### Planned next versions (not current PWA functionality)

1. Android native with permissioned Health Connect data import; the separate compiled candidate is not a published native app and needs durable signing, physical-source and device acceptance.
2. iOS native with permissioned Apple Health (HealthKit), subsequent to Android acceptance; planned, not built, signed, or physically tested.

Neither is browser-based access to native health data. The current PWA continues to accept manual dated total expenditure, distinguish partial/unknown data, and avoid inventing totals.
