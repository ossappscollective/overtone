import { Connectivity } from '@nativescript/core';
import { artworkUrl } from '~/core/model/artwork';
import { type DownloadPorts, DownloadManager } from '~/core/download/DownloadManager';
import { SqlDownloadStore } from '~/core/download/DownloadStore';
import type { SqlPort } from '~/core/db/sqlPort';
import { getDatabase } from '../db/database';
import { nativeHttp } from '../http';
import { refreshOffline } from '../offline';
import { currentDownloadSettings, downloadsHeld, downloadsPaused, wifiOnlyEnabled } from './downloadSettings';
import { showDownloadNotification } from './DownloadNotification';
import { nativeFiles } from './files';
import { networkChanged, onWifi } from './network';
import { nativeTransfer } from './transfer';

const COVER_SIZE = 1280;

/** The database opens on first use, so the manager can be built at import time. */
export const lazyPort: SqlPort = {
    run: async (sql, params) => (await getDatabase()).run(sql, params),
    all: async (sql, params) => (await getDatabase()).all(sql, params),
    get: async (sql, params) => (await getDatabase()).get(sql, params),
    transaction: async (work) => (await getDatabase()).transaction(work),
    close: async () => undefined
};

/** Builds the app's download manager over the native ports. `resolveRef` is the hub's: one ref, its own source. */
export function createDownloads(resolveRef: DownloadPorts['resolveStream']) {
    const manager = new DownloadManager({
        store: new SqlDownloadStore(lazyPort),
        resolveStream: resolveRef,
        http: nativeHttp,
        transfer: nativeTransfer,
        files: nativeFiles,
        settings: currentDownloadSettings,
        allowed: () => !downloadsHeld() && (!wifiOnlyEnabled() || onWifi()),
        // imported late: the lyrics module needs `~/services/app`, which builds this manager
        fetchLyrics: async (track, signal) => {
            const { getLyrics } = await import('~/services/library/lyrics');
            await getLyrics(track, signal);
        },
        fetchCover: async (track, signal) => {
            const url = artworkUrl(track.artwork, COVER_SIZE);
            return url ? nativeTransfer.fetchBytes(url, undefined, signal) : undefined;
        }
    });
    manager.subscribe(showDownloadNotification);
    manager.subscribe((items) => items.filter((item) => item.status === 'failed').forEach((item) => console.log('DOWNLOAD FAILED', item.key, item.error)));
    Connectivity.startMonitoring(() => {
        refreshOffline();
        manager.kick();
        networkChanged();
    });
    downloadsPaused.subscribe(() => manager.kick());
    void manager.start().catch((error) => console.error('downloads start', error));
    return manager;
}
