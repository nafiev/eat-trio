# Android-only bundled Health Connect panel

Copy `native-panel.mjs`, `native-panel.css` and `../../contract/energy-policy.mjs` into the **root of the packaged web assets** next to Phase 1's index.html. In the packaged index only, add a stylesheet in head and `<script type="module" src="./native-panel.mjs"></script>` after the existing app module. Never change the live PWA; code and UI require the exact appassets HTTPS origin and native bridge.

The adapter reads only the existing validated diary via `openStore().read()`. Native snapshots and preference use separate IndexedDB eattrio-health-connect-v1 / days / YYYY-MM-DD|zone. They are not added to the manual diary, its backup or rolling balance. A native balance is a separate preview only, enabled solely by explicit selection and the existing coverage/freshness policy. No source replacement, network, raw records or permission background requests. Native total coverage currently may not be provable: display values as measured but label coverage unverified; no comparison when policy rejects. Android actual permission/aggregation/device acceptance remains pending.

## Compact Android shell and local capture

The packer alone adds the compact Home disclosures: the effective active
amount/source and estimate/fallback are visible, with profile/override controls
inside the budget disclosure. Health Connect has a separate status disclosure
retaining permissions, refresh, total comparison, automatic opt-in and
coverage. No stored energy semantics, public web source or deployment change.

Text, Voice, Gallery and Camera are available as separate actions. Android
Voice uses the browser's real bounded MediaRecorder (45 seconds, 2 MiB), only
after an explicit local `EatTrioVoice` arm reply from the trusted appassets
main-frame bridge. Audio plays from a transient blob URL, is released when
discarded or on leaving the draft, and is neither uploaded nor backed up.
There is no automatic transcription or remote inference in this pilot.
Users type/edit the meal description and nutrition manually. Camera uses the
existing direct `capture="environment"` picker; Android chooser/device
permissions and hardware remain separate physical acceptance gates.

`EATTRIO_APPROVED_DIST="$PWD/dist" node --test native/android/ci/pack-ux.test.mjs`
tests the exact package. `native/android/ci/browser-compact-native.py` exercises
320×700 and 390×844 synthetic appassets browser contexts using an emulated
microphone signal, mock native bridge and file chooser; it records geometry,
screenshots and the manual diary, not actual Android hardware.
