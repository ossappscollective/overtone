import { ApplicationSettings } from '@nativescript/core';
import type { TidalTokens, TokenStore } from '~/sources/tidal/auth';
import { type SecretVault, nativeVault } from './secureVault';

const TOKENS_KEY = 'tidal_tokens';
const UNIQUE_KEY = 'tidal_client_unique_key';

export type { SecretVault };

/** The part of `ApplicationSettings` the one-time migration needs. */
export interface PlainSettings {
    getString(key: string, fallback: string): string;
    remove(key: string): void;
}

function parseTokens(raw: string | undefined): TidalTokens | undefined {
    if (!raw) {
        return undefined;
    }
    try {
        return JSON.parse(raw);
    } catch {
        return undefined;
    }
}

/** Tokens live in the secret vault. A value left in plain preferences by an earlier build is moved over once, then deleted. */
export function createTokenStore(vault: SecretVault, plain: PlainSettings): TokenStore {
    return {
        async load() {
            const stored = vault.get(TOKENS_KEY);
            if (stored) {
                return parseTokens(stored);
            }
            const legacy = plain.getString(TOKENS_KEY, '');
            if (!legacy) {
                return undefined;
            }
            try {
                vault.set(TOKENS_KEY, legacy);
                plain.remove(TOKENS_KEY);
            } catch (error) {
                console.warn('tokens not migrated to the secure store', error);
            }
            return parseTokens(legacy);
        },
        async save(tokens) {
            plain.remove(TOKENS_KEY);
            if (tokens) {
                vault.set(TOKENS_KEY, JSON.stringify(tokens));
            } else {
                vault.remove(TOKENS_KEY);
            }
        }
    };
}

export const tidalTokenStore: TokenStore = createTokenStore(nativeVault, ApplicationSettings);

export function randomBytes(length: number): Uint8Array {
    const bytes = new Uint8Array(length);
    if (__ANDROID__) {
        const buffer = Array.create('byte', length);
        new java.security.SecureRandom().nextBytes(buffer);
        for (let index = 0; index < length; index++) {
            bytes[index] = buffer[index] & 0xff;
        }
    } else {
        const memory = interop.alloc(length);
        SecRandomCopyBytes(kSecRandomDefault, length, memory);
        bytes.set(new Uint8Array(interop.bufferFromData(NSData.dataWithBytesLength(memory, length))));
    }
    return bytes;
}

/** Tidal binds a session to this key; it is generated once and kept for the install. */
export function tidalClientUniqueKey(): string {
    let key = ApplicationSettings.getString(UNIQUE_KEY, '');
    if (!key) {
        key = Array.from(randomBytes(16), (byte) => byte.toString(16).padStart(2, '0')).join('');
        ApplicationSettings.setString(UNIQUE_KEY, key);
    }
    return key;
}
