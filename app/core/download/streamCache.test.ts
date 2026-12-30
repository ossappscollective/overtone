import { describe, expect, it } from 'vitest';
import type { ResolvedPlayback } from '../unify/playback';
import type { HttpPort, HttpRequest, StreamInfo } from '../source';
import { track } from '../testkit';
import type { Track } from '../model/types';
import { StreamPrefetcher, isPrefetchingEngine, warmHls } from './streamCache';

const song = (id: string): Track => track('tidal', id, 'Ana', { refs: [{ source: 'tidal', id }] });
const playback = (id: string, expiresAt?: number): ResolvedPlayback => ({ ref: { source: 'tidal', id }, stream: { url: `https://cdn/${id}.m3u8`, kind: 'hls', expiresAt }, skipped: [] });

function setup(options: { depthTtl?: number; maxEntries?: number } = {}) {
    let now = 1_000;
    const resolved: string[] = [];
    const warmed: string[] = [];
    let fail = new Set<string>();
    const prefetcher = new StreamPrefetcher(
        {
            resolve: async (item, resolveOptions) => {
                const id = item.refs[0].id;
                resolved.push(resolveOptions?.skipLocalCopy ? `${id}!` : id);
                if (fail.has(id)) {
                    throw new Error('offline');
                }
                return playback(id, id === 'short' ? now + 30_000 : undefined);
            },
            warm: async (stream: StreamInfo) => void warmed.push(stream.url),
            now: () => now
        },
        { ttlMs: 60_000, expiryMarginMs: 45_000, maxEntries: options.maxEntries ?? 8 }
    );
    return { prefetcher, resolved, warmed, advance: (ms: number) => (now += ms), failing: (ids: string[]) => (fail = new Set(ids)) };
}

describe('StreamPrefetcher', () => {
    const queue = ['now', 'next', 'two', 'three', 'four'].map(song);

    it('prepares the tracks of the window after the one the player preloads itself', async () => {
        const { prefetcher, resolved, warmed } = setup();
        await prefetcher.prefetch(queue, 0, 3);
        expect(resolved).toEqual(['two', 'three']);
        expect(warmed).toEqual(['https://cdn/two.m3u8', 'https://cdn/three.m3u8']);
    });

    it('does nothing for a depth of one or less, and stops at the end of the queue', async () => {
        const { prefetcher, resolved } = setup();
        await prefetcher.prefetch(queue, 0, 1);
        await prefetcher.prefetch(queue, 0, 0);
        expect(resolved).toEqual([]);
        await prefetcher.prefetch(queue, 3, 10);
        expect(resolved).toEqual([]);
        await prefetcher.prefetch(queue, 2, 10);
        expect(resolved).toEqual(['four']);
    });

    it('hands a prepared stream to the player once: asked again, it resolves a fresh one', async () => {
        const { prefetcher, resolved } = setup();
        await prefetcher.prefetch(queue, 0, 3);
        const first = await prefetcher.resolve(queue[2]);
        expect(first.stream.url).toBe('https://cdn/two.m3u8');
        expect(resolved).toEqual(['two', 'three']);
        await prefetcher.resolve(queue[2]);
        expect(resolved).toEqual(['two', 'three', 'two']);
    });

    it('resolves what was not prepared as the player would, and what is stale again', async () => {
        const { prefetcher, resolved, advance } = setup();
        await prefetcher.resolve(queue[1]);
        await prefetcher.resolve(queue[1], { skipLocalCopy: true });
        expect(resolved).toEqual(['next', 'next!']);
        await prefetcher.prefetch(queue, 0, 3);
        advance(60_001);
        await prefetcher.resolve(queue[2]);
        expect(resolved).toEqual(['next', 'next!', 'two', 'three', 'two']);
    });

    it('does not use a stream that is about to expire', async () => {
        const { prefetcher, resolved, warmed } = setup();
        await prefetcher.prefetch(['a', 'b', 'short'].map(song), 0, 3);
        await prefetcher.resolve(song('short'));
        expect(resolved).toEqual(['short', 'short']);
        expect(warmed).toEqual([]);
    });

    it('joins a preparation that is running when the player asks', async () => {
        const { prefetcher, resolved } = setup();
        const preparing = prefetcher.prefetch(queue, 0, 3);
        const answer = await prefetcher.resolve(queue[2]);
        await preparing;
        expect(answer.stream.url).toBe('https://cdn/two.m3u8');
        expect(resolved).toEqual(['two', 'three']);
    });

    it('does not prepare twice what it holds, and survives a failing track', async () => {
        const { prefetcher, resolved, warmed, failing } = setup();
        failing(['two']);
        await expect(prefetcher.prefetch(queue, 0, 3)).resolves.toBeUndefined();
        expect(warmed).toEqual(['https://cdn/three.m3u8']);
        failing([]);
        await prefetcher.prefetch(queue, 0, 3);
        expect(resolved).toEqual(['two', 'three', 'two']);
        expect(warmed).toHaveLength(2);
    });

    it('forgets the oldest entries past its limit', async () => {
        const { prefetcher, resolved } = setup({ maxEntries: 2 });
        await prefetcher.prefetch(['a', 'b', 'c', 'd', 'e'].map(song), 0, 5);
        await prefetcher.resolve(song('c'));
        await prefetcher.resolve(song('e'));
        expect(resolved).toEqual(['c', 'd', 'e', 'c']);
    });
});

