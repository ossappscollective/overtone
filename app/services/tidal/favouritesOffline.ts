import { get } from 'svelte/store';
import { tidalFavouritesToSave } from '~/core/download/favouritesOffline';
import { downloads, tidalAuth } from '~/services/app';
import { favourites, tidalFavouritesVersion } from '~/services/library';
import { saveFavouritesOffline } from './tidalSettings';

let running: Promise<void> | undefined;
let again = false;

/** Queues a download for each liked Tidal track that is not on the device. Safe to call often: one run at a time, tracks already queued are skipped by the manager. */
export function syncFavouritesOffline(): Promise<void> {
    if (running) {
        again = true;
        return running;
    }
    running = (async () => {
        do {
            again = false;
            if (!get(saveFavouritesOffline) || !tidalAuth.isLoggedIn) {
                return;
            }
            const liked = await favourites.list('track', { sources: ['tidal'] });
            const missing = tidalFavouritesToSave(
                liked.map((item) => item.entity),
                (track) => downloads.isDownloaded(track)
            );
            if (missing.length) {
                const { queued } = await downloads.enqueue(missing, { kind: 'playlist', playlist: 'Tidal favourites' });
                DEV_LOG && console.log('[favourites offline] queued', queued);
            }
        } while (again);
    })()
        .catch((error) => console.error('favourites offline failed', error))
        .finally(() => {
            running = undefined;
        });
    return running;
}

/** Downloads the favourites when the setting is switched on, when the Tidal favourites were imported and when a track is liked. */
export function startFavouritesOffline() {
    saveFavouritesOffline.subscribe((enabled) => enabled && void syncFavouritesOffline());
    tidalFavouritesVersion.subscribe(() => void syncFavouritesOffline());
    favourites.subscribe((change) => change.liked && void syncFavouritesOffline());
}
