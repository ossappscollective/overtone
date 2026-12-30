import type { Album, Artist, Entity, Playlist, Track } from '../model/types';

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

function hasRefs(value: Record<string, unknown>): boolean {
    return Array.isArray(value.refs);
}

export function isTrack(value: unknown): value is Track {
    return isRecord(value) && value.kind === 'track' && typeof value.title === 'string' && hasRefs(value) && Array.isArray(value.artists);
}

export function isAlbum(value: unknown): value is Album {
    return isRecord(value) && value.kind === 'album' && typeof value.title === 'string' && hasRefs(value);
}

export function isArtist(value: unknown): value is Artist {
    return isRecord(value) && value.kind === 'artist' && typeof value.name === 'string' && hasRefs(value);
}

export function isPlaylist(value: unknown): value is Playlist {
    return isRecord(value) && value.kind === 'playlist' && typeof value.title === 'string' && hasRefs(value);
}

function parseJson(text: string | null | undefined): unknown {
    if (!text) {
        return undefined;
    }
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

export function parseTrack(text: string | null | undefined): Track | undefined {
    const value = parseJson(text);
    return isTrack(value) ? value : undefined;
}

export function parseAlbum(text: string | null | undefined): Album | undefined {
    const value = parseJson(text);
    return isAlbum(value) ? value : undefined;
}

export function parseArtist(text: string | null | undefined): Artist | undefined {
    const value = parseJson(text);
    return isArtist(value) ? value : undefined;
}

export function parseEntity(text: string | null | undefined): Entity | undefined {
    const value = parseJson(text);
    return isTrack(value) || isAlbum(value) || isArtist(value) || isPlaylist(value) ? value : undefined;
}

export function parseEntityOfKind(kind: 'track' | 'album' | 'artist', text: string | null | undefined): Track | Album | Artist | undefined {
    return kind === 'track' ? parseTrack(text) : kind === 'album' ? parseAlbum(text) : parseArtist(text);
}
