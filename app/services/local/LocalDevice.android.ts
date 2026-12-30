import { pickFolder } from '@nativescript-community/ui-document-picker';
import { Utils } from '@nativescript/core';
import { SDK_VERSION } from '@nativescript/core/utils';
import { trackIdOf } from '~/sources/local/LocalLibraryStore';
import { artworkKeyOf, cleanTag, codecOfMime, parseTrackAndDisc } from '~/sources/local/scanHelpers';
import type { ScannedFile } from '~/sources/local/types';
import type { EnumerateOptions, EnumerateResult } from './LocalDevice';

export const DEVICE_LIBRARY_LABEL = 'Music on this device';

const MEDIA_URI = 'content://media/external/audio/media';
const BATCH = 100;
const AUDIO_EXTENSION = /\.(mp3|flac|m4a|aac|ogg|oga|opus|wav|wma|alac|aif|aiff)$/i;

const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
const context = () => Utils.android.getApplicationContext();

export function artworkDirectory(): string {
    const directory = new java.io.File(context().getCacheDir(), 'local-artwork');
    directory.mkdirs();
    return directory.getAbsolutePath();
}

function writeBytes(path: string, bytes: androidNative.Array<number> | null) {
    const stream = new java.io.FileOutputStream(path);
    try {
        if (bytes) {
            stream.write(bytes);
        }
    } finally {
        stream.close();
    }
}

/** Extracts the embedded cover once per album: `<hash>.jpg`, or an empty `<hash>.none` so an album without cover is not probed again. */
function coverFor(file: ScannedFile, uri: android.net.Uri, directory: string, extracted: Map<string, string | undefined>): string | undefined {
    const name = trackIdOf(artworkKeyOf(file));
    const cover = `${directory}/${name}.jpg`;
    if (extracted.has(name)) {
        return extracted.get(name);
    }
    let result: string | undefined;
    if (new java.io.File(cover).exists()) {
        result = cover;
    } else if (!new java.io.File(`${directory}/${name}.none`).exists()) {
        const retriever = new android.media.MediaMetadataRetriever();
        try {
            retriever.setDataSource(context(), uri);
            const picture = retriever.getEmbeddedPicture();
            if (picture) {
                writeBytes(cover, picture);
                result = cover;
            } else {
                writeBytes(`${directory}/${name}.none`, null);
            }
        } catch (error) {
            DEV_LOG && console.log('local cover failed', file.path, String(error));
        } finally {
            retriever.release();
        }
    }
    extracted.set(name, result);
    return result;
}

export async function enumerateDeviceAudio(options: EnumerateOptions): Promise<EnumerateResult> {
    const seen = new Set<string>();
    const columns = ['_id', 'title', 'artist', 'album', 'duration', '_size', 'date_modified', 'track', 'year', 'mime_type'];
    if (SDK_VERSION >= 30) {
        columns.push('album_artist', 'genre', 'bitrate', 'disc_number');
    }
    const cursor = context().getContentResolver().query(android.net.Uri.parse(MEDIA_URI), columns, 'is_music != 0', null, '_id ASC');
    if (!cursor) {
        return { seen, prefix: `${MEDIA_URI}/` };
    }
    const index = Object.fromEntries(columns.map((column) => [column, cursor.getColumnIndex(column)]));
    const text = (column: string) => (index[column] >= 0 ? cleanTag(cursor.getString(index[column])) : undefined);
    const number = (column: string) => (index[column] >= 0 ? cursor.getLong(index[column]) : 0);
    const extracted = new Map<string, string | undefined>();
    let batch: ScannedFile[] = [];
    let visited = 0;
    try {
        while (cursor.moveToNext()) {
            const path = `${MEDIA_URI}/${number('_id')}`;
            seen.add(path);
            const mtimeMs = number('date_modified') * 1000;
            const sizeBytes = number('_size');
            const known = options.known.get(path);
            if (!known || known.mtimeMs !== mtimeMs || known.sizeBytes !== sizeBytes) {
                const numbering = parseTrackAndDisc(number('track'));
                const disc = parseTrackAndDisc(text('disc_number')).trackNumber;
                const file: ScannedFile = {
                    path,
                    title: text('title'),
                    artist: text('artist'),
                    albumArtist: text('album_artist'),
                    album: text('album'),
                    trackNumber: numbering.trackNumber,
                    discNumber: disc ?? numbering.discNumber,
                    year: number('year') || undefined,
                    genre: text('genre'),
                    durationMs: number('duration'),
                    sizeBytes,
                    mtimeMs,
                    codec: codecOfMime(text('mime_type')),
                    bitrateKbps: number('bitrate') ? Math.round(number('bitrate') / 1000) : undefined
                };
                file.artworkPath = coverFor(file, android.net.Uri.parse(path), options.artworkDirectory, extracted);
                batch.push(file);
            }
            if (++visited % BATCH === 0) {
                options.report(visited);
                if (batch.length) {
                    await options.emit(batch);
                    batch = [];
                }
                await yieldToUi();
            }
        }
    } finally {
        cursor.close();
    }
    if (batch.length) {
        await options.emit(batch);
    }
    options.report(visited);
    return { seen, prefix: `${MEDIA_URI}/` };
}

