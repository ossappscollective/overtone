import type { Track } from '~/core/model/types';
import { toSourceCode } from '~/core/ui/sourceCode';
import { type PriorityConfig, sortRefs } from '~/core/unify/priority';

export type AlbumRow = { type: 'disc'; key: string; disc: number } | { type: 'track'; key: string; track: Track; index: number; number: number };

/** The rows of an album: numbered tracks, with a header before each disc when the album has more than one. */
export function albumRows(tracks: readonly Track[]): AlbumRow[] {
    const discOf = (track: Track) => track.discNumber ?? 1;
    const multiDisc = new Set(tracks.map(discOf)).size > 1;
    const rows: AlbumRow[] = [];
    let disc: number | undefined;
    let position = 0;
    tracks.forEach((track, index) => {
        if (multiDisc && discOf(track) !== disc) {
            disc = discOf(track);
            position = 0;
            rows.push({ type: 'disc', key: `disc:${disc}`, disc });
        }
        position++;
        rows.push({ type: 'track', key: `track:${index}:${track.refs.map((ref) => `${ref.source}/${ref.id}`).join('|')}`, track, index, number: track.trackNumber ?? position });
    });
    return rows;
}

/** `Ty`: Tidal plays, YouTube is the fallback. `tY` when Tidal failed for this track and YouTube takes over. Empty for a single source, which shows no badge. */
export function sourceCodeOf(track: Track, config: PriorityConfig): string {
    const refs = config.order.flatMap((source) => track.refs.filter((ref) => ref.source === source));
    return refs.length > 1 ? toSourceCode(refs, sortRefs(track.refs, config)[0]?.source) : '';
}

/** Whether two copies are the same entry of a source (a queue item against a row): they share a source and id. */
export function isSameTrack(first: Pick<Track, 'refs'> | undefined, second: Pick<Track, 'refs'> | undefined): boolean {
    return !!first && !!second && first.refs.some((ref) => second.refs.some((other) => other.source === ref.source && other.id === ref.id));
}
