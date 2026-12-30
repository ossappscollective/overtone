import { identityOf, IdentityIndex } from '~/core/library/identity';
import type { PlaylistEntry } from '~/core/library/PlaylistStore';
import type { AddTarget } from '~/core/library/availability';
import type { Track, Video } from '~/core/model/types';

/** Where a playlist holds the same song as `track` (same ref, ISRC or fingerprint): the rows a tap on "already added" removes. */
export function positionsOf(entries: readonly PlaylistEntry[], track: Track): number[] {
    const index = new IdentityIndex<number>();
    for (const entry of entries) {
        index.add(entry.position, identityOf(entry.track), entry.track.refs);
    }
    return index.find(identityOf(track), track.refs).sort((first, second) => first - second);
}

/** The songs or videos a Tidal playlist can take (those with a Tidal ref) and how many cannot be added. */
export function splitForTidal<Item extends Track | Video>(items: readonly Item[]): { addable: Item[]; skipped: number } {
    const addable = items.filter((item) => item.refs.some((ref) => ref.source === 'tidal'));
    return { addable, skipped: items.length - addable.length };
}

/** Rows of the sheet for a video: a local playlist only holds songs, so it is listed disabled. */
export function videoTargets(targets: readonly AddTarget[]): AddTarget[] {
    return targets.map((target) => (target.origin === 'local' ? { ...target, readOnly: true, disabledReason: 'Videos can only go to your Tidal playlists' } : target));
}
