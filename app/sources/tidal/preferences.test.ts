import { describe, expect, it } from 'vitest';
import type { AudioTier } from '~/core/model/types';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { TidalClient } from './client';
import { mapTrack } from './mappers';
import { TidalSource, type TidalPolicy } from './TidalSource';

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

async function sourceWith(handler: (request: HttpRequest) => HttpResponse, policy: TidalPolicy = {}) {
    const http = new StubHttp(handler);
    const store: TokenStore = { load: async () => loggedIn, save: async () => undefined };
    const auth = new TidalAuth(http, store, (length) => Uint8Array.from({ length }, (_, index) => index), 'unique-key');
    await auth.restore();
    const client = new TidalClient(http, auth);
    return { http, client, source: new TidalSource(client, policy) };
}

const manifest = (uri = 'http://cdn/master.m3u8', extra: Record<string, unknown> = {}) => response(200, { data: { attributes: { uri, ...extra } } });
const formatsOf = (http: StubHttp) => http.requests.filter((request) => request.url.includes('trackManifests')).map((request) => new URL(request.url).searchParams.get('formats'));
const atmosRef = { source: 'tidal' as const, id: '1', quality: { tier: 'high' as AudioTier, atmos: true } };

describe('Dolby Atmos', () => {
    it('asks for the Atmos version first when it is wanted and the track has one', async () => {
        const { http, source } = await sourceWith(() => manifest(), { preferAtmos: () => true });
        const stream = await source.resolveStream(atmosRef, { maxTier: 'high' });
        expect(formatsOf(http)).toEqual(['EAC3_JOC']);
        expect(stream.quality?.tier).toBe('atmos');
    });

    it('falls back to the stereo ladder when Tidal refuses the Atmos version', async () => {
        const { http, source } = await sourceWith((request) => (request.url.includes('EAC3_JOC') ? response(404, {}) : manifest()), { preferAtmos: () => true });
        const stream = await source.resolveStream(atmosRef, { maxTier: 'high' });
        expect(formatsOf(http)).toEqual(['EAC3_JOC', 'FLAC']);
        expect(stream.quality?.tier).toBe('high');
    });

    it('stays stereo when it is not wanted, the track has none, or the quality is below High', async () => {
        const off = await sourceWith(() => manifest(), { preferAtmos: () => false });
        await off.source.resolveStream(atmosRef, { maxTier: 'high' });
        expect(formatsOf(off.http)).toEqual(['FLAC']);

        const plain = await sourceWith(() => manifest(), { preferAtmos: () => true });
        await plain.source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'high' });
        expect(formatsOf(plain.http)).toEqual(['FLAC']);

        const low = await sourceWith(() => manifest(), { preferAtmos: () => true });
        await low.source.resolveStream(atmosRef, { maxTier: 'medium' });
        expect(formatsOf(low.http)).toEqual(['AACLC']);
    });

    it('asks the policy for the download case when the stream is for a file', async () => {
        const asked: boolean[] = [];
        const { http, source } = await sourceWith(() => manifest(), { preferAtmos: (forDownload) => (asked.push(forDownload), forDownload) });
        await source.resolveStream(atmosRef, { maxTier: 'max', forDownload: true });
        expect(asked).toEqual([true]);
        expect(formatsOf(http)).toEqual(['EAC3_JOC']);
    });
});

describe('subscription cap', () => {
    it('lowers the ceiling to what the subscription allows', async () => {
        const { http, source } = await sourceWith(() => manifest(), { tierCap: () => 'high' });
        await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'max' });
        expect(formatsOf(http)).toEqual(['FLAC']);
    });

    it('leaves the ceiling alone without a cap', async () => {
        const { http, source } = await sourceWith(() => manifest(), { tierCap: () => undefined });
        await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'max' });
        expect(formatsOf(http)).toEqual(['FLAC_HIRES']);
    });
});

describe('replay gain', () => {
    it('takes the gain of the track and of the album from the manifest', async () => {
        const { source } = await sourceWith(() => manifest('http://cdn/a.m3u8', { trackAudioNormalizationData: { replayGain: -7.25, peakAmplitude: 0.9 }, albumAudioNormalizationData: { replayGain: -6.5, peakAmplitude: 1 } }));
        const stream = await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'high' });
        expect(stream.gain).toBe(-7.25);
        expect(stream.albumGain).toBe(-6.5);
    });

    it('has no gain when the manifest carries none', async () => {
        const { source } = await sourceWith(() => manifest());
        const stream = await source.resolveStream({ source: 'tidal', id: '1' }, { maxTier: 'high' });
        expect(stream.gain).toBeUndefined();
    });
});

describe('track metadata', () => {
    const json = { id: 5, title: 'Song', duration: 100, explicit: true, bpm: 124, key: 'Eb', keyScale: 'MINOR', mediaMetadata: { tags: ['LOSSLESS', 'DOLBY_ATMOS'] }, audioQuality: 'LOSSLESS' };

    it('keeps the tempo and the key', () => {
        expect(mapTrack(json).audio).toEqual({ bpm: 124, key: 'Eb', keyScale: 'MINOR' });
        expect(mapTrack({ id: 5, title: 'Song', duration: 1 }).audio).toBeUndefined();
        expect(mapTrack({ id: 5, title: 'Song', duration: 1, bpm: 0 }).audio).toBeUndefined();
    });

    it('notes that the track also has an Atmos version', () => {
        expect(mapTrack(json).refs[0].quality).toEqual({ tier: 'high', atmos: true });
    });
});

describe('account endpoints', () => {
    it('reads the subscription and the profile of the signed in user', async () => {
        const { http, client } = await sourceWith((request) => (request.url.includes('/subscription') ? response(200, { subscription: { type: 'HIFI' }, highestSoundQuality: 'LOSSLESS' }) : response(200, { firstName: 'Ana', username: 'ana' })));
        expect(await client.subscription()).toMatchObject({ highestSoundQuality: 'LOSSLESS' });
        expect(await client.profile()).toMatchObject({ firstName: 'Ana' });
        expect(http.requests.map((request) => new URL(request.url).pathname)).toEqual(['/v1/users/7/subscription', '/v1/users/7']);
        expect(http.requests.every((request) => request.cache?.policy === 'noCache')).toBe(true);
    });
});

describe('track endpoint', () => {
    it('reads one track by its id', async () => {
        const { http, client } = await sourceWith(() => response(200, { id: 5, title: 'Song', duration: 10 }));
        expect(await client.track('5')).toMatchObject({ title: 'Song' });
        expect(new URL(http.requests[0].url).pathname).toBe('/v1/tracks/5');
    });
});
