import type { DownloadRecord, SqlDownloadStore } from './DownloadStore';
import type { FilePort } from './ports';

export interface RelocateResult {
    moved: number;
    /** Files outside the old folder, which are left where they are. */
    outside: number;
    failed: number;
}

/** Whether `path` is inside `root`: the folder itself does not count. */
export function isInside(path: string, root: string): boolean {
    return path.startsWith(`${root.replace(/\/+$/, '')}/`);
}

/**
 * Moves the finished downloads that live under `oldRoot` to the same relative place under `newRoot`, one file at a time. A file that cannot be moved stays where it is and keeps its record, so
 * nothing is lost half way; the result says how many did not make it.
 */
export async function relocateDownloads(records: readonly DownloadRecord[], oldRoot: string, newRoot: string, files: FilePort, store: SqlDownloadStore, onProgress?: (done: number, total: number) => void): Promise<RelocateResult> {
    const result: RelocateResult = { moved: 0, outside: 0, failed: 0 };
    const finished = records.filter((record) => record.status === 'done');
    let handled = 0;
    for (const record of finished) {
        if (isInside(record.path, oldRoot)) {
            const target = `${newRoot.replace(/\/+$/, '')}/${record.path.slice(oldRoot.replace(/\/+$/, '').length + 1)}`;
            try {
                const landed = (await files.move(record.path, target)) ?? target;
                await store.relocate(record.source, record.sourceId, landed);
                result.moved++;
            } catch {
                result.failed++;
            }
        } else {
            result.outside++;
        }
        onProgress?.(++handled, finished.length);
    }
    return result;
}
