import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import { artistKey, trackFingerprint } from '../match/normalize';
import { track } from '../testkit';
import { PlayHistoryStore } from './PlayHistoryStore';
import { MAX_RECENT_SEARCHES, RecentSearchStore } from './RecentSearchStore';

async function port() {
    const sql = createNodeSqlitePort();
    await migrate(sql);
    return sql;
}

describe('PlayHistoryStore', () => {
    it('records counted listens only, and answers recents newest first, one row per song / album / artist', async () => {
        const store = new PlayHistoryStore(await port());
        const one = track('tidal', 'One', 'Alpha', { album: { title: 'First LP', refs: [] } });
        const two = track('youtube', 'Two', 'Beta', { album: { title: 'Second LP', refs: [] } });
        const oneOnYoutube = track('youtube', 'One', 'Alpha', { album: { title: 'First LP', refs: [] } });
        expect(await store.record(one, 10_000, 1)).toBe(false);
        expect(await store.record(one, 40_000, 2)).toBe(true);
        await store.record(two, 40_000, 3);
        await store.record(oneOnYoutube, 31_000, 4);
        expect((await store.recentTracks()).map((recent) => recent.track.title)).toEqual(['One', 'Two']);
        expect((await store.recentAlbums()).map((recent) => recent.album.title)).toEqual(['First LP', 'Second LP']);
        expect((await store.recentArtists()).map((recent) => recent.artist.name)).toEqual(['Alpha', 'Beta']);
        expect((await store.recentTracks(1)).length).toBe(1);
    });

    it('counts plays across sources for the Most played sort', async () => {
        const store = new PlayHistoryStore(await port());
        const song = track('tidal', 'One', 'Alpha');
        await store.record(song, 60_000, 1);
        await store.record(track('youtube', 'One', 'Alpha'), 60_000, 2);
        await store.record(track('local', 'Other', 'Alpha'), 60_000, 3);
        const counts = await store.playCounts();
        expect(counts.tracks.get(trackFingerprint(song))).toBe(2);
        expect(counts.artists.get(artistKey('Alpha'))).toBe(3);
    });

    it('counts a short track after half of it', async () => {
        const store = new PlayHistoryStore(await port());
        expect(await store.record(track('local', 'Jingle', 'A', { durationMs: 20_000 }), 10_000, 1)).toBe(true);
    });
});

describe('RecentSearchStore', () => {
    it('keeps the last 20, moves a repeated search to the top, removes one and clears', async () => {
        let now = 0;
        const store = new RecentSearchStore(await port(), () => ++now);
        for (let index = 0; index < 25; index++) {
            await store.addQuery(`query ${index}`);
        }
        expect(await store.list()).toHaveLength(MAX_RECENT_SEARCHES);
        expect((await store.list())[0].query).toBe('query 24');
        await store.addQuery('  Query   10 ');
        const listed = await store.list();
        expect(listed).toHaveLength(MAX_RECENT_SEARCHES);
        expect(listed[0]).toMatchObject({ kind: 'query', query: 'Query 10' });
        expect(listed.filter((item) => item.query.toLowerCase() === 'query 10')).toHaveLength(1);
        await store.remove(listed[1].id);
        expect(await store.list()).toHaveLength(MAX_RECENT_SEARCHES - 1);
        await store.clear();
        expect(await store.list()).toEqual([]);
    });

    it('stores an opened entity with its kind and ignores an empty query', async () => {
        let now = 0;
        const store = new RecentSearchStore(await port(), () => ++now);
        await store.addQuery('   ');
        await store.addEntity(track('tidal', 'Song', 'Band', { isrc: 'US0000000001' }));
        await store.addEntity(track('youtube', 'Song', 'Band', { isrc: 'US0000000001' }));
        const listed = await store.list();
        expect(listed).toHaveLength(1);
        expect(listed[0]).toMatchObject({ kind: 'track', query: 'Song' });
    });
});
