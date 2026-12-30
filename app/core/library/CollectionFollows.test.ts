import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import type { Playlist } from '../model/types';
import { type CollectionRemote, CollectionFollows, CollectionSync } from './CollectionFollows';

const playlist = (id: string, extra: Partial<Playlist> = {}): Playlist => ({ kind: 'playlist', title: `List ${id}`, refs: [{ source: 'tidal', id }], ...extra });

class FakeRemote implements CollectionRemote {
    lists: Record<'playlist' | 'mix', { playlist: Playlist; at?: number }[]> = { playlist: [], mix: [] };
    calls: string[] = [];
    failing = false;

    list = async (kind: 'playlist' | 'mix') => {
        if (this.failing) {
            throw new Error('offline');
        }
        return this.lists[kind];
    };
    set = async (kind: 'playlist' | 'mix', id: string, followed: boolean) => {
        if (this.failing) {
            throw new Error('offline');
        }
        this.calls.push(`${followed ? '+' : '-'}${kind}:${id}`);
    };
}

async function setup(signedIn = true) {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 1_000_000;
    const follows = new CollectionFollows(port, () => now);
    const remote = new FakeRemote();
    const sync = new CollectionSync({ follows, remote: () => (signedIn ? remote : undefined), now: () => now });
    return { follows, remote, sync, advance: (ms: number) => (now += ms) };
}

describe('CollectionFollows', () => {
    it('keeps a follow locally with the playlist, newest first, per kind', async () => {
        const { advance, follows } = await setup();
        await follows.setFollowed('playlist', playlist('a'), true);
        advance(10);
        await follows.setFollowed('playlist', playlist('b'), true);
        await follows.setFollowed('mix', playlist('mix:m'), true);
        expect((await follows.list('playlist')).map((entry) => entry.entity.refs[0].id)).toEqual(['b', 'a']);
        expect((await follows.list('mix')).map((entry) => entry.entity.refs[0].id)).toEqual(['mix:m']);
        expect(await follows.isFollowed('playlist', 'a')).toBe(true);
        expect(await follows.isFollowed('playlist', 'zzz')).toBe(false);
    });

    it('an unfollow takes it out of the list at once, and cancels a follow that was never sent', async () => {
        const { follows, sync, remote } = await setup();
        await follows.setFollowed('playlist', playlist('a'), true);
        await follows.setFollowed('playlist', playlist('a'), false);
        expect(await follows.isFollowed('playlist', 'a')).toBe(false);
        expect(await follows.list('playlist')).toEqual([]);
        await sync.flush();
        expect(remote.calls).toEqual([]);
    });
});

describe('CollectionSync.flush', () => {
    it('sends a follow and an unfollow once and marks them synced', async () => {
        const { follows, remote, sync } = await setup();
        await follows.setFollowed('playlist', playlist('a'), true);
        await follows.setFollowed('mix', playlist('mix:m'), true);
        expect(await sync.flush()).toEqual({ sent: 2, failed: 0 });
        expect(remote.calls).toEqual(['+playlist:a', '+mix:mix:m']);
        expect(await sync.flush()).toEqual({ sent: 0, failed: 0 });
        await follows.setFollowed('playlist', playlist('a'), false);
        expect(await sync.flush()).toEqual({ sent: 1, failed: 0 });
        expect(remote.calls.at(-1)).toBe('-playlist:a');
        expect(await follows.list('playlist')).toEqual([]);
    });

    it('keeps a follow made while offline, retries it after its backoff, and shows it as pending meanwhile', async () => {
        const { advance, follows, remote, sync } = await setup();
        remote.failing = true;
        await follows.setFollowed('playlist', playlist('a'), true);
        expect(await sync.flush()).toEqual({ sent: 0, failed: 1 });
        expect((await follows.list('playlist'))[0].synced).toBe(false);
        remote.failing = false;
        expect(await sync.flush()).toEqual({ sent: 0, failed: 0 });
        advance(60_000);
        expect(await sync.flush()).toEqual({ sent: 1, failed: 0 });
        expect((await follows.list('playlist'))[0].synced).toBe(true);
    });

    it('sends nothing while signed out and keeps the follow', async () => {
        const { follows, remote, sync } = await setup(false);
        await follows.setFollowed('playlist', playlist('a'), true);
        expect(await sync.flush()).toEqual({ sent: 0, failed: 0 });
        expect(remote.calls).toEqual([]);
        expect(await follows.isFollowed('playlist', 'a')).toBe(true);
    });
});

