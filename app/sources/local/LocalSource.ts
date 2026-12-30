import { emptySearchResults, type Album, type AlbumPage, type Artist, type ArtistPage, type Entity, type PlaylistPage, type QualityInfo, type SearchResults, type Shelf, type SourceRef, type Track } from '~/core/model/types';
import { type SearchOptions, type Source, type SourceCapabilities, StreamError, type StreamInfo } from '~/core/source';
import { splitArtists } from './LocalIndex';
import type { LocalLibraryStore } from './LocalLibraryStore';
import { artistKey } from '~/core/match/normalize';
import type { LocalAlbumGroup, LocalArtistSummary, LocalSeed, LocalTrackRow } from './types';

const MIME_BY_CODEC: Record<string, string> = { mp3: 'audio/mpeg', flac: 'audio/flac', aac: 'audio/mp4', alac: 'audio/mp4', m4a: 'audio/mp4', vorbis: 'audio/ogg', ogg: 'audio/ogg', opus: 'audio/ogg', wav: 'audio/wav', wma: 'audio/x-ms-wma' };
const LOSSLESS = new Set(['flac', 'alac', 'wav', 'aiff', 'ape']);

export interface LocalSourceOptions {
    random?: () => number;
    /** Whether the file still exists; a gone file fails the resolve so the hub falls back to another source. */
    exists?: (path: string) => Promise<boolean>;
}

function qualityOf(row: LocalTrackRow): QualityInfo | undefined {
    if (!row.codec && !row.bitrateKbps && !row.sampleRateHz && !row.bitDepth) {
        return undefined;
    }
    const quality: QualityInfo = { codec: row.codec, bitrateKbps: row.bitrateKbps, sampleRateHz: row.sampleRateHz, bitDepth: row.bitDepth };
    if (row.codec && LOSSLESS.has(row.codec)) {
        quality.tier = 'max';
    }
    return Object.fromEntries(Object.entries(quality).filter(([, value]) => value !== undefined));
}

const localRef = (id: string): SourceRef => ({ source: 'local', id });

function artistKeyOf(name: string): string {
    return artistKey(name) || name.trim().toLowerCase();
}

export function mapTrack(row: LocalTrackRow, album?: LocalAlbumGroup): Track {
    const trackRef = localRef(row.id);
    const quality = qualityOf(row);
    if (quality) {
        trackRef.quality = quality;
    }
    return {
        kind: 'track',
        title: row.title,
        artists: splitArtists(row.artist).map((name) => ({ name, refs: [localRef(artistKeyOf(name))] })),
        album: row.album && album ? { title: row.album, refs: [localRef(album.id)] } : undefined,
        durationMs: row.durationMs,
        isrc: row.isrc,
        mbid: row.mbid,
        trackNumber: row.trackNumber,
        discNumber: row.discNumber,
        refs: [trackRef],
        artwork: row.artworkPath ? { url: row.artworkPath } : undefined
    };
}

export function mapAlbum(group: LocalAlbumGroup): Album {
    return {
        kind: 'album',
        title: group.title,
        artists: [{ name: group.artist, refs: group.artistId ? [localRef(group.artistId)] : [] }],
        type: group.compilation ? 'compilation' : 'album',
        releaseDate: group.year ? String(group.year) : undefined,
        trackCount: group.tracks.length,
        refs: [localRef(group.id)],
        artwork: group.artworkPath ? { url: group.artworkPath } : undefined
    };
}

export function mapArtist(summary: LocalArtistSummary): Artist {
    return { kind: 'artist', name: summary.name, refs: [localRef(summary.id)], artwork: summary.artworkPath ? { url: summary.artworkPath } : undefined };
}

export class LocalSource implements Source {
    readonly id = 'local' as const;
    readonly capabilities: SourceCapabilities = { search: true, home: false, similarArtists: true, radio: true, lyrics: false, download: false, account: false };

    constructor(
        private readonly store: LocalLibraryStore,
        private readonly options: LocalSourceOptions = {}
    ) {}

    async search(query: string, options: SearchOptions = {}): Promise<SearchResults> {
        if (!query.trim()) {
            return emptySearchResults();
        }
        const hits = await this.store.search(query, options.limit ?? 30);
        return { tracks: await this.mapTracks(hits.tracks), albums: hits.albums.map(mapAlbum), artists: hits.artists.map(mapArtist), playlists: [] };
    }

    async home(): Promise<Shelf[]> {
        return [];
    }

    async artist(id: string): Promise<ArtistPage> {
        const detail = await this.store.artist(id);
        if (!detail) {
            throw new Error(`Local artist ${id} is not in the library`);
        }
        return { artist: mapArtist(detail.artist), topTracks: await this.mapTracks(detail.tracks), albums: detail.albums.map(mapAlbum), similar: detail.similar.map(mapArtist) };
    }

    async album(id: string): Promise<AlbumPage> {
        const group = await this.store.album(id);
        if (!group) {
            throw new Error(`Local album ${id} is not in the library`);
        }
        return { album: mapAlbum(group), tracks: group.tracks.map((row) => mapTrack(row, group)) };
    }

    async playlist(): Promise<PlaylistPage> {
        throw new Error('The local source has no playlists');
    }

    async radio(seed: Entity): Promise<Track[]> {
        const ref = seed.refs.find((candidate) => candidate.source === 'local');
        if (!ref || seed.kind === 'playlist') {
            return [];
        }
        const target: LocalSeed = { kind: seed.kind, id: ref.id };
        return this.mapTracks(await this.store.radio(target, 50, this.options.random));
    }

    async resolveStream(ref: SourceRef): Promise<StreamInfo> {
        const row = await this.store.track(ref.id);
        if (!row || (this.options.exists && !(await this.options.exists(row.path)))) {
            throw new StreamError('unavailable', `Local file ${row?.path ?? ref.id} is gone`, ref);
        }
        return { url: row.path, kind: 'progressive', mimeType: row.codec ? MIME_BY_CODEC[row.codec] : undefined, quality: qualityOf(row) };
    }

    private async mapTracks(rows: readonly LocalTrackRow[]): Promise<Track[]> {
        return Promise.all(rows.map(async (row) => mapTrack(row, await this.store.albumOf(row))));
    }
}
