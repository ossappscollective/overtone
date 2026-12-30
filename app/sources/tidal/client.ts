import type { HttpCacheOptions, HttpPort, HttpResponse } from '~/core/source';
import { TidalAuth, TidalLoginError } from './auth';
import { TIDAL } from './config';
import type { TidalAlbumJson, TidalArtistJson, TidalPlaylistJson, TidalTrackJson } from './mappers';
import { type TidalGenreJson, type TidalMixesPageJson, parseMixItems } from './mixes';
import { parseSimilarArtists } from './similar';

export class TidalApiError extends Error {
    constructor(
        readonly status: number,
        readonly subStatus: number | undefined,
        message: string
    ) {
        super(message);
        this.name = 'TidalApiError';
    }

    /** 4005 is "asset not ready": a property of the track, not an expired token. */
    get isAssetNotReady(): boolean {
        return this.subStatus === 4005;
    }
}

/** The envelope of every paged v1 list. */
export interface Page<T> {
    items: T[];
    totalNumberOfItems?: number;
}

export interface TidalSearchJson {
    artists: Page<TidalArtistJson>;
    albums: Page<TidalAlbumJson>;
    playlists: Page<TidalPlaylistJson>;
    tracks: Page<TidalTrackJson>;
}

/** Query parameters; an `undefined` value is left out of the url. */
export type Query = Record<string, string | number | undefined>;

export interface CallOptions {
    signal?: AbortSignal;
}

export interface RequestOptions extends CallOptions {
    /** Each helper has its own default: catalog pages for `v1` / `v2`, never for `openApi`. */
    cache?: HttpCacheOptions;
}

/** Catalog pages change slowly; a back navigation or a second visit must not hit the network again. */
export const CATALOG_CACHE: HttpCacheOptions = { maxAgeSeconds: 300 };
export const SEARCH_CACHE: HttpCacheOptions = { maxAgeSeconds: 60 };
/** Manifests and stream urls are signed and expire. */
export const NEVER_CACHE: HttpCacheOptions = { policy: 'noCache' };
const PLAYLIST_TRACKS_PAGE = 200;
const FAVOURITES_PAGE = 1000;
const PLAYLISTS_PAGE = 50;

export interface TidalSubscriptionJson {
    subscription?: { type?: string };
    highestSoundQuality?: string;
}

export interface TidalProfileJson {
    firstName?: string | null;
    lastName?: string | null;
    username?: string | null;
    email?: string | null;
}

export type FavouriteKind = 'track' | 'album' | 'artist';

function toQuery(query: Query): string {
    return Object.entries(query)
        .filter(([, value]) => value !== undefined)
        .map(([key, value]) => `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`)
        .join('&');
}

async function failure(response: HttpResponse): Promise<TidalApiError> {
    let subStatus: number | undefined;
    let message = `Tidal answered ${response.status}`;
    try {
        const body = await response.json<{ subStatus?: number; userMessage?: string }>();
        subStatus = body.subStatus;
        message = body.userMessage ?? message;
    } catch {
        // an error page that is not JSON keeps the generic message
    }
    return new TidalApiError(response.status, subStatus, message);
}

/** The v1 endpoints TidalSwift uses, over an `HttpPort`. Sends the desktop client identity and retries once after a refresh when a 401 means the token expired. */
export class TidalClient {
    private readonly playlistWrites = new Map<string, Promise<void>>();

    constructor(
        private readonly http: HttpPort,
        private readonly auth: TidalAuth
    ) {}

    get countryCode(): string {
        return this.auth.session.countryCode ?? 'US';
    }

    /** `api.tidal.com/v1/<path>`: the session token plus `X-Tidal-Token`, `countryCode` and `limit=50` unless `query` says otherwise. Cached 5 minutes by default. */
    async v1<T>(path: string, query: Query = {}, options: RequestOptions = {}): Promise<T> {
        return this.getJson<T>(`${TIDAL.apiUrl}/${path}`, { countryCode: this.countryCode, limit: 50, ...query }, true, options.signal, options.cache ?? CATALOG_CACHE);
    }

