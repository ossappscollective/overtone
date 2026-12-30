# Design system (v2)

> **Screens: see [`docs/design/`](design/README.md).** Previews of every screen (iOS and Android, dark and light), the measured spec in [`design/SCREENS.md`](design/SCREENS.md) and the boards with every value. This file is the source of truth for **tokens, fonts, icons, the component list and the platform rules**; `SCREENS.md` wins for the layout of a screen.

Direction: **quiet, tonal, artwork-led**. Neutral surfaces, one violet primary for actions, source colours only as small dots and badges; the cover art carries the colour. The layout is shared, the chrome is native: iOS 26 is Liquid Glass (glass bars and mini player, circles, system sheets), Android is Material 3 Expressive (tonal surfaces, cookie shapes, wavy progress). Both read the same tokens.

## Tokens (`design/tokens.json` generates `app/_tokens.scss`, `app/tokens.ts`, `app/themes/default.json`, the Android `md_theme_*` colours)

Run `node scripts/generate-tokens.mjs` after editing the json (`design/tokens.test.ts` fails when the generated files drift). Colours are hex only; translucent ones are `#RRGGBBAA` in the json, `#AARRGGBB` in `tokens.ts` (the NativeScript order). Components read `var(--mpName)` in scss or `$tokenColors` in code, never a hex literal (`design/noHexInSvelte.test.ts`).

| Token | Light | Dark | Used for |
|---|---|---|---|
| `background` / `surface` / `surface2` | `#F7F6FB` / `#ECEAF4` / `#E1DEEC` | `#0E0E14` / `#17171F` / `#21212B` | page, cards and segments, raised (mini player, header buttons) |
| `surface3` | `#D6D3E3` | `#2B2B37` | switch off track, sheet fallback |
| `ink` / `ink2` / `ink3` | `#14131C` / `#464455` / `#5E5C70` | `#E8E6F2` / `#BDBACB` / `#9A97AB` | text, secondary text, tertiary text (all >= 4.5:1 on the three surfaces) |
| `primary` / `onPrimary` | `#5B45D6` / `#FFFFFF` | `#B7A9FF` / `#1D0F66` | filled controls, links, playing row |
| `tint` / `onTint` | `#E3DEFF` / `#1D0F66` | `#3A2C94` / `#E3DEFF` | tonal controls, selected chip, tab indicator, quality pill |
| `outline` | `#CFCBDD` | `#3A3A48` | unselected chip border (Android) |
| `hairline` / `hairlineSoft` | `#B9B6C8` / `#D3D0E0` | `#403E50` / `#2B2A38` | dividers, mini player track |
| `glassFill` / `glassBorder` | `#FFFFFF99` / `#FFFFFFE6` | `#28283880` / `#FFFFFF29` | iOS glass fallback tint (the native blur does the real work) |
| `segThumb` / `navHighlight` | `#FFFFFF` / `#5B45D621` | `#FFFFFF2E` / `#FFFFFF26` | iOS scope thumb, iOS tab lozenge |
| `seekTrack` | `#14131C2E` | `#FFFFFF38` | unfilled seek bar |
| `sourceTidal` / `sourceYouTube` / `sourceLocal` | `#0FA3B1` / `#E5484D` / `#3E8E5A` | `#4DD6E3` / `#FF8A8E` / `#7FD79B` | dot and badge only, **never text**. A filled badge writes `onSource` (`#0E0E14`) on it |
| `danger`, `positive`, `warning` (+ `onDanger`, `dangerContainer`) | per mode | per mode | destructive rows, failed download, slow source |
| `imageScrim` / `onImageScrim`, `scrim`, `controlFill`, `switchThumb` | per mode | per mode | text over a photo, modal scrim, legacy controls |

Numeric tokens (per mode, `--mpTintAlpha` and `TOKEN_NUMBERS`): `tintAlpha` `.38` light / `.55` dark, the strength of the cover tint at the top of Album and Now playing.

Rule: **every filled control uses `primary` with `onPrimary`, every tonal control `tint` with `onTint`, text controls `primary` on the page.** Every text / background pair of the file must reach 4.5:1 (`design/contrast.test.ts`).

Radii: sheet 32, card 28, control 16, chip 8, button 999; artwork radii are a **fraction of the side** from `app/utils/platform.ts` (`ARTWORK_RADIUS`: track `.2` iOS / `.26` Android, card `.13` / `.17`, cover `.1` / `.13`, now playing `.08` / `.104`). Spacing scale 4 / 8 / 12 / 16 / 24 / 32, screen gutter 16 (list rows 20 on iOS), touch target 48.

## Type and icons

- UI font **Figtree** (Regular, Medium, SemiBold, Bold; the 800 weight of the boards is drawn with Bold), numerals and technical values **IBM Plex Mono** (durations, bitrate, track numbers, seek times). Letter spacing in css is in em (`-0.8 px` of the boards = `-0.024`). All sizes follow the system font scale, never fix a text box.
- Icons **Phosphor**, written `ph-name` / `ph-fill-name` as a **literal** in source and replaced by the glyph at build time (a name built at run time is not replaced). Regular for chrome, fill for the selected / active state. `Icon.svelte` is the one icon component.

