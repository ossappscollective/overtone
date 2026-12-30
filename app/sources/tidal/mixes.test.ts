import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens } from './auth';
import { TidalClient } from './client';
import { MIX_REF_PREFIX, parseGenres, parseMixItems, parseMixes } from './mixes';
import { TidalSource } from './TidalSource';

function response(body: unknown): HttpResponse {
    return { status: 200, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

function image(name: string) {
    return { SMALL: { url: `https://images.tidal.com/${name}-320`, width: 320, height: 320 }, MEDIUM: { url: `https://images.tidal.com/${name}-640`, width: 640, height: 640 }, LARGE: { url: `https://images.tidal.com/${name}-1500` } };
}

// the shape of `pages/my_collection_my_mixes` (TidalSwift Fixtures/mixes.json), trimmed
const MIXES_PAGE = {
    rows: [
        {
            modules: [
                {
                    pagedList: {
                        items: [
                            { id: 'daily1', title: 'My Mix 1', subTitle: 'Chelsea Cutler, Noah Cyrus and more', description: 'Indie Folk', mixType: 'DAILY_MIX', images: image('daily1') },
                            { id: 'video1', title: 'My Video Mix 1', subTitle: 'clips', mixType: 'VIDEO_DAILY_MIX', images: image('video1') },
                            { id: 'disc', title: 'My Daily Discovery', subTitle: 'Songs by new and familiar artists inspired by your listening.', mixType: 'DISCOVERY_MIX', images: image('disc') },
                            { id: 'header', title: 'Header', subTitle: '', mixType: 'MIX_HEADER' },
                            { id: 'daily2', title: 'My Mix 2', subTitle: 'Dax and more', mixType: 'DAILY_MIX', images: { SMALL: { url: 'https://images.tidal.com/daily2-320' } } },
                            { id: 'arrivals', title: 'My New Arrivals', subTitle: 'Latest releases from artists you follow.', mixType: 'NEW_RELEASE_MIX', images: image('arrivals') },
                            { id: 'future', title: 'Something new', subTitle: '', mixType: 'FUTURE_MIX' }
                        ]
                    }
                }
            ]
        }
    ]
};

describe('parseMixes', () => {
    const mixes = parseMixes(MIXES_PAGE);

    it('puts discovery and new arrivals first, then the daily mixes in order, and drops video, header and unknown types', () => {
        expect(mixes.map((mix) => mix.title)).toEqual(['My Daily Discovery', 'My New Arrivals', 'My Mix 1', 'My Mix 2']);
    });

    it('keeps the mix id behind a prefix so the source can tell a mix from a playlist uuid', () => {
        expect(mixes[0].refs).toEqual([{ source: 'tidal', id: `${MIX_REF_PREFIX}disc` }]);
    });

    it('uses the medium image, then the largest that exists, as the cover', () => {
        expect(mixes[2].artwork?.url).toBe('https://images.tidal.com/daily1-640');
        expect(mixes[3].artwork?.url).toBe('https://images.tidal.com/daily2-320');
    });

    it('marks the cover as carrying the mix title: Tidal draws it into the image (live pages/my_collection_my_mixes)', () => {
        expect(mixes.map((mix) => mix.artwork?.titleInImage)).toEqual([true, true, true, true]);
    });

    it('keeps the artists line as subtitle and none for the long promo sentences', () => {
        expect(mixes[2].description).toBe('Chelsea Cutler, Noah Cyrus and more');
        expect(mixes[0].description).toBeUndefined();
        expect(mixes[1].description).toBeUndefined();
    });

    it('answers nothing for a page without rows', () => {
        expect(parseMixes({ rows: [] })).toEqual([]);
        expect(parseMixes({})).toEqual([]);
    });
});

describe('parseMixItems', () => {
    it('reads plain tracks and wrapped ones, and skips videos', () => {
        const track = { id: 1, title: 'A', duration: 10, artists: [{ id: 2, name: 'Artist' }] };
        const tracks = parseMixItems({ items: [track, { type: 'track', item: { ...track, id: 3, title: 'B' } }, { type: 'video', item: { ...track, id: 4 } }] });
        expect(tracks.map((item) => item.id)).toEqual([1, 3]);
    });
});

describe('parseGenres', () => {
    it('keeps the name and path of genres that have tracks', () => {
        expect(
            parseGenres([
                { name: 'Pop', path: 'Pop', hasTracks: true },
                { name: 'Podcast', path: 'Podcast', hasTracks: false },
                { name: 'Hip-Hop', path: 'Hip_Hop', hasTracks: true }
            ])
        ).toEqual([
            { name: 'Pop', path: 'Pop' },
            { name: 'Hip-Hop', path: 'Hip_Hop' }
        ]);
    });
});

describe('TidalSource home and mixes', () => {
    const tokens: TidalTokens = { accessToken: 'Bearer t', refreshToken: 'r', expiresAt: Date.now() + 3_600_000, userId: 7, countryCode: 'DE' };

    async function sourceWith(handler: (request: HttpRequest) => unknown) {
        const requests: HttpRequest[] = [];
        const http: HttpPort = {
            request: async (request) => {
                requests.push(request);
                return response(handler(request));
            }
        };
        const store = { saved: tokens as TidalTokens | undefined, load: async () => tokens, save: async () => undefined };
        const auth = new TidalAuth(http, store, (length) => new Uint8Array(length), 'key');
        await auth.restore();
        return { requests, source: new TidalSource(new TidalClient(http, auth)) };
    }

    it('home() is one shelf of the mixes page, device type desktop', async () => {
        const { requests, source } = await sourceWith(() => MIXES_PAGE);
        const shelves = await source.home();
        expect(requests[0].url).toContain('/pages/my_collection_my_mixes?');
        expect(requests[0].url).toContain('deviceType=DESKTOP');
        expect(requests[0].url).toContain('countryCode=DE');
        expect(shelves).toHaveLength(1);
        expect(shelves[0].items).toHaveLength(4);
    });

    it('home() is empty when the page has no mixes', async () => {
        const { source } = await sourceWith(() => ({ rows: [] }));
        expect(await source.home()).toEqual([]);
    });

    it('playlist() of a mix id loads /mixes/{id}/items instead of a playlist uuid', async () => {
        const { requests, source } = await sourceWith((request) => (request.url.includes('/mixes/') ? { items: [{ id: 1, title: 'A', duration: 10, artists: [{ id: 2, name: 'Artist' }] }] } : {}));
        const page = await source.playlist(`${MIX_REF_PREFIX}disc`);
        expect(requests[0].url).toContain('/mixes/disc/items?');
        expect(page.tracks).toHaveLength(1);
        expect(page.playlist.refs[0].id).toBe(`${MIX_REF_PREFIX}disc`);
    });

    it('genres() lists the genres of the catalog', async () => {
        const { requests, source } = await sourceWith(() => [{ name: 'Pop', path: 'Pop', hasTracks: true }]);
        expect(await source.genres()).toEqual([{ name: 'Pop', path: 'Pop' }]);
        expect(requests[0].url).toContain('/genres?');
    });
});
