import { get } from 'svelte/store';
import { FAVOURITES } from '~/core/download/reasons';
import { favouritesOfflinePlan } from '~/core/download/favouritesOffline';
import { downloads, tidalAuth } from '~/services/app';
import { favouritesWifiOnly } from '~/services/download/downloadSettings';
import { networkVersion, onWifi } from '~/services/download/network';
import { favourites, tidalFavouritesVersion } from '~/services/library';
import { saveFavouritesOffline } from './tidalSettings';

let running: Promise<void> | undefined;
let again = false;

/** Makes the downloads match the liked Tidal tracks: new likes are queued (Wi-Fi only when asked), a file kept only for a like that is gone is deleted. Safe to call often: one run at a time. */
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
            const plan = favouritesOfflinePlan(
                liked.map((item) => item.entity),
                downloads.list()
            );
            const removed = await downloads.release(plan.release, FAVOURITES);
            const waitForWifi = get(favouritesWifiOnly) && !onWifi();
            if (plan.save.length && !waitForWifi) {
                const { queued } = await downloads.enqueue(plan.save, { kind: 'playlist', playlist: 'Tidal favourites' }, FAVOURITES);
                DEV_LOG && console.log('[favourites offline] queued', queued, 'removed', removed);
            }
        } while (again);
    })()
        .catch((error) => console.error('favourites offline failed', error))
        .finally(() => {
            running = undefined;
        });
    return running;
}

/** Runs when the setting is switched on, after the Tidal favourites were imported, on each like and unlike, and when the connection changed (a like waiting for Wi-Fi). */
export function startFavouritesOffline() {
    const run = () => void syncFavouritesOffline();
    saveFavouritesOffline.subscribe((enabled) => enabled && run());
    tidalFavouritesVersion.subscribe(run);
    favourites.subscribe(run);
    networkVersion.subscribe(run);
    favouritesWifiOnly.subscribe(run);
}
