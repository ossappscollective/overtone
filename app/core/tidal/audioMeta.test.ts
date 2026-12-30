import { describe, expect, it } from 'vitest';
import { audioMetaLine, camelotKey, keyLabel } from './audioMeta';

describe('camelotKey', () => {
    it('converts the key of Tidal to the Camelot wheel', () => {
        expect(camelotKey('A', 'MINOR')).toBe('8A');
        expect(camelotKey('C', 'MAJOR')).toBe('8B');
        expect(camelotKey('F#', 'MINOR')).toBe('11A');
    });

    it('reads flats as their sharp neighbour and ignores the case', () => {
        expect(camelotKey('Eb', 'major')).toBe('5B');
        expect(camelotKey(' bb ', 'minor')).toBe('3A');
    });

    it('answers a dash when the key or the scale is unknown', () => {
        expect(camelotKey(undefined, 'MINOR')).toBe('-');
        expect(camelotKey('A', undefined)).toBe('-');
        expect(camelotKey('H', 'MINOR')).toBe('-');
    });
});

describe('keyLabel', () => {
    it('shows the Camelot code or the musical name', () => {
        expect(keyLabel('A', 'MINOR', true)).toBe('8A');
        expect(keyLabel('A', 'MINOR', false)).toBe('Am');
        expect(keyLabel('f#', 'MAJOR', false)).toBe('F♯');
        expect(keyLabel('Bb', 'MINOR', false)).toBe('B♭m');
    });

    it('falls back to the Camelot dash when the name is not known', () => {
        expect(keyLabel(undefined, undefined, false)).toBe('-');
    });
});

describe('audioMetaLine', () => {
    it('joins what Tidal knows', () => {
        expect(audioMetaLine({ bpm: 124, key: 'A', keyScale: 'MINOR' }, true)).toBe('124 BPM · 8A');
        expect(audioMetaLine({ bpm: 124 }, true)).toBe('124 BPM');
        expect(audioMetaLine({ key: 'A', keyScale: 'MINOR' }, false)).toBe('Am');
    });

    it('is empty when nothing is known, or the bpm is zero', () => {
        expect(audioMetaLine(undefined, true)).toBe('');
        expect(audioMetaLine({ bpm: 0 }, true)).toBe('');
    });
});
