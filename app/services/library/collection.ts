import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { CollectionFollows, type CollectionRemote, CollectionSync, type FollowEntry, type FollowKind } from '~/core/library/CollectionFollows';
import { shouldPull } from '~/core/library/LikeSync';
import type { Playlist } from '~/core/model/types';
import { createTidalCollection } from '~/sources/tidal/collection';
import { TidalClient } from '~/sources/tidal/client';
import { MIX_REF_PREFIX } from '~/sources/tidal/mixes';
import { tidalAuth } from '../app';
import { nativeHttp } from '../http';
import { tidalSession } from '../tidal/TidalLoginService';
import { libraryPort } from './port';

const PULL_INTERVAL_MS = 6 * 3_600_000;
const KEY_PULLED_AT = 'tidal_collection_pulled_at';
const KEY_PULLED_USER = 'tidal_collection_pulled_user';

const collection = createTidalCollection({ client: new TidalClient(nativeHttp, tidalAuth), http: nativeHttp, auth: tidalAuth });
export const collectionFollows = new CollectionFollows(libraryPort);

const remote: CollectionRemote = {
    async list(kind, signal) {
        return kind === 'playlist'
            ? (await collection.followedPlaylists(signal)).map((entry) => ({ playlist: entry.playlist, at: entry.followedAt }))
            : (await collection.savedMixes(signal)).map((entry) => ({ playlist: entry.playlist, at: entry.savedAt }));
    },
    set(kind, id, followed, signal) {
        if (kind === 'playlist') {
            return followed ? collection.followPlaylist(id, signal) : collection.unfollowPlaylist(id, signal);
        }
        return followed ? collection.saveMixes([id], signal) : collection.removeMixes([id], signal);
    }
};

const sync = new CollectionSync({ follows: collectionFollows, remote: () => (tidalAuth.isLoggedIn ? remote : undefined), now: Date.now });

/** Counts up when a follow was made, sent or imported, so a list that shows the followed playlists and mixes reloads. */
export const collectionVersion = writable(0);
collectionFollows.subscribe(() => collectionVersion.update((version) => version + 1));

let started = false;

/** Which kind of follow a Tidal playlist entity is: a mix is saved to the collection, a playlist is followed. Undefined for what Tidal cannot follow (an entity of another source). */
export function followKindOf(playlist: Playlist): FollowKind | undefined {
    const id = playlist.refs.find((ref) => ref.source === 'tidal')?.id;
    return id === undefined ? undefined : id.startsWith(MIX_REF_PREFIX) ? 'mix' : 'playlist';
}

export async function isFollowed(playlist: Playlist): Promise<boolean> {
    const kind = followKindOf(playlist);
    const id = playlist.refs.find((ref) => ref.source === 'tidal')?.id;
    return kind !== undefined && id !== undefined && collectionFollows.isFollowed(kind, id);
}

/** Follows or unfollows (saves or removes, for a mix) at once on this device; the Tidal account follows when it can. Never throws for the account: a failed send is retried. */
export async function setFollowed(playlist: Playlist, followed: boolean): Promise<void> {
    const kind = followKindOf(playlist);
    if (!kind) {
        return;
    }
    await collectionFollows.setFollowed(kind, playlist, followed);
    void flushCollection();
}

export function followedMixes(): Promise<FollowEntry[]> {
    return collectionFollows.list('mix');
}

/** Sends the follows that wait; what fails is tried again by the next pass. Never throws. */
export async function flushCollection(): Promise<void> {
    try {
        await sync.flush();
        collectionVersion.update((version) => version + 1);
    } catch (error) {
        console.error('collection flush failed', error);
    }
}

async function pull(force: boolean): Promise<string | undefined> {
    const { userId } = tidalAuth.session;
    const lastAt = ApplicationSettings.getString(KEY_PULLED_USER, '') === String(userId) ? ApplicationSettings.getNumber(KEY_PULLED_AT, 0) : undefined;
    if (!tidalAuth.isLoggedIn || !shouldPull(lastAt || undefined, Date.now(), PULL_INTERVAL_MS, force)) {
        return undefined;
    }
    const { imported, removed } = await sync.pull();
    ApplicationSettings.setString(KEY_PULLED_USER, String(userId));
    ApplicationSettings.setNumber(KEY_PULLED_AT, Date.now());
    DEV_LOG && console.log('tidal collection imported', JSON.stringify(imported), 'removed', JSON.stringify(removed));
    const noun = (count: number, one: string, many: string) => (count ? `${count} ${count === 1 ? one : many}` : '');
    return [noun(imported.playlist, 'playlist', 'playlists'), noun(imported.mix, 'mix', 'mixes')].filter(Boolean).join(', ') || undefined;
}

/** Imports the playlists and mixes the account follows unless that was done a few hours ago (`force` skips the check). Resolves with what was imported, in a few words. Never throws. */
export async function pullCollection(force = false): Promise<string | undefined> {
    try {
        return await pull(force);
    } catch (error) {
        console.error('tidal collection pull failed', error);
        return undefined;
    }
}

/** Sends the waiting follows and imports the account's at start and after a sign in. Call once, after the Tidal session is restored. */
export function startCollectionSync() {
    if (started) {
        return;
    }
    started = true;
    let wasLoggedIn = false;
    tidalSession.subscribe(({ loggedIn }) => {
        if (loggedIn && !wasLoggedIn) {
            void flushCollection().then(() => pullCollection());
        }
        wasLoggedIn = loggedIn;
    });
}
