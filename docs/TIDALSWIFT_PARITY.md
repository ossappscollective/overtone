# TidalSwift parity audit

Reference: /Volumes/dev/macos/TidalSwift. Sections: Preferences (other agent), Features (this one).

## Preferences

Source: `TidalSwift/Preferences/{PreferencesGeneralTab,PreferencesDisplayTab,PreferencesLibraryTab,PreferencesView,ListenBrainzSettings}.swift`, `Helpers/{AppPreferences,LyricsSettings}.swift`, `BlockedContent`. Where it lives here: Settings > Sources > Tidal (`components/settings/TidalSourcePage.svelte`, also the account card of Settings). Stores: `services/tidal/tidalSettings.ts`. DONE = wired with an effect (a switch that changed nothing would not be listed). Verification column: unit = vitest, device = Android emulator (Medium_Phone_2), iOS is not built, so every iOS line is "type-correct, unverified".

| Option (TidalSwift tab) | TidalSwift behaviour | Mobile decision | Effect / where it is applied |
|---|---|---|---|
| Save Favorites Offline (General) | Favourites are part of the wanted offline set, downloaded automatically | DONE | `saveFavouritesOffline` + `favouritesWifiOnly`: see M4 (unlike now removes the download, Wi-Fi only option). |
| Show menu bar icon | Menu bar extra with playback controls | N/A | macOS menu bar. The phone has the media notification / lock screen controls. |
| Keep playing when the window is closed | Quit vs keep running in menu bar | N/A | A phone app has no window to close; playback already continues in the background service. |
| Hide Dock icon when the window is closed | Accessory activation policy | N/A | macOS Dock. |
| Lyrics overlay | Floating always-on-top lyric card | N/A | No floating window on a phone (Android overlay permission is out of place for a music app); lyrics are in Now playing. |
| Handle TIDAL links | Claims `tidal://`, routes links to the app | DONE (Android verified, iOS routing unverified) | `handleTidalLinks`. Android: `activity-alias` `.TidalLinks` carries the filters for `tidal.com`, `www.tidal.com`, `listen.tidal.com` and `tidal://album|artist|track|playlist`; the switch enables / disables the alias (`linkHandler.android.ts`). Links route to Album / Artist / Playlist pages, a track opens its album, as TidalSwift (`services/tidal/tidalLinks.ts`, parser `core/tidal/links.ts`, unit tested with the TidalSwift cases). The `tidal://login/auth` filter of the main activity is separate and always on. Verified on the emulator: `https://tidal.com/album/<id>` opened the album page and loaded it; a `tidal://track/<unknown id>` reached the API (404 from Tidal). Android 12+ does not hand unverified `https` links to an app on its own (the user picks the app in Settings > Open by default); `tidal://` always works. iOS: `tidal` scheme is registered, routing goes through the scene delegate hook of `TidalLoginService`. |
| Allow explicit content | Explicit tracks are skipped by the player | DONE | `allowExplicit`. Off: the player skips explicit tracks and never preloads them (`PlayerController.isBlocked`), search results and radios / autoplay leave them out (`MusicHub` `allowTrack`), rows are dimmed. An "E" pill now marks explicit tracks in `TrackRow`. Unit tested. |
| Allow AI content | Disabled switch, Tidal does not flag AI music in the data | DONE (as TidalSwift: disabled, same reason) | Disabled `SwitchRow` with the TidalSwift explanation. |
| Blocked (sheet of blocked artists / tracks, Unblock) | `BlockedContent`: player skips them | DONE | `blockedContent` store; "Block artist" / "Block track" (and the Unblock forms) in `entityMenu.ts`; list sheet with Unblock in the Tidal page (`BlockedSheet.svelte`). Match is by source id and by artist name / track fingerprint, so another source's copy is blocked too. Player, search, radio, dimming as above (`core/content/content.ts`). |
| Use LRCLIB when TIDAL has no timed lyrics | Fallback toggle | DONE (store already existed) | `lyricsUseLrclib` (`services/library/lyrics.ts`) now has its row. |
| Connect: ListenBrainz (token, server, connect, disconnect, scrobble plays, pending) | Token in Keychain, server, scrobble switch | already existed | `settings/ScrobblingPage.svelte`. |
| Language | Button that opens the system language settings | N/A | The app ships English only (`app/i18n/en.json`): there is no language to choose. Revisit with the first translation. |
| Startup (launch at login) | `SMAppService` login item | N/A | No login items on a phone. |
| Player background: Color / Blur (Display) | Expanded player backdrop | DONE | `playerBackground`; `NowPlaying.svelte` draws the cover blurred (`<image blurRadius>`, dimmed with the page colour at 66 %) or the cover-colour gradient. |
| Audio metadata (Display) | BPM and key columns in track lists | DONE | `showAudioMetadata`. Tidal v1 track objects carry `bpm`, `key`, `keyScale`: kept in `Track.audio` (`mappers.ts`), shown as "124 BPM · 8A" at the end of the line of `TrackRow` (a phone has no columns). |
| Alphanumeric keys (Display) | 8A vs Am | DONE | `alphanumericKeys`; Camelot table ported from `Track.camelotKey`, unit tested (`core/tidal/audioMeta.ts`). Disabled while Audio metadata is off, as TidalSwift. |
| Show collection in sidebar (Display) | Sidebar layout | N/A | No sidebar; the Library tab is the collection. |
| Library folder, Choose, Show in Finder (Library) | Where downloads live | already existed | Settings > Downloads > Download folder (SAF tree on Android). "Show in Finder" N/A. |
| Folder structure template, Insert, presets, example (Library) | Template for download paths | already existed | Settings > Downloads > File names. The Tidal page points there. |
| Format (Original, AAC, MP3, Opus...) and ffmpeg path (Library) | Converts downloads after the fact with ffmpeg | N/A | Needs an ffmpeg binary: not available on a phone, and re-encoding lossless files on a phone is not worth its battery. Downloads keep Tidal's own FLAC / AAC. |
| Library status, Organise Now, Download Again, library.json (Library) | Sync of the library folder with the template / format | N/A | Serve the desktop library folder and the conversion above. Downloads are indexed in the database; "Manage downloads" exists. |
| Quality: stream and download pickers (Playback) | Low / High / Lossless / Max, greyed above the subscription | already existed, now capped | Settings > Audio and playback (streaming), Tidal page (download). Tiers above the subscription are no longer offered, and the play ceiling is lowered to the plan (`TidalPolicy.tierCap`, `core/tidal/account.ts`). The plan comes from `users/{id}/subscription` (verified on device: plan and best tier shown). |
| Prefer Dolby Atmos for streaming | `EAC3_JOC` rung first at High / Max | DONE | `preferAtmosStream`: tracks tagged `DOLBY_ATMOS` (kept as `QualityInfo.atmos`) ask the manifest for `EAC3_JOC` first and fall back to the stereo ladder (`TidalSource.resolveStream`, unit tested). Not verified on device: no Atmos track played on the emulator. |
| Prefer Dolby Atmos for downloads | Same for the offline store | DONE | `preferAtmosDownload`: the download manager asks `resolveStream` with `forDownload`. Not verified on device. |
| Always play downloaded Atmos files | Atmos file plays below High only when on | DONE | `alwaysPlayOfflineAtmos`: a download whose tier is `atmos` is skipped by the local-copy lookup below High unless on (`core/tidal/policy.ts`, `services/player/localCopies.ts`). Unit tested. |
| Prefetch tracks (Playback) | Tracks prepared ahead, 0 to 15 | PARTIAL | `prefetchTracks`: Off, Next track, 2, 3, 5, 10. The next track is the controller's preload; deeper ones are resolved ahead and warmed in the HTTP cache (see M11). |
| Cache size (Playback) | Disk budget of the prefetched hi-res files | PARTIAL | `cacheSizeMb` sizes the shared HTTP disk cache (covers, catalog pages, whatever the CDN lets be cached), applied at the next start. A track cache with LRU (Media3 `SimpleCache`) is a plugin gap: `docs/AUDIO_PLUGIN_GAPS.md`. |
| Ignore subscription limits | Offers tiers above the plan | DONE | `ignoreSubscriptionLimits`: pickers offer every tier and the ceiling is not lowered. |
| Normalize volume (Playback) | ReplayGain attenuation | DONE (setting existed, gain was never fed) | Settings > Audio and playback has Off / Track / Album; the Tidal page shows it too. The manifest of `trackManifests` now provides `trackAudioNormalizationData` / `albumAudioNormalizationData`; `StreamAudioEngine` applies `setReplayGain(replayGainFor(mode, stream))` per track, also on the gapless handover. Verified on the emulator: `[engine] replay gain -4.79` then `-9.71` logged for two tracks of an album. The plugin only attenuates (a gain above 0 dB is not used). |
| Sound output (Playback) | Mac output device picker | N/A | The phone routes through the system; the output picker button of Now playing exists. |
| Autoplay (Playback) | Similar tracks when the queue ends | DONE | `autoplay` (default on, as TidalSwift) persisted; the queue sheet pill and the Tidal page share it (`player.setAutoplay` is driven by the store). The radio is the merged hub radio, filtered by the content rules. |
| Quality footer "Your subscription supports up to X" | Plan text | DONE | "Your plan" row. |

