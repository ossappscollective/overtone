import type { Album, AlbumType, Artist, AudioMeta, ArtistLite, Artwork, AudioTier, Playlist, QualityInfo, SourceRef, Track } from '~/core/model/types';
import { splitVersion } from '~/core/match/normalize';
import { TIDAL } from './config';

export interface TidalArtistJson {
    id: number;
    name: string;
    picture?: string | null;
}

export interface TidalAlbumJson {
    id: number;
    title: string;
    version?: string | null;
    cover?: string | null;
    numberOfTracks?: number;
    releaseDate?: string;
    type?: string;
    upc?: string;
    explicit?: boolean;
    artist?: TidalArtistJson;
    artists?: TidalArtistJson[];
}

export interface TidalTrackJson {
    id: number;
    title: string;
    version?: string | null;
    duration: number;
    isrc?: string;
    trackNumber?: number;
    volumeNumber?: number;
    explicit?: boolean;
    audioQuality?: string;
    mediaMetadata?: { tags?: string[] };
    replayGain?: number;
    bpm?: number | null;
    key?: string | null;
    keyScale?: string | null;
    artist?: TidalArtistJson;
    artists?: TidalArtistJson[];
    album?: TidalAlbumJson;
    allowStreaming?: boolean;
    streamReady?: boolean;
}

export interface TidalPlaylistJson {
    uuid: string;
    title: string;
    description?: string;
    numberOfTracks?: number;
    /** `numberOfTracks` leaves the videos out, the playlist page lists them. */
    numberOfVideos?: number;
    squareImage?: string | null;
    image?: string | null;
    creator?: { id?: number; name?: string };
    /** `EDITORIAL` for Tidal's own lists, whose cover has the title drawn in. */
    type?: string;
    created?: string;
    lastUpdated?: string;
    /** Seconds. */
    duration?: number;
    publicPlaylist?: boolean;
}

const ARTIST_SIZES = [160, 320, 480, 750];
const ALBUM_SIZES = [80, 160, 320, 640, 1280];
const PLAYLIST_SIZES = [160, 320, 480, 640, 750];

export function tidalImage(imageId: string | null | undefined, sizes: number[]): Artwork | undefined {
    if (!imageId) {
        return undefined;
    }
    return { url: `${TIDAL.imageUrl}/${imageId.replace(/-/g, '/')}/{size}x{size}.jpg`, sizes };
}

function ref(id: string | number): SourceRef {
    return { source: 'tidal', id: String(id) };
}

export function tierOf(audioQuality?: string, tags?: string[]): AudioTier | undefined {
    if (tags?.includes('HIRES_LOSSLESS')) {
        return 'max';
    }
    switch (audioQuality) {
        case 'HI_RES_LOSSLESS':
        case 'HI_RES':
            return 'max';
        case 'LOSSLESS':
            return 'high';
        case 'HIGH':
            return 'medium';
        case 'LOW':
            return 'low';
        default:
            return undefined;
    }
}

function qualityOf(json: TidalTrackJson): QualityInfo | undefined {
    const tier = tierOf(json.audioQuality, json.mediaMetadata?.tags);
    const atmos = json.mediaMetadata?.tags?.includes('DOLBY_ATMOS');
    if (atmos && !tier) {
        return { tier: 'atmos', atmos: true };
    }
    return tier ? { tier, ...(atmos ? { atmos: true } : {}) } : undefined;
}

function audioOf(json: TidalTrackJson): AudioMeta | undefined {
    const bpm = json.bpm || undefined;
    const key = json.key || undefined;
    return bpm || key ? { bpm, key, keyScale: json.keyScale || undefined } : undefined;
}

export function mapArtistLite(json: TidalArtistJson): ArtistLite {
    return { name: json.name, refs: [ref(json.id)] };
}

export function mapArtist(json: TidalArtistJson): Artist {
    return { kind: 'artist', name: json.name, refs: [ref(json.id)], artwork: tidalImage(json.picture, ARTIST_SIZES) };
}

