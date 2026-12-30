import { describe, expect, it } from 'vitest';
import { album, track } from '../testkit';
import { DEFAULT_PRIORITY } from '../unify/priority';
import { buildTrackItems, isLossless } from './items';
import { DEFAULT_LIBRARY_FILTER, type LibraryFilter, type LibraryItem, countLibrary, queryLibrary } from './query';
import { enabledOrder, moveSource, normalizeOrder } from './sourceOrder';
import { trackFingerprint } from '../match/normalize';
import type { Track } from '../model/types';

const item = (entity: Track, extra: Partial<LibraryItem<Track>> = {}): LibraryItem<Track> => ({ entity, addedAt: 0, playCount: 0, downloaded: false, lossless: false, ...extra });
const filter = (patch: Partial<LibraryFilter>): LibraryFilter => ({ ...DEFAULT_LIBRARY_FILTER, ...patch });

const items = [
    item(track('tidal', 'Beta', 'Zed'), { addedAt: 10, playCount: 5, lossless: true, releaseDate: '2024-05-01' }),
    item(track('youtube', 'alpha', 'Yan'), { addedAt: 30, playCount: 1, releaseDate: '2021' }),
    item(track('local', 'Charlie', 'Xan', { refs: [{ source: 'local', id: 'dl:tidal:7', origin: 'tidal' }] }), { addedAt: 20, playCount: 9, downloaded: true, lossless: true })
];
const titles = (list: readonly LibraryItem<Track>[]) => list.map((entry) => entry.entity.title);

describe('queryLibrary', () => {
    it('sorts by each key, the dateless last for the release date', () => {
        expect(titles(queryLibrary(items, filter({ sort: 'recentlyAdded' })))).toEqual(['alpha', 'Charlie', 'Beta']);
        expect(titles(queryLibrary(items, filter({ sort: 'title' })))).toEqual(['alpha', 'Beta', 'Charlie']);
        expect(titles(queryLibrary(items, filter({ sort: 'artist' })))).toEqual(['Charlie', 'alpha', 'Beta']);
        expect(titles(queryLibrary(items, filter({ sort: 'releaseDate' })))).toEqual(['Beta', 'alpha', 'Charlie']);
        expect(titles(queryLibrary(items, filter({ sort: 'mostPlayed' })))).toEqual(['Charlie', 'Beta', 'alpha']);
    });

    it('filters by several sources, downloaded only and lossless only; the count matches the list', () => {
        expect(titles(queryLibrary(items, filter({ sources: ['tidal'] })))).toEqual(['Charlie', 'Beta']);
        expect(titles(queryLibrary(items, filter({ sources: ['youtube', 'tidal'] }))).sort()).toEqual(['Beta', 'Charlie', 'alpha']);
        expect(titles(queryLibrary(items, filter({ downloadedOnly: true })))).toEqual(['Charlie']);
        expect(titles(queryLibrary(items, filter({ losslessOnly: true, sources: ['tidal'] })))).toEqual(['Charlie', 'Beta']);
        for (const patch of [{}, { sources: ['local' as const] }, { losslessOnly: true }, { downloadedOnly: true, losslessOnly: true }]) {
            expect(countLibrary(items, filter(patch))).toBe(queryLibrary(items, filter(patch)).length);
        }
        expect(countLibrary(items, filter({ sources: ['youtube'], downloadedOnly: true }))).toBe(0);
    });

    it('sorts albums by their own release date', () => {
        const albums = [album('tidal', 'Old', 'A', { releaseDate: '2001-01-01' }), album('tidal', 'New', 'A', { releaseDate: '2025-03-04' })].map((entity) => ({ entity, addedAt: 0, playCount: 0, downloaded: false, lossless: false }));
        expect(queryLibrary(albums, filter({ sort: 'releaseDate' })).map((entry) => entry.entity.title)).toEqual(['New', 'Old']);
    });
});

describe('buildTrackItems', () => {
    it('merges liked, scanned and downloaded copies, takes the latest add time and the play count of the song', () => {
        const liked = track('tidal', 'Song', 'Band', { isrc: 'US0000000001', refs: [{ source: 'tidal', id: '1', quality: { tier: 'high' } }] });
        const local = track('local', 'Song', 'Band', { refs: [{ source: 'local', id: 'dl:tidal:1' }] });
        const other = track('local', 'Else', 'Band');
        const built = buildTrackItems(
            [
                { entity: liked, addedAt: 100 },
                { entity: local, addedAt: 500, downloaded: true },
                { entity: other, addedAt: 50 }
            ],
            DEFAULT_PRIORITY,
            { tracks: new Map([[trackFingerprint(liked), 4]]), albums: new Map(), artists: new Map() }
        );
        expect(built).toHaveLength(2);
        const merged = built.find((entry) => entry.entity.title === 'Song');
        expect(merged).toMatchObject({ addedAt: 500, playCount: 4, downloaded: true, lossless: true });
        expect(merged?.entity.refs.map((ref) => ref.source).sort()).toEqual(['local', 'tidal']);
    });

    it('reads lossless from codec, bit depth, Tidal tiers and not from a YouTube tier', () => {
        expect(isLossless([{ source: 'local', id: '1', quality: { codec: 'flac' } }])).toBe(true);
        expect(isLossless([{ source: 'tidal', id: '1', quality: { tier: 'high' } }])).toBe(true);
        expect(isLossless([{ source: 'local', id: '1', origin: 'tidal', quality: { tier: 'high' } }])).toBe(true);
        expect(isLossless([{ source: 'youtube', id: '1', quality: { tier: 'high', codec: 'opus', bitrateKbps: 160 } }])).toBe(false);
        expect(isLossless([{ source: 'tidal', id: '1' }])).toBe(false);
    });
});

describe('source order', () => {
    it('moves a source to an index and ignores a move that points outside', () => {
        expect(moveSource(['local', 'tidal', 'youtube'], 2, 0)).toEqual(['youtube', 'local', 'tidal']);
        expect(moveSource(['local', 'tidal', 'youtube'], 0, 1)).toEqual(['tidal', 'local', 'youtube']);
        expect(moveSource(['local', 'tidal', 'youtube'], 0, 5)).toEqual(['local', 'tidal', 'youtube']);
    });

    it('keeps a disabled source in its place and out of the playback order', () => {
        expect(enabledOrder(['local', 'tidal', 'youtube'], ['tidal'])).toEqual(['local', 'youtube']);
        expect(normalizeOrder(['youtube', 'bogus', 'youtube'])).toEqual(['youtube', 'tidal', 'local']);
    });
});
