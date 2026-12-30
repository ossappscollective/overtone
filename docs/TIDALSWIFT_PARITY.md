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

Audit date 2026-12-30, read-only. Method: TidalSwift screens, menus, `Player.swift`, `TidalSwiftApp.swift` commands and the `TidalSwiftLib` Session endpoints enumerated, each one grepped in `app/` and `docs/ROADMAP.md`.

Refs: `TS/` = `TidalSwift/TidalSwift/` (views), `Lib/` = `TidalSwift/TidalSwiftLib/Sources/TidalSwiftLib/`. App paths are relative to `app/`.
Status: DONE = in the app (may be "written, not run on device" per ROADMAP) · PARTIAL · MISSING · N/A = desktop only or not a TidalSwift feature. Mobile: H(igh) / M / L / N/A. Effort: S (<1 d) / M (1-3 d) / L (>3 d).
Wiring note: all Tidal HTTP goes through `sources/tidal/client.ts` (`TidalClient.v1/openApi` private helpers); every MISSING API row needs those opened up once (see WP0).

### A. Browse, home, explore

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| A1 | Music tab = Tidal v2 home feed (editorial shelves, per-user modules) | `TS/Detail Views/MusicView.swift`, `Lib/Session/Search.swift` `homeFeed`, `homeFeedViewAll` | DONE | Home "From Tidal" section = first 4 shelves of v2 `home/feed/static` (`sources/tidal/pages.ts` `homeFeed`, `components/home/TidalSection.svelte`), header opens the whole feed (`PageScreen`, cursor paging). Seen on device (Android, light). Staff picks / Uploads slugs are supported by `homeFeed(slug)` but have no tab yet | H | M |
| A2 | Generic page renderer for Tidal `pages/*` modules (album/artist/track/playlist/video/mix lists, featured promotions, page links, highlight, text block) | `TS/Partial Views/PageCardDispatch.swift`, `ModuleCardDispatch.swift`, `Detail Views/PageView.swift`, `Lib/Codables/Page.swift` | DONE | `pages.ts` `parsePage` / `loadPage` + `components/browse/{ModuleView,PageScreen}.svelte`: albums, artists, playlists, mixes, songs, mixed lists, promotions, link tiles and clouds, highlight, text block. Seen on device with real v1 (explore, genre page) and v2 (home feed) answers. Video lists are parsed but not drawn (no video screen yet); highlight module shape not seen live | H | L |
| A3 | Explore hub (`pages/explore`) | `TS/Detail Views/ExploreView.swift`, `RefreshExplore.swift` | DONE | `loadExplore` (`pages/explore` + `moods` + `promotions`), `openExplore()`, Home header button and Search start chip. Seen on device | M | M (needs A2) |
| A4 | Feed: new releases from followed artists | `TS/Detail Views/FeedView.swift`, `Lib/Session/FeedActivities.swift` `feedActivities` | DONE | `sources/tidal/feed.ts` `loadFeed` (`v2/feed/activities`, fallback to latest releases of followed artists), `components/browse/FeedScreen.svelte`, Home header bell and Search start chip. Seen on device (real NEW_HISTORY_MIX entries); the fallback is tested in node only | M | M |
| A5 | "View all" paged lists with columns (title/artist/album/BPM/key/time), Load more | `TS/Detail Views/ViewAllPage.swift`, `Lib/Session/Search.swift` `pagedList` | PARTIAL | `SeeAllPage` `remote` mode pages any `pages/data/...`, `genres/...` or v2 view-all list 50 at a time with "Load more" (`loadBatch`). Written and node-tested, not seen on device. No column table (title / artist / album / BPM / key / time) yet: rows are `EntityRow` | M | S (with A2) |
| A6 | Genres browse: list, then genre tracks / albums / playlists | `Lib/Session/Featured.swift` `genres`, `genreTracks`, `genreAlbums`, `genrePlaylists` | DONE | Genre tile opens `genrePage` (playlists, albums, songs of `genres/<path>/...`, each with View all) via `openGenre`; a name Tidal does not list still searches. Explore's own genre chips open `pages/genre_*` (seen on device). The Search start tile path itself not seen on device | H | S |
| A7 | Moods list + mood playlists | `Lib/Session/Featured.swift` `moods`, `moodPlaylists` | DONE | `moods` + `moods/<path>/playlists` list; Explore keeps Tidal's own "Moods & Activities" cloud (seen) and adds a Moods row when the page has none | M | S |
| A8 | Featured items | `Lib/Session/Featured.swift` `featured` | DONE | `featured` (`promotions`) as a "Featured" promotions rail at the top of Explore; seen on device (EXTURL items toast "opens in a browser") | L | S |
| A9 | Magazine cards | `TS/Grid Items/MagazineGridItem.swift` | DONE | v2 `MAGAZINE` items and v1 promotions are `Promotion` cards (square `MixCard`, title over the image); magazine cards not seen live in the home feed answer | L | S |
| A10 | Pull to refresh / per-view refresh | `TS/Helpers/View Refreshing/*` | DONE | pull to refresh on artist / album / home pages (ROADMAP UI) | H | - |
| A11 | Back / forward history, Cmd+[ / ] | `TidalSwiftApp.swift` `CommandGroup(after: .toolbar)` | N/A | system back + `goBack()` | N/A | - |