## Components (`app/components/common`, token-driven)

| Component | Notes |
|---|---|
| `SourceBadge`, `SourceBadges` | sizes 15 / 16 / 18 / 28; filled = the source that plays, outlined = fallback. `SourceBadges` takes `refs` (+ `playing`) or a `code` string where UPPERCASE plays (`Ty`); a single source shows none (parsing in `core/ui/sourceCode.ts`) |
| `QualityPill` | Plex Mono 10.5 on `tint` |
| `TrackRow` | artwork or a number column (`number`), `playing` equaliser glyph, `handle` (queue), `unavailable`, `segment`, `onMore` |
| `RowGroup`, `segment.ts` | a group of rows: iOS flat, Android tonal segments (corners 24 / 8, gap 2). Rows (`TrackRow`, `ListRow`, `SwitchRow`) take a `segment` prop; `RowGroup` hands it to its row snippet, a `CollectionView` computes it with `segmentOf(index, count)` |
| `AlbumCard`, `ArtistCircle`, `MixCard`, `Tile` | rails and Home tiles; `ArtistCircle` is a circle on iOS and a 9-lobe cookie on Android |
| `ScopeControl` | All / Tidal / YouTube / Local, bound to the app-wide `browseMode` store (All = unified). iOS: `uisegmentedbar`; Android: filter chips with source dots. `disabled` for offline mode |
| `SectionHeader` | iOS title + chevron (header tappable), Android title + "Show all"; `variant="label"` is the small uppercase settings label |
| `ButtonGroup` | Artist / Album primary row: capsule + round glass buttons (iOS), connected group (Android) |
| `SwitchRow`, `ListRow`, `ShapedIcon`, `Callout`, `Chip`, `Button`, `IconButton`, `Card`, `EmptyState`, `Skeleton` | as before, restyled to v2 (`ShapedIcon` circle iOS / cookie Android, `Callout` slim with a text "Retry") |
| `LargeHeader` | top-level large title with round trailing buttons (glass on iOS, `surface2` on Android); `AppScreen` / `PageHeader` take `large` for a pushed large app bar |
| `SeekBar` | iOS flat 6 px bar; Android wave while playing, flat when paused, 4 x 22 handle, drawn on a canvas (`seekWave.android.ts`). Props `value`, `duration`, `playing`, `onSeek`, `onDragChange` (math in `seekMath.ts`) |
| `toast.ts` | `showToast(text, { action, onAction })`: Material snackbar on Android, the glass capsule of `ui-snackbar` on iOS |
| Now playing pager | the artwork area of `NowPlaying` is a `uitabs` pager (no tab strip, `swipeEnabled`) with two pages, Artwork and `Lyrics`, two dots under it, and the Lyrics button of the bottom row toggles the page. Queue, Add to playlist and Play from are bottom sheets of their own over the player (back / swipe down closes only them); a page opened from the player (`goTo` in `entityMenu.ts`) closes the player first (`playerSheet.ts`) |

Chrome: `MainPage.svelte` (tabs Home | Search | Library | Settings: floating glass tab bar on iOS 26, M3 navigation bar with a pill indicator on Android, Phosphor fill glyphs on the selected Android tab) and `player/MiniPlayer.svelte` (iOS: content of the glass bottom accessory; Android: tonal pill with a cookie cover, a cookie play button and a 3 px progress line).

## Platform rules

- **Keep conditionals minimal, in this order**: (1) one component, the platform look from scss (`_components.scss` shared, `_ios.scss` / `_android.scss` for what differs, same class names); (2) a value that differs comes from `app/utils/platform.ts` (`isIOS`, `isAndroid`, `pick(ios, android)`, `ARTWORK_RADIUS`); (3) a platform markup block (`{#if isIOS}`) or a `.ios.ts` / `.android.ts` module only when the native control really differs (scope control, seek bar). No `__IOS__` / `__ANDROID__` outside `platform.ts` and native code in `app/services/**`.
- Android: tonal surfaces, cookie shapes (`clip-path` polygons, `.mpCookie*` in `_android.scss`), `Theme.Material3Expressive`, edge-to-edge with `windowInset`, predictive back. Dynamic colour stays off (`default` theme).
- iOS: glass for navigation chrome and the mini player (native components do it, do not fake it with alpha beyond the fallback tint), circles, system sheets with detents, SF Symbols only where a native component needs `sys://` (tab bar), Phosphor elsewhere.
- Safe areas: one helper, `windowInset` on Android, the native safe area on iOS; never fixed numbers.
- Native class used from JS on Android must be in `App_Resources/Android/native-api-usage.json` (metadata whitelist).
- E-ink / reduced motion: no tint gradients, outlined shapes, flat seek bar (not implemented yet).

## Done when

Every screen follows `docs/design/SCREENS.md`, uses only tokens and the common components, passes the contrast test, looks right in light, dark and a 1.3x font scale on both platforms, and no hex colour appears in a `.svelte` file.
