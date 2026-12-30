import { describe, expect, it } from 'vitest';
import { DEFAULT_VIDEO_QUALITY, VIDEO_QUALITIES, parseVideoQuality, videoQualityLabel } from './quality';

describe('parseVideoQuality', () => {
    it('keeps a known value', () => {
        expect(parseVideoQuality('LOW')).toBe('LOW');
        expect(parseVideoQuality('MEDIUM')).toBe('MEDIUM');
        expect(parseVideoQuality('HIGH')).toBe('HIGH');
    });

    it('falls back to HIGH for nothing stored or something unknown', () => {
        expect(DEFAULT_VIDEO_QUALITY).toBe('HIGH');
        expect(parseVideoQuality('')).toBe('HIGH');
        expect(parseVideoQuality('high')).toBe('HIGH');
        expect(parseVideoQuality('AUDIO_ONLY')).toBe('HIGH');
    });
});

describe('VIDEO_QUALITIES', () => {
    it('lists the three choices best first, each with a label', () => {
        expect(VIDEO_QUALITIES.map((option) => option.value)).toEqual(['HIGH', 'MEDIUM', 'LOW']);
        expect(VIDEO_QUALITIES.every((option) => option.label.length > 0)).toBe(true);
    });
});

describe('videoQualityLabel', () => {
    it('names the quality for a button', () => {
        expect(videoQualityLabel('HIGH')).toBe('High');
        expect(videoQualityLabel('LOW')).toBe('Low');
    });
});
