import type { SqlPort, SqlRow } from '../db/sqlPort';
import type { Track } from '../model/types';
import type { RemoteSource } from './DownloadStore';
import { withoutMassRelease } from './reasons';

export interface OfflinePlaylist {
    /** `source:remoteId`, also what `playlistReason` is made from. */
    key: string;
    source: RemoteSource;
    remoteId: string;
    title: string;
    /** What the source said about the playlist at the last sync: a different one means it changed (`sources/tidal/playlistRevision.ts`). Absent: sync every time. */
    revision?: string;
    syncedAt: number;
    createdAt: number;
}

export const offlinePlaylistKey = (source: RemoteSource, remoteId: string) => `${source}:${remoteId}`;

function playlistOf(row: SqlRow): OfflinePlaylist {
    return {
        key: String(row.key),
        source: row.source as RemoteSource,
        remoteId: String(row.remote_id),
        title: String(row.title),
        revision: typeof row.revision === 'string' ? row.revision : undefined,
        syncedAt: Number(row.synced_at),
        createdAt: Number(row.created_at)
    };
}

/** The playlists the user keeps offline. Which tracks they hold is in the downloads' reasons (`playlistReason(key)`). */
export class OfflinePlaylistStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async list(): Promise<OfflinePlaylist[]> {
        return (await this.port.all('SELECT * FROM offline_playlist ORDER BY created_at, key')).map(playlistOf);
    }

    async get(key: string): Promise<OfflinePlaylist | undefined> {
        const row = await this.port.get('SELECT * FROM offline_playlist WHERE key = ?', [key]);
        return row ? playlistOf(row) : undefined;
    }

    async put(playlist: Pick<OfflinePlaylist, 'key' | 'source' | 'remoteId' | 'title' | 'revision'>): Promise<void> {
        const now = this.now();
        await this.port.run(
            `INSERT INTO offline_playlist (key, source, remote_id, title, revision, synced_at, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)
             ON CONFLICT (key) DO UPDATE SET title = excluded.title, revision = excluded.revision, synced_at = excluded.synced_at`,
            [playlist.key, playlist.source, playlist.remoteId, playlist.title, playlist.revision ?? null, now, now]
        );
    }

    async markSynced(key: string, revision: string | undefined, title?: string): Promise<void> {
        await this.port.run('UPDATE offline_playlist SET revision = ?, synced_at = ?, title = COALESCE(?, title) WHERE key = ?', [revision ?? null, this.now(), title ?? null, key]);
    }

    async remove(key: string): Promise<void> {
        await this.port.run('DELETE FROM offline_playlist WHERE key = ?', [key]);
    }
}

/** What a sync of an offline playlist does: every track it has now is wanted (the manager skips those it has), and a download only this playlist held goes when the track left it. `held` are the keys of downloads that carry the playlist's reason. */
export function planPlaylistSync(held: readonly string[], remote: readonly Track[]): { add: Track[]; release: string[] } {
    const wanted = new Set(remote.flatMap((item) => item.refs.map((ref) => `${ref.source}:${ref.id}`)));
    return { add: [...remote], release: withoutMassRelease(held.filter((key) => !wanted.has(key)), held.length) };
}
