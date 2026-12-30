import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { LikeOutbox, retryDelayMs } from '~/core/library/LikeOutbox';
import type { IdentityEntity } from '~/core/library/identity';
import { LikeReconciler, RECONCILE_LIMIT, type ReconcileResult } from '~/core/library/LikeReconcile';
import { LikeSync, type LikeState, type PullResult, shouldPull } from '~/core/library/LikeSync';
import { positionsOfTidalTrack } from '~/core/library/tidalPlaylist';
import type { Playlist, Track, Video } from '~/core/model/types';
import { TidalClient } from '~/sources/tidal/client';
import { TidalSource } from '~/sources/tidal/TidalSource';
import { tidalAuth } from '../app';
import { nativeHttp } from '../http';
import { tidalSession } from '../tidal/TidalLoginService';
import { flushCollection, pullCollection, startCollectionSync } from './collection';
import { libraryPort } from './port';
import { favourites, likeDeclines, links, remoteFavourites } from './stores';

const PULL_INTERVAL_MS = 6 * 3_600_000;
const RECONCILE_INTERVAL_MS = 6 * 3_600_000;
const RECONCILE_DELAY_MS = 4000;
const KEY_RECONCILED_AT = 'tidal_likes_reconciled_at';
const KEY_PULLED_AT = 'tidal_favourites_pulled_at';
const KEY_PULLED_USER = 'tidal_favourites_pulled_user';

const tidalClient = new TidalClient(nativeHttp, tidalAuth);
const tidal = new TidalSource(tidalClient);
const outbox = new LikeOutbox(libraryPort);
const sync = new LikeSync({ favourites, outbox, remote: remoteFavourites, declines: likeDeclines, account: () => (tidalAuth.isLoggedIn ? tidal.account : undefined), now: Date.now });

const reconciler = new LikeReconciler({
    favourites,
    links,
    declines: likeDeclines,
    remote: remoteFavourites,
    lookup: {
        byIsrc: (isrc, signal) => tidal.byIsrc(isrc, signal),
        search: async (query, signal) => {
            const { tracks, albums, artists } = await tidal.search(query, { limit: 10, signal });
            return { tracks, albums, artists };
        }
    },
    now: Date.now
});

/** Counts up when the Tidal favourites brought something new or took something away, so a list that shows them knows to reload. */
export const tidalFavouritesVersion = writable(0);
/** Counts up when the outbox changed (a like left, or was queued, or got its Tidal match): what draws the "not synced" marker redraws. */
export const likeSyncVersion = writable(0);

let retryTimer: ReturnType<typeof setTimeout> | undefined;
let reconcileTimer: ReturnType<typeof setTimeout> | undefined;
let pulling: Promise<void> | undefined;
let started = false;

/** Sends what is queued; what fails is tried again after its backoff. Never throws. */
export async function flushLikes(): Promise<void> {
    try {
        const { failed, sent } = await sync.flush();
        DEV_LOG && console.log('tidal likes flushed', sent, failed);
        likeSyncVersion.update((version) => version + 1);
        if (failed && !retryTimer) {
            retryTimer = setTimeout(() => {
                retryTimer = undefined;
                void flushLikes();
            }, retryDelayMs(1));
        }
    } catch (error) {
        console.error('likes flush failed', error);
    }
}

async function pull(force: boolean): Promise<PullResult | undefined> {
    const { userId } = tidalAuth.session;
    const lastAt = ApplicationSettings.getString(KEY_PULLED_USER, '') === String(userId) ? ApplicationSettings.getNumber(KEY_PULLED_AT, 0) : undefined;
    if (!tidalAuth.isLoggedIn || !shouldPull(lastAt || undefined, Date.now(), PULL_INTERVAL_MS, force)) {
        return undefined;
    }
    const result = await sync.pull();
    ApplicationSettings.setString(KEY_PULLED_USER, String(userId));
    ApplicationSettings.setNumber(KEY_PULLED_AT, Date.now());
    const changed = (counts: PullResult['imported']) => counts.track + counts.album + counts.artist;
    if (changed(result.imported) + changed(result.removed)) {
        tidalFavouritesVersion.update((version) => version + 1);
    }
    likeSyncVersion.update((version) => version + 1);
    DEV_LOG && console.log('tidal favourites imported', JSON.stringify(result.imported), 'removed', JSON.stringify(result.removed));
    return result;
}

