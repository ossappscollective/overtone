import { clusterAlbums, clusterArtists, clusterTracks, type ArtistClusterOptions } from '../match/cluster';
import { albumFingerprint, normalizeIsrc, normalizeUpc, trackFingerprint, artistKey } from '../match/normalize';
import type { Album, Artist, Playlist, SourceRef, Track } from '../model/types';
import { type PriorityConfig, sortRefs } from './priority';

function mergeRefs(copies: readonly { refs: SourceRef[] }[], config: PriorityConfig): SourceRef[] {
    const seen = new Set<string>();
    const refs: SourceRef[] = [];
    for (const copy of copies) {
        for (const ref of copy.refs) {
            const identity = `${ref.source}:${ref.origin ?? ''}:${ref.id}`;
            if (!seen.has(identity)) {
                seen.add(identity);
                refs.push(ref);
            }
        }
    }
    return sortRefs(refs, config);
}

/** The copy whose source ranks first supplies the display data, the others fill the holes. */
function leadFirst<T extends { refs: SourceRef[] }>(copies: readonly T[], config: PriorityConfig): T[] {
    const rank = (copy: T) => {
        const first = sortRefs(copy.refs, config)[0];
        return first ? config.order.indexOf(first.source) : Number.MAX_SAFE_INTEGER;
    };
    return copies.map((copy, index) => ({ copy, index })).sort((first, second) => rank(first.copy) - rank(second.copy) || first.index - second.index).map(({ copy }) => copy);
}

function firstDefined<T, K extends keyof T>(copies: readonly T[], field: K): T[K] | undefined {
    return copies.find((copy) => copy[field] !== undefined && copy[field] !== null && copy[field] !== '')?.[field];
}

export function mergeTrackCopies(copies: readonly Track[], config: PriorityConfig): Track {
    const ordered = leadFirst(copies, config);
    const lead = ordered[0];
    const refs = mergeRefs(ordered, config);
    return {
        ...lead,
        key: normalizeIsrc(firstDefined(ordered, 'isrc')) ? `isrc:${normalizeIsrc(firstDefined(ordered, 'isrc'))}` : `fp:${trackFingerprint(lead)}`,
        refs,
        isrc: firstDefined(ordered, 'isrc'),
        mbid: firstDefined(ordered, 'mbid'),
        version: firstDefined(ordered, 'version'),
        artwork: firstDefined(ordered, 'artwork'),
        album: firstDefined(ordered, 'album'),
        explicit: ordered.some((copy) => copy.explicit),
        trackNumber: firstDefined(ordered, 'trackNumber'),
        discNumber: firstDefined(ordered, 'discNumber'),
        durationMs: lead.durationMs || firstDefined(ordered, 'durationMs') || 0
    };
}

export function mergeAlbumCopies(copies: readonly Album[], config: PriorityConfig): Album {
    const ordered = leadFirst(copies, config);
    const lead = ordered[0];
    const upc = normalizeUpc(firstDefined(ordered, 'upc'));
    return {
        ...lead,
        key: upc ? `upc:${upc}` : `fp:${albumFingerprint(lead)}`,
        refs: mergeRefs(ordered, config),
        upc: firstDefined(ordered, 'upc'),
        mbid: firstDefined(ordered, 'mbid'),
        version: firstDefined(ordered, 'version'),
        artwork: firstDefined(ordered, 'artwork'),
        releaseDate: firstDefined(ordered, 'releaseDate'),
        trackCount: firstDefined(ordered, 'trackCount'),
        type: firstDefined(ordered, 'type'),
        explicit: ordered.some((copy) => copy.explicit)
    };
}

export function mergeArtistCopies(copies: readonly Artist[], config: PriorityConfig): Artist {
    const ordered = leadFirst(copies, config);
    const lead = ordered[0];
    const mbid = firstDefined(ordered, 'mbid');
    return {
        ...lead,
        key: mbid ? `mbid:${mbid}` : `name:${artistKey(lead.name)}`,
        refs: mergeRefs(ordered, config),
        mbid,
        artwork: firstDefined(ordered, 'artwork')
    };
}

export function mergeTracks(tracks: readonly Track[], config: PriorityConfig): Track[] {
    return clusterTracks(tracks).map((cluster) => mergeTrackCopies(cluster, config));
}

export function mergeAlbums(albums: readonly Album[], config: PriorityConfig): Album[] {
    return clusterAlbums(albums).map((cluster) => mergeAlbumCopies(cluster, config));
}

export function mergeArtists(artists: readonly Artist[], config: PriorityConfig, options?: ArtistClusterOptions): Artist[] {
    return clusterArtists(artists, options).map((cluster) => mergeArtistCopies(cluster, config));
}

/** Playlists are never merged across sources: the same title in two accounts is two playlists. */
export function tagPlaylists(playlists: readonly Playlist[], config: PriorityConfig): Playlist[] {
    return playlists.map((playlist) => ({ ...playlist, key: `${playlist.refs[0]?.source}:${playlist.refs[0]?.id}`, refs: sortRefs(playlist.refs, config) }));
}
