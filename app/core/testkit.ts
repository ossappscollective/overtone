import type { Album, Artist, SourceId, Track } from './model/types';

let counter = 0;

export function track(source: SourceId, title: string, artist: string, overrides: Partial<Track> = {}): Track {
    counter++;
    return {
        kind: 'track',
        title,
        artists: [{ name: artist, refs: [] }],
        durationMs: 200_000,
        refs: [{ source, id: `${source}-${counter}` }],
        ...overrides
    };
}

export function album(source: SourceId, title: string, artist: string, overrides: Partial<Album> = {}): Album {
    counter++;
    return {
        kind: 'album',
        title,
        artists: [{ name: artist, refs: [] }],
        refs: [{ source, id: `${source}-${counter}` }],
        ...overrides
    };
}

export function artist(source: SourceId, name: string, overrides: Partial<Artist> = {}): Artist {
    counter++;
    return { kind: 'artist', name, refs: [{ source, id: `${source}-${counter}` }], ...overrides };
}
