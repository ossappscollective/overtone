import { describe, expect, it } from 'vitest';
import { downloadedCopyPlays } from './policy';

describe('downloadedCopyPlays', () => {
    it('plays a stereo download whatever the quality', () => {
        expect(downloadedCopyPlays('high', false, 'low')).toBe(true);
        expect(downloadedCopyPlays(undefined, false, 'low')).toBe(true);
    });

    it('plays a downloaded Atmos file from High up', () => {
        expect(downloadedCopyPlays('atmos', false, 'high')).toBe(true);
        expect(downloadedCopyPlays('atmos', false, 'max')).toBe(true);
    });

    it('leaves an Atmos file on disk and streams when the quality is below High', () => {
        expect(downloadedCopyPlays('atmos', false, 'medium')).toBe(false);
        expect(downloadedCopyPlays('atmos', false, 'low')).toBe(false);
    });

    it('plays it anyway when "Always play downloaded Atmos files" is on', () => {
        expect(downloadedCopyPlays('atmos', true, 'low')).toBe(true);
    });
});
