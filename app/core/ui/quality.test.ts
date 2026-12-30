import { describe, expect, it } from 'vitest';
import { formatDuration, qualityLabel } from './quality';

describe('qualityLabel', () => {
    it('names a lossless file with its depth and rate', () => {
        expect(qualityLabel({ codec: 'flac', bitDepth: 24, sampleRateHz: 96000 })).toBe('FLAC 24/96');
        expect(qualityLabel({ codec: 'FLAC', bitDepth: 16, sampleRateHz: 44100 })).toBe('FLAC 16/44.1');
    });
    it('names a lossy file with its bitrate', () => {
        expect(qualityLabel({ codec: 'aac', bitrateKbps: 256 })).toBe('AAC 256');
        expect(qualityLabel({ codec: 'opus', bitrateKbps: 160 })).toBe('Opus 160');
    });
    it('says Atmos for the atmos tier', () => {
        expect(qualityLabel({ tier: 'atmos' })).toBe('Atmos');
    });
    it('falls back to the tier, then to nothing', () => {
        expect(qualityLabel({ tier: 'max' })).toBe('Max');
        expect(qualityLabel(undefined)).toBeUndefined();
        expect(qualityLabel({})).toBeUndefined();
    });
});

describe('formatDuration', () => {
    it('formats minutes and seconds, with hours when needed', () => {
        expect(formatDuration(0)).toBe('0:00');
        expect(formatDuration(65_000)).toBe('1:05');
        expect(formatDuration(3_725_000)).toBe('1:02:05');
    });
});
