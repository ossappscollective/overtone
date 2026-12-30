import { DEFAULT_TEMPLATE, type TemplateProblem, type TrackFields, relativePath, templateProblem } from './template';

// How downloaded files are named: one template per kind of download (an album, a playlist, a single song) in each of two layouts. TidalSwift's library keeps one path per song whatever list it came
// from, so the `library` defaults agree for album and single; `flat` is TidalSwift's download folder, where a playlist gets a folder and a lone song is `artist - title`.

export type NamingKind = 'album' | 'playlist' | 'single';
export type NamingLayout = 'library' | 'flat';

export const NAMING_KINDS: readonly { id: NamingKind; label: string; summary: string }[] = [
    { id: 'album', label: 'Albums', summary: 'Downloaded from an album page' },
    { id: 'playlist', label: 'Playlists', summary: 'Downloaded from a playlist; {playlist} and {index} are set' },
    { id: 'single', label: 'Single songs', summary: 'One song downloaded from its menu' }
];

export const NAMING_LAYOUTS: readonly { value: NamingLayout; label: string }[] = [
    { value: 'library', label: 'Library' },
    { value: 'flat', label: 'Flat' }
];

export interface NamingSettings {
    layout: NamingLayout;
    templates: Record<NamingLayout, Record<NamingKind, string>>;
}

export const DEFAULT_NAMING: NamingSettings = {
    layout: 'library',
    templates: {
        library: { album: DEFAULT_TEMPLATE, playlist: '{playlist}/{index} {artist} - {title}', single: DEFAULT_TEMPLATE },
        flat: { album: '{artist} - {album} - {track} {title}', playlist: '{playlist}/{index} {artist} - {title}', single: '{artist} - {title}' }
    }
};

/** What a download was started from. Absent: one track is a single, several are an album. */
export interface DownloadContext {
    kind: 'album' | 'playlist';
    playlist?: string;
}

export const SAMPLE_FIELDS: TrackFields = { artist: 'Daft Punk', albumArtist: 'Daft Punk', album: 'Discovery', year: '2001', disc: 1, track: 3, title: 'Digital Love', id: '1207', playlist: 'Road trip', index: 4 };

export const TEMPLATE_PRESETS: readonly { label: string; template: string }[] = [
    { label: 'Artist / Album / Disc-Track Title', template: DEFAULT_TEMPLATE },
    { label: 'Artist / Album / Track - Title', template: '{artist}/{album}/{track} - {title}' },
    { label: 'Artist - Album / Track - Title', template: '{artist} - {album}/{track} - {title}' },
    { label: 'Album Artist / Album (Year) / Disc-Track Title', template: '{albumArtist}/{album} ({year})/{disc}-{track} {title}' },
    { label: 'Artist - Title', template: '{artist} - {title}' }
];

export function templateOf(naming: NamingSettings, kind: NamingKind): string {
    return naming.templates[naming.layout][kind];
}

export function withTemplate(naming: NamingSettings, layout: NamingLayout, kind: NamingKind, template: string): NamingSettings {
    return { ...naming, templates: { ...naming.templates, [layout]: { ...naming.templates[layout], [kind]: template } } };
}

export function kindOfDownload(context: DownloadContext | undefined, trackCount: number): NamingKind {
    return context?.kind ?? (trackCount === 1 ? 'single' : 'album');
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

/**
 * The saved naming. A template that is missing or no longer valid gives its default back, field by field. `legacyTemplate` is the single template of older versions: it seeds the library layout,
 * which is what that template was.
 */
export function parseNaming(text: string | undefined, legacyTemplate?: string): NamingSettings {
    let stored: unknown;
    try {
        stored = text ? JSON.parse(text) : undefined;
    } catch {
        stored = undefined;
    }
    const seed = legacyTemplate && !templateProblem(legacyTemplate) ? legacyTemplate : undefined;
    const storedTemplates = isRecord(stored) && isRecord(stored.templates) ? stored.templates : {};
    const pick = (layout: NamingLayout, kind: NamingKind): string => {
        const layoutValue = storedTemplates[layout];
        const value = isRecord(layoutValue) ? layoutValue[kind] : undefined;
        if (typeof value === 'string' && !templateProblem(value)) {
            return value;
        }
        return layout === 'library' && kind !== 'playlist' && seed ? seed : DEFAULT_NAMING.templates[layout][kind];
    };
    return {
        layout: isRecord(stored) && (stored.layout === 'library' || stored.layout === 'flat') ? stored.layout : DEFAULT_NAMING.layout,
        templates: {
            library: { album: pick('library', 'album'), playlist: pick('library', 'playlist'), single: pick('library', 'single') },
            flat: { album: pick('flat', 'album'), playlist: pick('flat', 'playlist'), single: pick('flat', 'single') }
        }
    };
}

/** The path the sample song would get; undefined for a template that cannot be used. */
export function previewOf(template: string, extension: string): string | undefined {
    return templateProblem(template) ? undefined : relativePath(template, SAMPLE_FIELDS, extension);
}

export function problemText(problem: { problem: TemplateProblem; token?: string } | undefined): string | undefined {
    switch (problem?.problem) {
        case undefined:
            return undefined;
        case 'empty':
            return 'The template is empty.';
        case 'unknownToken':
            return `{${problem.token}} is not a known token.`;
        case 'unbalancedBrace':
            return 'A { or } is missing its partner.';
        case 'noTitle':
            return 'Include {title} or {id} so every song gets its own file name.';
        case 'emptyFolder':
            return 'A folder name between slashes is empty.';
        case 'notRelative':
            return 'The template must not start with a slash.';
    }
}

export function insertToken(template: string, token: string): string {
    return `${template}{${token}}`;
}
