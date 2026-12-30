import { describe, expect, it } from 'vitest';
import { fillFraction, formatRemaining, seekPosition } from './seekMath';

describe('seekPosition', () => {
    it('maps a touch x to a position of the track', () => {
        expect(seekPosition(150, 300, 200_000)).toBe(100_000);
    });
    it('clamps a touch that left the bar', () => {
        expect(seekPosition(-20, 300, 200_000)).toBe(0);
        expect(seekPosition(900, 300, 200_000)).toBe(200_000);
    });
    it('does nothing without a width or a duration', () => {
        expect(seekPosition(10, 0, 200_000)).toBe(0);
        expect(seekPosition(10, 300, 0)).toBe(0);
    });
});

describe('fillFraction', () => {
    it('is the played part between 0 and 1', () => {
        expect(fillFraction(50_000, 200_000)).toBe(0.25);
        expect(fillFraction(500_000, 200_000)).toBe(1);
        expect(fillFraction(10, 0)).toBe(0);
    });
});

describe('formatRemaining', () => {
    it('writes the time left with a minus', () => {
        expect(formatRemaining(60_000, 200_000)).toBe('-2:20');
        expect(formatRemaining(200_000, 200_000)).toBe('-0:00');
    });
});
