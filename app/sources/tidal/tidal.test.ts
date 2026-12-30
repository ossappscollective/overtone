import { describe, expect, it } from 'vitest';
import { base64Url, hexOf, sha256, utf8Bytes } from '~/core/crypto';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { StreamError } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { mapPlaylist, mapTrack, tierOf } from './mappers';
import { TidalSource, tierLadder } from './TidalSource';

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

function memoryStore(initial?: TidalTokens): TokenStore & { saved?: TidalTokens } {
    const store: TokenStore & { saved?: TidalTokens } = {
        saved: initial,
        load: async () => store.saved,
        save: async (tokens) => {
            store.saved = tokens;
        }
    };
    return store;
}

const fixedRandom = (length: number) => Uint8Array.from({ length }, (_, index) => index);
const loggedIn: TidalTokens = { accessToken: 'Bearer old', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000, userId: 7, countryCode: 'DE' };

async function sourceWith(handler: (request: HttpRequest) => HttpResponse, tokens: TidalTokens = loggedIn) {
    const http = new StubHttp(handler);
    const auth = new TidalAuth(http, memoryStore(tokens), fixedRandom, 'unique-key');
    await auth.restore();
    return { http, auth, source: new TidalSource(new TidalClient(http, auth)) };
}

describe('crypto', () => {
    it('hashes the SHA-256 test vectors', () => {
        expect(hexOf(sha256(utf8Bytes('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
        expect(hexOf(sha256(new Uint8Array(0)))).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
        expect(hexOf(sha256(utf8Bytes('a'.repeat(1000))))).toBe('41edece42d63e8d9bf515a9ba6932e1c20cbc9f5a5d134645adb5db1b9737ea3');
    });

    it('derives the RFC 7636 challenge', () => {
        expect(base64Url(sha256(utf8Bytes('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk')))).toBe('E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM');
    });
});

describe('TidalAuth', () => {
    it('builds the desktop authorize url with a 43 character verifier', () => {
        const auth = new TidalAuth(new StubHttp(() => response(200, {})), memoryStore(), fixedRandom, 'unique-key');
        const { verifier, url } = auth.begin();
        expect(verifier).toHaveLength(43);
        expect(url).toContain('code_challenge_method=S256');
        expect(url).toContain('redirect_uri=tidal%3A%2F%2Flogin%2Fauth');
        expect(url).toContain('client_unique_key=unique-key');
    });

    it('exchanges the callback code and stores the tokens', async () => {
        const http = new StubHttp(() => response(200, { access_token: 'abc', refresh_token: 'ref', expires_in: 100, user: { userId: 1, countryCode: 'FR' } }));
        const store = memoryStore();
        const auth = new TidalAuth(http, store, fixedRandom, 'k', () => 1000);
        const tokens = await auth.complete('tidal://login/auth?code=XYZ', 'verifier');
        expect(tokens).toMatchObject({ accessToken: 'Bearer abc', refreshToken: 'ref', expiresAt: 101_000, countryCode: 'FR' });
        expect(store.saved).toEqual(tokens);
        expect(http.requests[0].form).toMatchObject({ grant_type: 'authorization_code', code: 'XYZ', code_verifier: 'verifier' });
    });

    it('reads user id and country from the profile endpoint when the exchange has none', async () => {
        const http = new StubHttp((request) =>
            request.url.endsWith('/oauth2/me') ? response(200, { userId: 42, countryCode: 'NL', username: 'someone' }) : response(200, { access_token: 'abc', refresh_token: 'ref', expires_in: 100 })
        );
        const store = memoryStore();
        const auth = new TidalAuth(http, store, fixedRandom, 'k', () => 1000);
        const tokens = await auth.complete('tidal://login/auth?code=XYZ', 'verifier');
        expect(tokens).toMatchObject({ userId: 42, countryCode: 'NL' });
        expect(store.saved).toMatchObject({ userId: 42, countryCode: 'NL', accessToken: 'Bearer abc' });
        expect(auth.session).toEqual({ userId: 42, countryCode: 'NL' });
        expect(http.requests[1]).toMatchObject({ url: 'https://login.tidal.com/oauth2/me', headers: { Authorization: 'Bearer abc', 'X-Tidal-Token': '_DSTon1kC8pABnTw' } });
        expect(http.requests[1].cache?.policy).toBe('noCache');
    });

    it('skips the profile endpoint when the exchange already carries the user', async () => {
        const http = new StubHttp(() => response(200, { access_token: 'abc', refresh_token: 'ref', user: { userId: 1, countryCode: 'FR' } }));
        await new TidalAuth(http, memoryStore(), fixedRandom, 'k').complete('tidal://login/auth?code=XYZ', 'verifier');
        expect(http.requests).toHaveLength(1);
    });

    it('drops the tokens when the profile endpoint refuses them', async () => {
        const http = new StubHttp((request) => (request.url.endsWith('/oauth2/me') ? response(401, {}) : response(200, { access_token: 'abc', refresh_token: 'ref' })));
        const store = memoryStore();
        const auth = new TidalAuth(http, store, fixedRandom, 'k');
        await expect(auth.complete('tidal://login/auth?code=XYZ', 'verifier')).rejects.toMatchObject({ code: 'exchange-failed' });
        expect(store.saved).toBeUndefined();
        expect(auth.isLoggedIn).toBe(false);
    });

    it('reports a denied login', async () => {
        const auth = new TidalAuth(new StubHttp(() => response(200, {})), memoryStore(), fixedRandom, 'k');
        await expect(auth.complete('tidal://login/auth?error=access_denied&error_description=No', 'v')).rejects.toMatchObject({ code: 'denied' });
    });

    it('shares one refresh between concurrent callers', async () => {
        const http = new StubHttp(() => response(200, { access_token: 'fresh', expires_in: 3600 }));
        const auth = new TidalAuth(http, memoryStore({ ...loggedIn, expiresAt: 0 }), fixedRandom, 'k', () => 10);
        await auth.restore();
        const headers = await Promise.all([auth.authorization(), auth.authorization()]);
        expect(headers).toEqual(['Bearer fresh', 'Bearer fresh']);
        expect(http.requests).toHaveLength(1);
    });
});

describe('mapping', () => {
    it('maps tiers, atmos and unavailable tracks', () => {
        expect(tierOf('LOSSLESS')).toBe('high');
        expect(tierOf('LOSSLESS', ['HIRES_LOSSLESS'])).toBe('max');
        const track = mapTrack({ id: 1, title: 'Time - Remastered 2011', duration: 413, artists: [{ id: 2, name: 'Pink Floyd' }], album: { id: 3, title: 'DSOTM', cover: 'aaaa-bbbb-cccc' }, allowStreaming: false });
        expect(track.title).toBe('Time');
        expect(track.version).toBe('Remastered 2011');
        expect(track.durationMs).toBe(413_000);
        expect(track.refs[0].available).toBe(false);
        expect(track.artwork?.url).toBe('https://resources.tidal.com/images/aaaa/bbbb/cccc/{size}x{size}.jpg');
    });
});

describe('TidalSource', () => {
    it('searches with the session country and the api token', async () => {
        const { http, source } = await sourceWith(() => response(200, { artists: { items: [{ id: 1, name: 'Daft Punk' }] }, albums: { items: [] }, playlists: { items: [] }, tracks: { items: [{ id: 5, title: 'Get Lucky', duration: 369, artists: [{ id: 1, name: 'Daft Punk' }] }] } }));
        const results = await source.search('daft');
        expect(results.tracks[0].title).toBe('Get Lucky');
        expect(results.artists[0].refs[0]).toEqual({ source: 'tidal', id: '1' });
        expect(http.requests[0].url).toContain('countryCode=DE');
        expect(http.requests[0].headers?.['X-Tidal-Token']).toBeDefined();
    });

    it('finds the tracks of an ISRC', async () => {
        const { http, source } = await sourceWith(() => response(200, { items: [{ id: 5, title: 'Get Lucky', duration: 369, isrc: 'USQX91300108', artists: [{ id: 1, name: 'Daft Punk' }] }] }));
        const found = await source.byIsrc('USQX91300108');
        expect(found.map((track) => track.refs[0].id)).toEqual(['5']);
        const url = new URL(http.requests[0].url);
        expect(url.pathname).toMatch(/\/tracks$/);
        expect(url.searchParams.get('isrc')).toBe('USQX91300108');
        expect(url.searchParams.get('countryCode')).toBe('DE');
    });

    it('refreshes once on an expired token and retries', async () => {
        let calls = 0;
        const { http, source } = await sourceWith((request) => {
            if (request.url.includes('oauth2/token')) {
                return response(200, { access_token: 'new', expires_in: 3600 });
            }
            calls++;
            return calls === 1 ? response(401, { subStatus: 11003 }) : response(200, { id: 9, name: 'X' });
        });
        await source.artist('9').catch(() => undefined);
        expect(http.requests.filter((request) => request.url.includes('oauth2/token'))).toHaveLength(1);
        expect(calls).toBeGreaterThanOrEqual(2);
    });

    it('does not refresh when the 401 means the asset is not ready', async () => {
        const { http, source } = await sourceWith(() => response(401, { subStatus: 4005 }));
        await expect(source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'high' })).rejects.toBeInstanceOf(StreamError);
        expect(http.requests.some((request) => request.url.includes('oauth2/token'))).toBe(false);
    });

    it('walks the tier ladder down when hi-res is refused', async () => {
        expect(tierLadder('max')).toEqual(['max', 'high', 'medium', 'low']);
        expect(tierLadder('medium')).toEqual(['medium', 'low']);
        const asked: string[] = [];
        const { source } = await sourceWith((request) => {
            const format = new URL(request.url).searchParams.get('formats') ?? '';
            asked.push(format);
            return format === 'FLAC' ? response(200, { data: { attributes: { uri: 'http://cdn/master.m3u8' } } }) : response(400, {});
        });
        const stream = await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'max' });
        expect(asked).toEqual(['FLAC_HIRES', 'FLAC']);
        expect(stream).toMatchObject({ url: 'https://cdn/master.m3u8', kind: 'hls', quality: { tier: 'high' } });
    });
});

