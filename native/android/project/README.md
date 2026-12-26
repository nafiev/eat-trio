# EatTrio Android native pilot (Phase 2; not deployed)

Separate package org.nafiev.eattrio, minSdk28/target+compile36. Pinned AGP8.13.2, Gradle8.13, Kotlin2.3.20, stable Health Connect1.1.0/WebKit1.18.0. Build only with already licensed SDK36/platform-tools/build-tools36.0.0 and JDK17+; no new licence acceptance implied.

Gradle official distribution SHA256 for 8.13-bin:
20f1b1176237254a6fc204d8434196fa11a4cfb387567519c61556e8710aed78
Source https://gradle.org/release-checksums/.

Run with verified Gradle:
```
gradle -p native/android/project --no-daemon :app:assembleDebug :app:testDebugUnitTest :app:lintDebug -PeattrioAssetsDir=/absolute/path/to/native-web-assets
```
Native assets are only explicitly whitelisted static files. No SW or public deploy metadata packaged. The independent debug signer is a pilot identity, not a durable production signing identity. No release key should be sourced from another product. Merged manifest, APK contents, and device QA are mandatory before claiming readiness.

WebView: immutable bundled assets origin only. Native bridge `EatTrioNative.postMessage` receives validated status/requestConsent/readSelectedDay and replies with JSON via message event. `EatTrioBackup.postMessage` accepts bounded explicit saveBackup; SAF single-file JSON result, no arbitrary destination. Native permission rationale and user consent. No external resources/INTERNET, write/background/history health, camera or broad storage permissions. Native Android WebView file input (single image/JSON) uses system document picker. Actual Android compile/device/SAF permissions and restore unverified until CI and physical test.
