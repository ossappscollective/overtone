import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { track } from '../testkit';
import type { Playlist } from '../model/types';
import { addTargets, availabilityOf } from './availability';
import { PlaylistStore, moveItem } from './PlaylistStore';

async function setup() {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 1000;
    let counter = 0;
    return { port, store: new PlaylistStore(port, () => ++now, () => `p${++counter}`) };
}

const titles = async (store: PlaylistStore, id: string) => (await store.entries(id)).map((entry) => entry.track.title);

describe('moveItem', () => {
    it('ends the element at the target index', () => {
        expect(moveItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
        expect(moveItem(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c']);
        expect(() => moveItem(['a'], 0, 1)).toThrow(RangeError);
    });
});

describe('PlaylistStore', () => {
    it('keeps the order tracks were added in, with mixed sources, and no stream url', async () => {
        const { store } = await setup();
        const { id } = await store.create({ name: ' Night drive ', owner: 'me' });
        const tracks = [track('tidal', 'One', 'A'), track('youtube', 'Two', 'B'), track('local', 'Three', 'C')];
        const result = await store.add(id, tracks);
        expect(result.added).toHaveLength(3);
        expect(await titles(store, id)).toEqual(['One', 'Two', 'Three']);
        const info = await store.get(id);
        expect(info).toMatchObject({ name: 'Night drive', owner: 'me', trackCount: 3, sources: ['tidal', 'youtube', 'local'] });
        expect(JSON.stringify(await store.entries(id))).not.toContain('url');
    });

    it('reorders, removes and keeps positions gap free', async () => {
        const { store } = await setup();
        const { id } = await store.create({ name: 'P' });
        await store.add(id, ['One', 'Two', 'Three', 'Four'].map((title) => track('tidal', title, 'A')));
        await store.move(id, 3, 0);
        expect(await titles(store, id)).toEqual(['Four', 'One', 'Two', 'Three']);
        await store.move(id, 0, 2);
        expect(await titles(store, id)).toEqual(['One', 'Two', 'Four', 'Three']);
        await store.remove(id, [1]);
        expect(await titles(store, id)).toEqual(['One', 'Four', 'Three']);
        expect((await store.entries(id)).map((entry) => entry.position)).toEqual([0, 1, 2]);
        await store.add(id, [track('tidal', 'Five', 'A')]);
        expect(await titles(store, id)).toEqual(['One', 'Four', 'Three', 'Five']);
    });

    it('refuses the same song twice (also from another source and inside one batch) unless asked', async () => {
        const { store } = await setup();
        const { id } = await store.create({ name: 'P' });
        const onTidal = track('tidal', 'Song', 'Band', { isrc: 'US0000000001' });
        await store.add(id, [onTidal]);
        const again = track('youtube', 'Song', 'Band');
        const result = await store.add(id, [again, track('youtube', 'New', 'Band'), track('youtube', 'New', 'Band')]);
        expect(result.duplicates.map((item) => item.title)).toEqual(['Song', 'New']);
        expect(result.added.map((item) => item.title)).toEqual(['New']);
        expect((await store.add(id, [again], { allowDuplicates: true })).added).toHaveLength(1);
        expect((await store.listFor(again))[0].contains).toBe(true);
        expect((await store.listFor(track('youtube', 'Fresh', 'Band')))[0].contains).toBe(false);
    });

    it('builds the cover collage from the first four distinct covers, duplicates a playlist and deletes it with its items', async () => {
        const { store, port } = await setup();
        const { id } = await store.create({ name: 'P' });
        const covered = ['a', 'a', 'b', 'c', 'd', 'e'].map((cover, index) => track('tidal', `T${index}`, 'A', { artwork: { url: `https://img/${cover}` } }));
        await store.add(id, covered);
        expect((await store.get(id))?.cover.map((artwork) => artwork.url)).toEqual(['https://img/a', 'https://img/b', 'https://img/c', 'https://img/d']);
        const copy = await store.duplicate(id);
        expect(copy).toMatchObject({ name: 'P (copy)', trackCount: 6 });
        await store.delete(id);
        expect(await store.get(id)).toBeUndefined();
        expect((await port.all('SELECT * FROM playlist_item WHERE playlist_id = ?', [id])).length).toBe(0);
        expect((await store.list()).map((info) => info.id)).toEqual([copy?.id]);
    });

    it('rejects an empty name', async () => {
        const { store } = await setup();
        await expect(store.create({ name: '  ' })).rejects.toThrow('name');
    });
});

describe('availabilityOf', () => {
    it('keeps a track that no enabled source can play, with a reason', () => {
        const onTidal = track('tidal', 'A', 'B');
        expect(availabilityOf(onTidal, ['tidal', 'youtube'])).toEqual({ playable: true });
        expect(availabilityOf(onTidal, ['youtube', 'local'])).toEqual({ playable: false, reason: 'source-off', message: 'Only on Tidal, which is off' });
        const region = track('tidal', 'A', 'B', { refs: [{ source: 'tidal', id: '1', available: false }, { source: 'youtube', id: '2' }] });
        expect(availabilityOf(region, ['tidal']).playable).toBe(false);
        expect(availabilityOf(region, ['tidal', 'youtube'])).toEqual({ playable: true });
    });
});

describe('addTargets', () => {
    it('lists source playlists disabled, own playlists with the contains state', async () => {
        const { store } = await setup();
        const { id } = await store.create({ name: 'Mine' });
        const song = track('tidal', 'Song', 'Band');
        await store.add(id, [song]);
        const remote: Playlist = { kind: 'playlist', title: 'Tidal Rising', refs: [{ source: 'tidal', id: 'uuid' }], trackCount: 40 };
        const targets = addTargets(await store.listFor(song), [remote]);
        expect(targets[0]).toMatchObject({ id, origin: 'local', contains: true, readOnly: false });
        expect(targets[1]).toMatchObject({ origin: 'tidal', readOnly: true, disabledReason: 'Tidal playlists are read-only here', trackCount: 40 });
    });
});
