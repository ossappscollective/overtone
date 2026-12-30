import { get } from 'svelte/store';
import { StreamPrefetcher, isPrefetchingEngine, warmHls } from '~/core/download/streamCache';
import type { Track } from '~/core/model/types';
import type { PlayerController, ResolveOptions } from '~/core/player/PlayerController';
import type { ResolvedPlayback } from '~/core/unify/playback';
import { nativeHttp, sharedOkHttpClient } from '~/services/http';
import { cacheSizeMb, prefetchTracks } from '~/services/tidal/tidalSettings';

const TTL_MS = 10 * 60_000;
const EXPIRY_MARGIN_MS = 60_000;
const WARMED_SEGMENTS = 2;

/** Resolves ahead and fills the HTTP cache for the tracks after the next one. The resolver it returns replaces the controller's own (same answers, served from the cache while fresh). */
export function createStreamPrefetch(options: { resolve: (track: Track, options?: ResolveOptions) => Promise<ResolvedPlayback>; engine: object }) {
    const prefetcher = new StreamPrefetcher(
        {
            resolve: options.resolve,
            now: Date.now,
            warm: async (stream, signal) => {
                if (isPrefetchingEngine(options.engine)) {
                    await options.engine.prefetch(stream, signal);
                } else if (stream.kind === 'hls' && sharedOkHttpClient()) {
                    // the audio engine reads through the same OkHttp client and cache as `nativeHttp`
                    await warmHls({ http: nativeHttp, url: stream.url, headers: stream.headers, segments: WARMED_SEGMENTS, cacheSeconds: TTL_MS / 1000, signal });
                }
            }
        },
        { ttlMs: TTL_MS, expiryMarginMs: EXPIRY_MARGIN_MS, maxEntries: 24 }
    );
    cacheSizeMb.subscribe((megabytes) => isPrefetchingEngine(options.engine) && options.engine.setCacheLimit?.(megabytes * 1024 * 1024));
    return prefetcher;
}

/** Follows the player: whenever the track or the depth changes, prepares the tracks of the window (`prefetchTracks`, from 2 up; 1 is the controller's own preload). */
export function startStreamPrefetch(prefetcher: StreamPrefetcher, player: Pick<PlayerController, 'subscribe' | 'queue'>) {
    let abort: AbortController | undefined;
    let lastTrack: Track | undefined;
    let lastDepth = 0;
    const run = (track: Track | undefined) => {
        const depth = get(prefetchTracks);
        if (track === lastTrack && depth === lastDepth) {
            return;
        }
        lastTrack = track;
        lastDepth = depth;
        abort?.abort();
        abort = undefined;
        if (track && depth > 1) {
            // created here: the AbortController polyfill is installed after this module is evaluated
            abort = new AbortController();
            void prefetcher.prefetch(player.queue.tracks, player.queue.index, depth, abort.signal);
        }
    };
    player.subscribe((state) => run(state.track));
    prefetchTracks.subscribe(() => run(lastTrack));
}
