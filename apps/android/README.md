# Festi for Android

A small shell around the web app: it asks for your station's address, opens it, keeps the music going with the screen
off and puts it on the lock screen. Plain Java and the Android platform, no libraries.

- `MainActivity`: the start screen and the web view. Links that leave your station open in the browser.
- `PlayerService`: the foreground service, media session and notification.
- `StationAddress`: turns what you type into the address to open. Mirrors `apps/site/src/station.ts`.

The web app talks to it through `apps/web/src/lib/android.ts`.

## Build

Needs JDK 17, Gradle 8.13 and the Android SDK (platform 36). GitHub Actions does this for every release.

```bash
gradle assembleRelease -PfestiVersion=3.0.0     # app/build/outputs/apk/release/app-release.apk
```

The address logic can be tested with nothing but a JDK:

```bash
javac -d build/test app/src/main/java/app/festi/android/StationAddress.java test/StationAddressTest.java
java -cp build/test StationAddressTest
```

## The signing key

Android only updates an app when the new version is signed with the same key. Releases use the key in the repository
secrets `ANDROID_KEYSTORE` (base64) and `ANDROID_KEYSTORE_PASSWORD`, alias `festi`. Without them the build signs with a
one-off key: it installs, but the next version asks people to uninstall first.
