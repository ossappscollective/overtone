import type { Album, AlbumPage, Artist, ArtistPage, AudioTier, Entity, Playlist, PlaylistPage, QualityInfo, SearchResults, Shelf, SourceId, SourceRef, Track } from './model/types';

export interface SourceCapabilities {
    search: boolean;
    home: boolean;
    similarArtists: boolean;
    radio: boolean;
    lyrics: boolean;
    download: boolean;
    /** Favourites and playlists that live in the user's account at that source. */
    account: boolean;
}

export interface SearchOptions {
    limit?: number;
    signal?: AbortSignal;
}

export interface PageOptions {
    signal?: AbortSignal;
}

export interface StreamContext {
    /** Highest tier the user accepts for this source. */
    maxTier: AudioTier;
    /** The stream is going to be written to a file, not played. */
    forDownload?: boolean;
    signal?: AbortSignal;
}

export type StreamKind = 'progressive' | 'hls' | 'dash';

export interface StreamInfo {
    url: string;
    kind: StreamKind;
    mimeType?: string;
    /** Request headers the player must send; YouTube streams need the client's user agent. */
    headers?: Record<string, string>;
    quality?: QualityInfo;
    /** Epoch ms. The queue keeps refs, never urls, because these die. */
    expiresAt?: number;
    /** ReplayGain of the track, dB. */
    gain?: number;
    /** ReplayGain of the album, dB, when the source says it. */
    albumGain?: number;
}

export type StreamFailureReason = 'unavailable' | 'region' | 'login-required' | 'quality' | 'network' | 'unknown';

export class AbortError extends Error {
    constructor() {
        super('Aborted');
        this.name = 'AbortError';
    }
}

export function isAbortError(error: unknown): boolean {
    return error instanceof Error && error.name === 'AbortError';
}

export class StreamError extends Error {
    constructor(
        readonly reason: StreamFailureReason,
        message: string,
        readonly ref?: SourceRef
    ) {
        super(message);
        this.name = 'StreamError';
    }

    /** Another source might have it; a dead network will not be cured by switching. */
    get isWorthFallingBack(): boolean {
        return this.reason !== 'network';
    }
}

/** A genre or mood of the catalog; tapping it searches for `name`. */
export interface SourceGenre {
    name: string;
    path: string;
}

/** What a source lets the app write into the user's account there: favourites and playlists. Only sources with `capabilities.account` have it. */
export interface SourceAccount {
    /** Newest first. */
    favourites(kind: 'track' | 'album' | 'artist', signal?: AbortSignal): Promise<(Track | Album | Artist)[]>;
    /** Does nothing for an entity that has no ref in this source. */
    setFavourite(entity: Track | Album | Artist, liked: boolean): Promise<void>;
    /** The user's own playlists and the ones they favourited. */
    playlists(signal?: AbortSignal): Promise<Playlist[]>;
    createPlaylist(title: string, description?: string): Promise<Playlist>;
    renamePlaylist(id: string, title: string, description?: string): Promise<void>;
    deletePlaylist(id: string): Promise<void>;
    /** Tracks without a ref in this source are skipped. A duplicate is refused unless `duplicates` is true (added again) or `'skip'` (left out). */
    addToPlaylist(id: string, tracks: readonly Track[], duplicates?: boolean | 'skip'): Promise<void>;
    removeFromPlaylist(id: string, index: number): Promise<void>;
    moveInPlaylist(id: string, from: number, to: number): Promise<void>;
}

export interface Source {
    readonly id: SourceId;
    readonly account?: SourceAccount;
    readonly capabilities: SourceCapabilities;
    search(query: string, options?: SearchOptions): Promise<SearchResults>;
    home(): Promise<Shelf[]>;
    artist(id: string, options?: PageOptions): Promise<ArtistPage>;
    album(id: string, options?: PageOptions): Promise<AlbumPage>;
    playlist(id: string, options?: PageOptions): Promise<PlaylistPage>;
    /** Tracks that sound like the seed. Rejects when the source has no radio for it. */
    radio(seed: Entity): Promise<Track[]>;
    resolveStream(ref: SourceRef, context: StreamContext): Promise<StreamInfo>;
    /** The genres the source lists (Search start, "Browse all"); absent when it has no such listing. */
    genres?(options?: PageOptions): Promise<SourceGenre[]>;
}

export type CachePolicy = 'default' | 'noCache' | 'ignoreCache' | 'onlyCache' | 'offlineCache';

export interface HttpCacheOptions {
    /** Serve the stored response without a network call for this long, whatever the server's cache headers say. GET only. */
    maxAgeSeconds?: number;
    policy?: CachePolicy;
}

export interface HttpRequest {
    url: string;
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    headers?: Record<string, string>;
    /** Sent as JSON when an object, as is when a string. */
    body?: unknown;
    form?: Record<string, string>;
    /** Aborting rejects the request with an `AbortError` and cancels it natively. */
    signal?: AbortSignal;
    /** Stream urls and manifests must say `noCache`: they are signed and short lived. */
    cache?: HttpCacheOptions;
}

export interface HttpResponse {
    status: number;
    headers: Record<string, string>;
    text(): Promise<string>;
    json<T = unknown>(): Promise<T>;
}

/** Everything the sources know about the network. The NativeScript side implements it with `@nativescript-community/https`, tests with a stub. */
export interface HttpPort {
    request(request: HttpRequest): Promise<HttpResponse>;
}
