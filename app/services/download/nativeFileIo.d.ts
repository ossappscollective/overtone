/** The few byte level file operations NativeScript's `File` does not have, per platform. */
export interface FileIo {
    /** Up to `length` bytes at `offset`; fewer at the end of the file. */
    readRange(path: string, offset: number, length: number): Uint8Array;
    /** Appends to the file, creating it when it does not exist. */
    append(path: string, bytes: Uint8Array): void;
    /** Renames or moves a file on the same volume, replacing the target. */
    move(from: string, to: string): void;
    /** Android: `root` is a folder picked through the system picker (a tree uri), whose files are reached through the content resolver and not by path. Always false on iOS. */
    isDocumentTree(root: string): boolean;
    /** Makes the folders of `relative` under the tree and a file at its end, replacing one of that name, then fills it from the file at `from` or from `bytes`. Resolves with the uri of the document. */
    documentPut(root: string, relative: string, content: { from: string } | { bytes: Uint8Array }): string;
    /** The uri of the file at `relative` under the tree, undefined when there is none. */
    documentFind(root: string, relative: string): string | undefined;
    /** Size of a document, -1 when it is gone. */
    documentSize(uri: string): number;
    documentRemove(uri: string): void;
    /** Free space of the volume the tree lives on. */
    documentFreeBytes(root: string): number;
    /** Where finished downloads are kept when the user picked no folder: the music folder of the app's external files on Android, `Documents/Downloads` on iOS. */
    libraryRoot(): string;
    /** Bytes the volume of `path` still has free. */
    freeBytes(path: string): number;
}

export const fileIo: FileIo;
