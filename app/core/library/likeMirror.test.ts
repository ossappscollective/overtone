import { describe, expect, it } from 'vitest';
import { SqlLinkStore } from '../db/LinkStore';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import type { Album, Artist, Track } from '../model/types';
import type { SourceAccount } from '../source';
import { album, artist, track } from '../testkit';
import { FavouritesStore } from './FavouritesStore';
import { LikeOutbox } from './LikeOutbox';
import { LikeSync, likeStateOf } from './LikeSync';
import { LikeReconciler, type TidalLookup } from './LikeReconcile';
import { LikeDeclines, RemoteFavourites } from './RemoteFavourites';

type Entity = Track | Album | Artist;
const DAY = 24 * 3_600_000;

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
    const remote = new RemoteFavourites(port, () => now);
    const declines = new LikeDeclines(port, () => now);
    const links = new SqlLinkStore(port, 7 * DAY, () => now);
    const favourites = new FavouritesStore(port, links, () => ++now, { acceptRef: async (ref, kind, others) => !(await declines.isDeclined(ref.source, kind, others)) });
    const outbox = new LikeOutbox(port, () => now);
    const account = new FakeAccount();
    const sync = new LikeSync({ favourites, outbox, remote, declines, account: () => account.asAccount(), now: () => now });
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
    favourites.subscribe((change) => void sync.record(change));
    return { port, favourites, outbox, account, sync, clock, remote, declines, links };
}

