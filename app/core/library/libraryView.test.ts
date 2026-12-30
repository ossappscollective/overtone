import { describe, expect, it } from 'vitest';
import type { PlaylistInfo } from './PlaylistStore';
import { DEFAULT_LIBRARY_FILTER, queryLibrary } from './query';
import { effectiveFilter, isDefaultFilter, parseLibraryFilter, playlistItems, showCountLabel, sortLabel, toggleSource } from './libraryView';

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
