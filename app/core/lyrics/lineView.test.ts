import { describe, expect, it } from 'vitest';
import { lineLook, lineProgress, lineSpans, sungCharacters, sungLength } from './lineView';
import { parseLrc, parsePlain } from './lrc';

const lines = parseLrc('[00:10.00]one\n[00:20.00]two\n[00:40.00]three');

describe('lineProgress', () => {
    it('is before the first line until it starts', () => {
        expect(lineProgress(lines, 3_000)).toEqual({ index: -1, progress: 0 });
    });

    it('tells how far the current line is, between its start and the start of the next', () => {
        expect(lineProgress(lines, 10_000)).toEqual({ index: 0, progress: 0 });
        expect(lineProgress(lines, 15_000)).toEqual({ index: 0, progress: 0.5 });
        expect(lineProgress(lines, 30_000)).toEqual({ index: 1, progress: 0.5 });
    });

    it('gives the last line a few seconds, then holds it sung', () => {
        expect(lineProgress(lines, 42_000).progress).toBeCloseTo(0.5);
        expect(lineProgress(lines, 90_000)).toEqual({ index: 2, progress: 1 });
    });

    it('has no current line in plain lyrics or without lines', () => {
        expect(lineProgress(parsePlain('a\nb'), 5_000)).toEqual({ index: -1, progress: 0 });
        expect(lineProgress([], 5_000)).toEqual({ index: -1, progress: 0 });
    });
});

describe('lineLook', () => {
    it('shows the current line fully and fades the others with their distance', () => {
        expect(lineLook(0)).toEqual({ opacity: 1, blur: 0 });
        const [near, far, farther] = [lineLook(1), lineLook(2), lineLook(5)];
        expect(near.opacity).toBe(0.32);
        expect(far.opacity).toBeLessThan(near.opacity);
        expect(farther.opacity).toBeLessThan(far.opacity);
        expect(farther.opacity).toBeGreaterThan(0);
    });

    it('blurs 1.5 per line of distance up to 4, in both directions of the song', () => {
        expect(lineLook(1).blur).toBe(1.5);
        expect(lineLook(2).blur).toBe(3);
        expect(lineLook(3).blur).toBe(4);
        expect(lineLook(-3)).toEqual(lineLook(3));
    });

    it('is the same everywhere in an unsynced lyric (no line is current)', () => {
        expect(lineLook(undefined)).toEqual({ opacity: 0.85, blur: 0 });
    });
});

describe('sungLength', () => {
    it('counts the characters up to the end of the word being sung, so the highlight never cuts a word', () => {
        expect(sungLength('Salt on the rail', 0)).toBe('Salt'.length);
        expect(sungLength('Salt on the rail', 0.24)).toBe('Salt'.length);
        expect(sungLength('Salt on the rail', 1)).toBe('Salt on the rail'.length);
    });

    it('lights a word when its share of the line starts, not halfway through it', () => {
        expect(sungLength('Salt on the rail', 0.25)).toBe('Salt on'.length);
        expect(sungLength('Salt on the rail', 0.5)).toBe('Salt on the'.length);
        expect(sungLength('Salt on the rail', 0.75)).toBe('Salt on the rail'.length);
    });

    it('is nothing for an empty line', () => {
        expect(sungLength('', 0.8)).toBe(0);
    });
});

describe('sungCharacters', () => {
    const line = { text: 'Last night I had', timeMs: 1000, words: [{ text: 'Last ', timeMs: 1000 }, { text: 'night ', timeMs: 1500 }, { text: 'I ', timeMs: 2500 }, { text: 'had', timeMs: 2600 }] };

    it('follows the time of each word when the line has them', () => {
        expect(sungCharacters(line, 1000, 0)).toBe('Last'.length);
        expect(sungCharacters(line, 1499, 0.9)).toBe('Last'.length);
        expect(sungCharacters(line, 1500, 0)).toBe('Last night'.length);
        expect(sungCharacters(line, 2600, 0)).toBe('Last night I had'.length);
        expect(sungCharacters(line, 900, 0)).toBe('Last'.length);
    });

    it('spreads the words over the line when it has no word times, or its words are not its text', () => {
        expect(sungCharacters({ text: 'Salt on the rail', timeMs: 0 }, 0, 0.5)).toBe('Salt on the'.length);
        expect(sungCharacters({ ...line, text: 'something else' }, 2600, 0.4)).toBe('something'.length);
    });
});

describe('lineSpans', () => {
    it('is one span in the text colour for a line that is not being sung', () => {
        expect(lineSpans('hello world', 0, '#111111', '#999999')).toEqual([{ text: 'hello world', color: '#111111' }]);
    });

    it('splits the line in what is sung and what is left', () => {
        expect(lineSpans('hello world', 5, '#111111', '#999999')).toEqual([
            { text: 'hello', color: '#111111' },
            { text: ' world', color: '#999999' }
        ]);
    });

    it('is a single sung span once the whole line is sung', () => {
        expect(lineSpans('hello', 5, '#111111', '#999999')).toEqual([{ text: 'hello', color: '#111111' }]);
    });
});