describe('CollectionSync.pull', () => {
    it('imports what the account lists and keeps its order, oldest follow last', async () => {
        const { follows, remote, sync } = await setup();
        remote.lists.playlist = [{ playlist: playlist('new'), at: 500 }, { playlist: playlist('old'), at: 100 }];
        remote.lists.mix = [{ playlist: playlist('mix:m') }];
        expect(await sync.pull()).toMatchObject({ imported: { playlist: 2, mix: 1 }, removed: { playlist: 0, mix: 0 } });
        const list = await follows.list('playlist');
        expect(list.map((entry) => entry.entity.refs[0].id)).toEqual(['new', 'old']);
        expect(list.every((entry) => entry.synced)).toBe(true);
        expect((await sync.pull()).imported).toEqual({ playlist: 0, mix: 0 });
    });

    it('drops a synced follow the account no longer has, and keeps a local one that was never sent', async () => {
        const { follows, remote, sync } = await setup();
        remote.lists.playlist = [{ playlist: playlist('a') }, { playlist: playlist('b') }];
        await sync.pull();
        remote.failing = true;
        await follows.setFollowed('playlist', playlist('c'), true);
        remote.failing = false;
        remote.lists.playlist = [{ playlist: playlist('b') }];
        const result = await sync.pull();
        expect(result.removed.playlist).toBe(1);
        expect((await follows.list('playlist')).map((entry) => entry.entity.refs[0].id).sort()).toEqual(['b', 'c']);
    });

    it('does not bring back what the user unfollowed and has not sent yet', async () => {
        const { follows, remote, sync } = await setup();
        remote.lists.playlist = [{ playlist: playlist('a') }];
        await sync.pull();
        await follows.setFollowed('playlist', playlist('a'), false);
        await sync.pull();
        expect(await follows.isFollowed('playlist', 'a')).toBe(false);
        await sync.flush();
        expect(remote.calls).toEqual(['-playlist:a']);
    });

    it('takes a follow that is also on the account as sent', async () => {
        const { follows, remote, sync } = await setup();
        remote.failing = true;
        await follows.setFollowed('playlist', playlist('a'), true);
        remote.failing = false;
        remote.lists.playlist = [{ playlist: playlist('a') }];
        await sync.pull();
        expect((await follows.list('playlist'))[0].synced).toBe(true);
        expect(await sync.flush()).toEqual({ sent: 0, failed: 0 });
    });

    it('removes nothing after an empty answer that follows a long list, or when the fetch fails', async () => {
        const { follows, remote, sync } = await setup();
        remote.lists.playlist = Array.from({ length: 20 }, (_, index) => ({ playlist: playlist(`p${index}`) }));
        await sync.pull();
        remote.lists.playlist = [];
        expect((await sync.pull()).removed.playlist).toBe(0);
        remote.failing = true;
        await expect(sync.pull()).rejects.toThrow('offline');
        expect(await follows.list('playlist')).toHaveLength(20);
    });

    it('refreshes the stored playlist from the account', async () => {
        const { follows, remote, sync } = await setup();
        remote.lists.playlist = [{ playlist: playlist('a', { title: 'Old title' }) }];
        await sync.pull();
        remote.lists.playlist = [{ playlist: playlist('a', { title: 'New title' }) }];
        await sync.pull();
        expect((await follows.list('playlist'))[0].entity.title).toBe('New title');
    });
});
