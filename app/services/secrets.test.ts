import { describe, expect, it, vi } from 'vitest';
import type { TidalTokens } from '~/sources/tidal/auth';

vi.mock('@nativescript/core', () => ({ ApplicationSettings: {} }));

import { type PlainSettings, type SecretVault, createTokenStore } from './secrets';

const tokens: TidalTokens = { accessToken: 'Bearer a', refreshToken: 'r', expiresAt: 5, userId: 3, countryCode: 'DE' };

function memoryVault(options: { failWrites?: boolean } = {}): SecretVault & { values: Map<string, string> } {
    const values = new Map<string, string>();
    return {
        values,
        get: (key) => values.get(key),
        set: (key, value) => {
            if (options.failWrites) {
                throw new Error('keystore unavailable');
            }
            values.set(key, value);
        },
        remove: (key) => void values.delete(key)
    };
}

function memoryPlain(initial: Record<string, string> = {}): PlainSettings & { values: Record<string, string> } {
    const values = { ...initial };
    return {
        values,
        getString: (key, fallback) => values[key] ?? fallback,
        remove: (key) => void delete values[key]
    };
}

describe('createTokenStore', () => {
    it('keeps tokens in the vault and nothing in the plain settings', async () => {
        const vault = memoryVault();
        const plain = memoryPlain();
        const store = createTokenStore(vault, plain);
        await store.save(tokens);
        expect(await store.load()).toEqual(tokens);
        expect(plain.values).toEqual({});
        expect([...vault.values.values()].join('')).toContain('refreshToken');
    });

    it('moves a plain value into the vault once, then deletes it', async () => {
        const vault = memoryVault();
        const plain = memoryPlain({ tidal_tokens: JSON.stringify(tokens) });
        const store = createTokenStore(vault, plain);
        expect(await store.load()).toEqual(tokens);
        expect(plain.values).toEqual({});
        expect(await createTokenStore(vault, plain).load()).toEqual(tokens);
    });

    it('keeps the plain value when the vault cannot be written', async () => {
        const plain = memoryPlain({ tidal_tokens: JSON.stringify(tokens) });
        const store = createTokenStore(memoryVault({ failWrites: true }), plain);
        expect(await store.load()).toEqual(tokens);
        expect(plain.values.tidal_tokens).toBeDefined();
    });

    it('logging out clears the vault and any leftover plain value', async () => {
        const vault = memoryVault();
        const plain = memoryPlain({ tidal_tokens: 'old' });
        const store = createTokenStore(vault, plain);
        await store.save(tokens);
        await store.save(undefined);
        expect(vault.values.size).toBe(0);
        expect(plain.values).toEqual({});
        expect(await store.load()).toBeUndefined();
    });

    it('treats unreadable stored json as logged out', async () => {
        const vault = memoryVault();
        vault.values.set('tidal_tokens', '{broken');
        expect(await createTokenStore(vault, memoryPlain()).load()).toBeUndefined();
    });
});
