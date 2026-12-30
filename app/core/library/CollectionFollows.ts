import type { SqlPort, SqlRow } from '../db/sqlPort';
import type { Playlist } from '../model/types';
import { parseEntity } from './entity';
import { retryDelayMs } from './LikeOutbox';

export type FollowKind = 'playlist' | 'mix';
const KINDS: readonly FollowKind[] = ['playlist', 'mix'];
/** The sources whose account can follow playlists and mixes. */
const SOURCE = 'tidal';
/** An answer that drops more than this many follows, and more than half of what the account listed before, is taken for a truncated fetch. */
const MASS_UNFOLLOW_MIN = 10;

export interface FollowEntry {
    kind: FollowKind;
    /** Id of the playlist or mix at its source (a mix id carries its prefix). */
    sourceId: string;
    entity: Playlist;
    followedAt: number;
    /** The account has the same state; false while the change waits to be sent. */
    synced: boolean;
}

const idOf = (playlist: Playlist) => playlist.refs.find((ref) => ref.source === SOURCE)?.id;

function entryOf(row: SqlRow): FollowEntry | undefined {
    const entity = parseEntity(String(row.entity_json));
    return entity?.kind === 'playlist' ? { kind: row.kind as FollowKind, sourceId: String(row.source_id), entity, followedAt: Number(row.added_at), synced: row.synced === 1 } : undefined;
}

/**
 * The playlists and mixes of a source the user follows (`collection_follow`). The local rows are the truth: a follow or unfollow is written here first and waits (`synced = 0`) until `CollectionSync` has sent it,
 * so it works offline and signed out. An unfollowed row that the account still has stays until the removal is sent; one that never left the device is just deleted.
 */
