import type { SourceId, SourceRef } from '../model/types';

export interface PriorityConfig {
    /** First is preferred: `['local', 'tidal', 'youtube']`. A source missing from the list is never used. */
    order: readonly SourceId[];
    /** Moves local files, downloaded copies included, above everything. */
    offlineFirst?: boolean;
}

export const DEFAULT_PRIORITY: PriorityConfig = { order: ['local', 'tidal', 'youtube'] };

/** Weight in rank fusion: first source 1, then 0.85, 0.7, … never below 0.1. */
export function sourceWeight(source: SourceId, order: readonly SourceId[]): number {
    const position = order.indexOf(source);
    if (position < 0) {
        return 0;
    }
    return Math.max(0.1, 1 - position * 0.15);
}

function rankOf(ref: SourceRef, config: PriorityConfig): number {
    const position = config.order.indexOf(ref.source);
    if (position < 0) {
        return Number.MAX_SAFE_INTEGER;
    }
    const downloadedOffline = ref.source === 'local' && config.offlineFirst ? -1000 : 0;
    // a ref known to fail goes behind every healthy one, but stays: the failure may have been a region change
    const unavailable = ref.available === false ? 100 : 0;
    return position + downloadedOffline + unavailable;
}

/** Refs in the order playback should try them. Refs of a disabled source are dropped. */
export function sortRefs(refs: readonly SourceRef[], config: PriorityConfig): SourceRef[] {
    return refs
        .filter((ref) => config.order.includes(ref.source))
        .map((ref, index) => ({ ref, index }))
        .sort((first, second) => rankOf(first.ref, config) - rankOf(second.ref, config) || first.index - second.index)
        .map(({ ref }) => ref);
}

export function bestRef(refs: readonly SourceRef[], config: PriorityConfig): SourceRef | undefined {
    return sortRefs(refs, config)[0];
}
