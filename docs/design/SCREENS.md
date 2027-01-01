# Screens spec

Frame: 390 × 844 pt. Previews in `previews/`, exact values in `boards/<Platform><Screen>.dc.html`. All sizes are pt on iOS and dp on Android. Sizes follow the system font scale; never fix text boxes.

Direction in one line: **quiet, tonal, artwork-led**. Neutral surfaces, one violet primary for actions, source colours only as small dots and badges, and the cover art carries the colour.

## 1. Information architecture

```
Tabs:   Home | Search | Library | Settings          (4 tabs, always visible except in Now playing)
Player: mini player above the tabs on every tab and pushed page  ->  Now playing (sheet)
Pushed: Artist (-> About), Album, Playlist (from any list), Downloads, Audio and playback
Sheets: Track menu "Play from", Add to playlist, Sort and filter, Queue; Lyrics replaces the Now playing artwork
Menu:   long press / "..." on a row (native menu)
Scope:  All | Tidal | YouTube | Local               (one control on Home, Search, Library; the choice persists across tabs)
```

- The scope control is `enabledSources` of `docs/ARCHITECTURE.md`: `All` = unified mode, the others = single-source mode. Single-source modes show **no** source badges.
- Search is a tab, not a modal. Artist and Album are pushed on top of the tab they were opened from (the tab stays highlighted: the boards show Search highlighted because they are reached from Search).
- Nothing is more than two taps from playing: a song row plays on tap, the mini player opens Now playing, the "..." opens Play from.

## 2. Token additions

`docs/DESIGN.md` tokens are used unchanged except as listed. Add these to `design/tokens.json` (light / dark), then run `scripts/generate-tokens.mjs`. Components must read them, no hex in `.svelte`.

| Token | Dark | Light | Used for |
|---|---|---|---|
| `ink3` (change, light only) | unchanged `#8C899C` | `#5F5D72` (was `#6E6C80`, 4.3:1 on `surface`) | small secondary text; now 4.5:1 on `surface` and `background` |
| `surface3` | `#2B2B37` | `#D6D3E3` | switch off track, glass sheet fallback |
| `outline` | `#3A3A48` | `#CFCBDD` | unselected chip border (Android) |
| `glassFill` | `rgba(40,40,56,.50)` | `rgba(255,255,255,.60)` | iOS only. Native blur does the real work; this is the fallback tint |
| `glassBorder` | `rgba(255,255,255,.16)` | `rgba(255,255,255,.90)` | iOS only, 1 px |
| `segThumb` | `rgba(255,255,255,.18)` | `#FFFFFF` | selected segment of the iOS scope control |
| `navHighlight` | `rgba(255,255,255,.15)` | `rgba(91,69,214,.13)` | selected tab lozenge on the iOS tab bar |
| `seekTrack` | `rgba(255,255,255,.22)` | `rgba(20,19,28,.18)` | unfilled part of the seek bar |
| `tintAlpha` | `.55` | `.38` | strength of the cover tint at the top of Album / Now playing |

Source colours (dot and badge only): dark `#4DD6E3 / #FF8A8E / #7FD79B`, light `#0FA3B1 / #E5484D / #3E8E5A`. A filled badge uses `#0E0E14` text on the source colour; an outlined badge uses `ink2` text with a 1.5 px source-colour border. Never use a source colour as text on a surface.

**Cover tint**: gradient from `tint(cover, tintAlpha)` at the top of the screen to transparent over 520 px (Album) / 600 px (Now playing, x1.15). `cover` is the palette colour from `artworkTint.*`; fall back to `tint`.

## 3. Shared components

Use or extend the existing components in `app/components/common`. New ones are marked **new**.