Not a TidalSwift option but asked for the Tidal page: **Client secret / Client ID** override of the device-code client (`services/tidal/customClient.ts`, vault key, `TidalAuth` `customClient`). Validation is limited by Tidal: the client ID is checked with `device_authorization` (verified live: known id 200, unknown id 401 `invalid_client`), but the token endpoint answers the same 400 / 401 for the real built-in secret and a wrong one (measured with `client_credentials`, `refresh_token` and `device_code` grants), so the secret is only proven by a refresh of a session issued to that client, otherwise it is saved as "not checked yet" and the next code sign in tells. **Test connection** (`users/{id}`, verified: profile and plan come back), **Sign out**.

## Features

Audit date 2026-12-30, re-audited the same day after the browse / credits / links / offline / blocking / preferences batch (every non-N/A row re-checked against `app/`, new TidalSwift capabilities added as rows A12 C13 I2 M14 N17 O8). Method: TidalSwift screens, menus, `Player.swift`, `TidalSwiftApp.swift` commands and the `TidalSwiftLib` Session endpoints enumerated, each one grepped in `app/` and `docs/ROADMAP.md`.

Refs: `TS/` = `TidalSwift/TidalSwift/` (views), `Lib/` = `TidalSwift/TidalSwiftLib/Sources/TidalSwiftLib/`. App paths are relative to `app/`.
Status: DONE = in the app (may be "written, not run on device" per ROADMAP) · PARTIAL · MISSING · N/A = desktop only or not a TidalSwift feature. Mobile: H(igh) / M / L / N/A. Effort: S (<1 d) / M (1-3 d) / L (>3 d).
Wiring note: all Tidal HTTP goes through `sources/tidal/client.ts`; each topic has its own `sources/tidal/<topic>.ts` (`pages`, `feed`, `credits`, `videos`, `collection`, `similarTracks`, `accountInfo`) built on `getJson` of `http.ts`. Statuses with a parenthesis say what was verified: "Android verified" = seen on `Medium_Phone_2`; "unit tested" / "node tested" = vitest only; iOS was never built or run, so every iOS path is "type-correct, unverified".

### A. Browse, home, explore

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| A1 | Music tab = Tidal v2 home feed (editorial shelves, per-user modules) | `TS/Detail Views/MusicView.swift`, `Lib/Session/Search.swift` `homeFeed`, `homeFeedViewAll` | DONE | Home "From Tidal" section = first 4 shelves of v2 `home/feed/static` (`sources/tidal/pages.ts` `homeFeed`, `components/home/TidalSection.svelte`), header opens the whole feed (`PageScreen`, cursor paging). Seen on device (Android, light). Staff picks / Uploads tabs: see A12 | H | M |
| A2 | Generic page renderer for Tidal `pages/*` modules (album/artist/track/playlist/video/mix lists, featured promotions, page links, highlight, text block) | `TS/Partial Views/PageCardDispatch.swift`, `ModuleCardDispatch.swift`, `Detail Views/PageView.swift`, `Lib/Codables/Page.swift` | DONE | `pages.ts` `parsePage` / `loadPage` + `components/browse/{ModuleView,PageScreen}.svelte`: albums, artists, playlists, mixes, songs, mixed lists, promotions, link tiles and clouds, highlight, text block. Seen on device with real v1 (explore, genre page) and v2 (home feed) answers. Video lists are parsed but not drawn (no video screen yet); highlight module shape not seen live | H | L |
| A3 | Explore hub (`pages/explore`) | `TS/Detail Views/ExploreView.swift`, `RefreshExplore.swift` | DONE | `loadExplore` (`pages/explore` + `moods` + `promotions`), `openExplore()`, Home header button and Search start chip. Seen on device | M | M (needs A2) |
| A4 | Feed: new releases from followed artists | `TS/Detail Views/FeedView.swift`, `Lib/Session/FeedActivities.swift` `feedActivities` | DONE | `sources/tidal/feed.ts` `loadFeed` (`v2/feed/activities`, fallback to latest releases of followed artists), `components/browse/FeedScreen.svelte`, Home header bell and Search start chip. Seen on device (real NEW_HISTORY_MIX entries); the fallback is tested in node only | M | M |
| A5 | "View all" paged lists with columns (title/artist/album/BPM/key/time), Load more | `TS/Detail Views/ViewAllPage.swift`, `Lib/Session/Search.swift` `pagedList` | DONE (node tested, not seen on device) | `SeeAllPage` `remote` mode pages any `pages/data/...`, `genres/...` or v2 view-all list 50 at a time with "Load more" (`loadBatch`). The column table (title / artist / album / BPM / key / time) is N/A on a phone: rows are `EntityRow`, BPM and key show in `TrackRow` (Preferences "Audio metadata"). Remote paging never seen on device | M | - |
| A6 | Genres browse: list, then genre tracks / albums / playlists | `Lib/Session/Featured.swift` `genres`, `genreTracks`, `genreAlbums`, `genrePlaylists` | DONE | Genre tile opens `genrePage` (playlists, albums, songs of `genres/<path>/...`, each with View all) via `openGenre`; a name Tidal does not list still searches. Explore's own genre chips open `pages/genre_*` (seen on device). The Search start tile path itself not seen on device | H | S |
| A7 | Moods list + mood playlists | `Lib/Session/Featured.swift` `moods`, `moodPlaylists` | DONE | `moods` + `moods/<path>/playlists` list; Explore keeps Tidal's own "Moods & Activities" cloud (seen) and adds a Moods row when the page has none | M | S |
| A8 | Featured items | `Lib/Session/Featured.swift` `featured` | DONE | `featured` (`promotions`) as a "Featured" promotions rail at the top of Explore; seen on device (EXTURL items toast "opens in a browser") | L | S |
| A9 | Magazine cards | `TS/Grid Items/MagazineGridItem.swift` | DONE | v2 `MAGAZINE` items and v1 promotions are `Promotion` cards (square `MixCard`, title over the image); magazine cards not seen live in the home feed answer | L | S |
| A10 | Pull to refresh / per-view refresh | `TS/Helpers/View Refreshing/*` | PARTIAL | `uirefreshlayout` on Artist, Album, Home (reloads every section and the Tidal feed), Library (Tidal "Sync favourites now" then reload of the tab, toast with the result), `PageScreen` (Explore, genre, home feeds: first page again) and `FeedScreen`. Seen on device (Android): Library (spinner, then "Favourites are up to date"), Home (spinner, sections reload). `PageScreen` / `FeedScreen` written, not pulled on device. `PlaylistPage.svelte` (reload; off in edit-order mode) and `DownloadsPage.svelte` (sync kept playlists, re-read the list) written, not pulled on device. Still none on Search start | H | S |
| A11 | Back / forward history, Cmd+[ / ] | `TidalSwiftApp.swift` `CommandGroup(after: .toolbar)` | N/A | system back + `goBack()` | N/A | - |
| A12 | Music tabs For you / Staff picks / Uploads | `TS/Detail Views/MusicView.swift` `MusicTab` (slugs `static`, `editorial`, `uploads`) | DONE | Home "From Tidal" (= For you) is followed by two chips, Staff picks and Uploads (`components/home/TidalSection.svelte`), each opening `openTidalHome('editorial' \| 'uploads', title)` as a paged `PageScreen`. Written, type-checked; not yet tapped on device (shared emulator was busy) | M | S |

