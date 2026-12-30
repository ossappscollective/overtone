import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, type TidalTokens, type TokenStore } from './auth';
import { checkDeviceClient } from './clientCheck';
import { TIDAL } from './config';

function response(status: number, body: unknown): HttpResponse {
    return { status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

function scripted(answers: (HttpResponse | Error)[]) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = {
        async request(request) {
            requests.push(request);
            const answer = answers.shift();
            if (!answer) {
                throw new Error('unexpected request');
            }
            if (answer instanceof Error) {
                throw answer;
            }
            return answer;
        }
    };
    return { http, requests };
}

const GRANT = { deviceCode: 'device-1', userCode: 'ALMFD', verificationUri: 'link.tidal.com', expiresIn: 300, interval: 1 };
const TOKENS = { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, user: { userId: 7, countryCode: 'DE' } };

function authWith(answers: (HttpResponse | Error)[], builtIn: string, override: () => { id?: string; secret?: string } | undefined) {
    const { http, requests } = scripted(answers);
    const stored: { tokens?: TidalTokens } = {};
    const store: TokenStore = { load: async () => stored.tokens, save: async (tokens) => void (stored.tokens = tokens) };
    const auth = new TidalAuth(http, store, (length) => new Uint8Array(length), 'unique-key', () => 1_000_000, builtIn, override);
    return { auth, requests, stored };
}

describe('TidalAuth with a custom client', () => {
    it('signs in with the custom client id and secret instead of the built-in ones', async () => {
        const { auth, requests, stored } = authWith([response(200, GRANT), response(200, TOKENS)], 'built-in-secret', () => ({ id: 'customId', secret: 'custom-secret' }));
        const grant = await auth.requestDeviceCode();
        await auth.completeDeviceLogin(grant, undefined, async () => undefined);
        expect(requests[0].form).toMatchObject({ client_id: 'customId' });
        expect(requests[1].form).toMatchObject({ client_id: 'customId', client_secret: 'custom-secret' });
        expect(stored.tokens?.clientId).toBe('customId');
    });

    it('keeps the built-in client id when only the secret is replaced', async () => {
        const { auth, requests } = authWith([response(200, GRANT), response(200, TOKENS)], '', () => ({ secret: 'custom-secret' }));
        expect(auth.deviceLoginAvailable).toBe(true);
        await auth.completeDeviceLogin(await auth.requestDeviceCode(), undefined, async () => undefined);
        expect(requests[1].form).toMatchObject({ client_id: TIDAL.deviceClientId, client_secret: 'custom-secret' });
    });

    it('refreshes a login made with the built-in client with the built-in secret, even after a custom client was set', async () => {
        const { auth, requests, stored } = authWith([response(200, { access_token: 'access-2', expires_in: 3600 })], 'built-in-secret', () => ({ id: 'customId', secret: 'custom-secret' }));
        stored.tokens = { accessToken: 'Bearer old', refreshToken: 'refresh-old', expiresAt: 0, userId: 7, countryCode: 'DE', clientId: TIDAL.deviceClientId };
        await auth.restore();
        await auth.refresh();
        expect(requests[0].form).toMatchObject({ client_id: TIDAL.deviceClientId, client_secret: 'built-in-secret' });
    });

    it('refreshes a login made with the custom client with the custom secret', async () => {
        const { auth, requests, stored } = authWith([response(200, { access_token: 'access-2', expires_in: 3600 })], 'built-in-secret', () => ({ id: 'customId', secret: 'custom-secret' }));
        stored.tokens = { accessToken: 'Bearer old', refreshToken: 'refresh-old', expiresAt: 0, userId: 7, countryCode: 'DE', clientId: 'customId' };
        await auth.restore();
        await auth.refresh();
        expect(requests[0].form).toMatchObject({ client_id: 'customId', client_secret: 'custom-secret' });
    });

    it('does not refresh a login of a client whose secret is unknown', async () => {
        const { auth, stored } = authWith([], 'built-in-secret', () => undefined);
        stored.tokens = { accessToken: 'Bearer old', refreshToken: 'refresh-old', expiresAt: 0, clientId: 'gone' };
        await auth.restore();
        await expect(auth.refresh()).rejects.toMatchObject({ code: 'not-configured' });
    });
});

describe('checkDeviceClient', () => {
    const GOOD_ID = response(200, GRANT);

    it('rejects a client ID Tidal does not know and says what it answered', async () => {
        const { http, requests } = scripted([response(400, { error: 'invalid_client', error_description: 'Client does not exist' })]);
        expect(await checkDeviceClient(http, 'nope')).toEqual({ kind: 'rejected', status: 400, message: 'Client does not exist' });
        expect(requests[0]).toMatchObject({ url: TIDAL.deviceAuthorizeUrl, method: 'POST', form: { client_id: 'nope', scope: 'r_usr w_usr' } });
        expect(requests[0].cache).toEqual({ policy: 'noCache' });
    });

    it('accepts a known client ID but cannot tell a good secret from a bad one without a session of that client', async () => {
        const { http, requests } = scripted([GOOD_ID]);
        expect(await checkDeviceClient(http, 'id', { secret: 'secret' })).toEqual({ kind: 'id-only' });
        expect(requests).toHaveLength(1);
    });

    it('checks the secret with a refresh when the session was issued to that client', async () => {
        const { http, requests } = scripted([GOOD_ID, response(200, { access_token: 'x', expires_in: 3600 })]);
        expect(await checkDeviceClient(http, 'id', { secret: 'secret', refreshToken: 'refresh-1' })).toEqual({ kind: 'valid' });
        expect(requests[1]).toMatchObject({ url: TIDAL.tokenUrl, form: { grant_type: 'refresh_token', client_id: 'id', client_secret: 'secret', refresh_token: 'refresh-1' } });
    });

    it('rejects a secret the refresh refuses as an invalid client', async () => {
        const { http } = scripted([GOOD_ID, response(401, { error: 'invalid_client', error_description: 'Invalid client credentials' })]);
        expect(await checkDeviceClient(http, 'id', { secret: 'secret', refreshToken: 'refresh-1' })).toEqual({ kind: 'rejected', status: 401, message: 'Invalid client credentials' });
    });

    it('does not blame the secret when the refresh token itself is refused', async () => {
        const { http } = scripted([GOOD_ID, response(400, { error: 'invalid_grant', error_description: 'Token has invalid payload' })]);
        expect(await checkDeviceClient(http, 'id', { secret: 'secret', refreshToken: 'refresh-1' })).toEqual({ kind: 'id-only' });
    });

    it('reports a network failure as unreachable', async () => {
        const { http } = scripted([new Error('offline')]);
        expect(await checkDeviceClient(http, 'id')).toEqual({ kind: 'unreachable', message: 'offline' });
    });
});
