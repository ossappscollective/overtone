import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { albumCredits, parseCredits, trackCredits } from './credits';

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

const body = [
    { type: 'Producer', contributors: [{ name: 'Nigel Godrich', id: 3502 }] },
    { type: 'Composer', contributors: [{ name: 'Thom Yorke', id: 3520 }, { name: 'Jonny Greenwood' }] },
    { type: 'Assistant Engineer', contributors: [] }
];

describe('parseCredits', () => {
    it('keeps the role and each contributor, with the artist id when Tidal gives one', () => {
        expect(parseCredits(body)).toEqual([
            { role: 'Producer', contributors: [{ name: 'Nigel Godrich', artistId: '3502' }] },
            {
                role: 'Composer',
                contributors: [{ name: 'Thom Yorke', artistId: '3520' }, { name: 'Jonny Greenwood' }]
            }
        ]);
    });

    it('drops a role nobody is credited for and blank names', () => {
        expect(parseCredits([{ type: 'Mixer', contributors: [{ name: '  ' }] }])).toEqual([]);
    });

    it('is empty for an answer that is not a list', () => {
        expect(parseCredits(undefined)).toEqual([]);
        expect(parseCredits({ items: [] } as never)).toEqual([]);
    });
});

describe('credits endpoints', () => {
    it('reads tracks/{id}/credits', async () => {
        const { http, client } = await clientWith(() => response(200, body));
        expect(await trackCredits(client, '42')).toHaveLength(2);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/tracks/42/credits');
    });

    it('reads albums/{id}/credits', async () => {
        const { http, client } = await clientWith(() => response(200, body));
        expect(await albumCredits(client, '7')).toHaveLength(2);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/albums/7/credits');
    });
});
