import type { BytePatch, ByteSource } from './bytes';

/** An HTTP transfer that failed: `status` is set when the server answered, absent for a dead connection. 403 and 410 mean the signed url expired. */
export class TransferError extends Error {
    constructor(
        readonly status: number | undefined,
        message: string
    ) {
        super(message);
        this.name = 'TransferError';
    }
}

/** What the download pipeline needs of the network for big bodies. `HttpPort` stays the way to read playlists and JSON. */
export interface TransferPort {
    /** Downloads `url` into `tempPath`, going on where an earlier call stopped when the server allows it. Resolves with the size of the file. Rejects with `AbortError` once `signal` aborts. */
    downloadFile(request: { url: string; headers?: Record<string, string>; tempPath: string; signal?: AbortSignal; onProgress?: (received: number, total: number) => void }): Promise<number>;
    fetchBytes(url: string, headers: Record<string, string> | undefined, signal?: AbortSignal): Promise<Uint8Array>;
    /** Deletes what a download left at `tempPath`, the resume state of the plugin included. */
    discard(tempPath: string): Promise<void>;
}

export interface FilePort {
    /** Where finished downloads go; a library template's relative path is joined to it. */
    libraryRoot(): string;
    /** Where unfinished downloads live. */
    tempRoot(): string;
    exists(path: string): Promise<boolean>;
    size(path: string): Promise<number>;
    remove(path: string): Promise<void>;
    /** Moves a file, creating the folders above `to` and replacing a file already there. Resolves with where it really is when that is not `to` (a file in a folder picked through the system picker has an address of its own). */
    move(from: string, to: string): Promise<string | undefined>;
    /** Writes `bytes` as `name` in the folder that holds `path` (a path not moved to yet is fine), unless a file of that name is there. Optional: a port without it gets no cover files. */
    writeNextTo?(path: string, name: string, bytes: Uint8Array): Promise<void>;
    append(path: string, bytes: Uint8Array): Promise<void>;
    source(path: string): ByteSource;
    /** Rewrites the file with `patch` applied, through a temporary sibling, so a crash leaves the old file. */
    applyPatch(path: string, patch: BytePatch): Promise<void>;
}
