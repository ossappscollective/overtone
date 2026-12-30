import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { LikeOutbox, retryDelayMs } from '~/core/library/LikeOutbox';
import { LikeSync, type PullResult, shouldPull } from '~/core/library/LikeSync';
import { positionsOfTidalTrack } from '~/core/library/tidalPlaylist';
import type { Playlist, Track } from '~/core/model/types';
import { TidalClient } from '~/sources/tidal/client';
import { TidalSource } from '~/sources/tidal/TidalSource';
import { tidalAuth } from '../app';
import { nativeHttp } from '../http';
import { tidalSession } from '../tidal/TidalLoginService';
import { libraryPort } from './port';
import { favourites } from './stores';

const PULL_INTERVAL_MS = 6 * 3_600_000;
const KEY_PULLED_AT = 'tidal_favourites_pulled_at';
const KEY_PULLED_USER = 'tidal_favourites_pulled_user';

const tidal = new TidalSource(new TidalClient(nativeHttp, tidalAuth));
const outbox = new LikeOutbox(libraryPort);
const sync = new LikeSync({ favourites, outbox, account: () => (tidalAuth.isLoggedIn ? tidal.account : undefined), now: Date.now });

/** Counts up when the Tidal favourites brought something new, so a list that shows them knows to reload. */
export const tidalFavouritesVersion = writable(0);

let retryTimer: ReturnType<typeof setTimeout> | undefined;
let pulling: Promise<void> | undefined;
let started = false;

/** Sends what is queued; what fails is tried again after its backoff. Never throws. */
export async function flushLikes(): Promise<void> {
    try {
        const { failed, sent } = await sync.flush();
        DEV_LOG && console.log('tidal likes flushed', sent, failed);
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
    if (result.imported.track + result.imported.album + result.imported.artist) {
        tidalFavouritesVersion.update((version) => version + 1);
    }
    DEV_LOG && console.log('tidal favourites imported', JSON.stringify(result.imported));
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

/** "Sync now": sends what is queued, imports the account's favourites, and says what happened in one line. Never throws. */
export async function syncTidalNow(): Promise<string> {
    if (!tidalAuth.isLoggedIn) {
        return 'Sign in to Tidal first';
    }
    try {
        const { sent, failed } = await sync.flush();
        const result = await pull(true);
        const imported = result ? result.imported : { track: 0, album: 0, artist: 0 };
        const parts = [
            imported.track ? `${imported.track} ${imported.track === 1 ? 'song' : 'songs'}` : '',
            imported.album ? `${imported.album} ${imported.album === 1 ? 'album' : 'albums'}` : '',
            imported.artist ? `${imported.artist} ${imported.artist === 1 ? 'artist' : 'artists'}` : ''
        ].filter(Boolean);
        return [parts.length ? `Imported ${parts.join(', ')}` : 'Favourites are up to date', sent ? `sent ${sent}` : '', failed ? `${failed} will be retried` : ''].filter(Boolean).join(' · ');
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
    favourites.subscribe((change) => void sync.record(change).then(flushLikes, (error) => console.error('likes queue failed', error)));
    let wasLoggedIn = false;
    tidalSession.subscribe(({ loggedIn }) => {
        if (loggedIn && !wasLoggedIn) {
            void flushLikes().then(() => pullTidalFavourites());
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

/** Adds the tracks (those with a Tidal ref) at the end of a Tidal playlist; a duplicate is refused by Tidal and rejects. */
export async function addToTidalPlaylist(playlistId: string, tracks: readonly Track[], allowDuplicates = false): Promise<void> {
    await tidal.account.addToPlaylist(playlistId, tracks, allowDuplicates);
    playlistsChanged();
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