### B. Search

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| B1 | Search artists / albums / tracks / playlists | `TS/Grids/SearchView.swift`, `Lib/Session/Search.swift` `search` | DONE | `components/SearchPage.svelte`, `search/SearchResults.svelte` (merged with YouTube + local, beyond) | H | - |
| B2 | Search videos section | `SearchView.swift` "Videos" | DONE (Android verified) | `components/video/VideoSearchSection.svelte` (mounted at the end of `SearchResults.svelte`, own debounced `search/?types=VIDEOS`, Tidal scopes only), `sources/tidal/videos.ts` `searchVideos` | H | - |
| B3 | Filter field inside lists | `TS/Partial Views/FilterField.swift` | PARTIAL | text filter field in every Library list (`LibraryPage.svelte` `uisearchbar`, `matchesText` in `core/library/query.ts`: all words, case and accent blind; title, artists, album, owner, description); none yet inside a playlist / album / downloads page. Verified on device (Android) | M | S |
| B4 | Sort menus (title, artists, date added, release date, popularity, duration, type, created, last updated) | `TS/Partial Views/SortMenu.swift`, `Helpers/SortingState.swift` | PARTIAL | Library sorts now: recently added, title, artist, release date, most played, duration, created, last updated (`sortsFor(category)` hides the ones a list has no data for, `effectiveSort` falls back); no popularity / type; sorts inside a playlist page not done. Written + unit tested, sort sheet not seen on device | M | S |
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
| C10 | Block / unblock artist | `ArtistContextMenu`, `Player.block` | MISSING | no block list anywhere in `app/` | M | M (see G12) |
| C11 | Download all albums of the artist | `ArtistContextMenu` "Download all Albums" | DONE (unit tested, not run on device) | artist menu "Download all albums": albums + singles (not appearances) of `hub.artist`, tracks of each album, one `downloads.enqueue` | M | S |
| C12 | Share artist | `ArtistView` Share | DONE | `components/menus/shareLink.ts` | H | - |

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
| E8 | Add whole album / playlist / mix / video to a playlist | `AlbumContextMenu`, `PlaylistContextMenu`, `MixContextMenu`, `VideoContextMenu` "Add to Playlist …" | PARTIAL | albums and playlists (and mixes, they are playlists) have "Add to playlist" in `entityMenu.ts` (unit tested); video entity is WP4 | M | S |
| E9 | Add the queue to a playlist | `TidalSwiftApp.swift` "Add Queue to Playlist" | DONE (not run on device) | Queue sheet "To playlist" opens `QueuePlaylistSheet.svelte` (own and Tidal-owned playlists + New playlist), calls `addQueueToPlaylist` / `addQueueMessage` of `services/library`. Written, not run on device (see WP5 note) | H | - |
| E10 | Favourite (follow) someone else's playlist | `Lib/Favorites.swift` `addPlaylist` / `removePlaylist`, `PlaylistContextMenu` | DONE | heart on a Tidal playlist page = follow / unfollow (`setFollowed`, `core/library/CollectionFollows.ts`: local first, `collection_follow` table, sent by `CollectionSync`, retried with backoff, imported / mirrored at start and by Sync now; `sources/tidal/collection.ts` `favorites/playlists`). Real API checked: unfollow then re-follow, account re-fetched each time. Heart tap itself seen only on a mix | H | S |
| E11 | Playlist mosaic cover | `PlaylistMosaicImage.swift`, `playlistArtworkTiles` | DONE | `components/common/PlaylistCollage.svelte` | H | - |
| E12 | Created / updated dates, creator, public flag | `PlaylistView.swift` line 138, `HomeFeed.swift` `publicPlaylist` | PARTIAL | playlist page shows Public / Private, description, `Created` / `Updated` dates (`mapPlaylist` keeps `created`, `lastUpdated`, `duration`, `publicPlaylist`; `playlistMeta.ts`); creator was already shown. Created date + Private seen on device; Updated / Public not seen | L | S |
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
| G12 | Block / unblock track and artist (skipped by player, autoplay, shuffle) | `TrackContextMenu` lines 237-241, `Player.isBlocked`, `Player.block`, `PlayerInfoView` `BlockButton` | MISSING | no block store; `PlayerController` skips only unplayable tracks | M | M |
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
| H7 | Profiles (followed profiles) | `TS/Top-Level Views/CollectionScreens.swift`, `RefreshCollectionProfiles.swift` | MISSING | not done in WP3 (low value, needs a profile page): no endpoint ported | L | M |
| H8 | Purchases | `TopDetailView.swift` "Coming soon" | N/A | - | - | - |
| H9 | Server-side order (`order`, `orderDirection`) for favourites | `Favorites.swift` | N/A | sorting is local (B4) | - | - |
| H10 | "Downloaded only" filter | README Offline | DONE | `LibraryPage.svelte` chip | H | - |
| H11 | Offline overview screens (Offline Albums / Playlists / Tracks) | `TS/Top-Level Views/OfflineOverviews.swift` | DONE | `components/DownloadsPage.svelte` + Library chip | H | - |