### B. Search

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| B1 | Search artists / albums / tracks / playlists | `TS/Grids/SearchView.swift`, `Lib/Session/Search.swift` `search` | DONE | `components/SearchPage.svelte`, `search/SearchResults.svelte` (merged with YouTube + local, beyond) | H | - |
| B2 | Search videos section | `SearchView.swift` "Videos" | DONE (Android verified) | `components/video/VideoSearchSection.svelte` (mounted at the end of `SearchResults.svelte`, own debounced `search/?types=VIDEOS`, Tidal scopes only), `sources/tidal/videos.ts` `searchVideos` | H | - |
| B3 | Filter field inside lists | `TS/Partial Views/FilterField.swift` | PARTIAL | text filter field in every Library list (`LibraryPage.svelte` `uisearchbar`, `matchesText` in `core/library/query.ts`: all words, case and accent blind; title, artists, album, owner, description). Playlist page (own and source playlists, `detail/FindField.svelte`, `queryTracks` in `core/library/query.ts`) and the Completed list of Downloads now have the field too; none yet inside an Album or Artist songs page (TidalSwift `FilterField` is on track lists and offline overviews). Verified on device (Android) for Library and for the Playlist field (renders, typing keeps the keyboard); Downloads not seen with items (the emulator has none) | M | S |
| B4 | Sort menus (title, artists, date added, release date, popularity, duration, type, created, last updated) | `TS/Partial Views/SortMenu.swift`, `Helpers/SortingState.swift` | DONE | Library sorts: recently added, title, artist, release date, most played, duration, created, last updated (`sortsFor(category)`, `effectiveSort`); no popularity / type. Playlist page: custom order (default), title, artist, album, date added (own playlists only: a source does not date its items), duration; Downloads: date added (newest first, default), title, artist, album, via `pickOption`; `queryTracks` unit tested. "Edit order" resets the sort to custom and clears the filter, so a drag only ever reorders the real list. Playing a playlist follows the shown order, Download takes the whole playlist. Library and track sort sheets not seen on device | M | S |
| B5 | Recent searches, top result, show-all songs | not in TidalSwift | DONE (beyond) | `search/SearchStart.svelte`, `SearchResults.svelte` | H | - |

### C. Artist

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| C1 | Top tracks, albums, EPs & singles | `TS/Detail Views/ArtistView.swift`, `Lib/Session/Artist.swift` | DONE | `components/ArtistPage.svelte` (Top songs, albums, singles, compilations rails) | H | - |
| C2 | Appearances ("appears on") rail | `ArtistView.swift` "Appearances", `artistAlbums(filter:)` | DONE (Android verified) | `ArtistPage.svelte` "Appears on" rail (`artistAlbums` filter `COMPILATIONS`, `TidalSource.artist` `appearsOn`); the audit row was stale | M | S |
| C3 | Artist videos rail | `ArtistView.swift` "Videos", `artistVideos` | DONE (Android verified) | `ArtistPage.svelte` header + `VideoCards` row, `videos.ts` `artistVideos` (`artists/{id}/videos`) | M | - |
| C4 | Bio / about | `TS/Extra Views/ArtistBioView.swift`, `artistBio` | DONE | `components/ArtistAboutPage.svelte`, `client.artistBio` | H | - |
| C5 | Similar artists | `artistSimilar` | DONE | `sources/tidal/similar.ts` + YouTube merge, verified on emulator | H | - |
| C6 | Artist radio | `artistRadio`, `ArtistContextMenu` | DONE | `ArtistPage.svelte` `radio()`, `hub.radio` merged across sources | H | - |
| C7 | Artist mix (curated "Artist Mix" id) | `Lib/Session/Artist.swift` `artistMix`, `mixPlaylistTracks` | DONE (Android verified) | menu item "Artist mix" (`entityMenu.ts`) -> `sources/tidal/similarTracks.ts` `artistMixCard` (`artists/{id}/mix`) -> mix playlist page; no mix = toast | M | S |
| C8 | Follow / favourite artist | `ArtistView` Favorite, `Lib/Favorites.swift` | DONE | `ArtistPage.svelte` `toggleFollow` + `core/library/LikeSync.ts` outbox to Tidal | H | - |
| C9 | Artist picture in own window | `ArtistContextMenu` "Picture", `ImageWindowController` | DONE (Android verified) | artist hero tap and menu "Show picture" -> `components/common/ImageViewer.svelte` (full screen, aspect fit, tap to close; no pinch zoom) | L | S (shared, see D6) |
| C10 | Block / unblock artist | `ArtistContextMenu`, `Player.block` | DONE (unit tested, not seen on device) | artist menu "Block artist" / "Unblock artist" and the primary artist of a track / album menu (`entityMenu.ts` `blockArtist` / `unblockArtist`, store `blockedContent` in `tidalSettings.ts`), list with Unblock in `settings/BlockedSheet.svelte`. See G12 | M | - |
| C11 | Download all albums of the artist | `ArtistContextMenu` "Download all Albums" | DONE (unit tested, not run on device) | artist menu "Download all albums": albums + singles (not appearances) of `hub.artist`, tracks of each album, one `downloads.enqueue` | M | S |
| C12 | Share artist | `ArtistView` Share | DONE | `components/menus/shareLink.ts` | H | - |
| C13 | Artist: Add Now / Next / Last (queue the artist) | `TS/Context Menus/ArtistContextMenu.swift`, `Player.add(artist:)` | DONE (node only, not yet seen on a device) | the artist branch of `entityMenu.ts` has Play next and Add to queue first (the top songs of `hub.artist`, the list `ArtistPage` plays; "Nothing to add" toast when there are none), then Radio, Artist mix, Download all albums, Show picture, Share, Block. No follow toggle (the page heart does it). Unit tested in `entityMenu.test.ts` | L | S |

### D. Album

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| D1 | Album page: header, tracks, quality, count, duration | `TS/Detail Views/AlbumView.swift` | DONE | `components/AlbumPage.svelte` + `albumRows.ts` | H | - |
| D2 | Favourite album | `Lib/Favorites.swift` `addAlbum` | DONE | `AlbumPage.svelte` heart, like sync | H | - |
| D3 | Download / available offline badge | `AlbumView` "Available Offline", `DownloadActions.swift` | DONE | `AlbumPage.svelte` download action, `core/download/` | H | - |
| D4 | Album credits | `AlbumView` Credits, `Lib/Session/Album.swift` `albumCredits` | DONE (Android verified) | album menu "Credits" -> `components/detail/CreditsPage.svelte`, `sources/tidal/credits.ts` `albumCredits` (`albums/{id}/credits`) | M | M |
| D5 | Share album | `AlbumView` Share | DONE | `shareLink.ts` | H | - |
| D6 | Cover in own window / full size | `AlbumView` "Show cover in new window", `ImageWindowController` | DONE (Android verified) | album cover tap and menu "Show cover" -> `ImageViewer.svelte` | M | S |
| D7 | Album context menu: add now/next/last, add to playlist, go to artist, favourites, offline | `TS/Context Menus/AlbumContextMenu.swift` | DONE | `entityMenu.ts` (play next, queue, add to playlist, go to artist, download) | H | - |

### E. Playlists

