import { ApplicationSettings } from '@nativescript/core';
import { writable } from 'svelte/store';
import { nativeVault } from '../secureVault';

// the client secret is the only secret: it lives in the vault and is never logged, shown or written to preferences
const SECRET_KEY = 'tidal_client_secret';
const KEY_ID = 'tidal_client_id';
const KEY_HINT = 'tidal_client_hint';
const KEY_CHECKED_AT = 'tidal_client_checked_at';

/** The last four characters of the saved secret (all Settings ever shows of it) and when Tidal last accepted the client. */
export const tidalClientHint = writable<string>(ApplicationSettings.getString(KEY_HINT, ''));
export const tidalClientCheckedAt = writable<number | undefined>(ApplicationSettings.getNumber(KEY_CHECKED_AT, 0) || undefined);
tidalClientHint.subscribe((value) => ApplicationSettings.setString(KEY_HINT, value));
tidalClientCheckedAt.subscribe((value) => ApplicationSettings.setNumber(KEY_CHECKED_AT, value ?? 0));

let cached: { id?: string; secret: string } | null | undefined;

/** The client the user entered, or undefined for the built-in one. Read by `TidalAuth` at each login and refresh, so it is kept in memory. */
export function customTidalClient(): { id?: string; secret?: string } | undefined {
    if (cached === undefined) {
        const secret = nativeVault.get(SECRET_KEY);
        cached = secret ? { id: ApplicationSettings.getString(KEY_ID, '') || undefined, secret } : null;
    }
    return cached ?? undefined;
}

export const hasCustomTidalClient = (): boolean => !!customTidalClient();

export function saveCustomTidalClient(client: { id?: string; secret: string }): void {
    nativeVault.set(SECRET_KEY, client.secret);
    if (client.id) {
        ApplicationSettings.setString(KEY_ID, client.id);
    } else {
        ApplicationSettings.remove(KEY_ID);
    }
    cached = { id: client.id || undefined, secret: client.secret };
    tidalClientHint.set(client.secret.slice(-4));
    tidalClientCheckedAt.set(Date.now());
}

export function clearCustomTidalClient(): void {
    nativeVault.remove(SECRET_KEY);
    ApplicationSettings.remove(KEY_ID);
    cached = null;
    tidalClientHint.set('');
    tidalClientCheckedAt.set(undefined);
}
