import { describe, expect, it } from 'vitest';
import { migrate } from '../db/migrations';
import { createNodeSqlitePort } from '../db/nodeSqlitePort';
import type { HttpPort, HttpRequest, HttpResponse } from '../source';
import { track } from '../testkit';
import { LyricsService, SqlLyricsCache } from './LyricsService';
import { lineIndexAt, parseLrc, parsePlain } from './lrc';
import { LrclibProvider, TidalLyricsProvider } from './providers';
import { type LyricsProvider, type ProviderOutcome, lyricsFooter } from './types';

describe('parseLrc', () => {
    it('reads timestamps with 1 to 3 fraction digits, several per line, sorted', () => {
        const lines = parseLrc('[00:12.5]second\r\n[00:01]first\n[00:30.123][00:20.05]chorus\n[01:02.000]last');
        expect(lines).toEqual([
            { timeMs: 1000, text: 'first' },
            { timeMs: 12_500, text: 'second' },
            { timeMs: 20_050, text: 'chorus' },
            { timeMs: 30_123, text: 'chorus' },
            { timeMs: 62_000, text: 'last' }
        ]);
    });

    it('applies the offset tag, drops metadata tags and word timings, keeps empty lines', () => {
        const lines = parseLrc('﻿[ar:Someone]\n[ti:Song]\n[offset: 500]\n[00:01.00]<00:01.00>Hel<00:01.40>lo\n[00:05.00]\n[00:00.20]early');
        expect(lines).toEqual([
            { timeMs: 700, text: 'early' },
            { timeMs: 1500, text: 'Hello' },
            { timeMs: 5500, text: '' }
        ]);
    });

    it('gives no line for text without timestamps or with an impossible one', () => {
        expect(parseLrc('just words\n[00:99.00]nope\n[xx:yy]nope')).toEqual([]);
    });
});

describe('parsePlain and lineIndexAt', () => {
    it('collapses blank runs and trims both ends', () => {
        expect(parsePlain('\n\nLine one\r\nLine two\n\n\n\nLine three  \n\n')).toEqual([{ text: 'Line one' }, { text: 'Line two' }, { text: '' }, { text: 'Line three' }]);
    });

    it('finds the line being sung', () => {
        const lines = parseLrc('[00:10.00]a\n[00:20.00]b\n[00:30.00]c');
        expect([lineIndexAt(lines, 0), lineIndexAt(lines, 10_000), lineIndexAt(lines, 25_000), lineIndexAt(lines, 99_000)]).toEqual([-1, 0, 1, 2]);
        expect(lineIndexAt([], 5)).toBe(-1);
    });
});

function stubHttp(answer: (request: HttpRequest) => { status: number; body?: unknown; headers?: Record<string, string> }) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = {
        request: async (request) => {
            requests.push(request);
            const { status, body, headers = {} } = answer(request);
            const response: HttpResponse = { status, headers, text: async () => JSON.stringify(body), json: async <T>() => body as T };
            return response;
        }
    };
    return { http, requests };
}

describe('TidalLyricsProvider', () => {
    const song = track('tidal', 'Song', 'Band', { refs: [{ source: 'tidal', id: '123' }] });
    const client = (answer: () => unknown) => ({
        countryCode: 'FR',
        openApi: async <T>(path: string, query?: Record<string, string | number | undefined>) => {
            expect(path).toBe('tracks/123');
            expect(query).toEqual({ countryCode: 'FR', include: 'lyrics' });
            return answer() as T;
        }
    });

    it('reads the lyrics resource of the included list, only when its status is OK', async () => {
        const found = await new TidalLyricsProvider(client(() => ({ included: [{ type: 'lyrics', attributes: { lrcText: '[00:01.00]hi', text: 'hi', technicalStatus: 'OK' } }] }))).fetch(song);
        expect(found).toEqual({ status: 'found', lrc: '[00:01.00]hi', plain: 'hi' });
        expect(await new TidalLyricsProvider(client(() => ({ included: [{ type: 'lyrics', attributes: { text: 'hi', technicalStatus: 'PENDING' } }] }))).fetch(song)).toEqual({ status: 'notFound' });
        expect(await new TidalLyricsProvider(client(() => ({ included: [] }))).fetch(song)).toEqual({ status: 'notFound' });
    });

    it('answers failed on a server error, notFound on a 404 and skips a track that is not on Tidal', async () => {
        expect(await new TidalLyricsProvider(client(() => Promise.reject(Object.assign(new Error('x'), { status: 500 })) as never)).fetch(song)).toEqual({ status: 'failed' });
        expect(await new TidalLyricsProvider({ countryCode: 'FR', openApi: async () => Promise.reject(Object.assign(new Error('x'), { status: 404 })) }).fetch(song)).toEqual({ status: 'notFound' });
        expect(await new TidalLyricsProvider(client(() => ({}))).fetch(track('youtube', 'Song', 'Band'))).toEqual({ status: 'notFound' });
    });
});

