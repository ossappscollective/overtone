import { clusterAlbums, clusterArtists, clusterTracks } from '../match/cluster';
import { albumFingerprint, artistKey, trackFingerprint } from '../match/normalize';
import type { Album, Artist, QualityInfo, SourceRef, Track } from '../model/types';
import { mergeAlbumCopies, mergeArtistCopies, mergeTrackCopies } from '../unify/merge';
import type { PriorityConfig } from '../unify/priority';
import type { PlayCounts } from './PlayHistoryStore';
import type { LibraryEntity, LibraryItem } from './query';

const LOSSLESS_CODECS = new Set(['flac', 'alac', 'wav', 'aiff', 'ape']);

function isLosslessQuality(ref: SourceRef, quality?: QualityInfo): boolean {
    if (!quality) {
        return false;
    }
    if (quality.codec && LOSSLESS_CODECS.has(quality.codec.toLowerCase())) {
        return true;
    }
    // Tidal's tier `high` is LOSSLESS, `max` is hi-res; YouTube's `high` is a lossy opus / aac
    return (quality.bitDepth ?? 0) >= 16 || quality.tier === 'max' || (quality.tier === 'high' && (ref.origin ?? ref.source) === 'tidal');
}

export function isLossless(refs: readonly SourceRef[]): boolean {
    return refs.some((ref) => isLosslessQuality(ref, ref.quality));
}

export interface LibraryInput<E> {
    entity: E;
    addedAt: number;
    downloaded?: boolean;
    releaseDate?: string;
}

const NO_COUNTS: PlayCounts = { tracks: new Map(), albums: new Map(), artists: new Map() };

function combine<E extends LibraryEntity>(copies: readonly LibraryInput<E>[], merged: E, plays: number): LibraryItem<E> {
    return {
        entity: merged,
        addedAt: Math.max(...copies.map((copy) => copy.addedAt)),
        playCount: plays,
        releaseDate: copies.find((copy) => copy.releaseDate)?.releaseDate,
        downloaded: copies.some((copy) => copy.downloaded),
        lossless: isLossless(merged.refs)
    };
}

/** Liked, scanned and downloaded copies of the same song become one item (same ISRC / MBID / fingerprint), with the latest `addedAt`. */
export function buildTrackItems(inputs: readonly LibraryInput<Track>[], priority: PriorityConfig, counts: PlayCounts = NO_COUNTS): LibraryItem<Track>[] {
    const byTrack = new Map(inputs.map((input) => [input.entity, input] as const));
    return clusterTracks(inputs.map((input) => input.entity)).map((cluster) => {
        const merged = mergeTrackCopies(cluster, priority);
        return combine(
            cluster.flatMap((track) => byTrack.get(track) ?? []),
            merged,
            counts.tracks.get(trackFingerprint(merged)) ?? 0
        );
    });
}

export function buildAlbumItems(inputs: readonly LibraryInput<Album>[], priority: PriorityConfig, counts: PlayCounts = NO_COUNTS): LibraryItem<Album>[] {
    const byAlbum = new Map(inputs.map((input) => [input.entity, input] as const));
    return clusterAlbums(inputs.map((input) => input.entity)).map((cluster) => {
        const merged = mergeAlbumCopies(cluster, priority);
        return combine(
            cluster.flatMap((album) => byAlbum.get(album) ?? []),
            merged,
            counts.albums.get(albumFingerprint(merged)) ?? 0
        );
    });
}

export function buildArtistItems(inputs: readonly LibraryInput<Artist>[], priority: PriorityConfig, counts: PlayCounts = NO_COUNTS): LibraryItem<Artist>[] {
    const byArtist = new Map(inputs.map((input) => [input.entity, input] as const));
    return clusterArtists(inputs.map((input) => input.entity)).map((cluster) => {
        const merged = mergeArtistCopies(cluster, priority);
        return combine(
            cluster.flatMap((artist) => byArtist.get(artist) ?? []),
            merged,
            counts.artists.get(artistKey(merged.name)) ?? 0
        );
    });
}
