import { describe, expect, it } from 'vitest';
import type { LibraryItem } from '../library/query';
import type { Album, Artist, Shelf, Track } from '../model/types';
import { album, artist, track } from '../testkit';
import { type HomeModel, type HomePorts, addedThisWeek, dailyDiscovery, loadHome, newArrivals } from './buildHome';

const NOW = Date.parse('2026-12-30T12:00:00Z');
const DAY = 24 * 3_600_000;

const item = <E extends Track | Album>(entity: E, extra: Partial<LibraryItem<E>> = {}): LibraryItem<E> => ({ entity, addedAt: 0, playCount: 0, downloaded: false, lossless: false, ...extra });

function ports(overrides: Partial<HomePorts> = {}): HomePorts {
    return {
        now: () => NOW,
        recentTracks: async () => [],
        recentAlbums: async () => [],
        recentArtists: async () => [],
        libraryTracks: async () => [],
        libraryAlbums: async () => [],
        likedTracks: async () => [],
        sources: [],
        similarArtists: async () => [],
        ...overrides
    };
}

describe('local mixes', () => {
    it('daily discovery is the unplayed songs, the same picks all day and others the next day', () => {
        const library = Array.from({ length: 60 }, (_, index) => item(track('tidal', `Song ${index}`, 'A'), { playCount: index < 5 ? 3 : 0 }));
        const today = dailyDiscovery(library, NOW);
        expect(today).toHaveLength(30);
        expect(today.every((entry) => !entry.title.match(/^Song [0-4]$/))).toBe(true);
        expect(dailyDiscovery(library, NOW + 3_600_000)).toEqual(today);
        expect(dailyDiscovery(library, NOW + DAY)).not.toEqual(today);
    });

    it('daily discovery falls back to the least played songs of a small library', () => {
        const library = [item(track('tidal', 'Often', 'A'), { playCount: 9 }), item(track('tidal', 'Rare', 'A'), { playCount: 1 })];
        expect(dailyDiscovery(library, NOW).map((entry) => entry.title).sort()).toEqual(['Often', 'Rare']);
        expect(dailyDiscovery([], NOW)).toEqual([]);
    });

    it('added this week keeps the last 7 days, newest first', () => {
        const library = [item(track('tidal', 'Old', 'A'), { addedAt: NOW - 8 * DAY }), item(track('tidal', 'Mid', 'A'), { addedAt: NOW - 3 * DAY }), item(track('tidal', 'New', 'A'), { addedAt: NOW - DAY })];
        expect(addedThisWeek(library, NOW).map((entry) => entry.title)).toEqual(['New', 'Mid']);
    });

    it('new arrivals are albums released in the last 90 days with a full date', () => {
        const library = [
            item(album('tidal', 'Fresh', 'A', { releaseDate: '2026-12-01' })),
            item(album('tidal', 'Fresher', 'A', { releaseDate: '2026-12-20' })),
            item(album('tidal', 'Old', 'A', { releaseDate: '2026-01-01' })),
            item(album('tidal', 'Year only', 'A', { releaseDate: '2026' })),
            item(album('tidal', 'Future', 'A', { releaseDate: '2027-02-01' }))
        ];
        expect(newArrivals(library, NOW).map((entry) => entry.title)).toEqual(['Fresher', 'Fresh']);
    });
});

