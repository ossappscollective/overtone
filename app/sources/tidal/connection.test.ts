import { describe, expect, it } from 'vitest';
import { TidalApiError } from './client';
import { TidalLoginError } from './auth';
import { clientFailureText, connectionFailureText } from './connection';

describe('connectionFailureText', () => {
    it('says what Tidal answered and what to try', () => {
        expect(connectionFailureText(new TidalApiError(401, undefined, 'Token expired'))).toBe('Tidal answered 401 (Token expired). Sign out and sign in again.');
        expect(connectionFailureText(new TidalApiError(500, undefined, 'Tidal answered 500'))).toBe('Tidal answered 500. Try again in a moment.');
    });

    it('asks to sign in when there is no session', () => {
        expect(connectionFailureText(new TidalLoginError('Not logged in to Tidal', 'not-logged-in'))).toBe('Not signed in to Tidal.');
        expect(connectionFailureText(new TidalLoginError('Tidal rejected the login', 'exchange-failed'))).toBe('Tidal refused the session (Tidal rejected the login). Sign in again.');
    });

    it('reports a network failure', () => {
        expect(connectionFailureText(new Error('timeout'))).toBe('Could not reach Tidal (timeout). Check your connection.');
    });
});

describe('clientFailureText', () => {
    it('explains a rejected client and an unreachable endpoint', () => {
        expect(clientFailureText({ kind: 'rejected', status: 401, message: 'Client id or secret is wrong' })).toBe('Tidal rejected this client (401: Client id or secret is wrong). Check the client ID and the secret, then paste them again.');
        expect(clientFailureText({ kind: 'unreachable', message: 'offline' })).toBe('Could not reach Tidal (offline). Check your connection.');
    });
});
