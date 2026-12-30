import type { SqlPort, SqlRow, SqlRunner } from '../db/sqlPort';
import { type Artwork, SOURCE_IDS, type SourceId, type Track } from '../model/types';
import { parseTrack } from './entity';
import { IdentityIndex, identityOf, refSources } from './identity';

export interface PlaylistInfo {
    id: string;
    name: string;
    description?: string;
    owner?: string;
    createdAt: number;
    updatedAt: number;
    trackCount: number;
    durationMs: number;
    /** Artwork of the first four distinct covers: the inputs of the 2 x 2 collage. */
    cover: Artwork[];
    /** Sources the tracks come from, in `SOURCE_IDS` order; more than one means a mixed playlist. */
    sources: SourceId[];
}

export interface PlaylistEntry {
    position: number;
    track: Track;
    addedAt: number;
}

export interface AddResult {
    added: Track[];
    /** Tracks left out because the playlist already holds the same song (`already added`). */
    duplicates: Track[];
}

/** Moves the element at `from` so it ends at index `to` of the result. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < 0 || from >= items.length || to >= items.length) {
        throw new RangeError(`Cannot move ${from} to ${to} in a list of ${items.length}`);
    }
    const result = [...items];
    const [moved] = result.splice(from, 1);
    result.splice(to, 0, moved);
    return result;
}

const COVER_COUNT = 4;

function summarise(tracks: readonly Track[]): Pick<PlaylistInfo, 'trackCount' | 'durationMs' | 'cover' | 'sources'> {
    const cover: Artwork[] = [];
    const sources = new Set<SourceId>();
    for (const track of tracks) {
        if (track.artwork && cover.length < COVER_COUNT && !cover.some((artwork) => artwork.url === track.artwork?.url)) {
            cover.push(track.artwork);
        }
        for (const source of refSources(track.refs)) {
            sources.add(source);
        }
    }
    return { trackCount: tracks.length, durationMs: tracks.reduce((total, track) => total + track.durationMs, 0), cover, sources: SOURCE_IDS.filter((source) => sources.has(source)) };
}

interface ItemRow {
    track: Track;
    json: string;
    addedAt: number;
}

function itemsOf(rows: readonly SqlRow[]): ItemRow[] {
    return rows.flatMap((row) => {
        const track = parseTrack(String(row.track_json));
        return track ? [{ track, json: String(row.track_json), addedAt: Number(row.added_at) }] : [];
    });
}

function infoOf(row: SqlRow, items: readonly ItemRow[]): PlaylistInfo {
    return {
        id: String(row.id),
        name: String(row.title),
        description: row.description ? String(row.description) : undefined,
        owner: row.owner ? String(row.owner) : undefined,
        createdAt: Number(row.created_at),
        updatedAt: Number(row.updated_at),
        ...summarise(items.map((item) => item.track))
    };
}

const PLAYLIST_COLUMNS = 'id, title, description, owner, created_at, updated_at';

function randomId(): string {
    return `pl-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/**
 * The user's own playlists (`playlist`, `playlist_item`). Items are whole `Track`s with their `SourceRef`s, never a stream url, so a playlist mixes sources and every play resolves a fresh stream. `position`
 * is 0..n-1 without gaps: every change that moves rows rewrites them in one transaction.
 */
export class PlaylistStore {
    constructor(
        private readonly port: SqlPort,
        private readonly now: () => number = Date.now,
        private readonly newId: () => string = randomId
    ) {}

    async create(input: { name: string; description?: string; owner?: string }): Promise<PlaylistInfo> {
        const name = input.name.trim();
        if (!name) {
            throw new Error('A playlist needs a name');
        }
        const id = this.newId();
        const at = this.now();
        await this.port.run('INSERT INTO playlist (id, title, description, owner, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)', [id, name, input.description?.trim() || null, input.owner ?? null, at, at]);
        return { id, name, description: input.description?.trim() || undefined, owner: input.owner, createdAt: at, updatedAt: at, ...summarise([]) };
    }

    async update(id: string, patch: { name?: string; description?: string }): Promise<void> {
        const name = patch.name?.trim();
        if (patch.name !== undefined && !name) {
            throw new Error('A playlist needs a name');
        }
        await this.port.run('UPDATE playlist SET title = COALESCE(?, title), description = CASE WHEN ? THEN ? ELSE description END, updated_at = ? WHERE id = ?', [
            name ?? null,
            patch.description === undefined ? 0 : 1,
            patch.description?.trim() || null,
            this.now(),
            id
        ]);
    }

    async delete(id: string): Promise<void> {
        await this.port.transaction(async (tx) => {
            await tx.run('DELETE FROM playlist_item WHERE playlist_id = ?', [id]);
            await tx.run('DELETE FROM playlist WHERE id = ?', [id]);
        });
    }

