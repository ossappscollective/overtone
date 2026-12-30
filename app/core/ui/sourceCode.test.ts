import { describe, expect, it } from 'vitest';
import { parseSourceCode, toSourceCode } from './sourceCode';

describe('parseSourceCode', () => {
    it('reads UPPERCASE as the source that plays and lowercase as a fallback', () => {
        expect(parseSourceCode('Ty')).toEqual([
            { source: 'tidal', plays: true },
            { source: 'youtube', plays: false }
        ]);
        expect(parseSourceCode('yT')).toEqual([
            { source: 'youtube', plays: false },
            { source: 'tidal', plays: true }
        ]);
    });
    it('knows the three letters and skips the others', () => {
        expect(parseSourceCode('L')).toEqual([{ source: 'local', plays: true }]);
        expect(parseSourceCode('x?Y').map((badge) => badge.source)).toEqual(['youtube']);
        expect(parseSourceCode('')).toEqual([]);
    });
});

describe('toSourceCode', () => {
    it('writes the refs of a track, the playing source in capitals', () => {
        const refs = [{ source: 'tidal' }, { source: 'youtube' }] as never;
        expect(toSourceCode(refs, 'tidal')).toBe('Ty');
        expect(toSourceCode(refs, 'youtube')).toBe('tY');
    });
    it('plays the first ref when none is given', () => {
        expect(toSourceCode([{ source: 'local' }, { source: 'tidal' }] as never)).toBe('Lt');
    });
    it('writes a source once when an item has several refs of it (badges are keyed by source)', () => {
        expect(toSourceCode([{ source: 'youtube' }, { source: 'youtube' }, { source: 'tidal' }] as never)).toBe('Yt');
    });
});
