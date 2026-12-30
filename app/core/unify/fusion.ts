import { emptySearchResults, type Album, type Artist, type SearchResults, type SourceId, type Track } from '../model/types';
import { mergeAlbums, mergeArtists, mergeTracks, tagPlaylists } from './merge';
import { type PriorityConfig, sourceWeight } from './priority';

const RRF_CONSTANT = 60;

export interface RankedList<T> {
    source: SourceId;
    items: readonly T[];
}

/** Reciprocal rank fusion: an item scores the sum, over the lists it is in, of weight / (60 + rank). Present in two sources beats first in one. */
export function fuseRanks<T extends { key?: string }>(lists: readonly RankedList<T>[], config: PriorityConfig, bonus?: (item: T) => number): { item: T; score: number }[] {
    const scores = new Map<string, number>();
    for (const { source, items } of lists) {
        const weight = sourceWeight(source, config.order);
        items.forEach((item, rank) => {
            if (!item.key) {
                return;
            }
            scores.set(item.key, (scores.get(item.key) ?? 0) + weight / (RRF_CONSTANT + rank + 1));
        });
    }
    const byKey = new Map<string, T>();
    for (const { items } of lists) {
        for (const item of items) {
            if (item.key && !byKey.has(item.key)) {
                byKey.set(item.key, item);
            }
        }
    }
    return [...scores.entries()]
        .map(([key, score]) => {
            const item = byKey.get(key) as T;
            return { item, score: score + (bonus?.(item) ?? 0) };
        })
        .sort((first, second) => second.score - first.score);
}

/** Ranks the merged copies by what each source said about its own copies, in the order the sources answered. */
function fuse<T extends { key?: string; refs: { source: SourceId }[] }>(merged: readonly T[], perSource: Partial<Record<SourceId, readonly T[]>>, memberOf: (copy: T, merged: T) => boolean, config: PriorityConfig, bonus?: (item: T) => number): T[] {
    const lists: RankedList<T>[] = [];
    for (const source of config.order) {
        const copies = perSource[source];
        if (!copies?.length) {
            continue;
        }
        lists.push({
            source,
            items: copies.map((copy) => merged.find((candidate) => memberOf(copy, candidate))).filter((item): item is T => !!item)
        });
    }
    return fuseRanks(lists, config, bonus).map(({ item }) => item);
}

function sharesRef<T extends { refs: { source: SourceId; id: string }[] }>(copy: T, merged: T): boolean {
    return copy.refs.some((ref) => merged.refs.some((other) => other.source === ref.source && other.id === ref.id));
}

export interface MergeOptions {
    /** Library membership bonus in the fused score, so what the user owns floats up. */
    isInLibrary?: (item: Track | Album | Artist) => boolean;
    libraryBonus?: number;
}

export interface UnifiedSearchResults extends SearchResults {
    /** Best single entity of any type, for the "Top result" card. */
    top?: Track | Album | Artist;
}

/** Search answers of several sources into one list per type. A source that failed or timed out is simply absent from `perSource`. */
export function mergeSearchResults(perSource: Partial<Record<SourceId, SearchResults>>, config: PriorityConfig, options: MergeOptions = {}): UnifiedSearchResults {
    const sources = config.order.filter((source) => perSource[source]);
    const pick = <K extends keyof SearchResults>(kind: K) => Object.fromEntries(sources.map((source) => [source, perSource[source]?.[kind] ?? []])) as Partial<Record<SourceId, SearchResults[K]>>;
    const flat = <K extends keyof SearchResults>(kind: K) => sources.flatMap((source) => perSource[source]?.[kind] ?? []);
    const bonus = (item: Track | Album | Artist) => (options.isInLibrary?.(item) ? (options.libraryBonus ?? 0.02) : 0);

    const tracks = mergeTracks(flat('tracks'), config);
    const albums = mergeAlbums(flat('albums'), config);
    const artists = mergeArtists(flat('artists'), config);
    const playlists = tagPlaylists(flat('playlists'), config);

    const results = emptySearchResults();
    results.tracks = fuse<Track>(tracks, pick('tracks'), sharesRef, config, bonus);
    results.albums = fuse<Album>(albums, pick('albums'), sharesRef, config, bonus);
    results.artists = fuse<Artist>(artists, pick('artists'), sharesRef, config, bonus);
    results.playlists = playlists;
    return { ...results, top: pickTop(results) };
}

/** Normalised so a lone result is not beaten just because its list was short: the head of each list competes. */
function pickTop(results: SearchResults): Track | Album | Artist | undefined {
    const heads: (Track | Album | Artist | undefined)[] = [results.artists[0], results.tracks[0], results.albums[0]];
    const candidates = heads.filter((head): head is Track | Album | Artist => !!head);
    const multiSource = candidates.filter((candidate) => candidate.refs.length > 1);
    return (multiSource.length ? multiSource : candidates)[0];
}
