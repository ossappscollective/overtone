import { describe, expect, it } from 'vitest';
import { TtlCache } from './ttlCache';

describe('TtlCache', () => {
    it('serves a value until it expires', () => {
        let now = 0;
        const cache = new TtlCache<string>(100, 10, () => now);
        cache.set('a', 'one');
        now = 99;
        expect(cache.get('a')).toBe('one');
        now = 100;
        expect(cache.get('a')).toBeUndefined();
    });

    it('drops the oldest entry past the bound', () => {
        const cache = new TtlCache<number>(1000, 2);
        cache.set('a', 1);
        cache.set('b', 2);
        cache.set('c', 3);
        expect([cache.get('a'), cache.get('b'), cache.get('c')]).toEqual([undefined, 2, 3]);
    });

    it('loads once and does not keep a failure', async () => {
        const cache = new TtlCache<number>(1000);
        let calls = 0;
        await expect(
            cache.getOrLoad('k', async () => {
                calls++;
                throw new Error('boom');
            })
        ).rejects.toThrow('boom');
        expect(await cache.getOrLoad('k', async () => ++calls)).toBe(2);
        expect(await cache.getOrLoad('k', async () => ++calls)).toBe(2);
    });
});
