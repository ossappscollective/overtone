import { pickFolder } from '@nativescript-community/ui-document-picker';
import { type RelocateResult, relocateDownloads } from '~/core/download/relocate';
import { SqlDownloadStore } from '~/core/download/DownloadStore';
import { libraryPort } from '../library/port';
import { folderLabel } from '../local/LocalDevice';
import { downloadRoot } from './downloadSettings';
import { currentLibraryRoot, freeStorageBytes, nativeFiles } from './files';
import { fileIo } from './nativeFileIo';

/** Asks the user for the folder downloads go to. Resolves with its address (a tree uri on Android, a path on iOS) or undefined when cancelled. */
export async function pickDownloadFolder(): Promise<string | undefined> {
    const result = await pickFolder({ permissions: { read: true, write: true, persistable: true }, ...(__ANDROID__ ? { forceSAF: true } : {}) });
    const folder = result.folders[0];
    if (!folder) {
        return undefined;
    }
    return __IOS__ ? (NSURL.URLWithString(folder)?.path ?? folder) : folder;
}

/** What the Settings row shows: the picked folder, or where the app keeps downloads when none was picked. */
export function downloadFolderLabel(root: string | undefined): string {
    if (!root) {
        return fileIo.libraryRoot();
    }
    return fileIo.isDocumentTree(root) ? folderLabel(root) : root;
}

export function downloadFreeBytes(): number {
    try {
        return freeStorageBytes();
    } catch {
        return 0;
    }
}

/** Files of the downloads can only be moved out of a real folder: a picked tree is written through the content resolver and not read back. */
export function canMoveDownloads(): boolean {
    return !fileIo.isDocumentTree(currentLibraryRoot());
}

/**
 * Makes `next` the download folder (undefined = the app's own Music folder). With `moveExisting` the finished downloads follow to the same relative place; otherwise they stay and keep playing from where they are.
 * Resolves with the outcome of the move, undefined when nothing was moved.
 */
export async function setDownloadFolder(next: string | undefined, moveExisting: boolean, onProgress?: (done: number, total: number) => void): Promise<RelocateResult | undefined> {
    const previous = currentLibraryRoot();
    downloadRoot.set(next);
    if (!moveExisting || fileIo.isDocumentTree(previous)) {
        return undefined;
    }
    const store = new SqlDownloadStore(libraryPort);
    return relocateDownloads(await store.list(), previous, currentLibraryRoot(), nativeFiles, store, onProgress);
}
