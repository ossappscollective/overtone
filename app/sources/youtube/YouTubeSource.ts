import { emptySearchResults, type Album, type AlbumPage, type ArtistPage, type AudioTier, type Entity, type PlaylistPage, type SearchResults, type Shelf, type SourceRef, type Track } from '~/core/model/types';
import { TtlCache } from '~/core/http/ttlCache';
import { type HttpPort, type PageOptions, type SearchOptions, type Source, type SourceCapabilities, StreamError, type StreamContext, type StreamInfo } from '~/core/source';
import { DEFAULT_PLAYER_CLIENTS, INNERTUBE_BASE, type PlayerClient, SEARCH_FILTER, WEB_REMIX_CONTEXT } from './clients';
import { child, isRecord, text } from './json';
import { type AudioFormat, parseAlbumPage, parseArtistPage, parseAudioFormats, parseHomeMixes, parseRadio, parseReleases, parseSearch } from './parsers';

const API_KEY = 'AIzaSyAO_FJ2SlqU8Q4STEHLGCilw_Y9_11qcW8';
/** The web client answers according to the user agent: the one of iOS (a mobile Safari) gets a layout whose songs have no play button, so no video id. */
const WEB_USER_AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36';

/** Highest bitrate in bits per second each tier accepts. YouTube serves AAC up to 128 kbps and Opus up to ~160 kbps to anonymous clients, 256 kbps AAC with Premium. */
const TIER_BITRATE_CEILING: Record<AudioTier, number> = { low: 70_000, medium: 140_000, high: Number.MAX_SAFE_INTEGER, max: Number.MAX_SAFE_INTEGER, atmos: Number.MAX_SAFE_INTEGER };

export interface YouTubeOptions {
    /** AVPlayer cannot play WebM/Opus, so iOS asks for MP4/AAC only. */
    mp4Only: boolean;
    playerClients?: readonly PlayerClient[];
}

export function pickAudioFormat(formats: readonly AudioFormat[], tier: AudioTier, mp4Only: boolean): AudioFormat | undefined {
    const candidates = formats.filter((format) => !mp4Only || format.mimeType.startsWith('audio/mp4'));
    const ceiling = TIER_BITRATE_CEILING[tier];
    const allowed = candidates.filter((format) => format.bitrate <= ceiling);
    const pool = allowed.length ? allowed : candidates;
    // among equal quality, AAC in MP4 starts faster than WebM on every platform's native player
    return [...pool].sort((first, second) => second.bitrate - first.bitrate || Number(second.mimeType.startsWith('audio/mp4')) - Number(first.mimeType.startsWith('audio/mp4')))[0];
}

function codecOf(mimeType: string): string | undefined {
    return /codecs="([^".]+)/.exec(mimeType)?.[1];
}

function failureOf(playerResponse: unknown, ref: SourceRef): StreamError | undefined {
    const status = text(child(playerResponse, 'playabilityStatus'), 'status');
    if (status === 'OK') {
        return undefined;
    }
    const reason = text(child(playerResponse, 'playabilityStatus'), 'reason') ?? status ?? 'unplayable';
    if (status === 'LOGIN_REQUIRED') {
        return new StreamError('login-required', reason, ref);
    }
    if (/country|region|location/i.test(reason)) {
        return new StreamError('region', reason, ref);
    }
    return new StreamError('unavailable', reason, ref);
}

export class YouTubeSource implements Source {
    readonly id = 'youtube' as const;
    readonly capabilities: SourceCapabilities = { search: true, home: true, similarArtists: true, radio: true, lyrics: false, download: true, account: false };

    private readonly playerClients: readonly PlayerClient[];
    /** The https cache only stores GETs; InnerTube is POST, so browse and search answers are kept here. */
    private readonly responses = new TtlCache<unknown>(5 * 60_000, 60);

    constructor(
        private readonly http: HttpPort,
        private readonly options: YouTubeOptions
    ) {
        this.playerClients = options.playerClients ?? DEFAULT_PLAYER_CLIENTS;
    }

    async search(query: string, options: SearchOptions = {}): Promise<SearchResults> {
        const term = query.trim();
        if (!term) {
            return emptySearchResults();
        }
        const [songs, albums, artists, playlists] = await Promise.all(
            (['songs', 'albums', 'artists', 'playlists'] as const).map((kind) => this.post('search', { query: term, params: SEARCH_FILTER[kind] }, options.signal).then(parseSearch))
        );
        const limit = options.limit ?? 30;
        return { tracks: songs.tracks.slice(0, limit), albums: albums.albums.slice(0, limit), artists: artists.artists.slice(0, limit), playlists: playlists.playlists.slice(0, limit) };
    }

    /** The playlists of the home page (mixes, charts) as one shelf. Signed out, YouTube offers its generic picks. */
    async home(): Promise<Shelf[]> {
        const mixes = parseHomeMixes(await this.browse('FEmusic_home'));
        return mixes.length ? [{ id: 'mixes', title: 'Mixes', items: mixes }] : [];
    }

