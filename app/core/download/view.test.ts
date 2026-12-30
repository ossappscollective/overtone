import { describe, expect, it } from 'vitest';
import type { DownloadItem } from './DownloadManager';
import { codecFamily, codecLabel, formatBytes, groupDownloads, percentText, redownloadText, storageBreakdown, storageSummary, syncedText } from './view';

const item = (key: string, patch: Partial<DownloadItem> = {}): DownloadItem => ({
    key,
    source: 'tidal',
    sourceId: key,
    track: { kind: 'track', title: key, artists: [], durationMs: 1000, refs: [] },
    status: 'done',
    progress: 1,
    bytes: 0,
    bytesTotal: 0,
    reasons: ['track'],
    ...patch
});

describe('groupDownloads', () => {
    it('splits by status and keeps the order inside a section', () => {
        const sections = groupDownloads([item('a', { status: 'queued' }), item('b', { status: 'running' }), item('c'), item('d', { status: 'failed' }), item('e', { status: 'queued' }), item('f', { status: 'cancelled' })]);
        expect(sections.downloading.map((entry) => entry.key)).toEqual(['b']);
        expect(sections.queued.map((entry) => entry.key)).toEqual(['a', 'e']);
        expect(sections.failed.map((entry) => entry.key)).toEqual(['d']);
        expect(sections.completed.map((entry) => entry.key)).toEqual(['c']);
    });
});

describe('storageBreakdown', () => {
    it('counts finished downloads only, by codec family', () => {
        const GB = 1024 ** 3;
        const result = storageBreakdown([
            item('a', { quality: 'flac max', bytes: 3 * GB }),
            item('b', { quality: 'alac high', bytes: GB }),
            item('c', { quality: 'opus high', bytes: GB }),
            item('d', { quality: 'aac medium', bytes: GB }),
            item('e', { quality: 'flac max', bytes: 9 * GB, status: 'running' })
        ]);
        expect(result.totalBytes).toBe(6 * GB);
        expect(result.slices.map((slice) => [slice.family, slice.bytes / GB])).toEqual([
            ['flac', 4],
            ['opus', 1],
            ['aac', 1]
        ]);
        expect(result.slices[0].fraction).toBeCloseTo(4 / 6);
    });

    it('has zero fractions when nothing is downloaded', () => {
        expect(storageBreakdown([]).slices.every((slice) => slice.fraction === 0)).toBe(true);
    });

    it('files an unknown or missing codec under AAC', () => {
        expect([codecFamily(undefined), codecFamily('mp3 high'), codecFamily('vorbis low')]).toEqual(['aac', 'aac', 'opus']);
    });
});

describe('text', () => {
    it('formats sizes', () => {
        expect([formatBytes(1.84 * 1024 ** 3), formatBytes(412 * 1024 ** 2 + 1000), formatBytes(38_000)]).toEqual(['1.8 GB', '412 MB', '37 KB']);
    });

    it('names the codec of a row and clamps the percent', () => {
        expect([codecLabel('flac max'), codecLabel('mp3 high'), codecLabel(undefined)]).toEqual(['FLAC', 'MP3', undefined]);
        expect([percentText(0.624), percentText(1.4), percentText(-1)]).toEqual(['62%', '100%', '0%']);
    });
});

describe('Downloads page lines', () => {
    it('sums up what is on the device', () => {
        const items = [item('a', { bytes: 3 * 1024 ** 2 }), item('b', { bytes: 2 * 1024 ** 2 }), item('c', { status: 'queued', bytes: 99 })];
        expect(storageSummary(items)).toBe('2 songs · 5 MB');
        expect(storageSummary([item('a', { bytes: 1024 })])).toBe('1 song · 1 KB');
        expect(storageSummary([])).toBe('No downloads');
    });

    it('says when a kept playlist was last compared with Tidal', () => {
        expect(syncedText(1000, 1000 + 30_000)).toBe('Synced just now');
        expect(syncedText(1000, 1000 + 5 * 60_000)).toBe('Synced 5 min ago');
        expect(syncedText(1000, 1000 + 3 * 3_600_000)).toBe('Synced 3 h ago');
        expect(syncedText(1000, 1000 + 50 * 3_600_000)).toBe('Synced 2 days ago');
    });

    it('offers to download again the songs below the quality of today', () => {
        expect(redownloadText(1)).toBe('1 song is below your download quality');
        expect(redownloadText(12)).toBe('12 songs are below your download quality');
    });
});