| Component | Spec |
|---|---|
| `SourceBadge` | Square, radius `0.32 x size`, letter `T` / `Y` / `L` weight 800 at `0.62 x size`. Sizes 15 (rows), 16 (headers), 18 (cards, now playing), 28 (settings and Play from). `on` = filled = the source that will play; off = outlined = a fallback. `SourceBadges` takes a string where UPPERCASE plays and lowercase is the fallback (`Ty` = Tidal plays, YouTube fallback). |
| `QualityPill` | Plex Mono 10.5 / 500, padding 2 x 6, radius 6, `tint` on `onTint`. Texts: `FLAC 24/96`, `AAC 256`, `Opus 160`, `Atmos`. |
| `TrackRow` | Lead 48 (artwork, radius 10 iOS / 12 Android) or a 28 pt number column in Plex Mono (13) when inside an album; the playing row shows the 3-bar equaliser glyph in `primary` and a `primary` title. Title 15.5 / 600, subline 13 / 500 `ink2` with badges before the text, then duration in Plex Mono 12 `ink3` and a vertical "..." (20). Row height about 60 (iOS), 68 with padding (Android). |
| `RowGroup` | iOS: flat rows, 20 horizontal padding, no separators. Android: tonal segments, `surface`, gap 2, outer corners 24, inner corners 8, padding 10 x 14, margin 16 on the sides. Used for track lists, library lists and settings. |
| `AlbumCard` | Artwork `size` (136 rails, 112 compact), radius `0.13 x size` iOS and `0.17 x size` Android, optional `SourceBadges` size 18 at 8 / 8 inside the bottom-left corner, title 14 / 600, subtitle 12.5 `ink2`, width = size. |
| `ArtistCircle` | Picture 92, name 13 / 600 centred. **iOS circle, Android 9-lobe cookie** (see Shapes). |
| `MixCard` **new** | 164 artwork, bottom scrim (black .62 to 0 over 62%), title overlaid at 14 / 12 in white 20 / 800 / line 1.08 / tracking -0.4, one line of subtitle below (12.5 `ink2`). |
| `Tile` **new** | Home quick tile: height 56, 2 columns, gap 10, radius 16 iOS / 20 Android, `surface`, artwork 56 flush left (no inner radius), title 13.5 / 600 up to 2 lines, source dot 7 at the right. Non-artwork tiles (Liked songs, Downloads) use a `primary` to `tint` 135 deg gradient with a 24 Phosphor glyph. |
| `ScopeControl` **new** | See Chrome. |
| `SectionHeader` | iOS: title 21 / 700 with a 18 chevron-right, whole header tappable. Android: title 20 / 600, trailing text button "Show all" 14 / 600 `primary`. Padding 26 top, 12 bottom, 20 sides. |
| `ButtonGroup` **new** | The primary row of Artist and Album. iOS: filled capsule `primary` (height 52) plus round glass buttons (52). Android: connected group, height 56, gap 3, outer ends fully round, inner corners 8, first `primary`, others `tint`. |
| `SwitchRow` | iOS switch 51 x 31, thumb 27 white, on = `primary`. Android M3 switch 52 x 32 with check glyph in the thumb when on, off = `surface` with 2 px `outline`. |
| `ShapedIcon` | 36 (settings) or 48 (library shortcuts). iOS circle, Android cookie n=9 a=.05. `tint` fill, `onTint` glyph; the account avatar and Liked songs use `primary` / `onPrimary`. |
| `Callout` | Slim, `surface`, radius 14, padding 9 x 14: 18 glyph, 12.5 text, trailing "Retry" 13 / 700 `primary`. Used for a slow or failed source. |
| `SeekBar` | iOS: 6 high, radius 3, filled part `ink`, no thumb. Android: wavy while playing (stroke 4, amplitude 3.4, wavelength 20, round caps), `primary`; vertical handle 4 x 22 radius 2; remaining track a flat 4 line `seekTrack`. Flat while paused. Times in Plex Mono 12 `ink2` (elapsed left, `-remaining` right). |

### Shapes

- Cookie outline (Android): polar curve `r(t) = R (1 + a cos(n t)) / (1 + a)`, R = 47 of a 100 box. Artists and avatars n = 9, a = .055. Mini and Now playing play button n = 8, a = .05. Settings icons n = 9, a = .05. The generator has `cookie_d`. On device prefer the native Material 3 Expressive shapes (`MaterialShapes.Cookie9Sided`, `Sunny`...) and keep these numbers only as the fallback.
- iOS uses circles and continuous corners. Artwork radius is a fraction of its size: track rows `0.2 x size` (iOS) and `0.26 x size` (Android), cards `0.13 x size` (iOS) and `0.17 x size` (Android), Album cover `0.1 x size` and Now playing cover `0.08 x size`, each x 1.3 on Android (`rr` in the generator).

## 4. Chrome

### iOS 26 (Liquid Glass)

