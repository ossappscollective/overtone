import { describe, expect, it } from 'vitest';
import type { Playlist } from '../model/types';
import type { PlaylistInfo } from './PlaylistStore';
import { DEFAULT_LIBRARY_FILTER, queryLibrary } from './query';
import { effectiveFilter, effectiveSort, isDefaultFilter, parseLibraryFilter, mixItems, playlistItems, remotePlaylistItems, withFollows, showCountLabel, sortLabel, sortsFor, toggleSource } from './libraryView';

describe('effectiveFilter', () => {
    const picked = { ...DEFAULT_LIBRARY_FILTER, sources: ['tidal' as const, 'youtube' as const] };

    it('keeps the sheet sources while the scope is All', () => {
        expect(effectiveFilter(picked, 'unified', false).sources).toEqual(['tidal', 'youtube']);
    });

    it('lets a single source scope win over the sheet', () => {
        expect(effectiveFilter(picked, 'local', false).sources).toEqual(['local']);
    });

    it('offline narrows to the device whatever the scope is', () => {
        expect(effectiveFilter(picked, 'tidal', true).sources).toEqual(['local']);
        expect(effectiveFilter(DEFAULT_LIBRARY_FILTER, 'unified', true).sources).toEqual(['local']);
    });
});

describe('toggleSource', () => {
    it('adds and removes, in source order', () => {
        const withLocal = toggleSource(DEFAULT_LIBRARY_FILTER, 'local');
        const both = toggleSource(withLocal, 'tidal');
        expect(both.sources).toEqual(['tidal', 'local']);
        expect(toggleSource(both, 'local').sources).toEqual(['tidal']);
    });

    it('all three picked is the same as none', () => {
        const two = { ...DEFAULT_LIBRARY_FILTER, sources: ['tidal' as const, 'youtube' as const] };
        expect(toggleSource(two, 'local').sources).toEqual([]);
    });
});

describe('texts', () => {
    it('detects the default filter', () => {
        expect(isDefaultFilter(DEFAULT_LIBRARY_FILTER)).toBe(true);
        expect(isDefaultFilter({ ...DEFAULT_LIBRARY_FILTER, losslessOnly: true })).toBe(false);
        expect(isDefaultFilter({ ...DEFAULT_LIBRARY_FILTER, sort: 'title' })).toBe(false);
    });

    it('labels the sort and the button', () => {
        expect(sortLabel('mostPlayed')).toBe('Most played');
        expect([showCountLabel(342, 'songs'), showCountLabel(1, 'albums'), showCountLabel(0, 'artists')]).toEqual(['Show 342 songs', 'Show 1 album', 'Show 0 artists']);
    });
});

describe('playlistItems', () => {
    const info = (id: string, name: string, sources: PlaylistInfo['sources'], updatedAt: number): PlaylistInfo => ({ id, name, createdAt: 0, updatedAt, trackCount: 3, durationMs: 0, cover: [], sources });

    it('sorts and filters playlists like any other list, and keeps the id', () => {
        const items = playlistItems([info('a', 'Night drive', ['tidal', 'local'], 1), info('b', 'Focus', ['youtube'], 3), info('c', 'Gym', ['local'], 2)]);
        expect(queryLibrary(items, DEFAULT_LIBRARY_FILTER).map((item) => item.entity.key)).toEqual(['b', 'c', 'a']);
        expect(queryLibrary(items, { ...DEFAULT_LIBRARY_FILTER, sort: 'title' }).map((item) => item.entity.title)).toEqual(['Focus', 'Gym', 'Night drive']);
        expect(queryLibrary(items, { ...DEFAULT_LIBRARY_FILTER, sources: ['local'] }).map((item) => item.entity.key)).toEqual(['c', 'a']);
    });
});

describe('parseLibraryFilter', () => {
    it('reads back what was saved', () => {
        const saved = { sort: 'title', sources: ['local', 'tidal'], downloadedOnly: true, losslessOnly: false };
        expect(parseLibraryFilter(JSON.stringify(saved))).toEqual({ ...saved, sources: ['tidal', 'local'] });
    });

    it('falls back to the default for nothing, garbage and unknown values', () => {
        expect(parseLibraryFilter(undefined)).toEqual(DEFAULT_LIBRARY_FILTER);
        expect(parseLibraryFilter('{')).toEqual(DEFAULT_LIBRARY_FILTER);
        expect(parseLibraryFilter(JSON.stringify({ sort: 'bogus', sources: ['nope', 'youtube'], downloadedOnly: 'yes' }))).toEqual({ ...DEFAULT_LIBRARY_FILTER, sources: ['youtube'] });
    });
});

