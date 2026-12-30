import { get } from 'svelte/store';
import { displayName, parseSubscription, planLine } from '~/core/tidal/account';
import { tidalAuth, tidalClient } from '~/services/app';
import { nativeHttp } from '~/services/http';
import { checkDeviceClient } from '~/sources/tidal/clientCheck';
import { TIDAL } from '~/sources/tidal/config';
import { clientFailureText, connectionFailureText } from '~/sources/tidal/connection';
import { clearCustomTidalClient, customTidalClient, saveCustomTidalClient, tidalClientCheckedAt } from './customClient';
import { tidalHighestTier, tidalName, tidalPlan } from './tidalSettings';

/** Reads the profile and the subscription of the signed in account into the stores the page shows. Never throws: the page keeps what it remembered. */
export async function refreshTidalAccount(): Promise<void> {
    if (!tidalAuth.isLoggedIn) {
        return;
    }
    const [profile, subscription] = await Promise.allSettled([tidalClient.profile(), tidalClient.subscription()]);
    if (profile.status === 'fulfilled') {
        tidalName.set(displayName(profile.value));
    }
    if (subscription.status === 'fulfilled') {
        const { plan, highestTier } = parseSubscription(subscription.value);
        tidalPlan.set(plan ?? '');
        tidalHighestTier.set(highestTier ?? '');
    } else {
        console.warn('tidal subscription unreadable', subscription.reason);
    }
}

export const accountLine = (countryCode: string | undefined): string => planLine(get(tidalPlan) || undefined, countryCode);

/** "Test connection": a cheap authenticated call (the profile), plus the custom client when there is one. One line, ok or what to try. */
export async function testTidalConnection(): Promise<string> {
    try {
        const profile = await tidalClient.profile();
        tidalName.set(displayName(profile));
    } catch (error) {
        return connectionFailureText(error);
    }
    const custom = customTidalClient();
    if (!custom?.secret) {
        return `Connected as ${get(tidalName)}`;
    }
    const id = custom.id || TIDAL.deviceClientId;
    const check = await checkDeviceClient(nativeHttp, id, { secret: custom.secret, refreshToken: tidalAuth.refreshTokenOf(id) });
    if (check.kind === 'valid') {
        tidalClientCheckedAt.set(Date.now());
        return `Connected as ${get(tidalName)} · custom client accepted`;
    }
    return check.kind === 'id-only' ? `Connected as ${get(tidalName)} · custom client ID accepted, its secret is checked at the next code sign in` : `Connected, but ${clientFailureText(check)}`;
}

export type TokenSheetResult = { ok: true } | { ok: false; message: string };

/** What the token sheet calls: the client ID is checked with Tidal before anything is stored, and the secret too when a refresh can prove it (see `checkDeviceClient`). A rejected client is never kept. The ID is optional: empty keeps the built-in one. */
export async function saveTidalClient(values: { clientId: string; secret: string }): Promise<TokenSheetResult> {
    const secret = values.secret.trim();
    const id = values.clientId.trim();
    const check = await checkDeviceClient(nativeHttp, id || TIDAL.deviceClientId, { secret, refreshToken: tidalAuth.refreshTokenOf(id || TIDAL.deviceClientId) });
    if (check.kind === 'rejected' || check.kind === 'unreachable') {
        return { ok: false, message: clientFailureText(check) };
    }
    saveCustomTidalClient({ id: id || undefined, secret });
    // only a refresh proves the secret: without one the saved client shows "not checked yet" until a sign in uses it
    if (check.kind === 'id-only') {
        tidalClientCheckedAt.set(undefined);
    }
    return { ok: true };
}

export const useBuiltInTidalClient = clearCustomTidalClient;
