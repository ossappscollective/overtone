import { describe, expect, it } from 'vitest';
import { DEFAULT_NAMING, SAMPLE_FIELDS, insertToken, kindOfDownload, parseNaming, previewOf, problemText, templateOf, withTemplate } from './naming';
import { relativePath, templateProblem } from './template';

describe('default templates', () => {
    it('are all valid and give one library path per song, wherever it was downloaded from', () => {
        for (const layout of ['library', 'flat'] as const) {
            for (const kind of ['album', 'playlist', 'single'] as const) {
                expect(templateProblem(DEFAULT_NAMING.templates[layout][kind]), `${layout} ${kind}`).toBeUndefined();
            }
        }
        const { library } = DEFAULT_NAMING.templates;
        expect(library.album).toBe(library.single);
        expect(relativePath(library.album, SAMPLE_FIELDS, 'flac')).toBe('Daft Punk/Discovery/1-03 Digital Love.flac');
    });

    it('put a playlist in its own folder and a flat single in the root', () => {
        expect(relativePath(DEFAULT_NAMING.templates.library.playlist, SAMPLE_FIELDS, 'flac')).toMatch(/^Road trip\/04 /);
        expect(relativePath(DEFAULT_NAMING.templates.flat.single, SAMPLE_FIELDS, 'flac')).toBe('Daft Punk - Digital Love.flac');
    });
});

describe('{playlist} and {index}', () => {
    it('fill from the download context, and a song with none leaves them empty', () => {
        expect(relativePath('{playlist}/{index:3} {title}', SAMPLE_FIELDS, 'm4a')).toBe('Road trip/004 Digital Love.m4a');
        expect(relativePath('{playlist}/{title}', { ...SAMPLE_FIELDS, playlist: undefined }, 'm4a')).toBe('Digital Love.m4a');
    });
});

describe('templateOf and withTemplate', () => {
    it('reads the template of the layout in use', () => {
        expect(templateOf({ ...DEFAULT_NAMING, layout: 'flat' }, 'single')).toBe('{artist} - {title}');
    });

    it('changes one template and nothing else', () => {
        const next = withTemplate(DEFAULT_NAMING, 'flat', 'album', '{album}/{title}');
        expect(next.templates.flat.album).toBe('{album}/{title}');
        expect(next.templates.flat.single).toBe(DEFAULT_NAMING.templates.flat.single);
        expect(DEFAULT_NAMING.templates.flat.album).not.toBe('{album}/{title}');
    });
});

describe('parseNaming', () => {
    it('falls back to the defaults for nothing, garbage or a broken template', () => {
        expect(parseNaming(undefined)).toEqual(DEFAULT_NAMING);
        expect(parseNaming('{nope')).toEqual(DEFAULT_NAMING);
        const broken = JSON.stringify({ layout: 'flat', templates: { flat: { album: '{unknown}', single: '{title}' } } });
        const parsed = parseNaming(broken);
        expect(parsed.layout).toBe('flat');
        expect(parsed.templates.flat.album).toBe(DEFAULT_NAMING.templates.flat.album);
        expect(parsed.templates.flat.single).toBe('{title}');
    });

    it('seeds the library templates from the single template of an older version', () => {
        const parsed = parseNaming(undefined, '{artist} - {title}');
        expect(parsed.templates.library.album).toBe('{artist} - {title}');
        expect(parsed.templates.library.single).toBe('{artist} - {title}');
        expect(parsed.templates.flat).toEqual(DEFAULT_NAMING.templates.flat);
    });
});

describe('previewOf', () => {
    it('shows the path of the sample song, and says nothing for a broken template', () => {
        expect(previewOf('{artist} - {title}', 'flac')).toBe('Daft Punk - Digital Love.flac');
        expect(previewOf('{nope}', 'flac')).toBeUndefined();
    });
});

describe('problemText', () => {
    it('names the token that is wrong', () => {
        expect(problemText(templateProblem('{nope}/{title}'))).toBe('{nope} is not a known token.');
        expect(problemText(templateProblem(''))).toBe('The template is empty.');
        expect(problemText(templateProblem('{artist}/{title}'))).toBeUndefined();
    });
});

describe('insertToken', () => {
    it('adds the token at the end', () => {
        expect(insertToken('{artist}', 'title')).toBe('{artist}{title}');
        expect(insertToken('', 'album')).toBe('{album}');
    });
});

describe('kindOfDownload', () => {
    it('is the context when there is one, a single for one track and an album for several', () => {
        expect(kindOfDownload({ kind: 'playlist', playlist: 'Road trip' }, 12)).toBe('playlist');
        expect(kindOfDownload(undefined, 1)).toBe('single');
        expect(kindOfDownload(undefined, 11)).toBe('album');
    });
});
