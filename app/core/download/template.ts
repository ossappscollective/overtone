import { utf8 } from './bytes';

// Where a downloaded file goes in the library folder: a port of TidalSwift's `LibraryTemplate`. `/` separates folders and is the only thing that does; a `/` inside a value (AC/DC) becomes part of the name.

export interface TrackFields {
    artist: string;
    albumArtist: string;
    album: string;
    year: string;
    disc: number;
    track: number;
    title: string;
    id: string;
    /** Set when the download was started from a playlist. */
    playlist?: string;
    /** Position in that playlist, from 1. */
    index?: number;
}

export const DEFAULT_TEMPLATE = '{artist}/{album}/{disc}-{track} {title}';

export const TEMPLATE_TOKENS: readonly { name: string; summary: string }[] = [
    { name: 'artist', summary: 'Track artists, joined with commas' },
    { name: 'albumArtist', summary: 'Album artist, or the track artist when the album has none' },
    { name: 'album', summary: 'Album title' },
    { name: 'year', summary: 'Release year' },
    { name: 'disc', summary: 'Disc number' },
    { name: 'track', summary: 'Track number, two digits (or {track:3} for three)' },
    { name: 'title', summary: 'Track title, with its version in brackets' },
    { name: 'id', summary: 'Id of the track at its source' },
    { name: 'playlist', summary: 'Playlist name, for songs downloaded from a playlist' },
    { name: 'index', summary: 'Position in the playlist, two digits (or {index:3})' }
];

export type TemplateProblem = 'empty' | 'unknownToken' | 'unbalancedBrace' | 'noTitle' | 'emptyFolder' | 'notRelative';

const tokenName = (raw: string) => raw.split(':')[0];

/** The first thing wrong with the template, or undefined when it can be used. */
export function templateProblem(text: string): { problem: TemplateProblem; token?: string } | undefined {
    const trimmed = text.trim();
    if (!trimmed) {
        return { problem: 'empty' };
    }
    if (trimmed.startsWith('/')) {
        return { problem: 'notRelative' };
    }
    const names: string[] = [];
    let current: string | undefined;
    for (const character of trimmed) {
        if (character === '{') {
            if (current !== undefined) {
                return { problem: 'unbalancedBrace' };
            }
            current = '';
        } else if (character === '}') {
            if (current === undefined) {
                return { problem: 'unbalancedBrace' };
            }
            names.push(tokenName(current));
            current = undefined;
        } else if (current !== undefined) {
            current += character;
        }
    }
    if (current !== undefined) {
        return { problem: 'unbalancedBrace' };
    }
    const unknown = names.find((name) => !TEMPLATE_TOKENS.some((token) => token.name === name));
    if (unknown) {
        return { problem: 'unknownToken', token: unknown };
    }
    if (!names.includes('title') && !names.includes('id')) {
        return { problem: 'noTitle' };
    }
    if (trimmed.split('/').some((part) => !part.trim())) {
        return { problem: 'emptyFolder' };
    }
    return undefined;
}

function padded(value: number, width: number): string {
    return String(Math.max(value, 0)).padStart(width, '0');
}

function valueOf(token: string, fields: TrackFields): string {
    const [name, widthText] = token.split(':');
    const width = widthText ? Number.parseInt(widthText, 10) : undefined;
    switch (name) {
        case 'artist':
            return fields.artist;
        case 'albumArtist':
            return fields.albumArtist || fields.artist;
        case 'album':
            return fields.album;
        case 'year':
            return fields.year;
        case 'disc':
            return padded(fields.disc, width ?? 1);
        case 'track':
            return padded(fields.track, width ?? 2);
        case 'title':
            return fields.title;
        case 'id':
            return fields.id;
        case 'playlist':
            return fields.playlist ?? '';
        case 'index':
            return fields.index === undefined ? '' : padded(fields.index, width ?? 2);
        default:
            return '';
    }
}

function substituted(component: string, fields: TrackFields): string {
    return component.replace(/\{([^{}]*)\}/g, (_match, token: string) => valueOf(token, fields));
}

/** A token with nothing to say (no year) leaves its brackets behind: `Album ()`. */
function withoutEmptyBrackets(name: string): string {
    return name.replace(/\(\s*\)|\[\s*\]/g, '');
}

/** File systems cap a name at 255 bytes; this stays well under it and leaves room for the extension and a collision suffix. */
function truncated(name: string, reserved: number): string {
    const limit = 200 - reserved;
    if (utf8Length(name) <= limit) {
        return name;
    }
    let result = '';
    for (const character of name) {
        if (utf8Length(result + character) > limit) {
            break;
        }
        result += character;
    }
    return result.trim();
}

const utf8Length = (text: string) => utf8(text).length;

/** One name made safe for any common file system and for a path built from untrusted data: no separators, no control characters, no leading dot, no trailing dot or space. */
export function sanitizeName(name: string): string {
    let cleaned = name
        .replace(/[/\\|]/g, '-')
        .replace(/:/g, ' -')
        .replace(/"/g, "'")
        .replace(/[*?<>]/g, '')
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, '')
        .replace(/ {2,}/g, ' ');
    cleaned = cleaned.replace(/^[. ]+/, '').replace(/[-. ]+$/, '');
    return truncated(cleaned, 0);
}

/** The relative path for a track: folders and file name, `extension` appended. An unusable template falls back to the default one. */
export function relativePath(template: string, fields: TrackFields, extension: string): string {
    const text = templateProblem(template) ? DEFAULT_TEMPLATE : template;
    const components = text
        .split('/')
        .filter(Boolean)
        .map((component) => sanitizeName(withoutEmptyBrackets(substituted(component, fields))))
        .filter(Boolean);
    if (!components.length) {
        components.push(sanitizeName(fields.id) || 'track');
    }
    const fileName = components.pop() as string;
    return [...components, `${truncated(fileName, extension.length + 1)}.${extension}`].join('/');
}
