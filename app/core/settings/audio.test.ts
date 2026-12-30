import { describe, expect, it } from 'vitest';
import { DEFAULT_STREAM_QUALITY, clampCrossfade, crossfadeLabel, optionOf, parseStreamQuality, qualityOptions, tierFor, withTier } from './audio';

describe('stream quality', () => {
    it('falls back to the defaults for nothing, garbage and a tier the source does not offer', () => {
        expect(parseStreamQuality(undefined)).toEqual(DEFAULT_STREAM_QUALITY);
        expect(parseStreamQuality('not json')).toEqual(DEFAULT_STREAM_QUALITY);
        // YouTube has no `max`: that choice is dropped, the others are kept
        const parsed = parseStreamQuality(JSON.stringify({ tidal: { wifi: 'low' }, youtube: { wifi: 'max', mobile: 'low' } }));
        expect(parsed.tidal).toEqual({ wifi: 'low', mobile: DEFAULT_STREAM_QUALITY.tidal.mobile });
        expect(parsed.youtube).toEqual({ wifi: DEFAULT_STREAM_QUALITY.youtube.wifi, mobile: 'low' });
    });

    it('changes one choice and leaves the rest', () => {
        const next = withTier(DEFAULT_STREAM_QUALITY, 'tidal', 'mobile', 'low');
        expect(tierFor(next, 'tidal', 'mobile')).toBe('low');
        expect(tierFor(next, 'tidal', 'wifi')).toBe(DEFAULT_STREAM_QUALITY.tidal.wifi);
        expect(DEFAULT_STREAM_QUALITY.tidal.mobile).not.toBe('low');
    });

    it('shows a stored tier the source does not offer as the closest one below', () => {
        expect(optionOf('youtube', 'max').tier).toBe('high');
        expect(optionOf('tidal', 'atmos').tier).toBe('max');
        expect(qualityOptions('tidal').map((option) => option.tier)).toEqual(['max', 'high', 'medium', 'low']);
    });
});

describe('crossfade', () => {
    it('stays between 0 and 12 whole seconds', () => {
        expect([clampCrossfade(-3), clampCrossfade(4.4), clampCrossfade(99), clampCrossfade(Number.NaN)]).toEqual([0, 4, 12, 0]);
    });

    it('reads Off at zero', () => {
        expect([crossfadeLabel(0), crossfadeLabel(4)]).toEqual(['Off', '4 s']);
    });
});