/** Imports the Tidal favourites unless that was done for this user a few hours ago (`force` skips the check). Never throws. */
export function pullTidalFavourites(force = false): Promise<void> {
    pulling ??= pull(force)
        .then(() => undefined)
        .catch((error) => console.error('tidal favourites pull failed', error))
        .finally(() => (pulling = undefined));
    return pulling;
}

/**
 * Looks for the Tidal copy of the likes that have none and queues their push (throttled, a few searches per run; `force` skips the throttle). Never throws.
 */
export async function reconcileLikes(force = false): Promise<ReconcileResult | undefined> {
    const lastAt = ApplicationSettings.getNumber(KEY_RECONCILED_AT, 0);
    if (!tidalAuth.isLoggedIn || !shouldPull(lastAt || undefined, Date.now(), RECONCILE_INTERVAL_MS, force)) {
        return undefined;
    }
    try {
        const result = await reconciler.run();
        // a run that hit its cap leaves likes unchecked: the next start goes on instead of waiting out the interval
        if (!result.failed && result.checked < RECONCILE_LIMIT) {
            ApplicationSettings.setNumber(KEY_RECONCILED_AT, Date.now());
        }
        DEV_LOG && console.log('tidal likes reconciled', JSON.stringify(result));
        if (result.matched) {
            tidalFavouritesVersion.update((version) => version + 1);
            await flushLikes();
        }
        return result;
    } catch (error) {
        console.error('likes reconcile failed', error);
        return undefined;
    }
}

/** Where a liked item stands against the Tidal account, for the "not synced" marker; undefined when it is not liked or Tidal is signed out (nothing to sync with). */
export async function likeStateOf(entity: IdentityEntity): Promise<LikeState | undefined> {
    return tidalAuth.isLoggedIn ? sync.stateOf(entity) : undefined;
}

/** The same for a list of liked items (their own refs, one outbox read); empty marks when signed out. */
export async function likeStatesOf(entities: readonly IdentityEntity[]): Promise<(LikeState | undefined)[]> {
    return tidalAuth.isLoggedIn ? sync.statesOf(entities) : entities.map(() => undefined);
}

/** "Sync now": sends what is queued, imports the account's favourites, and says what happened in one line. Never throws. */
export async function syncTidalNow(): Promise<string> {
    if (!tidalAuth.isLoggedIn) {
        return 'Sign in to Tidal first';
    }
    try {
        const { sent, failed } = await sync.flush();
        const result = await pull(true);
        const matched = (await reconcileLikes(true))?.matched ?? 0;
        const imported = result ? result.imported : { track: 0, album: 0, artist: 0 };
        const parts = [
            imported.track ? `${imported.track} ${imported.track === 1 ? 'song' : 'songs'}` : '',
            imported.album ? `${imported.album} ${imported.album === 1 ? 'album' : 'albums'}` : '',
            imported.artist ? `${imported.artist} ${imported.artist === 1 ? 'artist' : 'artists'}` : ''
        ].filter(Boolean);
        await flushCollection();
        const collected = await pullCollection(true);
        const removed = result ? result.removed.track + result.removed.album + result.removed.artist : 0;
        return [parts.length || collected ? `Imported ${[...parts, collected].filter(Boolean).join(', ')}` : 'Favourites are up to date', removed ? `${removed} removed on Tidal` : '', matched ? `${matched} found on Tidal` : '', sent ? `sent ${sent}` : '', failed ? `${failed} will be retried` : ''].filter(Boolean).join(' · ');
    } catch (error) {
        console.error('tidal sync failed', error);
        return 'Could not reach Tidal';
    }
}

/** Mirrors every like to the Tidal account and imports its favourites at start and after a sign in. Call once, after the Tidal session is restored. */
export function startTidalSync() {
    if (started) {
        return;
    }
    started = true;
    favourites.subscribe((change) => {
        void sync.record(change).then(flushLikes, (error) => console.error('likes queue failed', error));
        // a like that has no Tidal ref yet: look for its Tidal copy soon, once for a burst of likes
        if (change.liked && !change.learned && !change.refs.some((ref) => ref.source === 'tidal')) {
            clearTimeout(reconcileTimer);
            reconcileTimer = setTimeout(() => void reconcileLikes(true), RECONCILE_DELAY_MS);
        }
    });
    startCollectionSync();
    let wasLoggedIn = false;
    tidalSession.subscribe(({ loggedIn }) => {
        if (loggedIn && !wasLoggedIn) {
            void flushLikes()
                .then(() => pullTidalFavourites())
                .then(() => reconcileLikes());
        }
        wasLoggedIn = loggedIn;
    });
}