export class CollectionFollows {
    private readonly listeners = new Set<() => void>();

    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    /** Called after each change made here or imported. */
    subscribe(listener: () => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private notify() {
        for (const listener of this.listeners) {
            try {
                listener();
            } catch (error) {
                console.error('collection follow listener failed', error);
            }
        }
    }

    async setFollowed(kind: FollowKind, entity: Playlist, followed: boolean): Promise<void> {
        const id = idOf(entity);
        if (!id) {
            return;
        }
        await this.port.transaction(async (tx) => {
            const existing = await tx.get('SELECT followed, synced, attempts FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, id]);
            const json = JSON.stringify(entity);
            if (followed) {
                if (!existing) {
                    await tx.run('INSERT INTO collection_follow (source, kind, source_id, followed, synced, entity_json, added_at) VALUES (?, ?, ?, 1, 0, ?, ?)', [SOURCE, kind, id, json, this.now()]);
                } else if (existing.followed === 1) {
                    await tx.run('UPDATE collection_follow SET entity_json = ? WHERE source = ? AND kind = ? AND source_id = ?', [json, SOURCE, kind, id]);
                } else {
                    // a removal that was never sent leaves the account as it was: following again has nothing to send
                    const untouched = Number(existing.attempts) === 0 ? 1 : 0;
                    await tx.run('UPDATE collection_follow SET followed = 1, synced = ?, entity_json = ?, attempts = 0, retry_at = 0 WHERE source = ? AND kind = ? AND source_id = ?', [untouched, json, SOURCE, kind, id]);
                }
            } else if (existing && existing.followed === 1) {
                if (existing.synced === 0 && Number(existing.attempts) === 0) {
                    await tx.run('DELETE FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, id]);
                } else {
                    await tx.run('UPDATE collection_follow SET followed = 0, synced = 0, attempts = 0, retry_at = 0 WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, id]);
                }
            }
        });
        this.notify();
    }

    async isFollowed(kind: FollowKind, sourceId: string): Promise<boolean> {
        return !!(await this.port.get('SELECT 1 AS found FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ? AND followed = 1', [SOURCE, kind, sourceId]));
    }

    /** The followed ones of a kind, newest first. */
    async list(kind: FollowKind): Promise<FollowEntry[]> {
        const rows = await this.port.all('SELECT * FROM collection_follow WHERE source = ? AND kind = ? AND followed = 1 ORDER BY added_at DESC', [SOURCE, kind]);
        return rows.flatMap((row) => entryOf(row) ?? []);
    }

    /** Changes waiting to be sent: `source:id` of the ones still to follow (true) or unfollow (false) of a kind. */
    async pending(kind: FollowKind): Promise<Map<string, boolean>> {
        const rows = await this.port.all('SELECT source_id, followed FROM collection_follow WHERE source = ? AND kind = ? AND synced = 0', [SOURCE, kind]);
        return new Map(rows.map((row) => [String(row.source_id), row.followed === 1]));
    }

    /** @internal for `CollectionSync` */
    async due(now: number): Promise<{ kind: FollowKind; sourceId: string; followed: boolean }[]> {
        const rows = await this.port.all('SELECT kind, source_id, followed FROM collection_follow WHERE source = ? AND synced = 0 AND retry_at <= ? ORDER BY added_at, rowid', [SOURCE, now]);
        return rows.map((row) => ({ kind: row.kind as FollowKind, sourceId: String(row.source_id), followed: row.followed === 1 }));
    }

    /** @internal for `CollectionSync` */
    async complete(kind: FollowKind, sourceId: string, followed: boolean): Promise<void> {
        await (followed
            ? this.port.run('UPDATE collection_follow SET synced = 1, attempts = 0, retry_at = 0, last_error = NULL WHERE source = ? AND kind = ? AND source_id = ? AND followed = 1', [SOURCE, kind, sourceId])
            : this.port.run('DELETE FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ? AND followed = 0', [SOURCE, kind, sourceId]));
        this.notify();
    }

    /** @internal for `CollectionSync`: the entry waits `retryDelayMs` longer after each failure. */
    async fail(kind: FollowKind, sourceId: string, error: string): Promise<void> {
        const row = await this.port.get('SELECT attempts FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, sourceId]);
        const attempts = Number(row?.attempts ?? 0) + 1;
        await this.port.run('UPDATE collection_follow SET attempts = ?, retry_at = ?, last_error = ? WHERE source = ? AND kind = ? AND source_id = ?', [attempts, this.now() + retryDelayMs(attempts), error.slice(0, 300), SOURCE, kind, sourceId]);
    }

    /** @internal for `CollectionSync` */
    async applyPull(kind: FollowKind, remote: readonly { playlist: Playlist; at?: number }[], trusted: boolean): Promise<{ imported: number; removed: number }> {
        const base = this.now();
        const remoteIds = new Set(remote.flatMap((entry) => idOf(entry.playlist) ?? []));
        const counts = await this.port.transaction(async (tx) => {
            let removed = 0;
            let imported = 0;
            if (trusted) {
                for (const row of await tx.all('SELECT source_id FROM collection_follow WHERE source = ? AND kind = ? AND followed = 1 AND synced = 1', [SOURCE, kind])) {
                    if (!remoteIds.has(String(row.source_id))) {
                        await tx.run('DELETE FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, String(row.source_id)]);
                        removed++;
                    }
                }
            }
            for (const [index, { at, playlist }] of remote.entries()) {
                const id = idOf(playlist);
                if (!id) {
                    continue;
                }
                const existing = await tx.get('SELECT followed FROM collection_follow WHERE source = ? AND kind = ? AND source_id = ?', [SOURCE, kind, id]);
                // the account lists newest first: keep that order with one millisecond per place when it gives no date
                const addedAt = at ?? base - index;
                if (!existing) {
                    await tx.run('INSERT INTO collection_follow (source, kind, source_id, followed, synced, entity_json, added_at) VALUES (?, ?, ?, 1, 1, ?, ?)', [SOURCE, kind, id, JSON.stringify(playlist), addedAt]);
                    imported++;
                } else if (existing.followed === 1) {
                    await tx.run('UPDATE collection_follow SET synced = 1, attempts = 0, retry_at = 0, entity_json = ?, added_at = ? WHERE source = ? AND kind = ? AND source_id = ?', [JSON.stringify(playlist), addedAt, SOURCE, kind, id]);
                }
            }
            return { imported, removed };
        });
        if (counts.imported || counts.removed) {
            this.notify();
        }
        return counts;
    }

    /** @internal for `CollectionSync` */
    async syncedIds(kind: FollowKind): Promise<Set<string>> {
        const rows = await this.port.all('SELECT source_id FROM collection_follow WHERE source = ? AND kind = ? AND followed = 1 AND synced = 1', [SOURCE, kind]);
        return new Set(rows.map((row) => String(row.source_id)));
    }
}

/** The account of the source, as far as follows go. */
export interface CollectionRemote {
    /** What the account follows, newest first, with the date when it says. */
    list(kind: FollowKind, signal?: AbortSignal): Promise<{ playlist: Playlist; at?: number }[]>;
    set(kind: FollowKind, sourceId: string, followed: boolean, signal?: AbortSignal): Promise<void>;
}

export interface CollectionSyncPorts {
    follows: CollectionFollows;
    /** The account, undefined while the user is signed out. */
    remote(): CollectionRemote | undefined;
    now(): number;
}

export type CollectionPullResult = { imported: Record<FollowKind, number>; removed: Record<FollowKind, number> };

/** Sends the follows that wait, and imports what the account follows (the same way `LikeSync` does for likes: additive, removals mirrored only when the answer looks complete). */
export class CollectionSync {
    private flushing: Promise<{ sent: number; failed: number }> | undefined;

    constructor(private readonly ports: CollectionSyncPorts) {}

    /** A pass started while another runs joins it. */
    flush(): Promise<{ sent: number; failed: number }> {
        this.flushing ??= this.run().finally(() => (this.flushing = undefined));
        return this.flushing;
    }

    private async run() {
        const result = { sent: 0, failed: 0 };
        const remote = this.ports.remote();
        if (!remote) {
            return result;
        }
        let consecutive = 0;
        for (const entry of await this.ports.follows.due(this.ports.now())) {
            try {
                await remote.set(entry.kind, entry.sourceId, entry.followed);
                await this.ports.follows.complete(entry.kind, entry.sourceId, entry.followed);
                result.sent++;
                consecutive = 0;
            } catch (error) {
                await this.ports.follows.fail(entry.kind, entry.sourceId, error instanceof Error ? error.message : String(error));
                result.failed++;
                // a dead network fails every entry: stop and wait for the backoff
                if (++consecutive >= 3) {
                    break;
                }
            }
        }
        return result;
    }

    /** Throws, and changes nothing for the kind that failed, when the account cannot be read. */
    async pull(signal?: AbortSignal): Promise<CollectionPullResult> {
        const imported: Record<FollowKind, number> = { playlist: 0, mix: 0 };
        const removed: Record<FollowKind, number> = { playlist: 0, mix: 0 };
        const remote = this.ports.remote();
        if (!remote) {
            return { imported, removed };
        }
        for (const kind of KINDS) {
            const listed = await remote.list(kind, signal);
            const remoteIds = new Set(listed.flatMap((entry) => entry.playlist.refs.filter((ref) => ref.source === SOURCE).map((ref) => ref.id)));
            const previous = await this.ports.follows.syncedIds(kind);
            const vanished = [...previous].filter((id) => !remoteIds.has(id)).length;
            const result = await this.ports.follows.applyPull(kind, listed, this.isTrustworthy(previous.size, remoteIds.size, vanished));
            imported[kind] = result.imported;
            removed[kind] = result.removed;
        }
        return { imported, removed };
    }

    /** An empty answer after a non empty one, or one that lost most of the list, is more likely a broken fetch than the user unfollowing everything. */
    private isTrustworthy(previous: number, current: number, vanished: number): boolean {
        if (!vanished) {
            return true;
        }
        if (!current) {
            return false;
        }
        return vanished <= MASS_UNFOLLOW_MIN || vanished <= previous / 2;
    }
}