/** Lets the fire and forget `record` of the subscription finish. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('push on a later match', () => {
    it('queues the missing Tidal push when a Tidal copy of a liked YouTube song shows up', async () => {
        const { favourites, account, sync, outbox } = await setup();
        await favourites.like(track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' }));
        await sync.flush();
        expect(account.calls).toEqual([]);
        const onTidal = track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        expect(await favourites.isLiked(onTidal)).toBe(true);
        await settle();
        expect(await outbox.count()).toBe(1);
        await sync.flush();
        expect(account.calls).toEqual([{ id: onTidal.refs[0].id, kind: 'track', liked: true }]);
        expect(await favourites.isLikedRef(onTidal.refs[0], 'track')).toBe(true);
        const [item] = await favourites.list('track');
        expect(item.entity.refs.map((ref) => ref.source).sort()).toEqual(['tidal', 'youtube']);
    });

    it('matches by title, artist and duration when there is no ISRC, and not when the length differs', async () => {
        const { favourites, outbox } = await setup();
        await favourites.like(track('youtube', 'Genesis', 'Justice', { durationMs: 200_000 }));
        expect(await favourites.isLiked(track('tidal', 'Genesis', 'Justice', { durationMs: 230_000 }))).toBe(false);
        await settle();
        expect(await outbox.count()).toBe(0);
        expect(await favourites.isLiked(track('tidal', 'Genesis', 'Justice', { durationMs: 202_000 }))).toBe(true);
        await settle();
        expect(await outbox.count()).toBe(1);
    });

    it('never sends a like the user took back', async () => {
        const { favourites, account, sync, outbox } = await setup();
        const onYoutube = track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        await favourites.like(onYoutube);
        await favourites.unlike(onYoutube);
        expect(await favourites.isLiked(track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' }))).toBe(false);
        await settle();
        await sync.flush();
        expect(await outbox.count()).toBe(0);
        expect(account.calls).toEqual([]);
    });

    it('does not send what the account already has', async () => {
        const { favourites, account, sync, remote, outbox } = await setup();
        const onTidal = track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        await remote.add('tidal', 'track', onTidal.refs[0].id);
        await favourites.like(track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' }));
        await favourites.isLiked(onTidal);
        await settle();
        await sync.flush();
        expect(await outbox.count()).toBe(0);
        expect(account.calls).toEqual([]);
        expect(await favourites.isLikedRef(onTidal.refs[0], 'track')).toBe(true);
    });

    it('does not push an item the user removed at Tidal while it stays liked here', async () => {
        const { favourites, declines, account, sync } = await setup();
        const onYoutube = track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        await favourites.like(onYoutube);
        await declines.decline('tidal', 'track', onYoutube.refs);
        await favourites.isLiked(track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' }));
        await settle();
        await sync.flush();
        expect(account.calls).toEqual([]);
    });

    it('lets a new explicit like through again after a decline', async () => {
        const { favourites, declines, account, sync } = await setup();
        const onYoutube = track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        await declines.decline('tidal', 'track', onYoutube.refs);
        await favourites.like(onYoutube);
        await settle();
        expect(await declines.isDeclined('tidal', 'track', onYoutube.refs)).toBe(false);
        await favourites.isLiked(track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' }));
        await settle();
        await sync.flush();
        expect(account.calls).toHaveLength(1);
    });

    it('does not push a pending unlike back when the item is liked again before it was sent', async () => {
        const { favourites, account, sync, remote, outbox } = await setup();
        const song = track('tidal', 'One', 'A');
        await remote.add('tidal', 'track', song.refs[0].id);
        await favourites.like(song);
        await favourites.unlike(song);
        await settle();
        expect(await outbox.count()).toBe(1);
        await favourites.like(song);
        await settle();
        await sync.flush();
        expect(account.calls).toEqual([]);
    });
});

describe('likeStateOf', () => {
    it('is local without a Tidal ref, pending while the outbox holds it, synced otherwise', () => {
        const onTidal = track('tidal', 'One', 'A');
        expect(likeStateOf(track('youtube', 'Two', 'B'), new Map())).toBe('local');
        expect(likeStateOf(onTidal, new Map([[`tidal:${onTidal.refs[0].id}`, true]]))).toBe('pending');
        expect(likeStateOf(onTidal, new Map())).toBe('synced');
    });

    it('reads the state of a liked item through the store', async () => {
        const { favourites, sync, account } = await setup();
        const onYoutube = track('youtube', 'Genesis', 'Justice');
        const onTidal = track('tidal', 'Other', 'B');
        await favourites.like(onYoutube);
        await favourites.like(onTidal);
        await settle();
        expect(await sync.stateOf(onYoutube)).toBe('local');
        expect(await sync.stateOf(onTidal)).toBe('pending');
        await sync.flush();
        expect(await sync.stateOf(onTidal)).toBe('synced');
        expect(await sync.stateOf(track('youtube', 'Unliked', 'C'))).toBeUndefined();
        expect(account.calls).toHaveLength(1);
    });
});

describe('mirroring unlikes from the account', () => {
    it('unlikes what the account had and no longer has', async () => {
        const { favourites, account, sync } = await setup();
        const keep = track('tidal', 'Keep', 'A');
        const gone = track('tidal', 'Gone', 'B');
        account.remote.track = [keep, gone];
        await sync.pull();
        account.remote.track = [keep];
        const result = await sync.pull();
        expect(result.removed.track).toBe(1);
        expect((await favourites.list('track')).map((item) => item.entity.title)).toEqual(['Keep']);
    });

    it('keeps a like made here that the account never had', async () => {
        const { favourites, account, sync } = await setup();
        const never = track('tidal', 'Never synced', 'A');
        await favourites.like(never, { silent: true });
        account.remote.track = [track('tidal', 'Other', 'B')];
        await sync.pull();
        account.remote.track = [track('tidal', 'Other', 'B')];
        await sync.pull();
        expect(await favourites.isLiked(never)).toBe(true);
    });

    it('treats a like we pushed as synced: removing it at the account unlikes it here', async () => {
        const { favourites, account, sync } = await setup();
        const song = track('tidal', 'Pushed', 'A');
        await favourites.like(song);
        await sync.flush();
        account.remote.track = [track('tidal', 'Other', 'B')];
        const result = await sync.pull();
        expect(result.removed.track).toBe(1);
        expect(await favourites.isLiked(song)).toBe(false);
    });

    it('never deletes anything when the account cannot be read', async () => {
        const { favourites, account, sync } = await setup();
        const song = track('tidal', 'One', 'A');
        account.remote.track = [song];
        await sync.pull();
        account.failing = true;
        await expect(sync.pull()).rejects.toThrow('offline');
        expect(await favourites.isLiked(song)).toBe(true);
        account.failing = false;
        account.remote.track = [song];
        expect((await sync.pull()).removed.track).toBe(0);
    });

    it('does not take an empty answer for an unlike of everything', async () => {
        const { favourites, account, sync } = await setup();
        const song = track('tidal', 'One', 'A');
        const second = track('tidal', 'Two', 'A');
        account.remote.track = [song, second];
        await sync.pull();
        account.remote.track = [];
        expect((await sync.pull()).removed.track).toBe(0);
        expect(await favourites.count('track')).toBe(2);
    });

    it('does not take a truncated answer for a mass unlike', async () => {
        const { favourites, account, sync } = await setup();
        const songs = Array.from({ length: 30 }, (_, index) => track('tidal', `Song ${index}`, 'A'));
        account.remote.track = songs;
        await sync.pull();
        account.remote.track = songs.slice(0, 5);
        expect((await sync.pull()).removed.track).toBe(0);
        expect(await favourites.count('track')).toBe(30);
    });

    it('does not unlike what the user liked again and has not sent yet', async () => {
        const { favourites, account, sync } = await setup();
        const song = track('tidal', 'One', 'A');
        const other = track('tidal', 'Other', 'B');
        account.remote.track = [song, other];
        await sync.pull();
        account.failing = true;
        await favourites.unlike(song);
        await settle();
        await sync.flush();
        await favourites.like(song);
        await settle();
        account.remote.track = [other];
        account.failing = false;
        expect((await sync.pull()).removed.track).toBe(0);
        expect(await favourites.isLiked(song)).toBe(true);
    });

    it('removes only the Tidal ref of a song that was liked through YouTube first, and does not push it back', async () => {
        const { favourites, account, sync, declines } = await setup();
        const onYoutube = track('youtube', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        const onTidal = track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001' });
        const other = track('tidal', 'Other', 'B');
        await favourites.like(onYoutube);
        await favourites.isLiked(onTidal);
        await settle();
        await sync.flush();
        expect(account.calls).toHaveLength(1);
        account.remote.track = [onTidal, other];
        await sync.pull();
        account.remote.track = [other];
        const result = await sync.pull();
        expect(result.removed.track).toBe(0);
        expect(await favourites.isLiked(onYoutube)).toBe(true);
        expect(await favourites.isLikedRef(onTidal.refs[0], 'track')).toBe(false);
        expect(await declines.isDeclined('tidal', 'track', onYoutube.refs)).toBe(true);
        await favourites.isLiked(onTidal);
        await settle();
        await sync.flush();
        expect(account.calls).toHaveLength(1);
    });

    it('mirrors albums and artists the same way', async () => {
        const { favourites, account, sync } = await setup();
        const record = album('tidal', 'Record', 'A');
        const band = artist('tidal', 'Band');
        account.remote.album = [record];
        account.remote.artist = [band];
        await sync.pull();
        account.remote.album = [];
        account.remote.artist = [artist('tidal', 'Another')];
        const result = await sync.pull();
        expect(result.removed).toEqual({ track: 0, album: 0, artist: 1 });
        expect(await favourites.isLiked(record)).toBe(true);
        expect(await favourites.isLiked(band)).toBe(false);
    });
});

class FakeLookup implements TidalLookup {
    searches: string[] = [];
    isrcs: string[] = [];
    tracksByIsrc: Record<string, Track[]> = {};
    results: { tracks: Track[]; albums: Album[]; artists: Artist[] } = { tracks: [], albums: [], artists: [] };
    failing = false;

    async byIsrc(isrc: string) {
        this.isrcs.push(isrc);
        if (this.failing) {
            throw new Error('offline');
        }
        return this.tracksByIsrc[isrc] ?? [];
    }

    async search(query: string) {
        this.searches.push(query);
        if (this.failing) {
            throw new Error('offline');
        }
        return this.results;
    }
}

async function reconcileSetup() {
    const base = await setup();
    const lookup = new FakeLookup();
    const reconciler = new LikeReconciler({ favourites: base.favourites, links: base.links, declines: base.declines, remote: base.remote, lookup, now: base.clock.get });
    return { ...base, lookup, reconciler };
}

describe('reconcile', () => {
    it('finds the Tidal copy of a liked song by ISRC and pushes the like', async () => {
        const { favourites, lookup, reconciler, sync, account } = await reconcileSetup();
        const onTidal = track('tidal', 'Genesis (Remastered)', 'Justice', { isrc: 'FR0000000001', durationMs: 90_000 });
        lookup.tracksByIsrc['FR0000000001'] = [onTidal];
        await favourites.like(track('youtube', 'Genesis', 'Justice', { isrc: 'fr-000-0000001' }));
        expect(await reconciler.run()).toMatchObject({ matched: 1, missed: 0 });
        await settle();
        await sync.flush();
        expect(account.calls).toEqual([{ id: onTidal.refs[0].id, kind: 'track', liked: true }]);
        expect(lookup.searches).toEqual([]);
    });

    it('falls back to title, artist and a duration within 3 s', async () => {
        const { favourites, lookup, reconciler } = await reconcileSetup();
        await favourites.like(track('youtube', 'Genesis', 'Justice', { durationMs: 200_000 }));
        lookup.results.tracks = [track('tidal', 'Genesis', 'Justice', { durationMs: 202_500 })];
        expect(await reconciler.run()).toMatchObject({ matched: 1, missed: 0 });
    });

    it('refuses a copy that is longer or shorter by more than 3 s', async () => {
        const { favourites, lookup, reconciler } = await reconcileSetup();
        await favourites.like(track('youtube', 'Genesis', 'Justice', { durationMs: 200_000 }));
        lookup.results.tracks = [track('tidal', 'Genesis', 'Justice', { durationMs: 204_000 })];
        expect(await reconciler.run()).toMatchObject({ matched: 0, missed: 1 });
    });

    it('remembers a miss for 7 days', async () => {
        const { favourites, lookup, reconciler, clock } = await reconcileSetup();
        await favourites.like(track('youtube', 'Obscure', 'Nobody'));
        expect(await reconciler.run()).toMatchObject({ checked: 1, missed: 1 });
        expect(lookup.searches).toHaveLength(1);
        expect(await reconciler.run()).toMatchObject({ checked: 0 });
        expect(lookup.searches).toHaveLength(1);
        clock.advance(6 * DAY);
        await reconciler.run();
        expect(lookup.searches).toHaveLength(1);
        clock.advance(2 * DAY);
        expect(await reconciler.run()).toMatchObject({ checked: 1 });
        expect(lookup.searches).toHaveLength(2);
    });

    it('does not remember a miss when Tidal could not be asked', async () => {
        const { favourites, lookup, reconciler } = await reconcileSetup();
        await favourites.like(track('youtube', 'Obscure', 'Nobody'));
        lookup.failing = true;
        expect(await reconciler.run()).toMatchObject({ failed: 1, missed: 0 });
        lookup.failing = false;
        expect(await reconciler.run()).toMatchObject({ checked: 1, missed: 1 });
    });

    it('caps the work of a run and takes the rest next time', async () => {
        const { favourites, lookup, reconciler } = await reconcileSetup();
        for (let index = 0; index < 5; index++) {
            await favourites.like(track('youtube', `Song ${index}`, `Artist ${index}`));
        }
        expect(await reconciler.run({ limit: 2 })).toMatchObject({ checked: 2 });
        expect(await reconciler.run({ limit: 2 })).toMatchObject({ checked: 2 });
        expect(await reconciler.run({ limit: 2 })).toMatchObject({ checked: 1 });
        expect(lookup.searches).toHaveLength(5);
    });

    it('skips what already has a Tidal ref, what the user declined, and local files without asking twice', async () => {
        const { favourites, lookup, reconciler, declines } = await reconcileSetup();
        await favourites.like(track('tidal', 'Already', 'A'));
        const declined = track('youtube', 'Declined', 'B');
        await favourites.like(declined);
        await declines.decline('tidal', 'track', declined.refs);
        expect(await reconciler.run()).toMatchObject({ checked: 0 });
        expect(lookup.searches).toEqual([]);
    });

    it('matches albums and artists by name', async () => {
        const { favourites, lookup, reconciler, sync, account } = await reconcileSetup();
        await favourites.like(album('youtube', 'Cross', 'Justice'));
        await favourites.like(artist('youtube', 'Justice'));
        const tidalAlbum = album('tidal', 'Cross', 'Justice');
        const tidalArtist = artist('tidal', 'Justice');
        lookup.results = { tracks: [], albums: [tidalAlbum], artists: [tidalArtist] };
        expect(await reconciler.run()).toMatchObject({ matched: 2 });
        await settle();
        await sync.flush();
        expect(account.calls.map((call) => call.kind).sort()).toEqual(['album', 'artist']);
    });
});