- **Tab bar**: floating capsule, left / right 16, bottom 20 (above the home indicator), height 64, radius 32, padding 6. Native `UITabBarController` glass. Item: icon 24 over 10.5 / 600 label; selected = lozenge (`navHighlight`, radius 26) + `primary` icon and label (fill glyph), unselected `ink2`.
- **Mini player**: native bottom accessory, glass capsule above the tab bar: left / right 16, bottom 94, height 58, radius 29. Artwork 42 (radius 12), title 14.5 / 600, artist 12.5 `ink2`, pause and next glyphs 26, padding 8 left / 18 right. Tap opens Now playing; swipe left / right changes track; swipe down hides it.
- **Large title**: 34 / 800, tracking -0.8, row height 48, top padding 60 (below the safe area, drawn by UIKit in the app), trailing round **glass** buttons 44 with 22 glyphs, gap 10.
- **ScopeControl**: glass capsule (padding 3, radius 20) with four equal segments, height 34; selected = `segThumb` pill with a soft shadow; label 13.5 (600 selected / 500); each segment has a 7 pt source dot, `All` shows three overlapped 6 pt dots. Use `uisegmentedbar`.
- **Sheets**: system sheet with detents, glass background, grabber 36 x 5, corner 40 inset 8.
- Content never gets a blur; glass is for navigation chrome and sheets. Under the glass bars the list scrolls (a 190 pt fade to `background` at the bottom).

### Android (Material 3 Expressive)

- **Navigation bar**: `Theme.Material3Expressive`, height 64 above the system inset (88 with the 24 gesture area), `surface` with a 1 px `hair` top line, items: indicator pill 64 x 32 (radius 16, `tint` when selected, fill glyph in `onTint`) over a 12 label (600 selected `ink`, 500 `ink2`).
- **Mini player**: tonal pill above the bar: left / right 12, bottom 88, height 64, radius 24, `surface2`. Cover as an 8-lobe cookie 46, title 15 / 600, artist 13 `ink2`, a 44 `primary` cookie play / pause button, next glyph 26. A 3 high progress line sits 5 from the bottom, 16 inset each side (track `hair` x 1.75, fill `primary`).
- **Large app bar**: title 32 / 700 tracking -0.5, row height 48, top padding 52 (edge to edge, `windowInset` owns the real value), trailing 44 round buttons in `surface2`.
- **ScopeControl**: filter chips, height 36, radius 12, padding 0 12, gap 8. Selected: `tint` fill, `onTint` text, leading check; unselected: 1 px `outline`, `ink2` text, leading source dot 8 (`All` = three 6 pt dots).
- **Sheets**: modal bottom sheet, top radius 28, `surface`, drag handle 36 x 5 `seekTrack`.
- Dynamic colour stays off by default (`default` theme); the violet tokens above are the Android `md_theme_*` set.

## 5. Screens

Every screen below exists for both platforms (`Ios…` / `Android…`), dark and, for Home, Now playing, Library and Settings, light. Heights are approximate visible positions in the 844 frame; lists continue under the bottom chrome.

### Home (`Home`)
1. Header "Home", buttons: Recently played (clock), Account (person; goes to Settings).
2. ScopeControl (14 top).
3. Quick tiles, 3 rows x 2 (18 top): Liked songs, My Daily Discovery, a track radio, Downloads, My New Arrivals, Added this week. Each tile carries a source dot when it belongs to one source.
4. "Jump back in": rail of 136 AlbumCards with badges (recent albums, any source).
5. "Made for you": rail of 164 MixCards (Daily Discovery, My Mix n, New arrivals).
6. Not drawn but planned in this order below: "Because you listened to X" (ArtistCircles, similar artists merged from all sources), "From your device" (local).

### Search (`Search`)
1. Search field. iOS: glass capsule 48, magnifier 20, text 17, clear button. Android: pill 56 `surface2`, magnifier 22, clear. The caret is `primary`.
2. ScopeControl.
3. `Callout` when a source is slow or failed ("YouTube Music is slow. Showing Tidal and Local first." / Retry). Sources fill their rows as they arrive; never block on the slowest.
4. **Top result** card (16 top): `surface` iOS / `surface2` Android, radius 24 / 28, padding 16. Artist picture 84, name 21 / 800, badges 16 + "Artist", then Play (primary pill 38) and a Shuffle button.
5. "Songs": RowGroup of 3 TrackRows. Merged songs show two badges (`Ty`); the second line is `artist · album`.
6. "Albums": rail of 112 AlbumCards.
Empty query: recent searches (Tidal style: circle / square art + name + "..." ) then Genres / Moods as chips. Not drawn; follow the Tidal screenshots the owner shared.

