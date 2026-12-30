import { confirm } from '@nativescript-community/ui-dialogs';
import { Color } from '@nativescript/core';
import { get } from 'svelte/store';
import { downloads } from '~/services/app';
import { offlinePlaylists } from '~/services/download/offlinePlaylists';
import { tokenColors } from '~/helpers/tokens';
import { logoutWithFeedback } from './TidalLoginService';

/** Removes the Tidal downloads (what `TidalSwiftApp.logout(removeDownloads:)` does for its offline store) and forgets the playlists kept offline. YouTube and local files are not touched. */
export async function removeTidalDownloads(): Promise<number> {
    for (const entry of await offlinePlaylists.list()) {
        await offlinePlaylists.remove(entry.key);
    }
    const keys = downloads.list().filter((item) => item.source === 'tidal').map((item) => item.key);
    for (const key of keys) {
        await downloads.remove(key);
    }
    return keys.length;
}

/** The sign out dialog: Cancel, Sign out (downloads stay) or Sign out and remove the Tidal downloads. Resolves true once signed out. */
export async function confirmLogout(): Promise<boolean> {
    const count = downloads.list().filter((item) => item.source === 'tidal' && item.status === 'done').length;
    const answer = await confirm({
        title: 'Sign out of Tidal?',
        message: count ? `Your favourites and playlists stay on this device. You have ${count} downloaded ${count === 1 ? 'song' : 'songs'} from Tidal: keep them, or remove them with the sign out.` : 'Your favourites and playlists stay on this device.',
        okButtonText: 'Sign out',
        cancelButtonText: 'Cancel',
        neutralButtonText: count ? 'Sign out and remove downloads' : undefined,
        cancelable: true,
        buttonTitleColor: new Color(get(tokenColors).danger)
    });
    if (answer === false || answer === null) {
        return false;
    }
    if (answer === undefined && !count) {
        return false;
    }
    await logoutWithFeedback();
    if (answer === undefined) {
        await removeTidalDownloads();
    }
    return true;
}
