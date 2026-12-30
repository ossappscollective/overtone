export type TidalLinkKind = 'track' | 'album' | 'artist' | 'playlist' | 'mix' | 'video';

export interface TidalLink {
    kind: TidalLinkKind;
    id: string;
}

const HOSTS = new Set(['tidal.com', 'www.tidal.com', 'listen.tidal.com']);
const KINDS: readonly string[] = ['track', 'album', 'artist', 'playlist', 'mix', 'video'];
const isKind = (value: string): value is TidalLinkKind => KINDS.includes(value);
const MIX_ID = /^[0-9a-f]{10,}$/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The item a Tidal web or `tidal://` link points to, as `TidalLink` of TidalSwift reads it, plus mixes and videos. Anything else (the login redirect, another host) is undefined. */
export function parseTidalLink(text: string): TidalLink | undefined {
    const cleaned = text.trim().replace(/[?#].*$/, '');
    const scheme = /^tidal:\/\/(.*)$/i.exec(cleaned);
    let segments: string[];
    if (scheme) {
        segments = scheme[1].split('/').filter(Boolean);
    } else {
        const web = /^(?:https?:\/\/)?([^/]+)\/(.*)$/i.exec(cleaned);
        if (!web || !HOSTS.has(web[1].toLowerCase())) {
            return undefined;
        }
        segments = web[2].split('/').filter(Boolean);
        if (segments[0] === 'browse') {
            segments = segments.slice(1);
        }
    }
    // `album/123/track/456` names a track of the album: the track wins
    const trackAt = segments.indexOf('track');
    const start = segments[0] === 'album' && trackAt === 2 ? trackAt : 0;
    const [kind, id] = segments.slice(start);
    if (!kind || !id || !isKind(kind)) {
        return undefined;
    }
    if (kind === 'mix') {
        return MIX_ID.test(id) ? { kind, id: id.toLowerCase() } : undefined;
    }
    if (kind === 'playlist' ? !UUID.test(id) : !/^\d+$/.test(id)) {
        return undefined;
    }
    return { kind, id };
}

/** The first Tidal link of a pasted or shared text ("Listen to X on TIDAL https://..."), or of a text that is only a link. */
export function findTidalLink(text: string): TidalLink | undefined {
    for (const word of text.trim().split(/\s+/)) {
        const link = parseTidalLink(word);
        if (link) {
            return link;
        }
    }
    return undefined;
}
