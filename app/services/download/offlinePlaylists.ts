import { get } from 'svelte/store';
import { OfflinePlaylistStore, offlinePlaylistKey, planPlaylistSync } from '~/core/download/offlinePlaylists';
import { playlistReason } from '~/core/download/reasons';
import type { Track } from '~/core/model/types';
import { downloads, tidalAuth, tidalClient } from '~/services/app';
import { TidalApiError } from '~/sources/tidal/client';
import { mapTrack } from '~/sources/tidal/mappers';
import { MIX_REF_PREFIX } from '~/sources/tidal/mixes';
import { loadPlaylistRevision } from '~/sources/tidal/playlistRevision';
import { tidalSession } from '../tidal/TidalLoginService';
import { lazyPort } from './index';
import { networkVersion } from './network';

export const offlinePlaylists = new OfflinePlaylistStore(lazyPort);

const MIN_INTERVAL_MS = 15 * 60_000;
let running: Promise<number> | undefined;
let lastRun = 0;

/** Only the playlists of an account have a revision to watch: a mix is rebuilt by Tidal and a local playlist is edited here. */
export const canKeepOffline = (remoteId: string | undefined): remoteId is string => !!remoteId && !remoteId.startsWith(MIX_REF_PREFIX);

const reasonOf = (remoteId: string) => playlistReason(offlinePlaylistKey('tidal', remoteId));
const heldBy = (reason: string) => downloads.list().filter((item) => item.reasons.includes(reason));

/** "Download" on a Tidal playlist: queues its songs and keeps the playlist in sync from now on (see `syncOfflinePlaylists`). Resolves with how many songs were new. */
export async function keepPlaylistOffline(options: { remoteId: string; title: string; tracks: readonly Track[] }): Promise<number> {
    const key = offlinePlaylistKey('tidal', options.remoteId);
    const revision = await loadPlaylistRevision(tidalClient, options.remoteId).catch(() => undefined);
    await offlinePlaylists.put({ key, source: 'tidal', remoteId: options.remoteId, title: options.title, revision });
    const { queued } = await downloads.enqueue(options.tracks, { kind: 'playlist', playlist: options.title }, reasonOf(options.remoteId));
    return queued;
}

export async function isPlaylistKeptOffline(remoteId: string): Promise<boolean> {
    return !!(await offlinePlaylists.get(offlinePlaylistKey('tidal', remoteId)));
}

/** The playlist is no longer kept: the songs only it held are deleted, the ones another reason holds stay. */
export async function stopKeepingPlaylistOffline(remoteId: string): Promise<number> {
    const reason = reasonOf(remoteId);
    await offlinePlaylists.remove(offlinePlaylistKey('tidal', remoteId));
    return downloads.release(
        heldBy(reason).map((item) => item.key),
        reason
    );
}

async function syncOne(entry: { key: string; remoteId: string; title: string; revision?: string }, force: boolean): Promise<boolean> {
    const revision = await loadPlaylistRevision(tidalClient, entry.remoteId);
    if (!force && revision !== undefined && revision === entry.revision) {
        return false;
    }
    const tracks = (await tidalClient.playlistTracks(entry.remoteId)).map(mapTrack);
    const reason = reasonOf(entry.remoteId);
    const plan = planPlaylistSync(
        heldBy(reason).map((item) => item.key),
        tracks
    );
    await downloads.release(plan.release, reason);
    await downloads.enqueue(plan.add, { kind: 'playlist', playlist: entry.title }, reason);
    await offlinePlaylists.markSynced(entry.key, revision);
    return true;
}

/** Compares each kept playlist with what Tidal has now and downloads what it gained, deletes what only it held and it lost. A playlist Tidal no longer has is let go. Resolves with how many changed. */
export function syncOfflinePlaylists(force = false): Promise<number> {
    if (running) {
        return running;
    }
    running = (async () => {
        if (!tidalAuth.isLoggedIn) {
            return 0;
        }
        let changed = 0;
        for (const entry of await offlinePlaylists.list()) {
            try {
                changed += (await syncOne(entry, force)) ? 1 : 0;
            } catch (error) {
                if (error instanceof TidalApiError && error.status === 404) {
                    await stopKeepingPlaylistOffline(entry.remoteId);
                } else {
                    console.warn('offline playlist sync failed', entry.key, error instanceof Error ? error.message : error);
                }
            }
        }
        lastRun = Date.now();
        return changed;
    })().finally(() => {
        running = undefined;
    });
    return running;
}

/** Syncs at start, after a sign in and when the connection changed, at most every quarter of an hour. */
export function startOfflinePlaylists() {
    const run = () => {
        if (Date.now() - lastRun >= MIN_INTERVAL_MS) {
            void syncOfflinePlaylists().catch((error) => console.error('offline playlists', error));
        }
    };
    tidalSession.subscribe(({ loggedIn }) => loggedIn && run());
    networkVersion.subscribe(() => get(tidalSession).loggedIn && run());
}
