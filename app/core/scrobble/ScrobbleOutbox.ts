import type { SqlPort } from '../db/sqlPort';
import { MAX_ATTEMPTS, retryDelayMs } from '../library/LikeOutbox';
import type { Listen } from './listen';

export { MAX_ATTEMPTS };

export interface OutboxListen {
    id: number;
    listen: Listen;
    attempts: number;
}

/** Listens waiting for ListenBrainz (`scrobble_outbox`). One row per listen key: queueing the same listen twice keeps one. */
export class ScrobbleOutbox {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    /** Resolves false when the listen was already waiting. */
    async enqueue(listen: Listen): Promise<boolean> {
        const existing = await this.port.get('SELECT id FROM scrobble_outbox WHERE listen_key = ?', [listen.key]);
        if (existing) {
            return false;
        }
        await this.port.run('INSERT INTO scrobble_outbox (listen_key, listened_at, listen_json, created_at) VALUES (?, ?, ?, ?)', [listen.key, listen.listenedAt, JSON.stringify(listen), this.now()]);
        return true;
    }

    /** The oldest listens that may be sent now, at most `limit`. */
    async due(limit: number, now: number = this.now()): Promise<OutboxListen[]> {
        const rows = await this.port.all('SELECT id, listen_json, attempts FROM scrobble_outbox WHERE retry_at <= ? ORDER BY listened_at, id LIMIT ?', [now, limit]);
        return rows.flatMap((row) => {
            try {
                return [{ id: Number(row.id), listen: JSON.parse(String(row.listen_json)) as Listen, attempts: Number(row.attempts) }];
            } catch {
                return [];
            }
        });
    }

    async complete(ids: readonly number[]): Promise<void> {
        for (const id of ids) {
            await this.port.run('DELETE FROM scrobble_outbox WHERE id = ?', [id]);
        }
    }

    /** Records a failed attempt for each entry, waiting `afterMs` (or the usual backoff) before the next. Resolves with how many were dropped for failing `MAX_ATTEMPTS` times. */
    async fail(ids: readonly number[], error: string, afterMs?: number, now: number = this.now()): Promise<number> {
        let dropped = 0;
        for (const id of ids) {
            const row = await this.port.get('SELECT attempts FROM scrobble_outbox WHERE id = ?', [id]);
            const attempts = Number(row?.attempts ?? 0) + 1;
            if (attempts >= MAX_ATTEMPTS) {
                await this.complete([id]);
                dropped++;
            } else {
                await this.port.run('UPDATE scrobble_outbox SET attempts = ?, retry_at = ?, last_error = ? WHERE id = ?', [attempts, now + (afterMs ?? retryDelayMs(attempts)), error.slice(0, 300), id]);
            }
        }
        return dropped;
    }

    /** "Submit pending": every listen may be sent now, whatever its backoff. */
    async releaseAll(): Promise<void> {
        await this.port.run('UPDATE scrobble_outbox SET retry_at = 0');
    }

    async count(): Promise<number> {
        return Number((await this.port.get('SELECT COUNT(*) AS total FROM scrobble_outbox'))?.total ?? 0);
    }
}
