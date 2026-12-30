import { File, Folder, Utils, path } from '@nativescript/core';
import type { BytePatch, ByteSource } from '~/core/download/bytes';
import type { FilePort } from '~/core/download/ports';
import { downloadRoot } from './downloadSettings';
import { fileIo } from './nativeFileIo';

let pickedRoot: string | undefined;
downloadRoot.subscribe((value) => (pickedRoot = value));

/** Where finished downloads go: the picked folder, else the app's own Music folder. */
export function currentLibraryRoot(): string {
    return pickedRoot ?? fileIo.libraryRoot();
}

const treeRoot = () => (pickedRoot && fileIo.isDocumentTree(pickedRoot) ? pickedRoot : undefined);

/**
 * A path under a picked tree is either a path the manager built (`root/Artist/Album/file`, the file is not there yet or is found by name) or the uri the system gave the document, which starts
 * with the same text and has `/document/` after the tree id. Returns the relative part of the first kind.
 */
function relativeInTree(path: string): string | undefined {
    const root = treeRoot();
    if (!root || !path.startsWith(`${root}/`)) {
        return undefined;
    }
    const relative = path.slice(root.length + 1);
    return relative.startsWith('document/') ? undefined : relative;
}

function documentUriOf(path: string): string | undefined {
    const relative = relativeInTree(path);
    const root = treeRoot();
    if (root && relative) {
        return fileIo.documentFind(root, relative);
    }
    return path.startsWith('content://') ? path : undefined;
}

const COPY_CHUNK_BYTES = 1 << 20;
/** Each chunk is a direct buffer plus its JS view: V8 does not feel the Java heap they pin, so a 44 MB file filled it (see transfer.ts). */
const GC_EVERY_CHUNKS = 8;

function ensureFolder(folder: string) {
    Folder.fromPath(folder);
}

function remove(filePath: string) {
    if (File.exists(filePath)) {
        File.fromPath(filePath).removeSync();
    }
}

/** Unfinished downloads live next to the library, in a hidden folder, so moving one into place is a rename on one volume. */
function tempFolder() {
    const folder = path.join(fileIo.libraryRoot(), '.downloading');
    ensureFolder(folder);
    // keeps the media scanner out of half written files
    const marker = path.join(folder, '.nomedia');
    if (!File.exists(marker)) {
        File.fromPath(marker).writeTextSync('');
    }
    return folder;
}

/** Free space of the volume the downloads go to. */
export function freeStorageBytes(): number {
    const root = treeRoot();
    if (root) {
        return fileIo.documentFreeBytes(root);
    }
    const folder = currentLibraryRoot();
    ensureFolder(folder);
    return fileIo.freeBytes(folder);
}

export const nativeFiles: FilePort = {
    libraryRoot: () => {
        const root = currentLibraryRoot();
        if (!treeRoot()) {
            ensureFolder(root);
        }
        return root;
    },
    tempRoot: tempFolder,
    exists: async (filePath) => {
        if (relativeInTree(filePath) || filePath.startsWith('content://')) {
            const uri = documentUriOf(filePath);
            return !!uri && fileIo.documentSize(uri) >= 0;
        }
        return File.exists(filePath);
    },
    size: async (filePath) => {
        if (relativeInTree(filePath) || filePath.startsWith('content://')) {
            const uri = documentUriOf(filePath);
            return uri ? Math.max(0, fileIo.documentSize(uri)) : 0;
        }
        return File.exists(filePath) ? File.fromPath(filePath).size : 0;
    },
    remove: async (filePath) => {
        if (relativeInTree(filePath) || filePath.startsWith('content://')) {
            const uri = documentUriOf(filePath);
            if (uri) {
                fileIo.documentRemove(uri);
            }
            return;
        }
        remove(filePath);
    },
    move: async (from, to) => {
        const root = treeRoot();
        const relative = relativeInTree(to);
        if (root && relative) {
            const uri = fileIo.documentPut(root, relative, { from });
            remove(from);
            return uri;
        }
        ensureFolder(to.slice(0, to.lastIndexOf('/')));
        fileIo.move(from, to);
        return undefined;
    },
    writeNextTo: async (filePath, name, bytes) => {
        const root = treeRoot();
        const relative = relativeInTree(filePath);
        if (root && relative) {
            const folder = relative.slice(0, relative.lastIndexOf('/') + 1);
            if (!fileIo.documentFind(root, `${folder}${name}`)) {
                fileIo.documentPut(root, `${folder}${name}`, { bytes });
            }
            return;
        }
        const folder = filePath.slice(0, filePath.lastIndexOf('/'));
        const target = path.join(folder, name);
        if (!File.exists(target)) {
            ensureFolder(folder);
            fileIo.append(target, bytes);
        }
    },
    append: async (filePath, bytes) => fileIo.append(filePath, bytes),
    source: (filePath): ByteSource => ({
        size: File.exists(filePath) ? File.fromPath(filePath).size : 0,
        read: async (offset, length) => fileIo.readRange(filePath, offset, length)
    }),
    applyPatch: async (filePath, patch: BytePatch) => {
        const size = File.fromPath(filePath).size;
        const rewritten = `${filePath}.tagged`;
        remove(rewritten);
        const copy = (from: number, to: number) => {
            let chunks = 0;
            for (let offset = from; offset < to; offset += COPY_CHUNK_BYTES) {
                fileIo.append(rewritten, fileIo.readRange(filePath, offset, Math.min(COPY_CHUNK_BYTES, to - offset)));
                if (++chunks % GC_EVERY_CHUNKS === 0) {
                    Utils.GC();
                }
            }
        };
        try {
            fileIo.append(rewritten, new Uint8Array());
            copy(0, patch.start);
            fileIo.append(rewritten, patch.content);
            copy(patch.end, size);
            fileIo.move(rewritten, filePath);
        } finally {
            remove(rewritten);
            Utils.GC();
        }
    }
};
