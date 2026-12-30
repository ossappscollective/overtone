import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { MIX_REF_PREFIX } from './mixes';
import { artistMix, artistMixCard, similarTracks, trackMix, trackMixes } from './similarTracks';

function response(status: number, body: unknown): HttpResponse {
    return { status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

class StubHttp implements HttpPort {
    readonly requests: HttpRequest[] = [];

    constructor(private readonly handler: (request: HttpRequest) => HttpResponse) {}

    async request(request: HttpRequest): Promise<HttpResponse> {
        this.requests.push(request);
        return this.handler(request);
    }
}

const loggedIn: TidalTokens = { accessToken: 'Bearer old', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000, userId: 7, countryCode: 'DE' };
const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };

async function clientWith(handler: (request: HttpRequest) => HttpResponse) {
    const http = new StubHttp(handler);
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    return { http, client: new TidalClient(http, auth) };
}

const pathOf = (request: HttpRequest) => request.url.split('?')[0];

const trackJson = { id: 5, title: 'Reckoner', duration: 290, artists: [{ id: 1, name: 'Radiohead' }], album: { id: 9, title: 'In Rainbows', cover: null }, audioQuality: 'LOSSLESS' };

describe('trackMix / artistMix', () => {
    it('read the mix id of tracks/{id}/mix and artists/{id}/mix', async () => {
        const { http, client } = await clientWith(() => response(200, { id: '0123abc' }));
        expect(await trackMix(client, '5')).toBe('0123abc');
        expect(await artistMix(client, '1')).toBe('0123abc');
        expect(http.requests.map(pathOf)).toEqual(['https://api.tidal.com/v1/tracks/5/mix', 'https://api.tidal.com/v1/artists/1/mix']);
    });

    it('are undefined when Tidal has no mix (404)', async () => {
        const { client } = await clientWith(() => response(404, { status: 404, subStatus: 2001, userMessage: 'not found' }));
        expect(await trackMix(client, '5')).toBeUndefined();
        expect(await artistMix(client, '1')).toBeUndefined();
    });
});

describe('similarTracks', () => {
    it('is the radio of the track, mapped to tracks', async () => {
        const { http, client } = await clientWith(() => response(200, { items: [trackJson], totalNumberOfItems: 1 }));
        const tracks = await similarTracks(client, '5');
        expect(tracks.map((track) => track.title)).toEqual(['Reckoner']);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/tracks/5/radio');
    });
});

describe('trackMixes', () => {
    const route = (request: HttpRequest) => {
        const path = pathOf(request);
        if (path.endsWith('/tracks/5')) {
            return response(200, trackJson);
        }
        if (path.endsWith('/tracks/5/mix')) {
            return response(200, { id: 'trackmix' });
        }
        if (path.endsWith('/artists/1/mix')) {
            return response(200, { id: 'artistmix' });
        }
        return response(404, {});
    };

    it('builds the Track Radio and Artist Radio cards of a track, as mix playlists', async () => {
        const { client } = await clientWith(route);
        const cards = await trackMixes(client, '5');
        expect(cards.map((card) => [card.title, card.description, card.refs[0].id])).toEqual([
            ['Track mix', 'Reckoner', `${MIX_REF_PREFIX}trackmix`],
            ['Artist mix', 'Radiohead', `${MIX_REF_PREFIX}artistmix`]
        ]);
    });

    it('keeps the card whose mix exists when the other one is missing', async () => {
        const { client } = await clientWith((request) => (pathOf(request).endsWith('/artists/1/mix') ? response(404, {}) : route(request)));
        expect((await trackMixes(client, '5')).map((card) => card.title)).toEqual(['Track mix']);
    });
});

describe('artistMixCard', () => {
    it('is the mix of the artist as a playlist, or undefined without one', async () => {
        const { client } = await clientWith(() => response(200, { id: 'artistmix' }));
        expect(await artistMixCard(client, '1', 'Radiohead')).toMatchObject({ kind: 'playlist', title: 'Artist mix', description: 'Radiohead', refs: [{ source: 'tidal', id: `${MIX_REF_PREFIX}artistmix` }] });
        const missing = await clientWith(() => response(404, {}));
        expect(await artistMixCard(missing.client, '1', 'Radiohead')).toBeUndefined();
    });
});