### Artist (`Artist`)
1. Full-bleed hero 390 x 372, top-to-bottom scrim (black .35, clear at 32%, `background` at 100%). Round back and "..." buttons over art (Android: `rgba(14,14,20,.45)` circles with white glyphs, iOS: glass).
2. Name 40 / 800, tracking -1.2, bottom-left at y 258; below it "1.24M monthly listeners" 13.5 `ink2` and `SourceBadges` 16 (sources that have this artist).
3. `ButtonGroup`: Play (flex), Shuffle, Radio, Follow (+).
4. "Top songs" (5 rows then "Show all"): RowGroup with numbered rows (Plex Mono numbers), badges per row.
5. Rails: Albums, Singles and EPs, Appears on, "Fans also like" (ArtistCircles, merged across sources), then About (expandable). Not drawn.

### Album (`Album`)
1. Cover tint gradient. Round back and "..." buttons.
2. Cover 208 centred (radius 21 iOS / 27 Android), shadow `0 20 50 rgba(0,0,0,.45)`, y 112.
3. Title 26 / 800 centred, artist 17 / 600 `primary` (a link), `Album · 2024 · 12 songs · 48 min` 13 `ink2`.
4. Source line: filled badge (best source) 18, `QualityPill`, outlined badge for other sources + "also on YouTube Music".
5. Actions: left heart, download, "..." (46 iOS / 48 Android round); right shuffle (52) and the big play (iOS circle 60, Android cookie 68), `primary`.
6. Track list: numbered rows (the playing one shows the equaliser), a track that falls back to another source shows `yT` (outlined Tidal + filled YouTube) and, in its menu, the reason. Disc headers for multi-disc albums.

### Now playing (`NowPlaying`)
Bottom sheet, no tab bar, background = cover tint gradient.
1. Row at y 56 (Android 48): collapse chevron, centre "PLAYING FROM ALBUM" (10.5 / 700 tracking .08) over the album name, "..." (opens Track menu).
2. Artwork 342 square at y 120, radius 27 (0.08 x size x scale), shadow `0 24 60 rgba(0,0,0,.5)`. Swipe left / right changes track.
3. Title 25 / 800 (one line, ellipsis), artist 17 `ink2` (tap goes to the artist), heart 28 (filled `primary` when liked) at the right.
4. Source line: filled badge 18 + "Tidal" + `QualityPill` (`FLAC 24/96`), pushed right: outlined badge for the fallback + "ready as backup". Shows only in All mode when a fallback exists; in a single-source mode only the pill shows.
5. SeekBar and times.
6. Transport: shuffle (`primary` when on), previous 36, **play / pause** (iOS circle 72, Android cookie 84, `primary`, 34 / 38 glyph), next 36, repeat.
7. Bottom row: Lyrics, Output, Download state, Queue. iOS: one glass capsule 56 with 4 evenly spaced glyphs; Android: 4 connected tonal buttons, height 52, outer radius 24, inner 8. Queue opens a sheet (not drawn); output opens the system route picker.

### Library (`Library`)
1. Header "Library", buttons New playlist (+), Sort.
2. Category tabs: Playlists, Albums, Artists, Songs. iOS: glass segmented capsule. Android: text tabs with a 3 px `primary` underline over a 1 px `hair` line.
3. ScopeControl (also filters what is shown).
4. Row: "Downloaded only" chip (36) at the left, current sort ("Recently added" + chevron) at the right.
5. Shortcuts group: Liked songs, Downloads (with size), Recently played. ShapedIcons 48.
6. Content list for the active category (Playlists drawn): 56 collage artwork (2 x 2, gap 1), title, badges for the sources the playlist holds + count.
Downloads is a shortcut, not a tab, to keep four categories; the "Downloaded only" chip filters every category.

### Settings (`Settings`)
1. Header "Settings" (no buttons).
2. Account card: avatar (circle iOS / cookie Android, 56, `primary`, initial), name 17 / 700, "Tidal HiFi Plus · France", chevron.
3. "Sources and order" group, three rows: drag handle (22), position number in Plex Mono, filled badge 28, name 16 / 600 + status line 12.5, switch. Default order Local, Tidal, YouTube Music (see `priority` in ARCHITECTURE). Footer text: "Playback tries sources from top to bottom and moves on when a track is unavailable. Drag to reorder." A signed-out source shows "Signed out" and tapping the row starts sign in.
4. "Offline first" switch row.
5. "Playback" group: Streaming quality (Wi-Fi / Mobile), Gapless and normalise, Appearance, then Downloads, Library (folders, rescan), About.
Section labels: 13 / 700, tracking .06, uppercase, `ink3`.

