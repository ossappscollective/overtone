import { describe, expect, it } from 'vitest';
import { sourceDrag, sourceStatus } from './sources';

describe('sourceDrag', () => {
    // the sources are the rows 4, 5 and 6 of the list
    it('turns list indices into source indices', () => {
        expect(sourceDrag(4, 3, 6, 4)).toEqual({ from: 2, to: 0 });
    });

    it('refuses a drag that starts or ends outside the sources, or goes nowhere', () => {
        expect(sourceDrag(4, 3, 3, 5)).toBeUndefined();
        expect(sourceDrag(4, 3, 5, 7)).toBeUndefined();
        expect(sourceDrag(4, 3, 5, 5)).toBeUndefined();
    });
});

describe('sourceStatus', () => {
    const input = { localSongs: 2418, tidalSignedIn: false, firstEnabled: 'local' as const };

    it('says what each source holds and which one plays first', () => {
        expect(sourceStatus('local', input)).toBe('2,418 songs · plays first');
        expect(sourceStatus('local', { ...input, localSongs: 1, firstEnabled: 'tidal' })).toBe('1 song');
        expect(sourceStatus('youtube', input)).toBe('Works without an account');
    });

    it('invites a signed out Tidal to sign in', () => {
        expect(sourceStatus('tidal', input)).toBe('Signed out · tap to sign in');
        expect(sourceStatus('tidal', { ...input, tidalSignedIn: true, firstEnabled: 'tidal' })).toBe('Signed in · plays first');
    });
});
