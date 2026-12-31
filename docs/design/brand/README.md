# Brand: name, icon, splash

Status: **applied** to `App_Resources/` (name, icon, notification icon, splash) on Android (checked on the emulator, day and night) and iOS (resources written and prepared, **not run on a simulator or device**). Preview images: `../previews/16-brand-name-and-mark.png`, `17-brand-app-icon.png`, `18-brand-splash.png`. Boards: `../boards/{Brand,AppIcon,SplashiOS,SplashiOSLight,SplashAndroid,SplashAndroidLight}.dc.html`.

## Name

**Overtone** (lower case in the wordmark: `overtone`). An overtone is a higher tone that sounds above a note and gives it its colour. The mark is that picture: the first three partials of a note as three bars, the fundamental tallest, then the 2nd and 3rd harmonics, each quieter than the one before. Three tones for three sources (Local, Tidal, YouTube Music), heard as one sound.
Tagline: *Every source, one sound.*

Availability is **not verified**. A quick web search found no music player or streaming app called Overtone (only a practice app, tuner apps and a meditation app), but store listings, trademarks, domains and the GitHub org were not checked. Alternates if it is taken: **Timbre**, **Tutti** (Tutti has sheet-music apps).

The name only changes the display name: `CFBundleDisplayName` in `App_Resources/iOS/Info.plist` and `app_name` in `App_Resources/Android/src/main/res/values/strings.xml` (was `"Music Player"`). Bundle id, package name and repo name stay.

## The mark

Three vertical pills on a 108 x 108 grid (same grid as the Android adaptive icon), all vertically centred on y = 54, width 12, fully rounded ends, 7 units apart. Left to right:

| Tone | x | height | colour (dark) | colour (light) |
|---|---|---|---|---|
| 1 fundamental | 29 | 52 | `#8C7BFF` | `#5B45D6` |
| 2 overtone | 48 | 34 | `#B7A9FF` | `#8470F0` |
| 3 overtone | 67 | 20 | `#E3DEFF` | `#A99BF7` |

Gaps are 7 units: do not close them (they keep the tones separate at 29 px). The mark spans x 29 to 79, y 28 to 80, inside the 66 dp Android safe circle. The icon background is a vertical gradient `#2D2187` to `#150E3A` with a soft radial glow of `#8C7BFF` at 30 % (centre 50 % / 42 %). On iOS the mark is scaled 1.12 inside the icon. Wordmark: Figtree 800, lower case, tracking -0.045 em.

`generator/export_brand_assets.py <dir>` rewrites every file below from these numbers (SVG, Android vector drawables, PNG).

## Files here

| File | Use |
|---|---|
| `mark-dark.svg`, `mark-light.svg`, `mark-mono.svg` | Mark only, transparent, tight viewBox. In-app logo (Welcome, About). |
| `ios-icon-default.svg` / `-dark.svg` / `-tinted.svg` and `ios-icon-*-1024.png` | The three iOS 18+ appearances, full square, no rounded corners (iOS masks it). |
| `ios-layer-background.svg`, `ios-layer-tone-1/2/3-*.svg` | Layers for an Icon Composer (`.icon`) file: the system adds the Liquid Glass depth, do not paint highlights. |
| `ic_launcher.xml`, `ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml` | Android adaptive icon, drop-in vector drawables (`res/mipmap-anydpi-v26/` for the first, `res/drawable/` for the rest). The monochrome layer makes the Material You themed icon. |
| `ic_stat_overtone.xml` | Notification small icon, 24 dp, white (use in the media notification and downloads). |
| `android-*.svg`, `notification-icon.svg` | The same as plain SVG, for editing. |
| `play-store-icon-512.png` | Play Store listing icon (full square). |

## Where each goes (NativeScript)

| Target | Location | Notes |
|---|---|---|
| iOS app icon | `App_Resources/iOS/Assets.xcassets/AppIcon.appiconset/` | Easiest: one 1024 px `ios-icon-default-1024.png` plus the dark and tinted variants (Xcode 15+ single-size icon set). Or an Icon Composer `.icon` file from the layer SVGs for the iOS 26 glass look. |
| iOS launch screen | `App_Resources/iOS/LaunchScreen.storyboard` | Static. Background `#0E0E14` (use a named colour with a light value `#F7F6FB`), mark `mark-dark.svg` / `mark-light.svg` centred at 104 pt wide, wordmark `overtone` 44 pt below it. No animation (iOS does not allow one). |
| Android launcher icon | `App_Resources/Android/src/main/res/` | The XML drawables above, `android:icon="@mipmap/ic_launcher"` and `android:roundIcon="@mipmap/ic_launcher"` in the manifest. |
| Android splash | `App_Resources/Android/src/main/res/values/` + `values-night/` | Android 12+ `Theme.SplashScreen`: `windowSplashScreenBackground` = `#0E0E14` (night) / `#F7F6FB` (day), `windowSplashScreenAnimatedIcon` = foreground drawable on a `#2D2187` circle (day: `#E3DEFF` with the light tones), `postSplashScreenTheme` = the app theme. Keep the icon inside the central 2/3 of the 288 dp area. |
| Launch animation | in app, first frame | See below. |

## Launch animation

The bars grow from their centre line, ease-out, 320 ms each, started 90 ms apart: fundamental first, then the 2nd and 3rd harmonic. Total about 600 ms, then the Home screen cross-fades in. With reduced motion on, show the final frame immediately. The splash (static on iOS, system-controlled on Android) must show the final frame so there is no jump.

## Rules

- Never recolour the bars by source: the source colours (`tidal`, `yt`, `local`) stay in dots and badges only.
- Keep three distinct lightness steps in the mono and tinted variants.
- Do not add text to the icon.

## As applied

- Android: `drawable/ic_launcher_*.xml` and `mipmap-anydpi-v26/ic_launcher(_round).xml` are the files above; API 24 and 25 use `mipmap-*/ic_launcher(_round).png` cut from the Play Store icon. `drawable/ic_notification.xml` replaces the PNG notification icons. The splash is `drawable/splash_icon.xml` (day) and `drawable-night/splash_icon.xml` on `splash_background`, set with the `android:windowSplashScreen*` attributes in `values-v31/themes.xml` (the unprefixed names are the AndroidX ones and the platform ignores them), plus `drawable/splash_screen.xml` as the window background before Android 12.
- iOS: `AppIcon.appiconset` is the single-size set with the dark and tinted appearances (no Icon Composer `.icon` yet). `LaunchScreen.storyboard` shows `LaunchLogo` (mark and wordmark, rendered from Figtree Bold, light and dark) on the named colour `LaunchBackground` (`#F7F6FB` / `#0E0E14`). Not done: the launch animation.