### Track menu / Play from (`TrackMenu`)
Sheet over the screen it was opened from (the boards show Album), scrim `rgba(0,0,0,.52)`.
1. Grabber, then the track: artwork 52, title 17 / 700, `artist · album`, heart.
2. "PLAY FROM": one row per source, 28 badge, name 15.5 / 600, detail 12.5. The row that will play has a `tint` background, filled badge, a "Preferred" label and a check. Others: "Fallback" (outlined badge) or, when the track is not on that source, an action ("Download" for Local). Tapping a row plays from that source once; long press pins it for this entity.
3. Actions (46 high, 22 glyph, 16 gap): Play next, Add to playlist, Download, Go to artist, Start radio. Further: Go to album, Share, Remove from queue.

### More screens (second pass)

Same rules as above. All are drawn for both platforms (`<Platform><Name>.dc.html`). Exact numbers are in the boards, here is the behaviour and what differs.

**Search start (`SearchStart`)**: the Search tab before typing. Search field and scope control as in `Search`. "Recent searches" (clear action at the right): 56 rows with a 48 picture (artist = circle on iOS / cookie on Android, album and song = rounded square), title, `kind` subline (`Artist`, `Album`, `Song · Artist`) and an `x` that removes one. Tap runs the search (opens `Search` results). "Browse all": 2-column grid of genre tiles (height 84, radius 18 iOS / 24 Android, one flat deep colour per genre, title 17 / 800 white at the top left, a cropped decorative shape bottom right). The tab bar's Search tab opens this screen; typing replaces it by `Search`.

**Playlist (`Playlist`)**: Album layout with these changes. Header artwork is a 2 x 2 collage of the first four covers (no source tint, use the dominant cover colour). Under the title: owner in `primary`, then `Playlist · 42 songs · 2 h 51 min · Private`, then `SourceBadges` for the sources inside and `mixed quality` (never one quality pill: a playlist has many). Actions: `Add songs` (tinted pill with plus), download, shuffle, big play (+ "..." on iOS; on Android the "..." is in the top bar). Rows are `TrackRow` with source badges and a drag handle at the right in edit mode (shown here). A track that is not playable from any enabled source stays in the list, `ink3`, with a one-line reason and `Play from...` (see row 3 of the board). Playlists are the only place where unified mode shows badges on every row.

**Artist about (`ArtistAbout`)**: pushed from the "monthly listeners" line on `Artist` (chevron). Scrolls under a small title bar. "Fans also like": circle (iOS) or cookie (Android) rail, 92, with badges below. "About": a card with the artist picture (height 150, radius 18 / 28), three stats (listeners, albums, `on this device`, Plex Mono 22 / 600 with 12.5 label), bio text 15 / line 1.45 `ink`, clamped to 5 lines with `Read more` in `primary`, source line `Biography from Tidal · also on YouTube Music` 12 `ink3`. The bio comes from the first enabled source that has one, in source priority order; show which one.

**Lyrics (`Lyrics`)**: full-screen replacement of the Now playing artwork area, same cover tint, compact title bar (title, artist, "..."), chevron-down returns. Lines 27 / 800, line-height 1.18, tracking -0.6. States per line: current = `ink` (the part already sung is `ink`, the rest `ink` at .55, this is the progress highlight), past and future lines = `ink` at .32 and grow fainter with distance; **iOS** adds a blur (1.5 px per line of distance, max 4). Tap a line = seek there. Bottom: thin seek bar, previous / play / next, then a footer row: lyrics provider (`Synced lyrics · Tidal`), share, text size (`Aa`). Unsynced lyrics: same view, no highlight, plain scroll, footer says `Not synced`. No lyrics: centred message, no action.

**Queue (`Queue`)**: a tall sheet (top 96 pt left uncovered so the mini artwork stays visible) over Now playing. Header: `Queue` 24 / 800, `Done`. Pills: `Shuffle`, `Repeat`, `Autoplay` (the active ones filled `tint`). Sections with the 13 / 700 label: `NOW PLAYING`, `NEXT FROM <ALBUM OR PLAYLIST>`, `AUTOPLAY · <SEED> RADIO` (the part that Autoplay adds, so it can be told apart and cleared). Rows = `TrackRow` with a drag handle at the right instead of "..."; swipe left = remove (iOS), long press the handle = drag (both). The currently playing row is `primary`. Each queue item keeps its `SourceRef`s, so fall-through still works after a reorder.

