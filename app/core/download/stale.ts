import type { AudioTier } from '../model/types';
import type { DownloadItem } from './DownloadManager';
import type { RemoteSource } from './DownloadStore';

const ORDER: readonly AudioTier[] = ['low', 'medium', 'high', 'max'];
const rank = (tier: string | undefined) => ORDER.findIndex((candidate) => candidate === (tier === 'atmos' ? 'max' : tier));

/** The finished downloads worth fetching again for the quality wanted today (`redownloadForCurrentFormat`): below `ceilingOf(source)`, and not already made under that ceiling or a higher one (the source had nothing better then). */
export function staleDownloads(items: readonly DownloadItem[], ceilingOf: (source: RemoteSource) => AudioTier): DownloadItem[] {
    return items.filter((item) => {
        const wanted = rank(ceilingOf(item.source));
        const have = rank(item.tier);
        return item.status === 'done' && have >= 0 && have < wanted && rank(item.ceiling) < wanted;
    });
}
