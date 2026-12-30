import { describe, expect, it } from 'vitest';
import { SqlLinkStore } from './LinkStore';
import { MIGRATIONS, migrate, validateMigrations } from './migrations';
import { createNodeSqlitePort } from './nodeSqlitePort';
import { readSchemaVersion } from './sqlPort';

describe('migrations', () => {
    it('are a valid list and build the schema once', async () => {
        validateMigrations(MIGRATIONS);
        const port = createNodeSqlitePort();
        expect(await migrate(port)).toEqual({ from: 0, to: MIGRATIONS.length });
        expect(await migrate(port)).toEqual({ from: MIGRATIONS.length, to: MIGRATIONS.length });
        expect(await readSchemaVersion(port)).toBe(MIGRATIONS.length);
        const tables = (await port.all("SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name")).map((row) => row.name);
        expect(tables).toEqual(expect.arrayContaining(['local_track', 'item_cache', 'entity_link', 'library_item', 'playlist', 'playlist_item', 'download', 'play_history', 'queue_state']));
    });

    it('cascades playlist items and refuses a download of the local source', async () => {
        const port = createNodeSqlitePort();
        await migrate(port);
        await port.run('PRAGMA foreign_keys = ON');
        await port.run("INSERT INTO playlist (id, title, created_at, updated_at) VALUES ('p', 'Mix', 1, 1)");
        await port.run("INSERT INTO playlist_item (playlist_id, position, track_json, added_at) VALUES ('p', 0, '{}', 1)");
        await port.run("DELETE FROM playlist WHERE id = 'p'");
        expect(await port.all('SELECT * FROM playlist_item')).toEqual([]);
        await expect(port.run("INSERT INTO download (source, source_id, path, status, created_at, updated_at) VALUES ('local', 'x', '/p', 'done', 1, 1)")).rejects.toThrow();
    });
});

describe('SqlLinkStore', () => {
    it('stores a counterpart both ways and remembers a miss until it expires', async () => {
        const port = createNodeSqlitePort();
        await migrate(port);
        let now = 1_000;
        const store = new SqlLinkStore(port, 100, () => now);
        const tidal = { source: 'tidal' as const, id: '1' };
        const youtube = { source: 'youtube' as const, id: 'UC1' };
        expect(await store.get(tidal, 'youtube')).toBeUndefined();
        await store.put(tidal, 'youtube', youtube);
        expect(await store.get(tidal, 'youtube')).toEqual(youtube);
        expect(await store.get(youtube, 'tidal')).toEqual(tidal);

        await store.put(tidal, 'local', null);
        expect(await store.get(tidal, 'local')).toBeNull();
        now += 101;
        expect(await store.get(tidal, 'local')).toBeUndefined();
    });

    it('keeps a manual link over a later automatic miss flag', async () => {
        const port = createNodeSqlitePort();
        await migrate(port);
        const store = new SqlLinkStore(port, 1, () => 5);
        await store.put({ source: 'tidal', id: '1' }, 'youtube', { source: 'youtube', id: 'x' }, { manual: true });
        await store.put({ source: 'tidal', id: '1' }, 'youtube', { source: 'youtube', id: 'x' });
        const row = await port.get('SELECT manual FROM entity_link WHERE a_source = ? AND a_id = ?', ['tidal', '1']);
        expect(row?.manual).toBe(1);
    });
});