**Context menu (`ContextMenu`)**: the long-press menu of any row (Album shown). The row lifts (+ scrim blur 18 on iOS, dim .45 on Android) and the menu opens next to it. **iOS**: glass menu, width 270, radius 24, rows 44 with the label left and the glyph right, hairline between groups, destructive row (`Remove from playlist`) in `danger`. **Android**: M3 menu, width 280, radius 28, rows 48 with the glyph on the left, groups separated by 1 px `outline`, last group `Download`, `Share`. Items: Play next, Add to queue, Add to playlist, `Play from...` (opens the `TrackMenu` sheet), Go to artist, Go to album, Download, Share, and the destructive action only when it applies. Use `uimenu` for this, not a custom view.

**Add to playlist (`AddToPlaylist`)**: sheet, 78 % high. Header `Add to playlist` and `Done`. The track (artwork 40 + title + artist) on a `hair` / `surface` strip. `New playlist` row (round `primary` plus). Playlist rows: collage 44, name, `N songs`, trailing state: round `+` (add), `primary` check (already in it; the subline says `already added`, tapping removes it after a confirm toast). After an add, confirm with a toast: iOS glass capsule at the bottom (`Added to Night drive`), Android snackbar (`Added to Night drive`, `Undo`). Playlists that belong to a read-only source show a small badge and are disabled, with the reason.

**Sort and filter (`SortFilter`)**: sheet over Library (60 % high) opened from the sort button. `Reset` at the right of the title. `SORT BY` single choice list with a check on the active one (Recently added, Title, Artist, Release date, Most played). `SOURCES` multi-select chips (`Tidal`, `YouTube`, `Local`; same as the scope control but multiple). `SHOW` switch rows: `Downloaded only`, `Lossless only`. The primary button at the bottom shows the live count (`Show 342 songs`) and applies and closes.

**Downloads (`Downloads`)**: pushed from the Library shortcut and the Home tile. Large title. Storage card: `1.8 GB` in Plex Mono 30 / 700, `12.4 GB free` at the right, a stacked bar (FLAC `primary`, Opus `tint`, AAC `surface3`) and the legend in Plex Mono 11. `Downloading · 3` with `Pause all`: rows with artwork, title, `album · quality`, a progress line (iOS: flat 3 px `primary`; **Android: wavy**, same wave as the seek bar, amplitude 2.2) and `62%`; `Queued` as text; a failed row shows `<Source> · <quality> · Failed` in `danger` and `Retry`. `Completed` section: rows with the quality pill, size, a `primary` check; tap opens the album or playlist, swipe (iOS) / menu (Android) removes the download. Android adds a delete-all footer in Settings, not here.

**Audio and playback (`AudioQuality`)**: pushed from Settings > Streaming quality. Groups: `STREAMING QUALITY` four rows (source + network, current choice, chevron to a picker sheet: Tidal Wi-Fi Max (FLAC up to 24/192) / High / Low; YouTube Best / Standard / Low), then `PLAYBACK`: `Gapless playback` switch, `Crossfade` slider 0 to 12 s with the value at the right (iOS slider: thin track + round thumb; **Android: M3 slider with the vertical handle and a gap**), `Volume normalisation` 3-way segmented (`Off`, `Track`, `Album`). The equaliser is not designed yet.

**Welcome (`Welcome`)**: first launch and `Settings > account`. No tab bar. `Skip` top right, headline 34 / 800 (`Your music, in one place.`) and one line of help, then one card per source: `Local files` (found count and a check, no button: permission is asked when the card appears), `Tidal` (`Sign in to Tidal`, `primary` button), `YouTube Music` (`Sign in` and `Not now`: it works signed out). `Continue` (full width, `primary`) is enabled at once, because Local needs nothing. The footnote says what is connected and that sources can be changed in Settings.

### Text input in Settings (`SourceDetail`, `TokenEmpty`, `TokenBusy`, `TokenError`, `TextPrompt`)

Rule: **the size and risk of the value decide the container.** One shared component per container, used by every settings input.

| Value | Container | iOS | Android |
|---|---|---|---|
| API token, key, server URL, anything long or secret or that needs validating | **Token sheet** | page sheet (`uibottomsheet`), glass | modal bottom sheet, `surface` |
| Short single value with no validation (rename playlist, new playlist, a number) | **Text prompt** | native alert with one text field (`TextPrompt`) | M3 basic dialog with an outlined field |
| A source with several fields (account, token, region, test) | **Source detail** page, pushed from the Settings source row | large title page | large title page |
| Confirmations (sign out, delete downloads, clear recents) | alert / dialog with the destructive button in `danger` | native alert | M3 dialog |

