import { describe, expect, it } from 'vitest';
import { artworkKeyOf, cleanTag, codecOfMime, parseTrackAndDisc } from './scanHelpers';

describe('scan helpers', () => {
    it('gives every track of an album the same cover key, whatever the guest or the case', () => {
        const key = artworkKeyOf({ album: 'Abbey Road', albumArtist: 'The Beatles', path: '/a', artist: 'x' });
        expect(artworkKeyOf({ album: 'ABBEY  road', artist: 'The Beatles feat. Guest', path: '/b' })).toBe(key);
        expect(artworkKeyOf({ album: 'Abbey Road', artist: 'Someone Else', path: '/c' })).not.toBe(key);
    });

    it('keys a track without album by its own path', () => {
        expect(artworkKeyOf({ path: '/m/single.mp3', artist: 'A' })).toBe('/m/single.mp3');
    });

    it('splits MediaStore track numbers that carry the disc', () => {
        expect(parseTrackAndDisc(3)).toEqual({ trackNumber: 3 });
        expect(parseTrackAndDisc('2003')).toEqual({ discNumber: 2, trackNumber: 3 });
        expect(parseTrackAndDisc('3/12')).toEqual({ trackNumber: 3 });
        expect(parseTrackAndDisc(null)).toEqual({});
        expect(parseTrackAndDisc(0)).toEqual({});
    });

    it('maps mime types to codecs and drops the unknown tag marker', () => {
        expect(codecOfMime('audio/FLAC')).toBe('flac');
        expect(codecOfMime('audio/weird')).toBeUndefined();
        expect(cleanTag('<unknown>')).toBeUndefined();
        expect(cleanTag('  Band ')).toBe('Band');
    });
});
