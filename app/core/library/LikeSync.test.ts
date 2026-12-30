import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import type { Album, Artist, Track } from '../model/types';
import type { SourceAccount } from '../source';
import { album, artist, track } from '../testkit';
import { FavouritesStore } from './FavouritesStore';
import { LikeOutbox, MAX_ATTEMPTS, retryDelayMs } from './LikeOutbox';
import { LikeSync, shouldPull } from './LikeSync';
import { LikeDeclines, RemoteFavourites } from './RemoteFavourites';

type Entity = Track | Album | Artist;

class FakeAccount {
    calls: { id: string; kind: string; liked: boolean }[] = [];
    remote: Record<'track' | 'album' | 'artist', Entity[]> = { track: [], album: [], artist: [] };
    failing = false;

    asAccount(): SourceAccount {
        return {
            favourites: async (kind) => {
                if (this.failing) {
                    throw new Error('offline');
                }
                return this.remote[kind];
            },
            setFavourite: async (entity, liked) => {
                if (this.failing) {
                    throw new Error('offline');
                }
                this.calls.push({ id: entity.refs.find((ref) => ref.source === 'tidal')?.id ?? '', kind: entity.kind, liked });
            }
        } as SourceAccount;
    }
}

async function setup() {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 1_000_000;
    const clock = { advance: (ms: number) => (now += ms), get: () => now };
    const favourites = new FavouritesStore(port, undefined, () => ++now);
    const outbox = new LikeOutbox(port, () => now);
    const account = new FakeAccount();
    let signedIn = true;
    const sync = new LikeSync({ favourites, outbox, remote: new RemoteFavourites(port, () => now), declines: new LikeDeclines(port, () => now), account: () => (signedIn ? account.asAccount() : undefined), now: () => now });
    // the subscriptions of the tests are fire and forget: a flush has to wait for the like it follows to be queued
    const recording: Promise<void>[] = [];
    const record = sync.record.bind(sync);
    sync.record = (change) => {
        const done = record(change);
        recording.push(done);
        return done;
    };
    const flush = sync.flush.bind(sync);
    sync.flush = async () => {
        await Promise.all(recording);
        return flush();
    };
    return { port, favourites, outbox, account, sync, clock, signOut: () => (signedIn = false), signIn: () => (signedIn = true) };
}

describe('retry policy', () => {
    it('backs off exponentially up to an hour', () => {
        expect(retryDelayMs(1)).toBe(30_000);
        expect(retryDelayMs(2)).toBe(60_000);
        expect(retryDelayMs(3)).toBe(120_000);
        expect(retryDelayMs(20)).toBe(3_600_000);
    });

    it('throttles the pull', () => {
        expect(shouldPull(undefined, 1000, 60_000)).toBe(true);
        expect(shouldPull(1000, 30_000, 60_000)).toBe(false);
        expect(shouldPull(1000, 61_001, 60_000)).toBe(true);
        expect(shouldPull(1000, 2000, 60_000, true)).toBe(true);
    });
});

describe('LikeOutbox', () => {
    it('sends in the order the user acted', async () => {
        const { outbox } = await setup();
        const first = track('tidal', 'One', 'A');
        const second = track('tidal', 'Two', 'B');
        await outbox.enqueue('tidal', first.refs[0].id, true, first);
        await outbox.enqueue('tidal', second.refs[0].id, true, second);
        const due = await outbox.due(Number.MAX_SAFE_INTEGER);
        expect(due.map((entry) => entry.sourceId)).toEqual([first.refs[0].id, second.refs[0].id]);
    });

    it('cancels a like that was never sent when the user unlikes it', async () => {
        const { outbox } = await setup();
        const song = track('tidal', 'One', 'A');
        expect(await outbox.enqueue('tidal', song.refs[0].id, true, song)).toBe('queued');
        expect(await outbox.enqueue('tidal', song.refs[0].id, false, song)).toBe('cancelled');
        expect(await outbox.count()).toBe(0);
    });

    it('keeps one entry for a repeated intent', async () => {
        const { outbox } = await setup();
        const song = track('tidal', 'One', 'A');
        await outbox.enqueue('tidal', song.refs[0].id, true, song);
        expect(await outbox.enqueue('tidal', song.refs[0].id, true, song)).toBe('unchanged');
        expect(await outbox.count()).toBe(1);
    });

    it('flips an entry that was already tried instead of cancelling it (the server may have applied it)', async () => {
        const { outbox, clock } = await setup();
        const song = track('tidal', 'One', 'A');
        await outbox.enqueue('tidal', song.refs[0].id, true, song);
        const [entry] = await outbox.due(clock.get());
        await outbox.fail(entry.id, 'offline', clock.get());
        expect(await outbox.enqueue('tidal', song.refs[0].id, false, song)).toBe('queued');
        const [flipped] = await outbox.due(clock.get());
        expect(flipped).toMatchObject({ liked: false, attempts: 0 });
        expect(await outbox.count()).toBe(1);
    });

    it('does not offer an entry before its retry time, and drops it after too many attempts', async () => {
        const { outbox, clock } = await setup();
        const song = track('tidal', 'One', 'A');
        await outbox.enqueue('tidal', song.refs[0].id, true, song);
        let [entry] = await outbox.due(clock.get());
        expect(await outbox.fail(entry.id, 'offline', clock.get())).toBe('retry');
        expect(await outbox.due(clock.get())).toHaveLength(0);
        for (let attempt = 1; attempt < MAX_ATTEMPTS; attempt++) {
            [entry] = await outbox.due(Number.MAX_SAFE_INTEGER);
            const result = await outbox.fail(entry.id, 'offline', clock.get());
            expect(result).toBe(attempt + 1 >= MAX_ATTEMPTS ? 'dropped' : 'retry');
        }
        expect(await outbox.count()).toBe(0);
    });
});

