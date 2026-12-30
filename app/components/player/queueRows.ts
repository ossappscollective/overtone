import type { Track } from '~/core/model/types';

export type QueueRow = { type: 'header'; key: string; label: string } | { type: 'track'; key: string; track: Track; queueIndex: number; playing: boolean };

/** The rows of the queue sheet: the playing track, what is next (named after where the queue came from), what Autoplay added. Tracks already played are not listed. */
export function buildQueueRows(tracks: readonly Track[], index: number, isAutoplay: (track: Track) => boolean, origin: string | undefined): QueueRow[] {
    if (index < 0 || index >= tracks.length) {
        return [];
    }
    const rows: QueueRow[] = [{ type: 'header', key: 'header:now', label: 'NOW PLAYING' }, { type: 'track', key: `track:${index}:${tracks[index].title}`, track: tracks[index], queueIndex: index, playing: true }];
    let section: 'next' | 'autoplay' | undefined;
    for (let queueIndex = index + 1; queueIndex < tracks.length; queueIndex++) {
        const track = tracks[queueIndex];
        const wanted = isAutoplay(track) ? 'autoplay' : 'next';
        if (wanted !== section) {
            section = wanted;
            const seed = tracks[queueIndex - 1].artists[0]?.name;
            rows.push({ type: 'header', key: `header:${wanted}:${queueIndex}`, label: wanted === 'next' ? (origin ? `NEXT FROM ${origin.toUpperCase()}` : 'NEXT UP') : `AUTOPLAY${seed ? ` · ${seed.toUpperCase()} RADIO` : ''}` });
        }
        rows.push({ type: 'track', key: `track:${queueIndex}:${track.title}`, track, queueIndex, playing: false });
    }
    return rows;
}

/** Queue index a dragged track landed on, from the rows after the drop: the number of track rows before it, counted from the playing track. It never goes above the playing track. */
export function dropTarget(rowsAfterDrop: readonly QueueRow[], position: number, playingIndex: number): number {
    const before = rowsAfterDrop.slice(0, position).filter((row) => row.type === 'track').length;
    return Math.max(playingIndex + 1, playingIndex + before);
}
