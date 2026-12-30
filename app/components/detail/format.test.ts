import { describe, expect, it } from 'vitest';
import { longDuration } from './format';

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