/** The playlists of the Tidal account, own and favourited; empty when signed out or when Tidal does not answer. */
export async function tidalPlaylists(signal?: AbortSignal): Promise<Playlist[]> {
    if (!tidalAuth.isLoggedIn) {
        return [];
    }
    return tidal.account.playlists(signal).catch((error) => {
        console.error('tidal playlists failed', error);
        return [];
    });
}

/** The playlists the user created at Tidal, with whether each one holds `track` (looked at four at a time). Rejects when Tidal does not answer. */
export async function writableTidalPlaylists(track?: Track, signal?: AbortSignal): Promise<{ playlist: Playlist; contains: boolean }[]> {
    if (!tidalAuth.isLoggedIn) {
        return [];
    }
    const owned = await tidal.ownedPlaylists(signal);
    const result = owned.map((playlist) => ({ playlist, contains: false }));
    const wanted = track?.refs.some((ref) => ref.source === 'tidal') ? track : undefined;
    for (let start = 0; wanted && start < result.length; start += 4) {
        await Promise.all(
            result.slice(start, start + 4).map(async (entry) => {
                try {
                    const page = await tidal.playlist(entry.playlist.refs[0].id, { signal });
                    entry.contains = positionsOfTidalTrack(page.tracks, wanted).length > 0;
                } catch {
                    entry.contains = false;
                }
            })
        );
    }
    return result;
}

/** Counts up when a Tidal playlist was created, changed or deleted here, so a list that shows them reloads. */
export const tidalPlaylistsVersion = writable(0);
const playlistsChanged = () => tidalPlaylistsVersion.update((version) => version + 1);

/** Whether the signed-in account created this playlist (the only ones Tidal lets it change). */
export function isOwnTidalPlaylist(playlist: Playlist): boolean {
    const { userId } = tidalAuth.session;
    return tidalAuth.isLoggedIn && playlist.refs[0]?.source === 'tidal' && !!userId && playlist.ownerId === String(userId);
}

export async function createTidalPlaylist(title: string, description = ''): Promise<Playlist> {
    const created = await tidal.account.createPlaylist(title, description);
    playlistsChanged();
    return created;
}

export async function renameTidalPlaylist(playlistId: string, title: string, description = ''): Promise<void> {
    await tidal.account.renamePlaylist(playlistId, title, description);
    playlistsChanged();
}

export async function deleteTidalPlaylist(playlistId: string): Promise<void> {
    await tidal.account.deletePlaylist(playlistId);
    playlistsChanged();
}

/** Moves the song at `from` to `to` (0-based, `to` is where it ends up). */
export async function moveInTidalPlaylist(playlistId: string, from: number, to: number): Promise<void> {
    await tidal.account.moveInPlaylist(playlistId, from, to);
    playlistsChanged();
}

export async function removeTidalPlaylistItem(playlistId: string, position: number): Promise<void> {
    await tidal.account.removeFromPlaylist(playlistId, position);
    playlistsChanged();
}

/** Adds the songs or videos (those with a Tidal ref) at the end of a Tidal playlist; a duplicate is refused by Tidal and rejects. Tidal takes a video id on the same `items` call as a song id. */
export async function addToTidalPlaylist(playlistId: string, items: readonly (Track | Video)[], allowDuplicates = false): Promise<void> {
    const ids = items.flatMap((item) => item.refs.find((ref) => ref.source === 'tidal')?.id ?? []);
    if (ids.length) {
        await tidalClient.addToPlaylist(playlistId, ids, allowDuplicates);
    }
    playlistsChanged();
}

/** The songs of `candidates` a Tidal playlist already holds. */
export async function tidalPlaylistHolds(playlistId: string, candidates: readonly Track[]): Promise<Track[]> {
    const page = await tidal.playlist(playlistId);
    return candidates.filter((candidate) => positionsOfTidalTrack(page.tracks, candidate).length > 0);
}

/** Removes every copy of `track` from a Tidal playlist; resolves with how many were removed. */
export async function removeFromTidalPlaylist(playlistId: string, track: Track): Promise<number> {
    const page = await tidal.playlist(playlistId);
    const positions = positionsOfTidalTrack(page.tracks, track);
    for (const position of positions) {
        await tidal.account.removeFromPlaylist(playlistId, position);
    }
    playlistsChanged();
    return positions.length;
}
