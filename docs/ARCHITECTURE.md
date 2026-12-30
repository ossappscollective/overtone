# Music player — architecture

A NativeScript (svelte 5) player that browses and plays three **sources**, alone or mixed:

| Source | Browse / search | Playback | Offline |
|---|---|---|---|
| `tidal` | v1 API + v2 home feed (port of `TidalSwiftLib`) | HLS manifest (`openapi.tidal.com/v2/trackManifests`), direct `streamUrl` fallback | download = assembled fMP4/FLAC + tags |
| `youtube` | YouTube Music InnerTube (`WEB_REMIX`), port of Musify's `youtube_music_explode_dart` | InnerTube `player` with the `VISIONOS` / `IOS` producer clients, direct audio-only itag | download = best audio-only stream + tags |
| `local` | scan of the device music folders (MediaStore on Android, folder picker / iTunes library on iOS) | file path | already offline |

The app shows each source on its own (`mode: tidal | youtube | local`) or **unified** (`mode: unified`) where the same song / album / artist from several sources is one row carrying small source badges.

## Layers

```
app/
  core/                pure TypeScript, no NativeScript import, tested with vitest in node
    model/             Track, Album, Artist, Playlist, SourceRef, Quality
    match/             normalisation, identity keys, similarity scoring
    unify/             merge + rank across sources, source priority, playback resolution
    db/                SqlPort, migrations (same pattern as coros-oss/app/services/db)
  sources/             one folder per source, each implements the `Source` contract (core/source.ts)
    tidal/             auth (PKCE desktop flow), client, mappers, hls manifest
    youtube/           innertube client, music parsers, player/stream resolver
    local/             scanner, tag reader, MediaStore bridge
  services/            player, queue, downloads, library — NativeScript side
    player/            AudioEngine contract + BgService (MediaSession / MPNowPlayingInfoCenter)
  components/          svelte 5 screens, `ui-native-components` for every control
```

The rule that keeps this testable: **everything under `core/` and every `sources/*/mapper` is pure**. HTTP goes through an injected `HttpPort`, SQL through `SqlPort`. The NativeScript implementations of the ports live next to the services.

## The `Source` contract

Every source maps its API into the same shapes and exposes the same verbs. The UI and the unifier never see a provider type.

```ts
interface Source {
    id: SourceId;                       // 'tidal' | 'youtube' | 'local'
    capabilities: SourceCapabilities;   // similarArtists, radio, lyrics, download, library write, ...
    search(query: string, opts: SearchOptions): Promise<SearchResults>;
    artist(id: string): Promise<ArtistPage>;        // header, top tracks, albums, similar artists
    album(id: string): Promise<AlbumPage>;          // header + tracks
    playlist(id: string): Promise<PlaylistPage>;
    home(): Promise<Shelf[]>;
    radio(seed: EntityRef): Promise<Track[]>;
    resolveStream(track: SourceRef, ctx: StreamContext): Promise<StreamInfo>;   // url, headers, codec, quality, expiresAt
}
```

`StreamInfo.expiresAt` matters: YouTube URLs live about six hours and Tidal HLS manifests shorter, so the queue never stores a URL, only a `SourceRef`, and resolves right before play (and for the prefetched next track).

## Mixing sources

Two different problems, solved separately.

### 1. Identity: when are two items the same thing?

`core/match` computes a **key** per entity. Two entities with the same key are merged in unified mode. Keys, strongest first:

| Entity | Keys (first one both sides have wins) |
|---|---|
| Track | `isrc:<ISRC>` → `mbid:<recording>` → `fp:<title-core>|<primary-artist>|<duration bucket>` |
| Album | `upc:<UPC>` → `mbid:<release-group>` → `fp:<title-core>|<primary-artist>|<track-count>` |
| Artist | `mbid:<artist>` → `name:<normalised name>` (+ discography overlap check before merging two same-name artists) |

`title-core` strips everything that does not change which recording it is: `(feat. …)`, `- Remastered 2011`, `(Deluxe Edition)`, `[Explicit]`, `- Single`, live/acoustic markers are **kept** (a live version is not the studio one). Diacritics and punctuation are folded, `&` = `and`. The duration bucket is ±3 s so a 3:41 and a 3:43 master still match, a 3:41 and a 5:10 extended mix do not.