    async artist(id: string, options: PageOptions = {}): Promise<ArtistPage> {
        const root = await this.browse(id, undefined, options.signal);
        const profile = parseArtistPage(root, id);
        const grids = await Promise.all(profile.moreReleases.map(({ browseId, params }) => this.browse(browseId, params, options.signal).catch(() => undefined)));
        const owner = { name: profile.artist.name, id: profile.artist.refs[0].id };
        const releases = new Map<string, Album>();
        for (const album of [...grids.flatMap((grid) => (grid ? parseReleases(grid, owner) : [])), ...profile.releases]) {
            if (!releases.has(album.refs[0].id)) {
                releases.set(album.refs[0].id, album);
            }
        }
        return { artist: profile.artist, bio: profile.description, topTracks: profile.topTracks, albums: [...releases.values()], similar: profile.related };
    }

    async album(id: string, options: PageOptions = {}): Promise<AlbumPage> {
        return parseAlbumPage(await this.browse(id, undefined, options.signal), id);
    }

    async playlist(id: string, options: PageOptions = {}): Promise<PlaylistPage> {
        const browseId = id.startsWith('VL') ? id : `VL${id}`;
        const root = await this.browse(browseId, undefined, options.signal);
        const { tracks } = parseAlbumPage(root, id);
        const title = (child(root, 'header') && JSON.stringify(root).match(/"title":\{"runs":\[\{"text":"([^"]+)"/)?.[1]) || id;
        return { playlist: { kind: 'playlist', title, trackCount: tracks.length, refs: [{ source: 'youtube', id }] }, tracks };
    }

    async radio(seed: Entity): Promise<Track[]> {
        const seedRef = seed.refs.find((ref) => ref.source === 'youtube');
        if (!seedRef) {
            throw new Error('YouTube Music cannot start a radio from an item it does not know');
        }
        const videoId = seed.kind === 'track' ? seedRef.id : (await this.artist(seedRef.id)).topTracks[0]?.refs[0].id;
        if (!videoId) {
            return [];
        }
        const root = await this.post('next', { videoId, playlistId: `RDAMVM${videoId}`, isAudioOnly: true });
        return parseRadio(root).filter((track) => track.refs[0].id !== videoId);
    }

    async resolveStream(ref: SourceRef, context: StreamContext): Promise<StreamInfo> {
        let lastError: StreamError | undefined;
        for (const client of this.playerClients) {
            try {
        const response = await this.http.request({
                    url: `${INNERTUBE_BASE}/player?prettyPrint=false`,
                    method: 'POST',
                    headers: { 'User-Agent': client.userAgent, 'Content-Type': 'application/json', 'X-Goog-Api-Key': API_KEY, Origin: 'https://www.youtube.com' },
                    cache: { policy: 'noCache' },
                    body: { context: client.context, videoId: ref.id, contentCheckOk: true, racyCheckOk: true },
                    signal: context.signal
                });
                const body = await response.json();
                const failure = failureOf(body, ref);
                if (failure) {
                    lastError = failure;
                    continue;
                }
                const format = pickAudioFormat(parseAudioFormats(body), context.maxTier, this.options.mp4Only);
                if (!format) {
                    lastError = new StreamError('unavailable', 'No audio stream', ref);
                    continue;
                }
                const expires = Number(child(body, 'streamingData')?.expiresInSeconds);
                return {
                    url: format.url,
                    kind: 'progressive',
                    mimeType: format.mimeType.split(';')[0],
                    headers: { 'User-Agent': client.userAgent },
                    quality: { codec: codecOf(format.mimeType), bitrateKbps: Math.round(format.bitrate / 1000) },
                    expiresAt: Number.isFinite(expires) ? Date.now() + expires * 1000 : Date.now() + 5 * 3_600_000
                };
            } catch (error) {
                lastError = new StreamError('network', error instanceof Error ? error.message : String(error), ref);
                break;
            }
        }
        throw lastError ?? new StreamError('unknown', 'No player client answered', ref);
    }

    private browse(browseId: string, params?: string, signal?: AbortSignal): Promise<unknown> {
        return this.post('browse', { browseId, ...(params ? { params } : {}) }, signal, true);
    }

    private post(endpoint: 'search' | 'browse' | 'next', body: Record<string, unknown>, signal?: AbortSignal, cacheable = endpoint !== 'next'): Promise<unknown> {
        if (!cacheable) {
            return this.send(endpoint, body, signal);
        }
        return this.responses.getOrLoad(`${endpoint}:${JSON.stringify(body)}`, () => this.send(endpoint, body, signal));
    }

    private async send(endpoint: 'search' | 'browse' | 'next', body: Record<string, unknown>, signal?: AbortSignal): Promise<unknown> {
        const response = await this.http.request({
            url: `${INNERTUBE_BASE}/${endpoint}?key=${API_KEY}`,
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Origin: 'https://music.youtube.com', 'User-Agent': WEB_USER_AGENT },
            body: { context: WEB_REMIX_CONTEXT, ...body },
            signal
        });
        const json = await response.json();
        if (isRecord(json) && isRecord(json.error)) {
            throw new Error(text(json.error, 'message') ?? 'YouTube Music returned an error');
        }
        return json;
    }
}
