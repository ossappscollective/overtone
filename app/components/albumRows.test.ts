import { describe, expect, it } from 'vitest';
import type { Track } from '~/core/model/types';
import { albumRows, isSameTrack, sourceCodeOf } from './albumRows';

const song = (title: string, overrides: Partial<Track> = {}): Track => ({ kind: 'track', title, artists: [], durationMs: 1000, refs: [{ source: 'tidal', id: title }], ...overrides });

describe('albumRows', () => {
    it('numbers the tracks by their track number and keeps the index in the album', () => {
        const rows = albumRows([song('A', { trackNumber: 1 }), song('B', { trackNumber: 2 })]);
        expect(rows.map((row) => (row.type === 'track' ? [row.number, row.index] : row.type))).toEqual([
            [1, 0],
            [2, 1]
        ]);
    });

    it('falls back to the position when a source has no track numbers', () => {
        const rows = albumRows([song('A'), song('B')]);
        expect(rows.map((row) => (row.type === 'track' ? row.number : 0))).toEqual([1, 2]);
    });

    it('adds a header per disc of a multi-disc album and restarts the numbering', () => {
        const rows = albumRows([song('A', { discNumber: 1, trackNumber: 1 }), song('B', { discNumber: 2, trackNumber: 1 }), song('C', { discNumber: 2, trackNumber: 2 })]);
        expect(rows.map((row) => (row.type === 'disc' ? `Disc ${row.disc}` : `${row.number}:${row.track.title}`))).toEqual(['Disc 1', '1:A', 'Disc 2', '1:B', '2:C']);
    });

    it('has no disc header for a single disc', () => {
        expect(albumRows([song('A', { discNumber: 1 }), song('B', { discNumber: 1 })]).some((row) => row.type === 'disc')).toBe(false);
    });

    it('gives every row a distinct key', () => {
        const rows = albumRows([song('A', { discNumber: 1 }), song('A', { discNumber: 2 })]);
        expect(new Set(rows.map((row) => row.key)).size).toBe(rows.length);
    });
});

describe('sourceCodeOf', () => {
    const config = { order: ['tidal', 'youtube'] } as const;

    it('is empty with a single source', () => {
        expect(sourceCodeOf(song('A'), config)).toBe('');
    });

    it('writes the playing source in capitals', () => {
        expect(
            sourceCodeOf(
                song('A', {
                    refs: [
                        { source: 'tidal', id: '1' },
                        { source: 'youtube', id: 'a' }
                    ]
                }),
                config
            )
        ).toBe('Ty');
    });

    it('marks the fallback as the one that plays when the first source is unavailable', () => {
        expect(
            sourceCodeOf(
                song('A', {
                    refs: [
                        { source: 'tidal', id: '1', available: false },
                        { source: 'youtube', id: 'a' }
                    ]
                }),
                config
            )
        ).toBe('tY');
    });

    it('drops the sources that are off', () => {
        expect(
            sourceCodeOf(
                song('A', {
                    refs: [
                        { source: 'tidal', id: '1' },
                        { source: 'youtube', id: 'a' }
                    ]
                }),
                { order: ['tidal'] }
            )
        ).toBe('');
    });
});

describe('isSameTrack', () => {
    it('matches on a shared source ref and never on nothing', () => {
        const merged = song('A', { refs: [{ source: 'tidal', id: '1' }, { source: 'youtube', id: 'a' }] });
        expect(isSameTrack(merged, song('A', { refs: [{ source: 'youtube', id: 'a' }] }))).toBe(true);
        expect(isSameTrack(merged, song('B', { refs: [{ source: 'youtube', id: 'b' }] }))).toBe(false);
        expect(isSameTrack(merged, undefined)).toBe(false);
    });
});
