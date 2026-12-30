import type { Track } from '../model/types';
import { FAVOURITES, withoutMassRelease } from './reasons';

export interface FavouritesOfflinePlan {
    /** The Tidal copy of every liked track: the manager skips what is there and only adds the reason to it. */
    save: Track[];
    /** Downloads kept for the favourites whose track is not liked any more. */
    release: string[];
}

/** "Save favourites offline": the liked tracks are the wanted set, a file held only by that wish goes with the like (TidalSwift's `syncFavoriteTracks` with the sync plan's `toRemove`). `held` is the manager's list. */
export function favouritesOfflinePlan(liked: readonly Track[], held: readonly { key: string; reasons: readonly string[] }[]): FavouritesOfflinePlan {
    const wanted = new Set(liked.flatMap((item) => item.refs.map((ref) => `${ref.source}:${ref.id}`)));
    const save = liked.flatMap((item) => {
        const refs = item.refs.filter((ref) => ref.source === 'tidal');
        return refs.length ? [{ ...item, refs }] : [];
    });
    const kept = held.filter((entry) => entry.reasons.includes(FAVOURITES));
    const release = kept.filter((entry) => !wanted.has(entry.key)).map((entry) => entry.key);
    return { save, release: withoutMassRelease(release, kept.length) };
}