    /** Most recently changed first. */
    async list(): Promise<PlaylistInfo[]> {
        const [playlists, items] = await Promise.all([
            this.port.all(`SELECT ${PLAYLIST_COLUMNS} FROM playlist ORDER BY updated_at DESC, id`),
            this.port.all('SELECT playlist_id, track_json, added_at FROM playlist_item ORDER BY playlist_id, position')
        ]);
        const byPlaylist = new Map<string, SqlRow[]>();
        for (const row of items) {
            const key = String(row.playlist_id);
            byPlaylist.set(key, [...(byPlaylist.get(key) ?? []), row]);
        }
        return playlists.map((row) => infoOf(row, itemsOf(byPlaylist.get(String(row.id)) ?? [])));
    }

    async get(id: string): Promise<PlaylistInfo | undefined> {
        const row = await this.port.get(`SELECT ${PLAYLIST_COLUMNS} FROM playlist WHERE id = ?`, [id]);
        return row ? infoOf(row, itemsOf(await this.port.all('SELECT track_json, added_at FROM playlist_item WHERE playlist_id = ? ORDER BY position', [id]))) : undefined;
    }

    async entries(id: string): Promise<PlaylistEntry[]> {
        const rows = await this.port.all('SELECT position, track_json, added_at FROM playlist_item WHERE playlist_id = ? ORDER BY position', [id]);
        return rows.flatMap((row, position) => {
            const track = parseTrack(String(row.track_json));
            return track ? [{ position, track, addedAt: Number(row.added_at) }] : [];
        });
    }

    /** Every playlist with whether it already holds the same song as `track`: the rows of the Add to playlist sheet. */
    async listFor(track: Track): Promise<{ playlist: PlaylistInfo; contains: boolean }[]> {
        const identity = identityOf(track);
        const playlists = await this.list();
        return Promise.all(
            playlists.map(async (playlist) => {
                const index = new IdentityIndex<number>();
                (await this.entries(playlist.id)).forEach((entry) => index.add(entry.position, identityOf(entry.track), entry.track.refs));
                return { playlist, contains: index.find(identity, track.refs).length > 0 };
            })
        );
    }

    /** Appends the tracks in order. A song the playlist already holds (same source ref, ISRC or fingerprint, also within this batch) is reported in `duplicates` and not added, unless `allowDuplicates`. */
    async add(id: string, tracks: readonly Track[], options: { allowDuplicates?: boolean } = {}): Promise<AddResult> {
        return this.port.transaction(async (tx) => {
            const rows = await tx.all('SELECT track_json, added_at FROM playlist_item WHERE playlist_id = ? ORDER BY position', [id]);
            const existing = itemsOf(rows);
            const index = new IdentityIndex<number>();
            existing.forEach((item, position) => index.add(position, identityOf(item.track), item.track.refs));
            const result: AddResult = { added: [], duplicates: [] };
            const at = this.now();
            let next = rows.length;
            for (const track of tracks) {
                if (!options.allowDuplicates && index.find(identityOf(track), track.refs).length) {
                    result.duplicates.push(track);
                    continue;
                }
                await tx.run('INSERT INTO playlist_item (playlist_id, position, track_json, added_at) VALUES (?, ?, ?, ?)', [id, next, JSON.stringify(track), at]);
                index.add(next, identityOf(track), track.refs);
                next++;
                result.added.push(track);
            }
            if (result.added.length) {
                await tx.run('UPDATE playlist SET updated_at = ? WHERE id = ?', [at, id]);
            }
            return result;
        });
    }

    /** Positions are those of `entries()`. The rows after a removed one move up. */
    async remove(id: string, positions: readonly number[]): Promise<void> {
        const gone = new Set(positions);
        await this.rewrite(id, (items) => items.filter((_, position) => !gone.has(position)));
    }

    /** Drag and drop: the entry at `from` ends at `to`. */
    async move(id: string, from: number, to: number): Promise<void> {
        await this.rewrite(id, (items) => moveItem(items, from, to));
    }

    /** A copy with the same tracks in the same order. */
    async duplicate(id: string, name?: string): Promise<PlaylistInfo | undefined> {
        const source = await this.get(id);
        if (!source) {
            return undefined;
        }
        const copy = await this.create({ name: name ?? `${source.name} (copy)`, description: source.description, owner: source.owner });
        await this.add(
            copy.id,
            (await this.entries(id)).map((entry) => entry.track),
            { allowDuplicates: true }
        );
        return this.get(copy.id);
    }

    private async rewrite(id: string, change: (items: ItemRow[]) => ItemRow[]): Promise<void> {
        await this.port.transaction(async (tx: SqlRunner) => {
            const items = change(itemsOf(await tx.all('SELECT track_json, added_at FROM playlist_item WHERE playlist_id = ? ORDER BY position', [id])));
            await tx.run('DELETE FROM playlist_item WHERE playlist_id = ?', [id]);
            for (const [position, item] of items.entries()) {
                await tx.run('INSERT INTO playlist_item (playlist_id, position, track_json, added_at) VALUES (?, ?, ?, ?)', [id, position, item.json, item.addedAt]);
            }
            await tx.run('UPDATE playlist SET updated_at = ? WHERE id = ?', [this.now(), id]);
        });
    }
}
