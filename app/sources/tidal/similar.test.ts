import { describe, expect, it } from 'vitest';
import { mapArtist } from './mappers';
import { parseSimilarArtists } from './similar';

// shaped like openapi.tidal.com/v2/artists/{id}/relationships/similarArtists?include=similarArtists,similarArtists.profileArt
const body = {
    data: [
        { id: '3566613', type: 'artists' },
        { id: '1566', type: 'artists' },
        { id: '999', type: 'artists' }
    ],
    included: [
        { id: '1566', type: 'artists', attributes: { name: 'Depeche Mode', popularity: 0.9 }, relationships: { profileArt: { data: [{ id: 'art-1566', type: 'artworks' }] } } },
        { id: '3566613', type: 'artists', attributes: { name: 'The Cure' }, relationships: { profileArt: { data: [] } } },
        {
            id: 'art-1566',
            type: 'artworks',
            attributes: {
                files: [
                    { href: 'https://resources.tidal.com/images/aaaaaaaa/bbbb/cccc/dddd/eeeeeeeeeeee/1280x1280.jpg', meta: { width: 1280, height: 1280 } },
                    { href: 'https://resources.tidal.com/images/aaaaaaaa/bbbb/cccc/dddd/eeeeeeeeeeee/320x320.jpg', meta: { width: 320, height: 320 } }
                ]
            }
        }
    ]
};

describe('parseSimilarArtists', () => {
    it('keeps the order of the relationship and the name of each artist', () => {
        expect(parseSimilarArtists(body).map((artist) => [artist.id, artist.name])).toEqual([
            [3566613, 'The Cure'],
            [1566, 'Depeche Mode']
        ]);
    });

    it('turns the profile art into the picture id the v1 mapper uses', () => {
        const [, depeche] = parseSimilarArtists(body);
        expect(depeche.picture).toBe('aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
        expect(mapArtist(depeche).artwork?.url).toBe('https://resources.tidal.com/images/aaaaaaaa/bbbb/cccc/dddd/eeeeeeeeeeee/{size}x{size}.jpg');
    });

    it('leaves the picture empty when the artist has no art', () => {
        expect(parseSimilarArtists(body)[0].picture).toBeNull();
    });

    it('is empty for an empty or unexpected answer', () => {
        expect(parseSimilarArtists({})).toEqual([]);
        expect(parseSimilarArtists({ data: [{ id: '1', type: 'artists' }] })).toEqual([]);
    });
});
