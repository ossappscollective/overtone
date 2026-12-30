import { describe, expect, it } from 'vitest';
import type { Video } from '~/core/model/types';
import { videoArtists, videoSubtitle } from './videoText';

const video: Video = { kind: 'video', title: 'Song', artists: [{ name: 'A', refs: [] }, { name: 'B', refs: [] }], durationMs: 1000, available: true, refs: [], releaseDate: '2000-10-02' };

describe('videoSubtitle', () => {
    it('joins the artists and adds the release year', () => {
        expect(videoArtists(video)).toBe('A, B');
        expect(videoSubtitle(video)).toBe('A, B · 2000');
    });

    it('leaves out a missing year', () => {
        expect(videoSubtitle({ ...video, releaseDate: undefined })).toBe('A, B');
    });
});
