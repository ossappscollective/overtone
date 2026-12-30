import type { BrowseMode, Playlist, SourceId } from '../model/types';
import { SOURCE_IDS } from '../model/types';
import type { FollowEntry } from './CollectionFollows';
import type { PlaylistInfo } from './PlaylistStore';
import { DEFAULT_LIBRARY_FILTER, LIBRARY_SORTS, type LibraryFilter, type LibraryItem, type LibrarySort } from './query';

export type LibraryCategory = 'playlists' | 'albums' | 'artists' | 'songs' | 'mixes';

export const LIBRARY_CATEGORIES: readonly { id: LibraryCategory; label: string }[] = [
    { id: 'playlists', label: 'Playlists' },
    { id: 'albums', label: 'Albums' },
    { id: 'artists', label: 'Artists' },
    { id: 'songs', label: 'Songs' },
    { id: 'mixes', label: 'Mixes' }
];

/** Sorts that only make sense for some lists: an album has no creation date, an artist no length. The others are offered everywhere. */
const SORT_CATEGORIES: Partial<Record<LibrarySort, readonly LibraryCategory[]>> = { duration: ['songs', 'playlists'], created: ['playlists'], updated: ['playlists'] };
/** A saved mix has a title and the day it was saved, nothing else to order by. */
const MIX_SORTS: readonly LibrarySort[] = ['recentlyAdded', 'title'];

export function sortsFor(category: LibraryCategory): readonly { id: LibrarySort; label: string }[] {
    return LIBRARY_SORTS.filter((sort) => (category === 'mixes' ? MIX_SORTS.includes(sort.id) : (SORT_CATEGORIES[sort.id]?.includes(category) ?? true)));
}

/** The sort the list is really ordered by: the kept one may not exist for this list (Created on Songs). */
export function effectiveSort(category: LibraryCategory, sort: LibrarySort): LibrarySort {
    return sortsFor(category).some((entry) => entry.id === sort) ? sort : DEFAULT_LIBRARY_FILTER.sort;
}

/** Offline mode: only what is on the device can play, a download counts for `local`. */
export const OFFLINE_DISABLED_SOURCES: readonly SourceId[] = ['tidal', 'youtube'];

/**
 * The filter a list is queried with. The scope control is the app-wide `browseMode`: a single source there wins over the sources picked in the sheet,
 * and offline narrows everything to the device.
 */
export function effectiveFilter(filter: LibraryFilter, mode: BrowseMode, offline: boolean): LibraryFilter {
    if (offline) {
        return { ...filter, sources: ['local'] };
    }
    return mode === 'unified' ? filter : { ...filter, sources: [mode] };
}

export function toggleSource(filter: LibraryFilter, source: SourceId): LibraryFilter {
    const sources = filter.sources.includes(source) ? filter.sources.filter((id) => id !== source) : [...filter.sources, source];
    // picking every source is the same as picking none
    return { ...filter, sources: sources.length === SOURCE_IDS.length ? [] : SOURCE_IDS.filter((id) => sources.includes(id)) };
}

export function isDefaultFilter(filter: LibraryFilter): boolean {
    return filter.sort === DEFAULT_LIBRARY_FILTER.sort && !filter.sources.length && !filter.downloadedOnly && !filter.losslessOnly;
}

export function sortLabel(sort: LibrarySort): string {
    return LIBRARY_SORTS.find((entry) => entry.id === sort)?.label ?? '';
}

/** The primary button of the Sort and filter sheet. */
export function showCountLabel(count: number, category: LibraryCategory): string {
    const noun = { songs: 'song', albums: 'album', artists: 'artist', playlists: 'playlist', mixes: 'mix' }[category];
    return `Show ${count} ${noun}${count === 1 ? '' : 's'}`;
}

export function countText(count: number, noun: string): string {
    return `${count} ${noun}${count === 1 ? '' : 's'}`;
}

/** An own playlist as a list item, so it takes the same filter and sort. `key` is the playlist id; the page looks the info up by it. */
export function playlistItems(infos: readonly PlaylistInfo[]): LibraryItem<Playlist>[] {
    return infos.map((info) => ({
        entity: { kind: 'playlist', key: info.id, title: info.name, owner: info.owner, trackCount: info.trackCount, description: info.description, refs: info.sources.map((source) => ({ source, id: info.id })) },
        addedAt: info.updatedAt,
        playCount: 0,
        downloaded: false,
        lossless: false,
        durationMs: info.durationMs,
        createdAt: info.createdAt,
        updatedAt: info.updatedAt
    }));
}

/** The playlists a source lists for the user, as list items. They come newest first and carry no date: `addedAt` counts down from `now` so that order survives the sort. */
export function remotePlaylistItems(playlists: readonly Playlist[], now: number = Date.now()): LibraryItem<Playlist>[] {
    return playlists.map((playlist, index) => ({ entity: playlist, addedAt: now - index, playCount: 0, downloaded: false, lossless: false, durationMs: playlist.durationMs, createdAt: playlist.createdAt, updatedAt: playlist.updatedAt }));
}

/** The mixes the user saved, as list items dated by the day they were saved (those Tidal does not date keep their order). */
export function mixItems(mixes: readonly { playlist: Playlist; savedAt?: number }[], now: number = Date.now()): LibraryItem<Playlist>[] {
    return mixes.map(({ playlist, savedAt }, index) => ({ entity: playlist, addedAt: savedAt ?? now - index, playCount: 0, downloaded: false, lossless: false }));
}

const SORT_IDS = LIBRARY_SORTS.map((entry) => entry.id);

/** The filter kept between launches; anything that is not a complete filter falls back to the default. */
export function parseLibraryFilter(text: string | undefined): LibraryFilter {
    try {
        const stored: unknown = text ? JSON.parse(text) : undefined;
        if (typeof stored !== 'object' || stored === null) {
            return DEFAULT_LIBRARY_FILTER;
        }
        const { downloadedOnly, losslessOnly, sort, sources } = stored as Partial<Record<keyof LibraryFilter, unknown>>;
        return {
            sort: SORT_IDS.find((id) => id === sort) ?? DEFAULT_LIBRARY_FILTER.sort,
            sources: Array.isArray(sources) ? SOURCE_IDS.filter((id) => sources.includes(id)) : [],
            downloadedOnly: downloadedOnly === true,
            losslessOnly: losslessOnly === true
        };
    } catch {
        return DEFAULT_LIBRARY_FILTER;
    }
}

/**
 * The playlists of the account with the local follows applied: one the user just followed shows before the account lists it, one just unfollowed is hidden until the removal is sent.
 * `pending` maps the id of a change that waits to what the user wants.
 */
export function withFollows(listed: readonly Playlist[], follows: readonly FollowEntry[], pending: ReadonlyMap<string, boolean>): Playlist[] {
    const idOf = (playlist: Playlist) => playlist.refs[0]?.id ?? '';
    const kept = listed.filter((playlist) => pending.get(idOf(playlist)) !== false);
    const known = new Set(kept.map(idOf));
    return [...follows.filter((entry) => !known.has(entry.sourceId)).map((entry) => entry.entity), ...kept];
}
