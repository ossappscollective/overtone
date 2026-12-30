import { foldText } from '../match/normalize';
import type { Album, Artist, Playlist, SourceId, Track } from '../model/types';
import { refSources } from './identity';

export type LibrarySort = 'recentlyAdded' | 'title' | 'artist' | 'releaseDate' | 'mostPlayed' | 'duration' | 'created' | 'updated';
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
    /** A playlist's length; a track carries its own. */
    durationMs?: number;
    /** Epoch ms a playlist was created / last changed, when its source tells. */
    createdAt?: number;
    updatedAt?: number;
}

export interface LibraryFilter {
    sort: LibrarySort;
    /** Items found under at least one of these sources; empty means all. A downloaded copy counts for its origin source and for `local`. */
    sources: readonly SourceId[];
    downloadedOnly: boolean;
    losslessOnly: boolean;
    /** Words that must all appear in the title, artists, album, owner or description. Typed in the Library, not kept between launches. */
    text?: string;
}

export const DEFAULT_LIBRARY_FILTER: LibraryFilter = { sort: 'recentlyAdded', sources: [], downloadedOnly: false, losslessOnly: false };

export const LIBRARY_SORTS: readonly { id: LibrarySort; label: string }[] = [
    { id: 'recentlyAdded', label: 'Recently added' },
    { id: 'title', label: 'Title' },
    { id: 'artist', label: 'Artist' },
    { id: 'releaseDate', label: 'Release date' },
    { id: 'mostPlayed', label: 'Most played' },
    { id: 'duration', label: 'Duration' },
    { id: 'created', label: 'Created' },
    { id: 'updated', label: 'Last updated' }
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

function durationOf(item: LibraryItem): number {
    return item.entity.kind === 'track' ? item.entity.durationMs : (item.durationMs ?? 0);
}

/** The newest first; an item without a date goes last. */
const newestFirst = (first: number | undefined, second: number | undefined) => (first && second ? second - first : Number(!first) - Number(!second));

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
    mostPlayed: (first, second) => second.playCount - first.playCount,
    // the longest first; an item without a length goes last
    duration: (first, second) => {
        const [firstLength, secondLength] = [durationOf(first), durationOf(second)];
        return !firstLength || !secondLength ? Number(!firstLength) - Number(!secondLength) : secondLength - firstLength;
    },
    created: (first, second) => newestFirst(first.createdAt, second.createdAt),
    updated: (first, second) => newestFirst(first.updatedAt, second.updatedAt)
};

function searchTextOf(entity: LibraryEntity): string {
    switch (entity.kind) {
        case 'track':
            return [entity.title, entity.version, ...entity.artists.map((artist) => artist.name), entity.album?.title].join(' ');
        case 'album':
            return [entity.title, entity.version, ...entity.artists.map((artist) => artist.name)].join(' ');
        case 'artist':
            return entity.name;
        case 'playlist':
            return [entity.title, entity.owner, entity.description].join(' ');
    }
}

/** Every word of `text` appears somewhere in the entity, whatever the case or the accents. */
export function matchesText(entity: LibraryEntity, text: string | undefined): boolean {
    const words = foldText(text ?? '').split(/\s+/).filter(Boolean);
    if (!words.length) {
        return true;
    }
    const haystack = foldText(searchTextOf(entity));
    return words.every((word) => haystack.includes(word));
}

export function filterLibrary<E extends LibraryEntity>(items: readonly LibraryItem<E>[], filter: LibraryFilter): LibraryItem<E>[] {
    return items.filter((item) => {
        if (filter.downloadedOnly && !item.downloaded) {
            return false;
        }
        if (filter.losslessOnly && !item.lossless) {
            return false;
        }
        if (!matchesText(item.entity, filter.text)) {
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
