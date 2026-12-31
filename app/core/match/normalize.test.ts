import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { artistKey, coreTitle, foldText, normalizeIsrc, normalizeUpc, splitVersion } from './normalize';
import { looselyMatches, textSimilarity } from './similarity';

describe('foldText', () => {
    it('folds accents, case, punctuation and ampersands', () => {
        expect(foldText('Beyoncé & Jay-Z!')).toBe('beyonce and jay z');
    });

    it('keeps non-latin letters', () => {
        expect(foldText('東京 ブギウギ')).toBe('東京 ブギウギ');
        expect(foldText('Привет, мир!')).toBe('привет мир');
        expect(foldText('مرحبا — العالم')).toBe('مرحبا العالم');
    });

    it('turns symbols, quotes, dashes and emoji into spaces and keeps digits', () => {
        expect(foldText('“Don’t” — stop… ¡ya! «oui» 🎵 (7 Rings) 100%')).toBe('don t stop ya oui 7 rings 100');
        expect(foldText('東京、ブギ。ウギ')).toBe('東京 ブギ ウギ');
    });

    // the iOS JavaScript engine has no ICU: `normalize()` returns its input and `\p{L}` is a syntax error
    it('folds accents without String.normalize', () => {
        const spy = vi.spyOn(String.prototype, 'normalize').mockImplementation(function (this: string) {
            return String(this);
        });
        try {
            expect(foldText('Beyoncé & Jay-Z!')).toBe('beyonce and jay z');
            expect(foldText('Mötley Crüe — Ångström Łódź')).toBe('motley crue angstrom lodz');
        } finally {
            spy.mockRestore();
        }
    });

    it('does not use unicode property escapes, which the iOS engine rejects at load', () => {
        expect(readFileSync(new URL('./normalize.ts', import.meta.url), 'utf8')).not.toMatch(/\\p\{/);
    });
});

describe('coreTitle', () => {
    it.each([
        ['Time (2011 Remaster)', 'time'],
        ['Time - Remastered 2011', 'time'],
        ['Time [Deluxe Edition]', 'time'],
        ['Time (feat. Someone)', 'time'],
        ['Time feat. Someone', 'time'],
        ['Time (Explicit)', 'time'],
        ['Time - Single', 'time'],
        ['Time (Mono Version)', 'time']
    ])('strips edition text from %s', (title, expected) => {
        expect(coreTitle(title)).toBe(expected);
    });

    it.each([['Time (Live at Wembley)'], ['Time (Acoustic)'], ['Time (Club Remix)'], ['Time (Instrumental)'], ['Stay (With You)']])('keeps what makes %s another recording', (title) => {
        expect(coreTitle(title)).not.toBe('time');
        expect(coreTitle(title).startsWith('time') || title.startsWith('Stay')).toBe(true);
    });

    it('keeps the edition text for display', () => {
        expect(splitVersion('Time - Remastered 2011')).toEqual({ core: 'Time', version: 'Remastered 2011' });
    });

    it('never returns an empty core', () => {
        expect(splitVersion('(Remastered)').core).toBe('(Remastered)');
    });
});

describe('identifiers', () => {
    it('accepts only 12 character ISRCs, in any dash style', () => {
        expect(normalizeIsrc('us-rc1-76-07839')).toBe('USRC17607839');
        expect(normalizeIsrc('nope')).toBeUndefined();
    });

    it('drops leading zeros of UPCs', () => {
        expect(normalizeUpc('0602547123456')).toBe('602547123456');
        expect(normalizeUpc('12')).toBeUndefined();
    });

    it('ignores a leading "the" in artist keys', () => {
        expect(artistKey('The Beatles')).toBe(artistKey('Beatles'));
    });
});

describe('similarity', () => {
    it('matches credit suffixes and word order loosely', () => {
        expect(looselyMatches('Daft Punk', 'Punk Daft')).toBe(true);
        expect(looselyMatches('Daft Punk', 'Daft Punk Official')).toBe(true);
        expect(looselyMatches('Daft Punk', 'Justice')).toBe(false);
    });

    it('scores identical text 1 and unrelated text low', () => {
        expect(textSimilarity('Get Lucky', 'get lucky')).toBe(1);
        expect(textSimilarity('Get Lucky', 'Around the World')).toBeLessThan(0.4);
    });
});
