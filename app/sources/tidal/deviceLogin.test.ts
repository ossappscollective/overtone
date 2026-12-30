import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, TidalLoginError, type TidalTokens, type TokenStore } from './auth';
import { TIDAL } from './config';
import { parseDeviceGrant, pollDeviceToken } from './deviceLogin';

function response(status: number, body: unknown): HttpResponse {
    return { status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T };
}

const GRANT_BODY = { deviceCode: 'device-1', userCode: 'ALMFD', verificationUri: 'link.tidal.com', verificationUriComplete: 'link.tidal.com/ALMFD', expiresIn: 300, interval: 2 };
const TOKEN_BODY = { access_token: 'access-1', refresh_token: 'refresh-1', expires_in: 3600, user: { userId: 7, countryCode: 'DE' } };
const SECRET = 'test-secret';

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

function memoryStore(): TokenStore & { saved?: TidalTokens } {
    const store: TokenStore & { saved?: TidalTokens } = {
        load: async () => store.saved,
        save: async (tokens) => {
            store.saved = tokens;
        }
    };
    return store;
}

/** A fake clock: `sleep` advances it, nothing really waits. */
function clock(start = 1_000_000) {
    const state = { now: start, sleeps: [] as number[] };
    return {
        state,
        now: () => state.now,
        sleep: async (milliseconds: number) => {
            state.sleeps.push(milliseconds);
            state.now += milliseconds;
        }
    };
}

function authWith(answers: (HttpResponse | Error)[], secret = SECRET) {
    const { http, requests } = scripted(answers);
    const fake = clock();
    const store = memoryStore();
    const auth = new TidalAuth(http, store, (length) => new Uint8Array(length), 'unique-key', fake.now, secret);
    return { auth, requests, store, fake };
}

describe('parseDeviceGrant', () => {
    it('keeps the user code, adds https to the verification url and converts the lifetime', () => {
        const grant = parseDeviceGrant(GRANT_BODY, 1000);
        expect(grant).toEqual({ deviceCode: 'device-1', userCode: 'ALMFD', verificationUrl: 'https://link.tidal.com/ALMFD', expiresAt: 301_000, intervalMs: 2000 });
    });

    it('falls back to the plain verification url and a 5 s interval', () => {
        const grant = parseDeviceGrant({ ...GRANT_BODY, verificationUriComplete: undefined, interval: undefined }, 0);
        expect(grant.verificationUrl).toBe('https://link.tidal.com');
        expect(grant.intervalMs).toBe(5000);
    });

    it('rejects a body without a device code', () => {
        expect(() => parseDeviceGrant({ userCode: 'X' }, 0)).toThrow(TidalLoginError);
    });
});

describe('pollDeviceToken', () => {
    const grant = parseDeviceGrant(GRANT_BODY, 1_000_000);

    function poll(answers: { status: number; body: unknown }[], overrides: { signal?: AbortSignal } = {}) {
        const fake = clock();
        const queue = [...answers];
        const result = pollDeviceToken({
            grant,
            request: async () => {
                const next = queue.shift();
                if (!next) {
                    throw new Error('unexpected poll');
                }
                return next;
            },
            now: fake.now,
            sleep: fake.sleep,
            signal: overrides.signal
        });
        return { result, fake };
    }

    it('waits one interval, then keeps asking while the user has not approved', async () => {
        const { result, fake } = poll([
            { status: 400, body: { error: 'authorization_pending' } },
            { status: 400, body: { error: 'authorization_pending' } },
            { status: 200, body: TOKEN_BODY }
        ]);
        expect(await result).toEqual(TOKEN_BODY);
        expect(fake.state.sleeps).toEqual([2000, 2000, 2000]);
    });

    it('adds 5 s to the interval on slow_down', async () => {
        const { result, fake } = poll([
            { status: 400, body: { error: 'slow_down' } },
            { status: 200, body: TOKEN_BODY }
        ]);
        await result;
        expect(fake.state.sleeps).toEqual([2000, 7000]);
    });

    it.each([
        ['expired_token', 'expired'],
        ['access_denied', 'denied'],
        ['invalid_client', 'not-configured'],
        ['server_exploded', 'exchange-failed']
    ])('maps %s to %s', async (error, code) => {
        const { result } = poll([{ status: 400, body: { error, error_description: 'because' } }]);
        await expect(result).rejects.toMatchObject({ name: 'TidalLoginError', code });
    });

    it('expires when the grant lifetime is over, without another request', async () => {
        const { result } = poll(Array.from({ length: 400 }, () => ({ status: 400, body: { error: 'authorization_pending' } })));
        await expect(result).rejects.toMatchObject({ code: 'expired' });
    });

    it('stops with cancelled as soon as the signal aborts', async () => {
        const controller = new AbortController();
        controller.abort();
        const { result } = poll([{ status: 200, body: TOKEN_BODY }], { signal: controller.signal });
        await expect(result).rejects.toMatchObject({ code: 'cancelled' });
    });

    it('survives a couple of network failures, then gives up', async () => {
        const fake = clock();
        let calls = 0;
        const failing = pollDeviceToken({
            grant,
            request: async () => {
                calls++;
                throw new Error('offline');
            },
            now: fake.now,
            sleep: fake.sleep
        });
        await expect(failing).rejects.toThrow('offline');
        expect(calls).toBe(3);
    });
});