    /** `api.tidal.com/v2/<path>` (home feed and the like): same identity as `v1`, `countryCode` added, no default `limit`. Cached 5 minutes by default. */
    async v2<T>(path: string, query: Query = {}, options: RequestOptions = {}): Promise<T> {
        return this.getJson<T>(`${TIDAL.apiV2Url}/${path}`, { countryCode: this.countryCode, ...query }, true, options.signal, options.cache ?? CATALOG_CACHE);
    }

    /** `openapi.tidal.com/v2/<path>` (JSON:API): the session token, no `X-Tidal-Token`, nothing added to `query`. Never cached by default. */
    async openApi<T>(path: string, query: Query = {}, options: RequestOptions = {}): Promise<T> {
        return this.getJson<T>(`${TIDAL.openApiUrl}/${path}`, query, false, options.signal, options.cache ?? NEVER_CACHE);
    }

    search(term: string, limit = 30, options: CallOptions = {}): Promise<TidalSearchJson> {
        return this.v1<TidalSearchJson>('search/', { query: term, limit }, { ...options, cache: SEARCH_CACHE });
    }

    /** One track, for a link that points to it. */
    track(id: string, options: CallOptions = {}): Promise<TidalTrackJson> {
        return this.v1<TidalTrackJson>(`tracks/${id}`, {}, options);
    }

    /** The tracks that carry this ISRC in the session's country catalog. */
    async tracksByIsrc(isrc: string, options: CallOptions = {}): Promise<TidalTrackJson[]> {
        return (await this.v1<Page<TidalTrackJson>>('tracks', { isrc }, { ...options, cache: SEARCH_CACHE })).items;
    }

    artist(id: string, options: CallOptions = {}): Promise<TidalArtistJson> {
        return this.v1<TidalArtistJson>(`artists/${id}`, {}, options);
    }

    async artistTopTracks(id: string, limit = 20, options: CallOptions = {}): Promise<TidalTrackJson[]> {
        return (await this.v1<Page<TidalTrackJson>>(`artists/${id}/toptracks`, { limit }, options)).items;
    }

    async artistAlbums(id: string, filter?: 'EPSANDSINGLES' | 'COMPILATIONS', options: CallOptions = {}): Promise<TidalAlbumJson[]> {
        return (await this.v1<Page<TidalAlbumJson>>(`artists/${id}/albums`, { limit: 100, filter }, options)).items;
    }

    /** v2 `similarArtists` relationship: the v1 `artists/{id}/similar` answers 404 for every artist. */
    async artistSimilar(id: string, options: CallOptions = {}): Promise<TidalArtistJson[]> {
        return parseSimilarArtists(await this.openApi(`artists/${id}/relationships/similarArtists`, { countryCode: this.countryCode, include: 'similarArtists,similarArtists.profileArt' }, options));
    }

    async artistRadio(id: string, limit = 100): Promise<TidalTrackJson[]> {
        return (await this.v1<Page<TidalTrackJson>>(`artists/${id}/radio`, { limit }, { cache: NEVER_CACHE })).items;
    }

