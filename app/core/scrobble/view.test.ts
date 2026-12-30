import { describe, expect, it } from 'vitest';
import { checkedText, lastSubmissionText, maskedToken, pendingText, serverName, settingsUrl, tokenFailureText } from './view';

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

describe('token and server lines', () => {
    it('shows only the last four characters of a token', () => {
        expect(maskedToken('4f2a')).toBe('•••• 4f2a');
        expect(maskedToken('')).toBe('Not set');
    });

    it('says when the token was last checked', () => {
        expect(checkedText(undefined, NOW)).toBe('not checked yet');
        expect(checkedText(NOW - 2 * 60_000, NOW)).toBe('checked 2 min ago');
        expect(checkedText(NOW - 10_000, NOW)).toBe('checked just now');
    });

    it('names the server by its host', () => {
        expect(serverName('https://api.listenbrainz.org/1')).toBe('listenbrainz.org');
        expect(serverName('http://192.168.1.5:8100/1')).toBe('192.168.1.5:8100');
        expect(serverName('https://lb.example.com/apis/listenbrainz/1')).toBe('lb.example.com');
    });
});

describe('tokenFailureText', () => {
    it('says what the server answered and what to try', () => {
        expect(tokenFailureText({ kind: 'invalid', message: 'Token invalid.' }, 'listenbrainz.org')).toBe('listenbrainz.org rejected this token (Token invalid). Check it in your profile settings, then paste it again.');
    });

    it('blames the address when the server cannot be reached', () => {
        expect(tokenFailureText({ kind: 'unreachable', message: 'Unable to resolve host' }, 'lb.example.com')).toBe('Could not reach lb.example.com (Unable to resolve host). Check the server address and your connection.');
    });

    it('keeps an address problem as it is', () => {
        expect(tokenFailureText({ kind: 'invalid', message: 'The server address must start with http:// or https://' }, 'x', true)).toBe('The server address must start with http:// or https://');
    });
});

describe('settingsUrl', () => {
    it('is the page of the web site where the user token is shown', () => {
        expect(settingsUrl('https://api.listenbrainz.org/1')).toBe('https://listenbrainz.org/settings/');
        expect(settingsUrl('http://192.168.1.5:8100/1')).toBe('http://192.168.1.5:8100/settings/');
        expect(settingsUrl('https://lb.example.com/apis/listenbrainz/1')).toBe('https://lb.example.com/settings/');
    });
});
