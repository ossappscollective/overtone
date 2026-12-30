import type { SourceId, SourceRef } from '../model/types';
import type { LinkStore } from '../hub/MusicHub';
import type { SqlPort } from './sqlPort';

/** `entity_link`: where a bridge search found the counterpart of an item in another source. A row with no `b_id` records a search that found nothing, so it is not repeated until `retryMissAfterMs` passed. */
export class SqlLinkStore implements LinkStore {
    constructor(
        private readonly port: SqlPort,
        private readonly retryMissAfterMs = 7 * 24 * 3_600_000,
        private readonly now: () => number = Date.now
    ) {}

    async get(ref: SourceRef, target: SourceId): Promise<SourceRef | null | undefined> {
        const row = await this.port.get('SELECT b_id, checked_at, manual FROM entity_link WHERE a_source = ? AND a_id = ? AND b_source = ?', [ref.source, ref.id, target]);
        if (!row) {
            return undefined;
        }
        if (row.b_id) {
            return { source: target, id: String(row.b_id) };
        }
        const expired = !row.manual && this.now() - Number(row.checked_at) > this.retryMissAfterMs;
        return expired ? undefined : null;
    }

    async put(ref: SourceRef, target: SourceId, counterpart: SourceRef | null, options: { confidence?: number; manual?: boolean } = {}): Promise<void> {
        await this.port.transaction(async (tx) => {
            const write = (from: SourceRef, to: SourceRef | null, toSource: SourceId) =>
                tx.run(
                    `INSERT INTO entity_link (a_source, a_id, b_source, b_id, confidence, manual, checked_at) VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (a_source, a_id, b_source) DO UPDATE SET b_id = excluded.b_id, confidence = excluded.confidence, manual = MAX(manual, excluded.manual), checked_at = excluded.checked_at`,
                    [from.source, from.id, toSource, to?.id ?? null, options.confidence ?? 1, options.manual ? 1 : 0, this.now()]
                );
            await write(ref, counterpart, target);
            if (counterpart) {
                await write(counterpart, ref, ref.source);
            }
        });
    }
}
