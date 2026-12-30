import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalApiError, TidalClient } from './client';
import { fetchAll, getJson, page } from './http';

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

const queryOf = (request: HttpRequest) => Object.fromEntries(new URL(request.url).searchParams);

describe('TidalClient request helpers', () => {
    it('v1 sends the api token, the country code and the default limit', async () => {
        const { http, client } = await clientWith(() => response(200, { ok: true }));
        await client.v1('things/1', { extra: 'x' });
        const [request] = http.requests;
        expect(request.url.startsWith('https://api.tidal.com/v1/things/1?')).toBe(true);
        expect(queryOf(request)).toEqual({ countryCode: 'DE', limit: '50', extra: 'x' });
        expect(request.headers?.['X-Tidal-Token']).toBeDefined();
        expect(request.cache).toEqual({ maxAgeSeconds: 300 });
    });

    it('v2 targets api.tidal.com/v2 with the api token and the country code', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await client.v2('home/feed/static', { deviceType: 'DESKTOP' });
        const [request] = http.requests;
        expect(request.url.startsWith('https://api.tidal.com/v2/home/feed/static?')).toBe(true);
        expect(queryOf(request)).toEqual({ countryCode: 'DE', deviceType: 'DESKTOP' });
        expect(request.headers?.['X-Tidal-Token']).toBeDefined();
    });

    it('openApi sends the session token without the api token and never caches by default', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await client.openApi('artists/1');
        const [request] = http.requests;
        expect(request.url).toBe('https://openapi.tidal.com/v2/artists/1');
        expect(request.headers?.['X-Tidal-Token']).toBeUndefined();
        expect(request.headers?.Accept).toBe('application/vnd.api+json');
        expect(request.cache).toEqual({ policy: 'noCache' });
    });

    it('lets the caller choose the cache and passes the abort signal', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        const controller = new AbortController();
        await client.v1('a', {}, { cache: { policy: 'noCache' }, signal: controller.signal });
        await client.openApi('b', {}, { cache: { maxAgeSeconds: 10 }, signal: controller.signal });
        expect(http.requests.map((request) => request.cache)).toEqual([{ policy: 'noCache' }, { maxAgeSeconds: 10 }]);
        expect(http.requests.every((request) => request.signal === controller.signal)).toBe(true);
    });

    it('maps an error answer to a TidalApiError with its subStatus', async () => {
        const { client } = await clientWith(() => response(404, { subStatus: 2001, userMessage: 'gone' }));
        const error = await client.v1('nope').catch((caught: unknown) => caught);
        expect(error).toBeInstanceOf(TidalApiError);
        expect(error).toMatchObject({ status: 404, subStatus: 2001, message: 'gone' });
    });

    it('write sends a form body for POST and the query for DELETE', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await client.write('POST', 'users/7/favorites/albums', { albumIds: '5' });
        await client.write('DELETE', 'users/7/favorites/albums/5', {});
        const [post, del] = http.requests;
        expect(post).toMatchObject({ method: 'POST', form: { countryCode: 'DE', albumIds: '5' } });
        expect(del.method).toBe('DELETE');
        expect(queryOf(del)).toEqual({ countryCode: 'DE' });
    });
});

describe('getJson', () => {
    it('reads the v1 api by default', async () => {
        const { http, client } = await clientWith(() => response(200, { id: 1 }));
        expect(await getJson<{ id: number }>(client, 'albums/1', { limit: 5 })).toEqual({ id: 1 });
        expect(http.requests[0].url.startsWith('https://api.tidal.com/v1/albums/1?')).toBe(true);
        expect(queryOf(http.requests[0]).limit).toBe('5');
    });

    it('picks the v2 and openapi hosts', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await getJson(client, 'home/feed/static', {}, { api: 'v2' });
        await getJson(client, 'artists/1', {}, { api: 'openApi' });
        expect(http.requests.map((request) => request.url.split('?')[0])).toEqual(['https://api.tidal.com/v2/home/feed/static', 'https://openapi.tidal.com/v2/artists/1']);
    });

    it('drops undefined params and forwards cache and signal', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        const controller = new AbortController();
        await getJson(client, 'x', { filter: undefined, order: 'DATE' }, { cache: { policy: 'noCache' }, signal: controller.signal });
        expect(queryOf(http.requests[0]).filter).toBeUndefined();
        expect(queryOf(http.requests[0]).order).toBe('DATE');
        expect(http.requests[0].cache).toEqual({ policy: 'noCache' });
        expect(http.requests[0].signal).toBe(controller.signal);
    });
});

describe('fetchAll', () => {
    const catalog = Array.from({ length: 7 }, (_, index) => ({ id: index }));
    const serve = (request: HttpRequest) => {
        const params = queryOf(request);
        const offset = Number(params.offset);
        return response(200, { items: catalog.slice(offset, offset + Number(params.limit)), totalNumberOfItems: catalog.length });
    };

    it('walks limit / offset until totalNumberOfItems', async () => {
        const { http, client } = await clientWith(serve);
        expect(await fetchAll<{ id: number }>(client, 'things', {}, { pageSize: 3 })).toEqual(catalog);
        expect(http.requests.map((request) => queryOf(request).offset)).toEqual(['0', '3', '6']);
        expect(http.requests.every((request) => queryOf(request).limit === '3')).toBe(true);
    });

    it('stops at max and trims to it', async () => {
        const { http, client } = await clientWith(serve);
        expect(await fetchAll(client, 'things', {}, { pageSize: 3, max: 4 })).toEqual(catalog.slice(0, 4));
        expect(http.requests).toHaveLength(2);
    });

    it('stops on an empty page even if the total is a lie', async () => {
        const { http, client } = await clientWith(() => response(200, { items: [], totalNumberOfItems: 99 }));
        expect(await fetchAll(client, 'things')).toEqual([]);
        expect(http.requests).toHaveLength(1);
    });

    it('keeps the caller params on every page', async () => {
        const { http, client } = await clientWith(serve);
        await fetchAll(client, 'things', { order: 'DATE' }, { pageSize: 5 });
        expect(http.requests.map((request) => queryOf(request).order)).toEqual(['DATE', 'DATE']);
    });
});

describe('page', () => {
    it('returns the raw pages/* json with the desktop device type', async () => {
        const body = { rows: [{ modules: [{ type: 'ALBUM_LIST' }] }] };
        const { http, client } = await clientWith(() => response(200, body));
        expect(await page(client, 'pages/explore')).toBe(body);
        const [request] = http.requests;
        expect(request.url.startsWith('https://api.tidal.com/v1/pages/explore?')).toBe(true);
        expect(queryOf(request)).toMatchObject({ deviceType: 'DESKTOP', countryCode: 'DE' });
    });

    it('adds the pages/ prefix when the caller leaves it out and accepts extra params', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await page(client, 'genre_page', { genre: 'rock' });
        expect(http.requests[0].url.startsWith('https://api.tidal.com/v1/pages/genre_page?')).toBe(true);
        expect(queryOf(http.requests[0]).genre).toBe('rock');
    });
});