describe('loadHome', () => {
    it('starts with every section loading, settles each on its own and reports each update', async () => {
        const updates: HomeModel[] = [];
        const gate: { release: () => void } = { release: () => undefined };
        const slow = new Promise<Album[]>((resolve) => (gate.release = () => resolve([album('tidal', 'Recent', 'A')])));
        const library = [item(track('local', 'On device', 'A', { artwork: { url: 'file:///cover' } }), { addedAt: NOW - DAY })];
        const pending = loadHome(ports({ recentAlbums: () => slow, libraryTracks: async () => library, likedTracks: async () => [track('tidal', 'Liked', 'A')] }), (model) => updates.push(model));
        await Promise.resolve();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(updates.length).toBeGreaterThan(0);
        expect(updates[updates.length - 1].jumpBackIn).toEqual({ state: 'loading' });
        expect(updates[updates.length - 1].tiles.state).toBe('ready');
        gate.release();
        const model = await pending;
        expect(model.jumpBackIn).toMatchObject({ state: 'ready' });
        expect(model.fromDevice).toMatchObject({ state: 'ready', data: [{ title: 'On device' }] });
        expect(model.tiles).toMatchObject({ state: 'ready' });
        if (model.tiles.state === 'ready') {
            expect(model.tiles.data.map((card) => card.kind)).toEqual(['liked', 'dailyDiscovery', 'downloads', 'addedThisWeek']);
            expect(model.tiles.data[0]).toMatchObject({ title: 'Liked songs', count: 1 });
        }
    });

    it('a failing section is failed alone; the rest still load', async () => {
        const model = await loadHome(ports({ recentAlbums: async () => Promise.reject(new Error('db locked')), recentTracks: async () => [track('tidal', 'Last', 'Band')] }));
        expect(model.jumpBackIn).toEqual({ state: 'failed', message: 'db locked' });
        expect(model.tiles).toMatchObject({ state: 'ready' });
        if (model.tiles.state === 'ready') {
            expect(model.tiles.data.find((card) => card.kind === 'radio')).toMatchObject({ title: 'Last radio', subtitle: 'Band' });
        }
        expect(model.madeForYou).toEqual({ state: 'empty' });
    });

    it('adds mixes only from sources that provide them, and tolerates a source that fails', async () => {
        const mixes: Shelf[] = [{ id: 'mixes', title: 'Mixes', items: [{ kind: 'playlist', title: 'My Mix 1', refs: [{ source: 'youtube', id: 'RDTMAK1' }] }, track('youtube', 'not a mix', 'A')] }];
        const model = await loadHome(
            ports({
                sources: [
                    { id: 'youtube', home: async () => mixes },
                    { id: 'tidal', home: async () => Promise.reject(new Error('offline')) },
                    { id: 'local', home: async () => [] }
                ]
            })
        );
        expect(model.madeForYou).toMatchObject({ state: 'ready', failedSources: ['tidal'] });
        if (model.madeForYou.state === 'ready') {
            expect(model.madeForYou.data).toMatchObject([{ id: 'mix:youtube:RDTMAK1', kind: 'sourceMix', title: 'My Mix 1', source: 'youtube' }]);
        }
    });

    it('a source mix replaces the local card of the same name', async () => {
        const library = Array.from({ length: 12 }, (_, index) => item(track('tidal', `Song ${index}`, 'A')));
        const mixes: Shelf[] = [{ id: 'mixes', title: 'Mixes', items: [{ kind: 'playlist', title: 'My Daily Discovery', refs: [{ source: 'tidal', id: 'mix:disc' }] }, { kind: 'playlist', title: 'My Mix 1', refs: [{ source: 'tidal', id: 'mix:m1' }] }] }];
        const model = await loadHome(ports({ libraryTracks: async () => library, sources: [{ id: 'tidal', home: async () => mixes }] }));
        expect(model.madeForYou).toMatchObject({ state: 'ready' });
        if (model.madeForYou.state === 'ready') {
            expect(model.madeForYou.data.map((card) => [card.kind, card.title])).toEqual([
                ['sourceMix', 'My Daily Discovery'],
                ['sourceMix', 'My Mix 1']
            ]);
        }
    });

    it('because you listened: similar artists of the latest artists, the seed removed, a failing seed dropped', async () => {
        const seeds: Artist[] = [artist('tidal', 'Justice'), artist('tidal', 'Daft Punk')];
        const model = await loadHome(
            ports({
                recentArtists: async () => seeds,
                similarArtists: async (seed) => (seed.name === 'Justice' ? [artist('tidal', 'Justice'), artist('youtube', 'Breakbot'), artist('tidal', 'SebastiAn')] : Promise.reject(new Error('timeout')))
            })
        );
        expect(model.because).toMatchObject({ state: 'ready' });
        if (model.because.state === 'ready') {
            expect(model.because.data).toHaveLength(1);
            expect(model.because.data[0].artists.map((entry) => entry.name)).toEqual(['Breakbot', 'SebastiAn']);
        }
        const allFail = await loadHome(ports({ recentArtists: async () => seeds, similarArtists: async () => Promise.reject(new Error('down')) }));
        expect(allFail.because).toEqual({ state: 'failed', message: 'down' });
    });
});
