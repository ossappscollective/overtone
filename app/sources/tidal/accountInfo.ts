import type { AudioTier } from '~/core/model/types';
import { displayName, parseSubscription } from '~/core/tidal/account';
import { NEVER_CACHE, type RequestOptions, type TidalClient } from './client';
import { getJson } from './http';
import { parseTidalDate } from './mappers';

export interface TidalUserJson {
    firstName?: string | null;
    lastName?: string | null;
    username?: string | null;
    email?: string | null;
    countryCode?: string | null;
}

export interface TidalSubscriptionDetailJson {
    validUntil?: string;
    status?: string;
    subscription?: { type?: string; offlineGracePeriod?: number };
    highestSoundQuality?: string;
    premiumAccess?: boolean;
}

export interface AccountInfo {
    name: string;
    email?: string;
    countryCode?: string;
    plan?: string;
    status?: string;
    /** Epoch ms. */
    validUntil?: number;
    highestTier?: AudioTier;
    offlineGraceDays?: number;
    premiumAccess?: boolean;
}

/** `User` and `Subscription` of TidalSwift (`AccountInfoView`), cut to what a phone shows. Either answer may be missing. */
export function parseAccountInfo(user: TidalUserJson | undefined, subscription: TidalSubscriptionDetailJson | undefined): AccountInfo {
    const { plan, highestTier } = parseSubscription(subscription ?? {});
    const grace = subscription?.subscription?.offlineGracePeriod;
    return {
        name: displayName(user ?? {}),
        email: user?.email || undefined,
        countryCode: user?.countryCode || undefined,
        plan,
        status: subscription?.status,
        validUntil: parseTidalDate(subscription?.validUntil),
        highestTier,
        offlineGraceDays: grace || undefined,
        premiumAccess: subscription?.premiumAccess
    };
}

/** `users/{id}` and `users/{id}/subscription` (TidalSwift `Session.user`, `subscriptionInfo`). Rejects only when neither call worked: the page still shows half an account. */
export async function loadAccountInfo(client: TidalClient, userId: number, options: RequestOptions = {}): Promise<AccountInfo> {
    const call = { ...options, cache: NEVER_CACHE };
    const [user, subscription] = await Promise.allSettled([getJson<TidalUserJson>(client, `users/${userId}`, {}, call), getJson<TidalSubscriptionDetailJson>(client, `users/${userId}/subscription`, {}, call)]);
    if (user.status === 'rejected' && subscription.status === 'rejected') {
        throw user.reason;
    }
    return parseAccountInfo(user.status === 'fulfilled' ? user.value : undefined, subscription.status === 'fulfilled' ? subscription.value : undefined);
}
