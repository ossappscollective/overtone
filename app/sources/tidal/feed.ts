import type { Album, Playlist } from '~/core/model/types';
import type { CallOptions, Query, TidalClient } from './client';
import { fetchAll, getJson } from './http';
import { type TidalAlbumJson, type TidalArtistJson, mapAlbum } from './mappers';
import { mapPageMix } from './pages';

/** An entry of the Feed: an album a followed artist put out, or a mix Tidal made from the history. */
export type FeedEntry = { kind: 'album'; album: Album; at?: string } | { kind: 'mix'; mix: Playlist; at?: string };

type Raw = Record<string, unknown>;

const isRaw = (value: unknown): value is Raw => typeof value === 'object' && value !== null && !Array.isArray(value);

/** `v2/feed/activities`, newest first. An activity of a type the app does not know, or whose payload does not read, is dropped (Tidal adds types over time). */
export function parseFeedActivities(json: unknown): FeedEntry[] {
    const activities = isRaw(json) && Array.isArray(json.activities) ? json.activities : [];
    const entries = activities.flatMap((activity, index): { entry: FeedEntry; index: number }[] => {
        const payload = isRaw(activity) && isRaw(activity.followableActivity) ? activity.followableActivity : undefined;
        if (!payload) {
            return [];
        }
        const at = typeof payload.occurredAt === 'string' ? payload.occurredAt : undefined;
        if (payload.activityType === 'NEW_ALBUM_RELEASE' && isRaw(payload.album) && payload.album.id !== undefined) {
            return [{ entry: { kind: 'album', album: mapAlbum(payload.album as unknown as TidalAlbumJson), at }, index }];
        }
        if (payload.activityType === 'NEW_HISTORY_MIX' && isRaw(payload.historyMix)) {
            const mix = mapPageMix(payload.historyMix);
            return mix ? [{ entry: { kind: 'mix', mix, at }, index }] : [];
        }
        return [];
    });
    return entries.sort((first, second) => (second.entry.at ?? '').localeCompare(first.entry.at ?? '') || first.index - second.index).map(({ entry }) => entry);
}

/** The activity feed of the user. Tidal only records what happens after a follow, so a new account has none yet. */
export async function feedActivities(client: TidalClient, userId: number | string, options: CallOptions & { locale?: string } = {}): Promise<FeedEntry[]> {
    const query: Query = { userId: String(userId), locale: options.locale ?? 'en_US' };
    return parseFeedActivities(await getJson(client, 'feed/activities', query, { api: 'v2', signal: options.signal }));
}

/** One release per title and lead artist: Tidal lists a single once per explicit / clean and quality variant. The first one seen stays. */
export function collapseReleases(albums: readonly Album[]): Album[] {
    const seen = new Set<string>();
    return albums.filter((album) => {
        const key = `${album.title.toLowerCase()}|${(album.artists[0]?.name ?? '').toLowerCase()}`;
        if (seen.has(key)) {
            return false;
        }
        seen.add(key);
        return true;
    });
}

/** Newest first; an album without a date goes last. */
export const newestFirst = (albums: readonly Album[]): Album[] => [...albums].sort((first, second) => (second.releaseDate ?? '').localeCompare(first.releaseDate ?? ''));

const RELEASES_BATCH = 4;

/** What the Feed shows when the activity feed has nothing: the latest albums, EPs and singles of the artists the user follows (TidalSwift `newReleasesFromFavouriteArtists`). Artists are asked a few at a time, the API rate-limits. */
export async function newReleasesFromFavouriteArtists(client: TidalClient, options: CallOptions & { number?: number } = {}): Promise<Album[]> {
    const { number = 40, signal } = options;
    const artists = await client.favourites<TidalArtistJson>('artist', { signal });
    const releases: Album[] = [];
    for (let start = 0; start < artists.length && !signal?.aborted; start += RELEASES_BATCH) {
        const batch = artists.slice(start, start + RELEASES_BATCH);
        const lists = await Promise.all(
            batch.flatMap(({ item }) => [
                fetchAll<TidalAlbumJson>(client, `artists/${item.id}/albums`, {}, { max: number, pageSize: number, signal }).catch(() => []),
                fetchAll<TidalAlbumJson>(client, `artists/${item.id}/albums`, { filter: 'EPSANDSINGLES' }, { max: number, pageSize: number, signal }).catch(() => [])
            ])
        );
        releases.push(...lists.flat().map(mapAlbum));
    }
    return newestFirst(collapseReleases(newestFirst(releases))).slice(0, number);
}

export interface FeedResult {
    entries: FeedEntry[];
    /** True when the activity feed was empty and `entries` are the releases of the followed artists instead. */
    fallback: boolean;
}

export async function loadFeed(client: TidalClient, userId: number | string, options: CallOptions & { locale?: string } = {}): Promise<FeedResult> {
    const activities = await feedActivities(client, userId, options).catch(() => undefined);
    if (activities?.length) {
        return { entries: activities, fallback: false };
    }
    const releases = await newReleasesFromFavouriteArtists(client, options);
    return { entries: releases.map((album): FeedEntry => ({ kind: 'album', album, at: album.releaseDate })), fallback: true };
}
