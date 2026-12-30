import type { Track } from '../model/types';

/** What "Save favourites offline" still has to download: the liked tracks Tidal has, as their Tidal copy, that are not on the device yet. */
export function tidalFavouritesToSave(liked: readonly Track[], isDownloaded: (track: Track) => boolean): Track[] {
    return liked.flatMap((item) => {
        const refs = item.refs.filter((ref) => ref.source === 'tidal');
        return refs.length && !isDownloaded(item) ? [{ ...item, refs }] : [];
    });
}
