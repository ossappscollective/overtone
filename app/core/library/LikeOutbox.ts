import type { SqlPort, SqlRow } from '../db/sqlPort';
import { SOURCE_IDS, type SourceId } from '../model/types';
import { parseEntityOfKind } from './entity';
import type { IdentityEntity, IdentityKind } from './identity';

export const MAX_ATTEMPTS = 10;
const BASE_DELAY_MS = 30_000;
const MAX_DELAY_MS = 3_600_000;

/** How long an entry waits after its `attempts`th failure: 30 s, 1 min, 2 min... up to an hour. */
export function retryDelayMs(attempts: number): number {
    return Math.min(BASE_DELAY_MS * 2 ** Math.max(0, attempts - 1), MAX_DELAY_MS);
}

export interface OutboxEntry {
    id: number;
    source: SourceId;
    kind: IdentityKind;
    sourceId: string;
    liked: boolean;
    entity: IdentityEntity;
    createdAt: number;
    attempts: number;
    retryAt: number;
}

export type EnqueueResult = 'queued' | 'unchanged' | 'cancelled';

function entryOf(row: SqlRow): OutboxEntry | undefined {
    const kind = row.kind as IdentityKind;
    const entity = parseEntityOfKind(kind, String(row.entity_json));
    const source = SOURCE_IDS.find((candidate) => candidate === row.source);
    return entity && source ? { id: Number(row.id), source, kind, sourceId: String(row.source_id), liked: row.liked === 1, entity, createdAt: Number(row.created_at), attempts: Number(row.attempts), retryAt: Number(row.retry_at) } : undefined;
}

/**
 * Likes and unlikes waiting to be mirrored to the account of their source (`like_outbox`). There is one row per entity: the last intent wins, and an intent that was never tried and is reversed
 * cancels out, so a like undone while offline sends nothing. A reversed intent that was already tried is flipped instead: the server may have applied it, and add / remove are idempotent.
 */
export class LikeOutbox {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async enqueue(source: SourceId, sourceId: string, liked: boolean, entity: IdentityEntity): Promise<EnqueueResult> {
        return this.port.transaction(async (tx) => {
            const existing = await tx.get('SELECT id, liked, attempts FROM like_outbox WHERE source = ? AND kind = ? AND source_id = ?', [source, entity.kind, sourceId]);
            if (existing && (existing.liked === 1) === liked) {
                await tx.run('UPDATE like_outbox SET entity_json = ? WHERE id = ?', [JSON.stringify(entity), Number(existing.id)]);
                return 'unchanged';
            }
            if (existing) {
                await tx.run('DELETE FROM like_outbox WHERE id = ?', [Number(existing.id)]);
                if (Number(existing.attempts) === 0) {
                    return 'cancelled';
                }
            }
            await tx.run('INSERT INTO like_outbox (source, kind, source_id, liked, entity_json, created_at) VALUES (?, ?, ?, ?, ?, ?)', [source, entity.kind, sourceId, liked ? 1 : 0, JSON.stringify(entity), this.now()]);
            return 'queued';
        });
    }

    /** The entries that may be sent at `now`, oldest first. */
    async due(now: number = this.now()): Promise<OutboxEntry[]> {
        const rows = await this.port.all('SELECT * FROM like_outbox WHERE retry_at <= ? ORDER BY id', [now]);
        return rows.flatMap((row) => entryOf(row) ?? []);
    }

    /** What is still waiting for a kind: `source:id` of the entity to the state the user wants. */
    async pendingFor(kind: IdentityKind): Promise<Map<string, boolean>> {
        const rows = await this.port.all('SELECT source, source_id, liked FROM like_outbox WHERE kind = ?', [kind]);
        return new Map(rows.map((row) => [`${row.source}:${row.source_id}`, row.liked === 1]));
    }

    async complete(id: number): Promise<void> {
        await this.port.run('DELETE FROM like_outbox WHERE id = ?', [id]);
    }

    /** Records a failed attempt. `dropped` once the entry has been tried `MAX_ATTEMPTS` times. */
    async fail(id: number, error: string, now: number = this.now()): Promise<'retry' | 'dropped'> {
        const row = await this.port.get('SELECT attempts FROM like_outbox WHERE id = ?', [id]);
        const attempts = Number(row?.attempts ?? 0) + 1;
        if (attempts >= MAX_ATTEMPTS) {
            await this.complete(id);
            return 'dropped';
        }
        await this.port.run('UPDATE like_outbox SET attempts = ?, retry_at = ?, last_error = ? WHERE id = ?', [attempts, now + retryDelayMs(attempts), error.slice(0, 300), id]);
        return 'retry';
    }

    async count(): Promise<number> {
        return Number((await this.port.get('SELECT COUNT(*) AS total FROM like_outbox'))?.total ?? 0);
    }
}
