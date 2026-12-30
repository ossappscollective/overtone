import { describe, expect, it } from 'vitest';
import type { TidalClient } from './client';
import { loadAccountInfo, parseAccountInfo } from './accountInfo';

const user = { userId: 7, firstName: 'Ana', lastName: 'Silva', username: 'ana', email: 'ana@example.com', countryCode: 'PT' };
const subscription = { validUntil: '2026-12-31T23:59:59.000+0000', status: 'ACTIVE', subscription: { type: 'HIFI_PLUS', offlineGracePeriod: 30 }, highestSoundQuality: 'HI_RES_LOSSLESS', premiumAccess: true };

describe('parseAccountInfo', () => {
    it('reads the name, country, plan, the end of the subscription and the best quality', () => {
        expect(parseAccountInfo(user, subscription)).toEqual({
            name: 'Ana Silva',
            email: 'ana@example.com',
            countryCode: 'PT',
            plan: 'HiFi Plus',
            status: 'ACTIVE',
            validUntil: Date.parse('2026-12-31T23:59:59.000Z'),
            highestTier: 'max',
            offlineGraceDays: 30,
            premiumAccess: true
        });
    });

    it('keeps what it can read when one of the two answers is missing', () => {
        expect(parseAccountInfo(user, undefined)).toMatchObject({ name: 'Ana Silva', countryCode: 'PT', plan: undefined, validUntil: undefined });
        expect(parseAccountInfo(undefined, subscription)).toMatchObject({ name: 'Tidal', plan: 'HiFi Plus', highestTier: 'max' });
    });

    it('does not invent a date or a tier it cannot read', () => {
        const info = parseAccountInfo(user, { validUntil: 'soon', subscription: { type: 'PREMIUM', offlineGracePeriod: 0 }, highestSoundQuality: 'MQA_MAGIC' });
        expect(info).toMatchObject({ plan: 'Premium', validUntil: undefined, highestTier: undefined });
    });
});

describe('loadAccountInfo', () => {
    it('asks the profile and the subscription of the user, uncached', async () => {
        const asked: { path: string; cache?: unknown }[] = [];
        const client = {
            v1: async (path: string, _query: unknown, options: { cache?: unknown }) => {
                asked.push({ path, cache: options.cache });
                return path.endsWith('/subscription') ? subscription : user;
            }
        } as unknown as TidalClient;
        expect((await loadAccountInfo(client, 7)).name).toBe('Ana Silva');
        expect(asked).toEqual([
            { path: 'users/7', cache: { policy: 'noCache' } },
            { path: 'users/7/subscription', cache: { policy: 'noCache' } }
        ]);
    });

    it('survives a failing subscription call and rejects when both fail', async () => {
        const failing = (fails: string[]) => ({ v1: async (path: string) => (fails.some((suffix) => path.endsWith(suffix)) ? Promise.reject(new Error('down')) : path.endsWith('/subscription') ? subscription : user) }) as unknown as TidalClient;
        expect((await loadAccountInfo(failing(['/subscription']), 7)).plan).toBeUndefined();
        await expect(loadAccountInfo(failing(['/subscription', 'users/7']), 7)).rejects.toThrow('down');
    });
});