Never use an alert for a token: it truncates a 100+ character value, has no room for help or errors, and cannot show a checking state.

**Source detail** (`SourceDetail`, pushed from the source name in `Settings > Sources and order`): account card (avatar, name, plan, `Connected` pill) then `ACCOUNT` (streaming quality), `ADVANCED` (`API token` with the masked value `•••• 4f2a` and when it was last checked, `Client ID` showing `Built-in` or `Custom`, `Test connection` with `Run` at the right), a hint line, and a separate destructive row `Sign out of Tidal` (`danger`). The tab bar stays. Tapping `API token` opens the token sheet.

**Token sheet** (`TokenEmpty`, `TokenBusy`, `TokenError`): sheet over `SourceDetail` (iOS: top 96, radius 40, glass; Android: top 96, radius 28, `surface`; scrim .55, blurred on iOS). Content, in order:
1. Grabber. Title row: source badge 28 + `Tidal API token` 21 / 800, `Cancel` at the right (15 / 700 `primary`). Swipe down and back also cancel (confirm only when the field has text).
2. One short paragraph (14 / `ink2`) saying what the token is for and where it is stored (`Keychain` / `Android Keystore`).
3. `Where do I find this?` link 14 / 700 `primary` with an `arrow-up-right` glyph (opens the docs in the browser).
4. The **secret field**: masked by default, Plex Mono 16 with letter-spacing 2, leading `key` glyph on iOS, eye toggle (shows or hides) and clear `x` when it holds text. Empty state shows the placeholder and a `Paste` pill (`tint` / `onTint`, clipboard glyph) inside the field. iOS: filled `hair` field, height 54, radius 18, a 12 / 700 uppercase label above, 2 px `primary` border while focused. Android: outlined field, height 56, radius 12, floating label in `primary` on a notch, 2 px border when focused. Autocorrect, autocapitalise, spell-check and suggestions are all off; keyboard is the secure / password type.
5. Helper line (12.5): idle = format hint; checking = spinner + `Checking with Tidal...`; error = `warning` glyph + message in `danger`, always saying what the source answered (`401`) and what to try.
6. Primary button, full width, height 52, radius 26 (iOS) / 16 (Android): `Save` disabled (`surface3`, `ink3` text) while empty; `Checking...` with a spinner while the token is validated (field and Cancel stay enabled, a second tap does nothing); `Try again` after a rejection. On success the sheet closes and the Settings row shows `•••• 4f2a` and `Connected`. The token is validated **before** it is stored; a rejected token is never kept.
7. The keyboard stays up in `TokenEmpty` and `TokenError` (drawn as a labelled block: it is system UI), and is dismissed in `TokenBusy`.

Never show the saved token again: only the last four characters. Replacing it means pasting a new one. Store it in the Keychain (iOS) and the Keystore (Android), not in the settings store.

**Text prompt** (`TextPrompt`, Rename playlist shown over `Playlist`): **iOS** alert, width 284, radius 34, glass, title 17 / 700, one line of message 13 `ink2`, field height 38 radius 10 with a 1.5 px `primary` border, two equal buttons at 48 (`Cancel` regular, the action in 700) split by hairlines. **Android** M3 dialog, margins 30, radius 28, `surface3`, leading glyph 24 `primary`, title 24 / 600, outlined field with a floating label, text buttons `Cancel` and the action right-aligned (14.5 / 700 `primary`). The field is pre-filled and selected; the action is disabled while the field is empty or unchanged. Default keyboard, capitalise words, no secure entry.

New tokens: none (`danger` was added with the second-pass screens). New components: `SecretField`, `TokenSheet`, `TextPrompt` (see mapping).

### Brand

Name (Overtone), the mark, app icon and splash screens are specified in `brand/README.md` (colours, geometry, files, NativeScript target paths, launch animation). Boards: `Brand`, `AppIcon`, `SplashiOS`, `SplashAndroid` and their light variants. The launch screen background is the app `bg` so the first frame matches Home.

**Links in the prototype** (the boards are clickable): Search tab > SearchStart > (recent) > Search; Artist "monthly listeners" > ArtistAbout; Library sort > SortFilter; Library Downloads row > Downloads; Library "Night drive" > Playlist; Now playing `quote` icon > Lyrics, `queue` icon > Queue; TrackMenu "Add to playlist" > AddToPlaylist; Settings account > Welcome, "Streaming quality" > AudioQuality, Settings Tidal row > SourceDetail > API token > TokenEmpty (Rename playlist alert is reached from the Playlist "..." menu, drawn as `TextPrompt`).