### I. Videos

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| I1 | Video entity, grid, page, playback (HLS), quality, context menu, favourite, artist videos, search | `TS/Grids/VideoGrid.swift`, `Grid Items/VideoGridItem.swift`, `Extra Views/VideoPlayerController.swift`, `Context Menus/VideoContextMenu.swift`, `Lib/Session/Video.swift` `video`, `ContentUrls.swift` `videoUrl` | PARTIAL (Android verified, iOS unverified) | `Video` in `core/model/types.ts` (not in `Entity`), `sources/tidal/videos.ts`, `components/video/*`. Missing: quality choice (always `videoquality=HIGH`), full screen / landscape, PiP, add video to playlist (E8) | M | S |

### J. Lyrics

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| J1 | Synced + plain lyrics (Tidal) | `Lib/Session/Lyrics.swift` `trackLyrics`, `TS/Extra Views/LyricsContentView.swift` | DONE | `core/lyrics/providers.ts`, `components/player/Lyrics.svelte`, verified live | H | - |
| J2 | LRCLIB fallback, best match by duration | `Lyrics.swift` `lrclibLyrics`, `bestLRCLIBMatch`, `LRCParser` | DONE | `core/lyrics/LyricsService.ts`, `lrc.ts` | H | - |
| J3 | Lyrics panel / overlay window | `LyricsPanel.swift`, `LyricsOverlay.swift` | N/A | second page of the Now playing pager (beyond: tap to seek, blur, share) | N/A | - |
| J4 | Lyrics display settings (size, etc.) | `TS/Helpers/LyricsSettings.swift` | PARTIAL | "Aa" button per ROADMAP; no persisted setting checked | L | S |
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
| L3 | Info sheet (track / album technical info) | `TS/Extra Views/InfoSheetView.swift` | MISSING | quality pill only (`common/QualityPill.svelte`) | L | S |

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
| N13 | View history (recently opened pages) | `TS/Extra Views/ViewHistoryView.swift` | MISSING | none | L | S |
| N14 | Dolby Atmos playback | README Audio quality | DONE (logic, not heard) | `TidalSource.resolveStream` asks `EAC3_JOC` first when the track has the tag, "Prefer Dolby Atmos" is on and the ceiling is High or more, falls back to the stereo ladder on a refusal (tests in `preferences.test.ts`). Not verified on a device: needs an Atmos track and a decoder | M | - |
| N15 | Mini player window, volume keys, menu bar, Touch Bar, shortcuts | `MiniplayerWindowController`, `TouchBarView`, `TidalSwiftApp.swift` | N/A | mini player bar exists (`player/MiniPlayer.svelte`) | N/A | - |
| N16 | Queue persisted across launches | AppModel save loop | DONE (written, verified in node) | The table existed but nothing wrote it. `core/queue/QueueStateStore.ts` (tested on sqlite), `services/player/queuePersistence.ts` saves the queue 1.5 s after a change and every 15 s while playing, `PlayerController.restore` brings it back paused at its second; the first play loads the track | H | - |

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

