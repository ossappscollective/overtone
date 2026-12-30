// HLS playlists as Tidal serves them: a master playlist naming renditions, then one fMP4 media playlist with an `#EXT-X-MAP` init segment and the media segments. Port of TidalSwift's `HLSPlaylistParser`.
// Downloading a track is: init segment + every segment concatenated in order = one playable fMP4 file.

export class HlsError extends Error {
    constructor(
        readonly reason: 'malformed' | 'noVariants' | 'missingInit' | 'encrypted' | 'notPlayable',
        message: string
    ) {
        super(message);
        this.name = 'HlsError';
    }
}

export interface HlsVariant {
    bandwidth: number;
    codecs?: string;
    url: string;
}

export interface HlsMedia {
    initUrl?: string;
    segmentUrls: string[];
}

export type HlsPlaylist = { kind: 'master'; variants: HlsVariant[] } | { kind: 'media'; media: HlsMedia };

/** Resolves a playlist URI, absolute or relative to the URL of the playlist that holds it. No `URL` global: the runtime's differs from node's. */
export function resolveUrl(uri: string, baseUrl: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(uri)) {
        return uri;
    }
    const match = /^([a-z][a-z0-9+.-]*:\/\/[^/?#]*)([^?#]*)/i.exec(baseUrl);
    if (!match) {
        return uri;
    }
    const [, origin, basePath] = match;
    if (uri.startsWith('//')) {
        return `${origin.slice(0, origin.indexOf('//'))}${uri}`;
    }
    if (uri.startsWith('/')) {
        return origin + uri;
    }
    if (uri.startsWith('?')) {
        return origin + basePath + uri;
    }
    const folder = basePath.slice(0, basePath.lastIndexOf('/') + 1);
    const segments: string[] = [];
    for (const part of (folder + uri).split('/')) {
        if (part === '..') {
            segments.pop();
        } else if (part !== '.') {
            segments.push(part);
        }
    }
    return origin + segments.join('/');
}

/** Splits `KEY=VALUE,KEY="a,b"`; a quoted value may hold commas. Keys are upper-cased. */
export function attributeList(line: string): Record<string, string> {
    const colon = line.indexOf(':');
    const attributes: Record<string, string> = {};
    if (colon < 0) {
        return attributes;
    }
    let key = '';
    let value = '';
    let inQuotes = false;
    let readingValue = false;
    const commit = () => {
        const name = key.trim().toUpperCase();
        if (name) {
            attributes[name] = value;
        }
        key = '';
        value = '';
        readingValue = false;
    };
    for (const character of line.slice(colon + 1)) {
        if (character === '"') {
            inQuotes = !inQuotes;
        } else if (character === ',' && !inQuotes) {
            commit();
        } else if (character === '=' && !inQuotes && !readingValue) {
            readingValue = true;
        } else if (readingValue) {
            value += character;
        } else {
            key += character;
        }
    }
    commit();
    return attributes;
}

export function parsePlaylist(text: string, baseUrl: string): HlsPlaylist {
    const lines = text.split(/\r?\n/).map((line) => line.trim());
    if (!lines.includes('#EXTM3U')) {
        throw new HlsError('malformed', 'Not an HLS playlist');
    }
    const variants: HlsVariant[] = [];
    let pending: { bandwidth: number; codecs?: string } | undefined;
    let initUrl: string | undefined;
    const segmentUrls: string[] = [];
    let sawMediaTag = false;
    for (const line of lines) {
        if (!line) {
            continue;
        }
        if (line.startsWith('#EXT-X-STREAM-INF:')) {
            const attributes = attributeList(line);
            pending = { bandwidth: Number.parseInt(attributes.BANDWIDTH ?? '0', 10) || 0, codecs: attributes.CODECS };
        } else if (line.startsWith('#EXT-X-MAP:')) {
            const uri = attributeList(line).URI;
            initUrl = uri ? resolveUrl(uri, baseUrl) : undefined;
            sawMediaTag = true;
        } else if (line.startsWith('#EXTINF') || line.startsWith('#EXT-X-TARGETDURATION') || line.startsWith('#EXT-X-MEDIA-SEQUENCE')) {
            sawMediaTag = true;
        } else if (line.startsWith('#EXT-X-KEY:') || line.startsWith('#EXT-X-SESSION-KEY:')) {
            // no key handling: concatenating encrypted segments would give a file that cannot play
            throw new HlsError('encrypted', 'The stream is encrypted');
        } else if (line.startsWith('#')) {
            continue;
        } else if (pending) {
            variants.push({ bandwidth: pending.bandwidth, codecs: pending.codecs, url: resolveUrl(line, baseUrl) });
            pending = undefined;
        } else {
            segmentUrls.push(resolveUrl(line, baseUrl));
            sawMediaTag = true;
        }
    }
    if (variants.length) {
        return { kind: 'master', variants };
    }
    if (!sawMediaTag && !initUrl && !segmentUrls.length) {
        throw new HlsError('malformed', 'Playlist has neither variants nor segments');
    }
    return { kind: 'media', media: { initUrl, segmentUrls } };
}

/** With one format requested the master holds one variant; when it holds several the highest bandwidth wins, so the choice does not depend on playlist order. */
export function highestBandwidthVariant(variants: readonly HlsVariant[]): HlsVariant {
    let best: HlsVariant | undefined;
    for (const variant of variants) {
        if (!best || variant.bandwidth > best.bandwidth) {
            best = variant;
        }
    }
    if (!best) {
        throw new HlsError('noVariants', 'The manifest carries no playable variant');
    }
    return best;
}

/** A media playlist that can be assembled: it needs the init segment and at least one segment. */
export function assertAssemblable(media: HlsMedia): asserts media is HlsMedia & { initUrl: string } {
    if (!media.initUrl) {
        throw new HlsError('missingInit', 'The playlist carries no initialization segment');
    }
    if (!media.segmentUrls.length) {
        throw new HlsError('malformed', 'The playlist carries no segments');
    }
}

const MP4_BOX_TYPES = new Set(['ftyp', 'styp', 'moov']);
export const MINIMUM_PLAYABLE_BYTES = 512;

/** Whether the head of an assembled file looks like an MP4 stream, so a stub or an error page is never kept as a download. */
export function looksLikeMp4(head: Uint8Array, totalBytes: number): boolean {
    if (totalBytes < MINIMUM_PLAYABLE_BYTES || head.length < 8) {
        return false;
    }
    return MP4_BOX_TYPES.has(String.fromCharCode(head[4], head[5], head[6], head[7]));
}

/** Codec of the best variant, `flac`, `mp4a.40.2`, `ec-3`...: what the file extension and the stored `codec` say. */
export function codecName(codecs: string | undefined): string | undefined {
    const first = codecs?.split(',')[0]?.trim().toLowerCase();
    if (!first) {
        return undefined;
    }
    if (first.startsWith('mp4a')) {
        return 'aac';
    }
    if (first.startsWith('ec-3')) {
        return 'eac3';
    }
    return first;
}
