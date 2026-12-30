import type { LinkStore } from '../hub/MusicHub';
import type { SqlPort, SqlRow } from '../db/sqlPort';
import { type Album, type Artist, SOURCE_IDS, type SourceId, type SourceRef, type Track } from '../model/types';
import { parseEntityOfKind } from './entity';
import { type Identity, IdentityIndex, type IdentityEntity, type IdentityKind, identityKey, identityOf, refId, refSources } from './identity';

export type FavouriteKind = IdentityKind;

/** A like or unlike the user made. `refs` are the refs of the entity plus those of every stored copy an unlike removed, so a source can mirror it. */
export interface FavouriteChange {
    entity: IdentityEntity;
    liked: boolean;
    refs: SourceRef[];
    /** The like was already there: a later match found the entity under a source it was missing from. */
    learned?: boolean;
}

/** Sources whose account a like is mirrored to: a ref found there later is added to an existing like. */
const MIRRORED_SOURCES: readonly SourceId[] = ['tidal'];

export interface FavouritesOptions {
    /** Asked before a ref found later is added to a like; `otherRefs` are those the like already has. Refuse to keep the like from reaching that source. */
    acceptRef?(ref: SourceRef, kind: FavouriteKind, otherRefs: readonly SourceRef[]): Promise<boolean>;
}

export interface LikeOptions {
    /** When the like happened; defaults to now. */
    at?: number;
    /** Do not tell the listeners: for an import, which must not be sent back to where it came from. */
    silent?: boolean;
}

export interface LikedItem<T extends IdentityEntity = IdentityEntity> {
    entity: T;
    likedAt: number;
}

interface LikedRow {
    ref: SourceRef;
    unifiedKey: string;
    likedAt: number;
    measure: number;
    json: string;
}

function rowOf(row: SqlRow): { value: LikedRow; identity: (kind: FavouriteKind) => Identity } {
    return {
        value: { ref: { source: SOURCE_IDS.find((source) => source === row.source) ?? 'local', id: String(row.source_id) }, unifiedKey: String(row.unified_key ?? ''), likedAt: Number(row.added_at), measure: Number(row.measure), json: String(row.entity_json ?? '') },
        identity: (kind) => ({ kind, code: row.code ? String(row.code) : undefined, mbid: row.mbid ? String(row.mbid) : undefined, fp: String(row.fp ?? ''), measure: Number(row.measure) })
    };
}

/**
 * Liked tracks, albums and artists across sources (`library_item`). A like writes one row per source ref of the entity and remembers its identity (ISRC / UPC / MBID / fingerprint), so a song liked on Tidal reads as liked
 * when the same song comes from YouTube, and `entity_link` counterparts found by the bridge count too. Un-liking removes every row that is the same thing, whichever source it was liked from.
 */
export class FavouritesStore {
    private readonly indexes = new Map<FavouriteKind, Promise<IdentityIndex<LikedRow>>>();
    private readonly listeners = new Set<(change: FavouriteChange) => void>();

    constructor(
        private readonly port: SqlPort,
        private readonly links?: LinkStore,
        private readonly now: () => number = Date.now,
        private readonly options: FavouritesOptions = {}
    ) {}

    /** Called after each like and unlike made through `like` / `unlike` / `toggle`. Returns the function that stops listening. */
    subscribe(listener: (change: FavouriteChange) => void): () => void {
        this.listeners.add(listener);
        return () => this.listeners.delete(listener);
    }

    private notify(change: FavouriteChange) {
        for (const listener of this.listeners) {
            try {
                listener(change);
            } catch (error) {
                console.error('favourites listener failed', error);
            }
        }
    }

    private indexOf(kind: FavouriteKind): Promise<IdentityIndex<LikedRow>> {
        let index = this.indexes.get(kind);
        if (!index) {
            index = this.port
                .all('SELECT source, source_id, unified_key, added_at, code, mbid, fp, measure, entity_json FROM library_item WHERE kind = ?', [kind])
                .then((rows) => {
                    const built = new IdentityIndex<LikedRow>();
                    for (const row of rows) {
                        const { value, identity } = rowOf(row);
                        built.add(value, identity(kind), [value.ref]);
                    }
                    return built;
                });
            this.indexes.set(kind, index);
            index.catch(() => this.indexes.delete(kind));
        }
        return index;
    }

    private async matches(entity: IdentityEntity): Promise<LikedRow[]> {
        const index = await this.indexOf(entity.kind);
        const found = new Set(index.find(identityOf(entity), entity.refs));
        if (!found.size && this.links) {
            for (const ref of entity.refs) {
                for (const target of SOURCE_IDS.filter((source) => source !== ref.source)) {
                    const counterpart = await this.links.get(ref, target);
                    for (const row of counterpart ? index.findByRefs([counterpart]) : []) {
                        found.add(row);
                    }
                }
            }
        }
        return [...found];
    }