function retrieveTags(uri: android.net.Uri, document: androidx.documentfile.provider.DocumentFile): ScannedFile {
    const retriever = new android.media.MediaMetadataRetriever();
    try {
        retriever.setDataSource(context(), uri);
        const read = (key: number) => cleanTag(retriever.extractMetadata(key));
        const Key = android.media.MediaMetadataRetriever;
        const numbering = parseTrackAndDisc(read(Key.METADATA_KEY_CD_TRACK_NUMBER));
        const year = Number.parseInt(read(Key.METADATA_KEY_YEAR) ?? '', 10);
        const bitrate = Number.parseInt(read(Key.METADATA_KEY_BITRATE) ?? '', 10);
        const sampleRate = SDK_VERSION >= 31 ? Number.parseInt(read(Key.METADATA_KEY_SAMPLERATE) ?? '', 10) : Number.NaN;
        return {
            path: uri.toString(),
            title: read(Key.METADATA_KEY_TITLE),
            artist: read(Key.METADATA_KEY_ARTIST),
            albumArtist: read(Key.METADATA_KEY_ALBUMARTIST),
            album: read(Key.METADATA_KEY_ALBUM),
            trackNumber: numbering.trackNumber,
            discNumber: Number.parseInt(read(Key.METADATA_KEY_DISC_NUMBER) ?? '', 10) || numbering.discNumber,
            year: Number.isFinite(year) ? year : undefined,
            genre: read(Key.METADATA_KEY_GENRE),
            durationMs: Number.parseInt(read(Key.METADATA_KEY_DURATION) ?? '0', 10) || 0,
            sizeBytes: document.length(),
            mtimeMs: document.lastModified(),
            codec: codecOfMime(read(Key.METADATA_KEY_MIMETYPE) ?? document.getType()),
            bitrateKbps: Number.isFinite(bitrate) ? Math.round(bitrate / 1000) : undefined,
            sampleRateHz: Number.isFinite(sampleRate) ? sampleRate : undefined
        };
    } finally {
        retriever.release();
    }
}

export async function enumerateFolder(folder: string, options: EnumerateOptions): Promise<EnumerateResult> {
    const seen = new Set<string>();
    const root = androidx.documentfile.provider.DocumentFile.fromTreeUri(context(), android.net.Uri.parse(folder));
    if (!root) {
        return { seen, prefix: folder };
    }
    const extracted = new Map<string, string | undefined>();
    const pending = [root];
    let batch: ScannedFile[] = [];
    let visited = 0;
    while (pending.length) {
        const directory = pending.pop();
        const children = directory?.listFiles() ?? [];
        for (let position = 0; position < children.length; position++) {
            const child = children[position];
            if (child.isDirectory()) {
                pending.push(child);
                continue;
            }
            const type = child.getType() ?? '';
            if (!type.startsWith('audio/') && !AUDIO_EXTENSION.test(child.getName() ?? '')) {
                continue;
            }
            const uri = child.getUri();
            const path = uri.toString();
            seen.add(path);
            const known = options.known.get(path);
            if (!known || known.mtimeMs !== child.lastModified() || known.sizeBytes !== child.length()) {
                try {
                    const file = retrieveTags(uri, child);
                    file.title ??= child.getName()?.replace(/\.[A-Za-z0-9]+$/, '');
                    file.artworkPath = coverFor(file, uri, options.artworkDirectory, extracted);
                    batch.push(file);
                } catch (error) {
                    DEV_LOG && console.log('local tags failed', path, String(error));
                }
            }
            if (++visited % 20 === 0) {
                options.report(visited);
                if (batch.length) {
                    await options.emit(batch);
                    batch = [];
                }
                await yieldToUi();
            }
        }
    }
    if (batch.length) {
        await options.emit(batch);
    }
    options.report(visited);
    return { seen, prefix: folder };
}

export async function pickMusicFolder(): Promise<string | undefined> {
    const result = await pickFolder({ permissions: { read: true, persistable: true }, forceSAF: true });
    return result.folders[0];
}

export function folderLabel(folder: string): string {
    return decodeURIComponent(folder.split('/tree/').pop() ?? folder).replace(/^primary:/, '');
}

export async function fileExists(path: string): Promise<boolean> {
    if (!path.startsWith('content://')) {
        return new java.io.File(path).exists();
    }
    try {
        const descriptor = context().getContentResolver().openFileDescriptor(android.net.Uri.parse(path), 'r');
        descriptor?.close();
        return !!descriptor;
    } catch {
        return false;
    }
}