TidalSwift has no playlist folders and no collaborative playlists (grep: only the read-only `sharingLevel` field). Both are N/A for parity; the app's local playlists are extra.

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| E1 | Playlist page (user, editorial, favourited) | `TS/Detail Views/PlaylistView.swift` | DONE | `components/PlaylistPage.svelte` | H | - |
| E2 | Create playlist (title + description) | `Lib/PlaylistEditing.swift` `create`, `TS/Partial Views/NewPlaylistPopover.swift` | DONE | `components/library/PlaylistEditSheet.svelte` (title + description, on this device / on Tidal choice), opened from Library `+`; `createTidalPlaylist(title, description)`. Verified on device: created on Tidal with description, shows on the page | H | S |
| E3 | Edit playlist title + description | `EditPlaylistView.swift`, `edit` | DONE | playlist page menu `Edit details` opens the same sheet pre-filled (own and Tidal-owned playlists); Save only once something changed. Verified on device: title edit reached Tidal (Library list re-fetched shows it) | H | S |
| E4 | Delete playlist (confirm) | `DeletePlaylistView.swift`, `delete` | DONE | `PlaylistPage.svelte` `remove()` | H | - |
| E5 | Remove track from playlist | `RemoveFromPlaylistView.swift`, `removeItem` | DONE | `removeTidalPlaylistItem`, entity menu "Remove from playlist" | H | - |
| E6 | Reorder tracks (drag) | `PlaylistEditing.swift` `moveItem` | DONE | `PlaylistPage.svelte` "Edit order", `moveInTidalPlaylist`; written, not exercised on device | H | - |
| E7 | Add track(s) to playlist, duplicate handling | `AddToPlaylistView.swift`, `addTracks(duplicate:)` | DONE | `menus/AddToPlaylistSheet.svelte`, `addToTidalPlaylist` (own playlists writable, others disabled) | H | - |
| E8 | Add whole album / playlist / mix / video to a playlist | `AlbumContextMenu`, `PlaylistContextMenu`, `MixContextMenu`, `VideoContextMenu` "Add to Playlist …" | PARTIAL (video written, Tidal's answer to a video id not yet checked on a real playlist) | albums and playlists (and mixes, they are playlists) have "Add to playlist" in `entityMenu.ts` (unit tested). Video: the `videoMenu.ts` action sheet has "Add to playlist", which opens `AddToPlaylistSheet` with `video`: local playlists are listed disabled (`videoTargets`, tested), the user's Tidal playlists take it through `addToTidalPlaylist` (video id on `playlists/{id}/items`, as TidalSwift `Playlist.addVideo` does). Open: run it against a throw-away Tidal playlist and re-fetch. Risk: the playlist page reads `playlists/{id}/tracks`; if Tidal leaves videos out there, the `items/{index}` positions used to remove a song shift in a playlist that holds a video | M | S |
| E9 | Add the queue to a playlist | `TidalSwiftApp.swift` "Add Queue to Playlist" | DONE (not run on device) | Queue sheet "To playlist" opens `QueuePlaylistSheet.svelte` (own and Tidal-owned playlists + New playlist), calls `addQueueToPlaylist` / `addQueueMessage` of `services/library`. Written, not run on device (see WP5 note) | H | - |
| E10 | Favourite (follow) someone else's playlist | `Lib/Favorites.swift` `addPlaylist` / `removePlaylist`, `PlaylistContextMenu` | DONE | heart on a Tidal playlist page = follow / unfollow (`setFollowed`, `core/library/CollectionFollows.ts`: local first, `collection_follow` table, sent by `CollectionSync`, retried with backoff, imported / mirrored at start and by Sync now; `sources/tidal/collection.ts` `favorites/playlists`). Real API checked: unfollow then re-follow, account re-fetched each time. Heart tap itself seen only on a mix | H | S |
| E11 | Playlist mosaic cover | `PlaylistMosaicImage.swift`, `playlistArtworkTiles` | DONE | `components/common/PlaylistCollage.svelte` | H | - |
| E12 | Created / updated dates, creator, public flag | `PlaylistView.swift` line 138, `HomeFeed.swift` `publicPlaylist` | DONE (Created and Private seen on device) | playlist page shows Public / Private, description, `Created` / `Updated` dates (`mapPlaylist` keeps `created`, `lastUpdated`, `duration`, `publicPlaylist`; `playlistMeta.ts`), creator. Updated and Public not seen on device | L | - |
| E13 | Sidebar playlist list | `TopDetailView.swift` | N/A | Library tab Playlists segment | N/A | - |
| E14 | Playlist folders | not in TidalSwift | N/A | local playlists only | - | - |
| E15 | Collaborative playlists | not in TidalSwift | N/A | - | - | - |
| E16 | Export / mirror local to Tidal, Sync now | not in TidalSwift | DONE (beyond) | `services/library/playlistSync.ts` | H | - |

### F. Mixes, radio, similar

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| F1 | My mixes on home / mix page | `Lib/Session/Mix.swift` `mixes`, `mixPlaylistTracks`, `TS/Detail Views/MixPlaylistView.swift` | DONE | `sources/tidal/mixes.ts`, Home "Made for you", verified live | H | - |
| F2 | "Mixes & Radio" collection screen + add / remove mix from collection | `TS/Top-Level Views/CollectionScreens.swift`, `Lib/Session/Collection.swift` `collectionMixes`, `addMixesToCollection`, `removeMixesFromCollection` | DONE | Library `Mixes` tab lists the saved mixes (`collection_follow` kind `mix`, local first); heart on a mix page saves / removes it (`/v2/favorites/mixes/add|remove`, PUT with a dummy body: the native http layer refuses a PUT without one). Verified on device: saved My Mix 1, deleted the local row, forced pull brought it back from `/v2/my-collection/mixes`. No separate "Mixes & Radio" screen, no cursor load more beyond 20 pages | M | S |
| F3 | Track radio ("Radio" menu) | `Lib/Session/Track.swift` `trackRadio`, `TrackContextMenu` | DONE | `entityMenu.ts` `radio`, `hub.radio` | H | - |
| F4 | Track mix list for a track (`trackMixesRadio`, `trackMix`) | `Lib/Session/Track.swift` | DONE (Android verified) | `similarTracks.ts` `trackMixes` (`tracks/{id}/mix`, `artists/{id}/mix`) shown as "Mixes and radio" cards in the similar-songs sheet | M | S |
| F5 | Similar-tracks panel (Track Radio / Artist Radio cards + suggested tracks) | `TS/Extra Views/SimilarTracksPanel.swift`, `SimilarTracksCache.swift`, `trackSimilar` | DONE (Android verified) | track menu "Similar songs" (also from Now playing "..." menu) -> `components/menus/SimilarSheet.svelte`: mix cards + suggested songs (`tracks/{id}/radio`, as TidalSwift `trackSimilar`) | M | M |
| F6 | Autoplay when queue ends (similar, then radio) | `Player.swift` `continueWithSimilarTracks` | DONE | `core/queue/PlayQueue.ts`, `PlayerController` Autoplay via `hub.radio`, marked rows in queue | H | - |
| F7 | Merged radio across sources | not in TidalSwift | DONE (beyond) | `core/hub/MusicHub.ts` | H | - |

### G. Track context menu and row actions

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| G1 | Add Now / Next / Last | `TS/Context Menus/TrackContextMenu.swift` | DONE | `entityMenu.ts` Play next, Add to queue (Now = tap) | H | - |
| G2 | Add to playlist | same | DONE | see E7 | H | - |
| G3 | Remove from playlist | same | DONE | see E5 | H | - |
| G4 | Add / remove favourite | same | DONE (unit tested, not run on device) | `entityMenu.ts` item "Add to favourites" / "Remove from favourites" for tracks and albums (state read by `openEntityMenu`; not shown in the hero "..." menus, the page has its heart) | H | S |
| G5 | Go to album | same | DONE | `entityMenu.ts` `goAlbum` | H | - |
| G6 | Go to each artist (one item per artist) | same "Go to \(artist.name)" | DONE (unit tested, not run on device) | one "Go to <name>" item per artist (max 4) when a track or album has several, `goArtist:<n>`; one artist keeps "Go to artist" | H | S |
| G7 | Radio | same | DONE | see F3 | H | - |
| G8 | Credits | same | DONE (Android verified) | track menu "Credits" -> `CreditsPage.svelte` | M | M |
| G9 | Cover viewer | same | DONE (Android verified) | track menu "Show cover" -> `ImageViewer.svelte` | L | S |
| G10 | Share track / Copy URL | same | DONE | `shareLink.ts` (Tidal + YouTube Music links) | H | - |
| G11 | Download / Remove download | same | DONE | `entityMenu.ts` download, removeDownload | H | - |
| G12 | Block / unblock track and artist (skipped by player, autoplay, shuffle) | `TrackContextMenu` lines 237-241, `Player.isBlocked`, `Player.block`, `PlayerInfoView` `BlockButton` | DONE (unit tested, not seen on device) | menu items Block / Unblock track and artist (`entityMenu.ts`); `PlayerController` `isBlocked` skips them (never preloaded), search / radio / autoplay leave them out (`MusicHub` `allowTrack`), `TrackRow` dims them; match by source id and by artist name / track fingerprint (`core/content/content.ts`) | M | - |
| G13 | "Track not available" disabled state | `TrackContextMenu` | DONE | `availability` in `PlaylistPage.svelte`, `PlayFromSheet` | H | - |
| G14 | Show in Finder / Save files to Downloads folder | `TrackContextMenu`, `DownloadActions.swift` | N/A | downloads already live in the user folder (`core/download`); no export step | N/A | - |
| G15 | Play from… source picker | not in TidalSwift | DONE (beyond) | `menus/PlayFromSheet.svelte` | H | - |

### H. Favourites / collection

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| H1 | Favourite tracks | `Favorites.swift` `tracks`, `CollectionScreens.swift` Tracks | DONE | Library Songs + Liked songs, two-way Tidal sync (`core/library/LikeSync.ts`) | H | - |
| H2 | Favourite albums | `albums` | DONE | Library Albums | H | - |
| H3 | Favourite artists | `artists` | DONE | Library Artists | H | - |
| H4 | Playlists (own + favourited) | `playlists`, `favoritedPlaylists` | DONE | own + followed listed; follow / unfollow via E10; own playlists no longer counted as follows (`favorites/playlists` also lists the user's own) | H | S |
| H5 | Mixes & Radio | `collectionMixes` | DONE | see F2 (`collectionMixes` read, add, remove) | M | S |
| H6 | Favourite videos | `Favorites.swift` `videos`, `addVideo` | DONE (Android verified) | Library shortcut "Videos" (signed in only) opens `VideoListPage`; heart on the player and long press menu add / remove (`favouriteVideos`, `addFavouriteVideo`, `removeFavouriteVideo`; optimistic id set in `services/video/videos.ts`) | M | - |
| H7 | Profiles (followed profiles) | `TS/Top-Level Views/CollectionScreens.swift` `CollectionProfiles`, `RefreshCollectionProfiles.swift` | DONE (same data as H3) | TidalSwift's "Profiles" screen loads `favorites.artists(order: .dateAdded)` and draws them as circles: it is the favourite artists list, which is Library Artists here (H3). No separate profile endpoint exists in TidalSwiftLib. The previous audit row (MISSING, "needs a profile page") was wrong | L | - |
| H8 | Purchases | `TopDetailView.swift` "Coming soon" | N/A | - | - | - |
| H9 | Server-side order (`order`, `orderDirection`) for favourites | `Favorites.swift` | N/A | sorting is local (B4) | - | - |
| H10 | "Downloaded only" filter | README Offline | DONE | `LibraryPage.svelte` chip | H | - |
| H11 | Offline overview screens (Offline Albums / Playlists / Tracks) | `TS/Top-Level Views/OfflineOverviews.swift` | DONE | `components/DownloadsPage.svelte` + Library chip | H | - |

### I. Videos

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| I1 | Video entity, grid, page, playback (HLS), quality, context menu, favourite, artist videos, search | `TS/Grids/VideoGrid.swift`, `Grid Items/VideoGridItem.swift`, `Extra Views/VideoPlayerController.swift`, `Context Menus/VideoContextMenu.swift`, `Lib/Session/Video.swift` `video`, `ContentUrls.swift` `videoUrl` | PARTIAL (Android verified, iOS unverified) | `Video` in `core/model/types.ts` (not in `Entity`), `sources/tidal/videos.ts`, `components/video/*`; drawn in browse modules (`ModuleView` `VideoCards`), search, artist rail, Library shortcut. Quality picker (chip on the stage, `core/video/quality.ts`, persisted `tidal_video_quality`, default HIGH, `videoStreamUrl(..., { quality })`; a switch reloads the stream at the same position), full screen (button or landscape: bars hidden, `services/video/screen.android.ts`, landscape locked while chosen, system back leaves it first) and Android PiP (button, auto-enter armed while playing on Android 12+, pause when the window is closed) are written and seen on the emulator (Medium_Phone_2, API 37). Open: add video to playlist (E8, WP3); after closing the PiP window the status bar overlaps the app bar of the video page until it is left (ui-appbar pads the bar once, in `onLoaded`); PiP controls show the music session's actions; PiP needs Android 8+ and auto-enter 12+ (button only before); `VideoView.ios.ts` never run, iOS has no PiP, no bar hiding and follows the device rotation (`screen.ios.ts` is empty, unverified) | M | S |
| I2 | Download video, "Preview image" of a video | `Lib/Download.swift` `download(video:)`, `VideoContextMenu` "Preview Image" | N/A | TidalSwift has no UI caller for `download(video:)` (grep) and "Preview Image" only does `print`: nothing to match | - | - |

### J. Lyrics

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| J1 | Synced + plain lyrics (Tidal) | `Lib/Session/Lyrics.swift` `trackLyrics`, `TS/Extra Views/LyricsContentView.swift` | DONE | `core/lyrics/providers.ts`, `components/player/Lyrics.svelte`, verified live | H | - |
| J2 | LRCLIB fallback, best match by duration | `Lyrics.swift` `lrclibLyrics`, `bestLRCLIBMatch`, `LRCParser` | DONE | `core/lyrics/LyricsService.ts`, `lrc.ts` | H | - |
| J3 | Lyrics panel / overlay window | `LyricsPanel.swift`, `LyricsOverlay.swift` | N/A | second page of the Now playing pager (beyond: tap to seek, blur, share) | N/A | - |
| J4 | Lyrics display settings (size, etc.) | `TS/Helpers/LyricsSettings.swift` | DONE | TidalSwift's only lyrics setting is the LRCLIB fallback (`LyricsSettings.swift`): `lyricsUseLrclib`, see Preferences. Beyond: the "Aa" button cycles 3 text sizes and persists it (`Lyrics.svelte` `KEY_SIZE`) | L | - |
| J5 | Lyrics cache | `Lyrics.swift` `perform` | DONE | `services/library/lyrics.ts` | H | - |

### K. Credits

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| K1 | Track credits (roles, names, link to artist) | `TS/Extra Views/CreditsView.swift`, `CreditsPanel.swift`, `Lib/Session/Track.swift` `trackCredits` | DONE (Android verified) | `CreditsPage.svelte` (roles, contributors; a contributor Tidal knows as an artist opens their page), `sources/tidal/credits.ts` `trackCredits` | M | M |
| K2 | Album credits | `Lib/Session/Album.swift` `albumCredits` | DONE (Android verified) | same page for an album, `albumCredits` | M | S (reuse K1) |

### L. Bio, reviews, info

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| L1 | Artist bio with links stripped / linked | `ArtistBioView.swift`, `LinkedText.swift`, `artistBio(linksRemoved:)` | DONE | `ArtistAboutPage.svelte` | H | - |
| L2 | Album review | not in TidalSwift (`Album.swift` has only credits) | N/A | - | - | - |
| L3 | Info sheet (track / album technical info) | `TS/Extra Views/InfoSheetView.swift` | DONE (as TidalSwift) | TidalSwift's `InfoSheetView` is only the glass panel that holds artist bio, track / album credits, a full size picture and account info; there is no technical-info sheet. All four contents exist: C4, K1 / K2, G9 / D6 / C9, O5. The quality pill (`common/QualityPill.svelte`) carries codec / depth / rate | L | - |

### M. Downloads, offline, cache

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| M1 | Download track / album / playlist, resume, tags (FLAC + MP4), cover | `Lib/Download.swift`, `Offline.swift`, `Metadata.swift`, `FLACTagWriter.swift`, `MP4TagWriter.swift` | DONE | `core/download/*`, `services/download/*`, `DownloadsPage.svelte` (core tested; native tag step re-run pending) | H | - |
| M2 | Download all albums of an artist | `ArtistContextMenu` | DONE (unit tested, not run on device) | see C11 | M | S |
| M3 | Local copy first (offline playback) | `Offline.stream(for:ceiling:)` | DONE | `core/player/localCopy`, `hub.resolve`, verified | H | - |
| M4 | Keep favourite tracks offline automatically (sync) | `Offline.swift` `syncFavoriteTracks`, `asyncSyncFavoriteTracks`, Preferences Library tab | DONE (Android verified) | Switches "Save favourites offline" and "Favourites on Wi-Fi only" (Tidal page). Each download has `reasons` (`core/download/reasons.ts`, column `download.reasons`): `track` (asked by the user, also every row from before), `favourites`, `playlist:<key>`. A like queues the Tidal copy with reason `favourites` (a file already there only gains the reason). An unlike, or a favourite that left the account, releases it, and `DownloadManager.release` deletes the file only when no reason is left (a manual download of the same song stays). A list that lost more than half of 10+ files is taken for a failed read and releases nothing. LikeSync hook = `favourites.subscribe` (plus import, the setting, connection change). Seen on device: enabling queued the 325 likes (reasons `["favourites"]`; an older download became `["track","favourites"]`); liking a song queued its download, unliking removed it. Unit tested. A favourite download removed by hand comes back at the next sync, as in TidalSwift. | H | M |
| M5 | Offline playlists stay in sync (re-sync on change, `syncPlaylist`) | `Offline.swift` `syncPlaylists`, `syncPlaylist` | DONE (resync unit tested, not seen on device) | "Download" on a Tidal playlist (`PlaylistPage`, a remote one or a local one linked to Tidal) keeps it offline: `offline_playlist` row + downloads with reason `playlist:tidal:<uuid>`. `syncOfflinePlaylists` (start, sign in, connection change, at most every 15 min; "Sync now" on the Downloads page) compares a revision (`lastUpdated|numberOfTracks`, `sources/tidal/playlistRevision.ts`: the playlist body has no etag and `client.ts` keeps the real ETag private, so `playlist_link.etag` is not used) and downloads what the playlist gained, deletes what only it held and it lost. "Stop" on the Downloads page. A 404 lets the playlist go. YouTube / local playlists and mixes are not kept in sync. | M | M |
| M6 | Library layout, file name templates, library organizer, cover.jpg | `Lib/LibraryTemplate.swift`, `LibraryOrganizer.swift`, `LibraryConverter.swift` | DONE | `FileNamesPage.svelte`, templates, tested | M | - |
| M7 | Move library (relocate) | `Offline.relocateLibrary` | DONE | Settings > Downloads folder, move or leave | M | - |
| M8 | Re-organise library / re-download for the new format | `Offline.reorganizeLibrary`, `redownloadForCurrentFormat` | DONE (unit tested, not seen on device) | Downloads page: "N songs are below your download quality" + Re-download (confirm). Stale = tier below today's ceiling (capped by the plan) and not made under that ceiling or a higher one (`download.ceiling`), so a song Tidal only has in a lower tier is not offered again and again. No format conversion (Preferences: Format is N/A). | L | S |
| M9 | Used storage of downloads | `Offline.storeSizeBytes` | DONE (Android verified) | Downloads page: size, "N songs · X" line and the codec bar. | M | S |
| M10 | Remove all offline content | `TidalSwiftApp.swift` Account menu | DONE | `SettingsPage.svelte`, `DownloadManager.removeAll` | H | - |
| M11 | Stream prefetch (N tracks ahead) + on-disk playback cache with LRU | `Lib/PlaybackCache.swift`, `PlaybackCacheEviction.swift`, `Player.prefetchUpcoming` | PARTIAL (app side done, the cache needs the plugin) | Prefetch picker: Off, Next track, 2, 3, 5, 10. `StreamPrefetcher` (`core/download/streamCache.ts`, wired in `services/app.ts`) resolves the tracks after the next one ahead and fetches the first segments of their HLS stream into the shared OkHttp cache (`StreamPlayer` uses the same client); the player takes a prepared stream once. Not verified that ExoPlayer hits that cache. No whole-track LRU byte cache: Media3 `SimpleCache` in `audio-stream`; precise gap and the optional `PrefetchingEngine` hook in `docs/AUDIO_PLUGIN_GAPS.md`. | H | M |
| M12 | Offline grace period / subscription validity | `AccountInfoView.swift` | DONE (Android verified) | Account page: valid until with days left, offline grace period (`offlineGracePeriod`, days). | L | S |
| M13 | Download indicator badge on rows | `TS/Partial Views/DownloadIndicator.swift` | DONE | `LibraryRow.svelte`, Now playing download state | H | - |
| M14 | Download only the missing tracks of a list ("Download Missing") | `TS/Partial Views/DownloadActions.swift` | DONE | `DownloadManager.enqueue` queues what is not downloaded or queued yet and only adds `reasons` to the rest, so Download on a partly offline album / playlist fetches only the gap | M | - |

### N. Queue and player behaviour

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| N1 | Play / pause / next / previous / seek | `Player.swift` | DONE | `core/player/PlayerController.ts`, `services/player/StreamAudioEngine.ts` | H | - |
| N2 | Shuffle, repeat (off / all / one) | `Player.shuffle`, `repeat` | DONE | `QueueSheet.svelte` pills, `NowPlaying.svelte` | H | - |
| N3 | Queue view: remove, reorder, playing-from, count + duration | `TS/Extra Views/QueueView.swift` | DONE | `QueueSheet.svelte` (drag, swipe, sections, origin) | H | - |
| N4 | Clear queue | `TidalSwiftApp.swift` "Clear Queue", `QueueView` Clear | DONE | `PlayQueue.keepCurrent`, `PlayerController.clearQueue` (playing track stays, as `clearQueue(leavingCurrent:)`), queue sheet "Clear"; tested | H | - |
| N5 | Pause after current track | `Player.swift` `playbackInfo.pauseAfter`, Control menu | DONE | `PlayerController.setPauseAfterCurrent` (one shot: preload dropped so the engine cannot hand over, next track loads paused when the current one ends), queue sheet pill "Pause after" and a line on Now playing; tested. TidalSwift keeps the flag on, ours clears it after one use | M | - |
| N6 | Gapless | AVPlayer queue | DONE | `StreamAudioEngine` (Android verified, iOS not) | H | - |
| N7 | Volume normalisation (ReplayGain) | `Player.updateNormalization`, `normalizeVolume` | DONE | `replayGainFor(mode, stream)` (Off / Track / Album, album falls back to track) applied by `StreamAudioEngine` at load, at the gapless handover and when the setting changes; the Tidal manifest feeds `gain` / `albumGain`. Local file tags are not read. `setReplayGain` only attenuates (`AUDIO_PLUGIN_GAPS.md`) | H | - |
| N8 | Crossfade, equaliser | not in TidalSwift | N/A (plugin gap) | the crossfade slider is hidden: `audio-stream` has one preload slot and no fade (`AUDIO_PLUGIN_GAPS.md`); the stored setting stays; equaliser not available | M | M |
| N9 | Skip unplayable / failed streams, stop after repeated failures | `Player.skipFailedItem`, `failedItems < 5` | DONE | `PlayerController` retry with fresh stream, skip | H | - |
| N10 | Quality shown for current track | `Player.currentQualityString` | DONE | `common/QualityPill.svelte` | H | - |
| N11 | Output device (AirPlay) | `TS/Partial Views/AirPlayButton.swift` | DONE | `services/player/OutputPicker.*.ts`, Now playing "Output" | H | - |
| N12 | Playback history list | `TS/Extra Views/PlaybackHistoryView.swift` | DONE | Recently played (persistent, `PlayHistoryStore`) | H | - |
| N13 | View history (recently opened pages) | `TS/Extra Views/ViewHistoryView.swift` | DONE | Artist, album and playlist / mix pages opened through `openEntity` / `openPlaylist` are recorded (last 50, newest first, a repeat moves up: `core/library/viewHistory.ts`, tests; stored in `ApplicationSettings` by `services/library/viewHistory.ts`, no migration). Home header button (`ph-clock-counter-clockwise`) opens "Recently opened" (`EntityListPage`). Only entity pages are recorded (Explore / genre pages have no entity to reopen, own playlists opened from Library go through `library/navigation.ts`, not recorded). Header button seen on device; list page not yet opened on device | L | S |
| N14 | Dolby Atmos playback | README Audio quality | DONE (logic, not heard) | `TidalSource.resolveStream` asks `EAC3_JOC` first when the track has the tag, "Prefer Dolby Atmos" is on and the ceiling is High or more, falls back to the stereo ladder on a refusal (tests in `preferences.test.ts`). Not verified on a device: needs an Atmos track and a decoder | M | - |
| N15 | Mini player window, volume keys, menu bar, Touch Bar, shortcuts | `MiniplayerWindowController`, `TouchBarView`, `TidalSwiftApp.swift` | N/A | mini player bar exists (`player/MiniPlayer.svelte`) | N/A | - |
| N16 | Queue persisted across launches | AppModel save loop | DONE (written, verified in node) | The table existed but nothing wrote it. `core/queue/QueueStateStore.ts` (tested on sqlite), `services/player/queuePersistence.ts` saves the queue 1.5 s after a change and every 15 s while playing, `PlayerController.restore` brings it back paused at its second; the first play loads the track | H | - |
| N17 | Quick audio quality switch while playing | `TidalSwiftApp.swift` Control > Audio Quality, `Player.setAudioQuality` | DONE (written, not run) | Now playing "..." menu has a last entry "Streaming quality" (`NowPlaying.svelte` `openMore`, `entityMenuItems` + one item) that opens the quality option sheet for the network in use (`pickQuickQuality` in `settings/pickQuality.ts`, `currentNetwork()` of `services/settings.ts`), writes Tidal's Wi-Fi or Mobile tier and toasts that it applies from the next track (the hub reads the ceiling per resolve; a track already preloaded keeps its tier). Logic is the tested `tierFor` / `withTier`; the sheet and menu were not run (no simulator or emulator this pass) | L | - |

### O. Account and session

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| O1 | Desktop PKCE login (`tidal://login/auth`) | `Lib/DesktopLogin.swift`, `Pop-Ups/LoginView.swift` | DONE | `sources/tidal/auth.ts`, Android WebView, iOS `ASWebAuthenticationSession`; a real login never completed | H | - |
| O2 | Device-code login fallback | `Session.startAuthorization` | DONE | `deviceLogin.ts` default sign-in | H | - |
| O3 | Manual refresh-token login | `LoginView.swift` | DONE (sheet seen, a real token not tried) | Account page > "Sign in with a refresh token" (`openTokenSheet`): `TidalAuth.loginWithRefreshToken` refreshes as the desktop client first, keeps the user Tidal answers, puts the old session back when Tidal refuses. Unit tested. The token is never logged. | L | S |
| O4 | Token refresh, session persistence in Keychain | `Login.swift`, `KeychainStore.swift` | DONE | `services/secureVault.ts` | H | - |
| O5 | Account info (name, e-mail, country, subscription, valid until, highest quality) | `TS/Pop-Ups/AccountInfoView.swift`, `Lib/Session/User.swift` `subscriptionInfo`, `user` | DONE (Android verified) | `components/settings/AccountPage.svelte`: name, country, e-mail, plan, valid until, highest quality, grace, refresh (`sources/tidal/accountInfo.ts`: `users/{id}`, `users/{id}/subscription`). Opened from the Settings account card and the "Your plan" row of the Tidal page. | M | S |
| O6 | Logout with "also remove downloads" choice | `TidalSwiftApp.logout(removeDownloads:)` | DONE (dialog seen up to Cancel) | `confirmLogout`: Sign out / Cancel / "Sign out and remove downloads" (Tidal downloads and kept playlists only), buttons in danger. Used by the Account and Tidal pages. | M | S |
| O7 | Quality tiers allowed by the subscription | `Lib/AudioQualityPolicy.swift` | DONE (Android verified) | Refreshing the Account page sets the plan and highest tier (`tidalHighestTier`) that cap the pickers (`subscriptionCap`). | M | S (with O5) |
| O8 | Account info extras (date of birth, gender, Facebook id, newsletter, EULA, payment type, account created, user id) | `TS/Pop-Ups/AccountInfoView.swift` | N/A | trivia of a desktop info window and personal data nobody needs on a phone; name, country, e-mail, plan, status, valid until, highest quality, grace period are in `AccountPage` (O5) | - | - |

### P. Sharing and links

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| P1 | Share / copy URL of track, album, artist, playlist | `*ContextMenu` "Share", "Copy URL" | DONE | `menus/shareLink.ts`, `services/share.ts` | H | - |
| P2 | Open Tidal links in the app (`tidal.com/browse/...`, `tidal://track/...`) | `Lib/TidalLink.swift`, `TidalLinkHandling.swift`, `TS/Helpers/TidalLinks.swift` | PARTIAL (iOS written, not run) | `core/tidal/links.ts` (track, album, artist, playlist, mix, video; `findTidalLink` in a shared text), `services/tidal/tidalLinks.ts` routes them, Android `activity-alias` `.TidalLinks` with the https and `tidal://` filters (switch = Preferences "Handle TIDAL links"), paste or submit of a link in Search. All routes run on the Android emulator. Open: https links open in the browser unless the user picks the app (App Links cannot be verified for `tidal.com`); iOS has only the `tidal://` scheme (no universal link: needs an association file on tidal.com). iOS routing was broken: the old hook read `global.SceneDelegate` at bootstrap, before the first scene exists, so it never installed. Now `linkHandler.ios.ts` `listenForLinks` hooks the `sceneWillConnect` event: it patches `sceneOpenURLContexts` on the delegate's prototype and reads the cold start url from `connectionOptions.URLContexts`; urls wait in `core/tidal/linkQueue.ts` (unit tested) until the first page is displayed, then go to `handleLoginCallback` or `handleIncomingUrl`. Not run on iOS (no simulator): verify with `xcrun simctl openurl booted tidal://album/<id>` warm and cold | H | - |

### Q. Now playing and notifications

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| Q1 | System now-playing + remote commands (play, pause, next, previous, seek, shuffle, repeat) | `TS/Helpers/NowPlayingController.swift`, `NowPlayingInfoBuilder.swift` | DONE | `services/player/android/*` (MediaStyle notification), `NowPlayingPublisher.ios.ts`; written, not run | H | - |
| Q2 | Like / dislike remote command toggles favourite | `NowPlayingController` likeCommand | DONE (Android written, iOS written) | `createCurrentLike` shares the heart between Now playing and the remotes; Android: notification action + `like` custom action of the session; iOS: `likeCommand` / `dislikeCommand`. Not tapped from the notification on device | M | - |
| Q3 | Skip ±15 s remote commands | `NowPlayingController` | DONE (written) | Android fast forward / rewind keys and session actions step 15 s; iOS `skipForwardCommand` / `skipBackwardCommand` with `[15]`. Unverified on iOS: with both enabled the lock screen may show skip instead of next / previous | L | - |
| Q4 | Artwork + tint | `NowPlayingAmbient.swift` | DONE | `player/coverTint.ts`, notification artwork | H | - |
| Q5 | Scrobbling (ListenBrainz) | `Lib/ListenBrainz.swift`, `PlayTracker.swift`, `Helpers/Scrobbler.swift` | DONE | `core/scrobble/*` (rules, outbox, custom server) | H | - |
| Q6 | Handoff, Dock, status-bar menu | `TidalSwiftApp.swift` | N/A | - | N/A | - |
| Q7 | Android Auto / Bluetooth browse tree | not in TidalSwift | N/A (beyond, open) | ROADMAP "open" | M | L |

### R. Misc

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| R1 | Error states with Try again, loading spinner | `*View.swift` "Couldn't Load …" | DONE | `EmptyState` retry, `Callout` | H | - |
| R2 | Toast feedback | `TS/Partial Views/Toast.swift` | DONE | `showToast` | H | - |
| R3 | Dark mode | README | DONE | tokens, verified light / dark | H | - |
| R4 | In-app update check, changelog | `TidalSwiftApp.swift` | N/A | store updates | N/A | - |
| R5 | Settings window, menu bar, keyboard shortcuts, Cmd+F, windows | `TidalSwiftApp.swift`, `SettingsWindow.swift`, `KeyboardGuard.swift` | N/A | - | N/A | - |
| R6 | Resizable split, sidebar layout modes | `LayoutMode.swift`, `ResizableSplit.swift` | N/A | phone layout; tablet / foldable layout not planned | L | - |
| R7 | Preferences (display, general, library, quality, ListenBrainz, blocked content) | `TS/Preferences/*` | see "Preferences" section | - | - | - |

## Features: counts

Re-audit 2026-12-30 (after the browse / credits / links / offline / blocking / preferences batch). Rows counted by the first word of the Status column.

| Status | Rows |
|---|---|
| DONE (incl. 4 beyond TidalSwift: B5 E16 F7 G15) | 123 |
| PARTIAL | 7 |
| MISSING | 4 |
| N/A (desktop only, or nothing to match in TidalSwift) | 18 |
| Cross-reference to the Preferences section (R7) | 1 |
| Total rows | 153 |

Before this re-audit the table had 116 DONE / 9 PARTIAL / 5 MISSING / 16 N/A / 1 cross-reference over 147 rows, and the counts block here still said 68 / 21 / 41 / 16 (never refreshed). Mobile applicable rows = 153 - 18 N/A - 1 cross-reference - 4 beyond = 130: 119 DONE (92 %), 7 PARTIAL, 4 MISSING. Changes: C10 G12 (block) H7 (profiles = favourite artists) MISSING to DONE, A5 E12 J4 L3 PARTIAL / MISSING to DONE, A10 DONE to PARTIAL (pull to refresh only on Artist and Album), 6 new rows (A12 C13 I2 M14 N17 O8).

PARTIAL: A10 B3 B4 E8 I1 M11 P2.
MISSING: A12 C13 N13 N17.

### Verification debt (DONE does not mean seen on a device)

- Node only (vitest, never run on a device): C10 G12 (block), C11 M2 (download all albums), G4 G6 (menu favourite, per-artist go to), M8 (re-download), M5 resync, N14 Atmos (and the Preferences Atmos rows, nothing Atmos played), N16 queue restore, A5 remote paging, A4 feed fallback, E9 (queue to playlist), E6 (drag reorder), Q2 Q3 (remote like, skip 15 s).
- Written, partly seen: A2 highlight module shape, A6 Search start genre tile, A9 magazine cards, E10 heart tap on a playlist page, E12 Updated / Public, O1 (a real PKCE login never completed), O3 (a real token never tried), O6 (dialog seen up to Cancel), M1 native tag step re-run pending, M11 (not proven that ExoPlayer hits the warmed HTTP cache).
- iOS (pass of 2026-12-31): `ns prepare ios` runs, the app compiles and links for the iOS simulator (`xcodebuild`, arm64 + x86_64) except `LaunchScreen.storyboard`, whose `ibtool` step hangs because CoreSimulatorService was wedged on the machine; nothing was installed or run on a simulator. Every iOS path stays "type-correct, unverified": N6 gapless, N11 output picker, Q1 `MPNowPlayingInfoCenter` / remote commands, Q2 Q3 (lock screen may show skip instead of next / previous), O1 `ASWebAuthenticationSession`, P2 `tidal://` routing and cold start (fixed in code, see P2), I1 `VideoView.ios.ts` (`AVPlayerLayer`), lyrics blur, Preferences "Handle TIDAL links", `NowPlayingPublisher.ios.ts`. See ROADMAP "iOS pass".

## Features: what is still missing

| Rank | Gap | IDs | Eff | WP |
|---|---|---|---|---|
| 1 | Pull to refresh on every list page | A10 | S | 1 |
| 2 | Staff picks / Uploads tabs of the Tidal home | A12 | S | 1 |
| 3 | Filter and sort inside Playlist, Downloads | B3 B4 | S | 2 |
| 4 | Artist Play next / Add to queue, video to playlist | C13 E8 | S | 3 |
| 5 | Video quality, full screen, PiP | I1 | M | 4 |
| 6 | Tidal links on iOS (universal link, cold start), quick quality switch, iOS device pass | P2 N17 | M | 5 |
| 7 | View history of opened pages | N13 | S | 1 |
| 8 | Whole-track disk cache with LRU (plugin) | M11 | L | blocked |

### Work packages (parallel, disjoint files)

Rule: a package owns the files listed and mounts into a shared screen only with a 1-5 line edit. Endpoint code goes in the package's own `sources/tidal/<topic>.ts`; `client.ts`, `TidalSource.ts`, `core/source.ts` are not touched.

**WP1 Browse tabs, refresh, view history** (A10 A12 N13). Owns `components/HomePage.svelte`, `components/home/*`, `components/browse/*`, `components/LibraryPage.svelte`, `components/search/SearchStart.svelte`. A12: Staff picks and Uploads next to "For you" on the Tidal part of Home: a segmented control or two Chips that call `openTidalHome('editorial' | 'uploads', title)` (already in `browse/navigation.ts`; `pages.ts` `homeFeed` takes the slug and paginates by cursor). A10: wrap Home, Library, `PageScreen`, `FeedScreen` in `uirefreshlayout` as `AlbumPage.svelte` / `ArtistPage.svelte` do, each reloading its own sections (Library: sync now + reload). N13: a short "Recently opened" list (page kind + id + title, last 50, persisted in a new `services/library/viewHistory.ts` + one migration or ApplicationSettings) recorded from `openEntity` / `navigation.ts`, shown as a list page from the Home header next to Recently played; low value, drop first if time is short.

**WP2 Filter and sort in detail lists** (B3 B4, plus A10 for these pages). Owns `components/PlaylistPage.svelte`, `components/DownloadsPage.svelte`, `components/detail/ListHeader.svelte`, `components/library/SortSheet.svelte`, `core/library/query.ts`. Reuse `matchesText` and the sort sheet pattern of `LibraryPage` for a filter field and a sort (title, artist, album, date added, duration; custom order stays the default and disables drag when another sort is active) on the playlist page, and for the Downloads list (date added, title, artist, album as TidalSwift `DownloadsView`). Add pull to refresh to both pages. No other file.

**WP3 Menus and playlists** (C13 E8). Owns `components/common/entityMenu.ts`, `components/menus/AddToPlaylistSheet.svelte`, `components/menus/addToPlaylist.ts`, `components/video/videoMenu.ts`, `services/library/*`. C13: Play next / Add to queue in the artist menu (top tracks of the artist, `hub.artist`, same source as `playTracks`; unit test in `entityMenu.test.ts`). E8: "Add to playlist" for a video: `PlaylistEditing.addTracks` takes item ids, check on a real playlist that Tidal accepts a video id on `playlists/{id}/items`, then extend `addToTidalPlaylist` and the sheet to accept a `Video`. Local playlists keep rejecting videos.

**WP4 Video playback** (I1). Owns `components/video/*` (except `videoMenu.ts`), `sources/tidal/videos.ts`, `services/video/*`, and the single `android:supportsPictureInPicture` line of `AndroidManifest.xml`. Quality picker (`videoquality` LOW / MEDIUM / HIGH of `videos/{id}/playbackinfo`, persisted, default HIGH), full screen with landscape (hide the system bars, keep the 250 ms poll), PiP on Android (`enterPictureInPictureMode` on leave while playing, pause on the way out of PiP when dismissed). Technical base from the spike: Android `VideoView.android.ts` is its own Media3 `ExoPlayer` on a `TextureView` (the Media3 `Player.Listener` proxy never fires: poll), iOS `VideoView.ios.ts` is `AVPlayer` + `AVPlayerLayer`, the screen pauses the audio player on entry and resumes it only if it paused it. Verify the picker and full screen on the emulator; iOS stays unverified.

**WP5 iOS pass and Tidal links** (P2 N17, and every iOS-unverified line). Owns `services/tidal/linkHandler.ios.ts`, `services/tidal/TidalLoginService.ts`, `App_Resources/iOS/*`, `services/player/*.ios.ts`, `components/player/NowPlaying.svelte` (one button). P2: iOS cold start from `tidal://` (queue the URL until the app is ready, route through `tidalLinks.ts`), an associated domain for `tidal.com` is out of reach (it needs Tidal's own association file): keep the scheme, Android: nothing left except the user choosing the app for https. N17: a Quality row in the Now playing "..." menu that opens the existing quality option sheet (`settings/pickQuality.ts`) for the current network and applies from the next track. iOS: run `ns prepare ios`, then on a simulator: gapless, output picker, lock screen commands (like, skip 15 s vs next / previous), Tidal login, video, lyrics; list what fails in ROADMAP. Needs a Mac with Xcode and a signed-in Tidal account.

**Blocked on the plugin** (M11): the whole-track LRU byte cache needs Media3 `SimpleCache` and a prefetch hook in `@nativescript-community/audio-stream` (`docs/AUDIO_PLUGIN_GAPS.md`). App side is done (`StreamPrefetcher`, `cacheSizeMb` for the HTTP cache). Crossfade and equaliser (N8) are in the same gap list and are not TidalSwift features.

Conflicts to watch: `LibraryPage.svelte` (WP1 only), `PlaylistPage.svelte` (WP2 only), `entityMenu.ts` (WP3 only), `AndroidManifest.xml` (WP4 PiP line, WP5 none), `NowPlaying.svelte` (WP5 one button).