    /** Looking at an entity that is liked, but was found under a source the like lacks (a Tidal copy of a song liked on YouTube), adds that ref to the like: see `addRefs`. */
    async isLiked(entity: IdentityEntity): Promise<boolean> {
        const rows = await this.matches(entity);
        if (rows.length) {
            await this.addRefs(entity, { rows });
        }
        return rows.length > 0;
    }

    /** The refs the like of an entity has, empty when it is not liked. */
    async likedRefs(entity: IdentityEntity): Promise<SourceRef[]> {
        return (await this.matches(entity)).map((row) => row.ref);
    }

    /**
     * Gives the like that `entity` matches (or `options.target` does) the mirrored-source refs of `entity` it lacks, so the like reaches that source. Resolves with the refs added; nothing when the entity is not liked or `acceptRef` refuses.
     */
    async addRefs(entity: IdentityEntity, options: { target?: IdentityEntity; rows?: LikedRow[]; silent?: boolean } = {}): Promise<SourceRef[]> {
        const rows = options.rows ?? (await this.matches(options.target ?? entity));
        if (!rows.length) {
            return [];
        }
        const have = new Set(rows.map((row) => refId(row.ref)));
        const otherRefs = rows.map((row) => row.ref);
        const fresh: SourceRef[] = [];
        for (const ref of entity.refs) {
            if (MIRRORED_SOURCES.includes(ref.source) && !have.has(refId(ref)) && !fresh.some((known) => refId(known) === refId(ref)) && (await (this.options.acceptRef?.(ref, entity.kind, otherRefs) ?? true))) {
                fresh.push(ref);
            }
        }
        if (!fresh.length) {
            return [];
        }
        const [first] = rows;
        const stored = parseEntityOfKind(entity.kind, first.json) ?? entity;
        const merged = JSON.stringify({ ...stored, refs: [...stored.refs, ...fresh.filter((ref) => !stored.refs.some((known) => refId(known) === refId(ref)))] });
        const identity = identityOf(entity);
        await this.port.transaction(async (tx) => {
            for (const ref of fresh) {
                await tx.run(
                    `INSERT INTO library_item (kind, source, source_id, unified_key, added_at, entity_json, code, mbid, fp, measure) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (kind, source, source_id) DO UPDATE SET unified_key = excluded.unified_key, entity_json = excluded.entity_json`,
                    [entity.kind, ref.source, ref.id, first.unifiedKey, first.likedAt, merged, identity.code ?? null, identity.mbid ?? null, identity.fp, first.measure]
                );
            }
            for (const row of rows) {
                await tx.run('UPDATE library_item SET entity_json = ? WHERE kind = ? AND source = ? AND source_id = ?', [merged, entity.kind, row.ref.source, row.ref.id]);
            }
        });
        this.indexes.delete(entity.kind);
        if (!options.silent) {
            this.notify({ entity, liked: true, refs: fresh, learned: true });
        }
        return fresh;
    }

    /**
     * Takes the rows of these refs out of the likes, and only those: the other refs of the same like stay. Resolves with the likes touched and the refs each one still has (empty: no longer liked).
     * Silent: a removal that came from a source is not sent back to it.
     */
    async removeRefs(kind: FavouriteKind, refs: readonly SourceRef[]): Promise<{ entity: IdentityEntity; remaining: SourceRef[] }[]> {
        const touched: { entity: IdentityEntity; remaining: SourceRef[] }[] = [];
        await this.port.transaction(async (tx) => {
            for (const ref of refs) {
                const row = await tx.get('SELECT unified_key, measure, entity_json FROM library_item WHERE kind = ? AND source = ? AND source_id = ?', [kind, ref.source, ref.id]);
                if (!row) {
                    continue;
                }
                await tx.run('DELETE FROM library_item WHERE kind = ? AND source = ? AND source_id = ?', [kind, ref.source, ref.id]);
                const rest = await tx.all('SELECT source, source_id FROM library_item WHERE kind = ? AND unified_key = ? AND measure = ?', [kind, row.unified_key, row.measure]);
                const entity = parseEntityOfKind(kind, String(row.entity_json ?? ''));
                if (!entity) {
                    continue;
                }
                const remaining = rest.map((other) => ({ source: SOURCE_IDS.find((source) => source === other.source) ?? 'local', id: String(other.source_id) }));
                if (remaining.length) {
                    const json = JSON.stringify({ ...entity, refs: entity.refs.filter((known) => known.source !== ref.source || known.id !== ref.id) });
                    for (const other of remaining) {
                        await tx.run('UPDATE library_item SET entity_json = ? WHERE kind = ? AND source = ? AND source_id = ?', [json, kind, other.source, other.id]);
                    }
                }
                touched.push({ entity, remaining });
            }
        });
        this.indexes.delete(kind);
        return touched;
    }