### P. Sharing and links

| ID | Feature | TidalSwift | Status | This app | Mobile | Eff |
|---|---|---|---|---|---|---|
| P1 | Share / copy URL of track, album, artist, playlist | `*ContextMenu` "Share", "Copy URL" | DONE | `menus/shareLink.ts`, `services/share.ts` | H | - |
| P2 | Open Tidal links in the app (`tidal.com/browse/...`, `tidal://track/...`) | `Lib/TidalLink.swift`, `TidalLinkHandling.swift`, `TS/Helpers/TidalLinks.swift` | PARTIAL | `core/tidal/links.ts` (track, album, artist, playlist, mix, video; `findTidalLink` in a shared text), `services/tidal/tidalLinks.ts` routes them, activity-alias with the https and `tidal://` filters, paste or submit of a link in Search. All routes run on the Android emulator. https links open in the browser unless the app is chosen (App Links cannot be verified for `tidal.com`); iOS: only the `tidal://` scheme (a universal link needs an association file on tidal.com), cold start from a link not handled | H | - |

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

| Status | Rows |
|---|---|
| DONE (incl. 4 beyond TidalSwift: B5 E16 F7 G15) | 68 |
| PARTIAL | 21 |
| MISSING | 41 (about 30 distinct gaps: credits G8/K1/D4/K2, cover viewer G9/D6/C9, download-all C11/M2, video B2/C3/H6/I1 count once each row) |
| N/A (desktop only, or not a TidalSwift feature) | 16 |
| Cross-reference to the Preferences section (R7) | 1 |
| Total rows | 147 |

Parity of what applies to mobile: 68 of 130 rows (52 %) DONE, 21 PARTIAL, 41 MISSING.

In flight at audit time (uncommitted work of another agent, not counted as DONE): `app/core/content/` (block list + explicit filter, tested: core of G12 / C10, no UI or player hook yet), `app/core/tidal/links.ts` (Tidal link parser: core of P2, no intent filter or routing yet), `app/core/tidal/audioMeta.ts`. WP2 and WP5 below build on these instead of restarting.

PARTIAL: A1 A5 A6 B3 B4 E2 E3 E8 E12 F2 G4 G6 H4 H5 J4 M5 M9 M11 N7 N14 O6.
MISSING: A2 A3 A4 A7 A8 A9 B2 C2 C3 C7 C9 C10 C11 D4 D6 E9 E10 F4 F5 G8 G9 G12 H6 H7 I1 K1 K2 L3 M2 M4 M8 M12 N4 N5 N13 O3 O5 O7 P2 Q2 Q3.

## Features: prioritised gaps

Order = mobile value over effort. Cross-package rule: a package adds new files and only mounts into shared screens with a 1-5 line edit; shared files have one owner (below).

| Rank | Gap | IDs | Eff | WP |
|---|---|---|---|---|
| 1 | Open Tidal / share links in the app | P2 | M | 5 |
| 2 | Tidal v2 home feed + page renderer (Explore, genre / mood pages, View all) | A1 A2 A3 A5 A6 A7 | L | 1 |
| 3 | Credits (track + album) | K1 K2 G8 D4 | M | 2 |
| 4 | Videos end to end | I1 B2 C3 H6 E8 | L | 4 |
| 5 | Block track / artist | G12 C10 | M | 2 |
| 6 | Follow Tidal playlists, save mixes, create / edit with description, add playlist or queue to a playlist | E2 E3 E8 E9 E10 F2 H4 H5 | M | 3 |
| 7 | Auto-offline for liked songs, playlist resync, disk cache + prefetch depth | M4 M5 M11 | M | 6 |
| 8 | Similar-tracks panel, track mix, artist mix | F4 F5 C7 | M | 2 |
| 9 | Feed of new releases | A4 | M | 1 |
| 10 | Queue clear, pause after current, normalisation setting wired, like / skip remote commands | N4 N5 N7 Q2 Q3 | S | 5 |
| 11 | Per-artist go-to, appearances rail, download all albums, cover viewer | G6 C2 C11 D6 C9 | S | 2 |
| 12 | Account info, logout + remove downloads, manual token | O3 O5 O6 O7 M9 M12 | S | 6 |

