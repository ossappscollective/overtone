import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LoginAttempt } from './loginAttempt';

describe('LoginAttempt', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('resolves with the callback url', async () => {
        const attempt = new LoginAttempt('verifier', 1000);
        expect(attempt.receive('tidal://login/auth?code=XYZ')).toBe(true);
        await expect(attempt.result).resolves.toBe('tidal://login/auth?code=XYZ');
    });

    it('ignores urls that are not the login callback and keeps waiting', async () => {
        const attempt = new LoginAttempt('verifier', 1000);
        expect(attempt.receive('tidal://track/123')).toBe(false);
        expect(attempt.receive('https://example.com/?code=1')).toBe(false);
        expect(attempt.receive('TIDAL://login/auth?code=XYZ')).toBe(true);
        await expect(attempt.result).resolves.toContain('code=XYZ');
    });

    it('takes only the first callback', () => {
        const attempt = new LoginAttempt('verifier', 1000);
        expect(attempt.receive('tidal://login/auth?code=A')).toBe(true);
        expect(attempt.receive('tidal://login/auth?code=B')).toBe(false);
    });

    it('times out', async () => {
        const attempt = new LoginAttempt('verifier', 1000);
        const outcome = expect(attempt.result).rejects.toMatchObject({ code: 'timeout' });
        await vi.advanceTimersByTimeAsync(1001);
        await outcome;
        expect(attempt.receive('tidal://login/auth?code=late')).toBe(false);
    });

    it('is cancelled on request', async () => {
        const attempt = new LoginAttempt('verifier', 1000);
        attempt.cancel();
        await expect(attempt.result).rejects.toMatchObject({ code: 'cancelled' });
        expect(attempt.receive('tidal://login/auth?code=late')).toBe(false);
    });
});