function artistsOf(json: { artist?: TidalArtistJson; artists?: TidalArtistJson[] }): ArtistLite[] {
    const list = json.artists?.length ? json.artists : json.artist ? [json.artist] : [];
    return list.map(mapArtistLite);
}

function albumTypeOf(type?: string): AlbumType | undefined {
    switch (type) {
        case 'ALBUM':
            return 'album';
        case 'SINGLE':
            return 'single';
        case 'EP':
            return 'ep';
        case 'COMPILATION':
            return 'compilation';
        default:
            return undefined;
    }
}

export function mapAlbum(json: TidalAlbumJson): Album {
    const { core, version } = splitVersion(json.title);
    return {
        kind: 'album',
        title: core,
        version: json.version ?? version,
        artists: artistsOf(json),
        refs: [ref(json.id)],
        artwork: tidalImage(json.cover, ALBUM_SIZES),
        upc: json.upc,
        releaseDate: json.releaseDate,
        trackCount: json.numberOfTracks,
        type: albumTypeOf(json.type),
        explicit: json.explicit
    };
}

export function mapTrack(json: TidalTrackJson): Track {
    const { core, version } = splitVersion(json.title);
    const trackRef = ref(json.id);
    const quality = qualityOf(json);
    if (quality) {
        trackRef.quality = quality;
    }
    if (json.allowStreaming === false || json.streamReady === false) {
        trackRef.available = false;
    }
    return {
        kind: 'track',
        title: core,
        version: json.version ?? version,
        artists: artistsOf(json),
        album: json.album ? { title: json.album.title, upc: json.album.upc, refs: [ref(json.album.id)] } : undefined,
        durationMs: json.duration * 1000,
        isrc: json.isrc,
        trackNumber: json.trackNumber,
        discNumber: json.volumeNumber,
        explicit: json.explicit,
        audio: audioOf(json),
        artwork: tidalImage(json.album?.cover, ALBUM_SIZES),
        refs: [trackRef]
    };
}

function withTitleInImage(artwork: Artwork | undefined, titleInImage: boolean): Artwork | undefined {
    return artwork && titleInImage ? { ...artwork, titleInImage } : artwork;
}

/** Tidal writes `2024-01-02T03:04:05.000+0000`: the zone has no colon, which `Date.parse` does not accept everywhere. */
export function parseTidalDate(text: string | undefined): number | undefined {
    const time = text ? Date.parse(text.replace(/([+-]\d\d)(\d\d)$/, '$1:$2')) : Number.NaN;
    return Number.isNaN(time) ? undefined : time;
}

function dateFields(json: TidalPlaylistJson): Pick<Playlist, 'createdAt' | 'updatedAt' | 'durationMs' | 'public'> {
    const createdAt = parseTidalDate(json.created);
    const updatedAt = parseTidalDate(json.lastUpdated);
    return {
        ...(createdAt === undefined ? {} : { createdAt }),
        ...(updatedAt === undefined ? {} : { updatedAt }),
        ...(json.duration ? { durationMs: json.duration * 1000 } : {}),
        ...(json.publicPlaylist === undefined ? {} : { public: json.publicPlaylist })
    };
}

export function mapPlaylist(json: TidalPlaylistJson): Playlist {
    return {
        kind: 'playlist',
        title: json.title,
        description: json.description,
        owner: json.creator?.name,
        ownerId: json.creator?.id === undefined ? undefined : String(json.creator.id),
        trackCount: json.numberOfTracks === undefined && json.numberOfVideos === undefined ? undefined : (json.numberOfTracks ?? 0) + (json.numberOfVideos ?? 0),
        ...dateFields(json),
        artwork: withTitleInImage(tidalImage(json.squareImage ?? json.image, PLAYLIST_SIZES), json.type === 'EDITORIAL'),
        refs: [ref(json.uuid)]
    };
}