describe('TidalAuth device login', () => {
    it('asks for a device code with the limited input client', async () => {
        const { auth, requests } = authWith([response(200, GRANT_BODY)]);
        const grant = await auth.requestDeviceCode();
        expect(grant.userCode).toBe('ALMFD');
        expect(requests[0]).toMatchObject({ url: TIDAL.deviceAuthorizeUrl, method: 'POST', form: { client_id: TIDAL.deviceClientId, scope: 'r_usr w_usr' } });
    });

    it('reports a refused device code request', async () => {
        const { auth } = authWith([response(400, { error: 'invalid_request', error_description: 'nope' })]);
        await expect(auth.requestDeviceCode()).rejects.toMatchObject({ code: 'exchange-failed', message: 'nope' });
    });

    it('stores the tokens with the client they belong to once the user approved', async () => {
        const { auth, requests, store } = authWith([response(200, GRANT_BODY), response(400, { error: 'authorization_pending' }), response(200, TOKEN_BODY)]);
        const grant = await auth.requestDeviceCode();
        const tokens = await auth.completeDeviceLogin(grant);
        expect(tokens).toMatchObject({ accessToken: 'Bearer access-1', refreshToken: 'refresh-1', userId: 7, countryCode: 'DE', clientId: TIDAL.deviceClientId });
        expect(store.saved).toEqual(tokens);
        expect(auth.isLoggedIn).toBe(true);
        expect(requests[1]).toMatchObject({
            url: TIDAL.tokenUrl,
            method: 'POST',
            form: { client_id: TIDAL.deviceClientId, client_secret: SECRET, device_code: 'device-1', grant_type: 'urn:ietf:params:oauth:grant-type:device_code' }
        });
    });

    it('refuses to poll when the build has no client secret', async () => {
        const { auth, requests } = authWith([response(200, GRANT_BODY)], '');
        const grant = await auth.requestDeviceCode();
        await expect(auth.completeDeviceLogin(grant)).rejects.toMatchObject({ code: 'not-configured' });
        expect(requests).toHaveLength(1);
    });

    it('refreshes a device login with its own client and secret', async () => {
        const { auth, requests } = authWith([response(200, GRANT_BODY), response(200, TOKEN_BODY), response(200, { access_token: 'access-2', expires_in: 3600 })]);
        await auth.completeDeviceLogin(await auth.requestDeviceCode());
        const refreshed = await auth.refresh();
        expect(requests[2].form).toMatchObject({ grant_type: 'refresh_token', client_id: TIDAL.deviceClientId, client_secret: SECRET, refresh_token: 'refresh-1' });
        expect(refreshed).toMatchObject({ accessToken: 'Bearer access-2', refreshToken: 'refresh-1', clientId: TIDAL.deviceClientId, userId: 7 });
    });

    it('still refreshes a desktop login without a secret', async () => {
        const { auth, requests, store } = authWith([response(200, { access_token: 'access-2', expires_in: 3600 })]);
        store.saved = { accessToken: 'Bearer old', refreshToken: 'refresh-old', expiresAt: 0, userId: 7, countryCode: 'DE' };
        await auth.restore();
        await auth.refresh();
        expect(requests[0].form).toMatchObject({ client_id: TIDAL.desktopClientId });
        expect(requests[0].form).not.toHaveProperty('client_secret');
    });

    it('drops the device client when the desktop login replaces it', async () => {
        const { auth, store } = authWith([response(200, GRANT_BODY), response(200, TOKEN_BODY), response(200, TOKEN_BODY)]);
        await auth.completeDeviceLogin(await auth.requestDeviceCode());
        await auth.complete('tidal://login/auth?code=abc', 'verifier');
        expect(store.saved).not.toHaveProperty('clientId');
    });
});
