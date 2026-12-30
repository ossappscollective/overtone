import { describe, expect, it } from 'vitest';
import type { Playlist, Track } from '~/core/model/types';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { TidalSource } from './TidalSource';

function response(status: number, body: unknown, headers: Record<string, string> = {}): HttpResponse {
    return { status, headers, text: async () => JSON.stringify(body), json: async <T>() => body as T };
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

async function sourceWith(handler: (request: HttpRequest) => HttpResponse) {
    const http = new StubHttp(handler);
    const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    const source = new TidalSource(new TidalClient(http, auth));
    return { http, source, account: source.account };
}

const tidalTrack = (id: number): Track => ({ kind: 'track', title: `Song ${id}`, artists: [], durationMs: 1000, refs: [{ source: 'tidal', id: String(id) }] });

describe('Tidal favourites', () => {
    it('adds a favourite with a form body keyed by the kind', async () => {
        const { http, account } = await sourceWith(() => response(200, {}));
        await account.setFavourite({ kind: 'artist', name: 'Night Ferry', refs: [{ source: 'tidal', id: '12' }] }, true);
        const [request] = http.requests;
        expect(request).toMatchObject({ method: 'POST', url: expect.stringContaining('/users/7/favorites/artists') });
        expect(request.form).toEqual({ countryCode: 'DE', artistIds: '12' });
        expect(request.headers?.Authorization).toBe('Bearer old');
    });

    it('removes a favourite with a DELETE on the item', async () => {
        const { http, account } = await sourceWith(() => response(200, {}));
        await account.setFavourite(tidalTrack(5), false);
        expect(http.requests[0]).toMatchObject({ method: 'DELETE' });
        expect(http.requests[0].url).toContain('/users/7/favorites/tracks/5?countryCode=DE');
    });

    it('ignores an entity that has no Tidal ref', async () => {
        const { http, account } = await sourceWith(() => response(200, {}));
        await account.setFavourite({ ...tidalTrack(1), refs: [{ source: 'youtube', id: 'abc' }] }, true);
        expect(http.requests).toHaveLength(0);
    });

    it('lists the favourites of a kind newest first and unwraps the items', async () => {
        const { http, account } = await sourceWith(() =>
            response(200, { totalNumberOfItems: 2, items: [{ created: '2026-01-02', item: { id: 1, title: 'A', duration: 10, artists: [] } }, { created: '2026-01-01', item: { id: 2, title: 'B', duration: 20, artists: [] } }] })
        );
        const tracks = await account.favourites('track');
        expect(tracks.map((track) => (track.kind === 'track' ? track.title : ''))).toEqual(['A', 'B']);
        expect(http.requests).toHaveLength(1);
        const query = new URL(http.requests[0].url).searchParams;
        expect(query.get('order')).toBe('DATE');
        expect(query.get('orderDirection')).toBe('DESC');
    });

    it('reads the next page while the total is not reached', async () => {
        const { http, account } = await sourceWith((request) => {
            const offset = Number(new URL(request.url).searchParams.get('offset'));
            return response(200, { totalNumberOfItems: 1500, items: offset === 0 ? Array.from({ length: 1000 }, (_, id) => ({ item: { id, name: 'a' } })) : Array.from({ length: 500 }, (_, id) => ({ item: { id: 1000 + id, name: 'a' } })) });
        });
        expect(await account.favourites('artist')).toHaveLength(1500);
        expect(http.requests.map((request) => new URL(request.url).searchParams.get('offset'))).toEqual(['0', '1000']);
    });
});

describe('Tidal playlists', () => {
    const playlistJson = { uuid: 'abc-1', title: 'Night drive', numberOfTracks: 3, creator: { id: 7, name: 'farfromrefuge' } };

    it('lists the own and favourited playlists once each', async () => {
        const { http, account } = await sourceWith(() =>
            response(200, {
                totalNumberOfItems: 3,
                items: [
                    { type: 'USER_CREATED', playlist: playlistJson },
                    { type: 'USER_FAVORITE', playlist: { ...playlistJson, uuid: 'xyz', title: 'Mix' } },
                    { type: 'USER_FAVORITE', playlist: playlistJson }
                ]
            })
        );
        const playlists: Playlist[] = await account.playlists();
        expect(playlists.map((playlist) => playlist.title)).toEqual(['Night drive', 'Mix']);
        expect(playlists[0]).toMatchObject({ kind: 'playlist', owner: 'farfromrefuge', ownerId: '7', trackCount: 3, refs: [{ source: 'tidal', id: 'abc-1' }] });
        expect(http.requests[0].url).toContain('/users/7/playlistsAndFavoritePlaylists');
    });

    it('tells the playlists the user created from the favourited ones', async () => {
        const { source } = await sourceWith(() =>
            response(200, {
                totalNumberOfItems: 2,
                items: [
                    { type: 'USER_CREATED', playlist: playlistJson },
                    { type: 'USER_FAVORITE', playlist: { ...playlistJson, uuid: 'xyz', title: 'Someone else', creator: { id: 99, name: 'other' } } }
                ]
            })
        );
        expect((await source.ownedPlaylists()).map((playlist) => playlist.title)).toEqual(['Night drive']);
    });

    it('creates a playlist with a title and a description', async () => {
        const { http, account } = await sourceWith(() => response(200, playlistJson));
        const created = await account.createPlaylist('Night drive', 'late');
        expect(http.requests[0]).toMatchObject({ method: 'POST', form: { title: 'Night drive', description: 'late', countryCode: 'DE' } });
        expect(http.requests[0].url).toContain('/users/7/playlists');
        expect(created.refs[0].id).toBe('abc-1');
    });

    it('adds tracks with the etag of the playlist and refuses duplicates by default', async () => {
        const { http, account } = await sourceWith((request) => (request.method === 'POST' ? response(200, {}) : response(200, playlistJson, { ETag: '"1778"' })));
        await account.addToPlaylist('abc-1', [tidalTrack(11), tidalTrack(12)]);
        const [read, write] = http.requests;
        expect(read.url).toContain('/playlists/abc-1');
        expect(read.cache).toEqual({ policy: 'noCache' });
        expect(write).toMatchObject({ method: 'POST', form: { trackIds: '11,12', onDupes: 'FAIL', countryCode: 'DE' } });
        expect(write.headers?.['If-None-Match']).toBe('"1778"');
        expect(write.url).toContain('/playlists/abc-1/items');
    });

    it('allows duplicates when asked and skips tracks of another source', async () => {
        const { http, account } = await sourceWith((request) => (request.method === 'POST' ? response(200, {}) : response(200, playlistJson, { etag: '"3"' })));
        await account.addToPlaylist('abc-1', [tidalTrack(11), { ...tidalTrack(1), refs: [{ source: 'youtube', id: 'x' }] }], true);
        expect(http.requests[1].form).toMatchObject({ trackIds: '11', onDupes: 'ADD' });
    });

    it("asks Tidal to skip a song the playlist holds with 'skip'", async () => {
        const { http, account } = await sourceWith((request) => (request.method === 'POST' ? response(200, {}) : response(200, playlistJson, { etag: '"3"' })));
        await account.addToPlaylist('abc-1', [tidalTrack(11)], 'skip');
        expect(http.requests[1].form).toMatchObject({ trackIds: '11', onDupes: 'SKIP' });
    });

    it('removes by index and moves with toIndex, both with the etag', async () => {
        const { http, account } = await sourceWith((request) => (!request.method ? response(200, playlistJson, { ETag: '"9"' }) : response(200, {})));
        await account.removeFromPlaylist('abc-1', 3);
        await account.moveInPlaylist('abc-1', 2, 5);
        const writes = http.requests.filter((request) => request.method !== undefined);
        expect(writes[0]).toMatchObject({ method: 'DELETE' });
        expect(writes[0].url).toContain('/playlists/abc-1/items/3?');
        expect(writes[0].url).toContain('order=INDEX');
        expect(writes[0].headers?.['If-None-Match']).toBe('"9"');
        expect(writes[1]).toMatchObject({ method: 'POST', form: { toIndex: '5', countryCode: 'DE' } });
        expect(writes[1].url).toContain('/playlists/abc-1/items/2');
    });

    it('renames and deletes a playlist', async () => {
        const { http, account } = await sourceWith((request) => (!request.method ? response(200, playlistJson, { ETag: '"4"' }) : response(200, {})));
        await account.renamePlaylist('abc-1', 'Renamed', 'd');
        await account.deletePlaylist('abc-1');
        const writes = http.requests.filter((request) => request.method !== undefined);
        expect(writes[0]).toMatchObject({ method: 'POST', form: { title: 'Renamed', description: 'd' } });
        expect(writes[1].method).toBe('DELETE');
        expect(writes[1].headers?.['If-None-Match']).toBe('"4"');
    });

    it('writes to one playlist one after the other so the second add carries the etag the first one produced', async () => {
        let revision = 1;
        const { http, account } = await sourceWith((request) => {
            if (!request.method) {
                return response(200, playlistJson, { ETag: `"${revision}"` });
            }
            if (request.headers?.['If-None-Match'] !== `"${revision}"`) {
                return response(412, { userMessage: 'Precondition failed' });
            }
            revision++;
            return response(200, {});
        });
        await Promise.all([account.addToPlaylist('abc-1', [tidalTrack(11)]), account.addToPlaylist('abc-1', [tidalTrack(12)])]);
        const writes = http.requests.filter((request) => request.method === 'POST');
        expect(writes.map((request) => request.headers?.['If-None-Match'])).toEqual(['"1"', '"2"']);
    });

    it('keeps writing to a playlist after a write failed', async () => {
        let failNext = true;
        const { account } = await sourceWith((request) => {
            if (!request.method) {
                return response(200, playlistJson, { ETag: '"1"' });
            }
            if (failNext) {
                failNext = false;
                return response(500, { userMessage: 'boom' });
            }
            return response(200, {});
        });
        const first = account.addToPlaylist('abc-1', [tidalTrack(11)]);
        const second = account.addToPlaylist('abc-1', [tidalTrack(12)]);
        await expect(first).rejects.toMatchObject({ status: 500 });
        await expect(second).resolves.toBeUndefined();
    });

    it('reads a playlist fresh and page by page, so what was just written shows and a long one is not cut at 200', async () => {
        const items = (from: number, count: number) => Array.from({ length: count }, (_, index) => ({ id: from + index, title: `Song ${from + index}`, duration: 100, artists: [{ id: 1, name: 'Night Ferry' }], album: { id: 2, title: 'Album' } }));
        const { http, source } = await sourceWith((request) => {
            const url = new URL(request.url);
            if (url.pathname.endsWith('/tracks')) {
                const offset = Number(url.searchParams.get('offset') ?? 0);
                return response(200, { totalNumberOfItems: 250, items: items(offset, offset ? 50 : 200) });
            }
            return response(200, playlistJson);
        });
        const page = await source.playlist('abc-1');
        expect(page.tracks).toHaveLength(250);
        expect(page.tracks[249].refs[0].id).toBe('249');
        expect(http.requests.every((request) => request.cache?.policy === 'noCache')).toBe(true);
    });

    it('fails with the message of Tidal when a write is refused', async () => {
        const { account } = await sourceWith((request) => (request.method === 'POST' ? response(412, { userMessage: 'Playlist changed' }) : response(200, playlistJson, { ETag: '"1"' })));
        await expect(account.addToPlaylist('abc-1', [tidalTrack(1)])).rejects.toMatchObject({ status: 412, message: 'Playlist changed' });
    });
});

describe('Tidal artist page', () => {
    it('asks for the compilations the artist appears on and returns them apart from the discography', async () => {
        const { http, source } = await pageSource((request) => {
            const url = new URL(request.url);
            if (url.pathname.endsWith('/albums')) {
                const filter = url.searchParams.get('filter');
                const id = filter === 'COMPILATIONS' ? 30 : filter === 'EPSANDSINGLES' ? 20 : 10;
                return response(200, { items: [{ id, title: `Album ${id}`, artists: [{ id: 1, name: 'Night Ferry' }] }] });
            }
            if (url.pathname.endsWith('/bio')) {
                return response(200, { text: 'Four-piece[wimpLink artistId="2"]<br/>from Lisbon[/wimpLink]' });
            }
            return response(200, url.pathname.endsWith('/toptracks') || url.pathname.endsWith('/similar') ? { items: [] } : { id: 1, name: 'Night Ferry' });
        });
        const page = await source.artist('1');
        expect(page.albums.map((album) => album.title)).toEqual(['Album 10', 'Album 20']);
        expect(page.appearsOn?.map((album) => album.title)).toEqual(['Album 30']);
        expect(page.bio).toBe('Four-piece\n\nfrom Lisbon');
        expect(http.requests.filter((request) => request.url.includes('filter=COMPILATIONS'))).toHaveLength(1);
    });
});

async function pageSource(handler: (request: HttpRequest) => HttpResponse) {
    const http = new StubHttp(handler);
    const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    return { http, source: new TidalSource(new TidalClient(http, auth)) };
}
