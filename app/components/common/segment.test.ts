import { describe, expect, it } from 'vitest';
import { segmentClass, segmentOf } from './segment';

describe('segmentOf', () => {
    it('marks the ends of a group', () => {
        expect([0, 1, 2].map((index) => segmentOf(index, 3))).toEqual(['first', 'middle', 'last']);
    });
    it('a group of one is one rounded segment', () => {
        expect(segmentOf(0, 1)).toBe('only');
        expect(segmentOf(0, 0)).toBe('only');
    });
});

describe('segmentClass', () => {
    it('is empty for a row outside a group', () => {
        expect(segmentClass(undefined)).toBe('');
        expect(segmentClass('last')).toBe('mpSegment mpSegmentLast');
    });
});
