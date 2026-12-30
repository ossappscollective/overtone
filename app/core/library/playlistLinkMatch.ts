import { DURATION_TOLERANCE_MS } from '../match/cluster';
import { normalizeIsrc } from '../match/normalize';
import type { SourceId, Track } from '../model/types';
import { identityOf, sameIdentity } from './identity';

export type SkipReason = 'not-on-source' | 'ambiguous';

export type Resolution = { state: 'matched'; track: Track; remoteId: string; via: 'ref' | 'isrc' | 'fingerprint' } | { state: 'skipped'; reason: SkipReason };

export const SKIP_MESSAGE: Record<SkipReason, string> = { 'not-on-source': 'Not on Tidal', ambiguous: 'Several matches' };

export type SearchTracks = (query: string) => Promise<Track[]>;

/** Two editions this close to the best one cannot be told apart by length. */
const TIE_MS = 1000;

const refAt = (track: Track, source: SourceId) => track.refs.find((ref) => ref.source === source)?.id;

/** The copy of `track` at `source`: its own ref there, else an ISRC or title + artist + duration (3 s) match among what `search` finds. */
export async function resolveOnSource(track: Track, source: SourceId, search: SearchTracks): Promise<Resolution> {
    const own = refAt(track, source);
    if (own) {
        return { state: 'matched', track, remoteId: own, via: 'ref' };
    }
    const found = (await search(`${track.title} ${track.artists[0]?.name ?? ''}`.trim())).filter((candidate) => refAt(candidate, source));
    const identity = identityOf(track);
    const sameCode = identity.code ? found.find((candidate) => normalizeIsrc(candidate.isrc) === identity.code) : undefined;
    if (sameCode) {
        return { state: 'matched', track: sameCode, remoteId: refAt(sameCode, source) ?? '', via: 'isrc' };
    }
    const gap = (candidate: Track) => (track.durationMs && candidate.durationMs ? Math.abs(track.durationMs - candidate.durationMs) : 0);
    const similar = found.filter((candidate) => sameIdentity(identity, identityOf(candidate)) && gap(candidate) <= DURATION_TOLERANCE_MS);
    if (!similar.length) {
        return { state: 'skipped', reason: 'not-on-source' };
    }
    const closest = Math.min(...similar.map(gap));
    const nearest = similar.filter((candidate) => gap(candidate) <= closest + TIE_MS).sort((first, second) => gap(first) - gap(second));
    if (new Set(nearest.map((candidate) => normalizeIsrc(candidate.isrc) ?? `ref:${refAt(candidate, source)}`)).size > 1) {
        return { state: 'skipped', reason: 'ambiguous' };
    }
    return { state: 'matched', track: nearest[0], remoteId: refAt(nearest[0], source) ?? '', via: 'fingerprint' };
}
