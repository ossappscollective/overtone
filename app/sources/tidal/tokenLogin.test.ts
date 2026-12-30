import { describe, expect, it } from 'vitest';
import type { HttpPort, HttpRequest, HttpResponse } from '~/core/source';
import { TidalAuth, TidalLoginError, type TidalTokens, type TokenStore } from './auth';
import { TIDAL } from './config';

const response = (status: number, body: unknown): HttpResponse => ({ status, headers: {}, text: async () => JSON.stringify(body), json: async <T>() => body as T });

function memoryStore(initial?: TidalTokens): TokenStore & { saved?: TidalTokens } {
    const store: TokenStore & { saved?: TidalTokens } = { saved: initial, load: async () => store.saved, save: async (tokens) => void (store.saved = tokens) };
    return store;
}

async function authWith(handler: (request: HttpRequest) => HttpResponse, signedIn?: TidalTokens) {
    const requests: HttpRequest[] = [];
    const http: HttpPort = { request: async (request) => (requests.push(request), handler(request)) };
    const store = memoryStore(signedIn);
    const auth = new TidalAuth(http, store, (length) => new Uint8Array(length), 'unique', () => 1_000);
    await auth.restore();
    return { auth, store, requests };
}

const previous: TidalTokens = { accessToken: 'Bearer old', refreshToken: 'old-refresh', expiresAt: 5_000_000, userId: 7, countryCode: 'DE' };

describe('TidalAuth.loginWithRefreshToken', () => {
    it('proves the token with a refresh as the desktop client, then keeps the tokens of its account', async () => {
        const { auth, store, requests } = await authWith(() => response(200, { access_token: 'fresh', expires_in: 100, user: { userId: 42, countryCode: 'FR' } }), previous);
        const tokens = await auth.loginWithRefreshToken('  pasted-token \n');
        expect(requests).toHaveLength(1);
        expect(requests[0]).toMatchObject({ url: TIDAL.tokenUrl, method: 'POST', form: { grant_type: 'refresh_token', client_id: TIDAL.desktopClientId, refresh_token: 'pasted-token' } });
        expect(tokens).toMatchObject({ accessToken: 'Bearer fresh', refreshToken: 'pasted-token', userId: 42, countryCode: 'FR', expiresAt: 101_000 });
        expect(store.saved).toEqual(tokens);
        expect(auth.session).toEqual({ userId: 42, countryCode: 'FR' });
    });

    it('keeps the new refresh token when Tidal rotates it', async () => {
        const { auth } = await authWith(() => response(200, { access_token: 'fresh', refresh_token: 'rotated', user: { userId: 42, countryCode: 'FR' } }));
        expect((await auth.loginWithRefreshToken('pasted')).refreshToken).toBe('rotated');
    });

    it('stores nothing and keeps the current session when Tidal refuses the token', async () => {
        const { auth, store } = await authWith(() => response(400, { error_description: 'Invalid refresh token' }), previous);
        await expect(auth.loginWithRefreshToken('bad')).rejects.toMatchObject({ code: 'exchange-failed', message: 'Invalid refresh token' });
        expect(store.saved).toBe(previous);
        expect(auth.session).toEqual({ userId: 7, countryCode: 'DE' });
        expect(auth.isLoggedIn).toBe(true);
    });

    it('asks for the user when the answer has none, and puts the old session back if that fails too', async () => {
        const { auth, store } = await authWith((request) => (request.url === TIDAL.profileUrl ? response(401, {}) : response(200, { access_token: 'fresh' })), previous);
        await expect(auth.loginWithRefreshToken('token')).rejects.toBeInstanceOf(TidalLoginError);
        expect(store.saved).toBe(previous);
        expect(auth.session.userId).toBe(7);
    });

    it('refuses an empty token without calling Tidal', async () => {
        const { auth, requests } = await authWith(() => response(200, {}));
        await expect(auth.loginWithRefreshToken('   ')).rejects.toMatchObject({ code: 'exchange-failed' });
        expect(requests).toEqual([]);
    });
});