### Work packages (parallel, disjoint files)

**WP0 (prerequisite, 1 h, do first by whoever starts)**: make `TidalClient.v1`, `v2`/`openApi` helpers public and expose `TidalSource.client` (`sources/tidal/client.ts`, `TidalSource.ts`). After it, every package adds endpoint code in its own new `sources/tidal/<topic>.ts` (the `mixes.ts` / `similar.ts` pattern: pure parser + a function taking the client) and never edits `client.ts`, `TidalSource.ts` or `core/source.ts` again.

**WP1 Browse and discovery** (A1 A2 A3 A4 A5 A6 A7 A8 A9). Port `Session.homeFeed`, `page(path:)`, `pagedList`, `featured`, `moods`, `genreTracks/Albums/Playlists` and `feedActivities` into new `sources/tidal/pages.ts`, `feed.ts`; build a module renderer over the existing card components (`components/browse/*`, new): track / album / artist / playlist / mix lists, featured promotions, page links, text block. Mount a "From Tidal" section on Home and an Explore + Feed entry, make the genre tile open a genre page, and let `SeeAllPage` page remotely. Owns: `components/HomePage.svelte`, `components/home/*`, `components/SeeAllPage.svelte`, `components/search/SearchStart.svelte`, new `components/browse/*`, new `sources/tidal/pages.ts`. Does not touch `entityMenu.ts`, `ArtistPage`, `LibraryPage`. Fixtures: capture one real page JSON per module type for node tests.

