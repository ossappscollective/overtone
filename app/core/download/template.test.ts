import { describe, expect, it } from 'vitest';
import { DEFAULT_TEMPLATE, relativePath, sanitizeName, templateProblem, type TrackFields } from './template';

const fields: TrackFields = { artist: 'AC/DC', albumArtist: 'AC/DC', album: 'Back in Black', year: '1980', disc: 1, track: 3, title: 'Hells Bells', id: '42' };

describe('relativePath', () => {
    it('builds the default layout and keeps a slash in a value out of the folders', () => {
        expect(relativePath(DEFAULT_TEMPLATE, fields, 'm4a')).toBe('AC-DC/Back in Black/1-03 Hells Bells.m4a');
    });

    it('pads the track to the width of the token', () => {
        expect(relativePath('{track:3} {title}', fields, 'flac')).toBe('003 Hells Bells.flac');
    });

    it('falls back to the track artist when the album has none, and drops the brackets of an empty token', () => {
        const lonely = { ...fields, albumArtist: '', year: '' };
        expect(relativePath('{albumArtist}/{album} ({year})/{title}', lonely, 'mp3')).toBe('AC-DC/Back in Black/Hells Bells.mp3');
    });

    it('falls back to the default template when the given one is broken', () => {
        expect(relativePath('{nope}', fields, 'flac')).toBe('AC-DC/Back in Black/1-03 Hells Bells.flac');
    });

    it('cannot be walked out of the library by a hostile title', () => {
        const path = relativePath('{artist}/{title}', { ...fields, artist: '..', title: '../../etc/passwd' }, 'm4a');
        expect(path.split('/')).not.toContain('..');
        expect(path.startsWith('/')).toBe(false);
    });

    it('truncates a long title in bytes and keeps the extension', () => {
        const path = relativePath('{title}', { ...fields, title: 'é'.repeat(300) }, 'flac');
        expect(new TextEncoder().encode(path).length).toBeLessThanOrEqual(200);
        expect(path.endsWith('.flac')).toBe(true);
    });
});

describe('templateProblem', () => {
    it('names what is wrong', () => {
        expect(templateProblem('')?.problem).toBe('empty');
        expect(templateProblem('/{title}')?.problem).toBe('notRelative');
        expect(templateProblem('{title')?.problem).toBe('unbalancedBrace');
        expect(templateProblem('{bogus}/{title}')).toEqual({ problem: 'unknownToken', token: 'bogus' });
        expect(templateProblem('{artist}')?.problem).toBe('noTitle');
        expect(templateProblem('{artist}//{title}')?.problem).toBe('emptyFolder');
        expect(templateProblem(DEFAULT_TEMPLATE)).toBeUndefined();
    });
});

describe('sanitizeName', () => {
    it('removes what file systems refuse', () => {
        expect(sanitizeName('  .Why? <Not>: "this" | that*  ')).toBe("Why Not - 'this' - that");
    });
});