New tokens used by these screens: `danger` (dark `#FF8A8E`, light `#B3261E`), for destructive menu rows and failed downloads only.

## 6. States to implement (not all drawn)

- **Not drawn yet**: tablet / landscape layouts, equaliser, offline and error variants of the new screens, widgets, Android Auto and CarPlay. The lock screen and media notification are drawn by the system from the media session metadata.
- **Loading**: `Skeleton` rows in the section that waits (artwork block + two bars); the rest of the screen is already usable.
- **Source failed or signed out**: `Callout` with its action ("Sign in to Tidal"); results of the other sources stay.
- **Playing from a fallback**: Now playing shows the outlined badge as the source in use and the reason as a one-line caption ("Not available in your region on Tidal").
- **Offline mode**: scope control disables Tidal and YouTube, rows that are not downloaded are `ink3` and not tappable.
- **E-ink / reduced motion**: no tint gradient, outlined surfaces, flat seek bar (see `docs/DESIGN.md`).

## 7. Mapping to the code

| Design | File to build or change | Native control |
|---|---|---|
| Tab bar, mini player | `MainPage.svelte`, `player/MiniPlayer.svelte` | `uibottomnavigation` + `uibottomaccessory` (iOS), nav bar + last row of each tab (Android) |
| ScopeControl | `common/SegmentedControl.svelte` (iOS) and `common/Chip.svelte` row (Android), one wrapper `ScopeControl.svelte` | `uisegmentedbar` / chips |
| Home | new `HomePage.svelte` (ROADMAP: Home is open) | `CollectionView` with one template per row kind |
| Search | `SearchPage.svelte` | `uisearchbar` skinned (ROADMAP: skinning the field is open) |
| Artist, Album | `ArtistPage.svelte`, `AlbumPage.svelte` | `AppScreen` with the artwork header |
| Now playing | `player/NowPlaying.svelte`, `artworkTint.*` | `uibottomsheet`; seek bar needs the wavy mode (ROADMAP open) |
| Library | `LibraryPage.svelte`, `DownloadsPage.svelte` | segmented or tabs + `CollectionView` |
| Settings | `SettingsPage.svelte` | grouped `Card` + `ListRow` + `SwitchRow` |
| Track menu | `common/entityMenu.ts` | `uimenu` for the long press; `uibottomsheet` for Play from |
| Search start | `SearchPage.svelte` (empty state), recents in `settings` store | `CollectionView` |
| Playlist | new `PlaylistPage.svelte` (reuse `AlbumPage` header parts) | `AppScreen`, `CollectionView` with drag |
| Artist about | `ArtistPage.svelte` section or `ArtistAboutPage.svelte` | `AppScreen` |
| Lyrics | `player/Lyrics.svelte` | scroll + per-line blur (iOS) |
| Queue | `player/QueueSheet.svelte` | `uibottomsheet`, reorderable `CollectionView` |
| Add to playlist, Sort and filter | `common/AddToPlaylistSheet.svelte`, `library/SortSheet.svelte` | `uibottomsheet`, toast / snackbar |
| Downloads | `DownloadsPage.svelte` | `CollectionView` |
| Audio and playback | `settings/AudioSettings.svelte` | `uislider`, `uisegmentedbar`, switches |
| Welcome | `WelcomePage.svelte` | none, plain `AppScreen` |
| Source detail | `settings/SourceDetailPage.svelte` | `AppScreen`, `ListRow` |
| Token sheet (`SecretField`) | `common/SecretField.svelte`, `settings/TokenSheet.svelte` | `uibottomsheet`, native text field with `secureTextEntry` |
| Text prompt | `common/textPrompt.ts` | `@nativescript/core` `prompt()` or `uialert` style dialog, one field |

## 8. Suggested build order

1. Token additions + `ScopeControl` + `SourceBadge` (final sizes) + `RowGroup`.
2. Chrome: tab bar, mini player (thin progress on Android), headers.
3. Home (new) and Library shortcuts, Settings sources group with drag order.
4. Now playing polish: source line, wavy seek (Android), cover tint.
5. Track menu / Play from sheet.
6. Artist rails and Album fallback markers.
7. Playlist, Queue, Add to playlist, Context menu (these need the data model for `SourceRef` queues first).
8. Lyrics, Artist about, Downloads, Audio and playback, Sort and filter, Search start, Welcome.

Done when each screen matches its preview in light and dark and at 1.3 x font scale on both platforms, and uses only tokens and the common components.
