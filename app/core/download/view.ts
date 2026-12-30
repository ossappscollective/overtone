import type { DownloadItem } from './DownloadManager';

export interface DownloadSections {
    /** Running, in queue order. */
    downloading: DownloadItem[];
    queued: DownloadItem[];
    failed: DownloadItem[];
    completed: DownloadItem[];
}

/** The four sections of the Downloads page. A cancelled item is already gone from the manager. */
export function groupDownloads(items: readonly DownloadItem[]): DownloadSections {
    const sections: DownloadSections = { downloading: [], queued: [], failed: [], completed: [] };
    for (const item of items) {
        if (item.status === 'running') {
            sections.downloading.push(item);
        } else if (item.status === 'queued') {
            sections.queued.push(item);
        } else if (item.status === 'failed') {
            sections.failed.push(item);
        } else if (item.status === 'done') {
            sections.completed.push(item);
        }
    }
    return sections;
}

export type CodecFamily = 'flac' | 'opus' | 'aac';

/** The legend of the storage bar has three entries; `quality` is `codec tier` as the manager writes it (`flac max`). */
export function codecFamily(quality?: string): CodecFamily {
    const codec = quality?.split(' ')[0]?.toLowerCase();
    if (codec === 'flac' || codec === 'alac' || codec === 'wav' || codec === 'aiff') {
        return 'flac';
    }
    return codec === 'opus' || codec === 'vorbis' ? 'opus' : 'aac';
}

export const CODEC_FAMILY_LABEL: Record<CodecFamily, string> = { flac: 'FLAC', opus: 'Opus', aac: 'AAC' };

export interface StorageSlice {
    family: CodecFamily;
    bytes: number;
    /** 0 to 1 of the downloaded total. */
    fraction: number;
}

export interface StorageBreakdown {
    totalBytes: number;
    slices: StorageSlice[];
}

/** What the finished downloads take, by codec family, in the order of the legend (lossless first). */
export function storageBreakdown(items: readonly DownloadItem[]): StorageBreakdown {
    const bytes: Record<CodecFamily, number> = { flac: 0, opus: 0, aac: 0 };
    for (const item of items) {
        if (item.status === 'done') {
            bytes[codecFamily(item.quality)] += item.bytes;
        }
    }
    const totalBytes = bytes.flac + bytes.opus + bytes.aac;
    const families: CodecFamily[] = ['flac', 'opus', 'aac'];
    return { totalBytes, slices: families.map((family) => ({ family, bytes: bytes[family], fraction: totalBytes ? bytes[family] / totalBytes : 0 })) };
}

/** `1.8 GB`, `412 MB`, `38 KB`: one decimal for a gigabyte, none below. */
export function formatBytes(bytes: number): string {
    const [kilobyte, megabyte, gigabyte] = [1024, 1024 ** 2, 1024 ** 3];
    if (bytes >= gigabyte) {
        return `${(bytes / gigabyte).toFixed(1)} GB`;
    }
    if (bytes >= megabyte) {
        return `${Math.round(bytes / megabyte)} MB`;
    }
    return `${Math.round(bytes / kilobyte)} KB`;
}

/** The pill of a finished row: `FLAC`, `Opus`, `AAC`; a codec outside the three keeps its own name. */
export function codecLabel(quality?: string): string | undefined {
    const codec = quality?.split(' ')[0];
    return codec ? (CODEC_FAMILY_LABEL[codec.toLowerCase() as CodecFamily] ?? codec.toUpperCase()) : undefined;
}

/** `62%` for a running item. */
export function percentText(progress: number): string {
    return `${Math.round(Math.min(1, Math.max(0, progress)) * 100)}%`;
}

/** The line under the size of the Downloads page. */
export function storageSummary(items: readonly DownloadItem[]): string {
    const done = items.filter((item) => item.status === 'done');
    const bytes = done.reduce((total, item) => total + item.bytes, 0);
    return done.length ? `${done.length} ${done.length === 1 ? 'song' : 'songs'} · ${formatBytes(bytes)}` : 'No downloads';
}

export function syncedText(syncedAt: number, now: number): string {
    const minutes = Math.floor((now - syncedAt) / 60_000);
    if (minutes < 1) {
        return 'Synced just now';
    }
    if (minutes < 60) {
        return `Synced ${minutes} min ago`;
    }
    const hours = Math.floor(minutes / 60);
    return hours < 24 ? `Synced ${hours} h ago` : `Synced ${Math.floor(hours / 24)} days ago`;
}

export const redownloadText = (count: number): string => `${count} ${count === 1 ? 'song is' : 'songs are'} below your download quality`;
