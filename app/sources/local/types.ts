/** One audio file as a scanner found it. Missing tags stay undefined: the store fills in the defaults. */
export interface ScannedFile {
    /** A file path or a `content://` uri: whatever the audio engine opens. */
    path: string;
    title?: string;
    artist?: string;
    albumArtist?: string;
    album?: string;
    trackNumber?: number;
    discNumber?: number;
    year?: number;
    genre?: string;
    durationMs: number;
    sizeBytes: number;
    mtimeMs: number;
    codec?: string;
    bitrateKbps?: number;
    sampleRateHz?: number;
    bitDepth?: number;
    artworkPath?: string;
}

/** What the store remembers of a scanned file, enough for a scanner to skip the files that did not change. */
export interface StoredFingerprint {
    mtimeMs: number;
    sizeBytes: number;
    artworkPath?: string;
}

/** `local_track` as the app reads it. */
export interface LocalTrackRow {
    id: string;
    path: string;
    title: string;
    artist: string;
    albumArtist?: string;
    album?: string;
    trackNumber?: number;
    discNumber?: number;
    year?: number;
    genre?: string;
    durationMs: number;
    isrc?: string;
    mbid?: string;
    codec?: string;
    bitrateKbps?: number;
    sampleRateHz?: number;
    bitDepth?: number;
    sizeBytes: number;
    mtimeMs: number;
    artworkPath?: string;
    addedAt: number;
}

export interface LocalAlbumGroup {
    /** `<folded album>|<folded album artist>`, empty after the bar for a compilation. */
    id: string;
    title: string;
    artist: string;
    artistId: string;
    compilation: boolean;
    year?: number;
    artworkPath?: string;
    tracks: LocalTrackRow[];
}

export interface LocalArtistSummary {
    /** The folded name: what an artist id is. */
    id: string;
    name: string;
    trackCount: number;
    albumCount: number;
    artworkPath?: string;
}

export interface LocalArtistDetail {
    artist: LocalArtistSummary;
    tracks: LocalTrackRow[];
    albums: LocalAlbumGroup[];
    similar: LocalArtistSummary[];
}

export interface LocalSearchHits {
    tracks: LocalTrackRow[];
    albums: LocalAlbumGroup[];
    artists: LocalArtistSummary[];
}

export type LocalSeed = { kind: 'track' | 'album' | 'artist'; id: string };
