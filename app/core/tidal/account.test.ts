import { describe, expect, it } from 'vitest';
import { capTier, displayName, parseSubscription, planLine, tierAllowed } from './account';

describe('parseSubscription', () => {
    it('reads the plan and the best sound quality of the subscription', () => {
        expect(parseSubscription({ status: 'ACTIVE', subscription: { type: 'HIFI_PLUS' }, highestSoundQuality: 'HI_RES_LOSSLESS' })).toEqual({ plan: 'HiFi Plus', highestTier: 'max' });
        expect(parseSubscription({ subscription: { type: 'PREMIUM' }, highestSoundQuality: 'HIGH' })).toEqual({ plan: 'Premium', highestTier: 'medium' });
        expect(parseSubscription({ subscription: { type: 'FREE' }, highestSoundQuality: 'LOW' })).toEqual({ plan: 'Free', highestTier: 'low' });
        expect(parseSubscription({ subscription: { type: 'HIFI' }, highestSoundQuality: 'LOSSLESS' })).toEqual({ plan: 'HiFi', highestTier: 'high' });
    });

    it('keeps an unknown plan readable and leaves the cap open when the quality is unknown', () => {
        expect(parseSubscription({ subscription: { type: 'FAMILY_PLUS' } })).toEqual({ plan: 'Family Plus', highestTier: undefined });
        expect(parseSubscription({})).toEqual({ plan: undefined, highestTier: undefined });
    });
});

describe('quality cap', () => {
    it('lowers a ceiling that is above the subscription and keeps one below', () => {
        expect(capTier('max', 'high')).toBe('high');
        expect(capTier('medium', 'high')).toBe('medium');
        expect(capTier('max', undefined)).toBe('max');
        expect(capTier('atmos', 'high')).toBe('high');
    });

    it('allows every tier when limits are ignored or the cap is unknown', () => {
        expect(tierAllowed('max', 'high', true)).toBe(true);
        expect(tierAllowed('max', undefined, false)).toBe(true);
        expect(tierAllowed('max', 'high', false)).toBe(false);
        expect(tierAllowed('high', 'high', false)).toBe(true);
    });
});

describe('account texts', () => {
    it('names the user from the profile, then the user name, then the e-mail', () => {
        expect(displayName({ firstName: 'Ana', lastName: 'Diaz', username: 'ana' })).toBe('Ana Diaz');
        expect(displayName({ firstName: '', lastName: null, username: 'ana', email: 'a@b.c' })).toBe('ana');
        expect(displayName({ email: 'ana.diaz@example.com' })).toBe('ana.diaz');
        expect(displayName({})).toBe('Tidal');
    });

    it('joins the plan and the country in the account card', () => {
        expect(planLine('HiFi Plus', 'FR')).toBe('HiFi Plus · FR');
        expect(planLine(undefined, 'FR')).toBe('Signed in · FR');
        expect(planLine('HiFi', undefined)).toBe('HiFi');
        expect(planLine(undefined, undefined)).toBe('Signed in');
    });
});
