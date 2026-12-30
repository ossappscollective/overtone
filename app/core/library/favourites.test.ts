import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { SqlLinkStore } from '../db/LinkStore';
import { album, artist, track } from '../testkit';
import { FavouritesStore } from './FavouritesStore';

async function setup() {
    const port = createNodeSqlitePort();
    await migrate(port);
    let now = 1000;
    const links = new SqlLinkStore(port);
    const store = new FavouritesStore(port, links, () => ++now);
    return { port, links, store };
}

describe('FavouritesStore', () => {
    it('shows a liked Tidal track as liked when the same song comes from YouTube (fingerprint, no ISRC on YouTube)', async () => {
        const { store } = await setup();
        const onTidal = track('tidal', 'Genesis', 'Justice', { isrc: 'FR0000000001', durationMs: 234_000 });
        const onYoutube = track('youtube', 'Genesis (Remastered)', 'Justice', { durationMs: 235_500 });
        await store.like(onTidal);
        expect(await store.isLiked(onYoutube)).toBe(true);
        expect(await store.isLiked(track('youtube', 'Genesis', 'Justice', { durationMs: 400_000 }))).toBe(false);
        expect(await store.isLiked(track('youtube', 'Other song', 'Justice'))).toBe(false);
    });

    it('matches by ISRC across sources even when the titles differ', async () => {
        const { store } = await setup();
        await store.like(track('tidal', 'Song', 'A', { isrc: 'GB0000000001' }));
        expect(await store.isLiked(track('local', 'Song (live in Paris)', 'A', { isrc: 'gb-00-00-00-00-01' }))).toBe(true);
    });

    it('matches a ref known only through an entity_link counterpart', async () => {
        const { store, links } = await setup();
        const onTidal = track('tidal', 'Totally different title', 'Someone');
        await store.like(onTidal);
        const youtubeRef = { source: 'youtube' as const, id: 'yt-9' };
        expect(await store.isLikedRef(youtubeRef, 'track')).toBe(false);
        await links.put(onTidal.refs[0], 'youtube', youtubeRef);
        expect(await store.isLikedRef(youtubeRef, 'track')).toBe(true);
        expect(await store.isLiked(track('youtube', 'Unrelated', 'Nobody', { refs: [youtubeRef] }))).toBe(true);
    });

    it('likes once, toggles off from any source and lists a merged like as one item with all refs', async () => {
        const { store } = await setup();
        const merged = track('tidal', 'Song', 'Band', { isrc: 'US0000000001', refs: [{ source: 'tidal', id: 't1' }, { source: 'youtube', id: 'y1' }] });
        expect(await store.like(merged)).toBe(true);
        expect(await store.like(track('youtube', 'Song', 'Band'))).toBe(false);
        const listed = await store.list('track');
        expect(listed).toHaveLength(1);
        expect(listed[0].entity.refs.map((ref) => ref.id)).toEqual(['t1', 'y1']);
        expect(await store.toggle(track('youtube', 'Song', 'Band'))).toBe(false);
        expect(await store.list('track')).toEqual([]);
    });

    it('lists newest first and filters by source, a downloaded copy counting for its origin', async () => {
        const { store } = await setup();
        await store.like(track('tidal', 'First', 'A'));
        await store.like(track('youtube', 'Second', 'B'));
        await store.like(track('local', 'Third', 'C', { refs: [{ source: 'local', id: 'dl:tidal:1', origin: 'tidal' }] }));
        expect((await store.list('track')).map((item) => item.entity.title)).toEqual(['Third', 'Second', 'First']);
        expect((await store.list('track', { sources: ['tidal'] })).map((item) => item.entity.title)).toEqual(['Third', 'First']);
        expect((await store.list('track', { sources: ['youtube', 'local'] })).map((item) => item.entity.title)).toEqual(['Third', 'Second']);
    });

    it('likes albums by UPC / fingerprint and artists by name, apart from tracks', async () => {
        const { store } = await setup();
        await store.like(album('tidal', 'Cross', 'Justice', { upc: '0123456789012', trackCount: 12 }));
        await store.like(artist('tidal', 'Justice'));
        expect(await store.isLiked(album('youtube', 'Cross (Deluxe Edition)', 'Justice', { trackCount: 13 }))).toBe(true);
        expect(await store.isLiked(artist('youtube', 'JUSTICE'))).toBe(true);
        expect(await store.isLiked(track('tidal', 'Cross', 'Justice'))).toBe(false);
        expect(await store.count('album')).toBe(1);
        expect(await store.likedMask([artist('local', 'Justice'), artist('local', 'Other')])).toEqual([true, false]);
    });
});
