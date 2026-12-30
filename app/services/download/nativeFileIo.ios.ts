import { knownFolders, path } from '@nativescript/core';
import type { FileIo } from './nativeFileIo';

function dataOf(bytes: Uint8Array): NSData {
    return NSData.dataWithData(bytes.slice().buffer as never);
}

export const fileIo: FileIo = {
    readRange(filePath, offset, length) {
        const handle = NSFileHandle.fileHandleForReadingAtPath(filePath);
        if (!handle) {
            throw new Error(`Cannot open ${filePath}`);
        }
        try {
            handle.seekToOffsetError(offset);
            const data = handle.readDataUpToLengthError(length);
            return data ? new Uint8Array(interop.bufferFromData(data)).slice() : new Uint8Array();
        } finally {
            handle.closeAndReturnError();
        }
    },
    append(filePath, bytes) {
        const manager = NSFileManager.defaultManager;
        if (!manager.fileExistsAtPath(filePath)) {
            manager.createFileAtPathContentsAttributes(filePath, null, null);
        }
        const handle = NSFileHandle.fileHandleForWritingAtPath(filePath);
        if (!handle) {
            throw new Error(`Cannot open ${filePath}`);
        }
        try {
            handle.seekToEndOfFile();
            handle.writeData(dataOf(bytes));
        } finally {
            handle.closeFile();
        }
    },
    move(from, to) {
        const manager = NSFileManager.defaultManager;
        if (manager.fileExistsAtPath(to)) {
            manager.removeItemAtPathError(to);
        }
        manager.moveItemAtPathToPathError(from, to);
    },
    freeBytes(filePath) {
        const attributes = NSFileManager.defaultManager.attributesOfFileSystemForPathError(filePath);
        return Number(attributes?.objectForKey(NSFileSystemFreeSize) ?? 0);
    },
    isDocumentTree: () => false,
    documentPut() {
        throw new Error('Not a document tree');
    },
    documentFind: () => undefined,
    documentSize: () => -1,
    documentRemove() {
        throw new Error('Not a document tree');
    },
    documentFreeBytes: () => 0,
    libraryRoot() {
        return path.join(knownFolders.documents().path, 'Downloads');
    }
};
