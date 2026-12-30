import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { addFavouriteVideo, artistVideos, favouriteVideos, mapVideo, parseVideoStreamUrl, removeFavouriteVideo, searchVideos, videoById, videoStreamUrl, type TidalVideoJson } from './videos';

const videoJson: TidalVideoJson = {
    id: 98765,
    title: 'Everything In Its Right Place',
    volumeNumber: 1,
    trackNumber: 1,
    releaseDate: '2000-10-02T00:00:00.000+0000',
    imagePath: null,
    imageId: '9f90d256-d419-426c-93dd-62744ed89f20',
    duration: 213,
    quality: 'MP4_1080P',
    streamReady: true,
    allowStreaming: true,
    explicit: false,
    popularity: 70,
    type: 'Music Video',
    artists: [
        { id: 1, name: 'Radiohead' },
        { id: 2, name: 'Guest' }
    ]
};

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
const pathOf = (request: HttpRequest) => request.url.split('?')[0];

describe('mapVideo', () => {
    it('maps a Tidal video to a Video', () => {
        expect(mapVideo(videoJson)).toEqual({
            kind: 'video',
            title: 'Everything In Its Right Place',
            artists: [
                { name: 'Radiohead', refs: [{ source: 'tidal', id: '1' }] },
                { name: 'Guest', refs: [{ source: 'tidal', id: '2' }] }
            ],
            durationMs: 213_000,
            explicit: false,
            releaseDate: '2000-10-02',
            available: true,
            refs: [{ source: 'tidal', id: '98765' }],
            artwork: { url: 'https://resources.tidal.com/images/9f90d256/d419/426c/93dd/62744ed89f20/640x360.jpg' }
        });
    });

    it('survives the nulls Tidal sends for unreleased or image-less videos', () => {
        const video = mapVideo({ ...videoJson, releaseDate: null, imageId: null, artists: undefined, artist: { id: 3, name: 'Solo' }, allowStreaming: false });
        expect(video.releaseDate).toBeUndefined();
        expect(video.artwork).toBeUndefined();
        expect(video.artists).toEqual([{ name: 'Solo', refs: [{ source: 'tidal', id: '3' }] }]);
        expect(video.available).toBe(false);
    });

    it('is not available when the stream is not ready', () => {
        expect(mapVideo({ ...videoJson, streamReady: false }).available).toBe(false);
    });
});

describe('parseVideoStreamUrl', () => {
    const manifest = (body: unknown) => btoa(JSON.stringify(body));

    it('reads the first url of the base64 manifest', () => {
        const info = { manifest: manifest({ mimeType: 'application/vnd.apple.mpegurl', urls: ['https://cdn.example/master.m3u8', 'https://cdn2.example/other.m3u8'] }) };
        expect(parseVideoStreamUrl(info)).toBe('https://cdn.example/master.m3u8');
    });

    it('is undefined when the manifest holds no url or is not a manifest', () => {
        expect(parseVideoStreamUrl({ manifest: manifest({ urls: [] }) })).toBeUndefined();
        expect(parseVideoStreamUrl({ manifest: 'not base64 json' })).toBeUndefined();
    });
});

describe('videos endpoints', () => {
    it('videoById reads videos/{id}', async () => {
        const { http, client } = await clientWith(() => response(200, videoJson));
        expect((await videoById(client, '98765')).title).toBe('Everything In Its Right Place');
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/videos/98765');
    });

    it('videoStreamUrl asks for the HIGH stream and never caches the signed url', async () => {
        const body = { manifest: btoa(JSON.stringify({ urls: ['https://cdn.example/master.m3u8'] })) };
        const { http, client } = await clientWith(() => response(200, body));
        expect(await videoStreamUrl(client, '98765')).toBe('https://cdn.example/master.m3u8');
        const [request] = http.requests;
        expect(pathOf(request)).toBe('https://api.tidal.com/v1/videos/98765/playbackinfo');
        expect(queryOf(request)).toMatchObject({ videoquality: 'HIGH', playbackmode: 'STREAM', assetpresentation: 'FULL' });
        expect(request.cache).toEqual({ policy: 'noCache' });
    });

    it('videoStreamUrl passes the chosen quality to playbackinfo', async () => {
        const body = { manifest: btoa(JSON.stringify({ urls: ['https://cdn.example/master.m3u8'] })) };
        const { http, client } = await clientWith(() => response(200, body));
        await videoStreamUrl(client, '98765', { quality: 'LOW' });
        await videoStreamUrl(client, '98765', { quality: 'MEDIUM' });
        expect(http.requests.map((request) => queryOf(request).videoquality)).toEqual(['LOW', 'MEDIUM']);
    });

    it('videoStreamUrl throws when Tidal gives no stream', async () => {
        const { client } = await clientWith(() => response(200, { manifest: btoa(JSON.stringify({ urls: [] })) }));
        await expect(videoStreamUrl(client, '1')).rejects.toThrow('no stream');
    });

    it('artistVideos reads artists/{id}/videos', async () => {
        const { http, client } = await clientWith(() => response(200, { items: [videoJson], totalNumberOfItems: 1 }));
        const videos = await artistVideos(client, '1');
        expect(videos.map((video) => video.title)).toEqual(['Everything In Its Right Place']);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/artists/1/videos');
    });

    it('searchVideos asks the search endpoint for videos only', async () => {
        const { http, client } = await clientWith(() => response(200, { videos: { items: [videoJson] } }));
        expect((await searchVideos(client, 'radiohead', 10)).length).toBe(1);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/search/');
        expect(queryOf(http.requests[0])).toMatchObject({ query: 'radiohead', types: 'VIDEOS', limit: '10' });
    });

    it('searchVideos is empty when the answer has no videos block', async () => {
        const { client } = await clientWith(() => response(200, {}));
        expect(await searchVideos(client, 'x')).toEqual([]);
    });

    it('favouriteVideos walks every page of the user favourites, newest first', async () => {
        const entries = Array.from({ length: 3 }, (_, index) => ({ created: '2024-01-01', item: { ...videoJson, id: index + 1 } }));
        const { http, client } = await clientWith((request) => {
            const offset = Number(queryOf(request).offset);
            return response(200, { items: entries.slice(offset, offset + 2), totalNumberOfItems: 3 });
        });
        const videos = await favouriteVideos(client, 7, { pageSize: 2 });
        expect(videos.map((video) => video.refs[0].id)).toEqual(['1', '2', '3']);
        expect(pathOf(http.requests[0])).toBe('https://api.tidal.com/v1/users/7/favorites/videos');
        expect(queryOf(http.requests[0])).toMatchObject({ order: 'DATE', orderDirection: 'DESC' });
        expect(http.requests[0].cache).toEqual({ policy: 'noCache' });
    });

    it('adds and removes a favourite video', async () => {
        const { http, client } = await clientWith(() => response(200, {}));
        await addFavouriteVideo(client, 7, '98765');
        await removeFavouriteVideo(client, 7, '98765');
        const [post, del] = http.requests;
        expect(post).toMatchObject({ method: 'POST', form: { countryCode: 'DE', videoIds: '98765' } });
        expect(pathOf(post)).toBe('https://api.tidal.com/v1/users/7/favorites/videos');
        expect(del.method).toBe('DELETE');
        expect(pathOf(del)).toBe('https://api.tidal.com/v1/users/7/favorites/videos/98765');
    });
});
