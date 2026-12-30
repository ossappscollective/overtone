import { describe, expect, it } from 'vitest';
import { blockedSummary, cacheLabel, clientIdValue, prefetchLabel, secretLine } from './view';

describe('settings labels', () => {
    it('names the prefetch and the cache size', () => {
        expect(prefetchLabel(0)).toBe('Off');
        expect(prefetchLabel(1)).toBe('Next track');
        expect(prefetchLabel(3)).toBe('Next 3 tracks');
        expect(cacheLabel(64)).toBe('64 MB');
        expect(cacheLabel(1024)).toBe('1 GB');
        expect(cacheLabel(2048)).toBe('2 GB');
    });

    it('sums up what is blocked', () => {
        expect(blockedSummary([])).toBe('Nothing blocked');
        expect(blockedSummary([{ kind: 'artist', name: 'A', keys: [] }])).toBe('1 artist');
        expect(blockedSummary([{ kind: 'artist', name: 'A', keys: [] }, { kind: 'track', name: 'B', keys: [] }, { kind: 'track', name: 'C', keys: [] }])).toBe('1 artist · 2 tracks');
    });
});

describe('client rows', () => {
    it('shows whether the client is the built-in one', () => {
        expect(clientIdValue(false)).toBe('Built-in');
        expect(clientIdValue(true)).toBe('Custom');
    });

    it('says when the secret was last checked, and that none is set', () => {
        expect(secretLine(false, true, '', undefined, 0)).toBe('Built-in');
        expect(secretLine(false, false, '', undefined, 0)).toBe('Not set: the code sign in is unavailable');
        expect(secretLine(true, true, '4f2a', 1_000, 1_000 + 5 * 60_000)).toBe('•••• 4f2a · checked 5 min ago');
        expect(secretLine(true, true, '4f2a', undefined, 0)).toBe('•••• 4f2a · not checked yet');
    });
});
