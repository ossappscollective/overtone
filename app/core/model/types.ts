export type SourceId = 'tidal' | 'youtube' | 'local';
export const SOURCE_IDS: readonly SourceId[] = ['tidal', 'youtube', 'local'];

/** What the user chose to browse: one source, or all enabled sources merged. */
export type BrowseMode = SourceId | 'unified';

export type EntityKind = 'track' | 'album' | 'artist' | 'playlist';

export type AudioTier = 'low' | 'medium' | 'high' | 'max' | 'atmos';

export interface QualityInfo {
    tier?: AudioTier;
    /** The source also serves a Dolby Atmos version of this track. */
    atmos?: boolean;
    codec?: string;
    bitrateKbps?: number;
    bitDepth?: number;
    sampleRateHz?: number;
}

/** What the source knows about the sound of a track: tempo and musical key (Tidal gives both). */
export interface AudioMeta {
    bpm?: number;
    /** `C`, `F#`, `Eb`... */
    key?: string;
    /** `MAJOR` or `MINOR`. */
    keyScale?: string;
}

/** Points to one entity inside one source. A merged entity carries one per source it was found in. */
export interface SourceRef {
    source: SourceId;
    id: string;
    /** A downloaded copy is a `local` ref whose bytes came from another source. */
    origin?: SourceId;
    quality?: QualityInfo;
    /** Set to false once a resolve failed with a region or availability error, so the unifier stops offering it first. */
    available?: boolean;
}

export interface Artwork {
    /** Absolute URL or local path. */
    url: string;
    /** Sources serve resizable images through a size placeholder; the UI picks its size through this. */
    sizes?: number[];
    /** The image already has the title drawn into it (Tidal mixes): a card must not draw it again. */
    titleInImage?: boolean;
}

export interface ArtistLite {
    name: string;
    mbid?: string;
    refs: SourceRef[];
}

export interface AlbumLite {
    title: string;
    upc?: string;
    refs: SourceRef[];
}

interface EntityBase {
    /** Identity key shared by every copy of the same thing, set by the unifier. */
    key?: string;
    refs: SourceRef[];
    artwork?: Artwork;
}

export interface Track extends EntityBase {
    kind: 'track';
    title: string;
    /** Edition text that is not part of the song, kept for display: `Remastered 2011`. */
    version?: string;
    artists: ArtistLite[];
    album?: AlbumLite;
    durationMs: number;
    isrc?: string;
    mbid?: string;
    trackNumber?: number;
    discNumber?: number;
    explicit?: boolean;
    audio?: AudioMeta;
    /** Set by "Play from…": only this source plays, no downloaded or scanned copy takes its place. */
    pinnedSource?: SourceId;
}

export type AlbumType = 'album' | 'single' | 'ep' | 'compilation';

export interface Album extends EntityBase {
    kind: 'album';
    title: string;
    version?: string;
    artists: ArtistLite[];
    type?: AlbumType;
    upc?: string;
    mbid?: string;
    /** ISO date, or just the year when that is all the source knows. */
    releaseDate?: string;
    trackCount?: number;
    explicit?: boolean;
}

export interface Artist extends EntityBase {
    kind: 'artist';
    name: string;
    mbid?: string;
}

export interface Playlist extends EntityBase {
    kind: 'playlist';
    title: string;
    owner?: string;
    /** The account id of the owner at its source, to tell the playlists the user may edit. */
    ownerId?: string;
    description?: string;
    trackCount?: number;
    /** Epoch ms, when the source tells. */
    createdAt?: number;
    updatedAt?: number;
    durationMs?: number;
    /** Anyone with the link can open it. */
    public?: boolean;
}

export type Entity = Track | Album | Artist | Playlist;

/** A music video. Not part of `Entity`: the unifier, the queue and the library do not know it; it plays on a screen of its own (`components/video`). */
export interface Video extends EntityBase {
    kind: 'video';
    title: string;
    artists: ArtistLite[];
    durationMs: number;
    explicit?: boolean;
    /** ISO date, when the source knows it. */
    releaseDate?: string;
    /** The source can stream it (Tidal flags some videos as not available in the country). */
    available: boolean;
}

export interface SearchResults {
    tracks: Track[];
    albums: Album[];
    artists: Artist[];
    playlists: Playlist[];
}

export interface Shelf {
    id: string;
    title: string;
    items: Entity[];
}

export interface ArtistPage {
    artist: Artist;
    bio?: string;
    /** The source the biography comes from. */
    bioSource?: SourceId;
    topTracks: Track[];
    albums: Album[];
    /** Compilations and other artists' albums that carry the artist. */
    appearsOn?: Album[];
    similar: Artist[];
}

export interface AlbumPage {
    album: Album;
    tracks: Track[];
}

export interface PlaylistPage {
    playlist: Playlist;
    tracks: Track[];
}

export function emptySearchResults(): SearchResults {
    return { tracks: [], albums: [], artists: [], playlists: [] };
}
