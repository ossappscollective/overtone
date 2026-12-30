import { describe, expect, it } from 'vitest';
import type { PlaylistEntry } from '~/core/library/PlaylistStore';
import type { AddTarget } from '~/core/library/availability';
import type { Track, Video } from '~/core/model/types';
import { positionsOf, splitForTidal, videoTargets } from './addToPlaylist';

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

describe('splitForTidal with videos', () => {
    const video = (id: string, source: 'tidal' | 'youtube' = 'tidal'): Video => ({ kind: 'video', title: 'Clip', artists: [], durationMs: 1000, available: true, refs: [{ source, id }] });

    it('keeps a video Tidal knows and refuses one from another source', () => {
        expect(splitForTidal([video('7'), video('y', 'youtube')])).toEqual({ addable: [video('7')], skipped: 1 });
    });
});

describe('videoTargets', () => {
    const target = (overrides: Partial<AddTarget>): AddTarget => ({ id: 'x', name: 'X', origin: 'local', trackCount: 0, cover: [], sources: [], contains: false, readOnly: false, ...overrides });

    it('disables the local playlists, which only hold songs, and leaves the Tidal ones as they are', () => {
        const result = videoTargets([target({ id: 'loc' }), target({ id: 'tidal:1', origin: 'tidal' }), target({ id: 'tidal:2', origin: 'tidal', readOnly: true, disabledReason: 'Tidal playlists are read-only here' })]);
        expect(result[0]).toMatchObject({ readOnly: true, disabledReason: 'Videos can only go to your Tidal playlists' });
        expect(result[1]).toMatchObject({ readOnly: false });
        expect(result[2]).toMatchObject({ readOnly: true, disabledReason: 'Tidal playlists are read-only here' });
    });
});
