import { describe, expect, it } from 'vitest';
import type { PlaylistEntry } from '~/core/library/PlaylistStore';
import type { Track } from '~/core/model/types';
import { positionsOf, splitForTidal } from './addToPlaylist';

const song = (title: string, id: string, overrides: Partial<Track> = {}): Track => ({ kind: 'track', title, artists: [{ name: 'Night Ferry', refs: [] }], durationMs: 200_000, refs: [{ source: 'tidal', id }], ...overrides });
const entry = (position: number, track: Track): PlaylistEntry => ({ position, track, addedAt: 0 });

describe('positionsOf', () => {
    it('finds a track by its source ref', () => {
        expect(positionsOf([entry(0, song('A', '1')), entry(1, song('B', '2'))], song('B', '2'))).toEqual([1]);
    });

    it('finds the same song from another source by its fingerprint', () => {
        const youtubeCopy = song('B', 'yt', { refs: [{ source: 'youtube', id: 'yt' }] });
        expect(positionsOf([entry(0, song('A', '1')), entry(1, song('B', '2'))], youtubeCopy)).toEqual([1]);
    });

    it('returns every position of a repeated song, and none for a song that is not in the playlist', () => {
        const entries = [entry(0, song('A', '1')), entry(1, song('B', '2')), entry(2, song('A', '1'))];
        expect(positionsOf(entries, song('A', '1'))).toEqual([0, 2]);
        expect(positionsOf(entries, song('Z', '9'))).toEqual([]);
    });
});

describe('splitForTidal', () => {
    const youtubeOnly = song('Y', 'yt', { refs: [{ source: 'youtube', id: 'yt' }] });

    it('keeps the songs Tidal knows and counts the ones it does not', () => {
        expect(splitForTidal([song('A', '1'), youtubeOnly, song('B', '2')])).toEqual({ addable: [song('A', '1'), song('B', '2')], skipped: 1 });
    });

    it('refuses a song that only has a YouTube ref', () => {
        expect(splitForTidal([youtubeOnly])).toEqual({ addable: [], skipped: 1 });
    });
});