    async artistBio(id: string, options: CallOptions = {}): Promise<string | undefined> {
        try {
            const bio = await this.v1<{ text: string }>(`artists/${id}/bio`, {}, options);
            return bio.text.replace(/<br\/?>(<br\/?>)?/g, '\n\n').replace(/\[wimpLink[^\]]*\]|\[\/wimpLink\]/g, '');
        } catch (error) {
            if (error instanceof TidalApiError && error.status === 404) {
                return undefined;
            }
            throw error;
        }
    }

    album(id: string, options: CallOptions = {}): Promise<TidalAlbumJson> {
        return this.v1<TidalAlbumJson>(`albums/${id}`, {}, options);
    }

    async albumTracks(id: string, options: CallOptions = {}): Promise<TidalTrackJson[]> {
        return (await this.v1<Page<TidalTrackJson>>(`albums/${id}/tracks`, { limit: 200 }, options)).items;
    }

    /** Never cached: the user edits playlists, and a page read right after a write must show it. */
    playlist(uuid: string, options: CallOptions = {}): Promise<TidalPlaylistJson> {
        return this.v1<TidalPlaylistJson>(`playlists/${uuid}`, {}, { ...options, cache: NEVER_CACHE });
    }

    async playlistTracks(uuid: string, options: CallOptions = {}): Promise<TidalTrackJson[]> {
        const items: TidalTrackJson[] = [];
        for (let offset = 0; ; offset += PLAYLIST_TRACKS_PAGE) {
            const page = await this.v1<Page<TidalTrackJson>>(`playlists/${uuid}/tracks`, { limit: PLAYLIST_TRACKS_PAGE, offset }, { ...options, cache: NEVER_CACHE });
            items.push(...page.items);
            if (!page.items.length || offset + PLAYLIST_TRACKS_PAGE >= (page.totalNumberOfItems ?? 0)) {
                return items;
            }
        }
    }

    async trackRadio(id: string, limit = 100): Promise<TidalTrackJson[]> {
        return (await this.v1<Page<TidalTrackJson>>(`tracks/${id}/radio`, { limit }, { cache: NEVER_CACHE })).items;
    }

    /** `pages/my_collection_my_mixes`: My Daily Discovery, My Mix n, New Arrivals (TidalSwift `Session.mixes`). */
    mixes(options: CallOptions = {}): Promise<TidalMixesPageJson> {
        return this.v1<TidalMixesPageJson>('pages/my_collection_my_mixes', { deviceType: 'DESKTOP' }, options);
    }

    async mixItems(mixId: string, options: CallOptions = {}): Promise<TidalTrackJson[]> {
        return parseMixItems(await this.v1<{ items?: unknown[] }>(`mixes/${mixId}/items`, { limit: 100 }, options));
    }

    genres(options: CallOptions = {}): Promise<TidalGenreJson[]> {
        return this.v1<TidalGenreJson[]>('genres', {}, options);
    }

    /** One rung's HLS master playlist; `format` is `FLAC_HIRES`, `FLAC`, `AACLC`, `HEAACV1` or `EAC3_JOC`. With the ReplayGain of the track and of its album when the manifest carries them. */
    async hlsManifest(trackId: string, format: string): Promise<{ url: string; gain?: number; albumGain?: number }> {
        const body = await this.openApi<{ data?: { attributes?: { uri?: string; trackAudioNormalizationData?: { replayGain?: number }; albumAudioNormalizationData?: { replayGain?: number } } } }>(`trackManifests/${trackId}`, {
            manifestType: 'HLS',
            uriScheme: 'HTTPS',
            usage: 'PLAYBACK',
            adaptive: 'true',
            formats: format
        });
        const attributes = body.data?.attributes;
        if (!attributes?.uri) {
            throw new TidalApiError(404, undefined, 'Tidal returned no playlist for this track');
        }
        return { url: attributes.uri.replace(/^http:/, 'https:'), gain: attributes.trackAudioNormalizationData?.replayGain, albumGain: attributes.albumAudioNormalizationData?.replayGain };
    }

    /** `users/{id}/subscription`: the plan and the best sound quality it allows. */
    subscription(options: CallOptions = {}): Promise<TidalSubscriptionJson> {
        return this.v1<TidalSubscriptionJson>(`users/${this.userId}/subscription`, {}, { ...options, cache: NEVER_CACHE });
    }

    /** `users/{id}`: the profile of the signed in user. Also what "Test connection" calls, since it needs a valid token. */
    profile(options: CallOptions = {}): Promise<TidalProfileJson> {
        return this.v1<TidalProfileJson>(`users/${this.userId}`, {}, { ...options, cache: NEVER_CACHE });
    }

    /** The legacy direct stream, the fallback for a session without the desktop claim. */
    async directStreamUrl(trackId: string, soundQuality: string): Promise<string> {
        const body = await this.v1<{ url?: string; urls?: string[] }>(`tracks/${trackId}/streamUrl`, { soundQuality }, { cache: NEVER_CACHE });
        const url = body.url ?? body.urls?.[0];
        if (!url) {
            throw new TidalApiError(404, 4005, 'Tidal returned no stream for this track');
        }
        return url;
    }

    private async getJson<T>(url: string, query: Query, sendApiToken: boolean, signal: AbortSignal | undefined, cache: HttpCacheOptions): Promise<T> {
        return (await this.call({ url, query, apiToken: sendApiToken, signal, cache })).json<T>();
    }

    /** A write of the v1 api: POST parameters go in a form body, DELETE ones in the url (`countryCode` added to both), as TidalSwift sends them. `etag` is the playlist revision Tidal wants in `If-None-Match`. Never cached. */
    async write(method: 'POST' | 'DELETE', path: string, params: Record<string, string>, options: { etag?: string; signal?: AbortSignal } = {}): Promise<void> {
        const url = `${TIDAL.apiUrl}/${path}`;
        const all = { countryCode: this.countryCode, ...params };
        await this.call({ url, method, query: method === 'DELETE' ? all : {}, form: method === 'POST' ? all : undefined, apiToken: true, signal: options.signal, cache: NEVER_CACHE, etag: options.etag });
    }

    private async playlistEtag(uuid: string): Promise<string> {
        const response = await this.call({ url: `${TIDAL.apiUrl}/playlists/${uuid}`, query: { countryCode: this.countryCode }, apiToken: true, cache: NEVER_CACHE });
        const header = Object.keys(response.headers).find((name) => name.toLowerCase() === 'etag');
        return header ? response.headers[header] : '"-1"';
    }

    private get userId(): number {
        const { userId } = this.auth.session;
        if (!userId) {
            throw new TidalLoginError('Sign in to Tidal first', 'not-logged-in');
        }
        return userId;
    }

    /** The favourites of one kind, newest first, every page (Tidal's default order repeats and skips items across pages). */
    async favourites<T>(kind: FavouriteKind, options: CallOptions = {}): Promise<{ created?: string; item: T }[]> {
        const items: { created?: string; item: T }[] = [];
        for (let offset = 0; ; offset += FAVOURITES_PAGE) {
            const page = await this.v1<{ items: { created?: string; item: T }[]; totalNumberOfItems?: number }>(`users/${this.userId}/favorites/${kind}s`, { limit: FAVOURITES_PAGE, offset, order: 'DATE', orderDirection: 'DESC' }, { ...options, cache: NEVER_CACHE });
            items.push(...page.items);
            if (!page.items.length || offset + FAVOURITES_PAGE >= (page.totalNumberOfItems ?? 0)) {
                return items;
            }
        }
    }

    addFavourite(kind: FavouriteKind, id: string, options: CallOptions = {}): Promise<void> {
        return this.write('POST', `users/${this.userId}/favorites/${kind}s`, { [`${kind}Ids`]: id }, options);
    }

    removeFavourite(kind: FavouriteKind, id: string, options: CallOptions = {}): Promise<void> {
        return this.write('DELETE', `users/${this.userId}/favorites/${kind}s/${id}`, {}, options);
    }

    /** The user's own playlists and the ones they favourited. */
    async userPlaylists(options: CallOptions = {}): Promise<TidalPlaylistJson[]> {
        const items: { playlist: TidalPlaylistJson }[] = [];
        for (let offset = 0; ; offset += PLAYLISTS_PAGE) {
            const page = await this.v1<{ items: { playlist: TidalPlaylistJson }[]; totalNumberOfItems?: number }>(`users/${this.userId}/playlistsAndFavoritePlaylists`, { limit: PLAYLISTS_PAGE, offset, order: 'DATE', orderDirection: 'DESC' }, { ...options, cache: NEVER_CACHE });
            items.push(...page.items);
            if (!page.items.length || offset + PLAYLISTS_PAGE >= (page.totalNumberOfItems ?? 0)) {
                break;
            }
        }
        const seen = new Set<string>();
        return items.map((entry) => entry.playlist).filter((playlist) => !seen.has(playlist.uuid) && !!seen.add(playlist.uuid));
    }

    /** The playlists the user created: the only ones the account can write to (a favourited one belongs to someone else). */
    async ownedPlaylists(options: CallOptions = {}): Promise<TidalPlaylistJson[]> {
        const { userId } = this;
        return (await this.userPlaylists(options)).filter((playlist) => playlist.creator?.id === userId);
    }

    async createPlaylist(title: string, description: string, options: CallOptions = {}): Promise<TidalPlaylistJson> {
        const response = await this.call({ url: `${TIDAL.apiUrl}/users/${this.userId}/playlists`, method: 'POST', query: {}, form: { countryCode: this.countryCode, title, description }, apiToken: true, signal: options.signal, cache: NEVER_CACHE });
        return response.json<TidalPlaylistJson>();
    }

    async editPlaylist(uuid: string, title: string, description: string): Promise<void> {
        await this.write('POST', `playlists/${uuid}`, { title, description });
    }

    /** A write needs the revision (`etag`) the last write produced: two writes to one playlist must not read it at the same time. */
    private serialized<T>(uuid: string, job: () => Promise<T>): Promise<T> {
        const run = (this.playlistWrites.get(uuid) ?? Promise.resolve()).then(job);
        const tail = run.then(
            () => undefined,
            () => undefined
        );
        this.playlistWrites.set(uuid, tail);
        void tail.then(() => this.playlistWrites.get(uuid) === tail && this.playlistWrites.delete(uuid));
        return run;
    }

    deletePlaylist(uuid: string): Promise<void> {
        return this.serialized(uuid, async () => this.write('DELETE', `playlists/${uuid}`, {}, { etag: await this.playlistEtag(uuid) }));
    }

    addToPlaylist(uuid: string, trackIds: readonly string[], duplicates: boolean | 'skip'): Promise<void> {
        return this.serialized(uuid, async () => this.write('POST', `playlists/${uuid}/items`, { trackIds: trackIds.join(','), onDupes: duplicates === 'skip' ? 'SKIP' : duplicates ? 'ADD' : 'FAIL' }, { etag: await this.playlistEtag(uuid) }));
    }

    removeFromPlaylist(uuid: string, index: number): Promise<void> {
        return this.serialized(uuid, async () => this.write('DELETE', `playlists/${uuid}/items/${index}`, { order: 'INDEX', orderDirection: 'ASC' }, { etag: await this.playlistEtag(uuid) }));
    }

    moveInPlaylist(uuid: string, from: number, to: number): Promise<void> {
        return this.serialized(uuid, async () => this.write('POST', `playlists/${uuid}/items/${from}`, { toIndex: String(to) }, { etag: await this.playlistEtag(uuid) }));
    }

    private async call(request: { url: string; query: Query; apiToken: boolean; cache: HttpCacheOptions; method?: 'GET' | 'POST' | 'DELETE'; form?: Record<string, string>; signal?: AbortSignal; etag?: string }): Promise<HttpResponse> {
        const send = async () =>
            this.http.request({
                method: request.method,
                form: request.form,
                signal: request.signal,
                cache: request.cache,
                url: Object.keys(request.query).length ? `${request.url}${request.url.includes('?') ? '&' : '?'}${toQuery(request.query)}` : request.url,
                headers: {
                    Authorization: await this.auth.authorization(),
                    'User-Agent': TIDAL.userAgent,
                    'x-tidal-client-version': TIDAL.clientVersion,
                    ...(request.etag ? { 'If-None-Match': request.etag } : {}),
                    ...(request.apiToken ? { 'X-Tidal-Token': TIDAL.apiToken } : { Accept: 'application/vnd.api+json' })
                }
            });
        let response = await send();
        if (response.status === 401) {
            const error = await failure(response);
            if (error.isAssetNotReady) {
                throw error;
            }
            try {
                await this.auth.refresh();
            } catch (refreshError) {
                throw refreshError instanceof TidalLoginError ? refreshError : error;
            }
            response = await send();
        }
        if (response.status < 200 || response.status >= 300) {
            throw await failure(response);
        }
        return response;
    }
}
