import { describe, expect, it } from 'vitest';
import type { AudioTier } from '../model/types';
import { track } from '../testkit';
import type { DownloadItem } from './DownloadManager';
import { staleDownloads } from './stale';

function item(id: string, tier: string | undefined, ceiling: string | undefined, extra: Partial<DownloadItem> = {}): DownloadItem {
    return { key: `tidal:${id}`, source: 'tidal', sourceId: id, track: track('tidal', id, 'Ana'), status: 'done', progress: 1, bytes: 1, bytesTotal: 1, reasons: ['track'], tier, ceiling, ...extra };
}
const keys = (items: DownloadItem[]) => items.map((entry) => entry.sourceId);
const ceiling = (tier: AudioTier) => () => tier;

describe('staleDownloads', () => {
    it('lists the files below the current ceiling that were made when the ceiling was lower', () => {
        const items = [item('low', 'medium', 'medium'), item('fine', 'high', 'high'), item('old', 'low', undefined)];
        expect(keys(staleDownloads(items, ceiling('high')))).toEqual(['low', 'old']);
    });

    it('leaves a file the source could not serve better under the same ceiling or a higher one', () => {
        const items = [item('settled', 'medium', 'max'), item('equal', 'medium', 'high')];
        expect(staleDownloads(items, ceiling('high'))).toEqual([]);
    });

    it('counts atmos as the top tier and skips what has no known tier or is not finished', () => {
        const items = [item('atmos', 'atmos', 'max'), item('unknown', undefined, undefined), item('odd', 'flac-ish', undefined), item('queued', 'low', 'low', { status: 'queued' })];
        expect(staleDownloads(items, ceiling('max'))).toEqual([]);
    });

    it('asks the ceiling of each item source', () => {
        const youtube = item('yt', 'low', undefined, { source: 'youtube', key: 'youtube:yt' });
        expect(staleDownloads([youtube, item('t', 'low', undefined)], (source) => (source === 'youtube' ? 'low' : 'high')).map((entry) => entry.key)).toEqual(['tidal:t']);
    });
});
