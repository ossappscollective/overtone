import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { createTidalCollection, mixChangeRejected, parseCollectionMixes, parseFollowedPlaylists } from './collection';
import { MIX_REF_PREFIX } from './mixes';
import { mapPlaylist } from './mappers';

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

async function collectionWith(handler: (request: HttpRequest) => HttpResponse) {
    const http = new StubHttp(handler);
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    const client = new TidalClient(http, auth);
    return { http, collection: createTidalCollection({ client, http, auth }) };
}

const queryOf = (request: HttpRequest) => Object.fromEntries(new URL(request.url).searchParams);

const playlistJson = (uuid: string, extra: Record<string, unknown> = {}) => ({ uuid, title: `Playlist ${uuid}`, numberOfTracks: 12, creator: { id: 99, name: 'Someone' }, ...extra });
const mixItem = (id: string, extra: Record<string, unknown> = {}) => ({ trn: `trn:mix:${id}`, itemType: 'MIX', addedAt: '2026-05-01T10:00:00.000+0000', data: { id, title: `Mix ${id}`, subTitle: 'Artists', mixType: 'ARTIST_MIX', images: { MEDIUM: { url: `https://img/${id}.jpg`, width: 640, height: 640 } }, ...extra } });

describe('mapPlaylist dates', () => {
    it('keeps the created and updated dates, the duration and the public flag', () => {
        const playlist = mapPlaylist({ uuid: 'p', title: 'T', created: '2024-01-02T03:04:05.000+0000', lastUpdated: '2025-06-07T08:09:10.000+0000', duration: 3600, publicPlaylist: true });
        expect(playlist.createdAt).toBe(Date.parse('2024-01-02T03:04:05.000Z'));
        expect(playlist.updatedAt).toBe(Date.parse('2025-06-07T08:09:10.000Z'));
        expect(playlist.durationMs).toBe(3_600_000);
        expect(playlist.public).toBe(true);
    });

    it('leaves them out when Tidal does not send them', () => {
        const playlist = mapPlaylist({ uuid: 'p', title: 'T' });
        expect(playlist).not.toHaveProperty('createdAt');
        expect(playlist).not.toHaveProperty('updatedAt');
        expect(playlist).not.toHaveProperty('durationMs');
        expect(playlist).not.toHaveProperty('public');
    });
});

describe('mapPlaylist count', () => {
    it('counts the videos with the songs: the playlist page lists both', () => {
        expect(mapPlaylist({ uuid: 'p', title: 'T', numberOfTracks: 2, numberOfVideos: 1 }).trackCount).toBe(3);
    });

    it('keeps the song count when Tidal sends no video count, and none when it sends neither', () => {
        expect(mapPlaylist({ uuid: 'p', title: 'T', numberOfTracks: 2 }).trackCount).toBe(2);
        expect(mapPlaylist({ uuid: 'p', title: 'T' }).trackCount).toBeUndefined();
    });
});

describe('parseFollowedPlaylists', () => {
    it('reads the item of each favourite and the date it was followed', () => {
        const [first, second] = parseFollowedPlaylists([
            { created: '2026-03-01T00:00:00.000+0000', item: playlistJson('a') },
            { item: playlistJson('b') }
        ]);
        expect(first.playlist.refs).toEqual([{ source: 'tidal', id: 'a' }]);
        expect(first.followedAt).toBe(Date.parse('2026-03-01T00:00:00.000Z'));
        expect(second.followedAt).toBeUndefined();
    });

    it('skips an entry without a playlist', () => {
        expect(parseFollowedPlaylists([{ item: undefined } as never, { item: playlistJson('a') }])).toHaveLength(1);
    });
});

describe('parseCollectionMixes', () => {
    it('maps the data of each item to a mix ref with its cover and the date it was saved', () => {
        const [mix] = parseCollectionMixes({ items: [mixItem('m1')] });
        expect(mix.playlist).toMatchObject({ kind: 'playlist', title: 'Mix m1', description: 'Artists', refs: [{ source: 'tidal', id: `${MIX_REF_PREFIX}m1` }] });
        expect(mix.playlist.artwork).toEqual({ url: 'https://img/m1.jpg', titleInImage: true });
        expect(mix.savedAt).toBe(Date.parse('2026-05-01T10:00:00.000Z'));
    });

    it('takes the title from titleTextInfo when title is missing and drops an item without an id', () => {
        const items = [mixItem('m2', { title: undefined, titleTextInfo: { text: 'From info' } }), { itemType: 'MIX', data: {} }];
        const mixes = parseCollectionMixes({ items });
        expect(mixes.map((mix) => mix.playlist.title)).toEqual(['From info']);
    });

    it('is empty for an answer without items', () => {
        expect(parseCollectionMixes({})).toEqual([]);
    });
});

