import { describe, expect, it } from 'vitest';
import type { Track } from '~/core/model/types';
import { firstCovers, listSummary, longDuration } from './format';

describe('longDuration', () => {
    it('writes hours and minutes', () => {
        expect(longDuration((2 * 60 + 51) * 60_000)).toBe('2 h 51 min');
    });

    it('drops the hours under one hour and rounds the minutes', () => {
        expect(longDuration(48 * 60_000 + 20_000)).toBe('48 min');
        expect(longDuration(10_000)).toBe('1 min');
    });

    it('is empty for nothing', () => {
        expect(longDuration(0)).toBe('');
    });
});

describe('listSummary', () => {
    it('counts the songs and writes their length', () => {
        expect(listSummary(42, (2 * 60 + 51) * 60_000)).toBe('42 songs · 2 h 51 min');
    });

    it('uses the singular for one song', () => {
        expect(listSummary(1, 3 * 60_000)).toBe('1 song · 3 min');
    });

    it('drops what is empty', () => {
        expect(listSummary(5, 0)).toBe('5 songs');
        expect(listSummary(0, 0)).toBe('');
    });
});

describe('firstCovers', () => {
    const song = (url?: string) => ({ artwork: url ? { url } : undefined }) as Track;

    it('keeps the first distinct covers, up to the limit', () => {
        expect(firstCovers([song('a'), song(), song('a'), song('b'), song('c'), song('d'), song('e')]).map((cover) => cover.url)).toEqual(['a', 'b', 'c', 'd']);
        expect(firstCovers([song('a'), song('b'), song('c')], 2)).toHaveLength(2);
    });
});
