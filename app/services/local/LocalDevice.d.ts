import type { ScannedFile, StoredFingerprint } from '~/sources/local/types';

export interface EnumerateOptions {
    /** What the store already has: a file with the same mtime and size is only reported as seen. */
    known: ReadonlyMap<string, StoredFingerprint>;
    /** Folder where extracted covers are cached. */
    artworkDirectory: string;
    /** Called with each batch of new or changed files; resolves once they are saved. */
    emit(files: ScannedFile[]): Promise<void>;
    /** Called with the number of files looked at so far. */
    report(visited: number): void;
}

export interface EnumerateResult {
    /** Every path the enumeration saw, changed or not: what is not in it has vanished. */
    seen: Set<string>;
    /** What `seen` covers: only the rows under this prefix may be removed. */
    prefix: string;
}

export const DEVICE_LIBRARY_LABEL: string;
/** Scans what the system indexes: MediaStore on Android, the iTunes library on iOS. */
export function enumerateDeviceAudio(options: EnumerateOptions): Promise<EnumerateResult>;
/** Scans a folder the user picked (Android tree uri, iOS folder url). */
export function enumerateFolder(folder: string, options: EnumerateOptions): Promise<EnumerateResult>;
/** Asks the user to pick a folder; resolves with its identifier or undefined when cancelled. */
export function pickMusicFolder(): Promise<string | undefined>;
export function folderLabel(folder: string): string;
export function fileExists(path: string): Promise<boolean>;
export function artworkDirectory(): string;
