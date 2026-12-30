import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { PlaylistLinkStore, planMirror } from './playlistLink';

async function setup() {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 1000;
    return new PlaylistLinkStore(port, () => ++now);
}

describe('PlaylistLinkStore', () => {
    it('remembers the remote playlist of a local one, per source', async () => {
        const links = await setup();
        await links.set({ playlistId: 'p1', source: 'tidal', remoteId: 'uuid-1' });
        await links.set({ playlistId: 'p2', source: 'tidal', remoteId: 'uuid-2', etag: '"4"' });
        expect(await links.get('p1', 'tidal')).toEqual({ playlistId: 'p1', source: 'tidal', remoteId: 'uuid-1', lastSyncedAt: undefined, etag: undefined });
        expect(await links.get('p1', 'youtube')).toBeUndefined();
        expect((await links.list()).map((link) => link.remoteId)).toEqual(['uuid-1', 'uuid-2']);
    });

    it('relinking replaces the remote id, markSynced stamps the time, removeAll forgets the playlist', async () => {
        const links = await setup();
        await links.set({ playlistId: 'p1', source: 'tidal', remoteId: 'old' });
        await links.set({ playlistId: 'p1', source: 'tidal', remoteId: 'new' });
        await links.markSynced('p1', 'tidal');
        expect(await links.get('p1', 'tidal')).toMatchObject({ remoteId: 'new', lastSyncedAt: 1001 });
        await links.removeAll('p1');
        expect(await links.list()).toEqual([]);
    });
});

describe('planMirror', () => {
    it('removes what is not wanted, last position first', () => {
        expect(planMirror(['a', 'x', 'b', 'y'], ['a', 'b'])).toEqual({ removals: [3, 1], moves: [] });
    });

    it('moves the rest into the wanted order', () => {
        const { removals, moves } = planMirror(['c', 'a', 'b'], ['a', 'b', 'c']);
        expect(removals).toEqual([]);
        const result = ['c', 'a', 'b'];
        for (const { from, to } of moves) {
            result.splice(to, 0, ...result.splice(from, 1));
        }
        expect(result).toEqual(['a', 'b', 'c']);
    });

    it('is empty when nothing differs', () => {
        expect(planMirror(['a', 'b'], ['a', 'b'])).toEqual({ removals: [], moves: [] });
    });

    it('leaves a wanted song the remote does not hold to the add step', () => {
        const { removals, moves } = planMirror(['b', 'a'], ['a', 'z', 'b']);
        expect(removals).toEqual([]);
        const result = ['b', 'a'];
        for (const { from, to } of moves) {
            result.splice(to, 0, ...result.splice(from, 1));
        }
        expect(result).toEqual(['a', 'b']);
    });
});