describe('http cache and cancellation', () => {
    it('lets the https cache keep catalog pages but never a manifest or a stream url', async () => {
        const { http, source } = await sourceWith((request) => (request.url.includes('trackManifests') ? response(200, { data: { attributes: { uri: 'https://cdn/m.m3u8' } } }) : response(200, { id: 9, name: 'X', items: [] })));
        await source.artist('9');
        await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'high' });
        const catalog = http.requests.find((request) => request.url.includes('/artists/9?') || request.url.endsWith('/artists/9'));
        const manifest = http.requests.find((request) => request.url.includes('trackManifests'));
        expect(catalog?.cache?.maxAgeSeconds).toBe(300);
        expect(manifest?.cache).toEqual({ policy: 'noCache' });
    });

    it('passes the abort signal down to the request', async () => {
        const controller = new AbortController();
        const { http, source } = await sourceWith(() => response(200, { artists: { items: [] }, albums: { items: [] }, playlists: { items: [] }, tracks: { items: [] } }));
        await source.search('x', { signal: controller.signal });
        expect(http.requests[0].signal).toBe(controller.signal);
        expect(http.requests[0].cache?.maxAgeSeconds).toBe(60);
    });
});

describe('mapPlaylist artwork', () => {
    it('marks the cover of an editorial playlist as carrying its title (live /search: "Daft Punk Essentials"), not a user playlist', () => {
        const editorial = mapPlaylist({ uuid: 'e1', title: 'Daft Punk Essentials', squareImage: 'aa-bb', type: 'EDITORIAL' });
        const user = mapPlaylist({ uuid: 'u1', title: 'voyage', squareImage: 'cc-dd', type: 'USER' });
        expect(editorial.artwork?.titleInImage).toBe(true);
        expect(user.artwork?.titleInImage).toBeUndefined();
    });
});
