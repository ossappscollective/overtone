export type Container = 'flac' | 'mp4' | 'webm' | 'ogg' | 'mp3';

/** What a file is, from its first bytes: a stream url says nothing reliable (Tidal's direct stream is FLAC or AAC, YouTube's is MP4 or WebM). */
export function sniffContainer(head: Uint8Array): Container | undefined {
    const text = (start: number, end: number) => String.fromCharCode(...head.subarray(start, end));
    if (text(0, 4) === 'fLaC') {
        return 'flac';
    }
    if (text(4, 8) === 'ftyp' || text(4, 8) === 'styp' || text(4, 8) === 'moov') {
        return 'mp4';
    }
    if (head[0] === 0x1a && head[1] === 0x45 && head[2] === 0xdf && head[3] === 0xa3) {
        return 'webm';
    }
    if (text(0, 4) === 'OggS') {
        return 'ogg';
    }
    if (text(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) {
        return 'mp3';
    }
    return undefined;
}

/** The extension a library file gets. A FLAC stream inside MP4 (Tidal's HLS) is an `.m4a` like in TidalSwift. */
export const EXTENSION_OF: Record<Container, string> = { flac: 'flac', mp4: 'm4a', webm: 'webm', ogg: 'ogg', mp3: 'mp3' };
