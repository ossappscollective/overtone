import { describe, expect, it } from 'vitest';
import { album, track } from '../testkit';
import { DEFAULT_PRIORITY } from '../unify/priority';
import { buildTrackItems, isLossless } from './items';
import { DEFAULT_LIBRARY_FILTER, type LibraryFilter, type LibraryItem, countLibrary, queryLibrary, queryTracks, trackSortLabel } from './query';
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

describe('duration, created and updated sorts', () => {
    const playlist = (title: string, extra: Partial<LibraryItem> = {}): LibraryItem => ({
        entity: { kind: 'playlist', title, refs: [{ source: 'tidal', id: title }] },
        addedAt: 0,
        playCount: 0,
        downloaded: false,
        lossless: false,
        ...extra
    });
    const lists = [playlist('Short', { durationMs: 60_000, createdAt: 30, updatedAt: 5 }), playlist('Long', { durationMs: 900_000, createdAt: 10, updatedAt: 50 }), playlist('Undated')];
    const names = (list: readonly LibraryItem[]) => list.map((entry) => (entry.entity.kind === 'artist' ? entry.entity.name : entry.entity.title));

    it('puts the longest first and what has no duration last', () => {
        expect(names(queryLibrary(lists, filter({ sort: 'duration' })))).toEqual(['Long', 'Short', 'Undated']);
    });

    it('takes the duration of a track from the track', () => {
        const songs = [item(track('tidal', 'Brief', 'A', { durationMs: 1000 })), item(track('tidal', 'Epic', 'A', { durationMs: 600_000 }))];
        expect(titles(queryLibrary(songs, filter({ sort: 'duration' })))).toEqual(['Epic', 'Brief']);
    });

    it('puts the newest created or updated first and the undated last', () => {
        expect(names(queryLibrary(lists, filter({ sort: 'created' })))).toEqual(['Short', 'Long', 'Undated']);
        expect(names(queryLibrary(lists, filter({ sort: 'updated' })))).toEqual(['Long', 'Short', 'Undated']);
    });
});

describe('text filter', () => {
    const songs = [
        item(track('tidal', 'Blue Monday', 'New Order', { album: { title: 'Power, Corruption & Lies', refs: [] } })),
        item(track('tidal', 'Bizarre Love Triangle', 'New Order')),
        item(track('youtube', 'Café del Mar', 'Energy 52'))
    ];

    it('matches the title, an artist or the album, whatever the case or the accents', () => {
        expect(titles(queryLibrary(songs, filter({ text: 'blue' })))).toEqual(['Blue Monday']);
        expect(titles(queryLibrary(songs, filter({ text: 'NEW ORDER', sort: 'title' })))).toEqual(['Bizarre Love Triangle', 'Blue Monday']);
        expect(titles(queryLibrary(songs, filter({ text: 'cafe' })))).toEqual(['Café del Mar']);
        expect(titles(queryLibrary(songs, filter({ text: 'corruption' })))).toEqual(['Blue Monday']);
    });

    it('needs every word to match, in any field', () => {
        expect(titles(queryLibrary(songs, filter({ text: 'order triangle' })))).toEqual(['Bizarre Love Triangle']);
        expect(titles(queryLibrary(songs, filter({ text: 'order nothing' })))).toEqual([]);
    });

    it('matches the owner and the description of a playlist, the name of an artist', () => {
        const entries: LibraryItem[] = [
            { entity: { kind: 'playlist', title: 'Mix', owner: 'Dana', description: 'for running', refs: [] }, addedAt: 0, playCount: 0, downloaded: false, lossless: false },
            { entity: { kind: 'artist', name: 'Daft Punk', refs: [] }, addedAt: 0, playCount: 0, downloaded: false, lossless: false }
        ];
        expect(queryLibrary(entries, filter({ text: 'dana' }))).toHaveLength(1);
        expect(queryLibrary(entries, filter({ text: 'running' }))).toHaveLength(1);
        expect(queryLibrary(entries, filter({ text: 'daft' }))).toHaveLength(1);
    });

    it('an empty or blank text filters nothing, and the count follows it', () => {
        expect(queryLibrary(songs, filter({ text: '   ' }))).toHaveLength(3);
        expect(countLibrary(songs, filter({ text: 'new order' }))).toBe(2);
    });
});

describe('queryTracks', () => {
    const entry = (title: string, artist: string, albumTitle: string | undefined, durationMs: number, addedAt?: number) => ({
        track: track('tidal', title, artist, { durationMs, album: albumTitle ? { title: albumTitle, refs: [] } : undefined }),
        addedAt
    });
    const entries = [entry('Beta', 'Zed', 'Omega', 100, 10), entry('alpha', 'Yan', 'Delta', 300, 30), entry('Charlie', 'Xan', undefined, 200, 20), entry('Delta', 'Xan', 'Alpha', 0)];
    const read = (value: (typeof entries)[number]) => value;
    const names = (list: typeof entries) => list.map((value) => value.track.title);
    const run = (sort: Parameters<typeof queryTracks>[1]['sort'], text?: string) => names(queryTracks(entries, { sort, text }, read));

    it('keeps the source order for custom, the filter or not', () => {
        expect(run('custom')).toEqual(['Beta', 'alpha', 'Charlie', 'Delta']);
        expect(run('custom', 'xan')).toEqual(['Charlie', 'Delta']);
    });

    it('sorts by title, artist (then title) and album, accents and case blind, an album-less track last', () => {
        expect(run('title')).toEqual(['alpha', 'Beta', 'Charlie', 'Delta']);
        expect(run('artist')).toEqual(['Charlie', 'Delta', 'alpha', 'Beta']);
        expect(run('album')).toEqual(['Delta', 'alpha', 'Beta', 'Charlie']);
    });

    it('puts the newest added and the longest first, what has no date or length last', () => {
        expect(run('added')).toEqual(['alpha', 'Charlie', 'Beta', 'Delta']);
        expect(run('duration')).toEqual(['alpha', 'Charlie', 'Beta', 'Delta']);
    });

    it('filters on every word, then sorts what is left', () => {
        expect(run('title', 'xan')).toEqual(['Charlie', 'Delta']);
        expect(run('title', 'alpha')).toEqual(['alpha', 'Delta']);
        expect(run('title', 'nothing')).toEqual([]);
    });

    it('does not touch the input and has a label for each sort', () => {
        queryTracks(entries, { sort: 'title' }, read);
        expect(names(entries)).toEqual(['Beta', 'alpha', 'Charlie', 'Delta']);
        expect(trackSortLabel('added')).toBe('Date added');
        expect(trackSortLabel('custom')).toBe('Custom order');
    });
});
