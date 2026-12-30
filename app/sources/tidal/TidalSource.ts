import { emptySearchResults, type Album, type AlbumPage, type Artist, type ArtistPage, type AudioTier, type Entity, type Playlist, type PlaylistPage, type SearchResults, type Shelf, type SourceRef, type Track } from '~/core/model/types';
import { type PageOptions, type SearchOptions, type Source, type SourceAccount, type SourceCapabilities, type SourceGenre, StreamError, type StreamContext, type StreamInfo } from '~/core/source';
import { capTier } from '~/core/tidal/account';
import { TidalLoginError } from './auth';
import { TidalApiError, type TidalClient } from './client';
import type { TidalAlbumJson, TidalArtistJson, TidalTrackJson } from './mappers';
import { mapAlbum, mapArtist, mapPlaylist, mapTrack } from './mappers';
import { MIX_REF_PREFIX, parseGenres, parseMixes } from './mixes';

const TIER_ORDER: AudioTier[] = ['low', 'medium', 'high', 'max'];
const rank = (tier: AudioTier) => TIER_ORDER.indexOf(tier === 'atmos' ? 'max' : tier);
const ATMOS_FORMAT = 'EAC3_JOC';

const FORMAT_OF_TIER: Record<Exclude<AudioTier, 'atmos'>, string> = {
    max: 'FLAC_HIRES',
    high: 'FLAC',
    medium: 'AACLC',
    low: 'HEAACV1'
};

const SOUND_QUALITY_OF_TIER: Record<Exclude<AudioTier, 'atmos'>, string> = {
    max: 'HI_RES_LOSSLESS',
    high: 'LOSSLESS',
    medium: 'HIGH',
    low: 'LOW'
};

/** The tiers a play asks for, the ceiling first. The ceiling is not an exact tier: a hi-res refusal is the common case and the next rung is the answer. */
export function tierLadder(ceiling: AudioTier): Exclude<AudioTier, 'atmos'>[] {
    const start = TIER_ORDER.indexOf(ceiling === 'atmos' ? 'max' : ceiling);
    return TIER_ORDER.slice(0, start + 1).reverse() as Exclude<AudioTier, 'atmos'>[];
}

/** What the app decides about Tidal playback; read at each play, so a setting changed in Settings applies to the next track. */
export interface TidalPolicy {
    /** The best tier the subscription allows; undefined when unknown or when limits are ignored. */
    tierCap?: () => AudioTier | undefined;
    /** Plays (or downloads) the Dolby Atmos version of a track that has one. Only used from High up. */
    preferAtmos?: (forDownload: boolean) => boolean;
}

function toStreamError(error: unknown, ref: SourceRef): StreamError {
    if (error instanceof StreamError) {
        return error;
    }
    if (error instanceof TidalLoginError) {
        return new StreamError('login-required', error.message, ref);
    }
    if (error instanceof TidalApiError) {
        if (error.status === 403 || error.status === 451) {
            return new StreamError('region', error.message, ref);
        }
        if (error.status === 401 || error.status === 404 || error.status === 400) {
            return new StreamError(error.isAssetNotReady ? 'unavailable' : 'quality', error.message, ref);
        }
    }
    return new StreamError('network', error instanceof Error ? error.message : String(error), ref);
}

function tidalIdOf(entity: { refs: readonly SourceRef[] }): string | undefined {
    return entity.refs.find((ref) => ref.source === 'tidal')?.id;
}

function createAccount(client: TidalClient): SourceAccount {
    return {
        async favourites(kind, signal) {
            const call = { signal };
            if (kind === 'track') {
                return (await client.favourites<TidalTrackJson>('track', call)).map((entry) => mapTrack(entry.item));
            }
            return kind === 'album' ? (await client.favourites<TidalAlbumJson>('album', call)).map((entry) => mapAlbum(entry.item)) : (await client.favourites<TidalArtistJson>('artist', call)).map((entry) => mapArtist(entry.item));
        },
        async setFavourite(entity, liked) {
            const id = tidalIdOf(entity);
            if (id) {
                await (liked ? client.addFavourite(entity.kind, id) : client.removeFavourite(entity.kind, id));
            }
        },
        async playlists(signal) {
            return (await client.userPlaylists({ signal })).map(mapPlaylist);
        },
        async createPlaylist(title, description = '') {
            return mapPlaylist(await client.createPlaylist(title, description));
        },
        renamePlaylist: (id, title, description = '') => client.editPlaylist(id, title, description),
        deletePlaylist: (id) => client.deletePlaylist(id),
        async addToPlaylist(id, tracks, duplicates = false) {
            const ids = tracks.flatMap((track) => tidalIdOf(track) ?? []);
            if (ids.length) {
                await client.addToPlaylist(id, ids, duplicates);
            }
        },
        removeFromPlaylist: (id, index) => client.removeFromPlaylist(id, index),
        moveInPlaylist: (id, from, to) => client.moveInPlaylist(id, from, to)
    };
}

export class TidalSource implements Source {
    readonly id = 'tidal' as const;
    readonly capabilities: SourceCapabilities = { search: true, home: true, similarArtists: true, radio: true, lyrics: false, download: true, account: true };
    readonly account: SourceAccount;

    constructor(
        private readonly client: TidalClient,
        private readonly policy: TidalPolicy = {}
    ) {
        this.account = createAccount(client);
    }

    /** The playlists the user created, which `account.addToPlaylist` and `removeFromPlaylist` can change. Not the favourited ones. */
    async ownedPlaylists(signal?: AbortSignal): Promise<Playlist[]> {
        return (await this.client.ownedPlaylists({ signal })).map(mapPlaylist);
    }

