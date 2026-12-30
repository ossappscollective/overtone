import { describe, expect, it } from 'vitest';
import { findTidalLink, parseTidalLink } from './links';

const mix = '0107f4a5e4fd8ce5a9a01cdef4cfb0';
const uuid = '7b1c2f9e-3a4d-4c5b-8e6f-0123456789ab';

describe('parseTidalLink', () => {
    it('reads the web links of the four kinds', () => {
        expect(parseTidalLink('https://tidal.com/browse/album/123')).toEqual({ kind: 'album', id: '123' });
        expect(parseTidalLink('https://tidal.com/browse/artist/456')).toEqual({ kind: 'artist', id: '456' });
        expect(parseTidalLink('https://tidal.com/browse/track/789')).toEqual({ kind: 'track', id: '789' });
        expect(parseTidalLink(`https://tidal.com/browse/playlist/${uuid}`)).toEqual({ kind: 'playlist', id: uuid });
    });

    it('reads mixes and videos', () => {
        expect(parseTidalLink(`https://tidal.com/browse/mix/${mix}`)).toEqual({ kind: 'mix', id: mix });
        expect(parseTidalLink(`tidal://mix/${mix.toUpperCase()}`)).toEqual({ kind: 'mix', id: mix });
        expect(parseTidalLink('https://tidal.com/browse/video/98765')).toEqual({ kind: 'video', id: '98765' });
        expect(parseTidalLink('tidal://video/98765')).toEqual({ kind: 'video', id: '98765' });
    });

    it('reads the other hosts and the missing "browse"', () => {
        expect(parseTidalLink('https://listen.tidal.com/track/123/u')).toEqual({ kind: 'track', id: '123' });
        expect(parseTidalLink(`http://www.tidal.com/playlist/${uuid}`)).toEqual({ kind: 'playlist', id: uuid });
        expect(parseTidalLink('tidal.com/browse/track/123')).toEqual({ kind: 'track', id: '123' });
    });

    it('reads the tidal scheme', () => {
        expect(parseTidalLink('tidal://artist/123')).toEqual({ kind: 'artist', id: '123' });
        expect(parseTidalLink('tidal://album/123')).toEqual({ kind: 'album', id: '123' });
        expect(parseTidalLink(`tidal://playlist/${uuid}`)).toEqual({ kind: 'playlist', id: uuid });
    });

    it('takes the track of an album link that names one, and ignores spaces and a query', () => {
        expect(parseTidalLink('https://tidal.com/browse/album/123/track/456')).toEqual({ kind: 'track', id: '456' });
        expect(parseTidalLink('  https://tidal.com/browse/album/123?u\n')).toEqual({ kind: 'album', id: '123' });
    });

    it('refuses what is not a Tidal item', () => {
        expect(parseTidalLink('https://tidal.com/browse/track/abc')).toBeUndefined();
        expect(parseTidalLink('https://tidal.com/browse/track')).toBeUndefined();
        expect(parseTidalLink('https://tidal.com/browse/playlist/not-a-uuid')).toBeUndefined();
        expect(parseTidalLink('https://example.com/track/123')).toBeUndefined();
        expect(parseTidalLink('https://tidal.com.evil.com/track/123')).toBeUndefined();
        expect(parseTidalLink('https://tidal.com/browse/mix/zz')).toBeUndefined();
        expect(parseTidalLink('https://tidal.com/browse/video/abc')).toBeUndefined();
        expect(parseTidalLink('tidal://login/auth?code=1')).toBeUndefined();
    });
});

describe('findTidalLink', () => {
    it('finds a link in the text a share sheet or a clipboard hands over', () => {
        expect(findTidalLink('Listen to Foo on TIDAL https://tidal.com/browse/album/123?u now')).toEqual({ kind: 'album', id: '123' });
        expect(findTidalLink('tidal://track/5')).toEqual({ kind: 'track', id: '5' });
    });

    it('finds nothing in a search term', () => {
        expect(findTidalLink('daft punk')).toBeUndefined();
        expect(findTidalLink('')).toBeUndefined();
        expect(findTidalLink('see https://example.com/track/1')).toBeUndefined();
    });
});
