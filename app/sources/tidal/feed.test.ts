import { describe, expect, it } from 'vitest';
import type { Album } from '~/core/model/types';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { collapseReleases, loadFeed, newestFirst, parseFeedActivities } from './feed';

// Crafted from TidalSwiftLib `Codables/Feed.swift` (the shape of a live NEW_HISTORY_MIX could not be checked there either).
const albumJson = (id: number, title: string, releaseDate: string, artistName = 'Nova') => ({ id, title, cover: 'aaaa-bbbb', releaseDate, type: 'ALBUM', artists: [{ id: 7, name: artistName }] });

const feed = {
    activities: [
        { seen: true, followableActivity: { activityType: 'NEW_ALBUM_RELEASE', occurredAt: '2026-09-01T10:00:00Z', album: albumJson(1, 'Old One', '2026-09-01') } },
        { seen: false, followableActivity: { activityType: 'NEW_HISTORY_MIX', occurredAt: '2026-09-10T10:00:00Z', historyMix: { id: 'hm1', mixType: 'HISTORY_MONTHLY_MIX', title: 'Your August', subtitle: 'Songs you played', images: { MEDIUM: { url: 'https://x/mix.jpg' } } } } },
        { seen: false, followableActivity: { activityType: 'NEW_ALBUM_RELEASE', occurredAt: '2026-09-12T10:00:00Z', album: albumJson(2, 'New One', '2026-09-12') } },
        { seen: false, followableActivity: { activityType: 'SOMETHING_ELSE', occurredAt: '2026-09-13T10:00:00Z' } },
        { seen: false, followableActivity: { activityType: 'NEW_ALBUM_RELEASE', occurredAt: '2026-09-14T10:00:00Z' } },
        null
    ]
};

describe('parseFeedActivities', () => {
    it('keeps known activities with a payload, newest first', () => {
        const entries = parseFeedActivities(feed);
        expect(entries.map((entry) => entry.kind)).toEqual(['album', 'mix', 'album']);
        expect(entries.map((entry) => entry.at)).toEqual(['2026-09-12T10:00:00Z', '2026-09-10T10:00:00Z', '2026-09-01T10:00:00Z']);
        expect(entries[0]).toMatchObject({ album: { title: 'New One', refs: [{ source: 'tidal', id: '2' }] } });
        expect(entries[1]).toMatchObject({ mix: { title: 'Your August', description: 'Songs you played', refs: [{ source: 'tidal', id: 'mix:hm1' }] } });
    });

    it('is empty for anything else', () => {
        expect(parseFeedActivities(undefined)).toEqual([]);
        expect(parseFeedActivities({ activities: 'no' })).toEqual([]);
    });
});

describe('collapseReleases / newestFirst', () => {
    const albumOf = (title: string, releaseDate: string | undefined, artistName = 'Nova'): Album => ({ kind: 'album', title, artists: [{ name: artistName, refs: [] }], releaseDate, refs: [{ source: 'tidal', id: `${title}${releaseDate}` }] });

    it('keeps one release per title and lead artist, whatever the case', () => {
        const albums = [albumOf('Single', '2026-01-01'), albumOf('SINGLE', '2026-01-01'), albumOf('Single', '2026-01-01', 'Other')];
        expect(collapseReleases(albums).map((album) => album.artists[0].name)).toEqual(['Nova', 'Other']);
    });

    it('sorts newest first and puts undated albums last', () => {
        expect(newestFirst([albumOf('a', '2020-01-01'), albumOf('b', undefined), albumOf('c', '2024-05-05')]).map((album) => album.title)).toEqual(['c', 'a', 'b']);
    });
});

function response(status: number, body: unknown): HttpResponse {
    return { status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

const loggedIn: TidalTokens = { accessToken: 'Bearer old', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000, userId: 7, countryCode: 'DE' };
const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };

async function clientWith(handler: (request: HttpRequest) => HttpResponse) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = {
        request: async (request) => {
            requests.push(request);
            return handler(request);
        }
    };
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    return { requests, client: new TidalClient(http, auth) };
}

const pathOf = (request: HttpRequest) => new URL(request.url).pathname;

describe('loadFeed', () => {
    it('asks v2 feed/activities with the user id, no limit', async () => {
        const { client, requests } = await clientWith(() => response(200, feed));
        const result = await loadFeed(client, 7);
        expect(result.fallback).toBe(false);
        expect(result.entries).toHaveLength(3);
        expect(new URL(requests[0].url).origin + pathOf(requests[0])).toBe('https://api.tidal.com/v2/feed/activities');
        const query = Object.fromEntries(new URL(requests[0].url).searchParams);
        expect(query).toMatchObject({ userId: '7', locale: 'en_US' });
        expect(query.limit).toBeUndefined();
    });

    it('falls back to the latest releases of the followed artists when the feed is empty', async () => {
        const { client, requests } = await clientWith((request) => {
            const path = pathOf(request);
            if (path === '/v2/feed/activities') {
                return response(200, { activities: [] });
            }
            if (path.endsWith('/favorites/artists')) {
                return response(200, { items: [{ created: 'x', item: { id: 11, name: 'Nova' } }, { created: 'y', item: { id: 12, name: 'Ember' } }], totalNumberOfItems: 2 });
            }
            if (path === '/v1/artists/11/albums') {
                const single = new URL(request.url).searchParams.get('filter') === 'EPSANDSINGLES';
                return response(200, { items: single ? [albumJson(3, 'Quick Single', '2026-08-01')] : [albumJson(1, 'Big Album', '2025-01-01'), albumJson(3, 'Quick Single', '2026-08-01')], totalNumberOfItems: 2 });
            }
            return response(200, { items: [albumJson(5, 'Ember Album', '2026-09-09', 'Ember')], totalNumberOfItems: 1 });
        });
        const result = await loadFeed(client, 7);
        expect(result.fallback).toBe(true);
        expect(result.entries.map((entry) => (entry.kind === 'album' ? entry.album.title : ''))).toEqual(['Ember Album', 'Quick Single', 'Big Album']);
        expect(requests.some((request) => pathOf(request) === '/v1/artists/12/albums')).toBe(true);
    });
});