    async search(query: string, options: SearchOptions = {}): Promise<SearchResults> {
        const json = await this.client.search(query, options.limit, { signal: options.signal });
        return {
            ...emptySearchResults(),
            tracks: json.tracks.items.map(mapTrack),
            albums: json.albums.items.map(mapAlbum),
            artists: json.artists.items.map(mapArtist),
            playlists: json.playlists.items.map(mapPlaylist)
        };
    }

    /** The tracks of the catalog with this ISRC (a recording can have several: remasters, regional editions). */
    async byIsrc(isrc: string, signal?: AbortSignal): Promise<Track[]> {
        return (await this.client.tracksByIsrc(isrc, { signal })).map(mapTrack);
    }

    /** The user's mixes as one shelf of playlists. Signed out there are none, which is not a failure. */
    async home(): Promise<Shelf[]> {
        try {
            const mixes = parseMixes(await this.client.mixes());
            return mixes.length ? [{ id: 'mixes', title: 'Made for you', items: mixes }] : [];
        } catch (error) {
            if (error instanceof TidalLoginError) {
                return [];
            }
            throw error;
        }
    }

    async genres(options: PageOptions = {}): Promise<SourceGenre[]> {
        return parseGenres(await this.client.genres({ signal: options.signal }));
    }

    async artist(id: string, options: PageOptions = {}): Promise<ArtistPage> {
        const call = { signal: options.signal };
        const [artist, topTracks, albums, singles, appearsOn, similar, bio] = await Promise.all([
            this.client.artist(id, call),
            this.client.artistTopTracks(id, 20, call),
            this.client.artistAlbums(id, undefined, call),
            this.client.artistAlbums(id, 'EPSANDSINGLES', call),
            this.client.artistAlbums(id, 'COMPILATIONS', call).catch(() => []),
            this.client.artistSimilar(id, call).catch(() => []),
            this.client.artistBio(id, call).catch(() => undefined)
        ]);
        return {
            artist: mapArtist(artist),
            bio,
            topTracks: topTracks.map(mapTrack),
            albums: [...albums, ...singles].map(mapAlbum),
            appearsOn: appearsOn.map(mapAlbum),
            similar: similar.map(mapArtist)
        };
    }

    async album(id: string, options: PageOptions = {}): Promise<AlbumPage> {
        const call = { signal: options.signal };
        const [album, tracks] = await Promise.all([this.client.album(id, call), this.client.albumTracks(id, call)]);
        return { album: mapAlbum(album), tracks: tracks.map(mapTrack) };
    }

    async playlist(id: string, options: PageOptions = {}): Promise<PlaylistPage> {
        const call = { signal: options.signal };
        if (id.startsWith(MIX_REF_PREFIX)) {
            const tracks = await this.client.mixItems(id.slice(MIX_REF_PREFIX.length), call);
            return { playlist: { kind: 'playlist', title: 'Mix', trackCount: tracks.length, refs: [{ source: 'tidal', id }] }, tracks: tracks.map(mapTrack) };
        }
        const [playlist, tracks] = await Promise.all([this.client.playlist(id, call), this.client.playlistTracks(id, call)]);
        return { playlist: mapPlaylist(playlist), tracks: tracks.map(mapTrack) };
    }

    async radio(seed: Entity): Promise<Track[]> {
        const seedRef = seed.refs.find((ref) => ref.source === 'tidal');
        if (!seedRef) {
            throw new Error('Tidal cannot start a radio from an item it does not know');
        }
        const tracks = seed.kind === 'artist' ? await this.client.artistRadio(seedRef.id) : await this.client.trackRadio(seedRef.id);
        return tracks.map(mapTrack);
    }

    async resolveStream(ref: SourceRef, context: StreamContext): Promise<StreamInfo> {
        const ceiling = capTier(context.maxTier, this.policy.tierCap?.());
        let lastError: unknown;
        if (ref.quality?.atmos && rank(ceiling) >= rank('high') && this.policy.preferAtmos?.(context.forDownload === true)) {
            try {
                return this.streamOf(await this.client.hlsManifest(ref.id, ATMOS_FORMAT), 'atmos');
            } catch (error) {
                // an Atmos refusal is not the end of the track: the stereo ladder is tried next
                lastError = error;
                if (error instanceof TidalLoginError) {
                    throw toStreamError(error, ref);
                }
            }
        }
        for (const tier of tierLadder(ceiling)) {
            try {
                return this.streamOf(await this.client.hlsManifest(ref.id, FORMAT_OF_TIER[tier]), tier);
            } catch (error) {
                lastError = error;
                if (!(error instanceof TidalApiError) || error.status === 401 && !error.isAssetNotReady) {
                    break;
                }
            }
        }
        try {
            const tier = tierLadder(ceiling)[0];
            const url = await this.client.directStreamUrl(ref.id, SOUND_QUALITY_OF_TIER[tier]);
            return { url, kind: 'progressive', quality: { tier: 'high', codec: 'flac' } };
        } catch (error) {
            throw toStreamError(error instanceof TidalApiError || !lastError ? error : lastError, ref);
        }
    }

    private streamOf(manifest: { url: string; gain?: number; albumGain?: number }, tier: AudioTier): StreamInfo {
        return { url: manifest.url, kind: 'hls', quality: { tier }, gain: manifest.gain, albumGain: manifest.albumGain };
    }
}