    /** One answer per entity, in order: what a list needs to draw its hearts. */
    async likedMask(entities: readonly IdentityEntity[]): Promise<boolean[]> {
        return Promise.all(entities.map((entity) => this.isLiked(entity)));
    }

    /** For an item known only by its ref (a queue row, a notification): matches that ref, then its `entity_link` counterparts. */
    async isLikedRef(ref: SourceRef, kind: FavouriteKind): Promise<boolean> {
        const index = await this.indexOf(kind);
        if (index.findByRefs([ref]).length) {
            return true;
        }
        for (const target of this.links ? SOURCE_IDS.filter((source) => source !== ref.source) : []) {
            const counterpart = await this.links?.get(ref, target);
            if (counterpart && index.findByRefs([counterpart]).length) {
                return true;
            }
        }
        return false;
    }

    /** Resolves false, and writes nothing, when the entity is already liked (through any source). */
    async like(entity: IdentityEntity, options: LikeOptions = {}): Promise<boolean> {
        if (!entity.refs.length) {
            throw new Error('Cannot like an entity without a source ref');
        }
        const existing = await this.matches(entity);
        if (existing.length) {
            await this.addRefs(entity, { rows: existing, silent: options.silent });
            return false;
        }
        const identity = identityOf(entity);
        const json = JSON.stringify(entity);
        const at = options.at ?? this.now();
        await this.port.transaction(async (tx) => {
            for (const ref of entity.refs) {
                await tx.run(
                    `INSERT INTO library_item (kind, source, source_id, unified_key, added_at, entity_json, code, mbid, fp, measure) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT (kind, source, source_id) DO UPDATE SET unified_key = excluded.unified_key, entity_json = excluded.entity_json, code = excluded.code, mbid = excluded.mbid, fp = excluded.fp, measure = excluded.measure`,
                    [entity.kind, ref.source, ref.id, identityKey(identity), at, json, identity.code ?? null, identity.mbid ?? null, identity.fp, identity.measure]
                );
            }
        });
        this.indexes.delete(entity.kind);
        if (!options.silent) {
            this.notify({ entity, liked: true, refs: [...entity.refs] });
        }
        return true;
    }

    /** Removes every liked row that is the same thing as the entity. Resolves with the rows removed. */
    async unlike(entity: IdentityEntity): Promise<number> {
        const rows = await this.matches(entity);
        if (!rows.length) {
            return 0;
        }
        await this.port.transaction(async (tx) => {
            for (const row of rows) {
                await tx.run('DELETE FROM library_item WHERE kind = ? AND source = ? AND source_id = ?', [entity.kind, row.ref.source, row.ref.id]);
            }
        });
        this.indexes.delete(entity.kind);
        const refs = new Map([...entity.refs, ...rows.map((row) => row.ref)].map((ref) => [`${ref.source}:${ref.id}`, ref]));
        this.notify({ entity, liked: false, refs: [...refs.values()] });
        return rows.length;
    }

    /** Resolves with the new state: true = liked. */
    async toggle(entity: IdentityEntity): Promise<boolean> {
        if (await this.unlike(entity)) {
            return false;
        }
        await this.like(entity);
        return true;
    }

    /** Newest like first. A like made on several sources is one item carrying all its refs. `sources` keeps the items found under at least one of them. */
    async list(kind: 'track', options?: { sources?: readonly SourceId[] }): Promise<LikedItem<Track>[]>;
    async list(kind: 'album', options?: { sources?: readonly SourceId[] }): Promise<LikedItem<Album>[]>;
    async list(kind: 'artist', options?: { sources?: readonly SourceId[] }): Promise<LikedItem<Artist>[]>;
    async list(kind: FavouriteKind, options: { sources?: readonly SourceId[] } = {}): Promise<LikedItem[]> {
        return this.listKind(kind, options);
    }

    private async listKind(kind: FavouriteKind, options: { sources?: readonly SourceId[] }): Promise<LikedItem[]> {
        const rows = await this.port.all('SELECT source, source_id, unified_key, added_at, code, mbid, fp, measure, entity_json FROM library_item WHERE kind = ? AND entity_json IS NOT NULL ORDER BY added_at DESC, source, source_id', [kind]);
        const seen = new Set<string>();
        const items: LikedItem[] = [];
        for (const row of rows) {
            const { value } = rowOf(row);
            const group = `${value.unifiedKey}|${value.measure}`;
            const entity = seen.has(group) ? undefined : parseEntityOfKind(kind, value.json);
            if (!entity) {
                continue;
            }
            seen.add(group);
            if (!options.sources?.length || options.sources.some((source) => refSources(entity.refs).has(source))) {
                items.push({ entity, likedAt: value.likedAt });
            }
        }
        return items;
    }

    async count(kind: FavouriteKind): Promise<number> {
        return (await this.listKind(kind, {})).length;
    }
}
