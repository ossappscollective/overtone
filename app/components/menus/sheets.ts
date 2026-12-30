import { showBottomSheet } from '@nativescript-community/ui-bottomsheet/svelte5';
import type { Track } from '~/core/model/types';

/** The Add to playlist sheet (78 % of the screen) for one or several tracks. */
export async function openAddToPlaylist(tracks: Track[]): Promise<void> {
    const view = (await import('./AddToPlaylistSheet.svelte')).default;
    await showBottomSheet({ view, props: { tracks }, detents: [{ fraction: 0.78 }], dismissOnDraggingDownSheet: true });
}

/** The "Play from" sheet of one track. */
export async function openPlayFrom(track: Track): Promise<void> {
    const view = (await import('./PlayFromSheet.svelte')).default;
    await showBottomSheet({ view, props: { track }, detents: ['content'], dismissOnDraggingDownSheet: true });
}
