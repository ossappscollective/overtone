import type { SqlPort } from '../db/sqlPort';
import type { SourceId, SourceRef } from '../model/types';
import type { IdentityKind } from './identity';

/** The favourites an account listed at its last complete fetch, or accepted from us since (`remote_favourites`). A synced like is one that is in this set; a vanished one is how a removal at the source is noticed. */
export class RemoteFavourites {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async ids(source: SourceId, kind: IdentityKind): Promise<Set<string>> {
        const rows = await this.port.all('SELECT id FROM remote_favourites WHERE source = ? AND kind = ?', [source, kind]);
        return new Set(rows.map((row) => String(row.id)));
    }

    async has(source: SourceId, kind: IdentityKind, id: string): Promise<boolean> {
        return !!(await this.port.get('SELECT 1 AS found FROM remote_favourites WHERE source = ? AND kind = ? AND id = ?', [source, kind, id]));
    }

    async add(source: SourceId, kind: IdentityKind, id: string): Promise<void> {
        await this.port.run('INSERT INTO remote_favourites (source, kind, id, seen_at) VALUES (?, ?, ?, ?) ON CONFLICT (source, kind, id) DO UPDATE SET seen_at = excluded.seen_at', [source, kind, id, this.now()]);
    }

    async remove(source: SourceId, kind: IdentityKind, id: string): Promise<void> {
        await this.port.run('DELETE FROM remote_favourites WHERE source = ? AND kind = ? AND id = ?', [source, kind, id]);
    }

    /** Makes the stored set exactly `ids`, in one transaction. */
    async replace(source: SourceId, kind: IdentityKind, ids: Iterable<string>): Promise<void> {
        const at = this.now();
        await this.port.transaction(async (tx) => {
            await tx.run('DELETE FROM remote_favourites WHERE source = ? AND kind = ?', [source, kind]);
            for (const id of new Set(ids)) {
                await tx.run('INSERT INTO remote_favourites (source, kind, id, seen_at) VALUES (?, ?, ?, ?)', [source, kind, id, at]);
            }
        });
    }
}

/**
 * Items the user removed at a source while another ref keeps them liked here (`like_declined`, keyed by those other refs). Nothing may push them back to that source until the user likes them again.
 */
export class LikeDeclines {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async decline(source: SourceId, kind: IdentityKind, refs: readonly SourceRef[]): Promise<void> {
        for (const ref of refs) {
            await this.port.run('INSERT INTO like_declined (source, kind, ref_source, ref_id, declined_at) VALUES (?, ?, ?, ?, ?) ON CONFLICT (source, kind, ref_source, ref_id) DO NOTHING', [source, kind, ref.source, ref.id, this.now()]);
        }
    }

    async isDeclined(source: SourceId, kind: IdentityKind, refs: readonly SourceRef[]): Promise<boolean> {
        for (const ref of refs) {
            if (await this.port.get('SELECT 1 AS found FROM like_declined WHERE source = ? AND kind = ? AND ref_source = ? AND ref_id = ?', [source, kind, ref.source, ref.id])) {
                return true;
            }
        }
        return false;
    }

    async clear(source: SourceId, kind: IdentityKind, refs: readonly SourceRef[]): Promise<void> {
        for (const ref of refs) {
            await this.port.run('DELETE FROM like_declined WHERE source = ? AND kind = ? AND ref_source = ? AND ref_id = ?', [source, kind, ref.source, ref.id]);
        }
    }
}
