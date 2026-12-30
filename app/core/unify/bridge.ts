import { DURATION_TOLERANCE_MS } from '../match/cluster';
import { coreTitle, primaryArtistKey } from '../match/normalize';
import { looselyMatches, textSimilarity } from '../match/similarity';
import type { Album, Artist, Track } from '../model/types';

export interface BridgeMatch<T> {
    candidate: T;
    score: number;
}

export const BRIDGE_THRESHOLD = 0.85;

/** The query to send to another source to find the counterpart of `track`. */
export function bridgeQuery(track: Track): string {
    return `${track.artists[0]?.name ?? ''} ${track.title}`.trim();
}

/**
 * Best counterpart of `target` among what another source answered. Accepts only when the title and lead artist read the same and, when both lengths are known, they agree within the tolerance: a wrong bridge plays the wrong song.
 */
export function pickTrackCounterpart(target: Track, candidates: readonly Track[], threshold = BRIDGE_THRESHOLD): BridgeMatch<Track> | undefined {
    let best: BridgeMatch<Track> | undefined;
    for (const candidate of candidates) {
        if (target.durationMs > 0 && candidate.durationMs > 0 && Math.abs(target.durationMs - candidate.durationMs) > DURATION_TOLERANCE_MS) {
            continue;
        }
        if (!looselyMatches(primaryArtistKey(candidate.artists), primaryArtistKey(target.artists))) {
            continue;
        }
        const titleScore = textSimilarity(coreTitle(candidate.title), coreTitle(target.title));
        const artistScore = textSimilarity(primaryArtistKey(candidate.artists), primaryArtistKey(target.artists));
        const score = titleScore * 0.7 + artistScore * 0.3;
        if (score >= threshold && (!best || score > best.score)) {
            best = { candidate, score };
        }
    }
    return best;
}

export function pickAlbumCounterpart(target: Album, candidates: readonly Album[], threshold = BRIDGE_THRESHOLD): BridgeMatch<Album> | undefined {
    let best: BridgeMatch<Album> | undefined;
    for (const candidate of candidates) {
        if (target.trackCount && candidate.trackCount && Math.abs(target.trackCount - candidate.trackCount) > 2) {
            continue;
        }
        const score = textSimilarity(coreTitle(candidate.title), coreTitle(target.title)) * 0.7 + textSimilarity(primaryArtistKey(candidate.artists), primaryArtistKey(target.artists)) * 0.3;
        if (score >= threshold && (!best || score > best.score)) {
            best = { candidate, score };
        }
    }
    return best;
}

export function pickArtistCounterpart(target: Artist, candidates: readonly Artist[], threshold = 0.95): BridgeMatch<Artist> | undefined {
    let best: BridgeMatch<Artist> | undefined;
    for (const candidate of candidates) {
        const score = textSimilarity(candidate.name, target.name);
        if (score >= threshold && (!best || score > best.score)) {
            best = { candidate, score };
        }
    }
    return best;
}
