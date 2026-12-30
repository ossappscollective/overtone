import type { Track } from '../model/types';
import { type HttpPort, type StreamInfo, isAbortError } from '../source';
import type { ResolvedPlayback } from '../unify/playback';
import { HlsError, assertAssemblable, highestBandwidthVariant, parsePlaylist } from './hls';

/** What an `AudioEngine` may offer on top of the contract (checked, never required): fill its own byte cache for a stream (Media3 `SimpleCache`, see `docs/AUDIO_PLUGIN_GAPS.md`). No engine has it yet. */
export interface PrefetchingEngine {
    prefetch(stream: StreamInfo, signal?: AbortSignal): Promise<void>;
    /** The "Cache size" setting, in bytes, at start and on each change. */
    setCacheLimit?(bytes: number): void;
}

export function isPrefetchingEngine(engine: object): engine is PrefetchingEngine {
    return 'prefetch' in engine && typeof engine.prefetch === 'function';
}

interface Entry {
    playback: ResolvedPlayback;
    until: number;
    warmed: boolean;
}

export interface StreamPrefetchPorts {
    /** The real resolver, as the player controller has it. */
    resolve(track: Track, options?: { skipLocalCopy?: boolean }): Promise<ResolvedPlayback>;
    /** Gets the bytes the player will ask first into whatever cache it reads. */
    warm(stream: StreamInfo, signal?: AbortSignal): Promise<void>;
    now(): number;
}

export interface StreamPrefetchOptions {
    /** A resolved stream is served for this long at most. */
    ttlMs: number;
    /** A stream that expires within this margin is resolved again, as the player controller does. */
    expiryMarginMs: number;
    maxEntries: number;
}

const keyOf = (track: Track, skipLocalCopy: boolean) => `${track.refs.map((ref) => `${ref.source}:${ref.id}`).join(',')}${skipLocalCopy ? '!' : ''}`;

/**
 * Prefetch depth of TidalSwift's `Player.prefetchUpcoming`, within what the engine contract allows: the controller preloads the next track in the engine, this prepares the ones after it.
 * `prefetch` resolves them ahead and fetches the first bytes of their stream through the shared HTTP cache; the player's own `resolve` takes a prepared stream once. A stream is handed out once because
 * the controller resolves a track a second time when its url failed: that answer must be a fresh one.
 */
export class StreamPrefetcher {
    private readonly entries = new Map<string, Entry>();
    private readonly running = new Map<string, Promise<void>>();

    constructor(
        private readonly ports: StreamPrefetchPorts,
        private readonly options: StreamPrefetchOptions
    ) {}

    /** The resolver to give the player controller: what `ports.resolve` answers, or the stream prepared for this track when there is a fresh one. */
    async resolve(track: Track, options: { skipLocalCopy?: boolean } = {}): Promise<ResolvedPlayback> {
        const key = keyOf(track, !!options.skipLocalCopy);
        await this.running.get(key);
        const held = this.entries.get(key);
        this.entries.delete(key);
        return held && held.until > this.ports.now() ? held.playback : this.ports.resolve(track, options);
    }

    /** Prepares the tracks `depth` ahead of `index`, but not the first of them: the controller preloads that one. A failing track is skipped. */
    async prefetch(queue: readonly Track[], index: number, depth: number, signal?: AbortSignal): Promise<void> {
        for (const track of queue.slice(index + 2, index + 1 + depth)) {
            if (signal?.aborted) {
                return;
            }
            try {
                const entry = await this.prepare(track);
                if (entry && !entry.warmed) {
                    await this.ports.warm(entry.playback.stream, signal);
                    entry.warmed = true;
                }
            } catch (error) {
                if (isAbortError(error)) {
                    return;
                }
            }
        }
    }

    clear(): void {
        this.entries.clear();
    }

    private async prepare(track: Track): Promise<Entry | undefined> {
        const key = keyOf(track, false);
        const held = this.entries.get(key);
        if (held && held.until > this.ports.now()) {
            return held;
        }
        const started = this.ports.resolve(track).then((playback) => this.keep(key, playback));
        const settled = started.then(
            () => undefined,
            () => undefined
        );
        this.running.set(key, settled);
        try {
            await started;
        } finally {
            this.running.delete(key);
        }
        return this.entries.get(key);
    }

    private keep(key: string, playback: ResolvedPlayback): void {
        const { expiresAt } = playback.stream;
        const now = this.ports.now();
        if (expiresAt !== undefined && expiresAt - this.options.expiryMarginMs <= now) {
            return;
        }
        this.entries.delete(key);
        this.entries.set(key, { playback, warmed: false, until: Math.min(now + this.options.ttlMs, expiresAt === undefined ? Infinity : expiresAt - this.options.expiryMarginMs) });
        for (const oldest of this.entries.keys()) {
            if (this.entries.size <= this.options.maxEntries) {
                break;
            }
            this.entries.delete(oldest);
        }
    }
}

export interface WarmHlsOptions {
    http: HttpPort;
    /** The master playlist (or a media playlist). */
    url: string;
    headers?: Record<string, string>;
    /** How many media segments, after the init segment. */
    segments: number;
    /** Stored for this long whatever the CDN's headers say, so the player's own request is a cache hit. */
    cacheSeconds: number;
    signal?: AbortSignal;
}

/** Fetches the playlists of an HLS stream, its init segment and its first segments through `http` (the shared disk cache), the way the player will: the highest bandwidth variant. Rejects on an answer that is not a success. */
export async function warmHls(options: WarmHlsOptions): Promise<void> {
    const { http, headers, signal } = options;
    const get = async (url: string) => {
        const response = await http.request({ url, headers, cache: { maxAgeSeconds: options.cacheSeconds }, signal });
        if (response.status < 200 || response.status >= 300) {
            throw new HlsError('malformed', `Warm request answered ${response.status}`);
        }
        return response;
    };
    let playlist = parsePlaylist(await (await get(options.url)).text(), options.url);
    if (playlist.kind === 'master') {
        const variant = highestBandwidthVariant(playlist.variants);
        playlist = parsePlaylist(await (await get(variant.url)).text(), variant.url);
    }
    if (playlist.kind !== 'media') {
        throw new HlsError('malformed', 'The variant is not a media playlist');
    }
    assertAssemblable(playlist.media);
    for (const url of [playlist.media.initUrl, ...playlist.media.segmentUrls.slice(0, options.segments)]) {
        await get(url);
    }
}
