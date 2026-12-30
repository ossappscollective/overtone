import { foldText } from '~/core/match/normalize';
import { splitArtists } from './LocalIndex';
import type { ScannedFile } from './types';

/** Tracks of one album share one cover: the key is what names the cached cover file, so a new track of a known album finds it without a database row. */
export function artworkKeyOf(file: Pick<ScannedFile, 'album' | 'albumArtist' | 'artist' | 'path'>): string {
    const album = file.album?.trim();
    if (!album) {
        return file.path;
    }
    const owner = file.albumArtist?.trim() || splitArtists(file.artist ?? '')[0] || '';
    return `${foldText(album)}|${foldText(owner)}`;
}

const CODEC_BY_MIME: Record<string, string> = {
    'audio/mpeg': 'mp3',
    'audio/mp3': 'mp3',
    'audio/flac': 'flac',
    'audio/x-flac': 'flac',
    'audio/mp4': 'aac',
    'audio/x-m4a': 'aac',
    'audio/m4a': 'aac',
    'audio/aac': 'aac',
    'audio/ogg': 'vorbis',
    'audio/opus': 'opus',
    'audio/wav': 'wav',
    'audio/x-wav': 'wav',
    'audio/x-ms-wma': 'wma'
};

export function codecOfMime(mimeType: string | undefined): string | undefined {
    return mimeType ? CODEC_BY_MIME[mimeType.toLowerCase()] : undefined;
}

/** MediaStore and ID3 write `3`, `3/12`, or `2003` (disc 2, track 3) in one field. */
export function parseTrackAndDisc(raw: string | number | null | undefined): { trackNumber?: number; discNumber?: number } {
    const value = typeof raw === 'number' ? raw : Number.parseInt(String(raw ?? ''), 10);
    if (!Number.isFinite(value) || value <= 0) {
        return {};
    }
    return value >= 1000 ? { discNumber: Math.floor(value / 1000), trackNumber: value % 1000 || undefined } : { trackNumber: value };
}

/** `<unknown>` is what MediaStore stores for a missing tag. */
export function cleanTag(value: string | null | undefined): string | undefined {
    const trimmed = value?.trim();
    return trimmed && trimmed !== '<unknown>' ? trimmed : undefined;
}
