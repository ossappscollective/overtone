import { pickFolder } from '@nativescript-community/ui-document-picker';
import { knownFolders, path as filePath } from '@nativescript/core';
import { trackIdOf } from '~/sources/local/LocalLibraryStore';
import { artworkKeyOf, cleanTag } from '~/sources/local/scanHelpers';
import type { ScannedFile } from '~/sources/local/types';
import type { EnumerateOptions, EnumerateResult } from './LocalDevice';

export const DEVICE_LIBRARY_LABEL = 'Music library';

const BATCH = 100;
const AUDIO_EXTENSIONS = new Set(['mp3', 'm4a', 'aac', 'flac', 'wav', 'aif', 'aiff', 'alac', 'caf', 'ogg', 'opus']);
const yieldToUi = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export function artworkDirectory(): string {
    const directory = filePath.join(knownFolders.temp().path, 'local-artwork');
    NSFileManager.defaultManager.createDirectoryAtPathWithIntermediateDirectoriesAttributesError(directory, true, null);
    return directory;
}

function writeCover(image: UIImage | null | undefined, file: ScannedFile, directory: string, extracted: Map<string, string | undefined>): string | undefined {
    const name = trackIdOf(artworkKeyOf(file));
    if (extracted.has(name)) {
        return extracted.get(name);
    }
    const cover = filePath.join(directory, `${name}.jpg`);
    let result: string | undefined;
    if (NSFileManager.defaultManager.fileExistsAtPath(cover)) {
        result = cover;
    } else {
        const data = image ? UIImageJPEGRepresentation(image, 0.85) : undefined;
        if (data && data.writeToFileAtomically(cover, true)) {
            result = cover;
        }
    }
    extracted.set(name, result);
    return result;
}

/** The iTunes library: items with no `assetURL` are cloud-only or DRM protected and cannot be played, so they are left out. */
export async function enumerateDeviceAudio(options: EnumerateOptions): Promise<EnumerateResult> {
    const seen = new Set<string>();
    const items = MPMediaQuery.songsQuery().items;
    const extracted = new Map<string, string | undefined>();
    let batch: ScannedFile[] = [];
    const count = items ? items.count : 0;
    for (let position = 0; position < count; position++) {
        const item = items.objectAtIndex(position);
        const url = item.assetURL;
        if (!url || item.hasProtectedAsset) {
            continue;
        }
        const path = url.absoluteString;
        seen.add(path);
        const mtimeMs = item.dateAdded ? item.dateAdded.timeIntervalSince1970 * 1000 : 0;
        const known = options.known.get(path);
        if (!known || known.mtimeMs !== mtimeMs) {
            const file: ScannedFile = {
                path,
                title: cleanTag(item.title),
                artist: cleanTag(item.artist),
                albumArtist: cleanTag(item.albumArtist),
                album: cleanTag(item.albumTitle),
                trackNumber: item.albumTrackNumber || undefined,
                discNumber: item.discNumber || undefined,
                genre: cleanTag(item.genre),
                durationMs: item.playbackDuration * 1000,
                sizeBytes: 0,
                mtimeMs
            };
            file.artworkPath = writeCover(item.artwork?.imageWithSize({ width: 600, height: 600 }), file, options.artworkDirectory, extracted);
            batch.push(file);
        }
        if ((position + 1) % BATCH === 0) {
            options.report(position + 1);
            if (batch.length) {
                await options.emit(batch);
                batch = [];
            }
            await yieldToUi();
        }
    }
    if (batch.length) {
        await options.emit(batch);
    }
    options.report(count);
    return { seen, prefix: 'ipod-library://' };
}

function stringOf(value: unknown): string | undefined {
    return typeof value === 'string' ? cleanTag(value) : undefined;
}

async function readTags(url: NSURL, size: number, mtimeMs: number, directory: string, extracted: Map<string, string | undefined>): Promise<ScannedFile> {
    const asset = AVAsset.assetWithURL(url);
    const file: ScannedFile = { path: url.absoluteString, durationMs: asset.duration.timescale ? Math.max(0, (asset.duration.value / asset.duration.timescale) * 1000) : 0, sizeBytes: size, mtimeMs, codec: url.pathExtension.toLowerCase() };
    let image: UIImage | undefined;
    const metadata = asset.commonMetadata;
    for (let position = 0; position < metadata.count; position++) {
        const entry = metadata.objectAtIndex(position);
        switch (entry.commonKey) {
            case 'title':
                file.title = stringOf(entry.stringValue);
                break;
            case 'artist':
                file.artist = stringOf(entry.stringValue);
                break;
            case 'albumName':
                file.album = stringOf(entry.stringValue);
                break;
            case 'type':
                file.genre = stringOf(entry.stringValue);
                break;
            case 'artwork':
                if (entry.dataValue) {
                    image = UIImage.imageWithData(entry.dataValue);
                }
                break;
        }
    }
    file.artworkPath = writeCover(image, file, directory, extracted);
    return file;
}

export async function enumerateFolder(folder: string, options: EnumerateOptions): Promise<EnumerateResult> {
    const seen = new Set<string>();
    const root = NSURL.URLWithString(folder);
    if (!root) {
        return { seen, prefix: folder };
    }
    const scoped = root.startAccessingSecurityScopedResource();
    const extracted = new Map<string, string | undefined>();
    let batch: ScannedFile[] = [];
    let visited = 0;
    try {
        const enumerator = NSFileManager.defaultManager.enumeratorAtURLIncludingPropertiesForKeysOptionsErrorHandler(root, [NSURLContentModificationDateKey, NSURLFileSizeKey], NSDirectoryEnumerationOptions.SkipsHiddenFiles, null);
        let next = enumerator.nextObject();
        while (next) {
            const url = <NSURL>next;
            next = enumerator.nextObject();
            if (!AUDIO_EXTENSIONS.has(url.pathExtension.toLowerCase())) {
                continue;
            }
            const path = url.absoluteString;
            seen.add(path);
            const attributes = NSFileManager.defaultManager.attributesOfItemAtPathError(url.path);
            const mtimeMs = attributes?.fileModificationDate() ? attributes.fileModificationDate().getTime() : 0;
            const size = Number(attributes?.fileSize() ?? 0);
            const known = options.known.get(path);
            if (!known || known.mtimeMs !== mtimeMs || known.sizeBytes !== size) {
                batch.push(await readTags(url, size, mtimeMs, options.artworkDirectory, extracted));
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
    } finally {
        if (scoped) {
            root.stopAccessingSecurityScopedResource();
        }
    }
    if (batch.length) {
        await options.emit(batch);
    }
    options.report(visited);
    return { seen, prefix: folder };
}

export async function pickMusicFolder(): Promise<string | undefined> {
    const result = await pickFolder({ permissions: { read: true, persistable: true } });
    return result.folders[0];
}

export function folderLabel(folder: string): string {
    return decodeURIComponent(folder.replace(/\/$/, '').split('/').pop() ?? folder);
}

export async function fileExists(path: string): Promise<boolean> {
    const url = NSURL.URLWithString(path);
    // library items live behind `ipod-library://` and cannot be probed; a deleted one disappears at the next scan
    return !url || !url.fileURL || NSFileManager.defaultManager.fileExistsAtPath(url.path);
}

