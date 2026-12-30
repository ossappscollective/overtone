import { describe, expect, it } from 'vitest';
import { graceText, validUntilText } from './accountView';

const DAY = 86_400_000;
const at = (year: number, month: number, day: number) => new Date(year, month - 1, day, 12).getTime();

describe('validUntilText', () => {
    it('gives the date and how long is left', () => {
        expect(validUntilText(at(2026, 12, 31), at(2026, 12, 21))).toBe('31 Dec 2026 · 10 days left');
        expect(validUntilText(at(2026, 12, 31), at(2026, 12, 30))).toBe('31 Dec 2026 · 1 day left');
        expect(validUntilText(at(2026, 12, 31) + DAY / 4, at(2026, 12, 31))).toBe('31 Dec 2026 · Ends today');
    });

    it('says when it ended, and when Tidal did not say', () => {
        expect(validUntilText(at(2026, 1, 3), at(2026, 2, 3))).toBe('Ended on 3 Jan 2026');
        expect(validUntilText(undefined, 0)).toBe('Not reported');
    });
});

describe('graceText', () => {
    it('counts days, and is absent when Tidal gives none', () => {
        expect(graceText(30)).toBe('30 days');
        expect(graceText(1)).toBe('1 day');
        expect(graceText(undefined)).toBeUndefined();
    });
});
