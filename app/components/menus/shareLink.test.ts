import { describe, expect, it } from 'vitest';
import type { Album, Artist, Track } from '~/core/model/types';
import { shareText } from './shareLink';

const track: Track = { kind: 'track', title: 'Lantern Season', artists: [{ name: 'Night Ferry', refs: [] }], durationMs: 1, refs: [{ source: 'youtube', id: 'abc' }, { source: 'tidal', id: '77' }] };

describe('shareText', () => {
    it('shares the Tidal link first, then the YouTube Music one', () => {
        expect(shareText(track)).toBe('Lantern Season · Night Ferry\nhttps://tidal.com/browse/track/77');
        expect(shareText({ ...track, refs: [track.refs[0]] })).toBe('Lantern Season · Night Ferry\nhttps://music.youtube.com/watch?v=abc');
    });

    it('builds album and artist links', () => {
        const album: Album = { kind: 'album', title: 'Harbour Lights', artists: [{ name: 'Night Ferry', refs: [] }], refs: [{ source: 'tidal', id: '5' }] };
        const artist: Artist = { kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '9' }] };
        expect(shareText(album)).toBe('Harbour Lights · Night Ferry\nhttps://tidal.com/browse/album/5');
        expect(shareText(artist)).toBe('Night Ferry\nhttps://tidal.com/browse/artist/9');
    });

    it('shares only the title of something that is on this device', () => {
        expect(shareText({ ...track, refs: [{ source: 'local', id: '/music/a.flac' }] })).toBe('Lantern Season · Night Ferry');
    });
});