describe('warmHls', () => {
    const MASTER = '#EXTM3U\n#EXT-X-STREAM-INF:BANDWIDTH=900000,CODECS="flac"\nhi/media.m3u8\n#EXT-X-STREAM-INF:BANDWIDTH=90000,CODECS="mp4a.40.2"\nlo/media.m3u8';
    const MEDIA = '#EXTM3U\n#EXT-X-MAP:URI="init.mp4"\n#EXTINF:4,\ns0.mp4\n#EXTINF:4,\ns1.mp4\n#EXTINF:4,\ns2.mp4\n#EXT-X-ENDLIST';

    function fakeHttp(bodies: Record<string, string>) {
        const requests: HttpRequest[] = [];
        const http: HttpPort = {
            request: async (request) => {
                requests.push(request);
                const body = bodies[request.url];
                return { status: body === undefined ? 404 : 200, headers: {}, text: async () => body ?? '', json: async () => ({}) as never };
            }
        };
        return { http, requests };
    }

    it('fetches the playlists, the init segment and the first segments, so the player finds them in the shared cache', async () => {
        const base = 'https://cdn.example/a/';
        const { http, requests } = fakeHttp({ [`${base}master.m3u8`]: MASTER, [`${base}hi/media.m3u8`]: MEDIA, [`${base}hi/init.mp4`]: 'I', [`${base}hi/s0.mp4`]: 'S0', [`${base}hi/s1.mp4`]: 'S1' });
        await warmHls({ http, url: `${base}master.m3u8`, headers: { 'X-Test': '1' }, segments: 2, cacheSeconds: 600 });
        expect(requests.map((request) => request.url)).toEqual([`${base}master.m3u8`, `${base}hi/media.m3u8`, `${base}hi/init.mp4`, `${base}hi/s0.mp4`, `${base}hi/s1.mp4`]);
        expect(requests.every((request) => request.cache?.maxAgeSeconds === 600 && request.headers?.['X-Test'] === '1')).toBe(true);
    });

    it('stops at the first answer that is not a success', async () => {
        const { http, requests } = fakeHttp({ 'https://cdn.example/m.m3u8': MASTER });
        await expect(warmHls({ http, url: 'https://cdn.example/m.m3u8', segments: 2, cacheSeconds: 600 })).rejects.toThrow('404');
        expect(requests).toHaveLength(2);
    });
});

describe('isPrefetchingEngine', () => {
    it('recognises an engine that can fill its own cache, and nothing else', () => {
        expect(isPrefetchingEngine({ prefetch: async () => undefined })).toBe(true);
        expect(isPrefetchingEngine({ preload: async () => undefined })).toBe(false);
    });
});