describe('sortsFor and effectiveSort', () => {
    it('offers created, updated and duration to playlists and duration to songs only', () => {
        const ids = (category: Parameters<typeof sortsFor>[0]) => sortsFor(category).map((sort) => sort.id);
        expect(ids('playlists')).toEqual(expect.arrayContaining(['duration', 'created', 'updated', 'title']));
        expect(ids('songs')).toContain('duration');
        expect(ids('songs')).not.toContain('created');
        expect(ids('albums')).not.toContain('duration');
        expect(ids('artists')).not.toContain('duration');
        expect(ids('mixes')).toEqual(['recentlyAdded', 'title']);
    });

    it('falls back to recently added when the sort does not exist for the list', () => {
        expect(effectiveSort('songs', 'created')).toBe('recentlyAdded');
        expect(effectiveSort('playlists', 'created')).toBe('created');
        expect(effectiveSort('mixes', 'mostPlayed')).toBe('recentlyAdded');
        expect(effectiveSort('albums', 'title')).toBe('title');
    });

    it('labels the new sorts', () => {
        expect(sortLabel('duration')).toBe('Duration');
        expect(sortLabel('created')).toBe('Created');
        expect(sortLabel('updated')).toBe('Last updated');
    });
});

describe('playlist items carry their dates', () => {
    it('keeps created, updated and duration of an own playlist', () => {
        const [entry] = playlistItems([{ id: 'a', name: 'A', createdAt: 10, updatedAt: 20, trackCount: 1, durationMs: 5000, cover: [], sources: ['local'] }]);
        expect([entry.createdAt, entry.updatedAt, entry.durationMs]).toEqual([10, 20, 5000]);
    });

    it('takes them from the playlist a source lists', () => {
        const [entry] = remotePlaylistItems([{ kind: 'playlist', title: 'T', refs: [], createdAt: 1, updatedAt: 2, durationMs: 3 }], 100);
        expect([entry.createdAt, entry.updatedAt, entry.durationMs]).toEqual([1, 2, 3]);
    });
});

describe('withFollows', () => {
    const listed = (id: string, extra: Partial<Playlist> = {}): Playlist => ({ kind: 'playlist', title: id, refs: [{ source: 'tidal', id }], ...extra });
    const entry = (id: string, synced = true) => ({ kind: 'playlist' as const, sourceId: id, entity: listed(id), followedAt: 1, synced });

    it('keeps what the account lists', () => {
        expect(withFollows([listed('mine'), listed('theirs')], [entry('theirs')], new Map()).map((playlist) => playlist.title)).toEqual(['mine', 'theirs']);
    });

    it('adds a follow the account does not list yet, once', () => {
        expect(withFollows([listed('mine')], [entry('new', false)], new Map([['new', true]])).map((playlist) => playlist.title)).toEqual(['new', 'mine']);
        expect(withFollows([listed('theirs')], [entry('theirs', false)], new Map([['theirs', true]]))).toHaveLength(1);
    });

    it('hides a playlist the user unfollowed and the account still lists', () => {
        expect(withFollows([listed('mine'), listed('theirs')], [], new Map([['theirs', false]])).map((playlist) => playlist.title)).toEqual(['mine']);
    });
});

describe('mixItems', () => {
    it('dates a mix by the day it was saved and keeps the account order for the undated', () => {
        const mix = (id: string): Playlist => ({ kind: 'playlist', title: id, refs: [{ source: 'tidal', id: `mix:${id}` }] });
        const [dated, first, second] = mixItems([{ playlist: mix('a'), savedAt: 5000 }, { playlist: mix('b') }, { playlist: mix('c') }], 100);
        expect(dated.addedAt).toBe(5000);
        expect(first.addedAt).toBeGreaterThan(second.addedAt);
    });
});
