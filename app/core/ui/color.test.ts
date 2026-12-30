import { describe, expect, it } from 'vitest';
import { blendHex, contrastRatio, readableOn, withAlpha } from './color';

describe('blendHex', () => {
    it('keeps the base at ratio 0 and takes the other at ratio 1', () => {
        expect(blendHex('#000000', '#FFFFFF', 0)).toBe('#000000');
        expect(blendHex('#000000', '#FFFFFF', 1)).toBe('#FFFFFF');
    });
    it('mixes the channels', () => {
        expect(blendHex('#0E0E14', '#FF0000', 0.14)).toBe('#300C11');
    });
});

describe('contrastRatio', () => {
    it('is 21 for black on white and 1 for the same colour', () => {
        expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
        expect(contrastRatio('#336699', '#336699')).toBeCloseTo(1, 5);
    });
});

describe('readableOn', () => {
    it('picks the first candidate that reaches 4.5, else the best one', () => {
        expect(readableOn('#101010', ['#E8E6F2', '#14131C'])).toBe('#E8E6F2');
        expect(readableOn('#F0F0F0', ['#E8E6F2', '#14131C'])).toBe('#14131C');
        expect(readableOn('#808080', ['#777777', '#999999'])).toBe('#999999');
    });
});

describe('withAlpha', () => {
    it('puts the opacity first, the way a view reads an 8 digit hex colour', () => {
        expect(withAlpha('#0E0E14', 1)).toBe('#FF0E0E14');
        expect(withAlpha('#0E0E14', 0.5)).toBe('#800E0E14');
        expect(withAlpha('#ffffff', 0)).toBe('#00FFFFFF');
    });
});