describe('LrclibProvider', () => {
    const song = track('youtube', 'Song', 'Band', { durationMs: 200_000, album: { title: 'LP', refs: [] } });
    const options = { gapMs: 0, sleep: async () => undefined };

    it('asks /api/get with the exact metadata first', async () => {
        const { http, requests } = stubHttp(() => ({ status: 200, body: { syncedLyrics: '[00:01.00]x', plainLyrics: 'x', instrumental: false } }));
        expect(await new LrclibProvider(http, options).fetch(song)).toEqual({ status: 'found', lrc: '[00:01.00]x', plain: 'x' });
        expect(requests).toHaveLength(1);
        const url = new URL(requests[0].url);
        expect(url.origin + url.pathname).toBe('https://lrclib.net/api/get');
        expect(Object.fromEntries(url.searchParams)).toEqual({ track_name: 'Song', artist_name: 'Band', album_name: 'LP', duration: '200' });
    });

    it('hands over the lines of a lyrics file, which carry word times', async () => {
        const lyricsfile = "lines:\n- text: x y\n  start_ms: 1000\n  words:\n  - text: 'x '\n    start_ms: 1000\n  - text: y\n    start_ms: 1500\n";
        const { http } = stubHttp(() => ({ status: 200, body: { syncedLyrics: '[00:01.00]x y', plainLyrics: 'x y', lyricsfile } }));
        expect(await new LrclibProvider(http, options).fetch(song)).toEqual({
            status: 'found',
            lrc: '[00:01.00]x y',
            plain: 'x y',
            wordLines: [{ text: 'x y', timeMs: 1000, words: [{ text: 'x ', timeMs: 1000 }, { text: 'y', timeMs: 1500 }] }]
        });
    });

    it('falls back to /api/search on a 404 and picks the closest duration, synced first', async () => {
        const { http, requests } = stubHttp((request) =>
            request.url.includes('/api/get')
                ? { status: 404 }
                : {
                      status: 200,
                      body: [
                          { duration: 200, plainLyrics: 'plain only' },
                          { duration: 260, syncedLyrics: '[00:01.00]far' },
                          { duration: 203, syncedLyrics: '[00:01.00]near' },
                          { duration: 200, instrumental: true }
                      ]
                  }
        );
        expect(await new LrclibProvider(http, options).fetch(song)).toEqual({ status: 'found', lrc: '[00:01.00]near', plain: undefined });
        expect(requests.map((request) => new URL(request.url).pathname)).toEqual(['/api/get', '/api/search']);
    });

    it('answers notFound for an instrumental, retries a 5xx once and a 429 after the stated wait, then gives up as failed', async () => {
        expect(await new LrclibProvider(stubHttp(() => ({ status: 200, body: { instrumental: true } })).http, options).fetch(song)).toEqual({ status: 'notFound' });

        const flaky = stubHttp((() => {
            let calls = 0;
            return () => (++calls === 1 ? { status: 503 } : { status: 200, body: { plainLyrics: 'ok' } });
        })());
        expect(await new LrclibProvider(flaky.http, options).fetch(song)).toEqual({ status: 'found', lrc: undefined, plain: 'ok' });
        expect(flaky.requests).toHaveLength(2);

        const waits: number[] = [];
        const limited = stubHttp(() => ({ status: 429, headers: { 'retry-after': '2' } }));
        expect(await new LrclibProvider(limited.http, { gapMs: 0, sleep: async (milliseconds) => void waits.push(milliseconds) }).fetch(song)).toEqual({ status: 'failed' });
        expect(waits).toEqual([2000]);
        expect(limited.requests).toHaveLength(2);
    });

    it('spaces two requests by the gap', async () => {
        let clock = 0;
        const waits: number[] = [];
        const { http } = stubHttp(() => ({ status: 200, body: { plainLyrics: 'ok' } }));
        const provider = new LrclibProvider(http, { gapMs: 350, now: () => clock, sleep: async (milliseconds) => void waits.push(milliseconds) });
        await provider.fetch(song);
        clock = 100;
        await provider.fetch(song);
        expect(waits).toEqual([250]);
    });
});

const provider = (name: string, outcome: ProviderOutcome | (() => ProviderOutcome)): LyricsProvider & { calls: number } => {
    const self = { name, calls: 0, fetch: async () => (self.calls++, typeof outcome === 'function' ? outcome() : outcome) };
    return self;
};

