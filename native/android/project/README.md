# EatTrio Android native pilot (Phase 2; not deployed)

Separate package org.nafiev.eattrio, minSdk28/target+compile36, versionCode 6 / 0.2.5-pilot (release candidate; installed baseline 5 / 0.2.4-pilot). Pinned AGP8.13.2, Gradle8.13, Kotlin2.3.20, stable Health Connect1.1.0/WebKit1.18.0. Build only with already licensed SDK36/platform-tools/build-tools36.0.0 and JDK17+; no new licence acceptance implied.

Gradle official distribution SHA256 for 8.13-bin:
20f1b1176237254a6fc204d8434196fa11a4cfb387567519c61556e8710aed78
Source https://gradle.org/release-checksums/.

Run with verified Gradle:
```
gradle -p native/android/project --no-daemon :app:assembleDebug :app:testDebugUnitTest :app:lintDebug -PeattrioAssetsDir=/absolute/path/to/native-web-assets
```
Native assets are only explicitly whitelisted static files, including required root native-panel.mjs/native-panel.css/native-backup.mjs/energy-policy.mjs. No SW or public deploy metadata packaged. The independent debug signer is a pilot identity, not a durable production signing identity. No release key should be sourced from another product. Merged manifest, APK contents, and device QA are mandatory before claiming readiness.

WebView: immutable bundled assets origin only. Native bridge `EatTrioNative.postMessage` receives validated status/requestConsent/readSelectedDay and replies with JSON via message event. `EatTrioBackup.postMessage` accepts bounded explicit saveBackup; SAF single-file JSON result, no arbitrary destination. Native permission rationale and user consent. No external resources/INTERNET, write/background/history health, camera or broad storage permissions. Native Android WebView file input (single image/JSON) uses system document picker. This offline pilot supports manual meal entry and local gallery attachment (not camera capture, microphone or hosted AI). Its visible manual measured expenditure balance remains distinct from the estimated adaptive calorie budget and explicit Health Connect total comparison. See docs/ADAPTIVE-ENERGY.md. Imported readings and source choices remain separate from the portable diary/targets backup, and are stale after app restart or background. Current updated Android compile, native device, Health Connect provider and SAF physical behavior are unverified until a licensed SDK build and physical acceptance. See docs/ANDROID-HEALTH-CONNECT-CANDIDATE.md.


For the native-only compact UX, local camera/microphone and scoped private APK updater, see [ANDROID-PRIVATE-UPDATES-UX.md](../../../docs/ANDROID-PRIVATE-UPDATES-UX.md). Public shared web source is unchanged. Device QA remains required.

0.2.4-pilot restores consented AI capture through the existing bounded gateway, Android Photo Picker and native MediaRecorder; Android Back follows the in-app action. See `docs/ANDROID-INPUTS-CANDIDATE.md` and the separate calorie management specification. Public PWA deployment is unchanged.

**0.2.5-pilot is an Android release candidate pending acceptance and signing.** It changes Android meal editing to gram-based ingredient references and adds read-only fat/carbs in secondary details, preserves old data, emits backup v4 when ingredient data exists, and replaces the private OAuth updater with anonymous verified public release assets. V2 ingredient estimation is a separately gated API candidate, not deployed. The former SDK and product descriptions above are historical; the current package includes existing native camera, voice, Health Connect and bounded consented AI. This candidate also compacts calorie management, adds independent horizontal Favorites/Recent lanes, uses a single History date picker, and groups Settings with compact update information. Current browser suites are `browser-adaptive-native.py`, `browser-compact-native.py`, and `browser-home-history.py`; `browser-native.py` is the superseded earlier-pilot regression, not a v0.2.5 test. The scoped native release and v2 API qualification are authorized only after verification; public PWA deployment remains separate and is not part of this candidate.
