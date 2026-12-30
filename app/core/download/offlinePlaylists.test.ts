import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { track } from '../testkit';
import { OfflinePlaylistStore, offlinePlaylistKey, planPlaylistSync } from './offlinePlaylists';

async function setup() {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 100;
    return new OfflinePlaylistStore(port, () => ++now);
}

describe('OfflinePlaylistStore', () => {
    it('remembers the playlists kept offline with the revision last synced', async () => {
        const store = await setup();
        const key = offlinePlaylistKey('tidal', 'abc');
        expect(key).toBe('tidal:abc');
        await store.put({ key, source: 'tidal', remoteId: 'abc', title: 'Road', revision: 'r1' });
        expect(await store.get(key)).toEqual({ key, source: 'tidal', remoteId: 'abc', title: 'Road', revision: 'r1', syncedAt: 101, createdAt: 101 });

        await store.markSynced(key, 'r2', 'Road trip');
        expect(await store.get(key)).toMatchObject({ title: 'Road trip', revision: 'r2', syncedAt: 102, createdAt: 101 });
        expect((await store.list()).map((entry) => entry.key)).toEqual([key]);

        await store.remove(key);
        expect(await store.get(key)).toBeUndefined();
    });

    it('putting a playlist again keeps when it was first kept', async () => {
        const store = await setup();
        await store.put({ key: 'tidal:a', source: 'tidal', remoteId: 'a', title: 'One' });
        await store.put({ key: 'tidal:a', source: 'tidal', remoteId: 'a', title: 'One again', revision: 'r' });
        expect(await store.get('tidal:a')).toMatchObject({ title: 'One again', revision: 'r', createdAt: 101, syncedAt: 102 });
    });
});

describe('planPlaylistSync', () => {
    const song = (id: string) => track('tidal', id, 'Ana', { refs: [{ source: 'tidal', id }] });

    it('adds the tracks the playlist gained and releases the ones it lost', () => {
        const plan = planPlaylistSync(['tidal:old', 'tidal:same'], [song('same'), song('new')]);
        expect(plan.add.map((item) => item.refs[0].id)).toEqual(['same', 'new']);
        expect(plan.release).toEqual(['tidal:old']);
    });

    it('releases nothing when the answer lost most of a big playlist: that is a failed read', () => {
        const held = Array.from({ length: 20 }, (_, index) => `tidal:${index}`);
        expect(planPlaylistSync(held, [song('1')]).release).toEqual([]);
    });
});
