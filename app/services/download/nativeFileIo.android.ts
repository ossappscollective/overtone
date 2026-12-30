import { Utils } from '@nativescript/core';
import type { FileIo } from './nativeFileIo';

/** A direct buffer and a JS view on the same memory: the runtime shares it, so no copy crosses the bridge. */
function directBuffer(length: number) {
    const buffer = java.nio.ByteBuffer.allocateDirect(length);
    return { buffer, view: new Uint8Array((ArrayBuffer as unknown as { from(value: unknown): ArrayBuffer }).from(buffer)) };
}

const context = () => Utils.android.getApplicationContext();
const resolver = () => context().getContentResolver();

function treeOf(root: string) {
    const tree = androidx.documentfile.provider.DocumentFile.fromTreeUri(context(), android.net.Uri.parse(root));
    if (!tree) {
        throw new Error(`Cannot open ${root}`);
    }
    return tree;
}

/** The folder at the end of `segments` under `tree`; made on the way when `create`, else null when one is missing. */
function folderOf(tree: androidx.documentfile.provider.DocumentFile, segments: string[], create: boolean) {
    let folder: androidx.documentfile.provider.DocumentFile | null = tree;
    for (const segment of segments) {
        const next: androidx.documentfile.provider.DocumentFile | null = folder.findFile(segment) ?? (create ? folder.createDirectory(segment) : null);
        if (!next) {
            return null;
        }
        folder = next;
    }
    return folder;
}

function copyFile(from: string, to: string) {
    const source = new java.io.FileInputStream(from).getChannel();
    const target = new java.io.FileOutputStream(to).getChannel();
    try {
        for (let position = 0, size = source.size(); position < size; ) {
            position += source.transferTo(position, size - position, target);
        }
    } finally {
        source.close();
        target.close();
    }
}

export const fileIo: FileIo = {
    readRange(path, offset, length) {
        const file = new java.io.RandomAccessFile(path, 'r');
        try {
            const channel = file.getChannel();
            channel.position(offset);
            const { buffer, view } = directBuffer(length);
            let total = 0;
            while (total < length) {
                const read = channel.read(buffer);
                if (read <= 0) {
                    break;
                }
                total += read;
            }
            return view.slice(0, total);
        } finally {
            file.close();
        }
    },
    append(path, bytes) {
        const stream = new java.io.FileOutputStream(path, true);
        try {
            const { buffer, view } = directBuffer(bytes.length);
            view.set(bytes);
            const channel = stream.getChannel();
            while (buffer.hasRemaining()) {
                channel.write(buffer);
            }
        } finally {
            stream.close();
        }
    },
    move(from, to) {
        const target = new java.io.File(to);
        if (target.exists()) {
            target.delete();
        }
        if (!new java.io.File(from).renameTo(target)) {
            // another volume (a picked folder of the card): copy, then forget the source
            copyFile(from, to);
            new java.io.File(from).delete();
        }
    },
    isDocumentTree: (root) => root.startsWith('content://'),
    documentPut(root, relative, content) {
        const segments = relative.split('/').filter(Boolean);
        const name = segments.pop();
        const folder = name ? folderOf(treeOf(root), segments, true) : undefined;
        if (!folder || !name) {
            throw new Error(`Cannot create ${relative} in ${root}`);
        }
        folder.findFile(name)?.delete();
        // octet-stream keeps the name as given: with an audio type the provider may add an extension of its own
        const document = folder.createFile('application/octet-stream', name);
        if (!document) {
            throw new Error(`Cannot create ${name} in ${root}`);
        }
        const output = resolver().openOutputStream(document.getUri());
        if (!output) {
            throw new Error(`Cannot write ${name}`);
        }
        const target = java.nio.channels.Channels.newChannel(output);
        try {
            if ('from' in content) {
                const source = new java.io.FileInputStream(content.from).getChannel();
                try {
                    const size = source.size();
                    for (let position = 0; position < size; ) {
                        position += source.transferTo(position, size - position, target);
                    }
                } finally {
                    source.close();
                }
            } else {
                const { buffer, view } = directBuffer(content.bytes.length);
                view.set(content.bytes);
                while (buffer.hasRemaining()) {
                    target.write(buffer);
                }
            }
        } finally {
            target.close();
        }
        return document.getUri().toString();
    },
    documentFind(root, relative) {
        const segments = relative.split('/').filter(Boolean);
        const name = segments.pop();
        const folder = name ? folderOf(treeOf(root), segments, false) : undefined;
        return folder && name ? (folder.findFile(name)?.getUri().toString() ?? undefined) : undefined;
    },
    documentSize(uri) {
        try {
            const document = androidx.documentfile.provider.DocumentFile.fromSingleUri(context(), android.net.Uri.parse(uri));
            return document?.exists() ? document.length() : -1;
        } catch {
            return -1;
        }
    },
    documentRemove(uri) {
        androidx.documentfile.provider.DocumentFile.fromSingleUri(context(), android.net.Uri.parse(uri))?.delete();
    },
    documentFreeBytes(root) {
        const id = decodeURIComponent(root.split('/tree/')[1] ?? '').split(':')[0];
        return new java.io.File(!id || id === 'primary' ? '/storage/emulated/0' : `/storage/${id}`).getUsableSpace();
    },
    freeBytes(path) {
        return new java.io.File(path).getUsableSpace();
    },
    libraryRoot() {
        const context = Utils.android.getApplicationContext();
        const music = context.getExternalFilesDir(android.os.Environment.DIRECTORY_MUSIC);
        return music ? music.getAbsolutePath() : `${context.getFilesDir().getAbsolutePath()}/Music`;
    }
};
