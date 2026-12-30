import type { Album, Track } from '../model/types';

/** Format independent tags, what `flac.ts` and `mp4.ts` write. Port of TidalSwift's `AudioTags`. */
export interface AudioTags {
    title: string;
    artist?: string;
    album: string;
    albumArtist?: string;
    trackNumber: number;
    trackTotal?: number;
    discNumber: number;
    discTotal?: number;
    /** ISO date, or the year alone. */
    releaseDate?: string;
    copyright?: string;
    isrc?: string;
    isCompilation?: boolean;
    isExplicit?: boolean;
    /** JPEG or PNG bytes. */
    cover?: Uint8Array;
}

export interface TagAlbumInfo {
    album?: Pick<Album, 'title' | 'artists' | 'releaseDate' | 'trackCount' | 'type'>;
    discTotal?: number;
    copyright?: string;
}

export function artistNames(track: Pick<Track, 'artists'>): string {
    return track.artists.map((artist) => artist.name).join(', ');
}

/** `Title (Version)`: the version is part of the file's title, as in TidalSwift. */
export function displayTitle(track: Pick<Track, 'title' | 'version'>): string {
    return track.version ? `${track.title} (${track.version})` : track.title;
}

export function tagsOf(track: Track, info: TagAlbumInfo = {}, cover?: Uint8Array): AudioTags {
    const { album } = info;
    return {
        title: displayTitle(track),
        artist: track.artists.length ? artistNames(track) : undefined,
        album: album?.title ?? track.album?.title ?? '',
        albumArtist: album?.artists.length ? album.artists.map((artist) => artist.name).join(', ') : undefined,
        trackNumber: track.trackNumber ?? 0,
        trackTotal: album?.trackCount,
        discNumber: track.discNumber ?? 1,
        discTotal: info.discTotal,
        releaseDate: album?.releaseDate,
        copyright: info.copyright,
        isrc: track.isrc,
        isCompilation: album?.type === 'compilation',
        isExplicit: track.explicit,
        cover
    };
}

export interface ImageInfo {
    mimeType: 'image/jpeg' | 'image/png';
    width: number;
    height: number;
    bitsPerPixel: number;
}

/** Size and type of a JPEG or PNG, read from its headers. The FLAC picture block carries them. Undefined for anything else. */
export function imageInfo(bytes: Uint8Array): ImageInfo | undefined {
    if (bytes.length > 26 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
        const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
        const channels = [1, 0, 3, 1, 2, 0, 4][bytes[25]] ?? 3;
        return { mimeType: 'image/png', width: view.getUint32(16), height: view.getUint32(20), bitsPerPixel: bytes[24] * channels };
    }
    if (bytes.length > 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
        let offset = 2;
        while (offset + 9 < bytes.length) {
            if (bytes[offset] !== 0xff) {
                return undefined;
            }
            const marker = bytes[offset + 1];
            if (marker === 0xff) {
                offset++;
                continue;
            }
            // SOF0..SOF15 except DHT (c4), JPG (c8) and DAC (cc) hold the frame size
            if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
                return { mimeType: 'image/jpeg', height: (bytes[offset + 5] << 8) | bytes[offset + 6], width: (bytes[offset + 7] << 8) | bytes[offset + 8], bitsPerPixel: bytes[offset + 4] * bytes[offset + 9] };
            }
            offset += 2 + ((bytes[offset + 2] << 8) | bytes[offset + 3]);
        }
    }
    return undefined;
}
