> **Resolved.** These gaps are covered by `StreamPlayer`, in the new package `@nativescript-community/audio-stream` of the audio repo (PR nativescript-community/audio#10; Media3 lives there so `audio` users do not pay for it). `PluginAudioEngine` (the adapter over the old player) was deleted. Kept as history and for the Media3 listener finding below.

# `@nativescript-community/audio` — what the app needs from it

Read from `node_modules/@nativescript-community/audio@6.4.15` (`player.android.js`, `player.ios.js`). The app plays through the `AudioEngine` contract (`app/core/player/AudioEngine.ts`); `PluginAudioEngine` adapts the plugin as it is, so every item below lands in the plugin and only `PluginAudioEngine` changes.

| # | Gap | Today | Why the app needs it |
|---|---|---|---|
| 1 | **Streaming on iOS** | `playFromUrl` downloads the whole file with an `NSURLSession` task, then decodes it with SFBAudioEngine (`player.ios.js` ~l.190–225) | A 60 MB FLAC must start playing in under a second, and seek before it is fully downloaded |
| 2 | **HLS** | Android `MediaPlayer` reads HLS but not fMP4 FLAC/E-AC-3 reliably; iOS none | Tidal's lossless tiers are an HLS master playlist (`trackManifests`, `FLAC` / `FLAC_HIRES` / `EAC3_JOC`) |
| 3 | **Request headers** | none | YouTube streams are tied to the player client's `User-Agent`; Tidal CDN playlists may need one |
| 4 | **Gapless / next-item preload** | one `MediaPlayer` / one decoder, `reset()` on every track | Albums and live recordings must not gap; the queue already resolves the next stream ahead (`engine.preload`) |
| 5 | **Position and buffering events** | no progress callback; `currentTime` polled, no `buffering`, no `ended` for HLS | The seek bar, the notification position and the "loading" state |
| 6 | **Media session** | none (the app owns `MediaSessionCompat` / `MPNowPlayingInfoCenter`, ported from conty) | Fine as it is; a Media3 based engine could own it instead |
| 7 | **Audio focus, noisy intent, interruptions** | Android focus and noisy receiver exist; iOS interruption / route change handling is not exposed | Pause on unplug, resume after a call, duck for navigation |
| 8 | **Seek units** | `seekTo(seconds)` but `currentTime` / `duration` in milliseconds on both platforms | Pure inconvenience; the adapter converts |
| 9 | **ReplayGain / volume normalisation** | none | Tidal gives `replayGain` per track, local files carry tags |
| 10 | **Equalizer, speed, pitch** | speed on Android only, pitch via option | Nice to have |

## Proposed engine

- **Android**: Media3 `ExoPlayer` (`androidx.media3:media3-exoplayer`, `-exoplayer-hls`, `-datasource-okhttp`). `DefaultMediaSourceFactory` plays progressive, HLS and DASH, takes headers through `DefaultHttpDataSource.Factory().setDefaultRequestProperties`, and can share the https plugin's `OkHttpClient` (so the HTTP cache applies). Gapless and preload through `setMediaItems` / `addMediaItem` on one player.
- **iOS**: `AVPlayer` + `AVPlayerItem` with `AVURLAsset(url:options:["AVURLAssetHTTPHeaderFieldsKey": headers])`. Plays HLS and progressive, streams, seeks, and `AVQueuePlayer` gives gapless. FLAC in fragmented MP4 over HLS plays natively on iOS 11+; plain `.flac` files play on iOS 11+ too. Keep SFBAudioEngine only for formats AVPlayer lacks (APE, WavPack, DSD).
- **Events** (`Observable`): `state` (`idle | loading | buffering | ready | playing | paused | ended | error`), `progress` (position, buffered, duration, 250 ms while playing), `itemChanged` (gapless transition), `error` (typed: `network | decode | auth | unsupported`).
- **API**: `load({ url, headers, mimeType, startAt })`, `preloadNext({ ... })`, `play / pause / stop / seekTo(ms)`, `setVolume`, `setReplayGain(db)`, `setSpeed`.

The plugin repo is not checked out next to the other community plugins: clone `nativescript-community/audio` to `/Volumes/dev/nativescript/audio` and link it with a `portal:` resolution when this work starts.

Until then the app plays: local files, progressive urls (YouTube on Android, Tidal's direct `streamUrl` fallback), and Tidal HLS on Android where `MediaPlayer` accepts the playlist. It does **not** yet play Tidal HLS on iOS, nor YouTube streams that insist on the `User-Agent` header.

## Media3 listener callbacks (found 2026-12-30)

A JS `new androidx.media3.common.Player.Listener({...})` never receives its callbacks under the NativeScript runtime (state, transition, error: none fired, no JS error either). `StreamPlayer` (android) therefore polls the ExoPlayer every 150 ms (`watch()`): playback state, current media item id (a change not caused by `load()` is the preloaded item taking over: `itemChanged` / `auto`), `STATE_ENDED`, `getPlayerError()`. Verified on the emulator: gapless handover with no `loading` / `buffering` state in between.

## Gaps found by the Tidal preferences (2026-12-30)

`@nativescript-community/audio-stream` has no disk cache and one preload slot. The app side of TidalSwift's playback options is done; these two need the plugin.

| Option | App side today | Plugin work |
|---|---|---|
| Prefetch depth (TidalSwift: 0 to 15 tracks ahead) | Off or the next track (`PlayerController` resolves and `engine.preload`s one track). | A queue of preloaded items (`preloadNext` is one slot) and, to make depth worth it, a disk cache so the prefetched bytes are really on the device. |
| Cache size (TidalSwift: GB of prepared tracks, LRU, current track and prefetch window exempt) | The setting sizes the shared `@nativescript-community/https` disk cache (covers, catalog pages, whatever the CDN lets be cached), applied at the next start. Audio segments are not under it. | Android: Media3 `CacheDataSource` over a `SimpleCache(LeastRecentlyUsedCacheEvictor(bytes))`, size from `StreamPlayer` options, a `cacheUsageBytes` getter and a `clearCache()`. iOS: `AVAssetDownloadURLSession` / a resource loader cache with the same budget. |
| Volume normalisation | Done in the app: `StreamAudioEngine` feeds the ReplayGain of the Tidal manifest to `setReplayGain` for each track, also at the gapless handover. | None. `setReplayGain` only attenuates (a positive gain is capped at 0 dB), so quiet tracks are not raised. A real gain stage (loudness enhancer, `AudioProcessor`) would let them be raised. |

## Video (found 2026-12-30)

No gap blocks Tidal videos: the app plays them with its own `ExoPlayer` / `AVPlayer` in `app/components/video/VideoView.{android,ios}.ts` (see the WP4 spike note in `TIDALSWIFT_PARITY.md`). What the plugin could offer later:

| Item | Today | Plugin work |
|---|---|---|
| A video surface | `VideoView` in the app builds its own `ExoPlayer` on a `TextureView` / `AVPlayerLayer`, polled every 250 ms | `audio-stream` could export a `VideoView` next to `StreamPlayer` (same Media3 deps, listener-free polling already there) |
| `media3-ui` (`PlayerView`, controls, subtitles, PiP glue) | not bundled | add `androidx.media3:media3-ui` to `include.gradle` only if native controls or subtitles are wanted |
| Video quality choice | HLS master is played adaptively, no track selection | expose `TrackSelectionParameters` (max height / bitrate) on Android and `preferredMaximumResolution` / `preferredPeakBitRate` on iOS |
| Shared audio focus | the video player takes focus itself and the app pauses the audio engine first | none needed unless the audio engine should duck instead of pause |