YouTube Music has no ISRC, so YT items match Tidal / local items through `fp:` and through **bridging**: when a unified view holds a Tidal item and no YT counterpart, and the user enabled YT, a background `bridge()` searches YT with `artist + title`, accepts a hit only when `similarity ≥ 0.85` and the duration is within 3 s (Musify's `searchSong(expectedArtist, expectedTitle)` rule), and stores the result in the `entity_link` table (`confidence`, `manual`). Links are symmetric, cached, and a user can pin or break one by hand.

### 2. Ordering: what is shown first?

- **Search** — each enabled source is queried in parallel with its own timeout (a slow source never blocks the others; its section fills in when it arrives). Results per type are merged with **reciprocal rank fusion**: `score(item) = Σ_sources w_source / (60 + rank_source(item))`. An item present in several sources adds up, so a song found by Tidal and YouTube beats one found only by one. `w_source` comes from the user's priority list (default weights 1.0 / 0.85 / 0.7), and library membership adds a bonus. "Top result" is the best item across types by normalised score.
- **Playback source** — one ordered list per user, `priority = ['local', 'tidal', 'youtube']` by default (local is free, Tidal is lossless). The merged row keeps all its `SourceRef`s sorted by that list; `resolveStream` walks them and falls through on `unavailable | region | login required | resolve failed`. "If Tidal has it show Tidal, else YouTube" is exactly this. Overrides: per entity (long press → "play from…"), and an "offline first" switch that moves `local` and downloaded copies to the top.
- **Artist page** — header from the best-priority source; **discography** = union of albums keyed by the album identity, each with source badges, sorted by release date; **top songs** = RRF of each source's top tracks; **similar artists** = RRF of Tidal `/artists/{id}/similar` and YouTube Music "Fans might also like", merged by artist key; for a **local-only** artist the page first bridges the name to Tidal / YouTube (as above) so the pages exist at all.
- **Album page** — tracks from the best-priority source's tracklist (order, disc numbers); every track keeps the refs of other sources found by key, so a track missing in Tidal (region) still plays from YouTube.
- **Source marker** — `SourceBadge` (T / Y / L, filled when it is the one that will play, outlined when it is a fallback). Single-source modes show no badge.
- **Mode `tidal | youtube | local`** — same screens, `enabledSources = [mode]`, no merging.

## Playback

`AudioEngine` is the one interface the app plays through (`load(stream, {startAt})`, `preloadNext(stream)`, `play/pause/seek`, `onState/onProgress/onEnded/onError`). The implementation is `StreamAudioEngine` over `StreamPlayer` of `@nativescript-community/audio-stream` (a package of the audio repo: Media3 ExoPlayer on Android, AVQueuePlayer on iOS). The history of what the old `audio` player lacked is in [AUDIO_PLUGIN_GAPS.md](AUDIO_PLUGIN_GAPS.md).

**Queue behaviour (WP5).** `PlayQueue.keepCurrent` is "Clear queue" (the playing track stays). `PlayerController.setPauseAfterCurrent` is one shot: it drops the engine preload so no gapless handover happens, and `onTrackEnded` then loads the next track with `autoPlay: false` (reported as started only when played). `core/player/currentLike.ts` is the liked state of the playing track, shared by the Now playing heart and the like button of the notification / lock screen (`NowPlayingInfo.liked`, `RemoteHandler.toggleLike`). Tidal links (`core/tidal/links.ts`: track, album, artist, playlist, mix, video) are routed by `services/tidal/tidalLinks.ts` from the Android activity alias, the iOS `tidal://` scheme and a paste in Search.

**Local copy first.** `MusicHub.resolve` looks for a file of this device before it streams (`core/player/localCopy.ts`, ports backed by `services/player/localCopies.ts`): a finished download of any ref of the song or of its `entity_link` counterparts, then a scanned file that is the same recording (ISRC / MBID, else same folded title and lead artist with lengths within 3 s, the `core/library/identity` rules; live and other cuts do not match). The copy is resolved through `LocalSource.resolveStream`, so a file deleted since indexing falls through to the next copy and then to the stream. `ResolvedPlayback.copy` (`downloaded | library`) feeds the Now playing source line and the notification (`Downloaded · FLAC`). Settings: "Offline first" (`priority.offlineFirst`, default on) is the master switch, `preferLocalLibrary` (default on) allows scanned files that are not downloads. A track with `pinnedSource` ("Play from…") and a retry after the player failed on a copy (`skipLocalCopy`) never take a copy. There is no stream cache in the app, so that step does not exist.

Notification and lock screen artwork: `artworkUrl(track.artwork, 640)` (never `replace('{size}')`: Tidal urls hold two placeholders), fetched through the https plugin (`services/artwork.ts`, 10 s timeout, one retry), scaled to 640 px, set as `ALBUM_ART` / `DISPLAY_ICON` and the large icon, re-rendered when it arrives.

`BgService` is copied from `conty` and generalised: a bound Android service owning a `MediaSessionCompat`, the `MediaStyle` notification (previous / play-pause / next / close, seek position, artwork, shuffle and repeat custom actions), `CustomMediaButtonReceiver` for headset and Bluetooth keys, audio focus + noisy intent handling; on iOS `MPNowPlayingInfoCenter` + `MPRemoteCommandCenter` (including `changePlaybackPositionCommand`) and the `audio` background mode. The queue lives in `PlayQueue` (core, pure), the service only reflects its state.

## Storage

One SQLite file (`@nativescript-community/sqlite-core`, opened like `coros-oss/app/services/db/database.ts`), WAL, forward-only migrations, `PRAGMA user_version`.

| Table | Purpose |
|---|---|
| `local_track` | scanned files: path, tags, duration, mtime, artwork ref |
| `item_cache` | JSON of remote entities (`source`, `kind`, `source_id`, `fetched_at`) for instant back-navigation and offline browse of what was seen |
| `entity_link` | cross-source links (`a_source,a_id,b_source,b_id,kind,confidence,manual`) |
| `library_item` | favourites per source, plus `unified_key` |
| `playlist`, `playlist_item` | user playlists whose items hold any `SourceRef` |
| `download` | `source`, `source_id`, `path`, `codec`, `quality`, `bytes`, `status`, `tags_written` |
| `play_history` | for recents, stats and optional ListenBrainz scrobbling (port of `PlayTracker`) |
| `queue_state` | the queue, its position and context: written by `services/player/queuePersistence.ts` (`core/queue/QueueStateStore`), restored paused on launch (`PlayerController.restore`) |

## Downloads — parity with TidalSwift

The same pipeline for Tidal and YouTube: *resolve best stream under the quality ceiling → download to a temp file (resumable) → write tags and cover (FLAC Vorbis comments, MP4 atoms; port of `FLACTagWriter` / `MP4TagWriter`) → move into the library layout (`LibraryTemplate` port) → record in `download`*. A downloaded copy is just another `SourceRef` (`source: 'local'`, `origin: 'tidal'`), so the playback priority list picks it first when "offline first" is on. Bulk download of an album / playlist / favourites, sync of favourites for offline, per-source quality settings.

## UI

Native components only (`ui-native-components`): `uibottomnavigation` (UITabBarController with Liquid Glass on iOS 26, Material 3 navigation bar on Android), `uitoolbar`, `uisearchbar`, `uibottomsheet` (now-playing queue, context menus via `uimenu`), `uislider`, `uibutton` variants, `uisegmentedbar` for the source-mode switch, `uisurface` for the glass mini-player, `uirefreshlayout`. Lists are `CollectionView` (virtualised). Platform feel:

- **iOS**: glass tab bar with the mini-player as `uibottomaccessory`, large titles, blur backdrops on now-playing, `sys://` SF Symbols.
- **Android**: Material 3 Expressive theme (`Theme.Material3Expressive.DayNight.NoActionBar`), dynamic color, wavy progress for the seek bar, expressive shapes for artwork, predictive back.

Safe areas: Android is edge to edge, `windowInset` (system bars, keyboard at the bottom) is applied once by `components/common/SafeArea.svelte` (top, left, right) and `pageInsets.ts` (bottom: lists draw under the bars with padding, the mini player takes the inset when it shows). iOS leaves `windowInset` at zero: UIKit insets pages, tab bar and toolbar, never hardcode 20 / 44 / 34.
Android has no `uibottomaccessory`: the mini player is the last row of every tab and pushed page. Tab icons are Phosphor glyphs on Android (`font://ph-...`, drawn to a bitmap by the tab strip, which cannot decode vector drawables; `.mpTabIcon` sets 24dp so it is not scaled up; the selected tab swaps to the `ph-fill-` face) and SF Symbols on iOS. Pushed screens are `AppScreen.svelte` (`<appPage>` + native `<appBar>`): the bar owns the top inset, the content grid keeps sides and bottom (`bottom={false}` when a list draws under the gesture area, see `pageInsets.ts`). Lists use one `itemTemplateSelector` template per row kind and `itemIdGenerator` keys from `listKeys.ts`.

## Library data

Stores in `app/core/library` (pure, over `SqlPort`, migration 3 adds the columns and tables), wired to the app database in `app/services/library/index.ts`: screens import from `~/services/library`.

| Need | API |
|---|---|
| Playlists | `playlists` (`PlaylistStore`): `create / update / delete / list / get / entries / add(id, tracks, {allowDuplicates}) → {added, duplicates} / remove(id, positions) / move(id, from, to) / duplicate / listFor(track) → [{playlist, contains}]`. Items are whole `Track`s with `SourceRef`s, never a stream url. `PlaylistInfo` has `cover` (first 4 distinct artworks: the collage), `sources`, `trackCount`, `durationMs`. |
| Add to playlist sheet | `addTargets(await playlists.listFor(track), remotePlaylists)`: own playlists with `contains`, source playlists `readOnly` with `disabledReason`. |
| Unplayable rows | `availabilityOf(track, enabledSources)` → `{playable:true}` or `{playable:false, reason, message}` (the one-line reason). |
| Likes | `favourites` (`FavouritesStore`): `like / unlike / toggle(entity)`, `isLiked(entity)`, `isLikedRef(ref, kind)`, `likedMask(entities)`, `list('track'|'album'|'artist', {sources}) → [{entity, likedAt}]`, `count(kind)`. A like writes one `library_item` row per ref plus its identity; `isLiked` matches by ref, ISRC / UPC / MBID, fingerprint with duration (±3 s) and `entity_link` counterparts, so a Tidal like shows on the same YouTube song and un-liking removes every copy. |
| History | `playHistory` (`PlayHistoryStore`): `record(track, listenedMs)` (counts from 30 s or half of a short track), `recentTracks / recentAlbums / recentArtists(limit)`, `playCounts()` (by song across sources). The player has to call `record`. |
| Recent searches | `recentSearches`: `addQuery`, `addEntity`, `list()` (max 20, newest first, a repeat moves up), `remove(id)`, `clear()`. |
| Library lists | `loadTrackItems() / loadAlbumItems() / loadArtistItems()` give `LibraryItem`s (liked + scanned + downloaded merged, `addedAt`, `playCount`, `downloaded`, `lossless`); `queryLibrary(items, filter)` sorts (`recentlyAdded|title|artist|releaseDate|mostPlayed`) and filters (`sources[]`, `downloadedOnly`, `losslessOnly`); `countLibrary(items, filter)` is the live "Show 342 songs". |
| Home feed | `loadHomeFeed(onUpdate)` → `HomeModel` with `tiles`, `jumpBackIn`, `madeForYou`, `because`, `fromDevice`, each `HomeSection` = `loading|empty|failed|ready` (+ `failedSources`). "My Daily Discovery" (unplayed saved songs, seeded by the day), "My New Arrivals" (library albums released in the last 90 days), "Added this week" are local; a source's own mixes appear only when its `home()` returns playlists. |
| Lyrics | `getLyrics(track, signal)` → `{state: 'synced'|'plain'|'none', lines, provider, failed?}`; `lyricsFooter(lyrics)` is the footer text, `lineIndexAt(lines, positionMs)` the current line, `lyricsUseLrclib` the privacy switch. Tidal (`openapi.tidal.com/v2/tracks/{id}?include=lyrics`) then LRCLIB (`/api/get`, `/api/search`); found lyrics are cached in `lyrics_cache`. |
| Sources | `moveSource(from, to)`, `setSourceEnabled(source, on)`, `enabledSources()`; settings keep `sourceOrder` (all sources) and `disabledSources`, `currentPriority().order` is the enabled ones in order. |

See [ROADMAP.md](ROADMAP.md) for the order of work and its status.

## Local first, mirrored per source

Rule for every user-owned collection (likes, playlists, follows, history): the **local store is the truth**, keyed by song identity (`SourceRef`s + ISRC/MBID/fingerprint through the match layer), never by one source. A source is a mirror that is written to when the entity exists there.

- **Likes**: a like is kept locally whatever the source. It is pushed to every source where the entity has a ref (Tidal today; YouTube Music once a write client exists), through the `like_outbox` (retry, de-dup). An entity with no ref on a source stays local for that source. When a later match finds the song on a source (new ref, catalog change), enqueue the missing push. Pull imports additively and mirrors removals: `remote_favourites` keeps the set the account listed (and accepted from us); an id that was in it and is gone from the next complete fetch is unliked locally, for that source's refs only, and a like that was never synced is kept. A failed, empty or mass-truncated fetch removes nothing. `LikeReconciler` finds the Tidal copy of likes that lack one (ISRC, then title + artist + length within 3 s) and `like_declined` stops an item the user removed at Tidal from being pushed back.
- **Playlists**: local playlists hold mixed-source items. "Export to Tidal / YouTube" creates a linked mirror with the items available there and lists the skipped ones; source playlists can be imported as linked local copies. Tidal playlist writes stay available for playlists that live on Tidal.
- **Follows** (artists, albums): follow on every source that has the artist.
- **History / scrobbles**: recorded locally; submit to ListenBrainz / Last.fm (roadmap), never tied to the playing source.
- **Radio / mixes / autoplay**: seed once, ask every enabled source for similar tracks and merge with the same rank fusion as search.
- **Downloads and local files**: any source's track can be downloaded; playing prefers an offline copy of the same recording (`localCopy`).