describe('LikeSync', () => {
    it('mirrors a like and an unlike of a Tidal track to the account', async () => {
        const { favourites, account, sync } = await setup();
        const song = track('tidal', 'One', 'A');
        favourites.subscribe((change) => void sync.record(change));
        await favourites.like(song);
        await sync.flush();
        await favourites.unlike(song);
        await sync.flush();
        expect(account.calls).toEqual([
            { id: song.refs[0].id, kind: 'track', liked: true },
            { id: song.refs[0].id, kind: 'track', liked: false }
        ]);
    });

    it('syncs albums and artists too', async () => {
        const { favourites, account, sync } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        const record = album('tidal', 'Record', 'A');
        const band = artist('tidal', 'Band');
        await favourites.like(record);
        await favourites.like(band);
        await sync.flush();
        expect(account.calls.map((call) => call.kind)).toEqual(['album', 'artist']);
    });

    it('keeps a YouTube only like local', async () => {
        const { favourites, account, outbox, sync } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        await favourites.like(track('youtube', 'Local only', 'A'));
        await sync.flush();
        expect(account.calls).toEqual([]);
        expect(await outbox.count()).toBe(0);
    });

    it('unlike by a YouTube copy reaches the Tidal ref of the same liked song', async () => {
        const { favourites, account, sync } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        const onTidal = track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        await favourites.like(onTidal);
        await sync.flush();
        account.calls.length = 0;
        await favourites.unlike(track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' }));
        await sync.flush();
        expect(account.calls).toEqual([{ id: onTidal.refs[0].id, kind: 'track', liked: false }]);
    });

    it('queues while offline and sends once the account answers again', async () => {
        const { favourites, account, outbox, sync, clock } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        account.failing = true;
        await favourites.like(track('tidal', 'One', 'A'));
        const failed = await sync.flush();
        expect(failed).toMatchObject({ sent: 0, failed: 1 });
        expect(await outbox.count()).toBe(1);
        account.failing = false;
        expect((await sync.flush()).sent).toBe(0);
        clock.advance(retryDelayMs(1) + 1);
        expect((await sync.flush()).sent).toBe(1);
        expect(await outbox.count()).toBe(0);
    });

    it('waits for the sign in and sends then', async () => {
        const { favourites, account, outbox, sync, signOut, signIn } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        signOut();
        await favourites.like(track('tidal', 'One', 'A'));
        expect(await sync.flush()).toMatchObject({ sent: 0, failed: 0 });
        expect(await outbox.count()).toBe(1);
        signIn();
        expect((await sync.flush()).sent).toBe(1);
        expect(account.calls).toHaveLength(1);
    });

    it('sends nothing for a like that was undone before it left', async () => {
        const { favourites, account, sync } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        const song = track('tidal', 'One', 'A');
        await favourites.like(song);
        await favourites.unlike(song);
        await sync.flush();
        expect(account.calls).toEqual([]);
    });

    it('stops a pass after three failures in a row so a dead network is not hammered', async () => {
        const { favourites, account, sync } = await setup();
        favourites.subscribe((change) => void sync.record(change));
        account.failing = true;
        for (let index = 0; index < 6; index++) {
            await favourites.like(track('tidal', `Song ${index}`, 'A'));
        }
        expect((await sync.flush()).failed).toBe(3);
    });

    describe('pull', () => {
        it('imports the Tidal favourites without echoing them back, newest first', async () => {
            const { favourites, account, sync, outbox } = await setup();
            favourites.subscribe((change) => void sync.record(change));
            const newest = track('tidal', 'Newest', 'A');
            const older = track('tidal', 'Older', 'B');
            account.remote.track = [newest, older];
            account.remote.album = [album('tidal', 'Record', 'A')];
            account.remote.artist = [artist('tidal', 'Band')];
            expect(await sync.pull()).toMatchObject({ imported: { track: 2, album: 1, artist: 1 } });
            expect((await favourites.list('track')).map((item) => item.entity.title)).toEqual(['Newest', 'Older']);
            expect(await favourites.isLiked(newest)).toBe(true);
            expect(await outbox.count()).toBe(0);
        });

        it('does not bring back what the user unliked and has not synced yet', async () => {
            const { favourites, account, sync } = await setup();
            favourites.subscribe((change) => void sync.record(change));
            const song = track('tidal', 'One', 'A');
            account.remote.track = [song];
            await sync.pull();
            account.failing = true;
            await favourites.unlike(song);
            await sync.flush();
            account.failing = false;
            await sync.pull();
            expect(await favourites.isLiked(song)).toBe(false);
        });

        it('imports nothing when signed out, and keeps local likes that Tidal does not have', async () => {
            const { favourites, sync, signOut } = await setup();
            await favourites.like(track('tidal', 'Local like', 'A'));
            signOut();
            expect(await sync.pull()).toMatchObject({ imported: { track: 0, album: 0, artist: 0 } });
            expect(await favourites.count('track')).toBe(1);
        });

        it('leaves the library as it was when Tidal cannot be read', async () => {
            const { favourites, account, sync } = await setup();
            account.failing = true;
            await expect(sync.pull()).rejects.toThrow('offline');
            expect(await favourites.count('track')).toBe(0);
        });
    });
});
