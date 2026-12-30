import { DURATION_TOLERANCE_MS } from '../match/cluster';
import { normalizeIsrc, trackFingerprint } from '../match/normalize';
import type { Entity, SourceId, Track } from '../model/types';
import { fuseRanks } from '../unify/fusion';
import { mergeTracks } from '../unify/merge';
import type { PriorityConfig } from '../unify/priority';

export const RADIO_LIMIT = 100;
/** A radio shorter than this after dropping what was played recently gets those songs back at its end. */
export const MIN_AFTER_RECENTS = 10;

export interface RadioList {
    source: SourceId;
    tracks: readonly Track[];
}

export interface RadioMergeOptions {
    priority: PriorityConfig;
    /** A track seed is not part of its own radio. */
    seed?: Entity;
    /** What the user played lately, newest first. */
    recent?: readonly Track[];
    limit?: number;
    minimumAfterRecents?: number;
}

function isSameSong(first: Track, second: Track): boolean {
    if (first.refs.some((ref) => second.refs.some((other) => other.source === ref.source && other.id === ref.id))) {
        return true;
    }
    const isrc = normalizeIsrc(first.isrc);
    if (isrc && isrc === normalizeIsrc(second.isrc)) {
        return true;
    }
    if (trackFingerprint(first) !== trackFingerprint(second)) {
        return false;
    }
    return first.durationMs <= 0 || second.durationMs <= 0 || Math.abs(first.durationMs - second.durationMs) <= DURATION_TOLERANCE_MS;
}

/**
 * One radio out of what each source offered for the same seed. Songs several sources agree on become one track with every ref and rise in each source's queue (rank fusion); then the queues are
 * read in turn, in priority order, so no source can fill the radio alone. The seed and what was played recently are left out.
 */
export function mergeRadio(lists: readonly RadioList[], options: RadioMergeOptions): Track[] {
    const { priority, seed, recent = [], limit = RADIO_LIMIT, minimumAfterRecents = MIN_AFTER_RECENTS } = options;
    const merged = mergeTracks(
        lists.flatMap((list) => list.tracks),
        priority
    );
    const byRef = new Map(merged.flatMap((track) => track.refs.map((ref) => [`${ref.source}:${ref.id}`, track] as const)));
    const ranked = lists.map((list) => ({
        source: list.source,
        items: [...new Set(list.tracks.map((item) => byRef.get(`${item.refs[0].source}:${item.refs[0].id}`)).filter((item): item is Track => !!item))]
    }));
    const scores = new Map(fuseRanks(ranked, priority).map(({ item, score }) => [item.key, score]));
    const queues = priority.order.map((source) => {
        const items = ranked.find((list) => list.source === source)?.items ?? [];
        return [...items].sort((first, second) => (scores.get(second.key) ?? 0) - (scores.get(first.key) ?? 0));
    });

    const seedTrack = seed?.kind === 'track' ? seed : undefined;
    const taken = new Set<string>();
    const fresh: Track[] = [];
    const replayed: Track[] = [];
    for (let round = 0; fresh.length + replayed.length < limit * 2 && queues.some((queue) => round < queue.length); round++) {
        for (const queue of queues) {
            const item = queue[round];
            if (!item || !item.key || taken.has(item.key) || (seedTrack && isSameSong(item, seedTrack))) {
                continue;
            }
            taken.add(item.key);
            (recent.some((played) => isSameSong(item, played)) ? replayed : fresh).push(item);
        }
    }
    return (fresh.length >= minimumAfterRecents ? fresh : [...fresh, ...replayed]).slice(0, limit);
}