describe('LyricsService', () => {
    const song = track('tidal', 'Song', 'Band');

    it('keeps timed lyrics of the first provider that has them and does not ask the next', async () => {
        const first = provider('Tidal', { status: 'found', lrc: '[00:01.00]a', plain: 'a' });
        const second = provider('LRCLIB', { status: 'found', lrc: '[00:01.00]b' });
        const lyrics = await new LyricsService([first, second]).get(song);
        expect(lyrics).toMatchObject({ state: 'synced', provider: 'Tidal', lines: [{ timeMs: 1000, text: 'a' }] });
        expect(second.calls).toBe(0);
        expect(lyricsFooter(lyrics)).toBe('Synced lyrics · Tidal');
    });

    it('prefers timed lyrics of a later provider over plain ones of the first, else keeps the plain', async () => {
        const synced = await new LyricsService([provider('Tidal', { status: 'found', plain: 'plain' }), provider('LRCLIB', { status: 'found', lrc: '[00:02.00]timed' })]).get(song);
        expect(synced).toMatchObject({ state: 'synced', provider: 'LRCLIB' });
        const plain = await new LyricsService([provider('Tidal', { status: 'found', plain: 'one\ntwo' }), provider('LRCLIB', { status: 'notFound' })]).get(song);
        expect(plain).toMatchObject({ state: 'plain', provider: 'Tidal', lines: [{ text: 'one' }, { text: 'two' }] });
        expect(lyricsFooter(plain)).toBe('Not synced');
    });

    it('looks further for word times when asked, and keeps the line-timed lyrics if nobody has them', async () => {
        const words = [{ text: 'timed', timeMs: 2000, words: [{ text: 'timed', timeMs: 2000 }] }];
        const lineOnly = provider('Tidal', { status: 'found', lrc: '[00:01.00]a' });
        const wordy = provider('LRCLIB', { status: 'found', lrc: '[00:02.00]timed', wordLines: words });
        expect(await new LyricsService([lineOnly, wordy], undefined, { words: true }).get(song)).toMatchObject({ state: 'synced', provider: 'LRCLIB', lines: words });
        expect(await new LyricsService([lineOnly, provider('LRCLIB', { status: 'notFound' })], undefined, { words: true }).get(song)).toMatchObject({ state: 'synced', provider: 'Tidal', lines: [{ text: 'a', timeMs: 1000 }] });
        const ignored = provider('LRCLIB', { status: 'found', lrc: '[00:02.00]timed', wordLines: words });
        await new LyricsService([lineOnly, ignored]).get(song);
        expect(ignored.calls).toBe(0);
    });

    it('keeps lyrics found with word times apart from those found without, in the cache', async () => {
        const port = createNodeSqlitePort();
        await migrate(port);
        const cache = new SqlLyricsCache(port);
        const source = provider('Tidal', { status: 'found', lrc: '[00:01.00]hi' });
        await new LyricsService([source], cache).get(song);
        await new LyricsService([source], cache, { words: true }).get(song);
        expect(source.calls).toBe(2);
        await new LyricsService([source], cache, { words: true }).get(song);
        expect(source.calls).toBe(2);
    });

    it('says none, and failed only when nothing was found and a provider could not answer', async () => {
        expect(await new LyricsService([provider('Tidal', { status: 'notFound' })]).get(song)).toEqual({ state: 'none', lines: [] });
        expect(await new LyricsService([provider('Tidal', { status: 'failed' }), provider('LRCLIB', { status: 'notFound' })]).get(song)).toEqual({ state: 'none', lines: [], failed: true });
        expect(await new LyricsService([provider('Tidal', { status: 'failed' }), provider('LRCLIB', { status: 'found', plain: 'x' })]).get(song)).toMatchObject({ state: 'plain' });
    });

    it('caches found lyrics by song across sources, and does not cache a miss', async () => {
        const port = createNodeSqlitePort();
        await migrate(port);
        const cache = new SqlLyricsCache(port);
        const source = provider('Tidal', { status: 'found', lrc: '[00:01.00]hi' });
        await new LyricsService([source], cache).get(song);
        const again = await new LyricsService([source], cache).get(track('youtube', 'Song (Remastered)', 'Band'));
        expect(again).toMatchObject({ state: 'synced', provider: 'Tidal' });
        expect(source.calls).toBe(1);

        const miss = provider('Tidal', { status: 'notFound' });
        await new LyricsService([miss], cache).get(track('tidal', 'Unknown', 'Band'));
        await new LyricsService([miss], cache).get(track('tidal', 'Unknown', 'Band'));
        expect(miss.calls).toBe(2);
        expect(lyricsFooter({ state: 'none', lines: [] })).toBeUndefined();
    });
});
