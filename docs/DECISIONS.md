# Product discovery and decisions

**Evidence boundary:** this is a hackathon prototype, not a controlled user
study. Requirements and visual alternatives were explored during planning,
followed by event implementation and formative physical-device feedback.
There are no verified adoption metrics, representative interviews, clinical
outcomes or claims of market-wide novelty.

## Problem framing

Using [Jobs to Be Done](https://www.christenseninstitute.org/theory/jobs-to-be-done/),
the proposed job is: **when I eat or move throughout the day, help me keep a
trustworthy, low-friction food and energy record without turning logging into
a second job.** That framing is a product hypothesis. The everyday
circumstances include short mobile interactions, incomplete records, repeated
meals, uncertain portions and intermittent connectivity.

The discovery process considered alternatives before code: a manual diary,
photo-assisted entry, voice capture, automated estimates, many metrics versus
three selected metrics, and browser-first versus native-first delivery.
Multiple mobile visual directions were compared; the chosen design kept the
primary figure large and frequently used actions prominent, with detailed
review, rolling windows and settings on their own surfaces.

The current product is not intended to recommend calorie, protein or fiber
targets. The user supplies or edits recorded values; an estimate remains an
estimate and the interface distinguishes partial data from a whole-day total.

## Decisions and trade-offs

| Decision | Why | Trade-off / next test |
|---|---|---|
| Calories, protein and fiber first | A compact overview is easier to scan than a large nutrient dashboard | Does not cover all nutrition goals; test what users actually consult before adding metrics |
| Explicit review and confirmation | Portion and estimates can be wrong; an unfinished draft cannot change totals | Extra review step; recent/favorite repeat reduces friction |
| Unknown, zero and coverage distinct | A missing intake or expenditure record is not evidence of zero or a complete deficit | More nuanced labels; test comprehension rather than simplifying into false precision |
| Local-first web PWA | Cross-platform access, no account, no mandatory paid service, offline core | Browser storage may be cleared; export and restore are explicit |
| Native health access separated | A PWA cannot acquire Android Health Connect/Apple HealthKit entitlements by installation | Independent native candidates need real platform QA and signing |
| Optional AI behind consent and hard budgets | Faster capture is potentially valuable; health-related media should not be sent automatically or incur hidden costs | Live optional route is operator-attested Free, bounded and evaluated with synthetic fixtures; no claim of availability beyond observed tests or universal recognition. Manual remains independent. |
| Small modules and deterministic build | Reproducible test, repair and handoff without a managed runtime or account | Optional browser QA requires a separate test environment |

## Formative test and iteration

An early real browser run exposed a draft/photo timing issue; the serialized
draft flow was corrected and tested again. Subsequent physical phone feedback
identified poorly aligned native file input presentation, inadequate
keyboard-only voice guidance, navigation hidden below the scroll area and
a non-clickable brand. The implemented follow-up uses actual labeled file
inputs, in-app audio recording and playback, fixed main navigation, and
draft-safe brand return.

These decisions align with [Nielsen's usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/):
visible status, user control, consistency, error prevention, and recognition
rather than memorization. The evidence is the observable behavior and tests,
not an assertion of full heuristic conformance. Responsive viewport, draft
recovery and media failure testing are listed in [ACCEPTANCE.md](ACCEPTANCE.md).

## What to learn next

1. Observe new users completing the synthetic or their own **locally stored**
   meal flow with informed consent. Measure completion time, errors,
   abandonments and whether they understand recorded versus estimated energy.
2. On actual Android/browser devices, verify camera/gallery and microphone
   permissions, installation, offline reopen and backup.
3. After a verified no-charge/private provider is enabled, separately assess
   speech and photo estimate accuracy using consented or synthetic samples,
   correction burden, unknown handling and latency. A photo cannot establish
   exact ingredients or portions without additional evidence.
4. Before adding native tracking or more metrics, verify actual source
   coverage and usefulness. Clinical efficacy and sustained habit change
   would require independent appropriate research.
