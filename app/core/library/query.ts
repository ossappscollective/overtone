import { foldText } from '../match/normalize';
import type { Album, Artist, Playlist, SourceId, Track } from '../model/types';
import { refSources } from './identity';

export type LibrarySort = 'recentlyAdded' | 'title' | 'artist' | 'releaseDate' | 'mostPlayed';
export type LibraryEntity = Track | Album | Artist | Playlist;

/** One row of a Library list with what Sort and filter needs to know about it. */
export interface LibraryItem<E extends LibraryEntity = LibraryEntity> {
    entity: E;
    /** Epoch ms the item entered the library: the latest of its like, its scan and its download. */
    addedAt: number;
    playCount: number;
    /** ISO date or year; an album carries its own. */
    releaseDate?: string;
    /** There is a copy on the device that came from a download. */
    downloaded: boolean;
    lossless: boolean;
}

export interface LibraryFilter {
    sort: LibrarySort;
    /** Items found under at least one of these sources; empty means all. A downloaded copy counts for its origin source and for `local`. */
    sources: readonly SourceId[];
    downloadedOnly: boolean;
    losslessOnly: boolean;
}

export const DEFAULT_LIBRARY_FILTER: LibraryFilter = { sort: 'recentlyAdded', sources: [], downloadedOnly: false, losslessOnly: false };

export const LIBRARY_SORTS: readonly { id: LibrarySort; label: string }[] = [
    { id: 'recentlyAdded', label: 'Recently added' },
    { id: 'title', label: 'Title' },
    { id: 'artist', label: 'Artist' },
    { id: 'releaseDate', label: 'Release date' },
    { id: 'mostPlayed', label: 'Most played' }
];

const titleOf = (entity: LibraryEntity) => (entity.kind === 'artist' ? entity.name : entity.title);

function artistOf(entity: LibraryEntity): string {
    switch (entity.kind) {
        case 'track':
        case 'album':
            return entity.artists[0]?.name ?? '';
        case 'artist':
            return entity.name;
        case 'playlist':
            return entity.owner ?? '';
    }
}

function releaseOf(item: LibraryItem): string {
    return item.entity.kind === 'album' ? (item.entity.releaseDate ?? item.releaseDate ?? '') : (item.releaseDate ?? '');
}

const compareText = (first: string, second: string) => foldText(first).localeCompare(foldText(second));

const COMPARATORS: Record<LibrarySort, (first: LibraryItem, second: LibraryItem) => number> = {
    recentlyAdded: (first, second) => second.addedAt - first.addedAt,
    title: (first, second) => compareText(titleOf(first.entity), titleOf(second.entity)),
    artist: (first, second) => compareText(artistOf(first.entity), artistOf(second.entity)) || compareText(titleOf(first.entity), titleOf(second.entity)),
    // the newest first; an item without a date goes last
    releaseDate: (first, second) => {
        const [firstDate, secondDate] = [releaseOf(first), releaseOf(second)];
        return !firstDate || !secondDate ? Number(!firstDate) - Number(!secondDate) : secondDate.localeCompare(firstDate);
    },
    mostPlayed: (first, second) => second.playCount - first.playCount
};

export function filterLibrary<E extends LibraryEntity>(items: readonly LibraryItem<E>[], filter: LibraryFilter): LibraryItem<E>[] {
    return items.filter((item) => {
        if (filter.downloadedOnly && !item.downloaded) {
            return false;
        }
        if (filter.losslessOnly && !item.lossless) {
            return false;
        }
        const sources = refSources(item.entity.refs);
        return !filter.sources.length || filter.sources.some((source) => sources.has(source));
    });
}

/** Filtered then sorted; ties fall back to the title so the order does not jump. */
export function queryLibrary<E extends LibraryEntity>(items: readonly LibraryItem<E>[], filter: LibraryFilter): LibraryItem<E>[] {
    const compare = COMPARATORS[filter.sort];
    return filterLibrary(items, filter).sort((first, second) => compare(first, second) || compareText(titleOf(first.entity), titleOf(second.entity)));
}

/** The number on the primary button of the Sort and filter sheet (`Show 342 songs`): no sort, so it is cheap to call on every change. */
export function countLibrary(items: readonly LibraryItem[], filter: LibraryFilter): number {
    return filterLibrary(items, filter).length;
}
