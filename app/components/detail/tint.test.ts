import { describe, expect, it } from 'vitest';
import { tintGradient } from './tint';

describe('tintGradient', () => {
    it('fades the cover colour at the strength of the token to the page colour', () => {
        expect(tintGradient('#000000', '#ff0000', 0.5)).toBe('linear-gradient(to bottom, #800000, #000000)');
    });

    it('is flat when there is no cover colour yet', () => {
        expect(tintGradient('#0e0e14', undefined, 0.55)).toBe('linear-gradient(to bottom, #0e0e14, #0e0e14)');
    });
});