**WP2 Details, credits, menus** (K1 K2 D4 G8 G4 G6 G12 C10 C2 C7 C9 C11 D6 F4 F5 E8 M2). One owner for `components/common/entityMenu.ts`, `components/menus/*`, `ArtistPage.svelte`, `AlbumPage.svelte`, `components/ArtistAboutPage.svelte`. New: `sources/tidal/credits.ts` (`tracks/{id}/credits`, `albums/{id}/credits`) + `components/detail/CreditsPage.svelte`; block list (new SQLite migration, `core/library/BlockStore.ts`, a `PlayerController` filter hook for skip / autoplay / shuffle, menu items Block / Unblock; the management list lives in the Preferences section's Blocked content, coordinate the store API); similar-tracks sheet from Now playing (`components/player/SimilarSheet.svelte`, `sources/tidal/similarTracks.ts`, `trackSimilar`, `trackMixesRadio`, artist mix); Go to artist per artist; appearances rail; "Download all albums"; cover / picture full-screen viewer (`components/common/ImageViewer.svelte`); "Add to playlist" for playlists and albums. Edits to `NowPlaying.svelte` limited to one menu entry that opens the sheet.

**WP3 Library, playlists, favourites** (E2 E3 E9 E10 E12 F2 H4 H5 H7 B3 B4). Owns `LibraryPage.svelte`, `components/library/*`, `PlaylistPage.svelte`, `services/library/*`, `core/library/*`. Add `playlist` (and `mix`) to the Tidal favourite sync (`favorites/playlists`, `collectionMixes` add / remove) via a new `sources/tidal/collection.ts`; follow button on the playlist page; Mixes segment in Library; create / edit sheet with title + description (new `components/library/PlaylistEditSheet.svelte`); text filter field and the missing sorts (duration, created, updated); "Add queue to playlist" as a function exported from `services/library` that WP5 mounts in the queue sheet; profiles list last (low value). Does not touch `entityMenu.ts` (WP2).

**WP4 Videos** (I1 B2 C3 H6 + video rows of E8). Self-contained vertical: `Video` entity in `core/model/types.ts` (add-only), `sources/tidal/videos.ts` (`videos/{id}`, `videoUrl`, favourites `videos`, artist videos, search), a video player screen (`components/video/VideoPlayerPage.svelte`; native view via the platform video widget, pause the audio engine while it plays, resume on exit, system PiP where available), video grid / rail components, Library "Videos" segment mount (3 lines), Search "Videos" section mount (3 lines in `SearchResults.svelte`), artist Videos rail (3 lines in `ArtistPage.svelte`, rebase on WP2). Owns `components/video/*`, `sources/tidal/videos.ts`. Biggest unknown: native HLS video playback in NativeScript (the audio engine is audio only); spike it first (1 day), Android Media3 `PlayerView` and iOS `AVPlayerViewController`.

**WP4 spike result (2026-12-30).** Native HLS video works with no plugin change and no new dependency.
- **Android**: `@nativescript-community/audio-stream` already bundles `media3-exoplayer` + `-exoplayer-hls` (not `media3-ui`, so no `PlayerView`). `components/video/VideoView.android.ts` creates its own `ExoPlayer` and draws it on a plain `android.view.TextureView` (`setVideoTextureView`); the only app change is `android.view:TextureView` in `App_Resources/Android/native-api-usage.json` (the Media3 classes come through the plugin's own usage list). Seen playing on `Medium_Phone_2`: Tidal `playbackinfo` manifest, HLS master, picture and sound, pause / resume, seek, 10 s skip. As with the audio player the Media3 `Player.Listener` proxy never fires, so the view is polled (250 ms) by the screen.
- **iOS** (written, never run): `VideoView.ios.ts` is an `AVPlayer` in an `AVPlayerLayer` on a `UIView` (frame set in `onLayout`), state from `timeControlStatus` / `AVPlayerItemStatus`, end from `AVPlayerItemDidPlayToEndTimeNotification`. `AVPlayerViewController` was not used: the screen draws its own controls so both platforms share one layout. `QuartzCore` typings added to `typings/references.d.ts`.
- **Audio engine**: the video screen pauses the audio player when it opens (`player.pause()`, only if it was `playing`) and resumes it on the way out only if the screen paused it and the player is still `paused` (a track chosen meanwhile stays). Verified in the engine log: `paused` on entry, `playing` on back. The video has its own ExoPlayer (movie audio attributes, audio focus) and is released with the screen, so nothing leaks into the queue or the media session. The app going to the background pauses the video, it does not resume by itself.
- **Not done**: quality picker (HIGH only), full screen / landscape, system PiP (needs `android:supportsPictureInPicture` on the activity, WP5 owns the manifest), background audio of a video, add video to a playlist (E8), no board in `docs/design` for the player: the screen extends Now playing (title / artist type, heart, `SeekBar`) with a 16:9 black stage.
- Quirk to know: favourites need `userId`, which `TidalClient` keeps private, so `videos.ts` functions take it as an argument (`tidalAuth.session.userId` in `services/video/videos.ts`).

**WP5 Player behaviour and links** (P2 N4 N5 N7 N8 Q2 Q3 N14 N16 verify). Owns `core/player/*`, `core/queue/*`, `services/player/*`, `components/player/*` (except the one WP2 menu line), `App_Resources/**` manifest / plist. P2: parse `https://tidal.com/browse/{track|album|artist|playlist|mix}/..` and `tidal://` (new `services/links/tidalLink.ts`, tested), Android App Links intent filter and iOS associated domain / `onOpenURL`, route to `goTo`; also accept the same links in the Search field (paste). Queue: Clear, "Add queue to playlist" button (calls WP3 export), Pause after current (flag in `PlayerController`, honoured in `advance`). Wire the Normalisation setting (Off / Track / Album) to `setReplayGain` with the album gain; decide crossfade: implement or remove the slider. Register like / skip remote commands in both now-playing publishers. Device-verify gapless and queue restore on iOS.

**WP6 Offline, cache, account** (M4 M5 M8 M9 M11 M12 O3 O5 O6 O7). Owns `core/download/*`, `services/download/*`, `components/DownloadsPage.svelte`, new `components/AccountPage.svelte`, `services/tidal/TidalLoginService.ts`. "Keep my liked songs offline" (subscribe to `LikeSync` changes, download on like, remove on unlike when no other reason keeps the file, Wi-Fi only option), playlist downloads that resync when the remote changes (use the `etag` already stored in `playlist_link`), on-disk stream cache with LRU and prefetch depth (new `services/player/StreamCache` consumed through one `AudioEngine` hook; coordinate with WP5 on that one interface), downloads used-size line and "re-download for the current format", `subscriptionInfo` + `user` into an Account page (name, country, plan, valid until, highest quality; also feeds O7 tier limits), logout dialog with "remove downloads", manual refresh-token entry. The Settings page row that opens Account is a 3-line mount owned by the Preferences agent's file; send them the route name.

Conflicts to watch: `SettingsPage.svelte` (Preferences agent), `entityMenu.ts` (WP2 only), `ArtistPage.svelte` (WP2, then WP4 mount), `core/model/types.ts` (WP4 add-only), `AudioEngine` interface (WP5 owns, WP6 consumes).