describe('mixChangeRejected', () => {
    it('is true when Tidal lists the id among the ones it did not add or remove', () => {
        expect(mixChangeRejected({ itemsNotAdded: ['m1'] }, false, ['m1'])).toBe(true);
        expect(mixChangeRejected({ itemsNotRemoved: ['m1'] }, true, ['m1'])).toBe(true);
    });

    it('is false for an empty or unknown body: the status alone says it worked', () => {
        expect(mixChangeRejected({}, false, ['m1'])).toBe(false);
        expect(mixChangeRejected(undefined, true, ['m1'])).toBe(false);
        expect(mixChangeRejected({ itemsNotAdded: ['other'] }, false, ['m1'])).toBe(false);
        expect(mixChangeRejected({ itemsNotAdded: ['m1'] }, true, ['m1'])).toBe(false);
    });
});

describe('createTidalCollection', () => {
    it('lists the followed playlists page after page from users/{id}/favorites/playlists, newest first, never cached', async () => {
        const all = Array.from({ length: 5 }, (_, index) => ({ item: playlistJson(`p${index}`) }));
        const { collection, http } = await collectionWith((request) => {
            const { limit, offset } = queryOf(request);
            return response(200, { items: all.slice(Number(offset), Number(offset) + Number(limit)), totalNumberOfItems: all.length });
        });
        const followed = await collection.followedPlaylists();
        expect(followed.map((entry) => entry.playlist.refs[0].id)).toEqual(['p0', 'p1', 'p2', 'p3', 'p4']);
        const [request] = http.requests;
        expect(request.url.startsWith('https://api.tidal.com/v1/users/7/favorites/playlists?')).toBe(true);
        expect(queryOf(request)).toMatchObject({ order: 'DATE', orderDirection: 'DESC', countryCode: 'DE' });
        expect(request.cache).toEqual({ policy: 'noCache' });
    });

    it('leaves out the playlists the user created: Tidal lists them among the favourites too', async () => {
        const { collection } = await collectionWith(() => response(200, { items: [{ item: playlistJson('mine', { creator: { id: 7, name: 'Me' } }) }, { item: playlistJson('theirs') }], totalNumberOfItems: 2 }));
        expect((await collection.followedPlaylists()).map((entry) => entry.playlist.refs[0].id)).toEqual(['theirs']);
    });

    it('follows with a form body of uuids and unfollows with a DELETE of the playlist', async () => {
        const { collection, http } = await collectionWith(() => response(200, {}));
        await collection.followPlaylist('abc');
        await collection.unfollowPlaylist('abc');
        const [follow, unfollow] = http.requests;
        expect(follow).toMatchObject({ method: 'POST', form: { uuids: 'abc', countryCode: 'DE' } });
        expect(follow.url).toBe('https://api.tidal.com/v1/users/7/favorites/playlists');
        expect(unfollow.method).toBe('DELETE');
        expect(unfollow.url.startsWith('https://api.tidal.com/v1/users/7/favorites/playlists/abc?')).toBe(true);
    });

    it('follows the cursor of my-collection/mixes until it ends', async () => {
        const { collection, http } = await collectionWith((request) => {
            const { cursor } = queryOf(request);
            return response(200, cursor ? { items: [mixItem('m2')] } : { items: [mixItem('m1')], cursor: 'next' });
        });
        const mixes = await collection.savedMixes();
        expect(mixes.map((mix) => mix.playlist.refs[0].id)).toEqual([`${MIX_REF_PREFIX}m1`, `${MIX_REF_PREFIX}m2`]);
        expect(http.requests[0].url.startsWith('https://api.tidal.com/v2/my-collection/mixes?')).toBe(true);
        expect(queryOf(http.requests[1]).cursor).toBe('next');
    });

    it('stops when a page brings nothing new, whatever the cursor says', async () => {
        const { collection, http } = await collectionWith(() => response(200, { items: [mixItem('m1')], cursor: 'same' }));
        expect(await collection.savedMixes()).toHaveLength(1);
        expect(http.requests).toHaveLength(2);
    });

    it('saves and removes mixes with a PUT carrying the api token and the id without its prefix', async () => {
        const { collection, http } = await collectionWith(() => response(200, { addedItems: ['m1'] }));
        await collection.saveMixes([`${MIX_REF_PREFIX}m1`, 'm2']);
        await collection.removeMixes([`${MIX_REF_PREFIX}m1`]);
        const [save, remove] = http.requests;
        expect(save.method).toBe('PUT');
        // the native http layer refuses a PUT without a body
        expect(save.body).toBeDefined();
        expect(save.url.startsWith('https://api.tidal.com/v2/favorites/mixes/add?')).toBe(true);
        expect(queryOf(save)).toMatchObject({ mixIds: 'm1,m2', onArtifactNotFound: 'FAIL', countryCode: 'DE' });
        expect(save.headers?.['X-Tidal-Token']).toBeDefined();
        expect(save.headers?.Authorization).toBe('Bearer old');
        expect(remove.url.startsWith('https://api.tidal.com/v2/favorites/mixes/remove?')).toBe(true);
        expect(save.cache).toEqual({ policy: 'noCache' });
    });

    it('rejects a mix change Tidal reports as not applied, and an error status', async () => {
        const rejecting = await collectionWith(() => response(200, { itemsNotAdded: ['m1'] }));
        await expect(rejecting.collection.saveMixes(['m1'])).rejects.toThrow();
        const failing = await collectionWith(() => response(500, { userMessage: 'down' }));
        await expect(failing.collection.removeMixes(['m1'])).rejects.toThrow('down');
    });
});
