import { describe, expect, it } from 'vitest';
import { lastSubmissionText, pendingText } from './view';

const NOW = 1_700_000_000_000;

describe('scrobble status text', () => {
    it('says nothing was submitted yet', () => {
        expect(lastSubmissionText({ pending: 0 }, NOW)).toBe('Nothing submitted yet');
    });

    it('counts the listens and how long ago', () => {
        expect(lastSubmissionText({ pending: 0, lastAt: NOW - 30_000, lastCount: 1 }, NOW)).toBe('1 listen submitted just now');
        expect(lastSubmissionText({ pending: 0, lastAt: NOW - 5 * 60_000, lastCount: 3 }, NOW)).toBe('3 listens submitted 5 min ago');
        expect(lastSubmissionText({ pending: 0, lastAt: NOW - 3 * 3_600_000, lastCount: 2 }, NOW)).toBe('2 listens submitted 3 h ago');
        expect(lastSubmissionText({ pending: 0, lastAt: NOW - 50 * 3_600_000, lastCount: 2 }, NOW)).toBe('2 listens submitted 2 days ago');
    });

    it('puts a failure first', () => {
        expect(lastSubmissionText({ pending: 2, lastAt: NOW - 60_000, lastCount: 1, lastError: 'offline' }, NOW)).toBe('Failed: offline');
    });

    it('counts what waits', () => {
        expect(pendingText(0)).toBe('Nothing waiting');
        expect(pendingText(1)).toBe('1 listen waiting');
        expect(pendingText(12)).toBe('12 listens waiting');
    });
});
