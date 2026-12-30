import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '../source';
import { track } from '../testkit';
import { ListenBrainzClient, listenBrainzApiRoot } from './ListenBrainzClient';
import { listenOf } from './listen';

function reply(status: number, body: unknown, headers: Record<string, string> = {}): HttpResponse {
    return { status, headers, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

function stub(answer: (request: HttpRequest) => HttpResponse | Promise<HttpResponse>) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = {
        request: async (request) => {
            requests.push(request);
            return answer(request);
        }
    };
    return { http, requests };
}

const listens = [listenOf(track('tidal', 'One', 'Band'), 1_700_000_000_000), listenOf(track('tidal', 'Two', 'Band'), 1_700_000_300_000)];

describe('ListenBrainzClient', () => {
    it('validates a token and says whose it is', async () => {
        const { http, requests } = stub(() => reply(200, { code: 200, message: 'Token valid.', valid: true, user_name: 'martin' }));
        expect(await new ListenBrainzClient(http).validateToken('secret-token')).toEqual({ kind: 'valid', userName: 'martin' });
        expect(requests[0].url).toBe('https://api.listenbrainz.org/1/validate-token');
        expect(requests[0].headers?.Authorization).toBe('Token secret-token');
        expect(requests[0].cache?.policy).toBe('noCache');
    });

    it('reports a token ListenBrainz does not know', async () => {
        const { http } = stub(() => reply(200, { code: 200, message: 'Token invalid.', valid: false }));
        expect(await new ListenBrainzClient(http).validateToken('nope')).toEqual({ kind: 'invalid', message: 'Token invalid.' });
    });

    it('tells a network failure from an invalid token', async () => {
        const { http } = stub(() => {
            throw new Error('offline');
        });
        expect(await new ListenBrainzClient(http).validateToken('secret-token')).toEqual({ kind: 'unreachable', message: 'offline' });
    });

    it('submits a batch as an import and a lone listen as single', async () => {
        const { http, requests } = stub(() => reply(200, { status: 'ok' }));
        const client = new ListenBrainzClient(http);
        expect(await client.submit('tok', listens)).toEqual({ kind: 'ok' });
        expect(await client.submit('tok', listens.slice(0, 1))).toEqual({ kind: 'ok' });
        const [batch, single] = requests.map((request) => request.body as { listen_type: string; payload: unknown[] });
        expect(requests[0].url).toBe('https://api.listenbrainz.org/1/submit-listens');
        expect(requests[0].method).toBe('POST');
        expect(batch.listen_type).toBe('import');
        expect(batch.payload).toHaveLength(2);
        expect(single.listen_type).toBe('single');
    });

    it('sends playing now without a time', async () => {
        const { http, requests } = stub(() => reply(200, { status: 'ok' }));
        await new ListenBrainzClient(http).playingNow('tok', listens[0]);
        const body = requests[0].body as { listen_type: string; payload: { listened_at?: number }[] };
        expect(body.listen_type).toBe('playing_now');
        expect(body.payload[0].listened_at).toBeUndefined();
    });

    it('classifies the answers', async () => {
        const answers: [HttpResponse, unknown][] = [
            [reply(401, { code: 401, error: 'Invalid authorization token.' }), { kind: 'invalid-token' }],
            [reply(400, { code: 400, error: 'Invalid JSON' }), { kind: 'rejected', message: 'Invalid JSON' }],
            [reply(429, {}, { 'X-RateLimit-Reset-In': '7' }), { kind: 'retry', message: 'Rate limited', afterMs: 7000 }],
            [reply(503, { error: 'down' }), { kind: 'retry', message: 'down' }]
        ];
        for (const [response, expected] of answers) {
            const { http } = stub(() => response);
            expect(await new ListenBrainzClient(http).submit('tok', listens)).toEqual(expected);
        }
    });

    it('retries on a network error', async () => {
        const { http } = stub(() => {
            throw new Error('Unable to resolve host');
        });
        expect(await new ListenBrainzClient(http).submit('tok', listens)).toEqual({ kind: 'retry', message: 'Unable to resolve host' });
    });

    it('never puts the token in a message', async () => {
        const { http } = stub(() => {
            throw new Error('failed for Token secret-token');
        });
        const result = await new ListenBrainzClient(http).submit('secret-token', listens);
        expect(JSON.stringify(result)).not.toContain('secret-token');
    });
});

describe('listenBrainzApiRoot', () => {
    it('takes a bare server address and adds the API version', () => {
        expect(listenBrainzApiRoot('https://lb.example.com')).toBe('https://lb.example.com/1');
        expect(listenBrainzApiRoot('  http://192.168.1.5:8100/  ')).toBe('http://192.168.1.5:8100/1');
    });

    it('keeps an address that already names the version, and a sub path (compatible servers)', () => {
        expect(listenBrainzApiRoot('https://lb.example.com/1/')).toBe('https://lb.example.com/1');
        expect(listenBrainzApiRoot('http://host:42010/apis/listenbrainz')).toBe('http://host:42010/apis/listenbrainz/1');
    });

    it('refuses what is not an http address', () => {
        expect(listenBrainzApiRoot('')).toBeUndefined();
        expect(listenBrainzApiRoot('lb.example.com')).toBeUndefined();
        expect(listenBrainzApiRoot('ftp://lb.example.com')).toBeUndefined();
    });
});

describe('ListenBrainzClient with a custom server', () => {
    it('reads the base url at each call so a change in settings applies at once', async () => {
        const { http, requests } = stub(() => reply(200, { valid: true, user_name: 'martin' }));
        let root = 'https://one.example/1';
        const client = new ListenBrainzClient(http, () => root);
        await client.validateToken('tok');
        root = 'https://two.example/1';
        await client.validateToken('tok');
        expect(requests.map((request) => request.url)).toEqual(['https://one.example/1/validate-token', 'https://two.example/1/validate-token']);
    });
});
