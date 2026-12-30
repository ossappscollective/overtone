import type { SqlPort, SqlRow } from '../db/sqlPort';
import { SOURCE_IDS, type SourceId } from '../model/types';

export interface PlaylistLink {
    playlistId: string;
    source: SourceId;
    remoteId: string;
    lastSyncedAt?: number;
    etag?: string;
}

function linkOf(row: SqlRow): PlaylistLink | undefined {
    const source = SOURCE_IDS.find((id) => id === row.source);
    return source ? { playlistId: String(row.playlist_id), source, remoteId: String(row.remote_id), lastSyncedAt: row.last_synced_at === null ? undefined : Number(row.last_synced_at), etag: row.etag ? String(row.etag) : undefined } : undefined;
}

/** Which source playlist mirrors a local one (`playlist_link`). The local playlist stays the truth; a link only says where to push to and pull from. */
export class PlaylistLinkStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async get(playlistId: string, source: SourceId): Promise<PlaylistLink | undefined> {
        const row = await this.port.get('SELECT * FROM playlist_link WHERE playlist_id = ? AND source = ?', [playlistId, source]);
        return row ? linkOf(row) : undefined;
    }

    async list(): Promise<PlaylistLink[]> {
        return (await this.port.all('SELECT * FROM playlist_link ORDER BY playlist_id, source')).flatMap((row) => linkOf(row) ?? []);
    }

    async set(link: PlaylistLink): Promise<void> {
        await this.port.run(
            `INSERT INTO playlist_link (playlist_id, source, remote_id, last_synced_at, etag) VALUES (?, ?, ?, ?, ?)
             ON CONFLICT (playlist_id, source) DO UPDATE SET remote_id = excluded.remote_id, last_synced_at = excluded.last_synced_at, etag = excluded.etag`,
            [link.playlistId, link.source, link.remoteId, link.lastSyncedAt ?? null, link.etag ?? null]
        );
    }

    async markSynced(playlistId: string, source: SourceId): Promise<void> {
        await this.port.run('UPDATE playlist_link SET last_synced_at = ? WHERE playlist_id = ? AND source = ?', [this.now(), playlistId, source]);
    }

    async remove(playlistId: string, source: SourceId): Promise<void> {
        await this.port.run('DELETE FROM playlist_link WHERE playlist_id = ? AND source = ?', [playlistId, source]);
    }

    async removeAll(playlistId: string): Promise<void> {
        await this.port.run('DELETE FROM playlist_link WHERE playlist_id = ?', [playlistId]);
    }
}

/** What a mirror needs to end up as `desired`: positions to remove (last first, so each stays valid) then moves, applied in order. A wanted song missing from `current` is for the add step. */
export function planMirror(current: readonly string[], desired: readonly string[]): { removals: number[]; moves: { from: number; to: number }[] } {
    const wanted = new Set(desired);
    const removals = current.flatMap((id, index) => (wanted.has(id) ? [] : [index])).reverse();
    const working = current.filter((id) => wanted.has(id));
    const target = desired.filter((id) => working.includes(id));
    const moves: { from: number; to: number }[] = [];
    target.forEach((id, to) => {
        if (working[to] !== id) {
            const from = working.indexOf(id, to);
            working.splice(to, 0, ...working.splice(from, 1));
            moves.push({ from, to });
        }
    });
    return { removals, moves };
}
