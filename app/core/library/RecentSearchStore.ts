import type { SqlPort } from '../db/sqlPort';
import { foldText } from '../match/normalize';
import type { Album, Artist, Entity, Playlist, Track } from '../model/types';
import { parseEntity } from './entity';
import { identityKey, identityOf } from './identity';

export const MAX_RECENT_SEARCHES = 20;

export type RecentSearch = { id: number; searchedAt: number } & ({ kind: 'query'; query: string } | { kind: 'track' | 'album' | 'artist' | 'playlist'; query: string; entity: Entity });

function dedupeKey(entity: Entity): string {
    return entity.kind === 'playlist' ? `playlist:${entity.refs[0]?.source}:${entity.refs[0]?.id}` : `${entity.kind}:${identityKey(identityOf(entity))}`;
}

function titleOf(entity: Entity): string {
    return entity.kind === 'artist' ? entity.name : entity.title;
}

/** `recent_search`: the last 20 searches, typed queries and entities opened from the results. Searching again moves the entry to the top. */
export class RecentSearchStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now
    ) {}

    async addQuery(query: string): Promise<void> {
        const text = query.trim().replace(/\s+/g, ' ');
        const folded = foldText(text);
        if (folded) {
            await this.upsert(`query:${folded}`, 'query', text, undefined);
        }
    }

    async addEntity(entity: Track | Album | Artist | Playlist): Promise<void> {
        await this.upsert(dedupeKey(entity), entity.kind, titleOf(entity), entity);
    }

    private async upsert(key: string, kind: string, query: string, entity: Entity | undefined): Promise<void> {
        await this.port.transaction(async (tx) => {
            await tx.run(
                `INSERT INTO recent_search (dedupe_key, kind, query, entity_json, searched_at) VALUES (?, ?, ?, ?, ?)
                ON CONFLICT (dedupe_key) DO UPDATE SET query = excluded.query, entity_json = excluded.entity_json, searched_at = excluded.searched_at`,
                [key, kind, query, entity ? JSON.stringify(entity) : null, this.now()]
            );
            await tx.run('DELETE FROM recent_search WHERE id NOT IN (SELECT id FROM recent_search ORDER BY searched_at DESC, id DESC LIMIT ?)', [MAX_RECENT_SEARCHES]);
        });
    }

    /** Newest first. */
    async list(): Promise<RecentSearch[]> {
        const rows = await this.port.all('SELECT id, kind, query, entity_json, searched_at FROM recent_search ORDER BY searched_at DESC, id DESC LIMIT ?', [MAX_RECENT_SEARCHES]);
        return rows.flatMap((row): RecentSearch[] => {
            const base = { id: Number(row.id), searchedAt: Number(row.searched_at), query: String(row.query) };
            if (row.kind === 'query') {
                return [{ ...base, kind: 'query' }];
            }
            const entity = parseEntity(row.entity_json ? String(row.entity_json) : undefined);
            return entity ? [{ ...base, kind: entity.kind, entity }] : [];
        });
    }

    async remove(id: number): Promise<void> {
        await this.port.run('DELETE FROM recent_search WHERE id = ?', [id]);
    }

    async clear(): Promise<void> {
        await this.port.run('DELETE FROM recent_search');
    }
}
