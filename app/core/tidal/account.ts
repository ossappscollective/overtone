import type { AudioTier } from '../model/types';

const ORDER: readonly AudioTier[] = ['low', 'medium', 'high', 'max'];
const rank = (tier: AudioTier) => ORDER.indexOf(tier === 'atmos' ? 'max' : tier);

const TIER_OF_QUALITY: Record<string, AudioTier> = { LOW: 'low', HIGH: 'medium', LOSSLESS: 'high', HI_RES: 'max', HI_RES_LOSSLESS: 'max' };

const PLAN_NAMES: Record<string, string> = { HIFI: 'HiFi', HIFI_PLUS: 'HiFi Plus', PREMIUM: 'Premium', PREMIUM_PLUS: 'Premium Plus', FREE: 'Free' };

const words = (type: string) =>
    type
        .toLowerCase()
        .split('_')
        .map((word) => word.slice(0, 1).toUpperCase() + word.slice(1))
        .join(' ');

/** `users/{id}/subscription`: the plan to show and the best tier it allows (undefined when Tidal does not say, so nothing is capped on a guess). */
export function parseSubscription(json: { subscription?: { type?: string }; highestSoundQuality?: string }): { plan: string | undefined; highestTier: AudioTier | undefined } {
    const type = json.subscription?.type;
    return { plan: type ? (PLAN_NAMES[type] ?? words(type)) : undefined, highestTier: json.highestSoundQuality ? TIER_OF_QUALITY[json.highestSoundQuality] : undefined };
}

/** A ceiling the subscription cannot reach is lowered to what it can. */
export function capTier(ceiling: AudioTier, cap: AudioTier | undefined): AudioTier {
    return cap && rank(ceiling) > rank(cap) ? cap : ceiling;
}

/** "Ignore subscription limits" shows every tier; otherwise only what the subscription reports. */
export function tierAllowed(tier: AudioTier, cap: AudioTier | undefined, ignoringLimits: boolean): boolean {
    return ignoringLimits || !cap || rank(tier) <= rank(cap);
}

/** The name on the account card: the real name, else the user name, else what comes before the @ of the e-mail. */
export function displayName(profile: { firstName?: string | null; lastName?: string | null; username?: string | null; email?: string | null }): string {
    const full = [profile.firstName, profile.lastName].filter(Boolean).join(' ').trim();
    return full || profile.username?.trim() || profile.email?.split('@')[0] || 'Tidal';
}

export function planLine(plan: string | undefined, countryCode: string | undefined): string {
    return [plan ?? 'Signed in', countryCode].filter(Boolean).join(' · ');
}
